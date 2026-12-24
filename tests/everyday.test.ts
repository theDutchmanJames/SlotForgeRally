// Entering cars and the settings around a rally night, as they are used: the rules of the rulebook for every way of entering (a list, the championship, the
// next round of Home), New rally that follows its rulebook, points as they are typed, and the words of the desk, of App Settings and of the setup guide.
process.env.TZ = 'Europe/Amsterdam'; // (a time on a screen is the time of the hall, not UTC)
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const E = require('../renderer/rally/event.js'),
  Rules = require('../renderer/rally/rulebook.js'),
  Rec = require('../renderer/rallyrecords.js'),
  Forms = require('../renderer/setup/eventforms.js'),
  Check = require('../renderer/setup/eventcheck.js'),
  Wiz = require('../renderer/setup/eventwizard.js'),
  UI = require('../renderer/setup/rulebookui.js'),
  Words = require('../renderer/setup/rulebookwords.js'),
  Facts = require('../renderer/home/homefacts.js'),
  Boards = require('../renderer/home/homeboards.js'),
  Desk = require('../renderer/hall/stagedesk.js');
const { code, has } = require('./source.cjs');
type Any = any; // records of the database and of the engine

// ---- a small club: two classes of its own, one of them by year ----
const OLD = { id: 'old', name: 'Old Cars', rules: [{ field: 'firstRallied', op: '<', value: 1981 }] },
  NEW = { id: 'new', name: 'New Cars', rules: [{ field: 'firstRallied', op: '>=', value: 1981 }] };
const lists: Any = {
  drivers: [{ id: 'a', name: 'Anna', dateOfBirth: '2010-05-01' }, { id: 'b', name: 'Ben' }, { id: 'c', name: 'Cleo' }, { id: 'd', name: 'Dirk' }], // prettier-ignore
  slotcars: [
    { id: 'k1', manufacturer: 'Kade', model: 'One', firstRallied: 1975 },
    { id: 'k2', manufacturer: 'Kade', model: 'Two', firstRallied: 1995 },
    { id: 'k3', manufacturer: 'Kade', model: 'Three', firstRallied: 1970 },
    { id: 'k4', manufacturer: 'Kade', model: 'Four', firstRallied: 2001 }
  ],
  raceclasses: [{ id: 'old', name: 'Old Cars', yearTo: 1980 }, { id: 'new', name: 'New Cars', yearFrom: 1981 }], // prettier-ignore
  tracks: [{ id: 't1', name: 'Forest', type: 'lapLoop', laps: 3 }, { id: 't2', name: 'Quarry', type: 'lapLoop', laps: 2 }], // prettier-ignore
  rulebooks: [],
  championships: [],
  events: []
};
const cfgOf = (o: Any = {}): Any => Rules.resolve(null, o).cfg;
const event = (more: Any = {}): Any => E.create({ id: 'r', name: 'R', date: '2026-12-22', startWall: null, stages: [], classes: [OLD, NEW], ...more }); // prettier-ignore
const nos = (ev: Any) => ev.entries.map((e: Any) => [e.driverId, e.carId, e.no]);

