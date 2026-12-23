// Home with small and odd rallies (renderer/home/): one car on one stage, no groups, a rally of next month or of last week, every run done, every car
// withdrawn. The sample night of tests/rallyhome is the big one.
process.env.TZ = 'UTC';
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const Rec = require('../renderer/rallyrecords.js'),
  H = require('../renderer/rally/hall.js'),
  Run = require('../renderer/hall/hallrun.js'),
  Store = require('../renderer/hall/hallstore.js'),
  T = require('../renderer/hall/halltext.js'),
  Bar = require('../renderer/hall/hallbar.js'),
  F = require('../renderer/home/homefacts.js'),
  B = require('../renderer/home/homeboards.js'),
  Card = require('../renderer/home/startcard.js');
type Any = any; // the engine's records and what the parts of Home take

const NOW = Date.UTC(2026, 11, 23, 2, 49);
interface Odd {
  date?: string;
  stages?: number;
  cars?: number;
  groups?: number;
  checkIn?: string;
  overrides?: Any;
  slot?: number;
  state?: string;
  typed?: Any[];
  home?: string;
}
// a rally as the wizard makes it, on Home at 02:49 on 23 December 2026
function odd(o: Odd = {}): Any {
  const date = o.date || '2027-01-26',
    groups = o.groups ?? 1,
    people = ['Anna Bos', 'Ben Smit', 'Carl Vos', 'Dora Mol'],
    entries = Array.from({ length: o.cars ?? 1 }, (_, i) => ({ entryId: `e${i + 1}`, no: i + 1, driverId: `d${i + 1}`, driverName: people[i], carId: `c${i + 1}`, carName: `Escort ${i + 1}`, classId: 'open', groupId: groups ? 'ABCD'[i % groups] : null, tags: [], rtr: false, checkIn: o.checkIn || 'notYet', scrut: [], parc: [] })), // prettier-ignore
    stages = Array.from({ length: o.stages ?? 1 }, (_, i) => ({ stage: i + 1, id: `s${i + 1}`, name: ['Quarry Climb', 'Forest Loop', 'Snow Pass'][i], type: 'lapLoop', laps: 3, lengthM: 9, surface: 'tarmac' })), // prettier-ignore
    draft = Rec.eventDraft({ id: 'odd', name: 'Club Night 4', date, startWall: Date.parse(`${date}T19:00:00Z`), rulebookId: 'default', overrides: o.overrides || {}, stages, classes: [{ id: 'open', name: 'Open', rules: [] }], entries, groups: [], rotation: null, runOrders: {}, state: 'setup', seed: 7 }), // prettier-ignore
    event = { ...Rec.eventOf(draft, {}).event, ...(o.state ? { state: o.state } : {}), ...(o.slot ? { slot: o.slot } : {}) },
    clock = Run.clock({ wall: NOW, us: 1e6, steady: () => 0 }),
    hall = H.create({ event, nowUs: clock.nowUs(), wall: NOW });
  if (o.typed) {
    const r = hall.typeTimes(o.typed, 'timeCard', 'time card', { nowUs: clock.nowUs(), wall: NOW, by: 'Director' });
    assert.ok(!r.error, r.error);
  }
  const sc = Run.create({ hall, clock, store: Store.memory(), records: {} }).scene(1);
  return { now: NOW, mode: 'night', scene: sc, state: o.home || 'planned', events: [], figures: null, records: [], bests: [], stages: [], drivers: [], cars: [], nights: [], season: null, practice: null, photo: () => '' }; // prettier-ignore
}
const board = (card: string) => ({ c: 1, r: 1, w: 1, h: 1, opt: { card } });
function page(d: Any): Any {
  const live = B.liveValues(d, { cols: 1, rows: 1, boards: [board('countdown')] }, d.now),
    plain = (html: string) => T.fill(html, live).replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim(); // prettier-ignore
  const card = (id: string) => plain(B.html(d, board(id)));
  return {
    chips: plain(Card.chips(d, d.scene)),
    line: plain(Card.slotLine(d)),
    slots: F.order(d.scene).map((n: number) => plain(Card.slot(d, n).html)),
    rotation: card('rotation'),
    overview: card('overview'),
    bests: card('bests'),
    standings: card('standings'),
    record: card('record'),
    countdown: card('countdown'),
    notes: card('notes')
  };
}
const has = (text: string, ...want: string[]) => want.forEach(w => assert.ok(text.includes(w), `"${w}" in: ${text}`));
const no = (text: string, ...not: string[]) => not.forEach(w => assert.ok(!text.includes(w), `no "${w}" in: ${text}`));
const ran = (entryId: string, stage: number, us = 42e6) => ({ entryId, stage, us });
const evening = { checkIn: 'in', state: 'running', slot: 1, home: 'paused' };

