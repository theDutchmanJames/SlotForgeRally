'use strict';
import type { WorkingStore } from './sqlite-working.ts';
import type { SqliteStore } from './sqlite-store.ts';
// The rally results in files: the `rally` part of a backup (backup.ts), of an export (transfer.ts) and of a rescued results file. It stands beside the
// records of the database (`data`, `items`), and holds events with their runs, raw crossings, corrections and audit trail. Records are not in it: they
// are worked out again from the runs.
const Read = require('./rally-read');
const Rally = require('./sqlite-rally');
type Checked = { ok: true; events: number; runs: number; names: string[] } | { ok: false; error: string };

const count = (rally: any): number =>
  (rally && Array.isArray(rally.events) ? rally.events.length : 0) +
  (rally && Array.isArray(rally.checkpoints) ? rally.checkpoints.length : 0); // prettier-ignore -- any: parsed JSON
/** whether a file has rally results in it (damaged ones count too, so they are never passed over in silence) */
const has = (bundle: any): boolean =>
  !!bundle &&
  typeof bundle === 'object' &&
  bundle.rally !== undefined &&
  bundle.rally !== null &&
  (count(bundle.rally) > 0 || !Array.isArray(bundle.rally.events)); // prettier-ignore -- any: parsed JSON
// checks the rally part of a file; nothing is changed
function check(rally: any): Checked {
  // any: parsed JSON, checked here
  try {
    if (!Read.isObj(rally) || !Array.isArray(rally.events)) throw Error('the list of events is missing');
    if (rally.v !== Read.FORMAT) return { ok: false, error: 'The rally results in this file come from another version of the app. Update the app first.' }; // prettier-ignore
    let runs = 0;
    const ids = new Set<string>();
    for (const x of rally.events) {
      if (!Read.isObj(x)) throw Error('an event cannot be read');
      const e = Read.event(x.event);
      Read.context(x.context);
      Read.rulebook(x.rulebook);
      Read.audit(x.audit);
      if (x.service !== undefined) Read.service(x.service, e);
      runs += Read.runInputs(x.runs, e).length;
      if (ids.has(e.id)) throw Error('an event is in it twice');
      ids.add(e.id);
    }
    if (rally.checkpoints !== undefined) {
      if (!Array.isArray(rally.checkpoints)) throw Error('the running rallies cannot be read');
      for (const c of rally.checkpoints) {
        if (!Read.isObj(c) || !Number.isFinite(c.wall)) throw Error('a running rally cannot be read');
        Read.snapshot(c.snapshot);
      }
    }
    return { ok: true, events: rally.events.length, runs, names: rally.events.slice(0, 12).map((x: SF.RallyBundleEvent) => x.event.name) };
  } catch (error: unknown) {
    const why = String((error as Error).message || error).replace(/^The rally data cannot be saved: /, '').replace(/\.$/, ''); // prettier-ignore
    return { ok: false, error: `The rally results in this file are damaged (${why}).` };
  }
}

/** writes the rally part of a backup piece by piece (sqlite-bulk.ts exportLegacy): `,"rally":{...}`, or nothing when there are no results */
function writeBackup(s: SqliteStore, write: (text: string) => void, checkpoint: (stage: string) => void = () => {}) {
  if (!Rally.has(s)) return;
  const ids: string[] = Rally.eventIds(s),
    running = Rally.checkpointsOf(s);
  if (!ids.length && !running.length) return;
  write(`,"rally":{"v":${Read.FORMAT},"events":[`);
  ids.forEach((id, i) => {
    write((i ? ',' : '') + JSON.stringify(Rally.fileEvent(s, id)).slice(0, -1) + ',"runs":[');
    let first = true;
    for (const run of Rally.fileRuns(s, id)) {
      write((first ? '' : ',') + JSON.stringify(run));
      first = false;
      checkpoint('rally-run-written');
    }
    write(']}');
  });
  write('],"checkpoints":' + JSON.stringify(running) + '}');
}
/** puts the rally part of a backup in a database that was just made from it */
function restore(s: WorkingStore, rally: unknown) {
  const c = check(rally);
  if (!c.ok) throw Error(c.error);
  s.transaction(() => {
    const was = s.changed;
    s.changed = new Map<string, { entity: string; id: string }>(); // (no command runs here, and the storage notes what it touches)
    try {
      Rally.addEvents(s, (rally as SF.RallyBundle).events);
      for (const x of (rally as SF.RallyBundle).checkpoints || []) Rally.putCheckpoint(s, x.snapshot, x.wall);
    } finally {
      s.changed = was;
    }
  });
}

