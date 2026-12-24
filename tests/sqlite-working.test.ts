'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { DatabaseSync } = require('node:sqlite');
const { SqliteStore, hash } = require('../main/sqlite-store');
const { migrateCopy, openCopy } = require('../main/sqlite-migration');
const { WorkingStore, forkCopy } = require('../main/sqlite-working');
const Client = require('../main/sqlite-client');
const image = 'data:image/png;base64,YWJjZA==';
/** the JSON database the tests migrate (data() below); some tests add a field of their own */
interface WorkingSource {
  version: number;
  drivers: SF.Driver[];
  tracks: SF.Track[];
  slotcars: SF.Slotcar[];
  sessions: { id: string; [field: string]: unknown }[]; // (rows of a lap race of an older version)
  laps: { id: string; [field: string]: unknown }[];
  customFields: Record<string, { id: string; type: string; options?: string[] }[]>;
  [extra: string]: unknown;
}
function data(): WorkingSource {
  return { version: 1, drivers: [{ id: 'd', name: 'Driver', picture: image, custom: { club: 'A', team: 'X' } }],
    tracks: [{ id: 't', name: 'Track' }],
    slotcars: [{ id: 'c', model: 'Car', picture: image, gallery: [{ src: image }], lapsDriven: 5, lapsSinceService: 2, serviceDate: '2026-10-30' }],
    sessions: [], laps: [],
    customFields: { drivers: [{ id: 'club', type: 'text' }, { id: 'team', type: 'text' }], slotcars: [{ id: 'club', type: 'text' }] } };
}
function fixture(t: import('node:test').TestContext, sourceData = data()) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'timing-sqlite-working-'));
  const clients: { close(): Promise<unknown> }[] = [], stores: { close(): void }[] = [];
  t.after(async () => {
    for (const c of clients) await c.close().catch(() => {});
    for (const s of stores) s.close();
    fs.rmSync(dir, { recursive: true, force: true }); // Only this test's exact mkdtemp directory.
  });
  const source = path.join(dir, 'source.json'), copy = path.join(dir, 'copy'), work = path.join(dir, 'work');
  fs.writeFileSync(source, JSON.stringify(sourceData)); migrateCopy({ source, destination: copy }); forkCopy(copy, work);
  return { dir, source, copy, work, sourceData,
    store(options?: unknown) { const s = new WorkingStore(work, options); stores.push(s); return s; },
    client() { const c = new Client(); clients.push(c); return c; } };
}
/** a command of several steps: the driver goes, and leaves its team */
const removal = (id = 'save') => ({ id, type: 'removeRecord', entity: 'drivers', recordId: 'd', expectedRevision: 0 });
const withTeam = () => ({ ...data(), teams: [{ id: 'team', drivers: ['d', 'other'] }] });
function custom(id: string, fieldId: string, value: unknown, expectedVersion = 0) { return { id, type: 'setCustomValue', entity: 'drivers', recordId: 'd', fieldId, value, expectedVersion }; }
test('working writes leave source and verified recovery bundle unchanged', (t: import('node:test').TestContext) => {
  const f = fixture(t), s = f.store(), before = hash(fs.readFileSync(path.join(f.copy, 'timing.sqlite')));
  s.command(custom('edit', 'club', 'B')); s.close();
  assert.equal(hash(fs.readFileSync(path.join(f.copy, 'timing.sqlite'))), before);
  const copy = openCopy(f.copy); try { copy.verify(f.sourceData); } finally { copy.close(); }
  assert.deepEqual(JSON.parse(fs.readFileSync(f.source)), f.sourceData);
  const reopened = f.store(); assert.equal(reopened.field('drivers', 'd', ['custom', 'club']).value, 'B');
  assert.throws(() => forkCopy(f.copy, f.work), /EEXIST/);
  assert.throws(() => new SqliteStore(path.join(f.copy, 'timing.sqlite'), { writable: true }), /working database/);
});

test('receipt survives close/reopen and lost acknowledgement; changed retry is refused', (t: import('node:test').TestContext) => {
  const f = fixture(t, withTeam()), s = f.store(), command = removal(), result = s.command(command); s.close();
  const reopened = f.store(); assert.deepEqual(reopened.receipt(command.id), result);
  assert.deepEqual(reopened.command(command), result); assert.equal(reopened.get('drivers', 'd'), null);
  assert.throws(() => reopened.command({ ...command, recordId: 'other' }), /different content/);
  assert.equal(reopened.changes().length, 1);
});

