// Hall Control: the running hall (renderer/hall/hallrun.ts) with its storage and sources: saving, failing and trying again, the checkpoint after a crash,
// the virtual hall and the backup keys, and the calls of the app's storage (hallstore.ts).
process.env.TZ = 'UTC';
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const Scene = require('../tools/qa/fixtures/hall-scene.cts'),
  H = require('../renderer/rally/hall.js'),
  Run = require('../renderer/hall/hallrun.js'),
  Src = require('../renderer/hall/hallsources.js'),
  Store = require('../renderer/hall/hallstore.js'),
  Demo = require('../renderer/hall/halldemo.js');
type Any = any; // the engine's records

const T0 = Date.UTC(2026, 11, 22, 19, 0);
// a hall on a clock that is moved by hand
function demo(more: Any = {}) {
  let steady = 0;
  const clock = Run.clock({ wall: T0, us: 0, steady: () => steady }),
    hall = H.create({ event: { ...Demo.event(T0), ...more.event }, nowUs: 0, wall: T0 }),
    store = more.store || Store.memory(),
    sources = more.sources ? more.sources(hall) : [Src.virtual({ event: hall.event(), cfgOf: hall.cfgOf, noise: { beamMiss: 0 } })],
    s = Run.create({ hall, clock, store, sources });
  sourcesOn(s);
  return { s, hall, store, go: (ms: number) => { for (let t = 0; t < ms; t += 20) { steady += 20; s.tick(); } } }; // prettier-ignore
}
// (as start() does, without its timer)
function sourcesOn(s: Any) {
  s.sources.start({ crossing: (c: Any) => s.take(s.hall.crossing(c)), status: (x: Any) => s.take(s.hall.status(x)), nowUs: s.clock.nowUs });
}
const stateOf = (hall: Any, n: number) => hall.desk(n).data.state;

test('the virtual hall drives every kind of stage from the call to the result', async () => {
  const { s, hall, store, go } = demo();
  store.kept.events[hall.event().id] = { event: hall.event() };
  for (const n of [1, 2, 3, 4]) assert.equal(s.commands(n, ['next', 'practice']).error, undefined);
  go(70000); // (two practice runs of the hill take about a minute)
  for (const n of [1, 2, 3]) assert.equal(stateOf(hall, n), 'Ready', `stage ${n} after practice`);
  assert.notEqual(stateOf(hall, 4), 'Practice', 'a flying start goes on by itself');
  for (const n of [1, 2, 3]) s.command(n, 'start');
  go(90000);
  for (const n of [1, 2, 3, 4]) assert.equal(stateOf(hall, n), 'Finished', `stage ${n}`);
  for (const n of [1, 2, 3, 4]) s.command(n, 'accept');
  await s.saved();
  assert.equal(Object.keys(store.kept.runs).length, 4);
  assert.ok(
    Object.values(store.kept.runs).every((r: Any) => r.accepted && r.sim),
    'marked as simulated'
  );
});
test('a stage timed by the keyboard: its key is every beam', () => {
  const { s, hall, go } = demo({ sources: () => [Src.keyboard([1, 2, 3, 4, 5])], event: { stages: Demo.event(T0).stages.map((x: Any) => ({ ...x, lightsBy: 'software' })) } }); // prettier-ignore
  s.commands(2, ['next', 'arm', 'start']);
  go(8000);
  assert.equal(stateOf(hall, 2), 'Running', 'the lights on the screen give the green');
  for (let i = 0; i < 3; i++) {
    s.key(2);
    go(7000);
  }
  assert.equal(stateOf(hall, 2), 'Finished');
  assert.equal(hall.results().find((r: Any) => r.stage === 2).marks.M, true, 'a manual time');
});

