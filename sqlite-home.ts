'use strict';
import type { WorkingStore } from './sqlite-working.ts';
// Disposable Home projections. Original lap records remain the authority.
// Kept in the same transaction as domain writes; older writers are detected on reopen.
const C = require('./sqlite-catalogue');
const text = (v?: unknown) => (typeof v === 'string' ? v : '');
const date = (v: any) =>
  // any: a stored date (or none), parsed as it is
  Number.isFinite(Date.parse(v)) ? Date.parse(v) : null;
function lap(s: WorkingStore, id: string, row: { ordinal: number; json: string } | undefined) {
  if (!row) return;
  const l = JSON.parse(row.json),
    time = Number(l.time);
  if (l.invalid || l.tooSlow || l.late || !Number.isFinite(time) || time <= 0) return;
  const n = Math.round(Number(l.lane)),
    lane = n >= 1 ? Math.min(n, Number.MAX_SAFE_INTEGER) : 0;
  s.statement('INSERT INTO home_laps VALUES(?,?,?,?,?,?,?,?,?,?)').run(
    id,
    row.ordinal,
    text(l.trackId),
    text(l.driverId),
    text(l.carId),
    text(l.sessionId),
    time,
    lane,
    date(l.date),
    l.date ? 0 : 1
  );
}
function adjust(s: WorkingStore, row: { trackId: string; carId: string; lane: number; ordinal: number }, delta: number) {
  const key = [row.trackId, row.carId, row.lane];
  if (delta > 0)
    s.statement(
      'INSERT INTO home_totals VALUES(?,?,?,?,?) ON CONFLICT(trackId,carId,lane) DO UPDATE SET n=n+1,first=min(first,excluded.first)'
    ).run(...key, 1, row.ordinal);
  else {
    const old = s.statement('SELECT n,first FROM home_totals WHERE trackId=? AND carId=? AND lane=?').get(...key);
    if (!old) throw Error('Home totals are inconsistent.');
    if (old.n === 1) s.statement('DELETE FROM home_totals WHERE trackId=? AND carId=? AND lane=?').run(...key);
    else {
      const first =
        old.first === row.ordinal
          ? s.statement('SELECT min(ordinal) n FROM home_laps WHERE trackId=? AND carId=? AND lane=?').get(...key).n
          : old.first;
      s.statement('UPDATE home_totals SET n=n-1,first=? WHERE trackId=? AND carId=? AND lane=?').run(first, ...key);
    }
  }
}
function index(s: WorkingStore, entity: string, id: string) {
  if (entity === 'sessions') {
    s.statement('DELETE FROM home_dates WHERE id=?').run(id);
    if (s.statement("SELECT 1 FROM records WHERE entity='sessions' AND id=?").get(id))
      s.statement('INSERT INTO home_dates VALUES(?,?)').run(id, date(C.read(s, entity, id, ['date'])));
  } else if (entity === 'laps') {
    const old = s.statement('SELECT trackId,carId,lane,ordinal FROM home_laps WHERE id=?').get(id);
    s.statement('DELETE FROM home_laps WHERE id=?').run(id);
    if (old) adjust(s, old, -1);
    const row = s
      .statement(
        "SELECT r.ordinal,f.json FROM records r JOIN fields f ON f.entity=r.entity AND f.id=r.id AND f.path='[]' WHERE r.entity='laps' AND r.id=?"
      )
      .get(id);
    lap(s, id, row);
    const added = s.statement('SELECT trackId,carId,lane,ordinal FROM home_laps WHERE id=?').get(id);
    if (added) adjust(s, added, 1);
  }
}
function stamp(s: WorkingStore) {
  s.statement("INSERT INTO info VALUES('homeIndexSequence',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(
    String(s.statement('SELECT coalesce(max(sequence),0) n FROM changes').get().n)
  );
}
function upgrade(s: WorkingStore) {
  s.transaction(() => {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const revision = String(s.statement('SELECT coalesce(max(sequence),0) n FROM changes').get().n);
    const current =
      s.statement("SELECT value FROM info WHERE key='homeIndexVersion'").get()?.value === '3' &&
      s.statement("SELECT value FROM info WHERE key='homeIndexZone'").get()?.value === zone &&
      s.statement("SELECT value FROM info WHERE key='homeIndexSequence'").get()?.value === revision;
    if (current && require('./sqlite-derived').tables(s, ['home_laps', 'home_dates'])) {
      if (!require('./sqlite-derived').tables(s, ['home_totals'])) {
        s.db!.exec(
          'CREATE TABLE home_totals(trackId TEXT NOT NULL,carId TEXT NOT NULL,lane REAL NOT NULL,n INTEGER NOT NULL,first INTEGER NOT NULL,PRIMARY KEY(trackId,carId,lane)); INSERT INTO home_totals SELECT trackId,carId,lane,COUNT(*),MIN(ordinal) FROM home_laps GROUP BY trackId,carId,lane;'
        );
        s.checkpoint('home-totals-repaired');
      }
      s.db!.exec(
        'CREATE INDEX IF NOT EXISTS home_last ON home_laps(sessionId,time,ordinal); CREATE INDEX IF NOT EXISTS home_group ON home_laps(trackId,carId,lane,ordinal); CREATE INDEX IF NOT EXISTS home_week ON home_laps(trackId,driverId,time,ordinal); CREATE INDEX IF NOT EXISTS home_date ON home_laps(ownDate);'
      );
      return;
    }
    s.db!.exec(`DROP TABLE IF EXISTS home_totals; DROP TABLE IF EXISTS home_laps; DROP TABLE IF EXISTS home_dates;
 CREATE TABLE home_dates(id TEXT PRIMARY KEY,ms REAL);
 CREATE TABLE home_laps(id TEXT PRIMARY KEY,ordinal INTEGER NOT NULL,trackId TEXT NOT NULL,driverId TEXT NOT NULL,carId TEXT NOT NULL,sessionId TEXT NOT NULL,time REAL NOT NULL,lane REAL NOT NULL,ownDate REAL,fallback INTEGER NOT NULL);`);
    for (const { id } of s.statement("SELECT id FROM records WHERE entity='sessions'").iterate()) index(s, 'sessions', id);
    for (const row of s
      .statement(
        "SELECT r.id,r.ordinal,f.json FROM records r JOIN fields f ON f.entity=r.entity AND f.id=r.id AND f.path='[]' WHERE r.entity='laps' ORDER BY r.ordinal"
      )
      .iterate())
      lap(s, row.id, row);
    s.db!.exec(`
 CREATE INDEX home_last ON home_laps(sessionId,time,ordinal);
 CREATE INDEX home_group ON home_laps(trackId,carId,lane,ordinal);
 CREATE TABLE home_totals(trackId TEXT NOT NULL,carId TEXT NOT NULL,lane REAL NOT NULL,n INTEGER NOT NULL,first INTEGER NOT NULL,PRIMARY KEY(trackId,carId,lane));
 INSERT INTO home_totals SELECT trackId,carId,lane,COUNT(*),MIN(ordinal) FROM home_laps GROUP BY trackId,carId,lane;
 CREATE INDEX home_week ON home_laps(trackId,driverId,time,ordinal);
 CREATE INDEX IF NOT EXISTS home_date ON home_laps(ownDate);`);
    s.statement("INSERT INTO info VALUES('homeIndexZone',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(zone);
    s.statement("INSERT INTO info VALUES('homeIndexVersion','3') ON CONFLICT(key) DO UPDATE SET value=excluded.value").run();
    stamp(s);
  });
}
function sync(s: WorkingStore) {
  for (const { entity, id } of s.changed.values())
    if (entity === 'sessions' || (entity === 'laps' && require('./sqlite-lap-effects').changed(s, id, 'home'))) index(s, entity, id);
}
module.exports = { upgrade, sync, stamp };
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
