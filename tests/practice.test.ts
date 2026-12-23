'use strict';
// Practice (renderer/practice/): where the ghost is and how far the car is from it, sectors, personal bests, the numbers of the charts, the file for a
// spreadsheet, setups and the check of a car before scrutineering.
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const P = require('../renderer/practice/practicefacts.js'),
  Rules = require('../renderer/rally/rulebook.js');
type Any = any; // rows of the storage, as the tests make them
const S = 1e6;

const QUARRY = P.stageOf({ id: 'quarry', name: 'Quarry Climb', type: 'pointToPoint', length: 9.8, splits: 2, surface: 'tarmac' }, 2),
  LOOP = P.stageOf({ id: 'forest', name: 'Forest Loop', type: 'lapLoop', laps: 3, length: 13.4, splits: 1, splitNames: ['Bridge'] }, 1);
const pts = (...t: number[]) => t.map((s, i) => ({ key: i === t.length - 1 ? 'F' : 'L1S' + (i + 1), cumUs: Math.round(s * S) }));
const at = (day: number, min = 0) => new Date(2026, 11, day, 20, min).getTime();
let n = 0;
const run = (wall: number, times: number[], more: Any = {}): Any => ({ context: 'practice', eventId: 'p' + ++n, runId: 'e1@1', stageId: 'quarry', stageName: 'Quarry Climb', variant: 'pointToPoint/1/standing', lapM: 9.8, driverId: 'lotte', driverName: 'Lotte Visser', carId: 'lancia', carName: 'Lancia 037', className: '80s & 90s', status: 'ok', counts: true, shownUs: Math.round(times[times.length - 1] * S), wall, setupName: 'Tarmac soft', conditions: '', points: pts(...times), ...more }); // prettier-ignore
const HISTORY = [
  run(at(1), [8.5, 18.1, 26.54], { setupName: 'Tarmac hard' }),
  run(at(1, 5), [8.6, 18.3, 26.9], { setupName: 'Tarmac hard' }),
  run(at(7), [8.33, 17.8, 26.03]),
  run(at(21), [8.4, 17.98, 120], { status: 'MT', counts: false }),
  run(at(21, 3), [8.31, 17.7, 25.94]),
  run(at(21, 5), [8.2, 17.0, 25.0], { status: 'EXC', counts: false, conditions: '=cut "the" corner' }),
  run(at(21, 9), [8.27, 17.61, 25.81])
];

