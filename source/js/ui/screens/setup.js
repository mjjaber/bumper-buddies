// What the next round is like: arena, how many cars, how good the computer drivers are. Also the
// rules of a room, for whoever runs it.

import { el } from '../dom.js';
import { arenas, button, choice, row, stepper } from '../controls.js';
import { panel } from '../menus.js';
import { saved } from '../../store.js';
import { MAX_CARS } from '../../sim/config.js';

export const RIVALS = [['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard']];

export function setup(app) {
  const node = panel(app, 'Game setup', { back: true, foot: button('red', 'Play', 'play', () => app.solo(), { 'data-sound': 'start' }) },
    arenas(saved.arena, (arena) => {
      app.set({ arena });
      app.preview(arena);
    }),
    row('Cars', stepper('Cars', saved.cars, 2, MAX_CARS, (cars) => app.set({ cars }))),
    row('Rivals', choice('Rivals', RIVALS, saved.level, (level) => app.set({ level }))));
  return { name: 'setup', el: node, main: node.querySelector('.foot .btn') };
}

export function rules(app) {
  const { net } = app.party;
  const now = net.room.rules;
  const node = panel(app, 'Rules', { back: true, foot: button('red', 'Done', 'check', () => app.menus.leave(), { 'data-sound': 'back' }) },
    arenas(now.arena, (arena) => net.rules({ arena })),
    row('Lives', choice('Lives', [[1, '1'], [2, '2'], [3, '3'], [5, '5']], now.lives, (lives) => net.rules({ lives }))),
    row('Cars', stepper('Cars', now.cars, 2, MAX_CARS, (cars) => net.rules({ cars })), 'Computer drivers fill the gaps'),
    row('Rivals', choice('Rivals', RIVALS, now.level, (level) => net.rules({ level }))));
  return {
    name: 'rules', el: node, main: node.querySelector('.foot .btn'),
    update() {
      if (!net.room?.host) queueMicrotask(() => app.menus.top?.name === 'rules' && app.menus.back());
    },
  };
}
