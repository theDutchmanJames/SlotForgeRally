// SlotForge Rally: damage and failures (renderer/rally/systems/damage.ts, ENGINE-SPEC §9.6).
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const D = require('../renderer/rally/systems/damage.js'),
  Fx = require('../renderer/rally/systems/effects.js'),
  S = require('../renderer/rally/standings.js'),
  F = require('./fixtures/rally/winter-event.ts');

interface Effect {
  kind: string;
  us: number;
  counted: boolean;
  detail: Record<string, unknown>;
}
interface Result {
  runId: string;
  entryId: string;
  stage: number;
  status: string;
  shownUs: number | null;
  reason?: string;
  notes: { kind: string; atUs?: number }[];
  laps?: { cumUs: number }[];
  effects: Effect[];
}
const cfg = (damage: Record<string, unknown> = {}, more: Record<string, unknown> = {}) =>
  F.cfg({ game: { damage: { mode: 'clock', ...damage }, ...more } });
const off = { marshal: false, director: false, deslot: false, random: false };
const director = { wall: F.at('20:26'), by: 'Director' };
const hit = (ev: unknown, no: number, part: string, levels: number, stage: number, atUs?: number) =>
  D.addDamage(ev, { entryId: 'e' + no, part, levels, stage, atUs, reason: 'hit the barrier' }, director).event;
const runOf = (rs: Result[], id: string) => rs.find(r => r.runId === id)!;

test('damage from a marshal note, the Director, the deslot estimate; each source switch', () => {
  // car 2 on stage 1 (43.62): a marshal note at 13.62 s, and lap 3 of 20 s after two of 11.81
  const runs = (): Result[] => {
    const rs: Result[] = F.results();
    runOf(rs, 'e2@1').notes = [{ kind: 'offTrack', atUs: F.us(13.62) }, { kind: 'marshalSlow', atUs: F.us(14) }]; // prettier-ignore
    runOf(rs, 'e2@1').laps = [{ cumUs: F.us(11.81) }, { cumUs: F.us(31.81) }, { cumUs: F.us(43.62) }];
    return rs;
  };
  const ev = hit(F.event(), 2, 'engine', 1, 1);
  const kinds = (sources: Record<string, boolean>) =>
    Fx.compute(ev, runs(), cfg({ sources: { ...off, ...sources } })).runs['e2@1'].effects.map((e: Effect) => [e.kind, e.us, e.detail.part]);
  assert.deepEqual(kinds({}), []);
  assert.deepEqual(kinds({ marshal: true }), [['marshal', 600000, 'body']], '30 s × 2 %; a slow marshal is no damage');
  assert.deepEqual(kinds({ director: true }), [['director', 872400, 'engine']]);
  assert.deepEqual(kinds({ deslot: true }), [['deslot', 236200, 'body']], 'from the end of the slow lap: 11.81 s');
  assert.equal(kinds({ marshal: true, director: true, deslot: true }).length, 3);
  // all of it is carried to the next stage: body 2, engine 1
  const next = Fx.compute(ev, runs(), cfg()).runs['e2@2'];
  assert.deepEqual([next.before.damage.body, next.before.damage.engine], [2, 1]);
  assert.deepEqual([next.effects[0].kind, next.effects[0].us], ['carried', Math.round(26740000 * 0.06)]);
  // 150 % of the best other lap: 17.715 s is not over it
  assert.deepEqual(D.deslots([{ cumUs: 11810000 }, { cumUs: 11810000 + 17715000 }], cfg()), []);
  assert.deepEqual(D.deslots([{ cumUs: 11810000 }, { cumUs: 11810000 + 17715001 }], cfg()), [29525001]);
  assert.deepEqual(D.deslots([{ cumUs: 11810000 }], cfg()), [], 'one lap says nothing');
});

test('the Director adds damage: with a reason, and logged', () => {
  const order = { entryId: 'e5', part: 'gearbox', levels: 2, stage: 2, reason: 'hit the barrier' };
  const r = D.addDamage(F.event('now'), order, director);
  assert.deepEqual([r.audit.action, r.audit.after, r.audit.by], ['addDamage', { part: 'gearbox', levels: 2 }, 'Director']);
  assert.equal(r.event.damage.length, 1);
  assert.match(D.addDamage(F.event('now'), { ...order, reason: '' }, director).error, /reason/);
  assert.match(D.addDamage(F.event('now'), { ...order, levels: 4 }, director).error, /1 to 3/);
  assert.match(D.addDamage({ ...F.event(), state: 'final' }, order, director).error, /final/);
});

