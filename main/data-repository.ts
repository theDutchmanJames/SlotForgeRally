'use strict';
import type { Database } from './db.ts';

// Application boundary during the storage conversion. Legacy full-list reads
// remain explicit; writes still use the established JSON domain operations.
// This is not a second database, transaction engine or network patch endpoint.
class DataRepository {
  // (TypeScript: the fields the methods set, type-only; typed later)
  declare db: Database;
  constructor(db: Database) {
    this.db = db;
  }
  list(entity: string) {
    return this.db.list(entity);
  }
  choices(entity: string) {
    return this.db.list(entity).map((r: SF.RecordBase) => ({ id: r.id, name: r.name || 'Untitled' }));
  }
  transferChoices(entity: string) {
    const keys = require('./schema')[entity]?.title;
    if (!keys) throw Error('Unknown item type.');
    return this.db.list(entity).map((r: SF.RecordBase) => ({
      id: r.id,
      ...Object.fromEntries(keys.filter((k: string) => r[k] !== undefined).map((k: string) => [k, r[k]]))
    }));
  }
  editorRead(kind: string, entity: string, value: unknown) {
    const E = require('./editor-read');
    return E.read(E.jsonSource(this.db), kind, entity, value);
  }
  referencePage(entity: string, options: unknown) {
    return require('./reference-read').jsonPage(this.db, entity, options);
  }
  referenceDetails(entity: string, ids: string[], revision: string) {
    return require('./reference-read').jsonDetails(this.db, entity, ids, revision);
  }
  carStatistics(id: string) {
    return require('./car-statistics').jsonCar(this.db, id);
  }
  catalogue(entity: string, options: unknown) {
    return require('./catalogue-read').jsonPage(this.db, entity, options);
  }
  cataloguePicture(entity: string, id: string, revision: string) {
    return require('./catalogue-read').jsonPicture(this.db, entity, id, revision);
  }
  get(entity: string, id: string) {
    return this.db.getRecord(entity, id);
  }
  customFields(entity: string) {
    return this.db.listCustomFields(entity);
  }
  // (audit 2.2.5) a background write that fails takes the change back (db.guard / takeUndo)
  async undone(change: () => unknown) {
    const result = change(),
      undo = this.db.takeUndo?.();
    try {
      await this.db.saved();
    } catch (x) {
      if (undo) undo();
      throw x;
    }
    return result;
  }
  async add(entity: string, item: Record<string, unknown>) {
    return this.undone(() => this.db.add(entity, item));
  }
  async update(entity: string, id: string, patch: any) {
    // any: untrusted IPC payload (a patch from the page)
    return this.undone(() => this.db.update(entity, id, patch));
  }
  async remove(entity: string, id: string) {
    await this.undone(() => this.db.remove(entity, id));
  }
  async mergeDrivers(fromId: string, intoId: string) {
    return this.undone(() => this.db.mergeDrivers(fromId, intoId));
  }
  async addCustomField(entity: string, field: SF.DbCustomFieldInput) {
    return this.undone(() => this.db.addCustomField(entity, field));
  }
  async removeCustomField(entity: string, id: string) {
    await this.undone(() => this.db.removeCustomField(entity, id));
  }
  async setCustomFieldGroup(entity: string, id: string, group: string) {
    return this.undone(() => this.db.setCustomFieldGroup(entity, id, group));
  }
}

module.exports = DataRepository;
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
