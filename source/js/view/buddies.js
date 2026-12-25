// The eight buddies, each modelled together with its car.
//
// A buddy and its car are ONE mesh. Every corner belongs to a part (head, left ear, wheel...) and a
// small table of matrices in the shader moves the parts, so a whole living driver costs one draw call.
// Eyes, mouths and cheeks are drawn by the shader too: they stay sharp at any size and can blink,
// squint, swirl and grit their teeth.
//
// Model space: the car faces +z, stands on y = 0 and its rubber ring has a radius of exactly 1.
// "Left" is -x, "right" is +x.

import { THREE, put, ball, tube, ring, slab, clamp, lerp, hex } from './kit.js';
import { BUDDIES } from '../sim/config.js';

export const PART = {
  CAR: 0, RING: 1, POLE: 2, FLAG: 3, WHEEL: 4, BODY: 5, HEAD: 6, EAR_L: 7, EAR_R: 8,
  ARM_L: 9, ARM_R: 10, JAW: 11, SPIKES: 12, TAIL: 13, TOP: 14,
};
const PARTS = 15;
const PARENT = [-1, -1, 0, 2, 0, 0, 5, 6, 6, 5, 5, 6, 1, 0, 6]; // always a lower number than the part itself

/** What the shader draws for eyes (uEye.w). */
export const EYES = { OPEN: 0, SWIRL: 1, HAPPY: 2, SHUT: 3 };

const TAU = Math.PI * 2;
const INK = 0x1d1b26;
const CREAM = 0xfff1d6;
const EYE_EDGE = 0.82; // how much of its lens an eye fills
const { CAR, RING, POLE, FLAG, WHEEL, BODY, HEAD, EAR_L, EAR_R, ARM_L, ARM_R, JAW, SPIKES, TAIL, TOP } = PART;
const SIDES = [-1, 1];
const GLOSS = { gloss: 1 };
const SATIN = { gloss: 0.5 };
const LAMP = { gloss: 2 };

const blend = (a, b, k) => new THREE.Color(a).lerp(new THREE.Color(b), k).getHex();
const smooth = (a, b, v) => {
  const k = clamp((v - a) / (b - a), 0, 1);
  return k * k * (3 - 2 * k);
};
const steps = (n) => Array.from({ length: n + 1 }, (_, i) => i / n);

// ---------------------------------------------------------------- shapes

/**
 * A curved skin. f(u, v, out) gives the point for u and v in 0..1; it is sampled at the values in
 * `us` and `vs`. Normals come from the shape itself, so seams never show. A value listed twice lets
 * the two sides of that line have their own colours: `tint(i, j)` colours sample (us[i], vs[j]).
 */
