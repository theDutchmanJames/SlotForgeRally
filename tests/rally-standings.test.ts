// SlotForge Rally: standings, stage results, matrix, awards and the final check (renderer/rally/standings.ts, ENGINE-SPEC §7), against DATA.md.
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const S = require('../renderer/rally/standings.js'),
  E = require('../renderer/rally/event.js'),
  U = require('../renderer/rally/units.js'),
  F = require('./fixtures/rally/winter-event.ts');

interface Result {
  runId: string;
  entryId: string;
  stage: number;
  status: string | null;
  measuredUs: number | null;
  penalties: { id?: string; label: string; us: number; source?: string; removed?: boolean }[];
  effects: { system: string; us: number; counted: boolean }[];
  marks: Record<string, boolean>;
  accepted: boolean;
  notes: { kind: string }[];
  wall: number;
}
interface Row {
  entryId: string;
  no: number;
  pos: number | null;
  label: string;
  status: string;
  classId: string;
  classPos: number | null;
  classGapUs: number | null;
  totalUs: number;
  soFarUs: number;
  gapUs: number | null;
  gapFrontUs: number | null;
  done: number;
  missing: number[];
  progress: string | null;
  tie: { with: string[]; decidedBy: string } | null;
  overallPos: number | null;
  unaccepted: number;
}
const cfg = F.cfg();
const total = (us: number) => U.fmtTotal(us, cfg.timing);
const rowsOf = (runs: Result[], c = cfg, when = 'final', opts = {}): Row[] => S.standings(F.event(when), runs, c, opts).rows;
const row = (rows: Row[], no: number) => rows.find(r => r.no === no)!;
const run = (runs: Result[], no: number, stage: number) => runs.find(r => r.runId === `e${no}@${stage}`)!;
// a small event of its own: `times` per car per stage, one group, every stage run
const small = (times: number[][], more: Record<string, unknown> = {}) => {
  const n = times[0].length;
  return {
    event: E.create({
      stages: Array.from({ length: n }, (_, i) => ({
        stage: i + 1,
        id: 's' + (i + 1),
        name: 'S',
        type: 'lapLoop',
        lengthM: 10,
        surface: 'gravel'
      })),
      classes: F.CLASSES,
      entries: times.map((_, i) => ({
        entryId: 'x' + (i + 1),
        no: i + 1,
        driverId: 'd' + (i + 1),
        carId: 'c' + (i + 1),
        classId: 'classic',
        checkIn: 'in'
      })),
      state: 'provisional',
      ...more
    }),
    runs: times.flatMap((ts, i) =>
      ts.map((t, s) => ({
        runId: `x${i + 1}@${s + 1}`,
        entryId: 'x' + (i + 1),
        stage: s + 1,
        status: 'ok',
        measuredUs: Math.round(t * 1e6),
        accepted: true
      }))
    )
  };
};
const none = { groups: { mode: 'none' } };

test('totals as shown vs stored', () => {
  // 52.184 + 1.219462 (a puncture on the clock): shown 52.18 + 1.22 = 53.40, stored 53.403462
  const r = { measuredUs: 52184000, penalties: [], effects: [{ system: 'tyres', us: 1219462, counted: true }] };
  assert.deepEqual(S.stageTime(r, cfg.timing), { stageUs: 53403462, shownUs: 53400000 });
  const stored = F.cfg({ timing: { totals: 'stored' } });
  assert.deepEqual(S.stageTime(r, stored.timing), { stageUs: 53403462, shownUs: 53400000 });
  // three times of 10.004: as shown 30.00, stored 30.012 → 30.01; so 30.01 against 30.00 + 0.01 is a tie only as shown
  const { event, runs } = small([
    [10.004, 10.004, 10.004],
    [10, 10, 10.003]
  ]);
  const shown = S.standings(event, runs, F.cfg(none)).rows,
    exact = S.standings(event, runs, F.cfg({ ...none, timing: { totals: 'stored' } })).rows;
  assert.deepEqual([shown[0].totalUs, shown[1].totalUs, shown[0].tie !== null], [30000000, 30000000, true]);
  assert.deepEqual([exact[0].entryId, exact[0].totalUs, exact[1].totalUs, exact[1].gapUs], ['x2', 30003000, 30012000, 9000]);
  // a removed penalty and an effect that is only shown do not count
  const kept = { measuredUs: 1000000, penalties: [{ us: 5000000, removed: true }, { us: -10000 }], effects: [{ us: 7, counted: false }] };
  assert.equal(S.stageTime(kept, cfg.timing).shownUs, 990000);
});

