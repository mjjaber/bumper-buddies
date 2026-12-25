// A tiny MQTT broker over WebSocket for tests: connect, subscribe, publish, ping. No dependencies.
//   const b = await startBroker(9001);   b.url, b.stop(), b.seen (messages passed on)
//   b.kick()                             ends all connections
//   b.hang()                             lets them die without a word, as when a phone changes to another network
// Run it by itself for browser tests: node test/broker.mjs 9001 9002

import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { Cutter, packet } from '../js/net/mqtt.js';

export async function startBroker(port = 0, { delay = 0 } = {}) {
  const clients = new Set();
  const broker = { seen: 0, bytes: 0 };
  const server = createServer((req, res) => res.writeHead(426).end());

  server.on('upgrade', (req, socket) => {
    const accept = createHash('sha1').update(`${req.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
    socket.write(['HTTP/1.1 101 Switching Protocols', 'Upgrade: websocket', 'Connection: Upgrade', `Sec-WebSocket-Accept: ${accept}`,
      'Sec-WebSocket-Protocol: mqtt', '', ''].join('\r\n'));
    const c = { socket, topics: new Set(), dead: false };
    clients.add(c);
    const cutter = new Cutter((first, body) => handle(c, first, body), 1e6);
    let raw = Buffer.alloc(0);
    socket.on('data', (d) => {
      raw = Buffer.concat([raw, d]);
      for (let f; (f = readFrame(raw)); ) {
        raw = raw.subarray(f.size);
        if (f.op === 8) return void socket.end();
        if (f.op < 3 && !cutter.push(f.body)) return void socket.destroy();
      }
    });
    socket.on('error', () => {});
    socket.on('close', () => clients.delete(c));
  });

  const send = (c, bytes) => !c.dead && !c.socket.destroyed && c.socket.write(frame(bytes));
  const handle = (c, first, body) => {
    if (c.dead) return;
    const kind = first >> 4;
    if (kind === 1) send(c, packet(0x20, [0, 0]));
    else if (kind === 8) {
      const n = (body[2] << 8) | body[3];
      c.topics.add(Buffer.from(body.slice(4, 4 + n)).toString());
      send(c, packet(0x90, [body[0], body[1], 0]));
    } else if (kind === 12) send(c, packet(0xd0));
    else if (kind === 3) {
      const topic = Buffer.from(body.slice(2, 2 + ((body[0] << 8) | body[1]))).toString();
      const out = packet(0x30, body.slice());
      broker.seen++;
      broker.bytes += out.length;
      const pass = () => {
        for (const o of clients) if (o.topics.has(topic)) send(o, out);
      };
      if (delay) setTimeout(pass, delay);
      else pass();
    }
  };

  await new Promise((done) => server.listen(port, '127.0.0.1', done));
  broker.url = `ws://127.0.0.1:${server.address().port}`;
  broker.kick = () => clients.forEach((c) => c.socket.destroy());
  broker.hang = () => clients.forEach((c) => (c.dead = true));
  broker.stop = () => {
    broker.kick();
    return new Promise((done) => server.close(done));
  };
  return broker;
}

function readFrame(b) {
  if (b.length < 2) return null;
  let n = b[1] & 127;
  let at = 2;
  if (n === 126) {
    if (b.length < 4) return null;
    n = b.readUInt16BE(2);
    at = 4;
  } else if (n === 127) {
    if (b.length < 10) return null;
    n = Number(b.readBigUInt64BE(2));
    at = 10;
  }
  const masked = b[1] & 128;
  const mask = masked ? b.subarray(at, at + 4) : null;
  if (masked) at += 4;
  if (b.length < at + n) return null;
  const body = Buffer.from(b.subarray(at, at + n));
  if (mask) for (let i = 0; i < n; i++) body[i] ^= mask[i & 3];
  return { op: b[0] & 15, body, size: at + n };
}

function frame(bytes) {
  const n = bytes.length;
  const head = n < 126 ? Buffer.from([0x82, n]) : n < 65536 ? Buffer.from([0x82, 126, n >> 8, n & 255]) : Buffer.alloc(10);
  if (n >= 65536) {
    head[0] = 0x82;
    head[1] = 127;
    head.writeBigUInt64BE(BigInt(n), 2);
  }
  return Buffer.concat([head, bytes]);
}

if (process.argv[1]?.endsWith('broker.mjs')) {
  for (const port of process.argv.slice(2)) console.log('broker on', (await startBroker(+port)).url);
}
