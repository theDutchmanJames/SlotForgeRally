// SlotForge Rally: groups, the golf rotation, the slot timer and the run order (renderer/rally/rotation.ts, ENGINE-SPEC §6.7–§6.10).
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const R = require('../renderer/rally/rotation.js'),
  F = require('./fixtures/rally/winter-event.ts');

// the default rulebook, with other settings for groups and rotation
const cfg = (groups: Record<string, unknown> = {}) => F.cfg({ groups });
interface Driver {
  driverId: string;
  carIds: string[];
  classId?: string;
}
interface Group {
  id: string;
  driverIds: string[];
}
type Cells = Record<string, number | null>[];
interface Entry {
  entryId: string;
  driverId: string;
  carId: string;
  classId: string;
  no: number;
  checkIn: string;
}
interface Result {
  entryId: string;
  stage: number;
}
const some = (n: number): Driver[] => Array.from({ length: n }, (_, i) => ({ driverId: 'd' + (i + 1), carIds: ['c' + (i + 1)] }));
const sizes = (g: Group[]) => g.map(x => x.driverIds.length);
const row = (cells: Cells, g: string) => cells.map(c => c[g]);

test('group count and sizes', () => {
  assert.deepEqual(sizes(R.makeGroups(some(16), cfg())), [4, 4, 4, 4]);
  assert.deepEqual(sizes(R.makeGroups(some(17), cfg())), [5, 4, 4, 4]);
  assert.deepEqual(sizes(R.makeGroups(some(18), cfg())), [4, 4, 4, 3, 3]);
  // every group within size ± 1 wherever that can be done
  for (let size = 2; size <= 6; size++)
    for (let n = size * size; n < 60; n++)
      for (const s of R.groupSizes(n, size)) assert.ok(s >= size - 1 && s <= size + 1, `${n} drivers, size ${size}: ${s}`);
  assert.deepEqual(sizes(R.makeGroups(some(3), cfg())), [3]);
  assert.deepEqual(R.makeGroups([], cfg()), []);
  assert.deepEqual([0, 25, 26, 27].map(R.groupId), ['A', 'Z', 'AA', 'AB']);
});

test('balanced groups spread cars; shared cars kept together', () => {
  const drivers: Driver[] = R.driversOf(F.entries());
  assert.equal(drivers.length, 16);
  const g: Group[] = R.makeGroups(drivers, cfg());
  assert.deepEqual(sizes(g), [4, 4, 4, 4]);
  const cars = g.map(x => x.driverIds.reduce((n, d) => n + drivers.find(y => y.driverId === d)!.carIds.length, 0));
  assert.ok(Math.max(...cars) - Math.min(...cars) <= 1, 'cars per group: ' + cars);
  assert.equal(
    cars.reduce((a, b) => a + b),
    22
  );
  const mila = g.find(x => x.driverIds.includes('mila-bos'))!;
  assert.ok(mila.driverIds.includes('fleur-kok'));
  // drivers paired by hand stay together too
  const p: Group[] = R.makeGroups(drivers, cfg(), 1, { pairs: [['eva-de-boer', 'sem-willems']] });
  assert.ok(p.find(x => x.driverIds.includes('eva-de-boer'))!.driverIds.includes('sem-willems'));
  // every driver once
  assert.deepEqual(g.flatMap(x => x.driverIds).sort(), drivers.map(d => d.driverId).sort());
});

test('random groups reproducible from the seed', () => {
  const drivers = R.driversOf(F.entries()),
    make = (seed: number): Group[] => R.makeGroups(drivers, cfg({ make: 'random' }), seed);
  assert.deepEqual(make(48213), make(48213));
  assert.notDeepEqual(make(48213), make(48214));
  for (let s = 1; s < 60; s++) {
    const g = make(s);
    assert.ok(g.find(x => x.driverIds.includes('mila-bos'))!.driverIds.includes('fleur-kok'), 'the shared car, seed ' + s);
    assert.equal(new Set(g.flatMap(x => x.driverIds)).size, 16);
  }
});

