// The setup guide (renderer/setupguide.ts, setupwizard.ts) and its test run (guiderun.ts).
declare namespace SF {
  /** which car a driver drives in a class: driver id → class id → car id (settings.driverCars) */
  type DriverCars = Record<string, Record<string, string>>;
  type GuidePreset = 'Off' | 'Stage-side only' | 'Quiet club night' | 'Full commentary';
  /** where the guide is, read from settings.setupGuide */
  interface GuideProgress {
    step: number;
    /** the commentary that was chosen, and the Audio Set the guide made for it */
    audio: { preset: GuidePreset | ''; setId: string };
  }
  /** a stage while it is typed in the guide */
  interface GuideStageDraft {
    /** '' for a stage that is not saved yet */
    id: string;
    name: string;
    type: RallyStageType;
    surface: RallySurface;
    colour: string;
    lengthM: number;
    laps: number;
    splits: number;
    start: RallyCfg['run']['startType'];
    maxSec: number;
    /** something was changed: it is saved when the step is left */
    touched: boolean;
  }
  interface GuideEntrant {
    driver: Driver;
    car: Slotcar;
    classId: string;
  }
  interface GuidePoint {
    label: string;
    /** from the start */
    us: number | null;
    /** from the point before */
    partUs: number | null;
  }
  /** a timed run of the test run */
  interface GuideTicket {
    stage: number;
    entry: RallyEntry;
    us: number;
    points: GuidePoint[];
    wall: number;
    virtual: boolean;
  }
  /** a stage of the test run at this moment */
  interface GuideStageNow {
    state: RallyDeskState;
    entry: RallyEntry | null;
    clockUs: number | null;
    /** the red lights that are on, and how many there are */
    reds: number;
    of: number;
    lap: number;
    laps: number;
    say: string;
    startType: RallyCfg['run']['startType'];
    source: HallSource | null;
    best: number | null;
  }
  /** a monitor of step 7, or a window on this computer while there is no second monitor (display null) */
  interface GuideScreenCard {
    key: string;
    display: LiveDisplay | null;
    layout: string;
    needsStage: boolean;
    stage: number | null;
    on: boolean;
  }
  interface GuideScreens {
    main: LiveDisplay | null;
    cards: GuideScreenCard[];
    layouts: [string, string][];
    stages: readonly RallyStage[];
    net: { on: boolean; error: string; password: boolean; svg: string; address: string };
  }
  interface GuideRunOptions {
    stages: RallyStage[];
    classes: readonly RallyClass[];
    entrants: GuideEntrant[];
    settings: () => Settings;
    /** the key of a stage (HallDevices.keyboard.press) */
    press?: (stage: number) => void;
    /** imaginary cars on every stage, whatever times it */
    virtual: boolean;
    seed?: number;
    wall?: number;
    steady?: () => number;
  }
  /** what the page of the test run is drawn from */
  interface GuideRunPage {
    /** the rally that is open in Hall Control */
    open: string;
    stages: { stage: RallyStage; now: GuideStageNow }[];
    virtual: boolean;
    fast: boolean;
    /** nothing but keys times the stages */
    keys: boolean;
    done: boolean;
    how: RallyShow;
    /** the ticket of the last run, as HTML */
    ticket: string;
    /** demo rallies that are saved */
    demos: number;
  }
}
