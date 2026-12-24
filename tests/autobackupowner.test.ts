'use strict';
// Whose backup is it (auto-backup.ts)? The backup folder is shared by every copy of the app, so a profile clears only the automatic backups that it made
// itself, known by the id in the file. In doubt a backup stays: a new profile, a lost or damaged state, a copied profile, files from before the id.
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const AB = require('../main/auto-backup.js'),
  BK = require('../main/backup.js'),
  IX = require('../main/backup-index.js'),
  Database = require('../main/db.js'),
  { JsonBulkStorage } = require('../main/bulk-storage.js'),
  { WorkingStore } = require('../main/sqlite-working.js'),
  Activation = require('../main/storage-activation.js');
type Any = any; // any: what a backup run gives back, looked at by hand here
type Ctx = { after(f: () => void): void };

const OLD = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(d => `SlotForge-Rally-auto-2026-10-0${d}-200000.json`);
function place(t: Ctx) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-owner-')),
    folder = path.join(dir, 'backups');
  fs.mkdirSync(folder);
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  let now = Date.parse('2026-11-01T19:00:00Z');
  const profile = (name: string, more: Any = {}) => {
    const home = path.join(dir, name),
      ab = AB.createAutoBackup({
        settings: () => ({ autoBackup: { keep: 2, folder } }),
        defaultFolder: folder,
        stateFile: path.join(home, 'auto-backup.json'),
        now: () => now,
        make: async (target: string, info: Any) => fs.writeFileSync(target, JSON.stringify(BK.make({ by: name }, info))),
        ...more
      });
    return {
      home,
      ab,
      async run(n = 1) {
        for (let i = 0; i < n; i++) {
          assert.equal((await ab.run('scheduled')).ok, true);
          now += 1000;
        }
      }
    };
  };
  const names = (): string[] => fs.readdirSync(folder).sort();
  const by = (name: string) => names().filter(n => fs.readFileSync(path.join(folder, n), 'utf8').includes(`"by":"${name}"`)).length;
  return { dir, folder, profile, names, by };
}

test('a new profile takes over nothing: what was in the folder stays, however much there is', async (t: Ctx) => {
  const p = place(t);
  for (const n of OLD) fs.writeFileSync(path.join(p.folder, n), '{"app":"slotforge-rally-backup","appVersion":"1","date":"","data":{}}');
  const a = p.profile('new');
  await a.run(4);
  assert.deepEqual(p.names().slice(0, 9), OLD, 'the old ones, without an id, are all there');
  assert.equal(p.by('new'), 2, 'its own are kept to the newest two');
  assert.equal((await a.ab.run('scheduled')).removed, 1);
  const list = IX.entries({ items: {} }, AB.list(p.folder, a.ab.status().installation));
  assert.equal(list.filter((b: Any) => b.other).length, 9, 'listed as made by another installation');
  assert.equal(list.filter((b: Any) => !b.other).length, 2);
});

test('two profiles with one folder: each keeps its own newest, also when one of them starts later', async (t: Ctx) => {
  const p = place(t),
    a = p.profile('first');
  await a.run(3);
  const b = p.profile('second');
  await b.run(5);
  assert.deepEqual([p.by('first'), p.by('second')], [2, 2]);
  await a.run(2);
  assert.deepEqual([p.by('first'), p.by('second')], [2, 2]);
});

test('a backup that had to wait for a car clears only its own files', async (t: Ctx) => {
  const p = place(t),
    { createRallyGuard } = require('../main/rally-guard.js');
  for (const n of OLD) fs.writeFileSync(path.join(p.folder, n), '{}');
  await p.profile('other').run(2);
  let ab: Any = null;
  const guard = createRallyGuard({ awakeOn: () => true, keepAwake: () => () => {}, onQuiet: () => ab.poke() }),
    car = (driving: boolean) => ({ eventId: 'n', name: 'Night', cars: [{ stage: 1, no: '7', driving }] }),
    a = p.profile('a', { busy: () => (guard.driving() ? 'a car is driving' : '') });
  ab = a.ab;
  await a.run(2);
  const mine = p.names().filter(n => AB.madeBy(path.join(p.folder, n)) === ab.status().installation),
    before = p.names();
  // the next one is due (a day later) while a car drives: nothing is made and nothing goes
  fs.writeFileSync(path.join(a.home, 'auto-backup.json'), JSON.stringify({ lastAt: '2026-10-30T19:00:00.000Z', ok: true }));
  guard.set(car(true));
  assert.deepEqual(await ab.tick(), { skipped: 'a car is driving' });
  assert.deepEqual([ab.status().waiting, p.names()], ['a car is driving', before]);
  // the car is off its stage: the backup is made, and only the oldest of its own goes
  guard.set(car(false));
  await ab.idle();
  assert.equal(ab.status().waiting, '');
  assert.deepEqual(before.filter(n => !p.names().includes(n)), [mine[0]]); // prettier-ignore
  assert.deepEqual([p.by('a'), p.by('other')], [2, 2]);
});

