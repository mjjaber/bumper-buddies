// The cars and their drivers: how they rock, squash and tumble, what their faces do, and what
// shows around them: charge rings, aim arrows, name tags, balloons, bubbles and flames.

import { THREE, clamp, ease, lerp, merge, paint, put, ball, tube, cone, mats, canvasTexture, hex } from './kit.js';
import { PART, EYES, Rig, buddyModel, buddyMaterial } from './buddies.js';
import { SNACKS } from './snacks.js';
import { groundAt } from '../sim/arenas.js';
import { aimBend, dashSpeed, wrap } from '../sim/world.js';
import { BUDDIES, COYOTE, GO, HZ, P, T } from '../sim/config.js';

export { portrait } from './buddies.js';

const TAU = Math.PI * 2;
const { CAR, RING, POLE, FLAG, WHEEL, BODY, HEAD, EAR_L, EAR_R, ARM_L, ARM_R, JAW, TAIL, TOP } = PART;

// What a face does in each mood: eyes, upper lid, lower lid, slant, pupil size, and for the mouth
// how far open, smile, teeth, wobble. The shader in buddies.js says what the numbers mean.
const FACES = {
  calm: [EYES.OPEN, 0, 0, 0, 0.62, 0, 0.6, 0, 0],
  aim: [EYES.OPEN, 0.28, 0.3, 0.35, 0.56, 0.1, 0.4, 0, 0],
  ready: [EYES.OPEN, 0.32, 0.34, 0.55, 0.5, 0.5, 0.6, 1, 0],
  grit: [EYES.OPEN, 0.3, 0.3, 0.55, 0.55, 0.5, 0.1, 1, 0],
  worry: [EYES.OPEN, -0.05, 0, -0.45, 0.42, 0.45, -0.7, 0, 0.7],
  nervous: [EYES.OPEN, -0.05, 0, -0.35, 0.45, 0.35, -0.5, 0, 0.8],
  panic: [EYES.OPEN, -0.15, -0.15, -0.2, 0.28, 1, -0.4, 0, 0.5],
  ouch: [EYES.SHUT, 0, 0, 0, 0.6, 0.5, -0.5, 1, 0.3],
  dizzy: [EYES.SWIRL, 0, 0, 0, 0.6, 0.35, -0.3, 0, 1],
  joy: [EYES.HAPPY, 0, 0, 0, 0.62, 0.9, 0.9, 0, 0],
  float: [EYES.HAPPY, 0, 0, 0, 0.62, 0.2, 0.9, 0, 0],
  sad: [EYES.OPEN, 0.25, 0, -0.5, 0.6, 0, -0.9, 0, 0],
};
// Moods with the paws in the air, and how fast these wave.
const ARMS = { panic: 21, joy: 11, worry: 9, float: 2 };
// How much the thing on the back of each car wags.
const WAG = { duck: 0.22, bunny: 0.1, fox: 0.28, frog: 0.07, bear: 0.05, penguin: 0.16, cat: 0.3, robot: 0 };

// Everything that sways is a spring. The first two tip the whole car toward world x and z, the
// others are parts of it: the tub in its rubber, how tall it is, and what sits loosely on top.
const LEAN_X = 0;
const LEAN_Z = 1;
const ROCK_F = 2; // F: forward, R: to its right
const ROCK_R = 3;
const TALL = 4;
const HEAD_F = 5;
const HEAD_R = 6;
const EAR_F = 7;
const EAR_S = 8;
const STIFF = [230, 230, 180, 180, 330, 150, 150, 105, 105];
const DAMP = [10, 10, 7.5, 7.5, 11, 8, 8, 4.5, 4.5];
const MOST = [0.32, 0.32, 0.4, 0.4, 0.45, 0.6, 0.6, 0.9, 0.9]; // how far each may go from its rest

const COS = Array.from({ length: 8 }, (_, k) => Math.cos((k / 8) * TAU));
const SIN = Array.from({ length: 8 }, (_, k) => Math.sin((k / 8) * TAU));
const UP = new THREE.Vector3(0, 1, 0);
const WHITE = new THREE.Color(1, 1, 1);
const axis = new THREE.Vector3();
const place = new THREE.Vector3();
const size = new THREE.Vector3();
const turn = new THREE.Quaternion();
const tilt = new THREE.Quaternion();
const m1 = new THREE.Matrix4();
const m2 = new THREE.Matrix4();
const euler = new THREE.Euler();
const facing = new THREE.Euler(0, 0, 0, 'YXZ'); // turned toward somebody first, then tipped

// ---------------------------------------------------------------- one car and its driver

class Car {
  constructor(i, rider) {
    const b = BUDDIES[rider.buddy];
    const model = buddyModel(rider.buddy);
    this.i = i;
    this.kind = b.kind;
    this.rig = new Rig(model);
    this.mat = buddyMaterial(model.look, this.rig.m);
    // The corners are shared with others of its kind, but each car draws its spikes only when it has them.
    this.geo = new THREE.BufferGeometry().setIndex(model.geo.index);
    for (const name in model.geo.attributes) this.geo.setAttribute(name, model.geo.attributes[name]);
    this.plain = model.plain;
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.matrixAutoUpdate = false;
    this.mesh.frustumCulled = false;
    this.v = new Float32Array(STIFF.length);
    this.w = new Float32Array(STIFF.length);
    this.to = new Float32Array(STIFF.length);
    this.face = Float32Array.from(FACES.calm);
    this.up = [0, 0]; // how high each paw is
    this.blink = 1 + Math.random() * 4; // seconds until the next one
    this.bored = Math.random() * 2; // seconds until it looks at somebody else
    this.friend = -1; // who it looks at when it has nothing to do
    this.key = 0; // how far the robot's wind-up key has turned
    this.gauge = 0; // 0..1, the charge ring on the floor coming and going
    this.reset();
  }

  /** Forgets every wobble: it starts afresh, or has just gone out of sight. */
  reset() {
    this.v.fill(0);
    this.w.fill(0);
    this.v[TALL] = this.to[TALL] = 1;
    this.known = false; // whether vx and vz are from the last frame
    this.vx = this.vz = 0;
    this.gapX = this.gapZ = 0; // toward the floor that is missing under it
    this.leanX = this.leanZ = 0;
    this.look = this.gazeY = 0; // where it looks: radians to its right, and up
    this.nod = this.sit = 0;
    this.hop = this.hopV = 0;
    this.tip = 0; // radians it has tumbled since it went over the edge
    this.tipV = 0;
    this.tipX = this.tipZ = 0;
    this.stretch = 0;
    this.pinned = 0; // ears laid back by the wind
    this.ouch = 0; // seconds it keeps its eyes shut after a hit
    this.dizzy = 0;
    this.glee = 0;
    this.flash = 0;
    this.full = 0; // seconds since the charge was complete
    this.home = 0; // seconds since it could be driven again
    this.turned = false; // whether `from` holds the heading it had when the round ended
    this.from = 0;
    this.shown = false;
  }

