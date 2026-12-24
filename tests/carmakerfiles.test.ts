'use strict';
// The logos of the car makes in an export file (transfer.ts, sqlite-bulk.ts): a car takes the logo of its make along, a make that is here keeps one logo,
// and an older file without them still imports.
const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  path = require('node:path');
const O = require('./fixtures/olddb/olddb.ts'),
  Database = require('../main/db'),
  T = require('../main/transfer');
type Any = any; // stored rows and an export file
type Ctx = import('node:test').TestContext;
const RED = 'data:image/png;base64,cmVk',
  BLUE = 'data:image/png;base64,Ymx1ZQ==',
  database = (t: Ctx) => new Database(path.join(O.folder(t), 'db.json')),
  logos = (list: Any[]) => list.map(m => [m.name, m.logo]);

/** a car of the make (written a little differently), another car without a logo, and a logo that no car uses */
function fill(add: (entity: string, row: Any) => Any) {
  const car = add('slotcars', { brand: 'Slot brand', manufacturer: ' club  Motors', model: 'Coupe' });
  add('slotcars', { brand: 'Slot brand', manufacturer: 'Other', model: 'Van' });
  add('carmakers', { name: 'Club Motors', logo: RED });
  add('carmakers', { name: 'Unused', logo: BLUE });
  return car;
}

test('a car takes the logo of its make along, and only that one', (t: Ctx) => {
  const a = database(t),
    b = database(t),
    car = fill((e, r) => a.add(e, r)),
    file = O.plain(T.collect(a.data, { slotcars: [car.id] }, true));
  assert.deepEqual(logos(file.items.carmakers), [['Club Motors', RED]]);
  assert.equal(T.collect(a.data, { slotcars: [car.id] }, false).items.carmakers, undefined, 'only the car when what it uses is unticked');
  assert.deepEqual(Object.keys(T.dependencies(a.data, { slotcars: [car.id] })), ['carmakers']);
  assert.equal(T.check(file).summary.carmakers.count, 1);
  assert.equal(T.apply(b, file).carmakers, 1);
  assert.deepEqual(logos(b.data.carmakers), [['Club Motors', RED]]);
  // a second time, and with another logo here: one logo for a make, and mine stays unless it is replaced
  b.update('carmakers', b.data.carmakers[0].id, { name: 'CLUB MOTORS', logo: BLUE });
  assert.equal(T.apply(b, file).carmakers, undefined);
  assert.deepEqual(logos(b.data.carmakers), [['CLUB MOTORS', BLUE]]);
});

test('a make that is here is found by its name: mine is kept or replaced, never doubled', (t: Ctx) => {
  const a = database(t),
    car = fill((e, r) => a.add(e, r)),
    file = O.plain(T.collect(a.data, { slotcars: [car.id] }, true)),
    list = T.matches(file, { carmakers: [{ id: 'mine', name: 'club motors' }] }),
    make = list.find((m: Any) => m.e === 'carmakers');
  assert.deepEqual([make.match.id, make.how], ['mine', 'name']);
  const copy = T.plan(file, list, {});
  assert.deepEqual([copy.bundle.items.carmakers, copy.replace, copy.skipped], [[], [], 1]);
  const over = T.plan(file, list, { ['carmakers:' + make.id]: 'replace' });
  assert.deepEqual(over.replace.map((r: Any) => [r.e, r.id, r.row.logo]), [['carmakers', 'mine', RED]]); // prettier-ignore
});

test('in SQLite: the logo goes out with the car and comes in again; an older file without logos comes in too', async (t: Ctx) => {
  const from = O.folder(t),
    to = O.folder(t);
  const file = await O.use(from, async (app: Any) => {
    const rows: [string, Any][] = [];
    fill((e, r) => (rows.push([e, r]), r));
    for (const [e, r] of rows) await app.records.add(e, r);
    const car = (await app.records.list('slotcars')).find((c: Any) => c.model === 'Coupe');
    return O.plain(await app.bulk.collect({ slotcars: [car.id] }, true, {}));
  });
  assert.deepEqual(logos(file.items.carmakers), [['Club Motors', RED]]);
  const old = O.plain(file);
  delete old.items.carmakers;
  await O.use(to, async (app: Any) => {
    assert.equal(T.check(old).ok, true);
    assert.deepEqual(await app.bulk.importItems(old), { slotcars: 1 });
    assert.deepEqual(await app.bulk.importItems(file), { carmakers: 1, slotcars: 1 });
    assert.deepEqual(await app.bulk.importItems(file), { slotcars: 1 });
  });
  assert.deepEqual(logos(O.records(O.fileOf(to)).carmakers), [['Club Motors', RED]]);
});