test('ranking while groups differ', () => {
  const st = S.standings(F.event('now'), F.results('now'), cfg);
  assert.deepEqual([st.after, st.of, st.stamp], [3, 5, 'provisional']);
  assert.deepEqual(
    st.blocks.map((b: { groups: string[]; stages: number[]; cars: number }) => [b.groups, b.stages, b.cars]),
    [
      [['A', 'B'], [1, 2, 3], 14],
      [['C'], [2, 4, 5], 4],
      [['D'], [1, 4, 5], 4]
    ]
  );
  assert.deepEqual(
    st.rows.map((r: Row) => [r.label, r.no, r.done, total(r.soFarUs), total(r.totalUs), S.gapText(r, cfg)]),
    F.NOW
  );
});

test('slot-4 times show in so far but do not move Pos', () => {
  const rows = rowsOf(F.results('now'), cfg, 'now');
  const kees = row(rows, 11);
  assert.deepEqual([kees.label, total(kees.totalUs), total(kees.soFarUs)], ['C2', '1:35.96', '2:19.76']);
  // whatever car 7 did on stage 4, she stays P2
  const runs: Result[] = F.results('now');
  run(runs, 7, 4).measuredUs = F.us(20);
  assert.equal(row(rowsOf(runs, cfg, 'now'), 7).pos, 2);
});

test('a car missing a compared stage goes to the end of its block', () => {
  // car 3 still has to run Stage 2 again; group A went on to its next stage
  const runs = F.results('now').filter((r: Result) => r.runId !== 'e3@2');
  const rows = rowsOf(runs, cfg, 'now');
  assert.equal(rows[0].no, 7);
  const last = rows[13];
  assert.deepEqual([last.no, last.pos, last.status, last.missing, last.label], [3, null, 'open', [2], '']);
  assert.equal(rows[14].label, 'C1');
});

// ---- the places after every slot ----
const placesNow = (runs: Result[], c = cfg, when = 'now') => S.history(F.event(when), runs, c);
// the rank of the list: the blocks below each other
const inList = (st: { blocks: { id: string }[]; rows: (Row & { block: string })[] }) => {
  const out: Record<string, number> = {};
  let above = 0;
  for (const b of st.blocks) {
    const list = st.rows.filter(r => r.block === b.id && r.pos !== null);
    for (const r of list) out[r.entryId] = above + r.pos!;
    above += list.length;
  }
  return out;
};

test('the places after every slot, while the groups differ: ranked as the standings page did then', () => {
  const p = placesNow(F.results('now'));
  assert.deepEqual([p.by, p.slot.map((x: { n: number; open: boolean }) => [x.n, x.open])], ['slot', [[1, true], [2, true], [3, true]]]); // prettier-ignore
  // after slot 1 every group had another stage behind it: four blocks, group A with the most cars first
  assert.deepEqual(p.slot[0].blocks, [['', 0], ['B', 7], ['C', 14], ['D', 18]]); // prettier-ignore
  const stageOne = S.stageResults(F.event('now'), F.results('now'), cfg, 1, { filter: { groupId: 'A' } });
  assert.deepEqual(stageOne.map((r: Row) => p.slot[0].at[r.entryId]), [1, 2, 3, 4, 5, 6, 7]); // prettier-ignore
  // the standings that stopped after a slot, and the ones that run now
  for (const k of [1, 2, 3]) assert.deepEqual(p.slot[k - 1].at, inList(S.standings(F.event('now'), F.results('now'), cfg, { at: k })), 'slot ' + k); // prettier-ignore
  assert.deepEqual(p.slot[2].at, inList(S.standings(F.event('now'), F.results('now'), cfg)));
});

test('the places at the end: one block, no longer provisional, the final standings', () => {
  const p = placesNow(F.results('final'), cfg, 'final'),
    st = S.standings(F.event('final'), F.results('final'), cfg);
  assert.deepEqual(p.slot.map((x: { open: boolean }) => x.open), [true, true, true, true, false]); // prettier-ignore
  for (const last of [p.slot[4], p.stage[4]]) assert.deepEqual(last.at, inList(st));
});

test('before a slot is complete there is no place, and a stage counts once every car has run it', () => {
  const p = placesNow([]);
  assert.deepEqual([p.slot, p.stage], [[], []]);
  assert.equal(placesNow(F.results('now')).stage.length, 0, 'group D has not run stage 2');
  const final = placesNow(F.results('final'), cfg, 'final').stage;
  // after stage 1 the order of the stage itself
  assert.deepEqual(
    S.stageResults(F.event('final'), F.results('final'), cfg, 1).map((r: Row) => final[0].at[r.entryId]),
    S.stageResults(F.event('final'), F.results('final'), cfg, 1).map((r: Row) => r.pos)
  );
});

test('a correction or a penalty redraws the past slots', () => {
  const runs: Result[] = F.results('now'),
    was = placesNow(runs);
  assert.deepEqual([was.slot[0].at.e3, was.slot[1].at.e3, was.slot[2].at.e3], [1, 1, 1]);
  const now = runs.map(r => (r.runId === 'e3@1' ? { ...r, penalties: [...r.penalties, { label: 'Late', us: 60000000 }] } : r)),
    p = placesNow(now);
  assert.deepEqual([p.slot[0].at.e3, p.slot[1].at.e3], [7, 7], 'last of its group from slot 1 on');
  assert.deepEqual(p.slot[2].at, inList(S.standings(F.event('now'), now, cfg)));
  assert.deepEqual(was.slot[0].blocks, p.slot[0].blocks);
});

