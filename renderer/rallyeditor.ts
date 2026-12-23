// The Layout Editor for a rally (SlotForge Rally): the widget list with the Rally folder first, the stage choice of a widget, Duplicate for next stage,
// guidelines by the number of stages, Try It with the sample rally, what the layout check says about stages, and the nine ready-made layouts, which are
// put in the club's own list once. editor.ts, layouttry.ts and layoutcheck.ts ask here; an old lap-race layout keeps the sample race.
const RallyEditorLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const B: typeof StageBindingLib = node ? require!('./stagebinding.js') : root.StageBinding;
  const L: typeof RallyLayoutsLib = node ? require!('./layouts/rally.js') : root.RallyLayouts;
  const Sample: typeof RallySampleLib = node ? require!('./rallysample.js') : root.RallySample;
  const RW: typeof RallyWidgetsLib = node ? require!('./rallywidgets.js') : root.RallyWidgets;
  const A: typeof RallyAdaptLib = node ? require!('./rallyadapt.js') : root.RallyAdapt;
  const Wd = () => (node ? require!('./widgets.js') : root.Widgets);
  const esc = RW.esc;
  type Any = any; // layouts, widgets and editor states as editor.ts keeps them
  type Play = { moment: string; t: number; speed: number; running: boolean; stage: number | null };

  // ---- which layouts are rally layouts ----
  const onStage = (w: Any) => RW.isStageWidget(w);
  function isRally(d: Any): boolean {
    if (!d) return false;
    if (d.kind === 'row' || d.scope === 'hall' || d.scope === 'stage' || !d.widgets?.length) return true;
    return d.widgets.some((w: Any) => Wd().def(w.type)?.layout === 'rally' || w.type === A.VALUE || (w.opt && 'stageFrom' in w.opt));
  }
  const scopeOf = (d: Any) => B.scopeOf(d, onStage as Any);
  /** what of a layout belongs to a rally, for a save or a copy; a copy is not the ready-made layout itself */
  const pick = (d: Any, copy = false) => ({ ...(d?.scope === 'hall' || d?.scope === 'stage' ? { scope: d.scope } : {}), ...(d?.ready && !copy ? { ready: d.ready } : {}), ...(d?.classSet ? { classSet: d.classSet } : {}), ...(d?.stageSet ? { stageSet: d.stageSet } : {}) }); // prettier-ignore

  // ---- the ready-made layouts ----
  // Put in the list once, like a content pack: the setting remembers it, and a layout that is there (changed or not) is never touched.
  let seeding: Promise<number> | null = null;
  function seed(api: Any, settings: Any, again = false): Promise<number> {
    if (settings?.rallyLayouts && !again) return Promise.resolve(0);
    return (seeding ||= (async () => {
      const have = new Set((await api.list('layouts')).map((l: Any) => l.ready).filter(Boolean));
      let n = 0;
      for (const { id, ...l } of L.make())
        if (!have.has(id)) {
          await api.add('layouts', { ...l, ready: id });
          n++;
        }
      if (!settings?.rallyLayouts) {
        await api.setSettings({ rallyLayouts: true });
        if (settings) settings.rallyLayouts = true;
      }
      return n;
    })().finally(() => (seeding = null)));
  }
  const missing = (list: Any[]) => L.IDS.filter(id => !list.some(l => l.ready === id));
  /** the layout a screen asks for by the id of a ready-made one: the club's own copy when there is one, else as it was made */
  const byId = (list: Any[], id: string) => list.find(l => l.id === id) || list.find(l => l.ready === id) || L.get(id);

  // ---- the list ----
  const FILTERS: [string, string][] = [['', 'All'], ['director', 'Director'], ['hall', 'Hall screens'], ['stage', 'Stage-side'], ['home', 'Home'], ['own', 'My own']]; // prettier-ignore
  const kindOf = (l: Any): string => (l.ready ? L.kindOf(l.ready) || '' : 'own');
  const tags = (l: Any) => `${l.ready ? '<span class="ltag">Ready-made</span>' : ''}${l.scope ? `<span class="ltag rl-scope">${l.scope === 'stage' ? 'One stage' : 'Whole hall'}</span>` : '<span class="ltag">Lap race</span>'}`; // prettier-ignore
  const listHead = (list: Any[], on: string) =>
    `<div class="lt-seg" role="group" aria-label="Which layouts">${FILTERS.map(([k, t]) => { const n = list.filter(l => !k || kindOf(l) === k).length; return `<button type="button" data-rl-filter="${esc(k)}" aria-pressed="${k === on}"${k === on ? ' class="on"' : ''}>${t} <small>${n}</small></button>`; }).join('')}</div>${missing(list).length ? '<button type="button" class="btn" data-rl-restore>Put back the ready-made layouts</button>' : ''}`; // prettier-ignore
  // the ready-made ones first, in their own order
  const sorted = (list: Any[]) =>
    [...list].sort((a, b) => (a.ready ? L.IDS.indexOf(a.ready) : 99) - (b.ready ? L.IDS.indexOf(b.ready) : 99));

  /** the colour of a widget's box in the sketch of a card: its stage's */
  // (when they are first asked for: making the sample rally takes 70 ms, and every window loads this file)
  let colours: string[] | null = null;
  const colourOf = (i: number) => (colours ||= Sample.frame('now').frame.stages.map(s => String(s.colour)))[i % colours.length];
  const sketch = (w: Any) => {
    if (!onStage(w)) return '';
    const b = B.of(w),
      c = colourOf(b.from === 'fixed' ? b.stage - 1 : 0);
    return ` style="fill:${c};fill-opacity:.45;stroke:${c}"`;
  };

  // ---- the widget list ----
  const SUB = ['Stage', 'Standings', 'Event', 'Groups', 'Results', 'Director', 'Practice', 'Game systems'];
  function palette(row: boolean, folder: (name: string, buttons: string) => string): string {
    const reg = Wd().REGISTRY.filter((d: Any) => d.palette !== false && !d.hidden && (!row || (d.perLane && !d.layoutOnly)));
    const item = (d: Any) => `<button class="pal-it" data-add="${esc(d.type)}">${esc(d.label)}</button>`;
    return A.FOLDERS.map(g => {
      const list = reg.filter((d: Any) => d.group === g);
      if (!list.length) return '';
      if (g !== 'Rally') return folder(g, list.map(item).join(''));
      return folder(g, SUB.map(s => { const of = list.filter((d: Any) => d.folder === s); return of.length ? `<div class="pal-cap rl-sub">${s}</div>${of.map(item).join('')}` : ''; }).join('')); // prettier-ignore
    }).join('');
  }

  // ---- the stage of a widget ----
  const STAGES = 8; // (the buttons of a fixed stage; a rally with more: type it)
  const same = <T>(list: T[]): T | undefined => (list.every(x => x === list[0]) ? list[0] : undefined);
  /** the panel on top of a stage widget's settings ('' when what is selected has no stage) */
  function stagePanel(sel: Any[]): string {
    if (!sel.length || !sel.every(onStage)) return '';
    const b = sel.map(w => B.of(w)),
      from = same(b.map(x => x.from)),
      stage = same(b.map(x => x.stage)),
      hold = same(b.map(x => x.hold)),
      lane = same(b.map(x => x.lane));
    const row = (k: string, title: string, words: string, more = '') =>
      `<div class="rl-choice${from === k ? ' on' : ''}"><button type="button" data-rl-from="${k}" aria-pressed="${from === k}"><b>${title}</b><small>${words}</small></button>${from === k ? more : ''}</div>`;
    const seg = (key: string, list: number[], on: number | undefined, unit = '') => `<span class="lt-seg" role="group">${list.map(n => `<button type="button" data-rl-${key}="${n}" aria-pressed="${n === on}"${n === on ? ' class="on"' : ''}>${n}${unit}</button>`).join('')}</span>`; // prettier-ignore
    // (a plugin gets both lanes and shows what it wants: there is nothing to choose)
    const lanes = sel.every(w => w.type === 'pluginlane') ? '<small class="rl-note">Two cars at once: the plugin gets both lanes and decides what it shows.</small>' : `<span class="insp-k">Two cars at once</span><span class="lt-seg" role="group" aria-label="Two cars at once">${(['Both cars', 'Lane 1', 'Lane 2'] as const).map((t, i) => `<button type="button" data-rl-lane="${i}" aria-pressed="${i === lane}"${i === lane ? ' class="on"' : ''}>${t}</button>`).join('')}</span><small class="rl-note">For a stage with a car on each lane. A widget with one value, such as a name, shows the lane where most is going on, unless you choose one.</small>`; // prettier-ignore
    return `<div class="rl-stage" role="group" aria-label="Which stage"><span class="insp-k">Which stage</span>${
      row('fixed', 'A fixed stage', 'Always this stage, whatever the screen.', seg('stage', Array.from({ length: Math.max(STAGES, stage || 0) }, (_, i) => i + 1), stage)) + // prettier-ignore
      row('screen', "This screen's stage", 'The stage set for the screen in Live Screens. For stage-side layouts.') +
      row('follow', 'Follow the active stage', `Jumps to the stage where something just happened and holds it for ${hold ?? 'some'} seconds.`, seg('hold', [4, 8, 15, 30], hold, ' s')) // prettier-ignore
    }${lanes}</div>`; // prettier-ignore
  }
  /** a click in that panel; true when it changed the widgets */
  function click(b: HTMLElement, sel: Any[]): boolean {
    const d = b.dataset,
      set = d.rlFrom ? { from: d.rlFrom as Any } : d.rlStage ? { stage: Number(d.rlStage) } : d.rlHold ? { hold: Number(d.rlHold) } : d.rlLane ? { lane: Number(d.rlLane) as Any } : null; // prettier-ignore
    if (!set) return false;
    sel.forEach(w => (w.opt = B.set(w, set).opt));
    return true;
  }
  /** what Duplicate does with these widgets, after the word on the button */
  const dupWords = (sel: Any[]) => (sel.some(w => onStage(w) && B.of(w).from === 'fixed') ? ' for next stage' : '');
  /** copies of widgets, moved on to the next stage (those with a fixed stage); the words to say about it */
  function nextStage(copies: Any[], stages = 20): string {
    let n = 0;
    copies.forEach(w => {
      const next = onStage(w) && B.next(w, stages);
      if (next) {
        w.opt = next.opt;
        n = B.of(w).stage;
      }
    });
    return n ? `The copy shows stage ${n}.` : '';
  }
  const badge = (w: Any) => {
    if (!onStage(w)) return '';
    const b = B.of(w);
    return `<span class="lw-lane rl-badge">${b.lane ? `L${b.lane} · ` : ''}${b.from === 'fixed' ? 'S' + b.stage : b.from === 'follow' ? 'Active' : 'Screen'}</span>`;
  };

  // ---- the check ----
  const lost = (d: Any, w: Any) => d.scope === 'hall' && onStage(w) && B.of(w).from === 'screen';
  const old = (w: Any) => !w.kind && Wd().def(w.type)?.palette === false;
  /** a widget that gets the amber mark on the canvas */
  const amber = (d: Any, w: Any) => d.kind !== 'row' && isRally(d) && (lost(d, w) || old(w));
  /** what is wrong with a rally layout: [{ index, title, text }] */
  function problems(d: Any): { index: number; title: string; text: string }[] {
    if (!isRally(d) || d.kind === 'row') return [];
    return (d.widgets as Any[]).flatMap((w, index) => {
      const title = (w.title || Wd().def(w.type)?.label || w.type) as string;
      if (lost(d, w)) return [{ index, title, text: 'It shows the stage of its screen, and a whole-hall screen has none. Choose a fixed stage or Follow the active stage, or make this a layout for one stage.' }]; // prettier-ignore
      if (old(w)) return [{ index, title, text: 'It only means something in a lap race and stays empty in a rally. Take it out.' }];
      return [];
    });
  }
  const warnHtml = (d: Any, sel: Any[]) => {
    const list = problems(d).filter(p => !sel.length || sel.includes(d.widgets[p.index]));
    if (!list.length) return '';
    return `<b>⚠ ${sel.length ? 'This widget stays empty' : list.length === 1 ? '1 widget stays empty' : list.length + ' widgets stay empty'}</b>${list.map(p => `<p>${sel.length ? '' : `<button type="button" class="lt-pick" data-lt-pick="${p.index}">“${esc(p.title)}”</button>: `}${esc(p.text)}</p>`).join('')}`; // prettier-ignore
  };

  // ---- guidelines ----
  const TILES: [number, number, number][] = [
    [1, 2, 2],
    [2, 2, 1],
    [4, 2, 2],
    [5, 5, 1],
    [6, 3, 2],
    [8, 4, 2]
  ]; // stages, across, down (one stage: the middle) // prettier-ignore
  const guides = (stages: number, W: number, H: number) => {
    const [, x, y] = TILES.find(t => t[0] === stages) || TILES[1],
      G = Wd().guidesFor;
    return { v: x > 1 ? G(x, 'vertical', W, H).v : [], h: y > 1 ? G(y, 'horizontal', W, H).h : [] };
  };
  const guidesForm =
    () => `<form id="gform"><h3>Guidelines</h3><p class="muted">Lines that widgets stick to, one tile per stage. They only show in the editor.</p>
    <div class="field"><label for="g-n">Stages side by side</label><select id="g-n">${TILES.map(([n, x, y]) => `<option value="${n}"${n === 5 ? ' selected' : ''}>${n === 1 ? '1 stage (the middle of the page)' : `${n} stages (${x} across${y > 1 ? `, ${y} down` : ''})`}</option>`).join('')}</select></div>
    <div class="row"><button class="btn primary" type="submit">Place guidelines</button><button class="btn" type="button" id="g-cancel">Cancel</button></div></form>`;

  // ---- Try It ----
  const MOMENTS: [string, string, SF.RallySampleMoment, number][] = [
    // key, words, the moment of the sample rally, the stage where it happens
    ['call', 'Car to the line', 'called', 3],
    ['count', 'Countdown', 'countdown', 5],
    ['run', 'Running', 'now', 4],
    ['two', 'Two cars at once', 'two', 3],
    ['split', 'Split', 'split', 2],
    ['finish', 'Finish', 'finish', 2],
    ['max', 'Max time', 'maxTime', 3],
    ['dnf', 'DNF', 'dnf', 3],
    ['between', 'Between cars', 'idle', 1],
    ['group', 'Group change', 'change', 1],
    ['done', 'Rally finished', 'final', 2]
  ];
  const momentOf = (k: string) => MOMENTS.find(m => m[0] === k) || MOMENTS[2];
  const LOOP = 12000; // (a moment lasts this long, then it plays again)
  const frames = new Map<string, { frame: SF.RallyFrame; nowUs: number }>();
  function start(ed: Any) {
    ed.rallyPlay = { moment: 'run', t: 0, speed: 1, running: true, stage: null } as Play;
  }
  /** what the widgets on the canvas read; null for an old lap-race layout */
  function shared(ed: Any): Any {
    const d = ed?.draft;
    if (!isRally(d)) return null;
    const p: Play = ed.rallyPlay || { moment: 'run', t: 0, stage: null },
      m = momentOf(p.moment);
    let s = frames.get(m[2]);
    if (!s) frames.set(m[2], (s = Sample.frame(m[2])));
    const stage = p.stage ?? m[3],
      scr = (ed.rallyScreen ||= { ...B.screen(stage), classId: null });
    if (scr.stage !== stage || ed.rallyMoment !== m[0]) {
      Object.assign(scr, { stage, follow: {} });
      ed.rallyMoment = m[0];
    }
    return {
      rally: s.frame,
      nowUs: s.nowUs + p.t * 1000,
      rallyScreen: scr,
      layout: d,
      commands: true,
      playing: !!ed.rallyPlay,
      imageSets: ed.imageSets || [],
      sample: true
    };
  }
  function barHtml(ed: Any): string {
    const p = ed.rallyPlay as Play | null;
    if (!p) return '<button type="button" class="lt-play" data-rl="start">▶ <span>Try it</span></button><span class="lt-hint">Play a sample rally on the canvas: a car to the line, the lights, splits, a finish, max time. Nothing is saved.</span>'; // prettier-ignore
    const seg = (key: string, list: [string | number, string][], on: string | number) => `<span class="lt-seg" role="group">${list.map(([v, t]) => `<button type="button" data-rl-${key}="${v}" aria-pressed="${String(v) === String(on)}"${String(v) === String(on) ? ' class="on"' : ''}>${t}</button>`).join('')}</span>`; // prettier-ignore
    const needs = (ed.draft.widgets as Any[]).some(w => onStage(w) && B.of(w).from === 'screen');
    return `<button type="button" class="lt-play${p.running ? ' on' : ''}" data-rl="${p.running ? 'pause' : 'resume'}">${p.running ? '❚❚ Pause' : '▶ Play'}</button><span class="lt-k">Sample rally</span>${seg('moment', MOMENTS.map(m => [m[0], m[1]]), p.moment)}${needs ? `<span class="lt-k">This screen's stage</span>${seg('screen', [1, 2, 3, 4, 5].map(n => [n, String(n)]), p.stage ?? momentOf(p.moment)[3])}` : ''}<span class="lt-k">Speed</span>${seg('speed', [[1, '1×'], [4, '4×']], p.speed)}<button type="button" class="btn sm ghost lt-stop" data-rl="stop">Stop</button>`; // prettier-ignore
  }
  // a frame of the sample: a widget whose drawing changed is written and fitted again, the others only get their running times
  function paint(ed: Any): number {
    const S = shared(ed),
      T = root.Timing,
      changed: HTMLElement[] = [];
    if (!S) return 0;
    const context = root.WidgetPreview.state({
      type: 'textrace',
      previewContext: { ...(root.editorPreviewContext?.(ed) || {}), rallyState: S }
    });
    root.document.querySelectorAll('#canvas .lw[data-i]').forEach((el: Any) => {
      const w = ed.draft.widgets[Number(el.dataset.i)],
        val = el.querySelector(':scope > .lw-val');
      if (!w || !val || Wd().def(w.type)?.button) return;
      const out = T.content(w, context),
        look = [out.color, out.bg].join('|');
      if (el._rl !== out.html || el._rlLook !== look) {
        el._rl = out.html;
        el._rlLook = look;
        val.innerHTML = out.html;
        changed.push(el);
      }
      out.tick?.(val, context);
    });
    if (changed.length) root.fitEditorWidgets?.(changed);
    return changed.length;
  }
  function mount({ ed, refresh, select }: { ed: Any; refresh: () => void; select: (i: number) => void }) {
    ed.ltSelect = select;
    const bar = root.document.getElementById('e-try') as HTMLElement | null;
    if (!bar) return;
    const draw = () => {
      bar.innerHTML = barHtml(ed);
      bar.classList.toggle('on', !!ed.rallyPlay);
    };
    draw();
    bar.onclick = (ev: Any) => {
      const d = ev.target.closest?.('button')?.dataset,
        p = ed.rallyPlay as Play;
      if (!d) return;
      if (d.rl === 'start') start(ed);
      if (d.rl === 'pause' || d.rl === 'resume') p.running = d.rl === 'resume';
      if (d.rl === 'stop') ed.rallyPlay = null;
      if (d.rlMoment) Object.assign(p, { moment: d.rlMoment, t: 0, running: true, stage: null });
      if (d.rlScreen) p.stage = Number(d.rlScreen);
      if (d.rlSpeed) p.speed = Number(d.rlSpeed);
      draw();
      refresh();
    };
    if (ed.playTimer) clearInterval(ed.playTimer);
    ed.playTimer = setInterval(() => {
      if (state.editing !== ed || !root.document.getElementById('e-try')) {
        clearInterval(ed.playTimer);
        ed.playTimer = null;
        return;
      }
      const p = ed.rallyPlay as Play | null;
      if (!p?.running || root.document.hidden) return;
      p.t = (p.t + 100 * p.speed) % LOOP;
      paint(ed);
    }, 100);
  }

  // ---- Page settings: where its class badges and stage pictures come from ----
  const SETS: [string, string, string, string][] = [['classSet', 'classes', 'Class badges', 'A picture set of the kind Class badges, for every widget of this layout'], ['stageSet', 'stages', 'Stage pictures', 'A picture set of the kind Stage pictures, for every widget of this layout']]; // prettier-ignore
  /** the two choices: [id, label, html of the select, what it does] */
  const setFields = (d: Any, sets: Any[] = []): [string, string, string, string][] =>
    SETS.map(([key, kind, label, title]) => {
      const mine = sets.filter(s => s.kind === kind),
        lost = d[key] && !mine.some(s => s.id === d[key]);
      return [`e-${key}`, label, `<select id="e-${key}"><option value="">From the Database</option>${lost ? `<option value="${esc(d[key])}" selected>A set that is gone</option>` : ''}${mine.map(s => `<option value="${esc(s.id)}"${s.id === d[key] ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}</select>`, title]; // prettier-ignore
    });

  const api = { SETS, setFields, isRally, scopeOf, pick, seed, missing, byId, FILTERS, kindOf, tags, listHead, sorted, sketch, palette, stagePanel, click, dupWords, nextStage, badge, amber, problems, warnHtml, TILES, guides, guidesForm, MOMENTS, start, shared, barHtml, paint, mount }; // prettier-ignore
  root.RallyEditor = api;
  if (node) module!.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallyEditor: typeof RallyEditorLib;
