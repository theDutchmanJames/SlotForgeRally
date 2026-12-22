// SlotForge Rally engine: the rulebook (renderer/rally/rulebook.ts): the default, cleaning, the layers, the differences and the plain words.
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const R = require('../renderer/rally/rulebook.js');
const D = R.DEFAULT;
const QUICK = {
  name: 'Club night quick',
  run: { practice: { laps: 1 }, maxTimeSec: 90, restartsAllowed: 1 },
  groups: { size: 5, slotMin: 20 },
  entries: { perClassPerDriver: 2 }
};

test('default matches the plan §9', () => {
  assert.equal(D.run.startType, 'standing');
  assert.equal(D.run.maxTimeSec, 120);
  assert.deepEqual([D.run.practice.mode, D.run.practice.laps], ['laps', 2]);
  assert.deepEqual(D.run.jump, { mode: 'restartThenPenalty', restarts: 1, penaltySec: 5, toleranceMs: 0 });
  assert.deepEqual([D.timing.dp, D.timing.display, D.timing.totals], [2, 'round', 'asShown']);
  assert.deepEqual(D.results.tieBreaks, ['stage1', 'shared']);
  assert.deepEqual([D.groups.mode, D.groups.size, D.groups.slotMin, D.groups.changeoverMin], ['golf', 4, 25, 5]);
  assert.deepEqual(D.entries.classes.map((c: { name: string }) => c.name), ['Classic', '80s & 90s', 'Modern']); // prettier-ignore
  assert.equal(D.entries.perClassPerDriver, 1);
  for (const k of ['service', 'fuel', 'tyres', 'damage', 'weather']) assert.equal(D.game[k].mode, 'off', k);
  assert.equal(D.game.luck.random, false);
  assert.equal(D.control.scrutineering, false);
  assert.equal(D.control.parcFerme, false);
  assert.equal(D.powerStage.on, false);
  assert.deepEqual(D.awards.filter((a: { on: boolean }) => a.on).map((a: { id: string }) => a.id), ['bestJunior', 'bestRtr']); // prettier-ignore
  assert.equal(D.champ.bestN, 4);
  assert.equal(D.run.autoAcceptSec, 0);
});

test('the default is read-only and every default fits its own range', () => {
  assert.throws(() => {
    'use strict';
    D.run.maxTimeSec = 90;
  });
  const again = R.clean(D);
  assert.deepEqual(again.warnings, []);
  assert.deepEqual(R.diff(again.rulebook), []);
});

test('clean clamps ranges, drops unknown keys, fixes types', () => {
  const { rulebook: b, warnings } = R.clean({
    id: 'x',
    name: 'Mine',
    run: { maxTimeSec: 5, practice: { laps: 99 }, startType: 'rolling', lights: { randomDelayMs: [9000, 100] }, jump: { penaltySec: '5' } },
    timing: { dp: 4, blackoutMs: 100.6 },
    results: { tieBreaks: ['lastStage', 'coin', 'shared', 'stage1'] },
    entries: { classes: [{ id: 'a', name: 'A', rules: [{ field: 'x', op: '~', value: 1 }] }, { name: 'no id' }] },
    voltage: 12,
    game: { tyres: { table: { own: { gravel: 99 } } } }
  });
  assert.equal(b.id, 'x');
  assert.equal(b.run.maxTimeSec, 10);
  assert.equal(b.run.practice.laps, 10);
  assert.equal(b.run.startType, 'standing');
  assert.deepEqual(b.run.lights.randomDelayMs, [100, 5000]);
  assert.equal(b.run.jump.penaltySec, 5);
  assert.equal(b.timing.dp, 2);
  assert.equal(b.timing.blackoutMs, 101);
  assert.deepEqual(b.results.tieBreaks, ['lastStage', 'shared']);
  assert.deepEqual(b.entries.classes, [{ id: 'a', name: 'A', rules: [] }]);
  assert.deepEqual(b.game.tyres.table, { own: { gravel: 50, tarmac: 0, snow: 0, wet: 0 } });
  assert.equal('voltage' in b, false);
  assert.equal(b.groups.size, 4);
  for (const p of [
    'run.maxTimeSec',
    'run.practice.laps',
    'run.startType',
    'run.lights.randomDelayMs',
    'run.jump.penaltySec',
    'timing.dp',
    'voltage'
  ])
    assert.ok(
      warnings.some((w: string) => w.startsWith(p + ':')),
      p
    );
  assert.deepEqual(R.diff(R.clean(null).rulebook), []);
  assert.deepEqual(R.diff(R.clean('nonsense').rulebook), []);
});

