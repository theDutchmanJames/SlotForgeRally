'use strict';
// A database of an earlier 0.1 build (commit f7379bd, the last one with the lap race) is opened by this version. Every rally, run, correction, car, driver,
// stage, picture and setting is still there with the same values, and the rows of the lap race stay in the file or are named, also when this version has no
// page for them (docs/WP10-REMOVAL.md, step F). The files are made by the code of that build: tools/old-database.cts.
const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');
const O = require('./fixtures/olddb/olddb.ts'),
  schema = require('../main/schema'),
  Activation = require('../main/storage-activation');
type Any = any; // records and rally data of the older build
type Ctx = import('node:test').TestContext;
const { LAP, plain } = O,
  answers = O.read('answers'),
  backup = O.read('backup'),
  rest = Object.keys(backup.data).filter(e => Array.isArray(backup.data[e]) && !LAP.includes(e));

// The tables that hold what was put in. (The others are worked out from these, sqlite-*.ts.)
const RALLY = ['rally_events', 'rally_runs', 'rally_attempts', 'rally_crossings', 'rally_corrections', 'rally_audit', 'rally_records', 'rally_service', 'rally_checkpoints'], // prettier-ignore
  SOURCE = ['roots', 'records', 'fields', 'assets', 'media_blobs', 'asset_refs', 'session_finalizations', ...RALLY];
const names = (file: string): string[] => O.table(file, 'sqlite_master', 'name,type').filter((r: Any) => r.type === 'table').map((r: Any) => r.name); // prettier-ignore
const rows = (file: string, tables = SOURCE) => Object.fromEntries(tables.map(t => [t, O.table(file, t).map((r: Any) => JSON.stringify(r)).sort()])); // prettier-ignore
/** (how often a record was saved, and when, start again in a restored database) */
const steady = (v: Any): Any => JSON.parse(JSON.stringify(v, (k, x) => (['revision', 'createdAt', 'updatedAt'].includes(k) ? undefined : x))); // prettier-ignore

/** what is in `now` of the older answer: a value that is new in this version is left out, lists stay whole */
const shared = (now: Any, old: Any): Any =>
  Array.isArray(now) && Array.isArray(old)
    ? now.map((x, i) => shared(x, old[i]))
    : now && old && typeof now === 'object' && typeof old === 'object'
      ? Object.fromEntries(Object.keys(now).filter(k => k in old).map(k => [k, shared(now[k], old[k])])) // prettier-ignore
      : now;
const holds = (now: Any, old: Any, what: string) => assert.deepEqual(shared(now, old), old, what);

/** the pages read what the older build read */
async function same(app: Any, clean = plain) {
  for (const { ask, answer } of answers.rally) holds(clean(await app.rally.read(...ask)), clean(answer), 'rally ' + JSON.stringify(ask)); // prettier-ignore
  for (const entity of rest.filter(e => schema[e]))
    for (const row of answers.lists[entity]) holds(plain(await app.records.get(entity, row.id)), row, `${entity} ${row.id}`);
  const settings = plain(app.lifecycle.settings());
  for (const [key, value] of Object.entries(answers.settings)) assert.deepEqual(settings[key], value, 'the setting ' + key);
}
/** what is left of the statistics of a car: the wins, deslots and laps per track of the lap races are not worked out any more (tests/oldmileage.test.ts) */
const drove = ({ mileage, mileageSince, lastDriven, sessions }: Any) => ({ mileage, mileageSince, lastDriven, sessions });
/** the database file holds every record of the older one, the lap race too */
function whole(file: string) {
  const now = O.records(file);
  O.kept(now, backup.data, 'the rallies and the club', rest);
  O.kept(now, backup.data, 'the rows of the lap race', LAP);
  assert.deepEqual(now['@meta'].customFields, backup.data.customFields);
  assert.deepEqual(now['@meta'].raceResume, backup.data.raceResume, 'the lap race that was open');
  return now;
}