test('groups by class put a class together; by hand changes nothing', () => {
  const drivers = some(8).map((d, i) => ({ ...d, classId: i % 2 ? 'modern' : 'classic' }));
  const g: Group[] = R.makeGroups(drivers, cfg({ make: 'byClass' }), 1, { classOrder: ['classic', 'modern'] });
  assert.deepEqual(
    g.map(x => x.driverIds),
    [
      ['d1', 'd3', 'd5', 'd7'],
      ['d2', 'd4', 'd6', 'd8']
    ]
  );
  const hand = [{ id: 'A', driverIds: ['d1', 'd2', 'd3'] }];
  assert.deepEqual(R.makeGroups(drivers, cfg({ make: 'byHand' }), 1, { current: hand }), hand);
});

test('moving a driver: a shared car stays together', () => {
  const drivers = R.driversOf(F.entries()),
    groups = F.groups();
  const no = R.moveDriver(groups, 'mila-bos', 'A', { drivers });
  assert.match(no.error, /shares a car/);
  assert.deepEqual(no.with, ['fleur-kok']);
  const both: Group[] = R.moveDriver(groups, 'mila-bos', 'A', { drivers, together: true }).groups;
  assert.ok(both[0].driverIds.includes('mila-bos') && both[0].driverIds.includes('fleur-kok'));
  assert.equal(both[2].driverIds.length, 2);
  const free: Group[] = R.moveDriver(groups, 'mila-bos', 'A', { drivers, keepSharedTogether: false }).groups;
  assert.ok(free[2].driverIds.includes('fleur-kok') && !free[2].driverIds.includes('mila-bos'));
  assert.match(R.moveDriver(groups, 'mila-bos', 'Z').error, /no group Z/);
  assert.deepEqual(groups, F.groups(), 'the groups that went in are not changed');
});

test('golf plan: every slot distinct, every group every stage once', () => {
  const plan = R.planRotation(['A', 'B', 'C', 'D'], [1, 2, 3, 4, 5], cfg());
  assert.deepEqual(row(plan.cells, 'A'), [1, 2, 3, 4, 5]);
  assert.deepEqual(row(plan.cells, 'B'), [2, 3, 4, 5, 1]);
  assert.deepEqual(row(plan.cells, 'C'), [3, 4, 5, 1, 2]);
  assert.deepEqual(row(plan.cells, 'D'), [4, 5, 1, 2, 3]);
  const six = R.planRotation(['A', 'B', 'C', 'D', 'E', 'F'], [1, 2, 3, 4, 5], cfg());
  assert.equal(six.slots, 6);
  for (const g of six.groups) assert.equal(row(six.cells, g).filter(x => x === null).length, 1, 'one rest for group ' + g);
  for (let S = 1; S <= 9; S++)
    for (let G = 1; G <= 9; G++)
      for (const how of ['balanced', 'random']) {
        const p = R.planRotation(
          Array.from({ length: G }, (_, i) => R.groupId(i)),
          Array.from({ length: S }, (_, i) => i + 1),
          cfg(),
          7,
          { how }
        );
        assert.deepEqual(
          R.validate(p).filter((x: { level: string }) => x.level === 'block'),
          [],
          `${S} stages, ${G} groups, ${how}`
        );
        assert.equal(p.slots, Math.max(S, G));
      }
});

test('a random plan is reproducible and keeps its seed; free running and no groups have no plan', () => {
  const plan = (seed: number) => R.planRotation(['A', 'B', 'C', 'D'], [1, 2, 3, 4, 5], cfg(), seed, { how: 'random' });
  assert.deepEqual(plan(5), plan(5));
  assert.equal(plan(5).seed, 5);
  assert.notDeepEqual(plan(5).cells, plan(6).cells);
  assert.equal(R.planRotation(['A'], [1], cfg({ mode: 'free' })), null);
  assert.equal(R.planRotation(['A'], [1], cfg({ mode: 'none' })), null);
});

test('fixed order plan runs groups one behind the other', () => {
  const p = R.planRotation(['A', 'B', 'C'], [1, 2, 3, 4], cfg({ mode: 'fixed' }));
  assert.equal(p.slots, 6);
  assert.deepEqual(row(p.cells, 'A'), [1, 2, 3, 4, null, null]);
  assert.deepEqual(row(p.cells, 'B'), [null, 1, 2, 3, 4, null]);
  assert.deepEqual(row(p.cells, 'C'), [null, null, 1, 2, 3, 4]);
  assert.deepEqual(R.validate(p), []);
});