  /** A shove from outside: x, z is the way it is pushed, s how hard. */
  shove(x, z, s, hurt) {
    const q = clamp(s / 20, 0, 1);
    this.w[LEAN_X] -= x * q * 5;
    this.w[LEAN_Z] -= z * q * 5;
    this.w[TALL] -= 1.5 + q * 5;
    if (s > 6.5) this.hopV = Math.max(this.hopV, 2.2 + q * 4.5);
    if (s > 5) this.ouch = Math.max(this.ouch, hurt ? 0.16 + q * 0.12 : 0.1);
    if (hurt && s > 6.5) this.flash = 0.35 + q * 0.4;
  }

  /** Advances the springs. Small steps keep them calm when frames come late. */
  sway(dt) {
    const { v, w, to } = this;
    const n = Math.ceil(dt / 0.009);
    const h = dt / n;
    for (let s = 0; s < n; s++) {
      for (let k = 0; k < STIFF.length; k++) {
        w[k] += ((to[k] - v[k]) * STIFF[k] - w[k] * DAMP[k]) * h;
        v[k] += w[k] * h;
        const rest = k === TALL ? 1 : 0;
        const far = v[k] - rest;
        if (far > MOST[k] || far < -MOST[k]) {
          v[k] = rest + Math.sign(far) * MOST[k];
          w[k] *= -0.2;
        }
      }
    }
  }

  mood(c, phase, won, falling) {
    if (falling) return 'panic';
    if (phase === 2) return won ? 'joy' : 'sad';
    if (c.y > 0) return 'float';
    if (this.ouch > 0) return 'ouch';
    if (c.boost > 0) return 'grit';
    if (this.dizzy > 0 && !c.hold) return 'dizzy';
    if (c.bomb > 0) return 'worry';
    if (c.hold) return c.charge < 1 ? 'aim' : 'ready';
    if (this.gapX * this.gapX + this.gapZ * this.gapZ > 0.03) return 'nervous';
    if (this.glee > 0) return 'joy';
    return 'calm';
  }

  update(world, stage, dt, mine) {
    const c = world.cars[this.i];
    const p = stage.pose[this.i];
    const t = stage.time;
    const { rig, v, w, to } = this;
    const { calm } = stage;
    const falling = !c.alive || p.y < 0 || c.edge > COYOTE;
    this.shown = p.y > stage.look.deep;
    this.mesh.visible = this.shown;
    if (!this.shown) {
      if (this.known) this.reset();
      return;
    }
    const floating = c.alive === 1 && p.y > 0;
    const won = world.phase === 2 && world.winners.includes(this.i);
    const charge = c.hold ? c.charge : 0;
    const boosting = c.boost > 0;

    this.ouch -= dt;
    this.glee -= dt;
    this.flash = Math.max(0, this.flash - dt * 6);
    this.full = c.hold && c.charge >= 1 ? this.full + dt : 0;
    this.home = floating || falling || world.phase === 0 ? 0 : this.home + dt;
    if (c.stun > 13) this.dizzy = Math.max(this.dizzy, c.stun / HZ + 0.4);
    this.dizzy = Math.max(0, this.dizzy - dt);

    let { a } = p;
    if (world.phase === 2 && !falling) a = this.finale(world, stage, p, won);
    else this.turned = false;
    const sa = Math.sin(a);
    const ca = Math.cos(a);

    // Whatever is loose stays behind when the car is pushed, whoever pushes it.
    if (this.known && !falling && !floating) {
      const dx = clamp(c.vx - this.vx, -22, 22);
      const dz = clamp(c.vz - this.vz, -22, 22);
      const f = dx * sa + dz * ca;
      const r = dx * ca - dz * sa;
      w[ROCK_F] -= f * 0.3;
      w[ROCK_R] -= r * 0.3;
      w[HEAD_F] -= f * 0.42;
      w[HEAD_R] -= r * 0.42;
      w[EAR_F] -= f * 0.55;
      w[EAR_S] -= r * 0.55;
    }
    this.known = true;
    this.vx = c.vx;
    this.vz = c.vz;

    // Over the edge: it teeters toward the floor that is missing.
    this.gapX = this.gapZ = 0;
    if (c.alive && c.y === 0) {
      const reach = 0.8 * c.size;
      for (let k = 0; k < 8; k++) {
        if (groundAt(world.A, p.x + COS[k] * reach, p.z + SIN[k] * reach, world.tick) >= 0) continue;
        this.gapX += COS[k] / 8;
        this.gapZ += SIN[k] / 8;
      }
    }
    const wobble = 1 + Math.sin(t * 12 + this.i) * 0.45;
    this.leanX = ease(this.leanX, this.gapX * 0.85 * wobble, 14, dt);
    this.leanZ = ease(this.leanZ, this.gapZ * 0.85 * wobble, 14, dt);

    to[TALL] = 1 - 0.2 * charge + (floating ? 0.05 : 0);
    to[ROCK_F] = -0.13 * charge;
    if (won && !falling) {
      const beat = Math.sin(t * 9 + this.i);
      if (!calm && beat > 0.95 && this.hop === 0) this.hopV = 6.5;
    }
    this.sway(dt);
    this.stretch = ease(this.stretch, boosting ? 0.45 + 0.55 * c.boostQ : 0, boosting ? 30 : 9, dt);
    this.pinned = ease(this.pinned, boosting ? 1 : charge * 0.4, 14, dt);
    if (this.hop > 0 || this.hopV > 0) {
      this.hop += this.hopV * dt;
      this.hopV -= 34 * dt;
      if (this.hop <= 0) {
        w[TALL] -= Math.min(5, -this.hopV * 0.7);
        this.hop = this.hopV = 0;
      }
    }

    // Where the car goes, and how it leans.
    let lx = v[LEAN_X] + this.leanX;
    let lz = v[LEAN_Z] + this.leanZ;
    let pivot = 0.35;
    let lift = 0;
    if (falling) {
      this.tumble(c, p, dt);
      lx += this.tipX * this.tip;
      lz += this.tipZ * this.tip;
      pivot = 0.35 + 0.4 * Math.min(1, this.tip);
    } else {
      this.tip = this.tipV = 0;
      if (floating) {
        // It hangs from its balloons.
        const wide = 0.13 * Math.min(1, p.y);
        lx += Math.sin(t * 1.9 + this.i) * wide;
        lz += Math.cos(t * 1.5 + this.i) * wide;
        pivot = 3;
      } else lift = Math.sin(Math.min(1, Math.hypot(v[LEAN_X], v[LEAN_Z]))) * 0.9; // up on two wheels, not through the floor
    }
    const buzz = c.hold ? (0.012 + 0.05 * charge * charge + (this.full ? 0.02 : 0)) * (calm ? 0.25 : 1) : 0;
    const x = p.x + Math.sin(t * 91 + this.i) * buzz;
    const z = p.z + Math.cos(t * 77 + this.i) * buzz;
    this.stand(x, p.y + this.hop + lift * c.size, z, a, lx, lz, pivot, c.size);

    // The parts of the car.
    const k = this.stretch;
    const tall = v[TALL];
    const wide = 1 / Math.sqrt(tall);
    const steer = ease(this.look, this.want(world, stage, c, p, a, dt), 11, dt);
    this.look = steer;
    rig.scale(CAR, Math.min(1.12, wide) * (1 - 0.07 * k), tall * (1 - 0.05 * k), Math.min(1.12, wide) * (1 + 0.17 * k));
    rig.rot(CAR, v[ROCK_F] - 0.05 * k, 0, -v[ROCK_R]);
    rig.scale(RING, 1, lerp(1, tall, 0.6), 1);
    rig.rot(WHEEL, 0, steer * 0.5, -steer * 0.22);
    rig.rot(POLE, -v[EAR_F] * 0.35 - 0.22 * k, 0, v[EAR_S] * 0.35);
    rig.rot(FLAG, 0, Math.sin(t * (7 + 9 * k)) * 0.22, Math.sin(t * 5.3) * 0.08);
    if (this.kind === 'robot') {
      this.key += dt * (1.2 + charge * 16 + k * 9);
      rig.rot(TAIL, 0, 0, this.key);
    } else {
      const glad = this.glee > 0 || won ? 2.4 : 1;
      rig.rot(TAIL, -v[EAR_F] * 0.4, Math.sin(t * 3.4 * glad + this.i) * WAG[this.kind] * glad, v[EAR_S] * 0.5);
    }
    this.geo.setDrawRange(0, this.power(c, stage, P.GRIP) ? Infinity : this.plain);

    this.act(this.mood(c, world.phase, won, falling), c, steer, stage, dt, mine && world.phase === 0);
    rig.solve();

    const u = this.mat.userData.u;
    const beat = calm ? 1 : 0.5 + 0.5 * Math.sin(this.full * 26);
    u.uCharge.value.set(charge, this.full ? 0.4 + 0.6 * beat : 0, t, this.power(c, stage, P.TURBO) ? 1 : 0);
    // White for a hit; a grown car blinks before it shrinks again.
    const shrinking = c.power === P.GIANT && !this.power(c, stage, P.GIANT) ? 0.45 : 0;
    u.uFlash.value.set(1, 1, 1, calm ? 0 : Math.max(this.flash, shrinking));
  }

