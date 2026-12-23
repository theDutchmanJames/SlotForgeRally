// The sample rally (SlotForge Rally): "Winter Stages – Club Night 3", a made-up club night with five stages, 22 cars and four groups, driven through the
// real hall engine. The widget previews and the Layout Editor's Try It draw from it, so a preview shows what a screen will show. at() gives the hall at any
// moment of the night with the desks in the states asked for; frame() the frame of a named moment.
const RallySampleLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const Hall: typeof RallyHallLib = node ? require!('./rally/hall.js') : root.RallyHall;
  const Rules: typeof RallyRulebookLib = node ? require!('./rally/rulebook.js') : root.RallyRulebook;
  const R: typeof RallyRunLib = node ? require!('./rally/run.js') : root.RallyRun;
  const F: typeof RallyFrameLib = node ? require!('./rallyframe.js') : root.RallyFrame;
  const DAY = Date.UTC(2026, 11, 22),
    SEC = 1000000;
  /** a moment of the night: wall('20:42:56') */
  const wall = (hms: string) => {
    const [h, m, s] = hms.split(':').map(Number);
    return DAY + ((h * 60 + m) * 60 + (s || 0)) * 1000;
  };
  const ID = 'sample-winter-3';
  const START = wall('19:00'),
    usOf = (w: number) => (w - START) * 1000;

  // no., driver, car, class, group, stage times 1–5
  const CARS: [number, string, string, string, string, number[]][] = [
    [1, 'Jeroen Bakker', 'Ford Escort Mk2', 'classic', 'A', [42.95, 26.02, 52.74, 48.4, 20.05]],
    [2, 'Jeroen Bakker', 'Audi Quattro A2', '80s90s', 'A', [43.62, 26.74, 53.18, 48.88, 20.62]],
    [3, 'Pieter Jansen', 'Subaru Impreza Rally', 'modern', 'A', [41.86, 25.83, 52.1, 48.02, 20.31]],
    [4, 'Pieter Jansen', 'Lancia Fulvia HF', 'classic', 'A', [44.05, 27.12, 53.66, 49.12, 20.95]],
    [5, 'Bram Mulder', 'Citroën C4 Rally', 'modern', 'B', [42.7, 27.15, 53.4, 48.95, 20.28]],
    [6, 'Bram Mulder', 'Alpine A110', 'classic', 'B', [44.3, 27.36, 53.82, 49.35, 21.04]],
    [7, 'Lotte Visser', 'Lancia 037', '80s90s', 'A', [42.31, 26.31, 51.88, 47.66, 20.12]],
    [8, 'Tom Hendriks', 'Toyota Celica GT-Four', '80s90s', 'B', [43.28, 26.95, 53.1, 48.79, 20.71]],
    [9, 'Eva de Boer', 'Lancia Stratos', 'classic', 'B', [44.12, 27.4, 120, 49.1, 21.88]],
    [10, 'Iris Smit', 'Mitsubishi Lancer Evo VI', '80s90s', 'B', [43.7, 26.82, 53.31, 48.92, 20.95]],
    [11, 'Kees Dekker', 'Ford Focus RS Rally', 'modern', 'C', [43.8, 26.58, 53.02, 48.72, 20.66]],
    [12, 'Sanne de Vries', 'Peugeot 205 T16', '80s90s', 'A', [43.4, 26.88, 52.36, 48.21, 20.44]],
    [13, 'Sanne de Vries', 'Peugeot 206 Rally', 'modern', 'A', [43.51, 26.66, 53.27, 48.64, 20.48]],
    [14, 'Mila Bos', 'Mini Cooper S', 'classic', 'C', [44.88, 27.1, 54.3, 49.6, 21.42]],
    [15, 'Daan Vos', 'Ford Sierra Cosworth', '80s90s', 'D', [43.58, 26.92, 53.24, 48.84, 20.74]],
    [16, 'Noor Peters', 'Škoda Fabia Rally', 'modern', 'C', [43.66, 26.7, 53.18, 48.66, 20.58]],
    [17, 'Ruben Meijer', 'Datsun 240Z', 'classic', 'D', [44.36, 27.24, 53.96, 49.48, 21.2]],
    [18, 'Fleur Kok', 'Mini Cooper S', 'classic', 'C', [45.02, 27.32, 54.71, 49.85, 21.66]],
    [19, 'Sem Willems', 'Lancia Delta Integrale', '80s90s', 'D', [43.12, 26.64, 52.96, 48.58, 20.52]],
    [20, 'Julia de Graaf', 'Volkswagen Polo R Rally', 'modern', 'D', [43.94, 27.02, 53.7, 120, 21.06]],
    [21, 'Tom Hendriks', 'Ford Fiesta Rally', 'modern', 'B', [43.88, 26.9, 53.48, 49.01, 21.12]],
    [22, 'Iris Smit', 'BMW 2002 ti', 'classic', 'B', [44.46, 27.58, 54.1, 49.7, 21.3]]
  ];
  const CLASSES = [
    { id: 'classic', name: 'Classic', colour: '#c9a227', rules: [] },
    { id: '80s90s', name: '80s & 90s', colour: '#3fb0a8', rules: [] },
    { id: 'modern', name: 'Modern', colour: '#5b8def', rules: [] }
  ];
  const STAGES: SF.RallyEventStage[] = [
    { stage: 1, id: 'forest-loop', name: 'Forest Loop', colour: '#2f9fc5', type: 'lapLoop', laps: 3, lengthM: 13.4, surface: 'gravel' },
    { stage: 2, id: 'quarry-climb', name: 'Quarry Climb', colour: '#76a747', type: 'pointToPoint', splits: 2, lengthM: 9.8, surface: 'tarmac' }, // prettier-ignore
    { stage: 3, id: 'twin-ridge', name: 'Twin Ridge', colour: '#e08a2e', type: 'crossover', laps: 2, lengthM: 11.2, surface: 'mixed' },
    { stage: 4, id: 'snow-pass', name: 'Snow Pass', colour: '#9b7be0', type: 'lapLoop', laps: 4, lengthM: 8.9, surface: 'snow', overrides: { run: { startType: 'flying' } } }, // prettier-ignore
    { stage: 5, id: 'harbour-sprint', name: 'Harbour Sprint', colour: '#d65a8a', type: 'pointToPoint', splits: 1, lengthM: 7.6, surface: 'tarmac' } // prettier-ignore
  ];
  const GROUPS: Record<string, string[]> = {
    A: ['Pieter Jansen', 'Lotte Visser', 'Jeroen Bakker', 'Sanne de Vries'],
    B: ['Bram Mulder', 'Eva de Boer', 'Tom Hendriks', 'Iris Smit'],
    C: ['Kees Dekker', 'Mila Bos', 'Fleur Kok', 'Noor Peters'],
    D: ['Ruben Meijer', 'Daan Vos', 'Sem Willems', 'Julia de Graaf']
  };
  /** the stage of each group in slots 1–5 */
  const PLAN: Record<string, number[]> = { A: [1, 2, 3, 4, 5], B: [3, 1, 2, 5, 4], C: [2, 4, 5, 1, 3], D: [4, 5, 1, 3, 2] };
  /** the run orders by "stage@slot" */
  const ORDERS: Record<string, number[]> = {
    '1@1': [7, 1, 3, 12, 2, 4, 13],
    '2@2': [12, 3, 7, 1, 13, 4, 2],
    '3@3': [12, 1, 3, 7, 13, 2, 4],
    '4@4': [7, 1, 4, 12, 3, 2, 13],
    '5@4': [6, 9, 10, 5, 8, 22, 21],
    '1@4': [11, 14, 16, 18],
    '3@4': [17, 15, 19, 20],
    '2@5': [17, 19, 15, 20],
    '2@3': [5, 6, 9, 8, 10, 22, 21]
  };
  /** the moments the slot 4 runs before 20:43 ended */
  const DONE: Record<string, string> = {
    '7@4': '20:34',
    '1@4': '20:38',
    '4@4': '20:42',
    '6@5': '20:34',
    '9@5': '20:37',
    '10@5': '20:41',
    '11@1': '20:38',
    '17@3': '20:41'
  };
  /** the times at the splits and lap lines that are told; the others are worked out from the stage time */
  const PARTS: Record<string, number[]> = {
    '3@2': [8.27, 17.64],
    '1@2': [8.33, 17.76],
    '7@2': [8.42, 17.95],
    '11@2': [8.39, 17.98],
    '13@2': [8.48, 18.06],
    '7@4': [11.91, 23.83, 35.72],
    '12@4': [12.1, 23.96, 36.12]
  };
  const SHARE: Record<number, number[]> = {
    1: [0.338, 0.669],
    2: [0.326, 0.6832],
    3: [0.253, 0.503, 0.753],
    4: [0.2515, 0.501, 0.7505],
    5: [0.482]
  };
  const RECORDS: [string, number, string, string, string, string][] = [
    ['forest-loop', 41.52, 'Pieter Jansen', 'Subaru Impreza Rally', 'modern', '2026-11-24'],
    ['forest-loop', 42.61, 'Jeroen Bakker', 'Ford Escort Mk2', 'classic', '2026-10-27'],
    ['forest-loop', 41.98, 'Lotte Visser', 'Lancia 037', '80s90s', '2026-11-24'],
    ['quarry-climb', 25.61, 'Lotte Visser', 'Lancia 037', '80s90s', '2026-11-24'],
    ['quarry-climb', 25.88, 'Jeroen Bakker', 'Ford Escort Mk2', 'classic', '2026-11-24'],
    ['quarry-climb', 25.7, 'Pieter Jansen', 'Subaru Impreza Rally', 'modern', '2026-10-27'],
    ['twin-ridge', 51.4, 'Jeroen Bakker', 'Audi Quattro A2', '80s90s', '2026-10-27'],
    ['twin-ridge', 52.2, 'Jeroen Bakker', 'Ford Escort Mk2', 'classic', '2026-11-24'],
    ['twin-ridge', 51.62, 'Pieter Jansen', 'Subaru Impreza Rally', 'modern', '2026-11-24'],
    ['snow-pass', 47.05, 'Sanne de Vries', 'Peugeot 205 T16', '80s90s', '2026-11-24'],
    ['snow-pass', 47.92, 'Eva de Boer', 'Lancia Stratos', 'classic', '2026-11-24'],
    ['snow-pass', 47.31, 'Pieter Jansen', 'Subaru Impreza Rally', 'modern', '2026-11-24'],
    ['harbour-sprint', 19.84, 'Pieter Jansen', 'Subaru Impreza Rally', 'modern', '2026-11-24'],
    ['harbour-sprint', 19.99, 'Jeroen Bakker', 'Ford Escort Mk2', 'classic', '2026-11-24'],
    ['harbour-sprint', 19.97, 'Lotte Visser', 'Lancia 037', '80s90s', '2026-11-24']
  ];
  /** the points of the two rounds before (their bonuses in them) */
  const SEASON: [string, number, number][] = [
    ['Pieter Jansen', 20, 25],
    ['Lotte Visser', 25, 20],
    ['Jeroen Bakker', 19, 13],
    ['Sanne de Vries', 13, 17],
    ['Bram Mulder', 11, 11],
    ['Sem Willems', 10, 9],
    ['Noor Peters', 9, 10],
    ['Kees Dekker', 8, 8],
    ['Daan Vos', 7, 6],
    ['Tom Hendriks', 5, 4],
    ['Iris Smit', 4, 5],
    ['Julia de Graaf', 6, 7],
    ['Ruben Meijer', 2, 2],
    ['Eva de Boer', 3, 3],
    ['Mila Bos', 1, 0],
    ['Fleur Kok', 0, 1]
  ];
  const id = (no: number) => 'e' + no,
    driverId = (name: string) => name.toLowerCase().replaceAll(' ', '-'),
    us = (sec: number) => Math.round(sec * 100) * 10000,
    car = (no: number) => CARS[no - 1];
  const SLOT_MIN = 30; // (a slot and its changeover)
  const slotOf = (group: string, stage: number) => PLAN[group].indexOf(stage) + 1;

  // when a run ended: told, or in the order of its group
  function endOf(no: number, stage: number): number {
    const key = `${no}@${stage}`,
      slot = slotOf(car(no)[4], stage);
    if (DONE[key]) return wall(DONE[key]);
    const mates = ORDERS[`${stage}@${slot}`] || CARS.filter(c => c[4] === car(no)[4]).map(c => c[0]);
    // (slot 4: the cars that still had to run at 20:43)
    if (slot === 4) return wall('20:45') + mates.filter(n => !DONE[`${n}@${stage}`]).indexOf(no) * 150000;
    return START + ((slot - 1) * SLOT_MIN + (mates.indexOf(no) + 1) * 3) * 60000;
  }
  // the crossings of a whole run, µs from its start
  function crossingsOf(no: number, stage: number, total: number): { role: string; at: number; lane?: number }[] {
    const cum = (PARTS[`${no}@${stage}`] || SHARE[stage].map(x => total * x)).map(us);
    if (stage === 2 || stage === 5) return [...cum.map((at, k) => ({ role: 'split' + (k + 1), at })), { role: 'finish', at: us(total) }];
    return [...cum, us(total)].map((at, k) => ({ role: 'lap', at, ...(stage === 3 ? { lane: k % 2 ? 1 : 2 } : {}) }));
  }
  const START_ROLE: Record<number, string> = { 2: 'start', 5: 'start' };

  // a finished run as the hall keeps it
  function runOf(no: number, stage: number): SF.RallyRunRecord {
    const total = car(no)[5][stage - 1],
      end = endOf(no, stage),
      key = `${no}@${stage}`,
      base = { runId: `${id(no)}@${stage}`, entryId: id(no), stage, corrections: [] as SF.RallyCorrection[], accepted: true, status: null };
    // (car 20 came late and missed Stage 4)
    if (key === '20@4') return { ...base, attempts: [], counting: null, base: { status: 'MT', reason: 'missed', wall: wall('19:42') } };
    const flying = stage === 4,
      z = usOf(end) - us(total),
      stopped = key === '9@3' ? us(62.4) : null;
    const attempt: SF.RallyAttempt = {
      n: 1,
      kind: 'timed',
      raw: [
        { role: START_ROLE[stage] || 'lap', at: flying ? 0 : 210000, ...(stage === 3 ? { lane: 1 } : {}) },
        ...crossingsOf(no, stage, total)
      ]
        .filter(c => stopped === null || c.at < stopped)
        .map(c => ({ role: c.role as SF.RallyRole, tUs: z + c.at, source: 'board:sample', ...(c.lane ? { lane: c.lane as SF.RallyLane } : {}) })), // prettier-ignore
      end: stopped === null ? 'finished' : 'maxTime',
      notes: [],
      wall: end - total * 1000 - 5000,
      endWall: end,
      ...(flying ? { armUs: z - 5 * SEC } : { greenUs: z }),
      ...(stopped === null ? {} : { cut: { us: z + stopped, kind: 'maxTime' as const, why: 'breakdown', by: 'Desk' } })
    };
    const accept: SF.RallyCorrection = {
      id: `${base.runId}/ok`,
      kind: 'accept',
      value: null,
      reason: '',
      by: 'Desk',
      wall: end,
      attempt: 1
    };
    return { ...base, attempts: [attempt], corrections: [accept], counting: 1 };
  }

  const rulebook = () =>
    Rules.resolve(null, {
      powerStage: { on: true },
      awards: [
        ...Rules.resolve(null).cfg.awards.slice(0, 2),
        { id: 'stageWins', label: 'Most stage wins', on: true, filter: {}, rule: 'mostStageWins' },
        { id: 'classicGravel', label: 'Fastest Classic on gravel', on: true, filter: { classId: 'classic', surface: 'gravel' }, rule: 'fastestStage' } // prettier-ignore
      ]
    }).cfg;

  function eventOf(slot: number): Partial<SF.RallyEvent> {
    return {
      id: ID,
      name: 'Winter Stages – Club Night 3',
      date: '2026-12-22',
      rulebookId: 'default',
      overrides: {},
      stages: STAGES.map(s => ({ scale: 32, overrides: {}, lightsBy: 'board', ...structuredClone(s) })),
      classes: structuredClone(CLASSES) as SF.RallyClass[],
      entries: CARS.map(([no, name, carName, classId, groupId]) => ({
        entryId: id(no),
        no,
        driverId: driverId(name),
        driverName: name,
        carId: no === 18 ? 'car14' : 'car' + no,
        carName,
        classId,
        groupId,
        tags: no === 14 || no === 18 ? ['junior'] : [],
        rtr: [14, 16, 18, 20].includes(no),
        ...(no === 20 ? { late: { wall: wall('19:42'), missed: [4] } } : {}),
        checkIn: 'in' as const,
        scrut: [],
        parc: []
      })),
      groups: Object.entries(GROUPS).map(([g, drivers]) => ({ id: g, driverIds: drivers.map(driverId) })),
      rotation: {
        mode: 'golf',
        how: 'balanced',
        seed: null,
        slots: 5,
        stages: [1, 2, 3, 4, 5],
        groups: ['A', 'B', 'C', 'D'],
        cells: [0, 1, 2, 3, 4].map(k => Object.fromEntries(Object.entries(PLAN).map(([g, p]) => [g, p[k]])))
      },
      runOrders: Object.fromEntries(Object.entries(ORDERS).map(([k, v]) => [k, v.map(id)])),
      state: 'running',
      seed: 48213,
      startWall: START,
      breaks: [],
      slot,
      provisionalAt: null,
      protests: [],
      powerStage: 5,
      championship: { id: 'winter-2026', round: 3 },
      weather: {},
      service: {},
      damage: [],
      simulated: true
    };
  }

  // ---- a desk brought into a state ----
  type Step = { at: number; do: (h: ReturnType<typeof Hall.create>) => { error?: string } | void };
  const ctx = (at: number, by = 'Director') => ({ nowUs: at, wall: START + at / 1000, by });
  // the steps that put a car on a stage in a state at nowUs, `sec` being the time on its clock
  function stepsOf(d: SF.RallySampleDesk, nowUs: number): Step[] {
    const { stage, no } = d,
      steps: Step[] = [],
      flying = stage === 4,
      say = (at: number, name: SF.RallyCommandName, args: SF.RallyCommandArgs = {}) =>
        steps.push({ at, do: h => h.command(stage, name, args, ctx(at)) }),
      cross = (at: number, role: string, lane?: number) =>
        steps.push({ at, do: h => h.crossing({ stage, role: role as SF.RallyRole, tUs: at, source: 'board:sample', ...(lane ? { lane: lane as SF.RallyLane } : {}) }) }); // prettier-ignore
    if (d.state === 'Idle') return [];
    if (d.state === 'Closed') return [{ at: nowUs - SEC, do: h => h.command(stage, 'close', { force: true }, ctx(nowUs - SEC)) }];
    const total = car(no!)[5][stage - 1],
      sec =
        d.sec ??
        { Practice: 0, Running: 10, Countdown: 1.4, MaxTime: 122, DNF: 45, Finished: total + 2, Void: total + 5 }[d.state as string] ??
        0,
      zero = nowUs - Math.round(sec * SEC); // the green light, or the first crossing
    const lead = d.state === 'Countdown' ? 0 : 8 * SEC,
      call = Math.min(zero - lead, nowUs) - 70 * SEC;
    say(call, 'call', { entryId: id(no!), override: true, reason: 'sample' });
    if (d.state === 'CarCalled') return steps;
    say(call + 20 * SEC, 'practice');
    if (d.state === 'Practice') return steps;
    say(call + 60 * SEC, 'arm');
    if (d.state === 'Ready') return steps;
    if (!flying) {
      say(zero - (d.state === 'Countdown' ? 0 : 6 * SEC), 'start');
      if (d.state === 'Countdown') return steps;
      if (d.state === 'JumpStart') {
        steps.push({ at: zero - SEC, do: h => h.status({ stage, kind: 'jump', tUs: zero - SEC, source: 'board:sample' }) });
        return steps;
      }
      steps.push({ at: zero, do: h => h.status({ stage, kind: 'green', tUs: zero, source: 'board:sample' }) });
    }
    const stop = d.state === 'DNF' || (d.state === 'MaxTime' && d.sec !== undefined && d.sec < 120);
    cross(zero + (flying ? 0 : 210000), START_ROLE[stage] || 'lap', stage === 3 ? 1 : undefined);
    const late = d.state === 'MaxTime' || d.state === 'DNF' || (d.state === 'Running' && sec > total);
    for (const c of crossingsOf(no!, stage, total)) if (zero + c.at <= nowUs && (!late || c.at < us(total) * 0.6)) cross(zero + c.at, c.role, c.lane); // prettier-ignore
    if (stop) {
      if (d.state === 'DNF') say(nowUs, 'dnf', { reason: 'broken axle' });
      else say(nowUs, 'breakdown', { reason: 'breakdown' });
    }
    if (d.state === 'Void') say(nowUs, 'rerun', { reason: 'beam miss' });
    if (d.accepted) say(nowUs, 'accept');
    return steps;
  }

  function drive(h: ReturnType<typeof Hall.create>, desks: SF.RallySampleDesk[], nowUs: number) {
    for (const s of desks.flatMap(d => stepsOf(d, nowUs)).sort((a, b) => a.at - b.at)) {
      h.tick(Math.max(0, s.at));
      const r = s.do(h);
      if (r && r.error) throw new Error('The sample rally: ' + r.error);
    }
    h.tick(nowUs);
  }

  // The hall at a moment: every run that ended before it, and the desks in the states asked for. A car on a desk that had already run is driven again.
  function hall(when: string, desks: SF.RallySampleDesk[] = [], more: Partial<SF.RallyEvent> = {}) {
    const now = wall(when),
      nowUs = usOf(now),
      slot = Math.max(1, Math.min(5, Math.floor((now - START) / (SLOT_MIN * 60000)) + 1));
    const busy = new Set(desks.filter(d => d.no && d.state !== 'Idle').map(d => `${id(d.no!)}@${d.stage}`)),
      runs = CARS.flatMap(
        ([no]) =>
        [1, 2, 3, 4, 5].filter(s => !busy.has(`${id(no)}@${s}`) && endOf(no, s) <= now && (no !== 20 || s !== 4 || now >= wall('19:42'))).map(s => runOf(no, s)) // prettier-ignore
      );
    const made = Hall.create({ event: { ...eventOf(slot), ...more }, rulebook: rulebook(), runs, nowUs: 0, wall: START });
    for (const r of made.runs()) for (const a of r.attempts) a.timing = R.derive(a, made.cfgOf(r.stage));
    // (when each group was first called on its stage in this slot: group D came 4 minutes late to Twin Ridge)
    const begin = START + (slot - 1) * SLOT_MIN * 60000,
      firstCall = Object.fromEntries(Object.entries(PLAN).map(([g, p]) => [`${p[slot - 1]}|${g}`, begin + (slot === 4 && g === 'D' ? 240000 : 90000)])); // prettier-ignore
    const h = Hall.restore({ ...made.snapshot(), firstCall }, 0);
    const fix = (at: string, run: string, c: SF.RallyCorrectionInput) => {
      if (now >= wall(at) && !busy.has(run)) h.correct(run, c, ctx(usOf(wall(at))));
    };
    // the Director's three changes of the night, and one typed time in slot 5
    fix('19:14', 'e14@2', { kind: 'typeTime', value: { us: us(27.1), from: 'stopwatch' }, reason: 'split 2 beam missed', accepts: true });
    fix('21:18', 'e21@5', { kind: 'typeTime', value: { us: us(21.12), from: 'stopwatch' }, reason: 'finish beam missed', accepts: true });
    if (now >= wall('20:14') && !busy.has('e16@5')) {
      // (the beam missed car 16 on Stage 5: it drove again)
      h.correct('e16@5', { kind: 'void', reason: 'beam miss' }, ctx(usOf(wall('20:14'))));
      drive(h, [{ stage: 5, no: 16, state: 'Finished', accepted: true }], usOf(wall('20:17')));
    }
    if (now >= wall('20:19') && !busy.has('e18@5')) {
      h.correct(
        'e18@5',
        { kind: 'penalty', value: { sec: 5, label: 'Jump start' }, reason: 'left before green' },
        ctx(usOf(wall('20:16')))
      );
      const p = h
        .runs()
        .find(x => x.runId === 'e18@5')!
        .corrections.find(c => c.kind === 'penalty')!;
      h.correct('e18@5', { kind: 'removePenalty', value: p.id, reason: 'marshal saw the car standing still' }, ctx(usOf(wall('20:19'))));
    }
    // (the last run is in at 21:25: the protest time starts)
    if (now >= wall('21:25')) h.tick(usOf(wall('21:25')));
    drive(h, desks, nowUs);
    return { hall: h, nowUs };
  }

  // ---- what stands beside the hall ----
  const records = RECORDS.map(([stageId, sec, name, carName, classId, date]) => ({
    stageId,
    us: us(sec),
    name,
    car: carName,
    classId,
    date
  }));
  const early = (n: 1 | 2): SF.RallyRound => {
    const list = SEASON.map(x => [driverId(x[0]), x[n]] as [string, number]).sort((a, b) => b[1] - a[1]);
    return { n, provisional: false, scores: list.map(([d, pts], i) => ({ driverId: d, entryId: null, classId: null, place: i + 1, pts, ps: 0 })) }; // prettier-ignore
  };
  const championship = {
    champ: {
      id: 'winter-2026',
      name: 'Winter Series 2026–27',
      rulebookId: 'default',
      simulated: true as const,
      rounds: [
        { n: 1, name: 'Club Night 1', date: '2026-10-27' },
        { n: 2, name: 'Club Night 2', date: '2026-11-24' },
        { n: 3, name: 'Club Night 3', date: '2026-12-22' },
        { n: 4, name: 'Club Night 4', date: '2027-01-26' },
        { n: 5, name: 'Club Night 5', date: '2027-02-23' }
      ],
      roster: []
    },
    rounds: [early(1), early(2)]
  };
  const board = (source: string, name: string, port: string, ms: number, sensors: string[], power: 'on' | 'off'): SF.RallyFrameDevice => ({
    source,
    board: name,
    port,
    ms,
    connected: true,
    sensors: sensors.map(x => ({ role: x.toLowerCase(), label: x, ok: true })),
    power,
    lights: 'ready',
    marshal: 'ready',
    aliveSec: 0.3
  });
  const devices: Record<number, SF.RallyFrameDevice> = {
    1: board('Board A', 'Mega', 'COM3', 4, ['Lap line'], 'on'),
    2: board('Board A', 'Mega', 'COM3', 4, ['Start', 'Split 1', 'Split 2', 'Finish'], 'off'),
    3: board('Board A', 'Mega', 'COM3', 4, ['Lane 1', 'Lane 2'], 'on'),
    4: { source: 'DS-200', port: 'COM4', connected: true, sensors: [{ role: 'lap', label: 'Lap line', ok: true }], power: 'hand', lights: 'none', marshal: 'none', note: 'lap line' }, // prettier-ignore
    5: board('Board B', 'ESP32', 'COM5', 6, ['Start', 'Split', 'Finish'], 'on')
  };
  const practice: SF.RallyFramePractice = {
    runs: [27.3, 26.55, 27.02, 26.71, 26.4].map((t, i) => ({ n: i + 1, us: us(t) })),
    pbUs: us(26.12),
    pbPoints: [
      { key: 'L1S1', us: us(8.42) },
      { key: 'L1S2', us: us(18.06) },
      { key: 'F', us: us(26.12) }
    ],
    todayUs: us(26.4)
  };
  const source = (h: SF.RallyFrameHall, more: Partial<SF.RallyFrameSource> = {}): SF.RallyFrameSource => ({
    hall: h,
    records: () => records,
    championship: () => championship,
    devices: () => devices,
    practice: () => practice,
    ...more
  });

  // ---- the named moments ----
  const NOW: SF.RallySampleDesk[] = [
    { stage: 1, no: 14, state: 'Practice' },
    { stage: 3, no: 15, state: 'CarCalled' },
    { stage: 4, no: 12, state: 'Running', sec: 34.17 },
    { stage: 5, no: 5, state: 'Countdown', sec: 1.4 }
  ];
  const having = (d: SF.RallySampleDesk) => [...NOW.filter(x => x.stage !== d.stage), d];
  /** [words for the editor, the clock, the desks] */
  const MOMENTS: Record<SF.RallySampleMoment, [string, string, SF.RallySampleDesk[]]> = {
    now: ['Running', '20:42:56', NOW],
    two: ['Two cars at once', '20:42:56', having({ stage: 3, no: 15, state: 'Running', sec: 21.4 })],
    called: ['Car to the line', '20:42:56', having({ stage: 4, no: 12, state: 'CarCalled' })],
    practice: ['Practice', '20:42:56', having({ stage: 1, no: 14, state: 'Practice' })],
    ready: ['Ready', '20:42:56', having({ stage: 3, no: 15, state: 'Ready' })],
    countdown: ['Countdown', '20:42:56', NOW],
    jump: ['Jump start', '20:42:56', having({ stage: 5, no: 5, state: 'JumpStart' })],
    split: ['Split', '19:39:30', [{ stage: 2, no: 7, state: 'Running', sec: 19.5 }]],
    finish: ['Finish', '19:39:30', [{ stage: 2, no: 7, state: 'Finished', sec: 29 }]],
    warning: ['Last 20 seconds', '20:42:56', having({ stage: 4, no: 12, state: 'Running', sec: 101.6 })],
    lastSeconds: ['Last 10 seconds', '20:42:56', having({ stage: 4, no: 12, state: 'Running', sec: 113.79 })],
    maxTime: ['Max time', '19:11:00', [{ stage: 3, no: 9, state: 'MaxTime', sec: 62.4 }]],
    dnf: ['DNF', '20:42:56', having({ stage: 4, no: 12, state: 'DNF', sec: 45 })],
    void: ['Re-run', '20:42:56', having({ stage: 4, no: 12, state: 'Void' })],
    closed: ['Stage closed', '20:42:56', having({ stage: 2, state: 'Closed' })],
    idle: ['Between cars', '20:42:56', []],
    change: ['Group change', '20:59:15', []],
    provisional: ['All stages run', '21:26:00', []],
    final: ['Rally finished', '21:41:00', []]
  };
  function moment(name: SF.RallySampleMoment, event: Partial<SF.RallyEvent> = {}) {
    const [, when, desks] = MOMENTS[name] || MOMENTS.now;
    // (the group change comes when every run of the slot is done)
    if (name === 'change') return { ...hall('20:59:15', [], event), name };
    const h = hall(when, desks, event);
    if (name === 'final') {
      const r = h.hall.publish(ctx(h.nowUs));
      if (r.error) throw new Error('The sample rally: ' + r.error + ' ' + r.items.filter(x => x.level === 'block').map(x => x.text).join(' ')); // prettier-ignore
    }
    return { ...h, name };
  }
  // Two cars at once on Twin Ridge. (The night itself drove it with one car on both lanes, so the second car comes from the same moment with that car there.)
  function bothLanes(f: SF.RallyFrame): SF.RallyFrame {
    const other = hall('20:42:56', having({ stage: 3, no: 19, state: 'Running', sec: 17.8 })),
      g = F.create(source(other.hall)).frame(other.nowUs),
      a = f.stages[2],
      on = [a, g.stages[2]].map(s => s.run!.entryId),
      next = a.next.filter(x => !on.includes(x)),
      lanes = [
        { ...a, next, lane: 1 as const },
        { ...g.stages[2], next, lane: 2 as const }
      ];
    return Object.create(Object.getPrototypeOf(f), { ...Object.getOwnPropertyDescriptors(f), stages: { value: f.stages.map(s => (s === a ? { ...lanes[0], lanes } : s)), enumerable: true, writable: true, configurable: true } }); // prettier-ignore
  }
  // the frame of a moment, with its clock; kept, as making one takes a few hundredths of a second
  const kept = new Map<string, { frame: SF.RallyFrame; nowUs: number }>();
  function frame(name: SF.RallySampleMoment = 'now', more: Partial<SF.RallyFrameSource> = {}): { frame: SF.RallyFrame; nowUs: number } {
    const plain = !Object.keys(more).length,
      had = plain && kept.get(name);
    if (had) return had;
    const m = moment(name),
      out = { frame: F.create(source(m.hall, more)).frame(m.nowUs), nowUs: m.nowUs };
    if (name === 'two') out.frame = bothLanes(out.frame);
    if (plain) kept.set(name, out);
    return out;
  }

  // ---- the same night with the rally game systems on ----
  const order = (no: number, stage: number, part: SF.RallyPart, levels: number, reason: string): SF.RallyDamageOrder => ({ entryId: id(no), stage, part, levels, reason, by: 'Director', wall: wall('19:20') }); // prettier-ignore
  /** the event with game systems: how they count, and what was chosen and happened */
  const gameEvent = (mode: SF.RallySystemMode = 'show'): Partial<SF.RallyEvent> => ({
    overrides: { game: { service: { mode }, fuel: { mode }, tyres: { mode }, damage: { mode }, weather: { mode, from: 'hand' } } },
    weather: { 1: 'dry', 2: 'dry', 3: ['dry', 'dry', 'damp', 'damp', 'wet'], 4: 'lightSnow', 5: ['dry', 'dry', 'dry', 'damp', 'wet'] },
    damage: [order(12, 2, 'suspension', 1, 'Hit the barrier'), order(15, 5, 'gearbox', 2, 'Landed hard')],
    service: { 'e12@1': { tyres: 'gravelSoft', fuelL: 18, repair: ['suspension'], by: 'Director', wall: wall('20:28') } }
  });
  // what the game widgets show of the sample rally, in which the systems are off (as in every rally until its rulebook has them)
  let played: SF.RallyFrameGame | null = null;
  const game = () => (played ||= gameFrame('now', gameEvent()).frame.game);
  /** the frame of a moment of the night with other facts in its event */
  function gameFrame(name: SF.RallySampleMoment, event: Partial<SF.RallyEvent>): { frame: SF.RallyFrame; nowUs: number } {
    const m = moment(name, event);
    return { frame: F.create(source(m.hall)).frame(m.nowUs), nowUs: m.nowUs };
  }

  const api = {
    ID,
    gameEvent,
    game,
    gameFrame,
    CARS,
    STAGES,
    CLASSES,
    MOMENTS,
    wall,
    usOf,
    hall,
    moment,
    frame,
    source,
    records,
    championship,
    devices,
    practice
  };
  root.RallySample = api;
  if (node) module!.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallySample: typeof RallySampleLib;
