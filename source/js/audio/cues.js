// What a round sounds like: which effect goes with which event, how loud and from which side, and
// what goes on all the time (the motor, the wind, the sea).
//
// Cars driven on this device are up front: loud, and never far from the middle. Everybody else is
// quieter and comes from where it is on the screen.

import { P, T, HZ } from '../sim/config.js';
import { HOW, timeLeft } from '../sim/world.js';
import { toWorld } from '../sim/arenas.js';
import { EFFECTS } from './effects.js';
import { Loop } from './mixer.js';
import { rink } from '../view/arenas/rink.js';
import { roof } from '../view/arenas/roof.js';
import { ship } from '../view/arenas/ship.js';
import { table } from '../view/arenas/table.js';

const LOOK = { rink, roof, ship, table };
const SOFT = 5; // other people's bumps weaker than this are left out, there are too many of them
const SOLID = 6.5; // a bump this strong is a thunk, a weaker one a boink
const HUGE = 12.5; // and from here on it is a wham
const SAME = 8; // ticks in which two things rubbing against each other make only one sound
const [NEAR, FAR, WATCHING] = [0.32, 0.12, 0.4]; // how loud other people's business is
const STEP = 0.04; // seconds between two looks at everything that goes on all the time
const HURRY = 20; // seconds before the end from which the music hurries
const CALM = { ax: 0, gust: 0, gustIn: 0, gx: 0, gz: 0, flipIn: 0 }; // the arena after a round

const SNACK = [];
SNACK[P.GIANT] = 'burger';
SNACK[P.TURBO] = 'chilli';
SNACK[P.SPRING] = 'jelly';
SNACK[P.GRIP] = 'pineapple';
SNACK[P.BOMB] = 'potato';

// What a round needs, roughly in the order it will be heard. Without these it cannot begin:
export const FIRST = ['count#0', 'count#1', 'count#2', 'go#0', 'boink#0', 'thunk#0', 'wham#0', 'fwip#0', 'whoosh#0', 'whine#0', 'hum#0'];
const LATER = [
  'boink', 'thunk', 'wham', 'fwip', 'whoosh', 'launch', 'full', 'dive:short', 'dive:long', 'gotcha', 'ouch', 'wahwah', 'gone', 'balloons', 'land',
  'spawn', 'burger', 'chilli', 'jelly', 'pineapple', 'potato', 'burst', 'boing', 'tick', 'sizzle', 'yoink', 'uhoh', 'phew', 'bang', 'fade',
  'scramble', 'tock', 'alarm', 'wahwahwah', 'poppers', 'win', 'end',
];
const PLACE = {
  rink: ['puck', 'sea', 'crack:rink', 'drop:rink', 'bottom:rink', 'newpuck'],
  roof: ['vent', 'wind', 'howl', 'crack:roof', 'drop:roof', 'bottom:roof'],
  ship: ['crate', 'sea', 'creak', 'scrape', 'crack:ship', 'drop:ship', 'bottom:ship', 'slide'],
  table: ['pot', 'teapot', 'bowl', 'steamer', 'ratchet', 'swing', 'crack:table', 'drop:table', 'bottom:table', 'lift'],
};
/** And everything else, one version of each before the others. `arena` may be left out. */
export function later(arena) {
  const ids = [...(PLACE[arena] || []), ...LATER];
  return [0, 1, 2, 3].flatMap((k) => ids.filter((id) => k < (EFFECTS[id].takes || 1)).map((id) => `${id}#${k}`));
}

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const spot = { x: 0, z: 0 };

export class Cues {
  /** sound: the Sound that plays them. me and pan: see sound.js. */
  constructor(sound, world, { me = [], pan = () => 0 } = {}) {
    this.sound = sound;
    this.world = world;
    this.me = me;
    this.pan = pan;
    this.deep = LOOK[world.A.id].look.deep;
    this.fall = Math.sqrt((-2 * this.deep) / T.gravity); // seconds down to what lies below
    this.cars = world.cars.map((c) => ({ down: !c.alive, dive: null })); // down: it has arrived there
    this.bodies = world.bodies.map((b) => ({ down: b.y < 0 }));
    this.last = new Map(); // what rubbed against what: { tick, s }
    this.loops = {};
    this.wait = 0;
    this.second = Infinity;
    this.held = 0; // seconds a full charge has been held
    this.oops = false; // the round ended with somebody here driving off the edge
    this.lean = 0; // what the ship did when we last looked, and whether it was leaning over further
    this.rising = false;
    this.turning = false; // the table is about to
    this.pot = world.A.statics.find((s) => s.kind === 'pot' && s.until > world.tick);
  }

  end() {
    for (const id in this.loops) this.loops[id].end();
  }

  // ---------------------------------------------------------------- playing

