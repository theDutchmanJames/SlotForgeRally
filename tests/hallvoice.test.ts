// What stands beside the rally that is open (renderer/hall/hallbook.ts), as the live screens and the voice get it: the stage records, the personal bests
// from before tonight and the championship; and the voice of the hall (renderer/hall/hallvoice.ts): a record and a personal best are said, a timing board
// that is lost or back is said once with all its stages, another Audio Set speaks at once, and Call again uses the set.
process.env.TZ = 'UTC';
const { test } = require('node:test'),
  assert = require('node:assert/strict');
type Any = any; // frames, records and Audio Sets
const g = globalThis as Any;
for (const [name, file] of [['ScreenSet', 'screenset'], ['RallyShare', 'rallyshare'], ['RallyFrame', 'rallyframe'], ['StageBinding', 'stagebinding'], ['RallyWidgets', 'rallywidgets'], ['RallyLayouts', 'layouts/rally'], ['RallyEditor', 'rallyeditor'], ['RallyCalls', 'rallycalls'], ['RallyRecords', 'rallyrecords'], ['HallPeople', 'hall/hallpeople'], ['HallChoices', 'hall/hallchoices']]) g[name] = require('../renderer/' + file + '.js'); // prettier-ignore
g.RallyWidgets.register(require('../renderer/widgets.js'));
const Sound = (g.Sound = require('../renderer/sound.js')),
  Sample = require('../renderer/rallysample.js'),
  Rec = require('../renderer/rallyrecords.js'),
  S = require('../renderer/rally/stage.js'),
  Book = (g.HallBook = require('../renderer/hall/hallbook.js')),
  Voice = require('../renderer/hall/hallvoice.js'),
  Host = require('../renderer/livehost.js');
const rest = (ms = 30) => new Promise(r => setTimeout(r, ms));

// (a night that was only played breaks no records)
const REAL = { simulated: undefined };
let records: Any = {
  2: [{ us: 27000000, name: 'Somebody', car: 'Old car', classId: '80s', no: undefined, date: '2025-01-01' }]
};
let rows: Any[] = [],
  asked: Any[] = [],
  sets: Any = {},
  session: Any = null,
  champ: Any = null,
  epoch = 0;
g.state = { settings: {} };
g.api = {
  list: async () => [],
  rallyLive() {},
  setSettings: async (p: Any) => ({ ...g.state.settings, ...p }),
  screensApply: async () => null,
  writeEpoch: () => epoch,
  getRecord: async (e: string, id: string) => (e === 'audiosets' ? structuredClone(sets[id] || null) : e === 'championships' ? { id, rounds: [] } : null), // prettier-ignore
  rallyEvents: async () => [],
  rallyBests: async (f: Any) => (asked.push(f), rows.filter(r => r.driverId === f.driverId))
};
g.RallySetup = { championshipOf: async () => champ };
g.HallControl = { session: () => session, scene: () => ({ records }), store: () => ({ kind: 'app' }) };

/** the hall at the finish of car 7 on stage 2 (26.31), and a row of the storage: how fast its driver was there before */
function finish() {
  const m = Sample.moment('finish', REAL),
    event = m.hall.event(),
    e7 = event.entries.find((e: Any) => e.entryId === 'e7'),
    s2 = event.stages.find((s: Any) => s.stage === 2),
    cfg = S.cfgFor(s2, null, event.overrides),
    best = (us: number, more: Any = {}) => ({ stageId: s2.id, variant: Rec.variantOf(cfg), driverId: e7.driverId, driverName: e7.driverName, carId: 'another', carName: 'Another car', us, wall: Date.UTC(2026, 9, 1), now: true, ...more }); // prettier-ignore
  return { m, event, e7, s2, best };
}
const runOf = (f: Any) => {
  const s = f.stages.find((x: Any) => x.stage === 2);
  return s.run?.result || s.last;
};

test('the live screens get the championship, the personal bests and the records of the rally that is open', async () => {
  const { m, event, e7, s2, best } = finish();
  rows = [best(26900000), best(26500000), best(20000000, { variant: 'another way' })];
  const { simulated: _s, ...counts } = Sample.championship.champ;
  champ = { ...Sample.championship, champ: counts };
  session = { hall: m.hall, clock: { nowUs: () => m.nowUs, rate: () => 1, wall: () => 0 }, version: () => 1 };
  Host.tick();
  await rest(600);
  Host.tick();
  const f = Host.frame();
  assert.equal(f.champ.name, 'Winter Series 2026–27');
  assert.equal(f.champ.drivers.length, 16);
  assert.ok(
    asked.every(x => x.except === event.id),
    'the runs of tonight are no best times from before'
  );
  const r = runOf(f);
  assert.deepEqual([r.record, r.pb, r.pbUs], [false, true, 26500000]);
  // the points stand with the car by its crew, not by a name that two people can have
  const row = f.champ.drivers.find((d: Any) => d.id === e7.driverId);
  assert.deepEqual(row.cars, ['e7']);
  assert.equal(g.RallyFrame.champPoints(f, 'e7'), row.total);
  assert.deepEqual(Book.bestsOf(event, rows), { [`${e7.driverId}|${s2.id}`]: 26500000 });
  session = null;
  Host.tick();
});

