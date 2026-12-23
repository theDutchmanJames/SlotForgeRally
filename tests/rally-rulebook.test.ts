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
  assert.match(
    say[0],
    /not finished after 90 s stops and counts as max time, 90\.00 \(1:30\.00 in a total\); a breakdown counts as max time/
  );
  assert.match(say[0], /the Director may allow 1 restart per/);
  assert.match(say[0], /you restart once; jump again and it is \+5 s\./);
  assert.match(
    say[2],
    /group of 5\. .*Each group has 20 minutes on a stage, then moves on to the next one, with 5 minutes to change over\./
  );
  assert.match(say[3], /tie goes to the faster time on stage 1/);
  assert.match(say[4], /Classic, 80s & 90s and Modern\. .*A driver may enter 2 cars per class\./);
  assert.match(say[10], /game systems are off/);
  const other = R.describe(
    R.resolve({ run: { startType: 'flying', practice: { mode: 'none' } }, game: { tyres: { mode: 'clock' }, fuel: { mode: 'show' } } }).cfg
  );
  assert.match(other[0], /The clock starts when the car crosses the line/);
  assert.doesNotMatch(other[0], /[Jj]ump/);
  assert.match(other[10], /Added to your time: tyres\. Only shown, never added: fuel load\./);
});

test('the words name the penalties and bonuses of the club, and write a max time as the tables do', () => {
  const own = R.describe(R.resolve({ penalties: { own: [{ label: 'Cut a corner', sec: 7 }, { label: 'Clean run', sec: -2.5 }] } }).cfg)[5]; // prettier-ignore
  assert.match(own, /Penalties of the club: Cut a corner \+7 s\. Bonuses of the club: Clean run \u22122\.5 s\./);
  assert.doesNotMatch(R.describe(D)[5], /of the club/);
  const max = (timing: object) => R.describe(R.resolve({ timing }).cfg)[0].match(/counts as max time, (.*?);/)[1];
  assert.equal(max({}), '120.00 (2:00.00 in a total)');
  assert.equal(max({ clockFromMin: 1 }), '2:00.00');
  assert.equal(max({ longTimes: 'seconds' }), '120.00');
  assert.equal(max({ dp: 3 }), '120.000 (2:00.000 in a total)');
});

// Every setting is in the plain words, or on the list with the reason why not. A setting is in the words when another value makes other words, in a rally
// where that setting matters: `rallies` are the ones it is looked for in.
test('every setting of the rulebook is in the plain words, or is left out with a reason', () => {
  const all = Object.fromEntries(['service', 'fuel', 'tyres', 'damage', 'weather'].map(k => [`game.${k}.mode`, 'clock'])),
    full: Record<string, unknown> = { ...all, 'game.luck.random': true, 'game.damage.sources.random': true, 'game.tyres.spare.carry': true, 'game.weather.forecast': 'uncertain', 'powerStage.on': true, 'champ.teams.on': true, 'control.scrutineering': true, 'control.parcFerme': true, 'entries.juniorBy': 'age', 'entries.maxPerClass': 9 }, // prettier-ignore
    rallies: Record<string, unknown>[] = [
      full,
      { ...full, 'run.startType': 'flying', 'run.practice.mode': 'time', 'champ.nonClassified': 'fixed', 'penalties.wrongConfig': 'seconds', 'game.fuel.dry': 'penalty', 'game.tyres.wearBy': 'distance' }, // prettier-ignore
      { ...full, 'penalties.wrongConfig': 'maxTime' }
    ];
  const other: Record<string, unknown[]> = {
    'entries.classes': [[{ id: 'gt', name: 'GT', rules: [] }]],
    'penalties.own': [[{ label: 'Cut a corner', sec: 7 }]],
    'penalties.plugin': [{ api: 2, id: 'club.test', name: 'Extra', version: '1.0.0', digest: 'a'.repeat(64), plan: { stage: [{ id: 's', reason: 'Too loud', timeMs: 1000 }], points: [] } }], // prettier-ignore
    'champ.plugin': [{ api: 2, id: 'club.test', name: 'Extra', version: '1.0.0', digest: 'a'.repeat(64), plan: { stage: [], points: [{ id: 's', reason: 'Best dressed', points: 1 }] } }], // prettier-ignore
    'timing.clockFromMin': [1],
    awards: [[]],
    'champ.tagTables': [['veterans']],
    'control.checklist': [[{ id: 'own', label: 'Lights work', on: true, kind: 'tick' }]],
    'game.tyres.table': [{ slick: { label: 'Slick', gravel: 9, tarmac: 0, snow: 9, wet: 9 } }],
    'show.layout': [{ id: 'a', name: 'A' }],
    'show.audioSet': [{ id: 'a', name: 'A' }]
  };
  const values = (f: any): unknown[] =>
    other[f.path] || (f.type === 'enum' ? f.options.map((o: any) => o[0]) : f.type === 'enums' ? [[f.options[1][0], 'shared']] : f.type === 'bool' ? [true, false] : f.type === 'numbers' || f.type === 'pair' ? [f.def.map((n: number) => n + 1)] : f.type === 'custom' ? [f.def * 2] : [f.def < f.max ? f.def + 1 : f.def - 1]); // prettier-ignore
  // (the words without the screens and the voice: those are not for racers)
  const words = (cfg: any) => R.describe(cfg).slice(0, -1).join('\n');
  const quiet: string[] = [];
  // (any: a setting of the engine)
  for (const f of R.SCHEMA as any[]) {
    const list = values(f);
    // a number, a list or a text is seen when it changes; of a choice, no two options have the same words in every rally
    const said = rallies.map(rally =>
      [...list, ...(list.length > 1 ? [] : [undefined])].map(v => {
        const x = R.resolve(v === undefined ? rally : { ...rally, [f.path]: v });
        assert.deepEqual(x.warnings, [], f.path);
        return words(x.cfg);
      })
    );
    const seen = said[0].every((_a, i) => said[0].every((_b, k) => i === k || said.some(x => x[i] !== x[k])));
    if (!seen) quiet.push(f.path);
  }
  assert.deepEqual(quiet.sort(), Object.keys(R.UNSAID).sort());
  for (const [path, why] of Object.entries(R.UNSAID)) assert.ok(R.field(path) && String(why).length > 15, path);
});

test('a number per class', () => {
  const { rulebook, warnings } = R.clean({ game: { fuel: { useLPerScaleKm: { modern: 6, default: 99 } } } });
  assert.equal(R.perClass(rulebook.game.fuel.useLPerScaleKm, 'modern'), 6);
  assert.equal(R.perClass(rulebook.game.fuel.useLPerScaleKm, 'classic'), 50);
  assert.equal(R.perClass(4.5, 'classic'), 4.5);
  assert.equal(warnings.length, 1);
});
