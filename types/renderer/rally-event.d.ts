// The shapes of the rally event engine (renderer/rally/: rng, rotation, event, standings, championship and systems/*; ENGINE-SPEC §6–§9). Global types:
// SF.RallyEvent, SF.RallyEntry … Times that end in Us are integer microseconds; `wall` moments are epoch milliseconds. (The run half: rally-run.d.ts.)
declare namespace SF {
  /** one keyed random number in [0, 1) (rng.ts) */
  type RallyDraw = (seed: number | string, kind: string, stage: number | string, subject: number | string) => number;

  // ---- the event (event.ts) ----
  type RallyEventState = 'setup' | 'checkin' | 'running' | 'provisional' | 'final';
  type RallyCheckIn = 'notYet' | 'in' | 'dns' | 'wd';
  /** who does something, and when (the engine reads no clock) */
  interface RallyWho {
    wall: number;
    by: string;
  }
  /** a line of the audit trail; the hall gives it its id */
  interface RallyEventAudit extends RallyWho {
    action: string;
    entryId?: string;
    stage?: number;
    runId?: string;
    before: unknown;
    after: unknown;
    reason: string;
  }
  /** a car as the rules look at it: `firstRallied`, `rearAxleMm` and own fields */
  interface RallyCar {
    carId: string;
    name?: string;
    [field: string]: unknown;
  }
  interface RallyScrutItem {
    id: string;
    /** ticked by the scrutineer … */
    pass?: boolean;
    /** … or measured, judged against the class */
    value?: number;
    /** passed at an earlier check and kept at this one */
    kept?: boolean;
  }
  interface RallyScrutRecord extends RallyWho {
    items: RallyScrutItem[];
    result: 'passed' | 'failed';
    note: string;
  }
  interface RallyParcRecord {
    inWall: number;
    outDueWall: number | null;
    outWall?: number;
  }
  /** a penalty that waits for the car's next run (late out of parc fermé, late from service) */
  interface RallyPending {
    id: string;
    source: 'parcFerme' | 'service';
    label: string;
    sec: number;
  }
  interface RallyEntry {
    entryId: string;
    no: number;
    driverId: string;
    driverName?: string;
    carId: string;
    carName?: string;
    classId: string;
    groupId: string | null;
    /** 'junior', 'newcomer', own tags */
    tags: string[];
    /** the club of the driver */
    club?: string;
    rtr: boolean;
    /** the entry fee is paid (entries.fee) */
    paid?: RallyWho;
    /** missed: the stages it does not run; later: those its group has had, that it runs all the same; ahead: the missed ones that are still to come for its group */
    late?: { wall: number; missed: number[]; later?: number[]; ahead?: number[] };
    checkIn: RallyCheckIn;
    scrut: RallyScrutRecord[];
    /** the Director let a car start that failed scrutineering */
    letStart?: RallyWho & { reason: string };
    parc: RallyParcRecord[];
    pending?: RallyPending[];
  }
  interface RallyEventStage {
    /** the number in tonight's order, 1…n */
    stage: number;
    id: string;
    name: string;
    colour?: string;
    type: string;
    laps?: number;
    lengthM: number;
    surface: RallySurface;
    scale?: number;
    overrides?: Record<string, unknown>;
    /** other laps, or the other way round, than the stage of the Database: in this rally only */
    use?: { laps?: number; reversed?: true };
    /** its own slot length (minutes) */
    slotMin?: number;
    [other: string]: unknown;
  }
  interface RallyGroup {
    id: string;
    driverIds: string[];
  }
  interface RallyEvent {
    id: string;
    name: string;
    date: string;
    rulebookId: string;
    overrides: Record<string, unknown>;
    stages: RallyEventStage[];
    classes: RallyClass[];
    entries: RallyEntry[];
    groups: RallyGroup[];
    /** drivers who want to be in one group (ids, two or more): used when the groups are made */
    keepTogether: string[][];
    rotation: RallyRotation | null;
    /** hand-made run orders by "stage@slot" (rotation.ts orderKey) */
    runOrders: Record<string, string[]>;
    state: RallyEventState;
    seed: number;
    /** the planned start of slot 1, and extra breaks */
    startWall: number | null;
    breaks: RallyBreak[];
    /** the slot that runs now (1…n), 0 before the start */
    slot: number;
    /** when every run had a result (the protest window starts) */
    provisionalAt: number | null;
    /** the Director unlocked the final result: it becomes final again when he publishes it, not by itself (results.finalAfter = lastRun) */
    unlocked?: true;
    protests: { id: string; text: string; open: boolean; runId?: string }[];
    powerStage: number | null;
    championship: { id: string; round: number } | null;
    /** a game weather state per stage, or per stage per slot (weather.from = hand) */
    weather: Record<string, RallyWeatherState | RallyWeatherState[]>;
    /** service cards by "entryId@loop" and the choices before loop 1 by "entryId@0" */
    service: Record<string, RallyServiceCard>;
    /** damage the Director put on a car */
    damage: RallyDamageOrder[];
    simulated?: boolean;
    /** points of a rule plugin that the Director took off (rally/ruling.ts) */
    waived?: string[];
    /** championship points that the Director gave or took in this rally (rally/ruling.ts give) */
    points?: RallyGivenPoints[];
  }

