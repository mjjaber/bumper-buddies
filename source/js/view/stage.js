// Draws a world. Owns the renderer, the camera and the picture quality, and hands the
// rest to one module each: floor, scenery, cars, power-ups, effects.

import { THREE, clamp, ease, lerp, lerpAngle, free, mats } from './kit.js';
import { Deck } from './deck.js';
import { Cars } from './cars.js';
import { Items } from './items.js';
import { Fx } from './fx.js';
import { rink } from './arenas/rink.js';
import { roof } from './arenas/roof.js';
import { ship } from './arenas/ship.js';
import { table } from './arenas/table.js';
import { envAt, extent, makeEnv } from '../sim/arenas.js';
import { GO, HZ } from '../sim/config.js';

const SCENERY = { rink, roof, ship, table };
const FOV = 33;
const LEAN = 1 / 34; // radians of deck tilt for each unit of sideways pull
// Room for the clock on top and for thumbs at the bottom (upright) or the sides (sideways).
const KEEP = {
  tall: { l: 6, t: 92, r: 6, b: 176 },
  wide: { l: 64, t: 40, r: 64, b: 6 },
  desk: { l: 24, t: 84, r: 24, b: 20 },
  menu: { l: 0, t: 0, r: 0, b: 0 },
};

export class Stage {
  constructor(canvas) {
    this.canvas = canvas;
    const dpr = window.devicePixelRatio || 1;
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false, alpha: false });
    this.gl.outputColorSpace = THREE.SRGBColorSpace;
    this.gl.info.autoReset = false;
    this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(FOV, 1, 1, 900);
    this.sun = new THREE.DirectionalLight(0xffffff, 2.2);
    this.sky = new THREE.HemisphereLight(0xffffff, 0x888888, 1.9);
    this.scene.add(this.sun, this.sun.target, this.sky);
    mats();
    this.backdrop = makeBackdrop();
    this.scene.add(this.backdrop);

    this.quality = new Quality(this, dpr);
    this.calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.keep = null; // CSS pixels kept clear of the floor, or null for what suits the screen
    this.mode = 'play';
    this.yaw = 0;
    this.time = 0;
    this.w = 1;
    this.h = 1;
    this.at = new THREE.Vector3(); // what the camera looks at
    this.dist = 40;
    this.pitch = 1;
    this.shift = { x: 0, y: 0 };
    this.shake = 0;
    this.jolt = new THREE.Vector3();
    this.env = makeEnv();
    this.live = { x: 10, z: 10 };
    this.snap = true;
    this.resize();
  }

  /** Builds everything for a round. `me` lists the car indexes driven on this device. */
  load(world, { me = [0] } = {}) {
    this.unload();
    const A = world.A;
    this.me = me;
    this.world = world;
    this.root = new THREE.Group(); // tilts with the ship: floor, cars, power-ups
    this.scene.add(this.root);
    // Where everything is drawn this frame. Every module reads these, never the simulation's
    // own positions, so movement between ticks and online corrections are smoothed once.
    this.pose = world.cars.map(() => ({ x: 0, y: 0, z: 0, a: 0 }));
    this.bodyPose = world.bodies.map(() => ({ x: 0, y: 0, z: 0 }));
    this.arena = SCENERY[A.id];
    this.look = this.arena.look;
    this.applyLight(this.look);
    this.deck = new Deck(A, this.look.floor, this.quality.tex);
    this.root.add(this.deck.mesh);
    this.scenery = this.arena.build({ A, world, root: this.root, scene: this.scene, stage: this });
    this.items = new Items(this, world);
    this.cars = new Cars(this, world, me);
    this.fx = new Fx(this, world);
    this.snap = true;
    this.shake = 0;
    this.painted = false;
    this.resize();
    this.gl.compile(this.scene, this.cam);
    this.gl.initTexture(this.fx.cards.mesh.material.uniforms.map.value);
  }

  unload() {
    if (!this.root) return;
    this.cars.dispose();
    this.items.dispose();
    this.fx.dispose();
    if (this.scenery.far) free(this.scenery.far);
    free(this.root);
    this.root = this.world = null;
  }

  applyLight(look) {
    this.sun.color.set(look.sun.color);
    this.sun.intensity = look.sun.power;
    this.sun.position.set(...look.sun.from);
    this.sky.color.set(look.sky.above);
    this.sky.groundColor.set(look.sky.below);
    this.sky.intensity = look.sky.power;
    const u = this.backdrop.material.uniforms;
    u.top.value.set(look.back.top);
    u.mid.value.set(look.back.mid);
    u.low.value.set(look.back.low);
    this.scene.fog = look.fog ? new THREE.Fog(look.fog.color, look.fog.near, look.fog.far) : null;
  }

  /** Something happened in the simulation: let every module react. */
  event(e) {
    if (!this.root) return;
    this.cars.event(e);
    this.items.event(e);
    this.fx.event(e);
    this.scenery.event?.(e);
    if (this.calm) return;
    const mine = (i) => this.me.includes(i);
    if (e.k === 'bump') this.kick(clamp(e.s / 26, 0, 1) * (mine(e.a) || mine(e.b) ? 1 : 0.35), e.nx, e.nz);
    else if (e.k === 'thud') this.kick(clamp(e.s / 34, 0, 1) * (mine(e.i) ? 0.8 : 0.2));
    else if (e.k === 'boom' || e.k === 'blast') this.kick(0.9);
    else if (e.k === 'ko' && mine(e.v)) this.kick(0.7);
    else if (e.k === 'tile') this.kick(0.12);
  }

  kick(k, x = 0, z = 0) {
    this.shake = Math.min(1, Math.max(this.shake, k));
    this.jolt.x += x * k * 0.5;
    this.jolt.z += z * k * 0.5;
  }

  /** One frame. `alpha` is how far we are between the last two ticks. */
  draw(world, alpha, dt, render = true) {
    this.time += dt;
    const tick = world.tick - 1 + alpha;
    this.tick = tick;
    this.alpha = alpha;
    const env = envAt(world.A, world.tick, this.env);
    const theta = env.theta - env.omega * (1 - alpha) / HZ;
    this.theta = theta;
    world.cars.forEach((c, i) => {
      const p = this.pose[i];
      p.x = lerp(c.px, c.x, alpha) + (c.ex || 0); // ex.. are what is left of online corrections
      p.y = lerp(c.py, c.y, alpha) + (c.ey || 0);
      p.z = lerp(c.pz, c.z, alpha) + (c.ez || 0);
      p.a = lerpAngle(c.pa, c.a, alpha) + (c.ea || 0);
    });
    world.bodies.forEach((b, i) => {
      const p = this.bodyPose[i];
      p.x = lerp(b.px, b.x, alpha) + (b.ex || 0);
      p.y = lerp(b.py, b.y, alpha) + (b.ey || 0);
      p.z = lerp(b.pz, b.z, alpha) + (b.ez || 0);
    });
    this.deck.update(tick, theta);
    if (world.A.def.sway) {
      // The deck leans the way things slide.
      this.root.rotation.z = -env.ax * LEAN;
      this.root.rotation.x = env.az * LEAN;
    }
    this.scenery.update({ t: this.time, dt, tick, env, theta, world, alpha });
    this.items.update(world, alpha, dt);
    this.cars.update(world, alpha, dt);
    this.fx.update(world, alpha, dt);
    this.moveCamera(world, dt);
    if (!render) return;
    this.quality.frame(dt); // before painting, as another size wipes the picture
    this.gl.info.reset();
    this.gl.render(this.scene, this.cam);
    this.painted = true;
  }

  // ---------------------------------------------------------------- camera

  resize() {
    const w = this.canvas.clientWidth || innerWidth;
    const h = this.canvas.clientHeight || innerHeight;
    this.w = w;
    this.h = h;
    // Sideways screens look along the short side, so long floors lie across them.
    this.yaw = w > h ? Math.PI / 2 : 0;
    this.gl.setPixelRatio(this.quality.ratio);
    this.gl.setSize(w, h, false);
    this.cam.aspect = w / h;
    this.snap = true;
    if (this.painted) this.draw(this.world, this.alpha, 0); // the new size wiped the picture
  }

  /** Turns a push on the screen (right, down) into a push on the floor. */
  steer(sx, sy, out) {
    const c = Math.cos(this.yaw);
    const s = Math.sin(this.yaw);
    out.x = sx * c + sy * s;
    out.z = -sx * s + sy * c;
    return out;
  }

  moveCamera(world, dt) {
    const tall = this.h >= this.w;
    const m = this.mode;
    let pitch;
    let turn = this.yaw;
    let want;
    extent(world.A, world.tick, 20, live);
    this.live.x = this.snap ? live.x : ease(this.live.x, live.x, 1.4, dt);
    this.live.z = this.snap ? live.z : ease(this.live.z, live.z, 1.4, dt);
    let ex = this.live.x + 0.7;
    let ez = this.live.z + 0.7;

    if (m === 'menu') {
      pitch = tall ? 0.5 : 0.28;
      if (!this.calm) turn += Math.sin(this.time * 0.07) * 0.5;
      ex *= 0.8;
      ez *= 0.8;
    } else {
      pitch = m === 'table' ? 1.36 : tall ? 1.06 : 0.94;
      // The countdown swoops in from a wide, low shot.
      if (m === 'play' && world.tick < GO && !this.calm) {
        const k = clamp(1 - world.tick / (GO * 0.8), 0, 1);
        const q = k * k * (3 - 2 * k);
        pitch -= q * 0.42;
        turn += q * 0.55;
      }
    }
    const f = this.fit(ex, ez, pitch, turn);
    if (m === 'win' && this.hero) {
      f.d *= 0.52;
      f.x = this.hero.x;
      f.z = this.hero.z;
      pitch = tall ? 0.72 : 0.6;
    }
    want = f;
    const rate = this.calm ? 1e3 : m === 'win' ? 2.2 : 5;
    const go = (a, b) => (this.snap ? b : ease(a, b, rate, dt));
    this.at.x = go(this.at.x, want.x);
    this.at.z = go(this.at.z, want.z);
    this.dist = go(this.dist, want.d);
    this.pitch = go(this.pitch, pitch);
    this.shift.x = go(this.shift.x, want.sx);
    this.shift.y = go(this.shift.y, want.sy);
    this.snap = false;

    this.shake = Math.max(0, this.shake - dt * 2.6);
    this.jolt.multiplyScalar(Math.exp(-9 * dt));
    const sh = this.shake * this.shake * 0.55;
    const jx = this.jolt.x + Math.sin(this.time * 71) * sh;
    const jy = Math.sin(this.time * 83 + 1) * sh * 0.6;
    const jz = this.jolt.z + Math.cos(this.time * 67) * sh;
    const cp = Math.cos(this.pitch);
    this.cam.position.set(
      this.at.x + jx + Math.sin(turn) * cp * this.dist,
      this.at.y + jy + Math.sin(this.pitch) * this.dist,
      this.at.z + jz + Math.cos(turn) * cp * this.dist,
    );
    this.cam.lookAt(this.at.x + jx, this.at.y + jy, this.at.z + jz);
    this.cam.setViewOffset(this.w, this.h, -this.shift.x, -this.shift.y, this.w, this.h);
  }

  /**
   * Where to stand so a floor of half size (ex, ez) fills the part of the screen that is not
   * covered by controls. Returns distance, look-at point and picture shift in CSS pixels.
   */
  fit(ex, ez, pitch, turn) {
    const { l, t, r, b } = this.keep || (this.h >= this.w ? KEEP.tall : this.h < 560 ? KEEP.wide : KEEP.desk);
    const W = this.w;
    const H = this.h;
    const hw = Math.max(60, (W - l - r) / 2);
    const hh = Math.max(60, (H - t - b) / 2);
    const px = H / 2 / Math.tan((FOV * Math.PI) / 360); // focal length in CSS pixels
    const ct = Math.cos(turn);
    const st = Math.sin(turn);
    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);
    const round = this.world.A.cuts;
    let push = 0; // how far the look-at point slides toward the camera to centre the floor
    let d = 30;
    for (let pass = 0; pass < 4; pass++) {
      let need = 0;
      let top = -1e9;
      let low = 1e9;
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        let x = Math.cos(a);
        let z = Math.sin(a);
        if (!round) {
          const k = 1 / Math.max(Math.abs(x), Math.abs(z));
          x *= k;
          z *= k;
        }
        x *= ex;
        z *= ez;
        const y = i % 2 ? 1.4 : 0;
        const right = x * ct - z * st;
        const back = x * st + z * ct - push; // toward the camera along the ground
        const upC = y * cp * 1 - back * sp; // up the screen
        const near = back * cp + y * sp; // closer to the camera
        need = Math.max(need, near + (Math.abs(right) * px) / hw, near + (Math.abs(upC) * px) / hh);
        const depth = Math.max(4, d - near);
        top = Math.max(top, (upC * px) / depth);
        low = Math.min(low, (upC * px) / depth);
      }
      d = need;
      push -= ((top + low) / 2) * (d / px) / sp;
    }
    fitted.d = d;
    fitted.x = st * push;
    fitted.z = ct * push;
    fitted.sx = (l - r) / 2;
    fitted.sy = (t - b) / 2;
    return fitted;
  }

  /** Where a point on the floor lands on the screen, in CSS pixels. */
  project(x, y, z, out) {
    v.set(x, y, z);
    if (this.root) v.applyMatrix4(this.root.matrixWorld);
    v.project(this.cam);
    out.x = ((v.x + 1) / 2) * this.w;
    out.y = ((1 - v.y) / 2) * this.h;
    return out;
  }
}

