// SlotForge Rally engine: one stage's desk (renderer/rally/desk.ts): the states, the commands, jump starts, max time, the marshal, manual times.
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const D = require('../renderer/rally/desk.js'),
  S = require('../renderer/rally/stage.js'),
  K = require('../renderer/rally/corrections.js'),
  L = require('../renderer/rally/lights.js');
type Any = any; // the engine's records as the test reads them
const SEC = 1000000;
const LOOP = { stage: 1, name: 'Forest Loop', type: 'lapLoop', laps: 3, lengthM: 13.4, lightsBy: 'board' },
  CLIMB = { stage: 2, name: 'Quarry Climb', type: 'pointToPoint', splits: 2, lengthM: 9.8, lightsBy: 'board' },
  SNOW = {
    stage: 4,
    name: 'Snow Pass',
    type: 'lapLoop',
    laps: 4,
    lengthM: 8.9,
    lightsBy: 'none',
    overrides: { run: { startType: 'flying' } }
  };

// a desk with a clock of its own, so a test reads like an evening
function bench(stage: Any = CLIMB, rules: object = {}, opts: { order?: string[]; host?: object } = {}) {
  const cfg = S.cfgFor(stage, rules),
    host = { ...D.soloHost({ seed: 48213, order: opts.order }), ...(opts.host || {}) },
    desk = D.create({ stage: cfg.stage, cfg, host });
  const b: Any = { desk, cfg, host, now: 10 * SEC, out: [], notices: [], zero: 0 };
  const keep = (r: Any) => {
    b.out.push(...r.out);
    b.notices.push(...r.notices);
    b.last = r;
    return r;
  };
  b.ctx = (by = 'Desk') => ({ nowUs: b.now, wall: 1000000 + b.now / 1000, by });
  b.cmd = (name: string, args: object = {}, by = 'Desk') => keep(desk.command(name, args, b.ctx(by)));
  b.ok = (name: string, args: object = {}, by = 'Desk') => {
    const r = b.cmd(name, args, by);
    assert.equal(r.error, undefined, `${name}: ${r.error}`);
    return r;
  };
  b.tick = (us: number) => {
    b.now = us;
    return keep(desk.tick(us));
  };
  b.wait = (sec: number) => b.tick(b.now + Math.round(sec * SEC));
  // a crossing sec seconds after the last green (zero)
  b.cross = (role: string, sec: number, more: object = {}) => {
    const tUs = b.zero + Math.round(sec * SEC);
    b.now = Math.max(b.now, tUs);
    return keep(desk.crossing({ role, tUs, source: 'board:A', ...more }));
  };
  b.key = (sec: number) => b.cross('next', sec, { source: 'keyboard' });
  b.green = (sec = 5) => {
    b.now += Math.round(sec * SEC);
    b.zero = b.now;
    return keep(desk.status({ kind: 'green', tUs: b.now, source: 'board:A' }));
  };
  b.run = (id = 'e7') => host.run(id, stage.stage);
  b.result = (id = 'e7') => K.official(b.run(id), cfg);
  b.state = () => desk.data.state;
  b.kinds = () => b.notices.map((n: Any) => n.kind);
  b.power = () => b.out.filter((c: Any) => c.cmd === 'power').map((c: Any) => c.on);
  b.sent = (cmd: string) => b.out.filter((c: Any) => c.cmd === cmd);
  // called, no practice, lights, green
  b.go = (id = 'e7') => {
    b.ok('call', { entryId: id });
    b.ok('arm');
    if (cfg.run.startType !== 'flying') b.ok('start');
    if (cfg.run.startType === 'standing') b.green();
    return b;
  };
  return b;
}
const NO_PRACTICE = { run: { practice: { mode: 'none' } } };
// what every state looks like
const REACH: Record<string, (rules?: object) => Any> = {
  Idle: r => bench(CLIMB, r),
  CarCalled: r => {
    const b = bench(CLIMB, r);
    b.ok('call', { entryId: 'e7' });
    return b;
  },
  Practice: r => {
    const b = REACH.CarCalled(r);
    b.ok('practice');
    return b;
  },
  Ready: r => {
    const b = REACH.CarCalled(r);
    b.ok('arm');
    return b;
  },
  Countdown: r => {
    const b = REACH.Ready(r);
    b.ok('start');
    return b;
  },
  JumpStart: r => {
    const b = REACH.Countdown(r);
    b.cross('start', (b.now + SEC) / SEC);
    return b;
  },
  Running: r => {
    const b = REACH.Countdown(r);
    b.green();
    return b;
  },
  Finished: r => {
    const b = REACH.Running(r);
    b.cross('start', 0.2);
    b.cross('finish', 26.31);
    return b;
  },
  MaxTime: r => {
    const b = REACH.Running(r);
    b.wait(121);
    return b;
  },
  DNF: r => {
    const b = REACH.Running(r);
    b.ok('dnf', { reason: 'broken axle' }, 'Director');
    return b;
  },
  Void: r => {
    const b = REACH.Finished(r);
    b.ok('rerun', { reason: 'beam miss' });
    return b;
  },
  Closed: r => {
    const b = bench(CLIMB, r);
    b.ok('close');
    return b;
  }
};

test('every command refused in every state it is not allowed in', () => {
  // (ENGINE-SPEC §3.3, by hand: not read from the engine)
  const MAY: Record<string, string[]> = {
    call: ['Idle', 'Void'],
    skip: ['CarCalled'],
    practice: ['CarCalled'],
    endPractice: ['Practice'],
    arm: ['CarCalled', 'Practice'],
    start: ['Ready'],
    abort: ['Countdown', 'Ready'],
    restartJump: ['JumpStart'],
    stop: ['Running'],
    breakdown: ['Running', 'Ready', 'Countdown'],
    dnf: ['Running'],
    restart: ['Running', 'MaxTime', 'DNF'],
    continueRun: ['Running'],
    accept: ['Finished', 'MaxTime', 'DNF'],
    rerun: ['Finished', 'MaxTime', 'DNF', 'Running', 'Idle'],
    next: ['Idle', 'Finished'],
    typeTime: ['CarCalled', 'Ready', 'Running', 'Finished', 'MaxTime', 'Void'],
    close: ['Idle'],
    reopen: ['Closed']
  };
  let refused = 0;
  for (const [state, reach] of Object.entries(REACH)) {
    assert.equal(reach().state(), state);
    for (const [name, from] of Object.entries(MAY)) {
      if (from.includes(state)) continue;
      const b = reach(),
        before = JSON.stringify([b.desk.snapshot(), [...b.host.records]]);
      const r = b.desk.command(name, { entryId: 'e7', reason: 'x', us: 27100000 }, { ...b.ctx('Director'), nowUs: b.now + SEC });
      assert.equal(r.error, `Not possible while ${state}`, `${name} in ${state}`);
      assert.deepEqual([r.out, r.notices, r.changed.runs], [[], [], []]);
      assert.equal(JSON.stringify([b.desk.snapshot(), [...b.host.records]]), before, `${name} in ${state} changes nothing`);
      refused++;
    }
  }
  assert.ok(refused > 170);
  assert.equal(REACH.Running().cmd('continueRun').error, 'Not possible while Running', 'only after a marshal stop');
  assert.equal(REACH.Idle().cmd('dance').error, 'This command is not known.');
});

