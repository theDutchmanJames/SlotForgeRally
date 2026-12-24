// Types of set r8 (docs/typescript-plan.md, phase 8), written from the code that makes each value: the championship screens, Tyre Wear and the weather and pace widgets, the widget timing figures, the General page, the chart widgets and the
// live grids, the Performance figures, the announcer and the smaller screens beside them, and the audio studio, Layout Try
// and the Resource Systems' screens. Each part below starts with a note naming the files it serves.


// Types of set r8 (part c): the grid rules of livegrid.ts, the chart widgets (chartwidgets.ts), the General page of the race screen (generalpage.ts)
// and the widget timing figures (timing.ts). docs/typescript-plan.md, phase 8: written from the code that makes each value.
declare namespace SF {
  /** a board's settings in a grid of livegrid.ts: each grid keeps its own (the Leaderboard's widget settings, a Home card and its options, a Driver stats cell) */
  type LiveGridOptions = Record<string, any>; // any: settings of a kind each grid's own page decides (Leaderboard, Home card, Driver stats cell), read by name there; as unknown, liveview.ts would need a cast where it hands a matched design id on
  /** a corner cell of a grid (livegrid.ts: column c and row r, from 1) */
  interface LiveGridCorner {
    c: number;
    r: number;
  }
  /** a corner and the cells it covers (livegrid.ts overlaps, covers) */
  interface LiveGridSpan extends LiveGridCorner {
    w: number;
    h: number;
  }
  /** a board of a grid (livegrid.ts clean): its corner, its span and its settings */
  interface LiveGridBoard extends LiveGridSpan {
    opt: LiveGridOptions;
  }
  /** a grid as livegrid.ts clean makes it */
  interface LiveGridShape {
    cols: number;
    rows: number;
    boards: LiveGridBoard[];
  }
  /** any grid livegrid.ts clean is handed (from the settings, a file, a mistake): checked field by field */
  interface LiveGridInput {
    cols?: unknown;
    rows?: unknown;
    boards?: unknown;
  }
  /** a board of a grid before livegrid.ts clean checked it */
  interface LiveGridRawBoard {
    c?: unknown;
    r?: unknown;
    w?: unknown;
    h?: unknown;
    opt?: unknown;
  }
  /** what livegrid.ts cells gives for a cell: a board at its corner and its index, or an empty cell (B: the board of the grid that uses these
   * rules, such as SF.DriverGridBoard for the Driver stats grid) */
  type LiveGridCell<B = LiveGridBoard> =
    | { board: B; index: number; empty?: undefined; c: number; r: number }
    | { board?: undefined; index?: undefined; empty: true; c: number; r: number };

