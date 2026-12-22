// The keyboard as a timing device (renderer/keyboarddevice.ts): a key per stage, and when a press counts.
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const K = require('../renderer/keyboarddevice.js'),
  D = require('../renderer/devices.js'),
  S = require('../renderer/rally/stage.js'),
  W = require('./fixtures/rally/winter-event.ts');
type Any = any; // the records of the devices and the engine as the test reads them
const STAGES: Any[] = W.STAGES.map((s: Any) => S.clean(s));
const key = (k: string, more = {}) => ({ key: k, code: '', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...more });
const own = (id: string, k: string): SF.Settings => ({ stageSources: { [id]: { device: 'ds', roles: [], key: k } } });

test('F1 to F5 in the order of the stages, or a key of its own', () => {
  assert.deepEqual(
    STAGES.map((s: Any) => K.keyOf(s, {})),
    ['F1', 'F2', 'F3', 'F4', 'F5']
  );
  assert.equal(K.keyOf({ stage: 6, id: 'x' }, {}), '', 'a sixth stage has no usual key');
  assert.equal(K.keyOf(STAGES[1], own(STAGES[1].id, 'K')), 'K');
  assert.equal(K.range(STAGES, {}), 'F1–F5');
  assert.equal(K.range(STAGES.slice(0, 2), own(STAGES[1].id, 'K')), 'F1 · K');
});

test('a key that does something else, or is the key of another stage, is refused with the reason', () => {
  assert.equal(K.whyNot('F8', STAGES[0], STAGES, {}), '');
  assert.match(K.whyNot('F2', STAGES[0], STAGES, {}), /key of stage 2 Quarry Climb/);
  assert.match(K.whyNot('N', STAGES[0], STAGES, {}), /already does something else/);
  assert.match(K.whyNot('', STAGES[0], STAGES, {}), /Choose a function key/);
  assert.equal(K.nameOf(key('Enter')), '');
  assert.equal(K.nameOf(key('é', { code: 'Digit2' })), '2');
});

test('read(): press, undo (Ctrl+Shift) and type a time (Ctrl); Shift+F1 stays Help', () => {
  const r = (k: string, more = {}, field = false, s: SF.Settings = {}) => K.read(key(k, more), STAGES, s, field);
  assert.deepEqual(r('F3'), { stage: 3, act: 'press' });
  assert.deepEqual(r('F3', { ctrlKey: true }), { stage: 3, act: 'type' });
  assert.deepEqual(r('F3', { ctrlKey: true, shiftKey: true }), { stage: 3, act: 'undo' });
  assert.equal(r('F1', { shiftKey: true }), null);
  assert.equal(r('F4', { altKey: true }), null, 'Alt+F4 closes the window');
  assert.equal(r('F3', { repeat: true }), null);
  assert.equal(r('F9'), null);
  assert.deepEqual(r('F3', {}, true), { stage: 3, act: 'press' }, 'also while a name is typed');
  assert.equal(r('F3', {}, true, { keysInFields: false }), null);
  const k = own(STAGES[1].id, 'K');
  assert.deepEqual(r('k', {}, false, k), { stage: 2, act: 'press' });
  assert.equal(r('k', {}, true, k), null, 'a letter in a text field is a letter');
  assert.equal(r('k', { ctrlKey: true }, false, k), null, 'Ctrl+K is Find');
});

test('a press counts: only while the source fails, always, or never', () => {
  assert.deepEqual([K.counts({}, true), K.counts({}, false)], [false, true]);
  assert.deepEqual([K.counts({ backupKeys: 'always' }, true), K.counts({ backupKeys: 'never' }, false)], [true, false]);
});

test('as the source of a stage: a press is the next timing point of that stage only', () => {
  const R = D.create(),
    k = K.create({ settings: () => ({}) }),
    got: Any[] = [];
  R.register(k.kind);
  const d = R.get('keyboard')!;
  assert.deepEqual([d.connected, d.inputs(STAGES[4])[0].label], [true, 'F5']);
  const b = R.bindStage(STAGES[4], [], { crossing: (c: Any) => void got.push(c), status() {}, nowUs: () => Math.round(performance.now() * 1000) }, { device: 'keyboard' }); // prettier-ignore
  k.press(5, 1000);
  k.press(2, 1010);
  k.press(5, 2500);
  assert.deepEqual(
    got.map((c: Any) => [c.stage, c.role, c.source]),
    [
      [5, 'next', 'keyboard'],
      [5, 'next', 'keyboard']
    ]
  );
  assert.equal(got[1].tUs - got[0].tUs, 1500000);
  b.off();
  k.press(5, 3000);
  assert.equal(got.length, 2);
});
