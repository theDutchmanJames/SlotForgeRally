// The shapes of the rally engine's running half (renderer/rally/units, rulebook, stage, crossings, run, lights, desk, hall, corrections, sim).
// Global types: SF.RallyCfg, SF.RallyStage, SF.RallyRunRecord ... Every time is a whole number of microseconds (µs) unless its name ends in Ms, Sec
// or Min; `wall` is a moment for people (epoch milliseconds).
declare namespace SF {
  // ---- units ----
  interface RallyShow {
    /** decimals shown: 1, 2 or 3 */
    dp?: number;
    display?: 'round' | 'truncate';
    /** a stage time of this many minutes or more is written as a clock time (default 10) */
    clockFromMin?: number;
  }

  // ---- rulebook ----
  type RallyRuleGroup =
    'run' | 'timing' | 'groups' | 'results' | 'entries' | 'penalties' | 'awards' | 'powerStage' | 'champ' | 'control' | 'game' | 'show';
  /** something of the app that a rulebook names: a layout, an Audio Set. The name is for people, also where the thing itself is not there */
  interface RallyPick {
    id: string;
    name: string;
  }
  type RallyLayer = 'default' | 'rulebook' | 'event' | 'stage';
  /** one setting of the rulebook (a row of the editor) */
  interface RallyRuleField {
    path: string;
    group: RallyRuleGroup;
    label: string;
    type: 'int' | 'num' | 'enum' | 'bool' | 'pair' | 'numbers' | 'enums' | 'custom';
    def: unknown;
    /** a stage may set its own */
    stage: boolean;
    min?: number;
    max?: number;
    /** enum and enums: [value, text] */
    options?: [string | number, string][];
    unit?: string;
    /** numbers: the list has exactly this many */
    length?: number;
    /** enums: this item ends the list */
    endsWith?: string;
    /** fields of one row are one difference */
    row?: string;
    /** custom: the usable value, or undefined */
    fix?: (v: unknown) => unknown;
  }
  interface RallyRuleDiff {
    group: string;
    path: string;
    /** more than one setting in this row (from and to are lists then) */
    paths?: string[];
    label: string;
    from: unknown;
    to: unknown;
    fromText: string;
    toText: string;
  }
  interface RallyRuleOverride {
    group: string;
    path: string;
    label: string;
    value: unknown;
    text: string;
    layer: 'event' | 'stage';
  }
  interface RallyClassRule {
    field: string;
    op: '<' | '<=' | '>' | '>=' | '=' | 'between';
    value: number | string | [number, number];
  }
  interface RallyClass {
    id: string;
    name: string;
    colour?: string;
    rules: RallyClassRule[];
  }
  interface RallyOwnPenalty {
    label: string;
    /** a bonus is negative */
    sec: number;
  }
  interface RallyAwardFilter {
    /** 'junior', 'newcomer' or an own tag of the entry */
    tag?: string;
    /** drivers of this club */
    club?: string;
    rtr?: boolean;
    classId?: string;
    surface?: RallySurface;
    stage?: number;
  }
  interface RallyAward {
    id: string;
    label: string;
    on: boolean;
    filter: RallyAwardFilter;
    rule: 'lowestTotal' | 'mostStageWins' | 'fastestStage' | 'fewestNotes';
  }
  interface RallyCheckItem {
    id: string;
    label: string;
    on: boolean;
    kind: 'tick' | 'measure';
    /** the car field a measured item is compared with */
    field?: string;
  }
  type RallyTyreTable = Record<string, { label?: string; gravel: number; tarmac: number; snow: number; wet: number }>;
  type RallySystemMode = 'off' | 'show' | 'clock';
  /** one number for every class, or one per class id ('default' for the others); read it with RallyRulebook.perClass */
  type RallyPerClass = number | Record<string, number>;
  type RallyTieBreak = 'stage1' | 'lastStage' | 'bestStagePos' | 'powerStage' | 'shared';

