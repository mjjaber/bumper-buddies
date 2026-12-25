// Everything that flies, flashes, smokes or lies on the floor for a moment. Events start most
// of it; shadows, trails and skid marks follow from how the cars move.

import { THREE, paint, box, clamp, lerp } from './kit.js';
import { Solids, Marks, Cards, toyMaterial, tint, FRONT, LEVEL } from './pools.js';
import { comicSheet } from './comic.js';
import { SNACKS, FUSE } from './snacks.js';
import { groundAt } from '../sim/arenas.js';
import { BUDDIES, HZ, P, T } from '../sim/config.js';

const TAU = Math.PI * 2;
const color = (n) => new THREE.Color(n);
const rnd = (a, b) => a + Math.random() * (b - a);

const WHITE = color(0xffffff);
const FOAM = color(0xcdeeff);
const SODA = color(0x2fb4ff);
const SPARK = color(0xffd021);
const EMBER = color(0xff8216);
const FIRE = color(0xffe04a);
const FLAME = color(0xff4a12);
const SOOT = color(0x4b3b52);
const ASH = color(0xa89aac);
const MASH = color(0xffe08a);
const CRUST = color(0xb9782f);
const PARTY = [0xffc91f, 0xff7eb0, 0xf4562a, 0x3fb950, 0x2f7df0, 0x8a56e8, 0x1fc4c0, 0xffffff].map(color);

const T_WHITE = tint(0xffffff);
const T_SODA = tint(0x2fa8f5);
const T_SOOT = tint(0x2a1f2c);
const T_MASH = tint(0xffdf8c);
const T_ALARM = tint(0xff2f5c);
const T_POWER = SNACKS.map((s) => s && tint(s.color));
const POWER = SNACKS.map((s) => s && color(s.color));

const STEP = 0.55; // how far a skid mark reaches before the next one starts
const PUFF_S = 0.02; // seconds between two puffs of a boost

// How far something that fell off has come. In between it is on its way down to the end of the world.
const UP = 0;
const FALLING = 1;
const SUNK = 2;

const HITS = ['bonk', 'pow', 'wham'];
const BOW = 0.74; // share of its time after which a word starts to go

export class Fx {
  constructor(stage, world) {
    this.stage = stage;
    this.world = world;
    const { root, look } = stage;
    const mat = toyMaterial();
    this.marks = new Marks(root, 240);
    this.puffs = new Solids(root, paint(new THREE.IcosahedronGeometry(1, 1), 0x959dc4, 0xffffff), mat, 180);
    this.dots = new Solids(root, paint(new THREE.OctahedronGeometry(1.06, 1), 0xbcc6e6, 0xffffff), mat, 200);
    this.bits = new Solids(root, paint(box(1, 1, 1), 0xd0ccd8, 0xffffff), mat, 240);
    this.stars = new Solids(root, starShape(), mat, 60);
    this.solids = [this.puffs, this.dots, this.bits, this.stars];
    const { map, cell } = comicSheet();
    this.cell = cell;
    this.cards = new Cards(root, 28, map);

    this.floor = floorColors(stage.deck);
    this.side = color(look.floor.side);
    const mean = this.floor.reduce((s, c) => s.add(c), color(0)).multiplyScalar(1 / this.floor.length);
    this.dust = mean.clone().lerp(WHITE, 0.5); // the floor's own colour, much paler
    this.ice = world.A.id === 'rink';
    // Tyres leave dark marks, but pale scuffs on a floor that is dark itself.
    const dark = mean.r + mean.g + mean.b < 0.4;
    this.skidTint = this.ice ? tint(0x4a93bb) : dark ? tint(this.dust.getHex()) : shade(look.floor.under ?? look.floor.side);
    this.skidAlpha = this.ice ? 0.8 : dark ? 0.3 : 0.5;
    this.shadow = shade(look.floor.under ?? look.floor.side);
    // Shadows lean away from the sun a little.
    const [sx, sy, sz] = look.sun.from;
    this.sunX = -sx / sy;
    this.sunZ = -sz / sy;
    this.splashColor = color(look.splash.color);
    this.splashDark = color(look.splash.color).lerp(color(look.back.low), 0.35);

    this.cars = world.cars.map((c, i) => {
      const b = BUDDIES[world.riders[i].buddy];
      return {
        color: color(b.body), pale: color(b.body).lerp(WHITE, 0.45), tint: tint(b.body), heart: tint(b.body).map((v) => lerp(v, 1, 0.75)),
        i, x: 0, z: 0, skid: false, track: null, puff: 0, next: 0, smoke: 0, dizzy: 0, fell: SUNK,
      };
    });
    this.tileDone = new Uint8Array(world.A.tiles.length);
    this.propDone = new Uint8Array(world.A.statics.length);
    this.bodyFell = new Uint8Array(world.bodies.length).fill(SUNK);
    this.party = { left: 0, next: 0, who: [] };
    this.said = 0; // which word comes next
    this.wait = 0; // seconds until somebody else's hit may be shouted about again
    this.smoke = 0;

    this.tick = 0;
    this.inward = world.A.def.sway ? new Float32Array(9) : null;
    this.air = { windX: 0, windZ: 0, inward: this.inward, ground: (x, z) => groundAt(this.world.A, x, z, this.world.tick) >= 0 };
  }

  /** How many of `n` pieces to use here: fewer on a slow device, and for people who asked for calm. */
  few(n) {
    return Math.max(1, Math.round(n * (this.stage.quality.choice === 'low' ? 0.5 : 1) * (this.stage.calm ? 0.6 : 1)));
  }

  event(e) {
    this['on_' + e.k]?.(e);
  }

  // ---------------------------------------------------------------- hits

  on_bump(e) {
    const mine = this.stage.me.includes(e.a) || this.stage.me.includes(e.b);
    this.hit(e.x, e.z, e.nx, e.nz, e.s, this.cars[e.a].color, this.cars[e.b].color);
    if (e.sprung >= 0) {
      this.boing(e.x, e.z);
      this.shout('boing', e.x, e.z, e.s + 6, mine);
    } else if (e.s > (mine ? 12.5 : 16)) this.shout('hit', e.x, e.z, e.s, mine);
  }

  on_thud(e) {
    const p = this.stage.pose[e.i];
    const d = Math.hypot(p.x - e.x, p.z - e.z) || 1;
    const c = this.cars[e.i].color;
    const mine = this.stage.me.includes(e.i);
    this.hit(e.x, e.z, (p.x - e.x) / d, (p.z - e.z) / d, e.s, c, this.ice ? WHITE : c);
    if (e.s > (mine ? 10.5 : 14)) this.shout(e.what === 'puck' ? 'hit' : 'clonk', e.x, e.z, e.s, mine);
  }

