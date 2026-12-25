// Every sound that is not music, as recipes. Think rubber, tin and wood: a toy box, never a crash.
//
//   make(k)   the samples. `takes` says how many versions there are, so that repeats differ.
//             The ones that take longest stop for breath (yield), see render.js
//   tune(k)   instead of make: a few bars of music for band.js to play
//   loud      how loud it should seem, in decibels; render.js brings it there
//   loop      goes round and round
//   tuned     has a melody, so its pitch may only change along with the music
// Whatever has a pitch keeps to the notes C D E G A, which fit every tune in songs.js.
//
// Some sounds have to match what is seen: a new snack lands after 0.24 s, one that is picked up
// is in the mouth after 0.2 s, a new puck lands after 0.32 s (see js/view/items.js).

import {
  RATE, silence, tone, noise, filter, ring, timbre, hit, held, line, glide, mix, squash, trim, room, seamless, rand, hz,
} from './synth.js';
import { kick, snare, crash, block, glock, trumpet, tambourine } from './instruments.js';

const TAU = Math.PI * 2;
const [G3, C4, D4, E4, G4, C5, D5, E5, G5, A5, C6, D6, E6, G6, A6] = [55, 60, 62, 64, 67, 72, 74, 76, 79, 81, 84, 86, 88, 91, 93].map(hz);

const BUZZ = timbre((n) => 1 / n);
const ROUND = timbre([1, 0.4, 0.16, 0.08]);
const HOLLOW = timbre([1, 0.04, 0.3, 0.02, 0.1]);
// Deep sounds need overtones, or a phone's speaker leaves nothing of them.
const DEEP = timbre([1, 0.75, 0.6, 0.45, 0.32, 0.22, 0.14, 0.08]);

// ---------------------------------------------------------------- things sounds are made of

/** Rubber on a polished floor. */
function squeak(out, at, dur, from, to, amp, seed = 1) {
  const s = silence(dur);
  const r = rand(seed);
  const slip = Array.from({ length: 16 }, () => 1 + (r() - 0.5) * 0.08);
  const f = glide([0, from], [dur * 0.4, to], [dur, to * 0.8]);
  tone(s, { freq: (t) => f(t) * slip[(t * 110) & 15], amp: held(dur * 0.15, dur * 0.5, dur * 0.45), wave: BUZZ });
  filter(s, { cut: (t) => f(t) * 1.8, q: 1.3 });
  return mix(out, s, at, amp);
}

/** A spring let go: "boi-oi-oing". `f` is where it settles. */
function boing(out, at, dur, f, amp, rate = 11) {
  const s = silence(dur);
  const wag = (t) => Math.sin(TAU * rate * t * (1 + t * 0.35)) * Math.exp((-t * 2.6) / dur);
  tone(s, { freq: (t) => f * (0.86 + 0.2 * Math.min(1, (t * 2) / dur)) * (1 + 0.17 * wag(t)), amp: hit(0.003, dur * 0.3), wave: BUZZ });
  filter(s, { kind: 'low', cut: (t) => f * (4.2 + 3 * wag(t)) * Math.exp((-t * 0.7) / dur), q: 3.4 });
  return mix(out, trim(s, 0, dur * 0.2), at, amp);
}

/** Things scattered over time: calls make(seconds, random) about `rate` times a second. */
function scatter(seed, from, to, rate, make) {
  const r = rand(seed);
  for (let t = from; ; ) {
    t -= Math.log(1 - r() * 0.999) / (typeof rate === 'function' ? rate(t) : rate);
    if (t >= to) return;
    make(t, r);
  }
}

/** Water: drops and bubbles, each one a tiny rising chirp. */
function bubbles(out, seed, from, to, rate, low, high, amp) {
  scatter(seed, from, to, rate, (t, r) => {
    const f = low * Math.pow(high / low, r());
    const d = 0.018 + r() * 0.05;
    tone(out, { at: t, dur: d * 1.6, freq: glide([0, f], [d, f * (1.3 + r() * 0.7)]), amp: held(0.003, d * 0.3, d, amp * (0.4 + r() * 0.6)) });
  });
  return out;
}

/** Sizzles and sparks. */
function crackle(out, seed, from, to, rate, cut, amp) {
  scatter(seed, from, to, rate, (t, r) => {
    const bit = { cut: cut * (0.7 + r() * 0.8), amp: hit(0.0005, 0.002 + r() * 0.002, amp * (0.3 + r())), seed: 1 + ((r() * 1e6) | 0) };
    noise(out, { at: t, dur: 0.012, q: 1.6, ...bit });
  });
  return out;
}

/** A trombone behind a rubber plunger: one "wah". */
function wah(out, at, dur, f, amp, sad = 0) {
  const s = silence(dur + 0.1);
  const slide = (t) => 1 - 0.06 * Math.exp(-t / 0.03) - sad * 0.05 * Math.max(0, t / dur - 0.35);
  const shake = (t) => 1 + sad * 0.022 * Math.sin(TAU * 5.4 * t) * Math.min(1, t * 2.5);
  tone(s, { freq: (t) => f * slide(t) * shake(t), amp: held(0.03, dur * 0.8, dur * 0.3), wave: BUZZ });
  filter(s, { kind: 'low', cut: glide([0, 380], [Math.min(0.11, dur * 0.4), 1700], [dur, 460]), q: 2.6 });
  return mix(out, s, at, amp);
}

/** Picked up, then eaten in a few crunchy bites. */
function eat(out, bites = 2) {
  tone(out, { dur: 0.12, freq: glide([0, C5], [0.08, C6]), amp: hit(0.005, 0.032, 0.5), wave: ROUND });
  for (let b = 0; b < bites; b++) {
    const at = 0.18 + b * 0.105;
    noise(out, { at, dur: 0.075, cut: glide([0, 1900], [0.07, 900]), q: 1, amp: hit(0.002, 0.02, 0.9), seed: 5 + b });
    crackle(out, 40 + b, at, at + 0.055, 260, 2600, 0.55);
    tone(out, { at: at + 0.004, dur: 0.09, freq: glide([0, 210], [0.08, 150]), amp: hit(0.006, 0.03, 0.55), wave: ROUND });
  }
  return out;
}

/** Bells, one after the other. */
const bells = (out, at, list, gap, amp) => list.forEach((f, i) => mix(out, glock(f), at + i * gap, amp));

// ---------------------------------------------------------------- the recipes

