// The first screen: who you are, play, and the ways to play with others.

import { el, fill, say } from '../dom.js';
import { icon, scene } from '../icons.js';
import { button, round } from '../controls.js';
import { isTouch } from '../device.js';
import { rulesLine } from '../words.js';
import { saved } from '../../store.js';
import { setup } from './setup.js';
import { same } from './same.js';
import { settings } from './settings.js';
import { howto } from './howto.js';
import { yours } from './buddies.js';

export function title(app) {
  const open = (screen) => () => app.menus.open(screen);
  const who = el('div.who');
  const line = el('button.line', { type: 'button', onclick: open(setup), 'data-sound': 'open' });
  const play = el('button.btn.red.play', { type: 'button', onclick: () => app.solo(), 'data-sound': 'start' }, icon('play'), el('span', { textContent: 'Play' }));
  // Inside Claude an invitation may lose its room on the way, but there the page can tell which are open.
  const net = app.party.inClaude && app.party.open();
  let room = null;
  const near = button('yellow', ' ', 'door', () => app.invited(room.code), { className: 'btn yellow near', hidden: true, 'data-sound': 'join' });
  const node = el('main.title', { tabIndex: -1, 'aria-label': 'Bumper Buddies' },
    el('div.go', null, who, play, el('div.more', null,
      round('gear', 'Settings', open(settings), { 'data-sound': 'open' }),
      round('help', 'How to play', open(howto), { 'data-sound': 'open' }))),
    near,
    line,
    el('div.ways', null,
      button('yellow', 'Invite a friend', 'friends', () => app.invite(), { 'data-sound': 'join' }),
      button('white', 'Same screen', isTouch() ? 'table' : 'pad', open(same), { 'data-sound': 'open' })));
  return {
    name: 'title', el: node, main: play,
    close: () => net && net.look(false),
    update() {
      if (net) net.look(true);
      room = (net && net.nearby?.[0]) || null;
      near.hidden = !room;
      if (room) say(near.lastChild, `Join ${room.name}`);
      fill(who, String(saved.buddy), () => yours(app, 80));
      const rules = rulesLine(saved);
      fill(line, rules, () => [saved.arena === 'shuffle' ? icon('shuffle') : scene(saved.arena), el('span', { textContent: rules }), icon('next')]);
      line.setAttribute('aria-label', `Game setup: ${rules}`);
    },
  };
}
