'use strict';
// The rally results as they come in from a window, a file or the hall: everything is checked here before the storage (sqlite-rally.ts) uses it. The engine
// (renderer/rally/) works with what passes, so the checks are about the shape: what the results mean is the engine's business. Pure: no database.
const FORMAT = 1;
const LIMITS = { entries: 2000, stages: 200, attempts: 500, crossings: 20000, corrections: 2000, audit: 50000, runs: 20000 };
const STATES = ['setup', 'checkin', 'running', 'provisional', 'final'],
  CHECKIN = ['notYet', 'in', 'dns', 'wd'],
  STATUSES = ['ok', 'MT', 'DNF', 'DNS', 'NC', 'WD', 'EXC'],
  ENDS = ['finished', 'maxTime', 'dnf', 'jump', 'restarted', 'void', 'aborted', 'open'],
  KINDS = ['accept', 'editTime', 'typeTime', 'penalty', 'bonus', 'removePenalty', 'setStatus', 'void', 'restore', 'recalculate', 'undo'],
  // (these change nothing about the time by themselves, or undo with the reason of what they undo)
  NO_REASON = ['accept', 'recalculate', 'undo'],
  ROLE = /^(?:start|finish|lap|marshal|next|split[1-9])$/;

/** an error the storage tells the page with a code (types/renderer/rally-store.d.ts RallyErrorCode) */
const fail = (code: SF.RallyErrorCode, text: string) => Object.assign(Error(text), { code });
const invalid = (what: string) => fail('RALLY_INVALID', `The rally data cannot be saved: ${what}.`);
const NEEDS_SQLITE =
  'Rally results need the SQLite database, and the app opened an old one-file database: no rally result is saved here. Make a backup under App Settings > Backups and storage. A new installation starts with the right database and can restore that backup.';

type Obj = Record<string, any>; // any: untrusted data, checked field by field here
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const obj = (v: unknown, what: string): Obj => {
  if (!isObj(v)) throw invalid(`${what} is missing or damaged`);
  return v;
};
const list = (v: unknown, what: string, max: number): any[] => {
  // any: a list of untrusted data
  if (!Array.isArray(v)) throw invalid(`${what} is not a list`);
  if (v.length > max) throw invalid(`${what} has more than ${max} items`);
  return v;
};
// ids are part of the storage keys ("event/run"), so no slash, spaces around it or control characters
const ID = /^[^\s/\u0000-\u001f\u007f](?:[^/\u0000-\u001f\u007f]{0,118}[^\s/\u0000-\u001f\u007f])?$/; // eslint-disable-line no-control-regex
const id = (v: unknown, what: string): string => {
  if (typeof v !== 'string' || !ID.test(v)) throw invalid(`${what} is not valid`);
  return v;
};
const text = (v: unknown, what: string, max = 1000): string => {
  if (typeof v !== 'string' || v.length > max) throw invalid(`${what} is not a text of at most ${max} characters`);
  return v;
};
const optText = (v: unknown, what: string, max = 1000) => (v === undefined || v === null ? '' : text(v, what, max));
const num = (v: unknown, what: string): number => {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw invalid(`${what} is not a number`);
  return v;
};
const whole = (v: unknown, what: string, min: number, max = Number.MAX_SAFE_INTEGER): number => {
  if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < min || v > max) throw invalid(`${what} is not valid`);
  return v;
};
const oneOf = (v: unknown, of: readonly string[], what: string) => {
  if (typeof v !== 'string' || !of.includes(v)) throw invalid(`${what} is not known`);
  return v;
};
const unique = (ids: unknown[], what: string) => {
  if (new Set(ids).size !== ids.length) throw invalid(`${what} is there twice`);
};
/** plain JSON of its own: nothing of the sender's object is kept, and what JSON cannot hold is gone */
const json = <T>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)));

function saveKey(v: unknown): string {
  if (typeof v !== 'string' || !v.trim() || v.length > 160) throw invalid('the save key is not valid');
  return v;
}
const context = (v: unknown): SF.RallyContext =>
  v === undefined ? 'event' : (oneOf(v, ['event', 'practice'], 'the kind of session') as SF.RallyContext);

