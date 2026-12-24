// SlotForge Rally engine: corrections, the official result, the audit trail and undo (renderer/rally/corrections.ts).
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const K = require('../renderer/rally/corrections.js'),
  S = require('../renderer/rally/stage.js'),
  R = require('../renderer/rally/run.js'),
  U = require('../renderer/rally/units.js');
type Any = any; // the engine's records as the test reads them
const HARBOUR = { stage: 5, name: 'Harbour Sprint', type: 'pointToPoint', splits: 1 },
  LOOP = { stage: 1, name: 'Forest Loop', type: 'lapLoop', laps: 3 };
const cfgOf = (stage: object, rules: object = {}) => S.cfgFor(stage, rules);
const CFG = cfgOf(HARBOUR);
const G = 1000000;
const who = (by = 'Director', wall = 1000) => ({ by, wall });
const cross = (role: string, sec: number) => ({ role, tUs: G + Math.round(sec * 1e6), source: 'board:B' });
// a finished attempt of so many seconds
const attempt = (n: number, sec: number, more: object = {}): Any => {
  const a: Any = {
    n,
    kind: 'timed',
    raw: [cross('start', 0.2), cross('split1', sec / 2), cross('finish', sec)],
    greenUs: G,
    end: 'finished',
    notes: [],
    wall: 0,
    endWall: 900 + n,
    ...more
  };
  a.timing = R.derive(a, CFG);
  return a;
};
const record = (id: string, stage: number, ...attempts: Any[]) => K.refresh({ ...K.newRun(id, stage), attempts }, CFG);
const jumped = { penalties: [{ id: 'e18@5/jump2', label: 'Jump start', us: 5000000, source: 'jump' }] };
function make(run: Any, cfg: Any = CFG) {
  const b: Any = { run, audits: [] };
  b.do = (kind: string, value?: unknown, reason: string | undefined = 'a reason', more: object = {}, by = 'Director') => {
    const r = K.apply(b.run, { kind, value, reason, ...more }, who(by), { cfg });
    if (r.error) return r;
    b.run = r.run;
    b.audits.push(r.audit);
    return r;
  };
  b.undo = (id: string) => {
    const r = K.undo(b.run, id, who(), { cfg });
    if (!r.error) b.run = r.run;
    return r;
  };
  b.now = () => K.official(b.run, cfg);
  return b;
}

test('official uses the counting attempt', () => {
  const run = record(
    'e7',
    5,
    { ...attempt(1, 19), kind: 'practice' },
    attempt(2, 23, { end: 'jump' }),
    attempt(3, 24, { end: 'restarted' }),
    attempt(4, 20.12),
    attempt(5, 22, { end: 'aborted' })
  );
  const o = K.official(run, CFG);
  assert.deepEqual([run.counting, o.status, o.measuredUs, o.attempt, o.wall], [4, 'ok', 20120000, 4, 904]);
  assert.deepEqual(o.splits, [10060000]);
  const none = K.official(record('e7', 5), CFG);
  assert.deepEqual([none.status, none.shownUs, none.accepted], [null, null, false]);
  assert.equal(K.official(record('e7', 5, attempt(1, 20, { end: 'open' })), CFG).status, null, 'a run that is still going has no result');
});

test('as shown adds the shown parts, stored adds the µs', () => {
  const run = record('e5', 3, attempt(1, 52.184));
  const fx = [{ system: 'tyres', kind: 'puncture', label: 'puncture', us: 1219462, counted: true, detail: {} }];
  const shown = K.official(run, CFG, fx),
    stored = K.official(run, cfgOf(HARBOUR, { timing: { totals: 'stored', dp: 3 } }), fx);
  assert.deepEqual([shown.shownUs, shown.stageUs, shown.marks.effects], [53400000, 53403462, true]);
  assert.equal(stored.shownUs, 53403000);
  assert.equal(K.official(run, CFG, [{ ...fx[0], counted: false }]).shownUs, 52180000, 'an effect that is only shown is not added');
});

