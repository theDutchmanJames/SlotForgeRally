// SlotForge Rally: entries, classes, check-in, scrutineering, parc fermé, late entries and the state of the event (renderer/rally/event.ts, ENGINE-SPEC §6).
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const E = require('../renderer/rally/event.js'),
  R = require('../renderer/rally/rotation.js'),
  F = require('./fixtures/rally/winter-event.ts');

interface Entry {
  entryId: string;
  no: number;
  driverId: string;
  classId: string;
  groupId: string;
  checkIn: string;
  scrut: { items: { id: string; pass: boolean; value?: number; kept?: boolean }[]; result: string }[];
}
interface Result {
  entryId: string;
  stage: number;
  status: string;
  shownUs: number;
}
const director = (hm: string) => ({ wall: F.at(hm), by: 'Director' });
const cls = (id: string) => F.CLASSES.find((c: { id: string }) => c.id === id);
const without = (...nos: number[]) => ({ ...F.event('now'), entries: F.entries().filter((e: Entry) => !nos.includes(e.no)) });

test('eligibility by year and axle width', () => {
  const cars = F.cars();
  const wide = E.eligible({ ...cars[9], rearAxleMm: 58.4 }, cls('classic'));
  assert.equal(wide.ok, false);
  assert.deepEqual(wide.failed, [{ field: 'rearAxleMm', value: 58.4, limit: 58, op: '<=' }]);
  assert.equal(E.eligible(cars[20], cls('modern')).ok, true); // (VW Polo R Rally: 2013, 61.5 mm)
  assert.equal(E.eligible(cars[20], cls('80s90s')).failed.length, 2);
  // every car of the evening is in the class it was entered in, and only there
  for (const [no, , , classId] of F.CARS)
    assert.ok(
      E.classesFor(cars[no], F.CLASSES).some((c: { id: string }) => c.id === classId),
      'car ' + no
    );
  // the ends of a range are in it; a value that is not known is asked for, not failed
  const s80 = cls('80s90s');
  assert.deepEqual(
    [1979, 1980, 1999, 2000].map(y => E.eligible({ carId: 'x', firstRallied: y, rearAxleMm: 60 }, s80).ok),
    [false, true, true, false]
  );
  assert.deepEqual(E.eligible({ carId: 'x', firstRallied: 1985 }, s80), { ok: true, failed: [], unknown: ['rearAxleMm'] });
  assert.equal(E.checkClass({ ...cars[9], rearAxleMm: 58.4 }, cls('classic'), F.cfg()).level, 'warn');
  assert.equal(
    E.checkClass({ ...cars[9], rearAxleMm: 58.4 }, cls('classic'), F.cfg({ entries: { outsideClass: 'block' } })).level,
    'block'
  );
});

test('entry limit warning vs block', () => {
  const second = { entryId: 'e23', driverId: 'sanne-de-vries', carId: 'car23', classId: 'modern' }; // (she has car 13 in Modern)
  const warn = E.checkLimits(F.entries(), second, F.cfg());
  assert.deepEqual([warn.ok, warn.level], [false, 'warn']);
  assert.match(warn.why[0], /1 car in Modern/);
  const block = F.cfg({ entries: { overLimit: 'block' } });
  assert.equal(E.checkLimits(F.entries(), second, block).level, 'block');
  // "Add anyway" is logged
  const ev = F.event('now');
  const asked = E.addEntry(ev, second, F.cfg(), director('18:20'));
  assert.ok(asked.error && asked.warnings.length === 1 && !asked.event);
  const added = E.addEntry(ev, second, F.cfg(), director('18:20'), { anyway: true });
  assert.equal(added.event.entries.length, 23);
  assert.equal(added.entry.no, 23);
  assert.match(added.audit.reason, /Added anyway/);
  assert.match(E.addEntry(ev, second, block, director('18:20'), { anyway: true }).error, /1 car in Modern/);
  assert.equal(ev.entries.length, 22, 'the event that went in is not changed');
  // the other limits; 0 = no limit; a withdrawn car does not count
  const limits = (entries: Record<string, unknown>, e = second, list = F.entries()) =>
    E.checkLimits(list, e, F.cfg({ entries })).why.length;
  assert.equal(limits({ perClassPerDriver: 0 }), 0);
  assert.equal(limits({ perClassPerDriver: 0, perDriver: 2 }), 1);
  assert.equal(limits({ perClassPerDriver: 0, maxEntries: 22 }), 1);
  assert.equal(limits({ perClassPerDriver: 0, maxEntries: 23 }), 0);
  assert.equal(limits({ perClassPerDriver: 0, maxPerClass: 7 }), 1);
  const wd = F.entries().map((e: Entry) => (e.no === 13 ? { ...e, checkIn: 'wd' } : e));
  assert.equal(limits({}, second, wd), 0);
  assert.equal(
    E.checkLimits(F.entries(), { ...second, classId: 'classic', carId: 'car14' }, F.cfg({ entries: { sharedCars: 'no' } })).level,
    'block'
  );
});

