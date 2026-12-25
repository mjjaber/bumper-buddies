// The four arenas: their floor plans, the order their floors break up in, and what
// makes each one awkward to drive on. Everything here is a pure function of
// (arena, seed, player count, tick), so online players never have to send any of it.
//
// Axes: x points right, z points toward the camera when the phone is upright. The
// long side of an arena always runs along z.

import { HZ, GO, END, AFTER, WARN } from './config.js';

export const TAU = Math.PI * 2;

/** A small seeded random stream: rand(7)() gives the same numbers on every device. */
export function rand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const lerp = (a, b, k) => a + (b - a) * k;
const smooth = (k) => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));

export const ARENAS = {
  rink: {
    id: 'rink',
    name: 'Ice rink',
    line: 'Barely any grip, and a puck that hits back',
    round: { ax: 8.8, az: 11.6, p: 3, rings: [0, 0.27, 0.45, 0.63, 0.81, 1], segs: [1, 5, 8, 11, 14], ragged: 0.22 },
    waves: [[19, 28], [39, 49], [58, 67], [75, 81]],
    order: 'random',
    phys: { accel: 13, drag: 1.3, grip: 1.7, holdDrag: 1.5, dashDrag: 0.95, dashGrip: 1.2, stunDrag: 1.05 },
    shove: 0.78, // hits carry further on ice, so they start softer
  },
  roof: {
    id: 'roof',
    name: 'Rooftop',
    line: 'Watch the windsock. The gusts are not kidding',
    grid: { cols: 8, rows: 9, s: 2.12 },
    waves: [[18, 28], [38, 49], [58, 68], [76, 81]],
    order: 'sweep',
    keep: 4, // tiles of the last layer that never fall
    wind: { first: 9, every: [11, 14.5], lasts: 2.7, warn: 1.4, push: [9.5, 15] },
    statics: [
      { kind: 'vent', c: 2, r: 2.5, rad: 1.05 },
      { kind: 'vent', c: 5, r: 5.5, rad: 1.05 },
    ],
  },
  ship: {
    id: 'ship',
    name: 'Cargo ship',
    line: 'The deck tilts and the containers slide',
    grid: { cols: 7, rows: 10, s: 2.24 },
    waves: [[18, 27], [37, 49], [58, 69], [76, 81]],
    order: 'ends',
    keep: 4,
    sway: { roll: [3, 9.5], pitch: [1.6, 5], rollS: 7.4, pitchS: 9.9 },
    crates: [
      { x: -0.9, z: -4.6, hx: 1.05, hz: 2.1 },
      { x: 1.0, z: 4.9, hx: 1.05, hz: 2.1 },
      { x: 3.6, z: -0.6, hx: 1.05, hz: 2.1 },
    ],
  },
  table: {
    id: 'table',
    name: 'Dinner table',
    line: 'The table spins. So does your stomach',
    round: { ax: 9.9, az: 9.9, p: 2, rings: [0, 0.29, 0.47, 0.65, 0.82, 1], segs: [1, 6, 8, 12, 16], ragged: 0 },
    waves: [[18, 28], [38, 49], [58, 68], [75, 81]],
    order: 'sweep',
    spin: { speeds: [0.34, -0.46, 0.58, -0.7, 0.85], every: 17, turn: 2.6 },
    statics: [
      { kind: 'pot', at: 0, a: 0, rad: 1.3, until: 56 },
      { kind: 'steamer', at: 5.6, a: 0.5, rad: 1.0 },
      { kind: 'teapot', at: 5.6, a: 2.6, rad: 0.95 },
      { kind: 'bowl', at: 5.6, a: 4.7, rad: 0.9 },
    ],
  },
};

export const ARENA_IDS = Object.keys(ARENAS);

// Fewer cars get a smaller floor, so two players meet as often as eight do.
const SCALE = [0.8, 0.8, 0.8, 0.85, 0.9, 0.94, 0.97, 1, 1.03];

