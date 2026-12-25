import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, step, setInput, pack, unpack, results, isDone, callIt, givePower, HOW } from '../js/sim/world.js';
import { makeBrain, think } from '../js/sim/bots.js';
import { ARENA_IDS, buildArena, envAt, groundAt, makeEnv, tileLocal } from '../js/sim/arenas.js';
import { AFTER, BUDDIES, END, GO, HZ, P, T } from '../js/sim/config.js';

const riders = (n, bot = true) => BUDDIES.slice(0, n).map((b, i) => ({ name: b.name, buddy: i, bot }));

function round(arena, seed, n, { level = 'normal', each } = {}) {
  const w = createWorld({ arena, seed, riders: riders(n) });
  const brains = w.cars.map((c, i) => makeBrain(seed * 31 + i, level));
  const seen = [];
  while (!isDone(w) && w.tick < END + AFTER) {
    brains.forEach((b, i) => think(w, i, b));
    const ev = [];
    step(w, ev);
    seen.push(...ev.map((e) => ({ ...e, at: w.tick })));
    each?.(w, ev);
  }
  return { w, seen };
}

for (const arena of ARENA_IDS) {
  test(`${arena}: rounds run to an end that adds up`, () => {
    for (const n of [2, 3, 5, 8]) {
      for (let seed = 1; seed <= 6; seed++) {
        const { w, seen } = round(arena, seed, n, {
          each(w) {
            for (const c of w.cars) for (const k of ['x', 'y', 'z', 'vx', 'vz', 'a', 'charge', 'size']) assert.ok(Number.isFinite(c[k]), `${k} is ${c[k]}`);
          },
        });
        assert.equal(w.phase, 2);
        assert.ok(w.winners.length >= 1);
        const kos = seen.filter((e) => e.k === 'ko');
        assert.equal(kos.length, w.kos.length);
        for (const c of w.cars) {
          assert.equal(c.lives, T.lives - w.kos.filter((k) => k.v === c.i).length);
          assert.equal(c.kos, w.kos.filter((k) => k.by === c.i).length);
        }
        assert.ok(w.kos.every((k) => k.by !== k.v), 'nobody is credited with their own fall');
        assert.ok(w.overAt <= END);
        const rows = results(w);
        assert.equal(rows.length, n);
        assert.ok(rows[0].won && rows[0].place === 1);
        assert.deepEqual([...new Set(rows.map((r) => r.i))].length, n);
      }
    }
  });
}

test('the same seed and the same hands give the same round', () => {
  const a = round('ship', 9, 6).w;
  const b = round('ship', 9, 6).w;
  assert.deepEqual(pack(a), pack(b));
});

test('a packed round picks up where it left off', () => {
  for (const arena of ARENA_IDS) {
    const w = createWorld({ arena, seed: 4, riders: riders(8) });
    const brains = w.cars.map((c, i) => makeBrain(i + 1, 'hard'));
    const run = (w, ticks) => {
      for (let k = 0; k < ticks; k++) step(w);
    };
    for (let k = 0; k < GO + 14 * HZ; k++) {
      brains.forEach((b, i) => think(w, i, b));
      step(w);
    }
    const copy = createWorld({ arena, seed: 4, riders: riders(8) });
    const text = JSON.stringify(pack(w));
    assert.ok(text.length < 2200, `${text.length} bytes`);
    assert.ok(unpack(copy, JSON.parse(text)));
    run(w, 20);
    run(copy, 20);
    w.cars.forEach((c, i) => {
      assert.equal(copy.cars[i].alive, c.alive);
      assert.equal(copy.cars[i].lives, c.lives);
      if (c.alive) assert.ok(Math.hypot(copy.cars[i].x - c.x, copy.cars[i].z - c.z) < 0.25, `${arena} car ${i} is ${Math.hypot(copy.cars[i].x - c.x, copy.cars[i].z - c.z)} off`);
    });
  }
});

test('malformed rounds are refused and change nothing', () => {
  const w = round('rink', 2, 4).w;
  const before = JSON.stringify(pack(w));
  const good = JSON.parse(before);
  const bad = [null, [], 'x', good.slice(0, 8), good.map((v, i) => (i === 0 ? 'a' : v)), good.map((v, i) => (i === 7 ? v.slice(1) : v)), good.map((v, i) => (i === 6 ? [99] : v)), good.map((v, i) => (i === 9 ? [[1, 77, 0, 0, 0]] : v))];
  for (const b of bad) assert.equal(unpack(w, b), false);
  assert.equal(JSON.stringify(pack(w)), before);
});

test('every tile of every floor is found at its own middle, and all but the last few fall in time', () => {
  for (const arena of ARENA_IDS) {
    for (let n = 2; n <= 8; n++) {
      const A = buildArena(arena, 11 + n, n);
      for (const t of A.tiles) assert.equal(tileLocal(A, t.x, t.z), t.i);
      const stay = A.tiles.filter((t) => t.fall > END).length;
      assert.ok(stay >= 1 && stay <= 6, `${arena} keeps ${stay}`);
      assert.ok(Math.min(...A.tiles.map((t) => t.fall)) > GO + 15 * HZ, 'the floor holds for the first quarter of a minute');
      assert.ok(groundAt(A, 0, 0, END) >= 0, 'the middle never falls');
    }
  }
});