  /** Is this snack at work? In its last second the answer blinks. */
  power(c, stage, type) {
    return c.power === type && (stage.calm || c.powerT > HZ || c.powerT % 12 > 5);
  }

  /** The end of a round: the winner turns round for everybody to see, the others look on. */
  finale(world, stage, p, won) {
    if (!this.turned) {
      this.turned = true;
      this.from = p.a;
    }
    const s = Math.max(0, stage.tick - world.overAt) / HZ;
    let to = stage.yaw; // toward the camera
    if (!won && world.winners.length) {
      const w = stage.pose[world.winners[0]];
      to = Math.atan2(w.x - p.x, w.z - p.z);
    }
    const k = 1 - (1 - Math.min(1, s / (won ? 1.5 : 0.7))) ** 3;
    return this.from + (wrap(to - this.from) + (won ? TAU * 2 : 0)) * k + (won ? Math.sin(s * 2.1) * 0.35 * k : 0);
  }

  /** Head over heels, in the direction it was going. */
  tumble(c, p, dt) {
    if (this.tipV === 0) {
      const gap = this.gapX || this.gapZ;
      const slow = Math.hypot(c.vx, c.vz) < 2;
      const x = !slow ? c.vx : gap ? this.gapX : p.x;
      const z = !slow ? c.vz : gap ? this.gapZ : p.z;
      const l = Math.hypot(x, z) || 1;
      this.tipX = x / l;
      this.tipZ = z / l;
      this.tipV = 2.6;
    }
    this.tipV = Math.min(8.5, this.tipV + 15 * dt);
    this.tip += this.tipV * dt;
  }

  /** Sets the matrix: tipped by the vector (lx, lz) about a point `pivot` above its foot. */
  stand(x, y, z, a, lx, lz, pivot, s) {
    const l = Math.hypot(lx, lz);
    turn.setFromAxisAngle(UP, a);
    if (l > 1e-4) {
      turn.premultiply(tilt.setFromAxisAngle(axis.set(lz / l, 0, -lx / l), l));
      const h = pivot * s;
      x -= (h * Math.sin(l) * lx) / l;
      y += h * (1 - Math.cos(l));
      z -= (h * Math.sin(l) * lz) / l;
    }
    this.mesh.matrix.compose(place.set(x, y, z), turn, size.set(s, s, s));
    this.mesh.matrixWorldNeedsUpdate = true;
  }

  /** How far to the side the driver wants to look: where it steers, or at one of the others. */
  want(world, stage, c, p, a, dt) {
    if (world.phase === 2) return 0;
    if (c.ix * c.ix + c.iz * c.iz > 0.02) return clamp(wrap(Math.atan2(c.ix, c.iz) - a), -1.2, 1.2);
    this.bored -= dt;
    if (this.bored < 0) {
      this.bored = 0.8 + Math.random() * 2;
      this.friend = Math.random() < 0.3 ? -1 : (Math.random() * world.n) | 0;
    }
    if (this.friend < 0 || this.friend === this.i || !world.cars[this.friend].alive) return 0;
    const o = stage.pose[this.friend];
    return clamp(wrap(Math.atan2(o.x - p.x, o.z - p.z) - a), -1.2, 1.2);
  }

