// SlotForge Rally: the game systems together (renderer/rally/systems/effects.ts, ENGINE-SPEC §9.1, §9.2, §9.8 and §9.9).
const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');
const Fx = require('../renderer/rally/systems/effects.js'),
  S = require('../renderer/rally/standings.js'),
  Rules = require('../renderer/rally/rulebook.js'),
  F = require('./fixtures/rally/winter-event.ts');

interface Result {
  runId: string;
  entryId: string;
  stage: number;
  status: string;
  measuredUs: number;
  stageUs: number;
  effects: { system: string; kind: string; us: number; counted: boolean }[];
  penalties: unknown[];
  notes: { kind: string; atUs?: number }[];
  marks: { effects: boolean };
}
const SYSTEMS = ['service', 'fuel', 'tyres', 'damage', 'weather'];
// everything on, with a lot of luck in it
const all = (mode: string, more: Record<string, unknown> = {}) =>
  F.cfg({
    game: {
      ...Object.fromEntries(SYSTEMS.map(s => [s, { mode }])),
      tyres: { mode, punctureBasePct: 30 },
      damage: { mode, sources: { random: true }, failPerScaleKm: { engine: 10, gearbox: 10, cooling: 10, suspension: 10 } },
      weather: { mode, timePct: { damp: 1, wet: 2, lightSnow: 1, snow: 3, fog: 1 } },
      luck: { random: true, equalDraw: false },
      ...more
    }
  });
const noted = (): Result[] =>
  F.results().map((r: Result, i: number) => (i % 7 ? r : { ...r, notes: [{ kind: 'deslot', atUs: Math.round(r.measuredUs / 3) }] }));

test('everything off: no effect computed or shown', () => {
  const cfg = Rules.resolve(Rules.DEFAULT, F.event().overrides).cfg;
  assert.equal(Fx.isOn(cfg), false);
  assert.deepEqual(Fx.compute(F.event(), noted(), cfg), { runs: {}, cars: {} });
  const rs: Result[] = S.results(F.event(), noted(), cfg);
  assert.equal(rs.length, 110);
  assert.ok(rs.every(r => !r.effects.length && r.stageUs === r.measuredUs));
  // each system by itself off: none of its effects
  for (const s of SYSTEMS) {
    const c = all('clock', { [s]: { mode: 'off' } });
    const out = Fx.compute(F.event(), noted(), c);
    assert.ok(!JSON.stringify(out.runs).includes(`"system":"${s}"`), s);
  }
});

test('show adds nothing, clock adds every effect to the measured time', () => {
  const show: Result[] = S.results(F.event(), noted(), all('show')),
    clock: Result[] = S.results(F.event(), noted(), all('clock'));
  assert.ok(show.some(r => r.effects.length > 2));
  assert.ok(show.every(r => r.stageUs === r.measuredUs && r.effects.every(e => !e.counted)));
  const kinds = new Set(clock.flatMap(r => r.effects.map(e => e.kind)));
  for (const k of ['fuelWeight', 'wrongTyre', 'puncture', 'carried', 'marshal', 'random', 'weather']) assert.ok(kinds.has(k), k);
  const one = clock.find(r => r.status === 'ok' && r.effects.length > 2 && !r.penalties.length)!;
  assert.equal(one.stageUs, one.measuredUs + one.effects.reduce((a, e) => a + e.us, 0));
  // the measured time is never changed
  for (const r of clock) if (r.status === 'ok') assert.equal(r.measuredUs, F.results().find((x: Result) => x.runId === r.runId).measuredUs);
  // the matrix marks a time with a counted effect
  const m = S.matrix(F.event(), noted(), all('clock'));
  assert.ok(m.rows.some((r: { cells: Result[] }) => r.cells.some(c => c.marks.effects)));
});

test('the order the runs are given in changes nothing', () => {
  const by = (rs: Result[]) => Object.fromEntries(rs.map(r => [r.runId, r]));
  const a = by(S.results(F.event(), noted(), all('clock'))),
    b = by(S.results(F.event(), noted().reverse(), all('clock')));
  assert.deepEqual(a, b);
});

test('equal draw: every car of a class has the same luck, its own chance', () => {
  const asked: string[] = [];
  const draw = (_s: number, kind: string, stage: number, subject: string) => {
    if (kind === 'puncture') asked.push(stage + '|' + subject);
    return 0.999;
  };
  Fx.compute(F.event(), F.results(), all('clock', { luck: { random: true, equalDraw: true } }), { draw });
  assert.deepEqual([...new Set(asked.map(x => x.split('|')[1]))].sort(), ['80s90s', 'classic', 'modern']);
});

test('effects never send power commands', () => {
  // nothing that comes out is a command …
  const out = JSON.stringify(Fx.compute(F.event(), noted(), all('clock')));
  assert.ok(!/"(cmd|command|power|voltage|out":\[)/.test(out));
  // … and the code of the systems has no way to give one
  const dir = path.join(__dirname, '..', 'renderer', 'rally', 'systems');
  for (const f of fs.readdirSync(dir)) {
    const code = fs.readFileSync(path.join(dir, f), 'utf8').replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, '');
    assert.ok(!/\bpower\b|voltage|relay|RallyDesk|RallyHall/i.test(code), f);
    assert.ok(!/Date\.now|Math\.random|document\./.test(code), f);
  }
});

