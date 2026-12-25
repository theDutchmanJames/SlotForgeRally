'use strict';
import type { WorkingStore } from './sqlite-working.ts';
import type { SqliteStore } from './sqlite-store.ts';
// The rally results in SQLite: events, runs with their attempts and every raw crossing, corrections, the audit trail, records, service stops and the state
// of a running hall (UI-SPEC WP2). They have tables of their own beside the records of the database (sqlite-store.ts).
//
// - The event itself is one record of the database (entity `events`, sqlite-store.ts): the form of a rally, the lists, backups and exports read and write
//   that one, and so does this file. rally_events only says what follows from it (state, summary) and is kept in step by follow(). A practice session is no
//   event of the club: its event is in rally_events itself.
// - Until it starts an event follows the records it uses (renderer/rallyrecords.ts eventOf); once it has started the form cannot change it any more.
// - What a run is, is the engine's business (renderer/rally/): its record is stored in parts and put together again exactly as it was. The official result,
//   the summary of an event and the records are worked out here with the engine, never taken from the page.
// - Every write is a storage command (sqlite-working.ts): one transaction, and a retry with the same save key gives the first answer again.
// - A run only grows: raw crossings, ended attempts and corrections that are stored stay as they are. A save that would take them away is refused as stale.
//   The database itself refuses to change a stored correction or audit line.
// - Records are derived from the accepted runs of events, per stage, variant (type, laps, start) and class, and overall; they are worked out again for a
//   stage whenever one of its results changes. What counts: the measured time as shown, without a jump start penalty; no max time, no simulated run, no
//   excluded car, no practice session. An equal time does not take a record.
// - The laps a car drives in a rally or at practice count on its lap counters, and their distance on its mileage (sqlite-car-statistics.ts).
// - A rally with imaginary cars (event.simulated, or one result with sim: RallyEvent.imaginary) is stored like any other, but none of its runs is in records,
//   personal bests, statistics or the run history. rally_events.simulated says so; it is worked out again with every run.
const crypto = require('node:crypto');
const Read = require('./rally-read');
const { fail } = Read;
const Records = (): any => require('../renderer/rallyrecords.js'); // any: a module of the page, without its types here
const parts = new Map<string, any>(); // any: the modules of the engine, without their types here (kept: they are asked for with every run)
const engine = (name: string) => {
  if (!parts.has(name)) parts.set(name, require('../renderer/rally/' + name + '.js'));
  return parts.get(name);
};
const FORMAT = 1;

// (the lookup indexes are in sqlite-lookup-indexes.ts, which makes a missing one again)
const SCHEMA = `
 CREATE TABLE rally_events(id TEXT PRIMARY KEY,context TEXT NOT NULL,name TEXT NOT NULL,date TEXT NOT NULL,state TEXT NOT NULL,
   simulated INTEGER NOT NULL,championshipId TEXT,round INTEGER,event TEXT,rulebook TEXT,lock TEXT,summary TEXT NOT NULL,createdAt REAL NOT NULL,updatedAt REAL NOT NULL);
 CREATE TABLE rally_runs(id TEXT PRIMARY KEY,eventId TEXT NOT NULL REFERENCES rally_events(id) ON DELETE CASCADE,context TEXT NOT NULL,runId TEXT NOT NULL,
   entryId TEXT NOT NULL,stage INTEGER NOT NULL,no REAL,stageId TEXT NOT NULL,stageName TEXT NOT NULL,variant TEXT NOT NULL,
   driverId TEXT NOT NULL,driverName TEXT NOT NULL,carId TEXT NOT NULL,carName TEXT NOT NULL,classId TEXT NOT NULL,className TEXT NOT NULL,
   status TEXT,accepted INTEGER NOT NULL,simulated INTEGER NOT NULL DEFAULT 0,measuredUs INTEGER,stageUs INTEGER,shownUs INTEGER,bestUs INTEGER,laps INTEGER NOT NULL DEFAULT 0,distanceM REAL NOT NULL DEFAULT 0,wall REAL,acceptedAt REAL,source TEXT,
   setupName TEXT NOT NULL,conditions TEXT NOT NULL,result TEXT,json TEXT NOT NULL,UNIQUE(eventId,runId));
 CREATE TABLE rally_attempts(run TEXT NOT NULL REFERENCES rally_runs(id) ON DELETE CASCADE,n INTEGER NOT NULL,kind TEXT NOT NULL,state TEXT NOT NULL,
   rerunOf INTEGER,wall REAL NOT NULL,endWall REAL,json TEXT NOT NULL,PRIMARY KEY(run,n));
 CREATE TABLE rally_crossings(run TEXT NOT NULL,attempt INTEGER NOT NULL,seq INTEGER NOT NULL,role TEXT NOT NULL,lane INTEGER,tUs REAL NOT NULL,
   source TEXT NOT NULL,line TEXT,json TEXT NOT NULL,PRIMARY KEY(run,attempt,seq),
   FOREIGN KEY(run,attempt) REFERENCES rally_attempts(run,n) ON DELETE CASCADE) WITHOUT ROWID;
 CREATE TABLE rally_corrections(run TEXT NOT NULL REFERENCES rally_runs(id) ON DELETE CASCADE,seq INTEGER NOT NULL,id TEXT NOT NULL,kind TEXT NOT NULL,
   by TEXT NOT NULL,wall REAL NOT NULL,reason TEXT NOT NULL,before TEXT,after TEXT,json TEXT NOT NULL,PRIMARY KEY(run,seq));
 CREATE TRIGGER rally_correction_kept BEFORE UPDATE ON rally_corrections BEGIN SELECT RAISE(ABORT,'A stored correction cannot be changed'); END;
 CREATE TABLE rally_audit(eventId TEXT NOT NULL REFERENCES rally_events(id) ON DELETE CASCADE,seq INTEGER NOT NULL,id TEXT NOT NULL,wall REAL NOT NULL,
   by TEXT NOT NULL,action TEXT NOT NULL,runId TEXT,undoneBy TEXT,json TEXT NOT NULL,PRIMARY KEY(eventId,seq),UNIQUE(eventId,id));
 CREATE TRIGGER rally_audit_kept BEFORE UPDATE OF eventId,seq,id,wall,by,action,runId,json ON rally_audit
   BEGIN SELECT RAISE(ABORT,'A stored audit line cannot be changed'); END;
 CREATE TABLE rally_records(stageId TEXT NOT NULL,variant TEXT NOT NULL,classId TEXT NOT NULL,seq INTEGER NOT NULL,us INTEGER NOT NULL,previousUs INTEGER,
   wall REAL NOT NULL,run TEXT NOT NULL REFERENCES rally_runs(id) ON DELETE CASCADE,PRIMARY KEY(stageId,variant,classId,seq));
 CREATE TABLE rally_service(eventId TEXT NOT NULL REFERENCES rally_events(id) ON DELETE CASCADE,entryId TEXT NOT NULL,loop INTEGER NOT NULL,
   tyres TEXT,fuelL REAL,repairs TEXT,minutes REAL,lateMin REAL,penaltySec REAL,json TEXT NOT NULL,PRIMARY KEY(eventId,entryId,loop));
 CREATE TABLE rally_checkpoints(eventId TEXT PRIMARY KEY,context TEXT NOT NULL,name TEXT NOT NULL,wall REAL NOT NULL,json TEXT NOT NULL);`;
// (what must be there when the database says it has rally results: sqlite-structure.ts checks it, and nothing is made anew over missing results)
const TABLES: Record<string, string[]> = {
  rally_events: ['id', 'context', 'state', 'event', 'rulebook', 'summary'],
  rally_runs: ['id', 'eventId', 'context', 'runId', 'stageId', 'variant', 'bestUs', 'result', 'json'],
  rally_attempts: ['run', 'n', 'kind', 'state', 'json'],
  rally_crossings: ['run', 'attempt', 'seq', 'role', 'lane', 'tUs', 'source', 'line', 'json'],
  rally_corrections: ['run', 'seq', 'id', 'before', 'after', 'json'],
  rally_audit: ['eventId', 'seq', 'id', 'undoneBy', 'json'],
  rally_records: ['stageId', 'variant', 'classId', 'seq', 'us', 'run'],
  rally_service: ['eventId', 'entryId', 'loop', 'json'],
  rally_checkpoints: ['eventId', 'wall', 'json']
};
type Store = SqliteStore | WorkingStore;
type Cell = string | number | null;
const infoFormat = (db: import('node:sqlite').DatabaseSync): unknown =>
  db.prepare("SELECT value FROM info WHERE key='rallyFormat'").get()?.value;
/** whether this database has rally tables (a working copy that was never opened by Rally has none yet) */
const has = (s: Store) => infoFormat(s.db!) !== undefined;
function check(
  db: import('node:sqlite').DatabaseSync,
  tables: (db: import('node:sqlite').DatabaseSync, definitions: Record<string, string[]>) => void
) {
  const format = infoFormat(db);
  if (format === undefined) return;
  if (format !== String(FORMAT)) throw require('./sqlite-structure').fault('rally results of a newer version of the app');
  tables(db, TABLES);
}
function upgrade(s: WorkingStore) {
  s.transaction(() => {
    if (!has(s)) {
      s.db!.exec(SCHEMA);
      s.statement("INSERT INTO info VALUES('rallyFormat',?)").run(String(FORMAT));
    }
    // (the built-in rulebook is in the list of every database: db.ts ensure)
    if (!s.statement("SELECT 1 FROM records WHERE entity='rulebooks' AND id='default'").get()) {
      s.root('rulebooks');
      s.putRecord('rulebooks', 'default', s.nextOrdinal('rulebooks'), Records().DEFAULT_RECORD());
    }
    // (records per length of the stage: worked out again once, from the runs, in a database that had them without)
    if (s.statement("SELECT value FROM info WHERE key='rallyRecordRule'").get()?.value !== '2') {
      for (const key of recordKeys(s, '1=1')) deriveRecords(s, key);
      s.statement("INSERT INTO info VALUES('rallyRecordRule','2') ON CONFLICT(key) DO UPDATE SET value=excluded.value").run();
    }
    for (const { id } of s.statement("SELECT id FROM records WHERE entity='events' AND id NOT IN (SELECT id FROM rally_events)").all()) adopt(s, id); // prettier-ignore
  });
}

const rowId = (eventId: string, runId: string) => eventId + '/' + runId;
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const same = (a: unknown, b: unknown) => sorted(a) === sorted(b);
// JSON with its keys in order: two records with the same content are the same text
function sorted(v: any): string {
  // any: JSON of any kind
  if (Array.isArray(v)) return '[' + v.map(x => sorted(x ?? null)).join(',') + ']';
  if (v && typeof v === 'object')
    return (
      '{' +
      Object.keys(v)
        .filter(k => v[k] !== undefined)
        .sort()
        .map(k => JSON.stringify(k) + ':' + sorted(v[k]))
        .join(',') +
      '}'
    );
  return JSON.stringify(v ?? null);
}