  /** a session or track record lap (liveshare.ts sessionRecord, trackRecord) */
  interface TimingRecordLap {
    time: number;
    name?: string;
  }
  /** the options of a row of the Settings Sheet as generalpage.ts R makes it: the hint under its name, and a class */
  interface GeneralRowOptions {
    hint?: Element[];
    cls?: string;
  }
  /** how generalpage.ts makes a row of the Settings Sheet (R of build or storageOn): its name, the words under it, its controls (a control, a list, or null) */
  type GeneralRowMaker = (title: string, desc: string, controls: unknown, o?: GeneralRowOptions) => HTMLElement;
  /** how generalpage.ts makes a group of rows of the Settings Sheet in a box (group of build or storageOn): its heading and note, its rows (null: left out) */
  type GeneralGroupMaker = (into: HTMLElement, title: string, note: string, rows: (HTMLElement | null)[]) => HTMLElement;
  /** a page of App Settings in the Double Rail (generalpage.ts SettingsRail PAGES): its lead, and where its tabs, sections and body are */
  interface SettingsRailPage {
    lead: string;
    /** every section of the page, one under the other */
    all?: boolean;
    /** the selector of the page's own tabs, and the name of their list */
    tabs?: string;
    tabsLabel?: string;
    /** the selector of the part that becomes the sheet */
    body?: string;
    /** the sections as tabs, after this element */
    secTabs?: string;
    /** a section of the page that is not shown now */
    hide?: (id: string) => boolean;
  }
  /** what a chart widget is drawn for (chartwidgets.ts: Timing's frame, or the editor's sample race): the race, the records, the lane colours and the saved chart designs */
  interface ChartWidgetState extends ChartExtraState {
    track?: { targetLap?: unknown; lanes?: unknown; name?: string } | null;
    personalBest?(driverId: string | undefined): number;
    trackRecord?(): TimingRecordLap | null;
    layout?: Partial<WidgetLayout> | null;
    chartDesigns?: ChartDesign[];
  }
  /** a driver's line of a chart as chartwidgets.ts model makes it: its reference and latest value (s; null: none), and whether it is a virtual rival */
  interface ChartWidgetSeries extends ChartSeries {
    reference: number | null;
    latest: number | null;
    virtual: boolean;
  }
  /** a chart as chartwidgets.ts model makes it (D: its cleaned design): the lines, the laps shown (from, last), and how many laps were left out */
  interface ChartWidgetModel<D> {
    d: D;
    /** the "laps" are the stages of a rally */
    rally?: boolean;
    /** the cars the state has, chosen or not */
    cars: number;
    /** why there is no car to draw, and a sentence under the chart */
    none?: string;
    say?: string;
    places?: RallyPlaces;
    series: ChartWidgetSeries[];
    from: number;
    last: number;
    excluded: number;
  }
  /** a widget as timing.ts draws it: a layout's widget, or a part of one (a leaderboard of a grid, a cell, a composition's component); a chart has its size */
  type TimingWidget = Partial<Widget> & { type: string; chartSize?: { width: number; height: number } };
  /** what timing.ts content gives for a widget: its HTML, and maybe its colours, a button's state, the design rule that holds, the charts of a composition */
  interface TimingContent {
    html: string;
    bg?: string;
    color?: string;
    button?: boolean;
    disabled?: boolean;
    designRule?: unknown;
    components?: WidgetComponentDescriptor[];
    chartTrack?: unknown;
  }
}