test('resolve layers default → rulebook → event → stage, with sources', () => {
  const { cfg, source, warnings } = R.resolve(
    QUICK,
    { control: { scrutineering: true }, 'run.maxTimeSec': 120 },
    { 'run.startType': 'flying' }
  );
  assert.deepEqual(warnings, []);
  assert.equal(cfg.control.scrutineering, true);
  assert.equal(source['control.scrutineering'], 'event');
  assert.equal(cfg.run.startType, 'flying');
  assert.equal(source['run.startType'], 'stage');
  assert.equal(cfg.run.practice.laps, 1);
  assert.equal(source['run.practice.laps'], 'rulebook');
  assert.equal(cfg.run.maxTimeSec, 120);
  assert.equal(source['run.maxTimeSec'], 'event');
  assert.equal(source['timing.dp'], 'default');
  assert.deepEqual(
    R.diffResolved(cfg, source).map((d: { path: string; layer: string }) => [d.path, d.layer]),
    [
      ['run.startType', 'stage'],
      ['run.maxTimeSec', 'event'],
      ['control.scrutineering', 'event']
    ]
  );
  assert.equal(R.DEFAULT.run.startType, 'standing');
});

test('a full copy of the default has no rulebook sources', () => {
  const { source } = R.resolve(R.clean({ name: 'Copy' }).rulebook);
  assert.ok(Object.values(source).every(s => s === 'default'));
});

test('stage override refused for an event-only key', () => {
  const { cfg, source, warnings } = R.resolve(null, null, { timing: { dp: 3 }, run: { callRepeatSec: 10, maxTimeSec: 90 } });
  assert.equal(cfg.timing.dp, 2);
  assert.equal(source['timing.dp'], 'default');
  assert.equal(cfg.run.callRepeatSec, 90);
  assert.equal(cfg.run.maxTimeSec, 90);
  assert.equal(warnings.length, 2);
  assert.match(R.checkStageOverride('timing.dp', 3).error, /whole event/);
  assert.deepEqual(R.checkStageOverride('run.maxTimeSec', 90), { value: 90 });
  assert.match(R.checkStageOverride('run.nothing', 1).error, /not a setting/);
});

test('diff lists changed rows in table order', () => {
  const d = R.diff(QUICK);
  assert.equal(d.length, 5);
  assert.deepEqual(
    d.map((x: { label: string; fromText: string; toText: string }) => [x.label, x.fromText, x.toText]),
    [
      ['Practice laps', '2 laps', '1 lap'],
      ['Max time per stage', '120 s', '90 s'],
      ['Restarts allowed', '0', '1'],
      ['Drivers per group · time per slot', '4 · 25 min', '5 · 20 min'],
      ['Cars per driver per class', '1', '2']
    ]
  );
  assert.deepEqual([d[1].group, d[1].path, d[1].from, d[1].to], ['Stages & runs', 'run.maxTimeSec', 120, 90]);
  assert.deepEqual(d[3].paths, ['groups.size', 'groups.slotMin']);
  assert.deepEqual(R.diff(D), []);
});

test('describe writes the plain-words sentences', () => {
  const say = R.describe(R.resolve(QUICK).cfg);
  assert.equal(say.length, R.GROUPS.length);
  assert.match(say[0], /After 1 practice lap, the lights count down \(5 reds/);
  assert.match(say[0], /not finished after 90 s stops and counts as 90\.00; a breakdown counts as max time/);
  assert.match(say[0], /the Director may allow 1 restart per/);
  assert.match(say[0], /you restart once; jump again and it is \+5 s\./);
  assert.match(say[2], /group of 5\. Each group has 20 minutes/);
  assert.match(say[3], /tie goes to the faster time on stage 1/);
  assert.match(say[4], /Classic, 80s & 90s and Modern\. A driver may enter 2 cars per class\./);
  assert.match(say[10], /game systems are off/);
  const other = R.describe(
    R.resolve({ run: { startType: 'flying', practice: { mode: 'none' } }, game: { tyres: { mode: 'clock' }, fuel: { mode: 'show' } } }).cfg
  );
  assert.match(other[0], /The clock starts when the car crosses the line/);
  assert.doesNotMatch(other[0], /[Jj]ump/);
  assert.match(other[10], /Added to your time: tyres\. Only shown, never added: fuel load\./);
});

test('a number per class', () => {
  const { rulebook, warnings } = R.clean({ game: { fuel: { useLPerScaleKm: { modern: 6, default: 99 } } } });
  assert.equal(R.perClass(rulebook.game.fuel.useLPerScaleKm, 'modern'), 6);
  assert.equal(R.perClass(rulebook.game.fuel.useLPerScaleKm, 'classic'), 50);
  assert.equal(R.perClass(4.5, 'classic'), 4.5);
  assert.equal(warnings.length, 1);
});