function skin(us, vs, f, tint) {
  const nu = us.length;
  const nv = vs.length;
  const pos = new Float32Array(nu * nv * 3);
  const nor = new Float32Array(nu * nv * 3);
  const col = tint ? new Float32Array(nu * nv * 3) : null;
  const p = [0, 0, 0];
  const a = [0, 0, 0];
  const b = [0, 0, 0];
  const mid = [0, 0, 0];
  const E = 1e-3;
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const o = (j * nu + i) * 3;
      f(us[i], vs[j], p);
      const v = clamp(vs[j], E * 2, 1 - E * 2); // the slope at a pole is taken a hair beside it
      f(us[i] + E, v, a);
      f(us[i] - E, v, b);
      const ux = a[0] - b[0];
      const uy = a[1] - b[1];
      const uz = a[2] - b[2];
      f(us[i], v + E, a);
      f(us[i], v - E, b);
      const vx = a[0] - b[0];
      const vy = a[1] - b[1];
      const vz = a[2] - b[2];
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1;
      pos.set(p, o);
      nor[o] = nx / l;
      nor[o + 1] = ny / l;
      nor[o + 2] = nz / l;
      for (let k = 0; k < 3; k++) mid[k] += p[k] / (nu * nv);
      if (col) new THREE.Color(tint(i, j)).toArray(col, o);
    }
  }
  // Turn it right side out.
  let out = 0;
  for (let o = 0; o < pos.length; o += 3) for (let k = 0; k < 3; k++) out += nor[o + k] * (pos[o + k] - mid[k]);
  if (out < 0) for (let o = 0; o < nor.length; o++) nor[o] = -nor[o];
  const apart = (m, n) => Math.abs(pos[m * 3] - pos[n * 3]) + Math.abs(pos[m * 3 + 1] - pos[n * 3 + 1]) + Math.abs(pos[m * 3 + 2] - pos[n * 3 + 2]) > 1e-5;
  const idx = [];
  const tri = (m, n, o) => {
    if (apart(m, n) && apart(n, o) && apart(o, m)) idx.push(...(out < 0 ? [o, n, m] : [m, n, o]));
  };
  for (let j = 0; j + 1 < nv; j++) {
    for (let i = 0; i + 1 < nu; i++) {
      const q = j * nu + i;
      tri(q, q + 1, q + nu + 1);
      tri(q, q + nu + 1, q + nu);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  if (col) g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

/** An ellipsoid of `w` by `h` faces. */
const egg = (x, y, z, rx, ry = rx, rz = rx, w = 9, h = 6) => put(ball(1, w, h), x, y, z, 0, 0, 0, [rx, ry, rz]);

// A value along a list of numbers, smoothly.
function along(list, k) {
  const n = list.length - 1;
  const at = clamp(k, 0, 1) * n;
  const i = Math.min(n - 1, Math.floor(at));
  const t = at - i;
  const p0 = list[Math.max(0, i - 1)];
  const p1 = list[i];
  const p2 = list[i + 1];
  const p3 = list[Math.min(n, i + 2)];
  return p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
}

/**
 * A bendy limb through `path`, a list of [x, y, z, radius]. `flat` squashes it front to back. `sides` is
 * how many it has, or the list of places round it: on a limb that points up, 0 to 0.5 is its front.
 */
function limb(path, sides = 6, vs = steps(4), flat = 1, tint = null) {
  const lists = [0, 1, 2, 3].map((k) => path.map((p) => p[k]));
  const c = [0, 0, 0];
  const t = [0, 0, 0];
  return skin(typeof sides === 'number' ? steps(sides) : sides, vs, (u, v, out) => {
    for (let k = 0; k < 3; k++) {
      c[k] = along(lists[k], v);
      t[k] = along(lists[k], Math.min(1, v + 0.02)) - along(lists[k], Math.max(0, v - 0.02));
    }
    const tl = Math.hypot(t[0], t[1], t[2]) || 1;
    // Two directions across the limb: s to its side, d to its front.
    let sx = t[1];
    let sy = -t[0];
    const sl = Math.hypot(sx, sy);
    if (sl < 0.05 * tl) [sx, sy] = [1, 0];
    else [sx, sy] = [sx / sl, sy / sl];
    const dx = (sy * t[2]) / tl;
    const dy = (-sx * t[2]) / tl;
    const dz = (sx * t[1] - sy * t[0]) / tl;
    const r = Math.max(0, along(lists[3], v));
    const cu = Math.cos(u * TAU) * r;
    const su = Math.sin(u * TAU) * r * flat;
    out[0] = c[0] + sx * cu + dx * su;
    out[1] = c[1] + sy * cu + dy * su;
    out[2] = c[2] + dz * su;
  }, tint);
}

/** An ear: a flat limb with its front lined in another colour. `tip` colours the last stretch. */
function ear(path, fur, lining, flat, tip = null) {
  const us = [0.12, 0.25, 0.38, 0.38, 0.5, 0.75, 1, 1.12];
  const vs = tip ? [0, 0.35, 0.64, 0.64, 1] : [0, 0.3, 0.6, 0.85, 1];
  return limb(path, us, vs, flat, (i, j) => {
    if (tip && j > 2) return tip;
    return i < 3 ? blend(lining[0], lining[1], vs[j]) : blend(fur[0], fur[1], vs[j]);
  });
}

/** Something turned on a lathe: rows of [radius, height, colour]. A row given twice makes a crisp edge. */
function turned(rows, sides) {
  const n = rows.length - 1;
  return skin(steps(sides), steps(n), (u, v, out) => {
    const at = clamp(v, 0, 1) * n;
    const i = Math.min(n - 1, Math.floor(at));
    const r = lerp(rows[i][0], rows[i + 1][0], at - i);
    out[0] = Math.sin(u * TAU) * r;
    out[1] = lerp(rows[i][1], rows[i + 1][1], at - i);
    out[2] = Math.cos(u * TAU) * r;
  }, (i, j) => rows[j][2]);
}

/**
 * A round patch lying on the ellipsoid `on` ([x, y, z, rx, ry, rz]): `wx` by `wy`, centred on (x, y) seen
 * from the front, and swelling out by `swell` in the middle. `side` -1 mirrors it to the left.
 */
function patch(on, x, y, wx, wy, swell, side, us, vs) {
  const [cx, cy, cz, a, b, c] = on;
  const dx = x - cx;
  const dy = y - cy;
  const dz = c * Math.sqrt(1 - (dx / a) ** 2 - (dy / b) ** 2);
  const ahead = new THREE.Vector3(dx / a ** 2, dy / b ** 2, dz / c ** 2).normalize();
  const right = new THREE.Vector3(ahead.z, 0, -ahead.x).normalize();
  const up = new THREE.Vector3().crossVectors(ahead, right);
  return skin(us, vs, (u, v, out) => {
    const px = Math.cos(u * TAU) * v * wx;
    const py = Math.sin(u * TAU) * v * wy;
    let qx = dx + right.x * px + up.x * py;
    let qy = dy + right.y * px + up.y * py;
    let qz = dz + right.z * px + up.z * py;
    const k = 1 / Math.hypot(qx / a, qy / b, qz / c); // back onto the ellipsoid
    qx *= k;
    qy *= k;
    qz *= k;
    const lift = 0.006 + swell * (1 - v * v) ** 1.5;
    const l = Math.hypot(qx / a ** 2, qy / b ** 2, qz / c ** 2);
    out[0] = (cx + qx + (qx / a ** 2 / l) * lift) * side;
    out[1] = cy + qy + (qy / b ** 2 / l) * lift;
    out[2] = cz + qz + (qz / c ** 2 / l) * lift;
  });
}

// Collects painted pieces, remembering which part each corner moves with, how glossy it is and
// where it lies on a face.
class Model {
  constructor() {
    this.pos = [];
    this.nor = [];
    this.col = [];
    this.part = []; // part, gloss (2 for a lamp), place along the whitewall line
    this.face = []; // place on something the shader draws, and what: 1 face, 2 left eye, 3 right eye, -1 grille
    this.idx = [];
    this.pivots = new Float32Array(PARTS * 3);
    this.off = [0, 0, 0];
    this.inside = null; // (x, y, z) => whether that place lies buried in the head
  }

  /** The point a part turns about, in the space pieces are being added in. */
  pivot(part, x, y, z) {
    this.pivots.set([x + this.off[0], y + this.off[1], z + this.off[2]], part * 3);
  }

  /**
   * Adds a piece painted from `low` to `high`, bottom to top; null when it brings its own colours.
   * gloss: 0 fur, 1 enamel, 2 a lamp. face(x, y, z, out) fills in the place on what the shader draws.
   * gone(x, y, z): is that place out of sight for good? Faces with all their corners there are left out.
   */
  add(part, g, low, high = low, { gloss = 0, line = null, face = null, gone = part === HEAD ? this.inside : null } = {}) {
    const p = g.attributes.position;
    const n = g.attributes.normal;
    const own = low === null ? g.attributes.color : null;
    const c0 = new THREE.Color(low ?? 0);
    const c1 = new THREE.Color(high ?? 0);
    const c = new THREE.Color();
    const base = this.pos.length / 3;
    const lost = [];
    const f = [0, 0, 0];
    g.computeBoundingBox();
    const { min, max } = g.boundingBox;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const z = p.getZ(i);
      this.pos.push(x + this.off[0], y + this.off[1], z + this.off[2]);
      this.nor.push(n.getX(i), n.getY(i), n.getZ(i));
      if (own) c.fromBufferAttribute(own, i);
      else c.copy(c0).lerp(c1, (y - min.y) / (max.y - min.y || 1));
      this.col.push(c.r, c.g, c.b);
      this.part.push(part, gloss, line ? line(i, x, z) : 0);
      f.fill(0);
      if (face) face(x, y, z, f, i);
      this.face.push(f[0], f[1], f[2]);
      lost.push(gone ? gone(x, y, z) : false);
    }
    const corner = (k) => (g.index ? g.index.getX(k) : k);
    for (let i = 0; i < (g.index || p).count; i += 3) {
      const three = [corner(i), corner(i + 1), corner(i + 2)];
      if (!three.every((k) => lost[k])) this.idx.push(...three.map((k) => base + k));
    }
    g.dispose();
  }

  /**
   * A pair of eyes, `rx` by `ry` and centred on (x, y): lenses that swell out of the ellipsoid `on` in the
   * colour the `fur` has there. The shader draws the eyes on them.
   */
  eyes(x, y, rx, ry, on, fur, swell = 0.38) {
    const wx = rx / EYE_EDGE;
    const wy = ry / EYE_EDGE;
    const around = steps(12);
    const rows = [0, 0.42, 0.76, 1];
    const tone = (h) => blend(fur[0], fur[1], clamp((h - on[1] + on[4]) / (2 * on[4]), 0, 1));
    for (const s of SIDES) {
      this.add(HEAD, patch(on, x, y, wx, wy, swell * wx, s, around, rows), tone(y - wy), tone(y + wy), {
        gloss: 0.5,
        face(_x, _y, _z, out, i) {
          const a = around[i % around.length] * TAU;
          const v = rows[Math.floor(i / around.length)];
          out[0] = Math.cos(a) * v * s;
          out[1] = Math.sin(a) * v;
          out[2] = s < 0 ? 2 : 3;
        },
      });
    }
  }

  done() {
    const g = new THREE.BufferGeometry();
    const put3 = (name, list) => g.setAttribute(name, new THREE.Float32BufferAttribute(list, 3));
    put3('position', this.pos);
    put3('normal', this.nor);
    put3('color', this.col);
    put3('aPart', this.part);
    put3('aFace', this.face);
    g.setIndex(this.idx);
    return g;
  }
}

// The front of a head, up to `back`: mouth and cheeks are drawn wherever their place on the face falls.
const front = (back) => ({
  face(x, y, z, out) {
    out[0] = x;
    out[1] = y;
    out[2] = z < back ? 0 : 1;
  },
});

// ---------------------------------------------------------------- the car

const LINE_AT = [47, 62]; // degrees round the rubber where the whitewall line runs

function chassis(m, b, { trim }) {
  const { body } = b;
  const dark = blend(b.dark, INK, 0.1);
  const high = blend(body, 0xffffff, 0.1);
  const light = blend(body, 0xffffff, 0.55);
  const inside = 0x2a2431;

  // The rubber ring. Its line lights up from the back to the front as a boost charges.
  const rows = [-112, -48, 0, LINE_AT[0], LINE_AT[0], LINE_AT[1], LINE_AT[1], 110, 150].map((d) => (d * Math.PI) / 180);
  const rubber = [0x0f0e15, 0x17151f, 0x25222f, 0x37333f, CREAM, CREAM, 0x3d3946, 0x2b2834, 0x15131c];
  const span = rows[rows.length - 1] - rows[0];
  const around = steps(24);
  m.add(RING, skin(around, rows.map((r) => (r - rows[0]) / span), (u, v, out) => {
    const r = 0.795 + 0.205 * Math.cos(rows[0] + v * span);
    out[0] = Math.sin(u * TAU) * r;
    out[1] = 0.33 + 0.21 * Math.sin(rows[0] + v * span);
    out[2] = Math.cos(u * TAU) * r;
  }, (i, j) => rubber[j]), null, null, {
    gloss: 0.3,
    line(i, x, z) {
      const row = Math.floor(i / around.length);
      return row === 4 || row === 5 ? 1 + Math.abs(Math.atan2(x, z)) / Math.PI : 0;
    },
  });
  // Seen when it tumbles: a plate in the car's own colour.
  for (const [r, y, c] of [[0.75, 0.16, 0x2b2633], [0.45, 0.13, body]]) m.add(RING, put(new THREE.CircleGeometry(r, 12), 0, y, 0, Math.PI / 2), c);

  m.pivot(CAR, 0, 0.35, 0); // it rocks in its rubber
  // The tub: low in front, with a seat back behind. `row` is [radius, height] of its outline, for how far
  // round to the front (f) and the back (k) you are.
  const S = 0.15; // half the width of the stripe down the nose, in radians
  const half = [S, 0.42, 0.75, 1.12, 1.5, 1.88, 2.25, 2.62, Math.PI];
  const angles = [-S, S, ...half, ...half.slice(0, -1).reverse().map((a) => TAU - a)];
  const N = 7;
  const row = (j, f, k, out) => {
    switch (j) {
      case 0: out[0] = 0.66; out[1] = 0.3; break;
      case 1: out[0] = 0.755 + 0.045 * f; out[1] = 0.52; break;
      case 2: out[0] = 0.79 + 0.065 * f - 0.01 * k; out[1] = 0.65 + 0.05 * k; break;
      case 3: out[0] = 0.745 - 0.02 * f - 0.02 * k; out[1] = 0.76 + 0.02 * f + 0.25 * k; break;
      case 4: out[0] = 0.675 - 0.23 * f - 0.025 * k; out[1] = 0.8 + 0.07 * f + 0.33 * k; break;
      case 5: out[0] = 0.595 - 0.25 * f - 0.02 * k; out[1] = 0.8 + 0.08 * f + 0.33 * k; break;
      case 6: out[0] = 0.555 - 0.24 * f - 0.02 * k; out[1] = 0.72 + 0.08 * f + 0.3 * k; break;
      default: out[0] = 0.45 - 0.18 * f; out[1] = 0.42;
    }
  };
  const q0 = [0, 0];
  const q1 = [0, 0];
  const paint = [dark, dark, body, high, high, light, light, inside, inside, 0x15121b];
  const stripe = [dark, blend(trim, dark, 0.4), trim, trim, trim, light, light, inside, inside, 0x15121b];
  m.add(CAR, skin(angles.map((a) => a / TAU), [0, 1, 2, 3, 4, 4, 5, 5, 6, 7].map((j) => j / N), (u, v, out) => {
    const c = Math.cos(u * TAU);
    const f = smooth(0.1, 1, c);
    const k = smooth(0, 0.85, -c);
    const at = clamp(v * N, 0, N - 1e-6);
    const j = Math.floor(at);
    row(j, f, k, q0);
    row(j + 1, f, k, q1);
    const r = lerp(q0[0], q1[0], at - j);
    out[0] = Math.sin(u * TAU) * r;
    out[1] = lerp(q0[1], q1[1], at - j);
    out[2] = c * r;
  }, (i, j) => (i < 2 ? stripe : paint)[j]), null, null, {
    gloss: 1,
    // The grille copies the driver's mouth, so the car grins and grits its teeth along with it.
    face(x, y, z, out, i) {
      out[0] = x / 0.23;
      out[1] = (y - 0.735) / 0.2;
      out[2] = i < angles.length * 5 && z > 0.2 ? -1 : 0; // the first five rows are its outside
    },
  });

  m.add(CAR, put(new THREE.CircleGeometry(0.52, 10), 0, 0.43, 0, -Math.PI / 2), 0x15121b);

  // Big round lamps, so front is front even from straight above.
  const lamp = [
    [0.11, -0.16, dark], [0.17, 0, body], [0.165, 0.065, high], [0.14, 0.075, INK],
    [0.12, 0.08, INK], [0.12, 0.08, 0xffe08a], [0.07, 0.122, 0xfff6d2], [0, 0.135, 0xfffdf0],
  ];
  for (const s of SIDES) m.add(CAR, put(turned(lamp, 9), 0.45 * s, 0.7, 0.6, 0.95, 0.35 * s), null, null, { gloss: 1.6 });

  // The pole stands to one side, clear of the driver's head, with a pennant that shows the way it flies.
  const [px, pz] = [0.47, -0.41];
  m.pivot(POLE, px, 1, pz);
  m.add(POLE, put(tube(0.02, 0.032, 1.14, 5, true), px, 1.6, pz), 0x8d8798, 0xefeaf2, GLOSS);
  m.add(POLE, put(tube(0.045, 0.08, 0.1, 6, true), px, 1.08, pz), 0x5f5a6b, 0x9a94a6, GLOSS);
  m.add(POLE, egg(px, 2.19, pz, 0.062, 0.062, 0.062, 6, 3), trim, trim, GLOSS);
  m.pivot(FLAG, px, 2.0, pz);
  for (const s of SIDES) {
    m.add(FLAG, skin([0, 0.5, 1], [0, 1], (u, v, out) => {
      out[0] = px + s * 0.004 + Math.sin(u * 5) * 0.04;
      out[1] = 2.12 - (s < 0 ? v : 1 - v) * 0.3 * (1 - u * 0.92) - u * 0.12;
      out[2] = pz - 0.02 - u * 0.5;
    }, (i) => (i < 1 ? trim : body)), null);
  }

  m.pivot(WHEEL, 0, 0.94, 0.37);
  m.add(WHEEL, put(ring(0.165, 0.034, 9, 3), 0, 0.94, 0.37, -0.75), INK, 0x4a4456, SATIN);
}

// Snack: pineapple spikes round the rubber.
function spikes(m) {
  m.pivot(SPIKES, 0, 0.34, 0);
  const n = 13;
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.5) / n) * TAU;
    const spike = put(new THREE.ConeGeometry(0.146, 0.47, 4, 1, true), 0, 0.146, 0, 0, 0.8);
    m.add(SPIKES, put(spike, Math.sin(a) * 1.042, 0.385, Math.cos(a) * 1.042, Math.PI / 2 - 0.35, a), 0xf0a21c, 0xffe06a, SATIN);
  }
}

