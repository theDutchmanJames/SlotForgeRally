// The sample club in a real (temporary) database, read through the same storage calls as window.api: for the tests of the Database pages.
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path'),
  { load } = require('../tools/qa/fixtures/load-rally.cts'),
  Runtime = require('../main/sqlite-runtime.js');
type Any = any; // stored records
/** opens the sample ('now' or 'final'), gives its reads and writes to `use`, and removes it again */
async function club(state: 'now' | 'final', use: (api: Any) => Promise<void>) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-library-')),
    profile = path.join(dir, 'profile'),
    { directory, wall } = await load(profile, state),
    rt = await Runtime.open(directory, { profileRoot: profile });
  try {
    const read = (kind: string, ...args: unknown[]) => rt.client.request('rallyRead', kind, args).then(structuredClone);
    await use({
      wall,
      rt,
      list: (e: string) => rt.records.list(e),
      rallyEvents: (o: unknown) => read('events', o),
      rallyStandingsInput: (id: string) => read('standingsInput', id),
      rallyRecords: (o: unknown) => read('records', o),
      rallyBests: (o: unknown) => read('bests', o),
      rallyCounts: () => read('counts'),
      rallyProgress: (o: Any) => read('progress', o),
      command: (type: string, body: Any) => rt.client.request('command', { id: require('../main/sqlite-rally').commandId(type, body.saveKey), type, [type.endsWith('Remove') ? 'remove' : 'save']: body }) // prettier-ignore
    });
  } finally {
    await rt.lifecycle.shutdown();
    await rt.client.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
module.exports = { club };
export type {};
