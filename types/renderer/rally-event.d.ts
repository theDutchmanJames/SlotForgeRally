// The shapes of the rally event engine (renderer/rally/: rng, rotation, event, standings, championship and systems/*; ENGINE-SPEC §6–§9). Global types:
// SF.RallyEvent, SF.RallyEntry … Times that end in Us are integer microseconds; `wall` moments are epoch milliseconds. (The run half: rally-run.d.ts.)
declare namespace SF {
  /** one keyed random number in [0, 1) (rng.ts) */
  type RallyDraw = (seed: number | string, kind: string, stage: number | string, subject: number | string) => number;

  // ---- the event (event.ts) ----
  type RallyEventState = 'setup' | 'checkin' | 'running' | 'provisional' | 'final';
  type RallyCheckIn = 'notYet' | 'in' | 'dns' | 'wd';
  type RallySurface = 'gravel' | 'tarmac' | 'snow' | 'mixed';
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
  interface RallyClassRule {
    field: string;
    op: '<' | '<=' | '>' | '>=' | '=' | 'between';
    /** a number (or text for '='); between: [from, to], both included */
    value: number | string | [number, number];
  }
  interface RallyClass {
    id: string;
    name: string;
    colour?: string;
    rules: RallyClassRule[];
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
    rtr: boolean;
    late?: { wall: number; missed: number[] };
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
  }

  // ---- groups and rotation (rotation.ts) ----
  interface RallyBreak {
    afterSlot: number;
    min: number;
  }
  interface RallyGroupsCfg {
    mode: 'golf' | 'fixed' | 'free' | 'none';
    size: number;
    make: 'balanced' | 'random' | 'byClass' | 'byHand';
    slotMin: number;
    changeoverMin: number;
    runOrder: 'turns' | 'entry' | 'carNumber' | 'class' | 'reverseStandings' | 'random';
    keepSharedTogether: boolean;
    autoAdvance: boolean;
    perCarSec: number;
    lateWarnMin: number;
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
    marks?: { M?: boolean; R?: boolean; edited?: boolean; effects?: boolean };
    accepted?: boolean;
    reason?: string;
    /** cumulative split times from the start, by index (0 = split 1) */
    splits?: (number | null)[];
    /** cumulative times at the lap line (crossover: every half-lap, with its lane) */
    laps?: { cumUs: number | null; lane?: number }[];
    notes?: { kind: string; text?: string; atUs?: number }[];
    wall?: number;
    sim?: boolean;
  }

  // ---- game systems (systems/*.ts) ----
  type RallyWeatherState = 'dry' | 'damp' | 'wet' | 'heavyRain' | 'lightSnow' | 'snow' | 'fog';
  type RallyPart = 'body' | 'suspension' | 'gearbox' | 'engine' | 'cooling';
  interface RallyServiceCard {
    /** 'keep' or the compound of a new set */
    tyres: string;
    fuelL: number;
    repair: RallyPart[];
    by?: string;
    wall?: number;
    auto?: boolean;
    spare?: boolean;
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
}
