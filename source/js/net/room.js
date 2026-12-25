// A room of friends: who is in it, who runs it, and the rounds played in it.
//
// There is no server. One device runs the room and publishes its state in the `host` field; the
// others copy it. If that device goes away, the next in line carries on from the last thing it
// heard, under a higher term. After a break in the connection several devices can believe that they
// run the room; winner() says who is right, and everybody comes to the same answer.
//
// Nothing here touches the page, and time comes in through `now`, so tests can run whole rooms.

import { ARENA_IDS } from '../sim/arenas.js';
import { BUDDIES, MAX_CARS, T } from '../sim/config.js';
import { NetRound } from './netround.js';
import { LEVELS, MAX_PEOPLE, VERSION, cleanName, readHost, readMe, writeHost, writeMe } from './protocol.js';

const NEXT_S = 12; // seconds between two rounds
const ALONE_MS = 3500; // how long someone who joins looks around before opening the room themselves
const LOST_MS = 2500; // silence during a round after which the leader counts as gone
const TOLD_TICKS = 72; // a round is scored this long after its end, when everybody has heard of it
const CUT_OFF_MS = 2000; // silence from everybody during a round, which means that it is us who are gone
const SURE_MS = 3000; // hearing others for so long without anybody objecting makes a weak claim a good one

export class Room {
  /** Add listeners with on(), then call open(). */
  constructor({ link, name, buddy, now = () => performance.now(), random = Math.random }) {
    this.link = link;
    this.now = now;
    this.random = random;
    this.fns = {};
    this.self = { name: cleanName(name), buddy, away: false };
    this.host = null; // id of whoever runs the room
    this.opened = false; // this device opened the room, so it runs it whenever it can
    this.root = 0; // tells rooms apart that were opened separately under one code
    this.term = 0; // goes up whenever somebody takes over
    this.weak = false; // took over without hearing from anybody
    this.claimedAt = this.sureAt = 0;
    this.known = null; // id of the last one people were told runs the room
    this.rules = { arena: 'shuffle', lives: T.lives, cars: 6, level: 'normal' };
    this.bag = [];
    this.next = this.draw();
    this.phase = 'lobby';
    this.startsIn = null;
    this.held = false;
    this.roll = []; // { id, crowns } in order of arrival; only the host changes it
    this.desc = null;
    this.round = null;
    this.old = false; // someone here runs a newer version of the game
    this.closed = false;
    this.born = now();
    this.awakeAt = this.born; // since when this page has been looked at
    this.lostAt = null; // since when nobody runs the room
    this.countAt = 0;
    this.cards = new Map(); // id -> what they say about themselves
    this.before = new Set(); // ids of those who left
    this.names = new Map(); // id -> name of everybody who was ever here
  }

  /** Go in. `fresh` when this device opens the room rather than joining it. */
  open(fresh) {
    const { link } = this;
    link.on('leave', (id) => this.left(id));
    link.on('field', (id, key, value) => this.field(id, key, value));
    this.sayMe();
    for (const p of [...link.peers.values()]) for (const key in p.fields) this.field(p.id, key, p.fields[key]);
    this.opened = fresh;
    if (fresh) this.claim(1);
  }

  on(name, fn) {
    (this.fns[name] ||= []).push(fn);
  }

  tell(name, data) {
    for (const f of this.fns[name] || []) f(data);
  }

  /** Publishes one of this device's fields. A round still on screen may outlive its room. */
  set(key, value, how) {
    if (!this.closed) this.link.set(key, value, how);
  }

  get mine() {
    return this.host === this.link.id;
  }

  // ---------------------------------------------------------------- people

  me(id) {
    return id === this.link.id ? this.self : this.cards.get(id) || null;
  }

  /** Around and looking at the game. */
  here(id) {
    const m = this.me(id);
    return !!m && !m.away;
  }

  /** Everybody, in order of arrival as the host saw it, then by id. */
  everyone() {
    const ids = [this.link.id, ...this.cards.keys()];
    const at = new Map(this.roll.map((p, i) => [p.id, i]));
    return ids.sort((a, b) => (at.get(a) ?? 99) - (at.get(b) ?? 99) || (a < b ? -1 : 1));
  }

  people() {
    const list = this.everyone().map((id) => {
      const m = this.me(id);
      return {
        id, me: id === this.link.id, host: id === this.host, name: m.name, buddy: m.buddy, away: m.away,
        crowns: this.roll.find((p) => p.id === id)?.crowns || 0,
        watching: this.phase === 'round' && !!this.desc && !this.desc.riders.some((r) => r.owner === id),
      };
    });
    return [...list.filter((p) => p.me), ...list.filter((p) => !p.me)];
  }

