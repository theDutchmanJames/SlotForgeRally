// Types of set r5 (docs/typescript-plan.md, phase 8, typed by hand): the
// heats, Multi-Class, the find index, the report, the rotations, the weather, the charts and the other screens of the set.
// Each is written from the code that makes it.
declare namespace SF {
  /** a class of a Multi-Class System as the race keeps it (multiclass.ts clean; freeze gives it the name, colour and icon of its race class) */
  interface MultiClassProfileClass {
    id: string;
    name: string;
    color: string;
    icon: string;
    /** its own points table (empty: the race's) */
    points: number[];
  }
  /** a Multi-Class System as a race keeps it (multiclass.ts clean, freeze) */
  interface MultiClassProfile {
    name: string;
    classes: MultiClassProfileClass[];
    /** car, driver, team or roster */
    assignment: string;
    driverClasses: { driverId: string; classId: string }[];
    /** mixed or separate */
    heats: string;
    /** overall, class or both */
    pointsMode: string;
    display: string;
    announcements: boolean;
  }
  /** a thing Find can find, as it is given to the index (findindex.ts build add, mainbar.ts pages and actions): its kind, title (t), line
   * (sub) and the facts its preview shows, by name */
  interface FindEntry {
    kind: string;
    id?: string;
    t?: string;
    sub?: string;
    w?: string;
    icon?: string;
    words?: unknown[];
    key?: string;
    tn?: string;
    tw?: string[];
    ow?: string[];
    [field: string]: unknown;
  }
  /** a thing of the index, ready to be searched (findindex.ts prep): its key and its words */
  interface FindItem extends FindEntry {
    key: string;
    t: string;
    tn: string;
    tw: string[];
    ow: string[];
    /** the ids of the things it is linked to */
    links?: unknown[];
    date?: string;
    /** the group it is listed under (findindex.ts search) */
    g?: string;
    /** a setting of the settings search: its own score */
    score?: number;
    setting?: unknown;
    go?: unknown;
  }
  /** what the index asks the page (mainbar.ts ctxOf): the title of a record, the unit of lengths, a track's lane lengths and a championship's state */
  interface FindContext {
    titleOf?(e: string, x: unknown): string;
  }
  /** how Find searches (findindex.ts search): a chip, the keys opened lately, the settings that match, how many, and the thing whose races are listed */
  interface FindSearchOptions {
    kind?: string;
    recent?: (string | FindItem)[];
    settings?: FindItem[];
    /** the cars and runs that were looked up for what is typed (home/rallyfind.ts) */
    found?: FindItem[];
    max?: number;
    /** only what has the words in its own title (while the records are still read) */
    titles?: boolean;
    of?: Pick<FindItem, 'id' | 'kind' | 't'> | null;
  }
  /** (merged into SF.LapFields, types/shared/results.d.ts) a lap of a heat race carries its heat and the final it was (report.ts lapGroups) */
  interface LapFields {
    heat?: number;
    final?: string;
  }
  /** a car a chart draws (chartextras.ts): the engine's car, or a rival (a comparison-only rival is left out of the order; a virtual rival drives its profile) */
  interface ChartCar extends Car {
    comparisonOnly?: boolean;
    /** a rally: the car's own colour (its turn among all cars) and its number */
    colour?: number;
    no?: number;
    profile?: { end?: string; reference: number; speed: number } | null;
  }
  /** a lap of a chart's series (chartwidgets.ts): its time (s; null: not counted, and why) */
  interface ChartPoint {
    lap: number;
    value: number | null;
    reason?: string;
  }
  /** a driver's line of a chart (chartwidgets.ts) */
  interface ChartSeries {
    name: string;
    color: string;
    lane: number;
    /** a rally: the number of the car */
    no?: number;
    dq?: boolean;
    points: ChartPoint[];
  }
  /** a step of the position chart (chartextras.ts positions): when (race seconds) a car took a place */
  interface ChartStep {
    time: number;
    rank: number;
  }
  /** the settings of a chart of the extra styles (chartextras.ts: a chart design as the chart widget gives it) */
  interface ChartExtraDesign {
    name: string;
    /** track, box, hist, position or heat */
    style: string;
    whisker?: string;
    bin?: unknown;
    heatReference?: string;
    history: string;
    trackDrawing?: string;
    pace?: string;
    pits?: boolean;
    legend?: boolean;
    direction: string;
    /** the redraws per second of Live Track ('0': none) */
    motion?: string;
    frequency?: string;
    labels?: boolean;
    excluded?: boolean;
    thickness?: unknown;
    patterns?: boolean;
    /** Position History in a rally: after each slot, or after each stage */
    places?: string;
    /** a rally: which cars (chartwidgets.ts CARS), how many (null: a design from before this setting), and the place in the rally or in the class */
    drivers?: string;
    count?: number | null;
    placeIn?: string;
  }
  /** what a chart is drawn for (chartwidgets.ts): the track, the race and the time now; preview: the editor's made-up race */
  interface ChartExtraState {
    track?: { targetLap?: unknown; lanes?: unknown; name?: string } | null;
    eng: Race & { rivals?: ChartCar[] };
    preview?: boolean;
    now: number;
    /** a rally: the places after every slot and stage, and the best time of each stage (s) */
    rallyChart?: boolean;
    places?: RallyPlaces;
    stageBests?: (number | null)[];
    /** why there is no car to draw; what is not there; the cars of the chosen class */
    chartNone?: string;
    chartSay?: string;
    chartClass?: string[];
  }
  /** an option of a Home card (homegrid.ts CARDS): check, select, text, longtext, number or imageset; the fields of its type */
  interface HomeCardOption {
    key: string;
    label: string;
    type: string;
    default?: unknown;
    choices?: string[][];
    /** number: the limits (text: the longest) */
    min?: number;
    max?: number;
    /** number: temp or speed (it follows the card's units) */
    unit?: string;
    input?: string;
    placeholder?: string;
    /** longtext: the lines of its box */
    rows?: number;
    suffix?: string;
    /** imageset: the kind of picture set it offers */
    kind?: string;
    /** options with the same row sit on one line */
    row?: string;
  }
  /** a card Home can show (homegrid.ts CARDS) */
  interface HomeCard {
    key: string;
    label: string;
    note: string;
    /** Start a race: always on Home, never in the grid */
    fixed?: boolean;
    /** a card of a rally game system: only offered while the system is on */
    system?: RallyGameSystem;
    options: HomeCardOption[];
  }
  /** a page of the Shortcuts card: a tab with maybe a page in it, or a page of Results; null opens the live screens */
  interface HomeShortcut {
    key: string;
    label: string;
    on: boolean;
    to: { tab?: string; sub?: string; settingsSub?: string; results?: string } | null;
  }
  /** a setting a plugin declares (its manifest; pluginsui.ts field draws it): boolean, select, number or text */
  interface PluginSettingField {
    id: string;
    type: string;
    label: string;
    /** select: the choices */
    choices?: unknown[];
    /** number: the limits */
    min?: number;
    max?: number;
  }
  /** a plugin package opened for review before it is installed (plugins:open in main.ts): untrusted IPC payload, shown escaped */
  interface PluginPackage {
    canceled?: boolean;
    bytes: number;
    digest: string;
    fileCount: number;
    previousVersion?: string;
    manifest: { name: string; author: string; version: string; license: string; description: string };
  }
  /** a press of an adjustment pad that Undo can take back (adjustpad.ts history): before is the number it started from, in the unit of the amount */
  interface AdjustEntry {
    lane: number;
    group: string;
    amount: number;
    text: string;
    before: number;
    at: number;
    /** the race window has shown what it really changed */
    settled: boolean;
  }
  /** a widget, a page or a tool a plugin offers (its manifest's display part): untrusted IPC payload, shown escaped */
  interface PluginDisplayView {
    id: string;
    label: string;
    /** a widget: lane or race */
    scope?: string;
    settings?: { id: string; label: string; type: string; default?: unknown; min?: number; max?: number; choices?: unknown[] }[];
  }
  /** a plugin as the display catalogue lists it (plugin:display-catalog in main.ts): its widgets, pages and tools */
  interface PluginDisplayEntry {
    id: string;
    name: string;
    state: string;
    display: { widgets: PluginDisplayView[]; pages: PluginDisplayView[]; tools: PluginDisplayView[] };
  }
  /** a page of the plugin pages that asks for displays and draws them (pluginpages.ts, given to PluginDisplayClient.setPage) */
  interface PluginDisplayPage {
    demand(): void;
    paint(): void;
  }
}
