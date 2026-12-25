// What effects are made of. Three kinds of pools, each drawn in one call however much is in it:
//   Solids  small solid shapes that fly, tumble and shrink away
//   Marks   soft shapes lying on the floor: shadows, skid marks, rings
//   Cards   painted pictures: shouted words, impact stars, ripples
// Everything is made once and used again, so nothing is allocated while playing.

import { THREE } from './kit.js';

const WHITE = new THREE.Color(1, 1, 1);

// ------------------------------------------------------------- solid shapes

const REST = {
  x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
  size: 1, wide: 1, tall: 1, deep: 1, // of the whole, and of each side
  age: 0, life: 1, wait: 0, // seconds; it stays unseen while `wait` runs down
  from: 0.3, rise: 0.15, hold: 0.45, // size at birth, share of life to full size, share until it shrinks
  drag: 0, fall: 0, bounce: 0, light: 0, // `light`: how much the wind moves it
  lean: 0, // stretches along its path, by this much for each unit of speed
  turn: 0, spin: 0, ux: 0, uy: 1, uz: 0, // angle, how fast it changes, and the axis
  a: WHITE, b: null, // colour, and the colour it ends in if that is another one
  far: false, // moves with the world outside instead of with a tilting deck
};

export class Solids {
  constructor(parent, geo, mat, max) {
    this.max = max;
    this.list = Array.from({ length: max }, () => ({ ...REST }));
    this.live = 0; // particles in use, at the front of `list`
    this.n = 0; // shapes written for this frame
    this.over = 0;
    const m = (this.mesh = new THREE.InstancedMesh(geo, mat, max));
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.instanceColor.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false;
    this.at = m.instanceMatrix.array;
    this.color = m.instanceColor.array;
    parent.add(m);
  }

  /** A new particle, at rest. The caller sets whatever should be different from REST. */
  add(x, y, z, size, life, color) {
    const p = this.list[this.live < this.max ? this.live++ : this.over++ % this.max];
    Object.assign(p, REST);
    p.x = x;
    p.y = y;
    p.z = z;
    p.size = size;
    p.life = life;
    p.a = color;
    p.turn = this.live * 2.4; // no two side by side look the same way
    return p;
  }

  /**
   * Moves the particles and writes them for this frame.
   * air: { windX, windZ, ground(x, z), inward } where `inward` turns world directions into the
   * deck's own (nine numbers), or is null when the two are the same.
   */
  update(dt, air) {
    const { list } = this;
    this.n = 0;
    let i = 0;
    while (i < this.live) {
      const p = list[i];
      if (p.wait > 0) {
        p.wait -= dt;
        i++;
        continue;
      }
      p.age += dt;
      const k = p.age / p.life;
      if (k >= 1) {
        list[i] = list[--this.live];
        list[this.live] = p;
        continue;
      }
      const slow = 1 / (1 + p.drag * dt);
      p.vx = (p.vx + air.windX * p.light * dt) * slow;
      p.vy = (p.vy - p.fall * dt) * slow;
      p.vz = (p.vz + air.windZ * p.light * dt) * slow;
      const before = p.y;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.turn += p.spin * dt;
      const rest = p.size * Math.min(p.tall, p.deep) * 0.5;
      if (p.bounce && p.y < rest && before >= rest && p.vy < 0 && air.ground(p.x, p.z)) {
        p.y = rest;
        if (p.vy > -2.5) p.vx = p.vy = p.vz = p.fall = p.spin = p.light = 0;
        else {
          p.vy *= -p.bounce;
          p.vx *= 0.7;
          p.vz *= 0.7;
          p.spin *= 0.6;
        }
      }
      let s = k < p.rise ? p.from + (1 - p.from) * (1 - (1 - k / p.rise) ** 2) : 1;
      if (k > p.hold) s *= 1 - ((k - p.hold) / (1 - p.hold)) ** 2;
      s *= p.size;
      this.write(p, s, p.b ? k : 0, p.far ? air.inward : null);
      i++;
    }
  }

