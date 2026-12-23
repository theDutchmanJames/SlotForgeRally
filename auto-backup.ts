'use strict';
// Automatic backups (2.3.0): a complete backup by itself, every day or every week the app is used, into a folder of the person's choice
// (standard: Documents\SlotForge Rally backups), keeping the newest few. It makes the same backup as Import and Export > Back up
// (one .json file), so it restores the same way.
// Never during a race and never while an import or restore runs.
// What is removed: the oldest automatic backups that THIS installation made, and nothing else. The folder is shared (the installed app, a portable copy, a
// USB stick that goes from one computer to the next), so a name says nothing: every backup carries the id of the installation that made it, in the first bytes
// of the file (backup.ts, installation). A file without an id, with another id, or that cannot be read stays until a person removes it.
// The id is kept in the app's own folder, twice (auto-backup.id.json and the state file), with the computer and the folder it belongs to: a profile that was
// copied to another place gets an id of its own, and so does one that lost both files. Its earlier backups then stay as well.
// What happened last is kept in the state file (lastAt, lastPath, ok, error, bytes).
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path'),
  crypto = require('node:crypto');
const { INSTALLATION, MARK } = require('./backup');

const PREFIX = 'SlotForge-Rally-auto-',
  OWN = /^SlotForge-Rally-auto-\d{4}-\d{2}-\d{2}-\d{6}(-\d{1,3})?\.json$/, // (-2, -3…: a second backup in the same second)
  // (2.4.0, SlotForgeRestyle.md "Backup Vault") also the backups made by hand (Back up now) and the safety backups made before a restore or an
  // import: in the same folder, never removed by the app
  ANY = /^SlotForge-Rally-(auto|hand|safety)-(\d{4})-(\d{2})-(\d{2})-(\d{2})(\d{2})(\d{2})(-\d{1,3})?\.json$/,
  KINDS = ['auto', 'hand', 'safety'],
  DAY = 24 * 3600 * 1000,
  SLACK = 3600 * 1000; // (a backup made at 20:05 yesterday is due again at 19:05 today: club nights do not start at the same minute)

function config(settings: SF.Settings | null | undefined, defaultFolder: string) {
  const a = (settings && settings.autoBackup) || {},
    keep = Math.floor(Number(a.keep));
  return {
    on: a.on !== false,
    every: a.every === 'week' ? 'week' : 'day',
    keep: keep >= 1 && keep <= 60 ? keep : 7,
    folder: typeof a.folder === 'string' && path.isAbsolute(a.folder) ? a.folder : defaultFolder
  };
}
function due(cfg: ReturnType<typeof config>, lastAt: string | null | undefined, now: number) {
  if (!cfg.on) return false;
  const last = Date.parse(lastAt || '');
  if (!Number.isFinite(last) || last > now) return true;
  return now - last >= (cfg.every === 'week' ? 7 : 1) * DAY - SLACK;
}
const two = (n: number) => String(n).padStart(2, '0');
function nameOf(date: number | Date, kind = 'auto') {
  const d = new Date(date);
  return (
    `SlotForge-Rally-${KINDS.includes(kind) ? kind : 'auto'}-` +
    `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}.json`
  );
}
// a name that is not taken yet, so a failed run can remove what it made without touching an earlier backup of the same second
function freeName(folder: string, name: string) {
  const ext = '.json',
    base = name.slice(0, -ext.length);
  let n = 1,
    p = path.join(folder, name);
  while (fs.existsSync(p) && n < 999) p = path.join(folder, base + '-' + ++n + ext);
  return p;
}
// (newest first also within one second: -2 after the plain name, -10 after -9)
const order = (n: string) =>
  n.replace(
    /-(\d{6})(?:-(\d{1,3}))?(\.json)$/,
    (_m: string, t: string, k: string | undefined, e: string) => `-${t}-${String(k || 1).padStart(3, '0')}${e}`
  );