  /** every rule of a rally, after the layers are resolved */
  interface RallyCfg {
    id: string;
    name: string;
    run: {
      startType: 'standing' | 'flying' | 'power' | 'manual';
      lights: { reds: number; intervalMs: number; randomDelayMs: [number, number] };
      standingLine: 'behind' | 'past';
      standingClockFrom: 'green' | 'departure';
      jump: { mode: 'restartThenPenalty' | 'restart' | 'penalty' | 'ignore'; restarts: number; penaltySec: number; toleranceMs: number };
      practice: { mode: 'none' | 'laps' | 'time'; laps: number; timeSec: number };
      maxTimeSec: number;
      maxWarnBeforeSec: number;
      atMaxTime: 'maxTime' | 'dnf';
      breakdown: 'maxTime' | 'dnf';
      restartsAllowed: number;
      power: { mode: 'always' | 'countdown' | 'green'; cutAt: 'finishAndMax' | 'maxOnly'; cutOnJump: boolean; boardMaxCut: boolean };
      marshalButton: 'askDirector' | 'maxTime' | 'ignore';
      missedStage: 'maxTime' | 'dns' | 'notClassified';
      flyingStartMaxCm: number;
      callRepeatSec: number;
      autoAcceptSec: number;
    };
    timing: {
      dp: 1 | 2 | 3;
      display: 'round' | 'truncate';
      totals: 'asShown' | 'stored';
      longTimes: 'clock' | 'seconds';
      clockFromMin: number;
      splits: 'beamsAndLaps' | 'lapsOnly' | 'none';
      blackoutMs: number;
      minLapSec: number;
      /** the first crossing after the green this late or later: a late start, or a lap whose start beam missed the car? (0: automatic) */
      lateStartSec: number;
      keyboardMergeMs: number;
      lateCrossingGraceMs: number;
      practiceRecords: 'apart' | 'notKept';
      /** a time made by hand (the mark M) can be a record, a personal best and the best of the stage */
      manualRecords: boolean;
    };
    groups: {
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
      /** who marshals: the driver of the group who just ran, a group without a stage in this slot, or nobody is named */
      marshals: 'ownGroup' | 'freeGroup' | 'none';
    };
    results: {
      tieBreaks: RallyTieBreak[];
      finalAfter: 'directorCheck' | 'lastRun';
      gapsTo: 'leader' | 'carInFront' | 'both';
      whileRunning: 'sameStages' | 'stagesDone';
      dnsCounts: 'maxTime' | 'notClassified';
      dnfCounts: 'notClassified' | 'maxTime';
      protestMin: number;
    };
    entries: {
      classes: RallyClass[];
      perClassPerDriver: number;
      perDriver: number;
      maxEntries: number;
      maxPerClass: number;
      overLimit: 'warn' | 'block';
      outsideClass: 'warn' | 'block';
      sharedCars: 'sameGroup' | 'any' | 'no';
      carNumbers: 'oneUp' | 'classBlocks' | 'season';
      /** a car in another class than before in its championship */
      seasonClass: 'warn' | 'block';
      /** who has paid is ticked at check-in */
      fee: boolean;
      juniorBy: 'tick' | 'age';
      juniorMaxAge: number;
    };
    penalties: {
      lateToLineSec: number;
      wrongConfig: 'seconds' | 'maxTime' | 'exclusion';
      wrongConfigSec: number;
      /** standard: max time on every stage since the last check that passed, the seconds once */
      wrongConfigFor: 'standard' | 'every' | 'last';
      own: RallyOwnPenalty[];
      /** the rules of a plugin, as it gave them when it was switched on (rally/ruling.ts); null: none */
      plugin: RallyRuleSnapshot | null;
    };
    awards: RallyAward[];
    powerStage: { on: boolean; points: number[]; perClass: boolean };
    champ: {
      points: number[];
      perClass: boolean;
      bestN: number;
      tieBreaks: ('mostWins' | 'mostSeconds' | 'bestLast' | 'shared')[];
      nonClassified: 'zero' | 'fixed' | 'nextPlace';
      nonClassifiedPts: number;
      minStages: number;
      guests: 'score' | 'noPoints';
      /** the points of a plugin (rally/ruling.ts); null: none */
      plugin: RallyRuleSnapshot | null;
      junior: boolean;
      /** a table of its own for each of these driver tags */
      tagTables: string[];
      teams: { on: boolean; best: number; members: 'roster' | 'database' };
      drop: { cannotDropLast: boolean; dsqCannotDrop: boolean };
    };
    control: {
      scrutineering: boolean;
      checklist: RallyCheckItem[];
      failedCar: 'blocked' | 'flagged';
      parcFerme: boolean;
      lateOutSecPerMin: number;
      outBeforeTurnMin: number;
    };
    game: {
      service: {
        mode: RallySystemMode;
        loops: number;
        budgetMin: number;
        lateSecPerMin: number;
        nobodyChooses: 'auto' | 'inTime' | 'skip';
        keepTyresPct: number;
        minutes: { tyres: number; fuel: number; body: number; suspension: number; gearbox: number; engine: number; cooling: number };
      };
      fuel: {
        mode: RallySystemMode;
        weightPctPer10L: number;
        useLPerScaleKm: RallyPerClass;
        reserveL: number;
        dry: 'maxTime' | 'dnf' | 'penalty';
        dryPenaltySec: number;
      };
      tyres: {
        mode: RallySystemMode;
        table: RallyTyreTable;
        wearBy: 'stage' | 'distance';
        wearPctPerStage: number;
        wearPctPer10m: number;
        cliffPct: number;
        wornPctPer10: number;
        punctureBasePct: number;
        surfaceFactor: Record<RallySurface, number>;
        punctureLossPct: number;
        spare: { carry: boolean; weightPct: number; fitSec: number };
        setsPerEvent: number;
      };
      damage: {
        mode: RallySystemMode;
        sources: { marshal: boolean; director: boolean; deslot: boolean; random: boolean };
        pctPerLevel: number;
        deslotPct: number;
        heavy: 'retire' | 'rally2';
        failPerScaleKm: { engine: RallyPerClass; gearbox: RallyPerClass; cooling: RallyPerClass; suspension: RallyPerClass };
      };
      weather: {
        mode: RallySystemMode;
        from: 'hand' | 'seeded';
        forecast: 'accurate' | 'uncertain';
        forecastHitPct: number;
        changePct: number;
        startRain: number[];
        startSnow: number[];
        fogPct: number;
        timePct: Record<'dry' | 'damp' | 'wet' | 'heavyRain' | 'fog' | 'lightSnow' | 'snow', number>;
      };
      luck: { random: boolean; seed: 'newPerEvent' | 'fixed'; fixedSeed: number; equalDraw: boolean };
    };
    /** screens and sound; null: as it is set on this computer. Never part of a result */
    show: { layout: RallyPick | null; audioSet: RallyPick | null };
  }
  interface RallyRulebookData extends RallyCfg {
    note?: string;
    /** the built-in default: read-only */
    builtin?: true;
  }
  interface RallyResolved {
    cfg: RallyCfg;
    source: Record<string, RallyLayer>;
    warnings: string[];
  }

