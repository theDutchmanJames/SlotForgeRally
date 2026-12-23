'use strict';
// 2.4.0: Find (Ctrl K) reworked (renderer/findindex.js, mainbar.js, SlotForgeRestyle.md "Find Everything"): every kind of thing of the app, ranked by
// word and word start with a little room for typing errors, the things linked to the best match, a count per kind for the chips, the actions of each
// thing (Enter: the first), Recent and Do when nothing is typed.
const test = require('node:test'),
  assert = require('node:assert/strict');
const F = require('../renderer/findindex.js');
require('../renderer/home/rallyfind.js'); // (findindex uses its global)
const { code, has } = require('./source.cjs');

const night = (eventId: string, name: string, date: string, state: string) => ({
  eventId,
  context: 'event',
  name,
  date,
  state,
  summary: { stages: 1, cars: 2, runsDone: 2, leader: { driverName: 'Anna', totalUs: 60000000 }, classes: [] }
});
const D = {
  drivers: [
    { id: 'a', name: 'Anna' },
    { id: 'b', name: 'Bjorn' }
  ],
  slotcars: [{ id: 'c1', name: 'BRM Chevron' }],
  tracks: [
    { id: 't', name: 'Club Oval', lanes: 4, laneLengths: '22.6, 24.5' },
    { id: 't2', name: 'Big Wood', lanes: 2, length: 15 }
  ],
  teams: [{ id: 'tm', name: 'QA Racing', drivers: ['a', 'b'] }],
  championships: [
    { id: 'ch', name: 'Winter Cup', rounds: [{ name: 'Round 1', event: 'n1' }, { name: 'Round 2' }], roster: [{ driver: 'a' }] }
  ],
  layouts: [{ id: 'l1', name: 'Club night TV', widgets: [{}] }],
  rally: {
    events: [night('n1', 'Club cup', '2026-11-19', 'final'), night('n0', 'Oval night', '2026-10-01', 'final')],
    records: [],
    counts: { drivers: {}, cars: {}, stages: {} },
    rulebooks: [{ id: 'rb', name: 'Club rules' }],
    classes: [],
    rallies: [
      {
        id: 'n1',
        entries: [
          { driverId: 'a', carId: 'c1' },
          { driverId: 'b', carId: 'c1' }
        ],
        stages: [{ id: 't', name: 'Club Oval' }]
      },
      { id: 'n0', entries: [{ driverId: 'b' }], stages: [{ id: 't2', name: 'Big Wood' }] }
    ]
  },
  help: [{ id: 'find', title: 'Find (Ctrl K)', note: 'Every driver' }],
  pages: [{ t: 'Tracks', w: 'Database', go: { tab: 'database', sub: 'tracks' } }],
  actions: [
    { id: 'backup', t: 'Back up now', w: 'Backups' },
    { id: 'add:drivers', t: 'Add a driver', w: 'Database' }
  ]
};
const items = F.build(D);
/** a thing Find everything finds (F.build), or a line of its list (F.search: g is the group it is shown in) */
interface FindHit {
  key: string;
  kind: string;
  t: string;
  g?: string;
}
const titles = (r: { list: FindHit[] }) => r.list.map((x: FindHit) => x.t);

test('every kind of thing is found, each with a line of facts', () => {
  const kinds = new Set(items.map((x: FindHit) => x.kind));
  ['driver', 'car', 'track', 'team', 'rally', 'book', 'champ', 'custom', 'help', 'page', 'do'].forEach(k => assert(kinds.has(k), k));
  const of = (key: string) => items.find((x: FindHit) => x.key === key);
  assert.equal(of('track:t').kicker, 'Stage · not driven yet');
  assert.equal(of('driver:a').sub, 'Team QA Racing · no stage runs yet');
  assert.equal(of('rally:n1').sub, '19 Nov 2026 · final · 2 cars · Anna won');
  assert.equal(of('champ:ch').sub, '2 rounds · 1 driver · next Round 2');
  // what belonged to the lap race is not in the list, also when a library still has it
  const old = F.build({ ...D, racesetups: [{ id: 'su', name: 'Check race' }], sessions: [{ id: 's1', setupName: 'Check race', standings: [] }], systems: [{ e: 'fuelrules', list: [{ id: 'f', name: 'Fuel' }] }] }); // prettier-ignore
  assert.equal(old.length, items.length);
  assert(!F.KINDS.some((k: string[]) => ['race', 'setup', 'system'].includes(k[0])));
});

