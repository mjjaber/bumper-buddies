// Plays rounds with nobody but bots and prints how they went.
//   node tools/stats.mjs [rounds] [level] [arena]
import { createWorld, step, results, HOW, leftIn } from '../js/sim/world.js';
import { makeBrain, think } from '../js/sim/bots.js';
import { ARENA_IDS } from '../js/sim/arenas.js';
import { GO, HZ, END, BUDDIES, T } from '../js/sim/config.js';

// Try other numbers without editing the config: BB='{"dashMax":20}' node tools/stats.mjs
Object.assign(T, JSON.parse(process.env.BB || '{}'));

const rounds = +process.argv[2] || 200;
const level = process.argv[3] || 'normal';
const only = process.argv[4];
const sizes = (process.argv[5] || '2,4,8').split(',').map(Number);
const brief = process.env.BRIEF;

export function play(arena, n, seed, level) {
  const w = createWorld({ arena, seed, riders: Array.from({ length: n }, (_, i) => ({ name: BUDDIES[i].name, buddy: i, bot: true })) });
  const brains = w.cars.map((c, i) => makeBrain(seed * 31 + i * 977, level));
  const ev = [];
  const count = {};
  const alive = [];
  while (w.phase < 2 && w.tick < END + 10) {
    for (let i = 0; i < n; i++) think(w, i, brains[i]);
    step(w, ev);
    for (const e of ev) count[e.k] = (count[e.k] || 0) + 1;
    ev.length = 0;
    if (w.tick >= GO && (w.tick - GO) % (10 * HZ) === 0) alive.push(leftIn(w));
    for (const c of w.cars) if (!Number.isFinite(c.x + c.z + c.vx + c.vz + c.a + c.y)) throw new Error(`NaN in ${arena} seed ${seed}`);
  }
  return { w, count, alive, secs: (w.tick - GO) / HZ };
}

if (process.argv[1].endsWith('stats.mjs')) {
  for (const arena of only ? [only] : ARENA_IDS) {
    for (const n of sizes) {
      const secs = [];
      const how = [0, 0, 0, 0];
      const curve = [];
      let timeouts = 0;
      let first = 0;
      const c = {};
      const t0 = performance.now();
      let tickCount = 0;
      for (let s = 1; s <= rounds; s++) {
        const r = play(arena, n, s * 7919, level);
        secs.push(r.secs);
        tickCount += r.w.tick;
        if (r.w.tick >= END) timeouts++;
        for (const k of r.w.kos) how[k.how]++;
        if (r.w.kos[0]) first += (r.w.kos[0].t - GO) / HZ;
        for (const k in r.count) c[k] = (c[k] || 0) + r.count[k];
        for (let i = 0; i < 9; i++) curve[i] = (curve[i] || 0) + (r.alive[i] ?? 1);
        results(r.w);
      }
      secs.sort((a, b) => a - b);
      const tot = how.reduce((a, b) => a + b, 0) || 1;
      const pc = (v) => Math.round((v / tot) * 100) + '%';
      const per = (k) => ((c[k] || 0) / rounds).toFixed(1);
      if (brief) {
        console.log(`${brief} ${arena} n=${n} p10/50/90 ${[0.1, 0.5, 0.9].map((p) => secs[Math.floor(p * (secs.length - 1))].toFixed(0)).join('/')} first ${(first / rounds).toFixed(0)}s alive ${curve.map((v) => (v / rounds).toFixed(1)).join(' ')} self ${pc(how[1] + how[3])} floor ${pc(how[2])} to ${Math.round((timeouts / rounds) * 100)}%`);
        continue;
      }
      console.log(
        `${arena.padEnd(6)} n=${n} len p10/50/90 ${[0.1, 0.5, 0.9].map((p) => secs[Math.floor(p * (secs.length - 1))].toFixed(0)).join('/')}s  timeouts ${Math.round((timeouts / rounds) * 100)}%  first out ${(first / rounds).toFixed(0)}s  ` +
          `knocked ${pc(how[HOW.KNOCKED])} drove ${pc(how[HOW.DROVE])} floor ${pc(how[HOW.FLOOR])} boosted ${pc(how[HOW.BOOSTED])}  | per round: boosts ${per('boost')} bumps ${per('bump')} picks ${per('pick')} saves ${per('save')} boom ${per('boom')}\n` +
          `       alive each 10s: ${curve.map((v) => (v / rounds).toFixed(1)).join(' ')}   ${((performance.now() - t0) * 1000 / tickCount).toFixed(0)}us/tick`,
      );
    }
  }
}
