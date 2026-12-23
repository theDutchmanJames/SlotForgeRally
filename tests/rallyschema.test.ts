'use strict';
// The rally records of the database (schema.ts, rally-schema.ts), their form fields (renderer/rallyforms.ts), and the way to the engine and back
// (renderer/rallyrecords.ts). The data is the sample evening (tests/fixtures/rally).
const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const schema = require('../schema.js'),
  Database = require('../db'),
  Rules = require('../renderer/rally/rulebook.js'),
  Ev = require('../renderer/rally/event.js'),
  Rot = require('../renderer/rally/rotation.js'),
  Champ = require('../renderer/rally/championship.js'),
  LapChamp = require('../renderer/championship.js'),
  R = require('../renderer/rallyrecords.js'),
  Forms = require('../renderer/rallyforms.js'),
  W = require('./fixtures/rally/winter-event.ts'),
  Load = require('../tools/qa/fixtures/load-rally.cts');
type Any = any; // records and engine shapes, as the tests read them
const plain = (v: Any) => JSON.parse(JSON.stringify(v));
const cat = Load.fixture('now').catalogue;
const field = (e: string, key: string) => schema[e].fields.find((f: Any) => f.key === key);

test('the schema: every label says stage, a field per rule with its own default, groups and rails that hold every field', () => {
  assert.deepEqual([schema.tracks.label, schema.tracks.plural, schema.raceclasses.label, schema.events.plural, schema.rulebooks.plural], ['Stage', 'Stages', 'Class', 'Rallies', 'Rulebooks']); // prettier-ignore
  const rules = schema.rulebooks.fields.filter((f: Any) => f.type === 'rallyrule');
  assert.deepEqual(rules.map((f: Any) => f.key), Rules.SCHEMA.map((f: Any) => f.path)); // prettier-ignore
  for (const f of rules) assert.deepEqual(f.default, Rules.get(Rules.DEFAULT, f.key), f.key);
  for (const e of ['tracks', 'slotcars', 'drivers', 'rulebooks', 'events']) {
    const groups = new Set(schema[e].groups.map((g: Any) => g.id)),
      rail = schema[e].rail.flatMap((x: Any) => x.groups);
    assert.deepEqual([...groups].filter(g => !rail.includes(g)), [], e); // prettier-ignore
    for (const f of schema[e].fields) assert.ok(groups.has(f.group), `${e}.${f.key}`);
    assert.equal(new Set(schema[e].fields.map((f: Any) => f.key)).size, schema[e].fields.length, e);
  }
  plain(schema); // (it goes to the page: nothing in it that cannot)
  assert.deepEqual(structuredClone(schema.rulebooks.fields.length), schema.rulebooks.fields.length);
  const stage = Object.fromEntries(schema.tracks.fields.map((f: Any) => [f.key, f.default]));
  assert.deepEqual([stage.type, stage.laps, stage.splits, stage.surface, stage.finishBy], ['lapLoop', 3, 0, 'tarmac', 'beam']);
  for (const [e, key] of [['drivers', 'junior'], ['slotcars', 'rtr']]) assert.equal(field(e, key).ui, 'switch'); // prettier-ignore
});

test('the built-in rulebook: always there, always the one of the engine, and read-only; a copy is a full rulebook', (t: import('node:test').TestContext) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-schema-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const db = new Database(path.join(dir, 'db.json')),
    built = db.list('rulebooks')[0];
  assert.deepEqual([built.id, built.builtin, built.name], ['default', true, 'Default rulebook']);
  assert.deepEqual(R.rulebookOf({ ...built, 'run.maxTimeSec': 5 }), plain(Rules.DEFAULT), 'what its record says does not count');
  assert.throws(() => db.update('rulebooks', 'default', { name: 'Mine' }), /built in/);
  assert.throws(() => db.remove('rulebooks', 'default'), /built in/);
  const copy = db.add('rulebooks', { ...R.rulebookRecord(R.rulebookOf(built), 'Short nights'), 'run.maxTimeSec': 90 });
  assert.deepEqual(R.differences(copy).map((d: Any) => [d.path, d.from, d.to]), [['run.maxTimeSec', 120, 90]]); // prettier-ignore
  const book = R.rulebookOf(copy);
  assert.deepEqual([book.id, book.name, book.run.maxTimeSec, book.run.lights], [copy.id, 'Short nights', 90, Rules.DEFAULT.run.lights]);
  assert.equal(Rules.resolve(book).cfg.run.maxTimeSec, 90);
  // what does not fit is made to fit
  assert.equal(R.rulebookOf({ id: 'x', name: 'X', 'run.maxTimeSec': 'long', 'timing.dp': 9 }).run.maxTimeSec, 120);
  assert.deepEqual(R.differences(built), []);
  // (opened again: not a second one)
  assert.equal(new Database(path.join(dir, 'db.json')).list('rulebooks').filter((r: Any) => r.id === 'default').length, 1);
});

