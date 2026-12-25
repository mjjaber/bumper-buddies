import test from 'node:test';
import assert from 'node:assert/strict';
import { Hub, Phone, part, run } from './pretend.mjs';
import { play } from '../js/net/netround.js';
import { cleanName, readHost, readIn, readMe, readSnap, writeHost, writeIn } from '../js/net/protocol.js';
import { ARENA_IDS } from '../js/sim/arenas.js';

const IDS = ['aaa', 'bbb', 'ccc', 'ddd', 'eee', 'fff', 'ggg', 'hhh'];

/** A room with `n` people in it, the first of whom opened it. */
function gather(n, net = {}, opts = {}) {
  const hub = new Hub(net);
  const phones = [new Phone(hub, IDS[0], { fresh: true, seed: 5, ...opts })];
  run(hub, phones, 0.5);
  for (let i = 1; i < n; i++) {
    phones.push(new Phone(hub, IDS[i], { seed: 5 + i, ...opts }));
    run(hub, phones, 0.4); // one after the other, so the order of arrival is known
  }
  run(hub, phones, 1);
  return { hub, phones };
}

const falls = (p) => p.events.filter((e) => e.k === 'ko').map((e) => `${e.v}<${e.by}`).join(' ');

for (const [name, net] of [['quick', { delay: 20, jitter: 8 }], ['ordinary', { delay: 60, jitter: 20, loss: 0.02 }], ['slow', { delay: 130, jitter: 40, loss: 0.05 }], ['relayed', { delay: 80, jitter: 30, fastEvery: 145 }]]) {
  test(`a ${name} network: everyone sees the same round`, () => {
    ARENA_IDS.forEach((arena, k) => {
      const { hub, phones } = gather(4, { ...net, seed: 40 + k });
      const [a] = phones;
      assert.ok(phones.every((p) => p.room.host === 'aaa' && p.room.people().length === 4));
      a.room.setRules({ arena, cars: 8 });
      a.room.start();
      assert.ok(run(hub, phones, 110, () => phones.every((p) => p.room.phase === 'results')), 'the round ends for all');
      for (const p of phones) {
        assert.equal(p.round.world.phase, 2);
        assert.deepEqual(p.round.world.winners, a.round.world.winners);
        assert.equal(falls(p), falls(a), 'every fall is told once, in order');
        assert.equal(p.events.filter((e) => e.k === 'over').length, 1);
        assert.equal(p.overs, 1);
      }
      for (const p of phones.slice(1)) {
        assert.ok(part(p.stats.own, 0.5) < 0.35, `own car corrected by ${part(p.stats.own, 0.5)} at the median`);
        assert.ok(part(p.stats.own, 0.9) < 1.8, `own car corrected by ${part(p.stats.own, 0.9)} at the 90th percentile`);
      }
    });
  });
}

test('rounds follow each other, crowns are counted, and shuffling shows every arena', () => {
  const { hub, phones } = gather(3);
  const [a] = phones;
  a.room.setRules({ lives: 1 });
  const seen = [];
  phones[2].room.on('round', (r) => seen.push(r.desc.arena));
  a.room.start();
  run(hub, phones, 400, () => phones[2].rounds === 5);
  assert.equal(phones[2].rounds, 5);
  assert.equal(new Set(seen.slice(0, 4)).size, 4);
  const crowns = (p) => p.room.people().map((x) => `${x.id}:${x.crowns}`).sort().join();
  assert.equal(crowns(a), crowns(phones[2]));
});

test('the one running the room closes the page in the middle of a round', () => {
  const { hub, phones } = gather(4);
  phones[0].room.setRules({ cars: 6 });
  phones[0].room.start();
  run(hub, phones, 20);
  const before = phones[1].round;
  const tick = before.world.tick;
  const gone = phones[0].round.me;
  phones[0].room.close();
  phones.shift();
  run(hub, phones, 1.5);
  assert.ok(phones.every((p) => p.room.host === 'bbb'));
  assert.equal(phones[0].round, before, 'the round goes on in place');
  assert.ok(phones[0].round.world.tick > tick + 40);
  assert.ok(phones.every((p) => p.notes.some((n) => n.k === 'left')));
  assert.ok(run(hub, phones, 100, () => phones.every((p) => p.room.phase === 'results')));
  assert.equal(new Set(phones.map((p) => p.round.world.winners.join())).size, 1);
  assert.equal(new Set(phones.map(falls)).size, 1);
  assert.ok(phones[0].round.desc.riders[gone].owner === 'aaa');
});

