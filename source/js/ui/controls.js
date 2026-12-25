// The pieces menus are made of: buttons, choices, steppers, switches, sliders, buddy badges.
// Each is a real button or input underneath, so keys and screen readers work without extra code.

import { el, say } from './dom.js';
import { icon, scene } from './icons.js';
import { face } from './faces.js';
import { ARENAS } from '../sim/arenas.js';
import { BUDDIES } from '../sim/config.js';

/** kind: 'red' for the main thing to do, 'yellow' for the second, 'white' for the rest. */
export const button = (kind, text, pic, onclick, props) =>
  el(`button.btn.${kind}`, { type: 'button', onclick, ...props }, pic && icon(pic), text && el('span', { textContent: text }));

/** A small round button with only a picture. `label` is for screen readers and tooltips. */
export const round = (pic, label, onclick, props) =>
  el('button.btn.white.round', { type: 'button', title: label, 'aria-label': label, onclick, ...props }, icon(pic));

let count = 0;

/** A few choices next to each other. options: [[value, text], ...] */
export function choice(label, options, value, onpick) {
  const name = `choice${++count}`;
  return el('div.choice', { role: 'radiogroup', 'aria-label': label }, options.map(([v, text]) =>
    el('label', null,
      el('input', { type: 'radio', name, checked: v === value, onchange: () => onpick(v) }),
      el('span', { textContent: text }))));
}

/** Minus, a number, plus. */
export function stepper(label, value, lo, hi, onpick) {
  const out = el('output', { textContent: value });
  const set = (v) => {
    value = Math.max(lo, Math.min(hi, v));
    say(out, String(value));
    // The button just pressed keeps the focus, so it is only marked and not switched off.
    less.setAttribute('aria-disabled', value <= lo);
    more.setAttribute('aria-disabled', value >= hi);
  };
  const by = (d) => () => {
    const old = value;
    set(value + d);
    if (value !== old) onpick(value);
  };
  const less = round('minus', `Fewer: ${label}`, by(-1), { title: '' });
  const more = round('plus', `More: ${label}`, by(1), { title: '' });
  const node = el('div.stepper', { role: 'group', 'aria-label': label }, less, out, more);
  out.setAttribute('aria-live', 'polite');
  node.limit = (a, b) => {
    lo = a;
    hi = b;
    const old = value;
    set(value);
    if (value !== old) onpick(value);
  };
  set(value);
  return node;
}

export const toggle = (label, on, onpick) =>
  el('label.toggle', null,
    el('input', { type: 'checkbox', role: 'switch', checked: on, 'aria-label': label, onchange: (e) => onpick(e.target.checked) }),
    el('span'));

export function slider(label, value, max, onpick) {
  const input = el('input', { type: 'range', min: 0, max, step: 1, 'aria-label': label });
  input.value = value;
  const show = () => input.style.setProperty('--at', `${(input.value / max) * 100}%`);
  input.addEventListener('input', () => {
    show();
    onpick(+input.value);
  });
  show();
  return input;
}

/** A line of a form: what it is on the left, the control on the right. */
export const row = (text, control, hint) =>
  el('div.row', null, el('div.what', null, el('b', { textContent: text }), hint && el('small', { textContent: hint })), control);

/** A buddy's picture in a rubber ring, to tap and change. */
export function badge(buddy, onclick, { size = 84, label } = {}) {
  const b = BUDDIES[buddy];
  return el('button.badge', { type: 'button', onclick, 'aria-label': label || `Your buddy is ${b.name}. Change` },
    face(buddy, size), el('span.pen', null, icon('pencil')));
}

/** The four arenas and shuffle. `small` leaves out what makes each one special. */
export function arenas(value, onpick, small) {
  const name = `arena${++count}`;
  const card = (id, title, line) =>
    el(`label.card.${id}`, null,
      el('input', { type: 'radio', name, checked: id === value, onchange: () => onpick(id), 'aria-label': small ? title : null }),
      el('span.tile', null, scene(id), el('b', { textContent: title }), !small && el('small', { textContent: line })));
  return el(small ? 'div.cards.small' : 'div.cards', { role: 'radiogroup', 'aria-label': 'Arena' },
    Object.values(ARENAS).map((a) => card(a.id, a.name, a.line)), card('shuffle', 'Shuffle', 'Another arena every round'));
}
