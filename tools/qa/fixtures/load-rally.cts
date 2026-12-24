'use strict';
// Puts the sample rally (tests/fixtures/rally/winter-stages*.json, made by tools/rally-fixtures.cts) in a new, temporary profile: the stages, classes,
// drivers and cars, an own rulebook, the championship, the event with its runs, the two club nights before, what times each stage and the live screens (as
// settings), and (state 'now') the hall as it stands at 20:42:56.
//   node tools/node-ts.cts tools/qa/fixtures/load-rally.cts <new profile folder> [now|final]
//   const { load } = require('./fixtures/load-rally.cts'); await load(folder, 'now');
// The folder is the userData folder of the app (with app.setPath('appData', dir) that is dir/slotforge-rally). It must be new or empty: this never opens a
// profile that somebody uses.
const fs = require('node:fs'),
  path = require('node:path');
const app = path.resolve(__dirname, '../../..'),
  FILES = { now: 'winter-stages.json', final: 'winter-stages-final.json' };
type State = keyof typeof FILES;
const fixture = (state: State = 'now') => JSON.parse(fs.readFileSync(path.join(app, 'tests/fixtures/rally', FILES[state]), 'utf8'));

function assertTemporary(profile: string) {
  const inside = (parent: string | undefined) => {
    if (!parent) return false;
    const rel = path.relative(path.resolve(parent), profile);
    return !rel.startsWith('..') && !path.isAbsolute(rel);
  };
  const home = require('node:os').homedir();
  if ([process.env.APPDATA, path.join(home, '.config'), path.join(home, 'Library', 'Application Support')].some(inside))
    throw Error('Use a temporary folder: this one is where the app keeps real profiles.');
  if (fs.existsSync(profile) && fs.readdirSync(profile).length) throw Error('Use a new or empty folder for the sample rally.');
}
/** an export file with the sample in it that keeps its ids */
function bundle(state: State = 'now') {
  // (the three classes are in every new database)
  const f = fixture(state),
    { raceclasses: _classes, ...rest } = f.catalogue,
    keep = Object.fromEntries(Object.entries<{ id: string }[]>(f.catalogue).map(([entity, rows]) => [entity, Object.fromEntries(rows.map(r => [r.id, r.id]))])); // prettier-ignore
  return {
    format: require(path.join(app, 'main/transfer.js')).FORMAT,
    fileVersion: 1,
    items: rest,
    customFields: {},
    keep,
    rally: { v: f.rally.v, events: f.rally.events }
  };
}
/** (file: another export file than the sample, big-club.cts) */
async function load(folder: string, state: State = 'now', file: unknown = null) {
  const profile = path.resolve(folder);
  assertTemporary(profile);
  fs.mkdirSync(profile, { recursive: true });
  const Activation = require(path.join(app, 'main/storage-activation.js'));
  Activation.requestNew(profile);
  const { directory } = await Activation.startup(profile),
    runtime = await require(path.join(app, 'main/sqlite-runtime.js')).open(directory, { profileRoot: profile });
  try {
    const counts = await runtime.bulk.importItems(file || bundle(state)),
      f = fixture(state);
    await runtime.lifecycle.updateSettings(f.settings);
    for (const c of file ? [] : f.rally.checkpoints || []) await runtime.client.request('rallyCheckpoint', null, c.snapshot);
    return { profile, directory, eventId: f.eventId, wall: f.wall, counts };
  } finally {
    await runtime.lifecycle.shutdown();
    await runtime.client.close();
  }
}
module.exports = { load, fixture, bundle, FILES };
if (require.main === module) {
  const [folder, state = 'now'] = process.argv.slice(2);
  if (!folder || !Object.hasOwn(FILES, state)) {
    console.error('Usage: node tools/node-ts.cts tools/qa/fixtures/load-rally.cts <new profile folder> [now|final]');
    process.exitCode = 1;
  } else
    load(folder, state as State).then(
      r => console.log(JSON.stringify(r)),
      (error: Error) => {
        console.error(error.message);
        process.exitCode = 1;
      }
    );
}
