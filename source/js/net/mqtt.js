// Just enough MQTT 3.1.1 over a WebSocket: one topic, no delivery promises, and it reconnects by itself.

const text = new TextEncoder();
const PING_MS = 12000; // after so much silence, ask whether the broker is still there
const ECHO_MS = 800; // the same when a message of ours does not come back: brokers send us our own too
const ANSWER_MS = 2000; // how long the answer may take before the connection counts as dead
const OPEN_MS = 10000; // how long a broker may take to let us in
const STEADY_MS = 15000; // a connection that lasted this long was a good one, and may be replaced soon
const BIGGEST = 20000; // longer packets are none of ours
const PING = new Uint8Array([0xc0, 0]);

/** One packet: its first byte, the length of the rest, the rest. */
export function packet(first, ...parts) {
  const n = parts.reduce((sum, p) => sum + p.length, 0);
  const size = [];
  let left = n;
  do {
    const b = left % 128;
    left = Math.floor(left / 128);
    size.push(left ? b | 128 : b);
  } while (left);
  const out = new Uint8Array(1 + size.length + n);
  out[0] = first;
  out.set(size, 1);
  let at = 1 + size.length;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** A string as MQTT wants it: two bytes of length, then the text. */
export function string(s) {
  const b = text.encode(s);
  return [b.length >> 8, b.length & 255, ...b];
}

/** Cuts a stream of bytes into packets, and hands each to take(first byte, the rest). */
export class Cutter {
  constructor(take, biggest = BIGGEST) {
    Object.assign(this, { take, biggest, rest: new Uint8Array(0) });
    this.skip = 0; // bytes still to come of a packet that is too long
  }

  /** Returns false when the stream makes no sense. */
  push(bytes) {
    const over = Math.min(this.skip, bytes.length);
    this.skip -= over;
    const all = new Uint8Array(this.rest.length + bytes.length - over);
    all.set(this.rest);
    all.set(bytes.subarray(over), this.rest.length);
    let at = 0;
    while (all.length - at >= 2) {
      let size = 0;
      let k = 1;
      let b = 128;
      for (; b & 128 && at + k < all.length; k++) {
        if (k > 4) return false;
        b = all[at + k];
        size += (b & 127) * 128 ** (k - 1);
      }
      if (b & 128) break; // cut off in the middle of the length
      const end = at + k + size;
      if (size > this.biggest) this.skip = Math.max(0, end - all.length);
      else if (end > all.length) break;
      else this.take(all[at], all.subarray(at + k, end));
      at = Math.min(end, all.length);
    }
    this.rest = all.slice(at);
    return true;
  }
}

export class Broker {
  /** onData(payload) for every message on the topic, onChange(up) when that flips. Call care() about twice a second. */
  constructor(url, topic, onData, onChange) {
    Object.assign(this, { url, onData, onChange, name: string(topic), up: false, tries: 0, closed: false, ws: null });
    this.open();
  }

  open() {
    clearTimeout(this.timer);
    this.since = this.heard = performance.now();
    this.sent = 0; // since when a message of ours is without any answer, or 0
    this.asked = 0; // and since when a ping is
    let ws;
    try {
      ws = this.ws = new WebSocket(this.url, 'mqtt');
    } catch {
      this.again();
      return;
    }
    const cutter = new Cutter((first, body) => ws === this.ws && this.take(first, body));
    ws.binaryType = 'arraybuffer';
    // Clean session, alive for 40 s without a word, and a name that means nothing.
    ws.onopen = () => ws.send(packet(0x10, string('MQTT'), [4, 2, 0, 40], string(`bb${Math.random().toString(36).slice(2, 14)}`)));
    ws.onmessage = (e) => {
      if (ws !== this.ws) return;
      this.heard = performance.now();
      this.sent = this.asked = 0;
      if (!cutter.push(new Uint8Array(e.data))) this.again();
    };
    ws.onclose = ws.onerror = () => ws === this.ws && this.again();
  }

  take(first, body) {
    const kind = first >> 4;
    if (kind === 3) this.onData(body.slice(2 + ((body[0] << 8) | body[1])));
    else if (kind === 2) {
      if (body[1]) this.again(); // it will not have us
      else this.ws.send(packet(0x82, [0, 1], this.name, [0]));
    } else if (kind === 9) {
      if (body[2] === 128) return void this.again();
      this.up = true;
      this.onChange(true);
    }
  }

  drop() {
    const { ws } = this;
    this.ws = null;
    try {
      ws?.close();
    } catch {
      // It was never open.
    }
    if (!this.up) return;
    this.up = false;
    this.onChange(false);
  }

  again() {
    this.drop();
    if (this.closed) return;
    if (performance.now() - this.since > STEADY_MS) this.tries = 0;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.open(), Math.min(12000, 600 * 2 ** this.tries++));
  }

  /** Back from the background, or the network changed: look at once instead of waiting. */
  check(suspicious) {
    const now = performance.now();
    if (this.closed || (this.ws && this.ws.readyState < 2 && (!suspicious || now - this.since < 2000))) return;
    this.tries = 0;
    this.drop();
    this.open();
  }

  /** A phone that changes networks may leave its connections hanging without a word, so ask when it is too quiet. */
  care() {
    if (!this.ws) return;
    const now = performance.now();
    if (!this.up) {
      if (now - this.since > OPEN_MS) this.again();
    } else if (this.asked) {
      if (now - this.asked > ANSWER_MS) this.check(true);
    } else if (now - this.heard > PING_MS || (this.sent && now - this.sent > ECHO_MS)) {
      this.asked = now;
      this.ws.send(PING);
    }
  }

  /** Sends if there is room; a message that has to wait would only arrive too late. */
  send(payload) {
    if (!this.up || this.ws.readyState !== 1 || this.ws.bufferedAmount > 60000) return;
    this.sent ||= performance.now();
    this.ws.send(packet(0x30, this.name, payload));
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    clearTimeout(this.timer);
    if (this.up) this.ws.send(new Uint8Array([0xe0, 0]));
    this.onChange = () => {};
    this.drop();
  }
}
