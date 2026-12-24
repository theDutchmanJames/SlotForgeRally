'use strict';
// Electron never opens a person's own data from this repository's tools: tools/node-ts.cts --electron always loads tools/qa/offscreen.cjs, and that stops a run
// whose profile, Documents folder or library folder is not a temporary one. (No Electron here: a copy of node stands in for it.)
const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path'),
  { spawnSync } = require('node:child_process');
type Any = any; // a stand-in for Electron's app
type Ctx = import('node:test').TestContext;
const repo = path.resolve(__dirname, '..');
function folder(t: Ctx) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-guard-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  return dir;
}
const before = { ...process.env };
Object.assign(process.env, {
  SF_QA_DOCUMENTS: path.join(os.tmpdir(), 'sf-guard-documents'),
  SF_QA_LOCALAPPDATA: path.join(os.tmpdir(), 'sf-guard-local')
});
const G = require('../tools/qa/offscreen.cjs');
for (const k of ['SF_QA_DOCUMENTS', 'SF_QA_LOCALAPPDATA', 'LOCALAPPDATA'])
  if (before[k] === undefined) delete process.env[k];
  else process.env[k] = before[k];

/** an app with the folders of a person, and what stopped it */
function app(env: Record<string, string>) {
  const home = path.join(os.homedir(), 'AppData', 'Roaming'),
    paths: Record<string, string> = {
      appData: home,
      userData: path.join(home, 'Electron'),
      documents: path.join(os.homedir(), 'Documents')
    },
    ready: (() => void)[] = [],
    stopped: string[] = [],
    a: Any = {
      setPath: (n: string, p: string) => (paths[n] = p),
      getPath: (n: string) => paths[n],
      prependListener: (e: string, f: () => void) => e === 'ready' && ready.unshift(f)
    };
  G.guard(a, (m: string) => stopped.push(m.split('\n')[0]!), env);
  return { a, paths, stopped, start: () => ready.forEach(f => f()) };
}

test('only the places where a run may write are temporary, not the folders around them', (t: Ctx) => {
  const dir = folder(t);
  for (const ok of [dir, path.join(dir, 'not', 'there', 'yet'), path.join(repo, '.tmp-test', 'a')]) assert.equal(G.temporary(ok), true, ok); // prettier-ignore
  for (const bad of [
    '',
    undefined,
    os.tmpdir(),
    path.join(repo, '.tmp-test'),
    repo,
    path.join(repo, '..', 'outputs', 'a'), // (shared by all worktrees: tools/qa/pictures.cjs)
    path.join(repo, '.tmp-test', '..', 'x'),
    os.homedir(),
    path.join(os.homedir(), 'Documents'),
    path.join(os.homedir(), 'AppData', 'Roaming', 'slotforge-rally')
  ])
    // prettier-ignore
    assert.equal(G.temporary(bad), false, String(bad));
});

test('a run on temporary folders goes on, with a temporary Documents folder', (t: Ctx) => {
  const dir = folder(t),
    x = app({ SF_QA_DOCUMENTS: path.join(dir, 'Documents'), LOCALAPPDATA: path.join(dir, 'Local') });
  assert.equal(x.paths.documents, path.join(dir, 'Documents'));
  x.a.setPath('appData', dir);
  x.a.setPath('userData', path.join(dir, 'slotforge-rally'));
  x.start();
  assert.deepEqual(x.stopped, []);
});

test('a run stops when the profile, Documents or the library is a real one', (t: Ctx) => {
  const dir = folder(t),
    good = { SF_QA_DOCUMENTS: path.join(dir, 'Documents'), LOCALAPPDATA: path.join(dir, 'Local') },
    own = path.join(os.homedir(), 'AppData', 'Roaming', 'slotforge-rally');
  // the app itself, loaded without a profile of its own (main.ts sets userData)
  const plain = app(good);
  plain.a.setPath('userData', own);
  assert.match(plain.stopped[0], /the profile \(userData\) is not a temporary folder/);
  assert.notEqual(plain.paths.userData, own, 'and the folder is not set');
  // nothing set at all
  const none = app(good);
  none.start();
  assert.match(none.stopped[0], /the profile/);
  const documents = app({ ...good, SF_QA_DOCUMENTS: path.join(os.homedir(), 'Documents') });
  assert.match(documents.stopped[0], /the Documents folder is not/);
  const library = app({ ...good, LOCALAPPDATA: path.join(os.homedir(), 'AppData', 'Local') });
  library.a.setPath('userData', dir);
  library.start();
  assert.match(library.stopped[0], /the library folder/);
});

test('node-ts --electron loads the guard for a script anywhere, and a window that is seen does not turn it off', (t: Ctx) => {
  const dir = folder(t),
    script = path.join(dir, 'anywhere.cjs'),
    pathFile = path.join(repo, 'node_modules', 'electron', 'path.txt'),
    name = fs.existsSync(pathFile) ? fs.readFileSync(pathFile, 'utf8') : process.platform === 'win32' ? 'electron.exe' : 'electron', // (no path.txt: Electron is not unpacked yet)
    program = path.join(dir, name);
  fs.mkdirSync(path.dirname(program), { recursive: true });
  fs.copyFileSync(process.execPath, program);
  fs.chmodSync(program, 0o755);
  fs.writeFileSync(script, "console.log(JSON.stringify([Object.keys(require.cache).some(f=>/offscreen\\.cjs$/.test(f)),process.env.SF_QA_DOCUMENTS,process.env.LOCALAPPDATA===process.env.SF_QA_LOCALAPPDATA]))"); // prettier-ignore
  for (const more of [{}, { SF_QA_VISIBLE: '1' }]) {
    const env: Record<string, string | undefined> = { ...process.env, ELECTRON_OVERRIDE_DIST_PATH: dir, ...more };
    for (const k of ['SF_QA_DOCUMENTS', 'SF_QA_LOCALAPPDATA']) delete env[k];
    const r = spawnSync(process.execPath, [path.join(repo, 'tools', 'node-ts.cts'), '--electron', script], { encoding: 'utf8', env });
    assert.equal(r.status, 0, r.stderr);
    const [loaded, documents, library] = JSON.parse(r.stdout);
    t.after(() => fs.rmSync(documents, { recursive: true, force: true }));
    assert.deepEqual([loaded, G.temporary(documents), library], [true, true, true]);
  }
});

test('an error window of a run goes to its log, not to the screen of the person', (t: Ctx) => {
  const said: string[] = [],
    dialog: Any = { showErrorBox: () => assert.fail('a window on the screen') };
  t.mock.method(console, 'error', (m: string) => said.push(m));
  G.quiet(dialog);
  dialog.showErrorBox('SlotForge Rally could not finish opening', 'ERR_FAILED');
  assert.deepEqual(said, ['[error window] SlotForge Rally could not finish opening: ERR_FAILED']);
});