  // ---- stage ----
  type RallySurface = 'gravel' | 'tarmac' | 'snow' | 'mixed';
  type RallyStageType = 'lapLoop' | 'pointToPoint' | 'crossover' | 'longLoop';
  type RallyLane = 1 | 2;
  type RallySplitRole = 'split1' | 'split2' | 'split3' | 'split4' | 'split5' | 'split6' | 'split7' | 'split8' | 'split9';
  /** what a sensor means on its stage */
  type RallyRole = 'start' | 'finish' | 'lap' | RallySplitRole | 'marshal';
  interface RallyRoleAt {
    role: RallyRole;
    lane?: RallyLane;
  }
  interface RallyStage {
    /** the number in tonight's order, 1…n */
    stage: number;
    id: string;
    name: string;
    colour?: string;
    type: RallyStageType;
    /** lap loop: laps; crossover: double laps */
    laps: number;
    /** real metres: per lap, per lane side (crossover), or start → finish */
    lengthM: number;
    surface: RallySurface;
    lanes: 1 | 2;
    /** split beams */
    splits: number;
    /** 32 = 1/32 */
    scale: number;
    /** the settings this stage has of its own (nested or by path) */
    overrides: Record<string, unknown>;
    lightsBy: 'board' | 'software' | 'none';
    powerRelay: boolean;
    marshalButton: boolean;
    crossoverMode: 'double' | 'parallel';
    crossoverStartLane: RallyLane;
    /** timed from a start beam to a finish beam (always for point-to-point; a long loop may) */
    startFinish: boolean;
    /** the desk stops the clock here: that is the normal finish */
    finishByHand: boolean;
    /** timed with the keyboard: it needs no sensors */
    keyboard: boolean;
    /** driven the other way round tonight: its start is where the finish is, and its splits come in the other order */
    reversed?: true;
  }
  /** the settings in force on a stage and the stage itself: the `cfg` of derive(), official() and the desk */
  interface RallyStageCfg extends RallyCfg {
    stage: RallyStage;
    source?: Record<string, RallyLayer>;
  }
  /** the numbers the timing works with (RallyStage.runCfg) */
  interface RallyRunCfg {
    kind: 'loop' | 'p2p' | 'crossover';
    laps: number;
    splits: number;
    splitsUsed: boolean;
    startLane: RallyLane;
    startType: RallyCfg['run']['startType'];
    /** the first crossing of a standing car is its departure */
    behind: boolean;
    clockFrom: 'green' | 'departure';
    maxUs: number;
    atMax: 'maxTime' | 'dnf';
    blackoutUs: number;
    minLapUs: number;
    /** a long loop, clock started without the car on the line: a first crossing sooner than this is the car leaving, not the lap (0: minLapUs does it) */
    firstLapUs: number;
    /** no car can be back at the start line sooner after the green than this */
    freeUs: number;
    /** the setting timing.lateStartSec (null: automatic, RallyCrossings.lateAfter) and the least the automatic limit can be */
    lateUs: number | null;
    lateMinUs: number;
    mergeUs: number;
    toleranceUs: number;
    graceUs: number;
    finishByHand: boolean;
  }

