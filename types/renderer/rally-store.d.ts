// The shapes of the rally storage (sqlite-rally.ts, rally-read.ts, rally-transfer.ts, rally-ipc.ts) and of the rally part of window.api (preload.js).
// The engine's own records (SF.RallyEvent, SF.RallyRunRecord, ...) are stored as they are: rally-run.d.ts and rally-event.d.ts.
declare namespace SF {
  // ---- what is saved ----
  type RallyContext = 'event' | 'practice';
  /** where a time came from: a rally board, a timing box (DS, Trackmate), the keyboard, typed at the desk, a paper time card, the hall simulator */
  type RallySourceKind = 'board' | 'box' | 'keyboard' | 'typed' | 'paper' | 'sim';
  /** a run with what the app knows about it besides the engine's record */
  interface RallyRunInput {
    run: RallyRunRecord;
    /** the named setup the car ran with */
    setupName?: string;
    /** what the track was like, as the racer or the desk noted it */
    conditions?: string;
  }
  /** a stop at service (WP8): one row per entry per loop */
  interface RallyServiceRow {
    entryId: string;
    loop: number;
    card: RallyServiceCard;
    minutes?: number | null;
    lateMin?: number | null;
    penaltySec?: number | null;
  }
  interface RallyEventSave {
    /** made once for this save and used again when it is retried */
    saveKey: string;
    /** 'practice': a practice session (its event has the stage and the cars in it); its runs never count for records. Default 'event' */
    context?: RallyContext;
    event: RallyEvent;
    /** the rulebook as the event uses it (a full copy); null: the default rulebook */
    rulebook?: unknown;
    /** the revision this save is based on (from the last answer or read): another one is refused as a conflict */
    expectedRevision?: number;
    /** the audit trail of the hall: the lines that are not stored yet are added */
    audit?: RallyAuditEntry[];
    /** runs that change with it (after a recalculation), in the same transaction */
    runs?: RallyRunInput[];
    /** the service stops, all of them (WP8); left out: they stay as they are */
    service?: RallyServiceRow[];
    /** the state of the hall, in the same transaction */
    checkpoint?: RallyHallSnapshot;
  }
  interface RallyRunSave extends RallyRunInput {
    /** made once per accepted run and used again when the save is retried */
    saveKey: string;
    eventId: string;
    audit?: RallyAuditEntry[];
    checkpoint?: RallyHallSnapshot;
  }
  interface RallyCorrectionSave {
    saveKey: string;
    eventId: string;
    runId: string;
    /** the correction a hall made (hall.correct, hall.undo): the last one of the run ... */
    correction?: RallyCorrection;
    audit?: RallyAuditEntry[];
    checkpoint?: RallyHallSnapshot;
    /** ... or one to make here, for an event no hall has open */
    input?: RallyCorrectionInput;
    /** ... or the id of a correction to undo here */
    undo?: string;
    /** the reason of the undo */
    reason?: string;
    /** with input and undo: who and when */
    by?: string;
    wall?: number;
  }
  interface RallyRemove {
    saveKey: string;
    eventId: string;
    /** rally:run-remove only */
    runId?: string;
  }
  /** a record this run set (classId '': overall) */
  interface RallyNewRecord {
    classId: string;
    us: number;
    previousUs: number | null;
  }
  interface RallyEventSaved {
    eventId: string;
    revision: number;
    summary: RallyEventSummary;
  }
  interface RallyRunSaved {
    eventId: string;
    runId: string;
    revision: number;
    result: RallyResult | null;
    records: RallyNewRecord[];
  }
  interface RallyRemoved {
    eventId: string;
    runId?: string;
    /** how many runs went */
    runs: number;
  }
  /** the answer of every write: nothing was saved when ok is false */
  type RallySaved<T> =
    | ({ ok: true } & T)
    | {
        ok: false;
        error: string;
        code: RallyErrorCode;
        /** try the same save (the same saveKey) again: it may be saved after all, and is never saved twice */
        retry: boolean;
      };
  type RallyErrorCode =
    | 'RALLY_NEEDS_SQLITE'
    | 'RALLY_INVALID'
    | 'RALLY_NO_EVENT'
    | 'RALLY_NO_RUN'
    | 'RALLY_LOCKED'
    | 'RALLY_STALE'
    | 'RALLY_CONFLICT'
    | 'RALLY_STORAGE';