test('a Show only system never changes an official time, for every mix of systems', () => {
  // every mix of off, show and clock with at least one of both: the same official results as with the shown systems off
  const official = (modes: string[]) => {
    const c = all('clock');
    SYSTEMS.forEach((s, i) => (c.game[s].mode = modes[i]));
    return (S.results(F.event(), noted(), c) as (Result & { shownUs: number; reason?: string })[]).map(r => [r.runId, r.status, r.reason, r.measuredUs, r.stageUs, r.shownUs]); // prettier-ignore
  };
  const without = new Map<string, unknown>();
  let mixes = 0;
  for (let n = 0; n < 3 ** SYSTEMS.length; n++) {
    const modes = SYSTEMS.map((_, i) => ['off', 'show', 'clock'][Math.floor(n / 3 ** i) % 3]);
    if (!modes.includes('show') || !modes.includes('clock')) continue;
    const quiet = modes.map(m => (m === 'show' ? 'off' : m)),
      key = quiet.join();
    if (!without.has(key)) without.set(key, official(quiet));
    assert.deepEqual(official(modes), without.get(key), SYSTEMS.map((s, i) => s + ' ' + modes[i]).join(', '));
    mixes++;
  }
  assert.equal(mixes, 243 - 32 - 32 + 1);
});

test('weather on Show only: the tyres count as dry, the difference is only shown', () => {
  const ev = { ...F.event(), weather: { 5: 'damp' }, service: { 'e7@0': { tyres: 'gravelSoft', fuelL: 0, repair: [] } } };
  const c = (mode: string) => F.cfg({ game: { tyres: { mode: 'clock' }, weather: { mode, from: 'hand' } } });
  const run = (mode: string): Result => S.results(ev, F.results(), c(mode)).find((r: Result) => r.runId === 'e7@5');
  const shown = run('show');
  assert.equal(shown.stageUs, run('off').stageUs);
  // 20.12 on gravel soft: dry tarmac +3 % = 0.6036 counts; damp would be +2 %: 0.2012 less, only shown
  const wrong = shown.effects.filter(e => e.kind === 'wrongTyre') as (Result['effects'][number] & { detail: Record<string, unknown> })[];
  assert.deepEqual(wrong.map(e => [e.us, e.counted]), [[603600, true], [-201200, false]]); // prettier-ignore
  assert.deepEqual([wrong[1].detail.showOnly, wrong[1].detail.because], [true, ['weather']]);
  assert.equal(run('clock').effects.find(e => e.kind === 'wrongTyre')!.us, 402400);
});

test('recalculate clock → show → clock gives the original result', () => {
  const ev = F.event(),
    first = Fx.recalculateEffects(ev, noted(), all('clock'));
  assert.ok(first.changes.length > 20);
  const show = Fx.recalculateEffects(ev, first.results, all('show')),
    again = Fx.recalculateEffects(ev, show.results, all('clock'));
  assert.deepEqual(again.results, first.results);
  assert.ok(
    first.results.some((r: Result & { before?: unknown }) => r.before),
    'a changed status is part of it'
  );
  assert.ok(show.results.every((r: Result) => r.stageUs === r.measuredUs));
  // and all off gives the runs as they were measured
  const none = Fx.recalculateEffects(ev, first.results, F.cfg()).results;
  assert.deepEqual(
    none.map((r: Result) => [r.runId, r.status, r.measuredUs]),
    F.results().map((r: Result) => [r.runId, r.status, r.measuredUs])
  );
  // the same settings again change nothing
  assert.deepEqual(Fx.recalculateEffects(ev, first.results, all('clock')).changes, []);
});

test('a missed stage and a max time get no effects; the car that drove still wears its tyres', () => {
  const g = Fx.compute(F.event(), F.results(), all('clock', { luck: { random: false } }));
  assert.equal(g.runs['e20@4'], undefined, 'car 20 was not there');
  assert.equal(g.runs['e20@5'].before.tyres.wear, 0);
  assert.deepEqual(g.runs['e9@3'].effects, []);
  assert.equal(g.runs['e9@1'].before.tyres.wear, 12);
});
export type {};

test('heavy damage never takes an exclusion away', () => {
  for (const heavy of ['retire', 'rally2']) {
    const cfg = F.cfg({ game: { damage: { mode: 'clock', heavy, sources: { director: true } }, service: { mode: 'off' } } }),
      event = { ...F.event(), damage: [{ entryId: 'e1', stage: 1, part: 'engine', levels: 3, reason: 'seen later', wall: 0, by: 'Director' }] },
      runs = F.results(),
      mine = runs.filter((r: Result) => r.entryId === 'e1'),
      of = (st: string) => Fx.planOf(event, event.entries.find((e: { entryId: string }) => e.entryId === 'e1')).findIndex((p: { stage: number }) => `${p.stage}` === st); // prettier-ignore
    const later = mine.filter((r: Result) => of(`${r.stage}`) > of('1'))[0];
    assert.ok(later, 'the car drove a stage after stage 1');
    const list = runs.map((r: Result) => (r.runId === later.runId ? { ...r, status: 'EXC', reason: 'Wrong configuration' } : r)),
      out: Result[] = S.results(event, list, cfg);
    assert.equal(out.find(r => r.runId === later.runId)!.status, 'EXC', heavy);
    const row = S.standings(event, list, cfg).rows.find((r: { entryId: string }) => r.entryId === 'e1');
    assert.deepEqual([row.pos, row.status], [null, 'EXC'], heavy);
    // (without the exclusion the damage does what it always did)
    assert.equal(S.results(event, runs, cfg).find((r: Result) => r.runId === later.runId).status, heavy === 'retire' ? 'DNS' : 'MT');
  }
});
