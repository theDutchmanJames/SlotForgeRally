// The words of a rulebook (SlotForge Rally): the chips and rows of its card, what each group says in one line, the text racers read, which rules Simple shows
// and which rule only matters with another one, and the file a rulebook is shared as. Every rule, limit and text of a value comes from the engine
// (RallyRulebook); this only chooses and orders. No page, no storage.
const RulebookWordsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const Rules: typeof RallyRulebookLib = node ? require!('../rally/rulebook.js') : root.RallyRulebook;
  const Rec: typeof RallyRecordsLib = node ? require!('../rallyrecords.js') : root.RallyRecords;
  type Cfg = SF.RallyCfg;
  type Values = Record<string, unknown>;
  const plural = (n: number, one: string, more = one + 's') => `${n} ${n === 1 ? one : more}`;
  const T = (path: string, v: unknown) => Rules.valueText(path, v);

  // ---- the groups of the editor ----
  interface Group {
    id: SF.RallyRuleGroup;
    label: string;
    ask: string;
    icon: string;
    /** the ones a club looks at first */
    first: boolean;
  }
  const MORE: Record<string, [ask: string, icon: string]> = {
    run: ['How a car starts, how long it may take, and what happens when something goes wrong', 'flag'],
    timing: ['What the screens show; the stored time never changes', 'timing'],
    groups: ['Who drives together, and in what order', 'rotation'],
    results: ['Who wins, and what breaks a tie', 'star'],
    entries: ['Which classes, and how many cars', 'layers'],
    penalties: ['Seconds added to a run, and why', 'alert'],
    awards: ['Worked out from the results', 'star'],
    powerStage: ['One stage with bonus points', 'bolt'],
    champ: ['The points of a round, and which rounds count', 'championship'],
    control: ['Checking the cars, and where they wait', 'check'],
    game: ['Service, fuel, tyres, damage and weather, as a game on top of the rally', 'dice'],
    show: ['What a new screen beside a stage shows, and which voice the hall has', 'screen']
  };
  const FIRST = ['run', 'timing', 'groups', 'results', 'entries', 'penalties', 'awards'];
  const GROUPS: Group[] = Rules.GROUPS.map(g => ({ id: g.id as SF.RallyRuleGroup, label: g.label, ask: MORE[g.id][0], icon: MORE[g.id][1], first: FIRST.includes(g.id) })); // prettier-ignore

  // ---- which rules Simple shows, and which one needs another ----
  const SIMPLE = new Set(
    'run.startType run.practice.mode run.practice.laps run.practice.timeSec run.maxTimeSec run.breakdown run.restartsAllowed run.jump.mode run.jump.penaltySec timing.dp groups.mode groups.size groups.make groups.slotMin groups.runOrder results.tieBreaks results.finalAfter results.gapsTo entries.classes entries.perClassPerDriver entries.overLimit entries.sharedCars entries.carNumbers penalties.lateToLineSec penalties.wrongConfig penalties.wrongConfigSec penalties.own awards powerStage.on powerStage.points champ.points champ.bestN champ.tieBreaks control.scrutineering control.checklist control.failedCar control.parcFerme control.lateOutSecPerMin game.service.mode game.service.loops game.service.budgetMin game.service.lateSecPerMin game.service.nobodyChooses game.fuel.mode game.fuel.weightPctPer10L game.fuel.useLPerScaleKm game.fuel.dry game.tyres.mode game.tyres.table game.tyres.wearPctPerStage game.tyres.wearPctPer10m game.tyres.punctureBasePct game.tyres.spare.carry game.tyres.setsPerEvent game.damage.mode game.damage.sources.marshal game.damage.sources.director game.damage.sources.deslot game.damage.sources.random game.damage.pctPerLevel game.damage.heavy game.weather.mode game.weather.from game.weather.forecast game.luck.random game.luck.seed game.luck.fixedSeed game.luck.equalDraw'.split(
      ' '
    )
  );
  // path → the rule it belongs under, and the values of that rule it matters for
  const NEEDS: Record<string, [path: string, values: unknown[]]> = {
    'run.practice.laps': ['run.practice.mode', ['laps']],
    'run.practice.timeSec': ['run.practice.mode', ['time']],
    'run.lights.intervalMs': ['run.startType', ['standing']],
    'run.lights.randomDelayMs': ['run.startType', ['standing']],
    'run.standingLine': ['run.startType', ['standing']],
    'run.standingClockFrom': ['run.startType', ['standing']],
    'timing.lateStartSec': ['run.startType', ['standing', 'power']],
    'run.flyingStartMaxCm': ['run.startType', ['flying']],
    'run.jump.restarts': ['run.jump.mode', ['restartThenPenalty']],
    'run.jump.penaltySec': ['run.jump.mode', ['restartThenPenalty', 'penalty']],
    'penalties.wrongConfigSec': ['penalties.wrongConfig', ['seconds']],
    'penalties.wrongConfigFor': ['penalties.wrongConfig', ['seconds', 'maxTime']],
    'entries.juniorMaxAge': ['entries.juniorBy', ['age']],
    'powerStage.points': ['powerStage.on', [true]],
    'powerStage.perClass': ['powerStage.on', [true]],
    'champ.teams.best': ['champ.teams.on', [true]],
    'champ.nonClassifiedPts': ['champ.nonClassified', ['fixed']],
    'champ.teams.members': ['champ.teams.on', [true]],
    'control.checklist': ['control.scrutineering', [true]],
    'control.failedCar': ['control.scrutineering', [true]],
    'control.lateOutSecPerMin': ['control.parcFerme', [true]],
    'control.outBeforeTurnMin': ['control.parcFerme', [true]],
    'game.service.keepTyresPct': ['game.service.nobodyChooses', ['auto', 'inTime']],
    'game.fuel.dryPenaltySec': ['game.fuel.dry', ['penalty']],
    'game.tyres.wearPctPerStage': ['game.tyres.wearBy', ['stage']],
    'game.tyres.wearPctPer10m': ['game.tyres.wearBy', ['distance']],
    'game.tyres.spare.weightPct': ['game.tyres.spare.carry', [true]],
    'game.tyres.spare.fitSec': ['game.tyres.spare.carry', [true]],
    'game.damage.deslotPct': ['game.damage.sources.deslot', [true]],
    'game.damage.failPerScaleKm.engine': ['game.damage.sources.random', [true]],
    'game.damage.failPerScaleKm.gearbox': ['game.damage.sources.random', [true]],
    'game.damage.failPerScaleKm.cooling': ['game.damage.sources.random', [true]],
    'game.damage.failPerScaleKm.suspension': ['game.damage.sources.random', [true]],
    'game.weather.changePct': ['game.weather.from', ['seeded']],
    'game.weather.startRain': ['game.weather.from', ['seeded']],
    'game.weather.startSnow': ['game.weather.from', ['seeded']],
    'game.weather.fogPct': ['game.weather.from', ['seeded']],
    'game.weather.forecastHitPct': ['game.weather.forecast', ['uncertain']],
    'game.luck.fixedSeed': ['game.luck.seed', ['fixed']],
    'game.luck.equalDraw': ['game.luck.random', [true]]
  };
  // a rule of a game system matters while the system is on; the draws only while something is drawn (the weather has a choice of its own for that)
  function inGame(path: string, values: Values): boolean {
    const [, system, key] = path.split('.'),
      on = (s: string) => values[`game.${s}.mode`] !== 'off';
    if (key === 'mode') return true;
    if (system !== 'luck')
      return on(system) && (!/^game\.tyres\.(surfaceFactor|punctureLossPct)/.test(path) || values['game.tyres.punctureBasePct'] !== 0);
    const cars = on('tyres') || on('damage'),
      sky = on('weather') && (values['game.weather.from'] === 'seeded' || values['game.weather.forecast'] === 'uncertain');
    return key === 'seed' || key === 'fixedSeed' ? (cars && values['game.luck.random'] === true) || sky : cars;
  }
  const applies = (path: string, values: Values) =>
    (!NEEDS[path] || NEEDS[path][1].includes(values[NEEDS[path][0]])) && (!path.startsWith('game.') || inGame(path, values));
  const HINTS: Record<string, string> = {
    'show.layout': 'The layout a new live screen beside a stage starts with. Screens a rally already has stay as they are.',
    'show.audioSet': 'The voice and the calls of the hall and of practice. When it is not on a computer, the set of that computer speaks.',
    'run.startType': 'A stage can have its own, such as a flying start. A lap counter without start sensors always has a flying start.',
    'run.practice.mode': 'Practice is shown but never counted.',
    'run.maxTimeSec': 'The run stops and is recorded as max time.',
    'run.restartsAllowed': 'Given by the Director with a reason; logged.',
    'run.jump.mode': 'Leaving before green on a standing start. Only a sensor at the start line can see it.',
    'run.missedStage': 'What a late entry gets for the stages its group has already run.',
    'run.marshalButton': 'The call button at the stage. It needs a board or a box with that button.',
    'run.power.cutAt': 'Needs a board with a relay at the stage. Without one the track always has power.',
    'run.power.cutOnJump': 'Needs a board with a relay at the stage.',
    'run.power.boardMaxCut': 'Needs a board with a relay at the stage.',
    'run.lights.reds': 'Lamps at the stage need a board. Without one the lights are only on the screen.',
    'timing.splits': 'Split times need sensors of their own; not every timing box has them.',
    'run.flyingStartMaxCm': 'How far before the line the car may start; racers read it.',
    'run.autoAcceptSec': '0: the desk accepts every run itself.',
    'run.callRepeatSec': '0: a car is called once, and the penalty for late to the line is never offered.',
    'timing.dp': 'Always stored exactly, so this can change after the event.',
    'timing.display': 'Rounded: 42.315 is 42.32. Cut off: 42.315 is 42.31.',
    'timing.totals': 'As shown: the sums on the screen always add up.',
    'timing.longTimes': 'Totals over a minute.',
    'timing.lateStartSec': 'The first crossing after green this late may be a whole lap: the desk then asks. 0: automatic, from the lap times and the length of the stage.', // prettier-ignore
    'timing.clockFromMin': '1: a stage time of 119.79 is written as 1:59.79. Totals follow the rule above.',
    'timing.practiceRecords':
      'Not kept: practice with this rulebook gives no practice bests in the Record Book. Your own personal bests stay.',
    'timing.manualRecords':
      'A time from a key or a stopwatch, marked M. Off: it counts in the rally, but it is no record, no personal best and no stage best.',
    'groups.mode': 'Golf: every group on another stage, and one stage further each slot.',
    'groups.slotMin': 'A stage can have its own length.',
    'groups.perCarSec': 'Practice and run together; used to see whether a slot is long enough.',
    'groups.marshals': 'The name is on the stage, the rotation and the printed sheet. It changes no result.',
    'groups.make': 'At random is a draw that can be repeated and checked.',
    'results.tieBreaks': 'The first one that decides counts.',
    'results.gapsTo': 'The gap columns on the Results pages and in the printed report.',
    'results.finalAfter': 'Until then every screen says provisional. After the last run: the rally becomes final by itself when every run is accepted and the protest time is over.', // prettier-ignore
    'results.whileRunning': 'How the table compares cars before everybody has run everything.',
    'entries.classes': 'From Rally Setup, Classes.',
    'entries.perClassPerDriver': '0: as many as you like.',
    'entries.perDriver': 'In all classes together. 0: as many as you like.',
    'entries.maxEntries': '0: no limit.',
    'entries.maxPerClass': '0: no limit.',
    'entries.sharedCars': 'Two drivers with one car.',
    'entries.carNumbers':
      'Season numbers: drivers keep the number they have in the championship; anybody else gets the next one after those.',
    'entries.fee': 'A tick at check-in for who has paid. No amounts, and nobody is stopped for it.',
    'entries.seasonClass': 'A car that drives in another class than before in the same championship.',
    'penalties.lateToLineSec':
      'Offered after a car was called and the call was repeated twice, so it needs "Repeat the call after". 0: no penalty.',
    'penalties.wrongConfig': 'Found after scrutineering, such as a magnet that is back in.',
    'penalties.wrongConfigFor': 'A car that never passed a check: since the start of the rally. An undo takes back all of it.',
    'penalties.own': 'Reasons of your club, such as cutting a corner. Below zero is a bonus.',
    'penalties.plugin': 'Seconds, a bonus, max time or DNF, worked out by the rules of a plugin. The run shows each with its reason.',
    'champ.plugin': 'On top of the points of the place, each with its reason.',
    'powerStage.points': 'For the fastest drivers on that stage, first to last, with a space or a dash between them, such as 3-2-1.',
    'champ.points': 'First place first, with a space or a dash between them.',
    'champ.junior':
      'The juniors in a list of their own, with the points they have. With points per class, the points of all their classes together.',
    'champ.tagTables': 'A list of its own for every tag you write here, with a comma between them. A driver gets tags in the Database.',
    'champ.teams.best': 'In each round the best drivers of a team count.',
    'champ.teams.members':
      'As the championship says: a team per driver, on its list of drivers. The Teams of the Database: drivers score for every team they are in, and a change there also counts for the rounds before it.',
    'champ.bestN': '0: every round counts.',
    'champ.nonClassified':
      'For a driver who started, but has no place in the result, such as after a DNF. An exclusion, a withdrawal and a no-show always get 0.',
    'champ.minStages': '0: a driver who is classified gets points. The points of a driver who is not classified need these stages as well.',
    'control.scrutineering': 'Check every car before it may start.',
    'control.failedCar': 'Blocked: the car cannot be called until it passes, or the Director lets it start.',
    'control.parcFerme': 'Cars wait on their own table between runs, with a time in and a time out.',
    'game.service.mode': 'Stages in loops; tyres, fuel and repairs cost service minutes.',
    'game.service.loops': 'With golf rotation, a loop is the first stages of a group itself.',
    'game.service.budgetMin': 'Simulated minutes, chosen on the service card.',
    'game.service.lateSecPerMin': 'For every minute over the service time.',
    'game.service.nobodyChooses':
      'Automatic: tyres with little wear stay on, fuel for the loop, everything repaired, also when that is over the time. Within the time: never late, but what does not fit stays damaged, and a part at level 3 is mended by one level only when there is no time for more.',
    'game.service.keepTyresPct': '0: new tyres at every service. 100: only when they are worn out.',
    'game.fuel.mode': 'Fuel as weight: light is quick, empty stops the car.',
    'game.fuel.weightPctPer10L': 'What 10 litres on board make a run slower.',
    'game.fuel.useLPerScaleKm': 'Times the length of the stage in scale kilometres.',
    'game.fuel.reserveL': 'What the advised fuel load keeps over.',
    'game.tyres.mode': 'Compound against surface and weather, wear, punctures, spare wheel.',
    'game.tyres.wearBy': 'The same for every stage, or by the length of the stage.',
    'game.tyres.wearPctPerStage': 'Worn tyres cost time and raise the puncture chance.',
    'game.tyres.wearPctPer10m': 'Worn tyres cost time and raise the puncture chance.',
    'game.tyres.punctureBasePct': 'Chance per stage, higher on gravel, with wear and after an off. Costs time for the rest of the stage.',
    'game.tyres.setsPerEvent': 'The first set is one of them.',
    'game.tyres.spare.carry': 'It weighs a little; fitted on the stage, a puncture costs no more than the fitting.',
    'game.damage.mode': 'Offs from the marshal button and the Director, slow laps, random failures.',
    'game.damage.sources.marshal': 'An off or a deslot noted at the stage is one level on a part.',
    'game.damage.sources.director': 'Given in Hall Control with a reason.',
    'game.damage.sources.deslot': 'Lap loops: a lap far over the best other lap of the run.',
    'game.damage.sources.random': 'Engine, gearbox, cooling or suspension; a chance per class.',
    'game.damage.heavy': 'Level 3 on a part: the car stops on that stage.',
    'game.weather.mode': 'Conditions per stage and slot; forecasts at service.',
    'game.weather.from': 'By hand: the Director sets it in Hall Control.',
    'game.weather.forecast': 'Not always right makes the tyre choice a gamble.',
    'game.luck.random': 'Punctures, failures and which part an off hits. Off: only what the marshal and the Director enter.',
    'game.luck.seed': 'Shown in the results, so the draws can be repeated and checked.',
    'game.luck.equalDraw': 'Every car of a class gets the same luck on a stage.'
  };
  // what is written after a number
  const UNIT: Record<string, string> = {
    'run.lights.reds': 'reds',
    'run.restartsAllowed': 'per car per stage',
    'groups.size': 'drivers',
    'entries.perClassPerDriver': 'per class',
    'champ.bestN': 'rounds'
  };
  // one press on + or −
  const STEP: Record<string, number> = { 'run.maxTimeSec': 5, 'run.maxWarnBeforeSec': 5, 'run.practice.timeSec': 5, 'run.callRepeatSec': 5, 'groups.perCarSec': 5, 'game.service.budgetMin': 5 }; // prettier-ignore
  const stepOf = (f: SF.RallyRuleField) => STEP[f.path] ?? (f.unit === 'ms' ? 50 : f.type === 'int' ? 1 : f.unit === '%' && (f.max ?? 100) <= 20 ? 0.1 : 1); // prettier-ignore

  // the rows of a group: what is shown now, and how many wait behind "Only if you need it"
  function rows(group: string, values: Values, advanced: boolean, changed: ReadonlySet<string> = new Set()) {
    const all = Rules.SCHEMA.filter(f => f.group === group && applies(f.path, values)),
      // (a changed rule is always shown: nothing that differs is hidden)
      shown = all.filter(f => advanced || SIMPLE.has(f.path) || changed.has(f.path));
    return { shown, more: all.filter(f => !shown.includes(f)) };
  }
  // search: the words of a rule, its group and its options
  function find(text: string, values: Values): SF.RallyRuleField[] {
    const words = text.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    return Rules.SCHEMA.filter(f => {
      if (!applies(f.path, values)) return false;
      const hay = [f.label, HINTS[f.path], GROUPS.find(g => g.id === f.group)!.label, ...(f.options || []).map(o => o[1])].join(' ').toLowerCase(); // prettier-ignore
      return words.every(w => hay.includes(w));
    });
  }

  // ---- a card ----
  const cfgOf = (values: unknown): Cfg => Rules.resolve(values).cfg;
  const systemsOn = (c: Cfg) => (['service', 'fuel', 'tyres', 'damage', 'weather'] as const).filter(k => c.game[k].mode !== 'off').length;
  const practice = (c: Cfg) =>
    c.run.practice.mode === 'laps' ? plural(c.run.practice.laps, 'practice lap') : c.run.practice.mode === 'time' ? `${c.run.practice.timeSec} s practice` : 'No practice'; // prettier-ignore
  const TIE: Record<string, string> = { stage1: 'stage 1', lastStage: 'last stage', bestStagePos: 'best stage position', powerStage: 'power stage', shared: 'shared' }; // prettier-ignore
  function chips(values: unknown, changed: ReadonlySet<string> = changedIn(values)): { text: string; changed: boolean }[] {
    const c = cfgOf(values),
      n = systemsOn(c),
      on = (...paths: string[]) => paths.some(p => changed.has(p));
    return [
      { text: T('run.startType', c.run.startType), changed: on('run.startType') },
      { text: `Max ${T('run.maxTimeSec', c.run.maxTimeSec)}`, changed: on('run.maxTimeSec') },
      { text: practice(c), changed: on('run.practice.mode', 'run.practice.laps', 'run.practice.timeSec') },
      { text: `Ties: ${TIE[c.results.tieBreaks[0]]}`, changed: on('results.tieBreaks') },
      { text: c.control.scrutineering ? 'Scrutineering' : 'No scrutineering', changed: on('control.scrutineering') },
      ...(n ? gameChips(c) : [{ text: 'Game systems off', changed: false }])
    ];
  }
  const SYSTEM = { service: 'Service park', fuel: 'Fuel', tyres: 'Tyres', damage: 'Damage', weather: 'Weather' };
  const gameChips = (c: Cfg) =>
    (Object.keys(SYSTEM) as (keyof typeof SYSTEM)[])
      .filter(k => c.game[k].mode !== 'off')
      .map(k => ({ text: `${SYSTEM[k]}${k === 'service' ? ` ${c.game.service.budgetMin} min` : ''} ${c.game[k].mode === 'clock' ? 'on the clock' : 'shown'}`, changed: true })); // prettier-ignore
  const changedIn = (values: unknown, base?: unknown): Set<string> => new Set(Rules.diff(values, base ?? Rules.DEFAULT).flatMap(d => d.paths || [d.path])); // prettier-ignore

  const gameStatus = (c: Cfg) => {
    const at = (m: string) => (Object.keys(SYSTEM) as (keyof typeof SYSTEM)[]).filter(k => c.game[k].mode === m).map(k => SYSTEM[k].toLowerCase()); // prettier-ignore
    const say = at('clock').length
      ? `${at('clock').join(', ')} on the clock`
      : `${plural(at('show').length, 'system')} shown, none on the clock`;
    return say[0].toUpperCase() + say.slice(1);
  };
  // ---- the sections a club never uses ----
  // (how a run goes, the times, the result and the classes are in every rally)
  const CAN_HIDE = ['groups', 'penalties', 'awards', 'powerStage', 'champ', 'control', 'game'];
  const hiddenOf = (setting: unknown): string[] => (Array.isArray(setting) ? CAN_HIDE.filter(g => setting.includes(g)) : []);
  /** whether a section does something in this rulebook: then hiding it leaves a line, so nobody is surprised by a rule nobody sees */
  function isOn(group: string, c: Cfg): boolean {
    if (group === 'groups') return c.groups.mode !== 'none';
    if (group === 'awards') return c.awards.some(a => a.on);
    if (group === 'powerStage') return c.powerStage.on;
    if (group === 'control') return c.control.scrutineering || c.control.parcFerme;
    if (group === 'game') return Object.values(c.game).some(x => 'mode' in x && x.mode !== 'off');
    return [...changedIn(c)].some(p => Rules.field(p)!.group === group);
  }
  // what a group says in one line
  function status(group: string, c: Cfg): string {
    const g = c.groups,
      e = c.entries;
    switch (group) {
      case 'run':
        return `${T('run.startType', c.run.startType)} · max ${T('run.maxTimeSec', c.run.maxTimeSec)} · breakdown = ${T('run.breakdown', c.run.breakdown).replace(/^M/, 'm')}`;
      case 'timing':
        return `Shown to ${T('timing.dp', c.timing.dp)}, ${T('timing.display', c.timing.display).toLowerCase()}`;
      case 'groups':
        return g.mode === 'none' ? 'No groups' : `Groups of ${g.size} · ${g.mode === 'free' ? 'free running' : `${g.slotMin} min a slot`}`;
      case 'results':
        return `Lowest total · ties by ${TIE[c.results.tieBreaks[0]]}`;
      case 'entries':
        return `${e.classes.length ? plural(e.classes.length, 'class', 'classes') : 'No classes'} · ${e.perClassPerDriver ? plural(e.perClassPerDriver, 'car') + ' per class' : 'any number of cars'}`;
      case 'penalties':
        return `${c.penalties.lateToLineSec && c.run.callRepeatSec ? `Late to the line +${T('penalties.lateToLineSec', c.penalties.lateToLineSec)}` : 'No penalty for late to the line'}${c.penalties.own.length ? ` · ${plural(c.penalties.own.length, 'own reason')}` : ''}${c.penalties.plugin ? ` · ${c.penalties.plugin.name}` : ''}`;
      case 'awards':
        return T('awards', c.awards).replace(/^none$/, 'None');
      case 'powerStage':
        return c.powerStage.on ? `${c.powerStage.points.join('-')} points` : 'Off';
      case 'champ':
        return `${c.champ.points.slice(0, 3).join('-')}… · ${c.champ.bestN ? `best ${c.champ.bestN} count` : 'every round counts'}`;
      case 'show':
        return [c.show.layout?.name, c.show.audioSet?.name].filter(Boolean).join(' · ') || 'As on this computer';
      case 'control':
        return c.control.scrutineering || c.control.parcFerme ? [c.control.scrutineering ? 'Scrutineering' : '', c.control.parcFerme ? 'parc fermé' : ''].filter(Boolean).join(' and ').replace(/^p/, 'P') : 'Off'; // prettier-ignore
      default:
        return systemsOn(c) ? gameStatus(c) : 'All off';
    }
  }
  const cardRows = (values: unknown): [string, string][] => {
    const c = cfgOf(values);
    return [
      ['Runs', status('run', c).split(' · ')[2].replace(/^b/, 'B') + (c.run.restartsAllowed ? ` · ${plural(c.run.restartsAllowed, 'restart')} allowed` : ' · no restarts')], // prettier-ignore
      ['Timing', status('timing', c)],
      ['Groups', status('groups', c)],
      ['Classes', c.entries.classes.map(x => x.name).join(', ') || 'No classes']
    ];
  };

  // ---- in plain words: what racers read. The texts are the engine's, one per group ----
  const HEADS = ['The runs', 'Times', 'Groups', 'The result', 'Your cars', 'Penalties', 'Side awards', 'Power stage', 'Championship', 'Checks', 'Rally game systems', 'Screens and sound']; // prettier-ignore
  const plain = (values: unknown): [string, string][] =>
    Rules.describe(cfgOf(values))
      .map((text, i): [string, string] => [HEADS[i], text])
      .filter((_x, i) => GROUPS[i].id !== 'show'); // (the screens are for the club, not for who drives) -- prettier-ignore

  // ---- a rulebook as a file ----
  const FORMAT = 'slotforge-rally-rulebook';
  const toFile = (r: Record<string, unknown>) => {
    const { id: _id, builtin: _builtin, ...book } = Rec.rulebookOf(r) as unknown as Record<string, unknown>;
    return JSON.stringify({ format: FORMAT, version: 1, rulebook: { ...book, name: r.name || 'Rulebook' } }, null, 2);
  };
  // what is not right is said, and nothing the engine does not know gets in
  function fromFile(text: string): { record: Record<string, unknown>; warnings: string[] } | { error: string } {
    let x: any = null; // any: a file from outside
    try {
      x = JSON.parse(text.replace(/^\ufeff/, ''));
    } catch {
      return { error: 'This file cannot be read: it is damaged, or not a rulebook.' };
    }
    if (!x || x.format !== FORMAT || !x.rulebook || typeof x.rulebook !== 'object' || Array.isArray(x.rulebook)) return { error: 'This is not a rulebook of SlotForge Rally.' }; // prettier-ignore
    if (!(Number(x.version) <= 1)) return { error: 'This rulebook was made with a newer version of the app.' };
    const name = typeof x.rulebook.name === 'string' && x.rulebook.name.trim() ? x.rulebook.name.trim().slice(0, 80) : 'Imported rulebook',
      { rulebook, warnings } = Rules.clean({ ...x.rulebook, id: 'own', name });
    return { record: Rec.rulebookRecord(rulebook, name), warnings };
  }

  const api = { GROUPS, SIMPLE, HINTS, UNIT, applies, needs: (path: string) => NEEDS[path]?.[0] || '', stepOf, rows, find, cfgOf, chips, changedIn, CAN_HIDE, hiddenOf, isOn, status, cardRows, plain, toFile, fromFile }; // prettier-ignore
  root.RulebookWords = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RulebookWords: typeof RulebookWordsLib;