  /** The driver: face, head, ears and paws. */
  act(mood, c, steer, stage, dt, hello) {
    const { rig, v, face } = this;
    const t = stage.time;
    const want = FACES[mood];
    const fast = mood === 'ouch' || mood === 'grit' ? 40 : 15;
    face[0] = want[0];
    for (let k = 1; k < face.length; k++) face[k] = ease(face[k], want[k], fast, dt);

    this.blink -= dt;
    if (this.blink < -0.13) this.blink = Math.random() < 0.2 ? 0.12 : 1.4 + Math.random() * 3.6;
    const shut = this.blink < 0 && want[1] <= 0.3 ? 1 : face[1];

    let nod = -0.06; // a little back, so that people looking down from above see the face
    let roll = 0;
    let yaw = steer * 0.5;
    let sit = 0;
    let gaze = 0;
    if (mood === 'aim' || mood === 'ready') {
      sit = -0.1 - 0.16 * c.charge;
      nod = 0.05 + 0.08 * c.charge;
    } else if (mood === 'grit') {
      sit = 0.2;
      nod = -0.16;
    } else if (mood === 'dizzy') {
      nod = Math.cos(t * 7) * 0.16;
      roll = Math.sin(t * 7) * 0.24;
    } else if (mood === 'worry') {
      nod = -0.2;
      yaw = Math.sin(t * 13) * 0.12;
      gaze = 0.75;
    } else if (mood === 'panic') {
      nod = -0.2 + Math.sin(t * 17) * 0.1;
      yaw = Math.sin(t * 15) * 0.4;
    } else if (mood === 'joy') {
      nod = -0.14 + Math.sin(t * 11) * 0.09;
      roll = Math.sin(t * 5.5) * 0.14;
    } else if (mood === 'float') {
      nod = 0.12;
      roll = Math.sin(t * 2.3) * 0.1;
    } else if (mood === 'sad') {
      nod = 0.24;
      gaze = -0.5;
    } else if (mood === 'nervous') {
      yaw = steer * 0.3 + Math.sin(t * 9) * 0.25;
      gaze = -0.3;
    } else nod += Math.sin(t * 5.2 + this.i) * 0.025; // humming along
    this.nod = ease(this.nod, nod, 16, dt);
    this.sit = ease(this.sit, sit, 16, dt);
    this.gazeY = ease(this.gazeY, gaze, 12, dt);
    rig.rot(BODY, this.sit + v[HEAD_F] * 0.25, steer * 0.12, -v[HEAD_R] * 0.25);
    rig.rot(HEAD, this.nod + v[HEAD_F], yaw, roll - v[HEAD_R] - steer * 0.08);

    const back = this.pinned * 0.75;
    const droop = mood === 'sad' ? 0.5 : 0;
    const flick = Math.max(0, Math.sin(t * 1.3 + this.i * 2) - 0.96) * 6; // an ear twitches now and then
    rig.rot(EAR_L, v[EAR_F] - back, 0, -v[EAR_S] + droop + flick);
    rig.rot(EAR_R, v[EAR_F] - back, 0, -v[EAR_S] - droop);
    rig.rot(TOP, v[EAR_F] * 0.9 - back * 0.6, 0, -v[EAR_S] * 0.9 + Math.sin(t * 5.2) * 0.04);
    rig.rot(JAW, face[5] * 0.5 + (mood === 'dizzy' ? Math.sin(t * 9) * 0.08 : 0), 0, 0);

    const speed = hello ? 10 : ARMS[mood] || 0;
    for (let k = 0; k < 2; k++) {
      const s = k ? 1 : -1;
      const raise = ARMS[mood] || (hello && k) ? 1 : 0; // before the start, people wave so that they find themselves
      const up = (this.up[k] = ease(this.up[k], raise, 14, dt));
      const wave = Math.sin(t * speed + (mood === 'worry' ? k * Math.PI : k * 2)) * up;
      const part = k ? ARM_R : ARM_L;
      rig.rot(part, -up * 0.95 - wave * 0.28 - (1 - up) * steer * s * 0.16, s * up * (1.3 - wave * 0.15), 0);
      rig.scale(part, 1, 1, 1 + up * 0.6);
    }

    const u = this.mat.userData.u;
    u.uEye.value.set(clamp(steer * 1.1, -1, 1) * (mood === 'ready' ? 0.4 : 1), this.gazeY, mood === 'ready' ? 0.3 : 0, face[0]);
    u.uLid.value.set(shut, face[2], face[3], face[4]);
    u.uMouth.value.set(face[5], face[6], face[7], face[8]);
  }
}

// ---------------------------------------------------------------- shapes that repeat

/** Copies of one shape, written anew every frame and drawn in one call. */
class Copies {
  constructor(parent, geo, mat, max) {
    const m = (this.mesh = new THREE.InstancedMesh(geo, mat, max));
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.instanceColor.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false;
    this.max = max;
    this.n = 0;
    parent.add(m);
  }

  put(matrix, color) {
    if (this.n >= this.max) return;
    matrix.toArray(this.mesh.instanceMatrix.array, this.n * 16);
    color.toArray(this.mesh.instanceColor.array, this.n * 3);
    this.n++;
  }

  send() {
    const { mesh, n } = this;
    mesh.visible = n > 0;
    mesh.count = n;
    this.n = 0;
    if (!n) return;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
  }
}

/** Many squares in one call, each with its own numbers. `fields` gives their names and sizes. */
class Squares {
  constructor(parent, max, fields, mat, order) {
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
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = order;
    parent.add(this.mesh);
  }

  /** Room for one more: where its numbers start, or -1 when there is none. */
  next() {
    return this.n < this.max ? this.n++ * this.stride : -1;
  }

