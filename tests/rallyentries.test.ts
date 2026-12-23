// Entries and championship, what 1.0 adds to the engine (ENGINE-SPEC.md, the parts marked with ch, ev, ss and db). The sums are worked out by hand, beside each test.
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const C = require('../renderer/rally/championship.js'),
  Rules = require('../renderer/rally/rulebook.js'),
  Rec = require('../renderer/rallyrecords.js');
type Any = any; // any: values of the engine and records of the database, as the test makes them
const cfgOf = (o: Any): Any => Rules.resolve(null, o).cfg;
const champ = (more: Any = {}) => ({ id: 'c', name: 'Winter', rulebookId: 'default', rounds: [{ n: 1, name: 'R1', date: '' }, { n: 2, name: 'R2', date: '' }], roster: [], ...more }); // prettier-ignore
// a round as [driver, class, place, points, tags]
const round = (n: number, list: [string, string, number | null, number, string[]?][]): Any => ({
  n,
  provisional: false,
  scores: list.map(([driverId, classId, place, pts, tags = []]) => ({ driverId, entryId: null, classId, place, pts, ps: 0, ...(tags.includes('junior') ? { junior: true } : {}), tags: tags.filter(t => t !== 'junior') })) // prettier-ignore
});
const rows = (s: Any) => s.rows.map((r: Any) => [r.pos, r.id, r.cells.map((c: Any) => c.pts), r.total, r.wins]);

test('ch07 juniors and tags with points per class: the classes of a round are added', () => {
  // R1: Mila 20 in Classic (2nd) + 25 in Modern (1st) = 45; Fleur 16. R2: Mila 10; Fleur 25 (1st) + 16 = 41. Mila 55, Fleur 57.
  const rounds = [
    round(1, [['mila', 'classic', 2, 20, ['junior']], ['mila', 'modern', 1, 25, ['junior']], ['fleur', 'modern', 3, 16, ['junior', 'newcomer']], ['tom', 'classic', 1, 25]]), // prettier-ignore
    round(2, [['mila', 'classic', 6, 10, ['junior']], ['fleur', 'modern', 1, 25, ['junior']], ['fleur', 'classic', 3, 16, ['junior']], ['tom', 'classic', 1, 25]]) // prettier-ignore
  ];
  const t = C.tables(champ(), rounds, cfgOf({ 'champ.perClass': true, 'champ.junior': true, 'champ.tagTables': ['newcomer'] }), [
    'classic',
    'modern'
  ]);
  assert.equal(t.drivers, null);
  assert.deepEqual(rows(t.juniors), [[1, 'fleur', [16, 41], 57, 1], [2, 'mila', [45, 10], 55, 1]]); // prettier-ignore
  // (a tag of one round is enough: the points of both rounds count)
  assert.deepEqual([t.tags[0].tag, t.tags[0].label, rows(t.tags[0].season)], ['newcomer', 'Newcomers', [[1, 'fleur', [16, 41], 57, 1]]]);
  // the default: no table more than before
  const off = C.tables(champ(), rounds, cfgOf({}));
  assert.deepEqual([off.juniors, off.teams, off.classes, off.tags], [null, null, null, []]);
});