test('the rule of the rulebook counts for the past too: ranked on the stages done, with the running slot last', () => {
  const c = F.cfg({ results: { whileRunning: 'stagesDone' } }),
    p = placesNow(F.results('now'), c);
  assert.deepEqual(p.slot.map((x: { n: number; now?: boolean }) => [x.n, !!x.now]), [[1, false], [2, false], [3, false], [4, true]]); // prettier-ignore
  assert.ok(
    p.slot.every((x: { blocks: unknown[]; open: boolean }) => x.blocks.length === 1 && x.open),
    'one list, still provisional'
  );
  assert.deepEqual(p.slot[3].at, inList(S.standings(F.event('now'), F.results('now'), c)));
});

test('with one group or a free order the places go stage by stage', () => {
  const { event, runs } = small([[10, 12, 10], [11, 10, 13], [12, 11, 11]]); // prettier-ignore
  const p = S.history(event, runs, F.cfg(none));
  assert.deepEqual([p.by, p.stage], ['all', undefined]);
  assert.deepEqual(p.slot.map((x: { n: number; open: boolean; at: object }) => [x.n, x.open, x.at]), [
    [1, false, { x1: 1, x2: 2, x3: 3 }],
    [2, false, { x1: p.slot[1].at.x1, x2: 1, x3: 3 }],
    [3, false, { x1: 1, x2: p.slot[2].at.x2, x3: p.slot[2].at.x3 }]
  ]); // prettier-ignore
  const half = S.history(event, runs.filter((r: { runId: string }) => r.runId !== 'x3@2'), F.cfg(none)); // prettier-ignore
  assert.deepEqual(half.slot.map((x: { n: number }) => x.n), [1, 3], 'stage 2 waits for its last car'); // prettier-ignore
});

test('stagesDone ranks everyone together: more stages first, then the total', () => {
  const st = S.standings(F.event('now'), F.results('now'), F.cfg({ results: { whileRunning: 'stagesDone' } }));
  assert.equal(st.blocks.length, 1);
  assert.deepEqual(
    st.rows.slice(0, 3).map((r: Row) => [r.pos, r.no, r.done]),
    [
      [1, 11, 4], // 2:19.76
      [2, 10, 4], // 2:24.78
      [3, 6, 4] // 2:26.52
    ]
  );
  const first3 = st.rows.find((r: Row) => r.done === 3);
  assert.deepEqual([first3.no, first3.pos, S.gapText(first3, cfg)], [16, 9, '3/5']);
});

test('standings after an earlier stage', () => {
  const st = S.standings(F.event('final'), F.results('final'), cfg, { at: 3 });
  assert.deepEqual([st.after, st.blocks.length], [3, 3]);
  assert.deepEqual(
    st.rows.map((r: Row) => [r.label, r.no, total(r.totalUs)]),
    F.NOW.map((x: string[]) => [x[0], x[1], x[4]])
  );
});

test('final overall table', () => {
  const st = S.standings(F.event('final'), F.results('final'), cfg);
  assert.equal(st.blocks.length, 1);
  assert.deepEqual(
    st.rows.map((r: Row) => [r.pos, r.no, total(r.totalUs), S.gapText(r, cfg), r.classPos]),
    F.FINAL.map((x: [number, number, number[], string, string, number]) => [x[0], x[1], x[3], x[4], x[5]])
  );
  assert.equal(st.rows.length, 22);
  assert.equal(st.rows[2].gapFrontUs, F.us(1.88));
  assert.equal(S.gapText(st.rows[2], cfg, 'carInFront'), '+1.88');
});

test('tie decided by stage 1', () => {
  const rows = rowsOf(F.results('final'));
  const noor = row(rows, 16),
    kees = row(rows, 11);
  assert.deepEqual([noor.totalUs, noor.pos, kees.totalUs, kees.pos], [F.us('3:12.78'), 8, F.us('3:12.78'), 9]);
  assert.deepEqual(noor.tie, { with: ['e11'], decidedBy: 'stage1' });
  assert.deepEqual(kees.tie, { with: ['e16'], decidedBy: 'stage1' });
  assert.equal(rows.filter(r => r.tie).length, 2);
});

test('tie on everything is shared and skips the next place', () => {
  // cars 16 and 11 the same on every stage: both P8, and the next one is P10
  const runs: Result[] = F.results('final');
  for (let s = 1; s <= 5; s++) run(runs, 11, s).measuredUs = run(runs, 16, s).measuredUs;
  const rows = rowsOf(runs);
  assert.deepEqual(
    rows.slice(7, 10).map(r => [r.pos, r.no]),
    [
      [8, 11],
      [8, 16],
      [10, 8]
    ]
  );
  assert.equal(rows[7].tie!.decidedBy, 'shared');
});