  interface RallyGivenPoints {
    id: string;
    entryId: string;
    pts: number;
    reason: string;
    by: string;
    wall: number;
  }

  // ---- groups and rotation (rotation.ts) ----
  interface RallyBreak {
    afterSlot: number;
    /** such as 'Dinner' */
    name?: string;
    min: number;
  }
  /** a driver as the groups maker sees one */
  interface RallyGroupDriver {
    driverId: string;
    carIds: string[];
    /** the class of the first car */
    classId?: string;
  }
  interface RallyRotation {
    mode: 'golf' | 'fixed';
    how: 'balanced' | 'random';
    seed: number | null;
    slots: number;
    /** the stages and the groups in the order the plan used */
    stages: number[];
    groups: string[];
    /** per slot (index 0 = slot 1): the stage of each group, null = a rest */
    cells: Record<string, number | null>[];
  }
  interface RallyRotationIssue {
    id: 'stageTwice' | 'groupTwice' | 'missing' | 'restTwice' | 'unknownStage';
    level: 'block' | 'warn';
    slot?: number;
    group?: string;
    stage?: number;
    text: string;
  }
  interface RallyOrderIssue {
    id: 'driver' | 'sharedCar' | 'missing' | 'extra';
    /** the place in the order (0-based) of the second car */
    at?: number;
    entryIds: string[];
  }
  interface RallySlotClock {
    slot: number;
    startWall: number;
    endWall: number;
    leftMs: number;
    phase: 'before' | 'stage' | 'changeover' | 'over';
    /** the break that is in this changeover */
    pause?: { min: number; name: string };
  }
  interface RallyLateState {
    startDelayMs: number;
    projectedEndWall: number;
    overrunMs: number;
    lateMs: number;
    lateMin: number;
    amber: boolean;
  }
  /** who holds a stage in a slot (a late group keeps its stage, the group due there waits) */
  interface RallyOccupancy {
    stage: number;
    group: string | null;
    /** the slot the group should have run it in */
    fromSlot: number | null;
    late: boolean;
    waiting: string | null;
  }
  /** who marshals a stage, as entries: for the car that is there (or comes now), and for the one after it; null: nobody */
  interface RallyMarshals {
    now: string | null;
    next: string | null;
  }
  interface RallyWhereNow {
    stage: number;
    state: string;
    group: string | null;
    late: boolean;
    waiting: string | null;
    onStage: string | null;
    next2: string[];
    /** when the stage is free: the group that comes next */
    nextGroup: { group: string; slot: number; startWall: number | null } | null;
    lastFinisher: { entryId: string; result: RallyResult } | null;
    done: number;
    of: number;
    marshal: RallyMarshals;
  }

