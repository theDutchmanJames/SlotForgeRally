// The app's settings (db.ts getSettings: name.settings.json beside the database; main.ts lifecycle.settings(); the page's state.settings).
// docs/typescript-plan.md, phase 8: written from the code that reads and writes them and what the full test suite saw at run time. A setting
// is there only once it was changed (the app falls back to its own default), so every field is optional.
declare namespace SF {
  interface Settings {
    theme?: string;
    appName?: string;
    welcome?: string;
    clubLogo?: string;
    uiScale?: number;
    depth?: number;
    titleSize?: number;
    pictureQuality?: string;
    distanceUnit?: string;
    speedUnit?: string;
    /** times where no rulebook says it (speed.ts timesOf): the decimals, and rounded or cut off */
    timeDp?: number;
    timeShow?: 'round' | 'truncate';
    /** the speed of a stage: of a real car (times the scale; not set), or of the model */
    speedKind?: 'scale' | 'model';
    rules?: string;
    // the Home page
    homeHeader?: string;
    homeHeaderHeight?: number | string;
    homeHeaderPos?: { x: number; y: number };
    homeLogoPos?: { x: number; y: number };
    homeLogoShare?: number | string;
    homeLogoSide?: string;
    /** the Home grid as Customize saved it (null: back to the default); read only through homegrid.ts gridOf, which checks it */
    homeGrid?: unknown;
    // (driverGrid: typed with the renderer, types/renderer/state.d.ts: its shape is made of the page's types)
    /** the Live Race Leaderboard grid as Customize saved it; read only through livegrid.ts gridOf, which checks it */
    liveGrid?: unknown;
    // the last race and its plans
    lastSetupId?: string;
    champId?: string | null;
    champTag?: ChampHomeTag | null;
    /** per race setup: which driver drives in which lane */
    // (assignments: typed with the renderer, types/renderer/state.d.ts: its shape is made of the page's types)
    /** per race setup: the heats edited by hand (landing.ts), kept while the plan they were made from (key) is the same */
    heatEdits?: Record<string, HeatEditSetting>;
    /** the race estimates of the lap race; no page changes them any more; read only through estimates.ts policy, which checks it */
    raceEstimates?: unknown;
    /** per race setup: the seed its heats are drawn with (heats.ts newSeed) */
    heatSeeds?: Record<string, number>;
    /** Solo: the lane per race setup */
    soloLane?: Record<string, number>;
    padLayout?: string;
    padChamp?: number[];
    padDamage?: number[];
    padLaps?: number[];
    padPoints?: number[];
    padSeconds?: number[];
    // the timing hardware
    timingHw?: string;
    // (devices, stageSources: typed with the renderer, types/renderer/state.d.ts)
    /** when the backup key of a stage counts: only while its source does not answer (the usual choice), always, or never */
    backupKeys?: 'fails' | 'always' | 'never';
    /** the F keys time also while a text field has the focus (not set: they do) */
    keysInFields?: boolean;
    /** the Timing Desk shows the timing details of every sensor */
    hwAdvanced?: boolean;
    tmAuto?: boolean;
    tmDeb?: number;
    tmLanes?: number;
    tmLaneMap?: number[];
    tmNC?: boolean;
    tmRelayNC?: boolean;
    dsType?: string;
    /** the DS interface that was connected last (dsui.ts), so it connects by itself */
    dsDevice?: { vid: number; pid?: number };
    // (dsSerial: typed with the renderer, types/renderer/state.d.ts: its shape is made of the page's types)
    /** whether the DS clock counts on while the race is paused (dsui.ts) */
    dsPause?: 'count' | 'stop';
    /** the USB devices the user said are not timing hardware (app.ts, hwdetect.ts idOf) */
    hwIgnored?: string[];
    hwDiagnostics?: boolean;
    // the network and the phones
    netOn?: boolean;
    netPort?: number;
    netPassword?: string;
    /** the live screens of a rally, a set per event (read only through screenset.ts cleanStore) */
    liveScreens?: unknown;
    /** which pages phones may open (screenset.ts pages) */
    livePages?: Partial<Record<string, boolean>>;
    /** Racers choose on their phone: the service card on the My car page (default off) */
    phoneService?: boolean;
    /** … and their card counts at once, without the desk (default off) */
    phoneServiceNow?: boolean;
    /** My car shows what the game systems did to the runs of the car (default off; always on with phoneService) */
    phoneEffects?: boolean;
    /** the sections of a rulebook this club never uses: left out of the editor (RulebookWords.hiddenOf) */
    hiddenRules?: string[];
    // views and screens
    dbView?: string;
    directorView?: string;
    /** the Live Race results view (editor.ts); read only through resultsview.ts clean, which checks it */
    resultsView?: unknown;
    /** the look of the race results screen (Customization › Race Results Screen): 'follow' (the race layout's theme), 'classic' or a widget theme; read through RaceOver.lookOf */
    resultsLook?: string;
    /** the columns shown per table and view, nested by path (database/views.ts); read only through viewset.ts get and put, which check every step */
    viewSettings?: unknown;
    /** the first-start guide: its progress, or how it ended (setupwizard.ts) */
    setupGuide?: SetupGuideSetting | 'done' | 'skipped';
    /** which car a driver drives in a class (setupwizard.ts, Cars & classes): driver id, class id, car id */
    driverCars?: Record<string, Record<string, string>>;
    /** the race systems a club hides from the race setup (editor.ts) */
    setupHidden?: string[];
    /** the size of the Race Control monitor (racecontrol.ts sizeOf) */
    raceMonitor?: string;
    pdfMode?: string;
    /** the pages a results PDF has (database/results.ts) */
    pdfPages?: Record<string, boolean>;
    widgetLayers?: boolean;
    // (garage: typed with the renderer, types/renderer/state.d.ts: its shape is made of the page's types)
    tyreStints?: boolean;
    tyreWornRed?: boolean;
    // the rally (stageSources and devices: with the timing devices; liveScreens: with the live screens)
    /** the driver this computer practises for (the racer's side) */
    racingAs?: string;
    /** the cars a driver put in his garage, and the ones he took out of it (driver → cars) */
    myCars?: Record<string, string[]>;
    notMyCars?: Record<string, string[]>;
    /** the stages of this driver at home, not the club's (stage library) */
    homeStages?: string[];
    /** the practice page: the choices that stay (practicerun.ts reads them field by field) */
    practice?: unknown;
    /** other keys for the key caps of Hall Control: cap → key; what is not here is the usual one */
    hallKeys?: Record<string, string>;
    /** the pads of the Director page on a phone; left out: the usual ones */
    directorPads?: string[];
    /** the reasons that are offered with a correction, per kind; what is not here has the usual ones */
    /** when the first car of the next championship round goes, HH:MM (Home) */
    roundTime?: string;
    hallReasons?: Partial<Record<string, string[]>>;
    /** the words of a marshal note: the usual ones that are not offered, and the club's own */
    hallNotes?: { off?: string[]; own?: string[] };
    // saving
    autoBackup?: AutoBackupSetting;
    backgroundSave?: boolean;
    /** false: the computer may go to sleep while a rally is open */
    rallyAwake?: boolean;
    [setting: string]: any; // any: dynamic key (read by a computed name: the remembered devices in hwdetect.ts rememberedFor and app.ts reconnectTiming, hwLastUsed and hwNoteUsed; the lane maps in hwdeskview.ts deskSensors and deskOrder. unknown would need a cast at each, and at every setting read by name that is not listed above)
  }
  /** a race setup's heats edited by hand (landing.ts: settings.heatEdits) and the plan key they were made for */
  interface HeatEditSetting {
    key: string;
    schedule: HeatSlot[][];
  }
  /** the first-start guide on its way (setupwizard.ts keep): read field by field by setupwizard.ts progressOf */
  interface SetupGuideSetting {
    step?: number;
    v?: number;
    audio?: { preset?: string; setId?: string };
  }
  /** the automatic backups (transferui.ts; read by auto-backup.ts config, which falls back on each field) */
  interface AutoBackupSetting {
    on?: boolean;
    every?: string;
    keep?: number;
    folder?: string;
  }
  /** the championship session chosen on Home (settings.champTag: renderer/landing.ts sets it, championship.ts active reads it) */
  interface ChampHomeTag {
    champId: string;
    roundId: string;
    sessionId: string;
    setupId: string;
    /** a session that was picked by hand, to drive it again */
    again?: boolean;
  }
}