/** Everything fixed about one round's arena. */
export function buildArena(id, seed, n) {
  const def = ARENAS[id];
  const r = rand((seed ^ 0x51f15e) >>> 0);
  const k = SCALE[Math.max(0, Math.min(8, n))];
  const A = { id, def, seed, n, k, tiles: [], statics: [], crates: [], gusts: null, theta: null, omega: null };

  if (def.round) {
    const L = def.round;
    A.ax = L.ax * k;
    A.az = L.az * k;
    A.p = L.p;
    A.rings = L.rings;
    A.cuts = []; // for each ring, the angles its tiles start at
    A.first = []; // for each ring, the index of its first tile
    L.segs.forEach((count, ring) => {
      const cuts = [];
      const off = ring * 0.7 + (L.ragged ? r() * TAU : 0);
      for (let i = 0; i < count; i++) cuts.push(off + ((i + (r() - 0.5) * 2 * L.ragged) / count) * TAU);
      A.first.push(A.tiles.length);
      A.cuts.push(cuts);
      for (let i = 0; i < count; i++) {
        const a0 = cuts[i];
        const a1 = i + 1 < count ? cuts[i + 1] : cuts[0] + TAU;
        A.tiles.push({ i: A.tiles.length, ring, layer: L.segs.length - 1 - ring, r0: L.rings[ring], r1: L.rings[ring + 1], a0, a1, fall: Infinity });
      }
    });
    for (const t of A.tiles) {
      const c = t.ring === 0 ? [0, 0] : polar(A, (t.r0 + t.r1) / 2, (t.a0 + t.a1) / 2);
      t.x = c[0];
      t.z = c[1];
    }
  } else {
    const { cols, rows, s } = def.grid;
    A.cols = cols;
    A.rows = rows;
    A.s = s * k;
    A.ax = (cols * A.s) / 2;
    A.az = (rows * A.s) / 2;
    for (let row = 0; row < rows; row++) {
      for (let c = 0; c < cols; c++) {
        const x0 = c * A.s - A.ax;
        const z0 = row * A.s - A.az;
        A.tiles.push({ i: A.tiles.length, c, row, layer: gridLayer(id, c, row, cols, rows), x0, z0, x: x0 + A.s / 2, z: z0 + A.s / 2, fall: Infinity });
      }
    }
  }

  // When does each tile go? Layer 0 is the outside.
  def.waves.forEach(([t0, t1], layer) => {
    let group = A.tiles.filter((t) => t.layer === layer);
    if (def.keep && layer === def.waves.length - 1) {
      group.sort((a, b) => b.x * b.x + b.z * b.z - (a.x * a.x + a.z * a.z) || a.i - b.i);
      group = group.slice(0, Math.max(0, group.length - def.keep));
    }
    const spin = r() * TAU;
    const way = r() < 0.5 ? 1 : -1;
    const key = new Map();
    for (const t of group) {
      const ang = Math.atan2(t.z / A.az, t.x / A.ax);
      if (def.order === 'sweep') key.set(t, (((ang * way + spin) % TAU) + TAU * 2) % TAU);
      else if (def.order === 'ends') key.set(t, -Math.abs(t.z) + r() * A.s * 1.2);
      else key.set(t, r());
    }
    group.sort((a, b) => key.get(a) - key.get(b));
    group.forEach((t, i) => {
      const at = lerp(t0, t1, group.length > 1 ? i / (group.length - 1) : 0.5);
      t.fall = GO + Math.round((at + (r() - 0.5) * 0.3) * HZ);
    });
  });

  for (const s of def.statics || []) {
    let x;
    let z;
    if (s.at !== undefined) {
      x = Math.cos(s.a) * s.at * k;
      z = Math.sin(s.a) * s.at * k;
    } else {
      x = (s.c + 0.5) * A.s - A.ax;
      z = (s.r + 0.5) * A.s - A.az;
    }
    const tile = tileLocal(A, x, z);
    const falls = tile < 0 ? 0 : A.tiles[tile].fall;
    A.statics.push({ kind: s.kind, x, z, r: s.rad * Math.max(0.88, k), tile, until: s.until ? Math.min(falls, GO + s.until * HZ) : falls });
  }
  for (const c of def.crates || []) A.crates.push({ x: c.x * k, z: c.z * k, hx: c.hx * Math.max(0.9, k), hz: c.hz * Math.max(0.9, k) });

  if (def.wind) {
    A.gusts = [];
    let t = def.wind.first;
    let last = -1;
    while (t < 90) {
      let d = Math.floor(r() * 8);
      if (d === last) d = (d + 3) % 8;
      last = d;
      A.gusts.push({ t, dx: Math.cos((d / 8) * TAU), dz: Math.sin((d / 8) * TAU) });
      t += lerp(def.wind.every[0], def.wind.every[1], r());
    }
  }
  if (def.spin) {
    const total = END + AFTER + 2;
    A.theta = new Float32Array(total);
    A.omega = new Float32Array(total);
    const way = r() < 0.5 ? 1 : -1;
    A.way = way;
    const { speeds, every, turn } = def.spin;
    for (let i = 1; i < total; i++) {
      const t = (i - GO) / HZ;
      let om = 0;
      if (t > 0) {
        const s = Math.min(speeds.length - 1, Math.floor(t / every));
        const prev = s === 0 ? 0 : speeds[s - 1];
        om = lerp(prev, speeds[s], smooth((t - s * every) / turn)) * way;
      }
      A.omega[i] = om;
      A.theta[i] = A.theta[i - 1] + om / HZ;
    }
  }
  return A;
}

