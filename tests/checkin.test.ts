// The event pages of Rally Setup: what blocks the start, the check-in and scrutineering in words, the entries from a file, the groups and the plan (eventcheck).
process.env.TZ = 'UTC';
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const C = require('../renderer/setup/eventcheck.js'),
  Forms = require('../renderer/setup/eventforms.js'),
  Rules = require('../renderer/rally/rulebook.js'),
  Ev = require('../renderer/rally/event.js'),
  Rec = require('../renderer/rallyrecords.js');
const { fixture } = require('../tools/qa/fixtures/load-rally.cts');
type Any = any; // the engine's records
const f = fixture('final'),
  night = f.rally.events.find((x: Any) => x.event.id === f.eventId),
  cfgOf = (over: Any = {}) => Rules.resolve(night.rulebook, { ...night.event.overrides, ...over }).cfg;
/** the night before its start */
const event = (more: Any = {}): Any => ({ ...structuredClone(night.event), state: 'ready', ...more });
const ids = (l: Any[], level?: string) => l.filter(x => !level || x.level === level).map(x => x.id);

test('the sample night can start: nothing blocks', () => {
  assert.deepEqual(ids(C.blocked(C.lines(event(), cfgOf()))), []);
});
test('what is missing blocks: stages, entries, check-in, class, groups, rotation, another rally', () => {
  const at = (e: Any, facts?: Any) => ids(C.blocked(C.lines(e, cfgOf(), facts)));
  assert.deepEqual(at(event({ stages: [], entries: [], groups: [], rotation: null })), ['stages', 'entries']);
  const e = event();
  e.entries.forEach((x: Any) => (x.checkIn = 'notYet'));
  assert.deepEqual(at(e), ['checkin']);
  const c = event();
  c.entries[0].classId = 'gone';
  assert.deepEqual(at(c), ['class']);
  assert.deepEqual(at(event({ groups: [], rotation: null })), ['groups']);
  assert.deepEqual(at(event({ rotation: null })), ['rotation']);
  const g = event();
  g.groups[0].driverIds.shift();
  assert.deepEqual(at(g), ['homeless']);
  assert.deepEqual(at(event(), { other: 'Spring Stages' }), ['other']);
  assert.deepEqual(at(event(), { resume: true }), ['resume']);
});
test('a failed car blocks until it passes or is let go; when the rulebook only flags it, it does not', () => {
  const cfg = cfgOf({ 'control.scrutineering': true, 'control.failedCar': 'blocked' }),
    e = event(),
    x = e.entries.find((y: Any) => y.carName === 'Lancia Stratos'),
    items = cfg.control.checklist.filter((i: Any) => i.on).map((i: Any) => ({ id: i.id, pass: i.field !== 'rearAxleMm', ...(i.field === 'rearAxleMm' ? { value: 58.4 } : {}) })); // prettier-ignore
  e.entries.forEach((y: Any) => (y.scrut = []));
  x.scrut = [{ wall: 1, result: 'failed', items }];
  const line = C.lines(e, cfg).find((l: Any) => l.id === 'scrut-' + x.entryId);
  assert.equal(line.level, 'block');
  assert.equal(line.title, `Car ${x.no} failed scrutineering`);
  assert.match(line.text, /rear axle width 58\.4 \(Classic max 58 mm\)/);
  assert.deepEqual(line.fix, { act: 'car', id: x.entryId, label: line.fix.label });
  assert.deepEqual(ids(C.blocked(C.lines(e, cfgOf({ 'control.scrutineering': true, 'control.failedCar': 'flagged' })))), []);
  x.scrut.push({ wall: 2, result: 'passed', items: items.map((i: Any) => ({ ...i, pass: true })) });
  assert.deepEqual(ids(C.blocked(C.lines(e, cfg))), []);
});
test('entries suggested from the setup guide: only in the classes of tonight, only what is there and not entered yet', () => {
  const classes = Rec.defaultClasses().map(Rec.classOf),
    lists = { drivers: [{ id: 'd1', name: 'Anna' }, { id: 'd2', name: 'Bram' }], slotcars: [{ id: 'c1', model: 'Escort' }, { id: 'c2', model: 'Stratos' }] }, // prettier-ignore
    pairs = { d1: { modern: 'c2', classic: 'c1' }, d2: { classic: 'c1', gone: 'c2' }, dx: { classic: 'c1' }, d3: 5 },
    e = { ...event(), classes, entries: [{ entryId: 'e1', no: 1, driverId: 'd2', carId: 'c1', classId: 'classic' }] };
  const all = Forms.suggestions(e, pairs, lists).map((x: Any) => [x.driverId, x.carId, x.classId]);
  assert.deepEqual(all, [['d1', 'c1', 'classic'], ['d1', 'c2', 'modern']]); // prettier-ignore
  assert.deepEqual(Forms.suggestions(e, pairs, lists, 'd2'), []);
  assert.deepEqual([Forms.suggestions(e, undefined, lists), Forms.suggestions(e, 'x', lists)], [[], []]);
  assert.equal(e.entries.length, 1, 'nothing is entered by itself');
});
test('what is not filled in on a car is asked for in amber and stops nobody', () => {
  const classes = Rec.defaultClasses().map(Rec.classOf),
    e = { ...event(), classes, entries: [] },
    cfg = cfgOf({ 'control.scrutineering': true, 'entries.outsideClass': 'block' }),
    old = { id: 'c', model: 'Escort', firstRallied: 1975, rearAxleMm: 57 },
    pick = { driverId: 'd', carId: 'c', classId: 'classic', no: null };
  const c = Forms.entryCheck(e, cfg, pick, Rec.carOf(old));
  assert.deepEqual([c.level, c.ask], [null, 'Magnet and motor position not filled in']);
  const bad = Forms.entryCheck(e, cfg, pick, Rec.carOf({ ...old, motorInline: 'sidewinder', noMagnet: 'yes' }));
  assert.equal(bad.level, 'block');
  assert.match(bad.text, /motor not inline/);
  assert.doesNotMatch(bad.text, /false|true/);
  assert.equal(C.classFor(Rec.carOf(old), classes), 'classic');
  // a magnet that is there is a real reason, as strict as the rulebook says
  const magnet = Rec.carOf({ ...old, motorInline: 'yes', noMagnet: 'no' }),
    warn = cfgOf({ 'control.scrutineering': true, 'entries.outsideClass': 'warn' });
  assert.deepEqual(
    [cfg, warn].map(x => Forms.entryCheck(e, x, pick, magnet).level),
    ['block', 'warn']
  );
  assert.match(Forms.entryCheck(e, cfg, pick, magnet).text, /has a magnet/);
  assert.equal(Rec.suggestClass(magnet, classes), undefined);
  assert.deepEqual(C.tickText(classes[2], 'motor'), { field: 'motorInlineOrAngled', text: 'Modern: inline or angled motor' });
  assert.equal(C.tickText(classes[0], 'figures').text, '');
});
test('timing: no answer blocks, a key that stands in does not; the red lines come first', () => {
  const h = (n: number, more: Any) => ({ stage: { stage: n, name: 'S' + n }, source: { kind: 'laps' }, level: 'bad', issues: [{ level: 'bad', text: 'Gone.' }], key: 'F' + n, keyNow: false, ...more }); // prettier-ignore
  const l = C.lines(event(), cfgOf(), { hardware: [h(1, { keyNow: true }), h(2, {}), h(3, { source: null }), h(4, { level: 'warn', issues: [{ level: 'warn', text: 'Not tested' }] })] }); // prettier-ignore
  assert.deepEqual(ids(C.blocked(l)), ['timing2']);
  assert.ok(['keys', 'untimed', 'untested'].every(id => ids(l, 'look').includes(id)));
  const order = l.map((x: Any) => ['block', 'look', 'ok'].indexOf(x.level));
  assert.deepEqual(order, [...order].sort());
});
test('entries from a file: names are looked up, what is not found is said and left out', () => {
  const refs = { drivers: f.catalogue.drivers, slotcars: f.catalogue.slotcars, classes: night.event.classes },
    d = Rec.driverName(refs.drivers[0]),
    car = Rec.carName(refs.slotcars[0]);
  const r = C.readEntries(`\ufeffDriver;Car;Class;No\r\n${d.toUpperCase()};"${car}";;7\r\nNobody;${car};;\r\n${d};No car;;\r\n${d};${car};Fast;x`, refs); // prettier-ignore
  assert.equal(r.found.length, 2);
  assert.deepEqual([r.found[0].driver.id, r.found[0].car.id, r.found[0].no], [refs.drivers[0].id, refs.slotcars[0].id, 7]);
  assert.ok(
    refs.classes.some((c: Any) => c.id === r.found[0].classId),
    'the class comes from the car'
  );
  assert.equal('no' in r.found[1], false);
  assert.equal(r.problems.length, 3);
  assert.match(r.problems[0], /^Line 3: there is no driver "Nobody"/);
  assert.match(C.readEntries('a,b\n1,2', refs).problems[0], /name the columns/);
});
test('groups: all drivers once, drivers of one car together, and the same draw gives the same groups', () => {
  const cfg = cfgOf(),
    e = event({ groups: [] }),
    g = C.makeGroups(e, cfg);
  assert.equal(g.length, 4);
  const at = new Map(g.flatMap((x: Any) => x.driverIds.map((d: string) => [d, x.id])));
  assert.equal(at.size, new Set(e.entries.map((x: Any) => x.driverId)).size);
  for (const a of e.entries) for (const b of e.entries) if (a.carId === b.carId) assert.equal(at.get(a.driverId), at.get(b.driverId));
  assert.deepEqual(C.makeGroups(e, cfg), g);
  const pair = [e.entries[0].driverId, e.entries.find((x: Any) => at.get(x.driverId) !== at.get(e.entries[0].driverId)).driverId],
    kept = new Map(C.makeGroups({ ...e, keepTogether: [pair] }, cfg).flatMap((x: Any) => x.driverIds.map((d: string) => [d, x.id])));
  assert.equal(kept.get(pair[0]), kept.get(pair[1]), 'keep together');
});
test('other groups: every entry knows its group; the rotation is planned again only when it no longer fits', () => {
  const cfg = cfgOf(),
    e = event({ runOrders: { '1|1': ['x'] } }),
    [a, b] = e.groups;
  const moved = C.withGroups(e, e.groups.map((g: Any) => (g.id === a.id ? { ...g, driverIds: g.driverIds.slice(1) } : g.id === b.id ? { ...g, driverIds: [...g.driverIds, a.driverIds[0]] } : g)), cfg); // prettier-ignore
  assert.deepEqual(moved.rotation, e.rotation);
  assert.deepEqual(moved.runOrders, e.runOrders);
  assert.ok(moved.entries.filter((x: Any) => x.driverId === a.driverIds[0]).every((x: Any) => x.groupId === b.id));
  const fewer = C.withGroups(e, e.groups.slice(0, 3), cfg);
  assert.equal(fewer.rotation.groups.length, 3);
  assert.deepEqual(fewer.runOrders, {});
  assert.equal(C.withGroups(e, [], cfg).rotation, null);
});
test('the plan has the times and cars of the sample night', () => {
  const p = C.plan(event(), cfgOf());
  assert.equal(p.slots.length, 5);
  assert.deepEqual(
    p.groups.map((g: Any) => g.cars),
    [7, 7, 4, 4]
  );
  assert.equal(p.endWall, night.event.startWall + (5 * 25 + 4 * 5) * 60000);
  assert.equal(C.plan(event({ startWall: null }), cfgOf()).endWall, null);
});
test('the counts of the check-in follow the engine', () => {
  const e = event(),
    n = C.counts(e);
  assert.equal(n.all, e.entries.filter((x: Any) => x.checkIn !== 'wd').length);
  assert.equal(n.in, e.entries.filter((x: Any) => x.checkIn === 'in').length);
  assert.ok(e.entries.every((x: Any) => ['none', 'passed', 'failed'].includes(Ev.scrutState(x))));
});
export type {};

test('the drivers of an entry: not who retired, nor a virtual rival of before; a search finds them all', () => {
  const all = [
      { id: 'a', name: 'Anna' },
      { id: 'b', name: 'Bob', retired: 'retired' },
      { id: 'v', name: 'Robot', driverType: 'virtual' }
    ],
    ids = (find: string, now: string) => Forms.offered(all, find, now).map((r: { id: string }) => r.id);
  assert.deepEqual([ids('', ''), ids('', 'b'), ids('bo', '')], [['a'], ['a', 'b'], ['a', 'b', 'v']]);
});