test('stages, classes and cars of the records are the ones of DATA for the engine', () => {
  for (const [i, s] of cat.tracks.entries()) {
    const want = W.STAGES[i],
      got = R.stageOf(s, i + 1);
    for (const k of ['stage', 'id', 'name', 'colour', 'type', 'lengthM', 'surface', 'lanes', 'scale']) assert.deepEqual(got[k], want[k], `${s.id}.${k}`); // prettier-ignore
    assert.deepEqual([got.laps, got.splits], [want.laps ?? 1, want.splits ?? 0], s.id);
  }
  assert.deepEqual(R.stageOf(cat.tracks[3]).overrides, { 'run.startType': 'flying' });
  assert.deepEqual([R.stageOf(cat.tracks[0]).lightsBy, R.stageOf(cat.tracks[3]).lightsBy], ['board', 'software']);
  // (the club has the classes of a new database: the years and axles of DATA with the magnet and motor of its checklist, database.html §5)
  assert.deepEqual(cat.raceclasses.map(R.classOf), R.defaultClasses().map(R.classOf));
  const measured = (c: Any) => ({ ...c, rules: c.rules.filter((r: Any) => ['firstRallied', 'rearAxleMm'].includes(r.field)) });
  assert.deepEqual(cat.raceclasses.map(R.classOf).map(measured), W.CLASSES);
  assert.deepEqual(R.defaultClasses().map(R.classOf).map(measured), plain(Rules.DEFAULT.entries.classes), 'a new database starts with the years and axles of the default rulebook'); // prettier-ignore
  assert.deepEqual(R.defaultClasses().map((c: Any) => [c.id, c.magnets, c.motorType]), [['classic', 'no', 'inline'], ['80s90s', 'no', 'inline'], ['modern', 'no', 'angled']]); // prettier-ignore
  assert.deepEqual(
    R.defaultClasses()
      .map(R.classOf)
      .map(R.classRecord)
      .map((c: Any) => c.motorType),
    ['inline', 'inline', 'angled'],
    'there and back'
  );
  // a car as the class rules see it: every car of DATA fits its class
  for (const c of cat.slotcars) assert.equal(Ev.eligible(R.carOf(c), R.classOf(cat.raceclasses.find((k: Any) => k.id === c.raceClass))).ok, true, c.model); // prettier-ignore
  for (const c of cat.slotcars) assert.deepEqual(Ev.eligible(R.carOf(c), R.classOf(cat.raceclasses.find((k: Any) => k.id === c.raceClass))).unknown, [], c.model + ' is filled in'); // prettier-ignore
  assert.deepEqual(plain(R.carOf({ id: 'c', manufacturer: 'Ford', model: 'Escort', firstRallied: '1975', rearAxleMm: '57,4', rtr: 'yes', custom: { x: 1 } })), { x: 1, carId: 'c', name: 'Ford Escort', firstRallied: 1975, rearAxleMm: 57.4, rtr: true }); // prettier-ignore
  // an old lap race track is a lap loop
  const old = R.stageOf({ id: 't', name: 'Old', lanes: 4, scale: '1:24', surface: 'Carrera' });
  assert.deepEqual([old.type, old.laps, old.lanes, old.scale, old.surface], ['lapLoop', 3, 1, 24, 'tarmac']);
  assert.deepEqual(R.splitNames({ id: 'x', type: 'pointToPoint', splits: 2, splitNames: ['Bridge'] }), ['Bridge', 'Split 2']);
  assert.deepEqual([R.scaleOf('1/43'), R.scaleOf('HO'), R.scaleOf('')], [43, 87, undefined]);
});

