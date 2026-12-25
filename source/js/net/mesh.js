// Links between people on a web page of its own. There is no server of ours. People who know the same
// room code find each other through public MQTT brokers and then connect directly, phone to phone.
// Where that fails (some mobile networks) their messages keep going through the brokers, only fewer
// of them. Everything that passes a broker is encrypted with a key made from the code.
//
// A message is [kind, data]; through a broker it travels as [from, number, to, kind, data], with `to` a
// list of ids or 0 for everybody. Fields are { key: [number of the change, value] }. One of them, `away`,
// is ours and not the game's: 1 while the page is hidden.
//   hi    fields           I am here, and this is everything about me: answer with an `f`
//   f     fields           some or all of my fields
//   rtc   [attempt, part]  setting up a direct connection
//   ping / pong time       how long a direct message takes there and back
//   bye

import { DEFAULT_ICE, Direct } from './direct.js';
import { Events, problem } from './link.js';
import { Broker } from './mqtt.js';

const BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://test.mosquitto.org:8081/mqtt'];
const PATIENCE = 12000; // ms to wait for a broker before giving up
const CARE_MS = 500; // how often to look after the connections
const MOST = 15; // other people. More than fit into a room, so that one too many can hear from whoever runs it that it is full
const GONE_MS = 7000; // silence after which somebody counts as gone
const GONE_AWAY_MS = 30000; // the same for somebody whose page is hidden
const DEAF_MS = 4000; // silence from everybody after which it is probably us
const LOST_MS = 4000; // and without any connection at all
const NEW_MS = 6000; // for how long after coming in we also want to know about those who are not looking
const SLEEP_MS = 5000; // a gap between two looks that means the page was asleep
const HICCUP_MS = 2000; // and one after which what came in meanwhile has to be read before anybody counts as silent
const BEAT_MS = 1500; // a sign of life on direct connections
const RELAY_BEAT_MS = 3000; // and through the brokers, with all lasting fields: any message there may get lost, a greeting too
const DOUBT_MS = 2200; // a direct connection this quiet may be dead: until it is heard again, messages take both ways
const DOUBT_FAST_MS = 700; // the same while fast fields were coming in
const DEAD_MS = 5000; // and when it is replaced
const QUICK_MS = 33; // least time between two updates of fast fields on a direct connection
const RELAY_MS = 145; // and between two such messages through the brokers
const CALL_MS = 13000; // how long one try at a direct connection may take
const TRIES = 4;
const OFFER_MS = 1000; // nobody means it who offers a new one more often
const RATE = 400; // messages per second taken from one person, enough for all that piled up in a hiccup
const BIGGEST = 16000;
const MOST_FIELDS = 12;

const utf8 = new TextEncoder();
const plain = new TextDecoder();
const now = () => performance.now();
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (v) => 'abcdefghijkmnpqrstuvwxyz23456789'[v % 32]).join('');
const hidden = () => typeof document !== 'undefined' && document.hidden;

export async function openMesh(code, { brokers = BROKERS, ice = DEFAULT_ICE, relayOnly = false, patience = PATIENCE } = {}) {
  const hash = async (use) => new Uint8Array(await crypto.subtle.digest('SHA-256', utf8.encode(`bumper-buddies ${use} ${code}`)));
  const topic = Array.from((await hash('topic')).slice(0, 14), (b) => b.toString(16).padStart(2, '0')).join('');
  const key = await crypto.subtle.importKey('raw', await hash('key'), 'AES-GCM', false, ['encrypt', 'decrypt']);
  const mesh = new Mesh(key, ice, relayOnly);
  if (await mesh.start(brokers, `bb1/${topic}`, patience)) return mesh;
  mesh.close();
  throw problem('blocked');
}

