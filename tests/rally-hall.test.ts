// SlotForge Rally engine: the hall (renderer/rally/hall.ts): every stage at once, who may be called, corrections, undo, snapshot. The event is DATA.md's.
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const H = require('../renderer/rally/hall.js'),
  RE = require('../renderer/rally/event.js'),
  W = require('./fixtures/rally/winter-event.ts');
type Any = any; // the engine's records as the test reads them
const SEC = 1000000;

function bench(change: (e: Any) => Any = e => e, rulebook: object | null = null) {
  const start = W.at('19:00');
  const event = change({
    ...W.event('now'),
    state: 'checkin',
    slot: 0,
    stages: W.STAGES.map((s: Any) => ({ ...s, lightsBy: s.stage === 4 ? 'none' : 'board' }))
  });
  const b: Any = { hall: H.create({ event, rulebook, nowUs: 0, wall: start }), now: 0, notices: [], out: [] };
  const keep = (r: Any) => {
    b.notices.push(...r.notices);
    b.out.push(...r.out);
    return r;
  };
  b.ctx = (by = 'Desk') => ({ nowUs: b.now, wall: start + b.now / 1000, by });
  b.cmd = (stage: number, name: string, args: object = {}, by = 'Desk') => keep(b.hall.command(stage, name, args, b.ctx(by)));
  b.ok = (stage: number, name: string, args: object = {}, by = 'Desk') => {
    const r = b.cmd(stage, name, args, by);
    assert.equal(r.error, undefined, `stage ${stage} ${name}: ${r.error}`);
    return r;
  };
  b.wait = (sec: number) => {
    b.now += Math.round(sec * SEC);
    return keep(b.hall.tick(b.now));
  };
  b.cross = (stage: number, role: string, tUs: number, more: object = {}) => {
    b.now = Math.max(b.now, tUs);
    return keep(b.hall.crossing({ stage, role, tUs, source: 'board:A', ...more }));
  };
  b.green = (stage: number) => keep(b.hall.status({ stage, kind: 'green', tUs: b.now, source: 'board:A' }));
  b.state = (stage: number) => b.hall.desk(stage).data.state;
  b.result = (id: string) => b.hall.results().find((r: Any) => r.runId === id);
  // a whole run on stage 1 or 2, accepted
  b.run = (stage: number, id: string, sec: number, args: object = {}, by = 'Desk') => {
    b.ok(stage, 'call', { entryId: id, ...args }, by);
    b.ok(stage, 'arm');
    if (stage !== 4) {
      b.ok(stage, 'start');
      b.now += 5 * SEC;
      b.green(stage);
    }
    const z = b.now;
    if (stage === 2 || stage === 5) b.cross(stage, 'finish', z + sec * SEC);
    else if (stage === 1) for (const k of [0, 1, 2, 3]) b.cross(1, 'lap', z + (k ? (k * sec * SEC) / 3 : 200000));
    else for (const k of [0, 1, 2, 3, 4]) b.cross(4, 'lap', z + 1000 + Math.round((k * sec * SEC) / 4));
    b.ok(stage, 'accept');
  };
  return b;
}

test('two stages run at the same time without touching each other', () => {
  const b = bench();
  // group D on Stage 4 (flying), group C on Stage 2
  b.ok(4, 'call', { entryId: 'e19' });
  b.ok(4, 'arm');
  b.ok(2, 'call', { entryId: 'e11' });
  b.ok(2, 'arm');
  b.cross(4, 'lap', 2 * SEC);
  b.ok(2, 'start');
  assert.deepEqual([b.state(4), b.state(2)], ['Running', 'Countdown']);
  b.cross(4, 'lap', 14 * SEC);
  b.green(2);
  const before = JSON.stringify(b.hall.desk(4).data);
  b.cross(2, 'start', 14.2 * SEC);
  b.cross(2, 'split1', 22 * SEC);
  assert.equal(JSON.stringify(b.hall.desk(4).data), before, 'a crossing for stage 2 never changes stage 4');
  b.cross(4, 'lap', 26 * SEC);
  b.cross(2, 'split2', 32 * SEC);
  b.cross(4, 'lap', 38 * SEC);
  const r = b.cross(2, 'finish', 40.58 * SEC);
  assert.deepEqual([b.state(2), b.state(4)], ['Finished', 'Running']);
  assert.ok(
    r.out.every((c: Any) => c.stage === 2),
    'only stage 2 hears about it'
  );
  assert.deepEqual(r.changed, { stages: [2], runs: ['e11@2'] });
  b.cross(4, 'lap', 50.58 * SEC);
  assert.deepEqual([b.result('e11@2').measuredUs, b.result('e19@4').measuredUs], [26580000, 48580000]);
});

test('crossing for a stage with no desk is refused', () => {
  const b = bench(),
    before = JSON.stringify(b.hall.snapshot());
  assert.equal(b.cross(9, 'lap', SEC).error, 'There is no stage 9 in this event.');
  assert.match(b.hall.status({ stage: 0, kind: 'green', tUs: 1, source: 'x' }).error, /no stage 0/);
  assert.match(b.cmd(6, 'call', { entryId: 'e1' }).error, /no stage 6/);
  assert.equal(JSON.stringify(b.hall.snapshot()), before);
});

test('shared car cannot be on two desks', () => {
  // cars 14 Mila Bos and 18 Fleur Kok drive one Mini Cooper S
  const b = bench();
  b.ok(2, 'call', { entryId: 'e14' });
  assert.equal(b.cmd(1, 'call', { entryId: 'e18', override: true }, 'Director').error, 'The car is on stage 2 now, as car 14.');
  assert.equal(b.cmd(1, 'call', { entryId: 'e14', override: true }, 'Director').error, 'Car 14 is on stage 2 now.');
  assert.equal(b.state(1), 'Idle');
  b.ok(2, 'skip');
  b.ok(1, 'call', { entryId: 'e18', override: true }, 'Director');
});

test('hall stop powers off every stage', () => {
  const b = bench();
  b.ok(1, 'call', { entryId: 'e7' });
  b.ok(1, 'arm');
  b.ok(1, 'start');
  b.ok(4, 'call', { entryId: 'e19' });
  b.ok(4, 'arm');
  b.cross(4, 'lap', SEC);
  const r = b.hall.hallStop(b.ctx('Director'));
  for (const stage of [1, 2, 3, 4, 5]) {
    const power = r.out.filter((c: Any) => c.cmd === 'power' && c.stage === stage).pop();
    assert.equal(power?.on, false, 'stage ' + stage);
  }
  assert.ok(r.out.some((c: Any) => c.cmd === 'abortCountdown' && c.stage === 1));
  assert.deepEqual([b.state(1), b.state(4), b.hall.desk(4).data.held], ['Ready', 'Running', true]);
});

