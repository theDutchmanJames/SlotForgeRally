// Entries and championship, what 1.0 adds to the engine (docs/RALLY-ENGINE-1.0.md). The sums are worked out by hand, beside each test.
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
export type {};
