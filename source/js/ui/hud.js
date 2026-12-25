// Everything that lies over the picture during a round: the clock, who is still in, what just
// happened, warnings, the snack you ate, and the controls.
//
// It reads the world once a frame and touches the page only where something changed. When two
// people share one phone, each of them gets a Side of their own, turned to face them.

import { el, flag, gauge, once, say, snug } from './dom.js';
import { icon, scene, snack } from './icons.js';
import { face } from './faces.js';
import { button, round as roundButton } from './controls.js';
import { Keys, Thumbs } from './thumbs.js';
import { Lessons } from './lessons.js';
import { Story, placeName } from './words.js';
import { saved, save } from '../store.js';
import { leftIn, timeLeft } from '../sim/world.js';
import { ARENAS } from '../sim/arenas.js';
import { GO, HZ, P, POWER_INFO, ROUND_S, T } from '../sim/config.js';

const LASTS = { [P.GIANT]: T.giantS, [P.TURBO]: T.turboS, [P.SPRING]: T.springS, [P.GRIP]: T.gripS, [P.BOMB]: T.bombS };
const EXPLAIN = 3; // how often each snack is explained before it is taken as known
const HANDS = ['WASD and Space', 'Arrows and Enter', 'Gamepad', 'Gamepad']; // what moves the cars on a shared screen
const FEED_S = 3.4; // seconds a line of news stays
const WEATHER = ['wind', 'flip']; // warnings that matter more than what else is going on
const LAYERS = ['The floor is breaking up', 'More of the floor is going', 'Stay in the middle', 'Last bit of floor'];

export class Hud {
  /** acts: { menu(), again() }, what the buttons do. */
  constructor(root, { stage, input, acts }) {
    this.root = root;
    this.stage = stage;
    this.input = input;
    this.acts = acts;
    this.sides = [];
    this.noteRoom = 340; // px a note about a snack may be wide
  }

  /**
   * kind      'solo' | 'same' (several people here) | 'online'
   * table     two players at either end of one phone
   */
  open(round, { kind, table = false, lefty = false }) {
    this.close();
    this.round = round;
    this.world = round.world;
    this.kind = kind;
    this.table = table;
    this.lefty = lefty;
    const { seats } = round;
    this.layer = -1; // how far from the edge the floor was last announced to go
    this.story = new Story(this.world, kind === 'same' || !seats.length ? -1 : seats[0]);
    this.sides = table ? [new Side(this, [0]), new Side(this, [1], true)] : [new Side(this, seats.map((s, i) => i))];
    this.pause = roundButton(kind === 'online' ? 'door' : 'pause', kind === 'online' ? 'Leave' : 'Pause', () => this.acts.menu(), { 'data-sound': 'open' });
    this.pause.classList.add('stop');
    // A browser makes no click of a tap while another thumb is on the glass, and here one always is.
    let second = false;
    this.pause.addEventListener('pointerdown', (e) => (second = e.pointerType !== 'mouse' && this.input.touches.size > 0));
    this.pause.addEventListener('pointerup', (e) => {
      if (second && this.pause.contains(document.elementFromPoint(e.clientX, e.clientY))) this.acts.menu();
    });
    this.root.replaceChildren(...this.sides.map((s) => s.el), this.pause);
    this.root.hidden = false;
    this.root.className = '';
    this.controls();
    if (!table && seats.length === 1 && !saved.taught) this.lessons = new Lessons(this);
  }

  /** The drawn controls: thumbs, keys, or nothing. Again whenever people switch to something else. */
  controls() {
    if (!this.world) return;
    const touch = this.input.lastKind === 'touch';
    this.touch = touch;
    this.drawn?.forEach((d) => d.el.remove());
    this.drawn = [];
    const { seats } = this.round;
    if (touch) this.drawn = seats.slice(0, this.table ? 2 : 1).map((car, i) => new Thumbs(this.input, i, car, { far: i === 1, lefty: this.lefty }));
    else if (seats.length === 1 && this.input.lastKind === 'keys') this.drawn = [new Keys(this.input, seats[0])];
    this.root.prepend(...this.drawn.map((d) => d.el));
    flag(this.root, 'touch', touch);
    flag(this.root, 'table', this.table);
    this.lessons?.words();
    this.onControls?.();
  }

