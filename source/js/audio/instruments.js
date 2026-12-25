// The band: every instrument the tunes are played on. All of them are toys or belong on a
// fairground. Pitched ones take a frequency and how many seconds the note is held; the drums
// take a small number that varies the hit, so a row of them does not sound like a machine.

import { silence, tone, noise, filter, ring, pluck, timbre, hit, held, glide, line, mix, squash, trim, rand } from './synth.js';

const TAU = Math.PI * 2;
// Two voices that never quite agree on the pitch: the charm of every old organ.
const PAIR = [[0.9992, 0.78], [1.0036, 0.3]];

const PIPE = timbre([1, 0.62, 0.26, 0.4, 0.06, 0.16, 0.03, 0.15, 0, 0.05, 0, 0.05]);
const FLUTE = timbre([1, 0.22, 0.1, 0.05, 0.02]);
const TUBA = timbre([1, 0.85, 0.6, 0.36, 0.2, 0.11, 0.06, 0.03]);
const BUZZ = timbre((n) => 1 / n);
// Reeds and brass are loud round the same Hz whatever note they play.
const round = (x, at, wide) => Math.exp(-(((x - at) / wide) ** 2));
const BRASS = timbre((n, f) => (0.55 + round(n * f, 1050, 520)) / (1 + ((n * f) / 1500) ** 2.4));
const REED = timbre((n, f) => (n ** -0.75 * (0.35 + round(n * f, 950, 600) + 0.5 * round(n * f, 2500, 700))) / (1 + ((n * f) / 5200) ** 4));
// Drawbars, counted from the pipe an octave below the note.
const BARS = timbre([0.55, 1, 0.75, 0.42, 0, 0.3, 0, 0.26, 0, 0.1, 0, 0.12]);

const wobble = (rate, depth, after) => (t) => 1 + depth * Math.sin(TAU * rate * t) * Math.min(1, Math.max(0, (t - after) * 4));

// ---------------------------------------------------------------- pitched

/** The fairground organ itself: bright pipes with a puff of air at the start of every note. */
export function pipes(f, s) {
  const out = silence(s + 0.09);
  const env = held(0.013, s, 0.08);
  const shake = wobble(6.1, 0.09, 0.12);
  for (const [k, a] of PAIR) tone(out, { freq: f * k, amp: (t) => a * env(t) * shake(t), wave: PIPE, phase: a });
  return noise(out, { dur: 0.06, cut: Math.min(6500, f * 3.1), q: 2.2, amp: hit(0.003, 0.012, 0.7) });
}

/** The organ's soft stop. */
export function flute(f, s) {
  const out = silence(s + 0.12);
  const env = held(0.028, s, 0.11);
  const shake = wobble(5.2, 0.006, 0.15);
  for (const [k, a] of PAIR) tone(out, { freq: (t) => f * k * shake(t), amp: (t) => a * env(t), wave: FLUTE, phase: a });
  const puff = hit(0.004, 0.02, 0.4);
  return noise(out, { dur: s + 0.1, cut: f * 2, q: 3, amp: (t) => 0.1 * env(t) + puff(t) });
}

/** The organ's trumpets. */
export function trumpet(f, s) {
  const out = silence(s + 0.1);
  const env = held(0.03, s, 0.09);
  const shake = wobble(5.6, 0.005, 0.2);
  const scoop = (t) => 1 - 0.035 * Math.exp(-t / 0.02);
  for (const [k, a] of PAIR) tone(out, { freq: (t) => f * k * scoop(t) * shake(t), amp: (t) => a * env(t), wave: BRASS, phase: a });
  return filter(out, { kind: 'low', cut: (t) => 700 + 3600 * env(t), q: 0.8 });
}

/** The organ in the stands of an ice rink, its speaker horn spinning. */
export function rinkOrgan(f, s) {
  const out = silence(s + 0.05);
  const env = held(0.004, s, 0.045);
  const spin = (t) => Math.sin(TAU * 6.7 * t);
  tone(out, { freq: (t) => (f / 2) * (1 + 0.0035 * spin(t)), amp: (t) => env(t) * (1 + 0.13 * spin(t + 0.05)), wave: BARS });
  tone(out, { freq: f * 3, amp: hit(0.002, 0.07, 0.22) }); // the knock on each key
  noise(out, { dur: 0.012, cut: 2600, q: 0.7, amp: hit(0.0008, 0.003, 0.35) });
  return squash(out, 0.8);
}