export const EFFECTS = {
  // Bumps: a soft boink, a solid thunk that squeaks, a huge wham.
  boink: { loud: -14, takes: 3, make(k) {
    const f = [G3, 233, C4][k];
    const out = silence(0.26);
    tone(out, { freq: glide([0, f * 0.8], [0.02, f * 1.55], [0.08, f], [0.26, f * 1.15]), amp: hit(0.002, 0.052), wave: BUZZ });
    filter(out, { kind: 'low', cut: glide([0, 480], [0.032, 2100], [0.13, 640]), q: 3 });
    tone(out, { freq: glide([0, 190], [0.05, 105]), amp: hit(0.002, 0.03, 0.8) });
    return trim(out);
  } },
  thunk: { loud: -9.5, takes: 3, make(k) {
    const out = silence(0.34);
    const f = [1, 1.09, 0.93][k];
    tone(out, { freq: glide([0, 270 * f], [0.025, 165 * f], [0.12, 104 * f]), amp: hit(0.0015, 0.052), wave: DEEP });
    ring(out, { up: f, modes: [[330, 0.55, 0.034], [545, 0.5, 0.026], [890, 0.3, 0.015]] });
    noise(out, { dur: 0.05, kind: 'low', cut: 1700, amp: hit(0.0008, 0.011, 0.9), seed: 3 + k });
    squash(out, 1.7);
    squeak(out, 0.035, 0.12, 640 * f, [1010, 1180, 900][k], 0.34, 7 + k);
    return trim(out);
  } },
  wham: { loud: -5, takes: 2, make(k) {
    const out = silence(1.05);
    const f = [1, 0.9][k];
    tone(out, { freq: glide([0, 280 * f], [0.03, 160 * f], [0.3, 62 * f]), amp: hit(0.002, 0.14), wave: DEEP });
    noise(out, { dur: 0.5, kind: 'low', cut: glide([0, 5200], [0.06, 1900], [0.4, 300]), amp: hit(0.001, 0.085, 1.1), seed: 13 + k });
    ring(out, { up: f, modes: [[331, 0.6, 0.1], [547, 0.55, 0.08], [863, 0.36, 0.055], [1290, 0.18, 0.035]] });
    squash(out, 2.4);
    boing(out, 0.05, 0.7, 118 * f, 0.36, 12);
    squeak(out, 0.09, 0.16, 520, 960 * f, 0.16, 17 + k);
    return trim(room(out, 0.3, { d: 0.5, shade: 0.6 }), 0.0005, 0.15);
  } },
  boing: { loud: -6, takes: 2, make(k) {
    const out = silence(1.1);
    boing(out, 0, 1, [147, 131][k], 1, [9.5, 8][k]);
    tone(out, { dur: 0.2, freq: glide([0, 160], [0.1, 420]), amp: hit(0.004, 0.05, 0.5), wave: ROUND });
    return trim(room(out, 0.2, { d: 0.5 }), 0.0005, 0.1);
  } },

  // A boost: how much was saved up decides between a fwip, a whoosh and a proper launch.
  fwip: { loud: -15, takes: 2, make(k) {
    const out = silence(0.24);
    noise(out, { cut: glide([0, 700], [0.07, 3400], [0.2, 1700]), q: 1.2, amp: hit(0.022, 0.045), seed: 3 + k });
    tone(out, { freq: glide([0, 300], [0.09, 880 + k * 90]), amp: hit(0.008, 0.04, 0.4), wave: ROUND });
    return trim(out);
  } },
  whoosh: { loud: -12, takes: 2, make(k) {
    const out = silence(0.5);
    tone(out, { dur: 0.45, freq: glide([0, 120], [0.13, 370 + k * 30], [0.45, 210]), amp: held(0.02, 0.1, 0.32, 0.6), wave: BUZZ });
    filter(out, { kind: 'low', cut: glide([0, 500], [0.12, 1500], [0.45, 420]), q: 1.6 });
    noise(out, { cut: glide([0, 400], [0.12, 2300], [0.45, 700]), q: 1.1, amp: held(0.05, 0.12, 0.34, 0.9), seed: 5 + k });
    return trim(out, 0.001, 0.05);
  } },
  launch: { loud: -8.5, takes: 2, make(k) {
    const out = silence(0.85);
    for (const d of [1, 1.013]) {
      tone(out, { dur: 0.75, freq: glide([0, 98 * d], [0.16, 440 * d], [0.75, 196 * d]), amp: held(0.015, 0.16, 0.55, 0.5), wave: BUZZ });
    }
    filter(out, { kind: 'low', cut: glide([0, 600], [0.14, 2600], [0.75, 380]), q: 2.2 });
    noise(out, { cut: glide([0, 350], [0.14, 2900], [0.8, 500]), q: 0.9, amp: held(0.04, 0.18, 0.6), seed: 9 + k });
    tone(out, { dur: 0.2, freq: glide([0, 240], [0.09, 88]), amp: hit(0.002, 0.05, 0.9) });
    return trim(room(out, 0.15, { d: 0.4 }), 0.001, 0.1);
  } },
  full: { loud: -17, tuned: true, make() {
    const out = silence(0.7);
    bells(out, 0, [E6, A6], 0.035, 0.6);
    return trim(out, 0, 0.2);
  } },

  // Countdown on the horns, with a drum that hurries the last one along. No thirds, because the
  // tune that starts together with the last horn may be a cheerful or a gloomy one.
  count: { loud: -9, takes: 3, tuned: true, make(k) {
    const out = silence(1);
    for (const [f, g] of [[G3, 0.6], [D4, 0.5], [G4, 0.8]]) mix(out, trumpet(f, 0.24), 0, g);
    mix(out, kick(), 0, 0.9);
    mix(out, tambourine(k), 0, 0.4);
    if (k < 2) mix(out, block(G5), 0.5, 0.18);
    else for (let i = 0; i < 8; i++) mix(out, snare(i % 3), 0.5 + i * 0.0625, 0.07 + i * 0.035);
    return trim(room(out, 0.25, { d: 0.6 }), 0, 0.05);
  } },
  go: { loud: -5.5, tuned: true, *make() {
    const out = silence(1.5);
    for (const [f, g] of [[D4, 0.5], [G4, 0.5], [D5, 0.5], [G5, 0.7]]) {
      mix(out, trumpet(f, 0.62), 0, g);
      yield;
    }
    mix(out, kick(), 0, 1.2);
    mix(out, crash(0), 0, 0.45);
    yield;
    bells(out, 0.05, [D6, G6, A6, D6 * 2], 0.045, 0.22);
    return trim(room(out, 0.3, { d: 0.9 }), 0, 0.3);
  } },

  // Driving into the scenery.
  vent: { loud: -10, takes: 2, make(k) {
    const out = silence(0.8);
    const f = [1, 1.12][k];
    ring(out, { up: f, modes: [[147, 0.5, 0.14], [233, 0.7, 0.12], [371, 0.8, 0.1], [566, 0.6, 0.07], [838, 0.4, 0.05], [1270, 0.2, 0.03]] });
    noise(out, { dur: 0.04, kind: 'low', cut: 2400, amp: hit(0.0008, 0.008, 1.2), seed: 3 + k });
    // Thin sheet metal wobbles after a knock.
    for (let i = 0; i < out.length; i++) out[i] *= 1 + 0.35 * Math.sin((TAU * 17 * i) / RATE);
    return trim(room(squash(out, 1.3), 0.2, { d: 0.4 }), 0, 0.1);
  } },
  crate: { loud: -8, takes: 2, make(k) {
    const out = silence(1.2);
    const f = [1, 0.92][k];
    const modes = [[92, 0.6, 0.18], [138, 0.7, 0.2], [219, 0.7, 0.17], [347, 0.7, 0.15], [502, 0.6, 0.11], [771, 0.4, 0.07], [1180, 0.2, 0.04]];
    ring(out, { up: f, modes });
    noise(out, { dur: 0.1, kind: 'low', cut: 1500, amp: hit(0.001, 0.02, 1.4), seed: 5 + k });
    return trim(room(squash(out, 2), 0.35, { d: 0.8, shade: 0.6 }), 0, 0.2);
  } },
  teapot: { loud: -12, takes: 2, make(k) {
    const out = silence(0.55);
    const f = [1, 1.06][k];
    ring(out, { up: f, modes: [[930, 0.8, 0.07], [1710, 0.5, 0.05], [2630, 0.3, 0.035], [3900, 0.14, 0.02]] });
    // The lid jumps and settles.
    [0.085, 0.15, 0.198, 0.232, 0.256].forEach((at, i) => ring(out, { at, up: f, modes: [[2240, 0.34, 0.02], [3380, 0.18, 0.012]], amp: 0.8 - i * 0.14 }));
    tone(out, { dur: 0.1, freq: glide([0, 240], [0.05, 130]), amp: hit(0.001, 0.025, 0.8) });
    return trim(out, 0, 0.05);
  } },
  bowl: { loud: -12, takes: 2, make(k) {
    const out = silence(0.8);
    const f = [1, 0.94][k];
    ring(out, { up: f, modes: [[784, 0.9, 0.16], [787.5, 0.5, 0.17], [2050, 0.35, 0.07], [3620, 0.16, 0.03]] });
    noise(out, { dur: 0.02, cut: 2600, amp: hit(0.0005, 0.003, 0.5), seed: 7 + k });
    bubbles(out, 9 + k, 0.06, 0.3, 24, 500, 900, 0.16);
    return trim(out, 0, 0.1);
  } },
  pot: { loud: -10, takes: 2, make(k) {
    const out = silence(0.8);
    const f = [1, 1.05][k];
    ring(out, { up: f, modes: [[311, 0.9, 0.12], [588, 0.6, 0.1], [1012, 0.4, 0.07], [1630, 0.2, 0.04], [2490, 0.1, 0.02]] });
    tone(out, { dur: 0.15, freq: glide([0, 210], [0.08, 110]), amp: hit(0.001, 0.035) });
    noise(out, { at: 0.05, dur: 0.4, cut: glide([0, 500], [0.12, 1100], [0.4, 400]), q: 1.4, amp: held(0.06, 0.12, 0.26, 0.3), seed: 11 + k });
    bubbles(out, 21 + k, 0.08, 0.5, 26, 260, 620, 0.22);
    return trim(out, 0, 0.1);
  } },
  steamer: { loud: -11, takes: 2, make(k) {
    const out = silence(0.4);
    const f = [1, 1.1][k];
    const knock = (at, amp, up) => ring(out, { at, amp, up: f * up, modes: [[372, 0.9, 0.026], [655, 0.6, 0.02], [1180, 0.4, 0.012], [1940, 0.2, 0.007]] });
    knock(0, 1, 1);
    knock(0.052, 0.4, 1.16);
    knock(0.096, 0.24, 1.1);
    noise(out, { dur: 0.03, cut: 1500, q: 0.8, amp: hit(0.0006, 0.006, 0.7), seed: 13 + k });
    return trim(out, 0, 0.04);
  } },
  puck: { loud: -11, takes: 2, make(k) {
    const out = silence(0.32);
    const f = [1, 1.09][k];
    ring(out, { up: f, modes: [[540, 0.9, 0.018], [1130, 0.5, 0.011], [1890, 0.24, 0.007]] });
    tone(out, { dur: 0.12, freq: glide([0, 260], [0.04, 140]), amp: hit(0.0008, 0.028, 0.9) });
    noise(out, { at: 0.012, cut: glide([0, 5200], [0.28, 2600]), q: 1, amp: hit(0.02, 0.07, 0.1), seed: 15 + k });
    return trim(out, 0, 0.05);
  } },

  // Snacks: a munch, then what it does to you.
  burger: { loud: -10, make() {
    const out = silence(1.2);
    eat(out, 3);
    const grow = silence(0.9);
    tone(grow, { freq: glide([0, 98], [0.6, 294], [0.76, 262]), amp: held(0.06, 0.68, 0.2), wave: BUZZ });
    filter(grow, { kind: 'low', cut: (t) => 420 + 1500 * Math.min(1, t / 0.6) * (0.6 + 0.4 * Math.sin(TAU * (6 + t * 9) * t)), q: 2.8 });
    mix(out, grow, 0.12, 0.8);
    squeak(out, 0.3, 0.34, 330, 700, 0.12, 3);
    tone(out, { at: 0.86, dur: 0.2, freq: glide([0, 180], [0.1, 84]), amp: hit(0.002, 0.05) });
    return trim(out, 0, 0.05);
  } },
  chilli: { loud: -11, make() {
    const out = silence(1.2);
    eat(out);
    noise(out, { at: 0.3, cut: glide([0, 2200], [0.3, 5200], [0.85, 4200]), q: 0.8, amp: held(0.12, 0.35, 0.5, 0.42), seed: 5 });
    crackle(out, 77, 0.3, 1.05, 90, 4200, 0.8);
    tone(out, { at: 0.36, dur: 0.5, freq: glide([0, G4], [0.16, C6], [0.24, A5], [0.5, G5]), amp: held(0.02, 0.24, 0.24, 0.42), wave: HOLLOW });
    noise(out, { at: 0.38, dur: 0.5, kind: 'low', cut: glide([0, 300], [0.14, 1100], [0.5, 240]), amp: held(0.08, 0.14, 0.26, 0.9), seed: 6 });
    return trim(out, 0, 0.1);
  } },
  jelly: { loud: -10.5, make() {
    const out = silence(1.2);
    eat(out);
    const beat = (t) => Math.sin(TAU * (9 - t * 3.5) * t);
    const w = silence(0.85);
    const env = held(0.01, 0.3, 0.52);
    tone(w, { freq: (t) => 247 * (1 + 0.2 * beat(t) * Math.exp(-t * 1.6)), amp: (t) => env(t) * (0.65 + 0.35 * beat(t)), wave: ROUND });
    tone(w, { freq: (t) => 494 * (1 + 0.2 * beat(t - 0.02) * Math.exp(-t * 1.6)), amp: held(0.01, 0.2, 0.5, 0.25), wave: ROUND });
    mix(out, w, 0.33, 0.9);
    bubbles(out, 31, 0.36, 0.85, 12, 400, 800, 0.14);
    return trim(out, 0, 0.05);
  } },
  pineapple: { loud: -10.5, make() {
    const out = silence(1.1);
    eat(out);
    boing(out, 0.34, 0.7, 165, 0.9, 13);
    // Spikes pop out one after the other.
    [G6, A6, C6 * 2, D6 * 2, E6 * 2].forEach((f, i) => ring(out, { at: 0.38 + i * 0.042, modes: [[f, 0.22, 0.05], [f * 2.55, 0.05, 0.02]] }));
    return trim(out, 0, 0.08);
  } },
  potato: { loud: -11, make() {
    const out = silence(1.15);
    eat(out, 1);
    noise(out, { at: 0.27, dur: 0.05, cut: 3400, amp: hit(0.002, 0.014, 0.9), seed: 8 }); // the match
    noise(out, { at: 0.3, kind: 'high', cut: glide([0, 2600], [0.8, 4200]), amp: held(0.05, 0.55, 0.25, 0.3), seed: 9 });
    crackle(out, 55, 0.3, 1.02, (t) => 40 + t * 90, 3600, 0.8);
    wah(out, 0.38, 0.2, G4, 0.5);
    wah(out, 0.6, 0.34, E4, 0.55, 0.4);
    return trim(out, 0, 0.08);
  } },
  // The can does not wait to be drunk.
  burst: { loud: -5.5, make() {
    const out = silence(1.35);
    ring(out, { modes: [[1870, 0.5, 0.012], [2950, 0.3, 0.008]] });
    tone(out, { dur: 0.3, freq: glide([0, 330], [0.05, 140], [0.25, 66]), amp: hit(0.002, 0.08) });
    noise(out, { dur: 0.6, cut: glide([0, 900], [0.08, 2600], [0.5, 1200]), q: 0.7, amp: hit(0.006, 0.12, 1.2), seed: 11 });
    squash(out, 1.6);
    noise(out, { at: 0.03, cut: glide([0, 6500], [1.2, 3800]), q: 0.7, amp: hit(0.05, 0.3, 0.5), seed: 12 });
    bubbles(out, 41, 0.12, 1.1, (t) => 60 * Math.exp(-t * 1.4), 700, 2400, 0.2);
    return trim(room(out, 0.2, { d: 0.5 }), 0, 0.2);
  } },
  spawn: { loud: -19, tuned: true, make() {
    const out = silence(0.8);
    tone(out, { dur: 0.24, freq: glide([0, C6], [0.24, G4]), amp: line([0, 0], [0.05, 0.3], [0.22, 0.2], [0.24, 0]), wave: ROUND });
    tone(out, { at: 0.24, dur: 0.14, freq: glide([0, 240], [0.03, 480]), amp: hit(0.003, 0.03), wave: ROUND });
    bells(out, 0.26, [C6, E6], 0.05, 0.4);
    return trim(out, 0, 0.1);
  } },
  fade: { loud: -16, tuned: true, make() {
    const out = silence(0.4);
    tone(out, { freq: glide([0, G4], [0.12, E4], [0.3, G3]), amp: held(0.01, 0.16, 0.2), wave: HOLLOW });
    return trim(out, 0, 0.05);
  } },

  // Hot potato: tick, tock, bang; and passing it on.
  tick: { loud: -14, takes: 2, make(k) {
    const out = block([E6, C6][k]);
    noise(out, { dur: 0.008, cut: 4200, amp: hit(0.0004, 0.0015, 0.6) });
    return out;
  } },
  bang: { loud: -4, make() {
    const out = silence(1.5);
    noise(out, { dur: 0.9, kind: 'low', cut: glide([0, 6000], [0.08, 2100], [0.7, 190]), amp: hit(0.001, 0.15, 1.3), seed: 21 });
    tone(out, { dur: 0.6, freq: glide([0, 230], [0.05, 130], [0.5, 52]), amp: hit(0.002, 0.16, 1.1), wave: DEEP });
    squash(out, 2.2);
    // Mashed potato, everywhere.
    scatter(23, 0.1, 0.75, 26, (t, r) => {
      const bit = { cut: glide([0, 500 + r() * 900], [0.04, 300]), amp: hit(0.004, 0.012, 0.34 * (1 - t)), seed: 1 + ((r() * 1e5) | 0) };
      noise(out, { at: t, dur: 0.05, q: 2.5, ...bit });
    });
    boing(out, 0.1, 0.7, 98, 0.3, 9);
    return trim(room(out, 0.35, { d: 0.8, shade: 0.6 }), 0, 0.3);
  } },
  yoink: { loud: -10, make() {
    const out = silence(0.36);
    tone(out, { freq: glide([0, D4], [0.09, C6], [0.16, G5], [0.3, A5]), amp: held(0.008, 0.12, 0.2, 0.8), wave: HOLLOW });
    noise(out, { dur: 0.2, cut: glide([0, 900], [0.09, 3000]), q: 2, amp: hit(0.03, 0.04, 0.35), seed: 4 });
    ring(out, { at: 0.1, modes: [[620, 0.6, 0.014], [1240, 0.3, 0.008]] });
    return trim(out, 0, 0.05);
  } },
  uhoh: { loud: -10, make() {
    const out = silence(0.55);
    wah(out, 0, 0.12, G4, 0.9);
    wah(out, 0.17, 0.26, D4, 1, 0.3);
    return trim(out, 0, 0.04);
  } },
  phew: { loud: -14, make() {
    const out = silence(0.5);
    noise(out, { cut: glide([0, 2600], [0.4, 800]), q: 2.4, amp: held(0.04, 0.12, 0.3), seed: 6 });
    tone(out, { freq: glide([0, A5], [0.38, E5 * 0.75]), amp: held(0.04, 0.1, 0.28, 0.45) });
    return trim(out, 0, 0.05);
  } },

  // The floor. Every arena breaks in its own way.
  'crack:rink': { loud: -15, takes: 3, make(k) {
    // Lake ice: the high part of a crack travels faster, so it arrives as a tiny "pew".
    const out = silence(0.6);
    [[0, 1], [0.07, 0.45], [0.19, 0.6], [0.25, 0.3]].forEach(([at, amp], i) => {
      const top = 3600 - k * 500 + i * 160;
      tone(out, { at: at * (1 + k * 0.12), dur: 0.13, freq: glide([0, top], [0.012, top * 0.42], [0.04, 520], [0.13, 260]), amp: hit(0.0008, 0.022, amp) });
      noise(out, { at: at * (1 + k * 0.12), dur: 0.02, cut: 3200, amp: hit(0.0005, 0.004, 0.45 * amp), seed: 3 + i + k * 7 });
    });
    return trim(room(out, 0.35, { d: 0.7 }), 0, 0.15);
  } },
  'crack:roof': { loud: -15, takes: 3, make(k) {
    const out = silence(0.55);
    scatter(3 + k, 0, 0.4, 44, (t, r) => {
      const bit = { cut: 500 + r() * 1700, amp: hit(0.0008, 0.004 + r() * 0.007, (0.5 + r()) * (1 - t * 1.6)), seed: 1 + ((r() * 1e5) | 0) };
      noise(out, { at: t, dur: 0.03, q: 1.8, ...bit });
    });
    ring(out, { modes: [[176, 0.8, 0.03], [402, 0.6, 0.02], [905, 0.3, 0.01]] });
    noise(out, { at: 0.05, dur: 0.45, cut: 2600, q: 0.7, amp: held(0.05, 0.2, 0.2, 0.1), seed: 9 + k });
    return trim(out, 0, 0.1);
  } },
  'crack:ship': { loud: -15, takes: 3, make(k) {
    const out = silence(0.65);
    creak(out, 0, 0.45, [58, 70, 50][k], [118, 96, 130][k], 0.8, 3 + k);
    ring(out, { at: 0.3, modes: [[520, 0.8, 0.02], [1130, 0.5, 0.011], [1870, 0.3, 0.007]] });
    ring(out, { at: 0.37, modes: [[430, 0.6, 0.02], [960, 0.4, 0.01]] });
    return trim(out, 0, 0.08);
  } },
  'crack:table': { loud: -15, takes: 3, make(k) {
    const out = silence(0.45);
    [[0, 1], [0.055, 0.5], [0.12, 0.75], [0.15, 0.35], [0.21, 0.4]].forEach(([at, amp], i) => {
      const f = [610, 700, 540][k] * (1 + ((i * 7) % 5) * 0.09);
      ring(out, { at: at * (1 + k * 0.2), amp, modes: [[f, 0.8, 0.016], [f * 1.9, 0.5, 0.009], [f * 3.4, 0.25, 0.005]] });
      noise(out, { at: at * (1 + k * 0.2), dur: 0.012, cut: 2400, amp: hit(0.0004, 0.003, 0.5 * amp), seed: 5 + i });
    });
    return trim(out, 0, 0.06);
  } },
  // They let go, and land. How long that takes follows from how deep it is below the floor.
  'drop:rink': { loud: -14, takes: 2, make: (k) => fallAway(k, 1.05, (out) => {
    [G6, E6, C6 * 2, A6].forEach((f, i) => ring(out, { at: 0.03 + i * 0.06 + k * 0.01, modes: [[f, 0.2, 0.05], [f * 2.7, 0.08, 0.02]] }));
    plop(out, 0.52, 1.15, 0.5, k);
  }) },
  'drop:roof': { loud: -14, takes: 2, make: (k) => fallAway(k, 0.75, (out) => {
    scatter(5 + k, 0.02, 0.45, 40, (t, r) => {
      const bit = { cut: 350 + r() * 900, amp: hit(0.001, 0.007, 0.5 * (1 - t * 1.7)), seed: 1 + ((r() * 1e5) | 0) };
      noise(out, { at: t, dur: 0.03, q: 1.6, ...bit });
    });
  }) },
  'drop:ship': { loud: -14, takes: 2, make: (k) => fallAway(k, 1.3, (out) => {
    ring(out, { at: 0.01, modes: [[205, 0.7, 0.05], [340, 0.5, 0.04], [610, 0.3, 0.02]] });
    ring(out, { at: 0.12, modes: [[260, 0.4, 0.04], [455, 0.3, 0.03]] });
    plop(out, 0.71, 0.85, 0.6, k);
  }) },
  'drop:table': { loud: -14, takes: 2, make: (k) => fallAway(k, 1.05, (out) => {
    [0, 0.05, 0.11].forEach((at, i) => ring(out, { at, amp: 1 - i * 0.28, modes: [[410 + i * 60, 0.6, 0.02], [930 + i * 40, 0.35, 0.012]] }));
    tone(out, { at: 0.67, dur: 0.2, freq: glide([0, 190], [0.05, 90]), amp: hit(0.002, 0.04, 0.8) });
    // The plates on the big table jump.
    [0, 0.045, 0.075, 0.13, 0.19].forEach((at, i) => {
      ring(out, { at: 0.7 + at, amp: 0.3 - i * 0.04, modes: [[1480 + ((i * 5 + k * 3) % 7) * 210, 0.8, 0.02], [3900 + i * 170, 0.3, 0.01]] });
    });
  }) },

  // Over the edge: a slide whistle all the way down, cut short by whatever is at the bottom.
  'dive:short': { loud: -11, takes: 2, make: (k) => whistleDown(k, 0.95) },
  'dive:long': { loud: -11, takes: 2, make: (k) => whistleDown(k, 1.9) },
  'bottom:rink': { loud: -9, make: () => splash(3, 1, (out) => {
    [C6 * 2, D6 * 2, E6 * 2].forEach((f, i) => ring(out, { at: 0.16 + i * 0.09, modes: [[f, 0.1, 0.06], [f * 2.3, 0.03, 0.02]] })); // ice cubes
  }) },
  'bottom:roof': { loud: -10, make() {
    // A long way down: a soft thump, and a driver who is not amused.
    const out = silence(1.5);
    tone(out, { dur: 0.3, freq: glide([0, 200], [0.04, 115], [0.25, 70]), amp: hit(0.003, 0.065), wave: DEEP });
    noise(out, { dur: 0.3, kind: 'low', cut: glide([0, 1500], [0.25, 300]), amp: hit(0.002, 0.045, 1.2), seed: 5 });
    squash(out, 1.6);
    const beep = silence(0.6);
    for (const [at, dur] of [[0, 0.12], [0.17, 0.32]]) {
      for (const f of [G4, C5 * 0.995]) tone(beep, { at, dur, freq: f, amp: held(0.01, at ? 0.22 : 0.08, 0.05, 0.4), wave: BUZZ });
    }
    filter(beep, { cut: 1100, q: 0.9 });
    mix(out, beep, 0.42, 0.42);
    return trim(room(out, 0.5, { d: 0.9, shade: 0.6 }), 0, 0.3);
  } },
  'bottom:ship': { loud: -9, make: () => splash(5, 0.86, (out) => bubbles(out, 71, 0.45, 1.2, 14, 240, 420, 0.3)) },
  'bottom:table': { loud: -10, make() {
    // Carpet, then a plate that takes its time to lie down.
    const out = silence(1.35);
    tone(out, { dur: 0.2, freq: glide([0, 210], [0.05, 105]), amp: hit(0.002, 0.045), wave: DEEP });
    noise(out, { dur: 0.12, kind: 'low', cut: 1000, amp: hit(0.002, 0.025, 1.1), seed: 7 });
    squash(out, 1.5);
    let t = 0.1;
    for (let gap = 0.13; gap > 0.016; gap *= 0.865) {
      ring(out, { at: t, amp: 0.3 + 0.4 * gap / 0.13, modes: [[690 + (0.13 - gap) * 900, 0.6, 0.05], [1580, 0.35, 0.03], [2840, 0.16, 0.016]] });
      t += gap;
    }
    return trim(out, 0, 0.12);
  } },

  // Who did it?
  // Four of them, each a little happier than the one before.
  gotcha: { loud: -8, takes: 4, tuned: true, tune: (k) => ({
    tempo: 150, beat: 4, bar: 16, room: 0.7, level: -8, chords: 'C',
    parts: [
      { play: 'trumpet', level: -4, wet: 0.2, gate: 0.85, notes: ['g4 c5 e5 g5:5', 'c5 e5 g5 c6:5', 'e5 g5 c6 e6:5', 'c5 e5 g5 c6 e6 g6:5'][k] },
      { play: 'trumpet', level: -9, wet: 0.2, gate: 0.85, notes: ['e4 g4 c5 e5:5', 'g4 c5 e5 g5:5', 'c5 e5 g5 c6:5', 'g4 c5 e5 g5 c6 e6:5'][k] },
      { play: 'glock', level: -10, wet: 0.3, notes: ['g5 c6 e6 g6 c7:4', 'c6 e6 g6 c7 e7:4', 'e6 g6 c7 e7 g7:4', 'c6 e6 g6 c7 e7 g7 e7 g7:4'][k] },
      { play: 'clap', level: 6, wet: 0.3, beat: ['...x............', '...x............', '...x.x..........', '...x.x.x........'][k] },
      { play: 'kick', level: 0, beat: `${k === 3 ? '.....x' : '...x..'}..........` },
    ],
  }) },
  wahwah: { loud: -8, tuned: true, make() {
    const out = silence(1.5);
    wah(out, 0, 0.26, G4, 0.9);
    wah(out, 0.33, 0.95, E4, 1, 1);
    return trim(room(out, 0.25, { d: 0.6 }), 0, 0.2);
  } },
  wahwahwah: { loud: -8, tuned: true, make() {
    const out = silence(2.7);
    [G4, G4 * 2 ** (-1 / 12), G4 * 2 ** (-2 / 12)].forEach((f, i) => wah(out, i * 0.34, 0.27, f, 0.9, 0.1));
    wah(out, 1.02, 1.35, E4, 1, 1.5);
    return trim(room(out, 0.25, { d: 0.6 }), 0, 0.3);
  } },
  ouch: { loud: -10, tuned: true, make() {
    const out = silence(0.9);
    wah(out, 0, 0.16, G4, 0.8);
    wah(out, 0.2, 0.42, C4, 1, 0.6);
    return trim(room(out, 0.2, { d: 0.5 }), 0, 0.1);
  } },
  gone: { loud: -17, tuned: true, make() {
    const out = silence(0.6);
    bells(out, 0, [G5, D5], 0.09, 0.7);
    return trim(out, 0, 0.2);
  } },

  // Coming back: two balloons, a gentle swing, a pop.
  balloons: { loud: -14, make() {
    const out = silence(1.5);
    squeak(out, 0, 0.09, 760, 1240, 0.5, 5);
    squeak(out, 0.12, 0.13, 900, 1500, 0.45, 6);
    const sink = glide([0.1, A5], [0.5, G5], [1.4, D5]);
    const drift = (t) => sink(t) * (1 + 0.03 * Math.sin(TAU * 2.3 * t));
    tone(out, { at: 0.16, freq: drift, amp: held(0.12, 0.8, 0.4, 0.55), wave: ROUND });
    noise(out, { at: 0.16, cut: (t) => drift(t) * 2, q: 3, amp: held(0.12, 0.8, 0.4, 0.2), seed: 9 });
    bells(out, 0.25, [C6, G5, E6, C6, G6], 0.2, 0.09);
    return trim(out, 0, 0.2);
  } },
  land: { loud: -12, make() {
    const out = silence(0.5);
    [[0, 1050], [0.055, 1320]].forEach(([at, f], i) => {
      noise(out, { at, dur: 0.05, cut: f * 1.6, q: 0.8, amp: hit(0.0006, 0.007, 1.1 - i * 0.2), seed: 13 + i });
      ring(out, { at, modes: [[f, 0.7, 0.013]] });
    });
    tone(out, { at: 0.03, freq: glide([0, 300], [0.04, 150], [0.1, 230], [0.3, 200]), amp: hit(0.004, 0.06, 0.9), wave: ROUND });
    return trim(out, 0, 0.08);
  } },
  scramble: { loud: -12, make() {
    const out = silence(0.55);
    [620, 760, 930].forEach((f, i) => squeak(out, i * 0.085, 0.075, f, f * 1.45, 0.8, 21 + i));
    tone(out, { at: 0.27, freq: glide([0, G4], [0.1, G5], [0.2, E5]), amp: held(0.02, 0.08, 0.16, 0.6), wave: ROUND });
    return trim(out, 0, 0.05);
  } },

  // Loops, driven by Sound.frame().
  hum: { loud: -23, loop: true, make() {
    // Everything repeats an exact number of times a second, so one second joins up with itself.
    const out = silence(1);
    const parts = [[100, 0.5], [200, 1], [201, 0.5], [300, 0.45], [400, 0.5], [402, 0.25], [600, 0.22], [800, 0.12], [1300, 0.05], [1302, 0.05]];
    for (const [freq, amp] of parts) tone(out, { freq, amp });
    return out;
  } },
  whine: { loud: -17, loop: true, make() {
    const out = silence(0.5);
    for (const [freq, amp] of [[320, 1], [322, 0.6], [640, 0.42], [644, 0.3], [960, 0.24], [1280, 0.1], [1600, 0.08]]) tone(out, { freq, amp });
    return out;
  } },
  sizzle: { loud: -20, loop: true, make() {
    const out = silence(1.9);
    noise(out, { kind: 'high', cut: 3600, amp: 0.22, seed: 31 });
    crackle(out, 33, 0, 1.88, 70, 3900, 0.8);
    return seamless(out, 0.3);
  } },
  wind: { loud: -15, loop: true, *make() {
    const out = silence(5);
    const wander = (t) => 520 + 230 * Math.sin((TAU * t) / 4.2) + 120 * Math.sin((TAU * t) / 1.4 + 1);
    noise(out, { cut: wander, q: 1.3, amp: (t) => 1 + 0.25 * Math.sin((TAU * t) / 2.1), seed: 41 });
    yield;
    noise(out, { kind: 'low', cut: 260, amp: 1.2, seed: 43 });
    return seamless(out, 0.8);
  } },
  howl: { loud: -19, loop: true, *make() {
    // Wind finding the gap in something: a note that wanders.
    const out = silence(4.6);
    const f = (t) => G5 * (1 + 0.05 * Math.sin((TAU * t) / 1.9) + 0.025 * Math.sin((TAU * t) / 0.76));
    noise(out, { cut: f, q: 16, amp: 1, seed: 45 });
    yield;
    noise(out, { cut: (t) => f(t) * 1.51, q: 14, amp: 0.4, seed: 47 });
    return seamless(out, 0.8);
  } },
  sea: { loud: -21, loop: true, *make() {
    const out = silence(8);
    const swell = (t, off) => 0.35 + 0.65 * Math.max(0, Math.sin((TAU * (t + off)) / 3.5)) ** 2;
    noise(out, { cut: (t) => 420 + 700 * swell(t, 0), q: 0.6, amp: (t) => swell(t, 0), seed: 51 });
    yield;
    noise(out, { cut: 2400, q: 0.6, amp: (t) => 0.28 * swell(t, -0.4), seed: 53 });
    yield;
    noise(out, { kind: 'low', cut: 300, amp: 0.8, seed: 55 });
    return seamless(out, 1);
  } },

  scrape: { loud: -15, loop: true, make() {
    // A container on the move: a rusty bottom on a steel deck.
    const out = silence(2.4);
    const rough = (t) => 0.6 + 0.25 * Math.sin(TAU * 7 * t) + 0.15 * Math.sin(TAU * 18.4 * t + 1);
    noise(out, { cut: 330, q: 2.4, amp: rough, seed: 57 });
    noise(out, { cut: (t) => 1150 + 160 * Math.sin((TAU * t) / 0.7), q: 3.5, amp: (t) => 0.5 * rough(t + 0.04), seed: 59 });
    return seamless(out, 0.4);
  } },

  // What each arena is up to.
  creak: { loud: -17, takes: 3, make(k) {
    const out = silence(1.3);
    creak(out, 0, [0.9, 1.1, 0.75][k], [38, 62, 46][k], [66, 34, 88][k], 1, 61 + k);
    return trim(room(out, 0.3, { d: 0.7, shade: 0.6 }), 0, 0.15);
  } },
  slide: { loud: -10, make() {
    // A container goes over the rail.
    const out = silence(1.2);
    creak(out, 0, 0.9, 70, 32, 1, 81);
    noise(out, { dur: 1, cut: glide([0, 900], [0.9, 380]), q: 1.2, amp: held(0.1, 0.6, 0.35, 0.7), seed: 83 });
    ring(out, { modes: [[138, 0.8, 0.2], [219, 0.6, 0.16], [347, 0.4, 0.1]] });
    return trim(room(squash(out, 1.4), 0.3, { d: 0.8, shade: 0.6 }), 0, 0.2);
  } },
  newpuck: { loud: -13, make() {
    const out = silence(1.1);
    tone(out, { dur: 0.32, freq: glide([0, 1500], [0.32, 420]), amp: line([0, 0], [0.06, 0.14], [0.28, 0.2], [0.32, 0]), wave: HOLLOW });
    [[0.32, 1], [0.62, 0.5], [0.84, 0.25]].forEach(([at, amp]) => {
      ring(out, { at, amp, modes: [[540, 0.9, 0.018], [1130, 0.5, 0.011], [1890, 0.24, 0.007]] });
      tone(out, { at, dur: 0.12, freq: glide([0, 260], [0.04, 140]), amp: hit(0.0008, 0.028, 0.9 * amp) });
    });
    return trim(out, 0, 0.05);
  } },
  lift: { loud: -12, make() {
    // The pot is cleared away: a hop, then up and out.
    const out = silence(0.95);
    ring(out, { modes: [[311, 0.6, 0.05], [588, 0.4, 0.04], [1012, 0.25, 0.03]] });
    tone(out, { at: 0.16, dur: 0.56, freq: glide([0, D4], [0.5, D6]), amp: held(0.04, 0.4, 0.14, 0.7), wave: HOLLOW });
    noise(out, { at: 0.16, dur: 0.6, cut: glide([0, 500], [0.5, 2600]), q: 1.5, amp: held(0.1, 0.36, 0.2, 0.4), seed: 63 });
    tone(out, { at: 0.75, dur: 0.12, freq: glide([0, 420], [0.05, 900]), amp: hit(0.002, 0.024, 0.8), wave: ROUND });
    return trim(out, 0, 0.05);
  } },
  ratchet: { loud: -14, make() {
    // The motor under the table changes its mind.
    const out = silence(1.7);
    let t = 0;
    for (let i = 0; t < 1.5; i++) {
      const k = t / 1.5;
      ring(out, { at: t, amp: 0.55 + 0.45 * k, modes: [[(i % 2 ? 620 : 780) * (1 + k * 0.35), 0.8, 0.012], [1720 + k * 500, 0.4, 0.007], [330, 0.5, 0.014]] });
      t += 0.15 - 0.095 * k;
    }
    return trim(out, 0, 0.05);
  } },
  swing: { loud: -11, make() {
    const out = silence(2.3);
    ring(out, { modes: [[165, 1, 0.06], [312, 0.7, 0.04], [590, 0.4, 0.02]] });
    const rush = line([0, 0.1], [0.12, 0.6], [0.9, 0.12], [1.5, 0.62], [2.3, 0]);
    noise(out, { cut: glide([0, 900], [0.9, 260], [1.5, 1000], [2.3, 500]), q: 1.6, amp: rush, seed: 91 });
    tone(out, { freq: glide([0, 210], [0.95, 98], [1.6, 247], [2.3, 196]), amp: line([0, 0], [0.06, 0.28], [0.95, 0.1], [1.5, 0.3], [2.25, 0]), wave: ROUND });
    return trim(out, 0, 0.1);
  } },

  // The last ten seconds, and the end.
  tock: { loud: -13, takes: 2, tuned: true, make(k) {
    const out = silence(0.3);
    mix(out, block([G5, D5][k]), 0, 1);
    ring(out, { modes: [[[G4, D4][k], 0.5, 0.05]], soft: 0.002 });
    return trim(out, 0, 0.05);
  } },
  alarm: { loud: -10, tuned: true, make() {
    const out = silence(0.7);
    mix(out, glock(G5), 0, 0.7);
    mix(out, glock(G5), 0.085, 0.5);
    mix(out, block(G5), 0, 0.8);
    return trim(out, 0, 0.2);
  } },
  poppers: { loud: -9, make() {
    const out = silence(1.3);
    for (const [at, f] of [[0, 1], [0.1, 1.15]]) {
      tone(out, { at, dur: 0.12, freq: glide([0, 900 * f], [0.02, 330 * f], [0.1, 190 * f]), amp: hit(0.0008, 0.02) });
      noise(out, { at, dur: 0.08, cut: 1900 * f, q: 0.7, amp: hit(0.0006, 0.009, 1.2), seed: 71 + at * 10 });
    }
    crackle(out, 73, 0.05, 1.2, (t) => 120 * Math.exp(-t * 2.2), 3000, 0.4); // paper coming down
    return trim(out, 0, 0.1);
  } },
  win: { loud: -7, tuned: true, tune: () => FANFARE },
  end: { loud: -8.5, tuned: true, tune: () => WELL_PLAYED },

  // Buttons.
  'ui:tap': { loud: -17, make() {
    const out = silence(0.16);
    ring(out, { modes: [[C5, 0.9, 0.028], [C5 * 2.7, 0.3, 0.01]], soft: 0.001 });
    tone(out, { dur: 0.06, freq: glide([0, 420], [0.03, 240]), amp: hit(0.001, 0.012, 0.6), wave: ROUND });
    return trim(out, 0, 0.03);
  } },
  'ui:back': { loud: -17, make() {
    const out = silence(0.24);
    ring(out, { modes: [[E5 * 0.75, 0.8, 0.03], [E5 * 2, 0.24, 0.01]], soft: 0.001 });
    ring(out, { at: 0.065, modes: [[G4, 0.9, 0.035], [G4 * 2.7, 0.25, 0.01]], soft: 0.001 });
    return trim(out, 0, 0.04);
  } },
  'ui:pick': { loud: -15, make() {
    const out = silence(0.42);
    tone(out, { dur: 0.16, freq: glide([0, 280], [0.05, 660], [0.12, 590]), amp: hit(0.004, 0.04), wave: ROUND });
    mix(out, glock(E6), 0.05, 0.28);
    return trim(out, 0, 0.12);
  } },
  'ui:open': { loud: -17, make() {
    const out = silence(0.45);
    noise(out, { dur: 0.2, cut: glide([0, 700], [0.14, 2400]), q: 1.2, amp: held(0.05, 0.08, 0.1, 0.22), seed: 5 });
    [G4, C5, E5].forEach((f, i) => ring(out, { at: 0.03 + i * 0.05, modes: [[f, 0.7, 0.06], [f * 2.7, 0.16, 0.015]], soft: 0.0015 }));
    return trim(out, 0, 0.08);
  } },
  'ui:join': { loud: -12, make() {
    const out = silence(0.9);
    mix(out, glock(G5), 0, 0.7);
    mix(out, glock(C6), 0.11, 0.8);
    mix(out, trumpet(C5, 0.14), 0.11, 0.3);
    mix(out, trumpet(G4, 0.09), 0, 0.3);
    return trim(room(out, 0.2, { d: 0.6 }), 0, 0.25);
  } },
  'ui:leave': { loud: -15, make() {
    const out = silence(0.8);
    mix(out, glock(C6), 0, 0.6);
    mix(out, glock(G5), 0.12, 0.7);
    return trim(out, 0, 0.25);
  } },
  'ui:start': { loud: -9.5, tune: () => ({
    tempo: 150, beat: 4, bar: 16, room: 0.8, level: -8, chords: 'C',
    parts: [
      { play: 'trumpet', level: -4, wet: 0.2, gate: 0.8, notes: 'c5 c5 r g4 c5 e5:4 r:7' },
      { play: 'trumpet', level: -8, wet: 0.2, gate: 0.8, notes: 'e4 e4 r e4 g4 c5:4 r:7' },
      { play: 'glock', level: -12, wet: 0.3, notes: 'r:5 c6 e6 g6 c7 r:7' },
      { play: 'kick', level: 1, beat: 'x..xx...........' },
      { play: 'snare', level: -6, beat: 'xx.xx...........' },
    ],
  }) },
  'ui:crown': { loud: -9.5, tune: () => ({
    tempo: 132, beat: 4, bar: 16, room: 1.2, level: -8, chords: 'F',
    parts: [
      { play: 'glock', level: -6, wet: 0.35, notes: 'f5 a5 c6 f6 a6 c7 f7:4 r:6' },
      { play: 'trumpet', level: -7, wet: 0.3, gate: 0.9, notes: 'r:3 a4 r c5 f5:6 r:4' },
      { play: 'trumpet', level: -10, wet: 0.3, gate: 0.9, notes: 'r:3 f4 r a4 c5:6 r:4' },
      { play: 'crash', level: -14, wet: 0.2, beat: '......x.........' },
    ],
  }) },
  'ui:nope': { loud: -15, make() {
    const out = silence(0.32);
    for (const at of [0, 0.11]) tone(out, { at, dur: 0.16, freq: glide([0, 196], [0.09, 165]), amp: held(0.006, 0.045, 0.06), wave: BUZZ });
    filter(out, { kind: 'low', cut: 760, q: 1.4 });
    return trim(out, 0, 0.03);
  } },
};

