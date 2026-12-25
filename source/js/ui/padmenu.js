// Walking through the menus with a gamepad: the stick or the cross goes to the next thing in that
// direction, A presses it, B goes back. Browsers have no such thing of their own.

import { pads } from './input.js';
import { flag } from './dom.js';

const WAIT = 380; // ms until a direction that is held down repeats
const AGAIN = 140;
const LEAN = 0.6; // how far the stick has to go
const [UP, DOWN, LEFT, RIGHT, A, B] = [1, 2, 4, 8, 16, 32];
const WAYS = UP | DOWN | LEFT | RIGHT;

export class PadMenu {
  /** root() is the element to walk around in, null when there is nothing to choose. back() is B. */
  constructor({ root, back }) {
    this.root = root;
    this.back = back;
    this.was = 0; // what was down the last time, as bits
    this.due = 0;
  }

  /** Every refresh, because gamepads tell nobody when a button goes down. */
  frame(now) {
    let bits = 0;
    for (const p of pads()) bits |= held(p);
    const fresh = bits & ~this.was;
    this.was = bits;
    if (!bits) return;
    const root = this.root();
    if (!root) return;
    flag(document.documentElement, 'pad', true);
    const { activeElement } = document;
    const at = root.contains(activeElement) && activeElement.matches('button, input') ? activeElement : null;
    if (!at && root.matches('.end, .results')) return; // hands are still coming down from the round, see whenCalm()
    if (fresh & A) {
      if (at) at.click();
      else step(root, null, 0, 0);
    } else if (fresh & B) this.back();
    else if (bits & WAYS && (fresh & WAYS || now > this.due)) {
      this.due = now + (fresh & WAYS ? WAIT : AGAIN);
      step(root, at, !!(bits & RIGHT) - !!(bits & LEFT), !!(bits & DOWN) - !!(bits & UP));
    }
  }
}

function held(p) {
  const on = (b) => p.buttons[b]?.pressed;
  const [x, y] = p.axes;
  return (on(12) || y < -LEAN ? UP : 0) | (on(13) || y > LEAN ? DOWN : 0)
    | (on(14) || x < -LEAN ? LEFT : 0) | (on(15) || x > LEAN ? RIGHT : 0) | (on(0) ? A : 0) | (on(1) ? B : 0);
}

/** Goes from `at` to whatever is nearest that way. From nowhere it goes to the first red button. */
function step(root, at, dx, dy) {
  if (at?.type === 'range' && dx) {
    at.stepUp(dx);
    at.dispatchEvent(new Event('input'));
    return;
  }
  const all = [...root.querySelectorAll('button:not(:disabled), input:not(:disabled)')].filter((n) => n !== at && n.getClientRects().length);
  let to = all.find((n) => n.matches('.red')) || all[0];
  if (at) {
    const from = middle(at);
    let best = Infinity;
    to = null;
    for (const n of all) {
      const m = middle(n);
      const x = m.x - from.x;
      const y = m.y - from.y;
      const along = x * dx + y * dy;
      const far = along + 2.5 * Math.abs(x * dy - y * dx);
      if (along < 6 || far >= best) continue;
      best = far;
      to = n;
    }
  }
  to?.focus();
}

function middle(n) {
  const r = n.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}
