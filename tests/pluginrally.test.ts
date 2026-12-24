// The plugins of a rally with their real worker process: a rule plugin that is slow, wrong or crashes changes nothing and holds nothing up, and plugins made
// for another version of the app are refused.
const { test, after } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path'),
  { fork } = require('node:child_process');
const P = require('../main/pluginpackage'),
  { Store } = require('../main/pluginstore'),
  { Runtime } = require('../main/pluginruntime'),
  { RuleHost } = require('../main/pluginrulehost'),
  { DisplayHost } = require('../main/plugindisplayhost'),
  { make } = require('../tools/fixtures/rally-rules-plugin.cjs'),
  old = require('../tools/fixtures/old-plugin.cjs');

const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'sf-plugin-rally-'))),
  launch = (init: { dataDir: string }) => {
    const c = fork(path.resolve(__dirname, '../main/pluginworker.js'), [], { cwd: init.dataDir, stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
    c.postMessage = (m: unknown) => c.send(m);
    return c;
  },
  runtime = new Runtime(new Store(path.join(root, 'plugins'), '0.1.0'), launch),
  host = new RuleHost(runtime);
after(async () => {
  await runtime.shutdown();
  fs.rmSync(root, { recursive: true, force: true });
});
const variant = (id: string, code: string) => {
  const p = make();
  p.manifest.id = 'test.' + id;
  p.files['main.cjs'] = Buffer.from(code).toString('base64');
  return p;
};
const running = async (pack: ReturnType<typeof make>) => {
  runtime.store.install(P.validate(pack, '0.1.0'));
  await runtime.start(pack.manifest.id);
  return pack.manifest.id;
};

test('the example gives its rules once; they carry its name and fingerprint, and none of its settings', async () => {
  const pack = make(),
    id = pack.manifest.id;
  runtime.store.install(P.validate(pack, '0.1.0'));
  assert.deepEqual([host.catalog()[0].state, host.catalog()[0].api], ['stopped', 2]);
  await assert.rejects(host.prepare(id), /Start this rule plugin/);
  await runtime.start(id);
  const s = await host.prepare(id);
  assert.deepEqual(Object.keys(s).sort(), ['api', 'digest', 'id', 'name', 'plan', 'version']);
  assert.equal(s.digest, runtime.store.get(id).current.digest);
  assert.equal(s.plan.stage.length, 3);
  assert.deepEqual(await host.prepare(id), s, 'the same again');
  await runtime.stop(id);
});
test('slow, wrong or crashed: an error in words, in bounded time, and no rules', async () => {
  const wrong = await running(variant('wrong', 'exports.rules=()=>({stage:[{id:"a",reason:"x",timeMs:{var:"password"}}]});'));
  await assert.rejects(host.prepare(wrong), /Unknown rule value: password/);
  assert.equal(runtime.state(wrong).state, 'running', 'a wrong answer is no crash');
  const crash = await running(variant('crash', 'exports.rules=()=>{process.exit(3)};'));
  await assert.rejects(host.prepare(crash));
  const slow = await running(variant('slow', 'exports.rules=()=>new Promise(()=>{});')),
    from = Date.now();
  await assert.rejects(host.prepare(slow), /timed out/);
  assert.ok(Date.now() - from < 6000);
  const stuck = await running(variant('stuck', 'exports.rules=()=>{for(;;);};'));
  await assert.rejects(host.prepare(stuck), /timed out|respond/);
});
test('a plugin made for SlotForge Timing is refused with the message it always had', () => {
  const old = make();
  old.manifest.minAppVersion = '1.99.0';
  assert.throws(() => P.validate(old, '0.1.0'), { message: 'Plugin is incompatible with this SlotForge version.' });
});
test('a plugin made for a lap race is refused; one that is installed already stays in the list with the reason, never starts, and can be removed', async () => {
  for (const part of ['display', 'rules']) {
    assert.throws(() => P.validate(old.make(part), '0.1.0'), { message: P.LAP_RACE });
    // a library with such a plugin beside one for a rally, as an earlier build of Rally left it
    const dir = path.join(root, 'old-' + part),
      first = new Store(dir, '0.1.0'),
      { manifest } = old.make(part),
      digest = 'a'.repeat(64),
      file = path.join(dir, 'library.json');
    first.install(make());
    const s = JSON.parse(fs.readFileSync(file, 'utf8'));
    Object.assign(manifest, { description: '', platforms: ['win32'], architectures: ['x64'], commands: [], settings: [] });
    s.plugins.push({ current: { manifest, digest, slot: '1.0.0-' + digest.slice(0, 16), settings: {} }, enabled: true });
    fs.writeFileSync(file, JSON.stringify(s));
    const own = new Runtime(new Store(dir, '0.1.0'), launch),
      rules = new RuleHost(own);
    assert.equal(own.store.error, '', 'the other plugins still work');
    const row = own.list().plugins[1];
    assert.deepEqual([row.manifest[part], row.message], [manifest[part], P.LAP_RACE]);
    assert.deepEqual(rules.catalog().map((x: { id: string }) => x.id), [make().manifest.id]); // prettier-ignore
    assert.deepEqual(new DisplayHost(own).catalog(), []);
    await assert.rejects(own.start(manifest.id), { message: P.LAP_RACE });
    assert.equal(own.store.get(manifest.id).enabled, false);
    own.store.remove(manifest.id);
    assert.equal(own.list().plugins.length, 1);
    await own.shutdown();
  }
});
export type {}; // (a module of its own)