test('the best match first, with what is linked to it', () => {
  const r = F.search(items, 'club');
  assert.equal(r.best.t, 'Club Oval');
  assert.equal(r.list[0].g, 'Best match');
  assert.equal(r.list[1].g, 'Rallies on Club Oval');
  assert.equal(r.list[1].t, 'Club cup');
  assert.equal(F.search(items, 'clb').best.t, 'Club Oval', 'the letters in order');
  assert.equal(F.search(items, 'anan').best.t, 'Anna', 'one letter wrong');
  const anna = F.search(items, 'anna');
  assert.deepEqual(
    anna.list.filter((x: FindHit) => x.g === 'With Anna').map((x: FindHit) => x.t),
    ['QA Racing', 'Winter Cup', 'Club cup'],
    'a driver: the team, the championships and the rallies'
  );
  assert.deepEqual(
    F.search(items, 'qa racing')
      .list.filter((x: FindHit) => x.g === 'Drivers of QA Racing')
      .map((x: FindHit) => x.t),
    ['Anna', 'Bjorn']
  );
  assert.equal(F.search(items, 'nov').best.key, 'rally:n1', 'a rally by its month');
  assert.deepEqual(F.search(items, 'zzzz').list, []);
});

test('the chips: a count per kind, one kind at a time, the rallies of one thing', () => {
  const r = F.search(items, 'club');
  assert.equal(r.counts.track, 1);
  assert.equal(r.counts.custom, 1);
  assert.equal(r.counts.rally, 1);
  assert.equal(r.counts.all, 4, 'the stage, a rally, the rulebook and the layout');
  assert.deepEqual(titles(F.search(items, 'club', { kind: 'custom' })), ['Club night TV']);
  const of = F.search(items, '', { of: { id: 'b', kind: 'driver', t: 'Bjorn' } });
  assert.deepEqual(titles(of), ['Club cup', 'Oval night'], 'newest first');
  assert.equal(of.list[0].g, 'With Bjorn');
  assert.deepEqual(
    titles(F.search(items, '', { kind: 'rally' })),
    ['Club cup', 'Oval night'],
    'a chip with nothing typed lists all of its kind'
  );
});

test('nothing typed: Recent and Do; ">" only the things to do', () => {
  let recent = F.remember(
    [],
    items.find((x: FindHit) => x.key === 'track:t')
  );
  recent = F.remember(
    recent,
    items.find((x: FindHit) => x.key === 'driver:a')
  );
  recent = F.remember(
    recent,
    items.find((x: FindHit) => x.key === 'track:t')
  );
  recent = F.remember(recent, {
    kind: 'setting',
    key: 'setting:Club logo@Home',
    t: 'Club logo',
    w: 'App Settings',
    setting: { t: 'Club logo' }
  });
  recent.push({ key: 'driver:gone', kind: 'driver', t: 'Gone' });
  assert.equal(
    F.remember(
      recent,
      items.find((x: FindHit) => x.kind === 'do')
    ),
    recent,
    'a thing to do is not remembered'
  );
  const r = F.search(items, '', { recent });
  assert.deepEqual(
    r.list.filter((x: FindHit) => x.g === 'Recent').map((x: FindHit) => x.t),
    ['Club logo', 'Club Oval', 'Anna'],
    'the newest first, each once; a setting kept as it was; a record that is gone left out'
  );
  assert.deepEqual(
    r.list.filter((x: FindHit) => x.g === 'Do').map((x: FindHit) => x.t),
    ['Back up now', 'Add a driver']
  );
  assert.deepEqual(titles(F.search(items, '>', { recent })), ['Back up now', 'Add a driver']);
  assert.deepEqual(titles(F.search(items, '>add')), ['Add a driver']);
  assert.equal(F.remember([], null).length, 0);
  assert.equal(
    Array.from({ length: 12 }, (_, i) => i).reduce((l, i) => F.remember(l, { kind: 'page', key: 'p' + i, t: 'P' + i }), []).length,
    8
  );
});

test('the actions of each kind: Enter is the first', () => {
  const ids = (k: string) => F.actionsOf(items.find((x: FindHit) => x.key === k)).map((a: { id: string }) => a.id);
  assert.deepEqual(ids('track:t'), ['edit', 'rallies']);
  assert.deepEqual(ids('driver:a'), ['edit', 'rallies']);
  assert.deepEqual(ids('champ:ch'), ['standings', 'edit', 'rallies']);
  assert.deepEqual(ids('help:find'), ['open']);
  assert(F.near('anan', 'anna') && F.near('club', 'clubs') && !F.near('club', 'cart'));
  assert(F.inOrder('clb', 'club') && !F.inOrder('lcb', 'club'));
});

