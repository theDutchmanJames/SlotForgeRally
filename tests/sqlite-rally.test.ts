'use strict';
// The rally results in SQLite (sqlite-rally.ts, rally-read.ts, rally-transfer.ts, rally-ipc.ts): saved and read back exactly, corrections and the audit
// trail, save keys, records, a crash on the way, backups and files. The data is the sample evening (tests/fixtures/rally/winter-stages*.json).
const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const Activation = require('../main/storage-activation'),
  { WorkingStore } = require('../main/sqlite-working'),
  Bulk = require('../main/sqlite-bulk'),
  Backup = require('../main/backup'),
  Transfer = require('../main/transfer'),
  Rally = require('../main/sqlite-rally'),
  Files = require('../main/rally-transfer'),
  Read = require('../main/rally-read'),
  Ipc = require('../main/rally-ipc'),
  Client = require('../main/sqlite-client'),
  K = require('../renderer/rally/corrections.js'),
  St = require('../renderer/rally/standings.js'),
  Rules = require('../renderer/rally/rulebook.js'),
  Hall = require('../renderer/rally/hall.js'),
  U = require('../renderer/rally/units.js'),
  W = require('./fixtures/rally/winter-event.ts'),
  Load = require('../tools/qa/fixtures/load-rally.cts');
type Any = any; // stored rows and engine records, as the tests read them
type Ctx = import('node:test').TestContext;
const plain = (v: Any) => JSON.parse(JSON.stringify(v));

