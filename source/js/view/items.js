// Snacks lying on the floor (the power-ups). Also places the things each arena brings along
// (vents, dishes, containers, the puck); their models come from the arena's own module.

import { THREE, mats, clamp, lerp } from './kit.js';
import { SNACKS } from './snacks.js';
import { HZ, T, P } from '../sim/config.js';

const MOST = 6; // snacks to be seen at once, those just being eaten included
const DROP = 0.24; // seconds a new snack falls before it hits the floor
const BLINK = 2.8; // seconds it blinks before it goes
const GULP = 0.22; // seconds from the floor to somebody's mouth
const FLOAT = 1.02; // height of its middle over the floor
const GRAVITY = 30; // as fast as the tiles fall

const UP = new THREE.Vector3(0, 1, 0);
const side = new THREE.Vector3();
const place = new THREE.Vector3();
const size = new THREE.Vector3();
const lean = new THREE.Quaternion();
const spin = new THREE.Quaternion();
const shear = new THREE.Matrix4();

export class Items {
  constructor(stage, world) {
    this.stage = stage;
    // What the arena has hung in the root by now, such as the hull of the ship. Things that fall may land on it.
    this.below = stage.root.children.filter((m) => m !== stage.deck.mesh);
    for (const m of this.below) m.traverse((o) => o.geometry?.computeBoundingBox()); // a ray that misses the box is done at once
    this.geo = SNACKS.map((s) => s && s.model());
    // The potato glows on its own beat, so it cannot share its material.
    this.hot = mats().shiny.clone();
    this.hot.emissive.set(0xff1408);
    // Effects read x, y, z, show and type of these to add shadows, discs and smoke.
    this.snacks = Array.from({ length: MOST }, () => {
      const m = new THREE.Mesh(this.geo[1], mats().shiny);
      m.matrixAutoUpdate = false;
      m.visible = false;
      stage.root.add(m);
      return { m, id: -1, type: 0, x: 0, y: 0, z: 0, show: 0, fx: 0, fz: 0, by: -1, t: 0, left: 0, seen: false, falls: false };
    });

    // Things bolted to the floor hang under a group that turns with it.
    this.turning = new THREE.Group();
    stage.root.add(this.turning);
    this.posts = world.A.statics.map((s, i) => {
      const m = stage.arena.prop(s.kind, s, i);
      this.turning.add(m);
      return { s, m, x: 0, y: 0, z: 0 }; // where it is now, for its shadow and its splash
    });
    this.bodies = world.bodies.map((b, i) => {
      const m = stage.arena.prop(b.kind, b, i);
      stage.root.add(m);
      return { b, m, drop: 0, roll: 0 };
    });
  }

  find(id) {
    for (const s of this.snacks) if (s.id === id) return s;
    return null;
  }

  event(e) {
    if (e.k === 'pick') {
      const s = this.find(e.id);
      if (s) {
        s.by = e.i;
        s.t = 0;
      }
    } else if (e.k === 'puck') {
      for (const o of this.bodies) if (o.b.kind === 'puck') o.drop = 1;
    }
  }

  update(world, alpha, dt) {
    const now = world.tick - 1 + alpha;
    // Snacks lean back from the viewer, who mostly looks down on them, to show their front.
    const { cam, at, pitch, theta, time } = this.stage;
    const a = Math.atan2(cam.position.x - at.x, cam.position.z - at.z);
    lean.setFromAxisAngle(side.set(-Math.cos(a), 0, Math.sin(a)), clamp(pitch - 0.45, 0, 0.75));
    this.front = a;

    for (const s of this.snacks) s.seen = false;
    for (const p of world.picks) {
      let s = this.find(p.id);
      if (!s) {
        s = this.find(-1);
        if (!s) continue;
        Object.assign(s, { id: p.id, type: p.type, fx: p.x, fz: p.z });
        s.m.geometry = this.geo[p.type];
        s.m.material = p.type === P.BOMB ? this.hot : mats().shiny;
      }
      s.seen = true;
      // Online, a meal or a fall can turn out not to have happened: then it lies there as before.
      s.by = -1;
      s.t = 0;
      s.falls = false;
      s.age = (now - p.born) / HZ;
      s.left = T.pickLife - s.age;
    }
    const c = Math.cos(theta);
    const n = Math.sin(theta);
    for (const s of this.snacks) {
      if (s.id < 0) continue;
      s.x = s.fx * c - s.fz * n;
      s.z = s.fx * n + s.fz * c;
      if (s.seen) this.lie(s, time);
      else if (s.by >= 0) this.gulp(s, dt);
      else this.leave(s, dt);
      s.m.visible = s.show > 0.01;
      s.m.matrixWorldNeedsUpdate = true;
    }
    this.hot.emissiveIntensity = 0.02 + 0.3 * (0.5 + 0.5 * Math.sin(time * 7));

    this.turning.rotation.y = -theta;
    for (const o of this.posts) {
      this.stand(o, now);
      const { x, z } = o.m.position;
      o.x = x * c - z * n;
      o.z = x * n + z * c;
    }
    for (let i = 0; i < this.bodies.length; i++) this.loose(this.bodies[i], this.stage.bodyPose[i], dt);
  }

