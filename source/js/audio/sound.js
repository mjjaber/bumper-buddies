// All sound. Nothing is loaded from files: effects and music are made in the browser.
//
//   const sound = new Sound();
//   sound.unlock()                       from any tap or key press; browsers allow no sound before one
//   sound.set({ effects: 1, music: .6 }) volumes 0..1
//   sound.music('title')                 'title' 'rink' 'roof' 'ship' 'table' 'results' or null; fades across
//   sound.start(world, { me, pan })      a round begins. me: car indexes on this device.
//                                        pan(x, z) gives -1 (left of the screen) to 1 (right) for a floor point
//   sound.event(e)                       a simulation event (see js/sim/world.js)
//   sound.frame(world, dt)               once a frame: engine, charge whine, wind, fuse
//   sound.stop()                         the round is put away
//   sound.play(id)                       menu sounds: 'tap' 'back' 'pick' 'open' 'join' 'leave' 'start' 'crown' 'nope'
//   sound.hush(on)                       the page is hidden or the game is paused
//
// The tune of an arena waits for GO, and the one for the results until the fanfare is over, so
// they can be asked for early. Menu sounds are heard while the game is paused, too.
//
// From the notes to the loudspeaker: synth.js makes tones and noises, instruments.js and effects.js
// make sounds of them, songs.js holds the notes and band.js plays them. render.js has all of that
// done ahead of time. mixer.js plays the result, and cues.js decides what and when.

import { Mixer } from './mixer.js';
import { Renderer, makeNow } from './render.js';
import { Cues, FIRST, later } from './cues.js';
import { EFFECTS } from './effects.js';
import { RATE } from './synth.js';

// Most people's first tap is on Play, so that comes first, then the countdown.
const START = ['ui:start#0', ...FIRST, ...Object.keys(EFFECTS).filter((id) => id.startsWith('ui:')).map((id) => `${id}#0`)];
const AGAIN = 0.05; // seconds
const PATIENT = 500; // milliseconds a menu sound may be late, on the very first tap
const LOUDEST = { effects: 0.65, music: 0.75 }; // levels at full volume, so that the two go well together
const loud = (v) => Math.pow(Math.min(1, Math.max(0, v)), 1.5); // so that half way sounds like half

export class Sound {
  constructor() {
    this.mixer = null; // until the first tap
    this.broken = false; // there is no sound to be had here
    this.hushed = false;
    this.volume = { effects: 1, music: 0.6 };
    this.ready = new Map(); // finished sounds by name, see render.js
    this.said = new Map(); // how each effect was last heard: { at, gain, k }
    this.late = null; // a menu sound that was asked for before it was ready
    this.wanted = null; // the tune that should be playing
    this.playing = null; // and the one that is
    this.rest = 0; // when the fanfare is over
    this.round = null;
    this.renderer = new Renderer((id, channels) => this.store(id, channels)); // has nothing to do until the first tap
  }

  unlock() {
    if (this.broken) return;
    if (!this.mixer) {
      this.broken = true; // unless all of this works
      if (!window.AudioContext && !window.webkitAudioContext) return;
      this.mixer = new Mixer(RATE);
      this.broken = false;
      this.set({});
      if (this.hushed) this.mixer.hush(true);
    }
    this.mixer.wake();
  }

  set({ effects = this.volume.effects, music = this.volume.music }) {
    const { mixer, volume } = this;
    volume.effects = effects;
    volume.music = music;
    if (!mixer) return;
    mixer.move(mixer.effects.gain, loud(effects) * LOUDEST.effects, 0.03);
    mixer.move(mixer.menu.gain, loud(effects) * LOUDEST.effects, 0.03);
    mixer.move(mixer.music.gain, loud(music) * LOUDEST.music, 0.03);
    this.prepare();
    this.tune();
  }

  music(name) {
    this.wanted = name;
    this.prepare();
    this.tune();
  }

  start(world, options) {
    this.stop();
    this.round = new Cues(this, world, options);
    if (this.playing === world.A.id) this.fade(); // once more in the same place: from the top, at GO
    this.prepare();
  }

  event(e) {
    if (this.round && this.mixer && !this.hushed) this.round.event(e);
  }

  frame(world, dt) {
    if (!this.round || !this.mixer || this.hushed) return;
    this.tune();
    this.round.frame(world, dt);
  }

  stop() {
    this.round?.end();
    this.round = null;
    this.rest = 0;
    this.mixer?.clear();
  }

  play(id) {
    // The buttons of a gamepad count as a tap in some browsers, but there is no event that could call unlock().
    if (!this.mixer && navigator.userActivation?.hasBeenActive) this.unlock();
    const name = `ui:${id}`;
    if (!this.mixer || !this.volume.effects || !EFFECTS[name] || document.hidden) return;
    const key = `${name}#0`;
    // The first tap comes before anything is ready. The short sounds are quickly made on the spot.
    if (!this.ready.has(key) && !EFFECTS[name].tune) this.store(key, makeNow(key));
    const buffer = this.ready.get(key);
    if (buffer) this.mixer.play(buffer, { rank: 4, menu: true });
    else this.late = { key, until: performance.now() + PATIENT };
  }

