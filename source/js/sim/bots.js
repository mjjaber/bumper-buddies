// Computer drivers. Each bot looks at the round a few times a second, picks one thing to
// do (stay alive, dodge, pass the bomb, grab a power-up, line somebody up) and steers
// like a person would, with a reaction time, an unsteady thumb and its own temper.

import { HZ, GO, COYOTE, P } from './config.js';
import { TAU, rand, runway, safeAt, toWorld } from './arenas.js';
import { wrap, radius, solid } from './world.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, k) => a + (b - a) * k;

export const LEVELS = { easy: 0.2, normal: 0.55, hard: 0.95 };

export function makeBrain(seed, level = 'normal') {
  const r = rand((seed ^ 0xb07) >>> 0);
  const skill = clamp((LEVELS[level] ?? 0.55) + (r() - 0.5) * 0.24, 0, 1);
  return {
    r, skill,
    temper: lerp(0.35, 1, r()), // how much it wants a fight
    nerve: lerp(0.1, 0.9, r()), // how much edge it will risk for a hit
    greed: lerp(0.3, 1, r()), // how far it goes for a power-up
    eager: r() < 0.5, // charges during the countdown
    wait: 0, mode: 'roam', tx: 0, tz: 0, dx: 0, dz: 0, until: 0, foe: -1, need: 0, err: 0,
    dodged: -1, dodgedAt: 0, rest: 0,
  };
}

/** How far a boost at charge `q` carries a car that hits nothing. */
export function reach(F, q) {
  const v = lerp(F.dashMin, F.dashMax, q);
  const s = lerp(F.dashMinS, F.dashMaxS, q);
  const end = v * Math.exp(-F.dashDrag * s);
  return (v - end) / F.dashDrag + (end / F.drag) * 0.75;
}

const at = { x: 0, z: 0 };

export function think(w, i, b) {
  const c = w.cars[i];
  if (!c.alive || c.edge > COYOTE) return;
  if (w.phase === 0) {
    c.ix = -c.x * 0.02;
    c.iz = -c.z * 0.02;
    const m = Math.hypot(c.ix, c.iz) || 1;
    c.ix /= m;
    c.iz /= m;
    c.ih = b.eager && w.tick > GO - 30 ? 1 : 0;
    if (b.eager) {
      b.mode = 'charge';
      b.foe = nearest(w, c);
      b.need = 0.55;
      b.err = (b.r() - 0.5) * 0.3;
      b.until = w.tick + 80;
    }
    return;
  }
  if (w.phase === 2) {
    c.ix = c.iz = c.ih = 0;
    return;
  }
  if (--b.wait <= 0) {
    b.wait = Math.round(lerp(11, 4, b.skill) + b.r() * 3);
    decide(w, c, b);
  }
  steer(w, c, b);
}

function nearest(w, c, test) {
  let best = -1;
  let bd = 1e9;
  for (const o of w.cars) {
    if (o === c || !solid(o) || o.edge > COYOTE || (test && !test(o))) continue;
    const d = (o.x - c.x) ** 2 + (o.z - c.z) ** 2;
    if (d < bd) {
      bd = d;
      best = o.i;
    }
  }
  return best;
}

const headFor = (b, x, z) => {
  const m = Math.hypot(x, z) || 1;
  b.dx = x / m;
  b.dz = z / m;
};