  // ---- what is read ----
  interface RallyEventSummary {
    stages: number;
    /** entries that are checked in */
    cars: number;
    runsDone: number;
    /** the first of the standings */
    leader: { entryId: string; no: number; driverId: string; driverName: string; carName: string; classId: string; totalUs: number } | null;
    /** the first of every class (not in a summary that was made before Home counted them) */
    classes?: { classId: string; driverId: string; driverName: string; carName: string }[];
  }
  // ---- what the cards of Home count (rally:home) ----
  interface RallyHomeWins {
    runs: number;
    rallyWins: number;
    classWins: number;
    stageWins: number;
  }
  interface RallyHomeDriver extends RallyHomeWins {
    driverId: string;
    driverName: string;
    year: RallyHomeWins;
  }
  interface RallyHomeCar {
    carId: string;
    carName: string;
    runs: number;
    distanceM: number;
    runsYear: number;
    distanceYear: number;
    /** its last run (epoch ms) */
    last: number;
  }
  /** the best time of a driver and car on a stage since Monday */
  interface RallyHomeWeekRow extends Pick<
    RallyRunRow,
    | 'context'
    | 'stageId'
    | 'stageName'
    | 'variant'
    | 'driverId'
    | 'driverName'
    | 'carId'
    | 'carName'
    | 'classId'
    | 'className'
    | 'setupName'
  > {
    us: number;
    wall: number;
  }
  interface RallyHomeFigures {
    rallies: number;
    /** the date of the first rally, '' without one */
    since: string;
    runs: number;
    /** the stages that were driven */
    stages: number;
    laps: number;
    distanceM: number;
    /** runs per week, the last 12 weeks (this week last) */
    weeks: number[];
    drivers: RallyHomeDriver[];
    /** the car with the most runs first */
    cars: RallyHomeCar[];
    week: RallyHomeWeekRow[];
  }
  interface RallyEventRow {
    eventId: string;
    context: RallyContext;
    name: string;
    date: string;
    state: RallyEventState;
    /** driven by the hall simulator: never in records, personal bests or the run history */
    simulated: boolean;
    championship: { id: string; round: number } | null;
    summary: RallyEventSummary;
    revision: number;
    updatedAt: number;
    /** when its last run ended (the clock of the wall); null: nothing was driven. Unlike updatedAt it is the same after a restore or in a copy */
    lastRunAt: number | null;
    /** when it starts (or started); null: no time was set */
    startAt: number | null;
  }
  interface RallyBestsRequest {
    context?: RallyContext;
    driverId?: string;
    carId?: string;
    stageId?: string;
    /** only these drivers, each in this car (the entries of a rally) */
    crews?: { driverId: string; carId: string }[];
    top?: boolean;
    /** without the runs of this event: what a driver had before it */
    except?: string;
    /** without the practice that was driven with "Practice records: not kept" (for the Record Book; personal bests take every run) */
    kept?: boolean;
  }
  type RallyCount = { runs: number; last: number };
  /** by the id of the driver, the car and the stage; one without a run is not in it */
  interface RallyCounts {
    drivers: Record<string, RallyCount>;
    cars: Record<string, RallyCount>;
    stages: Record<string, RallyCount>;
  }
  /** the runs with a time of one driver with one car on one stage in one month, on one length of the stage */
  interface RallyProgressRow {
    context: RallyContext;
    stageId: string;
    stageName: string;
    variant: string;
    lapM: number | null;
    carId: string;
    carName: string;
    /** the class it was driven in */
    classId: string;
    className: string;
    /** driven on the stage as it is now */
    now: boolean;
    /** '2026-12', by the clock of this computer */
    month: string;
    bestUs: number;
    avgUs: number;
    runs: number;
  }
  interface RallyEventRead {
    eventId: string;
    context: RallyContext;
    event: RallyEvent;
    rulebook: unknown;
    audit: RallyAuditEntry[];
    /** the highest audit number: `seq` for a hall that goes on with this event */
    seq: number;
    service: RallyServiceRow[];
    summary: RallyEventSummary;
    revision: number;
  }
  /** what RallyStandings.* and RallyHall.create need: standings(event, runs, cfg), with cfg = RallyRulebook.resolve(rulebook, event.overrides).cfg */
  interface RallyStandingsInput {
    event: RallyEvent;
    rulebook: unknown;
    /** without their raw crossings (raw: []), unless they were asked for */
    runs: RallyRunRecord[];
    revision: number;
  }
  interface RallyMatrixInput extends RallyStandingsInput {
    /** the records of its stages as they stand now */
    records: RallyRecordRow[];
  }
  interface RallyRecordRow {
    stageId: string;
    stageName: string;
    /** what makes times comparable: 'lapLoop/3/standing' (type, laps, start) */
    variant: string;
    /** '': overall */
    classId: string;
    className: string;
    us: number;
    previousUs: number | null;
    wall: number;
    eventId: string;
    eventName: string;
    /** the event is not final yet: the record can still change */
    provisional: boolean;
    runId: string;
    entryId: string;
    driverId: string;
    driverName: string;
    carId: string;
    carName: string;
    /** the class of the car (an overall record has one too) */
    carClassId: string;
    /** a hand time */
    manual: boolean;
    /** metres of one lap of the stage when it was driven (a crossover: both lanes); null: nobody wrote it down */
    lapM: number | null;
    /** the record now, on the length the stage has now; false: an earlier one, or one of another length */
    current: boolean;
  }
  interface RallyBestRow {
    context: RallyContext;
    driverId: string;
    driverName: string;
    carId: string;
    carName: string;
    stageId: string;
    stageName: string;
    variant: string;
    /** how long a lap was then (metres); a stage of another length starts new personal bests */
    lapM: number | null;
    /** driven on the length the stage has now (or nobody wrote the length down); only a time of another length says false */
    now?: boolean;
    us: number;
    wall: number;
    eventId: string;
    runId: string;
    setupName: string;
    /** a time made by hand */
    manual?: true;
    /** how many runs with a time */
    runs: number;
  }
  /** a line of the run history (without simulated runs) */
  interface RallyRunRow {
    context: RallyContext;
    eventId: string;
    eventName: string;
    runId: string;
    entryId: string;
    no: number | null;
    stage: number;
    stageId: string;
    stageName: string;
    variant: string;
    driverId: string;
    driverName: string;
    carId: string;
    carName: string;
    classId: string;
    className: string;
    status: RallyStatus | null;
    accepted: boolean;
    measuredUs: number | null;
    stageUs: number | null;
    shownUs: number | null;
    wall: number | null;
    acceptedAt: number | null;
    source: RallySourceKind | null;
    setupName: string;
    conditions: string;
    /** in the run history: whether it can be a personal best */
    counts?: boolean;
    /** a time made by hand: the rulebook can keep it out of the personal bests */
    manual?: true;
    lapM?: number | null;
    /** every point it passed with its time from the start, when they were asked for (RallyRun.points) */
    points?: { key: string; cumUs: number }[];
    /** every timed attempt that ended, when they were asked for; none counts when all were voided, or when a typed time does */
    tries?: { end: RallyAttemptEnd; us: number | null; counts: boolean }[];
  }
  interface RallyRunDetail extends RallyRunRow {
    /** the whole record, every raw crossing in it */
    run: RallyRunRecord;
    /** the result as the standings have it */
    result: RallyResult | null;
    attempts: {
      n: number;
      kind: 'practice' | 'timed';
      end: RallyAttemptEnd;
      /** the voided attempt this one is the re-run of */
      rerunOf: number | null;
      crossings: RallyCrossing[];
    }[];
    corrections: {
      id: string;
      kind: string;
      by: string;
      wall: number;
      reason: string;
      undoneBy: string | null;
      before: unknown;
      after: unknown;
    }[];
    audit: RallyAuditEntry[];
  }
  interface RallyRunsRequest {
    context?: RallyContext;
    driverId?: string;
    carId?: string;
    stageId?: string;
    /** the start number, and the number of the stage in its rally */
    no?: number;
    stage?: number;
    /** a shown time from … up to (not with) … */
    fromUs?: number;
    toUs?: number;
    /** 1 … 200, default 50 */
    limit?: number;
    /** `next` of the page before */
    after?: { wall: number; id: string };
    /** with the points of every run */
    points?: boolean;
    /** with every time the car drove it (RallyRunRow.tries); a run that was voided and has no result yet is then in the page too */
    tries?: boolean;
    /** also the cars whose total of a rally is from `fromUs` up to `toUs` (RallyRunsPage.totals) */
    totals?: boolean;
  }
  /** what the stage times of a car in a rally add up to, as they are shown */
  interface RallyTotalRow {
    eventId: string;
    eventName: string;
    entryId: string;
    no: number | null;
    driverName: string;
    carName: string;
    className: string;
    stages: number;
    us: number;
  }
  interface RallyRunsPage {
    runs: RallyRunRow[];
    totals?: RallyTotalRow[];
    next: { wall: number; id: string } | null;
  }
  interface RallyCheckpoint {
    eventId: string;
    context: RallyHallSnapshot['context'];
    name: string;
    wall: number;
    snapshot: RallyHallSnapshot;
  }

