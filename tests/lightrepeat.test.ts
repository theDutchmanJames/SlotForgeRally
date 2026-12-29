'use strict';
// The start lights of a stage once more, on lamps of another Rally board (renderer/lightrepeat.ts): with virtual boards on virtual ports in a running hall, in
// real time. What the lamps show in a start, a jump start, a stopped countdown and after the marshal; a stage without a board of its own; the cable that is
// pulled out in the countdown and in a run; and that the times and the board of the stage are the same with and without them.
const test = require('node:test'),
  assert = require('node:assert/strict');
const D = require('../renderer/devices.js'),
  RB = require('../renderer/rallyboard.js'),
  K = require('../renderer/rallylink.js'),
  P = require('../renderer/rallypins.js'),
  Sim = require('../renderer/rallysim.js'),
  H = require('../renderer/rally/hall.js'),
  Run = require('../renderer/hall/hallrun.js'),
  Tm = require('../renderer/hall/halltiming.js'),
  Src = require('../renderer/stagesources.js'),
  Keys = require('../renderer/keyboarddevice.js'),
  Store = require('../renderer/hall/hallstore.js'),
  Demo = require('../renderer/hall/halldemo.js'),
  L = require('../renderer/lightrepeat.js'),
  Hw = require('../renderer/stagehw.js');
type Any = any; // the boards, the settings and the engine's records as the test reads them
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const until = async (f: () => unknown, what: string | (() => string), ms = 6000) => {
  for (const t = Date.now(); Date.now() - t < ms; await wait(5)) if (f()) return;
  assert.fail('waited too long for ' + (typeof what === 'string' ? what : what()));
};
const T0 = Date.UTC(2026, 11, 22, 19, 0),
  LAYOUT = K.readyLayouts('mega').find((x: Any) => x.key === 'four').layout,
  open: Any[] = [];
// (also after a check that failed: a hall that goes on would set the lamps of the next one)
test.afterEach(async () => {
  for (const f of open.splice(0)) await f();
});

