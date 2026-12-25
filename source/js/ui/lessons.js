// Three tiny lessons in the very first round, each in the moment and gone as soon as it is done:
// steer, hold to charge, let go to ram.

import { el, flag, say } from './dom.js';
import { save } from '../store.js';
import { GO, HZ } from '../sim/config.js';

const WORDS = {
  touch: ['Slide your thumb to steer', 'Hold to charge', 'Let go to ram'],
  keys: ['Steer with WASD or the arrows', 'Hold Space to charge', 'Let go to ram'],
  mouse: ['Point where you want to go', 'Hold the button to charge', 'Let go to ram'],
  pad: ['Steer with the left stick', 'Hold A to charge', 'Let go to ram'],
};
const STEERED = 0.6; // seconds of steering that count as having got it
const CHARGED = 0.45;

export class Lessons {
  constructor(hud) {
    this.hud = hud;
    [this.car] = hud.round.seats;
    this.steered = 0;
    this.done = [false, false, false];
    this.at = -1;
    this.el = el('p.lesson', { role: 'status' });
    hud.root.append(this.el);
  }

  words() {
    say(this.el, (WORDS[this.hud.input.lastKind] || WORDS.keys)[Math.max(0, this.at)]);
  }

  event(e) {
    if (e.k === 'boost' && e.i === this.car) this.done[1] = this.done[2] = true;
  }

  frame(dt) {
    const { world } = this.hud;
    const c = world.cars[this.car];
    if (Math.hypot(c.ix, c.iz) > 0.4) this.steered += dt;
    if (this.steered > STEERED) this.done[0] = true;
    if (c.hold && c.charge > CHARGED) this.done[1] = true;
    let at = this.done.indexOf(false);
    // Letting go early asks for the charge again.
    if (at === 2 && !c.hold) at = 1;
    // There is nothing to charge before the cars are nearly let go.
    if (at === 1 && world.tick < GO - HZ) at = -2;
    if (!c.alive || world.phase === 2) at = -2;
    if (at === this.at) return;
    this.at = at;
    if (this.done.every(Boolean)) {
      save({ taught: true });
      this.el.remove();
      this.hud.lessons = null;
      return;
    }
    this.el.dataset.step = at;
    flag(this.el, 'on', at >= 0);
    if (at >= 0) this.words();
  }
}
