// The six power-ups as toys. Each model is centred on its own middle, about 1.4 units tall,
// and merged into one geometry, so a snack is one draw call. People see them 30 pixels wide
// and from above: silhouette and three or four big colours are all that counts.

import { THREE, merge, paint, put, ball, box, tube, cone, ring, lathe } from './kit.js';

const TAU = Math.PI * 2;

/** Indexed by power type (P in config.js). `color` is the disc a snack hovers over. */
export const SNACKS = [
  null,
  { color: 0xffa51f, model: burger },
  { color: 0xff3d5e, model: chilli },
  { color: 0xff5fc8, model: jelly },
  { color: 0x2fb4ff, model: soda },
  { color: 0xe6dc2e, model: pineapple },
  { color: 0x4a3550, model: potato },
];

/** Moves every corner of `geo` with fn(p) and works out the shading again. */
function bend(geo, fn) {
  const at = geo.attributes.position;
  const p = new THREE.Vector3();
  for (let i = 0; i < at.count; i++) {
    fn(p.fromBufferAttribute(at, i));
    at.setXYZ(i, p.x, p.y, p.z);
  }
  geo.computeVertexNormals();
  return geo;
}

function burger() {
  const bun = [0xc4691a, 0xffc46a];
  const pieces = [
    paint(lathe([[0.54, -0.62], [0.68, -0.52], [0.7, -0.4], [0.64, -0.3]], 18), 0xb85f16, 0xf2a648),
    paint(lathe([[0.62, -0.33], [0.77, -0.22], [0.77, -0.1], [0.62, 0]], 18), 0x43200f, 0x7a4023),
    paint(put(tube(0.71, 0.71, 0.09, 18, true), 0, 0.12, 0), 0xc92a1c, 0xff5b45),
    paint(lathe([[0.68, 0.14], [0.74, 0.22], [0.73, 0.32], [0.63, 0.47], [0.44, 0.59], [0.22, 0.65], [0, 0.66]], 18), ...bun),
  ];
  // A square of cheese with its corners hanging down, and a frill of lettuce over it.
  const cheese = put(new THREE.BoxGeometry(1.26, 0.06, 1.26, 4, 1, 4), 0, 0.02, 0);
  pieces.push(paint(bend(cheese, (p) => (p.y -= Math.max(0, Math.hypot(p.x, p.z) - 0.66) * 0.95)), 0xff9d12, 0xffd53d));
  const leaf = put(tube(0.84, 0.8, 0.07, 36), 0, 0.09, 0);
  pieces.push(paint(bend(leaf, (p) => {
    const r = Math.hypot(p.x, p.z);
    if (r > 0.5) p.y += Math.sin(Math.atan2(p.z, p.x) * 9) * 0.065;
  }), 0x3f9a22, 0x9be84e));
  for (const [a, r] of [
    [0, 0], [0.4, 0.27], [1.7, 0.29], [2.9, 0.26], [4.2, 0.3], [5.4, 0.27],
    [0.9, 0.5], [2.2, 0.52], [3.5, 0.5], [4.8, 0.52], [6, 0.51],
  ]) {
    const y = 0.665 - r * r * 0.72;
    const [c, d] = [Math.cos(a) * r, Math.sin(a) * r];
    pieces.push(put(paint(ball(0.08, 5, 3), 0xf3d9a0, 0xfff7dc), c, y, d, -d * 1.3, a * 2, -c * 1.3, [1.25, 0.6, 0.8]));
  }
  return merge(pieces);
}

