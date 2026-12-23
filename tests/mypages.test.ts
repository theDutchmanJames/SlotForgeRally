'use strict';
// The pages of My racing (renderer/practice/): the statistics of one driver from the winter rallies, a rival beside him, the charts, the words for the
// voice, and text of a driver or a file that cannot become markup.
const { test } = require('node:test'),
  assert = require('node:assert/strict');
process.env.TZ = 'UTC';
const { fixture } = require('../tools/qa/fixtures/load-rally.cts'),
  Sample = require('../tools/qa/fixtures/practice-sample.cts'),
  K = require('../renderer/rally/corrections.js'),
  Rules = require('../renderer/rally/rulebook.js'),
  F = require('../renderer/practice/practicefacts.js'),
  M = require('../renderer/practice/mystats.js'),
  C = require('../renderer/practice/practicecharts.js'),
  Run = require('../renderer/practice/practicerun.js');
type Any = any; // records of the fixture and rows of the storage

const F3 = fixture('final');
const inputs = F3.rally.events.map((e: Any) => ({ event: e.event, rulebook: e.rulebook, runs: e.runs.map((r: Any) => r.run || r) }));
const rally = (driver: string) => inputs.map((i: Any) => M.eventOf(i, driver)).filter(Boolean);

test('my statistics: the places and gaps of the standings, per kind of stage and beside a rival', () => {
  const mine = rally('lotte-visser'),
    last = mine.find((e: Any) => e.eventId === 'winter-3');
  assert.deepEqual([last.pos, last.classPos, last.gapUs, last.stages.length], [2, 1, 160000, 5]);
  const won = mine.flatMap((e: Any) => e.stages.filter((s: Any) => s.pos === 1).map((s: Any) => `${e.eventId} ${s.stageId}`));
  assert.deepEqual(won.sort(), ['winter-2 quarry-climb', 'winter-3 snow-pass', 'winter-3 twin-ridge']);
  const f = M.figures(mine);
  assert.deepEqual([f.events, f.stages, f.stageWins, f.podiums, f.wins, f.classWins, f.maxTimes], [2, 8, 3, 1, 0, 1, 0]);
  const suits = M.suits(mine);
  assert.deepEqual([suits[0].gapUs, suits[suits.length - 1].label], [0, 'On gravel']);
  // Pieter won by 0.16 s, and is the rival to begin with
  assert.equal(M.nearest(mine), 'pieter-jansen');
  const c = M.compare(mine, 'pieter-jansen');
  assert.deepEqual([c.events, c.quicker, c.slower, c.last!.total.diffUs, c.last!.pairs.length], [2, 3, 4, 160000, 5]);
  // the other way round it is the same comparison
  const back = M.compare(rally('pieter-jansen'), 'lotte-visser');
  assert.deepEqual([back.quicker, back.slower, back.last!.total.diffUs], [4, 3, -160000]);
  assert.deepEqual(M.compare(mine, 'nobody'), { events: 0, quicker: 0, slower: 0, last: null, all: [], name: '' });
  assert.equal(M.nearest([]), '');
  // a simulated rally and one without him are no results of his
  assert.equal(M.eventOf({ ...inputs[0], event: { ...inputs[0].event, simulated: true } }, 'lotte-visser'), null);
  assert.equal(M.eventOf(inputs[0], 'nobody'), null);
});

test('a stage where one of the two has no time is left out of the comparison', () => {
  const i = inputs.find((x: Any) => x.event.id === 'winter-3'),
    entry = i.event.entries.find((e: Any) => e.driverId === 'pieter-jansen').entryId,
    runs = i.runs.map((r: Any) => (r.entryId === entry && r.stage === 1 ? { ...r, corrections: [...r.corrections, { id: r.runId + '#9', kind: 'setStatus', value: 'MT', reason: 'Max time', by: 'Desk', wall: 9e12, attempt: null }] } : r)); // prettier-ignore
  const c = M.compare([M.eventOf({ ...i, runs }, 'lotte-visser')!], 'pieter-jansen');
  assert.deepEqual(c.last!.pairs.map((p: Any) => p.stage), [2, 3, 4, 5]); // prettier-ignore
});

test('the practice of the sample is timed by the engine as it was written down', () => {
  const s = Sample.sample(F3.catalogue, new Date(2026, 11, 23, 20).getTime()),
    today = s.events[7],
    cfg = Rules.resolve(today.event.stages[0].overrides ? today.rulebook || null : null, today.event.overrides).cfg,
    off = today.runs.map((r: Any) => K.official(r.run, { ...cfg, ...F.stageOf(F3.catalogue.tracks[1], 2).cfg }));
  assert.equal(today.runs.length, 9);
  assert.deepEqual([off[6].status, off[6].measuredUs, off[5].status], ['ok', 25880000, 'DNF']);
});

let n = 0;
const row = (day: number, times: number[], setup: string, more: Any = {}): Any => ({ context: 'practice', eventId: 'p' + ++n, runId: 'r1@1', stageId: 'q', variant: 'x', lapM: 9.8, driverId: 'd', carId: 'c', status: 'ok', counts: true, shownUs: Math.round(times[times.length - 1] * 1e6), wall: new Date(2026, 11, day, 20, n).getTime(), setupName: setup, conditions: '', points: times.map((t, i) => ({ key: i === times.length - 1 ? 'F' : 'L1S' + (i + 1), cumUs: Math.round(t * 1e6) })), ...more }); // prettier-ignore

test('the charts draw every run once, keep names as text and say nothing without runs', () => {
  const evil = '<img src=x onerror=alert(1)>',
    runs = [row(1, [8, 18, 26], 'A'), row(2, [8.1, 18.2, 26.4], evil), row(3, [7.9, 17.8, 25.8], evil), row(4, [8, 18, 25], evil, { counts: false, status: 'EXC' })], // prettier-ignore
    o = { recordUs: 25.5e6, setups: ['A', evil] },
    svg = C.trend(runs, o);
  assert.equal((svg.match(/<circle/g) || []).length, 4);
  assert(svg.includes('25.80 PB') && !svg.includes('<img'), 'a setup with a tag in its name stays text');
  assert(!C.spread([{ setup: 'A', runs: runs.slice(0, 1) }, { setup: evil, runs: runs.slice(1, 3) }], o).includes('<img')); // prettier-ignore
  assert(!/NaN|Infinity|undefined/.test(svg + C.bars([25.8e6, 26.4e6], 'pc-s1') + C.bars([26e6], 'pc-s1')));
  assert.equal(C.trend([], o), '');
  assert.equal(C.signed(-40000), '−0.04');
  assert.deepEqual(C.ticks(25.4e6, 26.6e6, 6).slice(0, 2), [25.4e6, 25.6e6]);
});

test('the voice says the difference as a person would', () => {
  assert.deepEqual([-40000, 10000, 300000, -1520000, 2000].map(Run.spoken), ['four hundredths up', 'one hundredth down', 'three tenths down', '1.52 seconds up', 'level with the ghost']); // prettier-ignore
  assert.equal(Run.spokenPoint('Lap 2 · Split 1'), 'Lap two, Split one');
});