  hush(on) {
    if (this.hushed === !!on) return;
    this.hushed = !!on;
    this.mixer?.hush(this.hushed);
  }

  // ---------------------------------------------------------------- getting sounds ready

  /** Asks for whatever may be needed soon, the most urgent first. */
  prepare() {
    const { volume, wanted, ready, renderer } = this;
    if (!this.mixer) return;
    const arena = this.round?.world.A.id;
    // A tune takes ten megabytes, so those of other arenas are not kept.
    const keep = [wanted, arena, 'title', 'results'];
    for (const name of ready.keys()) {
      const [, tune] = name.split('/');
      if (!tune || keep.includes(tune)) continue;
      ready.delete(name);
      renderer.forget(name);
    }
    const list = [];
    if (volume.effects) list.push(...START);
    if (volume.music && arena) list.push(`song/${arena}`, `rush/${arena}`);
    if (volume.music && wanted) list.push(`song/${wanted}`);
    if (volume.effects) list.push(...later(arena));
    if (volume.music && arena) list.push('song/results');
    renderer.want(list);
  }

  /** The samples of a sound are here. */
  store(id, channels) {
    this.mixer.buffer(channels, (buffer) => this.done(id, buffer));
  }

  done(id, buffer) {
    this.ready.set(id, buffer);
    if (id.startsWith('song')) this.tune();
    if (this.late?.key !== id) return;
    if (performance.now() < this.late.until) this.mixer.play(buffer, { rank: 4, menu: true });
    this.late = null;
  }

  // ---------------------------------------------------------------- the music

  /** Puts on the tune that is wanted, as soon as it is ready and its time has come. */
  tune() {
    const { mixer, wanted, round } = this;
    if (!mixer) return;
    const early = round && round.world.phase === 0 && wanted === round.world.A.id;
    const name = this.volume.music && !early ? wanted : null;
    if (name === this.playing) return;
    if (this.playing) this.fade();
    const buffer = this.ready.get(`song/${name}`);
    if (!buffer) return;
    mixer.tune(buffer, Math.max(0, this.rest - mixer.ctx.currentTime));
    this.playing = name;
  }

  fade(tired) {
    this.mixer?.still(tired);
    this.playing = null;
  }

  // ---------------------------------------------------------------- what cues.js needs

  /** A finished version of an effect. */
  take(id, k = 0) {
    return this.ready.get(`${id}#${k}`) || this.ready.get(`${id}#0`);
  }

  /**
   * Plays an effect once and returns the voice, or null. Options as in Mixer.play, and `take` for a
   * certain version, `again` for how many seconds must pass before the same effect is heard again.
   */
  cue(id, { take, gain = 1, rate = 1, again = AGAIN, ...more } = {}) {
    const { mixer, said } = this;
    if (!this.volume.effects) return null;
    const at = mixer.ctx.currentTime;
    const was = said.get(id) || { at: -1, gain: 0, k: 0 };
    if (at - was.at < again && gain < was.gain * 1.3) return null;
    const { takes = 1, tuned } = EFFECTS[id];
    const k = take ?? (takes > 1 ? (was.k + 1 + Math.floor(Math.random() * (takes - 1))) % takes : 0); // never the same one twice
    const buffer = this.take(id, k);
    if (!buffer) return null;
    said.set(id, { at, gain, k });
    return mixer.play(buffer, { ...more, gain, rate: rate * (tuned ? mixer.speed : 0.96 + Math.random() * 0.08) });
  }

  cut(voice) {
    this.mixer.cut(voice);
    return null;
  }

  duck(depth) {
    this.mixer.duck(depth);
  }

  hurry() {
    if (this.playing && this.mixer.speed === 1) this.mixer.hurry(this.ready.get(`rush/${this.playing}`));
  }

  /** The round is decided: the record player runs down, and `after` seconds later there is a fanfare. */
  finale(id, after) {
    this.fade(true);
    this.wanted = null;
    const fanfare = this.cue(id, { after, rank: 4 });
    this.rest = fanfare ? fanfare.end - 0.5 : 0;
  }
}

// Sound is an extra: whatever goes wrong with it is reported once and never stops the game.
let told = false;
for (const name of ['unlock', 'set', 'music', 'start', 'event', 'frame', 'stop', 'play', 'hush', 'store', 'done']) {
  const run = Sound.prototype[name];
  Sound.prototype[name] = function (a, b) {
    try {
      run.call(this, a, b);
    } catch (err) {
      if (!told) console.warn('The sound stumbled', err);
      told = true;
    }
  };
}
