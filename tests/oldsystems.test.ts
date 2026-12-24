'use strict';
// What happens to a database with rows of the lap race that this version has no page for any more (the last table of docs/WP10-REMOVAL.md): it opens, it is
// saved, it moves to SQLite and its backup is accepted. The rows stay, so an older version can still read them. Nothing here asks the schema for one of these
// entities: the test is the same before and after they are taken out. A real older file is in tests/olddatabase.test.ts.
const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');
const O = require('./fixtures/olddb/olddb.ts'),
  Activation = require('../main/storage-activation'),
  Backup = require('../main/backup'),
  Transfer = require('../main/transfer'),
  Database = require('../main/db');
type Any = any; // stored rows
type Ctx = import('node:test').TestContext;
const { LAP } = O;

/** one row of every entity of the lap race, and a setup that points to them */
const data = (): Any => ({
  version: 1,
  settings: { theme: 'dark', timingHw: 'keys', tyreStints: true, lastSetupId: 'setup' },
  customFields: { racesetups: [{ id: 'own1', label: 'Own', type: 'text' }] },
  tracks: [{ id: 'stage', name: 'Quarry', lanes: 2, length: 20, custom: {} }],
  drivers: [{ id: 'driver', name: 'Club guest', custom: {} }],
  slotcars: [{ id: 'car', model: 'Lap car', tyreCompound: 'soft', damageFactor: 1.2, failureFactor: 0.8, lapsDriven: 5, lapsSinceService: 5, custom: {} }], // prettier-ignore
  fuelrules: [{ id: 'fuel', name: 'Club fuel', tank: 90, perLap: 2, rate: 10, empty: 'retire', custom: {} }],
  penaltysystems: [{ id: 'penalty', name: 'Club penalties', ruleMode: 'custom', rules: [], custom: {} }],
  damagesystems: [{ id: 'damage', name: 'Club damage', levels: [], custom: {} }],
  tyrewearsystems: [{ id: 'tyres', name: 'Club tyres', unit: 'lap', warn: 30, custom: {} }],
  weathersystems: [{ id: 'weather', name: 'Club weather', rainFor: 7, custom: {} }],
  multiclasssystems: [{ id: 'multi', name: 'Two classes', classes: [], custom: {} }],
  virtualrivalsystems: [{ id: 'rival', name: 'Replay', recording: [{ time: 6500, lap: 1 }], custom: {} }],
  rotationsetups: [{ id: 'rotation', name: 'Two lanes', custom: {} }],
  racesetups: [{ id: 'setup', name: 'Club race', sessionType: 'race', track: 'stage', laps: 12, firstLap: 'skip', trackCallAction: 'yellowred', trackCallYellowPower: 'on', trackCallRedPower: 'on', fuelRules: 'fuel', penaltySystem: 'penalty', damageSystem: 'damage', tyreWear: 'tyres', weather: 'weather', multiClass: 'multi', rotation: 'rotation', custom: { own1: 'yes' } }], // prettier-ignore
  sessions: [{ id: 'race', saveKey: 'run-1', date: '2026-11-15T19:00:00.000Z', setupId: 'setup', trackId: 'stage', sessionType: 'race', standings: [{ pos: 1, driverId: 'driver', carId: 'car', laps: 1 }] }], // prettier-ignore
  laps: [
    { id: 'lap', sessionId: 'race', driverId: 'driver', carId: 'car', trackId: 'stage', lane: 1, lapNumber: 1, time: 6500, valid: true }
  ]
});
function database(t: Ctx, value: Any) {
  const profile = O.folder(t),
    file = path.join(profile, 'slotforge-rally.json');
  fs.writeFileSync(file, JSON.stringify(value));
  return { profile, file };
}
const inFile = (file: string) => JSON.parse(fs.readFileSync(file, 'utf8'));

test('the test has a row of every entity that goes', () => {
  for (const entity of LAP) assert.equal(data()[entity].length, 1, entity);
});

test('a JSON database with rows of the lap race opens and is saved, also twice: the rows stay', async (t: Ctx) => {
  const { file } = database(t, data());
  for (const name of ['First', 'Second']) {
    const db = new Database(file);
    db.update('drivers', 'driver', { name });
    await db.writesIdle();
    const now = inFile(file);
    O.kept(now, { ...data(), drivers: [] }, name, [...LAP, 'tracks', 'slotcars']);
    assert.equal(now.drivers[0].name, name);
    assert.deepEqual(now.customFields.racesetups, data().customFields.racesetups, 'the own fields of a race setup');
    assert.deepEqual(db.getSettings().timingHw, 'keys');
  }
});

test('it moves to SQLite, is changed and opened again there: the rows stay', async (t: Ctx) => {
  const { profile } = database(t, data());
  Activation.request(profile);
  await O.use(profile, (app: Any) => app.records.update('drivers', 'driver', { name: 'First' }));
  await O.use(profile, (app: Any) => app.records.add('drivers', { name: 'New' }));
  const now = O.records(O.fileOf(profile));
  O.kept(now, { ...data(), drivers: [] }, 'in SQLite', [...LAP, 'tracks', 'slotcars']);
  assert.deepEqual(now.drivers.map((d: Any) => d.name), ['First', 'New']); // prettier-ignore
  assert.deepEqual(now['@meta'].customFields.racesetups, data().customFields.racesetups);
});