// ---- an event ----
interface StoredEvent {
  id: string;
  context: SF.RallyContext;
  event: SF.RallyEvent;
  rulebook: unknown;
}
// the records an event that has not started takes its stages, names, classes and rulebook from
function listsFor(s: Store, record: any): Record<string, unknown[]> {
  // any: an events record
  const some = (entity: string, ids: unknown[]) =>
    [...new Set(ids)].map(id => (typeof id === 'string' && id ? s.get(entity, id)?.value : null)).filter(Boolean);
  const entries = Array.isArray(record.entries) ? record.entries : [],
    all = s.statement("SELECT id FROM records WHERE entity='championships'").all().map(r => r.id); // prettier-ignore
  return {
    tracks: some('tracks', (record.stages || []).map((x: { id: string }) => x.id)), // prettier-ignore
    raceclasses: some('raceclasses', (record.classes || []).map((x: { id: string }) => x.id)), // prettier-ignore
    drivers: some('drivers', entries.map((x: { driverId: string }) => x.driverId)), // prettier-ignore
    slotcars: some('slotcars', entries.map((x: { carId: string }) => x.carId)), // prettier-ignore
    rulebooks: some('rulebooks', [record.rulebookId]),
    championships: some('championships', all)
  };
}
function eventOf(s: Store, id: string): StoredEvent | null {
  const r = s.statement('SELECT id,context,event,rulebook FROM rally_events WHERE id=?').get(id);
  if (!r) return null;
  if (r.context === 'practice') return { id: r.id, context: r.context, event: JSON.parse(r.event), rulebook: JSON.parse(r.rulebook) };
  const record = s.get('events', id)?.value;
  if (!record) throw Error('The record of a rally is missing: ' + id);
  return { id: r.id, context: r.context, ...Records().eventOf(record, Records().hasStarted(record) ? {} : listsFor(s, record)) };
}
function needEvent(s: Store, id: string): StoredEvent {
  const e = eventOf(s, id);
  if (!e) throw fail('RALLY_NO_EVENT', 'This event is not saved here. Save the event first.');
  return e;
}
const stageCfg = (e: StoredEvent, stage: number): SF.RallyStageCfg =>
  engine('stage').cfgFor(e.event.stages.find(x => x.stage === stage) || { stage }, e.rulebook, e.event.overrides);
const variantOf = (cfg: SF.RallyStageCfg): string => Records().variantOf(cfg);

// ---- a run: taken apart and put together again ----
type Redone = Record<string, SF.RallyCorrection['redone']>;
// What a correction says never changes. Which later one undid it, and what the last recalculation found, are kept apart.
function plainCorrection(c: SF.RallyCorrection) {
  const { undoneBy: _undoneBy, redone: _redone, ...rest } = c;
  return rest;
}
function correctionsOf(s: Store, id: string, redone: Redone): SF.RallyCorrection[] {
  const all: SF.RallyCorrection[] = s
    .statement('SELECT json FROM rally_corrections WHERE run=? ORDER BY seq')
    .all(id)
    .map((r: { json: string }) => JSON.parse(r.json));
  for (const c of all) {
    if (redone[c.id]) c.redone = redone[c.id];
    if (c.undoes) {
      const undone = all.find(x => x.id === c.undoes);
      if (undone) undone.undoneBy = c.id;
    }
  }
  return all;
}
function crossingsOf(s: Store, id: string, n: number): SF.RallyCrossing[] {
  return s
    .statement('SELECT role,lane,tUs,source,line,json FROM rally_crossings WHERE run=? AND attempt=? ORDER BY seq')
    .all(id, n)
    .map((c: { role: string; lane: number | null; tUs: number; source: string; line: string | null; json: string }) => ({
      ...JSON.parse(c.json),
      role: c.role,
      ...(c.lane === null ? {} : { lane: c.lane }),
      tUs: c.tUs,
      source: c.source,
      ...(c.line === null ? {} : { line: c.line })
    }));
}
/** raw 'needed': only the crossings of attempts whose timing was never worked out (the engine then does it again from them) */
function recordOf(s: Store, id: string, raw: boolean | 'needed'): SF.RallyRunRecord | null {
  const r = s.statement('SELECT json FROM rally_runs WHERE id=?').get(id);
  if (!r) return null;
  const { redone, ...rest } = JSON.parse(r.json);
  const attempts = s
    .statement('SELECT n,json FROM rally_attempts WHERE run=? ORDER BY n')
    .all(id)
    .map((a: { n: number; json: string }) => {
      const attempt = JSON.parse(a.json);
      return { ...attempt, raw: raw === true || (raw === 'needed' && !attempt.timing) ? crossingsOf(s, id, a.n) : [] };
    });
  return { ...rest, attempts, corrections: correctionsOf(s, id, redone || {}) };
}
const runsOf = (s: Store, eventId: string, raw: boolean | 'needed' = 'needed'): SF.RallyRunRecord[] =>
  s
    .statement('SELECT id FROM rally_runs WHERE eventId=? ORDER BY rowid')
    .all(eventId)
    .map((r: { id: string }) => recordOf(s, r.id, raw)!);

const stale = (why: string) =>
  fail('RALLY_STALE', `A newer version of this run is already saved: ${why}. Nothing was changed. Read the run again before you save it.`);
function mustGrow(old: SF.RallyRunRecord, next: SF.RallyRunRecord) {
  const why = Records().behind(old, next);
  if (why) throw stale(why);
}
// what kind of source the time of a run came from
function sourceOf(run: SF.RallyRunRecord): SF.RallySourceKind | null {
  const K = engine('corrections'),
    a: SF.RallyAttempt | null = K.countingOf(run),
    typed = K.active(run)
      .filter((c: SF.RallyCorrection) => c.kind === 'typeTime' && c.attempt === (a ? a.n : 0))
      .pop();
  if (typed) return typed.value?.from === 'timeCard' ? 'paper' : 'typed';
  if (!a) return null;
  const counted = a.raw.filter(c => c.role !== 'marshal'),
    last = counted[counted.length - 1];
  if (!last) return a.stopUs !== undefined ? 'keyboard' : null;
  if (last.source === 'keyboard' || last.source === 'sim' || last.source === 'typed') return last.source;
  return last.source.startsWith('board') ? 'board' : 'box';
}

// Stores a run (new, or further on than the stored one). The columns that come from the engine are filled in by derive().
function putRun(
  s: WorkingStore,
  e: StoredEvent,
  input: SF.RallyBundleRun,
  audit: readonly SF.RallyAuditEntry[] = [],
  own: Record<string, { before: unknown; after: unknown }> = input.changes || {}
): string {
  let run = Read.run(input.run, e.event) as SF.RallyRunRecord;
  const id = rowId(e.id, run.runId),
    cfg = stageCfg(e, run.stage);
  try {
    run = engine('corrections').refresh(run, cfg);
  } catch (error: unknown) {
    throw Read.invalid('the engine cannot read the run (' + (error as Error).message + ')');
  }
  const old = recordOf(s, id, true);
  if (old) mustGrow(old, run);
  const { attempts, corrections, ...rest } = run;
  const redone = Object.fromEntries(corrections.filter(c => c.redone).map(c => [c.id, c.redone]));
  const before = s.statement('SELECT acceptedAt,setupName,conditions FROM rally_runs WHERE id=?').get(id),
    accepting = corrections.filter(c => c.kind === 'accept' || c.accepts).pop(),
    acceptedAt = run.accepted ? (input.acceptedAt ?? accepting?.wall ?? before?.acceptedAt ?? s.clock()) : null;
  const text = (key: 'setupName' | 'conditions') => str(input[key] ?? before?.[key]);
  s.statement(
    `INSERT INTO rally_runs(id,eventId,context,runId,entryId,stage,stageId,stageName,variant,driverId,driverName,carId,carName,classId,className,accepted,
     acceptedAt,source,setupName,conditions,json) VALUES(?,?,?,?,?,?,'','','','','','','','','',?,?,?,?,?,?)
     ON CONFLICT(id) DO UPDATE SET accepted=excluded.accepted,acceptedAt=excluded.acceptedAt,source=excluded.source,setupName=excluded.setupName,
     conditions=excluded.conditions,json=excluded.json`
  ).run(
    id,
    e.id,
    e.context,
    run.runId,
    run.entryId,
    run.stage,
    run.accepted ? 1 : 0,
    acceptedAt,
    sourceOf(run),
    text('setupName'),
    text('conditions'),
    JSON.stringify({ ...rest, ...(Object.keys(redone).length ? { redone } : {}) })
  );
  s.checkpoint('rally-run-written');
  // attempts, and the crossings that are new
  for (const a of old?.attempts || [])
    if (!attempts.some(x => x.n === a.n)) s.statement('DELETE FROM rally_attempts WHERE run=? AND n=?').run(id, a.n);
  let voided: number | null = null;
  for (const { raw, ...a } of attempts) {
    s.statement(
      `INSERT INTO rally_attempts VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(run,n) DO UPDATE SET kind=excluded.kind,state=excluded.state,rerunOf=excluded.rerunOf,
       wall=excluded.wall,endWall=excluded.endWall,json=excluded.json`
    ).run(id, a.n, a.kind, a.end, a.kind === 'timed' ? voided : null, a.wall, a.endWall ?? null, JSON.stringify(a));
    if (a.kind === 'timed' && a.end === 'void') voided = a.n;
    const had = old?.attempts.find(x => x.n === a.n)?.raw || [];
    (raw as (SF.RallyCrossing & { line?: string })[]).forEach((c, i) => {
      const { role, lane, tUs, source, line, ...more } = c;
      if (i >= had.length)
        s.statement('INSERT INTO rally_crossings VALUES(?,?,?,?,?,?,?,?,?)').run(
          id,
          a.n,
          i + 1,
          role,
          lane ?? null,
          tUs,
          source,
          line ?? null,
          JSON.stringify(more)
        );
      else if (!same(had[i], c))
        s.statement('UPDATE rally_crossings SET line=coalesce(line,?),json=? WHERE run=? AND attempt=? AND seq=?').run(
          line ?? null,
          JSON.stringify(more),
          id,
          a.n,
          i + 1
        );
    });
  }
  s.checkpoint('rally-crossings-written');
  // the corrections that are new, with what they changed (from the file, or from the audit trail: sent along or stored before)
  const lines = corrections.length > (old?.corrections.length || 0) ? [...audit, ...auditOf(s, e.id, run.runId)] : [];
  corrections.slice(old?.corrections.length || 0).forEach((c, i) => {
    const change = own[c.id] || lines.find(x => x.correctionId === c.id && x.runId === run.runId);
    s.statement('INSERT INTO rally_corrections VALUES(?,?,?,?,?,?,?,?,?,?)').run(
      id,
      (old?.corrections.length || 0) + i + 1,
      c.id,
      c.kind,
      c.by,
      c.wall,
      c.reason,
      change ? JSON.stringify(change.before ?? null) : null,
      change ? JSON.stringify(change.after ?? null) : null,
      JSON.stringify(plainCorrection(c))
    );
  });
  s.checkpoint('rally-corrections-written');
  s.touch('rally_runs', id);
  return id;
}