/** picked events with everything of them, for an export file */
function collect(s: SqliteStore, ids: unknown): SF.RallyBundle | undefined {
  if (!Array.isArray(ids) || !ids.length || !Rally.has(s)) return undefined;
  const events = [...new Set(ids)]
    .map(id => (typeof id === 'string' ? Rally.fileEvent(s, id) : null))
    .filter(Boolean)
    .map(e => ({ ...e, runs: [...Rally.fileRuns(s, e.event.id)] }));
  return events.length ? { v: Read.FORMAT, events } : undefined;
}
/** the drivers, cars, stages and classes that picked events name and that are in the database: { entity: [ids] } */
function uses(s: SqliteStore, ids: unknown): Record<string, string[]> {
  const out: Record<string, Set<string>> = {};
  const add = (entity: string, id: unknown) => {
    if (typeof id === 'string' && s.statement('SELECT 1 FROM records WHERE entity=? AND id=?').get(entity, id)) (out[entity] ||= new Set()).add(id); // prettier-ignore
  };
  if (Array.isArray(ids) && Rally.has(s))
    for (const id of ids) {
      const e: SF.RallyEvent | undefined = typeof id === 'string' ? Rally.fileEvent(s, id)?.event : undefined;
      if (!e) continue;
      e.stages.forEach(x => add('tracks', x.id));
      e.classes.forEach(x => add('raceclasses', x.id));
      e.entries.forEach(x => {
        add('drivers', x.driverId);
        add('slotcars', x.carId);
      });
    }
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, [...v]]));
}

// The items of an import get new ids (transfer.ts apply): the events follow. What did not come along keeps its id: the event has the names of everything,
// and in the database it came from the links still hold.
function remap(x: SF.RallyBundleEvent, map: Record<string, Record<string, string>>): SF.RallyBundleEvent {
  const to = (entity: string, id: string) => (map[entity] && typeof map[entity][id] === 'string' ? map[entity][id] : id),
    event = structuredClone(x.event),
    classOf = (id: string) => to('raceclasses', id);
  for (const s of event.stages) s.id = to('tracks', s.id);
  for (const c of event.classes) c.id = classOf(c.id);
  for (const e of event.entries) {
    e.driverId = to('drivers', e.driverId);
    e.carId = to('slotcars', e.carId);
    e.classId = classOf(e.classId);
  }
  for (const g of event.groups) g.driverIds = g.driverIds.map(d => to('drivers', d));
  // (a rulebook names classes as ids and as the keys of its numbers per class)
  const inRules = (v: any): any =>
    // any: a rulebook or a part of one
    Array.isArray(v)
      ? v.map(inRules)
      : Read.isObj(v)
        ? Object.fromEntries(Object.entries(v).map(([k, y]) => [classOf(k), (k === 'id' || k === 'classId') && typeof y === 'string' ? classOf(y) : inRules(y)])) // prettier-ignore
        : v;
  event.overrides = inRules(event.overrides);
  return { ...x, event, rulebook: inRules(x.rulebook) };
}
/** adds the events of an import, with the ids the other items of the file got (inside the command of the import) */
function importInto(s: WorkingStore, rally: unknown, map: Record<string, Record<string, string>>) {
  const c = check(rally);
  if (!c.ok) throw Error('Nothing was imported: ' + c.error);
  return Rally.addEvents(
    s,
    (rally as SF.RallyBundle).events.map(x => remap({ ...x, context: Read.context(x.context) }, map))
  );
}

/** the export file of results that could not be saved: Import reads it back. importable: false when even the file does not pass the checks (it is still kept) */
function rescue(
  value: unknown,
  info: { version: string; now: Date }
): { file: Record<string, unknown>; name: string; importable: boolean; error?: string } {
  const o = Read.isObj(value) ? Read.json(value) : {};
  if (!Read.isObj(o.event) || !Array.isArray(o.runs)) throw Error('There is no result to save.');
  const rally: SF.RallyBundle = {
    v: Read.FORMAT,
    events: [{ context: o.context === 'practice' ? 'practice' : 'event', event: o.event as unknown as SF.RallyEvent, rulebook: o.rulebook ?? null, ...(Array.isArray(o.audit) ? { audit: o.audit } : {}), runs: o.runs }] // prettier-ignore
  };
  const c = check(rally);
  return {
    file: {
      format: require('./transfer').FORMAT,
      fileVersion: 1,
      app: 'SlotForge Rally',
      appVersion: info.version,
      exported: info.now.toISOString(),
      items: {},
      customFields: {},
      rally
    },
    name: typeof o.event.name === 'string' ? o.event.name : 'Rally',
    importable: c.ok,
    ...(c.ok ? {} : { error: c.error })
  };
}

module.exports = { has, check, writeBackup, restore, collect, uses, importInto, rescue };
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
