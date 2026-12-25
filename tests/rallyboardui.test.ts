'use strict';
// The page of a Rally board as HTML (renderer/rallyboardui.ts), its drawings (rallyboarddraw.ts) and the wiring articles (rallywiring.ts).
const test = require('node:test'),
  assert = require('node:assert/strict');
const K = require('../renderer/rallylink.js'),
  P = require('../renderer/rallypins.js'),
  U = require('../renderer/rallyboardui.js'),
  D = require('../renderer/rallyboarddraw.js'),
  T = require('../renderer/stagetest.js'),
  S = require('../renderer/rally/stage.js'),
  W = require('./fixtures/rally/winter-event.ts');
type Any = any; // the view as the page gives it
const STAGES = W.STAGES.map((s: Any, i: number) => S.clean(s, i + 1));
const SKETCH = { version: '1.0.0', zip: (b: string) => `SlotForgeRally-${b}-1.0.0.zip`, size: () => 90, runs: {} };
function view(o: Any = {}): Any {
  const board = o.board || 'mega';
  return {
    id: 'board:A',
    d: {
      detail: 'Mega · COM3',
      connected: true,
      status: { state: 'ok', text: 'Connected', health: ['Sketch 1.0.0 · matches', 'Clock +2 ppm, corrected'] },
      counts: '10 inputs · 21 outputs'
    },
    board,
    letter: 'A',
    name: 'Hall board',
    uid: '7F3A12C4',
    fresh: false,
    tab: 'pins',
    layout: K.readyLayouts(board)[0].layout,
    changes: [],
    changed: new Set(),
    stages: STAGES,
    places: { 1: STAGES[0].id, 2: STAGES[1].id, 3: STAGES[2].id },
    elsewhere: {},
    sketch: { ...K.sketchState(null, []), state: 'match', fw: '1.0.0', missing: [] },
    clock: (ms: number) => String(ms),
    find: { on: false, hit: null, text: '' },
    walk: null,
    slots: [],
    pressed: {},
    live: {},
    held: {},
    busy: '',
    saving: false,
    max: { 1: 120 },
    cut: true,
    marginMs: 200,
    ignoreMarshal: false,
    log: [],
    otherSketches: [],
    ...o
  };
}

