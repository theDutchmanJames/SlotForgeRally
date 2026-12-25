'use strict';
// The setup guide of SlotForge Rally (renderer/setupguide.ts, guiderun.ts, setupwizard.ts): the steps and their progress, the records it makes, what times a
// stage, the texts of the steps, and the test run on the virtual hall and with nothing but the keyboard.
process.env.TZ = 'UTC';
const { test, after } = require('node:test'),
  assert = require('node:assert/strict');
const G = require('../renderer/setupguide.js'),
  Run = require('../renderer/guiderun.js'),
  Rec = require('../renderer/rallyrecords.js'),
  Src = require('../renderer/stagesources.js'),
  D = require('../renderer/devices.js'),
  DF = require('../renderer/devicefacts.js'),
  Keys = require('../renderer/keyboarddevice.js'),
  Virtual = require('../renderer/virtualhall.js'),
  LapBoxes = require('../renderer/lapboxes.js'),
  Ds = require('../renderer/dstiming.js'),
  Hardware = require('../renderer/hardware.js'),
  Fake = require('./fixtures/rally/fakeboard.ts');
const { code, has } = require('./source.cjs');
type Any = any; // the engine's records

let settings: Any = {};
const boards = Fake.create([Fake.HALL, Fake.B], DF.of('board')),
  ds = Ds.createLink({ now: () => performance.now() }),
  virtual = Virtual.create(),
  keys = Keys.create({ settings: () => settings });
D.register(boards.kind);
D.register(LapBoxes.ds({ link: ds, settings: () => ({ dsType: 'ds200' }), lanes: Ds.lanes, typeName: Hardware.dsTypeName }));
D.register(virtual.kind);
D.register(keys.kind);
ds.setConnected(true, 'ds200');
virtual.set(true);
const open: Any[] = [];
after(() => Promise.all(open.map(r => r.stop())));

const TRACKS: Any[] = [
  { id: 't1', name: 'Forest Loop', type: 'lapLoop', laps: 3, length: 13.4, surface: 'gravel' },
  { id: 't2', name: 'Quarry Climb', type: 'pointToPoint', splits: 2, length: 9.8, surface: 'tarmac' },
  { id: 't3', name: 'Twin Ridge', type: 'crossover', laps: 2, length: 11.2, surface: 'mixed' },
  { id: 't4', name: 'Snow Pass', type: 'lapLoop', laps: 2, length: 8.9, surface: 'snow', overrides: { 'run.startType': 'flying' } }
];
const CLASSES: Any[] = Rec.defaultClasses(),
  DRIVERS: Any[] = [
    { id: 'd1', name: 'Pieter Jansen' },
    { id: 'd2', name: 'Lotte Visser', junior: 'yes' }
  ],
  CARS: Any[] = [
    { id: 'c1', model: 'Lancia Fulvia', firstRallied: 1965, rearAxleMm: 55, raceClass: CLASSES[0].id },
    { id: 'c2', model: 'Lancia Stratos', firstRallied: 1974, rearAxleMm: 58.4, raceClass: CLASSES[0].id }
  ];
const stagesOf = (rows: Any[]) => rows.map((r, i) => Rec.stageOf(r, i + 1));

test('eight steps; a guide starts on a fresh install, ends for good and can be started again', () => {
  assert.deepEqual(G.STEPS.map((s: Any) => s[0]), ['welcome', 'stages', 'drivers', 'cars', 'hardware', 'sensors', 'screens', 'run']); // prettier-ignore
  assert.equal(G.shouldShow({}, { setups: 0 }), true, 'a fresh install');
  assert.equal(G.shouldShow({}, {}), true);
  assert.equal(G.shouldShow({}, { setups: 2 }), false, 'someone who already runs rallies');
  for (const end of ['skipped', 'done']) assert.equal(G.shouldShow({ setupGuide: end }, { setups: 0 }), false);
  assert.equal(G.shouldShow({ setupGuide: { step: 0 } }, { setups: 5 }), true, 'started again');
  assert.equal(G.progressOf({ setupGuide: { step: 99 } }).step, 7);
  assert.equal(G.progressOf({ setupGuide: { step: 6 } }).step, 7, 'the guide of before the commentary step was at its last one');
  assert.equal(G.progressOf({ setupGuide: { v: 2, step: 6, audio: { preset: 'Broadcast', setId: 's' } } }).audio.preset, '', 'an old name is no choice'); // prettier-ignore
  assert.deepEqual(G.progressOf({ setupGuide: { v: 3, step: 6, audio: { preset: 'Off', setId: 's' } } }), { step: 6, audio: { preset: 'Off', setId: 's' } }); // prettier-ignore
  assert.deepEqual(G.namesOf([' Anna ', '', 'anna', 'Bo', null]), ['Anna', 'Bo']);
});

