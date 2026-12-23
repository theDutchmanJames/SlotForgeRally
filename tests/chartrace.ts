// What the charts read of a rally on the hall clock (chartextras.ts progress): cars, a state and how long a car is on its lap. For tests only.
'use strict';
const race = (o: { firstLap?: string }) => {
  const car = { lane: 0, driverId: 'd', driverName: 'Driver', laps: [] as number[], bad: [], invalid: [], removed: [], pitLaps: [], redLaps: [], last: 0, started: true, done: false }, // prettier-ignore
    eng = {
      cars: [car as typeof car & Record<string, unknown>],
      rivals: [],
      status: 'ready',
      flag: 'green',
      endAt: 0,
      at: 0,
      start: (_t: number) => void (eng.status = 'running'),
      cross: (_i: number, t: number) => void (car.laps.push(t - car.last), (car.last = t)),
      pause: (t: number) => void ((eng.status = 'paused'), (eng.at = t)),
      resume: (t: number) => void ((eng.status = 'running'), (car.last += t - eng.at)),
      stop: (t: number) => void ((eng.status = 'finished'), (eng.endAt = t)),
      lapElapsed: (_i: number, now: number) => (eng.status === 'paused' ? eng.at : now) - car.last
    };
  return Object.assign(eng, { firstLap: o.firstLap });
};
module.exports = { race };
export type {}; // (a module of its own)