test('tick fires due timers in time order across stages', () => {
  const b = bench();
  b.ok(1, 'call', { entryId: 'e7' });
  b.now = 10 * SEC;
  b.ok(4, 'call', { entryId: 'e19' });
  b.ok(4, 'arm');
  b.cross(4, 'lap', 20 * SEC); // its max time warning is due at 120 s, its max time at 140 s
  b.now = 30 * SEC;
  b.ok(2, 'call', { entryId: 'e11' }); // called again at 120 s and 210 s
  b.notices.length = 0;
  assert.equal(b.hall.nextDue(), 90 * SEC);
  b.now = 215 * SEC;
  const r = b.hall.tick(b.now);
  assert.deepEqual(
    r.notices.filter((n: Any) => n.kind !== 'slotLate').map((n: Any) => [n.kind, n.stage]),
    [['calledAgain', 1], ['calledAgain', 2], ['maxTimeWarning', 4], ['maxTime', 4], ['calledAgain', 1], ['calledAgain', 2]] // prettier-ignore
  );
});

test('snapshot and restore mid-run continue identically', () => {
  const a = bench();
  a.run(1, 'e7', 42.31);
  a.ok(1, 'call', { entryId: 'e1' });
  a.ok(1, 'arm');
  a.ok(1, 'start');
  a.ok(4, 'call', { entryId: 'e19' });
  a.ok(4, 'arm');
  a.cross(4, 'lap', a.now + SEC);
  a.cross(4, 'lap', a.now + 12 * SEC);
  const b: Any = bench();
  b.hall = H.restore(JSON.stringify(a.hall.snapshot()), a.now);
  b.now = a.now;
  assert.deepEqual(b.hall.snapshot(), a.hall.snapshot());
  const zero = a.now;
  for (const x of [a, b]) {
    x.green(1);
    x.wait(3);
    x.cross(4, 'lap', zero + 12 * SEC);
    x.cross(1, 'lap', zero + 100000);
    for (const k of [1, 2, 3]) x.cross(1, 'lap', zero + k * 14 * SEC);
    x.cross(4, 'lap', zero + 24 * SEC);
    x.cross(4, 'lap', zero + 36.5 * SEC);
    x.ok(1, 'next');
    x.wait(200);
  }
  assert.deepEqual(b.hall.snapshot(), a.hall.snapshot());
  assert.deepEqual(b.hall.view(b.now), a.hall.view(a.now));
  assert.equal(a.result('e19@4').status, 'ok');
});

test('who may be called: check-in, the rotation and the Director', () => {
  const b = bench(e => ({ ...e, entries: e.entries.map((x: Any) => (x.no === 3 ? { ...x, checkIn: 'notYet' } : x)) }));
  assert.equal(b.cmd(1, 'call', { entryId: 'e3' }).error, 'Car 3 is not checked in.');
  assert.match(b.cmd(1, 'call', { entryId: 'e5' }).error, /Group A is on stage 1 now/);
  assert.match(b.cmd(1, 'call', { entryId: 'e5', override: true }).error, /Group A/, 'only the Director can');
  b.ok(1, 'call', { entryId: 'e5', override: true, reason: 'group A is late' }, 'Director');
  const a = b.hall.audit().find((x: Any) => x.action === 'override');
  assert.deepEqual([a.by, a.entryId, a.reason], ['Director', 'e5', 'group A is late']);
  assert.match(b.cmd(3, 'call', { entryId: 'e99' }).error, /not in the event/);
});

test('a car the Director sends ahead does not move its whole group on', () => {
  const b = bench();
  b.run(2, 'e7', 26, { override: true, reason: 'has to leave early' }, 'Director');
  assert.equal(b.result('e7@2').ahead, true);
  b.ok(1, 'call', { entryId: 'e1' });
  assert.equal(b.state(1), 'CarCalled', 'group A is still on stage 1');
});

test('how late a group is, also with an app clock that counts from 1970', () => {
  const start = W.at('19:00'),
    b = bench(),
    late = (us: number) => {
      const hall = H.create({
        event: { ...b.hall.event(), state: 'running', slot: 1, startWall: start },
        rulebook: null,
        nowUs: us,
        wall: start
      });
      return hall.late(start + 40 * 60000).filter((l: Any) => l.lateMin > 0).length;
    };
  assert.ok(late(0) > 0);
  assert.equal(late(start * 1000), late(0));
});

test('scrutineering blocks a call until the Director lets the car start, logged', () => {
  const b = bench(e => ({ ...e, entries: e.entries.map((x: Any) => (x.no === 9 ? { ...x, scrut: x.scrut.slice(0, 1) } : x)) }));
  assert.equal(b.cmd(3, 'call', { entryId: 'e9' }).error, 'Car 9 failed scrutineering.');
  assert.equal(b.cmd(3, 'call', { entryId: 'e9', override: true }, 'Director').error, 'Give a reason.');
  b.ok(3, 'call', { entryId: 'e9', override: true, reason: 'narrow wheels fitted' }, 'Director');
  assert.ok(b.hall.audit().some((a: Any) => a.action === 'letStart' && a.reason === 'narrow wheels fitted'));
});

test('the first call starts the event; the last result makes it provisional', () => {
  const two = (e: Any) => ({
    ...e,
    stages: e.stages.slice(0, 1),
    groups: [e.groups[0]],
    entries: e.entries.filter((x: Any) => [7, 1].includes(x.no)),
    rotation: { ...e.rotation, slots: 1, stages: [1], groups: ['A'], cells: [{ A: 1 }] }
  });
  const b = bench(two);
  assert.equal(b.hall.event().state, 'checkin');
  b.run(1, 'e7', 42.31);
  assert.deepEqual([b.hall.event().state, b.hall.event().slot], ['running', 1]);
  b.run(1, 'e1', 42.95);
  assert.equal(b.hall.event().state, 'provisional');
  assert.ok(b.hall.event().provisionalAt > W.at('19:00'));
  assert.match(b.hall.publish(b.ctx('Director')).error, /protest time/);
  b.now += 11 * 60 * SEC;
  assert.equal(b.hall.publish(b.ctx('Director')).error, undefined);
  assert.equal(b.hall.event().state, 'final');
  // locked: no correction and no re-run until it is unlocked
  assert.match(b.hall.correct('e7@1', { kind: 'penalty', value: { sec: 5 }, reason: 'x' }, b.ctx('Director')).error, /Unlock/);
  assert.match(b.cmd(1, 'rerun', { entryId: 'e7', reason: 'x' }).error, /Unlock/);
  assert.equal(b.hall.unlock('', b.ctx('Director')).error, 'Give a reason.');
  b.hall.unlock('wrong penalty', b.ctx('Director'));
  assert.ok(b.hall.audit().some((a: Any) => a.action === 'unlock' && a.reason === 'wrong penalty'));
  assert.equal(b.hall.correct('e7@1', { kind: 'penalty', value: { sec: 5 }, reason: 'x' }, b.ctx('Director')).error, undefined);
  b.ok(1, 'rerun', { entryId: 'e7', reason: 'beam miss' }, 'Director');
  assert.equal(b.hall.event().state, 'running', 'a run is missing again');
});

test('the run order: next, skip, and what is left', () => {
  const b = bench(e => ({ ...e, runOrders: { '1@1': ['e7', 'e1', 'e4', 'e12', 'e3', 'e2', 'e13'] } }));
  assert.deepEqual(b.hall.view(0).desks[0].next, ['e7', 'e1']);
  b.ok(1, 'next');
  assert.equal(b.hall.desk(1).data.entryId, 'e7');
  assert.deepEqual(b.hall.view(0).desks[0].next, ['e1', 'e4'], 'the car on the stage is not next');
  b.ok(1, 'skip');
  assert.deepEqual(b.hall.view(0).desks[0].next, ['e1', 'e7'], 'it keeps its turn, after the next car');
  assert.equal(b.cmd(1, 'close').error, '22 cars have no result on this stage yet.');
});