// the setup that is marked as the one on the car ('' when there is none)
function currentSetup(s: Store, e: StoredEvent, entryId: string): string {
  const carId = e.event.entries.find(x => x.entryId === entryId)?.carId,
    list = carId ? s.field('slotcars', carId, ['setups'])?.value : null;
  return Array.isArray(list) ? str(list.find(x => x?.current === true)?.name).slice(0, 300) : '';
}

// ---- the audit trail ----
// (what a line says, without its number: two changes in the same millisecond are two lines)
const auditKey = ({ id: _id, undoneBy: _undoneBy, ...line }: SF.RallyAuditEntry) => sorted(line);
const auditOf = (s: Store, eventId: string, runId?: string): SF.RallyAuditEntry[] =>
  s
    .statement('SELECT id,runId,undoneBy,json FROM rally_audit WHERE eventId=? ORDER BY seq')
    .all(eventId)
    .filter((r: { runId: string | null }) => runId === undefined || r.runId === runId)
    .map((r: { id: string; undoneBy: string | null; json: string }) => ({
      ...JSON.parse(r.json),
      id: r.id,
      ...(r.undoneBy ? { undoneBy: r.undoneBy } : {})
    }));
const auditNumber = (id: string) => (/^a\d{1,12}$/.test(id) ? Number(id.slice(1)) : 0);
const auditSeq = (all: readonly SF.RallyAuditEntry[]) => all.reduce((n, a) => Math.max(n, auditNumber(a.id)), 0);
// Adds the lines that are not stored yet. A hall that was opened again from the stored event may count from a1 again: a line whose id is taken gets the next.
function addAudit(s: WorkingStore, eventId: string, lines: readonly SF.RallyAuditEntry[]) {
  if (!lines.length) return;
  const stored = auditOf(s, eventId),
    byKey = new Map<string, string[]>(), // the ids of the stored lines that say this
    ids = new Set(stored.map(a => a.id)),
    idOf = new Map<string, string>();
  let seq = stored.length,
    n = Math.max(auditSeq(stored), auditSeq(lines));
  for (const a of stored) byKey.set(auditKey(a), [...(byKey.get(auditKey(a)) || []), a.id]);
  for (const line of lines) {
    if (idOf.has(line.id)) continue; // (sent along twice)
    const same = byKey.get(auditKey(line)) || [],
      known = same.includes(line.id) ? line.id : same[0];
    if (known !== undefined) {
      idOf.set(line.id, known);
      byKey.set(
        auditKey(line),
        same.filter(x => x !== known)
      ); // prettier-ignore -- (the next line that says the same is another one)
      continue;
    }
    const id = ids.has(line.id) ? 'a' + ++n : line.id,
      { undoneBy: _undoneBy, ...rest } = line;
    ids.add(id);
    idOf.set(line.id, id);
    s.statement('INSERT INTO rally_audit VALUES(?,?,?,?,?,?,?,NULL,?)').run(
      eventId,
      ++seq,
      id,
      line.wall,
      line.by,
      line.action,
      line.runId ?? null,
      JSON.stringify({ ...rest, id })
    );
  }
  for (const line of lines)
    if (line.undoneBy && idOf.has(line.undoneBy))
      s.statement('UPDATE rally_audit SET undoneBy=? WHERE eventId=? AND id=? AND undoneBy IS NULL').run(
        idOf.get(line.undoneBy)!,
        eventId,
        idOf.get(line.id)!
      );
  s.checkpoint('rally-audit-written');
}

// ---- what follows from the runs ----
const jumped = (r: SF.RallyResult) => !!r.penalties?.some(p => p.source === 'jump' && !p.removed && p.counted !== false);
/** Works out the results of an event with the engine, fills in the columns of its runs and its summary, and the records of the stages that changed. */
function derive(s: WorkingStore, eventId: string, also: Iterable<string> = []): SF.RallyEventSummary {
  const e = needEvent(s, eventId),
    { event, rulebook } = e,
    cfg: SF.RallyCfg = engine('rulebook').resolve(rulebook, event.overrides).cfg,
    St = engine('standings'),
    q: (us: number, show: SF.RallyShow) => number = engine('units').q;
  let results: SF.RallyResult[], leader: SF.RallyStandingRow | undefined, firsts: SF.RallyStandingRow[];
  const runs = new Map(runsOf(s, eventId).map(r => [r.runId, r]));
  try {
    results = St.results(event, [...runs.values()], cfg);
    const rows: SF.RallyStandingRow[] = St.standings(event, results, cfg).rows;
    leader = rows.find(r => r.pos === 1);
    firsts = rows.filter(r => r.classPos === 1);
  } catch (error: unknown) {
    throw Read.invalid('the engine cannot work out the results (' + (error as Error).message + ')');
  }
  // (one imaginary car, and the whole rally counts for nothing; in practice each run stands alone)
  const virtual = e.context === 'event' ? engine('event').imaginary(event, results) : !!event.simulated;
  const byRun = new Map(results.map(r => [r.runId, r])),
    out = new Set(results.filter(r => r.status === 'EXC').map(r => r.entryId)),
    entries = new Map(event.entries.map(x => [x.entryId, x])),
    changed = new Set<string>(also),
    keys = 'stageId,variant,no,stageName,driverId,driverName,carId,carName,classId,className,status,simulated,measuredUs,stageUs,shownUs,bestUs,laps,distanceM,wall,result'.split(','); // prettier-ignore
  const stages = new Map(
    event.stages.map(x => {
      const c = stageCfg(e, x.stage);
      return [x.stage, { id: x.id, name: x.name, variant: variantOf(c), cfg: c }];
    })
  );
  const rows = s.statement(`SELECT id,runId,entryId,stage,accepted,${keys.join(',')} FROM rally_runs WHERE eventId=?`).all(eventId);
  for (const old of rows) {
    const r = byRun.get(old.runId),
      x = entries.get(old.entryId),
      stage = stages.get(old.stage);
    if (!x || !stage) throw Read.invalid(`run ${old.runId} is stored, but its car or its stage is no longer in the event`);
    const timed =
      !!r && r.status === 'ok' && !!old.accepted && r.measuredUs !== null && r.measuredUs > 0 && !jumped(r) && !r.sim && !virtual;
    const simulated = !!(virtual || r?.sim || runs.get(old.runId)?.sim),
      driven = simulated ? { laps: 0, distanceM: 0 } : drivenIn(s, old.id, runs.get(old.runId)!, stage.cfg);
    const next: Record<string, Cell> = {
      stageId: stage.id,
      variant: stage.variant,
      no: x.no,
      stageName: stage.name,
      driverId: x.driverId,
      driverName: str(x.driverName),
      carId: x.carId,
      carName: str(x.carName),
      classId: x.classId,
      className: str(event.classes.find(c => c.id === x.classId)?.name),
      status: r?.status ?? null,
      simulated: simulated ? 1 : 0,
      measuredUs: r?.measuredUs ?? null,
      stageUs: r?.stageUs ?? null,
      shownUs: r?.shownUs ?? null,
      bestUs: timed && !out.has(x.entryId) && engine('standings').canBest(r, cfg) ? q(r.measuredUs!, cfg.timing) : null,
      ...driven,
      wall: r?.wall ?? null,
      result: r ? JSON.stringify(r) : null
    };
    if (keys.every(k => old[k] === next[k])) continue;
    countLaps(s, old.carId, -old.laps, old.wall);
    countLaps(s, x.carId, driven.laps, r?.wall ?? null);
    s.statement(`UPDATE rally_runs SET ${keys.map(k => k + '=?').join(',')} WHERE id=?`).run(...keys.map(k => next[k]), old.id);
    if (e.context === 'event') for (const v of [old, next]) if (v.bestUs !== null) changed.add(JSON.stringify([v.stageId, v.variant]));
  }
  s.checkpoint('rally-results-written');
  for (const key of changed) deriveRecords(s, key);
  const first = leader && entries.get(leader.entryId),
    summary: SF.RallyEventSummary = {
      stages: event.stages.length,
      cars: event.entries.filter(x => x.checkIn === 'in').length,
      runsDone: results.filter(engine('rotation').isRun).length,
      leader:
        leader && first
          ? {
              entryId: first.entryId,
              no: first.no,
              driverId: first.driverId,
              driverName: str(first.driverName),
              carName: str(first.carName),
              classId: first.classId,
              totalUs: leader.totalUs
            }
          : null,
      classes: firsts.flatMap(r => {
        const x = entries.get(r.entryId);
        return x ? [{ classId: x.classId, driverId: x.driverId, driverName: str(x.driverName), carName: str(x.carName) }] : [];
      })
    };
  // (a saved or corrected run does not change the record of the event, so its revision stays: the pages that keep a worked-out rally look at this moment)
  s.statement('UPDATE rally_events SET summary=?,simulated=?,updatedAt=max(updatedAt+1,?) WHERE id=?').run(JSON.stringify(summary), virtual ? 1 : 0, s.clock(), eventId); // prettier-ignore
  s.checkpoint('rally-records-written');
  return summary;
}
// The laps a car has driven in a run, and how far: every attempt, also practice, a voided run and one that did not finish. A run from start to finish is
// one lap. (what the crossings of practice say is worked out once per attempt, when it is stored)
function drivenIn(s: Store, id: string, run: SF.RallyRunRecord, cfg: SF.RallyStageCfg): { laps: number; distanceM: number } {
  const R = engine('run'),
    st = cfg.stage,
    lapM = st.lengthM * (st.type === 'crossover' && st.crossoverMode === 'double' ? 2 : 1);
  let laps = 0;
  for (const a of run.attempts) {
    if (a.kind === 'practice') laps += R.practice({ ...a, raw: crossingsOf(s, id, a.n) }, cfg).laps.length;
    else {
      const timing: SF.RallyTiming = a.timing || R.derive({ ...a, raw: crossingsOf(s, id, a.n) }, cfg);
      laps += st.startFinish ? (timing.finishUs !== undefined ? 1 : 0) : timing.laps.length;
    }
  }
  return { laps, distanceM: Math.round(laps * lapM * 1000) / 1000 };
}
// Laps on the counters of a car: its laps driven, and the laps since its last service when they came after it. (a restore puts back the counters
// themselves, and a car that comes in with an import has its own: `counted` leaves those alone)
let counted: (carId: string) => boolean = () => true;
function countLaps(s: WorkingStore, carId: string, laps: number, wall: number | null) {
  if (!laps || !carId || !counted(carId) || !s.statement("SELECT 1 FROM records WHERE entity='slotcars' AND id=?").get(carId)) return;
  const CarStats = require('../renderer/carstats.js'),
    car = Object.fromEntries(['lapsDriven', 'lapsSinceService', 'serviceDate'].map(k => [k, s.field('slotcars', carId, [k]).value])),
    more = (v: unknown) => Math.max(0, (Number(v) || 0) + laps);
  if (CarStats.afterService(car, { carId, ...(wall ? { date: new Date(wall).toISOString() } : {}) }, undefined))
    s.scalar('slotcars', carId, ['lapsSinceService'], more(CarStats.sinceOf(car)));
  s.scalar('slotcars', carId, ['lapsDriven'], more(car.lapsDriven));
}
/** what a car drove in rallies and at practice, for its statistics; since: its last service (epoch ms) */
function carDriven(s: Store, carId: string, since: number | null) {
  if (!has(s)) return null;
  return s
    .statement(
      `SELECT count(*) runs,count(DISTINCT eventId) events,coalesce(sum(laps),0) laps,coalesce(sum(distanceM),0) distanceM,max(wall) last,
       coalesce(sum(CASE WHEN wall>=? THEN laps END),0) lapsSince,coalesce(sum(CASE WHEN wall>=? THEN distanceM END),0) distanceSince
       FROM rally_runs WHERE carId=? AND laps>0`
    )
    .get(since ?? -1, since ?? -1, carId);
}
// the records of one stage (key: [stage id, variant]) from the first run to the last
function deriveRecords(s: WorkingStore, key: string) {
  const [stageId, variant] = JSON.parse(key);
  s.statement('DELETE FROM rally_records WHERE stageId=? AND variant=?').run(stageId, variant);
  // (a stage that was made longer or shorter starts its records again. A run whose length nobody wrote down counts for the length of its time, and stands
  // until it is beaten on any length)
  const best = new Map<string, number>(),
    seqs = new Map<string, number>(),
    lap = lapLengths(s);
  let last: number | null = null; // the length before this run
  for (const r of s
    .statement(
      `SELECT id,classId,bestUs,coalesce(wall,acceptedAt,0) wall,eventId,stage,${LAP_M} lapM FROM rally_runs WHERE stageId=? AND variant=? AND context='event' AND bestUs IS NOT NULL ORDER BY 4,rowid`
    )
    .all(stageId, variant)) {
    const length = r.lapM || lap(r.eventId, r.stage) || null;
    if (length !== null) last = length;
    for (const classId of new Set(['', r.classId])) {
      const key = (l: number | null) => classId + '|' + (l ?? ''),
        had = [best.get(key(length ?? last)), best.get(key(null))].filter(us => us !== undefined).sort((a, b) => a! - b!)[0];
      if (had !== undefined && r.bestUs >= had) continue;
      const seq = (seqs.get(classId) || 0) + 1;
      seqs.set(classId, seq);
      best.set(key(length), r.bestUs);
      s.statement('INSERT INTO rally_records VALUES(?,?,?,?,?,?,?,?)').run(stageId, variant, classId, seq, r.bestUs, had ?? null, r.wall, r.id); // prettier-ignore
    }
  }
}
const recordKeys = (s: Store, where: string, ...args: Cell[]): string[] =>
  s
    .statement(`SELECT DISTINCT stageId,variant FROM rally_runs WHERE context='event' AND bestUs IS NOT NULL AND ${where}`)
    .all(...args)
    .map((r: { stageId: string; variant: string }) => JSON.stringify([r.stageId, r.variant]));