/** Accordion: three reeds a hair apart, breathing in at each note. */
export function accordion(f, s) {
  const out = silence(s + 0.08);
  const env = held(0.026, s, 0.07);
  const push = (t) => env(t) * (0.8 + 0.2 * Math.min(1, t / 0.12) + 0.05 * Math.sin(TAU * 5 * t));
  for (const [k, a, p] of [[1, 0.5, 0], [1.0068, 0.36, 0.4], [0.9945, 0.3, 0.7]]) tone(out, { freq: f * k, amp: (t) => a * push(t), wave: REED, phase: p });
  return noise(out, { dur: 0.02, cut: 1800, q: 0.8, amp: hit(0.001, 0.005, 0.25) });
}

/** A cheeky rubber-band bass that says "wow" on every note. */
export function wowBass(f, s) {
  const out = silence(s + 0.05);
  const env = held(0.003, s, 0.045);
  const fade = hit(0.003, 0.55);
  tone(out, { freq: glide([0, f * 0.9], [0.022, f]), amp: (t) => env(t) * fade(t), wave: BUZZ });
  filter(out, { kind: 'low', cut: glide([0, 320], [0.035, 1750], [0.16, 620], [0.6, 380]), q: 3.2 });
  tone(out, { freq: f, amp: (t) => 0.5 * env(t) * fade(t), wave: TUBA });
  noise(out, { dur: 0.015, kind: 'low', cut: 2400, amp: hit(0.0005, 0.004, 0.4) });
  return squash(out, 1.1);
}

/** The bottom end of a brass band: one round "oom" a note. */
export function tuba(f, s) {
  const out = silence(s + 0.08);
  const env = held(0.014, s, 0.07);
  const fade = hit(0.014, 0.6);
  tone(out, { freq: (t) => f * (1 - 0.05 * Math.exp(-t / 0.02)), amp: (t) => env(t) * fade(t), wave: TUBA });
  return noise(out, { dur: 0.03, kind: 'low', cut: 900, amp: hit(0.002, 0.008, 0.3) });
}

/** Plucked bass with a wooden belly. */
export function upright(f, s) {
  const out = silence(s + 0.07);
  const env = held(0.002, s, 0.065);
  tone(out, { freq: glide([0, f * 1.03], [0.04, f]), amp: (t) => env(t) * hit(0.004, 0.32)(t), wave: TUBA });
  mix(out, pluck(f, s + 0.07, { bright: 0.35, d: 0.45, where: 0.3 }), 0, 0.5);
  return trim(ring(out, { modes: [[210, 0.16, 0.03], [390, 0.1, 0.02]] }), 0.0005, 0.03);
}

/** Two lips and a tune, slightly full of itself. */
export function whistle(f, s) {
  const out = silence(s + 0.07);
  const env = held(0.022, s, 0.06);
  const shake = wobble(5.7, 0.011, 0.16);
  const scoop = (t) => 1 - 0.055 * Math.exp(-t / 0.024);
  tone(out, { freq: (t) => f * scoop(t) * shake(t), amp: env, wave: FLUTE });
  return noise(out, { dur: s + 0.06, cut: f * 1.02, q: 5, amp: (t) => 0.3 * env(t) });
}

/** Little metal bars and a hard mallet. */
export function glock(f) {
  const ringing = Math.min(1.1, 700 / f);
  const out = silence(ringing * 2.4);
  ring(out, { modes: [[f, 1, ringing * 0.5], [f * 2.756, 0.4, ringing * 0.16], [f * 5.404, 0.14, ringing * 0.06]], soft: 0.001 });
  noise(out, { dur: 0.01, cut: 3800, q: 0.8, amp: hit(0.0005, 0.002, 0.25) });
  return trim(out, 0, 0.05);
}