test('corrections and undo through the hall', () => {
  // DATA: car 18, the +5 s of a jump start taken away; car 14, a typed time
  const b = bench();
  b.run(2, 'e11', 26.58);
  const p = b.hall.correct(
    'e11@2',
    { kind: 'penalty', value: { sec: 5, label: 'Course cutting' }, reason: 'cut the hairpin' },
    b.ctx('Director')
  );
  assert.deepEqual(p.changed, { stages: [2], runs: ['e11@2'] });
  assert.equal(b.result('e11@2').shownUs, 31580000);
  b.hall.correct('e11@2', { kind: 'editTime', value: { us: 27000000 }, reason: 'video' }, b.ctx('Director'));
  b.hall.undoLast(b.ctx('Director'));
  assert.equal(b.result('e11@2').shownUs, 31580000);
  b.hall.undoLast(b.ctx('Director'));
  assert.equal(b.result('e11@2').shownUs, 26580000, 'undo last skips what is already undone');
  const line = b.hall.audit().find((a: Any) => a.action === 'penalty');
  assert.ok(line.undoneBy);
  assert.match(b.hall.undo(line.id, b.ctx()).error, /already undone/);
  assert.match(b.hall.undo('a999', b.ctx()).error, /no such change/);
  assert.match(b.hall.correct('e99@2', { kind: 'accept' }, b.ctx()).error, /no such run/);
});

test('a void from the run detail puts the desk on a re-run', () => {
  const b = bench();
  b.run(2, 'e16', 26.7);
  b.hall.correct('e16@2', { kind: 'void', reason: 'beam miss' }, b.ctx('Director'));
  assert.deepEqual([b.state(2), b.hall.desk(2).data.entryId], ['Void', 'e16']);
  // taken back
  b.hall.undoLast(b.ctx('Director'));
  assert.deepEqual([b.state(2), b.result('e16@2').shownUs], ['Idle', 26700000]);
  // with another car on the desk the run is voided and the car comes back in the order
  b.ok(2, 'call', { entryId: 'e11' });
  b.hall.correct('e16@2', { kind: 'void', reason: 'beam miss' }, b.ctx('Director'));
  assert.equal(b.state(2), 'CarCalled');
  assert.ok(b.hall.view(b.now).desks[1].next.includes('e16'));
  b.ok(2, 'skip');
  b.run(2, 'e16', 26.5);
  assert.deepEqual([b.result('e16@2').marks.R, b.result('e16@2').shownUs], [true, 26500000]);
});

test('time cards typed in one go', () => {
  const b = bench();
  const bad = b.hall.typeTimes([{ entryId: 'e11', stage: 2, us: 26580000 }, { entryId: 'e14', stage: 2, us: 0 }], 'timeCard', 'no board', b.ctx('Director')); // prettier-ignore
  assert.equal(bad.error, 'Car 14, stage 2: Give a time.');
  assert.equal(b.result('e11@2'), undefined, 'all or none');
  b.hall.typeTimes([{ entryId: 'e11', stage: 2, us: 26580000 }, { entryId: 'e14', stage: 2, us: 'MT' }, { entryId: 'e18', stage: 2, us: 'DNS' }], 'timeCard', 'no board', b.ctx('Director')); // prettier-ignore
  const of = (id: string) => b.result(id);
  assert.deepEqual([of('e11@2').marks.M, of('e11@2').accepted, of('e14@2').status, of('e14@2').shownUs, of('e18@2').status], [true, true, 'MT', 120000000, 'DNS']); // prettier-ignore
  assert.equal(b.hall.audit().filter((a: Any) => a.reason === 'no board').length, 3, 'one audit line per run');
});

test('a late entry gets max time on the stages its group has had, and can still run them', () => {
  // DATA: car 20 Julia de Graaf, 19:42, group D: Stage 4 was slot 1
  const b = bench(e => ({ ...e, entries: e.entries.filter((x: Any) => x.no !== 20), slot: 2, state: 'running' }));
  b.now = 42 * 60 * SEC;
  b.hall.typeTimes(
    ['e15', 'e17', 'e19'].map(entryId => ({ entryId, stage: 4, us: 48000000 })),
    'timeCard',
    'slot 1',
    b.ctx('Director')
  );
  const julia = W.entries().find((x: Any) => x.no === 20);
  const r = b.hall.lateEntry({ ...julia, late: undefined }, b.ctx('Director'));
  assert.equal(r.error, undefined);
  assert.deepEqual([b.result('e20@4').status, b.result('e20@4').shownUs, b.result('e20@4').reason], ['MT', 120000000, 'missed']);
  assert.match(b.cmd(4, 'call', { entryId: 'e20' }).error, /not on stage 4/);
  b.run(4, 'e20', 50, { override: true }, 'Director');
  assert.deepEqual([b.result('e20@4').status, b.result('e20@4').shownUs], ['ok', 50000000]);
  const a = b.hall.audit().find((x: Any) => x.action === 'missedStageRun');
  assert.deepEqual([a.before.status, a.after.measuredUs], ['MT', 50000000]);
});

test('ev09 a late entry with a choice of stages: one its group has had is run later, one to come is missed', () => {
  // car 20 Julia again, group D (stage 4, then 5, 1, 3, 2), 19:42 in slot 2: stage 4 is gone. She runs it all the same, but not stage 3
  const b = bench(e => ({ ...e, entries: e.entries.filter((x: Any) => x.no !== 20), slot: 2, state: 'running' }));
  b.now = 42 * 60 * SEC;
  const cards = ['e15', 'e17', 'e19'].map(entryId => ({ entryId, stage: 4, us: 48000000 }));
  b.hall.typeTimes(cards, 'timeCard', 'slot 1', b.ctx('Director'));
  const julia = W.entries().find((x: Any) => x.no === 20),
    enter = (missed: number[]) => b.hall.lateEntry({ ...julia, late: { wall: 0, missed } }, b.ctx('Director'));
  assert.equal(enter([1, 2, 3, 4, 5]).error, 'A late entry runs at least one stage.');
  assert.equal(enter([3]).error, undefined);
  const e = b.hall.event().entries.find((x: Any) => x.no === 20);
  assert.deepEqual([e.late.missed, e.late.later], [[3], [4]]);
  // stage 3: 120.00 at once; stage 4: no result yet, and group D stays where it is now, on stage 5
  assert.deepEqual([b.result('e20@3').status, b.result('e20@3').shownUs, b.result('e20@4')], ['MT', 120000000, undefined]);
  const at = (stage: number) => b.hall.view().desks.find((d: Any) => d.stage === stage).group;
  assert.deepEqual([at(5), at(4) === 'D'], ['D', false]);
  b.run(4, 'e20', 50, { override: true }, 'Director');
  assert.deepEqual([b.result('e20@4').status, b.result('e20@4').shownUs, at(5)], ['ok', 50000000, 'D']);
});

