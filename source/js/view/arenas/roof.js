// The rooftop: the wide top of a slim tower at golden hour, a toy city far below it, and
// gusts of wind that want everybody off.
//
// The city is laid out for somebody looking toward -z and turns with the screen, so its best
// streets and its signs are in view on an upright and on a sideways phone alike.

import { THREE, merge, paint, put, ball, box, cone, tube, mats, canvasTexture, clamp, ease, lerp } from '../kit.js';
import { TAU, extent, rand } from '../../sim/arenas.js';

const STREET = -46; // height of the streets
const DEEP = -43; // the low roofs round the tower: this is where falling things land
const STEP = 12; // from one street to the next
const LOT = 9.2; // what is left between two streets
const FULL = 9.83; // half the long side of the biggest floor
const INK = 0x1d1b26;

export const roof = {
  look: {
    floor: { side: 0xc98474, under: 0x6d4a5c, joint: 'rgba(92,70,104,.26)', thick: 1.5, paint: paintFloor },
    sun: { color: 0xffcf8c, power: 2.8, from: [-9, 11, 4] },
    sky: { above: 0xc8dcf4, below: 0x98686c, power: 1.92 },
    back: { top: 0x8d74a8, mid: 0xffc083, low: 0x83586a },
    fog: null, // the city fades by itself, see cityPaint
    deep: DEEP,
    splash: { kind: 'dust', color: 0xe6bfa8 },
  },
  build,
  prop(kind, spec) {
    const v = vent(spec.r);
    caps.push(v.cap);
    return v.root;
  },
};

const caps = []; // the turning tops of the ventilators on the floor now

function build({ A, root, scene, stage }) {
  caps.length = 0;
  const low = stage.quality.choice === 'low';
  const size = low ? 512 : 1024;
  const material = cityPaint(roof.look, canvasTexture(size, size, paintSheet, { anisotropy: 4 }));
  brickSides(stage.deck, A);

  // The tower stands under the four tiles that never fall, and the city turns about it.
  const last = A.tiles.filter((t) => t.fall === Infinity);
  const far = new THREE.Group();
  far.position.z = last.reduce((sum, t) => sum + t.z, 0) / Math.max(1, last.length);
  // Fewer players have a smaller floor and a nearer camera. The town draws in with them, by just
  // so much that its streets and signs show at the same places round the floor.
  const grow = lerp(0.41, 0.96, A.az / FULL);
  far.scale.set(grow, 1, grow);
  scene.add(far);
  const city = new THREE.Mesh(buildCity(A.s / grow, low), material);
  const movers = [makeTraffic(material, low), makeCranes(material), makeWhale(material)];
  if (!low) movers.push(makeBalloons(material), makePigeons(material));
  for (const mesh of [city, ...movers.map((m) => m.mesh)]) {
    mesh.frustumCulled = false;
    mesh.renderOrder = 1; // after the floor and the cars, which hide a good part of it
    far.add(mesh);
  }
  const streaks = makeStreaks();
  const sock = makeSock(far.position.z);
  root.add(streaks.mesh, sock.group);

  // Where the wind goes, how hard, how much of a warning there is, and how far it has made things flap and turn.
  const air = { x: 0, z: 1, blow: 0, warn: 0, flap: 0, spin: 0 };
  const edge = { x: 0, z: 0, size: 1, tick: -999 };
  return {
    far,
    update({ t, dt, tick, env }) {
      if (env.gx || env.gz) {
        air.x = env.gx;
        air.z = env.gz;
      }
      air.blow = ease(air.blow, env.gust, 9, dt);
      air.warn = ease(air.warn, env.gust > 0 ? 1 : env.gustIn, 7, dt);
      follow(edge, A, tick, dt);
      const pace = stage.calm ? 0.5 : 1; // for people who have asked their device for less motion
      air.flap += dt * pace * (2.5 + 11 * air.blow);
      air.spin += dt * pace * (1.6 + 5 * air.warn + 17 * air.blow);
      const wide = stage.yaw > 0;
      // How much a sideways screen shows beside the floor. With two people at one device the controls are there, so it is always a lot.
      const room = stage.mode === 'table' ? 1 : clamp((stage.w / stage.h - 1.5) / 0.4, 0, 1);
      far.rotation.y = stage.yaw;
      material.uniforms.wind.value.set(air.x * air.blow, air.z * air.blow);
      material.uniforms.flap.value = air.flap;
      for (const m of movers) m.update(t, dt, wide);
      streaks.update(air, dt * pace, edge);
      sock.update(air, t, dt, edge, wide, room);
      for (const c of caps) c.rotation.y = -air.spin;
    },
    event(e) {
      if (e.k === 'fall' || e.k === 'boom') for (const m of movers) m.startle?.();
    },
  };
}

const live = { x: 1, z: 1 };

/** Keeps the half sizes of the floor that is left, smoothly. A fallen tile counts until it is out of the way. */
function follow(edge, A, tick, dt) {
  extent(A, tick, -25, live);
  const jump = Math.abs(tick - edge.tick) > 30;
  edge.tick = tick;
  edge.x = jump ? live.x : ease(edge.x, live.x, 1.6, dt);
  edge.z = jump ? live.z : ease(edge.z, live.z, 1.6, dt);
  edge.size = (edge.x + edge.z + 3) / (FULL * 1.9 + 3); // 1 for the biggest floor; goes with how near the camera is
}

// ---------------------------------------------------------------- the floor

const wash = (rgb, a) => `rgba(${rgb},${a})`;

