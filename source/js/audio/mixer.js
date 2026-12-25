// The mixing desk: one-shot voices, loops that follow the game, and the music, all through a
// limiter. While the game runs it only ever starts prepared sounds and moves levels.

const MOST = 14; // sounds at once, loops and music included
const HURRY = 2 ** (1 / 12); // how much faster the music goes at the end of a round, which is one semitone up
const EVEN = Math.SQRT2; // a panner makes a sound with one channel quieter, this makes up for it
const FAINT = 0.004; // a level nobody hears
const PART = 1 << 17; // samples that are copied at once

export class Mixer {
  /** rate: samples a second in the prepared sounds. Throws where a browser cannot make sound. */
  constructor(rate) {
    const Context = window.AudioContext || window.webkitAudioContext;
    const ctx = (this.ctx = new Context());
    this.rate = rate;
    this.voices = [];
    this.loops = new Set();
    this.deck = null; // the tune that is playing: { source, rush, level, start }
    this.speed = 1; // of the music, and of every effect that has to stay in tune with it
    this.hushed = false;
    this.woke = -1; // when a hush last ended

    // The limiter pulls loud moments down (and lifts everything by 3 dB); the curve behind it rounds
    // off what still slips through, so nothing ever clips.
    const curve = ctx.createWaveShaper();
    curve.curve = Float32Array.from({ length: 1025 }, (_, i) => {
      const x = i / 512 - 1;
      const m = Math.abs(x);
      return Math.sign(x) * (m < 0.8 ? m : 0.8 + 0.18 * Math.tanh((m - 0.8) / 0.18));
    });
    curve.connect(ctx.destination);
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -7;
    limiter.knee.value = 5;
    limiter.ratio.value = 16;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.12;
    limiter.connect(curve);

    this.game = this.gain(limiter, 1); // whatever falls silent when the game stops
    this.effects = this.gain(this.game, 1);
    this.music = this.gain(this.game, 1);
    this.dip = this.gain(this.music, 1); // goes down for a moment under big hits
    this.menu = this.gain(limiter, 1); // buttons can be heard while the game is paused
  }

  gain(to, value) {
    const g = this.ctx.createGain();
    g.gain.value = value;
    g.connect(to);
    return g;
  }

  /** Somewhere between left and right. Old Safaris cannot do that: there everything stays in the middle. */
  place(to, pan) {
    const p = this.ctx.createStereoPanner?.();
    if (!p) return null;
    p.pan.value = pan;
    p.connect(to);
    return p;
  }

  /**
   * Makes something of the samples that can be played, and calls ready(buffer). For a whole tune that
   * is ten megabytes to copy, which a slow phone cannot do between two pictures. So it goes in parts.
   */
  buffer(channels, ready) {
    const n = channels[0].length;
    const b = this.ctx.createBuffer(channels.length, n, this.rate);
    const copy = (from) => {
      channels.forEach((c, i) => b.getChannelData(i).set(c.subarray(from, from + PART), from));
      if (from + PART < n) setTimeout(copy, 16, from + PART);
      else ready(b);
    };
    copy(0);
  }

  /** Lets a level glide: `slow` is the time in seconds until a third of the way is left. */
  move(param, value, slow) {
    param.setTargetAtTime(value, this.ctx.currentTime, slow);
  }

  // ---------------------------------------------------------------- awake or asleep

  /** From a tap: browsers start silent, and phones go silent again after a call or a nap. */
  wake() {
    const { ctx } = this;
    if (ctx.state === 'running' || this.hushed) return;
    this.resume();
    // Older iPhones only wake up for a sound that starts inside the tap itself.
    const s = ctx.createBufferSource();
    s.buffer = ctx.createBuffer(1, 1, this.rate);
    s.connect(ctx.destination);
    s.start();
  }

  resume() {
    this.ctx.resume()?.catch?.(() => {});
  }

  hush(on) {
    this.hushed = on;
    this.move(this.game.gain, on ? 0 : 1, on ? 0.015 : 0.05);
    if (on) {
      this.clear(0.02);
      this.sleep(0.1);
    } else {
      clearTimeout(this.nap);
      this.woke = this.ctx.currentTime;
      this.resume();
    }
  }

  /** While hushed: goes to sleep in `s` seconds, so that a hidden page costs nothing. */
  sleep(s) {
    clearTimeout(this.nap);
    this.nap = setTimeout(() => this.hushed && this.ctx.suspend()?.catch?.(() => {}), s * 1000);
  }

  // ---------------------------------------------------------------- one-shots

  /** How many sounds there are at this moment. */
  count() {
    const now = this.ctx.currentTime;
    this.voices = this.voices.filter((v) => v.end > now);
    let n = this.voices.length;
    for (const l of this.loops) if (l.source) n++;
    if (this.deck) n += this.deck.rush ? 2 : 1;
    return n;
  }

  /** Is there room for one more sound of this rank? If need be, one that matters less, or just as little, has to go. */
  room(rank) {
    if (this.count() < MOST) return true;
    let least = null;
    for (const v of this.voices) if (v.rank <= rank && (!least || v.rank < least.rank || (v.rank === least.rank && v.end < least.end))) least = v;
    this.cut(least, 0.012);
    return !!least;
  }

