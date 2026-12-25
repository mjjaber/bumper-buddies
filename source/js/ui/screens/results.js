// How it ended: the winner's name over the picture, then everybody's numbers and a silly prize or two.

import { el, fill, fitSize } from '../dom.js';
import { icon } from '../icons.js';
import { button, round } from '../controls.js';
import { face } from '../faces.js';
import { awards, listNames } from '../words.js';
import { same } from './same.js';
import { setup } from './setup.js';
import { lobby, nextRound } from './lobby.js';
import { results as rank } from '../../sim/world.js';

/** kind: 'solo' | 'same' | 'online'. seats: the cars driven here. */
export function results(app, { world, kind, seats }) {
  const you = kind === 'same' ? -1 : seats[0] ?? -1;
  const name = (i) => (i === you ? 'You' : world.riders[i].name);
  const { desc } = app.runner.round;
  const rows = rank(world);
  const won = rows.filter((r) => r.won);
  const said = won.length ? listNames(won.map((r) => name(r.i))) : 'Nobody';
  const verb = won.length > 1 || won[0]?.i === you ? 'win!' : 'wins!';

  const crowns = el('div');
  const table = el('table', { className: `${rows.length > 6 ? 'many' : ''} ${rows.some((r) => name(r.i).length > 8) ? 'long' : ''}` },
    el('thead', null, el('tr', null,
      el('th', { textContent: 'Place', className: 'sr' }), el('th', { colSpan: 2, 'aria-label': 'Car' }),
      el('th', { textContent: 'Knock-offs' }), el('th', { textContent: 'Own goals' }))),
    el('tbody', null, rows.map((r) => el('tr', { className: r.i === you || (kind === 'same' && seats.includes(r.i)) ? 'me' : '' },
      el('td.place', { textContent: r.place }),
      el('td', null, face(world.riders[r.i].buddy, 34)),
      el('th', { scope: 'row' }, el('span', { textContent: name(r.i) }), el('i.crown', { 'data-car': r.i })),
      el('td', { textContent: r.kos }),
      el('td', { textContent: r.own })))));
  const prizes = el('ul.prizes', null, awards(world, rows, seats, (i) => (i === you ? 'you' : world.riders[i].name)).map((a) =>
    el('li', null, icon('medal'), face(world.riders[a.i].buddy, 34),
      el('p', null, el('b', { textContent: `${a.title}: ${name(a.i)}` }), el('small', { textContent: a.line })))));

  const online = kind === 'online';
  const { net } = app.party;
  const next = online && nextRound(app);
  const start = online && button('red', 'Start now', 'play', () => net.start(), { 'data-sound': 'start' });
  const again = !online && button('red', 'Play again', 'again', () => app.again(), { 'data-sound': 'start' });
  const foot = online
    ? el('div.stack', null, next.el, el('div.buttons', null, start,
        button('white', 'Room', 'friends', () => app.menus.show(lobby), { 'data-sound': 'open' }),
        round('door', 'Leave the room', () => app.leaveRoom(), { 'data-sound': 'back' })))
    : el('div.buttons', null, again,
        button('white', 'Setup', null, () => app.home(kind === 'same' ? same : setup), { 'data-sound': 'open' }),
        button('white', 'Home', null, () => app.home(), { 'data-sound': 'back' }));

  const board = el('section.panel.board', { role: 'dialog', 'aria-label': 'Results' }, el('div.body', null, table, prizes), el('div.foot', null, foot));
  // With a phone flat between two people, whoever sits at the far end can read it too.
  const heads = (app.table ? ['div.winner.far', 'div.winner'] : ['div.winner']).map((c, i) =>
    el(c, i ? null : { role: 'status' }, el('b', { textContent: said, 'data-text': said }), el('span', { textContent: verb, 'data-text': verb })));
  const node = el(app.table ? 'div.results.early.table' : 'div.results.early', { tabIndex: -1 }, heads, board);

  // First only the winner. Then the numbers, and once nobody is hammering the keys any more, a
  // button that can be pressed with them.
  let off = null;
  let timer = setTimeout(() => {
    node.classList.remove('early');
    app.layout();
    table.querySelector('.me')?.scrollIntoView({ block: 'nearest' });
    timer = setTimeout(() => {
      board.classList.add('ready');
      const main = again || (net.room?.host ? start : board.querySelector('.foot .btn.white'));
      if (app.input.lastKind === 'touch') return;
      off = app.input.whenCalm(() => app.menus.top?.el === node && !board.contains(document.activeElement) && main.focus({ preventScroll: true }));
    }, 450);
  }, 1100);

  return {
    name: 'results', el: node, back: () => {},
    get frame() {
      if (heads[1] && document.documentElement.dataset.look === 'tall') return heads[1];
      return node.classList.contains('early') ? null : board;
    },
    fit() {
      const room = heads[0].clientWidth;
      const short = document.documentElement.dataset.look === 'tall' ? innerHeight * 0.14 - 40 : 104; // leaves more room for the winner's picture
      for (const h of heads) h.style.setProperty('--size', `${fitSize(said, room * 0.86, Math.min(room * (app.table ? 0.14 : 0.19), 104, short))}px`);
    },
    close() {
      clearTimeout(timer);
      off?.();
    },
    update() {
      if (!online || !net.room) return;
      next.update();
      start.hidden = !net.room.host || net.room.phase !== 'results';
      const { people } = net.room;
      fill(crowns, JSON.stringify(people.map((p) => [p.name, p.crowns])), () => {
        for (const n of table.querySelectorAll('.crown')) {
          const p = people.find((o) => o.id === desc.riders[n.dataset.car].owner);
          n.replaceChildren(...(p?.crowns ? [icon('crown'), String(p.crowns)] : []));
        }
        return [];
      });
    },
  };
}
