// Everything a player can push: thumbs on glass, keys, the mouse, gamepads.
//
// Touch: one side of the screen is the stick (it appears under your thumb), the other side is the
// boost. Hold to charge, let go to launch. With two players on one phone the phone lies flat
// between them and each gets their own end of the screen.
// Mouse: the car drives toward the pointer, and any button is the boost.

export const STICK_R = 54; // CSS pixels from rest to full steer
const SPLIT = 0.55; // share of the screen's width that belongs to the stick
const NEAR = 34; // CSS pixels around the car in which the mouse does not steer
const KEYS = [
  { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD', boost: ['Space', 'ShiftLeft'] },
  { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', boost: ['Enter', 'ShiftRight', 'Slash', 'Numpad0'] },
];
const USED = new Set(KEYS.flatMap((k) => Object.values(k).flat()));

export class Input {
  /** `pad` is the full-screen element that catches touches. */
  constructor(pad, cover) {
    this.pad = pad;
    this.players = 1;
    this.table = false; // two players at either end of one phone
    this.lefty = false;
    this.on = false;
    this.keys = new Set();
    this.owners = new Map(); // which player each gamepad belongs to
    this.seats = [seat(), seat(), seat(), seat()];
    this.touches = new Map();
    this.mouse = { x: 0, y: 0 };
    this.lastKind = matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys'; // 'touch' 'keys' 'mouse' 'pad'
    this.onKind = null;
    this.onMenu = null; // Escape, P or Start was pressed
    this.where = null; // where(n, out) puts player n's car in out.x, out.y, in CSS pixels
    this.start0 = false; // Start was down the last time we looked

    const opts = { passive: false };
    pad.addEventListener('pointerdown', (e) => this.down(e), opts);
    pad.addEventListener('pointermove', (e) => this.move(e), opts);
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) pad.addEventListener(n, (e) => this.up(e), opts);
    // A thumb that comes down before the curtain opens counts from the moment the round is there.
    this.early = new Map();
    cover?.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') return;
      if (this.on) this.down(e);
      else this.early.set(e.pointerId, e);
    }, opts);
    for (const n of ['pointerup', 'pointercancel']) addEventListener(n, (e) => this.early.delete(e.pointerId), true);
    pad.addEventListener('touchstart', (e) => e.preventDefault(), opts); // no magnifier, no page drag
    pad.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('keydown', (e) => this.key(e));
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.clear());
    document.addEventListener('visibilitychange', () => document.hidden && this.clear());
  }

  /** Get ready for a round with `players` people on this device. */
  start({ players = 1, table = false, lefty = false } = {}) {
    if (players !== this.players) this.owners.clear();
    this.players = players;
    this.table = table;
    this.lefty = lefty;
    this.on = true;
    this.clear();
    for (const e of this.early.values()) this.down(e);
    this.early.clear();
  }

  stop() {
    this.on = false;
    this.clear();
  }

  clear() {
    this.keys.clear();
    this.touches.clear();
    for (const s of this.seats) {
      s.stick = null;
      s.held = s.x = s.y = 0;
      s.seen = s.presses;
    }
  }

  /** Runs fn once nobody has been holding anything for a moment. Returns a function that calls it off. */
  whenCalm(fn) {
    let quiet = 0;
    const timer = setInterval(() => {
      const busy = this.keys.size || this.touches.size || pads().some((p) => p.buttons.some((b) => b.pressed));
      quiet = busy ? 0 : quiet + 1;
      if (quiet < 5) return;
      clearInterval(timer);
      fn();
    }, 120);
    return () => clearInterval(timer);
  }

  kind(k) {
    if (k === this.lastKind) return;
    this.lastKind = k;
    this.onKind?.(k);
  }

  key(e) {
    // Shortcuts belong to the browser, and their key never comes up again on some systems.
    const typing = e.target.closest?.('input[type=text]');
    if (e.ctrlKey || e.metaKey || e.altKey || (typing && e.code !== 'Escape')) return;
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (!e.repeat && this.onMenu?.(e.code === 'Escape')) e.preventDefault();
      return;
    }
    // Someone who tabbed to a button wants to press it, not to boost.
    if (e.target.closest?.('button, a, label') && (e.code === 'Space' || e.code === 'Enter')) return;
    this.keys.add(e.code);
    if (!USED.has(e.code)) return;
    this.kind('keys');
    if (this.on) e.preventDefault();
  }

  down(e) {
    if (!this.on) return;
    e.preventDefault();
    const mouse = e.pointerType === 'mouse';
    this.kind(mouse ? 'mouse' : 'touch');
    try {
      this.pad.setPointerCapture(e.pointerId);
    } catch {}
    if (mouse) {
      this.move(e);
      this.press(this.seats[0], e.pointerId);
      return;
    }
    // Which player, and how far along their own left-to-right?
    const far = this.table && e.clientY < this.pad.clientHeight / 2;
    let along = e.clientX / this.pad.clientWidth;
    if (far) along = 1 - along;
    else if (this.lefty) along = 1 - along;
    const s = this.seats[far ? 1 : 0];
    if (along < SPLIT && !s.stick) {
      s.stick = { ox: e.clientX, oy: e.clientY, x: e.clientX, y: e.clientY };
      this.touches.set(e.pointerId, { s, stick: true });
    } else this.press(s, e.pointerId);
  }

  press(s, id) {
    s.held++;
    s.presses++;
    this.touches.set(id, { s, stick: false });
  }

  move(e) {
    if (e.pointerType === 'mouse') {
      this.mouse.x = e.clientX;
      this.mouse.y = e.clientY;
      return;
    }
    const t = this.touches.get(e.pointerId);
    if (!t || !t.stick || !t.s.stick) return;
    e.preventDefault();
    const k = t.s.stick;
    k.x = e.clientX;
    k.y = e.clientY;
    let dx = k.x - k.ox;
    let dy = k.y - k.oy;
    const d = Math.hypot(dx, dy);
    if (d > STICK_R * 1.2) {
      // The stick trails the thumb, so turning back is always quick.
      const pull = 1 - (STICK_R * 1.2) / d;
      k.ox += dx * pull;
      k.oy += dy * pull;
      dx = k.x - k.ox;
      dy = k.y - k.oy;
    }
    t.s.x = dx / STICK_R;
    t.s.y = dy / STICK_R;
  }

  up(e) {
    const t = this.touches.get(e.pointerId);
    if (!t) return;
    this.touches.delete(e.pointerId);
    if (t.stick) {
      t.s.stick = null;
      t.s.x = t.s.y = 0;
    } else t.s.held = Math.max(0, t.s.held - 1);
  }

  /**
   * What player `n` on this device is doing: out.x, out.y point across the screen (right and
   * down), out.held is the boost.
   */
  read(n, out) {
    const s = this.seats[n];
    let { x, y } = s;
    let held = s.held > 0;
    if (s.presses !== s.seen) {
      // A tap shorter than one tick still counts.
      held = true;
      s.seen = s.presses;
    }
    if (n === 0 && this.lastKind === 'mouse' && this.where?.(n, at)) {
      x = this.mouse.x - at.x;
      y = this.mouse.y - at.y;
      const d = Math.hypot(x, y) || 1;
      const push = Math.max(0, Math.min(1, (d - NEAR) / STICK_R));
      x *= push / d;
      y *= push / d;
    }
    const { keys } = this;
    KEYS.forEach((k, i) => {
      if (this.players > 1 && i !== n) return; // alone you may use either set
      const kx = keys.has(k.right) - keys.has(k.left);
      const ky = keys.has(k.down) - keys.has(k.up);
      if (kx || ky) {
        x = kx;
        y = ky;
      }
      if (k.boost.some((b) => keys.has(b))) held = true;
    });
    pads().forEach((p, i) => {
      if (!this.owners.has(p.index)) this.owners.set(p.index, padOwner(i, this.players));
      if (this.players > 1 && this.owners.get(p.index) !== n) return;
      const gx = p.axes[0] + down(p, 15) - down(p, 14);
      const gy = p.axes[1] + down(p, 13) - down(p, 12);
      if (Math.hypot(gx, gy) > 0.22) {
        x = gx;
        y = gy;
        this.kind('pad');
      }
      if (down(p, 0) || down(p, 2) || down(p, 5) || down(p, 7)) held = true;
    });
    const m = Math.hypot(x, y);
    if (m > 1) {
      x /= m;
      y /= m;
    }
    out.x = x;
    out.y = y;
    out.held = held;
    return out;
  }

  /** Once a frame: Start on a gamepad is the pause button. */
  frame() {
    const start = pads().some((p) => down(p, 9));
    if (pads().some((p) => p.buttons.some((b) => b.pressed))) this.kind('pad');
    if (start && !this.start0) this.onMenu?.(false);
    this.start0 = start;
  }
}

/** The gamepads that are switched on. */
export function pads() {
  let list = NONE;
  try {
    list = navigator.getGamepads?.() || NONE;
  } catch {} // some pages may not ask
  let any = false;
  for (const p of list) if (p?.connected && p.axes.length > 1) any = true;
  return any ? [...list].filter((p) => p?.connected && p.axes.length > 1) : NONE;
}
const NONE = [];
const down = (p, b) => (p.buttons[b]?.pressed ? 1 : 0);

/** Which player the i-th gamepad belongs to: first those without keys of their own, then the others. */
export const padOwner = (i, players) => (players > 2 ? (i + 2) % players : i % players);

const at = { x: 0, y: 0 };
const seat = () => ({ stick: null, x: 0, y: 0, held: 0, presses: 0, seen: 0 });
