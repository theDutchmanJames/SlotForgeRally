// What practice knows (SlotForge Rally): where a ghost is on the stage and how far a car is from it, the sectors, the table of personal bests, how a best
// came down, the numbers of the charts and the check of a car before scrutineering. Times come from the rally engine and the storage; nothing here times
// anything. Pure: no page, no clock, no storage.
const PracticeFactsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const S: typeof RallyStageLib = node ? require!('../rally/stage.js') : root.RallyStage;
  const Rec: typeof RallyRecordsLib = node ? require!('../rallyrecords.js') : root.RallyRecords;
  const U: typeof RallyUnitsLib = node ? require!('../rally/units.js') : root.RallyUnits;
  const Rules: typeof RallyRulebookLib = node ? require!('../rally/rulebook.js') : root.RallyRulebook;
  type Row = SF.PracticeRow;
  type Points = readonly SF.PracticePoint[];
  type Spots = readonly SF.PracticeSpot[];
  type R = Record<string, any>; // any: a record of the database, read by its fields

  // ---- a stage, and what tells its runs apart ----
  // (as the storage has it: records and personal bests are kept per type, laps and start)
  const variantOf = (cfg: SF.RallyStageCfg) =>
    [
      cfg.stage.type + (cfg.stage.type === 'crossover' && cfg.stage.crossoverMode === 'parallel' ? '-parallel' : ''),
      cfg.stage.laps,
      cfg.run.startType === 'flying' ? 'flying' : 'standing'
    ].join('/');
  const lapOf = Rec.lapOf;
  /** a stage of the database; fit: what times it can decide its start (StageSources.apply) */
  function stageOf(record: R, n = 1, rulebook: unknown = null, fit: (s: SF.RallyStage) => SF.RallyStage = s => s): SF.PracticeStage {
    const stage = fit(Rec.stageOf(record, n)),
      cfg = S.cfgFor(stage, rulebook);
    return { id: stage.id, name: stage.name, record, stage: cfg.stage, cfg, variant: variantOf(cfg), lapM: lapOf(cfg.stage), names: Rec.splitNames(record) }; // prettier-ignore
  }
  /** whether a run was driven on the stage as it is now (a stage that got longer starts again) */
  const fits = (s: Pick<SF.PracticeStage, 'id' | 'variant' | 'lapM'>, r: { stageId: string; variant: string; lapM?: number | null }) =>
    r.stageId === s.id && r.variant === s.variant && (r.lapM === undefined || r.lapM === null || Math.abs(r.lapM - s.lapM) < 0.0015);

  // ---- the points of a run ----
  // Every point in the order of the stage. Nobody measured where a split beam stands, so a run that is known (the ghost) says where it is: at the pace of
  // that run. Without one they are spread evenly.
  function course(cfg: SF.RallyStageCfg, names: readonly string[] = [], known: Points | null = null): SF.PracticeSpot[] {
    const rc = S.runCfg(cfg),
      keys: [string, string][] = [];
    for (let lap = 1; lap <= rc.laps; lap++) {
      const of = rc.laps > 1 ? `Lap ${lap} · ` : '';
      if (rc.splitsUsed)
        for (let k = 1; k <= rc.splits; k++) keys.push([`L${lap}S${k}`, of + (names[k - 1] || (of ? 'split ' : 'Split ') + k)]);
      keys.push(lap === rc.laps ? ['F', 'Finish'] : ['L' + lap, 'Lap ' + lap]);
    }
    const by = new Map((known || []).map(p => [p.key, p.cumUs])),
      all = by.get('F') || 0;
    let before = 0;
    return keys.map(([key, label], i) => {
      const t = by.get(key),
        even = (i + 1) / keys.length,
        at = key === 'F' ? 1 : all && t !== undefined && t > before * all && t < all ? t / all : before + (1 - before) / (keys.length - i);
      before = key === 'F' ? 1 : all ? at : even;
      return { key, label, at: before };
    });
  }
  // where a run is at a moment (0 … 1): at its own average pace between two points
  function placeAt(spots: Spots, points: Points, us: number): number {
    if (us <= 0) return 0;
    let t0 = 0,
      x0 = 0;
    for (const s of spots) {
      const p = points.find(x => x.key === s.key);
      if (!p) continue;
      if (us < p.cumUs) return x0 + ((s.at - x0) * (us - t0)) / (p.cumUs - t0);
      t0 = p.cumUs;
      x0 = s.at;
    }
    return x0;
  }
  /** a car on its way and its ghost: the difference is measured at the points, and estimated in between */
  function chase(spots: Spots, ghost: Points, mine: Points, us: number, lengthM: number): SF.PracticeChase {
    const last = [...spots].reverse().find(s => mine.some(p => p.key === s.key)),
      shared = [...spots].reverse().find(s => mine.some(p => p.key === s.key) && ghost.some(p => p.key === s.key)),
      deltaUs = shared ? mine.find(p => p.key === shared.key)!.cumUs - ghost.find(p => p.key === shared.key)!.cumUs : null,
      from = last ? last.at : 0,
      next = spots.find(s => s.at > from)?.at ?? 1,
      done = mine.some(p => p.key === 'F'),
      ghostAt = placeAt(spots, ghost, us);
    // (a car is never drawn past a beam it has not passed)
    const meAt = done ? 1 : Math.max(from, Math.min(next, placeAt(spots, ghost, us - (deltaUs || 0))));
    return { deltaUs, key: shared?.key || null, ghostAt, meAt, gapM: Math.round((meAt - ghostAt) * lengthM * 100) / 100 };
  }
  /** the time of every sector (from the point before; null: a point is missing) */
  function sectors(spots: Spots, points: Points): (number | null)[] {
    let was: number | null = 0;
    return spots.map(s => {
      const t = points.find(p => p.key === s.key)?.cumUs ?? null,
        out = t !== null && was !== null ? t - was : null;
      was = t;
      return out;
    });
  }
  const usable = (runs: readonly Row[]) => runs.filter(r => r.counts && r.shownUs !== null);
  /** the quickest every sector was driven, and their sum: the ideal run */
  function bestSectors(spots: Spots, runs: readonly Row[]): { us: (number | null)[]; idealUs: number | null } {
    const all = usable(runs).map(r => sectors(spots, r.points || [])),
      us = spots.map((_, i) => all.reduce<number | null>((m, s) => (s[i] !== null && (m === null || s[i]! < m) ? s[i] : m), null));
    return { us, idealUs: us.length && us.every(x => x !== null) ? us.reduce<number>((n, x) => n + x!, 0) : null };
  }
  /** every point of a run beside the personal best and the stage record */
  function rows(
    spots: Spots,
    mine: Points,
    o: { pb?: Points | null; record?: Points | null; best?: readonly (number | null)[] } = {}
  ): SF.PracticeSpotRow[] {
    const at = (p: Points | null | undefined, key: string) => p?.find(x => x.key === key)?.cumUs ?? null,
      sec = sectors(spots, mine);
    return spots.map((s, i) => {
      const us = at(mine, s.key),
        pbUs = at(o.pb, s.key),
        recordUs = at(o.record, s.key),
        best = o.best?.[i] ?? null;
      return {
        key: s.key,
        label: s.label,
        us,
        sectorUs: sec[i],
        pbUs,
        recordUs,
        toPbUs: us !== null && pbUs !== null ? us - pbUs : null,
        toRecordUs: us !== null && recordUs !== null ? us - recordUs : null,
        bestSector: sec[i] !== null && best !== null && sec[i]! <= best
      };
    });
  }

  // ---- runs and personal bests ----
  /** a run that was marked as a bad one: it stays in the history, and is never a personal best */
  const isBad = (r: Pick<Row, 'context' | 'status'>) => r.context === 'practice' && r.status === 'EXC';
  const oldFirst = (a: Row, b: Row) => (a.wall ?? 0) - (b.wall ?? 0) || a.eventId.localeCompare(b.eventId) || a.runId.localeCompare(b.runId, 'en', { numeric: true }); // prettier-ignore
  /** the best run (the first of equal ones) */
  const bestOf = (runs: readonly Row[]): Row | null => usable(runs).sort((a, b) => a.shownUs! - b.shownUs! || oldFirst(a, b))[0] || null;
  /** every run that was a new personal best when it was driven, the newest first, with what it took off */
  function steps(runs: readonly Row[]): { run: Row; gainUs: number | null }[] {
    const out: { run: Row; gainUs: number | null }[] = [];
    for (const run of usable(runs).sort(oldFirst)) {
      const had = out[0];
      if (had && run.shownUs! >= had.run.shownUs!) continue;
      out.unshift({ run, gainUs: had ? run.shownUs! - had.run.shownUs! : null });
    }
    return out;
  }
  /** a run against the personal best of that moment (null: it was the first one with a time) */
  function toBestThen(runs: readonly Row[]): Map<Row, number | null> {
    const out = new Map<Row, number | null>();
    let best: number | null = null;
    for (const r of [...runs].sort(oldFirst)) {
      const us = r.counts ? r.shownUs : null;
      out.set(r, us === null || best === null ? null : us - best);
      if (us !== null && (best === null || us < best)) best = us;
    }
    return out;
  }
  /** the average of the last n runs with a time */
  function average(runs: readonly Row[], n = Infinity): number | null {
    const l = usable(runs).sort(oldFirst).slice(-n);
    return l.length ? Math.round(l.reduce((sum, r) => sum + r.shownUs!, 0) / l.length) : null;
  }
  const dayOf = (wall: number | null | undefined) => {
    const d = new Date(wall ?? 0);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  /** the number of every run on its day: 'run 9' */
  function numbers(runs: readonly Row[]): Map<Row, number> {
    const per = new Map<string, number>(),
      out = new Map<Row, number>();
    for (const r of [...runs].sort(oldFirst)) {
      const d = dayOf(r.wall),
        n = (per.get(d) || 0) + 1;
      per.set(d, n);
      out.set(r, n);
    }
    return out;
  }

  /** the table of personal bests: a stage per row, a car per column. context '' = events and practice together; gapTo: the stage record, or the one of the car's class */
  function table(o: {
    stages: readonly SF.PracticeStage[];
    bests: readonly SF.RallyBestRow[];
    records: readonly SF.RallyRecordRow[];
    driverId: string;
    context: SF.RallyContext | '';
    gapTo?: 'all' | 'class';
    classOf?: (carId: string) => string;
  }): SF.PracticeTableRow[] {
    return o.stages.map(s => {
      const recs = o.records.filter(r => r.current && fits(s, r)),
        record = recs.find(r => !r.classId) || null,
        cells: Record<string, SF.PracticeCell> = {};
      for (const b of o.bests) {
        if (b.driverId !== o.driverId || !fits(s, b) || (o.context && b.context !== o.context)) continue;
        if (cells[b.carId] && cells[b.carId].us <= b.us) continue;
        const to = o.gapTo === 'class' ? recs.find(r => r.classId && r.classId === o.classOf?.(b.carId)) || null : record;
        cells[b.carId] = { us: b.us, gapUs: to ? b.us - to.us : null, best: b, quickest: false, record: !!record && record.eventId === b.eventId && record.runId === b.runId }; // prettier-ignore
      }
      const quickest = Math.min(...Object.values(cells).map(c => c.us));
      for (const c of Object.values(cells)) c.quickest = c.us === quickest;
      return { stage: s.stage, cells, record };
    });
  }

  // ---- the numbers of the charts ----
  function spread(list: readonly number[]): SF.PracticeSpread | null {
    if (!list.length) return null;
    const l = [...list].sort((a, b) => a - b),
      q = (p: number) => {
        const i = (l.length - 1) * p,
          lo = Math.floor(i);
        return Math.round(l[lo] + (l[Math.min(l.length - 1, lo + 1)] - l[lo]) * (i - lo));
      };
    return { n: l.length, min: l[0], q1: q(0.25), median: q(0.5), q3: q(0.75), max: l[l.length - 1] };
  }
  /** the runs per setup, in the order the setups were first used */
  function bySetup(runs: readonly Row[]): { setup: string; runs: Row[]; first: number }[] {
    const out = new Map<string, Row[]>();
    for (const r of [...runs].sort(oldFirst)) {
      const l = out.get(r.setupName);
      if (l) l.push(r);
      else out.set(r.setupName, [r]);
    }
    return [...out].map(([setup, l]) => ({ setup, runs: l, first: l[0].wall ?? 0 }));
  }
  /** how often each time came up, per step of 0.10 s */
  function bins(list: readonly number[], stepUs = 100000): { fromUs: number; n: number }[] {
    if (!list.length) return [];
    // (a long tail would make the bars too thin to read: the steps get wider)
    const lo = Math.min(...list),
      hi = Math.max(...list);
    let step = stepUs;
    while ((hi - lo) / step > 24) step *= 2;
    const first = Math.floor(lo / step),
      out = Array.from({ length: Math.floor(hi / step) - first + 1 }, (_, i) => ({ fromUs: (first + i) * step, n: 0 }));
    for (const us of list) out[Math.floor(us / step) - first].n++;
    return out;
  }
  type Heat = 'best' | 'near' | 'mid' | 'far' | '';
  /** the sector times of the runs: the best one of each sector, within 0.05 s of it, 0.15 s or more off it */
  function heat(
    spots: Spots,
    runs: readonly Row[],
    best: readonly (number | null)[]
  ): { run: Row; cells: { us: number | null; tone: Heat }[] }[] {
    return runs.map(run => ({
      run,
      cells: sectors(spots, run.points || []).map((us, i) => {
        const off = us === null || best[i] === null ? null : us - best[i]!;
        return { us, tone: off === null ? '' : off <= 0 ? 'best' : off <= 50000 ? 'near' : off >= 150000 ? 'far' : 'mid' };
      })
    }));
  }
  /** the sector where the runs lose the most on the personal best; null: they lose nothing */
  function weakest(spots: Spots, runs: readonly Row[], pb: Points): { i: number; us: number } | null {
    const of = sectors(spots, pb),
      loss = spots.map((_, i) => {
        const l = usable(runs).map(r => sectors(spots, r.points || [])[i]).filter((x): x is number => x !== null); // prettier-ignore
        return l.length && of[i] !== null ? l.reduce((a, b) => a + b, 0) / l.length - of[i]! : -Infinity;
      }),
      i = loss.indexOf(Math.max(...loss));
    return i >= 0 && loss[i] > 0 ? { i, us: Math.round(loss[i]) } : null;
  }

  // ---- a file for a spreadsheet ----
  // (a text that a spreadsheet would take for a formula gets a quote mark in front)
  function csv(
    spots: Spots,
    runs: readonly Row[],
    o: { separator?: ',' | ';'; numberOf?: Map<Row, number>; all?: readonly Row[] } = {}
  ): string {
    // (all: every run there is, when the file has only some of them: the best of that moment can be one that is left out)
    const sep = o.separator || ',',
      cell = (v: unknown) => {
        const t = String(v ?? ''),
          safe = /^[=+\-@\t\r]/.test(t) && !/^-?[\d.,]+$/.test(t) ? "'" + t : t;
        return /["\r\n]/.test(safe) || safe.includes(sep) ? `"${safe.replaceAll('"', '""')}"` : safe;
      },
      sec = (us: number | null | undefined) => {
        const t = us === null || us === undefined ? '' : (us / 1e6).toFixed(3);
        return sep === ';' ? t.replace('.', ',') : t;
      },
      then = toBestThen(o.all || runs),
      STATUS: Record<string, string> = { ok: '', MT: 'max time', DNF: 'did not finish', DNS: 'did not start', EXC: 'excluded' };
    const head = ['Date', 'Time', 'Run', 'Kind', 'Stage', 'Driver', 'Car', 'Class', ...spots.map(s => s.label), 'To PB then', 'Result', 'Setup', 'Note'], // prettier-ignore
      lines = [...runs].sort(oldFirst).map(r => {
        const d = new Date(r.wall ?? 0);
        return [dayOf(r.wall), `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`, o.numberOf?.get(r) ?? '', r.context === 'practice' ? 'Practice' : r.eventName, r.stageName, r.driverName, r.carName, r.className, ...spots.map(s => (s.key === 'F' ? (r.shownUs !== null ? sec(r.shownUs) : '') : sec(r.points?.find(p => p.key === s.key)?.cumUs))), then.get(r) === null || !r.counts ? '' : sec(then.get(r)), isBad(r) ? 'bad run' : STATUS[r.status || ''] || '', r.setupName, r.conditions]; // prettier-ignore
      });
    return '\ufeff' + [head, ...lines].map(l => l.map(cell).join(sep)).join('\r\n') + '\r\n';
  }

  // ---- the setups of a car ----
  const SETUP_FIELDS: readonly (readonly [string, string, string])[] = [
    ['tyres', 'Rear tyres', 'Soft urethane 19 × 10'],
    ['front', 'Front tyres', 'Hard, trued 18.5'],
    ['gearing', 'Gearing', '9:27'],
    ['motor', 'Motor', 'Long-can 21k rpm'],
    ['weight', 'Added weight', '4 g, front'],
    ['guide', 'Guide and braid', 'Medium braid']
  ];
  /** the named setups on a car's record, complete */
  function setups(car: R | null | undefined): SF.CarSetup[] {
    const list = Array.isArray(car?.setups) ? car!.setups : [],
      t = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
    return list
      .filter((x: unknown): x is R => !!x && typeof x === 'object' && !!t((x as R).name))
      .map((x: R) => ({ id: t(x.id) || t(x.name), name: t(x.name), notes: t(x.notes, 2000), ...Object.fromEntries(SETUP_FIELDS.map(([k]) => [k, t(x[k])])), made: typeof x.made === 'number' && Number.isFinite(x.made) ? x.made : null, current: x.current === true })); // prettier-ignore
  }
  const currentSetup = (car: R | null | undefined): SF.CarSetup | null => setups(car).find(s => s.current) || null;
  /** the few words under a setup: 'soft rears · 9:27 · 4 g front lead' */
  const setupLine = (s: SF.CarSetup) => SETUP_FIELDS.map(([k]) => (s as unknown as Record<string, string>)[k]).filter(Boolean).slice(0, 4).join(' · '); // prettier-ignore
  // '9:27' → 3 (null: not a gearing)
  function ratio(text: string | undefined): number | null {
    const m = /^\s*(\d{1,3})\s*[:/]\s*(\d{1,3})\s*$/.exec(text || '');
    return m && Number(m[1]) ? Math.round((Number(m[2]) / Number(m[1])) * 100) / 100 : null;
  }

  // ---- before scrutineering ----
  type Check = { id: string; label: string; state: 'ok' | 'no' | 'ask'; text: string };
  /** what the car's own fields say about the checks of a rulebook: ok, not ok, or to be looked at by hand */
  function precheck(car: R, cls: R | null, cfg: SF.RallyCfg): Check[] {
    const c = Rec.carOf(car),
      out: Check[] = [],
      put = (id: string, label: string, ok: boolean | null, text: string) => void out.push({ id, label, state: ok === null ? 'ask' : ok ? 'ok' : 'no', text }); // prettier-ignore
    const engine = cls ? Rec.classOf(cls) : null,
      year = c.firstRallied as number | undefined,
      axle = c.rearAxleMm as number | undefined,
      yr = engine?.rules.find(r => r.field === 'firstRallied'),
      ax = engine?.rules.find(r => r.field === 'rearAxleMm');
    const inYear = (v: number) => (!yr ? true : Array.isArray(yr.value) ? v >= Number(yr.value[0]) && v <= Number(yr.value[1]) : yr.op.startsWith('<') ? v < Number(yr.value) + (yr.op === '<=' ? 1 : 0) : v >= Number(yr.value)); // prettier-ignore
    put('class', 'Class', !engine ? null : year === undefined ? (yr ? null : true) : inYear(year), engine ? `${engine.name}: ${year === undefined ? 'the year the car first rallied is not filled in' : 'first rallied ' + year}` : 'no class chosen'); // prettier-ignore
    const max = ax ? Number(ax.value) : null;
    if (max !== null) put('axle', 'Rear axle', axle === undefined ? null : axle <= max, `${axle === undefined ? 'not measured' : axle + ' mm'} (max ${max})`); // prettier-ignore
    const field = (key: string) => (car[key] === undefined || car[key] === null || car[key] === '' ? null : car[key] === 'yes' || car[key] === true); // prettier-ignore
    for (const i of cfg.control.checklist.filter(x => x.on && x.id !== 'class' && x.field !== 'rearAxleMm' && x.id !== 'axle')) {
      const v = /magnet/i.test(i.id + i.label) ? field('noMagnet') : /inline/i.test(i.id + i.label) ? field('motorInline') : null;
      put(i.id, i.label, v, v === null ? 'look at it on the car' : v ? 'as the car says' : 'not according to the car');
    }
    return out;
  }

  const api = { variantOf, lapOf, stageOf, fits, course, placeAt, chase, sectors, bestSectors, rows, isBad, usable, bestOf, steps, toBestThen, average, dayOf, numbers, oldFirst, table, spread, bySetup, bins, heat, weakest, csv, SETUP_FIELDS, setups, currentSetup, setupLine, ratio, precheck, unit: U.unit, resolve: Rules.resolve }; // prettier-ignore
  root.PracticeFacts = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var PracticeFacts: typeof PracticeFactsLib;