test('car numbers oneUp, classBlocks, season; clash check', () => {
  const list = F.entries().filter((e: Entry) => e.no !== 5);
  const e = { classId: 'modern', driverId: 'bram-mulder' };
  assert.equal(E.nextNumber(list, e, F.cfg()), 23, 'the gap at 5 stays');
  assert.equal(E.nextNumber([], e, F.cfg()), 1);
  const blocks = F.cfg({ entries: { carNumbers: 'classBlocks' } });
  assert.equal(E.nextNumber([], { ...e, classId: 'classic' }, blocks), 101);
  assert.equal(E.nextNumber([{ no: 301 }, { no: 303 }, { no: 101 }], e, blocks), 304);
  const season = F.cfg({ entries: { carNumbers: 'season' } }),
    roster = [
      { driverId: 'bram-mulder', no: 44, from: 1 },
      { driverId: 'sem-willems', no: 7, from: 1 }
    ];
  assert.equal(E.nextNumber([], e, season, { roster }), 44);
  assert.equal(E.nextNumber([{ no: 44 }], e, season, { roster }), 45, 'his second car');
  assert.match(E.checkNumber(F.entries(), 14).error, /Number 14 is already used by Mila Bos/);
  assert.deepEqual(E.checkNumber(F.entries(), 14, 'e14'), { ok: true });
  for (const bad of [0, -3, 1.5, NaN]) assert.ok(E.checkNumber([], bad).error);
});

test('withdrawn entry keeps its times and shows WD', () => {
  const ev = F.event('now'),
    results = F.results('now');
  const w = E.withdraw(ev, 'e9', director('20:50'), 'broken axle');
  assert.equal(E.entryOf(w.event, 'e9').checkIn, 'wd');
  assert.deepEqual(
    [w.audit.action, w.audit.before, w.audit.after, w.audit.reason],
    ['withdraw', { checkIn: 'in' }, { checkIn: 'wd' }, 'broken axle']
  );
  assert.equal(results.filter((r: Result) => r.entryId === 'e9').length, 4);
  assert.match(E.mayCall(w.event, 'e9', F.cfg()).error, /Car 9 is withdrawn/);
  assert.ok(!E.openRuns(w.event, results).some((x: Result) => x.entryId === 'e9'));
  assert.ok(!R.carsOfGroup(w.event.groups[1], w.event.entries).some((e: Entry) => e.no === 9));
});