// The types of part d of set r8 of docs/typescript-plan.md, phase 8 (the Performance figures, the announcer, the packs,
// the rule plugins, the widget settings, the database views, the DS simulator and protocol, the Trackmate monitor, BoP and the
// smaller screens beside them): what those files make and pass around that the shared types do not already name.
declare namespace SF {
  // ---- perf.ts: the Performance report ----
  /** a script, by name, in ms (perf.ts loafFrom) */
  interface PerfPart {
    name: string;
    ms: number;
  }
  /** a long animation frame made safe (perf.ts loafFrom) */
  interface PerfLoaf {
    dur: number;
    script: number;
    render: number;
    forced: number;
    top: PerfPart | null;
  }
  /** a script of a long animation frame, as the browser tells it (perf.ts loafFrom; not in the DOM types) */
  interface PerfLoafScript {
    duration?: number;
    forcedStyleAndLayoutDuration?: number;
    sourceFunctionName?: string;
    invoker?: string;
    sourceURL?: string;
  }
  /** a long-animation-frame entry: a PerformanceEntry with what Chromium adds (perf.ts loafFrom; not in the DOM types) */
  interface PerfLoafEntry {
    duration: number;
    startTime: number;
    renderStart?: number;
    scripts?: PerfLoafScript[];
  }
  /** how a screen kept up over some seconds (screenmeter.ts) */
  interface MeterSpan {
    seconds: number;
    /** frames a second */
    fps: number;
    /** the longest time between two frames, ms */
    gap: number;
    /** what the app draws in a frame, on average and at most, ms */
    avg: number;
    draw: number;
  }
  /** the figures of one screen (screenmeter.ts) */
  interface MeterFigures {
    /** it is on the display now; else `now` is of the moment (`at`, epoch ms; 0: never) that it was last there */
    on: boolean;
    at: number;
    /** the last ten seconds; null: not long enough on */
    now: MeterSpan | null;
    /** the last half minute */
    half: MeterSpan | null;
    /** the worst since this moment (epoch ms), ms; long: how long the window stood still at most */
    since: number;
    worst: { gap: number; draw: number; long: number };
    /** the widgets that took most of the drawing since then: ms in all, and the longest part */
    widgets: { type: string; ms: number; max: number }[];
  }
  /** a screen in the report: what the window knows of it */
  interface PerfScreen {
    no: number;
    /** browser: on another device, which this app cannot measure */
    kind: 'window' | 'browser';
    figures: MeterFigures | null;
    /** how long ago it told them, ms */
    age: number;
  }
  /** the rally that is open, for the report (perfui.ts) */
  interface PerfRally {
    /** when it was opened (epoch ms) */
    since: number;
    hall: MeterFigures;
    page: MeterFigures;
    screens: PerfScreen[];
  }
  /** a row of the history, one every 30 seconds while a rally is open (perf.ts sample) */
  interface PerfHistoryRow {
    at: number;
    /** the longest pause of the hall, ms */
    hall: number | null;
    /** the slowest of the screens that are on: frames a second, and the longest time between two frames */
    fps: number | null;
    gap: number | null;
    screens: number;
    memMB: number | null;
    cpu: number | null;
    heapMB: number | null;
  }
  /** something that happened, with its clock time (perf.ts mark, cleanMain) */
  interface PerfMark {
    at: number;
    text: string;
  }
  /** the slow frames of the last ten seconds, on average (perf.ts snapshot) */
  interface PerfLoafSum {
    count: number;
    avg: number;
    max: number;
    script: number;
    render: number;
    forced: number;
    top: PerfPart[];
  }
  /** what this window measured over the last ten seconds (perf.ts snapshot) */
  interface PerfSnapshot {
    seconds: number;
    fps: number | null;
    slowest: number | null;
    longCount: number;
    longMax: number;
    skipped: number | null;
    loaf: PerfLoafSum | null;
    history?: PerfHistoryRow[];
    marks?: PerfMark[];
  }
  /** what the monitor keeps (perf.ts createMonitor) */
  interface PerfMonitorState {
    frames: [number, number][];
    longs: [number, number][];
    skip: [number, number][];
    loafs: [number, PerfLoaf][];
    last: number | null;
    started: number | null;
    /** when the rally was opened (epoch ms) */
    rally: number | null;
    hist: PerfHistoryRow[];
    histAt: number | null;
    marks: PerfMark[];
  }
  /** a window of the app as the core tells it, made safe (perf.ts cleanMain) */
  interface PerfWindow {
    /** the number of a live screen; 0: no live screen */
    no: number;
    main: boolean;
    live: boolean;
    visible: boolean;
    minimized: boolean;
    focused: boolean;
    pid: number | null;
    cpu: number | null;
    memMB: number | null;
    shares: boolean;
    /** what a live screen told of itself (screenmeter.ts), and how long ago (ms) */
    figures: MeterFigures | null;
    age: number;
  }
  /** what only the window knows, for the report (perfui.ts: the look, picmemo.ts linkStats, the rally that is open) */
  interface PerfReportExtra {
    version?: string;
    when?: string;
    screen?: { w: number; h: number; dpr: number } | null;
    look?: { depth: string; layers: boolean } | null;
    links?: {
      on?: boolean;
      count?: number;
      bytes?: number;
      ready?: { made?: number; left?: number; waiting?: number; ms?: number };
    } | null;
    rally?: PerfRally | null;
    /** the clock (epoch ms) */
    wall?: number;
    /** the name of a widget type */
    nameOf?: (type: string) => string;
  }
  /** the clocks of a monitor, for the tests (perf.ts createMonitor) */
  interface PerfMonitorOptions {
    now?: () => number;
    wall?: () => number;
  }
}