test('happy path standing start: call → practice 2 laps → ready → countdown → running → finished → accept', () => {
  const b = bench(LOOP);
  b.ok('call', { entryId: 'e7' });
  assert.equal(b.state(), 'CarCalled');
  b.ok('practice');
  assert.equal(b.state(), 'Practice');
  b.zero = b.now;
  for (const t of [1, 15.2, 29.4]) b.cross('lap', t);
  assert.equal(b.state(), 'Ready');
  b.wait(3);
  b.ok('start');
  assert.equal(b.state(), 'Countdown');
  const [cd] = b.sent('countdown');
  assert.deepEqual([cd.stage, cd.schedule.reds, cd.onJump, cd.maxCutUs], [1, 5, 'abort', 120 * SEC]);
  b.green();
  assert.equal(b.state(), 'Running');
  for (const t of [0.21, 14.2, 28.1]) b.cross('lap', t);
  assert.equal(b.desk.view(b.now + 2 * SEC).lap, 3);
  assert.equal(b.desk.view(b.now + 2 * SEC).clockUs, 30.1 * SEC);
  b.cross('lap', 42.31);
  assert.equal(b.state(), 'Finished');
  assert.equal(b.result().accepted, false);
  b.ok('accept');
  assert.equal(b.state(), 'Idle');
  const o = b.result();
  assert.deepEqual([o.status, o.measuredUs, o.shownUs, o.accepted, o.marks.M], ['ok', 42310000, 42310000, true, false]);
  assert.deepEqual(b.kinds(), ['called', 'practiceDone', 'green', 'finished']);
  const r = b.run();
  assert.deepEqual(r.attempts.map((a: Any) => [a.kind, a.end]), [['practice', 'finished'], ['timed', 'finished']]); // prettier-ignore
  assert.equal(b.host.audits.pop().action, 'accept');
});

test('practice ends by itself after N laps', () => {
  const b = bench(LOOP, { run: { practice: { laps: 1 } } });
  b.ok('call', { entryId: 'e7' });
  b.ok('practice');
  b.zero = b.now;
  b.cross('lap', 1);
  assert.equal(b.state(), 'Practice');
  b.cross('lap', 14);
  assert.equal(b.state(), 'Ready');
  // point-to-point: start → finish is one
  const c = bench(CLIMB);
  c.ok('call', { entryId: 'e7' });
  c.ok('practice');
  c.zero = c.now;
  for (const [role, t] of [['start', 1], ['finish', 27], ['start', 40]] as [string, number][]) c.cross(role, t); // prettier-ignore
  assert.equal(c.state(), 'Practice');
  c.cross('finish', 66);
  assert.equal(c.state(), 'Ready');
  assert.equal(c.result().status, null, 'practice never counts');
});

test('time-limited practice ends on time', () => {
  const b = bench(LOOP, { run: { practice: { mode: 'time', timeSec: 60 } } });
  b.ok('call', { entryId: 'e7' });
  b.ok('practice');
  b.wait(59.9);
  assert.equal(b.state(), 'Practice');
  b.wait(0.1);
  assert.equal(b.state(), 'Ready');
  assert.equal(bench(LOOP, NO_PRACTICE).cmd('practice').error, 'Not possible while Idle');
  const none = bench(LOOP, NO_PRACTICE);
  none.ok('call', { entryId: 'e7' });
  assert.match(none.cmd('practice').error, /no practice/);
});

// a jump: the start beam a second before green
const jump = (b: Any) => b.cross('start', (b.now + SEC) / SEC);
const relight = (b: Any) => {
  b.zero = 0;
  jump(b);
};

test('jump start: first jump restarts, second gives +5 s', () => {
  // DATA: car 18 Fleur Kok on Stage 5
  const b = bench(CLIMB);
  b.ok('call', { entryId: 'e18' });
  b.ok('arm');
  b.ok('start');
  relight(b);
  assert.equal(b.state(), 'JumpStart');
  assert.equal(b.power().pop(), false, 'the power is cut');
  b.ok('restartJump');
  assert.equal(b.state(), 'Countdown');
  relight(b);
  assert.equal(b.state(), 'Countdown', 'it runs on');
  b.green(6);
  b.cross('finish', 21.66);
  assert.equal(b.state(), 'Finished');
  const o = b.result('e18');
  assert.deepEqual([o.measuredUs, o.shownUs], [21660000, 26660000]);
  assert.deepEqual(o.penalties.map((p: Any) => [p.us, p.source]), [[5000000, 'jump']]); // prettier-ignore
  assert.deepEqual(b.run('e18').attempts.map((a: Any) => a.end), ['jump', 'finished']); // prettier-ignore
  assert.equal(b.desk.view(b.now).jumps, 2);
});

test('a void attempt takes its jump start penalty along: the re-run has none', () => {
  // (the app stopped, or the timing failed, during a run that had jumped for the second time)
  const b = bench(CLIMB);
  b.ok('call', { entryId: 'e18' });
  b.ok('arm');
  b.ok('start');
  relight(b);
  b.ok('restartJump');
  relight(b);
  b.green(6);
  b.cross('finish', 21.66);
  assert.equal(b.result('e18').shownUs, 26660000, 'the second jump costs five seconds');
  b.ok('rerun', { reason: 'the app stopped during the run' });
  b.ok('call', { entryId: 'e18' });
  b.ok('arm');
  b.ok('start');
  b.green(6);
  b.cross('start', 0.2);
  b.cross('finish', 22);
  const o = b.result('e18');
  assert.deepEqual([o.measuredUs, o.shownUs, o.penalties], [22000000, 22000000, []]);
  assert.equal(b.desk.view(b.now).jumps, 2, 'the desk still counts both jumps');
});

test('free lap: away again just after the green is the start; the desk says so, the jump keeps its penalty, and it can be corrected', () => {
  const b = bench(LOOP, { run: { jump: { mode: 'penalty' } } });
  b.ok('call', { entryId: 'e15' });
  b.ok('arm');
  b.ok('start');
  b.now += SEC;
  b.desk.crossing({ role: 'lap', tUs: b.now, source: 'board:A' }); // rolls over the line, and is put back
  b.green(38);
  const early = -38;
  b.notices.length = 0;
  b.cross('lap', 1.05);
  assert.deepEqual(b.notices.map((n: Any) => n.kind), ['startAfterEarly']); // prettier-ignore
  assert.equal(b.desk.view(b.now).lap, 1, 'still in the first lap');
  b.cross('lap', 10);
  b.cross('lap', 19);
  assert.equal(b.state(), 'Running');
  b.cross('lap', 28);
  assert.equal(b.state(), 'Finished');
  const o = b.result('e15');
  assert.deepEqual([o.status, o.measuredUs, o.stageUs, o.flags], ['ok', 28 * SEC, 33 * SEC, ['startAfterEarly']]);
  assert.deepEqual(o.penalties.map((p: Any) => p.source), ['jump']); // prettier-ignore
  const a = b.run('e15').attempts[0];
  assert.equal(a.timing.reactionUs, early * SEC, 'the jump is judged by the early crossing');
  // the Director saw a whole lap
  const who = { by: 'Director', wall: 1 },
    env = { cfg: b.cfg },
    say = (run: Any, value: string, reason = 'saw it') => K.apply(run, { kind: 'recalculate', value, reason }, who, env);
  assert.match(say(b.run('e15'), 'lap', '').error, /reason/);
  assert.match(say(b.run('e15'), 'start').error, /already/);
  const lap = say(b.run('e15'), 'lap');
  assert.deepEqual([K.official(lap.run, b.cfg).measuredUs, K.official(lap.run, b.cfg).penalties.length], [19 * SEC, 1]);
  // it stays said when the whole event is worked out again, and can be taken back
  const all = K.recalculateEvent([lap.run], () => b.cfg);
  assert.deepEqual([all.changes, K.official(all.runs[0], b.cfg).measuredUs], [[], 19 * SEC]);
  for (const run of [lap.run, all.runs[0]]) assert.equal(K.official(K.undo(run, lap.correction.id, who, env).run, b.cfg).measuredUs, 28 * SEC); // prettier-ignore
  // the other way round there is no finish: that is said, and nothing changes
  const c = bench(LOOP, { run: { jump: { mode: 'penalty' } } });
  c.ok('call', { entryId: 'e15' });
  c.ok('arm');
  c.ok('start');
  c.now += SEC;
  c.desk.crossing({ role: 'lap', tUs: c.now, source: 'board:A' });
  c.green(4);
  [3.5, 13, 22].forEach(t => c.cross('lap', t));
  assert.equal(c.result('e15').measuredUs, 22 * SEC);
  assert.match(say(c.run('e15'), 'start').error, /no finish/);
});

