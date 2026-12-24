// The best times of Home, Practice and Find: each page reads only what it shows, gets the same times as when all of them were read, and has a new personal
// best and a new record as soon as the run is accepted, also after a correction, a voided run and a run that is deleted.
const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');
const g = globalThis as Record<string, any>; // any: the globals the page scripts read
g.RallyRecords = require('../renderer/rallyrecords.js');
g.PracticeFacts = require('../renderer/practice/practicefacts.js');
g.HallText = require('../renderer/hall/halltext.js');
g.state = { settings: {} };
const { club } = require('./libraryscene.ts'),
  F = require('../renderer/home/homefacts.js'),
  Find = require('../renderer/home/rallyfind.js'),
  Book = require('../renderer/practice/practicebook.js'),
  Read = require('../main/rally-read.js'),
  K = require('../renderer/rally/corrections.js'),
  W = require('./fixtures/rally/winter-event.ts');
type Any = any; // rows of the storage

const DAY = Date.UTC(2027, 0, 26, 19),
  STAGE = 'quarry-climb',
  WHO = { by: 'Tests', role: 'director', wall: DAY + 36e5 };
/** entry e1 or e2 alone on Quarry Climb (2 splits), accepted unless told otherwise */
function runOf(entryId: string, sec: number, wall: number, accepted = true): Any {
  const run = K.newRun(entryId, 2),
    go = 10e6,
    at = (role: string, us: number) => ({ stage: 2, role, tUs: Math.round(go + us), source: 'board:A' });
  run.attempts.push({ n: 1, kind: 'timed', wall, endWall: wall + 60000, end: 'finished', notes: [], greenUs: go, countdownUs: go - 5e6, raw: [at('start', 2e5), at('split1', sec * 3e5), at('split2', sec * 6e5), at('finish', sec * 1e6)] }); // prettier-ignore
  if (accepted)
    run.corrections.push({ id: `${run.runId}#1`, kind: 'accept', value: null, reason: '', by: 'Desk', wall: wall + 61000, attempt: 1 });
  return run;
}
const night = (id: string) => ({ ...W.event('now'), id, name: 'Night ' + id, date: '2027-01-26', overrides: { groups: { mode: 'none' } }, groups: [], rotation: null, runOrders: {}, state: 'running', championship: null, powerStage: null }); // prettier-ignore
const sorted = (l: Any[]) => l.map(x => JSON.stringify(x)).sort();

/** what the three pages read of one crew on the stage, each by its own request */
function pages(api: Any, crew: Any) {
  g.api = api;
  const pick = (l: Any[], more: Any = {}) => l.filter((b: Any) => b.stageId === STAGE && b.carId === crew.carId && b.driverId === crew.driverId && b.now && Object.entries(more).every(([k, v]) => b[k] === v)).map((b: Any) => b.us / 1e6).sort((a: number, b: number) => a - b)[0] ?? null; // prettier-ignore
  return {
    home: async () => pick(await api.rallyBests(F.bestsWanted({ mode: 'night', scene: { event: { entries: [crew] } }, practice: null }))),
    homePractice: async () =>
      pick(await api.rallyBests(F.bestsWanted({ mode: 'practice', scene: null, practice: { ...crew, stageId: STAGE } }))),
    practice: async () => pick(await Book.bestsOf({ id: crew.driverId })),
    find: async () => pick(await api.rallyBests({ carId: crew.carId })),
    record: async () => (await api.rallyRecords({ stageId: STAGE, classId: '' }))[0]?.us / 1e6
  };
}
const all = async (p: Record<string, () => Promise<number>>) => {
  const out: Record<string, number> = {};
  for (const [k, f] of Object.entries(p)) out[k] = await f();
  return out;
};
const same = (us: number | null, record: number) => ({ home: us, homePractice: us, practice: us, find: us, record });