  /**
   * Plays a sound once. pan -1..1, rate changes speed and pitch, after: seconds to wait.
   * rank says who gives way when it gets crowded: 0 scenery, 1 other cars, 2 this device's
   * cars, 3 big hits, 4 what must be heard. Returns the voice, or null if there was no room.
   */
  play(buffer, { gain = 1, pan = 0, rate = 1, rank = 2, after = 0, menu = false } = {}) {
    const { ctx } = this;
    // What is started while the phone keeps us silent would all come at once when it lets go.
    if ((!menu && ctx.state !== 'running') || !this.room(rank)) return null;
    const bus = menu ? this.menu : this.effects;
    const side = Math.abs(pan) > 0.04 ? this.place(bus, pan) : null;
    const level = this.gain(side || bus, side ? gain * EVEN : gain);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    source.connect(level);
    const at = ctx.currentTime + after;
    source.start(at);
    const voice = { source, level, rank, menu, end: at + buffer.duration / rate };
    this.voices.push(voice);
    if (this.hushed) {
      this.resume();
      this.sleep(buffer.duration + 0.2);
    }
    return voice;
  }

  /** Ends a voice early, softly. */
  cut(voice, slow = 0.03) {
    const i = this.voices.indexOf(voice);
    if (i < 0) return;
    this.voices.splice(i, 1);
    this.move(voice.level.gain, 0, slow);
    voice.source.stop(this.ctx.currentTime + slow * 6);
  }

  /** Ends all of them, except for those of the menus. */
  clear(slow = 0.05) {
    for (const v of [...this.voices]) if (!v.menu) this.cut(v, slow);
  }

  // ---------------------------------------------------------------- music

  /** Puts a tune on that goes round and round, `after` seconds from now. */
  tune(buffer, after = 0) {
    this.still();
    const start = this.ctx.currentTime + 0.03 + after;
    const level = this.gain(this.dip, 0);
    level.gain.setValueAtTime(0, start);
    level.gain.linearRampToValueAtTime(1, start + 0.012);
    this.deck = { source: this.spin(buffer, level, start), rush: null, level, start };
  }

  spin(buffer, to, at, from = 0) {
    const s = this.ctx.createBufferSource();
    s.buffer = buffer;
    s.loop = true;
    s.connect(to);
    s.start(at, from);
    return s;
  }

  /** Fades the tune out. `tired`: like a record player that somebody switches off. */
  still(tired = false) {
    const { deck } = this;
    if (!deck) return;
    const now = this.ctx.currentTime;
    this.deck = null;
    this.speed = 1;
    deck.level.gain.cancelScheduledValues(now); // it may not even have begun
    // Whoever leaves a paused round should not hear its tune again just so that it can fade.
    this.move(deck.level.gain, 0, tired ? 0.22 : now - this.woke < 0.1 ? 0.004 : 0.16);
    for (const s of [deck.source, deck.rush]) {
      if (!s) continue;
      if (tired) this.move(s.playbackRate, 0.3, 0.3);
      s.stop(now + 1.2);
    }
  }

  /** The last stretch of a round: faster, a little higher, and one more player joins in. */
  hurry(rush) {
    const { deck } = this;
    if (!deck) return;
    this.speed = HURRY;
    const at = this.ctx.currentTime + 0.05;
    // Until now the tune ran at its own speed, so this is where the other player has to come in.
    if (rush) deck.rush = this.spin(rush, deck.level, at, Math.max(0, at - deck.start) % rush.duration);
    for (const s of [deck.source, deck.rush]) s?.playbackRate.setTargetAtTime(HURRY, at, 0.5);
  }

  /** The music steps back for a big hit. */
  duck(depth) {
    const { gain } = this.dip;
    const now = this.ctx.currentTime;
    gain.cancelScheduledValues(now);
    gain.setTargetAtTime(1 - depth, now, 0.012);
    gain.setTargetAtTime(1, now + 0.1 + depth * 0.25, 0.22);
  }
}

/** A sound that goes round and round while its level, pitch and place follow the game. */
export class Loop {
  /** find() gives the prepared sound, or nothing as long as it is not ready. It has to have one channel. */
  constructor(mixer, find) {
    this.mixer = mixer;
    this.find = find;
    this.source = null; // only there while it can be heard
    this.was = { gain: 0, rate: 1, pan: 0 };
    this.quiet = 0; // when it fell silent
    mixer.loops.add(this);
  }

  /** Call it as often as something changes. */
  set(gain, rate = 1, pan = 0) {
    const { mixer, was } = this;
    const now = mixer.ctx.currentTime;
    if (!this.source && (gain < FAINT || !this.start(rate, pan))) return;
    // Moving something costs a little every time, so only when somebody could hear it.
    if (Math.abs(gain - was.gain) > FAINT) mixer.move(this.level.gain, (was.gain = gain) * this.even, 0.05);
    if (Math.abs(rate - was.rate) > 0.003) mixer.move(this.source.playbackRate, (was.rate = rate), 0.04);
    if (this.side && Math.abs(pan - was.pan) > 0.03) mixer.move(this.side.pan, (was.pan = pan), 0.06);
    if (gain >= FAINT) this.quiet = now;
    else if (now - this.quiet > 0.5) this.stop();
  }

  start(rate, pan) {
    const { mixer } = this;
    const buffer = this.find();
    if (!buffer || !mixer.room(3)) return false;
    this.side = mixer.place(mixer.effects, pan);
    this.even = this.side ? EVEN : 1;
    this.level = mixer.gain(this.side || mixer.effects, 0);
    this.source = mixer.spin(buffer, this.level, 0, Math.random() * buffer.duration);
    this.source.playbackRate.value = rate;
    Object.assign(this.was, { gain: 0, rate, pan });
    return true;
  }

  stop(after = 0) {
    this.source?.stop(this.mixer.ctx.currentTime + after);
    this.source = null;
  }

  /** Fades out, and is finished with. */
  end() {
    if (this.source) this.mixer.move(this.level.gain, 0, 0.05);
    this.stop(0.35);
    this.mixer.loops.delete(this);
  }
}