test('the one running the room switches to another app and comes back', () => {
  const { hub, phones } = gather(3);
  const [a, b, c] = phones;
  a.room.start();
  run(hub, phones, 12);
  a.room.away(true);
  a.asleep = true;
  run(hub, phones, 1.2);
  assert.equal(b.room.host, 'bbb');
  assert.equal(c.room.host, 'bbb');
  run(hub, phones, 6);
  a.asleep = false;
  a.last = hub.t;
  a.nextFrame = a.nextUpdate = hub.t;
  a.room.away(false);
  run(hub, phones, 2);
  assert.equal(a.room.host, 'bbb');
  assert.ok(!a.round.leading);
  assert.ok(Math.abs(a.round.world.tick - b.round.world.tick) < 30, 'back in step');
  assert.ok(run(hub, phones, 100, () => phones.every((p) => p.room.phase === 'results')));
  assert.deepEqual(a.round.world.winners, b.round.world.winners);
});

test('the one running the room freezes without a word', () => {
  const { hub, phones } = gather(3);
  phones[0].room.start();
  run(hub, phones, 15);
  phones[0].asleep = true;
  phones[0].link.cut = true;
  run(hub, phones, 5);
  assert.equal(phones[1].room.host, 'bbb');
  assert.equal(phones[2].room.host, 'bbb');
  assert.ok(phones[2].round.world.tick > 60 * 17);
});

test('a driver who leaves is replaced by a computer driver', () => {
  const { hub, phones } = gather(2);
  phones[0].room.setRules({ cars: 2, lives: 5 });
  phones[0].room.start();
  run(hub, phones, 8);
  const i = phones[1].round.me;
  phones[1].room.close();
  phones.pop();
  run(hub, phones, 1);
  const c = phones[0].round.world.cars[i];
  const from = [c.x, c.z];
  run(hub, phones, 3);
  assert.ok(Math.hypot(c.x - from[0], c.z - from[1]) > 0.5, 'the car still drives');
});

test('a latecomer watches, then plays', () => {
  const { hub, phones } = gather(2);
  phones[0].room.setRules({ lives: 1 });
  phones[0].room.start();
  run(hub, phones, 10);
  const late = new Phone(hub, 'zzz', { seed: 77 });
  phones.push(late);
  run(hub, phones, 1.5);
  assert.equal(late.room.phase, 'round');
  assert.equal(late.round.me, -1);
  assert.ok(late.room.people()[0].watching);
  assert.ok(Math.abs(late.round.world.tick - phones[0].round.world.tick) < 25);
  assert.ok(run(hub, phones, 120, () => late.rounds === 2));
  assert.ok(late.round.me >= 0);
});

test('finding nobody, a joiner opens the room; two at once agree on one', () => {
  const hub = new Hub({ delay: 60, jitter: 20 });
  const phones = [new Phone(hub, 'mmm'), new Phone(hub, 'kkk', { seed: 2 })];
  run(hub, phones, 6);
  assert.equal(phones[0].room.host, phones[1].room.host);
  const real = new Phone(hub, 'zzz', { fresh: true, seed: 3 });
  phones.push(real);
  run(hub, phones, 2);
  assert.ok(phones.every((p) => p.room.host === 'zzz'), 'someone who really opened the room wins over those who only looked');
});