  close() {
    this.root.hidden = true;
    this.root.replaceChildren();
    this.sides = [];
    this.drawn = [];
    this.world = this.round = this.lessons = null;
  }

  /** The round is decided: the hands can rest. */
  over() {
    flag(this.root, 'over', true);
    this.lessons = null;
  }

  event(e) {
    const { world } = this;
    if (!world) return;
    this.story.event(e);
    const all = (fn) => this.sides.forEach(fn);
    if (e.k === 'count') all((s) => s.shout(String(e.n), 'count'));
    else if (e.k === 'go') all((s) => s.shout('Go!', 'go'));
    else if (e.k === 'ko') {
      const line = this.story.ko(e);
      const mine = this.round.seats.includes(e.v) || this.round.seats.includes(e.by);
      all((s) => s.news({ ...line, face: world.riders[e.v].buddy, out: !e.lives, mine }));
      if (line.own) this.sides.forEach((s) => s.cars.includes(e.v) && s.seats.length === 1 && s.shout('Own goal!', 'own'));
      if (!e.lives && e.left === 2) all((s) => s.warn('two', 'versus', 'Last two standing', 2.4));
    } else if (e.k === 'crack') {
      const { layer } = world.A.tiles[e.i];
      if (layer <= this.layer) return;
      this.layer = layer;
      all((s) => s.warn(`floor${layer}`, 'crack', LAYERS[layer], 2.4));
    } else if (e.k === 'pick') all((s) => s.ate(e));
    this.lessons?.event(e);
  }

  /** Something about the room, said between the news. */
  note(text) {
    for (const s of this.sides) s.news({ text });
  }

  frame(dt) {
    if (!this.world) return;
    // Online everything stands still while whoever runs the round is out of reach.
    const cut = this.kind === 'online' && this.acts.cut();
    if (cut || this.round.waiting) this.sides[0].warn('wait', 'clock', cut ? 'No connection. Trying to get back in' : 'Waiting for the others', 0.4);
    for (const d of this.drawn) d.frame(this.world);
    for (const s of this.sides) s.frame(dt);
    this.lessons?.frame(dt);
  }

  /** After the page changed size. Returns the pixels at each edge the floor should stay clear of. */
  measure(w, h) {
    const tall = h >= w;
    const box = (n) => n.getBoundingClientRect();
    for (const d of this.drawn) d.measure?.();
    // Upright, the news runs past the pause button.
    for (const s of this.sides) s.room = s.feed.clientWidth - (tall && !this.table ? 124 : 0);
    this.noteRoom = tall || !this.touch ? Math.min(w - 24, 340) : 230;
    if (this.table) {
      if (tall) return { l: 6, r: 6, t: box(this.sides[1].bar).bottom + 4, b: h - box(this.sides[0].bar).top + 4 };
      const dash = box(this.sides[0].dash);
      if (dash.width < w / 2) return { l: dash.right, r: dash.right, t: 8, b: 8 };
      // On a tablet the clock stands in the middle of the long edge, between the thumbs.
      const side = this.drawn.length ? Math.min(box(this.drawn[0].stick).right, box(this.drawn[0].boost).right) + 10 : 24;
      const edge = h - dash.top + 6;
      return { l: side, r: side, t: edge, b: edge };
    }
    const bar = box(this.sides[0].bar).bottom;
    if (this.touch && this.drawn.length) {
      const [thumbs] = this.drawn;
      const a = box(thumbs.stick);
      const b = box(thumbs.boost);
      if (tall) return { l: 6, r: 6, t: bar + 34, b: h - Math.min(a.top, b.top) + 10 };
      const side = Math.min(a.right, w - b.left, a.left < b.left ? 1e4 : w - a.left);
      return { l: side * 0.72, r: side * 0.72, t: Math.max(34, bar - 14), b: 6 };
    }
    return { l: 24, r: 24, t: bar + 14, b: tall ? 120 : 26 + (this.kind === 'same' ? box(this.sides[0].dash).height : 0) };
  }
}

