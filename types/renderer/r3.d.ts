// The types of set r3 (docs/typescript-plan.md, phase 8, typed by hand): Home (landing.ts), the Record Book, the results and the sheets of the
// Database, the statistics, Virtual Rivals, the leaderboard rows, the widgets' views and compositions, the parallel port and
// timing plugins, the dialogs and the smaller renderer files of the set. Fields the global records lack (Slotcar, MultiClassSystem) are added by
// interface merging.
declare namespace SF {
  /** a lane (or a participant) of the race on Home: who drives, in what (landing.ts renderHome rows, kept in the setting assignments) */
  interface HomeLaneRow {
    raceClass?: string;
    driverId?: string;
    carId?: string;
    rivalProfileId?: string;
    teamId?: string;
    /** not here today (a rotation) */
    absent?: boolean;
    /** (the rows are changed by the name of a field) */
    [field: string]: unknown;
  }

  /** a list Home reads (app.ts readReferenceSet): the records of one kind and the revision of the catalogue they come from */
  interface HomeReferenceGroup {
    items: any[]; // any: records of eleven kinds in one list of lists; each is typed where landing.ts uses it
    revision?: string | null;
    scope?: string;
  }

  /** a card in the grid of Home (homegrid.ts, livegrid.ts; GridBoard: types/renderer/r7.d.ts): opt.card says which card */
  type HomeGridBoard = GridBoard<{ card?: string; [option: string]: unknown }>;
  /** a cell of the grid as Customize draws it (livegrid.ts cells): a board at its corner, or an empty cell */
  type HomeGridCell =
    | { board: HomeGridBoard; index: number; empty?: undefined; c: number; r: number }
    | { board?: undefined; index?: undefined; empty: boolean; c: number; r: number };

  /** the grid of the cards of Home (homegrid.ts gridOf, saved in the setting homeGrid) */
  type HomeGrid = { cols: number; rows: number; boards: HomeGridBoard[] };

  /** a Rival Setup as a race uses it (virtualrival.ts clean): the recorded laps it replays and how */
  type VirtualRivalProfile = {
    name: string;
    trackId: string;
    trackName: string;
    laneLength: number;
    sourceId: string;
    sourceDriverId: string;
    sourceHeat: string;
    sourceName: string;
    carName: string;
    recording: { time: number; lap: number; pit: boolean; invalid: boolean }[];
    from: number;
    to: number;
    includePits: boolean;
    speed: number;
    /** after the last lap: 'finish', 'repeat' or 'reference' */
    end: string;
    reference: number;
    /** 'competitor' or 'comparison' */
    mode: string;
    canFinish: boolean;
  };
  /** a virtual rival of a race (virtualrival.ts entries): its driver and its Rival Setup; grid: it has a lane of the grid (bindGrid) */
  interface VirtualRivalEntry {
    driverId: string;
    driverName: string;
    nickname: string;
    callsign: string;
    avatar: string;
    flag: string;
    profileId: string;
    profile: VirtualRivalProfile;
    grid?: boolean;
    lane?: number;
    participant?: number | string;
  }