function port(o: Any, usb: [number, number]) {
  const sim = Sim.createSim(o),
    p = sim.asPort(),
    made: Any = { sim, plugged: true },
    first = p.open;
  made.port = Object.assign(p, {
    getInfo: () => ({ usbVendorId: usb[0], usbProductId: usb[1] }),
    async open(x: Any) {
      if (!made.plugged) throw new Error('Failed to open serial port.');
      await first(x);
    }
  });
  made.pull = async () => {
    made.plugged = false;
    await p.close();
  };
  return made;
}
// a hall with stage 1 (standing, point to point) on board A and stage 2 (standing, a loop) on the keys; board B has lamps only as far as the app is concerned
async function evening(repeats: Any, more: Any = {}) {
  const a = port({ board: 'mega', layout: LAYOUT, id: 'A', uid: '7F3A12C4' }, [0x2341, 0x42]),
    b = port({ board: 'mega', layout: LAYOUT, id: 'B', uid: '1C88E05B' }, [0x2341, 0x43]);
  const base = Demo.event(T0),
    event = {
      ...base,
      simulated: false,
      rotation: null,
      groups: [],
      entries: base.entries.map((x: Any) => ({ ...x, groupId: null })),
      overrides: { run: { practice: { mode: 'none' }, startType: 'standing', lights: { reds: 3, intervalMs: 300, randomDelayMs: [300, 300] }, ...more }, groups: { mode: 'none' } }, // prettier-ignore
      stages: base.stages.slice(0, 2).map((s: Any, i: number) => ({ ...s, type: i ? 'lapLoop' : 'pointToPoint', startFinish: !i, laps: 1, lanes: 1, splits: 0, overrides: {} })) // prettier-ignore
    };
  const x: Any = { a, b, settings: {}, notes: [] };
  x.boards = RB.create({
    settings: () => x.settings,
    save: async (p: Any) => (x.settings = { ...x.settings, ...structuredClone(p) }),
    ports: async () => [a, b].filter(p => p.plugged).map(p => p.port),
    stages: () => list
  });
  const list = event.stages.map(Tm.own);
  D.unregister('board');
  D.register(x.boards.kind);
  if (!D.get('keyboard')) D.register(Keys.create({ settings: () => x.settings }).kind || Keys.create({ settings: () => x.settings }));
  await Promise.all([a, b].map(p => x.boards.kind.usePort(p.port, {})));
  await until(() => ['board:A', 'board:B'].every(id => x.boards.layoutOf(id)?.slots[1].outputs.green), 'the pins');
  x.settings.stageSources = Src.assign(x.settings, list[0], { device: 'board:A' }, list, D.get);
  x.settings.stageSources = Src.assign(x.settings, list[1], { device: 'keyboard' }, list, D.get);
  x.list = list;
  x.settings.lightRepeats = repeats(list);
  Src.setProvider({ list: () => list });
  const hall = H.create({ event, nowUs: 0, wall: T0 });
  x.s = Run.create({ hall, clock: Run.clock({ wall: T0 }), store: Store.memory(), timing: { settings: () => x.settings } });
  x.hall = hall;
  // everything the lamps of the slots of B showed, one after the other
  x.shown = { 1: [], 2: [] };
  const look = () => {
    for (const n of [1, 2]) {
      const is = lamps(b, n);
      if (x.shown[n].at(-1) !== is) x.shown[n].push(is);
    }
    return x.shown;
  };
  x.look = look;
  const seen = setInterval(look, 2);
  x.s.start();
  x.car = (n: number, i = n) => {
    assert.equal(x.s.command(n, 'call', { entryId: event.entries[i].entryId }).error, undefined);
    if (hall.desk(n).data.state !== 'Ready') assert.equal(x.s.command(n, 'arm').error, undefined);
  };
  x.is = (n: number) => hall.desk(n).data.state;
  x.stop = async () => {
    if (x.over) return;
    x.over = true;
    await x.s.stop();
    await wait(60);
    clearInterval(seen);
    x.after = [1, 2].map(n => lamps(b, n));
    await x.boards.closeAll();
  };
  open.push(x.stop);
  return x;
}
// what really burns: '0', '3', 'G', 'S' (all five)
function lamps(p: Any, slot: number): string {
  const o = p.sim.slot(slot).outputs,
    reds = [1, 2, 3, 4, 5].filter(i => o['red' + i]).length;
  return o.green ? 'G' : reds === 5 ? 'S' : String(reds);
}
const onB = (group: string, lane?: number) => ({ device: 'board:B', group, ...(lane ? { lane } : {}) });
const FIRST = (l: Any) => ({ [l[0].id]: [onB('2')], [l[1].id]: [onB('1')] });

test('what a stage shows, and two desks on the same lamps', () => {
  const d = (state: string, reds = 0, green = false, more = {}) => L.stateOf({ state, held: false, lights: { reds, green }, ...more });
  assert.deepEqual([d('Idle'), d('Countdown'), d('Countdown', 3), d('Countdown', 7), d('Running', 0, true), d('Running')], ['0', '0', '3', '5', 'G', '0']); // prettier-ignore
  assert.deepEqual([d('JumpStart', 2), d('Running', 0, true, { held: true }), d('Ready', 0, false, { stopped: true })], ['S', 'S', 'S']);
  assert.deepEqual([L.most('G', '2'), L.most('2', 'S'), L.most('S', 'G'), L.most('0', 'G'), L.most('3', '1')], ['2', 'S', 'S', 'G', '3']);
  // what is stored badly counts as nothing
  assert.deepEqual(L.of({ lightRepeats: { a: 'x' } }, 'a'), []);
  assert.deepEqual(L.of({ lightRepeats: { a: [null, { device: 'board:A' }, onB('1')] } }, 'a'), [onB('1')]);
  assert.deepEqual(L.set({ lightRepeats: { a: [onB('1')], b: [onB('2')] } }, 'a', []), { b: [onB('2')] });
});

