'use strict';
// The rally night without its windows: the same club, stages, imaginary cars and incidents (night-evening.cts, night-resume.cts, night-results.cts), driven
// on a clock that is moved by hand, so a whole night takes a fraction of a second. Everything that is left to chance comes from one seed. The engine's
// standings are compared with night-sums.cts on the same crossings, before and after the correction that makes a tie.
//   node tools/node-ts.cts tools/qa/fixtures/night-drive.cts [how many nights] [the first seed] [missed] [early] [changes]
// early: every third car on the lap loop, the crossover and stage 2 (a long loop, or from point to point with the clock from the departure) leaves too early twice, so the second one costs a penalty and the car drives
// on. A third of them is put back at once, a third drives on without being put back, and a third is put back and leaves some seconds after the green.
// changes: late entries, second cars, withdrawn cars, another driver, cars out of their turn (night-changes.cts).
// missed: the start beam misses every third car, on every stage with a sensor; stage 2 is a long loop on every other night. Somebody at the desk says
// that it was a lap while the car drives, says it when the run is over, or says nothing. Every miss has to be told: nothing may pass in silence.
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
  Club = require('./night-club.cts'),
  Sums = require('./night-sums.cts'),
  Changes = require('./night-changes.cts');
type Any = any; // any: the engine's records

const T0 = Date.UTC(2026, 11, 22, 19, 0);
let settings: Any = {};
const keys = Keys.create({ settings: () => settings }),
  virtual = Virtual.create();
D.register(virtual.kind);
D.register(keys.kind);
virtual.set(true);
const NOTHING: Any = { kind: 'memory', saveEvent: async () => {}, saveRun: async () => {}, saveCorrection: async () => {}, saveCheckpoint: async () => {}, loadCheckpoint: async () => null, clearCheckpoint: async () => {}, rescue: async () => {}, records: async () => ({}), loadEvent: async () => null }; // prettier-ignore