  /** the fields of a track, driver or team sheet as the form has them now (database/sheets.ts: database.ts formValues) */
  type SheetValues = Partial<Track & Driver & Team>;
  /** what a sheet gets from the form (database.ts sheetCtx, and for wire: the item, its values, the book of the club and the More menu) */
  interface SheetContext {
    /** lengths in feet */
    ft?: boolean;
    country?(code: string | undefined): string;
    className?(id: string | undefined): string;
    rivalName?(id: string | undefined): string;
    members?(): unknown[];
    item?: { id: string; name?: string } | null;
    values?(): SheetValues;
    /** the book of the club (renderer/library/librarybook.ts) */
    book?(): Promise<unknown>;
    act?(act: string): void;
  }
  /** what wire gets: the sheet's context with the form's values now (database.ts openForm) */
  interface SheetWireContext extends SheetContext {
    values(): SheetValues;
  }
  /** a row design of a leaderboard (rows.ts): a layout of the per-driver widgets, with its rows' gap, header and colours (a state's colours by name: outBg, pitText ...) */
  type RowsDesign = WidgetLayout & {
    gap?: Num;
    header?: boolean;
    rowBg?: string;
    rowText?: string;
    altBg?: string;
    /** the rows take the colour of their state */
    states?: boolean;
    /** the states of a rally that a design can leave out or use (rows.ts OPTIONAL: only when true) */
    provOn?: boolean;
    classOn?: boolean;
    doneOn?: boolean;
  };
  /** a row design with its widgets, as the leaderboard draws it (rows.ts html; the editor's preview passes a record with only its widgets) */
  type RowsDesignWithWidgets = Partial<RowsDesign> & { widgets: Widget[] };
  /** the options of a leaderboard widget that rows.ts reads: the size, the gaps, the places shown, the class view, and the components it collects */
  interface RowsOptions {
    scale?: Num | null;
    gaps?: number;
    fill?: string;
    from?: Num;
    to?: Num;
    countOver?: string;
    classView?: string;
    classId?: string;
    laneTransparency?: unknown;
    components?: unknown[];
    layout?: unknown;
    chartDesigns?: unknown[];
    /** (2026-12) the leaderboard's widget theme, for the rows */
    theme?: string;
    [option: string]: unknown;
  }

  /** a widget drawn on a page (widgetview.ts mount), or a cell of a leaderboard row fitted on its own (fitCell): its widget, its element and value */
  interface WidgetViewNode {
    w: Partial<Widget> & { type: string; rowTextSize?: number };
    el: HTMLElement;
    val: HTMLElement;
    /** its layout, or what a preview gives in its place */
    layout: object;
    tit?: HTMLElement | null;
    /** a chart that a rally does not have: the widget is not shown */
    gone?: boolean;
    base?: unknown;
    last?: unknown;
  }
  /** a chart embedded in a composition (widgetview.ts updateComponents): it draws itself for the size of its cell */
  interface WidgetComponentDescriptor {
    id: string;
    render(size: { width: number; height: number }): { html: string; chartTrack?: unknown };
    state?: unknown;
  }
  /** the cell of an embedded chart, kept with its element (widgetview.ts componentCells) */
  interface WidgetComponentCell {
    el: HTMLElement;
    val: HTMLElement;
    descriptor?: WidgetComponentDescriptor;
    html?: string;
    chartTrackFrame?: unknown;
  }

  /** a block of a Widget Builder composition (widgetcompose.ts clean): a value, text, icon, picture, bar, ring, gauge, standard widget, or a group of blocks */
  interface ComposeBlock {
    id: string;
    /** (2026-12) a standard widget part: the theme touches switched on for it, '<theme>:<touch>' */
    themeExtras?: Record<string, boolean>;
    kind: string;
    /** its place on a free canvas (percent) */
    frame: { x: number; y: number; w: number; h: number };
    locked: boolean;
    label: string;
    key: string;
    text: string;
    role: string;
    align: string;
    size: number;
    grow: number;
    height: number;
    gap: number;
    columns: number;
    wrap: boolean;
    min: number;
    max: number;
    decimals: number | null;
    unit: boolean;
    icon: string;
    image: string;
    fit: string;
    component: string;
    options: WidgetOptions;
    rules: ComposeRule[];
    children: ComposeBlock[];
  }
  /** a rule of a block (widgetcompose.ts clean): when its conditions match, it hides the block, changes its text, its icon or its tone */
  interface ComposeRule {
    match: string;
    conditions: ComposeCondition[];
    action: string;
    text: string;
    icon: string;
    tone: string;
  }
  /** a condition of a rule: a reading compared with a value (widgetcompose.ts test) */
  interface ComposeCondition {
    key: string;
    op: string;
    value: string;
  }
  /** how a composition is drawn (widgetcompose.ts render, sample): its scope, the editor's selection, and the standard widgets inside it */
  interface ComposeRenderOptions {
    scope?: string;
    edit?: boolean;
    /** the sample of a standard widget: its html, or html with a render function (a chart) */
    /** (2026-12) the theme touches of a standard widget part: classes and attributes */
    part?: (n: ComposeBlock) => { cls: string; attr: string } | null;
    component?: (n: ComposeBlock) => any; // any: a widget's sample as Widgets.sampleOf gives it (its html, or an object with html and render)
    components?: unknown[];
    selected?: string;
    selection?: string[];
    values?: unknown;
    scenario?: string;
  }

