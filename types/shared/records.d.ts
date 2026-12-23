// Made by tools/types-from-schema.cts from schema.js: do not change it by hand (run node tools/types-from-schema.cts after a change of schema.js).
// The records of the database, as they are stored (docs/typescript-plan.md, phase 1). Global types: SF.Slotcar, SF.Driver, ...
declare namespace SF {
  /** a number, or the text of one as a form kept it; empty when it is not set */
  type Num = number | string;
  /** what every record has */
  interface RecordBase {
    id: string;
    /** fields that schema.js does not list (statistics, looks, data of a later version): read them with a check */
    [extra: string]: unknown;
  }

  /** Stage (tracks) */
  interface Track extends RecordBase {
    /** Name */
    name?: string;
    /** Number of lanes */
    lanes?: Num;
    /** Scale */
    scale?: string;
    /** Surface */
    surface?: "gravel" | "tarmac" | "snow" | "mixed";
    /** Colour */
    colour?: string;
    /** Code */
    code?: string;
    /** Kind of stage */
    type?: "lapLoop" | "pointToPoint" | "crossover" | "longLoop";
    /** Laps in a run */
    laps?: Num;
    /** How the two lanes are used */
    crossoverMode?: "double" | "parallel";
    /** The car starts on */
    crossoverStartLane?: "1" | "2";
    /** It has a start and a finish beam */
    startFinish?: "" | "yes";
    /** How a run ends */
    finishBy?: "beam" | "hand";
    /** Split beams */
    splits?: Num;
    /** Names of the splits */
    splitNames?: string[];
    /** Sensors this stage needs */
    roles?: unknown;
    /** Start lights on the board */
    lights?: "" | "yes";
    /** The board switches the track power */
    powerRelay?: "" | "yes";
    /** Marshal button */
    marshalButton?: "" | "yes";
    /** Rules of this stage */
    overrides?: unknown;
    /** Length (metres) */
    length?: Num;
    /** Lane length modifier */
    laneModifier?: "none" | "bends" | "measured";
    /** The track length is that of */
    outsideLane?: "last" | "first";
    /** Distance between the lanes (millimetres, centre to centre) */
    laneSpacing?: Num;
    /** Full turns the track makes (left bends minus right bends) */
    netTurns?: Num;
    /** Length of every lane (metres), lane 1 first */
    laneLengths?: string;
    /** Number of sectors */
    sectors?: Num;
    /** Names of the sectors (optional) */
    sectorNames?: string;
    /** Fuel reference lap time */
    targetLap?: Num;
    /** Minimum lap time (seconds) */
    minLap?: Num;
    /** Maximum lap time (seconds) */
    maxLap?: Num;
    /** Deslot time (seconds) */
    deslotTime?: Num;
    /** Picture */
    picture?: string;
    /** Notes */
    notes?: string;
  }

  /** Slot car (slotcars) */
  interface Slotcar extends RecordBase {
    /** Class */
    raceClass?: string;
    /** Brand */
    brand?: string;
    /** Manufacturer */
    manufacturer?: string;
    /** Model */
    model?: string;
    /** Race number */
    number?: string;
    /** Body colour */
    colour?: string;
    /** Can it race? */
    availability?: "" | "Kept for one driver" | "Out for repair";
    /** Scale */
    scale?: string;
    /** First rallied (year) */
    firstRallied?: Num;
    /** Rear axle width (mm) */
    rearAxleMm?: Num;
    /** Ready-to-run car */
    rtr?: "" | "yes";
    /** Motor position */
    motorInline?: "" | "yes" | "angled" | "sidewinder";
    /** Magnet */
    noMagnet?: "" | "yes" | "no";
    /** Setups */
    setups?: { id: string; name: string; tyres?: string; gearing?: string; notes?: string }[];
    /** Motor */
    motor?: string;
    /** Tyres */
    tyres?: string;
    /** Gearing */
    gearing?: string;
    /** Weight */
    weight?: string;
    /** Main picture */
    picture?: string;
    /** More pictures (chassis, parts list…) */
    extraPictures?: unknown[];
    /** Service Interval */
    serviceInterval?: Num;
    /** Laps Driven */
    lapsDriven?: Num;
    /** Laps Since Last Interval */
    lapsSinceService?: Num;
    /** Last Serviced */
    serviceDate?: string;
    /** Services Done */
    servicesDone?: Num;
  }