  write(p, s, mix, inward) {
    if (this.n >= this.max) return;
    const m = this.at;
    const o = this.n * 16;
    const speed = p.lean ? Math.hypot(p.vx, p.vy, p.vz) : 0;
    if (speed > 0.01) {
      // Its long side lies along the way it flies, with the light end up even when it falls.
      const v = p.vy < 0 ? -speed : speed;
      const ux = p.vx / v;
      const uy = p.vy / v;
      const uz = p.vz / v;
      const flat = Math.hypot(ux, uz);
      const sx = flat > 0.001 ? uz / flat : 1; // straight up or down, any side will do
      const sz = flat > 0.001 ? -ux / flat : 0;
      const w = s * p.wide;
      const h = s * p.tall * (1 + speed * p.lean);
      const d = s * p.deep;
      m[o] = sx * w;
      m[o + 1] = 0;
      m[o + 2] = sz * w;
      m[o + 4] = ux * h;
      m[o + 5] = uy * h;
      m[o + 6] = uz * h;
      m[o + 8] = -sz * uy * d;
      m[o + 9] = (sz * ux - sx * uz) * d;
      m[o + 10] = sx * uy * d;
    } else turned(m, o, p.ux, p.uy, p.uz, p.turn, s * p.wide, s * p.tall, s * p.deep);
    let { x, y, z } = p;
    if (inward) {
      const r = inward;
      x = r[0] * p.x + r[1] * p.y + r[2] * p.z;
      y = r[3] * p.x + r[4] * p.y + r[5] * p.z;
      z = r[6] * p.x + r[7] * p.y + r[8] * p.z;
    }
    this.finish(o, x, y, z, p.a, p.b || p.a, mix);
  }

  /** One shape for this frame only. Call it after update(). */
  put(x, y, z, size, turn, color) {
    if (this.n >= this.max) return;
    const o = this.n * 16;
    turned(this.at, o, 0, 1, 0, turn, size, size, size);
    this.finish(o, x, y, z, color, color, 0);
  }

  finish(o, x, y, z, a, b, mix) {
    const m = this.at;
    m[o + 3] = m[o + 7] = m[o + 11] = 0;
    m[o + 12] = x;
    m[o + 13] = y;
    m[o + 14] = z;
    m[o + 15] = 1;
    const c = this.n++ * 3;
    this.color[c] = a.r + (b.r - a.r) * mix;
    this.color[c + 1] = a.g + (b.g - a.g) * mix;
    this.color[c + 2] = a.b + (b.b - a.b) * mix;
  }

  send() {
    this.mesh.count = this.n;
    this.mesh.visible = this.n > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor.needsUpdate = true;
  }
}

// A turn by `a` round the unit axis u, with each side scaled.
function turned(m, o, ux, uy, uz, a, w, h, d) {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const t = 1 - c;
  m[o] = (t * ux * ux + c) * w;
  m[o + 1] = (t * ux * uy + s * uz) * w;
  m[o + 2] = (t * ux * uz - s * uy) * w;
  m[o + 4] = (t * ux * uy - s * uz) * h;
  m[o + 5] = (t * uy * uy + c) * h;
  m[o + 6] = (t * uy * uz + s * ux) * h;
  m[o + 8] = (t * ux * uz + s * uy) * d;
  m[o + 9] = (t * uy * uz - s * ux) * d;
  m[o + 10] = (t * uz * uz + c) * d;
}

/** Lit like the other toys, but its own colour shines through a little so it stays bright in the dark. */
export function toyMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  const chunk = '#include <emissivemap_fragment>';
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(chunk, `${chunk}\ntotalEmissiveRadiance += diffuseColor.rgb * .28;`);
  };
  return m;
}

// ------------------------------------------------------------- flat things

const GLUE = {
  // Colours are multiplied by their own cover first, which keeps the rims of pictures clean.
  blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
  depthWrite: false,
  side: THREE.DoubleSide,
  fog: false,
};

/** Many copies of a square, each with its own numbers. `fields` gives their names and sizes. */
class Squares {
  constructor(parent, max, fields, mat) {
    this.max = max;
    this.n = 0;
    this.stride = Object.values(fields).reduce((s, v) => s + v, 0);
    this.data = new Float32Array(max * this.stride);
    this.buffer = new THREE.InstancedInterleavedBuffer(this.data, this.stride);
    this.buffer.setUsage(THREE.DynamicDrawUsage);
    const g = (this.geo = new THREE.InstancedBufferGeometry());
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    let o = 0;
    for (const name in fields) {
      g.setAttribute(name, new THREE.InterleavedBufferAttribute(this.buffer, fields[name], o));
      o += fields[name];
    }
    g.instanceCount = 0;
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    parent.add(this.mesh);
  }

  /** Ages everything in `list`, drops what is over and calls each(item, k) for the rest, in order. */
  run(dt, each) {
    const { list } = this;
    let kept = 0;
    for (let i = 0; i < this.live; i++) {
      const p = list[i];
      if (p.wait > 0) p.wait -= dt;
      else {
        p.age += dt;
        if (p.age >= p.life) continue;
        each(p, p.age / p.life);
      }
      list[i] = list[kept];
      list[kept++] = p;
    }
    this.live = kept;
  }

  send() {
    this.geo.instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    this.buffer.needsUpdate = true;
  }
}

