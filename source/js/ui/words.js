// What the game says about itself while it is going on, and the silly prizes afterwards.
//
// {a} is who did it and {v} who fell; {V} is {v} at the start of a sentence. Either can turn into
// "you", so every line is in the past tense and says nothing about his, her or their.

import { HOW } from '../sim/world.js';
import { ARENAS } from '../sim/arenas.js';
import { HZ, P } from '../sim/config.js';

const HIT = {
  any: ['{a} booted {v} off', '{a} sent {v} packing', '{a} showed {v} the edge', '{v} did not see {a} coming', '{a} and {v} met. {V} left',
    '{a} gave {v} a little push'],
  rink: ['{a} sent {v} for a cold swim', '{a} taught {v} ice diving', '{a} dunked {v}', '{a} body-checked {v} into the water'],
  roof: ['{a} sent {v} down the quick way', '{a} gave {v} a flying lesson', '{a} helped {v} skip the stairs'],
  ship: ['{a} booted {v} overboard', '{a} fed {v} to the fish', '{a} made {v} walk the plank', '{a} unloaded {v} early'],
  table: ['{a} cleared {v} off the table', '{a} sent {v} back to the kitchen', '{a} left {v} as a tip', '{a} asked for the bill. {V} paid'],
};

// When a snack or the puck had a part in it.
const WITH = {
  potato: ['{a} handed {v} a hot potato', '{a} passed the potato. {V} kept it'],
  soda: ['{a} shook the can. {V} flew', '{a} sprayed {v} off the floor'],
  jelly: ['{v} bounced off {a} and kept going', '{a} wobbled. {V} flew'],
  puck: ['{a} got {v} with the puck'],
  giant: ['{a} sat on {v}', '{a} flattened {v}', '{a} got big. {V} noticed'],
  revenge: ['{a} got {v} back', 'Payback: {a} got {v}'],
};

const RAMMED = {
  any: ['{v} rammed thin air', '{v} missed everybody and kept going', '{v} outran the floor', '{v} won a race nobody else was in', '{v} boosted into next week'],
  rink: ['{v} remembered that ice has no brakes', '{v} braked. The ice did not care'],
  roof: ['{v} took off without wings', '{v} aimed for the next roof'],
  ship: ['{v} jumped ship at full speed', '{v} tried to drive to shore'],
  table: ['{v} left without paying', '{v} rushed out before dessert'],
};

const DROVE = {
  any: ['{v} forgot where the floor ends', '{v} looked away for one second', '{v} took a wrong turn', '{v} drove off. Nobody helped'],
  rink: ['{v} slid, and slid, and slid', '{v} slid right out of the rink'],
  roof: ['{v} got blown off the roof', '{v} lost an argument with the wind'],
  ship: ['{v} rolled overboard', '{v} let go of the ship'],
  table: ['{v} got dizzy and got off', '{v} got off while it was moving'],
};

const FLOOR = {
  any: ['{v} trusted the wrong tile', 'The floor left without {v}', '{v} ran out of floor', '{v} stayed for the view'],
  rink: ['{v} found the thin ice'],
  roof: ['{v} stood on the wrong bit of roof'],
  ship: ['{v} went down with the ship'],
  table: ['{v} ran out of table'],
};

const HELD = ['{v} held the potato too long', '{v} loved that potato too much'];
const SELF = ['You knocked yourself out', 'You aimed at them and hit yourself']; // only ever about you

const recent = []; // lines used lately, so that none comes back too soon

function draw(...lists) {
  const all = lists.flat();
  const fresh = all.filter((l) => !recent.includes(l));
  const pool = fresh.length ? fresh : all;
  const line = pool[Math.floor(Math.random() * pool.length)];
  recent.push(line);
  if (recent.length > 9) recent.shift();
  return line;
}

const upper = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** Remembers what hit whom, so that a fall a moment later can be put down to it. */
export class Story {
  /** me: the car that is "you" here, or -1 */
  constructor(world, me) {
    this.world = world;
    this.me = me;
    this.last = world.cars.map(() => ({ what: null, at: -999 }));
  }

  name(i) {
    return i === this.me ? 'you' : this.world.riders[i].name;
  }

  event(e) {
    const { cars } = this.world;
    if (e.k === 'boom') this.note(e.i, 'potato');
    else if (e.k === 'blast') {
      for (const c of cars) if (c.i !== e.i && c.by === e.i && Math.hypot(c.x - e.x, c.z - e.z) < e.r + 3) this.note(c.i, 'soda');
    } else if (e.k === 'thud' && e.what === 'puck' && cars[e.i].by >= 0) this.note(e.i, 'puck');
    else if (e.k === 'bump') {
      const by = e.hurt === e.a ? e.b : e.a;
      this.note(e.hurt, e.sprung === by ? 'jelly' : cars[by].size > 1.3 || cars[by].power === P.GIANT ? 'giant' : null);
    }
  }