// an event as the engine has it (RallyEvent.create fills everything in)
function event(v: unknown): SF.RallyEvent {
  const e = obj(v, 'the event');
  id(e.id, 'the id of the event');
  text(e.name, 'the name of the event', 300);
  text(e.date, 'the date of the event', 40);
  oneOf(e.state, STATES, 'the state of the event');
  const stages = list(e.stages, 'the stages', LIMITS.stages);
  for (const s of stages) {
    whole(obj(s, 'a stage').stage, 'the number of a stage', 1, 999);
    id(s.id, 'the id of a stage');
    text(s.name, 'the name of a stage', 300);
  }
  unique(stages.map(s => s.stage), 'a stage number'); // prettier-ignore
  for (const c of list(e.classes, 'the classes', 500)) id(obj(c, 'a class').id, 'the id of a class');
  const entries = list(e.entries, 'the entries', LIMITS.entries);
  for (const x of entries) {
    if (id(obj(x, 'an entry').entryId, 'the id of an entry').length > 100) throw invalid('the id of an entry is too long');
    num(x.no, 'a car number');
    for (const k of ['driverId', 'carId', 'classId']) text(x[k], `the ${k} of an entry`, 200);
    oneOf(x.checkIn, CHECKIN, 'the check-in of an entry');
    for (const k of ['tags', 'scrut', 'parc']) list(x[k], `the ${k} list of an entry`, 1000);
  }
  unique(entries.map(x => x.entryId), 'an entry'); // prettier-ignore
  for (const g of list(e.groups, 'the groups', 500)) list(obj(g, 'a group').driverIds, 'the drivers of a group', LIMITS.entries);
  if (e.keepTogether !== undefined)
    for (const p of list(e.keepTogether, 'the drivers that stay together', LIMITS.entries)) for (const d of list(p, 'drivers that stay together', LIMITS.entries)) text(d, 'a driver that stays with another', 200); // prettier-ignore
  for (const k of ['overrides', 'runOrders', 'weather', 'service']) obj(e[k], `the ${k} of the event`);
  for (const k of ['breaks', 'protests', 'damage']) list(e[k], `the ${k} of the event`, 10000);
  if (e.rotation !== null) list(obj(e.rotation, 'the rotation').cells, 'the slots of the rotation', 1000);
  if (e.championship !== null) id(obj(e.championship, 'the championship').id, 'the id of the championship');
  num(e.seed, 'the seed of the event');
  return e as SF.RallyEvent;
}
const rulebook = (v: unknown): unknown => (v === undefined || v === null ? null : obj(v, 'the rulebook'));

