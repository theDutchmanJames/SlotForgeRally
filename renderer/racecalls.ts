// The voice during a lap race: works out WHAT to announce. Pure: observe() is given the race now and returns the calls that just happened (new leader, fastest lap,
// flags...), each with the values its sentences can use ({driver}, {time}...); after the race the calls of the result and of the championship. Nothing here plays sound.
// The voice itself (the calls, the words, how a time is said) is in announcer.js and audiocalls.js, which know no race. This file goes with the lap race.
const RaceCallsLib = (function (root: any) {
  // any: the page's window or Node's globalThis: its modules are read by name
  const A: typeof Announcer = typeof module !== 'undefined' ? require!('./announcer.js') : root.Announcer;
  const AC: typeof AudioCalls = typeof module !== 'undefined' ? require!('./audiocalls.js') : root.AudioCalls;
  const WxT = typeof module !== 'undefined' ? require!('./weather.js') : root.Wx; // the names of the tyres
  const { ordinal, speakTime, speakGap, speakDiff, speakSpan, speakTarget } = A;

  // ---- the values of a call ----
  const on = (s: SF.AudioCallOptions | null | undefined, id: string) => !!(s?.calls?.[id] && s.calls[id].on !== false);
  const number = (n: any) => (Number.isFinite(n) ? Math.round(n * 10) / 10 : ''); // any: a figure that may be missing: Number.isFinite checks it before the arithmetic
  function raceValues(e: SF.Race, o: SF.AudioCallOptions = {}, ctx: SF.AudioValuesContext = {}) {
    const at = Number.isFinite(ctx.now) ? ctx.now : (e.endAt ?? e.pausedAt ?? e.t0),
      spent = at != null && e.elapsed ? e.elapsed(at) : null;
    return {
      race: o.raceName || '',
      session: o.sessionType || e.type || '',
      track: o.trackName || '',
      round: o.round ?? '',
      elapsed: span(spent),
      remaining: span(e.cfg?.duration > 0 ? Math.max(0, e.cfg.duration * 60000 - (spent || 0)) : null)
    };
  }
  const span = (ms: any) =>
    // any: a time that may be missing: Number.isFinite checks it before the comparison
    !Number.isFinite(ms) || ms < 0 ? '' : ms === 0 ? '0 seconds' : A.speakSpan(ms) || 'less than a second';
  function driverValues(e: any, c: SF.Car, o: SF.AudioCallOptions = {}, ctx: SF.AudioValuesContext = {}) {
    // any: the race (SF.RaceScreenEngine), which has fuelOf as unknown
    const E = typeof module !== 'undefined' ? require!('./engine.js') : root.RaceEngine,
      i = e.cars.indexOf(c),
      at = ctx.now ?? e.endAt ?? e.pausedAt ?? e.t0 ?? 0;
    const rows = ctx.audioRows || (e.standings ? e.standings() : []),
      pos = rows.findIndex((r: SF.RaceStanding) => r.car === c),
      g = (ctx.audioGaps || (e.gapInfo ? e.gapInfo() : []))[i] || {},
      next = rows[pos + 1]?.car,
      nextGap = next ? (ctx.audioGaps || e.gapInfo())[e.cars.indexOf(next)] : null;
    const laps = E.averageLaps(c),
      sorted = laps.slice().sort((a: number, b: number) => a - b),
      mid = Math.floor(sorted.length / 2),
      time = (ms?: unknown) => (Number.isFinite(ms) ? A.speakTime(ms as number, o.spokenDecimals) : '');
    const fuel = e.fuel?.on ? (e.fuelOf ? e.fuelOf(i, at) : c.fuel) : null,
      tank = e.tankOf ? e.tankOf(i) : e.fuel?.tank;
    const samples = (c.fuelSamples || [])
      .filter(
        x =>
          x &&
          x.used > 0 &&
          x.lap < c.laps.length &&
          !c.invalid?.includes(x.lap) &&
          !c.removed?.includes(x.lap) &&
          !c.bad?.[x.lap] &&
          !c.pitLaps?.includes(x.lap)
      )
      .slice(-Math.round(AC.numeric(o.fuelSamples, 5, 3, 20)));
    const range = samples.length >= 3 && fuel != null ? fuel / (samples.reduce((n: number, x) => n + x.used, 0) / samples.length) : null;
    const pen = (c.pending || []).reduce((n: number, p) => n + (p.kind === 'stopgo' ? p.seconds * 1000 : 0), 0);
    const limit = e.limitOf ? e.limitOf(c) : o.lapLimit,
      done = e.lapsOf ? e.lapsOf(c) : c.laps.length,
      tyres = e.tyrewear,
      W = typeof module !== 'undefined' ? require!('./tyrewear.js') : root.TyreWear;
    const tl = tyres ? W.left(e.tyrewear, c.tyre, e.wxState || 'dry', c.twLife, e.tyrewear.laneLen?.[c.lane] || 0) : null;
    const sets = e.twOf ? e.twOf(i, at)?.sets : null;
    const cr = e.classStandings?.().find((x: SF.RaceClassStanding) => x.car === c),
      M = typeof module !== 'undefined' ? require!('./multiclass.js') : root.MultiClass;
    return {
      classname: cr?.className || '',
      classposition: cr?.classPos ?? '',
      classpoints: cr?.classPoints ?? '',
      classgap: cr ? M.gapText(cr.classGap) : '',
      position: pos >= 0 ? A.ordinal(pos + 1) : '',
      lapscompleted: done,
      lapsremaining: limit > 0 ? Math.max(0, limit - done) : '',
      validlaps: laps.length,
      lastlap: time(c.laps.at(-1)),
      averagelap: time(laps.length ? laps.reduce((a: number, b: number) => a + b, 0) / laps.length : null),
      medianlap: time(sorted.length ? (sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2) : null),
      gapleader: pos === 0 ? 'leader' : Number.isFinite(g.lead) ? A.speakGap(g.lead) : '',
      gapbehind: Number.isFinite(nextGap?.ahead) ? A.speakGap(nextGap.ahead) : '',
      fuelpercent: fuel != null && tank > 0 ? number((fuel / tank) * 100) : '',
      fuellaps: range != null ? number(range) : '',
      tyrelife: tyres ? number(c.twLife) : '',
      tyrelaps: number(tl?.laps),
      tyresets: sets?.[c.tyre] ?? '',
      penaltyremaining: span(pen),
      pitstopnumber: (c.pits || []).length + (c.pit ? 1 : 0),
      pointstotal: c.points || 0
    };
  }
  function monitor(options: SF.AudioCallOptions = {}) {
    const cfg: Record<string, any> = { ...options, ...AC.cleanSettings(options) }, // any: the options, with the numeric settings cleaned over them (each read by name)
      enabled = (id: string) => on(options, id) || (options.ambient || []).includes(id);
    let cursor: any = null, // any: an index into the race's events, or null before the first look (the race is any here, so a number | null loses its narrowing)
      phase: string | null = null,
      hardware: { id: string; connected: boolean; name?: string } | null = null,
      classification: string | null = null;
    if (!AC.definitions.some(([id]) => enabled(id))) return () => {};
    const memory = new Map();
    return function (
      e: any, // any: the race (SF.RaceScreenEngine), which does not have multiclass
      ctx: { phase: string; now?: number; hardware?: { id: string; connected: boolean; name?: string } },
      ev: (id: string, v: Record<string, unknown>) => void,
      who: (c: SF.Car) => ReturnType<typeof driverValues>
    ) {
      const live = ['running', 'paused'].includes(ctx.phase),
        running = ctx.phase === 'running',
        review = ctx.phase === 'review';
      const emit = (id: string, v: Record<string, unknown>) => {
        if (enabled(id)) ev(id, v);
      };
      if (running && e.multiclass?.announcements && e.classStandings) {
        for (const x of e.classStandings().filter((x: SF.RaceClassStanding) => x.classPos === 1 && x.car.laps.length)) {
          const key = 'class:' + x.raceClass,
            old = memory.get(key),
            id = x.car.asTeam ? x.car.teamId : x.car.driverId || x.car.lane;
          if (old !== id) {
            memory.set(key, id);
            emit('classleader', { ...who(x.car), classname: x.className, classposition: 1 });
          }
        }
      }
      if (ctx.phase === 'countdown' && phase === 'paused') emit('restart', {});
      phase = ctx.phase;
      if (ctx.hardware) {
        const hw = ctx.hardware;
        if (hardware && hardware.id === hw.id && hardware.connected !== hw.connected && live) {
          emit(hw.connected ? 'hardwareback' : 'hardwarelost', { interface: hw.name });
        }
        hardware = { ...hw };
      }
      if (cursor == null) cursor = e.events.length;
      for (; cursor < e.events.length; cursor++) {
        const x = e.events[cursor],
          c = e.cars[x.car];
        if (!live && !review && !['finished', 'between'].includes(ctx.phase)) continue;
        if (!c) continue;
        const v = () => who(c);
        if (x.type === 'redlap') emit('redlap', { ...v(), lap: x.lap, reason: 'red flag' });
        if (x.type === 'reinstated') emit('reinstated', v());
        if (x.type === 'tyrenone') emit('tyreunavailable', { ...v(), requestedtyre: tyreName(e, x.asked || x.tyre) });
        if (x.type === 'tyrefresh' && x.asked && x.asked !== x.tyre)
          emit('tyrefallback', { ...v(), requestedtyre: tyreName(e, x.asked), tyre: tyreName(e, x.tyre) });
        if (x.type === 'mandatory' && !x.ok)
          emit('mandatorymissed', {
            ...v(),
            consequence: x.ms
              ? span(x.ms) + ' added'
              : x.points
                ? x.points + ' penalty points'
                : x.how === 'dq'
                  ? 'Disqualified'
                  : 'No additional penalty'
          });
        if (x.type === 'penalty' && x.delta > 0) {
          const pending = c.pending?.filter((p: SF.PendingPenalty) => p.ladderTier) || [],
            stop = pending.reduce((n: number, p: SF.PendingPenalty) => n + (p.seconds || 0), 0);
          emit('penaltyconsequence', {
            ...v(),
            pointsadded: x.delta,
            pointstotal: x.points,
            penaltytime: span(x.ms || 0),
            penaltylaps: x.laps || 0,
            requiredstop: stop ? span(stop * 1000) : '',
            consequence:
              [
                x.ms ? span(x.ms) + ' time penalty' : '',
                x.laps ? x.laps + ' lap deduction' : '',
                stop ? 'A ' + span(stop * 1000) + ' stop is required' : ''
              ]
                .filter(Boolean)
                .join('. ') || 'No additional consequence'
          });
        }
      }
      if (enabled('resultcorrected')) {
        const sign = e
          .standings()
          .map((r: SF.RaceStanding) => [
            r.car.driverId,
            r.pos,
            r.car.dq,
            e.lapsOf ? e.lapsOf(r.car) : r.car.laps.length,
            r.car.total,
            r.car.extraMs,
            r.car.points
          ]);
        const key = JSON.stringify(sign);
        if (review && classification !== null && key !== classification) emit('resultcorrected', {});
        classification = key;
      }
      e.cars.forEach((c: SF.Car, i: number) => {
        let m = memory.get(c);
        if (!m) {
          m = {
            laps: c.laps.length,
            invalid: new Set(c.invalid || []),
            low: false,
            short: false,
            mandatory: null,
            weather: null,
            automatic: 0,
            summaryAt: e.elapsed?.(ctx.now ?? e.t0) || 0
          };
          memory.set(c, m);
        }
        const v = () => who(c),
          invalid = new Set<number>(c.invalid || []);
        if (live || review) {
          invalid.forEach(n => {
            if (!m.invalid.has(n)) emit('lapinvalid', { ...v(), lap: n + 1 });
          });
          m.invalid.forEach((n: number) => {
            if (!invalid.has(n)) emit('laprestored', { ...v(), lap: n + 1 });
          });
        }
        m.invalid = invalid;
        const automatic = (c.pending || []).filter(p => p.ladderTier).reduce((n: number, p) => n + (p.seconds || 0), 0);
        if (live && m.automatic > 0 && automatic > m.automatic) emit('penaltyupgrade', { ...v(), requiredstop: span(automatic * 1000) });
        m.automatic = automatic;
        if (c.done && !c.retired && !c.dq && c.laps.length > m.laps) {
          const n = c.laps.length - 1;
          if (c.laps.length % cfg.summaryEvery === 0 && !c.bad?.[n] && !c.invalid?.includes(n) && !c.removed?.includes(n))
            emit('laptime', { ...v(), time: A.speakTime(c.laps[n], cfg.spokenDecimals), lap: n + 1, _time: c.laps[n] });
          m.laps = c.laps.length;
        }
        if (!running || c.done || c.retired || c.dq) return;
        const mand = e.mandOf?.(i);
        if (mand) {
          const ok = mand.ok ?? mand.met;
          if (m.mandatory === false && ok === true) emit('mandatorymet', v());
          m.mandatory = ok;
        }
        const due = c.wxDue;
        if (due && JSON.stringify(due) !== m.weather) {
          emit('weatherdue', {
            ...v(),
            tyre: tyreName(e, c.tyre),
            deadline: Math.max(0, (due.lap ?? (due as { at?: number }).at ?? c.laps.length) - c.laps.length)
          });
        }
        m.weather = JSON.stringify(due);
        const changed = c.laps.length > m.laps;
        if (changed) {
          const n = c.laps.length - 1,
            valid = !c.bad?.[n] && !c.invalid?.includes(n) && !c.removed?.includes(n),
            stats = v();
          if (valid) {
            if (c.laps.length % cfg.summaryEvery === 0)
              emit('laptime', { ...stats, time: A.speakTime(c.laps[n], cfg.spokenDecimals), lap: n + 1, _time: c.laps[n] });
            if (stats.fuellaps !== '') {
              const low = stats.fuellaps <= cfg.fuelRange;
              if (low && !m.low) emit('fuelrange', stats);
              m.low = low;
              const short = stats.lapsremaining !== '' && stats.fuellaps < stats.lapsremaining;
              if (short && !m.short) emit('fuelfinish', stats);
              m.short = short;
            }
          }
          if (options.summaryMode !== 'time' && c.laps.length % cfg.summaryEvery === 0) {
            emit('racesummary', stats);
            if (mand && !m.mandatory) {
              const left = Math.max(0, (mand.need ?? 0) - (c.twStops || 0));
              emit('mandatorydue', {
                ...stats,
                stopsremaining: left,
                requirement:
                  [
                    left ? left + ' mandatory stop' + (left === 1 ? '' : 's') + ' still required' : '',
                    mand.tyresOk === false ? 'use the required tyre compounds' : ''
                  ]
                    .filter(Boolean)
                    .join('; ') || 'mandatory requirements still outstanding'
              });
            }
          }
        }
        if (options.summaryMode === 'time' && e.elapsed && ctx.now != null) {
          const t = e.elapsed(ctx.now);
          if (t - m.summaryAt >= cfg.summarySeconds * 1000) {
            m.summaryAt = t;
            emit('racesummary', v());
          }
        }
        m.laps = c.laps.length;
      });
    };
  }
  const tyreName = (e: SF.Race, code: string) => {
    const W = typeof module !== 'undefined' ? require!('./weather.js') : root.Wx;
    return W.withTyres(e.cfg?.tyrewear?.tyres).tyreName(code);
  };
  function resultCalls(session: SF.Session & { multiclass?: SF.MultiClassProfile }, options: { spokenDecimals?: number } = {}) {
    const rivals = typeof module !== 'undefined' ? require!('./virtualrival.js') : root.VirtualRival;
    const rows = rivals ? rivals.savedStandings(session) : session.standings || [],
      winner = rows.find((r: SF.Standing) => r.pos === 1 && !r.dq && !r.retired),
      out: SF.AudioCallOut[] = [{ call: 'resultsfinal', vars: {} }];
    if (session.multiclass?.announcements)
      (session.classStandings || [])
        .filter((r: any) => r.classPos === 1 && !r.dq && !r.retired && r.laps > 0) // any: a class standings row: its laps (Num or null) are compared with 0, which the types forbid
        .forEach((r: SF.ClassStanding) =>
          out.push({
            call: 'classwinner',
            vars: { driver: r.driverName || r.teamName, classname: r.className, classposition: 1, classpoints: r.classPoints ?? '' },
            facts: { driverId: r.driverId || '', place: 1 }
          })
        );
    if (winner)
      out.push({
        call: 'finalwinner',
        vars: {
          driver: winner.driverName || winner.teamName || '',
          name: winner.driverName || '',
          team: winner.teamName || '',
          car: winner.carName || '',
          position: 'first',
          lapscompleted: winner.laps,
          pointstotal: winner.penaltyPoints ?? '',
          best: Number.isFinite(winner.best) ? A.speakTime(winner.best, options.spokenDecimals) : ''
        },
        facts: { driverId: winner.driverId || '', place: 1 }
      });
    return out;
  }
  function champCalls(view: any) {
    // any: ChampPts.awardView's result, whose shape depends on its state
    if (view.state !== 'race' || !view.awarded) return [];
    const out: SF.AudioCallOut[] = [],
      seen = new Set(),
      rows = (view.rows || []).flatMap((r: any) => (r.kind === 'team' ? [r, ...(r.members || [])] : [r])); // any: a row of the panel after a race: a team's row and its drivers' rows mixed
    rows
      .filter((r: any) => !r.guest && r.total != null && !r.noPoints && !r.short) // any: a row of the panel after a race: a team's row or a driver's
      .forEach((r: any) => {
        // any: a row of the panel after a race: a team's row or a driver's
        const key = (r.kind === 'team' ? 't:' : 'd:') + (r.driverId || r.teamId || r.name);
        if (seen.has(key)) return;
        seen.add(key);
        out.push({
          call: 'roundpoints',
          vars: {
            driver: r.name,
            name: r.name,
            round: view.round,
            roundpoints: r.round,
            championshippoints: r.total,
            championshipposition: A.ordinal(r.pos)
          },
          facts: { driverId: r.driverId || '', place: r.pos }
        });
      });
    const after = view.after?.drivers || [],
      before = view.before?.drivers || [],
      leaders = after.filter((r: SF.ChampDriverRow) => r.pos === 1),
      prior = before.filter((r: SF.ChampDriverRow) => r.pos === 1).map((r: SF.ChampDriverRow) => r.id);
    leaders.forEach((r: SF.ChampDriverRow) => {
      const vars = { driver: r.name, name: r.name, championshippoints: r.total, championshipposition: 'first' };
      if (!prior.includes(r.id)) out.push({ call: 'champleader', vars, facts: { driverId: r.id, place: 1 } });
      if (view.decided === view.total && view.total > 0) out.push({ call: 'champwinner', vars, facts: { driverId: r.id, place: 1 } });
    });
    return out;
  }

  // ---- what happened since the last look ----
  const condVars = (eng: SF.Race, state: string) =>
    eng.weather ? WxT.condSpeech(WxT.conditionsFor(eng.weather, state || 'dry', null, '')) : {}; // the conditions of a weather state of this race, as spoken
  const WEATHER_CALL: Record<string, string> = {
    cloudy: 'weathercloudy',
    wet: 'weatherwet',
    clearing: 'weatherclearing',
    dry: 'weatherdry'
  }; // the call for each state the weather becomes
  const lapsText = (n: number) => `${n} lap${n === 1 ? '' : 's'}`;
  // what is left of the tyres as it is spoken: "14 laps", or in a Distance Race "205 metres" ("205 feet" when the app counts in feet); nothing when it is not known
  function tyreLeft(eng: SF.Race, e: SF.RaceEvent) {
    const cfg = eng && eng.tyrewear;
    if (cfg && cfg.unit === 'distance') {
      if (e.dist === null || e.dist === undefined) return '';
      const n = e.dist;
      return `${n} ${cfg.disp === 'ft' ? (n === 1 ? 'foot' : 'feet') : n === 1 ? 'metre' : 'metres'}`;
    }
    return e.laps === null || e.laps === undefined ? '' : lapsText(e.laps);
  }
  // o: { driverBy: 'name' | 'nickname' | 'callsign', lapLimit: laps of a race by laps (0 = none), base: { personal: Map(driverId -> ms), track: ms },
  //      distances: [percent], lapsToGo: [laps left] (2 or more), minutesToGo: [minutes left], closeGap: seconds, battleLaps: laps, nearRecord: seconds (0 = no calls),
  //      noLapSeconds: seconds (0 = no calls), trackName }
  function create(o: SF.AnnouncerOptions = {}) {
    const whole = (v: unknown, lo: number) =>
      (Array.isArray(v) ? v : [])
        .map(Number)
        .filter(n => Number.isInteger(n) && n >= lo)
        .sort((a, b) => a - b);
    const lapsToGo = whole(o.lapsToGo, 2),
      minutesToGo = whole(o.minutesToGo, 1),
      trackName = String(o.trackName || ''),
      lapSound = o.lapSound === true; // (lapSound: a sound is wanted for every lap of every car; without it no lap event is made, so the calls of a race stay as they were)
    const nearRecord = Number(o.nearRecord) > 0 ? Math.min(5, Number(o.nearRecord)) : 0,
      noLap = Number(o.noLapSeconds) > 0 ? Math.min(600, Number(o.noLapSeconds)) : 0;
    const closeGap = Number(o.closeGap) > 0 ? Math.min(30, Number(o.closeGap)) : 0,
      battleLaps = Math.max(2, Math.min(20, Math.floor(Number(o.battleLaps)) || 3));
    const dists = (Array.isArray(o.distances) ? o.distances : [50])
        .map(Number)
        .filter((n: number) => n > 0 && n < 100)
        .sort((a: number, b: number) => a - b),
      by = (['name', 'nickname', 'callsign'] as (string | undefined)[]).includes(o.driverBy) ? o.driverBy : 'name',
      lapLimit = Number(o.lapLimit) || 0;
    const limitFor = (eng: SF.Race, c: SF.Car) => (eng && eng.distance && eng.limitOf ? eng.limitOf(c) : lapLimit); // the laps this car has to drive: in a Distance Race the laps of its lane, else the laps of the race (0: none)
    const base = o.base || {},
      best = {
        all: Infinity,
        by: new Map<string, number>(),
        personal: new Map<string, number>(base.personal || []),
        track: Number.isFinite(base.track) ? base.track! : Infinity
      };
    const S: SF.AnnouncerState = {
      phase: null,
      flag: '',
      leader: null,
      laps: [],
      pos: [],
      lastLapDone: false,
      distDone: [],
      ev: -1,
      low: [],
      finished: false,
      ready: false,
      togoDone: [],
      minDone: [],
      lastOther: [],
      lastCar: -1,
      down: [],
      near: [],
      half: [],
      stuck: [],
      tm: undefined
    };
    // the race that is looked at now (for the words every driver call has: the fuel and the gap to the car in front)
    const extraObserve = monitor(o),
      audioCfg = AC.cleanSettings(o);
    const cur: SF.AnnouncerLook = { eng: null, info: null, st: null };
    const gapMs = (c: SF.Car) => {
      // the gap to the car in front right now, in ms (null: nobody in front, or not known)
      const e = cur.eng,
        i = e ? e.cars.indexOf(c) : -1;
      if (i < 0 || typeof e!.gapInfo !== 'function') return null;
      if (!cur.info) cur.info = e!.gapInfo() || [];
      const g = cur.info[i];
      return g && g.ahead !== null && g.ahead !== undefined ? g.ahead : null;
    };
    const gapAhead = (c: SF.Car) => {
      const m = gapMs(c);
      return m === null ? '' : speakGap(m);
    };
    const placeOf = (c: SF.Car) => {
      // the position of a car in the race right now (1 = leader), null when not known
      const e = cur.eng;
      if (!e || typeof e.standings !== 'function') return null;
      if (!cur.st) cur.st = e.standings() || [];
      const i = cur.st.findIndex((x: SF.RaceStanding) => x.car === c);
      return i < 0 ? null : i + 1;
    };
    // what a sentence's conditions are checked against: the driver, his position, the lap time and the gap to the car in front (the words of the sentence do not carry them)
    const behindMs = (c: SF.Car) => {
      // the gap of the car right behind this one, in ms (null: nobody behind, or not known)
      const p = placeOf(c);
      if (p === null || !cur.st![p]) return null;
      return gapMs(cur.st![p].car);
    };
    const factsOf = (c: SF.Car | undefined, time?: number): SF.AnnouncerFacts => ({
      driverId: c && c.driverId !== undefined && c.driverId !== null ? c.driverId : '',
      place: c ? placeOf(c) : null,
      time: Number.isFinite(time) ? time! : null,
      gap: c ? gapMs(c) : null,
      behind: c ? behindMs(c) : null
    });
    // (2.4.0, "Commentary Booth") a name as the set says it: written as it sounds, or a recording (marked ⟦id⟧, played by sound.js)
    const saidName = (id: string | undefined, name: string) => {
      const n = o.names && id !== undefined && id !== null && id !== '' ? o.names[id] : null;
      if (n && n.file) return '⟦' + id + '⟧';
      return (n && String(n.say || '').trim()) || name;
    };
    const who = (c: SF.Car) => {
      const name = saidName(c.driverId, c.driverName || ''),
        nick = c.nickname || name,
        call = c.callsign || name;
      return {
        driver: by === 'nickname' ? nick : by === 'callsign' ? call : name,
        name,
        nickname: nick,
        callsign: call,
        team: c.teamName || '',
        car: c.carName || '',
        best: Number.isFinite(c.best) ? speakTime(c.best!, o.spokenDecimals) : '',
        ...driverValues(cur.eng, c, o, { ...cur.ctx, audioRows: cur.st || undefined, audioGaps: cur.info || undefined }),
        lane: Number.isInteger(c.lane) ? c.lane + 1 : '',
        points: c.points || 0,
        fuel: cur.eng && cur.eng.fuel && cur.eng.fuel.on && Number.isFinite(c.fuel) ? Math.round(c.fuel) : '',
        gapahead: gapAhead(c),
        _c: c
      };
    };

    // eng: the race engine; ctx: { phase: 'ready' | 'countdown' | 'running' | 'paused' | 'review' | 'finished'..., lights }
    function observe(
      eng: any, // any: the race (SF.Race), read through what the race type lacks or gives as unknown (systemOn, displayStandings, rivals, tankOf)
      ctx: SF.AnnouncerContext = {} as SF.AnnouncerContext
    ) {
      const WxT = (typeof module !== 'undefined' ? require!('./weather.js') : root.Wx).withTyres(eng.cfg?.tyrewear?.tyres);
      // every call can say the track, and in a heat-based race the heat (the number of the heat that is racing, or is next while the race waits between two heats)
      const hv =
        ctx.heat && ctx.heat.count > 0
          ? ctx.heat.final
            ? { heat: '', heats: '', final: ctx.heat.final }
            : { heat: ctx.heat.idx + 1, heats: ctx.heat.count, final: '' }
          : { heat: '', heats: '', final: '' }; // (a final has no heat number)
      cur.eng = eng;
      cur.ctx = ctx;
      cur.info = null;
      cur.st = null;
      const out: SF.AnnouncerOut[] = [],
        cars = eng.cars,
        ev = (call: string, vars: Record<string, unknown>) => {
          const { _c, _time, ...words } = vars || {};
          out.push({
            call,
            vars: {
              ...raceValues(eng, o, ctx),
              track: trackName,
              record: Number.isFinite(best.track) ? speakTime(best.track, o.spokenDecimals) : '',
              ...hv,
              ...words
            },
            facts: factsOf(_c as SF.Car | undefined, _time as number | undefined)
          });
        };
      const phase = ctx.phase;
      if (phase !== S.phase) {
        if (phase === 'running' && S.phase === 'countdown') {
          ev('lightsout', {});
          if (eng.weather && S.condFor !== eng) {
            S.condFor = eng;
            ev('weatherconditions', { weather: eng.wxState || 'dry', ...condVars(eng, eng.wxState) });
          }
        } // (the conditions are said once in a race, not again after a restart)
        if (phase === 'between' && ctx.heat) {
          ev(ctx.heat.final ? 'nextfinal' : 'nextheat', {});
          const grid = Array.isArray(ctx.lineup) ? ctx.lineup : [];
          if (grid.length) {
            // the drivers of the heat that is next, each with the lane (named as the audio set says: name, nickname or callsign)
            const parts = grid.map(
              (g: SF.AnnouncerLineupEntry) =>
                `${by === 'nickname' ? g.nickname || g.name : by === 'callsign' ? g.callsign || g.name : g.name}${Number.isInteger(g.lane) && g.lane! >= 0 ? ' in lane ' + (g.lane! + 1) : ''}`
            );
            ev('lineup', { lineup: parts.length < 2 ? parts.join('') : parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1] });
          }
        }
        S.phase = phase;
        S.lights = 0;
      }
      if (phase === 'countdown') {
        // each new light says its number: 5, 4, 3, 2, 1
        const n = Number(ctx.lights) || 0;
        if (n > S.lights! && n >= 1 && n <= 5) ev('countdown' + (6 - n), {}); // (lights was set to 0 when the phase changed, above)
        S.lights = n;
      }
      if (!S.laps.length) {
        S.laps = cars.map((c: SF.Car) => c.laps.length);
        S.pos = cars.map((_: SF.Car, i: number) => i);
      }
      // the Trackmate connection (the race screen tells us; only a drop or a return during a race is said, not the first connection before the start)
      if (typeof ctx.trackmate === 'boolean') {
        if (S.tm !== undefined && S.tm !== ctx.trackmate && (phase === 'countdown' || phase === 'running' || phase === 'paused'))
          ev(ctx.trackmate ? 'trackmateback' : 'trackmatelost', {});
        S.tm = ctx.trackmate;
      }
      // flags
      const flag = eng.flag || '';
      if (flag !== S.flag) {
        if (flag === 'yellow') {
          ev('yellowflag', {});
          if (eng.yellow && eng.yellow.target > 0) ev('yellowtarget', { target: speakTarget(eng.yellow.target) });
        } else if (flag === 'red') ev('redflag', {});
        else if (S.flag && (phase === 'running' || phase === 'paused') && !out.some(o => o.call === 'lightsout'))
          ev('greenflag', {}); /* (not at the finish, and not with the lights out of a restart: those say it already) */
        S.flag = flag;
      }
      // things the engine logged: pits, fuel, penalties (only while racing; later review changes are not announced)
      if (S.ev < 0) S.ev = eng.events.length;
      const live = phase === 'running' || phase === 'paused';
      for (; S.ev < eng.events.length; S.ev++) {
        const e = eng.events[S.ev],
          c = cars[e.car];
        if (e.type === 'weather') {
          if (live && e.was && WEATHER_CALL[e.state]) {
            ev(WEATHER_CALL[e.state], { weather: e.state, ...condVars(eng, e.state) });
            ev('weatherconditions', { weather: e.state, ...condVars(eng, e.state) });
          }
          continue;
        } // (a race-wide event: no car; the weather the race starts with is not said)
        if (!c) continue;
        // the Race Director's decisions are also said in the review after the race (they change the result); everything else only while racing
        if (!live && !(phase === 'review' && (e.type === 'forgiven' || e.type === 'timeadded'))) continue;
        const pen = String(e.name || 'penalty').toLowerCase();
        if (e.type === 'pitstart') ev('pitin', who(c));
        else if (e.type === 'pitend') {
          if (e.refuelled > 0) ev('refuelled', { ...who(c), refuelled: Math.round(e.refuelled * 10) / 10, pit: speakGap(e.duration) });
          ev('pitout', { ...who(c), pit: speakGap(e.duration) });
        } else if (e.type === 'yellowfast')
          ev('yellowfast', { ...who(c), time: speakTime(e.ms, o.spokenDecimals), _time: e.ms, lap: e.lap, target: speakTarget(e.target) });
        else if (e.type === 'call') ev('lanecall', who(c));
        else if (e.type === 'served') ev('penaltyserved', { ...who(c), penalty: pen });
        else if (e.type === 'forgiven') ev('penaltyforgiven', { ...who(c), penalty: pen });
        else if (e.type === 'timeadded') ev('penaltytime', { ...who(c), added: speakSpan(e.ms) });
        else if (e.type === 'outoffuel') ev('outoffuel', who(c));
        else if (e.type === 'tyres' && !eng.events.some((x: SF.RaceEvent) => x.type === 'tyrefresh' && x.car === e.car && x.t === e.t))
          ev('tyrechange', { ...who(c), tyre: WxT.tyreName(e.tyre), weather: e.state });
        else if (e.type === 'tyrelevel')
          ev('tyrelevel', { ...who(c), tyre: WxT.tyreName(e.tyre), percent: e.life, left: tyreLeft(eng, e) });
        else if (e.type === 'tyreworn') ev('tyreworn', { ...who(c), tyre: WxT.tyreName(e.tyre) });
        else if (e.type === 'tyrefresh') ev('tyrenew', { ...who(c), tyre: WxT.tyreName(e.tyre), sets: e.sets === undefined ? '' : e.sets });
        else if (e.type === 'tyrelast') ev('tyrelast', { ...who(c), tyre: WxT.tyreName(e.tyre) });
        else if (e.type === 'tyrequeue' && e.tyre)
          ev('tyrequeued', { ...who(c), tyre: WxT.tyreName(e.tyre) }); // (a queue that is cleared says nothing)
        else if (e.type === 'tyreearly') ev('tyreearly', { ...who(c), tyre: WxT.tyreName(e.tyre), percent: e.life });
        else if (e.type === 'tyredue')
          ev(e.points > 0 ? 'tyrepenalty' : 'wrongtyres', {
            ...who(c),
            tyre: WxT.tyreName(e.tyre),
            weather: eng.wxState || '',
            points: e.points
          });
        else if (
          e.type === 'penalty' &&
          e.delta > 0 &&
          !on(o, 'penaltyconsequence') &&
          e.why !== 'tyres' &&
          e.why !== 'damage' &&
          e.why !== 'damagelate' &&
          e.why !== 'failure' &&
          e.why !== 'failurelate'
        )
          ev('penalty', {
            ...who(c),
            points: e.delta,
            pointsadded: e.delta,
            pointstotal: e.points,
            penaltytime: span(e.ms || 0),
            penaltylaps: e.laps || 0,
            reason: e.why || 'Race Director'
          }); // (penalty points for the tyres and for the damage rules are said by their own calls)
        else if (e.type === 'assigned' && !(e.automatic && on(o, 'penaltyconsequence'))) ev('specialpenalty', { ...who(c), penalty: pen });
        else if (e.type === 'disqualified') ev('disqualified', who(c));
        else if (e.type === 'damage' && e.delta > 0) ev('damagehit', { ...who(c), damage: e.points, level: e.name || '' });
        else if (e.type === 'damagelevel') {
          const v = {
            ...who(c),
            damage: e.points,
            level: e.name,
            repair: speakTarget(e.seconds * 1000),
            when: e.urgent ? 'as fast as you can' : 'whenever you can'
          };
          ev(e.action === 'repair' ? 'damagelevel' : 'damagecritical', v);
        } else if (e.type === 'damagelate') ev('damagelate', { ...who(c), damage: c.dmg, level: e.name || '', points: e.points });
        else if (e.type === 'repairearly')
          ev('repairearly', { ...who(c), damage: e.points, level: e.name || '', repair: '', points: e.extra });
        else if (e.type === 'repaired') ev('repaired', { ...who(c), level: e.name || '', repair: speakGap(e.ms) });
        else if (e.type === 'damageout')
          ev(e.how === 'dq' ? 'damagedq' : 'damageout', { ...who(c), damage: e.points, level: e.name || '' });
        else if (e.type === 'failure') {
          const v = {
            ...who(c),
            failure: e.name,
            repair: speakTarget(e.seconds * 1000),
            when: e.urgent ? 'as fast as you can' : 'whenever you can'
          };
          ev(e.action === 'repair' ? 'failure' : 'failurecritical', v);
        } else if (e.type === 'failurelate') ev('failurelate', { ...who(c), failure: e.name || '', points: e.points });
        else if (e.type === 'failureearly') ev('failureearly', { ...who(c), failure: e.name || '', points: e.extra });
        else if (e.type === 'failurerepaired') ev('failurerepaired', { ...who(c), failure: e.name || '', repair: speakGap(e.ms) });
        else if (e.type === 'failureout') ev(e.how === 'dq' ? 'failuredq' : 'failureout', { ...who(c), failure: e.name || '' });
      }
      if (live && eng.fuel && eng.fuel.on && eng.fuel.tank > 0)
        cars.forEach((c: SF.Car, i: number) => {
          // low on fuel: once, until the tank is filled up again
          if (c.done || c.outOfFuel) return;
          const tank = eng.tankOf ? eng.tankOf(i) : eng.fuel.tank; // (the tank of this car: a plugin can make it smaller or bigger)
          if (S.half[i] === undefined)
            S.half[i] = c.fuel <= tank * 0.5; // (a car that starts with half a tank or less is not told so)
          else if (c.fuel > tank * 0.5) S.half[i] = false;
          else if (!S.half[i]) {
            S.half[i] = true;
            ev('fuelhalf', { ...who(c), fuel: Math.round(c.fuel) });
          }
          if (c.fuel > (tank * Math.max(audioCfg.fuelLow + 1, audioCfg.fuelReset)) / 100) S.low[i] = false;
          else if (c.fuel <= (tank * audioCfg.fuelLow) / 100 && !S.low[i]) {
            S.low[i] = true;
            ev('fuellow', { ...who(c), fuel: Math.round(c.fuel) });
          }
        });
      // no lap for a while: said once for each stretch without a lap (a car in the pits, out of the race or without paid time is not asked about)
      if (phase === 'running' && noLap > 0 && ctx.now !== undefined)
        cars.forEach((c: SF.Car, i: number) => {
          if (
            c.done ||
            c.retired ||
            c.dq ||
            c.outOfFuel ||
            c.blockAt !== null ||
            c.pit ||
            (typeof ctx.idle === 'function' && ctx.idle(c, i))
          )
            return;
          if (S.stuck[i] !== c.last && ctx.now! - c.last >= noLap * 1000) {
            S.stuck[i] = c.last;
            ev('nolap', { ...who(c), seconds: noLap });
          }
        });
      // laps completed since the last look
      const done: [number, number][] = [];
      cars.forEach((c: SF.Car, i: number) => {
        for (let n = S.laps[i]; n < c.laps.length; n++) done.push([i, n]);
        S.laps[i] = c.laps.length;
      });
      done.sort((a, b) => cars[a[0]].total - cars[b[0]].total);
      if (lapSound && phase === 'running') done.forEach(([i, n]) => ev('lapdone', { ...who(cars[i]), lap: n + 1 })); // (a car crossed the line: only while racing, and only when a sound wants it)
      done.forEach(([i, n]) => {
        const c = cars[i],
          time = c.laps[n];
        if ((c.bad && c.bad[n]) || (c.invalid || []).includes(n) || (c.removed || []).includes(n)) return;
        const id = c.driverId,
          prevAll = best.all,
          prevPers = id ? Math.min(best.personal.get(id) ?? Infinity, best.by.get(id) ?? Infinity) : Infinity,
          prevTrack = best.track; // (a Guest has no personal best: the Guests are not one driver)
        best.all = Math.min(best.all, time);
        if (id) best.by.set(id, Math.min(best.by.get(id) ?? Infinity, time));
        const v = { ...who(c), time: speakTime(time, o.spokenDecimals), _time: time, lap: n + 1, laps: limitFor(eng, c) || n + 1 };
        if (Number.isFinite(prevTrack) && time < prevTrack) {
          best.track = time;
          ev('trackrecord', {
            ...v,
            improved: speakDiff(prevTrack - time, o.spokenDecimals),
            record: speakTime(prevTrack, o.spokenDecimals)
          });
        } else {
          if (Number.isFinite(prevAll) && time < prevAll) ev('fastestlap', { ...v, improved: speakDiff(prevAll - time, o.spokenDecimals) });
          else if (Number.isFinite(prevPers) && time < prevPers)
            ev('personalbest', { ...v, improved: speakDiff(prevPers - time, o.spokenDecimals) });
          if (nearRecord > 0 && Number.isFinite(prevTrack) && time - prevTrack <= nearRecord * 1000)
            ev('nearrecord', { ...v, off: speakDiff(time - prevTrack, o.spokenDecimals) });
        }
        if (n === 0) ev('firstlap', v);
      });
      // the order after those laps: a new leader, or a driver who moved up
      if (done.length && !S.finished) {
        const st = eng.standings(),
          order = st.map((x: SF.RaceStanding) => cars.indexOf(x.car)),
          lead = order[0];
        if (st[0] && st[0].car.laps.length > 0) {
          if (S.leader !== null && lead !== S.leader)
            ev('newleader', { ...who(cars[lead]), other: who(cars[S.leader]).driver, laps: limitFor(eng, cars[lead]) });
          S.leader = lead;
        }
        let moves = 0;
        order.forEach((ci: number, p: number) => {
          const was = S.pos.indexOf(ci);
          if (p >= 1 && was > p && cars[ci].laps.length > 0 && moves < 2) {
            // moved up (not into the lead: that is a new leader)
            // the driver passed = the one who was directly in front before and is now behind. A car that went into the pits, retired or was disqualified is not "passed".
            const o: number = S.pos[was - 1],
              oc = cars[o];
            if (o !== undefined && order.indexOf(o) > p && oc.laps.length > 0 && oc.blockAt === null && !oc.dq && !oc.retired && !oc.done) {
              /* (a car that has not crossed the line yet cannot be passed) */ moves++;
              ev('overtake', { ...who(cars[ci]), other: who(oc).driver, position: ordinal(p + 1) });
            }
          }
        });
        S.pos = order;
        // the leader starts the last lap of a race by laps
        const leadLimit = limitFor(eng, st[0].car);
        if (leadLimit && !S.lastLapDone && st[0].car.laps.length === leadLimit - 1 && st[0].car.laps.length > 0) {
          S.lastLapDone = true;
          S.lastCar = lead;
          ev('lastlap', { ...who(st[0].car), laps: leadLimit });
        }
        // another driver starts the last lap (the car the last lap call was about is not called again)
        done.forEach(([i, n]) => {
          const lim = limitFor(eng, cars[i]);
          if (lim >= 2 && n + 1 === lim - 1 && !S.lastOther[i] && i !== S.lastCar) {
            S.lastOther[i] = true;
            ev('lastlapother', { ...who(cars[i]), laps: lim });
          }
        });
        // gaps and battles, worked out for every car that completed a lap, from the times of the laps (only while racing)
        if (live) {
          const info = typeof eng.gapInfo === 'function' ? eng.gapInfo() : [],
            leadName = who(st[0].car).driver,
            seen = new Set(),
            thr = closeGap * 1000;
          let said = 0;
          done.forEach(([i]) => {
            if (seen.has(i)) return;
            seen.add(i);
            const c = cars[i],
              g = info[i];
            if (!g) {
              S.near[i] = null;
              return;
            }
            if (g.down > (S.down[i] || 0)) {
              S.down[i] = g.down;
              ev('lapped', { ...who(c), other: leadName, lapsdown: lapsText(g.down) });
            }
            const front = g.pos > 1 ? st[g.pos - 2].car : null,
              fi = front ? cars.indexOf(front) : -1;
            if (
              !front ||
              g.ahead === null ||
              front.blockAt !== null ||
              front.dq ||
              front.retired ||
              front.done ||
              c.blockAt !== null ||
              c.done
            ) {
              S.near[i] = null;
              return;
            }
            // close to the car in front: counted per car in front, said once per approach (it starts again when the gap has grown to one and a half times the limit)
            const n = S.near[i] && S.near[i].other === fi ? S.near[i] : { other: fi, laps: 0, said: false, battle: false };
            if (g.ahead > thr * 1.5) {
              n.laps = 0;
              n.said = false;
              n.battle = false;
            } else if (g.ahead < thr) n.laps++;
            else n.laps = 0;
            S.near[i] = n;
            if (thr > 0 && g.ahead < thr && said < 2) {
              const v = { ...who(c), other: who(front).driver, gap: speakGap(g.ahead), position: ordinal(g.pos - 1) };
              if (n.laps >= battleLaps && !n.battle) {
                n.battle = true;
                n.said = true;
                said++;
                ev('battle', v);
              } else if (!n.said) {
                n.said = true;
                said++;
                ev('closing', v);
              }
            }
          });
        }
      }
      // race distance: at each distance chosen in the set (percent of the laps, or of the time of a timed race). If several are passed at once only the last is called.
      if (live && !S.finished && dists.length) {
        const lead = eng.standings()[0],
          timed = eng.type === 'timed' && Number(eng.cfg.duration) > 0 && ctx.now !== undefined;
        const leadLim = lead ? limitFor(eng, lead.car) : 0,
          total = timed ? Number(eng.cfg.duration) * 60000 : leadLim,
          done = timed ? eng.elapsed(ctx.now) : lead ? lead.car.laps.length : 0;
        if (total > 0 && lead) {
          const hit = dists.filter((d: number) => !S.distDone.includes(d) && done > 0 && done >= (total * d) / 100 - 1e-9);
          if (hit.length) {
            hit.forEach((d: number) => S.distDone.push(d));
            const left = timed ? Math.max(1, Math.round((total - done) / 60000)) : Math.max(0, total - done),
              pc = hit[hit.length - 1];
            ev('distance', {
              ...who(lead.car),
              percent: pc,
              left: timed ? `${left} minute${left === 1 ? '' : 's'}` : `${left} lap${left === 1 ? '' : 's'}`,
              laps: timed ? '' : leadLim
            });
          }
        }
      }
      // laps or minutes to go: at each number chosen in the set (if several are passed at once, the smallest is called)
      if (live && !S.finished && (lapsToGo.length || minutesToGo.length)) {
        const lead = eng.standings()[0],
          total = Number(eng.cfg.duration) * 60000;
        const togoLim = lead ? limitFor(eng, lead.car) : 0;
        if (lead && togoLim && lapsToGo.length) {
          const have = lead.car.laps.length,
            hit = lapsToGo.filter(k => k < togoLim && !S.togoDone.includes(k) && have > 0 && have >= togoLim - k);
          if (hit.length) {
            hit.forEach(k => S.togoDone.push(k));
            ev('lapstogo', { ...who(lead.car), left: lapsText(hit[0]), laps: togoLim });
          }
        }
        if (lead && minutesToGo.length && ctx.now !== undefined && eng.type === 'timed' && total > 0) {
          const spent = eng.elapsed(ctx.now),
            hit = minutesToGo.filter(
              m => m * 60000 < total && !S.minDone.includes(m) && spent > 0 && total - spent > 0 && total - spent <= m * 60000
            );
          if (hit.length) {
            hit.forEach(m => S.minDone.push(m));
            ev('timetogo', { ...who(lead.car), left: `${hit[0]} minute${hit[0] === 1 ? '' : 's'}` });
          }
        }
      }
      // the end of the race (a heat that is not the last one says that the heat is finished instead)
      if (
        eng.status === 'finished' &&
        !S.finished &&
        (cars.some((c: SF.Car) => c.laps.length) || eng.rivals?.some((c: SF.Car) => c.laps.length))
      ) {
        S.finished = true;
        ev(ctx.heat && ctx.heat.idx + 1 < (ctx.heat.total || ctx.heat.count) ? (ctx.heat.final ? 'finalend' : 'heatend') : 'finished', {});
        const st = (eng.displayStandings ? eng.displayStandings() : eng.standings()).filter((x: SF.RaceStanding) => !x.car.comparisonOnly),
          w = st[0];
        if (w && !w.car.retired && !w.car.dq) ev('winner', { ...who(w.car), laps: w.car.laps.length }); // (a car that was disqualified or retired is no winner)
        st.slice(1, 3).forEach((x: SF.RaceStanding, k: number) => {
          if (x.car.laps.length && !x.car.retired && !(k === 0 && !w))
            ev('podium', { ...who(x.car), position: ordinal(k + 2), laps: x.car.laps.length });
        });
      }
      extraObserve(eng, ctx, ev, who);
      return out;
    }
    return {
      observe,
      request(
        eng: any, // any: the race (SF.Race), as observe reads it
        ctx: SF.AnnouncerContext,
        index?: number
      ) {
        cur.eng = eng;
        cur.ctx = ctx;
        cur.st = null;
        cur.info = null;
        const common = {
          ...raceValues(eng, o, ctx),
          record: Number.isFinite(best.track) ? speakTime(best.track, o.spokenDecimals) : ''
        };
        const cars = Number.isInteger(index) ? [eng.cars[index!]].filter(Boolean) : eng.cars;
        const result: SF.AnnouncerOut[] = cars
          .filter((c: SF.Car) => !c.dq && !c.retired)
          .map((c: SF.Car) => {
            const { _c, ...v } = who(c);
            return { call: 'racesummary', vars: { ...common, ...v }, facts: factsOf(c) };
          });
        if (eng.weather) result.push({ call: 'weathersummary', vars: { ...common, weather: eng.wxState, ...condVars(eng, eng.wxState) } });
        return result;
      }
    };
  }
  const api = { create, on, raceValues, driverValues, monitor, span, resultCalls, champCalls };
  root.RaceCalls = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RaceCalls: typeof RaceCallsLib;