function gridLayer(id, c, row, cols, rows) {
  const ex = Math.min(c, cols - 1 - c);
  const ez = Math.min(row, rows - 1 - row);
  if (id === 'ship') {
    // The ends go first, then the sides close in.
    if (ez === 0) return 0;
    if (ez === 1 || ex === 0) return 1;
    if (ez === 2 || ex === 1) return 2;
    return 3;
  }
  return Math.min(3, ex, ez);
}

/** Point at ring position `rho` (0 centre, 1 edge) and angle `a` on a round floor. */
export function polar(A, rho, a) {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const k = A.p === 2 ? rho : rho / Math.pow(Math.pow(Math.abs(c), A.p) + Math.pow(Math.abs(s), A.p), 1 / A.p);
  return [A.ax * k * c, A.az * k * s];
}

/** Outline of one tile as [x, z] points, in the floor's own frame. For drawing. */
export function tileOutline(A, t, step = 0.12) {
  if (A.cuts) {
    const pts = [];
    const m = Math.max(2, Math.ceil((t.a1 - t.a0) / step));
    for (let i = 0; i <= m; i++) pts.push(polar(A, t.r1, lerp(t.a0, t.a1, i / m)));
    if (t.r0 > 0) for (let i = m; i >= 0; i--) pts.push(polar(A, t.r0, lerp(t.a0, t.a1, i / m)));
    else pts.pop();
    return pts;
  }
  const { x0, z0 } = t;
  const s = A.s;
  return [[x0, z0], [x0 + s, z0], [x0 + s, z0 + s], [x0, z0 + s]];
}

/** Index of the tile under a point given in the floor's own frame, or -1. Ignores falls. */
export function tileLocal(A, x, z) {
  if (A.cuts) {
    const u = Math.abs(x) / A.ax;
    const v = Math.abs(z) / A.az;
    const rho = A.p === 2 ? Math.sqrt(u * u + v * v) : Math.pow(Math.pow(u, A.p) + Math.pow(v, A.p), 1 / A.p);
    if (rho >= 1) return -1;
    let ring = 0;
    while (rho >= A.rings[ring + 1]) ring++;
    const cuts = A.cuts[ring];
    if (cuts.length === 1) return A.first[ring];
    let a = Math.atan2(z / A.az, x / A.ax);
    while (a < cuts[0]) a += TAU;
    while (a >= cuts[0] + TAU) a -= TAU;
    let i = cuts.length - 1;
    while (i > 0 && a < cuts[i]) i--;
    return A.first[ring] + i;
  }
  const c = Math.floor((x + A.ax) / A.s);
  const row = Math.floor((z + A.az) / A.s);
  return c < 0 || row < 0 || c >= A.cols || row >= A.rows ? -1 : row * A.cols + c;
}

const clampTick = (A, tick) => (tick < 0 ? 0 : tick >= A.theta.length ? A.theta.length - 1 : tick);

