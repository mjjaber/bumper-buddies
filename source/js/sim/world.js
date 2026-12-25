// One round of Bumper Buddies as plain data plus a step function. Nothing in here touches
// the page, so the same code runs the game, the online host, an online player's prediction
// and the balance tests.
//
//   const w = createWorld({ arena: 'rink', seed: 7, lives: 2, riders: [{ name, buddy, bot }, ...] });
//   setInput(w, 0, x, z, held);   // x, z: where the driver is steering, in world axes
//   step(w, events);              // one tick; `events` (optional) collects what happened
//
// w.phase: 0 countdown, 1 playing, 2 over.
// car.alive is 1 while a car is on the floor (or dropping back onto it); car.lives counts
// the lives it has left, the one in use included, so 0 means out for good.

import { DT, HZ, GO, END, AFTER, WARN, COYOTE, T, P, CAR_R } from './config.js';
import { TAU, buildArena, envAt, makeEnv, groundAt, safeAt, toWorld, rand } from './arenas.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, k) => a + (b - a) * k;
const ticks = (s) => Math.round(s * HZ);
export const wrap = (a) => {
  a %= TAU;
  return a > Math.PI ? a - TAU : a < -Math.PI ? a + TAU : a;
};

export function createWorld({ arena, seed, riders, lives = T.lives }) {
  const n = riders.length;
  const A = buildArena(arena, seed >>> 0, n);
  const phys = { ...T, ...(A.def.phys || {}) };
  const w = {
    A, n, seed: seed >>> 0, phys, shove: A.def.shove || 1,
    env: makeEnv(),
    tick: 0, phase: 0, overAt: 0, winners: [],
    rng: (seed >>> 0) || 1,
    cars: [], bodies: [], picks: [],
    pickAt: GO + ticks(T.firstPick), pickId: 1,
    lives,
    cut: 0, // tick at which the round is ended early, or 0
    out: [], // car indexes in the order they went out for good
    kos: [], // every fall: { v: who fell, by: who did it or -1, how, t: tick }
    riders: riders.map((r) => ({ name: r.name, buddy: r.buddy, bot: !!r.bot })),
  };
  const r = rand(w.seed ^ 0xa11ce);
  const slots = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [slots[i], slots[j]] = [slots[j], slots[i]];
  }
  const spots = startSpots(A, n);
  for (let i = 0; i < n; i++) {
    const { x, z } = spots[slots[i]];
    w.cars.push(makeCar(i, x, z, Math.atan2(-x, -z), lives));
  }
  if (A.id === 'rink') w.bodies.push(makeBody('puck', 0, 0, { r: 0.92, m: 2.1 }));
  for (const c of A.crates) w.bodies.push(makeBody('crate', c.x, c.z, { hx: c.hx, hz: c.hz, m: 6.5 }));
  return w;
}

// Everybody starts on a ring round the middle, nudged clear of vents, dishes and containers.
function startSpots(A, n) {
  let best = null;
  let most = -1;
  for (let k = 0; k < 12; k++) {
    const spots = startRing(A, n, Math.PI / 2 + (n % 2 || n === 2 ? 0 : Math.PI / n) + (k / 12) * (TAU / n));
    const room = Math.min(...spots.map((p) => ahead(A, p)));
    if (room > most + 0.05) [best, most] = [spots, room];
  }
  return best;
}

/** How far a car can go from here to the middle before it meets a prop. The hot pot in the middle does not count. */
function ahead(A, p) {
  const d = Math.hypot(p.x, p.z);
  const dx = -p.x / d;
  const dz = -p.z / d;
  let room = d;
  const see = (x, z, r) => {
    const along = (x - p.x) * dx + (z - p.z) * dz;
    if (along > 0 && Math.abs((x - p.x) * dz - (z - p.z) * dx) < r + CAR_R) room = Math.min(room, along - r);
  };
  for (const s of A.statics) if (Math.hypot(s.x, s.z) > 1) see(s.x, s.z, s.r);
  for (const c of A.crates) for (let k = -1; k <= 1; k++) see(c.x, c.z + k * (c.hz - c.hx), c.hx);
  return room;
}

function startRing(A, n, off) {
  const spots = Array.from({ length: n }, (_, i) => ({ x: A.ax * 0.58 * Math.cos(off + (i / n) * TAU), z: A.az * 0.58 * Math.sin(off + (i / n) * TAU) }));
  const push = (p, x, z, far) => {
    const dx = p.x - x || 1e-3;
    const dz = p.z - z || 1e-3;
    const d = Math.hypot(dx, dz);
    if (d >= far) return;
    p.x += (dx / d) * (far - d);
    p.z += (dz / d) * (far - d);
  };
  for (let pass = 0; pass < 40; pass++) {
    for (const p of spots) {
      for (const o of spots) if (o !== p) push(p, o.x, o.z, 3);
      for (const s of A.statics) push(p, s.x, s.z, s.r + 1.5);
      for (const c of A.crates) {
        const x = clamp(p.x, c.x - c.hx, c.x + c.hx);
        const z = clamp(p.z, c.z - c.hz, c.z + c.hz);
        if (x !== p.x || z !== p.z) push(p, x, z, 1.5);
        else if (pass % 2) p.x = c.x + Math.sign(p.x - c.x || 1) * (c.hx + 1.5);
        else p.z = c.z + Math.sign(p.z - c.z || 1) * (c.hz + 1.5);
      }
      p.x = clamp(p.x, -A.ax * 0.82, A.ax * 0.82);
      p.z = clamp(p.z, -A.az * 0.82, A.az * 0.82);
    }
  }
  return spots;
}