  /** Driver (drivers) */
  interface Driver extends RecordBase {
    /** Name */
    name?: string;
    /** Nickname */
    nickname?: string;
    /** Callsign */
    callsign?: string;
    /** Colour */
    color?: string;
    /** Still racing? */
    retired?: "" | "retired";
    /** Driver type */
    driverType?: "human" | "virtual";
    /** Default racing class */
    raceClass?: string;
    /** Date of birth */
    dateOfBirth?: string;
    /** Country flag */
    flag?: string;
    /** Junior */
    junior?: "" | "yes";
    /** Tags */
    tags?: string;
    /** Club */
    club?: string;
    /** Notes */
    notes?: string;
    /** Avatar */
    avatar?: string;
  }

  /** Team (teams) */
  interface Team extends RecordBase {
    /** Default racing class */
    raceClass?: string;
    /** Team name */
    name?: string;
    /** Drivers of the team */
    drivers?: string[];
    /** Team picture */
    picture?: string;
  }

  /** Layout (layouts) */
  interface Layout extends RecordBase {
    /** Name */
    name?: string;
  }

  /** Class (raceclasses) */
  interface RaceClass extends RecordBase {
    /** Class name */
    name?: string;
    /** Letters on the badge */
    badge?: string;
    /** Picture on the badge */
    badgePicture?: string;
    /** First rallied in or after */
    yearFrom?: Num;
    /** First rallied in or before */
    yearTo?: Num;
    /** Widest rear axle (mm) */
    rearAxleMax?: Num;
    /** Magnets */
    magnets?: "" | "no";
    /** Motor */
    motorType?: "" | "inline" | "angled";
    /** Ready-to-run cars */
    rtrAllowed?: "" | "no";
    /** Notes */
    notes?: string;
    /** Class colour */
    color?: string;
    /** Class icon */
    icon?: "car" | "driver" | "layers" | "none" | "racesetups";
  }

