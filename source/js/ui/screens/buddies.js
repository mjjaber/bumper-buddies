// Choosing one of the eight buddies.

import { el } from '../dom.js';
import { badge } from '../controls.js';
import { face } from '../faces.js';
import { panel } from '../menus.js';
import { NAME_MAX, saved } from '../../store.js';
import { BUDDIES } from '../../sim/config.js';

/** taken: Map from buddy to the name of whoever has it, in a room or on this screen. */
export function buddies(app, { value, pick, taken = new Map() }) {
  const one = (b, i) => {
    const by = i === value ? null : taken.get(i);
    return el('button.buddy', {
      type: 'button', disabled: by !== null && by !== undefined, 'aria-pressed': String(i === value), 'data-sound': 'pick',
      onclick: () => {
        pick(i);
        app.menus.back();
      },
    }, face(i, 76), el('b', { textContent: b.name }), by && el('small', { textContent: by }));
  };
  const name = app.party.inside && el('input', {
    type: 'text', maxLength: NAME_MAX, value: saved.name, placeholder: app.party.myName(), autocomplete: 'nickname', enterKeyHint: 'done',
    oninput: () => app.set({ name: name.value.trim() }), onkeydown: (e) => e.key === 'Enter' && name.blur(),
  });
  const node = panel(app, 'Pick a buddy', { back: true },
    name && el('div.you', null, el('label', null, el('span', { textContent: 'Your name' }), name)), el('div.buddies', null, BUDDIES.map(one)));
  return { name: 'buddies', el: node, main: node.querySelector('[aria-pressed=true]') };
}

/** Your own buddy, to tap and change. */
export const yours = (app, size) =>
  badge(saved.buddy, () => app.menus.open(buddies, { value: saved.buddy, pick: (buddy) => app.set({ buddy }) }), { size });