test('jump start restart mode always restarts', () => {
  const b = bench(CLIMB, { run: { jump: { mode: 'restart' } } });
  b.ok('call', { entryId: 'e7' });
  b.ok('arm');
  b.ok('start');
  for (let i = 0; i < 4; i++) {
    relight(b);
    assert.equal(b.state(), 'JumpStart');
    b.ok('restartJump');
  }
  assert.ok(b.sent('countdown').every((c: Any) => c.onJump === 'abort'));
});

test('penalty mode continues with +5 s', () => {
  const b = bench(CLIMB, { run: { jump: { mode: 'penalty' } } });
  b.ok('call', { entryId: 'e7' });
  b.ok('arm');
  b.ok('start');
  b.desk.status({ kind: 'jump', tUs: b.now + 2 * SEC, source: 'board:A' });
  // the board says it and the beam shows it: one jump
  relight(b);
  b.green(6);
  b.cross('finish', 26);
  assert.deepEqual([b.result().shownUs, b.result().penalties.length], [31000000, 1]);
});

test('ignore mode only notes it', () => {
  const b = bench(CLIMB, { run: { jump: { mode: 'ignore' } } });
  b.ok('call', { entryId: 'e7' });
  b.ok('arm');
  b.ok('start');
  relight(b);
  b.green(6);
  b.cross('finish', 26);
  assert.deepEqual([b.result().shownUs, b.result().penalties], [26000000, []]);
  assert.equal(b.run().attempts[0].jump.ledTo, 'note');
  assert.ok(b.kinds().includes('jumpStart'));
});

test('jump sends onJump abort, then continue, to the board', () => {
  const b = REACH.JumpStart();
  b.ok('restartJump');
  assert.deepEqual(b.sent('countdown').map((c: Any) => c.onJump), ['abort', 'continue']); // prettier-ignore
});

test('a jump that arrives after the green is still a jump; inside the tolerance it is not', () => {
  const b = REACH.Running();
  b.cross('start', -0.05);
  assert.equal(b.state(), 'JumpStart');
  const c = REACH.Running({ run: { jump: { toleranceMs: 50 } } });
  c.cross('start', -0.05);
  assert.equal(c.state(), 'Running');
});

test('missing board green raises noGreen', () => {
  const b = REACH.Countdown();
  const a = b.run().attempts[0],
    end = a.countdownUs + L.greenUs(a.schedule);
  b.tick(end + 1.9 * SEC);
  assert.ok(!b.kinds().includes('noGreen'));
  b.tick(end + 2 * SEC);
  assert.equal(b.kinds().filter((k: string) => k === 'noGreen').length, 1);
  assert.equal(b.state(), 'Countdown', 'the engine gives no green of its own');
  b.ok('abort');
  assert.equal(b.state(), 'Ready');
  assert.equal(b.sent('abortCountdown').length, 1);
  assert.equal(b.run().attempts[0].end, 'aborted');
  assert.equal(b.result().status, null);
});

test('software lights: the engine lights the reds and gives green', () => {
  const b = bench({ ...LOOP, lightsBy: 'software' }, { run: { lights: { randomDelayMs: [700, 700] } } });
  b.ok('call', { entryId: 'e7' });
  b.ok('arm');
  b.ok('start');
  const t0 = b.now;
  for (let i = 0; i < 100; i++) b.wait(0.05);
  assert.equal(b.state(), 'Running');
  assert.deepEqual(b.sent('lights').map((c: Any) => [c.reds, c.green]), [[1, false], [2, false], [3, false], [4, false], [5, false], [0, true]]); // prettier-ignore
  assert.equal(b.run().attempts[0].greenUs, t0 + 4700000, 'the scheduled µs, not the tick');
  b.wait(2);
  assert.deepEqual([b.sent('lights').pop().reds, b.sent('lights').pop().green], [0, false]);
  assert.equal(b.sent('countdown').length, 0);
  // a crossing that comes before the tick of the green is no jump
  const c = bench({ ...LOOP, lightsBy: 'software' }, { run: { lights: { randomDelayMs: [700, 700] } } });
  c.ok('call', { entryId: 'e7' });
  c.ok('arm');
  c.ok('start');
  c.zero = c.now + 4700000;
  c.cross('lap', 0.2);
  assert.equal(c.state(), 'Running');
  assert.equal(c.desk.view(c.now).timing.reactionUs, 200000);
});

test('max time exactly at the limit is a finish of 120.00', () => {
  const b = REACH.Running();
  b.cross('finish', 120);
  assert.equal(b.state(), 'Finished');
  assert.deepEqual([b.result().status, b.result().shownUs], ['ok', 120000000]);
});

test('max time one µs over is MT', () => {
  const b = REACH.Running();
  b.cross('finish', 120.000001);
  assert.equal(b.state(), 'MaxTime');
  assert.deepEqual([b.result().status, b.result().shownUs], ['MT', 120000000]);
  const c = REACH.Running();
  c.wait(100);
  assert.ok(c.kinds().includes('maxTimeWarning'));
  c.wait(20);
  assert.equal(c.state(), 'Running', 'at the limit it may still finish');
  c.tick(c.now + 1);
  assert.equal(c.state(), 'MaxTime');
  assert.equal(c.power().pop(), false);
});

test('late finish crossing inside the grace turns MT back into finished', () => {
  const b = REACH.Running();
  b.wait(120.05);
  assert.equal(b.state(), 'MaxTime');
  b.wait(0.3);
  b.cross('finish', 119.98);
  assert.equal(b.state(), 'Finished');
  assert.deepEqual([b.result().status, b.result().measuredUs], ['ok', 119980000]);
  assert.ok(b.result().flags.includes('lateFinish'));
  const a = b.host.audits.pop();
  assert.deepEqual([a.action, a.by, a.before.status, a.after.status], ['lateFinish', 'System', 'MT', 'ok']);
});

test('late finish crossing after the grace stays MT', () => {
  const b = REACH.Running();
  b.wait(120.05);
  b.wait(0.6);
  b.cross('finish', 119.98);
  assert.equal(b.state(), 'MaxTime');
  assert.equal(b.result().status, 'MT');
  assert.equal(b.desk.crossings().pop().verdict, 'late', 'kept raw');
});

test('board maxCut and engine timer: the first wins, the second is logged', () => {
  const b = REACH.Running();
  b.now = b.zero + 120 * SEC;
  b.desk.status({ kind: 'maxCut', tUs: b.now - 100, source: 'board:A' });
  assert.equal(b.state(), 'MaxTime');
  assert.equal(b.run().attempts[0].cut.by, 'board');
  b.wait(0.1);
  assert.deepEqual(b.desk.data.log.map((l: Any) => l.source), ['timer']); // prettier-ignore
  assert.equal(b.result().measuredUs, 120000000);
  const c = REACH.Running();
  c.wait(120.01);
  assert.equal(c.run().attempts[0].cut.by, 'timer');
  c.desk.status({ kind: 'maxCut', tUs: c.now, source: 'board:A' });
  assert.deepEqual(c.desk.data.log.map((l: Any) => [l.kind, l.state]), [['maxCut', 'MaxTime']]); // prettier-ignore
  assert.equal(c.run().attempts[0].cut.by, 'timer');
});

