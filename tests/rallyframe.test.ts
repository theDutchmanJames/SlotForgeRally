// SlotForge Rally: the frame every screen draws from (renderer/rallyframe.ts), read from the hall that replays the evening of DATA.md, at 20:43 and at
// the end; its patches and the clocks a screen runs itself; and the sample rally of the previews (renderer/rallysample.ts), which must tell the same story.
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const F = require('../renderer/rallyframe.js'),
  Sample = require('../renderer/rallysample.js'),
  U = require('../renderer/rally/units.js'),
  Sim = require('../renderer/rally/sim.js'),
  W = require('./fixtures/rally/winter-event.ts'),
  Runs = require('./fixtures/rally/winter-runs.ts');
type Any = any; // the engine's records and the frame as the test reads them
const SEC = 1000000;
const RULES = { powerStage: { on: true } };
const more = {
  records: () => Sample.records,
  championship: () => Sample.championship,
  devices: () => Sample.devices
};
let kept: Any = null;
// the evening played once, with a frame at 20:43 and one after the Director's final check
function evening() {
  if (kept) return kept;
  const sim = Sim.create(Runs.replay({ rulebook: RULES }));
  sim.stepTo(Runs.NOW);
  const make = F.create({ hall: sim.hall, ...more }),
    us = sim.now(),
    now = make.frame(us),
    json = JSON.stringify(now);
  sim.runEvent();
  const end = { nowUs: (W.at('21:41') - W.at('18:58')) * 1000, wall: W.at('21:41'), by: 'Director' },
    before = make.frame(end.nowUs),
    r = sim.hall.publish(end);
  assert.equal(r.error, undefined);
  kept = { now: JSON.parse(json), us, before, final: make.frame(end.nowUs), endUs: end.nowUs };
  return kept;
}
const no = (f: Any, id: string | null) => (id ? f.cars[id].no : null);
const table = (f: Any) =>
  f.standings.overall.map((r: Any) => [r.label, no(f, r.entryId), r.done, U.fmtTotal(r.soFarUs), U.fmtTotal(r.totalUs), r.progress ?? (r.pos === 1 ? '–' : U.fmtGap(r.gapUs))]); // prettier-ignore
const bests = (f: Any) =>
  f.stages.map((s: Any) => [s.best, ...f.classes.map((c: Any) => s.classBest[c.id])].map((b: Any) => [b.us / SEC, no(f, b.entryId)]));

test('20:43: the standings of DATA §5, with 3/5 in the blocks of groups C and D', () => {
  const { now } = evening();
  assert.deepEqual(table(now), W.NOW);
  assert.deepEqual([now.event.after, now.event.of, now.event.runs, now.event.runsOf, now.event.stamp], [3, 5, 74, 110, 'provisional']);
  // one class, and one group
  assert.deepEqual(now.standings.classes.classic.map((r: Any) => [r.label, no(now, r.entryId)]).slice(0, 6), [['1', 1], ['2', 4], ['3', 6], ['4', 22], ['5', 9], ['C1', 14]]); // prettier-ignore
  assert.equal(U.fmtGap(now.standings.classes.classic[4].gapUs), '+1:09.81');
  assert.deepEqual(
    now.standings.groups.C.map((r: Any) => no(now, r.entryId)),
    [16, 11, 14, 18]
  );
});

