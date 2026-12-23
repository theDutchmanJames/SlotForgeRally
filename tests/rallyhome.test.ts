// Home of SlotForge Rally (renderer/home/): the button that follows the state, a slot per stage, the cards and their numbers (DATA §11, 20:43), the cards
// that stand there without a choice and Customize, the three lights and their checks.
process.env.TZ = 'UTC'; // (the moments of the sample event are UTC)
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const Scene = require('../tools/qa/fixtures/hall-scene.cts'),
  H = require('../renderer/rally/hall.js'),
  Run = require('../renderer/hall/hallrun.js'),
  Store = require('../renderer/hall/hallstore.js'),
  C = require('../renderer/home/homecatalogue.js'),
  F = require('../renderer/home/homefacts.js'),
  B = require('../renderer/home/homeboards.js'),
  Card = require('../renderer/home/startcard.js'),
  Custom = require('../renderer/home/homecustomize.js'),
  Check = require('../renderer/home/rallycheck.js'),
  RC = require('../renderer/racecheck.js'),
  Devices = {
    Devices: require('../renderer/devices.js'),
    DeviceFacts: require('../renderer/devicefacts.js'),
    DsTiming: require('../renderer/dstiming.js'),
    Hardware: require('../renderer/hardware.js'),
    LapBoxes: require('../renderer/lapboxes.js'),
    RallyStage: require('../renderer/rally/stage.js'),
    StageSources: require('../renderer/stagesources.js'),
    FakeBoards: require('./fixtures/rally/fakeboard.ts')
  };
type Any = any; // the engine's records and what the parts of Home take

const at2043 = Scene.at2043();
function scene(change: (snapshot: Any) => void = () => {}): Any {
  const x = structuredClone(at2043);
  change(x.snapshot);
  const clock = Run.clock({ wall: x.wall, us: x.snapshot.nowUs, steady: () => 0 }),
    hall = H.restore(x.snapshot, clock.nowUs()),
    { stageSources } = Scene.devices(Devices, x.snapshot.event.stages);
  return Run.create({ hall, clock, store: Store.memory(), timing: { settings: () => ({ stageSources }) }, records: x.records }).scene(3);
}
const home = (o: Any = {}): Any => ({
  now: at2043.wall, mode: 'night', scene: null, state: null, events: [], figures: null, records: [], bests: [], stages: [], drivers: [], cars: [],
  nights: [], season: null, practice: null, photo: () => '', ...o
}); // prettier-ignore
const plain = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim(); // prettier-ignore
const has = (html: string, ...want: string[]) => want.forEach(w => assert.ok(plain(html).includes(w), `"${w}" in: ${plain(html)}`));
const board = (card: string, opt: Any = {}) => ({ c: 1, r: 1, w: 1, h: 1, opt: { card, ...opt } });
const sc = scene(),
  tonight = home({ scene: sc, state: 'running' });

test('the button follows the state of the rally', () => {
  const texts = ['running', 'crashed', 'planned', 'paused', 'finished'].map(state => Card.button(home({ scene: sc, state })).text);
  assert.deepEqual(texts, ['Open Hall Control', 'Resume the rally', 'Start the rally', 'Continue the rally', 'Open the results']);
});

test('the card at 20:43: a slot per stage, the ones that are used first', () => {
  assert.deepEqual(F.order(sc), [4, 5, 1, 3, 2]);
  has(Card.head(tonight), 'Winter Stages – Club Night 3', 'Running after stage 3 of 5', '16 drivers 22 cars · 3 classes', 'Groups A–D 4 × 4 · 25 min a stage'); // prettier-ignore
  has(Card.slotLine(tonight), 'Time slot 4 of 5', '20:30–20:55', 'slot ends 20:55');
  has(Card.slot(tonight, 4).html, 'Stage 4 · Snow Pass', 'Sanne de Vries', 'Peugeot 205 T16', 'lap 3/4', 'record 47.05', '#3 Pieter Jansen', 'Group A · 3 of 7', 'Running'); // prettier-ignore
  has(Card.slot(tonight, 5).html, 'Bram Mulder', '0.00', 'record 19.84', '#8 Tom Hendriks', 'Group B · 3 of 7', 'Countdown');
  has(Card.slot(tonight, 1).html, 'Mila Bos', 'junior', 'Practice lap 1 of 2', '#11 Kees 43.80', 'Group C · 1 of 4');
  has(Card.slot(tonight, 3).html, 'Daan Vos', 'Group D 4 min late', 'best tonight 51.88', '#19 Sem Willems', 'Car called');
  has(Card.slot(tonight, 2).html, 'Free this slot', 'Group D at 21:00 (#17 Ruben, #19 Sem first)', 'Practice run', 'Sensor check');
  assert.equal((Card.night(tonight, [], []).match(/data-hslot=/g) || []).length, 5);
});

