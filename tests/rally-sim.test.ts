// SlotForge Rally engine: the simulator (renderer/rally/sim.ts, simboard.ts): whole evenings through the hall, at random and as the exact replay of
// DATA.md (22 cars, 5 stages, a golf rotation of 4 groups).
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const Sim = require('../renderer/rally/sim.js'),
  Board = require('../renderer/rally/simboard.js'),
  St = require('../renderer/rally/standings.js'),
  Rot = require('../renderer/rally/rotation.js'),
  Rules = require('../renderer/rally/rulebook.js'),
  Champ = require('../renderer/rally/championship.js'),
  H = require('../renderer/rally/hall.js'),
  U = require('../renderer/rally/units.js'),
  W = require('./fixtures/rally/winter-event.ts'),
  F = require('./fixtures/rally/winter-runs.ts');
type Any = any; // the engine's records as the test reads them

// DATA's field before the first call, driven at random
const evening = (seed: number, more: Any = {}) => {
  const { event, ...rest } = more;
  return Sim.create({
    event: { ...W.event('now'), stages: F.stages(), state: 'checkin', slot: 0, runOrders: {}, ...event },
    seed,
    ...rest
  });
};
const table = (hall: Any) => St.standings(hall.event(), hall.results(), hall.cfg()).rows;
const firstCalls = (sim: Any) => {
  const out: Record<string, number> = {};
  for (const n of sim.notices) {
    const g = n.entryId && sim.hall.event().entries.find((e: Any) => e.entryId === n.entryId).groupId;
    if (n.kind === 'called' && out[`${g}@${n.stage}`] === undefined) out[`${g}@${n.stage}`] = n.atUs;
  }
  return out;
};

test('simulated event plays every slot to provisional', () => {
  const sim = evening(1),
    r = sim.runEvent();
  assert.deepEqual([r.done, r.event.state, r.event.slot], [true, 'provisional', 5]);
  assert.equal(r.results.length, 110);
  assert.ok(r.results.every((x: Any) => x.status && x.accepted));
  assert.deepEqual(r.errors, []);
  assert.equal(table(sim.hall).filter((x: Any) => x.pos).length, 22);
  assert.ok(sim.wall() < W.at('21:30'), 'inside the plan');
  // every group ran its stages in its own slots
  const calls = firstCalls(sim);
  for (const [g, row] of Object.entries(W.ROTATION as Record<string, number[]>))
    row.forEach((stage, i) => {
      const from = (W.at('19:00') + i * 30 * 60000 - W.at('18:58')) * 1000;
      assert.ok(calls[`${g}@${stage}`] >= from && calls[`${g}@${stage}`] < from + 30 * 60e6, `${g} on stage ${stage} in slot ${i + 1}`);
    });
});

test('same sim seed gives the same event', () => {
  const play = (seed: number) => evening(seed, { event: { stages: F.stages().slice(0, 2), rotation: { ...W.rotation(), slots: 2, stages: [1, 2], cells: [{ A: 1, B: null, C: 2, D: null }, { A: 2, B: null, C: 1, D: null }] }, entries: W.entries().filter((e: Any) => 'AC'.includes(e.groupId)) } }).runEvent(); // prettier-ignore
  const a = play(7),
    b = play(7),
    c = play(8);
  assert.deepEqual(a.runs, b.runs);
  assert.deepEqual(a.audit, b.audit);
  assert.notDeepEqual(a.results.map((r: Any) => r.measuredUs), c.results.map((r: Any) => r.measuredUs)); // prettier-ignore
  assert.equal(a.results.length, 22);
});