function drive(seed: number, missed = false, early = false, changes = false) {
  let steady = 0,
    draws = 0,
    hall: Any,
    s: Any;
  const luck = (min = 0, max = 1) => min + (max - min) * Rng.draw(seed, 'night', 0, String(draws++));
  const event = { ...Demo.event(T0), seed, startWall: T0 },
    clock = Run.clock({ wall: T0, us: 0, steady: () => steady });
  const long = (missed || early) && seed % 2 === 0;
  if (long) event.stages = event.stages.map((x: Any) => (x.stage === 2 ? { ...x, type: 'longLoop', laps: 1, splits: 0, startFinish: false } : x));
  // (early, on the other nights: the clock of stage 2, from point to point, runs from the departure)
  const leaves = early && !long;
  if (leaves) event.stages = event.stages.map((x: Any) => (x.stage === 2 ? { ...x, overrides: { ...x.overrides, run: { ...x.overrides?.run, standingClockFrom: 'departure' } } } : x));
  event.entries.find((e: Any) => e.no === 17).checkIn = 'notYet'; // (the driver who does not come)
  const list = event.stages.map(Tm.own);
  settings = {};
  settings = { ...settings, stageSources: Src.assign(settings, list[4], { device: 'keyboard' }, list) };
  Src.setProvider({ list: () => event.stages.map(Tm.own), fallback: Tm.fallback(event), mayChange: () => '', changed: () => {} });
  const open = (h: Any, more: Any = {}) => {
    hall = h;
    if (missed) blind(h);
    if (early) back(h);
    s = Run.create({ hall, clock, store: NOTHING, timing: { settings: () => settings, press: keys.press, ...(missed || early ? { noise: { beamMiss: 0 } } : {}) }, ...more });
    if (changes) s.onNotices(changed.hear);
    s.start();
  };
  const changed = Changes.make(seed, { hall: () => hall, session: () => s, state: (n: number) => hall.desk(n).data.state });
  open(H.create({ event, nowUs: 0, wall: T0 }));
  // the start beam that does not see the car leave: its crossing never comes in
  const lost = new Map<string, Any>(), // run and attempt -> what became of it
    alarms: string[] = [];
  function blind(h: Any) {
    const real = h.crossing;
    h.crossing = (c: Any) => {
      const d = h.desk(c.stage).data,
        a = h.runs().find((r: Any) => r.entryId === d.entryId && r.stage === c.stage)?.attempts.find((x: Any) => x.n === d.attempt),
        flying = c.stage === 4,
        first = a?.kind === 'timed' && !a.raw.length && !a.jump && c.source !== 'keyboard' && (flying ? d.state === 'Ready' && c.tUs >= a.armUs : d.state === 'Running' && c.tUs >= a.greenUs && c.tUs - a.greenUs < 1e6), // prettier-ignore
        id = `${d.entryId}@${c.stage}/${d.attempt}`;
      const nothing = { out: [], notices: [], changed: { stages: [], runs: [] } };
      // (the second pulse of the same beam is missed as well)
      if (first && lost.has(id) && c.tUs - lost.get(id).tUs < 1e5) return nothing;
      if (!first || lost.has(id)) return real(c);
      // (an even draw per run, also after the hall was opened again)
      if (Rng.draw(seed, 'missed', c.stage, id) >= 1 / 3) return real(c);
      lost.set(id, { stage: c.stage, tUs: c.tUs, answer: Rng.draw(seed, 'answer', c.stage, id) });
      return nothing;
    };
  }
  // ---- early: what becomes of a car that left too early and may drive on ----
  const HOW = ['at once', 'drove on', 'late'];
  const idOf = (d: Any) => `${d.entryId}@${d.stage}/${d.attempt}`,
    attemptOf = (d: Any) => hall.runs().find((r: Any) => r.entryId === d.entryId && r.stage === d.stage)?.attempts.find((x: Any) => x.n === d.attempt);
  // the virtual car leaves at the green: that crossing never comes in when it drove on, and comes later when it left late
  function back(h: Any) {
    const real = h.crossing;
    h.crossing = (c: Any) => {
      const d = h.desk(c.stage).data,
        x = lost.get(idOf(d)),
        a = x && attemptOf(d);
      if (x && x.how !== 'at once' && a?.greenUs !== undefined && c.tUs >= a.greenUs && c.tUs - a.greenUs < 1e6) return { out: [], notices: [], changed: { stages: [], runs: [] } }; // prettier-ignore
      return real(c);
    };
  }
  function tooEarly(n: number) {
    const role = n === 2 && leaves ? 'start' : 'lap';
    const d = now(n);
    if (!d.entryId) return;
    const id = idOf(d),
      a = attemptOf(d),
      key = `${d.entryId}@${n}`;
    if (d.state === 'Countdown' && a && !a.jump && Rng.draw(seed, 'early', n, key) < 1 / 3) {
      s.take(hall.crossing({ stage: n, role, ...(n === 3 ? { lane: 1 } : {}), tUs: clock.nowUs(), source: 'sim' }));
      if (now(n).state !== 'JumpStart') lost.set(id, { stage: n, how: HOW[Math.floor(Rng.draw(seed, 'how', n, key) * 3)], after: (role === 'start' ? 2.4e6 : 4.5e6) + Rng.draw(seed, 'after', n, key) * 1e6, answer: Rng.draw(seed, 'answer', n, key) }); // prettier-ignore
      return;
    }
    const x = lost.get(id),
      flags: string[] = a?.timing?.flags || [];
    if (a?.kind !== 'timed' || !['Running', 'Finished', 'MaxTime'].includes(d.state)) return;
    if (!x && flags.some(f => f === 'lapAfterEarly' || f === 'startAfterEarly')) alarms.push(`${id}: asked for nothing`);
    if (!x) return;
    if (x.how === 'late' && !x.sent && d.state === 'Running' && a.greenUs !== undefined && clock.nowUs() >= a.greenUs + x.after) {
      x.sent = true;
      s.take(hall.crossing({ stage: n, role, ...(n === 3 ? { lane: 1 } : {}), tUs: Math.round(a.greenUs + x.after), source: 'sim' }));
      return tooEarly(n); // (on a long loop that crossing is its finish: the question comes before somebody accepts it)
    }
    // (the clock jumped over the late departure and the finish at once; or it was back within the blackout, a second pulse for the beam: then the first
    // crossing that is seen after the green is a lap, and that is what is asked)
    if ((x.how === 'late' && !x.sent && d.state !== 'Running') || (role === 'lap' && x.how === 'at once' && flags.includes('lapAfterEarly'))) x.how = 'drove on';
    if (x.how === 'late' && !x.sent) return;
    if (a.startWas || flags.includes(x.how === 'at once' ? 'startAfterEarly' : role === 'start' ? 'againAfterEarly' : 'lapAfterEarly')) x.told = true;
    if (x.told && !a.startWas && (d.state === 'Running' ? x.answer < 0.4 : x.answer < 0.8)) {
      const o = s.command(n, 'startWas', { was: x.how === 'drove on' ? 'lap' : 'start' });
      assert.equal(o.error, undefined, `seed ${seed}, ${id}: ${o.error}`);
      x.said = d.state;
    }
  }
  // what the desk says about a late first crossing, and what somebody answers
  function answer(n: number) {
    const d = now(n);
    if (!d.entryId || !['Running', 'Finished', 'MaxTime'].includes(d.state)) return;
    const id = `${d.entryId}@${n}/${d.attempt}`,
      x = lost.get(id),
      a = hall.runs().find((r: Any) => r.entryId === d.entryId && r.stage === n)?.attempts.find((y: Any) => y.n === d.attempt);
    if (a?.kind !== 'timed') return;
    const flags: string[] = a.timing?.flags || [];
    if (flags.includes('lateStart') && !x) alarms.push(`${id}: asked for nothing`);
    // (on a lap loop and a long loop the desk has to ask; elsewhere it says it)
    if (x && (a.startWas || (n === 1 || (n === 2 && long) ? flags.includes('lateStart') : flags.length))) x.told = true;
    if (x && flags.includes('lateStart') && (d.state === 'Running' ? x.answer < 0.4 : x.answer < 0.8)) {
      const o = s.command(n, 'startWas', { was: 'lap' });
      assert.equal(o.error, undefined, `seed ${seed}, ${id}: ${o.error}`);
      x.said = d.state;
    }
  }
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
    again = new Map<string, number>(), // (the car that runs a stage once more)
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
    if (n === 2 && d.state === 'Finished' && once('rerun', count >= at.rerun)) return again.set(id, 1), s.command(2, 'rerun', { reason: 'Beam missed the car' });
    if (!early && n === 1 && d.state === 'Countdown' && count === at.jump && !did.has('jump2')) {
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
    if (missed) for (const n of [1, 2, 3, 4]) answer(n);
    if (early) for (const n of [1, 2, 3]) tooEarly(n);
    for (const n of [1, 2, 3, 4, 5]) act(n);
    const done = hall.results().filter((r: Any) => r.status).length;
    if (changes) changed.turn(done);
    if (done >= stop && once('stop', [1, 2, 3, 4, 5].filter(n => now(n).state === 'Running').length >= 2)) {
      const snapshot = structuredClone(hall.snapshot());
      s.timing.stop();
      void s.stop(true);
      const r = Run.resume({ snapshot }, clock.nowUs(), clock.wall());
      open(r.hall, { savedAudit: r.savedAudit });
      if (changes) changed.stopped(snapshot.desks);
    }
    if ([1, 2, 3, 4, 5].some(n => !['Idle', 'Closed'].includes(now(n).state) || desk(n).next.length)) continue;
    if (hall.event().slot >= 5) break;
    s.take(hall.nextSlot(s.ctx()));
  }
  s.timing.stop();
  void s.stop(true);

  const runs = () => hall.runs().map((r: Any) => {
      const e = hall.event().entries.find((x: Any) => x.entryId === r.entryId);
      return { runId: r.runId, no: e.no, stage: r.stage, driverName: e.driverName, carName: e.carName, attempts: r.attempts, changes: r.corrections, crossings: r.attempts.flatMap((a: Any) => a.raw.map((c: Any) => ({ attempt: a.n, role: c.role, lane: c.lane, tUs: c.tUs, source: c.source }))) }; // prettier-ignore
    }),
    mine = () => Sums.tally(runs(), changed.withdrawn, long ? Club.STAGES.map((x: Any, i: number) => (i === 1 ? { ...x, type: 'longLoop', splits: 0, laps: 1 } : x)) : leaves ? Club.STAGES.map((x: Any, i: number) => (i === 1 ? { ...x, clock: 'departure' } : x)) : Club.STAGES, ...(changes ? [hall.event().entries.map((e: Any) => ({ no: e.no, driver: e.driverName, car: e.carName, cls: e.classId })), new Map([...changed.missed].map(([id, l]: Any) => [Number(id.slice(1)), l]))] : []));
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
  if (pair) correct(`e${pair.slow.no}@2`, { kind: 'editTime', value: { us: pair.slow.times[1] - pair.gap }, reason: 'The time card was read wrong' });
  if (changes) alarms.push(...changed.wrong(again));
  return { seed, before, after: compare(), runs, hall, pair, lost, alarms, changed };
}
module.exports = { drive };