test('each tie-break item: lastStage, bestStagePos, powerStage', () => {
  // three cars at 40.00; car 4 makes the stage positions
  const { event, runs } = small([
    [10, 9, 11, 10],
    [11, 10, 10, 9],
    [9, 11, 9, 11],
    [8, 20, 20, 20]
  ]);
  const order = (tieBreaks: string[], ev = event) =>
    S.standings(ev, runs, F.cfg({ ...none, results: { tieBreaks } }))
      .rows.slice(0, 3)
      .map((r: Row) => [r.pos, r.entryId, r.tie!.decidedBy]);
  assert.deepEqual(order(['stage1', 'shared']), [
    [1, 'x3', 'stage1'],
    [2, 'x1', 'stage1'],
    [3, 'x2', 'stage1']
  ]);
  assert.deepEqual(
    order(['lastStage', 'shared']).map((x: unknown[]) => x[1]),
    ['x2', 'x1', 'x3']
  );
  assert.deepEqual(
    order(['powerStage', 'shared'], { ...event, powerStage: 2 }).map((x: unknown[]) => x[1]),
    ['x1', 'x2', 'x3']
  );
  assert.deepEqual(
    order(['powerStage', 'shared']).map((x: unknown[]) => x[1]),
    ['x2', 'x1', 'x3'],
    'the last stage is the power stage unless set'
  );
  // every one has one best position 1 (x1 on stage 2, x2 on 4, x3 on 3): the same, so the next rule decides
  assert.deepEqual(order(['bestStagePos', 'stage1', 'shared']), [
    [1, 'x3', 'stage1'],
    [2, 'x1', 'stage1'],
    [3, 'x2', 'stage1']
  ]);
  // more often on the best position wins
  const twice = small([
    [10, 10, 14],
    [11, 11, 12],
    [20, 20, 11]
  ]);
  const t = S.standings(twice.event, twice.runs, F.cfg({ ...none, results: { tieBreaks: ['bestStagePos', 'shared'] } })).rows;
  assert.deepEqual([t[0].entryId, t[0].tie.decidedBy, t[1].pos], ['x1', 'bestStagePos', 2]);
  // no rule left: the place is shared
  assert.deepEqual(order([]).map((x: unknown[]) => [x[0], x[2]]), [[1, 'shared'], [1, 'shared'], [1, 'shared']]); // prettier-ignore
});

test('class standings and class gaps', () => {
  const st = (classId: string) => rowsOf(F.results('final'), cfg, 'final', { filter: { classId } });
  const top = (classId: string) =>
    st(classId)
      .slice(0, 3)
      .map(r => [r.pos, r.no, S.gapText(r, cfg)]);
  assert.deepEqual(top('80s90s'), [[1, 7, '–'], [2, 12, '+3.01'], [3, 19, '+3.54']]); // prettier-ignore
  assert.deepEqual(top('modern'), [[1, 3, '–'], [2, 5, '+4.36'], [3, 13, '+4.44']]); // prettier-ignore
  assert.deepEqual(top('classic'), [[1, 1, '–'], [2, 4, '+4.74'], [3, 6, '+5.71']]); // prettier-ignore
  assert.deepEqual(
    st('classic').map(r => r.overallPos),
    [3, 15, 16, 17, 18, 19, 20, 21]
  );
  assert.equal(row(rowsOf(F.results('final')), 12).classGapUs, F.us(3.01));
  // juniors, ready-to-run cars and a group are filters too
  assert.deepEqual(
    rowsOf(F.results('final'), cfg, 'final', { filter: { tag: 'junior' } }).map(r => r.no),
    [14, 18]
  );
  assert.deepEqual(
    rowsOf(F.results('final'), cfg, 'final', { filter: { rtr: true } }).map(r => r.no),
    [16, 14, 18, 20]
  );
  assert.deepEqual(
    rowsOf(F.results('final'), cfg, 'final', { filter: { groupId: 'D' } }).map(r => r.no),
    [19, 15, 17, 20]
  );
  // class leaders at 20:43
  assert.deepEqual(
    rowsOf(F.results('now'), cfg, 'now')
      .filter(r => r.classPos === 1 && !r.progress)
      .map(r => r.no),
    [3, 7, 1]
  );
});