  // ---- results ----
  type RallyStatus = 'ok' | 'MT' | 'DNF' | 'DNS' | 'NC' | 'WD' | 'EXC';
  interface RallyResultPenalty {
    id?: string;
    label: string;
    us: number;
    source?: string;
    reason?: string;
    removed?: boolean;
    counted?: boolean;
  }
  interface RallyEffect {
    system: string;
    kind: string;
    label: string;
    us: number;
    counted: boolean;
    /** the inputs. showOnly: the difference a Show only system (because) would make to a counted effect; its us can be negative */
    detail: Record<string, unknown>;
  }
  /** the official result of one run, as standings.ts reads it */
  interface RallyResult {
    runId: string;
    entryId: string;
    stage: number;
    /** null: no result yet */
    status: RallyStatus | null;
    measuredUs: number | null;
    stageUs?: number | null;
    shownUs?: number | null;
    penalties?: RallyResultPenalty[];
    effects?: RallyEffect[];
    marks?: { M?: boolean; R?: boolean; edited?: boolean; effects?: boolean; typed?: true };
    accepted?: boolean;
    reason?: string;
    /** cumulative split times from the start, by index (0 = split 1) */
    splits?: (number | null)[];
    /** cumulative times at the lap line (crossover: every half-lap, with its lane) */
    laps?: { cumUs: number | null; lane?: number }[];
    notes?: { kind: string; text?: string; atUs?: number }[];
    wall?: number;
    sim?: boolean;
    /** the result before the game systems changed its status (effects.ts puts it back when they are worked out again) */
    before?: { status: RallyStatus | null; measuredUs: number | null; reason?: string };
    /** the lines of a rule plugin the Director took off (their ids), and the result before the plugin changed its status (rally/ruling.ts) */
    waived?: string[];
    ruled?: { status: RallyStatus | null; measuredUs: number | null; reason?: string; effects?: RallyEffect[] };
    /** no run at all: a stage the car was out for (heavy damage) */
    made?: boolean;
    /** the Director called the car although its group was not due there: the group itself has not moved on */
    ahead?: true;
  }

  /** one line of the Director's final check */
  interface RallyCheckLine {
    id: string;
    level: 'block' | 'look' | 'ok';
    text: string;
    count: number;
    runIds: string[];
  }

  // ---- standings (standings.ts) ----
  interface RallyFilter {
    classId?: string;
    groupId?: string;
    tag?: string;
    club?: string;
    rtr?: boolean;
  }
  /** equal totals: who with, and the rule that decided it ('shared': nothing did) */
  interface RallyTie {
    with: string[];
    decidedBy: RallyTieBreak;
  }
  interface RallyStandingRow {
    entryId: string;
    no: number;
    driverId: string;
    classId: string;
    groupId: string | null;
    /** the place in its block (in the filtered list when there is a filter); null: no place */
    pos: number | null;
    /** '1', 'C1'; 'NC', 'EXC', 'WD', 'DNS' for a car without a place, '' when it still has to run a compared stage */
    label: string;
    /** the block's letter; '' for the block that is ranked first */
    block: string;
    /** its place without the filter */
    overallPos: number | null;
    classPos: number | null;
    status: 'ok' | 'open' | 'NC' | 'EXC' | 'WD' | 'DNS';
    /** the total of the compared stages (as shown, or stored) */
    totalUs: number;
    /** every stage it has run */
    soFarUs: number;
    gapUs: number | null;
    gapFrontUs: number | null;
    classGapUs: number | null;
    /** '3/5': shown instead of a gap in the other blocks */
    progress: string | null;
    done: number;
    /** compared stages without a result */
    missing: number[];
    tie: RallyTie | null;
    /** runs the desk has not accepted yet */
    unaccepted: number;
  }
  interface RallyBlock {
    id: string;
    groups: string[];
    stages: number[];
    cars: number;
  }
  interface RallyStandings {
    stamp: 'provisional' | 'final';
    /** how many slots every group has completed ("after stage 3 of 5"); without a rotation: how many stages */
    after: number;
    of: number;
    blocks: RallyBlock[];
    rows: RallyStandingRow[];
  }
  /** the places after a slot, or after a stage (standings.ts history) */
  interface RallyPlacePoint {
    /** the slot, or the stage */
    n: number;
    /** the slot that is running (ranked on the stages done) */
    now?: boolean;
    /** the groups have run different stages: these places are provisional */
    open: boolean;
    /** the blocks of the standings, and how many cars stand above each: the place in its block is the place less that number */
    blocks: [id: string, above: number][];
    /** by entry: its place in the list of the standings, all blocks below each other */
    at: Record<string, number>;
  }
  interface RallyPlaces {
    /** slot: by a rotation · group: every group its own order · all: everybody together */
    by: 'slot' | 'group' | 'all';
    slot: RallyPlacePoint[];
    /** after each stage of the event; left out when that is the same */
    stage?: RallyPlacePoint[];
  }
  interface RallyStageRow {
    entryId: string;
    no: number;
    classId: string;
    pos: number | null;
    classPos: number | null;
    status: RallyStatus;
    /** the counted stage time (penalties and counted effects in it); null: none */
    us: number | null;
    measuredUs: number | null;
    gapUs: number | null;
    classGapUs: number | null;
    splits: { us: number | null; best: boolean }[];
    marks: { M: boolean; R: boolean; MT: boolean; edited: boolean; effects: boolean };
    accepted: boolean;
    result: RallyResult;
  }
  interface RallyMatrixCell {
    stage: number;
    us: number | null;
    shown: string;
    pos: number | null;
    classPos: number | null;
    status: RallyStatus | null;
    marks: RallyStageRow['marks'];
    stageWin: boolean;
    classStageWin: boolean;
    /** a tie in the standings was decided by this time */
    tieDecided: boolean;
    /** the desk's state when the car is on this stage now */
    live?: string;
  }
  interface RallyMatrix {
    columns: { stage: number; best: number | null; bestEntry: string | null; runs: number }[];
    rows: (RallyStandingRow & { cells: RallyMatrixCell[] })[];
    standings: RallyStandings;
  }
  interface RallyBest {
    us: number;
    entryIds: string[];
  }
  interface RallyAwardResult {
    id: string;
    label: string;
    rule: RallyAward['rule'];
    /** how many cars were in it */
    cars: number;
    /** pos: in the whole rally; stages: the ones it won (mostStageWins) */
    winners: { entryId: string; us: number | null; count: number | null; stage: number | null; pos: number | null; stages?: number[] }[];
    /** lowestTotal and fastestStage: the next one, and how far behind */
    second: { entryId: string; us: number; gapUs: number } | null;
  }