test('the motor and the magnet of a car: not filled in is asked for, never refused, and the class still follows from the year and the axle', () => {
  const seeds = R.defaultClasses().map(R.classOf),
    [classic, eighties, modern] = seeds,
    car = (o: Any = {}) => R.carOf({ id: 'c', model: 'Car', firstRallied: 1975, rearAxleMm: 57, ...o }),
    see = (o: Any, k: Any) => {
      const e = Ev.eligible(car(o), k);
      return [e.ok, e.failed.map((f: Any) => f.field), e.unknown];
    };
  // a car from before (the switch was off, or the field was not there), and one of the setup guide
  for (const old of [{}, { motorInline: '' }]) assert.deepEqual(see(old, classic), [true, [], ['noMagnet', 'motorInline']]);
  assert.deepEqual(see({ motorInline: 'yes', noMagnet: 'yes' }, classic), [true, [], []], 'yes is an inline motor, as before');
  assert.deepEqual(see({ motorInline: 'sidewinder', noMagnet: 'yes' }, classic), [false, ['motorInline'], []]);
  assert.deepEqual(see({ motorInline: 'angled', noMagnet: 'yes' }, classic), [false, ['motorInline'], []]);
  const m = { firstRallied: 2005, rearAxleMm: 61, noMagnet: 'yes' };
  assert.deepEqual(
    ['yes', 'angled', 'sidewinder', ''].map(x => see({ ...m, motorInline: x }, modern)[0]),
    [true, true, false, true]
  );
  assert.equal(Ev.checkClass(car(), classic, Rules.resolve({ entries: { outsideClass: 'block' } }).cfg).level, null, 'also when the rulebook blocks'); // prettier-ignore
  // the class by year and axle; an open class does not take the car from its era
  const pick = (o: Any, l = seeds) => R.suggestClass(car(o), l)?.id;
  assert.deepEqual(
    [pick({}), pick({ firstRallied: 1985 }), pick({ firstRallied: 2005, rearAxleMm: 61 })],
    [classic.id, eighties.id, modern.id]
  );
  assert.equal(pick({}, [...seeds, { id: 'open', name: 'Open', rules: [] }]), classic.id);
  assert.equal(pick({ firstRallied: 1985, rearAxleMm: 70 }), undefined);
  assert.equal(pick({ motorInline: 'sidewinder' }), undefined, 'known and not allowed: no class');
  // a car with a field of its own called the same does not hide what is filled in
  assert.equal(car({ motorInline: 'angled', custom: { motorInline: 'x' } }).motorInline, false);
});

test('the motor item of the checklist has a new name: a rulebook from before is no different from the default, a name of its own stays', () => {
  const book = (label: string): Any => {
      const r = plain(R.rulebookRecord(null, 'Club')) as Any;
      r['control.checklist'].find((x: Any) => x.id === 'motor').label = label;
      return { id: 'b', ...r };
    },
    names = (r: Any) => R.rulebookOf(r).control.checklist.find((x: Any) => x.id === 'motor').label;
  assert.deepEqual([R.differences(book('Inline motor')), names(book('Inline motor'))], [[], 'Motor position']);
  assert.equal(names(book('Motor as in the kit')), 'Motor as in the kit');
  assert.equal(R.differences(book('Motor as in the kit')).length, 1);
});

test('junior by the tick or by the age on the day', () => {
  const cfg = (juniorBy: string) => Rules.resolve({ entries: { juniorBy, juniorMaxAge: 16 } }).cfg,
    d = { id: 'd', name: 'D', dateOfBirth: '2010-12-22' };
  assert.deepEqual([R.isJunior({ ...d, junior: 'yes' }, cfg('tick'), '2026-12-22'), R.isJunior(d, cfg('tick'), '2026-12-22')], [true, false]); // prettier-ignore
  assert.deepEqual(['2026-12-22', '2027-12-21', '2027-12-22'].map(day => R.isJunior(d, cfg('age'), day)), [true, true, false]); // prettier-ignore
});

