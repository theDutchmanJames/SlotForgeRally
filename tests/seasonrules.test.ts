// SlotForge Rally: one round of a championship is worked out the same way everywhere: with the rally's own rules, and only the points and the power stage
// of the championship (Championship.roundCfg); and which round a rally is when the rounds of the championship changed (roundNo).
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const Ch = require('../renderer/rally/championship.js'),
  E = require('../renderer/rally/event.js'),
  H = require('../renderer/rally/hall.js'),
  K = require('../renderer/rally/corrections.js'),
  Stage = require('../renderer/rally/stage.js'),
  Rules = require('../renderer/rally/rulebook.js'),
  Rec = require('../renderer/rallyrecords.js'),
  Run = require('../renderer/hall/hallrun.js'),
  Store = require('../renderer/hall/hallstore.js'),
  Frame = require('../renderer/rallyframe.js'),
  Results = require('../renderer/results/resultsbook.js'),
  Library = require('../renderer/library/librarybook.js'),
  Season = require('../renderer/setup/rallyseason.js'),
  Home = require('../renderer/home/homefacts.js');
type Any = any; // records as the test makes them
const WALL = Date.UTC(2026, 11, 22, 20),
  CLASSES = [{ id: 'c1', name: 'One', rules: [] }];
// the rally: a DNF counts as max time, and that is 70 s. The championship's own rulebook says 120 s, and has a power stage.
const own = { id: 'own', name: 'Own', run: { maxTimeSec: 70 }, results: { dnfCounts: 'maxTime' }, groups: { mode: 'none' } },
  book = { id: 'season', name: 'Season', run: { maxTimeSec: 120 }, results: { dnfCounts: 'notClassified' } };
function night(state = 'final') {
  const stages = [1, 2].map(n => ({ stage: n, id: 's' + n, name: 'S' + n, type: 'lapLoop', laps: 3, lengthM: 10, surface: 'gravel' })),
    event = E.create({ id: 'night', name: 'Night', date: '2026-12-22', stages, classes: CLASSES, state, slot: 1, championship: { id: 'ch', round: 1 }, entries: [1, 2, 3].map(n => ({ entryId: 'x' + n, no: n, driverId: 'd' + n, driverName: 'Driver ' + n, carId: 'car' + n, classId: 'c1', checkIn: 'in' })) }), // prettier-ignore
    times: Any[][] = [[10, 'DNF'], [60, 60], [61, 61]]; // prettier-ignore
  const runs = times.flatMap((l, i) => l.map((t, s) => {
    const cfg = Stage.cfgFor(stages[s], own);
    return K.apply(K.newRun('x' + (i + 1), s + 1), typeof t === 'number' ? { kind: 'typeTime', value: { us: t * 1e6 }, reason: 'card', accepts: true } : { kind: 'setStatus', value: t, reason: 'broke', accepts: true }, { by: 'Director', wall: WALL }, { cfg }).run; // prettier-ignore
  })); // prettier-ignore
  return { event, rulebook: own, runs };
}
const record = (more: Any = {}) => ({ id: 'ch', name: 'Season', rulebook: 'season', rounds: [{ event: 'night', name: 'One', date: '2026-12-22' }], ...more }); // prettier-ignore
const lists = { rulebooks: [book], drivers: [1, 2, 3].map(n => ({ id: 'd' + n, name: 'Driver ' + n })), raceclasses: CLASSES, teams: [], events: [], championships: [] }; // prettier-ignore
function session(x: Any) {
  const us = 1e6;
  return Run.create({ hall: H.create({ ...x, nowUs: us, wall: WALL }), clock: Run.clock({ wall: WALL, us, rate: 0 }), store: Store.memory(), records: {} }); // prettier-ignore
}
const bookOf = (s: Any, championship: Any) => Results.make({ sc: s.scene(), audit: s.hall.audit(), runs: s.hall.runs(), wall: WALL, championship }); // prettier-ignore
const digest = (x: Any) => Library.digest({ eventId: x.event.id, name: x.event.name, date: x.event.date, state: x.event.state }, x);
const points = (season: Any) => Object.fromEntries(season.rows.map((r: Any) => [r.id ?? r.driverId, r.total]));