/** What one person (or everybody in front of a big screen) sees. */
class Side {
  /** `seats` are players on this device: indexes into round.seats. */
  constructor(hud, seats, far = false) {
    const { world, round, table } = hud;
    this.hud = hud;
    this.world = world;
    this.seats = seats;
    this.far = far;
    this.cars = seats.map((s) => round.seats[s]);
    this.clock = gauge('div.clock', { role: 'timer', 'aria-label': 'Seconds left' }, (this.time = el('b')));
    this.chips = world.cars.map((c) => new Chip(hud, c, this.cars.indexOf(c.i)));
    const order = [...this.chips].sort((a, b) => (b.seat >= 0) - (a.seat >= 0) || a.seat - b.seat).map((c) => c.el);
    const mid = Math.ceil(order.length / 2);
    this.bar = table
      ? el('ul.cars', { 'aria-label': 'Cars' }, order)
      : el('div.bar', { style: { '--n': Math.max(6, order.length) } },
          el('ul', { 'aria-label': 'Cars' }, order.slice(0, mid)), this.clock, el('ul', { 'aria-label': 'More cars' }, order.slice(mid)));
    this.banner = el('div.banner');
    this.feed = el('div.feed', far ? { 'aria-hidden': 'true' } : { role: 'log', 'aria-live': 'polite', 'aria-label': 'What is happening' });
    this.big = null; // the last word shouted
    this.slots = seats.map((s, i) => new Slot(hud, s, this.cars[i]));
    this.dash = el('div.dash', null, this.slots.map((s) => s.el), table && this.clock);
    this.el = el('div.side', null, this.bar, el('div.top', null, table && this.slots[0].text, this.banner, this.feed), this.dash);
    flag(this.el, 'half', table);
    flag(this.el, 'far', far);
    this.most = table ? 1 : 2; // lines of news at once
    this.lines = [];
    this.room = 300; // px a line of news may be wide, from measure()
    this.until = 0; // seconds the banner stays
    this.later = null; // a warning that has to wait
    if (!round.seats.length) this.watching();
    const A = ARENAS[world.A.id];
    if (world.tick < GO) this.warn('arena', null, A.line, 3.2, scene(A.id));
  }

  frame(dt) {
    const { world, hud } = this;
    const left = timeLeft(world);
    const secs = Math.ceil(left);
    if (secs !== this.secs) {
      this.secs = secs;
      say(this.time, String(secs));
      const last = secs <= 10 && world.phase === 1;
      flag(this.clock, 'last', last);
      if (last) once(this.clock, 'beat');
      if (secs === 10 && last) this.warn('last', 'clock', 'Last ten seconds', 2.4);
    }
    this.clock.level(left / ROUND_S);
    for (const c of this.chips) c.frame();
    for (const s of this.slots) s.frame(dt);
    this.weather(hud.stage.env);
    if (this.until > 0 && (this.until -= dt) <= 0) this.calm();
    for (const l of this.lines) l.left -= dt;
    while (this.lines.length && this.lines[0].left <= 0) this.drop();
  }

  // ---------------------------------------------------------------- news

  /** A line about a knock-off, or about a friend coming and going. At most two are up at a time. */
  news({ text, own, face: buddy, out, mine }) {
    const wide = snug(text, '600 14px Rubik', this.room - (own ? 60 : 46) - (out ? 44 : 0));
    const words = el('span', { style: { width: wide && `${wide}px` } }, own && el('b', { textContent: 'Own goal' }), text);
    const node = el(buddy === undefined ? 'p.plain' : 'p', null, buddy !== undefined && face(buddy, 32), words, out && el('i', { textContent: 'Out' }));
    flag(node, 'own', own);
    flag(node, 'mine', mine);
    if (this.lines.length >= this.most) this.drop();
    this.feed.append(node);
    this.lines.push({ node, left: FEED_S });
  }

  drop() {
    this.lines.shift().node.remove();
  }