  /** Two with the same buddy: whoever came later takes a free one. */
  settle() {
    const ids = this.everyone();
    const before = ids.slice(0, ids.indexOf(this.link.id));
    if (!before.some((id) => this.me(id).buddy === this.self.buddy)) return;
    const free = BUDDIES.findIndex((b, i) => !ids.some((id) => this.me(id).buddy === i));
    if (free < 0) return;
    this.self.buddy = free;
    this.sayMe();
    this.tell('change');
  }

  setMe(patch) {
    if (patch.name !== undefined) this.self.name = cleanName(patch.name);
    if (patch.buddy !== undefined && !this.people().some((p) => !p.me && p.buddy === patch.buddy)) this.self.buddy = patch.buddy;
    this.sayMe();
    this.tell('change');
  }

  away(on) {
    if (this.self.away === on) return;
    this.self.away = on;
    if (!on) {
      // What was silent while this device slept gets a moment to be heard again.
      this.awakeAt = this.now();
      this.lostAt = null;
    }
    this.sayMe();
    this.update();
    this.tell('change');
  }

  sayMe() {
    this.set('me', writeMe(this.self));
  }

  field(id, key, value) {
    if (this.closed) return;
    if (key === 'snap') {
      if (id === this.host) this.round?.hear(value);
    } else if (key === 'in') {
      if (value) this.round?.hands(id, value);
    } else if (key === 'me') {
      const m = readMe(value);
      if (!m) return;
      const known = this.cards.has(id);
      this.cards.set(id, m);
      this.names.set(id, m.name);
      if (m.version > VERSION) this.old = true;
      if (!known && this.now() - this.born > 2500) this.tell('note', { k: this.before.has(id) ? 'back' : 'joined', name: m.name });
      this.tell('change');
      this.update();
    } else if (key === 'host') this.update();
  }

  left(id) {
    if (this.closed) return;
    const m = this.cards.get(id);
    this.cards.delete(id);
    this.before.add(id);
    if (m) this.tell('note', { k: 'left', name: m.name });
    this.tell('change');
    this.update();
  }

  // ---------------------------------------------------------------- who runs it

  /**
   * Of all who say they run the room, the one who does: { id, state }, or null. Takeovers of the
   * same room are settled by term. Between rooms opened separately under one code, which happens
   * when the first phone was asleep as the second arrived, the one with people playing wins.
   */
  winner() {
    const tops = new Map();
    const add = (id, state) => {
      const top = tops.get(state.root);
      if (!top || beats(state, id, top)) tops.set(state.root, { id, state });
    };
    if (this.mine) add(this.link.id, this);
    const alone = this.mine && this.weak && this.cutOff;
    for (const p of this.link.peers.values()) {
      if (!p.fields.host || (alone && p.seen <= this.claimedAt)) continue;
      const state = readHost(p.fields.host);
      if (state) add(p.id, state);
    }
    let best = null;
    for (const c of tops.values()) {
      const more = best ? playing(c.state) - playing(best.state) : 1;
      if (more > 0 || (!more && beats(c.state, c.id, best))) best = c;
    }
    return best;
  }

  /** Nobody can be heard. Then it is most likely this device that is cut off, not all the others. */
  get cutOff() {
    return this.link.deaf || (this.phase === 'round' && this.now() - this.link.heardAt > CUT_OFF_MS);
  }

  /** Call a few times a second. */
  update() {
    if (this.closed) return;
    const t = this.now();
    const best = this.winner();
    if (this.phase !== 'round' && this.roll.some((p) => p.id === this.link.id)) this.settle();
    if (this.mine) {
      if (best.id === this.link.id) this.run(t);
      else this.follow(best);
      return;
    }
    if (best && !this.gone(best, t)) {
      this.lostAt = null;
      this.follow(best);
      // Whoever opened the room gets it back once they are back, only not in the middle of things.
      if (this.opened && !this.self.away && this.phase !== 'round' && (this.startsIn ?? 9) > 3) this.claim(this.term + 1);
      return;
    }
    // Nobody runs the room. Whoever is next in line steps up; the others leave them time to.
    if (best && best.id !== this.host) this.follow(best); // to carry on from there
    if (this.lostAt === null) this.lostAt = t;
    if (this.self.away) return;
    if (!this.host && t - this.born < ALONE_MS) return;
    const line = this.everyone().filter((id) => id !== this.host && this.here(id));
    if (t - this.lostAt > 120 + line.indexOf(this.link.id) * 700) this.claim(this.host ? this.term + 1 : 0);
  }