const scene = Scene.at2043();
function at2043(store: Any = Store.memory()) {
  const x = structuredClone(scene),
    s = Run.create({ hall: H.restore(x.snapshot, x.snapshot.nowUs), clock: Run.clock({ wall: x.wall, us: x.snapshot.nowUs, rate: 0 }), store }); // prettier-ignore
  store.kept.events['winter-3'] = { event: x.snapshot.event, rulebook: null };
  return { s, store };
}
test('a run is saved when it is accepted, and again when it is corrected, with its audit lines', async () => {
  const { s, store } = at2043();
  s.command(4, 'stop');
  await s.saved();
  assert.equal(store.kept.runs['e12@4'], undefined, 'not before it is accepted');
  s.command(4, 'accept');
  await s.saved();
  assert.equal(store.kept.runs['e12@4'].accepted, true);
  s.take(s.hall.correct('e12@4', { kind: 'editTime', value: { us: 48210000 }, reason: 'stopwatch' }, s.ctx()));
  await s.saved();
  assert.equal(store.kept.runs['e12@4'].corrections.length, 2);
  assert.deepEqual(store.kept.corrected, ['e12@4'], 'only the correction is sent, not the whole run');
  // undone: the line that is undone is sent again, with who undid it
  const edit = s.hall.audit().find((a: Any) => a.action === 'editTime');
  s.take(s.hall.undo(edit.id, s.ctx(), 'typing error'));
  await s.saved();
  assert.ok(store.kept.audit[edit.id].undoneBy);
  assert.deepEqual(store.kept.runs['e12@4'].corrections, s.hall.runs().find((r: Any) => r.runId === 'e12@4').corrections);
  assert.deepEqual(Object.values(store.kept.audit).filter((a: Any) => a.runId === 'e12@4').map((a: Any) => a.action), ['stop', 'accept', 'editTime', 'undo']); // prettier-ignore
});
test('a save that fails is kept, put in a file once, and tried again in order', async () => {
  let full = true;
  const store = Store.memory({ fail: (w: string) => full && w === 'run' }),
    { s } = at2043(store);
  s.commands(4, ['stop', 'accept']);
  await s.saved();
  assert.deepEqual([s.unsaved(), store.rescued.length, s.saveError()], [1, 1, 'The disk is full.']);
  s.take(s.hall.correct('e12@4', { kind: 'penalty', value: { sec: 5, label: 'Late' }, reason: 'late' }, s.ctx()));
  await s.saved();
  assert.equal(store.rescued.length, 1, 'one file');
  full = false;
  await s.retry();
  await s.saved();
  assert.equal(s.unsaved(), 0);
  assert.equal(store.kept.runs['e12@4'].corrections.length, 2, 'the newest one is the last');
  await s.stop();
});
test('a save that is refused for good does not hold up the others', async () => {
  let once = true;
  const store = Store.memory({ fail: (w: string) => (w === 'run' && once ? ((once = false), 'refused') : false) }),
    { s } = at2043(store);
  s.commands(4, ['stop', 'accept']);
  s.take(s.hall.correct('e7@4', { kind: 'editTime', value: { us: 47700000 }, reason: 'x' }, s.ctx()));
  await s.saved();
  assert.equal(store.kept.runs['e7@4'].corrections.length, 2, 'a run this storage does not know is sent whole');
  assert.deepEqual([s.unsaved(), store.rescued.length], [1, 1]);
});