  /** Sparks, chips of paint, dust and a star, all growing with the strength of the hit. */
  hit(x, z, nx, nz, s, one, two) {
    const q = clamp((s - 3) / 17, 0, 1);
    const flat = Math.atan2(nx, nz);
    const y = 0.75;
    for (let i = this.few(2 + q * 9); i > 0; i--) {
      // Mostly out sideways between the two, where there is room.
      const a = flat + (i % 2 ? 1 : -1) * rnd(0.9, 2.2);
      const v = rnd(5, 9) + q * 9;
      const p = this.bits.add(x, y, z, 0.11 + q * 0.04, rnd(0.18, 0.3) + q * 0.1, SPARK);
      p.vx = Math.sin(a) * v;
      p.vz = Math.cos(a) * v;
      p.vy = rnd(2, 6 + q * 5);
      p.fall = 16;
      p.drag = 3;
      p.lean = 0.42;
      p.b = EMBER;
      p.from = 1;
    }
    if (s < 6) return;
    for (let i = this.few(1 + q * 5); i > 0; i--) {
      const a = rnd(0, TAU);
      const v = rnd(2.5, 5) + q * 4;
      const p = this.bits.add(x, y, z, rnd(0.16, 0.26), rnd(0.5, 0.8), i % 2 ? one : two);
      p.vx = Math.sin(a) * v;
      p.vz = Math.cos(a) * v;
      p.vy = rnd(5, 9);
      p.fall = 26;
      p.bounce = 0.4;
      p.tall = 0.5;
      this.tumble(p, 14);
    }
    for (let i = this.few(2 + q * 6); i > 0; i--) {
      const a = flat + (i % 2 ? 1 : -1) * rnd(1, 2.1);
      const v = rnd(2, 4) + q * 5;
      const p = this.puff(x, 0.45, z, rnd(0.2, 0.32) + q * 0.16, rnd(0.3, 0.45), this.dust);
      p.vx = Math.sin(a) * v;
      p.vz = Math.cos(a) * v;
      p.vy = rnd(0.5, 2);
      p.drag = 5;
      p.light = 1;
    }
    if (s < 8.5) return;
    if (!this.stage.calm) this.flash(this.cell.hit, x, 1.1, z, 1.7 + q * 2.3, 0.17 + q * 0.07);
    if (s < 11) return;
    this.ring(x, z, 0.6, 1.7 + q * 2, 0.3, T_WHITE, 0.6, 0.16);
    for (let i = this.few(q * 4); i > 0; i--) this.starlet(x, 1, z, 3 + q * 3, 7 + q * 3);
  }

  boing(x, z) {
    for (let i = 0; i < 3; i++) {
      const m = this.ring(x, z, 0.5, 2.4 + i * 0.5, 0.45, T_POWER[P.SPRING], 0.8, 0.14);
      m.wait = i * 0.07;
    }
    for (let i = this.few(8); i > 0; i--) {
      const a = rnd(0, TAU);
      const p = this.puff(x, 0.8, z, rnd(0.18, 0.32), rnd(0.5, 0.8), POWER[P.SPRING]);
      p.vx = Math.sin(a) * rnd(3, 8);
      p.vz = Math.cos(a) * rnd(3, 8);
      p.vy = rnd(5, 10);
      p.fall = 24;
      p.bounce = 0.55;
    }
  }

  /**
   * A comic word over a hit: 'hit' for the next of the usual ones. At most two at once, and the
   * people playing here come first.
   */
  shout(name, x, z, s, mine) {
    const { mode } = this.stage;
    if (mode === 'menu' || mode === 'win' || (!mine && this.wait > 0 && name !== 'boom')) return;
    const rank = s + (mine ? 100 : 0);
    let count = 0;
    let least = null;
    let low = Infinity;
    for (let i = 0; i < this.cards.live; i++) {
      const c = this.cards.list[i];
      if (!c.rank) continue;
      count++;
      let worth = c.rank;
      if (Math.abs(c.x - x) + Math.abs(c.z - z) < 4.5) {
        // Nobody can read two words on top of each other, so the older one bows out.
        if (worth > rank + 50) return;
        c.age = Math.max(c.age, c.life * BOW);
        worth = 0;
      }
      if (worth < low) {
        low = worth;
        least = c;
      }
    }
    if (count > 1) {
      if (low >= rank) return;
      least.age = least.life; // makes room
    }
    this.wait = 0.5;
    if (name === 'hit') name = HITS[this.said++ % HITS.length];
    const big = 1.7 + clamp((s - 12) / 20, 0, 1) * 1.2;
    const wide = (big * this.cell[name][2] * 2) / this.cell[name][3]; // the sheet is twice as wide as high
    // One's own car has to stay in sight: when it is thrown up the screen the word stands below the hit.
    const { cam, at, pose, me } = this.stage;
    const a = Math.atan2(cam.position.x - at.x, cam.position.z - at.z);
    const own = mine && pose[me.find((i) => Math.hypot(pose[i].x - x, pose[i].z - z) < 4)];
    const under = own && (own.x - x) * Math.sin(a) + (own.z - z) * Math.cos(a) < 0;
    const near = under ? 2.9 : 0;
    const c = this.cards.add(this.cell[name], FRONT, x + Math.sin(a) * near, under ? 1 : 4, z + Math.cos(a) * near, wide, big, 0.7, this.stage.calm ? calmWord : word);
    c.rank = rank;
    c.turn = c.tilt = rnd(0.08, 0.2) * (Math.random() < 0.5 ? -1 : 1);
    this.keepInside(c, 1.1);
  }

  /** Slides a card sideways or down until `share` of its half width is on the screen all round. */
  keepInside(c, share) {
    const { w, dist, cam, at, h } = this.stage;
    const px = h / 2 / Math.tan((cam.fov * Math.PI) / 360) / dist; // CSS pixels to a unit
    this.stage.project(c.x, c.y, c.z, spot);
    const half = (c.w * px * share) / 2;
    const dx = (clamp(spot.x, Math.min(half + 4, w / 2), Math.max(w - half - 4, w / 2)) - spot.x) / px;
    const dy = Math.max(0, 70 * share - spot.y) / px;
    const a = Math.atan2(cam.position.x - at.x, cam.position.z - at.z);
    c.x += dx * Math.cos(a) + dy * Math.sin(a);
    c.z += -dx * Math.sin(a) + dy * Math.cos(a);
  }

  // ---------------------------------------------------------------- driving

  on_boost(e) {
    const p = this.stage.pose[e.i];
    const c = this.cars[e.i];
    c.puff = 0;
    for (let i = this.few(3 + e.q * 7); i > 0; i--) {
      const a = p.a + Math.PI + rnd(-0.9, 0.9);
      const v = rnd(2, 4) + e.q * 5;
      const size = rnd(0.26, 0.36) + e.q * 0.24;
      const o = this.puff(p.x - Math.sin(p.a) * 0.8, rnd(0.25, 0.6), p.z - Math.cos(p.a) * 0.8, size, rnd(0.32, 0.5), i % 3 ? this.dust : c.pale);
      o.vx = Math.sin(a) * v;
      o.vz = Math.cos(a) * v;
      o.vy = rnd(0.5, 2);
      o.drag = 4.5;
      o.light = 1;
    }
    if (e.q > 0.55) this.ring(p.x, p.z, 0.8, 2.1 + e.q, 0.28, c.tint, 0.7, 0.13);
  }

