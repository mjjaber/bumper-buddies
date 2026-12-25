// Playing with friends on other devices. The menus talk to this and to nothing else of the network.
//
//   const net = new Online({ name: 'Sam', buddy: 3 });
//   net.on('change', () => draw(net))       anything below changed
//   net.on('round', (round) => ...)         a round begins, or you walked in on one: show it
//   net.on('over', () => ...)               its results are in (net.room.phase is 'results')
//   net.on('stop', () => ...)               the round ended without any: this device was cut off, and the others
//                                           have moved on. Go back to the lobby
//   net.on('note', ({ k, name }) => ...)    'joined' | 'left' | 'back' | 'host' (name now runs the room), and without a
//                                           name 'cut' (this device lost the connection) and 'back' (has it again)
//
//   net.kind       'claude' (inside Claude), 'web' (a page of its own) or null (cannot play online here)
//   net.state      'off' | 'joining' | 'in' | 'retrying' | 'failed'
//   net.problem    why it failed: 'unavailable' | 'blocked' | 'full' | 'old' | 'lost', else null
//                  ('old': a friend has a newer version of the game; 'lost': gone for too long)
//   net.nearby     rooms you can walk into without an invitation, or null where that cannot be known
//                  [{ code, name, count, playing }]
//   net.look(on)   start or stop watching `nearby` (while the first screen is open)
//
//   net.host()             open a new room. Resolves true once in it, false if it failed
//   net.join('kmpqr')      go into a friend's room. Same
//   net.leave()
//   net.me({ name, buddy })      change yourself; if a friend already has that buddy you keep yours
//   net.rules({ arena, lives, cars, level })   only when room.host
//   net.start()            only when room.host: begin the next round now
//   net.hold(on)           only when room.host: stop or resume the countdown to the next round
//
//   net.room   null when not in a room, else {
//     code, link            link is an address to send to a friend, or null where the page does not know its own
//     host, hostName        does this device run the room, and who does
//     alone                 nobody else is here
//     people: [{ id, me, host, name, buddy, crowns, away, watching }]    you first, then by arrival
//     rules: { arena: 'shuffle' | an arena id, lives, cars, level }      cars: computer drivers fill up to this many
//     next                  the arena of the next round
//     phase                 'lobby' | 'round' | 'results'
//     startsIn              whole seconds until the next round starts by itself, or null
//   }
//
// Names come from other people: only ever show them with textContent.

import { linkKind, openLink, openLobby } from './link.js';
import { MAX_PEOPLE, cleanName } from './protocol.js';
import { Room } from './room.js';

// Room codes are read out loud and typed on phones: no vowels, so no words by accident, and
// nothing that looks like something else.
const LETTERS = 'bcdfghjkmnpqrstvxz23456789';
export const CODE_LENGTH = 5;
const GIVE_UP_MS = 45000; // how long to keep trying to get back into a room
const LISTED_MS = 3000; // how long it may take until whoever runs the room has listed a newcomer

export function newCode() {
  const r = crypto.getRandomValues(new Uint32Array(CODE_LENGTH));
  return Array.from(r, (v) => LETTERS[v % LETTERS.length]).join('');
}

