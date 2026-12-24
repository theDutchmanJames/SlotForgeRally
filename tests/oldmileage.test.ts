'use strict';
// The laps of the lap races of an older version: nothing reads or writes them any more, but they count for the mileage of their car for good
// (sqlite-car-statistics.ts, docs/WP10-REMOVAL.md step F). The sum is kept when a stage goes, survives a failed write and a missing table, and moves along
// from JSON to SQLite and with a backup.
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const Database = require('../main/db'),
  Car = require('../main/sqlite-car-statistics'),
  Stats = require('../main/car-statistics'),
  { migrateCopy } = require('../main/sqlite-migration'),
  { forkCopy, WorkingStore } = require('../main/sqlite-working');
type Any = any; // the store and the records of an older version

function fixture(t: import('node:test').TestContext) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rally-old-mileage-')),
    db: Any = new Database(path.join(dir, 'source.json'));
  db.data.tracks = [0, 1, 2].map(i => ({ id: 't' + i, name: 'Stage ' + i, length: 20 + i, lanes: 2 }));
  db.data.tracks[0].laneLengths = [22.13, 23.57];
  db.data.slotcars = [
    { id: 'c', model: 'Car', serviceDate: '2026-10-03' },
    { id: 'other', model: 'Other' },
    { id: 'empty', model: 'Unused' }
  ];
  db.data.sessions = Array.from({ length: 27 }, (_, i) => ({ id: 's' + i, date: '2026-10-04', trackId: 't0' }));
  // every kind of lap: of no race, on a stage that is gone, without a time, out of order, not counted
  db.data.laps = Array.from({ length: 1503 }, (_, i) => ({
    id: 'l' + i,
    carId: i % 5 === 0 ? 'other' : 'c',
    trackId: i % 7 === 0 ? 'deleted' : 't' + (i % 3),
    sessionId: i % 31 === 0 ? undefined : 's' + (i % 27),
    time: i % 19 === 0 ? 'Infinity' : 4000 + (i % 123),
    lane: (i % 2) + 1,
    date: i % 3 === 0 || i % 31 === 0 ? '2026-10-02' : undefined,
    invalid: i % 17 === 0,
    tooSlow: i % 23 === 0,
    late: i % 29 === 0
  }));
  db.saveNow();
  const copy = path.join(dir, 'copy'),
    work = path.join(dir, 'work');
  migrateCopy({ source: db.file, destination: copy });
  forkCopy(copy, work);
  const f = { dir, db, work, store: new WorkingStore(work) as Any };
  t.after(async () => {
    f.store.close();
    await db.writesIdle();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return f;
}
const round = (v: unknown) => JSON.parse(JSON.stringify(v, (_k, x) => (typeof x === 'number' ? Math.round(x * 1e7) / 1e7 : x)));
const same = (a: unknown, b: unknown, what?: string) => assert.deepEqual(round(a), round(b), what);
const update = (s: Any, entity: string, id: string, patch: Any) =>
  s.command({ id: `edit-${entity}-${id}-${s.revision(entity, id)}`, type: 'updateRecord', entity, recordId: id, expectedRevision: s.revision(entity, id), patch }); // prettier-ignore

test('the mileage from the lap races is the same in JSON and SQLite, and a read never looks at a lap', (t: import('node:test').TestContext) => {
  const { db, store } = fixture(t);
  for (const id of ['c', 'other', 'empty']) same(store.carStatistics(id), Stats.jsonCar(db, id), id);
  assert.equal(store.carStatistics('missing'), null);
  assert.equal(store.carStatistics(undefined), null);
  assert.deepEqual(store.carStatistics('empty').mileage, { laps: 0, distance: 0 });
  const c = store.carStatistics('c');
  assert.ok(c.mileage.laps > 900 && c.mileage.distance > 15000, 'a real sum');
  assert.ok(c.mileageSince.laps > 0 && c.mileageSince.laps < c.mileage.laps, 'the laps before the service are apart');
  const statement = store.statement.bind(store);
  store.statement = (sql: string) => {
    assert.doesNotMatch(sql, /car_stat_laps|car_stat_parts|lap_index|f\.json/);
    return statement(sql);
  };
  same(store.carStatistics('c'), c);
  store.statement = statement;
});

test('the mileage stays when a stage is changed or deleted; only a service starts the count since the service again', (t: import('node:test').TestContext) => {
  const { store } = fixture(t),
    before = store.carStatistics('c');
  update(store, 'tracks', 't0', { length: 500, laneLengths: [500, 500] });
  store.command({ id: 'gone', type: 'removeRecord', entity: 'tracks', recordId: 't1', expectedRevision: store.revision('tracks', 't1') });
  same(store.carStatistics('c'), before, 'the laps were driven on the stage as it was');
  store.clock = () => Date.parse('2026-11-03');
  store.command({ id: 'service', type: 'resetService', carId: 'c', expectedRevision: store.revision('slotcars', 'c') });
  const after = store.carStatistics('c');
  same(after.mileage, before.mileage, 'also after the service, with a stage gone');
  assert.deepEqual(after.mileageSince, { laps: 0, distance: 0 });
  assert.equal(after.sessions, before.sessions);
});

test('a write that fails takes the statistics of the car back with it', (t: import('node:test').TestContext) => {
  const { db, store } = fixture(t),
    before = store.carStatistics('c'),
    source = fs.readFileSync(db.file);
  store.db.exec("CREATE TRIGGER fail BEFORE UPDATE ON car_stat_totals BEGIN SELECT RAISE(ABORT,'injected'); END");
  const command = { id: 'service', type: 'resetService', carId: 'c', expectedRevision: 0 };
  assert.throws(() => store.command(command), /injected/);
  assert.deepEqual(store.carStatistics('c'), before);
  assert.equal(store.receipt(command.id), null);
  assert.equal(store.revision('slotcars', 'c'), 0);
  store.db.exec('DROP TRIGGER fail');
  store.command(command);
  assert.equal(store.carStatistics('c').mileageSince.laps, 0);
  assert.deepEqual(fs.readFileSync(db.file), source, 'the older file is not written');
});

test('sums that are missing or old are made again on opening, and nothing else changes', (t: import('node:test').TestContext) => {
  const f = fixture(t),
    before = f.store.carStatistics('c');
  const kept = () =>
    ['records', 'fields', 'revisions', 'command_receipts', 'changes'].map(n => f.store.statement('SELECT * FROM ' + n).all());
  const all = kept();
  const open = () => {
    f.store.close();
    f.store = new WorkingStore(f.work);
  };
  for (const name of ['car_stat_totals', 'car_stat_parts', 'car_stat_laps', 'car_stat_refs']) {
    f.store.db.exec('DROP TABLE ' + name);
    open();
    same(f.store.carStatistics('c'), before, name);
    assert.deepEqual(kept(), all, name);
  }
  f.store.db.exec("UPDATE car_stat_totals SET summary='{}'; UPDATE info SET value='-1' WHERE key='carStatisticsSequence'");
  open();
  same(f.store.carStatistics('c'), before, 'an older version wrote to the file');
  // an upgrade that breaks off leaves the sums that were there
  f.store.db.exec("DELETE FROM info WHERE key='carStatisticsVersion'");
  const statement = f.store.statement.bind(f.store);
  f.store.statement = (sql: string) => {
    if (sql.startsWith('INSERT INTO car_stat_parts')) throw Error('broken off');
    return statement(sql);
  };
  assert.throws(() => Car.upgrade(f.store), /broken off/);
  f.store.statement = statement;
  same(f.store.carStatistics('c'), before);
});

test('a backup of the database keeps the mileage, also of a stage that was deleted before it', (t: import('node:test').TestContext) => {
  const { store, dir } = fixture(t),
    before = store.carStatistics('c');
  store.command({ id: 'gone', type: 'removeRecord', entity: 'tracks', recordId: 't1', expectedRevision: store.revision('tracks', 't1') });
  store.backupSnapshot(path.join(dir, 'backup'));
  require('../main/sqlite-bulk').restore(path.join(dir, 'backup'), path.join(dir, 'restored'));
  const restored: Any = new WorkingStore(path.join(dir, 'restored'));
  try {
    same(restored.carStatistics('c'), before);
    assert.equal(restored.statement("SELECT count(*) n FROM records WHERE entity='laps'").get().n, 1503, 'the laps themselves are in it');
  } finally {
    restored.close();
  }
});

// ---- a whole profile that an earlier build made, with lap races and rallies (tests/fixtures/olddb): opened by the app
const O = require('./fixtures/olddb/olddb.ts');
const driven = async (app: Any) => {
  const out: Any = {};
  for (const c of await app.records.list('slotcars')) {
    const { mileage, lastDriven, sessions } = await app.client.carStatistics(c.id);
    out[c.id] = { mileage, lastDriven, sessions };
  }
  return out;
};
const before = Object.fromEntries(
  Object.entries<Any>(O.read('answers').cars).map(([id, { mileage, lastDriven, sessions }]) => [id, { mileage, lastDriven, sessions }])
);
const lapRows = (file: string) => {
  const now = O.records(file);
  return [now.sessions, now.laps];
};

test('an old profile keeps its races and laps, and every car its mileage: at the first start, at the second, and in both kinds of backup', async (t: import('node:test').TestContext) => {
  const profile = O.unpack(t, 'profile'),
    dir = O.folder(t),
    old = lapRows(O.fileOf(profile));
  assert.deepEqual([old[0].length, old[1].length], [2, 20]);
  for (let start = 1; start <= 3; start++) await O.use(profile, async (app: Any) => same(await driven(app), before, 'start ' + start));
  assert.deepEqual(lapRows(O.fileOf(profile)), old, 'the rows are as they were');
  await O.use(profile, async (app: Any) => {
    await app.bulk.backup(path.join(dir, 'backup.json'), {});
    await app.client.backupSnapshot(path.join(dir, 'native'));
  });
  const { data } = JSON.parse(fs.readFileSync(path.join(dir, 'backup.json'), 'utf8'));
  assert.deepEqual([data.sessions, data.laps], old, 'the backup file has them');
  assert.deepEqual(lapRows(path.join(dir, 'native', 'snapshot.sqlite')), old, 'the backup of the database has them');
});

for (const kind of ['native', 'json'])
  test(`a backup made before the lap race was taken out (${kind}) is restored: the same mileage, races and laps`, async (t: import('node:test').TestContext) => {
    const Activation = require('../main/storage-activation'),
      profile = O.unpack(t, 'profile'),
      dir = O.folder(t),
      old = lapRows(O.fileOf(profile));
    // what is there now is something else
    await O.use(profile, async (app: Any) => {
      for (const c of await app.records.list('slotcars')) await app.records.update('slotcars', c.id, { serviceDate: '2030-01-01' });
    });
    if (kind === 'native') {
      const files = O.read('native');
      for (const name of Object.keys(files)) fs.writeFileSync(path.join(dir, name), Buffer.from(files[name], 'base64'));
      await Activation.requestNativeRestore(profile, dir);
    } else {
      const file = path.join(dir, 'backup.json');
      fs.writeFileSync(file, O.packed('backup'));
      await Activation.requestRestore(profile, file, await Activation.digest(file));
    }
    for (let start = 1; start <= 2; start++) await O.use(profile, async (app: Any) => same(await driven(app), before, 'start ' + start));
    assert.deepEqual(lapRows(O.fileOf(profile)), old);
    await O.use(profile, async (app: Any) => assert.notEqual((await app.records.list('slotcars'))[0].serviceDate, '2030-01-01'));
  });

// (an earlier build knew version 1 of the sums only: with another number it throws them away and makes its own from the laps, with the deslots and laps
// per track in them. Without that number it took the sums of this build for its own, and could not show a car after a service.)
test('to an earlier build and back: it cannot take these sums for its own, and what it leaves is read here', async (t: import('node:test').TestContext) => {
  const { DatabaseSync } = require('node:sqlite'),
    profile = O.unpack(t, 'profile'),
    file = O.fileOf(profile),
    TABLES = ['car_stat_laps', 'car_stat_parts', 'car_stat_refs', 'car_stat_totals'];
  const sql = <T>(use: (db: Any) => T): T => {
    const db = new DatabaseSync(file);
    try {
      return use(db);
    } finally {
      db.close();
    }
  };
  const version = () => sql(db => db.prepare("SELECT value FROM info WHERE key='carStatisticsVersion'").get().value);
  // what the earlier build made itself: the profile as it left it
  const theirs: Any = sql(db => Object.fromEntries(TABLES.map(n => [n, db.prepare('SELECT * FROM ' + n).all()])));
  assert.equal(version(), '1');
  assert.ok('tracks' in JSON.parse(theirs.car_stat_totals[0].summary), 'its sums have more in them');
  const car = theirs.car_stat_totals[0].carId;
  for (let round = 1; round <= 2; round++) {
    await O.use(profile, async (app: Any) => same(await driven(app), before, `here, round ${round}`));
    assert.notEqual(version(), '1', 'the earlier build makes its own sums');
    sql(db => {
      for (const n of TABLES) {
        db.exec('DELETE FROM ' + n);
        for (const row of theirs[n]) db.prepare(`INSERT INTO ${n} VALUES(${Object.keys(row).map(() => '?').join()})`).run(...Object.values(row)); // prettier-ignore
      }
      db.exec(
        "UPDATE info SET value='1' WHERE key='carStatisticsVersion'; UPDATE info SET value=(SELECT coalesce(max(sequence),0) FROM changes) WHERE key='carStatisticsSequence'"
      );
    });
  }
  await O.use(profile, async (app: Any) => {
    same(await driven(app), before, 'back here');
    await app.records.update('slotcars', car, { serviceDate: '2030-01-01T00:00:00.000Z' });
    const now = await app.client.carStatistics(car);
    same(now.mileage, before[car].mileage, 'also after a service');
    assert.equal(now.mileageSince.laps, 0);
  });
  await O.use(profile, async (app: Any) => same(await driven(app), before, 'and at the next start'));
  assert.notEqual(version(), '1', 'a sum with a service of this build is never taken for one of the earlier build');
});