function paintFloor(ctx, A) {
  const { ax, az, s } = A;
  const half = s / 2;
  const r = rand(23);
  const any = (a, b) => a + (b - a) * r();
  const cloud = (x, z, rad, rgb, alpha) => {
    const g = ctx.createRadialGradient(x, z, 0, x, z, rad);
    g.addColorStop(0, wash(rgb, alpha));
    g.addColorStop(1, wash(rgb, 0));
    ctx.fillStyle = g;
    ctx.fillRect(x - rad, z - rad, rad * 2, rad * 2);
  };
  ctx.lineJoin = ctx.lineCap = 'round';
  ctx.fillStyle = '#d3d1e4';
  ctx.fillRect(-az * 1.1, -az * 1.1, az * 2.2, az * 2.2);

  // Four pavers to a tile, no two quite the same grey.
  for (const t of A.tiles) {
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = r() < 0.5 ? wash('92,74,108', 0.09 * r()) : wash('255,250,244', 0.16 * r());
      ctx.fillRect(t.x0 + (i % 2) * half, t.z0 + (i >> 1) * half, half, half);
    }
  }
  for (let i = 0; i < 20; i++) cloud(any(-ax, ax), any(-az, az), any(1.4, 3.6), '98,76,112', 0.1);
  for (let i = 0; i < 16; i++) cloud(any(-ax, ax), any(-az, az), any(1.2, 3), '255,246,236', 0.18);

  // Where the roof has been mended: other stone, sealed with tar. Column, row, width and depth in pavers.
  for (const [c, row, w, d] of [[1, 2, 3, 1], [12, 5, 2, 3], [0, 12, 2, 2], [9, 16, 4, 1], [5, 0, 1, 2]]) {
    const at = [c * half - ax, row * half - az, w * half, d * half];
    ctx.fillStyle = wash('116,96,136', 0.17);
    ctx.fillRect(...at);
    ctx.strokeStyle = wash('84,64,100', 0.3);
    ctx.lineWidth = 0.1;
    ctx.strokeRect(...at);
  }
  ctx.strokeStyle = wash('92,74,108', 0.17);
  ctx.lineWidth = 0.035;
  ctx.beginPath();
  for (let x = half - ax; x < ax; x += s) {
    ctx.moveTo(x, -az);
    ctx.lineTo(x, az);
  }
  for (let z = half - az; z < az; z += s) {
    ctx.moveTo(-ax, z);
    ctx.lineTo(ax, z);
  }
  ctx.stroke();

  paintMarkings(ctx, A, any);

  // The footings of the ventilators. They stand on the line between two tiles and leave with one of
  // them, so for a while half a footing is to be seen. It may not be taken for a hole.
  for (const v of A.statics) {
    cloud(v.x + 0.25, v.z, v.r * 1.7, '58,38,74', 0.36);
    ctx.fillStyle = '#a093ab';
    ctx.strokeStyle = '#7d6d89';
    ctx.lineWidth = 0.1;
    ctx.beginPath();
    ctx.arc(v.x, v.z, v.r - 0.08, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(v.x, v.z, v.r * 0.62, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = '#d9cfdf';
    for (let a = 0.2; a < TAU; a += TAU / 10) {
      ctx.beginPath();
      ctx.arc(v.x + Math.cos(a) * v.r * 0.78, v.z + Math.sin(a) * v.r * 0.78, 0.07, 0, TAU);
      ctx.fill();
    }
  }

  // Drains, and the dirt that rain has carried there.
  for (const [c, row] of [[1, 7], [6, 1], [3, 0], [7, 5]]) {
    const x = (c + 0.5) * s - ax;
    const z = (row + 0.5) * s - az;
    cloud(x, z, s * 0.8, '80,62,96', 0.24);
    ctx.fillStyle = '#94869e';
    ctx.beginPath();
    ctx.arc(x, z, 0.34, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#655572';
    ctx.lineWidth = 0.07;
    ctx.beginPath();
    for (let i = -2; i <= 2; i++) {
      const l = Math.sqrt(0.09 - 0.011 * i * i);
      ctx.moveTo(x + i * 0.11, z - l);
      ctx.lineTo(x + i * 0.11, z + l);
    }
    ctx.stroke();
  }

  ctx.strokeStyle = wash('80,60,94', 0.26);
  ctx.lineWidth = 0.035;
  for (let i = 0; i < 5; i++) {
    let x = any(-ax, ax);
    let z = any(-az, az);
    let a = any(0, TAU);
    ctx.beginPath();
    ctx.moveTo(x, z);
    for (let j = 0; j < 7; j++) {
      a += any(-0.8, 0.8);
      x += Math.cos(a) * any(0.1, 0.4);
      z += Math.sin(a) * any(0.1, 0.4);
      ctx.lineTo(x, z);
    }
    ctx.stroke();
  }
  for (let i = 0; i < 34; i++) paintLeaf(ctx, any(-ax, ax), any(-az, az), any(0.13, 0.2), any(0, TAU), ['#b0935a', '#968d60', '#a88465', '#bda271'][i % 4]);
  paintWall(ctx, A);
}

function paintLeaf(ctx, x, z, size, turn, color) {
  ctx.save();
  ctx.translate(x, z);
  ctx.rotate(turn);
  for (const [shift, tint] of [[0.04, wash('60,42,74', 0.25)], [0, color]]) {
    ctx.fillStyle = tint;
    ctx.beginPath();
    ctx.moveTo(shift - size, shift);
    ctx.quadraticCurveTo(shift, shift - size * 0.8, shift + size, shift);
    ctx.quadraticCurveTo(shift, shift + size * 0.8, shift - size, shift);
    ctx.fill();
  }
  ctx.restore();
}

/** A helicopter pad, scuffed by many small wheels. It faces whoever is looking. */
function paintMarkings(ctx, A, any) {
  const u = A.s;
  const cream = wash('255,248,232', 0.8);
  const yellow = wash('232,192,110', 0.8);
  const sideways = innerWidth > innerHeight;
  const [wide, deep] = sideways ? [A.az, A.ax] : [A.ax, A.az];
  ctx.save();
  if (sideways) ctx.rotate(-Math.PI / 2);

  const circle = (rad) => {
    ctx.beginPath();
    ctx.arc(0, 0, rad * u, 0, TAU);
  };
  circle(2.86);
  ctx.fillStyle = wash('112,92,134', 0.2);
  ctx.fill();
  ctx.strokeStyle = yellow;
  ctx.lineWidth = 0.18 * u;
  ctx.stroke();
  circle(2.62);
  ctx.strokeStyle = cream;
  ctx.lineWidth = 0.045 * u;
  ctx.stroke();
  ctx.fillStyle = cream;
  for (const x of [-1, 1]) ctx.fillRect(x * 0.78 * u - 0.2 * u, -1.42 * u, 0.4 * u, 2.84 * u);
  ctx.fillRect(-0.58 * u, -0.19 * u, 1.16 * u, 0.38 * u);

  // A broken line all round, so the drop never comes as a surprise.
  ctx.lineCap = 'butt';
  ctx.strokeStyle = yellow;
  ctx.lineWidth = 0.13 * u;
  ctx.setLineDash([0.62 * u, 0.38 * u]);
  ctx.strokeRect(0.34 * u - wide, 0.34 * u - deep, (wide - 0.34 * u) * 2, (deep - 0.34 * u) * 2);
  ctx.setLineDash([]);
  ctx.lineCap = 'round';

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `${0.44 * u}px Chango, sans-serif`;
  ctx.fillText('MAX 8 BUDDIES', 0, deep - 0.7 * u);

  // Chips and scrapes: the paint has seen better days.
  ctx.fillStyle = wash('194,184,206', 0.8);
  for (let i = 0; i < 520; i++) {
    const a = any(0, TAU);
    const d = (i % 2 ? any(2.55, 2.96) : any(0, 1.6)) * u;
    ctx.beginPath();
    ctx.ellipse(Math.cos(a) * d, Math.sin(a) * d, any(0.02, 0.13), any(0.015, 0.045), any(0, TAU), 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

// The tiles' sides: a concrete lip over brick. The canvas has a margin beside the floor, and a
// strip of wall is painted there, lying down: x is how far below the edge, z runs along the wall.
const wallAt = (A) => [A.ax + 0.12, Math.max(A.ax, A.az) * 1.025];

function paintWall(ctx, A) {
  const [x0, x1] = wallAt(A);
  const w = x1 - x0;
  const r = rand(4);
  const band = (from, to, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(x0 + from * w, -A.az * 1.1, (to - from) * w, A.az * 2.2);
  };
  band(-0.05, 1.2, '#c69c98');
  const lip = 0.33;
  const h = (1 - lip) / 4;
  for (let i = 0; i < 4; i++) {
    for (let z = -A.az - (i % 2) * 0.27; z < A.az; z += 0.546) {
      ctx.fillStyle = ['#d38f7e', '#c57f74', '#dd9f88', '#cb8a80'][Math.floor(r() * 4)];
      ctx.fillRect(x0 + (lip + i * h + 0.03) * w, z + 0.03, (h - 0.045) * w, 0.49);
    }
  }
  band(-0.05, lip, '#ece4ea');
  band(lip, lip + 0.05, '#8c6672');
}

/** The deck's sides all sample one white corner of its canvas. This points them at the painted wall. */
function brickSides(deck, A) {
  const { position, normal, uv, color } = deck.mesh.geometry.attributes;
  const wall = wallAt(A);
  const size = Math.max(A.ax, A.az) * 1.03 * 2; // width of the canvas in units
  for (let i = 0; i < position.count; i++) {
    if (Math.abs(normal.getY(i)) > 0.01) continue;
    const along = Math.abs(normal.getX(i)) > 0.5 ? position.getZ(i) : position.getX(i);
    const foot = position.getY(i) < -0.5;
    uv.setXY(i, wall[foot ? 1 : 0] / size + 0.5, 0.5 - along / size);
    if (foot) color.setXYZ(i, 0.5, 0.38, 0.5);
    else color.setXYZ(i, 1, 1, 1);
  }
}

// ---------------------------------------------------------------- paint for the city

/**
 * One material for everything out there. Light is worked out per corner. Haze is thicker lower
 * down and farther out and has the colour of the sky behind it, so the city has no visible end.
 * Where the picture sheet is half see-through it glows instead.
 */
function cityPaint(look, map) {
  const light = (color, power) => ({ value: new THREE.Color(color).multiplyScalar(power / Math.PI) });
  const plain = (color) => ({ value: new THREE.Color(color) });
  return new THREE.ShaderMaterial({
    vertexColors: true,
    uniforms: {
      map: { value: map },
      sun: light(look.sun.color, look.sun.power),
      sunAt: { value: new THREE.Vector3(...look.sun.from).normalize() },
      above: light(look.sky.above, look.sky.power),
      below: light(look.sky.below, look.sky.power),
      top: plain(look.back.top),
      mid: plain(look.back.mid),
      low: plain(look.back.low),
      wind: { value: new THREE.Vector2() },
      flap: { value: 0 },
    },
    vertexShader: `
      uniform vec3 sun, sunAt, above, below, top, mid, low;
      uniform vec2 wind;
      uniform float flap;
      attribute float loose; // how far the wind can move this corner
      varying vec3 vLight;
      varying vec4 vHaze;
      varying vec2 vUv;
      void main() {
        vec4 p = vec4(position, 1.);
        vec3 n = normal;
        vLight = color;
        #ifdef USE_INSTANCING
          p = instanceMatrix * p;
          n = mat3(instanceMatrix) * n;
        #endif
        #ifdef USE_INSTANCING_COLOR
          vLight *= instanceColor;
        #endif
        p = modelMatrix * p;
        n = normalize(mat3(modelMatrix) * n);
        float wave = sin(flap + p.x * 1.7 + p.z * 2.3);
        p.xz += loose * (wind * (.8 + .4 * wave) + vec2(.07, .05) * wave);
        vLight *= mix(below, above, .5 + .5 * n.y) + sun * max(0., dot(n, sunAt));
        vUv = uv;
        float y = normalize(p.xyz - cameraPosition).y;
        vHaze.rgb = y > 0. ? mix(mid, top, pow(min(1., y * 2.2), .7)) : mix(mid, low, pow(min(1., -y * 1.6), .8));
        float away = length(p.xz) / 135.;
        vHaze.a = 1. - (1. - .46 * clamp((-3. - p.y) / 43., 0., 1.)) * exp(-away * away);
        gl_Position = projectionMatrix * viewMatrix * p;
      }`,
    fragmentShader: `
      uniform sampler2D map;
      varying vec3 vLight;
      varying vec4 vHaze;
      varying vec2 vUv;
      void main() {
        vec4 t = texture2D(map, vUv);
        float glow = min(1., 2. - 2. * t.a);
        vec3 c = t.rgb * (vLight + glow * .8);
        gl_FragColor = vec4(mix(c, vHaze.rgb, vHaze.a * (1. - .25 * glow)), 1.);
        #include <colorspace_fragment>
      }`,
  });
}

/** A part of the picture sheet as [left, bottom, right, top]. The sheet counts as 1024 pixels square. */
const pic = (x, y, w, h) => [(x + 1) / 1024, 1 - (y + h - 1) / 1024, (x + w - 1) / 1024, 1 - (y + 1) / 1024];
const whole = (i) => pic((i % 4) * 256, (i >> 2) * 256, 256, 256);
const mirrored = ([u0, v0, u1, v1]) => [u1, v0, u0, v1];

// Four rows of four pictures; the first row is walls with eight by eight windows.
const [PLAIN_ROOF, TAR, GARDEN, POOL, WASH, SKYLIGHT, SOLAR, COURT, STREETS, , PARK, SITE] = Array.from({ length: 12 }, (_, i) => whole(i + 4));
const GAP_SIGN = pic(256, 768, 256, 112);
const DONUT_SIGN = pic(256, 880, 256, 96);
const LATTICE = pic(256, 976, 48, 48);
const PLAIN = pic(312, 984, 32, 32);
const CAR = pic(352, 976, 96, 48);

function windows(r, style, w, h) {
  const cols = clamp(Math.round(w / 1.05), 2, 8);
  const rows = clamp(Math.round(h / 1.1), 1, 8); // a storey is about one unit
  const at = pic(style * 256 + Math.floor(r() * (9 - cols)) * 32, Math.floor(r() * (9 - rows)) * 32, cols * 32, rows * 32);
  return r() < 0.5 ? at : mirrored(at);
}

function paintSheet(ctx, size) {
  ctx.scale(size / 1024, size / 1024);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  PICTURES.forEach((draw, i) => {
    ctx.save();
    ctx.translate((i % 4) * 256, (i >> 2) * 256);
    ctx.beginPath();
    ctx.rect(0, 0, 256, 256);
    ctx.clip();
    fill(ctx, 0, 0, 256, 256, '#fff');
    draw(ctx, rand(40 + i));
    ctx.restore();
  });
}

function fill(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

function disc(ctx, x, y, rad, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, rad, 0, TAU);
  ctx.fill();
}

/** Something that gives light: the more see-through it is left, the brighter it glows. */
function lit(ctx, x, y, w, h, rgb, glow = 1) {
  ctx.clearRect(x, y, w, h);
  fill(ctx, x, y, w, h, `rgba(${rgb},${1 - glow / 2})`);
}

const WARM = ['255,206,124', '255,186,98', '255,226,164'];

/** Eight by eight windows. About `share` of them are lit, never two side by side. */
const facade = (share, draw) => (ctx, r) => {
  const on = [];
  for (let i = 0; i < 64; i++) {
    on.push(r() < share && !(i % 8 && on[i - 1]) && !on[i - 8]);
    ctx.save();
    ctx.translate((i % 8) * 32, (i >> 3) * 32);
    draw(ctx, r, on[i] ? WARM[i % 3] : null, i);
    ctx.restore();
  }
};

/** A pane of glass, lit or with a bit of sky in it. */
function pane(ctx, x, y, w, h, on) {
  if (on) lit(ctx, x, y, w, h, on, 0.8);
  else {
    fill(ctx, x, y, w, h, '#83769a');
    fill(ctx, x, y, w, h * 0.38, '#a797b2');
  }
}

function offices(ctx, r, on) {
  pane(ctx, 7, 7, 18, 18, on);
  fill(ctx, 15, 7, 2, 18, '#d6c8d0');
  fill(ctx, 5, 25, 22, 3, '#d8c9cf');
}

function flats(ctx, r, on, i) {
  pane(ctx, 9, 5, 14, 21, on);
  fill(ctx, 4, 5, 4, 21, '#cba8a8');
  fill(ctx, 24, 5, 4, 21, '#cba8a8');
  if ((i * 5) % 7 < 2) {
    fill(ctx, 2, 20, 28, 8, '#a08896');
    fill(ctx, 2, 19, 28, 2, '#eadad6');
  }
}

function bands(ctx, r, on) {
  pane(ctx, 0, 9, 32, 14, null);
  if (on) lit(ctx, r() < 0.5 ? 0 : 16, 9, 16, 14, on, 0.8);
  fill(ctx, 0, 9, 1.5, 14, '#b9a6ba');
  fill(ctx, 16, 9, 1.5, 14, '#b9a6ba');
}

function glass(ctx, r, on) {
  fill(ctx, 0, 0, 32, 32, '#c2b3c8');
  for (let k = 0; k < 4; k++) pane(ctx, 1.5 + (k % 2) * 16, 1.5 + (k >> 1) * 16, 13, 13, on && (k === 1 || r() < 0.5) ? on : null);
}

/**
 * A roof seen from above, in units of a tenth of its width: a rim, and the floor behind it. The
 * sun stands to the left, so everything up there has its shadow on the right.
 */
const flat = (floor, rim, draw) => (ctx, r) => {
  ctx.scale(25.6, 25.6);
  fill(ctx, 0, 0, 10, 10, rim);
  fill(ctx, 0.5, 0.5, 9, 9, floor);
  fill(ctx, 0.5, 0.5, 0.6, 9, 'rgba(52,34,64,.4)');
  fill(ctx, 0.5, 0.5, 9, 0.35, 'rgba(52,34,64,.26)');
  draw?.(ctx, (a, b) => a + (b - a) * r());
};

function thing(ctx, x, y, w, h, color, tall = 0.5) {
  fill(ctx, x + 0.15, y + 0.1, w + tall, h, 'rgba(46,30,60,.4)');
  fill(ctx, x, y, w, h, color);
  fill(ctx, x, y, 0.14, h, 'rgba(255,238,206,.55)');
}

function fan(ctx, x, y, rad) {
  disc(ctx, x, y, rad, '#6a5a76');
  ctx.strokeStyle = '#b3a4b6';
  ctx.lineWidth = rad * 0.28;
  ctx.beginPath();
  for (let a = 0.4; a < TAU; a += TAU / 4) {
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * rad * 0.85, y + Math.sin(a) * rad * 0.85);
  }
  ctx.stroke();
}

function bush(ctx, x, y, rad) {
  disc(ctx, x + 0.2, y + 0.08, rad, 'rgba(46,30,60,.35)');
  disc(ctx, x, y, rad, '#74895a');
  disc(ctx, x - rad * 0.25, y - rad * 0.2, rad * 0.6, '#9aab6c');
}

function shade(ctx, x, y, rad, a, b) {
  disc(ctx, x + 0.35, y + 0.15, rad, 'rgba(46,30,60,.35)');
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 ? a : b;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.arc(x, y, rad, (i * TAU) / 8, ((i + 1) * TAU) / 8 + 0.02);
    ctx.fill();
  }
}

function speckle(ctx, any, n, color) {
  for (let i = 0; i < n; i++) disc(ctx, any(1, 9), any(1, 9), any(0.1, 0.5), color);
}

const plainRoof = flat('#d9cdd6', '#fff6ee', (ctx, any) => {
  speckle(ctx, any, 26, 'rgba(80,58,90,.05)');
  ctx.strokeStyle = 'rgba(80,58,90,.16)';
  ctx.lineWidth = 0.09;
  ctx.beginPath();
  for (const y of [3.4, 6.5]) {
    ctx.moveTo(0.5, y);
    ctx.lineTo(9.5, y);
  }
  ctx.stroke();
});

const tarRoof = flat('#d5c8d2', '#fff6ee', (ctx, any) => {
  speckle(ctx, any, 40, 'rgba(80,58,90,.06)');
  for (const x of [1.8, 5]) {
    thing(ctx, x, 1.6, 2.4, 2, '#efe6e8', 0.7);
    fan(ctx, x + 1.2, 2.6, 0.75);
  }
  thing(ctx, 2, 5, 0.4, 3.4, '#c0abb8', 0.2);
  thing(ctx, 2, 8, 4.6, 0.4, '#c0abb8', 0.2);
  thing(ctx, 6.4, 5.6, 1.8, 1.8, '#d39a84', 0.4);
});

const gardenRoof = flat('#c39880', '#ecd6c4', (ctx, any) => {
  for (let i = 1; i < 14; i++) fill(ctx, 0.5, 0.5 + i * 0.66, 9, 0.06, 'rgba(70,40,60,.26)');
  for (const [x, y, w, h] of [[1, 1, 7.8, 1.3], [1, 2.3, 1.3, 5.4], [6.4, 6.6, 2.5, 2.3]]) {
    thing(ctx, x, y, w, h, '#80605a', 0.25);
    for (let i = 0; i < w * h * 1.5; i++) bush(ctx, x + any(0.3, w - 0.3), y + any(0.3, h - 0.3), any(0.3, 0.62));
  }
  shade(ctx, 4.6, 5, 1.45, '#f6e4ca', '#d0737a');
  fill(ctx, 3.4, 7.4, 1.9, 0.8, '#eddcc8');
});

const poolRoof = flat('#d3bab6', '#f2e0d6', (ctx, any) => {
  for (const [grow, color] of [[0.4, '#f4e8de'], [0, '#58a8b0']]) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(1.8 - grow, 1.9 - grow, 4.2 + grow * 2, 6.2 + grow * 2, 1.1 + grow);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(206,242,232,.7)';
  ctx.lineWidth = 0.16;
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    ctx.arc(any(2.6, 5), any(3, 7.2), any(0.4, 0.9), any(0, 3), any(3.4, 5));
    ctx.stroke();
  }
  disc(ctx, 3, 6.6, 0.6, '#f7cd62');
  disc(ctx, 3, 6.6, 0.28, '#58a8b0');
  for (const y of [1.6, 3, 7]) thing(ctx, 7.2, y, 1.7, 0.8, '#f6e4cc', 0.2);
  shade(ctx, 8, 5.4, 1.05, '#efbb66', '#f8e8d0');
});

const washRoof = flat('#5f8698', '#f0e2d2', (ctx) => {
  [[3.1, '#f6e8d0'], [2.45, '#c45f72'], [1.75, '#f6e8d0'], [1.05, '#c45f72']].forEach(([rad, color]) => disc(ctx, 5, 5, rad, color));
  for (const [x, y, rad] of [[1.5, 3.4, 0.5], [2.1, 2.7, 0.3], [8.5, 6.6, 0.55], [8.1, 7.4, 0.3], [8.4, 3.2, 0.28], [1.6, 6.9, 0.28]]) {
    disc(ctx, x, y, rad, '#c8e0e2');
    disc(ctx, x - rad * 0.3, y - rad * 0.3, rad * 0.3, '#fff');
  }
  ctx.font = '1.75px Chango, sans-serif';
  ctx.lineWidth = 0.55;
  ctx.strokeStyle = '#33485c';
  for (const [words, y, color] of [['CAR WASH', 1.75, '#fff0d0'], ['DROP IN', 8.35, '#ffd673']]) {
    ctx.strokeText(words, 5, y, 8.4);
    ctx.fillStyle = color;
    ctx.fillText(words, 5, y, 8.4);
  }
});

const skylightRoof = flat('#a18996', '#e6d2d0', (ctx) => {
  for (let i = 0; i < 9; i++) {
    const x = 1.15 + (i % 3) * 2.75;
    const y = 1.25 + Math.floor(i / 3) * 2.7;
    fill(ctx, x - 0.15, y - 0.15, 2.4, 2.2, '#6d5a72');
    lit(ctx, x, y, 2.1, 1.9, i % 4 === 2 ? '214,142,100' : '226,176,122', 0.3);
    fill(ctx, x + 0.98, y, 0.14, 1.9, '#6d5a72');
  }
});

const solarRoof = flat('#d0c0ca', '#f8ece8', (ctx) => {
  for (let i = 0; i < 6; i++) {
    const x = 1.6 + (i % 2) * 3.7;
    const y = 1.5 + (i >> 1) * 2.6;
    thing(ctx, x, y, 3.2, 1.5, '#4f5a8c', 0.35);
    for (let k = 1; k < 4; k++) fill(ctx, x + k * 0.8, y, 0.07, 1.5, '#97a0c6');
    fill(ctx, x, y + 0.7, 3.2, 0.07, '#97a0c6');
  }
});

const courtRoof = flat('#b0747a', '#e8d2c8', (ctx) => {
  fill(ctx, 1.3, 1.3, 7.4, 7.4, '#6a9690');
  ctx.strokeStyle = '#f4e6d4';
  ctx.lineWidth = 0.16;
  ctx.strokeRect(1.6, 1.6, 6.8, 6.8);
  ctx.strokeRect(3.7, 1.6, 2.6, 1.9);
  ctx.strokeRect(3.7, 6.5, 2.6, 1.9);
  ctx.beginPath();
  ctx.arc(5, 5, 1.2, 0, TAU);
  ctx.moveTo(1.6, 5);
  ctx.lineTo(8.4, 5);
  ctx.stroke();
});

/** One crossing with half a block to every side, in units. */
function streets(ctx) {
  ctx.scale(256 / STEP, 256 / STEP);
  ctx.translate(STEP / 2, STEP / 2);
  fill(ctx, -6, -6, 12, 12, '#94808f');
  const arms = (draw) => {
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2);
      draw();
    }
  };
  arms(() => fill(ctx, -1.9, -6, 3.8, 6, '#b39da8'));
  arms(() => {
    fill(ctx, -1.4, -6, 2.8, 6, '#6b5773');
    for (let i = 0; i < 5; i++) fill(ctx, -1.26 + i * 0.54, -2.15, 0.34, 0.6, '#b8a2a8');
    for (let i = 0; i < 4; i++) fill(ctx, -0.05, -5.9 + i * 0.95, 0.1, 0.5, '#b0987f');
  });
  arms(() => {
    const g = ctx.createRadialGradient(-1.7, -1.7, 0, -1.7, -1.7, 1.5);
    g.addColorStop(0, 'rgba(255,220,150,.9)');
    g.addColorStop(1, 'rgba(255,196,120,0)');
    fill(ctx, -3.2, -3.2, 3, 3, g);
  });
}