// ---------------------------------------------------------------- the drivers

const NECK = [0, 1.35, -0.13]; // middle of the head

// Chest, arms and paws. Afterwards everything is placed from the middle of the head.
function bust(m, fur, chest, paw = fur) {
  m.pivot(BODY, 0, 0.62, -0.1);
  const belly = [0, 0.72, -0.12, 0.36, 0.36, 0.3];
  m.add(BODY, egg(...belly, 9, 5), ...fur, { gone: (x, y) => y < 0.45 }); // the seat hides the rest
  if (chest) m.add(BODY, patch(belly, 0, 0.76, 0.24, 0.27, 0.02, 1, steps(10), [0, 0.6, 1]), ...chest);
  for (const s of SIDES) {
    const part = s < 0 ? ARM_L : ARM_R;
    m.pivot(part, 0.29 * s, 0.86, -0.06);
    m.add(part, limb([[0.28 * s, 0.86, -0.08, 0.1], [0.34 * s, 0.85, 0.12, 0.085], [0.2 * s, 0.93, 0.3, 0.07]], 5, steps(2)), ...fur);
    m.add(part, egg(0.18 * s, 0.955, 0.35, 0.1, 0.095, 0.1, 6, 4), ...paw);
  }
  m.off = NECK;
  m.pivot(HEAD, 0, -0.42, 0);
}

// Is a place inside the ellipsoid round (0, y, 0)? Its flat faces cut the corners, so that is a little less than all of it.
const within = (y, rx, ry, rz) => (px, py, pz) => (px / rx) ** 2 + ((py - y) / ry) ** 2 + (pz / rz) ** 2 < 0.92;

/** A round head about (0, y, 0). Its foot sits in the chest, and a hat may cover it from the height `hat` up. */
function skull(m, y, [rx, ry, rz], fur, face, hat = Infinity) {
  m.add(HEAD, egg(0, y, 0, rx, ry, rz, 14, 10), ...fur, { ...face, gone: (px, py) => py < y - ry * 0.95 || py > hat });
  m.inside = within(y, rx, ry, rz);
}