test('MT counts as 120.00; DNF not classified by default; DNS as max time by default', () => {
  const with_ = (status: string, more: Record<string, unknown> = {}) => {
    const runs: Result[] = F.results('final');
    Object.assign(run(runs, 9, 3), { status, measuredUs: null, stageUs: null, shownUs: null });
    return row(rowsOf(runs, F.cfg({ results: more })), 9);
  };
  assert.equal(total(row(rowsOf(F.results('final')), 9).totalUs), '4:22.50');
  assert.deepEqual([with_('MT').status, total(with_('MT').totalUs)], ['ok', '4:22.50']);
  assert.deepEqual([with_('DNF').status, with_('DNF').pos, with_('DNF').label], ['NC', null, 'NC']);
  assert.equal(total(with_('DNF', { dnfCounts: 'maxTime' }).totalUs), '4:22.50');
  assert.deepEqual([with_('DNS').pos, total(with_('DNS').totalUs)], [21, '4:22.50']);
  assert.equal(with_('DNS', { dnsCounts: 'notClassified' }).pos, null);
  assert.deepEqual([with_('EXC').status, with_('NC').status], ['EXC', 'NC']);
  // a no-show is DNS on every stage; a withdrawn car keeps its times but has no place
  const ev = F.event('final');
  ev.entries[19].checkIn = 'dns';
  const runs = F.results('final').filter((r: Result) => r.entryId !== 'e20');
  assert.equal(total(row(S.standings(ev, runs, cfg).rows, 20).totalUs), '10:00.00');
  assert.equal(row(S.standings(ev, runs, F.cfg({ results: { dnsCounts: 'notClassified' } })).rows, 20).label, 'DNS');
  ev.entries[0].checkIn = 'wd';
  const wd = S.standings(ev, runs, cfg).rows;
  assert.deepEqual([wd[20].no, wd[20].label, total(wd[20].soFarUs)], [1, 'WD', '3:10.16']);
  assert.deepEqual([wd[21].no, wd[21].label, wd[21].pos], [20, 'DNS', null], 'who did not come stands below everybody who did');
  assert.equal(row(wd, 12).pos, 3);
  // the max time of a stage is its own
  ev.stages[2].overrides = { 'run.maxTimeSec': 90 };
  const own: Result[] = F.results('final');
  Object.assign(run(own, 9, 3), { status: 'DNS', measuredUs: null });
  assert.equal(total(row(S.standings(ev, own, cfg).rows, 9).totalUs), '3:52.50');
});

test('a driver who did not come: in no list before the first run, last and marked after it, never level with a max time', () => {
  const ev = F.event('final');
  ev.entries.find((e: { no: number }) => e.no === 4)!.checkIn = 'dns';
  const runs: Result[] = F.results('final').filter((r: Result) => r.entryId !== 'e4'),
    first = runs.filter(r => r.stage === 1);
  for (const r of runs) if (r.entryId === 'e9' && r.stage === 1) Object.assign(r, { status: 'MT', measuredUs: 120000000, stageUs: 120000000, shownUs: 120000000 }); // prettier-ignore
  for (const whileRunning of ['sameStages', 'stagesDone']) {
    const c = F.cfg({ results: { whileRunning } }),
      table = (rs: Result[]) => S.standings(ev, rs, c).rows;
    assert.equal(table([]).length, 21, 'before the first run');
    assert.ok(!table([]).some((r: Row) => r.no === 4));
    for (const rs of [first.slice(0, 1), first, runs]) {
      const rows = table(rs),
        last = rows[rows.length - 1];
      assert.equal(rows.length, 22);
      assert.deepEqual([last.no, last.label, last.pos, last.classPos, last.tie, last.gapUs], [4, 'DNS', null, null, null, null]);
      assert.ok(!rows.some((r: Row) => r.tie?.with.includes('e4')));
    }
  }
  // somebody who came after all, and drove, is a car like any other
  const came = [...runs, ...F.results('final').filter((r: Result) => r.entryId === 'e4' && r.stage === 1)];
  assert.notEqual(row(S.standings(ev, came, F.cfg()).rows, 4).pos, null);
});

test('an excluded car has no place in the standings or on a stage', () => {
  const runs: Result[] = F.results('final');
  run(runs, 3, 4).status = 'EXC';
  const rows = rowsOf(runs);
  assert.equal(rows[0].no, 7);
  assert.deepEqual([rows[21].no, rows[21].label], [3, 'EXC']);
  const s1 = S.stageResults(F.event(), runs, cfg, 1);
  assert.deepEqual([s1[0].no, s1[0].pos, s1[21].no, s1[21].pos], [7, 1, 3, null]);
});

