// Rally crossings (SlotForge Rally): reads the raw crossings of one attempt in time order and gives each a verdict: what it was (departure, start, lap,
// split, finish) or why it does not count (a double pulse, a key press the sensor also saw, a ghost lap, a role the stage does not use ...). Nothing is
// thrown away and nothing depends on the order the crossings arrived in: every new crossing makes the whole list be read again. A keyboard crossing has
// the role 'next': it becomes the next timing point the stage expects. Pure: no page, no clock.
//
// The filters, in this order: blackout (same role and lane), keyboard merge, shortest lap, the stage's roles.
// A car that left before the green and is on the start line again sooner after it than any car can drive a lap (rc.freeUs) was put back: that crossing is its
// start ('startAgain'), not a lap. What a person says about it goes first (begin.early). The jump start itself stays what it was. Later than that it counts
// as a lap, but a car that was put back can also leave late: the run then has the flag 'lapAfterEarly' until a person says which of the two it was. From
// point to point no lap can be meant, and with the clock from the green it makes no difference: nothing is asked there. With the clock from the departure
// it does (the time runs from the green, or from that crossing): the flag 'againAfterEarly', and begin.early 'lap' then says that it was not its start.
// Lap stages, standing behind the line: the first crossing after the green is the departure, but when it comes so late that the car can have driven a lap
// by then (lateAfter), it may as well be that lap and the start beam missed the car. The run then has the flag 'lateStart' until a person says which of
// the two it was (begin.early); until then it counts as the departure.
// The other way round, a clock that started without the line (by hand, or on the green or the power with the car just past the line) and a car that stands
// behind it: its first crossing is the car leaving, not a lap. A lap loop drops it with its shortest lap; a long loop has none, and its first crossing would
// end the run at once. So that one crossing, sooner than any car can drive the lap (rc.firstLapUs), is a 'ghost' there; not after a split, which only a car
// that went round has passed.
// A run waits for its go (green, power on, the desk's start, or the first crossing after arm()); what is seen before that is 'beforeStart', except the
// departure of a standing car, which may be early (a jump start).
const RallyCrossingsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  type Crossing = SF.RallyCrossing;
  const isKey = (c: Crossing) => c.source === 'keyboard';
  const other = (lane: SF.RallyLane): SF.RallyLane => (lane === 1 ? 2 : 1);
  // From when on the first crossing after the green can be the end of a lap: the setting; else two thirds of the fastest lap seen on this stage (no car is
  // that much faster); else the shortest lap that its length allows.
  const lateAfter = (rc: SF.RallyRunCfg, lapUs?: number) =>
    rc.lateUs ?? (lapUs ? Math.max(rc.lateMinUs, Math.round((lapUs * 2) / 3)) : rc.freeUs);
  const splitNo = (role: string) => (role.startsWith('split') ? Number(role.slice(5)) : 0);

  // whether a stage uses a role at all
  function used(rc: SF.RallyRunCfg, role: string): boolean {
    const k = splitNo(role);
    if (k) return rc.kind !== 'crossover' && k <= rc.splits;
    return rc.kind === 'p2p' ? role === 'start' || role === 'finish' : role === 'lap';
  }

  function walk(raw: readonly Crossing[], rc: SF.RallyRunCfg, begin: SF.RallyBegin): SF.RallyWalk {
    const order = raw.map((c, i) => ({ c, i })).sort((a, b) => a.c.tUs - b.c.tUs || a.i - b.i);
    const verdicts: SF.RallyVerdict[] = raw.map(() => 'beforeStart');
    const flags = new Set<string>();
    const standing = rc.startType === 'standing' || rc.startType === 'power',
      go = standing ? (begin.goUs ?? null) : null,
      startRole = rc.kind === 'p2p' ? 'start' : 'lap',
      need = rc.kind === 'crossover' ? rc.laps * 2 : rc.laps;
    let startUs: number | null = standing
        ? rc.clockFrom === 'green'
          ? go
          : null
        : rc.startType === 'manual'
          ? (begin.manualUs ?? null)
          : null,
      startBy: SF.RallyStartBy | null = standing ? (rc.startType === 'power' ? 'power' : 'green') : startUs !== null ? 'manual' : null,
      departureUs: number | null = null,
      departed = !standing || !rc.behind,
      again = false, // the crossing after an early departure was judged
      finishUs: number | null = null,
      ended: SF.RallyWalk['ended'] = null,
      manual = false,
      lineUs: number | null = null, // the last time the car was seen on the line (or its start)
      unseen = false, // the clock started without the car on the line
      lastHardware: number | null = null,
      maxSplit = 0,
      seen = new Set<number>();
    const last = new Map<string, number>(), // the last counted crossing per role and lane
      marks: SF.RallyMark[] = []; // laps (crossover: half-laps) and splits in the order they happened
    let done = 0; // laps, or half-laps on a crossover
    const expectedLane = () => (rc.kind === 'crossover' ? (done % 2 ? rc.startLane : other(rc.startLane)) : undefined);

    // the next timing point, for a key press
    function expected(): SF.RallyRoleAt | null {
      if (ended) return null;
      if (startUs === null && !standing) return { role: startRole, ...(rc.kind === 'crossover' ? { lane: rc.startLane } : {}) };
      if (standing && go === null) return null;
      if (rc.splitsUsed && maxSplit < rc.splits) return { role: ('split' + (maxSplit + 1)) as SF.RallyRole };
      return rc.kind === 'p2p' ? { role: 'finish' } : { role: 'lap', ...(rc.kind === 'crossover' ? { lane: expectedLane() } : {}) };
    }
    const closeLap = () => {
      if (rc.splitsUsed && rc.kind !== 'crossover' && seen.size < rc.splits) flags.add('missingSplit');
      seen = new Set();
      maxSplit = 0;
    };

    function judge(c: Crossing, at: number): SF.RallyVerdict {
      const t = c.tUs,
        key = isKey(c);
      if (c.undone) return 'undone';
      if (c.late) return 'late';
      if (c.role === 'marshal') return 'marshal';
      let role: string = c.role,
        lane = rc.kind === 'crossover' ? c.lane : undefined;
      if (role === 'next') {
        const e = expected();
        if (!e) return ended ? 'afterEnd' : 'beforeStart';
        role = e.role;
        lane = e.lane;
      }
      if (rc.kind === 'crossover' && !lane) lane = departed ? expectedLane() : rc.startLane;
      const id = role + '|' + (lane ?? ''),
        before = last.get(id);
      // 1 a second pulse of the same sensor (a key press right after the sensor is not a pulse: it is merged)
      if (before !== undefined && t - before < rc.blackoutUs && !(key && before === lastHardware)) return 'debounced';
      // 2 a key press for a crossing the sensor saw as well
      if (key) {
        if (lastHardware !== null && t - lastHardware <= rc.mergeUs) return 'merged';
        for (let j = at + 1; j < order.length && order[j].c.tUs - t <= rc.mergeUs; j++) {
          const n = order[j].c;
          if (!isKey(n) && !n.late && n.role === role && (rc.kind !== 'crossover' || !n.lane || n.lane === lane)) return 'merged';
        }
      }
      if (!used(rc, role)) return 'unknownRole';
      const count = () => {
        last.set(id, t);
        if (!key) lastHardware = t;
      };
      if (ended || (begin.endUs !== undefined && t > begin.endUs)) return 'afterEnd';

      // ---- before the clock runs ----
      const isStart = role === startRole && (rc.kind !== 'crossover' || lane === rc.startLane);
      if (standing) {
        // the departure (never a key press); it can be early
        const late = rc.kind !== 'p2p' && go !== null && t - go >= lateAfter(rc, begin.lapUs);
        if (!departed && isStart && !key && !(late && begin.early === 'lap')) {
          departed = true;
          if (late && !begin.early) flags.add('lateStart');
          departureUs = lineUs = t;
          if (rc.clockFrom === 'departure' && go !== null) {
            startUs = Math.max(t, go);
            startBy = 'departure';
          }
          count();
          return 'departure';
        }
        if (go === null || t < go) return 'beforeStart';
        if (!again && isStart && departureUs !== null && departureUs < go && !done && !seen.size) {
          again = true;
          if (begin.early ? begin.early === 'start' : t - go < rc.freeUs) {
            lineUs = t;
            if (rc.clockFrom === 'departure') startUs = t;
            flags.add('startAfterEarly');
            count();
            return 'startAgain';
          }
          if (!begin.early && (rc.kind !== 'p2p' || rc.clockFrom === 'departure')) flags.add(rc.kind === 'p2p' ? 'againAfterEarly' : 'lapAfterEarly'); // prettier-ignore
        }
        if (startUs === null) {
          // (timed from the departure, but the car was never seen leaving: from the green)
          startUs = go;
          flags.add('noDeparture');
        }
        departed = true;
      } else if (startUs === null) {
        const first = isStart && (rc.startType === 'flying' ? begin.armUs === undefined || t >= begin.armUs : key);
        if (!first) {
          // (from point to point a beam further on cannot see a car that did not pass the start)
          if (rc.kind === 'p2p' && rc.startType === 'flying' && !key && role !== startRole && (begin.armUs === undefined || t >= begin.armUs)) flags.add('startMissed'); // prettier-ignore
          return 'beforeStart';
        }
        flags.delete('startMissed');
        startUs = lineUs = t;
        startBy = rc.startType === 'flying' ? 'crossing' : 'manual';
        if (key) manual = true;
        unseen = rc.startType === 'manual';
        count();
        return 'start';
      } else if (t < startUs) return 'beforeStart';
      if (lineUs === null) {
        lineUs = startUs;
        unseen = true;
      }

      // ---- the clock runs ----
      if (t - startUs > rc.maxUs) {
        ended = 'overTime';
        return 'overTime';
      }
      const k = splitNo(role);
      if (k) {
        if (seen.has(k)) {
          flags.add('duplicateSplit');
          return 'duplicate';
        }
        if (k < maxSplit) flags.add('order');
        marks.push({ kind: 'split', lap: done + 1, k, tUs: t, inOrder: k === 1 ? !seen.size : k === maxSplit + 1 && seen.has(k - 1) });
        seen.add(k);
        maxSplit = Math.max(maxSplit, k);
        count();
        return 'split';
      }
      if (role === 'start') return 'extra';
      if (role === 'finish') {
        closeLap();
        ended = 'finished';
        finishUs = t;
        if (key) manual = true;
        count();
        return 'finish';
      }
      // a lap line
      const since = t - lineUs;
      if (rc.kind === 'crossover') {
        const shortest = rc.minLapUs,
          want = expectedLane()!;
        if (lane === want) {
          if (since < rc.blackoutUs) return 'doubleTrigger';
          if (since < shortest / 2) return 'ghost';
        } else {
          // the wrong lane: a pulse of the lane next to it, or the beam of the other lane missed the car
          for (let j = at + 1; j < order.length && order[j].c.tUs - t < rc.blackoutUs; j++)
            if (!order[j].c.late && order[j].c.role === 'lap' && order[j].c.lane === want) return 'doubleTrigger';
          if (since < rc.blackoutUs) return 'doubleTrigger';
          if (since < shortest) return 'ghost';
          flags.add('beamMiss');
          done++;
          marks.push({ kind: 'lap', lap: done, tUs: null, lane: want, missed: true });
          if (done === need) {
            ended = 'finishMissed';
            flags.add('finishMissed');
            return 'afterEnd';
          }
        }
      } else if (since < rc.minLapUs || (unseen && !done && !seen.size && since < rc.firstLapUs)) return 'ghost';
      done++;
      marks.push({ kind: 'lap', lap: done, tUs: t, ...(lane ? { lane } : {}), ...(c.lost ? { lost: true as const } : {}) });
      lineUs = t;
      closeLap();
      if (key) manual = true;
      count();
      if (done === need) {
        ended = 'finished';
        finishUs = t;
        return 'finish';
      }
      return 'lap';
    }

    order.forEach(({ c, i }, at) => {
      const v = (verdicts[i] = judge(c, at));
      // (a beam further on saw a car that no start beam saw leave: a jump start would not have been seen either)
      if (standing && rc.behind && departureUs === null && !isKey(c) && ['lap', 'split', 'finish'].includes(v)) flags.add('noDeparture');
    });
    return {
      verdicts,
      startUs,
      startBy: startUs === null ? null : startBy,
      departureUs,
      finishUs,
      ended,
      manual,
      marks,
      flags: [...flags],
      expected: expected(),
      done
    };
  }

  // what a key press means now ('next' → the role the stage expects), null when it means nothing
  const nextRole = (raw: readonly Crossing[], rc: SF.RallyRunCfg, begin: SF.RallyBegin) => walk(raw, rc, begin).expected;

  const api = { used, walk, nextRole, lateAfter };
  root.RallyCrossings = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallyCrossings: typeof RallyCrossingsLib;