test('maxCut after a finish is ignored', () => {
  const b = REACH.Finished();
  b.desk.status({ kind: 'maxCut', tUs: b.zero + 120 * SEC, source: 'board:A' });
  assert.equal(b.state(), 'Finished');
  assert.equal(b.result().status, 'ok');
  assert.equal(b.desk.data.log.length, 1);
});

test('atMaxTime dnf gives DNF', () => {
  const b = REACH.Running({ run: { atMaxTime: 'dnf' } });
  b.wait(121);
  assert.equal(b.state(), 'DNF');
  assert.deepEqual([b.result().status, b.result().shownUs], ['DNF', null]);
});

test('breakdown gives max time', () => {
  // DATA: car 9 Eva de Boer on Stage 3
  const b = bench({ stage: 3, type: 'crossover', laps: 2, lightsBy: 'board' }).go('e9');
  b.wait(40);
  b.ok('breakdown', { reason: 'broken guide' });
  assert.equal(b.state(), 'MaxTime');
  const o = b.result('e9');
  assert.deepEqual([o.status, o.shownUs, o.reason], ['MT', 120000000, 'breakdown']);
  b.cross('lap', 50, { lane: 2 });
  assert.equal(b.state(), 'MaxTime', 'what comes after it does not count');
  // also from the line, before the start
  const c = REACH.Ready();
  c.ok('breakdown');
  assert.equal(c.result().status, 'MT');
  const e = REACH.Countdown();
  e.ok('breakdown');
  assert.equal(e.sent('abortCountdown').length, 1);
});

test('breakdown with the dnf rule', () => {
  const b = REACH.Running({ run: { breakdown: 'dnf' } });
  b.ok('breakdown');
  assert.equal(b.state(), 'DNF');
  assert.equal(b.result().status, 'DNF');
});

test('the Director can stop a run as DNF, with a reason', () => {
  assert.match(REACH.Running().cmd('dnf', { reason: 'x' }).error, /Director/);
  assert.match(REACH.Running().cmd('dnf', {}, 'Director').error, /reason/);
  assert.equal(REACH.DNF().result().status, 'DNF');
});

test('restart refused at 0 allowed, allowed at 1 with a reason, old attempt kept', () => {
  const b = REACH.Running();
  assert.match(b.cmd('restart', { reason: 'marshal in the way' }).error, /no restarts/);
  const c = REACH.MaxTime({ run: { restartsAllowed: 1 } });
  assert.equal(c.cmd('restart').error, 'Give a reason.');
  c.ok('restart', { reason: 'marshal in the way' }, 'Director');
  assert.equal(c.state(), 'Ready');
  assert.deepEqual([c.run().attempts[0].end, c.result().status], ['restarted', null]);
  const a = c.host.audits.pop();
  assert.deepEqual([a.action, a.by, a.reason], ['restart', 'Director', 'marshal in the way']);
  c.ok('start');
  c.green();
  assert.match(c.cmd('restart', { reason: 'again' }).error, /has had its restart/);
  c.cross('finish', 26);
  assert.deepEqual([c.result().measuredUs, c.run().attempts.length], [26000000, 2]);
});

test('marshal stop: power off; continue keeps the clock; rerun voids; breakdown gives MT', () => {
  const held = () => {
    const b = REACH.Running();
    b.cross('start', 0.2);
    b.cross('marshal', 10);
    return b;
  };
  const b = held();
  assert.deepEqual([b.state(), b.desk.data.held, b.power().pop()], ['Running', true, false]);
  assert.equal(b.sent('marshalAck').length, 1);
  assert.ok(b.kinds().includes('marshalStop'));
  b.wait(8);
  b.ok('continueRun');
  assert.deepEqual([b.desk.data.held, b.power().pop()], [false, true]);
  b.cross('finish', 40);
  assert.equal(b.result().measuredUs, 40000000, 'the clock never stopped');
  const c = held();
  c.ok('rerun', { reason: 'car hit by another' }, 'Director');
  assert.deepEqual([c.state(), c.run().attempts[0].end, c.result().status], ['Void', 'void', null]);
  const e = held();
  e.ok('breakdown');
  assert.equal(e.result().status, 'MT');
  const m = REACH.Running({ run: { marshalButton: 'maxTime' } });
  m.cross('marshal', 10);
  assert.deepEqual([m.state(), m.result().reason], ['MaxTime', 'marshal']);
  const i = REACH.Running({ run: { marshalButton: 'ignore' } });
  i.cross('marshal', 10);
  assert.deepEqual([i.state(), i.desk.data.held, i.sent('marshalAck').length], ['Running', false, 1]);
});

test('power commands per power.mode and cutAt', () => {
  // the power as it was at: called, ready, countdown, running, finished, accepted
  const seen = (power: object, stage: Any = CLIMB) => {
    const b = bench(stage, { run: { power, practice: { mode: 'none' } } }),
      p: (boolean | null)[] = [],
      look = () => p.push(b.desk.data.power);
    b.ok('call', { entryId: 'e7' });
    look();
    b.ok('arm');
    look();
    if (stage === CLIMB) b.ok('start');
    else b.zero = b.now + SEC;
    look();
    if (stage === CLIMB) b.green();
    else b.cross('lap', 0);
    look();
    if (stage === CLIMB) b.cross('finish', 26);
    else for (const t of [12, 24, 36, 48]) b.cross('lap', t);
    look();
    b.ok('accept');
    look();
    return p.map(x => (x ? 1 : 0)).join('');
  };
  assert.equal(seen({ mode: 'countdown' }), '001100');
  assert.equal(seen({ mode: 'green' }), '000100');
  assert.equal(seen({ mode: 'always' }), '111101');
  assert.equal(seen({ mode: 'countdown', cutAt: 'maxOnly' }), '001110');
  assert.equal(seen({ mode: 'countdown' }, SNOW), '011100', 'a flying start needs power before it');
  const j = REACH.JumpStart({ run: { power: { cutOnJump: false } } });
  assert.equal(j.desk.data.power, true);
  const off = REACH.Ready({ run: { power: { boardMaxCut: false } } });
  assert.equal(off.sent('arm')[0].maxCutUs, null);
});

test('flying start: armed, the first crossing starts the clock', () => {
  const b = bench(SNOW);
  b.ok('call', { entryId: 'e12' });
  b.ok('arm');
  assert.match(b.cmd('start').error, /first crossing/);
  b.zero = b.now + 2 * SEC;
  b.cross('lap', 0);
  assert.equal(b.state(), 'Running');
  for (const t of [12.1, 23.96, 36.1, 48.21]) b.cross('lap', t);
  assert.deepEqual([b.state(), b.result('e12').measuredUs], ['Finished', 48210000]);
  // called off before the car came round: no attempt
  const c = bench(SNOW);
  c.ok('call', { entryId: 'e12' });
  c.ok('arm');
  c.ok('abort');
  assert.deepEqual([c.state(), c.run('e12').attempts.length, c.desk.data.power], ['CarCalled', 0, false]);
});

