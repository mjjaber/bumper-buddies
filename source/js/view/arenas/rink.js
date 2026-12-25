// The ice rink: a slab that broke off the pack ice with a hockey rink still painted on it,
// adrift in an arctic bay early in the morning. Floes full of spectators float around it and
// close in as it gets smaller.

import { THREE, merge, paint, put, box, ball, tube, cone, ring, lathe, mats, canvasTexture, clamp, ease, lerp, lerpAngle } from '../kit.js';
import { TAU, extent, polar, rand, tileOutline } from '../../sim/arenas.js';
import { HZ } from '../../sim/config.js';

const SEA = -4.4; // height of the water
const SUN = [-9, 10, 6];
const FULL = 8.8; // half width of the biggest floor, the one everything around it is laid out for
const INK = 0x1d1b26;
const BERRY = 0xe8587f;
const CLOTH = [0xffc23d, BERRY, 0x2fc0b0, 0x8f6cf0, 0xff8b3d, 0x5b9bf5]; // scarves, hats, pennants

export const rink = {
  look: {
    floor: { side: 0x9fe4f4, under: 0x03587a, joint: 'rgba(48,118,164,.5)', thick: 5.5, paint: paintIce },
    sun: { color: 0xffedd2, power: 2.75, from: SUN },
    sky: { above: 0xdff0ff, below: 0x2f8ea8, power: 1.85 },
    back: { top: 0x7fb9e6, mid: 0xffdcc0, low: 0x2a6f86 },
    fog: { color: 0xf6dccb, near: 120, far: 640 },
    deep: SEA, // height at which whatever falls off meets what is down there
    splash: { kind: 'water', color: 0xd9f3ff },
  },
  build,
  prop: (kind, spec) => (puck = makePuck(spec.r)).root,
};

let puck = null; // the one on the floor in this round

// ---------------------------------------------------------------- the floor

function paintIce(ctx, A) {
  const { ax, az, k } = A;
  const r = rand(A.seed ^ 0x1ce);
  const any = (a, b) => a + (b - a) * r();
  const line = (color, width) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
  };
  const arc = (x, z, rad, a0 = 0, a1 = TAU) => {
    ctx.beginPath();
    ctx.arc(x, z, rad, a0, a1);
  };
  const cloud = (x, z, rad, rgb, alpha) => {
    const g = ctx.createRadialGradient(x, z, 0, x, z, rad);
    g.addColorStop(0, `rgba(${rgb},${alpha})`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - rad, z - rad, rad * 2, rad * 2);
  };

  // Clear ice, bluer toward the rim, with milky patches in it.
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, az * 1.1);
  g.addColorStop(0, '#f3fbff');
  g.addColorStop(1, '#d9eef8');
  ctx.fillStyle = g;
  ctx.fillRect(-az * 1.1, -az * 1.1, az * 2.2, az * 2.2);
  for (let i = 0; i < 16; i++) cloud(any(-ax, ax), any(-az, az), any(1.5, 3.6), '168,212,234', 0.36);
  for (let i = 0; i < 18; i++) cloud(any(-ax, ax), any(-az, az), any(1.2, 3.4), '255,255,255', 0.6);

  // Markings, sunk into the ice and faded. The two ends mirror each other.
  const blue = 'rgba(112,168,216,.62)';
  const berry = 'rgba(226,146,176,.6)';
  const across = (z) => {
    ctx.beginPath();
    ctx.moveTo(-ax * 1.1, z);
    ctx.lineTo(ax * 1.1, z);
    ctx.stroke();
  };
  line(berry, 0.36 * k);
  across(0);
  line('rgba(243,251,255,.75)', 0.14 * k);
  ctx.setLineDash([0.5, 0.5]);
  across(0);
  ctx.setLineDash([]);
  for (const end of [-1, 1]) {
    line(blue, 0.46 * k);
    across(end * az * 0.33);
    line(berry, 0.1);
    across(end * az * 0.83);
    arc(0, end * az * 0.83, 1.25 * k, end > 0 ? Math.PI : 0, end > 0 ? TAU : Math.PI);
    ctx.fillStyle = 'rgba(140,196,232,.5)';
    ctx.fill();
    ctx.stroke();
    for (const x of [-ax * 0.47, ax * 0.47]) {
      arc(x, end * az * 0.6, 2.05 * k);
      line(berry, 0.13);
      ctx.stroke();
      ctx.fillStyle = berry;
      arc(x, end * az * 0.6, 0.3 * k);
      ctx.fill();
      arc(x, end * az * 0.2, 0.22 * k);
      ctx.fill();
    }
  }
  arc(0, 0, 1.95 * k);
  ctx.fillStyle = 'rgba(243,251,255,.9)';
  ctx.fill();
  line(blue, 0.17);
  ctx.stroke();
  snowflake(ctx, 1.5 * k, 'rgba(120,176,222,.6)');

  // Cracks deep inside: a bright line with a pale sheet of broken ice leaning away from it.
  ctx.lineJoin = 'round';
  for (let i = 0; i < 9; i++) {
    const pts = [[any(-ax, ax), any(-az, az)]];
    let a = any(0, TAU);
    for (let j = 0; j < 14; j++) {
      a += any(-0.42, 0.42);
      pts.push([pts[j][0] + Math.cos(a) * 0.34, pts[j][1] + Math.sin(a) * 0.34]);
    }
    const layer = (shift, width, color) => {
      ctx.beginPath();
      for (const [x, z] of pts) ctx.lineTo(x + shift, z + shift);
      line(color, width);
      ctx.stroke();
    };
    layer(0.16, 0.34, 'rgba(255,255,255,.2)');
    layer(0.07, 0.16, 'rgba(255,255,255,.28)');
    layer(0, 0.04, 'rgba(255,255,255,.95)');
    layer(-0.035, 0.03, 'rgba(120,182,214,.5)');
  }
  // Bubbles that froze on their way up.
  for (let i = 0; i < 12; i++) {
    const x = any(-ax, ax);
    const z = any(-az, az);
    for (let j = 0; j < 7; j++) {
      arc(x + any(-0.7, 0.7), z + any(-0.7, 0.7), any(0.03, 0.13));
      ctx.fillStyle = 'rgba(255,255,255,.55)';
      ctx.fill();
      line('rgba(140,196,226,.5)', 0.025);
      ctx.stroke();
    }
  }
  // Skates have been over all of it, two blades at a time.
  for (let i = 0; i < 110; i++) {
    const rad = any(3, 13);
    const a = any(0, TAU);
    const len = any(0.12, 0.5);
    const x = any(-ax, ax) - Math.cos(a) * rad;
    const z = any(-az, az) - Math.sin(a) * rad;
    line(i % 3 ? 'rgba(255,255,255,.8)' : 'rgba(150,198,222,.55)', any(0.02, 0.05));
    arc(x, z, rad, a, a + len);
    ctx.stroke();
    if (i % 2) {
      arc(x, z, rad + 0.14, a + 0.02, a + len);
      ctx.stroke();
    }
  }

  // Snow has settled along the rim, and every piece has a worn, lighter edge.
  ctx.beginPath();
  for (let i = 0; i <= 90; i++) ctx.lineTo(...polar(A, 1, (i / 90) * TAU));
  for (let width = 2.2; width > 0.2; width -= 0.2) {
    line('rgba(255,255,255,.12)', width);
    ctx.stroke();
  }
  line('rgba(255,255,255,.55)', 0.3);
  for (const t of A.tiles) {
    ctx.beginPath();
    for (const p of tileOutline(A, t)) ctx.lineTo(p[0], p[1]);
    ctx.closePath();
    ctx.stroke();
  }
}

function snowflake(ctx, size, color) {
  ctx.strokeStyle = color;
  ctx.lineWidth = size * 0.1;
  ctx.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    ctx.save();
    ctx.rotate((i / 6) * TAU);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -size);
    for (const [at, len] of [[0.45, 0.3], [0.72, 0.22]]) {
      ctx.moveTo(-len * size, -(at + len * 0.7) * size);
      ctx.lineTo(0, -at * size);
      ctx.lineTo(len * size, -(at + len * 0.7) * size);
    }
    ctx.stroke();
    ctx.restore();
  }
  ctx.lineCap = 'butt';
}

// ---------------------------------------------------------------- the sea

// The swell, wave by wave: height, x and z direction, speed, start. The water, its foam and
// everything afloat all follow it.
const WAVES = [
  [0.2, 0.17, 0.11, 0.8, 0],
  [0.13, -0.1, 0.24, 0.65, 1.3],
  [0.07, 0.4, -0.33, 1.15, 4],
];
const SWELL = `uniform float uT;
  vec3 swell(vec2 p) { // height, then its slope along x and z
    vec3 s = vec3(0.);
    float a;
    ${WAVES.map((w) => {
      const [h, x, z, speed, start] = w.map((v) => v.toFixed(3));
      return `a = dot(p, vec2(${x}, ${z})) + uT * ${speed} + ${start}; s += ${h} * vec3(sin(a), cos(a) * vec2(${x}, ${z}));`;
    }).join('\n')}
    return s;
  }`;

