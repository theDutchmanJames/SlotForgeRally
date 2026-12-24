// A PDF or a picture that is made in a hidden window (print-page.ts): a page that does not load gets a new window, and
// what goes wrong is said in words. The real windows: npm run test:share-picture:electron.
import type { TestContext } from 'node:test';
const test: typeof import('node:test') = require('node:test'),
  assert: typeof import('node:assert/strict') = require('node:assert/strict'),
  fs: typeof import('node:fs') = require('node:fs'),
  os: typeof import('node:os') = require('node:os'),
  path: typeof import('node:path') = require('node:path');
const P = require('../main/print-page');
type Any = any; // any: a window that is only as much of one as this module asks for

/** load: what the page of window n does when it is asked for */
function setup(t: TestContext, load: (n: number, file: string) => Promise<void>) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-print-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const files = new Set<string>(),
    sessions: Record<string, Any> = {},
    seen = { closing: false, windows: [] as Any[], filters: 0, loads: [] as string[], errors: [] as unknown[][] };
  const make = P.createPrintPages({
    open: (o: Any) => {
      const name = o.webPreferences.partition,
        n = seen.windows.length,
        win: Any = {
          options: o,
          gone: false,
          webContents: { session: (sessions[name] ||= { webRequest: { onBeforeRequest: () => seen.filters++ } }) },
          loadFile: (file: string) => {
            assert.ok(
              fs.existsSync(file) && files.has(path.resolve(file).toLowerCase()),
              'the page is written, and may be loaded, before it is asked for'
            );
            seen.loads.push(file);
            return load(n, file);
          },
          isDestroyed: () => win.gone,
          destroy: () => (win.gone = true)
        };
      seen.windows.push(win);
      return win;
    },
    temp: () => dir,
    guard: () => {},
    files,
    filter: () => {},
    closing: () => seen.closing,
    loadMs: [30, 30, 30],
    drawMs: 30
  });
  const page = (more = {}) => ({ html: '<p>x</p>', what: 'The PDF', prefix: 'slotforge-rally', window: { webPreferences: { partition: 'pdf' } }, draw: async () => Buffer.from('%PDF-'), ...more }); // prettier-ignore
  const log = console.error;
  console.error = (...a) => void seen.errors.push(a);
  t.after(() => (console.error = log));
  const clean = () =>
    assert.deepEqual([files.size, fs.readdirSync(dir), seen.windows.every(w => w.gone)], [0, [], true], 'no file and no window stays');
  return { make, page, seen, clean };
}
const never = () => new Promise<void>(() => {});

test('every page has a window without script and a file of its own; the filter goes on a session once', async t => {
  const s = setup(t, async () => {});
  for (let i = 0; i < 5; i++) assert.equal(String(await s.make(s.page())), '%PDF-');
  await Promise.all([1, 2, 3, 4].map(() => s.make(s.page())));
  assert.equal(s.seen.filters, 1);
  await s.make(s.page({ window: { webPreferences: { partition: 'card' } } }));
  assert.equal(s.seen.filters, 2, 'another session has its own');
  assert.equal(new Set(s.seen.loads).size, 10, 'every page has a file of its own');
  const o = s.seen.windows[0].options;
  assert.deepEqual(
    [o.show, o.webPreferences.javascript, o.webPreferences.sandbox, o.webPreferences.nodeIntegration],
    [false, false, true, false]
  );
  s.clean();
});
test('a page that never loads, or whose window is closed while it loads, gets a new window', async t => {
  const s = setup(t, n => (n === 0 ? never() : n === 1 ? Promise.reject(Error('ERR_FAILED (-2) loading')) : Promise.resolve()));
  assert.equal(String(await s.make(s.page())), '%PDF-');
  assert.equal(s.seen.windows.length, 3);
  s.clean();
});
test('after three windows the person reads what to do, and the log has the reason', async t => {
  const s = setup(t, never);
  await assert.rejects(s.make(s.page()), /^Error: this computer did not get the page ready\. Nothing was saved\. Try again/);
  assert.equal(s.seen.windows.length, 3);
  assert.match(String(s.seen.errors[0]), /The PDF could not be made.*too slow/);
  s.clean();
  const d = setup(t, async () => {});
  await assert.rejects(d.make(d.page({ draw: never })), /did not get the page ready/);
  assert.equal(d.seen.windows.length, 1, 'a page that loaded and cannot be drawn is not tried again');
  d.clean();
});
test('while the app closes there is no new try, so closing does not wait for it', async t => {
  const s = setup(t, never);
  s.seen.closing = true;
  await assert.rejects(s.make(s.page()), /did not get the page ready/);
  assert.equal(s.seen.windows.length, 1);
  s.clean();
});
test('a file that cannot be written is said in words, and the page reads it without the name of the channel', async () => {
  const fails = (code: string) => () => P.save(() => { throw Object.assign(Error('raw'), { code }); }, path.join('x', 'Results.pdf')); // prettier-ignore
  for (const c of ['EBUSY', 'EPERM', 'EACCES']) assert.throws(fails(c), /^Error: Results\.pdf is open in another program/);
  assert.throws(fails('ENOSPC'), /the disk is full/);
  assert.throws(fails('OTHER'), /raw/);
  P.save(() => {}, 'x');
  const src = fs.readFileSync(path.join(__dirname, '..', 'main/preload.js'), 'utf8'),
    from = src.indexOf('const WRITES'),
    code = src.slice(from, src.indexOf('\n};', src.indexOf('const call = ')) + 3);
  const call = new Function('ipcRenderer', code + '\nreturn call;')({
    invoke: async (channel: string) => {
      throw Error(`Error invoking remote method '${channel}': Error: this computer`);
    }
  });
  for (const channel of ['pdf:export', 'png:export']) await assert.rejects(call(channel), { message: 'this computer' });
  await assert.rejects(call('db:list'), /^Error: Error invoking remote method/, 'the others stay as they are');
});
