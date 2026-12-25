// Several people on one device: two at either end of a phone lying flat, or up to four around a
// computer with keys and gamepads.

import { el, fill } from '../dom.js';
import { arenas, badge, button, choice, row, stepper } from '../controls.js';
import { panel } from '../menus.js';
import { buddies } from './buddies.js';
import { RIVALS } from './setup.js';
import { padOwner, pads } from '../input.js';
import { saved } from '../../store.js';
import { isTouch } from '../device.js';
import { BUDDIES, MAX_CARS } from '../../sim/config.js';

export function same(app) {
  const flat = isTouch();
  const count = () => (flat ? 2 : saved.players);
  const seats = el('div.seats');
  const drivers = stepper('Computer drivers', saved.bots, 0, MAX_CARS - 2, (bots) => app.set({ bots }));

  const pickFor = (i) => () => {
    const taken = new Map(saved.crew.slice(0, count()).map((b, j) => [b, `Player ${j + 1}`]).filter((e, j) => j !== i));
    app.menus.open(buddies, {
      value: saved.crew[i], taken,
      pick(b) {
        // Somebody not playing may have it: they get mine.
        const crew = saved.crew.slice();
        const other = crew.indexOf(b);
        if (other >= 0) crew[other] = crew[i];
        crew[i] = b;
        app.set({ crew });
      },
    });
  };
  const seat = (i, how, ready = true) => el(ready ? 'div.seat' : 'div.seat.waiting', null,
    badge(saved.crew[i], pickFor(i), { size: 64, label: `Player ${i + 1} is ${BUDDIES[saved.crew[i]].name}. Change` }),
    el('div', null, el('b', { textContent: `Player ${i + 1}` }), el('small', { textContent: how })));

  const hands = (i) => {
    const pad = pads().findIndex((p, k) => padOwner(k, count()) === i);
    if (i < 2) return [(pad < 0 ? ['WASD and Space', 'Arrows and Enter'] : ['WASD or gamepad', 'Arrows or gamepad'])[i], true];
    return pad < 0 ? ['Press a button on a gamepad', false] : ['Gamepad', true];
  };

  const start = button('red', 'Start', 'play', () => app.same(), { 'data-sound': 'start' });
  const node = panel(app, 'Same screen', { back: true, foot: start },
    flat && el('p.lead', { textContent: 'Lay the screen flat, one of you at each end' }),
    seats,
    !flat && row('Players', stepper('Players', saved.players, 2, 4, (players) => app.set({ players }))),
    row('Computer drivers', drivers),
    arenas(saved.arena, (arena) => {
      app.set({ arena });
      app.preview(arena);
    }, true),
    row('Rivals', choice('Rivals', RIVALS, saved.level, (level) => app.set({ level }))));
  // Gamepads only show up once a button on them is pressed, and nothing tells a page when.
  const look = setInterval(() => draw(), 500);

  function draw() {
    const who = Array.from({ length: count() }, (_, i) => i);
    const how = who.map((i) => (flat ? [['This end', 'Far end'][i], true] : hands(i)));
    drivers.limit(0, MAX_CARS - count());
    start.disabled = how.some(([, ready]) => !ready);
    fill(seats, JSON.stringify([saved.crew, how]), () => who.map((i) => seat(i, ...how[i])));
  }
  return { name: 'same', el: node, main: start, update: draw, close: () => clearInterval(look) };
}
