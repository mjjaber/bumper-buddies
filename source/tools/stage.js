// Drives the bare stage page. The screenshot tool steers it through window.__bb.
import { Stage } from '../js/view/stage.js';
import { LocalRound } from '../js/round.js';
import { BUDDIES, HZ, DT, GO, P } from '../js/sim/config.js';
import { givePower, isDone } from '../js/sim/world.js';

// Name tags and shouted words are painted on canvases, which need the fonts first.
await Promise.all([document.fonts.load('40px Chango'), document.fonts.load('700 40px Rubik')]);

const q = new URLSearchParams(location.search);
const stage = new Stage(document.getElementById('view'));
addEventListener('resize', () => stage.resize());
const still = (seat, out) => {
  out.x = out.z = 0;
  out.held = false;
};

const b = (window.__bb = {
  stage, HZ, GO, P, freeze: false, round: null, events: [],
  start({ arena = 'rink', n = 8, seed = 3, people = 0, lives, level } = {}) {
    const riders = Array.from({ length: n }, (_, i) => ({ name: BUDDIES[i].name, buddy: i, bot: i >= people }));
    b.round = new LocalRound({ arena, seed, riders, lives, level, seats: Array.from({ length: people }, (_, i) => i) });
    stage.load(b.round.world, { me: people ? b.round.seats : [0] });
  },
  /** Runs the round on to `at` seconds after GO, feeding events and drawing the last stretch. */
  to(at, watch = 1.6) {
    const end = GO + Math.round(at * HZ);
    const w = b.round.world;
    while (w.tick < end) {
      const ev = b.round.tick(still);
      if (end - w.tick > watch * HZ) continue;
      for (const e of ev) stage.event(e);
      stage.draw(w, 1, 1 / HZ, false);
    }
    stage.snap = true;
    stage.draw(w, 1, 1 / HZ);
  },
  /** Give car `i` a power by name, for looking at it. */
  give(i, name) {
    const ev = [];
    givePower(b.round.world, b.round.world.cars[i], P[name.toUpperCase()], ev);
    for (const e of ev) stage.event(e);
  },
});

const opts = { arena: q.get('arena') || 'rink', n: +(q.get('n') || 8), seed: +(q.get('seed') || 3), people: +(q.get('people') || 0) };
b.start(opts);
if (q.get('mode')) stage.mode = q.get('mode');

let last = 0;
let acc = 0;
requestAnimationFrame(function frame(now) {
  requestAnimationFrame(frame);
  if (b.freeze) return;
  const dt = Math.min(0.1, (now - last) / 1000 || 0);
  last = now;
  acc += dt;
  while (acc >= DT) {
    acc -= DT;
    for (const e of b.round.tick(still)) stage.event(e);
  }
  stage.draw(b.round.world, acc / DT, dt);
  if (isDone(b.round.world)) b.start({ ...opts, seed: (Math.random() * 1e6) | 0 });
});