// ---------------------------------------------------------------- shared by several recipes

// Wood under strain: it sticks, slips, sticks again, faster or slower, and the plank rings each time.
function creak(out, at, dur, from, to, amp, seed) {
  const s = silence(dur + 0.1);
  const r = rand(seed);
  const pace = glide([0, from], [dur, to]);
  for (let t = 0.01; t < dur; t += (0.86 + r() * 0.28) / pace(t)) {
    const g = Math.sin((Math.PI * t) / dur) ** 0.6 * (0.55 + r() * 0.45);
    ring(s, { at: t, amp: g, modes: [[330 + from, 0.5, 0.012], [610 + to, 0.45, 0.009], [1130, 0.28, 0.006], [1720, 0.14, 0.004]], soft: 0.0004 });
  }
  return mix(out, s, at, amp);
}

// A tile lets go: a dull clonk, air rushing past, and `bits` of whatever it is made of.
function fallAway(k, seconds, bits) {
  const out = silence(seconds);
  tone(out, { dur: 0.25, freq: glide([0, 205 - k * 20], [0.06, 118], [0.25, 74]), amp: hit(0.002, 0.055), wave: DEEP });
  noise(out, { dur: 0.75, cut: glide([0, 1200], [0.7, 260]), q: 1.2, amp: held(0.06, 0.12, 0.5, 0.42), seed: 101 + k });
  squash(out, 1.5);
  bits(out);
  return trim(out, 0, 0.12);
}

