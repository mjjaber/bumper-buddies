// What the people in a room send each other, and the checks on everything that comes in.
// Each person publishes up to four fields over the link (see link.js):
//
//   me     { n name, b buddy, a 1 while their page is hidden, v version }
//   host   the state of the room, from whoever runs it
//   snap   the round as it stands, about 20 times a second, from whoever runs the room
//   in     what a driver's hands are doing, about 20 times a second, from every driver
//
// Nothing read here can throw or carry anything but numbers, known words and cleaned names.

import { ARENA_IDS } from '../sim/arenas.js';
import { BUDDIES, MAX_CARS } from '../sim/config.js';

export const VERSION = 1;
export const LEVELS = ['easy', 'normal', 'hard'];
export const PHASES = ['lobby', 'round', 'results'];
export const NAME_MAX = 12;
export const MAX_PEOPLE = 12;

const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const num = (v) => typeof v === 'number' && Number.isFinite(v);
const id = (v) => typeof v === 'string' && v.length > 0 && v.length <= 40;

/** Letters, digits and a little punctuation, twelve at most. Never empty. */
export function cleanName(s, fallback = 'Player') {
  const t = String(s ?? '').normalize('NFC').replace(/[^\p{L}\p{N}\p{M} ._'!?-]/gu, '').replace(/\s+/g, ' ').trim();
  return Array.from(t).slice(0, NAME_MAX).join('').trim() || fallback;
}

export const writeMe = (m) => ({ n: m.name, b: m.buddy, a: m.away ? 1 : 0, v: VERSION });

export function readMe(v) {
  if (!v || typeof v !== 'object') return null;
  return { name: cleanName(v.n), buddy: int(v.b, 0, BUDDIES.length - 1) ? v.b : 0, away: v.a === 1, version: int(v.v, 1, 999) ? v.v : 0 };
}

// ---------------------------------------------------------------- the room

/**
 * room: { root, term, weak, rules: { arena, lives, cars, level }, next, phase, startsIn, roll: [{ id, crowns }], desc }
 * desc, the round being played: { id, arena, seed, lives, level, riders: [{ name, buddy, bot, owner }] }
 */
export function writeHost(r) {
  const a = ARENA_IDS;
  const d = r.desc;
  return {
    i: r.root,
    t: r.term,
    w: r.weak ? 1 : 0,
    r: [a.indexOf(r.rules.arena), r.rules.lives, r.rules.cars, LEVELS.indexOf(r.rules.level)],
    x: a.indexOf(r.next),
    p: PHASES.indexOf(r.phase),
    c: r.startsIn ?? -1,
    o: r.roll.map((p) => [p.id, p.crowns]),
    g: d ? [d.id, a.indexOf(d.arena), d.seed, d.lives, LEVELS.indexOf(d.level), d.riders.map((c) => [c.name, c.buddy, c.owner || 0])] : 0,
  };
}

export function readHost(v) {
  if (!v || typeof v !== 'object' || !int(v.i, 0, 2 ** 31) || !int(v.t, 0, 1e6)) return null;
  const r = v.r;
  if (!Array.isArray(r) || !int(r[0], -1, ARENA_IDS.length - 1) || !int(r[1], 1, 5) || !int(r[2], 2, MAX_CARS) || !int(r[3], 0, 2)) return null;
  if (!int(v.x, 0, ARENA_IDS.length - 1) || !int(v.p, 0, 2) || !int(v.c, -1, 99)) return null;
  if (!Array.isArray(v.o) || v.o.length > 24) return null;
  const roll = [];
  for (const p of v.o) if (Array.isArray(p) && id(p[0]) && int(p[1], 0, 999)) roll.push({ id: p[0], crowns: p[1] });
  const desc = v.g ? readDesc(v.g) : null;
  if (v.g && !desc) return null;
  return {
    root: v.i, term: v.t, weak: v.w === 1, rules: { arena: r[0] < 0 ? 'shuffle' : ARENA_IDS[r[0]], lives: r[1], cars: r[2], level: LEVELS[r[3]] },
    next: ARENA_IDS[v.x], phase: PHASES[v.p], startsIn: v.c < 0 ? null : v.c, roll, desc,
  };
}

function readDesc(g) {
  if (!Array.isArray(g) || !int(g[0], 1, 2 ** 31) || !int(g[1], 0, ARENA_IDS.length - 1) || !int(g[2], 0, 2 ** 31) || !int(g[3], 1, 5) || !int(g[4], 0, 2)) return null;
  const list = g[5];
  if (!Array.isArray(list) || list.length < 1 || list.length > MAX_CARS) return null;
  const riders = [];
  for (const c of list) {
    if (!Array.isArray(c) || !int(c[1], 0, BUDDIES.length - 1)) return null;
    const owner = id(c[2]) ? c[2] : null;
    riders.push({ name: cleanName(c[0]), buddy: c[1], bot: !owner, owner });
  }
  return { id: g[0], arena: ARENA_IDS[g[1]], seed: g[2], lives: g[3], level: LEVELS[g[4]], riders };
}

// ---------------------------------------------------------------- the round

// Things that happened and must not be missed travel with the next few snapshots.
const KEYS = {
  ko: ['v', 'by', 'how', 'x', 'z', 'lives', 'left'],
  pick: ['i', 'type', 'id', 'x', 'z'],
  blast: ['i', 'x', 'z', 'r'],
  boom: ['i', 'x', 'z'],
  pass: ['from', 'to'],
  back: ['i', 'x', 'z'],
  over: ['time'],
};
const KINDS = Object.keys(KEYS);
export const TOLD = new Set(KINDS);
const CAR_KEYS = new Set(['v', 'i', 'from', 'to']);

export function writeEvent(e) {
  const out = [KINDS.indexOf(e.k), ...KEYS[e.k].map((k) => Math.round(+e[k] * 10) / 10)];
  if (e.k === 'over') out.push(...e.winners);
  return out;
}

export function readEvent(a, cars) {
  if (!Array.isArray(a) || a.length > 16 || !a.every(num) || !int(a[0], 0, KINDS.length - 1)) return null;
  const k = KINDS[a[0]];
  const e = { k };
  if (a.length < KEYS[k].length + 1) return null;
  for (let j = 0; j < KEYS[k].length; j++) {
    const key = KEYS[k][j];
    if (CAR_KEYS.has(key) && !int(a[j + 1], 0, cars - 1)) return null;
    e[key] = a[j + 1];
  }
  if (k === 'ko' && !int(e.by, -1, cars - 1)) return null;
  if (k === 'over') {
    e.time = !!e.time;
    e.winners = a.slice(2).filter((i) => int(i, 0, cars - 1));
  }
  return e;
}

/**
 * snap: [round id, term, acks, slacks, told, ...packed world]
 *   acks    for each car, the number of the last change of hands that is part of this snapshot
 *   slacks  for each car, how many ticks early its news has been arriving (null when it has no driver)
 *   told    [[number, ...event], ...]
 */
export function readSnap(v, n) {
  if (!Array.isArray(v) || v.length < 10 || !int(v[0], 1, 2 ** 31) || !int(v[1], 0, 1e6)) return null;
  const [round, term, acks, slacks, told, ...world] = v;
  if (!Array.isArray(acks) || acks.length !== n || !acks.every(num) || !Array.isArray(slacks) || slacks.length !== n || !Array.isArray(told) || told.length > 40) return null;
  return { round, term, acks, slacks: slacks.map((s) => (num(s) ? s : null)), told: told.filter((t) => Array.isArray(t) && int(t[0], 0, 1e9)), world };
}

/**
 * in: [round id, the driver's own tick, number of the first change, then t, x, z, held for each change]
 * x and z are hundredths.
 */
export function writeIn(round, tick, list) {
  const out = [round, tick, list.length ? list[0].n : 0];
  for (const e of list) out.push(e.t, Math.round(e.x * 100), Math.round(e.z * 100), e.h);
  return out;
}

export function readIn(v) {
  if (!Array.isArray(v) || v.length < 3 || v.length > 3 + 4 * 64 || !v.every(num)) return null;
  const list = [];
  for (let i = 3, n = v[2]; i + 3 < v.length; i += 4, n++) {
    const x = Math.max(-100, Math.min(100, v[i + 1])) / 100;
    const z = Math.max(-100, Math.min(100, v[i + 2])) / 100;
    list.push({ n, t: v[i], x, z, h: v[i + 3] ? 1 : 0 });
  }
  return { round: v[0], tick: v[1], list };
}