test('the cards of a rally night have the numbers of DATA §11', () => {
  const html = (card: string, opt?: Any) => B.html(tonight, board(card, opt));
  has(
    html('standings'),
    'Pieter Jansen · Subaru Impreza WRC',
    '1:59.79',
    '2:00.50 +0.71',
    '3:11.52 +1:11.73',
    'after stage 3 of 5 · provisional'
  );
  has(
    html('rotation'),
    'Slot 5 starts at 21:00',
    'Group A 3/7',
    'Harbour Sprint 4 to run',
    'Quarry Climb 3 to run',
    'Group D is 4 min late',
    '21:25'
  );
  assert.ok(!plain(html('rotation')).includes('Group C is'), 'a car that has its laps already is no news');
  has(html('record'), 'Stage 4 · Snow Pass · running now', '47.05', '41.52', '41.86 +0.34', '19.84', '+0.68');
  has(html('overview'), '74 of 110 runs', '41.86 19 runs 43.52 0 of 19', '51.88 15 runs 53.17 1 of 15');
  has(html('rules'), '120 s a stage', 'Standing · S4 flying', '1 restart, then +5 s', 'First stage time');
  assert.deepEqual(F.rotation(sc)!.groups.map((g: Any) => [g.group, g.from, g.to]), [['A', 4, 5], ['B', 5, 4], ['C', 1, 3], ['D', 3, 2]]); // prettier-ignore
});