  // ---- crossings and timing ----
  type RallyVerdict =
    | 'departure'
    /** the start of a car that had left before the green: not a lap */
    | 'startAgain'
    | 'start'
    | 'lap'
    | 'split'
    | 'finish'
    // not counted:
    | 'debounced'
    | 'merged'
    | 'ghost'
    | 'unknownRole'
    | 'duplicate'
    | 'doubleTrigger'
    | 'beforeStart'
    | 'afterEnd'
    | 'overTime'
    | 'extra'
    | 'late'
    | 'undone'
    | 'marshal';
  interface RallyCrossing {
    stage?: number;
    /** 'next': a key press, for the next timing point the stage expects */
    role: RallyRole | 'next';
    lane?: RallyLane;
    /** µs on the app clock */
    tUs: number;
    /** 'board:<id>' | 'ds' | 'trackmate' | 'keyboard' | 'sim' */
    source: string;
    /** it arrived after the run was closed, so it can never count */
    late?: boolean;
    /** a key press that was taken back (undoKey): it never counts */
    undone?: true;
    verdict?: RallyVerdict;
    /** the device lost crossings of this lap line just before this one: the lap that ends here is more than one */
    lost?: true;
    /** a marshal's button that belongs to several stages with a car on them: it cannot say which one was meant */
    shared?: true;
    /** the car is imaginary (the virtual hall, a virtual Rally board): the attempt is marked, this is not stored with it */
    sim?: true;
  }
  type RallyStartBy = 'green' | 'departure' | 'crossing' | 'power' | 'manual';
  /** the moments a run is judged from */
  interface RallyBegin {
    /** green, or the moment the power came on */
    goUs?: number | null;
    /** flying: listening from here */
    armUs?: number;
    /** manual: the desk's start */
    manualUs?: number;
    /** nothing counts after this (a stop by hand, a breakdown) */
    endUs?: number;
    /** said by hand: what the first crossing of the start line after an early one is, or the first one after the green when that came late */
    early?: 'start' | 'lap';
    /** the fastest lap that was known on this stage */
    lapUs?: number;
  }
  interface RallyMark {
    kind: 'lap' | 'split';
    /** laps: its number (crossover: the half-lap); splits: the lap it is in */
    lap: number;
    k?: number;
    tUs: number | null;
    lane?: RallyLane;
    missed?: boolean;
    /** the device lost a crossing before this one */
    lost?: true;
    /** a split right after the one before it, so its sector is known */
    inOrder?: boolean;
  }
  interface RallyWalk {
    /** per raw crossing, in the order given */
    verdicts: RallyVerdict[];
    startUs: number | null;
    startBy: RallyStartBy | null;
    departureUs: number | null;
    finishUs: number | null;
    ended: 'finished' | 'overTime' | 'finishMissed' | null;
    manual: boolean;
    marks: RallyMark[];
    flags: string[];
    expected: RallyRoleAt | null;
    done: number;
  }
  interface RallyLap {
    n: number;
    /** null: the beam at its start or end missed the car */
    us: number | null;
    cumUs: number | null;
    /** from the last split beam to the lap line */
    sectorUs?: number | null;
    missed?: boolean;
    /** the device lost a crossing in it: it is more than one lap */
    lost?: true;
  }
  /** a half-lap of a crossover: `lane` = the beam that ended it, `on` = the lane it was driven on */
  interface RallyHalf {
    n: number;
    lap: number;
    lane: RallyLane;
    on: RallyLane;
    us: number | null;
    cumUs: number | null;
    missed?: boolean;
  }
  interface RallySplit {
    lap: number;
    k: number;
    cumUs: number;
    sectorUs: number | null;
  }
  interface RallyTiming {
    startUs: number | null;
    startBy: RallyStartBy | null;
    departureUs?: number;
    /** departure − green; negative = before green */
    reactionUs?: number;
    laps: RallyLap[];
    halves: RallyHalf[];
    splits: RallySplit[];
    finishUs?: number;
    measuredUs?: number;
    /** point-to-point: from the last split to the finish */
    finishSectorUs?: number;
    end: 'finished' | 'maxTime' | 'dnf' | 'open';
    manual: boolean;
    /** beamMiss, finishMissed, missingSplit, duplicateSplit, order, noDeparture, lateFinish, startAfterEarly, lateStart (nobody said yet
     *  whether the first crossing was a late start or a lap), againAfterEarly (the same from point to point with the clock from the
     *  departure: its time runs from the green), lapAfterEarly (left early; nobody said yet whether its next crossing was a lap, as it
     *  counts, or the start of a car that was put back), startMissed (flying, point-to-point: seen further on, never at the start), lapShort
     *  (flying, over the max time with one lap to go) */
    flags: string[];
    /** the next timing point */
    expected: RallyRoleAt | null;
  }
  interface RallyPractice {
    startUs: number | null;
    laps: RallyLap[];
    inRun: boolean;
    done: boolean;
  }

  // ---- lights ----
  interface RallySchedule {
    reds: number;
    intervalMs: number;
    delayMs: number;
  }
  interface RallyBulbs {
    reds: number;
    green: boolean;
  }