function makeCar(i, x, z, a, lives) {
  return {
    i, x, z, y: 0, vx: 0, vz: 0, vy: 0, a,
    ix: 0, iz: 0, ih: 0, // what the driver is doing right now
    hold: 0, charge: 0, boost: 0, boostQ: 0, cool: 0, stun: 0, edge: 0, since: 999,
    alive: 1, lives, back: 0, safe: 0, size: 1,
    power: 0, powerT: 0, bomb: 0, bombBy: -1, passT: 0,
    by: -1, byT: 0, kos: 0, hits: 0,
    px: x, pz: z, py: 0, pa: a, // where it was a tick ago, for smooth drawing
  };
}

function makeBody(kind, x, z, o) {
  return { kind, x, z, y: 0, vx: 0, vz: 0, vy: 0, r: 0, hx: 0, hz: 0, by: -1, gone: 0, homeX: x, homeZ: z, px: x, pz: z, py: 0, ...o };
}

export function setInput(w, i, x, z, held) {
  const c = w.cars[i];
  const m = Math.hypot(x, z);
  if (m > 1) {
    x /= m;
    z /= m;
  }
  c.ix = x;
  c.iz = z;
  c.ih = held ? 1 : 0;
}

export const radius = (c) => CAR_R * c.size;
export const mass = (c) => 1 + (c.size - 1) * 3.2;
export const roundTime = (w) => (w.tick - GO) / HZ;
export const timeLeft = (w) => clamp((END - w.tick) / HZ, 0, (END - GO) / HZ);
export const leftIn = (w) => w.cars.reduce((s, c) => s + (c.lives > 0 ? 1 : 0), 0);
/** Can this car be touched? Not while it is falling, floating down or freshly back. */
export const solid = (c) => c.alive === 1 && c.y > -0.4 && c.y < 0.6 && c.safe <= 0;

function random(w) {
  const s = (w.rng = (w.rng + 0x6d2b79f5) >>> 0);
  let t = s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const spot = { x: 0, z: 0 };

export function step(w, ev) {
  const k = ++w.tick;
  const { A, cars, bodies } = w;
  const env = envAt(A, k, w.env);

  if (w.phase === 0) {
    if (ev && (k === 1 || k === GO - 2 * HZ || k === GO - HZ)) ev.push({ k: 'count', n: k === 1 ? 3 : k === GO - HZ ? 1 : 2 });
    if (k >= GO) {
      w.phase = 1;
      if (ev) ev.push({ k: 'go' });
    }
  }

  for (const c of cars) {
    c.px = c.x;
    c.pz = c.z;
    c.py = c.y;
    c.pa = c.a;
    if (c.alive && c.edge <= COYOTE) drive(w, c, env, ev);
    else if (c.back && k >= c.back) comeBack(w, c, ev);
    else sink(c);
  }
  for (const b of bodies) slide(w, b, env, ev);

  // Two passes settle a car squeezed between two things.
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) bump(w, cars[i], cars[j], pass ? null : ev, pass);
    for (const c of cars) {
      if (!c.alive || c.y < -0.4 || c.y > 0.6) continue;
      for (const s of A.statics) if (s.until > k) post(w, c, s, pass ? null : ev);
      for (const b of bodies) if (!b.gone && b.y > -0.4) (b.r ? puck : crate)(w, c, b, pass ? null : ev);
    }
    if (bodies.length > 1) for (let i = 0; i < bodies.length; i++) for (let j = i + 1; j < bodies.length; j++) stack(bodies[i], bodies[j]);
  }

  for (const c of cars) {
    if (!c.alive) continue;
    footing(w, c, ev);
    if (w.phase === 1 && c.y < T.lost) knockOut(w, c, ev);
  }

  if (w.phase === 1) {
    powers(w, ev);
    picks(w, ev);
    if (ev) rumble(A, k, ev);
    finish(w, ev);
  }
}

// ---------------------------------------------------------------- driving