test('a penalty that waits for the next run is put on it', () => {
  // late out of parc fermé: 2 min × 5 s
  const b = bench(e => ({ ...e, overrides: { control: { scrutineering: true, parcFerme: true } } }));
  const cfg = b.hall.cfg();
  b.hall.change((e: Any) => RE.parcIn(e, 'e11', W.at('19:12'), cfg, { wall: W.at('19:01'), by: 'Desk' }), b.ctx());
  assert.deepEqual(b.ok(2, 'call', { entryId: 'e11' }).notices[0].warnings, ['Car 11 is in parc fermé.']);
  b.ok(2, 'skip');
  b.hall.change((e: Any) => RE.parcOut(e, 'e11', cfg, { wall: W.at('19:12'), by: 'Desk' }), b.ctx());
  b.run(2, 'e11', 26.58);
  assert.equal(b.result('e11@2').shownUs, 36580000);
  assert.deepEqual(b.hall.event().entries.find((x: Any) => x.no === 11).pending, []);
});

test('a penalty that waits after the last run: the Director puts it on a run or drops it', () => {
  const setup = () => {
    const b = bench(e => ({ ...e, overrides: { control: { scrutineering: true, parcFerme: true } } })),
      cfg = b.hall.cfg();
    b.run(2, 'e11', 26.58);
    b.hall.change((e: Any) => RE.parcIn(e, 'e11', W.at('19:12'), cfg, { wall: W.at('19:01'), by: 'Desk' }), b.ctx());
    b.hall.change((e: Any) => RE.parcOut(e, 'e11', cfg, { wall: W.at('19:12'), by: 'Desk' }), b.ctx());
    return b;
  };
  const waiting = (b: Any) => b.hall.event().entries.find((x: Any) => x.no === 11).pending;
  const line = (b: Any) => b.hall.finalCheck(W.at('21:40')).find((x: Any) => x.id === 'penalties');
  const b = setup(),
    [p] = waiting(b);
  assert.deepEqual([p.sec, line(b).level], [10, 'block']);
  // without a reason nothing happens
  assert.match(b.hall.settlePending('e11', p.id, { apply: false, reason: ' ' }, b.ctx()).error, /Give a reason/);
  assert.match(b.hall.settlePending('e11', 'nothing', { apply: false, reason: 'x' }, b.ctx()).error, /no such penalty/);
  assert.equal(waiting(b).length, 1);
  const done = b.hall.settlePending('e11', p.id, { apply: true, reason: 'last run was over' }, b.ctx());
  assert.deepEqual([done.error, done.changed.runs], [undefined, ['e11@2']]);
  assert.equal(b.result('e11@2').shownUs, 36580000);
  assert.deepEqual([waiting(b), line(b).level], [[], 'ok']);
  const a = b.hall.audit().pop();
  assert.deepEqual([a.action, a.runId, a.reason], ['penalty', 'e11@2', 'last run was over']);
  // dropped: the time stays, the audit trail says what it was
  const c = setup();
  assert.equal(c.hall.settlePending('e11', p.id, { apply: false, reason: 'the hall clock was wrong' }, c.ctx()).error, undefined);
  assert.equal(c.result('e11@2').shownUs, 26580000);
  const d = c.hall.audit().pop();
  assert.deepEqual(
    [d.action, d.entryId, d.before.sec, d.reason, line(c).level],
    ['dropPenalty', 'e11', 10, 'the hall clock was wrong', 'ok']
  );
  // a car without a time cannot take it, and it keeps waiting
  const n = bench(e => ({ ...e, entries: e.entries.map((x: Any) => (x.no === 11 ? { ...x, pending: [p] } : x)) }));
  assert.match(n.hall.settlePending('e11', p.id, { apply: true, reason: 'x' }, n.ctx()).error, /no run with a time/);
  assert.equal(waiting(n).length, 1);
});

test('the live view: deltas, projected place, who is next', () => {
  // DATA: Sanne on Snow Pass against Lotte: 23.96 − 23.83 = +0.13, projected P2
  const b = bench(e => ({ ...e, slot: 4, state: 'running', entries: e.entries }), null);
  // (groups A–D have their stages behind them)
  const cards = W.results('now').filter((r: Any) => ![4].includes(r.stage) || !['e7', 'e1', 'e4'].includes(r.entryId));
  b.hall.typeTimes(cards.map((r: Any) => ({ entryId: r.entryId, stage: r.stage, us: r.status === 'ok' ? r.measuredUs : r.status })), 'timeCard', 'earlier tonight', b.ctx('Director')); // prettier-ignore
  const fly = (id: string, laps: number[]) => {
    b.ok(4, 'call', { entryId: id });
    b.ok(4, 'arm');
    const z = b.now + SEC;
    for (const t of [0, ...laps]) b.cross(4, 'lap', z + Math.round(t * SEC));
    return z;
  };
  fly('e7', [12, 23.83, 35.8, 47.66]);
  assert.deepEqual(b.notices.slice(-2).map((n: Any) => [n.kind, n.pos]), [['finished', 1], ['fastestOnStage', undefined]]); // prettier-ignore
  b.ok(4, 'accept');
  fly('e1', [12.2, 24.3, 36.4, 48.4]);
  b.ok(4, 'accept');
  const z = fly('e12', [12.1, 23.96]);
  const d = b.hall.view(z + 34.17 * SEC).desks[3];
  assert.deepEqual([d.state, d.lap, d.laps, d.clockUs, d.group], ['Running', 3, 4, 34170000, 'A']);
  assert.deepEqual([d.live.leader.entryId, d.live.deltaUs ?? d.live.leader.deltaUs], ['e7', 130000]);
  assert.deepEqual([d.live.projectedUs, d.live.projectedPos, d.live.projectedClassPos], [47790000, 2, 2]);
  assert.deepEqual(d.next, ['e4', 'e3']);
});

test('recalculate with other rules: a preview changes nothing, saving is one audit line', () => {
  const b = bench();
  b.run(2, 'e11', 26.58);
  b.run(2, 'e16', 26.7);
  const before = JSON.stringify(b.hall.snapshot());
  const rules = { run: { maxTimeSec: 26.6 } };
  const p = b.hall.recalculate({ rulebook: rules }, b.ctx('Director'), true);
  assert.deepEqual(p.changes.map((c: Any) => [c.runId, c.before.status, c.after.status]), [['e16@2', 'ok', 'MT']]); // prettier-ignore
  assert.equal(JSON.stringify(b.hall.snapshot()), before);
  const n = b.hall.audit().length;
  b.hall.recalculate({ rulebook: rules }, b.ctx('Director'));
  assert.deepEqual([b.result('e16@2').status, b.result('e16@2').shownUs, b.hall.audit().length - n], ['MT', 26600000, 1]);
  assert.deepEqual(b.hall.audit().pop().after.runs, ['e16@2']);
  b.hall.recalculate({ rulebook: null }, b.ctx('Director'));
  assert.equal(b.result('e16@2').shownUs, 26700000, 'and back');
});

test('a group that starts late is told once', () => {
  const b = bench(e => ({ ...e, slot: 1, state: 'running' }));
  b.wait(60);
  assert.equal(b.notices.filter((n: Any) => n.kind === 'slotLate').length, 0);
  b.wait(61);
  b.wait(5);
  const told = b.notices.filter((n: Any) => n.kind === 'slotLate');
  assert.equal(told.filter((n: Any) => n.stage === 1).length, 1);
  assert.ok(b.hall.view(b.now).desks[0].late.amber);
});

