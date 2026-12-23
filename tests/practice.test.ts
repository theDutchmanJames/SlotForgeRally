'use strict';
// Practice (renderer/practice/): where the ghost is and how far the car is from it, sectors, personal bests, the numbers of the charts, the file for a
// spreadsheet, setups and the check of a car before scrutineering.
const { test } = require('node:test'),
  assert = require('node:assert/strict');
process.env.TZ = 'UTC';
const Session = require('../renderer/practice/practicesession.js'),
  HallRun = require('../renderer/hall/hallrun.js'),
  Tm = require('../renderer/hall/halltiming.js'),
  Src = require('../renderer/stagesources.js'),
  D = require('../renderer/devices.js'),
  Keys = require('../renderer/keyboarddevice.js'),
  Virtual = require('../renderer/virtualhall.js');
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
test('thousands of runs: every one is read, the best and the file know all of them, the table has pages', async () => {
  const wall = (i: number) => new Date(2026, 0, 1, 12).getTime() + i * 3600000,
    all = Array.from({ length: 6000 }, (_, i) => ({ ...HISTORY[4], eventId: 'e' + i, runId: 'r1', wall: wall(i), shownUs: i ? 26 * S + (i % 7) * 10000 : 25 * S, setupName: i % 2 ? 'A' : 'B' })); // prettier-ignore
  assert.equal(P.bestOf(all), all[0]);
  assert.deepEqual(P.bySetup(all).map((g: Any) => [g.setup, g.runs.length]), [['B', 3000], ['A', 3000]]); // prettier-ignore
  // the file of the newest ones only: against the best of all, which is not in it
  const spots = P.course(QUARRY.cfg),
    line = (o: Any) => P.csv(spots, all.slice(-1), o).split('\r\n')[1];
  assert.match(line({ all }), /,1\.000,,A,/);
  assert.doesNotMatch(line({}), /,1\.000,,A,/);
  // the dots of the trend are drawn per colour, the best run is still a dot of its own
  const C = require('../renderer/practice/practicecharts.js'),
    svg = C.trend(all, { recordUs: null, setups: ['B', 'A'] });
  assert.equal((svg.match(/<circle/g) || []).length, 1);
  assert.equal((svg.match(/h0/g) || []).length > 1000, true);
  assert.match(svg, /personal best 25\.00 seconds/);
  assert.match(C.trend(all.slice(1), { recordUs: null, setups: [], part: true }), /26\.00 best of these/);
  // the reading goes on until there is no more
  const vm = require('node:vm'),
    asked: Any[] = [],
    api = { rallyRuns: async (o: Any) => { asked.push(o); const from = o.after ? all.indexOf(o.after) + 1 : 0, runs = all.slice(from, from + o.limit); return { runs, next: from + o.limit < all.length ? runs[runs.length - 1] : null }; } }, // prettier-ignore
    book = vm.runInNewContext(require('./source.cjs').code('renderer/practice/practicebook.js') + ';PracticeBook', { api, PracticeFacts: P, RallyRecords: {}, window: undefined }); // prettier-ignore
  assert.equal((await book.runs({ driverId: 'd' })).length, 6000);
  assert.equal(asked.length, 30);
  const Pages = require('../renderer/practice/mypages.js'),
    page = (n: number) => Pages.runs({ stages: [QUARRY], stage: QUARRY, cars: [{ id: 'c' }], car: { id: 'c' }, carName: () => 'Car', context: 'practice', setup: null, bad: false, days: 0, all, shown: all, recordUs: null, more: false, page: n }), // prettier-ignore
    rows = (h: string) => h.split('<tbody>').pop()!.split('</tbody>')[0].match(/<tr/g)!.length;
  assert.match(page(0), /6000 runs[\s\S]*Runs 1–50 of 6,000/);
  assert.match(page(119), /Runs 5,951–6,000 of 6,000/);
  assert.match(page(500), /Runs 5,951–6,000 of 6,000/);
  assert.deepEqual([rows(page(0)), rows(page(119))], [50, 50]);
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

// ---- a session: the hall of one stage, on a clock that is moved by hand ----
const keys = Keys.create({ settings: () => ({}) }),
  virtual = Virtual.create();
D.register(virtual.kind);
D.register(keys.kind);
const T0 = Date.UTC(2026, 11, 21, 19);
async function session(t: Any, more: Any = {}) {
  let steady = 0;
  const sent: Any[] = [],
    done: Any[] = [],
    clock = HallRun.clock({ wall: T0, us: 1e6, steady: () => steady }),
    put = (what: string) => async (save: Any) => void sent.push({ what, ...structuredClone(save) }),
    want = { stage: QUARRY, driver: { id: 'lotte', name: 'Lotte Visser' }, car: { id: 'lancia', manufacturer: 'Lancia', model: '037', raceClass: 'c' }, cls: { id: 'c', name: '80s & 90s' }, setup: 'Tarmac soft', rulebook: null, conditions: false, warmup: 0, runs: 1, gapSec: 20, virtual: false, ...more }; // prettier-ignore
  virtual.set(want.virtual);
  const s: Any = Session.create({ want, clock, id: 'p1', store: { kind: 'app', saveEvent: put('event'), saveRun: put('run'), saveCorrection: put('correction') }, timing: { settings: () => ({}), press: keys.press, noise: { beamMiss: 0 } }, done: (r: Any) => done.push(r) }); // prettier-ignore
  Src.setProvider({ list: () => s.run.timing.stages, fallback: Tm.fallback(s.hall.event()) });
  s.start();
  t.after(() => s.close());
  const go = (ms: number) => {
    for (let i = 0; i < ms; i += 20) {
      steady += 20;
      s.run.tick();
      s.look();
    }
  };
  const settle = async () => {
    await new Promise(r => setImmediate(r));
    await s.run.saved();
  };
  // from the lights to the green, and then a run by the keys
  const drive = () => {
    for (let i = 0; i < 400 && s.phase() !== 'running'; i++) go(20);
    for (const ms of [8000, 9000, 8000]) {
      go(ms);
      s.go();
    }
    go(100);
  };
  return { s, sent, done, go, settle, drive };
}
test('a practice run: the lights, the points by hand, saved as practice with its setup; the event comes with its first run', async (t: Any) => {
  const { s, sent, done, go, settle, drive } = await session(t);
  assert.equal(s.phase(), 'ready');
  await settle();
  assert.equal(sent.length, 0, 'looking at the page saves nothing');
  assert.equal(s.go(), '');
  assert.equal(s.phase(), 'countdown');
  drive();
  assert.equal(s.phase(), 'ready');
  await settle();
  assert.deepEqual(sent.map(x => x.what).slice(0, 2), ['event', 'run']);
  assert.deepEqual([sent[0].context, sent[0].event.entries.length, sent[0].event.simulated], ['practice', 1, undefined]);
  assert.deepEqual([sent[1].eventId, sent[1].run.runId, sent[1].setupName, sent[1].run.accepted], ['p1', 'r1@2', 'Tarmac soft', true]); // prettier-ignore
  assert.deepEqual([done[0].status, done[0].points.map((p: Any) => p.key), done[0].sim], ['ok', ['L1S1', 'L1S2', 'F'], false]);
  assert.ok(done[0].us > 20e6 && done[0].us < 30e6, String(done[0].us));
  // the next one is another entry of the same event, with the setup of that moment
  s.setSetup('Snow');
  s.go();
  assert.equal(s.phase(), 'ready', 'a second press at the finish starts nothing');
  go(1000);
  s.go();
  drive();
  await settle();
  const second = sent.filter(x => x.what === 'run').pop();
  assert.deepEqual([second.run.runId, second.setupName], ['r2@2', 'Snow']);
  go(1000);
  assert.equal(done.length, 2, 'one run for one press');
});
test('Esc: a countdown is called off without a trace; a car that runs is stopped, and stays in the history without a time', async (t: Any) => {
  const { s, sent, done, go, settle } = await session(t);
  s.go();
  go(300);
  s.stop();
  assert.equal(s.phase(), 'ready');
  await settle();
  assert.deepEqual([sent.length, done.length], [0, 0]);
  s.go();
  for (let i = 0; i < 400 && s.phase() !== 'running'; i++) go(20);
  go(3000);
  s.stop();
  assert.equal(s.phase(), 'ready');
  await settle();
  assert.deepEqual([done.length, done[0].status], [1, 'DNF']);
  // (the entry that was called off is not in the event)
  assert.equal(sent.filter(x => x.what === 'event').pop().event.entries.length, 1);
});
test('back to back with warm-up laps: the laps come once, the next run after the pause, and Esc ends the series', async (t: Any) => {
  const { s, done, go, drive } = await session(t, { runs: 3, warmup: 1, gapSec: 5 });
  s.go();
  assert.equal(s.phase(), 'warmup');
  s.go();
  assert.equal(s.phase(), 'countdown');
  drive();
  assert.deepEqual([done.length, s.phase(), s.left()], [1, 'gap', 2]);
  assert.ok(s.gapSec() > 4 && s.gapSec() <= 5);
  go(5100);
  assert.equal(s.phase(), 'countdown', 'no warm-up laps the second time');
  drive();
  assert.deepEqual([done.length, s.phase(), s.left()], [2, 'gap', 1]);
  s.stop();
  go(8000);
  assert.deepEqual([s.phase(), done.length], ['ready', 2]);
});
test('max time: the run is kept as a max time; with event conditions the rulebook decides', async (t: Any) => {
  const { s, done, go } = await session(t, { conditions: true });
  assert.equal(s.hall.cfgOf(2).run.maxTimeSec, 120);
  assert.equal(s.hall.cfgOf(2).run.lights.reds, 5);
  s.go();
  for (let i = 0; i < 500 && s.phase() !== 'running'; i++) go(20);
  go(125000);
  assert.deepEqual([done.length, done[0].status], [1, 'MT']);
});
test('the virtual hall: a made-up car drives, and nothing is kept', async (t: Any) => {
  const { s, sent, done, go, settle } = await session(t, { virtual: true });
  assert.equal(s.hall.event().simulated, true);
  s.go();
  go(90000);
  await settle();
  assert.deepEqual([sent.length, done.length, done[0].sim], [0, 1, true]);
});

test('My pages write the total of a rally as its rulebook says: 1:59.79, or 119.79', () => {
  const Pages = require('../renderer/practice/mypages.js'),
    event = (longTimes: string) => ({ eventId: longTimes, name: 'Rally', date: '2026-12-01', state: 'final', entryId: 'e', carId: 'c', classId: '', className: '', pos: 1, classPos: 1, totalUs: 119790000, gapUs: 0, stages: [], others: [], timing: { dp: 2, longTimes } }), // prettier-ignore
    page = (how: string) =>
      Pages.stats({
        driver: { name: 'A' },
        face: '',
        cars: 1,
        today: '2026-12-23',
        tab: 'events',
        events: [event(how)],
        rival: '',
        span: 'all',
        carName: () => 'Car'
      });
  assert.match(page('clock'), />1:59\.79</);
  assert.match(page('seconds'), />119\.79</);
});
test('a run that is ready says what starts it: Space for the start lights, the first crossing with a flying start', () => {
  const { html } = require('../renderer/practice/practicerun.js'),
    say = (startType: string) => /pr-say">([^<]*)</.exec(html.clock({ phase: 'armed', done: null, today: [], runs: 1, lights: { of: 5, reds: 0, green: false }, stage: { cfg: { run: { startType } } } }))![1]; // prettier-ignore
  assert.deepEqual(['standing', 'flying', 'power', 'manual'].map(say), ['Press Space for the start lights.', 'The first crossing starts the clock.', 'Press Space to start.', 'Press Space to start.']); // prettier-ignore
});
