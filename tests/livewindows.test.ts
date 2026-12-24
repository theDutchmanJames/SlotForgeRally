// The live screens: the windows on their monitors (livewindows.ts, with made-up windows and monitors), the screens as data (screenset.ts), what a screen
// shows moment by moment (liveplayer.ts), and the rally on its way to the other screens (rallyshare.ts).
process.env.TZ = 'UTC';
const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  { EventEmitter } = require('node:events');
const L = require('../main/livewindows.js'),
  S = require('../renderer/screenset.js'),
  P = require('../renderer/liveplayer.js'),
  Share = require('../renderer/rallyshare.js'),
  Sample = require('../renderer/rallysample.js');
type Any = any; // made-up windows and monitors, and frames changed by hand

const display = (id: number, label: string, x: number, width = 1920, height = 1080) => ({ id, label, internal: id === 1, scaleFactor: 1, bounds: { x, y: 0, width, height } }); // prettier-ignore
const LAPTOP = display(1, 'Laptop', 0),
  TV = display(2, 'TV', 1920, 3840, 2160),
  DELL = display(3, 'Dell', 5760);
class Win extends EventEmitter {
  dead = false;
  full = false;
  sent: Any[] = [];
  shownAs = '';
  o: Any;
  constructor(o: Any) {
    super();
    this.o = o;
  }
  webContents = Object.assign(new EventEmitter(), { send: (...a: Any[]) => this.sent.push(a) });
  isDestroyed() { return this.dead; } // prettier-ignore
  destroy() { if (!this.dead) { this.dead = true; this.emit('closed'); } } // prettier-ignore
  close() { this.destroy(); } // prettier-ignore
  setFullScreen(on: boolean) { this.full = on; this.emit(on ? 'enter-full-screen' : 'leave-full-screen'); } // prettier-ignore
  isFullScreen() { return this.full; } // prettier-ignore
  showInactive() { this.shownAs = 'inactive'; } // prettier-ignore
  show() { this.shownAs = 'active'; } // prettier-ignore
  focus() {}
  maximize() {}
  getBounds() { return { x: 0, y: 0, width: 1200, height: 800 }; } // prettier-ignore
}
// `stuck`: the page of a window does not arrive
function hall(list = [LAPTOP, TV, DELL], stuck: (n: number) => boolean = () => false) {
  const screen: Any = Object.assign(new EventEmitter(), { list, getAllDisplays: () => screen.list, getPrimaryDisplay: () => LAPTOP, getDisplayMatching: () => LAPTOP }), // prettier-ignore
    windows: Any[] = [],
    labels: Any[] = [],
    later: [() => void, number][] = [],
    log = { states: [] as Any[], closed: [] as string[], awake: [] as boolean[] },
    m = L.createLiveWindows({
      screen,
      makeWindow: (o: Any) => (windows.push(new Win(o)), windows[windows.length - 1]),
      load: (w: Any, hash: string) =>
        void ((w.hash = hash), stuck(windows.length) || (w.emit('ready-to-show'), w.webContents.emit('did-finish-load'))),
      makeLabel: (o: Any, html: string) => (labels.push(Object.assign(new Win(o), { html })), labels[labels.length - 1]),
      mainWindow: () => new Win({}),
      changed: (s: Any) => log.states.push(s),
      closedByHand: (id: string) => log.closed.push(id),
      awake: (on: boolean) => log.awake.push(on),
      now: () => 1000,
      later: (f: () => void, ms: number) => later.push([f, ms])
    });
  const settle = () => later.splice(0).forEach(([f]) => f());
  return { m, screen, windows, labels, log, settle, plug: (x: Any[]) => ((screen.list = x), screen.emit('display-removed'), screen.emit('display-metrics-changed'), settle()) }; // prettier-ignore
}
const on = (d: ReturnType<typeof display>, no: number) => ({ id: d.id, no, name: d.label, w: d.bounds.width, h: d.bounds.height });
const make = (more: Any, others: Any[] = []) => S.make({ others, ...more });
const status = (m: Any, id: string) => m.state().screens.find((s: Any) => s.id === id).state;
// the pages of these screens say what they show, as each does with its first picture
const drawn = (m: Any, ...ids: string[]) =>
  ids.forEach(id => assert.ok(m.setShown(id, { what: 'layout', layout: 'rally-standings', index: 0 })));

