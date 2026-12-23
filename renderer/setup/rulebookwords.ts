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
    game: ['Service, fuel, tyres, damage and weather, as a game on top of the rally', 'dice']
  };
  const FIRST = ['run', 'timing', 'groups', 'results', 'entries', 'penalties', 'awards'];
  const GROUPS: Group[] = Rules.GROUPS.map(g => ({ id: g.id as SF.RallyRuleGroup, label: g.label, ask: MORE[g.id][0], icon: MORE[g.id][1], first: FIRST.includes(g.id) })); // prettier-ignore

  // ---- which rules Simple shows, and which one needs another ----
  const SIMPLE = new Set(
    'run.startType run.practice.mode run.practice.laps run.practice.timeSec run.maxTimeSec run.breakdown run.restartsAllowed run.jump.mode run.jump.penaltySec timing.dp groups.mode groups.size groups.make groups.slotMin groups.runOrder results.tieBreaks results.finalAfter results.gapsTo entries.classes entries.perClassPerDriver entries.overLimit entries.sharedCars entries.carNumbers penalties.lateToLineSec penalties.wrongConfig penalties.wrongConfigSec penalties.own awards powerStage.on powerStage.points champ.points champ.bestN champ.tieBreaks control.scrutineering control.checklist control.failedCar control.parcFerme control.lateOutSecPerMin'.split(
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
    'run.flyingStartMaxCm': ['run.startType', ['flying']],
    'run.jump.restarts': ['run.jump.mode', ['restartThenPenalty']],
    'run.jump.penaltySec': ['run.jump.mode', ['restartThenPenalty', 'penalty']],
    'penalties.wrongConfigSec': ['penalties.wrongConfig', ['seconds']],
    'entries.juniorMaxAge': ['entries.juniorBy', ['age']],
    'powerStage.points': ['powerStage.on', [true]],
    'powerStage.perClass': ['powerStage.on', [true]],
    'champ.teams.best': ['champ.teams.on', [true]],
    'control.checklist': ['control.scrutineering', [true]],
    'control.failedCar': ['control.scrutineering', [true]],
    'control.lateOutSecPerMin': ['control.parcFerme', [true]],
    'control.outBeforeTurnMin': ['control.parcFerme', [true]]
  };
  const applies = (path: string, values: Values) => !NEEDS[path] || NEEDS[path][1].includes(values[NEEDS[path][0]]);
  const HINTS: Record<string, string> = {
    'run.startType': 'A stage can have its own, such as a flying start.',
    'run.practice.mode': 'Practice is shown but never counted.',
    'run.maxTimeSec': 'The run stops and is recorded as max time.',
    'run.restartsAllowed': 'Given by the Director with a reason; logged.',
    'run.jump.mode': 'Leaving before green on a standing start.',
    'run.missedStage': 'What a late entry gets for the stages its group has already run.',
    'run.marshalButton': 'The call button at the stage, when the board has one.',
    'run.flyingStartMaxCm': 'How far before the line the car may start; racers read it.',
    'run.autoAcceptSec': '0: the desk accepts every run itself.',
    'run.callRepeatSec': '0: a car is called once.',
    'timing.dp': 'Always stored exactly, so this can change after the event.',
    'timing.display': 'Rounded: 42.315 is 42.32. Cut off: 42.315 is 42.31.',
    'timing.totals': 'As shown: the sums on the screen always add up.',
    'timing.longTimes': 'Totals over a minute.',
    'timing.practiceRecords': 'Practice runs never set event records.',
    'groups.mode': 'Golf: every group on another stage, and one stage further each slot.',
    'groups.slotMin': 'A stage can have its own length.',
    'groups.perCarSec': 'Practice and run together; used to see whether a slot is long enough.',
    'groups.make': 'At random is a draw that can be repeated and checked.',
    'results.tieBreaks': 'The first one that decides counts.',
    'results.finalAfter': 'Until then every screen says provisional.',
    'results.whileRunning': 'How the table compares cars before everybody has run everything.',
    'entries.classes': 'From Rally Setup, Classes.',
    'entries.perClassPerDriver': '0: as many as you like.',
    'entries.perDriver': 'In all classes together. 0: as many as you like.',
    'entries.maxEntries': '0: no limit.',
    'entries.maxPerClass': '0: no limit.',
    'entries.sharedCars': 'Two drivers with one car.',
    'penalties.lateToLineSec': 'After the car was called twice.',
    'penalties.wrongConfig': 'Found after scrutineering, such as a magnet that is back in.',
    'penalties.own': 'Reasons of your club, such as cutting a corner. Below zero is a bonus.',
    'powerStage.points': 'For the fastest drivers on that stage, first to last.',
    'champ.points': 'First place first, with a space or a dash between them.',
    'champ.bestN': '0: every round counts.',
    'champ.minStages': '0: a driver who is classified gets points.',
    'control.scrutineering': 'Check every car before it may start.',
    'control.failedCar': 'Blocked: the car cannot be called until it passes, or the Director lets it start.',
    'control.parcFerme': 'Cars wait on their own table between runs, with a time in and a time out.'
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
      if (f.group === 'game' || !applies(f.path, values)) return false;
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
      { text: n ? `${plural(n, 'game system')} on` : 'Game systems off', changed: n > 0 }
    ];
  }
  const changedIn = (values: unknown, base?: unknown): Set<string> => new Set(Rules.diff(values, base ?? Rules.DEFAULT).flatMap(d => d.paths || [d.path])); // prettier-ignore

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
        return `Late to the line +${T('penalties.lateToLineSec', c.penalties.lateToLineSec)}${c.penalties.own.length ? ` · ${plural(c.penalties.own.length, 'own reason')}` : ''}`;
      case 'awards':
        return T('awards', c.awards).replace(/^none$/, 'None');
      case 'powerStage':
        return c.powerStage.on ? `${c.powerStage.points.join('-')} points` : 'Off';
      case 'champ':
        return `${c.champ.points.slice(0, 3).join('-')}… · ${c.champ.bestN ? `best ${c.champ.bestN} count` : 'every round counts'}`;
      case 'control':
        return c.control.scrutineering || c.control.parcFerme ? [c.control.scrutineering ? 'Scrutineering' : '', c.control.parcFerme ? 'parc fermé' : ''].filter(Boolean).join(' and ').replace(/^p/, 'P') : 'Off'; // prettier-ignore
      default:
        return systemsOn(c) ? `${systemsOn(c)} on` : 'All off';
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
  const HEADS = ['The runs', 'Times', 'Groups', 'The result', 'Your cars', 'Penalties', 'Side awards', 'Power stage', 'Championship', 'Checks', 'Rally game systems']; // prettier-ignore
  const plain = (values: unknown): [string, string][] => Rules.describe(cfgOf(values)).map((text, i): [string, string] => [HEADS[i], text]);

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

  const api = { GROUPS, SIMPLE, HINTS, UNIT, applies, needs: (path: string) => NEEDS[path]?.[0] || '', stepOf, rows, find, cfgOf, chips, changedIn, status, cardRows, plain, toFile, fromFile }; // prettier-ignore
  root.RulebookWords = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RulebookWords: typeof RulebookWordsLib;