test('a new personal best and a new record are there the moment the run is accepted, and not before', async () => {
  await club('final', async (api: Any) => {
    const event = night('n1'),
      crew = event.entries.find((e: Any) => e.entryId === 'e1'),
      p = pages(api, crew),
      was = await all(p);
    await api.command('rallyEventSave', { event, saveKey: 'n1' });
    await api.command('rallyRunSave', { eventId: 'n1', run: runOf('e1', 20.5, DAY, false), saveKey: 'a' });
    assert.deepEqual(await all(p), was, 'a run that is not accepted is no best time');
    const n = (await api.rallyCounts()).drivers[crew.driverId];
    await api.command('rallyRunSave', { eventId: 'n1', run: runOf('e1', 20.5, DAY), saveKey: 'b' });
    assert.ok(was.home === null || was.home > 20.5);
    assert.deepEqual(await all(p), same(20.5, 20.5));
    const now = (await api.rallyCounts()).drivers[crew.driverId];
    assert.deepEqual([now.runs, now.last >= n.last], [n.runs + 1, true]);
  });
});

test('...and after a correction, a voided run, a status and undoing it, and a run that is deleted', async () => {
  await club('final', async (api: Any) => {
    const event = night('n1'),
      p = pages(
        api,
        event.entries.find((e: Any) => e.entryId === 'e1')
      ),
      fix = (key: string, more: Any) => api.command('rallyCorrectionAdd', { eventId: 'n1', runId: 'e1@2', saveKey: key, ...WHO, ...more });
    await api.command('rallyEventSave', { event, saveKey: 'n1' });
    const was = await all(p);
    await api.command('rallyRunSave', { eventId: 'n1', run: runOf('e1', 20.5, DAY), saveKey: 'a' });
    await fix('c1', { input: { kind: 'editTime', value: { us: 21e6 }, reason: 'stopwatch' } });
    assert.deepEqual(await all(p), same(21, 21), 'slower by a correction');
    await fix('c2', { input: { kind: 'editTime', value: { us: 20e6 }, reason: 'stopwatch' } });
    assert.deepEqual(await all(p), same(20, 20), 'faster by a correction');
    const x = await fix('c3', { input: { kind: 'setStatus', value: 'EXC', reason: 'wrong axle' } });
    assert.deepEqual(await all(p), was, 'excluded: the one of before');
    const id = (await api.rallyStandingsInput('n1')).runs[0].corrections.at(-1).id;
    assert.ok(x && id);
    await fix('c4', { undo: id, reason: 'the axle is fine' });
    assert.deepEqual(await all(p), same(20, 20), 'undone');
    await fix('c5', { input: { kind: 'void', reason: 'beam miss' } });
    assert.deepEqual(await all(p), was, 'voided');
    await api.command('rallyRunRemove', { eventId: 'n1', runId: 'e1@2', saveKey: 'r' });
    assert.deepEqual(await all(p), was, 'deleted');
  });
});

test('the crews of a rally, one driver or one car: the same rows as of all best times, and the counts are their sums', async () => {
  await club('final', async (api: Any) => {
    const every = await api.rallyBests({}),
      { event } = await api.rallyStandingsInput('winter-3'),
      crews = event.entries.map((e: Any) => ({ driverId: e.driverId, carId: e.carId })),
      of = (f: (b: Any) => boolean) => sorted(every.filter(f));
    const mine = await api.rallyBests({ crews });
    assert.ok(mine.length > 0);
    assert.deepEqual(
      sorted(mine),
      of(b => crews.some((c: Any) => c.driverId === b.driverId && c.carId === b.carId))
    );
    assert.deepEqual(sorted(await api.rallyBests({ crews: crews.slice(0, 1) })), of(b => b.driverId === crews[0].driverId && b.carId === crews[0].carId)); // prettier-ignore
    assert.deepEqual(await api.rallyBests({ crews: [] }), []);
    assert.deepEqual(await api.rallyBests({ crews: [{ driverId: crews[0].driverId, carId: 'none' }] }), []);
    const counts = await api.rallyCounts(),
      sum = (key: string, id: string) => every.filter((b: Any) => b[key] === id).reduce((a: number, b: Any) => a + b.runs, 0);
    for (const [list, key] of [
      ['drivers', 'driverId'],
      ['cars', 'carId'],
      ['stages', 'stageId']
    ]) {
      assert.deepEqual(Object.keys(counts[list]).sort(), [...new Set(every.map((b: Any) => b[key]))].sort());
      for (const [id, n] of Object.entries(counts[list]) as [string, Any][]) assert.equal(n.runs, sum(key, id), `${list} ${id}`);
    }
    // under a driver in Find: the first six, in the same order as they were
    const d = crews[0].driverId,
      lines = Find.lines('driver', await api.rallyBests({ driverId: d }));
    assert.deepEqual(
      lines,
      Find.lines(
        'driver',
        every.filter((b: Any) => b.driverId === d)
      )
    );
    assert.ok(lines.length > 1 && lines.length <= 6);
  });
});