function chilli() {
  // A horn: thick shoulders, then a taper that curls to one side.
  const rows = 12;
  const segs = 12;
  const pos = [];
  const col = [];
  const index = [];
  const top = new THREE.Color(0xff4a26);
  const tip = new THREE.Color(0xb80d1c);
  const c = new THREE.Color();
  for (let j = 0; j <= rows; j++) {
    const t = j / rows;
    const x = 0.62 * t * t - 0.18;
    const y = 0.52 - 1.55 * t + 0.12 * t * t;
    const slope = Math.atan2(1.24 * t, 1.55 - 0.24 * t);
    const r = j === 0 ? 0.2 : j === rows ? 0.015 : 0.41 * Math.pow(1 - t, 0.7) * Math.min(1, 0.72 + t * 3);
    c.copy(top).lerp(tip, t);
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * TAU;
      const u = Math.cos(a) * r;
      pos.push(x + u * Math.cos(slope), y + u * Math.sin(slope), Math.sin(a) * r);
      const shade = 0.82 + 0.18 * Math.cos(a - 2.4); // lit from the inside of the curl
      col.push(c.r * shade, c.g * shade, c.b * shade);
      if (j < rows && i < segs) {
        const o = j * (segs + 1) + i;
        index.push(o, o + 1, o + segs + 1, o + 1, o + segs + 2, o + segs + 1);
      }
    }
  }
  const pod = new THREE.BufferGeometry();
  pod.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  pod.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  pod.setIndex(index);
  pod.computeVertexNormals();
  const cap = bend(put(new THREE.SphereGeometry(0.34, 15, 4, 0, TAU, 0, 1.45), -0.18, 0.43, 0, 0, 0, 0, [1, 0.72, 1]), (p) => {
    const a = Math.atan2(p.z, p.x + 0.18);
    if (p.y < 0.54) p.y -= 0.1 * Math.cos(a * 5);
  });
  return merge([
    pod,
    paint(cap, 0x1f7a2c, 0x62cf45),
    put(paint(tube(0.08, 0.105, 0.26, 8), 0x2b8a30, 0x6bd44a), -0.19, 0.75, 0, 0, 0, 0.12),
    put(paint(tube(0.065, 0.08, 0.22, 8), 0x4fb23c, 0x93e860), -0.28, 0.92, 0, 0, 0, 0.8),
  ]);
}

function jelly() {
  // A fluted pudding: the ribs fade out toward a flat top.
  const flutes = 9;
  const body = bend(lathe([[0.66, -0.42], [0.7, -0.34], [0.66, -0.16], [0.6, 0.04], [0.52, 0.2], [0.4, 0.31], [0.2, 0.35], [0.001, 0.36]], flutes * 4), (p) => {
    const a = Math.atan2(p.z, p.x);
    const deep = 0.14 * Math.min(1, (0.36 - p.y) * 3) * Math.min(1, Math.hypot(p.x, p.z) * 2.2);
    const k = 1 - deep * (0.5 - 0.5 * Math.cos(a * flutes));
    p.x *= k;
    p.z *= k;
  });
  return merge([
    put(paint(lathe([[0.5, -0.06], [0.86, 0.05], [0.9, 0.09], [0.84, 0.09], [0.5, 0]], 22), 0xb9c4d8, 0xffffff), 0, -0.47, 0),
    paint(body, 0xc40f74, 0xff8ad2),
    put(paint(ball(0.24, 10, 5), 0xf2dcd0, 0xfffaf0), 0, 0.4, 0, 0, 0, 0, [1, 0.62, 1]),
    put(paint(ball(0.17, 9, 6), 0xa3051c, 0xff3b3b), 0, 0.62, 0),
    put(paint(tube(0.022, 0.03, 0.26, 5), 0x4c7a24, 0x86b83c), 0.06, 0.85, 0, 0, 0, -0.45),
  ]);
}

