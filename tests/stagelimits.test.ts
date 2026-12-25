// What the timing of a stage does not do, and that the app says so (renderer/stagelimits.ts): the power is only "off" where a relay switches it, the rules
// that do nothing on a stage, stages that share a timing bridge, a time by key against a typed one, and times by hand as records.
process.env.TZ = 'UTC';
const { test, after } = require('node:test'),
  assert = require('node:assert/strict');
const L = require('../renderer/stagelimits.js'),
  DF = require('../renderer/devicefacts.js'),
  D = require('../renderer/devices.js'),
  S = require('../renderer/rally/stage.js'),
  Rules = require('../renderer/rally/rulebook.js'),
  K = require('../renderer/rally/corrections.js'),
  St = require('../renderer/rally/standings.js'),
  H = require('../renderer/rally/hall.js'),
  Run = require('../renderer/hall/hallrun.js'),
  Tm = require('../renderer/hall/halltiming.js'),
  Desk = require('../renderer/hall/stagedesk.js'),
  Store = require('../renderer/hall/hallstore.js'),
  Demo = require('../renderer/hall/halldemo.js'),
  Src = require('../renderer/stagesources.js'),
  Hw = require('../renderer/stagehw.js'),
  G = require('../renderer/setupguide.js'),
  Check = require('../renderer/setup/eventcheck.js'),
  Frame = require('../renderer/rallyframe.js'),
  Cut = require('../main/rally-cut.ts'),
  Sample = require('../renderer/rallysample.js'),
  Widgets = require('../renderer/rallywidgets.js'),
  Calls = require('../renderer/rallycalls.js'),
  Sound = require('../renderer/sound.js'),
  Announcer = require('../renderer/announcer.js'),
  Help = require('../renderer/help.js'),
  Words = require('../renderer/setup/rulebookwords.js'),
  W = require('./fixtures/rally/winter-event.ts'),
  Fake = require('./fixtures/rally/fakeboard.ts');
type Any = any; // the engine's records and the stages as the tests make them

const device = (kind: string, more: Any = {}) => ({ id: kind, name: { ds: 'DS-200', board: 'Hall board', keyboard: 'Keyboard' }[kind] || kind, connected: true, facts: DF.of(kind), ...more }); // prettier-ignore
const view = (n: number, kind: string | null, o: Any = {}): Any => ({
  stage: { id: 's' + n, stage: n, name: 'Stage' + n, type: 'lapLoop', splits: 0, ...o.stage },
  startType: o.start || 'standing',
  source: kind && { device: kind, roles: [], outputs: o.outputs, flying: o.flying },
  device: kind && device(kind, o.device)
});
const cfgOf = (more: Any = {}) => S.cfgFor({ stage: 1 }, more);
const ids = (v: Any, cfg = cfgOf(), raw?: Any) => L.of(v, cfg, raw).map((x: Any) => x.id);
const ALL = { lights: true, power: true, marshal: true };

test('a relay: only when the source uses it, the device has one, and the board says that this stage has its pin', () => {
  assert.equal(L.relay(view(1, null)), false);
  for (const kind of ['ds', 'trackmate', 'keyboard']) assert.equal(L.relay(view(1, kind, { outputs: { power: true } })), false, kind);
  assert.equal(L.relay(view(1, 'board')), false, 'switched off in the source');
  assert.equal(L.relay(view(1, 'board', { outputs: ALL })), true);
  const pins = (power: Any, connected = true) => view(9, 'board', { outputs: ALL, device: { connected, outputState: () => (connected ? { power } : null) } }); // prettier-ignore
  assert.equal(L.relay(pins(undefined)), false, 'no pin for it');
  assert.equal(L.relay(pins(undefined, false)), false, 'still known when the board is gone');
  assert.equal(L.relay(pins(false)), true, 'a relay that is off is a relay');
});