test('an event that has not started follows the database; from the start on it is what was driven', () => {
  const stored = Load.fixture('now').rally.events.at(-1).event,
    lists = { ...plain(cat) };
  lists.tracks[1].name = 'Quarry Climb II';
  lists.tracks[1].length = 12;
  lists.drivers.find((d: Any) => d.id === 'eva-de-boer').name = 'Eva Boer';
  const running = R.eventOf({ ...stored, venue: 'Hall' }, lists);
  assert.deepEqual(running.event, stored, 'nothing changes, and what only the database keeps is not in it');
  const before = { ...plain(stored), state: 'setup', rulebookId: 'winter-series', overrides: {}, venue: 'Hall' };
  before.stages[1].own = { 'run.maxTimeSec': 60 };
  before.stages[1].slotMin = 30;
  const { event, rulebook } = R.eventOf(before, lists);
  assert.deepEqual([event.stages[1].name, event.stages[1].lengthM, event.stages[1].slotMin, event.stages[1].overrides], ['Quarry Climb II', 12, 30, { 'run.maxTimeSec': 60 }]); // prettier-ignore
  assert.equal(event.entries.find((e: Any) => e.no === 9).driverName, 'Eva Boer');
  assert.deepEqual([rulebook.name, rulebook.powerStage.on], ['Winter Series', true]);
  assert.deepEqual(event.championship, { id: 'winter-2026', round: 3 }, 'the championship says which round it is');
  assert.equal(R.eventOf({ ...before, rulebookId: 'default' }, lists).rulebook, null);
  // back to a record: venue and extra fields stay, and a rally that started keeps the rules it is driven with
  const rec = R.eventRecord({ ...event, state: 'running' }, null, { id: 'winter-3', venue: 'Hall', notes: 'Bring tape', custom: { a: 1 } });
  assert.deepEqual([rec.venue, rec.notes, rec.custom, rec.rulebook.id, rec.rulebook.builtin], ['Hall', 'Bring tape', { a: 1 }, 'default', undefined]); // prettier-ignore
  assert.equal(R.eventRecord(event, null).rulebook, null);
});

test('a championship: its rounds are rallies, given rounds count, and the season is the one of DATA §6', () => {
  const f = Load.fixture('final'),
    champ = f.catalogue.championships[0],
    c = R.champOf(champ);
  assert.deepEqual([c.rulebookId, c.rounds.length, c.rounds[2].eventId, c.roster.length], ['winter-series', 5, 'winter-3', 16]);
  const cfg = Rules.resolve(R.rulebookOf(f.catalogue.rulebooks[0])).cfg,
    e = f.rally.events.at(-1),
    rounds = [...R.givenRounds(champ), Champ.round(e.event, e.runs.map((x: Any) => x.run), cfg, c)]; // prettier-ignore
  const rows = Champ.standings(c, rounds, cfg).rows;
  assert.deepEqual(rows.map((r: Any) => [r.id, r.total, r.gap]), f.season.map((s: Any) => [s.driverId, s.points, s.gap])); // prettier-ignore
  // the championship page keeps what is the rally's, and an old championship stays as it was
  const kept = LapChamp.clean(champ, true);
  assert.deepEqual([kept.rounds[2].event, kept.rounds[0].scores.length, kept.rulebook], ['winter-3', 16, 'winter-series']);
  const old = LapChamp.clean({ name: 'Old', rounds: [{ name: 'R1', sessions: [] }], roster: [] });
  assert.ok(!('rulebook' in old) && !('event' in old.rounds[0]) && !('scores' in old.rounds[0]));
  assert.equal(LapChamp.setRound(LapChamp.setRound(kept, 0, { event: 'x' }).rec, 0, { event: '' }).rec.rounds[0].event, undefined);
});

test('what is still used is not deleted: the question says where', () => {
  const event = { id: 'e', name: 'Club night', state: 'checkin', stages: [{ id: 's' }], classes: [{ id: 'k' }], entries: [{ driverId: 'd', carId: 'c', classId: 'k' }], rulebookId: 'r' }; // prettier-ignore
  const d: Any = { events: [event], rulebooks: [{ id: 'r', name: 'R' }], championships: [] };
  for (const [e, id] of [
    ['tracks', 's'],
    ['drivers', 'd'],
    ['slotcars', 'c'],
    ['raceclasses', 'k'],
    ['rulebooks', 'r']
  ]) {
    // prettier-ignore
    assert.match(R.inUse(d, e, id), /used in "Club night"/, e);
    assert.equal(R.inUse(d, e, 'other'), null, e);
    assert.equal(R.inUse({ ...d, events: [{ ...event, state: 'final' }] }, e, id), null, `${e}: a final rally keeps its own copy`);
  }
  assert.match(R.inUse({ championships: [{ rulebook: 'r', name: 'Series' }] }, 'rulebooks', 'r'), /"Series"/);
  assert.match(R.inUse({ rulebooks: [{ id: 'r', name: 'R' }] }, 'raceclasses', 'classic'), /rulebook "R"/);
});