// Each returns where its mouth and cheeks go: [x, y, half width, depth when open] and [x, y, radius] on the face.
const DRIVERS = {
  duck(m) {
    const fur = [0xf3a40c, 0xffe860];
    bust(m, fur, [0xffd95a, 0xfff0a8]);
    skull(m, 0, [0.5, 0.51, 0.48], fur, front(0.1));
    m.eyes(0.2, 0.17, 0.145, 0.185, [0, 0, 0, 0.5, 0.51, 0.48], fur);
    // The bill: flat, broad and turned up at the tip.
    const bill = (w0, h0, len, y0, lift) => skin(steps(9), [0, 0.4, 0.75, 1], (u, v, out) => {
      const w = w0 * (0.72 + 0.55 * v) * Math.sqrt(Math.max(0, 1 - Math.max(0, (v - 0.4) / 0.6) ** 2));
      const h = h0 * (1 - 0.3 * v) * Math.sqrt(Math.max(0, 1 - v ** 6));
      out[0] = Math.cos(u * TAU) * w;
      out[1] = y0 + Math.sin(u * TAU) * h + lift * v * v;
      out[2] = 0.3 + v * len;
    });
    m.add(HEAD, bill(0.26, 0.1, 0.5, -0.09, 0.05), 0xef7410, 0xffa838, SATIN);
    m.pivot(JAW, 0, -0.15, 0.3);
    m.add(JAW, bill(0.21, 0.06, 0.4, -0.19, 0.03), 0xd9600a, 0xf08420, SATIN);
    m.add(JAW, put(new THREE.CircleGeometry(1, 9), 0, -0.118, 0.47, -Math.PI / 2, 0, 0, [0.17, 0.2, 1]), 0x7a1f2b); // seen when it opens
    // A tuft that never lies down.
    m.pivot(TOP, 0, 0.44, -0.06);
    const down = [0xf7bd2c, 0xfff0a0];
    m.add(TOP, limb([[0, 0.42, -0.02, 0.07], [0, 0.64, -0.05, 0.085], [0, 0.82, -0.2, 0]], 5, steps(3)), ...down);
    for (const s of SIDES) m.add(TOP, limb([[0.05 * s, 0.42, -0.06, 0.06], [0.16 * s, 0.6, -0.11, 0.07], [0.27 * s, 0.68, -0.27, 0]], 5, steps(3)), ...down);
    m.off = [0, 0, 0];
    m.pivot(TAIL, 0, 1.0, -0.6);
    for (const s of [-1, 0, 1]) {
      const feather = [[0.12 * s, 0.95, -0.6, 0.13], [0.22 * s, 1.12, -0.86, 0.14], [0.32 * s, 1.44 - Math.abs(s) * 0.12, -0.98, 0]];
      m.add(TAIL, limb(feather, 5, steps(3), 0.6), 0xf7bd2c, 0xfff6cf);
    }
    return { cheek: [0.36, -0.1, 0.085] };
  },

  bunny(m) {
    const fur = [0xf2b3c2, 0xfff6f1];
    const lining = [0xff86ad, 0xffb0c8];
    bust(m, fur);
    skull(m, 0, [0.52, 0.48, 0.48], fur, front(0.1));
    m.eyes(0.215, 0.1, 0.135, 0.18, [0, 0, 0, 0.52, 0.48, 0.48], fur);
    m.add(HEAD, egg(0, -0.13, 0.36, 0.2, 0.14, 0.17, 9, 6), 0xffdcdc, 0xfffaf5, front(0.3));
    m.add(HEAD, egg(0, -0.04, 0.52, 0.065, 0.045, 0.045, 6, 4), 0xf0598c, 0xff86ac, SATIN);
    // One ear up, one ear down.
    m.pivot(EAR_L, -0.18, 0.36, -0.04);
    m.add(EAR_L, ear([[-0.18, 0.33, -0.03, 0.1], [-0.24, 0.64, -0.06, 0.165], [-0.31, 0.95, -0.14, 0.16], [-0.36, 1.18, -0.24, 0]], fur, lining, 0.45), null);
    m.pivot(EAR_R, 0.18, 0.36, -0.04);
    m.add(EAR_R, ear([[0.18, 0.33, -0.03, 0.1], [0.27, 0.68, -0.05, 0.165], [0.54, 0.76, -0.06, 0.16], [0.75, 0.44, -0.04, 0]], fur, lining, 0.45), null);
    m.off = [0, 0, 0];
    // A big ribbon on the back of the seat.
    m.pivot(TAIL, 0, 1.08, -0.66);
    const satin = [0xe2306f, 0xffa3c6];
    for (const s of SIDES) {
      const loop = [[0, 1.1, -0.7, 0.05], [0.24 * s, 1.24, -0.75, 0.17], [0.46 * s, 1.16, -0.75, 0.19], [0.52 * s, 1.12, -0.75, 0]];
      m.add(TAIL, limb(loop, 6, steps(3), 0.5), ...satin, SATIN);
      m.add(TAIL, limb([[0.02 * s, 1.08, -0.72, 0.05], [0.14 * s, 0.9, -0.8, 0.09], [0.22 * s, 0.74, -0.86, 0.02]], 5, steps(2), 0.4), ...satin, SATIN);
    }
    m.add(TAIL, egg(0, 1.11, -0.76, 0.1, 0.1, 0.09, 7, 5), 0xd1326f, 0xff8fb8, SATIN);
    return { mouth: [0, -0.175, 0.1, 1.15], cheek: [0.37, -0.12, 0.09] };
  },

  fox(m) {
    const fur = [0xd8400f, 0xffa247];
    const cream = [0xf6c896, 0xfff6e6];
    bust(m, fur, cream, [0x3a2230, 0x5a3440]);
    skull(m, 0.02, [0.49, 0.45, 0.45], fur);
    // Cheek ruffs make the head a diamond.
    for (const s of SIDES) {
      m.add(HEAD, limb([[0.12 * s, -0.12, 0.17, 0.22], [0.36 * s, -0.19, 0.12, 0.2], [0.64 * s, -0.33, 0.02, 0]], 7, steps(3), 0.9), ...cream);
    }
    // The snout is orange on top and cream below.
    const snout = [[-0.05, 0.22, 0.26], [-0.09, 0.44, 0.175], [-0.12, 0.63, 0.1], [-0.13, 0.69, 0.05]]; // y, z, radius
    const lists = [0, 1, 2].map((k) => snout.map((p) => p[k]));
    m.add(HEAD, skin([0.02, 0.14, 0.25, 0.36, 0.48, 0.48, 0.61, 0.75, 0.89, 1.02], steps(3), (u, v, out) => {
      const r = along(lists[2], v);
      out[0] = Math.cos(u * TAU) * r * 1.12;
      out[1] = along(lists[0], v) + Math.sin(u * TAU) * r * 0.85;
      out[2] = along(lists[1], v);
    }, (i) => (i < 5 ? 0xf87a2c : 0xfff0dc)), null, null, front(0.4));
    m.add(HEAD, egg(0, -0.09, 0.7, 0.078, 0.062, 0.055, 7, 4), INK, 0x4a4456, GLOSS);
    m.eyes(0.21, 0.14, 0.125, 0.165, [0, 0.02, 0, 0.49, 0.45, 0.45], fur);
    for (const s of SIDES) {
      const part = s < 0 ? EAR_L : EAR_R;
      m.pivot(part, 0.28 * s, 0.34, -0.04);
      const path = [[0.25 * s, 0.26, -0.02, 0.21], [0.34 * s, 0.58, -0.06, 0.16], [0.43 * s, 0.94, -0.12, 0]];
      m.add(part, ear(path, [0xe85f22, 0xf98636], cream, 0.5, 0x3d2430), null);
    }
    m.off = [0, 0, 0];
    // A brush of a tail with a cream tip.
    m.pivot(TAIL, 0, 0.95, -0.6);
    const brush = [[0, 0.86, -0.58, 0.1], [0, 1.0, -0.88, 0.18], [0, 1.34, -1.02, 0.24], [0, 1.72, -0.9, 0.18], [0, 1.94, -0.75, 0]];
    const tones = [0xc23f14, 0xe2571c, 0xf5752a, 0xff9340, 0xfff0da, 0xfffaf0, 0xfffaf0];
    m.add(TAIL, limb(brush, 7, [0, 0.2, 0.42, 0.64, 0.64, 0.84, 1], 1, (i, j) => tones[j]), null);
    return { mouth: [0, -0.18, 0.085, 1.15] };
  },

  frog(m) {
    const fur = [0x45a636, 0xb9f069];
    bust(m, fur, [0xd7f09a, 0xf2ffc8]);
    // A wide head with a pale jaw.
    const jaw = 0.4;
    const vs = [0, 0.14, 0.27, jaw, jaw, 0.52, 0.66, 0.8, 0.91, 1];
    m.add(HEAD, skin(steps(14), vs, (u, v, out) => {
      const t = v * Math.PI;
      out[0] = Math.sin(u * TAU) * Math.sin(t) * 0.6;
      out[1] = -0.05 - Math.cos(t) * 0.4;
      out[2] = Math.cos(u * TAU) * Math.sin(t) * 0.5;
    }, (i, j) => (j < 4 ? blend(0xb9dd72, 0xeefbb6, vs[j] / jaw) : blend(0x57b83f, 0xb9f069, (vs[j] - jaw) / (1 - jaw)))), null, null, front(0.1));
    m.inside = within(-0.05, 0.6, 0.4, 0.5);
    // Eyes on top of the head are what a frog is.
    for (const s of SIDES) m.add(HEAD, egg(0.3 * s, 0.3, 0.04, 0.235, 0.245, 0.23, 9, 6), 0x6cc447, 0xb9f069);
    m.eyes(0.325, 0.36, 0.16, 0.175, [0.3, 0.3, 0.04, 0.235, 0.245, 0.23], [0x6cc447, 0xb9f069], 0.2);
    for (const s of SIDES) m.add(HEAD, egg(0.05 * s, 0.05, 0.475, 0.022, 0.018, 0.02, 4, 3), 0x2f6f2a);
    m.off = [0, 0, 0];
    // A water lily on the back.
    m.pivot(TAIL, 0, 1.0, -0.7);
    m.add(TAIL, put(tube(0.4, 0.33, 0.06, 12), 0, 1.14, -0.72, -0.5), 0x1f7a35, 0x59c95a, SATIN);
    for (let i = 0; i < 6; i++) {
      const petal = limb([[0, 0, 0, 0.05], [0, 0.11, 0.14, 0.085], [0, 0.25, 0.21, 0]], 4, steps(2), 0.6);
      m.add(TAIL, put(put(petal, 0, 0, 0, 0, (i / 6) * TAU), 0, 1.17, -0.74, -0.5), 0xff6fa8, 0xffd3e4);
    }
    m.add(TAIL, egg(0, 1.25, -0.78, 0.075, 0.075, 0.075, 6, 4), 0xffc531, 0xffe37a);
    return { mouth: [0, -0.13, 0.32, 0.72], cheek: [0.41, -0.05, 0.075] };
  },

  bear(m) {
    const fur = [0x844b26, 0xdc9d63];
    bust(m, fur, [0xd9a873, 0xf0cfa0]);
    skull(m, 0, [0.54, 0.5, 0.48], fur, front(0.1));
    m.add(HEAD, egg(0, -0.13, 0.35, 0.26, 0.2, 0.2, 12, 7), 0xe0b17c, 0xfde2b8, front(0.35));
    m.add(HEAD, egg(0, -0.015, 0.53, 0.1, 0.068, 0.055, 7, 4), INK, 0x4a4456, GLOSS);
    m.eyes(0.215, 0.14, 0.125, 0.165, [0, 0, 0, 0.54, 0.5, 0.48], fur);
    for (const s of SIDES) {
      const part = s < 0 ? EAR_L : EAR_R;
      m.pivot(part, 0.36 * s, 0.32, -0.02);
      m.add(part, egg(0.41 * s, 0.4, -0.04, 0.2, 0.2, 0.12, 8, 5), 0xa3673b, 0xdc9d63);
      m.add(part, put(put(turned([[0.13, 0, 0xedbf8c], [0.09, 0.055, 0xf4cb98], [0, 0.075, 0xfad8ac]], 9), 0, 0, 0, Math.PI / 2), 0.41 * s, 0.395, 0.04), null);
    }
    m.off = [0, 0, 0];
    // His honey comes along.
    m.pivot(TAIL, 0, 0.95, -0.66);
    const honey = 0xffb51c;
    const pot = [
      [0.12, 0, 0x7a3d16], [0.27, 0.07, 0xb55c1f], [0.31, 0.25, 0xe08a3a], [0.23, 0.39, 0xd07a30],
      [0.23, 0.39, honey], [0.28, 0.43, honey], [0.25, 0.5, 0xffd45a], [0, 0.49, 0xffe07a],
    ];
    m.add(TAIL, put(turned(pot, 8), 0, 0.98, -0.74, -0.12), null, null, GLOSS);
    m.add(TAIL, put(tube(0.022, 0.022, 0.36, 4, true), 0.05, 1.6, -0.79, -0.25, 0, -0.25), 0xb07a48, 0xe0b078);
    m.add(TAIL, egg(0.1, 1.79, -0.84, 0.075, 0.085, 0.075, 6, 4), 0xe08a1c, 0xffcf52, GLOSS);
    return { mouth: [0, -0.18, 0.12, 1.15], cheek: [0.4, -0.08, 0.08] };
  },

  penguin(m) {
    const fur = [0x18213f, 0x42558f];
    bust(m, fur, [0xc9dcf2, 0xffffff], [0x2a3767, 0x4a5f9c]);
    skull(m, 0, [0.5, 0.5, 0.48], fur, front(0), 0.29);
    m.eyes(0.19, 0.02, 0.125, 0.165, [0, 0, 0, 0.5, 0.5, 0.48], [0xf6faff, 0xf6faff]);
    const beak = (y, h, len) => limb([[0, y, 0.4, 0.15], [0, y - 0.01, 0.56, 0.12], [0, y - 0.05, 0.4 + len, 0]], 7, steps(3), h);
    m.add(HEAD, beak(-0.12, 0.6, 0.38), 0xf0800c, 0xffb63e, SATIN);
    m.pivot(JAW, 0, -0.16, 0.42);
    m.add(JAW, beak(-0.17, 0.4, 0.32), 0xd96708, 0xf0901c, SATIN);
    m.add(JAW, put(new THREE.CircleGeometry(1, 3, -Math.PI / 2), 0, -0.135, 0.56, 0.33 - Math.PI / 2, 0, 0, [0.12, 0.15, 1]), 0x7a1f2b); // seen when it opens
    // A knitted hat with a bobble.
    const [a, b] = [0x2b74e6, 0x6aa6ff];
    const rib = [a, a, b, b, a, a, a];
    const tilt = -0.3;
    m.add(HEAD, put(skin(steps(14), [0, 0.3, 0.3, 0.62, 0.62, 0.84, 1], (u, v, out) => {
      const t = v * Math.PI * 0.5;
      out[0] = Math.sin(u * TAU) * Math.cos(t) * 0.52;
      out[1] = 0.17 + Math.sin(t) * 0.42;
      out[2] = Math.cos(u * TAU) * Math.cos(t) * 0.5;
    }, (i, j) => rib[j]), 0, 0, 0, tilt), null);
    m.add(HEAD, put(put(ring(0.5, 0.08, 14, 4), 0, 0.19, 0), 0, 0, 0, tilt), 0xb9d3fb, 0xffffff);
    m.pivot(TOP, 0, 0.55, -0.17);
    m.add(TOP, egg(0, 0.67, -0.22, 0.17, 0.16, 0.17, 8, 5), 0xb9d3fb, 0xffffff);
    m.off = [0, 0, 0];
    // Packed lunch.
    m.pivot(TAIL, 0, 0.95, -0.7);
    const scales = [0xff7d4a, 0xffc7a2];
    const fish = [[0, 0.9, -0.7, 0.06], [0, 1.12, -0.78, 0.17], [0, 1.38, -0.82, 0.14], [0, 1.58, -0.84, 0.045], [0, 1.62, -0.84, 0.035]];
    m.add(TAIL, limb(fish, 7, steps(4), 0.55), ...scales, GLOSS);
    for (const s of SIDES) {
      m.add(TAIL, limb([[0, 1.57, -0.84, 0.05], [0.11 * s, 1.7, -0.85, 0.07], [0.2 * s, 1.85, -0.86, 0]], 4, steps(2), 0.5), ...scales, GLOSS);
    }
    return { cheek: [0.31, -0.17, 0.08], mask: [0.175, -0.02, 0.265, 0.31] };
  },

  cat(m) {
    const fur = [0x8259d2, 0xdcc8ff];
    bust(m, fur, [0xe6daff, 0xf6f0ff]);
    skull(m, 0, [0.55, 0.46, 0.47], fur, front(0.1));
    for (const s of SIDES) m.add(HEAD, egg(0.09 * s, -0.14, 0.41, 0.13, 0.1, 0.1, 7, 4), 0xe0d0ff, 0xffffff, front(0.35));
    m.add(HEAD, egg(0, -0.07, 0.51, 0.06, 0.042, 0.04, 6, 4), 0xf06aa0, 0xff9cc0, SATIN);
    m.eyes(0.225, 0.08, 0.15, 0.17, [0, 0, 0, 0.55, 0.46, 0.47], fur);
    for (const s of SIDES) {
      for (const k of SIDES) {
        m.add(HEAD, put(tube(0.01, 0.01, 0.34, 3, true), 0.44 * s, -0.12 + k * 0.045, 0.36, 0, 0.5 * s, Math.PI / 2 + 0.13 * k * s), 0xffffff);
      }
    }
    // Three stripes over the brow.
    for (const s of [-1, 0, 1]) {
      m.add(HEAD, limb([[0.13 * s, 0.33, 0.33, 0.02], [0.12 * s, 0.42, 0.2, 0.04], [0.1 * s, 0.465, 0.02, 0]], 3, steps(3), 0.6), 0x6a45c4, 0x7a55d0);
    }
    for (const s of SIDES) {
      const part = s < 0 ? EAR_L : EAR_R;
      m.pivot(part, 0.36 * s, 0.28, 0);
      const path = [[0.33 * s, 0.18, 0, 0.24], [0.41 * s, 0.48, -0.02, 0.145], [0.49 * s, 0.77, -0.05, 0]];
      m.add(part, ear(path, [0xa283e6, 0xc9b1fb], [0xff7bb0, 0xffb3d0], 0.5), null);
    }
    // Headphones: this one never stops playing.
    const band = [[-0.57, 0, -0.08, 0.055], [-0.53, 0.38, -0.1, 0.055], [0, 0.62, -0.12, 0.055], [0.53, 0.38, -0.1, 0.055], [0.57, 0, -0.08, 0.055]];
    m.add(HEAD, limb(band, 4, steps(6)), INK, 0x454052, GLOSS);
    const cup = [[0.17, 0, INK], [0.2, 0.05, 0x3a3546], [0.17, 0.12, 0x454052], [0.12, 0.13, 0x454052], [0.12, 0.13, 0x22d3f5], [0, 0.16, 0x9df3ff]];
    for (const s of SIDES) m.add(HEAD, put(turned(cup, 8), 0.52 * s, -0.02, -0.06, 0, 0, (-Math.PI / 2) * s), null, null, { gloss: 1.6 });
    m.off = [0, 0, 0];
    m.pivot(TAIL, 0, 0.95, -0.62);
    const tail = [
      [0, 0.88, -0.58, 0.09], [0, 1.08, -0.9, 0.095], [-0.04, 1.44, -0.95, 0.095],
      [-0.14, 1.74, -0.78, 0.095], [-0.3, 1.76, -0.6, 0.07], [-0.32, 1.64, -0.56, 0],
    ];
    const tones = [0x8a68d8, 0xa486ea, 0xb79bf4, 0x6a45c4, 0x6a45c4, 0xc3abf8, 0xc3abf8, 0x6a45c4, 0x7a55d0, 0x7a55d0];
    m.add(TAIL, limb(tail, 6, [0, 0.2, 0.4, 0.4, 0.55, 0.55, 0.7, 0.7, 0.85, 1], 1, (i, j) => tones[j]), null);
    return { mouth: [0, -0.2, 0.085, 1.15], cheek: [0.36, -0.12, 0.08] };
  },

  robot(m) {
    const screen = [0x0b2830, 0x17464f];
    bust(m, [0x4f7f86, 0xa8d6d6], null, [0x2c5a60, 0x6fb0b4]);
    // A box with soft corners: samples crowd together where it bends.
    const us = [];
    for (let i = 0; i < 4; i++) for (const a of [-0.085, 0.085, 0.125]) us.push(i / 4 + a);
    us.push(0.915);
    m.add(HEAD, skin(us, [0, 0.21, 0.27, 0.34, 0.66, 0.73, 0.79, 1], (u, v, out) => {
      const t = v * Math.PI;
      const x = Math.sin(t) * Math.sin(u * TAU);
      const y = -Math.cos(t);
      const z = Math.sin(t) * Math.cos(u * TAU);
      const k = (x ** 6 + y ** 6 + z ** 6) ** (-1 / 6);
      out[0] = x * k * 0.53;
      out[1] = y * k * 0.43;
      out[2] = z * k * 0.45;
    }), 0x86bcc0, 0xf4fffb, GLOSS);
    // The face is a screen.
    m.add(HEAD, put(slab(0.86, 0.05, 0.62, 0.2, 0.025, 2), 0, 0, 0.42, Math.PI / 2), ...screen, { gloss: 1, ...front(0.4) });
    m.eyes(0.19, 0.05, 0.135, 0.17, [0, 0, -9.53, 10, 10, 10], [0x133b43, 0x133b43], 0.02);
    const bolt = [[0.17, 0, 0x0f8587], [0.17, 0.08, 0x35d6d0], [0.13, 0.12, 0x8df0ea], [0.09, 0.12, 0xe0a51c], [0.085, 0.22, 0xffd84a], [0, 0.24, 0xfff0a0]];
    for (const s of SIDES) {
      const part = s < 0 ? EAR_L : EAR_R;
      m.pivot(part, 0.53 * s, 0, 0);
      m.add(part, put(turned(bolt, 8), 0.5 * s, 0, 0, 0, 0, (-Math.PI / 2) * s), null, null, GLOSS);
    }
    m.pivot(TOP, 0, 0.42, -0.05);
    m.add(TOP, put(tube(0.09, 0.13, 0.07, 8), 0, 0.45, -0.05), 0x0f8587, 0x35d6d0, GLOSS);
    m.add(TOP, put(tube(0.024, 0.03, 0.32, 5, true), 0, 0.62, -0.05), 0x5f979c, 0xb9dede, GLOSS);
    m.add(TOP, egg(0, 0.83, -0.05, 0.12, 0.12, 0.12, 8, 5), 0xffb21c, 0xffe873, LAMP);
    m.off = [0, 0, 0];
    // Wound up and ready to go.
    m.pivot(TAIL, 0, 1.0, -0.7);
    m.add(TAIL, put(tube(0.055, 0.055, 0.3, 6, true), 0, 1.0, -0.8, Math.PI / 2), 0xc98d12, 0xffd75a, GLOSS);
    for (const s of SIDES) m.add(TAIL, put(new THREE.TorusGeometry(0.145, 0.05, 4, 8), 0.17 * s, 1.0, -0.95), 0xe0a51c, 0xffe27a, GLOSS);
    return { mouth: [0, -0.17, 0.12, 1.15], cheek: [0.33, -0.12, 0.05] };
  },
};