test('start on track power: from the board, else from the command', () => {
  const rules = { run: { startType: 'power' } };
  const b = bench(CLIMB, rules).go();
  assert.equal(b.state(), 'Running');
  const t = b.now;
  b.desk.status({ kind: 'powerOn', tUs: t + 3000, source: 'board:A' });
  b.zero = t;
  b.cross('finish', 26);
  assert.equal(b.result().measuredUs, 25997000);
  const c = bench(CLIMB, rules).go();
  c.zero = c.now;
  c.cross('finish', 26);
  assert.equal(c.result().measuredUs, 26000000);
});

test('beam held warning in Ready', () => {
  const b = REACH.Ready();
  b.cross('start', b.now / SEC + 1);
  assert.deepEqual([b.state(), b.kinds().pop()], ['Ready', 'beamHeld']);
  assert.equal(b.run().attempts.length, 0);
});

test('stray crossings while idle stay out of runs', () => {
  for (const s of ['Idle', 'CarCalled', 'Closed', 'Void']) {
    const b = REACH[s](),
      runs = JSON.stringify([...b.host.records]);
    b.cross('finish', b.now / SEC + 1);
    assert.equal(b.state(), s);
    assert.equal(b.desk.data.stray.length, 1);
    assert.equal(JSON.stringify([...b.host.records]), runs);
  }
});

test('typed time marks M', () => {
  // DATA: car 14 Mila Bos on Stage 2: split 2 missed the car and the board never closed the run
  const b = bench(CLIMB).go('e14');
  b.cross('start', 0.2);
  b.cross('split1', 8.8);
  b.wait(40);
  assert.equal(b.cmd('typeTime', { us: 27100000, from: 'stopwatch' }).error, 'Give a reason.');
  assert.equal(b.cmd('typeTime', { reason: 'x' }).error, 'Give a time.');
  b.ok('typeTime', { us: 27100000, from: 'stopwatch', reason: 'split 2 beam missed; stopwatch' }, 'Director');
  assert.equal(b.state(), 'Finished');
  const o = b.result('e14');
  assert.deepEqual([o.status, o.shownUs, o.marks.M], ['ok', 27100000, true]);
  const a = b.host.audits.pop();
  assert.deepEqual(
    [a.action, a.before.stageShown, a.after.stageShown, a.reason],
    ['typeTime', null, '27.10', 'split 2 beam missed; stopwatch']
  );
  b.cross('finish', 60);
  assert.equal(b.state(), 'Finished', 'a crossing after it changes nothing');
  assert.equal(b.result('e14').shownUs, 27100000);
  // from a car that was only called, after max time, and over the max time
  const c = REACH.CarCalled();
  c.ok('typeTime', { us: 26000000, from: 'timeCard', reason: 'no hardware' });
  assert.equal(c.result().shownUs, 26000000);
  const m = REACH.MaxTime();
  m.ok('typeTime', { us: 99000000, from: 'video', reason: 'finish beam' });
  assert.deepEqual([m.state(), m.result().status, m.result().shownUs], ['Finished', 'ok', 99000000]);
  const over = REACH.CarCalled();
  over.ok('typeTime', { us: 130000000, from: 'stopwatch', reason: 'x' });
  assert.deepEqual([over.state(), over.result().status], ['MaxTime', 'MT']);
});

test('keyboard finish marks M, keyboard split does not', () => {
  const b = REACH.Running();
  b.cross('start', 0.2);
  b.key(8.4);
  b.cross('split2', 17.9);
  b.cross('finish', 26.3);
  assert.deepEqual([b.result().marks.M, b.result().splits], [false, [8400000, 17900000]]);
  const c = REACH.Running();
  for (const t of [8.4, 17.9, 26.3]) c.key(t);
  assert.deepEqual([c.state(), c.result().marks.M, c.result().shownUs], ['Finished', true, 26300000]);
  // the sensor's crossing comes in a little later: it wins, and the mark goes
  c.cross('finish', 26.31);
  assert.deepEqual([c.state(), c.result().marks.M, c.result().shownUs], ['Finished', false, 26310000]);
});

test('manual stop is the finish, marked M', () => {
  const b = REACH.Running();
  b.wait(27);
  b.ok('stop');
  assert.deepEqual([b.state(), b.result().marks.M, b.result().measuredUs], ['Finished', true, 27000000]);
});

test('call repeated after 90 s; late to the line offered after two repeats', () => {
  const b = REACH.CarCalled();
  assert.match(b.cmd('lateToLine').error, /often enough/);
  b.wait(89);
  assert.deepEqual(b.kinds(), ['called']);
  b.wait(1);
  assert.deepEqual([b.kinds(), b.desk.data.lateOffer], [['called', 'calledAgain'], false]);
  b.wait(90);
  assert.equal(b.desk.data.lateOffer, true);
  b.ok('lateToLine');
  b.ok('arm');
  b.ok('start');
  b.green();
  b.cross('finish', 26);
  assert.equal(b.result().shownUs, 36000000);
  const quiet = REACH.CarCalled({ run: { callRepeatSec: 0 } });
  quiet.wait(900);
  assert.deepEqual(quiet.kinds(), ['called']);
});

test('autoAccept accepts after N seconds', () => {
  const b = REACH.Finished({ run: { autoAcceptSec: 10 } });
  b.wait(9.9);
  assert.equal(b.state(), 'Finished');
  b.wait(0.1);
  assert.deepEqual([b.state(), b.result().accepted, b.host.audits.pop().by], ['Idle', true, 'System']);
});

test("skip keeps the car's turn", () => {
  const b = bench(CLIMB, {}, { order: ['e7', 'e1', 'e4'] });
  b.run('e7'); // (the solo host learns the stage)
  b.ok('next');
  assert.equal(b.desk.data.entryId, 'e7');
  b.ok('skip');
  assert.equal(b.state(), 'Idle');
  b.ok('next');
  assert.equal(b.desk.data.entryId, 'e1');
  b.ok('arm');
  b.ok('start');
  b.green();
  b.cross('finish', 26);
  b.ok('next');
  assert.deepEqual([b.state(), b.desk.data.entryId, b.result('e1').accepted], ['CarCalled', 'e7', true], 'next accepts first');
});

test('close refused while runs are missing; reopen logged', () => {
  const b = bench(CLIMB, {}, { host: { missing: () => ['e1', 'e2'] } });
  assert.equal(b.cmd('close').error, '2 cars have no result on this stage yet.');
  assert.equal(b.state(), 'Idle');
  b.ok('close', { force: true, reason: 'late' }, 'Director');
  assert.equal(b.state(), 'Closed');
  assert.equal(b.power().pop(), false);
  assert.deepEqual(b.host.audits.pop().after, { missing: ['e1', 'e2'] });
  b.ok('reopen', { reason: 'one more run' });
  assert.deepEqual([b.state(), b.host.audits.pop().action], ['Idle', 'reopen']);
  bench(CLIMB).ok('close');
});

test('marshal notes on the run, with their moment', () => {
  const b = REACH.Running();
  b.wait(12);
  b.ok('note', { kind: 'offTrack', text: 'hairpin' }, 'Marshal');
  assert.deepEqual(b.result().status, null);
  b.cross('finish', 26);
  b.ok('note', { kind: 'other', text: 'loose braid' });
  assert.deepEqual(b.result().notes.map((n: Any) => [n.kind, n.by, n.atUs]), [['offTrack', 'Marshal', 12000000], ['other', 'Desk', undefined]]); // prettier-ignore
  assert.match(b.cmd('note', { kind: 'gossip' }).error, /not known/);
});