  /** a word of a custom text widget it does not fill (layoutcheck.ts unknownWords): the word of the other scope, and a word it may have meant */
  interface LayoutWord {
    word: string;
    /** 'race' or 'lane': it is a word of the other kind of text widget ('' when of neither) */
    other: string;
    suggest: string;
  }

  /** what the editor's canvas is made with (editorcanvas.ts create): the canvas, the layout being edited, the html of a widget and how widgets are fitted */
  interface EditorCanvasOptions {
    canvas: HTMLElement;
    layout: WidgetLayout;
    html: (w: Widget) => string;
    fit: (els: HTMLElement[]) => void;
    /** (2026-12) the layout the theme module reads (a row design: with the theme it is previewed in) */
    themeLayout?: () => WidgetLayout;
  }
  /** a widget mounted on the editor's canvas (editorcanvas.ts create): its element, its lane badge, and what it was drawn from */
  interface EditorCanvasRecord {
    el: HTMLElement;
    badge: HTMLElement | null;
    signature: string;
    width: number;
    height: number;
    single?: boolean;
  }

  /** what the lights say about a rally (home/homepage.ts status): each light its lines, worked out already */
  interface HomeStatus {
    /** the rally on Home ('' : none) */
    name: string;
    running: boolean;
    /** how many stages it has, and how many are timed */
    stages: number;
    timed: number;
    timing: RaceCheckItem[];
    next: RaceCheckItem[];
    network: RaceCheckItem[];
    foot: string;
  }
  /** a line of the drop-down of the status lights (racecheck.ts build): its level, words, and the button that puts it right */
  interface RaceCheckItem {
    level: string;
    title: string;
    /** the inputs of a device, each seen or not */
    inputs?: { text: string; ok: boolean }[];
    sub?: string;
    fix?: { go: string; label: string };
  }
  /** a section of the drop-down: one light (racecheck.ts build) */
  interface RaceCheckSection {
    key: string;
    title: string;
    items: RaceCheckItem[];
    level: string;
    note?: string;
  }

  /** a column (or a row) of a table the View settings can show or hide (viewset.ts; stats.ts SESSION_COLUMNS ...): on is its default */
  interface ViewColumn {
    key: string;
    on?: boolean;
  }

  /** the words of a question or a message (dialogs.ts Dialog.confirm, Dialog.alert): its title, its buttons, and whether it is a dangerous one */
  interface DialogOptions {
    title?: string;
    ok?: string;
    cancel?: string;
    danger?: boolean;
  }
  /** a question with a few answers (dialogs.ts Dialog.choose) */
  interface DialogChooseOptions extends DialogOptions {
    choices?: DialogChoice[];
  }
  /** an answer of Dialog.choose: what it gives back, its words, a note under them, and the words of OK while it is picked */
  interface DialogChoice {
    value: unknown;
    label: string;
    note?: string;
    ok?: string;
  }

  /** what a widget preview is drawn with (widgetpreview.ts state): a scenario, the moving race, the layout, and the assets the preview gives */
  interface PreviewOptions {
    scenario?: string;
    play?: unknown;
    layout?: unknown;
    offset?: number;
    [option: string]: unknown;
  }
}