// The colour that goes with each car, the blush on each face, and the lit faces of machines.
const LOOKS = {
  duck: { trim: 0xfff6dc, blush: 0xff8f3a },
  bunny: { trim: 0xfff0f4, blush: 0xff7ea6 },
  fox: { trim: 0xfff0dc, blush: 0xff7ea6 },
  frog: { trim: 0xe9f99a, blush: 0xff9a80 },
  bear: { trim: 0xffcf6a, blush: 0xf0906a },
  penguin: { trim: 0xe2f0ff, blush: 0xffa3b8, face: 0xf6faff },
  cat: { trim: 0x8df0ff, blush: 0xff8fc4 },
  robot: { trim: 0xffe45c, blush: 0xff6fae, white: 0x10333b, pupil: 0x5ff6ff, lips: 0x5ff6ff, glow: 1 },
};

const models = [];

/**
 * Geometry, pivots and colours of a buddy, built once and kept: they are the same in every round. The spikes
 * come last, so that drawing only the first `plain` corners leaves them out, which is how the geometry starts.
 */
export function buddyModel(i) {
  if (!models[i]) {
    const b = BUDDIES[i];
    const m = new Model();
    const look = LOOKS[b.kind];
    chassis(m, b, look);
    const face = DRIVERS[b.kind](m);
    const plain = m.idx.length;
    spikes(m);
    models[i] = { geo: m.done(), plain, pivots: m.pivots, look: { ...look, ...face } };
    models[i].geo.setDrawRange(0, plain);
  }
  return models[i];
}

