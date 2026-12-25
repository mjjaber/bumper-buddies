import test from 'node:test';
import assert from 'node:assert/strict';
import { startBroker } from './broker.mjs';
import { FakeRTC, air } from './fake-rtc.mjs';
import { demands, listen, until, wait } from './links.mjs';
import { openMesh } from '../js/net/mesh.js';

// Without WebRTC everything goes through the brokers.
demands('web', async () => {
  const brokers = [await startBroker(0, { delay: 40 }), await startBroker(0, { delay: 60 })];
  const urls = brokers.map((b) => b.url);
  return { open: () => openMesh('kmpqr', { brokers: urls }), end: () => Promise.all(brokers.map((b) => b.stop())) };
});

test('web: people connect directly, and hardly notice when such a connection dies', { timeout: 40000 }, async (t) => {
  globalThis.RTCPeerConnection = FakeRTC;
  t.after(() => delete globalThis.RTCPeerConnection);
  const broker = await startBroker(0, { delay: 300 });
  const open = () => openMesh('q', { brokers: [broker.url] });
  const [a, b] = await Promise.all([open(), open()]);
  // What it takes to connect goes through brokers, which may lose some of it.
  for (const link of [a, b]) {
    let lost = 0;
    const { relay } = link;
    link.relay = (kind, ...rest) => (kind === 'rtc' && lost++ < 2) || relay.call(link, kind, ...rest);
  }
  const direct = () => a.stats().direct === 1 && b.stats().direct === 1;
  assert.ok(await until(direct, 8000));
  a.set('me', 1);
  assert.ok(await until(() => b.peers.get(a.id).fields.me === 1, 250), 'faster than any broker');
  const log = listen(b);
  let last = performance.now();
  let gap = 0;
  b.on('field', (id, key) => {
    if (key !== 'snap') return;
    gap = Math.max(gap, performance.now() - last);
    last = performance.now();
  });
  let n = 0;
  const stream = setInterval(() => {
    a.set('snap', n++, { fast: true });
    b.set('in', n, { fast: true });
  }, 40);
  await wait(3000);
  const seen = broker.seen;
  assert.ok(b.stats().rtt.get(a.id) < 250);

  air.cut = true;
  const at = performance.now();
  a.set('me', 2);
  assert.ok(await until(() => b.peers.get(a.id).fields.me === 2, 3000), 'what got lost is said again');
  assert.ok(await until(() => !direct(), 7000), 'the dead connection is given up');
  assert.ok(gap < 2500, `${gap} ms of silence`);
  assert.ok(broker.seen - seen > 10);
  air.cut = false;
  assert.ok(await until(direct, 9000), `and there is a new one, ${performance.now() - at} ms later`);
  clearInterval(stream);
  assert.deepEqual(log.filter((l) => !l.startsWith('snap')), ['me 2'], 'nobody left, and nothing came twice');
  a.close();
  b.close();
  await wait(300);
  await broker.stop();
});

test('web: a browser that forbids direct connections, and offers that nobody means', { timeout: 20000 }, async (t) => {
  t.after(() => delete globalThis.RTCPeerConnection);
  const broker = await startBroker();
  globalThis.RTCPeerConnection = class {
    constructor() {
      throw new Error('forbidden');
    }
  };
  const [a, b] = await Promise.all([openMesh('q', { brokers: [broker.url] }), openMesh('q', { brokers: [broker.url] })]);
  assert.ok(await until(() => a.peers.has(b.id) && b.peers.has(a.id)));
  await wait(1200);
  a.set('me', 1);
  assert.ok(await until(() => b.peers.get(a.id).fields.me === 1));
  b.close();

  globalThis.RTCPeerConnection = FakeRTC;
  const say = async (...m) => a.brokers[0].onData(await a.seal(m));
  await say('zzzzzzzz', 1, 0, 'hi', { away: [1, 0] });
  await say('22222222', 1, 0, 'hi', { away: [1, 0] });
  const before = air.made;
  const at = performance.now();
  for (let i = 1; i < 200; i++) for (const id of ['zzzzzzzz', '22222222']) await say(id, 1 + i, 0, 'rtc', [i, { offer: 'x', ice: [{}] }]);
  await wait(300);
  const seconds = Math.floor((performance.now() - at) / 1000);
  assert.ok(air.made - before <= 2 * (seconds + 1) + 1, `${air.made - before} connections made in ${seconds} s`);
  a.close();
  await wait(300);
  await broker.stop();
});

