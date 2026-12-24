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
    /** the service stops, all of them; left out: they stay as they are */
    service?: RallyServiceRow[];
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
    /** of this event, or without one the newest */
    loadCheckpoint(eventId?: string): Promise<HallCheckpoint | null>;
    clearCheckpoint(eventId: string): Promise<void>;
    /** results that could not be saved go to a file that can be imported; gives its path ('' : it is not in a file). key: the same one writes the same file again */
    rescue(what: {
      key?: string;
      context?: RallyContext;
      event: RallyEvent;
      rulebook: unknown;
      runs: RallyRunRecord[];
      audit: RallyAuditEntry[];
    }): Promise<string>;
    /** the times to beat, from before this rally; rulebook: the one the rally is driven by */
    records(event: RallyEvent, rulebook?: unknown): Promise<HallRecords>;
  }

  // ---- the timing (halltiming.ts) ----
  interface HallTimingOptions {
    /** the settings of now (stageSources, backupKeys) */
    settings: () => Settings;
    /** the key of a stage is pressed (HallDevices.keyboard.press); without it the press goes straight to the engine */
    press?: (stage: number) => void;
    /** for the virtual hall */
    noise?: Partial<RallySimNoise>;
    references?: Record<number, RallySimReference>;
  }
  /** what times a stage, in words for its desk */
  interface HallSource {
    /** the instance ('board:A', 'ds'), '' when nothing times the stage */
    id: string;
    kind: string;
    /** 'Hall board' */
    name: string;
    /** 'Mega · COM3' */
    detail: string;
    state: StageHardware['level'];
    /** a few letters: '4 ms', 'older sketch', 'lost · F4 times it' */
    text: string;
    /** everything that is wrong with it, as the Status Light says it */
    why: string;
    /** 'lap beam', 'start · split 1 · finish' */
    inputs: string;
    /** 'lights · power', 'no lights/power' */
    outputs: string;
    lights: boolean;
    power: boolean;
    /** the stage is timed by its key */
    byHand: boolean;
    /** the moment of the last crossing (epoch ms) */
    lastPass: number | null;
    key: string;
    /** the key counts now */
    keyNow: boolean;
  }
  /** a source of tonight with its stages, for the bar */
  interface HallSourcePill {
    id: string;
    kind: string;
    name: string;
    detail: string;
    stages: number[];
    state: StageHardware['level'];
    text: string;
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
    /** one desk per stage; two cars at once: the lane that is chosen (lanes() has both) */
    view: RallyHallView;
    lanes?(stage: number): RallyHallDeskView[];
    results: RallyResult[];
    standings: RallyStandings;
    where: RallyWhereNow[];
    rows(stage: number): RallyStageRow[];
    records: HallRecords;
    source(stage: number): HallSource | null;
    sources: HallSourcePill[];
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
  /** a pad of the Director page on a phone */
  type DirectorPad = HallCapId | 'dnf' | 'correct' | 'points';
  type HallReasonGroup = 'time' | 'type' | 'cards' | 'penalty' | 'void' | 'max' | 'dnf' | 'more';
  /** a word for a marshal note; a word of the club has the kind 'other' */
  interface HallNoteWord {
    kind: RallyNote['kind'];
    label: string;
  }
  /** what a key can be chosen for: the caps, and the two buttons of the hall */
  type HallKeyId = HallCapId | 'slot' | 'announce';
  type HallKeyHit =
    | { on: 'desk'; cap: HallCapId }
    | { on: 'focus'; stage: number }
    | { on: 'timing'; stage: number; act?: 'undo' | 'type' }
    | { on: 'nextDesk' }
    | { on: 'pickCar' }
    | { on: 'hall'; what: 'slot' | 'announce' | 'screen' | 'stop' };
}