// ---------------------------------------------------------------- moving the parts

/** Turns and scales of every part, and the matrices they add up to. */
export class Rig {
  constructor(model) {
    this.pivots = model.pivots;
    this.m = new Float32Array(PARTS * 16);
    this.turn = new Float32Array(PARTS * 3); // radians: yaw (y) first, then pitch (x), then roll (z)
    this.size = new Float32Array(PARTS * 3).fill(1);
  }

  rot(part, x, y, z) {
    const o = part * 3;
    this.turn[o] = x;
    this.turn[o + 1] = y;
    this.turn[o + 2] = z;
  }

  scale(part, x, y = x, z = x) {
    const o = part * 3;
    this.size[o] = x;
    this.size[o + 1] = y;
    this.size[o + 2] = z;
  }

  solve() {
    const { m, turn, size, pivots } = this;
    for (let p = 0; p < PARTS; p++) {
      const o = p * 16;
      const k = p * 3;
      const a = Math.cos(turn[k]);
      const b = Math.sin(turn[k]);
      const c = Math.cos(turn[k + 1]);
      const d = Math.sin(turn[k + 1]);
      const e = Math.cos(turn[k + 2]);
      const f = Math.sin(turn[k + 2]);
      const sx = size[k];
      const sy = size[k + 1];
      const sz = size[k + 2];
      const l0 = (c * e + d * f * b) * sx;
      const l1 = a * f * sx;
      const l2 = (c * f * b - d * e) * sx;
      const l4 = (d * e * b - c * f) * sy;
      const l5 = a * e * sy;
      const l6 = (d * f + c * e * b) * sy;
      const l8 = a * d * sz;
      const l9 = -b * sz;
      const l10 = a * c * sz;
      const px = pivots[k];
      const py = pivots[k + 1];
      const pz = pivots[k + 2];
      const tx = px - l0 * px - l4 * py - l8 * pz;
      const ty = py - l1 * px - l5 * py - l9 * pz;
      const tz = pz - l2 * px - l6 * py - l10 * pz;
      m[o + 15] = 1;
      const q = PARENT[p] * 16;
      if (q < 0) {
        m[o] = l0;
        m[o + 1] = l1;
        m[o + 2] = l2;
        m[o + 4] = l4;
        m[o + 5] = l5;
        m[o + 6] = l6;
        m[o + 8] = l8;
        m[o + 9] = l9;
        m[o + 10] = l10;
        m[o + 12] = tx;
        m[o + 13] = ty;
        m[o + 14] = tz;
        continue;
      }
      for (let r = 0; r < 3; r++) {
        const u = m[q + r];
        const v = m[q + 4 + r];
        const w = m[q + 8 + r];
        m[o + r] = u * l0 + v * l1 + w * l2;
        m[o + 4 + r] = u * l4 + v * l5 + w * l6;
        m[o + 8 + r] = u * l8 + v * l9 + w * l10;
        m[o + 12 + r] = u * tx + v * ty + w * tz + m[q + 12 + r];
      }
    }
  }
}

