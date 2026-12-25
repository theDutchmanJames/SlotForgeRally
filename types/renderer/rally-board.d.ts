// The shapes of the SlotForge Rally board's app side (renderer/rallylink.ts, rallysim.ts, rallyboards.ts; docs/slotforge-rally/PROTOCOL.md).
// Global types, all named SF.RallyBoard…. Board times (boardUs) are whole microseconds of the board's clock; `at` is the same moment on the PC clock in
// ms (performance.now()); tUs is the engine's: the PC clock in whole microseconds.
declare namespace SF {
  type RallyBoardKind = 'mega' | 'uno' | 'nano' | 'esp32';
  type RallyBoardInRole = 'start' | 'split1' | 'split2' | 'split3' | 'split4' | 'finish' | 'lap1' | 'lap2' | 'marshal';
  type RallyBoardOutRole = 'red1' | 'red2' | 'red3' | 'red4' | 'red5' | 'green' | 'amber' | 'power' | 'beep';
  type RallyBoardFeature = 'seq' | 'start' | 'cut' | 'held' | 'xb' | 'finder' | 'test' | 'chain' | 'name' | 'noisy';
  type RallyBoardOption = 'glitch' | 'debounce' | 'held' | 'safe' | 'sr';

  /** what a board model can do */
  interface RallyBoardInfo {
    /** the direct pins a function may have (not the serial port) */
    pins: string[];
    /** inputs timed by an interrupt */
    fast: Set<string>;
    noInput: Set<string>;
    noOutput: Set<string>;
    /** inputs without a pull-up on the chip */
    noPullup: Set<string>;
    /** pins that move while the board starts: no power relay there */
    noPower: Set<string>;
    chain: { data: string; clock: string; latch: string; oe: string };
    srDefault: number;
    slots: number;
    resUs: number;
    store: string;
    /** events the board keeps for RE */
    history: number;
  }

  // ---- layouts ----
  interface RallyBoardInPin {
    pin: string;
    /** 1: active HIGH */
    inv: 0 | 1;
    blackoutMs: number;
    /** counts on the break (b) or when the beam clears (c) */
    edge: 'b' | 'c';
  }
  interface RallyBoardOutPin {
    pin: string;
    /** 1: active LOW */
    inv: 0 | 1;
  }
  interface RallyBoardSlot {
    inputs: Partial<Record<RallyBoardInRole, RallyBoardInPin>>;
    outputs: Partial<Record<RallyBoardOutRole, RallyBoardOutPin>>;
    /** what a marshal press does on the board */
    mb: 'cut' | 'rep';
  }
  interface RallyBoardLayout {
    /** slot 1 is slots[0] */
    slots: RallyBoardSlot[];
    options: Record<RallyBoardOption, number>;
  }

  // ---- what the link reports ----
  interface RallyBoardState {
    slot: number;
    /** null: the slot has no power relay */
    power: boolean | null;
    /** 0 1-5 G S Y A T */
    lights: string;
    state: 'idle' | 'armed' | 'countdown' | 'running' | 'finished' | 'maxTime' | 'jump' | 'aborted';
    cause: 'app' | 'marshal' | 'maxTime' | 'safe' | 'jump' | 'finish' | 'test';
  }
  interface RallyBoardVersion {
    fw: string;
    proto: number;
    board: RallyBoardKind;
    id: string | null;
    uid: string | null;
  }
  /** something that happened at a moment; the board's number (seq), its clock and the PC's */
  interface RallyBoardEventBase {
    uid: string | null;
    /** counts the board's restarts since the link was made */
    boot: number;
    slot: number;
    seq: number;
    boardUs: number;
    at: number;
  }
  type RallyBoardEvent = RallyBoardEventBase &
    (
      | { type: 'pass' | 'double'; role: RallyBoardInRole }
      | { type: 'held'; role: RallyBoardInRole; on: boolean }
      | { type: 'marshal'; on: boolean }
      | { type: 'countdown'; goUs: number; goAt: number }
      | { type: 'green' | 'jump' | 'begin' | 'finish' | 'maxTime' }
    );
  type RallyBoardNote =
    | { type: 'hello'; version: RallyBoardVersion }
    | { type: 'ready' }
    /** the board started again: `lost` are the slots whose run is gone */
    | { type: 'restart'; boot: number; lost: number[] }
    /** another SlotForge sketch: 'SFMEGA', 'SFSTAGE' … */
    | { type: 'otherSketch'; sketch: string; fw: string }
    | { type: 'state'; state: RallyBoardState }
    | { type: 'safe'; on: boolean }
    /** a sensor that keeps switching (a loose wire, light that flickers), or is quiet again */
    | { type: 'noisy'; slot: number; role: RallyBoardInRole; on: boolean }
    | { type: 'layout'; layout: RallyBoardLayout }
    | { type: 'finder'; pin: string; level: number; at: number }
    /** events the board could not send again */
    | { type: 'gone'; from: number; to: number }
    | { type: 'info' | 'error'; text: string };
  type RallyBoardMessage = RallyBoardEvent | RallyBoardNote;

  interface RallyBoardSketchState {
    state: 'none' | 'match' | 'older' | 'newer' | 'proto' | 'other';
    fw: string;
    expects: string;
    missing: RallyBoardFeature[];
    /** timing with this board is possible */
    usable: boolean;
  }
  interface RallyBoardAnswer {
    ok: boolean;
    /** the answer, or why not */
    text: string;
  }