test('edit time with a reason; refused without one', () => {
  const b = make(record('e7', 5, attempt(1, 20.12)));
  assert.equal(b.do('editTime', { us: 20500000 }, '').error, 'Give a reason.');
  assert.equal(b.do('editTime', { us: 0 }).error, 'Give a time.');
  b.do('editTime', { us: 20500000 }, 'timed on video');
  assert.deepEqual([b.now().measuredUs, b.now().marks.edited, b.now().marks.M], [20500000, true, false]);
  assert.equal(b.run.attempts[0].timing.measuredUs, 20120000, 'what was derived is kept underneath');
  assert.match(make(record('e7', 5)).do('editTime', { us: 1 }).error, /no time/);
});

test('penalty, bonus and removePenalty', () => {
  // DATA: car 18 Fleur Kok on Stage 5: 21.66 + 5.00, removed at 20:19
  const b = make(record('e18', 5, attempt(1, 25, { end: 'jump' }), attempt(2, 21.66, jumped)));
  assert.equal(b.now().shownUs, 26660000);
  const { audit } = b.do('removePenalty', 'e18@5/jump2', 'marshal saw the car standing still');
  assert.equal(b.now().shownUs, 21660000);
  assert.deepEqual([b.now().penalties.length, b.now().penalties[0].removed], [1, true]);
  assert.deepEqual(
    [audit.before.stageShown, audit.after.stageShown, audit.reason],
    ['26.66', '21.66', 'marshal saw the car standing still']
  );
  assert.deepEqual(audit.before.penalties, ['+5.00 Jump start']);
  assert.match(b.do('removePenalty', 'e18@5/jump2').error, /already removed/);
  assert.match(b.do('removePenalty', 'nothing').error, /no such penalty/);
  b.do('penalty', { sec: 10, label: 'Course cutting' });
  b.do('bonus', { sec: 0.5, label: 'Best presented car' });
  assert.equal(b.now().shownUs, 31160000);
  assert.match(b.do('penalty', { sec: 0 }).error, /seconds/);
});

test('void and re-run: old attempt kept, new result marked R', () => {
  // DATA: car 16 Noor Peters on Stage 5, beam miss, re-run 20.58
  const b = make(record('e16', 5, attempt(1, 24.9)));
  b.do('accept', undefined, undefined, {}, 'Desk');
  assert.equal(b.run.accepted, true);
  b.do('void', undefined, 'beam miss');
  assert.deepEqual([b.now().status, b.run.accepted, b.run.counting], [null, false, null]);
  b.run.attempts.push(attempt(2, 20.58));
  K.refresh(b.run, CFG);
  const o = b.now();
  assert.deepEqual([o.shownUs, o.marks.R, o.accepted, b.run.attempts.length], [20580000, true, false, 2]);
  assert.deepEqual([b.run.attempts[0].end, b.run.attempts[0].was, b.run.attempts[0].raw.length], ['void', 'finished', 3]);
});

test('re-run after a correction: a penalty on the voided attempt does not carry over', () => {
  const b = make(record('e16', 5, attempt(1, 24)));
  b.do('penalty', { sec: 5, label: 'Course cutting' });
  b.do('penalty', { sec: 10, label: 'Late to the line' }, 'called twice', { wholeRun: true });
  b.do('editTime', { us: 23000000 });
  assert.equal(b.now().shownUs, 38000000);
  b.do('void', undefined, 'beam miss');
  b.run.attempts.push(attempt(2, 20.58));
  K.refresh(b.run, CFG);
  assert.equal(b.now().shownUs, 30580000, 'only the penalty of the whole run stays');
  assert.equal(b.now().marks.edited, false);
});

test('restore makes an earlier attempt count again', () => {
  const b = make(record('e16', 5, attempt(1, 24)));
  b.do('void', undefined, 'beam miss');
  b.run.attempts.push(attempt(2, 30));
  K.refresh(b.run, CFG);
  const r = b.do('restore', 1, 'the beam was right after all');
  assert.deepEqual([b.now().shownUs, b.now().marks.edited, b.run.counting], [24000000, true, 1]);
  b.undo(r.correction.id);
  assert.deepEqual([b.now().shownUs, b.run.counting, b.run.attempts[0].end], [30000000, 2, 'void']);
  assert.match(b.do('restore', 9).error, /no such attempt/);
  assert.match(b.do('restore', 2).error, /already counts/);
  const c = make(record('e1', 5, attempt(1, 24, { end: 'restarted' }), attempt(2, 30)));
  const back = c.do('restore', 1);
  assert.equal(c.now().shownUs, 24000000);
  c.undo(back.correction.id);
  assert.deepEqual([c.now().shownUs, c.run.attempts[0].end], [30000000, 'restarted']);
});