function crossing(v: unknown): SF.RallyCrossing & { line?: string } {
  const c = obj(v, 'a crossing');
  if (typeof c.role !== 'string' || !ROLE.test(c.role)) throw invalid('the role of a crossing is not known');
  num(c.tUs, 'the time of a crossing');
  text(c.source, 'the source of a crossing', 100);
  if (c.lane !== undefined && c.lane !== 1 && c.lane !== 2) throw invalid('the lane of a crossing is not known');
  if (c.line !== undefined) text(c.line, 'the line of a crossing', 500);
  return c as SF.RallyCrossing;
}
function correction(v: unknown, runId: string, nth: number): SF.RallyCorrection {
  const c = obj(v, 'a correction');
  if (c.id !== `${runId}#${nth}`) throw invalid('the corrections of a run are not in order');
  oneOf(c.kind, KINDS, 'the kind of a correction');
  text(c.by, 'who made a correction', 200);
  num(c.wall, 'the moment of a correction');
  text(c.reason, 'the reason of a correction', 2000);
  // (worked out again needs none, unless it says what a crossing was)
  if ((!NO_REASON.includes(c.kind) || (c.kind === 'recalculate' && c.value !== undefined && c.value !== null)) && !c.reason.trim())
    throw invalid('a correction has no reason');
  if (c.attempt !== null) whole(c.attempt, 'the attempt of a correction', 0);
  if (c.kind === 'undo') text(c.undoes, 'what is undone', 300);
  return c as SF.RallyCorrection;
}
// a run record of the hall that belongs to this event
function run(v: unknown, of: SF.RallyEvent): SF.RallyRunRecord {
  const r = obj(v, 'the run');
  id(r.entryId, 'the car of the run');
  whole(r.stage, 'the stage of the run', 1, 999);
  if (r.runId !== `${r.entryId}@${r.stage}`) throw invalid('the id of the run is not that of its car and stage');
  if (!of.entries.some(e => e.entryId === r.entryId)) throw invalid(`car ${r.entryId} is not in the event`);
  if (!of.stages.some(s => s.stage === r.stage)) throw invalid(`stage ${r.stage} is not in the event`);
  const attempts = list(r.attempts, 'the attempts of the run', LIMITS.attempts);
  let n = 0;
  for (const a of attempts) {
    n = whole(obj(a, 'an attempt').n, 'the number of an attempt', n + 1, 1e6);
    oneOf(a.kind, ['practice', 'timed'], 'the kind of an attempt');
    oneOf(a.end, ENDS, 'the end of an attempt');
    num(a.wall, 'the moment of an attempt');
    if (a.endWall !== undefined) num(a.endWall, 'the end of an attempt');
    list(a.notes, 'the notes of an attempt', 10000).forEach(x => obj(x, 'a note'));
    list(a.raw, 'the crossings of an attempt', LIMITS.crossings).forEach(crossing);
    if (a.timing !== undefined) obj(a.timing, 'the timing of an attempt');
  }
  list(r.corrections, 'the corrections of the run', LIMITS.corrections).forEach((c, i) => correction(c, r.runId, i + 1));
  if (r.base !== undefined) oneOf(obj(r.base, 'the result of a missed stage').status, STATUSES, 'the result of a missed stage');
  return r as SF.RallyRunRecord;
}
// the setup and the note of a run: what is not given stays as it is stored, and '' clears it
function words(o: Obj): { setupName?: string; conditions?: string } {
  const out: { setupName?: string; conditions?: string } = {};
  if (o.setupName !== undefined && o.setupName !== null) out.setupName = text(o.setupName, 'the setup', 300);
  if (o.conditions !== undefined && o.conditions !== null) out.conditions = text(o.conditions, 'the conditions');
  return out;
}
function runInput(v: unknown, of: SF.RallyEvent): SF.RallyRunInput {
  const o = obj(v, 'the run');
  return { run: run(o.run, of), ...words(o) };
}
function runInputs(v: unknown, of: SF.RallyEvent): any[] {
  // any: a run as saved, or as a file has it (RallyBundleRun)
  const all = v === undefined ? [] : list(v, 'the runs', LIMITS.runs);
  all.forEach(x => runInput(x, of));
  unique(all.map(x => x.run.runId), 'a run'); // prettier-ignore
  return all;
}
function audit(v: unknown): SF.RallyAuditEntry[] {
  const all = v === undefined ? [] : list(v, 'the audit trail', LIMITS.audit);
  for (const a of all) {
    text(obj(a, 'a line of the audit trail').id, 'the id of an audit line', 100);
    num(a.wall, 'the moment of an audit line');
    text(a.by, 'who is in an audit line', 200);
    text(a.action, 'the action of an audit line', 100);
    text(a.reason, 'the reason of an audit line', 2000);
  }
  return all;
}
function service(v: unknown, of: SF.RallyEvent): SF.RallyServiceRow[] {
  const all = list(v, 'the service stops', 100000);
  for (const s of all) {
    if (!of.entries.some(e => e.entryId === obj(s, 'a service stop').entryId))
      throw invalid('a service stop is of a car that is not in the event');
    whole(s.loop, 'the loop of a service stop', 0, 1000);
    obj(s.card, 'the card of a service stop');
    for (const k of ['minutes', 'lateMin', 'penaltySec']) if (s[k] !== undefined && s[k] !== null) num(s[k], `the ${k} of a service stop`);
  }
  unique(all.map(s => s.entryId + '/' + s.loop), 'a service stop'); // prettier-ignore
  return all;
}
// what hall.snapshot() gives
function snapshot(v: unknown): SF.RallyHallSnapshot {
  const s = obj(v, 'the state of the hall');
  if (s.v !== 1) throw invalid('the state of the hall is of another version');
  oneOf(s.context, ['event', 'practice', 'test'], 'the kind of session');
  const e = event(s.event);
  list(s.runs, 'the runs of the hall', LIMITS.runs).forEach(r => run(r, e));
  audit(s.audit);
  list(s.desks, 'the desks of the hall', 1000).forEach(d => obj(d, 'a desk'));
  for (const k of ['nowUs', 'wallAt0', 'seq']) num(s[k], `the ${k} of the hall`);
  return s as SF.RallyHallSnapshot;
}