  // ---- championship (championship.ts) ----
  interface RallyRosterEntry {
    driverId: string;
    /** the car, its number and its class in this championship; a driver with two cars is in the roster twice */
    carId?: string;
    no?: number;
    classId?: string;
    /** the round the driver joined */
    from: number;
    teamId?: string;
    junior?: boolean;
  }
  interface RallyChampionship {
    /** the championship of the demo rally: simulated rounds count */
    simulated?: boolean;
    id: string;
    name: string;
    rulebookId: string;
    rounds: { n: number; eventId?: string; name: string; date: string }[];
    /** empty: everybody scores */
    roster: RallyRosterEntry[];
    /** drivers: the members in the Database (champ.teams.members) */
    teams?: { id: string; name: string; drivers?: string[] }[];
  }
  /** what a driver got in one round (a line per class with points per class) */
  interface RallyRoundScore {
    driverId: string;
    /** the best car, the one that scored */
    entryId: string | null;
    classId: string | null;
    /** the driver place (second cars taken out); null: not classified */
    place: number | null;
    pts: number;
    /** the power stage bonus */
    ps: number;
    /** excluded: the round may not be dropped */
    excluded?: boolean;
    junior?: boolean;
    /** the other tags of the entry */
    tags?: string[];
    /** the points of a rule plugin, already in pts (but for the removed ones) */
    rules?: RallyPointsRuling[];
  }
  interface RallyRound {
    n: number;
    provisional: boolean;
    /** driven by the hall simulator: counts only for a simulated championship */
    simulated?: true;
    scores: RallyRoundScore[];
  }
  interface RallySeasonCell {
    n: number;
    /** open: the round is still to come; na: the driver was not in it */
    state: 'open' | 'na' | 'score';
    /** place points and power stage bonus together */
    pts: number;
    ps: number;
    place: number | null;
    dropped: boolean;
    /** the round is not final: shown, not counted yet */
    provisional: boolean;
    excluded: boolean;
  }
  interface RallySeasonRow {
    /** the driver, or the team in the team table */
    id: string;
    pos: number;
    cells: RallySeasonCell[];
    total: number;
    /** points behind the leader */
    gap: number;
    wins: number;
    seconds: number;
    /** equal points: who with, and what decided it */
    tie: { with: string[]; decidedBy: 'mostWins' | 'mostSeconds' | 'bestLast' | 'shared' } | null;
    guest: boolean;
  }
  interface RallySeason {
    cols: { n: number; name: string; date: string; state: 'open' | 'provisional' | 'final' }[];
    rows: RallySeasonRow[];
  }