// ---- the form fields ----
const refs = () => ({ ...plain(cat), rulebooks: [R.DEFAULT_RECORD(), ...plain(cat.rulebooks)] });
function form(e: string, item: Any = null, other: Any = {}) {
  let n = 0;
  return Forms.open({ fields: schema[e].fields, item, refs: refs(), other: (k: string) => other[k] ?? '', value: (f: Any) => (item && item[f.key] !== undefined ? item[f.key] : f.default), newId: () => 'n' + ++n }); // prettier-ignore
}
const build = (f: Any, more: Any = {}) => ({ ...Object.fromEntries(f.fields.map((x: Any) => [x.key, f.value(x)])), ...more });

test('the fields of a rulebook: every rule has a control, and gives back what the engine takes', () => {
  const f = form('rulebooks');
  for (const x of f.fields) assert.match(f.html(x), /<(input|select|table|span)/, x.key);
  assert.deepEqual(R.differences({ id: 'n', name: 'N', ...build(f) }), [], 'a new rulebook is the default one');
  const set = (key: string, at: string, v: unknown) => assert.ok(f.act(key, at, v), key),
    value = (key: string) => f.value({ key });
  set('run.maxTimeSec', '', '90');
  set('timing.dp', '', '3');
  set('control.scrutineering', '', 'true');
  set('run.lights.randomDelayMs', 'n1', '2500');
  set('champ.points', 'more', null);
  set('champ.points', 'n0', '30');
  set('results.tieBreaks', 'add', 'lastStage');
  set('entries.classes', 'cmodern', false);
  set('penalties.own', 'more', null);
  set('penalties.own', '0.label', 'Cut a corner');
  set('penalties.own', '0.sec', '10');
  set('awards', '0.on', false);
  set('game.fuel.useLPerScaleKm', 'each', null);
  set('game.fuel.useLPerScaleKm', 'kmodern', '6');
  set('game.tyres.table', 'gravelSoft.wet', '7');
  assert.deepEqual([value('run.maxTimeSec'), value('timing.dp'), value('control.scrutineering'), value('run.lights.randomDelayMs')], [90, 3, true, [500, 2500]]); // prettier-ignore
  assert.deepEqual(value('results.tieBreaks'), ['stage1', 'lastStage', 'shared'], 'shared stays the last one');
  assert.deepEqual(value('entries.classes').map((c: Any) => c.id), ['classic', '80s90s']); // prettier-ignore
  assert.deepEqual([value('penalties.own'), value('champ.points')[0], value('awards')[0].on], [[{ label: 'Cut a corner', sec: 10 }], 30, false]); // prettier-ignore
  assert.deepEqual([value('game.fuel.useLPerScaleKm').modern, value('game.fuel.useLPerScaleKm').default], [6, 4.5]);
  // the engine takes all of it as it is
  const { rulebook, warnings } = Rules.clean(R.flat(build(f)));
  assert.deepEqual(warnings, []);
  assert.deepEqual([rulebook.champ.points[0], rulebook.game.tyres.table.gravelSoft.wet, rulebook.penalties.own[0].sec], [30, 7, 10]);
  assert.match(f.html({ key: 'run.maxTimeSec', type: 'rallyrule' }), /Default: 120/);
  // the form says what differs, in all and per part
  const said = f.words('rulebooks', { name: 'N' });
  assert.match(said.say.map((x: Any) => x.t).join(''), /^The Default rulebook with \d+ other rules: /);
  assert.deepEqual([said.ready.ok, said.rail.timing.rail, said.rail.powerStage.rail], [true, '1 rule changed', 'As the Default']); // prettier-ignore
  assert.equal(form('rulebooks').words('rulebooks', { name: '' }).ready.text, 'Give it a name');
  // an empty number is the default again, a word that is typed changes nothing else
  set('run.maxTimeSec', '', '');
  assert.equal(value('run.maxTimeSec'), 120);
  assert.equal(f.act('nothing', '', 1), null);
});

