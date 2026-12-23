// SlotForge Rally: the rules of a plugin in the engine (renderer/rally/ruling.ts): what a plugin may give, what it does to a run and to the points, that
// the Director can take it off and put it back, and that the same input always gives the same result, with or without the plugin itself.
process.env.TZ = 'UTC';
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const R = require('../renderer/rally/ruling.js'),
  Rules = require('../renderer/rally/rulebook.js'),
  H = require('../renderer/rally/hall.js'),
  St = require('../renderer/rally/standings.js'),
  C = require('../renderer/rally/championship.js'),
  Trail = require('../renderer/hall/audittrail.js'),
  F = require('./fixtures/rally/winter-event.ts'),
  { Scene, session } = require('./resultsscene.ts'),
  { example } = require('./fixtures/rally/plugins.ts');
type Any = any; // the engine's records and what a plugin sends

const DIGEST = 'a'.repeat(64);
const snap = (plan: Any, more: Any = {}) => ({ api: 2, id: 'club.test', name: 'Club rules', version: '1.2.0', digest: DIGEST, plan, ...more }); // prettier-ignore
const ctx = (hall: Any) => { const v = hall.snapshot(); return { nowUs: v.nowUs, wall: Math.round(v.wallAt0 + v.nowUs / 1000), by: 'Director' }; }; // prettier-ignore
const op = (o: string, ...args: Any[]) => ({ op: o, args });
const PLAN = {
  stage: [
    { id: 'slow', reason: 'Slow stage', when: op('gt', { var: 'stageMs' }, 45000), timeMs: 2000 },
    { id: 'classic', reason: 'Classic bonus', when: { class: 'Classic' }, timeMs: op('mul', { var: 'measuredMs' }, -0.01) },
    { id: 'far', reason: 'Too slow for the club', when: op('gt', { var: 'measuredMs' }, 60000), status: 'maxTime' }
  ]
};
const hallNow = () => H.restore(session(Scene.night('provisional')).hall.snapshot(), 1e6);
const switchOn = (hall: Any, plan: Any) => {
  const o = hall.recalculate({ overrides: { ...hall.event().overrides, 'penalties.plugin': plan && snap(plan) } }, ctx(hall));
  assert.equal(o.error, undefined);
  return o;
};
const pick = (r: Any) => ({ status: r.status, measuredUs: r.measuredUs, stageUs: r.stageUs, shownUs: r.shownUs, penalties: r.penalties, effects: r.effects }); // prettier-ignore
const text = (hall: Any) => JSON.stringify(hall.results().map(pick));

test('what a plugin gives is checked: only known values and operators, bounded, and never code', () => {
  assert.equal(R.plan(PLAN).stage.length, 3);
  const bad: [Any, RegExp][] = [
    [{}, /no rules/],
    [{ stage: [{ id: 'a', reason: 'x', timeMs: 'process.exit()' }] }, /Invalid rule formula/],
    [{ stage: [{ id: 'a', reason: 'x', timeMs: { var: 'notes' } }] }, /Unknown rule value/],
    [{ stage: [{ id: 'a', reason: 'x', timeMs: { var: 'place' } }] }, /Unknown rule value/],
    [{ stage: [{ id: 'a', reason: 'x', timeMs: op('constructor', 1) }] }, /Invalid operator/],
    [{ stage: [{ id: 'a', reason: 'x', timeMs: NaN }] }, /Invalid number/],
    [{ stage: [{ id: 'a', reason: '<b>x</b>', timeMs: 1 }] }, /Invalid reason/],
    [{ stage: [{ id: 'a', reason: 'x' }] }, /one of the two/],
    [{ stage: [{ id: 'a', reason: 'x', status: 'EXC' }] }, /maxTime or dnf/],
    [{ stage: [{ id: 'a', reason: 'x', timeMs: 1 }, { id: 'a', reason: 'y', timeMs: 1 }] }, /id of its own/], // prettier-ignore
    [{ stage: Array.from({ length: 17 }, (_, i) => ({ id: 'a' + i, reason: 'x', timeMs: 1 })) }, /Too many/],
    [{ points: [{ id: 'a', reason: 'x', points: op('lap', 1) }] }, /belong to a run/],
    [{ stage: [{ id: 'a', reason: 'x', timeMs: 1, notes: 1 }] }, /Unknown field/]
  ];
  for (const [plan, why] of bad) assert.throws(() => R.plan(plan), why);
  let deep: Any = 1;
  for (let i = 0; i < 12; i++) deep = op('abs', deep);
  assert.throws(() => R.plan({ stage: [{ id: 'a', reason: 'x', timeMs: deep }] }), /too complex/);
  // a rulebook keeps the rules, and nothing that is broken
  assert.equal(Rules.DEFAULT.penalties.plugin, null);
  assert.equal(Rules.DEFAULT.champ.plugin, null);
  assert.equal(Rules.resolve({ penalties: { plugin: snap(PLAN) } }).cfg.penalties.plugin.name, 'Club rules');
  const broken = Rules.clean({ penalties: { plugin: { ...snap(PLAN), plan: { stage: 'x' } } } });
  assert.equal(broken.rulebook.penalties.plugin, null);
  assert.equal(broken.warnings.length, 1);
  // the settings of a plugin (they may hold a key of a service) do not go into a rulebook
  assert.equal(R.fix({ ...snap(PLAN), settings: { token: 'secret' } }), undefined);
});

