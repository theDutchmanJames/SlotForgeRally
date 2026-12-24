'use strict';
// Working generations, selected explicitly after verified conversion or restore.
import type { SqliteStore as SqliteStoreClass, object as objectOf, hash as hashOf } from './sqlite-store.ts';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const {
  SqliteStore,
  object,
  hash
}: { SqliteStore: typeof SqliteStoreClass; object: typeof objectOf; hash: typeof hashOf } = require('./sqlite-store');
const { openCopy } = require('./sqlite-migration');
const Records = require('./sqlite-records');
const Catalogue = require('./sqlite-catalogue');
const Rally = require('./sqlite-rally');
const schema = require('./schema');

const WORKING_SCHEMA = `
  CREATE TABLE command_receipts(id TEXT PRIMARY KEY,fingerprint TEXT NOT NULL,result TEXT NOT NULL);
  CREATE TABLE changes(sequence INTEGER PRIMARY KEY AUTOINCREMENT,commandId TEXT NOT NULL UNIQUE,
    kind TEXT NOT NULL,changed TEXT NOT NULL,FOREIGN KEY(commandId) REFERENCES command_receipts(id));
  CREATE TABLE revisions(entity TEXT NOT NULL,id TEXT NOT NULL,revision INTEGER NOT NULL,PRIMARY KEY(entity,id));
  CREATE TABLE field_versions(entity TEXT NOT NULL,id TEXT NOT NULL,path TEXT NOT NULL,version INTEGER NOT NULL,PRIMARY KEY(entity,id,path));
  CREATE TABLE ordinals(entity TEXT PRIMARY KEY,next INTEGER NOT NULL);
  INSERT INTO ordinals SELECT entity,MAX(ordinal)+1 FROM records GROUP BY entity;
  INSERT INTO info VALUES('workingFormat','1');`;

function forkCopy(source: string, destination: string) {
  const verified = openCopy(source);
  verified.close();
  // Only a fresh directory may receive a fork. Incomplete forks cannot be opened.
  require('./storage-space').check(destination, fs.statSync(path.join(source, 'timing.sqlite')).size * 3, 'SQLite working copy');
  fs.mkdirSync(destination);
  const staging = path.join(destination, 'staging.sqlite'),
    target = path.join(destination, 'working.sqlite');
  fs.copyFileSync(path.join(source, 'timing.sqlite'), staging, fs.constants.COPYFILE_EXCL);
  const manifest = JSON.parse(fs.readFileSync(path.join(source, 'manifest.json'), 'utf8'));
  const digest = crypto.createHash('sha256'),
    fd = fs.openSync(staging, 'r'),
    buffer = Buffer.alloc(65536);
  try {
    let n;
    while ((n = fs.readSync(fd, buffer, 0, buffer.length, null))) digest.update(buffer.subarray(0, n));
  } finally {
    fs.closeSync(fd);
  }
  if (digest.digest('hex') !== manifest.sqliteSha256) throw Error('Recovery copy changed while creating working fork.');
  const db = new DatabaseSync(staging);
  try {
    db.exec('PRAGMA foreign_keys=ON; PRAGMA synchronous=FULL; BEGIN IMMEDIATE;');
    db.exec(WORKING_SCHEMA);
    db.exec('COMMIT');
  } catch (error) {
    try {
      db.exec('ROLLBACK');
    } catch {}
    throw error;
  } finally {
    db.close();
  }
  // Keep the verified recovery source untouched; bring its sidecar into the working fork.
  const resumeSource = manifest.sources?.find((row: { name?: string }) => row.name === 'race-resume.json');
  if (resumeSource) {
    const bytes = fs.readFileSync(path.join(source, 'race-resume.json'));
    if (hash(bytes) !== resumeSource.sha256) throw Error('Race recovery copy checksum mismatch.');
    // (audit 2.2.5) As in JSON storage: a recovery file that can not be read is no race to resume, and the file wins over a copy inside the database.
    let snapshot = null;
    try {
      snapshot = JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, ''));
    } catch {
      snapshot = null;
    }
    if (require('./storage-lifecycle').validResume(snapshot)) {
      const writer = new SqliteStore(staging, { writable: true });
      try {
        writer.transaction(() => {
          const existing = writer.get('@meta', 'raceResume', true);
          if (existing) {
            if (JSON.stringify(existing.value) === JSON.stringify(snapshot)) return;
            const ord = writer.statement("SELECT ordinal FROM records WHERE entity='@meta' AND id='raceResume'").get().ordinal;
            for (const t of ['fields', 'assets', 'records'])
              writer.statement(`DELETE FROM ${t} WHERE entity='@meta' AND id='raceResume'`).run();
            writer.putRecord('@meta', 'raceResume', ord, snapshot);
            return;
          }
          const ordinal = writer.statement("SELECT coalesce(max(ordinal),-1)+1 n FROM records WHERE entity='@meta'").get().n;
          writer.statement("INSERT INTO roots VALUES('raceResume',(SELECT coalesce(max(ordinal),-1)+1 FROM roots),'meta')").run();
          writer.putRecord('@meta', 'raceResume', ordinal, snapshot);
          writer.statement("INSERT INTO ordinals VALUES('@meta',?) ON CONFLICT(entity) DO UPDATE SET next=excluded.next").run(ordinal + 1);
        });
      } finally {
        writer.close();
      }
    }
  }
  fs.renameSync(staging, target);
  return { file: target, sourceSha256: manifest.sqliteSha256 };
}