  send() {
    this.mesh.visible = this.n > 0;
    this.geo.instanceCount = this.n;
    this.n = 0;
    this.buffer.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- marks on the floor

const INKY = 'const vec3 INK = vec3(.114, .106, .149);\nconst vec3 HOT = vec3(1., .84, .16);';

/** A square lying `y` above the floor, turned the way a car points; vP is the place on it in units, forward is +y. */
const lying = (y, corner) => `
  attribute vec4 aAt; // x, z, heading, how solid
  attribute vec4 aShape;
  attribute vec3 aTint;
  varying vec2 vP;
  varying vec4 vShape, vTint;
  void main() {
    vShape = aShape;
    vTint = vec4(aTint, aAt.w);
    vP = ${corner};
    float c = cos(aAt.z), s = sin(aAt.z);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(aAt.x + vP.x * c + vP.y * s, ${y}, aAt.y - vP.x * s + vP.y * c, 1.);
  }`;

class FloorMarks extends Squares {
  put(x, z, heading, solidness, a, b, c, d, tint) {
    const o = this.next();
    if (o < 0) return;
    const f = this.data;
    f[o] = x;
    f[o + 1] = z;
    f[o + 2] = heading;
    f[o + 3] = solidness;
    f[o + 4] = a;
    f[o + 5] = b;
    f[o + 6] = c;
    f[o + 7] = d;
    f[o + 8] = tint[0];
    f[o + 9] = tint[1];
    f[o + 10] = tint[2];
  }
}

/**
 * Rings that show which car is yours and how far a car is charged. Like the marks in pools.js they are
 * drawn right after the floor, a little under it and only where it covers them, so they end cleanly at
 * the edge and at holes.
 */
function ringMarks(parent, max) {
  return new FloorMarks(parent, max, { aAt: 4, aShape: 4, aTint: 3 }, new THREE.ShaderMaterial({
    blending: THREE.CustomBlending,
    depthFunc: THREE.GreaterDepth,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
    // aShape: radius, charge, how bright when full, 1 for one's own
    vertexShader: lying('-.14', 'position.xy * 2. * (aShape.x + .55)'),
    fragmentShader: `
      varying vec2 vP;
      varying vec4 vShape, vTint;
      ${INKY}
      void main() {
        float r = length(vP) - vShape.x;
        float w = fwidth(r) * .7;
        float d = abs(r) - .1;
        float round = abs(atan(vP.x, -vP.y)) / 3.14159; // 0 behind the car, 1 in front of it
        float charging = step(.001, vShape.y);
        float lit = charging * (1. - smoothstep(-.012, .012, round - vShape.y * 1.02));
        vec3 c = mix(INK * 1.6, vTint.rgb, vShape.w * (1. - .75 * charging));
        c = mix(c, mix(HOT, vec3(1.), vShape.z), lit);
        c = mix(c, INK, smoothstep(-w, w, d));
        float edge = 1. - smoothstep(-w, w, d - .055);
        float glow = exp(-max(d, 0.) * 6.) * step(0., r) * max(vShape.w * .4, vShape.z * .7); // outside the ring
        c = mix(mix(vTint.rgb, HOT, vShape.z), c, edge);
        float a = max(edge * mix(.72, 1., max(lit, vShape.w)), glow * (1. - edge));
        gl_FragColor = vec4(c, a * vTint.a);
      }`,
  }), -1);
}

/** Arrows from the nose of a charging car to where it would go. These do reach out over the edge. */
function arrowMarks(parent, max) {
  return new FloorMarks(parent, max, { aAt: 4, aShape: 4, aTint: 3 }, new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
    uniforms: { uTime: { value: 0 } },
    // aShape: start, end, how bright when full
    vertexShader: lying('.05', 'vec2(position.x * 2.2, mix(aShape.x - .15, aShape.y + .2, position.y + .5))'),
    fragmentShader: `
      uniform float uTime;
      varying vec2 vP;
      varying vec4 vShape, vTint;
      ${INKY}
      void main() {
        float y = vP.y, x = abs(vP.x);
        float head = min(1.05, (vShape.y - vShape.x) * .62);
        float neck = vShape.y - head;
        float wide = .78 * head / 1.05;
        float stem = wide * .42;
        float d = y > neck ? (x - wide * (vShape.y - y) / head) * .8 : max(x - stem, vShape.x - y);
        if (y <= neck) d = min(d, max(x - wide, neck - y));
        float w = fwidth(y) + fwidth(x);
        float run = fract((y - x * .8) * .9 - uTime * 2.6); // chevrons running to the tip
        vec3 c = mix(vTint.rgb, mix(HOT, vec3(1.), vShape.z * .6), step(.001, vShape.z));
        c = mix(c, vec3(1.), .6 * smoothstep(0., .1, run) * smoothstep(.5, .4, run));
        c = mix(c, INK, smoothstep(-w, w * .3, d + .02));
        float a = (1. - smoothstep(-w * .5, w * .5, d - .07)) * smoothstep(vShape.x - .1, vShape.x + .7, y);
        gl_FragColor = vec4(c, a * vTint.a);
      }`,
  }), 2);
}

// ---------------------------------------------------------------- names and pins

const FONT = '700 36px Rubik, system-ui, sans-serif';
const NAME = { w: 256, h: 48, scale: 3.3 }; // a painted name in the sheet, and how many times its size on the screen that is
const PIN = { w: 72, h: 84, scale: 3 };
const SHEET = [512, 288];

/** Names under the cars and pins over the heads of the people on this device. */
class Tags extends Squares {
  constructor(parent, riders, me) {
    const map = canvasTexture(...SHEET, (ctx) => paintTags(ctx, riders, me));
    map.colorSpace = THREE.NoColorSpace; // drawn as painted
    super(parent, riders.length + me.length, { aAt: 4, aBox: 4, aCell: 4 }, new THREE.ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      fog: false,
      uniforms: { map: { value: map }, uView: { value: new THREE.Vector2(1, 1) } },
      vertexShader: `
        uniform vec2 uView;
        attribute vec4 aAt; // place, and how solid
        attribute vec4 aBox; // CSS pixels: from that place to the middle of the picture (right, up), width, height
        attribute vec4 aCell;
        varying vec2 vUv;
        varying float vSolid;
        void main() {
          vUv = aCell.xy + (position.xy + .5) * aCell.zw;
          vSolid = aAt.w;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(aAt.xyz, 1.);
          gl_Position.xy += (aBox.xy + position.xy * aBox.zw) * 2. / uView * gl_Position.w;
        }`,
      fragmentShader: `
        uniform sampler2D map;
        varying vec2 vUv;
        varying float vSolid;
        void main() {
          vec4 c = texture2D(map, vUv);
          gl_FragColor = vec4(c.rgb, c.a * vSolid);
        }`,
    }), 20);
    this.gone = false;
    if (!document.fonts.check(FONT)) {
      // The letters have not arrived yet: paint again when they have.
      document.fonts.load(FONT).then(() => {
        if (this.gone) return;
        paintTags(map.image.getContext('2d'), riders, me);
        map.needsUpdate = true;
      }, () => {});
    }
  }

  put(x, y, z, alpha, right, up, w, h, cx, cy, cw, ch) {
    const o = this.next();
    if (o < 0) return;
    const f = this.data;
    f[o] = x;
    f[o + 1] = y;
    f[o + 2] = z;
    f[o + 3] = alpha;
    f[o + 4] = right;
    f[o + 5] = up;
    f[o + 6] = w;
    f[o + 7] = h;
    f[o + 8] = cx / SHEET[0];
    f[o + 9] = 1 - (cy + ch) / SHEET[1];
    f[o + 10] = cw / SHEET[0];
    f[o + 11] = ch / SHEET[1];
  }

  /** The name of rider `i`, `up` pixels over a place, `k` times its usual size; below 0 it is upside down. */
  name(i, x, y, z, up, k, alpha) {
    const s = k / NAME.scale;
    this.put(x, y, z, alpha, 0, up, NAME.w * s, NAME.h * s, (i % 2) * NAME.w, (i >> 1) * NAME.h, NAME.w, NAME.h);
  }

  /** The pin of the `n`th person here, standing on a point `up` pixels over a place. */
  pin(n, x, y, z, up, k, alpha) {
    const s = k / PIN.scale;
    this.put(x, y, z, alpha, 0, up + (PIN.h * s) / 2, PIN.w * s, PIN.h * s, n * PIN.w, 4 * NAME.h, PIN.w, PIN.h);
  }
}