// ---------------------------------------------------------------- paint

const VERTEX = `
uniform mat4 uBone[${PARTS}];
attribute vec3 aPart;
attribute vec3 aFace;
varying vec3 vPart;
varying vec3 vFace;
varying vec3 vSpot;`;

const FRAGMENT = `
uniform vec4 uEye;     // where the eyes look (x, y), how far they cross, and what is drawn (EYES)
uniform vec4 uLid;     // upper lid, lower lid (0 open, 1 shut), slant (up: cross, down: worried), pupil size
uniform vec4 uMouth;   // open, smile, teeth, wobble
uniform vec4 uMouthAt; // on the face: x, y, half width (0 for a beak, which needs no drawing), depth when open
uniform vec3 uCheekAt;
uniform vec4 uMaskAt;  // a face of another colour, as two ovals: x, y, half width, half height
uniform vec3 uMask;
uniform vec3 uBlush;
uniform vec3 uWhite;
uniform vec3 uPupil;
uniform vec3 uLips;
uniform float uFaceGlow;
uniform vec4 uCharge;  // how far charged, 1 when full, seconds, how hot the paint shimmers
uniform vec4 uFlash;   // a colour over everything, and how much of it
varying vec3 vPart;
varying vec3 vFace;
varying vec3 vSpot;

float over(float w, float d) { return smoothstep(-w, w, d); } // 1 where d > 0, with a soft edge

vec3 eyeAt(vec3 fur, vec2 at, float side, float w) {
  vec2 p = at / ${EYE_EDGE};
  float r = length(p);
  float q = p.x * side; // away from the nose
  vec3 lid = fur * .92;
  vec3 lash = mix(fur * .03 + uPupil * .7, uPupil, uFaceGlow);
  vec3 c = uWhite;
  if (uEye.w < .5) {
    vec2 to = vec2(uEye.x - side * uEye.z, uEye.y) * .4;
    c = mix(c, uPupil, over(w, uLid.w - length(p - to)));
    c = mix(c, vec3(1.), over(w, uLid.w * .34 - length(p - to - vec2(-.36, .4) * uLid.w)) * (1. - uFaceGlow));
    c = mix(c, vec3(1.), over(w, uLid.w * .15 - length(p - to - vec2(.34, -.38) * uLid.w)) * .7 * (1. - uFaceGlow));
    float up = 1.12 - uLid.x * 1.55 + uLid.z * q;
    float low = mix(-1.12 + uLid.y * 1.5 + .22 * uLid.y * (1. - p.x * p.x), -.38, smoothstep(.75, 1., uLid.x));
    c = mix(c, lid, max(over(w, p.y - up), over(w, low - p.y)));
    c = mix(c, lash, over(w, .08 - abs(p.y - up)) * smoothstep(0., .12, uLid.x + abs(uLid.z)));
  } else if (uEye.w < 1.5) {
    float s = sin(atan(p.y, p.x) * side + r * 11. - uCharge.z * 10.);
    c = mix(c, uPupil, over(.25 + w * 4., s - .1));
  } else if (uEye.w < 2.5) {
    c = mix(lid, lash, over(w, .19 - abs(length(p - vec2(0., -.6)) - .8)) * over(w, p.y + .28));
  } else {
    float d = abs(abs(p.y) - .62 * (q + .42)) * .85;
    c = mix(lid, lash, over(w, .17 - d) * over(w, q + .52) * over(w, .64 - q));
  }
  return mix(c, fur, over(w, r - 1.));
}

vec3 mouthAt(vec3 fur, vec2 p, float w, float deep, vec3 lips, float glow) {
  float x = p.x;
  float arch = 1. - x * x;
  float bend = uMouth.y * (x * x - .4) * .75 + sin(x * 10. + uCharge.z * 14.) * .1 * uMouth.w;
  float top = bend + .1 + uMouth.x * .12 * arch;
  float low = bend - .1 - uMouth.x * deep * sqrt(max(0., arch));
  float inside = over(w, top - p.y) * over(w, p.y - low) * over(w, 1. - abs(x));
  vec3 c = lips;
  if (uMouth.x > .12) {
    c = mix(c, vec3(.95, .32, .36), over(w, .5 - length(vec2(x, (p.y - low - .05) / max(.3, uMouth.x)))) * (1. - glow));
    // Teeth: two rows of blocks inside an outline.
    float gap = min(abs(fract(x * 2. + .5) - .5) * .5, abs(p.y - (top + low) * .5)) - .05;
    float rim = min(min(top - p.y, p.y - low), 1. - abs(x)) - .11;
    c = mix(c, mix(lips, mix(vec3(1., .97, .9), lips * .25, glow), over(w, min(gap, rim))), uMouth.z);
  }
  return mix(fur, c, inside);
}`;

const PAINT = `
#include <color_fragment>
vec2 soft = fwidth(vFace.xy);
float edge = clamp(max(soft.x, soft.y) * .8, .002, .5);
float lamp = smoothstep(1.2, 1.6, vPart.y) * smoothstep(.5, .8, vColor.g);
float gloss = min(vPart.y, 1.);
vec3 shine = vec3(0.);
if (vFace.z < -.5) {
  diffuseColor.rgb = mouthAt(diffuseColor.rgb, vFace.xy, edge, 1.1, vec3(.012, .01, .018), 0.);
} else if (vFace.z > 1.5) {
  vec3 fur = diffuseColor.rgb;
  diffuseColor.rgb = eyeAt(fur, vFace.xy, vFace.z > 2.5 ? 1. : -1., edge * 1.2);
  shine += max(diffuseColor.rgb - fur, 0.) * mix(.14, .85, uFaceGlow);
} else if (vFace.z > .5) {
  vec2 fold = vec2(abs(vFace.x), vFace.y); // both halves of a face are alike
  if (uMaskAt.z > 0.) diffuseColor.rgb = mix(diffuseColor.rgb, uMask, over(edge / uMaskAt.z, 1. - length((fold - uMaskAt.xy) / uMaskAt.zw)));
  vec3 fur = diffuseColor.rgb;
  float blush = 1. - smoothstep(.55, 1., length(fold - uCheekAt.xy) / max(uCheekAt.z, .001));
  diffuseColor.rgb = mix(fur, uBlush, blush * .75 * step(.001, uCheekAt.z));
  if (uMouthAt.z > 0.) diffuseColor.rgb = mouthAt(diffuseColor.rgb, (vFace.xy - uMouthAt.xy) / uMouthAt.z, edge / uMouthAt.z, uMouthAt.w, uLips, uFaceGlow);
  shine += max(diffuseColor.rgb - fur, 0.) * uFaceGlow * .8;
}
shine += diffuseColor.rgb * .07;
// Charging, the whitewall line goes dark and fills with light from the back to the front.
float line = step(.5, vPart.z);
diffuseColor.rgb *= 1. - .8 * line * min(1., uCharge.x * 12.);
float lit = line * over(.02, uCharge.x * 1.04 - (2. - vPart.z)) * step(.001, uCharge.x);
vec3 beam = mix(vec3(1., .78, .12), vec3(1., .97, .75), uCharge.y);
diffuseColor.rgb = mix(diffuseColor.rgb, beam, lit);
shine += beam * lit * (.55 + .45 * uCharge.y);
shine += diffuseColor.rgb * lamp * (.3 + uCharge.x * .5);
// Chilli in the tank: waves of heat run up the paint.
float heat = sin(vSpot.y * 9. - uCharge.z * 13. + sin(vSpot.x * 5. + uCharge.z * 4.) * 1.4 + sin(vSpot.z * 5.) * 1.2) * .5 + .5;
float hot = uCharge.w * (1. - line) * (1. - lamp) * step(.9, gloss) * step(vPart.x, .5);
vec3 ember = mix(vec3(1., .16, .02), vec3(1., .72, .08), heat);
diffuseColor.rgb = mix(diffuseColor.rgb, ember, hot * (.25 + .5 * heat));
shine += ember * hot * heat * .45;`;

