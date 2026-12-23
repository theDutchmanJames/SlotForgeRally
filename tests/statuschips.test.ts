'use strict';
// Phase 1 status on Home: problems that used to pass without a word are chips that open the page where they are put right.
const { test } = require('node:test'),
  assert = require('node:assert/strict');
/** a status chip of the Home tab (homestats.ts chips): what it is about, its words, its state and the page it opens */
interface HomeChipTest {
  key: string;
  text: string;
  state: string;
  go: string;
}
const HS = require('../renderer/homestats');
const base = { hardware: 'trackmate', trackmate: true, netOn: false, hasSetup: false, drivers: 1, cars: 1, tracks: 1 };

test('nothing wrong: no problem chips', () => {
  const keys = HS.chips(base).map((c: HomeChipTest) => c.key);
  assert(!keys.includes('unused') && !keys.includes('library'));
});

test('connected timing hardware that is not in use is a warning chip that opens Timing Hardware', () => {
  const c = HS.chips({ ...base, unused: ['DS Electronics'] }).find((x: HomeChipTest) => x.key === 'unused');
  assert.equal(c.text, 'DS Electronics is connected but not counting laps');
  assert.equal(c.state, 'warn');
  assert.equal(c.go, 'hardware');
  assert.equal(HS.chips({ ...base, unused: ['DS Electronics', 'Arduino Nano'] }).find((x: HomeChipTest) => x.key === 'unused').text, 'DS Electronics and Arduino Nano are connected but not counting laps');
});


// (2.4.0, Status Lights) the chips are in the drop-down of the status lights of the main menu now: mainbar.js passes both, racecheck.js makes them buttons
test('the lights know no lap race; the checks of a lap race make such chips buttons that open the page where they are put right', () => {
  const { code, has } = require('./source.cjs'),
    mainbar = code('renderer/mainbar.js'),
    RC = require('../renderer/racecheck.js');
  assert(!mainbar.includes('HomeStats'), 'the lights of the main menu are about the rally (home/homepage.ts status), also before Home has read it');
  const none = RC.build({ rally: { name: '', running: false, stages: 0, timed: 0, timing: [], next: [], network: [], foot: '' } });
  assert.equal(none.word, 'No rally');
  assert(!/race/i.test(RC.lightsHtml(none, false).replace(/<[^>]*>/g, '')) && !RC.panelHtml(none).includes('race setup'), 'no words of the lap race');
  assert(has(mainbar, "connections: 'sharing'"));
  const c = RC.build({ chips: HS.chips({ ...base, unused: ['DS Electronics'] }) }),
    html = RC.panelHtml(c);
  assert(html.includes('DS Electronics is connected but not counting laps'));
  assert(!html.includes('waiting in Paddock'));
  assert(html.includes('data-st-go="hardware"'));
});