// ---- writes (sqlite-working.ts command) ----
function putCheckpoint(s: WorkingStore, snap: SF.RallyHallSnapshot, wall = s.clock()) {
  s.statement('INSERT OR REPLACE INTO rally_checkpoints VALUES(?,?,?,?,?)').run(snap.event.id, snap.context, snap.event.name, wall, JSON.stringify(snap)); // prettier-ignore
  return { eventId: snap.event.id, wall };
}
const lockOf = (event: SF.RallyEvent) => {
  const { name: _name, date: _date, ...rest } = event;
  return crypto.createHash('sha256').update(sorted(rest)).digest('hex');
};
// what follows from the event, beside its record (a practice session: with the event itself)
function noteEvent(s: WorkingStore, e: StoredEvent) {
  const now = s.clock(),
    { event } = e,
    own = e.context === 'practice';
  s.statement(
    `INSERT INTO rally_events VALUES(?,?,?,?,?,?,?,?,?,?,?,'null',?,?) ON CONFLICT(id) DO UPDATE SET context=excluded.context,simulated=excluded.simulated,name=excluded.name,date=excluded.date,
     state=excluded.state,championshipId=excluded.championshipId,round=excluded.round,event=excluded.event,rulebook=excluded.rulebook,lock=excluded.lock,updatedAt=excluded.updatedAt`
  ).run(
    e.id,
    e.context,
    event.name,
    event.date,
    event.state,
    event.simulated ? 1 : 0,
    event.championship?.id ?? null,
    event.championship?.round ?? null,
    own ? JSON.stringify(event) : null,
    own ? JSON.stringify(e.rulebook ?? null) : null,
    own ? null : lockOf(event),
    now,
    now
  );
}
const entityOf = (context: string) => (context === 'practice' ? 'rally_events' : 'events');
function putEvent(s: WorkingStore, e: StoredEvent) {
  if (e.context === 'practice') s.touch('rally_events', e.id);
  else {
    // (only the parts that changed are written: a picture is not read or copied)
    const old = s.get('events', e.id)?.value,
      next = Records().eventRecord(e.event, e.rulebook, old);
    if (!old) s.insert('events', next);
    else
      for (const k of new Set([...Object.keys(old), ...Object.keys(next)]))
        if (!same(old[k], next[k])) require('./sqlite-records').setPath(s, 'events', e.id, [k], next[k], next[k] === undefined);
    s.touch('events', e.id);
  }
  noteEvent(s, e);
}
const storedOf = (s: Store, record: any): StoredEvent => ({
  id: record.id,
  context: 'event',
  ...Records().eventOf(record, Records().hasStarted(record) ? {} : listsFor(s, record))
}); // prettier-ignore -- any: an events record
// an events record that nothing is noted of yet (a restore, a database of before the rally tables)
function adopt(s: WorkingStore, id: string): StoredEvent | null {
  const record = s.get('events', id)?.value;
  if (!record) return null;
  const e = storedOf(s, record);
  noteEvent(s, e);
  s.statement('UPDATE rally_events SET summary=? WHERE id=?').run(JSON.stringify(emptySummary(e.event)), id);
  return e;
}
/**
 * After any other command: an events record that was added, changed or removed (its form, an import, a driver that was merged). An event that has started is
 * only changed by the hall, but for its name, date, place and notes; one that is gone takes its results along.
 */
function follow(s: WorkingStore, type: string) {
  if (type.startsWith('rally')) return;
  for (const { entity, id } of [...s.changed.values()]) {
    if (entity !== 'events') continue;
    const row = s.statement('SELECT context,state,lock,(SELECT count(*) FROM rally_runs WHERE eventId=e.id) runs FROM rally_events e WHERE id=?').get(id), // prettier-ignore
      record = s.get('events', id)?.value;
    if (!record) {
      if (row) removeEvent(s, id);
      continue;
    }
    if (row?.context === 'practice') throw Read.invalid('this id belongs to a practice session');
    Read.id(id, 'the id of the event');
    const R = Records(),
      e = storedOf(s, record);
    if (row && type !== 'mergeDrivers' && type !== 'importItems' && R.hasStarted({ state: row.state }) && row.lock !== lockOf(e.event))
      throw fail(
        'RALLY_LOCKED',
        'This rally has started: it is changed in Hall Control. Its name, date, place and notes can be changed here.'
      );
    noteEvent(s, e);
    if (row?.runs) derive(s, id);
    else s.statement('UPDATE rally_events SET summary=? WHERE id=?').run(JSON.stringify(emptySummary(e.event)), id);
  }
}
const emptySummary = (event: SF.RallyEvent): SF.RallyEventSummary => ({ stages: event.stages.length, cars: event.entries.filter(x => x.checkIn === 'in').length, runsDone: 0, leader: null }); // prettier-ignore
function putService(s: WorkingStore, eventId: string, rows: readonly SF.RallyServiceRow[]) {
  s.statement('DELETE FROM rally_service WHERE eventId=?').run(eventId);
  for (const r of rows)
    s.statement('INSERT INTO rally_service VALUES(?,?,?,?,?,?,?,?,?,?)').run(
      eventId,
      r.entryId,
      r.loop,
      str(r.card.tyres) || null,
      typeof r.card.fuelL === 'number' ? r.card.fuelL : null,
      JSON.stringify(r.card.repair ?? []),
      r.minutes ?? null,
      r.lateMin ?? null,
      r.penaltySec ?? null,
      JSON.stringify(r)
    );
}
const serviceOf = (s: Store, eventId: string): SF.RallyServiceRow[] =>
  s
    .statement('SELECT json FROM rally_service WHERE eventId=? ORDER BY loop,entryId')
    .all(eventId)
    .map((r: { json: string }) => JSON.parse(r.json));