function signs(ctx) {
  for (const [y, h, back, rim] of [[0, 112, '#44707e', '#ffd88e'], [112, 96, '#c25f86', '#ffe0b6']]) {
    fill(ctx, 0, y, 256, h, rim);
    fill(ctx, 7, y + 7, 242, h - 14, back);
  }
  ctx.fillStyle = '#fff3da';
  ctx.font = '48px Chango, sans-serif';
  ctx.fillText('MIND', 128, 34, 220);
  ctx.fillText('THE GAP', 128, 80, 226);
  ctx.font = '42px Chango, sans-serif';
  ctx.fillText('DONUT', 128, 142, 226);
  ctx.fillText('FALL', 128, 181, 226);

  // Crane work, a white patch for whatever has no picture, and a small car seen from above, driving left.
  fill(ctx, 0, 208, 48, 48, '#8a6260');
  ctx.strokeStyle = '#ffc85e';
  ctx.lineWidth = 6;
  ctx.strokeRect(0, 206, 48, 52);
  ctx.beginPath();
  ctx.moveTo(0, 208);
  ctx.lineTo(48, 256);
  ctx.moveTo(48, 208);
  ctx.lineTo(0, 256);
  ctx.stroke();
  fill(ctx, 48, 208, 208, 48, '#fff');
  fill(ctx, 122, 212, 13, 40, '#54486a');
  fill(ctx, 165, 214, 10, 36, '#54486a');
  fill(ctx, 137, 212, 26, 2, '#54486a');
  fill(ctx, 137, 250, 26, 2, '#54486a');
  for (const y of [211, 241]) {
    lit(ctx, 96, y, 8, 12, '255,240,196');
    lit(ctx, 187, y, 5, 12, '255,96,76');
  }
}

