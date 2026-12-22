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
    snapshot: RallyHallSnapshot;
    /** when it was written (epoch ms) */
    wall: number;
    records?: HallRecords;
    /** it ran on the virtual hall */
    virtual?: boolean;
  }
  interface HallStore {
    kind: 'app' | 'local' | 'memory';
    /** an accepted run (or a corrected one): the same run again replaces it */
    saveRun(eventId: string, run: RallyRunRecord, result: RallyResult | null): Promise<void>;
    saveEvent(event: RallyEvent): Promise<void>;
    /** a line of the audit trail (its id is unique in the event) */
    addCorrection(eventId: string, line: RallyAuditEntry): Promise<void>;
    saveCheckpoint(c: HallCheckpoint): Promise<void>;
    loadCheckpoint(): Promise<HallCheckpoint | null>;
    clearCheckpoint(): Promise<void>;
    /** a save that failed: keep it somewhere it can be put back from */
    rescue(what: { eventId: string; runs: RallyRunRecord[]; audit: RallyAuditEntry[]; why: string }): Promise<void>;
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
