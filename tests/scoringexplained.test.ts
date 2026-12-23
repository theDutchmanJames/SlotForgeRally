'use strict';
// App Settings › Scoring explained (renderer/scoring.ts): the examples are worked out by the rally engine; here they are held against sums made by hand.
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const X = require('../renderer/scoring.js'),
  Rules = require('../renderer/rally/rulebook.js'),
  Speed = require('../renderer/speed.js');
type Cell = string | { text: string; dropped: boolean };
const cfg = (more: Record<string, unknown> = {}) => Rules.resolve(null, more).cfg;
const rows = (w: { table: { rows: { cells: Cell[] }[] } }) => w.table.rows.map(r => r.cells);
const line = (w: { table: { rows: { cells: Cell[] }[] } }, car: string) => rows(w).find(c => c[1] === car)!;

test('every question has its table and a line with numbers under each formula', () => {
  assert.equal(new Set(X.TOPICS.map((t: { id: string }) => t.id)).size, X.TOPICS.length);
  for (const t of X.TOPICS) {
    assert.match(t.question, /\?$/, t.id);
    for (const p of t.rules) assert(Rules.field(p), `${t.id}: ${p} is a setting of the rulebook`);
    const w = X.work(t.id, cfg());
    assert(w.table.rows.length > 0, t.id);
    for (const r of w.table.rows) assert.equal(r.cells.length, w.table.head.length, t.id);
    for (const f of t.formulas) assert(w.live[f.key], `${t.id}: ${f.key}`);
  }
});

test('totals: the times as shown, or the stored times, rounded or cut off', () => {
  // car 7: 42.315 + 26.305 + 51.875 = 120.495; rounded per stage 42.32 + 26.31 + 51.88 = 120.51
  assert.equal(line(X.work('totals', cfg()), '#7')[5], '2:00.51');
  assert.equal(line(X.work('totals', cfg(), { changed: { 'timing.totals': 'stored' } }), '#7')[5], '2:00.50');
  // cut off per stage: 42.31 + 26.30 + 51.87 = 120.48
  assert.equal(line(X.work('totals', cfg(), { changed: { 'timing.display': 'truncate' } }), '#7')[5], '2:00.48');
  const w = X.work('totals', cfg());
  assert.equal(w.live.total, 'Car 7: 42.32 + 26.31 + 51.88 = 2:00.51');
  assert.equal(rows(w)[0][1], '#3');
});

test('max time: a run over it, a breakdown, no start and a missed stage as the rulebook says', () => {
  const at = (what: string, changed: Record<string, unknown> = {}, sec = 27.4) =>
    line(X.work('max', cfg(), { values: { what, c12s2: sec }, changed }), '#12');
  assert.equal(at('ok')[3], '27.40');
  assert.equal(at('over')[3], '120.00 MT');
  assert.equal(at('over')[5], '3:35.76', '43.40 + 120.00 + 52.36');
  assert.equal(at('over', { 'run.maxTimeSec': 90 })[3], '90.00 MT');
  assert.equal(at('ok', { 'run.maxTimeSec': 20 })[3], '20.00 MT', 'a finish after the max time is no finish');
  assert.equal(at('ok', { 'run.maxTimeSec': 27.4 })[3], '27.40', 'a finish at exactly the max time counts');
  assert.equal(at('breakdown')[3], '120.00 MT');
  assert.equal(at('breakdown', { 'run.breakdown': 'dnf' })[0], 'NC');
  assert.equal(at('dnf')[0], 'NC');
  assert.equal(at('dnf', { 'results.dnfCounts': 'maxTime' })[5], '3:35.76');
  assert.equal(at('dns')[5], '3:35.76');
  assert.equal(at('dns', { 'results.dnsCounts': 'notClassified' })[0], 'NC');
  assert.equal(at('missed')[3], '120.00 MT');
  assert.equal(at('missed', { 'run.missedStage': 'notClassified' })[0], 'NC');
});

test('penalties are in the stage time; a bonus takes off', () => {
  const w = X.work('penalties', cfg(), { values: { c7s1: 42.31, jump: true, late: true, own: -2 } });
  assert.deepEqual(line(w, '#7').slice(2, 5), ['42.31', '+5.00 +10.00 -2.00', '55.31']);
  assert.equal(line(X.work('penalties', cfg(), { changed: { 'run.jump.penaltySec': 3 } }), '#7')[4], '45.31');
  assert.equal(line(X.work('penalties', cfg(), { changed: { 'run.jump.mode': 'ignore' } }), '#7')[4], '42.31');
});