test('the old database has a row of everything: a check of the fixture itself', () => {
  assert.equal(answers.made, 'ae2413e'); // (its number when the database was made; the history was written again on 2026-12-24 and it is f7379bd now)
  for (const entity of LAP) assert.ok(backup.data[entity].length, entity);
  assert.deepEqual([backup.data.sessions.length, backup.data.laps.length], [2, 20]);
  for (const entity of [
    'tracks',
    'slotcars',
    'drivers',
    'teams',
    'raceclasses',
    'championships',
    'layouts',
    'events',
    'imagesets',
    'audiosets'
  ])
    assert.ok(backup.data[entity].length, entity);
  assert.deepEqual(backup.rally.events.slice(0, 4).map((e: Any) => [e.event.id, e.runs.length]), [['winter-1', 3], ['winter-2', 12], ['winter-3', 30], ['home-1', 2]]); // prettier-ignore
  const kinds = backup.rally.events[2].runs.flatMap((x: Any) => x.run.corrections.map((c: Any) => c.kind));
  assert.ok(kinds.includes('penalty') && kinds.includes('setStatus'));
  const pictures = JSON.stringify(backup.data).match(/data:(image|audio)\//g);
  assert.ok(pictures!.length >= 10, 'photos');
  assert.ok(
    backup.data.layouts[0].widgets.some((w: Any) => w.type === 'racechart'),
    'a widget of the lap race'
  );
});

test('an old database opens: every rally, run, correction, car, driver, picture and setting has the same values', async (t: Ctx) => {
  const profile = O.unpack(t, 'profile'),
    before = rows(O.fileOf(profile)),
    tables = names(O.fileOf(profile));
  await O.use(profile, async (app: Any) => {
    await same(app);
    const lapCars = new Set(backup.data.laps.map((l: Any) => l.carId));
    for (const c of backup.data.slotcars.filter((x: Any) => !lapCars.has(x.id)))
      holds(plain(await app.client.carStatistics(c.id)), drove(answers.cars[c.id]), 'what this car drove: ' + c.id);
  });
  whole(O.fileOf(profile));
  const after = rows(O.fileOf(profile));
  for (const t of SOURCE) assert.deepEqual(before[t].filter((r: string) => !after[t].includes(r)), [], `rows of ${t} are lost or changed`); // prettier-ignore
  assert.deepEqual(tables.filter(t => !names(O.fileOf(profile)).includes(t)), [], 'no table is dropped'); // prettier-ignore
});

test('an old database is opened twice, with a change between: only the change is new', async (t: Ctx) => {
  const profile = O.unpack(t, 'profile'),
    driver = backup.data.drivers[0].id,
    run = backup.rally.events[2].runs.find((r: Any) => r.run.corrections.length === 1 && r.run.status === 'ok').run.runId;
  await O.use(profile, async (app: Any) => {
    await app.records.update('drivers', driver, { name: 'New name' });
    await app.lifecycle.updateSettings({ appName: 'New club' });
    const r = await app.rally.write('rallyCorrectionAdd', 'save', { saveKey: 'now', eventId: 'winter-3', runId: run, input: { kind: 'penalty', value: { sec: 5 }, reason: 'jumped' }, by: 'Director', wall: 1893456000000 }); // prettier-ignore
    assert.equal(r.ok, true, r.error);
  });
  const file = O.fileOf(profile),
    first = rows(file);
  await O.use(profile, async () => {});
  await O.use(profile, async (app: Any) => {
    assert.equal((await app.records.get('drivers', driver)).name, 'New name');
    assert.equal(app.lifecycle.settings().appName, 'New club');
  });
  assert.equal(O.fileOf(profile), file, 'the same database');
  assert.deepEqual(rows(file), first, 'opening it changes nothing');
  const now = O.records(file);
  O.kept(now, { ...backup.data, drivers: backup.data.drivers.slice(1) }, 'everything else', [...rest, ...LAP]);
  const count = (tables: Any) => RALLY.map(t => [t, tables[t].length]),
    old = rows(O.fileOf(O.unpack(t, 'profile')));
  assert.deepEqual(
    count(first),
    RALLY.map(t => [t, old[t].length + (t === 'rally_corrections' || t === 'rally_audit' ? 1 : 0)])
  );
});

/** puts a backup file back as the app does: it opens a new database with it at the next start */
async function restored(t: Ctx, bytes: Buffer): Promise<string> {
  const profile = O.folder(t),
    file = path.join(O.folder(t), 'backup.json');
  fs.writeFileSync(file, bytes);
  const c = require('../main/backup').check(JSON.parse(bytes.toString('utf8')));
  assert.equal(c.ok, true, c.error);
  assert.deepEqual(c.rally, { events: 5, runs: 47 });
  await O.use(profile, async () => {});
  await Activation.requestRestore(profile, file, await Activation.digest(file));
  return profile;
}
test('a backup file of the old build is restored: everything is there, the lap race too', async (t: Ctx) => {
  const profile = await restored(t, O.packed('backup'));
  await O.use(profile, (app: Any) => same(app, steady));
  whole(O.fileOf(profile));
  await O.use(profile, (app: Any) => same(app, steady));
});

test('a backup that this version makes of an old database still has the lap race in it', async (t: Ctx) => {
  const profile = O.unpack(t, 'profile'),
    file = path.join(O.folder(t), 'new.json');
  await O.use(profile, (app: Any) => app.bulk.backup(file, { version: 'now' }));
  const bytes = fs.readFileSync(file),
    made = JSON.parse(bytes.toString('utf8'));
  O.kept(made.data, backup.data, 'the new backup', [...rest, ...LAP]);
  assert.deepEqual(steady(made.rally), steady(backup.rally));
  whole(O.fileOf(await restored(t, bytes).then(async p => (await O.use(p, async () => {}), p))));
});

test('an export file of the old build is imported: the rallies come in, and the lap race comes in or is named', async (t: Ctx) => {
  const profile = O.folder(t),
    bundle = O.read('export'),
    file = path.join(O.folder(t), 'export.json');
  fs.writeFileSync(file, JSON.stringify(bundle));
  const { seen, done } = await O.use(profile, async (app: Any) => {
    const seen = await app.client.inspectImport(file);
    return { seen, done: await app.bulk.importItems(bundle) };
  });
  const now = O.records(O.fileOf(profile)),
    said = JSON.stringify([seen, done]);
  // (they get new ids: compared are the names and the pictures. Export never had the logos of the car makes: they are not in the file.)
  const shown = (list: Any[]) => list.map(r => [r.name || r.model, ...(JSON.stringify(r).match(/data:[^"]+/g) || [])].join('|')).sort(); // prettier-ignore
  for (const entity of rest.filter(e => bundle.items[e] && !['raceclasses', 'rulebooks'].includes(e)))
    assert.deepEqual(shown(now[entity] || []), shown(bundle.items[entity]), entity);
  const inFile = (rally: Any) => rally.events.flatMap((e: Any) => e.runs.map((r: Any) => [e.event.name, r.run.runId, r.run.corrections.map((c: Any) => [c.kind, c.value, c.reason]), r.run.status, r.run.attempts])).map((x: Any) => JSON.stringify(x)).sort(); // prettier-ignore
  const out = path.join(O.folder(t), 'after.json');
  await O.use(profile, (app: Any) => app.bulk.backup(out, {}));
  assert.deepEqual(inFile(JSON.parse(fs.readFileSync(out, 'utf8')).rally), inFile(bundle.rally));
  const silent = LAP.filter((e: string) => (now[e] || []).length < bundle.items[e].length && !said.includes(`"${e}"`));
  assert.deepEqual(silent, [], 'left out without a word');
});

test('a JSON database of the old build opens, is saved and moves to SQLite with everything in it', async (t: Ctx) => {
  const profile = O.unpack(t, 'json'),
    file = path.join(profile, 'slotforge-rally.json'),
    Database = require('../main/db');
  for (let n = 0; n < 2; n++) {
    const db = new Database(file);
    db.saveNow();
    await db.writesIdle();
    O.kept(JSON.parse(fs.readFileSync(file, 'utf8')), backup.data, 'opened ' + (n + 1), [...rest, ...LAP]);
    for (const [key, value] of Object.entries(answers.settings)) assert.deepEqual(db.getSettings()[key], value, 'the setting ' + key);
  }
  Activation.request(profile);
  await O.use(profile, async (app: Any) => {
    const settings = app.lifecycle.settings();
    for (const [key, value] of Object.entries(answers.settings)) assert.deepEqual(settings[key], value, 'the setting ' + key);
  });
  O.kept(O.records(O.fileOf(profile)), backup.data, 'in SQLite', [...rest, ...LAP]);
});