  /** One puff of the trail behind a boosting car; `over` is how long ago it was due. */
  trail(car, st, p, over) {
    const q = car.boostQ;
    const hot = car.power === P.TURBO;
    const sx = Math.sin(p.a);
    const sz = Math.cos(p.a);
    st.next = (st.next + 1) % 3;
    // One big, then two small ones to either side: even puffs would look like a string of beads.
    const w = st.next ? (st.next === 1 ? 1 : -1) * rnd(0.3, 0.75) * car.size : rnd(-0.35, 0.35);
    const r = (0.22 + q * 0.3) * (st.next ? rnd(0.4, 0.7) : rnd(0.95, 1.25)) * car.size;
    const x = p.x - sx * 0.9 * car.size - car.vx * over;
    const z = p.z - sz * 0.9 * car.size - car.vz * over;
    const o = this.puff(x + sz * w, rnd(0.25, 0.5), z - sx * w, r, 0.24 + q * 0.18 + rnd(0, 0.1), hot ? FIRE : st.next === 1 ? st.pale : this.dust);
    o.vx = sz * w * 2.5 - sx * 2;
    o.vz = -sx * w * 2.5 - sz * 2;
    o.vy = rnd(0.6, 2.6);
    o.drag = 3;
    o.light = 1;
    o.hold = 0.3;
    if (hot) o.b = FLAME;
    if (q > 0.6 && st.next) {
      const l = this.bits.add(x + sz * w * 1.5, 0.3, z - sx * w * 1.5, 0.12, 0.2, hot ? SPARK : st.pale);
      l.vx = car.vx * 0.45;
      l.vz = car.vz * 0.45;
      l.lean = 1;
      l.tall = 0.8;
    }
  }

  skids(car, st, p, env, theta) {
    // How the car moves over the floor, which may itself be turning.
    const vx = car.vx + env.omega * p.z;
    const vz = car.vz - env.omega * p.x;
    const side = Math.abs(vx * Math.cos(p.a) - vz * Math.sin(p.a));
    const speed = Math.hypot(vx, vz);
    const slip = car.stun > 0 ? speed * 0.8 : side;
    const c = Math.cos(theta);
    const s = Math.sin(theta);
    const x = p.x * c + p.z * s; // in the floor's own frame, so the mark turns with it
    const z = p.z * c - p.x * s;
    if (slip < (st.skid ? 1.8 : 3.2) || speed < 2.5) {
      st.skid = false;
      return;
    }
    if (!st.skid) {
      st.skid = true;
      st.track = null;
      st.x = x;
      st.z = z;
      return;
    }
    const dx = x - st.x;
    const dz = z - st.z;
    const d = Math.hypot(dx, dz);
    if (d < STEP) return;
    if (d < 3) {
      const alpha = this.skidAlpha * clamp((slip - 2) / 5, 0.3, 1);
      const m = this.marks.add((x + st.x) / 2, (z + st.z) / 2, 0.52 * car.size, d / 2, this.ice ? 3.2 : 2.4, this.skidTint, alpha);
      m.turn = Math.atan2(dx, dz);
      m.twin = 1;
      m.line = this.ice ? 0.04 : 0.085;
      m.soft = this.ice ? 0.035 : 0.05;
      m.hold = 0.4;
      m.rides = true;
      const slant = st.track ? clamp(Math.tan((m.turn - st.track.turn) / 2), -0.4, 0.4) : 0;
      m.round = 0;
      m.rough = slant;
      if (st.track) st.track.round = -slant;
      st.track = m;
      if (Math.random() < (this.ice ? 0.7 : 0.35) * this.few(10) / 10) {
        const o = this.puff(p.x + rnd(-0.6, 0.6), 0.2, p.z + rnd(-0.6, 0.6), rnd(0.14, 0.26), rnd(0.3, 0.5), this.ice ? WHITE : this.dust);
        o.vx = vx * 0.3;
        o.vz = vz * 0.3;
        o.vy = rnd(1, 3);
        o.drag = 3;
        o.light = 1;
      }
    }
    st.x = x;
    st.z = z;
  }

  on_land(e) {
    this.dustRing(e.x, e.z, 1.05, 16, 7);
    this.ring(e.x, e.z, 1, 2.6, 0.32, this.cars[e.i].tint, 0.8, 0.16);
  }

  on_save(e) {
    const p = this.stage.pose[e.i];
    this.dustRing(p.x, p.z, 0.9, 5, 3);
  }

  on_full(e) {
    if (!this.stage.me.includes(e.i)) return;
    const p = this.stage.pose[e.i];
    this.ring(p.x, p.z, 1.3, 2.3, 0.3, T_WHITE, 0.8, 0.12);
    for (let i = this.few(4); i > 0; i--) this.starlet(p.x, 1.2, p.z, 4, 7);
  }

  // ---------------------------------------------------------------- snacks

  on_spawn(e) {
    this.dustRing(e.x, e.z, 0.5, 6, 4, 0.24); // when it hits the floor
    const m = this.ring(e.x, e.z, 0.5, 2, 0.4, T_POWER[e.type], 0.85, 0.14);
    m.wait = 0.24;
  }

  on_pick(e) {
    const eaten = this.stage.items.find(e.id);
    if (!eaten) return;
    const p = this.stage.pose[e.i];
    const c = POWER[eaten.type];
    for (let i = this.few(9); i > 0; i--) {
      const a = rnd(0, TAU);
      const o = (i % 3 ? this.bits : this.stars).add(p.x, 1.7, p.z, i % 3 ? rnd(0.16, 0.26) : 0.34, rnd(0.45, 0.7), i % 3 ? c : SPARK);
      o.vx = Math.sin(a) * rnd(2, 5);
      o.vz = Math.cos(a) * rnd(2, 5);
      o.vy = rnd(5, 9);
      o.fall = 22;
      o.wait = 0.2; // when it goes down
      this.tumble(o, 12);
    }
    const m = this.ring(p.x, p.z, 1, 2.3, 0.35, T_POWER[eaten.type], 0.9, 0.16);
    m.wait = 0.2;
  }

  on_unpick(e) {
    const s = this.stage.items.find(e.id);
    if (!s || s.left > 0.1) return; // that one falls with its tile
    this.poof(s.x, 0.9, s.z, 6, this.dust);
  }

  on_fade(e) {
    const p = this.stage.pose[e.i];
    this.poof(p.x, 1.2, p.z, 6, this.dust);
  }