/** Wooden bars, soft mallet. */
export function marimba(f) {
  const out = silence(0.6);
  ring(out, { modes: [[f, 1, 0.13], [f * 3.93, 0.22, 0.035], [f * 9.2, 0.05, 0.012]], soft: 0.002 });
  noise(out, { dur: 0.02, kind: 'low', cut: 1400, amp: hit(0.001, 0.005, 0.3) });
  return trim(out, 0, 0.05);
}

/** A long zither string, picked, with the small dip a finger adds. */
export function zither(f, s) {
  const out = pluck(f, Math.max(0.5, s + 0.3), { bright: 0.5, d: 0.42, where: 0.14, seed: Math.round(f) });
  ring(out, { modes: [[f, 0.3, 0.22]], soft: 0.002 });
  ring(out, { modes: [[330, 0.12, 0.03], [610, 0.08, 0.02]] });
  return trim(out, 0.0005, 0.12);
}

/** Four short nylon strings on a small box. */
export function ukulele(f, s) {
  const out = pluck(f, s + 0.16, { bright: 0.42, d: 0.24, where: 0.3, seed: Math.round(f) });
  ring(out, { modes: [[f, 0.35, 0.12], [430, 0.16, 0.025], [780, 0.1, 0.015]], soft: 0.0015 });
  return trim(out, 0.0008, 0.09);
}

/** Bowed strings, plucked instead. */
export function pizzicato(f) {
  const out = pluck(f, 0.4, { bright: 0.28, d: 0.13, where: 0.36, seed: Math.round(f) });
  ring(out, { modes: [[f, 0.5, 0.09], [290, 0.14, 0.03]], soft: 0.002 });
  return trim(out, 0.0008, 0.06);
}

/** Electric piano chords, short and round. */
export function keys(f, s) {
  const out = silence(s + 0.09);
  const env = held(0.004, s, 0.08);
  tone(out, { freq: f, amp: (t) => env(t) * hit(0.004, 0.5)(t), wave: FLUTE });
  tone(out, { freq: f * 1.003, amp: (t) => env(t) * hit(0.004, 0.16, 0.5)(t), wave: PIPE });
  return ring(out, { modes: [[f * 7.02, 0.07, 0.03]] });
}

// ---------------------------------------------------------------- drums

export function kick() {
  const out = silence(0.3);
  tone(out, { freq: glide([0, 230], [0.018, 120], [0.09, 62]), amp: hit(0.001, 0.075) });
  noise(out, { dur: 0.02, kind: 'low', cut: 2600, amp: hit(0.0005, 0.004, 0.5) });
  return trim(squash(out, 1.6), 0, 0.05);
}

/** A foot on a wooden deck. */
export function stomp(v) {
  const out = silence(0.32);
  tone(out, { freq: glide([0, 180], [0.03, 98], [0.12, 76]), amp: hit(0.002, 0.06) });
  ring(out, { modes: [[164 + v * 7, 0.5, 0.05], [293, 0.3, 0.03], [452, 0.18, 0.018]] });
  noise(out, { dur: 0.06, kind: 'low', cut: 900, amp: hit(0.001, 0.015, 0.8), seed: 3 + v });
  return trim(squash(out, 1.5), 0, 0.05);
}

export function snare(v) {
  const out = silence(0.24);
  tone(out, { freq: glide([0, 290], [0.02, 215]), amp: hit(0.001, 0.035, 0.6) });
  noise(out, { cut: 2100, q: 0.6, amp: hit(0.001, 0.05), seed: 11 + v });
  noise(out, { kind: 'high', cut: 5200, amp: hit(0.001, 0.04, 0.35), seed: 23 + v });
  return trim(out, 0, 0.04);
}

export function rim(v) {
  const out = silence(0.12);
  ring(out, { modes: [[1240 + v * 15, 0.8, 0.012], [1860, 0.5, 0.009], [520, 0.5, 0.014]] });
  return noise(out, { dur: 0.02, cut: 3000, amp: hit(0.0005, 0.003, 0.4), seed: 5 + v });
}