test('random failure chance per km', () => {
  const p = D.failChance('suspension', 1.1392, '80s90s', cfg());
  assert.equal((p * 100).toFixed(2), '0.91');
  assert.equal(D.failChance('suspension', 0, 'x', cfg()), 0);
  // a failure: level 2 when the level draw is 0.7 or more, from its point
  const draw = (_s: number, kind: string, st: number) =>
    st !== 4 ? 0.999 : kind === 'fail:suspension' ? 0.009 : kind === 'failPos:suspension' ? 0.5 : 0.8;
  const c = cfg({ sources: { ...off, random: true } }, { luck: { random: true } });
  const e: Effect = Fx.compute(F.event(), F.results(), c, { draw }).runs['e7@4'].effects[0];
  assert.deepEqual([e.kind, e.detail.part, e.detail.levels, e.us], ['random', 'suspension', 2, Math.round((47660000 / 2) * 0.04)]);
  // without random events nothing is drawn, also when the source is on
  const quiet = Fx.compute(F.event(), F.results(), cfg({ sources: { ...off, random: true } }), { draw });
  assert.ok(Object.values(quiet.runs as Record<string, { effects: Effect[] }>).every(r => !r.effects.length));
});

test('gearbox level 2 +0.81', () => {
  // car 5 leaves the gearbox as it is at service and drives Harbour Sprint in 20.28
  const ev = hit(F.event(), 5, 'gearbox', 2, 2, F.us(27.15));
  ev.service['e5@1'] = { tyres: 'keep', fuelL: 0, repair: [] };
  const c = cfg({}, { service: { mode: 'clock' } }),
    rs: Result[] = S.results(ev, F.results(), c);
  assert.equal(runOf(rs, 'e5@2').shownUs, F.us(27.15), 'it happened at the finish');
  assert.deepEqual([runOf(rs, 'e5@5').effects[0].us, runOf(rs, 'e5@5').shownUs], [811200, F.us(21.09)]);
  // repaired at service it costs nothing
  ev.service['e5@1'].repair = ['gearbox'];
  const fixed = structuredClone(ev);
  assert.equal(runOf(S.results(fixed, F.results(), c), 'e5@5').shownUs, F.us(20.28));
});

test('heavy damage retire vs rally2', () => {
  // car 8 (group B: stages 3, 1, 2 | 5, 4) breaks its engine on stage 1
  const ev = hit(F.event(), 8, 'engine', 3, 1, F.us(20)),
    say = (c: unknown) => {
      const rs: Result[] = S.results(ev, F.results(), c);
      return F.ROTATION.B.map((s: number) => [runOf(rs, 'e8@' + s).status, runOf(rs, 'e8@' + s).reason]);
    };
  const loops = { service: { mode: 'clock' } };
  assert.deepEqual(say(cfg({ heavy: 'rally2' }, loops)), [
    ['ok', undefined],
    ['MT', 'heavyDamage'],
    ['MT', 'heavyDamage'],
    ['ok', undefined],
    ['ok', undefined]
  ]);
  // at service the engine is repaired at its normal minutes: 3 × 15 = 45, also when the card forgot it
  const stop = Fx.compute({ ...ev, service: { 'e8@1': { tyres: 'keep', fuelL: 0, repair: [] } } }, F.results(), cfg({}, loops)).cars.e8
    .stops[0];
  assert.deepEqual([stop.minutes, stop.after.damage.engine, stop.after.out], [45, 0, null]);
  assert.deepEqual(say(cfg({ heavy: 'retire' }, loops)), [
    ['ok', undefined],
    ['MT', 'heavyDamage'],
    ['DNS', 'heavyDamage'],
    ['DNS', 'heavyDamage'],
    ['DNS', 'heavyDamage']
  ]);
  const dnf = F.cfg({ run: { breakdown: 'dnf' }, game: { damage: { mode: 'clock', heavy: 'retire' } } });
  assert.equal(say(dnf)[1][0], 'DNF');
  // show only: a warning, and every time stays
  const show = Fx.compute(ev, F.results(), cfg({ mode: 'show' }, loops));
  assert.deepEqual(show.runs['e8@1'].warnings, ['heavyDamage']);
  assert.deepEqual(
    say(cfg({ mode: 'show' }, loops)).map((x: unknown[]) => x[0]),
    ['ok', 'ok', 'ok', 'ok', 'ok']
  );
  // a stage the car is out for needs no run: it has its result at once
  const part = F.results().filter((r: Result) => r.runId !== 'e8@2');
  const made = runOf(S.results(ev, part, cfg({ heavy: 'rally2' }, loops)), 'e8@2');
  assert.deepEqual([made.status, made.shownUs], ['MT', F.us(120)]);
});
export type {};