// ---- the saves ----
function eventSave(v: unknown): SF.RallyEventSave {
  const o = obj(json(v), 'the save'),
    e = event(o.event);
  return {
    saveKey: saveKey(o.saveKey),
    context: context(o.context),
    event: e,
    rulebook: rulebook(o.rulebook),
    audit: audit(o.audit),
    runs: runInputs(o.runs, e),
    ...(o.expectedRevision === undefined ? {} : { expectedRevision: whole(o.expectedRevision, 'the revision of the event', 0) }),
    ...(o.service === undefined ? {} : { service: service(o.service, e) }),
    ...(o.checkpoint === undefined ? {} : { checkpoint: snapshot(o.checkpoint) })
  };
}
// (whether the run belongs to its event is checked in the storage, which has the event)
function runSave(v: unknown): SF.RallyRunSave {
  const o = obj(json(v), 'the save');
  return {
    saveKey: saveKey(o.saveKey),
    eventId: id(o.eventId, 'the id of the event'),
    run: obj(o.run, 'the run') as SF.RallyRunRecord,
    ...words(o),
    audit: audit(o.audit),
    ...(o.checkpoint === undefined ? {} : { checkpoint: snapshot(o.checkpoint) })
  };
}
function correctionSave(v: unknown): SF.RallyCorrectionSave {
  const o = obj(json(v), 'the correction'),
    ways = ['correction', 'input', 'undo'].filter(k => o[k] !== undefined);
  if (ways.length !== 1) throw invalid('give one correction, one input or one undo');
  const own = ways[0] !== 'correction';
  return {
    saveKey: saveKey(o.saveKey),
    eventId: id(o.eventId, 'the id of the event'),
    runId: id(o.runId, 'the id of the run'),
    audit: audit(o.audit),
    ...(ways[0] === 'correction' ? { correction: obj(o.correction, 'the correction') as SF.RallyCorrection } : {}),
    ...(ways[0] === 'input' ? { input: obj(o.input, 'the correction') as SF.RallyCorrectionInput } : {}),
    ...(ways[0] === 'undo' ? { undo: text(o.undo, 'what is undone', 300), reason: optText(o.reason, 'the reason', 2000) } : {}),
    ...(own ? { by: text(o.by, 'who makes the correction', 200), wall: num(o.wall, 'the moment of the correction') } : {}),
    ...(o.checkpoint === undefined ? {} : { checkpoint: snapshot(o.checkpoint) })
  };
}
function removal(v: unknown, ofRun: boolean): SF.RallyRemove {
  const o = obj(v, 'the request');
  return {
    saveKey: saveKey(o.saveKey),
    eventId: id(o.eventId, 'the id of the event'),
    ...(ofRun ? { runId: id(o.runId, 'the id of the run') } : {})
  };
}

// a named setup of a car gets another name, in its runs too
function setupRename(v: unknown): { saveKey: string; carId: string; from: string; to: string } {
  const o = obj(json(v), 'the setup');
  if (typeof o.from !== 'string' || !o.from || typeof o.to !== 'string' || !o.to.trim()) throw invalid('a setup needs a name');
  return {
    saveKey: saveKey(o.saveKey),
    carId: id(o.carId, 'the id of the car'),
    from: text(o.from, 'the old name of the setup', 300),
    to: text(o.to, 'the new name of the setup', 300)
  };
}