/** Grass with gravel walks, for round the tower and for other places that need a rest. */
function park(ctx, r) {
  const any = (a, b) => a + (b - a) * r();
  ctx.scale(25.6, 25.6);
  fill(ctx, 0, 0, 10, 10, '#8ba566');
  for (let i = 0; i < 40; i++) disc(ctx, any(0, 10), any(0, 10), any(0.3, 0.9), i % 2 ? 'rgba(62,92,66,.18)' : 'rgba(206,200,120,.18)');
  ctx.strokeStyle = '#d6bfa6';
  ctx.lineWidth = 0.75;
  ctx.beginPath();
  ctx.arc(5, 5, 3.1, 0, TAU);
  for (let a = Math.PI / 4; a < TAU; a += Math.PI / 2) {
    ctx.moveTo(5 + Math.cos(a) * 3.1, 5 + Math.sin(a) * 3.1);
    ctx.lineTo(5 + Math.cos(a) * 8, 5 + Math.sin(a) * 8);
  }
  ctx.stroke();
  disc(ctx, 5, 5, 1.75, '#d6bfa6');
  disc(ctx, 5, 5, 1.4, '#5fa3a8');
  disc(ctx, 5, 5, 0.5, '#c9e6e2');
  for (let i = 0; i < 70; i++) {
    const a = any(0, TAU);
    disc(ctx, 5 + Math.cos(a) * any(3.7, 4.3), 5 + Math.sin(a) * any(3.7, 4.3), 0.11, ['#f0a3b4', '#f6d27a', '#fbeede'][i % 3]);
  }
}

/** A building site: a fence, wheel tracks, the pad of a crane, a digger and what it is waiting for. */
function siteLot(ctx, r) {
  const any = (a, b) => a + (b - a) * r();
  ctx.scale(25.6, 25.6);
  fill(ctx, 0, 0, 10, 10, '#c59a76');
  speckle(ctx, any, 40, 'rgba(110,70,64,.1)');
  ctx.strokeStyle = 'rgba(96,60,60,.3)';
  ctx.lineWidth = 0.28;
  for (const d of [0, 0.75]) {
    ctx.beginPath();
    ctx.moveTo(0, 4 + d);
    ctx.bezierCurveTo(4, 4.4 + d, 4 + d, 2.6 + d, 6.4, 2.4 + d);
    ctx.stroke();
  }
  for (let i = 0; i < 20; i++) {
    const color = i % 2 ? '#ffca55' : '#54425e';
    for (const [x, y, w, h] of [[i / 2, 0, 0.5, 0.34], [i / 2, 9.66, 0.5, 0.34], [0, i / 2, 0.34, 0.5], [9.66, i / 2, 0.34, 0.5]]) fill(ctx, x, y, w, h, color);
  }
  thing(ctx, 0.9, 0.9, 2.2, 2.2, '#cfc0c4', 0.2);
  thing(ctx, 8.1, 0.8, 1.2, 0.8, '#d2806a', 0.4);
  thing(ctx, 8.1, 1.7, 1.2, 0.8, '#c77262', 0.4);
  for (const y of [5.4, 5.9, 6.4]) thing(ctx, 0.8, y, 2, 0.3, '#ecd09a', 0.2);
  // The digger: tracks, house, cab, arm and shovel.
  for (const y of [1, 2.35]) thing(ctx, 5.3, y, 2.1, 0.45, '#5a4a62', 0.2);
  thing(ctx, 5.5, 1.2, 1.7, 1.4, '#ffc64a', 0.4);
  thing(ctx, 5.6, 1.35, 0.8, 0.7, '#7e93a8', 0.1);
  thing(ctx, 4, 2.1, 1.6, 0.3, '#f0b23c', 0.2);
  thing(ctx, 3.5, 1.85, 0.6, 0.8, '#6a5a76', 0.1);
}

const PICTURES = [
  facade(0.16, offices), facade(0.18, flats), facade(0.16, bands), facade(0.12, glass),
  plainRoof, tarRoof, gardenRoof, poolRoof,
  washRoof, skylightRoof, solarRoof, courtRoof,
  streets, signs, park, siteLot,
];

// ---------------------------------------------------------------- building blocks

const tone = new THREE.Color();
const tone2 = new THREE.Color();
const mix = (a, b, k) => tone.set(a).lerp(tone2.set(b), k).getHex();
const dim = (color, k) => mix(color, 0x4a3050, k);
const pickFrom = (r, list) => list[Math.floor(r() * list.length)];

/** Collects coloured, pictured faces for one big mesh. */
class Pile {
  constructor() {
    this.data = { position: [], normal: [], color: [], uv: [], loose: [] };
    this.index = [];
  }

  /** Corners run counter-clockwise seen from the front, the lower two first. `loose` is for the lower two and the upper two. */
  quad(a, b, c, d, low, high = low, at = PLAIN, loose = [0, 0]) {
    const D = this.data;
    const n = D.position.length / 3;
    const [ux, uy, uz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const [vx, vy, vz] = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    for (const p of [a, b, c, d]) {
      D.position.push(p[0], p[1], p[2]);
      D.normal.push(nx / l, ny / l, nz / l);
    }
    tone.set(low);
    tone2.set(high);
    D.color.push(tone.r, tone.g, tone.b, tone.r, tone.g, tone.b, tone2.r, tone2.g, tone2.b, tone2.r, tone2.g, tone2.b);
    D.uv.push(at[0], at[1], at[2], at[1], at[2], at[3], at[0], at[3]);
    D.loose.push(loose[0], loose[0], loose[1], loose[1]);
    this.index.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }

  /** A flat piece seen from above: x and z are its middle. */
  slab(x, y, z, w, d, color, at) {
    this.quad([x - w / 2, y, z + d / 2], [x + w / 2, y, z + d / 2], [x + w / 2, y, z - d / 2], [x - w / 2, y, z - d / 2], color, color, at);
  }

  /** A block standing on y. `sides` lists the walls it has: front, left, right, back. */
  block(x, y, z, w, h, d, low, high, { top = high, roof, wall, sides = 'flr' } = {}) {
    const x0 = x - w / 2;
    const x1 = x + w / 2;
    const z0 = z - d / 2;
    const z1 = z + d / 2;
    const y1 = y + h;
    const side = (k, wide, [ax, az], [bx, bz]) => {
      if (sides.includes(k)) this.quad([ax, y, az], [bx, y, bz], [bx, y1, bz], [ax, y1, az], low, high, wall ? wall(wide, h) : PLAIN);
    };
    side('f', w, [x0, z1], [x1, z1]);
    side('l', d, [x0, z0], [x0, z1]);
    side('r', d, [x1, z1], [x1, z0]);
    side('b', w, [x1, z0], [x0, z0]);
    if (top !== null) this.slab(x, y1, z, w, d, top, roof);
  }

  /** Takes in a painted geometry and frees it. */
  add(geo, loose = 0) {
    const D = this.data;
    const { position, normal, color } = geo.attributes;
    const n = D.position.length / 3;
    for (let i = 0; i < position.count; i++) {
      D.position.push(position.getX(i), position.getY(i), position.getZ(i));
      D.normal.push(normal.getX(i), normal.getY(i), normal.getZ(i));
      D.color.push(color.getX(i), color.getY(i), color.getZ(i));
      D.uv.push((PLAIN[0] + PLAIN[2]) / 2, (PLAIN[1] + PLAIN[3]) / 2);
      D.loose.push(loose);
      if (!geo.index) this.index.push(n + i);
    }
    if (geo.index) for (const i of geo.index.array) this.index.push(n + i);
    geo.dispose();
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    const D = this.data;
    for (const k in D) g.setAttribute(k, new THREE.Float32BufferAttribute(D[k], k === 'uv' ? 2 : k === 'loose' ? 1 : 3));
    g.setIndex(this.index);
    return g;
  }
}

/**
 * A round, smooth skin with one clean colour for each cell. at(u, a) gives its points: u goes
 * from 0 to 1 upward, a once round from x toward z. color(row, column) paints the cells.
 */
function skin(rows, cols, at, color) {
  const pos = [];
  const index = [];
  const hue = [];
  for (let i = 0; i <= rows; i++) for (let j = 0; j < cols; j++) pos.push(...at(i / rows, (j / cols) * TAU));
  const apart = (a, b) => Math.hypot(pos[a * 3] - pos[b * 3], pos[a * 3 + 1] - pos[b * 3 + 1], pos[a * 3 + 2] - pos[b * 3 + 2]) > 1e-4;
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      const a = i * cols + j;
      const b = i * cols + ((j + 1) % cols);
      tone.set(color(i, j));
      for (const f of [[a, a + cols, b + cols], [a, b + cols, b]]) {
        if (!apart(f[0], f[1]) || !apart(f[1], f[2]) || !apart(f[2], f[0])) continue; // no area where a row closes to a point
        index.push(...f);
        for (let k = 0; k < 3; k++) hue.push(tone.r, tone.g, tone.b);
      }
    }
  }
  const shared = new THREE.BufferGeometry();
  shared.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  shared.setIndex(index);
  shared.computeVertexNormals();
  const g = shared.toNonIndexed();
  g.setAttribute('color', new THREE.Float32BufferAttribute(hue, 3));
  shared.dispose();
  return g;
}

// ---------------------------------------------------------------- the city

const WALLS = [0xc7805f, 0xd8a27c, 0xb77a86, 0x8d7899, 0xcda295, 0xa66e6c, 0x7c87a3, 0xdcb488, 0x93998a];
const TOPS = [0xa98a94, 0x927a92, 0xc78d70, 0x7d90aa, 0xa58c84, 0xcfb18c, 0x8f9f8a]; // tints for the roofs

function buildCity(tile, low) {
  const p = new Pile();
  const r = rand(14);
  // The ground runs on until the haze has swallowed it.
  const rings = [22, 60, 95, 135, 185, 290];
  const at = (rad, k) => [Math.sin((k / 12) * TAU) * rad, STREET - 0.4, -Math.cos((k / 12) * TAU) * rad];
  for (let i = 1; i < rings.length; i++) {
    for (let j = 0; j < 12; j++) p.quad(at(rings[i - 1], j), at(rings[i - 1], j + 1), at(rings[i], j + 1), at(rings[i], j), 0x7d6474);
  }
  for (let j = -6; j <= 3; j++) {
    for (let i = -7; i <= 6; i++) p.slab(6 + i * STEP, STREET, j * STEP - 6, STEP, STEP, 0xffffff, STREETS);
  }
  tower(p, r, tile);
  for (let j = 3; j >= -6; j--) {
    for (let i = -6; i <= 6; i++) {
      if (Math.abs(i) > (j < 0 ? 6 : j < 3 ? 5 : 2)) continue; // no camera ever looks there
      (PLACES[`${i} ${j}`] || block)(p, r, i * STEP, j * STEP);
    }
  }
  skyline(p, r, low ? 75 : 150);
  return p.geometry();
}