test('check-in: only checked-in entries go into groups; a no-show is DNS everywhere', () => {
  let ev = { ...without(), state: 'setup', entries: F.entries().map((e: Entry) => ({ ...e, checkIn: 'notYet' })) };
  assert.deepEqual(R.driversOf(ev.entries), []);
  for (const e of F.entries()) if (e.no !== 20) ev = E.setCheckIn(ev, e.entryId, 'in', director('18:31')).event;
  assert.equal(ev.state, 'checkin');
  assert.equal(R.driversOf(ev.entries).length, 15);
  const no = E.setCheckIn(ev, 'e20', 'dns', director('19:00'));
  const dns = E.dnsResults(no.event, 'e20');
  assert.deepEqual(
    dns.map((r: Result) => [r.stage, r.status]),
    [1, 2, 3, 4, 5].map(s => [s, 'DNS'])
  );
  assert.equal(E.dnsResults(no.event, 'e3', F.results('now')).length, 2, 'only where there is no result yet');
  assert.match(E.mayCall(ev, 'e20', F.cfg()).error, /not checked in/);
});

test('scrutineering block, Director override logged, re-check keeps the passed items', () => {
  const kees = (hm: string) => ({ wall: F.at(hm), by: 'Kees Dekker' });
  let ev = { ...F.event('now'), entries: F.entries().map((e: Entry) => ({ ...e, scrut: [] })) };
  const cfg = F.cfg();
  const ticks = ['class', 'magnets', 'motor', 'figures'].map(id => ({ id, pass: true }));
  assert.match(E.scrutinise(ev, 'e9', { items: ticks }, cfg, kees('18:38')).error, /Not every item/);
  const first = E.scrutinise(
    ev,
    'e9',
    { items: [...ticks, { id: 'rearAxle', value: 58.4 }], note: 'Wide rear wheels fitted.' },
    cfg,
    kees('18:38')
  );
  assert.equal(first.record.result, 'failed');
  assert.deepEqual(first.audit.after, { result: 'failed', failed: ['rearAxle'] });
  assert.match(E.mayCall(first.event, 'e9', cfg).error, /Car 9 failed scrutineering/);
  // only marked: the car may start, with a warning
  assert.deepEqual(E.mayCall(first.event, 'e9', F.cfg({ control: { failedCar: 'flagged' } })).warnings, ['Car 9 failed scrutineering.']);
  // the Director lets it start: needs a reason and is logged
  assert.match(E.letStart(first.event, 'e9', director('18:40'), ' ').error, /reason/);
  const let_ = E.letStart(first.event, 'e9', director('18:40'), 'only 0.4 mm');
  assert.deepEqual([let_.audit.action, let_.audit.by, let_.audit.reason], ['letStart', 'Director', 'only 0.4 mm']);
  assert.equal(E.mayCall(let_.event, 'e9', cfg).ok, true);
  // the re-check at 18:52: only the axle is measured again, the other four items are kept
  const again = E.scrutinise(first.event, 'e9', { items: [{ id: 'rearAxle', value: 57.9 }] }, cfg, kees('18:52'));
  assert.equal(again.record.result, 'passed');
  assert.equal(again.record.items.filter((i: { kept?: boolean }) => i.kept).length, 4);
  assert.deepEqual(
    again.event.entries[8].scrut.map((r: { result: string }) => r.result),
    ['failed', 'passed'],
    'the first check stays'
  );
  assert.deepEqual(E.mayCall(again.event, 'e9', cfg), { ok: true, warnings: [] });
  // the axle limit is the one of the class: 58.4 mm is fine in 80s & 90s
  ev = E.scrutinise(ev, 'e2', { items: [...ticks, { id: 'rearAxle', value: 58.4 }] }, cfg, kees('18:39')).event;
  assert.equal(E.scrutState(E.entryOf(ev, 'e2')), 'passed');
  // the fixture holds the same facts
  assert.deepEqual(
    F.event().entries[8].scrut.map((r: { result: string }) => r.result),
    ['failed', 'passed']
  );
});