test('web: a goodbye is the last word', { timeout: 20000 }, async () => {
  const broker = await startBroker();
  const [a, b] = await Promise.all([openMesh('q', { brokers: [broker.url] }), openMesh('q', { brokers: [broker.url] })]);
  assert.ok(await until(() => b.peers.has(a.id)));
  const log = listen(b);
  // As when a page is hidden and closed: the news of the first is still being encrypted when the goodbye goes out.
  a.note('away', 0);
  a.say('f', a.pick(['away']));
  a.close();
  assert.ok(await until(() => log.length));
  await wait(200);
  assert.deepEqual(log, [`leave ${a.id}`]);
  b.close();
  await wait(300);
  await broker.stop();
});

test('web: strangers and vandals are ignored', { timeout: 20000 }, async () => {
  const broker = await startBroker();
  const a = await openMesh('q', { brokers: [broker.url] });
  const other = await openMesh('r', { brokers: [broker.url] });
  const log = listen(a);
  const send = (bytes) => a.brokers[0].onData(bytes);
  for (const n of [0, 5, 29, 30, 500, 70000]) send(crypto.getRandomValues(new Uint8Array(Math.min(n, 65536))));
  // Somebody who knows the code and sends rubbish.
  const say = async (...m) => send(await a.seal(m));
  const read = async () => {
    await a.opening;
    await wait(0);
  };
  const id = 'abcdefgh';
  const here = { away: [1, 0] };
  send(await a.seal(null));
  send(await a.seal('x'));
  for (const m of [
    [], [id], [id, 1, 0], [id, 2, 0, 'hi'], [id, 3, 0, 'hi', 0], [id, 4, 0, 'hi', null], [id, 5, 0, 'hi', []], [id, 6, 0, 'f', { away: 1 }],
    ['<b>', 7, 0, 'hi', here], [id, 1.5, 0, 'hi', here], [id, '8', 0, 'hi', here], [id, 9, 'all', 'hi', here], [id, 10, ['someone'], 'hi', here],
    [id, 11, 0, 'rtc', [1, { offer: 'x' }]], [id, 12, 0, 'ping', 1], [a.id, 13, 0, 'hi', here], [a.id, 14, 0, 'bye', 0], [id, 15, 0, 'who', here],
  ]) await say(...m);
  await read();
  assert.deepEqual(log, []);
  await say(id, 20, 0, 'hi', { ...here, me: [1, { name: 'x' }], 'BAD KEY': [1, 1], x: 4, y: [1.5, 2], z: [1], __proto__: [1, 1], constructor: [1, null] });
  await say(id, 20, 0, 'f', { me: [2, 'twice'] });
  await say(id, 21, 0, 'f', { me: [1, 'old'] });
  await read();
  assert.deepEqual(log, [`join ${id}`, 'me {"name":"x"}']);
  for (let i = 0; i < 40; i++) await say(id, 30 + i, 0, 'f', { [`more${'abcdefghijklmnopqrstuvwxyz'[i % 26]}`]: [1, i] });
  await read();
  assert.ok(Object.keys(a.peers.get(id).fields).length <= 12, 'nobody fills our memory with names');
  const at = performance.now();
  const before = log.length;
  for (let i = 0; i < 1000; i++) await say(id, 100 + i, 0, 'f', { me: [i + 2, i] });
  await read();
  const seconds = Math.floor((performance.now() - at) / 1000);
  assert.ok(log.length - before <= 400 * (seconds + 2), `${log.length - before} messages from one person in ${seconds} s`);
  await say(id, 2000, 0, 'rtc', [1, { offer: 'x' }]);
  await say(id, 2001, 0, 'rtc', 'x');
  await say(id, 2002, [a.id], 'bye', 0);
  await read();
  assert.ok(log.includes(`leave ${id}`));
  await say(id, 2003, 0, 'hi', here);
  await read();
  assert.ok(!a.peers.has(id), 'something said before the goodbye may come in late');
  await say(id, 2004, 0, 'hi', { away: [3000, 0] });
  await read();
  assert.ok(a.peers.has(id), 'but one can come back');
  await say(id, 2005, 0, 'bye', 0);
  assert.equal(other.peers.size, 0, 'another code is another room');
  for (let i = 0; i < 20; i++) await say(`person${'abcdefghij'[i % 10]}${2 + Math.floor(i / 10)}`, 1, 0, 'hi', here);
  await read();
  assert.equal(a.peers.size, 15);
  a.close();
  other.close();
  await wait(300);
  await broker.stop();
});
