// A link joins this device to everyone else in one room. There are two kinds: presence.js works
// inside Claude, mesh.js on a page of its own. Both give every person a small set of named fields
// that all the others can see, where the latest value wins:
//
//   const link = await openLink('kmpqr');      // throws an Error whose .code is 'unavailable' or 'blocked'
//   link.id                                    // this device, for as long as the page stays open
//   link.set('me', { name: 'Sam' });           // kept until changed, and handed to people who arrive later
//   link.set('in', [12, 0, 1], { fast: true }) // sent often. Losing one is fine; an old one never replaces a newer
//   link.set('in', null)                       // forget a field
//   link.peers                                 // Map: id -> { id, fields: { me, in, ... }, seen } for the OTHERS
//   link.state                                 // 'open', or 'lost' while trying to get back in
//   link.heardAt, link.deaf                    // when anybody was last heard, and whether that is suspiciously long ago
//   link.on('join', (id) => ...)               // someone is here (their fields may still be empty)
//   link.on('field', (id, key, value) => ...)  // a field of theirs changed (value null: gone)
//   link.on('leave', (id) => ...)              // they closed the page, or have been silent for too long. Nobody
//                                              // counts as gone while this device itself is cut off
//   link.on('state', (state) => ...)
//   link.close()                               // leave at once, telling the others
//   link.stats?.()                             // web only: { direct, relayed, rtt }, how many of the others are
//                                              // connected directly or through a broker, and a Map: id -> ms
//
// `join` and `field` may come before the promise of openLink is answered, so look at link.peers first.
// Everything that arrives was written by somebody else's device: treat it as untrusted.
//
// All fields of one person together stay under 4000 bytes of JSON.

export const LINK_LIMIT = 4000;

/** What every link and the lobby are built on. */
export class Events {
  constructor() {
    this.fns = {};
  }

  on(name, fn) {
    (this.fns[name] ||= []).push(fn);
  }

  tell(name, ...args) {
    for (const f of this.fns[name] || []) f(...args);
  }
}

export const problem = (code) => Object.assign(new Error(`Online play failed: ${code}`), { code });

/** 'claude' inside Claude, 'web' on a page of its own that can reach others, or null. */
export function linkKind() {
  if (window.claude?.use) return 'claude';
  if (window.self === window.top && 'RTCPeerConnection' in window && window.crypto?.subtle) return 'web';
  return null;
}

export async function openLink(code, opts = {}) {
  const kind = opts.kind || linkKind();
  if (kind === 'claude') return (await import('./presence.js')).openPresence(code, opts);
  if (kind === 'web') return (await import('./mesh.js')).openMesh(code, opts);
  throw problem('unavailable');
}

// Inside Claude, everyone who has the page open can see which rooms are open on it, so nobody has to
// type a code:
//   const lobby = await openLobby();           // null where that is not possible
//   lobby.rooms                                // [{ code, name, count, playing }], name is whoever runs the room
//   lobby.on('change', () => ...)
//   lobby.close()
export async function openLobby(opts = {}) {
  if ((opts.kind || linkKind()) !== 'claude') return null;
  return (await import('./presence.js')).openLobby(opts);
}
