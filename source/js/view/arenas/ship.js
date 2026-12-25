// The cargo ship: a steel deck on a stubby red hull, ploughing toward +z through a turquoise
// sea. Whatever is bolted to the ship hangs in `root` and leans with the deck; the sea, the water
// in the hold and everything passing by hang in `far` and stay level.
//
// The ship is modelled for a floor that reaches 7.84 to its sides and 11.2 to its ends, and then
// scaled like the real one (A.k).

import { THREE, paint, put, merge, box, ball, tube, ring, slab, mats, canvasTexture, lerp, clamp, ease } from '../kit.js';
import { rand, TAU } from '../../sim/arenas.js';

const SEA = -8; // height of the water, around the ship and in its hold
const SPEED = 4.4; // units a second the water slides past
const GONE = SEA - 6; // deep enough to be out of sight
const SUN = [-6, 14, 5];

const CREAM = 0xe6d8bb;
const SHADE = 0xb09c7e; // cream, low down
const RED = 0xaa382e;
const MAROON = 0x6b1f1d;
const NAVY = 0x33456e;
const INK = 0x1d2238;
const FOAM = 0xf4fffc;

// ---------------------------------------------------------------- helpers

const UP = [0, 1, 0];
const tone = new THREE.Color();
const dim = (color, k) => new THREE.Color(color).multiplyScalar(k);
/** A painted piece, darker (`low`) at the bottom, moved to its place. */
const solid = (geo, low, high, ...at) => put(paint(geo, low, high), ...at);

/** Loose faces, for shapes the kit has no word for. */
class Shape {
  constructor() {
    this.position = [];
    this.normal = [];
    this.color = [];
    this.uv = [];
  }

  /**
   * A flat, convex face. `colors` is one colour or one for each corner. `out` says which way it
   * looks: one direction, or one for each corner to make it look round. `uv` places a picture.
   */
  face(corners, colors, out, uv) {
    const [a, b, c] = corners;
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(...n) || 1;
    const round = Array.isArray(out[0]);
    const way = round ? out[0] : out;
    const flip = n[0] * way[0] + n[1] * way[1] + n[2] * way[2] < 0 ? -1 : 1;
    const flat = n.map((x) => (x / l) * flip);
    for (let i = 2; i < corners.length; i++) {
      for (const k of flip > 0 ? [0, i - 1, i] : [0, i, i - 1]) {
        this.position.push(...corners[k]);
        this.normal.push(...(round ? out[k] : flat));
        tone.set(Array.isArray(colors) ? colors[k] : colors).toArray(this.color, this.color.length);
        this.uv.push(...(uv ? uv[k] : BLANK));
      }
    }
    return this;
  }

  done() {
    const g = new THREE.BufferGeometry();
    for (const k of ['position', 'normal', 'color']) g.setAttribute(k, new THREE.Float32BufferAttribute(this[k], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.userData.signed = true;
    return g;
  }
}

/**
 * Joins the pieces of the ship or of a container. Unlike merge() it keeps the pictures on those
 * made with Shape, and it leaves out faces that look straight down: the camera is always above.
 */
function join(pieces) {
  const out = { position: [], normal: [], color: [], uv: [] };
  for (const g of pieces) {
    const { position, normal, color, uv } = g.attributes;
    const at = g.index?.array;
    const n = at ? at.length : position.count;
    const id = (i) => (at ? at[i] : i);
    for (let i = 0; i < n; i += 3) {
      if (Math.max(normal.getY(id(i)), normal.getY(id(i + 1)), normal.getY(id(i + 2))) < -0.95) continue;
      for (let j = i; j < i + 3; j++) {
        const v = id(j);
        out.position.push(position.getX(v), position.getY(v), position.getZ(v));
        out.normal.push(normal.getX(v), normal.getY(v), normal.getZ(v));
        out.color.push(color.getX(v), color.getY(v), color.getZ(v));
        if (g.userData.signed) out.uv.push(uv.getX(v), uv.getY(v));
        else out.uv.push(...BLANK);
      }
    }
    g.dispose();
  }
  const geo = new THREE.BufferGeometry();
  for (const k in out) geo.setAttribute(k, new THREE.Float32BufferAttribute(out[k], k === 'uv' ? 2 : 3));
  return geo;
}

/** A round bar from a to b. */
function bar(a, b, r, color, sides = 6) {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const g = tube(r, r, d.length(), sides, true);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  return paint(g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), color);
}

// ---------------------------------------------------------------- the floor

function paintDeck(ctx, A) {
  const { ax, az, s } = A;
  const r = rand(23);
  const spot = () => [(r() - 0.5) * 2 * ax, (r() - 0.5) * 2 * az];
  ctx.fillStyle = '#9fafa5';
  ctx.fillRect(-ax * 1.1, -az * 1.1, ax * 2.2, az * 2.2);
  // No two plates left the mill in quite the same shade.
  for (const t of A.tiles) {
    const k = r() - 0.5;
    ctx.fillStyle = k > 0 ? `rgba(255,255,238,${k * 0.22})` : `rgba(38,66,66,${-k * 0.22})`;
    ctx.fillRect(t.x0, t.z0, s, s);
  }
  // Where water has stood and dried.
  for (let i = 0; i < 16; i++) {
    const [x, z] = spot();
    blot(ctx, x, z, 1 + r() * 2.4, i % 2 ? '255,255,244' : '40,70,70', 0.1);
  }

  // The walkway: a faded yellow line all round, and one down each side.
  ctx.strokeStyle = 'rgba(226,196,104,.62)';
  ctx.lineWidth = s * 0.085;
  round(ctx, -ax + s * 0.36, -az + s * 0.36, ax * 2 - s * 0.72, az * 2 - s * 0.72, s * 0.5);
  ctx.stroke();
  ctx.setLineDash([s * 0.42, s * 0.24]);
  ctx.lineWidth = s * 0.07;
  round(ctx, -s * 1.96, -s * 4.3, s * 3.92, s * 8.6, s * 0.4);
  ctx.stroke();
  ctx.setLineDash([]);

  for (const z of [-3, 3]) hatch(ctx, s, z * s);
  rose(ctx, s * 1.42);

  // Rubber and scratches.
  ctx.lineCap = 'round';
  for (let i = 0; i < 15; i++) {
    const [x, z] = spot();
    const a = r() * TAU;
    const R = 1.5 + r() * 4;
    ctx.strokeStyle = `rgba(30,38,44,${0.05 + r() * 0.06})`;
    ctx.lineWidth = 0.17;
    for (const off of [0, 0.62]) {
      ctx.beginPath();
      ctx.arc(x, z, R + off, a, a + 0.5 + r() * 0.8);
      ctx.stroke();
    }
  }
  ctx.lineWidth = 0.035;
  for (let i = 0; i < 46; i++) {
    const [x, z] = spot();
    const a = r() * TAU;
    const l = 0.2 + r() * 0.7;
    ctx.strokeStyle = i % 3 ? 'rgba(255,255,250,.3)' : 'rgba(40,58,60,.25)';
    ctx.beginPath();
    ctx.moveTo(x, z);
    ctx.lineTo(x + Math.cos(a) * l, z + Math.sin(a) * l);
    ctx.stroke();
  }
  // A little rust, always creeping out of a corner between plates.
  for (let i = 0; i < 20; i++) {
    const t = A.tiles[Math.floor(r() * A.tiles.length)];
    const x = t.x0 + (r() < 0.5 ? 0.12 : s - 0.12);
    const z = t.z0 + (r() < 0.5 ? 0.12 : s - 0.12);
    blot(ctx, x, z, 0.22 + r() * 0.34, '122,84,58', 0.42);
    blot(ctx, x + (r() - 0.5) * 0.2, z + 0.25, 0.16, '122,84,58', 0.3);
  }

  // Plates: a pale worn edge, then rivets.
  ctx.strokeStyle = 'rgba(246,248,232,.34)';
  ctx.lineWidth = 0.05;
  for (const t of A.tiles) ctx.strokeRect(t.x0 + 0.085, t.z0 + 0.085, s - 0.17, s - 0.17);
  for (const [dx, dz, size, color] of [[0.022, 0.03, 0.062, 'rgba(38,56,58,.42)'], [-0.008, -0.012, 0.05, 'rgba(226,234,220,.75)']]) {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (const t of A.tiles) {
      for (let i = 0; i < 5; i++) {
        const u = s * (0.1 + 0.2 * i);
        for (const [x, z] of [[u, 0.22], [s - 0.22, u], [s - u, s - 0.22], [0.22, s - u]]) {
          ctx.moveTo(t.x0 + x + dx + size, t.z0 + z + dz);
          ctx.arc(t.x0 + x + dx, t.z0 + z + dz, size, 0, TAU);
        }
      }
    }
    ctx.fill();
  }

  // Beside the floor, where the canvas is not used: the side of a tile.
  const [x, z, w, h] = sideAt(A);
  const steel = ctx.createLinearGradient(0, z, 0, z + h);
  // Its rim is as dark as the seams, where it would glint through the hairline between two plates.
  steel.addColorStop(0.04, '#3f4c4b');
  steel.addColorStop(0.04, '#ffedc4');
  steel.addColorStop(LIP, '#f2d49a');
  steel.addColorStop(LIP, '#6f211c');
  steel.addColorStop(LIP + 0.1, '#a83a2d');
  steel.addColorStop(1, '#5c1c1b');
  ctx.fillStyle = steel;
  ctx.fillRect(x - 0.4, z - 0.4, w + 0.8, h + 0.8);
  ctx.fillStyle = 'rgba(48,10,14,.4)';
  for (const u of [0, 0.5, 1]) ctx.fillRect(x + w * u - 0.05, z + h * LIP, 0.1, h);
}

const LIP = 0.24; // share of a tile's side that is painted cream

/** Where on the canvas of the floor the side of a tile is painted: x, z, width, height. */
const sideAt = (A) => [A.ax + A.s * 0.5, -A.az * 0.9, A.s * 0.85, 1.43];

/** Puts that picture on the sides of all tiles: a cream lip over red steel. */
function dressSides(deck, A) {
  const { position, normal, uv, color } = deck.mesh.geometry.attributes;
  const size = Math.max(A.ax, A.az) * 2.06; // width of the canvas in units, see deck.js
  const [x, z, w, h] = sideAt(A);
  for (let i = 0; i < position.count; i++) {
    if (Math.abs(normal.getY(i)) > 0.01) continue;
    const along = Math.abs(normal.getX(i)) > 0.5 ? position.getZ(i) + A.az : position.getX(i) + A.ax;
    const u = Math.round(along / A.s) % 2; // the other way round on every second tile
    uv.setXY(i, (x + w * u) / size + 0.5, 0.5 - (z + (position.getY(i) < -0.5 ? h : 0)) / size);
    color.setXYZ(i, 1, 1, 1);
  }
}

function blot(ctx, x, y, R, rgb, a) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, R);
  g.addColorStop(0, `rgba(${rgb},${a})`);
  g.addColorStop(0.55, `rgba(${rgb},${a * 0.6})`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(x - R, y - R, R * 2, R * 2);
}

function round(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** The lid of a hold, three plates wide and two long, with its middle at (0, z). */
function hatch(ctx, s, z) {
  const w = s * 2.62;
  const h = s * 1.66;
  round(ctx, -w / 2, z - h / 2, w, h, s * 0.2);
  ctx.fillStyle = 'rgba(48,78,78,.13)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(40,62,64,.42)';
  ctx.lineWidth = 0.13;
  ctx.stroke();
  round(ctx, -w / 2 + 0.17, z - h / 2 + 0.17, w - 0.34, h - 0.34, s * 0.13);
  ctx.strokeStyle = 'rgba(250,250,236,.4)';
  ctx.lineWidth = 0.06;
  ctx.stroke();
  // Lifting eyes, and yellow brackets round the corners.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const x = sx * (w / 2 - s * 0.3);
      const y = z + sz * (h / 2 - s * 0.3);
      ctx.fillStyle = 'rgba(36,56,58,.4)';
      ctx.beginPath();
      ctx.arc(x, y, s * 0.085, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(226,196,104,.6)';
      ctx.lineWidth = s * 0.07;
      ctx.beginPath();
      ctx.moveTo(sx * (w / 2 + s * 0.11), z + sz * (h / 2 - s * 0.36));
      ctx.lineTo(sx * (w / 2 + s * 0.11), z + sz * (h / 2 + s * 0.11));
      ctx.lineTo(sx * (w / 2 - s * 0.36), z + sz * (h / 2 + s * 0.11));
      ctx.stroke();
    }
  }
}

