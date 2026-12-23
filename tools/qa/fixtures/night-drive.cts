'use strict';
// The rally night without its windows: the same club, stages, imaginary cars and incidents (night-evening.cts, night-resume.cts, night-results.cts), driven
// on a clock that is moved by hand, so a whole night takes a fraction of a second. Everything that is left to chance comes from one seed. The engine's
// standings are compared with night-sums.cts on the same crossings, before and after the correction that makes a tie.
//   node tools/node-ts.cts tools/qa/fixtures/night-drive.cts [how many nights] [the first seed]
const assert = require('node:assert/strict'),
  Run = require('../../../renderer/hall/hallrun.js'),
  H = require('../../../renderer/rally/hall.js'),
  Tm = require('../../../renderer/hall/halltiming.js'),
  Caps = require('../../../renderer/hall/hallkeys.js'),
  Src = require('../../../renderer/stagesources.js'),
  D = require('../../../renderer/devices.js'),
  Keys = require('../../../renderer/keyboarddevice.js'),
  Virtual = require('../../../renderer/virtualhall.js'),
  Demo = require('../../../renderer/hall/halldemo.js'),
  Rng = require('../../../renderer/rally/rng.js'),
  St = require('../../../renderer/rally/standings.js'),
  Sums = require('./night-sums.cts');
type Any = any; // any: the engine's records

const T0 = Date.UTC(2026, 11, 22, 19, 0);
let settings: Any = {};
const keys = Keys.create({ settings: () => settings }),
  virtual = Virtual.create();
D.register(virtual.kind);
D.register(keys.kind);
virtual.set(true);
const NOTHING: Any = { kind: 'memory', saveEvent: async () => {}, saveRun: async () => {}, saveCorrection: async () => {}, saveCheckpoint: async () => {}, loadCheckpoint: async () => null, clearCheckpoint: async () => {}, rescue: async () => {}, records: async () => ({}), loadEvent: async () => null }; // prettier-ignore