test('two cars at once: lamps of one lane or of both; lamps that nobody uses any more go out', async () => {
  let t = 0;
  const sent: string[] = [],
    lit: Any = {},
    settings: Any = { lightRepeats: { x: [onB('1', 1), onB('2', 2), onB('3')] } },
    dev = { showLamps: (g: string, s: string) => (lit[g] === s ? true : (sent.push(g + s), (lit[g] = s), false)) },
    R = L.create({ settings: () => settings, get: () => dev, now: () => t });
  const show = (one: string, two: string) => R.show([{ id: 'x', lane: 1, state: one }, { id: 'x', lane: 2, state: two }]); // prettier-ignore
  show('2', 'G');
  assert.deepEqual(lit, { 1: '2', 2: 'G', 3: '2' });
  sent.length = 0;
  for (let i = 0; i < 50; i++) show('2', 'G');
  assert.deepEqual(sent, [], 'nothing is said twice');
  settings.lightRepeats = { x: [onB('1', 1)] };
  show('2', 'G');
  assert.deepEqual(lit, { 1: '2', 2: '0', 3: '0' });
  // (a board that forgot it is told again)
  lit[1] = 'S';
  t += 300;
  show('2', 'G');
  assert.equal(lit[1], '2');
  R.off();
  assert.equal(lit[1], '0');
  // (a board that is quiet when the hall closes gets it a moment later)
  let quiet = true;
  const lit2: Any = {},
    R2 = L.create({ settings: () => settings, now: () => t, get: () => ({ showLamps: (g: string, s: string) => !quiet && (lit2[g] === s || ((lit2[g] = s), false)) }) }); // prettier-ignore
  quiet = false;
  R2.show([{ id: 'x', lane: 1, state: '3' }]);
  quiet = true;
  R2.off();
  assert.equal(lit2[1], '3');
  quiet = false;
  await until(() => lit2[1] === '0', 'the lamps to go out');
});

test('a normal start, a stopped countdown, a jump start and the marshal: the lamps show what the stage shows', async () => {
  const x = await evening(FIRST);
  // a normal start on the board
  x.car(1);
  x.s.command(1, 'start');
  await until(() => lamps(x.b, 2) === 'G', () => `the green on the other board: ${x.is(1)}, ${lamps(x.a, 1)}, ${x.look()[2]}, ${x.s.scene(1).message(1)?.text}, ${JSON.stringify([...x.boards.link('board:A').lastLines, 'B', ...x.boards.link('board:B').lastLines].filter((l: Any) => !/K |T /.test(l.text ?? l)).slice(-60))}`); // prettier-ignore
  assert.deepEqual(x.look()[2], ['0', '1', '2', '3', 'G']);
  assert.equal(lamps(x.a, 1), 'G');
  x.a.sim.beam(1, 'start', true);
  await until(() => x.is(1) === 'Running', 'the run');
  // the marshal
  x.a.sim.marshal(1, true);
  await until(() => lamps(x.b, 2) === 'S', 'the reds of the marshal');
  x.a.sim.marshal(1, false);
  assert.equal(x.s.command(1, 'continueRun').error, undefined);
  await until(() => lamps(x.b, 2) === lamps(x.a, 1) && lamps(x.a, 1) !== 'S', 'the end of the stop');
  x.a.sim.beam(1, 'start', false);
  x.a.sim.beam(1, 'finish', true);
  await until(() => x.is(1) === 'Finished', 'the finish');
  x.a.sim.beam(1, 'finish', false);
  x.s.command(1, 'accept');
  await until(() => lamps(x.b, 2) === '0', 'the dark');
  // a countdown that is stopped by hand
  x.car(1, 2);
  x.shown[2].length = 0;
  x.s.command(1, 'start');
  await until(() => lamps(x.b, 2) === '2', 'two reds');
  assert.equal(x.s.command(1, 'abort').error, undefined);
  await until(() => lamps(x.b, 2) === lamps(x.a, 1) && !['1', '2', '3'].includes(lamps(x.b, 2)), 'the end of the countdown');
  assert.ok(!x.shown[2].includes('G'), 'no green');
  // a jump start
  if (x.is(1) !== 'Ready') x.s.command(1, 'arm');
  x.s.command(1, 'start');
  await until(() => lamps(x.b, 2) === '1', 'a red');
  x.a.sim.beam(1, 'start', true);
  await until(() => x.is(1) === 'JumpStart', 'the jump start');
  await until(() => lamps(x.b, 2) === 'S', 'the reds of the jump start');
  // the evening is over
  await x.stop();
  assert.deepEqual(x.after, ['0', '0'], 'the lamps are off when the hall is closed');
});

