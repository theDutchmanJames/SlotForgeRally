// The shapes of the rally engine's running half (renderer/rally/units, rulebook, stage, crossings, run, lights, desk, hall, corrections, sim).
// Global types: SF.RallyCfg, SF.RallyStage, SF.RallyRunRecord ... Every time is a whole number of microseconds (µs) unless its name ends in Ms, Sec
// or Min; `wall` is a moment for people (epoch milliseconds).
declare namespace SF {
  // ---- units ----
  interface RallyShow {
    /** decimals shown: 1, 2 or 3 */
    dp?: number;
    display?: 'round' | 'truncate';
  }

  // ---- rulebook ----
  type RallyRuleGroup =
    'run' | 'timing' | 'groups' | 'results' | 'entries' | 'penalties' | 'awards' | 'powerStage' | 'champ' | 'control' | 'game';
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
      splits: 'beamsAndLaps' | 'lapsOnly' | 'none';
      blackoutMs: number;
      minLapSec: number;
      keyboardMergeMs: number;
      lateCrossingGraceMs: number;
      practiceRecords: 'apart' | 'notKept';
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
      juniorBy: 'tick' | 'age';
      juniorMaxAge: number;
    };
    penalties: {
      lateToLineSec: number;
      wrongConfig: 'seconds' | 'maxTime' | 'exclusion';
      wrongConfigSec: number;
      own: RallyOwnPenalty[];
    };
    awards: RallyAward[];
    powerStage: { on: boolean; points: number[]; perClass: boolean };
    champ: {
      points: number[];
      perClass: boolean;
      bestN: number;
      tieBreaks: ('mostWins' | 'mostSeconds' | 'bestLast' | 'shared')[];
      nonClassified: 'zero';
      minStages: number;
      guests: 'score' | 'noPoints';
      junior: boolean;
      teams: { on: boolean; best: number };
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
        nobodyChooses: 'auto' | 'skip';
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
}