// Something flat meets the water.
function plop(out, at, f, amp, k) {
  noise(out, { at, dur: 0.45, cut: glide([0, 600 * f], [0.05, 1700 * f], [0.4, 700 * f]), q: 0.8, amp: hit(0.012, 0.085, amp), seed: 111 + k });
  tone(out, { at: at + 0.13, dur: 0.12, freq: glide([0, 300 * f], [0.09, 760 * f]), amp: held(0.008, 0.02, 0.07, amp * 0.7) });
}

// A slide whistle, up a little and then all the way down.
function whistleDown(k, seconds) {
  const out = silence(seconds);
  const f = glide([0, 1150], [0.09, 1660 - k * 160], [seconds * 0.4, 800], [seconds, 240]);
  const shake = (t) => 1 + (0.008 + 0.012 * t) * Math.sin(TAU * 7 * t);
  const env = held(0.02, seconds * 0.75, seconds * 0.24);
  tone(out, { freq: (t) => f(t) * shake(t), amp: env, wave: HOLLOW });
  noise(out, { cut: (t) => f(t) * 1.05, q: 5, amp: (t) => 0.5 * env(t), seed: 3 + k });
  return trim(out, 0, 0.05);
}

function splash(seed, f, more) {
  const out = silence(1.4);
  noise(out, { dur: 0.1, kind: 'low', cut: 1500, amp: hit(0.0015, 0.025, 1.3), seed });
  tone(out, { dur: 0.2, freq: glide([0, 230 * f], [0.07, 95 * f]), amp: hit(0.002, 0.045) });
  noise(out, { at: 0.01, dur: 1.1, cut: glide([0, 700 * f], [0.09, 2500 * f], [0.7, 900 * f]), q: 0.7, amp: hit(0.03, 0.17, 0.95), seed: seed + 1 });
  bubbles(out, seed + 2, 0.12, 1.1, (t) => 55 * Math.exp(-t * 1.8), 650 * f, 2300 * f, 0.26);
  for (const [at, g] of [[0.34, 0.5], [0.5, 0.36], [0.62, 0.24]]) {
    tone(out, { at, dur: 0.1, freq: glide([0, 240 * f], [0.08, 620 * f]), amp: held(0.008, 0.02, 0.06, g) });
  }
  more(out);
  return trim(room(out, 0.15, { d: 0.5 }), 0, 0.2);
}