test('on a rally: seconds, a share of the time and max time, each with its reason; the measured times stay', () => {
  const hall = hallNow(),
    before = new Map<string, Any>(hall.results().map((r: Any) => [r.runId, r])),
    old = text(hall),
    o = switchOn(hall, PLAN);
  assert.ok(o.changes.length > 5);
  const kinds = new Set<string>();
  for (const r of hall.results()) {
    const was = before.get(r.runId),
      lines = r.penalties.filter((p: Any) => p.source === 'plugin');
    if (was.status !== 'ok' && was.status !== 'MT') {
      assert.deepEqual(pick(r), pick(was), 'a run without a time is not judged');
      continue;
    }
    const classic = hall.event().classes.find((c: Any) => c.id === hall.event().entries.find((e: Any) => e.entryId === r.entryId).classId).name === 'Classic'; // prettier-ignore
    assert.equal(lines.some((p: Any) => p.id.endsWith(':slow')), was.shownUs > 45e6); // prettier-ignore
    assert.equal(lines.some((p: Any) => p.id.endsWith(':classic')), classic); // prettier-ignore
    const far = lines.find((p: Any) => p.id.endsWith(':far'));
    if (far) {
      assert.equal(r.status, 'MT');
      assert.equal(far.label, 'Max time: Too slow for the club (Club rules)');
      assert.equal(r.measuredUs, hall.cfgOf(r.stage).run.maxTimeSec * 1e6);
      kinds.add('far');
    } else {
      assert.equal(r.measuredUs, was.measuredUs, 'the measured time is never touched');
      assert.equal(r.stageUs - was.stageUs, lines.reduce((n: number, p: Any) => n + p.us, 0)); // prettier-ignore
      lines.forEach((p: Any) => kinds.add(p.id.split(':').pop()));
    }
    for (const p of lines) assert.match(p.label, /\(Club rules\)$/);
  }
  assert.ok(kinds.has('slow') && kinds.has('classic'));
  // off again: as if it had never been there
  switchOn(hall, null);
  assert.equal(text(hall), old);
});