function eventSave(s: WorkingStore, { save }: { save: unknown }): SF.RallyEventSaved {
  const o: SF.RallyEventSave = Read.eventSave(save),
    id = o.event.id,
    old = eventOf(s, id);
  if (o.expectedRevision !== undefined && s.revision(entityOf(o.context!), id) !== o.expectedRevision)
    throw fail('RALLY_CONFLICT', 'The event was changed meanwhile. Nothing was saved. Read the event again first.');
  if (old && old.context !== o.context) throw Read.invalid('this id belongs to another kind of session');
  if (!old && o.context === 'practice' && s.get('events', id)) throw Read.invalid('this id belongs to an event');
  const e: StoredEvent = { id, context: o.context!, event: o.event, rulebook: o.rulebook ?? null };
  putEvent(s, e);
  s.checkpoint('rally-event-written');
  for (const r of o.runs || []) putRun(s, e, r, o.audit);
  addAudit(s, id, o.audit || []);
  if (o.service) putService(s, id, o.service);
  if (o.checkpoint) putCheckpoint(s, o.checkpoint);
  const summary = derive(s, id);
  return { eventId: id, revision: s.revision(entityOf(e.context), id), summary };
}
function answer(s: WorkingStore, e: StoredEvent, runId: string): SF.RallyRunSaved {
  const id = rowId(e.id, runId);
  return {
    eventId: e.id,
    runId,
    revision: s.revision('rally_runs', id),
    result: JSON.parse(s.statement('SELECT result FROM rally_runs WHERE id=?').get(id).result ?? 'null'),
    records: s.statement('SELECT classId,us,previousUs FROM rally_records WHERE run=? ORDER BY classId').all(id).map((r: SF.RallyNewRecord) => ({ ...r })) // prettier-ignore
  };
}
// (a final event takes a run too: a save that failed before the event was published must still get in; what changes a result is a correction)
function runSave(s: WorkingStore, { save }: { save: unknown }): SF.RallyRunSaved {
  const o: SF.RallyRunSave = Read.runSave(save),
    e = needEvent(s, o.eventId);
  // (a new run of an event is driven with the setup the car has now, unless the save says another)
  if (
    e.context === 'event' &&
    o.setupName === undefined &&
    !s.statement('SELECT 1 FROM rally_runs WHERE id=?').get(rowId(e.id, o.run.runId))
  )
    o.setupName = currentSetup(s, e, o.run.entryId);
  putRun(s, e, o, o.audit);
  addAudit(s, e.id, o.audit || []);
  if (o.checkpoint) putCheckpoint(s, o.checkpoint);
  derive(s, e.id);
  return answer(s, e, o.run.runId);
}
function correctionAdd(s: WorkingStore, { save }: { save: unknown }): SF.RallyRunSaved {
  const o: SF.RallyCorrectionSave = Read.correctionSave(save),
    e = needEvent(s, o.eventId),
    K = engine('corrections');
  let run = recordOf(s, rowId(e.id, o.runId), true),
    audit = o.audit || [];
  if (!run) {
    // (a car that never started: its DNS or typed time is the first thing of the run)
    const at = o.runId.lastIndexOf('@');
    run = K.newRun(o.runId.slice(0, at), Number(o.runId.slice(at + 1))) as SF.RallyRunRecord;
    Read.run(run, e.event);
  }
  const known = o.correction && run.corrections.find(c => c.id === o.correction!.id);
  if (known) {
    if (!same(plainCorrection(known), plainCorrection(o.correction!))) throw stale(`correction ${o.correction!.id} is another one`);
    addAudit(s, e.id, audit);
    return answer(s, e, o.runId);
  }
  const env = { cfg: stageCfg(e, run.stage), locked: e.event.state === 'final' };
  if (env.locked) throw fail('RALLY_LOCKED', K.LOCKED);
  if (o.correction) {
    Read.correction(o.correction, o.runId, Number(o.correction.id?.split('#').pop()));
    if (o.correction.id !== `${o.runId}#${run.corrections.length + 1}`) throw stale('its corrections do not follow each other');
    const undone = o.correction.undoes && run.corrections.find(c => c.id === o.correction!.undoes);
    if (o.correction.undoes && (!undone || undone.undoneBy)) throw stale('what is undone is not there, or undone already');
    run.corrections.push(o.correction);
    if (undone) undone.undoneBy = o.correction.id;
  } else {
    const who = { by: o.by!, wall: o.wall! },
      done = o.undo !== undefined ? K.undo(run, o.undo, who, env, o.reason) : K.apply(run, o.input, who, env);
    if ('error' in done) throw fail('RALLY_INVALID', done.error);
    run = done.run as SF.RallyRunRecord;
    const stored = auditOf(s, e.id),
      line: SF.RallyAuditEntry = { ...done.audit, id: 'a' + (auditSeq(stored) + 1) },
      was = o.undo !== undefined && stored.find(a => a.correctionId === o.undo && a.runId === o.runId);
    audit = was ? [{ ...was, undoneBy: line.id }, line] : [line];
  }
  putRun(s, e, { run }, audit);
  addAudit(s, e.id, audit);
  if (o.checkpoint) putCheckpoint(s, o.checkpoint);
  derive(s, e.id);
  return answer(s, e, o.runId);
}
function removeEvent(s: WorkingStore, id: string) {
  const keys = recordKeys(s, 'eventId=?', id),
    runs = s.statement('SELECT id,carId,laps,wall FROM rally_runs WHERE eventId=?').all(id);
  for (const r of runs) {
    s.touch('rally_runs', r.id);
    countLaps(s, r.carId, -r.laps, r.wall);
  }
  const practice = s.statement('SELECT context FROM rally_events WHERE id=?').get(id)?.context === 'practice';
  s.statement('DELETE FROM rally_checkpoints WHERE eventId=?').run(id);
  s.statement('DELETE FROM rally_events WHERE id=?').run(id); // (its runs, crossings, corrections, audit trail and service stops go with it)
  if (practice) s.touch('rally_events', id);
  else if (s.get('events', id)) s.erase('events', id);
  s.checkpoint('rally-event-removed');
  for (const key of keys) deriveRecords(s, key);
  return runs.length;
}
function eventRemove(s: WorkingStore, { remove }: { remove: unknown }): SF.RallyRemoved {
  const { eventId }: SF.RallyRemove = Read.removal(remove, false);
  needEvent(s, eventId);
  return { eventId, runs: removeEvent(s, eventId) };
}
function runRemove(s: WorkingStore, { remove }: { remove: unknown }): SF.RallyRemoved {
  const { eventId, runId }: SF.RallyRemove = Read.removal(remove, true),
    e = needEvent(s, eventId),
    id = rowId(eventId, runId!);
  if (e.event.state === 'final' && e.context === 'event') throw fail('RALLY_LOCKED', engine('corrections').LOCKED);
  if (!s.statement('SELECT 1 FROM rally_runs WHERE id=?').get(id)) throw fail('RALLY_NO_RUN', 'This run is not saved here.');
  const keys = recordKeys(s, 'id=?', id);
  dropRun(s, id);
  s.touch('rally_runs', id);
  s.checkpoint('rally-run-removed');
  derive(s, eventId, keys);
  return { eventId, runId, runs: 1 };
}
// (renaming a setup: the runs that were driven with it follow)
function setupRename(s: WorkingStore, { save }: { save: unknown }): { runs: number } {
  const o = Read.setupRename(save),
    ids = s.statement('SELECT id FROM rally_runs WHERE carId=? AND setupName=?').all(o.carId, o.from);
  for (const { id } of ids) {
    s.statement('UPDATE rally_runs SET setupName=? WHERE id=?').run(o.to, id);
    s.touch('rally_runs', id);
  }
  return { runs: ids.length };
}
function dropRun(s: WorkingStore, id: string) {
  const r = s.statement('SELECT carId,laps,wall FROM rally_runs WHERE id=?').get(id);
  countLaps(s, r.carId, -r.laps, r.wall);
  s.statement('DELETE FROM rally_runs WHERE id=?').run(id);
}
const commands = { rallyEventSave: eventSave, rallyRunSave: runSave, rallyCorrectionAdd: correctionAdd, rallyEventRemove: eventRemove, rallyRunRemove: runRemove, rallySetupRename: setupRename }; // prettier-ignore
/** The state of a running hall, outside the commands: it is written every few seconds, and a receipt for each would only fill the database. null: clear it. */
function checkpointSave(s: WorkingStore, eventId: string | null, value: unknown) {
  if (value === null) {
    const id = Read.id(eventId, 'the id of the event');
    s.transaction(() => s.statement('DELETE FROM rally_checkpoints WHERE eventId=?').run(id));
    return { eventId: id };
  }
  const snap: SF.RallyHallSnapshot = Read.snapshot(value);
  return s.transaction(() => putCheckpoint(s, snap));
}

// ---- reads ----
const RUN_ROW = `r.context,r.eventId,e.name eventName,r.runId,r.entryId,r.no,r.stage,r.stageId,r.stageName,r.variant,r.driverId,r.driverName,r.carId,r.carName,
  r.classId,r.className,r.status,r.accepted,r.measuredUs,r.stageUs,r.shownUs,r.wall,r.acceptedAt,r.source,r.setupName,r.conditions`;
const runRow = (r: any): SF.RallyRunRow => ({ ...r, accepted: !!r.accepted }); // any: a row of SQLite with the columns of RUN_ROW
function eventRow(s: Store, r: any): SF.RallyEventRow {
  // any: a row of rally_events
  return {
    eventId: r.id,
    context: r.context,
    name: r.name,
    date: r.date,
    state: r.state,
    simulated: !!r.simulated,
    championship: r.championshipId === null ? null : { id: r.championshipId, round: r.round },
    summary: JSON.parse(r.summary),
    revision: revisionOf(s, entityOf(r.context), r.id),
    updatedAt: r.updatedAt,
    lastRunAt: r.lastRunAt,
    startAt: JSON.parse(
      s.statement(`SELECT json FROM fields WHERE entity='events' AND id=? AND path='["startWall"]'`).get(r.id)?.json ?? 'null'
    )
  };
}
const revisionOf = (s: Store, entity: string, id: string): number =>
  s.statement('SELECT revision FROM revisions WHERE entity=? AND id=?').get(entity, id)?.revision ?? 0;