  /** -1 left .. 1 right */
  side(x, z) {
    return clamp(this.pan(x, z) || 0, -1, 1);
  }

  /** How far it is from there to the nearest car of ours. Infinity if we are out of the game, or here to watch. */
  distance(x, z) {
    const { cars } = this.world;
    let d = Infinity;
    for (const i of this.me) if (cars[i].alive) d = Math.min(d, Math.hypot(cars[i].x - x, cars[i].z - z));
    return d;
  }

  /** How loud other people's business is over there: the nearer to us, the louder. */
  near(x, z) {
    const d = this.distance(x, z);
    return d === Infinity ? WATCHING : NEAR + (FAR - NEAR) * clamp((d - 4) / 14, 0, 1);
  }

  /** Plays an effect where it happens. mine: by or to a car on this device, or 0..1 how much it matters here. */
  at(id, x, z, mine, { gain = 1, ...more } = {}) {
    if (+mine === 1) return this.sound.cue(id, { gain, pan: this.side(x, z) * 0.4, rank: 2, ...more });
    const loud = gain * Math.max(+mine, this.near(x, z));
    return this.sound.cue(id, { gain: loud, pan: this.side(x, z) * 0.85, rank: 1, again: 0.12, ...more });
  }

  /** The same where a car is. */
  by(id, i, more) {
    const c = this.world.cars[i];
    return this.at(id, c.x, c.z, this.me.includes(i), more);
  }

  loop(id, gain, rate, pan) {
    this.loops[id] ||= new Loop(this.sound.mixer, () => this.sound.take(id));
    this.loops[id].set(this.sound.volume.effects ? gain : 0, rate, pan);
  }

  /** False when the same two things have just made a sound and this one is not much harder. */
  fresh(key, s) {
    const { tick } = this.world;
    const was = this.last.get(key);
    if (was && Math.abs(tick - was.tick) < SAME && s < was.s * 1.4) return false;
    this.last.set(key, { tick, s });
    return true;
  }

  // ---------------------------------------------------------------- events

  event(e) {
    this['on_' + e.k]?.(e);
  }

  on_count({ n }) {
    this.sound.cue('count', { take: 3 - n, rank: 4 });
  }

  on_go() {
    this.sound.cue('go', { rank: 4 });
  }

  on_bump({ a, b, x, z, s, sprung }) {
    const mine = this.me.includes(a) || this.me.includes(b);
    if ((!mine && s < SOFT) || !this.fresh(a < b ? a * 8 + b : b * 8 + a, s)) return;
    const { cars } = this.world;
    const big = Math.max(cars[a].size, cars[b].size) > 1.25 ? 0.8 : 1; // a giant sounds like one
    if (sprung >= 0) {
      this.at('boing', x, z, mine, { rank: mine ? 3 : 1 });
      this.sound.duck(mine ? 0.3 : 0.12);
    } else if (s < SOLID) {
      const k = s / SOLID;
      this.at('boink', x, z, mine, { gain: 0.45 + 0.55 * k, rate: big * (1.14 - 0.22 * k) });
    } else if (s < HUGE) {
      const k = (s - SOLID) / (HUGE - SOLID);
      this.at('thunk', x, z, mine, { gain: 0.65 + 0.35 * k, rate: big * (1.07 - 0.12 * k) });
    } else {
      const k = Math.min(1, (s - HUGE) / 9);
      this.at('wham', x, z, mine, { gain: 0.78 + 0.22 * k, rate: big * (1.05 - 0.12 * k), rank: mine ? 3 : 1 });
      this.sound.duck((mine ? 0.25 : 0.1) * (1 + k));
    }
  }

  on_thud({ i, x, z, s, what }) {
    const mine = this.me.includes(i);
    if ((!mine && s < SOFT) || !this.fresh(what + i, s)) return;
    const k = clamp((s - 2) / 9, 0, 1);
    this.at(what, x, z, mine, { gain: 0.4 + 0.6 * k, rate: 1.08 - 0.13 * k });
  }

  on_boost({ i, q, x, z }) {
    const mine = this.me.includes(i);
    const id = q < 0.35 ? 'fwip' : q < 0.8 ? 'whoosh' : 'launch';
    if (mine) this.at(id, x, z, true);
    else if (q >= 0.35 || this.distance(x, z) < 8) this.at(id, x, z, 0, { gain: 0.8, rank: 0 }); // a tap only from close by
  }

  on_full({ i }) {
    if (this.me.includes(i)) this.by('full', i);
  }

  on_pick({ i, type }) {
    if (SNACK[type]) this.by(SNACK[type], i);
  }

  on_spawn({ x, z }) {
    this.at('spawn', x, z, 0, { gain: 1.7, rank: 0 });
  }

  on_fade({ i }) {
    if (this.me.includes(i)) this.by('fade', i);
  }