const FANFARE = {
  tempo: 132, beat: 4, bar: 16, room: 1.3, level: -8, chords: 'F,C7 F',
  parts: [
    { play: 'trumpet', level: -4, wet: 0.25, gate: 0.88, notes: 'f5 f5 f5 r a5:3 f5 g5:2 a5:2 a#5:2 g5:2 | c6:3 a5 c6:10 r:2' },
    { play: 'trumpet', level: -8, wet: 0.25, gate: 0.88, notes: 'c5 c5 c5 r f5:3 c5 e5:2 f5:2 g5:2 e5:2 | a5:3 f5 a5:10 r:2' },
    { play: 'pipes', level: -12, wet: 0.25, gate: 0.9, notes: 'a4 a4 a4 r c5:3 a4 c5:2 c5:2 e5:2 c5:2 | f5:3 c5 f5:10 r:2' },
    { play: 'glock', level: -12, wet: 0.35, notes: 'r:16 | f6 a6 c7 a6 f6 a6 c7 a6 f6 a6 c7 a6 f7:4' },
    { play: 'tuba', level: 0, wet: 0.1, notes: 'f3:4 f3:2 f3:2 c3:4 c3:4 | f2:3 c3 f3:10 r:2' },
    { play: 'kick', level: 1, wet: 0.1, beat: 'x...x...x...x... | x..xx...........' },
    { play: 'snare', level: -5, wet: 0.15, beat: 'xxx.x..xx.x.xxxx | X..xooooooxxxX..' },
    { play: 'crash', level: -8, wet: 0.2, beat: 'x............... | x............x..' },
    { play: 'clap', level: 0, wet: 0.4, beat: '................ | ....x.x.x.x.xxx.' },
  ],
};

const WELL_PLAYED = {
  tempo: 126, beat: 4, bar: 16, room: 1.2, level: -8, chords: 'Bb,C7 F',
  parts: [
    { play: 'trumpet', level: -5, wet: 0.25, gate: 0.9, notes: 'd5:3 f5 a#5:2 a5:2 g5:3 a5 g5:2 e5:2 | f5:12 r:4' },
    { play: 'pipes', level: -9, wet: 0.25, gate: 0.9, notes: 'a#4:3 d5 f5:2 f5:2 e5:3 f5 e5:2 c5:2 | c5:12 r:4' },
    { play: 'glock', level: -13, wet: 0.35, notes: 'r:16 | r:2 f5 a5 c6 f6 a6:6 r:4' },
    { play: 'tuba', level: 0, wet: 0.1, notes: 'a#2:4 d3:4 c3:4 e3:4 | f3:3 c3 f2:8 r:4' },
    { play: 'kick', level: 0, wet: 0.1, beat: 'x...x...x...x... | x..xx...........' },
    { play: 'snare', level: -8, wet: 0.15, beat: '..o...o...o.ooxx | x...............' },
    { play: 'crash', level: -12, wet: 0.2, beat: '................ | x...............' },
  ],
};
