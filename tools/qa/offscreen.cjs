// Keeps every run of Electron by tools/node-ts.cts off the person's screen and out of the person's data. node-ts.cts --electron always loads it, wherever
// the script is; to start Electron in another way:  NODE_OPTIONS="--require <this file>"
// - every window is kept far off-screen, out of the taskbar, and is shown without taking the focus. A script that needs a window somebody can see is
//   started with SF_QA_VISIBLE=1: that is about the windows only, never about the folders;
// - an uncaught main-process error ends the run (exit 1) instead of opening Electron's modal error box;
// - the run stops (exit 3) when the profile, the Documents folder or the library folder is not a temporary one (temporary, below).
// The windows still paint, so capturePage and the page's own checks work as before.
'use strict';
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path'),
  ends = require('./ends.cjs'),
  tidy = require('./tidy.cjs');
// ---- temporary folders ----
// the real name of a path, also of one that is not there yet (its folder is looked up)
function real(p) {
  const full = path.resolve(p);
  try {
    return fs.realpathSync.native(full);
  } catch {
    const up = path.dirname(full);
    return up === full ? full : path.join(real(up), path.basename(full));
  }
}
const repo = path.resolve(__dirname, '../..'),
  // the temporary folder of the system, the ignored folder of this checkout, and the folder that somebody asks for (pictures.cjs)
  roots = () => [os.tmpdir(), path.join(repo, '.tmp-test'), ...(process.env.SF_QA_OUT ? [path.resolve(process.env.SF_QA_OUT)] : [])];
/** a folder inside (not itself) one of the places where a run may write */
function temporary(folder) {
  if (typeof folder !== 'string' || !folder) return false;
  const at = real(folder);
  return roots().some(root => {
    const rel = path.relative(real(root), at);
    return !!rel && rel.split(path.sep)[0] !== '..' && !path.isAbsolute(rel);
  });
}
/** watches the folders of an Electron app: Documents becomes the temporary one, and stop(message) is called for a folder that is not temporary */
function guard(app, stop, env = process.env) {
  const check = (what, folder) => {
    if (temporary(folder)) return true;
    stop(`Stopped: ${what} is not a temporary folder: ${folder}\nUse app.setPath('appData', a new folder in .tmp-test or in the temporary folder of the system) before the app is loaded.`); // prettier-ignore
    return false;
  };
  const set = app.setPath.bind(app),
    names = { userData: 'the profile (userData)', appData: 'the folder of the profile (appData)', documents: 'the Documents folder' };
  app.setPath = (name, folder) => {
    if (Object.hasOwn(names, name) && !check(names[name], folder)) return;
    if (name === 'appData' || name === 'userData') tidy.note(folder);
    set(name, folder);
  };
  app.setPath('documents', env.SF_QA_DOCUMENTS);
  // (a script that sets nothing would open Electron's own standard profile; the library folder is a variable that a script can change)
  app.prependListener('ready', () => {
    check(names.userData, app.getPath('userData')) && check(names.documents, app.getPath('documents')) && check('the library folder (LOCALAPPDATA)', env.LOCALAPPDATA); // prettier-ignore
  });
}
function quiet(dialog) {
  dialog.showErrorBox = (title, text) => {
    console.error('[error window] ' + title + ': ' + text);
    ends.errorWindow(title + ': ' + text); // (the check becomes red: ends.cjs)
  };
}
// SF_QA_FAIL: the app fails at its start, to see that a check notices it (npm run test:electron -- --fails). 'window': an error window at the first window of
// the app (or a second after its start), and it closes; 'quit': it closes at once, without a word. Both end with exit code 0, as the app itself does then.
function failing(app, dialog, how = process.env.SF_QA_FAIL) {
  if (!how) return;
  let failed = false;
  const fail = () => {
    if (failed) return;
    failed = true;
    if (how === 'window')
      dialog.showErrorBox('SlotForge Rally could not finish opening', 'SF_QA_FAIL: made to fail, to see that the check notices it.');
    app.quit();
  };
  if (how === 'window') app.once('browser-window-created', () => setTimeout(fail, 300));
  app.prependListener('ready', () => setTimeout(fail, how === 'window' ? 1000 : 0));
}
module.exports = { temporary, guard, quiet, failing };
// - a folder that a check makes for itself in .tmp-test is written down, so it goes when the check ends (tidy.cjs)
const make = fs.mkdtempSync;
fs.mkdtempSync = (...a) => {
  const dir = make(...a);
  tidy.note(String(dir));
  return dir;
};

// - the shared library (normally under %LOCALAPPDATA%\SlotForge) is opened in a fresh temporary folder, never the person's real one (the first process
//   makes the folder; the processes it starts inherit it through SF_QA_LOCALAPPDATA).
if (!process.env.SF_QA_LOCALAPPDATA) process.env.SF_QA_LOCALAPPDATA = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-qa-localappdata-'));
process.env.LOCALAPPDATA = process.env.SF_QA_LOCALAPPDATA;
// - the Documents folder is a temporary one as well: the automatic backups go there by themselves, and a new profile counts (and clears) all the backups
//   it finds there, so a check on a temporary profile could remove a person's real ones.
if (!process.env.SF_QA_DOCUMENTS) process.env.SF_QA_DOCUMENTS = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-qa-documents-'));
if (process.versions.electron && process.type === 'browser') {
  const AWAY = -32000;
  process.on('uncaughtException', e => {
    console.error('[offscreen] uncaughtException:', (e && e.stack) || e);
    try {
      require('electron').app.exit(1);
    } catch {
      process.exit(1);
    }
  });
  const away = win => {
    try {
      if (win.isDestroyed()) return;
      const [x, y] = win.getPosition();
      if (x !== AWAY || y !== AWAY) win.setPosition(AWAY, AWAY);
    } catch {
      /* a window that is closing */
    }
  };
  const visible = process.env.SF_QA_VISIBLE === '1';
  let armed = false;
  const arm = app => {
    if (armed || !app) return;
    armed = true;
    ends.started();
    guard(app, message => {
      console.error(message);
      process.exitCode = 3;
      app.exit(3);
      throw Error(message); // (the script goes no further)
    });
    // (an error window would stand on the person's screen, and hold up the check until somebody presses OK: its words go to the log of the check)
    quiet(load.call(module, 'electron').dialog);
    failing(app, load.call(module, 'electron').dialog);
    if (visible) return;
    app.on('browser-window-created', (_e, win) => {
      try {
        win.setSkipTaskbar(true);
      } catch {
        /* not every platform */
      }
      win.show = () => win.showInactive(); // (never takes the focus)
      away(win);
      for (const ev of ['show', 'resize', 'move', 'ready-to-show']) win.on(ev, () => away(win));
    });
  };
  // Electron's modules are not there yet while this file loads: the first require('electron') of the script arms it, before the script can use the app
  const Module = require('node:module'),
    load = Module.prototype.require;
  Module.prototype.require = function (id) {
    const loaded = load.call(this, id);
    if (id === 'electron' || id === 'electron/main') arm(loaded.app);
    return loaded;
  };
  const later = () => {
    const { app } = load.call(module, 'electron');
    if (app) arm(app);
    else setTimeout(later, 0);
  };
  setTimeout(later, 0);
}
