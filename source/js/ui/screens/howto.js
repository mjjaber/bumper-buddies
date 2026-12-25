// The whole game on one card.

import { el } from '../dom.js';
import { icon, snack } from '../icons.js';
import { panel } from '../menus.js';
import { isTouch } from '../device.js';
import { POWER_INFO } from '../../sim/config.js';

export function howto(app) {
  const touch = isTouch();
  const step = (pic, title, text) => el('li', null, el('span', null, icon(pic)), el('p', null, el('b', { textContent: title }), text));
  const node = panel(app, 'How to play', { back: true },
    el('ol.steps', null,
      step('arrow', 'Steer', touch ? 'Slide your left thumb' : 'WASD, arrows, mouse or gamepad'),
      step('ram', 'Hold to charge, let go to ram', touch ? 'Anywhere on the right side' : 'Space, Enter or a button'),
      step('heart', 'Stay on', 'Three lives each. The floor breaks up from the outside in'),
      step('crown', 'Win', 'Be the last one left, or have the most lives after 90 seconds')),
    el('h3', { textContent: 'Snacks' }),
    el('ul.snacks', null, POWER_INFO.filter(Boolean).map((p) => el('li', null, snack(p.id), el('p', null, el('b', { textContent: p.name }), p.line)))));
  return { name: 'howto', el: node };
}