test('the one who opened the room goes off to send the link, and gets it back', () => {
  const { hub, phones } = gather(1);
  const [a] = phones;
  a.trouble('hidden');
  run(hub, phones, 5);
  const b = new Phone(hub, 'bbb', { seed: 9 });
  phones.push(b);
  run(hub, phones, 1);
  assert.equal(b.room.host, 'bbb', 'the friend runs it in the meantime');
  assert.deepEqual(b.room.people().map((p) => [p.id, p.away]), [['bbb', false], ['aaa', true]]);
  run(hub, phones, 5);
  a.better();
  run(hub, phones, 1);
  for (const p of phones) {
    assert.equal(p.room.host, 'aaa');
    assert.equal(p.room.phase, 'lobby');
    assert.equal(p.room.people().length, 2);
  }
});

test('the friend finds nobody because the first phone sleeps, and plays alone until it wakes up', () => {
  const { hub, phones } = gather(1);
  const [a] = phones;
  a.trouble('frozen');
  run(hub, phones, 9);
  const b = new Phone(hub, 'bbb', { seed: 9 });
  phones.push(b);
  run(hub, phones, 3);
  assert.equal(b.room.host, null);
  run(hub, phones, 1);
  assert.equal(b.room.host, 'bbb');
  b.room.start();
  run(hub, phones, 10);
  a.better();
  run(hub, phones, 2);
  assert.equal(a.room.host, 'bbb');
  assert.equal(a.room.phase, 'round');
  assert.equal(a.round.me, -1, 'they watch');
  assert.ok(!b.stops && b.room.phase === 'round', 'the round goes on');
  assert.ok(run(hub, phones, 110, () => a.round.me >= 0), 'and they play in the next one');
  assert.ok(phones.every((p) => p.room.host === 'aaa'));
});

test('one of three loses the connection for a while: the round of the others is not disturbed', () => {
  for (const who of [1, 2]) {
    const { hub, phones } = gather(3, { seed: who });
    const [a] = phones;
    const x = phones[who];
    a.room.setRules({ lives: 5 });
    a.room.start();
    run(hub, phones, 10);
    const rounds = phones.map((p) => p.round);
    x.trouble('offline');
    run(hub, phones, 5);
    assert.equal(x.room.host, x.id, 'they go on alone');
    assert.equal(a.room.host, 'aaa');
    x.better();
    run(hub, phones, 3);
    phones.forEach((p, i) => {
      assert.equal(p.room.host, 'aaa');
      assert.equal(p.round, rounds[i], 'the same round all along');
      assert.ok(Math.abs(p.round.world.tick - a.round.world.tick) < 30);
    });
    assert.equal(a.room.term, 1);
    assert.ok(run(hub, phones, 100, () => phones.every((p) => p.room.phase === 'results')));
    assert.equal(new Set(phones.map((p) => p.round.world.winners.join())).size, 1);
  }
});

test('the one running a room of two loses the connection and goes on leading', () => {
  const { hub, phones } = gather(2);
  const [a, b] = phones;
  a.room.setRules({ lives: 5 });
  a.room.start();
  run(hub, phones, 10);
  a.trouble('offline');
  run(hub, phones, 5);
  assert.deepEqual(phones.map((p) => p.room.host), ['aaa', 'bbb']);
  a.better();
  run(hub, phones, 3);
  assert.deepEqual(phones.map((p) => p.room.host), ['aaa', 'aaa']);
  assert.ok(Math.abs(b.round.world.tick - a.round.world.tick) < 30);
  assert.ok(b.round.world.cars.every((c, i) => !c.alive || Math.hypot(c.x - a.round.world.cars[i].x, c.z - a.round.world.cars[i].z) < 4));
});

test('a round that only one device knew about ends without a result when the others are back', () => {
  const { hub, phones } = gather(3);
  const [a, b] = phones;
  a.trouble('offline');
  run(hub, phones, 8);
  assert.equal(b.room.host, 'bbb');
  a.room.start();
  run(hub, phones, 5);
  a.better();
  run(hub, phones, 1);
  assert.equal(a.stops, 1);
  assert.equal(a.round, null);
  assert.ok(phones.every((p) => p.room.phase === 'lobby' && p.room.host === 'aaa'));
  a.room.start();
  run(hub, phones, 5);
  assert.ok(phones.every((p) => p.round?.me >= 0));
});

