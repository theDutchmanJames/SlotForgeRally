'use strict';
// Deleting a race class takes it out of the cars, drivers and teams that have it, and leaves everything else as it is: other classes, and the results of the
// lap races of an older version, which keep the class they were driven in.
const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path'),
  DB = require('../main/db');
fs.mkdirSync(path.resolve(__dirname, '../.tmp-test'), { recursive: true });
const dir = fs.mkdtempSync(path.resolve(__dirname, '../.tmp-test/class-delete-')),
  file = path.join(dir, 'db.json'),
  db = new DB(file);
const a = db.add('raceclasses', { name: 'GT3' }),
  b = db.add('raceclasses', { name: 'Prototype' }),
  car = db.add('slotcars', { brand: 'NSR', model: 'GT', raceClass: a.id }),
  driver = db.add('drivers', { name: 'James', raceClass: a.id }),
  team = db.add('teams', { name: 'Team', raceClass: a.id }),
  other = db.add('slotcars', { brand: 'Other', raceClass: b.id });
db.data.sessions = [{ id: 'old', date: '2026-10-28', standings: [{ driverId: driver.id, raceClass: a.id, className: 'GT3', laps: 10 }] }];
db.saveNow();
const before = JSON.stringify(db.data.sessions);
db.remove('raceclasses', a.id);
function check(d: typeof db) {
  assert.equal(d.list('raceclasses').length, 1);
  for (const [table, row] of [['slotcars', car], ['drivers', driver], ['teams', team]]) assert.equal(d.list(table).find((x: SF.RecordBase) => x.id === row.id).raceClass, ''); // prettier-ignore
  assert.equal(d.list('slotcars').find((x: SF.RecordBase) => x.id === other.id).raceClass, b.id);
  assert.equal(JSON.stringify(d.data.sessions), before);
}
check(db);
check(new DB(file));
db.remove('raceclasses', 'missing');
assert.equal(db.list('raceclasses').length, 1);
db.remove('raceclasses', b.id);
assert.equal(db.list('raceclasses').length, 0);
assert.equal(JSON.stringify(db.data.sessions), before);
fs.rmSync(dir, { recursive: true, force: true });
console.log('Race Class deletion: the cars, drivers and teams, other classes, old results and reopening pass.');