test('the rules that do nothing on a stage follow from the facts, and only rules that are on are named', () => {
  assert.deepEqual(ids(view(1, 'board', { outputs: ALL })), []);
  assert.deepEqual(ids(view(1, 'virtual')), []);
  assert.deepEqual(ids(view(1, 'board', { outputs: { lights: true, marshal: true } })), ['power']);
  assert.deepEqual(ids(view(1, 'keyboard')), ['power', 'lights', 'jump', 'marshal']);
  assert.deepEqual(ids(view(1, null)), ids(view(1, 'keyboard')), 'nothing times it: by hand');
  assert.deepEqual(ids(view(1, 'ds', { start: 'flying', flying: true, device: { facts: { ...DF.of('ds'), starts: ['flying'] } } })), [
    'start',
    'power',
    'marshal'
  ]);
  assert.deepEqual(
    ids(view(1, 'ds', { start: 'flying', flying: true, device: { facts: { ...DF.of('ds'), starts: ['standing', 'flying'] } } })),
    ['start', 'power', 'marshal'],
    'chosen: said, for whoever does not know it any more'
  );
  assert.deepEqual(ids(view(1, 'ds', { start: 'flying' })), ['power', 'marshal'], 'a stage with a flying start of its own');
  assert.deepEqual(ids(view(1, 'ds', { start: 'flying' }), cfgOf(), { splits: 2 }), ['power', 'marshal', 'splits']);
  const off = cfgOf({
    run: { marshalButton: 'ignore', jump: { mode: 'ignore' }, power: { cutAt: 'maxOnly' } },
    timing: { splits: 'none' }
  });
  assert.deepEqual(ids(view(1, 'keyboard'), off, { splits: 2 }), ['power', 'lights']);
  assert.match(L.of(view(1, 'keyboard'), cfgOf())[0].text, /No relay switches it: it stays on.*Take the car off by hand/);
});

test('the Record Book shows the M of a practice time that was made by hand', () => {
  const Records = require('../renderer/library/libraryrecords.js'),
    Book = require('../renderer/library/librarybook.js'),
    best = { context: 'practice', driverId: 'd', driverName: 'Dina', carId: 'c', carName: 'Car', stageId: 's1', stageName: 'One', variant: 'v', lapM: null, us: 9e6, wall: 1, eventId: 'e', runId: 'r', setupName: '', runs: 1, manual: true }, // prettier-ignore
    book = Book.make({ digests: [], records: [], bests: [], practice: [best], tracks: [], now: 1 }),
    around = { stages: [{ id: 's1', name: 'One' }], classes: [], now: () => 'v' };
  assert.equal(Records.matrix(book, around, { practice: true, q: '', only: '', at: null }).rows[0].all.manual, true);
});

test('several stages: every line once, with its stages; stages that share the bridge of one DS', () => {
  const views = [view(1, 'ds', { start: 'flying' }), view(2, 'ds', { start: 'flying' }), view(3, 'board', { outputs: ALL })],
    l = L.lines(views, () => cfgOf());
  assert.equal(l.filter((x: Any) => /^Track power/.test(x.title)).length, 1);
  assert.equal(l[0].title, 'Track power on stages 1 and 2');
  assert.equal(l.at(-1).text, 'One DS-200 has one timing bridge: stages 1 and 2 must both pass under it.');
  assert.deepEqual(L.bridges(views.slice(1)), []);
  // and where they are shown
  const stages = Demo.event(0).stages.map(Tm.own),
    real = Src.views({}, stages, () => null),
    now = { now: 0, wall: 0, dp: 2, last: () => null };
  assert.match(Hw.deskHtml(real, {}, { ...now, limits: l }), /What your timing does not do.*Track power on stages 1 and 2/s);
  assert.doesNotMatch(Hw.deskHtml(real, {}, now), /What your timing does not do/);
  assert.match(Hw.sourceHtml(real[0], null, [], { stages, settings: {}, limits: l }), /What it does not do here/);
  assert.match(G.hardwareHtml([], [], [], l), /What your timing does not do.*one timing bridge/s);
  assert.doesNotMatch(G.hardwareHtml([], [], []), /What your timing does not do/);
});