function soda() {
  // The label's wave is cut into the rows of the can, so its edges stay crisp without a texture.
  const segs = 20;
  const wave = (a) => Math.sin(a * 2) * 0.13;
  const edge = [() => -0.5, (a) => wave(a) - 0.21, (a) => wave(a) + 0.07, (a) => wave(a) + 0.13, () => 0.44];
  const tint = [[0x0b63c9, 0x1b93f2], [0xffffff, 0xffffff], [0xffc21f, 0xffd23f], [0x1b93f2, 0x55c8ff]];
  const belly = (y) => 0.45 + 0.055 * Math.cos((y / 0.5) * 1.5); // shaken until it bulges
  const pieces = [];
  tint.forEach(([low, high], j) => {
    const pos = [];
    const nor = [];
    const col = [];
    const c0 = new THREE.Color(low);
    const c1 = new THREE.Color(high);
    const push = (a, up) => {
      const y = edge[j + up](a);
      const r = belly(y);
      pos.push(Math.cos(a) * r, y, Math.sin(a) * r);
      nor.push(Math.cos(a), 0, Math.sin(a));
      const c = up ? c1 : c0;
      col.push(c.r, c.g, c.b);
    };
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * TAU;
      const b = ((i + 1) / segs) * TAU;
      push(a, 0), push(a, 1), push(b, 1);
      push(a, 0), push(b, 1), push(b, 0);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    pieces.push(g);
  });
  const metal = [0x8fa0b4, 0xf4f8fc];
  pieces.push(
    paint(lathe([[0.3, -0.64], [0.36, -0.6], [0.45, -0.5]], segs), 0x6f8096, 0xc4d0de),
    paint(lathe([[0.45, 0.44], [0.37, 0.56], [0.39, 0.61], [0.35, 0.63], [0.32, 0.58], [0, 0.58]], segs), ...metal),
    put(paint(ring(0.1, 0.03, 9, 4), ...metal), -0.13, 0.63, 0),
  );
  for (const [a, y, r] of [[0.5, -0.36, 0.055], [1.1, 0.3, 0.06], [2.5, 0.33, 0.045], [3.4, -0.36, 0.06], [4.4, 0.28, 0.055], [5.5, 0.34, 0.045]]) {
    pieces.push(put(paint(ball(r, 6, 4), 0xd8f3ff, 0xffffff), Math.cos(a) * belly(y), y, Math.sin(a) * belly(y), 0, -a, 0, [0.45, 1, 1]));
  }
  // Foam pushing out of the hole and down the side.
  for (const [x, y, z, r] of [
    [0.14, 0.66, 0, 0.2], [0.3, 0.62, 0.14, 0.14], [0.02, 0.67, 0.2, 0.13],
    [0.24, 0.7, -0.17, 0.14], [0.42, 0.5, 0.05, 0.12], [0.49, 0.32, 0.04, 0.085],
  ]) {
    pieces.push(put(paint(ball(r, 8, 5), 0xbfe4f7, 0xffffff), x, y, z));
  }
  return merge(pieces);
}

function pineapple() {
  const H = 0.6;
  const wide = (y) => 0.5 * Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(y) / (H + 0.03), 2.6)));
  const pieces = [put(paint(ball(0.5, 16, 10), 0xa85a0c, 0xd98c1a), 0, -0.2, 0, 0, 0, 0, [0.97, H / 0.5, 0.97])];
  // Rows of blunt spikes, every other row shifted by half a step: the diamond pattern.
  const rows = 6;
  for (let j = 0; j < rows; j++) {
    const y = (((j + 0.5) / rows) * 2 - 1) * H * 0.93;
    const r = wide(y);
    const n = Math.max(5, Math.round((TAU * r) / 0.33));
    for (let i = 0; i < n; i++) {
      const a = ((i + (j % 2) / 2) / n) * TAU;
      const spike = paint(new THREE.ConeGeometry(0.155, 0.17, 4, 1, true), 0xf0a01c, 0xffe866);
      spike.scale(1, 1, 0.92);
      put(spike, 0, 0, 0, 0, 0, -Math.PI / 2 + (y / H) * 0.75); // lean out from the belly
      pieces.push(put(spike, Math.cos(a) * r, y - 0.2, Math.sin(a) * r, 0, -a, 0));
    }
  }
  const leaves = [[6, 1.05, 0.5, 0.36], [6, 0.62, 0.58, 0.42], [4, 0.22, 0.62, 0.48]];
  leaves.forEach(([n, lean, long, y], tier) => {
    for (let i = 0; i < n; i++) {
      const a = ((i + tier * 0.5) / n) * TAU;
      const leaf = put(paint(cone(0.13, long, 4), 0x167a35, tier === 2 ? 0xa6ee58 : 0x6fd64a), 0, long / 2, 0, 0, Math.PI / 4, 0);
      leaf.scale(0.55, 1, 1.15);
      pieces.push(put(put(leaf, 0, 0, 0, 0, 0, -lean), Math.cos(a) * 0.05, y, Math.sin(a) * 0.05, 0, -a, 0));
    }
  });
  return merge(pieces);
}

