// Whole rooms of pretend devices inside one process, on a pretend clock and a pretend network.
//
// Things that go wrong for a phone, see Phone.trouble():
//   hidden   another app is in front. The page still hears the others, but plays nothing
//   frozen   the same, but the phone also stops the page: nothing goes in or out
//   crashed  frozen without having said that it is hidden
//   offline  the page goes on, but nothing goes in or out

import { Room } from '../js/net/room.js';
import { rand } from '../js/sim/arenas.js';
import { makeBrain, think } from '../js/sim/bots.js';
import { DT } from '../js/sim/config.js';

/** delay and jitter in ms, one way; loss 0..1 for messages that may be lost. */
export class Hub {
  constructor({ delay = 40, jitter = 10, loss = 0, seed = 1, fastEvery = 0 } = {}) {
    Object.assign(this, { delay, jitter, loss, fastEvery, t: 0, links: new Map(), mail: [], order: 0, bytes: 0, count: 0, biggest: 0 });
    this.r = rand(seed);
  }

  link(id) {
    const hub = this;
    const fns = {};
    const link = {
      id, state: 'open', peers: new Map(), mine: {}, n: 0, cut: false, cutAt: 0, heardAt: hub.t, lastAt: new Map(), sentAt: {},
      get deaf() {
        return link.cut && hub.t - link.cutAt > 4000; // real links hear signs of life all the time
      },
      on: (k, f) => (fns[k] ||= []).push(f),
      tell: (k, ...a) => (fns[k] || []).forEach((f) => f(...a)),
      set(key, value, { fast = false } = {}) {
        link.mine[key] = [++link.n, value];
        const text = JSON.stringify(value);
        hub.bytes += text.length;
        hub.count++;
        hub.biggest = Math.max(hub.biggest, Object.values(link.mine).reduce((s, v) => s + JSON.stringify(v[1]).length, 0));
        if (fast && hub.fastEvery && hub.t - (link.sentAt[key] ?? -1e9) < hub.fastEvery) return;
        link.sentAt[key] = hub.t;
        for (const o of hub.links.values()) if (o !== link) hub.post(link, o, key, link.n, text, fast);
      },
      close() {
        hub.links.delete(id);
        for (const o of hub.links.values()) hub.later(hub.delay, () => o.drop(id));
      },
      drop(who) {
        if (link.peers.delete(who)) link.tell('leave', who);
      },
      take(from, key, n, text) {
        if (link.cut) return;
        let p = link.peers.get(from);
        if (!p) {
          p = { id: from, fields: {}, ns: {}, seen: 0 };
          link.peers.set(from, p);
          link.tell('join', from);
        }
        p.seen = link.heardAt = hub.t;
        if ((p.ns[key] || 0) >= n) return;
        p.ns[key] = n;
        p.fields[key] = JSON.parse(text);
        link.tell('field', from, key, p.fields[key]);
      },
    };
    for (const o of hub.links.values()) for (const key in o.mine) hub.post(o, link, key, o.mine[key][0], JSON.stringify(o.mine[key][1]), false);
    hub.links.set(id, link);
    return link;
  }

  post(from, to, key, n, text, fast) {
    if (from.cut || to.cut) return;
    if (fast && this.r() < this.loss) return;
    let at = this.t + this.delay + this.r() * this.jitter + (this.r() < 0.02 ? this.jitter * 3 : 0);
    if (!fast) {
      at = Math.max(at, to.lastAt.get(from.id) || 0); // reliable messages stay in order
      to.lastAt.set(from.id, at);
    }
    this.later(at - this.t, () => this.links.get(from.id) === from && this.links.has(to.id) && to.take(from.id, key, n, text));
  }

  /** Nothing goes in or out of this device any more. After a while the others stop waiting for it. */
  cut(link) {
    link.cut = true;
    const at = (link.cutAt = this.t);
    this.later(7000, () => {
      if (!link.cut || link.cutAt !== at || !this.links.has(link.id)) return;
      for (const o of this.links.values()) if (o !== link && !o.cut) o.drop(link.id);
      if (!link.asleep) for (const o of [...link.peers.keys()]) link.drop(o);
    });
  }

  /** Back again: everybody tells it everything, and the other way round. */
  mend(link) {
    link.cut = false;
    link.heardAt = Math.max(link.heardAt, link.asleep ? this.t : 0);
    for (const id of [...link.peers.keys()]) if (!this.links.has(id)) this.later(2000, () => link.drop(id));
    for (const o of this.links.values()) {
      if (o === link || o.cut) continue;
      for (const key in o.mine) this.post(o, link, key, o.mine[key][0], JSON.stringify(o.mine[key][1]), false);
      for (const key in link.mine) this.post(link, o, key, link.mine[key][0], JSON.stringify(link.mine[key][1]), false);
    }
  }