test('ch07 the Teams of the Database add up', () => {
  const teams = [
    { id: 't1', name: 'Red', drivers: ['a', 'b', 'c'] },
    { id: 't2', name: 'Blue', drivers: ['c', 'd'] },
    { id: 't3', name: 'Not here', drivers: ['z'] }
  ];
  const rec = { id: 'c', name: 'Winter', rounds: [{ name: 'R1' }, { name: 'R2' }], roster: [{ driver: 'a', from: 1, team: 't1' }, { driver: 'b', from: 1 }, { driver: 'c', from: 1, team: 'Own team' }, { driver: 'd', from: 2, team: 't2' }] }; // prettier-ignore
  const c = Rec.champOf(rec, teams),
    rounds = [
      round(1, [['a', 'x', 1, 25], ['b', 'x', 2, 20], ['c', 'x', 3, 16], ['d', 'x', 4, 13]]), // prettier-ignore
      round(2, [['a', 'x', 4, 13], ['b', 'x', 3, 16], ['c', 'x', 1, 25], ['d', 'x', 2, 20]]) // prettier-ignore
    ];
  // the Database, best 2: Red 25+20=45, then 25+16=41 → 86. Blue: d is a guest in round 1, so 16; then 25+20=45 → 61
  const db = C.tables(c, rounds, cfgOf({ 'champ.teams.on': true, 'champ.teams.members': 'database' })).teams;
  assert.deepEqual(rows(db), [[1, 't1', [45, 41], 86, 1], [2, 't2', [16, 45], 61, 1]]); // prettier-ignore
  // as the championship says (the default): Own team = c 16+25; Red = a 25+13; Blue = d from round 2: 20
  const own = C.tables(c, rounds, cfgOf({ 'champ.teams.on': true })).teams;
  assert.deepEqual(rows(own), [[1, 'Own team', [16, 25], 41, 1], [2, 't1', [25, 13], 38, 1], [3, 't2', [0, 20], 20, 0]]); // prettier-ignore
  assert.deepEqual(c.teams.map((t: Any) => t.name), ['Own team', 'Red', 'Blue', 'Not here']); // prettier-ignore
  // a roster of before, without the Teams: the word is the team
  assert.deepEqual(Rec.champOf(rec).teams, [{ id: 't1', name: 't1' }, { id: 'Own team', name: 'Own team' }, { id: 't2', name: 't2' }]); // prettier-ignore
});

const Ev = require('../renderer/rally/event.js');
const CLASSES = [
  { id: 'classic', name: 'Classic', rules: [] },
  { id: 'modern', name: 'Modern', rules: [] }
];
const SEASON = {
  id: 'c',
  name: 'Winter',
  rounds: [{ name: 'R1', event: 'e1' }, { name: 'R2' }, { name: 'R3' }],
  roster: [
    { driver: 'a', from: 1, car: 'k1', no: 7, class: 'classic' },
    { driver: 'a', from: 1, car: 'k2', no: '44', class: 'modern' },
    { driver: 'b', from: 3, car: 'k3', no: 12 },
    { driver: 'c', from: 1 }
  ]
};
// (k1 drove round 1 in Modern: the list says Classic; k9 is not on the list; k8 withdrew)
const ROUND1 = { id: 'e1', state: 'final', entries: [{ carId: 'k1', classId: 'modern' }, { carId: 'k9', classId: 'modern' }, { carId: 'k8', classId: 'modern', checkIn: 'wd' }] }; // prettier-ignore

test('ev05 season numbers follow the roster, per car and class', () => {
  const cfg = cfgOf({ 'entries.carNumbers': 'season' }),
    { roster } = Rec.seasonOf(SEASON, 2, [ROUND1]),
    no = (entries: Any[], driverId: string, carId: string, classId: string) =>
      Ev.nextNumber(entries, { driverId, carId, classId }, cfg, { roster });
  assert.deepEqual([no([], 'a', 'k2', 'classic'), no([], 'a', 'new', 'modern'), no([], 'a', 'new', 'other')], [44, 44, 7]);
  // his 44 is taken: his other number; both taken, or a guest: after the highest of all, 44
  assert.deepEqual([no([{ no: 44 }], 'a', 'k2', 'modern'), no([{ no: 44 }, { no: 7 }], 'a', 'k2', 'modern'), no([], 'z', 'x', 'modern')], [7, 45, 45]); // prettier-ignore
});