test('two cars on a parallel two-lane stage, each with its own desk', () => {
  const H2: Any = H.create({ context: 'practice', event: { entries: [{ entryId: 'a', no: 1, driverId: 'a', carId: 'a', classId: 'x' }, { entryId: 'b', no: 2, driverId: 'b', carId: 'b', classId: 'x' }] as Any }, stages: [{ stage: 1, type: 'crossover', laps: 1, lengthM: 10, crossoverMode: 'parallel', lightsBy: 'none', overrides: { run: { startType: 'flying' } } }], nowUs: 0 }); // prettier-ignore
  const ctx = { nowUs: 0, wall: 0, by: 'Desk' };
  assert.match(H2.command(1, 'call', { entryId: 'a' }, ctx).error, /Which lane/);
  for (const [entryId, lane] of [['a', 1], ['b', 2]] as [string, number][]) for (const c of ['call', 'arm']) assert.equal(H2.command(1, c, { entryId, lane }, ctx).error, undefined); // prettier-ignore
  const x = (lane: number, sec: number) => H2.crossing({ stage: 1, role: 'lap', lane, tUs: sec * SEC, source: 'board:A' });
  x(1, 1);
  x(2, 2);
  x(1, 13);
  assert.deepEqual([H2.desk(1, 1).data.state, H2.desk(1, 2).data.state], ['Finished', 'Running']);
  x(2, 15);
  assert.deepEqual(H2.results().map((r: Any) => [r.entryId, r.measuredUs]), [['a', 12000000], ['b', 13000000]]); // prettier-ignore
});

test('a car with heavy damage is not called until it is repaired', () => {
  // 3 levels on the gearbox in slot 1: the rest of the loop counts as max time
  const overrides = { control: { scrutineering: true }, game: { damage: { mode: 'clock', heavy: 'rally2' }, service: { mode: 'clock' } } };
  const damage = [{ entryId: 'e11', part: 'gearbox', levels: 3, stage: 2, reason: 'rolled', by: 'Director', wall: W.at('19:05') }];
  const b = bench(e => ({ ...e, overrides, damage }));
  b.run(2, 'e11', 26.58);
  assert.equal(b.result('e11@2').status, 'MT');
  assert.equal(b.result('e11@4').made, true, 'the next stage of the loop has a result without a run');
  assert.equal(b.cmd(4, 'call', { entryId: 'e11', override: true }, 'Director').error, 'Car 11 is out of this stage with heavy damage.');
  assert.equal(b.result('e11@1'), undefined, 'after the service it drives again');
});

