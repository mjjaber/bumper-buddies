// One round shared between devices. One device leads: it runs the real round and sends out how
// things stand about 20 times a second. The others do not wait for that. Each runs the same
// simulation slightly ahead of the leader, just far enough that its driver's moves arrive in time,
// so the driver's own car answers at once. Whenever news comes in, a follower goes back to that
// moment and plays forward again with the moves its driver has made since. Whatever that changes
// on screen is blended away in about a tenth of a second (the ex, ey, ez, ea of cars and bodies).
//
// From outside it is a round like any other (see js/round.js). Its world object stays the same
// one for the whole round, even when another device takes over the lead.

import { createWorld, step, setInput, pack, unpack, wrap, callIt } from '../sim/world.js';
import { makeBrain, think } from '../sim/bots.js';
import { DT, HZ, P } from '../sim/config.js';
import { TOLD, readEvent, readIn, readSnap, writeEvent, writeIn } from './protocol.js';

const SEND = 3; // ticks between two messages
const HORIZON = 45; // how far a follower may run past the last news before it waits
const MAX_LEAD = 16; // most ticks a follower runs ahead of the leader
const EARLY = 1.5; // how many ticks early a driver's moves should arrive
const BLEND = 0.085; // seconds in which a correction shrinks to a third
const FAR = 6; // corrections longer than this jump instead of gliding
const QUIET = 1600; // ms without word from a driver before a computer driver takes the wheel
const TICKS = HZ / 1000; // ticks per millisecond

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const freshHand = (n = 0) => ({ x: 0, z: 0, h: 0, n, late: 0 });

/**
 * Applies the changes in `list` that are due by `tick`, from index `i` on, and returns the next
 * index. Only one press or release happens per tick, so a tap that arrives all in one piece still
 * counts as a tap.
 */
export function play(list, i, hand, tick, car, phys) {
  while (i < list.length && list[i].t <= tick) {
    const e = list[i++];
    hand.x = e.x;
    hand.z = e.z;
    hand.n = e.n;
    if (e.h === hand.h) continue;
    hand.h = e.h;
    if (e.h) hand.late = tick - e.t;
    else if (car?.hold && hand.late > tick - e.t) {
      // The press came late: give back the charge that was held in the meantime.
      const lost = Math.min(30, hand.late - (tick - e.t)) * DT;
      car.charge = Math.min(1, car.charge + lost / (phys.chargeS * (car.power === P.TURBO ? 0.34 : 1)));
    }
    break;
  }
  return i;
}

export class NetRound {
  /**
   * desc    see protocol.js
   * self    this device's id
   * send(field, value), here(id) -> is that driver around?, now() -> ms
   */
  constructor({ desc, self, send, here, now }) {
    this.desc = desc;
    this.send = send;
    this.here = here;
    this.now = now;
    this.online = true;
    this.rate = 1;
    this.events = [];
    this.world = createWorld({ arena: desc.arena, seed: desc.seed, lives: desc.lives, riders: desc.riders });
    this.me = desc.riders.findIndex((r) => r.owner === self);
    this.seats = this.me < 0 ? [] : [this.me];
    this.brains = desc.riders.map((r, i) => makeBrain((desc.seed ^ (i * 7919)) >>> 0, desc.level));
    for (const o of this.things()) o.ex = o.ey = o.ez = o.ea = 0;
    this.old = this.things().map(() => ({ x: 0, y: 0, z: 0, a: 0, on: 0 }));

    this.leading = false;
    this.quiet = false; // decided and scored: nothing more to send
    this.term = 0;
    this.drivers = desc.riders.map(() => null); // leader: what the others' hands are doing
    this.told = []; // leader: recent events the others must hear about
    this.toldN = 0; // number of the last one sent or heard
    this.alone = 0; // leader: ticks since the last person went out

    this.news = null; // follower: the newest snapshot, not yet used
    this.last = null; // the newest snapshot of all, to carry on from if the leader is lost
    this.base = -1; // tick of the last snapshot used
    this.off = null; // tick the leader was at when the clock read 0, going by its news
    this.lead = 4; // ticks this device runs ahead of that
    this.heardAt = now();
    this.shown = new Map();
    this.list = []; // this driver's changes the leader has not confirmed yet
    this.at = 0; // how many of them are part of the world as it stands here
    this.count = 0;
    this.hand = freshHand();
    this.top = { t: 0, x: 0, z: 0, h: 0 }; // the last change noted
    this.calls = 0;
  }

