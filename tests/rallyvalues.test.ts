// SlotForge Rally: the values of a rally for texts, canvas widgets, colour rules, rows, Order by and charts (renderer/rallyvalues.ts), at 20:43 of DATA.md.
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const V = require('../renderer/rallyvalues.js'),
  Sample = require('../renderer/rallysample.js'),
  Charts = require('../renderer/chartwidgets.js');
type Any = any; // the values and the frame as the test reads them
const at = (m = 'now') => Sample.frame(m as Any);
const read = (stage: number | null, m = 'now', id?: string) => {
  const { frame, nowUs } = at(m);
  return V.read(frame, stage === null ? null : frame.stages[stage - 1], nowUs, id);
};
const pick = (o: Any, ...k: string[]) => k.map(x => o[x]);

test('every value is listed once, has a sample of its kind and is always there (null when there is none)', () => {
  assert.equal(new Set(V.CATALOG.map((x: Any) => x.key)).size, V.CATALOG.length);
  for (const m of Object.keys(Sample.MOMENTS))
    for (const stage of [null, 1, 2, 3, 4, 5]) {
      const v = read(stage, m);
      for (const x of V.CATALOG) {
        assert.ok(x.key in v && v[x.key] !== undefined, x.key);
        const t = typeof v[x.key];
        if (v[x.key] !== null) assert.equal(t, typeof x.sample, `${x.key} at ${m}, stage ${stage}: ${v[x.key]}`);
        assert.ok(!Number.isNaN(v[x.key]), x.key);
      }
      assert.deepEqual(Object.keys(v).sort(), V.CATALOG.map((x: Any) => x.key).sort()); // prettier-ignore
    }
  assert.ok(V.CATALOG.every((x: Any) => V.GROUPS[x.group]));
});

test('a running stage: car 12 on Snow Pass', () => {
  const v = read(4);
  assert.deepEqual(pick(v, 'stage', 'stagename', 'state', 'group', 'carno', 'name', 'car', 'class'), [4, 'Snow Pass', 'Running', 'A', 12, 'Sanne de Vries', 'Peugeot 205 T16', '80s & 90s']); // prettier-ignore
  assert.deepEqual(pick(v, 'time', 'timeleft', 'lap', 'laps', 'lapstogo', 'laptime', 'lastlap', 'bestlap', 'split1', 'split2', 'split3'), [34.17, 85.83, 3, 4, 2, 10.21, 11.86, 11.86, 12.1, 23.96, null]); // prettier-ignore
  assert.deepEqual(pick(v, 'position', 'classposition', 'delta', 'overall', 'total', 'gap', 'stagebest', 'stagebestby', 'record', 'turn'), [2, 2, 0.13, '4', 122.64, '+2.85', 47.66, 'Lotte Visser', 47.05, '4 of 7']); // prettier-ignore
  assert.deepEqual(pick(v, 'running', 'maxed', 'nextno', 'nextname', 'nextname2'), [true, false, 3, 'Pieter Jansen', 'Jeroen Bakker']);
  assert.equal(v.distancetogo, 17.8, 'two laps of 8.9 m');
});

test('a finished run, a max time, a free stage, and no stage at all', () => {
  const f = read(2, 'finish');
  assert.deepEqual(pick(f, 'time', 'split1', 'split2', 'position', 'classposition', 'delta', 'isclassbest', 'isstagebest', 'timeleft'), [26.31, 8.42, 17.95, 2, 1, 0.48, true, false, 93.69]); // prettier-ignore
  assert.ok(f.speed > 40 && f.speed < 45, 'scale km/h: ' + f.speed);
  assert.equal(f.lap, null, 'a hillclimb has no laps');
  assert.deepEqual(pick(read(3, 'maxTime'), 'maxed', 'time', 'state'), [true, 120, 'Max time']);
  assert.deepEqual(pick(read(2), 'state', 'name', 'time', 'nextname'), ['Free this slot', null, null, 'Ruben Meijer']);
  const e = read(null);
  assert.deepEqual(pick(e, 'stage', 'name', 'event', 'date', 'timeofday', 'runs', 'runsof', 'runsleft', 'onstage', 'results', 'leader', 'slot', 'slotleft', 'nextslot'), [null, null, 'Winter Stages – Club Night 3', '22 Dec 2026', '20:42', 74, 110, 36, 2, 'provisional', 'Pieter Jansen', 4, 724, '21:00']); // prettier-ignore
  assert.equal(e.nextgroups, 'A → 5 · B → 4 · C → 3 · D → 2');
  assert.match(e.classleaders, /Modern Pieter Jansen/);
});