  interface RallyBoardArm {
    beg?: 's' | 'l' | 'g' | 'p';
    fin?: 'f' | 'l' | '-';
    n?: number;
    maxMs?: number;
    addMs?: number;
    cut?: boolean;
    powerOffAtFinish?: boolean;
    /** passes before the go of START do not begin the run */
    waitForGo?: boolean;
  }
  interface RallyBoardStart {
    style?: 'R' | 'G' | 'F' | 'C' | 'T' | 'N';
    stepMs?: number;
    holdMs?: number;
    reds?: number;
    jump?: '-' | 'r' | 'a';
    jumpEdge?: 'b' | 'c';
    power?: 'g' | 'n' | '-';
  }

  // ---- the boards of this computer (rallyboards.ts) ----
  /** what the engine gets: a crossing (ENGINE-SPEC §1) */
  interface RallyBoardCrossing {
    stage: number;
    role: 'start' | 'finish' | 'lap' | 'split1' | 'split2' | 'split3' | 'split4' | 'marshal';
    lane?: 1 | 2;
    tUs: number;
    source: string;
    /** the pin it came from */
    input?: string;
    /** the board it came from, when that is not the one that has the slot of the stage */
    uid?: string;
  }
  interface RallyBoardStatus {
    stage: number;
    kind: 'green' | 'jump' | 'maxCut' | 'powerOn' | 'powerOff' | 'countdownLost';
    /** countdownLost: the board stopped it for the marshal's button */
    by?: 'marshal';
    /** two cars at once: whose */
    lane?: RallyLane;
    tUs: number;
    source: string;
  }
  /** what the hall may want to show: not a time */
  interface RallyBoardHint {
    kind:
      | 'double'
      | 'held'
      | 'clear'
      | 'safe'
      | 'noisy'
      | 'quiet'
      | 'restart'
      | 'runLost'
      | 'checkRun'
      | 'countdownLost'
      | 'marshalStop'
      | 'marshalUp'
      | 'refused'
      | 'silent'
      | 'back';
    uid: string | null;
    stage?: number;
    role?: RallyBoardInRole;
    text: string;
  }
  /** what a stage needs of the board: from the stage record and tonight's rulebook */
  interface RallyBoardStageSetup {
    type: 'lapLoop' | 'pointToPoint' | 'crossover' | 'longLoop';
    laps?: number;
    startType: 'standing' | 'flying' | 'power' | 'manual';
    standingLine?: 'behind' | 'past';
    clockFrom?: 'green' | 'departure';
    /** the board cuts the power at max time itself */
    boardCut?: boolean;
    /** "cut a little later" (ms) */
    cutMarginMs?: number;
    powerOffAtFinish?: boolean;
    /** when the countdown switches the power on */
    power?: 'always' | 'countdown' | 'green';
    /** false: the engine lights the lamps itself (software lights), the board only shows them */
    boardLights?: boolean;
    /** leaving this long before the go is no jump: the board cannot know that, so the engine judges */
    jumpToleranceMs?: number;
    /** false: the power stays on after a jump start that has to start again */
    cutOnJump?: boolean;
    /** the rulebook lets a marshal press pass: a power that the board cut for it comes back */
    ignoreMarshal?: boolean;
    /** a beam of the stage is not where the board looks for it (another role, another slot, another board): the engine ends the run, not the board */
    mapped?: boolean;
    /** the beam it starts at is one of those: the board can neither see a jump nor a start by a crossing */
    startElsewhere?: boolean;
    /** two cars at once, one per lane. With a slot for each lane the board does all of it per lane; with one slot it only times and switches */
    parallel?: boolean;
  }
  /** which board slot times a stage */
  interface RallyBoardSource {
    uid: string;
    slot: number;
    /** two cars at once: the slot of lane 2, so that each lane has its own lights, power and max time (slot: lane 1) */
    lane2?: number;
    /** its beams that are on another slot or another board: only their passes come from there; lights, power and max time stay on `slot` */
    far?: { uid: string; slot: number; role: RallyBoardInRole }[];
  }
  /** what the app keeps of a board it has met, by uid */
  interface RallyBoardKnown {
    uid: string;
    board: RallyBoardKind;
    id: string | null;
    name: string;
    /** the measured rate error of its clock */
    ppm?: number;
    /** the last layout it had: to put back after an update that lost it */
    layout?: RallyBoardLayout;
  }
  /** where a link with a board stopped, for the next link with the same board */
  interface RallyBoardMemory {
    boot: number;
    /** the last event that came in order */
    seq: number;
    /** the board's clock at its last tick (us), and when that came (ms) */
    tick: number;
    at: number;
    /** the slots that were armed or running */
    busy: number[];
    ppm?: number;
  }
  /** a board as the pages list it */
  interface RallyBoardInstance {
    /** the uid, or 'new:<n>' while the board has none */
    key: string;
    uid: string | null;
    label: string;
    board: RallyBoardKind;
    connected: boolean;
    sketch: RallyBoardSketchState;
    /** the stages it times */
    feeds: number[];
    /** what the app does instead, for an older sketch */
    degraded: string[];
    health: { silentMs: number | null; replyMs: number | null; errors: number; ppm: number | null; ppmSure: boolean };
  }
}
/** the sketch as the app carries it (renderer/rallysketch.js, made by tools/pack-rally-sketch.ts) */
declare var RallySketch: {
  version: string;
  files: Record<string, string>;
  /** 'SlotForgeRallyNano-1.0.0.zip' */
  zipName(board: SF.RallyBoardKind): string;
  /** the files of a board's zip, for ZipFile.make; pins: the text of PINS.txt (RallyLink.pinsText, RallyBoards' pinsFor) */
  filesFor(board: SF.RallyBoardKind, o?: { pins?: string | null }): { name: string; text: string }[];
};
