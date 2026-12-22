// The storage of Hall Control (SlotForge Rally): the one file that talks to the app's rally storage. Hall Control saves an accepted run, the event and
// every line of the audit trail through a HallStore, and keeps a checkpoint of the whole hall in it. Three of them: `app` on the calls of the preload
// script (CALLS: the only place their names are written), `local` in the storage of this window while those calls are not there, `memory` for the tests.
const HallStoreLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  // the functions of `api` (preload.js) for IPC rally:run-save, rally:event-save, rally:correction-add, rally:checkpoint-*, rally:rescue, rally:records
  const CALLS = {
    saveRun: 'rallyRunSave',
    saveEvent: 'rallyEventSave',
    addCorrection: 'rallyCorrectionAdd',
    saveCheckpoint: 'rallyCheckpointSave',
    loadCheckpoint: 'rallyCheckpointLoad',
    clearCheckpoint: 'rallyCheckpointClear',
    rescue: 'rallyRescue',
    records: 'rallyRecords'
  } as const;
  const NEEDED = ['saveRun', 'saveEvent', 'addCorrection', 'saveCheckpoint', 'loadCheckpoint', 'clearCheckpoint'] as const;

  type Api = Record<string, ((...args: any[]) => Promise<any>) | undefined>; // any: the calls of the preload script, by name
  const canApp = (api: Api | null | undefined) => !!api && NEEDED.every(k => typeof api[CALLS[k]] === 'function');
  function app(api: Api): SF.HallStore {
    const call = (k: keyof typeof CALLS, ...args: unknown[]) => {
      const f = api[CALLS[k]];
      if (!f) throw new Error(`The storage has no ${CALLS[k]}.`);
      return f(...args);
    };
    return {
      kind: 'app',
      saveRun: async (eventId, run, result) => void (await call('saveRun', { eventId, key: `${eventId}|${run.runId}`, run, result })),
      saveEvent: async event => void (await call('saveEvent', event)),
      addCorrection: async (eventId, line) => void (await call('addCorrection', { eventId, line })),
      saveCheckpoint: async c => void (await call('saveCheckpoint', c)),
      loadCheckpoint: async () => (await call('loadCheckpoint')) || null,
      clearCheckpoint: async () => void (await call('clearCheckpoint')),
      rescue: async what => void (await call('rescue', what)),
      records: async event => (api[CALLS.records] ? (await call('records', event.id)) || {} : {})
    };
  }

  type Kept = { events: Record<string, SF.RallyEvent>; runs: Record<string, SF.RallyRunRecord>; audit: Record<string, SF.RallyAuditEntry> };
  const empty = (): Kept => ({ events: {}, runs: {}, audit: {} });
  // in memory; `fail` makes a save fail (tests), `records` are the ones it gives
  function memory(more: { records?: SF.HallRecords; fail?: (what: string) => boolean } = {}) {
    const kept = empty(),
      rescued: unknown[] = [];
    let check: string | null = null;
    const may = (what: string) => {
      if (more.fail?.(what)) throw new Error('The disk is full.');
    };
    const store: SF.HallStore = {
      kind: 'memory',
      async saveRun(eventId, run) {
        may('run');
        kept.runs[`${eventId}|${run.runId}`] = structuredClone(run);
      },
      async saveEvent(event) {
        may('event');
        kept.events[event.id] = structuredClone(event);
      },
      async addCorrection(eventId, line) {
        may('correction');
        kept.audit[`${eventId}|${line.id}`] = structuredClone(line);
      },
      async saveCheckpoint(c) {
        may('checkpoint');
        check = JSON.stringify(c);
      },
      loadCheckpoint: async () => (check ? JSON.parse(check) : null),
      async clearCheckpoint() {
        check = null;
      },
      async rescue(what) {
        rescued.push(structuredClone(what));
      },
      records: async () => more.records || {}
    };
    return { ...store, kept, rescued };
  }

  // In the storage of this window: one key per record, so a save stays small.
  function local(box: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>): SF.HallStore {
    const KEY = 'sf-hall:',
      put = (key: string, v: unknown) => box.setItem(KEY + key, JSON.stringify(v)),
      get = (key: string) => {
        try {
          return JSON.parse(box.getItem(KEY + key) || 'null');
        } catch {
          return null;
        }
      };
    return {
      kind: 'local',
      saveRun: async (eventId, run) => put(`run:${eventId}|${run.runId}`, run),
      saveEvent: async event => put(`event:${event.id}`, event),
      addCorrection: async (eventId, line) => put(`audit:${eventId}|${line.id}`, line),
      saveCheckpoint: async c => put('checkpoint', c),
      loadCheckpoint: async () => get('checkpoint'),
      clearCheckpoint: async () => box.removeItem(KEY + 'checkpoint'),
      rescue: async what => put('rescued', what),
      records: async () => ({})
    };
  }
  // the store of this app: the rally storage when it is there
  function pick(api: Api | null | undefined, box?: Storage | null): SF.HallStore {
    if (canApp(api)) return app(api!);
    return box ? local(box) : memory();
  }

  const api = { CALLS, app, canApp, memory, local, pick };
  root.HallStore = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var HallStore: typeof HallStoreLib;
