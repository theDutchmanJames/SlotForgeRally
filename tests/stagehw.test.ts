// The pages of Timing Hardware for the hall (renderer/stagehw.ts, stagetest.ts, portpicker.ts, connectcard.ts), without a screen.
const { test } = require('node:test'),
  assert = require('node:assert/strict');
type Any = any; // the records of the devices and the engine as the test reads them
const T = require('../renderer/stagetest.js'),
  D = require('../renderer/devices.js'),
  DF = require('../renderer/devicefacts.js'),
  K = require('../renderer/keyboarddevice.js'),
  VH = require('../renderer/virtualhall.js'),
  LB = require('../renderer/lapboxes.js'),
  Src = require('../renderer/stagesources.js'),
  Hw = require('../renderer/stagehw.js'),
  Ports = require('../renderer/portpicker.js'),
  Card = require('../renderer/connectcard.js'),
  S = require('../renderer/rally/stage.js'),
  Ds = require('../renderer/dstiming.js'),
  Hardware = require('../renderer/hardware.js'),
  Fake = require('./fixtures/rally/fakeboard.ts'),
  W = require('./fixtures/rally/winter-event.ts');
const STAGES: Any[] = W.STAGES.map((s: Any) => S.clean(s));
const text = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(); // prettier-ignore

let settings: Any = {};
const boards = Fake.create([Fake.HALL, Fake.B], DF.of('board')),
  link = Ds.createLink({ now: () => performance.now() });
D.register(boards.kind);
D.register(LB.ds({ link, settings: () => ({ ...settings, dsType: 'ds200' }), lanes: Ds.lanes, typeName: Hardware.dsTypeName, actions: { port: () => 'COM4' } })); // prettier-ignore
D.register(VH.create().kind);
D.register(K.create({ settings: () => settings }).kind);
link.setConnected(true, 'ds200');
const night = () => {
  let s: Any = {};
  [
    ['board:A', 0],
    ['board:A', 1],
    ['board:A', 2],
    ['ds', 3],
    ['board:B', 4]
  ].forEach(([device, i]: Any) => {
    s = { stageSources: Src.assign(s, STAGES[i], { device }, STAGES) };
    s = { stageSources: Src.patch(s, STAGES[i], { tested: 1 }) };
  });
  return s;
};
const now = { now: 100000, wall: 0, last: () => null };
const desk = (s: Any, o: Any = {}) => Hw.deskHtml(Src.views(s, STAGES), s, { ...now, ...o });

test('the walk through a stage: every sensor once, the time between them, a lap over a lap line', () => {
  const t = T.create([{ role: 'start' }, { role: 'split1' }, { role: 'finish' }]);
  assert.equal(T.next(t), 0);
  T.hit(t, 0, 1000);
  T.hit(t, 1, 4080);
  assert.deepEqual([T.next(t), T.gaps(t), T.passed(t)], [2, [3080, null], false]);
  T.hit(t, 2, 8190);
  assert.deepEqual([T.passed(t), T.clean(t), T.gaps(t)], [true, true, [3080, 4110]]);
  const loop = T.create([{ role: 'lap' }]);
  T.hit(loop, 0, 0);
  T.hit(loop, 0, 11860);
  assert.equal(loop.lap, 11860);
});

test('two pulses for one car, and two sensors that are swapped, are found', () => {
  const t = T.create([{ role: 'lap', lane: 1 }, { role: 'lap', lane: 2 }]); // prettier-ignore
  T.hit(t, 0, 0);
  T.hit(t, 1, 1800);
  T.hit(t, 1, 1814);
  assert.deepEqual([t.seen[1].n, t.seen[1].double, T.passed(t), T.clean(t)], [1, 14, true, false]);
  const x = T.create([{ role: 'start' }, { role: 'split1' }, { role: 'finish' }]);
  T.hit(x, 0, 0);
  T.hit(x, 2, 900);
  assert.deepEqual(x.swap, { got: 2, want: 1 });
  T.hit(x, 1, 1500);
  assert.equal(x.swap, null, 'it was seen after all');
});