function drive(seed: number) {
  let steady = 0,
    draws = 0,
    hall: Any,
    s: Any;
  const luck = (min = 0, max = 1) => min + (max - min) * Rng.draw(seed, 'night', 0, String(draws++));
  const event = { ...Demo.event(T0), seed, startWall: T0 },
    clock = Run.clock({ wall: T0, us: 0, steady: () => steady });
  event.entries.find((e: Any) => e.no === 17).checkIn = 'notYet'; // (the driver who does not come)
  const list = event.stages.map(Tm.own);
  settings = {};
  settings = { ...settings, stageSources: Src.assign(settings, list[4], { device: 'keyboard' }, list) };
  Src.setProvider({ list: () => event.stages.map(Tm.own), fallback: Tm.fallback(event), mayChange: () => '', changed: () => {} });
  const open = (h: Any, more: Any = {}) => {
    hall = h;
    s = Run.create({ hall, clock, store: NOTHING, timing: { settings: () => settings, press: keys.press }, ...more });
    s.start();
  };
  open(H.create({ event, nowUs: 0, wall: T0 }));
  let seen: Any = {};
  const now = (n: number) => hall.desk(n).data, // (the desk itself; the view of the whole hall takes far longer)
    view = () => {
      if (seen.s !== s || seen.version !== s.version()) seen = { s, version: s.version(), desks: hall.view(clock.nowUs()).desks };
      return seen.desks;
    },
    desk = (n: number) => view().find((d: Any) => d.stage === n),
    of = (runId: string) => hall.results().find((r: Any) => r.runId === runId),
    correct = (runId: string, c: Any) => {
      const o = s.take(hall.correct(runId, c, s.ctx()));
      assert.equal(o.error, undefined, `seed ${seed}: ${o.error}`);
    };
  // the incidents: which run of a stage each of them happens to
  const at = { max: Math.floor(luck(0, 5)), rerun: Math.floor(luck(5, 10)), jump: Math.floor(luck(0, 15)), penalty: Math.floor(luck(0, 15)), typed: Math.floor(luck(0, 15)) },
    ran = new Map<number, number>(),
    did = new Set<string>(),
    once = (what: string, when: boolean) => when && !did.has(what) && !!did.add(what),
    pressed = new Map<string, { from: number; n: number }>();
  function act(n: number) {
    if (now(n).state === 'Running' && n !== 2) return;
    const d = desk(n),
      id = `${d.entryId}@${n}`,
      count = ran.get(n) || 0;
    if (n === 2 && d.state === 'Running' && once('max', count >= at.max)) return s.command(2, 'breakdown');
    if (n === 2 && d.state === 'Finished' && once('rerun', count >= at.rerun)) return s.command(2, 'rerun', { reason: 'Beam missed the car' });
    if (n === 1 && d.state === 'Countdown' && count === at.jump && !did.has('jump2')) {
      did.add(did.has('jump1') ? 'jump2' : 'jump1');
      return s.take(hall.crossing({ stage: 1, role: 'lap', tUs: clock.nowUs(), source: 'sim' }));
    }
    const cap = Caps.caps(d, hall.cfgOf(n).run.startType === 'flying').find((c: Any) => c.act);
    if (!cap?.does?.commands) return;
    const o = s.commands(n, cap.does.commands);
    if (o.error || cap.id !== 'accept') return;
    ran.set(n, count + 1);
    if (n === 4 && once('penalty', count >= at.penalty)) correct(id, { kind: 'penalty', value: { sec: 10, label: 'Penalty' }, reason: 'Marshal touched the car' });
    if (n === 3 && of(id)?.status === 'ok' && once('typed', count >= at.typed)) correct(id, { kind: 'editTime', value: { us: 52340000 }, reason: 'Beam missed the car' }); // prettier-ignore
  }
  // (the key of the stage without hardware: near the start, at the split and at the finish)
  function f5() {
    const d = now(5);
    if (d.state !== 'Running') return;
    const id = d.entryId + '/' + d.attempt,
      p = pressed.get(id) || { from: clock.nowUs(), n: 0 },
      total = 8.2 + ((Number(d.entryId.slice(1)) * 37) % 23) / 10;
    pressed.set(id, p);
    if (p.n < 3 && clock.nowUs() - p.from >= [0.3, total * 0.55, total][p.n] * 1e6) (p.n++, s.key(5));
  }
  const stop = Math.floor(luck(45, 60));
  for (let turns = 0; ; turns++) {
    assert.ok(turns < 60000, `seed ${seed}: the night does not end: ${hall.view(clock.nowUs()).desks.map((d: Any) => d.state)}`);
    steady += luck() < 0.03 ? luck(1000, 6000) : luck(300, 1300); // (a minute in a second: a tick of the page is about a second of the hall)
    s.tick();
    f5();
    for (const n of [1, 2, 3, 4, 5]) act(n);
    const done = hall.results().filter((r: Any) => r.status).length;
    if (done >= stop && once('stop', [1, 2, 3, 4, 5].filter(n => now(n).state === 'Running').length >= 2)) {
      const snapshot = structuredClone(hall.snapshot());
      s.timing.stop();
      void s.stop(true);
      const r = Run.resume({ snapshot }, clock.nowUs(), clock.wall());
      open(r.hall, { savedAudit: r.savedAudit });
    }
    if ([1, 2, 3, 4, 5].some(n => !['Idle', 'Closed'].includes(now(n).state) || desk(n).next.length)) continue;
    if (hall.event().slot >= 5) break;
    s.take(hall.nextSlot(s.ctx()));
  }
  s.timing.stop();
  void s.stop(true);

  const runs = () => hall.runs().map((r: Any) => {
      const e = event.entries.find((x: Any) => x.entryId === r.entryId);
      return { runId: r.runId, no: e.no, stage: r.stage, driverName: e.driverName, carName: e.carName, attempts: r.attempts, changes: r.corrections, crossings: r.attempts.flatMap((a: Any) => a.raw.map((c: Any) => ({ attempt: a.n, role: c.role, lane: c.lane, tUs: c.tUs, source: c.source }))) }; // prettier-ignore
    }),
    mine = () => Sums.tally(runs(), []);
  // place, number, total, tie: of the engine and of our own sums
  function compare() {
    const m = mine(),
      app = St.standings(hall.event(), hall.results(), hall.cfg()).rows.filter((r: Any) => r.pos !== null);
    return {
      app: app.map((r: Any) => `${r.pos} ${r.no} ${r.totalUs / 1e4} ${r.classPos} ${!!r.tie}`),
      sums: m.rows.map((r: Any) => `${r.pos} ${r.no} ${r.total / 1e4} ${r.classPos} ${m.rows.some((o: Any) => o !== r && o.total === r.total)}`)
    };
  }
  const before = compare(),
    rows = mine().rows,
    pair = rows.slice(1).map((r: Any, i: number) => ({ slow: r, fast: rows[i], gap: r.total - rows[i].total })).filter((p: Any) => p.gap > 0 && p.slow.times[1] < 60e6 && p.slow.times[0] !== p.fast.times[0]).sort((a: Any, b: Any) => a.gap - b.gap)[0]; // prettier-ignore
  correct(`e${pair.slow.no}@2`, { kind: 'editTime', value: { us: pair.slow.times[1] - pair.gap }, reason: 'The time card was read wrong' });
  return { seed, before, after: compare(), runs, hall, pair };
}
module.exports = { drive };

if (require.main === module) {
  const [many = 300, first = 1] = process.argv.slice(2).map(Number);
  let wrong = 0;
  for (let seed = first; seed < first + many; seed++) {
    const r = drive(seed);
    for (const when of ['before', 'after'] as const) {
      const { app, sums } = r[when];
      if (app.join() === sums.join()) continue;
      wrong++;
      const i = app.findIndex((x: string, k: number) => x !== sums[k]);
      console.log(`seed ${seed}, ${when} the correction, row ${i + 1}: the app "${app[i]}", our sums "${sums[i]}" (${app.length}/${sums.length} rows)`);
      break;
    }
  }
  console.log(`${many} nights from seed ${first}: ${wrong} with a difference`);
  process.exit(wrong ? 1 : 0);
}