function decide(w, c, b) {
  const { A, tick, phys: F } = w;
  const now = tick;
  const ahead = Math.round(lerp(50, 125, b.skill));

  // 1. Stay on. Is the floor going, or am I sliding off it?
  if (!safeAt(A, c.x, c.z, now, ahead)) {
    b.mode = 'save';
    refuge(w, c, b, ahead);
    b.panic = false;
    return;
  }
  const vx = c.vx + w.env.omega * c.z;
  const vz = c.vz - w.env.omega * c.x;
  const v = Math.hypot(vx, vz);
  if (v > 2.2 && c.boost <= 0) {
    const room = runway(A, c.x, c.z, vx / v, vz / v, now, 30, 12);
    const stop = (v / (c.stun > 0 ? F.stunDrag * 1.6 : F.drag)) * lerp(0.62, 0.8, b.skill);
    if (room < stop + 0.9) {
      b.mode = 'save';
      const d = bestWay(w, c, -vx / v, -vz / v, 0.9);
      b.dx = d.x;
      b.dz = d.z;
      b.panic = room < stop * 0.8 && b.r() < b.skill + 0.1; // hit the boost to get back
      return;
    }
  }
  if (b.mode === 'save') b.mode = 'roam';

  // 2. Get out of the way of somebody who is lined up on me.
  if (b.mode === 'dodge' && now < b.until) return;
  for (const o of w.cars) {
    if (o === c || !o.alive) continue;
    const dx = c.x - o.x;
    const dz = c.z - o.z;
    const d = Math.hypot(dx, dz);
    if (d > 9 || d < 1.5) continue;
    let hx = Math.sin(o.a);
    let hz = Math.cos(o.a);
    let hot = false;
    if (o.boost > 4) {
      const ov = Math.hypot(o.vx, o.vz) || 1;
      hx = o.vx / ov;
      hz = o.vz / ov;
      hot = dx * hx + dz * hz > 0 && Math.abs(dx * hz - dz * hx) < 2.1;
    } else if (o.hold && o.charge > 0.4 && b.skill > 0.45) {
      hot = dx * hx + dz * hz > 0 && Math.abs(dx * hz - dz * hx) < 1.1 + d * 0.1;
    }
    if (!hot) continue;
    if (b.dodged === o.i && now - b.dodgedAt < 55) continue; // one roll of the dice per attack
    b.dodged = o.i;
    b.dodgedAt = now;
    if (b.r() > lerp(0.12, 0.72, b.skill)) continue;
    const side = runway(A, c.x, c.z, hz, -hx, now, ahead, 6) > runway(A, c.x, c.z, -hz, hx, now, ahead, 6) ? 1 : -1;
    b.mode = 'dodge';
    b.until = now + 20;
    b.dx = hz * side;
    b.dz = -hx * side;
    b.hop = d < 5 && b.r() < b.skill * 0.7 && runway(A, c.x, c.z, b.dx, b.dz, now, ahead, 6) > 4.5;
    return;
  }

  // 3. Already winding up: steer() takes it from here.
  if (b.mode === 'charge' && c.hold) return;
  if (b.mode === 'charge' && now > b.until) b.mode = 'roam';

  // 4. Hot potato.
  if (c.bomb > 0) {
    b.foe = nearest(w, c, (o) => c.passT <= 0 || o.i !== c.bombBy);
    b.mode = 'hunt';
    if (b.foe >= 0) windUp(w, c, b, 0.35, true);
    return;
  }
  const hot = nearest(w, c, (o) => o.bomb > 0);
  if (hot >= 0) {
    const o = w.cars[hot];
    const dx = c.x - o.x;
    const dz = c.z - o.z;
    const d = Math.hypot(dx, dz) || 1;
    if (d < 6.5) {
      const way = bestWay(w, c, dx / d, dz / d, 0.7);
      b.mode = 'flee';
      b.dx = way.x;
      b.dz = way.z;
      return;
    }
  }

  // 5. Power-ups.
  let pick = null;
  let pd = 4 + b.greed * 6;
  for (const p of w.picks) {
    toWorld(A, p.x, p.z, now, at);
    const d = Math.hypot(at.x - c.x, at.z - c.z);
    if (d >= pd || !safeAt(A, at.x, at.z, now, d * 9 + 30)) continue;
    let mine = true;
    for (const o of w.cars) if (o !== c && o.alive && Math.hypot(at.x - o.x, at.z - o.z) < d * 0.6) mine = false;
    if (!mine && b.skill > 0.4) continue;
    pd = d;
    pick = { x: at.x, z: at.z };
  }
  if (pick) {
    b.mode = 'fetch';
    b.tx = pick.x;
    b.tz = pick.z;
    return;
  }

  // 6. Pick a fight.
  if (now < b.rest) {
    roam(w, c, b);
    return;
  }
  let best = -1;
  let top = -1e9;
  for (const o of w.cars) {
    if (o === c || !solid(o) || o.edge > 0) continue;
    const dx = o.x - c.x;
    const dz = o.z - c.z;
    const d = Math.hypot(dx, dz) || 1;
    const behind = runway(A, o.x, o.z, dx / d, dz / d, now, 40, 12);
    let s = 9 / (behind + 2) + 5 / (d + 2);
    if (o.i === c.by) s += 0.5; // settle the score
    if (o.i === b.foe) s += 0.35; // and do not dither
    if (o.power === P.SPRING || o.power === P.GRIP) s -= b.skill;
    if (o.size > 1.2) s -= 0.6;
    if (!w.riders[o.i].bot) s -= (1 - b.skill) * 2; // easier ones do not gang up on people
    s += b.r() * 0.5;
    if (s > top) {
      top = s;
      best = o.i;
    }
  }
  if (best < 0) {
    roam(w, c, b);
    return;
  }
  b.foe = best;
  b.mode = 'hunt';
  if (!windUp(w, c, b, 0.4 + b.temper * 0.5, false)) {
    // Get between them and the middle, then push outward.
    const o = w.cars[best];
    const m = Math.hypot(o.x, o.z);
    const back = 4.6;
    b.tx = m > 1 ? o.x - (o.x / m) * back : o.x;
    b.tz = m > 1 ? o.z - (o.z / m) * back : o.z;
    if (Math.hypot(b.tx - c.x, b.tz - c.z) < 1.6) {
      b.tx = o.x;
      b.tz = o.z;
    }
  }
}

