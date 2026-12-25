// Two rubber bumpers that slam together over the picture while the next round is being built, and
// part again when it is ready. The name of where you are going stands on them.

import { el, flag } from './dom.js';
import { scene } from './icons.js';

const SHUT_MS = 230;
const OPEN_MS = 340;

const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

export class Curtain {
  /** `root` is shut to begin with: the page starts behind it. */
  constructor(root) {
    this.root = root;
    this.sign = el('div.sign');
    root.append(el('i'), el('i'), this.sign);
    this.shut = true;
  }

  async close(arena, name) {
    this.sign.replaceChildren(...(arena ? [scene(arena), el('b', { textContent: name })] : []));
    if (this.shut) return;
    this.shut = true;
    this.root.hidden = false;
    void this.root.offsetWidth;
    flag(this.root, 'open', false);
    await wait(SHUT_MS);
  }

  async open() {
    if (!this.shut) return;
    this.shut = false;
    flag(this.root, 'open', true);
    await wait(OPEN_MS);
    if (!this.shut) this.root.hidden = true;
  }
}
