'use strict';
import type { WorkingStore } from './sqlite-working.ts';
// What a car drove in the lap races of an older version: a sum per car and race, and the total of each car. The laps themselves stay in the file and never
// change any more, so a sum is worked out once and then kept: also when the stage it was driven on is deleted or gets another length. Only a service of the
// car changes what counts since that service. Reads never look at the laps.
const C = require('./sqlite-catalogue'),
  S = require('./car-statistics');
// what the length of a lap is worked out from (lapfacts.ts lapLength)
const TRACK = ['length', 'lanes', 'laneModifier', 'outsideLane', 'laneSpacing', 'netTurns', 'laneLengths', 'trackShape'];
const LAP_SQL =
  "SELECT f.json FROM car_stat_laps h JOIN fields f ON f.entity='laps' AND f.id=h.id AND f.path='[]' WHERE h.carId=? AND h.sessionId=? ORDER BY h.ordinal";
function source(s: WorkingStore, entity: string, id: string) {
  if (!s.statement('SELECT 1 FROM records WHERE entity=? AND id=?').get(entity, id)) return null;
  const keys = entity === 'tracks' ? TRACK : entity === 'slotcars' ? ['serviceDate'] : ['date'];
  return Object.fromEntries(keys.map(k => [k, C.read(s, entity, id, [k])]).filter(([, v]) => v !== undefined));
}
function part(s: WorkingStore, carId: string, sessionId: string) {
  const old = s.statement('SELECT summary FROM car_stat_parts WHERE carId=? AND sessionId=?').get(carId, sessionId);
  const seen = new Map<string, any>(); // any: a stored field of any kind, as selected
  function get(entity: string, id?: unknown) {
    if (typeof id !== 'string' || !id) return null;
    const key = JSON.stringify([entity, id]);
    if (!seen.has(key)) seen.set(key, source(s, entity, id));
    return seen.get(key);
  }
  const car = { ...get('slotcars', carId), id: carId };
  function* laps() {
    for (const row of s.statement(LAP_SQL).iterate(carId, sessionId)) yield JSON.parse(row.json);
  }
  const value = S.contribution(
    car,
    laps(),
    (id?: string) => get('tracks', id),
    (id: string) => get('sessions', id)?.date
  );
  if (old) Object.assign(value, { mileage: JSON.parse(old.summary).mileage });
  s.statement('INSERT INTO car_stat_parts VALUES(?,?,?) ON CONFLICT(carId,sessionId) DO UPDATE SET summary=excluded.summary').run(
    carId,
    sessionId,
    JSON.stringify(value)
  );
  s.statement(
    'INSERT INTO car_stat_refs VALUES(?,?,?,?,?) ON CONFLICT(carId,sessionId,entity,recordId) DO UPDATE SET inputs=excluded.inputs'
  ).run(carId, sessionId, 'slotcars', carId, JSON.stringify(get('slotcars', carId)));
}
function total(s: WorkingStore, id: string) {
  const parts = s.statement('SELECT summary FROM car_stat_parts WHERE carId=? ORDER BY sessionId').all(id);
  if (!parts.length) return;
  s.statement('INSERT INTO car_stat_totals VALUES(?,?) ON CONFLICT(carId) DO UPDATE SET summary=excluded.summary').run(
    id,
    JSON.stringify(S.merge(parts.map((r: { summary: string }) => JSON.parse(r.summary))))
  );
}
function stamp(s: WorkingStore) {
  s.statement("INSERT INTO info VALUES('carStatisticsSequence',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(
    String(s.statement('SELECT coalesce(max(sequence),0) n FROM changes').get().n)
  );
}
// 1: the sums also had the wins, deslots and laps per track of the lap races. They are taken over as they are. An earlier build that opens the file later sees
// a version it does not know, and makes its own sums from the laps again.
const VERSION = '2';
function version(s: WorkingStore) {
  if (s.statement("SELECT value FROM info WHERE key='carStatisticsVersion'").get()?.value === VERSION) return;
  s.statement("INSERT INTO info VALUES('carStatisticsVersion',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(VERSION);
}
function upgrade(s: WorkingStore) {
  s.transaction(() => {
    const sequence = String(s.statement('SELECT coalesce(max(sequence),0) n FROM changes').get().n);
    if (
      ['1', VERSION].includes(s.statement("SELECT value FROM info WHERE key='carStatisticsVersion'").get()?.value) &&
      s.statement("SELECT value FROM info WHERE key='carStatisticsSequence'").get()?.value === sequence &&
      require('./sqlite-derived').tables(s, ['car_stat_laps', 'car_stat_parts', 'car_stat_refs'])
    ) {
      if (!require('./sqlite-derived').tables(s, ['car_stat_totals'])) {
        s.db!.exec('CREATE TABLE car_stat_totals(carId TEXT PRIMARY KEY,summary TEXT NOT NULL)');
        for (const { carId } of s.statement('SELECT DISTINCT carId FROM car_stat_parts').all()) total(s, carId);
        s.checkpoint('car-totals-repaired');
      }
      s.db!.exec(
        'CREATE INDEX IF NOT EXISTS car_stat_lap_order ON car_stat_laps(carId,sessionId,ordinal); CREATE INDEX IF NOT EXISTS car_stat_dependency ON car_stat_refs(entity,recordId,carId,sessionId);'
      );
      version(s);
      return;
    }
    s.db!
      .exec(`DROP TABLE IF EXISTS car_stat_laps; DROP TABLE IF EXISTS car_stat_parts; DROP TABLE IF EXISTS car_stat_refs; DROP TABLE IF EXISTS car_stat_totals;
 CREATE TABLE car_stat_laps(id TEXT PRIMARY KEY,carId TEXT NOT NULL,sessionId TEXT NOT NULL,ordinal INTEGER NOT NULL);
 CREATE INDEX car_stat_lap_order ON car_stat_laps(carId,sessionId,ordinal);
 CREATE TABLE car_stat_parts(carId TEXT NOT NULL,sessionId TEXT NOT NULL,summary TEXT NOT NULL,PRIMARY KEY(carId,sessionId));
 CREATE TABLE car_stat_refs(carId TEXT NOT NULL,sessionId TEXT NOT NULL,entity TEXT NOT NULL,recordId TEXT NOT NULL,inputs TEXT NOT NULL,PRIMARY KEY(carId,sessionId,entity,recordId));
 CREATE INDEX car_stat_dependency ON car_stat_refs(entity,recordId,carId,sessionId);
 CREATE TABLE car_stat_totals(carId TEXT PRIMARY KEY,summary TEXT NOT NULL);
 INSERT INTO car_stat_laps SELECT l.id,l.carId,coalesce(l.sessionId,''),r.ordinal FROM lap_index l JOIN records r ON r.entity='laps' AND r.id=l.id WHERE l.carId IS NOT NULL;`);
    for (const row of s.statement('SELECT DISTINCT carId,sessionId FROM car_stat_laps').all()) part(s, row.carId, row.sessionId);
    for (const { carId } of s.statement('SELECT DISTINCT carId FROM car_stat_parts').all()) total(s, carId);
    version(s);
    stamp(s);
  });
}
function sync(s: WorkingStore) {
  for (const { entity, id } of s.changed.values()) {
    if (entity !== 'slotcars') continue;
    const now = source(s, entity, id),
      prior = s.statement("SELECT inputs FROM car_stat_refs WHERE entity='slotcars' AND recordId=? LIMIT 1").get(id);
    if (!now || !prior || prior.inputs === JSON.stringify(now)) continue;
    for (const { sessionId } of s.statement('SELECT sessionId FROM car_stat_parts WHERE carId=?').all(id)) part(s, id, sessionId);
    total(s, id);
  }
}
function read(s: WorkingStore, id: unknown) {
  return s.transaction(() => {
    if (typeof id !== 'string') return null;
    if (!s.statement("SELECT 1 FROM records WHERE entity='slotcars' AND id=?").get(id)) return null;
    const row = s.statement('SELECT summary FROM car_stat_totals WHERE carId=?').get(id);
    const at = Date.parse(s.field('slotcars', id, ['serviceDate']).value),
      rally = require('./sqlite-rally').carDriven(s, id, Number.isFinite(at) ? at : null);
    return S.details(S.withRally(row ? JSON.parse(row.summary) : S.empty(), rally));
  });
}
module.exports = { upgrade, sync, stamp, read };
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