  // ---- files ----
  interface RallyBundleRun extends RallyRunInput {
    acceptedAt?: number | null;
    /** before and after of its corrections, by their id */
    changes?: Record<string, { before: unknown; after: unknown }>;
  }
  interface RallyBundleEvent {
    context: RallyContext;
    event: RallyEvent;
    rulebook: unknown;
    audit?: RallyAuditEntry[];
    service?: RallyServiceRow[];
    runs: RallyBundleRun[];
  }
  /** the rally results in a backup, an export file or a rescued results file (records are worked out again from the runs) */
  interface RallyBundle {
    v: number;
    events: RallyBundleEvent[];
    /** backups only */
    checkpoints?: { wall: number; snapshot: RallyHallSnapshot }[];
  }
  interface RallyRescue {
    /** made once for a series of saves that fail: with the same key the same file is written again */
    key?: string;
    context?: RallyContext;
    event: RallyEvent;
    rulebook?: unknown;
    /** the runs that are not saved, or all of hall.runs() */
    runs: RallyRunInput[];
    audit?: RallyAuditEntry[];
  }

  // ---- window.api ----
  interface RallyApi {
    /** whether rally results can be saved here; message says what to do when they cannot */
    rallyStatus(): Promise<{ available: boolean; message: string }>;
    rallyEventSave(save: RallyEventSave): Promise<RallySaved<RallyEventSaved>>;
    rallyEventRemove(remove: RallyRemove): Promise<RallySaved<RallyRemoved>>;
    rallyRunSave(save: RallyRunSave): Promise<RallySaved<RallyRunSaved>>;
    rallyRunRemove(remove: RallyRemove): Promise<RallySaved<RallyRemoved>>;
    /** a setup of a car has another name: its runs follow */
    rallySetupRename(save: { saveKey: string; carId: string; from: string; to: string }): Promise<RallySaved<{ runs: number }>>;
    rallyCorrectionAdd(save: RallyCorrectionSave): Promise<RallySaved<RallyRunSaved>>;
    rallyCheckpointSave(snapshot: RallyHallSnapshot): Promise<RallySaved<{ eventId: string; wall: number }>>;
    /** without an event id: the newest one */
    rallyCheckpointLoad(eventId?: string): Promise<RallyCheckpoint | null>;
    rallyCheckpointClear(eventId: string): Promise<RallySaved<{ eventId: string }>>;
    /** a save that failed: the results go to a file that Import reads back */
    rallyRescue(rescue: RallyRescue): Promise<{ saved: boolean; path?: string; importable?: boolean; error?: string }>;
    rallyEvents(request?: { context?: RallyContext; championshipId?: string }): Promise<RallyEventRow[]>;
    rallyEvent(eventId: string): Promise<RallyEventRead | null>;
    rallyStandingsInput(eventId: string, options?: { raw?: boolean }): Promise<RallyStandingsInput | null>;
    rallyMatrixInput(eventId: string): Promise<RallyMatrixInput | null>;
    rallyRecords(request?: { stageId?: string; classId?: string; history?: boolean }): Promise<RallyRecordRow[]>;
    /** top: only the fastest of each way of driving a stage as it is now, of all and of each class (the class a car has today) */
    rallyBests(request?: RallyBestsRequest): Promise<RallyBestRow[]>;
    /** how many runs with a time every driver, car and stage has, and when the last one was: without reading the times */
    rallyCounts(): Promise<RallyCounts>;
    rallyProgress(request: { driverId: string }): Promise<RallyProgressRow[]>;
    rallyRuns(request?: RallyRunsRequest): Promise<RallyRunsPage>;
    rallyHome(request?: { now?: number }): Promise<RallyHomeFigures>;
    rallyRun(eventId: string, runId: string): Promise<RallyRunDetail | null>;
  }
}