const FINISH = `
{
  // A window's worth of sky in the enamel, and a rim of light round every silhouette.
  vec3 eye = normalize(vViewPosition);
  vec3 bounce = inverseTransformDirection(reflect(-eye, normal), viewMatrix);
  float edgeOn = pow(1. - saturate(dot(normal, eye)), 3.);
  float pane = smoothstep(.9, .925, dot(bounce, normalize(vec3(-.45, .8, .1)))) * .24 + smoothstep(.2, 1., bounce.y) * .05;
  outgoingLight += vec3(.95, .98, 1.) * gloss * (1. - lamp) * (pane + .25 * edgeOn * smoothstep(-.3, .6, bounce.y));
  outgoingLight += diffuseColor.rgb * edgeOn * .6 * smoothstep(-.2, .7, bounce.y);
  outgoingLight = mix(outgoingLight, uFlash.rgb, uFlash.a);
}
#include <opaque_fragment>`;

/** Paint for one buddy and its car. All of them share one shader; each has its own numbers. */
export function buddyMaterial(look, bones) {
  const color = (c) => ({ value: new THREE.Color(c) });
  const spot = (p) => ({ value: new THREE.Vector3(...(p || [0, 0, 0])) });
  const u = {
    uBone: { value: bones },
    uEye: { value: new THREE.Vector4(0, 0, 0, 0) },
    uLid: { value: new THREE.Vector4(0, 0, 0, 0.62) },
    uMouth: { value: new THREE.Vector4(0, 0.6, 0, 0) },
    uMouthAt: { value: new THREE.Vector4(...(look.mouth || [0, 0, 0, 0])) },
    uCheekAt: spot(look.cheek),
    uMaskAt: { value: new THREE.Vector4(...(look.mask || [0, 0, 0, 0])) },
    uMask: color(look.face ?? 0),
    uBlush: color(look.blush),
    uWhite: color(look.white ?? 0xffffff),
    uPupil: color(look.pupil ?? 0x17141f),
    uLips: color(look.lips ?? 0x4a1824),
    uFaceGlow: { value: look.glow || 0 },
    uCharge: { value: new THREE.Vector4(0, 0, 0, 0) },
    uFlash: { value: new THREE.Vector4(1, 1, 1, 0) },
  };
  const mat = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 60, specular: 0x5c5c5c });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>${VERTEX}`)
      .replace('#include <beginnormal_vertex>', 'mat4 bone = uBone[int(aPart.x + .5)];\nvec3 objectNormal = mat3(bone) * normal;')
      .replace('#include <begin_vertex>', 'vec3 transformed = (bone * vec4(position, 1.)).xyz;\nvPart = aPart;\nvFace = aFace;\nvSpot = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>${FRAGMENT}`)
      .replace('#include <color_fragment>', PAINT)
      .replace('#include <specularmap_fragment>', 'float specularStrength = gloss;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += shine;')
      .replace('#include <opaque_fragment>', FINISH);
  };
  mat.customProgramCacheKey = () => 'buddy';
  mat.userData.u = u;
  return mat;
}

// ---------------------------------------------------------------- portraits

const SHOWN = new Set([BODY, HEAD, EAR_L, EAR_R, ARM_L, ARM_R, JAW, TOP]); // what a portrait is made of
const FRAMED = new Set([HEAD, EAR_L, EAR_R, JAW, TOP]); // what has to fit in it; the shoulders run out below
const DETAIL = 256; // pixels of each picture that is kept
let heads = null;

/** Head and shoulders of buddy `i` on a transparent background, as a new canvas of `size` pixels. */
export function portrait(i, size) {
  heads ??= takePortraits();
  const out = blank(size);
  const g = out.getContext('2d');
  g.imageSmoothingQuality = 'high';
  let from = heads[i];
  if (!from) {
    g.fillStyle = hex(BUDDIES[i].body);
    g.arc(size / 2, size / 2, size * 0.46, 0, TAU);
    g.fill();
    return out;
  }
  // Going down by halves keeps small ones crisp.
  while (from.width >= size * 2) {
    const half = blank(from.width / 2);
    half.getContext('2d').drawImage(from, 0, 0, half.width, half.width);
    from = half;
  }
  g.drawImage(from, 0, 0, size, size);
  return out;
}

function blank(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return c;
}

/** Takes everybody's picture with one renderer and gives that back, as phones allow only a few. */
function takePortraits() {
  let gl = null;
  try {
    gl = new THREE.WebGLRenderer({ canvas: blank(DETAIL), antialias: true, alpha: true });
    const scene = new THREE.Scene();
    const sun = new THREE.DirectionalLight(0xfff4e2, 2.4);
    sun.position.set(-5, 9, 8);
    scene.add(sun, new THREE.HemisphereLight(0xffffff, 0x9a90a6, 2));
    const pictures = BUDDIES.map((b, i) => takePortrait(gl, scene, buddyModel(i)));
    if (gl.getContext().isContextLost()) throw new Error('The graphics card gave up on the way');
    return pictures;
  } catch (err) {
    console.error('No portraits', err);
    return [];
  } finally {
    gl?.dispose();
    gl?.forceContextLoss();
  }
}

function takePortrait(gl, scene, model) {
  const { position, aPart } = model.geo.attributes;
  const { index } = model.geo;
  const geo = new THREE.BufferGeometry();
  for (const name in model.geo.attributes) geo.setAttribute(name, model.geo.attributes[name]);
  const keep = [];
  for (let t = 0; t < index.count; t += 3) if (SHOWN.has(aPart.getX(index.getX(t)))) keep.push(index.getX(t), index.getX(t + 1), index.getX(t + 2));
  geo.setIndex(keep);

  const rig = new Rig(model);
  rig.rot(HEAD, 0, 0.12, 0.05);
  for (const part of [ARM_L, ARM_R]) rig.rot(part, 1.1, 0, 0);
  rig.solve();
  const mat = buddyMaterial(model.look, rig.m);
  mat.userData.u.uEye.value.set(0.3, 0.08, 0, EYES.OPEN);
  const mesh = new THREE.Mesh(geo, mat);
  scene.add(mesh);

  // A little from the side and from above, as close as the ears allow.
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 20);
  cam.position.set(4, 2.4, 8);
  cam.lookAt(0, 1.4, 0);
  cam.updateMatrixWorld();
  const bone = new THREE.Matrix4();
  const spots = [];
  for (let i = 0; i < position.count; i++) {
    if (!FRAMED.has(aPart.getX(i))) continue;
    const p = new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(bone.fromArray(rig.m, aPart.getX(i) * 16));
    spots.push(p.applyMatrix4(cam.matrixWorldInverse));
  }
  const { x, y, r } = circle(spots);
  const half = r * 1.07;
  Object.assign(cam, { left: x - half, right: x + half, top: y + half, bottom: y - half });
  cam.updateProjectionMatrix();
  gl.render(scene, cam);
  scene.remove(mesh);
  geo.dispose();
  return outlined(gl.domElement);
}

/** A circle round all `spots`, about the smallest there is: portraits are shown in round frames. */
function circle(spots) {
  let { x, y } = spots[0];
  let r = 0;
  for (let step = 0.5; step > 0.002; step *= 0.96) {
    // Move toward whichever is furthest away, less and less.
    let far = null;
    r = 0;
    for (const p of spots) {
      const d = Math.hypot(p.x - x, p.y - y);
      if (d > r) [r, far] = [d, p];
    }
    x += (far.x - x) * step;
    y += (far.y - y) * step;
  }
  for (const p of spots) r = Math.max(r, Math.hypot(p.x - x, p.y - y));
  return { x, y, r };
}

/** The picture with an ink line round it, so that a yellow duck shows on a yellow button. */
function outlined(picture) {
  const ink = blank(DETAIL);
  const g = ink.getContext('2d');
  g.drawImage(picture, 0, 0);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = hex(INK);
  g.fillRect(0, 0, DETAIL, DETAIL);
  const out = blank(DETAIL);
  const o = out.getContext('2d');
  for (let k = 0; k < 16; k++) o.drawImage(ink, Math.cos((k / 16) * TAU) * DETAIL * 0.018, Math.sin((k / 16) * TAU) * DETAIL * 0.018);
  o.drawImage(picture, 0, 0);
  return out;
}