test('nobody starts over a hole, inside something solid or on top of each other', () => {
  for (const arena of ARENA_IDS) {
    for (let n = 2; n <= 8; n++) {
      for (let seed = 1; seed < 20; seed++) {
        const w = createWorld({ arena, seed, riders: riders(n) });
        for (const c of w.cars) {
          assert.ok(groundAt(w.A, c.x, c.z, GO) >= 0);
          for (const s of w.A.statics) assert.ok(Math.hypot(c.x - s.x, c.z - s.z) > s.r + 1, `${arena} n=${n} seed=${seed}: inside a ${s.kind}`);
          for (const b of w.bodies) if (!b.r) assert.ok(Math.abs(c.x - b.x) > b.hx + 0.9 || Math.abs(c.z - b.z) > b.hz + 0.9, `${arena} n=${n} seed=${seed}: inside a container`);
          for (const o of w.cars) if (o !== c) assert.ok(Math.hypot(c.x - o.x, c.z - o.z) > 2.2);
        }
      }
    }
  }
});

function pair(gap = 5, arena = 'roof') {
  const w = createWorld({ arena, seed: 1, riders: riders(2, false) });
  w.A.statics.length = 0;
  w.A.gusts.length = 0;
  while (w.tick < GO) step(w);
  Object.assign(w.cars[0], { x: 0, z: gap / 2, a: Math.PI, vx: 0, vz: 0 });
  Object.assign(w.cars[1], { x: 0, z: -gap / 2, a: 0, vx: 0, vz: 0 });
  return w;
}

test('a charged boost throws the other car, and the attacker gets the credit', () => {
  const w = pair(5);
  const ev = [];
  for (let k = 0; k < 60; k++) {
    setInput(w, 0, 0, 0, k < 55);
    step(w, ev);
  }
  for (let k = 0; k < 240; k++) step(w, ev);
  const boost = ev.find((e) => e.k === 'boost');
  assert.ok(boost.q > 0.95);
  const hit = ev.find((e) => e.k === 'bump');
  assert.ok(hit.ram && hit.hurt === 1 && hit.s > 10);
  const ko = ev.find((e) => e.k === 'ko');
  if (ko) assert.deepEqual([ko.v, ko.by, ko.how], [1, 0, HOW.KNOCKED]);
  assert.ok(ko || Math.hypot(w.cars[1].x, w.cars[1].z) > 4);
});

test('missing everybody at full charge is your own fault', () => {
  const w = pair(5);
  w.cars[1].x = 6;
  w.cars[0].z = -5;
  const ev = [];
  for (let k = 0; k < 300 && !ev.some((e) => e.k === 'ko'); k++) {
    setInput(w, 0, 0, -1, k < 55);
    step(w, ev);
  }
  const ko = ev.find((e) => e.k === 'ko');
  assert.deepEqual([ko.v, ko.by, ko.how], [0, -1, HOW.BOOSTED]);
});

test('a jelly sends the shove back', () => {
  const w = pair(5);
  givePower(w, w.cars[1], P.SPRING);
  const ev = [];
  for (let k = 0; k < 90; k++) {
    setInput(w, 0, 0, 0, k < 50);
    step(w, ev);
  }
  const hit = ev.find((e) => e.k === 'bump');
  assert.equal(hit.sprung, 1);
  assert.equal(hit.hurt, 0);
  assert.equal(w.cars[1].power, P.NONE);
});

test('the hot potato goes from hand to hand and off', () => {
  const w = pair(3);
  givePower(w, w.cars[0], P.BOMB);
  const ev = [];
  for (let k = 0; k < 40; k++) {
    setInput(w, 0, 0, -1, false);
    step(w, ev);
  }
  assert.ok(ev.some((e) => e.k === 'pass' && e.from === 0 && e.to === 1));
  assert.equal(w.cars[0].bomb, 0);
  for (let k = 0; k < T.bombS * HZ; k++) {
    setInput(w, 0, 0, 1, false);
    step(w, ev);
  }
  assert.ok(ev.some((e) => e.k === 'boom'));
});

test('wind only blows on the roof, the deck only tilts on the ship, only the table turns', () => {
  const most = {};
  for (const arena of ARENA_IDS) {
    const A = buildArena(arena, 3, 8);
    const env = makeEnv();
    most[arena] = { pull: 0, turn: 0 };
    for (let k = 0; k < END; k++) {
      envAt(A, k, env);
      most[arena].pull = Math.max(most[arena].pull, Math.hypot(env.ax, env.az));
      most[arena].turn = Math.max(most[arena].turn, Math.abs(env.omega));
    }
  }
  assert.ok(most.roof.pull > 10 && most.ship.pull > 7);
  assert.deepEqual([most.rink, most.table.pull], [{ pull: 0, turn: 0 }, 0]);
  assert.ok(most.table.turn > 0.6);
});

test('a round can be called early', () => {
  const w = createWorld({ arena: 'rink', seed: 5, riders: riders(4) });
  while (w.tick < GO + 60) step(w);
  callIt(w);
  const ev = [];
  step(w, ev);
  assert.equal(w.phase, 2);
  assert.ok(ev.some((e) => e.k === 'over'));
});