  // ---- runs ----
  interface RallyNote {
    kind: 'deslot' | 'carPutBack' | 'barrier' | 'offTrack' | 'marshalSlow' | 'beamMiss' | 'other';
    text: string;
    wall: number;
    by: string;
    /** the moment in the run (µs from its start), when it was noted while the clock ran */
    atUs?: number;
  }
  /** the question what the first crossing after the green was (RallyRun.firstOf) */
  interface RallyFirst {
    /** the car had left before the green */
    early: boolean;
    /** what a person said */
    was: 'start' | 'lap' | null;
    /** it waits for an answer */
    open: boolean;
    /** point to point with the clock from the departure: 'start' = its time runs from that crossing, 'lap' = it was not its start, the time runs
     *  from the green */
    p2p?: boolean;
  }
  type RallyAttemptEnd = 'finished' | 'maxTime' | 'dnf' | 'jump' | 'restarted' | 'void' | 'aborted' | 'open';
  interface RallyAttempt {
    /** practice, timed attempts, restarts and re-runs are each one attempt */
    n: number;
    kind: 'practice' | 'timed';
    raw: RallyCrossing[];
    end: RallyAttemptEnd;
    notes: RallyNote[];
    /** when it began, and when it ended (epoch ms) */
    wall: number;
    endWall?: number;
    armUs?: number;
    /** the start of the countdown */
    countdownUs?: number;
    /** the lights of this countdown were on the screen, because the board that has them did not answer */
    onScreen?: true;
    schedule?: RallySchedule;
    greenUs?: number;
    powerUs?: number;
    manualUs?: number;
    /** the board said the power came on */
    powerSeen?: boolean;
    /** stopped by hand */
    stopUs?: number;
    /** ended without a finish: max time, a breakdown, the marshal, the Director */
    cut?: { us: number; kind: 'maxTime' | 'dnf'; why: string; by: string; text?: string };
    /** left before green */
    jump?: { us: number; ledTo: 'restart' | 'penalty' | 'note' };
    /** penalties the engine gave (a jump start) */
    penalties?: RallyPenaltyLine[];
    flags?: string[];
    /** the start it was driven with, when its stage has another one since (hall.setStage) */
    startType?: RallyCfg['run']['startType'];
    /** ... and the splits it was timed with */
    splits?: number;
    /** said by hand (a correction): the first crossing of the start line after an early one, or a late one, is the start, or a lap */
    early?: 'start' | 'lap';
    /** the same, said on the desk before the run was accepted (a correction goes first) */
    startWas?: 'start' | 'lap';
    /** the fastest lap known on this stage when the car left, µs (for the question of a late start) */
    lapUs?: number;
    /** the timing as it was last worked out (recalculate does it again) */
    timing?: RallyTiming;
    /** what it was before it was voided */
    was?: RallyAttemptEnd;
    sim?: true;
  }
  interface RallyPenaltyLine {
    id: string;
    label: string;
    /** a bonus is negative */
    us: number;
    source: string;
    reason?: string;
    /** taken away by the Director: still shown, not counted */
    removed?: boolean;
  }

  /** one car on one stage: every attempt, what was corrected, and which attempt counts */
  interface RallyRunRecord {
    /** `${entryId}@${stage}` */
    runId: string;
    entryId: string;
    stage: number;
    attempts: RallyAttempt[];
    /** the number of the attempt that counts */
    counting: number | null;
    corrections: RallyCorrection[];
    accepted: boolean;
    status: RallyStatus | null;
    /** the result when no attempt counts: a missed stage, a no-show */
    base?: { status: RallyStatus; reason: string; wall?: number };
    sim?: true;
  }
  type RallyCorrectionKind =
    'accept' | 'editTime' | 'typeTime' | 'penalty' | 'bonus' | 'removePenalty' | 'setStatus' | 'void' | 'restore' | 'recalculate';
  interface RallyCorrectionInput {
    kind: RallyCorrectionKind;
    /** editTime { us } · typeTime { us, from } · penalty and bonus { sec or us, label } · removePenalty: the penalty's id · setStatus: MT, DNF, DNS, EXC, ok · restore: the attempt's number */
    value?: unknown;
    reason?: string;
    /** a penalty that stays with the run, whatever attempt counts */
    wholeRun?: boolean;
    /** the run counts as accepted with this (a time card) */
    accepts?: boolean;
    /** removePenalty of a plugin's line: what it says, for the audit trail (the hall fills it in) */
    label?: string;
    /** one decision that changes several runs: the same mark on each of them, so that they are undone together */
    together?: string;
  }
  interface RallyCorrection {
    id: string;
    kind: RallyCorrectionKind | 'undo';
    value: unknown;
    reason: string;
    by: string;
    wall: number;
    /** the attempt it belongs to; 0 = made without an attempt; null = the whole run */
    attempt: number | null;
    undoes?: string;
    undoneBy?: string;
    /** one decision on several runs: undone together */
    together?: string;
    accepts?: true;
    label?: string;
    /** restore: how many attempts there were then, and how a restarted attempt counts */
    attempts?: number;
    restarted?: RallyAttemptEnd;
    redone?: Record<'before' | 'after', { timing: RallyTiming; end: RallyAttemptEnd }>;
  }
  /** the official result of a run: what standings, the matrix and exports read */
  interface RallyOfficial extends RallyResult {
    stageUs: number | null;
    shownUs: number | null;
    penalties: RallyPenaltyLine[];
    effects: RallyEffect[];
    /** M: a time made by hand, with a key or typed; typed: somebody typed it */
    marks: { M: boolean; R: boolean; edited: boolean; effects: boolean; typed?: true };
    accepted: boolean;
    flags: string[];
    attempt: number | null;
  }
  /** an audit line of the hall; it has its own id there */
  interface RallyAuditLine extends RallyEventAudit {
    correctionId?: string;
  }
  interface RallyAuditEntry extends RallyAuditLine {
    id: string;
    undoneBy?: string;
  }

