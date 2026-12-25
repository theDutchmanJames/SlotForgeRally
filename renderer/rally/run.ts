// Rally run (SlotForge Rally): the timing of one attempt, always worked out from its raw crossings and the stage's settings, so it can be done again
// after a setting changed. derive() gives the start, laps, splits, finish and measured time; practice() the practice laps; points() and deltas() compare
// a run with the leader's at every split and lap line. Pure: no page, no clock.
//
// measuredUs: finish − start; max time: exactly the max time; not finished: none. A finish at exactly the max time is a finish.
// A crossover's laps are its double laps; its half-laps are in `halves` (lane = the beam that ended it, on = the lane it was driven on) and are split 1 of
// their double lap. A half-lap whose beam missed the car has no time.
const RallyRunLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const S: typeof RallyStageLib = node ? require!('./stage.js') : root.RallyStage;
  const C: typeof RallyCrossingsLib = node ? require!('./crossings.js') : root.RallyCrossings;

  const beginOf = (a: SF.RallyAttempt): SF.RallyBegin => {
    // after a stop by hand or a breakdown nothing counts any more (after max time a finish that was in time still can)
    const cut = a.cut && a.cut.why !== 'maxTime' ? a.cut.us : undefined,
      ends = [a.stopUs, cut].filter((v): v is number => v !== undefined);
    return {
      goUs: a.greenUs ?? a.powerUs,
      armUs: a.armUs,
      manualUs: a.manualUs,
      ...(a.lapUs ? { lapUs: a.lapUs } : {}),
      ...(a.early || a.startWas ? { early: a.early || a.startWas } : {}),
      ...(ends.length ? { endUs: Math.min(...ends) } : {})
    };
  };
  // (an attempt keeps the start and the splits it was driven with when its stage got another one, with another timing source: hall.setStage)
  const cfgOf = (a: SF.RallyAttempt, cfg: SF.RallyStageCfg): SF.RallyStageCfg =>
    a.startType === undefined && a.splits === undefined
      ? cfg
      : {
          ...cfg,
          stage: { ...cfg.stage, splits: a.splits ?? cfg.stage.splits },
          run: { ...cfg.run, startType: a.startType ?? cfg.run.startType }
        };
  const readRaw = (a: SF.RallyAttempt, cfg: SF.RallyStageCfg) => C.walk(a.raw, S.runCfg(cfgOf(a, cfg)), beginOf(a));

  function derive(a: SF.RallyAttempt, cfg: SF.RallyStageCfg): SF.RallyTiming {
    const rc = S.runCfg(cfgOf(a, cfg)),
      w = readRaw(a, cfg),
      go = rc.startType === 'standing' ? a.greenUs : rc.startType === 'power' ? a.powerUs : undefined,
      // (timed from the departure, but stopped before the car was ever seen: from the green)
      startUs = w.startUs ?? (a.stopUs !== undefined ? (go ?? null) : null),
      flags = [...w.flags, ...(a.flags || [])];
    let finishUs = w.finishUs,
      manual = w.manual;
    if (finishUs === null && a.stopUs !== undefined && startUs !== null && a.stopUs >= startUs) {
      finishUs = a.stopUs;
      if (!rc.finishByHand) manual = true;
    }
    // laps and splits
    const laps: SF.RallyLap[] = [],
      halves: SF.RallyHalf[] = [],
      splits: SF.RallySplit[] = [];
    let line: number | null = 0, // the previous lap line, µs from the start (null: its beam missed the car)
      halfLine: number | null = 0,
      point: number | null = 0; // the previous split or lap line
    if (startUs !== null)
      for (const m of w.marks) {
        const cum = m.tUs === null ? null : m.tUs - startUs;
        if (m.kind === 'split') {
          splits.push({ lap: m.lap, k: m.k!, cumUs: cum!, sectorUs: m.inOrder && point !== null ? cum! - point : null });
          point = cum;
        } else if (rc.kind === 'crossover') {
          const lap = Math.ceil(m.lap / 2),
            first = m.lap % 2 === 1,
            us = cum !== null && halfLine !== null ? cum - halfLine : null,
            on: SF.RallyLane = first ? rc.startLane : rc.startLane === 1 ? 2 : 1;
          halves.push({ n: m.lap, lap, lane: m.lane!, on, us, cumUs: cum, ...(m.missed ? { missed: true } : {}) });
          if (first) {
            if (cum !== null) splits.push({ lap, k: 1, cumUs: cum, sectorUs: us });
          } else {
            const both = halves[halves.length - 2];
            laps.push({
              n: lap,
              us: cum !== null && line !== null ? cum - line : null,
              cumUs: cum,
              ...(m.missed || both.missed ? { missed: true } : {})
            });
            line = cum;
          }
          halfLine = cum;
        } else {
          laps.push({ n: m.lap, us: line === null ? null : cum! - line, cumUs: cum, sectorUs: point === null ? null : cum! - point, ...(m.lost ? { lost: true as const } : {}) }); // prettier-ignore
          line = point = cum;
        }
      }
    // how it ended
    let end: SF.RallyTiming['end'] = 'open';
    if (finishUs !== null && startUs !== null && finishUs - startUs <= rc.maxUs) end = 'finished';
    else {
      if (a.cut) end = a.cut.kind;
      else if (w.ended === 'overTime' || (finishUs !== null && startUs !== null)) end = rc.atMax;
      finishUs = null;
    }
    // (a flying start on a lap stage: the start beam that missed the car cannot be told from a car that still had to come; the run is then one lap short)
    if (end !== 'finished' && end !== 'open' && (!a.cut || a.cut.why === 'maxTime') && rc.startType === 'flying' && rc.kind !== 'p2p' && w.done === (rc.laps - 1) * (rc.kind === 'crossover' ? 2 : 1)) flags.push('lapShort'); // prettier-ignore
    const measuredUs = end === 'finished' ? finishUs! - startUs! : end === 'maxTime' ? rc.maxUs : null;
    return {
      startUs,
      startBy: w.startBy ?? (startUs === null ? null : 'green'),
      ...(w.departureUs !== null ? { departureUs: w.departureUs } : {}),
      ...(w.departureUs !== null && a.greenUs !== undefined ? { reactionUs: w.departureUs - a.greenUs } : {}),
      laps,
      halves,
      splits,
      ...(finishUs !== null ? { finishUs } : {}),
      ...(measuredUs !== null ? { measuredUs } : {}),
      ...(end === 'finished' && rc.kind === 'p2p' && point !== null && (!rc.splitsUsed || splits.length === rc.splits)
        ? { finishSectorUs: measuredUs! - point }
        : {}),
      end,
      manual: manual && end === 'finished',
      flags: [...new Set(flags)],
      expected: end === 'open' ? w.expected : null
    };
  }
  // the raw crossings with what became of each (for the run detail and the stage test)
  const verdicts = (a: SF.RallyAttempt, cfg: SF.RallyStageCfg): SF.RallyCrossing[] => {
    const w = readRaw(a, cfg);
    return a.raw.map((c, i) => ({ ...c, verdict: w.verdicts[i] }));
  };

  // practice: laps from the first crossing on (point-to-point: each start → finish is one), as many as the rulebook says, with no max time
  function practice(a: SF.RallyAttempt, cfg: SF.RallyStageCfg): SF.RallyPractice {
    const rc = S.runCfg(cfg),
      want = cfg.run.practice.mode === 'laps' ? cfg.run.practice.laps : 0,
      free: SF.RallyRunCfg = { ...rc, startType: 'flying', behind: false, maxUs: Infinity, laps: want || 9999 },
      laps: SF.RallyLap[] = [];
    let startUs: number | null = null,
      inRun = false;
    if (rc.kind !== 'p2p') {
      const w = C.walk(a.raw, free, { armUs: a.armUs }),
        step = rc.kind === 'crossover' ? 2 : 1;
      startUs = w.startUs;
      inRun = startUs !== null;
      let prev: number | null = startUs;
      for (const m of w.marks)
        if (m.kind === 'lap' && m.lap % step === 0) {
          laps.push({
            n: m.lap / step,
            us: m.tUs !== null && prev !== null ? m.tUs - prev : null,
            cumUs: m.tUs === null ? null : m.tUs - startUs!
          });
          prev = m.tUs;
        }
    } else {
      // one run after the other: what follows a finish is the next run
      let rest = [...a.raw].sort((x, y) => x.tUs - y.tUs),
        from = a.armUs;
      for (;;) {
        const w = C.walk(rest, { ...free, laps: 1 }, { armUs: from });
        inRun = w.startUs !== null && w.finishUs === null;
        if (startUs === null || inRun) startUs = w.startUs ?? startUs;
        if (w.finishUs === null) break;
        laps.push({ n: laps.length + 1, us: w.finishUs - w.startUs!, cumUs: null });
        from = w.finishUs + 1;
        rest = rest.filter(c => c.tUs >= from!);
      }
    }
    return { startUs, laps, inRun, done: want > 0 && laps.length >= want };
  }

  // every point a run passed with its time from the start, in the order of the stage: 'L1S1', 'L1', … and 'F' for the finish
  function points(t: SF.RallyTiming): { key: string; cumUs: number }[] {
    const out = [
      ...t.splits.map(s => ({ key: `L${s.lap}S${s.k}`, cumUs: s.cumUs })),
      ...t.laps.filter(l => l.cumUs !== null).map(l => ({ key: `L${l.n}`, cumUs: l.cumUs! }))
    ].sort((a, b) => a.cumUs - b.cumUs);
    return t.end === 'finished' && t.measuredUs !== undefined
      ? [...out.filter(p => p.cumUs !== t.measuredUs), { key: 'F', cumUs: t.measuredUs }]
      : out;
  }
  // the difference with another run at every point both have a time for (+ = slower)
  function deltas(t: SF.RallyTiming, leader: SF.RallyTiming): { key: string; cumUs: number; deltaUs: number }[] {
    const with_ = new Map(points(leader).map(p => [p.key, p.cumUs]));
    return points(t)
      .filter(p => with_.has(p.key))
      .map(p => ({ ...p, deltaUs: p.cumUs - with_.get(p.key)! }));
  }
  // where a running car would finish, going by the leader's time and the last delta
  function projected(t: SF.RallyTiming, leader: SF.RallyTiming, leaderStageUs: number): number | null {
    const d = deltas(t, leader);
    return d.length ? leaderStageUs + d[d.length - 1].deltaUs : null;
  }

  // The question what the first crossing after the green was, for the desk, the run detail and the Director page of a phone: null when there is none.
  // early: the car had left before the green (its start again, or a lap); else it came late (a late start, or a lap). was: what a person said.
  // open: nobody said it yet, and it is a real question (after startAfterEarly the desk is sure enough: there it can only be said otherwise)
  function firstOf(a: SF.RallyAttempt, cfg: SF.RallyStageCfg): SF.RallyFirst | null {
    const go = a.greenUs ?? a.powerUs,
      flags = a.timing?.flags || [];
    if (a.kind !== 'timed' || !a.timing || go === undefined) return null;
    const rc = S.runCfg(cfgOf(a, cfg)),
      p2p = rc.kind === 'p2p';
    // (from point to point the answer only counts when the clock runs from the departure)
    if (p2p && rc.clockFrom !== 'departure') return null;
    const was = a.early || a.startWas || null;
    if (!was && !flags.some(f => f === 'lateStart' || f === 'lapAfterEarly' || f === 'againAfterEarly' || f === 'startAfterEarly'))
      return null;
    return { early: (a.timing.departureUs ?? go) < go, was, open: !was && !flags.includes('startAfterEarly'), ...(p2p ? { p2p } : {}) };
  }

  const api = { derive, verdicts, practice, points, deltas, projected, firstOf };
  root.RallyRun = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallyRun: typeof RallyRunLib;