test('every screen opens on its own monitor, full screen, without taking the keyboard', () => {
  const { m, windows, log } = hall(),
    a = make({ monitor: on(TV, 2) }),
    b = make({ monitor: on(DELL, 3), full: false }, [a]);
  m.apply([a, b]);
  assert.deepEqual(windows.map(w => [w.hash, w.o.x >= 5760 ? 3 : w.o.x >= 1920 ? 2 : 1, w.full, w.shownAs]), [['live=' + a.id, 2, true, 'inactive'], ['live=' + b.id, 3, false, 'inactive']]); // prettier-ignore
  assert.deepEqual(log.awake, [true], 'the monitors stay awake');
  assert.deepEqual(m.state().displays.map((d: Any) => [d.no, d.name, d.main]), [[1, 'Laptop', true], [2, 'TV', false], [3, 'Dell', false]]); // prettier-ignore
  m.apply([{ ...a, name: 'Hall' }, b]);
  assert.equal(windows.length, 2, 'another setting does not open it again');
  m.apply([a, { ...b, on: false }]);
  assert.deepEqual([windows[1].dead, status(m, b.id), log.closed], [true, 'closed', []], 'switched off: closed, and not by hand');
  m.closeAll();
  assert.deepEqual([windows.every(w => w.dead), log.awake], [true, [true, false]]);
});
test('a screen without a monitor takes a free one, never full screen over the main window', () => {
  const { m, windows } = hall([LAPTOP, TV]),
    a = make({}),
    b = make({}, [a]);
  m.apply([a, b]);
  assert.deepEqual(windows.map(w => [w.o.x >= 1920, w.full]), [[true, true], [false, false]]); // prettier-ignore
  assert.ok(windows[1].o.width < 1920);
});
test('a monitor that goes: its screen waits, and opens again when it is back', () => {
  const { m, windows, plug, log } = hall(),
    a = make({ monitor: on(TV, 2) }),
    b = make({ monitor: on(DELL, 3) }, [a]);
  m.apply([a, b]);
  drawn(m, a.id, b.id);
  plug([LAPTOP, TV]);
  assert.deepEqual([windows[0].dead, windows[1].dead, status(m, a.id), status(m, b.id)], [false, true, 'showing', 'waiting']);
  assert.deepEqual([m.state().change, log.closed], ['Display 3 gone', []]);
  // (Windows can give it another id)
  plug([LAPTOP, TV, { ...DELL, id: 77 }]);
  assert.equal(status(m, b.id), 'opening', 'a new window: nothing is drawn yet');
  drawn(m, b.id);
  assert.deepEqual([windows.length, status(m, b.id), m.state().change], [3, 'showing', 'Display 77 plugged in'.replace('77', '3')]);
  assert.equal(m.state().displays.find((d: Any) => d.id === 77).no, 3, 'it keeps its number');
  // the Director puts it on the laptop meanwhile
  plug([LAPTOP, TV]);
  m.apply([a, { ...b, monitor: on(LAPTOP, 1) }]);
  drawn(m, b.id);
  assert.deepEqual([status(m, b.id), windows[3].full], ['showing', false]);
});
test('a window closed by hand switches its screen off; Esc there stays when something else changes', () => {
  const { m, windows, log } = hall(),
    a = make({ monitor: on(TV, 2) });
  m.apply([a]);
  assert.equal(m.fullscreen(windows[0].webContents, false), false);
  m.apply([{ ...a, name: 'TV' }]);
  assert.equal(windows[0].full, false);
  windows[0].close();
  assert.deepEqual([log.closed, status(m, a.id)], [[a.id], 'closed']);
});
test('identify: a big number on every monitor for three seconds, names escaped', () => {
  const { m, labels, settle } = hall([LAPTOP, { ...TV, label: '<img onerror=x>' }]);
  assert.equal(m.identify(null), 2);
  assert.ok(labels[0].html.includes('<b>1</b>') && labels[1].html.includes('<b>2</b>'));
  assert.ok(labels[1].html.includes('&lt;img onerror=x&gt;') && !labels[1].html.includes('<img'));
  assert.ok(labels[1].o.x > 1920);
  labels.forEach(w => w.emit('ready-to-show'));
  assert.ok(labels.every(w => !w.dead));
  settle();
  assert.ok(labels.every(w => w.dead));
  const a = make({ monitor: { ...on(TV, 2), name: '<img onerror=x>' }, name: 'Hall' });
  m.apply([a]);
  m.identify(a.id);
  assert.ok(labels.length === 3 && labels[2].html.includes('Screen 2 · Hall'));
});
test('what a window says it shows is checked', () => {
  const { m } = hall(),
    a = make({ monitor: on(TV, 2) });
  m.apply([a]);
  assert.equal(m.setShown(a.id, { what: 'layout', layout: 'rally-matrix', stage: null, index: 1, leftMs: 5000.4, evil: 1 }), true);
  assert.deepEqual(m.state().screens[0].shown, { what: 'layout', layout: 'rally-matrix', stage: null, index: 1, leftMs: 5000 });
  for (const bad of [{ what: 'x', layout: 'a' }, { what: 'layout', layout: '<b>' }, 'layout', 7])
    assert.equal(m.setShown(a.id, bad), false);
  assert.equal(m.setShown('nobody', { what: 'idle', layout: 'name' }), false);
});
test('how a screen keeps up: only of a screen that is open, with its number and its age, and gone with its window', () => {
  const { m, windows } = hall(),
    a = make({ monitor: on(TV, 2) });
  m.apply([a]);
  const w = windows[0];
  assert.deepEqual(m.figuresOf(w), { no: a.no, figures: null, age: 0 });
  assert.equal(m.setFigures(a.id, { on: true, since: 1 }), true);
  assert.deepEqual(m.figuresOf(w).figures, { on: true, since: 1 });
  for (const bad of [null, 'x', 7, { big: 'x'.repeat(5000) }]) assert.equal(m.setFigures(a.id, bad), false);
  assert.equal(m.setFigures('nobody', { on: true }), false);
  assert.equal(m.figuresOf({}), null);
  m.apply([{ ...a, on: false }]);
  assert.equal(m.setFigures(a.id, { on: true }), false);
});
test('a command waits for its answer, and says so when none comes', async () => {
  const sent: Any[] = [],
    asker = L.createAsker((id: number, c: Any) => (sent.push([id, c]), c.stage !== 9), 40);
  const a = asker.ask({ stage: 1 });
  asker.answer(sent[0][0], { ok: true, secret: 1 });
  assert.deepEqual(await a, { ok: true });
  assert.match((await asker.ask({ stage: 2 })).error, /did not answer/);
  assert.match((await asker.ask({ stage: 9 })).error, /No rally is open/);
});