  gone(best, t) {
    if (!this.here(best.id)) return this.everyone().some((id) => id !== best.id && this.here(id));
    // The first news of a round takes a moment.
    return this.phase === 'round' && !!this.round && best.id === this.host && this.round.world.phase < 2 && t - Math.max(this.round.heardAt, this.awakeAt) > LOST_MS;
  }

  claim(term) {
    const before = this.host;
    if (!before) this.root = 1 + Math.floor(this.random() * (2 ** 31 - 2));
    this.weak = !!before && this.cutOff;
    this.claimedAt = this.now();
    this.host = this.link.id;
    this.term = term;
    this.lostAt = null;
    this.held = false;
    if (this.phase === 'round' && this.round) {
      this.round.takeLead(term);
      for (const p of this.link.peers.values()) if (p.fields.in) this.round.hands(p.id, p.fields.in);
    }
    if (this.phase === 'results' && this.startsIn === null) this.startsIn = NEXT_S;
    this.countAt = this.now();
    this.count();
    this.publish();
    this.introduce();
    this.tell('change');
  }

  /** Says who runs the room now, but not when we only lost sight of the others. */
  introduce() {
    if (this.weak || this.known === this.host) return;
    if (this.known) this.tell('note', { k: 'host', name: this.me(this.host)?.name || 'Player' });
    this.known = this.host;
  }

  follow({ id, state }) {
    const was = this.mine;
    const other = id !== this.host;
    if (was) {
      this.set('host', null);
      this.set('snap', null);
      this.round?.follow();
    }
    const text = JSON.stringify(state);
    if (!other && text === this.copied) return;
    this.copied = text;
    this.host = id;
    this.root = state.root;
    this.term = state.term;
    this.rules = state.rules;
    this.next = state.next;
    this.startsIn = state.startsIn;
    this.roll = state.roll;
    const wasPlaying = this.phase === 'round';
    this.phase = state.phase;
    const same = state.desc?.id === this.desc?.id;
    if (!same) {
      this.desc = state.desc;
      this.over = state.phase !== 'round';
    }
    this.weak = false;
    this.introduce();
    if (!same && state.phase === 'round') this.begin();
    else if (!same && wasPlaying) this.stop();
    else if (wasPlaying && state.phase === 'results') this.finish();
    this.tell('change');
  }

  /** The round on this screen is nobody's any more: the room went another way while we were cut off. */
  stop() {
    if (this.round) this.round.quiet = true;
    this.round = null;
    this.set('in', null);
    this.tell('stop');
  }

  // ---------------------------------------------------------------- running it

  run(t) {
    this.count();
    if (this.weak) {
      if (this.cutOff || !this.cards.size) this.sureAt = t + SURE_MS;
      else if (t > this.sureAt) {
        this.weak = false;
        this.publish();
      }
    }
    const w = this.phase === 'round' && this.round?.world;
    if (w && w.phase === 2 && w.tick > w.overAt + TOLD_TICKS) this.score();
    if (this.phase === 'results' && this.startsIn !== null && !this.held && t - this.countAt >= 1000) {
      if (this.startsIn <= 1 && !this.everyone().some((id) => this.here(id))) return void (this.countAt = t); // nobody is looking
      this.countAt = t - this.countAt < 2000 ? this.countAt + 1000 : t;
      this.startsIn--;
      if (this.startsIn <= 0) return this.start();
      this.publish();
      this.tell('change');
    }
  }

  /** Keeps the roll: newcomers at the end, and those who left only as long as there is room. */
  count() {
    const here = this.everyone();
    let changed = false;
    for (const id of here) {
      if (this.roll.some((p) => p.id === id)) continue;
      // Somebody who reloaded the page comes in as a stranger with the same name.
      const old = this.roll.find((p) => !here.includes(p.id) && this.names.get(p.id) === this.me(id).name);
      if (old) old.id = id;
      else this.roll.push({ id, crowns: 0 });
      changed = true;
    }
    while (this.roll.length > MAX_PEOPLE) {
      const i = this.roll.findIndex((p) => !here.includes(p.id));
      this.roll.splice(i < 0 ? this.roll.length - 1 : i, 1);
      changed = true;
    }
    if (!changed) return;
    this.publish();
    this.tell('change');
  }