test('one car, one stage, not started: the car is named although nobody is checked in; next month, last week and today', () => {
  for (const [date, big, words] of [
    ['2027-01-26', 'in 34 days', 'Slot 1 starts 26 Jan at 19:00'],
    ['2026-12-16', '–', 'Was planned for 16 Dec, 19:00'],
    ['2026-12-23', '16:11:00', 'Slot 1 starts at 19:00']
  ]) {
    const p = page(odd({ date }));
    has(p.slots[0], 'Anna Bos', 'Escort 1', 'Group A starts here · not checked in yet');
    no(p.slots[0], 'Done', 'Every run is done');
    has(p.overview, '0 of 1 run', date === '2026-12-23' ? 'tonight' : 'Stage overview');
    has(p.rotation, big, words);
    has(p.bests, '#1 Anna Bos', 'first run');
  }
  no(page(odd()).overview, 'tonight');
  assert.equal(Card.label(odd({ date: '2026-12-16' }), odd({ date: '2026-12-16' }).scene), 'This rally');
  has(page(odd({ date: '2026-12-16' })).countdown, 'No rally with a start time is planned');
  has(page(odd()).countdown, '34 days 16 hours 11 min');
});
test('no groups: every stage has its first car; free groups: the stages wait for a group, and no rotation is asked', () => {
  const none = page(odd({ groups: 0, stages: 2, cars: 2, overrides: { groups: { mode: 'none' } } }));
  has(none.slots[0], 'Anna Bos', 'First car', 'Next #2 Ben Smit');
  has(none.slots[1], 'Ben Smit', 'First car');
  has(none.rotation, 'This rally has no rotation');
  const free = odd({ stages: 2, cars: 2, overrides: { groups: { mode: 'free' } } });
  has(page(free).slots[0], 'Free', 'Every group that still has to run here can come');
  assert.ok(!F.checks(free.scene, 'planned').some((x: Any) => x.level === 'bad'), 'it can start');
  const golf = odd({ stages: 2, cars: 2 });
  golf.scene.event.rotation = null;
  assert.ok(
    F.checks(golf.scene, 'planned').some((x: Any) => x.title === 'There is no rotation'),
    'golf-style needs one'
  );
});
test('the empty Notes card: tonight only on the day itself', () => {
  has(page(odd({ date: '2026-12-23' })).notes, 'What everybody should know tonight.');
  has(page(odd()).notes, 'What everybody should know at this rally.');
  has(B.html({ ...odd(), scene: null, mode: 'none', state: null }, board('notes')), 'What everybody should know.');
});
test('a stage that is free at the start says who comes, and when', () => {
  const p = page(odd({ stages: 3, cars: 2, groups: 2, date: '2026-12-16' }));
  has(p.slots[0], 'Anna Bos');
  has(p.slots[1], 'Ben Smit');
  has(p.slots[2], 'Free at the start', 'Group B at 19:30 (#2 Ben first)');
});
test('nobody: no entries, every car withdrawn, no stages', () => {
  has(page(odd({ cars: 0 })).slots[0], 'Empty', 'Nobody is entered yet');
  const gone = page(odd({ checkIn: 'wd', cars: 2, stages: 2 }));
  has(gone.slots[0], 'Nobody left', 'Every car is withdrawn or did not start');
  no(gone.slots[0], 'Every run is done');
  const bare = odd({ stages: 0 });
  has(page(bare).record, 'This rally has no stages yet');
  has(Card.night(bare, [], []), 'This rally has no stages yet');
});
test('every run is done: only then the stage is Done, and the button goes to the results', () => {
  const d = odd({ ...evening, typed: [ran('e1', 1)] }),
    p = page(d);
  has(p.slots[0], 'Done', 'Every run is done here');
  has(p.chips, 'All runs done');
  has(p.overview, '1 of 1 run');
  has(p.rotation, 'Every run is done');
  assert.equal(Card.button(d).go, 'results');
});
test('a rally of last week that was never finished: what is open, and no clock of a week', () => {
  const o = { ...evening, date: '2026-12-16', cars: 2, stages: 2 },
    d = odd({ ...o, typed: [ran('e1', 1)] }),
    p = page(d);
  has(p.chips, 'Under way', '1 of 4 runs done');
  has(p.slots[0], 'Ben Smit', 'Group A is here');
  has(p.rotation, '–', 'The plan was for 16 Dec', '1 of 4 runs done');
  has(p.record, 'best 42.00', 'closest in this rally');
  assert.equal(Card.button(d).text, 'Continue the rally');
  const open = page(odd({ ...o, home: 'running' }));
  has(open.line, 'the plan was for 16 Dec');
  has(open.slots[0], 'Group A 6 days late');
  no(JSON.stringify(open), ' in 0:00', '9000 min');
});
test('a night that goes on after midnight is still tonight', () => {
  const d = odd({ ...evening, date: '2026-12-22', cars: 2, stages: 2, home: 'running' });
  assert.equal(F.otherDay(d.scene, NOW), false);
  has(page(d).overview, 'tonight · 0 of 4 runs');
});
test('a stretch of time: a clock up to 24 hours, then the days of the calendar; the bar of Hall Control too', () => {
  const at = (h: number) => NOW + h * 36e5;
  assert.deepEqual([T.away(NOW, at(0.2)), T.away(NOW, at(23.5)), T.away(NOW, at(24)), T.away(NOW, at(46)), T.away(at(30), NOW)], ['12:00', '23:30:00', '1 day', '2 days', '1 day']); // prettier-ignore
  assert.deepEqual([4, 130, 180, 9000].map(T.late), ['4 min', '2 h 10 min', '3 h', '6 days']);
  const sc = odd({ checkIn: 'in' }).scene;
  assert.equal(Bar.liveValues(sc, sc.view.nowUs).slot, '34 days');
});