// ---- entering a list ----
test('a car outside its class is stopped in a list of entries too, when the rulebook says block', () => {
  const rows = [{ driverId: 'a', carId: 'k1', classId: 'old' }, { driverId: 'b', carId: 'k2', classId: 'old' }], // prettier-ignore
    block = Forms.addRows(event(), rows, { cfg: cfgOf({ entries: { outsideClass: 'block' } }), lists });
  assert.deepEqual(nos(block.event), [['a', 'k1', 1]]);
  assert.deepEqual([block.added.length, block.problems.length], [1, 1]);
  assert.match(block.problems[0], /^Ben, Kade Two: left out\. /);
  const warn = Forms.addRows(event(), rows, { cfg: cfgOf({ entries: { outsideClass: 'warn' } }), lists });
  assert.equal(warn.event.entries.length, 2);
  assert.match(warn.problems[0], /^Ben, Kade Two: added as car 2\. /);
  assert.match(Forms.addedText(1, block.problems), /^1 entry added\.\nBen, Kade Two: left out/);
});
test('the car limits count in a list, line by line, and say the class by its name', () => {
  const r = Forms.addRows(event(), [{ driverId: 'a', carId: 'k1', classId: 'old' }, { driverId: 'a', carId: 'k3', classId: 'old' }], { cfg: cfgOf({ entries: { perClassPerDriver: 1, overLimit: 'block' } }), lists }); // prettier-ignore
  assert.equal(r.event.entries.length, 1);
  assert.match(r.problems[0], /1 car in Old Cars/);
});
test('a number that a line brings stays with that line, also when an earlier line has none', () => {
  const r = Forms.addRows(event(), [{ driverId: 'a', carId: 'k1', classId: 'old' }, { driverId: 'b', carId: 'k2', classId: 'new', no: 1 }, { driverId: 'c', carId: 'k3', classId: 'old', no: 1 }], { cfg: cfgOf(), lists }); // prettier-ignore
  assert.deepEqual(nos(r.event), [['a', 'k1', 2], ['b', 'k2', 1], ['c', 'k3', 3]]); // prettier-ignore
  assert.equal(new Set(r.event.entries.map((e: Any) => e.entryId)).size, 3);
});
test('the check of a rally sees a car that is outside its class', () => {
  const ev = Forms.addRows(event(), [{ driverId: 'b', carId: 'k2', classId: 'old' }], { cfg: cfgOf(), lists }).event,
    line = (rule: string, cars?: Any) => Check.lines(ev, cfgOf({ entries: { outsideClass: rule } }), cars ? { cars } : {}).find((l: Any) => l.id === 'outside'); // prettier-ignore
  assert.equal(line('warn', lists.slotcars).level, 'look');
  assert.equal(line('block', lists.slotcars).level, 'block');
  assert.match(line('warn', lists.slotcars).title, /Car 1 does not fit its class/);
  assert.equal(line('warn'), undefined, 'without the cars of the Database nothing is said');
});

// ---- a block of a hundred per class ----
test('classBlocks: every class of the rally has its own hundred, also the ones the rulebook does not have', () => {
  const cfg = cfgOf({ entries: { carNumbers: 'classBlocks' } }),
    r = Forms.addRows(event(), [{ driverId: 'a', carId: 'k1', classId: 'old' }, { driverId: 'b', carId: 'k2', classId: 'new' }, { driverId: 'c', carId: 'k3', classId: 'old' }, { driverId: 'd', carId: 'k4', classId: 'new' }], { cfg, lists }); // prettier-ignore
  assert.deepEqual(r.event.entries.map((e: Any) => e.no), [101, 201, 102, 202]); // prettier-ignore
  // with classes of the rulebook in the rally these keep the hundred they always had
  const book = cfg.entries.classes,
    next = (classId: string, classes: Any[]) => E.nextNumber([], { classId, driverId: 'a' }, cfg, { classes });
  assert.deepEqual([next(book[2].id, [book[2], OLD]), next('old', [book[2], OLD])], [301, (book.length + 1) * 100 + 1]);
  assert.equal(E.addEntry(event(), { entryId: 'x', driverId: 'b', carId: 'k2', classId: 'new' }, cfg, { wall: 0, by: 'Director' }).entry.no, 201); // prettier-ignore
});