test('replay of DATA at 20:43: the desks, the slot and the standings', () => {
  const sim = Sim.create(F.replay());
  sim.stepTo(F.NOW);
  const v = sim.hall.view(sim.now());
  assert.deepEqual(sim.errors, []);
  assert.deepEqual([v.slot, v.runsDone, v.runsLeft, v.clock.leftMs], [4, 74, 36, (12 * 60 + 4) * 1000]);
  const [s1, s2, s3, s4, s5] = v.desks;
  assert.deepEqual([s1.state, s1.entryId, s1.lap, s1.laps, s1.next], ['Practice', 'e14', 1, 2, ['e16', 'e18']]);
  assert.deepEqual([s2.state, s2.entryId, s2.group], ['Idle', null, null]);
  assert.deepEqual([s3.state, s3.entryId, s3.group, s3.late.min, s3.next], ['CarCalled', 'e15', 'D', 4, ['e19', 'e20']]);
  assert.deepEqual([s4.state, s4.entryId, s4.lap, s4.laps, s4.clockUs, s4.next], ['Running', 'e12', 3, 4, 34170000, ['e3', 'e2']]);
  assert.deepEqual(
    [s4.live.leader.entryId, s4.live.leader.deltaUs, s4.live.projectedUs, s4.live.projectedPos],
    ['e7', 130000, 47790000, 2]
  );
  assert.deepEqual([s5.state, s5.entryId, s5.lights.reds, s5.next], ['Countdown', 'e5', 2, ['e8', 'e22']]);
  const cfg = sim.hall.cfg();
  assert.deepEqual(
    table(sim.hall).map((r: Any) => [r.label, r.no, r.done, U.fmtTotal(r.soFarUs), U.fmtTotal(r.totalUs), St.gapText(r, cfg)]),
    W.NOW
  );
  // the strip of Hall Control
  const now = Rot.whereNow(sim.hall.event(), F.NOW, { results: sim.hall.results(), desks: v.desks }, cfg);
  assert.deepEqual(
    now.map((x: Any) => [x.stage, x.lastFinisher.entryId, x.lastFinisher.result.shownUs]),
    [
      [1, 'e11', 43800000],
      [2, 'e21', 26900000],
      [3, 'e17', 53960000],
      [4, 'e4', 49120000],
      [5, 'e10', 20950000]
    ]
  );
  // the evening goes on from its snapshot
  const back = H.restore(JSON.stringify(sim.hall.snapshot()), sim.now());
  assert.deepEqual(back.view(sim.now()), v);
});

test('replay of DATA reproduces the final table exactly', () => {
  const sim = Sim.create(F.replay()),
    r = sim.runEvent();
  assert.deepEqual([r.done, r.errors, r.results.length], [true, [], 110]);
  const cfg = sim.hall.cfg();
  assert.deepEqual(
    table(sim.hall).map((x: Any) => [x.pos, x.no, W.FINAL.find((f: Any) => f[1] === x.no)[2].map((_: number, i: number) => r.results.find((y: Any) => y.runId === `e${x.no}@${i + 1}`).shownUs / 1e6), U.fmtTotal(x.totalUs), St.gapText(x, cfg), x.classPos]), // prettier-ignore
    W.FINAL
  );
  // the marks: 2 max times, 2 manual times, 1 re-run
  const is = (f: (x: Any) => boolean) => r.results.filter(f).map((x: Any) => x.runId).sort(); // prettier-ignore
  assert.deepEqual(is(x => x.status === 'MT'), ['e20@4', 'e9@3']); // prettier-ignore
  assert.deepEqual(is(x => x.marks.M), ['e14@2', 'e21@5']); // prettier-ignore
  assert.deepEqual(is(x => x.marks.R), ['e16@5']); // prettier-ignore
  const lotte = r.results.find((x: Any) => x.runId === 'e7@2');
  assert.deepEqual(lotte.splits, [8420000, 17950000]);
  // the Director's three changes
  const audit = (action: string, runId: string) => r.audit.find((a: Any) => a.action === action && a.runId === runId);
  const typed = audit('typeTime', 'e14@2'),
    voided = audit('void', 'e16@5'),
    removed = audit('removePenalty', 'e18@5');
  assert.deepEqual([typed.wall, typed.after.stageShown, typed.reason], [W.at('19:14'), '27.10', 'split 2 beam missed; stopwatch']);
  assert.deepEqual([voided.wall, voided.reason], [W.at('20:14'), 'beam miss']);
  assert.deepEqual([removed.wall, removed.before.stageShown, removed.after.stageShown], [W.at('20:19'), '26.66', '21.66']);
});