for (const stage of ['cascade-written', 'domain-written', 'before-commit']) {
  test(`failure at ${stage} rolls back the record, its references, receipt and journal`, (t: import('node:test').TestContext) => {
    const f = fixture(t, withTeam()), s = f.store({ checkpoint: (at: string) => { if (at === stage) throw Error('injected disk failure'); } });
    assert.throws(() => s.command(removal('failure')), /injected/);
    assert.ok(s.get('drivers', 'd')); assert.deepEqual(s.get('teams', 'team').value.drivers, ['d', 'other']);
    assert.equal(s.revision('teams', 'team'), 0); assert.equal(s.receipt('failure'), null); assert.equal(s.changes().length, 0);
    s.checkpoint = () => {}; s.command(removal('failure')); assert.deepEqual(s.get('teams', 'team').value.drivers, ['other']);
  });
}

test('independent custom fields succeed, stale and changed-away-and-back writes conflict', (t: import('node:test').TestContext) => {
  const f = fixture(t), s = f.store();
  assert.equal(s.command(custom('a', 'club', 'B')).version, 1);
  assert.equal(s.command(custom('b', 'team', 'Y')).version, 1);
  s.command(custom('c', 'club', 'A', 1));
  assert.throws(() => s.command(custom('d', 'club', 'C', 0)), /version conflict/);
  assert.equal(s.field('drivers', 'd', ['custom', 'club']).value, 'A');
  assert.equal(s.asset('drivers', 'd', ['picture']).digest, hash(Buffer.from('abcd')));
  assert.equal(s.receipt('d'), null); assert.equal(s.revision('drivers', 'd'), 3);
  const before = s.db.prepare('SELECT total_changes() AS n').get().n;
  assert.equal(s.get('slotcars', 'c', true).value.picture, image);
  assert.equal(s.db.prepare('SELECT total_changes() AS n').get().n, before);
});

test('custom edits reject missing definitions and object paths', (t: import('node:test').TestContext) => {
  const s = fixture(t).store();
  s.command({ ...custom('a', 'club', 'B'), entity: 'slotcars', recordId: 'c' });
  assert.equal(s.field('slotcars','c',['custom','club']).value,'B');
  assert.throws(() => s.command(custom('b', 'unknown', 'B')), /Unknown custom/);
  assert.throws(() => s.command(custom('c', 'club', {})), /scalar/);
  assert.throws(() => s.command({ ...custom('d', 'club', 'B'), entity: 'laps' }), /Unsupported/);
});


test('monotonic ordinals survive deleting the last record', (t: import('node:test').TestContext) => {
  const s = fixture(t).store(), add = (id: string) => s.command({ id, type: 'addRecord', entity: 'teams', item: { name: id } }).recordId;
  const one = add('one'), cursor = s.page('teams').at(-1).ordinal;
  s.command({ id: 'remove', type: 'removeRecord', entity: 'teams', recordId: one, expectedRevision: 1 });
  const two = add('two');
  assert.equal(s.page('teams', cursor)[0].id, two);
});

test('worker serializes concurrent commands and only exposes writes on working forks', async (t: import('node:test').TestContext) => {
  const f = fixture(t), c = f.client(); await c.openWorking(f.work);
  const results = await Promise.allSettled([c.command(custom('a', 'club', 'B')), c.command(custom('b', 'club', 'C'))]);
  assert.equal(results[0].status, 'fulfilled'); assert.equal(results[1].status, 'rejected');
  assert.equal(await c.fieldVersion('drivers', 'd', ['custom', 'club']), 1);
  assert.equal((await c.changes()).length, 1); await c.close();
  const readOnly = f.client(); await readOnly.open(f.copy);
  await assert.rejects(readOnly.command(removal()), /Unsupported/);
  await assert.rejects(readOnly.request('exec', 'DELETE FROM records'), /Unsupported/);
});

test('malformed and nonfinite commands fail without writes', (t: import('node:test').TestContext) => {
  const s = fixture(t).store();
  for (const input of [null, {}, { id: 'unknown', type: 'exec' }, custom('nan', 'club', NaN), custom('undefined', 'club', undefined), { ...removal(), recordId: null }]) assert.throws(() => s.command(input));
  assert.equal(s.changes().length, 0);
});

test('future working formats are rejected without modifying file bytes', (t: import('node:test').TestContext) => {
  const f = fixture(t), file = path.join(f.work, 'working.sqlite'), db = new DatabaseSync(file);
  db.exec("UPDATE info SET value='99' WHERE key='workingFormat'"); db.close();
  const before = hash(fs.readFileSync(file)); assert.throws(() => f.store(), /supported/);
  assert.equal(hash(fs.readFileSync(file)), before);
});