test('setStatus: exclusion, DNS and back', () => {
  const b = make(record('e7', 5, attempt(1, 20)));
  const r = b.do('setStatus', 'EXC', 'wrong tyres');
  assert.deepEqual([b.now().status, b.now().shownUs, b.now().reason], ['EXC', null, 'wrong tyres']);
  b.do('setStatus', 'ok', 'measured again');
  assert.deepEqual([b.now().status, b.now().shownUs], ['ok', 20000000]);
  assert.match(b.undo(r.correction.id).error, /later change/);
  b.do('setStatus', 'MT');
  assert.equal(b.now().shownUs, 120000000);
  assert.match(b.do('setStatus', 'lost').error, /not known/);
  const none = make(record('e8', 5));
  assert.match(none.do('setStatus', 'ok').error, /no time/);
  none.do('setStatus', 'DNS', 'no show');
  assert.equal(none.now().status, 'DNS');
});

test('undo restores before and marks undoneBy; refused when a later change depends on it', () => {
  const b = make(record('e18', 5, attempt(1, 21.66)));
  const p = b.do('penalty', { sec: 5, label: 'Penalty' }),
    off = b.do('removePenalty', p.correction.id);
  assert.match(b.undo(p.correction.id).error, /removed later/);
  const u = b.undo(off.correction.id);
  assert.equal(b.now().shownUs, 26660000);
  assert.deepEqual([u.audit.action, u.audit.before.stageShown, u.audit.after.stageShown], ['undo', '21.66', '26.66']);
  assert.equal(b.run.corrections.find((c: Any) => c.id === off.correction.id).undoneBy, u.correction.id);
  assert.equal(b.run.corrections.length, 3, 'nothing is deleted');
  assert.match(b.undo(off.correction.id).error, /already undone/);
  b.undo(p.correction.id);
  assert.equal(b.now().shownUs, 21660000);
  // undoing the undo of the removal
  const again = make(record('e18', 5, attempt(1, 21.66, jumped)));
  const rem = again.do('removePenalty', 'e18@5/jump2');
  const un = again.undo(rem.correction.id);
  again.undo(un.correction.id);
  assert.equal(again.now().shownUs, 21660000);
  // a void whose re-run already counts
  const v = make(record('e16', 5, attempt(1, 24)));
  const vo = v.do('void');
  v.run.attempts.push(attempt(2, 20));
  K.refresh(v.run, CFG);
  assert.match(v.undo(vo.correction.id).error, /re-run already counts/);
  // an accept
  const a = make(record('e1', 5, attempt(1, 24)));
  const ac = a.do('accept', undefined, undefined);
  a.undo(ac.correction.id);
  assert.equal(a.run.accepted, false);
  const e1 = a.do('editTime', { us: 21000000 });
  a.do('editTime', { us: 22000000 });
  assert.match(a.undo(e1.correction.id).error, /later change/);
});

test('recalculate after changing minLapSec re-derives the laps from raw', () => {
  // a car that is quicker than the shortest lap: every other crossing was a ghost, so the run went on to max time
  const strict = cfgOf({ ...LOOP, overrides: { timing: { minLapSec: 13 } } }),
    right = cfgOf({ ...LOOP, overrides: { timing: { minLapSec: 5 } } });
  const raw = [0.2, 12, 24, 36].map(t => cross('lap', t));
  const a: Any = {
    n: 1,
    kind: 'timed',
    raw,
    greenUs: G,
    end: 'maxTime',
    cut: { us: G + 120e6, kind: 'maxTime', why: 'maxTime', by: 'timer' },
    notes: [],
    wall: 0
  };
  a.timing = R.derive(a, strict);
  const b = make(K.refresh({ ...K.newRun('e7', 1), attempts: [a] }, strict), right);
  assert.equal(b.now().status, 'MT', 'other settings alone change nothing');
  const r = b.do('recalculate', undefined, undefined);
  assert.deepEqual([b.now().status, b.now().measuredUs, b.run.attempts[0].timing.laps.length], ['ok', 36000000, 3]);
  b.undo(r.correction.id);
  assert.deepEqual([b.now().status, b.run.attempts[0].end], ['MT', 'maxTime']);
  const all = K.recalculateEvent([b.run], () => right);
  assert.deepEqual(all.changes.map((c: Any) => [c.runId, c.before.status, c.after.status, c.after.measuredUs]), [['e7@1', 'MT', 'ok', 36000000]]); // prettier-ignore
  assert.equal(b.now().status, 'MT', 'the event itself is not changed');
  assert.deepEqual(K.recalculateEvent(all.runs, () => right).changes, []);
});