// ---- the screens as data ----
test('settings from anywhere are cleaned', () => {
  assert.equal(S.clean(null), null);
  assert.equal(S.clean({ id: '<b>' }), null);
  const s = S.clean({ id: 'a', name: ' x\u0000y '.repeat(30), layout: '../x', stage: 99, zoom: 1e9, finishSec: -4, kind: 'evil', items: [{ layout: 'ok', sec: 1e9 }, { layout: '<' }], monitor: { id: 'x' } }); // prettier-ignore
  assert.deepEqual([s.layout, s.stage, s.zoom, s.finishSec, s.kind, s.items, s.monitor], [S.HALL, null, S.ZOOM.max, S.FINISH.min, 'window', [{ layout: 'ok', sec: S.SEC.max }], null]); // prettier-ignore
  assert.ok(s.name.length <= 60);
  assert.equal(S.cleanSet({ screens: [{ id: 'a' }, { id: 'a' }, 4] }).screens.length, 1);
});
test('a set per event; a new event can take the screens of the last one', () => {
  const a = make({});
  let store = S.put(undefined, { eventId: 'e1', screens: [a], paused: false });
  store = S.put(store, { eventId: 'e2', screens: [], paused: false });
  assert.deepEqual([S.setOf(store, 'e1').screens.length, S.setOf(store, 'e3').screens.length, S.last(store, 'e2').eventId], [1, 0, 'e1']);
  for (let i = 0; i < 50; i++) store = S.put(store, { eventId: 'n' + i, screens: [], paused: false });
  assert.equal(store.sets.length, S.MAX.sets);
});
test('the standard set: the hall on the first free monitor, a clock per stage on the others', () => {
  const displays = [{ id: 1, no: 1, name: 'a', w: 1, h: 1, main: true }, { id: 2, no: 2, name: 'b', w: 1, h: 1 }, { id: 3, no: 3, name: 'c', w: 1, h: 1 }], // prettier-ignore
    list = S.standard([{ stage: 1 }, { stage: 2 }], displays);
  assert.deepEqual(list.map((s: Any) => [s.no, s.layout, s.stage, s.monitor?.id ?? null, s.on]), [[2, S.HALL, null, 2, true], [3, S.SIDE, 1, 3, true], [4, S.SIDE, 2, null, false]]); // prettier-ignore
});
test('what is wrong: a monitor that is gone, a stage-side screen without a stage', () => {
  const a = make({ monitor: on(TV, 2) }),
    b = make({ layout: S.SIDE }, [a]),
    state = {
      displays: [],
      checked: 0,
      change: '',
      screens: [
        { id: a.id, state: 'waiting' },
        { id: b.id, state: 'showing' }
      ]
    },
    side = (id: string) => id === S.SIDE;
  assert.deepEqual(S.troubles({ eventId: '', screens: [a, b], paused: false }, state, side), [{ id: a.id, what: 'monitor' }, { id: b.id, what: 'stage' }]); // prettier-ignore
  assert.deepEqual(
    S.troubles(
      {
        eventId: '',
        screens: [
          { ...a, on: false },
          { ...b, stage: 2 }
        ],
        paused: false
      },
      state,
      side
    ),
    []
  );
});