test('a round has the same points on the Championships page, Home, the Database, Results and the live screens', async () => {
  const x = night(),
    want = { d1: 25, d2: 20, d3: 16 },
    cfg = Rules.resolve(Rec.rulebookOf(book)).cfg;
  const season = await Season.season(record(), lists, async () => x);
  assert.deepEqual(points(Season.tables(season, lists)[0].season), want, 'Championships');
  assert.deepEqual(points(Home.season(record(), cfg, [x], new Map())), want, 'Home');
  const lib = Library.make({ digests: [digest(x)], records: [] }).championship(record(), [book]);
  assert.deepEqual(points(lib.tables.drivers), want, 'Database');
  const s = session(x),
    champ = { champ: season.champ, rounds: [], cfg };
  assert.deepEqual(points(bookOf(s, champ).champ().tables[0].season), want, 'Results');
  const f = Frame.create({ hall: s.hall, championship: () => champ }).frame(1e6);
  assert.deepEqual(points({ rows: f.champ.drivers }), want, 'the live screens');
});

test('the power stage is the one of the championship, on Home too', () => {
  const x = night(),
    cfg = Rules.resolve(Rec.rulebookOf({ ...book, powerStage: { on: true, points: [3, 2, 1] } })).cfg;
  // stage 2 is the last one: d2, then d3; d1 has no time there
  assert.deepEqual(points(Home.season(record(), cfg, [x], new Map())), { d1: 25, d2: 23, d3: 18 });
});

test('points per class in the Database: a table for every class that drove, also one the rulebook of the championship does not list', () => {
  const lib = Library.make({ digests: [digest(night())], records: [] }).championship(record(), [{ ...book, champ: { perClass: true }, entries: { classes: [{ id: 'z', name: 'Other', rules: [] }] } }]); // prettier-ignore
  assert.deepEqual(points(lib.tables.classes.c1), { d1: 25, d2: 20, d3: 16 });
  assert.ok(lib.tables.classes.z);
});

test('the round of a rally follows the championship: moved, taken out, or given to another rally', () => {
  const event = { id: 'night', championship: { id: 'ch', round: 1 } },
    no = (...rounds: Any[]) => Ch.roundNo({ rounds: rounds.map((eventId, i) => ({ n: i + 1, name: '', date: '', ...(eventId ? { eventId } : {}) })) }, event); // prettier-ignore
  assert.deepEqual([no('night'), no('other', 'night'), no(null), no('other'), no()], [1, 2, 1, null, null]);
  assert.equal(Ch.roundNo({ rounds: [] }, { id: 'night', championship: null }), null);
  // in Results: a rally that became round 2 stands in the second column, beside the round before it
  const x = night('provisional'),
    s = session(x),
    cfg = Rules.resolve(Rec.rulebookOf(book)).cfg,
    first = { n: 1, provisional: false, scores: [{ driverId: 'd3', entryId: null, classId: null, place: 1, pts: 25, ps: 0 }] },
    of = (rounds: Any[]) => ({ champ: Rec.champOf(record({ rounds })), rounds: [first], cfg });
  const moved = bookOf(s, of([{ name: 'New' }, { event: 'night', name: 'One' }]));
  assert.deepEqual([moved.roundNo, moved.champ().n, points(moved.champ().tables[0].season)], [2, 2, { d3: 41, d1: 25, d2: 20 }]);
  const gone = bookOf(s, of([{ event: 'another', name: 'New' }]));
  assert.deepEqual([gone.roundNo, gone.champ()], [null, null]);
  const P = require('../renderer/results/resultspages.js');
  assert.match(P.championship(gone, { champ: '' }), /not a round of its championship any more/);
  const f = Frame.create({ hall: s.hall, championship: () => of([{ name: 'New' }, { event: 'night', name: 'One' }]) }).frame(1e6);
  assert.equal(f.champ.round, 2);
});

test('points the Director gave, and an unlocked result, are read back from the record of a rally', () => {
  const x = night(),
    event = { ...x.event, points: [{ id: 'given-points:1', entryId: 'x1', pts: 2, reason: 'help', by: 'Director', wall: WALL }], waived: ['plugin-points:d1::a'], unlocked: true }, // prettier-ignore
    back = Rec.eventOf(Rec.eventRecord(event, own)).event;
  assert.deepEqual([back.points, back.waived, back.unlocked], [event.points, event.waived, true]);
  // (published again: the mark goes from the record as well)
  const { unlocked: _, ...again } = event;
  assert.equal(Rec.eventOf(Rec.eventRecord(again, own, Rec.eventRecord(event, own))).event.unlocked, undefined);
});
