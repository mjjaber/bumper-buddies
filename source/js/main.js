// Puts the page together: what this device remembers, the stage, the sound, the menus, the room of
// friends and the round being played, and the ways from one to the next.

import { Stage } from './view/stage.js';
import { Sound } from './audio/sound.js';
import { LocalRound } from './round.js';
import { saved, save, drawArena } from './store.js';
import { Input } from './ui/input.js';
import { Runner } from './ui/runner.js';
import { Hud } from './ui/hud.js';
import { Menus } from './ui/menus.js';
import { Party, codeInAddress } from './ui/party.js';
import { Curtain } from './ui/curtain.js';
import { PadMenu } from './ui/padmenu.js';
import { buzz, isTouch, stayAwake } from './ui/device.js';
import { flag, say } from './ui/dom.js';
import { title } from './ui/screens/title.js';
import { setup } from './ui/screens/setup.js';
import { friends } from './ui/screens/friends.js';
import { lobby } from './ui/screens/lobby.js';
import { same } from './ui/screens/same.js';
import { pause } from './ui/screens/pause.js';
import { settings } from './ui/screens/settings.js';
import { howto } from './ui/screens/howto.js';
import { results } from './ui/screens/results.js';
import { ARENAS, ARENA_IDS, safeAt } from './sim/arenas.js';
import { BUDDIES, COYOTE, GO, HZ, T } from './sim/config.js';
import { isDone } from './sim/world.js';

const $ = (id) => document.getElementById(id);
const page = document.documentElement;
const SCREENS = { setup, same, settings, howto }; // those that make sense after a reload
const HARD = 15; // a hit this strong makes the world stand still for a moment
const STILL = 0.05; // seconds
const FINALE = 0.8; // seconds of slow motion on the last knock-off
const LAG = 0.45; // seconds the stage's camera is behind a winner who moves
const NEWS = 2000; // ms after the results in which word of the round's end still arrives
const [WIDE, HIGH] = [2.7, 3.5]; // units of the world that the winner's car needs on the screen, hopping with joy
const newSeed = () => Math.floor(Math.random() * 2 ** 31);
const shuffled = (list) => list.map((v) => [Math.random(), v]).sort((a, b) => a[0] - b[0]).map((p) => p[1]);
const driver = (buddy) => ({ name: BUDDIES[buddy].name, buddy, bot: true });

class App {
  constructor() {
    this.sound = new Sound();
    this.stage = new Stage($('view'));
    this.input = new Input($('pad'), $('curtain'));
    this.curtain = new Curtain($('curtain'));
    this.menus = new Menus($('ui'), this);
    this.hud = new Hud($('hud'), {
      stage: this.stage, input: this.input,
      acts: { menu: () => this.pause(), again: () => this.again(), cut: () => this.party.net?.state === 'retrying' },
    });
    this.runner = new Runner({
      stage: this.stage, sound: this.sound,
      drive: (seat, out) => this.drive(seat, out), onEvent: (e) => this.event(e), onFrame: (dt) => this.frame(dt), onLook: (now) => this.look(now),
    });
    this.padMenu = new PadMenu({ root: () => !this.curtain.shut && (this.menus.top?.el || $('hud').querySelector('.end')), back: () => this.menus.leave() });
    this.party = new Party({
      change: () => this.menus.update(), entered: () => (stayAwake(true), this.menus.show(lobby)), lost: () => this.lost(),
      round: (round) => this.begin('online', round), stop: () => this.dropped(), over: () => this.scored(), note: (note) => this.note(note),
    });
    this.kind = null; // 'solo' | 'same' | 'online' while a round is on, null behind the menus
    this.table = false; // two people at either end of one phone
    this.decided = false; // the round is won
    this.counted = 0; // online: when its results came in
    this.turn = 0; // goes up whenever something else is put on the stage, so that latecomers notice
    this.tour = 0; // which arena the menus show next
    this.hands = { x: 0, y: 0, held: false };
    this.gap = null; // margins of the free part of the screen while it shows the winner
    this.half = 200; // see closeUp()
  }

  // ---------------------------------------------------------------- starting