  later(ms, fn) {
    this.mail.push({ at: this.t + ms, o: this.order++, fn });
  }

  /** Moves the clock on, delivering what is due. */
  to(t) {
    for (;;) {
      let best = -1;
      for (let i = 0; i < this.mail.length; i++) {
        const m = this.mail[i];
        if (m.at <= t && (best < 0 || m.at < this.mail[best].at || (m.at === this.mail[best].at && m.o < this.mail[best].o))) best = i;
      }
      if (best < 0) break;
      const [m] = this.mail.splice(best, 1);
      this.t = Math.max(this.t, m.at);
      m.fn();
    }
    this.t = t;
  }
}

/** One person with a phone. Drives like a computer driver looking at their own screen. */
export class Phone {
  constructor(hub, id, { fresh = false, fps = 60, level = 'normal', seed = 1, name } = {}) {
    this.hub = hub;
    this.id = id;
    this.fps = fps;
    this.link = hub.link(id);
    this.room = new Room({ link: this.link, name: name || id, buddy: id.charCodeAt(0) % 8, now: () => hub.t, random: rand(seed) });
    this.notes = [];
    this.events = [];
    this.brain = makeBrain(seed, level);
    this.round = null;
    this.acc = 0;
    this.last = hub.t;
    this.nextFrame = hub.t + ((seed * 7) % 16);
    this.nextUpdate = hub.t;
    this.asleep = false;
    this.presses = 0;
    this.stats = { own: [], other: [], jumps: 0 };
    this.room.on('round', (r) => {
      this.round = r;
      this.rounds = (this.rounds || 0) + 1;
      this.events = [];
      this.acc = 0;
    });
    this.room.on('over', () => (this.overs = (this.overs || 0) + 1));
    this.room.on('stop', () => {
      this.stops = (this.stops || 0) + 1;
      this.round = null;
    });
    this.room.on('note', (n) => this.notes.push(n));
    this.drive = this.drive.bind(this);
    this.room.open(fresh);
  }

  trouble(kind) {
    this.ill = kind;
    if (kind === 'hidden' || kind === 'frozen') this.room.away(true);
    this.asleep = this.link.asleep = kind !== 'offline';
    // The last words still get out.
    if (kind !== 'hidden') this.hub.later(kind === 'frozen' ? 400 : 0, () => this.ill === kind && this.hub.cut(this.link));
  }

  better() {
    const { hub, ill } = this;
    this.ill = null;
    if (this.link.cut) hub.mend(this.link);
    this.link.asleep = false;
    if (!this.asleep) return;
    this.asleep = false;
    this.last = this.nextFrame = this.nextUpdate = hub.t;
    if (ill !== 'crashed') this.room.away(false);
  }

  drive(seat, out) {
    const w = this.round.world;
    const c = w.cars[this.round.me];
    const { ix, iz, ih } = c;
    if (this.hands) this.hands(w, c, out);
    else {
      think(w, c.i, this.brain);
      Object.assign(out, { x: c.ix, z: c.iz, held: c.ih });
    }
    Object.assign(c, { ix, iz, ih });
    if (!this.wasHeld && out.held && w.tick > 185) this.presses++;
    this.wasHeld = out.held;
  }

  step(t) {
    if (this.asleep) return;
    if (t >= this.nextUpdate) {
      this.nextUpdate = t + 250;
      this.room.update();
    }
    if (t < this.nextFrame) return;
    this.nextFrame += 1000 / this.fps;
    const dt = Math.min(0.1, (t - this.last) / 1000);
    this.last = t;
    if (!this.round) return;
    this.acc = Math.min(this.acc + dt * this.round.rate, 0.1);
    while (this.acc >= DT) {
      this.acc -= DT;
      const fresh = this.round.news && !this.round.leading;
      for (const e of this.round.tick(this.drive)) this.events.push({ ...e, at: this.round.world.tick });
      if (fresh && this.round.world.phase === 1) {
        const me = this.round.me;
        this.round.world.cars.forEach((c, i) => {
          if (c.alive) (i === me ? this.stats.own : this.stats.other).push(Math.hypot(c.ex, c.ez));
        });
      }
    }
  }
}

/** Runs everything for `s` seconds, a millisecond at a time. */
export function run(hub, phones, s, each) {
  const end = hub.t + s * 1000;
  while (hub.t < end) {
    hub.to(hub.t + 1);
    for (const p of phones) p.step(hub.t);
    if (each && each(hub.t)) return true;
  }
  return false;
}

export const part = (list, q) => (list.length ? list.slice().sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * q))] : 0);