// (H of docs/WP10-REMOVAL.md: the app no longer names these; the values are what an earlier version saved)
const SETTINGS = {
  driverGrid: { cols: 2, rows: 1, boards: [{ c: 1, r: 1, w: 1, h: 1, opt: {} }] },
  liveGrid: { cols: 1, rows: 1, boards: [{ c: 1, r: 1, w: 1, h: 1, opt: { from: 2 } }] },
  lastSetupId: 'setup',
  champTag: { champId: 'c', roundId: 'r', sessionId: 's', setupId: 'setup' },
  assignments: { setup: [{ driverId: 'driver', carId: 'car' }] },
  heatEdits: { setup: { key: 'k', schedule: [[{ p: 0, lane: 0 }]] } },
  heatSeeds: { setup: 7 },
  soloLane: { setup: 2 },
  raceEstimates: { fuel: 'track' },
  dsPause: 'stop',
  directorView: 'cards',
  resultsView: { compact: true },
  resultsLook: 'classic',
  setupHidden: ['weather'],
  raceMonitor: 'big',
  pdfPages: { laps: false },
  tyreStints: true,
  tyreWornRed: true,
  padLayout: 'v',
  padDamage: [10],
  padLaps: [1, 2],
  padPoints: [1, 5]
};
const STAGE = { sectors: 3, sectorNames: 'Start, Hairpin', targetLap: 7, minLap: 2, maxLap: 40, deslotTime: 12 };
test('the settings and the stage fields of the lap race: an old profile opens, is saved from the pages and keeps every value', async (t: Ctx) => {
  const old = { ...data(), settings: { theme: 'dark', ...SETTINGS }, tracks: [{ ...data().tracks[0], ...STAGE }] };
  const stage = (row: Any, name: string) => {
    assert.equal(row.name, name);
    for (const [key, value] of Object.entries(STAGE)) assert.deepEqual(row[key], value, key);
  };
  const settings = (now: Any) => {
    for (const [key, value] of Object.entries({ ...SETTINGS, theme: 'light', padSeconds: [3] })) assert.deepEqual(now[key], value, key);
  };
  const json = database(t, old),
    db = new Database(json.file);
  db.setSettings({ theme: 'light', padSeconds: [3] });
  db.update('tracks', 'stage', { name: 'New quarry', length: 21 });
  await db.writesIdle();
  settings(inFile(json.file).settings);
  stage(inFile(json.file).tracks[0], 'New quarry');

  const { profile } = database(t, old);
  Activation.request(profile);
  await O.use(profile, async (app: Any) => {
    await app.lifecycle.updateSettings({ theme: 'light', padSeconds: [3] });
    await app.records.update('tracks', 'stage', { name: 'New quarry', length: 21 });
  });
  await O.use(profile, async (app: Any) => {
    settings(app.lifecycle.settings());
    stage(await app.records.get('tracks', 'stage'), 'New quarry');
  });
});

test('a backup with such rows is accepted, and restored with the rows in it', async (t: Ctx) => {
  const profile = O.folder(t),
    file = path.join(O.folder(t), 'backup.json'),
    made = Backup.make(data(), { version: '0.1.0' }),
    c = Backup.check(made);
  assert.equal(c.ok, true, c.error);
  assert.equal(c.counts.drivers, 1);
  fs.writeFileSync(file, JSON.stringify(made));
  await O.use(profile, async () => {});
  await Activation.requestRestore(profile, file, await Activation.digest(file));
  await O.use(profile, async () => {});
  O.kept(O.records(O.fileOf(profile)), data(), 'restored', [...LAP, 'tracks', 'slotcars', 'drivers']);
});

test('a race setup with its own fuel settings, from before the fuel rules: the database opens and the numbers are kept', async (t: Ctx) => {
  const old = data();
  Object.assign(old.racesetups[0], { fuel: 'on', fuelRules: '', fuelTank: 77, fuelPerLap: 1.5, fuelRate: 9, fuelEmpty: 'retire' });
  const { profile, file } = database(t, old);
  await new Database(file).writesIdle();
  const now = inFile(file),
    setup = now.racesetups.find((r: Any) => r.id === 'setup');
  // (in the setup as they were, or in the fuel rule that was made of them)
  const rule = now.fuelrules.find((r: Any) => r.id === setup.fuelRules);
  assert.deepEqual(setup.fuelTank === undefined ? [rule?.tank, rule?.perLap] : [setup.fuelTank, setup.fuelPerLap], [77, 1.5]);
  Activation.request(profile);
  await O.use(profile, async () => {});
  assert.equal(O.records(O.fileOf(profile)).racesetups.length, 1);
});

test('an import file with rows of the lap race: they come in, or the app says which ones it leaves out', async (t: Ctx) => {
  const all = data(),
    picked = (entities: string[]) => ({ format: Transfer.FORMAT, fileVersion: 1, items: Object.fromEntries(entities.map(e => [e, all[e]])), customFields: {} }); // prettier-ignore
  const profile = O.folder(t);
  await O.use(profile, async (app: Any) => {
    // with a driver and a car beside them: those always come in
    const mixed = picked([...LAP, 'tracks', 'drivers', 'slotcars']),
      check = Transfer.check(mixed);
    assert.equal(check.ok, true, check.error);
    const said = JSON.stringify([check, await app.bulk.importItems(mixed)]);
    assert.equal((await app.records.list('drivers')).length, 1);
    const now = O.records(O.fileOf(profile));
    assert.deepEqual(LAP.filter((e: string) => !(now[e] || []).length && !said.includes(`"${e}"`)), [], 'left out without a word'); // prettier-ignore
    // only such rows: added, or refused with a reason
    const only = Transfer.check(picked(['racesetups', 'fuelrules']));
    assert.ok(only.ok ? Object.keys(only.summary).length : only.error);
  });
});