// ---- the rulebook's penalties (rs02, rn11) ----
const wrongly = (rule: object, inspected = '18:30') => {
  // (car 11 passed scrutineering at `inspected`, then drove stage 2 and stage 4)
  const b = bench(e => ({ ...e, entries: e.entries.map((x: Any) => (x.entryId === 'e11' ? { ...x, scrut: [{ wall: W.at(inspected), by: 'Scrutineer', items: [], result: 'passed', note: '' }] } : x)) }), { penalties: rule }); // prettier-ignore
  b.run(2, 'e11', 26.58);
  b.wait(60);
  b.run(4, 'e11', 40, { override: true }, 'Director');
  return b;
};
test('wrong configuration: exclusion takes the car out of the rally, and can be undone', () => {
  const b = wrongly({ wrongConfig: 'exclusion' });
  assert.deepEqual(b.hall.sinceInspection('e11').map((r: Any) => r.stage), [2, 4]); // prettier-ignore
  assert.equal(b.hall.wrongConfig('e11', '', b.ctx('Director')).error, 'Give a reason.');
  const r = b.hall.wrongConfig('e11', 'magnet back in', b.ctx('Director'));
  assert.equal(r.error, undefined);
  assert.deepEqual([b.result('e11@2').status, b.result('e11@4').status], ['ok', 'EXC']);
  assert.match(b.hall.wrongConfig('e11', 'again', b.ctx('Director')).error, /excluded already/);
  assert.equal(b.hall.undoLast(b.ctx('Director')).error, undefined);
  assert.equal(b.result('e11@4').status, 'ok');
});
test('wrong configuration: max time on every stage since the last check that passed', () => {
  const b = wrongly({ wrongConfig: 'maxTime' });
  assert.equal(b.hall.wrongConfig('e11', 'magnet', b.ctx('Director')).error, undefined);
  assert.deepEqual([b.result('e11@2').status, b.result('e11@4').status], ['MT', 'MT']);
  assert.match(b.hall.wrongConfig('e11', 'magnet', b.ctx('Director')).error, /nothing to change/);
  const late = wrongly({ wrongConfig: 'maxTime' }, '23:59');
  assert.match(
    late.hall.wrongConfig('e11', 'magnet', late.ctx('Director')).error,
    /nothing to change/,
    'what it drove before a good check stays'
  );
  assert.equal(late.result('e11@2').status, 'ok');
});
test('wrong configuration: seconds once, on the last stage', () => {
  const b = wrongly({ wrongConfig: 'seconds', wrongConfigSec: 45 }),
    was = b.result('e11@4').stageUs;
  assert.equal(b.hall.wrongConfig('e11', 'magnet', b.ctx('Director')).error, undefined);
  assert.deepEqual([b.result('e11@2').penalties.length, b.result('e11@4').stageUs - was], [0, 45 * SEC]);
  assert.deepEqual([b.result('e11@4').penalties[0].label, b.result('e11@4').penalties[0].source], ['Wrong configuration', 'wrongConfig']);
  const none = wrongly({ wrongConfig: 'seconds', wrongConfigSec: 0 });
  assert.match(none.hall.wrongConfig('e11', 'magnet', none.ctx('Director')).error, /0 seconds/);
});
test('wrong configuration counts for: every stage, or only the last one, for max time and for seconds', () => {
  const all = (rule: object) => {
    const b = wrongly(rule),
      stages = b.hall.wrongRuns('e11').map((r: Any) => r.stage);
    assert.equal(b.hall.wrongConfig('e11', 'magnet', b.ctx('Director')).error, undefined);
    return { b, stages };
  };
  const last = all({ wrongConfig: 'maxTime', wrongConfigFor: 'last' });
  assert.deepEqual([last.stages, last.b.result('e11@2').status, last.b.result('e11@4').status], [[4], 'ok', 'MT']);
  const each = all({ wrongConfig: 'seconds', wrongConfigSec: 45, wrongConfigFor: 'every' });
  assert.deepEqual([2, 4].map(n => each.b.result('e11@' + n).penalties.map((p: Any) => p.us)), [[45 * SEC], [45 * SEC]]); // prettier-ignore
  assert.deepEqual(all({ wrongConfig: 'seconds', wrongConfigSec: 45, wrongConfigFor: 'last' }).stages, [4]);
  assert.deepEqual(all({ wrongConfig: 'exclusion', wrongConfigFor: 'every' }).stages, [4], 'one exclusion is enough');
});
test('wrong configuration: a car that never passed a check counts from the start of the rally', () => {
  const b = bench((e: Any) => ({ ...e, entries: e.entries.map((x: Any) => (x.entryId === 'e11' ? { ...x, scrut: [{ wall: W.at('19:00'), by: 'Scrutineer', items: [], result: 'failed', note: '' }] } : x)) }), { penalties: { wrongConfig: 'maxTime' } }); // prettier-ignore
  b.run(2, 'e11', 26.58, { override: true, reason: 'let it start' }, 'Director');
  b.wait(60);
  b.run(4, 'e11', 40, { override: true, reason: 'let it start' }, 'Director');
  assert.deepEqual(b.hall.wrongRuns('e11').map((r: Any) => r.stage), [2, 4]); // prettier-ignore
});
test('wrong configuration: one undo puts back exactly the times that were there, also when a stage was corrected in between', () => {
  const now = (b: Any) => [2, 4].map(n => (r => [r.status, r.stageUs, r.measuredUs, r.penalties.map((p: Any) => p.us)])(b.result('e11@' + n))); // prettier-ignore
  const lineOf = (b: Any) => b.hall.audit().find((a: Any) => a.reason === 'magnet').id;
  // a stage that was corrected before the rule: the corrected time comes back
  const b = wrongly({ wrongConfig: 'maxTime' });
  b.hall.correct('e11@2', { kind: 'editTime', value: { us: 27 * SEC }, reason: 'beam' }, b.ctx('Director'));
  b.hall.correct('e11@2', { kind: 'penalty', value: { sec: 5, label: 'Cut' }, reason: 'cut' }, b.ctx('Director'));
  const before = now(b);
  b.hall.wrongConfig('e11', 'magnet', b.ctx('Director'));
  assert.notDeepEqual(now(b), before);
  assert.deepEqual(b.hall.undoStages(lineOf(b)), [2, 4]);
  assert.equal(b.hall.undoLast(b.ctx('Director')).error, undefined);
  assert.deepEqual(now(b), before);
  assert.ok(b.hall.audit().filter((a: Any) => a.reason === 'magnet').every((a: Any) => a.undoneBy), 'each line says that it is undone'); // prettier-ignore
  // corrected between the rule and its undo: that correction stays, and the other stage is what it was
  const c = wrongly({ wrongConfig: 'maxTime' }),
    was = now(c);
  c.hall.wrongConfig('e11', 'magnet', c.ctx('Director'));
  c.hall.correct('e11@2', { kind: 'penalty', value: { sec: 5, label: 'Cut' }, reason: 'cut' }, c.ctx('Director'));
  assert.equal(c.hall.undo(lineOf(c), c.ctx('Director')).error, undefined);
  assert.deepEqual(now(c), [['ok', was[0][1] + 5 * SEC, was[0][2], [5 * SEC]], was[1]]);
  // a later status on one of them stands in the way: nothing is undone, not even the other stage
  const d = wrongly({ wrongConfig: 'maxTime' });
  d.hall.wrongConfig('e11', 'magnet', d.ctx('Director'));
  d.hall.correct('e11@4', { kind: 'setStatus', value: 'DNF', reason: 'broken' }, d.ctx('Director'));
  assert.match(d.hall.undo(lineOf(d), d.ctx('Director')).error, /Stage 4: A later change/);
  assert.deepEqual([d.result('e11@2').status, d.result('e11@4').status], ['MT', 'DNF']);
});
test('own penalties and bonuses of the rulebook go on a run by their name', () => {
  const K: Any = require('../renderer/rally/corrections.js'),
    b = bench(e => e, { penalties: { own: [{ label: 'Cut the track', sec: 7 }, { label: 'Best helper', sec: -2 }, { label: 'Nothing', sec: 0 }] } }); // prettier-ignore
  b.run(2, 'e11', 26.58);
  const was = b.result('e11@2').stageUs,
    cfg = b.hall.cfg();
  assert.deepEqual(K.rules(cfg).map((x: Any) => x.text), ['Wrong configuration · exclusion', 'Cut the track +7 s', 'Best helper −2 s', 'Nothing +0 s']); // prettier-ignore
  for (const rule of ['own:Cut the track', 'own:Best helper']) assert.equal(b.hall.correct('e11@2', K.byRule(cfg, rule, 'seen'), b.ctx('Director')).error, undefined); // prettier-ignore
  assert.equal(b.result('e11@2').stageUs - was, 5 * SEC);
  assert.deepEqual(b.result('e11@2').penalties.map((p: Any) => [p.label, p.us / SEC, p.source]), [['Cut the track', 7, 'own'], ['Best helper', -2, 'own']]); // prettier-ignore
  assert.match(K.byRule(cfg, 'own:Gone', 'x').error, /any more/);
  assert.match(K.byRule(cfg, 'own:Nothing', 'x').error, /0 seconds/);
});
test('one track as two stages: a car on one keeps the other free, and an idle twin is silent', () => {
  const b = bench(e => ({ ...e, stages: e.stages.map((s: Any) => (s.stage === 2 ? { ...e.stages[0], stage: 2, laps: 1, name: 'Forest Loop (short)' } : s)) })); // prettier-ignore
  const own = (stage: number, i = 0) => b.hall.view(b.now).desks.find((d: Any) => d.stage === stage).order[i];
  const [one, two] = [own(1), own(2)];
  b.ok(1, 'call', { entryId: one, override: true, reason: 'test' }, 'Director');
  b.ok(2, 'call', { entryId: two, override: true, reason: 'test' }, 'Director');
  b.ok(1, 'arm');
  b.ok(1, 'start');
  for (const c of ['practice', 'arm', 'start']) assert.equal(b.cmd(2, c).error, 'Stage 1 is the same track, and a car is on it: wait until it is done.'); // prettier-ignore
  b.wait(5);
  b.green(1);
  const was = JSON.stringify(b.hall.desk(2).data),
    x = b.cross(2, 'lap', b.now + SEC);
  assert.deepEqual([x.error, x.notices, x.out], [undefined, [], []]);
  assert.equal(JSON.stringify(b.hall.desk(2).data), was);
  assert.equal(b.state(1), 'Running');
  b.ok(1, 'dnf', { reason: 'stopped' }, 'Director');
  assert.equal(b.cmd(2, 'arm').error, undefined, 'the track is free again');
});

test('the start lights on the board are gone: the desk is ready again, and a car that runs already is left alone', () => {
  const b = bench(),
    lost = () => b.hall.status({ stage: 1, kind: 'countdownLost', tUs: b.now, source: 'board:A' });
  b.ok(
    1,
    'call',
    { entryId: b.hall.view(b.now).desks.find((d: Any) => d.stage === 1).order[0], override: true, reason: 'test' },
    'Director'
  );
  b.ok(1, 'arm');
  b.ok(1, 'start');
  assert.equal(b.state(1), 'Countdown');
  const r = lost();
  assert.equal(b.state(1), 'Ready');
  assert.ok(
    r.out.some((c: Any) => c.cmd === 'abortCountdown'),
    'the board is told as well'
  );
  b.ok(1, 'start');
  b.wait(5);
  b.green(1);
  assert.equal(b.state(1), 'Running');
  lost();
  assert.equal(b.state(1), 'Running');
});

