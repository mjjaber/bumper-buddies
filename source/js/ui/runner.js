// Runs rounds on the screen: sixty ticks a second however fast the screen is, every event handed
// on to whoever wants it, and never an exception that stops the whole game.

import { DT } from '../sim/config.js';

const MOST = 5; // ticks in one frame; a device slower than that plays in slow motion
const SLOW = 0.24; // speed of the world while the last knock-off is shown
const EASE = 0.7; // seconds it takes to get back to full speed after a pause

export class Runner {
  /**
   * stage, sound    get every event and every frame
   * drive           what the people here are doing, see js/round.js
   * onEvent(e)      after the stage and the sound had it; not called for a quiet round
   * onFrame(dt)     after the picture is drawn
   * onLook(now)     before every picture, also while the game is paused
   */
  constructor({ stage, sound, drive, onEvent, onFrame, onLook }) {
    Object.assign(this, { stage, sound, drive, onEvent, onFrame, onLook });
    this.round = null;
    this.quiet = false; // the round behind the menus: no sounds, nobody driving
    this.held = false; // paused
    this.done = false; // stop the clock, keep drawing
    this.cool = true; // no more than sixty pictures a second
    this.fps = 0;
    this.gap = 1000 / 60; // ms between two refreshes of this screen, typically
    this.seen = 0; // when the last refresh was
    this.last = 0; // when the last picture was
    this.next = 0; // when the next one is due
    this.even = 1 / 60; // seconds between pictures, smoothed
    this.shown = 0; // pictures since `since`
    this.since = 0;
    this.told = new Set();
    this.frame = this.frame.bind(this);
    this.ticks = this.ticks.bind(this);
    this.picture = this.picture.bind(this);
    this.rest = this.rest.bind(this);
    this.reset();
  }

  reset() {
    this.acc = 0;
    this.dt = 0;
    this.freeze = 0; // seconds the world stands still after a very hard hit
    this.slow = 0; // seconds of slow motion left
    this.ramp = 1; // 0..1, speed coming back after a pause
    this.timers = [];
    this.held = this.done = false;
  }

  /** Puts a round on the stage. */
  show(round, quiet = false) {
    this.reset();
    this.round = round;
    this.quiet = quiet;
    this.stage.load(round.world, { me: round.seats });
  }

  start() {
    requestAnimationFrame(this.frame);
    this.stage.canvas.addEventListener('webglcontextrestored', () => (this.redraw = true));
  }

  hold(on) {
    if (this.held && !on) this.ramp = 0.15;
    this.held = on;
    this.redraw = true;
  }

  /** Runs fn in `s` seconds, unless another round is shown before that. Pauses with the game. */
  after(s, fn) {
    this.timers.push({ s, fn });
  }

  frame(now) {
    requestAnimationFrame(this.frame);
    const gap = now - this.seen;
    this.seen = now;
    if (gap > 2 && gap < 40) this.gap += (gap - this.gap) * 0.05;
    if (this.cool && !this.due(now)) return;
    this.dt = Math.min(0.1, Math.max(0, now - this.last) / 1000);
    this.even += (this.dt - this.even) * 0.25;
    this.last = now;
    this.count(now);
    if (!this.round) return;
    this.onLook(now);
    if (this.held) {
      // Nothing moves, so there is nothing to draw unless the window changed.
      if (this.redraw) this.attempt('The picture', this.picture);
      this.redraw = false;
      return;
    }
    this.attempt('The round', this.ticks);
    this.attempt('The picture', this.picture);
    this.attempt('The display', this.rest);
  }

  /**
   * Is it time for a picture? Screens a little faster than sixty get every refresh. On faster ones
   * it is the refresh nearest to each sixtieth of a second: every second one at 120 hertz.
   */
  due(now) {
    if (this.gap > 12.5) return true;
    const ideal = this.gap * Math.max(1, Math.floor(1000 / 60 / this.gap + 0.1)); // a whole number of refreshes
    if (now < this.next - this.gap * 0.45) return false;
    this.next += ideal;
    if (this.next < now || this.next > now + 2 * ideal) this.next = now + ideal;
    return true;
  }

  count(now) {
    this.shown++;
    if (now - this.since < 500) return;
    this.fps = Math.round((this.shown * 1000) / (now - this.since));
    this.shown = 0;
    this.since = now;
  }

  /** Whatever goes wrong is reported once and the game goes on. */
  attempt(what, run) {
    try {
      run();
    } catch (err) {
      if (this.told.has(what)) return;
      this.told.add(what);
      console.error(`${what} stumbled`, err);
    }
  }

  ticks() {
    const { dt } = this;
    for (const t of this.timers) t.s -= dt;
    while (this.timers.some((t) => t.s <= 0)) {
      const i = this.timers.findIndex((t) => t.s <= 0);
      this.timers.splice(i, 1)[0].fn();
    }
    let speed = this.round.rate;
    if (this.ramp < 1) speed *= this.ramp = Math.min(1, this.ramp + dt / EASE);
    if (this.slow > 0) {
      this.slow -= dt;
      speed *= SLOW;
    }
    if (this.freeze > 0) {
      this.freeze -= dt;
      speed = 0;
    }
    this.speed = speed;
    if (this.done) return;
    this.acc += dt * speed;
    let n = 0;
    while (this.acc >= DT && n++ < MOST) {
      this.acc -= DT;
      this.tick();
      if (this.freeze > 0) break;
    }
    if (this.acc >= DT) this.acc %= DT;
  }

  tick() {
    const { round } = this;
    for (const e of round.tick(this.drive)) {
      this.stage.event(e);
      if (this.quiet) continue;
      this.sound.event(e);
      this.onEvent(e);
    }
  }

  picture() {
    // In slow motion the sparks and the smoke slow down with the cars. The stage gets the smoothed
    // time because at 90 hertz sixty pictures cannot be spaced alike, and it would think some are late.
    const pace = this.freeze > 0 ? 0 : this.slow > 0 ? SLOW : 1;
    this.stage.draw(this.round.world, this.done ? 1 : this.acc / DT, this.even * pace);
  }

  rest() {
    if (!this.quiet) this.sound.frame(this.round.world, this.dt);
    this.onFrame(this.dt);
  }
}