/** The compass rose in the middle. It fits on the plates that stay to the end. */
function rose(ctx, R) {
  const chalk = 'rgba(247,243,224,.74)';
  const slate = 'rgba(52,84,88,.62)';
  ctx.fillStyle = 'rgba(48,78,80,.14)';
  disc(ctx, R);
  ctx.strokeStyle = chalk;
  ctx.lineWidth = R * 0.05;
  ctx.beginPath();
  ctx.arc(0, 0, R * 0.965, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = slate;
  ctx.lineWidth = R * 0.022;
  ctx.beginPath();
  ctx.arc(0, 0, R * 0.74, 0, TAU);
  ctx.stroke();
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * TAU;
    const from = i % 4 ? 0.85 : 0.79;
    ctx.lineWidth = R * (i % 4 ? 0.016 : 0.03);
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * R * from, Math.sin(a) * R * from);
    ctx.lineTo(Math.cos(a) * R * 0.925, Math.sin(a) * R * 0.925);
    ctx.stroke();
  }
  for (const [reach, waist, turn] of [[0.64, 0.17, 0.5], [0.9, 0.2, 0]]) {
    for (let i = 0; i < 4; i++) {
      const a = ((i + turn) / 4) * TAU;
      for (const side of [-1, 1]) {
        ctx.fillStyle = side < 0 ? chalk : slate;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * R * reach, Math.sin(a) * R * reach);
        ctx.lineTo(Math.cos(a + (side * TAU) / 8) * R * waist, Math.sin(a + (side * TAU) / 8) * R * waist);
        ctx.fill();
      }
    }
  }
  ctx.fillStyle = '#8b9e96';
  disc(ctx, R * 0.105);
  ctx.fillStyle = chalk;
  disc(ctx, R * 0.065);
}

function disc(ctx, r) {
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.fill();
}

// ---------------------------------------------------------------- painted signs

const SHEET = 1024;
const BLANK = [0.985, 0.015]; // a white corner of the sheet, for everything without a picture

// The three containers: the colour of the walls, of their foot and of all that is painted on them,
// the name along the walls and the picture on the roof.
const BRANDS = [
  { body: 0xe9e3d2, low: 0x9c9788, trim: 0x33456e, name: 'ODD SOCKS', icon: sock },
  { body: 0x6a3a5c, low: 0x351b32, trim: 0xe6d8bb, name: 'MR STACHE', icon: stache },
  { body: 0xd2b27c, low: 0x82683f, trim: 0x2c3c62, name: 'NOT FISH', icon: fish },
];

/** Corners of a slot on the sheet, for a face whose corners are at (u, v) with v pointing up. */
const slot = (x, y, w, h) => (u, v) => [(x + u * w) / SHEET, 1 - (y + (1 - v) * h) / SHEET];

function paintSheet(size) {
  return canvasTexture(size, size, (ctx) => {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, size, size);
    ctx.scale(size / SHEET, size / SHEET);
    BRANDS.forEach((b, i) => {
      const css = (c) => '#' + new THREE.Color(c).getHexString();
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, i * 256, 768, 256);
      ctx.clip();
      ctx.translate(0, i * 256);
      ctx.fillStyle = css(b.body);
      ctx.fillRect(0, 0, 768, 256);
      ctx.fillStyle = css(b.trim);
      ctx.fillRect(0, 212, 512, 18);
      ctx.save();
      ctx.translate(640, 128);
      ctx.scale(1.02, 1.02);
      b.icon(ctx, css(b.body), css(b.trim));
      ctx.restore();
      // In play the walls are seen from high above, so the letters are drawn tall.
      ctx.fillStyle = css(b.trim);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '100px Chango, Rubik, system-ui, sans-serif';
      ctx.translate(256, 118);
      ctx.scale(452 / ctx.measureText(b.name).width, 1.5);
      ctx.fillText(b.name, 0, 4);
      ctx.restore();
    });
    // The ship's name, on white: the band behind it gives the colour.
    ctx.fillStyle = '#6b1f1d';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '84px Chango, Rubik, system-ui, sans-serif';
    ctx.fillText('S.S. WOBBLE', 256, 838, 480);
  }, { anisotropy: 4 });
}

// Icons are drawn round (0, 0), about 100 to each side.

function sock(ctx, paper, ink) {
  const path = () => {
    ctx.beginPath();
    ctx.moveTo(-44, -98);
    ctx.lineTo(34, -98);
    ctx.lineTo(32, 8);
    ctx.quadraticCurveTo(34, 26, 52, 32);
    ctx.lineTo(78, 42);
    ctx.quadraticCurveTo(104, 56, 94, 82);
    ctx.quadraticCurveTo(84, 102, 54, 96);
    ctx.lineTo(-24, 74);
    ctx.quadraticCurveTo(-50, 64, -48, 34);
    ctx.closePath();
  };
  path();
  ctx.fillStyle = '#c8506a';
  ctx.fill();
  ctx.save();
  path();
  ctx.clip();
  ctx.fillStyle = ink;
  ctx.fillRect(-100, -100, 200, 24);
  ctx.fillRect(-100, -52, 200, 22);
  ctx.fillRect(-100, -8, 134, 22);
  ctx.beginPath();
  ctx.arc(92, 78, 36, 0, TAU);
  ctx.arc(-44, 66, 32, 0, TAU);
  ctx.fill();
  ctx.restore();
  path();
  ctx.lineWidth = 9;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = ink;
  ctx.stroke();
}