test("validate accepts DATA's hand-made rotation and rejects a stage twice in a slot", () => {
  const rot = F.rotation();
  assert.deepEqual(R.validate(rot), []);
  const twice = R.setCell(rot, 4, 'B', 4).rotation; // (group A is on stage 4)
  const issues = R.validate(twice).map((x: { id: string; level: string }) => x.id + ':' + x.level);
  assert.deepEqual(issues.sort(), ['groupTwice:block', 'missing:block', 'stageTwice:block']);
  assert.deepEqual(rot, F.rotation(), 'an edit gives a new rotation');
  let rest = rot;
  for (const s of [2, 3]) rest = R.setCell(rest, s, 'A', null).rotation;
  assert.ok(R.validate(rest).some((x: { id: string; level: string }) => x.id === 'restTwice' && x.level === 'warn'));
  assert.match(R.setCell(rot, 7, 'A', 1).error, /no slot 7/);
  assert.match(R.setCell(rot, 1, 'Q', 1).error, /no group Q/);
  assert.match(R.setCell(rot, 1, 'A', 9).error, /no stage 9/);
  assert.equal(R.setCell(rot, 6, 'A', 1).rotation.slots, 6);
});

test('run order turns: the first driver rotates; no driver or shared car back to back', () => {
  const entries = F.entries();
  for (const g of F.groups()) {
    const firsts = new Set();
    for (let s = 0; s < 5; s++) {
      const order = R.runOrder(g, F.ROTATION[g.id][s], s, cfg(), { entries, rotation: F.rotation() });
      assert.deepEqual(
        R.checkOrder(
          order,
          entries,
          R.carsOfGroup(g, entries).map((e: Entry) => e.entryId)
        ),
        [],
        `group ${g.id} slot ${s + 1}`
      );
      firsts.add(entries.find((e: Entry) => e.entryId === order[0]).driverId);
    }
    assert.equal(firsts.size, 4, 'each driver of group ' + g.id + ' goes first once in turn');
  }
  // group A in slot 1: Jeroen, Pieter, Lotte, Sanne with their first cars, then the second cars
  assert.deepEqual(R.runOrder(F.groups()[0], 1, 0, cfg(), { entries }), ['e1', 'e3', 'e7', 'e12', 'e2', 'e4', 'e13']);
  // a rest slot is not a turn
  const rot = R.setCell(F.rotation(), 1, 'A', null).rotation;
  assert.equal(R.runOrder(F.groups()[0], 2, 1, cfg(), { entries, rotation: rot })[0], 'e1');
  // one driver with two cars: no order can keep them apart, and the check says so
  const two = entries.filter((e: Entry) => e.driverId === 'jeroen-bakker');
  const order = R.runOrder({ id: 'A', driverIds: ['jeroen-bakker'] }, 1, 0, cfg(), { entries: two });
  assert.deepEqual(order, ['e1', 'e2']);
  assert.equal(R.checkOrder(order, two)[0].id, 'driver');
});

test('run order by entry, number, class, standings and at random', () => {
  const entries = F.entries(),
    g = F.groups()[1]; // (group B: 5, 6, 8, 9, 10, 21, 22)
  const order = (runOrder: string, more = {}): string[] => R.runOrder(g, 5, 3, cfg({ runOrder }), { entries, ...more });
  assert.equal(order('entry')[0], 'e5');
  assert.equal(order('carNumber')[0], 'e5');
  const classes = order('class', { classes: ['classic', '80s90s', 'modern'] });
  assert.deepEqual(classes.slice(0, 3), ['e6', 'e9', 'e22']);
  assert.equal(order('reverseStandings', { standings: ['e5', 'e8', 'e10', 'e21', 'e6', 'e22', 'e9'] })[0], 'e9');
  assert.deepEqual(order('random', { seed: 4 }), order('random', { seed: 4 }));
  for (const o of ['entry', 'carNumber', 'class', 'random']) assert.deepEqual(R.checkOrder(order(o, { seed: 4 }), entries), [], o);
  // a car that is not checked in does not run
  const gone = F.entries().map((e: Entry) => (e.entryId === 'e9' ? { ...e, checkIn: 'dns' } : e));
  assert.ok(!R.runOrder(g, 5, 3, cfg(), { entries: gone }).includes('e9'));
});