  // ---- desk ----
  type RallyDeskState =
    | 'Idle'
    | 'CarCalled'
    | 'Practice'
    | 'Ready'
    | 'Countdown'
    | 'JumpStart'
    | 'Running'
    | 'Finished'
    | 'MaxTime'
    | 'DNF'
    | 'Void'
    | 'Closed';
  type RallyCommandName =
    | 'call'
    | 'skip'
    | 'practice'
    | 'endPractice'
    | 'arm'
    | 'start'
    | 'abort'
    | 'restartJump'
    | 'stop'
    | 'breakdown'
    | 'dnf'
    | 'restart'
    | 'continueRun'
    | 'accept'
    | 'rerun'
    | 'next'
    | 'note'
    | 'typeTime'
    | 'lateToLine'
    | 'undoKey'
    | 'startWas'
    | 'close'
    | 'reopen';
  /** who gives a command, and when: on the app clock (µs) and for people (epoch ms) */
  interface RallyCtx {
    nowUs: number;
    wall: number;
    /** 'Director', 'Desk', 'Phone', 'Sim' or a user's name */
    by: string;
  }
  interface RallyCommandArgs {
    /** call, and rerun from an idle desk */
    entryId?: string;
    /** the Director lets it happen anyway (logged) */
    override?: boolean;
    reason?: string;
    /** note */
    kind?: RallyNote['kind'];
    text?: string;
    /** typeTime */
    us?: number;
    from?: 'stopwatch' | 'lapCounter' | 'video' | 'timeCard' | 'noHardware';
    /** startWas: what the first crossing after the green was */
    was?: 'start' | 'lap';
    /** close with runs missing */
    force?: boolean;
    /** start and restartJump: the board with the lights does not answer, so the countdown is on the screen */
    onScreen?: boolean;
    /** which car's desk on a parallel two-lane stage */
    lane?: RallyLane;
  }
  interface RallyStatusEvent {
    stage?: number;
    kind: 'green' | 'jump' | 'maxCut' | 'powerOn' | 'powerOff' | 'countdownLost';
    /** countdownLost: the board stopped it for the marshal's button */
    by?: 'marshal';
    lane?: RallyLane;
    tUs: number;
    source: string;
  }
  /** what the board, the relay and the lights are asked to do */
  type RallyDeskCommandBody =
    /** stop: off because the marshal stopped the car; the device may give it back when a person asks for that */
    | { cmd: 'power'; on: boolean; stop?: true }
    | { cmd: 'arm'; startType: RallyCfg['run']['startType']; maxCutUs: number | null }
    | { cmd: 'countdown'; schedule: RallySchedule; onJump: 'abort' | 'continue'; maxCutUs: number | null }
    | { cmd: 'lights'; reds: number; green: boolean; blink: boolean }
    | { cmd: 'abortCountdown' }
    | { cmd: 'disarm' }
    | { cmd: 'marshalAck' };
  type RallyDeskCommand = RallyDeskCommandBody & { stage: number; lane?: RallyLane };
  /** something for the voice and the screens */
  interface RallyNotice {
    kind:
      | 'called'
      | 'calledAgain'
      | 'practiceDone'
      | 'green'
      | 'jumpStart'
      | 'maxTimeWarning'
      | 'finished'
      | 'fastestOnStage'
      | 'fastestInClass'
      | 'maxTime'
      | 'rerunGiven'
      | 'slotLate'
      | 'slotStarted'
      | 'notCalled'
      | 'noGreen'
      | 'beamHeld'
      | 'beamMiss'
      | 'noDeparture'
      | 'startAfterEarly'
      | 'lapAfterEarly'
      | 'againAfterEarly'
      | 'lateStart'
      | 'startMissed'
      | 'marshalStop'
      | 'noisySensor';
    stage: number;
    lane?: RallyLane;
    entryId?: string;
    us?: number;
    pos?: number;
    classPos?: number;
    gapUs?: number;
    nth?: number;
    ledTo?: 'restart' | 'penalty' | 'note';
    /** marshalStop: what was stopped (not given: the run) */
    stopped?: 'start' | 'practice' | 'ready';
    /** jumpStart: the seconds it costs */
    sec?: number;
    lateOffer?: boolean;
    why?: string;
    by?: string;
    status?: RallyStatus;
    warnings?: string[];
    group?: string;
    slot?: number;
    lateMin?: number;
    /** notCalled: the cars whose group left this stage without them */
    entryIds?: string[];
  }
  interface RallyDeskOutput {
    out: RallyDeskCommand[];
    notices: RallyNotice[];
    changed: { stages: number[]; runs: string[] };
    error?: string;
  }
  interface RallyDeskTimer {
    name:
      | 'callRepeat'
      | 'practiceEnd'
      | 'lights'
      | 'noGreen'
      | 'maxWarn'
      | 'maxTime'
      | 'lateGrace'
      | 'maxTimeEcho'
      | 'autoAccept'
      | 'lightsOff';
    us: number;
  }
  /** everything a desk remembers (plain data, for the snapshot) */
  interface RallyDeskData {
    stage: number;
    lane?: RallyLane;
    state: RallyDeskState;
    entryId: string | null;
    attempt: number | null;
    /** the marshal stopped the car: no power, the clock goes on */
    held: boolean;
    power: boolean | null;
    /** the power is on for the desk, but the board switched it off by itself (its safe state, a restart) */
    powerLost?: boolean;
    /** ... and it was the marshal: a board that comes back does not give it again by itself */
    powerStopped?: true;
    nowUs: number;
    /** the wall clock at 0 µs of the app clock */
    wallAt0: number;
    /** how often the call was repeated */
    calls: number;
    lateOffer: boolean;
    nextCallUs: number | null;
    practiceEndUs: number | null;
    /** the next change of the software lights */
    lightAt: number | null;
    lightsOffUs: number | null;
    noGreenUs: number | null;
    warned: boolean;
    graceUs: number | null;
    echoUs: number | null;
    acceptUs: number | null;
    /** crossings that belong to no run */
    stray: RallyCrossing[];
    /** board events that changed nothing */
    log: { kind: string; tUs: number; source: string; state: RallyDeskState }[];
  }
  interface RallyPlacing {
    /** the stage time that counts, with penalties and effects */
    us: number;
    pos: number;
    classPos: number;
    /** to the fastest other run of the stage */
    gapUs: number | null;
    /** the best of the stage, or only of its class (a time by hand can be left out by the rulebook: timing.manualRecords) */
    best: 'stage' | 'class' | null;
  }
  /** what a desk needs from the hall */
  interface RallyDeskHost {
    /** the record of a car on a stage (made when there is none) */
    run(entryId: string, stage: number): RallyRunRecord;
    put(run: RallyRunRecord): void;
    audit(line: RallyAuditLine): void;
    /** the start lights' draw, 0…1 */
    draw(stage: number, subject: string): number;
    mayCall(
      stage: number,
      entryId: string,
      how: { override?: boolean; reason?: string; rerun?: boolean },
      ctx: RallyCtx
    ): { ok: true; warnings: string[] } | { error: string };
    called(stage: number, entryId: string, ctx: RallyCtx): void;
    next(stage: number): string | null;
    skip(stage: number, entryId: string): void;
    /** the cars of this stage without a result */
    missing(stage: number): string[];
    placing(result: RallyOfficial): RallyPlacing | null;
    /** the fastest lap driven on this stage, µs */
    bestLap?(stage: number): number | null;
  }
  interface RallyDeskView {
    stage: number;
    lane?: RallyLane;
    state: RallyDeskState;
    held: boolean;
    entryId: string | null;
    runId: string | null;
    attempt: number | null;
    jumps: number;
    /** the time to show: running, or the result */
    clockUs: number | null;
    /** the lap the car is on, of laps */
    lap: number;
    laps: number;
    timing: RallyTiming | null;
    practice: RallyPractice | null;
    result: RallyOfficial | null;
    lights: RallyBulbs;
    /** the start lights are on the screen, not on the board */
    lightsOnScreen: boolean;
    power: boolean | null;
    maxTimeUs: number;
    leftUs: number | null;
    lateOffer: boolean;
    calls: number;
    expected: RallyRoleAt | null;
    /** the commands that are possible now */
    commands: RallyCommandName[];
  }