/** What somebody typed, or the hash of an invitation, as a code; or null. */
export function readCode(s) {
  const t = String(s || '').toLowerCase().replace(/^#?room-/, '').replace(/[^a-z0-9]/g, '');
  return t.length === CODE_LENGTH && [...t].every((c) => LETTERS.includes(c)) ? t : null;
}

export class Online {
  constructor({ name, buddy }) {
    this.self = { name: cleanName(name), buddy };
    this.kind = linkKind();
    this.state = 'off';
    this.problem = null;
    this.nearby = null;
    this.room = null;
    this.inner = null;
    this.code = '';
    this.lobby = null; // while somebody looks at what is nearby
    this.looking = false;
    this.watch = 0; // counts the times somebody started or stopped looking
    this.turn = 0; // counts attempts, so a slow one that was given up cannot come back
    this.fns = {};
    document.addEventListener('visibilitychange', () => this.inner?.away(document.hidden));
  }

  on(name, fn) {
    (this.fns[name] ||= []).push(fn);
    return () => (this.fns[name] = this.fns[name].filter((f) => f !== fn));
  }

  tell(name, data) {
    for (const f of this.fns[name] || []) f(data);
  }

  async look(on) {
    if (on === this.looking) return;
    this.looking = on;
    const watch = ++this.watch;
    this.lobby?.close();
    this.lobby = null;
    if (!on) return;
    const lobby = await openLobby().catch(() => null);
    if (watch !== this.watch) return void lobby?.close();
    this.lobby = lobby;
    lobby?.on('change', () => this.refresh());
    this.refresh();
  }

  host() {
    return this.enter(newCode(), true);
  }

  join(code) {
    const good = readCode(code);
    if (good) return this.enter(good, false);
    this.leave();
    this.fail('code');
    return Promise.resolve(false);
  }

  async enter(code, fresh) {
    this.leave();
    const turn = ++this.turn;
    this.state = 'joining';
    this.problem = null;
    this.code = code;
    this.tell('change');
    let link;
    try {
      link = await openLink(code);
    } catch (e) {
      if (turn === this.turn) this.fail(e.code || 'blocked');
      return false;
    }
    if (turn !== this.turn) {
      link.close();
      return false;
    }
    const room = new Room({ link, ...this.self });
    this.inner = room;
    room.on('round', (r) => {
      this.refresh();
      this.tell('round', r);
    });
    room.on('over', () => {
      this.refresh();
      this.tell('over');
    });
    room.on('stop', () => {
      this.refresh();
      this.tell('stop');
    });
    room.on('note', (n) => {
      this.refresh();
      this.tell('note', n);
    });
    room.on('change', () => this.refresh());
    link.on('state', (state) => {
      this.refresh();
      this.tell('note', { k: state === 'lost' ? 'cut' : 'back', name: '' });
    });
    room.self.away = document.hidden;
    room.open(fresh);
    this.lostAt = 0;
    this.timer = setInterval(() => this.beat(), 200);
    return new Promise((done) => {
      this.done = done;
      this.refresh();
    });
  }

  beat() {
    const { inner } = this;
    inner.update();
    if (inner !== this.inner) return; // that ended it
    // Whoever runs the room has a list of all who fit in. Being missing there for so long means that it is full.
    const { roll } = inner;
    if (!inner.mine && roll.length >= MAX_PEOPLE && !roll.some((p) => p.id === inner.link.id) && performance.now() - inner.born > LISTED_MS) return this.drop('full');
    if (inner.link.state !== 'lost') this.lostAt = 0;
    else if (!this.lostAt) this.lostAt = performance.now();
    else if (performance.now() - this.lostAt > GIVE_UP_MS) this.drop('lost');
  }

  /** Works out what the menus see, and tells them. */
  refresh() {
    const r = this.inner;
    // A page inside Claude cannot see where it is, so there it may carry its address: <meta name="address" content="https://...">
    const address = this.kind === 'web' ? location.origin + location.pathname : document.querySelector('meta[name=address]')?.content || null;
    this.nearby = this.lobby && this.lobby.rooms.filter((x) => readCode(x.code));
    if (r) {
      if (r.old) return this.drop('old');
      const people = r.people();
      // Inside means knowing who runs the room, even if that is us because nobody else is here.
      if (r.host !== null) {
        this.state = r.link.state === 'lost' ? 'retrying' : 'in';
        this.room = {
          code: this.code, link: address && `${address}#room-${this.code}`,
          host: r.mine, hostName: r.me(r.host)?.name || '', alone: people.length < 2, people,
          rules: { ...r.rules }, next: r.next, phase: r.phase, startsIn: r.startsIn,
        };
        this.done?.(true);
        this.done = null;
      }
    }
    this.tell('change');
  }

  fail(problem) {
    this.state = 'failed';
    this.problem = problem;
    this.tell('change');
  }

  drop(problem) {
    this.leave();
    this.fail(problem);
  }

  leave() {
    this.turn++;
    clearInterval(this.timer);
    this.inner?.close();
    this.inner = null;
    this.room = null;
    this.state = 'off';
    this.problem = null;
    this.done?.(false);
    this.done = null;
    this.tell('change');
  }

  me(patch) {
    if (this.inner) {
      this.inner.setMe(patch);
      Object.assign(this.self, { name: this.inner.self.name, buddy: this.inner.self.buddy });
      return;
    }
    if (patch.name !== undefined) this.self.name = cleanName(patch.name);
    if (patch.buddy !== undefined) this.self.buddy = patch.buddy;
    this.tell('change');
  }

  rules(patch) {
    this.inner?.setRules(patch);
  }

  start() {
    this.inner?.start();
  }

  hold(on) {
    this.inner?.hold(on);
  }
}
