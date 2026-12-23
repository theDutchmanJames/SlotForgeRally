// SlotForge Rally: which stage a widget shows (renderer/stagebinding.ts): this screen's, a fixed one, or the active one.
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const B = require('../renderer/stagebinding.js'),
  Sample = require('../renderer/rallysample.js');
const SEC = 1000000;
// stages in a state, with the number and moment of their last change
const st = (stage: number, state: string, kind: string, n: number, sec: number) => ({ stage, state, change: { n, kind, us: sec * SEC } });

test('the standard is the stage of the screen; the choice is kept in the options and only when it is another one', () => {
  assert.deepEqual(B.of({}), { from: 'screen', stage: 1, hold: 8, lane: 0 });
  assert.deepEqual(B.of({ opt: { stageFrom: 'nonsense', stageNo: 99, stageHold: '' } }), { from: 'screen', stage: 20, hold: 8, lane: 0 });
  const w = { type: 'x', opt: { ring: false } };
  assert.deepEqual(B.set(w, { from: 'fixed', stage: 4 }), { type: 'x', opt: { ring: false, stageFrom: 'fixed', stageNo: 4 } });
  assert.deepEqual(B.set(B.set(w, { from: 'follow', hold: 12 }), { from: 'screen' }), w);
  assert.deepEqual(w, { type: 'x', opt: { ring: false } }, 'the widget itself is not changed');
  assert.deepEqual(B.OPTIONS.map((o: { key: string }) => o.key), ['stageFrom', 'stageNo', 'stageHold', 'stageLane']); // prettier-ignore
});

test('a screen without a stage says so; a fixed stage that is not there too; one stage needs no choice', () => {
  const stages = [st(1, 'Idle', 'idle', 1, 0), st(2, 'Idle', 'idle', 1, 0)],
    of = (opt: object, screen: number | null, list = stages) => B.resolve(B.of({ opt }), list, B.screen(screen), 0);
  assert.deepEqual(of({}, 2), { stage: 2 });
  assert.deepEqual(of({}, null), { stage: null, why: 'No stage set for this screen' });
  assert.equal(of({}, 7).why, 'This rally has no stage 7.');
  assert.deepEqual(of({ stageFrom: 'fixed', stageNo: 1 }, 2), { stage: 1 });
  assert.equal(of({ stageFrom: 'fixed', stageNo: 6 }, 2).why, 'This rally has no stage 6.');
  assert.deepEqual(of({}, null, stages.slice(0, 1)), { stage: 1 });
  assert.equal(of({}, 1, []).stage, null);
});

test('follow: opens at the car on the clock, jumps to what just happened, and holds it', () => {
  let s = [st(1, 'CarCalled', 'call', 1, 100), st(4, 'Running', 'split', 3, 90), st(5, 'Countdown', 'countdown', 2, 80)],
    f = B.follow(null, s, 100 * SEC);
  assert.equal(f.stage, 4, 'the running car, not the one that was only called');
  assert.equal(B.follow(f, s, 105 * SEC), f, 'nothing new: the same object');
  // stage 5 starts; the hold of 8 s is over at 108
  s = [s[0], s[1], st(5, 'Running', 'start', 3, 104)];
  assert.equal(B.follow(f, s, 104 * SEC).stage, 4);
  f = B.follow(f, s, 108 * SEC);
  assert.equal(f.stage, 5);
  // stage 4 finishes while 5 is held, and comes back after it
  s = [s[0], st(4, 'Finished', 'finish', 4, 110), s[2]];
  assert.equal(B.follow(f, s, 112 * SEC).stage, 5);
  f = B.follow(f, s, 116 * SEC);
  assert.equal(f.stage, 4);
  assert.equal(B.follow(f, s, 200 * SEC).stage, 4, 'it does not go back to a change it has seen');
});

test('follow: a running stage is never left for a quieter one', () => {
  let s = [st(1, 'Idle', 'idle', 1, 0), st(4, 'Running', 'start', 1, 10)],
    f = B.follow(null, s, 10 * SEC);
  s = [st(1, 'CarCalled', 'call', 2, 12), s[1]];
  f = B.follow(f, s, 60 * SEC);
  assert.equal(f.stage, 4);
  // the run ends and is held; then the call on stage 1 is worth showing
  s = [s[0], st(4, 'Finished', 'finish', 2, 61)];
  f = B.follow(f, s, 61 * SEC);
  assert.equal(B.follow(f, s, 68 * SEC).stage, 4);
  assert.equal(B.follow(f, s, 69 * SEC).stage, 1);
  // and a stage that only went quiet is no reason to jump
  s = [st(1, 'Idle', 'idle', 3, 80), s[1]];
  const g = B.follow(null, s, 90 * SEC);
  assert.equal(g.stage, 4);
  assert.equal(B.follow(g, [st(1, 'Closed', 'closed', 4, 95), s[1]], 120 * SEC).stage, 4);
});

test('follow: a new change on the stage itself holds it again; a stage that is gone is left', () => {
  const s = [st(1, 'Running', 'start', 1, 10), st(2, 'Finished', 'finish', 1, 5)],
    f = B.follow(null, s, 10 * SEC),
    again = B.follow(f, [st(1, 'Finished', 'finish', 2, 17), st(2, 'Running', 'start', 2, 16)], 17 * SEC);
  assert.deepEqual([again.stage, again.sinceUs], [1, 17 * SEC]);
  assert.equal(B.follow(f, [s[1]], 20 * SEC).stage, 2);
});

test('the widgets of one screen that hold as long jump together', () => {
  const { frame, nowUs } = Sample.frame('now'),
    scr = B.screen(1),
    follow = B.of({ opt: { stageFrom: 'follow' } });
  assert.equal(B.resolve(follow, frame.stages, scr, nowUs).stage, 5, 'the newest of the cars on the clock');
  assert.deepEqual(Object.keys(scr.follow), ['8']);
  assert.equal(B.resolve(follow, frame.stages, scr, nowUs).stage, 5);
  B.resolve(B.of({ opt: { stageFrom: 'follow', stageHold: 20 } }), frame.stages, scr, nowUs);
  assert.deepEqual(Object.keys(scr.follow), ['8', '20']);
});

test('layouts: which ones need the stage of the screen, and a copy for the next stage', () => {
  const isStage = (w: { type: string }) => w.type === 's',
    own = { widgets: [{ type: 'h' }, { type: 's' }] },
    fixed = { widgets: [{ type: 's', opt: { stageFrom: 'fixed', stageNo: 4 } }] };
  assert.deepEqual([B.needsStage(own, isStage), B.needsStage(fixed, isStage)], [true, false]);
  assert.deepEqual(
    [B.scopeOf(own, isStage), B.scopeOf(fixed, isStage), B.scopeOf({ ...own, scope: 'hall' }, isStage)],
    ['stage', 'hall', 'hall']
  );
  assert.equal(B.next(fixed.widgets[0], 5).opt.stageNo, 5);
  assert.equal(B.next(B.next(fixed.widgets[0], 5), 5), null);
  assert.equal(B.next({ opt: {} }, 5), null);
});
export type {};