  /** On the floor: drops in, bounces, then hovers and turns until its time is nearly up. */
  lie(s, time) {
    const t = s.age - DROP;
    let y = FLOAT + Math.sin(time * 2.6 + s.id) * 0.1;
    let tall = 1;
    if (t < 0) {
      const k = Math.max(0, s.age / DROP);
      y = lerp(7, 0.62, k * k);
      tall = 1.25;
      s.show = Math.min(1, 0.4 + k);
    } else {
      const ring = Math.exp(-5.5 * t); // how much of the landing is still to be felt
      tall = 1 - 0.48 * ring * Math.cos(t * 17);
      y = lerp(y, 0.62, ring) + Math.abs(Math.sin(Math.min(t * 7.5, Math.PI))) * 0.7;
      s.show = 1;
    }
    if (s.left < BLINK && s.left > 0) {
      if (this.stage.calm) s.show = 0.55 + 0.45 * (s.left / BLINK);
      else {
        const beat = (BLINK - s.left) * (2.4 + (BLINK - s.left) * 0.65); // faster and faster
        s.show = beat % 1 < 0.6 ? 1 : 0;
      }
    }
    s.y = y;
    this.pose(s, time, tall);
  }

  /** Into somebody's mouth: up, over and gone. */
  gulp(s, dt) {
    s.t += dt;
    const k = s.t / GULP;
    if (k >= 1) {
      s.id = -1;
      s.show = 0;
      return;
    }
    const p = this.stage.pose[s.by];
    const q = k * k;
    s.x = lerp(s.x, p.x, q);
    s.y = lerp(FLOAT, p.y + 1.5, k) + Math.sin(k * Math.PI) * 0.9;
    s.z = lerp(s.z, p.z, q);
    s.show = 1.12 - 0.8 * q;
    this.pose(s, this.stage.time + s.t * 9, 1 + 0.35 * Math.sin(k * Math.PI));
  }

  /** Nobody wanted it, or the floor went. */
  leave(s, dt) {
    if (!s.t) s.falls = s.left > 0.1;
    s.t += dt;
    if (s.falls) {
      s.y = FLOAT - 0.5 * GRAVITY * s.t * s.t;
      s.show = 1;
    } else s.show = 1 - s.t / 0.16;
    if (s.t > (s.falls ? 2.5 : 0.16)) {
      s.id = -1;
      s.show = 0;
    }
    this.pose(s, this.stage.time, 1);
  }

  pose(s, time, tall) {
    const wide = s.show / Math.sqrt(tall);
    size.set(wide, s.show * tall, wide);
    let turn = time * 1.5 + s.id;
    let slant = 0;
    if (s.type === P.BOMB) {
      // It never turns its worried face away, and trembles.
      turn = this.front + Math.sin(time * 1.9) * 0.45;
      slant = Math.sin(time * 41) * 0.05 + Math.sin(time * 2.7) * 0.12;
    } else if (s.type === P.BLAST) {
      // Shaken: every now and then the pressure shows.
      slant = Math.sin(time * 52) * 0.13 * Math.max(0, Math.sin(time * 2.9)) ** 3;
    } else if (s.type === P.TURBO) slant = -0.16;
    spin.setFromAxisAngle(UP, turn);
    s.m.matrix.compose(place.set(s.x, s.y, s.z), spin.premultiply(lean), size);
    if (s.type === P.SPRING) {
      // The plate keeps still and the pudding sways on it.
      const w = Math.sin(time * 9.5) * 0.17 + (tall - 1) * 0.3;
      const u = Math.cos(time * 7.3) * 0.11;
      shear.set(1, w, 0, w * 0.45, 0, 1 + Math.sin(time * 11) * 0.05, 0, 0, 0, u, 1, u * 0.45, 0, 0, 0, 1);
      s.m.matrix.multiply(shear);
    } else if (slant) s.m.matrix.multiply(shear.makeRotationZ(slant));
  }

  /** Shakes and falls together with the tile it stands on. */
  stand(o, now) {
    const { s, m } = o;
    const gone = (now - s.until) / HZ;
    const tile = this.stage.world.A.tiles[s.tile];
    if (gone > 0 && tile.fall > now) {
      // Its floor is still there, so it is cleared away: a little hop, then up and out.
      const k = gone / 0.75;
      o.y = -0.35 * Math.sin(Math.min(1, k * 3) * Math.PI) + 34 * Math.max(0, k - 0.25) ** 2;
      m.visible = k < 1;
      m.position.set(s.x, o.y, s.z);
      m.scale.setScalar(clamp(2.2 - k * 2.2, 0.01, 1));
      return;
    }
    const f = this.stage.deck.state;
    const i = s.tile * 4;
    o.y = f[i];
    m.visible = gone < 3;
    place.set(s.x - tile.x, 0, s.z - tile.z);
    m.rotation.set(f[i + 1], 0, f[i + 2], 'ZYX'); // the order the floor tips its tiles in
    place.applyEuler(m.rotation);
    m.position.set(tile.x + place.x, o.y + place.y, tile.z + place.z);
  }

  loose(o, p, dt) {
    const { b, m } = o;
    m.visible = !b.gone;
    let y = p.y;
    if (o.drop > 0) {
      // A new puck comes down out of the sky, and bounces.
      o.drop = Math.max(0, o.drop - dt / 0.85);
      const t = (1 - o.drop) * 0.85;
      y += t < 0.32 ? 10 * (1 - (t / 0.32) ** 2) : t < 0.62 ? 1.1 * (1 - ((t - 0.47) / 0.15) ** 2) : 0.28 * Math.max(0, 1 - ((t - 0.73) / 0.11) ** 2);
    }
    m.position.set(p.x, y, p.z);
    // Falling things tip over the way they were going.
    const over = Math.min(0, p.y) * -0.07;
    const v = Math.hypot(b.vx, b.vz) + 0.5;
    if (b.r) o.roll += (b.vx - b.vz) * 0.1 * dt;
    m.rotation.set((b.vz / v) * over, o.roll, (-b.vx / v) * over);
  }

  dispose() {
    // Whatever hangs under the root is freed with it; these are shared or not in use just now.
    for (const g of this.geo) g?.dispose();
    this.hot.dispose();
  }
}