test('per class: the points of a car are the ones of its own class', () => {
  const f = structuredClone(Sample.frame('now').frame) as Any,
    classId = f.cars.e7.classId;
  f.champ.classes = { [classId]: [{ ...f.champ.drivers[3], total: 99, cars: ['e7'] }] };
  assert.equal(g.RallyFrame.champPoints(f, 'e7'), 99);
  assert.equal(g.RallyFrame.champPoints({ ...f, champ: null }, 'e7'), null);
});

/** the voice of a hall, and what it said: [call, words, speaker] */
function voice(m: Any, more: Any = {}) {
  const said: [string, string, string][] = [];
  const v = Voice.create({ hall: m.hall, nowUs: () => m.nowUs, on: () => true, say: (s: Any, id: string, vars: Any) => { const w = Sound.choose(s, id, vars, () => 0, null); if (w) said.push([id, w.text || 'file', s.sink || '']); return w; }, ...more }); // prettier-ignore
  return { v, said };
}
const full = (name: string, more: Any = {}) => ({ ...Sound.profile(Sound.defaultSet(name), 'Full commentary'), ...more });

test('a personal best is said as one', async () => {
  const { m, best } = finish(),
    news = [{ kind: 'finished', stage: 2, entryId: 'e7', us: 26310000, pos: 1, classPos: 1, gapUs: 0 }];
  sets = { full: full('Full') };
  g.state.settings = { hallAudioSet: 'full' };
  rows = [best(26500000)];
  const a = voice(m);
  await a.v.read();
  a.v.look(); // (the first question for the best times)
  await rest();
  a.v.hear(news);
  assert.equal(a.said.at(-1)?.[0], 'rpb', JSON.stringify(a.said));
});

test('a stage record is said as one, and only by the car that is the fastest of tonight', () => {
  const book = records[2],
    fastest = Number(Sample.frame('finish').frame.stages[1].best.entryId.slice(1));
  const at = (no: number, us: number) => {
    const m = Sample.hall('19:39:30', [{ stage: 2, no, state: 'Finished', sec: 29 }], REAL);
    records = { 2: [{ ...book[0], us }] };
    const { v, said } = voice(m);
    v.set(full('Full'));
    v.look();
    const r = runOf(g.RallyFrame.create({ hall: m.hall, ...Book.source(m.hall) }).frame(m.nowUs));
    v.hear([{ kind: 'finished', stage: 2, entryId: 'e' + no, us: r.us, pos: r.pos, classPos: r.classPos, gapUs: 0 }]);
    return [r.pos, r.record, said.at(-1)?.[0] === 'rrecord'];
  };
  assert.deepEqual(at(fastest, 99000000), [1, true, true]);
  assert.deepEqual(at(fastest, 20000000), [1, false, false], 'slower than the book');
  assert.deepEqual(at(7, 99000000), [2, false, false], 'another car was faster still tonight');
  records = { 2: book };
});

test('a timing board that is lost is said once with all its stages; back only when it was lost', () => {
  const { m } = finish(),
    now: Any = { 1: { id: 'a', state: 'bad' }, 2: { id: 'b', state: 'ok' }, 3: { id: 'b', state: 'warn' }, 4: { id: 'c', state: 'ok' } },
    { v, said } = voice(m, { source: (n: number) => now[n] || null }),
    boards = () => said.filter(x => /^rboard/.test(x[0])).map(x => x[1]);
  v.set(full('Full'));
  v.look();
  assert.deepEqual(boards(), [], 'a board that was never there is not lost');
  now[2].state = now[3].state = 'bad';
  v.look();
  v.look();
  assert.equal(boards().length, 1);
  assert.match(boards()[0], /stage 2 and 3 is lost/);
  now[2].state = now[3].state = 'ok';
  now[1].state = 'ok';
  v.look();
  assert.equal(boards().length, 2);
  assert.match(boards()[1], /2 and 3/);
  now[4] = { id: 'd', state: 'bad' };
  v.look();
  assert.equal(boards().length, 2, 'another source for a stage is no lost board');
});

test('another Audio Set speaks at once, also one that is changed, and the standard set when it is gone', async () => {
  const { m } = finish(),
    say = (text: string) => {
      const s = full('Mine');
      s.calls.rstandings = { on: true, lines: [{ text, file: '' }] };
      return s;
    };
  sets = { one: say('One: {standings}'), two: say('Two: {standings}') };
  g.state.settings = { hallAudioSet: 'one' };
  const { v, said } = voice(m),
    now = async () => {
      await v.read();
      v.say('rstandings', { standings: 'x' });
      return said.at(-1)![1];
    };
  assert.equal(await now(), 'One: x');
  g.state.settings.hallAudioSet = 'two';
  assert.equal(await now(), 'Two: x');
  sets.two = say('Two again: {standings}');
  assert.equal(await now(), 'Two again: x');
  delete sets.two;
  assert.doesNotMatch(await now(), /Two/);
  // (an answer that comes after the next question does not count)
  sets.two = say('Two: {standings}');
  const slow = v.read();
  g.state.settings.hallAudioSet = 'one';
  await Promise.all([slow, v.read()]);
  v.say('rstandings', { standings: 'x' });
  assert.equal(said.at(-1)![1], 'One: x');
});
