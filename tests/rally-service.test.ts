// SlotForge Rally: service park and loops (renderer/rally/systems/service.ts, ENGINE-SPEC §9.3).
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const V = require('../renderer/rally/systems/service.js'),
  Fx = require('../renderer/rally/systems/effects.js'),
  S = require('../renderer/rally/standings.js'),
  F = require('./fixtures/rally/winter-event.ts');

// every system on the clock (a Show only system would not feed the service), without costs of their own, so the penalty is what is seen
const cfg = (service: Record<string, unknown> = {}, more: Record<string, unknown> = {}) =>
  F.cfg({
    game: {
      service: { mode: 'clock', ...service },
      fuel: { mode: 'clock', weightPctPer10L: 0 },
      tyres: { mode: 'clock', wornPctPer10: 0, table: { gravelSoft: { gravel: 0, tarmac: 0, snow: 0, wet: 0 } } },
      damage: { mode: 'clock', pctPerLevel: 0, sources: { deslot: false } },
      ...more
    }
  });
const order = (no: number, part: string, levels: number, stage: number) => ({
  entryId: 'e' + no,
  part,
  levels,
  stage,
  reason: 'the evening of the brief',
  by: 'Director',
  wall: 0
});
// the evening of the brief: car 7 came in with 62 % wear and a level 1 suspension, car 5 with a level 2 gearbox, car 2 with 38 % wear
const evening = () => ({
  ...F.event(),
  service: {
    'e7@0': { tyres: 'gravelSoft', fuelL: 0, repair: [], wear: 26 },
    'e2@0': { tyres: 'gravelSoft', fuelL: 0, repair: [], wear: 2 },
    'e7@1': { tyres: 'gravelSoft', fuelL: 18, repair: ['suspension'] },
    'e5@1': { tyres: 'gravelSoft', fuelL: 12, repair: ['gearbox'] }
  },
  damage: [order(7, 'suspension', 1, 3), order(5, 'gearbox', 2, 2)]
});

test('loops: the longer ones first, in the order of the group', () => {
  assert.deepEqual(V.loopsOf([1, 2, 3, 4, 5], 2), [[1, 2, 3], [4, 5]]); // prettier-ignore
  assert.deepEqual(V.loopsOf([3, 1, 2, 5, 4], 2), [[3, 1, 2], [5, 4]]); // prettier-ignore
  assert.deepEqual(V.loopsOf([1, 2, 3, 4, 5], 1), [[1, 2, 3, 4, 5]]);
  assert.deepEqual(
    V.loopsOf([1, 2, 3, 4, 5, 6, 7], 3).map((l: number[]) => l.length),
    [3, 2, 2]
  );
  assert.deepEqual(V.loopsOf([1, 2], 5), [[1], [2]]);
  assert.deepEqual(Fx.loopsFor(F.event(), F.entries()[4], cfg()), [[3, 1, 2], [5, 4]]); // prettier-ignore
});