test('ch08 the roster gives the entries, and says when a car changes class', () => {
  const s2 = Rec.seasonOf(SEASON, 2, [ROUND1]);
  assert.deepEqual(s2.classes, { k1: 'classic', k2: 'modern', k9: 'modern' });
  // round 3 has b too; round 1 has no round before it
  assert.deepEqual([s2.roster.length, Rec.seasonOf(SEASON, 3, []).roster.length, Rec.seasonOf(SEASON, 1, [ROUND1]).classes.k9], [3, 4, undefined]); // prettier-ignore
  const db = { drivers: ['a', 'b', 'c'].map(id => ({ id, name: id.toUpperCase() })), slotcars: ['k1', 'k2', 'k3'].map(id => ({ id, brand: id, raceClass: 'modern' })), classes: CLASSES }; // prettier-ignore
  const got = Rec.seasonEntries(Rec.seasonOf(SEASON, 3, []).roster, { ...db, entries: [{ driverId: 'a', carId: 'k1' }] });
  // (b has no class on the list: the class of his car)
  assert.deepEqual(got, { found: [{ driverId: 'a', carId: 'k2', classId: 'modern', no: 44 }, { driverId: 'b', carId: 'k3', classId: 'modern', no: 12 }], noCar: ['C'] }); // prettier-ignore
  // a car in another class: a warning first, or a block
  const event = Ev.create({ id: 'e2', classes: CLASSES }),
    entry = { entryId: 'e1', driverId: 'a', carId: 'k1', classId: 'modern' },
    who = { wall: 0, by: 'Desk' },
    add = (o: Any, opts: Any) => Ev.addEntry(event, entry, cfgOf(o), who, { season: s2.classes, ...opts });
  assert.equal(add({}, {}).error, 'This car drives in Classic this season, not in Modern.');
  assert.equal(add({}, { anyway: true }).event.entries.length, 1);
  assert.match(add({ 'entries.seasonClass': 'block' }, { anyway: true }).error, /drives in Classic/);
  assert.equal(add({}, { season: undefined }).event.entries.length, 1, 'without a championship as before');
  // a championship of before: only drivers, so nothing is said and no entry can be made of it
  const before = Rec.seasonOf({ id: 'x', rounds: [], roster: [{ driver: 'a', from: 1, team: 'T' }] }, 0);
  assert.deepEqual(before, { roster: [{ driverId: 'a', from: 1, teamId: 'T' }], classes: {} });
});

test('ch08 two cars of one driver on the list: the best one scores, or one per class', () => {
  // Pieter is on the list twice: car 3 (Modern, wins the night) and car 4 (Classic, 2nd of its class)
  const F = require('./fixtures/rally/winter-event.ts'),
    id = F.driverId('Pieter Jansen'),
    c = champ({ rounds: [{ n: 3, name: 'R3', date: '' }], roster: [{ driverId: id, carId: 'c3', no: 3, classId: 'modern', from: 1, teamId: 't' }, { driverId: id, carId: 'c4', no: 4, classId: 'classic', from: 1, teamId: 't' }] }), // prettier-ignore
    event = { ...F.event(), state: 'final' },
    of = (more: Any) => {
      const cfg = F.cfg({ champ: { teams: { on: true }, ...more } }),
        r = C.round(event, F.results(), cfg, c),
        t = C.tables(c, [r], cfg, ['modern', 'classic']),
        row = (s: Any) => s.rows.filter((x: Any) => x.id === id).map((x: Any) => [x.pos, x.total]);
      return { cars: r.scores.filter((x: Any) => x.driverId === id).map((x: Any) => [x.entryId, x.pts]), t, row };
    };
  // one table: only car 3 counts, 25 points, and he stands in it once; the team has the same 25
  const one = of({});
  assert.deepEqual([one.cars, one.row(one.t.drivers), one.t.teams.rows[0].total], [[['e3', 25]], [[1, 25]], 25]);
  // points per class: both cars count, each in its own table (20 in Classic, 25 in Modern); for the team they are added: 45
  const per = of({ perClass: true });
  assert.deepEqual(
    [per.cars, per.row(per.t.classes.modern), per.row(per.t.classes.classic), per.t.teams.rows[0].total],
    [
      [
        ['e4', 20],
        ['e3', 25]
      ],
      [[1, 25]],
      [[2, 20]],
      45
    ]
  );
});