function drive(w, c, env, ev) {
  const F = w.phys;
  const gripping = c.power === P.GRIP;
  const over = w.phase === 2;
  if (c.stun > 0) c.stun--;
  if (c.cool > 0) c.cool--;
  if (c.boost > 0) c.boost--;
  if (c.passT > 0) c.passT--;
  if (c.byT > 0 && --c.byT === 0) c.by = -1;
  if (c.safe > 0 && c.y <= 0) c.safe--;
  c.since++;

  const goal = c.power === P.GIANT ? 1.55 : 1;
  c.size += (goal - c.size) * 0.14;
  if (Math.abs(goal - c.size) < 0.004) c.size = goal;

  let mag = over ? 0 : Math.min(1, Math.hypot(c.ix, c.iz));
  if (mag < 0.12) mag = 0;
  const locked = w.phase === 0;
  const control = c.stun > 0 ? 0.22 : c.edge > 0 ? 0.6 : 1;

  let align = 1;
  if (mag) {
    const want = Math.atan2(c.ix, c.iz);
    const d = wrap(want - c.a);
    const rate = F.turn * control * (c.boost > 0 ? 0.22 : c.hold ? 1.1 : 1) * DT;
    c.a = wrap(c.a + clamp(d, -rate, rate));
    align = Math.max(0, Math.cos(wrap(want - c.a)));
  } else if (over) c.a = wrap(c.a + 7 * DT);
  if (env.omega) c.a = wrap(c.a - env.omega * DT); // a turning floor turns the car with it

  // Hold to charge, let go to launch.
  const mayCharge = !over && c.y <= 0 && c.stun <= 0 && c.boost <= 0 && c.cool <= 0 && w.tick >= GO - HZ;
  if (c.ih && (c.hold || mayCharge) && c.stun <= 0) {
    if (!c.hold) {
      c.hold = 1;
      c.charge = 0;
      if (ev) ev.push({ k: 'charge', i: c.i });
    }
    const before = c.charge;
    c.charge = Math.min(1, c.charge + DT / (F.chargeS * (c.power === P.TURBO ? 0.34 : 1)));
    if (ev && before < 1 && c.charge === 1) ev.push({ k: 'full', i: c.i });
  } else if (c.hold) {
    if (c.stun > 0 || over) c.hold = c.charge = 0; // a hit knocks the charge out of you
    else if (!locked) launch(w, c, ev);
  }

  // Everything below is relative to the floor, which matters when the floor turns.
  const wx = -env.omega * c.z;
  const wz = env.omega * c.x;
  let vx = c.vx - wx;
  let vz = c.vz - wz;
  const fx = Math.sin(c.a);
  const fz = Math.cos(c.a);

  if (mag && !locked && c.boost <= 0) {
    const f = F.accel * mag * control * (0.2 + 0.8 * align) * (c.hold ? F.holdAccel : 1) * (c.power === P.TURBO ? 1.2 : 1);
    vx += fx * f * DT;
    vz += fz * f * DT;
  }
  if (!gripping && c.edge <= 0) {
    vx += env.ax * DT;
    vz += env.az * DT;
  }

  let along = vx * fx + vz * fz;
  let side = vx * fz - vz * fx;
  if (c.stun > 0) {
    const s = Math.exp(-(gripping ? 3 : F.stunDrag) * DT);
    along *= s;
    side *= s;
  } else {
    const more = gripping ? 2.4 : 1;
    const dragNow = c.boost > 0 ? F.dashDrag : over ? 4 : c.hold ? F.holdDrag * more : F.drag * (gripping ? 1.1 : 1);
    along *= Math.exp(-dragNow * DT);
    side *= Math.exp(-(c.boost > 0 ? F.dashGrip : over ? 4 : F.grip * more) * DT);
  }
  vx = fx * along + fz * side;
  vz = fz * along - fx * side;
  c.vx = vx + wx;
  c.vz = vz + wz;
  c.x += c.vx * DT;
  c.z += c.vz * DT;
}

/** The angle by which a boost let go now bends toward a car nearly in front, so that thumbs can aim. */
export function aimBend(w, c) {
  const F = w.phys;
  let bend = 0;
  let best = T.assistCone;
  for (const o of w.cars) {
    if (o === c || !solid(o)) continue;
    const dx = o.x - c.x;
    const dz = o.z - c.z;
    const d = Math.hypot(dx, dz);
    if (d > T.assistRange * (0.35 + 0.65 * c.charge) || d < 0.5) continue;
    const lead = (d / lerp(F.dashMin, F.dashMax, c.charge)) * 0.6;
    const off = wrap(Math.atan2(dx + o.vx * lead, dz + o.vz * lead) - c.a);
    if (Math.abs(off) < best) {
      best = Math.abs(off);
      bend = clamp(off, -T.assist, T.assist);
    }
  }
  return bend;
}

/** The speed a boost let go now starts with, the way the car points. */
export function dashSpeed(w, c) {
  return lerp(w.phys.dashMin, w.phys.dashMax, c.charge) + Math.max(0, c.vx * Math.sin(c.a) + c.vz * Math.cos(c.a)) * 0.25;
}

function launch(w, c, ev) {
  const q = c.charge;
  c.a = wrap(c.a + aimBend(w, c));
  const v = dashSpeed(w, c);
  c.hold = 0;
  c.charge = 0;

  const fx = Math.sin(c.a);
  const fz = Math.cos(c.a);
  const side = c.vx * fz - c.vz * fx;
  c.vx = fx * v + fz * side * 0.35;
  c.vz = fz * v - fx * side * 0.35;
  c.boost = ticks(lerp(T.dashMinS, T.dashMaxS, q));
  c.boostQ = q;
  c.cool = c.boost + ticks(T.coolS * (c.power === P.TURBO ? 0.4 : 1));
  c.since = 0;
  c.safe = 0;
  if (ev) ev.push({ k: 'boost', i: c.i, q, x: c.x, z: c.z });
}

function sink(c) {
  if (c.y < -60) return;
  c.vy -= T.gravity * DT;
  c.y += c.vy * DT;
  c.vx *= 0.992;
  c.vz *= 0.992;
  c.x += c.vx * DT;
  c.z += c.vz * DT;
  c.hold = c.charge = c.boost = 0;
}

// Back for another go: floats down onto a patch that will last, away from the others.
function comeBack(w, c, ev) {
  let bx = 0;
  let bz = 0;
  let best = -1e9;
  for (let i = 0; i < 14; i++) {
    const a = random(w) * TAU;
    const k = i ? random(w) * 0.6 : 0;
    const x = Math.cos(a) * k * w.A.ax;
    const z = Math.sin(a) * k * w.A.az;
    if (!roomFor(w, x, z, 4 * HZ, 0)) continue;
    let near = 9;
    for (const o of w.cars) if (o !== c && o.alive) near = Math.min(near, Math.hypot(o.x - x, o.z - z));
    const s = near - Math.hypot(x, z) * 0.3;
    if (s > best) {
      best = s;
      bx = x;
      bz = z;
    }
  }
  Object.assign(c, {
    x: bx, z: bz, y: T.dropFrom, vx: 0, vz: 0, vy: 0, a: Math.atan2(-bx, -bz || 1e-3),
    alive: 1, back: 0, safe: ticks(T.safeS), edge: 0, hold: 0, charge: 0, boost: 0, cool: 0, stun: 0, since: 999,
    size: 1, by: -1, byT: 0, bombBy: -1, passT: 0,
  });
  c.px = c.x;
  c.pz = c.z;
  c.py = c.y;
  c.pa = c.a;
  if (ev) ev.push({ k: 'back', i: c.i, x: bx, z: bz });
}

