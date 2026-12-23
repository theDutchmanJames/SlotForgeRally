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

test('Head to head counts the podiums of each in the races together, and the run of races in a row one finished ahead, the latest first', () => {
  const H = require('../renderer/homestats.js');
  const race = (date: string, order: [string, number][]) => ({ sessionType: 'race', date, standings: order.map(([id, pos]) => ({ driverId: id, pos, best: 6600 + pos })) });
  const r = H.headToHead({ sessions: [race('2026-11-07', [['a', 1], ['b', 2]]), race('2026-10-30', [['c', 1], ['a', 2], ['x', 3], ['b', 4]]), race('2026-10-20', [['b', 1], ['a', 2]]), race('2026-10-10', [['a', 1], ['b', 2]])], driverIds: ['a', 'b'], driverName: (x: string) => x });
  assert.deepEqual(r.wins, [[0, 3], [1, 0]]);
  assert.deepEqual(r.podiums, [[0, 4], [3, 0]], 'a 4th place is no podium');
  assert.deepEqual(r.run, [[0, 2], [0, 0]], 'the run ends at the first race the other was ahead');
});

test('Personal bests on the grid give the car and the day of the lap', () => {
  const H = require('../renderer/homestats.js');
  const laps = [{ sessionType: 'race', trackId: 't', driverId: 'a', carId: 'c1', time: 6600, date: '2026-11-01' }, { trackId: 't', driverId: 'a', carId: 'c2', time: 6574, date: '2026-11-07' }];
  const g = H.gridBests({ laps, trackId: 't', grid: [{ driverId: 'a', color: '#f00' }], driverName: () => 'A', carName: (id: string) => ({ c2: 'Audi' } as Record<string, string>)[id] });
  assert.equal(g[0].time, 6574);
  assert.equal(g[0].car, 'Audi');
  assert.equal(g[0].date, '2026-11-07');
});

test('Timing Screen in a light theme: the columns fade into white, with dark text', () => {
  const css = code('renderer/styles.css');
  assert(has(css, "html[data-header-brand-ink='dark'] .hm-grid .hm-cell>.card.hm-ts{color:var(--ink);--tsm:color-mix(in srgb,var(--muted) 70%,var(--ink));"));
  assert(has(css, 'linear-gradient(180deg,color-mix(in srgb,var(--a) 24%,var(--panel)),var(--panel) 74%)'));
  assert(has(code('renderer/themeui.js'), "root.dataset.headerBrandInk = custom"), 'the page says when its panels are light');
});