const JULIA = {
  entryId: 'e20',
  no: 20,
  driverId: 'julia-de-graaf',
  driverName: 'Julia de Graaf',
  carId: 'car20',
  classId: 'modern',
  groupId: 'D',
  rtr: true
};
const at1942 = () => {
  // slot 2, group D has run Stage 4 without her
  const ev = { ...without(20), slot: 2 };
  ev.groups[3].driverIds = ev.groups[3].driverIds.filter((d: string) => d !== 'julia-de-graaf');
  const results = F.results('now').filter((r: Result & { wall: number }) => r.entryId !== 'e20' && r.wall < F.at('19:30'));
  return { ev, results };
};

test('late entry gets max time on missed stages', () => {
  const { ev, results } = at1942();
  const r = E.addLateEntry(ev, JULIA, F.cfg(), director('19:42'), { results, car: F.cars()[20] });
  assert.deepEqual(r.warnings, []);
  assert.deepEqual(r.entry.late, { wall: F.at('19:42'), missed: [4] });
  assert.equal(r.entry.checkIn, 'in');
  assert.ok(r.event.groups[3].driverIds.includes('julia-de-graaf'));
  assert.deepEqual(
    r.missed.map((m: Result & { reason: string }) => [m.stage, m.status, m.shownUs, m.reason]),
    [[4, 'MT', F.us(120), 'missed']]
  );
  assert.deepEqual(r.audit.after, { no: 20, groupId: 'D', missed: [4] });
  // in slot 1 nothing is missed yet, unless the group has already left the stage
  const early = { ...ev, slot: 1 };
  assert.deepEqual(E.missedStages(early, 'D', F.cfg(), F.at('19:10'), []), []);
  // a stage's own max time counts
  const own = structuredClone(ev);
  own.stages[3].overrides = { run: { maxTimeSec: 90 } };
  assert.equal(E.addLateEntry(own, JULIA, F.cfg(), director('19:42'), { results }).missed[0].shownUs, F.us(90));
  assert.match(E.addLateEntry(ev, { ...JULIA, groupId: 'Q' }, F.cfg(), director('19:42')).error, /Choose a group/);
});

test('missedStage dns / notClassified', () => {
  const { ev, results } = at1942();
  const missed = (missedStage: string) => E.addLateEntry(ev, JULIA, F.cfg({ run: { missedStage } }), director('19:42'), { results }).missed;
  assert.deepEqual([missed('dns')[0].status, missed('dns')[0].shownUs], ['DNS', null]);
  assert.equal(missed('notClassified')[0].status, 'NC');
});

test("late entry's run on a free stage replaces the MT, audited", () => {
  const results = F.results('final');
  const run = { runId: 'e20@4', entryId: 'e20', stage: 4, status: 'ok', measuredUs: F.us(48.9), shownUs: F.us(48.9), accepted: true };
  const r = E.replaceMissed(results, run, director('21:30'));
  assert.equal(r.results.length, 110);
  assert.equal(r.results.find((x: Result) => x.entryId === 'e20' && x.stage === 4).shownUs, F.us(48.9));
  assert.deepEqual(
    [r.audit.runId, r.audit.before, r.audit.after],
    ['e20@4', { status: 'MT', us: F.us(120) }, { status: 'ok', us: F.us(48.9) }]
  );
  // a max time from a breakdown is not a missed stage
  assert.match(E.replaceMissed(results, { ...run, entryId: 'e9', stage: 3 }, director('21:30')).error, /not missed/);
});

const parc = F.cfg({ control: { parcFerme: true } });
test('parc fermé late-out penalty', () => {
  // car 8 is called at 20:43, so it is due out at 20:41; it leaves at 20:43: 2 minutes × 5 s
  const inside = E.parcIn(F.event('now'), 'e8', F.at('20:43'), parc, director('20:30')).event;
  const out = E.parcOut(inside, 'e8', parc, director('20:43'));
  assert.equal(E.entryOf(out.event, 'e8').parc[0].outDueWall, F.at('20:41'));
  assert.equal(out.lateMin, 2);
  assert.equal(out.penalty.sec, 10);
  // it waits for the car's next run, and is taken once
  const taken = E.takePending(out.event, 'e8');
  assert.deepEqual(
    taken.penalties.map((p: { sec: number; source: string }) => [p.source, p.sec]),
    [['parcFerme', 10]]
  );
  assert.deepEqual(E.takePending(taken.event, 'e8').penalties, []);
  // a minute that has begun counts; on time costs nothing
  assert.equal(E.parcOut(inside, 'e8', parc, director('20:41:01')).lateMin, 1);
  assert.equal(E.parcOut(inside, 'e8', parc, director('20:41')).penalty, null);
  assert.match(E.parcOut(out.event, 'e8', parc, director('20:44')).error, /not in parc fermé/);
  assert.match(E.parcIn(inside, 'e8', null, parc, director('20:31')).error, /already in/);
});