  on_pass(e) {
    const p = this.stage.pose[e.to];
    this.poof(p.x, 2, p.z, 6, SOOT);
    this.ring(p.x, p.z, 0.8, 2.6, 0.35, T_ALARM, 0.9, 0.18);
  }

  on_tick(e) {
    // The last second counts down on the floor as well.
    const p = this.stage.pose[e.i];
    this.ring(p.x, p.z, e.left < 60 ? 2.4 : 1.8, 1, 0.24, T_ALARM, 0.8, 0.13);
  }

  /** Everyone near the can goes flying: a rolling wave of foam as wide as the shove. */
  on_blast(e) {
    const { x, z, r } = e;
    const wave = this.few(52);
    for (let i = 0; i < wave; i++) {
      // Every other one is small froth, a little ahead of the wave or behind it.
      const small = i % 2;
      const a = ((i + rnd(-0.6, 0.6)) / wave) * TAU;
      const size = small ? rnd(0.24, 0.5) : rnd(0.6, 1.05);
      const p = this.puff(x + Math.sin(a) * 0.8, rnd(0.2, 0.6), z + Math.cos(a) * 0.8, size, rnd(0.48, 0.68), i % 5 ? WHITE : FOAM);
      const v = r * 4.1 * (small ? rnd(0.78, 1.1) : rnd(0.92, 1.03));
      p.vx = Math.sin(a) * v;
      p.vz = Math.cos(a) * v;
      p.vy = small ? rnd(1, 6) : rnd(0, 2);
      p.fall = 6;
      p.drag = 3.4;
      p.hold = 0.5;
    }
    for (let i = this.few(10); i > 0; i--) {
      const a = rnd(0, TAU);
      const v = rnd(5, 13); // clears the middle at once, where somebody is driving
      const p = this.puff(x, 0.8, z, rnd(0.5, 0.95), rnd(0.3, 0.45), i % 3 ? WHITE : FOAM);
      p.vx = Math.sin(a) * v;
      p.vz = Math.cos(a) * v;
      p.vy = rnd(2, 7);
      p.drag = 3;
      p.fall = 8;
    }
    for (let i = this.few(20); i > 0; i--) {
      const a = rnd(0, TAU);
      const v = rnd(4, r * 2.2);
      const p = this.puff(x, 1, z, rnd(0.13, 0.24), rnd(0.6, 0.95), i % 3 ? SODA : WHITE);
      p.vx = Math.sin(a) * v;
      p.vz = Math.cos(a) * v;
      p.vy = rnd(8, 18);
      p.fall = 30;
      p.lean = 0.07;
      p.hold = 0.7;
    }
    this.ring(x, z, 0.8, r, 0.55, T_SODA, 0.85, 0.42).soft = 0.12;
    this.ring(x, z, 0.8, r * 0.97, 0.55, T_WHITE, 0.95, 0.2);
    for (let i = this.few(9); i > 0; i--) this.puddle(x, z, i === 1 ? 0 : rnd(1.6, r * 0.8), i === 1 ? 1.3 : rnd(0.25, 0.6), T_SODA, 0.34);
    if (!this.stage.calm) this.flash(this.cell.bang, x, 1.2, z, 5, 0.2);
  }

  on_boom(e) {
    const { x, z } = e;
    if (!this.stage.calm) this.flash(this.cell.bang, x, 1.6, z, 8.5, 0.24);
    for (let i = this.few(18); i > 0; i--) {
      const a = rnd(0, TAU);
      const v = rnd(3, 17);
      const p = this.puff(x, 1, z, rnd(1, 1.8), rnd(0.36, 0.56), FIRE);
      p.vx = Math.sin(a) * v;
      p.vz = Math.cos(a) * v;
      p.vy = rnd(2, 11);
      p.drag = 5;
      p.b = FLAME;
      p.hold = 0.3;
    }
    // The smoke rolls outward, so whoever stands in the middle can soon be seen again.
    const smoke = this.few(15);
    for (let i = 0; i < smoke; i++) {
      const a = ((i + rnd(-0.4, 0.4)) / smoke) * TAU;
      const v = rnd(12, 21);
      const p = this.puff(x, rnd(0.5, 1.2), z, rnd(0.75, 1.25), rnd(0.6, 0.95), SOOT);
      p.vx = Math.sin(a) * v;
      p.vz = Math.cos(a) * v;
      p.vy = rnd(2, 8);
      p.drag = 4.6;
      p.b = ASH;
      p.wait = rnd(0.06, 0.16);
      p.hold = 0.2;
      p.light = 1;
    }
    for (let i = this.few(22); i > 0; i--) {
      const a = rnd(0, TAU);
      const v = rnd(4, 14);
      const skin = i % 4 === 0;
      const p = skin ? this.bits.add(x, 1.2, z, rnd(0.35, 0.55), rnd(1, 1.5), CRUST) : this.puff(x, 1.2, z, rnd(0.2, 0.42), rnd(1, 1.5), MASH);
      p.vx = Math.sin(a) * v;
      p.vz = Math.cos(a) * v;
      p.vy = rnd(8, 16);
      p.fall = 30;
      p.bounce = 0.2;
      p.from = 1;
      p.hold = 0.8;
      if (skin) p.tall = 0.4;
      this.tumble(p, 10);
    }
    this.ring(x, z, 1, 6.2, 0.45, T_WHITE, 0.9, 0.4);
    const burnt = this.marks.add(x, z, 2.3, 2.3, 4.5, T_SOOT, 0.5);
    burnt.round = 2.3;
    burnt.rough = 0.4;
    burnt.soft = 0.45;
    burnt.hold = 0.5;
    this.stick(burnt);
    for (let i = this.few(8); i > 0; i--) this.puddle(x, z, rnd(2, 5.6), rnd(0.3, 0.62), T_MASH, 0.95);
    this.shout('boom', x, z, 32, this.stage.me.includes(e.i));
  }

  // ---------------------------------------------------------------- floor and falls

  on_crack(e) {
    for (let i = this.few(6); i > 0; i--) this.rimDust(e.i, 0.1, rnd(0.12, 0.24));
  }

  on_tile(e) {
    for (let i = this.few(12); i > 0; i--) {
      this.onTile(e.i, rnd(0.2, 1));
      const p = this.bits.add(spot.x, -0.1, spot.z, rnd(0.2, 0.44), rnd(0.75, 1.15), i % 3 ? this.floor[e.i] : this.side);
      p.vx = rnd(-2, 2);
      p.vz = rnd(-2, 2);
      p.vy = rnd(0.5, 5);
      p.fall = 28;
      p.hold = 0.7;
      p.from = 1;
      this.tumble(p, 9);
    }
    for (let i = this.few(8); i > 0; i--) this.rimDust(e.i, -0.2, rnd(0.16, 0.36));
  }

  /** A bit of dust out of the gap round tile `i`. */
  rimDust(i, y, size) {
    this.onTile(i, 1);
    const p = this.puff(spot.x, y, spot.z, size, rnd(0.35, 0.6), this.dust);
    p.vy = rnd(1.2, 3.2);
    p.drag = 3;
    p.light = 1;
    p.hold = 0.2;
  }

