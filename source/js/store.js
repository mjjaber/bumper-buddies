// What this device remembers between visits. In a private window or a sandboxed frame there may be
// no storage, or it refuses: then everything simply lasts as long as the page.

import { ARENA_IDS } from './sim/arenas.js';
import { BUDDIES, MAX_CARS } from './sim/config.js';

const KEY = 'bumper-buddies';
export const NAME_MAX = 12;

const int = (lo, hi) => (v) => Number.isInteger(v) && v >= lo && v <= hi;
const among = (list) => (v) => list.includes(v);
const yes = (v) => typeof v === 'boolean';
const buddy = int(0, BUDDIES.length - 1);
const listOf = (test, n) => (v) => Array.isArray(v) && v.length <= n && v.every(test);

// Each thing with the value it starts at and a test, because what is stored may be old or damaged.
const FIELDS = {
  name: ['', (v) => typeof v === 'string' && v.length <= NAME_MAX * 2],
  buddy: [0, buddy],
  arena: ['shuffle', among(['shuffle', ...ARENA_IDS])],
  cars: [6, int(2, MAX_CARS)],
  level: ['normal', among(['easy', 'normal', 'hard'])],
  bag: [['roof', 'ship', 'table', 'rink'], listOf(among(ARENA_IDS), 4)], // arenas still to come when shuffling

  players: [2, int(2, 4)], // on one screen
  crew: [[0, 1, 2, 3], (v) => listOf(buddy, 4)(v) && v.length === 4 && new Set(v).size === 4], // and their buddies
  bots: [2, int(0, MAX_CARS - 2)],

  sound: [8, int(0, 10)],
  music: [6, int(0, 10)],
  buzz: [true, yes],
  lefty: [false, yes],
  quality: ['auto', among(['auto', 'low', 'high'])],
  cool: [true, yes], // no more than sixty pictures a second
  fps: [false, yes],

  taught: [false, yes], // the lessons of the very first round are done
  explained: [[], listOf(int(0, 99), 7)], // how often each snack has been explained, by type
};

function load() {
  let old = {};
  try {
    old = JSON.parse(localStorage.getItem(KEY)) || {};
  } catch {}
  const out = {};
  for (const [k, [start, test]] of Object.entries(FIELDS)) out[k] = test(old[k]) ? old[k] : start;
  return out;
}

export const saved = load();

export function save(patch) {
  for (const k in patch) if (FIELDS[k]?.[1](patch[k])) saved[k] = patch[k];
  try {
    localStorage.setItem(KEY, JSON.stringify(saved));
  } catch {}
}

/** The arena to play next: the chosen one, or when shuffling the next out of the bag. */
export function drawArena() {
  if (saved.arena !== 'shuffle') return saved.arena;
  let bag = saved.bag.slice();
  const next = bag.shift();
  if (!bag.length) {
    bag = ARENA_IDS.slice().sort(() => Math.random() - 0.5);
    if (bag[0] === next) bag.push(bag.shift());
  }
  save({ bag });
  return next;
}