function where(pairs: [string, unknown][]): { sql: string; args: Cell[] } {
  const on = pairs.filter(([, v]) => v !== undefined);
  return { sql: on.map(([k]) => ` AND ${k}=?`).join(''), args: on.map(([, v]) => v as Cell) };
}
function records(s: Store, o: { stageId?: string; classId?: string; history?: boolean; stages?: string[] }): SF.RallyRecordRow[] {
  const w = where([['c.stageId', o.stageId], ['c.classId', o.classId]]); // prettier-ignore
  const inEvent = o.stages === undefined ? '' : ' AND EXISTS(SELECT 1 FROM json_each(?) j WHERE j.value=c.stageId)'; // prettier-ignore
  const lap = lapLengths(s),
    now = lengthNow(s),
    rows = s
    .statement(
      `SELECT c.stageId,r.stageName,c.variant,c.classId,CASE WHEN c.classId='' THEN '' ELSE r.className END className,c.us,c.previousUs,c.wall,r.eventId,
        e.name eventName,e.state<>'final' provisional,r.runId,r.entryId,r.driverId,r.driverName,r.carId,r.carName,r.classId carClassId,
        coalesce(json_extract(r.result,'$.marks.M'),0) manual,
        r.stage,${LAP_M.replace(/laps|distanceM/g, 'r.$&')} lapM
       FROM rally_records c JOIN rally_runs r ON r.id=c.run JOIN rally_events e ON e.id=r.eventId WHERE 1=1${w.sql}${inEvent}
       ORDER BY c.stageId,c.variant,c.classId,c.seq DESC`
    )
    .all(...w.args, ...(o.stages === undefined ? [] : [JSON.stringify(o.stages)]))
    .map(({ stage, ...r }: any): SF.RallyRecordRow => ({ ...r, lapM: r.lapM || lap(r.eventId, stage) || null, provisional: !!r.provisional, manual: !!r.manual, current: false })); // prettier-ignore
  // the record: the fastest on the length the stage has now, or without a length
  const best = new Map<string, SF.RallyRecordRow>();
  for (const r of rows) {
    const key = JSON.stringify([r.stageId, r.variant, r.classId]),
      had = best.get(key);
    if (onLength(r.lapM, now(r.stageId)) && (!had || r.us <= had.us)) best.set(key, r);
  }
  for (const r of best.values()) r.current = true;
  return o.history ? rows : rows.filter((r: SF.RallyRecordRow) => r.current);
}
function bests(s: Store, o: SF.RallyBestsRequest): SF.RallyBestRow[] {
  const w = where([['context', o.context], ['driverId', o.driverId], ['carId', o.carId], ['stageId', o.stageId]]), // prettier-ignore
    // (the index on driver and car finds their runs: the others are not read)
    crews = o.crews ? " AND (driverId,carId) IN (SELECT value->>'driverId',value->>'carId' FROM json_each(?))" : '',
    kept = o.kept ? " AND eventId NOT IN (SELECT id FROM rally_events WHERE context='practice' AND json_extract(rulebook,'$.timing.practiceRecords')='notKept')" : '', // prettier-ignore
    except = o.except ? ' AND eventId<>?' : '',
    lap = lapLengths(s),
    out = new Map<string, SF.RallyBestRow>();
  const rows = s
    .statement(
      `SELECT context,driverId,driverName,carId,carName,stageId,stageName,variant,lapM,stage,bestUs us,coalesce(json_extract(result,'$.marks.M'),0) manual,coalesce(wall,acceptedAt,0) wall,eventId,runId,setupName,runs FROM (
        SELECT *,row_number() OVER part place,count(*) OVER (PARTITION BY context,driverId,carId,stageId,variant,lapM) runs FROM (SELECT *,${LAP_M} lapM FROM rally_runs)
        WHERE bestUs IS NOT NULL${w.sql}${crews}${kept}${except} WINDOW part AS (PARTITION BY context,driverId,carId,stageId,variant,lapM ORDER BY bestUs,wall,id)
       ) WHERE place=1 ORDER BY stageId,variant,us`
    )
    .all(...w.args, ...(o.crews ? [JSON.stringify(o.crews)] : []), ...(o.except ? [o.except] : []));
  // (a typed time has no laps: its stage says how long a lap was, and it joins the others of that length)
  for (const { stage, manual, ...r } of rows) {
    r.lapM ??= lap(r.eventId, stage);
    if (manual) r.manual = true;
    const key = JSON.stringify([r.context, r.driverId, r.carId, r.stageId, r.variant, r.lapM]),
      had = out.get(key);
    if (had) had.runs += r.runs;
    else out.set(key, r);
  }
  const now = lengthNow(s);
  for (const r of out.values()) r.now = onLength(r.lapM || null, now(r.stageId));
  if (!o.top) return [...out.values()];
  // (fastest first)
  const seen = new Set<string>(),
    classes = new Map<string, unknown>(),
    classOf = (id: string) => {
      if (!classes.has(id)) classes.set(id, s.field('slotcars', id, ['raceClass'])?.value || '');
      return classes.get(id);
    };
  return [...out.values()]
    .filter(r => r.now)
    .sort((a, b) => a.us - b.us)
    .filter(r => {
      const keys = [null, classOf(r.carId)].map(c => JSON.stringify([r.context, r.stageId, r.variant, c])),
        first = keys.some(k => !seen.has(k));
      for (const k of keys) seen.add(k);
      return first;
    });
}
/** the best and the average time of a driver per stage, car, class and month, rallies and practice apart */
function progress(s: Store, driverId: string): SF.RallyProgressRow[] {
  const lap = lapLengths(s),
    now = lengthNow(s),
    out = new Map<string, SF.RallyProgressRow & { sum: number }>();
  const rows = s
    .statement(
      `SELECT context,stageId,stageName,variant,${LAP_M} lapM,CASE WHEN ${LAP_M} IS NULL THEN eventId ELSE '' END typed,stage,strftime('%Y-%m',coalesce(wall,acceptedAt)/1000,'unixepoch','localtime') month,carId,carName,classId,className,min(bestUs) best,sum(bestUs) sum,count(*) runs
       FROM rally_runs WHERE driverId=? AND bestUs IS NOT NULL AND simulated=0 AND coalesce(wall,acceptedAt) IS NOT NULL GROUP BY 1,2,4,5,6,7,8,carId,classId` // prettier-ignore
    )
    .all(driverId);
  // (a typed time has no laps: its stage says how long a lap was, and it joins the others of that length)
  for (const r of rows) {
    const lapM = (r.lapM ?? lap(r.typed, r.stage)) as number | null,
      key = JSON.stringify([r.context, r.stageId, r.variant, lapM, r.month, r.carId, r.classId]),
      x = out.get(key) || { context: r.context, stageId: r.stageId, stageName: r.stageName, variant: r.variant, lapM, carId: r.carId, carName: r.carName, classId: r.classId, className: r.className, now: onLength(lapM, now(r.stageId)), month: r.month, bestUs: Infinity, avgUs: 0, runs: 0, sum: 0 }; // prettier-ignore
    x.bestUs = Math.min(x.bestUs, r.best);
    x.sum += r.sum;
    x.runs += r.runs;
    out.set(key, x);
  }
  return [...out.values()].map(({ sum, ...x }) => ({ ...x, avgUs: Math.round(sum / x.runs) }));
}
// a good time made by hand that the rulebook keeps out of the bests
const LEFT_OUT = "(bestUs IS NULL AND status='ok' AND accepted=1 AND simulated=0 AND json_extract(result,'$.marks.M')=1)";
/** how many runs with a time there are, and when the last one was */
function counts(s: Store): SF.RallyCounts {
  const of = (column: string) =>
    Object.fromEntries(
      s
        .statement(
          `SELECT ${column} id,count(*) runs,max(coalesce(wall,acceptedAt,0)) last FROM rally_runs WHERE bestUs IS NOT NULL OR ${LEFT_OUT} GROUP BY ${column}`
        )
        .all()
        .map(({ id, ...n }: any) => [id, n])
    );
  return { drivers: of('driverId'), cars: of('carId'), stages: of('stageId') };
}
const onLength = (lapM: number | null, now: number | null) => lapM === null || now === null || Math.abs(lapM - now) < 0.0015;
// The length of a lap of a stage today: what the Database says, else that of the last rally run on it (a deleted stage, or one without a length)
function lengthNow(s: Store) {
  const seen = new Map<string, number | null>();
  return (stageId: string): number | null => {
    if (seen.has(stageId)) return seen.get(stageId)!;
    const one = (k: string) => s.field('tracks', stageId, [k]).value,
      there = s.statement("SELECT 1 FROM records WHERE entity='tracks' AND id=?").get(stageId);
    let m = there ? lapOf(Records().stageOf({ id: stageId, type: one('type'), length: one('length'), crossoverMode: one('crossoverMode') })) : 0; // prettier-ignore
    if (!m) {
      const r = s
        .statement(
          `SELECT eventId,stage,${LAP_M} lapM FROM rally_runs WHERE stageId=? AND context='event' AND bestUs IS NOT NULL ORDER BY coalesce(wall,acceptedAt,0) DESC,rowid DESC LIMIT 1`
        ) // prettier-ignore
        .get(stageId);
      m = (r && (r.lapM || lapLengths(s)(r.eventId, r.stage))) || 0;
    }
    seen.set(stageId, m || null);
    return m || null;
  };
}
/** metres of one lap (a crossover: both lanes) */
const lapOf = (st: { lengthM: number; type: string; crossoverMode?: string }): number => Records().lapOf(st);
// How long a lap of the stage was when a run was driven (metres; a crossover: both lanes): a stage that was made longer starts new personal bests.
const LAP_M = 'CASE WHEN laps>0 THEN round(distanceM/laps,3) END';
function lapLengths(s: Store) {
  const seen = new Map<string, SF.RallyEventStage[]>();
  return (eventId: string, stage: number): number | null => {
    if (!seen.has(eventId)) seen.set(eventId, eventOf(s, eventId)?.event.stages || []);
    const st = seen.get(eventId)!.find(x => x.stage === stage);
    return st ? lapOf(st) : null;
  };
}
// the points a run passed, from the timing of the attempt that counts (none: a typed time)
function pointsOf(s: Store, id: string, cfg: () => SF.RallyStageCfg): { key: string; cumUs: number }[] {
  const row = s.statement("SELECT n,json FROM rally_attempts WHERE run=? AND kind='timed' ORDER BY n DESC LIMIT 1").get(id),
    a = row && JSON.parse(row.json),
    R = engine('run');
  return a ? R.points(a.timing || R.derive({ ...a, raw: crossingsOf(s, id, row.n) }, cfg())) : [];
}
// (which one counts is what the engine wrote in the run)
const triesOf = (s: Store, id: string): SF.RallyRunRow['tries'] =>
  s
    .statement(
      `SELECT a.state "end",json_extract(a.json,'$.timing.measuredUs') us,a.n IS json_extract(r.json,'$.counting') counts
       FROM rally_attempts a JOIN rally_runs r ON r.id=a.run WHERE a.run=? AND a.kind='timed' AND a.state<>'open' ORDER BY a.n`
    )
    .all(id)
    .map((a: any) => ({ end: a.end, us: a.us, counts: !!a.counts })); // any: a row of SQLite with the columns of the query
// The cars of the rallies with a total in this range. The stage times as shown are added up, as the standings do by default; a rulebook that adds up the stored
// times can differ in the last decimal, so those count too. A car with a stage without a time has no total.
const totalsIn = (s: Store, o: SF.RallyRunsRequest): SF.RallyTotalRow[] =>
  s
    .statement(
      `SELECT * FROM (SELECT r.eventId,e.name eventName,r.entryId,max(r.no) no,max(r.driverName) driverName,max(r.carName) carName,max(r.className) className,count(*) stages,
         sum(r.shownUs) us,sum(r.stageUs) stored,e.date day FROM rally_runs r JOIN rally_events e ON e.id=r.eventId
         WHERE r.context='event' AND r.simulated=0 AND r.status IS NOT NULL AND (? IS NULL OR r.no=?) GROUP BY r.eventId,r.entryId HAVING count(r.shownUs)=count(*))
       WHERE (us>=? AND us<?) OR (stored>=? AND stored<?) ORDER BY day DESC,no LIMIT ?`
    )
    .all(o.no ?? null, o.no ?? null, ...[0, 1].flatMap(() => [o.fromUs ?? 0, o.toUs ?? Number.MAX_SAFE_INTEGER]), o.limit || 50)
    .map(({ stored: _s, day: _d, ...r }: any) => r); // any: a row of SQLite with the columns of the query