test('DATA slot-4 run orders pass validation', () => {
  const entries = F.entries(),
    orders = F.runOrders();
  for (const [key, group] of [
    ['4@4', 0],
    ['5@4', 1],
    ['1@4', 2],
    ['3@4', 3]
  ] as [string, number][]) {
    const cars = R.carsOfGroup(F.groups()[group], entries).map((e: Entry) => e.entryId);
    assert.deepEqual(R.checkOrder(orders[key], entries, cars), [], key);
  }
  assert.deepEqual(R.checkOrder(['e14', 'e18'], entries), [{ id: 'sharedCar', at: 1, entryIds: ['e14', 'e18'] }]);
  assert.deepEqual(
    R.checkOrder(['e14', 'e14'], entries, ['e14', 'e18'])
      .map((x: { id: string }) => x.id)
      .sort(),
    ['driver', 'extra', 'missing']
  );
});

test('a skipped car keeps its turn and runs after the next car', () => {
  assert.deepEqual(R.skipCar(['a', 'b', 'c', 'd'], 'b'), ['a', 'c', 'b', 'd']);
  assert.deepEqual(R.skipCar(['a', 'b', 'c', 'd'], 'a', ['b']), ['b', 'c', 'a', 'd']);
  assert.deepEqual(R.skipCar(['a', 'b'], 'b'), ['a', 'b']);
});

test('slot timer: 12:04 left at 20:42:56', () => {
  const c = R.slotClock(F.event('now'), cfg(), F.at('20:42:56'), 4);
  assert.deepEqual([c.startWall, c.endWall], [F.at('20:30'), F.at('20:55')]);
  assert.equal(c.leftMs, (12 * 60 + 4) * 1000);
  assert.equal(c.phase, 'stage');
  // the slot from the clock alone
  assert.equal(R.slotClock(F.event('now'), cfg(), F.at('20:42:56')).slot, 4);
  assert.deepEqual(
    [R.slotClock(F.event('now'), cfg(), F.at('20:56')).phase, R.slotClock(F.event('now'), cfg(), F.at('21:26')).phase],
    ['changeover', 'over']
  );
  // a break moves the later slots; a stage can have a longer slot of its own
  const plan = { ...F.event('now'), breaks: [{ afterSlot: 2, min: 15 }] };
  assert.equal(R.slotTimes(plan, 2, cfg()).startWall, F.at('19:30'));
  assert.equal(R.slotTimes(plan, 3, cfg()).startWall, F.at('20:15'));
  plan.stages[2].slotMin = 40;
  assert.equal(R.slotTimes(plan, 4, cfg(), 3).endWall, F.at('21:25'));
});

const groupD = {
  startWall: F.at('20:30'),
  endWall: F.at('20:55'),
  nowWall: F.at('20:42:56'),
  firstCallWall: F.at('20:34'),
  cars: 4,
  ran: 1
};
test('group running late: 4 min start delay shown amber', () => {
  const l = R.lateState(groupD, cfg());
  assert.equal(l.lateMin, 4);
  assert.equal(l.amber, true);
  assert.ok(l.overrunMs < 0, 'its cars still fit in the slot');
  assert.equal(R.lateState({ ...groupD, firstCallWall: F.at('20:31') }, cfg()).amber, false);
  // nobody called yet: the delay grows with the clock
  assert.equal(R.lateState({ ...groupD, nowWall: F.at('20:33'), firstCallWall: null, ran: 0 }, cfg()).lateMin, 3);
});

