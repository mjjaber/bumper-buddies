// What every kind of link must do, and helpers for testing them.

import test from 'node:test';
import assert from 'node:assert/strict';
import { Room } from '../js/net/room.js';

export const wait = (ms) => new Promise((done) => setTimeout(done, ms));
export async function until(fn, ms = 4000) {
  const end = performance.now() + ms;
  while (!fn()) {
    if (performance.now() > end) return false;
    await wait(20);
  }
  return true;
}

/** Notes everything a link says. */
export function listen(link) {
  const log = [];
  link.on('join', (id) => log.push(`join ${id}`));
  link.on('leave', (id) => log.push(`leave ${id}`));
  link.on('field', (id, key, value) => log.push(`${key} ${JSON.stringify(value)}`));
  link.on('state', (s) => log.push(s));
  return log;
}

/** `start()` gives { open(): a new person's link into the same room, end() }. */
export function demands(kind, start) {
  test(`${kind}: people meet, hear each other's fields, and see each other leave`, { timeout: 20000 }, async () => {
    const { open, end } = await start();
    const [a, b] = await Promise.all([open(), open()]);
    const logs = [listen(a), listen(b)];
    a.set('me', { name: 'Ann' });
    b.set('me', { name: 'Ben' });
    assert.ok(await until(() => a.peers.get(b.id)?.fields.me?.name === 'Ben' && b.peers.get(a.id)?.fields.me?.name === 'Ann'));
    a.set('host', { t: 1 });
    a.set('snap', [1, 2, 3], { fast: true });
    assert.ok(await until(() => b.peers.get(a.id).fields.snap?.[2] === 3));

    const c = await open();
    c.set('me', { name: 'Cat' });
    assert.ok(await until(() => c.peers.size === 2 && c.peers.get(a.id)?.fields.host?.t === 1 && c.peers.get(a.id).fields.snap), 'a latecomer gets everything');
    assert.ok(await until(() => a.peers.get(c.id)?.fields.me));

    for (let i = 0; i < 40; i++) {
      a.set('snap', [i], { fast: true });
      await wait(16);
    }
    assert.ok(await until(() => b.peers.get(a.id).fields.snap[0] === 39 && c.peers.get(a.id).fields.snap[0] === 39), 'the last value always arrives');
    const heard = logs[1].filter((l) => l.startsWith('snap')).map((l) => JSON.parse(l.slice(5))[0]).slice(1);
    assert.deepEqual(heard, [...heard].sort((x, y) => x - y), 'an older value never follows a newer one');

    a.set('host', null);
    assert.ok(await until(() => !b.peers.get(a.id).fields.host));
    assert.ok(logs[1].includes('host null'));

    const id = c.id;
    c.close();
    assert.ok(await until(() => !a.peers.has(id) && !b.peers.has(id), 3000), 'leaving shows at once');
    assert.ok(logs[0].includes(`leave ${id}`));
    a.close();
    b.close();
    await wait(300);
    await end();
  });

  test(`${kind}: a whole room plays over it`, { timeout: 30000 }, async () => {
    const { open, end } = await start();
    const rooms = [];
    for (const [i, name] of ['Ann', 'Ben', 'Cat'].entries()) {
      const link = await open();
      const room = new Room({ link, name, buddy: i });
      room.open(!i);
      rooms.push(room);
    }
    const drive = (seat, out) => Object.assign(out, { x: Math.sin(performance.now() / 700), z: 0.4, held: performance.now() % 900 < 500 });
    const timers = rooms.flatMap((r) => [setInterval(() => r.update(), 200), setInterval(() => r.round?.tick(drive), 1000 / 60)]);
    assert.ok(await until(() => rooms.every((r) => r.people().length === 3 && r.host === rooms[0].link.id)), 'everybody sees everybody');
    rooms[0].start();
    assert.ok(await until(() => rooms.every((r) => r.round)), 'the round starts for all');
    await wait(6500);
    const ticks = rooms.map((r) => r.round.world.tick);
    assert.ok(Math.max(...ticks) - Math.min(...ticks) < 45, `ticks ${ticks}`);
    const real = rooms[0].round.world.cars;
    for (const r of rooms.slice(1)) {
      const gaps = r.round.world.cars.filter((c, i) => c.alive && real[i].alive).map((c) => Math.hypot(c.x - real[c.i].x, c.z - real[c.i].z));
      assert.ok(gaps.length > 1 && Math.max(...gaps) < 9, `cars are ${gaps} apart`);
    }

    rooms[0].close();
    assert.ok(await until(() => rooms[1].host === rooms[1].link.id && rooms[2].host === rooms[1].link.id), 'the next one takes over');
    // The new leader starts from the last it heard, and the others wait for it a little.
    const before = rooms[2].round.world.tick;
    assert.ok(await until(() => rooms[2].round.world.tick - before > 60), 'and the round goes on');
    timers.forEach(clearInterval);
    rooms.slice(1).forEach((r) => r.close());
    await wait(300);
    await end();
  });
}
