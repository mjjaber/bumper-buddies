// A round played on this device: the people here, plus computer drivers.
//
// Every kind of round looks the same from outside, online ones too:
//   round.world           what to draw
//   round.seats           car indexes driven from this device (empty when only watching)
//   round.rate            how fast to run its clock (1 here; online it drifts a touch to stay in step)
//   round.tick(drive)     one tick of 1/60 s. `drive(seat, out)` must fill out.x, out.z (floor
//                         directions) and out.held (boost) for each of `seats`. Returns the events
//                         of that tick; the array is reused, so read it straight away.

import { callIt, createWorld, step, setInput } from './sim/world.js';
import { HZ } from './sim/config.js';
import { makeBrain, think } from './sim/bots.js';

const hand = { x: 0, z: 0, held: false };

export class LocalRound {
  constructor({ arena, seed, riders, lives, level = 'normal', seats = [0] }) {
    this.world = createWorld({ arena, seed, riders, lives });
    this.seats = seats;
    this.rate = 1;
    this.online = false;
    this.events = [];
    this.brains = riders.map((r, i) => (r.bot ? makeBrain((seed ^ (i * 7919)) >>> 0, r.level || level) : null));
  }

  tick(drive) {
    const w = this.world;
    this.seats.forEach((car, seat) => {
      drive(seat, hand);
      setInput(w, car, hand.x, hand.z, hand.held);
    });
    this.brains.forEach((b, i) => b && think(w, i, b));
    this.events.length = 0;
    step(w, this.events);
    // Several people here and all of them out: nobody wants to watch computer drivers settle it.
    this.alone = this.seats.length > 1 && w.phase === 1 && this.seats.every((i) => !w.cars[i].lives) ? (this.alone || 0) + 1 : 0;
    if (this.alone > 3.5 * HZ) callIt(w);
    return this.events;
  }
}