function runPage(s: Store, o: SF.RallyRunsRequest): SF.RallyRunsPage {
  const w = where([['r.context', o.context], ['r.driverId', o.driverId], ['r.carId', o.carId], ['r.stageId', o.stageId], ['r.no', o.no], ['r.stage', o.stage]]), // prettier-ignore
    limit = o.limit || 50;
  if (o.fromUs !== undefined || o.toUs !== undefined) {
    w.sql += ' AND r.shownUs>=? AND r.shownUs<?';
    w.args.push(o.fromUs ?? 0, o.toUs ?? Number.MAX_SAFE_INTEGER);
  }
  // (a voided run without a new one has no result, so no moment of its own: it is there for who asks for every try)
  const wall = o.tries ? '(coalesce(r.wall,(SELECT max(a.wall) FROM rally_attempts a WHERE a.run=r.id)))' : 'r.wall';
  const rows = s
    .statement(
      `SELECT r.id,${wall} at,r.bestUs IS NOT NULL counts,coalesce(json_extract(r.result,'$.marks.M'),0) manual,${LAP_M.replace(/laps|distanceM/g, 'r.$&')} lapM,${RUN_ROW} FROM rally_runs r JOIN rally_events e ON e.id=r.eventId WHERE ${wall} IS NOT NULL AND r.simulated=0${w.sql}${o.after ? ` AND (${wall},r.id)<(?,?)` : ''}
       ORDER BY 2 DESC,r.id DESC LIMIT ?`
    )
    .all(...w.args, ...(o.after ? [o.after.wall, o.after.id] : []), limit + 1);
  const page = rows.slice(0, limit),
    last = page[page.length - 1];
  const lap = lapLengths(s),
    cfgs = new Map<string, SF.RallyStageCfg>(), // (the runs of a page are of a few events: each is read once)
    cfgOf = (eventId: string, stage: number) => {
      const key = stage + '|' + eventId;
      if (!cfgs.has(key)) cfgs.set(key, stageCfg(needEvent(s, eventId), stage));
      return cfgs.get(key)!;
    };
  return {
    // any: a row of SQLite with the columns of RUN_ROW -- prettier-ignore
    runs: page.map(({ id, at: _at, manual, ...r }: any) => ({
      ...runRow(r),
      ...(manual ? { manual: true as const } : {}),
      counts: !!r.counts,
      lapM: r.lapM ?? lap(r.eventId, r.stage),
      ...(o.points ? { points: pointsOf(s, id, () => cfgOf(r.eventId, r.stage)) } : {}),
      ...(o.tries ? { tries: triesOf(s, id) } : {})
    })),
    ...(o.totals ? { totals: totalsIn(s, o) } : {}),
    next: rows.length > limit ? { wall: last.at, id: last.id } : null
  };
}
// What the cards of Home count over every rally and practice session (without the ones on the virtual hall), all time and this year. A stage win: the best
// time of a stage of a final rally, as many as share it. A run of the virtual hall is no win, and the next one is not the fastest because of that.
const WEEK_MS = 7 * 864e5;
function homeFigures(s: Store, now: number): SF.RallyHomeFigures {
  const d = new Date(now),
    year = new Date(d.getFullYear(), 0, 1).getTime(),
    monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)).getTime(),
    first = monday - 11 * WEEK_MS,
    rows = (sql: string, ...args: Cell[]): any[] => s.statement(sql).all(...args), // any: rows of SQLite with the columns each query names
    drivers = new Map<string, SF.RallyHomeDriver>(),
    driver = (id: string, name: string): SF.RallyHomeDriver => {
      if (!drivers.has(id)) drivers.set(id, { driverId: id, driverName: name, runs: 0, rallyWins: 0, classWins: 0, stageWins: 0, year: { runs: 0, rallyWins: 0, classWins: 0, stageWins: 0 } }); // prettier-ignore
      return drivers.get(id)!;
    },
    count = (id: string, name: string, key: 'rallyWins' | 'classWins' | 'stageWins', thisYear: boolean, n = 1) => {
      if (!id) return;
      const x = driver(id, name);
      x[key] += n;
      if (thisYear) x.year[key] += n;
    };
  const totals = rows(
    'SELECT count(*) runs,count(DISTINCT stageId) stages,coalesce(sum(distanceM),0) distanceM,coalesce(sum(laps),0) laps FROM rally_runs WHERE simulated=0 AND wall IS NOT NULL'
  )[0];
  for (const r of rows(
    `SELECT driverId,max(driverName) name,count(*) runs,coalesce(sum(wall>=?),0) y FROM rally_runs WHERE simulated=0 AND wall IS NOT NULL GROUP BY driverId`,
    year
  )) {
    const x = driver(r.driverId, r.name);
    x.runs = r.runs;
    x.year.runs = r.y;
  }
  const held = rows(
    "SELECT date,state,summary FROM rally_events e WHERE context='event' AND simulated=0 AND EXISTS(SELECT 1 FROM rally_runs r WHERE r.eventId=e.id AND r.simulated=0 AND r.wall IS NOT NULL)"
  ).map(r => ({ ...r, summary: JSON.parse(r.summary) as SF.RallyEventSummary }));
  for (const n of held.filter(x => x.state === 'final')) {
    const thisYear = String(n.date).slice(0, 4) === String(d.getFullYear()),
      l = n.summary.leader;
    if (l) count(l.driverId, l.driverName, 'rallyWins', thisYear);
    for (const c of n.summary.classes || []) count(c.driverId, c.driverName, 'classWins', thisYear);
  }
  for (const r of rows(
    `SELECT driverId,max(driverName) name,count(*) n,sum(date>=?) y FROM (
       SELECT DISTINCT r.eventId,r.stage,r.driverId,r.driverName,e.date,r.simulated sim,r.stageUs us,min(r.stageUs) OVER (PARTITION BY r.eventId,r.stage) best
       FROM rally_runs r JOIN rally_events e ON e.id=r.eventId
       WHERE e.context='event' AND e.state='final' AND e.simulated=0 AND r.accepted=1 AND r.status='ok' AND r.stageUs>0
     ) WHERE us=best AND sim=0 GROUP BY driverId`,
    `${d.getFullYear()}-01-01`
  )) {
    const x = driver(r.driverId, r.name);
    x.stageWins = r.n;
    x.year.stageWins = r.y;
  }
  const weeks = Array<number>(12).fill(0);
  for (const r of rows('SELECT wall FROM rally_runs WHERE simulated=0 AND wall>=? AND wall<=?', first, now)) {
    // (by the day, not by 7 × 24 hours: the clock goes forward and back in a year)
    weeks[Math.min(11, Math.round((r.wall - first) / WEEK_MS - 0.5))]++;
  }
  return {
    rallies: held.length,
    since: held.map(n => String(n.date)).filter(Boolean).sort()[0] || '', // prettier-ignore
    ...totals,
    weeks,
    drivers: [...drivers.values()],
    cars: rows(
      `SELECT carId,max(carName) carName,count(*) runs,coalesce(sum(distanceM),0) distanceM,coalesce(sum(wall>=?),0) runsYear,coalesce(sum(CASE WHEN wall>=? THEN distanceM END),0) distanceYear,max(wall) last
       FROM rally_runs WHERE simulated=0 AND wall IS NOT NULL AND carId<>'' GROUP BY carId ORDER BY runs DESC,carId`,
      year,
      year
    ).map(r => ({ ...r })),
    week: rows(
      `SELECT context,stageId,stageName,variant,driverId,driverName,carId,carName,classId,className,setupName,bestUs us,wall FROM (
         SELECT *,row_number() OVER (PARTITION BY stageId,variant,driverId,carId ORDER BY bestUs,wall,rowid) place FROM rally_runs WHERE bestUs IS NOT NULL AND wall>=? AND wall<=?
       ) WHERE place=1 ORDER BY stageId,variant,us,wall`,
      monday,
      now
    ).map(r => ({ ...r }))
  };
}
function runDetail(s: Store, eventId: string, runId: string): SF.RallyRunDetail | null {
  const id = rowId(eventId, runId),
    row = s.statement(`SELECT r.result,${RUN_ROW} FROM rally_runs r JOIN rally_events e ON e.id=r.eventId WHERE r.id=?`).get(id);
  if (!row) return null;
  const { result, ...rest } = row,
    run = recordOf(s, id, true)!,
    cfg = stageCfg(needEvent(s, eventId), run.stage),
    audit = auditOf(s, eventId, runId),
    rerunOf = new Map(s.statement('SELECT n,rerunOf FROM rally_attempts WHERE run=?').all(id).map(a => [a.n, a.rerunOf])); // prettier-ignore
  return {
    ...runRow(rest),
    run,
    result: JSON.parse(result ?? 'null'),
    attempts: run.attempts.map(a => ({
      n: a.n,
      kind: a.kind,
      end: a.end,
      rerunOf: rerunOf.get(a.n) ?? null,
      crossings: a.kind === 'timed' ? engine('run').verdicts(a, cfg) : a.raw
    })),
    corrections: s
      .statement('SELECT id,kind,by,wall,reason,before,after FROM rally_corrections WHERE run=? ORDER BY seq')
      .all(id)
      .map(c => {
        // (what it changed, when the audit trail came in later than the run)
        const line = c.after === null ? audit.find(a => a.correctionId === c.id) : undefined;
        return {
          ...c,
          before: line ? line.before : JSON.parse(c.before ?? 'null'),
          after: line ? line.after : JSON.parse(c.after ?? 'null'),
          undoneBy: run.corrections.find(x => x.id === c.id)?.undoneBy ?? null
        };
      }),
    audit
  };
}
function read(s: WorkingStore, kind: unknown, args: unknown[]): unknown {
  const q = Read.request(kind, args);
  return s.transaction(() => {
    const e = q.id !== undefined && ['event', 'standingsInput', 'matrixInput'].includes(q.kind) ? eventOf(s, q.id) : null,
      input = (raw: boolean): SF.RallyStandingsInput => ({
        event: e!.event,
        rulebook: e!.rulebook,
        runs: runsOf(s, e!.id, raw || 'needed'),
        revision: s.revision(entityOf(e!.context), e!.id)
      });
    switch (q.kind) {
      case 'events': {
        const w = where([['context', q.o.context ?? 'event'], ['championshipId', q.o.championshipId]]); // prettier-ignore
        // (the newest first, by what stands in the rallies: a restore writes them in another order and at another moment)
        return s
          .statement(`SELECT e.*,(SELECT max(wall) FROM rally_runs WHERE eventId=e.id) lastRunAt FROM rally_events e WHERE 1=1${w.sql} `)
          .all(...w.args)
          .map(r => eventRow(s, r))
          .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : Records().byLastRun(a, b)));
      }
      case 'event': {
        if (!e) return null;
        const audit = auditOf(s, e.id),
          row = s.statement('SELECT summary FROM rally_events WHERE id=?').get(e.id);
        return {
          eventId: e.id,
          context: e.context,
          event: e.event,
          rulebook: e.rulebook,
          audit,
          seq: auditSeq(audit),
          service: serviceOf(s, e.id),
          summary: JSON.parse(row.summary),
          revision: s.revision(entityOf(e.context), e.id)
        };
      }
      case 'standingsInput':
        return e && input(q.o.raw === true);
      case 'matrixInput':
        return e && { ...input(false), records: records(s, { stages: e.event.stages.map(x => x.id) }) };
      case 'records':
        return records(s, q.o);
      case 'bests':
        return bests(s, q.o);
      case 'progress':
        return progress(s, String(q.o.driverId));
      case 'counts':
        return counts(s);
      case 'runs':
        return runPage(s, q.o);
      case 'home':
        return homeFigures(s, (q.o.now as number) ?? Date.now());
      // for the backups: how many stage runs there are, and how many were driven after a moment (epoch ms), with the last rally of those
      case 'held': {
        const since = (q.o.since as number) ?? Infinity,
          at = 'coalesce(r.wall,r.acceptedAt,0)';
        return {
          runs: s.statement('SELECT count(*) n FROM rally_runs').get().n,
          since: Number.isFinite(since) ? s.statement(`SELECT count(*) n FROM rally_runs r WHERE ${at}>?`).get(since).n : 0,
          last: Number.isFinite(since)
            ? (s.statement(`SELECT e.name,${at} wall FROM rally_runs r JOIN rally_events e ON e.id=r.eventId WHERE ${at}>? ORDER BY ${at} DESC LIMIT 1`).get(since) ?? null)
            : null
        }; // prettier-ignore
      }
      case 'run':
        return runDetail(s, q.id!, q.runId!);
      default: {
        const row = q.id === undefined
            ? s.statement('SELECT * FROM rally_checkpoints ORDER BY wall DESC,rowid DESC LIMIT 1').get()
            : s.statement('SELECT * FROM rally_checkpoints WHERE eventId=?').get(q.id); // prettier-ignore
        return row ? { eventId: row.eventId, context: row.context, name: row.name, wall: row.wall, snapshot: JSON.parse(row.json) } : null;
      }
    }
  });
}