test('the points of a stage lie where the ghost run says they are, and evenly without one', () => {
  assert.deepEqual(P.course(QUARRY.cfg).map((s: Any) => [s.key, s.label, Math.round(s.at * 100)]), [['L1S1', 'Split 1', 33], ['L1S2', 'Split 2', 67], ['F', 'Finish', 100]]); // prettier-ignore
  assert.deepEqual(P.course(QUARRY.cfg, ['Hairpin'], pts(5, 15, 20)).map((s: Any) => [s.label, s.at]), [['Hairpin', 0.25], ['Split 2', 0.75], ['Finish', 1]]); // prettier-ignore
  assert.deepEqual(
    P.course(LOOP.cfg, LOOP.names).map((s: Any) => s.key),
    ['L1S1', 'L1', 'L2S1', 'L2', 'L3S1', 'F']
  );
  assert.deepEqual(
    P.course(LOOP.cfg, LOOP.names)
      .slice(0, 2)
      .map((s: Any) => s.label),
    ['Lap 1 · Bridge', 'Lap 1']
  );
});
test('the ghost: measured at the points, estimated in between, and a car is never past a beam it has not passed', () => {
  const ghost = pts(8, 18, 26),
    spots = P.course(QUARRY.cfg, [], ghost);
  assert.equal(P.placeAt(spots, ghost, 13 * S), 0.5);
  assert.deepEqual([P.placeAt(spots, ghost, -1), P.placeAt(spots, ghost, 99 * S)], [0, 1]);
  // before the first point there is no difference to show
  assert.deepEqual(P.chase(spots, ghost, [], 4 * S, 9.8), { deltaUs: null, key: null, ghostAt: 4 / 26, meAt: 4 / 26, gapM: 0 });
  // 0.26 s quicker at split 1: 0.1 m ahead of the ghost from there on
  const c = P.chase(spots, ghost, pts(7.74, 0).slice(0, 1), 13 * S, 9.8);
  assert.deepEqual([c.deltaUs, c.key, c.gapM], [-0.26 * S, 'L1S1', 0.1]);
  // a car that stands still waits before the next beam
  assert.equal(P.chase(spots, ghost, pts(7.74, 0).slice(0, 1), 25 * S, 9.8).meAt, spots[1].at);
  assert.equal(P.chase(spots, ghost, pts(8, 18, 27), 27 * S, 9.8).meAt, 1);
  // a point that the ghost has no time for is left out
  assert.equal(P.chase(spots, ghost.slice(1), pts(7.74, 0).slice(0, 1), 9 * S, 9.8).deltaUs, null);
});
test('the splits of a run beside the personal best and the record, with the best sectors', () => {
  const spots = P.course(QUARRY.cfg),
    best = P.bestSectors(spots, HISTORY);
  // (the bad run and the max time do not count, however quick their sectors)
  assert.deepEqual(best, { us: [8270000, 9340000, 8200000], idealUs: 25.81 * S });
  const rows = P.rows(spots, HISTORY[6].points, { pb: HISTORY[4].points, record: pts(8.12, 17.44, 25.61), best: best.us });
  assert.deepEqual(rows.map((r: Any) => [r.toPbUs / S, r.toRecordUs / S, r.sectorUs / S, r.bestSector]), [[-0.04, 0.15, 8.27, true], [-0.09, 0.17, 9.34, true], [-0.13, 0.2, 8.2, true]]); // prettier-ignore
  // a split that was missed: no sector on either side of it
  assert.deepEqual(P.sectors(spots, [HISTORY[6].points[0], HISTORY[6].points[2]]), [8.27 * S, null, null]);
});
test('how a personal best came down, and every run against the best of its moment', () => {
  assert.deepEqual(P.steps(HISTORY).map((s: Any) => [s.run.shownUs / S, s.gainUs === null ? null : s.gainUs / S]), [[25.81, -0.13], [25.94, -0.09], [26.03, -0.51], [26.54, null]]); // prettier-ignore
  assert.equal(P.bestOf(HISTORY), HISTORY[6]);
  const then = P.toBestThen(HISTORY);
  assert.deepEqual(HISTORY.map(r => then.get(r)), [null, 0.36 * S, -0.51 * S, null, -0.09 * S, null, -0.13 * S]); // prettier-ignore
  assert.equal(P.average(HISTORY, 2), 25.875 * S);
  assert.deepEqual([...P.numbers([...HISTORY].reverse()).entries()].map(([r, i]: Any) => [new Date(r.wall).getDate(), i]), [[1, 1], [1, 2], [7, 1], [21, 1], [21, 2], [21, 3], [21, 4]]); // prettier-ignore
  assert.deepEqual([P.isBad(HISTORY[5]), P.isBad({ context: 'event', status: 'EXC' })], [true, false]);
});
test('the table of personal bests: practice and events apart, the record, and a stage that got longer starts again', () => {
  const best = (context: string, carId: string, us: number, more: Any = {}) => ({ context, driverId: 'lotte', carId, stageId: 'quarry', variant: 'pointToPoint/1/standing', lapM: 9.8, us: us * S, eventId: context, runId: carId, runs: 3, ...more }), // prettier-ignore
    bests = [best('practice', 'lancia', 25.81), best('event', 'lancia', 25.61), best('practice', 'audi', 26.48), best('practice', 'audi', 20, { lapM: 7 }), best('practice', 'audi', 21, { driverId: 'pieter' }), best('practice', 'audi', 19, { variant: 'pointToPoint/1/flying' })], // prettier-ignore
    records = [{ stageId: 'quarry', variant: 'pointToPoint/1/standing', classId: '', us: 25.61 * S, eventId: 'event', runId: 'lancia', current: true }, { stageId: 'quarry', variant: 'pointToPoint/1/standing', classId: 'modern', us: 25.7 * S, eventId: 'x', runId: 'y', current: true }], // prettier-ignore
    cells = (context: string, more: Any = {}) => Object.fromEntries(Object.entries(P.table({ stages: [QUARRY], bests, records, driverId: 'lotte', context, ...more })[0].cells).map(([k, c]: Any) => [k, [c.us / S, c.gapUs === null ? null : c.gapUs / S, c.quickest, c.record]])); // prettier-ignore
  assert.deepEqual(cells('practice'), { lancia: [25.81, 0.2, true, false], audi: [26.48, 0.87, false, false] });
  assert.deepEqual(cells('event'), { lancia: [25.61, 0, true, true] });
  assert.deepEqual(cells('').lancia, [25.61, 0, true, true]);
  assert.deepEqual(cells('practice', { gapTo: 'class', classOf: (id: string) => (id === 'audi' ? 'modern' : 'classic') }), { lancia: [25.81, null, true, false], audi: [26.48, 0.78, false, false] }); // prettier-ignore
});
test('the numbers of the charts', () => {
  assert.deepEqual(P.spread([5, 1, 2, 3, 4]), { n: 5, min: 1, q1: 2, median: 3, q3: 4, max: 5 });
  assert.equal(P.spread([]), null);
  assert.deepEqual(
    P.bySetup(HISTORY).map((s: Any) => [s.setup, s.runs.length]),
    [
      ['Tarmac hard', 2],
      ['Tarmac soft', 5]
    ]
  );
  assert.deepEqual(P.bins([25.81 * S, 25.89 * S, 26.03 * S]).map((b: Any) => [b.fromUs / S, b.n]), [[25.8, 2], [25.9, 0], [26, 1]]); // prettier-ignore
  assert.ok(P.bins([10 * S, 100 * S]).length <= 26);
  const spots = P.course(QUARRY.cfg),
    best = P.bestSectors(spots, HISTORY).us,
    heat = P.heat(spots, HISTORY, best);
  assert.deepEqual(
    heat[6].cells.map((c: Any) => c.tone),
    ['best', 'best', 'best']
  );
  assert.deepEqual(
    heat[4].cells.map((c: Any) => c.tone),
    ['near', 'near', 'near']
  );
  assert.deepEqual(
    heat[0].cells.map((c: Any) => c.tone),
    ['far', 'far', 'far']
  );
  assert.deepEqual(P.weakest(spots, HISTORY.slice(0, 5), HISTORY[6].points), { i: 1, us: 200000 });
});
test('the file for a spreadsheet: every split, the result in words, and no text that turns into a formula', () => {
  const lines = P.csv(P.course(QUARRY.cfg), HISTORY, { numberOf: P.numbers(HISTORY) }).split('\r\n');
  assert.equal(lines[0], '\ufeffDate,Time,Run,Kind,Stage,Driver,Car,Class,Split 1,Split 2,Finish,To PB then,Result,Setup,Note');
  assert.equal(
    lines[7],
    '2026-12-21,20:09,4,Practice,Quarry Climb,Lotte Visser,Lancia 037,80s & 90s,8.270,17.610,25.810,-0.130,,Tarmac soft,'
  );
  assert.match(lines[4], /,120\.000,,max time,/);
  assert.match(lines[6], /bad run,Tarmac soft,"'=cut ""the"" corner"$/);
  assert.match(P.csv(P.course(QUARRY.cfg), HISTORY, { separator: ';' }), /;8,270;17,610;25,810;-0,130;/);
});
test('setups: complete, the one on the car, a gearing as a ratio', () => {
  const car = { setups: [{ name: ' Snow ', tyres: 'ribbed', gearing: '9:28' }, { name: '' }, null, { id: 'b', name: 'Tarmac', current: true, weight: '4 g', made: 5 }] }; // prettier-ignore
  assert.deepEqual(P.setups(car).map((s: Any) => [s.id, s.name, s.current, s.made]), [['Snow', 'Snow', false, null], ['b', 'Tarmac', true, 5]]); // prettier-ignore
  assert.equal(P.currentSetup(car)!.name, 'Tarmac');
  assert.equal(P.setupLine(P.setups(car)[0]), 'ribbed · 9:28');
  assert.deepEqual([P.ratio('9:27'), P.ratio('9 / 28'), P.ratio('long')], [3, 3.11, null]);
  assert.deepEqual([P.setups(null), P.setups({ setups: 'x' })], [[], []]);
});
test('before scrutineering: what the fields of the car say', () => {
  const cfg = Rules.resolve(null).cfg,
    cls = { id: 'c', name: '80s & 90s', yearFrom: 1980, yearTo: 1999, rearAxleMax: 60 },
    of = (car: Any) => Object.fromEntries(P.precheck({ id: 'x', ...car }, cls, cfg).map((c: Any) => [c.id, c.state]));
  const good = of({ firstRallied: 1982, rearAxleMm: 59.5, noMagnet: 'yes', motorInline: 'yes' }),
    wrong = of({ firstRallied: 1975, rearAxleMm: 61 }),
    empty = of({});
  assert.deepEqual([good.class, good.axle], ['ok', 'ok']);
  assert.deepEqual([wrong.class, wrong.axle], ['no', 'no']);
  assert.deepEqual([empty.class, empty.axle], ['ask', 'ask']);
  assert.ok(Object.values(good).includes('ok') && Object.keys(good).length > 2);
});