// ---- what a screen shows ----
const SIDE = (id: string) => id === S.SIDE;
const frame = (stages: Any[], id = 'e') => ({ event: { id }, stages: stages.map((s, i) => ({ stage: i + 1, state: 'Idle', runs: 1, change: { n: 0, kind: 'idle', us: 0 }, ...s })) }); // prettier-ignore
const list = [
  { layout: 'rally-hall-overview', sec: 10 },
  { layout: 'rally-matrix', sec: 5 }
];

test('a playlist takes turns by time, and stands still when it is paused', () => {
  const p = P.create(make({ playlist: true, items: list }), SIDE),
    f = frame([{}]);
  assert.deepEqual(p.step(0, f), { what: 'layout', layout: 'rally-hall-overview', stage: null, index: 0, until: 10000 });
  assert.equal(p.step(9999, f), p.step(9999, f), 'the same view while nothing changes');
  assert.equal(p.step(10000, f).layout, 'rally-matrix');
  assert.equal(p.step(12000, f, true).until, null);
  assert.equal(p.step(60000, f, true).layout, 'rally-matrix');
  assert.equal(p.step(60000, f).until, 63000, 'it goes on with what was left');
  assert.equal(p.step(63000, f).layout, 'rally-hall-overview');
});
test('a finish jumps in for its seconds, one after the other, and the playlist goes on with what was left', () => {
  const p = P.create(make({ playlist: true, items: list, finishSec: 4 }), SIDE);
  const end = (n: number, us = 0) => ({ state: 'Finished', change: { n, kind: 'finish', us } });
  p.step(0, frame([end(3), {}]));
  assert.equal(p.step(6000, frame([end(3), {}])).what, 'layout', 'an old finish does not come up again');
  assert.deepEqual(p.step(7000, frame([end(4, 2), end(1, 1)])), { what: 'finish', layout: 'finish', stage: 2, index: 0, until: 11000 });
  assert.equal(p.step(11000, frame([end(4, 2), end(1, 1)])).stage, 1, 'the next one');
  const back = p.step(15000, frame([end(4, 2), end(1, 1)]));
  assert.deepEqual([back.what, back.until], ['layout', 18000]);
  // a new countdown there ends it at once
  p.step(15100, frame([end(4, 2), end(2, 9)]));
  assert.equal(p.step(15200, frame([end(4, 2), { state: 'Countdown', change: { n: 3, kind: 'countdown', us: 0 } }])).what, 'layout');
  const off = P.create(make({ finish: false }), SIDE);
  off.step(0, frame([end(1)]));
  assert.equal(off.step(1, frame([end(2)])).what, 'layout');
});
test('hold while a run is live: back to the first layout and stay there', () => {
  const p = P.create(make({ playlist: true, items: list, hold: true }), SIDE);
  p.step(0, frame([{}]));
  assert.equal(p.step(10000, frame([{}])).index, 1);
  assert.equal(p.step(11000, frame([{ state: 'Running' }])).index, 0);
  assert.equal(p.step(90000, frame([{ state: 'Running' }])).index, 0);
  assert.equal(p.step(90001, frame([{}])).until, 100001);
});
test('a stage-side screen: its own finishes only, then the stage results until the next car', () => {
  const p = P.create(make({ layout: S.SIDE, stage: 2, finishSec: 5 }), SIDE),
    run = { state: 'Running', change: { n: 1, kind: 'start', us: 0 } },
    end = { state: 'Finished', change: { n: 2, kind: 'finish', us: 1 } };
  assert.equal(p.step(0, frame([run, run])).layout, S.SIDE);
  assert.equal(p.step(1, frame([end, run])).what, 'layout', 'another stage');
  assert.deepEqual([p.step(2, frame([end, end])).what, p.step(5002, frame([end, end])).layout], ['finish', 'stage-results']);
  assert.equal(p.step(5003, frame([end, { state: 'CarCalled', change: { n: 3, kind: 'call', us: 2 } }])).layout, S.SIDE);
  const clock = P.create(make({ layout: S.SIDE, stage: 1, between: 'clock' }), SIDE);
  assert.equal(clock.step(0, frame([{}])).layout, S.SIDE);
  assert.equal(
    P.create(make({ layout: S.SIDE, stage: 1 }), SIDE).step(0, frame([{ runs: 0 }])).layout,
    S.SIDE,
    'no results yet: the clock'
  );
});
test('Show on Screen 2: the results of a stage stay on the screen until they are taken off, only a finish jumps in', () => {
  const screen = make({ playlist: true, items: list, finishSec: 5, pin: { layout: 'stage-board', stage: 2 } }),
    p = P.create(screen, SIDE),
    end = { state: 'Finished', change: { n: 2, kind: 'finish', us: 1 } };
  assert.deepEqual(screen.pin, { layout: 'stage-board', stage: 2 });
  assert.deepEqual([p.step(0, frame([{}, {}])).layout, p.view().stage, p.view().until], ['stage-board', 2, null]);
  assert.equal(p.step(99000, frame([{}, {}])).layout, 'stage-board', 'the playlist waits');
  assert.equal(p.step(99001, frame([end, {}])).what, 'finish');
  assert.equal(p.step(104001, frame([end, {}])).layout, 'stage-board');
  assert.equal(p.step(104002, frame([end])).layout, 'rally-hall-overview', 'a stage that is not in this rally');
  for (const pin of [{ layout: 'x', stage: 1 }, { layout: 'stage-board', stage: 0 }, { layout: 'stage-board', stage: '1' }, 'x', null]) assert.ok(!('pin' in make({ pin }))); // prettier-ignore
  assert.equal(S.forEvent({ eventId: 'e', screens: [screen], paused: false })[0].pin, undefined, 'not kept with the event');
});
test('no rally: what the screen shows then; and it goes on when one opens', () => {
  const p = P.create(make({ idle: 'black', playlist: true, items: list }), SIDE);
  assert.deepEqual([p.step(0, null).what, p.step(0, null).layout], ['idle', 'black']);
  assert.deepEqual([p.step(100, frame([{}])).layout, p.step(100, frame([{}])).until], ['rally-hall-overview', 10100]);
  assert.equal(
    P.create(make({ idle: 'black', layout: S.HOME }), SIDE).step(0, null).layout,
    'home',
    'a screen for Home is Home without a rally'
  );
});