function footing(w, c, ev) {
  if (c.y > 0) {
    c.y = Math.max(0, c.y - T.dropV * DT);
    c.edge = 0;
    if (c.y === 0 && ev) ev.push({ k: 'land', i: c.i, x: c.x, z: c.z });
    return;
  }
  if (c.y < 0) return;
  if (groundAt(w.A, c.x, c.z, w.tick) >= 0) {
    if (c.edge > 2 && ev && w.phase === 1) ev.push({ k: 'save', i: c.i });
    c.edge = 0;
    return;
  }
  c.edge++;
  if (c.edge === COYOTE + 1) {
    c.vy = 0;
    if (ev) ev.push({ k: 'fall', i: c.i, x: c.x, z: c.z });
  }
}

// ---------------------------------------------------------------- contact

// Early hits shove, late hits launch.
const ramNow = (w) => lerp(T.ram[0], T.ram[1], clamp((w.tick - GO) / (END - GO), 0, 1)) * w.shove;

function stun(c, v) {
  c.stun = Math.max(c.stun, ticks(clamp(v * T.stunPer, 0.06, T.stunMax)));
  c.boost = 0;
  c.hold = c.charge = 0;
}

function blame(c, by) {
  if (by === c.i) return;
  c.by = by;
  c.byT = ticks(T.creditS);
}

function bump(w, a, b, ev, pass) {
  if (!solid(a) || !solid(b)) return;
  const R = radius(a) + radius(b);
  let nx = b.x - a.x;
  let nz = b.z - a.z;
  const d2 = nx * nx + nz * nz;
  if (d2 >= R * R) return;
  const d = Math.sqrt(d2);
  if (d < 1e-4) {
    nx = 1;
    nz = 0;
  } else {
    nx /= d;
    nz /= d;
  }
  const ma = mass(a);
  const mb = mass(b);
  const gap = R - d;
  a.x -= nx * gap * (mb / (ma + mb));
  a.z -= nz * gap * (mb / (ma + mb));
  b.x += nx * gap * (ma / (ma + mb));
  b.z += nz * gap * (ma / (ma + mb));
  if (!pass) passBomb(a, b, ev);

  const ta = a.vx * nx + a.vz * nz; // a's speed toward b
  const tb = -(b.vx * nx + b.vz * nz); // b's speed toward a
  const close = ta + tb;
  if (close <= 0) return;

  const J = ((1 + T.bounce) * close + T.kick * 2) / (1 / ma + 1 / mb);
  let da = J / ma; // how fast a is thrown back
  let db = J / mb;

  // A boosting car shoves harder and is itself stopped by the hit.
  const ramA = a.boost > 0 && ta > 5 ? 1 : 0;
  const ramB = b.boost > 0 && tb > 5 ? 1 : 0;
  const hard = ramNow(w);
  if (ramA) db *= hard;
  if (ramB) da *= hard;

  // Springs send the whole shove home, once.
  let sprung = -1;
  if (close > 6) {
    const sa = a.power === P.SPRING && tb > 3;
    const sb = b.power === P.SPRING && ta > 3;
    if (sa && !sb) {
      sprung = a.i;
      db = Math.max(db, da) * 1.25;
      da = 1;
      a.power = a.powerT = 0;
    } else if (sb && !sa) {
      sprung = b.i;
      da = Math.max(da, db) * 1.25;
      db = 1;
      b.power = b.powerT = 0;
    }
  }
  if (a.power === P.GRIP) da *= 0.4;
  if (b.power === P.GRIP) db *= 0.4;

  a.vx -= nx * da;
  a.vz -= nz * da;
  b.vx += nx * db;
  b.vz += nz * db;

  // Whoever drove into whom gets the credit if somebody falls.
  if (close > 2.5) {
    const total = ta + tb;
    if (db > 3.5 && (ta > total * 0.36 || sprung === a.i)) blame(b, a.i);
    if (da > 3.5 && (tb > total * 0.36 || sprung === b.i)) blame(a, b.i);
    if (ta > tb) a.hits++;
    else b.hits++;
    // Whoever rams is stopped by the hit but keeps control; the other one goes spinning.
    if (da > 5) stun(a, ramA && !ramB && sprung !== b.i ? 3 : da);
    if (db > 5) stun(b, ramB && !ramA && sprung !== a.i ? 3 : db);
    if (ramA && a.power !== P.GRIP) a.boost = 0;
    if (ramB && b.power !== P.GRIP) b.boost = 0;
  }
  if (ev && close > 1.2) {
    ev.push({
      k: 'bump', a: a.i, b: b.i, x: a.x + nx * radius(a), z: a.z + nz * radius(a), nx, nz,
      s: Math.max(da, db), ram: ramA + ramB, sprung,
      hurt: sprung >= 0 ? (sprung === a.i ? b.i : a.i) : ramA !== ramB ? (ramA ? b.i : a.i) : db >= da ? b.i : a.i,
    });
  }
}

function passBomb(a, b, ev) {
  const from = a.bomb > 0 ? a : b.bomb > 0 ? b : null;
  if (!from) return;
  const to = from === a ? b : a;
  if (to.bomb > 0 || from.passT > 0) return;
  to.bomb = Math.max(from.bomb, 50);
  to.bombBy = from.i;
  to.passT = 26;
  from.bomb = 0;
  if (ev) ev.push({ k: 'pass', from: from.i, to: to.i });
}

