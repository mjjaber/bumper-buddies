// The brokers: what goes over the wire, and what happens when they fail.

import test from 'node:test';
import assert from 'node:assert/strict';
import { startBroker } from './broker.mjs';
import { listen, until, wait } from './links.mjs';
import { openMesh } from '../js/net/mesh.js';
import { Broker, Cutter, packet, string } from '../js/net/mqtt.js';

test('MQTT packets survive being cut anywhere, one that is too long is skipped, and nonsense is noticed', () => {
  const long = (n) => packet(0x30, new Uint8Array(n).fill(7));
  const all = [packet(0x30, string('a/b'), [1, 2, 3]), packet(0xd0), long(40000), long(3000), packet(0xd0)];
  const stream = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
  all.reduce((at, p) => (stream.set(p, at), at + p.length), 0);
  for (const size of [1, 2, 7, 1000, 1e6]) {
    const got = [];
    const cutter = new Cutter((first, body) => got.push([first, body.length]));
    let most = 0;
    for (let at = 0; at < stream.length; at += size) {
      assert.ok(cutter.push(stream.subarray(at, at + size)));
      most = Math.max(most, cutter.rest.length);
    }
    assert.deepEqual(got, [[0x30, 8], [0xd0, 0], [0x30, 3000], [0xd0, 0]]);
    assert.ok(most < 3010, 'the long one is never kept');
    assert.equal(cutter.rest.length, 0);
  }
  assert.equal(new Cutter(() => {}).push(new Uint8Array([0x30, 255, 255, 255, 255, 1])), false);
});

test('web: one broker is enough, and both may fail for a while', { timeout: 40000 }, async () => {
  let one = await startBroker();
  const two = await startBroker();
  const port = +one.url.split(':').pop();
  const brokers = [one.url, two.url];
  const [a, b] = await Promise.all([openMesh('q', { brokers }), openMesh('q', { brokers })]);
  a.set('me', 1);
  assert.ok(await until(() => b.peers.get(a.id)?.fields.me === 1));
  await one.stop();
  a.set('me', 2);
  assert.ok(await until(() => b.peers.get(a.id)?.fields.me === 2, 2000));
  await two.stop();
  assert.ok(await until(() => a.state === 'lost', 8000));
  a.set('me', 3);
  one = await startBroker(port);
  assert.ok(await until(() => a.state === 'open' && b.state === 'open', 14000));
  assert.ok(await until(() => b.peers.get(a.id)?.fields.me === 3, 5000), 'what changed meanwhile is caught up on');
  a.close();
  b.close();
  await wait(300);
  await one.stop();
});

test('web: broker connections that die without a word are replaced, and nobody seems to leave', { timeout: 30000 }, async () => {
  const both = [await startBroker(), await startBroker()];
  const brokers = both.map((b) => b.url);
  const [a, b] = await Promise.all([openMesh('q', { brokers }), openMesh('q', { brokers })]);
  assert.ok(await until(() => [a, b].every((link) => link.peers.size && link.brokers.every((k) => k.up))));
  await wait(300);
  const log = listen(b);
  for (const broker of both) broker.hang();
  a.set('me', 1);
  b.set('me', 2);
  b.clearAt = b.peers.get(a.id).seen -= 5000; // as if it had been quiet for a while already
  assert.ok(await until(() => b.peers.get(a.id)?.fields.me === 1, 9000));
  assert.deepEqual(log, ['me 1']);
  a.close();
  b.close();
  await wait(300);
  for (const broker of both) await broker.stop();
});

test('a broker that lets us in and throws us out again is not pestered', async () => {
  const broker = await startBroker();
  let times = 0;
  const b = new Broker(broker.url, 'x', () => {}, (up) => {
    if (!up) return;
    times++;
    broker.kick();
  });
  await wait(4000);
  assert.ok(times > 1 && times < 5, `${times} times in four seconds`);
  b.close();
  await broker.stop();
});

test('web: no broker at all means blocked', async () => {
  await assert.rejects(openMesh('q', { brokers: ['ws://127.0.0.1:9'], patience: 700 }), { code: 'blocked' });
});