  things() {
    return [...this.world.cars, ...this.world.bodies];
  }

  /** True while a follower has run out of news and is waiting for the leader. */
  get waiting() {
    return !this.leading && this.world.phase < 2 && this.now() - this.heardAt > 1200;
  }

  tick(drive) {
    const out = this.events;
    out.length = 0;
    const k = Math.exp(-DT / BLEND);
    for (const o of this.world.cars) fade(o, k);
    for (const o of this.world.bodies) fade(o, k);
    if (this.leading) this.runLead(drive, out);
    else this.runBehind(drive, out);
    return out;
  }

  // ---------------------------------------------------------------- leading

  /** Take over, carrying on from the last thing everybody was told. */
  takeLead(term) {
    const w = this.world;
    const s = this.last;
    if (s) {
      this.remember();
      if (unpack(w, s.world)) this.settle();
      this.mend();
    }
    const t = this.now();
    this.drivers = w.cars.map((c, i) => {
      const ack = s ? s.acks[i] : 0;
      return { list: [], hand: { ...freshHand(ack), x: c.ix, z: c.iz, h: c.ih }, top: ack, at: t, slack: null };
    });
    this.leading = true;
    this.term = term;
    this.toldN += 1000; // numbers the others cannot have heard yet
    this.told.length = 0;
    this.news = null;
    this.rate = 1;
  }

  /** Someone else leads from now on, maybe going by an older term than ours. */
  follow() {
    this.leading = false;
    this.term = -1;
    this.news = this.last = null;
    this.base = -1;
    this.off = null;
    this.list.length = 0;
    this.at = 0;
    this.heardAt = this.now();
  }

  runLead(drive, out) {
    const w = this.world;
    const t = this.now();
    let people = 0;
    for (let i = 0; i < w.n; i++) {
      const c = w.cars[i];
      if (i === this.me) {
        drive(0, input);
        setInput(w, i, input.x, input.z, input.held);
        if (c.lives > 0) people++;
        continue;
      }
      const owner = this.desc.riders[i].owner;
      const d = this.drivers[i];
      if (owner && this.here(owner)) {
        if (c.lives > 0) people++;
        // Nobody's hands are read during the countdown, so a slow start is no reason to step in.
        if (t - d.at < QUIET || w.phase === 0) {
          d.list.splice(0, play(d.list, 0, d.hand, w.tick + 1, c, w.phys));
          setInput(w, i, d.hand.x, d.hand.z, d.hand.h);
          continue;
        }
      }
      think(w, i, this.brains[i]);
    }
    step(w, out);
    for (const e of out) if (TOLD.has(e.k)) this.told.push({ tick: w.tick, a: [++this.toldN, ...writeEvent(e)] });
    // Nobody wants to watch computer drivers settle it among themselves.
    this.alone = w.phase === 1 && !people ? this.alone + 1 : 0;
    if (this.alone > 3.5 * HZ) callIt(w);
    if (w.tick % SEND === 0 && !this.quiet) this.send('snap', this.snapshot());
  }

  snapshot() {
    const w = this.world;
    while (this.told.length && this.told[0].tick < w.tick - 50) this.told.shift();
    const acks = this.drivers.map((d) => (d ? d.hand.n : 0));
    const slacks = this.drivers.map((d) => (d && d.slack !== null ? Math.round(d.slack * 10) / 10 : null));
    return [this.desc.id, this.term, acks, slacks, this.told.map((e) => e.a), ...pack(w)];
  }