// the automatic backups in a folder, newest first
function own(folder: string) {
  let names = [];
  try {
    names = fs.readdirSync(folder);
  } catch {
    return [];
  }
  return names.filter((n: string) => OWN.test(n)).sort((a: string, b: string) => (order(a) < order(b) ? 1 : order(a) > order(b) ? -1 : 0));
}
// the installation that made a backup: '' when the file does not say so. Only the head is read (a backup can be hundreds of MB), and only the head that
// backup.ts writes counts: the same words further on in the file are data.
const HEAD = new RegExp(`^\\{"app":"${MARK}","appVersion":"[^"\\\\]*","date":"[^"\\\\]*","installation":"([0-9a-f-]{36})",`);
function madeBy(file: string): string {
  let fd: number | null = null;
  try {
    fd = fs.openSync(file, 'r');
    const b = Buffer.alloc(400),
      m = HEAD.exec(b.toString('utf8', 0, fs.readSync(fd, b, 0, b.length, 0)));
    return m && INSTALLATION.test(m[1]) ? m[1] : '';
  } catch {
    return '';
  } finally {
    if (fd !== null) fs.closeSync(fd);
  }
}
function sizeOf(p: string) {
  try {
    const st = fs.statSync(p);
    if (!st.isDirectory()) return st.size;
    return fs.readdirSync(p).reduce((sum: number, n: string) => sum + sizeOf(path.join(p, n)), 0);
  } catch {
    return 0;
  }
}
// (2.4.0) every backup of the app in a folder, newest first: { name, path, kind, date (from the name) }; with the id of this installation also other: it was
// made by another one (an automatic one that does not say who made it counts as that too: it is never removed here)
function list(folder: string, installation = '') {
  let names = [];
  try {
    names = fs.readdirSync(folder);
  } catch {
    return [];
  }
  return names
    .map((name: string) => {
      const m = ANY.exec(name);
      if (!m) return null;
      const date = new Date(+m[2], +m[3] - 1, +m[4], +m[5], +m[6], +m[7]),
        by = installation ? madeBy(path.join(folder, name)) : '';
      return {
        name,
        path: path.join(folder, name),
        kind: m[1],
        date: date.toISOString(),
        ...(installation && by !== installation && (by || m[1] === 'auto') ? { other: true } : {}),
        order: order(name.replace(/-(auto|hand|safety)-/, '-x-'))
      };
    })
    .filter(Boolean)
    .sort((a: any, b: any) => (a.order < b.order ? 1 : a.order > b.order ? -1 : 0)) // any: a backup of the list (filter(Boolean) left out the nulls, which TypeScript does not see); any: the same
    .map(({ order: _o, ...x }: any) => x); // any: the same
}
// removes the oldest automatic backups beyond `keep` that this installation made (nothing else in the folder is counted or touched) -> the names removed
function prune(folder: string, keep: number, installation: string) {
  if (!INSTALLATION.test(installation)) return [];
  const gone = own(folder)
    .filter((n: string) => madeBy(path.join(folder, n)) === installation)
    .slice(keep);
  for (const n of gone) fs.rmSync(path.join(folder, n), { force: true });
  return gone;
}

