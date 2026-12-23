// A static page (a report, a result card) drawn in a hidden window of its own and turned into a PDF or a picture. Used by main.ts for pdf:export and png:export.
// The window runs no script and loads nothing but its own temporary file and inline data (main.ts gives that filter).
// Loading such a page takes many seconds on a busy computer (12.6 s measured), and 1 of 380 was not there after 20 s. A window that is closed or an app that ends meanwhile gives ERR_FAILED (-2). So a
// page has a limit, gets a new window when it did not load, and after three the person reads what to do. While the app closes there is no new try.
'use strict';
import type { BrowserWindow, BrowserWindowConstructorOptions, OnBeforeRequestListenerDetails, CallbackResponse } from 'electron';
const fs: typeof import('node:fs') = require('node:fs'),
  path: typeof import('node:path') = require('node:path');
const LOAD_MS = [20000, 60000, 60000],
  DRAW_MS = 120000; // (a report of a long rally has many pages)
interface Setup {
  open: (o: BrowserWindowConstructorOptions) => BrowserWindow;
  temp: () => string;
  guard: (win: BrowserWindow) => void;
  /** the files that a page may load, and the filter that looks in it */
  files: Set<string>;
  filter: (d: OnBeforeRequestListenerDetails, done: (r: CallbackResponse) => void) => void;
  /** the app is closing: no new try */
  closing: () => boolean;
  /** how long each try may take to load */
  loadMs?: readonly number[];
  drawMs?: number;
}
interface Page {
  html: string;
  /** what the person called it: "The PDF", "The picture" */
  what: string;
  prefix: string;
  window: BrowserWindowConstructorOptions;
  draw: (win: BrowserWindow) => Promise<Buffer>;
}
const SAFE = { sandbox: true, javascript: false, contextIsolation: true, nodeIntegration: false, webviewTag: false };
/** the answer of a job, or an error when it takes too long */
function within<T>(job: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, no) => (timer = setTimeout(() => no(Error('too slow')), ms)));
  return Promise.race([job, late]).finally(() => clearTimeout(timer));
}
function createPrintPages(s: Setup) {
  const filtered = new WeakSet<object>();
  async function once(p: Page, loadMs: number): Promise<{ loaded: boolean; bytes?: Buffer; why?: unknown }> {
    const file = path.join(s.temp(), `${p.prefix}-${require('node:crypto').randomUUID()}.html`),
      key = path.resolve(file).toLowerCase();
    let win: BrowserWindow | null = null,
      loaded = false;
    try {
      fs.writeFileSync(file, p.html);
      s.files.add(key);
      win = s.open({ show: false, ...p.window, webPreferences: { ...p.window.webPreferences, ...SAFE } });
      s.guard(win);
      const session = win.webContents.session;
      if (!filtered.has(session)) {
        session.webRequest.onBeforeRequest(s.filter);
        filtered.add(session);
      }
      await within(win.loadFile(file), loadMs);
      loaded = true;
      return { loaded, bytes: await within(p.draw(win), s.drawMs ?? DRAW_MS) };
    } catch (why) {
      return { loaded, why };
    } finally {
      if (win && !win.isDestroyed()) win.destroy();
      s.files.delete(key);
      fs.rmSync(file, { force: true });
    }
  }
  /** the PDF or the picture of the page */
  return async function make(p: Page): Promise<Buffer> {
    let why: unknown;
    for (const ms of s.loadMs ?? LOAD_MS) {
      const r = await once(p, ms);
      if (r.bytes) return r.bytes;
      why = r.why;
      if (!r.loaded) console.warn(`${p.what}: the page did not load (${String((why as Error)?.message)}).`);
      if (r.loaded || s.closing()) break; // (it was there, and could not be drawn: the same page fails again)
    }
    console.error(`${p.what} could not be made:`, why);
    throw Error(`this computer did not get the page ready. Nothing was saved. Try again; if it stays, restart SlotForge Rally.`);
  };
}
/** writes what was made; a file that another program holds is said in words */
function save(write: () => void, file: string): void {
  try {
    write();
  } catch (e: unknown) {
    const code = String((e as NodeJS.ErrnoException).code);
    if (['EBUSY', 'EPERM', 'EACCES'].includes(code))
      throw Error(
        `${path.basename(file)} is open in another program, or nothing may be saved in this folder. Close it, or choose another name.`
      );
    if (code === 'ENOSPC') throw Error('the disk is full.');
    throw e;
  }
}
module.exports = { createPrintPages, save };
export type { Setup, Page };