class Mesh extends Events {
  constructor(key, ice, relayOnly) {
    super();
    Object.assign(this, { key, ice, relayOnly });
    this.id = newId();
    this.peers = new Map();
    this.left = new Map(); // id -> the number of their `away` when they said goodbye
    this.state = 'open';
    this.mine = {}; // our fields: key -> [number, value]
    this.fast = new Set(); // which of them change all the time
    this.count = 0; // changes so far
    this.number = 0; // messages sent through brokers so far
    this.calls = 0; // tries at direct connections so far
    this.known = new Set(); // broker messages seen, as each comes once per broker
    this.quick = { due: new Set(), at: 0, timer: 0 };
    this.slow = { due: new Set(), at: 0, timer: 0 };
    this.sealing = this.opening = Promise.resolve();
    this.brokers = [];
    this.lostAt = 0; // since when we have no connection at all, or 0
    this.bornAt = this.lastHeard = this.beatAt = this.relayBeatAt = now();
    this.clearAt = this.bornAt; // silence before this says nothing about the others: we were cut off or asleep
    this.caredAt = Date.now(); // by the clock on the wall: the other one stands still while a phone sleeps
    this.closed = false;
    this.silent = false; // the page was put away, and we have said goodbye
    this.note('away', hidden() ? 1 : 0);
    this.prepare();
  }

  /** Resolves true as soon as one broker has let us in, false if none does in time. */
  start(urls, topic, patience) {
    return new Promise((done) => {
      const late = setTimeout(() => done(false), patience);
      const change = (up) => {
        if (!up) return;
        clearTimeout(late);
        done(true);
        this.hello();
      };
      this.brokers = urls.map((url) => new Broker(url, topic, (bytes) => this.fromBroker(bytes), change));
      this.timer = setInterval(() => this.care(), CARE_MS);
      this.listen();
    });
  }

  listen() {
    if (typeof document === 'undefined') return;
    const net = navigator.connection; // phones say here when they change from Wi-Fi to the mobile network
    let type = net?.type;
    const on = [
      [document, 'visibilitychange', () => {
        this.note('away', hidden() ? 1 : 0);
        this.say('f', this.pick(['away']));
        if (!hidden() && !this.silent && this.pause() < SLEEP_MS) this.wake(false);
      }],
      [window, 'online', () => this.wake(true)],
      [net, 'change', () => {
        if (net.type === type) return; // only its guess of the speed is new
        type = net.type;
        this.wake(true);
      }],
      [window, 'pagehide', () => {
        this.goodbye();
        this.silent = true;
      }],
      [window, 'pageshow', () => this.silent && this.wake(true)],
    ].filter(([target]) => target?.addEventListener);
    for (const [target, name, fn] of on) target.addEventListener(name, fn);
    this.deafen = () => on.forEach(([target, name, fn]) => target.removeEventListener(name, fn));
  }

  /** When anybody was last heard. A page that has just woken up cannot tell yet. */
  get heardAt() {
    return Date.now() - this.caredAt > SLEEP_MS ? now() : this.lastHeard;
  }

  get deaf() {
    return now() - this.heardAt > DEAF_MS;
  }

  // ---------------------------------------------------------------- our fields

  note(key, value) {
    this.mine[key] = [++this.count, value];
  }

  set(key, value, { fast = false } = {}) {
    if (this.closed) return;
    this.note(key, value);
    if (!fast) {
      this.fast.delete(key);
      this.say('f', this.pick([key]));
      return;
    }
    this.fast.add(key);
    this.hurry(this.quick, key, QUICK_MS, () => this.sendQuick());
    if (this.relayed().length) this.hurry(this.slow, key, RELAY_MS, () => this.sendSlow());
  }

  /** Runs `send` now, or as soon as `gap` has passed since the last time. */
  hurry(lane, key, gap, send) {
    lane.due.add(key);
    if (lane.timer) return;
    const go = () => {
      lane.timer = 0;
      lane.at = now();
      send();
      lane.due.clear();
    };
    const left = lane.at + gap - now();
    if (left <= 1) go();
    else lane.timer = setTimeout(go, left);
  }

  sendQuick() {
    if (this.silent) return;
    const open = [...this.peers.values()].filter((p) => p.direct?.open);
    if (!open.length) return;
    const text = JSON.stringify(['f', this.pick(this.quick.due)]);
    for (const p of open) p.direct.send(text, true);
  }

  sendSlow() {
    const to = this.relayed();
    if (to.length) this.relay('f', this.pick(this.slow.due), to);
  }