const wave = { h: 0, x: 0, z: 0 };
function swell(x, z, t) {
  wave.h = wave.x = wave.z = 0;
  for (let i = 0; i < WAVES.length; i++) {
    const w = WAVES[i];
    const a = x * w[1] + z * w[2] + t * w[3] + w[4];
    wave.h += w[0] * Math.sin(a);
    wave.x += w[0] * w[1] * Math.cos(a);
    wave.z += w[0] * w[2] * Math.cos(a);
  }
  return wave;
}

// A tile of rippling water: red holds the thin bright lines, green soft light and dark.
let ripples = null;
function rippleMap() {
  if (ripples) return ripples;
  const N = 256;
  const C = 7; // cells across
  const r = rand(12);
  const px = Array.from({ length: C * C }, () => 0.12 + 0.76 * r());
  const pz = Array.from({ length: C * C }, () => 0.12 + 0.76 * r());
  ripples = canvasTexture(N, N, (ctx) => {
    const img = ctx.createImageData(N, N);
    for (let i = 0; i < N * N; i++) {
      const x = ((i % N) / N) * C;
      const z = (Math.floor(i / N) / N) * C;
      let d1 = 9; // distance to the nearest cell, and to the one after it
      let d2 = 9;
      for (let j = 0; j < 9; j++) {
        const cx = Math.floor(x) + (j % 3) - 1;
        const cz = Math.floor(z) + Math.floor(j / 3) - 1;
        const c = ((cz + C) % C) * C + ((cx + C) % C);
        const d = Math.hypot(cx + px[c] - x, cz + pz[c] - z);
        if (d < d1) {
          d2 = d1;
          d1 = d;
        } else if (d < d2) d2 = d;
      }
      img.data[i * 4] = 255 * clamp(1 - (d2 - d1) * 5, 0, 1);
      img.data[i * 4 + 1] = 255 * clamp(1.1 - d1 * 1.1, 0, 1);
      img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  });
  ripples.colorSpace = THREE.NoColorSpace;
  ripples.wrapS = ripples.wrapT = THREE.RepeatWrapping;
  return ripples;
}

function makeSea(uT) {
  // Rings of water, fine near the floor and coarse out to the horizon.
  const reach = [4, 8, 12, 16, 20, 24, 29, 35, 44, 60, 90, 150, 300, 850];
  const seg = 44;
  const pos = [0, 0, 0];
  const idx = [];
  reach.forEach((d, j) => {
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * TAU;
      pos.push(Math.cos(a) * d, 0, Math.sin(a) * d);
      const n = (i + 1) % seg;
      const here = 1 + j * seg;
      if (j) idx.push(here - seg + i, here - seg + n, here + n, here - seg + i, here + n, here + i);
      else idx.push(0, here + n, here + i);
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  const color = (c) => ({ value: new THREE.Color(c) });
  const sun = new THREE.Vector3(...SUN).normalize();
  const mat = new THREE.ShaderMaterial({
    fog: true,
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      uT,
      uMap: { value: rippleMap() },
      uHalf: { value: new THREE.Vector2(1, 1) }, // half size of the slab as it is now
      uWide: { value: 0 }, // 1 when screen left to right is along z
      uSun: { value: sun },
      uShade: { value: new THREE.Vector2(sun.x, sun.z).multiplyScalar(SEA / sun.y) }, // where the slab's shadow lands
      uDeep: color(0x0a4159),
      uMid: color(0x16697f),
      uLine: color(0x3a97ab), // thin bright lines
      uShelf: color(0x2b97a8), // over the ice under water
      uSpark: color(0xffefd2),
      uSky: color(0x9ccfe8), // mirrored from high up, and from right over the horizon
      uDawn: color(0xffd9c0),
    },
    vertexShader: `${SWELL}
      uniform vec3 uSun;
      varying vec3 vAt;
      varying float vLit;
      #include <common>
      #include <fog_pars_vertex>
      void main() {
        vec3 s = swell(position.xz) * (1. - smoothstep(60., 200., length(position.xz)));
        vLit = -dot(s.yz, uSun.xz) * 5.;
        vAt = vec3(position.x, ${SEA.toFixed(2)} + s.x, position.z);
        vec4 mvPosition = viewMatrix * vec4(vAt, 1.);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform float uT;
      uniform float uWide;
      uniform sampler2D uMap;
      uniform vec2 uHalf, uShade;
      uniform vec3 uSun, uDeep, uMid, uLine, uShelf, uSpark, uSky, uDawn;
      varying vec3 vAt;
      varying float vLit;
      #include <common>
      #include <fog_pars_fragment>
      float rim(vec2 p) { // 1 along the slab's edge
        vec2 e = abs(p) / uHalf;
        return e.x * e.x * e.x + e.y * e.y * e.y;
      }
      void main() {
        vec2 p = vAt.xz;
        vec2 a = texture2D(uMap, p * .052 + uT * vec2(.006, .004)).rg;
        vec2 b = texture2D(uMap, p * .079 + vec2(.37, .61) - uT * vec2(.007, -.005)).rg;
        vec3 c = mix(uDeep, uMid, clamp(.4 + vLit + (a.g + b.g - 1.) * .3, 0., 1.));
        c = mix(c, uLine, min(a.r, b.r) * .5);
        // The ice under water glows, and the slab throws its shadow.
        float slab = rim(p);
        c = mix(c, uShelf, (1. - smoothstep(.8, 2.6, slab)) * .5);
        c *= .58 + .42 * smoothstep(.85, 1.2, min(slab, min(rim(p - uShade), rim(p - uShade * .5))));
        // Seen along the water it mirrors the morning sky.
        vec3 eye = normalize(cameraPosition - vAt);
        float low = 1. - eye.y;
        c = mix(c, mix(uDawn, uSky, smoothstep(0., .14, eye.y)), low * low * low * low * (.55 + .5 * a.g));
        // Glints: flat diamonds that flash here and there on the sunny side of the swell.
        vec2 g = (uWide > .5 ? p.yx : p) * vec2(.42, .7);
        float dice = fract(sin(dot(floor(g), vec2(12.99, 78.23))) * 437.58);
        g = abs(fract(g) - .3 - .4 * vec2(dice, fract(dice * 9.)));
        float flash = smoothstep(.5, 1., sin(uT * (1. + dice) + dice * 60.)) * smoothstep(0., .15, vLit) * smoothstep(.15, .3, eye.y);
        c = mix(c, uSpark, flash * (1. - smoothstep(.05, .1, g.x * .4 + g.y)));
        gl_FragColor = vec4(c, 1.);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2; // last of the solid things, so nothing is painted under the floor
  return mesh;
}

/** The way out to the water for a line that comes from `a` and goes on to `b`. */
const outward = (a, b) => {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return [(b[1] - a[1]) / l, (a[0] - b[0]) / l];
};

/** A line that turns on the spot at `p`, from the way out `a` to the way out `b`. */
const corner = (p, a, b) => [0, 0, 1, 2, 3, 3].map((i) => {
  const x = lerp(a[0], b[0], i / 3);
  const z = lerp(a[1], b[1], i / 3);
  const l = Math.hypot(x, z);
  return [...p, x / l, z / l];
});

/**
 * White water where ice meets the sea: a band along each of `lines`, given as
 * { pts, closed, raft, rise, fall }. `pts` are [x, z] points running clockwise seen from above, or
 * the points of a `corner`. An open line starts at its second point and ends at the last but one:
 * those at the ends only say which way it goes on. The band follows its raft, spreads from tick
 * `rise` on and melts away at tick `fall`.
 */
function makeFoam(lines, uT, uRaft, uTick) {
  const pos = [];
  const out = [];
  const life = [];
  for (const { pts, closed, raft = 0, rise = -1e9, fall = 1e9 } of lines) {
    const n = pts.length;
    const turns = pts[0].length > 2;
    const push = pts.map((p, i) => (turns ? p.slice(2) : outward(pts[(i + n - 1) % n], pts[(i + 1) % n])));
    for (let i = closed ? 0 : 1; i < (closed ? n : n - 2); i++) {
      const j = (i + 1) % n;
      for (const [q, side] of [...(turns ? [] : [[i, 0], [j, 0], [j, 1]]), [i, 0], [j, 1], [i, 1]]) {
        pos.push(pts[q][0], side, pts[q][1]);
        out.push(...push[q], raft);
        life.push(rise, fall);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aOut', new THREE.Float32BufferAttribute(out, 3));
  geo.setAttribute('aLife', new THREE.Float32BufferAttribute(life, 2));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uT, uRaft, uTick, uFoam: { value: new THREE.Color(0xd9f4f7) }, uGlow: { value: new THREE.Color(0x3fb2c2) } },
    vertexShader: `${SWELL}
      uniform vec4 uRaft[${uRaft.value.length / 4}];
      uniform float uTick;
      attribute vec3 aOut;
      attribute vec2 aLife;
      varying float vSide, vAlong;
      void main() {
        vec4 raft = uRaft[int(aOut.z + .5)];
        vec2 since = clamp((uTick - aLife) / ${(HZ / 2).toFixed(1)}, 0., 1.); // takes half a second
        float here = since.x * (1. - since.y);
        vec2 p = position.xz + aOut.xy * (position.y * 1.35 * here - .08);
        float c = cos(raft.w), s = sin(raft.w);
        p = vec2(p.x * c + p.y * s, p.y * c - p.x * s) + raft.xz;
        vSide = position.y;
        vAlong = (p.x + p.y) * 1.7;
        gl_Position = projectionMatrix * viewMatrix * vec4(p.x, ${SEA.toFixed(2)} + .09 + swell(p).x, p.y, 1.);
      }`,
    fragmentShader: `uniform float uT;
      uniform vec3 uFoam, uGlow;
      varying float vSide, vAlong;
      void main() {
        float w = vSide + sin(vAlong + uT * 1.1) * .03 + sin(vAlong * 2.3 - uT * .8) * .02;
        float foam = 1. - smoothstep(.16, .22, w);
        float go = fract(uT * .16);
        float ripple = (1. - smoothstep(.0, .07, abs(w - .2 - go * .75))) * (1. - go) * .45;
        float glow = (1. - vSide) * .5;
        float white = max(foam * .95, ripple);
        float cover = 1. - (1. - glow) * (1. - white);
        gl_FragColor = vec4((uGlow * glow * (1. - white) + uFoam * white) / max(cover, .001), cover);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return mesh;
}

// ---------------------------------------------------------------- shapes

/** One painted piece of a model: shape, colours at its foot and top, then where it goes. */
const bit = (geo, low, high, ...where) => put(paint(geo, low, high), ...where);

/** Two mirrored pieces, left and right. `make(side)` gets 1 or -1. */
const pair = (make) => [make(1), make(-1)];

/** An outline of a right-hand part, mirrored for the left side. */
const sided = (pts, s) => (s > 0 ? pts : pts.map(([x, z]) => [-x, z]).reverse());

/** A closed outline of `n` points around the middle, uneven when a random stream `r` is given. */
function blob(n, rx, rz = rx, r = null) {
  return Array.from({ length: n }, (_, i) => {
    const a = ((i + (r ? (r() - 0.5) * 0.5 : 0)) / n) * TAU;
    const k = r ? 0.88 + 0.22 * r() : 1;
    return [Math.cos(a) * rx * k, Math.sin(a) * rz * k];
  });
}

/**
 * A solid with flat facets: `outline` ([x, z] points, clockwise from above) repeated at each of
 * `rows` ([scale, height], bottom first) and closed with a lid. `rough` nudges the corners about.
 */
function loft(outline, rows, rough = 0, r = null) {
  const nudge = () => (rough ? 1 + (r() - 0.5) * rough : 1);
  const n = outline.length;
  const at = rows.map(([k, y], j) => outline.map(([x, z]) => {
    const s = nudge() * k;
    return [x * s, y * (j ? nudge() : 1), z * s];
  }));
  const pos = [];
  for (let j = 0; j + 1 < at.length; j++) {
    for (let i = 0; i < n; i++) {
      const m = (i + 1) % n;
      pos.push(...at[j][i], ...at[j + 1][i], ...at[j + 1][m], ...at[j][i], ...at[j + 1][m], ...at[j][m]);
    }
  }
  const top = at[at.length - 1];
  const mid = [0, 1, 2].map((q) => top.reduce((s, p) => s + p[q], 0) / n);
  for (let i = 0; i < n; i++) pos.push(...top[i], ...mid, ...top[(i + 1) % n]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}

/** Repaints those facets of a loft for which `yes(height, slope)` holds; slope is 1 when lying flat. */
function facets(geo, color, yes) {
  const p = geo.attributes.position;
  const c = new THREE.Color(color);
  for (let i = 0; i < p.count; i += 3) {
    if (!yes((p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3, geo.attributes.normal.getY(i))) continue;
    for (let j = i; j < i + 3; j++) geo.attributes.color.setXYZ(j, c.r, c.g, c.b);
  }
  return geo;
}

// ---------------------------------------------------------------- the crowd

/** Marks a piece that swings up when its owner cheers: the joint it turns about, and how far. */
const lift = (geo, joint, turn) => {
  geo.userData.lift = { joint, turn };
  return geo;
};

/** Scales a finished model, joints and all. */
const sized = (parts, size) => parts.map((p) => {
  if (p.userData.lift) p.userData.lift.joint = p.userData.lift.joint.map((v) => v * size);
  return put(p, 0, 0, 0, 0, 0, 0, size);
});

/** The front part of a turned shape, laid just over the whole one. */
const front = (pts, width) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x + 0.03, y)), 5, -width / 2, width);

/** Flat round spots on a face or a paw, looking out sideways by `out` and up by `up`. */
const spots = (color, size, x, y, z, out = 0.4, up = 0.1) => pair((s) => bit(new THREE.CircleGeometry(size, 8), color, color, s * x, y, z, -up, s * out));

/** Tips the pieces of a head back about its middle: the rink is above them, and so is whoever watches. */
const lookUp = (parts, y, z = 0, by = 0.32) => parts.map((p) => put(put(p, 0, -y, -z), 0, y, z, -by));

/** A scarf around a neck of the given size. Its end hangs `out` in front of that, tipped by `tip`. */
function scarfOf(color, y, rad, out = 0.12, tip = -0.12) {
  const dark = new THREE.Color(color).multiplyScalar(0.7);
  return [
    bit(ring(rad, 0.13, 9, 4), dark, color, 0, y, 0, 0, -TAU / 36), // corners in line with those of the neck
    bit(box(0.26, 0.56, 0.1), dark, color, rad * 0.45, y - 0.3, rad * 0.95 + out, tip, 0.3),
  ];
}

function penguin({ scarf, hat, flag, chick }) {
  const coat = chick ? [0x8392aa, 0xbac6d8] : [0x1f2b4b, 0x4a5e92];
  const skin = [[0, 0.04], [0.52, 0.05], [0.7, 0.42], [0.67, 0.86], [0.51, 1.22], [0.5, 1.5], [0.38, 1.82], [0, 2]];
  const out = [
    bit(lathe(skin, 9), ...coat),
    bit(front(skin.slice(1, 5), 1.9), 0xd5dde8, 0xffffff),
    ...lookUp([
      bit(front([[0.54, 1.3], [0.53, 1.5], [0.43, 1.76]], 1.9), 0xeef1f6, 0xffffff),
      bit(cone(0.15, 0.36, 5), 0xf08a24, 0xffb545, 0, 1.47, 0.62, Math.PI / 2 + 0.1),
      ...spots(INK, 0.095, 0.21, 1.62, 0.5),
    ], 1.5),
    ...pair((s) => bit(ball(1, 5, 3), 0xe07a1c, 0xffa938, s * 0.27, 0.08, 0.42, 0, s * 0.25, 0, [0.24, 0.11, 0.34])),
    ...pair((s) => lift(bit(ball(1, 5, 4), coat[0], coat[1], s * 0.7, 0.86, 0, 0, 0, s * 0.3, [0.1, 0.48, 0.24]), [s * 0.56, 1.2, 0], [0, 0, s * 2.1])),
  ];
  if (scarf) out.push(...scarfOf(scarf, 1.26, 0.5));
  if (hat) {
    out.push(...lookUp([
      bit(new THREE.SphereGeometry(0.5, 8, 2, 0, TAU, 0, Math.PI / 2), hat, hat, 0, 1.68, -0.04),
      bit(ring(0.48, 0.1, 8, 3), 0xf1e8dc, 0xffffff, 0, 1.72, -0.04),
      bit(ball(0.16, 5, 4), 0xf1e8dc, 0xffffff, 0, 2.23, -0.04),
    ], 1.5));
  }
  if (flag) {
    // Held out to the side and tipped back, so that it shows from above.
    const cloth = loft([[0, 0.05], [0, -0.05], [1, -0.02], [1, 0.02]], [[1, 0], [0.55, 0.72]]);
    for (const p of [bit(box(0.08, 1.9, 0.08), 0xc98d52, 0xe8b57c, 0, 0.95, 0), bit(cloth, flag, flag, 0, 1.12, 0)]) {
      out.push(lift(put(p, 0.85, 0.75, 0.1, -0.75, 0, -0.35), [0.56, 1.2, 0], [0.5, 0, 0.6]));
    }
  }
  return out;
}

function walrus() {
  const low = 0x6e4a50;
  const high = 0xb98a7c;
  const head = lookUp([
    bit(ball(0.7, 9, 7), 0x93685f, 0xc99a89, 0, 2.2, 1.05),
    ...pair((s) => bit(ball(0.34, 7, 5), 0xc79c88, 0xe8c6b0, s * 0.24, 1.96, 1.62)),
    bit(ball(0.15, 5, 4), INK, 0x3a3546, 0, 2.18, 1.84),
    ...spots(INK, 0.11, 0.33, 2.38, 1.65, 0.45, 0.25),
    ...pair((s) => bit(cone(0.12, 0.95, 5), 0xffffff, 0xf3e6c8, s * 0.25, 1.5, 1.76, Math.PI - 0.12)),
  ], 2.1, 1, 0.4);
  return [
    bit(ball(1, 11, 7), low, high, 0, 0.82, -0.45, 0.1, 0, 0, [1.28, 0.9, 1.7]),
    bit(ball(1, 9, 6), low, high, 0, 1.25, 0.7, -0.3, 0, 0, [0.98, 1.22, 0.85]),
    ...head.map((p) => lift(p, [0, 1.4, 0.7], [-0.35, 0, 0])),
    ...pair((s) => lift(bit(ball(1, 6, 4), 0x5d3e46, 0x8c625c, s * 1.02, 0.2, 1.05, 0, s * -0.5, 0, [0.88, 0.2, 0.4]), [s * 0.6, 0.3, 0.8], [0, 0, s * 0.7])),
    ...pair((s) => bit(ball(1, 5, 3), 0x5d3e46, 0x8c625c, s * 0.34, 0.18, -2.1, 0, -s * 0.35, 0, [0.3, 0.14, 0.55])),
  ];
}

function seal() {
  const low = 0x5d7285;
  const high = 0xaebfcb;
  return [
    bit(ball(1, 9, 6), low, high, 0, 0.55, -0.35, 0.14, 0, 0, [0.68, 0.56, 1.45]),
    bit(ball(1, 8, 6), low, high, 0, 1.0, 0.62, 0.5, 0, 0, [0.52, 0.86, 0.5]),
    bit(ball(0.46, 9, 6), 0x8297a8, 0xc3d1da, 0, 1.75, 0.72),
    bit(ball(0.26, 7, 4), 0xc6d2da, 0xf0f4f6, 0, 1.78, 1.1),
    bit(new THREE.OctahedronGeometry(0.12, 0), INK, INK, 0, 1.95, 1.31),
    ...spots(INK, 0.11, 0.24, 1.95, 1.11, 0.5, 0.4),
    ...pair((s) => lift(bit(ball(1, 5, 4), low, high, s * 0.72, 0.2, 0.55, 0, s * 0.5, s * 0.15, [0.5, 0.11, 0.25]), [s * 0.4, 0.4, 0.5], [0, 0, s * 0.8])),
    ...pair((s) => bit(ball(1, 5, 3), low, high, s * 0.24, 0.55, -1.85, 0.5, -s * 0.4, 0, [0.22, 0.11, 0.45])),
  ];
}

/** Rides on a seal's nose: it stands where the seal does and turns along with it. */
function beachBall() {
  const geo = paint(ball(0.52, 12, 6).toNonIndexed(), 0xffffff);
  const p = geo.attributes.position;
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i += 3) {
    const a = Math.atan2(p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2), p.getX(i) + p.getX(i + 1) + p.getX(i + 2));
    c.set([0xffffff, BERRY, 0xffffff, CLOTH[0], 0xffffff, CLOTH[2]][Math.floor(((a + TAU) / TAU) * 6) % 6]);
    for (let j = i; j < i + 3; j++) geo.attributes.color.setXYZ(j, c.r, c.g, c.b);
  }
  return [put(geo, 0, 2.55, 1.2, 0.35, 0, 0.3)];
}

function cub({ scarf }) {
  const low = 0xcdbfa6;
  const high = 0xfff5e4;
  return [
    bit(ball(0.86, 10, 7), low, high, 0, 0.8, 0, 0, 0, 0, [1, 1, 0.94]),
    ...lookUp([
      bit(ball(0.66, 10, 7), 0xe5d8c0, 0xfffaf0, 0, 1.86, 0.1, 0, 0, 0, [1.08, 0.95, 1]),
      ...pair((s) => bit(ball(0.23, 6, 4), low, high, s * 0.5, 2.38, 0.02)),
      ...spots(0xeeb3a7, 0.13, 0.5, 2.39, 0.25, 0.1, 0.1),
      bit(ball(0.3, 7, 5), 0xf2e8d6, 0xffffff, 0, 1.72, 0.68, 0, 0, 0, [1.1, 0.85, 1]),
      bit(ball(0.13, 5, 4), INK, 0x3a3546, 0, 1.85, 0.95),
      ...spots(INK, 0.11, 0.28, 2.02, 0.72, 0.4, 0.25),
    ], 1.8, 0.1),
    ...pair((s) => lift(bit(ball(1, 6, 5), low, high, s * 0.82, 1.0, 0.28, -0.4, 0, s * 0.45, [0.25, 0.54, 0.27]), [s * 0.66, 1.35, 0.05], [0, 0, s * 2.2])),
    ...pair((s) => bit(ball(1, 6, 5), low, high, s * 0.5, 0.3, 0.75, 0, s * 0.2, 0, [0.33, 0.3, 0.52])),
    ...pair((s) => bit(ball(1, 6, 3), 0x9a6f69, 0xb98a80, s * 0.58, 0.34, 1.2, 0, s * 0.2, 0, [0.2, 0.19, 0.09])),
    ...scarfOf(scarf, 1.36, 0.6),
  ];
}

function snowman({ scarf }) {
  return [
    bit(ball(0.86, 9, 6), 0xc4d9e6, 0xffffff, 0, 0.72, 0),
    bit(ball(0.6, 9, 6), 0xd3e4ee, 0xffffff, 0, 1.82, 0),
    ...lookUp([bit(cone(0.12, 0.6, 5), 0xf08a24, 0xffb545, 0, 1.84, 0.8, Math.PI / 2), ...spots(INK, 0.1, 0.2, 2.02, 0.58, 0.35, 0.35)], 1.82),
    bit(tube(0.5, 0.36, 0.55, 8), 0x3f7fc4, 0x6ab0ee, 0.06, 2.55, -0.05, 0, 0, -0.14),
    ...pair((s) => lift(bit(box(0.95, 0.09, 0.09), 0x5b4034, 0x7a5846, s * 1.1, 1.42, 0, 0, 0, s * 0.45), [s * 0.7, 1.2, 0], [0, 0, s * 0.5])),
    ...scarfOf(scarf, 1.38, 0.56, 0.2, -0.45),
  ];
}

function igloo() {
  const dome = paint(new THREE.SphereGeometry(1.8, 12, 4, 0, TAU, 0, Math.PI / 2).toNonIndexed(), 0x9fcfe2, 0xf6fbfd);
  // Two triangles make a block of snow, and every block has a shade of its own.
  const c = dome.attributes.color.array;
  const r = rand(3);
  let k = 1;
  for (let i = 0; i < c.length; i++) {
    if (i % 18 === 0) k = 0.8 + r() * 0.2;
    c[i] *= k;
  }
  return [
    dome,
    bit(tube(0.88, 0.88, 1.4, 10), 0xa9d3e4, 0xffffff, 0, 0, 1.75, Math.PI / 2),
    bit(tube(0.62, 0.62, 0.06, 10), 0xf2a552, 0xf2a552, 0, 0, 2.43, Math.PI / 2),
  ];
}

function gull() {
  const wing = (s) => bit(loft(sided([[0, -0.2], [1.25, -0.2], [1.3, -0.05], [0, 0.24]], s), [[1, 0], [1, 0.05]]), 0xaebccd, 0xf4f7fa);
  return [
    bit(ball(1, 5, 4), 0xdfe5ec, 0xffffff, 0, 0, 0, 0, 0, 0, [0.17, 0.15, 0.52]),
    bit(cone(0.07, 0.22, 4), 0xffa938, 0xffa938, 0, 0, 0.58, Math.PI / 2),
    ...pair((s) => lift(put(wing(s), s * 0.08, 0.03, 0, 0, 0, s * -0.25), [0, 0, 0], [0, 0, s * 0.9])),
  ];
}

function icebreaker() {
  const deck = [[0, 4.6], [-0.95, 3.1], [-1.4, 1.2], [-1.4, -3], [-1, -4], [1, -4], [1.4, -3], [1.4, 1.2], [0.95, 3.1]];
  return [
    bit(loft(deck, [[0.8, -0.6], [0.9, 0.5]]), 0x3a1f35, 0x5a2a42),
    bit(loft(deck, [[0.9, 0.5], [1, 1.5]]), 0xb8304c, 0xf06a7a),
    bit(loft(deck, [[1, 1.5], [1.02, 1.74], [0.94, 1.74]]), 0xe9dccb, 0xfff6ea),
    bit(box(1.9, 1.3, 2.6), 0xe6dfd8, 0xffffff, 0, 2.3, -0.9),
    bit(box(2.3, 0.75, 1.5), 0xe6dfd8, 0xffffff, 0, 3.3, -0.4),
    bit(box(2.34, 0.34, 1.54), 0x27405c, 0x3f6690, 0, 3.38, -0.4),
    bit(tube(0.4, 0.46, 1.3, 8), CLOTH[0], 0xffd466, 0, 3.7, -1.9, -0.1),
    bit(tube(0.42, 0.42, 0.3, 8), INK, 0x3a3546, 0, 4.3, -1.96, -0.1),
    bit(tube(0.05, 0.07, 1.7, 4), 0xc9ccd2, 0xffffff, 0, 4.4, -0.2),
    bit(box(0.9, 0.07, 0.1), 0xc9ccd2, 0xffffff, 0, 4.7, -0.2),
    bit(tube(0.06, 0.06, 1.1, 4), 0xc9ccd2, 0xffffff, 0, 2.2, 3.1),
  ];
}

function whaleTail() {
  const half = [[0, -0.1], [0.7, -0.55], [1.6, -0.85], [2.5, -1.05], [1.95, -0.2], [1, 0.4], [0, 0.65]];
  const fluke = (s) => bit(loft(sided(half, s), [[0.94, 0], [1, 0.14], [0.94, 0.28]]), 0x3f7dba, 0x8cc0ea);
  return [
    bit(tube(0.34, 1, 3, 8), 0x1d4a7a, 0x4d8bc4, 0, 1.3, 0, 0, 0, 0, [1, 1, 0.8]),
    ...pair((s) => lift(put(fluke(s), 0, 2.95, -0.1, 0.95, 0, s * -0.12), [0, 2.7, 0], [0.7, 0, 0])),
  ];
}

/**
 * Everything out there that moves, in one mesh. Each corner knows its raft and its doll, and the
 * shader places both from small arrays, so the crowd and all the floes are one draw call.
 */
class Cast {
  constructor() {
    this.rafts = [null]; // number 0 never moves: the slab itself, for the foam around it
    this.dolls = [null]; // number 0 never moves: whatever is part of its raft
    this.parts = [];
  }

  raft(info, pieces = []) {
    info.id = this.rafts.push(info) - 1;
    this.add(info.id, 0, pieces);
    return info;
  }

  doll(raft, info, pieces) {
    info.raft = raft.id;
    info.id = this.dolls.push(info) - 1;
    this.add(raft.id, info.id, pieces);
    return info;
  }

  add(raft, doll, pieces) {
    for (const geo of pieces) this.parts.push({ geo, raft, doll });
  }

  finish() {
    const who = [];
    const wag = []; // how far each corner moves when its owner cheers at full swing
    const p = new THREE.Vector3();
    const q = new THREE.Vector3();
    const joint = new THREE.Vector3();
    const turn = new THREE.Euler();
    for (const part of this.parts) {
      const swing = part.geo.userData.lift;
      if (part.geo.index) part.geo = part.geo.toNonIndexed();
      const at = part.geo.attributes.position;
      if (swing) {
        joint.set(...swing.joint);
        turn.set(...swing.turn);
      }
      for (let i = 0; i < at.count; i++) {
        q.set(0, 0, 0);
        if (swing) q.copy(p.fromBufferAttribute(at, i)).sub(joint).applyEuler(turn).add(joint).sub(p);
        wag.push(q.x, q.y, q.z);
        who.push(part.raft, part.doll);
      }
    }
    const geo = merge(this.parts.map((o) => o.geo));
    geo.setAttribute('aWho', new THREE.Float32BufferAttribute(who, 2));
    geo.setAttribute('aWag', new THREE.Float32BufferAttribute(wag, 3));
    const four = (list) => ({ value: new Float32Array(list.length * 4) });
    this.uRaft = four(this.rafts); // x, y, z, turn
    this.uTilt = four(this.rafts); // how much it rises along x and z
    this.uSeat = four(this.dolls); // place on the raft: x, y, z, turn
    this.uMove = four(this.dolls); // hop, lean, squash, cheer
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uRaft: this.uRaft, uTilt: this.uTilt, uSeat: this.uSeat, uMove: this.uMove });
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>
          uniform vec4 uRaft[${this.rafts.length}], uTilt[${this.rafts.length}], uSeat[${this.dolls.length}], uMove[${this.dolls.length}];
          attribute vec2 aWho;
          attribute vec3 aWag;
          vec2 turn(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(p.x * c + p.y * s, p.y * c - p.x * s); }`)
        .replace('#include <beginnormal_vertex>', `int raft = int(aWho.x + .5), doll = int(aWho.y + .5);
          vec4 at = uRaft[raft], seat = uSeat[doll], move = uMove[doll];
          vec2 tilt = uTilt[raft].xy;
          vec3 objectNormal = normal;
          objectNormal.xy = turn(objectNormal.xy, move.y);
          objectNormal.xz = turn(objectNormal.xz, seat.w) - tilt * objectNormal.y;
          objectNormal.xz = turn(objectNormal.xz, at.w);`)
        .replace('#include <begin_vertex>', `vec3 transformed = (position + aWag * move.w) * vec3(1. + move.z * .5, 1. - move.z, 1. + move.z * .5);
          transformed *= 1. + move.x * .16; // seen from straight above a jump would hardly show
          transformed.xy = turn(transformed.xy, move.y);
          transformed.xz = turn(transformed.xz, seat.w) + seat.xz;
          transformed.y += seat.y + move.x + dot(transformed.xz, tilt) + at.y;
          transformed.xz = turn(transformed.xz, at.w) + at.xz;`);
    };
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    return mesh;
  }
}

// ---------------------------------------------------------------- floes and who is on them

const MODELS = { penguin, walrus, seal, cub, snowman, igloo };
const WIDTH = { penguin: 0.75, walrus: 1.5, seal: 0.9, cub: 1.05, snowman: 0.9, igloo: 1.9 }; // of the shadow each one casts
const LID = 0.62; // height of a floe's top over the water

// Where a floe floats around a full-size floor, as [x, z]: `tall` on an upright screen, `wide` on a
// phone lying on its side, `desk` on anything bigger. The best places are those that neither the
// score nor a thumb covers: on an upright phone the gap between the two thumbs and the corners below
// the score, on one lying on its side both sides above the thumbs.
// r: its size. on: passengers as [model, x, z, heading, colours, size]. Their seats stay as they are
// when the screen turns: whoever sits at positive x and z is in front either way. Heading 0 looks at
// the viewer, positive ones to the right of the screen. Colours are places in CLOTH.
const FLOES = [
  { tall: [-6.5, 16.4], wide: [-13.8, 14.6], desk: [-11, 17.1], r: 2.9, on: [
    ['walrus', 0.1, 0.1, 0.75], ['penguin', -1.7, -1.3, 0.7, { scarf: 4 }, 0.85]] },
  { tall: [0, 16.7], wide: [-5.3, 20.6], desk: [-14.7, 11.9], r: 2.9, on: [
    ['penguin', -1.2, -0.6, 0.4, { scarf: 0, hat: 1 }], ['penguin', 0.7, -1.2, -0.1, { scarf: 2, flag: 0 }],
    ['penguin', -0.6, 1.1, 0.2, { scarf: 3 }], ['penguin', 1.1, 0.9, -0.4, { chick: true, scarf: 1 }, 0.68]] },
  { tall: [8.1, 12.4], wide: [-9.4, 17.2], desk: [-4.6, -15.2], r: 1.35, on: [['penguin', 0, 0, 0.1, { chick: true, scarf: 2 }, 0.8]] },
  { tall: [-9.6, -17.5], wide: [-12.6, -17.6], desk: [-14.6, -16.8], r: 3.1, on: [
    ['igloo', -0.1, -0.5, 0.2], ['penguin', 1.8, 0.9, -0.4, { scarf: 3 }, 0.95]] },
  { tall: [-1.2, -20.4], wide: [-15.8, -7.6], desk: [2.8, -16.5], r: 2.5, on: [
    ['penguin', -1, 0.4, 0.35, { scarf: 5 }], ['penguin', 0.9, 0.6, -0.25, { scarf: 0, flag: 1 }], ['penguin', 0.1, -1.1, 0.1, { scarf: 1, hat: 2 }]] },
  { tall: [6.9, -18.4], wide: [-3.6, -21], desk: [-15.2, -10.2], r: 2.2, on: [['seal', 0.2, 0.3, -0.5]] },
  { tall: [0, 22.7], wide: [-9.6, -24], desk: [7.6, -13.6], r: 1.9, on: [['cub', 0, -0.1, -0.3, { scarf: 1 }]] },
  { tall: [-5.6, 22.9], wide: [-10.2, 24.4], desk: [7.7, 13.9], r: 2.05, on: [
    ['snowman', -0.5, -0.4, 0.3, { scarf: 5 }], ['penguin', 1.1, 0.6, 0.1, { chick: true, scarf: 4 }, 0.7]] },
  { tall: [-12.1, 3], wide: [-6.6, -17.4], desk: [2.9, 15.3], r: 1.5, on: [['penguin', 0, 0, -0.2, { scarf: 2, hat: 0 }]] },
];

// Where the whale comes up. The title screen looks out farther than the players do.
const WHALE = {
  play: { tall: [6.4, 16.6], wide: [-14.8, 7.4], desk: [-2.8, 15.2] },
  menu: { tall: [3.2, -27], wide: [-27, -4], desk: [-27, -4] },
};
// The ovals that the icebreaker and the birds follow: middle (x, z) and half sizes. They lie in the
// part of the bay the title screen looks at, well away from the floor.
const COURSE = { tall: { x: -1, z: -48, rx: 21, rz: 5 }, wide: { x: -52, z: -6, rx: 8, rz: 20 } };
const FLIGHT = { tall: { x: 0, z: -44, rx: 17, rz: 14 }, wide: { x: -44, z: 0, rx: 14, rz: 26 } };

/** Pulls whatever sticks out of `outline`, shrunk to `scale`, back to its edge. */
function within(geo, outline, scale) {
  const p = geo.attributes.position;
  outline.forEach(([ax, az], j) => {
    const [bx, bz] = outline[(j + 1) % outline.length];
    const l = Math.hypot(bx - ax, bz - az);
    const nx = (az - bz) / l; // points inward, as outlines run clockwise
    const nz = (bx - ax) / l;
    for (let i = 0; i < p.count; i++) {
      const out = (ax * scale - p.getX(i)) * nx + (az * scale - p.getZ(i)) * nz;
      if (out > 0) p.setXYZ(i, p.getX(i) + nx * out, p.getY(i), p.getZ(i) + nz * out);
    }
  });
  return geo;
}

/** Adds a floe and its passengers to the cast. Returns the line its foam runs along. */
function makeFloe(cast, spec, r) {
  const outline = blob(9, spec.r, spec.r * 0.93, r);
  const ice = bit(loft(outline, [[0.96, -1.2], [1.02, 0], [1, 0.44], [0.9, LID]]), 0x1a7a92, 0xb4d9e7);
  // The lid is the last fan of facets. Snow lies in the middle of it.
  const c = ice.attributes.color;
  for (let i = c.count - outline.length * 3; i < c.count; i += 3) c.setXYZ(i + 1, 0.76, 0.89, 0.95);
  const floe = cast.raft({ ...spec, x: 0, z: 0, spin: r() * TAU, dip: 0, v: 0 }, [ice]);

  const lean = Math.hypot(SUN[0], SUN[2]);
  const rider = (kind, x, z, h, turn, rate, model) => {
    const mood = { phase: r() * TAU, y: 0, vy: 0, wait: 0, leap: 0, flat: 0, up: 0, look: 0 };
    cast.doll(floe, { kind, x, z, h, turn, rate, ...mood }, model);
  };
  for (const [kind, x, z, turn, colours, size = 1] of spec.on || []) {
    const dress = { ...colours };
    for (const k of ['scarf', 'hat', 'flag']) if (k in dress) dress[k] = CLOTH[dress[k]];
    rider(kind, x, z, LID, turn, kind === 'igloo' ? 0 : 3 + r() * 2.4, sized(MODELS[kind](dress), size));
    if (kind === 'seal') rider('ball', x, z, LID, turn, 5, beachBall());
    const w = WIDTH[kind] * size;
    const shade = new THREE.CircleGeometry(w, 10).rotateX(-Math.PI / 2).scale(1.2, 1, 1).rotateY(Math.atan2(SUN[2], -SUN[0]));
    put(shade, x - (SUN[0] / lean) * w * 0.6, LID + 0.03, z - (SUN[2] / lean) * w * 0.6);
    cast.add(floe.id, 0, [bit(within(shade, outline, 0.88), 0x74a8c0, 0x74a8c0)]);
  }
  return { pts: outline.map(([x, z]) => [x * 1.02, z * 1.02]), closed: true, raft: floe.id };
}

/** A small piece of loose ice, `turn` of the way round the floor, wherever nothing else is. */
function chunk(A, floes, turn, r) {
  const spec = { r: 0.45 + r() * 0.5 };
  for (const shape of ['tall', 'wide', 'desk']) {
    const taken = [...floes.map((f) => [...f[shape], f.r]), [...WHALE.play[shape], 1.6]];
    let at;
    let reach = 0.06;
    do {
      at = polar(A, (1.35 + r() * 0.75) / A.k, (turn + r() * reach) * TAU);
      reach += 0.01;
    } while (taken.some(([x, z, size]) => Math.hypot(at[0] - x, at[1] - z) < size + spec.r + 0.6));
    spec[shape] = at;
  }
  return spec;
}

// ---------------------------------------------------------------- far away

function makeVista(plain) {
  const r = rand(9);
  const pieces = [];
  const sun = new THREE.Vector3(...SUN).normalize();
  // Light comes through ice and haze, so the sides away from the sun shine blue instead of going grey.
  const shine = (geo) => {
    const { normal, color } = geo.attributes;
    for (let i = 0; i < color.count; i++) {
      const k = clamp(0.7 - normal.getX(i) * sun.x - normal.getY(i) * sun.y - normal.getZ(i) * sun.z, 0, 1);
      color.setXYZ(i, color.getX(i) * (1 + k * 0.25), color.getY(i) * (1 + k * 0.45), color.getZ(i) * (1 + k * 0.6));
    }
    pieces.push(geo);
  };
  const berg = (x, z, w, h, turn = 0) => {
    const rows = [[1.02, -1], [1, h * 0.12], [0.84, h * 0.5], [0.5, h * 0.86], [0.22, h]];
    const ice = bit(loft(blob(7, w, w * 0.8, r), rows, 0.3, r), 0x1c86a6, 0xb5e4f2);
    shine(put(facets(ice, 0xfdfbf8, (y, slope) => y > h * 0.74 || slope > 0.72), x, SEA, z, 0, turn));
  };
  const peak = (a, d, w, h) => {
    const rows = [[1, -2], [0.66, h * 0.4], [0.33, h * 0.74], [0.06, h]];
    const rock = bit(loft(blob(7, w, w * 0.7, r), rows, 0.5, r), 0x5487b8, 0x8fb4da);
    shine(put(facets(rock, 0xece2e2, (y, slope) => y > h * 0.52 || slope > 0.8), Math.sin(a) * d, SEA, Math.cos(a) * d));
  };
  // Upright screens look out over these...
  berg(12.5, -34, 5, 8.5, 1);
  berg(17.5, -31, 2.6, 4.2, 2.4);
  berg(-21, -36, 4.6, 7.2);
  berg(9, -62, 4.2, 5.6, 2);
  // ...and wide ones over these.
  berg(-31, 21, 5.2, 7, 2);
  berg(-28, 27, 2.8, 3.8, 0.4);
  berg(-33, -20, 4.4, 6.2, 0.5);
  berg(-52, 2, 4, 4.2, 1);
  // Behind it all a range of mountains, on the two sides a camera ever looks at.
  if (!plain) for (let i = 0; i < 15; i++) peak(2.3 + i * 0.24 + r() * 0.1, i % 2 ? 310 : 240, 38 + r() * 20, (i % 2 ? 25 : 14) + r() * 9);

  // The lighthouse, on its own rock.
  const add = (geo) => pieces.push(put(geo, -4.5, SEA, -38));
  const rock = bit(loft(blob(9, 3.4, 3, r), [[1.05, -1], [1, 0.7], [0.72, 1.5]], 0.2, r), 0x2c4f66, 0x5f8299);
  add(facets(rock, 0xfdf6f0, (y, slope) => slope > 0.8));
  const steps = [[1.12, 1.4], [1.02, 2.6], [0.92, 3.8], [0.83, 5], [0.75, 6.1]];
  for (let i = 0; i < 4; i++) {
    const [[wide, y], [slim, top]] = [steps[i], steps[i + 1]];
    add(bit(tube(slim, wide, top - y, 11, true), i % 2 ? 0xe8e0d6 : 0xc43f5e, i % 2 ? 0xffffff : 0xea6480, 0, (y + top) / 2, 0));
  }
  add(bit(tube(1.02, 0.86, 0.2, 11), 0x2b2f47, 0x4a5172, 0, 6.2, 0));
  add(bit(tube(0.52, 0.52, 0.8, 8), CLOTH[0], 0xfff0b0, 0, 6.7, 0));
  add(bit(cone(0.86, 0.75, 9), 0xc43f5e, 0xea6480, 0, 7.45, 0));
  add(bit(box(1.5, 1, 1.2), 0xe8e0d6, 0xffffff, 1.55, 1.9, 0.5));
  add(bit(loft([[0.9, 0.75], [-0.9, 0.75], [-0.9, -0.75], [0.9, -0.75]], [[1, 0], [0.12, 0.7]]), 0xc43f5e, 0xea6480, 1.55, 2.35, 0.5));

  const mesh = new THREE.Mesh(merge(pieces), mats().matte);
  mesh.frustumCulled = false;
  return mesh;
}

function makeSnow(count, uT) {
  const r = rand(77);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: count * 3 }, (_, i) => (r() - 0.5) * [56, 1, 56][i % 3]), 3));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uT, uZoom: { value: 1 } }, // how many pixels one unit is, one unit away
    vertexShader: `uniform float uT, uZoom;
      varying float vShow;
      void main() {
        float own = fract(position.x * 7.3 + position.z * 3.1);
        float fall = fract(position.y - uT * (.055 + own * .03));
        vec3 p = vec3(position.x + sin(uT * .7 + own * 40.) * .8 + fall * 3., -5. + fall * 24., position.z + cos(uT * .5 + own * 30.) * .8);
        vec4 mv = viewMatrix * vec4(p, 1.);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = uZoom * min(.008, (.11 + own * .1) / -mv.z);
        vShow = min(1., (1. - fall) * 5.) * min(1., fall * 6.);
      }`,
    fragmentShader: `varying float vShow;
      void main() {
        float d = length(gl_PointCoord - .5) * 2.;
        gl_FragColor = vec4(1., 1., 1., (1. - smoothstep(.55, 1., d)) * .8 * vShow);
      }`,
  });
  const mesh = new THREE.Points(geo, mat);
  mesh.frustumCulled = false;
  return mesh;
}

// ---------------------------------------------------------------- putting it together

const live = { x: 1, z: 1 };

function build({ A, world, scene, stage }) {
  puck = null;
  const plain = stage.quality.choice === 'low';
  const lively = stage.calm ? 0.4 : 1;
  const far = new THREE.Group();
  scene.add(far);
  const r = rand(41);
  const uT = { value: 0 };
  const uTick = { value: 0 };

  const cast = new Cast();
  const lines = FLOES.slice(0, plain ? 6 : 9).map((f) => makeFloe(cast, f, r));
  for (let i = 0; i < (plain ? 0 : 12); i++) lines.push(makeFloe(cast, chunk(A, cast.rafts.slice(1), i / 12, r), r));
  const floes = cast.rafts.slice(1);
  const crowd = cast.dolls.filter((d) => d && d.rate);
  const boat = cast.raft({}, icebreaker());
  const whale = cast.raft({});
  const fluke = cast.doll(whale, {}, sized(whaleTail(), 0.86));
  const flock = cast.raft({});
  const gulls = (plain ? [] : [[0, 0], [-1.6, -1.5], [1.7, -1.6], [-3.2, -3.1]]).map(([x, z], i) => cast.doll(flock, { x, z, phase: i * 1.7 }, gull()));

  for (const t of A.tiles) {
    const m = Math.max(2, Math.ceil((t.a1 - t.a0) / 0.12));
    const front = Array.from({ length: m + 3 }, (_, i) => polar(A, t.r1, t.a0 + ((t.a1 - t.a0) * (i - 1)) / m));
    lines.push({ pts: front, fall: t.fall });
    if (!t.r0) continue;
    // Its two sides only come to light when the tile next to it has gone, and only then does the
    // foam run on around the corner.
    const first = A.first[t.ring];
    const count = A.cuts[t.ring].length;
    for (const way of [-1, 1]) {
      const next = A.tiles[first + ((t.i - first + way + count) % count)];
      const side = [t.r0 - 0.01, t.r0, t.r1, t.r1 + 0.01].map((k) => polar(A, k, way < 0 ? t.a0 : t.a1));
      if (way > 0) side.reverse();
      const end = way < 0 ? 1 : m + 1;
      const ways = [outward(side[1], side[2]), outward(front[end - 1], front[end + 1])];
      if (way > 0) ways.reverse();
      lines.push({ pts: side, fall: t.fall }, { pts: corner(front[end], ...ways), rise: next.fall, fall: t.fall });
    }
  }

  far.add(cast.finish());
  const sea = makeSea(uT);
  const snow = plain ? null : makeSnow(110, uT);
  far.add(sea, makeFoam(lines, uT, cast.uRaft, uTick), makeVista(plain));
  if (snow) far.add(snow);

  const place = cast.uRaft.value;
  const tilt = cast.uTilt.value;
  const seat = cast.uSeat.value;
  const move = cast.uMove.value;
  const half = sea.material.uniforms.uHalf.value;
  for (const d of cast.dolls) if (d) seat.set([d.x || 0, d.h || 0, d.z || 0, d.turn || 0], d.id * 4);

  let near = 1; // size of what is left of the slab: 1 is a full-size floor
  let was = -1e9;
  let yaw = 0;
  let shape = ''; // of the screen: tall, wide or desk
  let glee = 0.2; // 0 dozing, 1 beside themselves
  let stare = 0; // seconds everybody goes on looking at the spot where somebody went in
  let party = false;
  const spot = { x: 0, z: 0 };
  const wet = world.cars.map(() => false); // which cars are under water

  const at = (raft, x, y, z, turn) => {
    const o = raft.id * 4;
    place[o] = x;
    place[o + 1] = y;
    place[o + 2] = z;
    place[o + 3] = turn;
  };

  /** Puts a raft on its oval, `a` round from the start, looking where it goes. */
  const sail = (raft, oval, a, y) => {
    at(raft, oval.x + Math.cos(a) * oval.rx, y, oval.z + Math.sin(a) * oval.rz, Math.atan2(-Math.sin(a) * oval.rx, Math.cos(a) * oval.rz));
  };

  /** Something heavy hits the water: the floes around it rock. */
  const rock = (x, z, push) => {
    for (const f of floes) f.v -= (push * lively) / (1 + Math.hypot(f.x - x, f.z - z) * 0.25);
  };

  /** Everybody jumps, those nearest to (x, z) first. */
  const leap = (x, z, how) => {
    for (const d of crowd) {
      const f = cast.rafts[d.raft];
      d.wait = 0.05 + Math.hypot(f.x - x, f.z - z) * 0.018 + (d.id % 5) * 0.05;
      d.leap = how * lively;
    }
  };

  /** Keeps a floe clear of a slab of the given size (1 is a full one) that lies around (x, z). */
  function clear(f, x, z, size) {
    const dx = f.x - x;
    const dz = f.z - z;
    const d = Math.hypot(dx, dz) || 1;
    const u = Math.abs(dx) / (size * FULL);
    const v = (Math.abs(dz) * A.ax) / (size * FULL * A.az);
    const k = (d / Math.cbrt(u * u * u + v * v * v) + f.r + 1.2) / d; // the slab's edge that way, and some water
    if (k <= 1) return;
    f.x = x + dx * k;
    f.z = z + dz * k;
  }

  /** Lets the floes drift toward their places, clear of each other and of the slab. */
  function drift(t, pull) {
    for (const f of floes) {
      const home = f[shape];
      f.x += (home[0] * near + Math.sin(t * 0.21 + f.spin) * 0.35 - f.x) * pull;
      f.z += (home[1] * near + Math.cos(t * 0.17 + f.spin * 2) * 0.35 - f.z) * pull;
    }
    for (let i = 0; i < floes.length; i++) {
      for (let j = i + 1; j < floes.length; j++) {
        const a = floes[i];
        const b = floes[j];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const d = Math.sqrt(dx * dx + dz * dz) || 1;
        const over = a.r + b.r + 0.45 - d;
        if (over <= 0) continue;
        // The lighter one gives way.
        const heft = a.r ** 3 / (a.r ** 3 + b.r ** 3);
        const k = over / d;
        a.x -= dx * k * (1 - heft);
        a.z -= dz * k * (1 - heft);
        b.x += dx * k * heft;
        b.z += dz * k * heft;
      }
    }
    // The floor stands high above the water, so from the players' camera it also covers what lies
    // behind it. Dark water has to show all around it, or nobody can tell where it ends.
    for (const f of floes) {
      clear(f, 0, 0, near);
      clear(f, yaw ? -3.2 : 0, yaw ? 0 : -2.5, near * 1.1);
    }
  }

  /** One frame of somebody on a floe: bobbing along, jumping, landing. */
  function cheer(d, t, dt) {
    const o = d.id * 4;
    const f = cast.rafts[d.raft];
    const heavy = d.kind === 'walrus';
    if (d.wait > 0) {
      d.wait -= dt;
      if (d.wait <= 0 && d.y === 0) d.vy = (heavy ? 3 : d.kind === 'ball' ? 10 : 6.5) * d.leap;
    }
    if (d.y > 0 || d.vy > 0) {
      d.vy -= 22 * dt;
      d.y += d.vy * dt;
      if (d.y <= 0) {
        d.flat = Math.min(0.3, -d.vy * 0.045);
        d.y = d.vy = 0;
        if (heavy) f.v -= 1.6;
      }
    } else if (party && d.wait <= 0) {
      d.wait = 0.15 + (d.id % 5) * 0.06;
      d.leap = 0.8 * lively;
    }
    d.flat = ease(d.flat, 0, 9, dt);
    const air = d.y > 0;
    const beat = Math.max(0, Math.sin(t * d.rate + d.phase)) * glee * lively;
    d.up = ease(d.up, air ? 0.75 + 0.35 * Math.sin(t * 34 + d.phase) : beat * 0.45, 14, dt);
    move[o] = d.y + (d.kind === 'ball' ? Math.abs(Math.sin(t * 2.7)) * 0.9 * lively : beat * (heavy ? 0.03 : 0.2));
    move[o + 1] = heavy ? 0 : Math.sin(t * d.rate * 0.5 + d.phase) * (0.05 + glee * 0.08);
    move[o + 2] = d.flat + (heavy ? Math.sin(t * 1.4) * 0.025 : 0) - (air ? 0.06 : 0);
    move[o + 3] = d.up;
    // Looks about, and at whoever has just gone in. The seal minds its ball.
    const watch = d.kind === 'ball' || d.kind === 'seal' ? 0 : heavy ? 0.25 : 0.85;
    const rest = yaw + d.turn + (watch ? Math.sin(t * 0.4 + d.phase * 3) * 0.3 : 0);
    // Never quite with their backs to the viewer.
    const aim = stare > 0 ? clamp(lerpAngle(0, Math.atan2(spot.x - f.x, spot.z - f.z) - rest, watch), -1.3, 1.3) : 0;
    d.look = ease(d.look, aim, stare > 0 ? 9 : 2.5, dt);
    seat[o + 3] = rest + d.look - place[d.raft * 4 + 3];
  }

  return {
    far,
    event(e) {
      if (e.k === 'ko') {
        glee = 1;
        stare = 1.8;
        spot.x = e.x;
        spot.z = e.z;
        leap(e.x, e.z, 1);
      } else if (e.k === 'bump') glee = Math.min(1, glee + Math.max(0, e.s - 5) * 0.02);
      else if (e.k === 'tile') rock(A.tiles[e.i].x, A.tiles[e.i].z, 1.6);
      else if (e.k === 'boom') leap(e.x, e.z, 0.6);
      else if (e.k === 'over') party = true;
      else if (e.k === 'thud' && e.what === 'puck') puck?.hit(e.s);
    },
    update({ t, dt, tick }) {
      uT.value = t;
      uTick.value = tick;
      extent(A, tick, -HZ, live); // counts a tile until it has gone under
      const want = live.x / FULL;
      const now = !stage.yaw ? 'tall' : stage.h < 560 ? 'wide' : 'desk';
      // After a jump in time (a hidden tab) or a turn of the phone everything is already in its place.
      if (Math.abs(tick - was) > HZ / 2 || shape !== now) {
        shape = now;
        yaw = stage.yaw;
        near = want;
        for (const f of floes) [f.x, f.z] = f[shape];
        for (let i = 0; i < 40; i++) drift(t, 0.1);
      }
      was = tick;
      near = ease(near, want, 1, dt);
      half.set(near * FULL, (near * FULL * A.az) / A.ax);
      sea.material.uniforms.uWide.value = yaw ? 1 : 0;
      glee = party ? 1 : ease(glee, 0.2, 0.5, dt);
      stare -= dt;

      for (let i = 0; i < wet.length; i++) {
        const p = stage.pose[i];
        const under = p.y < SEA;
        if (under && !wet[i]) rock(p.x, p.z, 4);
        wet[i] = under;
      }
      drift(t, 1 - Math.exp(-dt));
      for (const f of floes) {
        f.v += (-f.dip * 26 - f.v * 2.6) * dt;
        f.dip += f.v * dt;
        swell(f.x, f.z, t);
        at(f, f.x, SEA + wave.h + f.dip, f.z, Math.sin(t * 0.13 + f.spin) * 0.12);
        tilt[f.id * 4] = wave.x * 0.9 + f.v * 0.02;
        tilt[f.id * 4 + 1] = wave.z * 0.9 - f.v * 0.015;
      }
      for (const d of crowd) cheer(d, t, dt);

      const side = yaw ? 'wide' : 'tall';
      sail(boat, COURSE[side], t * 0.035 - 0.4, SEA + 0.1);
      place[boat.id * 4 + 1] += swell(place[boat.id * 4], place[boat.id * 4 + 2], t).h;
      sail(flock, FLIGHT[side], t * 0.1 + 3.4, 3.5 + Math.sin(t * 0.3));
      for (const d of gulls) move[d.id * 4 + 3] = 0.2 + 0.4 * Math.sin(t * 7 + d.phase) * Math.max(0.15, Math.sin(t * 0.6 + d.phase));

      // Every so often a whale shows its tail, while there is room between the floes.
      const c = (t % 21) / 4.5;
      const up = c < 1 && near > 0.75 ? Math.min(1, Math.sin(c * Math.PI) * 1.6) : 0;
      const den = WHALE[stage.mode === 'menu' ? 'menu' : 'play'][shape];
      at(whale, near * den[0], SEA - 4.6 * (1 - up), near * den[1], yaw + 0.12);
      move[fluke.id * 4 + 3] = Math.sin(c * 9) * 0.6;

      if (snow) snow.material.uniforms.uZoom.value = stage.gl.domElement.height / 0.592;
      puck?.update(dt);
    },
  };
}

// ---------------------------------------------------------------- the puck

function makePuck(r) {
  const root = new THREE.Group();
  const ribs = 24;
  const gear = Array.from({ length: ribs * 2 }, (_, i) => {
    const a = (i / (ribs * 2)) * TAU;
    const k = r * (i % 2 ? 1 : 0.95);
    return [Math.cos(a) * k, Math.sin(a) * k];
  });
  const star = Array.from({ length: 10 }, (_, i) => {
    const a = (i / 10) * TAU;
    const k = r * (i % 2 ? 0.3 : 0.6);
    return [Math.sin(a) * k, -Math.cos(a) * k];
  });
  // Flat, but lit as if it were domed: the sun leaves a spot on it that wanders as the puck slides,
  // and does not turn the whole top grey at once.
  const disc = (k) => {
    const geo = new THREE.CircleGeometry(r * k, 24).rotateX(-Math.PI / 2);
    const { position, normal } = geo.attributes;
    for (let i = 0; i < normal.count; i++) normal.setXYZ(i, position.getX(i) / (r * k), 1.6, position.getZ(i) / (r * k));
    geo.normalizeNormals();
    return geo;
  };
  const body = new THREE.Mesh(merge([
    bit(loft(gear, [[0.95, 0.02], [1, 0.09], [1, 0.58], [0.94, 0.66]]), 0x1f2138, 0x474d74),
    bit(disc(0.86), 0xf6efe0, 0xf6efe0, 0, 0.67, 0),
    bit(disc(0.77), 0x343a5e, 0x343a5e, 0, 0.68, 0),
    bit(loft(star, [[1, 0], [1, 0.05], [0.8, 0.09]]), 0xf5a81c, 0xffd34d, 0, 0.67, 0),
  ]), mats().shiny);
  root.add(body);
  let squash = 0;
  let spin = 0;
  return {
    root,
    hit(s) {
      squash = Math.min(0.32, s * 0.018);
      spin = Math.min(14, s * 0.7);
    },
    update(dt) {
      squash = ease(squash, 0, 7, dt);
      spin = ease(spin, 0, 1.6, dt);
      body.rotation.y += spin * dt;
      body.scale.set(1 + squash * 0.35, 1 - squash, 1 + squash * 0.35);
    },
  };
}