test('the evening ends with the final check, the published result and the points', () => {
  const sim = Sim.create(F.replay());
  sim.runEvent();
  const hall = sim.hall,
    ctx = (hms: string) => ({ nowUs: (W.at(hms) - W.at('18:58')) * 1000, wall: W.at(hms), by: 'Director' });
  const early = hall.publish(ctx('21:13'));
  assert.match(early.error, /protest time/);
  assert.deepEqual(hall.finalCheck(W.at('21:40')).filter((i: Any) => i.level !== 'ok').map((i: Any) => [i.id, i.level, i.count]), [['manual', 'look', 2], ['changes', 'look', 2], ['ties', 'look', 1], ['maxTimes', 'look', 2]]); // prettier-ignore
  assert.equal(hall.publish(ctx('21:41')).error, undefined);
  assert.equal(St.standings(hall.event(), hall.runs(), hall.cfg()).stamp, 'final');
  const cfg = Rules.resolve(hall.cfg(), { powerStage: { on: true } }).cfg,
    round = Champ.round(hall.event(), hall.runs(), cfg);
  assert.deepEqual(
    round.scores.map((s: Any) => [s.driverId, s.pts + s.ps]),
    [25, 22, 19, 13, 11, 11, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0].map((p, i) => [['Pieter Jansen', 'Lotte Visser', 'Jeroen Bakker', 'Sanne de Vries', 'Sem Willems', 'Bram Mulder', 'Noor Peters', 'Kees Dekker', 'Tom Hendriks', 'Daan Vos', 'Iris Smit', 'Ruben Meijer', 'Mila Bos', 'Fleur Kok', 'Eva de Boer', 'Julia de Graaf'].map(W.driverId)[i], p]) // prettier-ignore
  );
});

test('simulated runs are marked and never reach records or championships', () => {
  const sim = Sim.create(F.replay()),
    r = sim.runEvent();
  assert.equal(r.event.simulated, true);
  assert.equal(Sim.mayCount(r.event), false);
  assert.equal(Sim.mayCount(W.event('final')), true);
  assert.ok(r.runs.every((x: Any) => x.sim === true));
  assert.ok(r.runs.flatMap((x: Any) => x.attempts).every((a: Any) => a.sim === true));
  assert.ok(r.results.every((x: Any) => x.sim === true));
  assert.deepEqual(Sim.realRuns(r.runs), [], 'nothing for the records');
  assert.deepEqual(Sim.realRuns(r.results), []);
  assert.equal(Sim.realRuns(W.results('final')).length, 110);
});

test('sim board jitter, double pulses, beam misses and latency are handled', () => {
  const rough = { id: 'A', stages: [1, 2, 3, 4, 5], jitterUs: [0, 2000], doublePulse: 0.15, beamMiss: 0.03, latencyMs: [2, 250] };
  const seen = new Set<string>();
  for (const [seed, beamMiss] of [
    [10, 'rerun'],
    [15, 'type'],
    [26, 'rerun'],
    [27, 'type']
  ] as [number, string][]) {
    // prettier-ignore
    const r = evening(seed, { boards: [rough], policy: { beamMiss } }).runEvent();
    assert.deepEqual([r.done, r.results.length, r.errors], [true, 110, []], 'seed ' + seed);
    for (const run of r.runs) {
      const a = run.attempts.find((x: Any) => x.n === run.counting);
      if (r.results.find((x: Any) => x.runId === run.runId).marks.M) seen.add('typed');
      if (run.attempts.some((x: Any) => x.end === 'void')) seen.add('re-run');
      if (a.timing.flags.includes('missingSplit')) seen.add('missingSplit');
      if (a.timing.flags.includes('beamMiss')) seen.add('beamMiss');
      if (a.timing.end === 'finished' && !a.timing.manual) assert.ok(a.timing.measuredUs > 15e6 && a.timing.measuredUs < 120e6, run.runId);
    }
  }
  assert.deepEqual([...seen].sort(), ['beamMiss', 'missingSplit', 're-run', 'typed']);
});

