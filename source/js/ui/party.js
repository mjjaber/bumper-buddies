// The room this device is in: between js/net/online.js and the screens. The address of the page
// carries the room (#room-KMPQR), so a link is an invitation and a reload leads back in.

import { Online } from '../net/online.js';
import { linkKind } from '../net/link.js';
import { BUDDIES } from '../sim/config.js';
import { saved } from '../store.js';

/** The room an invitation leads to, or ''. */
export const codeInAddress = () => (/^#room-([a-z0-9]+)$/i.exec(location.hash)?.[1] || '').toLowerCase();

export class Party {
  /** on: { change(), entered(), round(round), stop(), over(), note(note), lost() } */
  constructor(on) {
    this.on = on;
    this.net = null;
    this.inside = false;
    this.invited = false; // came here with somebody's link
    this.last = ''; // code of the room this device was in most recently
  }

  get inClaude() {
    return linkKind() === 'claude';
  }

  myName() {
    return saved.name || BUDDIES[this.net?.room?.people[0].buddy ?? saved.buddy].name;
  }

  /** The connection to others, made when it is first needed. */
  open() {
    if (this.net) return this.net;
    const net = (this.net = new Online({ name: this.myName(), buddy: saved.buddy }));
    net.on('change', () => this.changed());
    net.on('round', (round) => this.on.round(round));
    net.on('stop', () => this.on.stop());
    net.on('over', () => this.on.over());
    net.on('note', (note) => this.on.note(note));
    return net;
  }

  changed() {
    const { net } = this;
    if (this.inside && (!net.room || net.state === 'failed' || net.state === 'off')) {
      this.inside = false;
      this.on.lost();
    }
    if (this.inside && !saved.name && net.room.people[0].name !== this.myName()) this.me();
    this.on.change();
  }

  host() {
    return this.enter(this.open().host(), false);
  }

  join(code) {
    return this.enter(this.open().join(code), true);
  }

  async enter(going, invited) {
    this.me();
    const ok = await going;
    if (!ok || !this.net.room) return false;
    this.inside = true;
    this.invited = invited;
    this.last = this.net.room.code;
    this.address(this.last);
    this.on.entered();
    return true;
  }

  me() {
    this.net?.me({ name: this.myName(), buddy: saved.buddy });
  }

  leave() {
    this.inside = false;
    this.net?.leave();
    this.address(null);
  }

  /** Inside Claude this changes the end of the page's own address there, too. */
  address(code) {
    try {
      history.replaceState(history.state, '', code ? `#room-${code}` : location.pathname + location.search);
    } catch {}
  }
}
