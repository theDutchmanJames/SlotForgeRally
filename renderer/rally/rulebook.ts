// Rally rulebook (SlotForge Rally): every rule of a rally is a setting. SCHEMA lists them in the order of the rulebook editor (path, group, label, type,
// default, range, and whether a stage may set its own); DEFAULT is the built-in rulebook. clean() makes any saved or imported object into a full
// rulebook, resolve() lays the layers over each other (default → rulebook → this event → this stage) and says where each value came from, diff() lists
// what is different, describe() says the rules in plain words. Overrides may be nested ({ run: { maxTimeSec: 90 } }) or by path ({ 'run.maxTimeSec': 90 }).
// Pure: no page, no settings store.
//
// Settings the spec only names in its text have a row of their own here: champ.guests, game.weather.startRain / startSnow / fogPct and
// game.tyres.wearPctPer10m; groups.slotMin may be set per stage ("a stage may set its own").
const RallyRulebookLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const Ruling: typeof RallyRulingLib = typeof module !== 'undefined' ? require!('./ruling.js') : root.RallyRuling;
  type Obj = Record<string, unknown>;
  type Field = SF.RallyRuleField;
  const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
  const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  const text = (v: unknown): v is string => typeof v === 'string' && !!v.trim();
  const copy = <T>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
  const same = (a: unknown, b: unknown) => stable(a) === stable(b);
  // JSON with the keys in order, so two objects that say the same are the same
  function stable(v: unknown): string {
    if (Array.isArray(v)) return '[' + v.map(stable).join() + ']';
    if (isObj(v))
      return (
        '{' +
        Object.keys(v)
          .sort()
          .map(k => JSON.stringify(k) + ':' + stable(v[k]))
          .join() +
        '}'
      );
    return JSON.stringify(v) ?? 'null';
  }

  const GROUPS: { id: SF.RallyRuleGroup; label: string }[] = [
    { id: 'run', label: 'Stages & runs' },
    { id: 'timing', label: 'Timing' },
    { id: 'groups', label: 'Groups & rotation' },
    { id: 'results', label: 'Results & ties' },
    { id: 'entries', label: 'Classes & entry limits' },
    { id: 'penalties', label: 'Penalties' },
    { id: 'awards', label: 'Side awards' },
    { id: 'powerStage', label: 'Power stage' },
    { id: 'champ', label: 'Championship' },
    { id: 'control', label: 'Parc fermé & scrutineering' },
    { id: 'game', label: 'Rally game systems' },
    { id: 'show', label: 'Screens & sound' }
  ];

  // ---- the lists of objects: each has a fixer that gives a clean item or null ----
  const classFix = (v: unknown): SF.RallyClass | null => {
    if (!isObj(v) || !text(v.id) || !text(v.name)) return null;
    const rules = (Array.isArray(v.rules) ? v.rules : []).filter(
      (r): r is SF.RallyClassRule =>
        isObj(r) &&
        text(r.field) &&
        ['<', '<=', '>', '>=', '=', 'between'].includes(r.op as string) &&
        (r.op === 'between' ? Array.isArray(r.value) && r.value.length === 2 && r.value.every(num) : num(r.value) || text(r.value))
    );
    return {
      id: v.id,
      name: v.name,
      ...(text(v.colour) ? { colour: v.colour } : {}),
      rules: rules.map(r => ({ field: r.field, op: r.op, value: copy(r.value) }))
    };
  };
  const ownPenaltyFix = (v: unknown): SF.RallyOwnPenalty | null =>
    isObj(v) && text(v.label) && num(v.sec) ? { label: v.label, sec: Math.max(-3600, Math.min(3600, v.sec)) } : null;
  // driver tags: words in small letters, each once
  const tagsFix = (v: unknown): string[] | undefined =>
    Array.isArray(v) ? [...new Set(v.filter(text).map(t => t.trim().toLowerCase().slice(0, 40)))].slice(0, 12) : undefined;
  const AWARD_RULES = ['lowestTotal', 'mostStageWins', 'fastestStage', 'fewestNotes'];
  const awardFix = (v: unknown): SF.RallyAward | null => {
    if (!isObj(v) || !text(v.id) || !text(v.label) || !AWARD_RULES.includes(v.rule as string)) return null;
    const f = isObj(v.filter) ? v.filter : {},
      filter: SF.RallyAwardFilter = {};
    if (text(f.tag)) filter.tag = f.tag;
    if (text(f.club)) filter.club = f.club;
    if (f.rtr === true) filter.rtr = true;
    if (text(f.classId)) filter.classId = f.classId;
    if (text(f.surface)) filter.surface = f.surface as SF.RallySurface;
    if (num(f.stage)) filter.stage = f.stage;
    return { id: v.id, label: v.label, on: v.on === true, filter, rule: v.rule as SF.RallyAward['rule'] };
  };
  const checkFix = (v: unknown): SF.RallyCheckItem | null =>
    isObj(v) && text(v.id) && text(v.label)
      ? {
          id: v.id,
          // (a rulebook is a full copy: one from before the item got its name is not different from the default)
          label: v.id === 'motor' && v.label === 'Inline motor' ? 'Motor position' : v.label,
          on: v.on !== false,
          kind: v.kind === 'measure' ? 'measure' : 'tick',
          ...(text(v.field) ? { field: v.field } : {})
        }
      : null;
  const listOf =
    <T extends object>(fix: (v: unknown) => T | null) =>
    (v: unknown): T[] | undefined => {
      if (!Array.isArray(v)) return undefined;
      const seen = new Set<unknown>();
      return v.map(fix).filter((x): x is T => {
        const id = x && (x as { id?: string }).id;
        if (!x || (id && seen.has(id))) return false;
        if (id) seen.add(id);
        return true;
      });
    };
  const TYRE_COLUMNS = ['gravel', 'tarmac', 'snow', 'wet'];
  // the compound table: own compounds allowed; every compound has every column (missing: 0), −20…+50 %
  const tableFix = (v: unknown): SF.RallyTyreTable | undefined => {
    if (!isObj(v) || !Object.keys(v).length) return undefined;
    const out: SF.RallyTyreTable = {};
    for (const [k, row] of Object.entries(v)) {
      if (!isObj(row)) continue;
      const cells = Object.fromEntries(TYRE_COLUMNS.map(c => [c, num(row[c]) ? Math.max(-20, Math.min(50, row[c] as number)) : 0]));
      out[k] = { ...(text(row.label) ? { label: row.label } : {}), ...cells } as SF.RallyTyreTable[string];
    }
    return Object.keys(out).length ? out : undefined;
  };
  // something of the app by its id, with its name for people; null: none
  const pickFix = (v: unknown): SF.RallyPick | null | undefined => {
    if (v === null) return null;
    if (!isObj(v) || !text(v.id) || v.id.length > 200) return undefined;
    return { id: v.id, name: (text(v.name) ? v.name.trim() : v.id).slice(0, 80) };
  };
  // one number for every class, or a number per class id ('default' for the others)
  const perClassFix = (min: number, max: number) => (v: unknown) => {
    const c = (n: number) => Math.max(min, Math.min(max, n));
    if (num(v)) return c(v);
    if (!isObj(v)) return undefined;
    const e = Object.entries(v).filter((x): x is [string, number] => num(x[1]));
    return e.length ? Object.fromEntries(e.map(([k, n]) => [k, c(n)])) : undefined;
  };

  // ---- the settings ----
  type More = Partial<Field>;
  const F: Field[] = [];
  const add = (path: string, label: string, type: Field['type'], def: unknown, more: More = {}) =>
    void F.push({ path, group: path.split('.')[0] as SF.RallyRuleGroup, label, type, def, stage: false, ...more });
  const S: More = { stage: true };
  const int = (path: string, label: string, def: number, min: number, max: number, more?: More) =>
    add(path, label, 'int', def, { min, max, ...more });
  const dec = (path: string, label: string, def: number, min: number, max: number, more?: More) =>
    add(path, label, 'num', def, { min, max, ...more });
  const pick = (path: string, label: string, def: string | number, options: [string | number, string][], more?: More) =>
    add(path, label, 'enum', def, { options, ...more });
  const bool = (path: string, label: string, def: boolean, more?: More) => add(path, label, 'bool', def, more);

  // Stages & runs
  const STARTS: [string, string][] = [
    ['standing', 'Standing start'],
    ['flying', 'Flying start'],
    ['power', 'On track power'],
    ['manual', 'Manual']
  ];
  const MT_DNF: [string, string][] = [
    ['maxTime', 'Max time'],
    ['dnf', 'DNF']
  ];
  pick('run.startType', 'Start type', 'standing', STARTS, S);
  int('run.lights.reds', 'Red lights', 5, 0, 10, S);
  int('run.lights.intervalMs', 'Time between red lights', 1000, 200, 3000, { ...S, unit: 'ms' });
  add('run.lights.randomDelayMs', 'Random wait before green', 'pair', [500, 2000], { ...S, min: 0, max: 5000, unit: 'ms' });
  pick(
    'run.standingLine',
    'Standing car on a lap loop',
    'behind',
    [
      ['behind', 'Behind the line'],
      ['past', 'Just past the line']
    ],
    S
  );
  pick(
    'run.standingClockFrom',
    'Standing start clock',
    'green',
    [
      ['green', 'From green'],
      ['departure', 'From the departure']
    ],
    S
  );
  pick(
    'run.jump.mode',
    'Jump start',
    'restartThenPenalty',
    [
      ['restartThenPenalty', 'Restart, then penalty'],
      ['restart', 'Always restart'],
      ['penalty', 'Penalty'],
      ['ignore', 'Ignore']
    ],
    S
  );
  int('run.jump.restarts', 'Restarts before the penalty', 1, 0, 5, S);
  dec('run.jump.penaltySec', 'Jump start penalty', 5, 0, 60, { ...S, unit: 's' });
  int('run.jump.toleranceMs', 'Jump start tolerance', 0, 0, 500, { ...S, unit: 'ms' });
  pick(
    'run.practice.mode',
    'Practice before the run',
    'laps',
    [
      ['none', 'None'],
      ['laps', 'Laps'],
      ['time', 'Time']
    ],
    S
  );
  int('run.practice.laps', 'Practice laps', 2, 1, 10, { ...S, unit: 'laps' });
  int('run.practice.timeSec', 'Practice time', 60, 10, 600, { ...S, unit: 's' });
  dec('run.maxTimeSec', 'Max time per stage', 120, 10, 7200, { ...S, unit: 's' });
  dec('run.maxWarnBeforeSec', 'Warning before max time', 20, 0, 600, { ...S, unit: 's' });
  pick('run.atMaxTime', 'A run over max time counts as', 'maxTime', MT_DNF, S);
  pick('run.breakdown', 'A breakdown counts as', 'maxTime', MT_DNF, S);
  int('run.restartsAllowed', 'Restarts allowed', 0, 0, 5, S);
  pick(
    'run.power.mode',
    'Track power on',
    'countdown',
    [
      ['always', 'Always'],
      ['countdown', 'At the countdown'],
      ['green', 'At green']
    ],
    S
  );
  pick(
    'run.power.cutAt',
    'Track power off',
    'finishAndMax',
    [
      ['finishAndMax', 'At the finish and at max time'],
      ['maxOnly', 'At max time only']
    ],
    S
  );
  bool('run.power.cutOnJump', 'Cut the power on a jump start', true, S);
  bool('run.power.boardMaxCut', 'The board cuts the power at max time itself', true, S);
  pick(
    'run.marshalButton',
    'Marshal button',
    'askDirector',
    [
      ['askDirector', 'Stop and ask the Director'],
      ['maxTime', 'Max time'],
      ['ignore', 'Ignore']
    ],
    S
  );
  pick('run.missedStage', 'A missed stage counts as', 'maxTime', [
    ['maxTime', 'Max time'],
    ['dns', 'DNS'],
    ['notClassified', 'Not classified']
  ]);
  int('run.flyingStartMaxCm', 'Flying start distance', 30, 0, 200, { ...S, unit: 'cm' });
  int('run.callRepeatSec', 'Repeat the call after', 90, 0, 600, { unit: 's' });
  int('run.autoAcceptSec', 'Accept a run by itself after', 0, 0, 60, { unit: 's' });
  // Timing
  pick('timing.dp', 'Times show to', 2, [
    [1, '0.1 s'],
    [2, '0.01 s'],
    [3, '0.001 s']
  ]);
  pick('timing.display', 'Decimals not shown are', 'round', [
    ['round', 'Rounded'],
    ['truncate', 'Cut off']
  ]);
  pick('timing.totals', 'Totals add up', 'asShown', [
    ['asShown', 'The times as shown'],
    ['stored', 'The stored times']
  ]);
  pick('timing.longTimes', 'Long totals show as', 'clock', [
    ['clock', '2:00.50'],
    ['seconds', '120.50']
  ]);
  int('timing.clockFromMin', 'Stage times as minutes and seconds from', 10, 1, 60, { unit: 'min' });
  pick(
    'timing.splits',
    'Splits shown',
    'beamsAndLaps',
    [
      ['beamsAndLaps', 'Split beams and laps'],
      ['lapsOnly', 'Laps only'],
      ['none', 'None']
    ],
    S
  );
  int('timing.blackoutMs', 'Ignore a second pulse within', 500, 20, 5000, { ...S, unit: 'ms' });
  dec('timing.minLapSec', 'Shortest possible lap', 2, 0, 600, { ...S, unit: 's' });
  dec('timing.lateStartSec', 'Late start or missed start beam, after', 0, 0, 600, { ...S, unit: 's' }); // (0: from the lap times and the length)
  int('timing.keyboardMergeMs', 'A key press and a sensor are one within', 1000, 0, 3000, { ...S, unit: 'ms' });
  int('timing.lateCrossingGraceMs', 'Wait for a late finish signal', 500, 0, 2000, { ...S, unit: 'ms' });
  pick('timing.practiceRecords', 'Practice records', 'apart', [
    ['apart', 'Kept apart'],
    ['notKept', 'Not kept']
  ]);
  // Groups & rotation
  pick('groups.mode', 'Rotation', 'golf', [
    ['golf', 'Golf rotation'],
    ['fixed', 'Fixed order'],
    ['free', 'Free'],
    ['none', 'No groups']
  ]);
  int('groups.size', 'Drivers per group', 4, 1, 10, { row: 'groupSlot' });
  pick('groups.make', 'Groups are made', 'balanced', [
    ['balanced', 'Balanced'],
    ['random', 'At random'],
    ['byClass', 'By class'],
    ['byHand', 'By hand']
  ]);
  int('groups.slotMin', 'Time per slot', 25, 5, 180, { ...S, unit: 'min', row: 'groupSlot' });
  int('groups.changeoverMin', 'Changeover', 5, 0, 60, { unit: 'min' });
  pick('groups.runOrder', 'Run order', 'turns', [
    ['turns', 'Turns: another driver first on every stage'],
    ['entry', 'Entry order'],
    ['carNumber', 'Car number'],
    ['class', 'By class'],
    ['reverseStandings', 'Slowest first'],
    ['random', 'At random']
  ]);
  bool('groups.keepSharedTogether', 'Drivers who share a car stay in one group', true);
  bool('groups.autoAdvance', 'The next slot starts by itself', false);
  int('groups.perCarSec', 'Planned time per car', 195, 30, 900, { unit: 's' });
  int('groups.lateWarnMin', 'Warn when a group is late by', 2, 0, 30, { unit: 'min' });
  pick('groups.marshals', 'Who marshals', 'ownGroup', [
    ['ownGroup', 'The driver of the group who just ran'],
    ['freeGroup', 'A group without a stage'],
    ['none', 'Not shown']
  ]);
  // Results & ties
  add('results.tieBreaks', 'Ties are decided by', 'enums', ['stage1', 'shared'], {
    endsWith: 'shared',
    options: [
      ['stage1', 'the faster time on stage 1'],
      ['lastStage', 'the faster time on the last stage'],
      ['bestStagePos', 'the best stage position'],
      ['powerStage', 'the faster time on the power stage'],
      ['shared', 'nothing: the place is shared']
    ]
  });
  pick('results.finalAfter', 'The result is final after', 'directorCheck', [
    ['directorCheck', "the Director's final check"],
    ['lastRun', 'the last run']
  ]);
  pick('results.gapsTo', 'Gaps to', 'both', [
    ['leader', 'The leader'],
    ['carInFront', 'The car in front'],
    ['both', 'Both']
  ]);
  pick('results.whileRunning', 'While groups ran different stages', 'sameStages', [
    ['sameStages', 'Compare cars with the same stages'],
    ['stagesDone', 'Rank everyone, most stages first']
  ]);
  pick('results.dnsCounts', 'A stage not started counts as', 'maxTime', [
    ['maxTime', 'Max time'],
    ['notClassified', 'Not classified']
  ]);
  pick('results.dnfCounts', 'A stage not finished counts as', 'notClassified', [
    ['notClassified', 'Not classified'],
    ['maxTime', 'Max time']
  ]);
  int('results.protestMin', 'Protest time', 10, 0, 120, { unit: 'min' });
  // Classes & entry limits
  const CLASSES: SF.RallyClass[] = [
    {
      id: 'classic',
      name: 'Classic',
      colour: '#c9a227',
      rules: [
        { field: 'firstRallied', op: '<', value: 1980 },
        { field: 'rearAxleMm', op: '<=', value: 58 }
      ]
    },
    {
      id: '80s90s',
      name: '80s & 90s',
      colour: '#3fb0a8',
      rules: [
        { field: 'firstRallied', op: 'between', value: [1980, 1999] },
        { field: 'rearAxleMm', op: '<=', value: 60 }
      ]
    },
    {
      id: 'modern',
      name: 'Modern',
      colour: '#5b8def',
      rules: [
        { field: 'firstRallied', op: '>=', value: 2000 },
        { field: 'rearAxleMm', op: '<=', value: 62 }
      ]
    }
  ];
  const WARN_BLOCK: [string, string][] = [
    ['warn', 'Warn'],
    ['block', 'Block']
  ];
  add('entries.classes', 'Classes', 'custom', CLASSES, { fix: listOf(classFix) });
  int('entries.perClassPerDriver', 'Cars per driver per class', 1, 0, 9);
  int('entries.perDriver', 'Cars per driver', 0, 0, 9);
  int('entries.maxEntries', 'Most cars in the event', 0, 0, 999);
  int('entries.maxPerClass', 'Most cars in a class', 0, 0, 999);
  pick('entries.overLimit', 'Over the limit', 'warn', WARN_BLOCK);
  pick('entries.outsideClass', 'A car outside its class', 'warn', WARN_BLOCK);
  pick('entries.sharedCars', 'Shared cars', 'sameGroup', [
    ['sameGroup', 'Yes, in one group'],
    ['any', 'Yes'],
    ['no', 'No']
  ]);
  pick('entries.carNumbers', 'Car numbers', 'oneUp', [
    ['oneUp', '1, 2, 3 …'],
    ['classBlocks', 'Blocks per class'],
    ['season', 'Season numbers']
  ]);
  pick('entries.seasonClass', 'Another class than this season', 'warn', WARN_BLOCK);
  bool('entries.fee', 'Entry fee', false);
  pick('entries.juniorBy', 'A junior is', 'tick', [
    ['tick', 'Ticked at entry'],
    ['age', 'By age']
  ]);
  int('entries.juniorMaxAge', 'Junior up to', 16, 8, 25, { unit: 'years' });
  // Penalties
  dec('penalties.lateToLineSec', 'Late to the line', 10, 0, 120, { unit: 's' });
  pick('penalties.wrongConfig', 'Wrong configuration', 'exclusion', [
    ['seconds', 'Seconds'],
    ['maxTime', 'Max time'],
    ['exclusion', 'Exclusion']
  ]);
  dec('penalties.wrongConfigSec', 'Wrong configuration penalty', 30, 0, 300, { unit: 's' });
  pick('penalties.wrongConfigFor', 'Wrong configuration counts for', 'standard', [
    ['standard', 'Every stage since the last check, seconds once'],
    ['every', 'Every stage since the last check, seconds on each'],
    ['last', 'Only the last stage driven']
  ]);
  add('penalties.own', 'Own penalties and bonuses', 'custom', [], { fix: listOf(ownPenaltyFix) });
  add('penalties.plugin', 'Stage rules from a plugin', 'custom', null, { fix: Ruling.fix });
  // Side awards
  const AWARDS: SF.RallyAward[] = [
    { id: 'bestJunior', label: 'Best junior', on: true, filter: { tag: 'junior' }, rule: 'lowestTotal' },
    { id: 'bestRtr', label: 'Best ready-to-run car', on: true, filter: { rtr: true }, rule: 'lowestTotal' },
    { id: 'bestNewcomer', label: 'Best newcomer', on: false, filter: { tag: 'newcomer' }, rule: 'lowestTotal' },
    { id: 'cleanestRun', label: 'Cleanest run', on: false, filter: {}, rule: 'fewestNotes' }
  ];
  add('awards', 'Side awards', 'custom', AWARDS, { fix: listOf(awardFix) });
  // Power stage
  bool('powerStage.on', 'Power stage', false);
  add('powerStage.points', 'Power stage points', 'numbers', [3, 2, 1], { min: 0, max: 100 });
  bool('powerStage.perClass', 'Power stage points per class', false);
  // Championship
  add('champ.points', 'Points per place', 'numbers', [25, 20, 16, 13, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1], { min: 0, max: 1000 });
  bool('champ.perClass', 'Points per class', false);
  int('champ.bestN', 'Best rounds that count', 4, 0, 99);
  add('champ.tieBreaks', 'Championship ties', 'enums', ['mostWins', 'mostSeconds', 'bestLast', 'shared'], {
    endsWith: 'shared',
    options: [
      ['mostWins', 'most wins'],
      ['mostSeconds', 'most second places'],
      ['bestLast', 'best last result'],
      ['shared', 'nothing: the place is shared']
    ]
  });
  pick('champ.nonClassified', 'Not classified', 'zero', [
    ['zero', '0 points'],
    ['fixed', 'A fixed number of points'],
    ['nextPlace', 'The place after the last classified car']
  ]);
  dec('champ.nonClassifiedPts', 'Points when not classified', 1, 0, 1000);
  int('champ.minStages', 'Stages needed for points', 0, 0, 99);
  pick('champ.guests', 'Guests', 'score', [
    ['score', 'Score like everyone'],
    ['noPoints', 'Get no points; others move up']
  ]);
  bool('champ.junior', 'Junior table', false);
  add('champ.tagTables', 'Tables for driver tags', 'custom', [], { fix: tagsFix });
  add('champ.plugin', 'Points from a plugin', 'custom', null, { fix: Ruling.fix });
  bool('champ.teams.on', 'Team table', false);
  int('champ.teams.best', 'Drivers that score for a team', 2, 1, 20);
  pick('champ.teams.members', 'Who is in a team', 'roster', [
    ['roster', 'As the championship says'],
    ['database', 'The Teams of the Database']
  ]);
  bool('champ.drop.cannotDropLast', 'The last round always counts', false);
  bool('champ.drop.dsqCannotDrop', 'An exclusion cannot be dropped', true);
  // Parc fermé & scrutineering
  const CHECKLIST: SF.RallyCheckItem[] = [
    { id: 'class', label: 'Class matches the car', on: true, kind: 'tick' },
    { id: 'rearAxle', label: 'Rear axle width', on: true, kind: 'measure', field: 'rearAxleMm' },
    { id: 'magnets', label: 'No magnets', on: true, kind: 'tick' },
    { id: 'motor', label: 'Motor position', on: true, kind: 'tick' },
    { id: 'figures', label: 'Two figures (driver and co-driver)', on: true, kind: 'tick' },
    { id: 'weight', label: 'Minimum weight', on: false, kind: 'measure', field: 'weightG' }
  ];
  bool('control.scrutineering', 'Scrutineering', false);
  add('control.checklist', 'Checklist', 'custom', CHECKLIST, { fix: listOf(checkFix) });
  pick('control.failedCar', 'A car that failed is', 'blocked', [
    ['blocked', 'Blocked'],
    ['flagged', 'Only marked']
  ]);
  bool('control.parcFerme', 'Parc fermé', false);
  dec('control.lateOutSecPerMin', 'Late out of parc fermé', 5, 0, 120, { unit: 's a minute' });
  int('control.outBeforeTurnMin', 'Out of parc fermé before the turn', 2, 0, 60, { unit: 'min' });
  // Game systems
  const mode = (system: string, label: string) =>
    pick(`game.${system}.mode`, label, 'off', [
      ['off', 'Off'],
      ['show', 'Show only'],
      ['clock', 'On the clock']
    ]);
  const g = (path: string) => 'game.' + path;
  mode('service', 'Service park and loops');
  int(g('service.loops'), 'Loops', 2, 1, 5);
  dec(g('service.budgetMin'), 'Service time', 30, 5, 120, { unit: 'min' });
  dec(g('service.lateSecPerMin'), 'Late from service', 10, 0, 120, { unit: 's a minute' });
  pick(g('service.nobodyChooses'), 'Nobody chooses', 'auto', [
    ['auto', 'Automatic service'],
    ['inTime', 'Automatic, within the time'],
    ['skip', 'No service']
  ]);
  int(g('service.keepTyresPct'), 'Automatic service keeps tyres under', 50, 0, 100, { unit: '% wear' });
  for (const [k, label, def] of [
    ['tyres', 'New tyres', 4],
    ['fuel', 'Refuel', 3],
    ['body', 'Body, per level', 4],
    ['suspension', 'Suspension, per level', 6],
    ['gearbox', 'Gearbox, per level', 13],
    ['engine', 'Engine, per level', 15],
    ['cooling', 'Cooling, per level', 8]
  ] as [string, string, number][])
    dec(g('service.minutes.' + k), label, def, 0, 60, { unit: 'min' });
  mode('fuel', 'Fuel load');
  dec(g('fuel.weightPctPer10L'), 'Weight of 10 litres', 0.4, 0, 5, { unit: '%' });
  add(g('fuel.useLPerScaleKm'), 'Fuel use per scale km', 'custom', 4.5, { fix: perClassFix(0, 50), unit: 'L' });
  dec(g('fuel.reserveL'), 'Reserve', 5, 0, 50, { unit: 'L' });
  pick(g('fuel.dry'), 'A car that runs dry', 'maxTime', [...MT_DNF, ['penalty', 'Penalty']]);
  dec(g('fuel.dryPenaltySec'), 'Running dry penalty', 30, 0, 600, { unit: 's' });
  mode('tyres', 'Tyres');
  const TABLE: SF.RallyTyreTable = {
    gravelSoft: { label: 'Gravel soft', gravel: 0, tarmac: 3, snow: 4, wet: 1 },
    gravelHard: { label: 'Gravel hard', gravel: 0.5, tarmac: 2, snow: 5, wet: 2 },
    tarmacDry: { label: 'Tarmac dry', gravel: 4, tarmac: 0, snow: 6, wet: 3 },
    snow: { label: 'Snow', gravel: 2, tarmac: 5, snow: 0, wet: 1 },
    wet: { label: 'Wet', gravel: 2, tarmac: 2, snow: 3, wet: 0 }
  };
  add(g('tyres.table'), 'Compounds and surfaces', 'custom', TABLE, { fix: tableFix, unit: '%' });
  pick(g('tyres.wearBy'), 'Wear by', 'stage', [
    ['stage', 'Stage'],
    ['distance', 'Distance']
  ]);
  dec(g('tyres.wearPctPerStage'), 'Wear per stage', 12, 0, 100, { unit: '%' });
  dec(g('tyres.wearPctPer10m'), 'Wear per 10 m', 3, 0, 100, { unit: '%' });
  dec(g('tyres.cliffPct'), 'Worn tyres are slower from', 50, 0, 100, { unit: '%' });
  dec(g('tyres.wornPctPer10'), 'Slower per 10 % wear', 0.5, 0, 10, { unit: '%' });
  dec(g('tyres.punctureBasePct'), 'Puncture chance', 4, 0, 50, { unit: '%' });
  for (const [k, label, def] of [
    ['gravel', 'Puncture factor on gravel', 1.5],
    ['mixed', 'Puncture factor on mixed', 1],
    ['snow', 'Puncture factor on snow', 0.75],
    ['tarmac', 'Puncture factor on tarmac', 0.75]
  ] as [string, string, number][])
    dec(g('tyres.surfaceFactor.' + k), label, def, 0, 5);
  dec(g('tyres.punctureLossPct'), 'Slower after a puncture', 4.5, 0, 50, { unit: '%' });
  bool(g('tyres.spare.carry'), 'Spare wheel carried', false);
  dec(g('tyres.spare.weightPct'), 'Weight of the spare wheel', 0.3, 0, 5, { unit: '%' });
  dec(g('tyres.spare.fitSec'), 'Fitting the spare wheel', 6, 0, 120, { unit: 's' });
  int(g('tyres.setsPerEvent'), 'Tyre sets per event', 3, 0, 20);
  mode('damage', 'Damage and failures');
  bool(g('damage.sources.marshal'), 'Damage from marshal notes', true);
  bool(g('damage.sources.director'), 'Damage from the Director', true);
  bool(g('damage.sources.deslot'), 'Damage from a slow lap (deslot)', true);
  bool(g('damage.sources.random'), 'Random failures', false);
  dec(g('damage.pctPerLevel'), 'Slower per damage level', 2, 0, 20, { unit: '%' });
  dec(g('damage.deslotPct'), 'A deslot is a lap over', 150, 110, 500, { unit: '% of the best other lap' });
  pick(g('damage.heavy'), 'Heavy damage', 'rally2', [
    ['retire', 'Out of the rally'],
    ['rally2', 'Back after the next service']
  ]);
  for (const [k, label, def] of [
    ['engine', 'Engine failures per scale km', 0.5],
    ['gearbox', 'Gearbox failures per scale km', 0.5],
    ['cooling', 'Cooling failures per scale km', 0.3],
    ['suspension', 'Suspension failures per scale km', 0.8]
  ] as [string, string, number][])
    add(g('damage.failPerScaleKm.' + k), label, 'custom', def, { fix: perClassFix(0, 20), unit: '%' });
  mode('weather', 'Weather');
  pick(g('weather.from'), 'Weather from', 'seeded', [
    ['hand', 'The Director'],
    ['seeded', 'A draw']
  ]);
  pick(g('weather.forecast'), 'Forecast', 'uncertain', [
    ['accurate', 'Always right'],
    ['uncertain', 'Not always right']
  ]);
  dec(g('weather.forecastHitPct'), 'The forecast is right', 70, 0, 100, { unit: '%' });
  dec(g('weather.changePct'), 'The weather changes', 25, 0, 100, { unit: '% a slot' });
  add(g('weather.startRain'), 'Start weather: dry, damp, wet, heavy rain', 'numbers', [60, 25, 15, 0], {
    min: 0,
    max: 100,
    length: 4,
    unit: '%'
  });
  add(g('weather.startSnow'), 'Start weather on snow: dry, light snow, snow', 'numbers', [10, 50, 40], {
    min: 0,
    max: 100,
    length: 3,
    unit: '%'
  });
  dec(g('weather.fogPct'), 'Fog', 5, 0, 100, { unit: '% a slot' });
  for (const [k, label] of [
    ['dry', 'dry'],
    ['damp', 'damp'],
    ['wet', 'wet'],
    ['heavyRain', 'heavy rain'],
    ['fog', 'fog'],
    ['lightSnow', 'light snow'],
    ['snow', 'snow']
  ])
    dec(g('weather.timePct.' + k), 'Slower in ' + label, 0, -10, 50, { unit: '%' });
  bool(g('luck.random'), 'Random events', false);
  pick(g('luck.seed'), 'Seed', 'newPerEvent', [
    ['newPerEvent', 'New per event'],
    ['fixed', 'Fixed']
  ]);
  int(g('luck.fixedSeed'), 'Fixed seed', 1, 1, 4294967295);
  bool(g('luck.equalDraw'), 'Equal luck within a class', true);

  // Screens & sound: what the hall opens with. No result ever looks at these.
  add('show.layout', 'Screen beside a stage', 'custom', null, { fix: pickFix });
  add('show.audioSet', 'Audio Set', 'custom', null, { fix: pickFix });

  const SCHEMA: readonly Field[] = F;
  const BY_PATH = new Map(F.map(f => [f.path, f]));
  const field = (path: string) => BY_PATH.get(path) || null;

  // ---- reading and writing by path ----
  const get = (o: unknown, path: string): unknown => path.split('.').reduce<unknown>((v, k) => (isObj(v) ? v[k] : undefined), o);
  function set(o: Obj, path: string, value: unknown) {
    const ks = path.split('.'),
      last = ks.pop()!;
    let at = o;
    for (const k of ks) at = (isObj(at[k]) ? at[k] : (at[k] = {})) as Obj;
    at[last] = value;
  }
  // an object of settings (nested, by path, or mixed) as [path, value] pairs; what no setting has is in unknown
  function pairs(raw: unknown): { known: [Field, unknown][]; unknown: string[] } {
    const known = new Map<Field, unknown>(),
      unknown: string[] = [];
    const walk = (v: unknown, path: string) => {
      const f = BY_PATH.get(path);
      if (f) known.set(f, v);
      else if (isObj(v)) for (const [k, x] of Object.entries(v)) walk(x, path ? path + '.' + k : k);
      else if (path) unknown.push(path);
    };
    walk(raw, '');
    return { known: F.filter(f => known.has(f)).map(f => [f, known.get(f)]), unknown };
  }

  // ---- one value: the value as the setting allows it, and a warning when it was changed; undefined = not usable ----
  function fix(f: Field, v: unknown): { value?: unknown; why?: string } {
    const wrong = { why: `${f.path}: not a value this setting can have` };
    const clamp = (n: number) => Math.max(f.min ?? -Infinity, Math.min(f.max ?? Infinity, n));
    const range = () => `${f.path}: must be ${f.min} to ${f.max}`;
    if (f.type === 'int' || f.type === 'num') {
      if (!num(v)) return wrong;
      const n = clamp(f.type === 'int' ? Math.round(v) : v);
      return n === v ? { value: n } : { value: n, why: range() };
    }
    if (f.type === 'bool') return typeof v === 'boolean' ? { value: v } : wrong;
    if (f.type === 'enum') return f.options!.some(o => o[0] === v) ? { value: v } : wrong;
    if (f.type === 'pair') {
      if (!Array.isArray(v) || v.length !== 2 || !v.every(num)) return wrong;
      const p = v.map(n => clamp(Math.round(n))).sort((a, b) => a - b);
      return same(p, v) ? { value: p } : { value: p, why: range() + ', lowest first' };
    }
    if (f.type === 'numbers') {
      if (!Array.isArray(v) || !v.every(num) || (f.length && v.length !== f.length)) return wrong;
      const l = v.map(clamp);
      return same(l, v) ? { value: l } : { value: l, why: range() };
    }
    if (f.type === 'enums') {
      if (!Array.isArray(v)) return wrong;
      let l = [...new Set(v)].filter(x => f.options!.some(o => o[0] === x));
      if (f.endsWith && l.includes(f.endsWith)) l = l.slice(0, l.indexOf(f.endsWith) + 1);
      return same(l, v) ? { value: l } : { value: l, why: `${f.path}: items that are not known, or come after the end, were left out` };
    }
    const c = f.fix!(v);
    if (c === undefined) return wrong;
    return same(c, v) ? { value: copy(c) } : { value: copy(c), why: `${f.path}: some parts were not usable and were changed or left out` };
  }

  const META = ['id', 'name', 'note', 'builtin'];
  // any saved or imported object as a full rulebook
  function clean(raw: unknown): { rulebook: SF.RallyRulebookData; warnings: string[] } {
    const src: Obj = isObj(raw) ? raw : {},
      out: Obj = {},
      warnings: string[] = [];
    out.id = text(src.id) ? src.id : 'own';
    out.name = text(src.name) ? src.name : 'Own rulebook';
    if (text(src.note)) out.note = src.note;
    const body = Object.fromEntries(Object.entries(src).filter(([k]) => !META.includes(k))),
      { known, unknown } = pairs(body),
      given = new Map(known);
    for (const f of F) {
      let value: unknown = copy(f.def);
      if (given.has(f)) {
        const r = fix(f, given.get(f));
        if (r.why) warnings.push(r.why);
        if (r.value !== undefined) value = r.value;
      }
      set(out, f.path, value);
    }
    for (const p of unknown) warnings.push(`${p}: not a setting, left out`);
    return { rulebook: out as unknown as SF.RallyRulebookData, warnings };
  }

  const freeze = <T>(v: T): T => {
    if (v && typeof v === 'object') Object.values(v).forEach(freeze);
    return Object.freeze(v);
  };
  const DEFAULT: SF.RallyRulebookData = freeze({ ...clean({ id: 'default', name: 'Default rulebook' }).rulebook, builtin: true });

  // whether a stage may set this itself: { value } (clamped) or { error } (a sentence)
  function checkStageOverride(path: string, value: unknown): { value: unknown } | { error: string } {
    const f = field(path);
    if (!f) return { error: `${path} is not a setting.` };
    if (!f.stage) return { error: `${f.label} is the same for the whole event; a stage cannot set its own.` };
    const r = fix(f, value);
    return r.value === undefined ? { error: `${f.label}: not a value this setting can have.` } : { value: r.value };
  }

  // the settings in force: default → rulebook → event overrides → stage overrides, and which layer each came from. What cannot be used is left out and
  // said in warnings (also a stage override of a setting that only an event can have).
  function resolve(rulebook?: unknown, eventOverrides?: unknown, stageOverrides?: unknown): SF.RallyResolved {
    const cfg = copy(DEFAULT) as unknown as Obj,
      source: Record<string, SF.RallyLayer> = {},
      warnings: string[] = [];
    delete cfg.builtin;
    if (isObj(rulebook)) {
      if (text(rulebook.id)) cfg.id = rulebook.id;
      if (text(rulebook.name)) cfg.name = rulebook.name;
    }
    for (const f of F) source[f.path] = 'default';
    const lay = (raw: unknown, layer: SF.RallyLayer) => {
      const o = isObj(raw) ? Object.fromEntries(Object.entries(raw).filter(([k]) => layer !== 'rulebook' || !META.includes(k))) : {};
      const { known, unknown } = pairs(o);
      for (const p of unknown) warnings.push(`${p}: not a setting, left out`);
      for (const [f, v] of known) {
        if (layer === 'stage' && !f.stage) {
          warnings.push(`${f.path}: a stage cannot set its own ${f.label.toLowerCase()}`);
          continue;
        }
        const r = fix(f, v);
        if (r.why) warnings.push(r.why);
        if (r.value === undefined) continue;
        // (a rulebook is a full copy: only what differs from the default comes from it)
        if (layer === 'rulebook' && same(r.value, f.def)) continue;
        set(cfg, f.path, r.value);
        source[f.path] = layer;
      }
    };
    lay(rulebook, 'rulebook');
    lay(eventOverrides, 'event');
    lay(stageOverrides, 'stage');
    return { cfg: cfg as unknown as SF.RallyCfg, source, warnings };
  }

  // ---- texts ----
  const PLUGIN = ['penalties.plugin', 'champ.plugin'];
  const trim = (n: number) => String(Math.round(n * 1000) / 1000);
  // a value as people read it: "90 s", "Restart, then penalty", "On"
  function valueText(path: string, v: unknown): string {
    const f = field(path);
    if (!f) return String(v);
    const unit = f.unit ? (f.unit.startsWith('%') ? ' ' : ' ') + f.unit : '';
    if (f.type === 'bool') return v ? 'On' : 'Off';
    if (f.type === 'enum') return f.options!.find(o => o[0] === v)?.[1] ?? String(v);
    if (f.path === 'timing.lateStartSec' && !v) return 'Automatic';
    if (f.path === 'run.practice.laps') return `${v} lap${v === 1 ? '' : 's'}`;
    if (PLUGIN.includes(f.path)) return isObj(v) ? `${v.name} ${v.version}` : 'Off';
    if (f.group === 'show') return isObj(v) ? String(v.name) : 'As on this computer';
    if (num(v)) return trim(v) + unit;
    if (f.type === 'pair' && Array.isArray(v)) return v.join('–') + unit;
    if (f.type === 'numbers' && Array.isArray(v)) return v.join('-') || 'none';
    if (f.type === 'enums' && Array.isArray(v)) return v.map(x => f.options!.find(o => o[0] === x)?.[1] ?? x).join(', then ') || 'none';
    if (f.path === 'awards' && Array.isArray(v)) return v.filter(a => a.on).map(a => a.label).join(', ') || 'none'; // prettier-ignore
    if (Array.isArray(v)) return v.map(x => (isObj(x) ? x.name || x.label : x)).join(', ') || 'none';
    if (isObj(v)) return Object.entries(v).map(([k, x]) => (isObj(x) ? String(x.label || k) : `${k} ${x}${unit}`)).join(', '); // prettier-ignore
    return String(v);
  }
  // rows shown as one difference ("Drivers per group · time per slot")
  const ROWS: Record<string, string> = { groupSlot: 'Drivers per group · time per slot' };

  // what differs between two rulebooks (or resolved settings), in the order of the editor
  function diff(a: unknown, b: unknown = DEFAULT): SF.RallyRuleDiff[] {
    const to = resolve(a).cfg,
      from = resolve(b).cfg,
      out: SF.RallyRuleDiff[] = [],
      done = new Set<string>();
    for (const f of F) {
      const together = f.row ? F.filter(x => x.row === f.row) : [f];
      if (done.has(f.path)) continue;
      together.forEach(x => done.add(x.path));
      if (together.every(x => same(get(from, x.path), get(to, x.path)))) continue;
      const one = together.length === 1,
        side = (o: unknown) => (one ? copy(get(o, f.path)) : together.map(x => copy(get(o, x.path)))),
        words = (o: unknown) => together.map(x => valueText(x.path, get(o, x.path))).join(' · ');
      out.push({
        group: GROUPS.find(x => x.id === f.group)!.label,
        path: f.path,
        ...(one ? {} : { paths: together.map(x => x.path) }),
        label: one ? f.label : ROWS[f.row!],
        from: side(from),
        to: side(to),
        fromText: words(from),
        toText: words(to)
      });
    }
    return out;
  }

  // the settings an event or a stage changed, so nothing is hidden
  const diffResolved = (cfg: SF.RallyCfg, source: Record<string, SF.RallyLayer>): SF.RallyRuleOverride[] =>
    F.filter(f => source[f.path] === 'event' || source[f.path] === 'stage').map(f => ({
      group: GROUPS.find(x => x.id === f.group)!.label,
      path: f.path,
      label: f.label,
      value: copy(get(cfg, f.path)),
      text: valueText(f.path, get(cfg, f.path)),
      layer: source[f.path] as 'event' | 'stage'
    }));

  const times = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;
  const list = (l: string[], and = 'and') => (l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ` ${and} ` + l[l.length - 1]);

  // the rules in plain words, one text per group of settings, built from the settings (never typed)
  function describe(cfg: SF.RallyCfg): string[] {
    const r = cfg.run,
      t = cfg.timing,
      out: string[] = [];
    const sec = (n: number) => trim(n) + ' s';
    // Stages & runs
    const practice =
      r.practice.mode === 'laps' ? `After ${times(r.practice.laps, 'practice lap')}` : r.practice.mode === 'time' ? `After ${sec(r.practice.timeSec)} of practice` : ''; // prettier-ignore
    const start = {
      standing: r.lights.reds
        ? `the lights count down (${times(r.lights.reds, 'red')}, then green after a short random wait) for a standing start`
        : 'the green light starts a standing start',
      flying: 'the clock starts when the car crosses the line (flying start)',
      power: 'the clock starts when the track power comes on',
      manual: 'the desk starts the clock by hand'
    }[r.startType];
    const run = [
      `Every car runs each stage once, alone against the clock.`,
      (practice ? practice + ', ' + start : start[0].toUpperCase() + start.slice(1)) + '.'
    ];
    run.push(
      `A run that is not finished after ${sec(r.maxTimeSec)} stops and counts as ${r.atMaxTime === 'dnf' ? 'not finished (DNF)' : r.maxTimeSec.toFixed(t.dp)}; ` +
        `a breakdown counts as ${r.breakdown === 'dnf' ? 'DNF' : 'max time'}` +
        (r.restartsAllowed
          ? `, and the Director may allow ${times(r.restartsAllowed, 'restart')} per car per stage.`
          : '. There are no restarts.')
    );
    if (r.startType === 'standing') {
      const j = r.jump,
        plus = `+${trim(j.penaltySec)} s`;
      run.push(
        j.mode === 'ignore' ? 'A jump start is only noted.' // prettier-ignore
        : j.mode === 'penalty' || (j.mode === 'restartThenPenalty' && !j.restarts) ? `A jump start costs ${plus}.` // prettier-ignore
        : j.mode === 'restart' ? 'Jump the start and you restart, every time.' // prettier-ignore
        : `Jump the start and you restart${j.restarts === 1 ? ' once' : `, up to ${j.restarts} times`}; jump again and it is ${plus}.` // prettier-ignore
      );
    }
    out.push(run.join(' '));
    // Timing
    out.push(
      `Times show to ${{ 1: '0.1', 2: '0.01', 3: '0.001' }[t.dp]} s, ${t.display === 'truncate' ? 'the rest is cut off' : 'rounded'}. ` +
        (t.totals === 'stored' ? 'Totals add up the stored times.' : 'Totals add up the times as shown.')
    );
    // Groups & rotation
    const gr = cfg.groups;
    out.push(
      gr.mode === 'none'
        ? 'There are no groups: every stage has one run order.'
        : `You drive in a group of ${gr.size}. ` +
            (gr.mode === 'free'
              ? 'A group may take any free stage it has not run yet.'
              : `Each group has ${gr.slotMin} minutes on a stage, then moves on to the next one${gr.mode === 'fixed' ? ', all in the same order' : ''}.`) +
            (gr.runOrder === 'turns' ? ' Who goes first changes every stage.' : '') +
            {
              ownGroup: ' After your run you marshal for the next car; the last driver of the group does it for the first.',
              freeGroup: ' A group that has no stage in a slot marshals; when there are too few, the driver who just ran does it.',
              none: ''
            }[gr.marshals]
    );
    // Results & ties
    const ties = cfg.results.tieBreaks.filter(x => x !== 'shared').map(x => field('results.tieBreaks')!.options!.find(o => o[0] === x)![1]);
    out.push(
      'The lowest total time wins, overall and in each class. ' +
        (ties.length ? `A tie goes to ${ties.join(', then ')}; still equal, the place is shared.` : 'A tie shares the place.')
    );
    // Classes & entry limits
    const e = cfg.entries;
    out.push(
      (e.classes.length ? `Classes: ${list(e.classes.map(c => c.name))}. ` : 'There are no classes. ') +
        (e.perClassPerDriver
          ? `A driver may enter ${times(e.perClassPerDriver, 'car')} per class`
          : 'A driver may enter any number of cars per class') +
        (e.perDriver ? `, ${e.perDriver} in all.` : '.')
    );
    // Penalties
    const p = cfg.penalties,
      SINCE = 'on every stage since the last check that passed (since the start of the rally when it never passed one)';
    out.push(
      `Late to the line after two calls: +${trim(p.lateToLineSec)} s. A wrong car configuration ` +
        {
          seconds: `costs +${trim(p.wrongConfigSec)} s${p.wrongConfigFor === 'every' ? ' ' + SINCE : ', once, on the last stage driven'}.`,
          maxTime: `counts as max time ${p.wrongConfigFor === 'last' ? 'on the last stage driven' : SINCE}.`,
          exclusion: 'means exclusion.'
        }[p.wrongConfig] +
        (p.plugin?.plan.stage.length
          ? ` The plugin ${p.plugin.name} can change a stage time: ${list(p.plugin.plan.stage.map(x => x.reason.toLowerCase()))}.`
          : '')
    );
    // Side awards
    const on = cfg.awards.filter(a => a.on).map(a => a.label.toLowerCase());
    out.push(on.length ? `Side awards: ${list(on)}.` : 'There are no side awards.');
    // Power stage, championship
    const ps = cfg.powerStage,
      ch = cfg.champ;
    out.push(
      ps.on ? `One stage is the power stage: the fastest ${ps.points.length === 1 ? 'driver gets' : 'drivers get'} ${ps.points.join('-')} extra points${ps.perClass ? ' in each class' : ''}.` : 'There is no power stage.' // prettier-ignore
    );
    out.push(
      `Championship points: ${ch.points.join('-')}${ch.perClass ? ' in each class' : ', a driver scores with the best car'}. ` +
        (ch.bestN ? `The best ${times(ch.bestN, 'round')} count.` : 'Every round counts.') +
        {
          zero: '',
          fixed: ` Who starts and is not classified gets ${times(ch.nonClassifiedPts, 'point')}.`,
          nextPlace: ' Who starts and is not classified gets the points of the place after the last classified car.'
        }[ch.nonClassified] + // prettier-ignore
        (ch.plugin?.plan.points.length
          ? ` The plugin ${ch.plugin.name} can change the points: ${list(ch.plugin.plan.points.map(x => x.reason.toLowerCase()))}.`
          : '')
    );
    // Parc fermé & scrutineering
    const c = cfg.control;
    out.push(
      (c.scrutineering
        ? `Every car goes through scrutineering; a car that fails ${c.failedCar === 'blocked' ? 'cannot start until it passes' : 'is marked'}.`
        : 'There is no scrutineering.') +
        (c.parcFerme ? ` Cars wait in parc fermé; late out costs ${trim(c.lateOutSecPerMin)} s a minute.` : ' There is no parc fermé.')
    );
    // Game systems
    const sys = (['service', 'fuel', 'tyres', 'damage', 'weather'] as const).filter(k => cfg.game[k].mode !== 'off');
    const names = { service: 'service park', fuel: 'fuel load', tyres: 'tyres', damage: 'damage', weather: 'weather' };
    const inMode = (m: string) => sys.filter(k => cfg.game[k].mode === m).map(k => names[k]);
    const nobody = {
      auto: 'A car nobody chooses for gets the automatic service, also when that takes longer than the service time.',
      inTime: `A car nobody chooses for gets what fits in the ${trim(cfg.game.service.budgetMin)} service minutes: it is never late, but what does not fit stays damaged.`,
      skip: 'A car nobody chooses for gets no service.'
    };
    out.push(
      sys.length
        ? [
            inMode('clock').length ? `Added to your time: ${list(inMode('clock'))}.` : '',
            inMode('show').length ? `Only shown, never added: ${list(inMode('show'))}.` : '',
            cfg.game.service.mode === 'off' ? '' : nobody[cfg.game.service.nobodyChooses],
            cfg.game.service.mode !== 'off' && cfg.game.tyres.mode !== 'off' && cfg.game.service.nobodyChooses !== 'skip'
              ? `Tyres with less than ${cfg.game.service.keepTyresPct} % wear then stay on.`
              : '',
            cfg.game.luck.random ? 'Random events can happen.' : 'There are no random events.'
          ]
            .filter(Boolean)
            .join(' ')
        : 'The rally game systems are off: only the real time counts.'
    );
    // Screens & sound
    const { layout, audioSet } = cfg.show;
    out.push(
      `${layout ? `The screen beside a stage opens with the layout ${layout.name}` : 'The screens beside the stages open with the standard layout'}, and ${audioSet ? `the voice is the Audio Set ${audioSet.name}` : 'the voice is the one of this computer'}.` // prettier-ignore
    );
    return out;
  }

  // a setting with one number for all, or one per class
  const perClass = (v: number | Record<string, number>, classId?: string | null) =>
    typeof v === 'number' ? v : (v[classId || ''] ?? v.default ?? Object.values(v)[0] ?? 0);

  const api = {
    GROUPS,
    SCHEMA,
    DEFAULT,
    field,
    get,
    clean,
    resolve,
    checkStageOverride,
    diff,
    diffResolved,
    describe,
    valueText,
    perClass
  };
  root.RallyRulebook = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallyRulebook: typeof RallyRulebookLib;
