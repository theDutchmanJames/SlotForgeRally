// The storage of Hall Control (SlotForge Rally): the one file that talks to the app's rally storage. Hall Control saves an accepted run, the event and
// every line of the audit trail through a HallStore, and keeps a checkpoint of the whole hall in it. Three of them: `app` on the calls of the preload
// script (CALLS: the only place their names are written), `local` in the database of this window when that storage is not there (the JSON database), `memory` for the tests.
const HallStoreLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const S: typeof RallyStageLib = typeof module !== 'undefined' ? require!('../rally/stage.js') : root.RallyStage;
  const K: typeof RallyCorrectionsLib = typeof module !== 'undefined' ? require!('../rally/corrections.js') : root.RallyCorrections;
  const Rec: typeof RallyRecordsLib = typeof module !== 'undefined' ? require!('../rallyrecords.js') : root.RallyRecords;
  // the functions of `api` (preload.js: IPC rally:event-save, rally:run-save, …)
  const CALLS = {
    saveEvent: 'rallyEventSave',
    saveRun: 'rallyRunSave',
    saveCorrection: 'rallyCorrectionAdd',
    saveCheckpoint: 'rallyCheckpointSave',
    loadCheckpoint: 'rallyCheckpointLoad',
    clearCheckpoint: 'rallyCheckpointClear',
    rescue: 'rallyRescue',
    records: 'rallyRecords',
    events: 'rallyEvents',
    event: 'rallyEvent',
    runs: 'rallyStandingsInput',
    status: 'rallyStatus'
  } as const;

  type Api = Record<string, ((...args: any[]) => Promise<any>) | undefined>; // any: the calls of the preload script, by name
  const canApp = (api: Api | null | undefined) => !!api && Object.values(CALLS).every(name => typeof api[name] === 'function');
  function app(api: Api): SF.HallStore {
    // (a write answers { ok, ... } and never throws)
    async function write(k: keyof typeof CALLS, value: unknown) {
      const r = await api[CALLS[k]]!(value);
      if (!r?.ok) throw Object.assign(new Error(r?.error || 'It was not saved.'), { code: r?.code, retry: r?.retry !== false });
    }
    return {
      kind: 'app',
      saveEvent: save => write('saveEvent', save),
      saveRun: save => write('saveRun', save),
      saveCorrection: save => write('saveCorrection', save),
      async events() {
        const rows: SF.RallyEventRow[] = await api[CALLS.events]!({ context: 'event' });
        return rows
          .filter(r => r.state !== 'final')
          .sort((a, b) => b.updatedAt - a.updatedAt)
          .map(r => ({ eventId: r.eventId, name: r.name, date: r.date, state: r.state, runsDone: r.summary?.runsDone || 0 }));
      },
      async loadEvent(eventId) {
        const e: SF.RallyEventRead | null = await api[CALLS.event]!(eventId),
          x: SF.RallyStandingsInput | null = e && (await api[CALLS.runs]!(eventId, { raw: true }));
        return e && x ? opened(e.event, e.rulebook, x.runs, e.audit, e.seq) : null;
      },
      saveCheckpoint: snapshot => write('saveCheckpoint', snapshot),
      loadCheckpoint: async eventId => (await api[CALLS.loadCheckpoint]!(eventId)) || null,
      clearCheckpoint: eventId => write('clearCheckpoint', eventId),
      async rescue(what) {
        const r = await api[CALLS.rescue]!({ ...what, runs: what.runs.map(run => ({ run })) });
        if (!r?.saved) throw new Error(r?.error || 'The results could not be put in a file.');
        return r.path || '';
      },
      // the times to beat are the ones from before this rally: its own records are left out, and what they broke is read instead
      records: async (event, rulebook) => {
        const rows: SF.RallyRecordRow[] = await api[CALLS.records]!({ history: true });
        return recordsOf(event, rows.filter(r => r.eventId !== event.id).map(r => ({ ...r, current: true })), rulebook); // prettier-ignore
      }
    };
  }
  // a hall that was not running: every desk is free
  const opened = (event: SF.RallyEvent, rulebook: unknown, runs: SF.RallyRunRecord[], audit: SF.RallyAuditEntry[], seq: number): SF.RallyHallSnapshot => ({ v: 1, context: 'event', event, rulebook, runs, audit, seq, nowUs: 0, wallAt0: 0, desks: [], firstCall: {}, toldLate: [], freeGroup: {}, realRun: [] }); // prettier-ignore
  // (these stores add a correction to a run and nothing else: what it makes of the run, an accept for one, is worked out when the event is read)
  const upToDate = (event: SF.RallyEvent, rulebook: unknown, runs: SF.RallyRunRecord[]) =>
    runs.map(r => K.refresh(structuredClone(r), S.cfgFor(event.stages.find(x => x.stage === r.stage) || { stage: r.stage }, rulebook, event.overrides))); // prettier-ignore
  // the rows of the Record Book as the desks read them: only the ones of tonight's stages, run in the same way (type, laps, start, length)
  // (rulebook: the one of the rally; it can change the start type or the laps of a stage, and with them which times can be compared)
  function recordsOf(event: SF.RallyEvent, rows: readonly any[], rulebook?: unknown): SF.HallRecords {
    // any: SF.RallyRecordRow of the storage
    const out: SF.HallRecords = {};
    for (const s of event.stages) {
      const c = S.cfgFor(s, rulebook, event.overrides),
        variant = Rec.variantOf(c),
        lapM = c.stage.lengthM * (c.stage.type === 'crossover' && c.stage.crossoverMode === 'double' ? 2 : 1),
        fits = (r: { lapM?: number | null }) => !r.lapM || !lapM || Math.abs(r.lapM - lapM) < 0.0015,
        list = rows
          .filter(r => r.stageId === s.id && r.variant === variant && r.current !== false && fits(r))
          .filter(
            (r, _, all) =>
              !all.some(
                x =>
                  x !== r && (x.classId || '') === (r.classId || '') && (x.us < r.us || (x.us === r.us && all.indexOf(x) < all.indexOf(r)))
              )
          );
      if (list.length) out[s.stage] = list.map(r => ({ us: r.us, classId: r.classId || null, name: r.driverName, car: r.carName, no: event.entries.find(e => e.driverId === r.driverId && e.carId === r.carId)?.no, date: new Date(r.wall).toLocaleDateString('sv-SE') })); // prettier-ignore
    }
    return out;
  }

  const seqOf = (audit: readonly SF.RallyAuditEntry[]) => Math.max(0, ...audit.map(a => Number(a.id.slice(1)) || 0));

  // in memory; `fail` makes a save fail (tests), `records` are the ones it gives
  function memory(more: { records?: SF.HallRecords; fail?: (what: 'event' | 'run' | 'checkpoint') => boolean | 'refused' } = {}) {
    const kept = { events: {} as Record<string, SF.HallEventSave>, runs: {} as Record<string, SF.RallyRunRecord>, audit: {} as Record<string, SF.RallyAuditEntry>, corrected: [] as string[] }, // prettier-ignore
      rescued: Parameters<SF.HallStore['rescue']>[0][] = [];
    let check: string | null = null;
    const may = (what: 'event' | 'run' | 'checkpoint') => {
      const no = more.fail?.(what);
      if (no) throw Object.assign(new Error('The disk is full.'), { retry: no !== 'refused' });
    };
    const lines = (list: readonly SF.RallyAuditEntry[]) => {
      for (const a of list) kept.audit[a.id] = structuredClone(a);
    };
    const store: SF.HallStore = {
      kind: 'memory',
      async saveEvent(save) {
        may('event');
        kept.events[save.event.id] = structuredClone(save);
        lines(save.audit);
      },
      async saveRun(save) {
        may('run');
        if (!kept.events[save.eventId]) throw Object.assign(new Error('This event is not saved yet.'), { retry: false });
        kept.runs[save.run.runId] = structuredClone(save.run);
        lines(save.audit);
      },
      async saveCorrection(save) {
        may('run');
        const run = kept.runs[save.runId];
        if (!run || save.correction.id !== `${save.runId}#${run.corrections.length + 1}`) throw Object.assign(new Error('Its corrections do not follow each other.'), { retry: false }); // prettier-ignore
        run.corrections.push(structuredClone(save.correction));
        const undone = run.corrections.find(c => c.id === save.correction.undoes);
        if (undone) undone.undoneBy = save.correction.id;
        kept.corrected.push(save.runId);
        lines(save.audit);
      },
      events: async () => Object.values(kept.events).filter(x => x.event?.state !== 'final').map(x => ({ eventId: x.event.id, name: x.event.name, date: x.event.date, state: x.event.state, runsDone: Object.keys(kept.runs).length })), // prettier-ignore
      async loadEvent(id) {
        const x = kept.events[id];
        return x ? structuredClone(opened(x.event, x.rulebook, upToDate(x.event, x.rulebook, Object.values(kept.runs)), Object.values(kept.audit), seqOf(Object.values(kept.audit)))) : null; // prettier-ignore
      },
      async saveCheckpoint(snapshot) {
        may('checkpoint');
        check = JSON.stringify({ eventId: snapshot.event.id, wall: snapshot.wallAt0 + snapshot.nowUs / 1000, snapshot });
      },
      async loadCheckpoint(eventId) {
        const c = check ? JSON.parse(check) : null;
        return c && (!eventId || c.eventId === eventId) ? c : null;
      },
      async clearCheckpoint() {
        check = null;
      },
      async rescue(what) {
        // (the same key: the same file, written again)
        const at = rescued.findIndex(x => what.key && x.key === what.key);
        rescued.splice(at < 0 ? rescued.length : at, 1, structuredClone(what));
        return 'rescued.json';
      },
      records: async () => more.records || {}
    };
    return { ...store, kept, rescued };
  }

  // In the database of this window (IndexedDB: what is written there survives a crash of the app), one key per record.
  type Box = {
    get(key: string): Promise<any>;
    put(key: string, v: unknown): Promise<void>;
    remove(key: string): Promise<void>;
    all(prefix: string): Promise<any[]>;
  }; // prettier-ignore -- any: the records as they were put in
  function box(idb: IDBFactory): Box {
    let db: Promise<IDBDatabase> | null = null;
    const ask = <V>(r: IDBRequest<V>) =>
      new Promise<V>((ok, no) => {
        r.onsuccess = () => ok(r.result);
        r.onerror = () => no(r.error);
      });
    const open = () =>
      (db ??= (() => {
        const r = idb.open('sf-hall', 1);
        r.onupgradeneeded = () => void r.result.createObjectStore('kept');
        return ask(r);
      })());
    const table = async (mode: IDBTransactionMode) => (await open()).transaction('kept', mode).objectStore('kept');
    const write = async (job: (t: IDBObjectStore) => void) => {
      const t = await table('readwrite');
      job(t);
      await new Promise<void>((ok, no) => {
        t.transaction.oncomplete = () => ok();
        t.transaction.onerror = t.transaction.onabort = () => no(t.transaction.error);
      });
    };
    return {
      get: async key => ask((await table('readonly')).get(key)),
      put: (key, v) => write(t => t.put(v, key)),
      remove: key => write(t => t.delete(key)),
      all: async prefix => ask((await table('readonly')).getAll(IDBKeyRange.bound(prefix, prefix + '\uffff')))
    };
  }
  function local(b: Box): SF.HallStore & { all: Box['all'] } {
    const lines = async (eventId: string, list: readonly SF.RallyAuditEntry[]) => {
      for (const a of list) await b.put(`audit:${eventId}|${a.id}`, a);
    };
    return {
      kind: 'local',
      all: b.all,
      async saveEvent(save) {
        await b.put(`event:${save.event.id}`, { event: save.event, rulebook: save.rulebook });
        await lines(save.event.id, save.audit);
      },
      async saveRun(save) {
        await b.put(`run:${save.eventId}|${save.run.runId}`, save.run);
        await lines(save.eventId, save.audit);
      },
      async saveCorrection(save) {
        const key = `run:${save.eventId}|${save.runId}`,
          run: SF.RallyRunRecord = await b.get(key),
          undone = run.corrections.find(c => c.id === save.correction.undoes);
        if (!run.corrections.some(c => c.id === save.correction.id)) run.corrections.push(save.correction);
        if (undone) undone.undoneBy = save.correction.id;
        await b.put(key, run);
        await lines(save.eventId, save.audit);
      },
      events: async () => (await b.all('event:')).map(x => x.event as SF.RallyEvent).filter(e => e.state !== 'final').map(e => ({ eventId: e.id, name: e.name, date: e.date, state: e.state, runsDone: 0 })), // prettier-ignore
      async loadEvent(id) {
        const x = await b.get('event:' + id),
          audit = await b.all(`audit:${id}|`);
        audit.sort((p, q) => Number(p.id.slice(1)) - Number(q.id.slice(1)));
        return x ? opened(x.event, x.rulebook, upToDate(x.event, x.rulebook, await b.all(`run:${id}|`)), audit, seqOf(audit)) : null;
      },
      saveCheckpoint: snapshot => b.put('checkpoint', { eventId: snapshot.event.id, wall: Date.now(), snapshot }),
      async loadCheckpoint(eventId) {
        const c = (await b.get('checkpoint')) || null;
        return c && (!eventId || c.eventId === eventId) ? c : null;
      },
      clearCheckpoint: () => b.remove('checkpoint'),
      async rescue(what) {
        await b.put('rescued', what);
        return '';
      },
      records: async () => ({})
    };
  }
  // The store of this app: the rally storage. `why`: what to do when it is not there (the old JSON database); the results are in this window's own
  // database then.
  async function choose(api: Api | null | undefined, idb?: IDBFactory | null): Promise<{ store: SF.HallStore; why: string }> {
    let why = '';
    if (canApp(api)) {
      const s: { available: boolean; message: string } = await api![CALLS.status]!();
      if (s.available) return { store: app(api!), why };
      why = s.message;
    }
    return { store: idb ? local(box(idb)) : memory(), why };
  }

  const api = { CALLS, app, canApp, recordsOf, memory, box, local, choose };
  root.HallStore = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var HallStore: typeof HallStoreLib;