  /** Puts a random place on tile `i` in `spot`, `k` of the way from its middle to its rim. */
  onTile(i, k) {
    const { A } = this.world;
    const t = A.tiles[i];
    const reach = (A.s || (t.r1 - t.r0) * A.ax) * 0.5 * k;
    const a = rnd(0, TAU);
    const long = reach / Math.max(Math.abs(Math.sin(a)), Math.abs(Math.cos(a))); // out to a square, not a circle
    const x = t.x + Math.sin(a) * long;
    const z = t.z + Math.cos(a) * long;
    const c = Math.cos(this.stage.theta);
    const s = Math.sin(this.stage.theta);
    spot.x = x * c - z * s;
    spot.z = x * s + z * c;
  }

  on_fall(e) {
    for (let i = this.few(4); i > 0; i--) {
      const p = this.bits.add(e.x + rnd(-0.6, 0.6), 0, e.z + rnd(-0.6, 0.6), rnd(0.14, 0.24), rnd(0.5, 0.8), this.side);
      p.vx = rnd(-2, 2);
      p.vz = rnd(-2, 2);
      p.vy = rnd(2, 5);
      p.fall = 28;
      this.tumble(p, 9);
    }
  }

  /** The puck or a container went over the edge. */
  on_drop(e) {
    this.on_fall(e);
    this.poof(e.x, 0.2, e.z, 5, this.dust);
  }

  /** Somebody is out of this life: their colour shoots up where they went over. */
  on_ko(e) {
    const st = this.cars[e.v];
    const last = e.lives === 0;
    // Two bursts inside each other: its own colour, and a pale heart.
    const rim = this.flare(e.x, e.z, this.cell.flare, st.tint, last ? 6 : 4.4, last);
    this.keepInside(rim, 0.4);
    this.flare(rim.x, rim.z, this.cell.core, st.heart, last ? 4 : 2.9, last).turn = rim.turn;
    for (let i = this.few(last ? 16 : 10); i > 0; i--) {
      const p = this.bits.add(e.x + rnd(-1.3, 1.3), rnd(0, 2), e.z + rnd(-1.3, 1.3), rnd(0.24, 0.36), rnd(0.35, 0.6), i % 3 ? st.color : st.pale);
      p.vy = rnd(20, last ? 46 : 36);
      p.drag = 3;
      p.lean = 0.2;
      p.wide = p.deep = 0.45;
      p.hold = 0.3;
    }
    for (let i = this.few(last ? 26 : 16); i > 0; i--) {
      const a = rnd(0, TAU);
      const v = rnd(1, 4.5);
      const p = this.bits.add(e.x, -1, e.z, rnd(0.2, 0.36), rnd(0.75, 1.2), i % 4 ? st.color : WHITE);
      p.vx = Math.sin(a) * v;
      p.vz = Math.cos(a) * v;
      p.vy = rnd(11, last ? 22 : 18);
      p.fall = 26;
      p.drag = 0.4;
      p.from = 1;
      p.hold = 0.6;
      p.tall = 0.5;
      this.tumble(p, 12);
    }
    for (let i = this.few(last ? 7 : 4); i > 0; i--) this.starlet(e.x, 0, e.z, 4, 14, i % 2 ? st.color : SPARK, 0.5);
  }

  flare(x, z, cell, tinted, size, last) {
    const { calm } = this.stage;
    const c = this.cards.add(cell, FRONT, x, 0.4, z, size, size, calm ? 0.9 : last ? 0.5 : 0.38, calm ? calmFlare : flare);
    c.tint = tinted;
    c.turn = rnd(0, TAU);
    return c;
  }

  /**
   * Whatever falls off meets what is down there. x, y, z is a place in the world outside,
   * `k` how big the thing is (1 for a car).
   */
  splash(x, y, z, k) {
    const { kind } = this.stage.look.splash;
    const far = !!this.inward;
    if (kind === 'water') {
      const n = this.few(30 * Math.min(1, k));
      for (let i = 0; i < n; i++) {
        // A low collar of foam, and drops flying out over it.
        const drop = i % 3;
        const a = ((i + rnd(-0.5, 0.5)) / n) * TAU;
        const v = (drop ? rnd(3, 9) : rnd(4, 6)) * k;
        const size = (drop ? rnd(0.1, 0.25) : rnd(0.34, 0.54)) * k;
        const p = this.puff(x + Math.sin(a) * 0.8 * k, y, z + Math.cos(a) * 0.8 * k, size, rnd(0.7, 1.05), i % 4 ? WHITE : this.splashColor);
        p.vx = Math.sin(a) * v;
        p.vz = Math.cos(a) * v;
        p.vy = (drop ? rnd(11, 20) : rnd(7, 10)) * Math.sqrt(k);
        p.fall = 30;
        p.lean = drop ? 0.08 : 0.02;
        p.far = far;
      }
      for (let i = this.few(8); i > 0; i--) {
        const p = this.puff(x, y, z, rnd(0.18, 0.44) * k, rnd(0.8, 1.1), WHITE);
        p.vy = rnd(9, 24) * Math.sqrt(k);
        p.vx = rnd(-2.2, 2.2);
        p.vz = rnd(-2.2, 2.2);
        p.fall = 32;
        p.lean = 0.05;
        p.far = far;
      }
      for (let i = 0; i < 2; i++) {
        const c = this.cards.add(this.cell.ripple, LEVEL, x, y + 0.1, z, 7.5 * k, 7.5 * k, 1 + i * 0.2, spread);
        c.wait = i * 0.16;
        c.turn = rnd(0, TAU);
      }
    } else if (kind === 'dust') {
      for (let i = this.few(12); i > 0; i--) {
        const a = rnd(0, TAU);
        const p = this.puff(x, y, z, rnd(1, 1.9) * k, rnd(0.9, 1.5), i % 3 ? this.splashColor : this.splashDark);
        p.vx = Math.sin(a) * rnd(3, 10) * k;
        p.vz = Math.cos(a) * rnd(3, 10) * k;
        p.vy = rnd(3, 9);
        p.drag = 2.6;
        p.hold = 0.3;
        p.far = far;
      }
    } else {
      for (let i = this.few(20 * k); i > 0; i--) {
        const a = rnd(0, TAU);
        const p = this.bits.add(x, y, z, rnd(0.24, 0.6) * k, rnd(0.7, 1.15), i % 3 ? (i % 3 === 1 ? CRUST : this.splashDark) : this.splashColor);
        p.vx = Math.sin(a) * rnd(2, 8);
        p.vz = Math.cos(a) * rnd(2, 8);
        p.vy = rnd(6, 16);
        p.fall = 30;
        p.tall = 0.7;
        p.far = far;
        this.tumble(p, 12);
      }
      for (let i = this.few(7); i > 0; i--) {
        const a = rnd(0, TAU);
        const p = this.puff(x, y, z, rnd(0.35, 0.7) * k, rnd(0.4, 0.65), this.splashColor);
        p.vx = Math.sin(a) * rnd(4, 9);
        p.vz = Math.cos(a) * rnd(4, 9);
        p.vy = rnd(1, 4);
        p.drag = 3.5;
        p.far = far;
      }
    }
  }