test('a car of its own (a row): its places, its stage times, and the stage it is on', () => {
  const v = read(null, 'now', 'e9');
  assert.deepEqual(pick(v, 'carno', 'overall', 'total', 'gap', 'gapclass', 'stagesdone', 'stage1', 'stage3', 'stage4', 'state'), [9, '14', 191.52, '+1:11.73', '+1:09.81', 4, '44.12', '120.00 MT', null, null]); // prettier-ignore
  assert.deepEqual(pick(read(null, 'now', 'e16'), 'overall', 'gap'), ['C1', '3/5']);
  assert.deepEqual(pick(read(null, 'now', 'e12'), 'state', 'time'), ['Running', 34.17]);
  assert.deepEqual(pick(read(null, 'final', 'e3'), 'overall', 'gap', 'points', 'stagewins'), ['1', 'Leader', 70, 2]);
});

test('how a value is written: the decimals of the rulebook, a real minus, a dash for none', () => {
  const { frame } = at(),
    t = (k: string, x: unknown, dp?: number) => V.text(frame, k, x, dp);
  assert.deepEqual([t('time', 34.17), t('time', 120), t('total', 119.79), t('delta', -0.06), t('gapfront', 0.71), t('slotleft', 724), t('running', true), t('lap', 3), t('name', null)], ['34.17', '120.00', '1:59.79', '\u22120.06', '+0.71', '12:04', 'Yes', '3', '']); // prettier-ignore
  assert.deepEqual([t('time', 34.17, 1), t('time', 34.17, 3)], ['34.2', '34.170']);
  const all = V.texts(frame, read(null));
  assert.deepEqual([all.runs, all.name], ['74', '–']);
});

test('Order by: the standings, a stage, the class, the number, and back to front; no value at the bottom', () => {
  const { frame } = at(),
    rows = frame.standings.overall,
    nos = (key: string, worst = false) => V.order(frame, rows, key, worst).map((r: Any) => frame.cars[r.entryId].no);
  assert.equal(V.order(frame, rows, 'position'), rows);
  assert.deepEqual(nos('stage4').slice(0, 3), [7, 1, 19]);
  assert.equal(nos('stage4').slice(11).length, 11);
  assert.deepEqual(nos('stage4', true).slice(0, 2), [20, 18], 'the slowest first, the cars without a time still last');
  assert.deepEqual(
    nos('carno'),
    Array.from({ length: 22 }, (_, i) => i + 1)
  );
  assert.deepEqual(nos('class').slice(0, 3), [1, 4, 6]);
  assert.deepEqual(nos('group').slice(0, 7), [7, 1, 4, 12, 3, 2, 13], 'group A in its run order');
  assert.deepEqual(nos('nonsense'), nos('position'));
});

test('what a row is coloured for', () => {
  const { frame } = at(),
    of = (no: number) =>
      V.rowStates(
        frame,
        frame.standings.overall.find((r: Any) => frame.cars[r.entryId].no === no)
      );
  assert.deepEqual([of(3), of(12), of(9), of(8)], [['leader', 'class'], ['pit'], ['max'], []]);
  assert.deepEqual(of(7), ['class'], 'first of its class');
  // a car can be in more states than one: they come strongest first
  const row = frame.standings.overall.find((r: Any) => frame.cars[r.entryId].no === 3),
    id = row.entryId,
    cells = (more: Any[]) => ({ ...frame, cells: { ...frame.cells, [id]: frame.cells[id].map((c: Any, i: number) => ({ ...c, us: 1, status: 'ok', ...more[i] })) } }); // prettier-ignore
  assert.deepEqual(V.rowStates(cells([]), row), ['leader', 'class', 'done']);
  assert.deepEqual(V.rowStates(cells([{ status: 'DNF' }, { status: 'MT' }, { penaltyUs: 5e6 }]), row), ['dnf', 'max', 'pen', 'leader', 'class', 'done']); // prettier-ignore
  const done = at('finish').frame,
    s = done.stages[1],
    r2 = done.standings.overall.find((r: Any) => r.entryId === s.run.entryId);
  assert.deepEqual(V.rowStates(done, r2).slice(0, 2), ['prov', 'pit'], 'finished, not accepted yet');
});

test('charts draw from the stages of the event', () => {
  const { frame } = at('final'),
    S = V.chart(frame, 'stage');
  assert.deepEqual((S.eng.cars[0] as Any).laps, [41860, 25830, 52100, 48020, 20310]);
  assert.deepEqual((V.chart(frame, 'gap').eng.cars[1] as Any).laps.map((x: number) => Math.round(x)), [450, 480, 1, 1, 70]); // prettier-ignore
  assert.equal(Math.round((V.chart(frame, 'total').eng.cars[1] as Any).laps[4]), 160, 'after the last stage: 0.16 behind');
  for (const style of ['trend', 'bars', 'box', 'position', 'heat']) {
    const m = Charts.model({ style, metric: style === 'bars' ? 'best' : 'lap', history: 'all' }, S);
    assert.equal(m.series.length, 8, style);
  }
});
export type {};