  on_blast({ i, x, z }) {
    this.at('burst', x, z, this.me.includes(i) || 0.7, { rank: 3 });
    this.sound.duck(0.35);
  }

  on_tick({ i, left }) {
    this.by('tick', i, { take: Math.round(left / (left < 60 ? 10 : 30)) & 1, rate: 1.4 - (0.4 * left) / (T.bombS * HZ), rank: 2 });
  }

  on_pass({ from, to }) {
    this.by('yoink', to);
    if (this.me.includes(to)) this.by('uhoh', to, { after: 0.14 });
    else if (this.me.includes(from)) this.by('phew', from, { after: 0.2 });
  }

  on_boom({ i, x, z }) {
    this.at('bang', x, z, this.me.includes(i) || 0.7, { rank: 3 });
    this.sound.duck(0.45);
  }

  on_crack({ i }) {
    this.tile('crack:', i);
  }

  on_tile({ i }) {
    this.tile('drop:', i);
    const { statics, tiles } = this.world.A;
    // Whatever stood on it arrives below a moment later.
    for (const s of statics) if (s.tile === i && s.until === tiles[i].fall) this.at(s.kind, spot.x, spot.z, 0.5, { after: this.fall, rate: 0.85, rank: 0 });
  }

  tile(kind, i) {
    const { A, tick } = this.world;
    toWorld(A, A.tiles[i].x, A.tiles[i].z, tick, spot);
    this.at(kind + A.id, spot.x, spot.z, 0, { gain: 1.7, rank: 0 }); // it matters a lot when we are next to it
  }

  on_fall({ i, x, z }) {
    this.cars[i].dive = this.fallen(this.fall > 1.1 ? 'dive:long' : 'dive:short', i, x, z);
  }

  /** Car i on its way down. It matters a lot when it is ours, or when we did it. */
  fallen(id, i, x, z) {
    const mine = this.me.includes(i) ? 1 : this.me.includes(this.world.cars[i].by) ? 0.75 : 0;
    return this.at(id, x, z, mine, { gain: mine ? 1 : 0.6 });
  }

  on_ko({ v, by, how, lives, left }) {
    const { sound, me, world } = this;
    const own = me.includes(v) && by < 0 && how !== HOW.FLOOR; // nobody else to blame
    if (left <= (world.n > 1 ? 1 : 0)) this.oops = own; // that was the last one, see on_over
    else if (me.includes(by)) {
      sound.cue('gotcha', { take: clamp(world.cars[by].kos, 1, 4) - 1, rank: 4 });
      sound.duck(0.35);
    } else if (me.includes(v)) {
      // First the splash, then the trombone. A car counts as lost a good quarter of a second into its fall.
      sound.cue(own ? (lives ? 'wahwah' : 'wahwahwah') : 'ouch', { after: Math.min(1.1, this.fall) + 0.1, rank: 4 });
    } else this.by('gone', v, { rank: 0 });
  }

  on_back({ i }) {
    this.by('balloons', i, { gain: this.me.includes(i) ? 1 : 0.7, rank: 1 });
  }

  on_land({ i }) {
    this.by('land', i);
  }

  on_save({ i }) {
    this.by('scramble', i, { gain: this.me.includes(i) ? 1 : 0.6 });
  }

  on_drop({ what, x, z }) {
    if (what === 'crate') this.at('slide', x, z, 0.9, { rank: 2 });
    else this.at('dive:short', x, z, 0.5, { rate: 1.3, rank: 1 });
  }

  on_puck({ x, z }) {
    this.at('newpuck', x, z, 0, { gain: 1.5 });
  }

  on_over({ winners }) {
    const { me, sound } = this;
    const { x, z } = this.world.cars[winners[0]];
    sound.cue('poppers', { pan: this.side(x, z) * 0.4, rank: 4 });
    if (!me.length || winners.some((i) => me.includes(i))) sound.finale('win', 0.65);
    else if (this.oops) sound.finale('wahwahwah', 1);
    else sound.finale('end', 0.65);
  }

  // ---------------------------------------------------------------- all the time

  frame(world, dt) {
    this.below();
    if (world.phase === 1) this.clock(timeLeft(world));
    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait = STEP;
    this.motor();
    this.fuse();
    // After a round the world stands still at some point, perhaps in the middle of a gust.
    this[world.A.id](world.phase === 2 ? CALM : world.env);
  }

