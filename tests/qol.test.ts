'use strict';
// The small quality-of-life batch of 2.5.2 (docs/qol-2026-11-26.md: A1–A6, B1, C1, C2, D1; B2 and B3, Draw lanes and Clear all, were taken out again).
const test = require('node:test'),
  assert = require('node:assert/strict');
const { code, has } = require('./source.cjs');

test('C2: in a choice dialog the arrow keys move the choice and Enter answers', () => {
  const D = code('renderer/dialogs.js');
  assert(has(D, "const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[ev.key];"));
  assert(has(D, "} else if (ev.key === 'Enter') {"));
});

test('Timing Screen in a light theme: the columns fade into white, with dark text', () => {
  const css = code('renderer/styles.css');
  assert(has(css, "html[data-header-brand-ink='dark'] .hm-grid .hm-cell>.card.hm-ts{color:var(--ink);--tsm:color-mix(in srgb,var(--muted) 70%,var(--ink));"));
  assert(has(css, 'linear-gradient(180deg,color-mix(in srgb,var(--a) 24%,var(--panel)),var(--panel) 74%)'));
  assert(has(code('renderer/themeui.js'), "root.dataset.headerBrandInk = custom"), 'the page says when its panels are light');
});