// an empty database, made once and copied for each test
let empty: string | null = null;
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'sf-rally-'));
async function emptyWork() {
  if (empty) return empty;
  const profile = temp();
  Activation.requestNew(profile);
  empty = path.join((await Activation.startup(profile)).directory, 'working') as string;
  process.on('exit', () => fs.rmSync(profile, { recursive: true, force: true }));
  return empty;
}
async function open(t: Ctx) {
  const dir = temp(),
    work = path.join(dir, 'work');
  fs.cpSync(await emptyWork(), work, { recursive: true });
  const b: Any = { dir, work, store: new WorkingStore(work), n: 0 };
  b.reopen = () => {
    b.store.close();
    b.store = new WorkingStore(work);
    return b.store;
  };
  b.send = (type: string, body: Any, key = 'k' + ++b.n) =>
    b.store.command({
      id: Rally.commandId(type, key),
      type,
      [type.endsWith('Remove') ? 'remove' : 'save']: { saveKey: key, ...plain(body) }
    });
  b.read = (kind: string, ...args: unknown[]) => plain(b.store.rallyRead(kind, args));
  t.after(() => {
    b.store.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return b;
}
// the sample with every event, saved the way the app does: the event first, then each run
function fill(b: Any, state: 'now' | 'final' = 'now') {
  const f = Load.fixture(state);
  for (const e of f.rally.events) {
    b.send('rallyEventSave', { event: e.event, rulebook: e.rulebook, audit: e.audit });
    for (const { run } of e.runs) b.send('rallyRunSave', { eventId: e.event.id, run });
  }
  return f;
}
const tonight = (f: Any) => f.rally.events.find((e: Any) => e.event.id === 'winter-3');
const count = (b: Any, table: string): number => b.store.statement(`SELECT count(*) n FROM ${table}`).get().n;
const code = (c: string) => (error: Any) => error.code === c || assert.fail(`${error.code}: ${error.message}`);
// everything in the rally tables, but not when it was saved
const dump = (s: Any) =>
  Object.fromEntries(
    Object.keys(Rally.TABLES).map(table => [
      table,
      s.statement(`SELECT * FROM ${table} ORDER BY 1,2,3`).all().map((r: Any) => ({ ...r, createdAt: 0, updatedAt: 0 })) // prettier-ignore
    ])
  );
// one car alone on a point-to-point stage, for the records
function runOf(entryId: string, stage: number, sec: number, wall: number, more: Any = {}): Any {
  const run = K.newRun(entryId, stage),
    go = 10e6;
  run.attempts.push({ n: 1, kind: 'timed', wall, endWall: wall + 60000, end: 'finished', notes: [], greenUs: go, countdownUs: go - 5e6, raw: [{ stage, role: 'start', tUs: go + 200000, source: 'board:A' }, { stage, role: 'split1', tUs: go + sec * 3e5, source: 'board:A' }, { stage, role: 'split2', tUs: go + sec * 6e5, source: 'board:A' }, { stage, role: 'finish', tUs: Math.round(go + sec * 1e6), source: 'board:A' }], ...more }); // prettier-ignore
  run.corrections.push({ id: `${run.runId}#1`, kind: 'accept', value: null, reason: '', by: 'Desk', wall: wall + 61000, attempt: 1 });
  return run;
}
const DAY = Date.UTC(2027, 0, 26, 19);
function night(id: string, more: Any = {}) {
  return { ...W.event('now'), id, name: 'Night ' + id, date: '2027-01-26', overrides: { groups: { mode: 'none' } }, groups: [], rotation: null, runOrders: {}, state: 'running', championship: null, powerStage: null, ...more }; // prettier-ignore
}
const recordsOf = (b: Any, stageId: string, history = false) =>
  Object.fromEntries(
    ['', 'classic', '80s90s', 'modern'].map(c => [c, b.read('records', { stageId, classId: c, history }).map((r: Any) => [r.us / 1e6, r.eventId, r.entryId])]) // prettier-ignore
  );

test('the sample evening is saved and read back exactly, and gives the standings of DATA §5', async (t: Ctx) => {
  const b = await open(t),
    f = fill(b),
    mine = tonight(f);
  b.reopen();
  const e = b.read('event', 'winter-3'),
    all = b.read('standingsInput', 'winter-3', { raw: true });
  assert.deepEqual(e.event, mine.event);
  assert.deepEqual(e.rulebook, mine.rulebook);
  assert.deepEqual(e.audit, mine.audit);
  assert.equal(e.seq, Math.max(...mine.audit.map((a: Any) => Number(a.id.slice(1)))));
  assert.deepEqual(all.runs, mine.runs.map((x: Any) => x.run), 'every run record as the hall had it'); // prettier-ignore
  // without the raw crossings it is enough for the standings
  const light = b.read('standingsInput', 'winter-3'),
    cfg = Rules.resolve(light.rulebook, light.event.overrides).cfg;
  assert.ok(light.runs.some((r: Any) => r.attempts.length) && light.runs.every((r: Any) => r.attempts.every((a: Any) => !a.timing || !a.raw.length))); // prettier-ignore
  const rows = St.standings(light.event, light.runs, cfg).rows;
  assert.deepEqual(rows.map((r: Any) => [r.label, r.no, r.done, U.fmtTotal(r.soFarUs), U.fmtTotal(r.totalUs), St.gapText(r, cfg)]), W.NOW); // prettier-ignore
  assert.deepEqual(
    [e.summary.stages, e.summary.cars, e.summary.runsDone, e.summary.leader.no, e.summary.leader.totalUs],
    [5, 22, 74, 3, 119790000]
  );
  assert.deepEqual(b.read('events').map((x: Any) => [x.eventId, x.state, x.championship.round, x.simulated]), [['winter-3', 'running', 3, false], ['winter-2', 'final', 2, false], ['winter-1', 'final', 1, false]]); // prettier-ignore
  assert.deepEqual(b.read('events', { championshipId: 'none' }), []);
  assert.equal(b.read('event', 'nothing'), null);
});

test('the matrix input has the records of DATA §7; nobody beats one tonight', async (t: Ctx) => {
  const b = await open(t);
  fill(b, 'final');
  const m = b.read('matrixInput', 'winter-3'),
    names = (stage: string) => m.records.filter((r: Any) => r.stageId === stage).map((r: Any) => [r.classId, U.fmtStage(r.us), r.driverName, r.carName, new Date(r.wall).toISOString().slice(0, 10)]); // prettier-ignore
  assert.equal(m.runs.length, 110);
  assert.equal(m.records.length, 20);
  assert.deepEqual(names('forest-loop'), [
    ['', '41.52', 'Pieter Jansen', 'Subaru Impreza Rally', '2026-11-24'],
    ['80s90s', '41.98', 'Lotte Visser', 'Lancia 037', '2026-11-24'],
    ['classic', '42.61', 'Jeroen Bakker', 'Ford Escort Mk2', '2026-10-27'],
    ['modern', '41.52', 'Pieter Jansen', 'Subaru Impreza Rally', '2026-11-24']
  ]);
  assert.deepEqual(names('twin-ridge').map((r: Any) => r.slice(0, 3)), [['', '51.40', 'Jeroen Bakker'], ['80s90s', '51.40', 'Jeroen Bakker'], ['classic', '52.20', 'Jeroen Bakker'], ['modern', '51.62', 'Pieter Jansen']]); // prettier-ignore
  assert.ok(m.records.every((r: Any) => r.current && !r.provisional && r.eventId !== 'winter-3'));
  assert.equal(m.records.find((r: Any) => r.stageId === 'snow-pass').variant, 'lapLoop/4/flying');
});

test('the run detail: raw crossings with their verdicts, attempts, corrections with before and after, the audit lines', async (t: Ctx) => {
  const b = await open(t);
  fill(b, 'final');
  const again = b.read('run', 'winter-3', 'e16@5');
  assert.deepEqual([again.driverName, again.stageName, again.className, again.shownUs, again.source, again.accepted], ['Noor Peters', 'Harbour Sprint', 'Modern', 20580000, 'board', true]); // prettier-ignore
  const timed = again.attempts.filter((a: Any) => a.kind === 'timed');
  assert.deepEqual(timed.map((a: Any) => [a.end, a.rerunOf]), [['void', null], ['finished', timed[0].n]]); // prettier-ignore
  assert.equal(timed[1].crossings.at(-1).verdict, 'finish');
  const voided = again.corrections.find((c: Any) => c.kind === 'void');
  assert.deepEqual([voided.by, voided.reason, voided.wall], ['Director', 'beam miss', W.at('20:14')]);
  assert.ok(again.audit.some((a: Any) => a.action === 'void' && a.correctionId === voided.id));
  const removed = b.read('run', 'winter-3', 'e18@5').corrections.find((c: Any) => c.kind === 'removePenalty');
  assert.deepEqual([removed.before.stageShown, removed.after.stageShown], ['26.66', '21.66']);
  assert.deepEqual(['e14@2', 'e7@4', 'e20@4'].map(id => b.read('run', 'winter-3', id).source), ['typed', 'box', null]); // prettier-ignore
  assert.equal(b.read('run', 'winter-3', 'e99@1'), null);
});

test('a save key: the same save again gives the same answer and saves nothing twice; another save under it is refused', async (t: Ctx) => {
  const b = await open(t);
  b.send('rallyEventSave', { event: night('n1') });
  const run = runOf('e1', 2, 26, DAY),
    first = b.send('rallyRunSave', { eventId: 'n1', run }, 'one'),
    before = dump(b.store);
  assert.deepEqual([first.result.shownUs, first.revision], [26000000, 1]);
  assert.deepEqual(first.records, [{ classId: '', us: 26000000, previousUs: null }, { classId: 'classic', us: 26000000, previousUs: null }]); // prettier-ignore
  b.reopen();
  assert.deepEqual(b.send('rallyRunSave', { eventId: 'n1', run }, 'one'), first);
  assert.deepEqual(dump(b.store), before);
  assert.throws(() => b.send('rallyRunSave', { eventId: 'n1', run: runOf('e1', 2, 25, DAY) }, 'one'), /already used/);
  // another key with the same run (a hall that was restored): stored once
  b.send('rallyRunSave', { eventId: 'n1', run });
  assert.deepEqual([count(b, 'rally_runs'), count(b, 'rally_crossings'), count(b, 'rally_corrections')], [1, 4, 1]);
  assert.deepEqual(dump(b.store), before);
});

test('a run only grows: a save that is behind, or that changes what is stored, is refused', async (t: Ctx) => {
  const b = await open(t);
  b.send('rallyEventSave', { event: night('n1') });
  const run = runOf('e1', 2, 26, DAY);
  b.send('rallyRunSave', { eventId: 'n1', run });
  const before = dump(b.store),
    changed = (f: (r: Any) => void) => {
      const r = plain(run);
      f(r);
      return () => b.send('rallyRunSave', { eventId: 'n1', run: r });
    };
  assert.throws(changed(r => r.attempts[0].raw.pop()), code('RALLY_STALE')); // prettier-ignore
  assert.throws(changed(r => (r.attempts[0].raw[3].tUs -= 1e6)), code('RALLY_STALE')); // prettier-ignore
  assert.throws(changed(r => (r.corrections = [])), code('RALLY_STALE')); // prettier-ignore
  assert.throws(changed(r => (r.corrections[0].by = 'Somebody')), code('RALLY_STALE')); // prettier-ignore
  assert.throws(changed(r => (r.attempts = [])), code('RALLY_STALE')); // prettier-ignore
  assert.throws(() => b.store.db.exec("UPDATE rally_corrections SET reason='x'"), /cannot be changed/);
  assert.deepEqual(dump(b.store), before);
  // a late crossing is added
  changed(r => r.attempts[0].raw.push({ stage: 2, role: 'finish', tUs: 40e6, source: 'board:A', late: true, line: 'X 2 finish' }))();
  const seen = b.read('run', 'n1', 'e1@2').attempts[0].crossings.at(-1);
  assert.deepEqual([seen.verdict, seen.line], ['late', 'X 2 finish']);
});

test('an attempt that was armed and called off is no attempt: its number can be used again', async (t: Ctx) => {
  const b = await open(t);
  b.send('rallyEventSave', { event: night('n1') });
  const run = runOf('e1', 2, 26, DAY),
    armed = { ...K.newRun('e1', 2), attempts: [{ n: 1, kind: 'timed', wall: DAY, armUs: 1, end: 'open', notes: [], raw: [] }] };
  b.send('rallyRunSave', { eventId: 'n1', run: armed });
  assert.equal(b.read('run', 'n1', 'e1@2').status, null);
  b.send('rallyRunSave', { eventId: 'n1', run });
  assert.equal(b.read('run', 'n1', 'e1@2').shownUs, 26000000);
});

test('records per class and overall with their history; they are worked out again when a run is corrected, voided or deleted', async (t: Ctx) => {
  const b = await open(t);
  b.send('rallyEventSave', { event: night('n1') });
  const save = (id: string, sec: number, min: number, more = {}) => b.send('rallyRunSave', { eventId: 'n1', run: runOf(id, 2, sec, DAY + min * 60000, more) }); // prettier-ignore
  save('e1', 27, 0); // classic
  save('e7', 26.5, 5); // 80s & 90s
  assert.deepEqual(save('e3', 26.5, 10).records, [{ classId: 'modern', us: 26500000, previousUs: null }], 'an equal time does not take the record'); // prettier-ignore
  assert.deepEqual(save('e4', 25.9, 15).records, [{ classId: '', us: 25900000, previousUs: 26500000 }, { classId: 'classic', us: 25900000, previousUs: 27000000 }]); // prettier-ignore
  assert.deepEqual(recordsOf(b, 'quarry-climb'), {
    '': [[25.9, 'n1', 'e4']],
    classic: [[25.9, 'n1', 'e4']],
    '80s90s': [[26.5, 'n1', 'e7']],
    modern: [[26.5, 'n1', 'e3']]
  });
  assert.deepEqual(recordsOf(b, 'quarry-climb', true)[''], [[25.9, 'n1', 'e4'], [26.5, 'n1', 'e7'], [27, 'n1', 'e1']]); // prettier-ignore
  assert.equal(b.read('records', {})[0].provisional, true, 'the event is not final');
  const who = { by: 'Director', wall: DAY + 3600000 };
  // a time that is edited, a status, and taking that back again
  b.send('rallyCorrectionAdd', {
    eventId: 'n1',
    runId: 'e4@2',
    input: { kind: 'editTime', value: { us: 28e6 }, reason: 'wrong car' },
    ...who
  });
  assert.deepEqual(recordsOf(b, 'quarry-climb')[''], [[26.5, 'n1', 'e7']]);
  b.send('rallyCorrectionAdd', { eventId: 'n1', runId: 'e4@2', undo: 'e4@2#2', reason: 'it was right', ...who });
  assert.deepEqual(recordsOf(b, 'quarry-climb')[''], [[25.9, 'n1', 'e4']]);
  b.send('rallyCorrectionAdd', { eventId: 'n1', runId: 'e4@2', input: { kind: 'void', reason: 'beam miss' }, ...who });
  assert.deepEqual(recordsOf(b, 'quarry-climb').classic, [[27, 'n1', 'e1']]);
  // a run that goes
  b.send('rallyRunRemove', { eventId: 'n1', runId: 'e7@2' });
  assert.deepEqual([recordsOf(b, 'quarry-climb')[''], recordsOf(b, 'quarry-climb')['80s90s']], [[[26.5, 'n1', 'e3']], []]);
  // an excluded car, a jump start penalty and a time that is not accepted do not count
  b.send('rallyCorrectionAdd', { eventId: 'n1', runId: 'e3@2', input: { kind: 'setStatus', value: 'EXC', reason: 'wrong axle' }, ...who });
  save('e5', 25, 20, { penalties: [{ id: 'p1', label: 'Jump start', us: 5e6, source: 'jump' }] });
  const open_ = runOf('e6', 2, 24, DAY + 30 * 60000);
  open_.corrections = [];
  b.send('rallyRunSave', { eventId: 'n1', run: open_ });
  assert.deepEqual(recordsOf(b, 'quarry-climb')[''], [[27, 'n1', 'e1']]);
  // with the penalty taken away by the Director it counts
  b.send('rallyCorrectionAdd', { eventId: 'n1', runId: 'e5@2', input: { kind: 'removePenalty', value: 'p1', reason: 'the car stood still' }, ...who }); // prettier-ignore
  assert.deepEqual(recordsOf(b, 'quarry-climb')[''], [[25, 'n1', 'e5']]);
  // the whole event goes
  assert.equal(b.send('rallyEventRemove', { eventId: 'n1' }).runs, 5);
  assert.deepEqual(Object.keys(Rally.TABLES).map(x => count(b, x)), Object.keys(Rally.TABLES).map(() => 0)); // prettier-ignore
});

test('a stage with other laps or another start has records of its own', async (t: Ctx) => {
  const b = await open(t),
    save = (id: string, stage: Any, sec: number) => {
      b.send('rallyEventSave', { event: night(id, { stages: [stage] }) });
      b.send('rallyRunSave', { eventId: id, run: runOf('e1', 2, sec, DAY) });
    };
  const quarry = W.STAGES[1];
  save('n1', quarry, 26);
  save('n2', { ...quarry, overrides: { run: { startType: 'flying' } } }, 25);
  assert.deepEqual(b.read('records', { classId: '' }).map((r: Any) => r.variant), ['pointToPoint/1/flying', 'pointToPoint/1/standing']); // prettier-ignore
});

test('personal bests per driver, car and stage; practice is kept apart and never a record', async (t: Ctx) => {
  const b = await open(t);
  b.send('rallyEventSave', { event: night('n1') });
  b.send('rallyEventSave', { context: 'practice', event: night('home-1') });
  b.send('rallyRunSave', { eventId: 'n1', run: runOf('e1', 2, 27, DAY) });
  b.send('rallyRunSave', { eventId: 'n1', run: runOf('e2', 2, 28, DAY + 60000) });
  assert.deepEqual(b.send('rallyRunSave', { eventId: 'home-1', run: runOf('e1', 2, 25, DAY + 120000), setupName: 'Soft rears', conditions: 'dusty' }).records, []); // prettier-ignore
  const best = (o: Any) => b.read('bests', o).map((r: Any) => [r.context, r.carId, r.us / 1e6, r.setupName, r.runs]);
  assert.deepEqual(best({ driverId: 'jeroen-bakker', context: 'event' }), [['event', 'car1', 27, '', 1], ['event', 'car2', 28, '', 1]]); // prettier-ignore
  assert.deepEqual(best({ carId: 'car1' }), [['practice', 'car1', 25, 'Soft rears', 1], ['event', 'car1', 27, '', 1]]); // prettier-ignore
  assert.deepEqual(recordsOf(b, 'quarry-climb')[''], [[27, 'n1', 'e1']]);
  assert.deepEqual([b.read('events').length, b.read('events', { context: 'practice' }).length], [1, 1]);
  // the run history, page by page
  const one = b.read('runs', { limit: 2 }),
    two = b.read('runs', { limit: 2, after: one.next });
  assert.deepEqual([...one.runs, ...two.runs].map((r: Any) => [r.eventId, r.runId, r.conditions]), [['home-1', 'e1@2', 'dusty'], ['n1', 'e2@2', ''], ['n1', 'e1@2', '']]); // prettier-ignore
  assert.equal(two.next, null);
  assert.equal(b.read('runs', { context: 'practice' }).runs.length, 1);
});

test('practice records follow the rulebook of the practice: not kept is left out of the Record Book, a personal best stays', async (t: Ctx) => {
  const b = await open(t),
    book = (practiceRecords: string) => Rules.clean({ id: 'club', name: 'Club', timing: { practiceRecords } }).rulebook;
  b.send('rallyEventSave', { context: 'practice', event: night('kept'), rulebook: book('apart') });
  b.send('rallyEventSave', { context: 'practice', event: night('gone'), rulebook: book('notKept') });
  b.send('rallyEventSave', { context: 'practice', event: night('plain') });
  for (const [id, sec] of [['kept', 27], ['gone', 25], ['plain', 28]] as const) b.send('rallyRunSave', { eventId: id, run: runOf('e1', 2, sec, DAY) }); // prettier-ignore
  const us = (o: Any) => b.read('bests', { context: 'practice', ...o }).map((r: Any) => [r.us / 1e6, r.eventId, r.runs]);
  assert.deepEqual(us({ driverId: 'jeroen-bakker' }), [[25, 'gone', 3]], 'his own personal best');
  assert.deepEqual(us({ top: true, kept: true }), [[27, 'kept', 2]], 'the Record Book');
});

test('a time made by hand: marked in the bests and the records, and left out of both when the rulebook says so', async (t: Ctx) => {
  const b = await open(t),
    book = (manualRecords?: boolean) => Rules.clean({ id: 'club', name: 'Club', timing: { ...(manualRecords === undefined ? {} : { manualRecords }) } }).rulebook, // prettier-ignore
    typed = (sec: number) => K.apply(K.newRun('e1', 2), { kind: 'typeTime', value: { us: sec * 1e6, from: 'stopwatch' }, reason: 'by hand', accepts: true }, { by: 'Director', wall: DAY }, { cfg: require('../renderer/rally/stage.js').cfgFor({ stage: 2 }, {}) }).run; // prettier-ignore
  b.send('rallyEventSave', { event: night('old'), rulebook: book() });
  b.send('rallyEventSave', { event: night('strict'), rulebook: book(false) });
  b.send('rallyRunSave', { eventId: 'old', run: typed(27) });
  assert.deepEqual(b.read('records', { stageId: 'quarry-climb', classId: '' }).map((r: Any) => [r.us / 1e6, r.manual]), [[27, true]], 'a rulebook without the setting'); // prettier-ignore
  assert.deepEqual(
    b.read('bests', { stageId: 'quarry-climb' }).map((r: Any) => [r.us / 1e6, r.manual]),
    [[27, true]]
  );
  b.send('rallyRunSave', { eventId: 'strict', run: typed(25) });
  assert.deepEqual(recordsOf(b, 'quarry-climb')[''], [[27, 'old', 'e1']]);
  assert.deepEqual(
    b.read('bests', { stageId: 'quarry-climb' }).map((r: Any) => [r.us / 1e6, r.runs]),
    [[27, 1]]
  );
  assert.deepEqual(b.read('runs', { stageId: 'quarry-climb' }).runs.map((r: Any) => [r.eventId, r.counts, r.manual]).sort(), [['old', true, true], ['strict', false, true]]); // prettier-ignore
  assert.equal(Object.values(b.read('counts').stages as Record<string, Any>)[0].runs, 2, 'it is still a run with a time');
  // a time of the sensors under the same rulebook is a record
  b.send('rallyRunSave', { eventId: 'strict', run: runOf('e2', 2, 26, DAY + 60000) });
  assert.deepEqual(recordsOf(b, 'quarry-climb')[''], [[26, 'strict', 'e2']]);
});

test('the progress of a driver: best and average per stage and month, rallies and practice apart', async (t: Ctx) => {
  const b = await open(t),
    month = (m: number, d = 5) => new Date(2026, m, d, 20).getTime();
  b.send('rallyEventSave', { event: night('n1') });
  b.send('rallyEventSave', { event: night('n2') });
  b.send('rallyEventSave', { context: 'practice', event: night('home-1') });
  b.send('rallyRunSave', { eventId: 'n1', run: runOf('e1', 2, 28, month(9)) });
  b.send('rallyRunSave', { eventId: 'n2', run: runOf('e1', 2, 27, month(10)) });
  b.send('rallyRunSave', { eventId: 'n2', run: runOf('e2', 2, 20, month(10)) });
  b.send('rallyRunSave', { eventId: 'home-1', run: runOf('e1', 2, 26, month(10, 1)) });
  const rows = b.read('progress', { driverId: 'jeroen-bakker' }),
    say = (r: Any) => [r.context, r.month, r.bestUs / 1e6, r.avgUs / 1e6, r.runs, r.now];
  const mine = b.read('runs', { driverId: 'jeroen-bakker' }).runs.length;
  assert.equal(rows.reduce((n: number, r: Any) => n + r.runs, 0), mine, 'every run of the driver once'); // prettier-ignore
  assert.deepEqual(say(rows.find((r: Any) => r.month === '2026-10')), ['event', '2026-10', 28, 28, 1, true]);
  assert.deepEqual(say(rows.find((r: Any) => r.context === 'practice')), ['practice', '2026-11', 26, 26, 1, true]);
  // two cars in one month: a row for each
  assert.deepEqual(rows.filter((r: Any) => r.context === 'event' && r.month === '2026-11').map(say).sort(), [['event', '2026-11', 20, 20, 1, true], ['event', '2026-11', 27, 27, 1, true]]); // prettier-ignore
  assert.ok(
    rows.every((r: Any) => r.carId && r.carName && r.classId && r.className),
    'each row is of one car in one class'
  );
  assert.deepEqual(b.read('progress', { driverId: 'nobody' }), []);
  assert.throws(() => b.read('progress', {}));
});
test('runs are found by their start number, their stage and their shown time', async (t: Ctx) => {
  const b = await open(t);
  b.send('rallyEventSave', { event: night('n1') });
  b.send('rallyRunSave', { eventId: 'n1', run: runOf('e1', 2, 27.4, DAY) });
  b.send('rallyRunSave', { eventId: 'n1', run: runOf('e2', 2, 28, DAY + 60000) });
  const all = b.read('runs', { context: 'event' }).runs,
    of = (o: Any) => b.read('runs', { context: 'event', ...o }).runs.map((r: Any) => r.runId);
  assert.deepEqual(of({ no: all[1].no }), [all[1].runId]);
  assert.deepEqual([of({ no: all[1].no, stage: 2 }).length, of({ no: all[1].no, stage: 3 }).length], [1, 0]);
  assert.deepEqual(of({ fromUs: 27400000, toUs: 27410000 }), ['e1@2']);
  assert.deepEqual(of({ fromUs: 27000000, toUs: 27400000 }), [], 'up to, not with');
  assert.throws(() => of({ no: '1' }));
  // what a car drove in all, in every rally
  b.send('rallyRunSave', { eventId: 'n1', run: runOf('e1', 5, 40.1, DAY + 90000) });
  const totals = (fromUs: number, toUs: number, more = {}) => b.read('runs', { context: 'event', fromUs, toUs, totals: true, ...more }).totals.map((r: Any) => [r.eventId, r.entryId, r.stages, r.us]); // prettier-ignore
  assert.deepEqual(totals(67500000, 67510000), [['n1', 'e1', 2, 67500000]]);
  assert.deepEqual([totals(67510000, 67520000), totals(67500000, 67510000, { no: 9999 })], [[], []]);
  assert.equal(b.read('runs', { context: 'event', fromUs: 67500000, toUs: 67510000 }).totals, undefined, 'only when asked for');
});

test('a run that was voided or driven twice: the page says which one counts', async (t: Ctx) => {
  const b = await open(t);
  fill(b, 'final');
  const tries = (no: number, stage: number) => b.read('runs', { context: 'event', no, stage, tries: true }).runs.filter((r: Any) => r.eventId === 'winter-3'); // prettier-ignore
  const [twice] = tries(16, 5);
  assert.deepEqual(twice.tries.map((x: Any) => [x.end, x.counts]), [['void', false], ['finished', true]]); // prettier-ignore
  assert.equal(twice.shownUs, 20580000);
  assert.equal(b.read('runs', { no: 16, stage: 5 }).runs[0].tries, undefined, 'only when asked for');
  // voided, and not driven again yet
  b.send('rallyEventSave', { event: night('n1') });
  b.send('rallyRunSave', { eventId: 'n1', run: runOf('e1', 2, 27.4, DAY) });
  b.send('rallyCorrectionAdd', {
    eventId: 'n1',
    runId: 'e1@2',
    input: { kind: 'void', reason: 'beam miss' },
    by: 'Director',
    wall: DAY + 1000
  });
  const [gone] = b.read('runs', { context: 'event', stage: 2, tries: true }).runs.filter((r: Any) => r.eventId === 'n1');
  assert.deepEqual([gone.runId, gone.status, gone.tries.map((x: Any) => [x.end, x.counts])], ['e1@2', null, [['void', false]]]);
});

test('a stage of another length starts its records again; the old ones stay in the history with their length', async (t: Ctx) => {
  const b = await open(t),
    quarry = W.STAGES[1],
    at = (id: string, lengthM: number) => b.send('rallyEventSave', { event: night(id, { stages: [{ ...quarry, lengthM }] }) }),
    save = (event: string, id: string, sec: number, day: number) => b.send('rallyRunSave', { eventId: event, run: runOf(id, 2, sec, DAY + day * 864e5) }).records, // prettier-ignore
    now = (history = false) => b.read('records', { stageId: 'quarry-climb', classId: '', history }).map((r: Any) => [r.us / 1e6, r.lapM, r.previousUs === null ? null : r.previousUs / 1e6, r.current]); // prettier-ignore
  at('n1', 9.8);
  save('n1', 'e1', 27, 0);
  save('n1', 'e4', 26, 1);
  b.store.transaction(() => b.store.insert('tracks', { id: 'quarry-climb', name: 'Quarry Climb', type: 'pointToPoint', length: 9.8 }));
  assert.deepEqual(now(), [[26, 9.8, 27, true]]);
  // the stage is made longer in the Database: it has no record until somebody drives it
  b.store.transaction(() => b.store.scalar('tracks', 'quarry-climb', ['length'], 12));
  assert.deepEqual(now(), []);
  assert.deepEqual(now(true), [[26, 9.8, 27, false], [27, 9.8, null, false]]); // prettier-ignore
  at('n2', 12);
  assert.deepEqual(save('n2', 'e1', 31, 2).map((r: Any) => [r.classId, r.previousUs]), [['', null], ['classic', null]]); // prettier-ignore
  assert.deepEqual(now(), [[31, 12, null, true]]);
  assert.deepEqual(b.read('bests', { stageId: 'quarry-climb', driverId: night('x').entries.find((x: Any) => x.entryId === 'e1').driverId }).map((r: Any) => [r.us / 1e6, r.now]).sort(), [[27, false], [31, true]]); // prettier-ignore
  // back on the old length the old record stands again, and is the one to beat
  b.store.transaction(() => b.store.scalar('tracks', 'quarry-climb', ['length'], 9.8));
  assert.deepEqual(now(), [[26, 9.8, 27, true]]);
  // no length in the Database: the one of the last rally
  b.store.transaction(() => b.store.scalar('tracks', 'quarry-climb', ['length'], ''));
  assert.deepEqual(now(), [[31, 12, null, true]]);
  // a record whose length nobody wrote down stays, on every length, until it is beaten
  at('n3', 0);
  save('n3', 'e1', 25, 3);
  b.store.transaction(() => b.store.scalar('tracks', 'quarry-climb', ['length'], 12));
  assert.deepEqual(now(), [[25, null, 31, true]]);
  at('n4', 12);
  assert.deepEqual(save('n4', 'e1', 25.5, 4), [], 'slower than it');
  assert.deepEqual(save('n4', 'e4', 24.5, 5).map((r: Any) => r.previousUs), [25000000, 25000000]); // prettier-ignore
  assert.deepEqual(now(), [[24.5, 12, 25, true]]);
});

test('a typed time on a crossover stage counts for both lanes, also when the rally does not say how its lanes are used', async (t: Ctx) => {
  const b = await open(t),
    { crossoverMode: _mode, ...cross } = W.STAGES.find((s: Any) => s.type === 'crossover');
  b.send('rallyEventSave', { context: 'event', event: night('n1', { stages: [{ ...cross, stage: 1 }] }) });
  b.store.transaction(() => b.store.insert('tracks', { id: cross.id, name: cross.name, type: 'crossover', length: cross.lengthM }));
  const typed = K.apply(K.newRun('e1', 1), { kind: 'typeTime', value: { us: 52e6, from: 'stopwatch' }, reason: 'by hand', accepts: true }, { by: 'Director', wall: DAY }, { cfg: require('../renderer/rally/stage.js').cfgFor(cross) }).run; // prettier-ignore
  b.send('rallyRunSave', { eventId: 'n1', run: typed });
  assert.deepEqual(b.read('records', { stageId: cross.id, classId: '' }).map((r: Any) => [r.us / 1e6, r.lapM, r.current]), [[52, cross.lengthM * 2, true]]); // prettier-ignore
});

test('what practice needs of the storage: the points of a run, a lap that got longer, the setup and the note of a run', async (t: Ctx) => {
  const b = await open(t),
    quarry = W.STAGES[1],
    home = (id: string, stage: Any, sec: number, more: Any = {}) => {
      b.send('rallyEventSave', { context: 'practice', event: night(id, { stages: [stage] }) });
      b.send('rallyRunSave', { eventId: id, run: runOf('e1', 2, sec, DAY + sec * 1000), ...more });
    };
  home('h1', quarry, 26, { setupName: 'Soft rears', conditions: 'dusty' });
  home('h2', { ...quarry, lengthM: quarry.lengthM + 1 }, 27);
  // the stage was rebuilt: it starts new personal bests
  const bests = b.read('bests', { context: 'practice' });
  assert.deepEqual(bests.map((r: Any) => [r.us / 1e6, r.lapM, r.runs]), [[26, quarry.lengthM, 1], [27, quarry.lengthM + 1, 1]]); // prettier-ignore
  // the points of every run, only when they are asked for
  const [late, early] = b.read('runs', { points: true }).runs;
  assert.deepEqual([late.lapM, early.lapM, early.counts], [quarry.lengthM + 1, quarry.lengthM, true]);
  assert.deepEqual(early.points.map((p: Any) => p.key), ['L1S1', 'L1S2', 'F']); // prettier-ignore
  assert.equal(b.read('runs', {}).runs[0].points, undefined);
  assert.throws(() => b.read('runs', { points: 'yes' }), /Invalid rally request/);
  // the note is cleared with an empty text, and what is not sent stays
  const { run } = b.read('run', 'h1', 'e1@2');
  b.send('rallyRunSave', { eventId: 'h1', run, conditions: '' });
  assert.deepEqual([b.read('run', 'h1', 'e1@2').conditions, b.read('run', 'h1', 'e1@2').setupName], ['', 'Soft rears']);
  // a setup of a car with another name: its runs follow, and nothing else does
  assert.deepEqual(b.send('rallySetupRename', { carId: 'car2', from: 'Soft rears', to: 'Snow' }).runs, 0);
  assert.deepEqual(b.send('rallySetupRename', { carId: 'car1', from: 'Soft rears', to: 'Snow' }).runs, 1);
  assert.equal(b.read('run', 'h1', 'e1@2').setupName, 'Snow');
  assert.throws(() => b.send('rallySetupRename', { carId: 'car1', from: 'Snow', to: ' ' }), code('RALLY_INVALID'));
  // a run of an event is driven with the setup that is on the car
  b.store.insert('slotcars', { id: 'car1', model: 'Mini', setups: [{ id: 'a', name: 'Tarmac' }, { id: 'b', name: 'Ice', current: true }] }); // prettier-ignore
  b.send('rallyEventSave', { event: night('n1') });
  b.send('rallyRunSave', { eventId: 'n1', run: runOf('e1', 2, 28, DAY) });
  assert.equal(b.read('run', 'n1', 'e1@2').setupName, 'Ice');
});

test('the figures of Home: totals, wins, cars, weeks and the best times since Monday', async (t: Ctx) => {
  const b = await open(t),
    f = fill(b, 'final'),
    h = b.read('home', { now: f.wall }),
    real = f.rally.events.flatMap((e: Any) => e.runs.map((r: Any) => ({ ...r.run, event: e.event }))),
    of = (name: string) => h.drivers.find((d: Any) => d.driverName === name);
  assert.deepEqual([h.rallies, h.since, h.runs, h.stages], [3, '2026-10-27', real.length, 5]);
  assert.equal(h.weeks.length, 12);
  assert.equal(h.weeks.reduce((a: number, n: number) => a + n, 0), real.length, 'every run is in the last 12 weeks'); // prettier-ignore
  assert.equal(h.cars.reduce((a: number, c: Any) => a + c.runs, 0), real.length); // prettier-ignore
  assert.ok(h.cars.every((c: Any, i: number) => !i || h.cars[i - 1].runs >= c.runs) && h.cars[0].distanceM > 0);
  // rally wins are the leaders of the final rallies, class wins the first of each class
  const won = b.read('events').filter((e: Any) => e.state === 'final' && e.summary.leader).map((e: Any) => e.summary.leader.driverName); // prettier-ignore
  assert.deepEqual(
    h.drivers.reduce((a: number, d: Any) => a + d.rallyWins, 0),
    won.length
  );
  assert.ok(won.every((n: string) => of(n).rallyWins > 0 && of(n).classWins > 0 && of(n).year.rallyWins === of(n).rallyWins));
  assert.ok(h.drivers.reduce((a: number, d: Any) => a + d.stageWins, 0) >= 5);
  // since Monday: each driver and car once per stage, the fastest first
  const s1 = h.week.filter((r: Any) => r.stageId === 'forest-loop');
  assert.ok(s1.length > 10 && s1.every((r: Any, i: number) => !i || s1[i - 1].us <= r.us));
  assert.deepEqual([s1[0].driverName, s1[0].us], ['Pieter Jansen', 41860000]);
  assert.deepEqual(b.read('home', { now: Date.UTC(2020, 0, 5) }).week, []);
  assert.throws(() => b.read('home', { now: 'x' }), code('RALLY_INVALID'));
  // what a list of backups counts: every stage run, and the ones driven after a moment
  const held = b.read('held', { since: 0 });
  assert.ok(held.runs > 0);
  assert.deepEqual([held.since, typeof held.last.name], [held.runs, 'string']);
  assert.deepEqual(b.read('held', { since: held.last.wall }), { runs: held.runs, since: 0, last: null });
  assert.deepEqual(b.read('held', {}), { runs: held.runs, since: 0, last: null });
  assert.throws(() => b.read('held', { since: 'x' }), code('RALLY_INVALID'));
});

test('a no-show before the start is no run: the rally has not begun', async (t: Ctx) => {
  const b = await open(t),
    ev = night('wait', { state: 'checkin' });
  ev.entries.find((e: Any) => e.entryId === 'e4').checkIn = 'dns';
  b.send('rallyEventSave', { event: ev, rulebook: null, audit: [] });
  const row = () => b.read('events', { context: 'event' }).find((e: Any) => e.eventId === 'wait').summary;
  assert.deepEqual([row().runsDone, row().leader], [0, null]);
  b.send('rallyRunSave', { eventId: 'wait', run: runOf('e3', 2, 21, DAY) });
  assert.equal(row().runsDone, 1);
  const cfg = Rules.resolve(null, ev.overrides).cfg,
    h = Hall.create({ event: ev, cfg });
  assert.equal(h.view(0).runsDone, 0);
});

test('a simulated rally is stored, but is in no record, personal best or run history', async (t: Ctx) => {
  const b = await open(t);
  b.send('rallyEventSave', { event: night('demo', { simulated: true }) });
  b.send('rallyRunSave', { eventId: 'demo', run: { ...runOf('e1', 2, 20, DAY), sim: true } });
  // (and one simulated run in a real event)
  b.send('rallyEventSave', { event: night('n1') });
  b.send('rallyRunSave', { eventId: 'n1', run: { ...runOf('e2', 2, 21, DAY), sim: true } });
  assert.equal(b.read('run', 'demo', 'e1@2').shownUs, 20000000);
  assert.deepEqual([b.read('records', {}), b.read('bests', {}), b.read('runs', {}).runs], [[], [], []]);
  assert.deepEqual((({ rallies, runs, week, cars }) => [rallies, runs, week, cars])(b.read('home', {})), [0, 0, [], []]);
  assert.equal(b.read('events').find((e: Any) => e.eventId === 'demo').simulated, true);
});

test('a rally that was planned as a normal one counts for nothing once an imaginary car drove in it, and counts again when that run is real', async (t: Ctx) => {
  const b = await open(t),
    seen = () => ({ records: b.read('records', {}).length, bests: b.read('bests', {}).length, runs: b.read('runs', {}).runs.length, rallies: b.read('home', {}).rallies, virtual: b.read('events').find((e: Any) => e.eventId === 'n1').simulated }); // prettier-ignore
  b.send('rallyEventSave', { event: night('n1') });
  b.send('rallyRunSave', { eventId: 'n1', run: runOf('e2', 2, 21, DAY) });
  b.send('rallyRunSave', { eventId: 'n1', run: runOf('e2', 5, 22, DAY) });
  assert.deepEqual(seen(), { records: 4, bests: 2, runs: 2, rallies: 1, virtual: false });
  const sim = { ...runOf('e1', 2, 20, DAY) };
  sim.attempts[0].sim = true;
  b.send('rallyRunSave', { eventId: 'n1', run: sim });
  const none = { records: 0, bests: 0, runs: 0, rallies: 0, virtual: true };
  assert.deepEqual(seen(), none);
  // (the event is written again: still so, also after the app was closed)
  b.send('rallyEventSave', { event: night('n1', { state: 'provisional' }) });
  b.reopen();
  assert.deepEqual(seen(), none);
  assert.equal(b.read('event', 'n1').event.simulated, undefined, 'the event itself stays as it was planned');
  b.send('rallyRunRemove', { eventId: 'n1', runId: 'e1@2' });
  assert.deepEqual(seen(), { records: 4, bests: 2, runs: 2, rallies: 1, virtual: false });
});

test('a stage win on Home: the fastest of all runs wins; a rally with a car of the virtual hall in it gives none', async (t: Ctx) => {
  const b = await open(t);
  b.send('rallyEventSave', { event: night('n1') });
  b.send('rallyRunSave', { eventId: 'n1', run: { ...runOf('e1', 2, 20, DAY), sim: true } });
  b.send('rallyRunSave', { eventId: 'n1', run: runOf('e2', 2, 21, DAY) });
  b.send('rallyRunSave', { eventId: 'n1', run: runOf('e2', 5, 22, DAY) });
  b.send('rallyEventSave', { event: night('n1', { state: 'final' }) });
  const wins = () => b.read('home', {}).drivers.filter((d: Any) => d.stageWins).map((d: Any) => [d.driverId, d.stageWins]); // prettier-ignore
  assert.deepEqual(wins(), []);
  // (the same evening with real cars)
  b.send('rallyEventSave', { event: night('n2') });
  b.send('rallyRunSave', { eventId: 'n2', run: runOf('e1', 2, 20, DAY) });
  b.send('rallyRunSave', { eventId: 'n2', run: runOf('e3', 2, 21, DAY) });
  b.send('rallyRunSave', { eventId: 'n2', run: runOf('e3', 5, 22, DAY) });
  b.send('rallyEventSave', { event: night('n2', { state: 'final' }) });
  const who = (id: string) => night('n2').entries.find((e: Any) => e.entryId === id).driverId;
  assert.deepEqual(wins().sort(), [[who('e1'), 1], [who('e3'), 1]].sort()); // prettier-ignore
});

test('corrections of a hall and of the storage: append only, audited, in order, and refused on a final event', async (t: Ctx) => {
  const b = await open(t),
    f = fill(b),
    cp = f.rally.checkpoints[0].snapshot,
    hall = Hall.restore(cp, cp.nowUs),
    ctx = { nowUs: cp.nowUs + 1000, wall: f.wall, by: 'Director' };
  // a penalty and its undo, made in the hall and sent on
  const send = (runId: string) => {
    const d = plain(hall.detail(runId));
    return b.send('rallyCorrectionAdd', { eventId: 'winter-3', runId, correction: d.run.corrections.at(-1), audit: hall.audit() });
  };
  assert.equal(
    hall.correct('e7@2', { kind: 'penalty', value: { sec: 5, label: 'Late' }, reason: 'late to the line' }, ctx).error,
    undefined
  );
  assert.equal(send('e7@2').result.shownUs, 31310000);
  assert.deepEqual(send('e7@2').result.shownUs, 31310000, 'sent twice: stored once');
  assert.equal(hall.undoLast(ctx, 'wrong car').error, undefined);
  assert.equal(send('e7@2').result.shownUs, 26310000);
  const d = b.read('run', 'winter-3', 'e7@2');
  assert.deepEqual(d.run, plain(hall.detail('e7@2').run));
  assert.deepEqual(d.corrections.slice(-2).map((c: Any) => [c.kind, c.reason, c.undoneBy !== null, c.after.stageShown]), [['penalty', 'late to the line', true, '31.31'], ['undo', 'wrong car', false, '26.31']]); // prettier-ignore
  assert.deepEqual(b.read('event', 'winter-3').audit, plain(hall.audit()));
  // out of order
  const last = d.run.corrections.at(-1);
  assert.throws(() => b.send('rallyCorrectionAdd', { eventId: 'winter-3', runId: 'e7@2', correction: { ...last, id: 'e7@2#9', undoes: undefined, kind: 'accept' } }), code('RALLY_STALE')); // prettier-ignore
  // made here: the engine's rules hold, the audit line gets the next number
  const who = { by: 'Director', wall: f.wall },
    seq = b.read('event', 'winter-3').seq;
  assert.throws(() => b.send('rallyCorrectionAdd', { eventId: 'winter-3', runId: 'e7@2', input: { kind: 'penalty', value: { sec: 5 } }, ...who }), /reason/); // prettier-ignore
  assert.equal(b.send('rallyCorrectionAdd', { eventId: 'winter-3', runId: 'e19@2', input: { kind: 'setStatus', value: 'DNS', reason: 'went home' }, ...who }).result.status, 'DNS'); // prettier-ignore
  assert.deepEqual([b.read('event', 'winter-3').seq, b.read('event', 'winter-3').audit.at(-1).action], [seq + 1, 'setStatus']);
  // final: no correction any more, but a run that failed to save before still gets in
  const e = b.read('event', 'winter-3');
  b.send('rallyEventSave', { event: { ...e.event, state: 'final' }, rulebook: e.rulebook });
  assert.throws(() => b.send('rallyCorrectionAdd', { eventId: 'winter-3', runId: 'e7@2', input: { kind: 'penalty', value: { sec: 5 }, reason: 'x' }, ...who }), code('RALLY_LOCKED')); // prettier-ignore
  assert.throws(() => b.send('rallyRunRemove', { eventId: 'winter-3', runId: 'e7@2' }), code('RALLY_LOCKED'));
  b.send('rallyRunSave', { eventId: 'winter-3', run: tonight(f).runs.find((x: Any) => x.run.runId === 'e1@2').run });
});

test('an event saved again: revisions, runs recalculated with other rules, audit numbers that start again', async (t: Ctx) => {
  const b = await open(t),
    f = fill(b),
    e = b.read('event', 'winter-3');
  assert.throws(() => b.send('rallyEventSave', { event: e.event, rulebook: e.rulebook, expectedRevision: e.revision - 1 }), code('RALLY_CONFLICT')); // prettier-ignore
  assert.equal(b.send('rallyEventSave', { event: e.event, rulebook: e.rulebook, expectedRevision: e.revision }).revision, e.revision + 1);
  // another max time: the results follow, without new runs
  b.send('rallyEventSave', { event: { ...e.event, overrides: { ...e.event.overrides, run: { maxTimeSec: 90 } } }, rulebook: e.rulebook });
  assert.equal(b.read('run', 'winter-3', 'e9@3').shownUs, 90000000);
  // the runs of a recalculation in the same save
  const cp = f.rally.checkpoints[0].snapshot,
    runs = plain(Hall.restore({ ...cp, desks: [] }, cp.nowUs).runs());
  b.send('rallyEventSave', { event: e.event, rulebook: e.rulebook, runs: runs.map((run: Any) => ({ run })) });
  assert.equal(b.read('run', 'winter-3', 'e9@3').shownUs, 120000000);
  // a hall opened without its audit trail counts from a1 again: nothing is lost, nothing is there twice
  const n = b.read('event', 'winter-3').audit.length,
    line = { id: 'a1', wall: f.wall, by: 'Director', action: 'hallStop', before: null, after: null, reason: '' };
  for (let i = 0; i < 2; i++) b.send('rallyEventSave', { event: e.event, rulebook: e.rulebook, audit: [line] });
  const audit = b.read('event', 'winter-3').audit;
  assert.deepEqual([audit.length, audit.at(-1).action, new Set(audit.map((a: Any) => a.id)).size], [n + 1, 'hallStop', n + 1]);
  // a car that has run cannot be taken out of the event
  assert.throws(() => b.send('rallyEventSave', { event: { ...e.event, entries: e.event.entries.slice(1) }, rulebook: e.rulebook }), /no longer in the event/); // prettier-ignore
});

test('the state of the hall: kept, replaced, saved together with a run, and a hall goes on from it', async (t: Ctx) => {
  const b = await open(t),
    f = fill(b),
    { snapshot } = f.rally.checkpoints[0];
  assert.equal(b.read('checkpoint'), null);
  b.store.rallyCheckpoint(null, plain(snapshot));
  const receipts = count(b, 'command_receipts');
  b.store.rallyCheckpoint(null, plain(snapshot));
  assert.equal(count(b, 'command_receipts'), receipts, 'no receipt for each');
  b.reopen();
  const c = b.read('checkpoint');
  assert.deepEqual([c.eventId, c.context, c.name], ['winter-3', 'event', 'Winter Stages – Club Night 3']);
  assert.deepEqual(c.snapshot, snapshot);
  const hall = Hall.restore(c.snapshot, c.snapshot.nowUs);
  assert.deepEqual(hall.view(c.snapshot.nowUs).desks.map((d: Any) => d.state), W.desks().map((d: Any) => d.state)); // prettier-ignore
  // with a run, in one transaction
  hall.crossing({ stage: 4, role: 'lap', tUs: c.snapshot.nowUs + 1930000, source: 'ds' });
  hall.crossing({ stage: 4, role: 'lap', tUs: c.snapshot.nowUs + 14040000, source: 'ds' });
  const now = { nowUs: c.snapshot.nowUs + 17e6, wall: f.wall + 17000, by: 'Desk' };
  assert.equal(hall.command(4, 'accept', {}, now).error, undefined);
  const saved = b.send('rallyRunSave', {
    eventId: 'winter-3',
    run: hall.detail('e12@4').run,
    audit: hall.audit(),
    checkpoint: hall.snapshot()
  });
  assert.equal(saved.result.shownUs, 48210000, 'car 12 of DATA §4');
  assert.deepEqual(b.read('checkpoint', 'winter-3').snapshot, plain(hall.snapshot()));
  assert.equal(b.read('checkpoint', 'winter-2'), null);
  b.store.rallyCheckpoint('winter-3', null);
  assert.equal(b.read('checkpoint'), null);
  assert.throws(() => b.store.rallyCheckpoint(null, { v: 1 }), code('RALLY_INVALID'));
});

test('a crash between two statements leaves the database as it was, and the same save then goes through', async (t: Ctx) => {
  const b = await open(t),
    f = fill(b),
    run = plain(tonight(f).runs.find((x: Any) => x.run.runId === 'e16@5').run),
    before = dump(b.store);
  b.send('rallyRunRemove', { eventId: 'winter-3', runId: 'e16@5' });
  const without = dump(b.store),
    save = { eventId: 'winter-3', run, audit: tonight(f).audit };
  const steps = ['rally-run-written', 'rally-crossings-written', 'rally-corrections-written', 'rally-results-written', 'rally-records-written', 'domain-written', 'before-commit']; // prettier-ignore
  for (const step of steps) {
    let reached = false;
    b.store.checkpoint = (stage: string) => {
      if (stage !== step) return;
      reached = true;
      throw Error('power cut');
    };
    assert.throws(() => b.send('rallyRunSave', save, 'again'), /power cut/, step);
    assert.ok(reached, step);
    b.reopen();
    assert.deepEqual(dump(b.store), without, step);
    assert.equal(b.store.receipt(Rally.commandId('rallyRunSave', 'again')), null);
  }
  b.send('rallyRunSave', save, 'again');
  const sort = (d: Any) => ({ ...d, rally_corrections: d.rally_corrections.map((c: Any) => ({ ...c, before: 0, after: 0 })) }); // (here with the audit trail)
  assert.deepEqual(sort(dump(b.store)), sort(before));
});

test('a worker that is killed in the middle of a save: nothing half is left, and the retry saves it', async (t: Ctx) => {
  const b = await open(t);
  b.send('rallyEventSave', { event: night('n1') });
  b.store.close();
  const save = { saveKey: 'k', eventId: 'n1', run: runOf('e1', 2, 26, DAY) },
    { Worker } = require('node:worker_threads');
  const worker = new Worker(`const { parentPort, workerData: d } = require('node:worker_threads'), { WorkingStore } = require(d.working);
    const s = new WorkingStore(d.work, { checkpoint: x => { if (x === 'rally-records-written') { parentPort.postMessage(x); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0); } } });
    s.command(d.command);`, { eval: true, workerData: { work: b.work, working: require.resolve('../main/sqlite-working'), command: { id: Rally.commandId('rallyRunSave', 'k'), type: 'rallyRunSave', save } } }); // prettier-ignore
  await new Promise((resolve, reject) => {
    worker.once('message', resolve);
    worker.once('error', reject);
  });
  await worker.terminate();
  b.store = new WorkingStore(b.work);
  assert.equal(count(b, 'rally_runs'), 0);
  assert.equal(b.send('rallyRunSave', save, 'k').result.shownUs, 26000000);
});

test('a native backup and its restore hold every rally table', async (t: Ctx) => {
  const b = await open(t);
  fill(b);
  b.store.rallyCheckpoint(null, plain(Load.fixture('now').rally.checkpoints[0].snapshot));
  const before = dump(b.store),
    target = path.join(b.dir, 'backup'),
    dest = path.join(b.dir, 'restored');
  Bulk.snapshot(b.store, target);
  b.send('rallyEventRemove', { eventId: 'winter-3' });
  Bulk.restore(target, dest);
  const s = new WorkingStore(dest);
  try {
    assert.deepEqual(dump(s), before);
    assert.throws(() => s.db.exec("UPDATE rally_corrections SET reason='x'"), /cannot be changed/);
  } finally {
    s.close();
  }
  // damaged rally data is found, also when the checksum fits
  const file = path.join(target, 'snapshot.sqlite'),
    raw = new (require('node:sqlite').DatabaseSync)(file);
  raw.exec("UPDATE rally_runs SET json='{' WHERE rowid=1");
  raw.close();
  const m = path.join(target, 'manifest.json'),
    manifest = JSON.parse(fs.readFileSync(m, 'utf8'));
  fs.writeFileSync(m, JSON.stringify({ ...manifest, sha256: Bulk.digest(file) }));
  assert.throws(() => Bulk.restore(target, path.join(b.dir, 'bad')), /rally data is damaged/);
});

test('a JSON backup and its restore: the same results, corrections, audit trail and running hall', async (t: Ctx) => {
  const b = await open(t);
  const bare = path.join(b.dir, 'bare.json');
  Bulk.exportLegacy(b.store, bare);
  assert.equal(JSON.parse(fs.readFileSync(bare, 'utf8')).rally, undefined, 'nothing extra without rally results');
  fill(b);
  b.send('rallyEventSave', { context: 'practice', event: night('home-1') });
  b.send('rallyRunSave', { eventId: 'home-1', run: runOf('e1', 2, 25, DAY), setupName: 'Soft rears', conditions: 'dusty' });
  const now = b.read('event', 'winter-3');
  b.send('rallyEventSave', { event: now.event, rulebook: now.rulebook, service: [{ entryId: 'e7', loop: 1, card: { tyres: 'soft' }, minutes: 9, lateMin: 0, penaltySec: 0 }] }); // prettier-ignore
  b.store.rallyCheckpoint(null, plain(Load.fixture('now').rally.checkpoints[0].snapshot));
  const file = path.join(b.dir, 'backup.json');
  Bulk.exportLegacy(b.store, file);
  const bundle = JSON.parse(fs.readFileSync(file, 'utf8')),
    c = Backup.check(bundle);
  assert.deepEqual([c.ok, c.rally.events, c.rally.runs], [true, 4, count(b, 'rally_runs')]);
  const { destination } = Bulk.restoreLegacy(file, path.join(b.dir, 'legacy')),
    s = new WorkingStore(destination);
  try {
    assert.deepEqual(dump(s), dump(b.store));
  } finally {
    s.close();
  }
  // damaged: refused before anything is made
  bundle.rally.events[2].runs[0].run.runId = 'other';
  fs.writeFileSync(file, JSON.stringify(bundle));
  assert.throws(() => Bulk.restoreLegacy(file, path.join(b.dir, 'damaged')), /damaged/);
  assert.ok(!fs.existsSync(path.join(b.dir, 'damaged')));
  // the old JSON database says it cannot hold them
  const { JsonBulkStorage } = require('../main/bulk-storage'),
    Database = require('../main/db'),
    json = new JsonBulkStorage(new Database(path.join(b.dir, 'slotforge-rally.json')));
  bundle.rally.events[2].runs[0].run.runId = Load.fixture('now').rally.events[2].runs[0].run.runId;
  await assert.rejects(json.restore(bundle), /need the SQLite database/);
  await assert.rejects(json.importItems(Load.bundle('now')), /need the SQLite database/);
});

test("the rallies of one day keep their order, and tonight's stays tonight's, after a backup is restored", async (t: Ctx) => {
  const b = await open(t),
    { tonight: pick } = require('../renderer/rallyrecords.js');
  // (the afternoon's rally is made last and driven first; both are final, as at the end of the rally night)
  for (const [id, hours] of [
    ['evening', 0],
    ['afternoon', -4]
  ] as const) {
    // prettier-ignore
    b.send('rallyEventSave', { event: night(id) });
    b.send('rallyRunSave', { eventId: id, run: runOf('e1', 2, 25, DAY + hours * 36e5) });
    b.send('rallyEventSave', { event: night(id, { state: 'final' }) });
  }
  const ids = (s: Any) => s.rallyRead('events', [{ context: 'event' }]).map((r: Any) => r.eventId),
    of = (s: Any) => pick(s.rallyRead('events', [{ context: 'event' }]), '2027-01-26').eventId;
  assert.deepEqual(ids(b.store), ['evening', 'afternoon'], 'the one with the last run first');
  assert.equal(of(b.store), 'evening');
  const starts = b.read('events', { context: 'event' }).map((r: Any) => r.startAt);
  assert.deepEqual(starts, [night('evening').startWall, night('afternoon').startWall]);
  const file = path.join(b.dir, 'backup.json');
  Bulk.exportLegacy(b.store, file);
  // (the backup in both orders: whichever is written last)
  for (const turned of [false, true]) {
    const bundle = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (turned) bundle.rally.events.reverse();
    fs.writeFileSync(file, JSON.stringify(bundle));
    const s = new WorkingStore(Bulk.restoreLegacy(file, path.join(b.dir, 'restored' + turned)).destination);
    try {
      assert.deepEqual(ids(s), ['evening', 'afternoon']);
      assert.equal(of(s), 'evening');
    } finally {
      s.close();
    }
  }
});

test('export and import: an event goes to another database with what it uses, its links follow, and it is not added twice', async (t: Ctx) => {
  const a = await open(t),
    b = await open(t);
  a.store.command({ id: 'import', type: 'importItems', bundle: Load.bundle('now') });
  const file = Bulk.collect(a.store, { events: ['winter-3'] }, true, { date: 'fixed' });
  assert.deepEqual(Object.fromEntries(Object.entries(file.items).map(([k, v]) => [k, (v as Any[]).length])), { raceclasses: 3, tracks: 5, slotcars: 21, drivers: 16, events: 1 }); // prettier-ignore
  const uses = Bulk.dependencies(a.store, { events: ['winter-3'], drivers: ['eva-de-boer'] });
  assert.deepEqual([uses.drivers.length, uses.tracks.length], [15, 5]);
  assert.equal(Bulk.collect(a.store, { events: ['winter-3'] }, false).items.drivers, undefined);
  assert.equal(Bulk.collect(a.store, { drivers: ['eva-de-boer'] }).rally, undefined);
  const c = Transfer.check(file);
  assert.deepEqual([c.ok, c.rally.events, c.rally.names], [true, 1, ['Winter Stages – Club Night 3']]);
  // the plan of the import screen keeps it
  const plan = Transfer.plan(file, Transfer.matches(file, {}), {});
  assert.equal(b.store.command({ id: 'import', type: 'importItems', bundle: plan.bundle }).rally, file.rally.events[0].runs.length);
  const e = b.read('event', 'winter-3').event,
    eva = e.entries.find((x: Any) => x.no === 9);
  assert.equal(b.store.get('drivers', eva.driverId).value.name, 'Eva de Boer');
  assert.equal(b.store.get('slotcars', eva.carId).value.model, 'Stratos');
  assert.equal(b.store.get('tracks', e.stages[1].id).value.name, 'Quarry Climb');
  assert.equal(b.store.get('raceclasses', eva.classId).value.name, 'Classic');
  assert.ok(e.classes.some((x: Any) => x.id === eva.classId) && e.groups[1].driverIds.includes(eva.driverId));
  const table = (s: Any) => {
    const i = s.read('standingsInput', 'winter-3'),
      cfg = Rules.resolve(i.rulebook, i.event.overrides).cfg;
    return St.standings(i.event, i.runs, cfg).rows.map((r: Any) => [r.no, r.label, r.totalUs, r.classPos]);
  };
  assert.deepEqual(table(b), table(a));
  // again, with one run missing here: only that one comes in
  b.send('rallyRunRemove', { eventId: 'winter-3', runId: 'e7@2' });
  const again = b.store.command({ id: 'import-2', type: 'importItems', bundle: { ...file, items: {}, customFields: {} } });
  assert.deepEqual([again.rally, count(b, 'rally_events')], [1, 1]);
  assert.deepEqual(table(b), table(a));
  // a damaged file adds nothing
  const bad = plain(file);
  bad.rally.events[0].event.id = 'other';
  bad.rally.events[0].runs[5].run.attempts = 'x';
  const before = b.store.statement('SELECT count(*) n FROM records').get().n;
  assert.equal(Transfer.check(bad).ok, false);
  assert.throws(() => b.store.command({ id: 'bad', type: 'importItems', bundle: bad }), /damaged/);
  assert.equal(b.store.statement('SELECT count(*) n FROM records').get().n, before);
});

test('results that could not be saved go to a file that Import reads back', async (t: Ctx) => {
  const b = await open(t),
    f = tonight(Load.fixture('now')),
    folder = path.join(b.dir, 'rescued'),
    rescue = { event: f.event, rulebook: f.rulebook, audit: f.audit, runs: f.runs.slice(0, 3) },
    now = new Date(2026, 11, 22, 21);
  const one = Ipc.rescueToFile(rescue, { folder, version: '0.1.0', now }),
    two = Ipc.rescueToFile(rescue, { folder, version: '0.1.0', now });
  assert.deepEqual([one.saved, one.importable, path.basename(one.path), path.basename(two.path)], [true, true, 'Winter Stages – Club Night 3 2026-12-22.json', 'Winter Stages – Club Night 3 2026-12-22 (2).json']); // prettier-ignore
  const bundle = JSON.parse(fs.readFileSync(one.path, 'utf8'));
  assert.ok(Transfer.check(bundle).ok);
  // another app takes the name between looking and writing: that file stays as it is
  const real = fs.existsSync,
    theirs = path.join(folder, 'Winter Stages – Club Night 3 2026-12-23.json'),
    later = { folder, version: '0.1.0', now: new Date(2026, 11, 23, 21) };
  fs.writeFileSync(theirs, 'theirs');
  fs.existsSync = (p: string) => p !== theirs && real(p);
  try {
    assert.equal(path.basename(Ipc.rescueToFile(rescue, later).path), 'Winter Stages – Club Night 3 2026-12-23 (2).json');
  } finally {
    fs.existsSync = real;
  }
  assert.equal(fs.readFileSync(theirs, 'utf8'), 'theirs');
  // the same hall again: its own file is written once more, with everything; one that was moved away is made anew
  const more = { ...rescue, runs: f.runs.slice(0, 5) },
    over = Ipc.rescueToFile(more, { folder, version: '0.1.0', now, again: two.path });
  assert.deepEqual([over.path, JSON.parse(fs.readFileSync(two.path, 'utf8')).rally.events[0].runs.length], [two.path, 5]);
  assert.equal(fs.readdirSync(folder).length, 4);
  fs.renameSync(two.path, two.path + '.moved');
  assert.equal(Ipc.rescueToFile(more, { folder, version: '0.1.0', now, again: two.path }).path, two.path);
  fs.unlinkSync(two.path + '.moved');
  // a disk that is full leaves no half file
  const write = fs.writeFileSync;
  fs.writeFileSync = () => {
    throw Error('ENOSPC');
  };
  try {
    assert.deepEqual(Ipc.rescueToFile(rescue, later), { saved: false, error: 'ENOSPC' });
  } finally {
    fs.writeFileSync = write;
  }
  assert.equal(fs.readdirSync(folder).length, 4);
  // two of them were saved after all: only the other is added
  b.send('rallyEventSave', { event: f.event, rulebook: f.rulebook, audit: f.audit });
  for (const { run } of f.runs.slice(0, 2)) b.send('rallyRunSave', { eventId: 'winter-3', run });
  assert.equal(b.store.command({ id: 'rescue', type: 'importItems', bundle }).rally, 1);
  assert.equal(count(b, 'rally_runs'), 3);
  assert.equal(b.read('event', 'winter-3').audit.length, f.audit.length);
  // what does not pass the checks is still kept
  const odd = Ipc.rescueToFile({ ...rescue, runs: [{ run: { odd: true } }] }, { folder, version: '0.1.0', now });
  assert.deepEqual([odd.saved, odd.importable], [true, false]);
  assert.match(odd.error, /damaged/);
  assert.equal(Ipc.rescueToFile({}, { folder, version: '0.1.0' }).saved, false);
});

test('the app stops just after a result was saved, or while saves fail: the hall and the database agree again (the real storage)', async (t: Ctx) => {
  const b = await open(t),
    HallStore = require('../renderer/hall/hallstore.js'),
    HallRun = require('../renderer/hall/hallrun.js'),
    Hall = require('../renderer/rally/hall.js'),
    scene = require('../tools/qa/fixtures/hall-scene.cts').at2043();
  let down = false;
  const svc = Ipc.service({ client: { request: async (op: string, ...a: Any[]) => { if (down && op === 'command') throw Error('disk I/O error'); return b.store[op](...a); }, receipt: async () => null }, records: { queue: async (fn: Any) => fn() } }), // prettier-ignore
    api: Any = { rallyEventSave: (v: Any) => svc.write('rallyEventSave', 'save', v), rallyRunSave: (v: Any) => svc.write('rallyRunSave', 'save', v), rallyCorrectionAdd: (v: Any) => svc.write('rallyCorrectionAdd', 'save', v), rallyCheckpointSave: (v: Any) => svc.checkpoint(null, v), rallyCheckpointClear: (v: Any) => svc.checkpoint(v, null), rallyCheckpointLoad: (id: Any) => svc.read('checkpoint', id), rallyRescue: async () => ({ saved: true, path: 'x' }), rallyRecords: async () => [], rallyEvent: (id: Any) => svc.read('event', id), rallyStandingsInput: (id: Any, o: Any) => svc.read('standingsInput', id, o) }, // prettier-ignore
    store = HallStore.app(api),
    x = structuredClone(scene),
    halls: Any[] = [];
  const run = (hall: Any, us: number, wall: number, more = {}) => {
    const s = HallRun.create({ hall, clock: HallRun.clock({ wall, us, rate: 0 }), store, ...more });
    halls.push(s);
    return s;
  };
  const resumed = async (c: Any, later: number) => {
    const us = c.snapshot.nowUs + later * 1000,
      r = HallRun.resume(c, us, x.wall + later, await store.loadEvent('winter-3')),
      s = run(r.hall, us, x.wall + later, { savedAudit: r.savedAudit, unsavedAudit: r.unsaved });
    s.start(r.changed);
    await s.saved();
    return { s, r };
  };
  const agree = (s: Any) => {
    const runs = b.read('standingsInput', 'winter-3', { raw: true }).runs;
    assert.equal(s.unsaved(), 0, s.saveError());
    assert.deepEqual(runs.map((r: Any) => r.runId).sort(), s.hall.runs().filter((r: Any) => r.accepted || r.corrections.length).map((r: Any) => r.runId).sort()); // prettier-ignore
    for (const r of runs) assert.deepEqual(r, plain(s.hall.runs().find((o: Any) => o.runId === r.runId)));
    assert.deepEqual(b.read('event', 'winter-3').audit.map((a: Any) => a.id).sort(), s.hall.audit().map((a: Any) => a.id).sort()); // prettier-ignore
  };
  const one = run(Hall.restore(x.snapshot, x.snapshot.nowUs), x.snapshot.nowUs, x.wall);
  one.start('all');
  await one.saved();
  await one.checkpoint();
  const c = await store.loadCheckpoint('winter-3');
  one.commands(4, ['stop', 'accept']);
  await one.saved();
  agree(one);
  const us = b.read('run', 'winter-3', 'e12@4').result.shownUs,
    two = await resumed(c, 60000);
  assert.equal(two.s.hall.results().find((r: Any) => r.runId === 'e12@4').shownUs, us);
  assert.deepEqual(
    [two.r.changed.filter((id: string) => b.read('run', 'winter-3', id)), two.r.unsaved],
    [[], []],
    'nothing is saved twice'
  );
  agree(two.s);
  // the other way round
  down = true;
  two.s.take(two.s.hall.correct('e12@4', { kind: 'editTime', value: { us: 55000000 }, reason: 'stopwatch' }, two.s.ctx()));
  await two.s.saved();
  await two.s.checkpoint();
  assert.equal(two.s.unsaved() > 0, true);
  down = false;
  const three = await resumed(await store.loadCheckpoint(), 120000);
  assert.equal(b.read('run', 'winter-3', 'e12@4').result.shownUs, 55000000);
  agree(three.s);
  for (const h of halls) await h.stop();
});
test('results of practice that could not be saved come back as practice', async (t: Ctx) => {
  const b = await open(t),
    HallRun = require('../renderer/hall/hallrun.js'),
    HallStore = require('../renderer/hall/hallstore.js'),
    Hall = require('../renderer/rally/hall.js'),
    hall = Hall.create({ event: night('home-9'), runs: [runOf('e1', 2, 25, DAY)], nowUs: 1e6, wall: DAY, context: 'practice' }),
    store = HallStore.memory({ fail: () => true }),
    s = HallRun.create({ hall, clock: HallRun.clock({ wall: DAY, us: 1e6, rate: 0 }), store });
  s.saveAgain(['e1@2']);
  await s.secure();
  await s.stop();
  const [what] = store.rescued,
    { path: file } = Ipc.rescueToFile({ ...what, runs: what.runs.map((run: Any) => ({ run })) }, { folder: path.join(b.dir, 'r'), version: '1' }); // prettier-ignore
  assert.equal(b.store.command({ id: 'p', type: 'importItems', bundle: JSON.parse(fs.readFileSync(file, 'utf8')) }).rally, 1);
  assert.equal(b.read('event', 'home-9').context, 'practice');
  assert.equal(b.store.get('events', 'home-9'), null);
});
test('a rescued file with a late entry that was never saved: its runs come in with it, and so do the others', async (t: Ctx) => {
  const b = await open(t),
    f = tonight(Load.fixture('now')),
    late = f.runs[0].run.entryId,
    its = f.event.entries.find((x: Any) => x.entryId === late),
    without = plain(f.event);
  without.entries = without.entries.filter((x: Any) => x.entryId !== late);
  // (its number was given to another car meanwhile, and its class is not in the stored event)
  without.entries[0].no = its.no;
  const highest = Math.max(...without.entries.map((x: Any) => x.no));
  b.send('rallyEventSave', { event: without, rulebook: f.rulebook });
  const runs = [f.runs[0], ...f.runs.filter((x: Any) => x.run.entryId !== late).slice(0, 2)],
    { path: file, importable } = Ipc.rescueToFile({ event: f.event, rulebook: f.rulebook, audit: [], runs }, { folder: path.join(b.dir, 'r'), version: '1' }), // prettier-ignore
    bundle = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(importable, true);
  assert.deepEqual(b.store.command({ id: 'late', type: 'importItems', bundle }), { rally: 3 });
  const e = b.read('event', 'winter-3').event,
    there = e.entries.find((x: Any) => x.entryId === late);
  assert.deepEqual([there.driverId, there.groupId, there.no], [its.driverId, its.groupId, highest + 1]);
  assert.equal(e.entries.length, f.event.entries.length);
  assert.deepEqual(b.read('run', 'winter-3', runs[0].run.runId).run, plain(runs[0].run));
  // a stage that is not in the stored event comes along with the run that was driven on it
  const short = plain(f.event),
    on = f.runs[0].run.stage;
  short.id = 'short';
  short.stages = short.stages.filter((s: Any) => s.stage !== on);
  b.send('rallyEventSave', { event: short, rulebook: f.rulebook });
  const rally = { v: 1, events: [{ context: 'event', event: { ...f.event, id: 'short' }, rulebook: f.rulebook, runs: [f.runs[0]] }] };
  assert.equal(b.store.command({ id: 'stage', type: 'importItems', bundle: { ...bundle, rally } }).rally, 1);
  assert.deepEqual(b.read('event', 'short').event.stages.map((s: Any) => s.stage), f.event.stages.map((s: Any) => s.stage)); // prettier-ignore
});
test('an import into a rally that is here: a run that does not fit is left out and counted, the others come in', async (t: Ctx) => {
  const b = await open(t),
    f = tonight(Load.fixture('now')),
    [one, two, three] = f.runs,
    file = (event: Any, runs: Any[]) => ({ ...Load.bundle('now'), items: {}, customFields: {}, rally: { v: 1, events: [{ context: 'event', event, rulebook: f.rulebook, runs }] } }); // prettier-ignore
  const other = plain(one);
  other.run.corrections[0].by = 'Another computer';
  b.send('rallyEventSave', { event: f.event, rulebook: f.rulebook });
  b.send('rallyRunSave', { eventId: 'winter-3', run: other.run });
  // the place of the second car is another car on the other computer
  const theirs = plain(f.event);
  Object.assign(theirs.entries.find((x: Any) => x.entryId === two.run.entryId), { driverId: 'x', driverName: 'Somebody', carId: 'y', carName: 'Something' }); // prettier-ignore
  const third = f.runs.find((x: Any) => x.run.entryId !== two.run.entryId && x !== one) || three;
  assert.deepEqual(b.store.command({ id: 'mixed', type: 'importItems', bundle: file(theirs, [one, two, third]) }), { rally: 1, _left: 2 });
  assert.equal(b.read('run', 'winter-3', one.run.runId).run.corrections[0].by, 'Another computer', 'what is here stays');
  assert.equal(b.read('run', 'winter-3', two.run.runId), null);
});
test('a rally that has not started here is taken over from a file as it was driven', async (t: Ctx) => {
  const b = await open(t),
    f = tonight(Load.fixture('now')),
    before = { ...plain(f.event), state: 'setup', slot: 0, startWall: null, stages: f.event.stages.slice(0, 2) };
  b.send('rallyEventSave', { event: before, rulebook: f.rulebook });
  const bundle = { ...Load.bundle('now'), items: {}, customFields: {}, rally: { v: 1, events: [f] } };
  assert.equal(b.store.command({ id: 'driven', type: 'importItems', bundle }).rally, f.runs.length);
  assert.deepEqual(b.read('event', 'winter-3').event, plain(f.event));
});
test('two changes in the same millisecond are two lines of the audit trail, and one that comes again is not added twice', async (t: Ctx) => {
  const b = await open(t),
    line = (id: string, more: Any) => ({
      id,
      wall: DAY,
      by: 'Director',
      action: 'editEvent',
      before: null,
      after: null,
      reason: '',
      ...more
    }),
    audit = [line('a1', { after: { name: 'A' } }), line('a2', { after: { name: 'B' } }), line('a3', {}), line('a4', {})],
    ids = () => b.read('event', 'n1').audit.map((a: Any) => a.id);
  b.send('rallyEventSave', { event: night('n1'), audit });
  assert.deepEqual(ids(), ['a1', 'a2', 'a3', 'a4']);
  b.send('rallyEventSave', { event: night('n1'), audit: [...audit, audit[0]] });
  assert.deepEqual(ids(), ['a1', 'a2', 'a3', 'a4']);
});
test('an export that is too big to be imported again is refused when it is made', async (t: Ctx) => {
  const b = await open(t),
    f = tonight(Load.fixture('now')),
    long = 'x'.repeat(2.2e7),
    event = (id: string) => ({ ...plain(f.event), id, stray: long });
  for (const id of ['big-1', 'big-2']) b.send('rallyEventSave', { event: event(id), rulebook: null });
  b.send('rallyRunSave', { eventId: 'big-1', run: { ...plain(f.runs[0].run), stray: 'x'.repeat(8e6) }, audit: [] });
  assert.throws(() => Bulk.collect(b.store, { events: ['big-1', 'big-2'] }, false), /too big/);
});
test('a driver merged or removed: event results stay, practice goes with its driver', async (t: Ctx) => {
  const b = await open(t);
  b.store.command({ id: 'import', type: 'importItems', bundle: Load.bundle('final') });
  const winter = b.read('event', 'winter-3'),
    keepTogether = [['eva-de-boer', 'pieter-jansen'], ['eva-de-boer', 'mila-bos']], // prettier-ignore
    waived = ['plugin-points:eva-de-boer::clean', 'plugin-points:pieter-jansen::clean', 'p1'];
  b.send('rallyEventSave', {
    event: { ...winter.event, keepTogether, waived },
    rulebook: winter.rulebook,
    expectedRevision: winter.revision
  });
  assert.throws(() => b.send('rallyEventSave', { event: { ...winter.event, keepTogether: [[5]] }, rulebook: winter.rulebook }), /stays with another/); // prettier-ignore
  b.send('rallyEventSave', { context: 'practice', event: night('home-1') });
  b.send('rallyRunSave', { eventId: 'home-1', run: runOf('e1', 2, 25, DAY) });
  b.send('rallyRunSave', { eventId: 'home-1', run: runOf('e9', 2, 26, DAY) });
  const revision = (id: string) => b.store.revision('drivers', id);
  b.store.command({ id: 'merge', type: 'mergeDrivers', fromId: 'eva-de-boer', intoId: 'mila-bos', expectedFromRevision: revision('eva-de-boer'), expectedIntoRevision: revision('mila-bos') }); // prettier-ignore
  const run = b.read('run', 'winter-3', 'e9@1');
  assert.deepEqual([run.driverId, run.driverName], ['mila-bos', 'Mila Bos']);
  assert.ok(!JSON.stringify(b.read('event', 'winter-3').event).includes('eva-de-boer'));
  assert.deepEqual(b.read('event', 'winter-3').event.keepTogether, [['mila-bos', 'pieter-jansen']], 'who stays together follows too');
  assert.deepEqual(
    b.read('event', 'winter-3').event.waived,
    ['plugin-points:mila-bos::clean', 'plugin-points:pieter-jansen::clean', 'p1'],
    'and so do the points of a plugin that were taken off'
  );
  assert.equal(b.read('records', { stageId: 'snow-pass', classId: 'classic' })[0].driverName, 'Mila Bos');
  const before = b.read('standingsInput', 'winter-3');
  b.store.command({ id: 'gone', type: 'removeRecord', entity: 'drivers', recordId: 'jeroen-bakker', expectedRevision: revision('jeroen-bakker') }); // prettier-ignore
  assert.deepEqual(b.read('standingsInput', 'winter-3').runs, before.runs);
  assert.deepEqual(b.read('runs', { context: 'practice' }).runs.map((r: Any) => r.runId), ['e9@2']); // prettier-ignore
  b.store.command({ id: 'stage', type: 'removeRecord', entity: 'tracks', recordId: 'quarry-climb', expectedRevision: b.store.revision('tracks', 'quarry-climb') }); // prettier-ignore
  assert.equal(b.read('events', { context: 'practice' }).length, 0, 'a session without runs goes too');
  assert.equal(b.read('run', 'winter-3', 'e3@2').stageName, 'Quarry Climb');
});

test('a rally is one record: the form and the hall write the same one, and its results follow it', async (t: Ctx) => {
  const b = await open(t),
    command = (type: string, body: Any) => b.store.command({ id: 'c' + ++b.n, type, ...body });
  b.store.command({ id: 'import', type: 'importItems', bundle: Load.bundle('now') });
  const record = () => b.store.get('events', 'winter-3').value;
  assert.deepEqual(b.read('event', 'winter-3').event, tonight(Load.fixture('now')).event);
  // the hall saves: the same record, and what only the form knows stays
  const update = (patch: Any) => command('updateRecord', { entity: 'events', recordId: 'winter-3', patch, expectedRevision: b.store.revision('events', 'winter-3') }); // prettier-ignore
  update({ venue: 'Slot hall', notes: 'Bring tape' });
  const e = b.read('event', 'winter-3');
  b.send('rallyEventSave', { event: { ...e.event, slot: 5 }, rulebook: e.rulebook, expectedRevision: e.revision });
  assert.deepEqual([record().slot, record().venue, record().notes], [5, 'Slot hall', 'Bring tape']);
  assert.throws(
    () => b.send('rallyEventSave', { event: e.event, rulebook: e.rulebook, expectedRevision: e.revision }),
    code('RALLY_CONFLICT')
  );
  // the form cannot change a rally that has started, only its name and date; nothing is lost when it tries
  update({ name: 'Club Night 3' });
  assert.equal(b.read('events')[0].name, 'Club Night 3');
  assert.throws(() => update({ entries: record().entries.slice(1) }), code('RALLY_LOCKED'));
  assert.equal(record().entries.length, 22);
  // one that is new in the form is in the list of rallies at once, and follows the database until it starts
  const id = command('addRecord', { entity: 'events', item: { name: 'Next', date: '2027-01-26', state: 'setup', rulebookId: 'winter-series', stages: [{ id: 'quarry-climb' }], entries: [], classes: [] } }).recordId; // prettier-ignore
  assert.deepEqual(b.read('events').map((x: Any) => [x.name, x.state, x.summary.stages])[0], ['Next', 'setup', 1]); // prettier-ignore
  command('updateRecord', { entity: 'tracks', recordId: 'quarry-climb', patch: { name: 'Quarry II' }, expectedRevision: b.store.revision('tracks', 'quarry-climb') }); // prettier-ignore
  assert.equal(b.read('event', id).event.stages[0].name, 'Quarry II');
  assert.equal(b.read('event', id).rulebook.powerStage.on, true);
  assert.equal(b.read('event', 'winter-3').event.stages[1].name, 'Quarry Climb');
  // what it uses stays; when the rally goes, everything of it goes, and the championship has an open round
  const remove = (entity: string, recordId: string) => command('removeRecord', { entity, recordId, expectedRevision: b.store.revision(entity, recordId) }); // prettier-ignore
  assert.throws(() => remove('tracks', 'quarry-climb'), /used in/);
  assert.throws(() => remove('rulebooks', 'winter-series'), /used in "Next"/);
  assert.throws(() => remove('rulebooks', 'default'), /built in/);
  assert.throws(() => command('updateRecord', { entity: 'rulebooks', recordId: 'default', patch: { name: 'x' }, expectedRevision: 0 }), /built in/); // prettier-ignore
  remove('events', 'winter-3');
  assert.deepEqual([b.read('event', 'winter-3'), b.store.statement("SELECT count(*) n FROM rally_runs WHERE eventId='winter-3'").get().n], [null, 0]); // prettier-ignore
  assert.deepEqual(b.store.get('championships', 'winter-2026').value.rounds.map((r: Any) => r.event ?? ''), ['winter-1', 'winter-2', '', '', '']); // prettier-ignore
  // a practice session is no event of the club
  b.send('rallyEventSave', { context: 'practice', event: night('home-1') });
  assert.equal(b.store.get('events', 'home-1'), null);
});

test('the laps of rallies and practice count on the car: its counters, its mileage and its service', async (t: Ctx) => {
  const b = await open(t),
    car = () => b.store.get('slotcars', 'car1').value,
    counters = () => [car().lapsDriven ?? 0, car().lapsSinceService ?? 0];
  b.store.command({ id: 'import', type: 'importItems', bundle: Load.bundle('now') });
  const start = counters(),
    m0 = b.store.carStatistics('car1').mileage;
  assert.deepEqual(start, [0, 0], 'a car that comes in with a file has the counters of the file');
  assert.ok(m0.laps > 0 && m0.distance > 0, 'its mileage follows from the runs');
  b.send('rallyEventSave', { event: night('n1') });
  const run = runOf('e1', 2, 26, DAY);
  b.send('rallyRunSave', { eventId: 'n1', run });
  b.send('rallyRunSave', { eventId: 'n1', run });
  assert.deepEqual(counters(), [1, 1], 'from start to finish is one lap, and it counts once');
  const m1 = b.store.carStatistics('car1');
  assert.equal(Math.round((m1.mileage.distance - m0.distance) * 100) / 100, 9.8, 'the length of the stage');
  assert.equal(m1.lastDriven, new Date(DAY + 60000).toISOString());
  // practice counts too: two laps of 13.4 m; a simulated rally never
  const practice = { ...K.newRun('e1', 1), attempts: [{ n: 1, kind: 'practice', wall: DAY, endWall: DAY + 1, end: 'finished', notes: [], armUs: 0, raw: [1, 15, 29].map(s => ({ role: 'lap', tUs: s * 1e6, source: 'board:A' })) }] }; // prettier-ignore
  b.send('rallyRunSave', { eventId: 'n1', run: practice });
  assert.deepEqual(counters(), [3, 3]);
  b.send('rallyEventSave', { event: night('demo', { simulated: true }) });
  b.send('rallyRunSave', { eventId: 'demo', run: { ...run, sim: true } });
  assert.deepEqual(counters(), [3, 3]);
  // after a service only what is driven later
  b.store.command({ id: 'service', type: 'updateRecord', entity: 'slotcars', recordId: 'car1', patch: { serviceDate: new Date(DAY + 120000).toISOString(), lapsSinceService: 0 }, expectedRevision: b.store.revision('slotcars', 'car1') }); // prettier-ignore
  b.send('rallyEventSave', { event: night('n2') });
  b.send('rallyRunSave', { eventId: 'n2', run: runOf('e1', 2, 27, DAY + 300000) });
  assert.deepEqual(counters(), [4, 1]);
  assert.equal(b.store.carStatistics('car1').mileageSince.laps, 1);
  // a run or a rally that goes takes its laps off again; a backup that is put back does not count them twice
  b.send('rallyRunRemove', { eventId: 'n2', runId: 'e1@2' });
  assert.deepEqual(counters(), [3, 0]);
  const file = path.join(b.dir, 'laps.json');
  Bulk.exportLegacy(b.store, file);
  const s = new WorkingStore(Bulk.restoreLegacy(file, path.join(b.dir, 'laps')).destination);
  try {
    assert.equal(s.get('slotcars', 'car1').value.lapsDriven, 3);
    assert.deepEqual(s.carStatistics('car1'), b.store.carStatistics('car1'));
  } finally {
    s.close();
  }
  b.send('rallyEventRemove', { eventId: 'n1' });
  assert.deepEqual(counters(), [0, 0]);
});

test('the scope of a layout (the whole hall, or one stage) stays with it: saved, exported and imported', async (t: Ctx) => {
  const a = await open(t),
    b = await open(t),
    id = a.store.command({ id: 'l', type: 'addRecord', entity: 'layouts', item: { name: 'Hall', scope: 'hall', widgets: [] } }).recordId;
  assert.equal(a.store.get('layouts', id).value.scope, 'hall');
  b.store.command({ id: 'i', type: 'importItems', bundle: JSON.parse(JSON.stringify(Bulk.collect(a.store, { layouts: [id] }, false))) });
  const there = b.store.statement("SELECT id FROM records WHERE entity='layouts'").all();
  assert.deepEqual(there.map((r: Any) => b.store.get('layouts', r.id).value).filter((l: Any) => l.name === 'Hall').map((l: Any) => l.scope), ['hall']); // prettier-ignore
});

test('the live screens are kept with the event: the hall leaves them, an export brings its own layout along, a backup has them', async (t: Ctx) => {
  const Set = require('../renderer/screenset.js'),
    a = await open(t),
    b = await open(t),
    record = (x: Any) => x.store.get('events', 'winter-3').value;
  a.store.command({ id: 'import', type: 'importItems', bundle: Load.bundle('now') });
  const own = a.store.command({ id: 'l', type: 'addRecord', entity: 'layouts', item: { name: 'Club TV', scope: 'hall', widgets: [] } }).recordId, // prettier-ignore
    tv = { id: 9, no: 2, name: 'TV', w: 1920, h: 1080 },
    one = Set.make({ others: [], layout: own, monitor: tv, playlist: true, items: [{ layout: own, sec: 20 }, { layout: 'rally-standings', sec: 20 }] }), // prettier-ignore
    screens = Set.forEvent({ eventId: 'winter-3', paused: false, screens: [one] });
  assert.deepEqual(screens, [{ ...one, monitor: null }], 'the monitor stays with the computer');
  // (this rally has started: its screens can change all the same)
  a.store.command({ id: 'u', type: 'updateRecord', entity: 'events', recordId: 'winter-3', patch: { screens: plain(screens) }, expectedRevision: a.store.revision('events', 'winter-3') }); // prettier-ignore
  const e = a.read('event', 'winter-3');
  a.send('rallyEventSave', { event: { ...e.event, slot: 5 }, rulebook: e.rulebook, expectedRevision: e.revision });
  assert.deepEqual(record(a).screens, plain(screens));
  // export and import
  const file = plain(Bulk.collect(a.store, { events: ['winter-3'] }, true));
  assert.deepEqual(file.items.layouts.map((l: Any) => l.name), ['Club TV']); // prettier-ignore
  b.store.command({ id: 'import', type: 'importItems', bundle: file });
  const s = record(b).screens[0];
  assert.equal(b.store.get('layouts', s.layout).value.name, 'Club TV');
  assert.deepEqual([s.items[0].layout, s.items[1].layout, s.id, s.monitor], [s.layout, 'rally-standings', one.id, null]);
  // on its own monitor again where it was, on none elsewhere
  assert.deepEqual(Set.fromEvent('winter-3', record(a).screens, { eventId: 'winter-3', paused: true, screens: [one] }), { eventId: 'winter-3', paused: true, screens: [one] }); // prettier-ignore
  assert.equal(Set.fromEvent('winter-3', record(b).screens, { eventId: 'winter-3', paused: false, screens: [] }).screens[0].monitor, null);
  // backup
  const at = path.join(a.dir, 'backup.json');
  Bulk.exportLegacy(a.store, at);
  const back = new WorkingStore(Bulk.restoreLegacy(at, path.join(a.dir, 'back')).destination);
  try {
    assert.deepEqual(back.get('events', 'winter-3').value.screens, plain(screens));
  } finally {
    back.close();
  }
});

test('service stops are kept with the event (WP8)', async (t: Ctx) => {
  const b = await open(t),
    stop = { entryId: 'e7', loop: 1, card: { tyres: 'soft', fuelL: 20, repair: ['body'] }, minutes: 9, lateMin: 0, penaltySec: 0 };
  b.send('rallyEventSave', { event: night('n1'), service: [stop] });
  b.send('rallyEventSave', { event: night('n1') });
  assert.deepEqual(b.read('event', 'n1').service, [stop], 'left out: they stay');
  assert.throws(() => b.send('rallyEventSave', { event: night('n1'), service: [stop, stop] }), code('RALLY_INVALID'));
  assert.deepEqual({ ...b.store.statement('SELECT tyres,fuelL,repairs,minutes FROM rally_service').get() }, { tyres: 'soft', fuelL: 20, repairs: '["body"]', minutes: 9 }); // prettier-ignore
});

test('what a window sends is checked: nothing odd gets in, and nothing is saved', async (t: Ctx) => {
  const b = await open(t),
    event = night('n1');
  b.send('rallyEventSave', { event });
  const before = dump(b.store),
    run = runOf('e1', 2, 26, DAY);
  const bad: [string, Any][] = [
    ['rallyEventSave', { event: null }],
    ['rallyEventSave', { event: { ...event, id: 'a/b' } }],
    ['rallyEventSave', { event: { ...event, id: '' } }],
    ['rallyEventSave', { event: { ...event, state: 'odd' } }],
    ['rallyEventSave', { event: { ...event, stages: [event.stages[0], event.stages[0]] } }],
    ['rallyEventSave', { event: { ...event, entries: [{}] } }],
    ['rallyEventSave', { event, rulebook: 'text' }],
    ['rallyEventSave', { event, context: 'test' }],
    ['rallyEventSave', { event, context: 'practice' }],
    ['rallyEventSave', { event, audit: [{ id: 'a1' }] }],
    ['rallyRunSave', { eventId: 'n1' }],
    ['rallyRunSave', { eventId: 'n1', run: { ...run, runId: 'e2@2' } }],
    ['rallyRunSave', { eventId: 'n1', run: runOf('e77', 2, 26, DAY) }],
    ['rallyRunSave', { eventId: 'n1', run: runOf('e1', 9, 26, DAY) }],
    ['rallyRunSave', { eventId: 'n1', run: { ...run, attempts: [{ ...run.attempts[0], raw: [{ role: 'pit', tUs: 1, source: 'x' }] }] } }],
    ['rallyRunSave', { eventId: 'n1', run: { ...run, attempts: [run.attempts[0], run.attempts[0]] } }],
    ['rallyRunSave', { eventId: 'n1', run: { ...run, corrections: [{ ...run.corrections[0], kind: 'penalty' }] } }],
    ['rallyRunSave', { eventId: 'n1', run: { ...run, corrections: [{ ...run.corrections[0], id: 'x' }] } }],
    ['rallyRunSave', { eventId: 'n1', run, setupName: { a: 1 } }],
    ['rallyRunSave', { eventId: 'n1', run, checkpoint: { v: 2 } }],
    ['rallyCorrectionAdd', { eventId: 'n1', runId: 'e1@2' }],
    ['rallyCorrectionAdd', { eventId: 'n1', runId: 'e1@2', undo: 'x', input: { kind: 'void' }, by: 'D', wall: 1 }],
    ['rallyRunRemove', { eventId: 'n1' }]
  ];
  for (const [type, body] of bad) assert.throws(() => b.send(type, body), code('RALLY_INVALID'), JSON.stringify(body).slice(0, 200));
  assert.throws(() => b.send('rallyRunSave', { eventId: 'n9', run }), code('RALLY_NO_EVENT'));
  assert.throws(() => b.send('rallyRunRemove', { eventId: 'n1', runId: 'e1@2' }), code('RALLY_NO_RUN'));
  assert.deepEqual(dump(b.store), before);
  for (const [kind, ...args] of [
    ['odd'],
    ['event'],
    ['event', { id: 1 }],
    ['records', 'x'],
    ['records', { sql: '1' }],
    ['runs', { limit: 5000 }],
    ['runs', { after: 1 }],
    ['run', 'n1'],
    ['bests', { driverId: 5 }]
  ] as [string, ...unknown[]][])
    // prettier-ignore
    assert.throws(() => b.store.rallyRead(kind, args), /Invalid rally request/, kind);
});

test('through the worker: answers instead of errors, a retry after a lost worker, and the JSON database that says what is needed', async (t: Ctx) => {
  const b = await open(t);
  b.store.close();
  const client = new Client();
  await client.openWorking(b.work);
  const queue = { queue: async (fn: () => unknown) => fn() },
    rally = Ipc.service({ client, records: queue });
  try {
    assert.deepEqual(rally.status(), { available: true, message: '' });
    const run = runOf('e1', 2, 26, DAY);
    assert.deepEqual(await rally.write('rallyRunSave', 'save', { saveKey: 'r', eventId: 'n1', run }), { ok: false, error: 'This event is not saved here. Save the event first.', code: 'RALLY_NO_EVENT', retry: false }); // prettier-ignore
    assert.equal((await rally.write('rallyEventSave', 'save', { saveKey: 'e', event: night('n1') })).ok, true);
    // the worker goes down with the answer of a save: the save is asked for, not made again
    const request = client.request.bind(client);
    let lost = 0;
    client.request = async (operation: string, ...args: unknown[]) => {
      const value = await request(operation, ...args);
      if (operation === 'command' && !lost++) {
        await client.worker.terminate();
        throw Error('SQLite worker exited');
      }
      return value;
    };
    const saved = await rally.write('rallyRunSave', 'save', { saveKey: 'r', eventId: 'n1', run });
    assert.deepEqual([saved.ok, saved.result.shownUs, saved.revision, lost], [true, 26000000, 1, 1]);
    assert.deepEqual([(await rally.write('rallyRunSave', 'save', { saveKey: 'r', eventId: 'n1', run: runOf('e1', 2, 25, DAY) })).code], ['RALLY_CONFLICT']); // prettier-ignore
    assert.equal((await rally.read('run', 'n1', 'e1@2')).shownUs, 26000000);
    assert.equal((await rally.write('rallyRunSave', 'save', null)).code, 'RALLY_INVALID');
    client.request = async () => {
      throw Error('disk full');
    };
    const failed = await rally.write('rallyRunSave', 'save', { saveKey: 'x', eventId: 'n1', run });
    assert.deepEqual([failed.ok, failed.code, failed.retry], [false, 'RALLY_STORAGE', true]);
    client.request = request;
  } finally {
    await client.close();
    b.store = new WorkingStore(b.work);
  }
  const json = Ipc.service(undefined);
  assert.equal(json.status().available, false);
  assert.match(json.status().message, /need the SQLite database/);
  const no = await json.write('rallyEventSave', 'save', { saveKey: 'e', event: night('n1') });
  assert.deepEqual([no.ok, no.code, no.retry, no.error], [false, 'RALLY_NEEDS_SQLITE', false, Read.NEEDS_SQLITE]);
  await assert.rejects(json.read('events'), /need the SQLite database/);
});

test('only the main window saves', async () => {
  const handlers: Record<string, (...args: Any[]) => Any> = {},
    sender = { mainFrame: {} },
    win = { webContents: sender, isDestroyed: () => false };
  Ipc.register({
    ipcMain: { handle: (n: string, f: (...args: Any[]) => Any) => (handlers[n] = f) },
    getMain: () => win,
    getRuntime: () => undefined,
    documents: () => os.tmpdir(),
    showFile: () => {},
    appVersion: '0'
  });
  const writes = Object.keys(handlers).filter(n => /save|remove|add|clear|rescue/.test(n));
  assert.equal(writes.length, 8);
  for (const n of writes) assert.throws(() => handlers[n]({ sender: {} }, {}), /main app window/, n);
  assert.equal((await handlers['rally:run-save']({ sender, senderFrame: sender.mainFrame }, { saveKey: 'a' })).code, 'RALLY_NEEDS_SQLITE');
  assert.equal(handlers['rally:status']({ sender: {} }).available, false);
});

test('rally tables that are missing or newer are not made anew over the results', async (t: Ctx) => {
  const b = await open(t);
  fill(b, 'final');
  b.store.db.exec('PRAGMA foreign_keys=OFF; DROP TABLE rally_crossings');
  b.store.close();
  assert.throws(() => new WorkingStore(b.work), /rally_crossings/);
  const raw = new (require('node:sqlite').DatabaseSync)(path.join(b.work, 'working.sqlite'));
  raw.exec("UPDATE info SET value='2' WHERE key='rallyFormat'");
  raw.close();
  assert.throws(() => new WorkingStore(b.work), /newer version/);
  // a database from before the rally results gets the tables when it is opened
  const old = await open(t),
    names = Object.keys(Rally.TABLES).toReversed();
  old.store.db.exec("PRAGMA foreign_keys=OFF; DELETE FROM info WHERE key='rallyFormat';" + names.map(n => `DROP TABLE ${n};`).join(''));
  assert.equal(Files.collect(old.store, ['n1']), undefined);
  old.reopen();
  assert.equal(old.send('rallyEventSave', { event: night('n1') }).revision, 1);
  b.store = { close() {} };
});

test('the sample files are what the engine makes now, and load into a temporary profile (tools/rally-fixtures.cts, load-rally.cts)', async (t: Ctx) => {
  const G = require('../tools/rally-fixtures.cts');
  for (const when of ['now', 'final'])
    assert.ok(fs.readFileSync(G.FILES[when], 'utf8') === G.render(when), `${when}: out of date, run node tools/node-ts.cts tools/rally-fixtures.cts`); // prettier-ignore
  const dir = temp();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const r = await Load.load(path.join(dir, 'slotforge-rally'), 'final'),
    s = new WorkingStore(path.join(r.directory, 'working'));
  try {
    const i = s.rallyRead('standingsInput', ['winter-3']),
      cfg = Rules.resolve(i.rulebook, i.event.overrides).cfg,
      rows = St.standings(i.event, i.runs, cfg);
    assert.equal(rows.stamp, 'final');
    assert.deepEqual(rows.rows.map((x: Any) => [x.pos, x.no, U.fmtTotal(x.totalUs), x.classPos]), W.FINAL.map((x: Any) => [x[0], x[1], x[3], x[5]])); // prettier-ignore
    assert.equal(s.get('drivers', 'mila-bos').value.name, 'Mila Bos');
  } finally {
    s.close();
  }
  await assert.rejects(Load.load(path.join(dir, 'slotforge-rally')), /new or empty/);
  if (process.env.APPDATA) await assert.rejects(Load.load(path.join(process.env.APPDATA, 'slotforge-rally-test')), /real profiles/);
});
