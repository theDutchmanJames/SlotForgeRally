// The rally frame (renderer/rallyframe.ts): what every screen (the main window, the live windows, the LAN pages) shows of a rally at one moment.
// Plain data: it goes through JSON unchanged. Times that end in Us are whole µs; a moment on the hall's app clock is Us too (`at` ties it to the wall
// clock). A screen runs its clocks itself from startUs, so nothing is sent while a car drives.
declare namespace SF {
  interface RallyFrameCar {
    no: number;
    name: string;
    car: string;
    classId: string;
    group: string | null;
    junior: boolean;
    /** the driver's own tags without 'junior' ('newcomer', 'veteran'); left out: none */
    tags?: string[];
    club?: string;
    rtr: boolean;
    /** the driver's other car has a lower number */
    second: boolean;
    /** a picture for the podium (a data or file URL), when the app gave one */
    picture?: string;
    /** from the Database, when the app gave them (source.people) */
    nickname?: string;
    callsign?: string;
    team?: string;
    make?: string;
    /** pictures: the driver, the flag (a country code), the make logo, the team */
    avatar?: string;
    flag?: string;
    makeLogo?: string;
    teamPicture?: string;
  }
  interface RallyFrameClass {
    id: string;
    name: string;
    colour: string;
    cars: number;
    /** what takes the place of the dot in its badge: a few letters or a small picture */
    badge?: { text?: string; picture?: string };
  }
  /** the badges of the classes and the pictures of the stages, by id, as the Database has them now (rallyart.ts) */
  interface RallyArt {
    classes: Record<string, { text?: string; picture?: string }>;
    stages: Record<string, string>;
  }
  /** a timing point of a run: a split beam, a lap line or the finish */
  interface RallyFramePoint {
    /** 'L1S1', 'L2' … and 'F' */
    key: string;
    label: string;
    kind: 'split' | 'lap' | 'finish';
    /** from the start; null: not passed yet, or its beam missed the car */
    us: number | null;
    /** the lap itself (lap stages) */
    lapUs: number | null;
    /** to the best other run at this point */
    gapUs: number | null;
    /** lap stages: the lap against the same lap of the best run */
    lapGapUs: number | null;
    classGapUs: number | null;
    state: 'done' | 'run' | 'todo';
  }
  interface RallyFrameResult {
    entryId: string;
    status: RallyStatus;
    /** the stage time that counts (penalties and counted effects in it) */
    us: number | null;
    measuredUs: number | null;
    penalties: { label: string; us: number; removed: boolean }[];
    effects: { label: string; us: number; kind?: string }[];
    /** effects of a Show only system: they are in no time (left out when there are none) */
    shown?: { label: string; us: number; kind?: string }[];
    pos: number | null;
    classPos: number | null;
    /** cars with a result on this stage */
    of: number;
    /** to the best other car (minus: this one is the best), and which car that is */
    gapUs: number | null;
    gapTo: string | null;
    classGapUs: number | null;
    /** in the rally: '2', 'C1', and the gap to the leader */
    overall: string;
    overallGapUs: number | null;
    /** a time made by hand; typed: not with a key, somebody typed it */
    M: boolean;
    typed?: true;
    R: boolean;
    edited: boolean;
    stageBest: boolean;
    classBest: boolean;
    record: boolean;
    classRecord: boolean;
    /** null: no personal best is known */
    pb: boolean | null;
    /** the personal best before this run */
    pbUs?: number | null;
    /** a max time or DNF: why ('breakdown', 'maxTime', 'marshal', 'missed' …), and how far the clock was */
    reason: string | null;
    stoppedUs: number | null;
    accepted: boolean;
    /** when the run ended, and when it was accepted (app clock) */
    endUs: number | null;
    acceptedUs: number | null;
  }
  interface RallyFrameRun {
    entryId: string;
    attempt: number | null;
    jumps: number;
    /** zero: not started · run: from startUs · hold: us */
    clock: { mode: 'zero' | 'run' | 'hold'; startUs: number | null; us: number | null };
    /** the lap the car is on (practice: the practice lap) */
    lap: number;
    laps: number;
    /** when this lap began (app clock) */
    lapStartUs: number | null;
    /** the driver's personal best on this stage before this run */
    pbUs: number | null;
    points: RallyFramePoint[];
    /** where the run would end, from the last point passed */
    projected: {
      pos: number;
      classPos: number | null;
      us: number;
      gapUs: number;
      classGapUs: number | null;
      /** the point it is judged at */
      at: string;
      leader: string;
    } | null;
    result: RallyFrameResult | null;
    /** a standing start whose sensor has not seen the car leave (only then, and only where that sensor saw a car leave before) */
    waits?: true;
    /** the desk asks what the first crossing after the green was (only then) */
    first?: RallyFirst;
  }
  interface RallyFrameRecord {
    us: number;
    name: string;
    car: string;
    classId: string;
    date?: string;
  }
  interface RallyFrameLights {
    /** lights: a countdown; the other starts have none */
    how: RallyCfg['run']['startType'];
    reds: number;
    /** the countdown that runs: the screen lights the reds itself; the green comes with a new frame, never before */
    startUs: number | null;
    intervalUs: number;
    green: boolean;
    jump: boolean;
  }
  /** a car's result on a stage in the stage's own list */
  interface RallyFrameStageRow {
    entryId: string;
    pos: number | null;
    classPos: number | null;
    status: RallyStatus;
    us: number | null;
    gapUs: number | null;
    /** per point before the finish: the time from the start and the place there */
    at: { us: number | null; pos: number | null }[];
    M: boolean;
    R: boolean;
  }
  /** the state of a stage's hardware, as the device registry gives it */
  interface RallyFrameDevice {
    source: string;
    board?: string;
    port?: string;
    /** the round trip, ms */
    ms?: number | null;
    connected: boolean;
    sensors: { role: string; label: string; ok: boolean; blocked?: boolean }[];
    power: 'on' | 'off' | 'hand' | 'none';
    lights: 'ready' | 'none';
    marshal: 'ready' | 'pressed' | 'none';
    /** seconds since the last sign of life */
    aliveSec?: number;
    note?: string;
  }
  interface RallyFrameStage {
    stage: number;
    /** two cars at once: the lane this is about, and (on the stage itself) both lanes */
    lane?: RallyLane;
    lanes?: RallyFrameStage[];
    /** the key on the keyboard that times it ('': none); missing: F1 to F5, as usual */
    key?: string;
    id: string;
    name: string;
    colour: string;
    type: RallyStageType;
    laps: number;
    splits: number;
    /** the names of the points before the finish, in the order of `rows[].at`: 'Split 1', or 'L1 S1', 'L1' … */
    points?: string[];
    lengthM: number;
    /** 32 = 1/32 */
    scale: number;
    surface: RallySurface;
    /** its picture or map; '' or left out: it is drawn */
    picture?: string;
    startType: RallyCfg['run']['startType'];
    maxUs: number;
    state: RallyDeskState;
    held: boolean;
    run: RallyFrameRun | null;
    lights: RallyFrameLights;
    /** the last thing that happened here, for the screens that follow the active stage */
    change: { n: number; kind: RallyFrameChange; us: number };
    /** the last result on this stage, for the Run Result overlay */
    last: RallyFrameResult | null;
    group: string | null;
    waiting: string | null;
    lateMin: number | null;
    /** the run order of the group that is here (also the cars that have run), and the next two */
    order: string[];
    next: string[];
    /** a free stage: who comes next, and when */
    nextGroup: { group: string; slot: number; startWall: number | null; first: string[] } | null;
    /** who marshals this stage: for the car that is there or comes now, and for the car after it; null: the rulebook names nobody (groups.marshals) */
    marshal?: RallyMarshals | null;
    runs: number;
    of: number;
    best: { us: number; entryId: string } | null;
    classBest: Record<string, { us: number; entryId: string } | null>;
    rows: RallyFrameStageRow[];
    record: RallyFrameRecord | null;
    classRecords: Record<string, RallyFrameRecord>;
    device: RallyFrameDevice | null;
    /** a relay switches the track power here; without one the track always has power */
    relay: boolean;
    power: boolean | null;
    commands: RallyCommandName[];
  }
  type RallyFrameChange =
    | 'none'
    | 'call'
    | 'practice'
    | 'ready'
    | 'countdown'
    | 'jump'
    | 'start'
    | 'split'
    | 'finish'
    | 'maxTime'
    | 'dnf'
    | 'void'
    | 'closed'
    | 'idle';
  interface RallyFrameRow {
    entryId: string;
    /** '1', 'C1', 'NC', '' */
    label: string;
    pos: number | null;
    block: string;
    status: RallyStandingRow['status'];
    totalUs: number;
    soFarUs: number;
    gapUs: number | null;
    frontUs: number | null;
    /** '3/5' instead of a gap */
    progress: string | null;
    done: number;
    classPos: number | null;
    /** decided by a tie-break */
    tie: string | null;
  }
  interface RallyFrameCell {
    us: number | null;
    status: RallyStatus | null;
    pos: number | null;
    win: boolean;
    classWin: boolean;
    M: boolean;
    R: boolean;
    penaltyUs: number;
    /** the effects of the game systems on this run: count = they are in the time, show = they are only shown */
    fx?: { how: 'count' | 'show'; us: number; label: string };
  }
  interface RallyFrameChampRow {
    id: string;
    name: string;
    pos: number;
    /** places gained (minus: lost) with this round; null: not in it before */
    move: number | null;
    add: number;
    total: number;
    gap: number;
    /** the cars of this driver in this rally (left out: none) */
    cars?: string[];
  }
  interface RallyFrame {
    v: 1;
    /** goes up with every change; a patch fits one rev */
    rev: number;
    /** the app clock and the wall clock at the same moment */
    at: { us: number; wall: number };
    timing: { dp: number; display: 'round' | 'truncate'; longTimes: 'clock' | 'seconds'; clockFromMin?: number; /** the hall's own time, minutes from UTC (0 when left out): a phone shows the times of the hall */ zoneMin?: number }; // prettier-ignore
    event: {
      id: string;
      name: string;
      date: string;
      state: RallyEventState;
      stamp: 'provisional' | 'final';
      /** the stamp is switched off (Customization, Rally Results Screen) */
      hideStamp?: boolean;
      after: number;
      of: number;
      runs: number;
      runsOf: number;
      /** the planned end of the last slot */
      endWall: number | null;
      /** when the first car was called (null: not yet), and when every run had a result */
      startWall?: number | null;
      overWall?: number | null;
      powerStage: number | null;
      practiceLaps: number;
      simulated: boolean;
    };
    classes: RallyFrameClass[];
    cars: Record<string, RallyFrameCar>;
    stages: RallyFrameStage[];
    slot: {
      n: number;
      of: number;
      startWall: number;
      endWall: number;
      nextWall: number | null;
      minutes: number;
      /** a break is planned before this slot (left out: none) */
      rested?: true;
      /** the break that is planned after this slot (left out: none) */
      pause?: { min: number; name: string };
      /** where the groups go next */
      moves: { group: string; stage: number }[];
    } | null;
    rotation: {
      groups: {
        id: string;
        drivers: string[];
        cars: number;
        cells: { slot: number; stage: number | null; state: 'done' | 'now' | 'next' | 'later'; startWall: number }[];
      }[];
    } | null;
    standings: {
      overall: RallyFrameRow[];
      blocks: RallyBlock[];
      classes: Record<string, RallyFrameRow[]>;
      groups: Record<string, RallyFrameRow[]>;
      /** the places after every slot and stage, for the chart (left out for a screen without one) */
      places?: RallyPlaces;
    };
    /** the stage matrix: per car one cell per stage, in the order of `stages` */
    cells: Record<string, RallyFrameCell[]>;
    awards: {
      id: string;
      label: string;
      rule: RallyAward['rule'];
      winners: { entryId: string; us: number | null; count: number | null; stage: number | null }[];
      second: { entryId: string; gapUs: number } | null;
      /** the stages the winner has run */
      done: number;
    }[];
    champ: {
      name: string;
      round: number;
      rounds: number;
      bestN: number;
      /** the power stage bonus, [] when it is off */
      bonus: number[];
      drivers: RallyFrameChampRow[];
      classes: Record<string, RallyFrameChampRow[]>;
    } | null;
    /** newest first */
    feed: RallyFrameFeed[];
    /** home practice: the runs of this session and the driver's personal best */
    practice: RallyFramePractice | null;
    /** the rally game systems; null while they are all off */
    game: RallyFrameGame | null;
    /** the service cards for the phones; null while "Racers choose on their phone" is off. A phone gets only the car it follows (rally-cut.ts) */
    phone: RallyFramePhone | null;
    /** the runs of a car that the game systems changed, by entry, the newest first (phonerun.ts); null while phones do not show it. A phone gets only the car it follows */
    effects: Record<string, RallyPhoneRun[]> | null;
    /** the service cards from phones that wait for the desk, the oldest first; null: none. Only for a Director page that is logged in */
    asks: RallyFrameAsk[] | null;
    /** only for a Director page that is logged in */
    desk?: RallyFrameDesk | null;
    /** the views of the plugin widgets on the live screens, by the key of their request (plugindisplay.ts); null: there are none */
    plugins: Record<string, RallyPluginView> | null;
  }
  /** what the Director page of a phone needs from the rulebook and the settings of the timing computer */
  interface RallyFrameDesk {
    rules: RallyDeskRule[];
    pads: DirectorPad[];
    /** the seconds on the buttons of a penalty */
    steps: number[];
    /** the championship points on the buttons of Points */
    pointSteps?: number[];
    reasons: Record<'time' | 'penalty' | 'void' | 'dnf', string[]>;
    notes: HallNoteWord[];
  }
  /** a rule of the rulebook that the Director can put on a run: 'wrongConfig', or 'own:' and the name */
  interface RallyDeskRule {
    id: string;
    text: string;
  }
  interface RallyFrameFeed {
    id: string;
    wall: number;
    stage: number | null;
    entryId: string | null;
    kind: 'finish' | 'maxTime' | 'dnf' | 'dns' | 'rerun' | 'penalty' | 'penaltyOff' | 'manual' | 'edit' | 'director';
    us: number | null;
    text: string;
    stageBest?: boolean;
    /** penalty: what it costs, and why */
    cost?: { us: number; why: string };
  }
  interface RallyFramePractice {
    runs: { n: number; us: number | null }[];
    pbUs: number | null;
    /** the personal best at every point */
    pbPoints: { key: string; us: number }[];
    todayUs: number | null;
  }
  /** what changed between two frames */
  interface RallyFramePatch {
    from: number;
    rev: number;
    at: RallyFrame['at'];
    set: Partial<Omit<RallyFrame, 'v' | 'rev' | 'at' | 'stages'>>;
    /** by the place of the stage in the list: only its fields that changed */
    stages?: Record<number, Partial<RallyFrameStage>>;
  }
  /** the hall as the frame reads it (RallyHall.create gives one) */
  interface RallyFrameHall {
    event(): RallyEvent;
    cfg(): RallyCfg;
    cfgOf(stage: number): RallyStageCfg;
    results(): RallyResult[];
    runs(): RallyRunRecord[];
    audit(): RallyAuditEntry[];
    view(us: number): RallyHallView;
  }
  /** a record of the Record Book: of a stage (by its id), per class */
  interface RallyRecordIn extends RallyFrameRecord {
    stageId: string;
  }
  interface RallyFrameSource {
    hall: RallyFrameHall;
    /** each of these gives the same object as long as nothing in it changed */
    records?: () => readonly RallyRecordIn[];
    /** personal bests from before this rally, µs, by `${driverId}|${stageId}` */
    pbs?: () => Record<string, number>;
    championship?: () => { champ: RallyChampionship; rounds: readonly RallyRound[]; cfg?: RallyCfg; names?: Record<string, string> } | null;
    devices?: () => Record<number, RallyFrameDevice>;
    /** the key on the keyboard that times a stage; '': it has none */
    keyOf?: (stage: number) => string;
    pictures?: () => Record<string, string>;
    /** what the Database knows of a driver and a car, by entry */
    people?: () => Record<string, RallyFramePerson>;
    art?: () => RallyArt;
    practice?: () => RallyFramePractice | null;
    phone?: () => RallyFramePhone | null;
    effects?: () => Record<string, RallyPhoneRun[]> | null;
    asks?: () => RallyFrameAsk[] | null;
    /** the choices of App Settings for the Director page (hallchoices.ts); without it that page has the usual ones */
    desk?: () => Omit<RallyFrameDesk, 'rules'>;
    plugins?: () => Record<string, RallyPluginView> | null;
    /** minutes from UTC to the hall's own time */
    zoneMin?: number;
  }
}
// ---- which stage a widget shows (renderer/stagebinding.ts) ----
declare namespace SF {
  interface StageBinding {
    from: 'screen' | 'fixed' | 'follow';
    /** the fixed stage */
    stage: number;
    /** follow: how long a stage is held, seconds */
    hold: number;
    /** two cars at once: the lane it shows; 0: both cars */
    lane: 0 | RallyLane;
  }
  /** what a follower remembers */
  interface StageFollow {
    stage: number;
    sinceUs: number;
    /** the change of this stage it shows */
    n: number;
    /** the change of every stage when it came here */
    seen: Record<number, number>;
  }
  /** a screen: the stage it stands at, and its followers (by hold time, so all widgets that hold as long jump together) */
  interface StageScreen {
    stage: number | null;
    follow: Record<number, StageFollow>;
  }
  interface StageChoice {
    stage: number | null;
    /** no stage: the words for the widget */
    why?: string;
  }
}
// ---- the sample rally (renderer/rallysample.ts) ----
declare namespace SF {
  interface RallySampleDesk {
    stage: number;
    /** the car's number (not for Idle and Closed) */
    no?: number;
    state: RallyDeskState;
    /** the time on the clock (MaxTime: when it broke down) */
    sec?: number;
    accepted?: boolean;
  }
  type RallySampleMoment =
    | 'now'
    | 'two'
    | 'called'
    | 'practice'
    | 'ready'
    | 'countdown'
    | 'jump'
    | 'split'
    | 'finish'
    | 'warning'
    | 'lastSeconds'
    | 'maxTime'
    | 'dnf'
    | 'void'
    | 'closed'
    | 'idle'
    | 'change'
    | 'provisional'
    | 'final';
}
// ---- the rally widgets (renderer/rallywidgets.ts) ----
declare namespace SF {
  /** a screen that shows rally widgets: its stage, its followers, and the class picked on it */
  interface RallyScreen extends StageScreen {
    classId: string | null;
  }
  /** the state the rally widgets are drawn from (beside Timing's own frame) */
  interface RallyShared {
    rally: RallyFrame;
    /** the app clock of the hall now; without it the moment of the frame */
    nowUs: number;
    rallyScreen: RallyScreen;
    layout: WidgetLayout;
    /** the run and hall buttons work here (the main window, the password Director page) */
    commands: boolean;
    /** the picture sets of the club (none in a browser) */
    imageSets?: unknown[];
    /** the sample rally of an editor: the pictures of a set are shown in turn */
    sample?: boolean;
  }
  interface RallyContent {
    html: string;
    frame?: RallyFrame;
    /** patches the running times in the drawn widget */
    tick?: (el: HTMLElement, S?: Partial<RallyShared>) => void;
  }
  interface WidgetKind {
    /** a Rally widget: its sub-folder in the palette, and whether it is about one stage */
    folder?: string;
    scope?: 'stage' | 'hall';
    /** it draws its own title */
    ownTitle?: boolean;
  }
  interface WidgetLayout {
    /** the picture sets its class badges and stage pictures come from (their ids; none: as the Database has them) */
    classSet?: string;
    stageSet?: string;
    /** a rally layout: for the whole hall, or for one stage */
    scope?: 'stage' | 'hall';
  }
}