test('the panel: chips, the preview, the keys, and every action wired', () => {
  const mb = code('renderer/mainbar.js');
  assert(has(code('renderer/index.html'), '<script src="findindex.js"></script>'));
  assert(
    has(
      mb,
      'res = F.search(index, query(), { kind, of, recent: readRecent(), settings: settingsOf(query()), found: looked.for === query() ? looked.list : [], titles: reading });'
    )
  );
  assert(has(mb, "if (ev.key === 'Tab') {"));
  assert(has(mb, "if (a.id === 'rallies') {"));
  assert(
    !/racesetups|sessions|'racing'|raceWith|SYSTEMS/.test(mb.slice(mb.indexOf('fd-chip') - 9000)),
    'Find opens nothing of the lap race'
  );
  assert(has(mb, "const r = await api.backupMake({ kind: 'hand', note: 'Made from Find' });"));
  assert(has(mb, 'Help.view().select(x.id);'));
  assert(has(mb, '<aside class="fd-pv" aria-live="polite"></aside>'));
  assert(/\['home', [^\]]*'find'[,\]]/.test(code('renderer/helpview.js')), 'the Help article is in the navigation');
});

test('a car number, a stage run and a time are read from what is typed, and only when nothing else is', () => {
  const { ask } = require('../renderer/home/rallyfind.js');
  for (const t of ['car 12', 'Car #12', '#12', 'no. 12', ' number 12 ']) assert.deepEqual(ask(t), { no: 12 }, t);
  for (const t of ['stage 4 car 3', 'car 3 stage 4', 'car 3 on ss4', '#3 stage 4']) assert.deepEqual(ask(t), { no: 3, stage: 4 }, t);
  assert.deepEqual(ask('41.86'), { fromUs: 41860000, toUs: 41870000 });
  assert.deepEqual(ask('41,8 s'), { fromUs: 41800000, toUs: 41900000 });
  assert.deepEqual(ask('1:02.345 stage 2'), { fromUs: 62345000, toUs: 62346000, stage: 2 });
  for (const t of ['', '12', 'stage 4', 'car', 'cars 12', 'carl 12', 'car 12 anna', 'lancia 037', '2.4.0', '> car 12', 'stage 4 911', 's']) assert.equal(ask(t), null, t); // prettier-ignore
  for (const t of ['s4 pieter', 'pieter s4', 'Pieter on stage 4', 'ss 4 pieter']) assert.deepEqual(ask(t), { stage: 4, who: 'pieter' }, t);
  assert.deepEqual(ask('s4 car 3'), { no: 3, stage: 4 });
});
test('Find: a driver on a stage, and what a car drove in all', () => {
  const RF = require('../renderer/home/rallyfind.js'),
    entry = (driverId: string, driverName: string) => ({ driverId, driverName }),
    rallies = [
      { date: '2026-11-24', entries: [entry('p1', 'Pieter Jansen'), entry('x', 'Zoë van Dam')] },
      { date: '2026-12-22', entries: [entry('p2', 'Jan-Pieter Bos'), entry('p1', 'Pieter Jansen'), {}] },
      { date: '2026-12-23' }
    ];
  assert.deepEqual(RF.who('pieter', rallies), ['p2', 'p1'], 'the newest rally first');
  assert.deepEqual([RF.who('pieter j', rallies), RF.who('zoe', rallies), RF.who('anna', rallies)], [['p2', 'p1'], ['x'], []]);
  const row = { eventId: 'a', eventName: 'Night a', entryId: 'e3', no: 3, driverName: 'Anna', carName: 'BRM', className: 'Modern', stages: 5, us: 120500000 }, // prettier-ignore
    lists = { rallies: [], events: [{ eventId: 'a', name: 'Night a', date: '2026-11-24', summary: { stages: 5, runsDone: 9 } }] },
    of = (more: object) => RF.found({ fromUs: 120500000, toUs: 120510000 }, lists, [], [{ ...row, ...more }])[0];
  assert.deepEqual([of({}).t, of({}).sub, of({}).facts[0]], ['Car 3 · Total · 2:00.50', 'Anna · BRM · Night a', ['Total', '2:00.50', 'p']]);
  assert.match(of({ stages: 3 }).sub, /^after 3 of 5 stages · /);
  assert.deepEqual(F.actionsOf(Object.assign(F.prep(of({})), { score: 500 })).map((a: { id: string }) => a.id), ['results']); // prettier-ignore
});
test('the car and the runs that were looked up come first, and go where they were driven', () => {
  const RF = require('../renderer/home/rallyfind.js'),
    ev = (eventId: string, date: string, runsDone: number) => ({ eventId, name: 'Night ' + eventId, date, summary: { runsDone } }),
    lists = {
      events: [ev('a', '2026-11-24', 9), ev('b', '2026-12-22', 0)],
      rallies: ['a', 'b'].map(id => ({ id, entries: [{ entryId: 'e3', no: 3, driverName: 'Anna', carName: 'BRM', className: 'Modern' }] }))
    },
    run = { eventId: 'a', runId: 'e3@4', eventName: 'Night a', no: 3, stage: 4, stageName: 'Snow Pass', driverName: 'Anna', carName: 'BRM', className: 'Modern', shownUs: 47660000, wall: Date.UTC(2026, 10, 24, 12) }, // prettier-ignore
    items = (o: object, runs: object[]) => RF.found(o, lists, runs).map((x: object, i: number) => Object.assign(F.prep(x), { score: 500 - i })); // prettier-ignore
  assert.deepEqual(items({ no: 3 }, [run]).map((x: FindHit) => x.t), ['Car 3 · Anna', 'Car 3 · Anna', 'Car 3 · Stage 4 · 47.66']); // prettier-ignore
  assert.match(items({ no: 3 }, [])[0].sub, /Night b/, 'the newest rally first');
  const found = items({ no: 3, stage: 4 }, [run]),
    res = F.search(F.build(D), 'stage 4 car 3', { found });
  assert.deepEqual([res.best.t, res.counts.run, res.list[0].sub], ['Car 3 · Stage 4 · 47.66', 1, 'Anna · BRM · Snow Pass · Night a']);
  assert.deepEqual(F.actionsOf(found[0]).map((a: { id: string }) => a.id), ['results']); // prettier-ignore
  assert.equal(F.search(F.build(D), '> stage', { found }).counts.run, undefined);
  // voided, or driven twice: which run counts
  const said = (more: object) => { const x = RF.found({ no: 3, stage: 4 }, lists, [{ ...run, status: 'ok', ...more }])[0]; return [x.t, x.sub.split(' · ')[0], x.lines]; }, // prettier-ignore
    voided = { end: 'void', us: 48100000, counts: false };
  assert.deepEqual(said({ tries: [voided, { end: 'finished', us: 47660000, counts: true }] }), ['Car 3 · Stage 4 · 47.66', 'run 2 of 2 counts, run 1 48.10 voided', ['run 2 of 2 counts, run 1 48.10 voided']]); // prettier-ignore
  assert.deepEqual(said({ status: null, shownUs: null, tries: [voided] }).slice(0, 2), ['Car 3 · Stage 4 · no time', 'no run counts yet, run 1 48.10 voided']); // prettier-ignore
  assert.equal(said({ tries: [voided] })[1], 'the time that was typed counts, run 1 48.10 voided');
  assert.deepEqual(said({ tries: [{ end: 'finished', us: 47660000, counts: true }] }).slice(1), ['Anna', undefined]);
});
test('rallies in Find: the rallies, rulebooks and classes; what a stage, a driver and a car did in them', () => {
  const RF = require('../renderer/home/rallyfind.js'),
    night = (id: string, name: string, date: string, state: string, more = {}) => ({ eventId: id, context: 'event', name, date, state, simulated: false, championship: null, summary: { stages: 5, cars: 22, runsDone: 74, leader: { driverId: 'a', driverName: 'Anna', totalUs: 119790000 } }, ...more }), // prettier-ignore
    time = {
      context: 'event',
      driverId: 'a',
      driverName: 'Anna',
      carId: 'c1',
      carName: 'BRM Chevron',
      stageId: 't',
      stageName: 'Club Oval',
      us: 41520000,
      wall: Date.UTC(2026, 10, 24, 12),
      runs: 6
    },
    rally = {
      events: [night('n2', 'Night 2', '2026-11-24', 'final'), night('n3', 'Night 3', '2026-12-22', 'running'), night('p', 'Practice', '2026-12-01', 'final', { context: 'practice' })],
      records: [{ ...time, classId: '' }, { ...time, classId: 'modern', className: 'Modern' }],
      counts: { drivers: { a: { runs: 6, last: time.wall } }, cars: { c1: { runs: 6, last: time.wall } }, stages: { t: { runs: 6, last: time.wall } } }, // prettier-ignore
      rulebooks: [{ id: 'rb', name: 'Winter rules' }],
      classes: [{ id: 'modern', name: 'Modern' }],
      rallies: [{ id: 'n2', rulebook: 'rb', entries: [{ driverId: 'a', carId: 'c1' }], stages: [{ id: 't', name: 'Club Oval' }] }, { id: 'n3', entries: [{ driverId: 'a', carId: 'c1' }], stages: [] }]
    }, // prettier-ignore
    list = F.build({ ...D, tracks: [{ id: 't', name: 'Club Oval', stageType: 'lapLoop', surface: 'gravel' }], rally, pages: RF.pages(true, true, [['matrix', 'Stage matrix', 'database']]), actions: RF.actions({ button: 'Resume the rally', name: 'Night 3' }) }), // prettier-ignore
    of = (key: string) => list.find((x: FindHit) => x.key === key);
  assert.equal(of('rally:n2').sub, '24 Nov 2026 · final · 22 cars · Anna won');
  assert.equal(of('rally:n3').sub, '22 Dec 2026 · not finished · 22 cars · Anna leads');
  assert.ok(!of('rally:p'), 'a practice session is no rally');
  assert.match(of('book:rb').sub, /^used by 1 rally/);
  assert.equal(of('class:modern').sub, 'Class · 1 record');
  assert.match(of('track:t').sub, /gravel · record 41\.52 Anna$/);
  assert.equal(of('driver:a').sub, 'Team QA Racing · 6 stage runs · 1 stage record');
  assert.deepEqual(of('driver:a').facts[0], ['Rallies', 2]);
  const anna = F.search(list, 'anna');
  assert.deepEqual(anna.list.filter((x: FindHit) => x.kind === 'rally').map((x: FindHit) => x.t), ['Night 3', 'Night 2'], 'the newest first'); // prettier-ignore
  assert.deepEqual(titles(F.search(list, '', { of: { id: 'c1', kind: 'car', t: 'BRM Chevron' } })).slice(0, 2), ['Night 3', 'Night 2']); // prettier-ignore
  const acts = (key: string) => F.actionsOf(of(key)).map((a: { id: string }) => a.id);
  assert.deepEqual([acts('rally:n3'), acts('driver:a'), acts('book:rb')], [['results', 'edit', 'home'], ['edit', 'rallies'], ['edit']]);
  assert.equal(F.search(list, 'rotation').best.key, 'page:hall:rotation');
  assert.equal(F.search(list, 'stage matrix').best.key, 'page:results:matrix');
  assert.equal(F.search(list, 'start').best.key, 'do:start', 'Resume the rally is found by "start"');
  // a name that is typed finds the rally, not the button that names it too
  const named = F.search(list, 'night 3');
  assert.equal(named.best.key, 'rally:n3');
  assert.equal(named.list.find((x: FindHit) => x.key === 'do:start').g, 'More', 'the button follows under More');
  const own = (x: FindHit) => x.t.toLowerCase().includes('oval');
  const rows = F.search(list, 'oval').list.filter((x: FindHit) => x.g !== 'Rallies on Club Oval');
  assert.ok(own(rows[0]) && rows.every((x: FindHit, i: number) => !i || own(rows[i - 1]) || !own(x)), 'its own title first, for every kind of row'); // prettier-ignore
  // a rally that has not started: Enter opens it, and its cars are counted although nobody is checked in
  const plan = (checkIn: string[]) =>
    RF.entries({
      ...rally,
      rallies: [{ id: 'p1', entries: checkIn.map((c, i) => ({ entryId: 'e' + i, checkIn: c })) }],
      events: [{ eventId: 'p1', name: 'Plan', date: '2027-01-26', state: 'setup', context: 'event', summary: { stages: 1, cars: 0, runsDone: 0, leader: null } }] // prettier-ignore
    })[0];
  assert.match(plan(['notYet']).sub, /not started · 1 car$/);
  assert.match(plan(['notYet', 'in', 'wd']).sub, /2 cars$/);
  assert.deepEqual(F.actionsOf(plan(['notYet'])).map((x: { id: string }) => x.id), ['edit', 'home']); // prettier-ignore
  // while the records are still read, only what is called that itself: the list has no rally yet
  const early = F.build({ ...D, drivers: [], tracks: [], rally: undefined, actions: RF.actions({ button: 'Start the rally', name: 'Club Night 4' }) }); // prettier-ignore
  assert.equal(F.search(early, 'Club Night 4', { titles: true }).best, null);
  assert.equal(F.search(early, 'start the', { titles: true }).best.key, 'do:start');
  assert.equal(RF.pages(false, false, []).length, 1, 'Hall Control is only there while a rally is open');
});