  /** Rulebook (rulebooks) */
  interface RulebookRecord extends RecordBase {
    /** Name */
    name?: string;
    /** Note */
    note?: string;
    /** Start type */
    "run.startType"?: unknown;
    /** Red lights */
    "run.lights.reds"?: unknown;
    /** Time between red lights */
    "run.lights.intervalMs"?: unknown;
    /** Random wait before green */
    "run.lights.randomDelayMs"?: unknown;
    /** Standing car on a lap loop */
    "run.standingLine"?: unknown;
    /** Standing start clock */
    "run.standingClockFrom"?: unknown;
    /** Jump start */
    "run.jump.mode"?: unknown;
    /** Restarts before the penalty */
    "run.jump.restarts"?: unknown;
    /** Jump start penalty */
    "run.jump.penaltySec"?: unknown;
    /** Jump start tolerance */
    "run.jump.toleranceMs"?: unknown;
    /** Practice before the run */
    "run.practice.mode"?: unknown;
    /** Practice laps */
    "run.practice.laps"?: unknown;
    /** Practice time */
    "run.practice.timeSec"?: unknown;
    /** Max time per stage */
    "run.maxTimeSec"?: unknown;
    /** Warning before max time */
    "run.maxWarnBeforeSec"?: unknown;
    /** A run over max time counts as */
    "run.atMaxTime"?: unknown;
    /** A breakdown counts as */
    "run.breakdown"?: unknown;
    /** Restarts allowed */
    "run.restartsAllowed"?: unknown;
    /** Track power on */
    "run.power.mode"?: unknown;
    /** Track power off */
    "run.power.cutAt"?: unknown;
    /** Cut the power on a jump start */
    "run.power.cutOnJump"?: unknown;
    /** The board cuts the power at max time itself */
    "run.power.boardMaxCut"?: unknown;
    /** Marshal button */
    "run.marshalButton"?: unknown;
    /** A missed stage counts as */
    "run.missedStage"?: unknown;
    /** Flying start distance */
    "run.flyingStartMaxCm"?: unknown;
    /** Repeat the call after */
    "run.callRepeatSec"?: unknown;
    /** Accept a run by itself after */
    "run.autoAcceptSec"?: unknown;
    /** Times show to */
    "timing.dp"?: unknown;
    /** Decimals not shown are */
    "timing.display"?: unknown;
    /** Totals add up */
    "timing.totals"?: unknown;
    /** Long totals show as */
    "timing.longTimes"?: unknown;
    /** Stage times as minutes and seconds from */
    "timing.clockFromMin"?: unknown;
    /** Splits shown */
    "timing.splits"?: unknown;
    /** Ignore a second pulse within */
    "timing.blackoutMs"?: unknown;
    /** Shortest possible lap */
    "timing.minLapSec"?: unknown;
    /** Late start or missed start beam, after */
    "timing.lateStartSec"?: unknown;
    /** A key press and a sensor are one within */
    "timing.keyboardMergeMs"?: unknown;
    /** Wait for a late finish signal */
    "timing.lateCrossingGraceMs"?: unknown;
    /** Practice records */
    "timing.practiceRecords"?: unknown;
    /** Rotation */
    "groups.mode"?: unknown;
    /** Drivers per group */
    "groups.size"?: unknown;
    /** Groups are made */
    "groups.make"?: unknown;
    /** Time per slot */
    "groups.slotMin"?: unknown;
    /** Changeover */
    "groups.changeoverMin"?: unknown;
    /** Run order */
    "groups.runOrder"?: unknown;
    /** Drivers who share a car stay in one group */
    "groups.keepSharedTogether"?: unknown;
    /** The next slot starts by itself */
    "groups.autoAdvance"?: unknown;
    /** Planned time per car */
    "groups.perCarSec"?: unknown;
    /** Warn when a group is late by */
    "groups.lateWarnMin"?: unknown;
    /** Who marshals */
    "groups.marshals"?: unknown;
    /** Ties are decided by */
    "results.tieBreaks"?: unknown;
    /** The result is final after */
    "results.finalAfter"?: unknown;
    /** Gaps to */
    "results.gapsTo"?: unknown;
    /** While groups ran different stages */
    "results.whileRunning"?: unknown;
    /** A stage not started counts as */
    "results.dnsCounts"?: unknown;
    /** A stage not finished counts as */
    "results.dnfCounts"?: unknown;
    /** Protest time */
    "results.protestMin"?: unknown;
    /** Classes */
    "entries.classes"?: unknown;
    /** Cars per driver per class */
    "entries.perClassPerDriver"?: unknown;
    /** Cars per driver */
    "entries.perDriver"?: unknown;
    /** Most cars in the event */
    "entries.maxEntries"?: unknown;
    /** Most cars in a class */
    "entries.maxPerClass"?: unknown;
    /** Over the limit */
    "entries.overLimit"?: unknown;
    /** A car outside its class */
    "entries.outsideClass"?: unknown;
    /** Shared cars */
    "entries.sharedCars"?: unknown;
    /** Car numbers */
    "entries.carNumbers"?: unknown;
    /** Another class than this season */
    "entries.seasonClass"?: unknown;
    /** Entry fee */
    "entries.fee"?: unknown;
    /** A junior is */
    "entries.juniorBy"?: unknown;
    /** Junior up to */
    "entries.juniorMaxAge"?: unknown;
    /** Late to the line */
    "penalties.lateToLineSec"?: unknown;
    /** Wrong configuration */
    "penalties.wrongConfig"?: unknown;
    /** Wrong configuration penalty */
    "penalties.wrongConfigSec"?: unknown;
    /** Wrong configuration counts for */
    "penalties.wrongConfigFor"?: unknown;
    /** Own penalties and bonuses */
    "penalties.own"?: unknown;
    /** Stage rules from a plugin */
    "penalties.plugin"?: unknown;
    /** Side awards */
    awards?: unknown;
    /** Power stage */
    "powerStage.on"?: unknown;
    /** Power stage points */
    "powerStage.points"?: unknown;
    /** Power stage points per class */
    "powerStage.perClass"?: unknown;
    /** Points per place */
    "champ.points"?: unknown;
    /** Points per class */
    "champ.perClass"?: unknown;
    /** Best rounds that count */
    "champ.bestN"?: unknown;
    /** Championship ties */
    "champ.tieBreaks"?: unknown;
    /** Not classified */
    "champ.nonClassified"?: unknown;
    /** Points when not classified */
    "champ.nonClassifiedPts"?: unknown;
    /** Stages needed for points */
    "champ.minStages"?: unknown;
    /** Guests */
    "champ.guests"?: unknown;
    /** Junior table */
    "champ.junior"?: unknown;
    /** Tables for driver tags */
    "champ.tagTables"?: unknown;
    /** Points from a plugin */
    "champ.plugin"?: unknown;
    /** Team table */
    "champ.teams.on"?: unknown;
    /** Drivers that score for a team */
    "champ.teams.best"?: unknown;
    /** Who is in a team */
    "champ.teams.members"?: unknown;
    /** The last round always counts */
    "champ.drop.cannotDropLast"?: unknown;
    /** An exclusion cannot be dropped */
    "champ.drop.dsqCannotDrop"?: unknown;
    /** Scrutineering */
    "control.scrutineering"?: unknown;
    /** Checklist */
    "control.checklist"?: unknown;
    /** A car that failed is */
    "control.failedCar"?: unknown;
    /** Parc fermé */
    "control.parcFerme"?: unknown;
    /** Late out of parc fermé */
    "control.lateOutSecPerMin"?: unknown;
    /** Out of parc fermé before the turn */
    "control.outBeforeTurnMin"?: unknown;
    /** Service park and loops */
    "game.service.mode"?: unknown;
    /** Loops */
    "game.service.loops"?: unknown;
    /** Service time */
    "game.service.budgetMin"?: unknown;
    /** Late from service */
    "game.service.lateSecPerMin"?: unknown;
    /** Nobody chooses */
    "game.service.nobodyChooses"?: unknown;
    /** Automatic service keeps tyres under */
    "game.service.keepTyresPct"?: unknown;
    /** New tyres */
    "game.service.minutes.tyres"?: unknown;
    /** Refuel */
    "game.service.minutes.fuel"?: unknown;
    /** Body, per level */
    "game.service.minutes.body"?: unknown;
    /** Suspension, per level */
    "game.service.minutes.suspension"?: unknown;
    /** Gearbox, per level */
    "game.service.minutes.gearbox"?: unknown;
    /** Engine, per level */
    "game.service.minutes.engine"?: unknown;
    /** Cooling, per level */
    "game.service.minutes.cooling"?: unknown;
    /** Fuel load */
    "game.fuel.mode"?: unknown;
    /** Weight of 10 litres */
    "game.fuel.weightPctPer10L"?: unknown;
    /** Fuel use per scale km */
    "game.fuel.useLPerScaleKm"?: unknown;
    /** Reserve */
    "game.fuel.reserveL"?: unknown;
    /** A car that runs dry */
    "game.fuel.dry"?: unknown;
    /** Running dry penalty */
    "game.fuel.dryPenaltySec"?: unknown;
    /** Tyres */
    "game.tyres.mode"?: unknown;
    /** Compounds and surfaces */
    "game.tyres.table"?: unknown;
    /** Wear by */
    "game.tyres.wearBy"?: unknown;
    /** Wear per stage */
    "game.tyres.wearPctPerStage"?: unknown;
    /** Wear per 10 m */
    "game.tyres.wearPctPer10m"?: unknown;
    /** Worn tyres are slower from */
    "game.tyres.cliffPct"?: unknown;
    /** Slower per 10 % wear */
    "game.tyres.wornPctPer10"?: unknown;
    /** Puncture chance */
    "game.tyres.punctureBasePct"?: unknown;
    /** Puncture factor on gravel */
    "game.tyres.surfaceFactor.gravel"?: unknown;
    /** Puncture factor on mixed */
    "game.tyres.surfaceFactor.mixed"?: unknown;
    /** Puncture factor on snow */
    "game.tyres.surfaceFactor.snow"?: unknown;
    /** Puncture factor on tarmac */
    "game.tyres.surfaceFactor.tarmac"?: unknown;
    /** Slower after a puncture */
    "game.tyres.punctureLossPct"?: unknown;
    /** Spare wheel carried */
    "game.tyres.spare.carry"?: unknown;
    /** Weight of the spare wheel */
    "game.tyres.spare.weightPct"?: unknown;
    /** Fitting the spare wheel */
    "game.tyres.spare.fitSec"?: unknown;
    /** Tyre sets per event */
    "game.tyres.setsPerEvent"?: unknown;
    /** Damage and failures */
    "game.damage.mode"?: unknown;
    /** Damage from marshal notes */
    "game.damage.sources.marshal"?: unknown;
    /** Damage from the Director */
    "game.damage.sources.director"?: unknown;
    /** Damage from a slow lap (deslot) */
    "game.damage.sources.deslot"?: unknown;
    /** Random failures */
    "game.damage.sources.random"?: unknown;
    /** Slower per damage level */
    "game.damage.pctPerLevel"?: unknown;
    /** A deslot is a lap over */
    "game.damage.deslotPct"?: unknown;
    /** Heavy damage */
    "game.damage.heavy"?: unknown;
    /** Engine failures per scale km */
    "game.damage.failPerScaleKm.engine"?: unknown;
    /** Gearbox failures per scale km */
    "game.damage.failPerScaleKm.gearbox"?: unknown;
    /** Cooling failures per scale km */
    "game.damage.failPerScaleKm.cooling"?: unknown;
    /** Suspension failures per scale km */
    "game.damage.failPerScaleKm.suspension"?: unknown;
    /** Weather */
    "game.weather.mode"?: unknown;
    /** Weather from */
    "game.weather.from"?: unknown;
    /** Forecast */
    "game.weather.forecast"?: unknown;
    /** The forecast is right */
    "game.weather.forecastHitPct"?: unknown;
    /** The weather changes */
    "game.weather.changePct"?: unknown;
    /** Start weather: dry, damp, wet, heavy rain */
    "game.weather.startRain"?: unknown;
    /** Start weather on snow: dry, light snow, snow */
    "game.weather.startSnow"?: unknown;
    /** Fog */
    "game.weather.fogPct"?: unknown;
    /** Slower in dry */
    "game.weather.timePct.dry"?: unknown;
    /** Slower in damp */
    "game.weather.timePct.damp"?: unknown;
    /** Slower in wet */
    "game.weather.timePct.wet"?: unknown;
    /** Slower in heavy rain */
    "game.weather.timePct.heavyRain"?: unknown;
    /** Slower in fog */
    "game.weather.timePct.fog"?: unknown;
    /** Slower in light snow */
    "game.weather.timePct.lightSnow"?: unknown;
    /** Slower in snow */
    "game.weather.timePct.snow"?: unknown;
    /** Random events */
    "game.luck.random"?: unknown;
    /** Seed */
    "game.luck.seed"?: unknown;
    /** Fixed seed */
    "game.luck.fixedSeed"?: unknown;
    /** Equal luck within a class */
    "game.luck.equalDraw"?: unknown;
    /** Screen beside a stage */
    "show.layout"?: unknown;
    /** Audio Set */
    "show.audioSet"?: unknown;
  }