  /** Whatever falls meets something in the end: the water, the street, the tablecloth. */
  below() {
    const { cars, bodies } = this.world;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      const s = this.cars[i];
      if (c.alive) {
        s.down = false;
        // Online a fall can turn out not to have happened.
        if (s.dive && c.y >= 0 && !c.edge) s.dive = this.sound.cut(s.dive);
      } else if (!s.down && c.y < this.deep) {
        s.down = true;
        s.dive = this.sound.cut(s.dive);
        this.fallen('bottom:' + this.world.A.id, i, c.x, c.z);
      }
    }
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      const s = this.bodies[i];
      if (b.y >= 0) s.down = false;
      else if (!s.down && b.y < this.deep) {
        s.down = true;
        this.at('bottom:' + this.world.A.id, b.x, b.z, b.r ? 0.5 : 0.9, { rate: b.r ? 1.3 : 0.78 }); // a puck or a container
      }
    }
  }

  clock(left) {
    const second = Math.ceil(left);
    if (second !== this.second && second > 0 && second <= 10) {
      this.sound.cue(second <= 3 ? 'alarm' : 'tock', { take: second <= 3 ? 0 : second & 1, gain: 1 - second * 0.04, rank: 4 });
    }
    this.second = second;
    if (left <= HURRY) this.sound.hurry();
  }

  /** The hum of our own car, the fastest one if there are several, and its charge. */
  motor() {
    const { cars, env, phase } = this.world;
    let speed = -1;
    let charge = 0;
    for (const i of this.me) {
      const c = cars[i];
      if (!c.alive || c.y !== 0 || phase === 2) continue;
      speed = Math.max(speed, Math.hypot(c.vx + env.omega * c.z, c.vz - env.omega * c.x)); // as seen from the floor
      if (c.hold) charge = Math.max(charge, c.charge, 0.01);
    }
    const k = clamp(speed / 17, 0, 1);
    this.loop('hum', speed < 0 ? 0 : 0.4 + 0.6 * k, 0.72 + 0.7 * k);
    // Held for long, a full charge would get on everybody's nerves.
    this.held = charge === 1 ? this.held + STEP : 0;
    const tremble = charge === 1 ? 0.05 * Math.sin(this.held * 45) : 0;
    this.loop('whine', charge ? (0.35 + 0.65 * charge) * clamp(1.6 - this.held, 0.25, 1) : 0, 1 + 1.4 * charge + tremble);
  }

  /** The hot potato hisses, more and more. */
  fuse() {
    let gain = 0;
    let at = null;
    for (const c of this.world.cars) {
      if (c.bomb <= 0 || !c.alive || this.world.phase === 2) continue;
      gain = (this.me.includes(c.i) ? 1 : this.near(c.x, c.z)) * (1 - (0.5 * c.bomb) / (T.bombS * HZ));
      at = c;
    }
    this.loop('sizzle', gain, 1.15 - 0.25 * gain, at ? this.side(at.x, at.z) * 0.6 : 0);
  }

  // Each arena has its own air. `env` is what it is doing, see js/sim/arenas.js.

  rink() {
    this.loop('sea', 0.5, 1.1);
  }

  roof({ gust, gustIn, gx, gz }) {
    const pan = gust || gustIn ? this.side(-gx * 9, -gz * 9) * 0.6 : 0; // where it comes from
    this.loop('wind', 0.16 + 0.7 * Math.max(gust, 0.3 * gustIn), 0.88 + 0.3 * gust, pan);
    this.loop('howl', Math.max(0.65 * gust, 0.55 * gustIn), 0.8 + 0.25 * gustIn + 0.35 * gust, pan);
  }

  ship({ ax }) {
    this.loop('sea', 1);
    // Timber and steel complain when the deck stops leaning one way and comes back.
    const rising = Math.abs(ax) > Math.abs(this.lean);
    if (this.rising && !rising && Math.abs(ax) > 1.5) this.at('creak', Math.sign(ax) * 8, 0, 0.5 + 0.05 * Math.abs(ax), { rank: 0 });
    this.rising = rising;
    this.lean = ax;
    let speed = 0;
    let at = null;
    for (const b of this.world.bodies) {
      if (b.y < 0 || this.world.phase === 2) continue;
      const v = Math.hypot(b.vx, b.vz);
      if (v <= speed) continue;
      speed = v;
      at = b;
    }
    this.loop('scrape', speed > 0.3 ? Math.min(1, speed / 5) : 0, 0.8 + 0.05 * Math.min(8, speed), at ? this.side(at.x, at.z) * 0.7 : 0);
  }

  table({ flipIn }) {
    const { world, pot } = this;
    if (flipIn && !this.turning) this.sound.cue('ratchet', { rank: 2 });
    if (!flipIn && this.turning && world.phase === 1) this.sound.cue('swing', { rank: 2 });
    this.turning = flipIn > 0;
    if (!pot || world.tick < pot.until) return;
    this.pot = null;
    // It is cleared away. Or was that the floor under it?
    if (world.A.tiles[pot.tile].fall > world.tick) this.sound.cue('lift', { rank: 2 });
  }
}