test('stage results share equal times and mark split bests', () => {
  const now = S.stageResults(F.event('now'), F.results('now'), cfg, 2);
  assert.equal(now.length, 18);
  assert.deepEqual(
    now.slice(0, 4).map((r: Row & { us: number }) => [r.pos, r.no, U.fmtStage(r.us, cfg.timing)]),
    [
      [1, 3, '25.83'],
      [2, 1, '26.02'],
      [3, 7, '26.31'],
      [4, 11, '26.58']
    ]
  );
  const lotte = now[2];
  assert.deepEqual([lotte.classPos, lotte.gapUs], [1, F.us(0.48)]);
  assert.deepEqual(
    now[0].splits.map((s: { us: number; best: boolean }) => [s.us, s.best]),
    [
      [F.us(8.27), true],
      [F.us(17.64), true]
    ]
  );
  assert.deepEqual(
    lotte.splits.map((s: { best: boolean }) => s.best),
    [false, false]
  );
  // cars 2 and 16 both 53.18 on Stage 3: P9 and P9, the next one P11
  const s3 = S.stageResults(F.event(), F.results(), cfg, 3);
  const at = (no: number) => s3.find((r: Row) => r.no === no);
  assert.deepEqual([at(2).pos, at(16).pos], [at(2).pos, at(2).pos]);
  assert.equal(s3.filter((r: Row) => r.pos === at(2).pos + 1).length, 0);
  // max time comes after every timed run, also after one with a big penalty
  const runs: Result[] = F.results();
  run(runs, 4, 3).penalties = [{ label: 'Late', us: F.us(80) }];
  const late = S.stageResults(F.event(), runs, cfg, 3);
  assert.deepEqual(late.slice(-2).map((r: Row) => [r.no, r.status]), [[4, 'ok'], [9, 'MT']]); // prettier-ignore
});

interface Cell {
  shown: string;
  stageWin: boolean;
  classStageWin: boolean;
  tieDecided: boolean;
  marks: Record<string, boolean>;
  live?: string;
}
test('matrix marks stage wins, class stage wins, MT, M, R', () => {
  const m = S.matrix(F.event(), F.results(), cfg);
  const cell = (no: number, stage: number): Cell => m.rows.find((r: Row) => r.no === no).cells[stage - 1];
  const where = (f: (c: Cell) => boolean) =>
    m.rows.flatMap((r: Row & { cells: Cell[] }) => r.cells.flatMap((c, i) => (f(c) ? [`${r.no}@${i + 1}`] : []))).sort();
  assert.deepEqual(
    where(c => c.stageWin),
    ['1@5', '3@1', '3@2', '7@3', '7@4']
  );
  assert.deepEqual(
    where(c => c.marks.MT),
    ['20@4', '9@3']
  );
  assert.deepEqual(
    where(c => c.marks.M),
    ['14@2', '21@5']
  );
  assert.deepEqual(
    where(c => c.marks.R),
    ['16@5']
  );
  assert.deepEqual(
    where(c => c.tieDecided),
    ['11@1', '16@1']
  );
  assert.equal(where(c => c.classStageWin).length, 15);
  assert.deepEqual([cell(9, 3).shown, cell(3, 1).shown], ['120.00', '41.86']);
  assert.deepEqual(
    m.columns.map((c: { best: number; bestEntry: string; runs: number }) => [c.bestEntry, c.runs]),
    [
      ['e3', 22],
      ['e3', 22],
      ['e7', 22],
      ['e7', 22],
      ['e1', 22]
    ]
  );
  // at 20:43: runs per stage, and the cars that are on a stage now
  const now = S.matrix(F.event('now'), F.results('now'), cfg, { desks: F.desks() });
  assert.deepEqual(
    now.columns.map((c: { runs: number }) => c.runs),
    [19, 18, 15, 11, 11]
  );
  const live = now.rows.flatMap((r: Row & { cells: Cell[] }) => r.cells.flatMap((c, i) => (c.live ? [[r.no, i + 1, c.live]] : [])));
  assert.deepEqual(live.sort(), [[12, 4, 'Running'], [14, 1, 'Practice'], [15, 3, 'CarCalled'], [5, 5, 'Countdown']].sort()); // prettier-ignore
  assert.equal(now.rows[0].cells[3].shown, '–');
});

test('stage bests', () => {
  const check = (when: string, want: [number, number][][]) => {
    const got = S.stageBests(F.event(when), F.results(when), cfg);
    assert.deepEqual(
      got.map((b: { overall: { us: number; entryIds: string[] }; classes: Record<string, { us: number; entryIds: string[] }> }) =>
        [b.overall, b.classes.classic, b.classes['80s90s'], b.classes.modern].map(x => [x.us, x.entryIds])
      ),
      want.map(l => l.map(([t, no]) => [F.us(t), ['e' + no]]))
    );
  };
  check('now', F.BESTS_NOW);
  check('final', F.BESTS_FINAL);
});

