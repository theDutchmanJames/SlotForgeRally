// The results of a rally as the pages, the PDF, the CSV, the picture and the forum text read them (SlotForge Rally): one "book" per moment. Every number
// comes from the engine (standings, matrix, stage results, bests, awards, final check, championship); this only asks for it once, keeps it, and puts the
// words beside it. openSession() makes a stored rally readable (and correctable) the same way as the hall that is running. No page.
const ResultsBookLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const U: typeof RallyUnitsLib = node ? require!('../rally/units.js') : root.RallyUnits;
  const St: typeof RallyStandingsLib = node ? require!('../rally/standings.js') : root.RallyStandings;
  const Ch: typeof RallyChampLib = node ? require!('../rally/championship.js') : root.RallyChamp;
  const K: typeof RallyCorrectionsLib = node ? require!('../rally/corrections.js') : root.RallyCorrections;
  const Rot: typeof RallyRotationLib = node ? require!('../rally/rotation.js') : root.RallyRotation;
  const Ev: typeof RallyEventLib = node ? require!('../rally/event.js') : root.RallyEvent;
  const Hall: typeof RallyHallLib = node ? require!('../rally/hall.js') : root.RallyHall;
  const Run: typeof HallRunLib = node ? require!('../hall/hallrun.js') : root.HallRun;
  const T: typeof HallTextLib = node ? require!('../hall/halltext.js') : root.HallText;
  const Audit: typeof AuditTrailLib = node ? require!('../hall/audittrail.js') : root.AuditTrail;
  const Fs: typeof FirstStageLib = node ? require!('../firststage.js') : root.FirstStage;
  type Session = ReturnType<typeof HallRun.create>;
  type Scene = SF.HallScene;
  type Entry = SF.RallyEntry;
  type Filter = SF.RallyFilter;
  /** the championship a rally is a round of, with the rounds before it (the same shape as the rally frame asks for) */
  type Champ = ReturnType<NonNullable<SF.RallyFrameSource['championship']>>;
  interface Source {
    sc: Scene;
    audit: readonly SF.RallyAuditEntry[];
    runs: readonly SF.RallyRunRecord[];
    wall: number;
    championship?: Champ;
    /** the records of the Record Book this rally set (the storage says so) */
    newRecords?: readonly SF.RallyRecordRow[];
    /** the rule plugins on this computer (null or left out: not known) */
    plugins?: readonly { id: string }[] | null;
  }

  // ---- a stored rally, without a hall ----
  // Nothing runs: no sources, no clock that ticks the desks. What is changed goes through the same commands and the same storage as in Hall Control, but it
  // never leaves a checkpoint: that would be offered as "this rally was still open" at the next start.
  async function openSession(eventId: string, store: SF.HallStore, clock?: SF.HallClock): Promise<Session | null> {
    const snapshot = await store.loadEvent(eventId);
    if (!snapshot) return null;
    const time = clock || Run.clock({ wall: Date.now(), us: 1e6 }),
      hall = Hall.restore({ ...snapshot, wallAt0: time.wall() - time.nowUs() / 1000 }, time.nowUs()),
      quiet: SF.HallStore = { ...store, saveCheckpoint: async () => {}, clearCheckpoint: async () => {} },
      records = await store
        .records(hall.event(), hall.rulebook())
        .catch(e => (console.error('Results could not read the records:', e), {}));
    return Run.create({ hall, clock: time, store: quiet, records });
  }

  // ---- words ----
  const plural = T.plural;
  const list = (a: readonly (string | number)[]) =>
    a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}` : `${a[0] ?? ''}`;
  const TIE: Record<SF.RallyTieBreak, string> = {
    stage1: 'first stage time',
    lastStage: 'last stage time',
    bestStagePos: 'best stage position',
    powerStage: 'power stage time',
    shared: 'shared place'
  };
  // the system of an effect: its letter in a cell and its word
  const SYSTEM: Record<string, [string, string]> = {
    tyres: ['T', 'Tyres (wrong compound, wear, puncture)'],
    fuel: ['F', 'Fuel load'],
    damage: ['D', 'Damage'],
    weather: ['W', 'Weather'],
    service: ['S', 'Service']
  };
  const REASON: Record<string, string> = {
    breakdown: 'breakdown',
    missed: 'missed as a late entry',
    maxTime: 'not finished in time',
    noShow: 'did not start',
    fuel: 'ran out of fuel',
    plugin: 'by the rules of a plugin'
  };

  function make(src: Source) {
    const { sc } = src,
      { event, cfg, results } = sc,
      how = cfg.timing,
      kept = new Map<string, unknown>();
    // (each part is worked out once per book)
    const once = <V>(key: string, f: () => V): V => {
      if (!kept.has(key)) kept.set(key, f());
      return kept.get(key) as V;
    };
    const key = (f: Filter = {}) => JSON.stringify([f.classId, f.groupId, f.tag, f.club, f.rtr]);
    const opts = (filter: Filter | undefined) => ({ filter, nowWall: src.wall });

    // ---- the engine's tables ----
    const standings = (f?: Filter) => (f ? once('st' + key(f), () => St.standings(event, results, cfg, opts(f))) : sc.standings);
    const matrix = (f?: Filter) => once('mx' + key(f), () => St.matrix(event, results, cfg, { ...opts(f), desks: sc.view.desks.map(d => ({ stage: d.stage, state: d.state, entryId: d.entryId })) })); // prettier-ignore
    const stageRows = (stage: number, f?: Filter) => (f ? once(`s${stage}${key(f)}`, () => St.stageResults(event, results, cfg, stage, { filter: f })) : sc.rows(stage)); // prettier-ignore
    const bests = () => once('bests', () => St.stageBests(event, results, cfg));
    const winners = () => once('winners', () => St.stageBests(event, results, cfg, true));
    const awards = () => once('awards', () => St.awards(event, results, cfg));
    const check = () => once('check', () => St.finalCheck(event, results, cfg, { nowWall: src.wall }));
    const resultOf = (entryId: string, stage: number) => results.find(r => r.entryId === entryId && r.stage === stage) || null;

    // ---- who and what ----
    const entry = (id: string | null | undefined) => sc.entry(id);
    const name = (id: string | null | undefined) => T.nameOf(sc.entry(id));
    const stageOf = (n: number) => event.stages.find(s => s.stage === n)!;
    const classOf = (id: string) => event.classes.find(c => c.id === id) || null;
    // (the event itself: with "final after the last run" the stamp can say it a moment before the rally is locked, or in a rally that was closed before that)
    const isFinal = event.state === 'final',
      imaginary = Ev.imaginary(event, results);
    const cars = event.entries.filter(e => e.checkIn !== 'notYet').length;
    const drivers = new Set(event.entries.filter(e => e.checkIn !== 'notYet').map(e => e.driverId)).size;
    const total = (us: number | null) => Fs.total(us, x => U.fmtTotal(x, how));
    /** what to say while nobody can have a place yet, else nothing */
    const notYet = Fs.ofScene(sc) ? `${Fs.eventWords(event)}.` : '';
    const time = (us: number | null | undefined) => U.fmtStage(us, how);
    const gap = (us: number | null | undefined) => U.fmtGap(us, how);
    const tieText = (row: SF.RallyStandingRow): string => {
      if (!row.tie) return '';
      const at = decidingStage(row.tie.decidedBy);
      return at ? `tie · S${at}` : row.tie.decidedBy === 'shared' ? 'tie · shared' : 'tie · best place';
    };
    function decidingStage(rule: SF.RallyTieBreak): number | null {
      const S = event.stages.map(s => s.stage);
      return rule === 'stage1' ? S[0] : rule === 'lastStage' ? S[S.length - 1] : rule === 'powerStage' ? (event.powerStage ?? S[S.length - 1]) : null; // prettier-ignore
    }
    // 'Total (3 stages)' while the groups have run different stages
    const partial = sc.standings.after < sc.standings.of;
    // 'Group C · ran stages 2, 4, 5 · ranked within the group'
    function blockText(b: SF.RallyBlock): string {
      const plan = b.groups.length === 1 && event.rotation ? event.rotation.cells.map(c => c[b.groups[0]]).filter((s): s is number => !!s && b.stages.includes(s)) : [], // prettier-ignore
        stages = plan.length === b.stages.length ? plan : b.stages;
      return `${b.groups.length > 1 ? 'Groups' : 'Group'} ${list(b.groups)} · ran ${stages.length === 1 ? 'stage' : 'stages'} ${stages.join(', ')} · ranked within the ${b.groups.length > 1 ? 'groups' : 'group'}`;
    }
    const sub = () =>
      `${notYet ? 'No stage is finished by everyone yet' : partial ? `After stage ${sc.standings.after} of ${sc.standings.of}` : `After all ${plural(event.stages.length, 'stage')}`} · ${sc.view.runsDone} of ${sc.view.runsDone + sc.view.runsLeft} runs`;
    // the penalties on the runs of a car that count (the engine's lines, as shown)
    const penaltyUs = (entryId: string) =>
      results.filter(r => r.entryId === entryId).reduce((n, r) => n + (r.penalties || []).filter(p => !p.removed && p.counted !== false).reduce((a, p) => a + U.q(p.us, how), 0), 0); // prettier-ignore

    // ---- effects of the game systems ----
    const systems = (['tyres', 'fuel', 'damage', 'weather', 'service'] as const).filter(
      s => cfg.game[s]?.mode && cfg.game[s].mode !== 'off'
    );
    // what a cell shows of them: the counted ones, and the ones on Show only (never added)
    const effectsOf = (r: SF.RallyResult | null) => ({
      counted: (r?.effects || []).filter(e => e.counted),
      shown: (r?.effects || []).filter(e => !e.counted)
    });
    const systemsText = () => {
      const by = (m: string) => systems.filter(s => cfg.game[s].mode === m);
      return [by('clock').length ? `${list(by('clock'))} on the clock` : '', by('show').length ? `${list(by('show'))} show only` : '', cfg.game.luck?.random ? `seed ${event.seed}` : ''] // prettier-ignore
        .filter(Boolean)
        .join(' · ')
        .replace(/^./, c => c.toUpperCase());
    };

    // ---- side notes of a stage result ----
    function noteOf(row: SF.RallyStageRow): string {
      const r = row.result,
        run = src.runs.find(x => x.runId === r.runId),
        c = run ? K.active(run) : [], // (a change that was undone, and put back, counts)
        typed = c.filter(x => x.kind === 'typeTime').pop(),
        out: string[] = [];
      if (row.marks.M) out.push([typed ? 'typed' : 'timed by hand', typed && T.hm(typed.wall), typed?.reason].filter(Boolean).join(' · '));
      if (row.marks.R) out.push('re-run' + (c.find(x => x.kind === 'void')?.reason ? ` · ${c.find(x => x.kind === 'void')!.reason}` : ''));
      if (row.marks.edited) out.push('time edited');
      if (row.status !== 'ok' && r.reason) out.push(REASON[r.reason] || r.reason);
      for (const p of r.penalties || [])
        out.push(`${p.source === 'plugin' ? p.label : p.label.toLowerCase()}${p.us ? ' ' + gap(p.us) : ''}${p.removed ? ' removed' : ''}`);
      if (!row.accepted) out.push('not accepted yet');
      return out.join(' · ');
    }

    // ---- the Director's final check ----
    interface CheckRow {
      id: string;
      level: SF.RallyCheckLine['level'];
      title: string;
      text: string;
      count: number | string;
      go?: 'matrix' | 'audit' | 'ties';
      runIds: string[];
    }
    const car = (r: { entryId: string; stage: number }) => `car ${entry(r.entryId)?.no ?? '?'} on Stage ${r.stage}`;
    const few = (a: string[], most = 6) =>
      a.length > most ? `${a.slice(0, most).join(' · ')} and ${a.length - most} more` : a.join(' · ');
    function checkRows(): CheckRow[] {
      const line = Object.fromEntries(check().map(l => [l.id, l])),
        has = results.filter(Rot.hasResult),
        of = (ids: readonly string[]) => ids.map(id => ({ entryId: id.slice(0, id.lastIndexOf('@')), stage: Number(id.slice(id.lastIndexOf('@') + 1)) })), // prettier-ignore
        worst = (...l: SF.RallyCheckLine[]) => (['block', 'look', 'ok'] as const).find(x => l.some(y => y?.level === x)) || 'ok',
        rows: CheckRow[] = [];
      const { noResult, unaccepted, protests, penalties, protestWindow, scrutineering, manual, changes, ties, maxTimes } = line;
      rows.push({ id: 'noResult', level: noResult.level, title: noResult.count ? 'Runs without a time' : 'Every run has a time', text: noResult.count ? `${sc.view.runsDone} of ${sc.view.runsDone + sc.view.runsLeft} runs · still to drive: ${few(of(noResult.runIds).map(car), 4)}` : noResult.text, count: noResult.count || '', go: 'matrix', runIds: noResult.runIds }); // prettier-ignore
      rows.push({ id: 'unaccepted', level: unaccepted.level, title: unaccepted.count ? 'Runs not accepted yet' : 'Every run is accepted', text: unaccepted.count ? few(of(unaccepted.runIds).map(car)) : `All ${has.length} results were accepted at the desks.`, count: unaccepted.count || '', runIds: unaccepted.runIds }); // prettier-ignore
      rows.push({ id: 'protests', level: worst(protests, penalties, protestWindow), title: protests.count || penalties.count ? 'Open penalties or protests' : protestWindow.count ? 'The protest time is not over' : 'No open penalties or protests', text: [protests.count ? protests.text : '', penalties.count ? penalties.text : '', cfg.results.protestMin ? (protestWindow.count ? protestWindow.text : `Protest time ${cfg.results.protestMin} min · closed ${T.hm(protestEnd())}`) : 'No protest time in this rulebook'].filter(Boolean).join(' '), count: protests.count + penalties.count, runIds: protests.runIds }); // prettier-ignore
      const dns = has.filter(r => r.status === 'DNS').length,
        mt = has.filter(r => r.status === 'MT');
      rows.push({ id: 'maxTimes', level: maxTimes.level, title: maxTimes.count ? 'Max times and cars that did not start' : 'No max times', text: maxTimes.count ? `${plural(mt.length, 'max time')}${mt.length ? ` (${few(mt.map(r => car(r) + (r.reason ? `, ${REASON[r.reason] || r.reason}` : '')))})` : ''} · ${dns} DNS` : maxTimes.text, count: maxTimes.count || '', runIds: maxTimes.runIds }); // prettier-ignore
      rows.push({ id: 'manual', level: manual.level, title: 'Manual times', text: manual.count ? `${manual.count} timed by hand, marked (M): ${few(of(manual.runIds).map(car))}` : manual.text, count: manual.count, runIds: manual.runIds }); // prettier-ignore
      const again = has.filter(r => r.marks?.R);
      rows.push({ id: 'changes', level: changes.level, title: 'Re-runs and changes', text: changes.count ? `${changes.text}${again.length ? ` Run again: ${few(again.map(car))}; the old run is kept in the audit trail.` : ''}` : changes.text, count: changes.count, go: 'audit', runIds: changes.runIds }); // prettier-ignore
      if (scrutineering) {
        const failed = event.entries.filter(e => e.scrut.some(x => x.result === 'failed') && Ev.scrutState(e) === 'passed');
        rows.push({ id: 'scrutineering', level: scrutineering.level, title: 'Scrutineering', text: [scrutineering.text, ...failed.map(e => `Car ${e.no} failed at ${T.hm(e.scrut.find(x => x.result === 'failed')!.wall)} and passed its re-check at ${T.hm(e.scrut[e.scrut.length - 1].wall)}.`)].join(' '), count: scrutineering.count || '', runIds: [] }); // prettier-ignore
      } else rows.push({ id: 'scrutineering', level: 'ok', title: 'Scrutineering', text: 'Off for this event.', count: '', runIds: [] });
      rows.push({ id: 'ties', level: ties.level, title: ties.count ? `${plural(ties.count, 'tie')} decided by the rulebook` : 'No ties', text: ties.count ? `Rulebook: ${cfg.results.tieBreaks.map(b => TIE[b]).join(', then ')}. See below.` : 'Every total is different.', count: ties.count || '', go: ties.count ? 'ties' : undefined, runIds: [] }); // prettier-ignore
      const rules = [...new Map([cfg.penalties.plugin, champ()?.cfg.champ.plugin].filter(x => !!x).map(x => [x.id, x])).values()];
      if (rules.length) {
        const ruled = results.filter(r => r.penalties?.some(p => p.source === 'plugin' && !p.removed)),
          pts = champ()?.round.scores.filter(s => s.rules?.some(x => !x.removed && x.id.startsWith('plugin-points:'))).length || 0,
          gone = rules.filter(r => src.plugins && !src.plugins.some(p => p.id === r.id));
        rows.push({ id: 'plugins', level: gone.length ? 'look' : 'ok', title: 'Rules from a plugin', text: `${rules.map(r => `${r.name} ${r.version}`).join(' and ')}: ${plural(ruled.length, 'run')}${pts ? ` and the points of ${plural(pts, 'driver')}` : ''} changed, each with its reason.${gone.length ? ` ${gone.map(r => r.name).join(' and ')} is not on this computer any more. The results stay as they are: the rules are kept with the rally.` : ''}`, count: ruled.length || '', runIds: ruled.map(r => r.runId) }); // prettier-ignore
      }
      return rows;
    }
    const blocked = () => check().filter(l => l.level === 'block');
    const protestEnd = () => (event.provisionalAt === null ? null : event.provisionalAt + cfg.results.protestMin * 60000);

    // The Director's changes in the order they were made, each with the place it gave: the place without it (the change undone, everything worked out again)
    // and the place as it is. before null: it cannot be told (a re-run replaced the old run).
    const changeLines = () => src.audit.filter(a => Audit.isChange(a) && !a.undoneBy && a.action !== 'undo' && a.runId);
    const KIND: Record<string, string> = { typeTime: 'Time', editTime: 'Time', penalty: 'Penalty', bonus: 'Bonus', removePenalty: 'Penalty', void: 'Re-run', setStatus: 'Status', restore: 'Restored', recalculate: 'Timing', restart: 'Restart', dnf: 'DNF' }; // prettier-ignore
    const changesNow = () =>
      once('changes', () =>
        changeLines()
          .sort((a, b) => a.wall - b.wall)
          .map(a => {
            const now = sc.standings.rows.find(r => r.entryId === a.entryId)?.label || '',
              run = src.runs.find(r => r.runId === a.runId),
              undone = run && a.correctionId ? K.undoAll(src.runs as SF.RallyRunRecord[], run.runId, a.correctionId, { wall: src.wall, by: a.by }, stage => ({ cfg: sc.cfgOf(stage) })) : null; // prettier-ignore
            let before: string | null = null;
            if (undone && !('error' in undone) && undone[0].run.status !== null) {
              const without = src.runs.map(r => undone.find(d => d.run.runId === r.runId)?.run || r);
              before = St.standings(event, without, cfg).rows.find(r => r.entryId === a.entryId)?.label || null;
            }
            return { line: a, kind: KIND[a.action] || a.action, words: Audit.words(a, sc).replace(/^Car \d+ · /, ''), before, now };
          })
      );

    // Every tie: the cars with equal totals, in parts (the ones in a part share a place), and between two parts the rule that put one before the other.
    // rule, stage and diffUs are those of the first two parts ('shared': all of them share the place).
    type Cut = { rule: SF.RallyTieBreak; stage: number | null; diffUs: number | null };
    interface Tie extends Cut {
      totalUs: number;
      rows: SF.RallyStandingRow[];
      parts: SF.RallyStandingRow[][];
      cuts: Cut[];
    }
    // what a car has for a tie rule: numbers that are compared one after the other (the engine compares the same ones)
    function tieKey(r: SF.RallyStandingRow, rule: SF.RallyTieBreak, stages: readonly number[]): number[] {
      if (rule === 'bestStagePos') {
        const p = stages.map(s => stageRows(s).find(x => x.entryId === r.entryId)?.pos ?? Infinity),
          best = Math.min(Infinity, ...p);
        return [best, -p.filter(x => x === best).length];
      }
      const s = decidingStage(rule),
        x = s !== null && stages.includes(s) ? resultOf(r.entryId, s) : null;
      return [s === null || !stages.includes(s) ? 0 : x ? (St.counted(event, x, cfg).us ?? Infinity) : Infinity];
    }
    function cutOf(a: SF.RallyStandingRow, b: SF.RallyStandingRow): Cut {
      const stages = sc.standings.blocks.find(x => x.id === a.block)?.stages || [];
      for (const rule of cfg.results.tieBreaks) {
        if (rule === 'shared') break;
        const x = tieKey(a, rule, stages),
          y = tieKey(b, rule, stages);
        if (x.every((n, i) => n === y[i])) continue;
        const stage = decidingStage(rule);
        return { rule, stage, diffUs: stage !== null && Number.isFinite(x[0]) && Number.isFinite(y[0]) ? y[0] - x[0] : null };
      }
      return { rule: 'shared', stage: null, diffUs: null };
    }
    const ties = () =>
      once('ties', () => {
        const rows = sc.standings.rows.filter(r => r.tie),
          seen = new Set<string>(),
          out: Tie[] = [];
        for (const r of rows) {
          if (seen.has(r.entryId)) continue;
          const group = rows.filter(x => x === r || r.tie!.with.includes(x.entryId)),
            parts = [...new Set(group.map(x => x.pos))].map(pos => group.filter(x => x.pos === pos)),
            cuts = parts.slice(1).map((p, i) => cutOf(parts[i][0], p[0]));
          group.forEach(x => seen.add(x.entryId));
          out.push({ totalUs: r.totalUs, rows: parts.flat(), parts, cuts, ...(cuts[0] || { rule: 'shared', stage: null, diffUs: null }) });
        }
        return out;
      });

    // who won which stages (the purple cells of the matrix), the most first
    const stageWins = () =>
      once('wins', () =>
        matrix()
          .rows.map(r => ({ entryId: r.entryId, stages: r.cells.filter(c => c.stageWin).map(c => c.stage) }))
          .filter(x => x.stages.length)
          .sort((a, b) => b.stages.length - a.stages.length)
      );

    // ---- side awards in words ----
    function awardCards() {
      return awards().map(a => {
        const rule = cfg.awards.find(x => x.id === a.id),
          f = rule?.filter || {},
          first = a.winners[0],
          e = entry(first?.entryId),
          of = [f.tag ? Ch.tagLabel(f.tag) : '', f.club || '', f.rtr ? 'Cars marked "ready-to-run"' : '', f.classId ? classOf(f.classId)?.name || '' : '', f.surface ? `${f.surface} stages` : '', f.stage ? `Stage ${f.stage}` : ''].filter(Boolean).join(' · ') || 'All cars', // prettier-ignore
          words = { lowestTotal: 'lowest total', mostStageWins: 'most stage wins · a tie is shared', fastestStage: 'fastest stage time', fewestNotes: 'fewest marshal notes' }[a.rule]; // prettier-ignore
        const names = a.winners.map(w => name(w.entryId)).join(' · ');
        let who = '',
          fact = '';
        if (first && a.rule === 'mostStageWins') {
          who = `${a.winners.length > 1 ? 'Shared: ' : ''}${plural(first.count || 0, 'stage win')}${a.winners.length > 1 ? ' each' : ''}`;
          fact = a.winners.map(w => (w.stages || []).map(s => 'S' + s).join(' ')).join(' · ');
        } else if (first) {
          who = [`Car ${e?.no}`, e?.carName, first.pos && a.rule !== 'fastestStage' ? `P${first.pos} overall` : '']
            .filter(Boolean)
            .join(' · ');
          fact =
            a.rule === 'fastestStage'
              ? `${time(first.us)} on Stage ${first.stage} ${stageOf(first.stage!).name}`
              : a.rule === 'fewestNotes'
                ? `${plural(first.count || 0, 'marshal note')}`
                : `${total(first.us)}${a.second ? ` · ${gap(a.second.gapUs).replace('+', '')} ahead of ${name(a.second.entryId)}` : ''}`;
        }
        return { id: a.id, label: a.label, names, who, fact, rule: `${of} · ${words} · ${plural(a.cars, 'car')}`, winners: a.winners };
      });
    }

    // ---- the championship as it stands with this result ----
    // (a result that is not final yet is counted as if it were, and marked: event.state says it in the table)
    const champ = () =>
      once('champ', () => {
        const c = src.championship,
          n = roundNo;
        if (!c || n === null || (imaginary && !c.champ.simulated)) return null;
        const rules = c.cfg || cfg,
          at = { ...event, championship: { id: event.championship!.id, round: n } },
          round = { ...Ch.round(at, results, Ch.roundCfg(cfg, rules), c.champ), n, provisional: false },
          rounds = [...c.rounds.filter(r => r.n !== n), round],
          tables = Ch.tables(c.champ, rounds, rules, event.classes.map(x => x.id)); // prettier-ignore
        const names = new Map(event.entries.map(e => [e.driverId, T.nameOf(e)]));
        // (the other rounds with a result that is not final: their points are shown and not added, and every table, picture and file says so)
        const open = rounds.filter(r => r.provisional && (c.champ.simulated || !r.simulated) && c.champ.rounds.some(x => x.n === r.n)).map(r => r.n).sort((x, y) => x - y); // prettier-ignore
        const list = open
          .map(String)
          .join(', ')
          .replace(/, (\d+)$/, ' and $1');
        return {
          champ: c.champ,
          cfg: rules,
          n,
          round,
          open,
          openText: !open.length ? '' : open.length > 1 ? `Rounds ${list} are not final yet: their points are shown, and count when the results are published.` : `Round ${list} is not final yet: its points are shown, and count when its result is published.`, // prettier-ignore
          // (a driver has the car that scored tonight)
          carOf: (driverId: string) => entry(round.scores.find(s => s.driverId === driverId)?.entryId),
          name: (id: string) => c.names?.[id] || names.get(id) || c.champ.teams?.find(t => t.id === id)?.name || id,
          tables: [
            ...(tables.drivers ? [{ id: 'overall', label: 'Overall', season: tables.drivers }] : []),
            ...Object.entries(tables.classes || {}).map(([id, season]) => ({ id, label: classOf(id)?.name || id, season })),
            ...(tables.juniors ? [{ id: 'juniors', label: 'Juniors', season: tables.juniors }] : []),
            ...tables.tags.map(x => ({ id: 'tag:' + x.tag, label: x.label, season: x.season })),
            ...(tables.teams ? [{ id: 'teams', label: 'Teams', season: tables.teams }] : [])
          ]
        };
      });

    /** the round of the championship this rally is now (null: none, or no more; without the championship at hand: the one it started as) */
    const roundNo = src.championship ? Ch.roundNo(src.championship.champ, event) : (event.championship?.round ?? null);
    const published = () => src.audit.filter(a => a.action === 'publish').pop() || null;
    const unlocks = () => src.audit.filter(a => a.action === 'unlock');
    // a name for a file: 'Winter Stages – Club Night 3 – results (provisional)'
    const fileName = (what: string) =>
      `${event.name} – ${what}${isFinal ? '' : ' (provisional)'}`.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').slice(0, 120); // eslint-disable-line no-control-regex -- prettier-ignore

    return { ...src, event, cfg, how, results, standings, matrix, stageRows, bests, winners, awards, awardCards, check, checkRows, blocked, protestEnd, changes: changesNow, ties, listed: list, stageWins, champ, roundNo, published, unlocks, resultOf, entry, name, stageOf, classOf, isFinal, imaginary, partial, notYet, cars, drivers, total, time, gap, tieText, blockText, sub, penaltyUs, systems, systemsText, effectsOf, noteOf, fileName }; // prettier-ignore
  }
  const juniors = (event: SF.RallyEvent) => event.entries.some((e: Entry) => e.tags.includes('junior'));
  // the other driver tags of a rally
  const tags = (event: SF.RallyEvent) => [...new Set(event.entries.flatMap((e: Entry) => e.tags))].filter(t => t !== 'junior').sort();

  const api = { openSession, make, TIE, SYSTEM, REASON, list, juniors, tags, tagLabel: Ch.tagLabel };
  root.ResultsBook = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var ResultsBook: typeof ResultsBookLib;
