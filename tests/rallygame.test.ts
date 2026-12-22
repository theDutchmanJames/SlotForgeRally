// SlotForge Rally: the game systems as the screens see them (renderer/rallygame.ts): where a car stands between its loops, what a service card would do,
// the weather people may know. Every number comes from the engine (rally/systems).
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const G = require('../renderer/rallygame.js'),
  S = require('../renderer/rally/standings.js'),
  Fx = require('../renderer/rally/systems/effects.js'),
  F = require('./fixtures/rally/winter-event.ts');
type Any = any; // the engine's records
type Result = Any;

const cfg = (mode = 'clock', more: Record<string, unknown> = {}): Any =>
  F.cfg({
    game: {
      service: { mode },
      fuel: { mode, weightPctPer10L: 0 },
      tyres: { mode, wornPctPer10: 0 },
      damage: { mode, sources: { deslot: false } },
      ...more
    }
  });
const hit = (no: number, part: string, levels: number, stage: number) => ({
  entryId: 'e' + no,
  part,
  levels,
  stage,
  reason: 'hit a rock',
  by: 'Director',
  wall: 0
});
// the evening of the brief (ENGINE-SPEC §9.3)
const evening = (state = 'now'): Any => ({
  ...F.event(state),
  service: {
    'e7@0': { tyres: 'gravelSoft', fuelL: 0, repair: [], wear: 26 },
    'e2@0': { tyres: 'gravelSoft', fuelL: 0, repair: [], wear: 2 }
  },
  damage: [hit(7, 'suspension', 1, 3), hit(5, 'gearbox', 2, 2)]
});
// after loop 1 of every group: the results of its first three stages
const loop1 = (c: Any): Result[] => {
  const ev = evening(),
    first = new Map<string, number[]>(ev.entries.map((e: Any) => [e.entryId, Fx.loopsFor(ev, e, c)[0]]));
  return F.results().filter((r: Result) => first.get(r.entryId)!.includes(r.stage));
};
const input = (c = cfg(), more: Any = {}): Any => ({ event: evening(), cfg: c, results: loop1(c), ...more });
const stopOf = (x: Any, id: string, loop = 1): Any => G.stopsOf(x, id).find((s: Any) => s.loop === loop)!;

test('the cards of the brief: car 7 in time, car 5 three minutes late, car 2 by itself', () => {
  const x = input(),
    s7 = stopOf(x, 'e7'),
    l7 = G.look(x, s7, { tyres: 'gravelSoft', fuelL: 18, repair: ['suspension'] });
  assert.equal(s7.state, 'open');
  assert.equal(s7.own, null);
  assert.equal(s7.stop.before.tyres.wear, 62);
  assert.deepEqual([l7.min, l7.minutes, l7.lateMin, l7.budget], [{ tyres: 4, fuel: 3, repairs: 6 }, 13, 0, 30]);
  assert.deepEqual(s7.next.map((n: Any) => n.stage), [4, 5]); // prettier-ignore
  const l5 = G.look(x, stopOf(x, 'e5'), { tyres: 'gravelSoft', fuelL: 14, repair: ['gearbox'] });
  assert.deepEqual([l5.minutes, l5.lateMin, l5.penaltySec], [33, 3, 30]);
  assert.deepEqual(l5.later, { what: 'gearbox', pct: 4 }, 'without the gearbox it is in time, for 4 % a stage');
  const s2 = stopOf(x, 'e2'),
    auto = G.autoFor(x, s2);
  assert.deepEqual([auto.tyres, auto.fuelL, auto.repair, G.look(x, s2, auto).minutes], ['keep', 12, [], 3]);
  assert.deepEqual(G.causeOf(x, 'e5', 'gearbox'), { source: 'The Director', stage: 2 });
});

test('a stop waits for the loop before it and closes when the car is called', () => {
  const c = cfg(),
    all = loop1(c),
    x = input(c, { results: all.filter(r => r.runId !== 'e7@3') });
  assert.equal(stopOf(x, 'e7').state, 'waiting');
  assert.equal(stopOf(input(), 'e7').state, 'open');
  const called = input(c, { called: (id: string, stage: number) => id === 'e7' && stage === 4 }),
    card = { tyres: 'snow', fuelL: 14, repair: [] },
    who = { by: 'Director', wall: 1 };
  assert.equal(stopOf(called, 'e7').state, 'closed');
  assert.match(G.setCard(called, 'e7', 1, card, who).error, /already been called/);
  assert.match(G.setCard(input(), 'e7', 1, { ...card, tyres: 'slick' }, who).error, /does not know/);
  assert.match(G.setCard(input(), 'e7', 4, card, who).error, /no such service/);
  const r = G.setCard(input(), 'e7', 1, card, who);
  assert.equal(r.event.service['e7@1'].tyres, 'snow');
  // what a car starts with is chosen before its first run
  assert.equal(stopOf(input(), 'e7', 0).state, 'closed');
  assert.equal(stopOf(input(c, { results: [] }), 'e7', 0).state, 'open');
});

