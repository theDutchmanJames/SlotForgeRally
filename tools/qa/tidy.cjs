// The profile of a real-app check goes when the check ends, also when it failed or was stopped. Electron holds its files until its last process is gone, so
// the folder is only written down here (offscreen.cjs, in every process of a check) and removed by the outermost start: tools/node-ts.cts, or
// tools/run-electron-checks.cts for a run of several. The list is the file named by SF_QA_TIDY.
// Kept: the pictures and logs (.tmp-test/electron-checks, or the folder named by SF_QA_OUT) and the rally night, which keeps its profile after each part, and a failed one, to look at.
'use strict';
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const place = path.resolve(__dirname, '../../.tmp-test'),
  KEEP = new Set(['electron-checks', 'rally-night', 'rally-night-failed', 'desktop-smoke']),
  PICTURES = new Set(['electron-checks', 'startup-artwork']); // (a check may make its profile among them)
/** what may go of a folder that a check writes in: its own folder in .tmp-test (or a profile among the pictures); null: nothing */
function own(folder, env = process.env) {
  const rel = path.relative(place, path.resolve(folder)),
    parts = rel.split(path.sep);
  // (the Documents and library folder that offscreen.cjs makes for a check that runs by itself)
  if (/^sf-qa-(localappdata|documents)-\w+$/.test(path.basename(folder)) && path.resolve(path.dirname(folder)) === path.resolve(os.tmpdir())) return path.resolve(folder); // prettier-ignore
  if (!rel || parts[0] === '..' || path.isAbsolute(rel)) return null;
  const out = env.SF_QA_OUT ? path.relative(path.resolve(env.SF_QA_OUT), path.resolve(folder)) : '..',
    pictures = PICTURES.has(parts[0]) || (out.split(path.sep)[0] !== '..' && !path.isAbsolute(out));
  if (!pictures) return KEEP.has(parts[0]) ? null : path.join(place, parts[0]);
  const at = parts.findIndex(p => /^(profile(-|$)|runtime-)/.test(p));
  return at > 0 ? path.join(place, ...parts.slice(0, at + 1)) : null;
}
/** writes a folder down, for who removes it */
function note(folder, env = process.env) {
  const dir = env.SF_QA_TIDY && own(folder, env);
  if (dir) fs.appendFileSync(env.SF_QA_TIDY, dir + '\n');
}
/** removes what was written down, and the list; a file that Windows still holds stays, and that is no failure of the check */
function sweep(list) {
  let text = '';
  try {
    text = fs.readFileSync(list, 'utf8');
  } catch {} // (nothing was written down)
  for (const dir of new Set(text.split('\n').filter(Boolean)))
    if (own(dir) === dir)
      try {
        fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      } catch {}
  fs.rmSync(list, { force: true });
}
module.exports = { own, note, sweep };