  // ---- hall ----
  interface RallyLeader {
    entryId: string;
    us: number;
    /** every point both have passed: 'L1S1', 'L1', … 'F' */
    points: { key: string; cumUs: number; deltaUs: number }[];
    /** at the last of them (+ = slower) */
    deltaUs: number | null;
  }
  interface RallyHallDeskView extends RallyDeskView {
    name: string;
    group: string | null;
    /** the group that is due here but has to wait */
    waiting: string | null;
    late: { min: number; amber: boolean; projectedEndWall: number } | null;
    /** the cars of the group in their order, also the ones that have run */
    order: string[];
    next: string[];
    /** the car on the stage against the best run so far */
    live: {
      leader: RallyLeader | null;
      classLeader: RallyLeader | null;
      projectedUs: number | null;
      projectedPos: number | null;
      projectedClassPos: number | null;
      pos: number | null;
      classPos: number | null;
    } | null;
  }
  interface RallyLeftBehind {
    stage: number;
    entryId: string;
    /** null: the car is in no group */
    group: string | null;
    /** the Director chose it when the car was entered late */
    later: boolean;
  }
  interface RallyHallView {
    nowUs: number;
    wall: number;
    state: RallyEventState;
    slot: number;
    clock: RallySlotClock | null;
    runsDone: number;
    runsLeft: number;
    /** the cars that still have to run a stage where nobody calls them any more */
    leftBehind: RallyLeftBehind[];
    desks: RallyHallDeskView[];
  }
  interface RallyHallSnapshot {
    v: number;
    context: 'event' | 'practice' | 'test';
    event: RallyEvent;
    rulebook: unknown;
    runs: RallyRunRecord[];
    audit: RallyAuditEntry[];
    seq: number;
    nowUs: number;
    wallAt0: number;
    desks: RallyDeskData[];
    firstCall: Record<string, number>;
    toldLate: string[];
    freeGroup: Record<number, string>;
    realRun: string[];
    /** the cars that a group went on without, and that were told (left out: none) */
    toldLeft?: string[];
  }

