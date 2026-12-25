// A direct WebRTC connection to one other person. It carries two channels: `sure` delivers everything
// in order, `quick` never waits for what got lost. What both sides need to know to set it up goes
// through some other channel (`signal`) that may lose messages, so each repeats all it has said until
// the connection is open. If it fails, the caller tries again with a new one.

const GATHER_MS = 60; // addresses found within this time travel together
const REPEAT_MS = 1000; // the first repetition; each one after that takes twice as long
const FULL = 6000; // bytes of fast fields still waiting to go out, after which the next ones are skipped

export const DEFAULT_ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];

export class Direct {
  /**
   * attempt   number of this try, so that late messages of an earlier one are recognised
   * signal({ offer | answer, ice }), onOpen(), onMessage(text, quick), onClose()
   */
  constructor({ attempt, ice = DEFAULT_ICE, signal, onOpen, onMessage, onClose }) {
    Object.assign(this, { attempt, signal, onClose, open: false, closed: false });
    this.said = { ice: [] }; // everything the other side needs from us
    this.found = []; // addresses of ours that have not been sent yet
    this.hearing = Promise.resolve();
    const pc = (this.pc = new RTCPeerConnection({ iceServers: ice }));
    this.sure = pc.createDataChannel('sure', { negotiated: true, id: 1 });
    this.quick = pc.createDataChannel('quick', { negotiated: true, id: 2, ordered: false, maxRetransmits: 0 });
    pc.onicecandidate = (e) => {
      if (!e.candidate || this.closed) return;
      this.found.push(e.candidate.toJSON());
      this.gather ||= setTimeout(() => {
        this.gather = 0;
        this.say({ ice: this.found.splice(0) });
      }, GATHER_MS);
    };
    this.sure.onopen = () => {
      if (this.closed) return;
      this.open = true;
      clearTimeout(this.repeat);
      onOpen();
    };
    for (const c of [this.sure, this.quick]) c.onmessage = (e) => !this.closed && typeof e.data === 'string' && onMessage(e.data, c === this.quick);
    this.sure.onclose = () => this.close();
    pc.onconnectionstatechange = () => (pc.connectionState === 'failed' || pc.connectionState === 'closed') && this.close();
    this.insist(REPEAT_MS);
  }

  say({ ice = [], ...description }) {
    if (this.closed) return;
    Object.assign(this.said, description);
    this.said.ice.push(...ice);
    this.signal({ ...description, ice });
  }

  insist(ms) {
    this.repeat = setTimeout(() => {
      if (this.said.offer || this.said.answer) this.signal(this.said);
      this.insist(ms * 2);
    }, ms);
  }

  async call() {
    try {
      await this.pc.setLocalDescription(await this.pc.createOffer());
      this.say({ offer: this.pc.localDescription.sdp });
    } catch {
      this.close();
    }
  }

  /** Something the other side's `signal` sent. One after the other, as each takes a moment. */
  hear(m) {
    this.hearing = this.hearing.then(() => this.closed || this.apply(m)).catch(() => this.close());
  }

  async apply({ offer, answer, ice }) {
    const { pc } = this;
    if (!pc.remoteDescription) {
      if (typeof offer === 'string') {
        await pc.setRemoteDescription({ type: 'offer', sdp: offer });
        await pc.setLocalDescription(await pc.createAnswer());
        this.say({ answer: pc.localDescription.sdp });
      } else if (typeof answer === 'string') await pc.setRemoteDescription({ type: 'answer', sdp: answer });
      else return; // the description got lost on the way, and will come again together with these addresses
    }
    if (!Array.isArray(ice)) return;
    for (const c of ice.slice(0, 40)) await pc.addIceCandidate(c).catch(() => {}); // one bad address is no reason to stop
  }

  send(text, quick) {
    const c = quick ? this.quick : this.sure;
    if (!this.open || c.readyState !== 'open') return;
    if (quick && c.bufferedAmount > FULL) return; // it is falling behind, and something newer follows
    try {
      c.send(text);
    } catch {
      // It is closing, which onclose will tell us.
    }
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.open = false;
    clearTimeout(this.gather);
    clearTimeout(this.repeat);
    this.pc.close();
    this.onClose();
  }
}
