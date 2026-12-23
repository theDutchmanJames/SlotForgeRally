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
    'Pieter Jansen · Subaru Impreza Rally',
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
      // (the sample night has every game system off: their cards are not there)
      if (card.system) {
        assert.equal(html, '', card.key);
        continue;
      }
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

// the sample night with the game systems on, 20:27: car 7 and car 5 of group A are at service (tools/qa/fixtures/service-scene.cts)
const Night = require('../tools/qa/fixtures/service-scene.cts'),
  G = require('../renderer/rallygame.js'),
  HomeGame = require('../renderer/home/homegame.js');
function withGame(x: Any, change: (event: Any) => void = () => {}): Any {
  change(x.snapshot.event);
  const clock = Run.clock({ wall: x.wall, us: x.snapshot.nowUs, steady: () => 0 });
  return Run.create({ hall: H.restore(x.snapshot, clock.nowUs()), clock, store: Store.memory(), records: x.records }).scene(3);
}

test('Weather and Tyres are only offered, and only drawn, while the rulebook of the rally has them on', () => {
  const s = withGame(Night.service()),
    keys = (on: string[]) => C.available(C.gridFor({}, 'none'), 0, on).map((c: Any) => c.key),
    cards = (on: string[]) => C.gridFor({}, 'night', on).boards.map(C.cardOf);
  assert.deepEqual(HomeGame.on(sc), []);
  assert.deepEqual(HomeGame.on(s), ['service', 'fuel', 'tyres', 'damage', 'weather']);
  assert.ok(!keys([]).includes('raweather') && !keys([]).includes('ratyres'));
  assert.ok(keys(['weather']).includes('raweather') && !keys(['weather']).includes('ratyres'));
  // without a choice of your own they stand on Home when they are on
  assert.deepEqual(cards([]), ['standings', 'rotation', 'record', 'overview', 'bests', 'notes', 'rules']);
  assert.deepEqual(cards(['weather']), ['standings', 'rotation', 'record', 'overview', 'raweather', 'notes', 'rules']);
  assert.deepEqual(cards(['weather', 'tyres']).slice(2, 5), ['raweather', 'ratyres', 'record']);
  // a grid of your own keeps its cell when the system goes off; Customize says why it is empty
  const own = C.setCard(C.gridFor({}, 'none'), 0, 'raweather');
  assert.equal(C.cardOf(C.gridFor({ homeGrid: own }, 'night').boards[0]), 'raweather');
  assert.match(Custom.html(own, 0, false, []), /selected>Weather \(off in this rally\)/);
  assert.ok(!Custom.html(own, 0, false, ['weather']).includes('off in this rally'));
});

test('the Weather card: what the engine says per stage, and what it is worth', () => {
  const s = withGame(Night.service()),
    html = B.html(home({ scene: s, state: 'running' }), board('raweather')),
    x = G.ofScene(s);
  for (const st of s.event.stages) has(html, `S${st.stage} ${G.weatherAt(x, st.stage, s.event.slot).text}`);
  has(html, 'Simulated · show only', `Seed ${s.event.seed}`, 'never changes a time');
  const hand = withGame(Night.service({ weather: { mode: 'clock', from: 'hand' } }), e => (e.weather = { 4: 'snow' }));
  has(
    B.html(home({ scene: hand, state: 'running' }), board('raweather')),
    'Snow Stage 4 now',
    'By hand · on the clock',
    'Set by the Director'
  );
});

test('the Tyres card: the set that is on, the one that came off, the new sets, and what a puncture cost', () => {
  const card = { tyres: 'gravelSoft', fuelL: 18, repair: ['suspension'], by: 'Director', wall: 0 },
    s = withGame(Night.service(), e => (e.service['e7@1'] = card)),
    html = B.html(home({ scene: s, state: 'running' }), board('ratyres', { count: '3' }));
  // car 7 of the worked example: 26 % at the start and three stages of 12 % = 62 %; the second of three sets
  has(html, '7 Lancia 037 · Lotte Visser · fuel 18 L · repair: suspension, level 1 (6 min)', 'ON Gravel soft · new 0 % worn · fitted at service', 'Gravel soft 62 % worn · taken off', '1 new set left of 3 for the rally', 'On the clock', '30 min service'); // prettier-ignore
  assert.ok(plain(html).indexOf('Lancia 037') < plain(html).indexOf('nothing chosen yet'), 'the car with a card comes first');
  // 52.18 + 1.22 = 53.40 (ENGINE-SPEC §9.5), and the same shown only
  const all = { count: '10' },
    flat = (mode: string) => B.html(home({ scene: withGame(Night.puncture(mode)), state: 'running' }), board('ratyres', all));
  has(flat('clock'), 'Puncture on Stage 3 Measured 52.18 + tyres 1.22 = stage time 53.40');
  has(flat('show'), 'Puncture on Stage 3 Stage time 52.18 +1.22 shown, not counted', 'no time changes');
  const evil = withGame(Night.service(), e => e.entries.forEach((x: Any) => (x.carName = x.driverName = '<img src=x>')));
  assert.ok(!B.html(home({ scene: evil, state: 'running' }), board('ratyres')).includes('<img src=x>'));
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
  assert.deepEqual(
    net({ troubles: [{ what: 'monitor', no: 2, monitor: 3 }] }),
    ['warn', 'off', 'off'],
    'a live screen without its monitor'
  );
  assert.equal(Check.network({ on: false, screens: [], now: 0, troubles: [{ what: 'stage', no: 4 }] })[0].title, 'Screen 4 has no stage');
  assert.equal(Check.network({ on: false, screens: [], now: 0, troubles: [{ what: 'page', no: 4 }] })[0].title, 'Screen 4 did not open');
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
test('the next round of a championship: 19:00 and the stages of the last rally, unless something else is chosen', () => {
  const all = ['a', 'b', 'c', 'd', 'e', 'f'].map(id => ({ id }));
  assert.deepEqual([F.roundTime(undefined), F.roundTime('20:15'), F.roundTime('25:00'), F.roundTime('7:00')], ['19:00', '20:15', '19:00', '19:00']); // prettier-ignore
  assert.deepEqual(F.roundStages([{ id: 'c' }, { id: 'a' }], all), ['c', 'a']);
  assert.deepEqual(F.roundStages(null, all), ['a', 'b', 'c', 'd', 'e']);
  assert.equal(F.roundPicked(['c', 'a'], [{ id: 'c' }, { id: 'a' }]), null, 'the same: copied as they were');
  assert.deepEqual(F.roundPicked(['c', 'b'], [{ id: 'c' }, { id: 'a' }]), ['c', 'b']);
  assert.deepEqual(F.roundPicked(['a'], null), ['a']);
});