const SUNK = 0.14; // how far under the floor marks lie; more than a shaking tile dips

/**
 * Marks are drawn a little way UNDER the floor and only where something is in front of them.
 * They are drawn right after the floor, so that something is always the floor: a shadow ends
 * cleanly at the edge, at a hole and at a falling tile without anybody working out where those
 * are. That needs the order floor, marks, everything else, hence the render orders.
 */
export class Marks extends Squares {
  constructor(parent, max) {
    super(parent, max, { aAt: 3, aBox: 4, aTint: 4, aMore: 3 }, new THREE.ShaderMaterial({
      ...GLUE,
      depthFunc: THREE.GreaterDepth,
      vertexShader: `
        attribute vec3 aAt; // x, z, turn
        attribute vec4 aBox; // half width, half length, corner radius, softness
        attribute vec4 aTint;
        attribute vec3 aMore; // line width, raggedness, 1 for a pair of tracks
        varying vec2 vP;
        varying vec4 vBox, vTint;
        varying vec3 vMore;
        void main() {
          vBox = aBox;
          vTint = aTint;
          vMore = aMore;
          vP = position.xy * 2. * (aBox.xy + aBox.w + aMore.x + aMore.y);
          if (aMore.z > .5) {
            // Tracks have no corners and no ragged rim. There these two say how much their far
            // and near ends slant, so that one pair joins the next without a gap in a curve.
            vP = position.xy * 2. * vec2(aBox.x + aBox.w + aMore.x, aBox.y);
            vP.y += vP.x * (position.y > 0. ? aBox.z : aMore.y);
          }
          float c = cos(aAt.z), s = sin(aAt.z);
          vec4 p = modelViewMatrix * vec4(aAt.x + vP.x * c + vP.y * s, 0., aAt.y - vP.x * s + vP.y * c, 1.);
          float eye = -dot(modelViewMatrix[1].xyz, modelViewMatrix[3].xyz); // its height over the floor
          p.xyz *= 1. + ${SUNK} / eye; // down along the line of sight, so nothing shifts on the screen
          gl_Position = projectionMatrix * p;
        }`,
      fragmentShader: `
        varying vec2 vP;
        varying vec4 vBox, vTint;
        varying vec3 vMore;
        void main() {
          float d;
          if (vMore.z > .5) d = abs(abs(vP.x) - vBox.x) - vMore.x;
          else {
            vec2 q = abs(vP) - vBox.xy + vBox.z;
            d = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - vBox.z;
            if (vMore.y > 0.) {
              float a = atan(vP.y, vP.x);
              d += vMore.y * (sin(a * 5.) * .6 + sin(a * 8. + 1.7) * .4);
            }
            if (vMore.x > 0.) d = abs(d) - vMore.x;
          }
          float a = vTint.a * (1. - smoothstep(-vBox.w, vBox.w, d));
          gl_FragColor = vec4(vTint.rgb * a, a);
        }`,
    }));
    this.mesh.renderOrder = -1; // the floor in deck.js has -2
    this.list = Array.from({ length: max }, () => ({ ...LYING }));
    this.live = 0;
    this.over = 0;
  }

  /** A mark that stays for `life` seconds, in the floor's own frame when it `rides` along. */
  add(x, z, w, d, life, tint, alpha) {
    const p = this.list[this.live < this.max ? this.live++ : this.over++ % this.max];
    Object.assign(p, LYING);
    p.x = x;
    p.z = z;
    p.w = w;
    p.d = d;
    p.life = life;
    p.tint = tint;
    p.alpha = alpha;
    return p;
  }

  /** `theta`: how far the floor has turned. */
  update(dt, theta) {
    this.n = 0;
    this.theta = theta;
    this.run(dt, this.lay);
  }

  lay = (p, k) => {
    const g = 1 + (p.grow - 1) * (1 - (1 - k) ** 3);
    const alpha = p.alpha * (k < p.hold ? 1 : 1 - (k - p.hold) / (1 - p.hold));
    const line = p.line * (p.grow > 1 ? 1 - k * 0.7 : 1);
    let { x, z, turn } = p;
    if (p.rides) {
      const c = Math.cos(this.theta);
      const s = Math.sin(this.theta);
      x = p.x * c - p.z * s;
      z = p.x * s + p.z * c;
      turn -= this.theta;
    }
    this.put(x, z, turn, p.w * g, p.d * g, p.round * g, p.soft, p.tint, alpha, line, p.rough * g, p.twin);
  };