function stache(ctx, paper, ink) {
  ctx.fillStyle = ink;
  for (const s of [-1, 1]) {
    ctx.save();
    ctx.scale(s, 1);
    ctx.beginPath();
    ctx.moveTo(0, -20);
    ctx.bezierCurveTo(16, -52, 58, -50, 70, -14);
    ctx.bezierCurveTo(76, 6, 92, 4, 92, -18);
    ctx.bezierCurveTo(118, 30, 70, 58, 34, 40);
    ctx.bezierCurveTo(16, 30, 4, 18, 0, 12);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

function fish(ctx, paper, ink) {
  ctx.fillStyle = ink;
  ctx.beginPath();
  ctx.moveTo(46, 0);
  ctx.quadraticCurveTo(-10, -72, -92, 0);
  ctx.quadraticCurveTo(-10, 72, 46, 0);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(30, 0);
  ctx.quadraticCurveTo(64, -14, 94, -50);
  ctx.quadraticCurveTo(76, 0, 94, 50);
  ctx.quadraticCurveTo(64, 14, 30, 0);
  ctx.fill();
  ctx.fillStyle = paper;
  ctx.beginPath();
  ctx.arc(-54, -10, 9, 0, TAU);
  ctx.fill();
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.strokeStyle = paper;
  for (const x of [-22, 2]) {
    ctx.beginPath();
    ctx.arc(x - 22, 0, 26, -0.75, 0.75);
    ctx.stroke();
  }
}

// ---------------------------------------------------------------- the hull

const W = 5.75; // half the hull's width: right under the joint between two rows of plates, so falling ones miss it
const RAIL = -2.2; // height of the hull's edge at both ends,
const DECK = -3.3; // and of the decks behind it
const FORE = 2.2; // where those decks begin, counted from the ends of the floor
const AFT = 2.4;
const CURVE = 6.6; // length of the curved part of the bow

// The hull's outline at a few heights: half width, and how far it reaches beyond the floor in front and behind.
const HULL = [
  [RAIL, W, 7.5, 9.4],
  [-3.1, W - 0.03, 7.35, 9.35],
  [-7, W - 0.35, 6.5, 8.9],
  [-7.45, W - 0.38, 6.4, 8.85],
  [-15, W - 1.2, 4.6, 7.4],
];

function hullAt(y, Z) {
  let i = 1;
  while (i < HULL.length - 1 && HULL[i][0] > y) i++;
  const k = (y - HULL[i - 1][0]) / (HULL[i][0] - HULL[i - 1][0]);
  const [w, f, b] = [1, 2, 3].map((j) => lerp(HULL[i - 1][j], HULL[i][j], k));
  return { w, tip: Z + f, end: -Z - b };
}

const bowX = (h, z) => h.w * (1 - clamp((z - h.tip + CURVE) / CURVE, 0, 1) ** 2.3);
const bowZ = (h, x) => h.tip - CURVE * (1 - Math.max(0, 1 - Math.abs(x) / h.w) ** (1 / 2.3));
const sternZ = (h, x) => h.end + 3.4 * (1 - Math.max(0, 1 - (Math.abs(x) / h.w) ** 4) ** 0.25);

/** `n` evenly spaced points round the hull, from the tip of the bow past +x to the stern and back, each with its outward direction. */
function outline(h, n) {
  const half = [];
  for (let i = 60; i >= 0; i--) half.push([bowX(h, h.tip - CURVE * (1 - i / 60)), h.tip - CURVE * (1 - i / 60)]);
  for (let i = 0; i <= 30; i++) {
    const a = (i / 60) * Math.PI;
    half.push([h.w * Math.cos(a) ** 0.5, h.end + 3.4 * (1 - Math.sin(a) ** 0.5)]);
  }
  const all = [...half, ...half.slice(0, -1).reverse().map(([x, z]) => [-x, z])];
  const at = [0];
  for (let i = 1; i < all.length; i++) at.push(at[i - 1] + Math.hypot(all[i][0] - all[i - 1][0], all[i][1] - all[i - 1][1]));
  const pts = [];
  for (let k = 0, i = 1; k < n; k++) {
    const d = (k / n) * at[at.length - 1];
    while (at[i] < d) i++;
    const f = (d - at[i - 1]) / (at[i] - at[i - 1]);
    pts.push({ x: lerp(all[i - 1][0], all[i][0], f), z: lerp(all[i - 1][1], all[i][1], f) });
  }
  return facing(pts, (k) => (k + n) % n);
}

/** Gives every point of a line the direction it looks in. `wrap` maps the numbers of its neighbours onto the line. */
function facing(pts, wrap) {
  pts.forEach((p, k) => {
    const a = pts[wrap(k - 1)];
    const b = pts[wrap(k + 1)];
    const l = Math.hypot(b.x - a.x, b.z - a.z);
    p.nx = (a.z - b.z) / l;
    p.nz = (b.x - a.x) / l;
  });
  return pts;
}

const BAND = [0xf6ecd8, 0xd2c2a4]; // the cream band along the hull's edge, top and bottom

/** The outside of the hull, in bands of colour. */
function plating(Z) {
  const s = new Shape();
  const n = 56;
  [BAND, [RED, 0x84261f], [0xf0e4cc, 0xd8c8a8], [0x5a1c1e, 0x3a1218]].forEach(([high, low], j) => {
    const [y0, y1] = [HULL[j][0], HULL[j + 1][0]];
    const a = outline(hullAt(y0, Z), n);
    const b = outline(hullAt(y1, Z), n);
    for (let i = 0; i < n; i++) {
      const k = (i + 1) % n;
      const q = [a[i], a[k], b[k], b[i]];
      s.face(q.map((p, c) => [p.x, c < 2 ? y0 : y1, p.z]), [high, high, low, low], q.map((p) => [p.nx, 0.12, p.nz]));
    }
  });
  return s.done();
}

/** Portholes along both sides, as on the bridge house. */
function portholes(Z) {
  const p = [];
  const y = -4.5;
  for (const side of [-1, 1]) for (let i = 0; i < 7; i++) {
    [[0.62, 0xdcb873, 14], [0.44, 0x24335a, 12], [0.14, 0x9fd6ea, 6]].forEach(([r, color, n], k) => {
      const up = k === 2 ? 0.16 : 0;
      const x = hullAt(y + up, Z).w + 0.04 + k * 0.03;
      p.push(put(solid(new THREE.CircleGeometry(r, n), color, color), side * x, y + up, (i - 3) * 3.2, 0, side * Math.PI / 2));
    });
  }
  return p;
}

/** Planked decks at both ends, inside a low wall with a red cap. The bow gets a railing on top. */
function ends(Z) {
  const s = new Shape();
  const pieces = [];
  const h = hullAt(RAIL, Z);
  const inner = { w: h.w - 0.2, tip: h.tip - 0.3, end: h.end + 0.2 }; // the planks end under the wall
  const planks = 13;
  for (const [from, edge, n] of [[Z + FORE, bowZ, 20], [-Z - AFT, sternZ, 14]]) {
    const far = edge === bowZ ? (x) => Math.max(from, bowZ(inner, x)) : (x) => Math.min(from, sternZ(inner, x));
    for (let i = 0; i < planks; i++) {
      const x0 = lerp(-inner.w, inner.w, i / planks);
      const x1 = lerp(-inner.w, inner.w, (i + 1) / planks);
      const m = x1 - 0.06;
      const c = [0xc29a6c, 0xb58c5f, 0xcaa477, 0xbb9365][(i * 7) % 4];
      const tip = [1, 0.9, 0.5, 0.1, 0].map((k) => lerp(x0, m, k)).map((x) => [x, DECK, far(x)]);
      s.face([[x0, DECK, from], [m, DECK, from], ...tip], [dim(c, 0.75), dim(c, 0.75), ...tip.map(() => c)], UP);
      s.face([[m, DECK, from], [x1, DECK, from], [x1, DECK, far(x1)], [m, DECK, far(m)]], 0x77522f, UP);
    }
    const bow = edge === bowZ;
    const line = [];
    for (let i = 0; i <= n; i++) {
      const u = 1 - (2 * i) / n;
      if (bow) {
        // Closer together near the tip, where it turns sharpest.
        const z = lerp(h.tip, from, Math.abs(u) ** 1.25);
        line.push({ x: -Math.sign(u) * bowX(h, z), z });
      } else {
        const x = h.w * Math.sign(u) * Math.sin((Math.abs(u) * Math.PI) / 2) ** 0.7;
        line.push({ x, z: i === 0 || i === n ? from : sternZ(h, x) });
      }
    }
    facing(line, (k) => clamp(k, 0, n));
    const at = (p, d, y) => [p.x - p.nx * d, y, p.z - p.nz * d];
    for (let i = 1; i <= n; i++) {
      const [p, q] = [line[i - 1], line[i]];
      const strip = (d0, y0, d1, y1, c0, c1, out, up) => {
        const ways = [p, q, q, p].map((o) => [o.nx * out, up, o.nz * out]);
        s.face([at(p, d0, y0), at(q, d0, y0), at(q, d1, y1), at(p, d1, y1)], [c0, c0, c1, c1], ways);
      };
      strip(-0.1, RAIL - 0.16, -0.02, RAIL + 0.06, MAROON, RED, 0.8, 0.6);
      strip(-0.02, RAIL + 0.06, 0.4, RAIL + 0.06, RED, RED, 0, 1);
      strip(0.4, RAIL + 0.06, 0.44, DECK, 0xdccbaa, 0x8f7b62, -1, 0.1);
      if (!bow) continue;
      const mid = (o) => at(o, 0.2, RAIL + 0.86);
      pieces.push(bar(mid(p), mid(q), 0.09, 0xfaf2e0, 4));
      if (i % 2) pieces.push(bar(at(p, 0.2, RAIL), mid(p), 0.07, 0xe6dac0, 4));
    }
  }
  pieces.push(s.done());
  return pieces;
}

const HOLD = -1.62; // the upper end of the walls of the hold, close under the plates

/**
 * Half the width of the hold at height `y`, with the water in it at height `low`. The walls slope
 * in, or the sea would show inside when the ship rolls.
 */
const holdAt = (y, low) => lerp(W - 0.3, W - 1.95, (HOLD - y) / (HOLD - low));
/** How far an end wall of the hold has come in at height `y`, below the deck it hangs from. */
const slope = (y) => (DECK - y) * 0.36;

/**
 * The dark hold under the floor, seen where plates have gone: ribbed walls, lamps and cargo. `low` is
 * the height of the water in it. That stays level while the ship leans, so everything goes on below it.
 */
function hold(Z, low) {
  const s = new Shape();
  const pieces = [];
  const r = rand(77);
  const z0 = -Z - AFT;
  const z1 = Z + FORE;
  const foot = low - 3;
  const sunk = 2.2; // how far cargo goes on below the water
  // Heights down the wall, with its colour there and the colour where a lamp shines on it.
  const levels = [[HOLD, 0x6b3f45, 0xc08650], [-4.2, 0x3b2637, 0x8f5f3a], [low, 0x161324, 0x161324], [foot, 0x161324, 0x161324]];
  const bays = 10;
  for (const side of [-1, 1]) {
    const inward = [-side, 0.25, 0];
    for (let i = 0; i < bays; i++) {
      const lit = i % 2 === 1;
      const a = lerp(z0, z1, i / bays);
      const b = lerp(z0, z1, (i + 1) / bays);
      const m = (a + b) / 2;
      for (let j = 1; j < levels.length; j++) {
        const [[y0, c0, g0], [y1, c1, g1]] = [levels[j - 1], levels[j]];
        const [x0, x1] = [side * holdAt(y0, low), side * holdAt(y1, low)];
        for (const z of [a, b]) s.face([[x0, y0, z], [x0, y0, m], [x1, y1, m], [x1, y1, z]], lit ? [c0, g0, g1, c1] : [c0, c0, c1, c1], inward);
      }
      if (lit) pieces.push(solid(new THREE.OctahedronGeometry(0.24), 0xffe2a0, 0xffe2a0, side * (W - 0.7), -2.7, m));
      if (i === 0) continue;
      // Ribs stand proud of the wall.
      const rib = (dz, proud, y) => [side * (holdAt(y, low) - proud), y, a + dz];
      const [e, d] = [0.16, 0.34]; // half their width, and how far
      s.face([rib(-e, d, HOLD), rib(e, d, HOLD), rib(e, d, foot), rib(-e, d, foot)], [0x7d4a4a, 0x7d4a4a, 0x120f1c, 0x120f1c], inward);
      for (const dz of [-e, e]) {
        s.face([rib(dz, d, HOLD), rib(dz, 0, HOLD), rib(dz, 0, foot), rib(dz, d, foot)], [0x5a363c, 0x5a363c, 0x0e0c17, 0x0e0c17], [0, 0, dz]);
      }
    }
    // The hull's top edge, close under the plates.
    pieces.push(solid(box(0.34, 0.9, z1 - z0), 0x6a2522, 0x99372c, side * (W - 0.15), -2.05, (z0 + z1) / 2));
  }
  // The ends reach up to the decks, with a beam along the edge. They slope in as well, as the bow narrows.
  for (const [z, way] of [[z0, 1], [z1, -1]]) {
    for (let j = 1; j < levels.length; j++) {
      const [[top, c0], [y1, c1]] = [levels[j - 1], levels[j]];
      const y0 = Math.min(top, DECK);
      const [x0, x1] = [holdAt(top, low), holdAt(y1, low)];
      const [near, far] = [z + way * slope(y0), z + way * slope(y1)];
      s.face([[-x0, y0, near], [x0, y0, near], [x1, y1, far], [-x1, y1, far]], [c0, c0, c1, c1], [0, 0.3, way]);
    }
    pieces.push(solid(box(W * 2 - 1, 0.34, 0.34), SHADE, CREAM, 0, DECK - 0.09, z - way * 0.17));
  }
  // A ladder up to the bridge.
  const rung = (x, y, w, h, c) => s.face([[-w, -h], [w, -h], [w, h], [-w, h]].map(([dx, dy]) => [x + dx, y + dy, z0 + 0.2 + slope(y + dy)]), c, [0, 0.3, 1]);
  const rail = (DECK - low + sunk) / 2;
  for (const x of [-0.45, 0.45]) rung(x, DECK + 0.4 - rail, 0.08, rail, 0x84664f);
  for (let y = DECK - 0.3, k = 1; y > low - sunk; y -= 0.62, k *= 0.86) rung(0, y, 0.45, 0.07, dim(0xb08c6c, k));

  // What stays afloat longest stands on a stack of containers.
  const h = (HOLD - low) / 3;
  for (let i = 0; i < 3; i++) {
    const c = [0x54405e, 0x3c4a66, 0x5e4a3a][i];
    const more = i ? 0 : sunk;
    pieces.push(solid(box(2.1, h - 0.1 + more, 4.2), dim(c, i * 0.2 + 0.1), dim(c, 0.6 + i * 0.2), 0, low + h * (i + 0.5) - more / 2, 0));
  }
  // Cargo, stowed by somebody in a hurry.
  const lay = (geo, c, x, y, z, turn = 0) => pieces.push(solid(geo.rotateX(-Math.PI / 2), c, c, x, y, z, 0, turn));
  const tints = [0x80573a, 0x46597a, 0x6f3f58, 0x546b5f, 0x8d6f42];
  for (let i = 0; i < 27; i++) {
    const x = ((i % 3) - 1) * 2.6 + (r() - 0.5) * 0.3;
    const z = lerp(z0 + 3, z1 - 3, Math.floor(i / 3) / 8) + (r() - 0.5) * 0.5;
    if (Math.abs(x) < 2 && Math.abs(z) < 3.6) continue;
    const c = tints[Math.floor(r() * tints.length)];
    if (r() < 0.3) {
      for (const [dx, dz] of [[-0.6, -0.55], [0.62, -0.3], [-0.1, 0.62]]) {
        const y = 1.1 + r() * 0.3;
        pieces.push(solid(tube(0.56, 0.56, y + sunk, 8, true), dim(c, 0.03), dim(c, 0.6), x + dx, low + (y - sunk) / 2, z + dz));
        lay(new THREE.CircleGeometry(0.56, 8), dim(c, 0.55), x + dx, low + y, z + dz);
        lay(new THREE.CircleGeometry(0.44, 8), dim(c, 0.9), x + dx, low + y + 0.03, z + dz);
      }
      continue;
    }
    const [w, y, d] = [1.8 + r() * 0.55, 1 + r() * 1.1, 1.8 + r() * 0.8];
    const turn = (r() - 0.5) * 0.4;
    pieces.push(solid(box(w, y + sunk, d), dim(c, 0.02), dim(c, 0.58), x, low + (y - sunk) / 2, z, 0, turn));
    for (const half of [-w / 4, w / 4]) {
      lay(new THREE.PlaneGeometry(w / 2 - 0.24, d - 0.36), dim(c, 0.9), x + half * Math.cos(turn), low + y + 0.03, z - half * Math.sin(turn), turn);
    }
  }
  pieces.push(s.done());
  return pieces;
}

/** The water at the bottom of the hold, with the lamps glinting in it. */
function bilge(Z) {
  const s = new Shape();
  const r = rand(78);
  const x1 = W - 1.15;
  const z0 = -Z - AFT + 0.5;
  const z1 = Z + FORE - 0.5;
  s.face([[-x1, 0, z0], [x1, 0, z0], [x1, 0, z1], [-x1, 0, z1]], 0x133541, UP);
  for (let i = 0; i < 40; i++) {
    const x = (r() - 0.5) * 2 * (W - 2);
    const z = lerp(z0 + 1.5, z1 - 1.5, r());
    const l = 0.35 + r() * 0.7;
    s.face([[x - l, 0.03, z], [x, 0.03, z - 0.1], [x + l, 0.03, z], [x, 0.03, z + 0.1]], i % 4 ? 0x2b6f78 : 0x9a7c4c, UP);
  }
  return s.done();
}

/** What stands on the deck at the bow. */
function foredeck(Z) {
  const z = Z + 4.4;
  const y = DECK;
  const across = Math.PI / 2;
  const p = [
    // the anchor winch
    solid(slab(3.1, 0.28, 1.9, 0.3, 0.06, 2), INK, NAVY, 0, y, z),
    solid(tube(0.5, 0.5, 1.9, 12, true), 0x8a6238, 0xd9ab6c, 0, y + 0.98, z, 0, 0, across),
  ];
  for (const side of [-1, 1]) {
    p.push(
      solid(tube(0.92, 0.92, 0.22, 14), SHADE, 0xf8efdc, side * 0.98, y + 0.98, z, 0, 0, across),
      solid(tube(0.3, 0.3, 0.14, 8), RED, RED, side * 1.12, y + 0.98, z, 0, 0, across),
    );
    // Two chains run from it to the anchors, their links flat and on edge in turn.
    const link = (k) => [side * lerp(0.45, 1.45, k), y + Math.max(0.12, 1.42 - k * 2.6), z + lerp(0.2, 1.6, k)];
    for (let i = 0; i < 9; i++) {
      const [a, b] = [link(i / 9), link((i + 1) / 9)];
      const [dx, dy, dz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const flat = solid(box(i % 2 ? 0.11 : 0.27, i % 2 ? 0.27 : 0.11, 0.34), 0x5a6478, 0x98a2b6, 0, 0, 0, -Math.atan2(dy, Math.hypot(dx, dz)));
      p.push(put(flat, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, 0, Math.atan2(dx, dz)));
    }
    for (const x of [4.45, 3.5]) {
      p.push(solid(tube(0.27, 0.31, 0.7, 8, true), INK, NAVY, side * x, y + 0.35, Z + 2.95));
      p.push(solid(tube(0.42, 0.36, 0.2, 9), NAVY, 0x4d639a, side * x, y + 0.78, Z + 2.95));
    }
    // an anchor flat against either side of the bow
    const lie = Math.atan2(1.55, 1);
    const [ax, az] = [bowX(hullAt(-4.3, Z), Z + 4.6) + 0.12, Z + 4.6];
    for (const [w, h, x, dy, tilt] of [[0.24, 1.7, 0, 0, 0], [0.24, 0.9, 0.36, -0.7, -1], [0.24, 0.9, -0.36, -0.7, 1], [0.86, 0.2, 0, 0.58, 0]]) {
      p.push(put(solid(box(w, h, 0.2), INK, NAVY, x, dy, 0, 0, 0, tilt), side * ax, -4.4, az, 0, side * lie, 0));
    }
  }
  // a coil of rope, and a hatch with its wheel
  for (const [k, lift] of [[0.62, 0.12], [0.5, 0.32]]) p.push(solid(ring(k, 0.15, 11, 4), 0xa98755, 0xe7cf9c, -2.65, y + lift, z));
  p.push(solid(slab(1.4, 0.3, 1.4, 0.3, 0.06, 2), SHADE, 0xf8efdc, 2.6, y, z - 0.1), solid(ring(0.36, 0.08, 10, 4), RED, RED, 2.6, y + 0.42, z - 0.1));
  // the staff at the tip
  p.push(solid(tube(0.06, 0.09, 2.6, 5, true), 0xe0d2b6, 0xe0d2b6, 0, RAIL + 1.2, Z + 7), solid(ball(0.17, 6, 4), 0xf0d9a0, 0xf0d9a0, 0, RAIL + 2.55, Z + 7));
  return p;
}

/** The bridge house on the deck behind the floor, with its funnel and mast. */
function bridge(Z) {
  const z = -Z - AFT;
  const s = new Shape();
  const p = [
    solid(slab(9.4, 3.05, 4.5, 0.8, 0.12), SHADE, 0xf0e4cc, 0, DECK, z - 2.6),
    solid(slab(9.52, 0.34, 4.62, 0.8, 0), 0x24335a, NAVY, 0, DECK + 1.95, z - 2.6),
    solid(slab(9.9, 0.24, 5, 0.9, 0.08), 0x8a6a48, 0xc09a6e, 0, -0.3, z - 2.6),
    solid(slab(6.4, 2.1, 2.8, 0.7, 0.1), 0xcdbd9f, 0xf6ecd8, 0, -0.08, z - 2.35),
    solid(slab(7.3, 0.34, 3.7, 0.8, 0.1), 0x84261f, RED, 0, 2, z - 2.35),
    solid(slab(6.3, 0.1, 2.7, 0.6, 0.04, 2), RED, 0xc05043, 0, 2.3, z - 2.35),
    // funnel
    solid(tube(1.12, 1.3, 1.9, 16, true), 0x84261f, RED, 0, 0.85, z - 5.75, -0.08),
    solid(tube(1.05, 1.13, 0.85, 16, true), 0xd8c8a8, 0xf8efdc, 0, 2.2, z - 5.86, -0.08),
    solid(tube(1.06, 1.04, 0.75, 16, true), INK, NAVY, 0, 2.98, z - 5.92, -0.08),
    solid(ring(1.0, 0.15, 16, 4), 0x24335a, NAVY, 0, 3.35, z - 5.95, -0.08),
    solid(new THREE.CircleGeometry(1, 14).rotateX(-Math.PI / 2), 0x15131d, 0x15131d, 0, 3.2, z - 5.94, -0.08),
    // mast, crosstree, searchlight
    solid(tube(0.1, 0.16, 4.3, 6, true), 0xcbbb9a, 0xf6ecd8, 0, 4.4, z - 3.1),
    solid(box(3, 0.13, 0.13), 0xf0e4cc, 0xf0e4cc, 0, 5.35, z - 3.1),
    solid(ball(0.2, 7, 5), RED, RED, 0, 6.62, z - 3.1),
    solid(tube(0.36, 0.26, 0.42, 9), INK, NAVY, 1.9, 2.75, z - 1.3, Math.PI / 2 - 0.3),
    // the ensign's staff, right at the back
    solid(tube(0.06, 0.09, 2.8, 5, true), 0xe0d2b6, 0xe0d2b6, 0, RAIL + 1.4, z - 6.7, -0.12),
  ];
  const disc = (r, color, x, y, zz, rx, ry, n = 10) => p.push(put(solid(new THREE.CircleGeometry(r, n), color, color, 0, 0, 0, rx), x, y, zz, 0, ry));
  disc(0.3, 0xfff4c8, 1.9, 2.82, z - 1.08, -0.3, 0);
  // Windows: dark glass in a pale frame, with a slanting glint.
  const pane = (x, y, zz, w, h, turn) => {
    const [c, n] = [Math.cos(turn), Math.sin(turn)];
    const at = (u, v, d) => [x + u * c + d * n, y + v, zz - u * n + d * c];
    const quad = (u0, u1, v, d, low, high, slant = 0) => {
      s.face([at(u0, -v, d), at(u1, -v, d), at(u1 + slant, v, d), at(u0 + slant, v, d)], [low, low, high, high], [n, 0, c]);
    };
    quad(-w / 2 - 0.1, w / 2 + 0.1, h / 2 + 0.1, 0.05, 0xfaf2e0, 0xfaf2e0);
    quad(-w / 2, w / 2, h / 2, 0.08, 0x3f6c96, 0x1f2c50);
    quad(-w * 0.34, -w * 0.08, h / 2, 0.1, 0x9fd6ea, 0x7fb9dc, w * 0.26);
  };
  for (let i = 0; i < 4; i++) pane((i - 1.5) * 1.42, 1.02, z - 0.95, 1.08, 0.98, 0);
  const port = (x, zz, turn) => {
    const [dx, dz] = [Math.sin(turn) * 0.03, Math.cos(turn) * 0.03];
    disc(0.44, 0xdcb873, x, DECK + 1.1, zz, 0, turn, 12);
    disc(0.31, 0x24335a, x + dx, DECK + 1.1, zz + dz, 0, turn);
    disc(0.1, 0x9fd6ea, x + dx * 2, DECK + 1.2, zz + dz * 2, 0, turn, 5);
  };
  for (const x of [-3.6, -2.3, 2.3, 3.6]) port(x, z - 0.33, 0);
  p.push(solid(box(1.2, 1.8, 0.14), 0x7c3a2c, 0xa04a38, 0, DECK + 0.9, z - 0.33));
  for (const side of [-1, 1]) {
    const out = (side * Math.PI) / 2;
    for (const dz of [-1.75, -2.95]) pane(side * 3.2, 1.02, z + dz, 0.92, 0.98, out);
    for (const dz of [-1.7, -3.1]) port(side * 4.72, z + dz, out);
    // a lifeboat under its cover
    const x = side * 4.15;
    p.push(
      solid(new THREE.SphereGeometry(1, 9, 3, 0, TAU, Math.PI / 2, Math.PI / 2), MAROON, RED, x, 0.95, z - 3, 0, 0, 0, [0.76, 0.8, 1.66]),
      solid(new THREE.SphereGeometry(1, 9, 2, 0, TAU, 0, Math.PI / 2), 0xd8c8a8, 0xf8efdc, x, 0.94, z - 3, 0, 0, 0, [0.84, 0.36, 1.76]),
      solid(box(0.2, 0.1, 2.5), NAVY, NAVY, x, 1.26, z - 3),
      // and a ventilator
      solid(tube(0.3, 0.36, 0.9, 8, true), SHADE, 0xf0e4cc, side * 4.1, 0.36, z - 0.75),
      solid(ball(0.52, 9, 6), 0xdccbaa, 0xf8efdc, side * 4.1, 1.05, z - 0.8),
    );
    disc(0.44, RED, side * 4.1, 1.08, z - 0.27, -0.12, 0, 11);
    disc(0.31, 0x3a1218, side * 4.1, 1.09, z - 0.25, -0.12, 0, 9);
  }
  p.push(s.done());
  return p;
}

/** The ship's name on both sides of the bow and across the stern, on the cream band. */
function nameplates(Z) {
  const s = new Shape();
  const [y0, y1] = [-3.02, -2.36];
  const h = hullAt((y0 + y1) / 2, Z);
  const at = slot(0, 768, 512, 128);
  const [low, high] = [y0, y1].map((y) => new THREE.Color(BAND[0]).lerp(new THREE.Color(BAND[1]), (y - HULL[0][0]) / (HULL[1][0] - HULL[0][0])));
  // `path(k)` runs along the plate, 0 to 1, from left to right for somebody looking at it.
  const plate = (path, n) => {
    const spot = (k) => {
      const [x, z] = path(k);
      const [x1, z1] = path(k + 0.01);
      const l = Math.hypot(x1 - x, z1 - z);
      const out = [(z - z1) / l, 0.12, (x1 - x) / l];
      return { x: x + out[0] * 0.05, z: z + out[2] * 0.05, out, k };
    };
    for (let i = 0; i < n; i++) {
      const [a, b] = [spot(i / n), spot((i + 1) / n)];
      const picture = [at(a.k, 0.08), at(b.k, 0.08), at(b.k, 0.92), at(a.k, 0.92)];
      s.face([[a.x, y0, a.z], [b.x, y0, b.z], [b.x, y1, b.z], [a.x, y1, a.z]], [low, low, high, high], [a.out, b.out, b.out, a.out], picture);
    }
  };
  for (const side of [-1, 1]) {
    plate((k) => {
      const z = Z + FORE + 0.1 + 3 * (side > 0 ? 1 - k : k);
      return [side * bowX(h, z), z];
    }, 6);
  }
  plate((k) => [lerp(1.7, -1.7, k), h.end], 1);
  return s.done();
}

// ---------------------------------------------------------------- flags

const WIND = [0.8, -0.6]; // which way flags and smoke stream, as (x, z)

/** Flags, bunting and the radar: everything on the ship that moves, bent in the vertex shader. */
function rigging(Z, uTime) {
  const pos = [];
  const col = [];
  const nor = [];
  const fly = []; // how far a corner is from what holds it, its beat, and 1 for the radar
  const mast = -Z - AFT - 3.1;
  const corner = (p, color, f) => {
    pos.push(...p);
    nor.push(WIND[1], 0.35, -WIND[0]);
    tone.set(color).toArray(col, col.length);
    fly.push(...f);
  };
  // A flag of cols x rows squares; `paper(c, r)` colours them.
  const flag = (x, y, z, w, h, cols, rows, paper, beat) => {
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        const at = (u, v) => [[x + WIND[0] * w * u, y - h * v, z + WIND[1] * w * u], [w * u, beat, 0]];
        const q = [at(c / cols, r / rows), at((c + 1) / cols, r / rows), at((c + 1) / cols, (r + 1) / rows), at(c / cols, (r + 1) / rows)];
        for (const k of [0, 1, 2, 0, 2, 3]) corner(q[k][0], paper(c, r), q[k][1]);
      }
    }
  };
  const [w, n, r, g] = [0xf6f0e0, 0x2c3f73, 0xc23b2e, 0xe9bd4e];
  // Signal flags on the mast: a cross, a checkerboard and stripes.
  flag(0.1, 6.45, mast, 2.1, 1.35, 6, 3, (c, y) => (y === 1 || c === 2 ? w : r), 0);
  flag(1.45, 5.25, mast, 1.3, 0.95, 4, 4, (c, y) => ((c + y) % 2 ? n : w), 1.4);
  flag(-1.45, 5.25, mast, 1.3, 0.95, 4, 3, (c, y) => (y === 1 ? n : g), 2.6);
  // The ensign at the stern: an anchor would be too fine, so broad stripes and a corner.
  flag(0, RAIL + 2.75, -Z - AFT - 7.05, 2.4, 1.5, 6, 4, (c, y) => (c < 2 && y < 2 ? n : y % 2 ? w : r), 0.7);
  flag(0, RAIL + 2.45, Z + 7, 1.15, 0.75, 3, 2, (c) => (c === 1 ? w : n), 2);
  // Bunting from the mast down to both sides of the house.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 8; i++) {
      const at = (k) => [side * lerp(0.1, 4.6, k), lerp(6.3, 0.1, k) - Math.sin(k * Math.PI) * 0.5, lerp(mast, mast - 1.1, k)];
      const a = at((i + 0.12) / 8);
      const b = at((i + 0.88) / 8);
      const c = [w, r, n, g][i % 4];
      corner(a, c, [0, i, 0]);
      corner(b, c, [0, i, 0]);
      corner([(a[0] + b[0]) / 2 + 0.12, Math.min(a[1], b[1]) - 0.46, (a[2] + b[2]) / 2 - 0.1], c, [0.62, i, 0]);
    }
  }
  // The radar turns on the roof of the bridge.
  const radar = merge([
    put(paint(box(1.9, 0.3, 0.16), 0xe9ddc4), 0, 0.42, 0),
    put(paint(box(1.2, 0.18, 0.3), NAVY), 0, 0.42, 0),
    put(paint(tube(0.1, 0.16, 0.42, 6), NAVY), 0, 0.2, 0),
  ]);
  const rp = radar.attributes.position;
  for (let i = 0; i < rp.count; i++) {
    pos.push(rp.getX(i), rp.getY(i) + 2.34, rp.getZ(i));
    nor.push(radar.attributes.normal.getX(i), radar.attributes.normal.getY(i), radar.attributes.normal.getZ(i));
    col.push(radar.attributes.color.getX(i), radar.attributes.color.getY(i), radar.attributes.color.getZ(i));
    fly.push(0, 0, 1);
  }
  radar.dispose();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('aFly', new THREE.Float32BufferAttribute(fly, 3));
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  mat.onBeforeCompile = (s) => {
    s.uniforms.uTime = uTime;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime; attribute vec3 aFly;')
      .replace('#include <begin_vertex>', `vec3 transformed = position;
        float wave = uTime * 7. - aFly.x * 2.6 + aFly.y;
        transformed += vec3(${WIND[1]}, 0., ${-WIND[0]}) * sin(wave) * aFly.x * .17;
        transformed.y += (cos(wave * .8) * .1 - aFly.x * .07) * aFly.x;
        if (aFly.z > .5) {
          float c = cos(uTime * 2.2), n = sin(uTime * 2.2);
          transformed.xz = vec2(-1.9, ${(mast + 0.9).toFixed(3)}) + mat2(c, -n, n, c) * transformed.xz;
        }`);
  };
  return new THREE.Mesh(geo, mat);
}

