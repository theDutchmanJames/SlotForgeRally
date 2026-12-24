'use strict';
// The rally storage for the windows: the channels rally:* of preload.js. Writes come from the main window only and answer { ok, ... } instead of throwing,
// so the hall can go on, try again or rescue the results to a file. Rally results need SQLite: on the old JSON database every channel says so.
const fs = require('node:fs'),
  path = require('node:path');
const Read = require('./rally-read'),
  Rally = require('./sqlite-rally');
interface RallyRuntime {
  client: { request(operation: string, ...args: unknown[]): Promise<unknown>; receipt(id: string): Promise<unknown> };
  records: { queue<T>(fn: () => T | PromiseLike<T>): Promise<T> };
}
const CODES = ['RALLY_NEEDS_SQLITE', 'RALLY_INVALID', 'RALLY_NO_EVENT', 'RALLY_NO_RUN', 'RALLY_LOCKED', 'RALLY_STALE', 'RALLY_CONFLICT'];

/** the reads and writes on an open database; without one (JSON storage) every one of them refuses */
function service(runtime: RallyRuntime | null | undefined) {
  const no = (error: unknown): SF.RallySaved<never> => {
    const { code, message } = error as { code?: string; message?: string },
      known = !!code && CODES.includes(code);
    return { ok: false, error: String(message || error), code: known ? (code as SF.RallyErrorCode) : 'RALLY_STORAGE', retry: !known };
  };
  const needs = () => {
    if (!runtime) throw Read.fail('RALLY_NEEDS_SQLITE', Read.NEEDS_SQLITE);
    return runtime;
  };
  // one save = one storage command with an id of its save key: a retry gives the answer of the save that went through
  async function write(type: string, key: 'save' | 'remove', value: unknown): Promise<unknown> {
    try {
      const { client, records } = needs(),
        o = Read.json(value),
        id = Rally.commandId(type, Read.saveKey(o?.saveKey));
      const send = () => client.request('command', { id, type, [key]: o });
      return {
        ok: true,
        ...((await records.queue(async () => {
          try {
            return await send();
          } catch (error: unknown) {
            const { code } = error as { code?: string };
            if (code === 'COMMAND_REUSED')
              throw Read.fail('RALLY_CONFLICT', 'This save key was used before for another save. Nothing was saved: use a new key.');
            if (code && CODES.includes(code)) throw error;
            // (the database worker stopped or did not answer in time: whether it was saved is asked, and if not it is tried once more)
            const done = await client.receipt(id);
            return done || (await send());
          }
        })) as object)
      };
    } catch (error: unknown) {
      return no(error);
    }
  }
  async function checkpoint(eventId: string | null, value: unknown): Promise<unknown> {
    try {
      const { client, records } = needs(),
        o = value === null ? null : Read.json(value);
      return { ok: true, ...((await records.queue(() => client.request('rallyCheckpoint', eventId, o))) as object) };
    } catch (error: unknown) {
      return no(error);
    }
  }
  const read = async (kind: string, ...args: unknown[]) => needs().client.request('rallyRead', kind, args);
  return { write, checkpoint, read, status: () => ({ available: !!runtime, message: runtime ? '' : Read.NEEDS_SQLITE }) };
}