test('ch02 who starts and is not classified: 0, a fixed number, or the place after the last', () => {
  const F = require('./fixtures/rally/winter-event.ts'),
    runs = F.results(),
    event = { ...F.event(), state: 'final' };
  // Lotte (car 7) does not finish stage 2. Of the 16 drivers 15 are classified, so she would be 16th
  Object.assign(
    runs.find((r: Any) => r.runId === 'e7@2'),
    { status: 'DNF', measuredUs: null }
  );
  const pts = (champ: Any, ev = event) => {
    const list = C.round(ev, runs, F.cfg({ champ: { points: Array.from({ length: 20 }, (_, i) => 20 - i), ...champ } })).scores;
    const of = (n: string) => list.find((s: Any) => s.driverId === F.driverId(n));
    return [of('Lotte Visser').place, of('Lotte Visser').pts, of('Pieter Jansen').pts];
  };
  assert.deepEqual(pts({}), [null, 0, 20]);
  assert.deepEqual(pts({ nonClassified: 'fixed', nonClassifiedPts: 2.5 }), [null, 2.5, 20]);
  // 20 19 18 …: the 16th place is worth 20 − 15 = 5
  assert.deepEqual(pts({ nonClassified: 'nextPlace' }), [null, 5, 20]);
  // she did four of the five stages
  assert.deepEqual(pts({ nonClassified: 'fixed', minStages: 5 }), [null, 0, 20]);
  assert.deepEqual(pts({ nonClassified: 'fixed', minStages: 4 }), [null, 1, 20]);
  // withdrawn, or excluded on another stage: nothing
  const wd = {
    ...event,
    entries: event.entries.map((e: Any) => (e.driverId === F.driverId('Lotte Visser') ? { ...e, checkIn: 'wd' } : e))
  };
  assert.equal(pts({ nonClassified: 'fixed' }, wd)[1], 0);
  runs.find((r: Any) => r.runId === 'e7@3').status = 'EXC';
  assert.equal(pts({ nonClassified: 'fixed' })[1], 0);
});

test('ev10 rs18 any tag of a driver goes along to the entry, and wins its award', () => {
  const F = require('./fixtures/rally/winter-event.ts'),
    S = require('../renderer/rally/standings.js');
  assert.deepEqual(Rec.tagsOf({ tags: ' Newcomer; veteran, newcomer,, Junior ' }), ['newcomer', 'veteran']);
  const cfg = cfgOf({}),
    car = { id: 'k', brand: 'K' },
    entry = (driver: Any) => Rec.entryOf({ driver, car, no: 1, entryId: 'e1' }, cfg);
  assert.deepEqual(entry({ id: 'a', junior: 'yes', tags: 'newcomer' }).tags, ['junior', 'newcomer']);
  assert.deepEqual(entry({ id: 'a' }).tags, []);
  // before the start the entry follows the driver; one without tags leaves it alone, and a rally that has started too
  const rec = {
      id: 'r',
      state: 'setup',
      entries: [{ entryId: 'e1', no: 1, driverId: 'a', carId: 'k', classId: '', tags: ['junior', 'old'] }]
    },
    now = (r: Any, driver: Any) => Rec.eventOf(r, { drivers: [driver] }).event.entries[0].tags;
  assert.deepEqual(now(rec, { id: 'a', tags: 'veteran' }), ['junior', 'veteran']);
  assert.deepEqual(now(rec, { id: 'a' }), ['junior', 'old']);
  assert.deepEqual(now({ ...rec, state: 'final' }, { id: 'a', tags: 'veteran' }), ['junior', 'old']);
  // the award: DATA §5 has Mila 3:17.30 and Fleur 3:18.56 (1.26 behind). Both are newcomers here, and Fleur alone is a veteran
  const event = F.event();
  for (const e of event.entries)
    if (['mila-bos', 'fleur-kok'].includes(e.driverId)) e.tags = ['newcomer', ...(e.driverId === 'fleur-kok' ? ['veteran'] : [])];
  const awards = [
    { id: 'bestNewcomer', label: 'Best newcomer', on: true, filter: { tag: 'newcomer' }, rule: 'lowestTotal' },
    { id: 'own1', label: 'Best veteran', on: true, filter: { tag: 'veteran' }, rule: 'lowestTotal' }
  ];
  const got = S.awards(event, F.results(), F.cfg({ awards }));
  assert.deepEqual(
    got.map((a: Any) => [a.id, a.winners.map((w: Any) => [w.entryId, w.us]), a.second?.gapUs ?? null]),
    [
      ['bestNewcomer', [['e14', 197300000]], 1260000],
      ['own1', [['e18', 198560000]], null]
    ]
  );
});

