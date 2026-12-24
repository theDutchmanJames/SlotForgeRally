// The live screens (renderer/screenset.ts, liveplayer.ts, rallyshare.ts, livescreens.ts, livephones.ts and livewindows.ts of the main process).
declare namespace SF {
  /** the monitor a screen was put on, kept with it so it is found again (and named while it is gone) */
  interface LiveMonitor {
    /** Electron's id of the display */
    id: number;
    /** the number it had on the page ("Display 2") */
    no: number;
    name: string;
    w: number;
    h: number;
  }
  interface LiveScreen {
    id: string;
    /** "Screen 2": 1 is the main window */
    no: number;
    /** a window on a monitor of this computer, or a page in a browser on the network */
    kind: 'window' | 'browser';
    /** empty: the name of its layout */
    name: string;
    /** the switch on its card */
    on: boolean;
    monitor: LiveMonitor | null;
    full: boolean;
    /** opens by itself with the event */
    auto: boolean;
    /** a layout's id, or 'home': Home for the audience */
    layout: string;
    stage: number | null;
    playlist: boolean;
    items: { layout: string; sec: number }[];
    /** show a finish at once */
    finish: boolean;
    finishSec: number;
    /** stay on the first layout while a car is on the clock */
    hold: boolean;
    /** a stage-side screen without a car: its layout, the stage results or the standings */
    between: 'clock' | 'stage' | 'standings';
    /** percent */
    zoom: number;
    /** what it shows while no rally is open */
    idle: 'home' | 'name' | 'black';
    /** what the page Home shows while a rally is under way: the stages and the standings, or only the name of the rally */
    home: 'hall' | 'name';
    pointer: boolean;
    awake: boolean;
    /** a page that somebody put on it (Show on Screen 2, Stage results), in place of its layout and playlist, until it is taken off */
    pin?: LiveScreenPin | null;
  }
  interface LiveScreenPin {
    layout: string;
    stage: number;
  }
  interface LiveScreenSet {
    /** the event they are kept with */
    eventId: string;
    screens: LiveScreen[];
    paused: boolean;
  }
  /** the settings' own record of the sets, the newest first */
  interface LiveScreenStore {
    sets: LiveScreenSet[];
  }
  type LivePageId = 'mycar' | 'hall' | 'standings' | 'matrix' | 'next' | 'stage' | 'results' | 'rules' | 'director';
  type LivePages = Record<LivePageId, boolean>;

  // ---- what a screen shows now (renderer/liveplayer.ts) ----
  interface LiveScreenView {
    what: 'layout' | 'finish' | 'between' | 'idle';
    /** a layout's id, or 'home', 'finish', 'stage-results' */
    layout: string;
    stage: number | null;
    /** the place in the playlist */
    index: number;
    /** when it goes on (the clock of the player, ms); null: it stays */
    until: number | null;
  }
  /** the same, as a window tells it to the manager */
  interface LiveShown {
    what: LiveScreenView['what'];
    layout: string;
    stage: number | null;
    index: number;
    /** ms left when it was told; null: it stays */
    leftMs: number | null;
  }

  // ---- the windows (livewindows.ts) ----
  interface LiveDisplay {
    id: number;
    no: number;
    name: string;
    w: number;
    h: number;
    /** its place on the desktop */
    x: number;
    y: number;
    primary: boolean;
    /** the main window is on it */
    main: boolean;
  }
  interface LiveScreenStatus {
    id: string;
    /** showing · opening: its window is there, its page not yet · stuck: the page did not come · waiting: its monitor is gone · closed: closed by hand or switched off */
    state: 'showing' | 'opening' | 'stuck' | 'waiting' | 'closed';
    displayId: number | null;
    full: boolean;
    shown: LiveShown | null;
    /** when `shown` was told (epoch ms) */
    at: number;
  }
  interface LiveScreensState {
    displays: LiveDisplay[];
    screens: LiveScreenStatus[];
    /** the last look at the monitors: when (epoch ms), and what had changed */
    checked: number;
    change: string;
  }

