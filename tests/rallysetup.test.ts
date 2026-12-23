// Rally Setup: the wizard's draft and record (eventwizard) and the championship of rallies, with the numbers of the sample season (rallyseason).
process.env.TZ = 'UTC';
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const Wiz = require('../renderer/setup/eventwizard.js'),
  Season = require('../renderer/setup/rallyseason.js'),
  Rec = require('../renderer/rallyrecords.js');
const { fixture } = require('../tools/qa/fixtures/load-rally.cts');
type Any = any; // records of the database
const f = fixture('final'),
  night = f.rally.events.find((x: Any) => x.event.id === f.eventId),
  lists: Any = { ...f.catalogue, events: f.rally.events.map((x: Any) => ({ ...x.event, rulebookId: 'winter-series' })) },
  champ = f.catalogue.championships[0],
  WALL = Date.UTC(2026, 11, 22, 12);
const read = async (id: string) => {
  const x = f.rally.events.find((y: Any) => y.event.id === id);
  return x ? { event: x.event, rulebook: x.rulebook, runs: x.runs.map((r: Any) => r.run) } : null;
};

test('a new draft: today at 19:00, the Default rulebook and the classes of the database', () => {
  const d = Wiz.fresh(lists, WALL);
  assert.deepEqual([d.date, d.time, d.rulebookId, d.classes.length, d.entries.length], ['2026-12-22', '19:00', Rec.DEFAULT_ID, 3, 0]);
  assert.match(Wiz.missing(0, d), /name/);
  assert.equal(Wiz.missing(0, { ...d, name: 'A' }), '');
  assert.match(Wiz.missing(0, { ...d, name: 'A', date: '' }), /date/);
  assert.match(Wiz.missing(1, d), /stage/);
});
test('the record of a draft is read back by the engine as it was meant', () => {
  const d = { ...Wiz.fresh(lists, WALL), name: 'Spring Stages', date: '2027-03-20', stages: f.catalogue.tracks.slice(0, 5).map((t: Any) => ({ id: t.id })) }, // prettier-ignore
    r = Wiz.record(d, lists),
    { event, cfg } = Wiz.engine(d, lists);
  assert.equal('id' in r, false);
  assert.deepEqual([r.name, event.stages.length, event.startWall], ['Spring Stages', 5, Date.UTC(2027, 2, 20, 19)]);
  assert.equal(cfg.run.maxTimeSec, 120);
  assert.match(Wiz.plain(d, lists), /^5 stages, 3 classes, 0 cars.*Standing start.*120 s max/);
  assert.equal(Wiz.startOf('2027-03-20', '25'), null);
});
test('from a previous rally: its stages, entries and groups, but nobody is checked in and no result comes along', () => {
  const d = Wiz.fresh(
    lists,
    WALL,
    lists.events.find((e: Any) => e.id === f.eventId)
  );
  assert.equal(d.name, `${night.event.name} (copy)`);
  assert.equal(d.entries.length, night.event.entries.filter((e: Any) => e.checkIn !== 'wd').length);
  assert.ok(d.entries.every((e: Any) => e.checkIn === 'notYet' && e.scrut.length === 0));
  assert.equal(d.groups.length, 4);
  const g = Wiz.grouped({ ...d, groups: [] }, lists);
  assert.equal(g.groups.flatMap((x: Any) => x.driverIds).length, new Set(d.entries.map((e: Any) => e.driverId)).size);
});
test('the season after round 3 has the points of the sample: 70, 67, 51', async () => {
  const s = await Season.season(champ, lists, read),
    [all] = Season.tables(s, lists);
  assert.equal(s.rounds.length, 3);
  assert.deepEqual(all.season.rows.slice(0, 3).map((r: Any) => [s.names[r.id], r.total]), [['Pieter Jansen', 70], ['Lotte Visser', 67], ['Jeroen Bakker', 51]]); // prettier-ignore
  assert.equal((await Season.rounds(champ, lists, read, f.eventId)).length, 2, 'Results adds the rally on screen itself');
});
test('a rally that has not started, or is gone, gives no round; given points win from the rally', async () => {
  const none = await Season.rounds(champ, lists, async () => null);
  assert.equal(none.length, 2);
  const ready = await Season.rounds(champ, lists, async (id: string) => { const x = await read(id); return x && { ...x, event: { ...x.event, state: 'ready' } }; }); // prettier-ignore
  assert.equal(ready.length, 2);
  const c = structuredClone(champ);
  c.rounds[2].scores = [{ driver: 'lotte-visser', points: 99 }];
  const s = await Season.season(c, lists, read);
  assert.equal(Season.tables(s, lists)[0].season.rows[0].id, 'lotte-visser');
  assert.deepEqual(c.rounds.map((_: Any, i: number) => Season.roundState(c, i, lists)), ['Points given', 'Points given', 'Points given', 'To come', 'To come']); // prettier-ignore
});
test('points are read from lines of a name and a number, and written back the same', () => {
  const r = Season.readScores('Pieter Jansen 25\nlotte visser, 20\n\nNobody 3\nJeroen Bakker', lists.drivers);
  assert.deepEqual(r.scores, [{ driver: 'pieter-jansen', points: 25 }, { driver: 'lotte-visser', points: 20 }]); // prettier-ignore
  assert.equal(r.problems.length, 2);
  assert.equal(Season.scoresText(r, lists.drivers), 'Pieter Jansen 25\nLotte Visser 20');
});
export type {};
