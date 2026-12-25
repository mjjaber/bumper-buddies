// Makes sounds ahead of time, so that playing one is only a matter of starting it.
//
// The work is done by a worker, which leaves the page free to draw. Where a page may not have
// one, the same work is done here in bites of a few thousandths of a second.
//
// A sound is asked for by name: 'boink#2' (an effect, third take), 'song/rink', 'rush/rink'.

import { EFFECTS } from './effects.js';
import { SONGS, RUSH } from './songs.js';
import { perform } from './band.js';
import { RATE, level } from './synth.js';

const BITE = 3; // milliseconds of work between two rests
const REST = 12; // milliseconds left to the page
const PATIENCE = 8000; // milliseconds a new worker may take for its first sound
const AHEAD = 6; // sounds the worker is given at once, so that it has work while the page is busy building an arena
const file = () => new URL('./worker.js', import.meta.url).href;
// Some pages may not start a worker from a file, but from a few lines of code that fetch the file. What is
// said to it before the file has arrived is kept, and an error is thrown where the page can see it.
const courier = (url) => `const early = [];
onmessage = (e) => early.push(e);
import('${url}').then(() => early.forEach((e) => onmessage(e)), (err) => setTimeout(() => { throw err; }));`;
const WAYS = [
  () => new Worker(file(), { type: 'module' }),
  () => new Worker(URL.createObjectURL(new Blob([courier(file())], { type: 'text/javascript' }))),
];

/** Makes one sound and returns its channels. Pauses (yields) often, so it can be spread out. */
export function* make(id) {
  const [kind, name] = id.split('/');
  if (kind === 'song') return yield* perform(SONGS[name]);
  if (kind === 'rush') return yield* perform(RUSH[name]);
  const [effect, take] = id.split('#');
  const { loud, loop, tune, make: recipe } = EFFECTS[effect];
  let channels;
  if (tune) channels = yield* perform(tune(+take), false);
  else {
    const sound = recipe(+take);
    channels = [sound.next ? yield* sound : sound];
  }
  yield;
  level(channels, loud);
  return loop ? channels : untilQuiet(channels);
}

/** The same, all in one go. */
export function makeNow(id) {
  const job = make(id);
  let step = job.next();
  while (!step.done) step = job.next();
  return step.value;
}

// Cuts off what nobody can hear at the end.
function untilQuiet(channels) {
  let n = channels[0].length;
  while (n > RATE * 0.05 && channels.every((c) => Math.abs(c[n - 1]) < 0.002)) n--;
  return channels.map((c) => c.slice(0, n));
}

export class Renderer {
  /** ready(id, channels) is called with every sound that is done. */
  constructor(ready) {
    this.ready = ready;
    this.queue = []; // names, the most urgent first
    this.begun = new Set(); // in hand or done, and not forgotten since
    this.hand = []; // what the worker is working on
    this.ways = [...WAYS];
    this.hire();
  }

  /** Says what will be needed, the most urgent first. What was asked for earlier and is not in the list is let go. */
  want(ids) {
    this.queue = [...new Set(ids)].filter((id) => !this.begun.has(id));
    this.next();
  }

  /** The sound was thrown away; it may be asked for again. */
  forget(id) {
    this.begun.delete(id);
  }

  take() {
    const id = this.queue.shift();
    this.begun.add(id);
    return id;
  }

  /** Gets a worker, or the next kind of worker if the last one did not work. */
  hire() {
    clearTimeout(this.watch);
    this.watch = null; // only a new worker is watched: one that has answered once will do so again
    this.worker?.terminate();
    this.worker = null;
    this.hand.forEach((id) => this.begun.delete(id));
    this.queue.unshift(...this.hand.splice(0));
    while (!this.worker && this.ways.length) {
      try {
        this.worker = this.ways.shift()();
        this.worker.onerror = () => this.hire();
        this.worker.onmessage = (e) => this.finished(e.data);
      } catch {
        // This page may not have one of that kind.
      }
    }
    this.next();
  }

  finished({ id, channels }) {
    clearTimeout(this.watch);
    this.hand = this.hand.filter((i) => i !== id);
    this.next();
    if (channels) this.ready(id, channels);
  }

  next() {
    if (this.worker) {
      while (this.hand.length < AHEAD && this.queue.length) {
        const id = this.take();
        this.hand.push(id);
        this.worker.postMessage(id);
        this.watch ??= setTimeout(() => this.hire(), PATIENCE);
      }
    } else if (!this.due && (this.job || this.queue.length)) {
      this.due = true;
      if (window.requestIdleCallback) requestIdleCallback((idle) => this.bite(idle.timeRemaining()), { timeout: 4 * REST });
      else setTimeout(() => this.bite(BITE), REST);
    }
  }

  /** Does some of the work right here, for about `ms` milliseconds. */
  bite(ms) {
    this.due = false;
    const stop = performance.now() + Math.max(BITE, ms);
    try {
      while (performance.now() < stop) {
        if (!this.job) {
          if (!this.queue.length) return;
          this.id = this.take();
          this.job = make(this.id);
        }
        const step = this.job.next();
        if (!step.done) continue;
        this.job = null;
        this.ready(this.id, step.value);
      }
    } catch {
      this.job = null; // not enough memory for this one
    } finally {
      this.next();
    }
  }
}
