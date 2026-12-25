// Building blocks for making sound out of plain arithmetic. A sound is a Float32Array with RATE
// samples a second. Nothing here needs a browser, so it runs in a worker, on the page and in Node.
//
// Where an option says "curve", give a number or a function of the seconds since the start.

import { rand } from '../sim/arenas.js';

export { rand };

export const RATE = 32000;
const BLOCK = 16; // samples between two looks at a curve; the steps in between are straight lines
const TAU = Math.PI * 2;

export const silence = (seconds) => new Float32Array(Math.ceil(seconds * RATE));
export const curve = (v) => (typeof v === 'function' ? v : () => v);
/** Decibels to a factor. */
export const db = (v) => Math.pow(10, v / 20);
/** MIDI note number to Hz; 69 is the A above middle C. */
export const hz = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

// ---------------------------------------------------------------- curves

function through(pts, between) {
  return (t) => {
    if (t <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++) {
      const [t1, v1] = pts[i];
      if (t < t1) return between(pts[i - 1][1], v1, (t - pts[i - 1][0]) / (t1 - pts[i - 1][0]));
    }
    return pts[pts.length - 1][1];
  };
}
/** Straight lines through [seconds, value] points. */
export const line = (...pts) => through(pts, (a, b, k) => a + (b - a) * k);
/** The same in equal ratios, which is how ears hear pitch. */
export const glide = (...pts) => through(pts, (a, b, k) => a * Math.pow(b / a, k));
/** Up to `g` within `a` seconds, then fading to a third every `d` seconds. */
export const hit = (a, d, g = 1) => (t) => g * (t < a ? t / a : Math.exp((a - t) / d));
/** Up to `g` within `a` seconds, steady until `end`, gone `r` seconds later. */
export const held = (a, end, r, g = 1) => (t) => g * (t < a ? t / a : t < end ? 1 : Math.max(0, 1 - (t - end) / r) ** 1.6);

// ---------------------------------------------------------------- tones

const SIZE = 2048;
const WHEEL = Float32Array.from({ length: SIZE }, (_, i) => Math.sin((i / SIZE) * TAU));

/**
 * A steady timbre: `amps(n, freq)` says how loud harmonic n is, or give a list. Harmonics that
 * would land above hearing are left out for each octave, so high notes stay clean.
 */
export function timbre(amps) {
  const loud = typeof amps === 'function' ? amps : (n) => amps[n - 1] || 0;
  const count = typeof amps === 'function' ? 40 : amps.length;
  const tables = new Map();
  return (freq) => {
    const octave = Math.max(4, Math.ceil(Math.log2(Math.max(1, freq)) * 2)); // a table for every half octave
    let table = tables.get(octave);
    if (table) return table;
    table = new Float32Array(SIZE + 1);
    const top = Math.pow(2, octave / 2);
    let sum = 0;
    for (let n = 1; n <= count && (n === 1 || n * top < RATE * 0.46); n++) {
      const a = loud(n, top * 0.84);
      if (Math.abs(a) < 0.001) continue;
      sum += a * a;
      // Harmonics start at scattered points of their cycle: same sound, much lower peaks.
      const from = n === 1 ? 0 : (n * n * 199) % SIZE;
      for (let i = 0; i < SIZE; i++) table[i] += a * WHEEL[(from + i * n) % SIZE];
    }
    const even = 1 / Math.sqrt(sum || 1);
    for (let i = 0; i < SIZE; i++) table[i] *= even;
    table[SIZE] = table[0];
    tables.set(octave, table);
    return table;
  };
}
const SINE = timbre([1]);

