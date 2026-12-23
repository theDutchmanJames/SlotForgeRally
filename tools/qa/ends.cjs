// A check is green only when it says itself that it came to its end. An app that closes by itself, an error window or a caught error can all end with exit
// code 0, so the code alone is no proof. tools/node-ts.cts gives every kept check (checks.cts) a folder, SF_QA_ENDS, and reads it when the check has ended:
// - offscreen.cjs notes there every app that starts, and every error window;
// - complete() of qa-completion.cts notes the end: each app that was started has to say it, and the launcher of a check that has one;
// - judge() says what is missing. run-electron-checks.cts demands WORD in the log.
'use strict';
const fs = require('node:fs'),
  path = require('node:path');
const WORD = '[check] came to its end';
let me = '';
function note(kind, text = '') {
  const dir = process.env.SF_QA_ENDS;
  if (!dir) return false;
  me ||= `${process.pid}-${Date.now()}`;
  fs.appendFileSync(path.join(dir, `${kind}.${me}`), text);
  return true;
}
/** an app that starts (its main process) */
const started = () => note('app');
/** the check came to its end, in this process; false when nobody asked for it */
const ended = () => note(process.versions.electron ? 'app-end' : 'launcher-end');
/** an error window that the check does not expect (one that does takes dialog.showErrorBox over) */
const errorWindow = text => note('window', text.replace(/\s+/g, ' ') + '\n');
/** something the check could not look at on this computer: it stays green, and the summary says it */
const notLookedAt = text => note('not', text + '\n');

/** what is wrong with a check that ended with code 0 (nothing: it is green), and what it could not look at */
function judge(dir, { launcher = false } = {}) {
  const files = fs.readdirSync(dir),
    of = kind => files.filter(f => f.startsWith(kind + '.')).map(f => f.slice(kind.length + 1)),
    lines = kind => of(kind).flatMap(id => fs.readFileSync(path.join(dir, `${kind}.${id}`), 'utf8').split('\n').filter(Boolean)), // prettier-ignore
    apps = of('app'),
    done = of('app-end'),
    early = apps.filter(id => !done.includes(id)).length,
    faults = [];
  if (!apps.length) faults.push('no app was started');
  if (early) faults.push(`${early} of ${apps.length} apps ended before the check was at its end`);
  if (launcher && !of('launcher-end').length) faults.push('the launcher did not come to its end');
  for (const w of lines('window')) faults.push('an error window: ' + w);
  return { faults, not: lines('not') };
}
module.exports = { WORD, started, ended, errorWindow, notLookedAt, judge };