test('20:43: every stage: its state, its car, the next two, the runs and the bests of DATA §4 and §5', () => {
  const { now, us } = evening();
  assert.deepEqual(
    now.stages.map((s: Any) => [
      s.stage,
      s.state,
      no(now, s.run?.entryId ?? null),
      s.group,
      s.next.map((x: string) => no(now, x)),
      s.runs,
      s.of
    ]),
    [
      [1, 'Practice', 14, 'C', [16, 18], 19, 22],
      [2, 'Idle', null, null, [], 18, 22],
      [3, 'CarCalled', 15, 'D', [19, 20], 15, 22],
      [4, 'Running', 12, 'A', [3, 2], 11, 22],
      [5, 'Countdown', 5, 'B', [8, 22], 11, 22]
    ]
  );
  assert.deepEqual(bests(now), W.BESTS_NOW);
  const [s1, s2, s3, s4, s5] = now.stages;
  assert.deepEqual(
    [s2.nextGroup.group, s2.nextGroup.slot, new Date(s2.nextGroup.startWall).toISOString().slice(11, 16)],
    ['D', 5, '21:00']
  );
  // who marshals (ev18): on a free stage only for the first car of the group that comes
  assert.deepEqual([typeof s1.marshal.now, typeof s1.marshal.next, s2.marshal.now], ['string', 'string', null]);
  assert.ok(now.cars[s1.marshal.now] && now.cars[s2.marshal.next], 'entries of the event');
  assert.equal(s3.lateMin, 4);
  // car 12: lap 3 of 4, 34.17 on the clock, +0.13 to car 7 after two laps, on its way to second
  assert.equal(U.fmtStage(F.clockUs(s4, us)), '34.17');
  assert.equal(U.fmtStage(F.leftUs(s4, us)), '85.83');
  assert.deepEqual([s4.run.lap, s4.run.laps], [3, 4]);
  assert.deepEqual(s4.run.points.map((p: Any) => [p.label, p.state, p.us === null ? null : U.fmtStage(p.lapUs)]), [['L1', 'done', '12.10'], ['L2', 'done', '11.86'], ['L3', 'run', null], ['L4', 'todo', null]]); // prettier-ignore
  assert.equal(U.fmtStage(us - s4.run.lapStartUs), '10.21');
  const p = s4.run.projected;
  assert.deepEqual(
    [p.pos, p.classPos, U.fmtGap(p.gapUs), U.fmtGap(p.classGapUs), p.at, no(now, p.leader)],
    [2, 2, '+0.13', '+0.13', 'L2', 7]
  );
  assert.deepEqual(
    [s1.record.us, s4.record.us, s4.record.name, s4.classRecords.modern.us],
    [41520000, 47050000, 'Sanne de Vries', 47310000]
  );
  assert.equal(s5.device.source, 'Board B');
});

test('the start lights: the screen lights the reds itself, and the green is never told before it comes', () => {
  const { now, us } = evening(),
    s5 = now.stages[4];
  assert.deepEqual(F.lights(s5, us), { lit: 2, colour: 'red' });
  assert.deepEqual([0, 1, 2, 3, 4, 30].map(k => F.lights(s5, s5.lights.startUs + k * SEC).lit), [1, 2, 3, 4, 5, 5]); // prettier-ignore
  assert.equal(F.lights(s5, us - 10 * SEC).lit, 0);
  assert.deepEqual(Object.keys(s5.lights).sort(), ['green', 'how', 'intervalUs', 'jump', 'reds', 'startUs']);
  assert.ok(!/delayMs|greenUs|schedule/.test(JSON.stringify(now)));
  const jump = Sample.frame('jump').frame.stages[4];
  assert.deepEqual(F.lights(jump, 0), { lit: 5, colour: 'amber' });
});

test('20:43: the slot, the rotation, the matrix, the awards and the feed', () => {
  const { now, us } = evening();
  assert.equal(now.slot.endWall - F.wallAt(now, us), (12 * 60 + 4) * 1000);
  assert.deepEqual([now.slot.n, now.slot.of, now.slot.moves.map((m: Any) => m.group + m.stage)], [4, 5, ['A5', 'B4', 'C3', 'D2']]);
  assert.deepEqual(now.rotation.groups.map((g: Any) => [g.id, g.cells.map((c: Any) => c.stage).join('')]), Object.entries(W.ROTATION).map(([g, r]) => [g, (r as number[]).join('')])); // prettier-ignore
  assert.deepEqual(now.rotation.groups[0].cells.map((c: Any) => c.state), ['done', 'done', 'done', 'now', 'next']); // prettier-ignore
  assert.equal(Object.values(now.cells).flat().filter((c: Any) => c.status).length, 74); // prettier-ignore
  assert.deepEqual(now.cells.e3.map((c: Any) => c.win), [true, true, false, false, false]); // prettier-ignore
  assert.deepEqual([now.cells.e9[2].status, now.cells.e14[1].M, now.cells.e16[4].R], ['MT', true, true]);
  // nobody in the first block is a junior: the board shows who leads the juniors now
  const junior = now.awards.find((a: Any) => a.id === 'bestJunior');
  assert.deepEqual(
    [no(now, junior.winners[0].entryId), junior.winners[0].us, no(now, junior.second.entryId), junior.second.gapUs],
    [14, 98120000, 18, 710000]
  );
  assert.equal(no(now, now.awards.find((a: Any) => a.id === 'bestRtr').winners[0].entryId), 16);
  const f = now.feed.find((x: Any) => x.kind === 'penaltyOff');
  assert.deepEqual(
    [no(now, f.entryId), f.stage, f.text, new Date(f.wall).toISOString().slice(11, 16)],
    [18, 5, 'jump start +5 s removed', '20:19']
  );
  assert.ok(now.feed.some((x: Any) => x.kind === 'rerun' && x.entryId === 'e16' && x.text === 'beam miss'));
  assert.ok(
    now.feed.every((x: Any, i: number) => !i || now.feed[i - 1].wall >= x.wall),
    'newest first'
  );
});