// Start charging at the current foe if the shot is on. Returns true if it is.
function windUp(w, c, b, urge, rush) {
  const { A, tick, phys: F } = w;
  const o = w.cars[b.foe];
  if (!o || !solid(o) || c.cool > 0 || c.stun > 0) return false;
  const dx = o.x - c.x;
  const dz = o.z - c.z;
  const d = Math.hypot(dx, dz) || 1;
  if (d > 9.5 || d < 2.05) return false;
  const behind = runway(A, o.x, o.z, dx / d, dz / d, tick, 30, 12);
  const mine = runway(A, c.x, c.z, dx / d, dz / d, tick, 30, 14);
  // Enough to reach them and finish the job.
  const need = clamp((d - 2 + behind * 0.95 - reach(F, 0)) / (reach(F, 1) - reach(F, 0)), 0.18, 1);
  const over = reach(F, need) - mine; // how far past the edge a miss would take me
  const risk = clamp(over / 4, 0, 1);
  if (!rush && risk > b.nerve + (1 - b.skill) * 0.35 + b.r() * 0.2) {
    if (b.r() > 0.3) return false;
    b.need = clamp(need - 0.3, 0.15, 1); // settle for a nudge
  } else b.need = need;
  if (b.r() > urge + (behind < 3.5 ? 0.35 : 0)) return false;
  for (const s of A.statics) {
    if (s.until <= tick) continue;
    toWorld(A, s.x, s.z, tick, at);
    const sx = at.x - c.x;
    const sz = at.z - c.z;
    const along = (sx * dx + sz * dz) / d;
    if (along > 0 && along < d && Math.abs(sx * dz - sz * dx) / d < s.r + 0.8) return false;
  }
  b.mode = 'charge';
  b.err = (b.r() - 0.5) * lerp(0.62, 0.12, b.skill);
  b.until = tick + Math.round((0.35 + F.chargeS * b.need + 0.35) * HZ);
  return true;
}

function roam(w, c, b) {
  if (b.mode === 'roam' && w.tick < b.until && safeAt(w.A, b.tx, b.tz, w.tick, 100)) return;
  b.mode = 'roam';
  b.until = w.tick + 60 + b.r() * 60;
  const a = b.r() * TAU;
  const k = 0.15 + b.r() * 0.35;
  b.tx = w.A.ax * k * Math.cos(a);
  b.tz = w.A.az * k * Math.sin(a);
  if (!safeAt(w.A, b.tx, b.tz, w.tick, 150)) b.tx = b.tz = 0;
}

