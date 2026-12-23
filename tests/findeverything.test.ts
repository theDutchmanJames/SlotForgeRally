'use strict';
// 2.4.0: Find (Ctrl K) reworked (renderer/findindex.js, mainbar.js, SlotForgeRestyle.md "Find Everything"): every kind of thing of the app, ranked by
// word and word start with a little room for typing errors, the things linked to the best match, a count per kind for the chips, the actions of each
// thing (Enter: the first), Recent and Do when nothing is typed.
const test = require('node:test'),
  assert = require('node:assert/strict');
const F = require('../renderer/findindex.js');
const { code, has } = require('./source.cjs');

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
  racesetups: [{ id: 'su', name: 'Check race', sessionType: 'race', track: 't' }],
  championships: [{ id: 'ch', name: 'Winter Cup', rounds: [{}, {}], roster: [{ driver: 'a' }] }],
  sessions: [
    {
      id: 's1',
      setupName: 'Check race',
      sessionType: 'race',
      trackId: 't',
      trackName: 'Club Oval',
      date: '2026-11-19T19:00:00Z',
      standings: [
        { pos: 2, driverId: 'b', driverName: 'Bjorn', carId: 'c1', laps: 10, best: 5100 },
        { pos: 1, driverId: 'a', driverName: 'Anna', carId: 'c1', laps: 10, best: 5000 }
      ]
    },
    {
      id: 's0',
      setupName: 'Club night',
      sessionType: 'race',
      trackId: 't2',
      trackName: 'Big Wood',
      date: '2026-10-01T19:00:00Z',
      standings: [{ pos: 1, driverId: 'b', driverName: 'Bjorn', laps: 8, best: 6000 }]
    }
  ],
  layouts: [{ id: 'l1', name: 'Club night TV', widgets: [{}] }],
  systems: [{ e: 'fuelrules', sub: 'fuel', label: 'Fuel System', list: [{ id: 'f1', name: 'Club fuel' }] }],
  help: [{ id: 'find', title: 'Find (Ctrl K)', note: 'Every driver' }],
  pages: [{ t: 'Tracks', w: 'Database', go: { tab: 'database', sub: 'tracks' } }],
  actions: [
    { id: 'backup', t: 'Back up now', w: 'Backups' },
    { id: 'add:drivers', t: 'Add a driver', w: 'Database' }
  ]
};
const items = F.build(D, { champ: () => ({ leader: 'Anna', driven: 1, next: 'Round 2' }) });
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
  ['driver', 'car', 'track', 'team', 'race', 'setup', 'champ', 'system', 'custom', 'help', 'page', 'do'].forEach(k =>
    assert(kinds.has(k), k)
  );
  const t = items.find((x: FindHit) => x.key === 'track:t');
  assert.equal(t.sub, '4 lanes · 22.6–24.5 m · best 5.000 Anna');
  assert.equal(t.kicker, 'Stage · raced on 1 time');
  assert.equal(items.find((x: FindHit) => x.key === 'track:t2').sub, '2 lanes · 15 m · best 6.000 Bjorn', 'one length: the track length');
  assert.equal(items.find((x: FindHit) => x.key === 'driver:a').sub, 'Team QA Racing · 1 race · best 5.000');
  const race = items.find((x: FindHit) => x.key === 'race:s1');
  assert.match(race.sub, /^Thu 19 Nov · Club Oval · Anna won · 2 drivers$/);
  assert.deepEqual(race.facts[0], ['Winner', 'Anna']);
  assert.equal(race.setupId, 'su', 'the race setup of a race, by its name: Race it again');
  assert.equal(items.find((x: FindHit) => x.key === 'champ:ch').sub, '2 rounds · 1 driver · Anna leads · next Round 2');
  assert.equal(F.build({ tracks: [{ id: 'x', name: 'X', lanes: 2, length: 10 }] }, { unit: 'ft' })[0].sub, '2 lanes · 32.8 ft');
});

test('the best match first, with what is linked to it', () => {
  const r = F.search(items, 'club');
  assert.equal(r.best.t, 'Club Oval');
  assert.equal(r.list[0].g, 'Best match');
  assert.equal(r.list[1].g, 'Races on Club Oval');
  assert.equal(r.list[1].t, 'Check race');
  assert.equal(F.search(items, 'clb').best.t, 'Club Oval', 'the letters in order');
  assert.equal(F.search(items, 'anan').best.t, 'Anna', 'one letter wrong');
  const anna = F.search(items, 'anna');
  assert.deepEqual(
    anna.list.filter((x: FindHit) => x.g === 'With Anna').map((x: FindHit) => x.t),
    ['QA Racing', 'Winter Cup', 'Check race'],
    'a driver: the team, the championships and the races'
  );
  assert.deepEqual(
    F.search(items, 'qa racing')
      .list.filter((x: FindHit) => x.g === 'Drivers of QA Racing')
      .map((x: FindHit) => x.t),
    ['Anna', 'Bjorn']
  );
  assert.equal(F.search(items, 'nov').best.key, 'race:s1', 'a race by its month');
  assert.deepEqual(F.search(items, 'zzzz').list, []);
});