// ---- New rally ----
const book = (id: string, more: Any = {}) => ({ id, name: id, ...more });
const withBooks = (...rulebooks: Any[]): Any => ({ ...lists, rulebooks });
test('New rally takes the classes of the rulebook that is chosen, until they are ticked by hand', () => {
  const own = withBooks(book('oldies', { 'entries.classes': [OLD] }), book('none', { 'entries.classes': [] })),
    d = Wiz.fresh(own, Date.UTC(2026, 11, 22, 12));
  assert.deepEqual(d.classes, ['old', 'new'], 'the database has none of the Default classes: all of its own');
  assert.deepEqual(Wiz.withBook(d, 'oldies', own).classes, ['old']);
  assert.deepEqual(Wiz.withBook(d, 'none', own).classes, []);
  assert.deepEqual(Wiz.withBook({ ...d, classed: true }, 'oldies', own).classes, ['old', 'new']);
  // a class that somebody is entered in stays
  const { d: on } = Wiz.withRows(d, own, [{ driverId: 'b', carId: 'k2', classId: 'new' }]);
  assert.deepEqual(Wiz.withBook(on, 'oldies', own).classes, ['old', 'new']);
  const champ = { ...own, championships: [{ id: 'c', rulebook: 'oldies', rounds: [] }] };
  assert.deepEqual(Wiz.withChamp(d, 'c', champ).classes, ['old'], 'also when the championship brings the rulebook');
});
test('New rally: another rulebook says again who is a junior, and makes the groups again', () => {
  const own = withBooks(
      book('young', { 'entries.juniorBy': 'age', 'entries.juniorMaxAge': 17 }),
      book('adult', { 'entries.juniorBy': 'age', 'entries.juniorMaxAge': 12 }),
      book('pairs', { 'groups.size': 2 }),
      book('four', { 'groups.size': 4 })
    ),
    rows = lists.drivers.map((x: Any, i: number) => ({ driverId: x.id, carId: `k${i + 1}`, classId: i % 2 ? 'new' : 'old' })),
    start = { ...Wiz.fresh(own, Date.UTC(2026, 11, 22, 12)), date: '2026-12-22', stages: [{ id: 't1' }, { id: 't2' }] },
    d = Wiz.withRows(Wiz.withBook(start, 'young', own), own, rows).d,
    young = (x: Any) => x.entries.filter((e: Any) => e.tags.includes('junior')).map((e: Any) => e.driverId);
  assert.deepEqual(young(d), ['a']);
  assert.deepEqual(young(Wiz.withBook(d, 'adult', own)), []);
  const pairs = Wiz.grouped(Wiz.withBook(d, 'pairs', own), own),
    four = Wiz.withBook(pairs, 'four', own);
  assert.deepEqual(pairs.groups.map((g: Any) => g.driverIds.length), [2, 2]); // prettier-ignore
  assert.deepEqual(four.groups.map((g: Any) => g.driverIds.length), [4]); // prettier-ignore
  assert.deepEqual(Wiz.withBook({ ...d, groups: [] }, 'four', own).groups, [], 'no groups yet: none are made');
});