// Bolted-down things: vents, the hot pot, dishes that ride round with the table.
function post(w, c, s, ev) {
  toWorld(w.A, s.x, s.z, w.tick, spot);
  let nx = c.x - spot.x;
  let nz = c.z - spot.z;
  const R = radius(c) + s.r;
  const d2 = nx * nx + nz * nz;
  if (d2 >= R * R) return;
  const d = Math.sqrt(d2) || 1e-4;
  nx /= d;
  nz /= d;
  c.x = spot.x + nx * R;
  c.z = spot.z + nz * R;
  const om = w.env.omega;
  const v = (c.vx + om * spot.z) * nx + (c.vz - om * spot.x) * nz;
  if (v >= 0) return;
  const add = -v * 1.85 + 2.6;
  c.vx += nx * add;
  c.vz += nz * add;
  if (-v > 7) stun(c, -v * 0.8);
  if (ev && -v > 2) ev.push({ k: 'thud', i: c.i, x: spot.x + nx * s.r, z: spot.z + nz * s.r, s: -v, what: s.kind });
}

function puck(w, c, b, ev) {
  let nx = b.x - c.x;
  let nz = b.z - c.z;
  const R = radius(c) + b.r;
  const d2 = nx * nx + nz * nz;
  if (d2 >= R * R) return;
  const d = Math.sqrt(d2) || 1e-4;
  nx /= d;
  nz /= d;
  const mc = mass(c);
  const gap = R - d;
  c.x -= nx * gap * (b.m / (mc + b.m));
  c.z -= nz * gap * (b.m / (mc + b.m));
  b.x += nx * gap * (mc / (mc + b.m));
  b.z += nz * gap * (mc / (mc + b.m));
  const toward = c.vx * nx + c.vz * nz;
  const back = -(b.vx * nx + b.vz * nz);
  const close = toward + back;
  if (close <= 0) return;
  const J = (1.95 * close) / (1 / mc + 1 / b.m);
  let dc = J / mc;
  if (c.power === P.GRIP) dc *= 0.4;
  c.vx -= nx * dc;
  c.vz -= nz * dc;
  b.vx += (nx * J) / b.m;
  b.vz += (nz * J) / b.m;
  if (toward > back) b.by = c.i;
  else if (back > 4) {
    if (b.by >= 0) blame(c, b.by);
    if (dc > 5) stun(c, dc);
  }
  if (ev && close > 1.5) ev.push({ k: 'thud', i: c.i, x: c.x + nx * radius(c), z: c.z + nz * radius(c), s: close, what: 'puck' });
}

function crate(w, c, b, ev) {
  const px = clamp(c.x, b.x - b.hx, b.x + b.hx);
  const pz = clamp(c.z, b.z - b.hz, b.z + b.hz);
  let nx = c.x - px;
  let nz = c.z - pz;
  const r = radius(c);
  const d2 = nx * nx + nz * nz;
  if (d2 >= r * r) return;
  let d = Math.sqrt(d2);
  if (d < 1e-3) {
    // Centre ended up inside: leave by the nearest side.
    const ox = b.hx - Math.abs(c.x - b.x);
    const oz = b.hz - Math.abs(c.z - b.z);
    if (ox < oz) {
      nx = c.x < b.x ? -1 : 1;
      nz = 0;
      d = -ox;
    } else {
      nx = 0;
      nz = c.z < b.z ? -1 : 1;
      d = -oz;
    }
  } else {
    nx /= d;
    nz /= d;
  }
  const mc = mass(c);
  const gap = r - d;
  c.x += nx * gap * 0.92;
  c.z += nz * gap * 0.92;
  b.x -= nx * gap * 0.08;
  b.z -= nz * gap * 0.08;
  const close = -((c.vx - b.vx) * nx + (c.vz - b.vz) * nz);
  if (close <= 0) return;
  const J = (1.6 * close + 1.5) / (1 / mc + 1 / b.m);
  c.vx += (nx * J) / mc;
  c.vz += (nz * J) / mc;
  b.vx -= (nx * J) / b.m;
  b.vz -= (nz * J) / b.m;
  if (close > 7) stun(c, close * 0.7);
  if (ev && close > 2) ev.push({ k: 'thud', i: c.i, x: px, z: pz, s: close, what: 'crate' });
}

function stack(a, b) {
  if (a.r || b.r || a.gone || b.gone || a.y < -0.4 || b.y < -0.4) return;
  const ox = a.hx + b.hx - Math.abs(a.x - b.x);
  const oz = a.hz + b.hz - Math.abs(a.z - b.z);
  if (ox <= 0 || oz <= 0) return;
  if (ox < oz) {
    const s = a.x < b.x ? -1 : 1;
    a.x += (s * ox) / 2;
    b.x -= (s * ox) / 2;
    const v = (a.vx + b.vx) / 2;
    if ((a.vx - b.vx) * s < 0) a.vx = b.vx = v;
  } else {
    const s = a.z < b.z ? -1 : 1;
    a.z += (s * oz) / 2;
    b.z -= (s * oz) / 2;
    const v = (a.vz + b.vz) / 2;
    if ((a.vz - b.vz) * s < 0) a.vz = b.vz = v;
  }
}