function register({
  ipcMain,
  getMain,
  getRuntime,
  guard,
  documents,
  showFile,
  appVersion
}: {
  ipcMain: import('electron').IpcMain;
  getMain: () => import('electron').BrowserWindow | null | undefined;
  /** the open SQLite storage (sqlite-runtime.ts), or nothing on the JSON database */
  getRuntime: () => RallyRuntime | null | undefined;
  /** the rally that is open (rally-guard.ts): it is not deleted */
  guard?: { isEvent(id: unknown): boolean; refusal(what: string): string };
  documents: () => string;
  showFile: (file: string) => void;
  appVersion: string;
}) {
  const rally = service(getRuntime());
  const owner = (e: import('electron').IpcMainInvokeEvent) => {
    const win = getMain();
    if (
      !win ||
      win.isDestroyed() ||
      e.sender !== win.webContents ||
      (e.senderFrame !== undefined && e.senderFrame !== win.webContents.mainFrame)
    )
      // prettier-ignore
      throw Error('Rally results are saved from the main app window.');
  };
  const handle = (name: string, fn: (...args: unknown[]) => unknown, writes = false) =>
    ipcMain.handle('rally:' + name, (e: import('electron').IpcMainInvokeEvent, ...args: unknown[]) => {
      if (writes) owner(e);
      return fn(...args);
    });
  handle('status', () => rally.status());
  handle('event-save', v => rally.write('rallyEventSave', 'save', v), true);
  handle('event-remove', v => {
    if (guard?.isEvent((v as { eventId?: unknown } | null)?.eventId))
      return { ok: false, error: guard.refusal('before you delete it'), code: 'RALLY_LOCKED', retry: false };
    return rally.write('rallyEventRemove', 'remove', v);
  }, true); // prettier-ignore
  handle('run-save', v => rally.write('rallyRunSave', 'save', v), true);
  handle('run-remove', v => rally.write('rallyRunRemove', 'remove', v), true);
  handle('setup-rename', v => rally.write('rallySetupRename', 'save', v), true);
  handle('correction-add', v => rally.write('rallyCorrectionAdd', 'save', v), true);
  handle('checkpoint-save', v => rally.checkpoint(null, v ?? {}), true);
  handle('checkpoint-clear', id => rally.checkpoint(String(id), null), true);
  handle('checkpoint-load', id => rally.read('checkpoint', id));
  handle('events', o => rally.read('events', o));
  handle('event', id => rally.read('event', id));
  handle('standings-input', (id, o) => rally.read('standingsInput', id, o));
  handle('matrix-input', id => rally.read('matrixInput', id));
  handle('records', o => rally.read('records', o));
  handle('bests', o => rally.read('bests', o));
  handle('counts', () => rally.read('counts'));
  handle('progress', o => rally.read('progress', o));
  handle('runs', o => rally.read('runs', o));
  handle('home', o => rally.read('home', o));
  handle('run', (id, runId) => rally.read('run', id, runId));
  const files = new Map<string, string>(); // the files of this run of the app, by the key of the hall
  handle('rescue', v => {
    const { key } = (v || {}) as { key?: unknown },
      again = typeof key === 'string' ? files.get(key) : undefined,
      r = rescueToFile(v, { folder: path.join(documents(), 'SlotForge Rally rescued results'), version: appVersion, ...(again ? { again } : {}) });
    if (r.saved && r.path !== again) showFile(r.path!);
    if (r.saved && typeof key === 'string' && key.length <= 160) files.set(key, r.path!);
    return r;
  }, true); // prettier-ignore
  return rally;
}

// Results that could not be saved go to an export file: Import adds them again, and what was saved after all is not added twice. again: the file that this
// hall wrote before, which gets all of it (the file as it was stays when that fails); one that somebody moved away is made anew.
function rescueToFile(
  value: unknown,
  o: { folder: string; version: string; now?: Date; again?: string }
): { saved: boolean; path?: string; importable?: boolean; error?: string } {
  // prettier-ignore
  try {
    const now = o.now || new Date(),
      { file, name, importable, error } = require('./rally-transfer').rescue(value, { version: o.version, now }),
      day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`,
      base = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Rally'; // prettier-ignore -- eslint-disable-line no-control-regex
    fs.mkdirSync(o.folder, { recursive: true });
    const Database = require('./db'),
      text = JSON.stringify(file),
      over = !!o.again && fs.existsSync(o.again),
      target = over ? o.again : Database.writeNew(o.folder, `${base} ${day}`, text);
    if (over) Database.writeAtomic(target, text);
    return { saved: true, path: target, importable, ...(error ? { error } : {}) };
  } catch (error: unknown) {
    return { saved: false, error: (error as Error).message || String(error) };
  }
}
module.exports = { register, service, rescueToFile };
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