// ---- the rally on its way ----
test('the whole frame once, then patches; a missed one is asked for; the clock runs on its own', () => {
  const a = Sample.frame('now').frame,
    b = Sample.frame('finish').frame,
    sent: Any[] = [],
    send = Share.sender((m: Any) => sent.push(structuredClone(m)));
  const f1 = { ...a, rev: 1 },
    f2 = { ...f1, rev: 2, stages: f1.stages.map((s: Any, i: number) => (i === 1 ? { ...s, state: 'Closed' } : s)), at: { us: a.at.us + 1e6, wall: a.at.wall + 1000 } }, // prettier-ignore
    f3 = { ...f2, rev: 3, feed: b.feed, at: { us: a.at.us + 1.5e6, wall: a.at.wall + 1500 } };
  send.push('x', f1, 0);
  send.push('x', f1, 10);
  send.push('x', f2, 1000);
  send.push('x', f3, 1500);
  send.push('x', f3, 6600);
  assert.deepEqual(sent.map(m => m.t), ['all', 'patch', 'patch', 'beat']); // prettier-ignore
  assert.ok(JSON.stringify(sent[1]).length < 400, 'only what changed');
  const r = Share.receiver();
  assert.equal(r.feed(sent[1], 0), 'miss');
  assert.equal(r.feed(sent[0], 100), 'new');
  assert.equal(r.nowUs(350), a.at.us + 250000);
  assert.equal(r.feed(sent[2], 1100), 'miss', 'the one before it was lost');
  assert.equal(r.feed(sent[1], 1100), 'new');
  assert.equal(r.feed(sent[1], 1101), 'same');
  assert.equal(r.feed(sent[2], 1600), 'new');
  assert.equal(r.frame().stages[1].state, 'Closed');
  // somebody who opens later gets it whole, with the clock of that moment
  const late = Share.receiver();
  late.feed(JSON.parse(JSON.stringify(r.whole(2100))), 50);
  assert.deepEqual([late.frame().rev, late.nowUs(50) - a.at.us], [3, 2000000]);
  send.stop();
  assert.deepEqual([r.feed(sent[4], 0), r.frame(), r.whole(0)], ['new', null, { t: 'none' }]);
});
test('a slow message does not move the clock back; a frozen hall stands still', () => {
  const f = Sample.frame('now').frame,
    r = Share.receiver(),
    beat = (us: number, rate = 1) => ({ t: 'beat', sid: 'x', rate, rev: f.rev, at: { us, wall: us / 1000 } });
  r.feed({ t: 'all', sid: 'x', rate: 1, frame: { ...f, at: { us: 1e6, wall: 0 } } }, 0);
  r.feed(beat(6e6), 5120); // (120 ms late)
  assert.equal(r.nowUs(5120), 6120000);
  r.feed(beat(11.05e6), 10000);
  assert.equal(r.nowUs(10000), 11050000, 'an earlier one is nearer the truth');
  r.feed(beat(3e6), 10000);
  assert.equal(r.nowUs(10000), 3000000, 'another clock');
  r.feed(beat(3e6, 0), 10000);
  assert.equal(r.nowUs(99999), 3000000);
});
test('the main process knows when a car of the rally is on a stage: no restore, import or automatic backup then', () => {
  const f = Sample.frame('now').frame,
    hub = L.createRallyHub({ pass: () => {}, askAgain: () => {}, clockMs: () => 0 }),
    give = (state: string) =>
      hub.push({ t: 'all', sid: 'x', rate: 1, frame: { ...f, stages: f.stages.map((s: Any, i: number) => ({ ...s, state: i ? 'Idle' : state })) } }); // prettier-ignore
  assert.equal(hub.timing(), false, 'no rally is open');
  for (const s of ['Practice', 'Ready', 'Countdown', 'JumpStart', 'Running']) assert.equal((give(s), hub.timing()), true, s);
  for (const s of ['Idle', 'CarCalled', 'Finished', 'MaxTime', 'DNF', 'Void', 'Closed']) assert.equal((give(s), hub.timing()), false, s);
  give('Running');
  hub.push({ t: 'none' });
  assert.equal(hub.timing(), false, 'the rally was closed');
});