  /** A short warning under the clock. The same one twice only keeps it up longer. News waits for the weather. */
  warn(id, pic, text, secs, art) {
    if (WEATHER.includes(this.warned) && !WEATHER.includes(id)) {
      this.later = [id, pic, text, secs, art];
      return;
    }
    this.until = secs;
    if (this.warned === id) return;
    this.warned = id;
    this.pointer = pic && icon(pic);
    this.banner.replaceChildren(el('p', null, art || this.pointer, el('span', { textContent: text })));
    this.banner.dataset.id = id;
    flag(this.banner, 'on', true);
  }

  calm() {
    flag(this.banner, 'on', false);
    this.warned = null;
    this.until = 0;
    const { later } = this;
    this.later = null;
    if (later) this.warn(...later);
  }

  /** Wind and the turning table announce themselves in the stage's env. */
  weather(env) {
    if (env.gustIn > 0) {
      this.warn('wind', 'arrow', 'Hold on, a gust', 1.6);
      // From the floor to the screen: the opposite of stage.steer.
      const { yaw } = this.hud.stage;
      const x = env.gx * Math.cos(yaw) - env.gz * Math.sin(yaw);
      const y = env.gx * Math.sin(yaw) + env.gz * Math.cos(yaw);
      this.point(Math.atan2(y, x) * (180 / Math.PI) + (this.far ? 180 : 0));
    } else if (env.flipIn > 0) {
      const { A, tick } = this.world;
      const next = A.omega[Math.min(A.omega.length - 1, tick + 3 * HZ)];
      this.warn('flip', 'turn', 'The table turns round', 1.8);
      // Seen from above, a growing angle goes clockwise. The picture shows the other way.
      this.point(0, next > 0 ? -1 : 1);
    }
  }

  point(deg, flip = 1) {
    if (!this.pointer) return;
    const t = `rotate(${Math.round(deg)}deg) scaleX(${flip})`;
    if (this.pointer.style.transform !== t) this.pointer.style.transform = t;
  }

  /** A word across the middle. */
  shout(text, kind) {
    this.big?.remove();
    this.big = el(`div.shout.${kind}`, { 'data-text': text, 'aria-hidden': 'true', textContent: text });
    this.dash.before(this.big);
  }

  // ---------------------------------------------------------------- what this person has going on

  ate(e) {
    const slot = this.slots[this.cars.indexOf(e.i)];
    slot?.ate(e.type);
  }

  watching() {
    this.dash.append(el('p.note.on', { textContent: 'You are watching. You are in from the next round' }));
  }
}

/** One car in the bar: picture, lives, and whether it is you. */
class Chip {
  constructor(hud, car, seat) {
    this.car = car;
    this.seat = seat;
    const rider = hud.world.riders[car.i];
    this.name = seat >= 0 && hud.kind !== 'same' ? 'You' : rider.name;
    // Three hearts fit under a car on a phone. If there are more lives, it is one heart and a number.
    this.count = hud.world.lives > 3 && el('b');
    this.hearts = Array.from({ length: this.count ? 1 : hud.world.lives }, () => icon('heart'));
    this.lives = -1;
    this.el = el('li.chip', { role: 'img' }, face(rider.buddy, 52), el('span.hearts', null, this.hearts, this.count), icon('close'));
    flag(this.el, 'me', seat >= 0);
  }

  frame() {
    const { lives } = this.car;
    if (lives === this.lives) return;
    if (lives < this.lives) once(this.el, 'hit');
    this.lives = lives;
    this.hearts.forEach((h, i) => flag(h, 'gone', i >= lives));
    if (this.count) say(this.count, String(lives));
    flag(this.el, 'out', lives <= 0);
    this.el.setAttribute('aria-label', `${this.name}, ${lives > 0 ? `${lives} ${lives === 1 ? 'life' : 'lives'} left` : 'out'}`);
  }
}

