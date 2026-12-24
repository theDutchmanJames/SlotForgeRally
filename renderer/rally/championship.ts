// Championships of rallies (ENGINE-SPEC §8): the points of a round (driver places with the best car, power stage bonus) and the season standings (best N
// rounds, drop rules, ties, juniors, teams). Pure: worked out from the rounds each time it is asked for; nothing is stored.
// round(event, runs, cfg) gives what every driver scored; standings(championship, rounds, cfg) adds the rounds up. A round of before can be given as
// plain scores.
// Choices where the spec is silent:
// - The power stage bonus looks at the car that scored the place (the driver's best car). A driver who is not classified can still earn it; an excluded
//   or withdrawn one cannot.
// - A round a driver was not in is 'na' and does not count as a result, so it is not one of the dropped ones.
// - Teams: the same best N rounds and drop rules as the drivers. A team's place in a round (for wins and seconds) is by its points of that round.
// - A table of juniors, of another tag, or of a team with points per class: the points of a driver's classes in a round are added, and his place is his
//   best one. A driver is in the table of a tag as soon as one of his entries of the season has it.
// - "Best last result" between more than two drivers: the one who beats most of the others goes first.
const RallyChampLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const Ev: typeof RallyEvent = typeof module !== 'undefined' ? require!('./event.js') : root.RallyEvent;
  const St: typeof RallyStandings = typeof module !== 'undefined' ? require!('./standings.js') : root.RallyStandings;
  const Ruling: typeof RallyRuling = typeof module !== 'undefined' ? require!('./ruling.js') : root.RallyRuling;
  type Cfg = SF.RallyCfg;
  type Score = SF.RallyRoundScore;
  type Cell = SF.RallySeasonCell;
  type Row = SF.RallySeasonRow;
  const round2 = (n: number) => Math.round(n * 100) / 100;

  // a driver of the championship in this round (an empty roster: everybody is)
  const isGuest = (champ: Pick<SF.RallyChampionship, 'roster'> | null, driverId: string, n: number) =>
    !!champ?.roster.length && !champ.roster.some(r => r.driverId === driverId && r.from <= n);

  // ---- which rules, which round ----
  /**
   * The settings a round is worked out with: a rally is driven by its own rules (max time, what a DNF counts, the game systems ...), and gives the points
   * and has the power stage of the championship. The tables of the season go by the championship's settings alone.
   */
  const roundCfg = (own: Cfg, season: Pick<Cfg, 'champ' | 'powerStage'>): Cfg => ({ ...own, champ: season.champ, powerStage: season.powerStage }); // prettier-ignore
  /**
   * The round this rally is now. The rally keeps the number it had when it started; the rounds of the championship can have moved since, or this one was
   * taken out, or its place was given to another rally (null: it is no round any more).
   */
  function roundNo(champ: Pick<SF.RallyChampionship, 'rounds'>, event: Pick<SF.RallyEvent, 'id' | 'championship'>): number | null {
    const at = event.championship;
    if (!at) return null;
    const own = champ.rounds.find(r => !!r.eventId && r.eventId === event.id);
    if (own) return own.n;
    const there = champ.rounds.find(r => r.n === at.round);
    return there && !there.eventId ? there.n : null;
  }

  // ---- one round (§8.1) ----
  function round(
    event: SF.RallyEvent,
    runs: readonly (SF.RallyResult | SF.RallyRunLike)[],
    cfg: Cfg,
    champ: Pick<SF.RallyChampionship, 'roster'> | null = null
  ): SF.RallyRound {
    const n = event.championship?.round ?? 0,
      c = cfg.champ,
      rs = St.results(event, runs, cfg),
      by = new Map(event.entries.map(e => [e.entryId, e]));
    const noGuests = c.guests === 'noPoints';
    // the best car of each driver, in the order of the standings (per class: of each driver in the class)
    const best = (classId: string | null) => {
      const seen = new Set<string>();
      return St.standings(event, rs, cfg, classId === null ? {} : { filter: { classId } }).rows.filter(r => {
        if (seen.has(r.driverId) || (noGuests && isGuest(champ, r.driverId, n))) return false;
        seen.add(r.driverId);
        return true;
      });
    };
    const psStage = event.powerStage ?? event.stages[event.stages.length - 1]?.stage;
    const psOn = cfg.powerStage.on && psStage !== undefined;
    // (a car that started on no stage scores nothing: it has no place, and the places after it close up)
    const drove = (id: string) => rs.some(r => r.entryId === id && r.status !== null && r.status !== 'DNS');
    const enough = (id: string) =>
      rs.filter(r => r.entryId === id && (r.status === 'ok' || (r.status === 'MT' && r.reason !== 'missed'))).length >= c.minStages;
    // the bonus of the fastest drivers on the power stage: equal times share the higher one, the next is skipped
    const bonusOf = (rows: readonly SF.RallyStandingRow[]) => {
      const out = new Map<string, number>();
      if (!psOn) return out;
      const time = new Map(
        St.stageResults(event, rs, cfg, psStage)
          .filter(r => r.status === 'ok' && r.us !== null)
          .map(r => [r.entryId, r.us!])
      );
      const list = rows
        .filter(r => time.has(r.entryId) && r.status !== 'WD' && r.status !== 'EXC' && enough(r.entryId))
        .sort((a, b) => time.get(a.entryId)! - time.get(b.entryId)!);
      St.places(list, (a, b) => time.get(a.entryId) === time.get(b.entryId)).forEach((p, i) => {
        const pts = cfg.powerStage.points[p - 1] || 0;
        if (pts) out.set(list[i].entryId, pts);
      });
      return out;
    };
    const scoresOf = (rows: readonly SF.RallyStandingRow[], bonus: Map<string, number>, classId: string | null): Score[] => {
      const placed = rows.filter(r => r.status === 'ok' && r.pos !== null && drove(r.entryId)),
        places = St.places(placed, (a, b) => a.pos === b.pos),
        // (who started and is not classified: nothing, a fixed number, or the points of the place after the last one)
        unplaced = c.nonClassified === 'fixed' ? c.nonClassifiedPts : c.nonClassified === 'nextPlace' ? c.points[placed.length] || 0 : 0;
      return rows.map(r => {
        const at = placed.indexOf(r),
          place = at < 0 ? null : places[at],
          tags = by.get(r.entryId)?.tags || [],
          others = tags.filter(t => t !== 'junior');
        const score: Score = {
          driverId: r.driverId,
          entryId: r.entryId,
          classId: classId ?? r.classId,
          place,
          pts: !enough(r.entryId)
            ? 0
            : place !== null
              ? c.points[place - 1] || 0
              : r.status === 'WD' || r.status === 'EXC' || !drove(r.entryId)
                ? 0
                : unplaced,
          ps: bonus.get(r.entryId) || 0,
          ...(r.status === 'EXC' ? { excluded: true } : {}),
          ...(tags.includes('junior') ? { junior: true } : {}),
          ...(others.length ? { tags: others } : {})
        };
        // (the points of a rule plugin, on top of the place's)
        const rules = c.plugin && r.status !== 'WD' ? Ruling.points(event, rs, cfg, score, { totalUs: r.totalUs, entries: rows.length, perClass: classId !== null }) : []; // prettier-ignore
        // (and what the Director gave him)
        rules.push(...Ruling.given(event, score, classId !== null));
        return rules.length ? { ...score, pts: round2(score.pts + rules.reduce((n, x) => n + (x.removed ? 0 : x.pts), 0)), rules } : score;
      });
    };
    let scores: Score[];
    if (c.perClass) {
      const classes = event.classes.map(x => ({ id: x.id, rows: best(x.id) }));
      // (one bonus for the whole field: it goes to the car that drove it, in its own class)
      const whole = cfg.powerStage.perClass ? null : bonusOf(best(null));
      scores = classes.flatMap(x => scoresOf(x.rows, whole ?? bonusOf(x.rows), x.id));
    } else {
      const rows = best(null);
      let bonus = bonusOf(rows);
      if (cfg.powerStage.perClass) bonus = new Map(event.classes.flatMap(x => [...bonusOf(rows.filter(r => r.classId === x.id))]));
      scores = scoresOf(rows, bonus, null);
    }
    return { n, provisional: event.state !== 'final', ...(Ev.imaginary(event, rs) ? { simulated: true as const } : {}), scores };
  }

  // ---- the season (§8.2) ----
  // a rally with imaginary cars never counts for a real championship (only for a simulated one: the demo rally)
  const real = (champ: SF.RallyChampionship, rounds: readonly SF.RallyRound[]) =>
    champ.simulated ? rounds : rounds.filter(r => !r.simulated);
  // the lowest scores that do not count, the earlier round first when they are equal
  function drop(cells: Cell[], c: Cfg['champ'], lastRound: number): void {
    const scored = cells.filter(x => x.state === 'score' && !x.provisional),
      many = c.bestN > 0 ? scored.length - c.bestN : 0;
    if (many <= 0) return;
    scored
      .filter(x => !(c.drop.dsqCannotDrop && x.excluded) && !(c.drop.cannotDropLast && x.n === lastRound))
      .sort((a, b) => a.pts - b.pts || a.n - b.n)
      .slice(0, many)
      .forEach(x => {
        x.dropped = true;
      });
  }
  const counts = (x: Cell) => x.state === 'score' && !x.dropped && !x.provisional;

  // who was better in the latest round both drove (< 0: a)
  function lastBoth(a: Row, b: Row): number {
    for (let i = a.cells.length - 1; i >= 0; i--) {
      const x = a.cells[i],
        y = b.cells[i];
      if (x.state !== 'score' || y.state !== 'score' || x.provisional) continue;
      return (x.place ?? Infinity) === (y.place ?? Infinity) ? 0 : (x.place ?? Infinity) - (y.place ?? Infinity);
    }
    return 0;
  }
  // the places of the season: points, then the tie rules one by one; what is still equal shares the place
  function rank(rows: Row[], ties: Cfg['champ']['tieBreaks']): Row[] {
    const settle = (group: Row[], rule: number): Row[][] => {
      const item = ties[rule];
      if (group.length < 2 || !item || item === 'shared') {
        if (group.length > 1) group.forEach(r => (r.tie!.decidedBy = 'shared'));
        return [group];
      }
      const key = (r: Row) =>
        item === 'mostWins'
          ? -r.wins
          : item === 'mostSeconds'
            ? -r.seconds
            : -group.filter(x => x !== r && lastBoth(r, x) < 0).length + group.filter(x => x !== r && lastBoth(r, x) > 0).length;
      const keys = new Map(group.map(r => [r, key(r)])),
        parts = [...new Set(keys.values())].sort((a, b) => a - b).map(k => group.filter(r => keys.get(r) === k));
      return parts.flatMap(p => {
        if (parts.length > 1) p.forEach(r => (r.tie!.decidedBy = item));
        return settle(p, rule + 1);
      });
    };
    const totals = [...new Set(rows.map(r => r.total))].sort((a, b) => b - a),
      out: Row[] = [];
    for (const t of totals) {
      const group = rows.filter(r => r.total === t);
      if (group.length > 1) group.forEach(r => (r.tie = { with: group.filter(x => x !== r).map(x => x.id), decidedBy: 'shared' }));
      for (const part of settle(group, 0)) {
        const pos = out.length + 1;
        part.forEach(r => out.push(Object.assign(r, { pos, gap: round2(totals[0] - t) })));
      }
    }
    return out;
  }

  type Got = Pick<Score, 'pts' | 'ps' | 'place' | 'excluded'> | null;
  // the table of a season: `got` says what an entrant (a driver or a team) scored in a round, null when it was not in it
  function table(
    champ: SF.RallyChampionship,
    rounds: readonly SF.RallyRound[],
    cfg: Cfg,
    ids: string[],
    got: (id: string, r: SF.RallyRound) => Got,
    guest: (id: string) => boolean
  ): SF.RallySeason {
    const plan = champ.rounds.slice().sort((a, b) => a.n - b.n),
      last = plan[plan.length - 1]?.n ?? 0;
    const rows = ids.map((id): Row => {
      const cells = plan.map(({ n }): Cell => {
        const r = rounds.find(x => x.n === n),
          s = r ? got(id, r) : null;
        const state = !r ? 'open' : s ? 'score' : 'na';
        return {
          n,
          state,
          pts: s ? round2(s.pts + s.ps) : 0,
          ps: s?.ps ?? 0,
          place: s?.place ?? null,
          dropped: false,
          provisional: !!r?.provisional,
          excluded: !!s?.excluded
        };
      });
      drop(cells, cfg.champ, last);
      const on = cells.filter(counts);
      return {
        id,
        pos: 0,
        cells,
        total: round2(on.reduce((a, x) => a + x.pts, 0)),
        gap: 0,
        wins: on.filter(x => x.place === 1).length,
        seconds: on.filter(x => x.place === 2).length,
        tie: null,
        guest: guest(id)
      };
    });
    return {
      cols: plan.map(p => {
        const r = rounds.find(x => x.n === p.n);
        return { n: p.n, name: p.name, date: p.date, state: !r ? 'open' : r.provisional ? 'provisional' : 'final' };
      }),
      rows: rank(rows, cfg.champ.tieBreaks)
    };
  }

  // what a driver scored in his classes of one round, together
  const together = (l: readonly Score[]): NonNullable<Got> => {
    const places = l.flatMap(s => s.place ?? []);
    return {
      pts: l.reduce((a, s) => a + s.pts, 0),
      ps: l.reduce((a, s) => a + s.ps, 0),
      place: places.length ? Math.min(...places) : null,
      excluded: l.some(s => s.excluded)
    };
  };
  // The drivers' standings. opts.classId: one class (points per class); opts.junior: only the juniors, opts.tag: only
  // the drivers with this tag, on the same scores.
  function standings(
    champ: SF.RallyChampionship,
    all: readonly SF.RallyRound[],
    cfg: Cfg,
    opts: { classId?: string; junior?: boolean; tag?: string } = {}
  ): SF.RallySeason {
    const rounds = real(champ, all);
    const mine = (r: SF.RallyRound) => r.scores.filter(s => !opts.classId || s.classId === opts.classId);
    const known = new Map(champ.roster.map(r => [r.driverId, r]));
    const junior = (id: string) => !!known.get(id)?.junior || rounds.some(r => r.scores.some(s => s.driverId === id && s.junior));
    const tagged = (id: string, tag: string) =>
      tag === 'junior' ? junior(id) : rounds.some(r => r.scores.some(s => s.driverId === id && s.tags?.includes(tag)));
    const only = opts.junior ? 'junior' : opts.tag;
    const roster = champ.roster.filter(r => !opts.classId || !r.classId || r.classId === opts.classId).map(r => r.driverId);
    const guest = (id: string) => !!champ.roster.length && !known.has(id);
    const ids = [...new Set([...roster, ...rounds.flatMap(r => mine(r).map(s => s.driverId))])].filter(
      id => (!only || tagged(id, only)) && !(guest(id) && cfg.champ.guests === 'noPoints')
    );
    return table(
      champ,
      rounds,
      cfg,
      ids,
      (id, r) => {
        if (cfg.champ.guests === 'noPoints' && isGuest(champ, id, r.n)) return null;
        const l = mine(r).filter(s => s.driverId === id);
        return l.length > 1 && !opts.classId ? together(l) : l[0] || null;
      },
      guest
    );
  }

  // The teams (champ.teams): per round the scores of the team's best drivers added. Who is in a team: the roster says it, or the team itself (the Teams of
  // the Database); a driver of more than one team scores for each, and a team without a driver in the championship is not in the table.
  function teams(champ: SF.RallyChampionship, all: readonly SF.RallyRound[], cfg: Cfg): SF.RallySeason {
    const rounds = real(champ, all);
    const own = cfg.champ.teams.members === 'database',
      members = new Map((champ.teams || []).map(t => [t.id, new Set(t.drivers || [])])),
      drives = new Set([...champ.roster.map(r => r.driverId), ...rounds.flatMap(r => r.scores.map(s => s.driverId))]),
      inTeam = (id: string, driverId: string, n: number) =>
        own
          ? !!members.get(id)?.has(driverId) && !isGuest(champ, driverId, n)
          : champ.roster.some(x => x.driverId === driverId && x.teamId === id && x.from <= n);
    const ids = own
      ? [...members].filter(([, l]) => [...l].some(d => drives.has(d))).map(([id]) => id)
      : [...new Set([...(champ.teams || []).filter(t => !t.drivers).map(t => t.id), ...champ.roster.flatMap(r => r.teamId || [])])];
    const points = (id: string, r: SF.RallyRound): Omit<NonNullable<Got>, 'place'> | null => {
      // (with points per class a driver can have more than one score in a round: they are added first)
      const by = new Map<string, { pts: number; ps: number }>();
      for (const s of r.scores) {
        if (!inTeam(id, s.driverId, r.n)) continue;
        const d = by.get(s.driverId) || { pts: 0, ps: 0 };
        by.set(s.driverId, { pts: d.pts + s.pts, ps: d.ps + s.ps });
      }
      const best = [...by.values()].sort((a, b) => b.pts + b.ps - (a.pts + a.ps)).slice(0, cfg.champ.teams.best);
      return best.length ? { pts: best.reduce((a, x) => a + x.pts, 0), ps: best.reduce((a, x) => a + x.ps, 0) } : null;
    };
    return table(
      champ,
      rounds,
      cfg,
      ids,
      (id, r) => {
        const mine = points(id, r);
        if (!mine) return null;
        const sum = mine.pts + mine.ps,
          better = ids.filter(x => {
            const o = points(x, r);
            return o && o.pts + o.ps > sum;
          }).length;
        return { ...mine, place: better + 1 };
      },
      () => false
    );
  }

  // the heading of the table of a driver tag
  const tagLabel = (tag: string) =>
    ({ junior: 'Juniors', newcomer: 'Newcomers', veteran: 'Veterans' } as Record<string, string>)[tag] || tag.replace(/^./, c => c.toUpperCase()); // prettier-ignore
  // every table the rulebook asks for
  function tables(champ: SF.RallyChampionship, rounds: readonly SF.RallyRound[], cfg: Cfg, classIds: string[] = []) {
    return {
      drivers: cfg.champ.perClass ? null : standings(champ, rounds, cfg),
      classes: cfg.champ.perClass
        ? Object.fromEntries(
            (classIds.length ? classIds : cfg.entries.classes.map(c => c.id)).map(id => [
              id,
              standings(champ, rounds, cfg, { classId: id })
            ])
          )
        : null,
      juniors: cfg.champ.junior ? standings(champ, rounds, cfg, { junior: true }) : null,
      tags: cfg.champ.tagTables.map(tag => ({ tag, label: tagLabel(tag), season: standings(champ, rounds, cfg, { tag }) })),
      teams: cfg.champ.teams.on ? teams(champ, rounds, cfg) : null
    };
  }

  const api = { isGuest, roundCfg, roundNo, round, drop, standings, teams, tables, tagLabel };
  root.RallyChamp = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallyChamp: typeof RallyChampLib;