test('service minutes and late penalty', () => {
  const game = Fx.compute(evening(), F.results(), cfg()),
    stop = (no: number) => game.cars['e' + no].stops[0];
  // car 7: tyres 4, fuel 3, suspension level 1: 6
  assert.equal(stop(7).before.tyres.wear, 62);
  assert.deepEqual([stop(7).minutes, stop(7).lateMin, stop(7).penaltySec], [13, 0, 0]);
  assert.deepEqual(
    [stop(7).after.tyres, stop(7).after.fuelL, stop(7).after.damage.suspension],
    [{ compound: 'gravelSoft', wear: 0 }, 18, 0]
  );
  // car 5: tyres 4, fuel 3, gearbox level 2: 26 → 33 of 30 → +30.00 on his next stage (Harbour Sprint)
  assert.deepEqual([stop(5).minutes, stop(5).lateMin, stop(5).penaltySec], [33, 3, 30]);
  const run = (id: string, c = cfg()) => S.results(evening(), F.results(), c).find((r: { runId: string }) => r.runId === id);
  assert.deepEqual([run('e5@5').shownUs, run('e5@5').penalties[0].label], [F.us(50.28), 'Late from service (3 min)']);
  assert.equal(run('e5@4').shownUs, F.us(48.95), 'once, not on every stage');
  // show only: the line is there, but does not count
  const show = run('e5@5', cfg({ mode: 'show' }));
  assert.deepEqual([show.shownUs, show.penalties[0].us, show.penalties[0].counted], [F.us(20.28), F.us(30), false]);
  // car 2, nobody chose: keep (38 %), fuel 12 L: 3 minutes
  assert.equal(stop(2).before.tyres.wear, 38);
  assert.deepEqual([stop(2).minutes, stop(2).card.tyres, stop(2).card.fuelL, stop(2).card.auto], [3, 'keep', 12, true]);
  // a part of a minute over the budget counts as a minute
  assert.deepEqual(V.late(30, cfg()), { lateMin: 0, penaltySec: 0 });
  assert.deepEqual(V.late(30.5, cfg()), { lateMin: 1, penaltySec: 10 });
});

const car = (more: Record<string, unknown> = {}) => ({
  tyres: { compound: 'gravelSoft', wear: 38 },
  setsUsed: 1,
  spare: false,
  fuelL: 5,
  damage: { body: 0, suspension: 0, gearbox: 0, engine: 0, cooling: 0 },
  out: null,
  ...more
});
const loop2 = [F.STAGES[3], F.STAGES[4]];

test('auto service keeps tyres under 50 % wear and fuels the advisor', () => {
  const auto = (more = {}, c = cfg()) => V.autoCard(car(more), loop2, '80s90s', c);
  assert.deepEqual(auto(), { tyres: 'keep', fuelL: 12, repair: [], auto: true });
  assert.equal(auto({ tyres: { compound: 'snow', wear: 49.9 } }).tyres, 'keep');
  assert.equal(auto({ tyres: { compound: 'snow', wear: 50 } }).tyres, 'snow', 'a new set of the same compound');
  assert.equal(auto({ tyres: { compound: 'snow', wear: 80 }, setsUsed: 3 }).tyres, 'keep', 'no set left');
  assert.deepEqual(auto({ damage: { ...car().damage, gearbox: 2, body: 1 } }).repair, ['body', 'gearbox']);
  // what is off needs no service
  assert.deepEqual(auto({ tyres: { compound: 'snow', wear: 80 } }, cfg({}, { tyres: { mode: 'off' }, fuel: { mode: 'off' } })), {
    tyres: 'keep',
    fuelL: 0,
    repair: [],
    auto: true
  });
});