/** The tower itself. `tile` is half of what the last four tiles measure: it has to stay well inside, or falling cars would hit it. */
function tower(p, r, tile) {
  const w = tile * 1.42;
  const foot = 0xe0b49c;
  const head = 0xffead0;
  const storeys = 4;
  const h = (-3.4 - STREET) / storeys;
  for (let i = 0; i < storeys; i++) {
    const y = STREET + i * h;
    const a = mix(foot, head, i / storeys);
    const b = mix(foot, head, (i + 1) / storeys);
    p.block(0, y, 0, w, h - 0.7, w, a, b, { top: null, wall: (wide, tall) => windows(r, 0, 4, tall), sides: 'flrb' });
    p.block(0, y + h - 0.7, 0, w + 0.3, 0.7, w + 0.3, b, 0xfff0d6, { sides: 'flrb' });
    for (const k of [-1, 1]) {
      p.block(k * (w / 2 - 0.1), y, w / 2, 0.42, h - 0.7, 0.3, b, 0xffe6c6, { top: null });
      p.block(k * (w / 2), y, -w / 2 + 0.1, 0.3, h - 0.7, 0.42, b, 0xffe6c6, { top: null, sides: 'flrb' });
    }
  }
  p.block(0, STREET, w / 2 + 0.7, 1.9, 1, 1.5, 0x8a4f58, 0xc96f6a, { top: 0xd98478 }); // the porch
  // It widens under the floor.
  const [a, b] = [w / 2 + 0.15, tile * 0.88];
  const flare = (x0, z0, x1, z1) => p.quad([x0 * a, -3.4, z0 * a], [x1 * a, -3.4, z1 * a], [x1 * b, -1.6, z1 * b], [x0 * b, -1.6, z0 * b], 0xf0d0b0, 0xa07a80);
  flare(-1, 1, 1, 1);
  flare(1, 1, 1, -1);
  flare(1, -1, -1, -1);
  flare(-1, -1, -1, 1);
}

/** One building. Its height is counted from the street, and walls that no camera can see are left out. Returns the height of its roof. */
function house(p, r, x, z, w, d, h, { color = pickFrom(r, WALLS), style = Math.floor(r() * 4), roof = PLAIN_ROOF, tint = pickFrom(r, TOPS) } = {}) {
  const foot = dim(color, 0.42);
  const parts = Math.ceil(h / 14);
  const sides = Math.abs(x) > 40 ? (x > 0 ? 'fl' : 'fr') : 'flr';
  const wall = (wide, tall) => windows(r, style, wide, tall);
  for (let i = 0; i < parts; i++) {
    const [a, b] = [i / parts, (i + 1) / parts];
    p.block(x, STREET + h * a, z, w, h / parts, d, mix(foot, color, a), mix(foot, color, b), { top: null, wall, sides });
  }
  p.slab(x, STREET + h, z, w, d, tint, roof);
  return STREET + h;
}

/** Low round the tower, so that whatever falls lands on something, and tall farther out. */
function heightAt(r, x, z) {
  const k = clamp((Math.hypot(x, z) - 26) / 44, 0, 1);
  return 2.6 + r() * 2 + k * (4 + 21 * r() ** 1.5);
}

const O = 2.3; // from the middle of a block to the middle of a quarter of it
const PLANS = [
  [[-O, -O, 4.2, 4.2], [O, -O, 4.2, 4.2], [-O, O, 4.2, 4.2], [O, O, 4.2, 4.2]],
  [[-O, 0, 4.2, 8.7], [O, -O, 4.2, 4.2], [O, O, 4.2, 4.2]],
  [[0, -O, 8.7, 4.2], [-O, O, 4.2, 4.2], [O, O, 4.2, 4.2]],
  [[0, 0, 8.7, 8.7]],
];
const PICTURED = [TAR, GARDEN, SOLAR, POOL, TAR, COURT, GARDEN, SKYLIGHT];

function block(p, r, x, z) {
  const near = Math.hypot(x, z) < 46;
  const k = z > 20 ? 1 : r(); // one big house where hardly anybody looks
  let next = 64 + (x * 3 + z * 5) / STEP; // so that no two neighbours have the same roof
  for (const [dx, dz, w, d] of PLANS[k < 0.4 ? 0 : k < 0.62 ? 1 : k < 0.84 ? 2 : 3]) {
    const h = heightAt(r, x + dx, z + dz);
    const pictured = w === d && r() < 0.6;
    const roof = pictured ? PICTURED[next++ % 8] : PLAIN_ROOF;
    const y = house(p, r, x + dx, z + dz, w, d, h, { roof, tint: pictured && roof !== TAR ? pickFrom(r, [0xd8c2c4, 0xc9b6c4, 0xdcc6b8]) : pickFrom(r, TOPS) });
    if (pictured) {
      if (near && roof === GARDEN) tree(p, r, x + dx - w * 0.37, y, z + dz + d * 0.1, 0.6);
      continue;
    }
    const on = r();
    if (on < 0.24) tank(p, x + dx - w * 0.2, y, z + dz - d * 0.15, 0.75 + r() * 0.2);
    else if (on < 0.6 && near) laundry(p, r, x + dx, y, z + dz, w * 0.36);
    else p.block(x + dx + w * 0.15, y, z + dz - d * 0.2, 1.5, 1, 1.3, 0x8a6a78, 0xc9a59c);
  }
}

/** A water tower. */
function tank(p, x, y, z, s) {
  for (const k of [-0.7, 0.7]) p.block(x + k * s, y, z + 0.5 * s, 0.16, 1.4 * s, 0.16, 0x5a4152, 0x8a6a66, { top: null, sides: 'fl' });
  const part = (r0, y0, r1, y1, light, dark) => {
    const at = (u, a) => [Math.cos(a) * lerp(r0, r1, u) * s, lerp(y0, y1, u) * s, Math.sin(a) * lerp(r0, r1, u) * s];
    p.add(put(skin(1, 9, at, (i, j) => (j % 3 ? light : dark)), x, y + 1.3 * s, z));
  };
  part(1.1, 0, 1.1, 1.7, 0xc48a62, 0xab7354);
  part(1.28, 1.6, 0, 2.4, 0xc9a49c, 0xb58d8c);
}

const CLOTH = [0xf6e6cc, 0xe08a8f, 0x7fbab4, 0xeec06a, 0xa694cf, 0xf0b79a];

/** A washing line. The wind lifts it: only the hems are loose. */
function laundry(p, r, x, y, z, half) {
  for (const k of [-1, 1]) p.block(x + k * half, y, z, 0.14, 1.5, 0.14, 0x6a4c5c, 0xc9a596, { sides: 'fl' });
  p.slab(x, y + 1.45, z, half * 2, 0.07, 0xe9d6c8);
  for (let at = -half + 0.25; at < half - 0.4;) {
    const w = 0.5 + r() * 0.4;
    const h = 0.7 + r() * 0.4;
    const c = pickFrom(r, CLOTH);
    const [x0, x1, hem, line] = [x + at, x + at + w, y + 1.42 - h, y + 1.44];
    p.quad([x0, hem, z + 0.75], [x1, hem, z + 0.75], [x1, line, z], [x0, line, z], dim(c, 0.12), c, PLAIN, [0.75, 0]);
    at += w + 0.14;
  }
}

function tree(p, r, x, y, z, s) {
  const [a, b] = pickFrom(r, [[0x55704e, 0xa5b872], [0x66703f, 0xc0b464], [0x4f7060, 0x8fb18c], [0x86653f, 0xd9a95c]]);
  p.add(put(paint(new THREE.IcosahedronGeometry(s, 0), a, b), x, y + s * 1.1, z, r() * 3, r() * 3, 0), 0.12);
}

function parasol(p, x, y, z, s, a, b) {
  p.add(put(skin(1, 8, (u, w) => [Math.cos(w) * s * (1 - u), u * s * 0.5, Math.sin(w) * s * (1 - u)], (i, j) => (j % 2 ? a : b)), x, y + 0.9, z));
}

/** A board on posts, leaning back so that it can be read from up here. */
function board(p, x, y, z, w, h, at) {
  for (const k of [-0.36, 0.36]) p.block(x + k * w, y, z - h * 0.4, 0.26, 0.8 + h * 0.4, 0.26, 0x5a4152, 0x8a6a66, { top: null });
  const [x0, x1, y0, y1, back] = [x - w / 2, x + w / 2, y + 0.7, y + 0.7 + h * 0.62, z - h * 0.78];
  p.quad([x0, y0, z], [x1, y0, z], [x1, y1, back], [x0, y1, back], 0xffffff, 0xffffff, at);
}

/** Blocks with something to look at, by column and row. "0 0" is the tower's own. */
const PLACES = {
  '0 0'(p, r, x, z) {
    p.slab(x, STREET + 0.05, z, LOT, LOT, 0xf4e6e0, PARK);
    for (const [dx, dz, s] of [
      [-4, 3.9, 0.85], [4, 3.9, 0.9], [-2.6, 4.1, 0.6], [2.5, 4.2, 0.62], [-4.1, 1, 0.65], [4.1, 0.8, 0.7], [-4, -3.6, 0.85], [4, -3.7, 0.85],
    ]) tree(p, r, x + dx, STREET, z + dz, s);
    parasol(p, x - 2.7, STREET, z + 2.5, 0.8, 0xf9ead0, 0x5fa39f);
    parasol(p, x + 2.7, STREET, z + 2.3, 0.8, 0xf9ead0, 0xd9767a);
  },
  '-1 0'(p, r, x, z) {
    donutShop(p, r, x, z + O, 3);
    house(p, r, x - O, z - O, 4.2, 4.2, 2.9, { color: 0xb77a86, roof: GARDEN, tint: 0xe6d4cc });
    tank(p, x + O - 0.3, house(p, r, x + O, z - O, 4.2, 4.2, 4.2, { color: 0x8d7899, tint: 0x9c8aa6 }), z - O, 0.9);
  },
  '1 0'(p, r, x, z) {
    house(p, r, x - 0.5, z, 8, 8.8, 3.4, { color: 0x7d9aa8, style: 2, roof: WASH, tint: 0xf2e8ea });
  },
  '-1 1'(p, r, x, z) {
    house(p, r, x + O, z - O, 4.2, 4.2, 3.4, { color: 0xcda295, roof: POOL, tint: 0xf0dedc });
    tank(p, x - 2.9, house(p, r, x - O, z - O, 4.2, 4.2, 4.4, { color: 0xc7805f, tint: 0xb58f86 }), z - 2.6, 0.9);
    laundry(p, r, x, house(p, r, x, z + O, 8.7, 4.2, 3, { color: 0xa66e6c, tint: 0x9d8494 }), z + O, 3.4);
  },
  '0 1'(p, r, x, z) {
    const y = house(p, r, x - O, z - O, 4.2, 4.2, 3.7, { color: 0xd8a27c, tint: 0xb58f86 });
    laundry(p, r, x - O, y, z - 3.3, 1.6);
    laundry(p, r, x - O, y, z - 1.7, 1.6);
    const y2 = house(p, r, x + O, z - O, 4.2, 4.2, 2.8, { color: 0xb77a86, roof: GARDEN, tint: 0xecdcd2 });
    tree(p, r, x + O - 1.5, y2, z - O + 0.6, 0.7);
    house(p, r, x - O, z + O, 4.2, 4.2, 3.2, { roof: TAR, tint: 0xb39aa8 });
    house(p, r, x + O, z + O, 4.2, 4.2, 4, { roof: COURT, tint: 0xe0ccc8 });
  },
  '1 1': (p, r, x, z) => site(p, x, z, CRANES[0]),
  '-3 -2': (p, r, x, z) => site(p, x, z, CRANES[1]),
  '3 -1': (p, r, x, z) => {
    donutShop(p, r, x, z + O, 7);
    house(p, r, x - O, z - O, 4.2, 4.2, 6.2, { roof: POOL, tint: 0xe2ccca });
    house(p, r, x + O, z - O, 4.2, 4.2, 8.4, { roof: TAR });
  },
  '-2 -1'(p, r, x, z) {
    // The board hangs over the street, where a wide screen shows it beside the floor.
    board(p, x - 4.5, house(p, r, x - O, z, 4.2, 8.7, 11, { color: 0x7c87a3 }), z + 1.6, 6.4, 3.1, GAP_SIGN);
    house(p, r, x + O, z - O, 4.2, 4.2, 3.4, { roof: TAR });
    house(p, r, x + O, z + O, 4.2, 4.2, 4.2, { roof: GARDEN, tint: 0xe6d4cc });
  },
};

