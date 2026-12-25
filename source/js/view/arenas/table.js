// The spinning middle of a big round table in a Chinese restaurant, in the evening.

import { THREE, box, merge, paint, put, slab, mats, canvasTexture, clamp, ease } from '../kit.js';
import { TAU, rand, tileOutline, tileLocal, extent } from '../../sim/arenas.js';
import { GO, HZ, WARN } from '../../sim/config.js';

const DEEP = -8; // height of the tablecloth
const EDGE = 27; // radius of the big table round a full-size floor
const LANDS = 0.66 * HZ; // ticks a tile needs from the floor down to the cloth

export const table = {
  look: {
    floor: { side: 0xd8a856, under: 0x3a251e, joint: 'rgba(222,184,120,.5)', thick: 1.3, paint: paintFloor },
    sun: { color: 0xfff0dc, power: 2.15, from: [-6, 14, 3] },
    sky: { above: 0xfff8f0, below: 0xb99a80, power: 1.75 },
    back: { top: 0x1c1013, mid: 0x4b251c, low: 0x22120f },
    fog: null,
    deep: DEEP,
    splash: { kind: 'crumbs', color: 0xffe9c4 },
  },
  build,
  prop,
};

let boil = null; // the bubbles in the pot of the round being played; the pot is made after build()

function prop(kind, spec) {
  const mesh = new THREE.Mesh(PROPS[kind](spec.r), mats().shiny);
  if (kind !== 'pot') return mesh;
  boil = makeBubbles(10, spec.r);
  return new THREE.Group().add(mesh, boil.mesh);
}

function build({ A, world, root, scene, stage }) {
  const { k } = A;
  const low = stage.quality.choice === 'low';
  boil = null;
  // Everything round the floor is modelled standing on y = 0 and for a full-size floor.
  // With fewer players it shrinks with the floor, so the picture stays the same.
  const far = new THREE.Group();
  far.position.y = DEEP;
  far.scale.setScalar(k);
  scene.add(far);

  const live = { x: 1, z: 1 }; // half the size of the floor that is left
  extent(A, world.tick, 0, live);
  const shade = { value: new THREE.Vector4(1.6 * k, 0.2 * k, live.x, 2.6 * k) }; // the floor's shadow: x, z, radius, softness
  const thumps = makeThumps(k);
  const dishes = menu().filter((d) => !low || !d.extra);
  const china = dishMaterial(shade, thumps.uniform);
  const arm = makeArm(china);
  const lanterns = makeLanterns();
  const haze = makeHaze(A, low);
  const arrows = makeArrows(A, stage);
  far.add(makeRoom(), makeCloth(shade, dishes, stage.quality.tex), new THREE.Mesh(serve(dishes), china), arm, lanterns.mesh, haze.mesh);
  root.add(arrows.mesh);

  const down = world.cars.map(() => false); // cars that have reached the cloth
  let before = world.tick;
  let wave = 0; // how far the paw is through its wave
  let glee = 0; // 1 when somebody has just fallen, then less

  return {
    far,
    event(e) {
      if (e.k === 'ko' || e.k === 'over') glee = 1;
    },
    update({ t, dt, tick, env, theta }) {
      extent(A, tick, 0, live);
      shade.value.z = ease(shade.value.z, live.x, 3, dt);

      // The crockery hops when something heavy lands on the table.
      const force = stage.calm ? 0.3 : 1;
      thumps.pass(dt);
      for (let i = 0; i < down.length; i++) {
        const p = stage.pose[i];
        if (!down[i] && p.y < DEEP) thumps.hit(p.x, p.z, 0.6 * world.cars[i].size * force);
        down[i] = p.y < DEEP;
      }
      const c = Math.cos(theta);
      const s = Math.sin(theta);
      for (let i = 0; i < A.tiles.length; i++) {
        const o = A.tiles[i];
        const at = o.fall + LANDS;
        if (before < at && tick >= at) thumps.hit(o.x * c - o.z * s, o.x * s + o.z * c, 0.34 * force);
      }
      before = tick;

      glee = Math.max(0, glee - dt * 0.5);
      wave += dt * (2.6 + 7 * Math.max(glee, env.flipIn));
      arm.rotation.x = 0.28 - 0.42 * Math.cos(wave);

      lanterns.sway(t);
      haze.rise(t, tick, theta);
      boil?.simmer(t);
      arrows.warn(tick, theta, env.flipIn, world.phase < 2); // not round the winner
    },
  };
}

/** What stands where: x, z on the cloth, how it is turned, and r, the size of its shadow. */
function menu() {
  return [
    { x: 0, z: 0, r: 3.4, pieces: foot() },
    // Below the floor on an upright phone, left of it on a wide screen.
    { x: -4.4, z: 15.6, r: 5, turn: 0.2, pieces: dumplingPlate() },
    { x: 3.0, z: 12.2, r: 1.8, pieces: sauceDish(1.8, 0x3a201a, 0x6a3c2b) },
    { x: 4.6, z: 17.6, turn: 1.36, r: 0, pieces: [...chopsticks(12.5, 0.27).map((g) => put(g, 0, 0.72, 0, 0, 0, 0.02)), put(chopstickRest(), 3.8, 0, 0)] },
    { x: 9.1, z: 12.6, r: 2.2, pieces: teacup(BLUE) },
    { x: -16.6, z: 12.6, r: 4, turn: 0.5, pieces: springRolls() },
    { x: 8.7, z: 18.4, r: 1.3, turn: 0.5, pieces: cookie(), extra: true },
    { x: -13.4, z: 20.2, r: 2.4, turn: 2.6, pieces: napkin(0x6f9f94, 0x9cc4b6), extra: true },
    // Above it, or on the right.
    { x: 6.2, z: -18, r: 4.4, turn: 0.4, pieces: soupBowl() },
    { x: CAT.x, z: CAT.z, r: 3.1, turn: CAT.turn, pieces: luckyCat() },
    { x: -18.4, z: -9.6, r: 4.2, turn: 0.3, pieces: prawnPlate() },
    { x: -0.8, z: -18.6, r: 2.2, pieces: teacup(JADE) },
    // Along the top of a wide screen.
    { x: -21.3, z: 1.4, r: 4, turn: 0.1, pieces: fruitPlate() },
    // Under the floor, for when it has gone.
    { x: -3.4, z: 7.4, r: 1.5, pieces: sauceDish(1.5, 0x9c3a28, 0xc4603f) },
    { x: 3.0, z: 7.0, r: 1.3, turn: -0.9, pieces: cookie(), extra: true },
    // Round the table, in the dark.
    { x: 0, z: 0, r: 0, pieces: [130, 166, 202, 238, 274, 310].map((a) => chair((a / 360) * TAU, 32)).flat(), extra: true },
  ];
}

/**
 * Joins the dishes into one geometry. Every vertex also learns where the middle of its dish is, so
 * a dish hops as a whole, and how shiny it is.
 */
function serve(dishes) {
  const all = [];
  const extra = [];
  for (const { x, z, mid = { x, z }, turn = 0, pieces } of dishes) {
    for (const p of pieces) {
      const n = (p.index || p.attributes.position).count;
      for (let i = 0; i < n; i++) extra.push(mid.x, mid.z, p.userData.gloss ?? 0.5);
      all.push(put(p, x, 0, z, 0, turn));
    }
  }
  const geo = merge(all);
  geo.setAttribute('aDish', new THREE.Float32BufferAttribute(extra, 3));
  return geo;
}

function dishMaterial(shade, thumps) {
  const m = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 60, specular: 0x505050 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uShade = shade;
    s.uniforms.uThumps = thumps;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec3 aDish;
        uniform vec4 uShade;
        uniform vec4 uThumps[3];
        varying float vGloss;`)
      .replace('#include <color_vertex>', `#include <color_vertex>
        float lit = smoothstep(uShade.z - uShade.w, uShade.z + uShade.w, distance((modelMatrix * vec4(position, 1.)).xz, uShade.xy));
        vColor.rgb *= mix(vec3(.55, .46, .42), vec3(1.), lit);
        vGloss = aDish.z * lit;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        float hop = 0.;
        for (int i = 0; i < 3; i++) {
          float late = uThumps[i].z - distance(aDish.xy, uThumps[i].xy) * .012;
          if (late > 0.) hop += abs(sin(late * 13.)) * exp(-late * 5.) * uThumps[i].w;
        }
        mvPosition.xyz += mat3(viewMatrix) * vec3(0., hop, 0.);
        gl_Position = projectionMatrix * mvPosition;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGloss;')
      .replace('#include <specularmap_fragment>', 'float specularStrength = vGloss;');
  };
  return m;
}

// ---------------------------------------------------------------- shapes

const tone = new THREE.Color();
const blend = (a, b, k) => new THREE.Color(a).lerp(new THREE.Color(b), k).getHex();

/** `n` results of f(index, angle), the angles spread over a full turn. */
const many = (n, f) => Array.from({ length: n }, (_, i) => f(i, (i / n) * TAU));

/** Remembers how shiny a piece is: 0 is dull, 0.5 painted wood, 1.3 china, 2 wet. */
function gloss(geo, g) {
  geo.userData.gloss = g;
  return geo;
}

/**
 * A surface stretched over a stack of loops (lists of [x, y, z]; a loop of one point is a tip).
 * tints[i] colours the stretch from loop i to loop i + 1: one colour or [from, to]. It can also be
 * a function (loop, point) => colour. `sharp` lists loops with a crease instead of a rounded
 * edge; `open` leaves out the face between the last and the first point, for undersides nobody sees.
 */