// (30 minutes; new tyres 4, fuel 3; a level of the body 4, suspension 6, gearbox 13, engine 15, cooling 8; the loop needs 7 L of fuel and 5 L reserve)
test('automatic within the service time: tyres and fuel, then the worst part first, as long as it fits; never late', () => {
  const inTime = (more = {}, service = {}, game = {}) => {
    const c = cfg({ nobodyChooses: 'inTime', ...service }, game),
      from = car(more),
      card = V.autoCard(from, loop2, '80s90s', c),
      stop = V.stop(from, card, c);
    assert.deepEqual([stop.lateMin, stop.penaltySec], [0, 0]);
    return { card, stop, left: V.leftOut(from, card, loop2, '80s90s', c) };
  };
  const hurt = (more: Record<string, number>) => ({ ...car().damage, ...more }),
    worn = { compound: 'snow', wear: 60 };

  // everything fits: the same work as the automatic service. 4 + 3 + suspension 6 + body 2 × 4 = 21
  let r = inTime({ tyres: worn, damage: hurt({ suspension: 1, body: 2 }) });
  assert.deepEqual(r.card, { tyres: 'snow', fuelL: 12, repair: ['body', 'suspension'], auto: true, inTime: true });
  assert.deepEqual([r.stop.minutes, r.left], [21, { tyres: false, fuel: false, parts: [] }]);

  // 4 + 3 = 7, 23 left: the gearbox (level 2: 26) comes first but does not fit, the suspension (6) does: 13
  r = inTime({ tyres: worn, damage: hurt({ gearbox: 2, suspension: 1 }) });
  assert.deepEqual(
    [r.card.repair, r.stop.minutes, r.stop.after.damage.gearbox, r.stop.after.damage.suspension],
    [['suspension'], 13, 2, 0]
  );
  assert.deepEqual(r.left.parts, [{ part: 'gearbox', was: 2, level: 2 }]);

  // the worst part first: 3 + cooling 2 × 8 = 19, 11 left: of the parts with level 1 the body (4) and the suspension (6), not the gearbox (13)
  r = inTime({ damage: hurt({ cooling: 2, gearbox: 1, suspension: 1, body: 1 }) });
  assert.deepEqual([r.card.repair, r.stop.minutes], [['body', 'suspension', 'cooling'], 29]);

  // a broken engine is 45 minutes. Mended by one level (15) the car drives; 4 + 3 more is 22, the body (4) still fits: 26
  r = inTime({ tyres: worn, damage: hurt({ engine: 3, body: 1 }), out: 'loop' });
  assert.deepEqual([r.card.levels, r.card.repair, r.stop.minutes], [{ engine: 1 }, ['body'], 26]);
  assert.deepEqual([r.stop.after.damage.engine, r.stop.after.damage.body, r.stop.after.out], [2, 0, null]);
  // a broken body is 12: 4, then 4 + 3, then its other two levels: whole again, in 19
  r = inTime({ tyres: worn, damage: hurt({ body: 3 }), out: 'loop' });
  assert.deepEqual([r.card.levels, r.card.repair, r.stop.minutes, r.stop.after.damage.body], [undefined, ['body'], 19, 0]);
  // no time for even one level: it stays broken, so the car stands still until its next service. The time goes to the rest (3)
  r = inTime({ damage: hurt({ engine: 3 }), out: 'loop' }, { budgetMin: 10 });
  assert.deepEqual([r.card.levels, r.stop.minutes, r.stop.after.damage.engine, r.stop.after.out], [{ engine: 0 }, 3, 3, 'loop']);

  // tyres (4) and fuel (3) do not fit in 5 minutes together: fuel when the tank would run dry, else the tyres
  r = inTime({ tyres: worn, fuelL: 5 }, { budgetMin: 5 });
  assert.deepEqual([r.card.tyres, r.card.fuelL, r.left.tyres], ['keep', 12, true]);
  r = inTime({ tyres: worn, fuelL: 11 }, { budgetMin: 5 });
  assert.deepEqual([r.card.tyres, r.card.fuelL, r.left.fuel], ['snow', 0, true]);

  // damage that is only shown takes no time away from the tyres and the fuel, which are on the clock (7 of 10 minutes)
  r = inTime({ tyres: worn, damage: hurt({ cooling: 3 }) }, { budgetMin: 10 }, { damage: { mode: 'show' } });
  assert.deepEqual([r.card.tyres, r.card.fuelL, r.stop.after.damage.cooling], ['snow', 12, 3]);
  // a system that is off needs nothing
  r = inTime({ tyres: worn, damage: hurt({ body: 1 }) }, {}, { tyres: { mode: 'off' }, fuel: { mode: 'off' }, damage: { mode: 'off' } });
  assert.deepEqual(r.card, { tyres: 'keep', fuelL: 0, repair: [], auto: true, inTime: true });
});