// Loose things: the puck and the containers.
function slide(w, b, env, ev) {
  b.px = b.x;
  b.pz = b.z;
  b.py = b.y;
  if (b.gone) {
    // A lost puck is dropped back onto the middle.
    if (b.r && w.phase === 1 && w.tick >= b.gone) {
      Object.assign(b, { x: b.homeX, z: b.homeZ, y: 0, vx: 0, vz: 0, vy: 0, by: -1, gone: 0 });
      b.px = b.x;
      b.pz = b.z;
      b.py = b.y;
      if (ev) ev.push({ k: 'puck', x: b.x, z: b.z });
    }
    return;
  }
  if (b.y < 0 || groundAt(w.A, b.x, b.z, w.tick) < 0) {
    if (b.y === 0 && ev) ev.push({ k: 'drop', what: b.kind, x: b.x, z: b.z });
    b.vy -= T.gravity * DT;
    b.y += b.vy * DT;
    b.x += b.vx * DT;
    b.z += b.vz * DT;
    if (b.y < -30) b.gone = b.r ? w.tick + ticks(2.5) : 1e9;
    return;
  }
  if (b.r) {
    const s = Math.exp(-0.42 * DT);
    b.vx *= s;
    b.vz *= s;
  } else {
    // Containers stick until the deck tilts far enough.
    const pull = Math.hypot(env.ax, env.az);
    if (pull > 3.4) {
      b.vx += env.ax * 1.15 * DT;
      b.vz += env.az * 1.15 * DT;
    }
    const v = Math.hypot(b.vx, b.vz);
    if (v > 0) {
      const s = Math.max(0, v - 4.2 * DT) / v;
      b.vx *= s;
      b.vz *= s;
    }
  }
  b.x += b.vx * DT;
  b.z += b.vz * DT;
}

// ---------------------------------------------------------------- power-ups

function powers(w, ev) {
  for (const c of w.cars) {
    if (!c.alive) continue;
    if (c.power && --c.powerT <= 0) {
      if (ev) ev.push({ k: 'fade', i: c.i, power: c.power });
      c.power = 0;
    }
    if (c.bomb > 0 && c.edge <= COYOTE) {
      c.bomb--;
      if (ev && c.bomb > 0 && c.bomb % (c.bomb < 60 ? 10 : 30) === 0) ev.push({ k: 'tick', i: c.i, left: c.bomb });
      if (c.bomb === 0) explode(w, c, ev);
    }
  }
}

function explode(w, c, ev) {
  if (ev) ev.push({ k: 'boom', x: c.x, z: c.z, i: c.i });
  // The holder is thrown away from the middle of the floor, or straight on if parked there.
  let dx = c.x;
  let dz = c.z;
  const d = Math.hypot(dx, dz);
  if (d < 1.2) {
    dx = Math.sin(c.a);
    dz = Math.cos(c.a);
  } else {
    dx /= d;
    dz /= d;
  }
  const by = c.bombBy;
  shoveFrom(w, c.x, c.z, 6, 15, c.i, ev);
  c.vx = dx * 17 / Math.sqrt(mass(c));
  c.vz = dz * 17 / Math.sqrt(mass(c));
  stun(c, 24);
  if (by >= 0) blame(c, by);
  c.bombBy = -1;
}

function shoveFrom(w, x, z, R, v, by, ev) {
  for (const o of w.cars) {
    if (!solid(o) || o.i === by) continue;
    const dx = o.x - x;
    const dz = o.z - z;
    const d = Math.hypot(dx, dz) || 0.01;
    if (d > R + radius(o)) continue;
    const s = (v * (1 - 0.55 * Math.min(1, d / R)) * ramNow(w) * (o.power === P.GRIP ? 0.4 : 1)) / Math.sqrt(mass(o));
    o.vx += (dx / d) * s;
    o.vz += (dz / d) * s;
    stun(o, s);
    blame(o, by);
  }
  for (const b of w.bodies) {
    const dx = b.x - x;
    const dz = b.z - z;
    const d = Math.hypot(dx, dz) || 0.01;
    if (b.gone || d > R) continue;
    b.vx += ((dx / d) * v) / b.m;
    b.vz += ((dz / d) * v) / b.m;
  }
}

export function givePower(w, c, type, ev) {
  if (type === P.BLAST) {
    shoveFrom(w, c.x, c.z, T.blastR, T.blastV, c.i, ev);
    if (ev) ev.push({ k: 'blast', i: c.i, x: c.x, z: c.z, r: T.blastR });
  } else if (type === P.BOMB) {
    c.bomb = ticks(T.bombS);
    c.bombBy = -1;
    c.passT = 0;
  } else {
    c.power = type;
    c.powerT = ticks(type === P.GIANT ? T.giantS : type === P.TURBO ? T.turboS : type === P.SPRING ? T.springS : T.gripS);
  }
}