/** Adds a tone. freq and amp are curves, wave a timbre, `at` and `dur` seconds. */
export function tone(out, { at = 0, dur = out.length / RATE - at, freq, amp = 1, wave = SINE, phase = 0 }) {
  const f = curve(freq);
  const g = curve(amp);
  let i = Math.round(at * RATE);
  const end = Math.min(out.length, i + Math.round(dur * RATE));
  let p = phase;
  let f0 = f(0) / RATE;
  let a0 = g(0);
  for (let n = BLOCK; i < end; n += BLOCK) {
    const f1 = f(n / RATE) / RATE;
    const stop = Math.min(end, i + BLOCK);
    const a1 = stop === end && end < out.length ? 0 : g(n / RATE); // no click where it is cut off
    const table = wave(f1 * RATE);
    const df = (f1 - f0) / BLOCK;
    const da = (a1 - a0) / BLOCK;
    for (; i < stop; i++) {
      const x = p * SIZE;
      const k = x | 0;
      out[i] += a0 * (table[k] + (table[k + 1] - table[k]) * (x - k));
      f0 += df;
      a0 += da;
      p += f0;
      if (p >= 1) p -= 1;
    }
    f0 = f1;
    a0 = a1;
  }
  return out;
}

// ---------------------------------------------------------------- noise and filters

/** Runs `src` (null for white noise) through a moving filter and adds it to `out`. */
function sweep(out, src, { at = 0, dur = out.length / RATE - at, amp = 1, kind = 'band', cut, q = 0.8, seed = 1 }, add) {
  const c = curve(cut);
  const g = curve(amp);
  let i = Math.round(at * RATE);
  const end = Math.min(out.length, i + Math.round(dur * RATE));
  let s = (seed * 0x9e3779b1) | 1;
  let z1 = 0;
  let z2 = 0;
  let a0 = g(0);
  const k = 1 / q;
  const low = kind === 'low' ? 1 : 0;
  const band = kind === 'band' ? k : 0;
  const high = kind === 'high' ? 1 : 0;
  for (let n = BLOCK; i < end; n += BLOCK) {
    const w = Math.tan((Math.PI * Math.min(c(n / RATE), RATE * 0.45)) / RATE);
    const b1 = 1 / (1 + w * (w + k));
    const b2 = w * b1;
    const b3 = w * b2;
    const stop = Math.min(end, i + BLOCK);
    const a1 = stop === end && end < out.length ? 0 : g(n / RATE);
    const da = (a1 - a0) / BLOCK;
    for (; i < stop; i++) {
      let x;
      if (src) x = src[i];
      else {
        s ^= s << 13;
        s ^= s >>> 17;
        s ^= s << 5;
        x = s / 2147483648;
      }
      const v3 = x - z2;
      const v1 = b1 * z1 + b2 * v3;
      const v2 = z2 + b2 * z1 + b3 * v3;
      z1 = 2 * v1 - z1;
      z2 = 2 * v2 - z2;
      const y = a0 * (low * v2 + band * v1 + high * (x - k * v1 - v2));
      out[i] = add ? out[i] + y : y;
      a0 += da;
    }
    a0 = a1;
  }
  return out;
}

/** Adds filtered noise. kind 'low' | 'band' | 'high', cut (Hz) and amp are curves, q the sharpness. */
export const noise = (out, opts) => sweep(out, null, opts, true);
/** Filters a whole sound in place, with the same options. */
export const filter = (out, opts) => sweep(out, out, opts, false);

/** Adds things that ring when struck: modes are [Hz, loudness, seconds until a third is left]. up: a factor for all the Hz. */
export function ring(out, { at = 0, modes, up = 1, amp = 1, soft = 0.0008 }) {
  const from = Math.round(at * RATE);
  const rise = Math.max(1, soft * RATE);
  for (const [hertz, a, d] of modes) {
    const f = hertz * up;
    if (f > RATE * 0.46) continue;
    const r = Math.exp(-1 / (d * RATE));
    const w = (TAU * f) / RATE;
    const c = 2 * r * Math.cos(w);
    const rr = r * r;
    let y1 = 0;
    let y2 = -Math.sin(w) / r;
    const g = a * amp;
    const end = Math.min(out.length, from + Math.ceil(d * RATE * 7));
    for (let i = from; i < end; i++) {
      const y = c * y1 - rr * y2;
      y2 = y1;
      y1 = y;
      const k = i - from;
      out[i] += y * g * (k < rise ? k / rise : 1);
    }
  }
  return out;
}