test('after a crash the hall goes on: nothing that was accepted is lost, cars that were driving start again', async () => {
  const { s, store } = at2043();
  s.command(5, 'abort');
  s.commands(5, ['arm']);
  await s.checkpoint();
  const c = await store.loadCheckpoint(),
    later = c.snapshot.nowUs + 10 * 60e6, // ten minutes with the app closed
    r = Run.resume(c, later, scene.wall + 600000);
  assert.deepEqual([1, 2, 3, 4, 5].map(n => stateOf(r.hall, n)), ['CarCalled', 'Idle', 'CarCalled', 'Void', 'CarCalled']); // prettier-ignore
  assert.deepEqual(r.cars.map((x: Any) => [x.stage, x.entryId, x.was]), [[1, 'e14', 'waiting'], [4, 'e12', 'running'], [5, 'e5', 'waiting']]); // prettier-ignore
  assert.equal(r.hall.results().filter((x: Any) => x.status).length, 74);
  assert.deepEqual(r.hall.audit().slice(r.savedAudit).filter((a: Any) => a.action === 'void').map((a: Any) => [a.runId, a.by, a.reason]), [['e12@4', 'System', Run.STOPPED]]); // prettier-ignore
  r.hall.tick(later + 1000);
  assert.equal(stateOf(r.hall, 4), 'Void', 'no max time for the time the app was closed');
  assert.equal(r.hall.desk(3).data.calls, c.snapshot.desks[2].calls, 'and no calls to make up for');
  // the car that was running: call it again, or type its time
  assert.equal(r.hall.command(4, 'typeTime', { us: 48210000, reason: 'stopwatch' }, { nowUs: later + 2000, wall: scene.wall, by: 'Director' }).error, undefined); // prettier-ignore
});
test('a stored event is opened as far as it was run', async () => {
  const { s, store } = at2043();
  s.commands(4, ['stop', 'accept']);
  await s.saved();
  const snapshot = await store.loadEvent('winter-3'),
    hall = H.restore({ ...snapshot, wallAt0: T0 }, 0);
  assert.equal(hall.results().filter((r: Any) => r.status).length, 1, 'the one that is in this storage');
  assert.deepEqual([stateOf(hall, 4), hall.event().slot], ['Idle', 4]);
  // the audit goes on counting where it was
  hall.correct('e12@4', { kind: 'penalty', value: { sec: 1 }, reason: 'x' }, { nowUs: 1, wall: T0, by: 'Director' });
  const ids = hall.audit().map((a: Any) => a.id);
  assert.equal(new Set(ids).size, ids.length);
});
test('the clock follows its rate and never jumps back', () => {
  let steady = 0;
  const c = Run.clock({ wall: 1000, us: 5e6, steady: () => steady });
  steady = 100;
  assert.deepEqual([c.nowUs(), c.wall()], [5100000, 1100]);
  c.rate(0);
  steady = 5000;
  assert.equal(c.nowUs(), 5100000);
  c.advance(250);
  c.rate(10);
  steady = 5010;
  assert.equal(c.nowUs(), 5450000);
});

test('the store of the app: an answer that is not ok is an error, and the records of another kind of run are left out', async () => {
  const calls: Any[] = [],
    ok = (name: string, r: Any = { ok: true }) => [name, async (v: Any) => (calls.push([name, v]), r)],
    row = (more: object) => ({ stageId: 'forest-loop', variant: 'lapLoop/3/standing', classId: '', us: 41520000, driverName: 'Pieter Jansen', carName: 'Impreza', driverId: 'x', wall: T0, current: true, ...more }); // prettier-ignore
  const api = Object.fromEntries([ok('rallyEventSave'), ok('rallyRunSave', { ok: false, error: 'Busy', code: 'RALLY_STORAGE', retry: true }), ok('rallyCheckpointSave'), ok('rallyCheckpointLoad', null), ok('rallyCheckpointClear'), ok('rallyRescue', { saved: true, path: 'x.json' }), ok('rallyCorrectionAdd'), ok('rallyEvents', []), ok('rallyEvent', null), ok('rallyStandingsInput', null), ok('rallyStatus', { available: true, message: '' }), ok('rallyRecords', [row({}), row({ variant: 'lapLoop/5/standing', us: 1 }), row({ classId: 'classic', us: 42610000 }), row({ current: false, us: 43e6 })])]); // prettier-ignore
  assert.equal(Store.canApp(api), true);
  assert.equal((await Store.choose({}, null)).store.kind, 'memory');
  const { store } = await Store.choose(api, null);
  const old = await Store.choose({ ...api, rallyStatus: async () => ({ available: false, message: 'Needs SQLite.' }) }, null);
  assert.deepEqual([old.store.kind, old.why], ['memory', 'Needs SQLite.']);
  assert.equal(store.kind, 'app');
  await store.saveEvent({ saveKey: 'k', event: {}, rulebook: null, audit: [] });
  await assert.rejects(store.saveRun({ saveKey: 'k' }), (e: Any) => e.message === 'Busy' && e.retry === true);
  assert.equal(await store.rescue({ event: {}, rulebook: null, runs: [{ runId: 'a' }], audit: [] }), 'x.json');
  assert.deepEqual(calls.find(c => c[0] === 'rallyRescue')[1].runs, [{ run: { runId: 'a' } }]);
  const rec = await store.records(scene.snapshot.event);
  assert.deepEqual(rec[1].map((r: Any) => [r.classId, r.us]), [[null, 41520000], ['classic', 42610000]]); // prettier-ignore
});
export type {};