test('ev16 a break moves everything after it', () => {
  const F = require('./fixtures/rally/winter-event.ts'),
    Rot = require('../renderer/rally/rotation.js'),
    Check = require('../renderer/setup/eventcheck.js'),
    cfg = F.cfg(),
    who = { wall: F.at('18:00'), by: 'Desk' },
    night = { ...F.event(), slot: 0, state: 'setup' }; // (19:00, slots of 25 minutes and 5 to change: slot 4 is 20:30–20:55)
  const from = (e: Any, slot: number) => new Date(Rot.slotTimes(e, slot, cfg).startWall - night.startWall).getTime() / 60000;
  assert.deepEqual([1, 2, 3, 4, 5].map(n => from(night, n)), [0, 30, 60, 90, 120]); // prettier-ignore
  const r = Ev.setBreaks(night, [{ afterSlot: 4, min: 10 }, { afterSlot: 2, min: 30, name: ' Dinner ' }, { afterSlot: 1, min: 0 }], who); // prettier-ignore
  assert.deepEqual(r.event.breaks, [{ afterSlot: 2, min: 30, name: 'Dinner' }, { afterSlot: 4, min: 10 }]); // prettier-ignore
  // 30 minutes more from slot 3 on, 40 from slot 5 on: 0 30 90 120 160
  assert.deepEqual([1, 2, 3, 4, 5].map(n => from(r.event, n)), [0, 30, 90, 120, 160]); // prettier-ignore
  // slot 2 ends at 55; the break is 55–85, and 5 minutes later slot 3 starts
  const at = (min: number) => Rot.slotClock(r.event, cfg, night.startWall + min * 60000);
  assert.deepEqual([at(54).phase, at(54).pause, at(60).phase, at(60).pause, at(91).slot], ['stage', undefined, 'changeover', { min: 30, name: 'Dinner' }, 3]); // prettier-ignore
  assert.equal(Check.plan(r.event, cfg).endWall - Check.plan(night, cfg).endWall, 40 * 60000);
  // what is not possible: two after one slot, after the last slot, and one that has been
  assert.match(Ev.setBreaks(night, [{ afterSlot: 2, min: 5 }, { afterSlot: 2, min: 5 }], who).error, /two breaks after slot 2/); // prettier-ignore
  assert.match(Ev.setBreaks(night, [{ afterSlot: 5, min: 5 }], who).error, /after slot 1 to 4/);
  const now = { ...r.event, slot: 3, state: 'running' };
  assert.match(Ev.setBreaks(now, [{ afterSlot: 2, min: 45 }], who).error, /Slot 3 runs/);
  const later = Ev.setBreaks(now, [{ afterSlot: 2, min: 30, name: 'Dinner' }, { afterSlot: 3, min: 15 }], who); // prettier-ignore
  assert.deepEqual([later.event.breaks.length, later.audit.action, from(later.event, 5)], [2, 'breaks', 165]);
});