/** The place of one person: the snack they ate, the potato they hold, when they are back, how it ended. */
class Slot {
  constructor(hud, seat, car) {
    this.hud = hud;
    this.car = car;
    this.c = hud.world.cars[car];
    this.shown = null;
    this.dial = gauge('div.dial', null, (this.pic = el('span')));
    this.text = el('p.note', { role: 'status' });
    this.el = el('div.slot', null, this.text, this.dial);
    this.left = 0; // seconds the text stays
    if (hud.kind !== 'same' || hud.table) return;
    // On a shared screen people need to know which car is theirs and what moves it.
    const { name, buddy } = hud.world.riders[car];
    this.how = el('small', { textContent: HANDS[seat] });
    this.dial.before(el('span.pic', null, face(buddy, 52), el('i', { textContent: seat + 1 })), el('div.who', null, el('b', { textContent: name }), this.how));
    flag(this.el, 'named', true);
  }

  frame(dt) {
    const { c } = this;
    const { world } = this.hud;
    if (world.phase === 2) return this.rest();
    if (!c.lives) return this.gone();
    if (!c.alive) {
      const s = Math.max(1, Math.ceil((c.back - world.tick) / HZ));
      this.show('back', () => [el('b')]);
      say(this.pic.firstChild, String(s));
      this.dial.level(1 - (c.back - world.tick) / (T.backS * HZ));
      this.tell('Back in', 0.2);
    } else if (c.bomb > 0) {
      this.show('bomb', () => [snack('bomb')]);
      this.dial.level(c.bomb / (T.bombS * HZ));
      this.tell('Hot potato! Bump someone', 0.2);
      flag(this.el, 'soon', c.bomb < 2 * HZ);
    } else if (c.power) {
      this.show(POWER_INFO[c.power].id, () => [snack(POWER_INFO[c.power].id)]);
      this.dial.level(c.powerT / (LASTS[c.power] * HZ));
    } else if (!this.flash) this.show(null);
    if (this.flash > 0) this.flash = Math.max(0, this.flash - dt);
    if (this.left > 0 && (this.left -= dt) <= 0) flag(this.text, 'on', false);
  }

  show(id, build) {
    if (id === this.shown) return;
    this.shown = id;
    flag(this.dial, 'on', !!id);
    if (id !== 'bomb') flag(this.el, 'soon', false);
    flag(this.text, 'hot', id === 'bomb');
    this.el.dataset.is = id || '';
    if (!id) return;
    this.pic.replaceChildren(...build());
  }

  /** Nothing to show and nothing to say. */
  rest() {
    this.show(null);
    flag(this.text, 'on', false);
  }

  tell(text, secs) {
    this.left = secs;
    if (text !== this.told) {
      this.told = text;
      say(this.text, text);
      const wide = snug(text, '600 15px Rubik', this.hud.noteRoom - 30);
      this.text.style.width = wide ? `${wide + 30}px` : '';
    }
    flag(this.text, 'on', true);
  }

  /** Just picked something up: explain it, the first few times. */
  ate(type) {
    const { id, name, line } = POWER_INFO[type];
    const known = saved.explained[type] || 0;
    if (known < EXPLAIN) {
      const explained = Array.from({ length: 7 }, (_, i) => (saved.explained[i] || 0) + (i === type ? 1 : 0));
      save({ explained });
    }
    if (type === P.BOMB) return;
    this.tell(known < EXPLAIN ? line : name, known < EXPLAIN ? 3 : 1.4);
    if (type !== P.BLAST) return;
    // The soda is over at once, so it only shows for a moment.
    this.show(id, () => [snack(id)]);
    this.dial.level(0);
    this.flash = 1.2;
  }

  /** Out for good. */
  gone() {
    if (this.shown === 'gone') return;
    const { hud } = this;
    const place = hud.world.out.length ? hud.world.n - hud.world.out.indexOf(this.car) : leftIn(hud.world) + 1;
    this.rest();
    this.shown = 'gone';
    if (this.how) {
      say(this.how, `${placeName(place)} place`);
      flag(this.el, 'lost', true);
      return;
    }
    const again = hud.kind === 'solo' && button('red', 'Play again', 'again', () => hud.acts.again(), { 'data-sound': 'start' });
    const end = el('div.end', null, el('b', { textContent: `${placeName(place)} place` }), again && button('white', 'Watch', 'eye', () => end.remove()), again);
    this.el.append(end);
    if (again && !hud.touch) hud.input.whenCalm(() => end.isConnected && again.focus({ preventScroll: true }));
  }
}