  /** a run record of the hall (rally-run.d.ts), as far as the results need to know it */
  interface RallyRunLike {
    runId: string;
    entryId: string;
    stage: number;
    attempts: unknown[];
  }

  // ---- game systems (systems/*.ts) ----
  type RallyWeatherState = 'dry' | 'damp' | 'wet' | 'heavyRain' | 'lightSnow' | 'snow' | 'fog';
  /** the weather on a stage in a slot; fog comes on top of the rest */
  interface RallyWeather {
    state: Exclude<RallyWeatherState, 'fog'>;
    fog: boolean;
  }
  type RallyPart = 'body' | 'suspension' | 'gearbox' | 'engine' | 'cooling';
  /** damage per part, level 0–3 */
  type RallyDamageLevels = Record<RallyPart, number>;
  /** the choices at service; the card "entryId@0" is what the car starts with */
  interface RallyServiceCard {
    /** 'keep', or the compound of a new set */
    tyres: string;
    /** what is in the tank when the car leaves service (litres); 0: no refuelling */
    fuelL: number;
    repair: RallyPart[];
    /** a spare wheel goes along (default: the rulebook's tyres.spare.carry) */
    spare?: boolean;
    /** the start card: a set that has been used already (% wear) */
    wear?: number;
    by?: string;
    wall?: number;
    /** made by the rulebook, because nobody chose */
    auto?: boolean;
    /** … and kept within the service time (nobodyChooses 'inTime'): what did not fit was left */
    inTime?: boolean;
    /** a broken part (level 3) that is not repaired as a whole: the levels that are mended; 0: it stays broken */
    levels?: Partial<Record<RallyPart, number>>;
  }
  interface RallyDamageOrder {
    entryId: string;
    part: RallyPart;
    levels: number;
    /** on this stage's run, from this moment (µs in the run); no atUs: from the start of the stage */
    stage: number;
    atUs?: number;
    reason: string;
    by: string;
    wall: number;
  }
  interface RallyTyreSet {
    compound: string;
    /** % */
    wear: number;
  }
  /** a car as the game systems see it, at one moment of the event */
  interface RallyCarState {
    tyres: RallyTyreSet;
    setsUsed: number;
    /** a spare wheel is on board */
    spare: boolean;
    fuelL: number;
    damage: RallyDamageLevels;
    /** out: until the next service (rally2) or for good (retire) */
    out: null | 'loop' | 'event';
  }
  interface RallyServiceStop {
    /** after this loop (1…) */
    afterLoop: number;
    /** the stages of the next loop */
    stages: number[];
    card: RallyServiceCard;
    minutes: number;
    lateMin: number;
    penaltySec: number;
    /** no set left, so the old one stayed on */
    refused?: 'noSets';
    before: RallyCarState;
    after: RallyCarState;
  }
  /** what the game systems do to one run */
  interface RallyRunEffects {
    effects: RallyEffect[];
    penalties: RallyResultPenalty[];
    /** the result becomes this (ran dry, heavy damage) */
    status?: { status: 'MT' | 'DNF' | 'DNS'; reason: string };
    /** warnings of systems that are only shown: 'dry', 'heavyDamage' */
    warnings: string[];
    weather: RallyWeather | null;
    before: RallyCarState;
    after: RallyCarState;
  }
  interface RallyGameState {
    /** by run id */
    runs: Record<string, RallyRunEffects>;
    /** by entry id: its stages in loops, the stops at service and how the car is now */
    cars: Record<string, { loops: number[][]; stops: RallyServiceStop[]; now: RallyCarState }>;
  }
}
