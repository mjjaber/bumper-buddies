// Links between people who have the game open inside Claude. The page's `room` capability keeps one
// small object for every open page and shows it to everybody else who has the page open. Ours holds
// the code of the room we are in (`at`) and our fields, each as [number of the change, value], so a
// change shows without comparing values. Everybody gets everybody's object; those with the same code
// are in the room together.
//
// Claude can also split people up into rooms by name. Not every page and viewer may use that, and two
// friends of whom only one may would never find each other.

import { Events, problem } from './link.js';
import { readHost, readMe } from './protocol.js';

const PATIENCE = 12000; // ms to wait for Claude before giving up
const LOST_MS = 2000; // shorter breaks in the connection are normal
const FILL_MS = 3000; // how long the list of who is here may take to fill up again after one
const SLEEP_MS = 5000; // a gap between two looks at it that means the page was asleep

const now = () => performance.now();
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const users = new WeakMap(); // Claude's room -> the link that fills our object in it. There is only one object per page
let count = 0; // changes made so far. It goes on from link to link, as the others may remember us

/** Claude's room, or null where this page has none. */
function getRoom(use = (name) => window.claude.use(name), patience = PATIENCE) {
  return Promise.race([new Promise((done) => done(use('room'))).catch(() => null), wait(patience).then(() => null)]);
}

export async function openPresence(code, { use, patience = PATIENCE } = {}) {
  const end = now() + patience;
  const room = await getRoom(use, patience);
  if (!room) throw problem('unavailable');
  const link = new PresenceLink(room, code);
  while (!link.id || link.downAt) {
    if (link.closed || link.over || now() > end) {
      link.close();
      throw problem(link.over ? 'unavailable' : 'blocked');
    }
    await wait(50);
    link.check();
  }
  return link;
}

class PresenceLink extends Events {
  constructor(room, code) {
    super();
    this.room = room;
    this.code = code;
    this.id = null; // Claude tells us who we are once we are connected
    this.peers = new Map();
    this.keys = new Set(['at']); // what we have put into our object
    this.state = 'open';
    this.closed = false;
    this.over = false; // Claude let us go for good
    this.downAt = room.connected() ? 0 : now(); // since when the connection has been away, or 0
    this.upAt = this.heardAt = now(); // when it last came back, and the last news of anybody
    this.lookedAt = Date.now(); // by the clock on the wall: the other one stands still while a phone sleeps
    users.get(room)?.close(); // first, as this empties the object
    users.set(room, this);
    room.presence({ at: code }).catch(() => {});
    this.stop = [
      room.onPeers(() => this.look(), () => {
        this.over = true;
        this.check();
      }),
      room.onConnection((up) => {
        this.downAt = up ? 0 : this.downAt || now();
        if (up) this.upAt = now();
        this.check();
      }),
    ];
    this.timer = setInterval(() => this.check(), 500);
  }

  look() {
    if (this.closed) return;
    const t = Date.now();
    if (t - this.lookedAt > SLEEP_MS) this.upAt = this.heardAt = now(); // the connection has most likely been away
    this.lookedAt = t;
    const missing = new Set(this.peers.keys());
    for (const p of this.room.peers()) {
      if (p.sameTab) this.id = p.peer;
      if (p.sameTab || p.kind !== 'viewer' || p.presence.at !== this.code) continue;
      missing.delete(p.peer);
      this.read(p);
      if (this.closed) return;
    }
    if (this.over || this.downAt || now() - this.upAt < FILL_MS) return; // missing there does not mean gone
    for (const id of missing) {
      this.peers.delete(id);
      this.tell('leave', id);
    }
  }

  read(p) {
    let q = this.peers.get(p.peer);
    if (q && q.from === p.presence) return;
    if (!q) {
      q = { id: p.peer, fields: {}, seen: 0, numbers: new Map(), from: null };
      this.peers.set(p.peer, q);
      this.tell('join', p.peer);
    }
    q.from = p.presence;
    q.seen = this.heardAt = now();
    for (const key of Object.keys(p.presence)) {
      const v = p.presence[key];
      if (!/^[a-z]{1,12}$/.test(key) || !Array.isArray(v) || !Number.isInteger(v[0]) || q.numbers.get(key) === v[0]) continue;
      q.numbers.set(key, v[0]);
      q.fields[key] = v[1] ?? null;
      this.tell('field', q.id, key, q.fields[key]);
    }
    for (const key of Object.keys(q.fields)) {
      if (key in p.presence) continue;
      delete q.fields[key];
      q.numbers.delete(key);
      this.tell('field', q.id, key, null);
    }
  }

  /** Can we not hear anybody? */
  get deaf() {
    return this.over || this.downAt > 0;
  }

  check() {
    const state = this.over || (this.downAt && now() - this.downAt > LOST_MS) ? 'lost' : 'open';
    if (state !== this.state) {
      this.state = state;
      this.tell('state', state);
    }
    this.look();
  }

  /** Claude sends the newest state about 30 times a second at most, whatever we do. */
  set(key, value) {
    if (this.closed) return;
    this.keys.add(key);
    this.room.presence({ [key]: value === null ? null : [++count, value] }).catch(() => {});
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.timer);
    for (const f of this.stop) f();
    this.room.presence(Object.fromEntries([...this.keys].map((key) => [key, null]))).catch(() => {});
    this.fns = {};
    this.peers.clear();
  }
}

/** Watches which rooms are open on this page right now, so nobody inside Claude has to type a code. */
export async function openLobby({ use, patience } = {}) {
  const room = await getRoom(use, patience);
  return room ? new Lobby(room) : null;
}

class Lobby extends Events {
  constructor(room) {
    super();
    this.rooms = [];
    this.close = room.onPeers(({ peers }) => this.show(openRooms(peers)), () => this.show([]));
  }

  show(rooms) {
    if (JSON.stringify(rooms) === JSON.stringify(this.rooms)) return;
    this.rooms = rooms;
    this.tell('change');
  }
}

/** The rooms the others are in. One that nobody runs is not a room yet. */
function openRooms(peers) {
  const rooms = new Map();
  for (const p of peers) {
    const { at, me, host } = p.presence;
    if (p.sameTab || p.kind !== 'viewer' || typeof at !== 'string' || !/^[a-z0-9]{3,8}$/.test(at)) continue;
    const r = rooms.get(at) || { code: at, name: null, count: 0, playing: false };
    rooms.set(at, r);
    r.count++;
    const state = Array.isArray(host) && readHost(host[1]);
    if (!state) continue;
    r.name = readMe(me?.[1])?.name || null;
    r.playing = state.phase === 'round';
  }
  return [...rooms.values()].filter((r) => r.name);
}