test('projected over-run from the cars left', () => {
  const full = R.slotLoad(7, cfg());
  assert.deepEqual([full.needSec, full.over], [22 * 60 + 45, false]);
  assert.equal(R.slotLoad(8, cfg()).over, true);
  // at 20:42:56 with five cars to go: 5 × 3:15 = 16:15 → 20:59:11, 4:11 over
  const l = R.lateState({ ...groupD, firstCallWall: F.at('20:30'), cars: 7, ran: 2 }, cfg());
  assert.equal(l.projectedEndWall, F.at('20:59:11'));
  assert.equal(l.lateMs, (4 * 60 + 11) * 1000);
  // the same pace early in the slot is only a guess: the group came on time, so it is not late yet
  const early = R.lateState({ ...groupD, firstCallWall: F.at('20:30'), nowWall: F.at('20:36'), cars: 8, ran: 0 }, cfg());
  assert.deepEqual([early.overrunMs > 0, early.lateMs, early.amber], [true, 0, false]);
  assert.equal(
    R.lateState({ ...groupD, firstCallWall: F.at('20:33'), nowWall: F.at('20:36'), cars: 8, ran: 0 }, cfg()).lateMin,
    3,
    'what it came late counts at once'
  );
  // from two cars on their own pace counts: 2 cars in 8 minutes = 4 minutes a car
  const own = R.lateState({ ...groupD, firstCallWall: F.at('20:30'), lastDoneWall: F.at('20:38'), cars: 5, ran: 2 }, cfg());
  assert.equal(own.projectedEndWall, F.at('20:54:56'));
  // a group that is done is not late
  assert.equal(R.lateState({ ...groupD, ran: 4 }, cfg()).lateMs, 0);
});

test('a late group keeps its stage; the next group waits; other stages are not touched', () => {
  const ev = F.event('now'),
    rs: Result[] = F.results('final').filter((r: Result) => {
      const slot = F.ROTATION[ev.entries.find((e: Entry & { groupId: string }) => e.entryId === r.entryId).groupId].indexOf(r.stage) + 1;
      return slot < 4 || (slot === 4 && !(r.stage === 3 && r.entryId === 'e20')); // (group D still has car 20 to run on stage 3)
    });
  const occ = R.occupancy(ev, 5, rs);
  const of = (stage: number) => occ.find((o: { stage: number }) => o.stage === stage);
  assert.deepEqual(of(3), { stage: 3, group: 'D', fromSlot: 4, late: true, waiting: 'C' });
  assert.deepEqual(of(5), { stage: 5, group: 'A', fromSlot: 5, late: false, waiting: null });
  assert.deepEqual(of(4), { stage: 4, group: 'B', fromSlot: 5, late: false, waiting: null });
  assert.deepEqual(
    of(2),
    { stage: 2, group: null, fromSlot: null, late: false, waiting: 'D' },
    'stage 2 waits for group D, still busy on stage 3'
  );
  assert.match(R.mayRun(ev, 'C', 3, 5, rs, cfg()).error, /Group D is on stage 3/);
  assert.deepEqual(R.mayRun(ev, 'B', 4, 5, rs, cfg()), { ok: true });
  // the next slot starts by itself only when every stage is free
  const auto = cfg({ autoAdvance: true });
  assert.deepEqual(R.canAdvance(ev, 4, rs, auto).busy, [{ stage: 3, group: 'D' }]);
  assert.equal(R.canAdvance(ev, 4, rs, auto).auto, false);
  rs.push(F.results().find((r: Result) => r.entryId === 'e20' && r.stage === 3));
  assert.equal(R.canAdvance(ev, 4, rs, auto).auto, true);
  assert.equal(R.canAdvance(ev, 4, rs, cfg()).auto, false);
});

test('free running: any stage the group has not run yet', () => {
  const ev = { ...F.event('now'), rotation: null },
    rs = F.results('now'),
    free = cfg({ mode: 'free' });
  assert.match(R.mayRun(ev, 'A', 1, 4, rs, free).error, /already run stage 1/);
  assert.deepEqual(R.mayRun(ev, 'A', 5, 4, rs, free), { ok: true });
});

test('whereNow matches DATA §4', () => {
  const ev = F.event('now');
  const w = R.whereNow(ev, F.at('20:42:56'), { results: F.results('now'), desks: F.desks() }, cfg());
  const line = (stage: number) => {
    const x = w[stage - 1];
    return [x.state, x.group, x.onStage, x.next2, x.lastFinisher.entryId, x.lastFinisher.result.shownUs, x.lastFinisher.result.wall];
  };
  assert.deepEqual(line(1), ['Practice', 'C', 'e14', ['e16', 'e18'], 'e11', F.us(43.8), F.at('20:38')]);
  assert.deepEqual(line(2), ['Idle', null, null, ['e17', 'e19'], 'e21', F.us(26.9), F.at('20:21')]);
  assert.deepEqual(w[1].nextGroup, { group: 'D', slot: 5, startWall: F.at('21:00') });
  assert.deepEqual(line(3), ['CarCalled', 'D', 'e15', ['e19', 'e20'], 'e17', F.us(53.96), F.at('20:41')]);
  assert.deepEqual([w[2].done, w[2].of], [1, 4]);
  assert.deepEqual(line(4), ['Running', 'A', 'e12', ['e3', 'e2'], 'e4', F.us(49.12), F.at('20:42')]);
  assert.deepEqual(line(5), ['Countdown', 'B', 'e5', ['e8', 'e22'], 'e10', F.us(20.95), F.at('20:41')]);
  assert.deepEqual([w[4].done, w[4].of], [3, 7]);
  assert.equal(F.results('now').length, 74);
});
export type {};

