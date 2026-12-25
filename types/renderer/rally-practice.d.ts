// The shapes of the racer's side of SlotForge Rally (renderer/practice/): practice runs and their ghost, personal bests, the garage, the statistics of a
// driver and the stage file (.sfstage).
declare namespace SF {
  /** a point a run passed: 'L1S1', 'L1', … 'F' (RallyRun.points) */
  interface PracticePoint {
    key: string;
    cumUs: number;
  }
  /** a point of a stage in the order of the run, with where it lies (0 = start, 1 = finish) */
  interface PracticeSpot {
    key: string;
    label: string;
    at: number;
  }
  type PracticeGhostKind = 'pb' | 'record' | 'class' | 'run' | 'shared' | 'none';
  interface PracticeGhost {
    kind: PracticeGhostKind;
    /** 'My practice PB' */
    label: string;
    /** whose and when: '21 Dec · Tarmac soft' */
    who: string;
    us: number;
    points: PracticePoint[];
  }
  /** a run on its way against its ghost, at one moment */
  interface PracticeChase {
    /** the difference at the last point both passed (+ = slower); null: before the first */
    deltaUs: number | null;
    /** the point it was measured at */
    key: string | null;
    /** where both are now (0 … 1) */
    ghostAt: number;
    meAt: number;
    /** how far the ghost is behind (+) or ahead (−), in metres */
    gapM: number;
  }
  /** a line of the run history with what practice needs of it */
  type PracticeRow = RallyRunRow;
  interface PracticeSpotRow {
    key: string;
    label: string;
    us: number | null;
    sectorUs: number | null;
    /** the PB and the record at this point */
    pbUs: number | null;
    recordUs: number | null;
    toPbUs: number | null;
    toRecordUs: number | null;
    /** the quickest this sector was ever driven with this car */
    bestSector: boolean;
  }
  interface PracticeCell {
    us: number;
    /** the difference with the stage record (or the class record); null: there is none */
    gapUs: number | null;
    best: RallyBestRow;
    /** the quickest car of this stage */
    quickest: boolean;
    /** this run is the stage record */
    record: boolean;
  }
  interface PracticeTableRow {
    stage: RallyStage;
    cells: Record<string, PracticeCell>;
    record: RallyRecordRow | null;
  }
  interface PracticeSpread {
    n: number;
    min: number;
    q1: number;
    median: number;
    q3: number;
    max: number;
  }
  /** what the page knows of a stage: its record, the engine's stage with the rules in force, and what tells its runs apart */
  interface PracticeStage {
    id: string;
    name: string;
    record: Record<string, any>; // any: the record of the database
    stage: RallyStage;
    cfg: RallyStageCfg;
    variant: string;
    lapM: number;
    names: string[];
  }

  // ---- the stage file ----
  interface StageFileRecord {
    us: number;
    className: string;
    driver: string;
    car: string;
    wall: number;
  }
  interface StageFileRun {
    us: number;
    driver: string;
    car: string;
    setup: string;
    wall: number;
    points: PracticePoint[];
  }
  /** a stage with what the owner sent along, checked */
  interface StageFile {
    name: string;
    /** the fields of the stage as a record of the database has them */
    stage: Record<string, any>; // any: the checked fields of the stage, by their key
    app: string;
    made: number;
    records: StageFileRecord[];
    runs: StageFileRun[];
  }
  /** what an imported stage keeps of the file on its own record (tracks.shared): never mixed with the results of this club */
  interface StageShared {
    from: string;
    at: number;
    records: StageFileRecord[];
    runs: StageFileRun[];
  }

  // ---- my statistics ----
  interface MyEvent {
    eventId: string;
    name: string;
    date: string;
    state: RallyEventState;
    /** the entry that is counted (the best placed one of this driver) */
    entryId: string;
    carId: string;
    classId: string;
    className: string;
    pos: number | null;
    classPos: number | null;
    label: string;
    totalUs: number;
    /** how its rulebook writes times */
    timing?: RallyShow & { longTimes?: 'clock' | 'seconds' };
    gapUs: number | null;
    after: number;
    of: number;
    stages: MyStage[];
    /** the others that night: what a rival is compared with */
    others: {
      driverId: string;
      driverName: string;
      stages: { stageId: string; stage: number; us: number | null; status: RallyStatus }[];
    }[];
  }
  interface MyStage {
    stage: number;
    stageId: string;
    name: string;
    colour?: string;
    type: string;
    surface: string;
    us: number | null;
    status: RallyStatus;
    pos: number | null;
    classPos: number | null;
    gapUs: number | null;
    carId: string;
    /** made by hand, and the rulebook of that rally keeps such times out of the bests */
    noBest?: true;
  }
}
declare namespace SF {
  // ---- a practice session (practicesession.ts) ----
  type PracticePhase = 'ready' | 'gap' | 'warmup' | 'armed' | 'countdown' | 'jump' | 'running';
  interface PracticeWant {
    stage: PracticeStage;
    driver: Record<string, any>; // any: a record of the database
    car: Record<string, any>; // any: a record of the database
    /** the class of the car, when it has one */
    cls: Record<string, any> | null; // any: a record of the database
    setup: string;
    rulebook: unknown;
    /** the lights, the jump start rule and the max time of the rulebook; off: quick lights, a jump start always starts again, ten minutes */
    conditions: boolean;
    /** laps before the first run */
    warmup: number;
    /** runs back to back */
    runs: number;
    gapSec: number;
    /** a made-up car drives: nothing is kept */
    virtual: boolean;
  }
  /** a run that is over */
  interface PracticeDone {
    eventId: string;
    runId: string;
    us: number | null;
    status: RallyStatus | null;
    points: PracticePoint[];
    jump: boolean;
    setup: string;
    wall: number;
    /** driven on the virtual hall */
    sim: boolean;
  }
  /** what rally-home sends (its practice card) */
  interface PracticeStart {
    stageId?: string;
    driverId?: string;
    carId?: string;
    setup?: string;
    warmup?: number;
    runs?: number;
    ghost?: boolean;
    /** one run of the history as the ghost */
    ghostRun?: { us: number; who: string; points: PracticePoint[] };
  }
}