/**
 * A plucked string. bright 0..1 how sharp the pick is, d seconds until a third is left,
 * where: the point it is picked at, 0..0.5 of its length.
 */
export function pluck(freq, seconds, { bright = 0.6, d = 0.5, where = 0.18, seed = 3 } = {}) {
  const out = silence(seconds);
  // The loop is one cycle long less the half sample its averaging costs; an all-pass makes up
  // the odd fraction, or high strings would be badly out of tune.
  const cycle = RATE / freq - 0.5;
  const n = Math.max(2, Math.floor(cycle - 0.2));
  const frac = cycle - n;
  const ap = (1 - frac) / (1 + frac);
  const string = new Float32Array(n);
  const r = rand(seed * 977 + 5);
  let y = 0;
  for (let i = 0; i < n; i++) {
    y += (r() * 2 - 1 - y) * (0.12 + bright * 0.88);
    string[i] = y;
  }
  const comb = Math.max(1, Math.round(n * where));
  const start = string.slice();
  // Averaged over three neighbours: a finger tip, not a needle.
  const push = (i) => (start[i % n] * 2 + start[(i + 1) % n] + start[(i + n - 1) % n]) / 4;
  let mean = 0;
  for (let i = 0; i < n; i++) {
    string[i] = push(i) - push(i + n - comb);
    mean += string[i] / n;
  }
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs((string[i] -= mean)));
  const keep = Math.exp(-1 / (d * freq));
  let last = 0;
  let x1 = 0;
  let y1 = 0;
  for (let i = 0, p = 0; i < out.length; i++) {
    const x = string[p];
    out[i] = x / peak;
    const avg = (x + last) * 0.5 * keep;
    last = x;
    const v = ap * avg + x1 - ap * y1;
    x1 = avg;
    y1 = v;
    string[p] = v;
    if (++p === n) p = 0;
  }
  return out;
}

// ---------------------------------------------------------------- finishing

/** Adds one sound to another, `at` seconds in. */
export function mix(out, sound, at = 0, gain = 1) {
  const from = Math.round(at * RATE);
  const n = Math.min(sound.length, out.length - from);
  for (let i = 0; i < n; i++) out[from + i] += sound[i] * gain;
  return out;
}

/** Rounds peaks off, softly: 1 barely, 4 a lot. Adds the overtones small speakers need for deep sounds. */
export function squash(out, drive) {
  const even = 1 / Math.tanh(drive);
  let was = 0;
  let y = 0;
  for (let i = 0; i < out.length; i++) {
    const x = Math.tanh(out[i] * drive) * even;
    y = x - was + 0.996 * y; // rounding pushes an uneven wave off centre, this lets it drift back
    was = x;
    out[i] = y;
  }
  return out;
}

/** Fades the ends, so nothing starts or stops with a click. */
export function trim(out, a = 0.001, r = 0.02) {
  const na = Math.round(a * RATE);
  const nr = Math.min(out.length, Math.round(r * RATE));
  for (let i = 0; i < na; i++) out[i] *= i / na;
  for (let i = 0; i < nr; i++) out[out.length - 1 - i] *= i / nr;
  return out;
}

/** Makes a sound that can go round and round: its last `s` seconds melt into its beginning. */
export function seamless(out, s) {
  const n = Math.round(s * RATE);
  const len = out.length - n;
  const loop = out.slice(0, len);
  for (let i = 0; i < n; i++) {
    const k = (i / n) * (Math.PI / 2);
    loop[i] = out[i] * Math.sin(k) + out[len + i] * Math.cos(k);
  }
  return loop;
}

// A little room: four echoing lines that keep swapping what they hold.
const LINES = [1123, 1429, 1787, 2161];

/** The room's own sound for `input`, left and right. d: seconds of ringing, shade: 0 bright .. 1 dull. */
export class Room {
  constructor({ d = 0.9, shade = 0.45, size = 1 } = {}) {
    this.lines = LINES.map((n) => new Float32Array(Math.round(n * size)));
    this.at = [0, 0, 0, 0];
    this.dull = [0, 0, 0, 0];
    this.keep = this.lines.map((l) => Math.pow(0.001, l.length / (d * RATE)));
    this.shade = shade;
  }