// The Content Packs page (packsui.ts)
declare namespace SF {
  /** a theme of a content pack (packs:list; packsui.ts render) */
  interface ContentPackTheme {
    id: string;
    name: string;
    colors: Record<string, string>;
    warnings: string[];
  }
  /** a content pack as the pack library shows it: installed, or chosen to install (packs:list, packs:open; packsui.ts render) */
  interface ContentPackView {
    manifest: { id: string; name: string; author?: string; version?: string; license?: string; description?: string };
    enabled?: boolean;
    compatibility?: string;
    counts: Record<string, number>;
    /** the kinds of the pack that this version of the app does not have: { kind: how many } */
    left?: Record<string, number>;
    themes: ContentPackTheme[];
    previousVersion?: string;
    previousAuthor?: string;
  }
  /** the content of one kind that can be put in a pack: its name, and the saved items (packs:list choices) */
  interface ContentPackChoice {
    label: string;
    items: { id: string; name: string }[];
  }
  /** the pack library as the Content Packs page shows it (packs:list; packsui.ts render) */
  interface ContentPackModel {
    raceLocked?: boolean;
    /** '' or why nothing can be changed while a rally is open */
    locked?: string;
    error?: string;
    packs: ContentPackView[];
    choices: Record<string, ContentPackChoice>;
    apiVersion: number | string;
    appVersion: string;
    canRecover?: boolean;
  }
}
// The list views of the database pages (database/views.ts)
declare namespace SF {
  /** a column (or a row) a View settings bar offers (database/views.ts viewGroup): its title, and when it is shown */
  interface ViewChoice extends ViewColumn {
    label: string;
    note?: string;
  }
}
// The virtual DS box (dssim.ts)
declare namespace SF {
  /** one frame the virtual DS box sends (dssim.ts frame): a first-crossing marker, or a lap with the lap time the box measured (ms) */
  interface DsSimFrame {
    model: string;
    seq: number;
    lane: number;
    counter: number;
    ms?: number;
    marker?: boolean;
  }
  /** how a virtual DS box is made (dssim.ts createSim; a test gives its own clock and chance) */
  interface DsSimOptions {
    model?: string;
    lanes?: number;
    now?: () => number;
    random?: () => number;
  }
  /** an imaginary car of the virtual DS box (dssim.ts createSim) */
  interface DsSimCar {
    lane: number;
    lapMs: number;
    noise: number;
    next: number | null;
    counter: number;
    marked: boolean;
    lastMs?: number;
  }
  /** the virtual DS box (dssim.ts createSim): its cars and what it has sent, and its methods (set one by one after it is made) */
  interface DsSimState {
    model: string;
    lanes: number;
    cars: DsSimCar[];
    seq: number;
    running: boolean;
    sent: number;
    onData(f: (bytes: Uint8Array) => void): () => boolean;
    write(): void;
    start(t?: number): void;
    stop(): void;
    tick(t?: number): void;
    asPort(tickMs?: number): DsSimPort;
  }
  /** the virtual DS box as a Web Serial port, for the DS page (dssim.ts asPort) */
  interface DsSimPort {
    virtual: boolean;
    getInfo(): { virtual: boolean };
    open(): Promise<void>;
    close(): Promise<void>;
    setSignals(): Promise<void>;
    getSignals(): Promise<{ clearToSend: boolean; dataSetReady: boolean; dataCarrierDetect: boolean; ringIndicator: boolean }>;
    readable: ReadableStream<Uint8Array> | null;
    writable: WritableStream<unknown> | null;
    sim: DsSimState;
  }
}
// The Trackmate page's Live monitor (tmmonitor.ts)
declare namespace SF {
  /** a lane of the Live monitor: its passes, the last one (ms), the last and the best time between two (tmmonitor.ts hit) */
  interface TmMonitorLane {
    passes: number;
    at: number;
    lap: number;
    best: number;
  }
  /** a line of "What came in" (tmmonitor.ts say): when, who (a lane, a sensor, the Trackcall button: lane -1 and -2), what */
  interface TmMonitorLine {
    at: number;
    who: string;
    lane: number;
    what: string;
  }
  /** what the Live monitor keeps (tmmonitor.ts create): the last letter of every sensor, the lanes by number, the Trackcall button, the lines */
  interface TmMonitorState {
    sensors: { seen: number; start: number }[];
    lanes: Record<number, TmMonitorLane>;
    call: { count: number; at: number; gap: number };
    log: TmMonitorLine[];
  }
}
// The plugin pages (pluginpages.ts)
declare namespace SF {
  interface PluginDisplayView {
    /** what the page or tool is for (plugindisplay.ts descriptor; pluginpages.ts show) */
    description?: string;
  }
  /** an input of a plugin's widget, page or tool (the display catalogue; pluginpages.ts readFields) */
  type PluginDisplaySetting = NonNullable<PluginDisplayView['settings']>[number];
}