test('a late entry of a driver from another group moves no group on, and is said before it is saved', () => {
  // slot 2 of DATA: group A on stage 2, C on 4, B on 1, D on 5. Sem Willems (car 19, group D) enters a second car in group A
  const b = bench(e => ({ ...e, slot: 2, state: 'running' }));
  b.now = 42 * 60 * SEC;
  const inGroup = (g: string) => b.hall.event().entries.filter((x: Any) => x.groupId === g && x.checkIn === 'in').map((x: Any) => x.entryId); // prettier-ignore
  for (const [g, stage] of [['A', 1], ['B', 3], ['C', 2], ['D', 4]] as [string, number][]) // prettier-ignore
    b.hall.typeTimes(inGroup(g).map((entryId: string) => ({ entryId, stage, us: 48000000 })), 'timeCard', 'slot 1', b.ctx('Director')); // prettier-ignore
  const on = () => Object.fromEntries(b.hall.view().desks.map((d: Any) => [d.stage, d.group]));
  const before = on();
  assert.deepEqual([before[2], before[5]], ['A', 'D']);
  const sem = b.hall.event().entries.find((x: Any) => x.no === 19),
    second = { ...sem, entryId: 'e30', no: 30, carId: 'car30', groupId: 'A', scrut: [] },
    asked = b.hall.lateEntry(second, b.ctx('Director'));
  // slots 2 to 5: both groups have a stage in each of them
  assert.match(asked.error, /Sem Willems also drives car 19 in group D\. In slots 2, 3, 4, 5 both groups have a stage/);
  assert.equal(
    b.hall.event().entries.some((x: Any) => x.no === 30),
    false
  );
  assert.equal(b.hall.lateEntry(second, b.ctx('Director'), { anyway: true }).error, undefined);
  assert.deepEqual(on(), before);
  // group D runs stage 5 with Sem's car 19; his car 30 still waits on stage 2, where group A stays until it has run too
  const order = (n: number) => b.hall.order(n);
  assert.ok(order(2).includes('e30') && !order(5).includes('e30') && order(5).includes('e19'));
  b.run(2, 'e30', 26);
  assert.deepEqual(on(), before);
  assert.deepEqual(b.hall.view().leftBehind, []);
});

test('the car of a driver who is on another stage comes after the others', () => {
  const b = bench(e => ({ ...e, slot: 1, state: 'running', runOrders: {}, entries: e.entries.map((x: Any) => (x.no === 19 ? { ...x, driverId: 'pieter-jansen' } : x)) })); // prettier-ignore
  // Pieter Jansen has car 3 in group A (stage 1) and now car 19 in group D (stage 4)
  const next = (stage: number) => b.hall.view().desks.find((d: Any) => d.stage === stage).next[0];
  const pieter = b.hall.event().entries.filter((x: Any) => x.driverId === 'pieter-jansen' && x.groupId === 'A').map((x: Any) => x.entryId); // prettier-ignore
  b.hall.change((e: Any) => ({ event: { ...e, runOrders: { '4@1': ['e19', 'e15', 'e17'] } } }), b.ctx());
  assert.equal(next(4), 'e19');
  b.ok(1, 'call', { entryId: pieter[0] });
  assert.equal(next(4), 'e15');
  assert.ok(
    b.hall
      .view()
      .desks.find((d: Any) => d.stage === 4)
      .order.includes('e19'),
    'he keeps his run'
  );
});

test('a group that goes on without a car: the Director hears which one, once', () => {
  const b = bench(e => ({ ...e, slot: 2, state: 'running' }));
  // car 17 checks in when its group D has already left stage 4
  b.hall.change((e: Any) => RE.setCheckIn(e, 'e17', 'notYet', { wall: W.at('19:00'), by: 'Desk' }), b.ctx());
  b.hall.typeTimes(['e15', 'e19', 'e20'].map(entryId => ({ entryId, stage: 4, us: 48000000 })), 'timeCard', 'slot 1', b.ctx('Director')); // prettier-ignore
  assert.deepEqual(b.hall.view().leftBehind, []);
  b.run(5, 'e15', 20);
  const r = b.hall.change((e: Any) => RE.setCheckIn(e, 'e17', 'in', { wall: W.at('19:40'), by: 'Desk' }), b.ctx());
  const told = r.notices.filter((n: Any) => n.kind === 'notCalled');
  assert.deepEqual(told.map((n: Any) => [n.stage, n.group, n.entryIds.includes('e17')]), [[4, 'D', true]]); // prettier-ignore
  assert.ok(b.hall.view().leftBehind.some((x: Any) => x.entryId === 'e17' && x.stage === 4));
  b.run(5, 'e19', 21);
  assert.deepEqual(
    b.notices.filter((n: Any) => n.kind === 'notCalled' && n.entryIds.includes('e17')),
    []
  );
  b.run(4, 'e17', 50, { override: true }, 'Director');
  assert.ok(!b.hall.view().leftBehind.some((x: Any) => x.entryId === 'e17'));
});

// ---- a car that was excluded ----
// three cars of one group, two stages, no other groups
const three = (more: Any = {}, rules: Any = {}) => {
  const b = bench((e: Any) => ({ ...e, stages: e.stages.slice(0, 2), groups: [e.groups[0]], entries: e.entries.filter((x: Any) => [7, 1, 4].includes(x.no)), rotation: { ...e.rotation, slots: 2, stages: [1, 2], groups: ['A'], cells: [{ A: 1 }, { A: 2 }] }, ...more }), rules); // prettier-ignore
  return b;
};
const exclude = (b: Any, id: string, stage: number) => b.hall.correct(`${id}@${stage}`, { kind: 'setStatus', value: 'EXC', reason: 'magnet' }, b.ctx('Director')); // prettier-ignore

test('an excluded car is not called any more, and the rally ends without it; the undo brings it back', () => {
  const b = three({ runOrders: { '1@1': ['e7', 'e1', 'e4'], '2@2': ['e7', 'e1', 'e4'] } });
  for (const id of ['e7', 'e1', 'e4']) b.run(1, id, 42);
  exclude(b, 'e7', 1);
  assert.deepEqual(RE.openRuns(b.hall.event(), b.hall.results()).map((x: Any) => x.entryId), ['e1', 'e4']); // prettier-ignore
  if (b.hall.event().slot < 2) b.hall.nextSlot(b.ctx('Director'));
  const v = b.hall.view(b.now).desks[1];
  assert.deepEqual(
    [v.next, v.order],
    [
      ['e1', 'e4'],
      ['e1', 'e4']
    ]
  );
  assert.equal(b.cmd(2, 'call', { entryId: 'e7', override: true }, 'Director').error, 'Car 7 is excluded from the rally.');
  b.ok(2, 'next');
  assert.equal(b.hall.desk(2).data.entryId, 'e1');
  b.ok(2, 'skip');
  b.run(2, 'e1', 26);
  b.run(2, 'e4', 27);
  assert.deepEqual([b.hall.event().state, b.hall.view(b.now).runsLeft, b.hall.view(b.now).leftBehind.length], ['provisional', 0, 0]);
  b.now += 11 * 60 * SEC;
  assert.ok(b.hall.finalCheck(b.ctx().wall).every((x: Any) => x.level !== 'block'));
  // taken back: its other stage is open again
  assert.equal(b.hall.undo(b.hall.audit().find((a: Any) => a.action === 'setStatus').id, b.ctx('Director')).error, undefined);
  assert.equal(b.hall.event().state, 'running');
  assert.deepEqual(RE.openRuns(b.hall.event(), b.hall.results()), [{ entryId: 'e7', stage: 2 }]);
  b.run(2, 'e7', 25, { override: true }, 'Director');
  assert.equal(b.hall.event().state, 'provisional');
});

