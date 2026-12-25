// The screens on top of the picture, one at a time and stacked: settings opened from the pause
// menu go back to the pause menu.
//
// A screen is a function (app, props) => ({ name, el, update?, close?, back?, main? })
//   update()   something about the room or the settings changed
//   close()    it is being taken away
//   back()     what Escape and the back button do, when that is not just closing it
//   main       the button that Enter should press, focused for people without a pointer

import { el, flag } from './dom.js';
import { round } from './controls.js';

export class Menus {
  constructor(root, app) {
    this.root = root;
    this.app = app;
    this.stack = [];
  }

  get top() {
    return this.stack[this.stack.length - 1] || null;
  }

  /** Shows one screen instead of everything that is there. */
  show(build, props) {
    this.clear();
    return this.open(build, props);
  }

  /** Puts a screen on top. */
  open(build, props = {}) {
    const below = this.top;
    if (below) {
      below.focus = document.activeElement;
      below.el.remove();
    }
    const screen = build(this.app, props);
    this.stack.push(screen);
    this.enter(screen);
    return screen;
  }

  /** Takes the top screen away. */
  back() {
    const gone = this.stack.pop();
    if (!gone) return;
    gone.close?.();
    gone.el.remove();
    if (this.top) this.enter(this.top, this.top.focus);
    else this.app.layout();
  }

  clear() {
    for (const s of this.stack.reverse()) {
      s.close?.();
      s.el.remove();
    }
    this.stack = [];
  }

  enter(screen, focus) {
    screen.update?.();
    this.root.append(screen.el);
    this.app.layout();
    // Without a pointer the main button is ready to be pressed; otherwise only the place where a
    // screen reader goes on moves here.
    const to = focus?.isConnected ? focus : this.app.input.lastKind === 'touch' ? screen.el : screen.main || screen.el;
    to.focus({ preventScroll: true });
  }

  update() {
    if (!this.top?.update) return;
    this.top.update();
    this.app.layout(); // a list may have grown
  }

  /** After the top screen got more or less room. */
  resized() {
    this.top?.fit?.();
    this.top?.el.querySelectorAll('.body').forEach(more);
  }

  /** Escape and the back button. Returns whether there was anything to go back from. */
  leave() {
    const { top } = this;
    if (!top) return false;
    if (top.back) top.back();
    else if (this.stack.length > 1) this.back();
    else return false;
    return true;
  }
}

/**
 * A white panel in a rubber ring, its title on a bulge of the ring.
 *   back   what the round button at the corner does, `true` for just going back
 *   foot   stays in view under a body too tall for the screen
 */
export function panel(app, title, { back, backIcon = 'back', backText = 'Back', foot, kind = '' }, ...body) {
  const leave = back === true ? () => app.menus.leave() : back;
  const inner = el('div.body', { onscroll: () => more(inner) }, body);
  return el(`section.panel${kind && `.${kind}`}`, { role: 'dialog', 'aria-label': title, tabIndex: -1 },
    el('h2', null, el('span', { textContent: title })),
    leave && round(backIcon, backText, leave, { 'data-sound': 'back' }),
    inner,
    foot && el('div.foot', null, foot));
}

/** Fades the lower edge of a panel's body while there is more to scroll to. */
function more(body) {
  flag(body, 'more', body.scrollHeight - body.scrollTop - body.clientHeight > 8);
}
