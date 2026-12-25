// The shapes of the Database pages of the rally (renderer/library/): the figures of a stage, a car, a driver and a class from the rallies of the club.
declare namespace SF {
  /** a stage run of a rally of the club (never a simulated one, never practice) */
  interface LibraryRun {
    eventId: string;
    /** the result of its rally is final: only then it counts for wins and gaps */
    final: boolean;
    runId: string;
    entryId: string;
    no: number;
    stageId: string;
    variant: string;
    /** metres of one lap of the stage when it was driven (a crossover: both lanes); null: nobody wrote it down */
    lapM: number | null;
    driverId: string;
    carId: string;
    classId: string;
    status: RallyStatus;
    /** the measured time (the one records go by) */
    us: number | null;
    /** made by hand, and its rulebook keeps such a time out of the bests */
    noBest?: true;
    /** the counted time behind the stage winner */
    gapUs: number | null;
    win: boolean;
    classWin: boolean;
    /** the notes 'Deslot' of the marshal on this run */
    deslots: number;
    wall: number | null;
  }
  /** an entry in a rally: where it finished */
  interface LibraryEntry {
    eventId: string;
    eventName: string;
    date: string;
    final: boolean;
    entryId: string;
    no: number;
    driverId: string;
    driverName: string;
    carId: string;
    carName: string;
    classId: string;
    className: string;
    pos: number | null;
    label: string;
    classPos: number | null;
    totalUs: number;
    /** how the rulebook of that rally writes a total */
    timing: Pick<RallyCfg['timing'], 'dp' | 'display' | 'longTimes'>;
    gapUs: number | null;
    runs: number;
    stageWins: number;
    maxTimes: number;
  }
  interface LibraryFigures {
    runs: number;
    maxTimes: number;
    deslots: number;
    stageWins: number;
    classStageWins: number;
    /** rallies with a run, and how many of them are final */
    events: number;
    finals: number;
    wins: number;
    classWins: number;
    /** the average time behind the stage winner, over the runs with a time in final rallies */
    gapUs: number | null;
    /** stage records held now, per class; and how many of them are the overall record too */
    held: number;
    heldOverall: number;
    firstWall: number;
    lastWall: number;
  }
  /** a record of the Record Book with how long it stood */
  interface LibraryRecord extends RallyRecordRow {
    /** days it stood, or stands now */
    days: number;
    /** faster than the one before; null: the first */
    byUs: number | null;
  }
  /** the runs of a stage on one length */
  interface LibraryStageStats {
    variant: string;
    lapM: number | null;
    runs: number;
    /** the runs on another length, which are in none of these figures */
    left: number;
    /** of these runs: the ones without a length */
    unknown: number;
    timed: number;
    maxTimes: number;
    events: number;
    bestUs: number | null;
    avgUs: number | null;
    medianUs: number | null;
    slowestUs: number | null;
    /** the standard deviation */
    spreadUs: number | null;
    /** the times, fastest first */
    times: number[];
  }
  interface LibraryPerStage {
    stageId: string;
    variant: string;
    /** the length of the stage now, which these figures are of; null: nobody knows */
    lapM: number | null;
    /** the personal best (as the storage keeps it) */
    bestUs: number | null;
    runs: number;
    /** the runs on another length of the stage: not in these figures */
    left: number;
    maxTimes: number;
    stageWins: number;
    avgUs: number | null;
    gapUs: number | null;
  }
  /** what a sheet of the Database says about a driver, a team or a stage (database/sheets.ts) */
  interface SheetRecord {
    runs: number;
    events: number;
    stageWins: number;
    classWins: number;
    records: number;
    first: number;
    record: string;
    holder: string;
  }
  interface LibraryTonight {
    eventId: string;
    name: string;
    stages: { id: string; stage: number; colour?: string }[];
  }
}
