// The plugin widgets and pages of a rally (Display API 2): what a plugin gets of the rally and what never, and that its views reach the live windows, the
// playlists and the browser screens without a plugin running there.
process.env.TZ = 'UTC';
const { test, after } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path'),
  { fork } = require('node:child_process');
const R = require('../renderer/rallyplugins.js'),
  F = require('../renderer/rallyframe.js'),
  D = require('../renderer/plugindisplay.js'),
  A = require('../renderer/rallyadapt.js'),
  W = require('../renderer/rallywidgets.js'),
  Cut = require('../rally-cut.js'),
  P = require('../pluginpackage'),
  { Store } = require('../pluginstore'),
  { Runtime } = require('../pluginruntime'),
  { DisplayHost } = require('../plugindisplayhost'),
  { make } = require('../tools/fixtures/rally-display-plugin.cjs'),
  old = require('../tools/fixtures/display-plugin.cjs');
type Any = any; // frames, snapshots and what a plugin sends

const sample = () => W.sampleState(),
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'sf-plugin-show-'))),
  launch = (init: { dataDir: string }) => {
    const c = fork(path.resolve(__dirname, '../pluginworker.js'), [], { cwd: init.dataDir, stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
    c.postMessage = (m: unknown) => c.send(m);
    return c;
  },
  runtime = new Runtime(new Store(path.join(root, 'plugins'), '0.1.0'), launch),
  host = new DisplayHost(runtime);
after(async () => {
  await runtime.shutdown();
  fs.rmSync(root, { recursive: true, force: true });
});
const pause = () => new Promise(r => setTimeout(r, 210)),
  words = (v: unknown) => JSON.stringify(v),
  widget = (type: string, item: string, opt: Any = {}) => ({ type, opt: { pluginView: 'example.rally-companion/' + item, ...opt } });

test('a plugin gets the stages, runs, splits, standings, groups, slot and countdown of this moment', () => {
  const { rally, nowUs } = sample(),
    s = R.clean(R.snapshot(rally, nowUs, true));
  assert.deepEqual([s.api, s.preview, s.stages.length, s.cars.length], [2, true, rally.stages.length, Object.keys(rally.cars).length]);
  assert.equal(s.standings.overall[0].car, rally.standings.overall[0].entryId);
  assert.ok(s.groups.length && s.groups[0].slots.length && s.slot.leftMs >= 0);
  const on = rally.stages.findIndex((x: Any) => x.run?.clock.mode === 'run');
  assert.equal(s.stages[on].clock.running, true);
  assert.equal(s.stages[on].clock.ms, F.clockUs(rally.stages[on], nowUs) / 1000);
  assert.ok(s.stages.some((x: Any) => x.results.some((y: Any) => y.splitsMs.length)));
  const f = structuredClone(rally);
  Object.assign(f.stages[0], { state: 'Countdown' });
  f.stages[0].lights = { how: 'lights', reds: 5, startUs: nowUs - 2500000, intervalUs: 1000000, green: false, jump: false };
  assert.deepEqual(R.snapshot(f, nowUs).stages[0].countdown, { running: true, reds: 5, lit: 3, green: false, jump: false });
});
test('never a photo, a note, a typed reason, a phone card or anything the frame gets later', () => {
  const { rally, nowUs } = sample(),
    f = structuredClone(rally) as Any,
    SECRET = 'SECRET-WORD';
  for (const c of Object.values(f.cars) as Any[]) Object.assign(c, { picture: SECRET, avatar: SECRET, nickname: SECRET, team: SECRET, flag: SECRET, notes: SECRET }); // prettier-ignore
  f.feed.unshift({ id: 'x', wall: 1, stage: 1, entryId: null, kind: 'rerun', us: null, text: SECRET });
  Object.assign(f, { phone: { rules: SECRET, cars: {} }, password: SECRET, settings: { livePassword: SECRET }, plugins: { a: { error: SECRET } } }); // prettier-ignore
  for (const s of f.stages) {
    Object.assign(s, { notes: [SECRET], device: { source: SECRET } });
    if (s.last) Object.assign(s.last, { reason: SECRET, notes: SECRET });
  }
  const s = R.snapshot(f, nowUs);
  assert.ok(!words(s).includes(SECRET));
  // and the main process checks it again: a field it does not know stops everything
  assert.throws(() => R.clean({ ...s, notes: ['x'] }), /Unknown field notes/);
  assert.throws(() => R.clean({ ...s, cars: [{ ...s.cars[0], picture: 'data:x' }] }), /Unknown field picture/);
  assert.throws(() => R.clean({ ...s, api: 1 }), /Invalid rally data/);
  assert.throws(() => R.clean({ ...s, now: NaN }), /Invalid value/);
});
test('the example in its own process: widgets of a stage and of the rally, a page and a tool; a lap-race plugin says what it is', async () => {
  const pack = make(),
    id = pack.manifest.id;
  for (const p of [pack, old.make()]) {
    runtime.store.install(P.validate(p, '0.1.0'));
    await runtime.start(p.manifest.id);
  }
  const { rally, nowUs } = sample(),
    snap = R.snapshot(rally, nowUs, true),
    a = D.request(widget('pluginlane', 'target', { plugin_heading: 'Par' }), 2),
    b = D.request(widget('pluginrace', 'podium'), null),
    c = D.request({ type: 'pluginlane', opt: { pluginView: 'example.race-display/pace' } }, 2),
    page = { key: 'page', kind: 'pages', plugin: id, item: 'even', settings: { stage: 2 }, lane: null },
    wrong = { ...a, key: 'wrong', stage: null },
    out = await host.render(snap, [a, b, c, page, wrong]);
  assert.match(words(out[a.key].view), new RegExp('Par · ' + rally.stages[1].name));
  assert.ok(words(out[b.key].view).includes(rally.cars[rally.standings.overall[0].entryId].name));
  assert.match(out[c.key].error, /made for a lap race/);
  assert.match(words(out.page.view), /sample data/);
  assert.match(out.wrong.error, /Choose a stage/);
  assert.match(words(await host.tool({ plugin: id, item: 'duration', settings: {} })), /minutes/);
  await pause();
  // the views in the frame are what every screen draws: safe text, for the stage of the screen
  const f = { ...rally, plugins: out },
    draw = (w: Any, stage: number) => A.content(w, { rally: f, nowUs, rallyScreen: { stage, follow: {} }, layout: {} }).html;
  assert.match(draw(widget('pluginlane', 'target', { plugin_heading: 'Par' }), 2), /Par · /);
  const evil = { ...f, plugins: { [b.key]: { view: { kind: 'text', text: '<img src=x onerror=alert(1)>' } } } };
  assert.match(A.content(widget('pluginrace', 'podium'), { rally: { ...f, plugins: undefined }, nowUs, layout: {} }).html, /Loading…/); // (a page that has just come on)
  assert.match(A.content(widget('pluginrace', 'podium'), { rally: evil, nowUs, layout: {} }).html, /&lt;img src=x/);
});
test('a screen asks for the stages it can come to show; a browser screen gets its own plugin widgets and no others', () => {
  const lane = widget('pluginlane', 'target');
  assert.deepEqual(R.stagesOf(widget('pluginrace', 'podium'), 3, [1, 2, 3]), [null]);
  assert.deepEqual(R.stagesOf(lane, 3, [1, 2, 3]), [3]);
  assert.deepEqual(R.stagesOf(lane, null, [1, 2, 3]), [1, 2, 3]);
  assert.deepEqual(R.stagesOf({ ...lane, opt: { ...lane.opt, stageFrom: 'follow' } }, 3, [1, 2, 3]), [1, 2, 3]);
  assert.deepEqual(R.stagesOf({ ...lane, opt: { ...lane.opt, stageFrom: 'fixed', stageNo: 2 } }, 3, [1, 2, 3]), [2]);
  assert.deepEqual(R.stagesOf({ ...lane, opt: { ...lane.opt, stageFrom: 'fixed', stageNo: 9 } }, 3, [1, 2, 3]), []);
  const other = widget('pluginrace', 'podium', { plugin_x: 'of another screen' }),
    view = { view: { kind: 'text', text: 'x' } },
    { rally } = sample(),
    f = { ...rally, plugins: { [D.request(lane, 1).key]: view, [D.request(lane, 2).key]: view, [D.request(other, null).key]: view } },
    layouts = [null, { widgets: [lane] }],
    screen = { finish: false, between: 'clock' },
    cut = Cut.cutter(Cut.ofScreen(screen, layouts), '', Cut.pluginsOf(layouts))(f);
  assert.deepEqual(Object.keys(cut.plugins), [D.request(lane, 1).key, D.request(lane, 2).key]);
  assert.deepEqual(cut.cars, {}, 'and nothing else of the rally for it');
  // a phone page has no plugin widgets
  const all = Object.fromEntries(Object.keys(Cut.PAGE).map(p => [p, true]));
  assert.equal(Cut.cutter(Cut.ofPages(all, true))(f).plugins, null);
});
test('two cars at once: a plugin gets both lanes; one that knows one car keeps working and shows the busiest lane', async () => {
  const { frame: two, nowUs } = require('../renderer/rallysample.js').frame('two'),
    { frame: one, nowUs: then } = require('../renderer/rallysample.js').frame('now'),
    snap = R.clean(R.snapshot(two, nowUs)),
    s = snap.stages[2],
    cars = two.stages[2].lanes.map((l: Any) => l.run.entryId),
    name = (id: string) => two.cars[id].name;
  assert.deepEqual(s.lanes.map((l: Any) => [l.lane, l.car, l.desk]), [[1, cars[0], 'Running'], [2, cars[1], 'Running']]); // prettier-ignore
  assert.notEqual(s.lanes[0].clock.ms, s.lanes[1].clock.ms, 'each its own clock');
  assert.equal(s.car, cars[0]);
  // what the stage itself says is as it was: the lanes only came with it
  const { lanes, ...rest } = s,
    { lane, ...first } = lanes[0];
  assert.equal(lane, 1);
  for (const [k, v] of Object.entries(first)) assert.deepEqual(rest[k], v, k);
  assert.ok(
    R.snapshot(one, then).stages.every((x: Any) => Array.isArray(x.lanes) && !x.lanes.filter((l: Any) => l.car).length),
    'one car: no lanes with a car'
  );
  assert.throws(() => R.clean({ ...snap, stages: [{ ...s, lanes: [{ ...lanes[0], note: 'x' }] }] }), /Unknown field note/);
  assert.throws(() => R.clean({ ...snap, stages: [{ ...s, lanes: [...lanes, lanes[0]] }] }), /Invalid value/);
  // a plugin from before the lanes, in its own process beside the example that knows them
  const before = make(),
    code = `exports.widgets = { target: (_c, { snapshot, stage }) => { const s = snapshot.stages.find(x => x.stage === stage); return { kind: 'text', text: s.name + ' ' + s.car + ' ' + s.desk + ' ' + (s.clock.ms > 0) }; } };`;
  before.manifest = { ...before.manifest, id: 'example.one-car', name: 'One car', display: { api: 2, widgets: [{ id: 'target', label: 'One car', scope: 'stage' }] } }; // prettier-ignore
  before.files = { 'main.cjs': Buffer.from(code).toString('base64') };
  runtime.store.install(P.validate(before, '0.1.0'));
  await runtime.start(before.manifest.id); // (the example runs since the test above)
  const a = D.request({ type: 'pluginlane', opt: { pluginView: 'example.one-car/target' } }, 3),
    b = D.request(widget('pluginlane', 'target'), 3);
  await pause();
  const out = await host.render(snap, [a, b]);
  assert.equal(out[a.key].view.text, `${s.name} ${cars[0]} Running true`);
  for (const [i, id] of cars.entries()) assert.match(words(out[b.key].view), new RegExp(`"${name(id)}","label":"[^"]* · lane ${i + 1}"`));
  await pause();
  const single = await host.render(R.snapshot(one, then), [b]);
  assert.ok(!words(single[b.key].view).includes('lane '), 'one car: the example as it was');
});
export type {}; // (a module of its own)