  /** The leader hears what a driver's hands have been doing. */
  hands(id, value) {
    const i = this.desc.riders.findIndex((r) => r.owner === id);
    const d = this.drivers[i];
    const m = this.leading && d ? readIn(value) : null;
    if (!m || m.round !== this.desc.id) return;
    for (const e of m.list) {
      if (e.n <= d.top) continue;
      d.list.push(e);
      d.top = e.n;
    }
    if (d.list.length > 120) d.list.splice(0, d.list.length - 120);
    d.at = this.now();
    const early = clamp(m.tick - this.world.tick, -60, 60);
    d.slack = d.slack === null || early < d.slack ? early : d.slack + (early - d.slack) * 0.08;
  }

  // ---------------------------------------------------------------- following

  /** A follower hears from the leader. */
  hear(value) {
    if (this.leading) return;
    const s = readSnap(value, this.world.n);
    if (!s || s.round !== this.desc.id || s.term < this.term) return;
    const tick = s.world[0];
    const changed = s.term !== this.term;
    if (!changed && this.last && tick <= this.last.world[0]) return;
    const t = this.now();
    if (!this.last) this.toldN = Math.max(0, ...s.told.map((e) => e[0])); // walked in: skip what was before
    this.term = s.term;
    this.news = this.last = s;
    this.heardAt = t;
    const at = tick - t * TICKS;
    if (this.off === null || changed || Math.abs(at - this.off) > 30) this.off = at;
    else this.off += (at - this.off) * (at > this.off ? 0.3 : 0.025);
    const early = this.me < 0 ? null : s.slacks[this.me];
    if (early !== null) this.lead = clamp(this.lead + clamp((EARLY - early) * 0.06, -0.4, 0.8), 0, MAX_LEAD);
  }

  runBehind(drive, out) {
    const w = this.world;
    const driving = this.me >= 0 && w.phase < 2;
    if (this.me >= 0) {
      drive(0, input);
      if (driving) this.note(input);
    }
    if (this.news) this.rewind(out);

    let steps = 1;
    if (this.off !== null) {
      const gap = this.off + this.now() * TICKS + (driving ? this.lead : 1) - w.tick;
      this.rate = clamp(1 + gap * 0.03, 0.92, 1.08);
      if (gap > 14) steps = Math.min(60, Math.floor(gap));
      else if (gap < -14) steps = 0;
    }
    // Without news the countdown may begin, and a decided round may finish.
    const limit = w.phase === 2 ? Infinity : this.base < 0 ? 40 : this.base + HORIZON;
    steps = Math.min(steps, Math.max(0, limit - w.tick));
    if (!steps) this.settle();
    while (steps-- > 0) this.advance(out);

    if (driving && !this.quiet && ++this.calls % SEND === 0) this.send('in', writeIn(this.desc.id, w.tick, this.list.slice(-48)));
  }

  /** Notes what the driver's hands are doing, if that is news. */
  note(h) {
    const x = Math.round(clamp(h.x, -1, 1) * 50) / 50;
    const z = Math.round(clamp(h.z, -1, 1) * 50) / 50;
    const held = h.held ? 1 : 0;
    const top = this.top;
    const t = Math.max(this.world.tick + 1, top.t);
    if (held === top.h && ((x === top.x && z === top.z) || t - top.t < 2)) return;
    this.top = { n: ++this.count, t, x, z, h: held };
    this.list.push(this.top);
    if (this.list.length > 90) {
      this.list.shift();
      this.at = Math.max(0, this.at - 1);
    }
  }

  advance(out) {
    const w = this.world;
    if (this.me >= 0) {
      this.at = play(this.list, this.at, this.hand, w.tick + 1);
      setInput(w, this.me, this.hand.x, this.hand.z, this.hand.h);
    }
    news.length = 0;
    step(w, news);
    // Knock-offs and the end are only true once the leader says so.
    for (const e of news) if (e.k !== 'ko' && e.k !== 'over') this.show(e, w.tick, out);
  }