// ---- the reads ----
const badRead = () => fail('RALLY_INVALID', 'Invalid rally request.');
const READS = [
  'events',
  'event',
  'standingsInput',
  'matrixInput',
  'records',
  'bests',
  'counts',
  'progress',
  'runs',
  'run',
  'checkpoint',
  'home',
  'held'
];
function filters(v: unknown, keys: string[]): Obj {
  if (v === undefined || v === null) return {};
  if (!isObj(v) || Object.keys(v).some(k => !keys.includes(k))) throw badRead();
  const out: Obj = {};
  for (const k of keys) {
    const x = v[k];
    if (x === undefined) continue;
    if (k === 'history' || k === 'raw' || k === 'points' || k === 'top' || k === 'kept' || k === 'tries' || k === 'totals') {
      if (typeof x !== 'boolean') throw badRead();
    } else if (k === 'context') {
      if (x !== 'event' && x !== 'practice') throw badRead();
    } else if (k === 'limit') {
      if (!Number.isInteger(x) || x < 1 || x > 200) throw badRead();
    } else if (k === 'no' || k === 'stage' || k === 'fromUs' || k === 'toUs') {
      if (!Number.isSafeInteger(x) || x < 0) throw badRead();
    } else if (k === 'now' || k === 'since') {
      if (!Number.isFinite(x)) throw badRead();
    } else if (k === 'crews') {
      const name = (id: unknown) => typeof id === 'string' && id.length <= 200;
      if (!Array.isArray(x) || x.length > 1000 || !x.every(c => isObj(c) && name(c.driverId) && name(c.carId))) throw badRead();
    } else if (k === 'after') {
      if (!isObj(x) || !Number.isFinite(x.wall) || typeof x.id !== 'string' || x.id.length > 300) throw badRead();
    } else if (typeof x !== 'string' || x.length > 200) throw badRead();
    out[k] = x;
  }
  return out;
}
/** a read the page asks for: the kind and its request, checked */
function request(kind: unknown, args: unknown[]): { kind: string; id?: string; runId?: string; o: Obj } {
  if (typeof kind !== 'string' || !READS.includes(kind)) throw badRead();
  const one = (v: unknown) => {
    if (typeof v !== 'string' || !ID.test(v)) throw badRead();
    return v;
  };
  switch (kind) {
    case 'events':
      return { kind, o: filters(args[0], ['context', 'championshipId']) };
    case 'records':
      return { kind, o: filters(args[0], ['stageId', 'classId', 'history']) };
    case 'bests':
      return { kind, o: filters(args[0], ['context', 'driverId', 'carId', 'stageId', 'crews', 'top', 'kept', 'except']) };
    case 'progress':
      return { kind, o: { driverId: one((args[0] as Obj | undefined)?.driverId) } };
    case 'counts':
      return { kind, o: filters(args[0], []) };
    case 'runs':
      return {
        kind,
        o: filters(args[0], [
          'context',
          'driverId',
          'carId',
          'stageId',
          'no',
          'stage',
          'fromUs',
          'toUs',
          'limit',
          'after',
          'points',
          'tries',
          'totals'
        ])
      };
    case 'home':
      return { kind, o: filters(args[0], ['now']) };
    case 'held':
      return { kind, o: filters(args[0], ['since']) };
    case 'checkpoint':
      return { kind, ...(args[0] === undefined || args[0] === null ? {} : { id: one(args[0]) }), o: {} };
    case 'standingsInput':
      return { kind, id: one(args[0]), o: filters(args[1], ['raw']) };
    case 'run':
      return { kind, id: one(args[0]), runId: one(args[1]), o: {} };
    default:
      return { kind, id: one(args[0]), o: {} };
  }
}

module.exports = {
  FORMAT,
  NEEDS_SQLITE,
  READS,
  fail,
  invalid,
  isObj,
  json,
  id,
  saveKey,
  context,
  event,
  rulebook,
  run,
  runInput,
  runInputs,
  correction,
  audit,
  service,
  snapshot,
  eventSave,
  runSave,
  correctionSave,
  removal,
  setupRename,
  request
};
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
