// The game stands still. Online it cannot, so there it is only the way out.

import { el } from '../dom.js';
import { button } from '../controls.js';
import { panel } from '../menus.js';
import { settings } from './settings.js';

export function pause(app, { online }) {
  const go = button('red', online ? 'Back to the round' : 'Resume', 'play', () => app.resume());
  const leave = button('white', online ? 'Leave the room' : 'Leave', 'door', () => (online ? app.leaveRoom() : app.home()), { 'data-sound': 'back' });
  const node = panel(app, online ? 'Menu' : 'Paused', { kind: 'small' },
    el('div.stack', null, online && el('p.lead', { textContent: 'The others drive on while you are here' }), go,
      !online && el('div.ways', null,
        button('white', 'Restart', 'again', () => app.again(true), { 'data-sound': 'start' }),
        button('white', 'Settings', 'gear', () => app.menus.open(settings), { 'data-sound': 'open' })),
      leave));
  return { name: 'pause', el: node, main: go, back: () => app.resume() };
}