  on_puck(e) {
    this.dustRing(e.x, e.z, 0.8, 9, 6, 0.32);
    this.ring(e.x, e.z, 0.8, 2.4, 0.35, T_WHITE, 0.9, 0.16).wait = 0.32;
  }

  // ---------------------------------------------------------------- the end

  on_over(e) {
    if (!e.winners.length) return;
    this.party.left = 4.2;
    this.party.next = 0;
    this.party.who = e.winners;
    for (const i of e.winners) {
      const p = this.stage.pose[i];
      for (let n = this.few(44); n > 0; n--) {
        // Two poppers, one on each side.
        const side = n % 2 ? 1 : -1;
        const o = this.paper(p.x + side * 1.6, 0.4, p.z + rnd(-0.4, 0.4), rnd(1.4, 2.2));
        o.vx = -side * rnd(-1.5, 5.5);
        o.vz = rnd(-4, 4);
        o.vy = rnd(11, 21);
        o.wait = rnd(0, 0.12);
      }
      for (let n = this.few(6); n > 0; n--) this.starlet(p.x, 1.5, p.z, 5, 14, SPARK, 0.55);
      this.ring(p.x, p.z, 1, 4.5, 0.6, this.cars[i].tint, 0.9, 0.3);
    }
  }

  confetti(dt) {
    const { party } = this;
    if (party.left <= 0) return;
    party.left -= dt;
    party.next -= dt;
    while (party.next <= 0) {
      party.next += 0.03 * (10 / this.few(10));
      const p = this.stage.pose[party.who[(Math.random() * party.who.length) | 0]];
      const a = rnd(0, TAU);
      const d = Math.sqrt(Math.random()) * 5.5;
      const o = this.paper(p.x + Math.sin(a) * d, rnd(8, 11), p.z + Math.cos(a) * d, rnd(2, 3));
      o.vy = -3;
    }
  }

  /** A slip of coloured paper that flutters down. */
  paper(x, y, z, life) {
    const p = this.bits.add(x, y, z, rnd(0.26, 0.4), life, PARTY[(Math.random() * PARTY.length) | 0]);
    p.tall = 0.12;
    p.deep = 0.6;
    p.fall = 11;
    p.drag = 2;
    p.bounce = 0.1;
    p.from = 1;
    p.hold = 0.85;
    p.light = 1;
    this.tumble(p, 9);
    return p;
  }

  // ---------------------------------------------------------------- small pieces of the above

  tumble(p, fast) {
    const a = rnd(0, TAU);
    const y = rnd(-0.7, 0.7);
    const r = Math.sqrt(1 - y * y);
    p.ux = Math.cos(a) * r;
    p.uy = y;
    p.uz = Math.sin(a) * r;
    p.turn = rnd(0, TAU);
    p.spin = rnd(0.5, 1) * fast * (Math.random() < 0.5 ? -1 : 1);
  }

  /** A painted star that is there and gone. */
  flash(cell, x, y, z, size, life) {
    this.cards.add(cell, FRONT, x, y, z, size, size, life, burst).turn = rnd(0, TAU);
  }

  starlet(x, y, z, out, up, col = SPARK, size = 0.38) {
    const a = rnd(0, TAU);
    const p = this.stars.add(x, y, z, size * rnd(0.8, 1.2), rnd(0.55, 0.85), col);
    p.vx = Math.sin(a) * out * rnd(0.5, 1.2);
    p.vz = Math.cos(a) * out * rnd(0.5, 1.2);
    p.vy = up * rnd(0.7, 1.15);
    p.fall = 22;
    p.hold = 0.55;
    this.tumble(p, 9);
    return p;
  }

  ring(x, z, from, to, life, tinted, alpha, line) {
    const m = this.marks.add(x, z, from, from, life, tinted, alpha);
    m.round = from;
    m.grow = to / from;
    m.line = line;
    m.soft = 0.07;
    return m;
  }

  /** A splat on the floor, `d` away from (x, z) and as late as it takes to get there. */
  puddle(x, z, d, w, tinted, alpha) {
    const a = rnd(0, TAU);
    const m = this.marks.add(x + Math.sin(a) * d, z + Math.cos(a) * d, w, w, rnd(2, 3.2), tinted, alpha);
    m.round = w;
    m.rough = w * 0.2;
    m.soft = 0.06;
    m.hold = 0.5;
    m.wait = d ? 0.3 + d * 0.05 : 0;
    this.stick(m);
  }

  /** Fixes a mark to the floor, which may be turning. */
  stick(m) {
    const { x, z } = m;
    const c = Math.cos(this.stage.theta);
    const s = Math.sin(this.stage.theta);
    m.x = x * c + z * s;
    m.z = z * c - x * s;
    m.turn = rnd(0, TAU);
    m.rides = true;
  }

  dustRing(x, z, r, n, v, wait = 0) {
    n = this.few(n);
    const off = rnd(0, TAU);
    for (let i = 0; i < n; i++) {
      const a = off + ((i + rnd(-0.45, 0.45)) / n) * TAU;
      const w = v * rnd(0.55, 1.25);
      const p = this.puff(x + Math.sin(a) * r, 0.25, z + Math.cos(a) * r, rnd(0.2, 0.5), rnd(0.3, 0.55), this.dust);
      p.wait = wait;
      p.vx = Math.sin(a) * w;
      p.vz = Math.cos(a) * w;
      p.vy = rnd(0.3, 1.8);
      p.drag = 4.5;
      p.light = 1;
    }
  }

  /** A ball of dust, foam or smoke. Small ones make do with fewer corners. */
  puff(x, y, z, size, life, col) {
    return (size < 0.27 ? this.dots : this.puffs).add(x, y, z, size, life, col);
  }

  poof(x, y, z, n, col) {
    for (let i = this.few(n); i > 0; i--) {
      const a = rnd(0, TAU);
      const p = this.puff(x, y, z, rnd(0.3, 0.45), rnd(0.35, 0.55), col);
      p.vx = Math.sin(a) * rnd(1.5, 3.5);
      p.vz = Math.cos(a) * rnd(1.5, 3.5);
      p.vy = rnd(0, 3);
      p.drag = 4;
      p.light = 1;
    }
  }