test('parks: a group per loop, with how many still have to choose', () => {
  const x = input(),
    open = G.inService(x);
  assert.deepEqual(open.map((p: Any) => [p.group, p.loop, p.stops.length, p.open, p.todo]), [['A', 1, 7, 7, 7], ['B', 1, 7, 7, 7], ['C', 1, 4, 4, 4], ['D', 1, 4, 4, 4]]); // prettier-ignore
  assert.deepEqual(G.inService(input(cfg('off'))), []);
  assert.deepEqual(G.parks(input(cfg('off'))), []);
});

test('what is stored beside the event: chosen cards, and the automatic ones of cars that went on', () => {
  const x = { ...input(), results: F.results() },
    rows: Any[] = G.rows(x);
  assert.equal(rows.filter(r => r.loop === 1).length, 22);
  assert.equal(rows.filter(r => r.loop === 0).length, 2, 'only the start cards that were made');
  assert.equal(rows.find(r => r.entryId === 'e2' && r.loop === 1)!.card.auto, true);
  assert.deepEqual(G.rows(input(cfg('off'))), []);
});

test('compounds: what they cost on the next stages; weather that is only shown leaves tyres on the clock alone', () => {
  const wet = { ...evening(), weather: { 4: 'snow', 5: 'wet' } } as Any,
    of = (weather: string) => {
      const x = input(cfg('clock', { weather: { mode: weather, from: 'hand', forecast: 'accurate' } }), { event: wet });
      return G.compounds(x, stopOf(x, 'e7')).find((c: { id: string }) => c.id === 'gravelSoft');
    };
  assert.deepEqual(of('clock').pct, [4, 1]);
  assert.deepEqual(of('show').pct, [4, 3], 'as if it were dry');
  assert.deepEqual(of('off').pct, [4, 3]);
});

test('weather: known once the slot has begun, a forecast before that', () => {
  const c = cfg('clock', { weather: { mode: 'show', from: 'seeded', forecast: 'uncertain' } }),
    ev = { ...evening(), slot: 4 },
    x = { event: ev, cfg: c };
  assert.equal(G.weatherAt(x, 4, 4).forecast, false);
  assert.equal(G.weatherAt(x, 4, 5).forecast, true);
  assert.equal(G.weatherAt({ event: { ...ev, state: 'final' }, cfg: c }, 4, 5).forecast, false);
  assert.equal(G.weatherAt({ event: ev, cfg: cfg() }, 4, 4), null, 'off: no weather');
  const r = G.setWeather({ ...ev, weather: { 5: 'damp' } }, 5, 3, 'wet', { by: 'Director', wall: 1 });
  assert.deepEqual(r.event.weather[5], ['damp', 'damp', 'wet', 'wet', 'wet']);
  assert.match(G.setWeather(ev, 4, 3, 'wet', { by: 'Director', wall: 1 }).error, /snow/);
  assert.match(G.setWeather({ ...ev, state: 'final' }, 5, 3, 'wet', { by: 'Director', wall: 1 }).error, /final/);
});

test('Show only never changes an official time, whatever is chosen or happens', () => {
  const plain = S.results(evening(), F.results(), F.cfg()).map((r: Result) => [r.runId, r.status, r.shownUs]);
  const busy = { ...evening(), weather: { 1: 'heavyRain', 4: 'snow' } } as Any;
  busy.service = {
    ...busy.service,
    'e5@1': { tyres: 'snow', fuelL: 90, repair: ['gearbox'] },
    'e7@1': { tyres: 'wet', fuelL: 0, repair: [] }
  };
  const show = cfg('show', { weather: { mode: 'show', from: 'hand' }, luck: { random: true } }),
    of = (c: Any) => S.results(busy, F.results(), c);
  assert.deepEqual(of(show).map((r: Result) => [r.runId, r.status, r.shownUs]), plain); // prettier-ignore
  assert.ok(
    of(show).some((r: Result) => r.effects!.length),
    'the effects are there to see'
  );
  // one system on the clock: the shown ones do not reach the time through it
  for (const s of ['service', 'fuel', 'tyres', 'damage', 'weather']) {
    const mix = structuredClone(show),
      alone = structuredClone(show);
    for (const o of ['service', 'fuel', 'tyres', 'damage', 'weather'] as const) if (o !== s) alone.game[o].mode = 'off';
    mix.game[s as 'fuel'].mode = alone.game[s as 'fuel'].mode = 'clock';
    const times = (c: Any) => of(c).map((r: Result) => [r.runId, r.status, r.shownUs]);
    assert.deepEqual(times(mix), times(alone), s);
  }
});
export type {};