  note(i, what) {
    this.last[i].what = what;
    this.last[i].at = this.world.tick;
  }

  /** The line for a `ko` event: { text, own }. */
  ko(e) {
    const { world } = this;
    const id = world.A.id;
    const { what, at } = this.last[e.v];
    const why = world.tick - at < 4 * HZ ? what : null;
    const own = e.by < 0;
    let line;
    if (!own) {
      const before = world.kos.filter((k) => k.v === e.by || k.v === e.v).slice(0, -1).pop();
      if (before && before.v === e.by && before.by === e.v && Math.random() < 0.6) line = draw(WITH.revenge);
      else line = why ? draw(WITH[why]) : draw(HIT[id], HIT[id], HIT.any);
    } else if (why === 'potato') line = draw(HELD);
    else if (e.how === HOW.BOOSTED) line = draw(RAMMED[id], RAMMED.any, e.v === this.me ? SELF : []);
    else if (e.how === HOW.FLOOR) line = draw(FLOOR[id], FLOOR.any);
    else line = draw(DROVE[id], DROVE.any);
    const a = own ? '' : this.name(e.by);
    const v = this.name(e.v);
    return { text: upper(line.replaceAll('{a}', a).replaceAll('{v}', v).replaceAll('{V}', upper(v))), own };
  }
}

const times = (n) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
const seconds = (s) => (s < 1.5 ? 'one second' : `${Math.round(s)} seconds`);

/**
 * One or two prizes nobody asked for: [{ i, title, line }]. `rows` comes from results(), `mine`
 * lists the cars driven here, which get picked first, and `name(i)` is what to call a car.
 */
export function awards(world, rows, mine, name) {
  const out = [];
  const best = (fn, from = rows) => from.reduce((a, r) => (a === null || fn(r) > fn(a) ? r : a), null);
  const add = (r, title, line, weight) => r && out.push({ i: r.i, title, line, weight: weight + (mine.includes(r.i) ? 2 : 0) + Math.random() });

  const own = best((r) => r.own);
  if (own.own > 1) add(own, 'Own goal champion', `Knocked out by nobody, ${times(own.own)}`, own.own * 2);
  else if (own.own) add(own, 'Own goal', 'Knocked out by nobody at all', 2);
  const robbed = best((r) => r.kos, rows.filter((r) => !r.won));
  if (robbed?.kos > 1) add(robbed, 'Robbed', `${robbed.kos} knock-offs and still no win`, robbed.kos);
  const shy = best((r) => r.lasted, rows.filter((r) => !r.hits && r.lasted > 12));
  add(shy, 'Good manners', `Touched nobody for ${seconds(shy?.lasted)}`, 4);
  const quiet = rows.find((r) => r.won && !r.kos);
  add(quiet, 'Sneaky', 'Won without knocking anyone off', 3);
  const first = best((r) => -r.lasted, rows.filter((r) => !r.lives));
  if (first?.lasted < 40) add(first, 'Early night', `Out for good after ${seconds(first.lasted)}`, 2);
  const wild = best((r) => r.hits);
  if (wild.hits > 11) add(wild, 'No brakes', `Bumped into somebody ${wild.hits} times`, 1);
  const pairs = new Map();
  for (const k of world.kos) if (k.by >= 0) pairs.set(k.by * 8 + k.v, (pairs.get(k.by * 8 + k.v) || 0) + 1);
  const [key, n] = [...pairs].sort((a, b) => b[1] - a[1])[0] || [];
  if (n > 1) add(rows.find((r) => r.i === key >> 3), 'Holds a grudge', `Knocked ${name(key & 7)} off ${times(n)}`, n + 1);

  out.sort((a, b) => b.weight - a.weight);
  const picked = [];
  for (const a of out) if (picked.length < 2 && !picked.some((p) => p.i === a.i)) picked.push(a);
  return picked;
}

const PLACES = ['', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];
export const placeName = (n) => PLACES[n] || `${n}th`;

/** "Mochi", "Mochi and Dill", "Mochi, Dill and Rusty" */
export const listNames = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

/** "Shuffle, 6 cars, normal rivals" */
export const rulesLine = ({ arena, cars, level, lives }) =>
  [arena === 'shuffle' ? 'Shuffle' : ARENAS[arena].name, `${cars} cars`, `${level} rivals`, lives && (lives === 1 ? '1 life' : `${lives} lives`)]
    .filter(Boolean).join(', ');