  /** `data` is what was kept from before a reload: { screen, settings, room }. */
  async start(data) {
    if (data.settings) save(data.settings);
    this.apply(saved);
    this.listen();
    this.demo();
    this.menus.show(title);
    this.sound.music('title');
    this.runner.start();
    const code = codeInAddress() || data.room;
    if (code) this.invited(code);
    else if (SCREENS[data.screen]) this.menus.open(SCREENS[data.screen]);
    // Two pictures first: the very first one takes long, and nobody should see it.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      flag(page, 'loading', false);
      this.curtain.open();
    }));
  }

  listen() {
    const { input } = this;
    input.onKind = () => this.hud.controls();
    input.onMenu = (escape) => this.menuKey(escape);
    input.where = (seat, out) => {
      const pose = this.stage.pose?.[this.runner.round.seats[seat]];
      return pose ? this.stage.project(pose.x, 0.6, pose.z, out) : null;
    };
    this.hud.onControls = () => this.layout();
    new ResizeObserver(() => this.layout()).observe($('view'));
    // An on-screen keyboard covers the page without changing its size.
    const seen = window.visualViewport;
    seen?.addEventListener('resize', () => {
      page.style.setProperty('--keyboard', `${Math.max(0, Math.round(innerHeight - seen.height - seen.offsetTop))}px`);
      const { activeElement } = document;
      if (activeElement?.matches('input[type=text]')) activeElement.scrollIntoView({ block: 'nearest' });
      this.menus.resized();
    });

    for (const n of ['pointerup', 'touchend', 'keydown']) addEventListener(n, () => this.sound.unlock());
    // The button for Enter is ready from the start, but it only says so once somebody uses keys.
    addEventListener('keydown', () => flag(page, 'fresh', false), { once: true });
    addEventListener('pointerdown', () => flag(page, 'pad', false));
    document.addEventListener('click', (e) => {
      const b = e.target.closest('button, input[type=radio], input[type=checkbox]');
      if (b) this.sound.play(b.dataset.sound || (b.matches('input') ? 'pick' : 'tap'));
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.kind !== 'online') this.pause();
      this.sound.hush(document.hidden || this.runner.held);
    });
    // Another window on top, a gamepad that went flat, Escape out of full screen: nobody is at the wheel.
    for (const n of ['blur', 'gamepaddisconnected', 'fullscreenchange']) addEventListener(n, () => {
      if (this.kind !== 'online' && !(n === 'fullscreenchange' && document.fullscreenElement)) this.pause();
      this.menus.update();
    });
    addEventListener('hashchange', () => {
      const code = codeInAddress();
      if (code && code !== this.party.net?.room?.code) this.invited(code);
    });
    // The Back of a phone goes one screen back instead of closing the game.
    if (window.self === window.top) {
      const guard = () => history.state?.here || history.pushState({ here: true }, '', this.party.net?.room ? `#room-${this.party.last}` : undefined);
      addEventListener('click', guard);
      addEventListener('popstate', () => {
        const code = codeInAddress();
        if (history.state?.here || (code && code !== this.party.last)) return; // forward again, or a link
        if (this.menus.leave()) return guard();
        if (!this.kind) return history.back();
        this.pause();
        guard();
      });
    }
    // Holding, pinching and double tapping belong to the game.
    for (const n of ['contextmenu', 'gesturestart', 'dblclick']) document.addEventListener(n, (e) => e.target.closest?.('input[type=text]') || e.preventDefault());
    document.addEventListener('touchstart', () => {}, { passive: true }); // Safari shows pressed buttons only with this
  }

  /** What has to survive a reload of the page's code. */
  snapshot() {
    return { screen: this.menus.top?.name, settings: { ...saved }, room: this.party.net?.room?.code };
  }

  /** Changes something this device remembers, and everything that depends on it. */
  set(patch) {
    save(patch);
    this.apply(patch);
    if ('name' in patch || 'buddy' in patch) this.party.me();
    this.menus.update();
  }

  apply(patch) {
    if ('sound' in patch || 'music' in patch) this.sound.set({ effects: saved.sound / 10, music: saved.music / 10 });
    if ('quality' in patch && this.stage.quality.choice !== saved.quality) this.stage.quality.set(saved.quality);
    if ('fps' in patch) $('fps').hidden = !saved.fps;
    this.runner.cool = saved.cool;
  }

  // ---------------------------------------------------------------- the page

  /** Fits the picture between whatever lies over it. */
  layout() {
    const w = innerWidth;
    const h = innerHeight;
    page.dataset.look = h >= w ? 'tall' : h < 560 ? 'wide' : 'desk';
    this.menus.resized();
    const { top } = this.menus;
    this.gap = null;
    if (this.kind && !this.decided) this.stage.keep = this.hud.measure(w, h);
    else if (this.kind && top?.name === 'results') this.gap = this.around(top, w, h);
    else if (top) this.stage.keep = this.around(top, w, h);
    if (this.stage.w !== w || this.stage.h !== h) {
      this.stage.resize();
      this.runner.redraw = true;
    }
    // Notes usually come up where the winner's name is now, so they go below the car.
    const { gap } = this;
    const { style } = $('note');
    style.left = gap ? `${(gap.l + w - gap.r) / 2}px` : '';
    style.top = gap ? `${h - Math.max(gap.b, 34) - 50}px` : '';
  }

  /** The pixels at each edge that a screen covers, measured without the movement it comes in with. */
  around({ name, el, frame = el }, w, h) {
    if (name === 'pause') return this.stage.keep;
    const { look } = page.dataset;
    const head = name === 'title' ? $('logo') : el.querySelector('.winner');
    const top = head ? head.offsetTop + head.offsetHeight : h * 0.03;
    if (!frame) return { l: 0, t: top, r: 0, b: 0 }; // the winner, before the numbers come
    let x = 0;
    let y = 0;
    for (let n = frame; n; n = n.offsetParent) {
      x += n.offsetLeft;
      y += n.offsetTop;
    }
    const tall = look === 'tall';
    const left = !tall && x + frame.offsetWidth / 2 < w / 2;
    const l = left ? x + frame.offsetWidth : 0;
    const r = tall || left ? 0 : w - x;
    if (name === 'results') return { l, t: top, r, b: tall ? h - y : look === 'wide' ? 100 : 0 };
    return { l, t: left ? h * 0.06 : Math.min(top, h * 0.3), r, b: tall ? h - y : h * 0.04 };
  }

  /**
   * Turns the gap for the winner's car into margins with which the car fills it, `big` times its
   * normal size after a burger. The stage goes up to about half the distance from which the whole
   * floor fits in, so what is left of the floor matters, and this has to be worked out again while
   * the floor goes on breaking.
   */
  closeUp({ l, t, r, b }, big) {
    const { stage } = this;
    const { w, h, live } = stage;
    const size = Math.min((w - l - r) / WIDE, (h - t - b) / HIGH, 165); // px of one unit of a car of normal size
    const away = (h * 1.69 * big) / size / 0.52; // FOV 33
    const off = (t - b) / 2 + size * 0.9; // the middle of a car on the screen is above the point where it stands
    keep.t = off - h * 0.2;
    keep.b = -off - h * 0.2;
    stage.keep = keep;
    for (let i = 0; i < 3; i++) {
      const spare = (w - l - r) / 2 - this.half;
      keep.l = l + spare;
      keep.r = r + spare;
      this.half *= stage.fit(live.x + 0.7, live.z + 0.7, h >= w ? 1.06 : 0.94, stage.yaw).d / away;
    }
  }

  menuKey(escape) {
    if (this.curtain.shut) return false;
    if (this.menus.top) return escape || this.menus.top.name === 'pause' ? this.menus.leave() : false;
    this.pause();
    return true;
  }

  /** A friend came, went, or runs the room from now on. */
  note({ k, name }) {
    const host = this.party.net.room?.host ? 'You are the host now' : `${name} is the host now`;
    const text = { joined: `${name} joined`, left: `${name} left`, back: name ? `${name} is back` : 'Back in the room', cut: 'You lost the connection', host }[k];
    if (this.kind && !this.decided) this.hud.note(text);
    else this.toast(text);
    this.sound.play(k === 'left' || k === 'cut' ? 'leave' : 'join');
  }

  toast(text) {
    const box = $('note');
    say(box, text);
    flag(box, 'on', true);
    clearTimeout(this.toasting);
    this.toasting = setTimeout(() => flag(box, 'on', false), 2600);
  }

  // ---------------------------------------------------------------- behind the menus

  /** A live round between computer drivers, already under way. */
  demo(arena = saved.arena) {
    const id = ARENAS[arena] ? arena : ARENA_IDS[(this.tour = (this.tour + 1) % ARENA_IDS.length)];
    const round = new LocalRound({ arena: id, seed: newSeed(), riders: shuffled(BUDDIES.map((b, i) => i)).map(driver), seats: [] });
    while (round.world.tick < GO + 2 * HZ) round.tick();
    this.put(round, 'menu', true);
  }

  /** Shows another arena behind the menus, dipping to dark in between. */
  preview(arena) {
    if (this.kind || (ARENAS[arena] && arena === this.runner.round.world.A.id)) return;
    const turn = ++this.turn;
    flag(page, 'dip', true);
    setTimeout(() => {
      if (turn !== this.turn) return;
      this.demo(arena);
      flag(page, 'dip', false);
    }, 160);
  }

  put(round, mode, quiet) {
    this.turn++;
    this.hud.close();
    this.sound.stop();
    this.stage.mode = mode;
    this.stage.hero = null;
    this.runner.show(round, quiet);
    this.decided = false;
    this.counted = 0;
  }

  /** Back to the first screen, then maybe straight on to another. */
  async home(then, props) {
    const turn = ++this.turn;
    await this.curtain.close();
    if (turn !== this.turn) return;
    this.kind = null;
    this.input.stop();
    stayAwake(this.party.inside);
    this.demo();
    this.menus.show(title);
    if (then) this.menus.open(then, props);
    this.sound.hush(false);
    this.sound.music('title');
    this.curtain.open();
  }

  // ---------------------------------------------------------------- playing

  /** Alone against computer drivers, with the settings as they are. */
  solo(arena = drawArena()) {
    const others = shuffled(BUDDIES.map((b, i) => i).filter((i) => i !== saved.buddy)).slice(0, saved.cars - 1);
    const riders = [{ name: saved.name || 'You', buddy: saved.buddy, bot: false }, ...others.map(driver)];
    this.begin('solo', new LocalRound({ arena, seed: newSeed(), riders, level: saved.level, seats: [0] }));
  }

  /** Several people on this screen. */
  same(arena = drawArena()) {
    const people = saved.crew.slice(0, isTouch() ? 2 : saved.players);
    const others = shuffled(BUDDIES.map((b, i) => i).filter((i) => !people.includes(i))).slice(0, saved.bots);
    const riders = [...people.map((buddy) => ({ ...driver(buddy), bot: false })), ...others.map(driver)];
    this.begin('same', new LocalRound({ arena, seed: newSeed(), riders, level: saved.level, seats: people.map((b, i) => i) }), isTouch());
  }

  /** Once more. `here` for the same arena even when shuffling. */
  again(here) {
    const arena = here ? this.runner.round.world.A.id : undefined;
    if (this.kind === 'same') this.same(arena);
    else this.solo(arena);
  }

  async begin(kind, round, table = false) {
    const turn = ++this.turn;
    const { A } = round.world;
    this.late = null; // what the room says while the curtain is shut
    await this.curtain.close(A.id, ARENAS[A.id].name);
    if (turn !== this.turn) return;
    this.menus.clear();
    this.hud.root.inert = false;
    this.put(round, table ? 'table' : 'play');
    // Whoever walks in at the very end may have missed the results while the curtain was closing.
    if (kind === 'online' && this.party.net.room?.phase === 'results') this.counted = performance.now();
    this.kind = kind;
    this.table = table;
    this.hud.open(round, { kind, table, lefty: saved.lefty });
    this.takeWheel();
    this.layout();
    this.sound.hush(false);
    this.sound.start(round.world, { me: round.seats, pan: (x, z) => (this.stage.project(x, 0, z, spot).x / this.stage.w) * 2 - 1 });
    this.sound.music(A.id);
    stayAwake(true);
    document.activeElement?.blur();
    requestAnimationFrame(() => {
      this.curtain.open();
      requestAnimationFrame(() => this.late?.()); // by then the round has read its news
    });
  }

  takeWheel() {
    this.input.start({ players: this.runner.round.seats.length || 1, table: this.table, lefty: saved.lefty });
  }

  drive(seat, out) {
    const { hands } = this;
    this.input.read(seat, hands);
    this.stage.steer(hands.x, hands.y, out);
    out.held = hands.held;
  }

  event(e) {
    const { seats } = this.runner.round;
    this.hud.event(e);
    if (e.k === 'bump' && (seats.includes(e.a) || seats.includes(e.b))) {
      if (e.s > HARD && this.kind !== 'online') this.runner.freeze = STILL;
      if (e.s > 4) buzz(Math.min(45, Math.round(6 + e.s * 1.5)));
    } else if (e.k === 'fall' && seats.includes(e.i)) buzz(150);
    else if (e.k === 'over') this.over(e);
  }

  /** Before every picture, also while the game is paused. */
  look(now) {
    this.input.frame();
    this.padMenu.frame(now);
  }

  frame(dt) {
    this.hud.frame(dt);
    if (saved.fps) say($('fps'), String(this.runner.fps));
    const { world } = this.runner.round;
    if (world.phase < 2) {
      if (this.counted && performance.now() - this.counted > NEWS) this.dropped();
      return;
    }
    if (!this.kind) {
      if (isDone(world) && !page.classList.contains('dip')) this.preview('next');
      return;
    }
    if (this.counted && !this.decided && !this.runner.timers.length) this.cheer();
    const car = world.cars[world.winners[0]];
    // A winner who goes over the edge as well has to come back: this is their picture.
    if (car.alive ? car.y < T.lost : !car.back) {
      car.alive = 0;
      car.back = world.tick + 1;
    }
    if (this.gap) this.closeUp(this.gap, car.size);
    const stands = car.alive && car.y === 0 && car.edge <= COYOTE;
    if (stands || car.y > 0) this.follow(car);
    // Online the others may still need this device's clock until the results are in.
    if (this.kind === 'online' && !this.counted) return;
    // It stops early when the floor is about to go from under the winner.
    if (stands && (isDone(world) || !safeAt(world.A, car.x, car.z, world.tick, 8))) this.runner.done = true;
  }

  /** Points the camera at the winner, or a little ahead: on the turning table it would always be late. */
  follow(car) {
    const { x, z } = this.stage.pose[car.i];
    const ahead = this.runner.done ? 0 : LAG;
    hero.x = x + car.vx * ahead;
    hero.z = z + car.vz * ahead;
  }

  pause() {
    if (!this.kind || this.decided || this.curtain.shut || this.menus.top) return;
    const online = this.kind === 'online';
    this.input.stop();
    this.hud.root.inert = true;
    if (!online) {
      this.runner.hold(true);
      this.sound.hush(true);
    }
    this.menus.show(pause, { online });
  }

  resume() {
    this.menus.clear();
    this.hud.root.inert = false;
    this.takeWheel();
    this.runner.hold(false);
    this.sound.hush(false);
  }

  // ---------------------------------------------------------------- the end of a round

  over(e) {
    const finale = this.kind !== 'online' && !e.time;
    this.hud.over();
    this.input.stop();
    stayAwake(this.party.inside);
    if (finale) this.runner.slow = FINALE;
    this.runner.after(finale ? FINALE : 0.6, () => this.cheer());
  }

  /** The winner's picture, and the numbers. */
  cheer() {
    if (this.decided) return;
    this.decided = true;
    const { world, seats } = this.runner.round;
    hero.x = hero.z = 0; // where to look while the winner is over the edge, see frame()
    this.stage.hero = hero;
    this.stage.mode = 'win';
    this.hud.close();
    this.hud.root.inert = false;
    this.sound.music('results');
    this.menus.show(results, { world, seats, kind: this.kind });
  }

  // ---------------------------------------------------------------- friends

  /** A room of one's own, to invite others into. */
  invite() {
    this.party.leave();
    this.menus.show(title);
    this.menus.open(friends);
    this.party.host();
  }

  /** Somebody sent a link: straight into their room. */
  async invited(code) {
    this.party.leave();
    if (this.kind) {
      await this.home(friends, { code });
      if (this.menus.top?.name !== 'friends') return; // something else came in between
    } else {
      this.menus.show(title);
      this.menus.open(friends, { code });
    }
    this.party.join(code);
  }

  /** Online: the results are in. Whoever was cut off hears of that before knowing who won, see frame(). */
  scored() {
    if (this.curtain.shut) this.late = () => this.scored();
    this.counted = performance.now();
    const { world, seats } = this.runner.round;
    if (seats.some((s) => world.winners.includes(s))) this.sound.play('crown');
    this.menus.update();
  }

  /** This device was cut off for so long that it will never see how its round went on. */
  dropped() {
    if (this.curtain.shut) this.late = () => this.dropped();
    if (this.kind !== 'online' || this.decided) return;
    this.counted = 0;
    this.home(lobby);
    this.toast('The others went on without you');
  }

  lost() {
    const code = this.party.last;
    if (this.kind) this.home(friends, { code, again: true });
    else {
      this.menus.show(title);
      this.menus.open(friends, { code, again: true });
    }
  }

  leaveRoom() {
    this.party.leave();
    stayAwake(false);
    if (this.kind) this.home();
    else this.menus.show(title);
  }
}

const spot = { x: 0, y: 0 };
const hero = { x: 0, y: 0, z: 0 };
const keep = { l: 0, t: 0, r: 0, b: 0 };

/** The one App of this page, for trying things out. */
export let app = null;

async function start(data) {
  // Names and shouted words are painted on canvases, which need the fonts first. They may be late.
  await Promise.race([
    Promise.all([document.fonts.load('40px Chango'), document.fonts.load('700 20px Rubik')]).catch(() => {}),
    new Promise((ok) => setTimeout(ok, 2000)),
  ]);
  try {
    app = new App();
    await app.start(data || {});
    window.claude?.hot?.snapshot?.(() => app.snapshot());
  } catch (err) {
    console.error('The game could not start', err);
    page.dataset.look ||= 'tall';
    $('sorry').hidden = false;
  }
}

const hot = window.claude?.hot;
if (hot?.ready) hot.ready(start);
else start(hot?.data ?? {});
