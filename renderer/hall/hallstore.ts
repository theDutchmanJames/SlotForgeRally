// The storage of Hall Control (SlotForge Rally): the one file that talks to the app's rally storage. Hall Control saves an accepted run, the event and
// every line of the audit trail through a HallStore, and keeps a checkpoint of the whole hall in it. Three of them: `app` on the calls of the preload
// script (CALLS: the only place their names are written), `local` in the database of this window while those calls are not there, `memory` for the tests.
const HallStoreLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const S: typeof RallyStageLib = typeof module !== 'undefined' ? require!('../rally/stage.js') : root.RallyStage;
  // the functions of `api` (preload.js: IPC rally:event-save, rally:run-save, …)
  const CALLS = {
    saveEvent: 'rallyEventSave',
    saveRun: 'rallyRunSave',
    saveCheckpoint: 'rallyCheckpointSave',
    loadCheckpoint: 'rallyCheckpointLoad',
    clearCheckpoint: 'rallyCheckpointClear',
    rescue: 'rallyRescue',
    records: 'rallyRecords'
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
      saveCheckpoint: snapshot => write('saveCheckpoint', snapshot),
      loadCheckpoint: async () => (await api[CALLS.loadCheckpoint]!()) || null,
      clearCheckpoint: eventId => write('clearCheckpoint', eventId),
      async rescue(what) {
        const r = await api[CALLS.rescue]!({ ...what, runs: what.runs.map(run => ({ run })) });
        if (!r?.saved) throw new Error(r?.error || 'The results could not be put in a file.');
        return r.path || '';
      },
      records: async event => recordsOf(event, await api[CALLS.records]!({}))
    };
  }
  // the rows of the Record Book as the desks read them: only the ones of tonight's stages, run in the same way (type, laps, start)
  function recordsOf(event: SF.RallyEvent, rows: readonly any[]): SF.HallRecords {
    // any: SF.RallyRecordRow of the storage
    const out: SF.HallRecords = {};
    for (const s of event.stages) {
      const c = S.cfgFor(s, null, event.overrides),
        variant = `${c.stage.type}/${c.stage.laps}/${c.run.startType}`,
        list = rows.filter(r => r.stageId === s.id && r.variant === variant && r.current !== false);
      if (list.length) out[s.stage] = list.map(r => ({ us: r.us, classId: r.classId || null, name: r.driverName, car: r.carName, no: event.entries.find(e => e.driverId === r.driverId && e.carId === r.carId)?.no, date: new Date(r.wall).toLocaleDateString('sv-SE') })); // prettier-ignore
    }
    return out;
  }

  // in memory; `fail` makes a save fail (tests), `records` are the ones it gives
  function memory(more: { records?: SF.HallRecords; fail?: (what: 'event' | 'run' | 'checkpoint') => boolean | 'refused' } = {}) {
    const kept = { events: {} as Record<string, SF.HallEventSave>, runs: {} as Record<string, SF.RallyRunRecord>, audit: {} as Record<string, SF.RallyAuditEntry> }, // prettier-ignore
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
      async saveCheckpoint(snapshot) {
        may('checkpoint');
        check = JSON.stringify({ eventId: snapshot.event.id, wall: snapshot.wallAt0 + snapshot.nowUs / 1000, snapshot });
      },
      loadCheckpoint: async () => (check ? JSON.parse(check) : null),
      async clearCheckpoint() {
        check = null;
      },
      async rescue(what) {
        rescued.push(structuredClone(what));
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
      saveCheckpoint: snapshot => b.put('checkpoint', { eventId: snapshot.event.id, wall: Date.now(), snapshot }),
      loadCheckpoint: async () => (await b.get('checkpoint')) || null,
      clearCheckpoint: () => b.remove('checkpoint'),
      async rescue(what) {
        await b.put('rescued', what);
        return '';
      },
      records: async () => ({})
    };
  }
  // the store of this app: the rally storage when it is there
  function pick(api: Api | null | undefined, idb?: IDBFactory | null): SF.HallStore {
    if (canApp(api)) return app(api!);
    return idb ? local(box(idb)) : memory();
  }

  const api = { CALLS, app, canApp, recordsOf, memory, box, local, pick };
  root.HallStore = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var HallStore: typeof HallStoreLib;