  // ---- simulator ----
  interface RallySimNoise {
    /** how much later than the car the timestamp is */
    jitterUs: [number, number];
    /** chance of a second pulse, 5–60 ms after a crossing */
    doublePulse: number;
    /** chance that a beam misses the car */
    beamMiss: number;
    /** how long a message is on its way */
    latencyMs: [number, number];
  }
  /** a message of a board that is in at atUs */
  interface RallySimSignal {
    atUs: number;
    stage: number;
    crossing?: RallyCrossing & { stage: number };
    status?: RallyStatusEvent & { stage: number };
  }
  interface RallySimAlarm {
    atUs: number;
    stage: number;
    kind: 'green' | 'maxCut';
    token: number;
  }
  interface RallySimReply {
    signals: RallySimSignal[];
    alarms: RallySimAlarm[];
  }
  interface RallySimCar {
    entryId: string;
    /** a factor on the reference time of a stage */
    pace: number;
    /** σ of every lap or sector, % */
    consistency: number;
    deslot: { chancePerLap: number; lossSec: [number, number] };
    /** chance per run */
    breakdown: number;
    /** chance per standing start */
    jump: number;
    /** the departure after green, seconds */
    reaction: [number, number];
    /** drives the practice laps */
    practice: boolean;
  }
  /** the reference car: a lap (per lane on a crossover), or the splits and the finish */
  interface RallySimReference {
    lapSec?: number;
    splitsSec?: number[];
    finishSec?: number;
  }
  interface RallySimBeam {
    role: RallyRole;
    lane?: RallyLane;
    /** seconds from the start */
    sec: number;
  }
  /** one run as it really went (the replay) */
  interface RallySimPlan {
    /** every beam after the start (or departure) */
    beams: RallySimBeam[];
    departSec?: number;
    practice?: boolean;
    /** leaves this long before green */
    jumpSec?: number;
    breakdownSec?: number;
    /** the time is typed in */
    type?: { sec: number; reason: string; from?: RallyCommandArgs['from']; by?: string; wall?: number };
    /** the desk does not accept it: the Director does something with it */
    hold?: boolean;
    /** not before these moments (epoch ms): the call, the line, the first practice crossing, the lights (or the flying start) */
    at?: { call?: number; line?: number; practice?: number; start?: number };
  }
  interface RallySimScript {
    wall: number;
    by?: string;
    name?: string;
    do: (hall: any, ctx: RallyCtx) => RallyDeskOutput | void; // any: the hall (RallyHall.create)
  }
  interface RallySimPolicy {
    /** seconds the operator takes: to call the next car, … */
    callSec: number;
    /** … before the car is at the line, … */
    lineSec: number;
    /** … to start the lights, … */
    armSec: number;
    /** … to accept, to restart after a jump, and to press breakdown */
    acceptSec: number;
    jumpSec: number;
    breakdownSec: number;
    /** a finish the beam did not see: type the stopwatch time, or give a re-run */
    beamMiss: 'type' | 'rerun';
    missSec: number;
    /** 'plan': the Director starts each slot on time; 'auto': the rulebook's autoAdvance does */
    slots: 'plan' | 'auto';
  }
}