function picks(w, ev) {
  const { A, tick } = w;
  for (let i = w.picks.length - 1; i >= 0; i--) {
    const p = w.picks[i];
    toWorld(A, p.x, p.z, tick, spot);
    if (tick - p.born > T.pickLife * HZ || groundAt(A, spot.x, spot.z, tick) < 0) {
      w.picks.splice(i, 1);
      if (ev) ev.push({ k: 'unpick', id: p.id });
      continue;
    }
    for (const c of w.cars) {
      if (!c.alive || c.edge > COYOTE || c.bomb > 0 || c.y > 0.6) continue;
      const r = radius(c) + T.pickR;
      if ((c.x - spot.x) ** 2 + (c.z - spot.z) ** 2 > r * r) continue;
      w.picks.splice(i, 1);
      if (ev) ev.push({ k: 'pick', i: c.i, type: p.type, id: p.id, x: spot.x, z: spot.z });
      givePower(w, c, p.type, ev);
      break;
    }
  }
  if (tick < w.pickAt) return;
  const most = w.n > 5 ? 3 : 2;
  w.pickAt = tick + ticks(lerp(T.pickEvery[0], T.pickEvery[1], random(w)) * (w.n <= 3 ? 1.25 : 1));
  if (w.picks.length >= most) return;
  for (let tries = 0; tries < 16; tries++) {
    const x = (random(w) * 2 - 1) * A.ax;
    const z = (random(w) * 2 - 1) * A.az;
    toWorld(A, x, z, tick, spot);
    if (!roomFor(w, spot.x, spot.z, 6 * HZ, 2.8)) continue;
    let type = 1 + Math.floor(random(w) * 6);
    if (type === P.BOMB && w.cars.some((c) => c.bomb > 0)) type = P.TURBO;
    const p = { id: w.pickId++, type, x, z, born: tick };
    w.picks.push(p);
    if (ev) ev.push({ k: 'spawn', id: p.id, type, x: spot.x, z: spot.z });
    return;
  }
  w.pickAt = tick + 20;
}

// Is there open floor at (x, z) that lasts `ahead` ticks, with no car within `clear`?
function roomFor(w, x, z, ahead, clear) {
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * TAU;
    if (!safeAt(w.A, x + Math.cos(a) * 1.1, z + Math.sin(a) * 1.1, w.tick, ahead)) return false;
  }
  for (const c of w.cars) if (clear && c.alive && Math.hypot(c.x - x, c.z - z) < clear) return false;
  for (const p of w.picks) {
    toWorld(w.A, p.x, p.z, w.tick, pickSpot);
    if (Math.hypot(pickSpot.x - x, pickSpot.z - z) < 4) return false;
  }
  for (const s of w.A.statics) {
    if (s.until <= w.tick) continue;
    toWorld(w.A, s.x, s.z, w.tick, pickSpot);
    if (Math.hypot(pickSpot.x - x, pickSpot.z - z) < s.r + 1.3) return false;
  }
  for (const b of w.bodies) if (!b.gone && !b.r && Math.abs(b.x - x) < b.hx + 1.2 && Math.abs(b.z - z) < b.hz + 1.2) return false;
  return true;
}
const pickSpot = { x: 0, z: 0 };

// ---------------------------------------------------------------- floor, falls and the end

function rumble(A, tick, ev) {
  for (const t of A.tiles) {
    if (t.fall === tick) ev.push({ k: 'tile', i: t.i });
    else if (t.fall - WARN === tick) ev.push({ k: 'crack', i: t.i });
  }
}

export const HOW = { KNOCKED: 0, DROVE: 1, FLOOR: 2, BOOSTED: 3 };

function knockOut(w, c, ev) {
  c.alive = 0;
  c.power = c.powerT = c.bomb = 0;
  let how = HOW.DROVE;
  // A boost of your own, after the last hit you took, is nobody's fault but yours.
  const own = c.since < 55 && ticks(T.creditS) - c.byT > c.since;
  if (own) {
    how = HOW.BOOSTED;
    c.by = -1;
  } else if (c.by >= 0) how = HOW.KNOCKED;
  else {
    // Did the floor go from under it, or did it leave the floor?
    for (const t of w.A.tiles) {
      if (t.fall > w.tick || w.tick - t.fall > 60) continue;
      toWorld(w.A, t.x, t.z, w.tick, spot);
      if (Math.hypot(spot.x - c.x, spot.z - c.z) < 2.6) {
        how = HOW.FLOOR;
        break;
      }
    }
  }
  if (c.by >= 0) w.cars[c.by].kos++;
  c.lives--;
  if (c.lives > 0) c.back = w.tick + ticks(T.backS);
  else w.out.push(c.i);
  w.kos.push({ v: c.i, by: c.by, how, t: w.tick });
  if (ev) ev.push({ k: 'ko', v: c.i, by: c.by, how, x: c.x, z: c.z, lives: c.lives, left: leftIn(w) });
}

function finish(w, ev) {
  const left = w.cars.filter((c) => c.lives > 0);
  if (w.n > 1 ? left.length > 1 : left.length) {
    if (w.tick < (w.cut || END)) return;
    // Time is up with several still in: most lives wins, then most knock-offs, then hits.
    const top = Math.max(...left.map(score));
    w.winners = left.filter((c) => score(c) === top).map((c) => c.i);
  } else w.winners = [left.length ? left[0].i : w.out[w.out.length - 1]];
  w.phase = 2;
  w.overAt = w.tick;
  for (const c of w.cars) c.bomb = 0; // nobody poses with a hot potato
  if (ev) ev.push({ k: 'over', winners: w.winners.slice(), time: w.tick >= END });
}

const score = (c) => c.lives * 1e5 + c.kos * 1000 + c.hits;

/** Ends a round early, as if time were up. For when only computer drivers are left in it. */
export function callIt(w) {
  if (w.phase === 1) w.cut = w.tick + 1;
}

export const isDone = (w) => w.phase === 2 && w.tick > w.overAt + AFTER - HZ;