test('the end: DATA §6, provisional until the final check and final after it', () => {
  const { before, final } = evening();
  assert.deepEqual([before.event.stamp, final.event.stamp, final.event.state, final.event.runs], ['provisional', 'final', 'final', 110]);
  assert.deepEqual(
    final.standings.overall.map((r: Any) => [r.pos, no(final, r.entryId), final.cells[r.entryId].map((c: Any) => c.us / SEC), U.fmtTotal(r.totalUs), r.pos === 1 ? '–' : U.fmtGap(r.gapUs), r.classPos]), // prettier-ignore
    W.FINAL
  );
  assert.deepEqual(bests(final), W.BESTS_FINAL);
  assert.equal(final.standings.overall[7].tie, 'stage1');
  const junior = final.awards.find((a: Any) => a.id === 'bestJunior');
  assert.deepEqual([no(final, junior.winners[0].entryId), junior.second.gapUs], [14, 1260000]);
});

test('the championship after this round: DATA §6, with the bonus; a simulated rally never touches a real one', () => {
  const real = evening().final;
  assert.equal(real.champ.drivers.length, 16);
  assert.deepEqual(real.champ.drivers.map((d: Any) => [d.name, d.add, d.total, d.gap]), W.SEASON.map((x: Any) => [x[0], x[4], x[5], x[6]])); // prettier-ignore
  const { champ, rounds } = Sample.championship,
    m = Sample.moment('now');
  const { simulated: _s, ...counts } = champ;
  const f = F.create({ hall: m.hall, championship: () => ({ champ: counts, rounds }) }).frame(m.nowUs);
  assert.equal(f.champ, null);
});

test('nothing changed: the same frame; a car that drives costs no patch, a lap a small one', () => {
  const m = Sample.moment('now'),
    make = F.create(Sample.source(m.hall)),
    a = make.frame(m.nowUs);
  for (let i = 1; i <= 5; i++) {
    m.hall.tick(m.nowUs + i * 100000);
    assert.equal(make.frame(m.nowUs + i * 100000), a, 'the clock runs on the screen');
  }
  const was = { ...a, stages: a.stages.slice() },
    t = m.nowUs + 1950000,
    lap = m.hall.crossing({ stage: 4, role: 'lap', tUs: t, source: 'board:x' });
  assert.equal(lap.error, undefined);
  const b = make.frame(t),
    p = F.diff(was, b)!;
  assert.deepEqual([p.set, Object.keys(p.stages!)], [{}, ['3']]);
  assert.ok(JSON.stringify(p).length < 2500, 'a lap is a small patch: ' + JSON.stringify(p).length);
  assert.equal(b.stages[3].change.kind, 'split');
  assert.equal(b.stages[0], was.stages[0], 'the other stages are the same objects');
  const there = JSON.parse(JSON.stringify(was)),
    got = F.apply(there, JSON.parse(JSON.stringify(p)));
  assert.deepEqual(got, JSON.parse(JSON.stringify(b)));
  assert.equal(F.apply(got, p), null, 'a patch for another frame: the whole frame is needed');
  assert.equal(F.diff(b, b), null);
});

test('asking for the frame again and again is cheap', () => {
  const m = Sample.moment('now'),
    make = F.create(Sample.source(m.hall));
  make.frame(m.nowUs);
  const t = performance.now();
  for (let i = 0; i < 100; i++) make.frame(m.nowUs + i);
  const ms = (performance.now() - t) / 100;
  assert.ok(ms < 25, `one frame takes ${ms.toFixed(1)} ms`);
});

test('a screen elsewhere runs the clock from the moment the frame came', () => {
  const { frame: f, nowUs } = Sample.frame('now'),
    now = F.clock(f, 5000);
  assert.equal(now(5000), f.at.us);
  assert.equal(U.fmtStage(F.clockUs(f.stages[3], now(6000))), '35.17');
  assert.equal(F.clockUs(f.stages[3], nowUs + 500 * SEC), f.stages[3].maxUs, 'never over the max time');
  assert.equal(F.clockUs(f.stages[1], nowUs), 0);
});