test('corrections refused on a final event until unlock', () => {
  const run = record('e7', 5, attempt(1, 20));
  const no = K.apply(run, { kind: 'penalty', value: { sec: 5 }, reason: 'x' }, who(), { cfg: CFG, locked: true });
  assert.match(no.error, /Unlock the event first/);
  assert.match(K.undo(run, 'x', who(), { cfg: CFG, locked: true }).error, /Unlock/);
  assert.equal(K.apply(run, { kind: 'penalty', value: { sec: 5 }, reason: 'x' }, who(), { cfg: CFG }).error, undefined);
});

test('audit entries carry who, when, before, after and reason', () => {
  const run = record('e14', 2, attempt(1, 26, { end: 'open', raw: [cross('start', 0.2)] }));
  run.attempts[0].end = 'finished';
  const r = K.apply(run, { kind: 'typeTime', value: { us: 27100000, from: 'stopwatch' }, reason: 'split 2 beam missed; stopwatch' }, who('Director', 1234), { cfg: CFG }); // prettier-ignore
  const { correctionId, ...a } = r.audit;
  assert.equal(correctionId, r.correction.id);
  assert.deepEqual(a, {
    wall: 1234,
    by: 'Director',
    action: 'typeTime',
    entryId: 'e14',
    stage: 2,
    runId: 'e14@2',
    before: { status: null, stageShown: null, manual: false },
    after: { status: 'ok', stageShown: '27.10', manual: true },
    reason: 'split 2 beam missed; stopwatch'
  });
  assert.equal(run.corrections.length, 0, 'the old record is not touched');
  assert.equal(K.official(r.run, CFG).marks.M, true);
});

test('a missed stage counts by its base result until a real run takes its place', () => {
  const run = K.refresh({ ...K.newRun('e20', 5), base: { status: 'MT', reason: 'missed', wall: 5 } }, CFG);
  const o = K.official(run, CFG);
  assert.deepEqual([o.status, o.shownUs, o.reason, o.accepted, U.fmtStage(o.shownUs)], ['MT', 120000000, 'missed', true, '120.00']);
  run.attempts.push(attempt(1, 21));
  K.refresh(run, CFG);
  assert.deepEqual([K.official(run, CFG).shownUs, run.accepted], [21000000, false]);
});

test('undo last skips entries already undone', () => {
  const H = require('../renderer/rally/hall.js'),
    W = require('./fixtures/rally/winter-event.ts');
  const hall = H.create({ event: { ...W.event('now'), state: 'running' }, nowUs: 0, wall: 1 }),
    ctx = { nowUs: 1, wall: 2, by: 'Director' },
    shown = () => hall.results().find((r: Any) => r.runId === 'e11@2').shownUs;
  hall.typeTimes([{ entryId: 'e11', stage: 2, us: 26580000 }], 'timeCard', 'no board', ctx);
  for (const sec of [1, 2, 4]) hall.correct('e11@2', { kind: 'penalty', value: { sec, label: 'P' + sec }, reason: 'x' }, ctx);
  assert.equal(shown(), 33580000);
  // the middle one by hand, then the newest that is left, twice
  hall.undo(hall.audit().filter((a: Any) => a.action === 'penalty')[1].id, ctx);
  assert.equal(shown(), 31580000);
  hall.undoLast(ctx);
  assert.equal(shown(), 27580000);
  hall.undoLast(ctx);
  assert.equal(shown(), 26580000);
  assert.equal(hall.audit().filter((a: Any) => a.action === 'undo').length, 3);
  assert.equal(hall.audit().length, 7, 'nothing is deleted');
});

