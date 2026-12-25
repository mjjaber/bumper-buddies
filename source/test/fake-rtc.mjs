// A stand-in for WebRTC where there is no browser: as much of RTCPeerConnection as js/net/direct.js uses.
// Two of them connect once both know each other's description and an address.
//
//   globalThis.RTCPeerConnection = FakeRTC;
//   air.cut = true      // from now on nothing gets through, and nobody is told
//   air.made            // how many there have been

export const air = { cut: false, made: 0 };
const DELAY = 5; // ms
const all = new Map();

class Channel {
  constructor(pc, { id, maxRetransmits }) {
    Object.assign(this, { pc, id, patient: maxRetransmits === undefined, waiting: [], readyState: 'connecting', bufferedAmount: 0 });
  }

  send(text) {
    if (this.readyState !== 'open') throw new Error('not open');
    this.waiting.push(text);
    setTimeout(() => this.pass(), DELAY);
  }

  /** While nothing gets through, the patient channel tries again, and the other one forgets. */
  pass() {
    if (air.cut && this.patient) return void setTimeout(() => this.pass(), 50);
    const text = this.waiting.shift();
    if (!air.cut) this.pc.other.channels.get(this.id).hear(text);
  }

  hear(text) {
    if (this.readyState === 'open') this.onmessage?.({ data: text });
  }

  turn(state) {
    if (this.readyState === state) return;
    this.readyState = state;
    if (state === 'open') this.onopen?.();
    else this.onclose?.();
  }
}

export class FakeRTC {
  constructor() {
    this.name = `rtc${++air.made}`;
    all.set(this.name, this);
    this.channels = new Map();
    this.connectionState = 'new';
    this.localDescription = this.remoteDescription = this.other = null;
    this.address = false; // do we know one of the other side?
  }

  createDataChannel(label, options) {
    const c = new Channel(this, options);
    this.channels.set(options.id, c);
    return c;
  }

  createOffer = async () => ({ type: 'offer', sdp: this.name });
  createAnswer = async () => ({ type: 'answer', sdp: this.name });

  async setLocalDescription(d) {
    this.localDescription = d;
    setTimeout(() => this.onicecandidate?.({ candidate: { toJSON: () => ({ candidate: this.name }) } }), DELAY);
  }

  async setRemoteDescription({ sdp }) {
    if (this.remoteDescription || !all.has(sdp)) throw new Error('makes no sense');
    this.remoteDescription = { sdp };
    this.other = all.get(sdp);
  }

  async addIceCandidate() {
    if (!this.remoteDescription) throw new Error('too early');
    this.address = true;
    const pair = [this, this.other];
    if (this.other.other !== this || !pair.every((pc) => pc.address && pc.connectionState === 'new')) return;
    for (const pc of pair) pc.connectionState = 'connected';
    setTimeout(() => pair.forEach((pc) => pc.connectionState === 'connected' && pc.channels.forEach((c) => c.turn('open'))), DELAY);
  }

  close() {
    if (this.connectionState === 'closed') return;
    this.connectionState = 'closed';
    for (const c of this.channels.values()) c.readyState = 'closed';
    setTimeout(() => !air.cut && this.other?.channels.forEach((c) => c.turn('closed')), DELAY);
  }
}