test('the storage refuses a request it does not know', () => {
  for (const crews of ['x', [{ driverId: 'a' }], [null], Array(1001).fill({ driverId: 'a', carId: 'b' })])
    assert.throws(() => Read.request('bests', [{ crews }]), { code: 'RALLY_INVALID' });
  assert.throws(() => Read.request('counts', [{ all: true }]), { code: 'RALLY_INVALID' });
  assert.deepEqual(Read.request('counts', []), { kind: 'counts', o: {} });
});

test('Home asks for the crews of its rally, or the driver who practises on one stage, and again only when a result changed', () => {
  const entries = [{ entryId: 'e1', driverId: 'a', carId: 'c1', driverName: 'Anna' }],
    sc = (results: Any[], more: Any = {}) => ({ event: { entries: [{ ...entries[0], ...more }] }, results }),
    r = { runId: 'e1@1', status: 'ok', measuredUs: 41e6, accepted: true, penalties: [], notes: [] };
  assert.deepEqual(F.bestsWanted({ mode: 'night', scene: sc([]), practice: null }), { crews: [{ driverId: 'a', carId: 'c1' }] });
  assert.deepEqual(F.bestsWanted({ mode: 'practice', scene: sc([]), practice: { driverId: 'b', carId: 'c', stageId: 's' } }), { driverId: 'b', stageId: 's' }); // prettier-ignore
  assert.equal(F.bestsWanted({ mode: 'practice', scene: null, practice: null }), null);
  assert.equal(F.bestsWanted({ mode: 'none', scene: null, practice: null }), null);
  const key = F.resultsKey(sc([r]));
  assert.equal(F.resultsKey(sc([{ ...r }, { runId: 'e1@2', status: null, measuredUs: null }])), key, 'a car that only drives');
  for (const other of [sc([]), sc([{ ...r, measuredUs: 40e6 }]), sc([{ ...r, status: 'EXC' }]), sc([{ ...r, penalties: [{ kind: 'jump' }] }]), sc([r], { carId: 'c2' })]) assert.notEqual(F.resultsKey(other), key); // prettier-ignore
});

test('no page reads all best times', () => {
  const dir = path.join(__dirname, '..', 'renderer'),
    files = (fs.readdirSync(dir, { recursive: true }) as string[]).filter(f => /\.(ts|js)$/.test(f));
  assert.ok(files.length > 100);
  for (const f of files) assert.doesNotMatch(fs.readFileSync(path.join(dir, f), 'utf8'), /rallyBests(\?\.)?\(\s*(\{\s*\})?\s*\)/, f);
});
export type {};

test('the best times from before a rally: its own runs are left out, also when they are faster (the personal bests of a live screen)', async () => {
  await club('final', async (api: Any) => {
    const event = night('n1'),
      { driverId } = event.entries.find((e: Any) => e.entryId === 'e1'),
      HallBook = require('../renderer/hall/hallbook.js'),
      best = async (except?: string) => HallBook.bestsOf(event, await api.rallyBests({ driverId, ...(except ? { except } : {}) }))[`${driverId}|${STAGE}`]; // prettier-ignore
    await api.command('rallyEventSave', { event: { ...event, id: 'n0' }, saveKey: 'n0' });
    await api.command('rallyRunSave', { eventId: 'n0', run: runOf('e1', 21, DAY - 864e5), saveKey: 'a' });
    await api.command('rallyEventSave', { event, saveKey: 'n1' });
    await api.command('rallyRunSave', { eventId: 'n1', run: runOf('e1', 20.5, DAY), saveKey: 'b' });
    assert.equal(await best(), 20.5e6);
    assert.equal(await best('n1'), 21e6);
  });
});
