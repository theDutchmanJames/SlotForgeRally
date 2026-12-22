// The shapes of Hall Control (renderer/hall/): what the screen draws from (HallScene), the adapters to the storage (HallStore) and to the timing sources
// (HallSource), the ten key caps of a desk. The engine's own shapes are in rally-run.d.ts and rally-event.d.ts.
declare namespace SF {
  /** a stage record of the Record Book */
  interface HallRecord {
    us: number;
    /** null: the overall record */
    classId: string | null;
    name: string;
    no?: number;
    car?: string;
    /** 'YYYY-MM-DD' */
    date?: string;
  }
  type HallRecords = Record<number, HallRecord[]>;

  // ---- storage (hallstore.ts) ----
  /** a hall that was open when the app stopped */
  interface HallCheckpoint {
    eventId: string;
    /** when it was written (epoch ms) */
    wall: number;
    snapshot: RallyHallSnapshot;
  }
  interface HallEventSave {
    /** made once for this save, and used again when it is tried again */
    saveKey: string;
    event: RallyEvent;
    rulebook: unknown;
    audit: RallyAuditEntry[];
  }
  interface HallRunSave {
    saveKey: string;
    eventId: string;
    /** the whole record: its attempts, raw crossings and corrections */
    run: RallyRunRecord;
    audit: RallyAuditEntry[];
  }
  /** a correction on a run that is saved already and only has this one more */
  interface HallCorrectionSave {
    saveKey: string;
    eventId: string;
    runId: string;
    correction: RallyCorrection;
    audit: RallyAuditEntry[];
  }
  /** an event of the storage that can be opened */
  interface HallEventRow {
    eventId: string;
    name: string;
    date: string;
    state: RallyEventState;
    runsDone: number;
  }
  /** A save that did not work throws; with `retry: false` on the error, trying it again makes no sense. */
  interface HallStore {
    kind: 'app' | 'local' | 'memory';
    /** the event comes before its runs */
    saveEvent(save: HallEventSave): Promise<void>;
    /** an accepted run, and again when an attempt of it changed */
    saveRun(save: HallRunSave): Promise<void>;
    saveCorrection(save: HallCorrectionSave): Promise<void>;
    /** the events that are not final, the newest first */
    events(): Promise<HallEventRow[]>;
    /** a stored event as a hall can be opened from it; null: it is not there */
    loadEvent(eventId: string): Promise<RallyHallSnapshot | null>;
    saveCheckpoint(snapshot: RallyHallSnapshot): Promise<void>;
    /** the newest one */
    loadCheckpoint(): Promise<HallCheckpoint | null>;
    clearCheckpoint(eventId: string): Promise<void>;
    /** results that could not be saved go to a file that can be imported; gives its path */
    rescue(what: { event: RallyEvent; rulebook: unknown; runs: RallyRunRecord[]; audit: RallyAuditEntry[] }): Promise<string>;
    records(event: RallyEvent): Promise<HallRecords>;
  }

  // ---- timing sources (hallsources.ts) ----
  interface HallSink {
    crossing(c: RallyCrossing & { stage: number }): void;
    status(s: RallyStatusEvent & { stage: number }): void;
    nowUs(): number;
  }
  /** what a source can do on one stage, in words for the desk */
  interface HallSourceFacts {
    /** 'lap beam', 'start · split 1 · finish' */
    inputs: string;
    /** 'lights · power', 'no lights/power' */
    outputs: string;
    lights: boolean;
    power: boolean;
  }
  /** a device that times one or more stages (the registry of WP3 gives these) */
  interface HallSource {
    id: string;
    kind: 'board' | 'ds' | 'trackmate' | 'keyboard' | 'virtual';
    /** 'Board A' */
    name: string;
    /** 'Mega · COM3' */
    detail: string;
    stages: number[];
    status(): { state: 'ok' | 'warn' | 'off'; text: string };
    facts(stage: number): HallSourceFacts;
    start(sink: HallSink): void;
    stop(): void;
    /** an output of the engine for one of its stages */
    command(c: RallyDeskCommand, nowUs: number): void;
    /** what the desk of a stage does now (only the virtual hall needs it: it drives the cars) */
    desk?(d: HallDeskHint): void;
    /** called at least every 50 ms */
    tick?(nowUs: number): void;
    /** the moment of the last crossing (epoch ms) */
    lastPass?(stage: number): number | null;
  }
  interface HallDeskHint {
    stage: number;
    state: RallyDeskState;
    entryId: string | null;
    attempt: number | null;
    /** when the run's clock started */
    startUs: number | null;
    held: boolean;
  }

  // ---- the clock ----
  interface HallClock {
    nowUs(): number;
    wall(): number;
    /** 1: real time; 0: frozen */
    rate(r?: number): number;
    advance(ms: number): void;
  }

  // ---- what the screen draws from ----
  interface HallMessage {
    text: string;
    tone: 'info' | 'warn' | 'bad';
    /** gone after this moment (µs of the app clock) */
    untilUs: number;
  }
  interface HallScene {
    event: RallyEvent;
    cfg: RallyCfg;
    cfgOf(stage: number): RallyStageCfg;
    view: RallyHallView;
    results: RallyResult[];
    standings: RallyStandings;
    where: RallyWhereNow[];
    rows(stage: number): RallyStageRow[];
    records: HallRecords;
    source(stage: number): HallSource | null;
    sources: HallSource[];
    /** when the car on the stage was called (µs of the app clock) */
    calledUs(stage: number): number | null;
    message(stage: number): HallMessage | null;
    entry(id: string | null | undefined): RallyEntry | null;
    run(runId: string | null | undefined): RallyRunRecord | null;
    photo(driverId: string): string;
    focus: number;
    /** saves that did not work */
    unsaved: number;
  }

  // ---- the keys (hallkeys.ts) ----
  type HallCapId = 'call' | 'practice' | 'start' | 'stop' | 'max' | 'accept' | 'rerun' | 'next' | 'note' | 'type';
  /** what a cap does: engine commands one after the other, or something of the screen */
  type HallDo = { commands: RallyCommandName[] } | { pad: 'note' | 'type' | 'rerun' | 'review' | 'call' | 'callAgain' };
  interface HallCap {
    id: HallCapId;
    key: string;
    label: string;
    enabled: boolean;
    /** the next action of this desk */
    act: boolean;
    does: HallDo | null;
  }
  type HallKeyHit =
    | { on: 'desk'; cap: HallCapId }
    | { on: 'focus'; stage: number }
    | { on: 'timing'; stage: number }
    | { on: 'nextDesk' }
    | { on: 'pickCar' }
    | { on: 'hall'; what: 'slot' | 'announce' | 'screen' | 'stop' };
}