  publish() {
    if (this.mine) this.set('host', writeHost(this));
  }

  setRules(patch) {
    if (!this.mine) return;
    const r = this.rules;
    if (patch.arena === 'shuffle' || ARENA_IDS.includes(patch.arena)) {
      r.arena = patch.arena;
      this.next = patch.arena === 'shuffle' ? this.draw() : patch.arena;
    }
    if (Number.isInteger(patch.lives)) r.lives = clamp(patch.lives, 1, 5);
    if (Number.isInteger(patch.cars)) r.cars = clamp(patch.cars, 2, MAX_CARS);
    if (LEVELS.includes(patch.level)) r.level = patch.level;
    this.publish();
    this.tell('change');
  }

  hold(on) {
    if (!this.mine) return;
    this.held = on;
    if (on) this.startsIn = null;
    else if (this.phase === 'results') {
      this.startsIn = NEXT_S;
      this.countAt = this.now();
    }
    this.publish();
    this.tell('change');
  }

  /** The next arena when shuffling: all four come up before one repeats. */
  draw() {
    if (!this.bag.length) {
      this.bag = ARENA_IDS.slice();
      for (let i = this.bag.length - 1; i > 0; i--) {
        const j = Math.floor(this.random() * (i + 1));
        [this.bag[i], this.bag[j]] = [this.bag[j], this.bag[i]];
      }
      if (this.bag[0] === this.next) this.bag.push(this.bag.shift());
    }
    return this.bag.shift();
  }

  start() {
    if (!this.mine || this.phase === 'round') return;
    const here = this.everyone().filter((id) => this.here(id));
    const drove = (id) => !!this.desc?.riders.some((r) => r.owner === id);
    const ids = [...here.filter((id) => !drove(id)), ...here.filter(drove)].slice(0, MAX_CARS); // who only watched goes first
    const used = new Set();
    const riders = ids.map((id) => {
      const m = this.me(id);
      const buddy = used.has(m.buddy) ? BUDDIES.findIndex((b, i) => !used.has(i) && !ids.some((o) => this.me(o).buddy === i)) : m.buddy;
      used.add(buddy);
      return { name: m.name, buddy, bot: false, owner: id };
    });
    const cars = Math.max(2, this.rules.cars, riders.length);
    const spare = BUDDIES.map((b, i) => i).filter((i) => !used.has(i));
    while (riders.length < cars) {
      const buddy = spare.splice(Math.floor(this.random() * spare.length), 1)[0];
      riders.push({ name: BUDDIES[buddy].name, buddy, bot: true, owner: null });
    }
    this.desc = {
      id: 1 + Math.floor(this.random() * (2 ** 31 - 2)), arena: this.next, seed: Math.floor(this.random() * 2 ** 31),
      lives: this.rules.lives, level: this.rules.level, riders,
    };
    this.phase = 'round';
    this.startsIn = null;
    this.over = false;
    this.publish();
    this.begin();
    this.tell('change');
  }

  begin() {
    this.round = new NetRound({
      desc: this.desc, self: this.link.id, now: this.now, here: (id) => this.here(id),
      send: (field, value) => this.set(field, value, { fast: true }),
    });
    this.phase = 'round';
    const snap = this.link.peers.get(this.host)?.fields.snap;
    if (this.mine) this.round.takeLead(this.term);
    else if (snap) this.round.hear(snap);
    this.tell('round', this.round);
  }

  score() {
    this.phase = 'results';
    for (const i of this.round.world.winners) {
      const p = this.roll.find((x) => x.id === this.desc.riders[i].owner);
      if (p) p.crowns++;
    }
    if (this.rules.arena === 'shuffle') this.next = this.draw();
    this.startsIn = this.held ? null : NEXT_S;
    this.countAt = this.now();
    this.publish();
    this.finish();
    this.tell('change');
  }

  finish() {
    if (this.over) return;
    this.over = true;
    if (this.round) this.round.quiet = true;
    this.set('in', null);
    this.tell('over');
  }

  close() {
    this.closed = true;
    this.fns = {};
    this.link.close();
  }
}

const playing = (state) => (state.phase === 'round' && state.desc ? state.desc.riders.filter((r) => r.owner).length : 0);

/** Does the claim of `id` count more than that of `o`? */
function beats(state, id, o) {
  if (state.weak !== o.state.weak) return o.state.weak;
  return state.term > o.state.term || (state.term === o.state.term && id < o.id);
}

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