// ---- the values of a rally (renderer/rallyvalues.ts) ----
declare namespace SF {
  type RallyFramePerson = Partial<
    Pick<RallyFrameCar, 'nickname' | 'callsign' | 'team' | 'make' | 'avatar' | 'flag' | 'makeLogo' | 'teamPicture'>
  >;
  interface RallyValueSpec {
    key: string;
    label: string;
    group: string;
    kind: 'text' | 'number' | 'time' | 'total' | 'gap' | 'left' | 'since' | 'place' | 'yes';
    /** stage: of a stage and the car on it; event: of the whole event */
    scope: 'stage' | 'event';
    /** a car has it without a stage: it can be a cell of a leaderboard row */
    row?: boolean;
    unit?: string;
    sample: unknown;
  }
  /** an Audio Set in a rally (renderer/rallycalls.ts) */
  interface RallyCallSettings {
    /** whether a call says its stage: auto = when more than one stage is at work */
    prefix: 'auto' | 'always' | 'never';
    /** calls wait while the lights of a stage count down */
    quiet: boolean;
    /** a call that has to be heard right away cuts off news and extras */
    interrupt: boolean;
    /** said this many minutes before a slot or a break ends (0: never) */
    soonMin: number;
    /** said this many minutes before the rally starts (0: never) */
    startMin: number;
    /** 'So close': a time within this many seconds of the best one */
    closeSec: number;
    /** 'The light is green': the car still stands this many seconds after the green */
    stillSec: number;
    /** the audio output of a stage, by its number */
    speakers: Record<string, string>;
  }
  /** the results screens (renderer/rallyover.ts) */
  interface RallyOverSettings {
    views: string[];
    /** how long a hall screen shows each page */
    sec: number;
    look: string;
  }
}
