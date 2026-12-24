'use strict';
// (2.4) Merging a duplicate driver into the driver that is kept (db.mergeDrivers, record-cascades.merge).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const Database = require('../main/db');
const Repository = require('../main/data-repository');

/** The SQLite working store (sqlite-working.js WorkingStore), as far as rows() reads it. */
interface MergeTestStore {
  statement(sql: string): { all(...params: unknown[]): { id: string }[] };
  get(table: string, id: string, raw: boolean): { value: unknown };
}
/** The IPC handler of db:merge-drivers that main.js registers. */
type MergeTestHandler = (event: unknown, from: string, into: string) => unknown;
const seed = () => ({
  drivers: [
    { id: 'anna', name: 'Anna', custom: {} },
    { id: 'dup', name: 'Anna A.', custom: {} },
    { id: 'bob', name: 'Bob', custom: {} }
  ],
  slotcars: [{ id: 'car1', name: 'Car', lapsDriven: 3, lapsSinceService: 3, custom: {} }],
  sessions: [
    {
      id: 's1',
      date: '2026-01-01',
      standings: [
        { pos: 1, driverId: 'dup', driverName: 'Anna A.', carId: 'car1' },
        { pos: 2, driverId: 'bob', driverName: 'Bob', carId: 'car1' }
      ]
    },
    { id: 's2', date: '2026-01-02', standings: [{ pos: 1, driverId: 'bob', carId: 'car1' }] }
  ],
  laps: [
    { id: 'l1', sessionId: 's1', driverId: 'dup', carId: 'car1', time: 5 },
    { id: 'l2', sessionId: 's1', driverId: 'dup', carId: 'car1', time: 6, driverName: 'Anna A.' },
    { id: 'l3', sessionId: 's2', driverId: 'bob', carId: 'car1', time: 7 }
  ],
  teams: [
    { id: 't1', name: 'Both', drivers: ['anna', 'dup', 'bob'], custom: {} },
    { id: 't2', name: 'Dup only', drivers: ['dup'], custom: {} }
  ],
  championships: [
    { id: 'c1', name: 'Both', roster: [{ driver: 'anna', team: 't1' }, { driver: 'dup', team: 't2' }], custom: {} },
    { id: 'c2', name: 'Dup only', roster: [{ driver: 'dup', team: 't2' }], custom: {} }
  ]
});