  /** One mark for this frame only. Sizes are half widths; `line` > 0 draws just the outline. */
  put(x, z, turn, w, d, round, soft, tint, alpha, line = 0, rough = 0, twin = 0) {
    if (this.n >= this.max) return;
    const f = this.data;
    let o = this.n++ * this.stride;
    f[o++] = x;
    f[o++] = z;
    f[o++] = turn;
    f[o++] = w;
    f[o++] = d;
    f[o++] = round;
    f[o++] = soft;
    f[o++] = tint[0];
    f[o++] = tint[1];
    f[o++] = tint[2];
    f[o++] = alpha;
    f[o++] = line;
    f[o++] = rough;
    f[o] = twin;
  }
}

const LYING = {
  x: 0, z: 0, turn: 0, w: 1, d: 1, round: 1, soft: 0.1, tint: null, alpha: 1,
  line: 0, rough: 0, twin: 0,
  age: 0, life: 1, wait: 0, hold: 0, // `hold`: share of its life before it starts to fade
  grow: 1, // how many times its size it ends up
  rides: false,
};

/** How a card stands. */
export const FACING = 0; // turned to the viewer, hidden behind whatever is nearer
export const FRONT = 1; // turned to the viewer, never hidden
export const LEVEL = 2; // lying flat, placed in the world outside instead of on the deck

const SHOWN = {
  cell: null, stand: FACING, x: 0, y: 0, z: 0, w: 1, h: 1, turn: 0, tint: [1, 1, 1],
  age: 0, life: 1, wait: 0, move: null, // move(card, k) changes it as k goes from 0 to 1
  sx: 1, sy: 1, fade: 1,
  rank: 0, // how much a word matters; whatever has a rank is painted over the rest
};

export class Cards extends Squares {
  constructor(parent, max, map) {
    super(parent, max, { aAt: 4, aSize: 3, aCell: 4, aTint: 4 }, new THREE.ShaderMaterial({
      ...GLUE,
      transparent: true,
      uniforms: { map: { value: map } },
      vertexShader: `
        attribute vec4 aAt, aCell, aTint; // at: place and how it stands
        attribute vec3 aSize; // width, height, turn
        varying vec2 vUv;
        varying vec4 vTint;
        void main() {
          vUv = aCell.xy + (position.xy + .5) * aCell.zw;
          vTint = aTint;
          float c = cos(aSize.z), s = sin(aSize.z);
          vec2 q = mat2(c, s, -s, c) * (position.xy * aSize.xy);
          if (aAt.w > 1.5) gl_Position = projectionMatrix * viewMatrix * vec4(aAt.x + q.x, aAt.y, aAt.z - q.y, 1.);
          else {
            gl_Position = projectionMatrix * (modelViewMatrix * vec4(aAt.xyz, 1.) + vec4(q, 0., 0.));
            if (aAt.w > .5) gl_Position.z = -.98 * gl_Position.w;
          }
        }`,
      fragmentShader: `
        uniform sampler2D map;
        varying vec2 vUv;
        varying vec4 vTint;
        void main() {
          vec4 t = texture2D(map, vUv) * vTint.a;
          gl_FragColor = vec4(t.rgb * vTint.rgb, t.a);
        }`,
    }));
    this.mesh.renderOrder = 30;
    this.list = Array.from({ length: max }, () => ({ ...SHOWN }));
    this.live = 0;
    this.over = 0;
  }

  add(cell, stand, x, y, z, w, h, life, move) {
    const p = this.list[this.live < this.max ? this.live++ : this.over++ % this.max];
    Object.assign(p, SHOWN);
    p.cell = cell;
    p.stand = stand;
    p.x = x;
    p.y = y;
    p.z = z;
    p.w = w;
    p.h = h;
    p.life = life;
    p.move = move;
    return p;
  }

  update(dt) {
    this.n = 0;
    this.run(dt, this.show);
    for (let i = 0; i < this.live; i++) if (this.list[i].rank) this.write(this.list[i]);
  }

  show = (p, k) => {
    p.move(p, k);
    if (!p.rank) this.write(p);
  };

  write(p) {
    const f = this.data;
    let o = this.n++ * this.stride;
    f[o++] = p.x;
    f[o++] = p.y;
    f[o++] = p.z;
    f[o++] = p.stand;
    f[o++] = p.w * p.sx;
    f[o++] = p.h * p.sy;
    f[o++] = p.turn;
    f[o++] = p.cell[0];
    f[o++] = p.cell[1];
    f[o++] = p.cell[2];
    f[o++] = p.cell[3];
    f[o++] = p.tint[0];
    f[o++] = p.tint[1];
    f[o++] = p.tint[2];
    f[o] = p.fade;
  }
}

/** A colour for marks and cards, which are painted as is and take no light. */
export const tint = (n, k = 1) => [((n >> 16) & 255) / 255 * k, ((n >> 8) & 255) / 255 * k, (n & 255) / 255 * k];
