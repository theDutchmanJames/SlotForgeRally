'use strict';
// 2.4.0: the last screens in the new look: the startup window (start lights), Circuit design (the file as a drop card, no ring around the body), the
// record tables (a note wraps), an empty Results and Records (a card), the race folders with the Lane Desk off.
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('fs'),
  path = require('path');
const R = path.join(__dirname, '..', 'renderer');
const read = (f: string) => fs.readFileSync(path.join(R, f), 'utf8');

test('the startup window: the checkered strip, the five start lights as a standing start (reds one by one, then green) instead of the bar, the font of the app allowed, the reds held when motion is reduced', () => {
  const html = read('startup.html'),
    css = read('startup.css');
  assert.match(html, /font-src 'self'/);
  assert.ok(
    html.includes(
      '<div class="lights" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>'
    ),
    'the five start lights'
  );
  assert.ok(html.includes('<h1>Starting SlotForge Rally…</h1>') && html.includes('assets/brand/rally-wordmark-dark.svg'));
  assert.ok(html.includes('<div class="check" aria-hidden="true"></div>'));
  assert.ok(!html.includes('class="progress"'));
  assert.match(css, /@media\(prefers-reduced-motion:reduce\)\{\.lights i:nth-child\(n\)\{animation:none;background:#ff3b3f/);
  assert.match(css, /BarlowCondensed-BoldItalic\.ttf/);
});