function paintTags(ctx, riders, me) {
  ctx.clearRect(0, 0, ...SHEET);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.lineJoin = 'round';
  ctx.font = FONT;
  const ink = '#1d1b26';
  riders.forEach((r, i) => {
    const x = ((i % 2) + 0.5) * NAME.w;
    const y = (i >> 1) * NAME.h + 35;
    const text = shorten(ctx, r.name, NAME.w - 20);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 10;
    ctx.strokeText(text, x, y);
    ctx.fillStyle = me.includes(i) ? '#ffe27a' : '#fffaf0';
    ctx.fillText(text, x, y);
  });
  me.slice(0, 4).forEach((i, n) => {
    ctx.save();
    ctx.translate((n + 0.5) * PIN.w, 4 * NAME.h);
    const { body } = BUDDIES[riders[i].buddy];
    const shape = new Path2D();
    if (me.length > 1) {
      // A badge with a point at its foot.
      shape.arc(0, 34, 27, Math.PI * 0.68, Math.PI * 0.32);
      shape.lineTo(0, 78);
    } else {
      shape.moveTo(-26, 26);
      shape.lineTo(-11, 26);
      shape.lineTo(-11, 9);
      shape.lineTo(11, 9);
      shape.lineTo(11, 26);
      shape.lineTo(26, 26);
      shape.lineTo(0, 68);
    }
    shape.closePath();
    ctx.lineWidth = 12;
    ctx.strokeStyle = ink;
    ctx.stroke(shape);
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#fffaf0';
    ctx.stroke(shape);
    ctx.fillStyle = hex(body);
    ctx.fill(shape);
    if (me.length > 1) {
      ctx.lineWidth = 8;
      ctx.strokeStyle = ink;
      ctx.strokeText(n + 1, 0, 47);
      ctx.fillStyle = '#fff';
      ctx.fillText(n + 1, 0, 47);
    }
    ctx.restore();
  });
}

function shorten(ctx, name, most) {
  const letters = Array.from(name.trim());
  if (ctx.measureText(letters.join('')).width <= most) return letters.join('');
  while (letters.length > 1 && ctx.measureText(letters.join('') + '…').width > most) letters.pop();
  return letters.join('').trimEnd() + '…';
}

// ---------------------------------------------------------------- bubbles and jelly

