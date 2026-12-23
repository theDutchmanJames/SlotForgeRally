// The values of a rally for the tools that show one (SlotForge Rally): the text variables, the values of a canvas widget, the fields of a colour rule, the
// cells of a leaderboard row, Order by, and the numbers a chart is drawn from. All are read from the rally frame (rallyframe.ts): of one stage and the car
// on it, of one car (a row), or of the whole event. read() gives plain values (times in seconds, null when there is none), text() how one is written.
const RallyValuesLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const F: typeof RallyFrameLib = node ? require!('./rallyframe.js') : root.RallyFrame;
  const U: typeof RallyUnitsLib = node ? require!('./rally/units.js') : root.RallyUnits;
  const Sp: typeof SpeedLib = node ? require!('./speed.js') : root.Speed;
  type Frame = SF.RallyFrame;
  type Stage = SF.RallyFrameStage;
  type Kind = SF.RallyValueSpec['kind'];
  type V = SF.RallyValueSpec;
  const US = 1000000;

  const v = (key: string, label: string, group: string, kind: Kind, sample: unknown, more: Partial<V> = {}): V => ({ key, label, group, kind, sample, scope: 'stage', ...more }); // prettier-ignore
  const car = { row: true }, // (a car has it without a stage: a cell of a row)
    event = { scope: 'event' as const };
  const CATALOG: V[] = [
    // ---- the stage ----
    v('stage', 'Stage number', 'Stage', 'number', 4),
    v('stagename', 'Stage name', 'Stage', 'text', 'Snow Pass'),
    v('stagetype', 'Stage type (Lap loop, Hillclimb …)', 'Stage', 'text', 'Lap loop'),
    v('stagelength', 'Stage length (m)', 'Stage', 'number', 8.9, { unit: 'm' }),
    v('surface', 'Surface', 'Stage', 'text', 'snow'),
    v('state', 'Run state (Car called, Running, Finished …)', 'Stage', 'text', 'Running'),
    v('group', 'Group on this stage', 'Stage', 'text', 'A'),
    v('maxtime', 'Max time of the stage', 'Stage', 'time', 120, { unit: 's' }),
    v('stageruns', 'Runs done on this stage', 'Stage', 'number', 11),
    v('stagerunsleft', 'Runs to go on this stage', 'Stage', 'number', 11),
    v('late', 'Minutes the group is late', 'Stage', 'number', 4, { unit: 'min' }),
    // ---- the car ----
    v('carno', 'Car number', 'Driver & car', 'number', 12, car),
    v('name', 'Driver name', 'Driver & car', 'text', 'Sanne de Vries', car),
    v('nickname', 'Nickname', 'Driver & car', 'text', 'Sanne', car),
    v('callsign', 'Callsign', 'Driver & car', 'text', 'SVR', car),
    v('team', 'Team name', 'Driver & car', 'text', 'Team Noord', car),
    v('car', 'Slotcar', 'Driver & car', 'text', 'Peugeot 205 T16', car),
    v('make', 'Car make', 'Driver & car', 'text', 'Peugeot', car),
    v('class', 'Class', 'Driver & car', 'text', '80s & 90s', car),
    v('drivergroup', 'Group of the driver', 'Driver & car', 'text', 'A', car),
    v('junior', 'Junior', 'Driver & car', 'yes', false, car),
    v('drivertags', 'Tags of the driver', 'Driver & car', 'text', 'newcomer', car),
    v('club', 'Club of the driver', 'Driver & car', 'text', 'SRC Noord', car),
    // ---- the run ----
    v('time', 'Stage time (running, then held)', 'Run', 'time', 34.17, { unit: 's' }),
    v('timeleft', 'Time left until the max time', 'Run', 'time', 85.83, { unit: 's' }),
    v('lap', 'Lap the car is on', 'Run', 'number', 3),
    v('laps', 'Laps of the run', 'Run', 'number', 4),
    v('lapstogo', 'Laps to go', 'Run', 'number', 2),
    v('distancetogo', 'Distance to go (m)', 'Run', 'number', 14.2, { unit: 'm' }),
    v('laptime', 'Current lap', 'Run', 'time', 10.21, { unit: 's' }),
    v('lastlap', 'Last lap', 'Run', 'time', 11.86, { unit: 's' }),
    v('bestlap', 'Best lap of the run', 'Run', 'time', 11.86, { unit: 's' }),
    v('avglap', 'Average lap of the run', 'Run', 'time', 11.98, { unit: 's' }),
    v('medlap', 'Median lap of the run', 'Run', 'time', 11.98, { unit: 's' }),
    v('speed', 'Average speed of the run (as App Settings says)', 'Run', 'number', 78),
    v('speedunit', 'The unit of that speed (km/h or mph)', 'Run', 'text', 'km/h'),
    v('penalty', 'Penalty on this run', 'Run', 'time', 5, { unit: 's' }),
    v('penalties', 'Penalties in the rally total', 'Places', 'time', 10, { unit: 's', ...car }),
    v('turn', 'Turn in the group (4 of 7)', 'Run', 'text', '4 of 7'),
    ...[1, 2, 3, 4].map(n => v('split' + n, `Split ${n} (or lap ${n})`, 'Splits', 'time', [12.1, 23.96, 36.12, 48.21][n - 1], { unit: 's' })), // prettier-ignore
    v('lastsplit', 'Last split passed', 'Splits', 'time', 23.96, { unit: 's' }),
    v('delta', 'Delta to the stage best (at the last split)', 'Splits', 'gap', 0.13, { unit: 's' }),
    v('deltaclass', 'Delta to the class best', 'Splits', 'gap', 0.13, { unit: 's' }),
    v('deltapb', 'Delta to the personal best', 'Splits', 'gap', -0.2, { unit: 's' }),
    v('deltarecord', 'Delta to the stage record (at the finish)', 'Splits', 'gap', 0.7, { unit: 's' }),
    // ---- places ----
    v('position', 'Place on the stage (projected, then the result)', 'Places', 'place', 2),
    v('classposition', 'Place in class on the stage', 'Places', 'place', 2),
    v('overall', 'Place in the rally', 'Places', 'text', '4', car),
    v('overallclass', 'Place in class in the rally', 'Places', 'place', 2, car),
    v('total', 'Rally total (penalties and max times in it)', 'Places', 'total', 122.64, { unit: 's', ...car }),
    v('gap', 'Gap to the rally leader', 'Places', 'text', '+2.85', car),
    v('gapfront', 'Gap to the car in front', 'Places', 'gap', 0.93, { unit: 's', ...car }),
    v('gapclass', 'Gap to the class leader', 'Places', 'text', '+2.14', car),
    v('stagesdone', 'Stages done', 'Places', 'number', 3, car),
    v('stagewins', 'Stage bests', 'Places', 'number', 0, car),
    v('points', 'Championship points after this round', 'Places', 'number', 43, car),
    ...[1, 2, 3, 4, 5, 6, 7, 8].map(n => v('stage' + n, `Time on stage ${n}`, 'Stage times', 'text', '43.40', car)),
    // ---- records ----
    v('stagebest', 'Best of the event on this stage', 'Records', 'time', 47.66, { unit: 's' }),
    v('stagebestby', 'Who set it', 'Records', 'text', 'Lotte Visser'),
    v('classbest', 'Best of the class on this stage', 'Records', 'time', 47.66, { unit: 's' }),
    v('record', 'Stage record', 'Records', 'time', 47.05, { unit: 's' }),
    v('recordby', 'Who holds it', 'Records', 'text', 'Sanne de Vries'),
    v('classrecord', 'Stage record of the class', 'Records', 'time', 47.05, { unit: 's' }),
    v('pb', 'Personal best on this stage', 'Records', 'time', 47.05, { unit: 's' }),
    // ---- yes or no ----
    v('running', 'The clock runs', 'Marks', 'yes', true),
    v('maxed', 'Max time', 'Marks', 'yes', false),
    v('dnf', 'DNF', 'Marks', 'yes', false),
    v('void', 'Void, waits for a re-run', 'Marks', 'yes', false),
    v('isstagebest', 'Stage best', 'Marks', 'yes', false),
    v('isclassbest', 'Class best', 'Marks', 'yes', false),
    v('ispb', 'Personal best', 'Marks', 'yes', false),
    v('isrecord', 'Stage record', 'Marks', 'yes', false),
    // ---- who is next ----
    v('nextno', 'Next car: number', 'Next', 'number', 3),
    v('nextname', 'Next car: driver', 'Next', 'text', 'Pieter Jansen'),
    v('nextcar', 'Next car: slotcar', 'Next', 'text', 'Subaru Impreza Rally'),
    v('nextname2', 'The car after that', 'Next', 'text', 'Jeroen Bakker'),
    v('marshal', 'Who marshals now', 'Next', 'text', 'Pieter Jansen'),
    v('marshalnext', 'Who marshals after that', 'Next', 'text', 'Jeroen Bakker'),
    // ---- the event ----
    v('event', 'Event name', 'Event', 'text', 'Winter Stages – Club Night 3', event),
    v('date', 'Date', 'Event', 'text', '22 Dec 2026', event),
    v('timeofday', 'Time of day', 'Event', 'text', '20:42', event),
    v('elapsed', 'Elapsed time of the event (from the first call)', 'Event', 'since', 6176, { unit: 's', ...event }),
    v('stages', 'Number of stages', 'Event', 'number', 5, event),
    v('after', 'Stages every group has done', 'Event', 'number', 3, event),
    v('runs', 'Runs done', 'Event', 'number', 74, event),
    v('runsof', 'Runs in all', 'Event', 'number', 110, event),
    v('runsleft', 'Runs to go', 'Event', 'number', 36, event),
    v('onstage', 'Stages running now', 'Event', 'number', 2, event),
    v('results', 'Results: provisional or final', 'Event', 'text', 'provisional', event),
    v('leader', 'Leader of the rally', 'Event', 'text', 'Pieter Jansen', event),
    v('leadertotal', "The leader's total", 'Event', 'total', 119.79, { unit: 's', ...event }),
    v('classleaders', 'Class leaders', 'Event', 'text', 'Modern Pieter Jansen · 80s & 90s Lotte Visser · Classic Jeroen Bakker', event),
    v('slot', 'Rotation slot now', 'Groups', 'number', 4, event),
    v('slots', 'Number of slots', 'Groups', 'number', 5, event),
    v('slotleft', 'Time left in the slot', 'Groups', 'left', 724, { unit: 's', ...event }),
    v('nextslot', 'Start of the next slot', 'Groups', 'text', '21:00', event),
    v('nextgroups', 'Where the groups go next', 'Groups', 'text', 'A → 5 · B → 4 · C → 3 · D → 2', event)
  ];
  const BY = new Map(CATALOG.map(x => [x.key, x]));
  const GROUPS: Record<string, string> = {
    Stage: '#e08a2e', 'Driver & car': '#69bcd2', Run: '#82aaf6', Splits: '#5fcac3', Places: '#e7bb31', 'Stage times': '#b4bdc9',
    Records: '#b896ec', Marks: '#de966f', Next: '#50be7b', Event: '#77b5df', Groups: '#e885b9'
  }; // prettier-ignore
  const of = (scope: 'stage' | 'event' | 'row') =>
    CATALOG.filter(x => (scope === 'row' ? x.row : scope === 'event' ? x.scope === 'event' : true));
  const vars = (scope: 'stage' | 'event'): [string, string][] => of(scope).map(x => [x.key, x.label]);

  const TYPE: Record<string, string> = { lapLoop: 'Lap loop', pointToPoint: 'Hillclimb', crossover: 'Crossover', longLoop: 'Long loop' };
  const STATE: Record<SF.RallyDeskState, string> = { Idle: 'Idle', CarCalled: 'Car called', Practice: 'Practice', Ready: 'Ready', Countdown: 'Countdown', JumpStart: 'Jump start', Running: 'Running', Finished: 'Finished', MaxTime: 'Max time', DNF: 'DNF', Void: 'Re-run', Closed: 'Stage closed' }; // prettier-ignore
  const sec = (us: number | null | undefined) => (us === null || us === undefined ? null : us / US);
  const hhmm = (f: Frame, wall: number | null | undefined) => (wall == null ? null : new Date(wall + ((f.timing as { zoneMin?: number }).zoneMin || 0) * 60000).toISOString().slice(11, 16)); // prettier-ignore
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const day = (s: string) => {
    const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(s);
    return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : s;
  };
  const median = (list: number[]) => {
    const a = [...list].sort((x, y) => x - y),
      m = a.length >> 1;
    return a.length ? (a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2) : null;
  };
  // real metres of a whole run
  const metres = (s: Stage) => s.lengthM * (s.type === 'crossover' ? 2 * s.laps : s.type === 'lapLoop' ? s.laps : 1);

  // The average speed of the finished run on a stage, in the unit and of the kind of App Settings (Display and units), or as a widget chooses it: whole at
  // scale, in tenths for the model itself (3.8 km/h). null: no finished run, or the stage has no length.
  interface SpeedSet {
    speedUnit?: string;
    speedKind?: string;
  }
  const NONE: SpeedSet = {};
  const settings = (): SpeedSet => (typeof state !== 'undefined' && (state?.settings as SpeedSet)) || NONE;
  function speed(s: Stage | null, own: SpeedSet = {}): { value: number; unit: string } | null {
    const r = s?.run?.result;
    if (!s || r?.status !== 'ok' || !r.measuredUs) return null;
    const set = { ...settings(), ...own } as { speedUnit?: string; speedKind?: string },
      real = Sp.kmh(metres(s), r.measuredUs / 1000),
      big = Sp.speedKind(set) === 'scale',
      unit = Sp.unitOf(set);
    if (real === null) return null;
    const n = Sp.toUnit(big ? real * (s.scale || 32) : real, unit),
      value = big ? Math.round(n) : Math.round(n * 10) / 10;
    return value ? { value, unit: Sp.unitName(unit) } : null;
  }

  const speedUnit = () => Sp.unitName(Sp.unitOf(settings()));

  type Values = Record<string, any>; // any: a number, a text, yes or no, or null, by its key
  // ---- one car in the rally ----
  function carValues(f: Frame, id: string | null | undefined, out: Values) {
    const c = id ? f.cars[id] : null;
    if (!id || !c) return;
    const r = f.standings.overall.find(x => x.entryId === id),
      k = f.standings.classes[c.classId]?.find(x => x.entryId === id),
      cells = f.cells[id] || [],
      gap = (x: SF.RallyFrameRow | undefined) => (!x || x.pos === null ? null : x.progress && x.block ? x.progress : x.pos === 1 ? 'Leader' : text(f, 'gapfront', sec(x.gapUs))); // prettier-ignore
    Object.assign(out, {
      carno: c.no,
      name: c.name,
      nickname: c.nickname || c.name,
      callsign: c.callsign || c.name.split(/\s+/).map(x => x[0]).join('').toUpperCase(), // prettier-ignore
      team: c.team || null,
      car: c.car || null,
      make: c.make || null,
      class: f.classes.find(x => x.id === c.classId)?.name ?? null,
      drivergroup: c.group,
      junior: c.junior,
      drivertags: c.tags?.join(', ') || null,
      club: c.club || null,
      overall: r?.label || null,
      overallclass: r?.classPos ?? null,
      total: r && r.totalUs ? sec(r.totalUs) : null,
      gap: gap(r),
      gapfront: r?.frontUs ? sec(r.frontUs) : null,
      gapclass: gap(k),
      stagesdone: r?.done ?? 0,
      stagewins: cells.filter(x => x.win).length,
      penalties: cells.length ? sec(cells.reduce((n, x) => n + x.penaltyUs, 0)) : null,
      points: f.champ?.drivers.find(d => d.name === c.name)?.total ?? null
    });
    cells.forEach((x, i) => (out['stage' + (i + 1)] = x.status ? (x.us === null ? x.status : U.fmtStage(x.us, f.timing) + (x.status === 'MT' ? ' MT' : '')) : null)); // prettier-ignore
  }
  // ---- the event ----
  function eventValues(f: Frame, nowUs: number, out: Values) {
    const e = f.event,
      wall = F.wallAt(f, nowUs),
      lead = f.standings.overall.find(r => r.pos === 1 && !r.block);
    Object.assign(out, {
      event: e.name,
      date: day(e.date),
      timeofday: hhmm(f, wall),
      elapsed: F.elapsed(f, nowUs),
      stages: f.stages.length,
      after: e.after,
      runs: e.runs,
      runsof: e.runsOf,
      runsleft: e.runsOf - e.runs,
      onstage: f.stages.filter(s => ['Countdown', 'JumpStart', 'Running'].includes(s.state)).length,
      results: e.stamp,
      leader: lead ? f.cars[lead.entryId].name : null,
      leadertotal: lead ? sec(lead.totalUs) : null,
      classleaders: f.classes.flatMap(c => { const r = f.standings.classes[c.id]?.find(x => x.pos === 1); return r ? [`${c.name} ${f.cars[r.entryId].name}`] : []; }).join(' · ') || null, // prettier-ignore
      slot: f.slot?.n ?? null,
      slots: f.slot?.of ?? null,
      slotleft: f.slot ? Math.max(0, (f.slot.endWall - wall) / 1000) : null,
      nextslot: hhmm(f, f.slot?.nextWall),
      nextgroups: f.slot?.moves.map(m => `${m.group} → ${m.stage}`).join(' · ') || null
    });
  }
  // ---- a stage and the car on it ----
  function stageValues(f: Frame, s: Stage, nowUs: number, out: Values) {
    const r = s.run,
      res = r?.result,
      id = r?.entryId,
      c = id ? f.cars[id] : null,
      done = r?.points.filter(p => p.state === 'done') || [],
      last = done[done.length - 1],
      laps = (r?.points || []).flatMap(p => (p.lapUs === null ? [] : [p.lapUs])),
      // (only home practice knows the personal best at every split)
      pbUs = f.practice?.pbUs != null && f.practice.pbUs === r?.pbUs ? f.practice.pbPoints.find(p => p.key === last?.key)?.us : undefined, // prettier-ignore
      us = r && r.clock.mode !== 'zero' ? F.clockUs(s, nowUs) : null,
      loop = s.type !== 'pointToPoint' && s.laps > 1,
      left = r && loop && s.state === 'Running' ? r.laps - r.lap + 1 : null,
      next = (s.next.length ? s.next : s.nextGroup?.first || []).map(x => f.cars[x]);
    Object.assign(out, {
      stage: s.stage,
      stagename: s.name,
      stagetype: s.type === 'pointToPoint' && s.splits < 2 ? 'Sprint' : TYPE[s.type],
      stagelength: s.lengthM || null,
      surface: s.surface,
      state: s.held ? 'Held' : s.state === 'Idle' && s.nextGroup ? 'Free this slot' : STATE[s.state],
      group: s.group,
      maxtime: sec(s.maxUs),
      stageruns: s.runs,
      stagerunsleft: s.of - s.runs,
      late: s.lateMin,
      time: sec(us),
      timeleft: sec(F.leftUs(s, nowUs)),
      lap: r && loop ? r.lap : null,
      laps: loop ? s.laps : null,
      lapstogo: left,
      distancetogo: r && s.state === 'Running' && s.lengthM ? Math.round((metres(s) * (loop ? left! : 1 - done.length / Math.max(1, r.points.length))) / (loop ? s.laps : 1) * 10) / 10 : null, // prettier-ignore
      laptime: loop && s.state === 'Running' && r?.lapStartUs != null ? sec(Math.max(0, nowUs - r.lapStartUs)) : null,
      lastlap: loop ? sec(laps[laps.length - 1]) : null,
      bestlap: loop && laps.length ? sec(Math.min(...laps)) : null,
      avglap: loop && laps.length ? sec(laps.reduce((a, b) => a + b, 0) / laps.length) : null,
      medlap: loop ? sec(median(laps)) : null,
      speed: speed(s)?.value ?? null,
      speedunit: speedUnit(),
      penalty: res ? sec(res.penalties.reduce((n, p) => n + (p.removed ? 0 : p.us), 0)) || null : null,
      turn: id && s.order.includes(id) ? `${s.order.indexOf(id) + 1} of ${s.order.length}` : null,
      lastsplit: last ? sec(last.us) : null,
      delta: res ? sec(res.gapUs) : r?.projected ? sec(r.projected.gapUs) : null,
      deltaclass: res ? sec(res.classGapUs) : r?.projected ? sec(r.projected.classGapUs) : null,
      deltapb: res?.us != null && r?.pbUs != null ? sec(res.us - r.pbUs) : last?.us != null && pbUs !== undefined ? sec(last.us - pbUs) : null, // prettier-ignore
      deltarecord: res?.us != null && s.record ? sec(res.us - s.record.us) : null,
      position: res?.pos ?? r?.projected?.pos ?? null,
      classposition: res?.classPos ?? r?.projected?.classPos ?? null,
      stagebest: sec(s.best?.us),
      stagebestby: s.best ? f.cars[s.best.entryId].name : null,
      classbest: c ? sec(s.classBest[c.classId]?.us) : null,
      record: sec(s.record?.us),
      recordby: s.record?.name ?? null,
      classrecord: c ? sec(s.classRecords[c.classId]?.us) : null,
      pb: sec(r?.pbUs),
      running: s.state === 'Running',
      maxed: s.state === 'MaxTime',
      dnf: s.state === 'DNF',
      void: s.state === 'Void',
      isstagebest: !!res?.stageBest,
      isclassbest: !!res?.classBest,
      ispb: !!res?.pb,
      isrecord: !!res?.record,
      nextno: next[0]?.no ?? null,
      nextname: next[0]?.name ?? null,
      nextcar: next[0]?.car ?? null,
      nextname2: next[1]?.name ?? null,
      marshal: (s?.marshal?.now && f.cars[s.marshal.now]?.name) || null,
      marshalnext: (s?.marshal?.next && f.cars[s.marshal.next]?.name) || null
    });
    [1, 2, 3, 4].forEach(n => (out['split' + n] = sec(r?.points[n - 1]?.us)));
    carValues(f, id, out);
  }
  // Everything at a moment. s: the stage (null: only the event), entryId: a car of its own (a row) in place of the one on the stage. What there is no value
  // for is null, so a rule can ask whether it is there.
  function read(f: Frame, s: Stage | null, nowUs: number, entryId?: string | null): Values {
    const out: Values = Object.fromEntries(CATALOG.map(x => [x.key, null]));
    Object.defineProperty(out, 'timing', { value: f.timing }); // (how the times are written: text() asks for it)
    eventValues(f, nowUs, out);
    if (s) stageValues(f, s, nowUs, out);
    if (entryId) {
      // (a row is about its car: the stage it is on now, if it is on one)
      const on = f.stages.find(x => x.run?.entryId === entryId);
      if (on && !s) stageValues(f, on, nowUs, out);
      carValues(f, entryId, out);
    }
    return out;
  }

  const mmss = (n: number) => `${Math.floor(Math.ceil(n) / 60)}:${String(Math.ceil(n) % 60).padStart(2, '0')}`;
  const since = (n: number) => `${Math.floor(n / 3600)}:${String(Math.floor(n / 60) % 60).padStart(2, '0')}:${String(Math.floor(n) % 60).padStart(2, '0')}`; // prettier-ignore
  // a value as it is written ('' : none); times follow the rulebook's decimals unless dp says otherwise
  function text(f: Pick<Frame, 'timing'>, key: string, x: unknown, dp?: number): string {
    if (x === null || x === undefined || x === '') return '';
    const k = BY.get(key)?.kind,
      how = { ...f.timing, ...(dp !== undefined && dp >= 0 ? { dp: dp || 1 } : {}) };
    if (typeof x === 'number' && k) {
      if (k === 'time') return U.fmtStage(Math.round(x * US), how).replace('-', '\u2212');
      if (k === 'total') return U.fmtTotal(Math.round(x * US), how);
      if (k === 'gap') return U.fmtGap(Math.round(x * US), how).replace('-', '\u2212');
      if (k === 'left') return mmss(x);
      if (k === 'since') return since(x);
      if (k === 'place') return String(x);
    }
    if (typeof x === 'boolean') return x ? 'Yes' : 'No';
    return String(x);
  }
  const DASH = '–';
  // every variable as text, for {words} in a text
  const texts = (f: Frame, values: Values): Record<string, string> => Object.fromEntries(CATALOG.map(x => [x.key, text(f, x.key, values[x.key]) || DASH])); // prettier-ignore

  // ---- the rows of a board ----
  // Order by: the keys, what is best, and the value of a car. 'position' is the order of the standings.
  const ORDER: { key: string; label: string; best?: 'low' | 'high'; text?: boolean; top: string }[] = [
    { key: 'position', label: 'Place in the rally', top: 'the leader of the rally' },
    { key: 'class', label: 'Class, then total', top: 'the first class, its leader first' },
    { key: 'total', label: 'Total time', best: 'low', top: 'the lowest total' },
    ...[1, 2, 3, 4, 5, 6, 7, 8].map(n => ({ key: 'stage' + n, label: `Time on stage ${n}`, best: 'low' as const, top: `the fastest on stage ${n}` })), // prettier-ignore
    { key: 'carno', label: 'Car number', best: 'low', top: 'the lowest number' },
    { key: 'group', label: 'Group, then run order', top: 'group A, in the order they run' },
    { key: 'points', label: 'Championship points', best: 'high', top: 'the most points' }
  ];
  function order(f: Frame, rows: SF.RallyFrameRow[], key: string, worst = false): SF.RallyFrameRow[] {
    if (!key || key === 'position' || !ORDER.some(o => o.key === key)) return worst ? [...rows].reverse() : rows;
    const at = new Map(rows.map((r, i) => [r.entryId, i])),
      n = Number(/^stage(\d)$/.exec(key)?.[1]) - 1,
      classes = f.classes.map(c => c.id),
      turn = (id: string) => f.stages.find(s => s.order.includes(id))?.order.indexOf(id) ?? 99;
    const value = (r: SF.RallyFrameRow): number | null => {
      const c = f.cars[r.entryId];
      if (n >= 0) return f.cells[r.entryId]?.[n]?.us ?? null;
      if (key === 'total') return r.pos === null ? null : r.totalUs;
      if (key === 'carno') return c.no;
      if (key === 'class') return classes.indexOf(c.classId);
      if (key === 'group') return (c.group ? c.group.charCodeAt(0) : 999) * 1000 + turn(r.entryId);
      const p = f.champ?.drivers.find(d => d.name === c.name)?.total;
      return p === undefined ? null : -p;
    };
    return [...rows].sort((a, b) => {
      const x = value(a),
        y = value(b);
      if ((x === null) !== (y === null)) return x === null ? 1 : -1; // (no value: at the bottom, whichever end is on top)
      return (x === null || x === y ? 0 : (x - y!) * (worst ? -1 : 1)) || at.get(a.entryId)! - at.get(b.entryId)!;
    });
  }
  // what a row can be coloured for: every state the car is in, strongest first (the keys of rows.ts RALLY_STATES)
  function rowStates(f: Frame, r: SF.RallyFrameRow): string[] {
    const cells = f.cells[r.entryId] || [],
      on = f.stages.find(s => s.run?.entryId === r.entryId),
      out: string[] = [];
    if (['NC', 'EXC', 'WD', 'DNS'].includes(r.status) || cells.some(c => c.status === 'DNF')) out.push('dnf');
    if (cells.some(c => c.status === 'MT')) out.push('max');
    if (on?.run?.result && !on.run.result.accepted) out.push('prov');
    if (on) out.push('pit');
    if (cells.some(c => c.penaltyUs > 0)) out.push('pen');
    if (r.pos === 1 && !r.block) out.push('leader');
    if (r.classPos === 1 && !r.block) out.push('class');
    if (cells.length && cells.every(c => c.status)) out.push('done');
    return out;
  }

  // ---- charts ----
  // The state chartwidgets.ts draws from: a "lap" is a stage, in the order of the event. metric: the stage times, the gap to the stage best, or the gap to
  // the leader after each stage.
  // The cars a chart is asked for (chartwidgets.ts CARS), in the order of the standings; `none` says why there are none, `say` what is not there.
  // sample: a preview; the class, group or numbers of the club are not in the sample rally, so it takes one of its own and says so.
  interface CarChoice {
    drivers: string;
    count: number | null;
    classId: string;
    group: string;
    numbers: string;
    sample?: boolean;
  }
  function chosen(f: Frame, p: CarChoice): { ids: string[]; none?: string; say?: string; members?: string[] } {
    const ranked = f.standings.overall.filter(r => r.pos !== null).map(r => r.entryId),
      of = (test: (c: SF.RallyFrameCar) => boolean) => ranked.filter(id => test(f.cars[id])).slice(0, p.count ?? 8),
      same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
    if (p.drivers === 'class') {
      const real = f.classes.find(c => c.id === p.classId) || f.classes.find(c => same(c.name, p.classId)),
        c = real || (p.sample ? f.classes[0] : undefined);
      if (!c) return { ids: [], none: p.classId ? 'This rally does not have the chosen class' : 'Choose a class for this chart' };
      const ids = of(x => x.classId === c.id);
      return { ids, members: ranked.filter(id => f.cars[id].classId === c.id), ...(ids.length || !ranked.length ? {} : { none: `No car of ${c.name} has a place yet` }), ...(real || !p.classId ? {} : { say: `The sample rally does not have this class: it shows ${c.name}.` }) }; // prettier-ignore
    }
    if (p.drivers === 'group') {
      const all = Object.values(f.cars).flatMap(c => c.group || []),
        real = all.find(g => same(g, p.group)),
        g = real || (p.sample ? all.sort()[0] : undefined);
      if (!g) return { ids: [], none: `This rally does not have group ${p.group}` };
      const ids = of(x => x.group === g);
      return { ids, ...(ids.length || !ranked.length ? {} : { none: `No car of group ${g} has a place yet` }), ...(real ? {} : { say: `The sample rally does not have group ${p.group}: it shows group ${g}.` }) }; // prettier-ignore
    }
    // (these two also take a car without a place yet: at the end)
    const sorted = (ids: string[]) => [...ranked.filter(id => ids.includes(id)), ...ids.filter(id => !ranked.includes(id))];
    if (p.drivers === 'stage') {
      const ids = sorted([...new Set(f.stages.flatMap(s => s.run?.entryId || []))]).filter(id => f.cars[id]);
      return { ids: ids.slice(0, p.count ?? 8), ...(ids.length ? {} : { none: 'No car is on a stage now' }) };
    }
    if (p.drivers === 'hand') {
      const asked = [...new Set((p.numbers.match(/\d+/g) || []).map(Number))],
        by = new Map(Object.entries(f.cars).map(([id, c]) => [c.no, id])),
        lost = asked.filter(n => !by.has(n)),
        ids = sorted(asked.flatMap(n => by.get(n) || [])).slice(0, 20);
      if (!asked.length) return { ids: [], none: 'Type the numbers of the cars for this chart' };
      const out = lost.length ? `Not in ${p.sample ? 'the sample' : 'this'} rally: car ${lost.join(', ')}.` : '';
      return { ids, ...(ids.length ? {} : { none: out }), ...(out ? { say: out } : {}) };
    }
    return { ids: p.drivers === 'all' ? of(() => true) : ranked.slice(0, 8) };
  }
  function chart(
    f: Frame,
    metric: string,
    limit = 8,
    pick: CarChoice | null = null
  ): {
    chartNone?: string;
    chartSay?: string;
    chartClass?: string[];
    eng: { cars: unknown[]; rivals: unknown[] };
    track: { targetLap: number | null };
    places?: SF.RallyPlaces;
    stageBests: (number | null)[];
  } {
    const list = f.standings.overall.filter(r => r.pos !== null).slice(0, 8 * Math.ceil(limit / 8)),
      who = pick && chosen(f, pick),
      ids = who ? who.ids : list.map(r => r.entryId),
      field = pick ? f.standings.overall.map(r => r.entryId) : ids,
      place = new Map(f.standings.overall.map((r, i) => [r.entryId, i])),
      // (the colour of a car: by its number among all cars of the rally, so it is the same in every selection and wherever the car stands)
      colour = new Map(pick ? Object.keys(f.cars).sort((a, b) => f.cars[a].no - f.cars[b].no).map((id, i) => [id, i]) : []); // prettier-ignore
    const ms = (us: number | null) => (us === null ? NaN : Math.max(1, us / 1000));
    const laps = ids.map(id => {
      const cells = f.cells[id] || [];
      let sum = 0;
      return cells.map((c, i) => {
        if (c.us === null) return NaN;
        if (metric === 'gap') return ms(c.us - (f.stages[i].best?.us ?? c.us));
        if (metric !== 'total') return ms(c.us);
        // (after each stage: this car's total against the lowest total of the cars that have run the same stages)
        const all = field.map(x => (f.cells[x] || []).slice(0, i + 1)).filter(x => x.every(y => y.us !== null));
        sum = cells.slice(0, i + 1).every(x => x.us !== null) ? cells.slice(0, i + 1).reduce((a, x) => a + x.us!, 0) : NaN;
        return Number.isNaN(sum) ? NaN : ms(sum - Math.min(...all.map(x => x.reduce((a, y) => a + y.us!, 0))));
      });
    });
    return {
      eng: {
        cars: ids.map((id, i) => ({
          lane: pick ? (place.get(id) ?? 1000 + i) : i,
          ...(pick ? { colour: colour.get(id), no: f.cars[id].no } : {}),
          driverId: id,
          driverName: `${f.cars[id].no} ${f.cars[id].name}`,
          laps: laps[i],
          total: laps[i].reduce((a, b) => a + (Number.isNaN(b) ? 0 : b), 0)
        })),
        rivals: []
      },
      track: { targetLap: null },
      places: f.standings.places,
      ...(who ? { chartNone: who.none, chartSay: who.say, chartClass: who.members } : {}),
      stageBests: f.stages.map(s => (s.best ? s.best.us / 1000000 : null))
    };
  }

  const api = {
    CATALOG,
    BY,
    GROUPS,
    DASH,
    of,
    vars,
    read,
    text,
    texts,
    ORDER,
    order,
    rowStates,
    chart,
    speed,
    speedUnit,
    since,
    settings,
    STATE
  };
  root.RallyValues = api;
  if (node) module!.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallyValues: typeof RallyValuesLib;