// ---- who marshals (ev18) ----
// (one group of three cars with three drivers; a second car of the first driver at the end)
const small = (more: object = {}) => {
  const entry = (n: number, driverId: string, groupId = 'A') => ({ entryId: 'x' + n, no: n, driverId, carId: 'c' + n, classId: 'k', groupId, checkIn: 'in' }); // prettier-ignore
  return {
    ...F.event(),
    stages: [1, 2, 3].map(stage => ({ stage })),
    groups: [{ id: 'A', driverIds: ['a', 'b', 'c'] }, { id: 'B', driverIds: ['d', 'e'] }], // prettier-ignore
    entries: [entry(1, 'a'), entry(2, 'b'), entry(3, 'c'), entry(4, 'a'), entry(5, 'd', 'B'), entry(6, 'e', 'B')],
    rotation: { slots: 2, groups: ['A', 'B'], cells: [{ A: 1, B: null }, { A: null, B: 1 }] }, // prettier-ignore
    ...more
  };
};
const order = ['x1', 'x2', 'x3', 'x4'];
test('who marshals: the driver of the group who just ran; the last one for the first car', () => {
  const m = (car: string, busy: string[] = []) => R.marshalFor(small(), 1, 1, order, car, cfg(), busy);
  assert.deepEqual([m('x2'), m('x3'), m('x4')], ['x1', 'x2', 'x3']);
  assert.equal(m('x1'), 'x3', 'car 4 has the same driver as car 1, so the one before it');
  assert.equal(m('x3', ['x2']), 'x1', 'a driver whose car is on another stage cannot do it');
  assert.equal(R.marshalFor(small(), 1, 1, ['x1', 'x4'], 'x1', cfg()), null, 'one driver alone: nobody of the group');
  assert.deepEqual(R.marshals(small(), 1, 1, { order, onStage: 'x2', next: ['x3', 'x4'] }, cfg()), { now: 'x1', next: 'x2' });
  assert.deepEqual(R.marshals(small(), 1, 1, { order, onStage: null, next: ['x3', 'x4'] }, cfg()), { now: 'x2', next: 'x3' });
  assert.deepEqual(R.marshals(small(), 1, 1, { order, onStage: null, next: ['x1'], free: true }, cfg()), { now: null, next: 'x3' });
});
test('who marshals: a group without a stage, one driver per stage; a stage that is left over takes its own group', () => {
  const c = cfg({ marshals: 'freeGroup' }),
    m = (stage: number) => R.marshalFor(small(), stage, 1, order, 'x2', c);
  assert.deepEqual([m(1), m(2), m(3)], ['x5', 'x6', 'x1']);
});
test('who marshals: a club that does it another way names nobody', () => {
  assert.equal(R.marshalFor(small(), 1, 1, order, 'x2', cfg({ marshals: 'none' })), null);
});
test('who marshals on the sample night: on every stage, never the driver of the car there', () => {
  const ev = F.event('now'),
    w = R.whereNow(ev, F.at('20:42:56'), { results: F.results('now'), desks: F.desks() }, cfg()),
    driver = (id: string) => ev.entries.find((e: Entry) => e.entryId === id)?.driverId;
  assert.deepEqual([w[1].marshal.now, typeof w[1].marshal.next], [null, 'string'], 'a free stage: who does it when the group comes');
  for (const x of w.filter((y: { group: string | null }) => y.group)) {
    assert.ok(x.marshal.now, 'stage ' + x.stage);
    assert.notEqual(driver(x.marshal.now), driver(x.onStage || x.next2[0]));
  }
});