  pick(keys) {
    const out = {};
    for (const k of keys) out[k] = this.mine[k];
    return out;
  }

  lasting() {
    return this.pick(Object.keys(this.mine).filter((k) => !this.fast.has(k)));
  }

  // ---------------------------------------------------------------- sending

  /** Is there a direct connection to this person that works, as far as we can tell? */
  sure(p) {
    return !!p.direct?.open && now() - p.directAt < (p.quickAt === p.directAt ? DOUBT_FAST_MS : DOUBT_MS);
  }

  /** Ids of those who need the brokers. */
  relayed() {
    const out = [];
    for (const p of this.peers.values()) if (!this.sure(p)) out.push(p.id);
    return out;
  }

  /** Sends to one person, or to everybody. Direct where possible, and through the brokers unless that is sure to arrive. */
  say(kind, data, one) {
    if (this.silent) return;
    const text = JSON.stringify([kind, data]);
    const rest = [];
    for (const p of one ? [one] : this.peers.values()) {
      p.direct?.send(text);
      if (!this.sure(p)) rest.push(p.id);
    }
    if (rest.length) this.relay(kind, data, rest);
  }

  hello() {
    this.relay('hi', this.mine, 0);
  }

  relay(kind, data, to) {
    if (this.silent || this.closed || !this.brokers.some((b) => b.up)) return;
    const m = [this.id, ++this.number, to, kind, data];
    // One after the other, or a long message would be overtaken by a short one.
    this.sealing = this.sealing.then(() => this.seal(m)).then((bytes) => {
      if (this.silent || this.closed) return; // nothing may follow our goodbye, or we would seem to be back
      for (const b of this.brokers) b.send(bytes);
    }, () => {});
  }

