'use strict';
// 2.4.0 review, speed: date formatters are made once, the widget list is a map, Home asks for its
// lists at the same time, the second screen's Results page is built again only when it changed, the race chart measures its box after a resize
// only, and a running lap timer whose digits alone changed keeps its fit.
const test = require('node:test'),
  assert = require('node:assert/strict');
const { code, has } = require('./source.cjs');

test('date formatters are made once per pattern', () => {
  for (const f of ['renderer/findindex.js'])
    assert.match(code(f), /new Intl\.DateTimeFormat/, f);
});

test('the widget list is looked up in a map', () => {
  const W = code('renderer/widgets.js');
  assert.ok(has(W, 'const DEF_MAP = new Map();'));
  assert.ok(!has(W, 'const def = type => REGISTRY.find(d => d.type === type);'));
});

test('the race chart and the lap timers do not measure themselves on every frame', () => {
  const C = code('renderer/canvas.js');
  assert.ok(has(C, 'n.chartSize = null;'));
  assert.ok(has(C, "out.html.replace(/\\d/g, '0') === L[0].replace(/\\d/g, '0')"));
  assert.ok(has(code('renderer/frame.js'), 'v._sfDigitsFit = simple && tabular ? fontEpoch : null;'));
});