test('database full rolls back data, receipts and change journal', (t: import('node:test').TestContext) => {
  const s = fixture(t).store(); s.db.exec('VACUUM'); const pages = s.db.prepare('PRAGMA page_count').get().page_count;
  s.db.exec(`PRAGMA max_page_count=${pages}`);
  const cmd = custom('full', 'club', 'x'.repeat(10000));
  assert.throws(() => s.command(cmd), /full/);
  assert.equal(s.receipt('full'), null); assert.equal(s.fieldVersion('drivers', 'd', ['custom', 'club']), 0);
  assert.equal(s.field('drivers', 'd', ['custom', 'club']).value, 'A'); assert.equal(s.changes().length, 0);
});


test('unknown metadata, original media and signatures survive correction and failure', (t: import('node:test').TestContext) => {
  const source: any = withTeam(); source.unknown = { nested: { __data: ['unchanged'] } }; // any: the legacy database as JSON
  const s = fixture(t, source).store(), before = s.get('drivers', 'd', true).value;
  s.checkpoint = (stage: string) => { if (stage === 'before-commit') throw Error('fail'); };
  assert.throws(() => s.command(removal()), /fail/);
  assert.deepEqual(s.get('drivers', 'd', true).value, before);
  assert.deepEqual(s.get('@meta', 'unknown').value, source.unknown);
});

test('terminating a writer inside a transaction recovers all-or-nothing on reopen', async (t: import('node:test').TestContext) => {
  const { Worker } = require('node:worker_threads'), { once } = require('node:events');
  const f = fixture(t, withTeam()), command = removal('interrupted');
  const worker = new Worker(`
    const { parentPort, workerData } = require('node:worker_threads');
    const { WorkingStore } = require(workerData.module);
    const store = new WorkingStore(workerData.work, { checkpoint(stage) {
      if (stage === 'before-commit') { parentPort.postMessage('uncommitted'); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0); }
    } });
    store.command(workerData.command);
  `, { eval: true, workerData: { module: path.resolve(__dirname, '../main/sqlite-working.js'), work: f.work, command } });
  try { await once(worker, 'message', { signal: AbortSignal.timeout(10000) }); }
  finally { await worker.terminate(); }
  const s = f.store();
  assert.equal(s.receipt(command.id), null); assert.equal(s.changes().length, 0);
  assert.ok(s.get('drivers', 'd')); assert.deepEqual(s.get('teams', 'team').value.drivers, ['d', 'other']);
  const result = s.command(command); assert.equal(s.get('drivers', 'd'), null);
  assert.deepEqual(s.command(command), result);
});

test('separate worker connections cannot both commit the same field version', async (t: import('node:test').TestContext) => {
  const f = fixture(t), a = f.client(), b = f.client();
  await a.openWorking(f.work); await b.openWorking(f.work);
  const results = await Promise.allSettled([a.command(custom('a', 'club', 'B')), b.command(custom('b', 'club', 'C'))]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal(results.filter(r => r.status === 'rejected' && /version conflict/.test(r.reason.message)).length, 1);
  assert.equal((await a.changes()).length, 1);
});

test('custom values validate their definition and preserve missing, empty and null distinctions', (t: import('node:test').TestContext) => {
  const source = data(); source.customFields.drivers.push({ id: 'number', type: 'number' }, { id: 'date', type: 'date' }, { id: 'list', type: 'list', options: ['GT3'] });
  const s = fixture(t, source).store();
  assert.equal(s.field('drivers', 'd', ['custom', 'number']).present, false);
  s.command(custom('null', 'number', null));
  assert.deepEqual(s.field('drivers', 'd', ['custom', 'number']), { present: true, value: null });
  s.command(custom('empty', 'number', '', 1));
  assert.equal(s.field('drivers', 'd', ['custom', 'number']).value, '');
  s.command(custom('number', 'number', 42, 2));
  assert.throws(() => s.command(custom('bad-number', 'number', '42', 3)), /field type/);
  assert.throws(() => s.command(custom('bad-date', 'date', '2026-02-31')), /custom date/);
  assert.throws(() => s.command(custom('bad-list', 'list', 'GT4')), /available choice/);
  s.command(custom('date', 'date', '2026-11-03')); s.command(custom('list', 'list', 'GT3'));
});

test('large changes have bounded journal entries with explicit refresh semantics', (t: import('node:test').TestContext) => {
  const source: any = data(); source.teams = Array.from({ length: 300 }, (_, i) => ({ id: 'team' + i, drivers: ['d'] })); // any: the legacy database as JSON
  const s = fixture(t, source).store(); s.command(removal('many'));
  const change = s.changes()[0].changed;
  assert.equal(change.records.length, 128); assert.equal(change.counts.teams, 300);
  assert.equal(change.requiresRefresh, true); assert.equal(change.counts.drivers, 1);
});