  rewind(out) {
    const s = this.news;
    this.news = null;
    const w = this.world;
    const until = w.tick;
    this.remember();
    if (!unpack(w, s.world)) return;
    this.settle();
    this.base = w.tick;
    if (this.me >= 0) {
      const c = w.cars[this.me];
      const ack = s.acks[this.me];
      while (this.list.length && this.list[0].n <= ack) this.list.shift();
      this.at = 0;
      this.hand = { ...freshHand(ack), x: c.ix, z: c.iz, h: c.ih };
    }
    while (w.tick < until && w.tick - this.base < HORIZON) this.advance(out);
    this.mend();
    for (const [n, ...a] of s.told) {
      if (n <= this.toldN) continue;
      this.toldN = n;
      const e = readEvent(a, w.n);
      if (e) this.show(e, w.tick, out);
    }
  }

  /** Passes an event on unless it has been shown before. The same ticks are played many times over. */
  show(e, tick, out) {
    if (e.k !== 'ko' && e.k !== 'over') {
      const key = keyOf(e);
      const before = this.shown.get(key);
      if (before !== undefined && Math.abs(tick - before) < (AGAIN[e.k] ?? 14)) return;
      this.shown.set(key, tick);
    }
    out.push(e);
  }

  // ---------------------------------------------------------------- corrections

  remember() {
    this.things().forEach((o, i) => {
      const p = this.old[i];
      p.x = o.x + o.ex;
      p.y = o.y + o.ey;
      p.z = o.z + o.ez;
      p.a = (o.a || 0) + o.ea;
      p.on = o.alive ?? (o.gone ? 0 : 1);
    });
  }

  /** Turns the jump from the remembered places to the new ones into an offset that fades. */
  mend() {
    this.things().forEach((o, i) => {
      const p = this.old[i];
      const ex = p.x - o.x;
      const ey = p.y - o.y;
      const ez = p.z - o.z;
      const same = p.on === (o.alive ?? (o.gone ? 0 : 1)) && Math.abs(ex) + Math.abs(ez) < FAR && Math.abs(ey) < 2;
      o.ex = same ? ex : 0;
      o.ey = same ? ey : 0;
      o.ez = same ? ez : 0;
      o.ea = same && o.a !== undefined ? wrap(p.a - o.a) : 0;
    });
  }

  /** Nothing moved between the last tick and this one. */
  settle() {
    for (const o of this.world.cars) {
      still(o);
      o.pa = o.a;
    }
    for (const o of this.world.bodies) still(o);
  }
}

function fade(o, k) {
  o.ex *= k;
  o.ey *= k;
  o.ez *= k;
  o.ea *= k;
}

function still(o) {
  o.px = o.x;
  o.py = o.y;
  o.pz = o.z;
}

const input = { x: 0, z: 0, held: false };
const news = [];

// How many ticks must pass before the same thing may be shown again. Most are 14.
const AGAIN = {
  count: Infinity, go: Infinity, crack: Infinity, tile: Infinity, spawn: Infinity, unpick: Infinity, pick: Infinity,
  back: 60, land: 60, fall: 60, boom: 60, blast: 60, drop: 60, puck: 60, fade: 60, tick: 6,
};

function keyOf(e) {
  switch (e.k) {
    case 'bump': return `bump${Math.min(e.a, e.b)}-${Math.max(e.a, e.b)}`;
    case 'thud': return `thud${e.i}${e.what}`;
    case 'count': return `count${e.n}`;
    case 'spawn': case 'pick': case 'unpick': return e.k + e.id;
    case 'pass': return `pass${e.to}`;
    case 'drop': return `drop${e.what}`;
    default: return e.k + (e.i ?? '');
  }
}
