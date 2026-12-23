// What a club chooses for Hall Control (App Settings › Rally Director): the pads of the Director page, reasons, notes and keys
// (renderer/hall/hallchoices.ts, hallkeys.ts), and that nothing chosen is what the app always had.
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const C = require('../renderer/hall/hallchoices.js'),
  K = require('../renderer/hall/hallkeys.js'),
  Kb = require('../renderer/keyboarddevice.js');
type Any = any; // settings as they can come from a file
const view = { state: 'Idle', held: false, attempt: null, commands: ['call', 'next'], next: ['e2'], group: 'A', expected: null };
const key = (k: string, more: object = {}) => ({ key: k, code: '', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...more }); // prettier-ignore
const read = (k: string, settings: Any, more: object = {}, busy = false) => K.read(key(k, more), 5, busy, { stages: [{ stage: 1, id: 'a' }], settings }); // prettier-ignore

test('nothing chosen: the usual pads, reasons, notes and keys', () => {
  for (const s of [null, undefined, {}, { directorPads: 'x', hallReasons: 5, hallNotes: [], hallKeys: 'C' }] as Any[]) {
    assert.deepEqual(C.pads(s), ['call', 'practice', 'start', 'stop', 'max', 'accept', 'rerun', 'next', 'note', 'type', 'correct']);
    assert.equal(C.reasons(s, 'void'), C.REASONS.void);
    assert.deepEqual(C.notes(s).map((n: Any) => n.kind), ['deslot', 'carPutBack', 'barrier', 'offTrack', 'marshalSlow', 'beamMiss']); // prettier-ignore
    assert.deepEqual(Object.values(K.keysOf(s)), ['C', 'P', 'Space', 'Esc', 'B', 'Enter', 'R', 'N', 'M', 'T', 'G', 'A']);
  }
});
test('the chosen pads, in their usual order; a pad that does not exist is left out', () => {
  assert.deepEqual(C.pads({ directorPads: ['dnf', 'stop', 'nothing', 'call'] }), ['call', 'stop', 'dnf']);
  assert.deepEqual(C.pads({ directorPads: [] }), [], 'none at all is a choice too');
});
test('own reasons and notes: clean lines, at most twelve, and an empty list is the usual one', () => {
  const s: Any = { hallReasons: { void: [' Power  cut ', '', 'Power cut', 5, 'x'.repeat(200)], max: [] }, hallNotes: { off: ['deslot'], own: 'Lost a wheel\n\n Spun ' } }; // prettier-ignore
  assert.deepEqual(C.reasons(s, 'void'), ['Power cut', 'x'.repeat(80)]);
  assert.equal(C.reasons(s, 'max'), C.REASONS.max);
  assert.equal(C.lines(Array.from({ length: 30 }, (_, i) => 'r' + i)).length, 12);
  assert.deepEqual(C.notes(s).map((n: Any) => [n.kind, n.label]).slice(-2), [['other', 'Lost a wheel'], ['other', 'Spun']]); // prettier-ignore
  assert.ok(!C.notes(s).some((n: Any) => n.kind === 'deslot'));
});
test('settings.hallKeys is read: the cap shows the key, and the key does it', () => {
  const s = { hallKeys: { call: 'X', stop: '0' } };
  assert.deepEqual(K.caps(view, false, s).slice(0, 4).map((c: Any) => c.key), ['X', 'P', 'Space', '0']); // prettier-ignore
  assert.deepEqual(read('x', s), { on: 'desk', cap: 'call' });
  assert.deepEqual(read('0', s, { code: 'Numpad0' }), { on: 'desk', cap: 'stop' });
  assert.deepEqual(read('X', s, { shiftKey: true }), { on: 'pickCar' });
  assert.equal(read('c', s), null, 'the old key does nothing');
  assert.equal(read('Escape', s), null);
  assert.deepEqual(read('Escape', s, { shiftKey: true }, true), { on: 'hall', what: 'stop' }, 'the hall stop never moves');
  assert.equal(read('x', s, {}, true), null, 'a letter in a field is a letter');
});
test('two actions never share a key, whatever is in the settings', () => {
  const swap = K.keysOf({ hallKeys: { call: 'P', practice: 'C' } });
  assert.deepEqual([swap.call, swap.practice], ['P', 'C']);
  const taken = K.keysOf({ hallKeys: { call: 'P', accept: 'P', start: 'F3', stop: 'ctrl' } });
  assert.deepEqual([taken.call, taken.practice, taken.accept, taken.start, taken.stop], ['P', '', 'Enter', 'Space', 'Esc']);
});
test('which key can be chosen', () => {
  const stages = [{ stage: 1, id: 'a' }],
    s = { hallKeys: { call: 'X' }, stageSources: { a: { device: '', roles: [], key: 'K' } } };
  assert.match(K.whyNot('P', 'call', s, stages), /key of Practice/);
  assert.match(K.whyNot('K', 'call', s, stages), /timing key of stage 1/);
  assert.match(K.whyNot(K.nameOf(key('F5')), 'call', s, stages), /Choose a letter/);
  assert.equal(K.whyNot('C', 'next', s, stages), '', 'the old key of Call car is free');
  // (and the timing key of a stage stays off the keys of the desks)
  const hall = [{ stage: 1, id: 'a', name: 'Forest' }];
  assert.match(Kb.whyNot('X', hall[0], hall, s), /already does something/);
  assert.equal(Kb.whyNot('C', hall[0], hall, s), '');
});
test('Championship points on the Director page: a button that is off until the club turns it on, with its own steps', () => {
  assert.ok(!C.forPhones({}).pads.includes('points'));
  const d = C.forPhones({ directorPads: ['points'], padChamp: [3, 0.5] });
  assert.deepEqual([d.pads, d.pointSteps], [['points'], [0.5, 3]]);
});
test('what a phone gets', () => {
  const d = C.forPhones({ padSeconds: [3], directorPads: ['stop'], hallReasons: { dnf: ['Broken'] } });
  assert.deepEqual([d.pads, d.steps, d.reasons.dnf], [['stop'], [3], ['Broken']]);
});
export type {};