test('every step has its light, a way back, a way to skip, and words for the next one', () => {
  for (let i = 0; i < 8; i++) {
    const h = G.head(i) + G.foot(i);
    assert.equal(h.match(/data-wz="step"/g).length, 8, 'each light opens its step');
    assert.match(h, new RegExp(`step ${i + 1} of 8`));
    assert.equal((h.match(/wz-done/g) || []).length, i);
    assert.equal(h.includes('data-wz="back"'), i > 0);
    assert.match(h, /data-wz="skip"/);
  }
  assert.match(G.foot(1), /Next: Drivers/);
  assert.match(G.head(7, 'Timed', true), /wz-go/);
});

test('a stage of the guide is a record of the Database: only its own rules, and what the guide does not ask stays', () => {
  let d = G.draftOf(null, 1);
  assert.deepEqual([d.type, d.laps, d.start, d.maxSec, d.touched], ['lapLoop', 3, 'standing', 120, false]);
  assert.deepEqual(G.recordOf(d, null, 1), { name: 'Stage 1', type: 'lapLoop', surface: 'gravel', colour: '#2f9fc5', lanes: 1, laps: 3, splits: 0, length: '', overrides: {}, scale: '1:32' }); // prettier-ignore
  d = G.change(G.change(G.change(d, 'type', 'pointToPoint'), 'lengthM', '9,8'), 'splits', 2);
  d = G.change(G.change(d, 'start', 'flying'), 'maxSec', 90);
  const r = G.recordOf(G.change(d, 'name', 'Quarry Climb'), null, 2);
  assert.deepEqual(r.overrides, { 'run.startType': 'flying', 'run.maxTimeSec': 90 });
  const s = Rec.stageOf({ id: 'x', ...r }, 2);
  assert.deepEqual([s.type, s.lengthM, s.splits, s.laps, s.startFinish], ['pointToPoint', 9.8, 2, 1, true]);
  // an existing one: its other rules and fields stay, a rule back at the usual value goes
  const old = { id: 'x', ...r, notes: 'mine', overrides: { ...r.overrides, 'timing.minLapSec': 2 } };
  const back = G.recordOf(G.change(G.change(G.draftOf(old, 2), 'start', 'standing'), 'maxSec', 120), old, 2);
  assert.deepEqual(back.overrides, { 'timing.minLapSec': 2 });
  assert.ok(!('notes' in back) && !('scale' in back), 'only what the guide asks is written');
  // the kind of stage takes its laps and splits along; a long loop is not stopped after two minutes
  const x = G.change(G.change(G.draftOf(null, 1), 'splits', 3), 'type', 'crossover');
  assert.deepEqual([x.laps, x.splits], [2, 0]);
  assert.equal(G.change(x, 'type', 'longLoop').maxSec, 600);
  assert.equal(G.change(G.change(x, 'type', 'longLoop'), 'type', 'lapLoop').maxSec, 120);
  assert.equal(G.change(x, 'lengthM', 'abc'), x, 'no number: nothing changes');
  assert.equal(G.change(x, 'laps', -4).laps, 1);
});

test('the drawing shows every beam of the kind of stage', () => {
  const names = (r: Any) => G.figure(Rec.stageOf(r, 1)).match(/aria-label="([^"]*)"/)[1];
  assert.equal(names(TRACKS[1]), 'Quarry Climb: start, split 1, split 2, finish');
  assert.equal(names(TRACKS[0]), 'Forest Loop: lap line');
  assert.match(names(TRACKS[2]), /lane 1, .*lane 2/);
  for (const type of ['lapLoop', 'pointToPoint', 'crossover', 'longLoop'])
    for (const splits of [0, 9]) assert.doesNotMatch(G.figure(Rec.stageOf({ id: 'q', type, splits, length: 5 }, 1)), /NaN|undefined/);
  const html = G.stagesHtml(TRACKS, G.draftOf(TRACKS[1], 2));
  assert.equal(html.match(/data-wz="edit"/g).length, 3, 'one open, the others a line');
  assert.match(html, /start, split 1, split 2, finish/);
  assert.match(html, /Add a stage/);
  assert.doesNotMatch(G.stagesHtml([{ id: 'z', name: '<img src=x>' }], null), /<img/);
});