test('every tab of every board makes a page, with at most one red button', () => {
  for (const board of K.BOARDS)
    for (const [tab] of U.TABS) {
      const h = U.pageHtml(view({ board, tab }), SKETCH);
      assert.ok(!/undefined|NaN|\[object/.test(h), `${board} ${tab}: ${(/.{40}(undefined|NaN|\[object).{20}/.exec(h) || [])[0]}`);
      assert.ok((h.match(/class="btn primary/g) || []).length <= 1, `${board} ${tab}`);
    }
});

test('names from people are text', () => {
  const h = U.pageHtml(view({ name: '<img src=x>', stages: [{ ...STAGES[0], name: '<b>x</b>' }] }), SKETCH);
  assert.ok(!h.includes('<img src=x>') && !h.includes('<b>x</b>'));
});

test('changes that are not on the board: the bar, and no saving while a stage runs', () => {
  assert.equal(U.saveHtml(view()), '');
  const one = U.saveHtml(view({ changes: ['A15 is now x'] }));
  assert.match(one, /1 change is<|1 change is not on the board yet/);
  assert.match(one, /data-rb-save>Save to the board/);
  assert.match(U.saveHtml(view({ changes: ['a', 'b', 'c'], busy: 'Forest Loop is running' })), /data-rb-save disabled/);
});

test('a slow pin for a beam is warned about, a marshal button is not', () => {
  const v = view(),
    slow = K.infoOf('mega').pins.find(
      (p: string) => !K.infoOf('mega').fast.has(p) && !P.used(v.layout).has(p) && !P.problem(v.layout, p, 'split1', 'mega')
    );
  assert.match(U.pinHtml(v, slow, { slot: 2, role: 'split1' }), /is not a fast pin/);
  assert.doesNotMatch(U.pinHtml(v, slow, { slot: 2, role: 'marshal' }), /is not a fast pin\./);
  assert.match(U.pinHtml(v, slow, { slot: 2, role: '' }), /data-rb-puse disabled/);
});

test('the outputs: a stage in use is left alone, the power after a marshal stop has its button', () => {
  const h = U.outputsHtml(view({ live: { 1: 'Running' }, held: { 2: 'The marshal stopped it' } }));
  assert.match(h, /Running: its outputs are left alone/);
  assert.match(h, /data-rb-count="1" disabled/);
  assert.match(h, /data-rb-count="2">/);
  assert.match(h, /data-rb-back="2"/);
  assert.ok(!/data-rb-back="1"/.test(h));
  assert.match(U.outputsHtml(view({ ignoreMarshal: true })), /Let the board only report it/);
});

test('an older sketch is amber and says what it lacks', () => {
  const h = U.sketchHtml(view({ sketch: { state: 'older', fw: '0.9.0', expects: '1.0.0', missing: ['cut'], usable: true } }), SKETCH);
  assert.match(h, /runs an older sketch/);
  assert.match(h, /the max-time cut on the board/);
});

test('the drawings have every pin of the board once', () => {
  for (const b of K.BOARDS) {
    const pins = [...D.draw(b).matchAll(/data-rb-pin="([^"]+)"/g)].map((m: Any) => m[1]).filter((p: string) => !/^Q/.test(p));
    assert.equal(new Set(pins).size, pins.length, b + ' has a pin twice');
    const gone = K.infoOf(b).pins.filter((p: string) => !pins.includes(p));
    assert.deepEqual(gone, [], b);
  }
});

test('the outputs of a stage in the sensor test', () => {
  assert.deepEqual(T.outputs(null), []);
  const free = T.outputs({ lights: '0', power: false, marshal: null, testing: false, busy: '' });
  assert.deepEqual(free.map((x: Any) => [x.id, x.tests.map((t: Any) => t[0]).join()]), [['lights', 'countdown,lights'], ['power', 'power'], ['marshal', '']]); // prettier-ignore
  assert.ok(T.outputs({ lights: '0', power: true, testing: false, busy: 'Running' }).every((x: Any) => !x.tests.length));
  assert.deepEqual(T.outputs({ power: true, testing: true, busy: '' })[0].tests, [['off', 'Stop']]);
});

test('a stage that the board does not cut at max time is named, with why', () => {
  const page = (o: object) => U.pageHtml(view({ tab: 'outputs', ...o }), SKETCH);
  assert.match(
    page({ noCut: { 1: 'its max time is over 1 hour' } }),
    /: the app cuts, not the board<\/b><small>For this stage its max time is over 1 hour/
  );
  assert.ok(!page({ noCut: { 1: '' } }).includes('the app cuts, not the board'));
  assert.ok(!page({ cut: false, noCut: { 1: 'x' } }).includes('the app cuts, not the board'), 'switched off for all');
});

test('the 74HC595 chips of a Mega or an ESP32: switched on in the page, their pins are kept, and what sat there is named', () => {
  for (const board of ['mega', 'esp32']) {
    const v = view({ board });
    assert.match(U.pageHtml(v, SKETCH), /data-rb-chips="0" aria-pressed="true">None</);
    v.layout = P.chips(
      P.change(v.layout, () => {}),
      2,
      board
    ).layout;
    const h = U.pageHtml(v, SKETCH);
    assert.match(h, /data-rb-chips="2" aria-pressed="true">2</);
    assert.match(h, /16 more outputs, Q0–Q15/);
    assert.match(h, /74HC595 chain<\/b><small>2 chips/);
    const chain = K.chainPins(board),
      free = P.free(v.layout, board);
    assert.ok(![...free.fast, ...free.rest].some((p: string) => chain.includes(p)), board);
    assert.equal(free.q.length, 16);
    assert.ok(P.problem(v.layout, chain[0], 'red1', board));
    // an output of the chain, and one chip less again
    const on = P.setRole(P.setRole(v.layout, 1, 'red1', 'Q9'), 1, 'green', 'Q1'),
      less = P.chips(on, 1, board);
    assert.deepEqual(less.lost, [{ slot: 1, role: 'red1', pin: 'Q9' }]);
    assert.equal(less.layout.slots[0].outputs.green.pin, 'Q1');
  }
  // a function on one of the four pins
  const taken = P.setRole(view().layout, 4, 'power', 'D45');
  assert.deepEqual(P.chips(taken, 1, 'mega').lost, [{ slot: 4, role: 'power', pin: 'D45' }]);
  assert.ok(!U.pageHtml(view({ board: 'uno' }), SKETCH).includes('data-rb-chips'));
});

test('an amber lamp is not offered, as nothing lights it; a layout that has one keeps it', () => {
  const v = view();
  assert.ok(!U.pinHtml(v, 'D50', { slot: 1, role: '' }).includes('data-rb-prole="amber"'));
  v.layout = P.setRole(v.layout, 1, 'amber', 'D50');
  assert.equal(K.cleanLayout(v.layout, 'mega').slots[0].outputs.amber.pin, 'D50');
  assert.ok(U.pinHtml(v, 'D50', { slot: 1, role: 'amber' }).includes('data-rb-prole="amber"'));
  assert.match(U.pageHtml(v, SKETCH), /amber \(never lit\)/);
});