  /** Smoke and sparks from a burning fuse. `left` runs from 1 to 0 as time runs out. */
  fuse(x, y, z, left) {
    const p = this.puff(x + rnd(-0.08, 0.08), y, z + rnd(-0.08, 0.08), rnd(0.18, 0.3) + (1 - left) * 0.14, rnd(0.5, 0.8), SOOT);
    p.vy = rnd(1.8, 3);
    p.vx = rnd(-0.5, 0.5);
    p.vz = rnd(-0.5, 0.5);
    p.b = ASH;
    p.light = 1;
    p.rise = 0.4;
    const a = rnd(0, TAU);
    const s = this.bits.add(x, y, z, 0.13, rnd(0.18, 0.3), SPARK);
    s.vx = Math.sin(a) * rnd(1.5, 4);
    s.vz = Math.cos(a) * rnd(1.5, 4);
    s.vy = rnd(2, 5);
    s.fall = 16;
    s.lean = 0.2;
    s.b = EMBER;
    s.from = 1;
  }

  // ---------------------------------------------------------------- every frame

  update(world, alpha, dt) {
    this.world = world;
    const { stage, air } = this;
    const { env, theta, root } = stage;
    const gusty = world.A.gusts !== null;
    air.windX = gusty ? env.ax * 1.6 : 0;
    air.windZ = gusty ? env.az * 1.6 : 0;
    if (this.inward) {
      // The deck only turns, so its inverse is the transpose.
      root.updateMatrix();
      const m = root.matrix.elements;
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) this.inward[r * 3 + c] = m[r * 4 + c];
    }
    this.wait -= dt;

    for (const st of this.cars) this.drive(world.cars[st.i], st, stage.pose[st.i], env, theta, dt);
    this.deepEnd(world);
    this.confetti(dt);
    this.smoke -= dt;
    if (this.smoke <= 0) {
      this.smoke = 0.09;
      for (const s of stage.items.snacks) {
        if (s.id < 0 || s.type !== P.BOMB || s.show < 0.5 || s.age < 0.4) continue;
        tip.copy(FUSE).applyMatrix4(s.m.matrix);
        this.fuse(tip.x, tip.y, tip.z, 0.7);
      }
    }

    for (const s of this.solids) s.update(dt, air);
    this.marks.update(dt, theta);
    this.cards.update(dt);
    this.discs();
    this.shadows(world);
    for (const st of this.cars) if (st.dizzy > 0) this.birds(world.cars[st.i], st, stage.pose[st.i]);
    for (const s of this.solids) s.send();
    this.marks.send();
    this.cards.send();
  }

  drive(c, st, p, env, theta, dt) {
    const down = c.alive && c.y === 0 && c.edge < 8;
    if (c.boost > 0 && down) {
      st.puff -= dt;
      while (st.puff <= 0) {
        this.trail(c, st, p, -st.puff);
        st.puff += PUFF_S * (10 / this.few(10));
      }
    }
    if (down) this.skids(c, st, p, env, theta);
    else st.skid = false;
    if (c.stun > 13) st.dizzy = Math.max(st.dizzy, c.stun / HZ + 0.4);
    st.dizzy = down ? Math.max(0, st.dizzy - dt) : 0;
    if (c.bomb > 0 && c.alive) {
      st.smoke -= dt;
      if (st.smoke <= 0) {
        // The potato on the driver's head faces the viewer and leans back a little.
        const { front } = this.stage.items;
        const left = c.bomb / (T.bombS * HZ);
        const w = 0.26 * c.size;
        st.smoke = 0.05 + left * 0.07;
        this.fuse(p.x + (Math.cos(front) - Math.sin(front)) * w, p.y + 3.25 * c.size, p.z - (Math.sin(front) + Math.cos(front)) * w, left);
      }
    }
  }

  /** Notices what has just dropped as deep as the world goes. */
  deepEnd(world) {
    const { stage } = this;
    const { deep } = stage.look;
    for (const st of this.cars) {
      const c = world.cars[st.i];
      st.fell = c.alive ? UP : this.sink(st.fell, stage.pose[st.i], c, 1.15);
    }
    for (let i = 0; i < world.bodies.length; i++) {
      const b = world.bodies[i];
      this.bodyFell[i] = b.y >= 0 && !b.gone ? UP : this.sink(this.bodyFell[i], stage.bodyPose[i], b, b.r ? 1 : 1.5);
    }
    const { posts } = stage.items;
    for (let i = 0; i < posts.length; i++) {
      const o = posts[i];
      if (this.propDone[i] || o.y > deep) continue;
      this.propDone[i] = 1;
      if (o.m.visible) this.splash(o.x, deep, o.z, 1.2);
    }
    const f = stage.deck.state;
    const c = Math.cos(stage.theta);
    const s = Math.sin(stage.theta);
    for (const t of world.A.tiles) {
      const y = f[t.i * 4];
      if (y > -1) this.tileDone[t.i] = 0;
      else if (!this.tileDone[t.i]) {
        at.x = t.x * c - t.z * s;
        at.y = y;
        at.z = t.x * s + t.z * c;
        if (!this.under(at, deep)) continue;
        this.tileDone[t.i] = 1;
        // Rounds joined half way have tiles long gone, which make no more splashes.
        if (y > deep - 8) this.splash(spot.x, deep, spot.z, 0.9);
      }
    }
  }

  /** Follows something down from place `p`, `v` being how it moves and `k` how big it is. */
  sink(fell, p, v, k) {
    const { deep } = this.stage.look;
    if (fell === UP && p.y < -2) return this.lands(p, v) ? SUNK : FALLING;
    if (fell !== FALLING || !this.under(p, deep)) return fell;
    this.splash(spot.x, deep, spot.z, k);
    return SUNK;
  }

  /** Is it about to come down on a part of the arena, such as the bow of the ship? The arena shows that itself. */
  lands(p, v) {
    const { root, items, look } = this.stage;
    if (!items.below.length) return false;
    ray.ray.origin.copy(p).applyMatrix4(root.matrix);
    ray.ray.direction.set(v.vx, v.vy, v.vz).transformDirection(root.matrix);
    ray.far = (p.y - look.deep) * 0.6; // what lies at the very bottom, such as cargo in the hold, does not count
    return ray.intersectObjects(items.below).length > 0;
  }

  /** Is this place on the deck deeper than `deep` in the world outside? Leaves it in `spot`. */
  under(p, deep) {
    if (!this.inward) {
      spot.x = p.x;
      spot.z = p.z;
      return p.y < deep;
    }
    const m = this.stage.root.matrix.elements;
    spot.x = m[0] * p.x + m[4] * p.y + m[8] * p.z;
    spot.z = m[2] * p.x + m[6] * p.y + m[10] * p.z;
    return m[1] * p.x + m[5] * p.y + m[9] * p.z < deep;
  }

  /** The coloured plate a snack floats over. */
  discs() {
    const { time } = this.stage;
    for (const s of this.stage.items.snacks) {
      if (s.id < 0 || s.by >= 0 || s.falls) continue;
      const t = T_POWER[s.type];
      const k = clamp(s.age * 4, 0, 1) * (s.seen ? 1 : s.show);
      const beat = s.type === P.BOMB ? 0.5 + 0.5 * Math.sin(time * 7) : 0.5 + 0.5 * Math.sin(time * 3 + s.id);
      const r = 1.12 * k;
      this.marks.put(s.x, s.z, 0, r, r, r, 0.16, t, 0.3 + 0.2 * s.show); // stays while the snack blinks
      const edge = s.type === P.BOMB ? T_ALARM : t;
      this.marks.put(s.x, s.z, 0, r + 0.1 + beat * 0.14, r + 0.1 + beat * 0.14, r + 0.1 + beat * 0.14, 0.05, edge, 0.9 - beat * 0.35, 0.05);
    }
  }

  shadows(world) {
    const { pose, items } = this.stage;
    for (const st of this.cars) {
      const c = world.cars[st.i];
      const p = pose[st.i];
      if (!c.alive || p.y < -0.25) continue;
      this.blob(p.x, p.z, p.y, 1.1 * c.size, 1.3 * c.size, 0.56);
      if (p.y > 0.02) {
        // Coming back: a ring in its colour closes in on where it will land.
        const k = clamp(p.y / 9, 0, 1);
        const r = 1.15 + k * 1.9;
        this.marks.put(p.x, p.z, 0, r, r, r, 0.08, st.tint, 0.95 - k * 0.6, 0.09);
      }
    }
    for (const s of items.snacks) if (s.id >= 0 && s.by < 0 && !s.falls) this.blob(s.x, s.z, s.y - 0.6, 0.5 * s.show, 1, 0.34);
    for (const o of items.posts) if (o.m.visible && o.y > -0.3) this.blob(o.x, o.z, Math.max(0, o.y), o.s.r * 1.08, 1.7, 0.56);
    for (const { b, m } of items.bodies) {
      const { x, y, z } = m.position;
      if (b.gone || y < -0.25) continue;
      if (b.r) this.blob(x, z, y, b.r * 1.08, 1, 0.56);
      else {
        const dx = this.sunX * 0.9; // half of how far a container's shadow reaches
        const dz = this.sunZ * 0.9;
        this.marks.put(x + dx, z + dz, 0, b.hx + 0.12 + Math.abs(dx), b.hz + 0.12 + Math.abs(dz), 0.4, 0.26, this.shadow, 0.56);
      }
    }
  }

  /**
   * The shadow of something round and `tall` that is `y` above the floor: the higher up, the wider,
   * softer and paler.
   */
  blob(x, z, y, r, tall, dark) {
    const k = clamp(y / 9, 0, 1);
    r *= 1 + k * 0.7;
    this.marks.put(x + this.sunX * tall * 0.4, z + this.sunZ * tall * 0.4, 0, r, r, r, 0.28 + k * 1.3, this.shadow, dark * (1 - k) ** 1.6 + 0.08);
  }

  /** Three little stars going round the head of a car that has been hit hard. */
  birds(c, st, p) {
    const k = Math.min(1, st.dizzy * 5);
    const t = this.stage.time * 7.5;
    for (let i = 0; i < 3; i++) {
      const a = t + (i / 3) * TAU;
      const r = 0.95 * c.size;
      this.stars.put(p.x + Math.sin(a) * r, p.y + 2.3 * c.size + Math.sin(a * 2) * 0.1, p.z + Math.cos(a) * r, 0.34 * k * c.size, -a * 1.4, SPARK);
    }
  }

  dispose() {} // everything hangs under the stage's root and is freed with it
}

