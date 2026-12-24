'use strict';
// The database that an earlier build of 0.1 (commit f7379bd) left, made by tools/old-database.cts, and how to look at one without the pages of the app: the
// rows of every table as they are in the file, also the ones this version has no page for.
const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path'),
  zlib = require('node:zlib');
type Any = any; // records and rally data of an older build
type Ctx = import('node:test').TestContext;

/** what only the lap race had; steps E and F of docs/WP10-REMOVAL.md take these out of the schema, and their rows stay */
const LAP = ['racesetups', 'rotationsetups', 'penaltysystems', 'multiclasssystems', 'virtualrivalsystems', 'fuelrules', 'tyrewearsystems', 'damagesystems', 'weathersystems', 'sessions', 'laps']; // prettier-ignore

const packed = (name: string): Buffer => zlib.gunzipSync(fs.readFileSync(path.join(__dirname, name + '.json.gz'))),
  read = (name: string): Any => JSON.parse(packed(name).toString('utf8')),
  plain = (v: Any): Any => JSON.parse(JSON.stringify(v));
/** a new folder that goes with the test */
function folder(t: Ctx): string {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'sf-olddb-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  return dir;
}
/** the files of the older build in a new folder ('profile': SQLite, 'json': the JSON database) */
function unpack(t: Ctx, name: 'profile' | 'json'): string {
  const dir = folder(t);
  for (const [file, bytes] of Object.entries<string>(read(name))) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), Buffer.from(bytes, 'base64'));
  }
  return dir;
}
/** opens a profile as the app does when it starts, works with it and closes it */
async function use<T>(profile: string, work: (app: Any) => Promise<T>): Promise<T> {
  const chosen = await require('../../../main/storage-rollout').startup(profile),
    app = await require('../../../main/sqlite-runtime').open(chosen.directory, { profileRoot: profile });
  app.rally = require('../../../main/rally-ipc').service(app);
  try {
    return await work(app);
  } finally {
    await app.lifecycle.shutdown();
    await app.client.close();
  }
}
/** the file of the database that is chosen in a profile */
const fileOf = (profile: string): string =>
  path.join(require('../../../main/storage-activation').selected(profile).directory, 'working', 'working.sqlite');
/** every record in a database file, pictures and sounds included: { entity: [row] } (settings and own fields: '@meta'). A list that a JSON database has and
 *  the schema does not is kept whole under '@meta' (sqlite-store.ts import), and a backup writes it as the list it was: it counts as records here. */
function records(file: string): Any {
  const store = new (require('../../../main/sqlite-store').SqliteStore)(file),
    out: Any = {};
  try {
    for (const { entity, id } of store.statement('SELECT entity,id FROM records ORDER BY entity,ordinal').all())
      if (entity === '@meta') (out[entity] ||= {})[id] = store.get(entity, id, true).value;
      else (out[entity] ||= []).push(store.get(entity, id, true).value);
  } finally {
    store.close();
  }
  for (const entity of LAP) if (Array.isArray(out['@meta']?.[entity])) out[entity] = [...(out[entity] || []), ...out['@meta'][entity]]; // prettier-ignore
  return plain(out);
}
/** the rows of a table as they are in the file */
function table(file: string, name: string, columns = '*'): Any[] {
  const store = new (require('../../../main/sqlite-store').SqliteStore)(file);
  try {
    return plain(store.statement(`SELECT ${columns} FROM ${name} ORDER BY 1,2`).all());
  } finally {
    store.close();
  }
}
/** every row of `before` is in `now` with the same values; the message names the rows that are not */
function kept(now: Any, before: Any, what: string, entities = Object.keys(before)) {
  const lost: string[] = [];
  for (const entity of entities) {
    const rows = new Map<string, Any>((now[entity] || []).map((r: Any) => [r.id, r]));
    for (const r of before[entity] || []) {
      if (!rows.has(r.id)) lost.push(`${entity} ${r.id} (${r.name || ''}) is gone`);
      else
        for (const k of Object.keys(r))
          if (JSON.stringify(rows.get(r.id)[k]) !== JSON.stringify(r[k]))
            lost.push(`${entity} ${r.id} ${k}: ${JSON.stringify(rows.get(r.id)[k])?.slice(0, 80)} instead of ${JSON.stringify(r[k]).slice(0, 80)}`); // prettier-ignore
    }
  }
  assert.deepEqual(lost.slice(0, 20), [], what);
}
module.exports = { LAP, packed, read, plain, folder, unpack, use, fileOf, records, table, kept };