test('the rulebook editor says which settings need a relay, a lamp or a sensor', () => {
  for (const p of ['run.power.cutAt', 'run.power.cutOnJump', 'run.power.boardMaxCut']) assert.match(Words.HINTS[p], /relay/, p);
  for (const p of ['run.lights.reds', 'run.marshalButton']) assert.match(Words.HINTS[p], /board/, p);
  for (const p of ['run.jump.mode', 'timing.splits']) assert.match(Words.HINTS[p], /sensor/, p);
});

// ---- the check of Rally Setup ----
test('the check of a rally: rules that do nothing are said without blocking; fuel and wear on a stage without a length', () => {
  const night = (stages: Any[]) => ({ ...W.event('now'), stages });
  const all = W.event('now').stages,
    cfg = (game: Any = {}) => Rules.resolve({ game }).cfg,
    line = (id: string, e: Any, c: Any, facts: Any = {}) => Check.lines(e, c, facts).find((x: Any) => x.id === id);
  const hardware = [{ ...view(1, 'keyboard'), level: 'ok', issues: [] }];
  const said = line('limits-hardware', night(all), cfg(), { hardware });
  assert.equal(said.level, 'look');
  assert.match(said.text, /Track power: No relay switches it/);
  assert.equal(line('limits-hardware', { ...night(all), simulated: true }, cfg(), { hardware }), undefined);
  const short = night(all.map((s: Any, i: number) => (i === 1 ? { ...s, lengthM: 0 } : s)));
  assert.equal(line('noLength', short, cfg()), undefined, 'the systems are off');
  assert.equal(line('noLength', short, cfg({ tyres: { mode: 'clock', wearBy: 'stage' } })), undefined, 'wear by stage needs no length');
  const fuel = line('noLength', short, cfg({ fuel: { mode: 'clock' }, tyres: { mode: 'clock', wearBy: 'distance' } }));
  assert.equal(fuel.level, 'look');
  assert.equal(fuel.title, `Stage 2 ${all[1].name} has no length`);
  assert.match(fuel.text, /no fuel is used and tyres do not wear/);
  assert.equal(line('noLength', night(all), cfg({ fuel: { mode: 'clock' } })), undefined);
});

// ---- the words of the hall ----
let settings: Any = {};
const boards = Fake.create([Fake.HALL], DF.of('board')),
  open: Any[] = [];
D.register(boards.kind);
after(() => Promise.all(open.map(s => s.stop())));
// stage 1 on a board; relay: whether its source uses the relay
function hallWith(relay: boolean) {
  open.at(-1)?.timing.stop();
  const clock = Run.clock({ wall: Date.UTC(2026, 11, 22, 19), us: 0, steady: () => 0 }),
    event = { ...Demo.event(Date.UTC(2026, 11, 22, 19)), simulated: false },
    hall = H.create({ event, nowUs: 0, wall: clock.wall() }),
    list = event.stages.map(Tm.own);
  settings = { stageSources: Src.assign({}, list[0], { device: 'board:A' }, list) };
  settings.stageSources[list[0].id].outputs = { lights: true, power: relay, marshal: true };
  Src.setProvider({ list: () => list, fallback: Tm.fallback(event) });
  const s: Any = Run.create({ hall, clock, store: Store.memory(), timing: { settings: () => settings } });
  s.start();
  open.push(s);
  const stopped = () => {
    s.commands(1, ['next', 'arm', 'start']);
    boards.status('A', 1, 'green', performance.now());
    s.take(hall.crossing({ stage: 1, role: 'marshal', tUs: clock.nowUs() + 1e6, source: 'board:A' }));
    return { say: s.scene(1).message(1)?.text || '', band: Desk.band(hall.desk(1).data, s.scene(1)) };
  };
  return { s, hall, stopped };
}
test('Hall Control: a marshal stop and a closed stage only say that the power is off where a relay switches it', () => {
  const yes = hallWith(true).stopped();
  assert.match(yes.say, /the power is off/);
  assert.equal(yes.band.sub, 'The power is off, the clock goes on');
  const no = hallWith(false),
    held = no.stopped();
  assert.match(held.say, /The track still has power: take the car off by hand/);
  assert.match(held.band.sub, /The track still has power: take the car off by hand/);
  assert.doesNotMatch(held.say + held.band.sub, /power is off/);
  const band = (power: boolean) => Desk.band({ ...no.hall.desk(1).data, state: 'Closed', entryId: null }, { ...no.s.scene(1), source: () => ({ power }) }).sub; // prettier-ignore
  assert.deepEqual([band(true), band(false)], ['Power off · reopen from Tools', 'Reopen from Tools']);
});