test('an excluded car keeps no group on a stage, and no desk waits for its re-run', () => {
  const b = three({ runOrders: { '1@1': ['e7', 'e1', 'e4'] } });
  b.run(1, 'e7', 42);
  b.run(1, 'e1', 43);
  b.hall.correct('e7@1', { kind: 'void', reason: 'beam' }, b.ctx('Director'));
  assert.equal(b.state(1), 'Void');
  exclude(b, 'e7', 2);
  assert.deepEqual([b.state(1), b.hall.desk(1).data.entryId], ['Idle', null]);
  b.run(1, 'e4', 44);
  assert.ok(b.hall.event().slot === 2 || b.hall.turn(1).group === null, 'the group went on');
  const now = require('../renderer/rally/rotation.js').whereNow(b.hall.event(), b.ctx().wall, { results: b.hall.results() }, b.hall.cfg()); // prettier-ignore
  assert.ok(!now[1].next2.includes('e7') || now[1].done > 0);
  // free running: the same
  const f = three({ rotation: null }, { groups: { mode: 'free' } });
  f.run(1, 'e7', 42);
  exclude(f, 'e7', 1);
  f.run(1, 'e1', 42);
  f.run(1, 'e4', 42);
  f.run(2, 'e1', 26);
  f.run(2, 'e4', 26);
  assert.equal(f.hall.event().state, 'provisional');
});

test('a penalty that waits for an excluded car stops nobody', () => {
  const b = three();
  for (const id of ['e7', 'e1', 'e4']) b.run(1, id, 42);
  b.hall.change((e: Any) => ({ event: { ...e, entries: e.entries.map((x: Any) => (x.entryId === 'e7' ? RE.addPending(x, { id: 'p', source: 'parcFerme', label: 'Late', sec: 10 }) : x)) } }), b.ctx()); // prettier-ignore
  exclude(b, 'e7', 1);
  if (b.hall.event().slot < 2) b.hall.nextSlot(b.ctx('Director'));
  b.run(2, 'e1', 26);
  b.run(2, 'e4', 27);
  b.now += 11 * 60 * SEC;
  assert.equal(b.hall.publish(b.ctx('Director')).error, undefined);
});

test('a re-run after an attempt that was put back: the desk may call the car although an older attempt counts', () => {
  const b = three();
  b.run(1, 'e7', 42);
  b.hall.correct('e7@1', { kind: 'void', reason: 'beam' }, b.ctx('Director'));
  b.run(1, 'e7', 44);
  assert.equal(b.hall.correct('e7@1', { kind: 'restore', value: 1, reason: 'video' }, b.ctx('Director')).error, undefined);
  b.hall.correct('e7@1', { kind: 'void', reason: 'wrong after all' }, b.ctx('Director'));
  assert.deepEqual([b.result('e7@1').attempt, b.state(1)], [2, 'Void']);
  b.ok(1, 'call', {});
  assert.equal(b.state(1), 'CarCalled');
});

// ---- final after the last run ----
test('final after the last run: the rally becomes final by itself, once', () => {
  const Ch = require('../renderer/rally/championship.js'),
    rules = { results: { finalAfter: 'lastRun', protestMin: 10 } },
    b = three({ championship: { id: 'c', round: 1 } }, rules);
  for (const s of [1, 2]) {
    for (const id of ['e7', 'e1', 'e4']) b.run(s, id, 40 + s);
    if (s === 1 && b.hall.event().slot < 2) b.hall.nextSlot(b.ctx('Director'));
  }
  b.wait(9 * 60);
  assert.equal(b.hall.event().state, 'provisional');
  b.wait(2 * 60);
  assert.equal(b.hall.event().state, 'final');
  const line = b.hall.audit().filter((a: Any) => a.action === 'publish');
  assert.deepEqual([line.length, line[0].by, line[0].reason], [1, 'System', 'The rulebook: final after the last run']);
  const round = () => Ch.round(b.hall.event(), b.hall.results(), b.hall.cfg());
  assert.equal(round().provisional, false);
  // unlocked it stays open for the Director, whatever the clock says, also after a correction and a restart
  assert.equal(b.hall.unlock('a wrong time', b.ctx('Director')).error, undefined);
  b.wait(5 * 60);
  b.hall.correct('e7@1', { kind: 'editTime', value: { us: 39000000 }, reason: 'video' }, b.ctx('Director'));
  b.hall = H.restore(JSON.stringify(b.hall.snapshot()), b.now);
  b.wait(60);
  assert.deepEqual([b.hall.event().state, round().provisional], ['provisional', true]);
  assert.equal(b.hall.publish(b.ctx('Director')).error, undefined);
  assert.deepEqual([b.hall.event().state, b.hall.event().unlocked], ['final', undefined]);
});

test('final after the last run: at once without a protest time; not while a protest is open, and not with the final check of the Director', () => {
  const night = (rules: object) => {
    const b = three({}, rules);
    for (const s of [1, 2]) {
      for (const id of ['e7', 'e1', 'e4']) b.run(s, id, 40 + s);
      if (s === 1 && b.hall.event().slot < 2) b.hall.nextSlot(b.ctx('Director'));
    }
    return b;
  };
  const none = night({ results: { finalAfter: 'lastRun', protestMin: 0 } });
  none.wait(1.1);
  assert.equal(none.hall.event().state, 'final');
  const b = night({ results: { finalAfter: 'lastRun', protestMin: 1 } });
  b.hall.change((e: Any) => ({ event: { ...e, protests: [{ id: 'p', text: 'x', open: true }] } }), b.ctx('Director'));
  b.wait(120);
  assert.equal(b.hall.event().state, 'provisional');
  b.hall.change((e: Any) => ({ event: { ...e, protests: [{ id: 'p', text: 'x', open: false }] } }), b.ctx('Director'));
  b.wait(1.1);
  assert.equal(b.hall.event().state, 'final');
  const d = night({ results: { protestMin: 1 } });
  d.wait(600);
  assert.equal(d.hall.event().state, 'provisional');
});

test('a result without a run on a later stage moves no group on: a DNS, an exclusion, heavy damage', () => {
  const here = (b: Any) => b.hall.turn(1).group;
  for (const status of ['DNS', 'EXC']) {
    const b = three();
    b.run(1, 'e7', 42);
    b.hall.correct('e7@2', { kind: 'setStatus', value: status, reason: 'gone home' }, b.ctx('Director'));
    assert.equal(here(b), 'A', status);
    b.run(1, 'e1', 43);
  }
  const d = three({}, { game: { damage: { mode: 'clock', heavy: 'rally2' }, service: { mode: 'off' } } });
  d.run(1, 'e7', 42);
  d.hall.change((e: Any) => ({ event: { ...e, damage: [{ entryId: 'e7', stage: 1, part: 'engine', levels: 3, reason: 'broken', by: 'Director', wall: 0 }] } }), d.ctx('Director')); // prettier-ignore
  assert.equal(d.result('e7@2').made, true);
  assert.equal(here(d), 'A', 'heavy damage');
  d.run(1, 'e1', 43);
});