test('side awards', () => {
  const own = [
    { id: 'wins', label: 'Most stage wins', on: true, filter: {}, rule: 'mostStageWins' },
    { id: 'gravel', label: 'Fastest Classic on gravel', on: true, filter: { classId: 'classic', surface: 'gravel' }, rule: 'fastestStage' },
    { id: 'clean', label: 'Cleanest run', on: true, filter: {}, rule: 'fewestNotes' },
    { id: 'off', label: 'Off', on: false, filter: {}, rule: 'lowestTotal' }
  ];
  const runs: Result[] = F.results();
  for (const r of runs) if (!['e5', 'e8'].includes(r.entryId)) r.notes = [{ kind: 'deslot' }];
  run(runs, 8, 1).notes = [];
  const a = S.awards(F.event(), runs, F.cfg({ awards: [...cfg.awards, ...own] }));
  const by = (id: string) => a.find((x: { id: string }) => x.id === id);
  // Mila Bos 3:17.30, 1.26 ahead of Fleur Kok
  assert.deepEqual(
    [by('bestJunior').winners[0].entryId, total(by('bestJunior').winners[0].us), by('bestJunior').winners[0].pos],
    ['e14', '3:17.30', 19]
  );
  assert.deepEqual(by('bestJunior').second, { entryId: 'e18', us: F.us('3:18.56'), gapUs: F.us(1.26) });
  // Noor Peters 3:12.78, P8, 4 ready-to-run cars
  assert.deepEqual([by('bestRtr').winners[0].entryId, by('bestRtr').winners[0].pos, by('bestRtr').cars], ['e16', 8, 4]);
  // Pieter and Lotte, 2 each
  assert.deepEqual(by('wins').winners.map((w: { entryId: string; count: number }) => [w.entryId, w.count]), [['e3', 2], ['e7', 2]]); // prettier-ignore
  // Jeroen Bakker 42.95 on Stage 1
  assert.deepEqual([by('gravel').winners[0].entryId, by('gravel').winners[0].us, by('gravel').winners[0].stage], ['e1', F.us(42.95), 1]);
  // cars 5 and 8 have no notes: the lower total wins
  assert.deepEqual(
    by('clean').winners.map((w: { entryId: string }) => w.entryId),
    ['e5']
  );
  assert.equal(by('off'), undefined);
  assert.equal(by('bestNewcomer'), undefined);
});

interface Line {
  id: string;
  level: string;
  count: number;
  runIds: string[];
}
test('final check blocks on missing or unaccepted runs and an open protest window', () => {
  const check = (runs: Result[], hm = '21:40', ev = F.event()): Record<string, Line> =>
    Object.fromEntries(S.finalCheck(ev, runs, cfg, { nowWall: F.at(hm) }).map((x: Line) => [x.id, x]));
  const blocks = (x: Record<string, Line>) =>
    Object.values(x)
      .filter(i => i.level === 'block')
      .map(i => i.id);
  const ok = check(F.results());
  assert.deepEqual(blocks(ok), []);
  // DATA: 110 of 110 runs, 2 max times, 2 manual times, 1 re-run and 1 removed penalty, 1 tie, all cars passed scrutineering
  assert.match((ok.noResult as Line & { text: string }).text, /110 of 110/);
  assert.deepEqual(ok.maxTimes.runIds.sort(), ['e20@4', 'e9@3']);
  assert.deepEqual(ok.manual.runIds.sort(), ['e14@2', 'e21@5']);
  assert.deepEqual(ok.changes.runIds.sort(), ['e16@5', 'e18@5']);
  assert.equal(ok.ties.count, 1);
  assert.deepEqual(
    [ok.scrutineering.level, (ok.scrutineering as Line & { text: string }).text],
    ['ok', '22 of 22 cars passed scrutineering.']
  );

  assert.deepEqual(blocks(check(F.results().slice(1))), ['noResult']);
  const wait: Result[] = F.results();
  wait[5].accepted = false;
  assert.deepEqual(blocks(check(wait)), ['unaccepted']);
  assert.deepEqual(blocks(check(F.results(), '21:34')), ['protestWindow'], 'open until 21:35');
  assert.deepEqual(blocks(check(F.results(), '21:35')), []);
  const ev = F.event();
  ev.protests = [{ id: 'p', text: 'Car 3 cut a corner', open: true, runId: 'e3@1' }];
  ev.entries[7].pending = [{ id: 'x', source: 'parcFerme', label: 'Late', sec: 5 }];
  assert.deepEqual(blocks(check(F.results(), '21:40', ev)), ['protests', 'penalties']);
  // a car that ran after a failed check (flagged): look at it
  const bad = F.event();
  bad.entries[8].scrut.pop();
  assert.equal(check(F.results(), '21:40', bad).scrutineering.level, 'look');
});

test('publish locks and stamps final', () => {
  const who = (hm: string) => ({ wall: F.at(hm), by: 'Director' });
  const early = S.publish(F.event(), F.results(), cfg, who('21:30'));
  assert.match(early.error, /protest time/);
  const done = S.publish(F.event(), F.results(), cfg, who('21:41'));
  assert.equal(done.event.state, 'final');
  assert.equal(done.standings.stamp, 'final');
  assert.equal(done.audit.wall, F.at('21:41'));
  assert.equal(S.standings(F.event(), F.results(), cfg).stamp, 'provisional');
  assert.match(S.publish(done.event, F.results(), cfg, who('21:42')).error, /already final/);
  // final after the last run: when every run is accepted and the protest time is over
  const last = F.cfg({ results: { finalAfter: 'lastRun' } });
  const stamp = (hm: string, runs = F.results()) => S.standings(F.event(), runs, last, { nowWall: F.at(hm) }).stamp;
  assert.deepEqual([stamp('21:34'), stamp('21:35')], ['provisional', 'final']);
  const wait: Result[] = F.results();
  wait[0].accepted = false;
  assert.equal(stamp('21:40', wait), 'provisional');
  assert.equal(
    S.standings(F.event(), wait, cfg).rows.reduce((n: number, r: Row) => n + r.unaccepted, 0),
    1
  );
});