test('a hall stop names the stages that keep their power', () => {
  const st = (n: number, power: boolean) => ({ stage: n, name: 'S' + n, power });
  assert.match(L.stopText([st(1, true), st(2, true)]), /^Every stage loses its power/);
  const some = L.stopText([st(1, true), st(2, false), st(3, false)]);
  assert.match(some, /The power goes off on stage 1\. Stage 2 S2 and Stage 3 S3 still have power: take the cars off by hand/);
  assert.match(L.stopText([st(1, false)]), /No relay switches the track power\. Every track still has power/);
});

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
test('the widgets: "power cut" and "power off" only with a relay, also in the frame a phone gets', () => {
  const draw = (type: string, stage: number, relay: boolean, more: Any = {}) => {
    const x = structuredClone(Widgets.sampleState(more.at || 'now', stage));
    for (const s of x.rally.stages) Object.assign(s, { relay }, more.stage);
    return Widgets.content({ type, opt: {} }, { ...x, commands: true }).html;
  };
  assert.match(text(draw('raclock', 3, true, { at: 'maxTime' })), /power cut/);
  assert.match(text(draw('raclock', 3, false, { at: 'maxTime' })), /the track still has power/);
  assert.match(text(draw('raclock', 4, true, { stage: { held: true } })), /The marshal stopped the car · power off/);
  assert.match(text(draw('raclock', 4, false, { stage: { held: true } })), /The marshal stopped the car · the track still has power/);
  assert.match(draw('rabuttons', 4, true), /data-rally-cmd="powerOff"/);
  assert.doesNotMatch(draw('rabuttons', 4, false), /data-rally-cmd="powerOff"/);
  const f = Sample.frame('now').frame;
  assert.deepEqual(f.stages.map((s: Any) => s.relay), f.stages.map((s: Any) => ['on', 'off'].includes(s.device?.power))); // prettier-ignore
  assert.ok(new Set(f.stages.map((s: Any) => s.relay)).size === 2, 'the sample has both');
  assert.deepEqual(Cut.cutter(['run'])(f).stages.map((s: Any) => [s.device, s.relay]), f.stages.map((s: Any) => [null, s.relay]), 'a phone without the hardware part'); // prettier-ignore
});

test('no sentence of the voice says that the power is back or off', () => {
  for (const c of Announcer.CALLS.filter((x: Any) => /^r/.test(x.id)))
    for (const l of c.lines || []) assert.doesNotMatch(l, /power is|power (off|on|back)/i, `${c.id}: ${l}`);
});

test('a flying start has no green: no "Green!", no sound of the lights, and the first car is still told', () => {
  const heard = (startType: string) => {
    const said: string[] = [],
      moments: string[] = [],
      frame = structuredClone(Sample.frame('now').frame) as Any;
    frame.stages.forEach((s: Any) => s.state === 'Countdown' && (s.state = 'Idle'));
    frame.stages[3].startType = startType;
    const c = Calls.create({ frame: () => frame, set: Sound.profile(Sound.defaultSet('T'), 'Full commentary'), say: (_: Any, id: string) => (said.push(id), true), ambient: (_: Any, m: string) => moments.push(m) }); // prettier-ignore
    c.hear([{ kind: 'green', stage: 4, entryId: 'e12' }]);
    return { said, moments };
  };
  assert.ok(heard('standing').said.includes('rgo'));
  assert.ok(!heard('flying').said.includes('rgo'));
  assert.ok(!heard('flying').moments.includes('green'));
});

