// The room before a round and between rounds: the invitation, who is here, what will be played.

import { el, fill, flag, gauge, say } from '../dom.js';
import { icon, scene } from '../icons.js';
import { button, round } from '../controls.js';
import { face } from '../faces.js';
import { panel } from '../menus.js';
import { rulesLine } from '../words.js';
import { buddies } from './buddies.js';
import { rules } from './setup.js';
import { ARENAS } from '../../sim/arenas.js';
import { copy, share } from '../device.js';
import { NAME_MAX, saved } from '../../store.js';

export function lobby(app) {
  const { party } = app;
  const { net } = party;
  const people = el('ul.people', { 'aria-label': 'Who is here' });
  const line = el('div.rules');
  const word = el('p.lead', { role: 'status' });
  const start = button('red', 'Start', 'play', () => net.start(), { 'data-sound': 'start' });
  const next = nextRound(app);
  // Only for those who have not said who they are. Nobody has to: the buddy has a name as well.
  const name = el('input', {
    type: 'text', maxLength: NAME_MAX, placeholder: party.myName(), autocomplete: 'nickname', enterKeyHint: 'done',
    oninput: () => app.set({ name: name.value.trim() }), onkeydown: (e) => e.key === 'Enter' && name.blur(),
  });
  const you = !saved.name && el('div.you', null, el('label', null, el('span', { textContent: 'Your name' }), name));
  const node = panel(app, 'Room', {
    back: () => app.leaveRoom(), backIcon: 'door', backText: 'Leave the room', foot: el('div.stack', null, next.el, word, start),
  }, invite(app, net), you, people, line);

  return {
    name: 'lobby', el: node, main: start, back: () => {},
    update() {
      const { room } = net;
      if (!room) return;
      name.placeholder = party.myName();
      const here = people.contains(document.activeElement);
      fill(people, JSON.stringify(room.people), () => room.people.map((p) => person(app, room, p)));
      if (here && !people.contains(document.activeElement)) people.querySelector('button')?.focus();
      const text = rulesLine(room.rules);
      fill(line, `${room.host} ${text}`, () => (room.host
        ? el('button.line', { type: 'button', onclick: () => app.menus.open(rules), 'aria-label': `Rules: ${text}. Change`, 'data-sound': 'open' },
            el('span', { textContent: text }), icon('pencil'))
        : el('p.line', { textContent: text })));
      next.update();
      start.hidden = !room.host || room.phase === 'round';
      say(start.lastChild, room.phase === 'results' ? 'Start now' : 'Start');
      say(word, waitingFor(net, party.invited));
      word.hidden = !word.textContent;
    },
  };
}

function waitingFor(net, invited) {
  const { room } = net;
  if (net.state === 'retrying') return 'The connection was lost. Trying to get back in';
  if (room.phase === 'round') return 'They are playing. You are in from the next round';
  if (room.alone) return invited ? 'Nobody is here yet. Wait for them, or send an invite of your own' : 'Send the invite, then wait here for your friends';
  if (room.phase === 'results' || room.host) return '';
  return `Waiting for ${room.hostName} to start`;
}

function person(app, room, p) {
  const what = p.away ? 'Away' : p.host ? 'Host' : p.watching ? 'Watching' : p.me ? 'You' : '';
  const crowns = p.crowns > 0 && el('span.crowns', { role: 'img', 'aria-label': `${p.crowns} won` }, icon('crown'), String(p.crowns));
  const inner = [
    el('span.pic', null, face(p.buddy, 44), p.me && el('span.pen', null, icon('pencil'))),
    el('span.name', null, el('b', { textContent: p.name }), (what || crowns) && el('small', null, what, crowns)),
  ];
  const node = p.me
    ? el('button', {
        type: 'button', 'data-sound': 'open',
        onclick: () => app.menus.open(buddies, {
          value: p.buddy, pick: (buddy) => app.set({ buddy }), taken: new Map(room.people.filter((o) => !o.me).map((o) => [o.buddy, o.name])),
        }),
      }, ...inner)
    : el('div', null, ...inner);
  const li = el('li', null, node);
  flag(li, 'away', p.away);
  return li;
}

/** Sends the way in: the phone's share sheet, else the clipboard. */
function invite(app, net) {
  const label = 'Send invite link';
  const claude = net.kind === 'claude';
  const only = claude && el('p.lead', { textContent: 'It works for people this page is shared with' });
  if (!net.room.link) return el('div.invite', null, el('claude-share', { hidden: true }, button('yellow', label, 'share')), only);
  const b = button('yellow', label, 'share', async () => {
    const { link } = net.room;
    if (!claude && await share({ title: 'Bumper Buddies', text: `${app.party.myName()} wants to bump you off in Bumper Buddies!`, url: link })) return;
    const ok = await copy(link);
    say(b.lastChild, ok ? 'Link copied. Send it!' : link);
    flag(b, 'long', !ok);
    setTimeout(() => {
      say(b.lastChild, label);
      flag(b, 'long', false);
    }, ok ? 1800 : 12000);
  });
  b.setAttribute('aria-live', 'polite');
  return el('div.invite', null, b, only);
}

/** What comes next and when, with the buttons of whoever runs the room. */
export function nextRound(app) {
  const { net } = app.party;
  const secs = el('b');
  const dial = gauge('div.dial', null, secs);
  const art = el('span.art');
  const text = el('p');
  const hold = round('pause', 'Stop the countdown', () => net.hold(net.room.startsIn !== null));
  const node = el('div.next', null, dial, art, text, hold);
  let most = 1;
  return {
    el: node,
    update() {
      const { room } = net;
      node.hidden = room?.phase !== 'results';
      if (node.hidden) return;
      const on = room.startsIn !== null;
      most = on ? Math.max(most, room.startsIn) : 1;
      flag(node, 'held', !on);
      say(secs, on ? String(room.startsIn) : '');
      dial.level(on ? room.startsIn / most : 0);
      fill(art, room.next, () => scene(room.next));
      say(text, `Next: ${ARENAS[room.next].name}`);
      hold.hidden = !room.host;
      fill(hold, String(on), () => icon(on ? 'pause' : 'play'));
      hold.setAttribute('aria-label', on ? 'Stop the countdown' : 'Go on counting');
      hold.title = hold.getAttribute('aria-label');
    },
  };
}