const spot = { x: 0, y: 0, z: 0 };
const at = { x: 0, y: 0, z: 0 };
const tip = new THREE.Vector3();
const ray = new THREE.Raycaster();

/** A floor's shadow colour: its own darkest shade, nearly down to ink. */
function shade(n) {
  const [r, g, b] = tint(n);
  return [0.08 + r * 0.16, 0.06 + g * 0.16, 0.12 + b * 0.18];
}

// ---------------------------------------------------------------- how cards move

const back = (k) => 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2; // shoots past 1 and settles

function word(c, k) {
  const pop = k < 0.22 ? back(k / 0.22) : 1;
  const out = clamp((k - BOW) / (1 - BOW), 0, 1);
  c.sx = c.sy = pop * (1.06 - out * out * 0.9);
  c.turn = c.tilt * (1 + 0.8 * Math.exp(-k * 9) * Math.cos(k * 40));
  c.fade = 1 - out ** 3;
}

function calmWord(c, k) {
  c.fade = Math.min(1, k * 8, (1 - k) * 4);
}

function burst(c, k) {
  c.sx = c.sy = k < 0.4 ? 0.55 + 0.45 * (1 - (1 - k / 0.4) ** 2) : 1 - ((k - 0.4) / 0.6) ** 2 * 0.9;
}

function spread(c, k) {
  c.sx = c.sy = 0.2 + 0.8 * (1 - (1 - k) ** 2.4);
  c.fade = Math.min(1, (1 - k) * 1.8);
}

function flare(c, k) {
  c.sx = c.sy = k < 0.3 ? back(k / 0.3) : 1 - clamp((k - 0.5) / 0.5, 0, 1) ** 2;
}

function calmFlare(c, k) {
  c.fade = Math.min(1, k * 3, (1 - k) * 2);
}

// ---------------------------------------------------------------- shapes and colours

/** A chubby five-pointed star lying flat, thick in the middle. */
function starShape() {
  const pos = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU;
    const b = ((i + 1) / 10) * TAU;
    const r = i % 2 ? 0.52 : 1;
    const q = i % 2 ? 1 : 0.52;
    const p1 = [Math.sin(a) * r, 0, Math.cos(a) * r];
    const p2 = [Math.sin(b) * q, 0, Math.cos(b) * q];
    pos.push(0, 0.42, 0, ...p1, ...p2, 0, -0.42, 0, ...p2, ...p1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return paint(g, 0xffffff);
}

/** What colour the painted floor has in the middle of each tile. */
function floorColors(deck) {
  const { uv, aTile, normal } = deck.mesh.geometry.attributes;
  const sum = deck.A.tiles.map(() => [0, 0, 0]);
  for (let i = 0; i < uv.count; i++) {
    if (normal.getY(i) < 0.99) continue;
    const s = sum[aTile.getZ(i)];
    s[0] += uv.getX(i);
    s[1] += uv.getY(i);
    s[2]++;
  }
  const n = 64;
  const small = document.createElement('canvas');
  small.width = small.height = n;
  const ctx = small.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(deck.mesh.material.map.image, 0, 0, n, n);
  const { data } = ctx.getImageData(0, 0, n, n);
  return sum.map(([u, v, count]) => {
    const o = (Math.floor((1 - v / count) * n) * n + Math.floor((u / count) * n)) * 4;
    return new THREE.Color().setRGB(data[o] / 255, data[o + 1] / 255, data[o + 2] / 255, THREE.SRGBColorSpace);
  });
}