test('the fields of a stage: the sensors it needs, the names of its splits, and only rules a stage may have', () => {
  const at = (other: Any) => form('tracks', null, other).html({ key: 'roles', type: 'rallyroles' }).replace(/<[^>]*>/g, '|').split('|').filter(Boolean); // prettier-ignore
  assert.deepEqual(at({ type: 'pointToPoint', splits: '2', marshalButton: 'yes' }), [
    'Start',
    'Split 1',
    'Split 2',
    'Finish',
    'Marshal button'
  ]);
  assert.deepEqual(at({ type: 'crossover', splits: '2' }), ['Lap line of lane 1', 'Lap line of lane 2']);
  assert.deepEqual(at({ type: 'lapLoop' }), ['Lap line']);
  const f = form('tracks', null, { type: 'pointToPoint', splits: '2' });
  assert.equal(f.html({ key: 'splitNames', type: 'rallysplits' }).split('<input').length - 1, 2);
  f.act('splitNames', '1', ' Bridge ');
  assert.deepEqual(f.value({ key: 'splitNames' }), ['', 'Bridge']);
  const rules = f.html({ key: 'overrides', type: 'rallyrules', scope: 'stage' });
  assert.ok(rules.includes('value="run.maxTimeSec"') && !rules.includes('value="champ.points"'));
  f.act('overrides', 'add', 'run.maxTimeSec');
  f.act('overrides', 'run.maxTimeSec', '60');
  assert.deepEqual(f.value({ key: 'overrides' }), { 'run.maxTimeSec': 60 });
  assert.equal(Rules.resolve(null, null, R.stageOf({ id: 's', ...build(f) }).overrides).cfg.run.maxTimeSec, 60);
  f.act('overrides', 'drop|run.maxTimeSec', null);
  assert.deepEqual(f.value({ key: 'overrides' }), {});
  // named setups of a car
  const c = form('slotcars');
  c.act('setups', 'more', null);
  c.act('setups', '0.name', '<Snow>');
  c.act('setups', '0.tyres', 'Soft');
  assert.deepEqual(R.setupsOf({ setups: c.value({ key: 'setups' }) }), [
    { id: 'n1', name: '<Snow>', tyres: 'Soft', gearing: '', notes: '' }
  ]);
  assert.ok(!c.html({ key: 'setups', type: 'rallysetups' }).includes('<Snow>'), 'typed text is text');
});