test('each new window leaves a line for Save diagnostics: which screen, how long, how far the page came', (t: Any) => {
  const said: string[] = [];
  t.mock.method(console, 'error', (x: string) => said.push(x));
  const a = make({ monitor: on(TV, 2), name: 'Bar of the club' }),
    h = hall([LAPTOP, TV], () => true);
  h.m.apply([a]);
  h.windows[0].webContents.emit('did-start-loading');
  h.windows[0].webContents.emit('dom-ready');
  h.settle();
  h.windows[1].webContents.emit('did-fail-load', {}, -6, 'ERR_FILE_NOT_FOUND', 'x', true);
  h.windows[1].webContents.emit('render-process-gone', {}, { reason: 'oom', exitCode: 5 });
  h.settle();
  h.settle();
  assert.equal(said.length, 3);
  assert.match(said[0], /^Live screen \d+: its page did not open\. It gets a new window \(1 of 2\)\. Waited 0\.0 s on monitor 2, 3840×2160, full screen\. Loading: started after 0\.0 s, page read after 0\.0 s\. Live windows open: 1\.$/); // prettier-ignore
  assert.match(said[1], /\(2 of 2\).*failed \(-6 ERR_FILE_NOT_FOUND\)/);
  assert.match(said[2], /left as it is.*nothing of the page came/);
  assert.ok(!said.join().includes('Bar of the club'), 'no name of the club');
});
test('a screen whose page does not arrive, or stops, gets a new window by itself; after the third one it is left alone', () => {
  const a = make({ monitor: on(TV, 2) }),
    first = hall([LAPTOP, TV], n => n === 1);
  first.m.apply([a]);
  first.settle();
  assert.deepEqual([first.windows.length, first.windows[0].dead, first.windows[1].dead], [2, true, false]);
  assert.equal(first.windows[1].shownAs, 'inactive');
  assert.deepEqual([status(first.m, a.id), first.log.closed], ['opening', []], 'nobody closed it by hand');
  drawn(first.m, a.id);
  assert.equal(status(first.m, a.id), 'showing');
  first.settle();
  first.windows[1].webContents.emit('render-process-gone');
  assert.equal(status(first.m, a.id), 'opening', 'its page is gone');
  first.settle();
  assert.deepEqual([first.windows.length, first.windows[1].dead, status(first.m, a.id)], [3, true, 'opening']);

  const never = hall([LAPTOP, TV], () => true);
  never.m.apply([a]);
  for (let i = 0; i < 2; i++) never.settle();
  assert.equal(status(never.m, a.id), 'opening');
  for (let i = 0; i < 4; i++) never.settle();
  assert.equal(status(never.m, a.id), 'stuck', 'it is not said to be showing');
  assert.equal(never.log.states.at(-1).screens[0].state, 'stuck', 'and the page was told');
  assert.deepEqual(
    S.troubles({ eventId: '', screens: [a], paused: false }, never.m.state(), () => false),
    [{ id: a.id, what: 'page' }]
  );
  assert.deepEqual(
    never.windows.map((w: Any) => w.dead),
    [true, true, false]
  );
  drawn(never.m, a.id);
  assert.equal(status(never.m, a.id), 'showing', 'a page that comes very late still counts');

  const off = hall([LAPTOP, TV], () => true);
  off.m.apply([a]);
  off.m.apply([{ ...a, on: false }]);
  off.settle();
  assert.equal(off.windows.length, 1, 'a screen that was switched off does not come back');
});