if (require.main === module) {
  const missed = process.argv.includes('missed'),
    early = process.argv.includes('early'),
    changes = process.argv.includes('changes'),
    [many = 300, first = 1] = process.argv.slice(2).filter(x => x !== 'missed' && x !== 'early' && x !== 'changes').map(Number), // prettier-ignore
    tally = new Map<string, number>();
  let wrong = 0;
  for (let seed = first; seed < first + many; seed++) {
    const r = drive(seed, missed, early, changes);
    if (changes) {
      for (const l of r.changed.log) { const what = /enters/.test(l) ? 'late entries' : /withdrawn/.test(l) ? 'withdrawn' : /checks in/.test(l) ? 'checked in late' : /goes on/.test(l) ? 'other driver' : 'called ahead'; tally.set(what, (tally.get(what) || 0) + 1); } // prettier-ignore
      tally.set('cars left behind and told', (tally.get('cars left behind and told') || 0) + r.changed.left.size);
      if (many === 1) console.log(r.changed.log.join('\n'));
    }
    for (const [id, x] of early ? r.lost : []) {
      const what = `stage ${x.stage}, ${x.how}: ${x.told ? `told, ${x.said ? 'said while ' + x.said : 'nothing said'}` : 'nothing to tell'}`;
      tally.set(what, (tally.get(what) || 0) + 1);
      const a = r.runs().find((y: Any) => y.runId === id.split('/')[0]).attempts.find((y: Any) => y.n === Number(id.split('/')[1]));
      // (a crossover that is seen on its other lane first has driven half a lap: no question)
      // (from point to point a car that drives on is not seen at the start again)
      if (!x.told && !((x.stage === 3 || (x.stage === 2 && seed % 2)) && x.how === 'drove on') && a.raw.some((c: Any) => c.tUs >= a.greenUs) && a.cut?.why !== 'breakdown') r.alarms.push(`${id}: left early, and nothing was told`);
    }
    for (const [id, x] of early ? [] : r.lost) {
      const what = `stage ${x.stage}${x.stage === 2 && seed % 2 === 0 ? ' (long loop)' : ''}: ${x.told ? `told, ${x.said ? 'said while ' + x.said : 'nothing said'}` : 'nothing to tell'}`;
      tally.set(what, (tally.get(what) || 0) + 1);
      // (nothing to tell: no beam saw the car at all, it broke down, or a flying start whose run is a good one from the second
      // crossing on, or was cut short by opening the hall again: that it is a lap short is told at the max time)
      const a = r.runs().find((y: Any) => y.runId === id.split('/')[0]).attempts.find((y: Any) => y.n === Number(id.split('/')[1]));
      if (!x.told && a.kind === 'timed' && a.raw.length && a.cut?.why !== 'breakdown' && (x.stage !== 4 || (a.timing.laps.length === 3 && a.was !== 'open'))) r.alarms.push(`${id}: the start beam missed the car and nothing was told`);
    }
    for (const a of r.alarms) console.log(`seed ${seed}, ${a}`);
    if (r.alarms.length) wrong++;
    for (const when of ['before', 'after'] as const) {
      const { app, sums } = r[when];
      if (app.join() === sums.join()) continue;
      wrong++;
      const i = app.findIndex((x: string, k: number) => x !== sums[k]);
      console.log(`seed ${seed}, ${when} the correction, row ${i + 1}: the app "${app[i]}", our sums "${sums[i]}" (${app.length}/${sums.length} rows)`);
      break;
    }
  }
  for (const [what, n] of [...tally].sort()) console.log(`${what}: ${n}`);
  console.log(`${many} nights from seed ${first}: ${wrong} with a difference`);
  process.exit(wrong ? 1 : 0);
}