test('a re-run from the finished desk and from an idle one', () => {
  const b = REACH.Void();
  assert.match(b.cmd('call', { entryId: 'e1' }).error, /re-run of another car/);
  b.ok('call');
  b.ok('arm');
  b.ok('start');
  b.green();
  b.cross('finish', 25);
  b.ok('accept');
  assert.deepEqual([b.result().marks.R, b.result().shownUs, b.run().attempts[0].end], [true, 25000000, 'void']);
  assert.equal(b.cmd('rerun', { reason: 'x' }).error, 'Which car?');
  b.ok('rerun', { entryId: 'e7', reason: 'power relay' }, 'Director');
  assert.deepEqual([b.state(), b.desk.data.entryId, b.result().status], ['Void', 'e7', null]);
});

test('a late crossing that undoes the finish puts the car back on its run', () => {
  // two laps from the keyboard and one stray pulse: the ghost filter needs the crossing that came in last
  const b = bench(LOOP).go();
  for (const t of [0.2, 14, 28]) b.cross('lap', t);
  b.key(29.5); // (a key press too early: lap 3 is not over; ghost)
  assert.equal(b.state(), 'Running');
  b.key(40);
  assert.equal(b.state(), 'Finished');
  b.cross('lap', 40.6); // the sensor saw it later
  assert.deepEqual([b.state(), b.result().measuredUs, b.result().marks.M], ['Finished', 40600000, false]);
});

test('hall stop: no power, a countdown is called off, a running car is held', () => {
  const b = REACH.Countdown();
  const r = b.desk.hallStop(b.ctx('Director'));
  assert.equal(b.state(), 'Ready');
  assert.ok(r.out.some((c: Any) => c.cmd === 'abortCountdown') && r.out.some((c: Any) => c.cmd === 'power' && !c.on));
  const c = REACH.Running();
  c.desk.hallStop(c.ctx('Director'));
  assert.deepEqual([c.state(), c.desk.data.held, c.desk.data.power], ['Running', true, false]);
  c.ok('continueRun');
  assert.equal(c.desk.data.power, true);
});

test('undoKey: the last press of the key does not count any more, a crossing of a sensor stays', () => {
  const b = REACH.Running();
  assert.match(b.cmd('undoKey').error, /no key press/);
  // (the three points of the climb by the key; the last press was too early)
  b.key(8);
  b.key(17);
  b.key(20);
  assert.equal(b.state(), 'Finished');
  assert.ok(b.desk.view(b.now).commands.includes('undoKey'));
  b.ok('undoKey');
  assert.equal(b.state(), 'Running');
  b.key(26);
  assert.equal(b.state(), 'Finished');
  const id = b.desk.data.entryId;
  assert.equal(b.result(id).measuredUs, 26 * SEC);
  assert.deepEqual(b.desk.crossings().map((c: Any) => c.verdict), ['split', 'split', 'undone', 'finish']); // prettier-ignore
  // the press that started a flying start: the car is waited for again
  const f = bench(SNOW);
  f.ok('call', { entryId: 'e12' });
  f.ok('arm');
  f.zero = f.now;
  f.key(3);
  assert.equal(f.state(), 'Running');
  f.ok('undoKey');
  assert.equal(f.state(), 'Ready');
  f.cross('lap', 5);
  assert.equal(f.state(), 'Running');
  assert.match(f.cmd('undoKey').error, /no key press/, 'a sensor saw the car after it');
});

test('the view says what can be done now', () => {
  assert.deepEqual(REACH.Idle().desk.view(0).commands, ['call', 'rerun', 'next', 'close']);
  assert.deepEqual(REACH.Finished().desk.view(0).commands, ['accept', 'rerun', 'next', 'note', 'typeTime']);
  const v = REACH.Countdown();
  assert.equal(v.desk.view(v.now + 1.5 * SEC).lights.reds, 2);
});

test('an imaginary car of a virtual Rally board: the run is marked, whatever its source is called; a re-run by a real car is not', () => {
  const b = bench();
  b.ok('call', { entryId: 'e7' });
  b.ok('arm');
  b.ok('start');
  b.green();
  b.cross('start', 0.3, { sim: true });
  b.cross('finish', 20, { sim: true });
  assert.deepEqual([b.result().status, b.result().sim], ['ok', true]);
  assert.ok(b.run().attempts[0].raw.every((c: Any) => c.source === 'board:A' && !('sim' in c)));
  b.ok('rerun', { reason: 'now a real one' }, 'Director');
  b.ok('call', { entryId: 'e7' });
  b.ok('arm');
  b.ok('start');
  b.green();
  b.cross('start', 0.3);
  b.cross('finish', 21);
  assert.deepEqual([b.result().status, b.result().sim], ['ok', undefined]);
});