  async seal(m) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, this.key, utf8.encode(JSON.stringify(m))));
    const out = new Uint8Array(12 + body.length);
    out.set(iv);
    out.set(body, 12);
    return out;
  }

  /** Encrypting takes a moment that a closing page does not have, so the last word is ready in advance. */
  prepare() {
    this.seal([this.id, ++this.number, 0, 'bye', 0]).then((bytes) => (this.lastWord = bytes));
  }

  goodbye() {
    for (const p of this.peers.values()) p.direct?.send(JSON.stringify(['bye', 0]));
    if (this.lastWord) for (const b of this.brokers) b.send(this.lastWord);
  }

  // ---------------------------------------------------------------- receiving

  fromBroker(bytes) {
    if (bytes.length < 30 || bytes.length > BIGGEST) return;
    // Decrypting takes a moment, so they queue up. An error in the game must not end the queue.
    const message = this.unseal(bytes);
    this.opening = this.opening.then(() => message).then((m) => m && queueMicrotask(() => this.sort(m)));
  }

  /** The message, or null when it was not written by anybody who knows the code. */
  async unseal(bytes) {
    try {
      const m = JSON.parse(plain.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) }, this.key, bytes.slice(12))));
      return Array.isArray(m) ? m : null;
    } catch {
      return null;
    }
  }

  sort([from, number, to, kind, data]) {
    if (typeof from !== 'string' || !/^[a-z0-9]{8}$/.test(from) || from === this.id || !Number.isInteger(number)) return;
    if (to !== 0 && !(Array.isArray(to) && to.includes(this.id))) return;
    const name = from + number;
    if (this.known.has(name)) return;
    this.known.add(name);
    if (this.known.size > 1500) this.known = new Set([...this.known].slice(500));
    this.take(from, kind, data);
  }

  fromDirect(p, text, quick) {
    if (text.length > BIGGEST) return;
    let m;
    try {
      m = JSON.parse(text);
    } catch {
      return;
    }
    if (!Array.isArray(m)) return;
    p.directAt = now();
    if (quick && m[0] === 'f') p.quickAt = p.directAt;
    this.take(p.id, m[0], m[1]);
  }

  take(from, kind, data) {
    if (this.closed) return;
    const t = now();
    this.lastHeard = t;
    if (kind === 'bye') {
      const p = this.peers.get(from);
      if (this.left.size > 99) this.left.clear();
      this.left.set(from, p?.numbers.get('away') || 1);
      this.forget(p);
      return;
    }
    const fields = kind === 'hi' || kind === 'f';
    if (fields && (!data || typeof data !== 'object')) return;
    const p = this.peers.get(from) || (fields && this.meet(from, data, t));
    if (!p) return;
    if (t - p.second > 1000) {
      p.second = t;
      p.taken = 0;
    }
    p.taken += kind === 'hi' ? 20 : 1; // that one makes us work
    if (p.taken > RATE) return;
    p.seen = t;
    if (fields) {
      if (kind === 'hi') {
        this.say('f', this.mine, p);
        if (!p.direct) Object.assign(p, { tries: 0, nextTry: t });
      }
      this.read(p, data);
    } else if (kind === 'rtc') this.signal(p, data);
    else if (kind === 'ping') p.direct?.send(JSON.stringify(['pong', data]), true);
    else if (kind === 'pong' && Number.isFinite(data) && data <= t) p.rtt = p.rtt === null ? t - data : p.rtt + (t - data - p.rtt) * 0.3;
  }

  /** Somebody new, or null if we do not want to know them. */
  meet(id, data, t) {
    if (this.peers.size >= MOST || !Array.isArray(data.away)) return null;
    // Through the slower broker, something they said earlier may come in after their goodbye.
    if (data.away[0] <= this.left.get(id)) return null;
    // A hidden page that was given up wakes up now and then. It is back when somebody looks at it.
    if (data.away[1] === 1 && t - this.bornAt > NEW_MS) return null;
    const p = {
      id, fields: {}, seen: t, numbers: new Map(), away: false, second: t, taken: 0,
      direct: null, directAt: 0, quickAt: 0, fine: false, rtt: null, attempt: 0, calledAt: -OFFER_MS, tries: 0, nextTry: t,
    };
    this.peers.set(id, p);
    this.tell('join', id);
    this.say('hi', this.mine, p); // everything goes to a newcomer at once, and after that only what changes
    return p;
  }

  read(p, fields) {
    for (const key of Object.keys(fields).slice(0, MOST_FIELDS)) {
      const v = fields[key];
      const last = p.numbers.get(key) || 0;
      if (!/^[a-z]{1,12}$/.test(key) || !Array.isArray(v) || !Number.isInteger(v[0]) || v[0] <= last) continue;
      if (!last && p.numbers.size >= MOST_FIELDS) continue;
      p.numbers.set(key, v[0]);
      const value = v[1] ?? null;
      if (key === 'away') {
        p.away = value === 1;
        continue;
      }
      if (value !== null) p.fields[key] = value;
      else if (last) delete p.fields[key];
      else continue; // it was gone before we came
      this.tell('field', p.id, key, value);
      if (this.closed) return;
    }
  }

  // ---------------------------------------------------------------- direct connections

  connect(p, attempt) {
    p.direct?.close();
    p.attempt = attempt;
    p.calledAt = now();
    let d;
    try {
      d = new Direct({
        attempt, ice: this.ice,
        signal: (part) => this.relay('rtc', [attempt, part], [p.id]),
        onMessage: (text, quick) => this.fromDirect(p, text, quick),
        onOpen: () => {
          p.tries = 0;
          p.directAt = now();
          this.say('f', this.mine, p); // in case the brokers lost something
        },
        onClose: () => {
          if (p.direct !== d) return;
          p.direct = p.rtt = null;
          p.nextTry = now() + BEAT_MS;
        },
      });
    } catch {
      return; // this browser does not know or allow it, and the brokers will do
    }
    p.direct = d;
    if (this.id < p.id) d.call();
  }

  signal(p, data) {
    if (this.relayOnly || !Array.isArray(data) || !Number.isInteger(data[0]) || !data[1] || typeof data[1] !== 'object') return;
    const [attempt, part] = data;
    // Offers are repeated, so one that comes too soon after another is not lost. A flood of them would use up all there are.
    if (part.offer && this.id > p.id && attempt > p.attempt && now() - p.calledAt > OFFER_MS) this.connect(p, attempt);
    if (p.direct?.attempt === attempt) p.direct.hear(part);
  }

  // ---------------------------------------------------------------- keeping it alive

  care() {
    if (this.pause() > HICCUP_MS) return;
    if (this.silent && !hidden()) this.wake(true); // we said goodbye, but nobody put the page away after all
    for (const b of this.brokers) b.care();
    const t = now();
    const up = this.brokers.filter((b) => b.up);
    if (up.length || this.relayed().length < this.peers.size) this.lostAt = 0;
    else {
      this.lostAt ||= t;
      this.clearAt = t;
    }
    this.setState(this.lostAt && t - this.lostAt > LOST_MS ? 'lost' : 'open');
    const certain = !up.length || up.some((b) => !b.asked); // while they all owe us an answer, it may be us who are gone
    const beat = t - this.beatAt >= BEAT_MS;
    if (beat) this.beatAt = t;
    for (const p of [...this.peers.values()]) {
      if (this.closed) return; // somebody was told something, and left
      if (certain && t - Math.max(p.seen, this.clearAt) > (p.away ? GONE_AWAY_MS : GONE_MS)) {
        this.forget(p);
        continue;
      }
      const d = p.direct;
      if (d?.open) {
        if (t - p.directAt > DEAD_MS) d.close();
        else if (beat) {
          d.send(JSON.stringify(['f', {}]));
          d.send(JSON.stringify(['ping', t]), true);
        }
      } else if (d) {
        if (t - p.calledAt > CALL_MS) d.close();
      } else if (!this.relayOnly && this.id < p.id && !p.away && p.tries < TRIES && t >= p.nextTry) {
        p.tries++;
        this.connect(p, ++this.calls);
      }
      // What was said just before a connection went quiet may be lost, so it is said again at once.
      const fine = this.sure(p);
      if (p.fine && !fine) this.relayBeatAt = 0;
      p.fine = fine;
    }
    if (t - this.relayBeatAt >= RELAY_BEAT_MS) {
      this.relayBeatAt = t;
      if (this.peers.size) this.relay('f', this.lasting(), 0);
      else if (!hidden()) this.hello();
    }
  }

  /** How long this page has not been running. A phone may have put it to sleep, and then nothing is as it was. */
  pause() {
    const gap = Date.now() - this.caredAt;
    this.caredAt += gap;
    if (gap >= SLEEP_MS) {
      this.clearAt = this.lastHeard = now();
      this.wake(true);
    }
    return gap;
  }

  /** Back from the background, or on another network. */
  wake(suspicious) {
    if (this.closed) return;
    const t = now();
    if (this.silent) {
      this.silent = false;
      this.note('away', hidden() ? 1 : 0); // a new number shows that we are back
      this.prepare();
    }
    for (const b of this.brokers) b.check(suspicious);
    for (const p of this.peers.values()) {
      Object.assign(p, { tries: 0, nextTry: t });
      if (suspicious) p.directAt = t - DOUBT_MS; // it has to show that it still works
    }
    this.beatAt = this.relayBeatAt = 0;
    this.hello();
  }

  setState(state) {
    if (state === this.state) return;
    this.state = state;
    this.tell('state', state);
  }

  forget(p) {
    if (!p) return;
    this.peers.delete(p.id);
    p.direct?.close();
    this.tell('leave', p.id);
  }

  stats() {
    const direct = [...this.peers.values()].filter((p) => p.direct?.open);
    return { direct: direct.length, relayed: this.peers.size - direct.length, rtt: new Map(direct.filter((p) => p.rtt !== null).map((p) => [p.id, p.rtt])) };
  }

  close() {
    if (this.closed) return;
    this.goodbye();
    this.closed = true;
    clearInterval(this.timer);
    clearTimeout(this.quick.timer);
    clearTimeout(this.slow.timer);
    this.deafen?.();
    this.fns = {};
    // The goodbyes need a moment to get out.
    setTimeout(() => {
      for (const p of this.peers.values()) p.direct?.close();
      for (const b of this.brokers) b.close();
    }, 250);
  }
}
