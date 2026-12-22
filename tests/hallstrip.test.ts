// The race strip while a rally runs (DATA §10.3; renderer/hall/hallstrip.ts), and its place in the main bar and the tabs.
process.env.TZ = 'UTC';
const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');
const Scene = require('../tools/qa/fixtures/hall-scene.cts'),
  H = require('../renderer/rally/hall.js'),
  Run = require('../renderer/hall/hallrun.js'),
  Store = require('../renderer/hall/hallstore.js'),
  Bar = require('../renderer/hall/hallbar.js'),
  Strip = require('../renderer/hall/hallstrip.js');
const read = (f: string) => fs.readFileSync(path.join(__dirname, '..', 'renderer', f), 'utf8');

const x = Scene.at2043(),
  clock = Run.clock({ wall: x.wall, us: x.snapshot.nowUs, rate: 0 }),
  s = Run.create({ hall: H.restore(x.snapshot, x.snapshot.nowUs), clock, store: Store.memory() });
const now = () => {
  const sc = s.scene(3);
  return Strip.text(sc, Bar.liveValues(sc, sc.view.nowUs));
};
test('the strip of 20:43', () => {
  assert.equal(
    now(),
    'Winter Stages · Slot 4 of 5 · 4 Snow Pass #12 lap 3/4 34.17 · 5 Harbour Sprint #5 countdown · 1 #14 practice · 3 #15 called · Leader #3 Pieter Jansen 1:59.79 · Back to the stages' // prettier-ignore
  );
});
test('Back to the stages is dimmed inside Hall Control only', () => {
  const sc = s.scene(3);
  assert.match(Strip.html(sc, true), /data-hall-back disabled/);
  assert.doesNotMatch(Strip.html(sc, false), /disabled/);
});
test('a free stage is not in the strip, a finished run is', () => {
  s.command(4, 'stop');
  assert.match(now(), /4 Snow Pass #12 34\.17 ·/);
  assert.doesNotMatch(now(), /Quarry/);
});
test('the red tab comes before the groups, and Help is on Shift+F1', () => {
  assert.match(read('app.js'), /hallOpen\(\) \? \[\['hall', 'Hall Control', 'hall'\]\] : \[\]/);
  assert.match(read('mainbar.js'), /const GROUPS = \[\s*\['hall'\],/);
  assert.match(read('helpdesk.js'), /ev\.key !== 'F1' \|\| !ev\.shiftKey/);
  assert.doesNotMatch(read('help.js') + read('helpview.js'), /<b>F1<\/b>|<kbd>F1<\/kbd>/);
});
export type {};