// ---- a late start, or a start beam that missed the car ----
const FROM_GREEN = { run: { practice: { mode: 'none' } } };
test('late start: "It was a lap" counts from the green at once, also while the car still drives', () => {
  const b = bench(LOOP, FROM_GREEN).go();
  b.notices.length = 0;
  b.cross('lap', 12.3);
  assert.deepEqual(b.kinds(), ['lateStart']);
  assert.equal(b.desk.view(b.now).lap, 1);
  assert.ok(b.desk.view(b.now).commands.includes('startWas'));
  assert.match(b.cmd('startWas').error, /late start, or a lap/);
  b.ok('startWas', { was: 'lap' }, 'Director');
  const t = b.desk.view(b.now).timing;
  assert.deepEqual([b.desk.view(b.now).lap, t.laps.map((l: Any) => l.us), t.flags], [2, [12300000], ['noDeparture']]);
  assert.match(b.cmd('startWas', { was: 'lap' }).error, /already/);
  b.cross('lap', 24.1);
  b.cross('lap', 36.2);
  assert.equal(b.state(), 'Finished');
  const o = b.result();
  // by hand: 12.3 + 11.8 + 12.1 = 36.2
  assert.deepEqual(
    [o.status, o.measuredUs, b.run().attempts[0].timing.laps.map((l: Any) => l.us)],
    ['ok', 36200000, [12300000, 11800000, 12100000]]
  );
  const line = b.host.audits.find((a: Any) => a.action === 'startWas');
  assert.deepEqual([line.by, /start beam missed/.test(line.reason)], ['Director', true]);
});
test('late start: without an answer the result stays as it was: one lap short, and the max time', () => {
  const b = bench(LOOP, FROM_GREEN).go();
  for (const t of [12.3, 24.1, 36.2]) b.cross('lap', t);
  assert.equal(b.state(), 'Running');
  b.wait(120);
  assert.deepEqual([b.state(), b.result().status, b.result().measuredUs], ['MaxTime', 'MT', 120000000]);
  assert.deepEqual(b.desk.view(b.now).timing.flags, ['lateStart'], 'the question is still there before accepting');
});
test('late start: said after the max time, the finish that was in time counts; said the other way the car drives on', () => {
  const b = bench(LOOP, FROM_GREEN).go();
  for (const t of [12.3, 24.1, 36.2]) b.cross('lap', t);
  b.wait(120);
  b.ok('startWas', { was: 'lap' });
  assert.deepEqual([b.state(), b.result().status, b.result().measuredUs], ['Finished', 'ok', 36200000]);
  // a mistake while the car still drives
  const c = bench(LOOP, FROM_GREEN).go();
  for (const t of [12.3, 24.1, 36.2]) c.cross('lap', t);
  c.ok('startWas', { was: 'lap' });
  assert.equal(c.state(), 'Finished');
  c.ok('startWas', { was: 'start' });
  assert.equal(c.state(), 'Running');
  c.cross('lap', 48.4);
  // by hand, from the green: 48.4, and its laps 24.1 − 0 (with the wait), 12.1, 12.2
  assert.deepEqual(
    [c.result().measuredUs, c.run().attempts[0].timing.laps.map((l: Any) => l.us)],
    [48400000, [24100000, 12100000, 12200000]]
  );
  assert.deepEqual(c.result().flags, []);
});
test('late start: after accepting it is a correction, which can be undone; a run without the question refuses it', () => {
  const b = bench(LOOP, FROM_GREEN).go();
  for (const t of [12.3, 24.1, 36.2]) b.cross('lap', t);
  b.wait(120);
  b.ok('accept');
  const who = { by: 'Director', wall: 1 },
    env = { cfg: b.cfg },
    say = (run: Any, value: string) => K.apply(run, { kind: 'recalculate', value, reason: 'saw it' }, who, env);
  const lap = say(b.run(), 'lap');
  assert.deepEqual([K.official(lap.run, b.cfg).status, K.official(lap.run, b.cfg).measuredUs], ['ok', 36200000]);
  const back = K.undo(lap.run, lap.correction.id, who, env).run;
  assert.deepEqual([K.official(back, b.cfg).status, back.attempts[0].timing.flags], ['MT', ['lateStart']]);
  const all = K.recalculateEvent([lap.run], () => b.cfg);
  assert.deepEqual([all.changes, K.official(all.runs[0], b.cfg).measuredUs], [[], 36200000]);
  const good = bench(LOOP, FROM_GREEN).go();
  for (const t of [0.2, 12.3, 24.1, 36.2]) good.cross('lap', t);
  assert.ok(!good.desk.view(good.now).commands.includes('startWas'));
  assert.match(good.cmd('startWas', { was: 'lap' }).error, /no late first crossing/);
  assert.match(say(good.run(), 'lap').error, /already/);
});
// ---- the same question after an early departure that did not stop the car (a penalty, or a note only) ----
// green at 0; early: how long before it the car crossed the line; then its crossings
function early(mode: string, before: number) {
  const b = bench(LOOP, { run: { jump: { mode } } });
  b.ok('call', { entryId: 'e15' });
  b.ok('arm');
  b.ok('start');
  b.now += SEC;
  b.desk.crossing({ role: 'lap', tUs: b.now, source: 'board:A' });
  b.green(before);
  b.notices.length = 0;
  return b;
}
test('early departure: put back and away 4 s after the green, "It was the start" counts all three laps; the penalty stays', () => {
  const b = early('penalty', 2);
  b.cross('lap', 4);
  assert.deepEqual([b.kinds(), b.desk.view(b.now).lap], [['lapAfterEarly'], 2], 'without an answer it is a lap, as before');
  assert.ok(b.desk.view(b.now).commands.includes('startWas'));
  assert.match(b.cmd('startWas').error, /the start, or a lap/);
  b.ok('startWas', { was: 'start' }, 'Director');
  assert.equal(b.desk.view(b.now).lap, 1);
  [15, 26].forEach(t => b.cross('lap', t));
  assert.equal(b.state(), 'Running');
  b.cross('lap', 37);
  // by hand: laps of 11 s after a start at 4 s: 4 + 3 x 11 = 37, and 5 s of penalty
  const o = b.result('e15');
  assert.deepEqual([b.state(), o.measuredUs, o.stageUs, o.penalties.length], ['Finished', 37 * SEC, 42 * SEC, 1]);
  const line = b.host.audits.find((a: Any) => a.action === 'startWas');
  assert.match(line.reason, /After the early start its next crossing was the start/);
});
test('early departure: without an answer the result stays as it was; said before accepting, the car drives its last lap', () => {
  const b = early('penalty', 2);
  [4, 15, 26].forEach(t => b.cross('lap', t));
  assert.deepEqual([b.state(), b.result('e15').measuredUs, b.result('e15').stageUs, b.result('e15').flags], ['Finished', 26 * SEC, 31 * SEC, ['lapAfterEarly']]); // prettier-ignore
  b.ok('startWas', { was: 'start' });
  assert.equal(b.state(), 'Running', 'one lap is still to be driven');
  b.cross('lap', 37);
  assert.deepEqual([b.state(), b.result('e15').measuredUs], ['Finished', 37 * SEC]);
  // and back again
  b.ok('startWas', { was: 'lap' });
  assert.deepEqual([b.result('e15').measuredUs, b.result('e15').flags], [26 * SEC, []]);
});
test('early departure: a short lap that counted as the start again can be said to be a lap on the desk', () => {
  // laps of 3.6 s, 2 s too early: over the line 1.6, 5.2 and 8.8 s after the green
  const b = early('penalty', 2);
  b.cross('lap', 1.6);
  assert.deepEqual([b.kinds(), b.desk.view(b.now).lap], [['startAfterEarly'], 1]);
  b.ok('startWas', { was: 'lap' });
  [5.2, 8.8].forEach(t => b.cross('lap', t));
  assert.deepEqual([b.state(), b.result('e15').measuredUs, b.result('e15').stageUs], ['Finished', 8.8 * SEC, 13.8 * SEC]);
});
test('early departure: only noted, the question is the same and costs nothing; an accepted run is corrected in its detail', () => {
  const b = early('ignore', 2);
  [4, 15, 26].forEach(t => b.cross('lap', t));
  assert.deepEqual([b.kinds()[0], b.result('e15').stageUs, b.result('e15').penalties], ['lapAfterEarly', 26 * SEC, []]);
  b.cross('lap', 37); // (the car drove on to its real finish)
  b.ok('accept');
  const who = { by: 'Director', wall: 1 },
    env = { cfg: b.cfg },
    said = K.apply(b.run('e15'), { kind: 'recalculate', value: 'start', reason: 'It was put back' }, who, env);
  assert.deepEqual([said.error, K.official(said.run, b.cfg).measuredUs], [undefined, 37 * SEC]);
  assert.equal(K.official(K.undo(said.run, said.correction.id, who, env).run, b.cfg).measuredUs, 26 * SEC);
  // the way it counts already can be said too: then the question is answered
  const lap = K.apply(b.run('e15'), { kind: 'recalculate', value: 'lap', reason: 'It drove on' }, who, env);
  assert.deepEqual([K.official(lap.run, b.cfg).measuredUs, K.official(lap.run, b.cfg).flags], [26 * SEC, []]);
});