  // ---- the rally on its way to the other screens (renderer/rallyshare.ts) ----
  type RallyMessage =
    | { t: 'all'; sid: string; rate: number; frame: RallyFrame }
    | { t: 'patch'; sid: string; rate: number; patch: RallyFramePatch }
    /** nothing changed: the clock, and which frame it is */
    | { t: 'beat'; sid: string; rate: number; rev: number; at: RallyFrame['at'] }
    | { t: 'none' };

  // ---- the page "home" (livenext.ts, renderer/livehome.ts) ----
  /** the rally that is open or the next one that is planned */
  interface LiveNext {
    id: string;
    name: string;
    date: string;
    /** the planned start; null: only the day is known */
    at: number | null;
    /** it has begun, and its hall is closed: under way, or every run is in; left out: it has not begun */
    stage?: 'going' | 'over';
    /** its rules in words, as [heading, text] (RulebookWords.plain) */
    words?: [string, string][];
  }
  interface LiveHomeView {
    name: string;
    date: string;
    /** what the countdown goes to; null: there is none */
    at: number | null;
    /** words in the place of the countdown */
    line: string;
  }

  // ---- the network (server.ts) ----
  /** a device that follows, as the manager lists it */
  interface LiveViewer {
    id: string;
    /** 'iPhone · Safari' */
    device: string;
    view: LivePageId | 'desk' | 'screen';
    /** the car number, the stage or the screen it looks at */
    of: string;
    since: number;
  }
  /** a command of a Director page, after the server checked it */
  interface RallyPhoneCommand {
    stage: number;
    /** two cars at once: whose desk */
    lane?: RallyLane;
    /** several of one button: 'skip', 'next' */
    commands: (
      RallyCommandName | 'callAgain' | 'penalty' | 'editTime' | 'typeOther' | 'rulePenalty' | 'points' | 'acceptCard' | 'refuseCard'
    )[];
    args: {
      entryId?: string;
      override?: true;
      reason?: string;
      kind?: RallyNote['kind'];
      text?: string;
      us?: number;
      from?: string;
      sec?: number;
      /** points: championship points, also below zero */
      pts?: number;
      /** rulePenalty: the id of a RallyDeskRule */
      rule?: string;
      /** a waiting service card: its loop, and when it was sent (another card came meanwhile: refused) */
      loop?: number;
      sent?: number;
      /** startWas: what the first crossing was, and of which attempt (a new attempt of the same car refuses it) */
      was?: 'start' | 'lap';
      attempt?: number;
    };
    /** the car that was on the desk when the button was pressed ('' = none): a desk that moved on refuses it */
    seen?: string;
  }
  interface LiveAnswer {
    ok: boolean;
    error?: string;
    /** the hall refuses it, but the Director may say so anyway (the phone asks) */
    anyway?: boolean;
  }
  interface NetServerRally {
    whole(): RallyMessage;
    /** the browser screens, by id */
    screen(id: string): LiveScreen | null;
    /** a layout by its id, the club's own first: a browser screen gets what its layouts draw */
    layout?(id: string): Promise<WidgetLayout | null | undefined> | WidgetLayout | null;
    /** the page home of a screen (livenext.ts) */
    next(): Promise<{ now: number; rally: LiveNext | null }>;
    paused(): boolean;
    pages(): LivePages;
    onCommand(c: RallyPhoneCommand): Promise<LiveAnswer>;
    /** "Racers choose on their phone" is on; without it no phone gets a service card, and none is taken */
    service?(): boolean;
    /** My car shows what the game systems did to the runs of the car it follows */
    effects?(): boolean;
    onCard?(c: RallyPhoneCard): Promise<LiveAnswer>;
    onViewers?(): void;
    /** a browser screen says what it shows; null: it went away */
    onShown?(id: string, shown: LiveShown | null): void;
  }
  interface NetServerOptions {
    /** the rally pages; without it the server has none */
    rally?: NetServerRally;
  }
}