// Head for the nearest tile that is going to last.
function refuge(w, c, b, ahead) {
  let best = 1e9;
  b.tx = b.tz = 0;
  for (const t of w.A.tiles) {
    if (t.fall < w.tick + ahead + 90) continue;
    toWorld(w.A, t.x, t.z, w.tick, at);
    const d = Math.hypot(at.x - c.x, at.z - c.z) + Math.hypot(at.x, at.z) * 0.25;
    if (d < best) {
      best = d;
      b.tx = at.x;
      b.tz = at.z;
    }
  }
  headFor(b, b.tx - c.x, b.tz - c.z);
}

const way = { x: 0, z: 0 };
// Of twelve directions, the one with the most floor that is also near (px, pz).
function bestWay(w, c, px, pz, bias) {
  let best = -1e9;
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * TAU;
    const x = Math.cos(a);
    const z = Math.sin(a);
    const s = runway(w.A, c.x, c.z, x, z, w.tick, 70, 7) + (x * px + z * pz) * 7 * bias;
    if (s > best) {
      best = s;
      way.x = x;
      way.z = z;
    }
  }
  return way;
}

function steer(w, c, b) {
  const { tick, phys: F } = w;
  let hold = 0;
  let mag = 1;
  switch (b.mode) {
    case 'save': {
      const off = Math.abs(wrap(Math.atan2(b.dx, b.dz) - c.a));
      // Two ticks of held button is a tap: the quickest way back to safety.
      hold = b.panic && off < 0.5 && c.cool <= 0 && !c.hold ? 1 : 0;
      break;
    }
    case 'dodge':
      hold = b.hop && c.cool <= 0 && !c.hold && Math.abs(wrap(Math.atan2(b.dx, b.dz) - c.a)) < 0.6 ? 1 : 0;
      if (hold) b.hop = false;
      break;
    case 'flee':
      break;
    case 'charge': {
      const o = w.cars[b.foe];
      if (!o || !o.alive || o.edge > COYOTE) {
        b.mode = 'roam';
        b.until = 0;
        break;
      }
      const lead = Math.hypot(o.x - c.x, o.z - c.z) / lerp(F.dashMin, F.dashMax, Math.max(c.charge, 0.3));
      const k = lead * lerp(0.2, 0.95, b.skill);
      headFor(b, o.x + (o.vx - c.vx * 0.2) * k - c.x, o.z + (o.vz - c.vz * 0.2) * k - c.z);
      const s = Math.sin(b.err);
      const cs = Math.cos(b.err);
      const x = b.dx * cs + b.dz * s;
      b.dz = b.dz * cs - b.dx * s;
      b.dx = x;
      const off = Math.abs(wrap(Math.atan2(b.dx, b.dz) - c.a));
      hold = 1;
      if (c.hold && c.charge >= b.need && (off < 0.14 || tick > b.until)) {
        hold = 0;
        b.mode = 'roam';
        b.until = 0;
        b.rest = tick + Math.round(lerp(70, 18, b.skill * 0.5 + b.temper * 0.5));
      } else if (!c.hold && c.cool > 0) b.mode = 'roam';
      break;
    }
    default: {
      const dx = b.tx - c.x;
      const dz = b.tz - c.z;
      const d = Math.hypot(dx, dz);
      headFor(b, dx, dz);
      mag = b.mode === 'roam' ? clamp(d / 3, 0, 0.75) : clamp(d / 1.6, 0.35, 1);
      // Go round whatever is bolted to the floor.
      for (const s of w.A.statics) {
        if (s.until <= tick) continue;
        toWorld(w.A, s.x, s.z, tick, at);
        const sx = at.x - c.x;
        const sz = at.z - c.z;
        const along = sx * b.dx + sz * b.dz;
        const across = sx * b.dz - sz * b.dx;
        const near = s.r + radius(c) + 0.3;
        if (along > 0 && along < 4.5 && along < d && Math.abs(across) < near) {
          const side = across > 0 ? -1 : 1;
          headFor(b, b.dx + b.dz * side * 0.9, b.dz - b.dx * side * 0.9);
        }
      }
    }
  }
  c.ix = b.dx * mag;
  c.iz = b.dz * mag;
  c.ih = hold;
}