function fixture(t: import('node:test').TestContext) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'timing-merge-'));
  const file = path.join(dir, 'database.json');
  fs.writeFileSync(file, JSON.stringify(seed()));
  const db = new Database(file);
  t.after(async () => {
    await db.writesIdle();
    // This exact directory was created above, never derived from application data.
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return db;
}
const snapshot = (db: { data: unknown }) => JSON.stringify(db.data);

test('the kept driver takes over all of the duplicate and the duplicate is removed', async (t: import('node:test').TestContext) => {
  const db = fixture(t);
  const result = await new Repository(db).mergeDrivers('dup', 'anna');
  assert.deepEqual(result, { merged: true, fromId: 'dup', intoId: 'anna' });
  for (const d of [db, new Database(db.file)]) {
    assert.deepEqual([d.data.sessions, d.data.laps], [seed().sessions, seed().laps], 'the lap races of an older version stay as they were');
    const [t1, t2] = d.list('teams');
    assert.deepEqual(t1.drivers, ['anna', 'bob'], 'team without duplicate');
    assert.deepEqual(t2.drivers, ['anna']);
    const [c1, c2] = d.list('championships');
    assert.deepEqual(c1.roster, [{ driver: 'anna', team: 't1' }], 'roster dedupe keeps the kept driver entry');
    assert.deepEqual(c2.roster, [{ driver: 'anna', team: 't2' }]);
    assert.deepEqual(d.list('drivers').map((r: SF.Driver) => r.id), ['anna', 'bob'], 'duplicate removed');
    assert.equal(d.list('slotcars')[0].lapsDriven, 3, 'car lap counters unchanged');
  }
});

test('invalid merges throw clear errors and change nothing', async (t: import('node:test').TestContext) => {
  const db = fixture(t),
    before = snapshot(db);
  assert.throws(() => db.mergeDrivers('anna', 'anna'), /cannot be merged into itself/);
  assert.throws(() => db.mergeDrivers('missing', 'anna'), /driver to merge was not found/);
  assert.throws(() => db.mergeDrivers('dup', 'missing'), /driver to keep was not found/);
  assert.throws(() => db.mergeDrivers('', 'anna'), /Choose two drivers/);
  await assert.rejects(new Repository(db).mergeDrivers('dup', 'dup'), /itself/);
  assert.equal(snapshot(db), before);
  assert.equal(new Database(db.file).list('drivers').length, 3);
});

test('a merge that fails half-way leaves nothing half-done', async (t: import('node:test').TestContext) => {
  const db = fixture(t),
    before = snapshot(db);
  Object.freeze(db.data.championships[1].roster[0]); // (the roster change throws after the teams were changed)
  assert.throws(() => db.mergeDrivers('dup', 'anna'), TypeError);
  assert.equal(snapshot(db), before);
});

test('a merge whose write fails is taken back', async (t: import('node:test').TestContext) => {
  const db = fixture(t),
    before = snapshot(db),
    commit = db.commit;
  db.commit = () => {
    throw new Error('disk full');
  };
  assert.throws(() => db.mergeDrivers('dup', 'anna'), /disk full/);
  db.commit = commit;
  assert.equal(snapshot(db), before);
});

test('the IPC handler merges when the backend can and says unsupported when it cannot', async () => {
  const source = fs.readFileSync(path.join(__dirname, '../main/main.js'), 'utf8');
  const start = source.indexOf("ipcMain.handle('db:merge-drivers'");
  assert.ok(start > 0);
  const guard = require('../main/rally-guard').createRallyGuard({ awakeOn: () => false, keepAwake: () => () => {} });
  const handlerOf = (records: object): MergeTestHandler | undefined => {
    let fn: MergeTestHandler | undefined;
    const chunk = source.slice(start, source.indexOf('\n  );', start) + 5);
    new Function('ipcMain', 'records', 'rallyGuard', chunk)({ handle: (_n: string, f: MergeTestHandler) => (fn = f) }, records, guard);
    return fn;
  };
  assert.deepEqual(await handlerOf({ mergeDrivers: (a: string, b: string) => ({ merged: true, a, b }) })!(null, 'x', 'y'), { merged: true, a: 'x', b: 'y' });
  assert.deepEqual(handlerOf({})!(null, 'x', 'y'), {
    unsupported: true,
    reason: 'Merging drivers needs the standard database. It is not available with SQLite storage yet.'
  });
  // while a rally is open its hall has the drivers in memory, and would save the merged one again
  let asked = 0;
  const merge = handlerOf({ mergeDrivers: () => ++asked })!;
  guard.set({ eventId: 'n1', name: 'Club night', cars: [] });
  const no = merge(null, 'x', 'y') as { unsupported: boolean; reason: string };
  assert.equal(no.unsupported, true);
  assert.match(no.reason, /"Club night" is open\. Close the rally first .* before you merge drivers\./);
  assert.equal(asked, 0);
  guard.set(null);
  assert.equal(merge(null, 'x', 'y'), 1);
  assert.match(fs.readFileSync(path.join(__dirname, '../main/preload.js'), 'utf8'), /mergeDrivers: \(from, into\) => call\('db:merge-drivers', from, into\)/);
});

// ---- SQLite: the same rules as a storage command (sqlite-records.mergeDrivers), through SqliteAppRepository ----
function sqliteFixture(t: import('node:test').TestContext) {
  const { migrateCopy } = require('../main/sqlite-migration');
  const { WorkingStore, forkCopy } = require('../main/sqlite-working');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'timing-merge-sqlite-')),
    file = path.join(dir, 'source.json'),
    copy = path.join(dir, 'copy'),
    work = path.join(dir, 'work');
  const source: ReturnType<typeof seed> & { tracks?: { id: string; name: string }[] } = seed();
  source.tracks = [{ id: 'tr', name: 'Track' }];
  source.laps = source.laps.map(l => ({ ...l, trackId: 'tr', lane: 1, lapNumber: 1, valid: true, time: l.time * 1000 }));
  fs.writeFileSync(file, JSON.stringify(source));
  migrateCopy({ source: file, destination: copy });
  forkCopy(copy, work);
  const store = new WorkingStore(work);
  t.after(() => {
    store.close();
    // This exact directory was created above, never derived from application data.
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return store;
}
const rows = <T = unknown>(s: MergeTestStore, table: string) =>
  s
    .statement('SELECT id FROM records WHERE entity=? ORDER BY ordinal')
    .all(table)
    .map(r => s.get(table, r.id, true).value as T);

test('SQLite: the kept driver takes over all of the duplicate and the duplicate is removed', async (t: import('node:test').TestContext) => {
  const s = sqliteFixture(t),
    SqliteAppRepository = require('../main/sqlite-app-repository');
  const client = { snapshot: (e: string, id: string) => s.snapshot(e, id), command: (input: unknown) => s.command(input) };
  const repo = new SqliteAppRepository(client);
  const before = JSON.stringify([rows(s, 'sessions'), rows(s, 'laps')]);
  const result = await repo.mergeDrivers('dup', 'anna');
  assert.deepEqual(result, { merged: true, fromId: 'dup', intoId: 'anna' });
  assert.equal(JSON.stringify([rows(s, 'sessions'), rows(s, 'laps')]), before, 'the lap races of an older version stay as they were');
  assert.deepEqual(rows<SF.Team>(s, 'teams').map(r => r.drivers), [['anna', 'bob'], ['anna']], 'team without duplicate');
  assert.deepEqual(
    rows<SF.Championship>(s, 'championships').map(c => c.roster),
    [[{ driver: 'anna', team: 't1' }], [{ driver: 'anna', team: 't2' }]],
    'roster dedupe'
  );
  assert.deepEqual(rows<SF.Driver>(s, 'drivers').map(r => r.id), ['anna', 'bob'], 'duplicate removed');
  assert.equal(rows<SF.Slotcar>(s, 'slotcars')[0].lapsDriven, 3, 'car lap counters unchanged');
});

test('SQLite: invalid or stale merges throw and change nothing', async (t: import('node:test').TestContext) => {
  const s = sqliteFixture(t),
    SqliteAppRepository = require('../main/sqlite-app-repository');
  const repo = new SqliteAppRepository({ snapshot: (e: string, id: string) => s.snapshot(e, id), command: (input: unknown) => s.command(input) });
  const state = () => JSON.stringify(['drivers', 'laps', 'sessions', 'teams', 'championships'].map(t => rows(s, t)));
  const before = state();
  await assert.rejects(repo.mergeDrivers('anna', 'anna'), /cannot be merged into itself/);
  await assert.rejects(repo.mergeDrivers('missing', 'anna'), /driver to merge was not found/);
  await assert.rejects(repo.mergeDrivers('dup', 'missing'), /driver to keep was not found/);
  assert.throws(
    () => s.command({ id: 'stale', type: 'mergeDrivers', fromId: 'dup', intoId: 'anna', expectedFromRevision: 5, expectedIntoRevision: 0 }),
    /version conflict/
  );
  assert.equal(state(), before);
  assert.deepEqual(s.statement("SELECT driverId FROM lap_index WHERE id='l1'").get().driverId, 'dup');
});