/** The best address in town, or so says the board. */
function donutShop(p, r, x, z, h) {
  const y = house(p, r, x, z, 8.7, 4.2, h, { color: 0xe0a0a6, style: 1, tint: 0xc98f9a });
  board(p, x + 1.7, y - 0.3, z + 1.3, 4.9, 2.4, DONUT_SIGN);
  const lean = new THREE.Matrix4().makeRotationX(0.42).setPosition(x - 2.7, y + 1.1, z + 0.1);
  const s = 1.25;
  const ringAt = (u, a) => {
    const w = u * TAU - Math.PI;
    const rad = s * (1 + 0.52 * Math.cos(w));
    return [Math.cos(a) * rad, s * 0.52 * Math.sin(w), Math.sin(a) * rad];
  };
  p.add(skin(8, 14, ringAt, (i) => (i > 3 ? 0xf59abb : 0xe0aa6c)).applyMatrix4(lean));
  const v = new THREE.Vector3();
  for (let i = 0; i < 11; i++) { // sprinkles
    const a = (i / 11) * TAU;
    const rad = s * (0.84 + 0.32 * r());
    const [cx, cz] = [Math.cos(a) * rad, Math.sin(a) * rad];
    const [lx, lz] = [Math.cos(i * 2.4) * 0.17, Math.sin(i * 2.4) * 0.17]; // the way it lies, half its length
    const at = ([along, across]) => v.set(cx + along * lx + across * lz, s * 0.53, cz + along * lz - across * lx).applyMatrix4(lean).toArray();
    p.quad(...[[-1, 0.4], [-1, -0.4], [1, -0.4], [1, 0.4]].map(at), [0xfff6e0, 0xffd873, 0x8fdcd2][i % 3]);
  }
}

// Column and row of their blocks, which side of it the mast is on, how high up the arm is, which
// way it points, and how far it swings to either side of that. An upright screen shows the first
// of them, a sideways one the second.
const CRANES = [
  { i: 1, j: 1, side: -1, top: 11.4, way: 3.5, swing: 0.45 },
  { i: -3, j: -2, side: 1, top: 21, way: -0.85, swing: 0.8 },
];
const mastAt = (c) => [c.i * STEP + c.side * 2.76, STREET + c.top, c.j * STEP - 2.76];

/** A building going up, half a storey further on the one side, and the mast of its crane. */
function site(p, x, z, crane) {
  p.slab(x, STREET + 0.05, z, LOT, LOT, 0xf0dcd2, crane.side < 0 ? SITE : mirrored(SITE));
  const [cx, cz] = [x - crane.side * 0.8, z + 1.7];
  const h = 2.3;
  for (let i = 0; i < 3; i++) {
    const y = STREET + i * h;
    const w = i < 2 ? 5.8 : 2.9;
    const at = i < 2 ? cx : cx + crane.side * 1.45;
    p.block(at, y + h - 0.45, cz, w, 0.45, 5, 0x9a7f88, 0xe6ccbc, { top: 0xb49c9e, roof: PLAIN_ROOF });
    const tall = i < 2 ? h - 0.45 : h + 0.7; // on top the posts wait for another floor
    for (const dz of [2.3, 0, -2.3]) {
      for (const dx of [-0.42, 0, 0.42]) if (i < 2 || dx) p.block(at + dx * w, y, cz + dz, 0.36, tall, 0.36, 0x8a6c74, 0xd8b8a8, { sides: 'fl' });
    }
  }
  const [mx, my, mz] = mastAt(crane);
  p.block(mx, STREET, mz, 1.1, my - STREET, 1.1, 0xffffff, 0xffffff, { wall: () => LATTICE, top: 0xffce62 });
}

/** The far end of town, thinning out into the haze. */
function skyline(p, r, count) {
  for (let i = 0; i < count; i++) {
    const a = (r() - 0.5) * 2.5;
    const d = 84 + 150 * r();
    const x = Math.sin(a) * d;
    const z = -Math.cos(a) * d;
    if (Math.abs(x) < 82 && z > -84) continue;
    const w = 6 + r() * 7;
    const h = 8 + 28 * r() ** 1.6;
    const c = pickFrom(r, WALLS);
    const style = Math.floor(r() * 4);
    const y = STREET + h;
    const sides = x > 0 ? 'fl' : 'fr';
    const wall = (wide, tall) => windows(r, style, wide, tall);
    p.block(x, STREET, z, w, h, w, dim(c, 0.5), c, { top: pickFrom(r, TOPS), roof: PLAIN_ROOF, wall, sides });
    // A few end in steps and a needle.
    if (i % 9) continue;
    p.block(x, y, z, w * 0.66, h * 0.2, w * 0.66, c, 0xf0cfae, { sides });
    p.block(x, y + h * 0.2, z, w * 0.36, h * 0.16, w * 0.36, c, 0xf0cfae, { sides });
    p.add(put(paint(cone(w * 0.18, h * 0.5, 4), c, 0xffe6c0), x, y + h * 0.61, z, 0, Math.PI / 4, 0));
  }
}

// ---------------------------------------------------------------- things that move out there

/** Puts copy `i` somewhere, turned by `angle` about the upright axis. */
function place(mesh, i, x, y, z, angle, sx = 1, sy = 1, sz = 1) {
  const m = mesh.instanceMatrix.array;
  const o = i * 16;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  m[o] = c * sx;
  m[o + 2] = -s * sx;
  m[o + 5] = sy;
  m[o + 8] = s * sz;
  m[o + 10] = c * sz;
  m[o + 12] = x;
  m[o + 13] = y;
  m[o + 14] = z;
}

/**
 * Tiny cars. The whole town shares one set of traffic lights: first everybody on the streets
 * running away from us drives one block, then everybody on the streets across, so they never meet.
 */