  /** Rally (events) */
  interface EventRecord extends RecordBase {
    /** Name */
    name?: string;
    /** Date */
    date?: string;
    /** Place */
    venue?: string;
    /** Rulebook */
    rulebookId?: string;
    /** Start of the first slot */
    startWall?: unknown;
    /** State */
    state?: unknown;
    /** Stages, in order */
    stages?: { id: string }[];
    /** Classes */
    classes?: { id: string }[];
    /** Power stage */
    powerStage?: unknown;
    /** Entries */
    entries?: unknown;
    /** Groups and rotation */
    rotation?: unknown;
    /** Rules of this rally */
    overrides?: unknown;
    /** Picture */
    picture?: string;
    /** Notes */
    notes?: string;
  }

  /** Audio set (audiosets) */
  interface AudioSet extends RecordBase {
    /** Name */
    name?: string;
  }

  /** Custom widget (customwidgets) */
  interface CustomWidget extends RecordBase {
    /** Name */
    name?: string;
  }

  /** Image set (imagesets) */
  interface ImageSet extends RecordBase {
    /** Name */
    name?: string;
  }

  /** Championship (championships) */
  interface Championship extends RecordBase {
    /** Name */
    name?: string;
  }

  /** Chart design (chartdesigns) */
  interface ChartDesign extends RecordBase {
    /** Name */
    name?: string;
  }

  /** Row design (rowdesigns) */
  interface RowDesign extends RecordBase {
    /** Name */
    name?: string;
  }

  /** Car make logo (carmakers) */
  interface CarMaker extends RecordBase {
    /** Car make */
    name?: string;
    /** Logo */
    logo?: string;
  }

  /** the kinds of record by the name the database uses (api.list('slotcars') gives SF.Records['slotcars'][]) */
  interface Records {
    tracks: Track;
    slotcars: Slotcar;
    drivers: Driver;
    teams: Team;
    layouts: Layout;
    raceclasses: RaceClass;
    rulebooks: RulebookRecord;
    events: EventRecord;
    audiosets: AudioSet;
    customwidgets: CustomWidget;
    imagesets: ImageSet;
    championships: Championship;
    chartdesigns: ChartDesign;
    rowdesigns: RowDesign;
    carmakers: CarMaker;
    sessions: Session;
    laps: Lap;
  }
  type Entity = keyof Records;
}
