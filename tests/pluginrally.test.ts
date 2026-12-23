// The plugins of a rally with their real worker process: a rule plugin that is slow, wrong or crashes changes nothing and holds nothing up, and plugins made
// for another version of the app are refused.
const { test, after } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path'),
  { fork } = require('node:child_process');
const P = require('../pluginpackage'),
  { Store } = require('../pluginstore'),
  { Runtime } = require('../pluginruntime'),
  { RuleHost } = require('../pluginrulehost'),
  { make } = require('../tools/fixtures/rally-rules-plugin.cjs');

const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'sf-plugin-rally-'))),
  launch = (init: { dataDir: string }) => {
    const c = fork(path.resolve(__dirname, '../pluginworker.js'), [], { cwd: init.dataDir, stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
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
  await assert.rejects(host.prepare(id, null), /Start this rule plugin/);
  await runtime.start(id);
  const s = await host.prepare(id, null);
  assert.deepEqual(Object.keys(s).sort(), ['api', 'digest', 'id', 'name', 'plan', 'version']);
  assert.equal(s.digest, runtime.store.get(id).current.digest);
  assert.equal(s.plan.stage.length, 3);
  assert.deepEqual(await host.prepare(id, null), s, 'the same again');
  await runtime.stop(id);
});
test('slow, wrong or crashed: an error in words, in bounded time, and no rules', async () => {
  const wrong = await running(variant('wrong', 'exports.rules=()=>({stage:[{id:"a",reason:"x",timeMs:{var:"password"}}]});'));
  await assert.rejects(host.prepare(wrong, null), /Unknown rule value: password/);
  assert.equal(runtime.state(wrong).state, 'running', 'a wrong answer is no crash');
  const crash = await running(variant('crash', 'exports.rules=()=>{process.exit(3)};'));
  await assert.rejects(host.prepare(crash, null));
  const slow = await running(variant('slow', 'exports.rules=()=>new Promise(()=>{});')),
    from = Date.now();
  await assert.rejects(host.prepare(slow, null), /timed out/);
  assert.ok(Date.now() - from < 6000);
  const stuck = await running(variant('stuck', 'exports.rules=()=>{for(;;);};'));
  await assert.rejects(host.prepare(stuck, null), /timed out|respond/);
});
test('a plugin made for SlotForge Timing is refused with the message it always had', () => {
  const old = make();
  old.manifest.minAppVersion = '1.99.0';
  assert.throws(() => P.validate(old, '0.1.0'), { message: 'Plugin is incompatible with this SlotForge version.' });
});
export type {}; // (a module of its own)