test('the form of a rally makes an event the hall can run: stages, classes, entries, groups and a rotation', () => {
  const f = form('events', null, { rulebookId: 'winter-series', date: '2026-12-22' }),
    act = (key: string, at: string, v: unknown = null) => assert.ok(f.act(key, at, v), `${key} ${at}`);
  for (const _ of cat.tracks) act('stages', 'more');
  act('stages', 'up1');
  act('stages', 'up1');
  for (const c of cat.raceclasses) act('classes', 'c' + c.id, true);
  W.CARS.forEach(([no]: [number], i: number) => {
    const e = W.entries()[i];
    act('entries', 'more');
    act('entries', i + '.no', String(no));
    act('entries', i + '.driverId', e.driverId);
    act('entries', i + '.carId', e.carId);
  });
  const entries = f.value({ key: 'entries' });
  assert.deepEqual(entries.map((e: Any) => [e.no, e.carName, e.classId, e.tags, e.rtr]), W.entries().map((e: Any) => [e.no, e.carName, e.classId, e.tags, e.rtr])); // prettier-ignore
  act('rotation', 'groups');
  const said = f.words('events', { name: 'Club Night 4', date: '2027-01-26' });
  assert.deepEqual([said.say.map((x: Any) => x.t).join(''), said.ready.ok, said.rail.plan.rail], ['22 entries on 5 stages, in 4 groups.', true, '4 groups']); // prettier-ignore
  assert.equal(form('events').words('events', { name: 'New' }).ready.text, 'Add the stages');
  const done = f.finish(build(f, { name: 'Club Night 4', date: '2027-01-26', rulebookId: 'winter-series' }));
  assert.equal(done.error, undefined);
  const { event, rulebook } = R.eventOf({ id: 'n4', ...done.patch }, refs());
  assert.deepEqual(event.stages.map((s: Any) => [s.stage, s.name]), [[1, 'Forest Loop'], [2, 'Quarry Climb'], [3, 'Twin Ridge'], [4, 'Snow Pass'], [5, 'Harbour Sprint']]); // prettier-ignore
  assert.equal(rulebook.name, 'Winter Series');
  assert.equal(event.groups.length, 4);
  assert.deepEqual(event.groups.flatMap((g: Any) => g.driverIds).sort(), [...new Set(entries.map((e: Any) => e.driverId))].sort());
  assert.deepEqual(
    Rot.validate(event.rotation).filter((i: Any) => i.level === 'block'),
    []
  );
  assert.ok(
    event.groups.some((g: Any) => g.driverIds.includes('mila-bos') && g.driverIds.includes('fleur-kok')),
    'a shared car stays in one group'
  );
  assert.match(f.html({ key: 'rotation', type: 'rallyplan' }), /Slot 5/);
  // both cars of a driver move together, and the plan is made again when it does not fit any more
  act('entries', '0.groupId', 'E');
  assert.deepEqual(f.value({ key: 'entries' }).filter((e: Any) => e.groupId === 'E').map((e: Any) => e.no), [1, 2]); // prettier-ignore
  act('stages', 'drop4');
  const next = R.eventOf({ id: 'n4', ...f.finish(build(f, { name: 'x' })).patch }, refs()).event;
  assert.deepEqual([next.stages.length, next.groups.length, next.rotation.stages.length, next.rotation.groups.length], [4, 5, 4, 5]);
  // mistakes are said
  act('entries', '1.no', '1');
  assert.match(f.finish(build(f)).error, /Number 1 is used twice/);
  act('entries', 'more');
  assert.match(f.finish(build(f)).error, /Choose a driver and a car/);
  // a car outside its class
  act('entries', '0.classId', 'modern');
  assert.match(f.html({ key: 'entries', type: 'rallyentries' }), /Outside the class: first rallied 1975/);
});

test('a rally that has started is only shown: saving its form changes its name, date and notes, never its results', () => {
  const item = { ...Load.fixture('now').rally.events.at(-1).event, venue: 'Hall' },
    f = form('events', item, { rulebookId: 'default' });
  for (const x of f.fields) assert.ok(!/data-ra=|<select|<input/.test(f.html(x)), x.key);
  const { patch } = f.finish(build(f, { name: 'New name', date: item.date, rulebookId: 'winter-series' }));
  assert.equal(patch.name, 'New name');
  assert.deepEqual(R.eventOf({ ...item, ...patch }).event, R.eventOf({ ...item, name: 'New name' }).event);
});

test('only a new database gets the default classes: one that is there keeps its own', async (t: import('node:test').TestContext) => {
  const fs = require('node:fs'),
    os = require('node:os'),
    path = require('node:path'),
    Activation = require('../storage-activation'),
    Runtime = require('../sqlite-runtime'),
    D = require('../db');
  const dir = () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-classes-'));
    t.after(() => fs.rmSync(d, { recursive: true, force: true }));
    return d;
  };
  const classesOf = async (root: string) => {
    const r = await Runtime.open((await Activation.startup(root)).directory, { profileRoot: root });
    try {
      return (await r.records.list('raceclasses')).map((c: Any) => [c.id, c.magnets || '', c.motorType || '']);
    } finally {
      await r.lifecycle.shutdown();
    }
  };
  const fresh = dir();
  Activation.requestNew(fresh);
  const seeded = await classesOf(fresh);
  assert.deepEqual(seeded.sort(), [['80s90s', 'no', 'inline'], ['classic', 'no', 'inline'], ['modern', 'no', 'angled']]); // prettier-ignore
  assert.deepEqual((await classesOf(fresh)).sort(), seeded, 'and the same when it opens again');
  const old = dir(),
    db = new D(path.join(old, 'slotforge-rally.json'));
  db.data.raceclasses = [{ id: 'classic', name: 'Classic', yearTo: 1979, rearAxleMax: 58 }];
  db.saveNow();
  await db.writesIdle();
  Activation.request(old);
  assert.deepEqual(await classesOf(old), [['classic', '', '']]);
});