test('max time and DNF: the status counts, its own seconds do not come on top, and strip puts all back', () => {
  const hall = hallNow(),
    old = text(hall);
  for (const [status, is] of [
    ['maxTime', 'MT'],
    ['dnf', 'DNF']
  ]) {
    // prettier-ignore
    switchOn(hall, { stage: [{ id: 'a', reason: 'Late', timeMs: 3000 }, { id: 'b', reason: 'Out', status }] }); // prettier-ignore
    const r = hall.results().find((x: Any) => x.ruled);
    assert.equal(r.status, is);
    assert.equal(r.reason, 'plugin');
    assert.equal(r.shownUs, is === 'MT' ? r.measuredUs : null);
    assert.equal(r.penalties.find((p: Any) => p.id.endsWith(':a')).counted, false);
    assert.ok(St.standings(hall.event(), hall.results(), hall.cfg()).rows.length);
  }
  const plain = St.results(hall.event(), hall.results().slice(), Rules.resolve(null, { ...hall.event().overrides, 'penalties.plugin': null }).cfg); // prettier-ignore
  assert.equal(JSON.stringify(plain.map(pick)), old);
});

test('a bonus never brings a time to nothing, and nonsense of a formula is no seconds', () => {
  const hall = hallNow();
  switchOn(hall, { stage: [{ id: 'a', reason: 'Gift', timeMs: -1e9 }, { id: 'b', reason: 'Nothing', timeMs: op('div', 5, 0) }] }); // prettier-ignore
  const r = hall.results().find((x: Any) => x.status === 'ok');
  assert.equal(r.stageUs, 10000);
  assert.equal(r.penalties.filter((p: Any) => p.source === 'plugin').length, 1);
});

test('the Director takes a line off with a reason, sees it struck through, and can undo that; a final rally is locked', () => {
  const hall = hallNow();
  switchOn(hall, PLAN);
  const r = hall.results().find((x: Any) => x.status === 'ok' && x.penalties.some((p: Any) => p.id?.endsWith(':slow'))),
    line = r.penalties.find((p: Any) => p.id.endsWith(':slow')),
    now = () => hall.results().find((x: Any) => x.runId === r.runId),
    take = (id: string, reason: string) => hall.correct(r.runId, { kind: 'removePenalty', value: id, reason }, ctx(hall));
  assert.equal(take(line.id, '').error, 'Give a reason.');
  assert.equal(take(line.id, 'The marshal was in the way').error, undefined);
  assert.equal(now().penalties.find((p: Any) => p.id === line.id).removed, true);
  assert.equal(now().stageUs, r.stageUs - 2e6);
  assert.match(take(line.id, 'Again').error, /already removed/);
  const audit = hall.audit().at(-1),
    sc = { entry: () => null, results: hall.results(), cfg: hall.cfg() };
  assert.match(Trail.words(audit, sc), /slow stage \(club rules\) \+2 s removed · The marshal was in the way/);
  // it stays off in another recalculation, and after the hall was closed and opened again
  const again = H.restore(JSON.stringify(hall.snapshot()), 1e6);
  assert.equal(text(again), text(hall));
  assert.equal(hall.undo(audit.id, ctx(hall)).error, undefined);
  assert.equal(now().stageUs, r.stageUs);
  assert.match(Trail.words(hall.audit().at(-1), sc), /Slow stage \(Club rules\) counts again/);
});

test('the same input gives the same result, whatever became of the plugin', () => {
  const hall = hallNow(),
    plan = example('rules').plan();
  switchOn(hall, plan);
  const first = text(hall),
    json = JSON.stringify(hall.snapshot());
  for (let i = 0; i < 3; i++) switchOn(hall, plan);
  assert.equal(text(hall), first, 'worked out again');
  // (nothing here can reach a plugin: the rules are data in the rulebook of the rally)
  assert.equal(text(H.restore(json, 1e6)), first, 'another computer, without the plugin');
});