// ---- times by hand ----
const hand = (us: number, typed = false) => {
  const run = K.newRun('e12', 4);
  run.attempts.push({ n: 1, kind: 'timed', wall: 0, endWall: 60000, end: 'finished', notes: [], raw: [], timing: { end: 'finished', measuredUs: us, manual: !typed, startUs: 0, finishUs: us, splits: [], laps: [], flags: [], halves: [] } }); // prettier-ignore
  if (typed)
    run.corrections.push({ id: 'a', kind: 'typeTime', value: { us, from: 'stopwatch' }, reason: 'x', by: 'D', wall: 1, attempt: 1 });
  return K.official(run, S.cfgFor({ stage: 4 }, {}));
};
test('a key press is not a typed time: the mark says which', () => {
  assert.deepEqual([hand(3e7).marks.M, hand(3e7).marks.typed], [true, undefined]);
  assert.deepEqual([hand(3e7, true).marks.M, hand(3e7, true).marks.typed], [true, true]);
  const words = (typed: boolean) => {
    const x = structuredClone(Widgets.sampleState('finish', 2)),
      r = x.rally.stages[1].run.result;
    r.M = true;
    if (typed) r.typed = true;
    return ['raclock', 'ratime'].map(type => text(Widgets.content({ type, opt: {} }, x).html)).join();
  };
  assert.match(words(true), /typed in.*Typed in from the stopwatch/);
  assert.match(words(false), /timed by hand.*Timed by hand/);
  assert.doesNotMatch(words(false), /typed|stopwatch/i);
});

test('the rulebook says whether a time by hand can be the best of a stage; an old rulebook says yes', () => {
  const on = Rules.resolve({ timing: { dp: 2 } }).cfg,
    off = Rules.resolve({ timing: { manualRecords: false } }).cfg;
  assert.equal(on.timing.manualRecords, true);
  assert.match(Rules.describe(off).join(' '), /A time made by hand is no record and no personal best/);
  const row = (us: number, M: boolean) => ({ status: 'ok', us, marks: { M } }),
    rows = [row(1, true), row(2, false)];
  assert.deepEqual(rows.map(r => St.isBest(r, rows, on)), [true, false]); // prettier-ignore
  assert.deepEqual(rows.map(r => St.isBest(r, rows, off)), [false, true]); // prettier-ignore
});

test('the hall and the screens leave a time by hand out of the bests when the rulebook says so, and keep its place', () => {
  const play = (manualRecords: boolean) => {
    const event = { ...W.event('now'), id: 'x', groups: [], rotation: null, runOrders: {}, overrides: { groups: { mode: 'none' }, timing: { manualRecords } } }, // prettier-ignore
      hall = H.create({ event, nowUs: 0, wall: 0 }),
      kinds: string[] = [],
      frames = Frame.create({ hall, records: () => [{ stageId: event.stages[0].id, classId: '', us: 9e7, name: 'A', car: 'B' }] });
    const e = event.entries.find((x: Any) => x.checkIn === 'in');
    hall.command(1, 'call', { entryId: e.entryId }, { nowUs: 1e6, wall: 1000 });
    const o = hall.command(1, 'typeTime', { us: 4e7, reason: 'x', from: 'stopwatch' }, { nowUs: 2e6, wall: 2000, by: 'D' });
    assert.equal(o.error, undefined);
    kinds.push(...o.notices.map((n: Any) => n.kind));
    const s = frames.frame(3e6).stages[0],
      r = s.last || s.run.result;
    return { best: s.best?.us ?? null, stageBest: r.stageBest, classBest: r.classBest, record: r.record, pos: r.pos, kinds };
  };
  const yes = play(true),
    no = play(false);
  assert.deepEqual([yes.best, yes.stageBest, yes.record, yes.pos], [4e7, true, true, 1]);
  assert.deepEqual([no.best, no.stageBest, no.classBest, no.record, no.pos], [null, false, false, false, 1]);
  assert.ok(!no.kinds.includes('fastestOnStage'));
});