const v = new THREE.Vector3();
const live = { x: 1, z: 1 };
const fitted = { d: 30, x: 0, z: 0, sx: 0, sy: 0 };

// A sky that is always behind everything: three colours blended down the screen by the
// direction each pixel looks in.
function makeBackdrop() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const m = new THREE.ShaderMaterial({
    depthWrite: false,
    fog: false,
    uniforms: { top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, low: { value: new THREE.Color() } },
    vertexShader: `varying vec3 vDir;
      void main() {
        vec4 p = vec4(position.xy, 1., 1.);
        vec4 q = inverse(projectionMatrix) * p;
        vDir = (inverse(viewMatrix) * vec4(q.xyz / q.w, 0.)).xyz;
        gl_Position = p;
      }`,
    fragmentShader: `uniform vec3 top, mid, low; varying vec3 vDir;
      void main() {
        float y = normalize(vDir).y;
        vec3 c = y > 0. ? mix(mid, top, pow(min(1., y * 2.2), .7)) : mix(mid, low, pow(min(1., -y * 1.6), .8));
        gl_FragColor = vec4(c, 1.);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.renderOrder = 10;
  return mesh;
}

// ---------------------------------------------------------------- picture quality

const STEPS = [2, 1.7, 1.45, 1.25, 1, 0.85, 0.7];

/**
 * Keeps the game smooth by trading sharpness for speed. It watches the time between frames
 * and moves the resolution down when frames come late, and carefully back up when there has
 * been room for a while. Some phones are late for other reasons, such as saving power: if half
 * the pixels make no difference, the sharpness comes back.
 */
export class Quality {
  constructor(stage, dpr) {
    this.stage = stage;
    this.max = Math.min(dpr, 2);
    this.steps = STEPS.filter((s) => s < this.max - 0.05);
    this.steps.unshift(this.max);
    this.at = 0;
    this.choice = 'auto';
    this.fps = 60;
    this.mean = 1 / 60; // seconds per frame lately
    this.rest = 60; // how long to leave things alone after finding out that sharpness is not the problem
    this.again = 30; // seconds of good frames before a step that proved too much gets another try
    this.start();
  }

  start() {
    this.slow = this.good = 0;
    this.wait = 1.5;
    this.failed = -1; // a step that has already proved too much
    this.from = -1; // the step a descent began at, while one is going on
    this.before = 0; // seconds per frame back then
  }

  /** 'auto', 'low' or 'high' */
  set(choice) {
    this.choice = choice;
    this.at = choice === 'low' ? this.steps.findIndex((s) => s <= 1) : 0;
    if (this.at < 0) this.at = this.steps.length - 1;
    this.start();
    this.stage.resize();
  }

  get ratio() {
    return this.steps[this.at];
  }

  get tex() {
    return this.choice === 'low' ? 512 : 1024;
  }

  frame(dt) {
    if (dt <= 0 || dt > 0.25) return; // a hiccup or a hidden tab says nothing about speed
    this.fps += (1 / dt - this.fps) * 0.04;
    this.mean += (dt - this.mean) * 0.05;
    if (this.choice !== 'auto') return;
    if (this.wait > 0) {
      this.wait -= dt;
      return;
    }
    // Late frames count up fast; a run of good ones counts down.
    if (dt > 1 / 48) this.slow += dt;
    else this.slow = Math.max(0, this.slow - dt * 0.35);
    this.good = dt < 1 / 56 ? this.good + dt : Math.max(0, this.good - dt * 4);
    if (this.slow > 0.7) this.down();
    else if (this.good > 3) this.from = -1;
    if (this.at > 0 && this.good > (this.at - 1 === this.failed ? this.again : 12)) this.move(this.at - 1);
  }

  down() {
    if (this.from < 0) {
      this.from = this.at;
      this.before = this.mean;
    }
    const half = (this.ratio / this.steps[this.from]) ** 2 < 0.55;
    if (half && this.mean > this.before * 0.9) {
      this.move(this.from);
      this.from = -1;
      this.wait = this.rest;
      this.rest = Math.min(600, this.rest * 2);
    } else if (this.at < this.steps.length - 1) {
      if (this.failed === this.at) this.again *= 2;
      this.failed = this.at;
      this.move(Math.min(this.steps.length - 1, this.at + (this.mean > 1 / 26 ? 2 : 1)));
    } else this.slow = 0;
  }

  move(to) {
    this.at = to;
    this.slow = this.good = 0;
    this.wait = 1;
    const { gl, w, h } = this.stage;
    gl.setPixelRatio(this.ratio);
    gl.setSize(w, h, false);
  }
}

export { lerp };