test('the chips: a count per kind, one kind at a time, the races of one thing', () => {
  const r = F.search(items, 'club');
  assert.equal(r.counts.track, 1);
  assert.equal(r.counts.custom, 1);
  assert.equal(r.counts.system, 1);
  assert(r.counts.all >= 6);
  assert.deepEqual(titles(F.search(items, 'club', { kind: 'custom' })), ['Club night TV']);
  const of = F.search(items, '', { of: { id: 'b', kind: 'driver', t: 'Bjorn' } });
  assert.deepEqual(titles(of), ['Check race', 'Club night'], 'newest first');
  assert.equal(of.list[0].g, 'With Bjorn');
  assert.deepEqual(
    titles(F.search(items, '', { kind: 'race' })),
    ['Check race', 'Club night'],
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
  assert.deepEqual(ids('track:t'), ['edit', 'races', 'book']);
  assert.deepEqual(ids('driver:a'), ['edit', 'races', 'book']);
  assert.deepEqual(ids('race:s1'), ['open', 'again']);
  assert.deepEqual(ids('race:s0'), ['open'], 'no setup of that name: no Race it again');
  assert.deepEqual(ids('setup:su'), ['edit', 'home']);
  assert.deepEqual(ids('champ:ch'), ['standings', 'edit', 'home', 'races']);
  assert.deepEqual(ids('help:find'), ['open']);
  assert(F.near('anan', 'anna') && F.near('club', 'clubs') && !F.near('club', 'cart'));
  assert(F.inOrder('clb', 'club') && !F.inOrder('lcb', 'club'));
});

test('the panel: chips, the preview, the keys, and every action wired', () => {
  const mb = code('renderer/mainbar.js');
  assert(has(code('renderer/index.html'), '<script src="findindex.js"></script>'));
  assert(has(mb, 'res = F.search(index, query(), { kind, of, recent: readRecent(), settings: settingsOf(query()), titles: reading });'));
  assert(has(mb, "if (ev.key === 'Tab') {"));
  assert(has(mb, "if (a.id === 'races') {"));
  assert(has(mb, "return to({ focusSession: x.id, resultsSub: 'racing', tab: 'database', sub: 'results' });"));
  assert(has(mb, "if (a.id === 'again') return raceWith({ lastSetupId: x.setupId, champId: null, champTag: null });"));
  assert(has(mb, "const r = await api.backupMake({ kind: 'hand', note: 'Made from Find' });"));
  assert(has(mb, 'Help.view().select(x.id);'));
  assert(has(mb, '<aside class="fd-pv" aria-live="polite"></aside>'));
  assert(/\['home', [^\]]*'find'[,\]]/.test(code('renderer/helpview.js')), 'the Help article is in the navigation');
});

test('rallies in Find: the rallies, rulebooks and classes; what a stage, a driver and a car did in them', () => {
  const RF = require('../renderer/home/rallyfind.js'),
    night = (id: string, name: string, date: string, state: string, more = {}) => ({ eventId: id, context: 'event', name, date, state, simulated: false, championship: null, summary: { stages: 5, cars: 22, runsDone: 74, leader: { driverId: 'a', driverName: 'Anna', totalUs: 119790000 } }, ...more }), // prettier-ignore
    time = { context: 'event', driverId: 'a', driverName: 'Anna', carId: 'c1', carName: 'BRM Chevron', stageId: 't', stageName: 'Club Oval', us: 41520000, wall: Date.UTC(2026, 10, 24, 12), runs: 6 },
    rally = {
      events: [night('n2', 'Night 2', '2026-11-24', 'final'), night('n3', 'Night 3', '2026-12-22', 'running'), night('p', 'Practice', '2026-12-01', 'final', { context: 'practice' })],
      records: [{ ...time, classId: '' }, { ...time, classId: 'modern', className: 'Modern' }],
      bests: [time],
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
  assert.deepEqual(titles(F.search(list, '', { of: { id: 'c1', kind: 'car', t: 'BRM Chevron', rally: true } })).slice(0, 2), ['Night 3', 'Night 2']); // prettier-ignore
  const acts = (key: string) => F.actionsOf(of(key)).map((a: { id: string }) => a.id);
  assert.deepEqual([acts('rally:n3'), acts('driver:a'), acts('book:rb')], [['results', 'edit', 'home'], ['edit', 'races'], ['edit']]);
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