/** Where the potato's fuse ends, in the model's own frame: sparks come out here. */
export const FUSE = new THREE.Vector3(0.36, 1.02, 0);

function potato() {
  const lumps = bend(ball(0.64, 16, 11), (p) => {
    const k = 1 + 0.07 * Math.sin(p.x * 5.5 + 1) + 0.06 * Math.sin(p.y * 5 + p.z * 4 + 0.6) + 0.05 * Math.cos(p.z * 6 - p.x * 3);
    p.multiplyScalar(k);
    p.y *= 1.08;
    p.z *= 0.9;
    p.x += 0.2 * p.y * p.y - 0.05; // bent like a bean
    p.x *= 1 - p.y * 0.14;
  });
  const ink = 0x2a1a18;
  const pieces = [paint(lumps, 0xc65a22, 0xf0c67e)];
  for (const [x, y, z, r] of [[-0.42, -0.24, 0.35, 0.075], [0.53, 0.02, 0.27, 0.065], [0.31, -0.47, 0.32, 0.07], [-0.28, 0.56, 0.12, 0.07]]) {
    pieces.push(put(paint(ball(r, 6, 4), 0x8a4a20), x, y, z, 0, 0, 0.3, [1.2, 0.6, 1]));
  }
  for (const s of [-1, 1]) {
    pieces.push(
      put(paint(ball(0.2, 10, 7), 0xe8e4ee, 0xffffff), s * 0.215, 0.17, 0.44, 0, 0, 0, [1, 1.15, 0.7]),
      put(paint(ball(0.09, 7, 5), ink), s * 0.19 + 0.02, 0.13, 0.575, 0, 0, 0, [1, 1.1, 0.6]),
      put(paint(box(0.32, 0.085, 0.12), ink), s * 0.24, 0.47, 0.47, 0, 0, s * -0.5), // inner ends up: worried
    );
  }
  // A wide open grimace with a row of clenched teeth.
  pieces.push(
    put(paint(ball(0.2, 12, 6), 0x5a1012, ink), 0, -0.21, 0.5, 0.15, 0, 0, [1.35, 0.72, 0.45]),
    put(paint(box(0.34, 0.075, 0.08), 0xffffff), 0, -0.155, 0.565, 0.1, 0, 0),
    put(paint(ball(0.075, 6, 5), 0x55bff5, 0xc9f1ff), -0.5, 0.42, 0.36, 0, 0, 0, [0.8, 1.35, 0.8]),
  );
  const rope = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.6, 0), new THREE.Vector3(0.02, 0.82, 0), new THREE.Vector3(0.16, 0.98, 0), FUSE]);
  const fuse = new THREE.TubeGeometry(rope, 6, 0.055, 5);
  pieces.push(
    paint(fuse, 0xb8a070, 0xf6e8c4),
    put(paint(tube(0.13, 0.16, 0.12, 8), 0x3b2b2b, 0x6b5148), 0, 0.68, 0),
    put(paint(ball(0.09, 6, 4), 0xff5a10, 0xffe14d), FUSE.x, FUSE.y, FUSE.z),
  );
  return merge(pieces);
}