function identity(value: unknown) {
  if (typeof value !== 'string' || !value.trim() || value.length > 200) throw Error('Invalid command or record identity.');
  return value;
}
function version(value: number) {
  if (!Number.isSafeInteger(value) || value < 0) throw Error('Invalid expected version.');
}
function canonical(value: any, depth = 0): string {
  // any: a command's value, checked kind by kind below
  if (depth > 80) throw Error('Command nesting is too deep.');
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number' && Number.isFinite(value)) return JSON.stringify(value);
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) if (!Object.hasOwn(value, i)) throw Error('Commands cannot contain sparse arrays.');
    return '[' + value.map((v): string => canonical(v, depth + 1)).join(',') + ']';
  }
  if (object(value) && [Object.prototype, null].includes(Object.getPrototypeOf(value)))
    return (
      '{' +
      Object.keys(value)
        .sort()
        .map((k): string => JSON.stringify(k) + ':' + canonical(value[k], depth + 1))
        .join(',') +
      '}'
    );
  throw Error('Commands must contain only finite JSON values.');
}

// (SlotForge Rally) working format 2 of SlotForge Timing added the delivery outbox of Paddock. Rally sends nothing anywhere: a copy of format 1 only
// moves on to format 2 (a copy that already has the outbox table keeps it, unused)
function upgradeFormat1(s: WorkingStore) {
  s.transaction(() => {
    if (s.statement("SELECT value FROM info WHERE key='workingFormat'").get()?.value === '1')
      s.statement("UPDATE info SET value='2' WHERE key='workingFormat'").run();
  });
}

// Format 4 had the lists of saved lap races beside their records (history_*, home_*). Nothing reads those any more: a file that has them keeps them as they
// are, a new one does not get them. The races and laps themselves stay in the file; sqlite-car-statistics.ts counts what the cars drove in them.
function upgradeFormat3(s: WorkingStore) {
  s.transaction(() => {
    const version = s.statement("SELECT value FROM info WHERE key='workingFormat'").get()?.value;
    if (version === '3') s.statement("UPDATE info SET value='4' WHERE key='workingFormat'").run();
    else if (!['4', '5', '6'].includes(version)) throw Error('Unsupported history format.');
  });
}