/** Tile holding up world point (x, z) at `tick`, or -1 when there is nothing there. */
export function groundAt(A, x, z, tick) {
  if (A.theta) {
    const th = A.theta[clampTick(A, tick)];
    const c = Math.cos(th);
    const s = Math.sin(th);
    const lx = x * c + z * s;
    z = z * c - x * s;
    x = lx;
  }
  const i = tileLocal(A, x, z);
  return i >= 0 && A.tiles[i].fall > tick ? i : -1;
}

/** True when (x, z) has floor now and still will `ahead` ticks from now. */
export function safeAt(A, x, z, tick, ahead) {
  const i = groundAt(A, x, z, tick);
  return i >= 0 && A.tiles[i].fall > tick + ahead;
}

/** How far you can go from (x, z) along the unit direction before the safe floor ends. */
export function runway(A, x, z, dx, dz, tick, ahead, max = 14) {
  for (let d = 0.5; d <= max; d += 0.5) if (!safeAt(A, x + dx * d, z + dz * d, tick, ahead)) return d - 0.5;
  return max;
}

/** Turns a point in the floor's own frame into a world point (only the table turns). */
export function toWorld(A, x, z, tick, out) {
  if (A.theta) {
    const th = A.theta[clampTick(A, tick)];
    const c = Math.cos(th);
    const s = Math.sin(th);
    out.x = x * c - z * s;
    out.z = x * s + z * c;
  } else {
    out.x = x;
    out.z = z;
  }
  return out;
}

export const makeEnv = () => ({ ax: 0, az: 0, theta: 0, omega: 0, gust: 0, gustIn: 0, gx: 0, gz: 0, flipIn: 0 });

/**
 * What the arena is doing at `tick`:
 *   ax, az   sideways pull on everything (wind, tilting deck)
 *   theta    how far the floor has turned, omega its speed
 *   gust     wind strength 0..1, gustIn 0..1 while a gust is on its way, gx/gz its direction
 *   flipIn   0..1 while the table is about to turn the other way
 */
export function envAt(A, tick, out) {
  out.ax = out.az = out.theta = out.omega = out.gust = out.gustIn = out.gx = out.gz = out.flipIn = 0;
  const t = (tick - GO) / HZ;
  const def = A.def;
  if (A.gusts) {
    const W = def.wind;
    for (const g of A.gusts) {
      const d = t - g.t;
      if (d < -W.warn || d > W.lasts) continue;
      out.gx = g.dx;
      out.gz = g.dz;
      if (d < 0) out.gustIn = 1 + d / W.warn;
      else {
        out.gust = smooth(d / 0.35) * smooth((W.lasts - d) / 0.5);
        const f = out.gust * lerp(W.push[0], W.push[1], Math.min(1, g.t / 80));
        out.ax = g.dx * f;
        out.az = g.dz * f;
      }
      break;
    }
  }
  if (def.sway) {
    const S = def.sway;
    const k = Math.max(0, Math.min(1, t / 90));
    const ramp = smooth(t / 4);
    out.ax = ramp * lerp(S.roll[0], S.roll[1], k) * Math.sin((t / S.rollS) * TAU);
    out.az = ramp * lerp(S.pitch[0], S.pitch[1], k) * Math.sin((t / S.pitchS) * TAU + 1.1) * smooth((t - 2) / 5);
  }
  if (A.theta) {
    const i = clampTick(A, tick);
    out.theta = A.theta[i];
    out.omega = A.omega[i];
    const S = def.spin;
    const next = (Math.floor(t / S.every) + 1) * S.every;
    if (t > 0 && next / S.every < S.speeds.length && next - t < 1.6) out.flipIn = 1 - (next - t) / 1.6;
  }
  return out;
}

/** Half extents of the floor that is still up (and not about to go), in the floor's frame. */
export function extent(A, tick, ahead, out) {
  let x = 1;
  let z = 1;
  for (const t of A.tiles) {
    if (t.fall <= tick + ahead) continue;
    if (A.cuts) {
      x = Math.max(x, A.ax * t.r1);
      z = Math.max(z, A.az * t.r1);
    } else {
      x = Math.max(x, Math.abs(t.x) + A.s / 2);
      z = Math.max(z, Math.abs(t.z) + A.s / 2);
    }
  }
  out.x = x;
  out.z = z;
  return out;
}

export { WARN };
