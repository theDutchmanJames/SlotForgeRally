// Hall Control: the ten key caps in every run state, and where a key goes (renderer/hall/hallkeys.ts).
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const K = require('../renderer/hall/hallkeys.js'),
  Desk = require('../renderer/rally/desk.js');
const { ALLOWED } = Desk;

const STATES = ['Idle', 'CarCalled', 'Practice', 'Ready', 'Countdown', 'JumpStart', 'Running', 'Finished', 'MaxTime', 'DNF', 'Void', 'Closed']; // prettier-ignore
// what the engine says a desk can do in a state (hall.view)
const view = (state: string, more: object = {}) => ({
  state,
  held: false,
  attempt: ['Idle', 'CarCalled', 'Void', 'Closed', 'Ready'].includes(state) ? null : 1,
  commands: Object.keys(ALLOWED).filter(c => ALLOWED[c].includes(state) && !['continueRun', 'lateToLine', 'restart'].includes(c) && !(c === 'rerun' && state === 'Running')), // prettier-ignore
  next: ['e2', 'e3'],
  group: 'A',
  expected: null,
  ...more
});
// 'call practice* …': the enabled caps, * the next action
const row = (d: object, flying = false) => K.caps(d, flying).filter((c: { enabled: boolean }) => c.enabled).map((c: { id: string; act: boolean }) => c.id + (c.act ? '*' : '')).join(' '); // prettier-ignore

test('every desk has the same ten caps in the same order, in every state', () => {
  for (const s of STATES)
    assert.deepEqual(
      K.caps(view(s)).map((c: { key: string }) => c.key),
      ['C', 'P', 'Space', 'Esc', 'B', 'Enter', 'R', 'N', 'M', 'T'],
      s
    );
});
test('what each state can use, and its next action', () => {
  const want: Record<string, string> = {
    Idle: 'call* next type',
    CarCalled: 'call practice* start next type',
    Practice: 'start* stop note type',
    Ready: 'start* stop max type',
    Countdown: 'stop note',
    JumpStart: 'start* note',
    Running: 'stop max note type',
    Finished: 'accept* rerun next note type',
    MaxTime: 'accept* rerun next note type',
    DNF: 'accept* rerun next note type',
    Void: 'call* type',
    Closed: ''
  };
  for (const s of STATES) assert.equal(row(view(s)), want[s], s);
  assert.equal(row(view('Idle', { next: [] })), 'call type', 'a free stage: a car can be chosen, nothing is due');
  assert.equal(row(view('Running', { held: true, commands: ['continueRun', 'stop', 'breakdown', 'rerun', 'note'] })), 'start* stop max rerun note type'); // prettier-ignore
});
test('a cap only sends commands the engine allows in that state', () => {
  for (const s of STATES)
    for (const c of K.caps(view(s)))
      if (c.does?.commands) assert.ok(ALLOWED[c.does.commands[0]].includes(s), `${c.id} in ${s}: ${c.does.commands[0]}`);
});
test('the words of the caps follow the state', () => {
  const label = (d: object, id: string, flying = false) => K.caps(d, flying).find((c: { id: string }) => c.id === id).label;
  assert.deepEqual(['Practice', 'Countdown', 'Running'].map(s => label(view(s), 'stop')), ['Stop', 'Abort', 'Stop']); // prettier-ignore
  assert.equal(label(view('Running'), 'start', true), 'Arm');
  assert.equal(label(view('JumpStart'), 'start'), 'Restart');
  assert.equal(label(view('Finished'), 'type'), 'Correct');
  assert.equal(label(view('Running', { held: true }), 'start'), 'Continue');
});

const key = (k: string, more: object = {}) => ({
  key: k,
  code: '',
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...more
});
test('letters go to the focused desk, Ctrl and a number choose it', () => {
  const caps = Object.fromEntries(['c', 'p', ' ', 'Escape', 'b', 'Enter', 'r', 'n', 'm', 't'].map(k => [k, K.read(key(k), 5).cap]));
  assert.deepEqual(Object.values(caps), ['call', 'practice', 'start', 'stop', 'max', 'accept', 'rerun', 'next', 'note', 'type']);
  assert.deepEqual(K.read(key('C'), 5), { on: 'desk', cap: 'call' }, 'also with Caps Lock');
  assert.deepEqual(K.read(key('4', { ctrlKey: true, code: 'Digit4' }), 5), { on: 'focus', stage: 4 });
  assert.equal(K.read(key('6', { ctrlKey: true, code: 'Digit6' }), 5), null);
  assert.equal(K.read(key('c', { ctrlKey: true }), 5), null, 'Ctrl+C stays copy');
  assert.deepEqual(K.read(key('Tab'), 5), { on: 'nextDesk' });
  assert.deepEqual(K.read(key('g'), 5), { on: 'hall', what: 'slot' });
});
test('F1 to F5 are the timing keys of their own stage, also in a field; Shift+F1 is Help', () => {
  for (let n = 1; n <= 5; n++)
    for (const busy of [false, true]) assert.deepEqual(K.read(key('F' + n), 5, busy), { on: 'timing', stage: n });
  assert.equal(K.read(key('F1', { shiftKey: true }), 5), null);
  assert.equal(K.read(key('F4'), 3), null, 'no fourth stage');
  assert.equal(K.read(key('F2', { repeat: true }), 5), null, 'a key that is held down is one crossing');
});
test('a stage can have another key; with Ctrl a time is typed, with Ctrl and Shift the last press is taken back', () => {
  const own = { stages: [{ stage: 1, id: 'a' }, { stage: 2, id: 'b' }], settings: { stageSources: { b: { device: '', roles: [], key: 'K' } } } }; // prettier-ignore
  assert.deepEqual(K.read(key('k'), 2, false, own), { on: 'timing', stage: 2 });
  assert.equal(K.read(key('F2'), 2, false, own), null);
  assert.equal(K.read(key('k'), 2, true, own), null, 'a letter in a field is a letter');
  assert.deepEqual(K.read(key('F1', { ctrlKey: true }), 2, false, own), { on: 'timing', stage: 1, act: 'type' });
  assert.deepEqual(K.read(key('F1', { ctrlKey: true, shiftKey: true }), 2, false, own), { on: 'timing', stage: 1, act: 'undo' });
});
test('while something is typed only the timing keys and the hall stop count', () => {
  for (const k of ['c', ' ', 'Enter', 'Escape', 'g', 'Tab']) assert.equal(K.read(key(k), 5, true), null, k);
  assert.deepEqual(K.read(key('Escape', { ctrlKey: true }), 5, true), { on: 'hall', what: 'stop' });
  assert.deepEqual(K.read(key('Escape', { shiftKey: true }), 5), { on: 'hall', what: 'stop' });
});
export type {};