test('an attempt that was put back can be voided again: the newer one counts, and the undo brings it back', () => {
  const b = make(record('e7', 5, attempt(1, 20)));
  b.do('void');
  b.run = K.refresh({ ...b.run, attempts: [...b.run.attempts, attempt(2, 22)] }, CFG);
  assert.deepEqual([b.run.counting, b.now().measuredUs], [2, 22000000]);
  b.do('restore', 1);
  assert.deepEqual([b.run.counting, b.now().measuredUs], [1, 20000000]);
  b.do('void');
  assert.deepEqual([b.run.counting, b.now().status, b.now().measuredUs, b.run.attempts[0].end], [2, 'ok', 22000000, 'void']);
  assert.notDeepEqual(b.audits[b.audits.length - 1].after, {}, 'the audit trail says what changed');
  const last = b.run.corrections[b.run.corrections.length - 1].id;
  assert.equal(b.undo(last).error, undefined);
  assert.deepEqual([b.run.counting, b.now().measuredUs, b.run.attempts[0].end], [1, 20000000, 'finished']);
  // voided again, and the re-run voided too: no result at all
  b.do('void');
  b.do('void');
  assert.deepEqual([b.run.counting, b.now().status], [null, null]);
});

test('the undo of such a void waits for a newer attempt, as with any void', () => {
  const b = make(record('e7', 5, attempt(1, 20)));
  b.do('void');
  b.run = K.refresh({ ...b.run, attempts: [...b.run.attempts, attempt(2, 22)] }, CFG);
  b.do('restore', 1);
  b.do('void');
  const last = b.run.corrections[b.run.corrections.length - 1].id;
  b.run = K.refresh({ ...b.run, attempts: [...b.run.attempts, attempt(3, 21)] }, CFG);
  assert.match(b.undo(last).error, /re-run already counts/);
});

test('a restarted attempt that was put back can be voided', () => {
  const b = make(record('e7', 5, attempt(1, 20, { end: 'restarted' }), attempt(2, 22)));
  b.do('restore', 1);
  assert.deepEqual([b.run.counting, b.now().measuredUs], [1, 20000000]);
  const v = b.do('void').correction.id;
  assert.deepEqual([b.run.counting, b.run.attempts[0].end], [2, 'void']);
  b.undo(v);
  assert.deepEqual([b.run.counting, b.run.attempts[0].end], [1, 'finished']);
  b.undo(b.run.corrections[0].id);
  assert.deepEqual([b.run.counting, b.run.attempts[0].end], [2, 'restarted']);
});

test('back to its time needs a time of the car, not the max time', () => {
  const cut = attempt(1, 20, { raw: [cross('start', 0.2)], end: 'maxTime', cut: { kind: 'maxTime', us: G + 90e6, why: 'maxTime' } }),
    b = make(record('e7', 5, cut));
  assert.equal(b.now().status, 'MT');
  assert.equal(b.do('setStatus', 'ok').error, 'This run has no time: type one.');
  assert.equal(b.run.corrections.length, 0);
  // the Director made a finished run a max time: that one has its time
  const f = make(record('e7', 5, attempt(1, 20)));
  f.do('setStatus', 'MT');
  f.do('setStatus', 'ok');
  assert.deepEqual([f.now().status, f.now().measuredUs], ['ok', 20000000]);
  // a typed time, also without an attempt; and one over the max time stays max time
  const t = make(record('e7', 5));
  t.do('typeTime', { us: 30000000 });
  t.do('setStatus', 'DNS');
  t.do('setStatus', 'ok');
  assert.deepEqual([t.now().status, t.now().measuredUs], ['ok', 30000000]);
  const long = make(record('e7', 5));
  long.do('typeTime', { us: 900000000 });
  assert.equal(long.now().status, 'MT');
  assert.equal(long.do('setStatus', 'ok').error, 'Its time is over the max time, so it stays max time.');
});
