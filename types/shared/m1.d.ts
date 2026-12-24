// The types of the main process and its storage (set m1, typed by hand: main.ts, server.ts, the sqlite-* and
// backup files). Global names in the namespace SF; each is made by the main process and read there.
declare namespace SF {
  /** a Race Director login of a phone (server.ts, kept by main.ts across restarts of the server): the password it was given for, and when it was last used */
  interface RaceDirectorLogin {
    pw: string;
    at: number;
  }
  /** what the network server of the live pages is given (server.ts createServer; main.ts applyNet, and the tests with shorter times) */
  interface NetServerOptions {
    /** the renderer folder, and the folder that holds node_modules */
    root: string;
    appRoot: string;
    schema: unknown;
    /** the settings (SF.Settings), read by name and cleaned for a phone */
    getSettings(): Record<string, unknown>;
    list(entity: string): unknown;
    customFields(entity: string): unknown;
    tokens?: Map<string, RaceDirectorLogin>;
    tokenMs?: number;
    pairMs?: number;
    lockMs?: number;
    lockMaxMs?: number;
    maxPerAddress?: number;
    maxLagMs?: number;
    pingMs?: number;
    failDelay?: number;
    limitLoopback?: boolean;
  }
  /** the wrong passwords of one device, or of all together (server.ts lockOf): how many, until when it is locked, and the last one */
  interface PasswordTries {
    n: number;
    until: number;
    last: number;
  }
  /** what the index of the backups knows of one backup (backup-index.ts record): where it is, its kind and note, what it held, when it was made */
  interface BackupIndexItem {
    path: string;
    kind: string;
    note: string;
    /** the drivers, tracks, slot cars, race setups and races it held (null: not known) */
    counts: Record<string, number> | null;
    date: string;
    /** saved outside the backup folder (listed by its path) */
    outside?: boolean;
  }
  /** the options of a write through the SQLite repository (sqlite-repository.ts): the command's id, kept across retries, and the revision it expects */
  interface SqliteWriteOptions {
    commandId: unknown;
    expectedRevision?: unknown;
  }
  /** a custom field's definition once saved: it has an id (sqlite-records.ts addCustomDefinition, db.ts addCustomField) */
  interface CustomFieldDef {
    id?: string;
  }
  /** a lap of a lap race in an older database: it counts for the mileage of its car (car-statistics.ts) */
  interface LapFields {
    sessionId?: string;
    driverId?: string;
    carId?: string;
    teamId?: string;
    trackId?: string;
    /** the lane, from 1 */
    lane?: number;
    lapNumber?: number;
    /** the lap time (ms) */
    time: number;
    date?: string;
    pit?: boolean;
    redFlag?: boolean;
    invalid?: boolean;
    tooSlow?: boolean;
    /** not counted for the track records, or for the personal bests */
    noTrackRecord?: boolean;
    noPersonalBest?: boolean;
    /** recorded by another source */
    readOnly?: boolean;
    [extra: string]: unknown;
  }
  /** a call of the announcer (rallycalls.ts CALLS): its words, and the values they may use */
  interface AnnouncerCall {
    id: string;
    group: string;
    label?: string;
    section?: string;
    vars?: string[];
    lines?: string[];
    defaultOn?: boolean;
    added?: boolean;
  }
}