test('ev08 entries from a file: columns by hand, names linked or new, no doubles', () => {
  const Check = require('../renderer/setup/eventcheck.js'),
    refs = {
      drivers: [{ id: 'a', name: 'Anna' }, { id: 'b', name: 'Ben' }], // prettier-ignore
      slotcars: [{ id: 'k', brand: 'Kade', manufacturer: '', model: 'One' }],
      classes: [{ id: 'x', name: 'X', rules: [] }, { id: 'y', name: 'Y', rules: [] }] // prettier-ignore
    },
    text = 'Rijder,Auto,Klasse,Start\nAnna,Kade One,Y,5\nanna,kade  one,Y,6\nBenny,Kade One,X,7\nCleo,"Zed, Two",Y,8\n';
  assert.deepEqual(Check.fileTable(text).at, { driver: -1, car: -1, class: -1, no: -1 });
  assert.match(Check.readEntries(text, refs).problems[0], /name the columns/);
  const at = { driver: 0, car: 1, class: 2, no: 3 },
    read = (more: Any) => {
      const r = Check.readEntries(text, refs, { at, ...more });
      return { ...r, rows: r.found.map((f: Any) => [f.driver.id, f.car.id, f.classId, f.no, !!f.double]) };
    };
  // nobody said anything: only Anna, whose second line is a double; two drivers and a car are not known
  const first = read({});
  assert.deepEqual(first.rows, [['a', 'k', 'y', 5, false], ['a', 'k', 'y', 6, true]]); // prettier-ignore
  assert.deepEqual(first.unknown, { drivers: ['Benny', 'Cleo'], slotcars: ['Zed, Two'] });
  assert.equal(first.problems.length, 2);
  // Benny is Ben; Cleo and her car are new
  const links = { [Check.linkKey('drivers', 'BENNY')]: 'b', 'drivers|cleo': 'new', 'slotcars|zed, two': 'new' };
  const second = read({ links });
  assert.deepEqual(second.rows.slice(2), [['b', 'k', 'x', 7, false], ['new:cleo', 'new:zed, two', 'y', 8, false]]); // prettier-ignore
  assert.deepEqual([second.found[3].driver.name, Rec.carName(second.found[3].car), second.problems.length], ['Cleo', 'Zed, Two', 0]);
  // an entry that is there already is a double, a withdrawn one is not; and a file without names of columns starts at line 1
  assert.equal(read({ have: [{ driverId: 'a', carId: 'k', checkIn: 'in' }] }).rows[0][4], true);
  assert.equal(read({ have: [{ driverId: 'a', carId: 'k', checkIn: 'wd' }] }).rows[0][4], false);
  assert.match(read({ noHead: true }).problems[0], /^Line 1: there is no driver "Rijder"/);
});

test('ss10 one track twice in a rally: other laps, or the other way round', () => {
  const S = require('../renderer/rally/stage.js'),
    Sources = require('../renderer/stagesources.js'),
    Check = require('../renderer/setup/eventcheck.js'),
    F = require('./fixtures/rally/winter-event.ts'),
    tracks = [
      { id: 'loop', name: 'Harbour', type: 'lapLoop', laps: 3, length: 8, lights: 'yes' },
      { id: 'road', name: 'Pass', type: 'pointToPoint', length: 12, splits: 2, lights: 'yes' }
    ],
    stages = [{ id: 'loop' }, { id: 'road' }, { id: 'loop', use: { laps: 5 } }, { id: 'loop', use: { reversed: true, laps: 0 } }, { id: 'road', use: { reversed: true } }]; // prettier-ignore
  const event = Rec.eventOf({ id: 'e', state: 'setup', stages }, { tracks }).event;
  assert.deepEqual(event.stages.map((s: Any) => [s.stage, s.id, s.name, s.laps, s.use]), [[1, 'loop', 'Harbour', 3, undefined], [2, 'road', 'Pass', 1, undefined], [3, 'loop', 'Harbour', 5, { laps: 5 }], [4, 'loop', 'Harbour (reverse)', 3, { reversed: true }], [5, 'road', 'Pass (reverse)', 1, { reversed: true }]]); // prettier-ignore
  // the records are kept apart: three laps, five laps, three laps the other way
  const variant = (s: Any) => Rec.variantOf(S.cfgFor(S.clean(s), null, {}));
  assert.deepEqual(event.stages.map(variant), ['lapLoop/3/standing', 'pointToPoint/1/standing', 'lapLoop/5/standing', 'lapLoop/3/standing/reverse', 'pointToPoint/1/standing/reverse']); // prettier-ignore
  // read again (as after a save, and after the start) it is the same, and the name does not grow
  const again = Rec.eventOf({ ...event, state: 'setup' }, { tracks }).event;
  assert.deepEqual(again.stages, event.stages);
  assert.deepEqual(Rec.eventOf({ ...event, state: 'running' }, {}).event.stages, event.stages);
  // the beams of the road: its finish beam starts the clock, its second split comes first
  const role = (r: string, input: string) => ({ role: r, device: 'board', input }),
    settings = { stageSources: { road: { device: 'board', roles: [role('start', 'a'), role('split1', 'b'), role('split2', 'c'), role('finish', 'd'), role('marshal', 'm')] } } }, // prettier-ignore
    order = (s: Any) => Sources.sourceOf(S.clean(s), settings).roles.map((r: Any) => r.role + r.input);
  assert.deepEqual(order(event.stages[1]), ['starta', 'split1b', 'split2c', 'finishd', 'marshalm']);
  assert.deepEqual(order(event.stages[4]), ['finisha', 'split2b', 'split1c', 'startd', 'marshalm']);
  // two groups on one track in one slot is said; stage 4 is made a second use of stage 1 here, and golf has A on 1 while D is on 4
  const night = F.event(),
    twice = { ...night, state: 'setup', stages: night.stages.map((s: Any) => (s.stage === 4 ? { ...s, id: night.stages[0].id } : s)) },
    line = (e: Any) => Check.lines(e, F.cfg()).find((l: Any) => l.id === 'sameTrack');
  assert.equal(line({ ...night, state: 'setup' }), undefined);
  assert.match(line(twice).title, /^Two groups on one track in slot/);
});

