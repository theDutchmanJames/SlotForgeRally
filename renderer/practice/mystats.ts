// The statistics of one driver (SlotForge Rally): every rally on this computer as he drove it, the figures over all of them, the kinds of stage that suit
// him, and a rival beside him stage by stage. The places and times come from the standings of the engine (rally/standings.ts); nothing is counted
// here a second time. Simulated rallies and practice are left out by the caller, which only hands in events. Pure: no page, no storage.
const MyStatsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const Ev: typeof RallyEventLib = node ? require!('../rally/event.js') : root.RallyEvent;
  const St: typeof RallyStandingsLib = node ? require!('../rally/standings.js') : root.RallyStandings;
  const Rules: typeof RallyRulebookLib = node ? require!('../rally/rulebook.js') : root.RallyRulebook;
  type Input = Pick<SF.RallyStandingsInput, 'event' | 'rulebook' | 'runs'>;
  type E = SF.MyEvent;

  /** a rally as this driver drove it; null: he was not in it, or has not run yet. With two cars the better placed one counts. */
  function eventOf(input: Input, driverId: string, nowWall?: number): E | null {
    const { event, runs } = input,
      mine = event.entries.filter(e => e.driverId === driverId && e.checkIn !== 'wd');
    if (!mine.length) return null;
    const cfg = Rules.resolve(input.rulebook, event.overrides).cfg,
      results = St.results(event, runs, cfg);
    if (Ev.imaginary(event, results)) return null;
    const       table = St.standings(event, results, cfg, nowWall === undefined ? {} : { nowWall }),
      row = table.rows.filter(r => mine.some(e => e.entryId === r.entryId)).sort((a, b) => (a.overallPos ?? 1e9) - (b.overallPos ?? 1e9) || b.done - a.done)[0]; // prettier-ignore
    if (!row || !results.some(r => r.entryId === row.entryId && r.status !== 'DNS')) return null;
    const per = event.stages.map(s => ({ s, rows: St.stageResults(event, results, cfg, s.stage) })),
      entry = mine.find(e => e.entryId === row.entryId)!,
      cls = event.classes.find(c => c.id === entry.classId);
    const stages = per.flatMap(({ s, rows: l }): SF.MyStage[] => {
      const r = l.find(x => x.entryId === entry.entryId);
      return r ? [{ stage: s.stage, stageId: s.id, name: s.name || '', ...(s.colour ? { colour: s.colour } : {}), type: s.type, surface: s.surface || '', us: r.us, status: r.status, pos: r.pos, classPos: r.classPos, gapUs: r.gapUs, carId: entry.carId, ...(St.canBest(r, cfg) ? {} : { noBest: true as const }) }] : []; // prettier-ignore
    });
    // (of a rival with two cars the first one counts)
    const others = new Map<string, E['others'][number]>();
    for (const e of event.entries) {
      if (e.driverId === driverId || !e.driverId || others.has(e.driverId)) continue;
      const list = per.flatMap(({ s, rows: l }) => {
        const r = l.find(x => x.entryId === e.entryId);
        return r ? [{ stageId: s.id, stage: s.stage, us: r.us, status: r.status }] : [];
      });
      if (list.length) others.set(e.driverId, { driverId: e.driverId, driverName: e.driverName || '', stages: list });
    }
    return { eventId: event.id, name: event.name, timing: { dp: cfg.timing.dp, display: cfg.timing.display, longTimes: cfg.timing.longTimes }, date: event.date || '', state: event.state, entryId: entry.entryId, carId: entry.carId || '', classId: entry.classId || '', className: cls?.name || '', pos: row.overallPos, classPos: row.classPos, label: row.label, totalUs: row.totalUs, gapUs: row.gapUs, after: stages.length, of: event.stages.length, stages, others: [...others.values()] }; // prettier-ignore
  }
  const oldFirst = (a: E, b: E) => a.date.localeCompare(b.date) || a.eventId.localeCompare(b.eventId);
  const isOver = (e: E) => e.state === 'final' || e.state === 'provisional';
  const mean = (l: readonly number[]) => (l.length ? Math.round(l.reduce((a, b) => a + b, 0) / l.length) : null);

  /** the figures over all rallies. Places count once a rally is over; stages count as soon as they were driven */
  function figures(events: readonly E[]) {
    const over = events.filter(isOver),
      stages = events.flatMap(e => e.stages).filter(s => s.status !== 'DNS'),
      gaps = over.filter(e => e.pos !== null && e.gapUs !== null).map(e => e.gapUs!);
    return {
      events: events.length,
      since: [...events].sort(oldFirst)[0]?.date || '',
      stages: stages.length,
      stageWins: stages.filter(s => s.pos === 1).length,
      classWins: over.filter(e => e.classPos === 1).length,
      wins: over.filter(e => e.pos === 1).length,
      podiums: over.filter(e => e.pos !== null && e.pos <= 3).length,
      gapUs: mean(gaps),
      maxTimes: stages.filter(s => s.status === 'MT').length
    };
  }
  /** the average gap to the stage winner per kind of stage, the best one first; a max time says nothing about pace and is left out */
  function suits(events: readonly E[]): { id: string; label: string; n: number; gapUs: number }[] {
    const LABEL: Record<string, string> = {
        lapLoop: 'Lap loop',
        longLoop: 'Long loop',
        crossover: 'Two lanes, crossover',
        pointToPoint: 'Point-to-point'
      },
      groups = new Map<string, number[]>(),
      put = (k: string, us: number) => groups.set(k, [...(groups.get(k) || []), us]);
    for (const s of events.flatMap(e => e.stages)) {
      if (s.status !== 'ok' || s.gapUs === null) continue;
      put('type:' + s.type, s.gapUs);
      if (s.surface) put('on:' + s.surface, s.gapUs);
    }
    return [...groups]
      .map(([id, l]) => {
        const k = id.slice(id.indexOf(':') + 1);
        return { id, label: id.startsWith('type:') ? LABEL[k] || k : 'On ' + k.toLowerCase(), n: l.length, gapUs: mean(l)! };
      })
      .sort((a, b) => a.gapUs - b.gapUs);
  }
  /** one line per stage this driver drove, over all rallies */
  function perStage(events: readonly E[]) {
    const out = new Map<string, SF.MyStage[]>();
    for (const s of [...events].sort(oldFirst).flatMap(e => e.stages)) out.set(s.stageId, [...(out.get(s.stageId) || []), s]);
    return [...out.values()].map(l => {
      const ok = l.filter(s => s.status === 'ok' && s.us !== null),
        best = ok.filter(s => !s.noBest),
        last = l[l.length - 1];
      return { ...last, n: l.length, bestUs: best.length ? Math.min(...best.map(s => s.us!)) : null, bestPos: ok.reduce<number | null>((b, s) => (s.pos !== null && (b === null || s.pos < b) ? s.pos : b), null), wins: ok.filter(s => s.pos === 1).length, avgGapUs: mean(ok.filter(s => s.gapUs !== null).map(s => s.gapUs!)) }; // prettier-ignore
    });
  }
  function perCar(events: readonly E[]) {
    const out = new Map<string, E[]>();
    for (const e of events) out.set(e.carId, [...(out.get(e.carId) || []), e]);
    return [...out].map(([carId, l]) => ({ carId, className: l[l.length - 1].className, ...figures(l) }));
  }

  // ---- a rival ----
  /** everybody he met, with the number of rallies together, the most first */
  function rivals(events: readonly E[]): { driverId: string; name: string; events: number }[] {
    const out = new Map<string, { driverId: string; name: string; events: number }>();
    for (const e of [...events].sort(oldFirst))
      for (const o of e.others)
        out.set(o.driverId, { driverId: o.driverId, name: o.driverName, events: (out.get(o.driverId)?.events || 0) + 1 });
    return [...out.values()].sort((a, b) => b.events - a.events || a.name.localeCompare(b.name));
  }
  interface Pair {
    stage: number;
    stageId: string;
    name: string;
    colour?: string;
    /** his and the rival's time: of that rally, or the average over the rallies together */
    us: number;
    otherUs: number;
    diffUs: number;
    n: number;
  }
  /** both on the same stages. A stage where one of them has no time of his own (a max time, not started) is no comparison and is left out. */
  function compare(events: readonly E[], rivalId: string) {
    const met = [...events].sort(oldFirst).flatMap(e => {
      const o = e.others.find(x => x.driverId === rivalId);
      if (!o) return [];
      const pairs = e.stages.flatMap((s): Pair[] => {
        const r = o.stages.find(x => x.stage === s.stage);
        if (s.status !== 'ok' || r?.status !== 'ok' || s.us === null || r.us === null) return [];
        return [{ stage: s.stage, stageId: s.stageId, name: s.name || '', ...(s.colour ? { colour: s.colour } : {}), us: s.us, otherUs: r.us, diffUs: s.us - r.us, n: 1 }]; // prettier-ignore
      });
      return [{ event: e, name: o.driverName, pairs }];
    });
    const all = met.flatMap(m => m.pairs),
      by = new Map<string, Pair[]>(),
      last = met[met.length - 1] || null;
    for (const p of all) by.set(p.stageId, [...(by.get(p.stageId) || []), p]);
    const average = [...by.values()].map((l): Pair => ({ ...l[l.length - 1], us: mean(l.map(p => p.us))!, otherUs: mean(l.map(p => p.otherUs))!, diffUs: mean(l.map(p => p.diffUs))!, n: l.length })); // prettier-ignore
    const sum = (l: readonly Pair[]) => ({ us: l.reduce((a, p) => a + p.us, 0), otherUs: l.reduce((a, p) => a + p.otherUs, 0), diffUs: l.reduce((a, p) => a + p.diffUs, 0) }); // prettier-ignore
    return { events: met.length, quicker: all.filter(p => p.diffUs < 0).length, slower: all.filter(p => p.diffUs > 0).length, last: last && { event: last.event, pairs: last.pairs, total: sum(last.pairs) }, all: average, name: last?.name || '' }; // prettier-ignore
  }

  /** the rival to begin with: of those he met most, the one whose times are nearest to his */
  function nearest(events: readonly E[]): string {
    const all = rivals(events),
      off = (id: string) => mean(compare(events, id).all.map(p => Math.abs(p.diffUs))) ?? Infinity;
    return all.filter(r => r.events === all[0].events).map(r => ({ id: r.driverId, off: off(r.driverId) })).sort((a, b) => a.off - b.off)[0]?.id || ''; // prettier-ignore
  }

  const api = { eventOf, oldFirst, isOver, figures, suits, perStage, perCar, rivals, compare, nearest };
  root.MyStats = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var MyStats: typeof MyStatsLib;