// ---- a driver with cars in two groups ----
// A: d1 (e1), d2 (e2); B: d3 (e3), d1 again with e4. Two stages: A 1-2, B 2-1
const twice = () => ({
  groups: [{ id: 'A', driverIds: ['d1', 'd2'] }, { id: 'B', driverIds: ['d3', 'd1'] }], // prettier-ignore
  stages: [{ stage: 1 }, { stage: 2 }],
  rotation: { mode: 'golf', slots: 2, seed: null, stages: [1, 2], groups: ['A', 'B'], cells: [{ A: 1, B: 2 }, { A: 2, B: 1 }] }, // prettier-ignore
  entries: [['e1', 'd1', 'A'], ['e2', 'd2', 'A'], ['e3', 'd3', 'B'], ['e4', 'd1', 'B']].map(([entryId, driverId, groupId], i) => ({ entryId, driverId, groupId, carId: 'c' + i, no: i + 1, checkIn: 'in' })) // prettier-ignore
});
const ran = (...ids: string[]) => ids.map(x => ({ entryId: x.split('@')[0], stage: Number(x.split('@')[1]), status: 'ok' }));

test('a group is its entries: a driver with a car in two groups moves neither of them on', () => {
  const ev = twice(),
    ids = (g: number) => R.carsOfGroup(ev.groups[g], ev.entries).map((e: Entry) => e.entryId);
  assert.deepEqual(
    [ids(0), ids(1)],
    [
      ['e1', 'e2'],
      ['e3', 'e4']
    ]
  );
  // e1 ran stage 1 and e4 ran stage 2: both groups have one car left where they are, though d1 has now been on both stages
  const now = ran('e1@1', 'e4@2');
  assert.deepEqual(R.stagesLeft(ev, now), { A: [], B: [] });
  assert.deepEqual(
    R.occupancy(ev, 2, now).map((o: { group: string }) => o.group),
    ['A', 'B']
  );
  assert.deepEqual(R.stagesLeft(ev, ran('e1@1', 'e2@1', 'e4@2')), { A: [1], B: [] });
  // an entry that names no group yet goes with its driver
  const old = { ...ev, entries: ev.entries.map(e => (e.entryId === 'e2' ? { ...e, groupId: null } : e)) };
  assert.deepEqual(R.carsOfGroup(ev.groups[0], old.entries).length, 2);
});

test('the cars that nobody calls any more are named, whatever the cause', () => {
  const ev = twice();
  assert.deepEqual(R.leftBehind(ev, ran('e1@1')), [], 'group A is still on stage 1');
  // e2 was away at stage 1, and group A went on
  assert.deepEqual(R.leftBehind(ev, ran('e1@1', 'e1@2')), [{ stage: 1, entryId: 'e2', group: 'A', later: false }]);
  const loose = { ...ev, entries: [...ev.entries, { entryId: 'e5', driverId: 'd9', groupId: null, carId: 'c9', no: 5, checkIn: 'in' }] };
  assert.deepEqual(
    R.leftBehind(loose, []).map((x: { stage: number; entryId: string; group: string | null }) => [x.stage, x.entryId, x.group]),
    [[1, 'e5', null], [2, 'e5', null]] // prettier-ignore
  );
  loose.entries[4].checkIn = 'wd';
  assert.deepEqual(R.leftBehind(loose, []), []);
});

test('the slots in which a driver or a car would have to be on two stages', () => {
  const ev = twice(),
    at = (x: object, g: string, from?: number) => R.twoPlaces(ev, x, g, from);
  // d2 is in A: a second car of his in B is on the other stage in both slots
  assert.deepEqual(at({ driverId: 'd2', carId: 'c8' }, 'B'), [{ entryId: 'e2', group: 'A', slots: [1, 2] }]);
  assert.deepEqual(at({ driverId: 'd2', carId: 'c8' }, 'B', 2)[0].slots, [2]);
  assert.deepEqual(at({ driverId: 'd2', carId: 'c8' }, 'A'), []);
  // the same car with another driver
  assert.deepEqual(at({ driverId: 'd9', carId: 'c2' }, 'A'), [{ entryId: 'e3', group: 'B', slots: [1, 2] }]);
});
