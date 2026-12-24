// A complete backup: the whole database in one file (every item, layout, picture, setting, session and lap), and restoring it.
const schema = require('./schema');
const MARK = 'slotforge-rally-backup';
// SlotForge Rally keeps its own data: a backup of SlotForge Timing (or of Slot Lap Timer, its old name) is never restored here
const TIMING_MARKS = ['slotforge-timing-backup', 'slot-lap-timer-backup'];
const TIMING_REFUSED =
  'This is a backup of SlotForge Timing. SlotForge Rally keeps its own data and cannot restore Timing backups: nothing was changed.';
const SAFE_ID = /^[\w-]{1,64}$/; // the ids of custom fields are made by the app (8 hex digits); anything else in a file could add HTML to a screen
const INSTALLATION = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/; // the id of the installation that made a backup
const plain = (x: unknown) => typeof x === 'object' && x !== null && !Array.isArray(x);

// info: { version, installation } the app version that makes the backup and, in an automatic one, the id of the installation: auto-backup.ts reads it from the
// first bytes of the file, so it stands before the data, and always in this order
function make(data: unknown, info: { version?: string; installation?: string } = {}) {
  const by = info.installation && INSTALLATION.test(info.installation) ? { installation: info.installation } : {};
  return { app: MARK, appVersion: info.version || '', date: new Date().toISOString(), ...by, data };
}

// Is this a backup file from this app? On success: a summary with the number of items per kind.
function check(bundle: any) {
  // any: parsed JSON (a backup file, checked here)
  if (bundle && typeof bundle === 'object' && TIMING_MARKS.includes(bundle.app)) return { ok: false, error: TIMING_REFUSED };
  if (!bundle || typeof bundle !== 'object' || bundle.app !== MARK)
    return { ok: false, error: 'This is not a backup file from this app. (Items exported with Export are added with Import instead.)' };
  const d = bundle.data;
  if (!plain(d)) return { ok: false, error: 'The backup file is damaged: it has no data.' };
  for (const name of [...Object.keys(schema), 'sessions', 'laps']) {
    // (the races and laps of an older version are restored too: they count for the mileage of the cars)
    if (d[name] === undefined) continue;
    if (!Array.isArray(d[name])) return { ok: false, error: `The backup file is damaged: "${name}" is not a list.` };
    if (!d[name].every(plain)) return { ok: false, error: `The backup file is damaged: "${name}" has an item that cannot be read.` };
    if (!d[name].every(r => typeof r.id === 'string' && r.id))
      return { ok: false, error: `The backup file is damaged: "${name}" has an item without an identity.` };
    if (new Set<unknown>(d[name].map(r => r.id)).size !== d[name].length)
      return { ok: false, error: `The backup file is damaged: "${name}" has two items with the same identity.` };
  }
  if (d.settings !== undefined && !plain(d.settings))
    return { ok: false, error: 'The backup file is damaged: the settings are not readable.' };
  if (
    d.customFields !== undefined &&
    !(
      plain(d.customFields) &&
      Object.values<unknown>(d.customFields).every(
        list => Array.isArray(list) && list.every(f => plain(f) && typeof f.id === 'string' && SAFE_ID.test(f.id))
      )
    )
  )
    return { ok: false, error: 'The backup file is damaged: the custom fields are not readable.' };
  const Rally = require('./rally-transfer'),
    rally = Rally.has(bundle) ? Rally.check(bundle.rally) : null; // (the rally results beside the data)
  if (rally && !rally.ok) return { ok: false, error: rally.error as string };
  const counts: Record<string, number> = {};
  for (const name of Object.keys(schema)) if (Array.isArray(d[name]) && d[name].length) counts[name] = d[name].length;
  return {
    ok: true,
    date: bundle.date || '',
    appVersion: bundle.appVersion || '',
    counts,
    laps: Array.isArray(d.laps) ? d.laps.length : 0,
    rallies: Rally.rallies(d.events, rally && bundle.rally) as number,
    rally: rally ? { events: rally.events as number, runs: rally.runs as number } : undefined
  };
}

module.exports = { make, check, MARK, INSTALLATION };
type BackupModule = { make: typeof make; check: typeof check; MARK: typeof MARK }; // (the module as main.ts requires it)
export type { BackupModule }; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3; the type is exported for main.ts)