const DRIVING = 'a car is driving'; // (main.ts busy: a rally with a car on its way)
// o: { settings() -> the app settings, defaultFolder, stateFile, busy() -> a reason not to run now (a race, an import) or '',
//      make(target, { installation }) -> makes the backup at target, with the id in it (backup.ts, make),
//      now(), onChange(status) }
function createAutoBackup(o: SF.AutoBackupOptions) {
  const now = o.now || (() => Date.now());
  let running: Promise<unknown> | null = null,
    runningKind = '',
    queued = 0,
    waiting = '', // (an automatic backup is due, and waits until no car drives)
    timer: ReturnType<typeof setTimeout> | null = null;
  const readState = () => {
    try {
      return JSON.parse(fs.readFileSync(o.stateFile, 'utf8')) || {};
    } catch {
      return {};
    }
  };
  const writeState = (s: object) => {
    fs.mkdirSync(path.dirname(o.stateFile), { recursive: true });
    fs.writeFileSync(o.stateFile, JSON.stringify(s));
  };
  // who this installation is: { id, at }. at: the computer and the folder it lives in; an id that was made somewhere else is not ours (a copied profile)
  const home = path.resolve(o.stateFile),
    at = crypto
      .createHash('sha256')
      .update(`${os.hostname()}|${process.platform === 'win32' ? home.toLowerCase() : home}`)
      .digest('hex'),
    idFile = home.replace(/(\.json)?$/, '.id.json');
  let known = '';
  const valid = (x: any) => (x && x.at === at && INSTALLATION.test(String(x.id)) ? String(x.id) : ''); // any: parsed JSON, checked here
  function installation(): string {
    if (known) return known;
    let kept: unknown = null;
    try {
      kept = JSON.parse(fs.readFileSync(idFile, 'utf8'));
    } catch {
      /* the first start, or a damaged file */
    }
    known = valid(kept) || valid(readState().installation) || crypto.randomUUID();
    if (valid(kept) !== known)
      try {
        fs.mkdirSync(path.dirname(idFile), { recursive: true });
        fs.writeFileSync(idFile, JSON.stringify({ id: known, at }));
      } catch {
        /* the state file has it too */
      }
    return known;
  }
  function status() {
    const cfg = config(o.settings(), o.defaultFolder),
      s = readState(),
      list = own(cfg.folder);
    const last = Date.parse(s.lastAt || '');
    return {
      ...cfg,
      ...s,
      running: !!running,
      waiting,
      count: list.length,
      defaultFolder: o.defaultFolder,
      installation: installation(),
      next: cfg.on && Number.isFinite(last) ? new Date(last + (cfg.every === 'week' ? 7 : 1) * DAY - SLACK).toISOString() : ''
    }; // (2.4.0: when the next one is due)
  }
  // opts (2.4.0): { kind: 'auto' | 'hand' (Back up now) | 'safety' (before a restore or an import), note }: a backup by hand or for safety is kept
  // (only automatic ones are removed), and is made also while an import is busy (never during a race)
  async function run(
    reason = 'scheduled',
    opts: any = {} // any: the kind and the note main.ts passes on from the page (the kind is checked against KINDS)
  ): Promise<unknown> {
    const kind = KINDS.includes(opts.kind) ? opts.kind : 'auto';
    if (running && runningKind === kind) return running;
    // (2.4.0 review) a backup of another kind asked for during a run (Back up now while the automatic one runs) is made after it, not dropped
    if (running) {
      queued++;
      try {
        await running.catch(() => {});
      } finally {
        queued--;
      }
      return run(reason, opts);
    }
    runningKind = kind;
    running = (async () => {
      const cfg = config(o.settings(), o.defaultFolder),
        busy = o.busy ? o.busy() : '';
      waiting = busy === DRIVING && reason === 'scheduled' ? busy : '';
      if (busy && (kind === 'auto' || busy === 'a race is open' || busy === DRIVING)) return { skipped: busy };
      // (mine: the list of names that older versions kept; they had taken it from the folder, so it is no proof)
      const { mine: _mine, ...before } = readState(),
        id = installation(),
        target = freeName(cfg.folder, nameOf(now(), kind));
      try {
        fs.mkdirSync(cfg.folder, { recursive: true });
        await o.make(target, { installation: id });
        if (o.afterMake) await o.afterMake(target, { kind, note: String(opts.note || '').slice(0, 120), reason });
        const removed = prune(cfg.folder, cfg.keep, id);
        const s = {
          installation: { id, at },
          lastAt: new Date(now()).toISOString(),
          lastPath: target,
          ok: true,
          error: '',
          bytes: sizeOf(target),
          reason,
          removed: removed.length
        };
        writeState(s);
        return s;
      } catch (e) {
        try {
          // (a half-made backup is not left looking like a good one; a backup that another copy of the app made under this name in the same second stays)
          const by = madeBy(target);
          if (!by || by === id) fs.rmSync(target, { recursive: true, force: true });
        } catch {
          /* nothing was made */
        }
        const s = {
          ...before,
          installation: { id, at },
          ok: false,
          error: String((e && (e as Error).message) || e),
          failedAt: new Date(now()).toISOString(),
          reason
        };
        writeState(s);
        return s;
      }
    })();
    try {
      return await running;
    } finally {
      running = null;
      runningKind = '';
      if (o.onChange) o.onChange(status());
    }
  }
  // (2.4.0 review) resolves when no backup is being made or waits for its turn: closing the app and a restore wait for it
  async function idle() {
    while (running || queued) await (running || new Promise(r => setImmediate(r))).catch(() => {});
  }
  // a check now and then: a backup when one is due (a failed one is tried again at the next check, not at once)
  async function tick() {
    const cfg = config(o.settings(), o.defaultFolder),
      s = readState();
    const failedRecently = s.ok === false && Number.isFinite(Date.parse(s.failedAt)) && now() - Date.parse(s.failedAt) < 6 * SLACK;
    if (!due(cfg, s.lastAt, now()) || failedRecently) return null;
    return run('scheduled');
  }
  // no car drives any more (a rally is open): the backup that waited for it is made now. It takes a second or so, and a save waits for it no longer than that.
  function poke() {
    if (waiting) tick().catch(() => {});
  }
  function start({ firstMs = 90 * 1000, everyMs = 30 * 60 * 1000 } = {}) {
    stop();
    timer = setTimeout(function again() {
      tick().catch(() => {});
      timer = setTimeout(again, everyMs);
      if (timer.unref) timer.unref(); // (2.4.0 review)
    }, firstMs);
    if (timer.unref) timer.unref();
  }
  function stop() {
    if (timer) clearTimeout(timer);
    timer = null;
  }
  return { run, tick, poke, start, stop, status, idle };
}

module.exports = { createAutoBackup, config, due, nameOf, own, list, madeBy, prune, PREFIX, OWN, ANY };
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
