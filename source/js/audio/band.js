// Plays a tune from songs.js on the instruments in instruments.js, into two arrays of samples.
//
// A tune is counted in steps: `beat` steps make a beat, `bar` steps a bar, `tempo` is beats a minute.
//   chords   one name for each bar, or two with a comma for a bar in halves: 'C Am7 Dm7,G7 C'
//   parts    who plays what:
//     play     the instrument
//     notes    a melody: 'c5:2 e5:2 r:2 | g5:6'. A note and its steps, r rests. ! is loud, ? soft
//     strum    chords in a rhythm: '..x.x.'. x plays, X loud, o soft, - holds on, . rests
//     beat     drums in a rhythm, written the same way. `pitch` for the ones that have one
//     A bar can be repeated: '..x.x. *7 | x.x.x.'. Rhythms start over when they run out.
//     level    decibels, pan -1..1, wet 0..1 how much of the room is heard
//     gate     how much of its length a note sounds, up: semitones added to every note
//     under    this many notes of the chord are added below each melody note
//     low, high, voices   where a strummed chord sits and how many notes it has
//     roll     seconds between the notes of a strummed chord
//   swing    how much later every second step comes, as a share of a step
//   room     seconds the room rings on
//   level    decibels that bring the whole tune to the loudness all tunes share

import * as instruments from './instruments.js';
import { RATE, Room, db, hz, rand, trim } from './synth.js';

const NOTE = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
// What a chord is made of, the notes that matter most first.
const CHORD = {
  '': [4, 0, 7], m: [3, 0, 7], 7: [4, 10, 0, 7], m7: [3, 10, 7, 0], maj7: [4, 11, 7, 0], 6: [4, 9, 0, 7], m6: [3, 9, 0, 7],
  9: [4, 10, 2, 7], add9: [4, 2, 7, 0], sus4: [5, 0, 7], '7sus': [5, 10, 0, 7], o7: [3, 6, 9, 0], m7b5: [3, 10, 6, 0],
};
const LOUD = { x: 1, X: 1.4, o: 0.5 };
const TAIL = 1.4; // seconds that are added for the last notes to die away
const SLICE = 12000; // samples finished in one go
const SHELF = 0.36; // where the top end begins: about 2300 Hz
const SPARKLE = 0.8; // how much of it is added

const semis = (name) => NOTE[name[0].toLowerCase()] + (name[1] === '#' ? 1 : name[1] === 'b' ? -1 : 0);

export function midi(name) {
  return semis(name) + 12 * (+name.slice(-1) + 1);
}