function makeTraffic(material, low) {
  const p = new Pile();
  p.block(0, 0.08, 0, 0.78, 0.46, 1.56, 0x9d919c, 0xffffff, { top: null, sides: 'flrb' });
  p.quad([0.39, 0.54, 0.78], [0.39, 0.54, -0.78], [-0.39, 0.54, -0.78], [-0.39, 0.54, 0.78], 0xffffff, 0xffffff, CAR);
  const r = rand(9);
  const colors = [0xffd766, 0xf08a74, 0xfff0dc, 0x8fcac6, 0xb9a2e6, 0xf7b0b6, 0xa9b8dc];
  const list = [];
  // A lane is a street, the way it runs, and where its cars may be. They wait in front of the crossing.
  const lane = (away, street, way, from, to, share) => {
    for (let c = from; c <= to; c++) {
      if (r() > share * (low ? 0.5 : 1)) continue;
      const queue = r() < 0.3 ? 2 : 1;
      for (let q = 0; q < queue; q++) list.push({ away, street, way, from, span: to - from + 1, c: c - from, back: 2.9 + q * 2.1 });
    }
  };
  for (const i of [-1, 0]) for (const w of [-1, 1]) lane(true, i, w, -5, 2, 0.7);
  for (const w of [-1, 1]) lane(false, 1, w, -3, 2, 0.75);
  for (const i of [-5, -4, -3, -2, 1, 2, 3, 4]) lane(true, i, i % 2 ? 1 : -1, -6, 0, 0.36);
  for (const j of [0, -1, -2, -3, -4]) for (const w of [-1, 1]) lane(false, j, w, -6, 5, 0.22);
  const mesh = new THREE.InstancedMesh(p.geometry(), material, list.length);
  list.forEach((car, i) => {
    mesh.setColorAt(i, tone.set(pickFrom(r, colors)));
    const angle = car.away ? (car.way > 0 ? 0 : Math.PI) : (car.way * Math.PI) / 2;
    place(mesh, i, 0, 0, 0, angle, 1, 1, r() < 0.14 ? 1.5 : 1); // one in seven is a bus
  });
  const m = mesh.instanceMatrix.array;
  const go = (k) => {
    const f = clamp(k * 2.3, 0, 1);
    return f * f * (3 - 2 * f);
  };
  return {
    mesh,
    update(t) {
      const n = Math.floor(t / 9);
      const f = t / 9 - n;
      const across = n + go(f - 0.5); // blocks driven so far
      const away = n + go(f);
      for (let i = 0; i < list.length; i++) {
        const car = list[i];
        const c = (car.c + car.way * (car.away ? away : across)) % car.span;
        const along = 6 + ((c + car.span) % car.span + car.from) * STEP - car.way * car.back;
        const beside = 6 + car.street * STEP + 0.7 * (car.away ? -car.way : car.way);
        m[i * 16 + 12] = car.away ? beside : along;
        m[i * 16 + 13] = STREET;
        m[i * 16 + 14] = (car.away ? along : beside) - STEP;
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

/** The arms of the two cranes. */
function makeCranes(material) {
  const masts = CRANES.map(mastAt);
  const p = new Pile();
  const beam = { wall: () => LATTICE, roof: LATTICE, top: 0xffffff, sides: 'flrb' };
  for (let i = 0; i < 4; i++) p.block(1.4 + i * 2.2, 0, 0, 2.2, 0.7, 0.8, 0xffffff, 0xffffff, beam);
  p.block(-1.9, 0, 0, 2.8, 0.7, 0.8, 0xffffff, 0xffffff, beam);
  p.block(-3, -0.8, 0, 1.4, 1.7, 1.3, 0x8d7480, 0xd8bfb6, { sides: 'flrb' });
  p.block(0.1, -0.3, 0.6, 1.1, 1.3, 1.1, 0xc9705c, 0xf6d0a0, { sides: 'flrb' });
  p.block(6.6, -5, 0, 0.09, 5, 0.09, 0x5a4152, 0x5a4152, { sides: 'fl', top: null });
  p.block(6.6, -6.3, 0, 1.9, 1.3, 1.4, 0x5f8a86, 0xa6d6c8, { sides: 'flrb' });
  const mesh = new THREE.InstancedMesh(p.geometry(), material, CRANES.length);
  return {
    mesh,
    update(t) {
      for (let i = 0; i < CRANES.length; i++) {
        const at = masts[i];
        place(mesh, i, at[0], at[1], at[2], CRANES[i].way + Math.sin(t * 0.15 + i * 2) * CRANES[i].swing);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

/** An airship, painted as a whale by somebody who had never seen one. */
function makeWhale(material) {
  const p = new Pile();
  const rows = [1, 0.95, 0.8, 0.6, 0.42, 0.22, 0, -0.22, -0.42, -0.62, -0.8, -0.93, -1]; // from nose to tail
  const body = (u, a) => {
    const z = rows[Math.round(u * 12)];
    const fat = Math.sqrt(1 - z * z) * (z < 0 ? 1 - 0.68 * (-z) ** 1.4 : 1);
    return [Math.cos(a) * 1.75 * fat, Math.sin(a) * 1.5 * fat + (z < 0 ? 0.55 * z * z : 0), z * 4];
  };
  p.add(skin(12, 14, body, (i, j) => {
    if (j > 6) return j === 7 || j === 13 ? 0xe2cdb8 : 0xfaead4; // the belly
    if (i === 6 || i === 9) return 0xf8dcae;
    return j === 3 ? 0x7db4c2 : 0x659dae; // a lighter panel along the back
  }));
  const fin = (pts, k) => {
    const at = pts.map(([x, y, z]) => [x * k, y, z]);
    if (k < 0) at.reverse();
    p.quad(...at, 0x568f9f, 0x659dae);
    p.quad(...at.reverse(), 0x3f6c7c);
  };
  for (const k of [-1, 1]) {
    fin([[0, 0.55, -3.5], [2.1, 0.75, -4.9], [1.7, 0.8, -5.5], [0, 0.62, -4.5]], k);
    fin([[1.45, -0.2, 1.8], [3.4, -0.5, 0.4], [2.9, -0.5, -0.3], [1.5, -0.2, 0.5]], k);
    p.add(put(paint(ball(0.27, 7, 5), INK), k * 1.3, 0.56, 2.45));
    p.add(put(paint(ball(0.1, 5, 4), 0xffffff), k * 1.38, 0.77, 2.55));
    p.add(put(paint(ball(0.32, 8, 3), 0xee9d98), k * 1.3, 0.66, 1.6, 0, 0, -k * 0.95, [1, 0.35, 1.1])); // a cheek
  }
  p.add(put(paint(tube(1, 1, 0.1, 7), 0x3f6c7c), 0, 1.36, 1.7, 0.12, 0, 0, [0.17, 1, 0.07])); // the blowhole
  p.block(0, -2.3, 0.2, 1, 0.9, 1.9, 0x8a5a4c, 0xd89a68, { sides: 'flrb' });
  const mesh = new THREE.Mesh(p.geometry(), material);
  mesh.scale.setScalar(0.88);
  return {
    mesh,
    update(t, dt, wide) {
      // Round the tower: close by on an upright screen, wider on a sideways one.
      const a = t * 0.075 + (wide ? 1.1 : -0.7);
      const w = wide ? 23 : 14.5;
      const d = 13;
      mesh.position.set(Math.sin(a) * w, -14 + Math.sin(t * 0.5) * 0.5, Math.cos(a) * d + (wide ? -7 : 0));
      mesh.rotation.set(Math.sin(t * 0.7) * 0.04, Math.atan2(Math.cos(a) * w, -Math.sin(a) * d) + Math.sin(t * 1.1) * 0.05, Math.sin(t * 0.6) * 0.06);
    },
  };
}

// x, y and z, size, tint. The first hangs beside a far corner of the floor on sideways screens and
// has to stay clear of it: next to the edge its stripes could be taken for more floor.
const BALLOONS = [
  [-24, -15, -27, 0.8, 0xffffff], [27, -8, -66, 1.1, 0xffd29c], [-46, -6, -84, 1.3, 0xffffff], [70, -5, -92, 1.4, 0xffb8a4],
];

function makeBalloons(material) {
  const p = new Pile();
  const outline = [[0.42, -4.2], [1.5, -2.6], [2.65, -0.8], [3, 0.7], [2.5, 2.1], [1.4, 3], [0, 3.3]];
  p.add(skin(6, 12, (u, a) => {
    const [rad, y] = outline[Math.round(u * 6)];
    return [Math.cos(a) * rad, y, Math.sin(a) * rad];
  }, (i, j) => (i === 2 ? 0xf6c26c : j % 2 ? 0xfff0d8 : 0x8f9fd6)));
  p.block(0, -6.2, 0, 1.1, 1, 1.1, 0x7a4a40, 0xc9925f, { sides: 'flrb' });
  for (const k of [-1, 1]) p.quad([k * 0.5 - 0.05, -5.2, 0.5], [k * 0.5 + 0.05, -5.2, 0.5], [k * 0.4 + 0.05, -4.1, 0.2], [k * 0.4 - 0.05, -4.1, 0.2], 0x6a4c5c);
  const mesh = new THREE.InstancedMesh(p.geometry(), material, BALLOONS.length);
  BALLOONS.forEach((b, i) => mesh.setColorAt(i, tone.set(b[4])));
  return {
    mesh,
    update(t) {
      for (let i = 0; i < BALLOONS.length; i++) {
        const b = BALLOONS[i];
        place(mesh, i, b[0] + Math.sin(t * 0.06 + i * 2) * 2.5, b[1] + Math.sin(t * 0.4 + i) * 0.7, b[2], t * 0.05 + i, b[3], b[3], b[3]);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

/** A flock that circles the tower and scatters when somebody comes down through it. */
function makePigeons(material) {
  const p = new Pile();
  // The wings are raised here and flattened to flap, so their upper side always shows.
  const wing = (k) => {
    const both = (pts, low, high) => {
      const at = pts.map(([x, y, z]) => [x * k, y, z]);
      if (k < 0) at.reverse();
      p.quad(...at, low, high);
      p.quad(...at.reverse(), dim(low, 0.3), dim(high, 0.3));
    };
    both([[0.08, 0, 0.2], [0.34, 0.16, 0.26], [0.34, 0.16, -0.06], [0.08, 0, -0.16]], 0xe9e2ee, 0xe9e2ee);
    both([[0.34, 0.16, 0.26], [0.7, 0.4, 0.04], [0.66, 0.38, -0.08], [0.34, 0.16, -0.06]], 0xcfc4da, 0x8a7c98);
  };
  wing(1);
  wing(-1);
  p.quad([0.05, 0.02, -0.3], [0.16, 0.02, -0.62], [-0.16, 0.02, -0.62], [-0.05, 0.02, -0.3], 0xb3a6c2, 0x8a7c98);
  p.add(put(paint(new THREE.OctahedronGeometry(0.14), 0x93869f, 0xd2c8dc), 0, 0, 0, 0, 0, 0, [0.9, 0.9, 2.7]));
  const count = 12;
  const mesh = new THREE.InstancedMesh(p.geometry(), material, count);
  const flock = { fright: 0, way: 0, beat: 0 }; // how scared, how far round, how many wing beats
  return {
    mesh,
    startle() {
      flock.fright = 1;
    },
    update(t, dt, wide) {
      flock.fright = ease(flock.fright, 0, 0.9, dt);
      flock.way += dt * (0.3 + flock.fright * 0.6);
      flock.beat += dt * (11 + flock.fright * 9);
      const { fright, way, beat } = flock;
      for (let i = 0; i < count; i++) {
        const b = way - i * 0.085 + Math.sin(t * 0.4 + i * 2.1) * 0.1;
        const rad = (wide ? 17 : 11.5) + Math.sin(i * 4.7) * 1.9 + fright * 5 * Math.abs(Math.sin(i * 2.3));
        const effort = clamp(Math.sin(t * 0.7 + i * 0.4) + 0.5 + fright, 0.25, 1); // now and then they glide
        const flap = 0.35 + 0.75 * effort * (0.5 + 0.5 * Math.sin(beat + i * 1.9));
        const x = Math.sin(b) * rad * (wide ? 1.25 : 1);
        const y = -9 + Math.sin(i * 3.1 + t * 0.5) * 1.3 + fright * 2.4;
        place(mesh, i, x, y, Math.cos(b) * rad * 0.8 + (wide ? -5 : 3), b + Math.PI / 2, 1, flap, 1);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

// ---------------------------------------------------------------- the wind

const RUN = 46; // how far the wind carries a streak before it comes round again, on the biggest floor
const CURL = 1.3; // size of the loop that some of them make

/**
 * Streaks and leaves, all in one mesh that the graphics chip moves by itself. A streak is a
 * ribbon on the way across the floor, low enough for every car to be in front of it. Each time
 * round it takes another lane. Beyond the edge of the floor it fades.
 */
function makeStreaks() {
  const corner = []; // of a leaf
  const mark = []; // how far behind the head, which edge of the ribbon, a number of its own, where it curls (or -1 for a leaf)
  const hue = [];
  const index = [];
  const streaks = 17;
  for (let i = 0; i < streaks; i++) {
    const curls = i % 3 === 1;
    const steps = curls ? 44 : 9;
    for (let j = 0; j <= steps; j++) {
      const n = corner.length / 3;
      for (const side of [-1, 1]) {
        corner.push(0, 0, 0);
        mark.push(j / steps, side, (i + 0.5) / streaks, curls ? 18 + ((i * 7) % 11) : 999);
        hue.push(1, 0.98, 0.94);
      }
      if (j) index.push(n - 2, n - 1, n, n, n - 1, n + 1);
    }
  }
  for (let i = 0; i < 20; i++) {
    const n = corner.length / 3;
    const paper = i % 5 === 0;
    const [w, d] = paper ? [0.27, 0.35] : [0.32, 0.17];
    tone.set(paper ? 0xfff6e4 : [0xd9a040, 0xa89c4c, 0xcf8f52, 0xe6bd62][i % 4]);
    for (const [x, z] of paper ? [[-w, -d], [-w, d], [w, d], [w, -d]] : [[-w, 0], [0, d], [w, 0], [0, -d]]) {
      corner.push(x, 0, z);
      mark.push(0, 0, (i + 0.5) / 20, -1);
      hue.push(tone.r, tone.g, tone.b);
    }
    index.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(corner, 3));
  geo.setAttribute('mark', new THREE.Float32BufferAttribute(mark, 4));
  geo.setAttribute('hue', new THREE.Float32BufferAttribute(hue, 3));
  geo.setIndex(index);
  const uniforms = {
    gone: { value: 0 }, blow: { value: 0 }, warn: { value: 0 }, size: { value: 1 }, span: { value: 1 },
    dir: { value: new THREE.Vector2(0, 1) }, edge: { value: new THREE.Vector2(1, 1) },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: `
      attribute vec4 mark;
      attribute vec3 hue;
      uniform float gone, blow, warn, size, span;
      uniform vec2 dir, edge;
      varying vec4 vColor;
      varying float vSide;
      float hash(float n) { return fract(sin(n * 91.345) * 4745.545); }
      void main() {
        const float R = ${CURL.toFixed(2)};
        float seed = mark.z;
        float run = gone * (.8 + .4 * hash(seed + 3.)) + seed * 7. * ${RUN.toFixed(1)};
        float lap = floor(run / ${RUN.toFixed(1)});
        float head = run - lap * ${RUN.toFixed(1)};
        float lane = (fract(seed * 5. + lap * .618) * 2. - 1.) * span;
        vec3 p;
        if (mark.w > 0.) {
          float s = head - mark.x * mix(8., 14., blow);
          float k = clamp((s - mark.w) / R, 0., 6.2832); // how far round the loop
          float bend = hash(seed * 5.) < .5 ? -1. : 1.;
          float sway = s * .21 + seed * 40.;
          float inside = step(1e-4, k) * step(k, 6.283);
          vec2 way = normalize(vec2(1. - inside * (.62 - cos(k)), inside * bend * sin(k) + .1 * cos(sway)));
          float wide = smoothstep(0., .22, mark.x) * pow(1. - mark.x, .6) * mix(.28, .36, blow) * mix(.75, 1.35, hash(seed * 11.));
          p = vec3(s - .62 * k * R + R * sin(k), .07 + .1 * hash(seed * 7.), lane + bend * R * (1. - cos(k)) + .48 * sin(sway));
          p.xz += vec2(-way.y, way.x) * mark.y * wide;
          float few = step(hash(seed * 29.), .7 + .3 * blow); // only some of them give the warning
          vColor = vec4(hue, pow(warn, .5) * few * mix(.85, 1., blow));
        } else {
          float a = head * 1.3 + seed * 40.;
          float b = head * .9 + seed * 70.;
          p = position;
          p.yz = mat2(cos(a), sin(a), -sin(a), cos(a)) * p.yz;
          p.xy = mat2(cos(b), sin(b), -sin(b), cos(b)) * p.xy;
          p += vec3(head, .35 + (.2 + 1.1 * blow) * abs(sin(head * .55 + seed * 20.)), lane + sin(head * .5 + seed * 9.) * .9);
          vColor = vec4(hue * (.74 + .26 * abs(cos(a))), smoothstep(.15, .6, warn));
        }
        vSide = mark.y;
        p.x -= ${(RUN / 2 - 5).toFixed(1)};
        p *= size;
        vec4 w = modelMatrix * vec4(dir.x * p.x - dir.y * p.z, p.y, dir.y * p.x + dir.x * p.z, 1.);
        vec2 past = abs(w.xz) - edge;
        vColor.a *= 1. - smoothstep(-.4 * size, 1.7 * size, max(past.x, past.y));
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `
      varying vec4 vColor;
      varying float vSide;
      void main() {
        // A white line in a soft shade, which keeps it visible on a light floor.
        float line = 1. - smoothstep(.3, .46, abs(vSide));
        float shade = .3 * (1. - smoothstep(.3, 1., abs(vSide)));
        gl_FragColor = vec4(mix(vec3(.24, .15, .32), vColor.rgb, line), vColor.a * max(line, shade));
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  return {
    mesh,
    update(air, dt, edge) {
      uniforms.gone.value += dt * (7 * air.warn + 24 * air.blow);
      uniforms.blow.value = air.blow;
      uniforms.warn.value = air.warn;
      uniforms.size.value = edge.size;
      uniforms.span.value = (Math.abs(air.z) * edge.x + Math.abs(air.x) * edge.z) / edge.size;
      uniforms.dir.value.set(air.x, air.z);
      uniforms.edge.value.set(edge.x, edge.z);
      mesh.visible = air.warn > 0.02;
    },
  };
}

const STRIPES = 5;
const SPOKES = 10;
const SAG = [0.35, 0.75, 1, 1.12, 1.18, 1.2]; // how steeply each hoop hangs when the air is still

/**
 * The windsock. It stands on an arm from the tower, just outside a far corner of the floor, and
 * moves in as the floor gets smaller, so it is always on screen and never in front of the floor.
 */
function makeSock(towerZ) {
  const group = new THREE.Group();
  const pole = merge([
    put(paint(tube(0.11, 0.14, 4.8, 8), 0xa895a2, 0xfff6ea), 0, 0.25, 0),
    put(paint(ball(0.24, 8, 5), 0xffcf62), 0, 2.7, 0),
    put(paint(tube(0.42, 0.52, 0.4, 10), 0x5a4a62, 0x9a87a0), 0, -2.2, 0),
  ]);
  // After the pole come the stripes. Each has two rings of corners of its own, written anew every frame.
  const fixed = pole.attributes.position.count;
  const rings = STRIPES * 2;
  const geo = new THREE.BufferGeometry();
  for (const k of ['position', 'normal', 'color']) {
    const a = new Float32Array((fixed + rings * SPOKES) * 3);
    a.set(pole.attributes[k].array);
    geo.setAttribute(k, new THREE.BufferAttribute(a, 3));
  }
  pole.dispose();
  const { position, normal, color } = geo.attributes;
  const index = Array.from({ length: fixed }, (_, i) => i);
  for (let i = 0; i < rings; i++) {
    tone.set((i >> 1) % 2 ? 0xfff6ea : 0xf04a38);
    const a = fixed + i * SPOKES;
    const b = a + SPOKES;
    for (let j = 0; j < SPOKES; j++) {
      color.setXYZ(a + j, tone.r, tone.g, tone.b);
      const k = (j + 1) % SPOKES;
      if (i % 2 === 0) index.push(a + j, b + k, b + j, a + j, a + k, b + k);
    }
  }
  geo.setIndex(index);
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  mesh.frustumCulled = false;
  const arm = new THREE.Mesh(merge([
    paint(box(0.34, 0.42, 1).translate(0, 0, 0.5), 0x5f4c66, 0xa08da0),
    put(paint(box(0.2, 0.2, 0.5), 0x5f4c66), 0, -0.6, 0.76, 0.5, 0, 0),
  ]), mats().matte);
  group.add(mesh, arm);

  const hoops = Array.from({ length: STRIPES + 1 }, () => ({ out: 0, y: 0, tip: 0, rad: 0 })); // distance from the pole, height, slope, radius
  const spokes = Array.from({ length: SPOKES }, (_, j) => ({ side: Math.cos((j / SPOKES) * TAU), up: Math.sin((j / SPOKES) * TAU) }));
  const now = { yaw: -Math.PI / 2, turn: 0, lift: 0 }; // where it points, how fast that changes, how well it is filled
  return {
    group,
    update(air, t, dt, edge, wide, room) {
      const k = edge.size;
      if (wide) group.position.set(-edge.x + lerp(0.2, 3.2, room) * k, 0, -edge.z - lerp(2, 3.4, room) * k);
      else group.position.set(-edge.x + 1.7 * k, 0, -edge.z - 2.3 * k);
      mesh.scale.setScalar(k);
      const dx = -group.position.x;
      const dz = towerZ - group.position.z;
      arm.position.y = -2.3 * k;
      arm.rotation.y = Math.atan2(dx, dz);
      arm.scale.set(k, k, Math.hypot(dx, dz));

      // Swings round to the wind like something heavy, and fills from the mouth. In still air it
      // hangs away from the floor, sideways on the screen.
      const calm = 1 - air.warn;
      const want = (air.warn > 0.05 ? Math.atan2(air.x, air.z) : wide ? Math.PI : -Math.PI / 2) + calm * Math.sin(t * 0.7) * 0.22;
      const off = Math.atan2(Math.sin(want - now.yaw), Math.cos(want - now.yaw));
      now.turn += (off * (10 + 44 * air.warn) - now.turn * 5.5) * Math.min(dt, 0.04);
      now.yaw += now.turn * dt;
      now.lift = ease(now.lift, 0.66 * air.warn + 0.34 * air.blow, 5, dt);
      let out = 0.1;
      let y = 2.2;
      for (let i = 0; i <= STRIPES; i++) {
        const h = hoops[i];
        const flap = Math.sin(air.flap * 1.2 - i * 1.15) * (0.04 + 0.16 * air.blow) * (i / STRIPES);
        h.tip = -SAG[i] * (1 - now.lift) - 0.05 * now.lift + flap;
        h.rad = lerp(0.64, 0.36, i / STRIPES) * lerp(1 - i * 0.04, 1, now.lift);
        if (i) {
          out += Math.cos(h.tip) * 0.68;
          y += Math.sin(h.tip) * 0.68;
        }
        h.out = out;
        h.y = y;
      }
      const c = Math.cos(now.yaw);
      const s = Math.sin(now.yaw);
      let o = fixed * 3;
      for (let i = 0; i < rings; i++) {
        const h = hoops[(i + 1) >> 1];
        for (let j = 0; j < SPOKES; j++, o += 3) {
          // Square to the way this stretch of the sock points: to the side, out along the wind, and up.
          const side = spokes[j].side;
          const na = -Math.sin(h.tip) * spokes[j].up;
          const ny = Math.cos(h.tip) * spokes[j].up;
          const a = h.out + na * h.rad;
          position.array[o] = a * s + side * h.rad * c;
          position.array[o + 1] = h.y + ny * h.rad;
          position.array[o + 2] = a * c - side * h.rad * s;
          normal.array[o] = na * s + side * c;
          normal.array[o + 1] = ny;
          normal.array[o + 2] = na * c - side * s;
        }
      }
      position.needsUpdate = true;
      normal.needsUpdate = true;
    },
  };
}

// ---------------------------------------------------------------- the ventilators

/** A squat housing in a fat striped rubber ring, with a cap that turns in the wind. */
function vent(r) {
  const root = new THREE.Group();
  const bumper = skin(6, 24, (u, a) => {
    const w = lerp(-1.9, 2.3, u); // round the outside of the ring, from below to the top
    const rad = r - 0.25 + 0.25 * Math.cos(w);
    return [Math.cos(a) * rad, 0.4 + 0.28 * Math.sin(w), Math.sin(a) * rad];
  }, (i, j) => (j % 4 < 2 ? 0xf7bd36 : 0x3b3146));
  const shape = [[0.92, 0], [0.92, 0.14], [0.8, 0.2], [0.68, 0.66], [0.68, 0.76], [0.8, 0.8], [0.8, 0.92], [0.4, 0.96]];
  const housing = skin(7, 18, (u, a) => {
    const [rad, y] = shape[Math.round(u * 7)];
    return [Math.cos(a) * rad * r, y, Math.sin(a) * rad * r];
  }, (i) => [0x5a4a62, 0x6a5874, 0xcfc4d2, 0x8d7f98, 0xefe6ea, 0xf8f0ee, 0xb9aebf][i]);

  // The cap: upright blades between dark gaps, every fourth one painted so that the turning shows.
  const dome = [[0.62, 0], [0.76, 0.1], [0.78, 0.24], [0.62, 0.38], [0.34, 0.46], [0, 0.5]];
  const cap = new THREE.Mesh(skin(5, 24, (u, a) => {
    const [rad, y] = dome[Math.round(u * 5)];
    const w = a + u * 0.9;
    return [Math.cos(w) * rad * r, y, Math.sin(w) * rad * r];
  }, (i, j) => (i === 4 || (i < 4 && j % 8 === 0) ? 0x45aaa2 : j % 2 ? 0x5a4c68 : 0xfaf2ec)), mats().shiny);
  cap.position.y = 0.92;
  root.add(new THREE.Mesh(merge([housing, bumper]), mats().shiny), cap);
  return { root, cap };
}
