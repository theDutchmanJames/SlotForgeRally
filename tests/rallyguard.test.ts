'use strict';
// A rally that is open is protected in the main process (rally-guard.ts and where it is asked: bulk-access, packipc, pluginipc, rally-ipc, auto-backup),
// and the computer stays awake for as long as it is open.
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path'),
  { EventEmitter } = require('node:events');
const { createRallyGuard } = require('../main/rally-guard');
type Any = any; // the answers of handlers, read by the test
const NIGHT = (cars: Any[] = []) => ({ eventId: 'night', name: 'Winter Stages', cars });
const CAR = (driving: boolean, stage = 1, no = '7') => ({ stage, no, driving });

function setup() {
  const s = { on: true, awake: 0, starts: 0, quiet: 0 };
  const guard = createRallyGuard({
    awakeOn: () => s.on,
    keepAwake: () => {
      s.awake++;
      s.starts++;
      return () => void s.awake--;
    },
    onQuiet: () => void s.quiet++
  });
  return { s, guard };
}

test('nothing is refused without a rally; with one the sentence names it and says what to do', () => {
  const { guard } = setup();
  assert.equal(guard.refusal('before you restore'), '');
  guard.free('before you restore');
  guard.set(NIGHT());
  assert.equal(guard.isOpen(), true);
  assert.equal(guard.driving(), false);
  assert.throws(
    () => guard.free('before you restore'),
    /^Error: The rally "Winter Stages" is open\. Close the rally first \(Hall Control, Tools, Close this rally\) before you restore\.$/
  );
  guard.set(null);
  guard.free('before you restore');
});

test('a message that is no rally opens nothing, and a long name does not fill the sentence', () => {
  const { guard } = setup();
  for (const m of [undefined, 5, 'night', {}, { eventId: '' }, []]) {
    guard.set(m);
    assert.equal(guard.isOpen(), false);
  }
  guard.set({ eventId: 'x', name: 'a\n'.repeat(500), cars: 'none' });
  assert.ok(guard.refusal('now').length < 220 && !guard.refusal('now').includes('\n'));
});

test('awake while a rally is open: one blocker, the setting works at once, and it ends with the rally', () => {
  const { s, guard } = setup();
  guard.set(NIGHT());
  guard.set(NIGHT([CAR(true)]));
  assert.deepEqual([s.awake, s.starts], [1, 1]);
  s.on = false;
  guard.awake();
  assert.equal(s.awake, 0);
  s.on = true;
  guard.awake();
  assert.equal(s.awake, 1);
  guard.set(null);
  guard.set(null);
  assert.equal(s.awake, 0);
});

test('a page that crashes, goes away or is loaded again has no rally any more; a jump inside the page changes nothing', () => {
  for (const [name, args, open] of [
    ['render-process-gone', [], false],
    ['destroyed', [], false],
    ['did-start-navigation', [{}, 'index.html', false, true], false],
    ['did-start-navigation', [{}, 'index.html#x', true, true], true],
    ['did-start-navigation', [{}, 'frame.html', false, false], true]
  ] as [string, Any[], boolean][]) {
    const { s, guard } = setup(),
      page = new EventEmitter();
    guard.watch(page);
    guard.watch(page);
    assert.equal(page.listenerCount('destroyed'), 1);
    guard.set(NIGHT());
    page.emit(name, ...args);
    assert.equal(guard.isOpen(), open, name);
    assert.equal(s.awake, open ? 1 : 0, name);
  }
});

test('the question before closing: only with a car on a stage, and it names the cars', () => {
  const { guard } = setup();
  assert.equal(guard.question(), null);
  guard.set(NIGHT());
  assert.equal(guard.question(), null);
  guard.set(NIGHT([CAR(true)]));
  assert.equal(guard.question().message, 'A car is still on a stage.');
  assert.match(guard.question().detail, /Winter Stages: car 7 on stage 1\.\n.*stops without a time/);
  guard.set(NIGHT([CAR(false), CAR(false, 2, '9'), CAR(false, 3, '4')]));
  assert.match(guard.question().detail, /car 7 on stage 1, car 9 on stage 2 and car 4 on stage 3\./);
  assert.doesNotMatch(guard.question().detail, /without a time/);
});

