// What the controls look like. On a phone: a stick that jumps under the thumb and a boost button
// whose rim fills with the charge. Both only show what Input already knows; the whole side of
// the screen works, not just the drawing. With keys: the keys, lighting up as they are pressed.

import { el, flag, gauge } from './dom.js';
import { icon } from './icons.js';
import { STICK_R } from './input.js';
import { saved } from '../store.js';
import { GO, HZ } from '../sim/config.js';

/** Shows how charged car `c` is on a gauge, in the same way everywhere. */
function charge(node, c) {
  node.level(c.hold ? c.charge : 0);
  flag(node, 'full', c.hold && c.charge >= 1);
  flag(node, 'wait', !c.hold && (c.stun > 0 || c.cool > 0 || !c.alive));
}

export class Thumbs {
  /** `seat` is the player on this device, `car` the car they drive. `far`: at the other end of the phone. */
  constructor(input, seat, car, { far = false, lefty = false } = {}) {
    this.seat = input.seats[seat];
    this.car = car;
    this.knob = el('i');
    this.stick = el('div.stick', null, this.knob);
    this.boost = gauge('div.boost', null, el('span', null, icon('ram')));
    this.el = el('div.thumbs', { 'aria-hidden': 'true' }, this.stick, this.boost);
    flag(this.el, 'far', far);
    flag(this.el, 'lefty', lefty && !far);
    this.rest = { x: 0, y: 0 };
    this.held = false;
  }

  /** Notes where the stick rests. Call after the page was laid out, never in the frame loop. */
  measure() {
    this.stick.style.transform = '';
    const r = this.stick.getBoundingClientRect();
    this.rest.x = r.left + r.width / 2;
    this.rest.y = r.top + r.height / 2;
    this.held = false;
  }

  frame(world) {
    const { stick } = this.seat;
    if (stick) {
      let dx = stick.x - stick.ox;
      let dy = stick.y - stick.oy;
      const d = Math.hypot(dx, dy);
      if (d > STICK_R) {
        dx *= STICK_R / d;
        dy *= STICK_R / d;
      }
      this.stick.style.transform = `translate(${stick.ox - this.rest.x}px, ${stick.oy - this.rest.y}px)`;
      this.knob.style.transform = `translate(${dx}px, ${dy}px)`;
    } else if (this.held) this.stick.style.transform = this.knob.style.transform = '';
    this.held = !!stick;
    flag(this.stick, 'held', this.held);
    flag(this.boost, 'held', this.seat.held > 0);
    const c = world.cars[this.car];
    charge(this.boost, c);
    flag(this.el, 'gone', !c.lives);
  }
}

const CAPS = [
  { up: 'KeyW', left: 'KeyA', down: 'KeyS', right: 'KeyD' },
  { up: 'ArrowUp', left: 'ArrowLeft', down: 'ArrowDown', right: 'ArrowRight' },
];

const REMIND = 5; // seconds after the start in which somebody who knows the keys still sees them

export class Keys {
  constructor(input, car) {
    this.input = input;
    this.car = car;
    const cap = (id, turn) => el(`kbd.${id}`, { style: { '--turn': `${turn}deg` } }, icon('arrow'));
    this.caps = { up: cap('up', -90), left: cap('left', 180), down: cap('down', 90), right: cap('right', 0) };
    const fill = el('i');
    this.space = el('kbd.space', null, fill, el('span', { textContent: 'Space' }));
    let shown = 0;
    this.space.level = (v) => {
      const k = Math.round(v * 50) / 50;
      if (k !== shown) fill.style.transform = `scaleX(${(shown = k)})`;
    };
    this.el = el('div.keys', { 'aria-hidden': 'true' }, el('div.cross', null, Object.values(this.caps)), this.space);
  }

  frame(world) {
    const { keys } = this.input;
    for (const id in this.caps) flag(this.caps[id], 'held', keys.has(CAPS[0][id]) || keys.has(CAPS[1][id]));
    flag(this.space, 'held', keys.has('Space') || keys.has('Enter'));
    const c = world.cars[this.car];
    charge(this.space, c);
    flag(this.el, 'known', saved.taught && world.tick > GO + REMIND * HZ);
    flag(this.el, 'gone', !c.lives);
  }
}