test('a stop that the board of the stage does not know: the extra lamps are red all the same', async () => {
  const x = await evening(FIRST);
  x.car(1);
  x.s.command(1, 'start');
  await until(() => lamps(x.b, 2) === 'G', 'the green');
  x.a.sim.beam(1, 'start', true);
  await until(() => x.is(1) === 'Running', 'the run');
  x.s.take(x.hall.crossing({ stage: 1, role: 'marshal', tUs: x.s.clock.nowUs(), source: 'keyboard' }));
  assert.equal(x.hall.desk(1).data.held, true);
  await until(() => lamps(x.b, 2) === 'S', 'the reds');
  await x.stop();
});

test('lamps that burn when their slot gets a stage: that stage begins in the dark; a slot that was left armed is freed', async () => {
  const x = await evening(FIRST);
  x.car(1);
  x.s.command(1, 'start');
  await until(() => lamps(x.b, 2) === '2', 'two reds');
  // the second stage gets the lamps' own slot, while they burn
  const lap = P.setRole(x.boards.draftOf('board:B'), 2, 'lap1', 'A15');
  x.settings.stageSources = { ...x.settings.stageSources, [x.list[1].id]: P.sourceFor(lap, 2, 'board:B') };
  x.s.rewire();
  await until(() => lamps(x.b, 2) === '0', 'the dark');
  await until(() => lamps(x.a, 1) === 'G', 'the green of the first stage');
  assert.equal(lamps(x.b, 2), '0', 'and they stay out');
  assert.match(L.check(x.list[0], x.settings, D.get, x.list)[0], /is of stage 2/);
  await x.stop();
  // a board that a closed hall left with a car at the start
  const y = await evening(() => ({}));
  y.boards.link('board:B').send('ARM 2');
  await until(() => y.b.sim.slot(2).state === 'a', 'the armed slot');
  y.settings.lightRepeats = FIRST(y.list);
  y.car(1);
  y.s.command(1, 'start');
  await until(() => lamps(y.b, 2) === 'G', 'the green on the freed slot');
  await y.stop();
});

test('a stage without a board of its own: its lights are on real lamps, and its jump start too', async () => {
  const x = await evening(FIRST);
  x.car(2);
  assert.equal(x.hall.cfgOf(2).stage.lightsBy, 'software');
  x.s.command(2, 'start');
  await until(() => lamps(x.b, 1) === 'G', 'the green');
  assert.deepEqual(x.look()[1], ['0', '1', '2', '3', 'G']);
  assert.deepEqual([lamps(x.a, 1), lamps(x.a, 2), lamps(x.b, 2)], ['0', '0', '0'], 'and nowhere else');
  await until(() => lamps(x.b, 1) === '0', 'the lights go out after a while', 9000);
  await x.stop();
});

test('the cable of the extra board pulled out in the countdown and in the run: the run goes on, it comes back by itself', async () => {
  const x = await evening(FIRST);
  x.car(1);
  x.s.command(1, 'start');
  await until(() => lamps(x.b, 2) === '1', 'the first red');
  const t = performance.now();
  await x.b.pull();
  await until(() => lamps(x.a, 1) === 'G', 'the green of the stage');
  assert.ok(performance.now() - t < 1400, 'not a moment later than planned');
  x.a.sim.beam(1, 'start', true);
  await until(() => x.is(1) === 'Running', 'the run');
  await until(() => /extra lights on .* do not answer. The stage goes on/.test(x.s.scene(1).message(1)?.text || ''), 'the quiet word');
  const v = Src.view(x.list[0], x.settings, x.list);
  assert.deepEqual([v.level, v.issues.filter((i: Any) => i.code === 'repeat').map((i: Any) => i.level)], ['warn', ['warn']], 'amber, never red'); // prettier-ignore
  // it is back while the car drives: it shows what is right now
  x.b.plugged = true;
  await until(() => D.get('board:B').connected, 'its return', 9000);
  await until(() => lamps(x.b, 2) === lamps(x.a, 1), 'the lights of now', 4000);
  x.a.sim.beam(1, 'start', false);
  x.a.sim.beam(1, 'finish', true);
  await until(() => x.is(1) === 'Finished', 'the finish');
  assert.equal(x.hall.runs()[0].attempts.length, 1, 'one attempt');
  await x.stop();
});

