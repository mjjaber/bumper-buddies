// Every number that decides how the game feels lives here.
// Units: 1 unit is a car's radius. Time inside the simulation is counted in ticks.

export const HZ = 60;
export const DT = 1 / HZ;
export const MAX_CARS = 8;
export const CAR_R = 1;

export const COUNT_S = 3; // countdown before the cars are let go
export const ROUND_S = 90; // length of a round
export const GO = COUNT_S * HZ; // tick on which the cars are let go
export const END = GO + ROUND_S * HZ; // tick on which time is up
export const AFTER = 5 * HZ; // how long the world keeps moving after a round is won

export const WARN = Math.round(2.2 * HZ); // how long a tile shakes before it drops
export const COYOTE = 7; // ticks a car may hang over the edge and still drive back

export const T = {
  // driving, on ordinary floor. Arenas override these through `phys`.
  accel: 25,
  drag: 3.3,
  grip: 7.5, // how fast sideways sliding dies
  turn: 10.5, // radians a second

  // charging and boosting
  chargeS: 0.85, // seconds to a full charge
  holdAccel: 0.22, // share of the engine left while charging
  holdDrag: 3.4,
  dashMin: 10, // launch speed of a tap
  dashMax: 20.5, // launch speed of a full charge
  dashDrag: 1.25,
  dashGrip: 3,
  dashMinS: 0.16, // how long a boost lasts
  dashMaxS: 0.5,
  coolS: 0.32, // wait before the next charge
  assist: 0.2, // radians a boost may bend toward a car that is nearly lined up
  assistCone: 0.36,
  assistRange: 11,

  // bumping
  bounce: 0.6, // plain restitution between two cars
  kick: 1.2, // extra speed added to every bump, so contact always pops
  ram: [0.5, 1.3], // how hard a boost shoves, at the start and at the end of the round
  stunPer: 0.024, // seconds of lost control per unit of shove
  stunMax: 0.55,
  stunDrag: 2,
  creditS: 4, // a fall this soon after a hit counts as a knock-off

  // falling
  gravity: 34,
  lost: -1.3, // height below which a car is out
  lives: 3,
  backS: 1.5, // seconds until a car with a spare life comes back
  dropFrom: 9, // height it comes back at
  dropV: 7.5, // how fast it floats down
  safeS: 1.1, // seconds nobody can touch it after landing

  // power-ups
  firstPick: 5,
  pickEvery: [4.2, 6.6],
  pickLife: 11,
  pickR: 0.75,
  giantS: 7,
  turboS: 6.5,
  springS: 10,
  gripS: 8,
  bombS: 6,
  blastR: 7.5,
  blastV: 17,
};

export const POWERS = ['none', 'giant', 'turbo', 'spring', 'blast', 'grip', 'bomb'];
export const P = { NONE: 0, GIANT: 1, TURBO: 2, SPRING: 3, BLAST: 4, GRIP: 5, BOMB: 6 };

// Power-ups are snacks. What each one does is in world.js; this is what people read.
export const POWER_INFO = [
  null,
  { id: 'giant', name: 'Big burger', line: 'Twice the car, twice the shove' },
  { id: 'turbo', name: 'Chilli', line: 'Boost charges in a blink' },
  { id: 'spring', name: 'Jelly', line: 'The next hit bounces back on them' },
  { id: 'blast', name: 'Shaken soda', line: 'Everyone nearby goes flying' },
  { id: 'grip', name: 'Pineapple', line: 'Spikes out: hard to shove, no sliding' },
  { id: 'bomb', name: 'Hot potato', line: 'Bump someone to pass it on' },
];

// The eight buddies. `body` is the car, `dark` its shade; both are picked to stay apart
// for colour-blind players, and every buddy also has its own head shape.
export const BUDDIES = [
  { id: 'dill', name: 'Dill', kind: 'duck', body: 0xffc91f, dark: 0xd98b00 },
  { id: 'mochi', name: 'Mochi', kind: 'bunny', body: 0xff7eb0, dark: 0xd1427c },
  { id: 'rusty', name: 'Rusty', kind: 'fox', body: 0xf4562a, dark: 0xb02c10 },
  { id: 'moss', name: 'Moss', kind: 'frog', body: 0x3fb950, dark: 0x1f7a35 },
  { id: 'bruno', name: 'Bruno', kind: 'bear', body: 0x9a5f36, dark: 0x633716 },
  { id: 'waddle', name: 'Waddle', kind: 'penguin', body: 0x2f7df0, dark: 0x1649a8 },
  { id: 'pixel', name: 'Pixel', kind: 'cat', body: 0x8a56e8, dark: 0x5a2bb0 },
  { id: 'bolt', name: 'Bolt', kind: 'robot', body: 0x1fc4c0, dark: 0x0f8587 },
];
