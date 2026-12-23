// Timing's own widgets in a rally (SlotForge Rally): the driver, car, time and place widgets, the ten clocks, the state as a flag, the delta timers, custom
// texts and pictures, canvas widgets, charts and leaderboard rows read the rally frame (S.rally) through rallyvalues.ts. A widget that was "per lane" is
// about the car on a stage and has the stage choice of the Rally widgets. register() names them for a rally, gives them the settings that count here, and
// takes what only means something in a lap race out of the lists: an old layout keeps those widgets, the lap race still draws them.
const RallyAdaptLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const V: typeof RallyValuesLib = node ? require!('./rallyvalues.js') : root.RallyValues;
  const F: typeof RallyFrameLib = node ? require!('./rallyframe.js') : root.RallyFrame;
  const Wd = () => (node ? require!('./widgets.js') : root.Widgets);
  const RW = (): typeof RallyWidgetsLib => (node ? require!('./rallywidgets.js') : root.RallyWidgets);
  type Shared = Partial<SF.RallyShared> & Record<string, any>; // any: what Timing's own state brings along (chart designs, row designs, picture sets)
  type Out = { html: string; color?: string; bg?: string; tick?: (el: HTMLElement) => void; components?: unknown[]; gone?: boolean };
  type Opt = SF.WidgetOptionSpec & Record<string, unknown>;

  // ---- the widgets ----
  const pick = (key: string, label: string, choices: [string, string][], dflt = choices[0][0]): Opt => ({ key, label, type: 'select', choices, default: dflt }) as unknown as Opt; // prettier-ignore
  const tick = (key: string, label: string, dflt: boolean): Opt => ({ key, label, type: 'checkbox', default: dflt }) as unknown as Opt;
  const DP = pick('dp', 'Decimals', [['', "The rulebook's"], ['1', '0.1'], ['2', '0.01'], ['3', '0.001']]); // prettier-ignore
  const WHERE = (standard: string) => pick('of', 'Place', [['stage', 'On the stage'], ['class', 'In class on the stage'], ['overall', 'In the rally'], ['overallclass', 'In class in the rally']], standard); // prettier-ignore
  const GAP = [
    pick('to', 'Gap to', [
      ['leader', 'The rally leader'],
      ['front', 'The car in front'],
      ['class', 'The class leader']
    ])
  ];
  // type: [folder, name in a rally, its settings (null: Timing's own stay), the value it shows]
  const KINDS: Record<string, [string, string, Opt[] | null, string?]> = {
    clock: ['Clocks', 'Stage Clock, ten styles', [
      pick('what', 'Time', [['time', 'Stage time'], ['left', 'Time left until the max time'], ['lap', 'Current lap'], ['day', 'Time of day'], ['event', 'Elapsed time of the event'], ['slot', 'Time left in the slot']]),
      DP
    ]],
    flag: ['Clocks', 'Stage Status as a flag', null],
    name: ['Driver', 'Driver Name', null, 'name'],
    nickname: ['Driver', 'Driver Nickname', null, 'nickname'],
    callsign: ['Driver', 'Driver Callsign', null, 'callsign'],
    avatar: ['Driver', 'Driver Avatar', null],
    driverflag: ['Driver', 'Driver Flag', null],
    lanecolor: ['Driver', 'Stage or Class Colour', [pick('of', 'Colour of', [['stage', 'The stage'], ['class', 'The class of the car']])]],
    teamname: ['Driver', 'Team Name', [], 'team'],
    teampicture: ['Driver', 'Team Picture', null],
    carpicture: ['Slotcar', 'Slotcar Picture', null],
    makelogo: ['Slotcar', 'Car Make Logo', null],
    carname: ['Slotcar', 'Slotcar Name', null, 'car'],
    speed: ['Slotcar', 'Average Stage Speed', [
      pick('kind', 'Speed', [['', 'As App Settings says'], ['scale', 'Scale speed'], ['model', 'Speed of the model']]),
      pick('unit', 'Unit', [['', 'As App Settings says'], ['kmh', 'km/h'], ['mph', 'mph']]),
      tick('showUnit', 'Show the unit', true)
    ], 'speed'],
    classname: ['Slotcar', 'Class', [], 'class'],
    laptime: ['Times and records', 'Current Lap', [DP], 'laptime'],
    lastlap: ['Times and records', 'Laps of the Run', [DP, tick('lapNumbers', 'Lap numbers', true)]],
    bestlap: ['Times and records', 'Best Lap of the Run', [DP], 'bestlap'],
    avglap: ['Times and records', 'Average Lap of the Run', [DP], 'avglap'],
    medlap: ['Times and records', 'Median Lap of the Run', [DP], 'medlap'],
    lap: ['Times and records', 'Lap Number', []],
    lapstogo: ['Times and records', 'Laps to Go', [], 'lapstogo'],
    distleft: ['Times and records', 'Distance to Go', [], 'distancetogo'],
    totaltime: ['Times and records', 'Rally Total', [DP], 'total'],
    penalty: ['Times and records', 'Time Penalties', [
      pick('what', 'Shows', [['run', 'On this run'], ['total', 'In the rally total'], ['both', 'Both']])
    ], 'penalty'],
    recordlap: ['Times and records', 'Personal Best on the Stage', [DP], 'pb'],
    sessionrecord: ['Times and records', 'Best of the Event on the Stage', [tick('showName', 'Show who set it', true), DP], 'stagebest'],
    trackrecord: ['Times and records', 'Stage Record', [tick('showName', 'Show who holds it', true), DP], 'record'],
    sector1: ['Times and records', 'Split 1', [DP], 'split1'],
    sector2: ['Times and records', 'Split 2', [DP], 'split2'],
    sector3: ['Times and records', 'Split 3', [DP], 'split3'],
    position: ['Places and deltas', 'Position', [WHERE('stage')]],
    classposition: ['Places and deltas', 'Class Position', [], 'overallclass'],
    gap: ['Places and deltas', 'Gap', GAP],
    classgap: ['Places and deltas', 'Gap to the Class Leader', [], 'gapclass'],
    champpoints: ['Places and deltas', 'Championship Points', [], 'points'],
    dsessionrecord: ['Places and deltas', 'Delta to the Stage Best', null, 'delta'],
    dbestlap: ['Places and deltas', 'Delta to the Class Best', null, 'deltaclass'],
    drecordlap: ['Places and deltas', 'Delta to the Personal Best', null, 'deltapb'],
    dtrackrecord: ['Places and deltas', 'Delta to the Stage Record', null, 'deltarecord'],
    leaderboard: ['Standings rows', 'Standings in Rows of Your Own', []],
    racechart: ['Charts', 'Rally Chart', null], // (its settings: chartOptions)
    logo: ['Event pictures', 'Logo', null],
    textlane: ['Custom', 'Custom text (of a stage)', null],
    textrace: ['Custom', 'Custom text (event)', null],
    imagelane: ['Custom', 'Custom image (of a stage)', null],
    imagerace: ['Custom', 'Custom image (event)', null],
    pluginlane: ['Plugins', 'Plugin widget (of a stage)', null],
    pluginrace: ['Plugins', 'Plugin widget (event)', null]
  }; // prettier-ignore
  // any value of the list by itself; also a cell of a leaderboard row
  const VALUE = 'rallyvalue';
  const HALL = new Set(['textrace', 'imagerace', 'pluginrace', 'logo', 'leaderboard', 'racechart']);
  const STAGE = new Set([VALUE, ...Object.keys(KINDS).filter(t => !HALL.has(t))]);
  const FOLDERS = ['Rally', 'Clocks', 'Driver', 'Slotcar', 'Times and records', 'Places and deltas', 'Standings rows', 'Charts', 'Event pictures', 'Custom', 'Plugins']; // prettier-ignore

  // ---- what a widget reads ----
  // One reading per frame, stage, car and moment serves every widget that asks for it.
  let last: { f: unknown; now: number; set: unknown; map: Map<string, any> } | null = null; // any: the values, by their keys
  function read(S: Shared, stage: number | null, entryId?: string | null, lane = 0): any {
    const f = S.rally!,
      now = S.nowUs ?? f.at.us;
    // (the settings say in which unit a speed is)
    if (!last || last.f !== f || last.now !== now || last.set !== V.settings()) last = { f, now, set: V.settings(), map: new Map() };
    const key = `${stage}/${lane}|${entryId || ''}`;
    if (!last.map.has(key)) last.map.set(key, V.read(f, F.deskAt(f, stage, lane), now, entryId));
    return last.map.get(key);
  }
  // (two cars at once: the lane the widget is set to)
  const laneOf = (w: { opt?: Record<string, unknown> }) => Number(w.opt?.stageLane) || 0;
  /** the values of a widget: of its stage, of the car of its row, or of the event */
  function values(w: any, S: Shared): any {
    // any: a widget (its options are read by key); a cell of a row brings entryId
    if (w.entryId) return read(S, null, w.entryId);
    return read(S, STAGE.has(w.type) || RW().isStageWidget(w) ? RW().stageOf(w, S).stage : null, null, laneOf(w));
  }

  // ---- the drawing ----
  const COLOUR = { best: 'var(--tc-text-purple,#b36bff)', pb: 'var(--tc-text-green,#2bd94a)', slow: 'var(--tc-text-yellow,#ffd600)', gold: '#f5c542', out: '#ff6b6b' }; // prettier-ignore
  const own = (w: any, S: Shared, which: 'best' | 'pb' | 'slow') => {
    // any: a widget (its own Timing Colours)
    const a = root.Frame?.appearance?.(w, S.layout) as Record<string, unknown> | undefined,
      c = a?.tcSource === 'custom' ? a[{ best: 'tcBestColor', pb: 'tcPbColor', slow: 'tcSlowColor' }[which]] : '';
    return typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c : COLOUR[which];
  };
  // Timing Colours: purple the best of the event, green the best of the class or of the driver, yellow slower
  const tone = (w: any, S: Shared, gap: number | null | undefined, classGap?: number | null) => (gap == null ? {} : { color: own(w, S, gap <= 0 ? 'best' : (classGap ?? 1) <= 0 ? 'pb' : 'slow') }); // prettier-ignore
  const FLAG: Record<SF.RallyDeskState, string> = { Idle: 'ready', CarCalled: 'ready', Practice: 'ready', Ready: 'ready', Countdown: 'ready', JumpStart: 'yellow', Running: 'running', Finished: 'finished', MaxTime: 'red', DNF: 'red', Void: 'yellow', Closed: 'between' }; // prettier-ignore
  const TEXT: Record<string, [string, string]> = { yellow: ['#ffd400', '#000'], red: ['#d62828', '#fff'], running: ['#1c7c3c', '#fff'] };

  function clock(w: any, S: Shared, s: SF.RallyFrameStage | null, v: any): Out {
    // any: a widget and the values it shows
    const W = Wd(),
      what = w.opt?.what || 'time',
      f = S.rally!,
      dp = w.opt?.dp ? Number(w.opt.dp) : undefined,
      key =
        { time: 'time', left: 'timeleft', lap: 'laptime', day: 'timeofday', event: 'elapsed', slot: 'slotleft' }[what as string] || 'time';
    const how = { ...f.timing, ...(dp ? { dp } : {}) },
      words = v[key] === null && what === 'time' && s ? V.text({ timing: how }, 'time', 0) : V.text({ timing: how }, key, v[key]) || V.DASH;
    const st = !s ? 'ready' : s.state === 'Countdown' ? 'countdown' : FLAG[s.state] === 'yellow' ? 'yellow' : FLAG[s.state];
    const hall = what === 'day' || what === 'slot' || what === 'event';
    const html = W.clockHtml(w, words, hall ? 'ready' : st, what === 'left' || what === 'slot', {
      theme: root.WidgetThemes?.of(w, S.layout) || '',
      share: hall || !s || v.time === null ? undefined : Math.min(1, v.time / (s.maxUs / 1e6)),
      final: what !== 'day' && what !== 'event' && v.timeleft !== null && v.timeleft <= 10
    });
    if (hall || w.opt?.flagColour === false) return { html };
    return { html, ...(st === 'red' ? { color: 'var(--clock-red)' } : st === 'yellow' ? { color: 'var(--clock-yellow)' } : st === 'running' ? { color: 'var(--clock-green)' } : { color: 'var(--ink)' }) }; // prettier-ignore
  }
  function lapList(w: any, S: Shared, s: SF.RallyFrameStage | null): Out {
    const esc = RW().esc,
      laps = (s?.run?.points || []).map((p, i) => ({ n: i + 1, p })).filter(x => x.p.lapUs !== null);
    const how = { timing: { ...S.rally!.timing, ...(w.opt?.dp ? { dp: Number(w.opt.dp) } : {}) } };
    return {
      html: laps.length
        ? Wd().lapListHtml(laps.reverse().map(x => ({ n: x.n, t: esc(V.text(how, 'laptime', x.p.lapUs! / 1e6)) })), 8, 1, w.opt?.lapNumbers !== false, {}) // prettier-ignore
        : V.DASH
    };
  }
  function draw(w: any, S: Shared): Out {
    // any: a widget (its options are read by key); a cell of a row brings entryId
    const W = Wd(),
      esc = RW().esc,
      f = S.rally!,
      type = w.type as string,
      o = W.resolveOpt(w, S.imageSets, S.clubLogo),
      v = values(w, S),
      row = !!w.entryId;
    if (type === 'pluginlane' || type === 'pluginrace') return (node ? require!('./plugindisplay.js') : root.PluginDisplay).content(w, S, type === 'pluginlane' ? RW().stageOf(w, S).stage : null); // prettier-ignore
    const s = row
        ? F.deskOfCar(f, w.entryId)
        : STAGE.has(type)
          ? F.deskAt(f, RW().stageOf(w, S).stage, laneOf(w))
          : null,
      id = w.entryId || s?.run?.entryId,
      c = id ? f.cars[id] : null;
    const say = (key: string) => esc(V.text({ timing: { ...f.timing, ...(o.dp ? { dp: Number(o.dp) } : {}) } }, key, v[key]) || (V.BY.get(key)?.kind === 'text' ? '' : V.DASH)); // prettier-ignore
    const split = (n: number) => {
      const p = s?.run?.points[n - 1];
      return { html: say('split' + n), ...(p?.us != null ? tone(w, S, p.gapUs, p.classGapUs) : {}) };
    };
    const composed = () => {
      const C = node ? require!('./widgetcompose.js') : root.WidgetCompose,
        T = node ? require!('./timing.js') : root.Timing,
        components: { id: string; render: unknown; state: unknown }[] = [];
      const html = C.render(o.composition, v, {
        scope: type === 'textlane' ? 'lane' : 'race',
        components,
        part: (n: SF.ComposeBlock) => root.WidgetThemes?.partLook(n, w, S.layout) || null,
        component: (n: { component: string; options?: SF.WidgetOptions }) => {
          // (a standard widget inside: about the same car)
          const child = { ...w, type: n.component, opt: { ...n.options, stageFrom: w.opt?.stageFrom, stageNo: w.opt?.stageNo, stageHold: w.opt?.stageHold, stageLane: w.opt?.stageLane } }; // prettier-ignore
          return n.component === 'racechart' ? { html: '', state: S, render: (size: { width: number; height: number }) => T.content({ ...child, chartSize: size }, S) } : T.content(child, S); // prettier-ignore
        }
      });
      return { html, components };
    };
    switch (type) {
      case VALUE: {
        const key = V.BY.has(o.value) ? o.value : 'time',
          place = ['position', 'classposition', 'overall', 'overallclass'].includes(key) && String(v[key]) === '1';
        const colour = key.startsWith('stage') && /^\d$/.test(key.slice(5)) && id ? f.cells[id]?.[Number(key.slice(5)) - 1] : null;
        return { html: say(key) || V.DASH, ...(place ? { color: COLOUR.gold } : colour?.win ? { color: own(w, S, 'best') } : colour?.classWin ? { color: own(w, S, 'pb') } : colour?.status === 'MT' || colour?.status === 'DNF' ? { color: COLOUR.out } : {}) }; // prettier-ignore
      }
      case 'clock':
        return clock({ ...w, opt: o }, S, s, v);
      case 'flag': {
        const st = s ? FLAG[s.state] : 'ready',
          style = W.flagStyleOf(o),
          img = style === 'images' ? o['img_' + st] : '',
          words = esc(v.state || V.DASH);
        if (style === 'flags') return { html: W.flagHtml(st, { mirror: !!o.flagMirror }) };
        if (style === 'leds') return { html: W.ledHtml(st) };
        if (img) return { html: W.flagImgHtml(img, words, !!o.imageMirror) };
        return { html: words, ...(TEXT[st] ? { bg: TEXT[st][0], color: TEXT[st][1] } : {}) };
      }
      case 'name':
        return { html: c ? esc(o.code === true ? W.codeOf({ callsign: c.callsign, driverName: c.name }) : c.name) : '' };
      case 'avatar': {
        // (a driver without a picture of their own: one of the set, by the number of the car, else the first letter)
        const set = Object.values((o.laneAvatars || {}) as Record<string, string>).filter(Boolean),
          stand = c && set.length ? set[(Math.max(1, c.no) - 1) % set.length] : '';
        return {
          html: !c ? '' : c.avatar || stand ? W.avatarHtml(c.avatar || stand, o) : `<span class="av">${esc(c.name[0] || '?')}</span>`
        };
      }
      case 'driverflag':
        return { html: c?.flag ? `<span class="fi fi-${esc(c.flag.toLowerCase())}"></span>` : '' };
      case 'teampicture':
        return { html: c?.teamPicture ? W.avatarHtml(c.teamPicture, { frame: o.frame }) : '' };
      case 'carpicture':
        return { html: c?.picture ? W.avatarHtml(c.picture, { frame: o.frame, avatarMirror: !!o.carMirror }) : '' };
      case 'makelogo':
        if (c?.makeLogo) return { html: `<span class="mklogo${o.tone === 'light' || o.tone === 'dark' ? ' mk-' + o.tone : ''}">${W.imageHtml(c.makeLogo, o.fit)}</span>` }; // prettier-ignore
        return { html: o.noLogo === 'none' || !c?.make ? '' : `<span class="mkname">${esc(c.make)}</span>` };
      case 'lanecolor': {
        const col = o.of === 'class' ? f.classes.find(x => x.id === c?.classId)?.colour : s?.colour;
        return { html: '', ...(col && !w.bgColor ? { bg: col } : {}) };
      }
      case 'lastlap':
        return lapList(w, S, s);
      case 'lap':
        return { html: v.lap === null ? V.DASH : `${v.lap}/${v.laps}` };
      case 'speed': {
        const n = V.speed(s, { ...(o.kind ? { speedKind: o.kind } : {}), ...(o.unit ? { speedUnit: o.unit } : {}) });
        return { html: !n ? V.DASH : n.value + (o.showUnit === false ? '' : ' ' + n.unit) };
      }
      case 'penalty': {
        const total = say('penalties');
        return { html: o.what === 'total' ? total : o.what === 'both' ? `${say('penalty')} <small class="rn">${total} in total</small>` : say('penalty') }; // prettier-ignore
      }
      case 'distleft':
        return { html: v.distancetogo === null ? V.DASH : v.distancetogo + ' m' };
      case 'position': {
        const key = row && !w.opt?.of ? 'overall' : ({ class: 'classposition', overall: 'overall', overallclass: 'overallclass' } as Record<string, string>)[o.of] || 'position'; // prettier-ignore
        return { html: say(key) || V.DASH, ...(String(v[key]) === '1' ? { color: COLOUR.gold } : {}) };
      }
      case 'gap':
        return { html: say(o.to === 'front' ? 'gapfront' : o.to === 'class' ? 'gapclass' : 'gap') || V.DASH };
      case 'sector1':
      case 'sector2':
      case 'sector3':
        return split(Number(type.slice(-1)));
      case 'sessionrecord':
      case 'trackrecord': {
        const by = type === 'trackrecord' ? 'recordby' : 'stagebestby',
          t = say(KINDS[type][3]!);
        return { html: o.showName !== false && v[by] ? `<span class="record-line"><span class="record-value">${t}</span><small class="rn">${esc(v[by])}</small></span>` : t }; // prettier-ignore
      }
      case 'dsessionrecord':
      case 'dbestlap':
      case 'drecordlap':
      case 'dtrackrecord': {
        const key = KINDS[type][3]!,
          D = node ? require!('./delta.js') : root.Delta;
        const live = s?.state === 'Running' && v.lastsplit !== null ? 'lastsplit' : 'time',
          who = KINDS[type][1].replace('Delta to the ', 'the ').toLowerCase();
        return { html: D.wrap(say(live), { ms: v[key] === null ? null : Math.round(v[key] * 1000), who, why: 'ref' }, o) };
      }
      case 'textlane':
      case 'textrace':
        return o.composition ? composed() : { html: W.fillText(o.text ?? (type === 'textlane' ? DEFAULT.stage : DEFAULT.event), escaped(f, v)) }; // prettier-ignore
      case 'imagelane':
      case 'imagerace':
        return { html: W.imageHtml(W.pickImage(o, escaped(f, v)), o.fit) };
      case 'logo':
        return { html: W.imageHtml(o.image, o.fit) };
      case 'racechart': {
        const C = node ? require!('./chartwidgets.js') : root.ChartWidgets,
          d = (S.chartDesigns || []).find((x: SF.ChartDesign) => x.id === w.opt?.chartDesign);
        if (!d) return C.content(w, chartState(S));
        if (d.style === 'track') return (node ? require!('./stagetrack.js') : root.StageTrack).content(cleaned(withOwn(d, w.opt)), S, w.chartSize, Wd().showTitleOf(w)); // prettier-ignore
        const c = chartOf(withOwn(d, w.opt), S);
        return C.content({ ...w, opt: { ...w.opt, chartDesign: c.design.id } }, { ...c.state, chartDesigns: [c.design] });
      }
      case 'leaderboard': {
        const R = node ? require!('./rows.js') : root.Rows,
          design = (o.design && (S.rowDesigns || []).find((x: SF.RowDesign) => x.id === o.design)) || rowDesign(),
          components: unknown[] = [];
        return { html: R.html(design, S, undefined, { ...o, components, theme: root.WidgetThemes?.of(w, S.layout) || '' }), components };
      }
      default:
        return KINDS[type]?.[3]
          ? { html: say(KINDS[type][3]!) || (V.BY.get(KINDS[type][3]!)?.kind === 'text' ? '' : V.DASH) }
          : { html: V.DASH };
    }
  }
  const DEFAULT = { stage: '{carno} {name}  {time}', event: '{event}' };
  const escaped = (f: SF.RallyFrame, v: any) => Object.fromEntries(Object.entries(V.texts(f, v)).map(([k, x]) => [k, RW().esc(x)])); // any: the values of a widget
  // ---- charts ----
  const clean = new WeakMap<object, Record<string, unknown>>();
  function cleaned(d: SF.ChartDesign): Record<string, unknown> {
    let x = clean.get(d);
    if (!x) clean.set(d, (x = (node ? require!('./chartwidgets.js') : root.ChartWidgets).clean(d)));
    return x!;
  }
  // What a design draws in a rally. A Delta Trend compares with one lap time for the whole race; the stages of a rally each have their own best time, so it
  // shows the gap to the stage best. The target, the record and the personal best of a track are no line here either: only a time of its own is.
  // (kept per design, so the chart is not built again on every tick; the Chart Editor changes its draft and asks for a fresh one)
  const drawn = new WeakMap<SF.ChartDesign, SF.ChartDesign>();
  function designOf(d: SF.ChartDesign): SF.ChartDesign {
    if (d.reference === 'manual') return d;
    let x = drawn.get(d);
    if (!x) drawn.set(d, (x = { ...d, reference: 'none', ...(d.style === 'delta' ? { style: 'trend', metric: 'gap' } : {}) }));
    return x;
  }
  /** the design and the state that chartwidgets.ts draws a chart from */
  const chartOf = (d: SF.ChartDesign, S: Shared): { design: SF.ChartDesign; state: Shared } => {
    const design = designOf(d);
    return { design, state: chartState(S, design.metric as string, design) };
  };
  // A widget can choose its own cars: the design with those settings in it (kept, so the chart is not built again on every tick)
  const ownCars = new WeakMap<SF.ChartDesign, Map<string, SF.ChartDesign>>();
  function withOwn(d: SF.ChartDesign, o: Record<string, unknown> = {}): SF.ChartDesign {
    if (!o.chartCars) return d;
    const set = { drivers: o.chartCars, count: o.chartCount || 8, classId: o.chartClass, group: o.chartGroup, numbers: o.chartNumbers, placeIn: o.chartPlaceIn }, // prettier-ignore
      key = JSON.stringify(set);
    let m = ownCars.get(d);
    if (!m) ownCars.set(d, (m = new Map()));
    if (m.size > 32) m.clear();
    if (!m.has(key)) m.set(key, { ...d, ...set, id: `${d.id}|${key}` } as SF.ChartDesign);
    return m.get(key)!;
  }
  // the state a chart draws from; kept while the frame is the same, so the chart is not built again on every tick
  const charts = new WeakMap<object, Map<string, Shared>>();
  function chartState(S: Shared, metric = 'lap', raw?: SF.ChartDesign): Shared {
    let m = charts.get(S.rally!);
    if (!m) charts.set(S.rally!, (m = new Map()));
    const of = ['gap', 'total'].includes(metric) ? metric : 'stage',
      d = raw && (node ? require!('./chartwidgets.js') : root.ChartWidgets).clean(raw),
      pick = d && d.count !== null ? { drivers: d.drivers, count: d.count, classId: d.classId, group: d.group, numbers: d.numbers, sample: !!S.preview } : null, // prettier-ignore
      key = of + (pick ? JSON.stringify(pick) : '');
    if (!m.has(key)) m.set(key, V.chart(S.rally!, of, 8, pick));
    return { ...S, ...m.get(key), rallyChart: true };
  }

  /** what Timing.content gives for a widget in a rally */
  function content(w: any, S: Shared): Out {
    // any: a widget of a layout (its options are read by key)
    const d = Wd().def(w.type);
    // (the Run Result comes and goes: in the editor it stands there to be placed, until Try It plays)
    if (w.type === 'raresult' && S.preview && !S.playing) w = { ...w, opt: { ...w.opt, when: 'always' } };
    let out: Out = d?.layout === 'rally' ? (RW().content(w, S) as Out) : KINDS[w.type] || w.type === VALUE ? draw(w, S) : { html: V.DASH };
    if (w.designRules?.length) {
      const D = node ? require!('./widgetdesign.js') : root.WidgetDesign;
      out = { ...out, designRule: D.evaluate(w.designRules, values(w, S)) } as Out;
    }
    return out;
  }

  // ---- leaderboard rows ----
  // the rows of a board: [{ entryId, pos, states, className }], in the order and of the class it asks for
  function rows(S: Shared, o: any): { entryId: string; pos: string; states: string[]; className: string; car: { lane: null } }[] {
    // any: the settings of the leaderboard, read by key
    const f = S.rally!,
      grouped = o?.classView === 'grouped',
      cls = o?.classView === 'class' || o?.classId ? f.classes.find(c => c.id === o.classId || c.name === o.classId) : null;
    const list = cls
      ? f.standings.classes[cls.id] || []
      : grouped
        ? f.classes.flatMap(c => f.standings.classes[c.id] || [])
        : f.standings.overall;
    return V.order(f, list, o?.orderBy || 'position', o?.orderDir === 'worst').map(r => ({
      entryId: r.entryId,
      pos: r.label,
      states: V.rowStates(f, r),
      className: f.classes.find(c => c.id === f.cars[r.entryId].classId)?.name || '',
      car: { lane: null }
    }));
  }
  function rowDesign(): any {
    // any: a row design, as the Leaderboard Editor saves it
    const cell = (type: string, x: number, w: number, opt = {}) => ({ ...Wd().newWidget(type, 0, x, 5), w, h: 50, textSize: 26, showTitle: false, opt }); // prettier-ignore
    const D = { name: 'New row design', note: '', ratioW: 1000, ratioH: 60, gap: 6, header: false, widgets: [
      cell('position', 5, 65), cell(VALUE, 75, 65, { value: 'carno' }), cell('name', 145, 325), cell(VALUE, 475, 165, { value: 'class' }), cell('totaltime', 645, 185), cell('gap', 835, 160)
    ] }; // prettier-ignore
    return D;
  }

  // ---- Stage Highlights ----
  /** what a pulse can be for, with its name in the settings; 'lap' is one without news (kind '') */
  const FLASHES: [string, string][] = [['lap', 'Split or finish'], ['pb', 'Personal best'], ['record', 'Stage best or record'], ['class', 'Class best'], ['leader', 'New leader'], ['max', 'Max time']]; // prettier-ignore
  // A widget pulses when something happens on its stage: { key, kind, atUs }; the colours are those of "Flash at a split or finish".
  function event(f: SF.RallyFrame, s: SF.RallyFrameStage): { key: string; kind: string; atUs: number } | null {
    // (two cars at once: it is about the lane where it happened)
    const key = `${s.stage}:${s.change.n}`;
    if (s.lanes) s = s.lanes.reduce((a, b) => (b.change.us > a.change.us ? b : a));
    const k = s.change.kind;
    if (!['split', 'finish', 'maxTime'].includes(k)) return null;
    const r = s.run?.result,
      p = s.run?.points.filter(x => x.state === 'done').pop();
    let kind = k === 'maxTime' ? 'max' : '';
    if (k === 'finish' && r?.status === 'ok') {
      const leads = f.standings.overall.some(x => x.entryId === r.entryId && x.pos === 1 && !x.block);
      kind = r.record || r.stageBest ? 'record' : leads ? 'leader' : r.classBest ? 'class' : r.pb ? 'pb' : '';
    } else if (k === 'split' && p?.gapUs != null) kind = p.gapUs <= 0 ? 'record' : (p.classGapUs ?? 1) <= 0 ? 'class' : '';
    return { key, kind, atUs: s.change.us };
  }
  /** called for a mounted widget on every frame of its canvas (LapHighlights.update) */
  function highlight(n: any, S: Shared, H: any) {
    // any: a mounted widget node, which keeps what it has seen; the module LapHighlights
    if (!S.rally || !RW().isStageWidget(n.w)) return;
    const s = F.deskAt(S.rally, RW().stageOf(n.w, S).stage, laneOf(n.w)),
      e = s && event(S.rally, s),
      key = e?.key || '',
      first = n.rallySeen === undefined,
      stage = s?.stage ?? null;
    // (another stage on a follower is not news of its own)
    const news = !first && key !== n.rallySeen && n.rallyStage === stage;
    n.rallySeen = key;
    n.rallyStage = stage;
    if (!news || !e || root.document?.hidden || n.el.isConnected === false) return;
    const age = Math.max(0, ((S.nowUs ?? S.rally.at.us) - e.atUs) / 1000);
    (n.lapTargets ||= new Set()).add(n.el);
    H.pulse(n.el, { ...n.w, lane: null }, n.layout, e.kind, age);
  }

  // ---- the lists of the tools ----
  let done = false;
  /** names Timing's widgets for a rally and puts the rally values first in every list; calling it again does nothing */
  function register(W: any) {
    // any: Timing's Widgets (its lists are changed in place)
    if (done || !W?.REGISTRY) return;
    done = true;
    const TEXTS: [string[][], 'stage' | 'event', string][] = [[W.TEXT_LANE_VARS, 'stage', 'textlane'], [W.TEXT_RACE_VARS, 'event', 'textrace']]; // prettier-ignore
    for (const [list, scope] of TEXTS) {
      const mine = V.vars(scope),
        old = list.filter(x => !mine.some(m => m[0] === x[0])).map(x => [x[0], `${x[1]} (lap race)`]);
      list.splice(0, list.length, ...mine, ...old);
    }
    const note = (scope: 'stage' | 'event') => V.vars(scope).map(x => `{${x[0]}} ${x[1]}`).join(', '); // prettier-ignore
    for (const d of W.REGISTRY as (SF.WidgetKind & Record<string, any>)[]) {
      if (d.group === 'Rally') continue;
      const k = KINDS[d.type];
      if (!k) {
        d.palette = false; // (only for old layouts: the lap race still draws it)
        continue;
      }
      d.group = k[0];
      d.label = k[1];
      d.scope = STAGE.has(d.type) ? 'stage' : 'hall';
      if (k[2]) d.options = k[2] as unknown as SF.WidgetOptionSpec[];
      if (d.type === 'textlane' || d.type === 'textrace')
        d.options = [
          { key: 'text', label: 'Text, with {variables}', type: 'text', default: d.type === 'textlane' ? DEFAULT.stage : DEFAULT.event },
          { key: 'vars', label: 'Variables: ' + note(d.type === 'textlane' ? 'stage' : 'event'), type: 'note' }
        ];
      if (d.type === 'racechart') d.options = [...(d.options || []), ...chartOptions()];
      if (d.type === 'leaderboard') d.options = boardOptions(d.options || []);
    }
    W.REGISTRY.push({
      ...W.def('laptime'), type: VALUE, label: 'Any Value of the Rally', title: 'Value', group: 'Custom', scope: 'stage', perLane: true, w: 220, h: 80,
      options: [pick('value', 'Value', V.CATALOG.map(x => [x.key, `${x.group}: ${x.label}`]), 'time'), DP],
      sample: undefined
    }); // prettier-ignore
    for (const k of W.REGISTRY) if (k.layout === 'rally' || k.type === VALUE) root.WidgetPreview?.TYPES.add(k.type);
    const D = root.WidgetDesign;
    if (D) {
      const type = (kind: string) => (kind === 'yes' ? 'boolean' : kind === 'text' ? 'text' : 'number');
      const mine = V.CATALOG.map(v => [v.key, v.label + (v.unit ? ` (${v.unit === 's' ? 'seconds' : v.unit})` : ''), type(v.kind)]);
      D.FIELDS.splice(0, D.FIELDS.length, ...mine, ...D.FIELDS.filter((o: string[]) => !mine.some(m => m[0] === o[0])).map((o: string[]) => [o[0], o[1] + ' (lap race)', o[2]])); // prettier-ignore
    }
    // (the folders of the values, the rally's first)
    const G = root.WidgetCompose?.GROUPS;
    if (G) {
      const old = { ...G };
      for (const k of Object.keys(G)) delete G[k];
      Object.assign(G, V.GROUPS, old);
    }
    if (root.Rows) root.Rows.STATES.splice(0, root.Rows.STATES.length, ...root.Rows.RALLY_STATES);
    const C = root.ChartWidgets;
    if (C) {
      const metric: Record<string, string> = { lap: 'Stage time', best: 'Best stage time so far', average: 'Average stage time', median: 'Median stage time' }, // prettier-ignore
        style: Record<string, string> = { trend: 'Stage Times', bars: 'Driver Comparison', delta: 'Delta Trend', box: 'Spread of the Stage Times', hist: 'Distribution', position: 'Position History', heat: 'Stage Heatmap', track: 'Live Track' }; // prettier-ignore
      C.METRICS.forEach((m: string[]) => (m[1] = metric[m[0]] || m[1]));
      C.METRICS.push(['gap', 'Gap to the stage best'], ['total', 'Gap to the leader after each stage']);
      C.STYLES.forEach((s: string[]) => (s[1] = style[s[0]] || s[1]));
    }
  }
  // the cars of a chart, also for one widget: the words are those of the Chart Editor
  function chartOptions(): SF.WidgetOptionSpec[] {
    const C = node ? require!('./chartwidgets.js') : root.ChartWidgets,
      is = (...of: string[]) => (o: SF.WidgetOptions) => of.includes(String(o.chartCars || '')); // prettier-ignore
    return [
      { key: 'chartCars', label: 'Which cars', type: 'select', default: '', rerender: true, choices: [['', 'As in the chart design'], ...C.CARS.filter((x: string[]) => !['selected', 'one'].includes(x[0]))] },
      { key: 'chartClass', label: 'Class', type: 'raceclass', default: '', show: is('class') },
      { key: 'chartPlaceIn', label: 'Position History shows the place', type: 'select', default: 'overall', choices: C.PLACE_IN, show: is('class') },
      { key: 'chartGroup', label: 'Group', type: 'select', default: 'A', choices: C.GROUPS, show: is('group') },
      { key: 'chartNumbers', label: 'Car numbers, such as 3, 7, 12', type: 'text', default: '', show: is('hand') },
      { key: 'chartCount', label: 'How many', type: 'number', min: 3, max: 20, step: 1, default: 8, show: is('all', 'class', 'group', 'stage') }
    ] as SF.WidgetOptionSpec[]; // prettier-ignore
  }
  function boardOptions(was: SF.WidgetOptionSpec[]): SF.WidgetOptionSpec[] {
    const keep = (k: string) => was.filter(o => o.key === k);
    return [
      ...keep('design'),
      pick('orderBy', 'Order by', V.ORDER.map(o => [o.key, o.label]), 'position'), // prettier-ignore
      pick('orderDir', 'Order', [['best', 'Best first'], ['worst', 'Worst first']]), // prettier-ignore
      pick('classView', 'Classes', [['', 'All together'], ['grouped', 'Grouped by class'], ['class', 'One class']]), // prettier-ignore
      { key: 'classId', label: 'Which class (its name)', type: 'text', default: '' } as unknown as SF.WidgetOptionSpec,
      ...['from', 'to', 'scale', 'gaps', 'fill'].flatMap(keep)
    ] as SF.WidgetOptionSpec[];
  }
  /** the entry of a value in the lists of the tools (null: not a value of the rally, or this page has no rally) */
  const spec = (key: string): SF.RallyValueSpec | null => {
    const x = (done && V.BY.get(key)) || null;
    return x && key === 'speed' ? { ...x, unit: V.speedUnit() } : x; // (the one value with a unit that App Settings chooses)
  };

  const api = { KINDS, STAGE, VALUE, FOLDERS, DEFAULT, values, content, rows, rowDesign, chartState, chartOf, FLASHES, event, highlight, register, registered: () => done, spec }; // prettier-ignore
  root.RallyAdapt = api;
  if (node) module!.exports = api;
  else if (root.Widgets) register(root.Widgets);
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallyAdapt: typeof RallyAdaptLib;