test('a lost or damaged state: the id file knows the own backups again; without both files nothing old is removed', async (t: Ctx) => {
  const p = place(t);
  await p.profile('a').run(3);
  const state = path.join(p.dir, 'a', 'auto-backup.json'),
    id = path.join(p.dir, 'a', 'auto-backup.id.json');
  // the state is gone, then damaged: the id is still certain
  fs.rmSync(state);
  await p.profile('a').run(1);
  assert.equal(p.by('a'), 2);
  fs.writeFileSync(state, '{"lastAt":"2026-');
  await p.profile('a').run(1);
  assert.equal(p.by('a'), 2);
  // the id file is gone or damaged: the state has it too
  fs.rmSync(id);
  await p.profile('a').run(1);
  assert.equal(p.by('a'), 2);
  fs.writeFileSync(id, '{"id":"x"}');
  await p.profile('a').run(1);
  assert.equal(p.by('a'), 2);
  // both: a new id, and the earlier ones stay
  const before = p.names();
  fs.writeFileSync(id, 'null');
  fs.writeFileSync(state, '[]');
  const again = p.profile('a');
  await again.run(4);
  assert.ok(
    before.every(n => p.names().includes(n)),
    'in doubt they stay'
  );
  assert.equal(p.by('a'), 4);
});

test('a profile that was copied to another place is another installation', async (t: Ctx) => {
  const p = place(t);
  await p.profile('a').run(3);
  fs.cpSync(path.join(p.dir, 'a'), path.join(p.dir, 'copy'), { recursive: true });
  const c = p.profile('copy');
  assert.notEqual(c.ab.status().installation, p.profile('a').ab.status().installation);
  await c.run(4);
  assert.deepEqual([p.by('a'), p.by('copy')], [2, 2]);
});

test('the list of names of an older version is no proof', async (t: Ctx) => {
  const p = place(t);
  for (const n of OLD) fs.writeFileSync(path.join(p.folder, n), '{}');
  fs.mkdirSync(path.join(p.dir, 'a'));
  fs.writeFileSync(path.join(p.dir, 'a', 'auto-backup.json'), JSON.stringify({ mine: OLD, lastAt: '2026-10-09T18:00:00.000Z', ok: true }));
  const a = p.profile('a');
  assert.equal(a.ab.status().lastAt, '2026-10-09T18:00:00.000Z', 'when the last one was made is still known');
  await a.run(3);
  assert.deepEqual(p.names().slice(0, 9), OLD);
});

test('only the head of a file says who made it', (t: Ctx) => {
  const p = place(t),
    id = '11111111-2222-4333-8444-555555555555',
    file = path.join(p.folder, OLD[0]),
    by = (text: string) => (fs.writeFileSync(file, text), AB.madeBy(file));
  assert.equal(by(JSON.stringify(BK.make({}, { version: '45.0.0', installation: id }))), id);
  assert.equal(by(JSON.stringify(BK.make({ settings: { x: `"installation":"${id}",` } }, {}))), '', 'words in the data');
  assert.equal(by(`{"app":"another-app","appVersion":"","date":"","installation":"${id}","data":{}}`), '');
  assert.equal(by(''), '');
  assert.equal(AB.madeBy(path.join(p.folder, 'gone.json')), '');
  assert.equal('installation' in BK.make({}, { installation: '../x' }), false, 'an odd id is not written');
});

test('a failed run removes its own half file, and never a backup that another copy made under the same name', async (t: Ctx) => {
  const p = place(t);
  let target = '';
  const a = p.profile('a', {
    make: async (f: string) => {
      target = f;
      fs.writeFileSync(f, JSON.stringify(BK.make({ by: 'b' }, { installation: '11111111-2222-4333-8444-555555555555' })));
      throw Error('The file is there already');
    }
  });
  assert.equal((await a.ab.run('scheduled')).ok, false);
  assert.equal(fs.existsSync(target), true, 'the backup of the other one');
  const h = p.profile('h', {
    make: async (f: string) => (fs.writeFileSync((target = f), '{"app":"slot'), Promise.reject(Error('Disk full')))
  });
  assert.equal((await h.ab.run('scheduled')).ok, false);
  assert.equal(fs.existsSync(target), false, 'the half one');
});

test('the backups of the app have the id: from the SQLite database and from the old JSON one, and they are still good backups', async (t: Ctx) => {
  const p = place(t),
    info = { version: '45.0.0', installation: '11111111-2222-4333-8444-555555555555' },
    json = path.join(p.folder, 'json.json'),
    sqlite = path.join(p.folder, 'sqlite.json');
  await new JsonBulkStorage(new Database(path.join(p.dir, 'mine.json'))).backup(json, info);
  const profile = path.join(p.dir, 'sqlite');
  fs.mkdirSync(profile);
  Activation.requestNew(profile);
  const store = new WorkingStore(path.join((await Activation.startup(profile)).directory, 'working'));
  store.exportLegacy(sqlite, info);
  store.close();
  for (const f of [json, sqlite]) {
    assert.equal(AB.madeBy(f), info.installation, path.basename(f));
    assert.equal(BK.check(JSON.parse(fs.readFileSync(f, 'utf8'))).ok, true);
  }
});

test('the page: a backup of another installation does not make this one safe', () => {
  (global as Any).esc = String;
  const T = require('../renderer/transferui.js'),
    now = Date.parse('2026-11-20T21:30:00'),
    other = { id: 'x', date: '2026-11-20T20:00:00.000Z', other: true },
    st = { on: true, every: 'day', keep: 7 };
  assert.equal(T.bvHealth(st, [other], now).title, 'No backup yet');
  assert.match(T.bvHealth(st, [other, { id: 'y', date: '2026-11-19T20:00:00.000Z' }], now).title, /yesterday/);
});
export type {}; // (TypeScript: a module of its own)