export function hat(v) {
  return noise(silence(0.07), { kind: 'high', cut: 7200, amp: hit(0.0008, 0.014), seed: 31 + v });
}

export function openHat(v) {
  return trim(noise(silence(0.3), { kind: 'high', cut: 6400, amp: hit(0.001, 0.09), seed: 41 + v }), 0, 0.05);
}

export function shaker(v) {
  return noise(silence(0.11), { cut: 6200, q: 0.9, amp: line([0, 0], [0.018, 1], [0.045, 0.3], [0.1, 0]), seed: 51 + v });
}

export function tambourine(v) {
  const out = silence(0.24);
  ring(out, { modes: [[5150, 0.2, 0.05], [6730 + v * 40, 0.2, 0.06], [8240, 0.16, 0.05], [9870, 0.12, 0.04]], soft: 0.002 });
  noise(out, { kind: 'high', cut: 6000, amp: hit(0.0015, 0.045, 0.6), seed: 61 + v });
  return trim(out, 0, 0.05);
}

/** One pair of hands, or with `v` high a few of them. */
export function clap(v) {
  const out = silence(0.3);
  const r = rand(700 + v * 13);
  for (let person = 0; person < 4; person++) {
    const cut = 950 + r() * 900;
    const late = r() * 0.016;
    for (const at of [0, 0.008, 0.017]) noise(out, { at: at + late, dur: 0.04, cut, q: 1.3, amp: hit(0.0006, 0.005, 0.5), seed: 71 + person + v * 5 });
    noise(out, { at: 0.024 + late, dur: 0.2, cut: cut * 1.05, q: 1.1, amp: hit(0.001, 0.04, 0.42), seed: 83 + person + v * 5 });
  }
  return trim(out, 0, 0.05);
}

export function snap(v) {
  const out = silence(0.12);
  noise(out, { cut: 2300 + v * 60, q: 2.6, amp: hit(0.0006, 0.013), seed: 91 + v });
  return noise(out, { dur: 0.03, cut: 1200, q: 1.5, amp: hit(0.0006, 0.007, 0.5), seed: 97 + v });
}

/** Woodblocks, tuned: pass how high. */
export function block(f) {
  const out = silence(0.14);
  ring(out, { modes: [[f, 1, 0.022], [f * 1.52, 0.4, 0.012], [f * 2.63, 0.2, 0.007]], soft: 0.0005 });
  return noise(out, { dur: 0.01, cut: f * 2, q: 0.8, amp: hit(0.0004, 0.002, 0.3) });
}

export function cowbell() {
  const out = silence(0.25);
  tone(out, { freq: 562, amp: hit(0.001, 0.045, 0.6), wave: BUZZ });
  tone(out, { freq: 843, amp: hit(0.001, 0.06, 0.6), wave: BUZZ });
  return trim(filter(out, { cut: 1150, q: 1.1 }), 0, 0.05);
}

export function triangle() {
  const out = silence(1);
  return trim(ring(out, { modes: [[3940, 0.5, 0.3], [5870, 0.4, 0.22], [8410, 0.25, 0.14]], soft: 0.001 }), 0, 0.2);
}

export function crash(v) {
  const out = silence(1.5);
  noise(out, { kind: 'high', cut: 4200, amp: hit(0.003, 0.3, 0.5), seed: 101 + v });
  noise(out, { cut: 6800, q: 0.7, amp: hit(0.003, 0.16, 0.5), seed: 107 + v });
  const r = rand(37);
  ring(out, { modes: Array.from({ length: 9 }, () => [2600 + r() * 6400, 0.09, 0.15 + r() * 0.25]), soft: 0.003 });
  return trim(out, 0, 0.4);
}

/** The bell on a ship's bridge. */
export function shipBell() {
  const f = 880;
  const out = silence(2.4);
  ring(out, { modes: [[f, 1, 0.6], [f * 2.02, 0.5, 0.4], [f * 2.42, 0.35, 0.3], [f * 3.01, 0.25, 0.18], [f * 4.53, 0.12, 0.1]], soft: 0.001 });
  return trim(out, 0, 0.6);
}