test('points: a plugin adds to the points of the place, with its reason; the Director can take them off', () => {
  const plan = { points: [{ id: 'p', reason: 'Every stage run', when: op('eq', { var: 'stagesRun' }, { var: 'stages' }), points: 1.5 }, { id: 'w', reason: 'Winner', when: op('eq', { var: 'place' }, 1), points: op('div', { var: 'points' }, 5) }] }; // prettier-ignore
  const base = F.cfg({ powerStage: { on: true } }),
    cfg = { ...base, champ: { ...base.champ, plugin: snap(plan) } };
  let event = { ...F.event(), state: 'provisional' };
  const runs = F.results(),
    was = C.round(event, runs, base).scores,
    now = C.round(event, runs, cfg).scores;
  const best = now.find((s: Any) => s.place === 1),
    old = was.find((s: Any) => s.driverId === best.driverId);
  assert.equal(best.pts, old.pts + 1.5 + old.pts / 5);
  assert.deepEqual(best.rules.map((x: Any) => x.label), ['Every stage run (Club rules)', 'Winner (Club rules)']); // prettier-ignore
  assert.equal(now.filter((s: Any) => s.excluded && s.rules).length, 0);
  const id = best.rules[0].id;
  assert.match(R.waive(event, id, true, 'x', { by: 'Director', wall: 1 }, ' ').error, /reason/);
  const done = R.waive(event, id, true, 'x', { by: 'Director', wall: 1 }, 'Not for guests');
  event = done.event;
  const off = C.round(event, runs, cfg).scores.find((s: Any) => s.driverId === best.driverId);
  assert.equal(off.pts, old.pts + old.pts / 5);
  assert.equal(off.rules[0].removed, true);
  assert.equal(C.round(R.waive(event, id, false, 'x', { by: 'Director', wall: 1 }, 'Mistake').event, runs, cfg).scores.find((s: Any) => s.driverId === best.driverId).pts, best.pts); // prettier-ignore
  assert.match(R.waive({ ...event, state: 'final' }, id, false, 'x', { by: 'D', wall: 1 }, 'r').error, /final/);
});

test('championship points of the Director: with a reason, on top of the place, taken off and put back; without them nothing changes', () => {
  const cfg = F.cfg({}),
    who = { by: 'Director', wall: 1 },
    base = F.event(),
    event = { ...base, state: 'provisional', championship: { id: 'c', round: 1 } },
    runs = F.results(),
    was = C.round(event, runs, cfg).scores,
    e = event.entries[0],
    mine = (ev: Any) => C.round(ev, runs, cfg).scores.find((s: Any) => s.driverId === e.driverId);
  assert.ok(was.every((s: Any) => !s.rules));
  for (const [pts, why, ev, error] of [
    [0, 'x', event, /not 0/],
    [1001, 'x', event, /not 0/],
    [2, ' ', event, /reason/],
    [2, 'x', { ...event, state: 'final' }, /final/],
    [2, 'x', { ...event, championship: null }, /not a round/]
  ] as Any[])
    assert.match(R.give(ev, e.entryId, pts, who, why).error, error);
  assert.match(R.give(event, 'nobody', 2, who, 'x').error, /not in the event/);
  const one = R.give(event, e.entryId, 2.5, who, 'Helped to build'),
    two = R.give(one.event, e.entryId, -1, who, 'Late'),
    old = mine(event).pts;
  assert.deepEqual([one.audit.action, one.audit.after.pts, one.audit.reason], ['pointsGiven', 2.5, 'Helped to build']);
  assert.equal(mine(one.event).pts, old + 2.5);
  assert.equal(mine(two.event).pts, old + 1.5);
  assert.deepEqual(mine(two.event).rules.map((x: Any) => x.label), ['Helped to build', 'Late']); // prettier-ignore
  const off = R.waive(two.event, two.event.points[0].id, true, 'x', who, 'Mistake');
  assert.equal(off.audit.action, 'pointsOff');
  assert.equal(mine(off.event).pts, old - 1);
  assert.equal(mine(R.waive(off.event, two.event.points[0].id, false, 'x', who, 'Right after all').event).pts, old + 1.5);
  assert.deepEqual(C.round(two.event, runs, cfg).scores.filter((s: Any) => s.driverId !== e.driverId), was.filter((s: Any) => s.driverId !== e.driverId)); // prettier-ignore
  assert.deepEqual(['2', '+2', '−2', '-0,5', '0', 'x', '2000', ''].map(R.readPoints), [2, 2, -2, -0.5, null, null, null, null]);
});
export type {}; // (a module of its own)