/** Everyone, best first: { i, place, won, kos, hits, lives, own, how, by, lasted } */
export function results(w) {
  const rows = w.cars.map((c) => {
    const at = w.out.indexOf(c.i);
    const falls = w.kos.filter((k) => k.v === c.i);
    const ko = falls[falls.length - 1];
    const won = w.winners.includes(c.i);
    return {
      i: c.i, won, kos: c.kos, hits: c.hits, lives: c.lives,
      own: falls.filter((k) => k.by < 0).length, // times it was nobody's fault but theirs
      how: ko ? ko.how : -1, by: ko ? ko.by : -1,
      lasted: ((at >= 0 && ko ? ko.t : w.overAt || w.tick) - GO) / HZ,
      rank: won ? 1e9 : at < 0 ? 1e4 + score(c) : at,
    };
  });
  rows.sort((a, b) => b.rank - a.rank);
  rows.forEach((r, n) => {
    r.place = n && rows[n - 1].rank === r.rank ? rows[n - 1].place : n + 1;
  });
  return rows;
}

// ---------------------------------------------------------------- snapshots for online play

const q = Math.round;

/** The changing part of a round as a compact array of whole numbers. */
export function pack(w) {
  return [
    w.tick, w.phase, w.overAt, w.rng, w.pickAt, w.pickId, w.winners,
    w.cars.map((c) =>
      c.alive || c.y > -20
        ? [
            c.alive, q(c.x * 200), q(c.z * 200), q(c.y * 100), q(c.vx * 100), q(c.vz * 100), q(c.vy * 100), q(c.a * 2000),
            q(c.ix * 100), q(c.iz * 100), c.ih, c.hold, q(c.charge * 200), c.boost, q(c.boostQ * 100), c.cool, c.stun, c.edge,
            q(c.size * 200), c.power, c.powerT, c.bomb, c.bombBy, c.passT, c.by, c.byT, c.kos, c.hits, Math.min(999, c.since),
            c.lives, c.back, c.safe,
          ]
        : [c.lives, c.kos, c.hits, c.back],
    ),
    w.bodies.map((b) => [q(b.x * 200), q(b.z * 200), q(b.y * 100), q(b.vx * 100), q(b.vz * 100), q(b.vy * 100), b.by, b.gone]),
    w.picks.map((p) => [p.id, p.type, q(p.x * 100), q(p.z * 100), p.born]),
    w.out,
    w.kos.map((k) => [k.v, k.by, k.how, k.t]),
  ];
}

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const nums = (a, n) => Array.isArray(a) && a.length >= n && a.every(isNum);

/** Loads a packed round into `w`. Returns false, changing nothing, if it is malformed. */
export function unpack(w, s) {
  if (!Array.isArray(s) || s.length < 12 || !s.slice(0, 6).every(isNum)) return false;
  const [tick, phase, overAt, rng, pickAt, pickId, winners, cars, bodies, pk, out, kos] = s;
  const index = (i) => Number.isInteger(i) && i >= 0 && i < w.n;
  if (!nums(winners, 0) || !winners.every(index) || !nums(out, 0) || !out.every(index)) return false;
  if (!Array.isArray(cars) || cars.length !== w.n || !cars.every((c) => nums(c, 4) && (c.length === 4 || c.length >= 32))) return false;
  if (!Array.isArray(bodies) || bodies.length !== w.bodies.length || !bodies.every((b) => nums(b, 8))) return false;
  if (!Array.isArray(pk) || pk.length > 8 || !pk.every((p) => nums(p, 5) && p[1] >= 1 && p[1] <= 6)) return false;
  if (!Array.isArray(kos) || kos.length > w.n * 9 || !kos.every((k) => nums(k, 4) && index(k[0]) && (k[1] === -1 || index(k[1])))) return false;
  w.tick = Math.max(0, Math.floor(tick));
  w.phase = phase;
  w.overAt = overAt;
  w.rng = rng >>> 0;
  w.pickAt = pickAt;
  w.pickId = pickId;
  w.winners = winners.slice();
  w.out = out.slice();
  cars.forEach((a, i) => {
    const c = w.cars[i];
    if (a.length === 4) {
      Object.assign(c, { alive: 0, lives: a[0], kos: a[1], hits: a[2], back: a[3], y: Math.min(c.y, -20), power: 0, bomb: 0, hold: 0, charge: 0 });
      return;
    }
    c.alive = a[0] ? 1 : 0;
    c.x = a[1] / 200;
    c.z = a[2] / 200;
    c.y = a[3] / 100;
    c.vx = a[4] / 100;
    c.vz = a[5] / 100;
    c.vy = a[6] / 100;
    c.a = a[7] / 2000;
    c.ix = a[8] / 100;
    c.iz = a[9] / 100;
    c.ih = a[10];
    c.hold = a[11];
    c.charge = a[12] / 200;
    c.boost = a[13];
    c.boostQ = a[14] / 100;
    c.cool = a[15];
    c.stun = a[16];
    c.edge = a[17];
    c.size = a[18] / 200;
    c.power = a[19];
    c.powerT = a[20];
    c.bomb = a[21];
    c.bombBy = index(a[22]) ? a[22] : -1;
    c.passT = a[23];
    c.by = index(a[24]) ? a[24] : -1;
    c.byT = a[25];
    c.kos = a[26];
    c.hits = a[27];
    c.since = a[28];
    c.lives = a[29];
    c.back = a[30];
    c.safe = a[31];
  });
  bodies.forEach((a, i) => {
    const b = w.bodies[i];
    b.x = a[0] / 200;
    b.z = a[1] / 200;
    b.y = a[2] / 100;
    b.vx = a[3] / 100;
    b.vz = a[4] / 100;
    b.vy = a[5] / 100;
    b.by = index(a[6]) ? a[6] : -1;
    b.gone = a[7];
  });
  w.picks = pk.map((p) => ({ id: p[0], type: p[1], x: p[2] / 100, z: p[3] / 100, born: p[4] }));
  w.kos = kos.map((k) => ({ v: k[0], by: k[1], how: k[2], t: k[3] }));
  return true;
}