test('the sample rally tells the story of DATA.md: at 20:43 and at the end', () => {
  const now = Sample.frame('now').frame,
    end = Sample.frame('final').frame;
  assert.deepEqual(table(now), W.NOW);
  assert.deepEqual([bests(now), bests(end)], [W.BESTS_NOW, W.BESTS_FINAL]);
  assert.deepEqual(end.standings.overall.map((r: Any) => no(end, r.entryId)), W.FINAL.map((x: Any) => x[1])); // prettier-ignore
  assert.deepEqual([now.cells.e14[1].M, now.cells.e16[4].R, end.cells.e21[4].M, end.event.stamp], [true, true, true, 'final']);
  assert.deepEqual(now.stages.map((s: Any) => s.state), evening().now.stages.map((s: Any) => s.state)); // prettier-ignore
});

test('the reference run at its finish: P2, +0.48, first in class, held', () => {
  const { frame: f, nowUs } = Sample.frame('finish'),
    s = f.stages[1],
    r = s.run!.result!;
  assert.deepEqual(
    [no(f, r.entryId), r.us, r.pos, r.gapUs, no(f, r.gapTo), r.classPos, r.classBest, r.stageBest, r.accepted],
    [7, 26310000, 2, 480000, 3, 1, true, false, false]
  );
  assert.deepEqual(s.run!.points.map((p: Any) => [p.label, p.us / SEC, U.fmtGap(p.gapUs)]), [['Split 1', 8.42, '+0.15'], ['Split 2', 17.95, '+0.31'], ['Finish', 26.31, '+0.48']]); // prettier-ignore
  assert.equal(F.clockUs(s, nowUs + 60 * SEC), 26310000);
});

test('every moment of the sample has its state', () => {
  const at = (m: string, stage: number) => Sample.frame(m as Any).frame.stages[stage - 1];
  assert.deepEqual(
    [at('called', 4), at('ready', 3), at('jump', 5), at('split', 2), at('maxTime', 3), at('dnf', 4), at('void', 4), at('closed', 2)].map(s => s.state), // prettier-ignore
    ['CarCalled', 'Ready', 'JumpStart', 'Running', 'MaxTime', 'DNF', 'Void', 'Closed']
  );
  const mt = at('maxTime', 3).run!.result!;
  assert.deepEqual([mt.status, mt.us, mt.reason, mt.stoppedUs], ['MT', 120000000, 'breakdown', 62400000]);
  assert.ok(Object.keys(Sample.MOMENTS).every(m => Sample.frame(m as Any).frame.event.runs > 0));
});
export type {};

test('an award of a club, while the groups have driven other stages, names a car of the club or nobody', () => {
  const sim = Sim.create(Runs.replay({ rulebook: { ...RULES, awards: [{ id: 'club', label: 'Best of the club', on: true, filter: { club: 'Red Lane' }, rule: 'lowestTotal' }] } })); // prettier-ignore
  sim.stepTo(Runs.NOW);
  const of = () => F.create({ hall: sim.hall, ...more }).frame(sim.now()).awards.find((a: Any) => a.id === 'club').winners.map((w: Any) => w.entryId); // prettier-ignore
  assert.deepEqual(of(), []);
  sim.hall.change((e: Any) => ({ event: { ...e, entries: e.entries.map((x: Any) => (x.entryId === 'e20' ? { ...x, club: 'red lane' } : x)) } }), { nowUs: sim.now(), wall: sim.wall(), by: 'Director' }); // prettier-ignore
  assert.deepEqual(of(), ['e20']);
});

test('the next group of a stage starts with a car that still drives', () => {
  const sim = Sim.create(Runs.replay({ rulebook: RULES }));
  sim.stepTo(Runs.NOW);
  const next = () => F.create({ hall: sim.hall, ...more }).frame(sim.now()).stages.map((s: Any) => s.nextGroup).find((g: Any) => g), // prettier-ignore
    first = next().first,
    ran = sim.hall.runs().find((r: Any) => r.entryId === first[0] && r.status === 'ok');
  assert.equal(sim.hall.correct(ran.runId, { kind: 'setStatus', value: 'EXC', reason: 'test' }, { nowUs: sim.now(), wall: sim.wall(), by: 'Director' }).error, undefined); // prettier-ignore
  assert.equal(next().first[0], first[1]);
});