test('cars: one per class and driver, amber when a car is outside its class, shared cars said', () => {
  const k = CLASSES[0].id,
    pairs = G.pairsOf({ d1: { [k]: 'c1', gone: 'c1' }, d2: { [k]: 'c2' }, dx: { [k]: 'c1' }, d3: 5 }, DRIVERS, CARS, CLASSES);
  assert.deepEqual(pairs, { d1: { [k]: 'c1' }, d2: { [k]: 'c2' } }, 'what was deleted is left out');
  assert.equal(G.outside(CARS[0], CLASSES[0]), '');
  assert.match(G.outside(CARS[1], CLASSES[0]), /rear axle 58\.4 mm.*58/);
  assert.equal(G.outside({ id: 'n', model: 'No data' }, CLASSES[0]), '', 'nothing known: no complaint');
  assert.equal(G.outside({ id: 's', model: 'S', motorInline: 'sidewinder' }, CLASSES[0]), 'motor not inline');
  assert.equal(G.outside({ id: 's', model: 'S', noMagnet: 'no' }, { ...CLASSES[0], magnets: 'no' }), 'has a magnet');
  assert.equal(G.outside({ id: 's', model: 'S' }, { ...CLASSES[0], magnets: 'no' }), '', 'not filled in: no complaint');
  const html = G.carsHtml(DRIVERS, CARS, CLASSES, { d1: { [k]: 'c2' }, d2: { [k]: 'c2' } });
  assert.equal(html.match(/wz-car warn/g).length, 2);
  assert.match(html, /Shared with Lotte Visser/);
  assert.equal(html.match(/\+ Add/g).length, DRIVERS.length * CLASSES.length - 2);
  assert.match(G.carsHtml([], [], CLASSES, {}), /no drivers yet/);
  assert.match(G.carDialogHtml(DRIVERS[0], CLASSES[0], CARS, null), /Outside this class.*Stratos/s);
});

test('timing: a lap counter only where it fits, with the reason; without hardware every stage has its key', () => {
  const stages = stagesOf(TRACKS),
    zips = [['mega', 'Mega']],
    page = () => G.hardwareHtml(Src.views(settings, stages), D.all(), zips);
  settings = {};
  let html = page();
  assert.equal(html.match(/data-v="keyboard" aria-pressed="true"/g).length, 4, 'nothing chosen: the keys');
  assert.match(html, /<b>F1<\/b> is every beam/);
  const why = (n: number) => G.cannot(D.get('ds'), Src.views(settings, stages)[n - 1]);
  assert.equal(why(1), '', 'a standing start: the lights are on the screen');
  assert.ok(why(2), 'point-to-point');
  assert.equal(why(4), '', 'a lap loop with a flying start');
  settings = { stageSources: Src.assign(settings, stages[1], { device: 'board:A' }, stages) };
  html = page();
  assert.match(html, /data-id="t2" data-v="board:A" aria-pressed="true"/);
  assert.equal(G.byKeys(Src.views(settings, stages)), false);
  assert.equal(G.leftToCheck(Src.views(settings, stages)), 'Stage 2 to check');
  assert.match(G.sensorsHtml(Src.views(settings, stages)), /Check every stage/);
  settings = {};
  assert.match(G.sensorsHtml(Src.views(settings, stages)), /Your keys/);
  assert.match(G.sensorsHtml([]), /no stages/);
  assert.match(G.hardwareHtml([], [], zips), /Add a stage/);
});

// a test run on a clock that is moved by hand
function begin(rows: Any[], o: Any = {}) {
  let steady = 0;
  const classes = CLASSES.map(Rec.classOf),
    r = Run.create({ stages: stagesOf(rows), classes, entrants: Run.entrants(o.drivers || DRIVERS, CARS, o.pairs || {}, classes), settings: () => settings, press: keys.press, virtual: o.virtual !== false, wall: Date.UTC(2026, 11, 23, 19), steady: () => steady }); // prettier-ignore
  open.push(r);
  return { r, go: (ms: number) => { for (let t = 0; t < ms; t += 20) { steady += 20; r.session.tick(); r.look(); } } }; // prettier-ignore
}