// ---- a record of the database that goes, or becomes another (sqlite-records.ts) ----
// The results of an event keep the names they were made with. Practice is the driver's own: it goes with the driver, the car or the stage.
function forget(s: WorkingStore, table: string, id: string) {
  const column = ({ drivers: 'driverId', slotcars: 'carId', tracks: 'stageId' } as Record<string, string | undefined>)[table];
  if (!column) return;
  const events = new Set<string>();
  for (const r of s.statement(`SELECT id,eventId FROM rally_runs WHERE context='practice' AND ${column}=?`).all(id)) {
    dropRun(s, r.id);
    s.touch('rally_runs', r.id);
    events.add(r.eventId);
  }
  for (const e of events) {
    if (s.statement('SELECT 1 FROM rally_runs WHERE eventId=?').get(e)) derive(s, e);
    else removeEvent(s, e);
  }
}
// one driver merged into another: every result, group and checkpoint names the one that is kept
function mergeDrivers(s: WorkingStore, from: string, into: string, name: unknown) {
  const change = (event: SF.RallyEvent) => {
    let any = false;
    for (const x of event.entries)
      if (x.driverId === from) {
        x.driverId = into;
        if (typeof name === 'string' && name) x.driverName = name;
        any = true;
      }
    for (const g of event.groups)
      if (g.driverIds.includes(from)) {
        g.driverIds = [...new Set(g.driverIds.map(d => (d === from ? into : d)))];
        any = true;
      }
    if (event.keepTogether?.some(p => p.includes(from))) {
      event.keepTogether = event.keepTogether.map(p => [...new Set(p.map(d => (d === from ? into : d)))]).filter(p => p.length > 1);
      any = true;
    }
    // (points of a rule plugin that the Director took off are kept by driver: ruling.ts, pointsId)
    const mine = `plugin-points:${from}:`;
    if (event.waived?.some(w => w.startsWith(mine))) {
      event.waived = [...new Set(event.waived.map(w => (w.startsWith(mine) ? `plugin-points:${into}:${w.slice(mine.length)}` : w)))];
      any = true;
    }
    return any;
  };
  for (const { id } of s.statement('SELECT id FROM rally_events WHERE instr(event,?)>0').all(JSON.stringify(from))) {
    const e = needEvent(s, id);
    if (!change(e.event)) continue;
    putEvent(s, e);
    derive(s, id);
  }
  for (const c of s.statement('SELECT eventId,wall,json FROM rally_checkpoints WHERE instr(json,?)>0').all(JSON.stringify(from))) {
    const snap: SF.RallyHallSnapshot = JSON.parse(c.json);
    if (change(snap.event)) putCheckpoint(s, snap, c.wall);
  }
}

// ---- files (rally-transfer.ts) ----
const eventIds = (s: Store): string[] => s.statement('SELECT id FROM rally_events ORDER BY createdAt,rowid').all().map(r => r.id); // prettier-ignore
/** an event as a file has it, without its runs (they are written one by one) */
function fileEvent(s: Store, id: string): Omit<SF.RallyBundleEvent, 'runs'> | null {
  const e = eventOf(s, id);
  if (!e) return null;
  const service = serviceOf(s, id);
  return { context: e.context, event: e.event, rulebook: e.rulebook, audit: auditOf(s, id), ...(service.length ? { service } : {}) };
}
function* fileRuns(s: Store, eventId: string): Generator<SF.RallyBundleRun> {
  for (const r of s.statement('SELECT id,acceptedAt,setupName,conditions FROM rally_runs WHERE eventId=? ORDER BY rowid').all(eventId)) {
    const changes = Object.fromEntries(
      s
        .statement('SELECT id,before,after FROM rally_corrections WHERE run=? AND after IS NOT NULL ORDER BY seq')
        .all(r.id)
        .map(c => [c.id, { before: JSON.parse(c.before), after: JSON.parse(c.after) }])
    );
    yield {
      run: recordOf(s, r.id, true)!,
      acceptedAt: r.acceptedAt,
      ...(r.setupName ? { setupName: r.setupName } : {}),
      ...(r.conditions ? { conditions: r.conditions } : {}),
      ...(Object.keys(changes).length ? { changes } : {})
    };
  }
}
const checkpointsOf = (s: Store): { wall: number; snapshot: SF.RallyHallSnapshot }[] =>
  s
    .statement('SELECT wall,json FROM rally_checkpoints ORDER BY wall')
    .all()
    .map(r => ({ wall: r.wall, snapshot: JSON.parse(r.json) }));
// Adds the events of a file that was checked, inside a transaction. An event that is here already stays; its runs that are missing here, or further on in
// the file, are taken over, with the cars they need (complete). left: the runs that do not fit what is here. counts: the cars whose lap counters these runs add to.
function addEvents(
  s: WorkingStore,
  all: readonly SF.RallyBundleEvent[],
  counts: (carId: string) => boolean = () => true
): { events: number; runs: number; kept: number; left: number } {
  const was = counted;
  counted = counts;
  try {
    return addAll(s, all);
  } finally {
    counted = was;
  }
}
const sameCar = (a: SF.RallyEntry, b: SF.RallyEntry) => a.driverId === b.driverId || a.carId === b.carId || (!!str(a.driverName) && a.driverName === b.driverName); // prettier-ignore
/**
 * A rally that is here and in a file: what its runs need of the file's event. A rally that has not started here is taken over as it was driven. Else the cars
 * that are missing here are added (a late entry that was never saved, or one of another computer), and the stages that were driven; what is here stays.
 */
function complete(s: WorkingStore, e: StoredEvent, x: SF.RallyBundleEvent): StoredEvent {
  const has = Records().hasStarted,
    file = x.event;
  if (e.context === 'event' && !has(e.event) && has(file) && !s.statement('SELECT 1 FROM rally_runs WHERE eventId=? LIMIT 1').get(e.id)) {
    const next = { ...e, event: file, rulebook: x.rulebook ?? null };
    putEvent(s, next);
    return next;
  }
  const event = structuredClone(e.event),
    stored = auditOf(s, e.id),
    known = new Set(stored.map(auditKey)),
    last = (list: readonly SF.RallyAuditEntry[]) => list.reduce((n, a) => Math.max(n, a.wall), -Infinity),
    ahead = last((x.audit || []).filter(a => !known.has(auditKey(a)))) > last(stored),
    drove = new Set(x.runs.map(r => r.run.entryId)),
    cars = file.entries.filter(f => !event.entries.some(o => o.entryId === f.entryId) && (ahead || drove.has(f.entryId))),
    stages = file.stages.filter(f => !event.stages.some(o => o.stage === f.stage) && x.runs.some(r => r.run.stage === f.stage));
  if (!cars.length && !stages.length) return e;
  for (const f of cars) {
    const group = event.groups.find(g => g.id === f.groupId),
      taken = event.entries.some(o => o.no === f.no);
    event.entries.push({ ...f, groupId: group ? f.groupId : null, no: taken ? Math.max(...event.entries.map(o => o.no)) + 1 : f.no });
    if (group && !group.driverIds.includes(f.driverId)) group.driverIds.push(f.driverId);
    const cls = file.classes.find(c => c.id === f.classId);
    if (cls && !event.classes.some(c => c.id === cls.id)) event.classes.push(cls);
  }
  event.stages = [...event.stages, ...stages].sort((a, b) => a.stage - b.stage);
  const next = { ...e, event };
  putEvent(s, next);
  return next;
}
function addAll(s: WorkingStore, all: readonly SF.RallyBundleEvent[]) {
  const n = { events: 0, runs: 0, kept: 0, left: 0 };
  for (const x of all) {
    let e = eventOf(s, x.event.id) || (x.context === 'event' ? adopt(s, x.event.id) : null);
    if (e) {
      e = complete(s, e, x);
      const there = new Set(e.event.entries.map(o => o.entryId));
      if (x.service?.length && !serviceOf(s, e.id).length) putService(s, e.id, x.service.filter(r => there.has(r.entryId))); // prettier-ignore
    } else {
      e = { id: x.event.id, context: x.context, event: x.event, rulebook: x.rulebook ?? null };
      putEvent(s, e);
      if (x.service) putService(s, e.id, x.service);
      n.events++;
    }
    for (const r of x.runs) {
      const old = recordOf(s, rowId(e.id, r.run.runId), true),
        mine = e.event.entries.find(o => o.entryId === r.run.entryId),
        its = x.event.entries.find(o => o.entryId === r.run.entryId);
      // (two computers that each gave this place to another car)
      if (mine && its && !sameCar(mine, its)) {
        n.left++;
        continue;
      }
      try {
        if (old && same(old, engine('corrections').refresh(structuredClone(r.run), stageCfg(e, r.run.stage)))) n.kept++;
        else {
          if (old) mustGrow(old, r.run);
          putRun(s, e, r, x.audit);
          n.runs++;
        }
      } catch (error: unknown) {
        // (what is here is further on; or it is another result, or this run does not fit: that one is left out, the others come in)
        const { code } = error as { code?: string };
        if (code !== 'RALLY_STALE' && code !== 'RALLY_INVALID') throw error;
        if (old && !Records().behind(r.run, old)) n.kept++;
        else n.left++;
      }
    }
    addAudit(s, e.id, x.audit || []);
    derive(s, e.id);
  }
  return n;
}
/** the extra checks of a backup (sqlite-bulk.ts verify): SQLite has checked its pages and the links between the tables already */
function verify(s: Store) {
  if (!has(s)) return;
  for (const [table, columns] of Object.entries({
    rally_events: ['event', 'rulebook', 'summary'],
    rally_runs: ['json', 'result'],
    rally_attempts: ['json'],
    rally_crossings: ['json'],
    rally_corrections: ['json', 'before', 'after'],
    rally_audit: ['json'],
    rally_service: ['json'],
    rally_checkpoints: ['json']
  }))
    for (const c of columns)
      if (s.statement(`SELECT 1 FROM ${table} WHERE ${c} IS NOT NULL AND NOT json_valid(${c}) LIMIT 1`).get())
        throw Error('Snapshot rally data is damaged: ' + table + '.' + c);
}
/** the command id of a save: the same key is the same command, so a retry gives the first answer */
const commandId = (type: string, key: string) =>
  type + ':' + (/^[\x21-\x7e]{1,120}$/.test(key) ? key : crypto.createHash('sha256').update(key).digest('hex'));

module.exports = {
  FORMAT,
  TABLES,
  has,
  check,
  upgrade,
  commands,
  commandId,
  checkpointSave,
  putCheckpoint,
  read,
  follow,
  carDriven,
  forget,
  mergeDrivers,
  eventIds,
  fileEvent,
  fileRuns,
  checkpointsOf,
  addEvents,
  verify
};
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