// ---- the next round, from Home ----
test('the next round: the car of the list, of the last rally or of the last run, and never just any car', () => {
  const old = [
      { entryId: 'e1', driverId: 'b', carId: 'k2', classId: 'new', no: 7, checkIn: 'in' },
      { entryId: 'e2', driverId: 'b', carId: 'gone', classId: 'new', no: 8, checkIn: 'in' },
      { entryId: 'e3', driverId: 'b', carId: 'k4', classId: 'new', no: 9, checkIn: 'wd' }
    ],
    roster = [
      { driverId: 'a', carId: 'k1', classId: 'old', no: 5, from: 1 },
      { driverId: 'b', no: 21, from: 1 },
      { driverId: 'c', no: 0, from: 1 },
      { driverId: 'd', no: 0, from: 1 }
    ],
    r = Facts.roundRows(roster, { drivers: lists.drivers, slotcars: lists.slotcars, classes: [OLD, NEW], old, cars: { c: 'k3' } });
  assert.deepEqual(r.rows.map((x: Any) => [x.driverId, x.carId, x.classId, x.no || 0]), [['a', 'k1', 'old', 5], ['b', 'k2', 'new', 21], ['c', 'k3', 'old', 0]]); // prettier-ignore
  assert.deepEqual(r.noCar, ['Dirk']);
  const page = code('renderer/home/homepage.js');
  assert.match(page, /HomeFacts\.roundRows\(/);
  assert.match(page, /EventForms\.addRows\(/);
});
test('a rally without classes can start from Home', () => {
  const ev = { ...Forms.addRows(event({ classes: [] }), [{ driverId: 'a', carId: 'k1', classId: '' }], { cfg: cfgOf(), lists }).event, stages: [{ id: 't1', name: 'Forest' }] }, // prettier-ignore
    titles = (classes: Any[]) => {
      try {
        return Facts.checks({ event: { ...ev, classes }, cfg: cfgOf(), hall: null, view: {}, stages: [] }, 'planned').map(
          (x: Any) => x.title
        );
      } catch (e) {
        return [String(e)];
      }
    };
  assert.ok(titles([OLD]).some((x: string) => /without a class/.test(x)), titles([OLD]).join()); // prettier-ignore
  assert.ok(!titles([]).some((x: string) => /without a class|Error/.test(x)), titles([]).join());
});

// ---- the rulebook editor ----
test('points are read as they are typed: with commas, dashes or spaces, and a decimal comma where it can only be one', () => {
  const read = (typed: string) => UI.setRule(Rec.flat(Rules.DEFAULT), 'champ.points', typed, { classes: [], tags: [] })['champ.points'];
  assert.deepEqual(read('25,20,16'), [25, 20, 16]);
  assert.deepEqual(read('3,2,1'), [3, 2, 1]);
  assert.deepEqual(read('25, 20, 16'), [25, 20, 16]);
  assert.deepEqual(read('25-20-16'), [25, 20, 16]);
  assert.deepEqual(read('10,5'), [10, 5]);
  assert.deepEqual(read('2,5 1'), [2.5, 1]);
  assert.deepEqual(read('25,20,16 10'), [25, 20, 16, 10]);
  assert.deepEqual(read('2.5, 1'), [2.5, 1]);
});
test('late to the line is only promised when the call is repeated', () => {
  const sheet = (o: Any) => Rules.describe(cfgOf(o)).join(' '),
    card = (o: Any) => Words.status('penalties', cfgOf(o)),
    editor = (values: Any) => UI.rulesHtml({ values: { ...Rec.flat(Rules.DEFAULT), ...values }, base: Rec.flat(Rules.DEFAULT), baseName: 'Default', group: 'penalties', find: '', mode: 'rulebook', advanced: true }); // prettier-ignore
  assert.match(sheet({}), /Late to the line after the call was repeated twice: \+10 s/);
  assert.doesNotMatch(sheet({ run: { callRepeatSec: 0 } }), /Late to the line/i);
  assert.doesNotMatch(sheet({ penalties: { lateToLineSec: 0 } }), /Late to the line/i);
  assert.doesNotMatch(editor({}), /Never offered now/);
  assert.match(editor({ 'run.callRepeatSec': 0 }), /Never offered now/);
  assert.match(card({}), /Late to the line \+/);
  assert.match(card({ run: { callRepeatSec: 0 } }), /No penalty for late to the line/);
});

// ---- the desk ----
test('jump start: the penalty is announced when the next one gives it, not before', () => {
  const say = (jumps: number, jump: Any) => {
    const cfg = cfgOf({ run: { jump } }),
      b = Desk.band({ state: 'JumpStart', stage: 1, entryId: 'e1', next: [], jumps }, { cfgOf: () => cfg, cfg, entry: () => null, event: event(), view: {}, where: [] }); // prettier-ignore
    return `${b.sub} | ${b.side}`.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  };
  const two = { mode: 'restartThenPenalty', restarts: 2, penaltySec: 10 };
  assert.match(say(1, two), /1 more free restart .*Restart 1 of 2/);
  assert.doesNotMatch(say(1, two), /next time \+10 s/);
  assert.match(say(2, two), /next time \+10 s .*Restart 2 of 2/);
  assert.doesNotMatch(say(2, { ...two, mode: 'restart', restarts: 1 }), /2 of 1|\+10 s/);
});
test('the desk shows the key that really times its stage', () => {
  const sc = (key: string | null): Any => ({ source: () => (key === null ? null : { key }) });
  assert.deepEqual([Desk.timingKey(sc('K'), 1), Desk.timingKey(sc('K'), 6), Desk.timingKey(sc(''), 2), Desk.timingKey(sc(null), 3), Desk.timingKey(sc(null), 6)], ['K', 'K', '', 'F3', '']); // prettier-ignore
});
test('the time after Final is the time of the hall', () => {
  assert.equal(require('../renderer/hall/halltext.js').hm(Date.UTC(2026, 11, 22, 21, 40)), '22:40');
  assert.ok(has(code('renderer/hall/hallcontrol.js'), 'saved = T.hm(s.clock.wall())'));
});

// ---- the setup guide again ----
test('the setup guide does not start again behind an open rally: it says to close that first, and nothing is saved', async () => {
  const g = globalThis as Any,
    was = Object.fromEntries(['state', 'api', 'Dialog', 'HallControl', 'render'].map(k => [k, g[k]])),
    said: string[] = [],
    saved: Any[] = [];
  let open: Any = { hall: { event: () => ({ name: 'Winter Stages' }) } };
  Object.assign(g, {
    state: { settings: {}, tab: 'settings' },
    api: { setSettings: async (p: Any) => (saved.push(p), p) },
    Dialog: { alert: async (t: string) => void said.push(t) },
    HallControl: { session: () => open },
    render: async () => {}
  });
  try {
    const W = require('../renderer/setupwizard.js');
    assert.equal(await W.again(), false);
    assert.deepEqual([saved.length, g.state.tab], [0, 'settings']);
    assert.match(said[0], /"Winter Stages" is open.*Close that rally first/);
    open = null;
    assert.equal(await W.again(), true);
    assert.deepEqual([saved, g.state.tab, said.length], [[{ setupGuide: { step: 0 } }], 'home', 1]);
  } finally {
    Object.assign(g, was);
  }
  for (const f of ['app', 'mainbar', 'home/homepage']) {
    const c = code(`renderer/${f}.js`);
    assert.ok(has(c, 'SetupWizard.again()'), f);
    assert.ok(!/setupGuide: ?\{ ?step: ?0/.test(c), f);
  }
});

// ---- words of the lap-race app ----
test('no page names a part of the lap-race app, or a place in App Settings that is not there', () => {
  const files = ['app', 'generalpage', 'widgetsettings', 'widgetpanel', 'themeui', 'mainbar', 'database', 'database/fields', 'setup/rallysetup', 'settingsoverview', 'home/homepage']; // prettier-ignore
  for (const f of files) {
    const c = code(`renderer/${f}.js`).replace(/^ *\/\/.*$/gm, '');
    for (const w of [
      'Live Race',
      'Lap Highlights',
      'Race-state',
      'race states',
      'GT3',
      'Race Class',
      'follow the race',
      'App Settings, Database'
    ])
      // prettier-ignore
      assert.ok(!c.includes(w), `${f}: ${w}`);
  }
  assert.doesNotMatch(require('../main/rally-read.js').NEEDS_SQLITE, /Convert it/, 'there is no button that converts');
});
export type {};

// ---- a rally that is there already ----
test('a rally takes another rulebook until it starts: its classes and juniors follow, its entries stay', () => {
  const l = withBooks(
    book('one', { 'entries.classes': [OLD] }),
    book('two', { 'entries.classes': [NEW], 'entries.juniorBy': 'age', 'entries.juniorMaxAge': 17, 'groups.mode': 'free' })
  );
  const rec: Any = Rec.eventDraft(
    {
      id: 'ev', name: 'Tonight', date: '2026-12-22', state: 'checkin', rulebookId: 'one', overrides: { 'run.maxTimeSec': 90 }, stages: [{ id: 't1' }, { id: 't2' }], classes: [OLD],
      entries: [{ entryId: 'e1', no: 1, driverId: 'a', driverName: 'Anna', carId: 'k1', carName: 'Kade One', classId: 'old', groupId: 'A', tags: [], rtr: false, checkIn: 'in', scrut: [], parc: [] }]
    },
    l
  ); // prettier-ignore
  assert.ok(rec.rotation, 'a rotation of the old rulebook');
  const next: Any = Wiz.rebook(rec, 'two', l);
  assert.equal(next.rulebookId, 'two');
  assert.deepEqual(next.overrides, {});
  assert.deepEqual(
    next.classes.map((c: Any) => c.id),
    ['old', 'new']
  ); // prettier-ignore -- (Old Cars has a car in it)
  assert.deepEqual(next.entries[0].tags, ['junior']);
  assert.equal(next.entries[0].checkIn, 'in');
  assert.equal(next.rotation, null);
  assert.equal(rec.rulebookId, 'one', 'the record itself is not changed');
  // (classes chosen by hand stay as they are; a rally that has started keeps its rules)
  assert.deepEqual(Wiz.rebook({ ...rec, classes: [OLD, NEW] }, 'two', l).classes.map((c: Any) => c.id), ['old', 'new']); // prettier-ignore
  assert.deepEqual(Wiz.rebook({ ...rec, classes: [], entries: [] }, 'two', l).classes, []);
  assert.equal(Wiz.rebook({ ...rec, state: 'running' }, 'two', l).rulebookId, 'one');
  assert.deepEqual(Wiz.bookList(l).map((b: Any) => b[0]), ['default', 'one', 'two']); // prettier-ignore
});

test('a rally without classes: Home says so in the standings, and the desk does not speak of a class', () => {
  const Scene = require('../tools/qa/fixtures/hall-scene.cts'),
    Devices = {
      Devices: require('../renderer/devices.js'),
      DeviceFacts: require('../renderer/devicefacts.js'),
      DsTiming: require('../renderer/dstiming.js'),
      Hardware: require('../renderer/hardware.js'),
      LapBoxes: require('../renderer/lapboxes.js'),
      RallyStage: require('../renderer/rally/stage.js'),
      StageSources: require('../renderer/stagesources.js'),
      FakeBoards: require('./fixtures/rally/fakeboard.ts')
    },
    Run = require('../renderer/hall/hallrun.js');
  const x = structuredClone(Scene.at2043());
  x.snapshot.event.classes = [];
  const clock = Run.clock({ wall: x.wall, us: x.snapshot.nowUs, steady: () => 0 }),
    hall = require('../renderer/rally/hall.js').restore(x.snapshot, clock.nowUs()),
    { stageSources } = Scene.devices(Devices, x.snapshot.event.stages),
    scene = Run.create({ hall, clock, store: require('../renderer/hall/hallstore.js').memory(), timing: { settings: () => ({ stageSources }) }, records: x.records }).scene(3); // prettier-ignore
  const card = (by: string) => Boards.html({ scene, nights: [] }, { opt: { card: 'standings', by } });
  has(card('class'), 'This rally has no classes.');
  assert.ok(!card('group').includes('This rally has no'));
  for (const stage of [1, 2, 3, 4, 5])
    assert.doesNotMatch(
      Desk.html(stage, scene) + Object.values(Desk.bigParts(stage, scene)).join(),
      /Class<|in this class|class leader|P\d class|in class/,
      `stage ${stage}`
    );
});

test('Home says the car limit there is, and a max time of one stage', () => {
  const night = (over: Any, more: Any = {}) => {
    const c = cfgOf(over),
      ev = event({ stages: [{ stage: 1, id: 't1', name: 'Forest' }, { stage: 2, id: 't2', name: 'Quarry', overrides: { run: { maxTimeSec: 45 } } }], ...more }); // prettier-ignore
    return { event: ev, cfg: c, cfgOf: (n: number) => (n === 2 ? cfgOf({ ...over, 'run.maxTimeSec': 45 }) : c), results: [], rows: () => [], entry: () => null }; // prettier-ignore
  };
  const rules = (over: Any, more?: Any) => Boards.html({ scene: night(over, more), nights: [] }, { id: 'x', card: 'rules' });
  has(rules({}), '120 s a stage · S2 45 s', 'At most 1 car a class');
  has(rules({ 'entries.perClassPerDriver': 0, 'entries.perDriver': 2 }), 'At most 2 cars a driver');
  has(rules({ 'entries.perClassPerDriver': 1, 'entries.perDriver': 2 }), 'At most 1 car a class, 2 cars a driver');
  has(rules({ 'entries.perClassPerDriver': 3, 'entries.perDriver': 2 }, { classes: [] }), 'At most 2 cars a driver');
  has(rules({ 'entries.perClassPerDriver': 0 }), 'As many cars as you like');
});