// ---------------------------------------------------------------- the sea

// The swell: how fast each wave turns along x, along z and with time, and its height.
const SWELL = [
  [0.13, 0.4, 0.8, 0.26],
  [-0.36, 0.22, 1.25, 0.2],
  [0.55, 0.62, -1, 0.11],
];

/** Height of the swell, for things afloat. */
function swell(x, z, time) {
  let h = 0;
  for (let i = 0; i < SWELL.length; i++) h += Math.sin(x * SWELL[i][0] + z * SWELL[i][1] + time * SWELL[i][2]) * SWELL[i][3];
  return h;
}

/**
 * Patterns for the water, as numbers rather than colours. Red: how far a point is from the
 * middle of its cell, so a threshold draws lace. Green and blue: soft patches. It repeats.
 */
function waterMap(n = 256) {
  const r = rand(9);
  const cells = 7;
  const at = Array.from({ length: cells * cells }, () => [r() * 0.86 + 0.07, r() * 0.86 + 0.07]);
  const data = new Uint8Array(n * n * 4);
  const bumps = Array.from({ length: 10 }, () => [Math.ceil(r() * 3) * (r() < 0.5 ? 1 : -1), Math.ceil(r() * 3), r() * TAU]);
  const patch = (u, v, from) => {
    let h = 0;
    for (let i = from; i < from + 5; i++) h += Math.sin((bumps[i][0] * u + bumps[i][1] * v) * TAU + bumps[i][2]);
    return clamp(0.5 + h * 0.16, 0, 1);
  };
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const u = i / n;
      const v = j / n;
      const x = u * cells + Math.sin((v * 2 + 0.2) * TAU) * 0.16 + Math.sin(v * 5 * TAU) * 0.07;
      const y = v * cells + Math.sin((u * 3 + 0.7) * TAU) * 0.14;
      const cx = Math.floor(x);
      const cy = Math.floor(y);
      let sum = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const p = at[((cy + dy + cells * 2) % cells) * cells + ((cx + dx + cells * 2) % cells)];
          const d = Math.hypot(cx + dx + p[0] - x, cy + dy + p[1] - y);
          sum += Math.exp(-11 * d); // a soft minimum rounds the corners off
        }
      }
      const o = (j * n + i) * 4;
      data[o] = clamp((-Math.log(sum) / 11) * 255 * 1.15, 0, 255);
      data[o + 1] = patch(u, v, 0) * 255;
      data[o + 2] = patch(u, v, 5) * 255;
      data[o + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(data, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

const glsl = (hex) => `vec3(${new THREE.Color(hex).toArray().map((v) => v.toFixed(4)).join(', ')})`;

/** Water in rings round the hull, so foam can hug it. `edge` is the hull's outline where the water meets it. */
function makeSea(edge, tip, end, k, uTime, rich) {
  const rings = [-0.35, 0, 0.5, 1.1, 1.9, 3, 4.3, 6, 8, 10.3, 13, 16.5, 21, 27, 37, 53, 84, 140, 300, 860];
  const n = edge.length;
  const pos = [];
  const dist = [];
  const index = [];
  rings.forEach((r, j) => {
    const q = clamp((r - 3) / 20, 0, 1) ** 0.8;
    edge.forEach((p, i) => {
      // It reaches in under the hull, farthest at the stem, which rises out of the water.
      const d = !j && p.z > tip - 2.5 ? -1.2 : r;
      // Near the ship the rings follow the hull; far out they are circles.
      const a = (i / n) * TAU;
      const x = lerp(p.x + p.nx * d, Math.sin(a) * (d + 14), q);
      const z = lerp(p.z + p.nz * d, Math.cos(a) * (d + 14), q);
      let near = d;
      if (j > 1) {
        near = 1e9;
        edge.forEach((e, m) => {
          const f = edge[(m + 1) % n];
          const t = clamp(((x - e.x) * (f.x - e.x) + (z - e.z) * (f.z - e.z)) / ((f.x - e.x) ** 2 + (f.z - e.z) ** 2), 0, 1);
          near = Math.min(near, Math.hypot(x - lerp(e.x, f.x, t), z - lerp(e.z, f.z, t)));
        });
      }
      pos.push(x, 0, z);
      dist.push(near);
      if (j) {
        const o = j * n;
        const m = (i + 1) % n;
        index.push(o - n + i, o + i, o + m, o - n + i, o + m, o - n + m);
      }
    });
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aDist', new THREE.Float32BufferAttribute(dist, 1));
  g.setIndex(index);
  const waves = SWELL.map(([x, z, t, h]) => `a = q.x * ${x.toFixed(3)} + q.y * ${z.toFixed(3)} + uTime * ${t.toFixed(3)};
    w += ${h.toFixed(3)} * vec3(sin(a), ${x.toFixed(3)} * cos(a), ${z.toFixed(3)} * cos(a));`).join('\n');
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: waterMap() },
      uTime,
      uFlow: { value: 0 }, // how far the ship has come
      uSwing: { value: new THREE.Vector2() }, // the hull leans away from the middle down here
      uHeap: { value: 1 }, // how hard the bow is pushing
      uDeck: { value: new THREE.Vector4() }, // shadow of the floor: middle, half sizes
      uHull: { value: new THREE.Vector4() },
    },
    vertexShader: `attribute float aDist;
      uniform float uTime, uFlow, uHeap;
      uniform vec2 uSwing;
      varying vec3 vAt;
      varying vec2 vTone; // height, and light on the slope
      varying float vDist;
      void main() {
        vec3 p = position;
        p.xz += uSwing * (1. - smoothstep(1., 12., aDist));
        vec2 q = vec2(p.x, p.z + uFlow);
        vec3 w = vec3(0.);
        float a;
        ${waves}
        float span = length(p.xz);
        w *= mix(.35, 1., smoothstep(0., 5., aDist)) * (1. - smoothstep(34., 95., span));
        // The bow heaps the water up and rolls it aside.
        float run = ${tip.toFixed(2)} - p.z;
        float front = smoothstep(${(8 * k).toFixed(2)}, 0., run);
        float heap = exp(-pow((aDist - .55 - max(run, 0.) * .2) / (.55 + max(run, 0.) * .05), 2.)) * front * uHeap;
        p.y = ${SEA.toFixed(2)} + w.x + heap * 1.15;
        vTone = vec2(w.x, w.y * .37 - w.z * .31);
        vDist = aDist;
        vec4 view = viewMatrix * modelMatrix * vec4(p, 1.);
        vAt = vec3(p.x, p.z, -view.z);
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: `uniform sampler2D uMap;
      uniform float uTime, uFlow, uHeap;
      uniform vec4 uDeck, uHull;
      varying vec3 vAt;
      varying vec2 vTone;
      varying float vDist;
      float inside(vec2 p, vec4 b, float r) {
        vec2 d = abs(p - b.xy) - b.zw + r;
        return length(max(d, 0.)) + min(max(d.x, d.y), 0.) - r;
      }
      // An edge one pixel wide, however near the camera is.
      float cut(float v) {
        float w = fwidth(v) * .7 + .003;
        return smoothstep(-w, w, v);
      }
      void main() {
        vec2 q = vec2(vAt.x, vAt.y + uFlow);
        vec4 big = texture2D(uMap, vec2(q.x * .036, q.y * .025));
        vec4 lace = texture2D(uMap, vec2(q.x * .084 + big.g * .1, q.y * .043 + big.b * .07 + uTime * .006));
        // The body of the water: three tones, lighter on the crests.
        float close = 1. - smoothstep(60., 340., vAt.z); // far off, detail would only flicker
        float tone = vTone.x * .95 + vTone.y * 2.2 + (big.g - .5) * 1.1 * close;
        vec3 c = mix(${glsl(0x0f8db4)}, ${glsl(0x17b2cb)}, smoothstep(-.62, .1, tone));
        c = mix(c, ${glsl(0x3fd3d8)}, smoothstep(.05, .75, tone));
        c = mix(c, ${glsl(0x7eeae2)}, smoothstep(.56, .64, lace.r) * .26 * close);

        // How much foam there should be here; the lace turns it into a shape.
        float run = ${tip.toFixed(2)} - vAt.y;
        float behind = ${end.toFixed(2)} - vAt.y;
        float caps = smoothstep(.12, .62, vTone.x + (big.b - .5) * 1.2) * .5 * close;
        float hug = 1. - smoothstep(0., .8 + big.g * .9, vDist);
        float arm = .9 + run * .27;
        float wake = (1. - smoothstep(0., .5 + run * .035, abs(vDist - arm))) * smoothstep(0., 2., run) * (1. - smoothstep(22., 80., run));
        float wash = (1. - smoothstep(2.6, 5.4 + max(behind, 0.) * .09, abs(vAt.x))) * smoothstep(-.6, 1.5, behind) * (1. - smoothstep(6., 70., behind));
        float much = clamp(max(max(caps, hug * 1.05), max(wake * .82, wash * .86)), 0., 1.);
        float foam = lace.r - mix(.98, .2, much);
        // The roll of water at the bow.
        float aft = max(run, 0.);
        float roll = exp(-pow((vDist - .6 - aft * .2) / (.62 + aft * .06), 2.)) * smoothstep(${(8.5 * k).toFixed(2)}, 0., run) * uHeap;
        foam = max(foam, roll - .42 + (lace.r - .45) * .7);
        c = mix(c, ${glsl(0xa8f0ea)}, cut(foam + .055) * .6);
        c = mix(c, ${glsl(FOAM)}, cut(foam));

        // The ship's shadow, thrown by the sun and softened by the waves.
        float ragged = (lace.r - .5) * .9 + vTone.x * .8;
        float dark = max(1. - smoothstep(-.5, .7, inside(vAt.xy, uDeck, 1.) + ragged), 1. - smoothstep(-.5, .6, inside(vAt.xy, uHull, 3.) + ragged));
        c *= mix(vec3(1.), vec3(.46, .62, .74), dark * .86);
        c = mix(c, ${glsl(0xbdeef5)}, smoothstep(70., 700., vAt.z) * .92);
        gl_FragColor = vec4(c, 1.);
        #include <colorspace_fragment>
      }`,
  });
  if (!rich) mat.uniforms.uMap.value.anisotropy = 1;
  const mesh = new THREE.Mesh(g, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5; // after the ship and the floor, which hide most of it
  return mesh;
}

// ---------------------------------------------------------------- foam and smoke

const SPRAY = 0;
const SMOKE = 1;
const DUST = 2;
const PUFFS = [0xffffff, 0xe4dccf, 0xeee6da].map((c) => new THREE.Color(c)); // their colours

/** White balls: spray, smoke and dust. However many there are, they are drawn in one call. */
class Puffs {
  constructor(max) {
    // Only the half that faces the camera, so that few triangles make a round outline.
    const half = new THREE.SphereGeometry(1, 12, 2, 0, TAU, 0, Math.PI / 2).rotateX(Math.PI / 2);
    const m = (this.mesh = new THREE.InstancedMesh(paint(half, 0xc4dfe6, 0xffffff), mats().matte, max));
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false;
    this.list = Array.from({ length: max }, () => ({ kind: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 0, age: 1, life: 1 }));
    this.next = 0;
  }

  add(kind, x, y, z, vx, vy, vz, size, life) {
    const p = this.list[this.next];
    this.next = (this.next + 1) % this.list.length;
    p.kind = kind;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.size = size;
    p.age = 0;
    p.life = life;
  }

  /** A ring of puffs thrown outward and up. */
  burst(kind, x, y, z, n, speed, size) {
    for (let i = 0; i < n; i++) {
      const a = ((i + Math.random()) / n) * TAU;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const out = speed * (0.4 + Math.random() * 0.8);
      const up = speed * (0.7 + Math.random() * 0.9);
      this.add(kind, x + c * 0.4, y, z + s * 0.4, c * out, up, s * out, size * (0.5 + Math.random() * 0.8), 0.5 + Math.random() * 0.4);
    }
  }

  update(dt, cam) {
    const axes = cam.matrixWorld.elements;
    const at = this.mesh.instanceMatrix.array;
    const color = this.mesh.instanceColor.array;
    let n = 0;
    for (const p of this.list) {
      p.age += dt;
      const k = p.age / p.life;
      if (k >= 1) continue;
      const slow = Math.exp(-(p.kind === SPRAY ? 0.4 : 1.6) * dt);
      p.vx *= slow;
      p.vz *= slow;
      if (p.kind === SMOKE) {
        p.vx += WIND[0] * 3.4 * dt;
        p.vz += WIND[1] * 3.4 * dt;
      } else p.vy -= (p.kind === DUST ? 6 : 15) * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const s = p.size * (p.kind === SMOKE ? (0.35 + 0.65 * Math.sqrt(k)) * (1 - k ** 5) : Math.min(1, 0.4 + k * 5) * (1 - k * k));
      const o = n * 16;
      for (let j = 0; j < 12; j++) at[o + j] = axes[j] * s;
      at[o + 12] = p.x;
      at[o + 13] = p.y;
      at[o + 14] = p.z;
      at[o + 15] = 1;
      PUFFS[p.kind].toArray(color, n * 3);
      n++;
    }
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- what drifts by

function buoyModel() {
  const n = 10;
  return merge([
    solid(tube(0.95, 0.7, 0.5, n, true), MAROON, RED, 0, 0.05, 0),
    solid(tube(0.56, 0.95, 0.26, n, true), 0xd8c8a8, 0xf6ecd8, 0, 0.43, 0),
    solid(tube(0.44, 0.58, 0.66, n, true), 0x8c2a24, RED, 0, 0.87, 0),
    solid(tube(0.28, 0.44, 0.6, n, true), 0xe0d2b6, 0xf6ecd8, 0, 1.5, 0),
    solid(ball(0.3, 7, 5), 0xd98f2c, 0xffdf8a, 0, 1.96, 0),
  ]);
}

function boatModel() {
  const s = new Shape();
  const n = 9;
  // Half the hull's width along its length, stern to bow.
  const w = (t) => 1.05 * Math.sin(lerp(0.75, Math.PI, t)) ** 0.8;
  const at = (t, side, y) => [side * w(t) * lerp(0.62, 1, (y + 0.7) / 1.3), y, lerp(-2.1, 2.5, t) + (y < 0 ? -0.25 * t : 0)];
  for (let i = 0; i < n; i++) {
    const a = i / n;
    const b = (i + 1) / n;
    for (const side of [-1, 1]) {
      s.face([at(a, side, -0.7), at(b, side, -0.7), at(b, side, 0.35), at(a, side, 0.35)], [0xb9a686, 0xb9a686, 0xf6ecd8, 0xf6ecd8], [side, 0, 0]);
      s.face([at(a, side, 0.35), at(b, side, 0.35), at(b, side, 0.6), at(a, side, 0.6)], NAVY, [side, 0, 0]);
    }
    s.face([at(a, -1, 0.5), at(a, 1, 0.5), at(b, 1, 0.5), at(b, -1, 0.5)], [0xb98752, 0xb98752, 0xd9a870, 0xd9a870], [0, 1, 0]);
  }
  s.face([at(0, -1, -0.7), at(0, 1, -0.7), at(0, 1, 0.6), at(0, -1, 0.6)], [0xb9a686, 0xb9a686, 0xf6ecd8, 0xf6ecd8], [0, 0, -1]);
  // Sails full of wind, both sides of each.
  const sail = (a, b, c, stripe) => {
    const belly = (p, k) => [p[0] + 0.42 * Math.sin(k * Math.PI), p[1], p[2]];
    const m = (p, q, k) => p.map((v, j) => lerp(v, q[j], k));
    for (let i = 0; i < 4; i++) {
      const [k0, k1] = [i / 4, (i + 1) / 4];
      const q = [belly(m(a, c, k0), k0 * 0.8 + 0.1), belly(m(b, c, k0), 0), belly(m(b, c, k1), 0), belly(m(a, c, k1), k1 * 0.8 + 0.1)];
      // The sun shines through them, so both sides are lit as if they looked up.
      const cloth = i === stripe ? RED : 0xfffaea;
      for (const [way, c] of [[0.6, dim(cloth, 0.92)], [-0.6, cloth]]) s.face(q, c, q.map(() => [way, 0.8, 0]));
    }
  };
  sail([0, 1.05, -1.9], [0, 1.05, 0.45], [0, 5.3, 0.45], 1);
  sail([0, 0.8, 2.35], [0, 1, 0.75], [0, 4.5, 0.6], 9);
  return merge([
    s.done(),
    solid(tube(0.07, 0.09, 5, 5, true), 0x9a6a3e, 0xd9a870, 0, 2.95, 0.55),
    solid(box(0.1, 0.1, 2.5), 0x9a6a3e, 0x9a6a3e, 0, 0.98, -0.75),
    // somebody at the helm, in a sun hat
    solid(tube(0.2, 0.34, 0.65, 7, true), 0x24335a, NAVY, 0, 0.85, -1.35),
    solid(ball(0.27, 7, 5), 0xd9a47c, 0xf0c9a0, 0, 1.36, -1.35),
    solid(tube(0.17, 0.42, 0.2, 8), 0xe2c98e, 0xf6e6b4, 0, 1.58, -1.35),
  ]);
}

/** A desert island: sand running out into the shallows, two palms, a rock, and an X where somebody dug. */
function islandModel() {
  const s = new Shape();
  const n = 13;
  const wobble = (a) => 1 + 0.13 * Math.sin(a * 2 + 0.6) + 0.07 * Math.sin(a * 5);
  // From the shallows to the top: radius, height, colour.
  const rows = [
    [6.3, -0.95, 0x35c3cd], [5.1, -0.18, 0x7eeae2], [4.75, 0.02, FOAM], [4.3, 0.16, 0xfaf0d2],
    [4.1, 0.22, 0xcfa568], [2.5, 0.85, 0xefd59c], [0, 1.42, 0xf7e4b6],
  ];
  for (let j = 1; j < rows.length; j++) {
    for (let i = 0; i < n; i++) {
      const p = ([r, y], k) => {
        const a = (k / n) * TAU;
        return [Math.cos(a) * r * wobble(a), y, Math.sin(a) * r * wobble(a)];
      };
      const [a, b] = [rows[j - 1], rows[j]];
      const q = [p(a, i), p(a, i + 1), p(b, i + 1), p(b, i)];
      s.face(b[0] ? q : q.slice(0, 3), b[0] ? [a[2], a[2], b[2], b[2]] : [a[2], a[2], b[2]], [0, 1, 0]);
    }
  }
  const pieces = [];
  for (const [x, z, h, lean, turn] of [[-0.7, 0.3, 4.4, 1.7, 0.4], [0.5, -0.6, 3.3, 1.3, 2.9]]) {
    // The trunk leans out over the water and curves up again.
    const at = (k) => [x + Math.cos(turn) * lean * k ** 1.6, 1 + h * k, z + Math.sin(turn) * lean * k ** 1.6];
    for (let i = 0; i < 3; i++) pieces.push(bar(at(i / 3), at((i + 1) / 3 + 0.02), lerp(0.24, 0.16, i / 2), i % 2 ? 0xa9794a : 0x8f6239, 5));
    const [cx, cy, cz] = at(1);
    for (let i = 0; i < 7; i++) {
      const a = turn + (i / 7) * TAU;
      const p = (r, y, off) => [cx + Math.cos(a) * r - Math.sin(a) * off, cy + y, cz + Math.sin(a) * r + Math.cos(a) * off];
      for (const e of [-1, 1]) {
        const c = e < 0 ? [0x2f8f4a, 0x3da858, 0x2f8f4a] : [0x3da858, 0x52c06a, 0x3da858];
        for (const out of [[0, 1, 0], [0, -1, 0]]) {
          s.face([p(0, 0.1, 0), p(1.1, 0.42, 0), p(1.05, 0.12, e * 0.46)], c, out);
          s.face([p(1.1, 0.42, 0), p(2.3, -0.62, 0), p(1.05, 0.12, e * 0.46)], c, out);
        }
      }
    }
    for (const e of [-1, 1]) pieces.push(solid(new THREE.OctahedronGeometry(0.24), 0x5f3d22, 0x8a5c36, cx + e * 0.2, cy - 0.12, cz + e * 0.12));
  }
  pieces.push(put(paint(new THREE.IcosahedronGeometry(0.8, 0), 0x6b6470, 0xa39aa4), -2.5, 0.75, -1.5, 0.4, 0.8, 0, [1.2, 0.8, 1]));
  for (const turn of [0.6, 0.6 + Math.PI / 2]) pieces.push(put(paint(box(1.35, 0.06, 0.28), 0xc23b2e), 1.75, 1.12, 1.35, 0.18, turn, -0.2));
  pieces.push(s.done());
  return merge(pieces);
}

const BEND = 2.4; // a dolphin is modelled along a circle of this radius, so turning it about the middle makes it leap

function dolphinModel() {
  const s = new Shape();
  const body = [[-0.86, 0.05], [-0.7, 0.13], [-0.48, 0.27], [-0.22, 0.42], [0.06, 0.5], [0.32, 0.47], [0.54, 0.34], [0.68, 0.16], [0.86, 0.06]];
  const at = (a, r, x) => [x, Math.cos(a) * (BEND + r), Math.sin(a) * (BEND + r)];
  const m = 8;
  const skinTone = (up) => (up > -0.25 ? dim(0x5b87a8, 0.8 + 0.35 * up) : 0xe9f0ee);
  for (let i = 1; i < body.length; i++) {
    for (let j = 0; j < m; j++) {
      const q = [[i - 1, j], [i, j], [i, j + 1], [i - 1, j + 1]].map(([b, k]) => {
        const f = (k / m) * TAU;
        const [a, r] = body[b];
        const [side, up] = [Math.cos(f), Math.sin(f)];
        return { p: at(a, up * r, side * r * 0.9), n: [side, up * Math.cos(a), up * Math.sin(a)], c: skinTone(up) };
      });
      s.face(q.map((v) => v.p), q.map((v) => v.c), q.map((v) => v.n));
    }
  }
  const fin = (a, b, c, out) => {
    s.face([a, b, c], 0x4a7192, out);
    s.face([a, b, c], 0x4a7192, out.map((v) => -v));
  };
  fin(at(-0.14, 0.4, 0), at(0.16, 0.44, 0), at(-0.2, 1.02, 0), [1, 0, 0]);
  for (const x of [-1, 1]) {
    fin(at(-0.78, 0, 0), at(-1.08, 0.05, x * 0.62), at(-0.92, 0, 0), [0, 1, -0.5]);
    fin(at(0.42, -0.2, x * 0.36), at(0.24, -0.24, x * 0.4), at(0.16, -0.5, x * 0.95), [0, 1, 0.3]);
  }
  return s.done();
}

function gullModel() {
  const s = new Shape();
  for (const x of [-1, 1]) {
    const c = [0xf7f7f2, 0xb7c3cc, 0x3a4152];
    s.face([[x * 0.12, 0.05, 0.3], [x * 0.85, 0.12, 0.42], [x * 0.85, 0.12, -0.02], [x * 0.12, 0.05, -0.28]], [c[0], c[1], c[1], c[0]], [0, 1, 0]);
    s.face([[x * 0.85, 0.12, 0.42], [x * 1.7, 0.02, -0.2], [x * 0.85, 0.12, -0.02]], [c[1], c[2], c[1]], [0, 1, 0]);
  }
  s.face([[0, 0.04, -0.4], [0.22, 0.04, -0.95], [-0.22, 0.04, -0.95]], 0xf7f7f2, [0, 1, 0]);
  return merge([
    s.done(),
    solid(ball(1, 6, 5), 0xc9d6da, 0xffffff, 0, 0, 0, 0, 0, 0, [0.21, 0.2, 0.66]),
    solid(ball(0.18, 6, 4), 0xe9eef0, 0xffffff, 0, 0.12, 0.62),
    solid(tube(0.01, 0.07, 0.3, 4, true), 0xe9a23b, 0xe9a23b, 0, 0.09, 0.9, Math.PI / 2),
  ]);
}

/** Clouds are unlit and always seen from the front, so half discs will do: middle, half width and height of each. */
function cloudModel() {
  const heaps = [[0, 1.75, 1.9], [1.7, 1.25, 1.3], [-1.75, 1.35, 1.45], [2.95, 0.8, 0.7], [-3, 0.85, 0.8], [0.95, 1.3, 1.62]];
  const half = ([x, w, h], i) => new THREE.CircleGeometry(1, 14, 0, Math.PI).scale(w, h, 1).translate(x, 0, i * 0.02);
  return paint(merge(heaps.map(half)), 0xb9deef, 0xffffff);
}

// ---------------------------------------------------------------- containers

const HIGH = 2.1; // of a container

/** Where a corrugated wall bends along its length, 0 to 1, and whether it lies back there (1) or stands out (0). */
function ribs(n) {
  const out = [];
  for (let i = 0; i < n; i++) for (const [t, back] of [[0, 1], [0.2, 1], [0.34, 0], [0.86, 0]]) out.push([(i + t) / n, back]);
  return [...out, [1, 1]];
}

/** A container standing on y = 0. Its `turnIcon(tall)` turns the picture on the roof to face the viewer. */
function container({ hx, hz }, i) {
  const at = i % BRANDS.length;
  const { body, low, trim } = BRANDS[at];
  const side = slot(0, at * 256, 512, 256);
  const icon = slot(512, at * 256, 256, 256);
  const s = new Shape();
  const long = ribs(8);
  const z = (t) => lerp(hz - 0.16, -hz + 0.16, t);
  for (const w of [-1, 1]) {
    const p = ([t, back], y) => [w * (hx - 0.06 - back * 0.06), y, z(t)];
    const u = ([t]) => (w > 0 ? t : 1 - t);
    for (let k = 1; k < long.length; k++) {
      const a = long[k - 1];
      const b = long[k];
      const picture = [side(u(a), 0.03), side(u(b), 0.03), side(u(b), 0.97), side(u(a), 0.97)];
      s.face([p(a, 0.1), p(b, 0.1), p(b, HIGH - 0.1), p(a, HIGH - 0.1)], [0x9a94a0, 0x9a94a0, 0xffffff, 0xffffff], [w, 0, 0], picture);
    }
  }
  // The roof: a stripe near either end, and the picture on the four ribs in the middle.
  let from = 0;
  let to = 0;
  for (let k = 1; k < long.length; k++) {
    const p = ([t, back], x) => [x * (hx - 0.1), HIGH - 0.045 - back * 0.06, z(t)];
    const rib = (k - 1) >> 2;
    const pictured = rib > 1 && rib < 6;
    if (pictured && !from) from = s.position.length / 3;
    s.face([p(long[k - 1], -1), p(long[k], -1), p(long[k], 1), p(long[k - 1], 1)], pictured ? 0xffffff : rib === 1 || rib === 6 ? trim : body, [0, 1, 0]);
    if (pictured) to = s.position.length / 3;
  }
  // One end is ribbed, the other has the doors.
  const short = ribs(4);
  for (let k = 1; k < short.length; k++) {
    const p = ([t, back], y) => [lerp(-hx + 0.16, hx - 0.16, t), y, -hz + 0.06 + back * 0.085];
    s.face([p(short[k - 1], 0.1), p(short[k], 0.1), p(short[k], HIGH - 0.1), p(short[k - 1], HIGH - 0.1)], [low, low, body, body], [0, 0, -1]);
  }
  const door = hz - 0.1;
  for (const w of [-1, 1]) {
    const leaf = (y0, y1, c0, c1, out) => {
      const [a, b, d] = [w * 0.03, w * (hx - 0.18), door + out];
      s.face([[a, y0, d], [b, y0, d], [b, y1, d], [a, y1, d]], [c0, c0, c1, c1], [0, 0, 1]);
    };
    leaf(0.12, HIGH - 0.12, low, body, 0);
    leaf(0.42, 0.8, trim, trim, 0.012);
  }
  s.face([[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]].map(([x, zz]) => [x * 0.94, 0.05, zz * 0.97]), INK, [0, -1, 0]);

  const pieces = [s.done()];
  const add = (w, h, d, x, y, zz, c0, c1) => pieces.push(put(paint(box(w, h, d), c0, c1), x, y, zz));
  const edge = dim(body, 0.86);
  for (const x of [-1, 1]) {
    for (const e of [-1, 1]) {
      add(0.2, HIGH - 0.1, 0.2, x * (hx - 0.12), HIGH / 2, e * (hz - 0.12), dim(low, 0.8), edge);
      add(0.26, 0.2, 0.28, x * (hx - 0.13), HIGH - 0.1, e * (hz - 0.14), trim);
      add(0.26, 0.2, 0.28, x * (hx - 0.13), 0.1, e * (hz - 0.14), INK, trim);
    }
    add(0.16, 0.15, hz * 2 - 0.3, x * (hx - 0.1), HIGH - 0.085, 0, edge, body);
    add(0.16, 0.16, hz * 2 - 0.3, x * (hx - 0.1), 0.09, 0, INK, dim(low, 0.7));
    add(hx * 2 - 0.3, 0.15, 0.16, 0, HIGH - 0.085, x * (hz - 0.1), edge, body);
    add(hx * 2 - 0.3, 0.16, 0.16, 0, 0.09, x * (hz - 0.1), INK, dim(low, 0.7));
    for (const rod of [0.24, 0.66]) add(0.07, HIGH - 0.34, 0.07, x * rod, HIGH / 2, door + 0.05, 0x8d93a0, 0xdfe2e4);
    add(0.34, 0.07, 0.05, x * 0.45, 1.05, door + 0.06, 0xdfe2e4);
  }
  const geo = join(pieces);
  const mesh = new THREE.Mesh(geo, skin);
  mesh.turnIcon = (tall) => {
    const { position, uv } = geo.attributes;
    for (let k = from; k < to; k++) {
      const x = position.getX(k) / hx / 2;
      const y = position.getZ(k) / hx / 2;
      uv.setXY(k, ...(tall ? icon(0.5 + x, 0.5 - y) : icon(0.5 - y, 0.5 - x)));
    }
    uv.needsUpdate = true;
  };
  return mesh;
}

// ---------------------------------------------------------------- everything adrift

const place = new THREE.Matrix4();
const spot = new THREE.Vector3();
const turn = new THREE.Quaternion();
const lean = new THREE.Euler();
const size = new THREE.Vector3();

function setAt(mesh, i, x, y, z, rx, ry, rz, s) {
  place.compose(spot.set(x, y, z), turn.setFromEuler(lean.set(rx, ry, rz, 'YXZ')), size.set(s, s, s));
  mesh.setMatrixAt(i, place);
}

// Islands out at sea, for the low shots: where along the way, how far to the side on an upright and
// on a sideways screen, size, turn.
const FARAWAY = [[-20, 30, -60, 1.1, 1], [-105, -33, -84, 1.5, 3.2], [-190, 40, -70, 1.25, 5]];
const LAP = 255; // units of sea after which they come round again

/** Buoys, a sailing boat and a desert island that the ship leaves behind, over and over. */
class Drift {
  constructor(far, k) {
    this.k = k;
    this.buoys = new THREE.InstancedMesh(buoyModel(), mats().matte, 2);
    this.boat = new THREE.Mesh(boatModel(), mats().matte);
    this.boat.scale.setScalar(k);
    this.islands = new THREE.InstancedMesh(islandModel(), mats().matte, 1 + FARAWAY.length);
    this.buoys.frustumCulled = this.islands.frustumCulled = false;
    far.add(this.buoys, this.boat, this.islands);
    // `out` is how far to the side each passes on an upright screen, `beyond` how far behind the
    // ship on a sideways one; `pace` is the share of the ship's speed it is left behind at.
    const buoy = { x: 0, out: 10.2, beyond: 21.6, pace: 1 };
    this.boating = { z: 9, side: 1, x: 0, out: 10.1, beyond: 17.4, pace: 0.62 };
    this.beach = { z: 62, side: -1, x: 0, out: 13.2, beyond: 27, pace: 1 };
    this.list = [{ ...buoy, z: 13, side: -1 }, { ...buoy, z: 44, side: 1 }, this.boating, this.beach];
  }

  update(t, step, flow, wide, low) {
    const { k, list, boat, boating, beach } = this;
    for (const o of list) {
      o.z -= step * o.pace;
      if (o.z < -40) {
        o.z = 40 + Math.random() * 26;
        o.side = -o.side;
      }
      // The bow pushes everything aside a little, and behind the ship it comes back.
      const near = clamp((17 - Math.abs(o.z)) / 9, 0, 1);
      o.x = (wide ? -o.beyond : o.side * (o.out - 2.6 + 2.6 * near * near * (3 - 2 * near))) * k;
    }
    for (let i = 0; i < 2; i++) {
      const { x, z } = list[i];
      setAt(this.buoys, i, x, SEA + swell(x, z + flow, t), z, Math.sin(t * 1.7 + i) * 0.16, i, Math.sin(t * 1.3 + i * 2) * 0.2, k);
    }
    this.buoys.instanceMatrix.needsUpdate = true;
    boat.position.set(boating.x, SEA + 0.35 + swell(boating.x, boating.z + flow, t), boating.z);
    boat.rotation.set(Math.sin(t * 1.1) * 0.06, 0.12, Math.sin(t * 0.9) * 0.09 - 0.1);
    setAt(this.islands, 0, beach.x, SEA, beach.z, 0, beach.side, 0, 0.72 * k);
    for (let i = 0; low && i < FARAWAY.length; i++) {
      const f = FARAWAY[i];
      const z = ((((f[0] - flow) % LAP) + LAP) % LAP) - LAP * 0.7;
      setAt(this.islands, i + 1, wide ? f[2] : f[1], SEA, z, 0, f[4], 0, f[3]);
    }
    this.islands.count = low ? 1 + FARAWAY.length : 1;
    this.islands.instanceMatrix.needsUpdate = true;
  }
}

/** Dolphins riding the bow wave: every now and then three of them leap past, one after the other. */
class Dolphins {
  constructor(far, puffs, k, front) {
    Object.assign(this, { puffs, k, front, side: 1, wait: 1.5, t: 0, was: [9, 9, 9] });
    this.mesh = new THREE.InstancedMesh(dolphinModel(), mats().shiny, 3);
    this.mesh.frustumCulled = false;
    far.add(this.mesh);
  }

  splash(i, at, x, z, a) {
    if (this.was[i] < at && a >= at) this.puffs.burst(SPRAY, x, SEA + 0.1, z + at * 1.9, 5, 2.4, 0.42);
  }

  update(dt, wide) {
    this.wait -= dt;
    this.mesh.visible = this.wait <= 0;
    if (this.wait > 0) return;
    this.t += dt;
    let busy = false;
    for (let i = 0; i < 3; i++) {
      const u = (this.t - i * 0.34) / 1.4; // two leaps, so 0 to 2
      const a = u < 0 || u >= 2 ? -2.2 : lerp(-2.2, 2.2, u % 1);
      if (u < 2) busy = true;
      const x = (wide ? -(8.6 + i * 1.7) : this.side * (5.7 + i * 0.95)) * this.k;
      const z = this.front - (wide ? 2 : 2.3 + i * 1.5) * this.k;
      setAt(this.mesh, i, x, SEA - 1.35, z, a, this.side * 0.16, 0, u < 0 || u >= 2 ? 0 : 1);
      // Up through the surface, and back in.
      this.splash(i, -1.02, x, z, a);
      this.splash(i, 1.1, x, z, a);
      this.was[i] = a;
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (!busy) {
      this.wait = 5 + Math.random() * 5;
      this.t = 0;
      this.side = -this.side;
    }
  }
}

/** Gulls hanging in the wind round the bow and the bridge. Whenever somebody drops out they scatter. */
class Gulls {
  constructor(far, k, Z, uTime) {
    Object.assign(this, { k, Z, fright: 0 });
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    this.uFright = { value: 0 };
    mat.onBeforeCompile = (s) => {
      s.uniforms.uTime = uTime;
      s.uniforms.uFright = this.uFright;
      // Now and then they beat their wings; the rest of the time they glide.
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime, uFright;')
        .replace('#include <begin_vertex>', `vec3 transformed = position;
          float own = float(gl_InstanceID) * 2.3;
          float effort = max(uFright, smoothstep(.1, .5, sin(uTime * .9 + own)));
          float reach = max(0., abs(position.x) - .12);
          transformed.y += reach * (.16 + sin(uTime * 13. + own) * .52 * effort);`);
    };
    this.mesh = new THREE.InstancedMesh(gullModel(), mat, 4);
    this.mesh.frustumCulled = false;
    far.add(this.mesh);
  }

  update(t, dt) {
    this.fright = Math.max(0, this.fright - dt * 0.5);
    const f = (this.uFright.value = ease(this.uFright.value, Math.min(1, this.fright), 4, dt));
    for (let i = 0; i < 4; i++) {
      const a = t * 0.42 + i * 1.9;
      const side = i % 2 ? -1 : 1;
      const x = (side * (7.2 + Math.sin(a * 1.3) * 1.3 + f * 2.5)) * this.k;
      const z = (i < 2 ? this.Z + 5.2 + Math.sin(a) * 1.6 : -this.Z - 4.5 + Math.sin(a) * 2) * this.k;
      const bank = Math.cos(a * 1.3) * side;
      setAt(this.mesh, i, x, 1.6 + Math.sin(a * 1.7) * 0.9 + f * 3, z, -0.08, bank * 0.35, -bank * 0.4, 1);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** Fat white clouds over the horizon in front of an upright screen, for shots that look that far. */
function makeClouds() {
  const at = [[-0.95, 40, 13], [-0.42, 58, 11], [0.07, 30, 15], [0.5, 66, 10], [0.92, 38, 14]]; // direction, height, size
  const m = new THREE.InstancedMesh(cloudModel(), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }), at.length);
  at.forEach(([a, y, size], i) => setAt(m, i, Math.sin(a) * 330, y, -Math.cos(a) * 330, 0, -a, 0, size));
  m.frustumCulled = false;
  return m;
}

// ---------------------------------------------------------------- the arena

let skin = null; // the material that carries the painted signs, shared by the ship and its containers
let boxes = []; // the containers on the floor

// What something that fell off has run into.
const ABOARD = 1; // the ship itself
const WALL = 2; // a wall of the hold, to slide down into the water

export const ship = {
  look: {
    floor: { side: 0x9c3527, under: 0x541a1a, joint: 'rgba(44,60,62,.6)', paint: paintDeck },
    sun: { color: 0xfff3dc, power: 2.5, from: SUN },
    sky: { above: 0xfffcf2, below: 0x8ab4ae, power: 1.9 },
    back: { top: 0x3aa5ea, mid: 0xbdeef5, low: 0x17a4bd },
    fog: { color: 0xbdeef5, near: 90, far: 620 },
    deep: SEA,
    splash: { kind: 'water', color: 0xe6fbff },
  },

  build({ A, world, root, scene, stage }) {
    const rich = stage.quality.choice !== 'low';
    const { k } = A;
    const Z = A.az / k;
    const far = new THREE.Group();
    scene.add(far);
    const uTime = { value: 0 };
    boxes = [];

    skin = new THREE.MeshLambertMaterial({ vertexColors: true, map: paintSheet(stage.quality.tex) });
    const body = new THREE.Mesh(join([plating(Z), ...portholes(Z), ...ends(Z), ...hold(Z, SEA / k), ...foredeck(Z), ...bridge(Z), nameplates(Z)]), skin);
    body.scale.setScalar(k);
    const flags = rigging(Z, uTime);
    flags.scale.setScalar(k);
    root.add(body, flags);

    const line = hullAt(SEA / k, Z);
    const edge = outline(line, 64).map((p) => ({ x: p.x * k, z: p.z * k, nx: p.nx, nz: p.nz }));
    const sea = makeSea(edge, line.tip * k, line.end * k, k, uTime, rich);
    const u = sea.material.uniforms;
    const puffs = new Puffs(rich ? 30 : 14);
    const drift = new Drift(far, k);
    const dolphins = rich ? new Dolphins(far, puffs, k, (Z + 7) * k) : null;
    const gulls = rich ? new Gulls(far, k, Z, uTime) : null;
    const clouds = makeClouds();
    const water = new THREE.Mesh(bilge(Z), mats().matte);
    water.scale.setScalar(k);
    far.add(sea, water, puffs.mesh, clouds);

    // How far the sun throws the shadow of the floor, and of the hull, across the water.
    const [sx, sy, sz] = SUN;
    const over = [(SEA * sx) / sy, (SEA * sz) / sy];
    const bow = line.tip * k;
    const above = Math.tan((stage.cam.fov * Math.PI) / 360); // how steeply the view opens upward from its middle
    const cars = world.cars.length;
    const crashed = Array.from({ length: cars + world.bodies.length }, () => ({ into: 0, x: 0, z: 0 })); // cars, then containers
    let flow = 0;
    let smoke = 0;
    let spray = 0;
    let toot = 0;
    let dipped = 0;
    let across = null; // whether the ship lies across the screen, null before the first picture

    /** What something falling past here has run into: the ship itself, a wall of the hold, or nothing. */
    const hit = (p) => {
      const x = Math.abs(p.x) / k;
      const y = p.y / k;
      const z = p.z / k;
      const room = z > 0 ? Z + FORE - z : z + Z + AFT; // how far it is from this end of the hold
      if (room > 0) {
        const side = y < HOLD - 0.4 && x > holdAt(y, SEA / k) - 0.6 && x < W - 0.1;
        const end = y < DECK && x < W && room < slope(y) + 0.6;
        return side || end ? WALL : 0;
      }
      if (z > 0) return y < DECK + 0.3 && x < bowX(line, z) + 0.4 ? ABOARD : 0;
      return room < -0.2 && x < 4.7 ? ABOARD : 0;
    };

    dressSides(stage.deck, A);

    return {
      far,

      event(e) {
        if (e.k === 'count' || e.k === 'go') toot = Math.max(toot, e.k === 'go' ? 6 : 2);
        else if (e.k === 'over') toot = 9;
        else if (e.k === 'ko' && gulls) gulls.fright = 2.2;
      },

      update({ t, dt }) {
        uTime.value = t;
        const wide = stage.yaw !== 0;
        const low = stage.pitch < 0.9;
        const step = dt * SPEED * (stage.calm ? 0.45 : 1);
        flow += step;
        const { x: rx, z: rz } = root.rotation;
        water.position.set(0, SEA, 0).applyEuler(root.rotation).setY(SEA);
        // The hull hangs from the deck, so its foot swings out as the deck leans.
        u.uFlow.value = flow;
        u.uSwing.value.set(-SEA * Math.tan(rz), SEA * Math.tan(rx));
        u.uDeck.value.set(over[0], over[1], stage.live.x, stage.live.z);
        u.uHull.value.set(over[0] * 0.75 + u.uSwing.value.x * 0.4, over[1] * 0.75 - 0.8 * k, W * k, (Z + 8.2) * k);
        const dip = Math.sin(rx) * bow; // how far the bow is down
        u.uHeap.value = clamp(1 + dip * 0.16, 0.6, 1.5);

        // Spray at the stem, most of all when the bow goes down.
        const plunge = clamp((dip - dipped) / Math.max(dt, 0.001), 0, 6);
        dipped = dip;
        spray += dt * (stage.calm ? 2 : 6 + plunge * 7);
        while (spray > 1) {
          spray--;
          const side = Math.random() < 0.5 ? -1 : 1;
          const back = Math.random() * 3.2; // how far behind the tip
          const x = u.uSwing.value.x + side * (0.5 + back * 0.95) * k;
          const z = bow + u.uSwing.value.y + (0.5 - back) * k;
          const out = side * (1.6 + Math.random() * 2.2);
          const up = 2.6 + Math.random() * 2.4 + plunge * 0.4;
          puffs.add(SPRAY, x, SEA + 0.4, z, out, up, 1.4 - Math.random() * 2, 0.2 + Math.random() * 0.24, 0.6 + Math.random() * 0.25);
        }

        // Smoke, and white puffs of the whistle.
        smoke += dt * (toot > 0 ? 9 : 3);
        while (smoke > 1) {
          smoke -= 0.5 + Math.random();
          const loud = toot > 0;
          if (loud) toot--;
          spot.set((Math.random() - 0.5) * 0.5, 3.5, -Z - AFT - 5.95).multiplyScalar(k).applyEuler(root.rotation);
          const vx = WIND[0] + Math.random() - 0.5;
          const vz = WIND[1] + Math.random() - 0.5;
          const fat = (loud ? 1.3 : 1.05) * (0.65 + Math.random() * 0.7) * k;
          puffs.add(SMOKE, spot.x, spot.y, spot.z, vx, loud ? 5.5 : 2.3, vz, fat, loud ? 1.6 : 2.5);
        }

        // Whatever comes down on the ship itself crashes into it in a cloud of dust. The simulation lets it
        // fly on, right through the hull, so from here on it only sinks: into the ship, or down the wall.
        for (let i = 0; i < crashed.length; i++) {
          const heavy = i >= cars;
          const p = heavy ? stage.bodyPose[i - cars] : stage.pose[i];
          const c = crashed[i];
          const fresh = !c.into;
          if (p.y >= 0) c.into = 0;
          else if (fresh && p.y > SEA) c.into = hit(p);
          if (!c.into) continue;
          if (fresh) {
            c.x = p.x;
            c.z = p.z;
          }
          p.x = c.x;
          p.z = c.z;
          spot.copy(p).applyEuler(root.rotation);
          if (fresh) puffs.burst(DUST, spot.x, spot.y + 0.6, spot.z, heavy ? 13 : 9, heavy ? 4.6 : 3.6, heavy ? 0.95 : 0.7);
          else if (c.into === WALL && spot.y < SEA) {
            c.into = ABOARD;
            puffs.burst(SPRAY, spot.x, SEA + 0.2, spot.z, 9, 5, 0.5);
          }
          if (c.into === ABOARD && p.y < (DECK - 2.2) * k) p.y = Math.min(p.y, GONE);
        }

        drift.update(t, step, flow, wide, low);
        dolphins?.update(dt, wide);
        gulls?.update(t, dt);
        puffs.update(dt, stage.cam);
        // Hidden while the view ends short of the horizon.
        clouds.visible = Math.atan(above * (1 + (2 * stage.shift.y) / stage.h)) > stage.pitch;
        if (wide !== across) {
          across = wide;
          clouds.rotation.y = stage.yaw;
          for (const b of boxes) b.turnIcon(!wide);
        }
      },
    };
  },

  prop(kind, spec, i) {
    const m = container(spec, i);
    boxes.push(m);
    return m;
  },
};
