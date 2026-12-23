// The countdowns of the live screens (rallywidgets.ts: On stage now, the slot timer) follow the rule of Hall Control (halltext.ts away): a clock below
// 24 hours, then the days.
process.env.TZ = 'UTC';
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const R = require('../renderer/rallywidgets.js'),
  F = require('../renderer/rallyframe.js');
type Any = any; // a frame of the sample, changed for the test
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(); // prettier-ignore
const MIN = 60000;

// a widget with the end of the slot (and the next one) this many minutes away
function say(type: string, endMin: number, nextMin: number | null = null): string {
  const S: Any = R.sampleState('now', 4),
    f = structuredClone(S.rally),
    now = F.wallAt(f, S.nowUs);
  f.slot.endWall = now + endMin * MIN;
  f.slot.nextWall = nextMin === null ? null : now + nextMin * MIN;
  return text(R.content({ type, opt: {} }, { ...S, rally: f }).html);
}

test('the slot timer: minutes, hours, days; never below zero', () => {
  for (const [min, want] of [
    [12, '12:00 left'],
    [0.5, '0:30 left'],
    [62.5, '1:02:30 left'],
    [23 * 60, '23:00:00 left'],
    [34 * 1440, '34 days left']
  ] as [number, string][])
    assert.match(say('raslot', min), new RegExp(`(^| )${want}`), String(min));
  assert.match(say('raslot', -10), /(^| )0:00 left/);
});
test('the time until the next slot too', () => {
  assert.match(say('raslot', -1, 5), /(^| )5:00 until slot/);
  assert.match(say('raslot', -1, 3 * 1440), /(^| )3 days until slot/);
});
test('the head of On stage now', () => {
  assert.match(say('raonstage', 34 * 1440), /34 days left/);
});