test('the test run with the virtual hall: every kind of stage gets a time, whatever really times it', async () => {
  settings = { stageSources: Src.assign({}, stagesOf(TRACKS)[1], { device: 'board:A' }, stagesOf(TRACKS)) };
  const k = CLASSES[0].id,
    { r, go } = begin(TRACKS, { pairs: { d1: { [k]: 'c1' }, d2: { [k]: 'c2' } } });
  assert.equal(r.done(), false);
  r.goAll();
  assert.equal(r.go(1), 'A car is still on this stage.');
  go(110000);
  assert.deepEqual([...new Set(r.tickets.map((t: Any) => t.stage))].sort(), [1, 2, 3, 4], JSON.stringify(r.stages.map((s: Any) => r.view(s.stage).state))); // prettier-ignore
  assert.equal(r.done(), true, 'all lights green');
  const p2p = r.tickets.find((t: Any) => t.stage === 2);
  assert.deepEqual(
    p2p.points.map((p: Any) => p.label),
    ['Split 1', 'Split 2', 'Finish']
  );
  assert.equal(p2p.points[2].us, p2p.us);
  assert.equal(
    p2p.points.reduce((n: number, p: Any) => n + p.partUs, 0),
    p2p.us,
    'the sections add up'
  );
  assert.equal(r.tickets.find((t: Any) => t.stage === 1).points.length, 3, 'three laps');
  assert.equal(r.tickets.find((t: Any) => t.stage === 3).points.length, 4, 'two double laps');
  // another run on the same stage has its place
  assert.equal(r.go(2), '');
  go(60000);
  const two = r.tickets.filter((t: Any) => t.stage === 2);
  assert.equal(two.length, 2);
  assert.deepEqual(two.map((t: Any) => r.rank(t).pos).sort(), [1, 2]);
  const html = G.ticketHtml(two[1], r.stages[1], { start: 'standing', how: r.how, cls: 'Classic', rank: r.rank(two[1]) });
  assert.match(html, /Would rank (1st|2nd)/);
  assert.match(html, /virtual hall/);
  assert.doesNotMatch(html, /undefined|NaN/);
  assert.match(G.ticketPage(html), /^<!DOCTYPE html>/);
  assert.deepEqual(Object.keys(settings.stageSources), ['t2'], 'the settings stay as they were');
});

test('the test run without any hardware: the key of the stage is every beam', () => {
  settings = {};
  const { r, go } = begin(TRACKS.slice(0, 2), { virtual: false });
  assert.equal(r.go(2), '');
  assert.equal(r.view(2).state, 'Countdown');
  assert.equal(r.go(1), '', 'the other driver has a car too');
  assert.notEqual(r.view(1).entry.driverName, r.view(2).entry.driverName);
  r.cancel(1);
  assert.match(G.todo(r.view(2), false), /green/);
  go(9000);
  assert.equal(r.view(2).state, 'Running');
  assert.match(G.todo(r.view(2), false), /press F2/);
  for (let i = 0; i < 4 && r.view(2).state === 'Running'; i++) {
    r.key(2);
    go(5000);
  }
  assert.equal(r.tickets.length, 1);
  assert.equal(r.tickets[0].virtual, false);
  assert.equal(r.view(2).state, 'Idle', 'free for the next car');
  // a run that is stopped leaves no ticket and the stage free
  r.go(1);
  go(9000);
  r.cancel(1);
  assert.equal(r.view(1).state, 'Idle');
  assert.equal(r.tickets.length, 1);
  assert.equal(r.go(1), '');
  r.cancel(1);
  assert.equal(r.view(1).state, 'Idle', 'also during the lights');
});