function skin(loops, tints, { sharp = [], open = false } = {}) {
  const pos = [];
  const idx = [];
  const tag = []; // for every corner of every triangle: its loop, its point and the stretch it belongs to
  const add = (loop) => {
    for (const p of loop) pos.push(p[0], p[1], p[2]);
    return pos.length / 3 - loop.length;
  };
  const corner = (base, i, j, stretch) => {
    const k = j % loops[i].length;
    idx.push(base + k);
    tag.push(i, k, stretch);
  };
  let at = add(loops[0]);
  for (let i = 1; i < loops.length; i++) {
    const next = add(loops[i]);
    const lo = loops[i - 1].length;
    const hi = loops[i].length;
    for (let j = 0; j < Math.max(lo, hi) - open; j++) {
      if (lo > 1) {
        corner(at, i - 1, j, i - 1);
        corner(next, i, j + 1, i - 1);
        corner(at, i - 1, j + 1, i - 1);
      }
      if (hi > 1) {
        corner(at, i - 1, j, i - 1);
        corner(next, i, j, i - 1);
        corner(next, i, j + 1, i - 1);
      }
    }
    at = sharp.includes(i) ? add(loops[i]) : next;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const col = [];
  for (let i = 0; i < tag.length; i += 3) {
    const t = typeof tints === 'function' ? tints(tag[i], tag[i + 1]) : tints[tag[i + 2]];
    tone.set(Array.isArray(t) ? t[tag[i] - tag[i + 2]] : t).toArray(col, i);
  }
  const out = g.toNonIndexed();
  g.dispose();
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}

const hoop = (r, y, n) => many(n, (i, a) => [Math.cos(a) * r, y, Math.sin(a) * r]);

/** A round piece from a profile of [radius, height], outside upward and then in over the top. */
const turned = (profile, tints, n = 24, opts) => skin(profile.map(([r, y]) => hoop(r, y, r ? n : 1)), tints, opts);

/** A cross-section for swept(). */
const round = (n, flat = 1) => many(n, (i, a) => [Math.cos(a), Math.sin(a) * flat]);

/** Runs a cross-section of [across, up] points (from +across over the top) along `path`, points of [x, y, z, size]. */
function swept(path, section, tints, opts) {
  const t = new THREE.Vector3();
  const side = new THREE.Vector3();
  const up = new THREE.Vector3();
  const last = path.length - 1;
  const loops = path.map(([x, y, z, size], i) => {
    // A tip has size 0. It looks along the whole path, because its neighbour may be in the same place.
    const p = path[size ? Math.max(0, i - 1) : 0];
    const q = path[size ? Math.min(last, i + 1) : last];
    t.set(q[0] - p[0], q[1] - p[1], q[2] - p[2]).normalize();
    // Level to begin with; after that it turns as little as possible.
    if (i) side.addScaledVector(t, -side.dot(t));
    if (!i || side.lengthSq() < 0.01) side.set(-t.z, 0, t.x);
    if (side.lengthSq() < 0.01) side.set(1, 0, 0);
    side.normalize();
    up.crossVectors(side, t);
    if (!size) return [[x, y, z]];
    return section.map(([c, s]) => [x + (side.x * c + up.x * s) * size, y + (side.y * c + up.y * s) * size, z + (side.z * c + up.z * s) * size]);
  });
  return skin(loops, tints, opts);
}

/** Flat coloured shapes facing up: { tint, at: [[x, z], ...] } each, laid on a surface of height y or y(x, z). */
function decals(shapes, y) {
  const pos = [];
  const nor = [];
  const col = [];
  const h = typeof y === 'function' ? y : () => y;
  for (const { tint, at } of shapes) {
    tone.set(tint);
    for (let i = 2; i < at.length; i++) {
      const [a, b, c] = [at[0], at[i - 1], at[i]];
      const turn = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      for (const p of turn > 0 ? [a, c, b] : [a, b, c]) {
        pos.push(p[0], h(p[0], p[1]), p[1]);
        nor.push(0, 1, 0);
        col.push(tone.r, tone.g, tone.b);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

/** Outlines for decals(): a round spot, and a four-cornered leaf at angle a with its middle `out` from the origin. */
const spot = (x, z, r, n = 6, turn = 0) => many(n, (i, a) => [x + Math.cos(a + turn) * r, z + Math.sin(a + turn) * r]);
const leaf = (a, out, len, wide) => [[0, -wide], [len * 0.45, 0], [0, wide], [-len * 0.55, 0]]
  .map(([l, w]) => [Math.cos(a) * (out + l) - Math.sin(a) * w, Math.sin(a) * (out + l) + Math.cos(a) * w]);

/** Something wet, filling an outline. Its light bends like a drop's, so the sun shows as a glint and not as a sheet of white. */
function pool(outline, y, tint, middle = tint) {
  const g = decals(outline.map((p, i) => ({ tint, at: [[0, 0], p, outline[(i + 1) % outline.length]] })), y);
  const { position, normal, color } = g.attributes;
  tone.set(middle);
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const z = position.getZ(i);
    const l = Math.hypot(x, z);
    if (l < 0.001) color.setXYZ(i, tone.r, tone.g, tone.b);
    else normal.setXYZ(i, (x / l) * 0.5, 0.866, (z / l) * 0.5);
  }
  return gloss(g, 2);
}

// ---------------------------------------------------------------- food and crockery
// Each of these returns painted pieces standing on y = 0 at the origin.

const CHINA = 0xe9e5dc;
const DIM = 0xa9a096; // china in its own shade
const BLUE = 0x4a78b8;
const JADE = 0x86b9a2;
const GILT = 0xe2b04f;
const LACQUER = 0xb0534a;

const plate = (r, rim, band, n = 28) => gloss(turned(
  [[r * 0.9, 0.05], [r, 0.52], [r * 0.985, 0.64], [r * 0.93, 0.6], [r * 0.73, 0.36], [r * 0.68, 0.28], [0, 0.24]],
  [[DIM, CHINA], rim, CHINA, [CHINA, 0xdcd6cb], band, [0xd8d2c8, CHINA]], n,
), 1.3);

function dumpling() {
  const along = [[-1, 0], [-0.84, 0.55], [-0.52, 0.88], [-0.26, 1], [0, 1], [0.26, 1], [0.52, 0.88], [0.84, 0.55], [1, 0]];
  const cut = [[0.8, 0], [1, 0.42], [0.55, 0.84], [0.17, 1.06], [-0.17, 1.06], [-0.55, 0.84], [-1, 0.42], [-0.8, 0]]; // across, up
  const loops = along.map(([u, w], i) => {
    const bend = -0.55 * u * u;
    if (!w) return [[u * 1.8, 0.4, bend]];
    const wave = i % 2 ? 0.13 : -0.13; // the pinched edge weaves from side to side
    return cut.map(([a, b], j) => (j === 3 || j === 4
      ? [u * 1.8, b * (0.62 + 0.72 * w), bend + a * 0.8 + wave]
      : [u * 1.8, b * 1.15 * w, bend + a * w * 0.95]));
  });
  const crust = [0xb9783a, 0xdba45c, 0xeccd90, 0xfff0cd, 0xf8e4b8, 0xe9c78a, 0xd9a25a, 0xb9783a];
  return skin(loops, (i, j) => {
    if (loops[i].length === 1) return 0xecc98c;
    return i % 2 && (j === 1 || j === 2) ? blend(crust[j], 0xb9783a, 0.42) : crust[j]; // every other fold darker, which draws the pleats
  }, { open: true });
}

function dumplingPlate() {
  const r = 5;
  const motif = many(14, (i, a) => [
    { tint: BLUE, at: leaf(a, r * 0.835, 0.95, 0.26) },
    { tint: 0x86a9d6, at: leaf(a + TAU / 28, r * 0.835, 0.4, 0.13) },
  ]).flat();
  return [
    plate(r, BLUE, BLUE),
    decals(motif, (x, z) => 0.38 + (Math.hypot(x, z) / r - 0.73) * 1.2),
    ...many(7, (i, a) => put(dumpling(), Math.cos(a) * 2.25, 0.26, Math.sin(a) * 2.25, 0, -a + 0.42, 0)),
  ];
}

// Seen from the end, a handful of noodles side by side.
const HANK = [[1, 0], [0.86, 0.36], [0.68, 0.28], [0.48, 0.62], [0.26, 0.5], [0, 0.78], [-0.26, 0.5], [-0.48, 0.62], [-0.68, 0.28], [-0.86, 0.36], [-1, 0]];
const noodles = (path) => swept(path, HANK, (i, j) => (j % 2 ? 0xfbe6ae : 0xc9964c), { open: true });

const egg = (s) => gloss(turned(
  [[0.62, 0], [0.98, 0.42], [0.96, 0.5], [0.6, 0.5], [0.5, 0.62], [0, 0.72]].map(([r, y]) => [r * s, y * s]),
  [[DIM, 0xf6f0e4], 0xf9f4ea, 0xf9f4ea, 0xeea136, [0xf0a63a, 0xf8c060]], 12,
), 1);

const chives = (places, s = 0.32) => places.map(([x, z], i) => [
  { tint: 0x6aa84f, at: spot(x, z, s, 6, i) },
  { tint: 0xd9e8ae, at: spot(x, z, s * 0.5, 4, i) },
]).flat();

function soupBowl() {
  const nest = many(17, (i) => {
    const a = i * 0.62 + 0.3;
    const r = 2.75 - i * 0.14;
    return [Math.cos(a) * r - 0.95, 2.62 + i * 0.05, Math.sin(a) * r + 0.35, i === 0 || i === 16 ? 0 : 0.78];
  });
  const greens = [0.5, 1.0, 1.55].map((a, i) => {
    const len = 2.4 - i * 0.2;
    const at = (l, w) => [Math.cos(a) * (1.5 + l) - Math.sin(a) * w, Math.sin(a) * (1.5 + l) + Math.cos(a) * w];
    return [
      { tint: 0xdfe8c0, at: [at(0, -0.28), at(len * 0.6, -0.2), at(len * 0.6, 0.2), at(0, 0.28)] },
      { tint: 0x5f9e4f, at: [at(len * 0.45, 0), at(len * 0.6, -0.62), at(len, -0.5), at(len * 1.2, 0), at(len, 0.5), at(len * 0.6, 0.62)] },
    ];
  }).flat();
  return [
    gloss(turned(
      [[2.3, 0], [2.45, 0.5], [3.9, 1.7], [4.75, 3.15], [4.85, 3.6], [4.6, 3.66], [4.3, 2.7]],
      [[0x4f7a69, 0x6f9f8b], [0x5f907c, JADE], [JADE, 0x9ccbb5], GILT, CHINA, [CHINA, 0xc4b9a6]], 26,
    ), 1.3),
    pool(spot(0, 0, 4.36, 26), 2.78, 0xc27f36, 0xdba550),
    noodles(nest),
    put(egg(1.05), 1.75, 2.62, 2.0, 0.18, 0.6, 0, [1.28, 1, 1]),
    put(egg(1.05), -0.5, 2.62, 3.1, 0.18, -0.2, 0, [1.28, 1, 1]),
    decals(greens, (x, z) => 3.0 + 0.16 * Math.sin(x * 2.1 + z)),
    decals(chives([[2.4, -2.9], [1.3, -3.5], [3.4, -1.9], [-3.5, 1.8], [3.7, -0.7], [2.3, -1.6]]), 2.86),
  ];
}

/** A leaf of lettuce to lie on, its edge going in and out between two radii. */
function lettuce(n, wide, narrow) {
  const edge = (i, a) => {
    const r = i % 2 ? wide : narrow;
    return [Math.cos(a) * r, Math.sin(a) * r];
  };
  return [{ tint: 0x93c069, at: many(n, edge) }];
}

function springRolls() {
  const roll = (x, y, z, turn) => put(turned(
    [[0, -2.1], [0.42, -2.1], [0.6, -1.85], [0.66, 0], [0.6, 1.85], [0.42, 2.1], [0, 2.1]],
    [0x8a5a34, 0xb9742f, [0xc9843a, 0xe3a854], [0xe3a854, 0xc9843a], 0xb9742f, 0x8a5a34], 8, { sharp: [1, 5] },
  ), x, y, z, Math.PI / 2, turn, 0);
  return [
    gloss(paint(slab(6.6, 0.5, 5.6, 1.1, 0.12, 3), 0x6c92b4, 0xb4cfe2), 1.2),
    decals([{ tint: 0xdde8ef, at: [[-2.9, -2.4], [2.9, -2.4], [2.9, 2.4], [-2.9, 2.4]] }], 0.51),
    decals(lettuce(10, 2.85, 2.15), (x, z) => 0.64 + 0.1 * Math.sin(x * 3 + z * 2)),
    roll(-1.36, 1.14, 0, 0.05), roll(0, 1.14, 0, -0.04), roll(1.36, 1.14, 0, 0.03),
    roll(-0.66, 2.2, 0.1, -0.06), roll(0.7, 2.2, -0.1, 0.08),
  ];
}

function prawn() {
  const fat = [0, 0.3, 0.44, 0.56, 0.66, 0.74, 0.8, 0.82, 0.76, 0.5, 0]; // from tail to head
  const body = fat.map((f, i) => {
    const a = 0.4 + i * 0.44;
    return [Math.cos(a) * (1.35 + i * 0.03), 0.3 + f * 0.75, Math.sin(a) * (1.35 + i * 0.03), f];
  });
  const tail = [-0.55, 0, 0.55].map((k) => ({ tint: 0xd4573d, at: leaf(-1.0 + k, 0.75, 1.5, 0.3).map(([x, z]) => [x + 1.25, z + 0.45]) }));
  const feeler = (k) => swept([[-0.1, 1.0, -1.5, 0.05], [0.5, 1.5, -2.1 - k, 0.05], [1.5, 1.3, -2.3 - k * 1.6, 0]], round(3), [0xd4573d, 0xe88a68]);
  const eye = (x, y) => put(paint(new THREE.OctahedronGeometry(0.17), 0x2a2226), x, y, -1.8);
  return [
    swept(body, round(7), (i) => (i % 2 ? 0xf8bfa3 : 0xe7855f)),
    decals(tail, (x, z) => 0.33 + 0.2 * Math.hypot(x - 1.25, z - 0.45)),
    feeler(0), feeler(0.7), eye(0.02, 1.25), eye(-0.5, 1.2),
  ];
}

const prawnPlate = () => [
  plate(4.3, GILT, 0xd9b98a, 26),
  decals(lettuce(12, 3.1, 2.4), (x, z) => 0.46 + 0.09 * Math.sin(x * 2.2) * Math.cos(z * 2)),
  ...[[-1.75, 1.3, 2.9], [1.9, 1.2, 1.1], [0, -1.95, 5.2]].map(([x, z, turn]) => prawn().map((g) => put(g, x, 0.2, z, 0, turn, 0))).flat(),
  decals([{ tint: 0xf0cd4e, at: spot(0.2, 0.3, 0.95, 10) }, { tint: 0xfaeaa8, at: spot(0.2, 0.3, 0.76, 10) }], 0.72),
];

const orange = (r) => turned(
  [[0.64, 0.21], [0.93, 0.56], [1, 0.93], [0.91, 1.27], [0.72, 1.53], [0.47, 1.7], [0.2, 1.78], [0, 1.68]].map(([a, b]) => [a * r, b * r]),
  [[0xd07a35, 0xdd8a3e], [0xdd8a3e, 0xe99a4a], [0xe99a4a, 0xf1a654], [0xf1a654, 0xf6b264], [0xf6b264, 0xf9bd74], [0xf9bd74, 0xefa352], 0x7f8a3a], 22,
);

function halfOrange() {
  const wedge = many(9, (i, a) => {
    const at = (b, r) => [Math.cos(a + b) * r, Math.sin(a + b) * r];
    return { tint: i % 2 ? 0xf6b25c : 0xf2a24a, at: [at(0.35, 0.16), at(0.08, 1.24), at(0.35, 1.36), at(0.62, 1.24)] };
  });
  return [
    turned([[0.7, 0], [1.4, 0.55], [1.62, 1.15], [0, 1.15]], [[0xc9702c, 0xe08a38], [0xe08a38, 0xee9c44], 0xfbe6bd], 20, { sharp: [2] }),
    decals(wedge, 1.17),
  ];
}

function fruitPlate() {
  const [x0, z0] = [-0.2, -1.5]; // where the whole one stands
  const leaves = [0.3, 2.3].map((a) => ({ tint: 0x5f9a4c, at: leaf(a, 0.85, 1.7, 0.45).map(([x, z]) => [x + x0, z + z0]) }));
  return [
    plate(4.1, JADE, JADE, 26),
    put(orange(1.62), x0, 0.2, z0),
    decals(leaves, (x, z) => 3.24 - Math.hypot(x - x0, z - z0) * 0.2),
    ...[[-1.55, 1.65, 0.4], [1.75, 1.3, 2.2]].map(([x, z, turn]) => halfOrange().map((g) => put(g, x, 0.35, z, 0.2, turn, 0.2))).flat(),
  ];
}

const sauceDish = (r, tint, middle) => [
  gloss(turned(
    [[r * 0.7, 0], [r, 0.62], [r * 0.97, 0.74], [r * 0.86, 0.68], [r * 0.74, 0.44]],
    [[DIM, CHINA], BLUE, CHINA, [CHINA, 0xcfc8bc]], 18,
  ), 1.3),
  pool(spot(0, 0, r * 0.76, 14), 0.47, tint, middle),
];

const teacup = (tint) => [
  gloss(turned([[1.9, 0.05], [2.3, 0.3], [2.2, 0.38], [1.0, 0.2]], [[DIM, CHINA], tint, CHINA], 18), 1.2),
  gloss(turned(
    [[0.7, 0.2], [1.12, 0.75], [1.42, 1.75], [1.5, 2.3], [1.36, 2.32], [1.22, 1.7]],
    [[DIM, CHINA], tint, CHINA, tint, [CHINA, 0xcfc8bc]], 16,
  ), 1.4),
  pool(spot(0, 0, 1.27, 12), 1.85, 0xa8842f, 0xcfae4c),
];

function chopsticks(length, thick) {
  const [a, b] = [-length / 2, length / 2];
  const stick = (z, turn) => gloss(put(swept(
    [[a, 0, 0, 0], [a, 0, 0, thick], [a * 0.8, 0, 0, thick], [a * 0.72, 0, 0, thick], [b, 0, 0, thick * 0.55], [b, 0, 0, 0]],
    round(4), [GILT, GILT, 0xe9d6a8, [0x8f3f38, LACQUER], LACQUER], { sharp: [1, 4] },
  ), 0, 0, z, 0, turn, 0), 1);
  return [stick(-thick * 1.5, 0.02), stick(thick * 1.5, -0.03)];
}

const chopstickRest = () => gloss(swept(
  [[0, 0.24, -1.3, 0], [0, 0.32, -1.1, 0.38], [0, 0.2, 0, 0.26], [0, 0.32, 1.1, 0.38], [0, 0.24, 1.3, 0]],
  round(6), [BLUE, CHINA, CHINA, BLUE],
), 1.3);

/** A napkin folded like a fan. */
function napkin(low, high) {
  const n = 18;
  const hem = Array.from({ length: n + 1 }, (_, i) => {
    const a = 1.25 - (i / n) * 2.5;
    return [Math.sin(a) * 4.1, i % 2 ? 0.9 : 0.06, -Math.cos(a) * 4.1];
  });
  return [
    gloss(skin([[[0, 0.35, 1.2]], hem], (i, j) => (i && j % 2 ? high : low), { open: true }), 0.1),
    gloss(turned([[0.5, 0], [0.75, 0.35], [0.5, 0.7], [0, 0.74]], [GILT, GILT, 0xf0cc7c], 10), 1.2),
  ];
}

/** A fortune cookie: two round pockets either side of a crease, tips nearly touching, the slip of paper hanging out. */
function cookie() {
  const half = [
    [-0.36, 1.24, 0], [-0.74, 1.08, 0.3], [-1.08, 0.7, 0.58], [-1.2, 0.16, 0.8], [-1.0, -0.34, 0.88], [-0.56, -0.62, 0.76], [0, -0.5, 0.44],
  ].map(([x, z, r]) => [x, 0.12 + r * 0.82, z, r]);
  const other = half.slice(0, -1).reverse().map(([x, ...rest]) => [-x, ...rest]);
  const bake = (i, j) => {
    const up = Math.sin((j / 8) * TAU);
    return blend(0xa9682f, 0xf8d592, i === 6 ? 0.32 + 0.3 * up : 0.5 + 0.48 * up); // darker in the crease
  };
  const slip = [
    { tint: 0xf6f1e4, at: [[-0.24, 0.1], [0.24, 0.1], [0.62, 2.9], [0.14, 2.95]] },
    { tint: 0xc9807a, at: [[0.14, 1.45], [0.27, 1.44], [0.4, 2.5], [0.27, 2.51]] },
  ];
  return [gloss(swept([...half, ...other], round(8, 0.92), bake), 0.4), decals(slip, (x, z) => 0.62 - z * 0.1)];
}

/** The turntable's foot, glazed, all that is left standing under the last piece of floor. */
const foot = () => [gloss(turned(
  [[3.3, 0], [3.45, 0.28], [3.35, 0.5], [3.0, 0.78], [2.0, 1.2], [1.35, 2.3], [1.35, 2.55], [1.15, 3.8], [1.45, 5], [2.1, 5.9], [2.2, 6.6]],
  [0x3f6f5f, GILT, [0x6fae98, 0x5f9a86], [0x5f9a86, 0x4c8573], [0x4c8573, 0x6aa691], GILT, [0x6aa691, 0x5c9582], [0x5c9582, 0x4a7f6d], 0x3f6f5f, GILT], 24,
), 1.6)];

// ---------------------------------------------------------------- the lucky cat

const FUR = [0xbd8630, 0xe6b34a, 0xf7d27c]; // gold, from the shade to the light
const CAT = { x: -8.7, z: -16.3, turn: 0.72, shoulder: [-2.1, 3.6, 0.6] };

function luckyCat() {
  const oval = (x, y) => 2.28 * Math.sqrt(Math.max(0, 1 - (x / 2.66) ** 2 - (y / 1.95) ** 2)); // depth of the face
  const onFace = (pts, thick, tint) => swept(pts.map(([x, y, k = 1]) => [x, y, oval(x, y) + 0.02, thick * k]), round(3), pts.slice(1).map(() => tint));
  const head = turned(
    [[0, -1.95], [1.25, -1.72], [2.12, -0.95], [2.36, 0], [2.12, 0.95], [1.25, 1.72], [0, 1.95]],
    [FUR[0], [FUR[0], FUR[1]], FUR[1], [FUR[1], FUR[2]], FUR[2], FUR[2]], 14,
  );
  const sides = [-1, 1].map((s) => [
    // the ear and its inside
    swept(
      [[s * 1.3, 0.9, 0, 1.12], [s * 1.62, 1.95, -0.05, 0.74], [s * 1.8, 2.55, -0.1, 0.3], [s * 1.84, 2.7, -0.1, 0]],
      round(5, 0.6), [FUR[1], FUR[2], FUR[2]],
    ),
    swept([[s * 1.42, 1.35, 0.52, 0.62], [s * 1.74, 2.4, 0.32, 0]], round(3, 0.4), [0xe08a7c]),
    // a smiling eye, half the mouth, two whiskers and a cheek
    onFace(many(5, (i) => [s * 0.98 + (i / 2 - 1) * 0.46, 0.02 + 0.38 * (1 - (i / 2 - 1) ** 2)]), 0.13, 0x4b2b1f),
    onFace([[0, -0.52], [s * 0.2, -0.72], [s * 0.45, -0.7], [s * 0.62, -0.52]], 0.07, 0x4b2b1f),
    onFace([[s * 1.35, -0.42, 1], [s * 1.9, -0.36, 0.8], [s * 2.3, -0.3, 0]], 0.06, 0x7a4d26),
    onFace([[s * 1.3, -0.75, 1], [s * 1.8, -0.82, 0.8], [s * 2.15, -0.86, 0]], 0.06, 0x7a4d26),
    put(turned([[0.36, 0], [0, 0.1]], [0xf0a08a], 8), s * 1.62, -0.3, oval(1.62, -0.3) - 0.04, 1.35, 0, -s * 0.62),
  ]).flat();
  const face = [
    put(head, 0, 0, 0, 0, 0, 0, [1.13, 1, 0.97]),
    ...sides,
    put(paint(new THREE.OctahedronGeometry(0.2), 0xd8705f), 0, -0.4, oval(0, -0.4) + 0.04, 0, 0, 0, [1.2, 0.8, 0.7]),
  ].map((g) => put(g, 0, 6.25, 0.45, -0.34)); // looks up at the players
  const feet = [-1, 1].map((s) => put(
    turned([[0.75, 0], [0.92, 0.35], [0.66, 0.78], [0, 0.95]], [FUR[0], [FUR[1], FUR[2]], FUR[2]], 8),
    s * 1.35, 0.85, 2.0, 0, 0, 0, [1, 1, 1.35],
  ));
  // The coin it holds, with a shop's stamp on it.
  const coin = [
    turned([[0.98, 0], [0.98, 0.2], [0.8, 0.26], [0, 0.26]], [FUR[1], GILT, 0xf7dd92], 12, { sharp: [1] }),
    decals([-0.35, 0, 0.35].map((z) => ({ tint: 0xb27c2a, at: [[-0.4, z - 0.07], [0.4, z - 0.07], [0.4, z + 0.07], [-0.4, z + 0.07]] })), 0.28),
  ].map((g) => put(g, 0, 2.05, 2.45, 1.15, 0, 0, [0.92, 1, 1.35]));
  return [
    // cushion, body, collar and bell
    turned([[2.9, 0], [3.25, 0.4], [2.95, 0.85], [0, 0.95]], [[0x8f3a35, 0xb84d45], [0xb84d45, 0xc9635a], 0xb84d45], 20),
    turned([[2.15, 0.8], [2.62, 1.6], [2.5, 2.7], [2.0, 3.8], [1.6, 4.6]], [[FUR[0], FUR[1]], FUR[1], [FUR[1], FUR[2]], FUR[1]], 14),
    turned([[1.7, 4.0], [2.05, 4.3], [1.75, 4.6]], [0xb84d45, 0xd0665a], 14),
    put(turned([[0, -0.5], [0.44, -0.24], [0.48, 0.1], [0.3, 0.4], [0, 0.48]], [0x8a6222, 0xf3cf6e, 0xf3cf6e, 0xfbe39a], 8), 0, 3.95, 2.15),
    ...feet,
    swept([[1.9, 3.5, 0.8, 0.6], [1.85, 2.7, 1.8, 0.6], [1.25, 2.35, 2.55, 0.52], [0.8, 2.4, 2.75, 0]], round(6), [FUR[1], FUR[1], FUR[2]]),
    ...coin,
    ...face,
  ].map((g) => gloss(g, 1));
}

/** The arm it waves, from the shoulder up. Turning it about x waves it. */
function makeArm(china) {
  const limb = swept(
    [[0.3, -0.4, -0.2, 0.55], [-0.5, 0.8, 0, 0.72], [-1.1, 2.2, 0.05, 0.68], [-1.35, 3.5, 0.15, 1.0], [-1.4, 4.4, 0.4, 0.86], [-1.4, 4.95, 0.6, 0]],
    round(8), [FUR[1], [FUR[1], FUR[2]], FUR[2], FUR[2], FUR[2]],
  );
  const pads = [[-1.35, 3.5, 1.14, 0.44], [-1.9, 4.2, 1.1, 0.22], [-1.37, 4.5, 1.24, 0.22], [-0.84, 4.2, 1.1, 0.22]]
    .map(([x, y, z, r]) => put(turned([[r, 0], [0, r * 0.4]], [0xe08a7c], 7), x, y, z, 1.25));
  const arm = new THREE.Mesh(serve([{ x: 0, z: 0, mid: CAT, pieces: [limb, ...pads].map((g) => gloss(g, 1)) }]), china);
  const [x, y, z] = CAT.shoulder;
  const c = Math.cos(CAT.turn);
  const s = Math.sin(CAT.turn);
  arm.position.set(CAT.x + x * c + z * s, y, CAT.z - x * s + z * c);
  arm.rotation.order = 'YXZ';
  arm.rotation.y = CAT.turn;
  return arm;
}

// ---------------------------------------------------------------- the room

/** A high-backed chair, its seat under the table's edge and its front toward the origin at distance r. */
function chair(a, r) {
  const wood = [0x24100f, 0x55281f];
  const posts = [-1, 1].map((s) => swept(
    [[s * 4.9, -17, -1, 0.55], [s * 5.1, -4, 0, 0.55], [s * 5.3, 5.2, 1.3, 0.5], [s * 5.3, 5.2, 1.3, 0]],
    round(5), [0x1c0d0c, wood, wood[1]],
  ));
  const rail = swept(
    [[-7.2, 5.0, 0.6, 0], [-6.8, 5.0, 0.7, 0.55], [-3.4, 5.6, 1.7, 0.7], [0, 6.2, 2.0, 0.85], [3.4, 5.6, 1.7, 0.7], [6.8, 5.0, 0.7, 0.55], [7.2, 5.0, 0.6, 0]],
    round(5), many(6, () => 0x6b3426),
  );
  const back = skin(
    [[[-2.3, -9, 0.6], [2.3, -9, 0.6]], [[-2.2, -2, -0.2], [2.2, -2, -0.2]], [[-2.6, 5.8, 1.7], [2.6, 5.8, 1.7]]],
    [[0x1c0d0c, 0x43201b], [0x43201b, 0x7a4030]], { open: true },
  );
  const badge = put(turned([[1.55, 0], [1.4, 0.12], [0.95, 0.12], [0.85, 0]], [0xc08a48, 0xd9a658, 0x8a5a30], 10), 0, 3.5, 1.35, 1.35);
  const seat = put(paint(box(12, 1.6, 10), 0x2a1010, 0x6f2c28), 0, -9.6, -5.4);
  return [...posts, rail, back, badge, seat].map((g) => gloss(put(g, Math.cos(a) * r, 0, Math.sin(a) * r, 0, -a + Math.PI / 2, 0), 0.25));
}

/** A red paper lantern, lit from inside, its middle at the origin. */
function lantern() {
  const heat = [0xb52a1c, 0xe8452a, 0xff7a3c, 0xe04028, 0x9c221c];
  const rib = [0x8f1d17, 0xb92f20, 0xd8512c, 0xb02a1f, 0x7a1815];
  return merge([
    skin([[0.85, -1.7], [2.0, -0.95], [2.3, 0.05], [1.8, 1.1], [0.85, 1.65]].map(([r, y]) => hoop(r, y, 10)), (i, j) => (j % 2 ? rib : heat)[i]),
    turned([[0.9, 1.55], [0.85, 2.0], [0.06, 2.05], [0.06, 14]], [0xe0b050, 0xc99a40, 0x2a1210], 5),
    turned([[0, -4.1], [0.34, -3.7], [0.2, -2.2], [0.9, -2.05], [0.85, -1.6]], [0xa32820, [0xa32820, 0xd8512c], 0xc99a40, 0xe0b050], 5),
  ]);
}

// Lanterns on the sides the low shots look at: x, y, z, size. On the left of the room they hang
// lower, because a sideways screen shows less above the table.
const LAMPS = [
  [-50, 3.6, 24, 1], [-56, 1.5, 9, 1.05], [-50, 4.4, -7, 1], [-55, 3, -24, 1.1], [-40, 7, -34, 1],
  [-27, 8.4, -44, 1.1], [-12, 5.5, -48, 1], [3, 9.6, -46, 1.15], [18, 6.4, -47, 1],
];

function makeLanterns() {
  const mesh = new THREE.InstancedMesh(lantern(), mats().glow, LAMPS.length);
  mesh.frustumCulled = false;
  const m = new THREE.Matrix4();
  const turn = new THREE.Matrix4();
  const e = new THREE.Euler();
  return {
    mesh,
    sway(t) {
      for (let i = 0; i < LAMPS.length; i++) {
        const o = LAMPS[i];
        m.makeScale(o[3], o[3], o[3]).multiply(turn.makeRotationFromEuler(e.set(Math.sin(t * 0.8 + i * 1.7) * 0.05, i, Math.sin(t * 0.63 + i * 2.3) * 0.05)));
        mesh.setMatrixAt(i, m.setPosition(o[0], o[1], o[2]));
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

// Lamps far behind, out of focus: x, y, z, size, colour, strength. Strings of small ones, and a few big ones in between.
const GLOWS = many(28, (i) => {
  const r = rand(i * 31 + 5);
  const big = i % 4 === 0;
  const a = ((124 + i * 7 + r() * 3) / 180) * Math.PI;
  const out = 50 + r() * 8;
  return [
    Math.cos(a) * out, big ? r() * 12 - 5 : 7.6 - 1.7 * Math.abs(Math.sin(i * 0.8)), Math.sin(a) * out,
    big ? 1.5 + r() * 1.4 : 0.5 + r() * 0.3, [0xff8a3c, 0xffb35c, 0xffa050, 0xffc878][i % 4], big ? 0.2 + r() * 0.2 : 0.75,
  ];
});

const WALL = 66; // how far away the wall stands
const PANEL = (WALL * TAU) / 22.5; // width of one window with its share of the wall

/**
 * The far side of the room, a curved wall of windows with light behind them, and the floor in front of it.
 * The picture is small on purpose: stretched this far it goes soft, as if it were out of focus.
 */
function makeRoom() {
  const map = canvasTexture(256, 256, paintRoom);
  map.wrapS = THREE.RepeatWrapping;
  const n = 30;
  const rows = [[WALL, 14, 1], [WALL, -20, 0.2], [30, -20, 0]]; // radius, height, place in the picture
  const pos = [];
  const uv = [];
  const idx = [];
  rows.forEach(([r, y, v], j) => {
    for (let i = 0; i <= n; i++) {
      const a = ((96 + i * 8) / 180) * Math.PI;
      pos.push(Math.cos(a) * r, y, Math.sin(a) * r);
      uv.push(i / 4, v);
      const at = j * (n + 1) + i;
      if (j < rows.length - 1 && i < n) idx.push(at, at + n + 1, at + n + 2, at, at + n + 2, at + 1);
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map }));
}

/** Two windows side by side, a round one and a pair of doors. Units are world units, y down from the cloth. The floor is squeezed into the strip below. */
function paintRoom(ctx, w, h) {
  const ink = '#35150f';
  const glow = (x, y, r, color) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(190,100,45,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  };
  const block = (color, x, y, wide, high) => {
    ctx.fillStyle = color;
    ctx.fillRect(x - wide / 2, y, wide, high);
  };
  const line = (...pts) => {
    ctx.beginPath();
    for (let i = 0; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
    ctx.stroke();
  };
  ctx.scale(w / 2 / PANEL, (h * 0.8) / 34);
  ctx.translate(PANEL / 2, 14);
  const wall = ctx.createLinearGradient(0, -14, 0, 20);
  wall.addColorStop(0, '#27110f');
  wall.addColorStop(0.5, '#43201a');
  wall.addColorStop(1, '#210f0d');
  block(wall, PANEL / 2, -14, PANEL * 2, 34);
  glow(0, -2.5, 11, 'rgba(214,124,58,.42)');
  glow(PANEL, -1, 12, 'rgba(214,124,58,.36)');
  block('#2b120e', PANEL / 2, 7, PANEL * 2, 13);
  block('#6a3020', PANEL / 2, 6.4, PANEL * 2, 0.7);

  // The round window.
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, -2.5, 6, 0, TAU);
  ctx.fillStyle = '#a65c2d';
  ctx.fill();
  ctx.clip();
  glow(0, -3.5, 7, 'rgba(236,166,92,.9)');
  ctx.strokeStyle = ink;
  ctx.lineWidth = 0.55;
  for (const s of [-1, 1]) {
    line(s * 2.2, -9, s * 2.2, 4);
    line(-7, -2.5 + s * 2.2, 7, -2.5 + s * 2.2);
    line(s * 4.3, -9, s * 4.3, 4);
    line(-7, -2.5 + s * 4.3, 7, -2.5 + s * 4.3);
  }
  ctx.restore();
  ctx.lineWidth = 1;
  ctx.strokeStyle = '#7a3522';
  ctx.beginPath();
  ctx.arc(0, -2.5, 6.2, 0, TAU);
  ctx.stroke();

  // The doors: lattice above, wood below.
  for (const s of [-1, 1]) {
    const x = PANEL + s * 3.3;
    block('#7a3522', x, -9.4, 6.6, 30);
    block('#a05629', x, -8.6, 5.2, 13);
    glow(x, -4, 6, 'rgba(236,166,92,.75)');
    block('#54241a', x, 6, 5.2, 13);
    ctx.lineWidth = 0.5;
    ctx.strokeStyle = ink;
    for (const u of [-1.3, 0, 1.3]) line(x + u, -8.6, x + u, 4.4);
    for (let y = -6.4; y < 4; y += 2.2) line(x - 2.6, y, x + 2.6, y);
  }
  // Red pillars in between, lit from one side.
  for (const x of [-PANEL / 2, PANEL / 2, PANEL * 1.5]) {
    block('#5e1d17', x, -14, 2.2, 34);
    block('#8a3024', x - 0.3, -14, 0.8, 34);
  }
  // The floor: a dark carpet with a border, and the light that falls in through the windows.
  block('#2a1110', PANEL / 2, 20, PANEL * 2, 9);
  for (const x of [0, PANEL]) glow(x, 20.5, 8, 'rgba(205,112,52,.34)');
  ctx.lineWidth = 0.22;
  ctx.strokeStyle = 'rgba(214,150,80,.5)';
  for (const y of [21.6, 23.2]) line(-PANEL, y, PANEL * 2, y);
}

// ---------------------------------------------------------------- what stands on the floor
// All of it stands on a padded coaster as wide as the thing cars bump into.

const coaster = (r, low, high) => turned([[r * 0.95, 0], [r, 0.14], [r, 0.36], [r * 0.93, 0.48], [r * 0.4, 0.48]], [low, [low, high], high, high], 22);

/** A pot with a wall down the middle: hot red soup on one side, mild white on the other. */
function hotPot(r) {
  const y = 1.3; // height of the soup
  const w = r * 0.86; // and how far it reaches
  const steel = [0x59636f, 0x8b96a1, 0xc3ccd3, 0xe6ebee];
  // The wall follows an S made of two half circles.
  const wall = Array.from({ length: 15 }, (_, i) => {
    const k = i / 7 - 1;
    const a = (k < 0 ? k + 1 : k) * Math.PI;
    return k < 0 ? [-w / 2 - (Math.cos(a) * w) / 2, (Math.sin(a) * w) / 2] : [w / 2 - (Math.cos(a) * w) / 2, (-Math.sin(a) * w) / 2];
  });
  const rim = (from) => Array.from({ length: 13 }, (_, i) => [Math.cos(from + (i / 12) * Math.PI) * w, Math.sin(from + (i / 12) * Math.PI) * w]);
  const soup = (outline, low, high) => {
    const flat = new THREE.ShapeGeometry(new THREE.Shape(outline.map(([a, b]) => new THREE.Vector2(a, -b)))).rotateX(-Math.PI / 2).translate(0, y, 0);
    const { position, normal, color } = paint(flat, low).attributes;
    tone.set(high);
    for (let i = 0; i < position.count; i++) {
      const [x, z] = [position.getX(i), position.getZ(i)];
      normal.setXYZ(i, x * 0.4, 0.9, z * 0.4);
      if (Math.hypot(x, z) < w * 0.7) color.setXYZ(i, tone.r, tone.g, tone.b);
    }
    return flat;
  };
  // What swims in it: x, z, size, colour, corners.
  const bits = [
    [0.1, 0.62, 0.1, 0x7f1f1a], [-0.32, 0.5, 0.09, 0xe0764a], [0.45, 0.42, 0.13, 0xe0764a],
    [-0.1, 0.4, 0.07, 0x7f1f1a], [0.62, 0.22, 0.08, 0x7f1f1a], [0.3, 0.66, 0.07, 0xe9a45a],
    [-0.2, -0.6, 0.12, 0x6aa84f, 6], [0.3, -0.5, 0.1, 0x6aa84f, 6], [-0.55, -0.3, 0.11, 0xc65a3e, 6],
    [0.05, -0.36, 0.09, 0xc65a3e, 6], [0.5, -0.32, 0.09, 0x6aa84f, 6],
  ].map(([x, z, s, tint, n = 5]) => ({ tint, at: spot(x * r, z * r, s, n, x * 9) }));
  const grip = (a) => put(swept(
    [[r * 0.88, 1.12, -0.36, 0.075], [r * 0.985, 1.12, -0.26, 0.085], [r * 0.985, 1.12, 0.26, 0.085], [r * 0.88, 1.12, 0.36, 0.075]],
    round(5), [0x59636f, 0x3c4550, 0x59636f],
  ), 0, 0, 0, 0, a, 0);
  return merge([
    coaster(r, 0x3c4550, 0x77828d),
    turned(
      [[r * 0.8, 0.44], [r * 0.9, 0.62], [r * 0.9, 1.3], [r * 0.985, 1.5], [r * 0.985, 1.6], [r * 0.88, 1.6], [r * 0.85, y - 0.05]],
      [[steel[0], steel[1]], [steel[1], steel[2]], [steel[1], steel[2]], steel[3], steel[3], [steel[2], steel[0]]], 26, { sharp: [1, 4, 5] },
    ),
    soup([...wall, ...rim(0)], 0xa83a28, 0xc4543a),
    soup([...wall.slice().reverse(), ...rim(Math.PI)], 0xd9c39a, 0xf3e8cd),
    swept(wall.map(([x, z]) => [x, y, z, 1]), [[0.05, 0], [0.05, 0.27], [-0.05, 0.27], [-0.05, 0]], wall.slice(1).map(() => steel[3]), { open: true }),
    decals(bits, y + 0.015),
    grip(0), grip(Math.PI),
  ]);
}

function bun(r) {
  const rows = [[0.8, 0], [1, 0.36], [0.92, 0.66], [0.55, 0.95], [0.2, 1.02], [0, 0.9]];
  const loops = rows.map(([k, y], i) => many(k ? 14 : 1, (j, a) => {
    const q = r * k * (1 + (j % 2 ? -0.045 : 0.03) * i);
    return [Math.cos(a + i * 0.2) * q, y * r, Math.sin(a + i * 0.2) * q]; // the pleats twist into a knot on top
  }));
  return skin(loops, (i, j) => {
    if (i === 0) return 0xc9b390;
    return j % 2 && i > 1 ? 0xe0cba8 : 0xfbf3e2;
  });
}

function steamer(r) {
  const cane = [0x8a5f30, 0xb98848, 0xdfb673, 0xf0d195];
  // A hoop of cane below and above, and slats between them.
  const tier = (y, h) => skin(
    [[0.94, 0], [1, 0.05], [1, 0.17], [0.95, 0.19], [0.95, h - 0.17], [1, h - 0.15], [1, h - 0.02], [0.95, h]].map(([q, v]) => hoop(r * q, y + v, 22)),
    (i, j) => {
      if (i === 3 || i === 4) return j % 2 ? cane[1] : cane[2];
      return i < 3 ? cane[1] : cane[3];
    }, { sharp: [3, 4] },
  );
  return merge([
    tier(0, 0.62), tier(0.6, 0.62),
    turned([[r * 0.95, 1.22], [r * 0.84, 1.22], [r * 0.82, 0.98], [0, 0.98]], [cane[3], [cane[2], cane[0]], [0xcbb88f, 0xe6d8b6]], 22, { sharp: [1, 2] }),
    ...many(3, (i, a) => put(bun(r * 0.4), Math.cos(a + 0.4) * r * 0.42, 0.98, Math.sin(a + 0.4) * r * 0.42, 0, i * 1.3)),
  ]);
}

function teapot(r) {
  const b = r * 0.7;
  const body = [[b * 0.62, 0.46], [b * 0.92, 0.7], [b * 1.02, 1.0], [b * 0.9, 1.3], [b * 0.6, 1.5], [b * 0.52, 1.54]];
  const lid = [[b * 0.56, 1.52], [b * 0.5, 1.62], [b * 0.2, 1.74], [b * 0.1, 1.78], [b * 0.2, 1.9], [b * 0.12, 2.0], [0, 2.02]];
  const pattern = many(8, (i, a) => {
    const at = (da, k) => {
      const q = b * (1.045 - 0.085 * k * k); // a hair outside the belly
      return [Math.cos(a + da) * q, 1.0 + k * 0.24, Math.sin(a + da) * q];
    };
    return skin([[at(0, -1)], [at(-0.2, 0), at(0, 0.1), at(0.2, 0)], [at(0, 1)]], [BLUE, 0x7ba3d6], { open: true });
  });
  const spout = swept(
    [[b * 0.7, 0.85, 0, 0.2], [b * 1.12, 0.98, 0, 0.15], [b * 1.26, 1.28, 0, 0.115], [r * 0.985, 1.5, 0, 0.12], [r * 0.985, 1.5, 0, 0]],
    round(8), [CHINA, CHINA, [CHINA, BLUE], 0x3a3440], { sharp: [3] },
  );
  const handle = swept(
    [
      [-b * 0.8, 1.32, 0, 0.09], [-b * 1.12, 1.44, 0, 0.09], [-r * 0.96, 1.3, 0, 0.095],
      [-r * 0.96, 1.02, 0, 0.095], [-b * 1.2, 0.8, 0, 0.09], [-b * 0.86, 0.76, 0, 0.09],
    ],
    round(6), [BLUE, CHINA, CHINA, CHINA, BLUE],
  );
  return merge([
    coaster(r, 0x9a7440, 0xe0bd7d),
    turned(body, [[DIM, CHINA], CHINA, CHINA, CHINA, BLUE], 20), ...pattern,
    turned(lid, [BLUE, CHINA, BLUE, CHINA, BLUE, BLUE], 14),
    spout, handle,
  ]);
}

function noodleBowl(r) {
  const nest = many(12, (i) => {
    const a = i * 0.72;
    const q = r * (0.5 - i * 0.03);
    return [Math.cos(a) * q - r * 0.08, 0.92 + i * 0.016, Math.sin(a) * q + r * 0.05, i === 0 || i === 11 ? 0 : r * 0.23];
  });
  return merge([
    coaster(r, 0x3f6f5f, 0x86b9a2),
    turned(
      [[r * 0.46, 0.46], [r * 0.5, 0.56], [r * 0.86, 0.86], [r * 0.95, 1.14], [r * 0.95, 1.24], [r * 0.86, 1.24], [r * 0.8, 0.94]],
      [CHINA, [DIM, CHINA], BLUE, CHINA, GILT, [CHINA, 0xc4b9a6]], 22, { sharp: [4, 5] },
    ),
    pool(spot(0, 0, r * 0.82, 16), 0.96, 0xb9742f, 0xd79c48),
    noodles(nest),
    put(egg(r * 0.27), r * 0.34, 0.92, r * 0.42, 0.2, 0.5, 0, [1.25, 1, 1]),
    decals(chives([[-0.5, 0.42], [-0.6, 0.05], [0.62, -0.05], [0.12, 0.66]].map(([x, z]) => [x * r, z * r]), 0.075), 1.02),
    // Resting on the rim, never standing in the food.
    ...chopsticks(r * 1.86, 0.065).map((g) => put(g, 0, 1.29, -r * 0.34, 0, 0.14, 0)),
  ]);
}

const PROPS = { pot: hotPot, steamer, teapot, bowl: noodleBowl };

// ---------------------------------------------------------------- the floor

const WOOD = ['#5e483f', '#533f38'];
const GOLD = '222,184,120';
const CREAM = '240,218,182';

const hoopLine = (ctx, r, width, color) => {
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.stroke();
};

/** Runs `draw` at `n` places round a circle, the first at angle `from`, with x along the circle and y pointing at the middle. */
function around(ctx, n, r, from, draw) {
  for (let i = 0; i < n; i++) {
    ctx.save();
    ctx.rotate(from + (i / n) * TAU + Math.PI / 2);
    ctx.translate(0, -r);
    draw(i);
    ctx.restore();
  }
}

function paintFloor(ctx, A) {
  const R = A.ax;
  const r = rand(11);
  // Every tile is its own piece of veneer. The grain runs round one ring and outward on the next,
  // in streaks that keep inside the tile: clipping them instead would take most of the loading time.
  for (const t of A.tiles) {
    ctx.beginPath();
    for (const p of tileOutline(A, t, 0.05)) ctx.lineTo(p[0], p[1]);
    ctx.fillStyle = WOOD[(t.i - A.first[t.ring]) % 2];
    ctx.fill();
    const deep = t.r1 - t.r0;
    const wide = t.a1 - t.a0;
    for (let i = 0; i < 26; i++) {
      ctx.strokeStyle = r() < 0.6 ? `rgba(28,16,14,${0.06 + r() * 0.12})` : `rgba(214,170,130,${0.03 + r() * 0.05})`;
      ctx.lineWidth = 0.03 + r() * 0.1;
      const from = r() * r() * 0.6;
      const to = 1 - r() * r() * 0.6;
      const at = 0.02 + r() * 0.96;
      ctx.beginPath();
      if (t.ring % 2) {
        const a = t.a0 + wide * at;
        ctx.moveTo(Math.cos(a) * (t.r0 + deep * from) * R, Math.sin(a) * (t.r0 + deep * from) * R);
        ctx.lineTo(Math.cos(a) * (t.r0 + deep * to) * R, Math.sin(a) * (t.r0 + deep * to) * R);
      } else ctx.arc(0, 0, (t.r0 + deep * at) * R, t.a0 + wide * from, t.a0 + wide * to);
      ctx.stroke();
    }
  }
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Every ring has its own pattern and its own gold line inside the edge, so the floor looks
  // finished whichever ring is the last one left. Each tile carries one or two whole motifs,
  // because a motif cut in half would show when the tile next to it falls.
  const perTile = (ring, each, r, draw) => {
    const n = A.cuts[ring].length * each;
    around(ctx, n, r * R, A.cuts[ring][0] + Math.PI / n, draw);
  };
  for (const k of A.rings.slice(1)) hoopLine(ctx, k * R - 0.2, 0.05, `rgba(${GOLD},.55)`);
  hoopLine(ctx, R - 0.04, 0.2, '#c79a52');
  keyBand(ctx, R * 0.905, A.cuts[4].length * 2, A.cuts[4][0], 0.98, `rgba(${GOLD},.4)`, 0.105);
  perTile(3, 1, 0.728, () => cloud(ctx, 0.96, `rgba(${CREAM},.2)`));
  perTile(2, 2, 0.545, () => petal(ctx, 0.66, 0.9, `rgba(${CREAM},.08)`, `rgba(${GOLD},.3)`));
  perTile(1, 2, 0.37, () => petal(ctx, 0.7, 1, `rgba(${CREAM},.1)`, `rgba(${GOLD},.36)`));
  flower(ctx, R * 0.235);
}

/** `n` squared spirals round a circle, in mirrored pairs from angle `from`: the border on every good soup bowl. */
function keyBand(ctx, r, n, from, size, color, width) {
  const step = TAU / n;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  for (let i = 0; i < n; i++) {
    const m = i % 2 ? -1 : 1;
    ctx.beginPath();
    for (const [u, v] of [[-1, -1], [-1, 0.98], [0.62, 0.98], [0.62, -0.42], [-0.38, -0.42], [-0.38, 0.32], [0.14, 0.32]]) {
      const a = from + (i + 0.5 + (u * m) / 2) * step;
      ctx.lineTo(Math.cos(a) * (r + (v * size) / 2), Math.sin(a) * (r + (v * size) / 2));
    }
    ctx.stroke();
  }
}

function cloud(ctx, s, color) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 0.1;
  ctx.beginPath();
  ctx.moveTo(-1.5 * s, 0.42 * s);
  ctx.lineTo(1.3 * s, 0.42 * s);
  ctx.arc(1.0 * s, 0.1 * s, 0.34 * s, 1.2, -2.2, true);
  ctx.arc(0.32 * s, -0.16 * s, 0.5 * s, -0.3, -2.7, true);
  ctx.arc(-0.42 * s, 0.06 * s, 0.38 * s, -1.1, -4.2, true);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0.32 * s, -0.1 * s, 0.22 * s, 2.6, 7.4);
  ctx.stroke();
}

/** Five round petals, the same from every side. */
function blossom(ctx, r, color, middle) {
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU;
    ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    ctx.arc(Math.cos(a) * r * 0.58, Math.sin(a) * r * 0.58, r * 0.42, a, a + TAU);
  }
  ctx.fill();
  ctx.fillStyle = middle;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.2, 0, TAU);
  ctx.fill();
}

function petal(ctx, w, h, fill, line, width = 0.06) {
  ctx.beginPath();
  ctx.moveTo(0, -h / 2);
  ctx.quadraticCurveTo(w, -h * 0.05, w * 0.5, h / 2);
  ctx.lineTo(-w * 0.5, h / 2);
  ctx.quadraticCurveTo(-w, -h * 0.05, 0, -h / 2);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = line;
  ctx.lineWidth = width;
  ctx.stroke();
}

function flower(ctx, r) {
  for (const [size, from, alpha] of [[1, 0, 0.3], [0.74, Math.PI / 8, 0.42]]) {
    around(ctx, 8, 0, from, () => {
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.12);
      ctx.bezierCurveTo(r * 0.5 * size, -r * 0.42 * size, r * 0.34 * size, -r * 0.96 * size, 0, -r * size);
      ctx.bezierCurveTo(-r * 0.34 * size, -r * 0.96 * size, -r * 0.5 * size, -r * 0.42 * size, 0, -r * 0.12);
      const g = ctx.createLinearGradient(0, 0, 0, -r * size);
      g.addColorStop(0.1, `rgba(${GOLD},.05)`);
      g.addColorStop(1, `rgba(${CREAM},${alpha})`);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = `rgba(${GOLD},.55)`;
      ctx.lineWidth = 0.05;
      ctx.stroke();
    });
  }
  ctx.fillStyle = `rgba(${GOLD},.6)`;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.17, 0, TAU);
  ctx.fill();
}

// ---------------------------------------------------------------- the tablecloth

function makeCloth(shade, dishes, px) {
  const S = EDGE + 0.6;
  const map = canvasTexture(px, px, (ctx, w) => {
    ctx.translate(w / 2, w / 2);
    ctx.scale(w / (S * 2), w / (S * 2));
    paintCloth(ctx, dishes);
  }, { anisotropy: 4 });
  const n = 72;
  const pos = [0, 0, 0];
  const nor = [0, 1, 0];
  const idx = [];
  const rows = [[EDGE - 0.7, 0, 0], [EDGE - 0.15, -0.2, 0.6], [EDGE, -0.8, 1.4], [EDGE - 0.1, -5, 1.6]]; // radius, height, lean of the normal
  rows.forEach(([r, y, lean], j) => {
    for (let i = 0; i < n; i++) {
      const c = Math.cos((i / n) * TAU);
      const s = Math.sin((i / n) * TAU);
      pos.push(c * r, y, s * r);
      nor.push(c * Math.sin(lean), Math.cos(lean), s * Math.sin(lean));
      const a = 1 + j * n + i;
      const b = 1 + j * n + ((i + 1) % n);
      if (j) idx.push(a - n, b, a, a - n, b - n, b);
      else idx.push(0, b, a);
    }
  });
  const uv = [];
  for (let i = 0; i < pos.length; i += 3) uv.push(pos[i] / (S * 2) + 0.5, 0.5 - pos[i + 2] / (S * 2));
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const mat = new THREE.MeshLambertMaterial({ map });
  mat.onBeforeCompile = (s) => {
    s.uniforms.uShade = shade;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vAt;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = (modelMatrix * vec4(position, 1.)).xz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vAt;\nuniform vec4 uShade;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        float lit = smoothstep(uShade.z - uShade.w, uShade.z + uShade.w, distance(vAt, uShade.xy));
        diffuseColor.rgb *= mix(vec3(.5, .42, .38), vec3(1.), lit);`);
  };
  return new THREE.Mesh(geo, mat);
}

function paintCloth(ctx, dishes) {
  const g = ctx.createRadialGradient(-3, -2, 6, 0, 0, EDGE);
  g.addColorStop(0, '#e6ddca');
  g.addColorStop(0.62, '#e1d5bf');
  g.addColorStop(1, '#c4ad8e');
  ctx.fillStyle = g;
  ctx.fillRect(-EDGE * 1.1, -EDGE * 1.1, EDGE * 2.2, EDGE * 2.2);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // The border along the table's edge.
  hoopLine(ctx, 24.1, 2.7, 'rgba(84,140,124,.85)');
  keyBand(ctx, 24.1, 60, 0, 1.5, 'rgba(240,226,198,.85)', 0.2);
  for (const r of [22.4, 25.8]) hoopLine(ctx, r, 0.22, 'rgba(184,96,78,.75)');
  // Plum blossom woven in the colour of the cloth itself, big and small by turns.
  for (const [n, r, off] of [[14, 13.1, 0], [18, 16.6, 0.17], [22, 20.1, 0]]) {
    around(ctx, n * 2, r, off, (i) => blossom(ctx, i % 2 ? 0.34 : 0.95, 'rgba(150,114,74,.15)', 'rgba(236,226,206,.8)'));
  }
  // A flower round the turntable's foot, which comes to light as the floor goes.
  for (const [r, width] of [[10.4, 0.2], [10, 0.07], [4.3, 0.12]]) hoopLine(ctx, r, width, 'rgba(84,140,124,.7)');
  around(ctx, 12, 7.1, 0, () => petal(ctx, 2.1, 5.2, 'rgba(84,140,124,.16)', 'rgba(84,140,124,.6)', 0.12));
  around(ctx, 12, 6.3, 0, () => petal(ctx, 1.1, 2.9, 'rgba(255,250,240,.5)', 'rgba(184,96,78,.4)', 0.09));
  // The shade round the foot of each dish.
  for (const { x, z, r } of dishes) {
    if (!r) continue;
    const s = ctx.createRadialGradient(x + r * 0.12, z + r * 0.05, r * 0.6, x + r * 0.12, z + r * 0.05, r * 1.32);
    s.addColorStop(0, 'rgba(74,44,36,.62)');
    s.addColorStop(0.45, 'rgba(74,44,36,.34)');
    s.addColorStop(1, 'rgba(74,44,36,0)');
    ctx.fillStyle = s;
    ctx.fillRect(x - r * 1.5, z - r * 1.5, r * 3, r * 3);
  }
}

// ---------------------------------------------------------------- things that move

/** The last three heavy landings on the cloth, for the shader that makes the crockery hop. */
function makeThumps(k) {
  const value = [0, 1, 2].map(() => new THREE.Vector4(0, 0, 9, 0)); // x, z, seconds ago, strength
  let next = 0;
  return {
    uniform: { value },
    hit(x, z, strength) {
      value[next].set(x / k, z / k, 0, strength);
      next = (next + 1) % value.length;
    },
    pass(dt) {
      for (let i = 0; i < value.length; i++) value[i].z += dt;
    },
  };
}

/**
 * Steam over the hot dishes, and in the same draw call the lamps at the back of the room, out of focus.
 * All of them are soft round sprites facing the viewer. Each has at: x, y, z, size; tint: r, g, b, strength; and
 * kind: 1 for a puff that fades outward or 0 for an even disc, and how much it hides what is behind it.
 */
function makeHaze(A, low) {
  const puffs = [];
  const steam = (x, y, z, size, strength, n, dish = null) => {
    for (let i = 0; i < (low ? 1 : n); i++) puffs.push({ x, y, z, size, strength, dish, off: i / n + puffs.length * 0.37 });
  };
  steam(6.2, 3.4, -18, 1.9, 0.5, 3);
  steam(-0.8, 2, -18.6, 1, 0.5, 2);
  steam(9.1, 2, 12.6, 1, 0.5, 2);
  steam(-4.4, 1.6, 15.6, 1.8, 0.4, 3);
  for (const s of A.statics) steam(s.x / A.k, (1.5 - DEEP) / A.k, s.z / A.k, s.r * 0.6, s.kind === 'pot' ? 0.34 : 0.24, s.kind === 'teapot' ? 1 : 3, s);
  const lamps = [...LAMPS.map(([x, y, z, s]) => [x, y, z, s * 5, 0xff5a2c, 0.34, 1]), ...(low ? [] : GLOWS)]; // a halo round each lantern first

  const n = puffs.length + lamps.length;
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  geo.instanceCount = n;
  const at = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const tint = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const kind = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2);
  geo.setAttribute('aAt', at);
  geo.setAttribute('aTint', tint);
  geo.setAttribute('aKind', kind);
  puffs.forEach((p, i) => {
    tone.set(0xfff6e8).toArray(tint.array, i * 4);
    kind.setXY(i, 1, 1);
  });
  lamps.forEach(([x, y, z, size, color, strength, soft = 0], j) => {
    const i = puffs.length + j;
    at.setXYZW(i, x, y, z, size);
    tone.set(color).toArray(tint.array, i * 4);
    tint.setW(i, strength);
    kind.setXY(i, soft, soft ? 0 : 0.3);
  });

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: `attribute vec4 aAt, aTint;
      attribute vec2 aKind;
      varying vec2 vUv;
      varying vec4 vTint;
      varying vec2 vKind;
      void main() {
        vUv = position.xy;
        vTint = aTint;
        vKind = aKind;
        vec4 p = modelViewMatrix * vec4(aAt.xyz, 1.);
        p.xy += position.xy * aAt.w;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `varying vec2 vUv;
      varying vec4 vTint;
      varying vec2 vKind;
      void main() {
        float d = dot(vUv, vUv);
        float puff = max(0., 1. - d);
        float disc = smoothstep(1., .8, d) * (.6 + .4 * d);
        float a = vTint.a * mix(disc, puff * puff, vKind.x);
        gl_FragColor = vec4(vTint.rgb, 1.);
        #include <colorspace_fragment>
        gl_FragColor = vec4(gl_FragColor.rgb * a, a * vKind.y);
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return {
    mesh,
    rise(t, tick, theta) {
      const c = Math.cos(theta);
      const s = Math.sin(theta);
      for (let i = 0; i < puffs.length; i++) {
        const o = puffs[i];
        const p = (t * 0.32 + o.off) % 1;
        const x = o.dish ? o.x * c - o.z * s : o.x; // dishes on the floor turn with it
        const z = o.dish ? o.x * s + o.z * c : o.z;
        at.setXYZW(i, x + Math.sin(t * 0.9 + i * 2) * o.size * 0.25, o.y + p * o.size * 2.2, z, o.size * (0.45 + 0.75 * p));
        tint.setW(i, o.dish && o.dish.until <= tick ? 0 : o.strength * Math.sin(p * Math.PI));
      }
      at.needsUpdate = tint.needsUpdate = true;
    },
  };
}

/** Arrows round the rim that run the way the table is about to turn, until it is up to speed again. */
function makeArrows(A, stage) {
  const { speeds, every, turn } = A.def.spin;
  const rings = A.rings.length - 1;
  const most = 30;
  const geo = decals([1, -1].map((s) => ({ tint: 0xffffff, at: [[0.52, 0], [0.1, 0], [-0.44, s * 0.62], [0.02, s * 0.62]] })), 0);
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const mesh = new THREE.InstancedMesh(geo, mat, most);
  mesh.frustumCulled = false;
  mesh.visible = false;
  for (let i = 0; i < most; i++) mesh.setColorAt(i, tone);
  const m = new THREE.Matrix4();
  const size = new THREE.Vector3();

  /** The outermost ring of which at least half is there to stay. */
  const rim = (tick) => {
    for (let ring = rings - 1; ring > 1; ring--) {
      let stay = 0;
      for (let i = 0; i < A.tiles.length; i++) {
        const o = A.tiles[i];
        if (o.ring === ring) stay += o.fall > tick + WARN ? 1 : -1;
      }
      if (stay >= 0) return ring;
    }
    return 1;
  };

  return {
    mesh,
    warn(tick, theta, flipIn, playing) {
      const { time, calm } = stage;
      const t = (tick - GO) / HZ;
      const next = Math.floor((t + 1.6) / every); // the warning comes 1.6 seconds early
      const since = t - next * every;
      mesh.visible = playing && next > 0 && next < speeds.length && since < turn;
      if (!mesh.visible) return;
      const way = Math.sign(speeds[next] * A.way);
      const ring = rim(tick);
      const r = ((A.rings[ring] + A.rings[ring + 1]) / 2) * A.ax;
      const n = Math.min(most, Math.round((TAU * r) / 2.1));
      const show = clamp(since < 0 ? flipIn * 4 : (turn - since) * 2, 0, 1);
      const run = calm ? 0 : time * 0.55 * way;
      const c = Math.cos(theta);
      const s = Math.sin(theta);
      for (let i = 0; i < most; i++) {
        const a = (i / n) * TAU + run;
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        const tile = i < n ? tileLocal(A, x * c + z * s, z * c - x * s) : -1;
        const firm = tile >= 0 && A.tiles[tile].fall > tick + WARN; // no arrows on tiles that glow red
        const chase = calm ? 0.7 : 0.35 + 0.65 * (0.5 + 0.5 * Math.cos((i / n) * TAU * 4 - time * 9 * way)) ** 2;
        mesh.setMatrixAt(i, m.makeRotationY(-a - (Math.PI / 2) * way).setPosition(x, 0.04, z).scale(size.setScalar(firm ? 0.7 + 0.3 * show : 0)));
        mesh.setColorAt(i, tone.setRGB(1, 0.74, 0.3).multiplyScalar(chase * show));
      }
      mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true;
    },
  };
}

/** Bubbles for both halves of a pot of radius r. They swell, burst and come up again somewhere else. */
function makeBubbles(n, r) {
  const mesh = new THREE.InstancedMesh(turned([[1, 0], [0.72, 0.66], [0, 0.95]], [[0xd8d8d8, 0xffffff], 0xffffff], 7), mats().shiny, n);
  mesh.frustumCulled = false;
  for (let i = 0; i < n; i++) mesh.setColorAt(i, tone.set(i % 2 ? 0xfff3da : 0xdf7350));
  const m = new THREE.Matrix4();
  return {
    mesh,
    simmer(t) {
      for (let i = 0; i < n; i++) {
        const life = t * (0.9 + (i % 3) * 0.25) + i * 0.37;
        const p = life % 1;
        const place = Math.sin(Math.floor(life) * 12.9 + i * 78.2) * 43758.5; // scattered, but the same every time
        const a = Math.PI * (0.18 + 0.64 * (place - Math.floor(place))) + (i % 2) * Math.PI;
        const out = r * (0.3 + 0.34 * Math.abs(Math.sin(place)));
        const s = r * 0.13 * (p < 0.82 ? Math.sin((p / 0.82) * 1.7) : 0);
        mesh.setMatrixAt(i, m.makeScale(s, s, s).setPosition(Math.cos(a) * out, 1.29, Math.sin(a) * out));
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
