// On the way into a room. Most people see this for a moment only: opening a room and following an
// invitation both lead straight on to the lobby. It stays when something went wrong.

import { el, flag, say } from '../dom.js';
import { button } from '../controls.js';
import { panel } from '../menus.js';

const PROBLEMS = {
  unavailable: 'Playing online does not work in this window. Same screen does: two of you or more on this device.',
  blocked: 'This network does not let the game through. Try another Wi-Fi, or mobile data.',
  code: 'This invite does not work. Ask for a new one.',
  full: 'That room is full.',
  old: 'That room has a newer version of the game. Reload this page and try again.',
  lost: 'The connection was lost.',
};
const FINAL = ['unavailable', 'code']; // trying again would not change these

/**
 * code    the room of an invitation; without one this is about a room of one's own
 * again   this device was in that room just now
 */
export function friends(app, { code = '', again = false } = {}) {
  const { party } = app;
  const net = party.open();
  const word = el('p.lead', { role: 'status' });
  const note = el('p.trouble', { role: 'alert', hidden: true });
  const retry = button('red', again ? 'Go back in' : 'Try again', again ? 'door' : 'again', () => (code ? party.join(code) : party.host()), { 'data-sound': 'join' });
  const own = button('yellow', 'Open my own room', 'plus', () => app.invite(), { 'data-sound': 'join' });
  const node = panel(app, 'Friends', { back: () => {
    party.leave();
    app.menus.back();
  } }, word, note, el('div.stack', null, retry, own));

  return {
    name: 'friends', el: node, main: retry,
    back: () => node.querySelector('.round').click(),
    update() {
      const problem = !net.kind ? 'unavailable' : net.state === 'failed' && net.problem;
      const busy = !problem && net.state !== 'off';
      if (problem && note.hidden) app.sound.play('nope');
      say(note, problem ? PROBLEMS[problem] || PROBLEMS.lost : '');
      note.hidden = !problem;
      say(word, busy ? (code ? 'Joining your friends' : 'Opening your room') : '');
      word.hidden = !busy;
      flag(node, 'busy', busy);
      retry.hidden = busy || FINAL.includes(problem);
      own.hidden = busy || !code || !net.kind;
    },
  };
}