test('call warns while the car is in parc fermé', () => {
  const inside = E.parcIn(F.event('now'), 'e8', F.at('20:43'), parc, director('20:30')).event;
  assert.deepEqual(E.mayCall(inside, 'e8', parc), { ok: true, warnings: ['Car 8 is in parc fermé.'] });
  assert.deepEqual(E.mayCall(E.parcOut(inside, 'e8', parc, director('20:40')).event, 'e8', parc).warnings, []);
});

test('event state setup → running → provisional → final; unlock logged', () => {
  let ev = E.create({ ...F.event('now'), state: 'setup', slot: 0 });
  const go = E.start(ev, director('19:00'));
  assert.deepEqual([go.event.state, go.event.slot], ['running', 1]);
  assert.match(E.start(go.event, director('19:01')).error, /already running/);
  assert.equal(E.settle(go.event, F.results('now'), F.at('20:43')).state, 'running');
  assert.equal(E.openRuns(go.event, F.results('now')).length, 110 - 74);
  assert.match(E.publish(go.event, [], director('21:41')).error, /not finished/);
  ev = E.settle(go.event, F.results('final'), F.at('21:25'));
  assert.deepEqual([ev.state, ev.provisionalAt], ['provisional', F.at('21:25')]);
  // a voided run opens it again
  assert.equal(E.settle(ev, F.results('final').slice(1), F.at('21:26')).state, 'running');
  const items = [{ id: 'window', level: 'block', text: 'The protest window is open until 21:35.', count: 1, runIds: [] }];
  assert.match(E.publish(ev, items, director('21:30')).error, /protest window/);
  const done = E.publish(ev, [{ ...items[0], level: 'ok' }], director('21:41'));
  assert.equal(done.event.state, 'final');
  // locked
  for (const x of [
    E.withdraw(done.event, 'e9', director('21:50')),
    E.addEntry(done.event, { ...JULIA, entryId: 'e30', no: 30 }, F.cfg(), director('21:50')),
    E.letStart(done.event, 'e9', director('21:50'), 'x'),
    E.mayCall(done.event, 'e9', F.cfg()),
    E.nextSlot(done.event, director('21:50')),
    E.start(done.event, director('21:50'))
  ])
    assert.match(x.error, /final/);
  assert.match(E.unlock(done.event, director('21:50'), '').error, /reason/);
  const open = E.unlock(done.event, director('21:50'), 'wrong car on stage 2');
  assert.equal(open.event.state, 'provisional');
  assert.deepEqual([open.audit.action, open.audit.reason, open.audit.wall], ['unlock', 'wrong car on stage 2', F.at('21:50')]);
});

test('next slot, and a stage has the settings of the event with its own on top', () => {
  const ev = F.event('now');
  assert.equal(E.nextSlot(ev, director('20:58')).event.slot, 5);
  assert.match(E.nextSlot(F.event('final'), director('21:30')).error, /last slot/);
  assert.equal(E.stageCfg(ev, F.cfg(), 4).run.startType, 'flying');
  assert.equal(E.stageCfg(ev, F.cfg(), 1).run.startType, 'standing');
  assert.equal(E.stageCfg(ev, F.cfg(), 4).control.scrutineering, true);
});
export type {};