test('every card draws, with a rally and with an empty database', () => {
  for (const d of [tonight, home({ mode: 'none' })])
    for (const card of C.CARDS.filter((c: Any) => c.key !== 'start')) {
      const html = B.html(d, board(card.key));
      assert.ok(html.length > 60 && !/undefined|NaN|\[object/.test(html), `${card.key}: ${plain(html)}`);
    }
});

test('text of the database cannot become part of the page', () => {
  const evil = scene(x => (x.event.name = '<img src=x onerror=1>'));
  assert.ok(!Card.head(home({ scene: evil, state: 'planned' })).includes('<img src=x'));
  assert.ok(!B.html(home(), board('notes', { text: '<b onclick=1>hi</b>' })).includes('<b onclick'));
});

test('no rally: the ready-made starts; practice: the stage, the best time and the choices', () => {
  const none = Card.none(home({ mode: 'none' }), {
    last: { name: 'Night 2', date: '2026-11-24', cars: 19 },
    round: { champ: 'Winter Series', n: 4, of: 5 }
  });
  has(none, 'No rally yet', 'New rally', 'Night 2 · 24 Nov · 19 cars', 'Winter Series, round 4 of 5', 'Demo rally', 'Start the demo');
  has(Card.none(home({ mode: 'none' }), {}), 'Club night');
  const at = sc.event.stages[0],
    d = home({
      mode: 'practice', stages: sc.event.stages, drivers: [{ id: 'd', name: 'Ann Bee' }], cars: [{ id: 'c', model: 'Escort' }],
      practice: { stageId: at.id, driverId: 'd', carId: 'c', warmup: 0, runs: 5, ghost: true }
    }); // prettier-ignore
  const p = Card.practice(d, []);
  has(p, 'Forest Loop', 'Ann Bee', 'No time yet', 'Warm-up laps', 'Start practice run', 'never in rally results');
  assert.match(p, /data-hstep="warmup" data-by="-1" aria-label="Fewer" disabled/);
});

test('Customize: other cards per state until one is chosen, then the own grid everywhere', () => {
  const cards = (m: string) => C.gridFor({}, m).boards.map(C.cardOf);
  assert.deepEqual(cards('night').slice(0, 5), ['standings', 'rotation', 'record', 'overview', 'bests']);
  assert.deepEqual(cards('none'), ['last', 'countdown', 'glance']);
  assert.deepEqual(cards('practice'), ['fastest', 'mileage', 'milestones']);
  const r = Custom.change(C.gridFor({}, 'none'), 0, { dataset: { hcell: '1' }, value: 'h2h', type: 'select-one' });
  assert.equal(C.cardOf(r.grid.boards[1]), 'h2h');
  for (const m of ['night', 'none', 'practice']) assert.equal(C.cardOf(C.gridFor({ homeGrid: r.grid }, m).boards[1]), 'h2h');
  assert.equal(Custom.resize(r.grid, '2,2').cols, 2);
});

test('Next: red only for what stops the rally', () => {
  const levels = (s: Any, state: string) => F.checks(s, state).map((x: Any) => x.level);
  assert.deepEqual(F.checks(sc, 'running').map((x: Any) => [x.level, x.title]), [
    ['warn', 'Stage 2 has no group in time slot 4'], ['ok', '16 drivers, 22 cars in 4 groups'], ['ok', 'Default rulebook']
  ]); // prettier-ignore
  assert.ok(
    !levels(
      scene(x => (x.event.state = 'setup')),
      'planned'
    ).includes('bad')
  );
  const noClass = F.checks(
    scene(x => ((x.event.state = 'setup'), (x.event.entries[0].classId = ''))),
    'planned'
  );
  assert.ok(
    noClass.some((x: Any) => x.level === 'bad' && /class/.test(x.title)),
    JSON.stringify(noClass)
  );
  assert.equal(F.checks(null, null)[0].level, 'off', 'no rally is not a problem');
});

test('the three lights of a rally: Timing, Next, Network', () => {
  const stage = (n: number) => ({ stage: n, name: `Stage ${n}`, id: `s${n}` }),
    view = (n: number, o: Any) => ({ stage: stage(n), startType: 'standing', source: {}, device: { name: 'Board A', facts: { inputs: 'own' } }, roles: [{ label: 'Finish', where: 'A8' }], issues: [], level: 'ok', key: `F${n}`, keyNow: false, ...o }), // prettier-ignore
    bad = { level: 'bad', source: null, device: null, issues: [{ code: 'noSource', level: 'bad', text: 'not timed' }] },
    keys = { device: { name: 'Keyboard', facts: { inputs: 'next' } }, roles: [], keyNow: true };
  const timing = Check.timing([view(1, {}), view(2, bad), view(3, keys)]);
  assert.deepEqual(timing.map((x: Any) => [x.level, x.title]), [
    ['bad', 'Stage 2 Stage 2 · not timed'], ['ok', 'Board A'], ['ok', 'Keyboard backup F1–F2'], ['off', 'Keyboard F3']
  ]); // prettier-ignore
  assert.deepEqual(timing[1].inputs, [{ text: 'S1 finish', ok: true }]);
  assert.equal(Check.stages([view(2, bad)], true)[0].level, 'ok', 'the virtual hall times what has no source');
  const net = (o: Any) => Check.network({ on: false, screens: [], now: at2043.wall, ...o }).map((x: Any) => x.level);
  assert.deepEqual(net({}), ['off', 'off'], 'not shared, no screen: a choice');
  assert.deepEqual(net({ on: true, error: 'port in use', backup: { on: true, ok: false } }), ['warn', 'warn', 'off']);
  const rally = { name: 'Night 3', running: false, stages: 3, timed: 2, timing, next: F.checks(sc, 'running'), network: Check.network({ on: true, screens: ['Screen 2'], now: 0 }), foot: '16 drivers' }, // prettier-ignore
    c = RC.build({ rally });
  assert.deepEqual(c.lights, { timing: 'bad', race: 'warn', sharing: 'ok' });
  assert.match(RC.lightsHtml(c, false), /aria-label="Status: Timing: needs you, Next: good to know, Network: ready"><em>Not ready<\/em>/);
  assert.deepEqual(
    [...RC.panelHtml(c).matchAll(/data-sec="([a-z]+)"/g)].map(m => m[1]),
    ['timing', 'race', 'sharing']
  );
  has(RC.panelHtml(c), 'Timing · 3 stages', '2 of 3 timed', 'S1 finish', '16 drivers');
  assert.equal(RC.build({ rally: { ...rally, name: '', timing: [], next: F.checks(null, null) } }).word, 'No rally');
});
export type {};