test('free running and no groups compare the stages everybody has completed', () => {
  const ev = { ...F.event('now'), rotation: null };
  const free = S.standings(ev, F.results('now'), F.cfg({ groups: { mode: 'free' } }));
  assert.equal(free.after, 3);
  assert.deepEqual(
    free.rows.map((r: Row) => r.label),
    F.NOW.map((x: string[]) => x[0])
  );
  const all = small([
    [10, 11],
    [9, 10]
  ]);
  const part = S.standings(all.event, all.runs.slice(0, 3), F.cfg(none));
  assert.deepEqual([part.after, part.rows[0].entryId, part.rows[0].totalUs], [1, 'x2', 9000000]);
  // nothing has been run: no places
  assert.ok(S.standings(F.event('now'), [], cfg).rows.every((r: Row) => r.pos === null && r.status === 'open'));
});
test("the hall's run records give the same table as their official results", () => {
  const K = require('../renderer/rally/corrections.js'),
    Stage = require('../renderer/rally/stage.js');
  const ev = F.event(),
    who = { wall: F.at('21:00'), by: 'Desk' };
  const records = F.results().map((r: Result & { reason?: string }) => {
    const run = K.newRun(r.entryId, r.stage);
    if (r.status === 'MT') return { ...run, base: { status: 'MT', reason: r.reason }, status: 'MT' };
    const env = { cfg: Stage.cfgFor(ev.stages[r.stage - 1], cfg) };
    return K.apply(run, { kind: 'typeTime', value: { us: r.measuredUs, from: 'timeCard' }, reason: 'time card', accepts: true }, who, env)
      .run;
  });
  const rows: Row[] = S.standings(ev, records, cfg).rows;
  assert.deepEqual(
    rows.map(r => [r.pos, r.no, total(r.totalUs)]),
    F.FINAL.map((x: [number, number, number[], string]) => [x[0], x[1], x[3]])
  );
  assert.ok(S.stageResults(ev, records, cfg, 1).every((r: { marks: { M: boolean } }) => r.marks.M));
  // the results are worked out once and can be handed on
  const once = S.results(ev, records, cfg);
  assert.equal(S.results(ev, once, cfg), once);
});
export type {};

type Any = any; // records as the test makes them
test('an award for one surface or one stage is about those stages only', () => {
  const { event, runs }: { event: Any; runs: Any[] } = small([
    [10, 30, 11],
    [12, 20, 12],
    [15, 25, 9]
  ]);
  event.stages[1].surface = 'tarmac';
  runs[0].notes = [{ kind: 'deslot' }]; // x1 on stage 1
  runs[4].notes = [{ kind: 'deslot' }, { kind: 'deslot' }]; // x2 on stage 2
  const award = (rule: string, filter: object) => ({ id: rule + JSON.stringify(filter), label: 'A', on: true, filter, rule }),
    win = (rule: string, filter: object, rs = runs) => S.awards(event, rs, F.cfg({ ...none, awards: [award(rule, filter)] }))[0];
  // the rally: x2 44, x3 49, x1 51; on gravel x1 21, x2 and x3 24
  assert.deepEqual([win('lowestTotal', {}).winners[0].entryId, win('lowestTotal', {}).winners[0].us], ['x2', 44000000]);
  const g = win('lowestTotal', { surface: 'gravel' });
  assert.deepEqual(g.winners.map((w: Row) => w.entryId), ['x1']); // prettier-ignore
  assert.deepEqual([g.winners[0].us, g.winners[0].pos, g.second.gapUs], [21000000, 3, 3000000]);
  assert.equal(win('lowestTotal', { stage: 3 }).winners[0].entryId, 'x3');
  assert.deepEqual(win('lowestTotal', { surface: 'snow' }).winners, [], 'no stage like that: nobody');
  // the notes of those stages only: x2 and x3 have none on gravel, with the same total
  assert.equal(win('fewestNotes', {}).winners[0].entryId, 'x3');
  assert.equal(win('fewestNotes', { surface: 'gravel' }).winners[0].entryId, 'x2');
  // the stages that were won, and an exclusion on another surface
  assert.deepEqual(win('mostStageWins', { surface: 'gravel' }).winners.map((w: { entryId: string; stages: number[] }) => [w.entryId, w.stages]), [['x3', [3]], ['x1', [1]]]); // prettier-ignore
  const out = runs.map((r: Any) => (r.runId === 'x1@2' ? { ...r, status: 'EXC' } : r));
  assert.ok(!win('lowestTotal', { surface: 'gravel' }, out).winners.some((w: Row) => w.entryId === 'x1'));
});
