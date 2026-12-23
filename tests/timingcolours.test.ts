'use strict';
// Timing Colours (frame.ts): a widget's own colours, or those of its layout, reach its style.
const test = require('node:test'),
  assert = require('node:assert/strict');

test('Timing Colours: theme colours add nothing; My colours put the four colours (and text that reads on them) on the widget', () => {
  const F = require('../renderer/frame.js');
  assert.equal(F.timingColours({}, {}), '');
  const css = F.timingColours({ appearance: { tcSource: 'custom', tcSlowColor: '#ff8a1f', tcBestColor: 'red;}' } }, {});
  assert.match(css, /--tc-slow:#ff8a1f;--tc-slow-ink:#0b0d10/);
  assert.match(css, /--tc-best:#a44bf5;--tc-best-ink:#ffffff/, 'a damaged colour falls back to the default');
  // the layout's colours, and a widget's own winning over them
  assert.match(F.timingColours({}, { widgetAppearance: { tcSource: 'custom', tcPbColor: '#00ff00' } }), /--tc-pb:#00ff00/);
  // setting them keeps a widget's original frame (as Lap Highlights do)
  assert.equal(F.timingColours({ appearance: { tcSource: 'theme' } }, {}), '');
});
export type {};