test('ev11 the entry fee: paid or not, with who took it; nobody is stopped for it', () => {
  const event = Ev.create({ id: 'e', state: 'checkin', entries: [{ entryId: 'e1', no: 1, driverId: 'a', carId: 'k', classId: 'x', checkIn: 'in' }] }), // prettier-ignore
    before = JSON.stringify(event);
  assert.equal(cfgOf({}).entries.fee, false, 'off by default');
  const yes = Ev.setPaid(event, 'e1', true, { wall: 1000, by: 'Desk' });
  assert.deepEqual([yes.event.entries[0].paid, yes.audit.action, yes.audit.after], [{ wall: 1000, by: 'Desk' }, 'fee', { paid: true }]);
  // a second tick keeps the first; taken back, the entry is as it was
  assert.deepEqual(Ev.setPaid(yes.event, 'e1', true, { wall: 2000, by: 'Bar' }).event.entries[0].paid, { wall: 1000, by: 'Desk' });
  assert.equal(JSON.stringify(Ev.setPaid(yes.event, 'e1', false, { wall: 3000, by: 'Desk' }).event), before);
  assert.ok(Ev.setPaid({ ...event, state: 'final' }, 'e1', true, { wall: 1, by: 'Desk' }).error);
});

test('db07 the club of a driver: on the entry, and as the filter of an award', () => {
  const F = require('./fixtures/rally/winter-event.ts'),
    S = require('../renderer/rally/standings.js');
  const entry = Rec.entryOf({ driver: { id: 'a', club: ' Red Slot ' }, car: { id: 'k' }, no: 1, entryId: 'e1' }, cfgOf({}));
  assert.equal(entry.club, 'Red Slot');
  assert.equal('club' in Rec.entryOf({ driver: { id: 'a' }, car: { id: 'k' }, no: 1, entryId: 'e1' }, cfgOf({})), false);
  // before the start it follows the driver; a driver of before, without the field, changes nothing
  const rec = (state: string) => ({ id: 'r', state, entries: [entry] }),
    now = (state: string, driver: Any) => Rec.eventOf(rec(state), { drivers: [driver] }).event.entries[0].club;
  assert.deepEqual([now('setup', { id: 'a', club: 'Blue' }), now('setup', { id: 'a', club: '' }), now('setup', { id: 'a' }), now('final', { id: 'a', club: 'Blue' })], ['Blue', undefined, 'Red Slot', 'Red Slot']); // prettier-ignore
  // DATA §5: Mila 3:17.30, Fleur 1.26 behind. They are the two of the club here; its name is typed by hand, so capitals say nothing
  const event = F.event();
  for (const e of event.entries)
    if (['mila-bos', 'fleur-kok'].includes(e.driverId)) e.club = e.driverId === 'mila-bos' ? 'Red Slot' : 'red slot ';
  const cfg = F.cfg({ awards: [{ id: 'own1', label: 'Best of Red Slot', on: true, filter: { club: 'Red Slot' }, rule: 'lowestTotal' }] });
  assert.deepEqual(cfg.awards[0].filter, { club: 'Red Slot' });
  const [a] = S.awards(event, F.results(), cfg);
  assert.deepEqual([a.cars, a.winners.map((w: Any) => [w.entryId, w.us]), a.second.gapUs], [2, [['e14', 197300000]], 1260000]);
});
export type {};