/** See-through shells round a car: the bubble that keeps it safe and the jelly it bounces in. */
class Shells {
  constructor(parent, max) {
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      uniforms: { uTime: { value: 0 } },
      vertexShader: `
        uniform float uTime;
        attribute vec3 aHow; // 1 for jelly and 0 for a bubble, how solid, how much it wobbles
        varying vec3 vNormal, vEye, vHow;
        varying float vRib;
        void main() {
          vHow = aHow;
          vec3 p = position;
          vRib = cos(atan(p.z, p.x) * 8.) * (1. - p.y * p.y);
          if (aHow.x > .5) {
            // A pudding: a broad foot, ribs that fade out toward the top, and a sway.
            p.xz *= 1. + .035 * vRib + .1 * (1. - p.y);
            p.y = max(p.y, p.y * .3);
            float up = max(p.y, 0.) * aHow.z;
            p.x += sin(uTime * 9.5) * .09 * up;
            p.z += cos(uTime * 8.1) * .09 * up;
          } else p *= 1. + sin(uTime * 6. + p.y * 5. + p.x * 3.) * .015;
          vec4 q = modelViewMatrix * instanceMatrix * vec4(p, 1.);
          vNormal = normalMatrix * mat3(instanceMatrix) * normal;
          vEye = -q.xyz;
          gl_Position = projectionMatrix * q;
        }`,
      fragmentShader: `
        varying vec3 vNormal, vEye, vHow;
        varying float vRib;
        void main() {
          vec3 n = normalize(vNormal);
          float side = 1. - abs(dot(n, normalize(vEye)));
          float shine = smoothstep(.95, .97, dot(n, normalize(vec3(-.45, .72, .55))));
          vec3 c;
          float a;
          if (vHow.x > .5) {
            float rim = smoothstep(.55, .92, side);
            c = mix(vec3(1., .5, .8), vec3(.98, .16, .56), max(rim, .5 - .5 * vRib));
            a = .2 + .6 * rim - .09 * vRib;
          } else {
            c = mix(vec3(.3, .74, 1.), vec3(1., .6, .93), .5 + .5 * sin(side * 11. + 1.));
            a = .07 + .9 * smoothstep(.45, 1., side);
          }
          gl_FragColor = vec4(mix(c, vec3(1.), shine), max(a, shine * .9) * vHow.y);
        }`,
    });
    const geo = new THREE.SphereGeometry(1, 32, 10); // four columns to a rib
    this.how = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    this.how.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aHow', this.how);
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.max = max;
    this.n = 0;
    parent.add(this.mesh);
  }

  put(matrix, jelly, solidness, wobble) {
    if (this.n >= this.max) return;
    matrix.toArray(this.mesh.instanceMatrix.array, this.n * 16);
    this.how.setXYZ(this.n++, jelly, solidness, wobble);
  }

  send() {
    this.mesh.visible = this.n > 0;
    this.mesh.count = this.n;
    this.n = 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.how.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- small shapes

const STRING = 1.75; // length of a balloon's string

/** A balloon on its string. The string starts at the origin; the colour comes with each copy. */
function balloonShape() {
  return merge([
    put(paint(ball(0.66, 10, 8), 0xc4bfcf, 0xffffff), 0, STRING + 0.74, 0, 0, 0, 0, [1, 1.18, 1]),
    put(paint(cone(0.12, 0.16, 5), 0xd8d4e0), 0, STRING, 0),
    put(paint(tube(0.026, 0.026, STRING, 3, true), 0xffffff), 0, STRING / 2, 0),
  ]);
}

/** A tongue of flame, one long, pointing back from the origin: yellow where it starts, red at its tip. */
function flameShape() {
  const rows = [[0.001, -0.1, 0xfffbd0], [0.24, 0.04, 0xfff3a0], [0.3, 0.24, 0xffd32e], [0.23, 0.48, 0xff9416], [0.11, 0.74, 0xff5a10], [0.001, 1, 0xf5320c]];
  const pieces = [];
  for (let k = 1; k < rows.length; k++) {
    const [r0, y0, low] = rows[k - 1];
    const [r1, y1, high] = rows[k];
    pieces.push(paint(put(tube(r1, r0, y1 - y0, 8, true), 0, (y0 + y1) / 2, 0), low, high));
  }
  return put(merge(pieces), 0, 0, 0, -Math.PI / 2);
}

// Where the flames come out of the back, how big they are and how far each fans out.
const FLAMES = [
  { x: 0, y: 0.78, big: 1.15, fan: 0 },
  { x: -0.42, y: 0.62, big: 0.85, fan: 0.2 },
  { x: 0.42, y: 0.62, big: 0.85, fan: -0.2 },
];

// ---------------------------------------------------------------- all of them

/** A colour made at least so rich (`sat`) and brought between two lightnesses. */
function brighten(color, sat, low, high) {
  const c = new THREE.Color(color);
  const { h, s, l } = c.getHSL({}, THREE.SRGBColorSpace);
  return c.setHSL(h, Math.max(s, sat), clamp(l, low, high), THREE.SRGBColorSpace);
}

/** The colour of a buddy's marks as [r, g, b]: its own, light and rich enough to show on any floor. */
function markTint({ kind, body }) {
  // Red-orange on a floor means that it is about to drop, so the fox makes do with the tip of its tail.
  const { r, g, b } = (kind === 'fox' ? new THREE.Color(0xffd9a8) : brighten(body, 0.8, 0.58, 0.7)).getRGB({}, THREE.SRGBColorSpace);
  return [r, g, b];
}

let keeper = null; // one material that is never freed, so that the next round finds its shader ready

export class Cars {
  constructor(stage, world, me) {
    this.stage = stage;
    this.world = world;
    this.me = me;
    const { root } = stage;
    const n = world.cars.length;
    this.cars = world.riders.map((r, i) => {
      const car = new Car(i, r);
      root.add(car.mesh);
      const b = BUDDIES[r.buddy];
      return Object.assign(car, {
        tint: markTint(b),
        seat: me.indexOf(i), // which person on this device drives it, or -1
        bot: r.bot,
        balloons: [0, 0.1, 0.05].map((k) => brighten(b.body, 0.62, 0.5 + k, 0.72 + k)),
        held: 0, // 1 while it hangs from its balloons
        loose: -1, // seconds since they were let go
        away: new THREE.Matrix4(), // where that was
        bubble: 0,
        jelly: 0,
        aim: 0, // where its boost will bend to
      });
    });
    this.rings = ringMarks(root, n + me.length);
    this.arrows = arrowMarks(root, me.length);
    this.tags = new Tags(root, world.riders, me);
    this.shells = new Shells(root, n * 2);
    this.balloons = new Copies(root, balloonShape(), mats().shiny, n * 3);
    this.flames = new Copies(root, flameShape(), mats().glow, n * FLAMES.length);
    // Potatoes glow in time with their ticking, so they cannot share a material.
    this.hot = mats().shiny.clone();
    this.hot.emissive.set(0xff1408);
    this.potatoes = new Copies(root, SNACKS[P.BOMB].model(), this.hot, n);
  }

  event(e) {
    const { cars } = this;
    if (e.k === 'go') for (const c of cars) c.w[TALL] += 3;
    else if (e.k === 'charge') cars[e.i].w[TALL] -= 2;
    else if (e.k === 'full') {
      cars[e.i].w[TALL] += 4;
      cars[e.i].flash = 0.6;
    } else if (e.k === 'boost') cars[e.i].w[TALL] += 1 + e.q * 3;
    else if (e.k === 'bump') {
      cars[e.a].shove(-e.nx, -e.nz, e.hurt === e.a ? e.s : e.s * 0.45, e.hurt === e.a);
      cars[e.b].shove(e.nx, e.nz, e.hurt === e.b ? e.s : e.s * 0.45, e.hurt === e.b);
      if (e.sprung >= 0) cars[e.sprung].jelly = 1.6; // the dome bursts
    } else if (e.k === 'thud') {
      const p = this.stage.pose[e.i];
      const d = Math.hypot(p.x - e.x, p.z - e.z) || 1;
      cars[e.i].shove((p.x - e.x) / d, (p.z - e.z) / d, e.s, true);
    } else if (e.k === 'land') cars[e.i].w[TALL] -= 8;
    else if (e.k === 'save') cars[e.i].hopV = 4;
    else if (e.k === 'pick' && e.type !== P.BOMB) {
      cars[e.i].w[TALL] += 5;
      cars[e.i].glee = 0.7;
    } else if (e.k === 'ko' && e.by >= 0) cars[e.by].glee = 1.2;
    else if (e.k === 'pass') cars[e.from].glee = 1.1;
    else if (e.k === 'boom' || e.k === 'blast') {
      for (const c of cars) {
        const p = this.stage.pose[c.i];
        const d = Math.hypot(p.x - e.x, p.z - e.z);
        if (c.i !== e.i && d < 8) c.shove((p.x - e.x) / (d || 1), (p.z - e.z) / (d || 1), 22 - d * 2, true);
      }
    }
  }

  update(world, alpha, dt) {
    const { stage, cars, tags } = this;
    const { mode, h, dist, cam, time } = stage;
    const playing = mode === 'play' || mode === 'table';
    const px = h / 2 / Math.tan((cam.fov * Math.PI) / 360) / dist; // CSS pixels to a unit
    this.arrows.mesh.material.uniforms.uTime.value = this.shells.mesh.material.uniforms.uTime.value = time;
    tags.mesh.material.uniforms.uView.value.set(stage.w, h);
    let heat = 0;
    for (let i = 0; i < cars.length; i++) {
      const car = cars[i];
      const c = world.cars[i];
      const p = stage.pose[i];
      car.update(world, stage, dt, car.seat >= 0);
      this.float(car, c, p, dt);
      if (!car.shown) continue;
      this.cover(car, c, dt);
      if (car.power(c, stage, P.TURBO)) this.burn(car, c);
      if (c.bomb > 0 && c.alive) heat = Math.max(heat, this.cook(car, c));
      if (!playing || !c.alive) continue;
      this.mark(world, car, c, p, dt);
      this.tag(world, car, c, p, px);
    }
    this.hot.emissiveIntensity = 0.05 + heat * 0.75;
    this.rings.send();
    this.arrows.send();
    tags.send();
    this.shells.send();
    this.balloons.send();
    this.flames.send();
    this.potatoes.send();
  }

  /** Rings and arrows on the floor. */
  mark(world, car, c, p, dt) {
    const { rings, stage } = this;
    const own = car.seat >= 0;
    const down = p.y <= 0 && c.edge <= COYOTE;
    car.gauge = ease(car.gauge, c.hold && down ? 1 : 0, 16, dt);
    if (!down) return;
    const r = 1.24 * c.size;
    const full = car.full ? (stage.calm ? 0.7 : 0.55 + 0.45 * Math.sin(car.full * 26)) : 0;
    if (own || car.gauge > 0.02) {
      rings.put(p.x, p.z, p.a, own ? 1 : car.gauge, r + (own ? 0 : 0.35 * (1 - car.gauge)), c.hold ? c.charge : 0, full, own ? 1 : 0, car.tint);
    }
    if (!own) return;
    // Rings close in on it for as long as somebody may still be looking for it.
    if (car.home < 2.4) {
      const k = (stage.time * 1.15) % 1;
      rings.put(p.x, p.z, p.a, k * (1 - k) * 3 * clamp((2.4 - car.home) * 3, 0, 1), r + 2.6 * (1 - k) ** 1.6, 0, 0, 1, car.tint);
    }
    if (c.hold) {
      const bend = aimBend(world, c);
      car.aim = c.charge < 0.03 ? bend : ease(car.aim, bend, 16, dt);
      this.arrows.put(p.x, p.z, p.a + car.aim, 0.92 * car.gauge, r + 0.22, this.reach(world, c) + c.size, full, 0, car.tint);
    }
  }

  /** How far a boost let go now would carry the car, about up to where it can be steered again. */
  reach(world, c) {
    const drag = world.phys.dashDrag;
    const v = dashSpeed(world, c);
    const left = Math.exp(-drag * lerp(T.dashMinS, T.dashMaxS, c.charge));
    return (v * (1 - left)) / drag + v * left * 0.12;
  }

  /** Name below the car, pin above the driver. */
  tag(world, car, c, p, px) {
    const { tags, stage } = this;
    const k = clamp((px * 2) / 42, 0.92, 1.6);
    const rim = px * 1.02 * Math.sin(stage.pitch) * c.size; // pixels from the middle of the car to its edge
    // With the phone flat on a table the second person sits at its far end and reads from there.
    const far = stage.mode === 'table' && car.seat === 1;
    const until = car.bot ? clamp((GO + 20 - stage.tick) / 30, 0, 1) : 1;
    if (far) tags.name(car.i, p.x, p.y + 0.6 * c.size, p.z, rim + 9 * k, -k, 1);
    else if (until > 0) tags.name(car.i, p.x, p.y, p.z, -rim - 9 * k, k, until);
    if (car.seat < 0 || car.seat > 3 || p.y < 0) return;
    const strong = clamp(1.6 - car.home * 0.6, 0, 1);
    const bob = Math.abs(Math.sin(stage.time * 4.2)) * (3 + strong * 5);
    const big = k * (this.me.length > 1 ? 0.78 : 0.62) * (1 + strong * 0.45);
    const top = (c.bomb > 0 ? 3.5 : 2.45) * c.size;
    if (far) tags.pin(car.seat, p.x, p.y, p.z, -rim - bob, -big, 1);
    else tags.pin(car.seat, p.x, p.y + top, p.z, bob, big, 1);
  }

  /** The balloons it comes back with, and where these fly when it lands. */
  float(car, c, p, dt) {
    if (c.alive && p.y > 0) {
      car.held = 1;
      car.loose = -1;
      car.away.copy(car.mesh.matrix);
    } else if (car.held) {
      car.held = 0;
      car.loose = 0;
    }
    if (!car.held && car.loose < 0) return;
    if (!car.held) car.loose += dt;
    const s = Math.max(0, car.loose);
    if (s > 2.4) {
      car.loose = -1;
      return;
    }
    const { time } = this.stage;
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * TAU + 0.5;
      const out = 0.34 + Math.sin(time * 2.3 + k * 2) * 0.05;
      // Let go, they rise faster and faster and drift apart.
      place.set(Math.sin(a) * s * 0.7, 1.05 + s * 2 + s * s * (3.2 + k * 0.7), -0.42 + Math.cos(a) * s * 0.7);
      euler.set(Math.cos(a) * out, a, -Math.sin(a) * out + Math.sin(time * 5 + k) * Math.min(0.2, s * 0.3));
      const big = clamp((2.4 - s) * 3, 0, 1) * (k ? 0.92 : 1.06);
      m1.compose(place, turn.setFromEuler(euler), size.set(big, big, big));
      this.balloons.put(m2.multiplyMatrices(car.away, m1), car.balloons[k]);
    }
  }

  /** The bubble that keeps it from being touched, and the jelly dome. */
  cover(car, c, dt) {
    const { stage, shells } = this;
    let want = 0;
    if (c.safe > 0 && c.alive) want = c.y > 0 ? 0.55 : stage.calm || c.safe > 26 || c.safe % 10 > 4 ? 1 : 0.25;
    if (want) car.bubble = ease(car.bubble, want, 25, dt);
    else if (car.bubble > 0) car.bubble = car.bubble > 0.02 ? ease(car.bubble, 0, 14, dt) : 0;
    if (car.bubble) {
      const burst = want ? 1 : 1 + (1 - car.bubble) * 0.35;
      m1.makeScale(1.42 * burst, 1.5 * burst, 1.42 * burst).setPosition(0, 1.08, 0);
      shells.put(m2.multiplyMatrices(car.mesh.matrix, m1), 0, car.bubble, 0);
    }
    if (car.power(c, stage, P.SPRING)) car.jelly = ease(car.jelly, 1, 12, dt);
    else if (c.power === P.SPRING) car.jelly = ease(car.jelly, 0.35, 30, dt);
    else if (car.jelly > 0) car.jelly = car.jelly > 0.02 ? ease(car.jelly, 0, 11, dt) : 0;
    if (car.jelly) {
      // Above 1 it is bursting: it swells while it fades.
      const s = car.jelly > 1 || c.power !== P.SPRING ? 1.28 + 0.4 * Math.abs(1 - car.jelly) : 1.28;
      m1.makeScale(s, s * 1.42, s).setPosition(0, 0.42, 0);
      shells.put(m2.multiplyMatrices(car.mesh.matrix, m1), 1, Math.min(1, car.jelly), 1 + Math.min(1.5, Math.hypot(c.vx, c.vz) * 0.1));
    }
  }

  /** Chilli: flames out of the back. */
  burn(car, c) {
    const { time, quality } = this.stage;
    const n = quality.choice === 'low' ? 1 : FLAMES.length;
    for (let k = 0; k < n; k++) {
      const { x, y, big, fan } = FLAMES[k];
      const flick = 1 + 0.16 * Math.sin(time * 43 + k * 2 + car.i) + 0.12 * Math.sin(time * 29 + k * 5);
      const long = big * flick * (0.8 + 0.8 * car.stretch + 0.03 * Math.hypot(c.vx, c.vz));
      euler.set(0.35 + Math.sin(time * 31 + k) * 0.1, fan + Math.sin(time * 37 + k * 3) * 0.1, 0);
      m1.compose(place.set(x, y, -0.84), turn.setFromEuler(euler), size.set(big, big, long));
      this.flames.put(m2.multiplyMatrices(car.mesh.matrix, m1), WHITE);
    }
  }

  /** The hot potato, tossed from paw to paw. Returns how brightly it glows: it flares up with every tick. */
  cook(car, c) {
    const { time, calm } = this.stage;
    const every = c.bomb < 60 ? 10 : 30;
    const beat = calm ? 0.4 : ((c.bomb % every) / every) ** 2;
    const late = 1 - c.bomb / 360;
    const p = this.stage.pose[car.i];
    const s = 0.8 * c.size * (1 + beat * (0.12 + 0.2 * late));
    const toss = Math.sin(time * 9);
    // It faces the camera, whichever way the car goes.
    const { cam, at } = this.stage;
    const front = Math.atan2(cam.position.x - at.x, cam.position.z - at.z);
    facing.set(-0.35, front, toss * 0.28);
    place.set(p.x + Math.cos(p.a) * toss * 0.12, p.y + (2.46 + (1 - toss * toss) * 0.22) * c.size, p.z - Math.sin(p.a) * toss * 0.12);
    this.potatoes.put(m1.compose(place, turn.setFromEuler(facing), size.set(s, s, s)), WHITE);
    return beat * (0.35 + 0.65 * late);
  }

  dispose() {
    this.tags.gone = true;
    for (const { mesh, mat, geo } of this.cars) {
      mesh.removeFromParent();
      geo.dispose(); // the models are kept, only their copies on the graphics card go
      if (!keeper) keeper = mat;
      if (mat !== keeper) mat.dispose();
    }
  }
}