test('a time by hand is no stage best in the results, in Hall Control and on Home either, and still wins its stage', () => {
  const event = { ...W.event('now'), id: 'x', groups: [], rotation: null, runOrders: {}, overrides: { groups: { mode: 'none' }, timing: { manualRecords: false } } }, // prettier-ignore
    hall = H.create({ event, nowUs: 0, wall: 0 }),
    [a, b] = event.entries.filter(
      (x: Any) => x.checkIn === 'in' && x.classId === event.entries.find((y: Any) => y.checkIn === 'in').classId
    );
  const ctx = { nowUs: 2e6, wall: 2000, by: 'D' };
  hall.command(1, 'call', { entryId: a.entryId }, ctx);
  assert.equal(hall.command(1, 'typeTime', { us: 2e7, reason: 'x', from: 'stopwatch' }, ctx).error, undefined);
  hall.command(1, 'accept', {}, ctx);
  const cfg = hall.cfg(),
    timed = {
      ...hall.results().find((r: Any) => r.stage === 1),
      entryId: b.entryId,
      runId: 'r2',
      measuredUs: 21e6,
      officialUs: 21e6,
      marks: {}
    },
    runs = [...hall.results(), timed];
  const best = (winners?: boolean) => St.stageBests(hall.event(), runs, cfg, winners)[0].overall;
  assert.deepEqual([best().us, best(true).us], [21e6, 2e7]);
  const Facts = require('../renderer/home/homefacts.js'),
    rows = St.stageResults(hall.event(), runs, cfg, 1),
    sc: Any = {
      cfg,
      cfgOf: hall.cfgOf,
      event: hall.event(),
      records: {},
      rows: () => rows,
      view: { desks: [{ stage: 1, state: 'Closed', entryId: null }] }
    };
  assert.equal(Facts.overview(sc, 1).best, 21e6);
});

test('a flying start that only the source makes is said, with how to undo it; the virtual hall has lights and power', () => {
  const start = (v: Any) => L.of(v, cfgOf()).find((x: Any) => x.id === 'start')?.text || '';
  assert.match(start(view(1, 'ds', { start: 'flying', flying: true })), /set to a flying start.*take the tick off/);
  assert.equal(start(view(1, 'ds', { start: 'standing' })), '');
  const raw = { ...Demo.event(0).stages[0], overrides: { run: { startType: 'power' } } };
  assert.match(L.of(view(1, 'ds', { start: 'flying', flying: true }), cfgOf(), raw).find((x: Any) => x.id === 'start').text, /cannot do the start of the rulebook/); // prettier-ignore
  const hall = view(1, 'virtual', { device: { facts: { ...DF.of('board'), virtual: true } } });
  assert.equal(L.relay(hall), true);
});

// ---- the Help ----
test('the table of the Help says what the facts say, and that a DS was never tried in a rally', () => {
  const body = Help.folders().find((a: Any) => a.id === 'timingtable').body,
    rows = L.table();
  assert.ok(body.includes(L.tableHtml()));
  const at = (what: string, kind: string) => rows.find((r: Any) => r.what === what).cells[L.KINDS.findIndex(([k]: string[]) => k === kind)];
  for (const [kind] of L.KINDS) {
    const f = DF.of(kind);
    assert.equal(at('Switches the track power', kind) !== 'no', f.power, kind);
    assert.equal(at('Marshal button', kind) !== 'no', f.marshal, kind);
    assert.equal(at('Standing start', kind) !== 'no', f.starts.includes('standing'), kind);
  }
  assert.equal(at('Start and finish sensors', 'ds'), 'no');
  assert.match(text(body), /DS has never been tried on a real box in a rally/);
});