test('ties: decided by the rule that is chosen, or shared with the next place skipped', () => {
  const places = (tie: string) => rows(X.work('ties', cfg(), { values: { tie } })).map(c => `${c[0]}${c[1]}`);
  assert.deepEqual(places('stage1'), ['1#12', '2#7', '3#1']);
  assert.deepEqual(places('shared'), ['1#7', '1#12', '3#1']);
  assert.deepEqual(rows(X.work('ties', cfg())).map(c => c[1])[0], '#12', 'nothing chosen: the rulebook');
  assert.match(X.work('ties', cfg(), { values: { c7s1: 42.4 } }).live.who, /^No tie/);
});

test('points of a round, with the power stage when it is on', () => {
  const off = X.work('points', cfg());
  assert.deepEqual(rows(off).map(c => c[3]), ['25', '20', '16', '13']); // prettier-ignore
  const on = X.work('points', cfg(), { changed: { 'powerStage.on': true } });
  // totals: #7 68.21, #3 68.26, #12 69.10, #1 69.75; stage 2: #12, #7, #3
  assert.deepEqual(rows(on).map(c => [c[1], c[4], c[5]]), [['#7', '+2', '27'], ['#3', '+1', '21'], ['#12', '+3', '19'], ['#1', '–', '13']]); // prettier-ignore
});

test('the season: the best rounds count, a round not driven is not dropped', () => {
  // A 1 2 1 8 2 = 25 20 25 8 20: drops 8 → 90; B 2 1 3 1 3 = 20 25 16 25 16: drops 16 → 86; C 3 3 2 2 – = 16 16 20 20 → 72
  const w = X.work('season', cfg());
  assert.deepEqual(rows(w).map(c => [c[1], c[7]]), [['Driver A', '90'], ['Driver B', '86'], ['Driver C', '72']]); // prettier-ignore
  assert.deepEqual(rows(w)[0][5], { text: '8', dropped: true });
  assert.equal(rows(w)[2][6], '–');
  assert.equal(rows(X.work('season', cfg(), { changed: { 'champ.bestN': 0 } }))[0][7], '102', '102 for B: every round counts');
});

test('average and scale speed, in the unit of the app', () => {
  // 40.2 m in 42.31 s = 3.4205 km/h; × 32 = 109.45
  const w = X.work('speed', cfg());
  assert.deepEqual(rows(w)[0], ['40.2 m', '3.4 km/h', '109.5 km/h', '1.29 km']);
  assert.equal(rows(X.work('speed', cfg(), { settings: { speedUnit: 'mph' } }))[0][2], '68.0 mph');
  assert.equal(Speed.stageSpeed(40.2, 42.31, 32, {}), '109.5 km/h at scale');
  assert.equal(Speed.stageSpeed(40.2, 42.31, 32, { speedKind: 'model' }), '3.4 km/h');
  assert.equal(Speed.stageSpeed(0, 42.31, 32, {}), '');
  assert.deepEqual(Speed.timesOf({ timeDp: 7, timeShow: 'x' }), { dp: 2, display: 'round' });
});

test('what is typed is read, or refused', () => {
  const f = (kind: string, more = {}) => ({ key: 'x', label: '', kind, def: 0, ...more });
  assert.equal(X.read(f('time'), '42,31'), 42.31);
  assert.equal(X.read(f('time'), '1:02.5'), 62.5);
  for (const bad of ['', '0', '1:75', 'abc', '-3']) assert.equal(X.read(f('time'), bad), null, bad);
  assert.equal(X.read(f('place'), ''), '');
  assert.equal(X.read(f('num', { min: 1, whole: true }), '2.5'), null);
  assert.equal(X.read(f('num'), '−5'), -5);
});

test('the rules in use, and what Try it uses instead', () => {
  const r = X.rulesOf('max', cfg({ 'run.maxTimeSec': 90 }), cfg({ 'run.maxTimeSec': 60 }))[0];
  assert.deepEqual([r.label, r.text, r.trying], ['Max time per stage', '90 s', '60 s']);
});

test('the sheet for the wall: every question on one page, names escaped', () => {
  const h = X.sheetHtml(cfg(), { title: 'How the scoring works', rulebook: 'Club <b>' });
  for (const t of X.TOPICS) assert(h.includes(`<h2>${t.question.replace(/'/g, '&#39;')}</h2>`), t.id);
  assert(h.includes('Club &lt;b&gt;') && !/<script/.test(h));
});
