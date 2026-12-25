// App Settings › Scoring explained: how a rally's numbers come out (totals, max time, penalties, ties, points, the season, speed), each as a question with an
// example to try. Every number is worked out by the rally engine itself (renderer/rally): the example is a small rally of stages run past its beams, never
// a sum of its own, so the page can never say something else than the results do. Pure: words, fields and tables; scoringui.ts puts them on the page.
const ScoringLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const U: typeof RallyUnits = node ? require!('./rally/units.js') : root.RallyUnits;
  const Rules: typeof RallyRulebook = node ? require!('./rally/rulebook.js') : root.RallyRulebook;
  const Stage: typeof RallyStage = node ? require!('./rally/stage.js') : root.RallyStage;
  const Fix: typeof RallyCorrections = node ? require!('./rally/corrections.js') : root.RallyCorrections;
  const Event: typeof RallyEvent = node ? require!('./rally/event.js') : root.RallyEvent;
  const St: typeof RallyStandings = node ? require!('./rally/standings.js') : root.RallyStandings;
  const Champ: typeof RallyChamp = node ? require!('./rally/championship.js') : root.RallyChamp;
  const Fx: typeof RallyEffectsLib = node ? require!('./rally/systems/effects.js') : root.RallyEffects;
  const Tyres: typeof RallyTyresLib = node ? require!('./rally/systems/tyres.js') : root.RallyTyres;
  const Service: typeof RallyServiceLib = node ? require!('./rally/systems/service.js') : root.RallyService;
  const Units: typeof SpeedLib = node ? require!('./speed.js') : root.Speed;
  type Cfg = SF.RallyCfg;
  type Values = SF.ScoringValues;

  const sec = (us: number) => String(Math.round(us / 1000) / 1000); // a typed or stored time: 42.315
  const exact = (us: number) => String(us / 1e6); // (so a sum of parts adds up to the last digit)
  const list = (l: string[]) => (l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1]);

  // ---- a small rally ----
  const CARS = [3, 7, 12, 1];
  const id = (no: number) => 'car' + no;
  // stages start → finish; cars: what each did on each stage
  type Did = { sec?: number; end?: 'breakdown' | 'dnf' | 'dns' | 'missed'; penalties?: [string, number][] };
  function rally(cfg: Cfg, cars: { no: number; did: Did[] }[]) {
    const event = Event.create({
      stages: cars[0].did.map((_, i) => ({ stage: i + 1, id: 's' + (i + 1), name: 'Stage ' + (i + 1), type: 'pointToPoint', splits: 0, lengthM: 10, surface: 'gravel' })), // prettier-ignore
      classes: [{ id: 'all', name: 'All cars', rules: [] }],
      entries: cars.map(c => ({ entryId: id(c.no), no: c.no, driverId: id(c.no), carId: id(c.no), classId: 'all', checkIn: 'in' })),
      state: 'final'
    } as unknown as Partial<SF.RallyEvent>);
    const GO = 1000000,
      runs: (SF.RallyRunRecord | SF.RallyResult)[] = [];
    for (const c of cars)
      c.did.forEach((d, i) => {
        const stage = i + 1,
          own = Stage.cfgFor(event.stages[i], cfg);
        if (d.end === 'missed') return void runs.push(Event.missedResult(event, id(c.no), stage, cfg, 0));
        if (d.end === 'dns') return void runs.push({ ...Event.missedResult(event, id(c.no), stage, cfg, 0), status: 'DNS', measuredUs: null, stageUs: null, shownUs: null }); // prettier-ignore
        const us = U.fromSec(d.sec || 0),
          stopped = d.end === 'breakdown' ? cfg.run.breakdown : d.end;
        const attempt = {
          n: 1,
          kind: 'timed',
          greenUs: GO,
          raw: [{ role: 'start', tUs: GO, source: 'example' }, ...(stopped ? [] : [{ role: 'finish', tUs: GO + us, source: 'example' }])],
          ...(stopped ? { cut: { us: GO + us, kind: stopped, why: d.end, by: 'Director' } } : {}),
          penalties: (d.penalties || []).map(([label, s], k) => ({ id: 'p' + k, label, us: U.fromSec(s), source: 'example' })),
          end: 'finished',
          notes: [],
          wall: 0
        } as unknown as SF.RallyAttempt;
        // (the start the example is timed from: green, whatever start the rulebook uses)
        const std = { ...own, run: { ...own.run, startType: 'standing', standingClockFrom: 'green' } } as SF.RallyStageCfg;
        runs.push(Fix.refresh({ ...Fix.newRun(id(c.no), stage), attempts: [{ ...attempt, startType: 'standing' } as SF.RallyAttempt] }, std)); // prettier-ignore
      });
    return { event, runs, results: St.results(event, runs, cfg), table: St.standings(event, runs, cfg) };
  }
  // the standings of an example: the stages, the total and the gap
  function board(x: ReturnType<typeof rally>, cfg: Cfg, note?: (r: SF.RallyStandingRow) => string): SF.ScoringTable {
    const how = cfg.timing;
    const cell = (entry: string, stage: number): string => {
      const r = St.stageResults(x.event, x.results, cfg, stage).find(q => q.entryId === entry);
      if (!r) return '–';
      if (r.us === null) return r.status;
      return U.fmtStage(r.us, how) + (r.status === 'ok' ? '' : ' ' + r.status);
    };
    return {
      head: ['Pos', 'Car', ...x.event.stages.map(s => 'Stage ' + s.stage), 'Total', 'Gap', ...(note ? [''] : [])],
      rows: x.table.rows.map(r => ({
        first: r.pos === 1,
        cells: [
          r.pos === null ? r.label || '–' : String(r.pos),
          '#' + r.no,
          ...x.event.stages.map(s => cell(r.entryId, s.stage)),
          r.status === 'ok' ? U.fmtTotal(r.totalUs, how) : '–',
          !r.gapUs ? '–' : U.fmtGap(r.gapUs, how),
          ...(note ? [note(r)] : [])
        ]
      }))
    };
  }

  // the automatic service within the service time, for one car that needs more than fits: what the engine does with it
  function within(cfg: Cfg): string {
    const g = structuredClone(cfg.game),
      m = g.service.minutes;
    for (const s of Fx.SYSTEMS) g[s].mode = 'clock';
    g.service.nobodyChooses = 'inTime';
    const all = { ...cfg, game: g },
      damage = { body: 0, suspension: 1, gearbox: 2, engine: 0, cooling: 0 },
      car: SF.RallyCarState = { tyres: { compound: 'gravelSoft', wear: 60 }, setsUsed: 0, spare: false, fuelL: 0, damage, out: null },
      stage = rally(cfg, [{ no: 5, did: [{ sec: 50 }] }]).event.stages,
      card = Service.autoCard(car, stage, 'all', all),
      left = Service.leftOut(car, card, stage, 'all', all);
    const did = [
        ...(card.tyres === 'keep' ? [] : [`tyres ${m.tyres}`]),
        ...(card.fuelL ? [`fuel ${m.fuel}`] : []),
        ...card.repair.map(p => `${p} ${damage[p] * m[p]}`)
      ],
      not = [
        ...(left.tyres ? [`tyres ${m.tyres}`] : []),
        ...(left.fuel ? [`fuel ${m.fuel}`] : []),
        ...left.parts.map(p => `${p.part} ${p.was * m[p.part]}`)
      ];
    return `${did.join(' + ') || 'nothing'} = ${Service.minutes(card, damage, all)} of ${g.service.budgetMin} min${not.length ? `; no time for ${not.join(', ')}` : ''}.`;
  }

  // ---- one run with the rally game systems ----
  // a car leaves with this set, fuel and damage, in this weather; the draw of the puncture is the one that was chosen. The engine does the rest.
  function game(v: Values, cfg: Cfg) {
    const no = 5,
      e = id(no),
      x = rally(cfg, [{ no, did: [{ sec: n(v, 'time') }] }]),
      punctured = v.puncture === true;
    Object.assign(x.event.stages[0], { surface: v.surface, lengthM: 10 });
    x.event.weather = { 1: v.weather as SF.RallyWeatherState };
    x.event.service = { [Service.cardKey(e, 0)]: { tyres: String(v.compound), wear: n(v, 'wear'), fuelL: n(v, 'fuel'), spare: v.spare === true, repair: [] } }; // prettier-ignore
    x.event.damage = n(v, 'damage') ? ([{ entryId: e, stage: 1, part: 'body', levels: n(v, 'damage'), atUs: 0, by: 'Director' }] as unknown as SF.RallyDamageOrder[]) : []; // prettier-ignore
    const draw = ((_seed: number, kind: string) => (kind === 'puncture' ? (punctured ? 0 : 1) : kind === 'puncturePos' ? n(v, 'at') / 100 : 0.99)) as SF.RallyDraw; // prettier-ignore
    const base = St.results(x.event, x.runs, { ...cfg, game: Rules.resolve(null).cfg.game }),
      r = St.timed(Fx.apply(x.event, base, cfg, { draw }), cfg).find(q => q.entryId === e)!;
    return { r, effects: r.effects || [], penalties: (r.penalties || []).filter(p => String(p.source).startsWith('game:')) };
  }

  // ---- the questions ----
  const time = (key: string, label: string, def: number): SF.ScoringField => ({ key, label, kind: 'time', def });
  const row = (no: number, times: number[]): SF.ScoringField[] =>
    times.map((t, i) => time(`c${no}s${i + 1}`, `Car ${no} · stage ${i + 1}`, t));
  const TIES: [string, string][] = (Rules.field('results.tieBreaks')!.options as [string, string][]).map(([k, t]) => [k, t[0].toUpperCase() + t.slice(1)]); // prettier-ignore
  const n = (v: Values, k: string) => Number(v[k]) || 0;
  const readRow = (v: Values, no: number, stages: number): Did[] =>
    Array.from({ length: stages }, (_, i) => ({ sec: n(v, `c${no}s${i + 1}`) }));
  const SEASON: [string, (number | '')[]][] = [
    ['Driver A', [1, 2, 1, 8, 2]],
    ['Driver B', [2, 1, 3, 1, 3]],
    ['Driver C', [3, 3, 2, 2, '']]
  ];

  const TOPICS: SF.ScoringTopic[] = [
    {
      id: 'totals',
      title: 'Totals and gaps',
      sub: 'Stage times added up',
      icon: 'lines',
      question: 'How is a total made?',
      line: 'Every stage time added up. The lowest total wins, overall and in each class.',
      rules: ['timing.dp', 'timing.display', 'timing.totals'],
      fields: [...row(3, [41.864, 25.834, 52.104]), ...row(7, [42.315, 26.305, 51.875]), ...row(1, [42.954, 26.023, 52.736])],
      columns: 3,
      formulas: [
        {
          key: 'total',
          title: 'The total',
          equation: 'total = stage 1 + stage 2 + stage 3 + …',
          text: 'Penalties are in the stage times already.'
        },
        { key: 'gap', title: 'The gap', equation: 'gap = own total − total of the leader', text: 'The column "to car in front" takes the total of the car one place higher.' }, // prettier-ignore
        { key: 'shown', title: 'Shown and stored', equation: 'stored to 0.000001 s → shown to the decimals of the rulebook', text: '"The times as shown" rounds every stage first, so the sum on the screen is always right. "The stored times" adds first and rounds the total.' } // prettier-ignore
      ],
      work(v, cfg) {
        const x = rally(
            cfg,
            [3, 7, 1].map(no => ({ no, did: readRow(v, no, 3) }))
          ),
          how = cfg.timing,
          [a, b] = x.table.rows,
          mine = x.results.filter(r => r.entryId === b.entryId),
          stored = how.totals === 'stored';
        return {
          table: board(x, cfg),
          live: {
            total: `Car ${b.no}: ${mine.map(r => (stored ? sec(r.stageUs!) : U.fmtStage(r.shownUs, how))).join(' + ')} = ${stored ? sec(b.totalUs) + ' s, shown ' : ''}${U.fmtTotal(b.totalUs, how)}`, // prettier-ignore
            gap: `${U.fmtTotal(b.totalUs, how)} − ${U.fmtTotal(a.totalUs, how)} = ${U.fmtGap(b.gapUs, how)}`,
            shown: `Car ${b.no}, stage 1: ${sec(mine[0].measuredUs!)} s is shown as ${U.fmtStage(mine[0].measuredUs, how)}`
          }
        };
      }
    },
    {
      id: 'max',
      title: 'Max time and no time',
      sub: 'MT · DNF · DNS',
      icon: 'timing',
      question: 'What if a run is not finished?',
      line: 'A run stops at the max time of the stage and gets that time. The rulebook says what a breakdown and a missed stage count as.',
      rules: ['run.maxTimeSec', 'run.atMaxTime', 'run.breakdown', 'results.dnfCounts', 'results.dnsCounts', 'run.missedStage'],
      fields: [
        { key: 'what', label: 'Car 12 on stage 2', kind: 'pick', def: 'over', options: [['ok', 'Finishes'], ['over', 'Is still driving at the max time'], ['breakdown', 'Breaks down'], ['dnf', 'Does not finish (DNF)'], ['dns', 'Does not start (DNS)'], ['missed', 'Came late: the stage was missed']] }, // prettier-ignore
        time('c12s2', 'Its time when it finishes', 27.4),
        ...row(7, [42.31, 26.31, 51.88])
      ],
      columns: 2,
      formulas: [
        { key: 'mt', title: 'Max time (MT)', equation: 'a finish at or before the max time counts\nlater: stage time = max time', text: 'The run stops and the stage is marked MT. Where a relay switches the track, the power goes off.' }, // prettier-ignore
        { key: 'total', title: 'What it does to the total', equation: 'total = the other stages + max time', text: 'A car that counts as "not classified" keeps its times but gets no place and no points.' } // prettier-ignore
      ],
      work(v, cfg) {
        const what = String(v.what),
          max = cfg.run.maxTimeSec,
          did: Did = what === 'ok' ? { sec: n(v, 'c12s2') } : what === 'over' ? { sec: max + 1 } : { sec: 10, end: what as Did['end'] };
        const x = rally(cfg, [
          { no: 7, did: readRow(v, 7, 3) },
          { no: 12, did: [{ sec: 43.4 }, did, { sec: 52.36 }] }
        ]);
        const r = x.table.rows.find(q => q.no === 12)!,
          s2 = St.stageResults(x.event, x.results, cfg, 2).find(q => q.entryId === id(12)),
          how = cfg.timing;
        return {
          table: board(x, cfg),
          live: {
            mt: s2?.us == null ? `Car 12 has ${s2?.status || 'no time'} on stage 2: no time to add` : `Car 12, stage 2: ${U.fmtStage(s2.us, how)}${s2.status === 'ok' ? '' : ' ' + s2.status}`, // prettier-ignore
            total: r.status === 'ok' ? `Car 12: ${U.fmtTotal(r.totalUs, how)}, place ${r.pos}` : 'Car 12 is not classified: no place, no points' // prettier-ignore
          }
        };
      }
    },
    {
      id: 'penalties',
      title: 'Penalties and bonuses',
      sub: 'Seconds on the stage time',
      icon: 'alert',
      question: 'What does a penalty cost?',
      line: 'Seconds are added to the time of that stage, so they are in the total at once. The measured time is always kept beside them.',
      rules: ['run.jump.mode', 'run.jump.penaltySec', 'penalties.lateToLineSec'],
      fields: [
        time('c7s1', 'Car 7 · measured', 42.31),
        time('c3s1', 'Car 3 · measured', 46.2),
        { key: 'jump', label: 'Car 7 jumped the start again', kind: 'tick', def: true },
        { key: 'late', label: 'Car 7 was late to the line', kind: 'tick', def: false },
        { key: 'own', label: 'The Director adds (− takes off)', kind: 'num', def: 0, unit: 's', min: -600, max: 600 }
      ],
      columns: 2,
      formulas: [
        { key: 'stage', title: 'The stage time', equation: 'stage time = measured time + penalties − bonuses', text: 'A penalty that was taken back stays in the audit trail and is not added.' }, // prettier-ignore
        { key: 'jump', title: 'A jump start', equation: 'first jump: restart, or a penalty at once\nafter the restarts: + the jump start penalty', text: 'Only a standing start can be jumped. The rulebook says how many restarts come first.' } // prettier-ignore
      ],
      work(v, cfg) {
        const how = cfg.timing,
          pens: [string, number][] = [];
        // (a rulebook that only restarts or ignores a jump start has no seconds for it)
        const costs = cfg.run.jump.mode === 'penalty' || cfg.run.jump.mode === 'restartThenPenalty';
        if (v.jump && costs) pens.push(['Jump start', cfg.run.jump.penaltySec]);
        if (v.late) pens.push(['Late to the line', cfg.penalties.lateToLineSec]);
        if (n(v, 'own')) pens.push([n(v, 'own') < 0 ? 'Bonus' : 'Penalty', n(v, 'own')]);
        const x = rally(cfg, [
          { no: 3, did: [{ sec: n(v, 'c3s1') }] },
          { no: 7, did: [{ sec: n(v, 'c7s1'), penalties: pens }] }
        ]);
        const r = x.results.find(q => q.entryId === id(7))!,
          of = (e: string) => x.results.find(q => q.entryId === e)!;
        return {
          table: {
            head: ['Pos', 'Car', 'Measured', 'Penalties', 'Stage time', 'Gap'],
            rows: St.stageResults(x.event, x.results, cfg, 1).map(q => ({
              first: q.pos === 1,
              cells: [q.pos === null ? q.status : String(q.pos), '#' + q.no, U.fmtStage(q.measuredUs, how), (of(q.entryId).penalties || []).map(p => U.fmtGap(p.us, how)).join(' ') || '–', U.fmtStage(q.us, how) + (q.status === 'ok' ? '' : ' ' + q.status), q.gapUs ? U.fmtGap(q.gapUs, how) : '–'] // prettier-ignore
            }))
          },
          live: {
            stage: `Car 7: ${[U.fmtStage(r.measuredUs, how), ...(r.penalties || []).map(p => `${p.us < 0 ? '−' : '+'} ${U.fmtStage(Math.abs(p.us), how)} (${p.label.toLowerCase()})`)].join(' ')} = ${U.fmtStage(r.shownUs, how)}`, // prettier-ignore
            jump: costs
              ? `${cfg.run.jump.mode === 'penalty' || !cfg.run.jump.restarts ? 'Every jump start' : `After ${cfg.run.jump.restarts} ${cfg.run.jump.restarts === 1 ? 'restart' : 'restarts'}`}: ${U.fmtGap(U.fromSec(cfg.run.jump.penaltySec), how)} s` // prettier-ignore
              : cfg.run.jump.mode === 'restart'
                ? 'This rulebook restarts every time: no seconds'
                : 'This rulebook only notes a jump start'
          }
        };
      }
    },
    {
      id: 'ties',
      title: 'Ties',
      sub: 'The same total',
      icon: 'balance',
      question: 'Who wins a tie?',
      line: 'Two cars with the same total are told apart by the rules below, one after the other. What is still equal shares the place.',
      rules: ['results.tieBreaks'],
      fields: [
        { key: 'tie', label: 'A tie is decided by', kind: 'pick', def: '', options: TIES },
        ...row(7, [42.5, 26.21, 52]),
        ...row(12, [42.31, 26.4, 52])
      ],
      columns: 3,
      formulas: [
        { key: 'who', title: 'The tie break', equation: 'same total → first rule → next rule → shared place', text: 'Only cars with exactly the same total, as the rulebook adds it up, are a tie.' }, // prettier-ignore
        {
          key: 'next',
          title: 'After a shared place',
          equation: 'places 1, 1, 3',
          text: 'The place after a shared one is skipped, in the standings and for the points.'
        }
      ],
      set: v => (v.tie ? { 'results.tieBreaks': v.tie === 'shared' ? ['shared'] : [String(v.tie), 'shared'] } : {}),
      work(v, cfg) {
        const x = rally(
            cfg,
            [7, 12].map(no => ({ no, did: readRow(v, no, 3) })).concat({ no: 1, did: [{ sec: 43.1 }, { sec: 26.9 }, { sec: 52.7 }] })
          ),
          rule = (k: string) => (k === 'shared' ? 'shared place' : (TIES.find(t => t[0] === k)?.[1] || k).toLowerCase());
        const [a, b] = x.table.rows;
        return {
          table: board(x, cfg, r => (r.tie ? 'tie: ' + rule(r.tie.decidedBy) : '')),
          live: {
            who: !a.tie
              ? `No tie: ${U.fmtGap(b.gapUs, cfg.timing)} between them`
              : a.tie.decidedBy === 'shared'
                ? `Cars ${a.no} and ${b.no} share place ${a.pos}`
                : `Car ${a.no} goes first: ${rule(a.tie.decidedBy)}`,
            next: `Here: places ${x.table.rows.map(r => r.pos ?? '–').join(', ')}`
          }
        };
      }
    },
    {
      id: 'points',
      title: 'Points of a round',
      sub: 'Places and the power stage',
      icon: 'star',
      question: 'What is a place worth?',
      line: 'After the final check every driver gets points for the place of the best car, and a bonus on the power stage when the rulebook has one.',
      rules: ['champ.points', 'champ.perClass', 'champ.minStages', 'powerStage.on', 'powerStage.points'],
      fields: [...row(3, [41.86, 26.4]), ...row(7, [42.31, 25.9]), ...row(12, [43.4, 25.7]), ...row(1, [42.95, 26.8])],
      columns: 2,
      formulas: [
        { key: 'round', title: 'The round', equation: 'points = points of the place + power stage bonus', text: 'A car that is not classified gets no points. An excluded car gets no bonus either.' }, // prettier-ignore
        { key: 'power', title: 'The power stage', equation: 'fastest on the last stage: the first bonus, and so on', text: 'The Director may choose another stage. Equal times share the higher bonus.' } // prettier-ignore
      ],
      work(v, cfg) {
        const x = rally(
            cfg,
            CARS.map(no => ({ no, did: readRow(v, no, 2) }))
          ),
          r = Champ.round(x.event, x.runs, cfg),
          no = (e: string | null) => x.event.entries.find(q => q.entryId === e)?.no,
          how = cfg.timing,
          best = r.scores.find(s => s.ps) || null,
          first = r.scores[0];
        return {
          table: {
            head: ['Place', 'Car', 'Total', 'Points', 'Power stage', 'Round'],
            rows: r.scores.map(s => ({
              first: s.place === 1,
              cells: [String(s.place ?? '–'), '#' + no(s.entryId), U.fmtTotal(x.table.rows.find(q => q.entryId === s.entryId)?.totalUs, how), String(s.pts), s.ps ? '+' + s.ps : '–', String(s.pts + s.ps)] // prettier-ignore
            }))
          },
          live: {
            round: `Car ${no(first.entryId)}: ${first.pts}${first.ps ? ' + ' + first.ps : ''} = ${first.pts + first.ps} points`,
            power: best ? `${list(r.scores.filter(s => s.ps).sort((a, b) => b.ps - a.ps).map(s => `car ${no(s.entryId)} +${s.ps}`))}`.replace(/^c/, 'C') : 'This rulebook has no power stage: switch it on in Try it' // prettier-ignore
          }
        };
      }
    },
    {
      id: 'season',
      title: 'The season',
      sub: 'Best rounds count',
      icon: 'championship',
      question: 'How is the championship won?',
      line: 'The points of the rounds added up. Only the best rounds count when the rulebook says so, so one bad night costs little.',
      rules: ['champ.points', 'champ.bestN', 'champ.tieBreaks', 'champ.drop.cannotDropLast'],
      fields: SEASON.flatMap(([name, places], d) =>
        places.map((p, i): SF.ScoringField => ({ key: `d${d}r${i + 1}`, label: `${name} · round ${i + 1}`, kind: 'place', def: p }))
      ),
      columns: 5,
      formulas: [
        { key: 'sum', title: 'The standings', equation: 'total = the best rounds added up', text: 'A round a driver did not drive is empty and is not one of the dropped ones.' }, // prettier-ignore
        { key: 'drop', title: 'Dropped rounds', equation: 'dropped = rounds driven − rounds that count', text: 'The lowest scores go first; of two equal scores the earlier round. An exclusion cannot be dropped unless the rulebook allows it.' }, // prettier-ignore
        { key: 'tie', title: 'Equal points', equation: 'most wins → most second places → best last result', text: 'The order is the one of the rulebook. Dropped rounds do not count here.' } // prettier-ignore
      ],
      work(v, cfg) {
        const plan = [1, 2, 3, 4, 5].map(k => ({ n: k, name: 'Round ' + k, date: '' }));
        // (the rounds as plain scores: what a place is worth is the list of the rulebook, as in Champ.round)
        const rounds: SF.RallyRound[] = plan.map(p => ({
          n: p.n,
          provisional: false,
          scores: SEASON.flatMap(([name], d) => {
            const place = Math.round(n(v, `d${d}r${p.n}`));
            return place > 0 ? [{ driverId: name, entryId: null, classId: null, place, pts: cfg.champ.points[place - 1] || 0, ps: 0 }] : [];
          })
        }));
        const s = Champ.standings({ id: 'example', name: 'Example', rulebookId: '', rounds: plan, roster: [] }, rounds, cfg),
          a = s.rows[0],
          b = s.rows[1],
          on = (r: SF.RallySeasonRow) => r.cells.filter(c => c.state === 'score' && !c.dropped).map(c => c.pts),
          gone = s.rows.flatMap(r => r.cells.filter(c => c.dropped).map(c => `${r.id} drops round ${c.n} (${c.pts})`));
        if (!a) return { table: { head: ['Pos', 'Driver'], rows: [] }, live: { sum: 'Nobody drove a round', drop: '', tie: '' } };
        return {
          table: {
            head: ['Pos', 'Driver', ...plan.map(p => 'R' + p.n), 'Total', 'Gap'],
            rows: s.rows.map(r => ({
              first: r.pos === 1,
              cells: [String(r.pos), r.id, ...r.cells.map(c => (c.state !== 'score' ? '–' : c.dropped ? { text: String(c.pts), dropped: true } : String(c.pts))), String(r.total), r.gap ? '−' + r.gap : '–'] // prettier-ignore
            }))
          },
          live: {
            sum: `${a.id}: ${on(a).join(' + ')} = ${a.total}`,
            drop: gone.length ? list(gone) : 'No round is dropped here',
            tie: a.tie ? (a.tie.decidedBy === 'shared' ? 'Still equal: the place is shared' : `${a.id} goes first: ${Rules.field('champ.tieBreaks')!.options!.find(o => o[0] === a.tie!.decidedBy)?.[1]}`) : b ? `No tie: ${b.gap} points between the first two` : 'No tie' // prettier-ignore
          }
        };
      }
    },
    {
      id: 'game',
      title: 'Rally game systems',
      sub: 'Tyres, damage, fuel, weather',
      icon: 'dice',
      question: 'What do the game systems add to a time?',
      line: 'Nothing, unless the rulebook puts a system on the clock. Then every effect is a part of the measured time, and it is added to it. Show only: the same sum, but no time changes.',
      rules: ['tyres.wornPctPer10', 'tyres.punctureLossPct', 'damage.pctPerLevel', 'fuel.weightPctPer10L', 'weather.timePct.wet', 'service.budgetMin', 'service.lateSecPerMin'].map(p => 'game.' + p), // prettier-ignore
      fields: [
        { key: 'how', label: 'The systems are', kind: 'pick', def: 'clock', options: [['rules', 'As in the rulebook'], ['show', 'Show only'], ['clock', 'On the clock']] }, // prettier-ignore
        { key: 'surface', label: 'Surface', kind: 'pick', def: 'gravel', options: [['gravel', 'Gravel'], ['tarmac', 'Tarmac'], ['snow', 'Snow'], ['mixed', 'Mixed']] }, // prettier-ignore
        { key: 'weather', label: 'Weather', kind: 'pick', def: 'wet', options: [['dry', 'Dry'], ['damp', 'Damp'], ['wet', 'Wet'], ['heavyRain', 'Heavy rain'], ['fog', 'Fog'], ['lightSnow', 'Light snow'], ['snow', 'Snow']] }, // prettier-ignore
        { key: 'compound', label: 'Tyres', kind: 'pick', def: 'gravelSoft', options: Object.entries(Rules.resolve(null).cfg.game.tyres.table).map(([k, t]): [string, string] => [k, t.label || k]) }, // prettier-ignore
        { key: 'puncture', label: 'A puncture', kind: 'tick', def: true },
        { key: 'spare', label: 'Spare wheel on board', kind: 'tick', def: false },
        time('time', 'Measured time of car 5', 52.184),
        { key: 'wear', label: 'Wear of the tyres', kind: 'num', def: 60, min: 0, max: 100, unit: '%' },
        { key: 'at', label: 'The puncture came after', kind: 'num', def: 48, min: 0, max: 100, unit: '% of the time' },
        { key: 'damage', label: 'Damage levels', kind: 'num', def: 1, min: 0, max: 2, whole: true },
        { key: 'fuel', label: 'Fuel on board', kind: 'num', def: 10, min: 1, max: 100, unit: 'L' },
        { key: 'service', label: 'Minutes used at service', kind: 'num', def: 32, min: 0, max: 300, unit: 'min' }
      ],
      columns: 3,
      formulas: [
        { key: 'sum', title: 'The stage time', equation: 'stage time = measured time + effects on the clock', text: 'The measured time is always kept. Every effect is worked out from the measured time, so the order makes no difference.' }, // prettier-ignore
        { key: 'tyre', title: 'The wrong tyres', equation: 'loss = measured time × % of the compound', text: 'From the table of the rulebook: a compound on a surface, and in the wet.' }, // prettier-ignore
        { key: 'worn', title: 'Worn tyres', equation: 'loss = measured time × (wear − limit) ÷ 10 × % per 10 % wear', text: 'Under the limit worn tyres cost nothing.' }, // prettier-ignore
        { key: 'puncture', title: 'A puncture', equation: 'loss = time from the puncture to the finish × %', text: 'With the spare wheel never more than the time it takes to fit it. The spare wheel costs its weight on every run.' }, // prettier-ignore
        { key: 'chance', title: 'The chance of a puncture', equation: 'chance = base × surface × (1 + wear) × (1 + ½ per off)', text: 'Only when Random events are on. The draw comes from the seed of the event, so it can be repeated.' }, // prettier-ignore
        { key: 'damage', title: 'Damage', equation: 'loss = measured time × levels × % per level', text: 'From the moment it happened, until it is repaired at service. Level 3 on a part stops the car.' }, // prettier-ignore
        { key: 'fuel', title: 'Fuel weight', equation: 'loss = measured time × litres ÷ 10 × % per 10 L', text: 'What is on board at the start. Every scale kilometre uses some of it.' }, // prettier-ignore
        { key: 'weather', title: 'Weather', equation: 'loss = measured time × % of the conditions', text: '0 % in the Default rulebook: there the weather only changes which tyres are right.' }, // prettier-ignore
        { key: 'late', title: 'Late from service', equation: 'penalty = whole minutes over the service time × seconds a minute', text: 'It is added to the next run of the car.' }, // prettier-ignore
        { key: 'within', title: 'Automatic service within the time', equation: 'tyres + fuel, then repairs while they fit ≤ service time', text: 'The rule "Nobody chooses: automatic, within the time". The most damaged part goes first; what does not fit is passed over and stays damaged. A broken part (level 3) is mended by one level only, and first of all, so that the car can drive; only this rule mends a part halfway. The example: a worn set, gearbox level 2, suspension level 1.' } // prettier-ignore
      ],
      set: v => ({
        ...(v.how === 'rules' ? {} : Object.fromEntries(Fx.SYSTEMS.map(s => [`game.${s}.mode`, v.how]))),
        'game.damage.sources.director': true,
        'game.weather.from': 'hand',
        'game.luck.random': true
      }),
      work(v, cfg) {
        const how = cfg.timing,
          { r, effects, penalties } = game(v, cfg),
          g = cfg.game,
          us = r.before?.measuredUs ?? r.measuredUs!,
          gap = (x: number) => U.fmtGap(x, how),
          all = (kind: string) => effects.filter(e => e.kind === kind),
          sum = (kind: string) => all(kind).reduce((a, e) => a + e.us, 0),
          pct = (kind: string) => Math.round(Number(all(kind)[0]?.detail.pct || 0) * 1000) / 1000,
          none = (why: string) => (r.status === 'ok' ? why : `${r.status}: there is no time to add to.`),
          off = (s: SF.RallyGameSystem) => g[s].mode === 'off',
          part = (s: SF.RallyGameSystem, kind: string, why: string) => (off(s) ? 'This system is off.' : sum(kind) ? `${sec(us)} s × ${pct(kind)} % = ${gap(sum(kind))}` : none(why)), // prettier-ignore
          p = all('puncture')[0],
          point = Number(p?.detail.pointUs || 0),
          late = Service.late(n(v, 'service'), cfg),
          chance = Tyres.punctureChance(v.surface as SF.RallySurface, n(v, 'wear'), 0, cfg),
          counted = effects.filter(e => e.counted);
        return {
          table: {
            head: ['Effect', 'Time', ''],
            rows: [
              { first: false, cells: ['Measured time', U.fmtStage(us, how), ''] },
              ...effects.map(e => ({ first: false, cells: [e.label, gap(e.us), e.counted ? 'on the clock' : 'shown, not counted'] })),
              ...penalties.map(x => ({ first: false, cells: [x.label, gap(x.us), x.counted ? 'on the clock' : 'shown, not counted'] })),
              { first: true, cells: ['Stage time', r.stageUs === null || r.stageUs === undefined ? String(r.status) : U.fmtStage(r.stageUs, how), r.status === 'ok' ? '' : String(r.status)] } // prettier-ignore
            ]
          },
          live: {
            sum: `${[us, ...counted.map(e => e.us)].map(exact).join(' + ')} = ${r.stageUs ? exact(r.stageUs) + ' s' : r.status}`,
            tyre: part('tyres', 'wrongTyre', 'The right tyres: nothing is added.'),
            worn: part('tyres', 'worn', `${n(v, 'wear')} % wear costs nothing: the limit is ${g.tyres.cliffPct} %.`),
            puncture: off('tyres') ? 'This system is off.' : !p ? none('No puncture.') : p.detail.spare ? `(${sec(us)} − ${sec(point)}) × ${g.tyres.punctureLossPct} %, or ${g.tyres.spare.fitSec} s to fit the spare wheel: ${gap(p.us)}` : `(${sec(us)} − ${sec(point)}) × ${g.tyres.punctureLossPct} % = ${gap(p.us)}`, // prettier-ignore
            chance: `${g.tyres.punctureBasePct} % × ${g.tyres.surfaceFactor[v.surface as SF.RallySurface]} × ${1 + n(v, 'wear') / 100} = ${(chance * 100).toFixed(1)} %`, // prettier-ignore
            damage: off('damage') ? 'This system is off.' : r.status !== 'ok' ? none('') : n(v, 'damage') ? `${sec(us)} s × ${n(v, 'damage')} × ${g.damage.pctPerLevel} % = ${gap(effects.filter(e => e.system === 'damage').reduce((a, e) => a + e.us, 0))}` : 'No damage.', // prettier-ignore
            fuel: part('fuel', 'fuelWeight', 'Nothing is added.'),
            weather: part('weather', 'weather', 'The weather itself adds nothing here.'),
            within: within(cfg),
            late: late.lateMin ? `${n(v, 'service')} of ${g.service.budgetMin} min: ${late.lateMin} × ${g.service.lateSecPerMin} s = +${late.penaltySec} s` : `${n(v, 'service')} of ${g.service.budgetMin} min: in time.` // prettier-ignore
          }
        };
      }
    },
    {
      id: 'speed',
      title: 'Average and scale speed',
      sub: 'From the length of a stage',
      icon: 'gauge',
      question: 'How fast is that?',
      line: 'The average speed over a stage, and the speed a real car would have had. Only to look at: it never counts.',
      rules: [],
      fields: [
        { key: 'length', label: 'Length of one lap or side', kind: 'num', def: 13.4, unit: 'm', min: 0.1, max: 10000 },
        { key: 'laps', label: 'Laps', kind: 'num', def: 3, min: 1, max: 999, whole: true },
        time('time', 'Stage time', 42.31),
        { key: 'scale', label: 'Scale 1:', kind: 'num', def: 32, min: 1, max: 200 }
      ],
      columns: 2,
      formulas: [
        { key: 'real', title: 'Average speed', equation: 'speed = distance ÷ stage time × 3.6', text: 'The distance is the length times the laps; a crossover counts both sides. Metres and seconds give km/h.' }, // prettier-ignore
        {
          key: 'scale',
          title: 'Scale speed',
          equation: 'scale speed = average speed × scale',
          text: 'A car of 1:32 is 32 times smaller, so its speed is made 32 times bigger. App Settings › Display and units says which of the two the app shows.'
        },
        {
          key: 'km',
          title: 'Scale kilometres',
          equation: 'scale km = metres × scale ÷ 1000',
          text: 'What fuel, wear and failures count in when the rally game systems are on.'
        }
      ],
      work(v, _cfg, settings) {
        const m = Stage.distanceM(Stage.clean({ type: 'lapLoop', laps: n(v, 'laps'), lengthM: n(v, 'length') } as Partial<SF.RallyStage>)),
          us = U.fromSec(n(v, 'time')),
          scale = n(v, 'scale'),
          unit = Units.unitOf(settings),
          say = (kmh: number | null) => (kmh === null ? '–' : `${Units.toUnit(kmh, unit).toFixed(1)} ${Units.unitName(unit)}`);
        const real = U.scaleKmh(m, 1, us),
          big = U.scaleKmh(m, scale, us),
          km = U.scaleKm(m, scale);
        return {
          table: { head: ['Distance', 'Average speed', 'Scale speed', 'Scale distance'], rows: [{ first: true, cells: [Units.lengthText(m, Units.distUnitOf(settings)), say(real), say(big), `${km.toFixed(2)} km`] }] }, // prettier-ignore
          live: {
            real: `${sec(m * 1e6)} m ÷ ${sec(us)} s × 3.6 = ${real === null ? '–' : real.toFixed(2) + ' km/h'}`,
            scale: `${real === null ? '–' : real.toFixed(2)} × ${scale} = ${big === null ? '–' : big.toFixed(1) + ' km/h'}`,
            km: `${sec(m * 1e6)} × ${scale} ÷ 1000 = ${km.toFixed(2)} km`
          }
        };
      }
    }
  ];
  const topic = (key: string) => TOPICS.find(t => t.id === key) || TOPICS[0];

  // ---- the values ----
  /** the values of a topic: what was typed, or the ones of its example */
  const valuesOf = (t: SF.ScoringTopic, typed: Values = {}): Values =>
    Object.fromEntries(t.fields.map(f => [f.key, typed[f.key] ?? f.def]));
  // a typed value made usable, or null: "42,31" and "1:02.5" are times
  function read(f: SF.ScoringField, raw: unknown): number | string | boolean | null {
    if (f.kind === 'tick') return !!raw;
    if (f.kind === 'pick') return f.options!.some(o => o[0] === raw) ? String(raw) : null;
    const t = String(raw ?? '').trim().replace(',', '.').replace('−', '-'); // prettier-ignore
    if (f.kind === 'place') return t === '' ? '' : /^\d{1,2}$/.test(t) && Number(t) > 0 ? Number(t) : null;
    if (f.kind === 'time') {
      const m = t.match(/^(?:(\d{1,3}):)?(\d{1,5}(?:\.\d{1,6})?)$/);
      if (!m || (m[1] && Number(m[2]) >= 60)) return null;
      const s = Number(m[1] || 0) * 60 + Number(m[2]);
      return s > 0 ? s : null;
    }
    const x = t === '' ? NaN : Number(t);
    return !Number.isFinite(x) || x < (f.min ?? -Infinity) || x > (f.max ?? Infinity) || (f.whole && !Number.isInteger(x)) ? null : x;
  }
  /** the settings of the example: the rulebook with the rules changed in Try it */
  const cfgOf = (rules: Cfg, changed: Record<string, unknown> = {}): Cfg => Rules.resolve(rules, changed).cfg;
  /** a topic worked out: the table, and the line with the numbers under each formula */
  function work(
    key: string,
    rules: Cfg,
    o: { values?: Values; changed?: Record<string, unknown>; settings?: SF.Settings } = {}
  ): SF.ScoringWork & { cfg: Cfg } {
    // prettier-ignore
    const t = topic(key),
      v = valuesOf(t, o.values),
      base = cfgOf(rules, o.changed),
      cfg = t.set ? cfgOf(base, t.set(v)) : base;
    return { ...t.work(v, cfg, o.settings || {}), cfg };
  }
  /** the rules of a topic as people read them, and whether Try it uses another value */
  const rulesOf = (key: string, rules: Cfg, now: Cfg = rules) =>
    topic(key).rules.map(path => {
      const a = Rules.valueText(path, Rules.get(rules, path)),
        b = Rules.valueText(path, Rules.get(now, path));
      return { path, label: Rules.field(path)!.label, text: a, trying: a === b ? '' : b };
    });

  // every question on one sheet, to print for the wall: the rules in plain words, then the formulas with the numbers of the examples
  function sheetHtml(rules: Cfg, o: { title: string; rulebook: string; settings?: SF.Settings }): string {
    const e = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string); // prettier-ignore
    const body = TOPICS.map(t => {
      const w = work(t.id, rules, { settings: o.settings });
      return `<section><h2>${e(t.question)}</h2><p>${e(t.line)}</p>${t.formulas.map(f => `<article><h3>${e(f.title)}</h3><pre>${e(f.equation)}</pre><p>${e(f.text)}</p><p class="ex">${e(w.live[f.key])}</p></article>`).join('')}</section>`; // prettier-ignore
    }).join('');
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${e(o.title)}</title><style>
body{margin:0 auto;max-width:860px;padding:28px 20px;font:15px/1.5 'Segoe UI',system-ui,sans-serif;color:#1d2330;background:#fff}
h1,h2{font-family:'Barlow Condensed','Bahnschrift',sans-serif;font-style:italic;text-transform:uppercase;line-height:1.1}h1{margin:0 0 4px;font-size:34px}h2{margin:26px 0 4px;padding-top:10px;border-top:2px solid #1d2330;font-size:23px}
article{margin:10px 0;padding:10px 14px;border:1px solid #d9dde3;border-radius:8px;break-inside:avoid}h3{margin:0 0 6px;font-size:15px}
pre,.ex{font:13px/1.45 'Roboto Mono',Consolas,monospace;white-space:pre-wrap}pre{margin:0 0 6px;padding:8px 10px;border-radius:6px;background:#f1f3f6}p{margin:0 0 6px}.sub{color:#5b6472}
@media print{body{padding:0}h2{break-after:avoid}}
</style></head><body><h1>${e(o.title)}</h1><p class="sub">${e(o.rulebook)}</p>${Rules.describe(rules).map(p => `<p>${e(p)}</p>`).join('')}${body}</body></html>`; // prettier-ignore
  }

  const api = { TOPICS, topic, valuesOf, read, cfgOf, work, rulesOf, sheetHtml };
  root.Scoring = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var Scoring: typeof ScoringLib;