test('import, restore, packs and plugins are refused in the main process while a rally is open, also when it opens during the file chooser', async () => {
  const { guard } = setup(),
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-guard-')),
    handlers: Record<string, (...a: Any[]) => Promise<Any>> = {},
    ipcMain = { handle: (n: string, f: Any) => (handlers[n] = f) },
    sender = { mainFrame: {} },
    win = { webContents: sender, isDestroyed: () => false },
    event = { sender, senderFrame: sender.mainFrame },
    isRacing = () => false,
    rallyOpen = guard.refusal;
  let ran = 0;
  const bulk = require('../main/bulk-access')({ ipcMain, getMain: () => win, isRacing, rallyOpen });
  const BULK = ['transfer:open', 'transfer:apply', 'backup:open', 'backup:restore', 'backup:native-save', 'backup:native-restore', 'library:restore', 'backups:pick']; // prettier-ignore
  for (const n of [...BULK, 'backups:list']) bulk.handle(n, async () => ++ran);
  const dialog = {
    showOpenDialog: async () => (guard.set(NIGHT()), { canceled: false, filePaths: [path.join(dir, 'none')] }),
    showSaveDialog: async () => ({ canceled: true })
  };
  const BrowserWindow = { fromWebContents: () => win };
  const Database = require('../main/db'),
    db = new Database(path.join(dir, 'db.json'));
  require('../main/packipc').register({
    ipcMain,
    dialog,
    BrowserWindow,
    db,
    getMain: () => win,
    isRacing,
    rallyOpen,
    appVersion: '1.99.2'
  });
  const runtime = require('../main/pluginipc').register({ ipcMain, dialog, BrowserWindow, app: {}, getMain: () => win, isRacing, rallyOpen, appVersion: '1.99.2', root: path.join(dir, 'plugins'), launch: () => assert.fail('no plugin starts') }); // prettier-ignore
  try {
    await assert.rejects(handlers['packs:open'](event), /Winter Stages.*before you change content packs/);
    guard.set(null);
    await assert.rejects(handlers['plugins:open'](event), /Winter Stages.*before you change or run plugins/);
    await assert.rejects(
      handlers['plugins:rulePrepare'](event, 'x', null),
      /Winter Stages.*Close the rally first.*before you take the rules of a plugin\.$/
    );
    for (const n of BULK) await assert.rejects(handlers[n](event), /Close the rally first.*before you import or restore data/, n);
    assert.equal(await handlers['backups:list'](event), 1, 'the list of backups is only read');
    for (const n of ['install', 'enable', 'remove', 'rollback', 'copy', 'theme']) await assert.rejects(handlers['packs:' + n](event, 'x'), /Close the rally first/, n); // prettier-ignore
    for (const n of ['install', 'start', 'stop', 'rollback', 'remove']) await assert.rejects(handlers['plugins:' + n](event, 'x'), /Close the rally first/, n); // prettier-ignore
    for (const n of ['packs:list', 'plugins:list']) {
      const model = await handlers[n](event);
      assert.equal(model.raceLocked, true);
      assert.match(model.locked, /Winter Stages/);
    }
    guard.set(null);
    assert.equal(await handlers['transfer:apply'](event), 2);
    assert.equal((await handlers['packs:list'](event)).raceLocked, false);
  } finally {
    await runtime.shutdown();
    await db.writesIdle?.();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the rally that is open is not deleted, another one is', async () => {
  const { guard } = setup(),
    handlers: Record<string, (...a: Any[]) => Promise<Any>> = {},
    sender = { mainFrame: {} },
    win = { webContents: sender, isDestroyed: () => false },
    event = { sender, senderFrame: sender.mainFrame };
  require('../main/rally-ipc').register({ ipcMain: { handle: (n: string, f: Any) => (handlers[n] = f) }, getMain: () => win, getRuntime: () => null, guard, documents: () => '', showFile: () => {}, appVersion: '1' }); // prettier-ignore
  guard.set(NIGHT());
  const r = await handlers['rally:event-remove'](event, { eventId: 'night' });
  assert.equal(r.ok, false);
  assert.match(r.error, /Winter Stages.*before you delete it/);
  const other = await handlers['rally:event-remove'](event, { eventId: 'other' });
  assert.notEqual(other.code, 'RALLY_LOCKED');
});

test('an automatic backup waits while a car drives, says so, and is made when the last car is off its stage', async () => {
  const AB = require('../main/auto-backup'),
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-guard-ab-'));
  let made = 0,
    ab: Any = null;
  const guard = createRallyGuard({ awakeOn: () => true, keepAwake: () => () => {}, onQuiet: () => ab.poke() });
  ab = AB.createAutoBackup({
    settings: () => ({ autoBackup: { keep: 2, folder: path.join(dir, 'out') } }),
    defaultFolder: path.join(dir, 'out'),
    stateFile: path.join(dir, 'state.json'),
    busy: () => (guard.driving() ? 'a car is driving' : ''),
    now: () => Date.parse('2026-11-10T19:00:00Z'),
    make: async (target: string) => {
      made++;
      fs.writeFileSync(target, '{}');
    }
  });
  try {
    guard.set(NIGHT([CAR(true), CAR(true, 2)]));
    assert.deepEqual(await ab.run('hand', { kind: 'hand' }), { skipped: 'a car is driving' });
    assert.equal(ab.status().waiting, '', 'one asked for by hand does not wait by itself');
    assert.deepEqual(await ab.tick(), { skipped: 'a car is driving' });
    assert.equal(ab.status().waiting, 'a car is driving');
    guard.set(NIGHT([CAR(true)]));
    assert.equal(made, 0);
    guard.set(NIGHT([CAR(false)]));
    await new Promise(r => setTimeout(r, 50));
    assert.equal(made, 1);
    assert.equal(ab.status().waiting, '');
    guard.set(NIGHT([CAR(true)]));
    guard.set(null);
    await new Promise(r => setTimeout(r, 50));
    assert.equal(made, 1, 'nothing is due: no second one');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the time to go to a slot is written in one way: minutes, then hours, and 0:00 once it is there', () => {
  const T = require('../renderer/hall/halltext.js');
  const now = Date.parse('2026-11-10T19:00:00Z');
  assert.equal(T.toGo(now, now - 5000), '0:00');
  assert.equal(T.toGo(now, null), '0:00');
  assert.equal(T.toGo(now, now + 61000), '1:01');
  assert.equal(T.toGo(now, now + 60001), '1:01');
  assert.equal(T.toGo(now, now + 100 * 60000), T.away(now, now + 100 * 60000));
  assert.doesNotMatch(T.toGo(now, now + 100 * 60000), /^100:/);
  const phones = fs.readFileSync(path.join(__dirname, '../renderer/livephones.js'), 'utf8');
  assert.match(phones, /T\.toGo\(/);
});