test('the board guards the max time itself, and only once', () => {
  const b = Board.create({ id: 'A', stages: [1], seed: 1, ...Board.EXACT });
  const arm = { cmd: 'arm', stage: 1, startType: 'standing', maxCutUs: 120e6 };
  b.command(arm, 0);
  const [green] = b.command({ cmd: 'countdown', stage: 1, schedule: { reds: 5, intervalMs: 1000, delayMs: 500 }, onJump: 'abort', maxCutUs: 120e6 }, 1000).alarms; // prettier-ignore
  assert.equal(green.atUs, 4501000);
  const g = b.alarm(green);
  assert.deepEqual(
    [g.signals[0].status.kind, g.signals[0].status.tUs, g.alarms[0].kind, g.alarms[0].atUs],
    ['green', 4501000, 'maxCut', 124501000]
  );
  assert.equal(b.alarm(g.alarms[0]).signals[0].status.kind, 'maxCut');
  // finished in time: the power goes off, the alarm is out of date
  b.command(arm, 0);
  const x = b.alarm(b.command({ cmd: 'countdown', stage: 1, schedule: { reds: 0, intervalMs: 1000, delayMs: 500 }, onJump: 'abort', maxCutUs: 120e6 }, 0).alarms[0]); // prettier-ignore
  b.command({ cmd: 'power', stage: 1, on: true }, 0);
  b.command({ cmd: 'power', stage: 1, on: false }, 50e6);
  assert.deepEqual(b.alarm(x.alarms[0]).signals, []);
});

test('a group running late in the sim delays only its next stage', () => {
  // group B starts 20 minutes late on Stage 1 (slot 2): D is due there in slot 3, B on Stage 2
  const on = firstCalls(lateRun({})),
    late = firstCalls(lateRun({ 'B@2': 20 }));
  const same = (k: string) => assert.equal(late[k], on[k], k + ' is not touched');
  ['A@1', 'B@3', 'C@2', 'D@4', 'A@2', 'C@4', 'D@5', 'A@3', 'C@5'].forEach(same);
  assert.equal(late['B@1'] - on['B@1'], (20 * 60 - 8) * 1e6);
  assert.ok(late['B@2'] > on['B@2'], 'its own next stage');
  assert.ok(late['D@1'] > on['D@1'], 'the group that is due on its stage waits');
  // two slots later the plan is caught up
  ['A@4', 'B@5', 'C@1', 'A@5', 'C@3'].forEach(same);
});
function lateRun(groupLate: Record<string, number>) {
  const sim = evening(3, { groupLate });
  const r = sim.runEvent();
  assert.deepEqual([r.done, r.errors], [true, []]);
  return sim;
}

test('the other ways to run an event: fixed order, free, no groups', () => {
  for (const mode of ['fixed', 'free', 'none']) {
    const overrides = { control: { scrutineering: true }, groups: { mode } },
      cfg = Rules.resolve(null, overrides).cfg,
      e = W.event('now');
    const r = evening(3, {
      event: { overrides, rotation: mode === 'fixed' ? Rot.planRotation(e.groups, e.stages, cfg) : null }
    }).runEvent();
    assert.deepEqual([mode, r.done, r.results.length, r.errors], [mode, true, 110, []]);
  }
});

test('game systems on the clock change the results, never the power', () => {
  const play = (game: object) => evening(5, { event: { overrides: { control: { scrutineering: true }, game } } });
  const off = play({}),
    on = play({ fuel: { mode: 'clock' }, tyres: { mode: 'clock' }, damage: { mode: 'clock', sources: { deslot: false, random: false } }, weather: { mode: 'clock' }, service: { mode: 'clock' }, luck: { random: true } }); // prettier-ignore
  const a = off.runEvent(),
    b = on.runEvent();
  assert.ok(b.results.some((r: Any) => r.effects.some((x: Any) => x.counted && x.us > 0)), 'effects are added'); // prettier-ignore
  assert.deepEqual(b.runs.map((r: Any) => r.attempts.map((x: Any) => x.timing?.measuredUs)), a.runs.map((r: Any) => r.attempts.map((x: Any) => x.timing?.measuredUs)), 'the measured times are the same'); // prettier-ignore
  assert.deepEqual(on.commands, off.commands, 'every command to the boards is the same');
});