test('in a whole rally with 20 minutes: automatic is 9 minutes late, within the time car 5 drives on with its gearbox', () => {
  const run = (nobodyChooses: string) => {
    const c = cfg({ nobodyChooses, budgetMin: 20 }, { damage: { mode: 'clock', pctPerLevel: 2, sources: { deslot: false } } }),
      e = { ...evening(), service: {} };
    return { stop: Fx.compute(e, F.results(), c).cars.e5.stops[0], r: S.results(e, F.results(), c).find((x: { runId: string }) => x.runId === 'e5@5') }; // prettier-ignore
  };
  // auto: fuel 3 + gearbox 26 = 29 of 20: 9 × 10 s on Harbour Sprint (20.28)
  let x = run('auto');
  assert.deepEqual([x.stop.minutes, x.stop.lateMin, x.stop.after.damage.gearbox, x.r.shownUs], [29, 9, 0, F.us(110.28)]);
  // within the time: fuel alone; the gearbox (level 2) costs 2 × 2 % of 20.28 = 0.81
  x = run('inTime');
  assert.deepEqual([x.stop.minutes, x.stop.lateMin, x.stop.after.damage.gearbox, x.r.shownUs], [3, 0, 2, F.us(21.09)]);
});

test('a card that mends a part by some levels is kept as it is; a level that cannot be is refused', () => {
  const card = { tyres: 'keep', fuelL: 12, repair: [], levels: { engine: 1 } },
    who = { wall: 0, by: 'Director' };
  assert.deepEqual(V.setCard(F.event('now'), 'e7', 1, card, who).event.service['e7@1'].levels, { engine: 1 });
  assert.match(V.setCard(F.event('now'), 'e7', 1, { ...card, levels: { engine: 9 } }, who).error, /not complete/);
  // (it is about a broken part: at level 2 the card does not repair it, and a card without it repairs a broken part as a whole)
  assert.equal(V.mended(card, { ...car().damage, engine: 2 }, 'engine'), 0);
  assert.equal(V.mended({ repair: [] }, { ...car().damage, engine: 3 }, 'engine'), 3);
});

test('skip service', () => {
  const skip = cfg({ nobodyChooses: 'skip' }),
    game = Fx.compute({ ...evening(), service: {} }, F.results(), skip),
    stop = game.cars.e5.stops[0];
  assert.deepEqual([stop.minutes, stop.penaltySec, stop.after.damage.gearbox], [0, 0, 2]);
  assert.equal(stop.after.fuelL, stop.before.fuelL);
  assert.equal(stop.after.tyres.wear, 36);
});

test('a card is kept until the car is called; from the phone it is the same card', () => {
  const card = { tyres: 'snow', fuelL: 14, repair: [] },
    phone = { wall: F.at('20:26'), by: 'Phone' };
  const r = V.setCard(F.event('now'), 'e7', 1, card, phone);
  assert.deepEqual(r.event.service['e7@1'], { ...card, by: 'Phone', wall: F.at('20:26') });
  assert.deepEqual([r.audit.action, r.audit.by, r.audit.before], ['serviceCard', 'Phone', null]);
  assert.match(V.setCard(F.event('now'), 'e7', 1, card, phone, true).error, /already been called/);
  assert.match(V.setCard({ ...F.event(), state: 'final' }, 'e7', 1, card, phone).error, /final/);
  assert.match(V.setCard(F.event('now'), 'e7', 1, { ...card, repair: ['wings'] }, phone).error, /not complete/);
});
export type {};

test('the wear under which the automatic service keeps the tyres is a rule: 50 % unless the rulebook says otherwise', () => {
  const kept = (wear: number, keep?: number) => {
    const c = cfg();
    if (keep !== undefined) c.game.service.keepTyresPct = keep;
    const x = car();
    return V.autoCard({ ...x, tyres: { ...x.tyres, wear } }, loop2, '80s90s', c).tyres === 'keep';
  };
  assert.deepEqual([kept(49), kept(50)], [true, false]);
  assert.deepEqual([kept(29, 30), kept(30, 30), kept(1, 0), kept(99, 100)], [true, false, false, true]);
});