test('without drivers or cars there is a test driver', () => {
  const classes: Any[] = CLASSES.map(Rec.classOf);
  assert.deepEqual(Run.entrants([], [], {}, classes).map((x: Any) => x.driver.name), ['Test driver']); // prettier-ignore
  assert.deepEqual(Run.entrants(DRIVERS, CARS, {}, []).map((x: Any) => [x.driver.id, x.classId]), [['d1', ''], ['d2', '']]); // prettier-ignore
  const k = classes[0].id;
  assert.deepEqual(Run.entrants(DRIVERS, CARS, { d1: { [k]: 'c1', [classes[1].id]: 'c2' } }, classes).map((x: Any) => [x.driver.id, x.car.model]), [['d1', 'Lancia Fulvia'], ['d1', 'Lancia Stratos'], ['d2', 'Test car']]); // prettier-ignore
  const { r, go } = begin(TRACKS.slice(0, 1), { drivers: [] });
  r.goAll();
  go(90000);
  assert.equal(r.tickets[0].entry.driverName, 'Test driver');
});

test('the live screens: a card per monitor with its layout, a window without one, the phones, and one way to Next', () => {
  const tv = { id: 2, no: 2, name: 'TV <b>', w: 3840, h: 2160 },
    net = { on: false, error: '', password: false, svg: '', address: '' },
    page = (more: Any = {}) => G.screensHtml('Quiet club night', '', 'Car 7', { main: { id: 1, no: 1, name: 'Laptop', w: 1920, h: 1080 }, cards: [], layouts: [['rally-hall-overview', 'Hall Overview TV'], ['rally-stage-side', 'Stage-side Clock']], stages: stagesOf([{ id: 't1', name: 'Forest' }]), net, ...more }) as string, // prettier-ignore
    card = (more: Any = {}) => ({
      key: '2',
      display: tv,
      layout: 'rally-hall-overview',
      needsStage: false,
      stage: null,
      on: false,
      ...more
    });
  let h = page({ cards: [card()] });
  assert.match(h, /data-wz="scropen" data-key="2">Open it there</);
  assert.match(h, /TV &lt;b&gt;/);
  assert.match(h, /data-wz="scrwhich">Identify all/);
  assert.match(h, /value="rally-hall-overview" selected/);
  assert.doesNotMatch(h, /data-wzstage|btn primary/);
  assert.match(h, /data-wz="share" data-v="on">Share on my network/);
  h = page({ cards: [card({ on: true, layout: 'rally-stage-side', needsStage: true })] });
  assert.match(h, /data-wz="scrclose"/);
  assert.match(h, /data-wzstage="2"[^>]*><option value="" selected>Pick a stage</);
  assert.match(h, /value="1">Stage 1 · Forest/);
  h = page({
    cards: [card({ key: 'window', display: null })],
    net: { ...net, on: true, svg: '<svg></svg>', address: '10.0.0.2:8787', password: true }
  });
  assert.match(h, /No second monitor yet/);
  assert.match(h, /Open it in a window/);
  assert.doesNotMatch(h, /Identify all/);
  assert.match(h, /wz-qr"><svg>[\s\S]*10\.0\.0\.2:8787/);
  assert.match(h, /data-wz="share" data-v="">Switch it off/);
  assert.match(h, /asks for the password/);
  assert.match(h, /data-wz="hear"/);
});

test('the page of the test run: the demo rally, an open rally, no stages', () => {
  const none = { open: '', stages: [], virtual: true, fast: false, keys: true, done: false, how: {}, ticket: '', demos: 0 };
  assert.match(G.runHtml(none), /data-wz="demo"/);
  assert.doesNotMatch(G.runHtml(none), /undemo/);
  assert.match(G.runHtml({ ...none, demos: 1 }), /data-wz="undemo"/);
  assert.match(G.runHtml({ ...none, open: 'Winter Stages' }), /Winter Stages is open in Hall Control/);
  assert.match(G.welcomeHtml(), /data-wz="demo"/);
});

test('the guide uses what there is: the sensor test, the window for a port, the sketch, the Audio Set of the hall', () => {
  const w = code('renderer/setupwizard.js');
  for (const x of ["StageHwView.show(box.querySelector('#wz-sensors'), 'test')", 'StageHwView.addDialog()', 'StageHwView.use(', 'RallyBoardPage.zip(', 'HallDemo.event(Date.now())', 'hallAudioSet: setId', "HallControl.setVoice(preset !== 'Off')", '← Back to the guide']) assert(has(w, x), x); // prettier-ignore
  assert(!/requestPort/.test(w), 'no second way to open a port');
  assert(has(code('renderer/app.js'), 'SetupWizard.pill()'));
});