  /** Runs samples from..to of `input` through; the sound is added to left and right (may be one array). */
  run(input, from, to, left, right, gain) {
    const [l0, l1, l2, l3] = this.lines;
    const [k0, k1, k2, k3] = this.keep;
    let [p0, p1, p2, p3] = this.at;
    let [d0, d1, d2, d3] = this.dull;
    const s = this.shade;
    for (let i = from; i < to; i++) {
      d0 += (l0[p0] - d0) * (1 - s);
      d1 += (l1[p1] - d1) * (1 - s);
      d2 += (l2[p2] - d2) * (1 - s);
      d3 += (l3[p3] - d3) * (1 - s);
      const half = (d0 + d1 + d2 + d3) * 0.5;
      const x = input[i] * 0.5;
      l0[p0] = x + (d0 - half) * k0;
      l1[p1] = x + (d1 - half) * k1;
      l2[p2] = -x + (d2 - half) * k2;
      l3[p3] = -x + (d3 - half) * k3;
      if (left) {
        left[i] += (d0 - d2) * gain;
        right[i] += (d1 - d3) * gain;
      }
      if (++p0 === l0.length) p0 = 0;
      if (++p1 === l1.length) p1 = 0;
      if (++p2 === l2.length) p2 = 0;
      if (++p3 === l3.length) p3 = 0;
    }
    this.at = [p0, p1, p2, p3];
    this.dull = [d0, d1, d2, d3];
  }
}

/** Puts a short sound into a room. The array must be long enough to hold the echo. */
export function room(out, gain, opts) {
  const wet = new Float32Array(out.length);
  new Room(opts).run(out, 0, out.length, wet, wet, gain * 0.7);
  return mix(out, wet);
}

// ---------------------------------------------------------------- loudness

/**
 * How loud a sound seems, in decibels: the loudest eighth of a second (or the average of a whole
 * piece), heard through a filter that ignores the deep notes a phone cannot play anyway.
 */
export function loudness(channels, whole = false) {
  const n = channels[0].length;
  const both = channels.length === 1 ? 2 : 1; // a single channel comes out of both speakers
  const win = Math.round(RATE * 0.125);
  const w = Math.tan((Math.PI * 160) / RATE);
  const a = 1 / (1 + w);
  const b = (1 - w) * a;
  const energy = new Float32Array(Math.ceil(n / 160) + 1); // in steps of 5 ms
  for (const ch of channels) {
    let x1 = 0;
    let y1 = 0;
    let y2 = 0;
    let z1 = 0;
    for (let i = 0; i < n; i++) {
      const y = a * (ch[i] - x1) + b * y1;
      x1 = ch[i];
      const z = a * (y - y1) + b * z1;
      y1 = y;
      z1 = z;
      // Ears are keener on the upper middle: add some of the slope.
      const v = z + 0.6 * (z - y2);
      y2 = z;
      energy[(i / 160) | 0] += v * v * both;
    }
  }
  if (whole) {
    let sum = 0;
    for (const e of energy) sum += e;
    return 10 * Math.log10(sum / n + 1e-12);
  }
  const span = Math.round(win / 160);
  let sum = 0;
  let top = 0;
  for (let i = 0; i < energy.length; i++) {
    sum += energy[i];
    if (i >= span) sum -= energy[i - span];
    top = Math.max(top, sum);
  }
  return 10 * Math.log10(top / win + 1e-12);
}

/** Brings a sound to `want` decibels of loudness, rounding off what would stick out above `peak`. */
export function level(channels, want, { whole = false, peak = 0.94 } = {}) {
  const g = db(want - loudness(channels, whole));
  const knee = peak * 0.72;
  const span = peak - knee;
  for (const ch of channels) {
    for (let i = 0; i < ch.length; i++) {
      const x = ch[i] * g;
      const m = x < 0 ? -x : x;
      ch[i] = m <= knee ? x : (x < 0 ? -1 : 1) * (knee + span * Math.tanh((m - knee) / span));
    }
  }
  return channels;
}