test('eight people with long names fit in a message', () => {
  const hub = new Hub();
  const phones = IDS.map((id, i) => new Phone(hub, id + '0123456789abcdef', { fresh: !i, seed: i + 1, name: 'WWWWWWWWWWWW' }));
  run(hub, phones, 2);
  phones[0].room.setRules({ lives: 5, arena: 'ship' });
  phones[0].room.start();
  run(hub, phones, 100, () => phones[0].room.phase === 'results');
  assert.ok(hub.biggest < 3400, `${hub.biggest} bytes`);
});

test('a tap that arrives in one piece still counts, and a late press keeps its charge', () => {
  const hand = { x: 0, z: 0, h: 0, n: 0, late: 0 };
  const list = [{ n: 1, t: 10, x: 0, z: 1, h: 1 }, { n: 2, t: 12, x: 0, z: 1, h: 0 }];
  let i = play(list, 0, hand, 20);
  assert.deepEqual([i, hand.h], [1, 1]);
  const car = { hold: 1, charge: 0.02, power: 0 };
  i = play(list, i, hand, 21, car, { chargeS: 1 });
  assert.deepEqual([i, hand.h], [2, 0]);
  assert.ok(Math.abs(car.charge - (0.02 + 1 / 60)) < 1e-9);
});

test('names are cleaned', () => {
  assert.equal(cleanName('  Zoë  <b>x</b>\u202e '), 'Zoë bxb');
  assert.equal(cleanName('WWWWWWWWWWWWWWWW'), 'WWWWWWWWWWWW');
  assert.equal(cleanName('\u0000'), 'Player');
  assert.equal(cleanName(null), 'Player');
});

test('nonsense from others is ignored', () => {
  const { hub, phones } = gather(2);
  phones[0].room.start();
  run(hub, phones, 5);
  const world = JSON.stringify(phones[1].round.world.cars[0]);
  const bad = [undefined, null, 0, 'x', [], {}, [1], [NaN], { t: 5 }, { t: 1e9, r: [0, 3, 8, 1], x: 0, p: 1, c: -1, o: [], g: [1, 2, 3] }, Array(500).fill(1), [[[]]], { n: {}, b: 99, a: 'x', v: 'y' }];
  for (const v of bad) {
    for (const read of [readMe, readHost, readIn, (x) => readSnap(x, 8)]) assert.doesNotThrow(() => read(v));
    for (const key of ['me', 'host', 'snap', 'in', 'other']) assert.doesNotThrow(() => phones[1].room.field(key === 'snap' ? 'aaa' : 'stranger', key, v));
  }
  assert.equal(JSON.stringify(phones[1].round.world.cars[0]), world);
  const good = phones[0].round.snapshot();
  for (let i = 0; i < 400; i++) {
    const s = JSON.parse(JSON.stringify(good));
    let at = s;
    for (let d = 0; d < 1 + (i % 3) && Array.isArray(at[(i * 7) % at.length]); d++) at = at[(i * 7) % at.length];
    at[(i * 13) % Math.max(1, at.length)] = bad[i % bad.length];
    s[1] = 1e5 + i;
    assert.doesNotThrow(() => {
      phones[1].round.hear(s);
      phones[1].round.tick(phones[1].drive);
    });
  }
});

test('the room state survives writing and reading', () => {
  const { phones } = gather(2);
  phones[0].room.start();
  const back = readHost(JSON.parse(JSON.stringify(writeHost(phones[0].room))));
  assert.deepEqual(back.desc, phones[0].room.desc);
  assert.deepEqual(back.rules, phones[0].room.rules);
  assert.equal(readHost({ ...writeHost(phones[0].room), p: 7 }), null);
  const list = [{ n: 4, t: 100, x: 0.5, z: -1, h: 1 }, { n: 5, t: 103, x: 0, z: 0, h: 0 }];
  assert.deepEqual(readIn(writeIn(9, 110, list)), { round: 9, tick: 110, list });
});