// Types of set r8 (part e): the audio set editor's studio (audiostudio.ts), Layout Try in the Layout Editor (layouttry.ts). docs/typescript-plan.md, phase 8: written from the code that makes each value.
declare namespace SF {
  // ---- the audio set editor (audiostudio.ts) ----
  /** (merged) a sentence of an audio set also keeps the name of its recording (audioedit.ts writes it with the file) */
  interface AudioLine {
    fileName?: string;
  }
  /** what the audio studio shows (audiostudio.ts audioView; audioedit.ts and audioboothview.ts change it): the tab, the subject, the open call,
   * the search and filter, the preset, the sentence shown per call, the folders that are open, and the sentence to hear */
  interface AudioStudioView {
    tab: string;
    category: string;
    call: string;
    search: string;
    filter: string;
    profile: string;
    variations?: Record<string, number>;
    folders?: Record<string, boolean>;
    tryText?: string;
  }
  /** a call of the audio set being edited (audioedit.ts audEd.draft, from Sound.defaultSet and Sound.normalize): every call has its sentences */
  interface AudioStudioDraftCall extends AudioCall {
    lines: AudioLine[];
  }
  /** the audio set being edited (audioedit.ts audEd.draft): the editor keeps the volume a number; the call settings are read by their key */
  interface AudioStudioDraft extends AudioSet {
    volume: number;
    calls: Record<string, AudioStudioDraftCall>;
    [setting: string]: unknown;
  }
  /** a race call or an ambient sound as the audio studio draws it (announcer.ts CALLS and AMBIENT): a race call has a group, an ambient sound
   * a section (and loop when it plays on and on) */
  interface AudioStudioCallDef {
    id: string;
    group?: string;
    section?: string;
    label: string;
    vars: string[];
    loop?: boolean;
    added?: boolean;
  }

  // ---- Layout Try in the Layout Editor (layouttry.ts) ----
  /** the sample race of Layout Try (layouttry.ts start and compute): the time (ms), the moment, the cars, 1x or 4x, whether it runs, and what
   * WidgetPreview.play made of it (the race state the widgets read, the leader's lap, the clock). start keeps the options it was given (fresh) */
  interface LayoutTryPlay {
    t: number;
    moment: string;
    lanes: number;
    speed: number;
    running: boolean;
    /** (only passed on to the widgets' preview, editor.ts editorPreviewContext) */
    shared?: unknown;
    lap?: number;
    clock?: string;
    fresh?: boolean;
  }
  /** (merged) what Layout Try keeps on the layout being edited (layouttry.ts): the sample race, its timer, and how a warning selects a widget */
  interface LayoutEditing {
    /** (2026-12, Leaderboard Editor) the widget theme the rows are previewed in (not saved) */
    rowPreviewTheme?: string;
    play?: LayoutTryPlay | null;
    playTimer?: ReturnType<typeof setInterval> | null;
    ltSelect?: (i: number) => void;
  }
}
