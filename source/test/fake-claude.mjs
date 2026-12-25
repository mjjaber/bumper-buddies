// A stand-in for what Claude gives a page (`window.claude`), as far as the `room` capability goes and
// close enough to test with. News takes 40 to 150 ms and changes travel together, about 30 times a second.
// The others show up within a second or so. Whoever loses the connection vanishes from their lists after a
// while, and has to fill its own list again when it is back. What Claude refuses is refused.
// Rooms by name are refused too, as some viewers may not use them.
//
//   const hub = makeHub();                 // people in this program
//   const hub = makePageHub('test');       // people in several pages of one browser
//   const claude = makeClaude(hub);
//   const room = await claude.use('room');
//   claude.offline(3000)                   // break its connection for a while
//   claude.end('revoked')                  // end it for good

const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const between = (a, b) => a + Math.random() * (b - a);
const error = (code, message = code) => Object.assign(new Error(message), { code });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const bytes = (v) => new TextEncoder().encode(JSON.stringify(v)).length;

/** Hands messages to `fn` after a delay, each its own, but never out of order. */
function line(fn, delay) {
  const waiting = [];
  let last = 0;
  return (m) => {
    waiting.push(m);
    last = Math.max(last, performance.now() + between(...delay));
    setTimeout(() => fn(waiting.shift()), last - performance.now());
  };
}

export function makeHub({ delay = [40, 150] } = {}) {
  const all = new Map(); // whoever listens -> their lines to the others
  return {
    listen: (fn) => all.set(fn, new Map()),
    post(from, m) {
      const text = JSON.stringify(m);
      for (const [fn, lines] of all) {
        if (fn === from) continue;
        if (!lines.has(from)) lines.set(from, line((t) => fn(JSON.parse(t)), delay));
        lines.get(from)(text);
      }
    },
  };
}

export function makePageHub(name, { delay = [40, 150] } = {}) {
  const channel = new BroadcastChannel(name);
  return {
    listen(fn) {
      const next = line(fn, delay);
      channel.onmessage = (e) => next(e.data);
    },
    post: (from, m) => channel.postMessage(m),
  };
}

/** Plain JSON, and not too deep: Claude carries nothing else. */
function plain(v, depth = 1) {
  if (v === null || typeof v === 'string' || typeof v === 'boolean') return true;
  if (typeof v === 'number') return Number.isFinite(v);
  if (typeof v !== 'object' || depth > 8) return false;
  if (!Array.isArray(v) && Object.getPrototypeOf(v) !== Object.prototype) return false;
  return Object.values(v).every((x) => plain(x, depth + 1));
}

/** kind 'agent' makes it the Claude session that wrote the page, which may be in the room as well. */
export function makeClaude(hub, { can = true, kind = 'viewer' } = {}) {
  const me = Math.random().toString(36).slice(2, 12).padEnd(10, 'x');
  const others = new Map();
  const watching = new Set();
  const wires = new Set();
  const person = (peer, isMe, kind, presence) =>
    Object.freeze({ peer, by: null, isMe, sameTab: isMe, kind, guest: false, presence: Object.freeze(presence), updatedAt: Date.now() });
  let mine = person(me, true, kind, {});
  let known = false; // have we been told who we are?
  let up = false;
  let ended = null;
  let shown = Object.freeze([]);
  let frame = 0;
  let pending = 0;
  let missed = 0;

  const say = (what) => up && hub.post(hear, { what, peer: me, kind, presence: mine.presence });
  /** Tells every listener what is different from what it has seen, at most once per frame. */
  function changed() {
    if (known) shown = Object.freeze([mine, ...others.values()]);
    frame ||= setTimeout(() => {
      frame = 0;
      for (const w of [...watching]) {
        const joined = shown.filter((p) => !w.seen.has(p.peer));
        const updated = shown.filter((p) => w.seen.has(p.peer) && w.seen.get(p.peer) !== p);
        const left = [...w.seen.values()].filter((p) => !shown.some((q) => q.peer === p.peer));
        w.seen = new Map(shown.map((p) => [p.peer, p]));
        if (joined.length + updated.length + left.length) w.fn({ peers: shown, joined, left, updated });
      }
    }, 16);
  }
  function hear(m) {
    if (!up) return;
    if (m.what === 'bye') {
      if (others.delete(m.peer)) changed();
      return;
    }
    if (m.what === 'hello') setTimeout(() => say('state'), between(0, 900));
    if (same(others.get(m.peer)?.presence, m.presence)) return;
    others.set(m.peer, person(m.peer, false, m.kind, m.presence));
    changed();
  }
  function connect(on) {
    if (ended || on === up) return;
    up = on;
    clearTimeout(missed);
    // Nobody hears a page that is offline say goodbye. They find out after a while.
    if (!up) missed = setTimeout(() => hub.post(hear, { what: 'bye', peer: me }), between(1000, 3000));
    for (const w of [...wires]) w.fn(up);
    if (!up) return;
    others.clear();
    say('hello');
    setTimeout(() => {
      known = true;
      changed();
    }, between(40, 300));
  }
  const listen = (set, fn, onError) => {
    const w = { fn, onError, seen: new Map() };
    if (ended) queueMicrotask(() => onError?.(ended));
    else set.add(w);
    return w;
  };

  const room = Object.freeze({
    peers: () => shown,
    async presence(patch) {
      if (ended) throw ended;
      if (!plain(patch) || !Object.keys(patch).every((k) => /^[a-z_][\w-]{0,63}$/i.test(k) && !(k in {}))) throw error('invalid_argument', 'not plain JSON');
      const next = { ...mine.presence, ...JSON.parse(JSON.stringify(patch)) };
      for (const k in next) if (next[k] === null) delete next[k];
      if (bytes(next) > 4096) throw error('invalid_argument', 'over 4 KiB');
      if (same(next, mine.presence)) return;
      mine = person(me, true, kind, next);
      changed();
      pending ||= setTimeout(() => {
        pending = 0;
        say('state');
      }, 33);
    },
    onPeers(fn, onError) {
      const w = listen(watching, fn, onError);
      changed();
      return () => watching.delete(w);
    },
    connected: () => up,
    onConnection(fn, onError) {
      const w = listen(wires, fn, onError);
      queueMicrotask(() => wires.has(w) && fn(up));
      return () => wires.delete(w);
    },
    emit: async () => {},
    on: () => () => {},
    join: async () => {
      throw error('not_permitted');
    },
  });

  hub.listen(hear);
  setTimeout(() => connect(true), between(50, 400));
  if (typeof addEventListener === 'function' && typeof document !== 'undefined') {
    addEventListener('pagehide', () => {
      say('bye');
      up = false;
    });
  }

  return {
    use: async (name) => {
      await wait(20);
      return can && name === 'room' ? room : null;
    },
    offline(ms) {
      connect(false);
      setTimeout(() => connect(true), ms);
    },
    end(code) {
      say('bye');
      ended = error(code);
      up = false;
      const all = [...watching, ...wires];
      watching.clear();
      wires.clear();
      for (const w of all) w.onError?.(ended);
      others.clear();
      changed();
    },
  };
}
