// The Rally widgets of a screen (SlotForge Rally, approved mockups widgets.html and layouts.html): stage clocks, start lights, splits, the stage matrix,
// standings, the group rotation, podiums … Each is drawn from the rally frame (rallyframe.ts) as plain HTML in em, and fit() gives it the largest letter
// that fits its widget. content() is the static part: it stays the same text until something in the rally changes. What moves in between (a running time,
// the max-time ring, the slot countdown) carries data-lv and is patched in place by tick(), so nothing is built again while a car drives.
//
// register(Widgets) adds the kinds to Timing's widget list. Every name of a person, car, class or stage is escaped (esc) before it is put in the page.
// Class names in the page start with rw- (rallywidgets.css); in the code below they are written without it (px() adds it).
const RallyWidgetsLib = (function (root: any) {
  // any: the page's window or Node's globalThis; the other modules are read from it by name
  const node = typeof module !== 'undefined';
  const F: typeof RallyFrameLib = node ? require!('./rallyframe.js') : root.RallyFrame;
  const B: typeof StageBindingLib = node ? require!('./stagebinding.js') : root.StageBinding;
  const U: typeof RallyUnitsLib = node ? require!('./rally/units.js') : root.RallyUnits;
  const Fs: typeof FirstStageLib = node ? require!('./firststage.js') : root.FirstStage;
  const Wd = () => (node ? require!('./widgets.js') : root.Widgets); // (when it is needed: widgets.ts may be loaded later)
  const Lights: typeof StageLightsLib = node ? require!('./stagelights.js') : root.StageLights;
  const Game: typeof GameWidgetsLib = node ? require!('./gamewidgets.js') : root.GameWidgets;
  const Themes = () => root.WidgetThemes || (node ? require!('./widgetthemes.js') : null);
  const Sample = () => (node ? require!('./rallysample.js') : root.RallySample);
  // the key that times a stage: its own, or the usual one when nothing is known of its timing ('': it has none)
  const keyOf = (s: { stage: number; key?: string }) => s.key ?? (s.stage <= 5 ? `F${s.stage}` : '');
  const esc = (v: unknown) =>
    String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
  const hex = (v: unknown, dflt = '#8a93a0') => (typeof v === 'string' && /^#[0-9a-f]{3,8}$/i.test(v) ? v : dflt);
  const px = (html: string) =>
    html.replace(
      / class="([^"]*)"/g,
      (_m, c: string) =>
        ` class="${c
          .split(' ')
          .filter(Boolean)
          .map(x => 'rw-' + x)
          .join(' ')}"`
    );
  // (a drawing of Timing's own keeps its class names)
  const foreign = (html: string) => String(html || '').replaceAll(' class="', '\tclass="');
  const ordinal = (n: number) => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');

  type Frame = SF.RallyFrame;
  type Stage = SF.RallyFrameStage;
  type Result = SF.RallyFrameResult;
  interface Kind {
    type: string;
    label: string;
    title: string;
    folder: string;
    /** 'stage': it has the stage choice · 'hall': the whole event */
    scope: 'stage' | 'hall';
    w: number;
    h: number;
    /** how wide it wants to be, in em */
    em: number;
    options: SF.WidgetOptionSpec[];
  }
  /** what a drawing gets */
  interface Draw {
    f: Frame;
    now: number;
    wall: number;
    o: Record<string, any>; // any: the widget's options, each read as its own kind
    s: Stage;
    theme: string;
    /** the title of the widget's own, '' for the standard words, null when it is switched off */
    title: string | null;
    classId: string | null;
    commands: boolean;
    /** two cars at once: the lane the widget is set to, 0 for both */
    lane: number;
    /** the pictures of the widget's picture set */
    pictures?: Record<string, string>;
  }
  interface Drawn {
    html: string;
    cls?: string;
    stage?: Stage | null;
    /** data attributes of the box */
    attr?: string;
  }

  // ---- the settings ----
  const sel = (key: string, label: string, choices: [string, string][], dflt = choices[0][0], hint = ''): SF.WidgetOptionSpec =>
    ({ key, label, type: 'select', choices, default: dflt, ...(hint ? { hint } : {}) }) as SF.WidgetOptionSpec;
  const chk = (key: string, label: string, dflt: boolean): SF.WidgetOptionSpec =>
    ({ key, label, type: 'checkbox', default: dflt }) as SF.WidgetOptionSpec;
  const num = (key: string, label: string, min: number, max: number, dflt: number): SF.WidgetOptionSpec =>
    ({ key, label, type: 'number', min, max, step: 1, default: dflt }) as SF.WidgetOptionSpec;
  const txt = (key: string, label: string, hint = ''): SF.WidgetOptionSpec =>
    ({ key, label, type: 'text', default: '', hint }) as SF.WidgetOptionSpec;
  const STAMP = chk('stamp', 'Provisional / Final stamp', true),
    CLASS = txt('cls', 'Class', 'The name of a class; empty shows every car, or the class chosen on this screen.'),
    BLOCKS = chk('blocks', 'Groups that ran other stages (3/5)', true),
    PAGE = num('pageSec', 'Seconds per page', 4, 120, 12);
  const TAGS = chk('tags', 'Tags of the driver, such as newcomer', true);
  const DP = sel('dp', 'Decimals', [['', 'As the rulebook'], ['1', '1'], ['2', '2'], ['3', '3']]); // prettier-ignore

  const K = (type: string, label: string, title: string, folder: string, scope: Kind['scope'], w: number, h: number, em: number, options: SF.WidgetOptionSpec[] = []): Kind =>
    ({ type, label, title, folder, scope, w, h, em, options: scope === 'stage' ? [...B.OPTIONS, ...options] : options }); // prettier-ignore
  const KINDS: Kind[] = [
    // ---- on the stage now ----
    K('rastagecard', 'Stage Card', 'Stage card', 'Stage', 'stage', 360, 210, 22, [TAGS]),
    K('raclock', 'Stage Clock', 'Stage clock', 'Stage', 'stage', 320, 110, 25, [
      sel('what', 'Shows', [['time', 'Stage time (holds at the finish)'], ['left', 'Time to max'], ['lap', 'Current lap'], ['day', 'Time of day'], ['event', 'Elapsed time of the event']]), // prettier-ignore
      sel('style', 'Clock style', [['plain', 'Digital'], ['led', 'LED board']]), // prettier-ignore
      sel('ledRun', 'LED board while running', [['green', 'Green'], ['red', 'Red (green at the finish)'], ['yellow', 'Yellow (green at the finish)']]), // prettier-ignore
      DP,
      chk('ring', 'Max-time ring', true),
      chk('after', 'Place and gap after the finish', true)
    ]),
    K('ramaxtime', 'Max-time Countdown', 'To max time', 'Stage', 'stage', 230, 100, 16, [
      num('amber', 'Amber in the last (seconds)', 0, 60, 20),
      num('red', 'Red in the last (seconds)', 0, 60, 10)
    ]),
    K('ralights', 'Stage Start Lights', 'Start lights', 'Stage', 'stage', 300, 100, 20, [
      sel('lightStyle', 'Light style', [
        ['theme', "The widget theme's own"],
        ['classic', 'Original'],
        ['gantry', 'Gantry'],
        ['led', 'LED cluster'],
        ['bar', 'Light bar'],
        ['neon', 'Neon rings'],
        ['bulbs', 'Classic bulbs'],
        ['tower', 'Tower'],
        ['ledbeam', 'LED beam (Endurance)'],
        ['scoreboard', 'Scoring board (Endurance)'],
        ['enamel', 'Enamel board (Heritage)'],
        ['neongate', 'Neon gate (Night Race)']
      ]),
      // any: an option with the kind of picture set it offers
      { key: 'imageSet', label: 'Picture set (Customization, Picture sets)', type: 'imageset', kind: 'lights', default: '', noneLabel: 'None (the Light style)' } as any, // prettier-ignore
      chk('caption', 'Stage and count above the lights', true)
    ]),
    K('ratime', 'Running Stage Time', 'Stage time', 'Stage', 'stage', 230, 100, 17, [
      chk('laps', 'Current and last lap under it', true),
      DP
    ]),
    K('rasplitboard', 'Split Board', 'Split board', 'Stage', 'stage', 480, 220, 38, [num('rows', 'Rows', 3, 22, 5)]),
    K('rasplitbar', 'Split Bar', 'Split bar', 'Stage', 'stage', 420, 90, 24, [
      sel('against', 'Compare with', [['stage', 'The best on the stage'], ['class', 'The best in class'], ['pb', 'The personal best (practice)']]), // prettier-ignore
      num('cols', 'Columns (0 = one per split)', 0, 9, 0),
      chk('foot', 'Stage best and record under it', false)
    ]),
    K('raprov', 'Provisional Position', 'Position', 'Stage', 'stage', 300, 110, 23, [
      sel('look', 'Look', [['card', 'Card'], ['big', 'Big, with stage leader and record']]), // prettier-ignore
      STAMP
    ]),
    K('rastageinfo', 'Stage Info', 'Stage info', 'Stage', 'stage', 300, 210, 24, [
      sel('look', 'Look', [['card', 'Card'], ['line', 'One line']]), // prettier-ignore
      chk('map', 'Drawing of the stage', true),
      sel('records', 'Records', [['classes', 'Per class'], ['one', 'The stage record'], ['none', 'None']]) // prettier-ignore
    ]),
    K('raresult', 'Run Result', 'Run result', 'Stage', 'stage', 520, 110, 40, [
      num('sec', 'Show for (seconds)', 2, 60, 8),
      sel('when', 'Comes up', [['accepted', 'When the run is accepted'], ['finish', 'At the finish'], ['always', 'Always (the last run)']]), // prettier-ignore
      STAMP
    ]),
    K('racar', 'Car on Stage', 'On stage', 'Stage', 'stage', 480, 70, 30, [chk('state', 'Run state', false), TAGS]),
    K('rastate', 'Stage Status', 'Run state', 'Stage', 'stage', 400, 70, 27, [STAMP]),
    K('ranext', 'Next Car', 'Next', 'Stage', 'stage', 400, 80, 26, [
      sel('look', 'Look', [['card', 'Card'], ['line', 'One line']]) // prettier-ignore
    ]),
    K('ramarshal', 'Who Marshals', 'Who marshals', 'Stage', 'stage', 400, 100, 24, [
      sel('look', 'Look', [['card', 'Card'], ['line', 'One line'], ['all', 'All stages']]), // prettier-ignore
      chk('after', 'Also who comes after', true)
    ]),
    K('rabuttons', 'Run Buttons', 'Run buttons', 'Stage', 'stage', 450, 90, 32, []),
    // ---- standings ----
    K('rastandings', 'Rally Standings', 'Rally standings', 'Standings', 'hall', 460, 280, 30, [num('rows', 'Rows', 3, 40, 12), num('from', 'From row', 1, 99, 1), CLASS, BLOCKS, PAGE, STAMP]), // prettier-ignore
    K('raclasses', 'Class Standings', 'Class standings', 'Standings', 'hall', 480, 220, 40, [
      sel('look', 'Look', [['side', 'Side by side'], ['cycle', 'One class after the other']]), // prettier-ignore
      num('rows', 'Rows', 2, 20, 5),
      num('cycleSec', 'Seconds per class', 3, 60, 10),
      BLOCKS
    ]),
    K('raline', 'Standings Line', 'Standings line', 'Standings', 'hall', 960, 130, 46, [
      { key: 'cls', label: 'Class (its name; empty: all, or the one picked on the screen)', type: 'text', default: '' },
      num('rows', 'Cars at most', 2, 24, 12)
    ]),
    K('rabattle', 'Battle', 'Battle', 'Standings', 'hall', 480, 170, 34, [
      sel('who', 'Between', [['overall', 'The first two of the rally'], ['class', 'The first two of a class'], ['cars', 'Two cars by number']]), // prettier-ignore
      { key: 'cls', label: 'Class (its name)', type: 'text', default: '' },
      num('carA', 'First car number', 1, 999, 1),
      num('carB', 'Second car number', 1, 999, 2)
    ]),
    K('raleaders', 'Class Leaders', 'Class leaders', 'Standings', 'hall', 240, 280, 22, [chk('bests', 'Stage bests under it', true)]),
    K('ramatrix', 'Stage Matrix', 'Stage matrix', 'Standings', 'hall', 960, 460, 58, [
      num('rows', 'Rows on a page', 3, 40, 12),
      PAGE,
      CLASS,
      BLOCKS,
      chk('cars', 'Car and class under the driver', true),
      chk('legend', 'Legend', true),
      STAMP
    ]),
    K('rastageresults', 'Stage Results', 'Stage results', 'Standings', 'stage', 960, 120, 62, [num('rows', 'Cars', 2, 12, 6)]),
    // ---- the event ----
    K('raonstage', 'On Stage Now', 'On stage now', 'Event', 'stage', 960, 170, 50, [
      sel('show', 'Shows', [['all', 'Every stage'], ['one', 'One stage (a tile)']]), // prettier-ignore
      sel('look', 'Look of every stage', [['tiles', 'Tiles'], ['strip', 'Compact strip, surnames only']]), // prettier-ignore
      { ...TAGS, label: TAGS.label + ' (one stage)' }
    ]),
    K('raoverview', 'Event Overview', 'Event overview', 'Event', 'hall', 400, 200, 28, [STAMP]),
    K('racontrol', 'Rally Control Messages', 'Rally control', 'Event', 'hall', 480, 70, 28, [
      num('sec', 'Hold a message for (seconds)', 3, 120, 15)
    ]),
    K('rabanner', 'Rally Banner', 'Rally', 'Event', 'hall', 400, 60, 34, []),
    K('raprogress', 'Event Progress', 'Event progress', 'Event', 'stage', 280, 110, 21, [
      sel('what', 'Shows', [['night', 'Runs done, per stage'], ['car', 'The stages of the car on the stage'], ['words', 'Words only']]) // prettier-ignore
    ]),
    K('rafeed', 'Hall Feed', 'Hall feed', 'Event', 'hall', 240, 280, 24, [
      sel('look', 'Look', [['list', 'List'], ['line', 'One line, with the stages now']]), // prettier-ignore
      num('rows', 'Lines', 1, 30, 7)
    ]),
    K('rastagebest', 'Stage Best Banner', 'Stage best', 'Event', 'hall', 340, 60, 27, []),
    K('rarow', 'Stage Row', 'Stage', 'Event', 'stage', 600, 56, 44, []),
    K('rahallbuttons', 'Hall Buttons', 'Hall', 'Event', 'hall', 600, 150, 40, []),
    K('rastamp', 'Provisional / Final', 'Result', 'Event', 'hall', 300, 60, 24, [
      sel('beside', 'Beside the stamp', [['none', 'Nothing'], ['classes', 'Buttons to pick a class'], ['words', 'What the result is']]) // prettier-ignore
    ]),
    // ---- groups ----
    K('rarotation', 'Group Rotation', 'Group rotation', 'Groups', 'hall', 480, 220, 31, [
      sel('look', 'Look', [['slots', 'Groups × slots'], ['stages', 'Groups × stages']]), // prettier-ignore
      num('callSec', 'The call fills it before a change (seconds, 0 = never)', 0, 300, 60)
    ]),
    K('raslot', 'Slot Countdown', 'Group rotation', 'Groups', 'hall', 300, 60, 22, []),
    K('rarunorder', 'Run Order', 'Run order', 'Groups', 'stage', 240, 180, 21, [num('rows', 'Cars', 2, 12, 4)]),
    // ---- results ----
    K('ratimecard', 'Time Card', 'Time card', 'Results', 'stage', 380, 260, 30, [num('carNo', 'Car number (0 = the car on the stage)', 0, 999, 0), STAMP]), // prettier-ignore
    K('rapodium', 'Class Podium', 'Podium', 'Results', 'hall', 380, 220, 23, [
      sel('what', 'Shows', [['overall', 'The first three overall'], ['class', 'The first three of a class'], ['winners', 'The winner of every class']]), // prettier-ignore
      chk('surnames', 'Surnames only', false),
      CLASS,
      STAMP
    ]),
    K('rawall', 'Results Wall', 'Results wall', 'Results', 'hall', 960, 540, 60, [
      chk('result', 'The result', true),
      chk('classes', 'The classes', true),
      chk('stages', 'Stage wins', true),
      chk('story', 'Rally story', true),
      chk('awards', 'Awards', true),
      chk('matrix', 'Matrix', false),
      chk('next', 'Where the groups go next', false),
      num('sec', 'Each page for (seconds)', 5, 60, 12),
      STAMP
    ]),
    K('raawards', 'Side Awards', 'Side awards', 'Results', 'hall', 380, 180, 29, [
      num('award', 'One award only (0 = all)', 0, 20, 0),
      STAMP
    ]),
    K('rachamp', 'Championship After This Round', 'Championship', 'Results', 'hall', 380, 220, 25, [
      num('rows', 'Rows', 3, 40, 5),
      CLASS,
      STAMP
    ]),
    // ---- the Director ----
    K('rahardware', 'Stage Hardware', 'Stage hardware', 'Director', 'stage', 520, 200, 41, [
      sel('show', 'Shows', [['all', 'Every stage'], ['one', 'One stage, its beams live']]) // prettier-ignore
    ]),
    // ---- home practice ----
    K('rapbests', 'Practice Bests', 'Practice', 'Practice', 'stage', 450, 70, 28, []),
    K('raruns', 'Last Runs', 'Last runs', 'Practice', 'stage', 350, 230, 20, [num('rows', 'Runs', 3, 20, 5)]),
    K('raghost', 'Personal Best Ghost', 'Ghost of my PB', 'Practice', 'stage', 960, 90, 44, []),
    // ---- the rally game systems ----
    ...Game.kinds(K, sel, num)
  ];
  const BY = new Map(KINDS.map(k => [k.type, k]));
  const TYPES = new Set(KINDS.map(k => k.type));
  // whether a widget shows a stage of its choice (some have a look for one stage and one for the whole hall)
  function isStageWidget(w: { type: string; opt?: Record<string, unknown> }): boolean {
    const o = w.opt || {};
    if (root.RallyAdapt?.STAGE.has(w.type)) return true; // (a widget of Timing that shows the car on a stage)
    if (w.type === 'raonstage' || w.type === 'rahardware') return o.show === 'one';
    if (w.type === 'raprogress') return o.what === 'car';
    if (w.type === 'ramarshal') return o.look !== 'all';
    if (Game.TYPES.has(w.type)) return Game.isStage(w);
    if (w.type === 'ratimecard') return !Number(o.carNo);
    return BY.get(w.type)?.scope === 'stage';
  }

  // The stage widgets that are about the car on the stage: with a car on each lane they show both. The others are about the stage itself.
  const OF_STAGE = new Set(['rastageinfo', 'raresult', 'ranext', 'ramarshal', 'rastageresults', 'rahardware', 'raweather', 'rasplitboard', 'rarunorder', 'rapbests', 'raruns', 'raghost']); // prettier-ignore
  const BUTTONS = new Set(['rabuttons', 'rarow']);
  const perCar = (w: { type: string; opt?: Record<string, unknown> }, o: Record<string, unknown>) =>
    TYPES.has(w.type) && isStageWidget(w) && !OF_STAGE.has(w.type) && !(w.type === 'raclock' && (o.what === 'day' || o.what === 'event'));

  // ---- words and numbers ----
  const minus = (s: string) => s.replace('-', '\u2212');
  const T = (d: Draw, us: number | null | undefined, dp?: number) => minus(U.fmtStage(us, { ...d.f.timing, ...(dp ? { dp } : {}) }));
  const total = (d: Draw, us: number | null | undefined) => Fs.total(us, x => minus(U.fmtTotal(x, d.f.timing)));
  const G = (d: Draw, us: number | null | undefined) => minus(U.fmtGap(us, d.f.timing));
  let zoneMin = 0; // (the hall's own time, minutes from UTC: content() sets it for the frame it draws)
  const clockOf = (wall: number | null | undefined) => (wall == null ? '' : new Date(wall + zoneMin * 60000).toISOString().slice(11, 16));
  // the time to go, as Hall Control says it (halltext.ts, loaded later): 12:04, 1:02:30, '34 days'; 0:00 when it is over
  const Hall = (): typeof HallTextLib => (node ? require!('./hall/halltext.js') : root.HallText);
  const toGo = (now: number, wall: number | null | undefined) => Hall().toGo(now, wall);
  const DAYS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const dateText = (s: string) => {
    const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(s);
    return m ? `${Number(m[3])} ${DAYS[Number(m[2]) - 1]} ${m[1]}` : s;
  };
  const surname = (n: string) => {
    const p = n.trim().split(/\s+/);
    return p.length > 1 ? p.slice(1).join(' ') : n;
  };
  const NONE: SF.RallyFrameCar = { no: 0, name: '–', car: '', classId: '', group: null, junior: false, rtr: false, second: false };
  const car = (d: { f: Frame }, id: string | null | undefined) => (id && d.f.cars[id]) || NONE;
  const classOf = (d: { f: Frame }, id: string) => d.f.classes.find(c => c.id === id);
  const cc = (d: { f: Frame }, id: string) => `--cc:${hex(classOf(d, id)?.colour)}`;
  // Two cars at once: a stage that is drawn as one of its two lanes says which. (While there is one car it is drawn as any other stage.)
  const oneLane = (s: Stage) => (s.lanes ? 0 : s.lane || 0);
  const laneTag = (s: Stage) => (oneLane(s) ? `<sub>L${s.lane}</sub>` : '');
  /** a row for each stage, and two for one with a car on each lane */
  const rowsOf = (f: Frame): Stage[] => f.stages.flatMap(s => F.bothOf(s) || [s]);
  const deskId = (s: Stage | null) => (s ? s.stage + (s.lane ? '/' + s.lane : '') : 0);
  const chip = (s: Stage, style = '') =>
    `<span class="lchip" style="--lc:${hex(s.colour)}${style ? ';' + style : ''}">${s.stage}${laneTag(s)}</span>`;
  const plate = (n: number, style = '') => `<span class="plt"${style ? ` style="${style}"` : ''}>${n || '–'}</span>`;
  // (the letters or the picture of a class take the place of its dot)
  const clMark = (c: SF.RallyFrameClass | undefined) => (!c?.badge ? '' : c.badge.picture ? `<img class="clm" src="${esc(c.badge.picture)}" alt="">` : `<i class="clm">${esc(c.badge.text)}</i>`); // prettier-ignore
  const cl = (d: { f: Frame }, id: string) => {
    const m = clMark(classOf(d, id));
    return `<span class="cl${m ? ' has-m' : ''}" style="${cc(d, id)}">${m}${esc(classOf(d, id)?.name || '')}</span>`;
  };
  const stamp = (d: Draw, style = '') =>
    `<span class="stamp${d.f.event.stamp === 'final' ? ' final' : ''}"${style ? ` style="${style}"` : ''}>${d.f.event.stamp === 'final' ? 'Final' : 'Provisional'}</span>`;
  const stampIf = (d: Draw, style = '') => (d.o.stamp === false || d.f.event.hideStamp ? '' : stamp(d, style));
  const TYPE: Record<string, string> = {
    lapLoop: 'Lap loop',
    pointToPoint: 'Hillclimb',
    crossover: 'Crossover',
    longLoop: 'Long loop'
  };
  const typeWord = (s: Stage) => (s.type === 'pointToPoint' && s.splits < 2 ? 'Sprint' : TYPE[s.type]);
  const distWord = (s: Stage) =>
    s.type === 'pointToPoint' || s.type === 'longLoop'
      ? s.splits
        ? `${s.splits} split${s.splits > 1 ? 's' : ''}`
        : ''
      : s.type === 'crossover'
        ? `${s.laps} double laps`
        : `${s.laps} laps`;
  const REASON: Record<string, string> = {
    breakdown: 'Breakdown',
    marshal: 'Stopped by the marshal',
    dnf: 'Did not finish',
    missed: 'Missed the stage'
  };

  // the run states: the word, and the colour of its light
  const STATE: Record<SF.RallyDeskState, [string, string]> = {
    Idle: ['idle', 'Idle'],
    CarCalled: ['call', 'Car called'],
    Practice: ['prac', 'Practice'],
    Ready: ['call', 'Ready'],
    Countdown: ['count', 'Countdown'],
    JumpStart: ['jump', 'Jump start'],
    Running: ['run', 'Running'],
    Finished: ['fin', 'Finished'],
    MaxTime: ['max', 'Max time'],
    DNF: ['dnf', 'DNF'],
    Void: ['void', 'Re-run'],
    Closed: ['idle', 'Stage closed']
  };
  const stateKey = (s: Stage) => STATE[s.state][0];
  const stateWord = (s: Stage) => (s.held ? 'Held' : s.state === 'Idle' && s.nextGroup ? 'Free this slot' : STATE[s.state][1]);
  const pill = (s: Stage, style = '') => `<span class="wstate rs-${stateKey(s)}"${style ? ` style="${style}"` : ''}>${stateWord(s)}</span>`;
  const isLap = (s: Stage) => s.type !== 'pointToPoint' && s.laps > 1;
  const lapWords = (r: SF.RallyFrameRun, of = ' of ') => `Lap ${r.lap}${of}${r.laps}`;
  const practiceWords = (d: Draw, s: Stage) =>
    d.f.event.practiceLaps ? `lap ${s.run?.lap || 1} of ${d.f.event.practiceLaps}` : 'on the stage';
  const passedWords = (s: Stage) => {
    const r = s.run!,
      last = r.points.filter(p => p.state === 'done').pop();
    return isLap(s) ? lapWords(r) : last ? `${last.label} passed` : 'On the way';
  };
  const carHead = (d: Draw, s: Stage) => (s.run ? `Car ${car(d, s.run.entryId).no} · ${esc(car(d, s.run.entryId).name)}` : '');
  const lamps = (d: Draw, s: Stage, style = '') => {
    const l = F.lights(s, d.now),
      c = l.colour === 'red' ? 'r' : l.colour === 'green' ? 'g' : 'a';
    return `<span class="l5"${style ? ` style="${style}"` : ''}>${[0, 1, 2, 3, 4].map(i => `<i${i < l.lit ? ` class="${c}"` : ''}></i>`).join('')}</span>`;
  };
  // the head line: the widget's own title in place of the standard words; without a title only what stands at the right
  const head = (d: Draw, words: string, right = '', s?: Stage | null) => {
    const left = d.title === null ? '' : (s ? chip(s) : '') + (d.title ? esc(d.title) : words);
    return left || right ? `<div class="wh"><span class="t">${left}</span>${right ? `<span class="r">${right}</span>` : ''}</div>` : '';
  };
  // before every group has finished a stage nobody has a place or a total: the line that says so, and the time so far, marked as such
  const early = (d: Draw) => Fs.ofFrame(d.f);
  const startLine = (d: Draw) => (early(d) ? `<div class="startl">${Fs.frameWords(d.f)}</div>` : '');
  const none = (d: Draw, words: string) => (early(d) ? Fs.frameWords(d.f) : words);
  const totalOf = (d: Draw, r: SF.RallyFrameRow) => total(d, early(d) ? r.soFarUs : r.totalUs);
  const quiet = (d: Draw, words: string, title = '') => `${head(d, title)}<div class="quiet">${esc(words)}</div>`;

  // ---- what moves by itself ----
  // each: its text (or the style it sets) at a moment; the element that shows it carries data-lv="<name> <stage>" (<stage>/<lane> with two cars at once)
  const LIVE: Record<string, (f: Frame, s: Stage | null, now: number, arg: string) => string> = {
    clock: (f, s, now, dp) => minus(U.fmtStage(F.clockUs(s!, now), { ...f.timing, ...(dp ? { dp: Number(dp) } : {}) })),
    left: (f, s, now) => U.fmtStage(F.leftUs(s!, now) ?? s!.maxUs, f.timing),
    left1: (f, s, now) => U.fmtStage(F.leftUs(s!, now) ?? s!.maxUs, { ...f.timing, dp: 1 }),
    leftm: (f, s, now) => U.fmtTotal(F.leftUs(s!, now) ?? s!.maxUs, f.timing),
    lap: (f, s, now) => U.fmtStage(s!.run?.lapStartUs == null ? null : Math.max(0, now - s!.run.lapStartUs), f.timing),
    slot: (f, _s, now) => toGo(F.wallAt(f, now), f.slot?.endWall),
    next: (f, _s, now) => toGo(F.wallAt(f, now), f.slot?.nextWall),
    day: (f, _s, now) => new Date(F.wallAt(f, now) + (f.timing.zoneMin || 0) * 60000).toISOString().slice(11, 19),
    since: (f, _s, now) => {
      const n = F.elapsed(f, now);
      return n === null ? '–' : root.RallyValues ? root.RallyValues.since(n) : `${Math.floor(n / 3600)}:${new Date(n * 1000).toISOString().slice(14, 19)}`; // prettier-ignore
    }
  };
  const leftShare = (s: Stage, now: number) => Math.max(0, Math.min(1, (F.leftUs(s, now) ?? s.maxUs) / s.maxUs));
  // how far a running car is, by the best time of the stage (its record while there is none)
  const wayShare = (s: Stage, now: number) => Math.min(1, F.clockUs(s, now) / (s.best?.us || s.record?.us || s.maxUs));
  const pct = (n: number) => Math.round(n * 1000) / 10 + '%';
  const SHAPE: Record<string, (el: HTMLElement, f: Frame, s: Stage, now: number, arg: string) => void> = {
    ring: (el, _f, s, now) => {
      const share = leftShare(s, now),
        sec = (share * s.maxUs) / 1000000;
      el.style.strokeDasharray = `${Math.round(share * 1005) / 10} 100.5`;
      const z = sec <= 10 ? 'o' : sec <= 20 ? 'a' : '';
      if (el.dataset.z !== z) el.dataset.z = z;
    },
    leftbar: (el, _f, s, now) => void (el.style.width = pct(leftShare(s, now))),
    way: (el, _f, s, now) => void (el.style.width = pct(wayShare(s, now))),
    zone: (el, _f, s, now, arg) => {
      const [amber, red] = arg.split(':').map(Number),
        sec = (F.leftUs(s, now) ?? s.maxUs) / 1000000,
        z = s.state !== 'Running' ? '' : sec <= red ? 'r' : sec <= amber ? 'a' : '';
      if (el.dataset.zone !== z) el.dataset.zone = z;
    }
  };
  const lv = (d: Draw, name: string, s: Stage | null = null, arg: string | number = '') =>
    `<span data-lv="${name} ${deskId(s)} ${arg}">${LIVE[name](d.f, s, d.now, String(arg))}</span>`;
  const shape = (name: string, s: Stage, arg = '') => `data-lv="${name} ${deskId(s)} ${arg}"`;
  const clock = (d: Draw, s: Stage, dp = '') => (s.run?.clock.mode === 'run' ? lv(d, 'clock', s, dp) : T(d, F.clockUs(s, d.now), Number(dp) || undefined)); // prettier-ignore

  const live = new WeakMap<
    Element,
    { html: string; nodes: { el: HTMLElement; name: string; stage: number; lane: number; arg: string }[] }
  >();
  /** patches what moves in a drawn widget: its running times, bars and rings (nothing else is touched) */
  function tick(host: HTMLElement | null | undefined, S: Partial<SF.RallyShared>, html = '') {
    const f = S?.rally;
    if (!host?.querySelectorAll || !f) return;
    let had = live.get(host);
    if (!had || had.html !== html || had.nodes.some(n => !n.el.isConnected)) {
      const nodes = [...host.querySelectorAll('[data-lv]')].map(el => {
        const [name, stage, arg] = ((el as HTMLElement).dataset.lv || '').split(' ');
        const [no, lane] = (stage || '').split('/');
        return { el: el as HTMLElement, name, stage: Number(no), lane: Number(lane) || 0, arg: arg || '' };
      });
      live.set(host, (had = { html, nodes }));
    }
    const now = S.nowUs ?? f.at.us;
    for (const n of had.nodes) {
      const s = F.deskAt(f, n.stage, n.lane);
      if (n.stage && !s) continue;
      if (SHAPE[n.name]) SHAPE[n.name](n.el, f, s!, now, n.arg);
      else if (LIVE[n.name]) {
        const t = LIVE[n.name](f, s, now, n.arg);
        if (n.el.textContent !== t) n.el.textContent = t;
      }
    }
  }

  // ---- the lists ----
  // the class a widget is about: its own setting, else the one picked on this screen
  function classFor(d: Draw): SF.RallyFrameClass | null {
    const want = String(d.o.cls || '').trim().toLowerCase(); // prettier-ignore
    if (want) return d.f.classes.find(c => c.id.toLowerCase() === want || c.name.toLowerCase() === want) || null;
    return d.classId ? classOf(d, d.classId) || null : null;
  }
  const listFor = (d: Draw, c: SF.RallyFrameClass | null) => {
    const rows = (c ? d.f.standings.classes[c.id] : d.f.standings.overall) || [];
    return d.o.blocks === false ? rows.filter(r => !r.block) : rows;
  };
  const gapOf = (d: Draw, r: SF.RallyFrameRow) => (r.progress ? r.progress : r.pos === null ? '' : r.pos === 1 ? '–' : G(d, r.gapUs));
  const pageOf = (d: Draw, n: number, per: number) => {
    const pages = Math.max(1, Math.ceil(n / Math.max(1, per)));
    return { pages, page: pages > 1 ? Math.floor(d.now / 1000000 / Math.max(1, Number(d.o.pageSec) || 12)) % pages : 0 };
  };
  const afterWords = (d: Draw) =>
    d.f.event.state === 'final' || (d.f.event.runs === d.f.event.runsOf && d.f.event.runs)
      ? d.f.event.state === 'final'
        ? 'Rally finished'
        : 'All stages run'
      : d.f.event.after
        ? `After stage ${d.f.event.after} of ${d.f.event.of}`
        : d.f.event.state === 'running'
          ? 'Under way'
          : 'Not started';
  const runningWords = (d: Draw) => {
    const n = d.f.stages.filter(s => ['Running', 'Countdown', 'JumpStart'].includes(s.state));
    return n.length ? `${n.length} stage${n.length > 1 ? 's' : ''} running` : '';
  };

  // the car drawn for a podium when there is no picture of it
  const CAR = (no: number, colour: string) =>
    `<svg class="car" viewBox="0 0 120 44" aria-hidden="true"><path d="M8 32 18 18h30l12-8h34l14 14 6 8z" fill="${hex(colour)}"/><rect x="40" y="12" width="40" height="10" rx="2" fill="#0b0e12" opacity=".6"/><circle cx="28" cy="34" r="7" fill="#111"/><circle cx="92" cy="34" r="7" fill="#111"/><text x="60" y="31" text-anchor="middle" font-family="SF Roboto Mono,monospace" font-size="9" font-weight="700" fill="#fff">${no}</text></svg>`;
  const carPic = (d: Draw, id: string) => {
    const c = car(d, id);
    return c.picture && /^(data:image\/|file:|https?:|blob:|[\w./-]+$)/.test(c.picture)
      ? `<img class="car" src="${esc(c.picture)}" alt="">`
      : CAR(c.no, classOf(d, c.classId)?.colour || '');
  };
  const ICON: Record<string, string> = {
    junior: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
    rtr: '<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5M12 13v8"/>',
    cup: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>'
  };
  const icon = (k: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k] || ICON.cup}</svg>`; // prettier-ignore

  // a drawing of the stage: its kind, the beams on it (the real shape is not known)
  function map(s: Stage): string {
    if (s.picture && /^(data:image\/|blob:|\/api\/picture\/)/.test(s.picture))
      return `<div class="si-map si-pic"><img src="${esc(s.picture)}" alt=""></div>`;
    const c = hex(s.colour),
      word = (x: number, y: number, t: string) => `<text x="${x}" y="${y}" text-anchor="middle">${t}</text>`,
      road = (p: string) =>
        `<path d="${p}" fill="none" stroke="currentColor" opacity=".2" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/><path d="${p}" fill="none" stroke="${c}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`;
    let g = '';
    if (s.type === 'pointToPoint') {
      const at: [number, number][] = [[52, 42], [80, 22], [115, 43], [150, 40], [175, 26]], // prettier-ignore
        n = s.splits,
        spots = n <= 1 ? [[115, 43]] : n === 2 ? [at[1], at[3]] : at.slice(0, Math.min(5, n));
      g = road('M10 60 C40 60 50 20 80 22 S120 55 150 40 S190 10 210 12') + '<circle cx="10" cy="60" r="4" fill="#2bd94a"/>' + word(17, 49, 'START') + '<rect x="206" y="6" width="8" height="12" fill="currentColor"/>' + word(198, 31, 'FINISH'); // prettier-ignore
      if (n) g += spots.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="3.5" fill="currentColor"/>` + word(x, y > 30 ? y + 15 : y - 8, 'S' + (i + 1))).join(''); // prettier-ignore
    } else if (s.type === 'crossover')
      g = road('M50 14 H88 C108 14 112 56 132 56 H170 A21 21 0 0 0 170 14 H132 C112 14 108 56 88 56 H50 A21 21 0 0 1 50 14') + '<path d="M64 6v16M64 48v16" stroke="currentColor" stroke-width="3"/>' + word(64, 38, 'LINE'); // prettier-ignore
    else
      g = road('M60 14 H150 C185 14 190 32 168 38 S176 58 140 57 H62 C25 57 25 14 60 14') + '<path d="M100 6v16" stroke="currentColor" stroke-width="3"/>' + word(100, 34, 'LAP LINE'); // prettier-ignore
    return `<div class="si-map"><svg viewBox="0 0 220 70" aria-hidden="true"><g font-family="SF Inter,sans-serif" font-size="8" font-weight="700" fill="currentColor">${g}</g></svg></div>`;
  }

  // ---- the parts that more than one widget has ----
  const led = (d: Draw, s: Stage, body: string) => {
    const c = s.state === 'Practice' ? 'y' : s.state === 'MaxTime' || s.state === 'DNF' ? 'o' : s.state === 'Finished' ? 'g' : s.state === 'Running' ? ({ red: '', yellow: 'y' } as Record<string, string>)[String(d.o.ledRun)] ?? 'g' : 'w'; // prettier-ignore
    return `<div class="ledb grow ${c}"><span class="t">${body}</span></div>`;
  };
  const gapColour = (us: number | null) => (us === null ? 'mut' : us > 0 ? 'bad' : 'good');
  const resultBadge = (d: Draw, r: Result) =>
    r.stageBest
      ? `<span class="badge best">P${r.pos} · stage best</span>`
      : r.pos
        ? `<span class="badge ${r.classBest ? 'best' : 'ghost'}">P${r.pos} · ${G(d, r.gapUs)}</span>`
        : '';
  function resultWords(d: Draw, r: Result): string {
    const c = classOf(d, car(d, r.entryId).classId)?.name || '';
    return [r.classPos ? `${ordinal(r.classPos)} in ${esc(c)}` : '', r.M ? (r.typed ? 'typed in' : 'timed by hand') : '', r.penalties.filter(p => !p.removed).map(p => `${esc(p.label)}${p.us ? ' ' + G(d, p.us) : ''}`).join(' · '), d.f.event.stamp].filter(Boolean).join(' · '); // prettier-ignore
  }
  const stopWords = (d: Draw, r: Result | null | undefined) =>
    r ? `${REASON[r.reason || ''] || 'Over the max time'}${r.stoppedUs !== null ? ' at ' + T(d, r.stoppedUs) : ''}` : '';
  // (without a relay nothing switches the track power of this stage)
  const relay = (s: Stage) => s.relay;
  // the words under a stage's clock, for every state
  function under(d: Draw, s: Stage): string {
    const r = s.run,
      rec = s.record ? ` · record ${T(d, s.record.us)}` : '',
      res = r?.result;
    if (s.held) return `The marshal stopped the car · ${relay(s) ? 'power off' : 'the track still has power'}`;
    switch (s.state) {
      case 'CarCalled':
        return d.f.event.practiceLaps ? `Practice next · ${d.f.event.practiceLaps} laps${rec}` : `To the line, please${rec}`;
      case 'Practice':
        return `Practice · ${practiceWords(d, s)}${rec}`;
      case 'Ready':
        return s.startType === 'flying' ? 'The clock starts at the first crossing' : 'At the line · the lights come next';
      case 'Countdown':
        return 'Countdown · starts on green';
      case 'JumpStart':
        return 'Left before green · again from the start';
      case 'Running':
        return `${passedWords(s)}${r?.projected ? ` · <span class="${gapColour(r.projected.gapUs)}">${G(d, r.projected.gapUs)}</span> to the stage leader` : ''}`;
      case 'Finished':
        return `Finished${res ? ' · ' + resultWords(d, res) : ''}`;
      case 'MaxTime':
        return stopWords(d, res) + (relay(s) ? ' · power cut' : ' · the track still has power');
      case 'DNF':
        return stopWords(d, res) || 'Did not finish';
      case 'Void':
        return `Waits for car ${car(d, r?.entryId).no} to run again`;
      case 'Closed':
        return 'No more runs on this stage';
      default:
        return s.nextGroup ? `Group ${esc(s.nextGroup.group)} next · ${clockOf(s.nextGroup.startWall)}` : `No car on the stage${rec}`;
    }
  }
  const nextWords = (d: Draw, s: Stage) => {
    if (s.next.length) return `Next ${car(d, s.next[0]).no} ${esc(car(d, s.next[0]).name)}`;
    const g = s.nextGroup;
    return g ? `Group ${esc(g.group)} at ${clockOf(g.startWall)}${g.first[0] ? ` · ${car(d, g.first[0]).no} ${esc(car(d, g.first[0]).name)}` : ''}` : 'Last car of the group'; // prettier-ignore
  };
  const pointCells = (d: Draw, s: Stage, against: string) => {
    const pr = d.f.practice;
    return (s.run?.points || []).map((p, i) => {
      const pbUs = pr?.pbPoints.find(x => x.key === p.key)?.us,
        gap = against === 'pb' ? (p.us !== null && pbUs !== undefined ? p.us - pbUs : null) : against === 'class' ? p.classGapUs : p.kind === 'split' || !isLap(s) ? p.gapUs : p.lapGapUs, // prettier-ignore
        last = i === s.run!.points.length - 1,
        mark = last && p.state === 'done' && s.run!.result ? (s.run!.result.stageBest ? 'Stage best' : s.run!.result.classBest ? 'Class best' : '') : ''; // prettier-ignore
      const value =
        p.state === 'done'
          ? T(d, isLap(s) && p.kind !== 'split' ? p.lapUs : p.us)
          : p.state === 'run'
            ? isLap(s)
              ? lv(d, 'lap', s)
              : '…'
            : '–';
      return { p, gap, mark, value };
    });
  };

  // ---- the drawings ----
  // the pictures of a set for the start lights: of the countdown, of green and of a jump start, for a light that is on or off
  function lightPictures(d: Draw, s: Stage, l: { colour: string }) {
    const im = d.pictures,
      at = s.lights.jump ? 'yellow' : l.colour === 'green' ? 'running' : 'countdown';
    return im ? { pick: (i: number, lit: boolean) => Wd().lightPic(im, at, i, lit) } : null;
  }
  const DRAW: Record<string, (d: Draw) => Drawn> = {
    ...Game.draw({ esc, head, quiet, chip, time: T, gap: G, clock: clockOf }),

    raclock(d) {
      const { s, o } = d,
        hallTime = o.what === 'day' || o.what === 'event', // (not about the run)
        idle = s.state === 'Idle' || s.state === 'Closed',
        dim =
          idle ||
          ['CarCalled', 'Ready', 'Countdown', 'JumpStart', 'Void'].includes(s.state) ||
          (s.state === 'Practice' && s.run?.clock.mode !== 'run'),
        ended = s.state === 'MaxTime' || s.state === 'DNF';
      const lapNow = s.state === 'Running' && isLap(s);
      const value =
        o.what === 'day' ? lv(d, 'day') : o.what === 'event' ? lv(d, 'since') : idle ? '–' : o.what === 'left' ? (s.state === 'Running' ? lv(d, 'left', s) : T(d, F.leftUs(s, d.now) ?? s.maxUs)) : o.what === 'lap' ? (lapNow ? lv(d, 'lap', s) : '–') : clock(d, s, String(o.dp || '')); // prettier-ignore
      if (o.style === 'led') {
        const right = s.state === 'Running' ? `max in ${lv(d, 'leftm', s)}` : s.state === 'Finished' ? `max time ${T(d, s.maxUs)} · not reached` : stateWord(s); // prettier-ignore
        const words = s.state === 'Running' ? `${esc(s.name)} · ${passedWords(s).toLowerCase()}` : `${esc(s.name)}`;
        return { html: head(d, words, right, s) + led(d, s, value), cls: 'fill dark', stage: s };
      }
      let side = '';
      if (s.state === 'Countdown' || s.state === 'JumpStart') side = lamps(d, s, 'font-size:1.6em');
      else if (s.state === 'Running' && o.ring !== false)
        side = `<span class="mring"><svg viewBox="0 0 40 40"><circle class="b" cx="20" cy="20" r="16"/><circle class="f" cx="20" cy="20" r="16" ${shape('ring', s)}/></svg><i>${lv(d, 'left1', s)}<small>MAX</small></i></span>`;
      else if (s.state === 'Finished' && s.run?.result && o.after !== false) side = resultBadge(d, s.run.result);
      else if (ended) side = `<span class="badge ${s.state === 'DNF' ? 'bad' : 'max'}">${stateWord(s)}</span>`;
      else if (s.state === 'Void') side = '<span class="badge warn">Re-run</span>';
      else if (!hallTime) side = `<span class="wsub sc-w">${stateWord(s)}</span>`;
      return {
        html: `${head(d, esc(s.name), carHead(d, s), s)}<div class="sc-t"><span class="sc-v${dim && !hallTime ? ' dim' : ''}${ended ? ' mx' : ''}">${value}</span>${side}</div><span class="wsub">${under(d, s)}</span>`,
        cls: 'top',
        stage: s
      };
    },

    ramaxtime(d) {
      const s = d.s,
        who = s.run ? `car ${car(d, s.run.entryId).no}` : '';
      if (s.state === 'MaxTime' || s.state === 'DNF')
        return {
          html: `${head(d, `${esc(s.name)}${who ? ' · ' + who : ''}`, '', s)}<span class="mt-v">${s.state === 'DNF' ? 'DNF' : 'Max time'}</span><span class="wsub">${s.state === 'DNF' ? stopWords(d, s.run?.result) : `Recorded as ${T(d, s.run?.result?.us ?? s.maxUs)}`}</span>`,
          cls: 'mt x stripe',
          stage: s
        };
      const on = s.state === 'Running',
        left = F.leftUs(s, d.now);
      return {
        html: `${head(d, 'To max time', who, s)}<span class="mt-v${left === null ? ' dim' : ''}">${on ? lv(d, 'left', s) : T(d, left ?? s.maxUs)}</span><div class="mt-bar"><i ${shape('leftbar', s)} style="width:${pct(leftShare(s, d.now))}"></i></div>`,
        cls: 'mt stripe',
        stage: s,
        attr: shape('zone', s, `${Number(d.o.amber)}:${Number(d.o.red)}`)
      };
    },

    ralights(d) {
      const s = d.s,
        W = Wd(),
        l = F.lights(s, d.now),
        theme = { end: 'endurance', night: 'nightrace', her: 'heritage', gp: 'grandprix' }[d.theme] || '',
        style = W.lightStyleIn ? W.lightStyleIn({ lightStyle: d.o.lightStyle }, theme) : d.o.lightStyle === 'theme' ? 'classic' : d.o.lightStyle, // prettier-ignore
        none = s.lights.how !== 'standing',
        lit = none ? 0 : l.lit,
        pictures = lightPictures(d, s, l),
        own = !!pictures && [0, 1, 2, 3, 4].some(i => pictures.pick(i, i < lit)),
        drawn = (!own && Lights.html(style, lit, l.colour)) || W.lightsHtml(lit, pictures, Lights.COLOURS[l.colour], style);
      const no = car(d, s.run?.entryId).no;
      const count = l.colour === 'green' ? 'go' : l.lit ? `${l.lit} of 5` : 'waiting';
      // (the Tower is narrow: while it counts it says only that)
      const words = s.lights.jump ? `Jump start · car ${no}` : none ? esc(s.name) : style === 'tower' ? count : `${esc(s.name)} · ${count}`;
      const cap = d.o.caption === false ? '' : `<div class="cap">${chip(s, 'font-size:1.6em')}<span class="t">${words}</span></div>`;
      const HOW: Record<string, string> = { flying: 'Flying start · the clock starts at the first crossing', manual: 'Started by hand · no lights', power: 'Starts when the power comes on · no lights' }; // prettier-ignore
      return {
        html: `${cap}<div class="lt${none ? ' faint' : ''}${s.lights.jump ? ' blink' : ''}" style="aspect-ratio:${style === 'tower' ? '80/330' : style === 'gantry' || style === 'neongate' ? '440/120' : '440/96'}">${foreign(drawn)}</div>${none ? `<span class="wsub wrap">${HOW[s.lights.how]}</span>` : s.lights.jump ? '<span class="badge warn">Jump start · restart</span>' : ''}`,
        cls: `sl fill${style === 'tower' ? ' tall' : ''}`,
        stage: s
      };
    },

    ratime(d) {
      const s = d.s,
        r = s.run,
        res = r?.result,
        laps = r?.points.filter(p => p.lapUs !== null) || [];
      const sub = s.state === 'Running' && isLap(s) && d.o.laps !== false ? `This lap ${lv(d, 'lap', s)}${laps.length ? ` · last lap ${T(d, laps[laps.length - 1].lapUs)}` : ''}` : s.state === 'Finished' && r ? (res?.M ? `${res.typed ? 'Typed in from the stopwatch' : 'Timed by hand'} · marked manual` : `Car ${car(d, r.entryId).no} · ${esc(car(d, r.entryId).name)} · held`) : under(d, s); // prettier-ignore
      const right =
        s.state === 'Running' && r && isLap(s)
          ? `lap ${r.lap} / ${r.laps}`
          : res?.M
            ? `car ${car(d, r!.entryId).no} (M)`
            : stateWord(s).toLowerCase();
      const cls =
        s.state === 'Finished' ? ' done' : s.state === 'MaxTime' || s.state === 'DNF' ? ' mx' : r?.clock.mode === 'run' ? '' : ' dim';
      return { html: `${head(d, 'Stage time', right, s)}<span class="hero${cls}">${clock(d, s, String(d.o.dp || ''))}</span><span class="wsub">${sub}</span>`, cls: 'stripe', stage: s }; // prettier-ignore
    },

    rasplitboard(d) {
      const s = d.s,
        both = (d.lane ? null : F.bothOf(s))?.map(x => x.run!.entryId) || [s.run?.entryId || s.last?.entryId],
        n = Math.max(3, Number(d.o.rows) || 5);
      let rows = s.rows.slice(0, n);
      const mine = s.rows.filter((r, i) => i >= n - both.length && both.includes(r.entryId));
      if (mine.some(r => !rows.includes(r))) rows = [...s.rows.slice(0, n - mine.length), ...mine];
      const labels = s.points || [];
      if (!rows.length) return { html: quiet(d, 'No run on this stage yet.', `${esc(s.name)} · split board`), stage: s };
      const cell = (us: number | null, pos: number | null, me: boolean) => `<td${pos === 1 ? ' class="best"' : ''}>${us === null ? '–' : T(d, us)}${me && pos && pos > 1 ? `<small>P${pos}</small>` : ''}</td>`; // prettier-ignore
      return {
        html: `${head(d, `${esc(s.name)} · split board`, `ranked at the finish · ${s.runs} of ${s.of}`, s)}<table class="spb"><thead><tr><th>#</th><th>No</th><th>Driver</th>${labels.map(l => `<th>${esc(l)}</th>`).join('')}<th>Finish</th><th>Gap</th></tr></thead><tbody>${rows
          .map(r => {
            const me = both.includes(r.entryId);
            return `<tr class="${r.pos === 1 ? 'p1' : ''}${me ? ' now' : ''}"><td class="pos">${r.pos ?? '–'}</td><td>${plate(car(d, r.entryId).no)}</td><td class="nm">${esc(car(d, r.entryId).name)}</td>${r.at.map(a => cell(a.us, a.pos, me)).join('')}<td class="${r.pos === 1 ? 'best' : r.status === 'MT' ? 'mt' : ''}">${r.us === null ? r.status : T(d, r.us)}${r.M ? ' M' : ''}${me && r.pos && r.pos > 1 ? `<small>P${r.pos}</small>` : ''}</td><td class="mut">${r.pos === 1 || r.gapUs === null ? '–' : G(d, r.gapUs)}</td></tr>`;
          })
          .join('')}</tbody></table>`,
        stage: s
      };
    },

    rasplitbar(d) {
      const s = d.s,
        r = s.run,
        cells = pointCells(d, s, d.o.against),
        plan = cells.length ? cells : [],
        n = Number(d.o.cols) || Math.max(1, plan.length);
      const right = r ? `car ${car(d, r.entryId).no}${s.state === 'Running' && isLap(s) ? ` · lap ${r.lap}` : ''}` : '';
      const foot = d.o.foot === true ? `<span class="wsub foot">${[s.best ? `Stage best ${T(d, s.best.us)} · ${esc(car(d, s.best.entryId).name)}` : '', s.record ? `record ${T(d, s.record.us)} · ${esc(s.record.name)}` : ''].filter(Boolean).join(' · ')}</span>` : ''; // prettier-ignore
      if (!plan.length) return { html: `${head(d, isLap(s) ? "Laps" : "Split bar", d.title === null ? "" : right, s)}<div class="quiet">${s.state === 'Practice' ? `Practice · ${practiceWords(d, s)}` : 'Fills in when a car runs'}</div>${foot}`, cls: 'stripe', stage: s }; // prettier-ignore
      return {
        html: `${head(d, isLap(s) ? 'Laps' : 'Split bar', d.title === null ? '' : right, s)}<div class="cells grow" style="--n:${n}">${plan
          .map(
            ({ p, gap, mark, value }) =>
              `<div class="cell${p.state === 'run' ? ' run' : p.state === 'todo' ? ' empty' : ''}"><small>${p.label}</small><b>${value}</b>${gap !== null || mark ? `<span class="row">${gap !== null ? `<em class="${gapColour(gap)}">${G(d, gap)}</em>` : ''}${mark ? `<em class="pb">${mark}</em>` : ''}</span>` : ''}</div>`
          ) // prettier-ignore
          .join('')}</div>${foot}`,
        cls: 'stripe',
        stage: s
      };
    },

    raprov(d) {
      const s = d.s,
        p = s.state === 'Running' ? s.run?.projected : null,
        r = s.state === 'Running' || s.state === 'Countdown' || s.state === 'Ready' ? null : s.run?.result || (s.run ? null : s.last);
      const who = s.run?.entryId || r?.entryId,
        c = car(d, who),
        cn = esc(classOf(d, c.classId)?.name || '');
      if (d.o.look === 'big') {
        const pos = r ? r.pos : p?.pos,
          classPos = r ? r.classPos : p?.classPos,
          gap = r ? r.gapUs : p ? p.gapUs : null,
          lead = r ? r.gapTo : p?.leader;
        return {
          html: `${head(d, r ? 'Position after this run' : 'Projected position')}<div class="prov-big"><small>On the stage</small>${pos ? 'P' + pos : '–'}</div>${classPos ? `<div class="prov-l"><b>P${classPos}</b><span>in ${cn}</span><em${r?.classBest ? ' class="best"' : ''}>${r?.classBest ? 'class best' : ''}</em>${r && r.overall ? `<b>${/^\d/.test(r.overall) ? 'P' : ''}${esc(r.overall)}</b><span>overall</span><em>${r.overall === '1' ? 'leads' : G(d, r.overallGapUs)}</em>` : ''}</div>` : `<div class="quiet">${stateWord(s)}</div>`}<div class="cells foot" style="--n:2"><div class="cell"><small>To stage leader</small><b>${gap === null ? '–' : G(d, gap)}</b><em>${lead ? `${esc(car(d, lead).name)} ${T(d, s.rows.find(x => x.entryId === lead)?.us)}` : '&nbsp;'}</em></div><div class="cell"><small>Stage record</small><b>${T(d, s.record?.us)}</b><em>${r && r.us !== null && s.record ? G(d, r.us - s.record.us) : '&nbsp;'}</em></div></div>`,
          stage: s
        };
      }
      if (p)
        return {
          html: `${head(d, `Projected · at ${isLap(s) ? p.at.replace(/^L/, 'lap ') : p.at.toLowerCase()}`, `car ${c.no}`, s)}<div class="pp-g"><div class="cell"><small>On stage</small><b>P${p.pos}</b></div><div class="cell"><small>vs leader</small><b class="${gapColour(p.gapUs)}">${G(d, p.gapUs)}</b></div><div class="cell"><small>vs class</small><b class="${gapColour(p.classGapUs)}">${p.classGapUs === null ? '–' : G(d, p.classGapUs)}</b></div></div><span class="wsub">${p.pos === 1 ? 'Ahead of' : 'Behind'} ${car(d, p.leader).no} ${esc(car(d, p.leader).name)} (${T(d, s.rows.find(x => x.entryId === p.leader)?.us)}) at ${isLap(s) ? p.at.replace(/^L/, 'lap ') : p.at.toLowerCase()}</span>`,
          cls: 'stripe',
          stage: s
        };
      if (!r) return { html: `${head(d, `${esc(s.name)} · position`, s.run ? `car ${c.no}` : '', s)}<div class="quiet">${stateWord(s)}${s.state === 'Running' ? ' · projected from the first split' : ''}</div>`, cls: 'stripe', stage: s }; // prettier-ignore
      if (d.theme === 'gp')
        return {
          html: `${head(d, `${r.pos ? 'P' + r.pos : stateWord(s)} · ${esc(s.name)}`, `car ${c.no}`)}<div class="pp-g"><div class="cell"><small>Stage</small><b>${r.pos ? 'P' + r.pos : '–'}</b></div><div class="cell"><small>Class</small><b>${r.classPos ? 'P' + r.classPos : '–'}</b></div><div class="cell"><small>Gap</small><b>${G(d, r.gapUs)}</b></div></div><span class="wsub">${esc(c.name)} · ${esc(c.car)} · ${cn}</span>`,
          cls: 'stripe',
          stage: s
        };
      const other = r.gapTo && r.gapUs !== null ? ` · <b class="${r.stageBest || r.classBest ? 'best' : ''}">${G(d, r.gapUs)}</b> to ${esc(car(d, r.gapTo).name.split(' ')[0])}` : ''; // prettier-ignore
      return {
        html: `${head(d, `${esc(s.name)} · result`, stampIf(d, 'font-size:1.1em'), s)}<div class="row base"><span class="pp-big">${r.pos ? 'P' + r.pos : esc(r.status)}</span><span class="wsub">${r.pos ? 'overall on the stage' : 'no place on the stage'}${other}</span></div><div class="row">${r.classPos ? `<span class="badge ${r.classPos === 1 ? 'good' : 'ghost'}">P${r.classPos} in ${cn}</span>` : ''}<span class="wsub">${r.overall ? `Rally ${/^\d/.test(r.overall) ? 'P' : ''}${esc(r.overall)}${r.overallGapUs ? ' · ' + G(d, r.overallGapUs) : ''}` : `car ${c.no} · ${esc(c.name)}`}</span></div>`,
        cls: 'stripe',
        stage: s
      };
    },

    rastageinfo(d) {
      const s = d.s,
        n = d.f.stages.length,
        lap = s.type !== 'pointToPoint';
      if (d.o.look === 'line')
        return {
          html: `<div class="row full">${chip(s, 'font-size:2.3em')}<span class="mw"><span class="wn big">${esc(s.name)}</span><span class="wsub">${[typeWord(s), distWord(s), esc(s.surface), s.lengthM ? `${s.lengthM} m` : '', s.startType === 'flying' ? 'flying start' : '', d.f.practice && d.f.event.state !== 'running' ? 'practice' : '', s.record ? `record ${T(d, s.record.us)}` : ''].filter(Boolean).join(' · ')}</span></span></div>`,
          cls: 'top mid',
          stage: s
        };
      const cells: [string, string, boolean?][] = lap
        ? [['Type', typeWord(s), true], ['Laps', String(s.laps)], [s.type === 'crossover' ? 'Lanes' : 'Lane', s.type === 'crossover' ? `2×${s.lengthM} m` : `${s.lengthM} m`, s.type === 'crossover'], ['Start', s.startType === 'flying' ? 'Flying' : 'Standing', true]] // prettier-ignore
        : [['Type', typeWord(s), true], ['Length', `${s.lengthM} m`], ['Splits', String(s.splits)], ['Max', `${Math.round(s.maxUs / 1000000)} s`]]; // prettier-ignore
      const order = Object.entries(s.classRecords).sort((a, b) => a[1].us - b[1].us),
        recs = d.o.records === 'none' || !s.record ? '' : d.o.records === 'one' ? `<div class="row"><span class="wsub">Stage record</span><span class="fig gold end">${T(d, s.record.us)}</span></div><span class="wsub">${esc(s.record.name)} · ${esc(s.record.car)}</span>` : `<div class="si-rec">${order.map(([id, r], i) => `${cl(d, id)}<span class="wsub">${i ? 'Class record' : 'Stage record'} · ${esc(r.name)}</span><span class="fig${i ? '' : ' gold'}">${T(d, r.us)}</span>`).join('')}</div>`; // prettier-ignore
      return {
        html: `${head(d, `Stage ${s.stage} of ${n}`, esc(s.surface), s)}<span class="wn big">${esc(s.name)}</span>${d.o.map === false ? '' : map(s)}<div class="si-g">${cells.map(([k, v, small]) => `<div class="cell"><small>${k}</small><b${small ? ' class="word"' : ''}>${v}</b></div>`).join('')}</div>${recs}${s.startType === 'flying' ? `<span class="wsub">${s.device ? `Timed by the ${esc(s.device.source)}${s.device.note ? ' ' + esc(s.device.note) : ''} · ` : ''}no start lights</span>` : ''}`,
        cls: 'top',
        stage: s
      };
    },

    raresult(d) {
      const s = d.s,
        r = resultNow(d);
      if (!r) return { html: '' };
      const c = car(d, r.entryId),
        mt = r.status !== 'ok',
        parts = isLap(s) ? [] : (s.rows.find(x => x.entryId === r.entryId)?.at || []).filter(a => a.us !== null).map(a => T(d, a.us));
      const sum = (list: { label: string; us: number }[]) =>
        list.length > 1 ? [{ label: 'Effects', us: list.reduce((n, e) => n + e.us, 0) }] : list;
      const extra = [...sum(r.effects).map(e => `${esc(e.label)} ${G(d, e.us)}`), ...r.penalties.filter(p => !p.removed).map(p => `${esc(p.label)}${p.us ? ' ' + G(d, p.us) : ''}`)]; // prettier-ignore
      const shown = sum(r.shown || [])
        .map(e => `<span class="fxs">${esc(e.label)} ${G(d, e.us)} not counted</span>`)
        .join('');
      const sub = mt ? `${r.status === 'MT' ? 'Max time' : esc(r.status)}${REASON[r.reason || ''] ? ' · ' + REASON[r.reason!].toLowerCase() : ''}` : extra.length ? `${T(d, r.measuredUs)} measured · ${extra.join(' · ')}` : [r.shown ? '' : esc(s.name), r.record ? 'stage record' : r.stageBest ? (d.f.event.stamp === 'final' ? 'stage win' : 'stage best') : r.pb ? 'personal best' : '', ...(r.stageBest || r.shown ? [] : parts)].filter(Boolean).join(' · '); // prettier-ignore
      const right = mt ? `${r.pos === r.of ? 'last on the stage' : ''}${r.overall ? `${r.pos === r.of ? ' · ' : ''}${/^\d/.test(r.overall) ? 'P' : ''}${esc(r.overall)} overall` : ''}` : `${G(d, r.gapUs)}${r.stageBest && r.gapTo ? ` to ${esc(car(d, r.gapTo).name.split(' ')[0])}` : r.classPos ? ` · P${r.classPos} in class` : ''}`; // prettier-ignore
      return {
        html: `<span class="rr-l${mt ? ' mt' : ''}">${s.stage}</span><div class="rr-m"><div class="row">${plate(c.no)}<span class="wn">${esc(c.name)}</span>${cl(d, c.classId)}</div><div class="rr-t"><span class="fig${mt ? ' mx' : r.stageBest ? ' best' : ''}">${r.us === null ? esc(r.status) : T(d, r.us)}</span><span class="wsub">${sub}${mt ? '' : shown}</span></div></div><div class="rr-r">${stampIf(d)}<span class="fig">${r.pos ? 'P' + r.pos : '–'}</span><span class="wsub">${right}</span></div>`,
        cls: `rr${mt ? ' rr-mt' : ''}`,
        stage: s
      };
    },

    racar(d) {
      const s = d.s,
        id = s.run?.entryId;
      if (!id) return { html: `<div class="row full"><span class="wn big mut">${s.state === 'Closed' ? 'Stage closed' : 'No car'}</span><span class="wsub end">${nextWords(d, s)}</span></div>`, cls: 'stripe mid', stage: s }; // prettier-ignore
      const c = car(d, id);
      return {
        html:
          d.o.state === true
            ? `<div class="row full">${plate(c.no, 'font-size:1.15em')}<span class="wn big">${esc(c.name)}</span>${cl(d, c.classId)}<span class="wsub"${tags(d, c) ? ' style="flex:1 1 0;min-width:0"' : ''}>${esc(c.car)}${tags(d, c)}</span><span class="end">${pill(s)}</span></div>`
            : `<div class="row full">${plate(c.no, 'font-size:1.15em')}<span class="wn big">${esc(c.name)}</span><span class="end stack">${cl(d, c.classId)}<span class="wsub">${esc(c.car)}${tags(d, c)}</span></span></div>`,
        cls: 'stripe mid',
        stage: s
      };
    },

    rastate(d) {
      const s = d.s,
        r = s.state === 'Finished' ? s.run?.result : null,
        turn = s.run ? s.order.indexOf(s.run.entryId) + 1 : 0;
      return {
        html: `${head(d, 'Run state', [s.group ? `Group ${esc(s.group)}` : '', turn ? `run ${turn} of ${s.order.length}` : ''].filter(Boolean).join(' · '))}<div class="row wrap">${pill(s, 'font-size:.95em')}${r?.record ? '<span class="badge gold">Stage record</span>' : ''}${r?.stageBest ? '<span class="badge best">Stage best</span>' : r?.classBest ? '<span class="badge best">Fastest in class</span>' : ''}${s.lateMin ? `<span class="badge warn">${s.lateMin} min late</span>` : ''}${r && d.o.stamp !== false && !d.f.event.hideStamp ? `<span class="badge ${d.f.event.stamp === 'final' ? 'fin' : 'prov'}">${d.f.event.stamp}</span>` : ''}</div>`,
        stage: s
      };
    },

    ranext(d) {
      const s = d.s,
        list = s.next.length ? s.next : s.nextGroup?.first || [],
        a = list[0],
        c = car(d, a),
        rest = list[1] ? `then ${car(d, list[1]).no} ${esc(car(d, list[1]).name)}` : '',
        when = !s.next.length && s.nextGroup ? `group ${esc(s.nextGroup.group)} at ${clockOf(s.nextGroup.startWall)}` : s.group ? `group ${esc(s.group)}` : ''; // prettier-ignore
      if (d.o.look === 'line')
        return { html: `<div class="row full"><span class="wh"><span class="t">${esc(d.title) || `Next on stage ${s.stage}`}</span></span>${a ? `${plate(c.no)}<span class="wn">${esc(c.name)}</span>${cl(d, c.classId)}<span class="wsub">${esc(c.car)}</span>` : '<span class="wsub">The group is done</span>'}<span class="wsub end">${rest || when}</span></div>`, cls: 'mid', stage: s }; // prettier-ignore
      return {
        html: `${head(d, `Next car${when ? ' · ' + when : ''}`)}${a ? `<div class="row">${plate(c.no)}<span class="wn">${esc(c.name)}</span>${cl(d, c.classId)}</div>` : '<div class="quiet">The group is done</div>'}${list[1] ? `<div class="row">${plate(car(d, list[1]).no)}<span class="wsub">${esc(car(d, list[1]).name)}, after that</span></div>` : ''}`,
        stage: s
      };
    },

    ramarshal(d) {
      const list = d.o.look === 'all' ? d.f.stages : [d.s],
        after = d.o.after !== false,
        person = (id: string) => `${plate(car(d, id).no)}<span class="wn">${esc(car(d, id).name)}</span>`;
      if (list.every(s => !s.marshal))
        return { html: quiet(d, list.some(s => s.marshal === null) ? 'The rulebook of this rally names no marshals.' : 'No marshals are known on this screen.', 'Who marshals'), stage: d.o.look === 'all' ? null : d.s }; // prettier-ignore
      // who it is now; on a free stage: who begins when the next group comes; '' when nobody of the group can do it
      const now = (s: Stage) => (s.marshal?.now ? person(s.marshal.now) : ''),
        free = (s: Stage) => (!s.group && s.nextGroup ? `Group ${esc(s.nextGroup.group)} at ${clockOf(s.nextGroup.startWall)}` : ''),
        nobody = (s: Stage) => `<span class="wsub">${free(s) || (s.group ? 'Nobody of this group can do it' : 'No group comes here any more')}</span>`, // prettier-ignore
        then = (s: Stage) => (after && s.marshal?.next ? `${free(s) ? 'first' : 'then'} ${car(d, s.marshal.next).no} ${esc(car(d, s.marshal.next).name)}` : ''); // prettier-ignore
      if (d.o.look === 'all')
        return { html: `${head(d, 'Who marshals')}<div class="lines">${list.map(s => `<div class="row">${chip(s)}${now(s) || nobody(s)}<span class="wsub end">${then(s)}</span></div>`).join('')}</div>`, stage: null }; // prettier-ignore
      const s = d.s;
      if (d.o.look === 'line')
        return { html: `<div class="row full"><span class="wh"><span class="t">${esc(d.title) || `Marshal on stage ${s.stage}`}</span></span>${now(s) || nobody(s)}<span class="wsub end">${then(s)}</span></div>`, cls: 'mid', stage: s }; // prettier-ignore
      return { html: `${head(d, 'Who marshals', chip(s))}<div class="row">${now(s) || nobody(s)}</div>${then(s) ? `<span class="wsub">${then(s)}</span>` : ''}`, stage: s }; // prettier-ignore
    },

    rabuttons(d) {
      const s = d.s,
        can = (...c: SF.RallyCommandName[]) => c.find(x => s.commands.includes(x)),
        some = !!s.run?.result || !!s.last;
      const go = can('start', 'restartJump', 'continueRun', 'arm', 'practice'),
        GO: Record<string, string> = {
          arm: 'To the line',
          practice: 'Practice',
          restartJump: 'Start again',
          continueRun: relay(s) ? 'Power on' : 'Continue'
        };
      const list: [string, string | undefined, string?][] = [
        [s.state === 'CarCalled' ? 'Skip car' : 'Call car', s.state === 'CarCalled' ? can('skip') : can('call')],
        [GO[go || ''] || 'Start', go, 'go'],
        ['Stop', can('stop', 'abort')],
        ['Max time', can('breakdown'), 'stop'],
        ['DNF', can('dnf')],
        ['Re-run', can('rerun')],
        [s.state === 'Finished' ? 'Accept, next' : 'Next car', can('next', 'accept')],
        ['Penalty', some ? 'penalty' : undefined],
        ['Edit time', some ? 'editTime' : undefined],
        ['Power off', relay(s) ? 'powerOff' : undefined]
      ];
      return { html: `${head(d, `Run buttons · stage ${s.stage} ${keyOf(s) ? ` · key ${esc(keyOf(s))}` : ''}`)}<div class="ctl grow" style="--n:5">${list.map(x => button(d, x, s.stage, s.lane)).join('')}</div>`, cls: 'fill', stage: s }; // prettier-ignore
    },

    rastandings(d) {
      const c = classFor(d),
        all = listFor(d, c).slice(Math.max(0, (Number(d.o.from) || 1) - 1)),
        per = Number(d.o.rows) || 12,
        { page, pages } = pageOf(d, all.length, per),
        rows = all.slice(page * per, (page + 1) * per);
      if (!rows.length) return { html: quiet(d, none(d, 'No results yet.'), 'Rally standings') };
      return {
        html: `${head(d, `Rally standings · ${c ? esc(c.name) : 'overall'}`, `${pages > 1 ? `${page + 1} / ${pages} ` : ''}${d.o.stamp === false || d.f.event.hideStamp ? '' : `<span class="badge ${d.f.event.stamp === 'final' ? 'fin' : 'prov'}">${d.f.event.stamp}</span>`}`)}${startLine(d)}<div class="st">${rows
          .map(
            r =>
              `<div class="st-r${r.pos === 1 && !r.block ? ' p1' : ''}${r.block ? ' part' : ''}"><span class="st-p">${esc(r.label) || '–'}</span>${plate(car(d, r.entryId).no)}<span class="st-n">${esc(car(d, r.entryId).name)}</span><i class="dotc" style="${cc(d, car(d, r.entryId).classId)}"></i><span class="st-t">${totalOf(d, r)}</span><span class="st-g">${early(d) && r.soFarUs ? 'so far' : gapOf(d, r)}</span></div>`
          ) // prettier-ignore
          .join('')}</div>`
      };
    },

    raclasses(d) {
      const n = Number(d.o.rows) || 5,
        list = d.f.classes.filter(c => c.cars),
        rows = (c: SF.RallyFrameClass) =>
          listFor(d, c)
            .slice(0, n)
            .map(
              r =>
                `<div class="csr${r.pos === 1 && !r.block ? ' p1' : ''}"><span class="ps">${esc(r.label) || '–'}</span>${plate(car(d, r.entryId).no)}<span class="nm">${esc(car(d, r.entryId).name)}</span><span class="fig">${early(d) ? `${totalOf(d, r)}${r.soFarUs ? ' <small>so far</small>' : ''}` : r.pos === 1 && !r.block ? total(d, r.totalUs) : gapOf(d, r)}</span></div>`
            ) // prettier-ignore
            .join('');
      if (!list.length) return { html: quiet(d, 'This rally has no classes.', 'Class standings') };
      if (d.o.look === 'cycle') {
        const i = cycleOf(d, list.length),
          c = list[i];
        return {
          html: `${head(d, esc(c.name), `${i + 1} of ${list.length}`)}${startLine(d)}<div class="csc" style="${cc(d, c.id)}">${rows(c)}</div>`
        };
      }
      return {
        html: `${head(d, 'Class standings', afterWords(d).toLowerCase())}${startLine(d)}<div class="cs grow" style="--n:${list.length}">${list.map(c => `<div class="csc" style="${cc(d, c.id)}"><div class="csh${c.badge ? ' has-m' : ''}"><span>${clMark(c)}${esc(c.name)}</span><small>${c.cars} cars</small></div>${rows(c)}</div>`).join('')}</div>`
      };
    },

    // the cars on one line by their gap to the leader (only cars on the same stages can be compared)
    rastagecard: d => tile(d, d.s),
    raline(d) {
      const c = classFor(d),
        rows = listFor(d, c).filter(r => r.pos !== null && !r.block).slice(0, Number(d.o.rows) || 12), // prettier-ignore
        far = rows.length ? rows[rows.length - 1].gapUs || 0 : 0;
      if (rows.length < 2) return { html: quiet(d, none(d, 'No standings yet.'), 'Standings line') };
      // room for the words, below and above the line, in percent of its length: number and gap, else the number, else only the dot
      const plates = [-99, -99],
        gaps = [-99, -99];
      const dots = rows.map((r, i) => {
        const k = car(d, r.entryId),
          at = far ? ((r.gapUs || 0) / far) * 100 : 0;
        const full = [0, 1].find(y => at - gaps[y] >= 7 && at - plates[y] >= 5.5),
          side = full ?? [0, 1].find(y => at - plates[y] >= 3.6 && at - gaps[y] >= 5.5);
        if (side !== undefined) plates[side] = at;
        if (full !== undefined) gaps[full] = at;
        return `<span class="sl-c${side ? ' up' : ''}${i ? '' : ' p1'}" style="left:${Math.round(at * 10) / 10}%;${cc(d, k.classId)}">${side === undefined ? '' : plate(k.no)}<i></i>${full === undefined ? '' : `<small>${i ? G(d, r.gapUs) : 'leader'}</small>`}</span>`;
      });
      return {
        html: `${head(d, c ? `${esc(c.name)} · gap to the leader` : 'Gap to the leader', afterWords(d))}<div class="sl-l">${dots.join('')}</div>`
      };
    },
    // two cars, stage by stage: who was faster and by how much
    rabattle(d) {
      const cls = classFor(d),
        list = (d.o.who === 'class' ? listFor(d, cls || d.f.classes.find(c => (d.f.standings.classes[c.id] || []).length > 1) || null) : d.f.standings.overall).filter(r => r.pos !== null && !r.block), // prettier-ignore
        byNo = (n: unknown) => d.f.standings.overall.find(r => car(d, r.entryId).no === Number(n));
      const [a, b] = d.o.who === 'cars' ? [byNo(d.o.carA), byNo(d.o.carB)] : list;
      if (!a || !b) return { html: quiet(d, none(d, 'Two cars with a result are needed.'), 'Battle') };
      const x = d.f.cells[a.entryId] || [],
        y = d.f.cells[b.entryId] || [],
        diff = x.map((k, i) => (k.us === null || y[i]?.us == null ? null : k.us - y[i].us!)), // prettier-ignore
        both = diff.filter(n => n !== null),
        sum = both.reduce((n, k) => n + k, 0),
        most = Math.max(1, ...both.map(Math.abs));
      const side = (r: SF.RallyFrameRow, end: boolean) => {
        const k = car(d, r.entryId);
        return `<div class="bt-s${end ? ' end' : ''}" style="${cc(d, k.classId)}"><div class="row">${plate(k.no)}<span class="wn">${esc(k.name)}</span></div><span class="wsub">${esc(classOf(d, k.classId)?.name || '')}${r.label ? ` · P${esc(r.label)}` : ''}</span><span class="bt-t">${totalOf(d, r)}${early(d) && r.soFarUs ? ' <small>so far</small>' : ''}</span></div>`; // prettier-ignore
      };
      const mid = both.length ? `<span class="bt-g">${T(d, Math.abs(sum))}</span><span class="wsub">${sum === 0 ? 'level' : `car ${car(d, (sum < 0 ? a : b).entryId).no} ahead`} · ${both.length} stage${both.length > 1 ? 's' : ''}</span>` : '<span class="wsub">No stage in common yet</span>'; // prettier-ignore
      return {
        html: `${head(d, 'Battle', afterWords(d))}<div class="bt">${side(a, false)}<div class="bt-m">${mid}</div>${side(b, true)}</div><div class="bt-r">${d.f.stages.map((s, i) => { const n = diff[i]; return `<div class="bt-c">${chip(s)}<span class="bt-b">${n === null || n === undefined ? '' : `<i class="${n <= 0 ? 'l' : 'r'}" style="width:${pct(Math.abs(n) / most / 2)}"></i>`}</span><small>${n === null || n === undefined ? '–' : T(d, Math.abs(n))}</small></div>`; }).join('')}</div>` // prettier-ignore
      };
    },

    raoverview(d) {
      const e = d.f.event,
        lead = d.f.standings.overall.find(r => r.pos === 1 && !r.block),
        firsts = d.f.classes.flatMap(c => (d.f.standings.classes[c.id]?.[0]?.pos === 1 ? [{ c, r: d.f.standings.classes[c.id][0] }] : [])); // prettier-ignore
      const fact = (k: string, v: string | number) => `<span class="ov-f"><small>${k}</small><b>${v}</b></span>`;
      return {
        html: `${head(d, esc(e.name), stampIf(d))}<div class="ov">${fact('Runs', `${e.runs}/${e.runsOf}`)}${fact('To go', e.runsOf - e.runs)}${fact('Stages', d.f.stages.length)}${fact('Running', d.f.stages.filter(s => ['Running', 'Countdown', 'JumpStart'].includes(s.state)).length)}</div>${lead ? `<div class="row"><span class="wsub">Leader</span>${plate(car(d, lead.entryId).no)}<span class="wn">${esc(car(d, lead.entryId).name)}</span><span class="st-t end">${total(d, lead.totalUs)}</span></div>` : startLine(d)}<div class="ov-c">${firsts.map(x => `<span class="row">${cl(d, x.c.id)}<span class="st-n">${esc(car(d, x.r.entryId).name)}</span></span>`).join('')}</div>` // prettier-ignore
      };
    },

    racontrol(d) {
      const m = messageNow(d),
        e = d.f.event;
      if (m) return { html: `<div class="row full">${chip(m.s, 'font-size:1.8em')}<span class="mw"><span class="wn big">${m.words}</span><span class="wsub">${esc(m.s.name)}${m.who ? ` · car ${m.who.no} ${esc(m.who.name)}` : ''}</span></span></div>`, cls: `rc-${m.tone}`, stage: m.s }; // prettier-ignore
      const done = e.runs === e.runsOf && e.runs > 0;
      return { html: `<span class="wn big">${done || e.state === 'final' ? `Results ${e.stamp}` : esc(e.name)}</span><span class="wsub">${afterWords(d)}</span>` }; // prettier-ignore
    },

    raleaders(d) {
      const lead = d.f.classes
        .map(c => ({ c, rows: d.f.standings.classes[c.id] || [] }))
        .filter(x => x.rows[0]?.pos)
        .sort((a, b) => (a.rows[0].block ? 1 : 0) - (b.rows[0].block ? 1 : 0) || a.rows[0].totalUs - b.rows[0].totalUs);
      const bests = d.f.stages.filter(s => s.best);
      if (!lead.length && !(early(d) && bests.length && d.o.bests !== false))
        return { html: quiet(d, none(d, 'No results yet.'), 'Class leaders') };
      return {
        html: `${head(d, 'Class leaders')}${startLine(d)}<div class="ldl">${lead.map(({ c, rows: [a, b] }) => `<div class="ld" style="${cc(d, c.id)}">${plate(car(d, a.entryId).no)}<span class="mw"><span class="st-n">${esc(car(d, a.entryId).name)}</span><span class="wsub">${esc(c.name)} leader · ${esc(car(d, a.entryId).car)}</span></span><span class="ldr"><span class="st-t">${total(d, a.totalUs)}</span><span class="st-g">${b && b.gapUs !== null ? `2nd ${b.progress && b.block !== a.block ? b.progress : G(d, b.gapUs)}` : ''}</span></span></div>`).join('')}</div>${d.o.bests === false || !bests.length ? '' : `<div class="wh sub"><span class="t">Stage bests so far</span></div><div class="lines">${bests.map(s => `<div class="row">${chip(s)}${plate(car(d, s.best!.entryId).no)}<span class="st-n">${esc(car(d, s.best!.entryId).name)}</span><span class="fig best end">${T(d, s.best!.us)}</span></div>`).join('')}</div>`}`
      };
    },

    ramatrix(d) {
      const c = classFor(d),
        all = listFor(d, c),
        per = Number(d.o.rows) || 12,
        { page, pages } = pageOf(d, all.length, per),
        rows = all.slice(page * per, (page + 1) * per),
        cars = d.o.cars !== false && !c;
      if (!rows.length) return { html: quiet(d, none(d, 'No results yet.'), 'Stage matrix') };
      const live = (s: Stage) => (s.state === 'Running' ? `${lv(d, 'clock', s)} ▸` : { Countdown: 'lights ▸', JumpStart: 'jump start', Practice: 'practice', CarCalled: 'called', Ready: 'ready', Void: 're-run' }[s.state as string] || '…'); // prettier-ignore
      const cell = (r: SF.RallyFrameRow, i: number) => {
        const x = d.f.cells[r.entryId]?.[i],
          s = F.bothOf(d.f.stages[i])?.find(y => y.run!.entryId === r.entryId) || d.f.stages[i];
        if (s.run?.entryId === r.entryId && !x?.status) return `<td class="run" style="--lc:${hex(s.colour)}">${live(s)}</td>`;
        if (!x?.status) return '<td></td>';
        const best = c ? x.classWin : x.win,
          cls = best ? 'sw1' : x.status === 'MT' ? 'mt' : !c && x.classWin ? 'cw' : '';
        return `<td class="${cls}"${cls === 'cw' ? ` style="${cc(d, car(d, r.entryId).classId)}"` : ''}>${x.us === null ? esc(x.status) : T(d, x.us)}${x.status === 'MT' ? ' MT' : x.M ? '<sup>M</sup>' : x.R ? '<sup>R</sup>' : ''}${x.fx ? `<i class="fxm${x.fx.how === 'show' ? ' open' : ''}" title="${esc(x.fx.label)} ${G(d, x.fx.us)}${x.fx.how === 'show' ? ', not counted' : ''}"></i>` : ''}</td>`;
      };
      const first = d.f.standings.blocks[0],
        note = d.f.standings.blocks.length > 1 ? `Place and total over stages ${first.stages.join(', ')} for groups ${first.groups.map(esc).join(' and ')}; the other groups follow in their own blocks` : '', // prettier-ignore
        fx = new Set(rows.flatMap(r => (d.f.cells[r.entryId] || []).map(x => x.fx?.how))),
        legend = d.o.legend === false ? '' : `<div class="mxf"><span><i class="sw1"></i>${c ? 'Class stage best' : 'Stage best'}</span>${c ? '' : '<span><i class="cw"></i>Class best</span>'}<span><i class="mt"></i>MT = max time</span><span><i class="run"></i>On the stage now</span>${fx.has('count') ? '<span><b class="fxm"></b> Effect in the time</span>' : ''}${fx.has('show') ? '<span><b class="fxm open"></b> Effect, show only</span>' : ''}${note ? `<span>${note}</span>` : ''}</div>`; // prettier-ignore
      return {
        html: `${head(d, `Stage matrix · ${c ? esc(c.name) : 'overall'}`, `${pages > 1 ? `page ${page + 1} of ${pages}` : ''}${stampIf(d, 'font-size:1.1em')}`)}${startLine(d)}<table class="mxw"><thead><tr><th>#</th><th>No</th><th>Driver${cars ? ' · car' : ''}</th>${d.f.stages.map(s => `<th class="sc">${chip(s)}</th>`).join('')}<th>${early(d) ? 'So far' : 'Total'}</th><th>Gap</th></tr></thead><tbody>${rows
          .map(r => {
            const k = car(d, r.entryId);
            return `<tr class="${r.pos === 1 && !r.block ? 'p1' : ''}"><td class="ps">${esc(r.label) || '–'}</td><td>${plate(k.no)}</td><td class="nm">${esc(k.name)}${cars ? `<small>${esc(k.car)} · ${cl(d, k.classId)}</small>` : ''}</td>${d.f.stages.map((_, i) => cell(r, i)).join('')}<td class="tot">${totalOf(d, r)}</td><td class="gp">${gapOf(d, r)}</td></tr>`;
          })
          .join('')}</tbody></table>${legend}`
      };
    },

    rastageresults(d) {
      const s = d.s,
        n = Number(d.o.rows) || 6,
        ran = s.order.filter(id => s.rows.some(r => r.entryId === id)).length;
      if (!s.rows.length) return { html: quiet(d, 'No run on this stage yet.', `Stage ${s.stage} results`), stage: s };
      return {
        html: `${head(d, `Stage ${s.stage} results so far`, `${s.runs} of ${s.of} runs${s.group ? ` · group ${esc(s.group)} ${ran} of ${s.order.length} done` : ''}`)}<div class="cells" style="--n:${n}">${s.rows.slice(0, n).map((r, i) => `<div class="cell${i ? '' : ' best'}"><small>P${r.pos ?? '–'} · ${esc(car(d, r.entryId).name)}</small><b>${r.us === null ? r.status : T(d, r.us)}${r.M ? ' M' : ''}</b><em class="mut">car ${car(d, r.entryId).no}</em></div>`).join('')}</div>`, // prettier-ignore
        stage: s
      };
    },

    raonstage(d) {
      if (d.o.show === 'one') return tile(d, d.s);
      const slot = d.f.slot,
        rows = rowsOf(d.f);
      if (d.o.look === 'strip')
        return {
          html: `${head(d, 'On stage now', esc(d.f.event.name))}<div class="osn" style="--n:${rows.length}">${rows
            .map(s => {
              const w = s.state === 'Running' && s.run ? (isLap(s) ? `lap ${s.run.lap}` : 'running') : ({ Practice: 'practice', Countdown: 'lights', CarCalled: 'called', Idle: s.nextGroup ? 'free' : 'idle' } as Record<string, string>)[s.state] || stateWord(s).toLowerCase(); // prettier-ignore
              return `<div class="ost rs-${stateKey(s)}" style="--lc:${hex(s.colour)}"><span class="sst"><i></i>S${s.stage}${laneTag(s)} · ${w}</span><span class="nmr">${s.run ? `${plate(car(d, s.run.entryId).no)}<span class="wn">${esc(surname(car(d, s.run.entryId).name))}</span>` : '<span class="wn mut">–</span>'}</span><span class="tm${s.run?.clock.mode === 'zero' || !s.run ? ' mut' : ''}">${s.state === 'Countdown' || s.state === 'JumpStart' ? lamps(d, s) : s.run && s.run.clock.mode !== 'zero' ? clock(d, s) : '–'}</span></div>`;
            })
            .join('')}</div>`,
          cls: 'strip'
        };
      return {
        html: `${head(d, 'On stage now', slot ? `slot ${slot.n} of ${slot.of} · ${lv(d, 'slot')} left` : '')}<div class="osn grow" style="--n:${rows.length > 5 ? Math.ceil(rows.length / 2) : rows.length}">${rows
          .map(s => {
            const r = s.run,
              c = car(d, r?.entryId),
              w = s.state === 'Running' && r && isLap(s) ? lapWords(r, ' / ') : s.state === 'Practice' && r && d.f.event.practiceLaps ? `Practice · ${r.lap} / ${d.f.event.practiceLaps}` : s.state === 'Idle' && s.nextGroup ? 'Idle · free' : stateWord(s); // prettier-ignore
            const time = s.state === 'Countdown' || s.state === 'JumpStart' ? lamps(d, s) : !r ? '–' : `${clock(d, s)}${r.projected ? ` <span class="gapn ${gapColour(r.projected.gapUs)}">${G(d, r.projected.gapUs)}</span>` : s.state === 'Finished' && r.result?.pos ? ` <span class="gapn">P${r.result.pos}</span>` : ''}`; // prettier-ignore
            return `<div class="ost rs-${stateKey(s)}" style="--lc:${hex(s.colour)}"><span class="sst">${chip(s, 'font-size:1.6em')}<i></i>${w}</span><span class="nmr">${r ? `${plate(c.no)}<span class="wn">${esc(c.name)}</span>` : `<span class="wn mut">${s.state === 'Closed' ? 'Closed' : 'No group'}</span>`}</span>${r ? cl(d, c.classId) : '<span class="cl none">–</span>'}<span class="tm${!r || r.clock.mode === 'zero' ? ' mut' : ''}${s.state === 'MaxTime' ? ' mx' : ''}">${time}</span><span class="nx">${nextWords(d, s)}</span></div>`;
          })
          .join('')}</div>`
      };
    },

    rabanner(d) {
      const e = d.f.event,
        win = d.f.standings.overall,
        won = e.state === 'final' && win[1]?.gapUs ? `${esc(car(d, win[0].entryId).name)} wins by ${T(d, win[1].gapUs)}` : '';
      return {
        html: `${head(d, `${esc(e.name)}${won ? ' · rally finished' : ''}`, won ? '' : dateText(e.date))}<div class="row base"><span class="wn big">${won || afterWords(d)}</span>${won ? '' : `<span class="wsub">${[`${e.runs} of ${e.runsOf} runs`, runningWords(d)].filter(Boolean).join(' · ')}</span>`}</div>`
      };
    },

    raprogress(d) {
      const e = d.f.event,
        slot = d.f.slot;
      if (d.o.what === 'words')
        return { html: `${head(d, esc(e.name))}<span class="wn big">${afterWords(d)}</span><span class="wsub">${[runningWords(d) ? `Stages ${d.f.stages.filter(s => ['Running', 'Countdown', 'JumpStart'].includes(s.state)).map(s => s.stage).join(' and ')} running` : '', `results ${e.stamp}`].filter(Boolean).join(' · ')}</span>`, cls: 'centre' }; // prettier-ignore
      if (d.o.what === 'car') {
        const id = d.s.run?.entryId || d.s.last?.entryId;
        if (!id) return { html: quiet(d, 'No car on this stage yet.', 'Event progress'), stage: d.s };
        const c = car(d, id),
          cells = d.f.cells[id] || [],
          plan = d.f.rotation?.groups.find(g => g.id === c.group)?.cells || [],
          order = plan.length ? plan.filter(x => x.stage !== null).map(x => d.f.stages.find(s => s.stage === x.stage)!) : d.f.stages,
          done = cells.filter(x => x.status).length,
          on = F.deskOfCar(d.f, id)?.stage, // (on either lane)
          next = plan.find(x => x.state === 'next' || x.state === 'later');
        return {
          html: `${head(d, `Car ${c.no} · ${esc(c.name)}`, `stage ${Math.min(done + (d.s.run?.entryId === id && !cells[d.f.stages.findIndex(x => x.stage === d.s.stage)]?.status ? 1 : 0), d.f.stages.length)} of ${d.f.stages.length}`)}<div class="ep-dots">${order.map(s => `<span class="${on === s.stage ? 'cur' : cells[d.f.stages.indexOf(s)]?.status ? 'd' : ''}" style="--lc:${hex(s.colour)}">${s.stage}</span>`).join('')}</div><span class="wsub">${[d.s.run?.entryId === id ? `${esc(d.s.name)} now` : '', next ? `${esc(d.f.stages.find(s => s.stage === next.stage)?.name)} in slot ${next.slot}` : ''].filter(Boolean).join(' · ') || afterWords(d)}</span>`,
          stage: null
        };
      }
      const n = d.f.stages.length;
      return {
        html: `${head(d, 'Event progress', slot ? `slot ${slot.n} of ${slot.of}` : '')}<div class="ep-v"><b>${e.runs}</b><span>of ${e.runsOf} runs${e.endWall ? ` · ends ${clockOf(e.endWall)}` : ''}</span></div><div class="ep-b" style="--n:${n}">${d.f.stages.map(s => `<i style="--lc:${hex(s.colour)};--p:${s.of ? pct(s.runs / s.of) : '0%'}"></i>`).join('')}</div><div class="ep-l" style="--n:${n}">${d.f.stages.map(s => `<span>${s.runs}/${s.of}</span>`).join('')}</div>`
      };
    },

    rafeed(d) {
      const n = Number(d.o.rows) || 7,
        stage = (x: SF.RallyFrameFeed) => d.f.stages.find(s => s.stage === x.stage),
        value = (x: SF.RallyFrameFeed) => x.kind === 'finish' || x.kind === 'manual' ? (x.stageBest ? `<span class="fig best">${T(d, x.us)}</span>` : `<span class="fig">${T(d, x.us)}${x.kind === 'manual' ? ' M' : ''}</span>`) : x.kind === 'rerun' ? '<span class="badge warn">Re-run</span>' : x.kind === 'maxTime' ? '<span class="badge max">Max time</span>' : x.kind === 'dnf' || x.kind === 'dns' ? `<span class="badge bad">${x.kind}</span>` : '<span class="badge ghost">Director</span>', // prettier-ignore
        who = (x: SF.RallyFrameFeed) =>
          `<b>Car ${car(d, x.entryId).no}</b> ${esc(car(d, x.entryId).name)}${x.text ? ' · ' + esc(x.text) : ''}`;
      if (d.o.look === 'line') {
        const on = rowsOf(d.f).filter(s => ['Running', 'Countdown', 'JumpStart'].includes(s.state) && s.run);
        return {
          html: `<div class="row full line"><span class="wh"><span class="t">${esc(d.title) || 'Hall feed'}</span></span>${on.map(s => `<span>${chip(s)} <b>Car ${car(d, s.run!.entryId).no}</b> ${esc(car(d, s.run!.entryId).name)} · ${s.state === 'Running' ? passedWords(s).toLowerCase() : stateWord(s).toLowerCase()}</span>`).join('')}${d.f.feed.slice(0, Math.max(1, n - on.length)).map(x => `<span>${stage(x) ? chip(stage(x)!) : ''} ${who(x)} ${x.stageBest ? `<span class="badge best">Stage best ${T(d, x.us)}</span>` : value(x)}</span>`).join('')}</div>`, // prettier-ignore
          cls: 'mid clip'
        };
      }
      if (!d.f.feed.length) return { html: quiet(d, 'Every finish and every decision shows here.', 'Hall feed') };
      return {
        html: `${head(d, 'Hall feed', 'all stages')}<div>${d.f.feed
          .slice(0, n)
          .map(
            (x, i) =>
              `<div class="fd-r${i ? '' : ' new'}"><small>${clockOf(x.wall)}</small>${stage(x) ? chip(stage(x)!) : '<span></span>'}<span class="cut">${who(x)}</span>${value(x)}</div>`
          )
          .join('')}</div>`
      };
    },

    rastagebest(d) {
      // the newest stage best that is still one
      const x = d.f.feed.find(y => y.stageBest),
        s = x && d.f.stages.find(y => y.stage === x.stage);
      if (!x || !s) return { html: quiet(d, 'No stage best yet.', 'Stage best') };
      const c = car(d, x.entryId);
      return { html: `<span class="sb-l">Stage<br>best</span><span class="mw grow"><span class="wh">${chip(s)}<span class="t">${esc(s.name)} · stage best tonight</span></span><span class="row">${plate(c.no)}<span class="wn">${esc(c.name)}</span></span></span><span class="fig best sb-t">${T(d, x.us)}</span>`, cls: 'sb' }; // prettier-ignore
    },

    rarow(d) {
      const s = d.s,
        r = s.run,
        g = s.nextGroup,
        can = (...c: SF.RallyCommandName[]) => c.find(x => s.commands.includes(x)),
        go = can('start', 'restartJump', 'continueRun', 'arm');
      return {
        html: `<div class="hc-r">${chip(s, 'font-size:1.5em')}${pill(s)}<span class="row">${r ? `${plate(car(d, r.entryId).no)}<span class="st-n">${esc(car(d, r.entryId).name)}</span>` : `<span class="st-n mut">${g ? `Group ${esc(g.group)} next ${clockOf(g.startWall)}` : '–'}</span>`}</span><span class="fig">${s.state === 'Countdown' || s.state === 'JumpStart' ? lamps(d, s) : s.state === 'Practice' && r && d.f.event.practiceLaps ? `${r.lap}/${d.f.event.practiceLaps}` : r && r.clock.mode !== 'zero' ? clock(d, s) : r ? '–' : ''}</span><span class="ctl" style="--n:4">${[
          ['Call', can('call', 'next')],
          ['Start', go, 'go'],
          ['Max', can('breakdown'), 'stop'],
          ['More', 'more']
        ]
          .map(x => button(d, x as [string, string | undefined, string?], s.stage, s.lane))
          .join('')}</span></div>`,
        cls: 'slim mid stripe',
        stage: s
      };
    },

    rahallbuttons(d) {
      const keys = d.f.stages.length;
      return { html: `${head(d, 'Hall · all stages')}<div class="ctl" style="--n:3">${button(d, [d.f.stages.every(relay) ? 'Hall stop · all power off' : 'Hall stop · every stage', 'hallStop', 'halt'], 0)}${button(d, ['Call next group', d.f.slot?.nextWall ? 'nextSlot' : undefined], 0)}${button(d, ['Announce', 'announce'], 0)}</div><span class="wsub foot">Keys: F1–F${keys} are the backup keys of the stages while Hall Control is open</span>` }; // prettier-ignore
    },

    rastamp(d) {
      const beside = d.o.beside === 'classes' ? `<span class="wsub">Class</span>${[null, ...d.f.classes].map(c => `<button type="button" class="badge ${(c?.id ?? null) === d.classId ? 'ink' : 'ghost'}" data-rally-class="${esc(c?.id ?? '')}">${c ? esc(c.name) : 'All'}</button>`).join('')}` : d.o.beside === 'words' ? `<span class="wsub">${d.f.event.stamp === 'final' ? "After the Director's final check" : "Until the Director's final check"}</span>` : ''; // prettier-ignore
      return {
        html: `<div class="row full${beside ? '' : ' mids'}">${beside}<span class="${beside ? 'end' : ''}">${stamp(d, 'font-size:1.15em')}</span></div>`,
        cls: 'mid'
      };
    },

    rarotation(d) {
      const r = d.f.rotation,
        slot = d.f.slot;
      if (!r || !slot) return { html: quiet(d, 'This rally has no group rotation.', 'Group rotation') };
      const at = (n: number | null) => d.f.stages.find(s => s.stage === n) || null;
      const call = callNow(d);
      if (call) {
        const s = at(call.stage)!,
          g = r.groups.find(x => x.id === call.group)!;
        return {
          html: `${head(d, 'Group change')}<span class="wn huge">Group ${esc(call.group)} to stage ${call.stage}</span><div class="row">${chip(s, 'font-size:1.6em')}<span class="wsub">${esc(s.name)} · ${g.drivers.map(esc).join(', ')}</span></div><div class="rot-call"><span class="wsub">Slot ${slot.n + 1} starts in</span><span class="fig">${lv(d, 'next')}</span></div>`,
          cls: 'midv'
        };
      }
      const foot = slot.nextWall ? `<div class="rot-call foot"><span class="wsub">Next slot · ${clockOf(slot.nextWall)}</span><b>${slot.moves.map(m => `${esc(m.group)} → ${m.stage}`).join(' · ')}</b><span class="fig">${lv(d, 'slot')}</span></div>` : ''; // prettier-ignore
      if (d.o.look === 'stages')
        return {
          html: `${head(d, `Group rotation · ${slot.minutes} min per stage`, `slot ${slot.n} of ${slot.of} · ${clockOf(slot.startWall)}–${clockOf(slot.endWall)}`)}<div class="rot by" style="--n:${d.f.stages.length}"><span></span>${d.f.stages.map(s => `<span class="h">${chip(s)}<span class="cut">${esc(s.name)}</span></span>`).join('')}${r.groups
            .map(
              g =>
                `<span class="g"><span>Group ${esc(g.id)}</span><small>${g.drivers.map(n => esc(n.split(' ')[0])).join(', ')}</small></span>${d.f.stages
                  .map(s => {
                    const c = g.cells.find(x => x.stage === s.stage),
                      late = c?.state === 'now' && s.group === g.id && s.lateMin;
                    return `<span class="c ${c ? CELL[c.state] : ''}${late ? ' late' : ''}" style="--lc:${hex(s.colour)}">${!c ? '–' : c.state === 'done' ? 'done' : c.state === 'now' ? `NOW${late ? ` · late ${s.lateMin} min` : ''}` : clockOf(c.startWall)}</span>`;
                  })
                  .join('')}`
            ) // prettier-ignore
            .join('')}</div>`
        };
      return {
        html: `${head(d, 'Group rotation', `${slot.minutes} min per stage`)}<div class="rot" style="--n:${slot.of}"><span></span>${Array.from({ length: slot.of }, (_, i) => `<span class="h${i + 1 === slot.n ? ' now' : ''}">Slot ${i + 1}${i + 1 === slot.n ? ' · now' : ''}</span>`).join('')}${r.groups
          .map(
            g =>
              `<span class="g">${esc(g.id)}</span>${g.cells
                .map(c => {
                  const s = at(c.stage);
                  return `<span class="c ${CELL[c.state]}" style="--lc:${hex(s?.colour)}">${s ? chip(s) : 'rest'}${s && c.state === 'now' ? `<span class="cut">${esc(s.name)}</span>` : ''}</span>`;
                })
                .join('')}`
          ) // prettier-ignore
          .join('')}</div>${foot}`
      };
    },

    raslot(d) {
      const s = d.f.slot;
      if (!s) return { html: quiet(d, 'This rally has no slots.', 'Slot') };
      const over = d.wall >= s.endWall;
      return { html: `${head(d, `Group rotation · slot ${s.n} of ${s.of}`)}<div class="row base"><span class="fig slotv">${over && s.nextWall ? lv(d, 'next') : lv(d, 'slot')}</span><span class="wsub">${over && s.nextWall ? `until slot ${s.n + 1}` : `left${s.nextWall ? ` · next slot ${clockOf(s.nextWall)}` : ' · the last slot'}`}</span></div>` }; // prettier-ignore
    },

    rarunorder(d) {
      const s = d.s,
        g = s.group || s.nextGroup?.group,
        order = s.group ? s.order : s.nextGroup?.first || [],
        n = Number(d.o.rows) || 4,
        at = new Map((F.bothOf(s) || [s]).map(x => [x.run?.entryId ?? null, x])), // (two cars at once: both are on the stage)
        ran = (id: string) => s.rows.find(r => r.entryId === id),
        open = order.findIndex(id => !ran(id) || at.has(id)),
        from = Math.max(0, Math.min(open < 0 ? order.length : open, order.length - n)),
        done = order.slice(0, from).map(id => car(d, id).no);
      if (!g) return { html: quiet(d, 'No group on this stage.', 'Run order'), cls: 'top', stage: s };
      const what = (id: string) => (at.has(id) ? { Running: 'on stage', CarCalled: 'called', Practice: 'practice', Countdown: 'countdown' }[at.get(id)!.state as string] || stateWord(at.get(id)!).toLowerCase() : ran(id) ? T(d, ran(id)!.us) : id === s.next[0] ? 'next' : ''); // prettier-ignore
      return {
        html: `${head(d, `Group ${esc(g)} · run order`, chip(s))}<div class="lines">${order
          .slice(from, from + n)
          .map(
            (id, i) =>
              `<div class="row"><span class="fig mut turn">${from + i + 1}</span>${plate(car(d, id).no)}<span class="st-n">${esc(car(d, id).name)}</span><span class="wsub end">${what(id)}</span></div>`
          )
          .join(
            ''
          )}</div><span class="wsub foot">${[done.length ? `done: ${done.join(' · ')}` : '', s.lateMin ? `${s.lateMin} min late` : '', !s.group && s.nextGroup ? `from ${clockOf(s.nextGroup.startWall)}` : ''].filter(Boolean).join(' · ') || '&nbsp;'}</span>`,
        cls: 'top',
        stage: s
      };
    },

    ratimecard(d) {
      const no = Number(d.o.carNo) || 0,
        id = no ? Object.keys(d.f.cars).find(k => d.f.cars[k].no === no) : d.s?.run?.entryId || d.s?.last?.entryId;
      if (!id) return { html: quiet(d, no ? `There is no car ${no} in this rally.` : 'No car on this stage yet.', 'Time card') };
      const c = car(d, id),
        row = d.f.standings.overall.find(r => r.entryId === id),
        plan = d.f.rotation?.groups.find(g => g.id === c.group)?.cells || [];
      let sum = 0;
      const lines = d.f.stages.map((s, i) => {
        const x = d.f.cells[id]?.[i],
          on = (s.lanes || [s]).find(y => y.run?.entryId === id),
          what = on ? stateWord(on).toLowerCase() : plan.find(p => p.stage === s.stage),
          slot = typeof what === 'object' ? (s.order.includes(id) ? `turn ${s.order.indexOf(id) + 1}` : `slot ${what.slot}`) : what || '';
        if (!x?.status) return `<tr><td>${chip(s)}${esc(s.name)}</td><td class="pend">${slot}</td><td></td><td></td><td></td></tr>`;
        sum += x.us || 0;
        return `<tr><td>${chip(s)}${esc(s.name)}</td><td class="${x.win ? 'best' : x.status === 'MT' ? 'mt' : ''}">${x.us === null ? esc(x.status) : T(d, x.us)}${x.status === 'MT' ? ' MT' : x.M ? ' M' : x.R ? ' R' : ''}</td><td class="pend">${x.penaltyUs ? G(d, x.penaltyUs) : '–'}</td><td${x.win ? ' class="best"' : ''}>${x.pos ?? '–'}</td><td>${total(d, sum)}</td></tr>`;
      });
      return {
        html: `<div class="tc-h">${plate(c.no)}<span class="mw"><span class="wn">${esc(c.name)}</span><span class="wsub">${esc(c.car)} · ${cl(d, c.classId)}${c.group ? ` · Group ${esc(c.group)}` : ''}${c.second ? ' · second car' : ''}</span></span><span class="end">${stampIf(d)}</span></div><table class="tcr"><thead><tr><th>Stage</th><th>Time</th><th>Pen.</th><th>Pos</th><th>Total</th></tr></thead><tbody>${lines.join('')}<tr class="tot"><td>Rally</td><td colspan="3" class="pend say">${row?.pos ? `${/^\d/.test(row.label) ? 'P' : ''}${esc(row.label)} overall${row.classPos && !row.block ? ` · P${row.classPos} in class` : ''} · ` : ''}${row?.done ?? 0} of ${d.f.stages.length} stages</td><td>${total(d, sum)}</td></tr></tbody></table>`,
        cls: 'tc'
      };
    },

    rapodium(d) {
      const c = classFor(d),
        foot = d.o.stamp === false || d.f.event.hideStamp ? '' : `<div class="row mids">${stamp(d)}</div>`;
      if (d.o.what === 'winners') {
        const list = d.f.classes.map(x => ({ x, r: (d.f.standings.classes[x.id] || []).find(r => r.pos === 1) })).filter(y => y.r);
        if (!list.length) return { html: quiet(d, none(d, 'No results yet.'), 'Class winners') };
        return { html: `${head(d, d.f.event.stamp === 'final' ? 'Class winners' : 'Class leaders', d.f.event.stamp)}<div class="podc" style="--n:${list.length}">${list.map(({ x, r }) => `<div class="pc1" style="${cc(d, x.id)}">${cl(d, x.id)}${plate(car(d, r!.entryId).no)}<span class="nm">${esc(car(d, r!.entryId).name)}</span><span class="wsub">${esc(car(d, r!.entryId).car)}</span></div>`).join('')}</div>${foot}` }; // prettier-ignore
      }
      const cls = d.o.what === 'class' ? c || d.f.classes[0] : null,
        rows = ((cls ? d.f.standings.classes[cls.id] : d.f.standings.overall) || []).filter(r => r.pos !== null).slice(0, 3);
      if (!rows.length) return { html: quiet(d, none(d, 'No results yet.'), 'Podium') };
      const step = (r: SF.RallyFrameRow | undefined, i: number) => (r ? `<div class="pd p${i + 1}">${carPic(d, r.entryId)}<span class="nm">${esc(d.o.surnames === true ? surname(car(d, r.entryId).name) : car(d, r.entryId).name)}</span><span class="fig">${i ? (r.block !== rows[0].block ? r.progress : G(d, r.gapUs)) : total(d, r.totalUs)}</span><span class="blk">${r.pos}</span></div>` : '<div class="pd"></div>'); // prettier-ignore
      return {
        html: `${head(d, cls ? esc(cls.name) : 'Overall podium', stampIf(d, 'font-size:1.1em'))}<div class="pod grow">${[step(rows[1], 1), step(rows[0], 0), step(rows[2], 2)].join('')}</div>`
      };
    },

    rawall(d) {
      const O = over(),
        look = { end: 'endurance', night: 'nightrace', her: 'heritage', gp: 'grandprix', brd: 'stageboard' }[d.theme] || 'classic';
      return { html: foreign(O.html(d.f, { view: wallPage(d), look, stamp: d.o.stamp !== false })), cls: 'wall' };
    },
    raawards(d) {
      const n = Number(d.o.award) || 0,
        list = d.f.awards.filter(a => a.winners.length),
        one = n ? d.f.awards[n - 1] : null;
      if (n && !one?.winners.length) return { html: quiet(d, one ? 'Nobody leads this award yet.' : `This rally has no award ${n}.`, one ? esc(one.label) : 'Side awards') }; // prettier-ignore
      if (!list.length) return { html: quiet(d, 'No side awards yet.', 'Side awards') };
      const value = (a: (typeof list)[number]) => {
        const w = a.winners[0];
        return w.count !== null ? String(w.count) : w.stage !== null ? T(d, w.us) : total(d, w.us);
      };
      if (one) {
        const c = car(d, one.winners[0].entryId);
        return { html: `${head(d, esc(one.label))}<div class="row aw1">${plate(c.no, 'font-size:1.4em')}<span class="mw"><span class="wn big">${esc(c.name)}</span><span class="wsub">${esc(c.car)} · ${esc(classOf(d, c.classId)?.name)}</span></span><span class="fig end aw-v">${value(one)}</span></div><span class="wsub">${[one.second ? `2 ${esc(car(d, one.second.entryId).name)} ${G(d, one.second.gapUs)}` : '', `${one.done} stages run`].filter(Boolean).join(' · ')}</span>`, cls: 'midv' }; // prettier-ignore
      }
      return {
        html: `${head(d, 'Side awards', d.o.stamp === false || d.f.event.hideStamp ? '' : d.f.event.stamp)}<div class="aw">${list
          .map(a => {
            const names = a.winners.map(w => esc(car(d, w.entryId).name)).join(' · '),
              c = car(d, a.winners[0].entryId),
              st = d.f.stages.find(s => s.stage === a.winners[0].stage);
            return `<div class="awr"><span class="ic">${icon(/junior/i.test(a.label) ? 'junior' : /ready/i.test(a.label) ? 'rtr' : 'cup')}</span><span class="mw"><small>${esc(a.label)}</small><span class="nm">${names}</span> <span class="sub">${a.winners.length > 1 ? `${a.winners[0].count ?? ''} each` : `${c.no} · ${esc(c.car)}${st ? ' · ' + esc(st.name) : a.second && !st ? ` · ahead of ${esc(car(d, a.second.entryId).name)} by ${T(d, a.second.gapUs)}` : ''}`}</span></span><span class="fig">${value(a)}</span></div>`;
          })
          .join('')}</div>`
      };
    },

    rachamp(d) {
      const c = d.f.champ,
        k = classFor(d);
      if (!c) return { html: quiet(d, 'This rally is not a round of a championship.', 'Championship') };
      // (points per class: the class of the widget, else the first one that has points, by its name)
      const first = c.drivers.length ? undefined : d.f.classes.find(x => c.classes[x.id]?.length),
        of = k && c.classes[k.id] ? k : first,
        rows = (of ? c.classes[of.id] : c.drivers).slice(0, Number(d.o.rows) || 5);
      return {
        html: `${head(d, `${esc(c.name)}${of ? ` · ${esc(of.name)}` : ''}`, `round ${c.round} of ${c.rounds}${c.bestN ? ` · best ${c.bestN} of ${c.rounds}` : ''}`)}<div>${rows
          .map(
            r =>
              `<div class="chr${r.pos === 1 ? ' p1' : ''}"><span class="ps">${r.pos}</span><span class="mv ${r.move === null || !r.move ? 'eq' : r.move > 0 ? 'up' : 'dn'}">${r.move === null ? 'new' : !r.move ? '=' : (r.move > 0 ? '▲' : '▼') + Math.abs(r.move)}</span><span class="nm">${esc(r.name)}</span><span class="td">+${r.add}</span><span class="pt">${r.total}</span></div>`
          ) // prettier-ignore
          .join(
            ''
          )}</div><div class="row foot">${stampIf(d)}<span class="wsub">${[c.bonus.length ? `power stage bonus ${c.bonus.join('/')}` : '', d.f.event.powerStage && c.bonus.length ? `on stage ${d.f.event.powerStage}` : ''].filter(Boolean).join(' ')}</span></div>`
      };
    },

    rahardware(d) {
      const dot = (cls: string, word: string) => `<span class="dot ${cls}">${word}</span>`,
        litOf = (s: Stage) => F.lights(s, d.now);
      if (d.o.show === 'one') {
        const s = d.s,
          v = s.device;
        if (!v)
          return {
            html: `${head(d, `${esc(s.name)} · hardware`, '', s)}<div class="quiet">No device is set for this stage.</div>`,
            cls: 'top',
            stage: s
          };
        return { html: `${head(d, `${esc(s.name)} · hardware`, '', s)}<div class="cells" style="--n:${Math.max(2, v.sensors.length)}">${v.sensors.map(x => `<div class="cell"><small>${esc(x.label)}</small><b class="word ${!x.ok || !v.connected ? 'bad' : x.blocked ? 'warnc' : 'good'}">● ${!v.connected || !x.ok ? 'no signal' : x.blocked ? 'blocked' : 'clear'}</b></div>`).join('')}</div><div class="row">${dot(v.connected ? '' : 'rd', [v.source, v.board, v.port].filter(Boolean).map(esc).join(' · '))}<span class="wsub end">${v.aliveSec !== undefined ? `keep-alive ${v.aliveSec} s` : ''}</span></div>`, cls: 'top', stage: s }; // prettier-ignore
      }
      const src = new Set(d.f.stages.filter(s => s.device).map(s => s.device!.source + s.device!.port)),
        lost = d.f.stages.filter(s => s.device && !s.device.connected).length;
      return {
        html: `${head(d, 'Stage hardware', `${src.size} source${src.size === 1 ? '' : 's'} · ${lost ? `${lost} not connected` : 'all connected'}`)}<div class="hw"><div class="hwr h"><span></span><span>Timed by</span><span>Sensors</span><span>Power</span><span>Lights</span><span>Marshal</span></div>${d.f.stages
          .map(s => {
            const v = s.device;
            if (!v)
              return `<div class="hwr">${chip(s)}<span class="src">Keyboard<small>${keyOf(s) ? `key ${esc(keyOf(s))}` : 'no key'}</small></span>${dot('na', '–').repeat(4)}</div>`;
            const good = v.sensors.filter(x => x.ok).length,
              on = s.power ?? v.power === 'on',
              l = litOf(s);
            return `<div class="hwr">${chip(s)}<span class="src">${[v.source, v.board].filter(Boolean).map(esc).join(' · ')}<small>${[v.port, v.ms != null ? `${v.ms} ms` : v.note].filter(Boolean).map(esc).join(' · ')}</small></span>${dot(!v.connected ? 'rd' : good < v.sensors.length ? 'am' : '', `${good} / ${v.sensors.length}`)}${v.power === 'hand' ? dot('na', 'by hand') : v.power === 'none' ? dot('na', 'none') : dot(on ? '' : 'off', on ? 'On' : 'Off')}${v.lights === 'none' ? dot('na', 'none') : l.lit ? dot(l.colour === 'green' ? '' : l.colour === 'amber' ? 'am' : 'rd', l.colour === 'green' ? 'Green' : l.colour === 'amber' ? 'Jump' : `${l.lit} of 5`) : dot('off', 'Off')}${v.marshal === 'none' ? dot('na', 'none') : dot(v.marshal === 'pressed' ? 'am' : '', v.marshal === 'pressed' ? 'Pressed' : 'Ready')}</div>`;
          })
          .join('')}</div>`
      };
    },

    rapbests(d) {
      const p = d.f.practice,
        s = d.s;
      return { html: `<div class="cells grow" style="--n:3"><div class="cell best"><small>My PB</small><b>${T(d, p?.pbUs)}</b></div><div class="cell"><small>Stage record</small><b>${T(d, s.record?.us)}</b></div><div class="cell"><small>Today best</small><b>${T(d, p?.todayUs)}</b></div></div>`, cls: 'fill', stage: s }; // prettier-ignore
    },
    raruns(d) {
      const p = d.f.practice,
        runs = (p?.runs || []).slice(-(Number(d.o.rows) || 5)).reverse();
      if (!runs.length) return { html: quiet(d, 'Your runs show here.', 'Last runs'), stage: d.s };
      return { html: `${head(d, 'Last runs', p!.pbUs !== null ? 'gap to my PB' : '')}<div class="lines">${runs.map(r => `<div class="row"><span class="wsub">Run ${r.n}</span><span class="fig end">${r.us === null ? 'DNF' : T(d, r.us)}</span><span class="fig wsub gapw">${r.us !== null && p!.pbUs !== null ? G(d, r.us - p!.pbUs) : ''}</span></div>`).join('')}</div>`, stage: d.s }; // prettier-ignore
    },
    raghost(d) {
      const s = d.s,
        p = d.f.practice,
        at = pointCells(d, s, 'pb')
          .filter(x => x.gap !== null)
          .pop();
      if (!p?.pbUs) return { html: quiet(d, 'Drive a run first: your best one becomes the ghost.', 'Ghost of my PB'), stage: s };
      return { html: `${head(d, 'Ghost of my PB', T(d, p.pbUs), s)}<div class="osn-bar"><i ${shape('way', s)} style="width:${pct(wayShare(s, d.now))}"></i></div><span class="wsub">${at ? `${T(d, Math.abs(at.gap!))} ${at.gap! < 0 ? 'ahead of' : 'behind'} the PB ghost at ${at.p.label.toLowerCase()}` : 'The ghost starts with you'}</span>`, stage: s }; // prettier-ignore
    }
  };
  const CELL: Record<string, string> = { done: 'done', now: 'now', next: 'nxt', later: '' };

  // the driver's own tags after the name of the car: three of them at most, and they are cut short with it when there is no room
  const tags = (d: Draw, c: SF.RallyFrameCar) =>
    d.o.tags === false
      ? ''
      : (c.tags || [])
          .slice(0, 3)
          .map(t => ` <i class="tag">${esc(String(t).slice(0, 24))}</i>`)
          .join('');

  // a tile of On Stage Now on its own
  function tile(d: Draw, s: Stage): Drawn {
    const r = s.run,
      c = car(d, r?.entryId),
      right = pill(s),
      foot = r || s.next.length ? `<div class="osn-foot">${s.next[0] ? `Next ${plate(car(d, s.next[0]).no)}<b>${esc(car(d, s.next[0]).name)}</b>` : 'Last car of the group'}<span class="end">${s.group ? `Group ${esc(s.group)}${s.lateMin ? ' · late' : ''}` : ''}</span></div>` : `<div class="osn-foot">${s.nextGroup ? `Group ${esc(s.nextGroup.group)} next · ${clockOf(s.nextGroup.startWall)}` : 'No car'}</div>`; // prettier-ignore
    let mid = '';
    if (!r)
      mid = `<div class="osn-say mut">–</div><span class="wsub">${s.record ? `Record ${T(d, s.record.us)} · ` : ''}${esc(s.surface)}</span>`;
    else {
      const who = `<div class="row">${plate(c.no)}<span class="wn">${esc(c.name)}</span></div><div class="row">${cl(d, c.classId)}<span class="wsub">${esc(c.car)}${c.junior ? ' · junior' : ''}${tags(d, c)}</span></div>`;
      const time = `<div class="row base osn-t"><span class="osn-clock${s.state === 'MaxTime' || s.state === 'DNF' ? ' mx' : ''}">${clock(d, s)}</span><span class="wsub end">${s.state === 'Running' ? passedWords(s) : s.state === 'Finished' && r.result?.pos ? `P${r.result.pos} · ${G(d, r.result.gapUs)}` : r.result?.stoppedUs != null ? 'at ' + T(d, r.result.stoppedUs) : ''}</span></div>`;
      if (s.state === 'Running') mid = `${who}${time}<div class="osn-bar"><i ${shape('way', s)} style="width:${pct(wayShare(s, d.now))}"></i></div>`;
      else if (['Finished', 'MaxTime', 'DNF'].includes(s.state)) mid = who + time;
      else if (s.state === 'Countdown' || s.state === 'JumpStart') mid = `${who}<div class="row osn-t">${lamps(d, s, 'font-size:1.9em')}<span class="wsub end">${s.lights.jump ? 'jump start' : 'standing start'}</span></div>`;
      else mid = `${who}<div class="osn-say rs-${stateKey(s)}">${s.state === 'Practice' ? `Practice · ${practiceWords(d, s)}` : s.state === 'CarCalled' ? `Car ${c.no} to the line` : s.state === 'Void' ? `Car ${c.no} runs again` : 'Ready to start'}</div>`; // prettier-ignore
    }
    return { html: `${head(d, `<span class="cut">${esc(s.name)}</span>`, right, s)}${mid}${foot}`, cls: 'top one', stage: s };
  }

  // a run or hall button: [words, command, look]; the page that shows it listens with commandOf()
  function button(d: Draw, [words, cmd, look]: [string, string | undefined, string?], stage: number, lane?: SF.RallyLane): string {
    const off = !cmd || !d.commands;
    return `<button type="button" class="${look || ''}"${off ? ' disabled' : ''} data-rally-cmd="${cmd || ''}" data-rally-stage="${stage}"${lane ? ` data-rally-lane="${lane}"` : ''}>${words}</button>`;
  }
  /** the command of a click in a widget (null: it was no button): { stage: 0 for the hall, command } */
  function commandOf(target: Element | null | undefined): { stage: number; command: string; lane?: SF.RallyLane } | null {
    const b = target?.closest?.('[data-rally-cmd]') as HTMLButtonElement | null;
    return b && !b.disabled && b.dataset.rallyCmd ? { stage: Number(b.dataset.rallyStage) || 0, command: b.dataset.rallyCmd, ...(b.dataset.rallyLane ? { lane: Number(b.dataset.rallyLane) as SF.RallyLane } : {}) } : null; // prettier-ignore
  }
  /** a click on a class button: the class for every widget of this screen that has none of its own; true when it was one */
  function pickClass(target: Element | null | undefined, screen: SF.RallyScreen): boolean {
    const b = target?.closest?.('[data-rally-class]') as HTMLElement | null;
    if (b) screen.classId = b.dataset.rallyClass || null;
    return !!b;
  }

  // ---- what depends on the moment ----
  function resultNow(d: Draw): Result | null {
    const r = d.s.last;
    if (!r) return null;
    if (d.o.when === 'always') return r;
    const from = d.o.when === 'finish' ? r.endUs : r.accepted ? r.acceptedUs : null;
    return from !== null && d.now >= from && d.now < from + (Number(d.o.sec) || 8) * 1000000 ? r : null;
  }
  // the last thing rally control says: a jump start, a max time, a DNF, a re-run or a closed stage
  function messageNow(d: Draw): { s: Stage; words: string; tone: string; who: SF.RallyFrameCar | null } | null {
    const SAY: Record<string, [string, string]> = { maxTime: ['Max time', 'bad'], dnf: ['DNF', 'bad'], void: ['Re-run', 'warn'], jump: ['Jump start', 'warn'], closed: ['Stage closed', 'quiet'] }; // prettier-ignore
    const hold = (Number(d.o.sec) || 15) * 1000000;
    const s = rowsOf(d.f)
      .filter(x => SAY[x.change.kind] && d.now >= x.change.us && d.now < x.change.us + hold)
      .sort((a, b) => b.change.us - a.change.us)[0];
    if (!s) return null;
    const jump = s.run?.result?.penalties.find(p => !p.removed && /jump/i.test(p.label));
    const [words, tone] = SAY[s.change.kind];
    return { s, words: `${words} · Stage ${s.stage}${oneLane(s) ? ` lane ${s.lane}` : ''}${jump && s.change.kind === 'jump' ? ` ${G(d, jump.us)}` : ''}`, tone, who: s.run ? car(d, s.run.entryId) : null }; // prettier-ignore
  }
  const over = (): typeof RallyOverLib => (node ? require!('./rallyover.js') : root.RallyOver);
  // (the Results Wall: its pages take turns)
  const wallPage = (d: Draw) => {
    const O = over();
    return O.turn(O.VIEWS.map(v => v[0]).filter(v => d.o[v]), Number(d.o.sec) || 12, d.now); // prettier-ignore
  };
  const cycleOf = (d: Draw, n: number) => Math.floor(d.now / 1000000 / Math.max(1, Number(d.o.cycleSec) || 10)) % Math.max(1, n);
  function callNow(d: Draw): { group: string; stage: number } | null {
    const s = d.f.slot,
      sec = Number(d.o.callSec) || 0;
    if (!s?.nextWall || !s.moves.length || !sec) return null;
    const left = s.nextWall - d.wall;
    return left > 0 && left <= sec * 1000 ? s.moves[Math.floor((s.nextWall - left) / 6000) % s.moves.length] : null;
  }
  // the few things a drawing takes from the clock itself: while this text is the same, so is the drawing
  function when(type: string, d: Draw): string {
    const lit = (list: (Stage | null)[]) =>
      list
        .flatMap(s => F.bothOf(s) || [s])
        .map(s => (s ? Object.values(F.lights(s, d.now)).join('') : ''))
        .join();
    switch (type) {
      case 'raonstage':
        return lit(d.o.show === 'one' ? [d.s] : d.f.stages);
      case 'rahardware':
        return lit(d.f.stages);
      case 'rastagecard':
      case 'raclock':
      case 'ralights':
      case 'rarow':
        return lit([d.s]);
      case 'rawall':
        return wallPage(d);
      case 'racontrol': {
        const m = messageNow(d);
        return m ? `${deskId(m.s)}:${m.s.change.n}` : '';
      }
      case 'raresult':
        return resultNow(d) ? '1' : '0';
      case 'raclasses':
        return d.o.look === 'cycle' ? String(cycleOf(d, d.f.classes.filter(c => c.cars).length)) : '';
      case 'ramatrix':
      case 'rastandings':
        return String(pageOf(d, listFor(d, classFor(d)).slice(type === 'rastandings' ? Math.max(0, (Number(d.o.from) || 1) - 1) : 0).length, Number(d.o.rows) || 12).page); // prettier-ignore
      case 'rarotation':
        return JSON.stringify(callNow(d));
      case 'raslot':
        return String(d.wall >= (d.f.slot?.endWall ?? 0));
      default:
        return '';
    }
  }

  // ---- the content of a widget ----
  const THEME: Record<string, string> = { endurance: 'end', nightrace: 'night', heritage: 'her', grandprix: 'gp', stageboard: 'brd' };
  const memo = new WeakMap<object, { key: string; out: SF.RallyContent; S: Partial<SF.RallyShared> }>();
  const screens = new WeakMap<object, SF.RallyScreen>();
  const screenOf = (S: Partial<SF.RallyShared>): SF.RallyScreen => {
    if (S.rallyScreen) return S.rallyScreen;
    const key = S.layout || root;
    if (!screens.has(key)) screens.set(key, { ...B.screen(null), classId: null });
    return screens.get(key)!;
  };
  /** the stage a stage widget shows on this screen now ({ stage: null, why }: none) */
  const stageOf = (w: { opt?: Record<string, unknown> }, S: Partial<SF.RallyShared>): SF.StageChoice =>
    S.rally ? B.resolve(B.of(w), S.rally.stages, screenOf(S), S.nowUs ?? S.rally.at.us) : { stage: null };
  // { html, tick }: html stays the same text while only the clocks move; tick(el) patches those (WidgetView.updateComponents calls it)
  // ---- the picture sets of the club ----
  // A layout can take its class badges and its stage pictures from a picture set (Page settings) in place of those of the Database. The set is made once;
  // the frame a widget is drawn from then has its pictures. What the set does not have keeps what the Database says.
  const pictureIds = new WeakMap<object, number>();
  let pictureCount = 0;
  const numberOf = (o: object | null | undefined) =>
    !o ? 0 : (pictureIds.has(o) || pictureIds.set(o, ++pictureCount), pictureIds.get(o)!);
  const imagesOf = (S: Partial<SF.RallyShared>, id: unknown, kind: string) =>
    id ? ((S.imageSets as SF.ImageSet[] | undefined)?.find(x => x.id === id && x.kind === kind)?.images as Record<string, string> | undefined) : undefined; // prettier-ignore
  const dressed = new WeakMap<Frame, { key: string; f: Frame }>();
  const isPicture = (p: unknown): p is string => typeof p === 'string' && /^(data:image\/|blob:)/i.test(p);
  function dress(S: Partial<SF.RallyShared>): { f: Frame; key: string } {
    const f = S.rally!,
      badges = imagesOf(S, S.layout?.classSet, 'classes'),
      stages = imagesOf(S, S.layout?.stageSet, 'stages');
    if (!badges && !stages) return { f, key: '' };
    const key = `${numberOf(badges)}.${numberOf(stages)}${S.sample ? '.sample' : ''}`,
      had = dressed.get(f);
    if (had?.key === key) return had;
    const out = Object.create(Object.getPrototypeOf(f), Object.getOwnPropertyDescriptors(f)) as Frame;
    // (the moment of a frame moves on while nothing else changes)
    Object.defineProperty(out, 'at', { enumerable: true, get: () => f.at });
    // (the sample rally of the editor has stages and classes of its own: there the pictures of the set are shown in turn)
    const of = (set: Record<string, string>, ids: string[]) => {
      const all = Object.values(set).filter(isPicture),
        some = ids.some(id => isPicture(set[id]));
      return (id: string, i: number) => (isPicture(set[id]) ? set[id] : S.sample && !some && all.length ? all[i % all.length] : '');
    };
    if (badges) {
      const p = of(badges, f.classes.map(c => c.id)); // prettier-ignore
      out.classes = f.classes.map((c, i) => (p(c.id, i) ? { ...c, badge: { picture: p(c.id, i) } } : c));
    }
    if (stages) {
      const p = of(stages, f.stages.map(s => s.id)); // prettier-ignore
      out.stages = f.stages.map((s, i) => (p(s.id, i) ? { ...s, picture: p(s.id, i) } : s));
    }
    const now = { key, f: out };
    dressed.set(f, now);
    return now;
  }
  function content(w: any, S: Partial<SF.RallyShared>): SF.RallyContent {
    // any: a widget of a layout (its options are read by key)
    const kind = BY.get(w.type),
      own_ = S?.rally ? dress(S) : null,
      f = own_?.f;
    if (!kind || !f) return { html: '' };
    zoneMin = f.timing.zoneMin || 0;
    const o: Record<string, unknown> = {};
    for (const x of kind.options) o[x.key] = w.opt?.[x.key] === undefined || w.opt[x.key] === '' ? x.default : w.opt[x.key];
    const now = S.nowUs ?? f.at.us,
      screen = screenOf(S),
      lane = B.of(w).lane,
      choice = isStageWidget(w) ? B.resolve(B.of(w), f.stages, screen, now) : { stage: null },
      theme = THEME[Themes()?.of(w, S.layout) || ''] || '',
      own = String(w.title || '').trim();
    const d: Draw = { f, now, wall: F.wallAt(f, now), o, s: F.deskAt(f, choice.stage, lane)!, lane, theme, title: w.showTitle === false ? null : own, classId: screen.classId ?? null, commands: S.commands === true }; // prettier-ignore
    const none = choice.stage === null && isStageWidget(w);
    if (o.imageSet) d.pictures = imagesOf(S, o.imageSet, 'lights');
    const key = [own_!.key, numberOf(d.pictures), f.rev, f.event.id, choice.stage, none ? choice.why : when(w.type, d), theme, own, w.showTitle, screen.classId, S.commands, JSON.stringify(w.opt || null)].join('|'); // prettier-ignore
    const had = memo.get(w);
    if (had?.key === key && had.out.frame === f) {
      had.S = S;
      return had.out;
    }
    const box = (r: Drawn) => {
      const cls = ['rw', theme ? `rw-t rw-wt-${theme}` : '', `rwk-${w.type}`, ...(r.cls || '').split(' ').filter(Boolean).map(c => 'rw-' + c), none ? 'rw-none' : ''].filter(Boolean).join(' '); // prettier-ignore
      return r.html
        ? `<div class="${cls}"${r.stage ? ` style="--lc:${hex(r.stage.colour)}"` : ''}${r.attr ? ' ' + r.attr : ''}>${px(r.html)}</div>`
        : '';
    };
    // Two cars at once: the widget is drawn for each of them, one half each. (The buttons of the Run screen are there for both lanes all the time: the
    // second car is called while the first one drives.)
    const both = none || lane || !perCar(w, o) ? null : BUTTONS.has(w.type) && d.commands ? d.s.lanes : F.bothOf(d.s);
    const html = !both
      ? box(none ? { html: quiet(d, choice.why || 'No stage', esc(kind.title)) } : DRAW[w.type](d))
      : `<div class="rw rw-two rwk-${w.type}">${both.map(s => `<div class="rw-ln" style="--lc:${hex(s.colour)}"><b class="rw-lno"><small>Lane</small>${s.lane}</b>${box(DRAW[w.type]({ ...d, s }))}</div>`).join('')}</div>`; // prettier-ignore
    // (tick() without a state takes the one content() was last asked with: the canvas asks, then patches)
    const kept = { key, S, out: { html, frame: f, tick: (el, at) => tick(el, at || kept.S, html) } as SF.RallyContent };
    memo.set(w, kept);
    return kept.out;
  }

  // ---- the size ----
  // The largest letter at which the drawing fits its widget (Timing's rule, Frame.fitSize): never wider than its natural width, nothing cut off; a long
  // name may make it a little smaller before it ends in "…". A text size of the widget's own is the largest it takes. Measured again only when the box,
  // the look or the length of a text changed: other digits have the same width.
  const sized = new WeakMap<Element, { key: string; size: number; ok: boolean; cw: number; ch: number }>();
  // (the size prepare() found for the next drawing of a widget)
  const hints = new WeakMap<Element, number>();
  // (a layout that comes back, as in the playlist of a live screen, takes the sizes it had: measured once to be sure)
  // (more of them than `ready` below holds: what is ready has its size here)
  const before = new Map<string, { size: number; ok: boolean }>();
  const MIN = 5;
  function fit(host: HTMLElement | null | undefined, w: any): boolean {
    // any: a widget of a layout, as Frame.fit takes it
    const tries = fitting(host, w);
    let r = tries.next();
    while (!r.done) r = tries.next();
    return r.value;
  }
  // (set while a live window draws: fit() then searches nothing, which can take 100 ms, but says that it did not know the size)
  let quick: { missed: boolean } | null = null;
  /** Draws without searching for a size: a widget of which the size is not known keeps the one it had. Gives whether there was one, to be got ready. */
  function quickly(draw: () => void): boolean {
    const q = (quick = { missed: false });
    try {
      draw();
    } finally {
      quick = null;
    }
    return q.missed;
  }
  /** The box of a widget has another size, and the letters for it are not known yet: until the widget is drawn again, the drawing it has is made larger or
   *  smaller as a picture. That measures nothing. The picture is as large as the box in the style itself, and not by a number that this puts on: a next
   *  size of the window comes between two frames, and box and picture then get it in one step. Gives what puts it on, so that a caller reads all boxes
   *  before it changes one. */
  function stretch(host: HTMLElement): () => void {
    const had = sized.get(host),
      box = host.querySelector?.(':scope > .rw') as HTMLElement | null,
      cw = host.clientWidth,
      ch = host.clientHeight;
    return () => {
      if (!had || !box || !cw || !ch) return;
      const held = box.style.transform !== '';
      if (!held && cw === had.cw && ch === had.ch) return;
      // (tan(atan2(a, b)) is a / b of two lengths, as a number)
      const k = `min(tan(atan2(100cqw,${had.cw}px)),tan(atan2(100cqh,${had.ch}px)))`,
        half = (all: string, px: number) => `calc((${all} - ${px}px*${k})/2)`;
      host.style.containerType = 'size';
      // (maxWidth: a drawing made smaller is wider than its box before it is scaled, and styles.css would cut it to the box)
      if (!held) Object.assign(box.style, { width: had.cw + 'px', maxWidth: 'none', height: had.ch + 'px', transformOrigin: '0 0', transform: `translate(${half('100cqw', had.cw)},${half('100cqh', had.ch)}) scale(${k})` }); // prettier-ignore
    };
  }
  /** Puts the size on a new drawing that it will most likely get (fit() decides), before anything reads its box: that lays the whole drawing out, and
   *  without a size it would do so at the size of the page around it, for nothing. */
  function expect(host: HTMLElement | null | undefined) {
    const box = host?.querySelector?.(':scope > .rw') as HTMLElement | null,
      hint = host && hints.get(host),
      size = hint || (host && sized.get(host)?.size);
    if (!host || !box?.style || !size) return;
    // (its box has another size, and the letters for that are ready: laid out as it was, it would be laid out twice)
    if (hint) unstretch(host, box);
    if (hint || !box.style.fontSize) box.style.fontSize = size + 'px';
  }
  /** a new drawing is no picture of another size any more: see stretch */
  function unstretch(host: HTMLElement, box: HTMLElement) {
    if (!host.style?.containerType) return;
    host.style.containerType = '';
    if (box.style.transform) Object.assign(box.style, { width: '', maxWidth: '', height: '', transform: '', transformOrigin: '' });
  }
  /** fit() one try at a time: gives the size it is about to lay the widget out at, and measures when it is asked to go on */
  function* fitting(host: HTMLElement | null | undefined, w: any): Generator<number, boolean, void> {
    // any: as above
    const box = host?.querySelector?.(':scope > .rw') as HTMLElement | null;
    if (!host || !box) return true;
    unstretch(host, box);
    const el = host.closest('.lw') as HTMLElement | null,
      cw = host.clientWidth,
      ch = host.clientHeight,
      kind = BY.get(w?.type);
    if (!cw || !ch || !kind) return true;
    const t = root.Frame?.typography?.(w) || { mode: 'auto', minSize: MIN, shrink: true },
      page = el && w.w ? el.offsetWidth / w.w : 1, // (not the size on the screen: a live screen's picture in the manager is scaled down)
      own = t.mode === 'manual' ? t.valueSize * page : Number(w.textSize) > 0 ? Number(w.textSize) * page : 0,
      // (one widget with two looks: a tile is narrower than the whole hall)
      em = NARROW[`${w.type}:${w.opt?.show || w.opt?.look || w.opt?.what || w.opt?.lightStyle || ''}`] || kind.em,
      // (the Tower is as high as fifteen lines: in a wide box its words would be large and its lamps small)
      tall = !!box.querySelector('.rw-tall') || box.classList.contains('rw-tall'),
      lines = tall ? 15 : 3.2,
      [kw, kh] = tall ? [90, 150] : [kind.w, kind.h],
      // (two cars at once: one half each, beside each other or below each other, whichever suits the shape of the widget)
      two = box.classList.contains('rw-two'),
      beside = two && w.type !== 'rarow' && Math.min(cw / 2 / kw, ch / kh) > Math.min(cw / kw, ch / 2 / kh),
      max = own || (!two ? Math.min(cw / em, ch / lines) : beside ? Math.min(cw / 2 / (em + 2), ch / lines) : Math.min(cw / (em + 2), ch / 2 / lines)); // prettier-ignore
    if (two) box.classList.toggle('rw-side', beside);
    const key = [cw, ch, Math.round(max * 10), box.className, el?.className, box.textContent!.replace(/\d/g, '0'), box.querySelectorAll('*').length, root.Frame?.fontEpoch?.()].join('|'); // prettier-ignore
    const had = sized.get(host),
      set = (n: number) => (box.style.fontSize = n + 'px');
    if (had?.key === key) {
      set(had.size);
      return had.ok;
    }
    const parts = two ? [box, ...(box.querySelectorAll('.rw') as unknown as HTMLElement[])] : [box],
      inside = () => parts.every(b => b.scrollHeight <= b.clientHeight + 1 && b.scrollWidth <= b.clientWidth + 1);
    const known = `${key}|${own}|${t.shrink}`,
      was = before.get(known);
    if (was) {
      yield was.size;
      set(was.size);
      if (inside() === was.ok) {
        sized.set(host, { key, ...was, cw, ch });
        return was.ok;
      }
    }
    const kept = hints.get(host) || had?.size;
    if (quick && kept) {
      quick.missed = true;
      set(kept);
      return !el?.classList.contains('wf-crowded');
    }
    // how much too large it is, as a factor
    const over = () => Math.min(1, ...parts.map(b => Math.min(b.clientHeight / b.scrollHeight, b.clientWidth / b.scrollWidth)));
    const names = () =>
      [...box.querySelectorAll('.rw-wn,.rw-nm,.rw-st-n,.rw-t,.rw-wh .rw-cut')].every(n => n.scrollWidth <= n.clientWidth + 1);
    // the largest size up to `top` that passes. Every try lays the widget out again, so it goes by how much was too large and not only by halves.
    // (in steps of 0.05, so that the size it ends with is one that was measured)
    const step = (n: number) => Math.floor(n * 20 + 0.001) / 20;
    const search = function* (largest: number, low: number, ok: () => boolean): Generator<number, number, void> {
      const top = step(largest);
      yield top;
      set(top);
      if (ok()) return top;
      let lo = low,
        hi = top,
        passed = false,
        guess = top * over();
      for (let i = 0; i < 12 && hi - lo > 0.15; i++) {
        const at = step(guess > lo + 0.05 && guess < hi - 0.05 ? guess : (lo + hi) / 2);
        yield at;
        set(at);
        if (ok()) {
          guess = passed ? 0 : at + 0.15; // (a little more, and then by halves)
          lo = at;
          passed = true;
        } else {
          hi = at;
          guess = at * over();
        }
      }
      if (passed) return lo;
      yield low;
      set(low);
      return ok() ? low : 0;
    };
    const size = (yield* search(Math.max(MIN, max), MIN, inside)) || MIN,
      whole = own && t.shrink === false ? 0 : yield* search(size, size * 0.72, () => inside() && names());
    const last = step(whole || size);
    yield last;
    set(last);
    const ok = inside();
    sized.set(host, { key, size: last, ok, cw, ch });
    if (before.size >= 1000) before.delete(before.keys().next().value!);
    before.set(known, { size: last, ok });
    return ok;
  }
  // What a new letter size costs is not the layout (that stays inside the widget, well under a millisecond for most) but the fonts: Inter has an axis
  // for the optical size, so every size makes a font of its own, 2 to 9 ms for the few words of one style. A widget with six styles is a long task by
  // itself on a busy computer. prepare() pays for it in small parts, out of sight: it fits a copy of the widget, and before each try it draws a few
  // letters of each style at that size, one style at a time. The drawing that follows finds its fonts, and its size, ready. (It only saves time: the
  // widget is still fitted by itself, so it looks the same with and without.)
  const LETTERS = 12;
  // the letters that were drawn by font and size, and the drawings that were got ready before (a page that comes back is ready at once)
  // (the browser forgets fonts that are on no page, the oldest first, once there are some 250 of them: this list forgets sooner)
  const FONTS = 150;
  const letters = new Map<string, Set<string>>(),
    ready = new Map<string, { size: number; styles: Styles }>();
  let fonts = -1;
  root.document?.fonts?.addEventListener?.('loadingdone', (e: FontFaceSetLoadEvent) => {
    // (what was drawn with another font while this one loaded)
    for (const f of e.fontfaces || []) for (const k of letters.keys()) if (k.includes(f.family.replace(/["']/g, ''))) letters.delete(k);
  });
  // (a plugin's widget is fitted by Frame.fit and not by fit() here: `out` is its whole content, as the canvas would draw it)
  function* prepare(
    n: { el: HTMLElement; val: HTMLElement; w: any },
    html: string,
    out?: any,
    small = false
  ): Generator<boolean | void, void, void> {
    // any: a widget of a layout, as Frame.fit takes it; any: Timing.content's output. small: a small picture, for which drawing the letters first costs
    // six times what it saves (nothing moves in it)
    const now = root.Frame?.fontEpoch?.() ?? 0;
    if (now !== fonts || ready.size > 400) ready.clear();
    fonts = now;
    if (out && html.startsWith('<div class="plugin-view"')) return yield* preparePlugin(n, out);
    const known = [
      n.w.type,
      n.el.className,
      n.el.clientWidth,
      n.el.clientHeight,
      JSON.stringify(n.w.typography || n.w.textSize || null),
      html.replace(/\d/g, '0')
    ].join('|');
    hints.delete(n.val);
    const was = ready.get(known);
    if (was) {
      if (!was.size || !n.el.parentElement) return;
      hints.set(n.val, was.size);
      if (small) return;
      const probe = probeOf();
      try {
        benchOf(n.el.parentElement).append(probe);
        yield* drawLetters(probe, was.styles, was.size);
      } finally {
        probe.remove();
      }
      return;
    }
    const el = n.el.cloneNode(false) as HTMLElement,
      val = n.val.cloneNode(false) as HTMLElement,
      probe = probeOf();
    el.style.visibility = 'hidden';
    el.setAttribute('aria-hidden', 'true');
    val.innerHTML = html;
    el.append(val);
    const box = val.querySelector(':scope > .rw') as HTMLElement | null;
    if (!box || !n.el.parentElement) return;
    try {
      // (not laid out before its fonts are there; its styles can be read)
      box.style.display = 'none';
      box.style.fontSize = '100px';
      benchOf(n.el.parentElement).append(el, probe);
      const styles = stylesOf(box);
      yield;
      for (const size of fitting(val, n.w)) {
        // (one size is one part, also when all its letters were drawn before: eight sizes of Class Standings in one part took 60 ms)
        if (!small) yield* drawLetters(probe, styles, size);
        yield;
        box.style.display = '';
      }
      const size = sized.get(val)?.size;
      ready.set(known, { size: size || 0, styles });
      if (size) hints.set(n.val, size);
      yield;
    } finally {
      el.remove();
      probe.remove();
    }
  }
  // (gives true when what follows is a large part, which the caller had better start a frame with)
  function* preparePlugin(n: { el: HTMLElement; val: HTMLElement; w: any }, out: any): Generator<boolean | void, void, void> {
    // any: as in prepare
    const el = n.el.cloneNode(true) as HTMLElement,
      val = el.querySelector(':scope > .lw-val') as HTMLElement | null,
      probe = probeOf();
    if (!val || !n.el.parentElement) return;
    val.innerHTML = out.html;
    const box = val.firstElementChild as HTMLElement;
    el.style.visibility = 'hidden';
    el.setAttribute('aria-hidden', 'true');
    try {
      box.style.display = 'none';
      val.style.fontSize = '100px';
      benchOf(n.el.parentElement).append(el, probe);
      const styles = stylesOf(box),
        copy = { ...n, el, val, tit: el.querySelector(':scope > .lw-title') };
      yield true;
      for (const size of root.Frame.fitting(val, n.val, () => root.WidgetView.fit(copy, out))) {
        yield* drawLetters(probe, styles, size);
        yield;
        box.style.display = '';
      }
      yield;
    } finally {
      el.remove();
      probe.remove();
    }
  }
  /** Where the copies are fitted: a box over the page, out of sight, with the size and the look of the page, and with a layout of its own. (With the copies
   *  among the widgets, each copy that went away had the whole page laid out again: 10 ms, in the frame that draws the widget.) */
  const benches = new WeakMap<HTMLElement, HTMLElement>();
  function benchOf(page: HTMLElement): HTMLElement {
    let bench = benches.get(page);
    if (!bench?.isConnected) {
      bench = page.cloneNode(false) as HTMLElement;
      bench.removeAttribute('id');
      bench.setAttribute('aria-hidden', 'true');
      benches.set(page, bench);
      page.append(bench);
    }
    const look = page.className + ' rw-bench';
    if (bench.className !== look) bench.className = look;
    if (bench.style.cssText !== page.style.cssText) bench.style.cssText = page.style.cssText;
    return bench;
  }
  function probeOf() {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:absolute;left:0;top:0;width:10px;height:10px;contain:strict;white-space:nowrap;visibility:hidden';
    return probe;
  }
  type Styles = Map<string, { css: Partial<CSSStyleDeclaration>; share: number; letters: Set<string> }>;
  /** the fonts of a widget that is drawn at 100 px, with the letters it has in each */
  function stylesOf(box: HTMLElement): Styles {
    const styles: Styles = new Map(),
      texts = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
    for (let t = texts.nextNode(); t; t = texts.nextNode()) {
      const text = t.nodeValue!.trim();
      if (!text || !t.parentElement) continue;
      const s = getComputedStyle(t.parentElement),
        css = { fontFamily: s.fontFamily, fontWeight: s.fontWeight, fontStyle: s.fontStyle, fontStretch: s.fontStretch },
        share = parseFloat(s.fontSize) / 100,
        key = Object.values(css).join('|') + '|';
      if (!styles.has(key + share)) styles.set(key + share, { css, share, letters: new Set() });
      for (const c of s.textTransform === 'uppercase' ? text.toUpperCase() : text) if (c.trim()) styles.get(key + share)!.letters.add(c);
    }
    return styles;
  }
  /** draws the letters of a widget that were not drawn at this size yet, a few at a time */
  function* drawLetters(probe: HTMLElement, styles: Styles, size: number): Generator<void, void, void> {
    for (const s of styles.values()) {
      const px = Math.round(s.share * size * 100) / 100,
        key = Object.values(s.css).join('|') + '|' + px;
      const had = letters.get(key) || new Set<string>();
      letters.delete(key);
      letters.set(key, had); // (the one used last is last)
      if (letters.size > FONTS) letters.delete(letters.keys().next().value!);
      const fresh = [...s.letters].filter(c => !had.has(c));
      for (let i = 0; i < fresh.length; i += LETTERS) {
        const some = fresh.slice(i, i + LETTERS),
          line = document.createElement('span');
        Object.assign(line.style, s.css, { fontSize: s.share * size + 'px' });
        line.textContent = some.join('');
        probe.replaceChildren(line);
        line.getBoundingClientRect();
        for (const c of some) had.add(c);
        yield;
      }
    }
  }
  const NARROW: Record<string, number> = {
    'raonstage:one': 15,
    'raonstage:strip': 44,
    'rahardware:one': 26,
    'rarotation:stages': 62,
    'rastageinfo:line': 28,
    'ranext:line': 48,
    'ramarshal:line': 46,
    'ramarshal:all': 28,
    'raclasses:cycle': 22,
    'rafeed:line': 62,
    'raprov:big': 21,
    'raprogress:words': 22,
    'rapodium:winners': 26,
    'ralights:tower': 9,
    'raweather:one': 27,
    'raweather:slots': 46
  };

  // ---- the registration ----
  let done = false;
  /** adds the Rally widgets to Timing's list (Widgets), as the first group of the Layout Editor; calling it again does nothing */
  function register(W: { REGISTRY: SF.WidgetKind[] }): SF.WidgetKind[] {
    if (!W?.REGISTRY || W.REGISTRY.some(d => d.type === KINDS[0].type)) return [];
    const defs = KINDS.map((k): SF.WidgetKind & Record<string, unknown> => ({
      type: k.type,
      label: k.label,
      title: k.title,
      group: 'Rally',
      folder: k.folder,
      scope: k.scope,
      perLane: false,
      layoutOnly: true,
      ownTitle: true,
      button: false,
      layout: 'rally',
      updates: 'frame',
      w: k.w,
      h: k.h,
      textSize: 14,
      options: k.options,
      sample: (_lane, w) => sample({ ...w, type: k.type })
    }));
    W.REGISTRY.unshift(...defs);
    done = true;
    return defs;
  }
  /** a widget drawn from the sample rally, for the palette, the Widget Builder and Try It */
  function sampleState(moment: SF.RallySampleMoment = 'now', stage: number | null = 4): Partial<SF.RallyShared> {
    const s = Sample().frame(moment);
    return { rally: s.frame, nowUs: s.nowUs, rallyScreen: { ...B.screen(stage), classId: null } };
  }
  const sample = (w: any, moment?: SF.RallySampleMoment, stage?: number) =>
    // any: a widget, or a preview's copy of one with its preview context (Try It: the moment the editor plays)
    w.previewContext?.rallyState
      ? content(w, w.previewContext.rallyState).html
      : content({ ...w, opt: { ...(w.type === 'raresult' ? { when: 'always' } : {}), ...w.opt } }, sampleState(moment, stage)).html;

  const api = {
    KINDS,
    TYPES,
    isStageWidget,
    stageOf,
    content,
    tick,
    fit,
    prepare,
    expect,
    quickly,
    stretch,
    register,
    registered: () => done,
    commandOf,
    pickClass,
    sample,
    sampleState,
    esc,
    hex,
    THEME,
    // (for Live Track, stagetrack.ts: it adds the shape of a car on its road)
    SHAPE,
    stateWord,
    clock: (f: Frame, s: Stage, now: number) => LIVE.clock(f, s, now, ''),
    gap: (f: Frame, us: number) => minus(U.fmtGap(us, f.timing))
  };
  root.RallyWidgets = api;
  if (node) module!.exports = api;
  else if (root.Widgets) register(root.Widgets); // (a page that loads this file after widgets.js has the Rally widgets)
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallyWidgets: typeof RallyWidgetsLib;
