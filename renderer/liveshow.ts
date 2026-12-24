// Draws a live screen (SlotForge Rally): the layout it shows now, the result of a finish that jumps in, the results between two cars, or what it shows
// while no rally is open. The live window, a browser screen, the pictures in the Live Screens page, Hall Control's race screen and the phones use it. What
// to show when comes from liveplayer.ts; the widgets draw themselves from the rally frame, with the clock of this screen.
const LiveShowLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  type Source = { frame(): SF.RallyFrame | null; nowUs(): number };
  type Row = [string, number, number, number, number, Record<string, unknown>?];
  const esc = (v: unknown) =>
    String(v ?? '').replace(/[&<>"']/g, c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]); // prettier-ignore

  // ---- the layouts ----
  // the two pages a screen shows by itself: the result of a run, and the results of its stage between two cars
  function page(id: string, name: string, rows: Row[]): SF.WidgetLayout {
    return { id, name, scope: 'stage', ratioW: 16, ratioH: 9, guides: { v: [], h: [] }, laneColors: [], widgets: rows.map(([type, x, y, w, h, opt = {}], i) => ({ id: `${id}-${i}`, type, lane: null, x: x * 10, y: Math.round(y * 56.25) / 10, w: w * 10, h: Math.round(h * 56.25) / 10, textSize: '', textColor: '', bgColor: '', title: '', showTitle: true, titleSize: '', titleBold: false, valueBold: true, valueItalic: false, opt })) } as unknown as SF.WidgetLayout; // prettier-ignore
  }
  const OWN: Record<string, () => SF.WidgetLayout> = {
    finish: () =>
      page('finish', 'Run Result', [
        ['rastageinfo', 1.5, 2, 60, 13, { look: 'line' }],
        ['rastate', 63, 2, 35.5, 13],
        ['raresult', 1.5, 17, 97, 27, { when: 'always' }],
        ['rasplitbar', 1.5, 46, 97, 17],
        ['rastageresults', 1.5, 65, 97, 21],
        ['ranext', 1.5, 88, 97, 10, { look: 'line' }]
      ]),
    'stage-results': () =>
      page('stage-results', 'Stage results', [
        ['rastageinfo', 1.5, 2, 60, 13, { look: 'line' }],
        ['rastate', 63, 2, 35.5, 13],
        ['rasplitboard', 1.5, 17, 97, 69, { rows: 12 }],
        ['ranext', 1.5, 88, 97, 10, { look: 'line' }]
      ]),
    // (Results, Stage results: Show on Screen 2)
    'stage-board': () =>
      page('stage-board', 'Stage results', [
        ['rastageinfo', 1.5, 2, 60, 13, { look: 'line' }],
        ['rastate', 63, 2, 35.5, 13],
        ['rasplitboard', 1.5, 17, 97, 81, { rows: 22 }]
      ])
  };
  const cache = new Map<string, SF.WidgetLayout>();
  let stored: SF.WidgetLayout[] = [];
  // the club's designs of a chart and of a leaderboard's rows, and its picture sets: a widget finds its own by id, as on the race screen
  let designs: Record<'chartDesigns' | 'rowDesigns' | 'imageSets', unknown[]> = { chartDesigns: [], rowDesigns: [], imageSets: [] };
  const isRally = (l: SF.WidgetLayout) => l.widgets.length > 0 && RallyEditor.isRally(l);
  // On a very busy computer the storage can have too many questions waiting. It says so at once, and has room again a moment later: asked again, as a
  // screen would else go without the club's layouts and charts until it is loaded again.
  async function read(kind: Parameters<typeof api.list>[0], left = 5): Promise<unknown[]> {
    try {
      return await api.list(kind);
    } catch (e) {
      if (!left || !/queue is full/.test(String(e))) throw e;
      await new Promise(r => setTimeout(r, 200 * (6 - left)));
      return read(kind, left - 1);
    }
  }
  /** reads the club's own layouts (Customization), which are used when they hold rally widgets, and its designs */
  async function load(): Promise<void> {
    try {
      stored = ((await read('layouts')) as SF.WidgetLayout[]).filter(l => l && Array.isArray(l.widgets) && isRally(l));
    } catch (e) {
      console.error('The layouts could not be read:', e);
    }
    try {
      // (a phone or browser may not read the picture sets: they are drawn without)
      const [chartDesigns, rowDesigns, imageSets] = await Promise.all([read('chartdesigns'), read('rowdesigns'), api.web ? [] : read('imagesets')]), // prettier-ignore
        now = { chartDesigns, rowDesigns, imageSets } as typeof designs;
      // (the same objects as long as nothing changed: a chart that is drawn is kept by its design)
      if (JSON.stringify(now) !== JSON.stringify(designs)) designs = now;
    } catch (e) {
      console.error('The designs could not be read:', e);
    }
    cache.clear();
  }
  function layout(id: string): SF.WidgetLayout | null {
    const had = cache.get(id);
    if (had) return had;
    // (a ready-made layout that the club changed is a record of its own: byId finds it by the name of the ready-made one)
    const l = OWN[id]?.() || (RallyEditor.byId(stored, id) as SF.WidgetLayout | null);
    if (l) cache.set(id, l);
    return l || null;
  }
  const NOTE: Record<string, string> = {
    'rally-stage-run': 'One stage: the car, the clock, laps or splits and the results.',
    'rally-hall-control': 'Whole hall: a row per stage, standings and the feed. The run screen of Hall Control shows it too.',
    'rally-hall-overview': 'Whole hall: every stage on one screen.',
    'rally-stage-side': "One stage: its widgets follow this screen's stage.",
    'rally-standings': 'Whole hall: the standings, overall and per class.',
    'rally-matrix': 'Whole hall: every car on every stage.',
    'rally-rotation': 'Whole hall: which group goes where, and the run orders.',
    'rally-podium': 'Whole hall: the first three overall and per class.',
    'rally-practice': 'One stage: home practice against your personal best.',
    home: 'Before the rally: its name, when it starts and a countdown. During the rally: who is on every stage now and next, and the standings. At the end: the podium.'
  };
  /** the layouts to choose from: the ready-made ones, the club's own, and Home */
  function choices(): { id: string; name: string; own: boolean }[] {
    return [
      ...RallyLayouts.IDS.map(id => ({ id, name: layout(id)?.name || '', own: false })),
      ...stored
        .filter(l => !RallyLayouts.IDS.includes(String((l as { ready?: string }).ready || l.id)))
        .map(l => ({ id: String(l.id), name: l.name || 'Layout', own: true })),
      { id: ScreenSet.HOME, name: 'Home for the audience', own: false }
    ];
  }
  const nameOf = (id: string): string => (id === ScreenSet.HOME ? 'Home for the audience' : layout(id)?.name || 'A layout that is gone');
  function needsStage(id: string): boolean {
    const l = id === ScreenSet.HOME ? null : layout(id);
    return !!l && StageBinding.needsStage(l as any, RallyWidgets.isStageWidget as any); // any: the binding takes the few fields it reads
  }
  const noteOf = (id: string) => NOTE[id] || (needsStage(id) ? "One stage: its widgets follow this screen's stage." : 'Whole hall.');

  // ---- one screen in an element ----
  interface Options {
    screen: SF.LiveScreen;
    source: Source;
    paused?: boolean;
    /** draws at this width and is scaled to its box (the pictures in the manager) */
    base?: number;
    /** draws at most this often (ms between); 0: every frame */
    every?: number;
    /** the buttons in the layout work */
    onCommand?: (stage: number, command: string, lane?: SF.RallyLane) => void;
    onView?: (v: SF.LiveScreenView) => void;
    /** shows what another window says it shows, instead of playing by itself (null: it plays by itself) */
    mirror?: () => SF.LiveScreenView | null;
    /** how this screen keeps up (screenmeter.ts): only the window of a live screen has one */
    meter?: ReturnType<typeof ScreenMeterLib.create>;
  }
  const same = (a: SF.LiveScreenView, b: SF.LiveScreenView) => a.what === b.what && a.layout === b.layout && a.stage === b.stage;
  // ms of one frame: a widget is drawn when no more than the first is gone (that is one piece of work), and got ready up to the second.
  // The large parts of a plugin's widget (its copy, the first look at it, the drawing: up to 20 ms for one that is full) each start a frame.
  const DRAW = 8,
    READY = 16,
    MISSES = 5;
  /** a widget of a window */
  interface One {
    list: [any]; // any: the mounted widget, in a list of its own as LiveCanvas.paint takes it
    /** being got ready out of sight (RallyWidgets.prepare): with this content, in these fonts and this size of its box */
    work: Generator<boolean | void, void, void> | null;
    /** the next part of that work is a large one: it gets a frame of its own */
    large: boolean;
    out: any; // any: Timing.content's output, as the canvas takes it
    for: string;
    ready: boolean;
    fonts: number;
    drawn: boolean;
    /** when it was drawn last: of those that wait, the one that waits longest is next */
    at: number;
    /** the size of its box; whether the box may have another one now; whether it was drawn for another one */
    size: string;
    /** its width as Frame.present wants it (0: it reads that itself) */
    width: number;
    moved: boolean;
    resized: boolean;
    /** how often in a row its size was not known when it was drawn (its box had just changed): it is got ready again, and in the end drawn whatever that takes */
    missed: number;
  }
  /** a page: its widgets, and what they are drawn with */
  interface Page {
    box: HTMLElement;
    nodes: any; // any: see `nodes` in create
    ones: One[];
    look: { rallyScreen: SF.RallyScreen; layout: SF.WidgetLayout };
  }
  // Every font a widget can have, as soon as a window opens: a page of the playlist, a finish or a theme that is chosen later then finds its font there,
  // and no page is measured a second time because one came in late.
  let asked = false;
  function loadFonts() {
    if (asked || typeof document === 'undefined' || !document.fonts?.forEach) return;
    asked = true;
    document.fonts.forEach(f => {
      if (f.status === 'unloaded') f.load().catch(() => {}); // (the widget falls back, as it does without this)
    });
  }
  const plain = (html: string) => html.replace(/\d/g, '0');
  // The small pictures (Live Screens, the Setup Assistant) are made and drawn in small parts too, one picture after the other: a page can have ten of them.
  // step() works for no longer than a part of a frame and says whether there is more to do.
  const waiting = new Set<() => boolean>();
  let turn: ReturnType<typeof setTimeout> | null = null;
  function later(step: () => boolean) {
    waiting.add(step);
    turn ||= setTimeout(pictures);
  }
  function pictures() {
    const since = performance.now();
    turn = null;
    for (const step of waiting) {
      // (a picture that fails is given up until its next drawing: it would stay in front, and no other picture would ever get its turn)
      let more = false;
      try {
        more = step();
      } catch (e) {
        console.error('A picture of a screen could not be drawn:', e);
      }
      if (more) break;
      waiting.delete(step);
      if (performance.now() - since >= DRAW) break;
    }
    if (waiting.size) turn = setTimeout(pictures, 4); // (the rest of the page gets its turn in between)
  }
  function create(host: HTMLElement, o: Options) {
    let screen = o.screen,
      paused = !!o.paused,
      player = LivePlayer.create(screen, needsStage),
      view: SF.LiveScreenView | null = null,
      nodes: any = null, // any: the mounted widgets of LiveCanvas.build (an array that also keeps update and dispose)
      canvas: HTMLElement | null = null,
      page: Page | null = null,
      busy = false, // (not everything of it is drawn as it is now)
      before: Page | null = null, // the page that is still on while the new one is got ready
      drawn: { layout: string; stage: number | null; home: string } | null = null,
      homePage: SF.WidgetLayout | null = null, // (Home for the audience while a rally is open)
      rallyScreen: SF.RallyScreen = { ...StageBinding.screen(null), classId: null },
      last = -Infinity,
      frameId = 0,
      timer: ReturnType<typeof setInterval> | null = null,
      home: (() => void) | null = null, // (stops the page "home")
      done = false;
    const small = !!o.every && o.every >= 200; // (a picture that is looked at now and then)
    host.classList.add('ls-show');
    if (!o.base && !o.every) loadFonts();
    // (a picture stays where it is while its box changes width; a window that gets another size makes the drawings it has larger or smaller, before the
    // browser shows them, until each widget is drawn again)
    const sizer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => (o.base ? scale() : stretch())) : null;
    // (also the page that is still on while the next one is got ready)
    const stretch = () =>
      [...(before?.ones || []), ...(page?.ones || [])]
        .filter(x => x.drawn && RallyWidgets.TYPES.has(x.list[0].w.type))
        .map(x => RallyWidgets.stretch(x.list[0].val))
        .forEach(put => put());
    sizer?.observe(host);
    function scale() {
      if (!o.base || !host.clientWidth) return;
      for (const inner of host.children) (inner as HTMLElement).style.transform = `scale(${host.clientWidth / o.base})`;
    }
    function clear() {
      if (nodes) LiveCanvas.dispose(nodes);
      if (before) LiveCanvas.dispose(before.nodes);
      nodes = canvas = page = before = null;
      home?.();
      home = null;
      host.replaceChildren();
    }
    const boxed = (cls: string, html = '', under = false) => {
      const el = document.createElement('div');
      el.className = cls;
      if (html) el.innerHTML = html;
      if (o.base) Object.assign(el.style, { width: o.base + 'px', height: (o.base * 9) / 16 + 'px', transformOrigin: '0 0' });
      if (under) host.append(el);
      else host.replaceChildren(el);
      scale();
      return el;
    };
    function idle(what: string) {
      clear();
      if (what === 'black') return void boxed('ls-black');
      if (what === 'home') {
        const { frame, nowUs } = o.source;
        home = LiveHome.mount(boxed('ls-home'), () => {
          const f = frame();
          return { f, wall: f ? RallyFrame.wallAt(f, nowUs()) : 0 };
        });
        return;
      }
      boxed('ls-name', `<span class="ls-name-mark"><img src="assets/brand/rally-icon.png" alt=""><img class="ls-name-word" src="assets/brand/rally-wordmark-dark.svg" alt="SlotForge Rally"></span><small>${esc(what === 'gone' ? 'This layout was removed. Choose another one in Live Screens.' : 'Every stage counts')}</small>`); // prettier-ignore
    }
    // Home changes with the rally: its name before the start, the stages and the standings while it is under way, the podium at the end
    const homeKey = (v: SF.LiveScreenView, f: SF.RallyFrame | null) => {
      const phase = v.layout === ScreenSet.HOME && v.what === 'layout' && f && screen.home === 'hall' ? LiveHome.phase(f) : 'name';
      return phase === 'name' ? '' : `${phase} ${f!.stages.map(s => s.stage)}`;
    };
    function build(v: SF.LiveScreenView, f: SF.RallyFrame | null) {
      if (v.what === 'idle') return idle(v.layout);
      const key = homeKey(v, f);
      homePage = key ? RallyLayouts.home(f!.stages.map(s => s.stage), key.startsWith('over')) : null; // prettier-ignore
      if (v.layout === ScreenSet.HOME && !homePage) return idle('home');
      const l = homePage || layout(v.layout);
      if (!l) return idle('gone');
      // A screen gets a new page ready under the page that is on, and then changes over (see draw)
      if (page?.box.classList.contains('coming')) {
        // (the page that was coming is not needed any more)
        LiveCanvas.dispose(page.nodes);
        page.box.remove();
      } else before = page;
      const under = !!host.firstElementChild; // (a page, or the name of the app; with nothing on yet, the widgets appear one by one)
      if (!under) clear();
      const box = boxed('ls-page' + (under ? ' coming' : ''), '', under);
      box.dataset.layout = v.layout;
      canvas = document.createElement('div');
      canvas.className = 'canvas live';
      box.appendChild(canvas);
      rallyScreen = { ...StageBinding.screen(v.stage), classId: rallyScreen.classId };
      const onResize = (n: unknown) => {
        const one = page?.nodes === mounted && page!.ones.find(x => x.list[0] === n);
        if (one) one.moved = true;
      };
      const mounted: any = LiveCanvas.build(canvas, l, 8, { maxH: 0, onResize }); // any: see `nodes`
      nodes = mounted;
      page = {
        box,
        nodes,
        ones: [...nodes].map((n: any): One => ({
          list: [n],
          work: null,
          large: false,
          out: null,
          for: '',
          ready: false,
          fonts: 0,
          drawn: false,
          at: 0,
          size: '',
          width: 0,
          moved: true,
          resized: false,
          missed: 0
        })),
        look: { rallyScreen, layout: l }
      }; // prettier-ignore -- any: a mounted widget
      const part = screen.zoom / 100;
      canvas.style.width = o.base ? '100%' : `calc(min(100cqw, 100cqh * ${l.ratioW! / l.ratioH!}) * ${part})`;
    }
    function paint(force = false) {
      if (done) return;
      const now = performance.now();
      if (!force && !busy && o.every && now - last < o.every) return;
      busy = false;
      last = now;
      const was = nodes,
        f = o.source.frame(),
        own = o.mirror?.() || null,
        v = own || player.step(now, f, paused);
      if (v !== view && !(own && view && same(own, view))) {
        view = v;
        // (the time it ends is not a new page)
        // (Home too when the rally comes in with this view: it goes from its cover to the stages)
        if (!drawn || drawn.layout !== v.layout || drawn.stage !== v.stage || drawn.home !== homeKey(v, f) || v.what === 'idle')
          build(v, f);
        drawn = { layout: v.layout, stage: v.stage, home: homeKey(v, f) };
        o.onView?.(v);
      } else if (drawn && drawn.home !== homeKey(v, f)) {
        build(v, f);
        drawn.home = homeKey(v, f);
      }
      if (nodes && f) {
        const l = homePage || layout(view!.layout)!,
          S: any = { ...designs, eng: {}, rally: f, nowUs: o.source.nowUs(), rallyScreen, layout: l, commands: !!o.onCommand }; // any: the state of Timing's canvas, of which rally widgets read their own part
        // (a page that was made just now is laid out first: for a small picture or a page in a browser that is a part of the work by itself)
        busy = nodes !== was && (!!o.base || !!o.every) ? true : draw(S, now);
      }
    }
    // One frame of a window. What only moves its clocks is drawn in every frame. A widget with another text has to be measured, and that can take
    // longer than a frame (see RallyWidgets.prepare): it is got ready in small parts, in what the frame has left, and keeps its old text until then.
    // What is ready is drawn, also when there is newer text by then: that is next. So a text that changes all the time (a plugin's answers) skips to the
    // newest, and never keeps the window busy. The same goes for a widget of which the box got another size. The times in it go on meanwhile (tick only writes text, it measures nothing).
    // Gives whether something still has to be drawn.
    function draw(S: any, since: number): boolean {
      // any: the state of Timing's canvas
      const late: { one: One; out: any }[] = [], // any: Timing.content's output (null: a widget that is not got ready)
        fonts = Frame.fontEpoch?.() ?? 0;
      // (in the frame that made the page its widgets were put on it too: that is a piece of work by itself)
      let did = page!.ones.every(x => !x.size);
      const sizeOf = (one: One) => one.list[0].el.clientWidth + 'x' + one.list[0].el.clientHeight;
      const clocks = ({ list: [n] }: One) => {
        if (n.last && RallyWidgets.TYPES.has(n.w.type)) RallyWidgets.tick(n.val, S, n.last[0]);
      };
      const plugin = (one: One) => PluginDisplay.TYPES.has(one.list[0].w.type);
      // (other digits have the same width in a rally widget; what a plugin's widget may do with them is for Frame.fit to say)
      const text = (one: One, html: string) => (plugin(one) ? html : plain(html));
      const more = (ms: number) => !did || performance.now() - since < ms;
      const put = (one: One, hold: any = null) => {
        // any: the content it was got ready for, when there is newer content by now
        const n = one.list[0];
        one.work?.return();
        if (one.resized) n.last = n.inputKey = null; // (the canvas fits a widget again when it draws it again)
        n.hold = hold;
        const paintIt = () => {
          const t = performance.now();
          // (known already: reading it here would lay the new drawing out, and present() then changes the style of all of it)
          if (one.width && RallyWidgets.TYPES.has(n.w.type)) n.el._sfBox = { width: one.width };
          try {
            LiveCanvas.paint(one.list, S);
          } finally {
            n.el._sfBox = null;
          }
          o.meter?.widget(n.w.type, performance.now() - t);
        };
        if (one.missed < MISSES) one.resized = RallyWidgets.quickly(paintIt);
        else {
          one.resized = false;
          paintIt();
        }
        one.missed = one.resized ? one.missed + 1 : 0;
        n.hold = null;
        if (hold) clocks(one); // (its times are those of now)
        Object.assign(one, { work: null, out: null, ready: false, fonts, drawn: true, at: since });
      };
      for (const one of page!.ones) {
        if (one.moved) {
          const size = sizeOf(one);
          one.moved = false;
          if (size !== one.size) {
            // (the whole page was laid out for the new size just now: that is a piece of work by itself)
            if (one.drawn) did = true;
            Object.assign(one, { size, resized: one.drawn, width: o.base ? 0 : one.list[0].el.getBoundingClientRect().width });
          }
        }
        const n = one.list[0],
          out = RallyWidgets.TYPES.has(n.w.type) || plugin(one) ? Timing.content(n.w, S) : null;
        if (n.last && !one.resized && one.fonts === fonts && (!out || text(one, out.html) === text(one, n.last[0])))
          put(one, plugin(one) ? out : null);
        else late.push({ one, out });
      }
      // (the one that was begun first, then what is not on the page yet, then the others, the longest wait first: all of them when a font has loaded)
      const rank = (x: One) => (x.work || x.ready ? 0 : x.drawn ? 2 : 1);
      const left = new Set(late.map(x => x.one)); // (not drawn in this frame)
      late.sort((a, b) => rank(a.one) - rank(b.one) || (a.one.drawn ? a.one.at - b.one.at : 0));
      for (const { one, out } of late) {
        if (!more(READY)) break;
        // (what was got ready in other fonts or for another size is of no use)
        const goal = `${fonts} ${one.size}`;
        while (out && more(one.large || (!one.work && plugin(one)) ? 0 : READY) && !(one.ready && one.for === goal)) {
          if (!one.work || one.for !== goal) {
            one.work?.return();
            Object.assign(one, {
              work: RallyWidgets.prepare(one.list[0], out.html, out, small),
              out,
              for: goal,
              ready: false,
              large: false
            });
          }
          did = true;
          const t = performance.now(),
            part = one.work!.next();
          o.meter?.widget(one.list[0].w.type, performance.now() - t);
          one.large = part.value === true;
          if (part.done) Object.assign(one, { work: null, ready: true });
        }
        if ((out && !(one.ready && one.for === goal)) || !more(plugin(one) ? 0 : DRAW)) break;
        put(one, out && text(one, one.out.html) !== text(one, out.html) ? one.out : null);
        left.delete(one);
        did = true;
      }
      for (const one of left) clocks(one);
      if (page!.ones.every(x => x.drawn && !x.resized)) {
        if (!page!.box.classList.contains('coming')) return left.size > 0;
        if (before) LiveCanvas.dispose(before.nodes);
        before = null;
        home?.();
        home = null;
        for (const x of [...host.children]) if (x !== page!.box) x.remove();
        page!.box.classList.remove('coming');
        return left.size > 0;
      }
      if (!before) return true;
      // (the page that is still on: its clocks go on, and a plugin's widget keeps its text. What is no widget of a rally is drawn, but not when a font has loaded: the canvas would measure it again)
      for (const one of before.ones) {
        if (RallyWidgets.TYPES.has(one.list[0].w.type)) clocks(one);
        else if (!plugin(one) && one.fonts === fonts && one.list[0].last) LiveCanvas.paint(one.list, { ...S, ...before.look });
      }
      return true;
    }
    const loop = () => {
      if (done) return;
      frameId = requestAnimationFrame(loop);
      const t = performance.now();
      paint();
      if (document.hidden) o.meter?.away();
      else o.meter?.frame(t, performance.now() - t);
    };
    const step = () => (paint(true), busy && !done),
      now = () => (small ? later(step) : paint(true));
    if (small) timer = setInterval(now, o.every);
    else loop();
    now();
    host.addEventListener('click', click);
    function click(ev: MouseEvent) {
      const c = o.onCommand && RallyWidgets.commandOf(ev.target as Element);
      if (c) o.onCommand!(c.stage, c.command, c.lane);
      else if (RallyWidgets.pickClass(ev.target as Element, rallyScreen)) now();
    }
    return {
      view: () => view,
      paint: now,
      set(next: SF.LiveScreen, pause = false) {
        paused = pause;
        if (JSON.stringify(next) === JSON.stringify(screen)) return;
        screen = next;
        player = LivePlayer.create(screen, needsStage);
        drawn = null;
        now();
      },
      /** a layout was changed in the Layout Editor */
      again() {
        drawn = null;
        view = null;
        now();
      },
      dispose() {
        done = true;
        waiting.delete(step);
        cancelAnimationFrame(frameId);
        if (timer) clearInterval(timer);
        sizer?.disconnect();
        host.removeEventListener('click', click);
        clear();
      }
    };
  }

  // ---- the rally as it comes in from the main window ----
  const STALE_MS = 14000;
  function follow() {
    const r = RallyShare.receiver(),
      listeners = new Set<() => void>();
    let asked = false,
      heardMs = performance.now();
    // (nothing came for a while: the clocks stop where they are, instead of running on without the hall)
    const clockMs = () => Math.min(performance.now(), heardMs + STALE_MS);
    function take(m: SF.RallyMessage | null | undefined) {
      heardMs = performance.now();
      const did = r.feed(m, heardMs);
      if (did === 'miss') ask();
      if (did === 'new') listeners.forEach(f => f());
    }
    async function ask() {
      if (asked) return;
      asked = true;
      try {
        const m = await api.rallyLiveGet();
        asked = false;
        take(m);
      } catch {
        // (no answer: the next message asks again)
        setTimeout(() => (asked = false), 1000);
      }
    }
    const off = api.onRallyLive(take);
    ask();
    return {
      frame: r.frame,
      nowUs: () => r.nowUs(clockMs()),
      stale: () => performance.now() - heardMs > STALE_MS,
      onChange(f: () => void) {
        listeners.add(f);
        return () => void listeners.delete(f);
      },
      stop: off as () => void
    };
  }

  // ---- a whole window, or a browser that is a screen: index.html#live=<id> ----
  async function mountWindow(view: HTMLElement, id: string) {
    const web = !!api.web,
      read = async (): Promise<{ screen: SF.LiveScreen; paused: boolean } | null> => (web ? await api.screenOf!(id).catch(() => null) : await api.screenMine()); // prettier-ignore
    document.body.classList.add('lv-window', 'ls-window');
    (document.querySelector('header') as HTMLElement).hidden = true;
    const [mine] = await Promise.all([read(), load()]);
    if (!mine?.screen) {
      // (the page is loaded again when the timing computer says that the screen is there. Without an answer it stays: a browser that loads a page of a
      // computer that is off shows its own error, and nothing of the app is left there to try again.)
      const wait = () => void setTimeout(() => read().then(m => (m?.screen ? location.reload() : wait()), wait), 5000);
      wait();
      view.innerHTML = '<section class="card ls-none"><h3>This screen is not on</h3><p class="muted">Switch it on in Live Screens on the timing computer. This page opens by itself then.</p></section>'; // prettier-ignore
      return;
    }
    const feed = follow(),
      host = document.createElement('div');
    let { screen, paused } = mine;
    host.className = 'ls-host';
    view.replaceChildren(host);
    const title = () =>
      (document.title = `${ScreenSet.label(screen, nameOf)} – ${(state.settings.appName || '').trim() || 'SlotForge Rally'}`);
    title();
    const shown = (v: SF.LiveScreenView): SF.LiveShown => ({ what: v.what, layout: v.layout, stage: v.stage, index: v.index, leftMs: v.until === null ? null : Math.max(0, Math.round(v.until - performance.now())) }); // prettier-ignore
    const told = (v: SF.LiveScreenView) => (web ? api.rallyHere!('screen', id, shown(v)) : api.screenShown(shown(v)));
    // (how this window keeps up, for the Performance report: told every two seconds. Another rally starts its worst figures again.)
    const meter = web || typeof ScreenMeter === 'undefined' ? null : ScreenMeter.create();
    if (meter) {
      let rally = '';
      ScreenMeter.watch(meter);
      setInterval(() => {
        const id = feed.frame()?.event.id || '';
        if (id && id !== rally) {
          if (rally) meter.open();
          rally = id;
        }
        api.screenFigures?.(meter.figures());
      }, 2000);
    }
    const show = create(host, { screen, paused, source: feed, onView: told, ...(meter ? { meter } : {}) });
    const set = (m: { screen: SF.LiveScreen; paused: boolean; qr?: { url: string; svg: string } } | null) => {
      if (!m?.screen || m.screen.id !== screen.id) return;
      if (m.qr) return showQr(m.qr);
      ({ screen, paused } = m);
      title();
      pointer();
      show.set(screen, paused);
      // (a layout that was made after this page was loaded)
      if (![screen.layout, ...(screen.playlist ? screen.items.map(x => x.layout) : [])].every(known)) void load().then(() => show.again());
    };
    const known = (x: string) => x === ScreenSet.HOME || !!layout(x);
    // (Show the QR code on this screen: for half a minute, over what it shows)
    function showQr(q: { url: string; svg: string }) {
      view.querySelector('.ls-qr')?.remove();
      const el = document.createElement('div');
      el.className = 'ls-qr';
      el.innerHTML = `<h2>Follow the rally on your phone</h2><div class="ls-qr-code">${q.svg}</div><b>${esc(q.url.replace(/^http:\/\/|\/$/g, ''))}</b><p>Same Wi-Fi as the timing computer. My car: your times, your place and when you are next.</p>`; // prettier-ignore
      view.appendChild(el);
      setTimeout(() => el.remove(), 30000);
    }
    // the layouts and the designs once more; true: what is on this screen is drawn from other ones now
    async function reread(): Promise<boolean> {
      const v = show.view(),
        was = JSON.stringify(v && layout(v.layout)),
        had = designs;
      await load();
      return v?.what === 'idle' || designs !== had || JSON.stringify(v && layout(v.layout)) !== was;
    }
    if (web) {
      // (switched off: the page is loaded again, and says so. When there is no answer the live updates bring this back later.)
      const gone = () => api.screenNext!().then(() => location.reload(), () => {}); // prettier-ignore
      const again = () => read().then(m => (m ? set(m) : gone()));
      api.onRallyInfo!(again);
      // (a layout, a design or the look of the app was changed: a screen on which nothing is different is left alone)
      api.onLayouts!(async () => {
        const now = await api.getSettings().catch(() => state.settings),
          look = JSON.stringify(now) !== JSON.stringify(state.settings);
        if (look) {
          state.settings = now;
          applyTheme();
          applyDepth();
          applyLayers();
        }
        if ((await reread()) || look) show.again();
      });
    } else {
      api.onScreenSet(set);
      // (Home was drawn again, or a layout or a design was saved)
      api.onHomeChanged(async () => {
        if (await reread()) show.again();
      });
      api.onSettingsChanged(async () => {
        state.settings = await api.getSettings();
        applyTheme();
        // (what makes a slow computer lighter: it reaches a screen that is open too)
        applyDepth();
        applyLayers();
        await load();
        show.again();
      });
    }
    // (what was changed after it asked for its settings, and before it listened)
    void read().then(set);
    // the pointer hides after a moment; Esc goes back to a window, F11 or a double click is full screen
    let hide: ReturnType<typeof setTimeout> | null = null;
    function pointer() {
      document.body.classList.remove('ls-still');
      if (hide) clearTimeout(hide);
      if (!screen.pointer) hide = setTimeout(() => document.body.classList.add('ls-still'), 2500);
    }
    pointer();
    document.addEventListener('pointermove', pointer);
    document.addEventListener('dblclick', () => void api.liveFullscreen());
    document.addEventListener('keydown', ev => {
      if (ev.key === 'Escape') api.liveFullscreen(false);
      else if (ev.key === 'F11') api.liveFullscreen();
      else return;
      ev.preventDefault();
    });
    const lost = document.createElement('p');
    lost.className = 'ls-lost';
    lost.textContent = 'No connection with the timing computer';
    lost.hidden = true;
    view.appendChild(lost);
    setInterval(() => {
      const off = !!feed.frame() && feed.stale();
      if (lost.hidden === off) lost.hidden = !off;
    }, 1000);
  }

  const pub = { later, create, follow, mountWindow, load, designs: () => designs, layout, choices, nameOf, noteOf, needsStage };
  root.LiveShow = pub;
  if (typeof module !== 'undefined') module.exports = pub;
  return pub;
})(typeof window !== 'undefined' ? window : globalThis);
declare var LiveShow: typeof LiveShowLib;