test('the board that times the stage hears exactly the same with and without extra lights, and the time is its own', async () => {
  const drive = async (repeats: Any) => {
    const x = await evening(repeats),
      said: string[] = [],
      link = x.boards.link('board:A'),
      put = link.send;
    link.send = (c: string) => (/^(K |!|\?)/.test(c) || said.push(c.replace(/\b\d{4,}\b/g, 'n')), put(c));
    x.car(1);
    x.s.command(1, 'start');
    await until(() => lamps(x.a, 1) === 'G', 'the green');
    x.a.sim.beam(1, 'start', true);
    await wait(400);
    x.a.sim.beam(1, 'start', false);
    x.a.sim.beam(1, 'finish', true);
    await until(() => x.is(1) === 'Finished', 'the finish');
    const r = x.hall.runs()[0].attempts[0],
      raw = r.raw.map((c: Any) => c.tUs);
    await x.stop();
    return { said, off: r.timing.measuredUs - (raw[1] - r.timing.startUs), roles: r.raw.map((c: Any) => c.role) };
  };
  const without = await drive(() => ({})),
    withThem = await drive(FIRST);
  assert.deepEqual(withThem.said, without.said);
  assert.deepEqual(withThem.roles, ['start', 'finish']);
  assert.deepEqual([withThem.off, without.off], [0, 0]);
});

test('lamps that belong to a stage show nothing else; what is wrong is said; the window offers the free ones', async () => {
  const x = await evening((l: Any) => ({ [l[1].id]: [{ device: 'board:A', group: '1' }] }));
  x.car(2);
  x.s.command(2, 'start');
  await wait(900);
  assert.equal(lamps(x.a, 1), '0', 'the lights of stage 1 stay its own');
  assert.equal(D.get('board:A').testLamps('1').ok, false);
  const say = (s: number, r: Any) => L.check(x.list[s], { lightRepeats: { [x.list[s].id]: r } }, D.get, x.list);
  assert.match(say(1, [{ device: 'board:A', group: '1' }])[0], /is of stage 1/);
  assert.match(say(1, [{ device: 'board:Q', group: '1' }])[0], /not known any more/);
  assert.match(say(1, [{ device: 'board:B', group: '9' }])[0], /has no lamps/);
  assert.deepEqual(say(1, [onB('2')]), []);
  // the window
  const page = (s: number, repeats: Any[]) => Hw.sourceHtml(Src.view(x.list[s], x.settings, x.list), x.settings.stageSources[x.list[s].id], D.all(), { stages: x.list, settings: x.settings, repeats }); // prettier-ignore
  const h = page(1, [onB('2')]);
  assert.match(h, /data-sh-repeat="board:B\|2" checked/);
  assert.match(h, /data-sh-repeat="board:B\|1">/);
  assert.doesNotMatch(h, /data-sh-repeat="board:A\|1"/, 'not the lights of stage 1');
  assert.match(h, /data-sh-repeat="board:A\|2"/, 'a free group of the same board can');
  // only the lights changed: they can be kept, whatever is wrong with the source
  const broken = (changed: boolean) => Hw.sourceHtml(Src.view(x.list[0], x.settings, x.list), { device: 'board:A', roles: [] }, D.all(), { stages: x.list, settings: x.settings, repeats: [onB('2')], changed }); // prettier-ignore
  assert.match(broken(false), /data-sh-save[^>]*disabled/);
  assert.doesNotMatch(broken(true), /data-sh-save[^>]*disabled/);
  // the test of the lamps, and the letter of the board changed: the choice follows
  assert.equal(D.get('board:B').testLamps('2').ok, true);
  await until(() => lamps(x.b, 2) !== '0', 'the test');
  x.settings.lightRepeats = { [x.list[1].id]: [onB('2')] };
  await x.stop();
  await x.boards.kind.usePort(x.b.port, {});
  assert.equal((await x.boards.welcome('board:B', { letter: 'E' })).ok, true);
  assert.deepEqual(x.settings.lightRepeats, { [x.list[1].id]: [{ device: 'board:E', group: '2' }] });
  await x.boards.closeAll();
});