/** 'F#m7' or 'C/G' as { root, tones: [0..11, ...] }, the most telling notes first. */
export function chord(name) {
  const [, root, kind] = /^([A-G][#b]?)([^/]*)/.exec(name);
  const at = semis(root) + 12;
  return { root: at % 12, tones: CHORD[kind].map((t) => (at + t) % 12) };
}

const bars = (text) => text.split('|').flatMap((b) => {
  const [, body, , n] = /^\s*(.*?)\s*(\*\s*(\d+))?\s*$/s.exec(b);
  return Array(+(n || 1)).fill(body);
});

/** The chord names of every bar, halved bars as lists of two. */
export const chart = (tune) => tune.chords.trim().split(/\s+/).map((c) => c.split(','));

/** A melody as [{ step, len, midi, loud }]. */
function readNotes(text, bar) {
  const out = [];
  bars(text).forEach((body, b) => {
    let step = b * bar;
    for (const word of body.split(/\s+/)) {
      const [, name, len, mark] = /^([a-g][#b]?\d|r)(?::(\d+))?([!?]?)$/.exec(word);
      if (name !== 'r') out.push({ step, len: +(len || 1), midi: midi(name), loud: mark === '!' ? LOUD.X : mark === '?' ? LOUD.o : 1 });
      step += +(len || 1);
    }
  });
  return out;
}

/** A rhythm, repeated for `total` steps, as [{ step, len, loud }]. */
function readRhythm(text, total) {
  const line = bars(text).join('').replace(/\s/g, '');
  const out = [];
  for (let step = 0; step < total; step++) {
    const c = line[step % line.length];
    if (c === '-' && out.length) out[out.length - 1].len++;
    else if (LOUD[c]) out.push({ step, len: 1, loud: LOUD[c] });
  }
  return out;
}

/**
 * Lays out the chords so that every voice moves as little as it can from one to the next. Goes
 * through the tune twice: the second time round, the first chord follows on from the last.
 */
export function voicings(names, { low = 'g3', high = 'c5', voices = 3 } = {}) {
  const lo = midi(low);
  const hi = midi(high);
  let last = null;
  const out = [];
  for (const name of [...names, ...names]) {
    const tones = chord(name).tones.slice(0, voices);
    let best = null;
    let least = Infinity;
    for (const v of stacks(tones, lo, hi)) {
      let cost = Math.abs((v[0] + v[v.length - 1]) / 2 - (lo + hi) / 2) * 0.35 + Math.max(0, v[v.length - 1] - v[0] - 12) * 2;
      if (last) {
        for (let i = 0; i < v.length; i++) {
          cost += Math.abs(v[i] - last[Math.min(i, last.length - 1)]);
          // Two voices marching along in fifths or octaves sound like one.
          for (let j = 0; j < i; j++) if (v[i] !== last[i] && (v[i] - v[j]) % 12 % 7 === 0 && v[i] - v[j] === last[i] - last[j]) cost += 3;
        }
      }
      if (cost < least) {
        least = cost;
        best = v;
      }
    }
    out.push((last = best));
  }
  return out.slice(names.length);
}

// Every way to put each of the notes once between lo and hi, lowest first.
function stacks(tones, lo, hi) {
  let sets = [[]];
  for (const t of tones) {
    const next = [];
    for (let m = lo + ((t - lo) % 12 + 12) % 12; m <= hi; m += 12) for (const s of sets) next.push([...s, m]);
    sets = next;
  }
  return sets.map((s) => s.sort((a, b) => a - b)).filter((s) => s.every((m, i) => !i || m - s[i - 1] > 0));
}

/** The notes of the chord that fit below a melody note without rubbing against it. */
function below(name, top, count) {
  const { tones } = chord(name);
  const out = [];
  for (let m = top - 3; out.length < count && m > top - 15; m--) if (tones.includes(m % 12) && (!out.length || out[out.length - 1] - m > 2)) out.push(m);
  return out;
}

/** Everything that is played, as [{ part, step, len, midi (or 0), loud, late (seconds) }]. */
export function score(tune) {
  const names = chart(tune);
  const total = names.length * tune.bar;
  const at = (step) => {
    const list = names[Math.floor(step / tune.bar) % names.length];
    return list[Math.floor(((step % tune.bar) / tune.bar) * list.length)];
  };
  const out = [];
  for (const part of tune.parts) {
    if (part.notes) {
      for (const n of readNotes(part.notes, tune.bar)) {
        const m = n.midi + (part.up || 0);
        out.push({ ...n, part, midi: m });
        for (const u of below(at(n.step), m, part.under || 0)) out.push({ ...n, part, midi: u, loud: n.loud * 0.6 });
      }
    } else if (part.strum) {
      const flat = names.flat();
      const laid = voicings(flat, part);
      const index = [];
      names.forEach((list, b) => list.forEach((c, i) => index.push(b * tune.bar + (i * tune.bar) / list.length)));
      for (const h of readRhythm(part.strum, total)) {
        let k = index.length - 1;
        while (index[k] > h.step) k--;
        laid[k].forEach((m, i) => out.push({ ...h, part, midi: m, late: i * (part.roll || 0) }));
      }
    } else for (const h of readRhythm(part.beat, total)) out.push({ ...h, part, midi: 0 });
  }
  return { notes: out, total };
}

/** Seconds a step takes: a whole number of samples, so that tunes and loops of the same tempo stay together. */
export const stepTime = (tune) => Math.round((RATE * 60) / tune.tempo / tune.beat) / RATE;

/**
 * Plays a tune and returns [left, right]. Stops for breath (yields) after every few notes, so it
 * can be spread over many frames. With `loop` what rings on past the end is laid over the start.
 */
export function* perform(tune, loop = true) {
  const { notes, total } = score(tune);
  const step = Math.round(stepTime(tune) * RATE);
  const n = total * step + (loop ? 0 : Math.round(TAIL * RATE));
  const left = new Float32Array(n);
  const right = new Float32Array(n);
  const send = new Float32Array(n);
  const heard = new Map(); // notes that come back are played once and copied
  const r = rand(tune.tempo * 31 + total);
  let work = 0;
  for (const { part, step: s, len, midi: m, loud, late = 0 } of notes) {
    const long = Math.max(0.03, (len * step * (part.gate || 0.9)) / RATE);
    const shade = m ? 0 : s % 5;
    const key = `${part.play} ${m || part.pitch || shade} ${m ? len + (part.gate || 0.9) : 0}`;
    let sound = heard.get(key);
    if (!sound) {
      sound = instruments[part.play](m ? hz(m) : part.pitch || shade, long);
      heard.set(key, sound);
      yield;
    }
    // People are never quite on time, and never hit twice as hard.
    const at = s * step + Math.round((late + r() * 0.006) * RATE + (s % 2 ? (tune.swing || 0) * step : 0));
    const g = db(part.level || 0) * loud * (0.93 + r() * 0.14);
    const angle = (((part.pan || 0) + 1) * Math.PI) / 4;
    lay(left, sound, at, g * Math.cos(angle));
    lay(right, sound, at, g * Math.sin(angle));
    if (part.wet) lay(send, sound, at, g * part.wet);
    work += sound.length;
    if (work > 60000) {
      work = 0;
      yield;
    }
  }
  heard.clear();
  // The room. A loop starts with the room still ringing from its own last bar.
  const space = new Room({ d: tune.room || 0.9, shade: 0.4 });
  if (loop) space.run(send, n - Math.round(TAIL * RATE), n, null, null, 0);
  for (let i = 0; i < n; i += SLICE) {
    space.run(send, i, Math.min(n, i + SLICE), left, right, 0.5);
    yield;
  }
  const gain = db(tune.level || 0);
  for (const side of [left, right]) {
    let low = 0;
    for (let i = n - 200; loop && i < n; i++) low += (side[i] - low) * SHELF;
    for (let i = 0; i < n; i += SLICE) {
      low = polish(side, i, Math.min(n, i + SLICE), gain, low);
      yield;
    }
    if (!loop) trim(side, 0, 0.15);
  }
  return [left, right];
}

// Brings out the top end, sets the final level and rounds off the few peaks that stick out.
// `low` is what a filter has kept of the samples before: pass it on from slice to slice.
function polish(side, from, to, gain, low) {
  for (let i = from; i < to; i++) {
    low += (side[i] - low) * SHELF;
    const x = (side[i] + (side[i] - low) * SPARKLE) * gain;
    side[i] = x > 0.6 || x < -0.6 ? (x < 0 ? -1 : 1) * (0.6 + 0.32 * Math.tanh((Math.abs(x) - 0.6) / 0.32)) : x;
  }
  return low;
}

// Adds a sound at a place; what sticks out at the end goes round to the beginning.
function lay(out, sound, at, gain) {
  const n = out.length;
  let i = at % n;
  for (let k = 0; k < sound.length; i = 0) {
    const run = Math.min(sound.length - k, n - i);
    for (let j = 0; j < run; j++) out[i + j] += sound[k + j] * gain;
    k += run;
  }
}