class WorkingStore extends SqliteStore {
  // (TypeScript: the fields the constructor and the commands set, type-only)
  declare checkpoint: (stage: string) => void;
  declare clock: () => number;
  declare changed: Map<string, { entity: string; id: string }>;
  /** the last storage report of sqlite-lifecycle.ts diagnostics, kept for a minute */
  declare lifecycleStats?: { at: number; value: unknown };
  constructor(
    directory: string,
    { checkpoint = () => {}, clock = Date.now }: { checkpoint?: (stage: string) => void; clock?: () => number } = {}
  ) {
    super(path.join(directory, 'working.sqlite'), { writable: true });
    this.checkpoint = checkpoint;
    this.clock = clock;
    try {
      upgradeFormat1(this);
      Catalogue.upgrade(this);
      require('./sqlite-editor-generation').initialize(this);
      upgradeFormat3(this);
      require('./sqlite-finalization').upgrade(this);
      require('./sqlite-media').upgrade(this);
      require('./sqlite-car-statistics').upgrade(this);
      Rally.upgrade(this);
      require('./sqlite-lookup-indexes').ensure(this);
      this.transaction(() => require('./sqlite-media').prune(this));
    } catch (error) {
      this.close();
      throw error;
    }
  }
  editorRead(kind: string, entity: string, value: unknown) {
    return require('./sqlite-editor-read').read(this, kind, entity, value);
  }
  referencePage(entity: string, options: unknown) {
    return require('./sqlite-references').page(this, entity, options);
  }
  referenceDetails(entity: string, ids: string[], revision: string) {
    return require('./sqlite-references').details(this, entity, ids, revision);
  }
  carStatistics(id: string) {
    return require('./sqlite-car-statistics').read(this, id);
  }
  catalogue(entity: string, options: unknown) {
    return Catalogue.page(this, entity, options);
  }
  cataloguePicture(entity: string, id: string, revision: string) {
    return Catalogue.picture(this, entity, id, revision);
  }
  // the rally results (sqlite-rally.ts; the writes are commands)
  rallyRead(kind: unknown, args: unknown[]) {
    return Rally.read(this, kind, args);
  }
  rallyCheckpoint(eventId: string | null, snapshot: unknown) {
    return Rally.checkpointSave(this, eventId, snapshot);
  }
  snapshot(entity: string, id: string, includeMedia = false) {
    return this.transaction(() => ({ record: this.get(entity, id, includeMedia), revision: this.revision(entity, id) }));
  }
  bulkCollect(picks: unknown, deps: unknown, info: unknown) {
    return require('./sqlite-bulk').collect(this, picks, deps, info);
  }
  bulkDependencies(picks: unknown) {
    return require('./sqlite-bulk').dependencies(this, picks);
  }
  bulkImport(file: unknown, commandId: unknown, digest: unknown) {
    return require('./sqlite-bulk').importFile(this, file, commandId, digest);
  }
  backupSnapshot(destination: string, info: unknown) {
    return require('./sqlite-bulk').snapshot(this, destination, info);
  }
  // (2.4.0, speed) the same backup, checked in a helper thread: the database worker answers Timing meanwhile (sqlite-worker.js)
  backupSnapshotAside(destination: unknown, info: unknown) {
    return require('./sqlite-bulk').snapshotAside(this, destination, info);
  }
  exportLegacy(file: string, info: unknown) {
    return require('./sqlite-bulk').exportLegacy(this, file, info);
  }
  compatibilityRead(kind: string, entity: string, value: unknown) {
    return require('./sqlite-compatibility').read(this, kind, entity, value);
  }
  lifecycleBarrier() {
    return true;
  } // Worker message ordering drains every earlier request.
  lifecycleDiagnostics() {
    return require('./sqlite-lifecycle').diagnostics(this);
  }
  revision(entity: string, id: string) {
    return this.statement('SELECT revision FROM revisions WHERE entity=? AND id=?').get(entity, id)?.revision ?? 0;
  }
  fieldVersion(entity: string, id: string, parts: string[]) {
    return (
      this.statement('SELECT version FROM field_versions WHERE entity=? AND id=? AND path=?').get(entity, id, JSON.stringify(parts))
        ?.version ?? 0
    );
  }
  receipt(id: string) {
    const row = this.statement('SELECT result FROM command_receipts WHERE id=?').get(identity(id));
    return row ? JSON.parse(row.result) : null;
  }
  editorScope() {
    return require('./sqlite-editor-generation').read(this);
  }
  changes(after = 0, limit = 50) {
    if (!Number.isSafeInteger(after) || after < 0 || !Number.isInteger(limit) || limit < 1 || limit > 200)
      throw Error('Invalid change query.');
    if (after < Number(this.statement("SELECT value FROM info WHERE key='changesFloor'").get()?.value || 0))
      throw Error('Change cursor expired. Refresh the current data before continuing.');
    return this.statement('SELECT * FROM changes WHERE sequence>? ORDER BY sequence LIMIT ?')
      .all(after, limit)
      .map((r: { changed: string }) => ({ ...r, changed: JSON.parse(r.changed) }));
  }
  touch(entity: string, id: string) {
    const key = JSON.stringify([entity, id]);
    if (this.changed.has(key)) return;
    this.changed.set(key, { entity, id });
    this.statement('INSERT INTO revisions VALUES(?,?,1) ON CONFLICT(entity,id) DO UPDATE SET revision=revision+1').run(entity, id);
  }
  expect(entity: string, id: string, expected: number) {
    version(expected);
    if (this.revision(entity, id) !== expected) throw Error('Record version conflict. Reload before editing.');
    if (!this.get(entity, id)) throw Error('Record not found.');
  }
  nextOrdinal(entity: string) {
    this.statement('INSERT OR IGNORE INTO ordinals VALUES(?,0)').run(entity);
    const next = this.statement('SELECT next FROM ordinals WHERE entity=?').get(entity).next;
    this.statement('UPDATE ordinals SET next=next+1 WHERE entity=?').run(entity);
    return next;
  }
  root(entity: string, kind = 'collection') {
    this.statement('INSERT OR IGNORE INTO roots VALUES(?,(SELECT COALESCE(MAX(ordinal),-1)+1 FROM roots),?)').run(entity, kind);
  }
  insert(entity: string, row: SF.RecordBase) {
    this.root(entity);
    this.putRecord(entity, row.id, this.nextOrdinal(entity), row);
    this.touch(entity, row.id);
  }
  erase(entity: string, id: string) {
    for (const table of ['fields', 'assets', 'records']) this.statement(`DELETE FROM ${table} WHERE entity=? AND id=?`).run(entity, id);
    this.touch(entity, id); // Keep revision tombstones after deletion.
  }
  replace(entity: string, id: string, value: any) {
    // any: a record or a meta value of any kind
    const old = this.statement('SELECT ordinal FROM records WHERE entity=? AND id=?').get(entity, id);
    if (old) this.erase(entity, id);
    else {
      // (2.4.0 review) a new record of a collection belongs to its collection root, never a meta root named after its id
      if (entity === '@meta') this.root(id, 'meta');
      else this.root(entity);
      this.touch(entity, id);
    }
    this.putRecord(entity, id, old?.ordinal ?? this.nextOrdinal(entity), value);
  }
  scalar(entity: string, id: string, parts: string[], value: unknown) {
    // Change a single scalar leaf without reading/replacing unchanged media BLOBs.
    const row = this.statement('SELECT shape FROM records WHERE entity=? AND id=?').get(entity, id);
    if (!row) throw Error('Record not found.');
    const shape = JSON.parse(row.shape);
    let current = shape;
    for (let i = 0; i < parts.length; i++) {
      if (current[0] !== 'object') throw Error('Cannot edit through a non-object field.');
      let member = current[1].find(([key]: [string, unknown]) => key === parts[i]);
      if (!member) {
        member = [parts[i], i === parts.length - 1 ? ['field', JSON.stringify(parts)] : ['object', []]];
        current[1].push(member);
      }
      if (i === parts.length - 1 && (member[1][0] !== 'field' || member[1][1] !== JSON.stringify(parts)))
        throw Error('Expected a scalar field.');
      current = member[1];
    }
    const key = JSON.stringify(parts);
    if (this.statement('SELECT 1 FROM assets WHERE entity=? AND id=? AND path=?').get(entity, id, key))
      throw Error('Media requires a separate asset command.');
    this.statement('INSERT INTO fields VALUES(?,?,?,?) ON CONFLICT(entity,id,path) DO UPDATE SET json=excluded.json').run(
      entity,
      id,
      key,
      JSON.stringify(value)
    );
    this.statement('UPDATE records SET shape=? WHERE entity=? AND id=?').run(JSON.stringify(shape), entity, id);
    this.statement('INSERT INTO field_versions VALUES(?,?,?,1) ON CONFLICT(entity,id,path) DO UPDATE SET version=version+1').run(
      entity,
      id,
      key
    );
    this.touch(entity, id);
  }
  command(input: any) {
    // any: untrusted command, checked below and by the handler of its type
    if (!object(input)) throw Error('Invalid storage command.');
    identity(input.id);
    const encoded = canonical(input);
    if (Buffer.byteLength(encoded) > 64 * 1024 * 1024) throw Error('Storage command exceeds the experimental 64 MiB bound.');
    const fingerprint = hash(encoded);
    return this.transaction(() => {
      // Validate before receipt lookup too: a restored receipt is not authority
      // to acknowledge a command submitted against a replaced generation.
      if (input.type === 'editorSave') require('./sqlite-editor-generation').check(this, input.scope);
      const old = this.statement('SELECT fingerprint,result FROM command_receipts WHERE id=?').get(input.id);
      if (old) {
        if (old.fingerprint !== fingerprint)
          throw Object.assign(Error('Command identity was already used with different content.'), { code: 'COMMAND_REUSED' });
        return JSON.parse(old.result);
      }
      this.changed = new Map<string, { entity: string; id: string }>();
      let result;
      switch (input.type) {
        case 'editorSave':
          result = require('./sqlite-editor-save').apply(this, input);
          break;
        case 'setRaceResume':
          result = require('./sqlite-lifecycle').setResume(this, input);
          break;
        case 'importItems':
          result = require('./sqlite-bulk').importItems(this, input);
          break;
        case 'setCustomValue':
          result = this.custom(input);
          break;
        default:
          if (Object.hasOwn(Records.commands, input.type)) result = Records.commands[input.type](this, input);
          else if (Object.hasOwn(Rally.commands, input.type)) result = Rally.commands[input.type](this, input);
          else throw Error('Unsupported storage command.');
      }
      Rally.follow(this, input.type);
      Catalogue.sync(this);
      require('./sqlite-car-statistics').sync(this);
      this.checkpoint('domain-written');
      this.statement('INSERT INTO command_receipts VALUES(?,?,?)').run(input.id, fingerprint, JSON.stringify(result));
      // A large result must not turn a 200-entry journal page into millions of IDs.
      // Consumers must refresh affected entities when the identity list is truncated.
      const records = [],
        counts: Record<string, number> = {};
      for (const change of this.changed.values()) {
        counts[change.entity] = (counts[change.entity] || 0) + 1;
        if (records.length < 128) records.push(change);
      }
      const changed = { records, counts, requiresRefresh: this.changed.size > records.length };
      this.statement('INSERT INTO changes(commandId,kind,changed) VALUES(?,?,?)').run(input.id, input.type, JSON.stringify(changed));
      if (Number(this.statement('SELECT last_insert_rowid() n').get().n) % 128 === 0) require('./sqlite-media').prune(this);
      require('./sqlite-car-statistics').stamp(this);
      this.checkpoint('before-commit');
      return result;
    });
  }
  custom({ entity, recordId, fieldId, expectedVersion, value }: any) {
    // any: untrusted command, checked field by field below
    if (!Object.hasOwn(schema, entity)) throw Error('Unsupported custom-value entity.');
    identity(recordId);
    identity(fieldId);
    version(expectedVersion);
    if (!(value === null || ['string', 'number', 'boolean'].includes(typeof value)) || (typeof value === 'string' && value.length > 10000))
      throw Error('Expected a bounded scalar custom value.');
    const definitions = this.get('@meta', 'customFields')?.value?.[entity];
    const definition = Array.isArray(definitions) && definitions.find(f => f.id === fieldId);
    if (!definition) throw Error('Unknown custom-field definition.');
    if (!['text', 'number', 'date', 'list'].includes(definition.type)) throw Error('Unsupported custom-field type.');
    if (value !== null && value !== '') {
      if (definition.type === 'number' ? typeof value !== 'number' : typeof value !== 'string')
        throw Error('Custom value does not match its field type.');
      if (definition.type === 'list' && !definition.options?.includes(value)) throw Error('Custom value is not an available choice.');
      if (
        definition.type === 'date' &&
        (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value)
      )
        throw Error('Invalid custom date.');
    }
    const row = this.get(entity, recordId)?.value;
    if (!row) throw Error('Record not found.');
    const parts = ['custom', fieldId];
    if (this.fieldVersion(entity, recordId, parts) !== expectedVersion) throw Error('Field version conflict. Reload before editing.');
    if (row.custom === null) Records.setPath(this, entity, recordId, ['custom'], {});
    this.scalar(entity, recordId, parts, value);
    return { version: this.fieldVersion(entity, recordId, parts), revision: this.revision(entity, recordId) };
  }
}
module.exports = { WorkingStore, forkCopy };
export type { WorkingStore, forkCopy }; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3; the names are exported as types for the files that require it)