test('early departure from point to point, clock from the departure: put back and away late, the desk asks from when its time runs', () => {
  const RULES = { run: { jump: { mode: 'penalty' }, standingClockFrom: 'departure' } };
  const start = (rules: object = RULES) => {
    const b = bench(CLIMB, rules);
    b.ok('call', { entryId: 'e7' });
    b.ok('arm');
    b.ok('start');
    b.now += SEC;
    b.desk.crossing({ role: 'start', tUs: b.now, source: 'board:A' });
    b.green(2);
    b.notices.length = 0;
    return b;
  };
  const rest = (b: Any) => ([['split1', 12], ['split2', 20], ['finish', 30]] as [string, number][]).forEach(([role, t]) => b.cross(role, t)); // prettier-ignore
  // by hand: green at 0, over the start again at 4 s, the finish at 30 s, and 5 s for the jump.
  // nobody says anything: from the green, 30 + 5 = 35, as it was; and the question stays
  const open = start();
  open.cross('start', 4);
  assert.deepEqual(open.kinds(), ['againAfterEarly']);
  assert.match(open.cmd('startWas').error, /its start, or not/);
  rest(open);
  assert.deepEqual([open.result().measuredUs, open.result().stageUs, open.result().flags], [30 * SEC, 35 * SEC, ['againAfterEarly']]);
  // it was its start: 30 - 4 = 26, and 26 + 5 = 31; the splits run from there too
  const yes = start();
  yes.cross('start', 4);
  yes.ok('startWas', { was: 'start' }, 'Director');
  rest(yes);
  assert.deepEqual([yes.result().measuredUs, yes.result().stageUs], [26 * SEC, 31 * SEC]);
  assert.deepEqual(yes.run().attempts[0].timing.splits.map((x: Any) => x.cumUs / SEC), [8, 16]); // prettier-ignore
  const line = yes.host.audits.find((a: Any) => a.action === 'startWas');
  assert.deepEqual([line.by, /that was its start, and its time runs from there/.test(line.reason)], ['Director', true]);
  // said the other way before accepting
  yes.ok('startWas', { was: 'lap' });
  assert.deepEqual([yes.result().measuredUs, yes.result().flags], [30 * SEC, []]);
  // after accepting: a correction with a reason, which can be undone
  open.ok('accept');
  const who = { by: 'Director', wall: 1 },
    env = { cfg: open.cfg },
    said = K.apply(open.run(), { kind: 'recalculate', value: 'start', reason: 'It was put back' }, who, env);
  assert.deepEqual([said.error, K.official(said.run, open.cfg).stageUs], [undefined, 31 * SEC]);
  assert.match(K.apply(open.run(), { kind: 'recalculate', value: 'start', reason: '' }, who, env).error, /reason/);
  assert.equal(K.official(K.undo(said.run, said.correction.id, who, env).run, open.cfg).stageUs, 35 * SEC);
  // with the clock from the green the answer would change nothing: not asked
  const green = start({ run: { jump: { mode: 'penalty' } } });
  green.cross('start', 4);
  assert.deepEqual([green.kinds(), green.desk.view(green.now).commands.includes('startWas')], [[], false]);
});
test('early departure while the board does not answer: the app counts down, and the question and its answer are the same', () => {
  for (const by of ['sensor', 'key'] as const) {
    const b = bench({ ...LOOP, lightsBy: 'board' }, { run: { jump: { mode: 'penalty' } } });
    b.ok('call', { entryId: 'e15' });
    b.ok('arm');
    b.ok('start', { onScreen: true });
    assert.equal(b.sent('countdown').length, 0, 'nothing is asked of the board');
    const a = () => b.run('e15').attempts.at(-1);
    b.wait(1);
    b.desk.crossing({ role: 'lap', tUs: b.now, source: 'board:A' });
    for (let i = 0; i < 300 && b.state() === 'Countdown'; i++) b.wait(0.1);
    assert.deepEqual([b.state(), a().onScreen, a().jump.ledTo], ['Running', true, 'penalty']);
    b.zero = a().greenUs; // (the green of the app, not of the board)
    const pass = (t: number) => (by === 'key' ? b.key(t) : b.cross('lap', t));
    b.notices.length = 0;
    pass(4);
    assert.deepEqual(b.kinds(), ['lapAfterEarly'], by);
    b.ok('startWas', { was: 'start' });
    [15, 26, 37].forEach(pass);
    // by hand: 4 + 3 x 11 = 37 s, and 5 s of penalty
    const o = b.result('e15');
    assert.deepEqual([b.state(), o.measuredUs, o.stageUs], ['Finished', 37 * SEC, 42 * SEC], by);
  }
});

test('late start: the practice laps of the car set the limit', () => {
  const b = bench(LOOP, {});
  b.ok('call', { entryId: 'e7' });
  b.ok('practice');
  b.zero = b.now;
  for (const t of [1, 10, 19.5]) b.cross('lap', t); // laps of 9 and 9.5 s: the limit is 6 s
  assert.equal(b.state(), 'Ready');
  b.ok('start');
  b.green();
  b.cross('lap', 4);
  assert.deepEqual([b.run().attempts[1].lapUs, b.run().attempts[1].timing.flags], [9000000, []]);
});
test('flying start: one lap short at the max time is said; from point to point the desk says that the start beam missed the car', () => {
  const b = bench(SNOW, FROM_GREEN).go();
  b.zero = b.now;
  for (const t of [9, 18, 27, 36]) b.cross('lap', t); // (four laps driven, the first crossing missed: three seen)
  b.wait(130);
  assert.deepEqual([b.state(), b.desk.view(b.now).timing.flags], ['MaxTime', ['lapShort']]);
  const c = bench({ ...CLIMB, lightsBy: 'none' }, { run: { ...FROM_GREEN.run, startType: 'flying' } }).go();
  c.zero = c.now;
  c.notices.length = 0;
  c.cross('split1', 8);
  c.cross('finish', 26);
  assert.deepEqual([c.state(), c.kinds()], ['Ready', ['startMissed']]);
});

test('a power the board switched off by itself: the desk shows it, and gives it back with the next step of a person', () => {
  const b = bench(CLIMB, { run: { power: { mode: 'always', cutAt: 'maxOnly' }, practice: { mode: 'none' }, autoAcceptSec: 5 } }),
    says = (kind: string) => b.desk.status({ kind, tUs: b.now, source: 'board:A' }),
    shows = () => b.desk.view(b.now).power;
  b.ok('call', { entryId: 'e7' });
  b.ok('arm');
  assert.equal(shows(), true);
  assert.deepEqual(says('powerOff').out, []);
  assert.equal(shows(), false);
  const r = b.ok('start');
  assert.deepEqual(r.out.map((c: Any) => [c.cmd, c.on]).filter((c: Any) => c[0] === 'power'), [['power', true]]); // prettier-ignore
  assert.equal(shows(), true);
  // off and on again by the board side: nothing to send
  says('powerOff');
  says('powerOn');
  b.green();
  assert.equal(b.power().length, 2);
  // (the desk that accepts a time by itself switches nothing on)
  b.ok('stop');
  says('powerOff');
  b.wait(10);
  assert.deepEqual([b.state(), shows()], ['Idle', false]);
  b.ok('call', { entryId: 'e8' });
  assert.equal(shows(), true, 'the next car has power');
});

test('a marshal press during the start lights stops the start, whatever the rulebook does with a run', () => {
  for (const marshalButton of ['askDirector', 'maxTime'])
    for (const mode of ['countdown', 'always']) {
      const b = REACH.Countdown({ run: { marshalButton, power: { mode } } });
      b.cross('marshal', b.now / SEC + 1);
      assert.deepEqual([b.state(), b.desk.data.held, b.run().attempts[0].end, b.result().status], ['Ready', false, 'aborted', null]);
      assert.equal(b.sent('abortCountdown').length, 1);
      const n = b.notices.filter((x: Any) => x.kind === 'marshalStop');
      assert.deepEqual([n.length, n[0].stopped], [1, 'start']);
      assert.equal(b.power().pop(), false, 'no power until the next start');
      b.wait(20);
      assert.ok(!b.kinds().includes('noGreen'));
      b.ok('start');
      assert.deepEqual([b.state(), b.power().pop()], ['Countdown', true]);
    }
  const i = REACH.Countdown({ run: { marshalButton: 'ignore' } });
  i.cross('marshal', i.now / SEC + 1);
  assert.equal(i.state(), 'Countdown');
});

test('a marshal press in practice takes the power off and says so; the practice itself goes on', () => {
  const b = REACH.Practice();
  b.cross('marshal', b.now / SEC + 1);
  assert.deepEqual([b.state(), b.power().pop()], ['Practice', false]);
  assert.equal(b.notices.find((x: Any) => x.kind === 'marshalStop').stopped, 'practice');
  b.ok('endPractice');
  b.ok('start');
  assert.equal(b.power().pop(), true);
  const i = REACH.Practice({ run: { marshalButton: 'ignore' } });
  i.cross('marshal', i.now / SEC + 1);
  assert.deepEqual([i.power().pop(), i.kinds().includes('marshalStop')], [true, false]);
});
