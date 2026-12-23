'use strict';
// App Settings › Timing Hardware (renderer/hwdesk.js, hwdeskview.js): the big card of a DS or Trackmate, its sections as tabs, Diagnostics behind a switch, the
// lane order found by driving a car over each lane, the Forgotten devices, the DS serial settings remembered. No page of a lap race any more.
const test = require('node:test'),
  assert = require('node:assert/strict');
const D = require('../renderer/hwdesk.js');
const { code, has } = require('./source.cjs');

test('the devices with a page of their own here', () => {
  assert.deepEqual(
    D.DEVICES.map((d: { id: string }) => d.id),
    ['trackmate', 'ds'],
    'no Other page, no oXigen page, no page of a sketch for the lap race'
  );
  for (const id of ['arduino', 'nano', 'uno', 'mega']) assert.equal(D.deviceOf(id), null);
  assert.deepEqual(D.deviceOf('ds').diag, ['guide', 'monitor', 'check'], 'the DS capture tools are Diagnostics');
});

test('the big card', () => {
  const h = D.heroHtml({
    id: 'trackmate',
    slim: true,
    kicker: 'Lap counter',
    name: 'Trackmate',
    tone: 'off',
    state: 'Not connected',
    facts: [['Lane 1 → stage 2', '']],
    actions: [{ id: 'connect', label: 'Connect', primary: true }]
  });
  assert.match(h, /<section class="hd-hero slim "/);
  assert.match(h, /<h1>Trackmate<\/h1>/);
  assert.match(h, /Lane 1 → stage 2/);
  assert.match(h, /data-hd-act="connect"/);
});

test('finding the lane order: one car over each lane in turn; what changes; a lane done again', () => {
  const W = D.orderStart(4, [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.equal(D.orderHit(W, 0), true);
  assert.equal(D.orderHit(W, 2), true);
  assert.equal(D.orderHit(W, 2), false, 'a sensor already taken');
  D.orderHit(W, 1);
  let r = D.orderResult(W);
  assert.equal(r.done, false);
  D.orderHit(W, 3);
  r = D.orderResult(W);
  assert.equal(r.done, true);
  assert.deepEqual(r.map.slice(0, 4), [0, 2, 1, 3], 'sensor B is lane 3, sensor C is lane 2');
  assert.equal(new Set(r.map).size, 8, 'every lane once');
  assert.deepEqual(r.changes.map(D.changeText), [
    'Lane 2 is sensor C. It was set to sensor B.',
    'Lane 3 is sensor B. It was set to sensor C.'
  ]);
  D.orderRedo(W, 1);
  assert.deepEqual([W.step, W.sensors], [1, [0]]);
  assert.match(D.orderStepsHtml(W), /class="hd-step done"[^]*sensor A[^]*class="hd-step now"/);
});

test('forgotten devices, and the page: the desk in App Settings, section tabs, Diagnostics, DS serial remembered, retired drivers', () => {
  assert.match(D.forgottenHtml([]), /No forgotten devices/);
  assert.match(
    D.forgottenHtml(['2341:0043'], () => 'Arduino Uno'),
    /<b>Arduino Uno<\/b><small>USB 2341:0043[^]*data-hd-unforget="2341:0043">Ask again/
  );
  const app = code('renderer/app.js'),
    view = code('renderer/hwdeskview.js'),
    rail = code('renderer/generalpage.js'),
    ds = code('renderer/dsui.js');
  assert(has(app, 'return renderTimingDesk(box);'));
  assert(!app.includes("['other', 'Other']") && !app.includes('id="hw-use"'), 'no dropdown, no Other page');
  assert(has(view, 'await DESK_CONNECT[id]();'), 'Connect connects');
  assert(has(view, "if (!tabs.some(t => t.id === state.hwSub)) state.hwSub = 'desk';"), 'a page that is gone opens the Timing Desk');
  assert(!/lap race|Counts the laps|setTimingHw|timingChosen|overview/i.test(view), 'nothing here is about a lap race');
  assert(
    has(
      view,
      'state.settings = await api.setSettings({ hwIgnored: (state.settings.hwIgnored || []).filter(k => k !== b.dataset.hdUnforget) });'
    )
  );
  assert(has(view, 'state.settings = await api.setSettings({ [dev.map]: r.map });'), 'the lane order is saved as the lane map');
  assert(has(rail, "secTabs: '#hwhero',") && has(rail, "bar.className = 'sr-sectabs';"), 'the sections of an interface as tabs');
  assert(has(rail, 'dev.diag.includes(id)'), 'Diagnostics sections only when switched on');
  assert(has(ds, 'api.setSettings({ dsSerial: dsc.cfg })') && has(ds, 'state.settings.dsSerial'), 'the DS serial settings are remembered');
  const html = code('renderer/index.html');
  assert(html.includes('hwdesk.js') && html.includes('hwdeskview.js'));
});
