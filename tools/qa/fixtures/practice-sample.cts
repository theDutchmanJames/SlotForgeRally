'use strict';
// Six weeks of practice for the sample driver (Lotte Visser) with her cars, up to today: the numbers of docs/previews/practice.html (Quarry Climb with the
// Lancia 037: Tarmac hard, then Tarmac soft, a max time after a deslot and a bad run). Every run is made of raw crossings, as a board gives them, so the
// times come from the engine. sample(now) gives what the app saves: [{ event, runs: [{ run, setupName, conditions, bad }] }] and the setups per car.
const path = require('node:path');
const app = path.resolve(__dirname, '../../..'),
  K = require(path.join(app, 'renderer/rally/corrections.js')),
  P = require(path.join(app, 'renderer/practice/practicefacts.js')),
  Session = require(path.join(app, 'renderer/practice/practicesession.js'));
type Any = any; // records of the database and the engine
const SETUPS: Record<string, Any[]> = {
  car7: [
    { id: 's1', name: 'Tarmac hard', tyres: 'Hard rears', gearing: '9:27', weight: 'no lead' },
    { id: 's2', name: 'Tarmac soft', tyres: 'Soft urethane 19 × 10', front: 'Hard, trued 18.5', gearing: '9:27', motor: 'Long-can 21k rpm', weight: '4 g, front', guide: 'Medium braid', current: true, notes: 'Rears scuffed for 10 laps before a session. Car lifts the inside rear in the hairpin: try 1 g more on the left.' }, // prettier-ignore
    { id: 's3', name: 'Gravel and snow', tyres: 'Ribbed rears', gearing: '9:28', weight: '6 g lead', guide: 'Soft guide' }
  ],
  car2: [{ id: 's4', name: 'Snow', tyres: 'Ribbed', gearing: '9:28', current: true }]
};
/** days ago, the setup, [split 1, split 2, finish] or the finish alone, with a word when it is another kind of run */
type Line = [number, string, (number | string)[]];
const QUARRY: Line[] = [
  [41, 'Tarmac hard', ['8.62 18.31 26.92', '8.55 18.20 26.72', '8.49 18.06 26.54', '8.58 18.27 26.80']],
  [37, 'Tarmac hard', ['8.52 18.12 26.66', '8.50 18.08 26.58', '8.54 18.19 26.75', '8.53 18.15 26.69', '8.51 18.10 26.61']],
  [33, 'Tarmac hard', ['8.51 18.11 26.62', '8.50 18.07 26.57', '8.53 18.16 26.70']],
  [28, 'Tarmac hard', ['8.47 18.00 26.48', '8.41 17.90 26.24', '8.45 17.99 26.40', '8.50 18.04 26.55', '8.43 17.97 26.33', '8.46 18.02 26.41']],
  [21, 'Tarmac hard', ['8.44 17.96 26.36', '8.48 18.03 26.47', '8.42 17.93 26.29']],
  [14, 'Tarmac soft', ['8.40 17.86 26.18', '8.34 17.72 26.03', '8.38 17.81 26.12', '8.41 17.88 26.22', '8.36 17.79 26.10', '8.37 17.83 26.14', '8.35 17.76 26.07']],
  [7, 'Tarmac soft', ['8.35 17.80 26.10', '8.38 17.86 26.18', '8.37 17.75 26.05', '8.40 17.89 26.21', '8.36 17.82 26.12', '8.41 17.90 26.26', '8.30 17.77 25.91', '8.22 17.80 26.11', '8.33 17.83 26.10']],
  [0, 'Tarmac soft', ['8.45 17.98 26.44', '8.40 17.88 26.21', '8.36 17.97 26.30', '8.33 17.85 26.05', '8.31 17.82 26.08', 'MT 8.34 17.8 deslot after split 2', '8.31 17.70 25.88 fresh braid', '8.35 17.79 26.06', 'BAD 8.10 16.90 24.90 cut the corner']]
]; // prettier-ignore
const OTHERS: [string, string, number, string, string[]][] = [
  ['forest-loop', 'car7', 10, 'Gravel and snow', ['14.30 28.40 42.60', '14.10 28.10 42.18', '14.20 28.30 42.44']],
  ['twin-ridge', 'car7', 9, 'Tarmac soft', ['25.90 51.90', '25.70 51.58']],
  ['snow-pass', 'car7', 8, 'Gravel and snow', ['12.10 24.20 36.30 48.30']],
  ['harbour-sprint', 'car7', 6, 'Tarmac soft', ['9.80 20.12', '9.90 20.33']],
  ['forest-loop', 'car2', 12, 'Snow', ['14.40 28.70 42.90']],
  ['quarry-climb', 'car2', 5, 'Snow', ['8.50 18.02 26.48', '8.55 18.10 26.61']],
  ['snow-pass', 'car2', 4, 'Snow', ['11.90 23.90 35.90 47.88']],
  ['quarry-climb', 'car6', 13, '', ['8.70 18.40 27.02']],
  ['harbour-sprint', 'car6', 13, '', ['10.20 21.04']]
]; // prettier-ignore
/** one run from its crossings; the lamps go out at 10 s on the clock of the board */
function runOf(entryId: string, stage: Any, words: string, wall: number): Any {
  const run = K.newRun(entryId, stage.stage),
    max = words.startsWith('MT '),
    said = [...words.matchAll(/\d+\.\d+/g)].map(m => Math.round(Number(m[0]) * 1e6)),
    // (a double lap of a crossover passes two beams: the other lane halfway, then its own)
    twin = stage.type === 'crossover',
    times = twin ? said.flatMap((t, i) => [Math.round((t + (said[i - 1] || 0)) / 2), t]) : said,
    go = 10e6,
    loop = stage.type !== 'pointToPoint',
    roles = loop ? times.map(() => 'lap') : [...Array.from({ length: stage.splits }, (_, i) => 'split' + (i + 1)), 'finish'];
  const cross = (role: string, tUs: number, k: number) => ({ stage: stage.stage, role, tUs, source: 'board:A', ...(twin ? { lane: k % 2 ? 2 : 1 } : {}) }); // prettier-ignore
  const raw = [cross(loop ? 'lap' : 'start', go + 200000, 0), ...times.map((t, i) => cross(roles[i], go + t, i + 1))];
  run.attempts.push({ n: 1, kind: 'timed', wall, endWall: wall + 60000, end: max ? 'dnf' : 'finished', notes: [], greenUs: go, countdownUs: go - 5e6, raw, ...(max ? { cut: { us: go + 20e6, kind: 'dnf', why: 'stopped', by: 'Driver' } } : {}) }); // prettier-ignore
  run.corrections.push({ id: `${run.runId}#1`, kind: 'accept', value: null, reason: '', by: 'Driver', wall: wall + 61000, attempt: 1 });
  return run;
}
function sample(catalogue: Any, now: number, driverId = 'lotte-visser') {
  const driver = catalogue.drivers.find((d: Any) => d.id === driverId),
    out: Any[] = [];
  const add = (trackId: string, carId: string, ago: number, setup: string, list: string[]) => {
    const i = catalogue.tracks.findIndex((t: Any) => t.id === trackId),
      stage = P.stageOf(catalogue.tracks[i], i + 1),
      car = catalogue.slotcars.find((c: Any) => c.id === carId),
      d = new Date(now - ago * 864e5);
    // (today: up to a few minutes ago)
    const from = ago ? new Date(d.getFullYear(), d.getMonth(), d.getDate(), 14, 2).getTime() : now - (list.length * 3 + 2) * 60000;
    const event = Session.eventOf({ stage, driver, car, cls: catalogue.raceclasses.find((c: Any) => c.id === car.raceClass) || null, setup, rulebook: null, conditions: true, warmup: 0, runs: 1, gapSec: 20, virtual: false }, `practice-${trackId}-${carId}-${ago}`, from); // prettier-ignore
    event.entries = list.map((_, k) => ({ entryId: 'r' + (k + 1), no: k + 1, driverId, driverName: driver.name, carId, carName: `${car.manufacturer} ${car.model}`, classId: car.raceClass, groupId: null, tags: [], rtr: false, checkIn: 'in', scrut: [], parc: [] })); // prettier-ignore
    out.push({ event, runs: list.map((w, k) => ({ run: runOf('r' + (k + 1), event.stages[0], w, from + k * 3 * 60000), setupName: setup, conditions: w.replace(/^(?:(?:MT|BAD) )?(?:\d+\.\d+ ?)+/, ''), bad: w.startsWith('BAD ') })) }); // prettier-ignore
  };
  for (const [ago, setup, list] of QUARRY) add('quarry-climb', 'car7', ago, setup, list as string[]);
  for (const [track, car, ago, setup, list] of OTHERS) add(track, car, ago, setup, list);
  const made: Record<string, number> = { s1: 41, s2: 14, s3: 12, s4: 12 };
  return { events: out, setups: Object.fromEntries(Object.entries(SETUPS).map(([id, l]) => [id, l.map(s => ({ ...s, made: now - made[s.id] * 864e5 }))])) }; // prettier-ignore
}
/** 6000 runs of one driver with one car on one stage: 75 days of 80 runs. The quickest of all (24.900) is the very first one */
function many(catalogue: Any, now: number): Any[] {
  const i = catalogue.tracks.findIndex((t: Any) => t.id === 'quarry-climb'),
    stage = P.stageOf(catalogue.tracks[i], i + 1),
    driver = catalogue.drivers.find((d: Any) => d.id === 'lotte-visser'),
    car = catalogue.slotcars.find((c: Any) => c.id === 'car7'),
    cls = catalogue.raceclasses.find((c: Any) => c.id === car.raceClass) || null;
  return Array.from({ length: 75 }, (_, day) => {
    const from = now - (75 - day) * 864e5,
      setup = ['Tarmac hard', 'Tarmac soft', 'Snow'][Math.floor(day / 25)],
      event = Session.eventOf({ stage, driver, car, cls, setup, rulebook: null, conditions: true, warmup: 0, runs: 1, gapSec: 20, virtual: false }, 'many-' + day, from); // prettier-ignore
    event.entries = Array.from({ length: 80 }, (__, k) => ({ entryId: 'r' + (k + 1), no: k + 1, driverId: driver.id, driverName: driver.name, carId: car.id, carName: `${car.manufacturer} ${car.model}`, classId: car.raceClass, groupId: null, tags: [], rtr: false, checkIn: 'in', scrut: [], parc: [] })); // prettier-ignore
    return {
      context: 'practice', event, rulebook: null, audit: [],
      runs: event.entries.map((e: Any, k: number) => {
        const us = day + k ? 25 + ((day * 80 + k) * 37 % 900) / 1000 + (74 - day) / 200 : 24.9,
          t = (part: number) => (us * part).toFixed(3);
        return { run: runOf(e.entryId, event.stages[0], `${t(0.32)} ${t(0.69)} ${us.toFixed(3)}`, from + k * 180000), setupName: setup, conditions: '' };
      })
    }; // prettier-ignore
  });
}
module.exports = { sample, many, SETUPS };
if (require.main === module) {
  // node tools/node-ts.cts tools/qa/fixtures/practice-sample.cts <new profile folder>: the sample rally with the 6000 runs
  const { load, bundle, fixture } = require('./load-rally.cts'),
    file = bundle('final');
  file.rally = { ...file.rally, events: [...file.rally.events, ...many(fixture('final').catalogue, Date.now())] };
  load(process.argv[2], 'final', file).catch((error: Error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