test('the Timing Desk: a card per stage with its source, a light per role, what the device can do and the backup key', () => {
  const html = desk(night(), { title: 'Winter Stages' }),
    cards = html.split('<article').slice(1).map(text);
  assert.equal(cards.length, 5);
  assert.match(text(html), /5 stages, 3 sources, all answering/);
  assert.match(text(html), /Hall board stages 1–3 · DS-200 stage 4 · Board B stage 5 · keys F1–F5 as backup/);
  assert.match(
    cards[1],
    /Quarry Climb.*Hall board Mega · COM3 4 ms Start A9 Split 1 A10 Split 2 A11 Finish A12.*Power relay.*Marshal ready.*F2$/
  );
  assert.match(cards[3], /DS-200 lane 1 · COM4 listening.*No lights No power control Max time: clock only/);
  assert.match(cards[4], /Older sketch|older sketch/);
  assert.match(html, /<span class="num">F1–F5<\/span>/, 'numbers in the number font');
});

test('the desk while the event runs: the run state, the clock, the lights and the roles that are next', () => {
  const live = (n: number) => (n === 5 ? { text: 'Countdown', tone: 'warn', running: true, clock: '0.00', armed: [{ role: 'start' }], reds: 2, power: false } : null); // prettier-ignore
  const five = desk(night(), { live }).split('<article')[5];
  assert.match(text(five), /Countdown.*0\.00.*Power off/);
  assert.equal((five.match(/<b class="r">/g) || []).length, 2);
  assert.match(five, /sh-rl armed"><i><\/i><b>Start/);
});

test('when something is wrong the card says it, with the button that puts it right', () => {
  let s = night();
  const q = s.stageSources;
  boards.set('B', false);
  let html = desk(s, { lost: { 'board:B': new Date(2026, 11, 22, 19, 44, 10).getTime() } });
  assert.match(text(html), /4 of 5 stages timed/);
  assert.match(
    text(html.split('<article')[5]),
    /Board B stopped answering 19:44:10 Not timed Keyboard F5 took over backup Reconnect Board B/
  );
  assert.doesNotMatch(desk({ ...s, backupKeys: 'never' }), /took over/, 'not when the keys are off');
  boards.set('B', true);
  s = { stageSources: { ...q, 'twin-ridge': { ...q['twin-ridge'], roles: q['twin-ridge'].roles.filter((r: Any) => r.lane !== 2) }, 'forest-loop': { device: 'ds', roles: [{ role: 'lap', device: 'ds', input: 'lane:2' }] } } }; // prettier-ignore
  html = desk(s);
  assert.match(text(html.split('<article')[3]), /Lap line · lane 2 has no sensor Role missing.*Give it a sensor/);
  assert.match(html.split('<article')[1], /Flying start needed[^]*data-sh-flying="forest-loop"/);
  assert.match(text(desk({})), /0 of 5 stages timed.*Choose what times it/);
  assert.match(text(Hw.deskHtml([], {}, now)), /No stages yet/);
});

test('names from the outside are text, never markup', () => {
  const bad = S.clean({ ...STAGES[0], name: '<img src=x onerror=1>', colour: 'red;}' }),
    v = Src.views(night(), [bad]);
  for (const html of [
    Hw.deskHtml(v, {}, now),
    Hw.testHtml(v, bad.id, null),
    Hw.keysHtml(v, {}),
    Hw.sourceHtml(v[0], null, D.all(), { stages: [bad], settings: {} })
  ]) {
    // prettier-ignore
    assert.ok(!html.includes('<img'), 'escaped');
    assert.ok(!html.includes('red;}'));
  }
});

test('Devices: a row per device with its stages, the boards first, the keyboard last', () => {
  const s = night(),
    rows = Hw.devicesHtml(D.all(), Src.views(s, STAGES), s, [{ key: '1A86:7523', info: {}, hint: 'CH340', board: true }]).split('<article').slice(1).map(text); // prettier-ignore
  assert.deepEqual(rows.map((r: string) => /(Hall board|Board B|DS-200|Virtual hall|Keyboard)/.exec(r)![1]), ['Hall board', 'Board B', 'DS-200', 'Virtual hall', 'Keyboard']); // prettier-ignore
  assert.match(rows[0], /1 2 3 10 inputs · 21 outputs Sketch 1\.1\.0 · matches/);
  assert.match(rows[2], /4 lane 1 · lane 2 free/);
  assert.match(rows[4], /1 2 3 4 5 backup keys Keys F1–F5/);
});

test('the lanes of a DS: only stages it can time, and what it cannot do is said first', () => {
  const s = night(),
    html = Hw.lanesHtml(D.get('ds'), Src.views(s, STAGES), now);
  assert.match(
    text(html),
    /What it cannot do.*No start lights or standing start.*No power control and no max-time cut.*No point-to-point stage/
  );
  const options = [
    ...html
      .split('data-sh-lane="lane:2"')[1]
      .split('</select>')[0]
      .matchAll(/<option[^>]*>([^<]*)/g)
  ].map(m => m[1]);
  assert.deepEqual(options, ['Not used', '1 Forest Loop · lap line', '3 Twin Ridge · lap line · lane 1', '3 Twin Ridge · lap line · lane 2', '4 Snow Pass · lap line']); // prettier-ignore
  assert.match(html, /value="snow-pass\|\|lap" selected/);
  link.setConnected(false);
  assert.match(text(Hw.lanesHtml(D.get('ds'), Src.views({}, STAGES), now)), /No DS yet.*Connect a DS/);
  link.setConnected(true, 'ds200');
});

test('the window of a stage: a device that cannot time it cannot be picked; saving waits for a whole source', () => {
  const [v] = Src.views({}, [STAGES[1]]),
    o = { stages: STAGES, settings: {} };
  const html = Hw.sourceHtml(v, null, D.all(), o);
  assert.match(html, /value="ds" disabled/);
  assert.match(text(html), /only has lap lines: Quarry Climb needs a start and a finish sensor/);
  assert.match(html, /data-sh-save disabled/);
  const src = Src.assign({}, STAGES[1], { device: 'board:A' }, STAGES)['quarry-climb'];
  assert.doesNotMatch(Hw.sourceHtml(v, src, D.all(), o), /data-sh-save disabled/);
  assert.match(Hw.sourceHtml(v, { ...src, roles: src.roles.slice(1) }, D.all(), o), /data-sh-save disabled/);
});

test('the ports: the ones in use are named and cannot be picked; two that look the same are not guessed', () => {
  const list = [
    { portId: '1', portName: 'COM3', displayName: 'Arduino Mega', vendorId: 0x2341, productId: 0x42 },
    { portId: '2', portName: 'COM4', displayName: 'USB Serial', vendorId: 0x403, productId: 0x6001 },
    { portId: '3', portName: 'COM9', displayName: 'USB Serial', vendorId: 0x403, productId: 0x6001 }
  ];
  assert.deepEqual(Ports.inUse(list, [{ name: 'Hall board', usb: '2341:0042' }]), { 1: 'Hall board' });
  assert.deepEqual(Ports.inUse(list, [{ name: 'DS-200', usb: '0403:6001' }]), {}, 'COM4 or COM9?');
  assert.deepEqual(Ports.inUse(list, [{ name: 'DS-200', usb: '0403:6001', port: 'COM9' }]), { 3: 'DS-200' });
  assert.deepEqual(Ports.inUse(list, [{ name: 'DS-200', usb: '0403:6001' }, { name: 'Trackmate', usb: '0403:6001' }]), { 2: 'DS-200', 3: 'Trackmate' }); // prettier-ignore
  const html = Ports.listHtml(list, { 1: 'Hall board' }, ['0403:6001'], '2');
  assert.match(html, /data-port="1" aria-checked="false" disabled/);
  assert.match(text(html), /Hall board, already connected In use/);
  assert.match(text(html), /COM4 USB Serial USB 0403:6001 · just plugged in New/);
});

test('the Connect card: looking, connected, and what to look at when nothing answers', () => {
  assert.match(Card.html('Connect a DS', { is: 'looking', text: 'Opening COM7…' }), /sh-cstate looking/);
  const none = Card.html('Connect a DS', { is: 'none', title: 'COM7 did not answer', checklist: ['Is it on?'], error: '<b>' });
  assert.match(none, /&lt;b&gt;/);
  assert.match(none, /data-cc="again"[^]*data-cc="myself"/);
});
