// (2.4.0, SlotForgeRestyle.md "Try It") the Layout Editor tried with a sample race: a bar above the canvas plays a race through the app's own engine
// (LapSample.play) at a moment (the lights, racing, yellow, red, a pit stop, finished) with 2 to 8 cars, at 1x or 4x; nothing is saved by it. Also the
// live screens that show the layout (a chip in the editor, a line on the cards), the widgets with words they do not know, and Delete that says what changes.
const LayoutTry = (() => {
  const esc = (s: unknown) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]
    );
  const ico = (n: string, size = 14) => (typeof Icons !== 'undefined' && Icons.has(n) ? Icons.svg(n, { size, stroke: 1.8 }) : '');
  const MOMENTS = [
    ['lights', 'Lights'],
    ['racing', 'Racing'],
    ['yellow', 'Yellow'],
    ['red', 'Red'],
    ['pit', 'Pit stop'],
    ['finished', 'Finished']
  ];
  const STILL = new Set(['red', 'finished']); // (the race stands still: the clock does not go on)
  // the lanes a layout shows: one more than its highest lane widget, 2 to 8
  const lanesOf = (d: SF.WidgetLayout) => {
    const per = (d.widgets || []).filter((w: SF.Widget) => typeof Widgets !== 'undefined' && Widgets.def(w.type)?.perLane);
    return Math.max(2, Math.min(8, per.length ? Math.max(...per.map((w: SF.Widget) => (Number(w.lane) || 0) + 1)) : 4));
  };
  // ---- the sample race ----
  const inRally = (ed: SF.LayoutEditing | null) => !!ed && typeof RallyEditor !== 'undefined' && RallyEditor.isRally(ed.draft); // (a rally layout plays the sample rally: rallyeditor.ts)
  function start(ed: SF.LayoutEditing, o: Partial<SF.LayoutTryPlay> = {}) {
    if (inRally(ed)) return RallyEditor.start(ed);
    ed.play = { t: 0, moment: 'lights', lanes: lanesOf(ed.draft), speed: 1, running: true, ...(ed.play || {}), ...o };
    if (o.fresh) Object.assign(ed.play, { t: 0, moment: 'lights', running: true });
    compute(ed);
  }
  function compute(ed: SF.LayoutEditing) {
    if (!ed.play || typeof LapSample === 'undefined') return;
    const r = LapSample.play({ lanes: ed.play.lanes, t: ed.play.t, moment: ed.play.moment });
    Object.assign(ed.play, { shared: r.shared, lap: r.lap, clock: r.clock });
  }
  // the shared state the widgets of the canvas read (null: the still sample of before)
  const shared = (ed: SF.LayoutEditing | null) => (ed && ed.play ? ed.play.shared || null : null);
  // a widget of a lane the sample race does not have is shown faded, as the race leaves it out
  const off = (ed: SF.LayoutEditing | null, w: SF.Widget) =>
    !!(ed && ed.play && typeof Widgets !== 'undefined' && Widgets.def(w.type)?.perLane && (Number(w.lane) || 0) >= ed.play.lanes);
  function barHtml(ed: SF.LayoutEditing) {
    const p = ed.play;
    if (!p)
      return `<button type="button" class="lt-play" data-lt="start">${ico('lights')}<span>Try it</span></button><span class="lt-hint">Play a sample race on the canvas: the lights, laps, a yellow flag, a pit stop, the finish. Nothing is saved.</span>`;
    const seg = (key: string, list: (string | number)[][], on: string | number) =>
      `<span class="lt-seg" role="group">${list.map(([v, t]) => `<button type="button" data-lt-${key}="${v}" aria-pressed="${String(v) === String(on)}"${String(v) === String(on) ? ' class="on"' : ''}>${esc(t)}</button>`).join('')}</span>`;
    return `<button type="button" class="lt-play${p.running ? ' on' : ''}" data-lt="${p.running ? 'pause' : 'resume'}">${p.running ? '❚❚ Pause' : '▶ Play'}</button><span class="lt-k">Sample race · ${p.lanes} cars</span><span class="lt-clock" aria-live="off">${p.moment === 'lights' ? 'LIGHTS' : 'LAP ' + esc(p.lap)} · ${esc(p.clock)}</span><span class="lt-sep"></span>${seg('moment', MOMENTS, p.moment)}<span class="lt-sep"></span><span class="lt-k">Lanes</span>${seg(
      'lanes',
      [2, 4, 6, 8].map(n => [n, n]),
      p.lanes
    )}${seg(
      'speed',
      [
        [1, '1×'],
        [4, '4×']
      ],
      p.speed
    )}<button type="button" class="btn sm ghost lt-stop" data-lt="stop">Stop</button>`;
  }
  // (2.4.0) the numbers of a widget changed, nothing else (most frames of the sample race): the new numbers are written into the widget as it stands, so the
  // sizes its last fit set are kept and it is not measured again. -> false when anything else changed (then it is drawn and fitted afresh)
  const shapeOf = (h: string) => h.replace(/\d/g, '0');
  const nodesOf = (root: Element | DocumentFragment) => {
    const out = [],
      walk = root.ownerDocument.createTreeWalker(root, 5); // (elements and text)
    for (let n = walk.nextNode(); n; n = walk.nextNode()) out.push(n);
    return out;
  };
  function patchDigits(val: HTMLElement, last: unknown, html: string) {
    if (typeof last !== 'string' || last.length !== html.length || shapeOf(last) !== shapeOf(html)) return false;
    const parse = (h: string) => {
      const t = val.ownerDocument.createElement('template');
      t.innerHTML = h;
      return nodesOf(t.content);
    };
    const live = nodesOf(val),
      a = parse(last),
      b = parse(html);
    if (live.length !== a.length || a.length !== b.length || live.some((n, i) => n.nodeName !== a[i].nodeName)) return false;
    for (let i = 0; i < b.length; i++) {
      if (b[i].nodeType === 3) {
        if ((a[i] as Text).data !== (b[i] as Text).data) (live[i] as Text).data = (b[i] as Text).data;
      } else
        for (const at of (b[i] as Element).attributes)
          if ((a[i] as Element).getAttribute(at.name) !== at.value) (live[i] as Element).setAttribute(at.name, at.value);
    }
    return true;
  }
  // a plain text whose last fit holds for any digits (a font with equal-width digits, as on the race screen) needs no new fit; the others are fitted again
  const fitHolds = (val: SF.FrameElement, w: SF.Widget) =>
    !(typeof WidgetView !== 'undefined' && WidgetView.kind?.(w) === 'text') ||
    (val._sfDigitsFit != null && typeof Frame !== 'undefined' && val._sfDigitsFit === Frame.fontEpoch?.());
  // a frame of the race: only the widgets whose content changed are painted, and only those whose shape or colour changed are fitted again
  function paintFrame(ed: SF.LayoutEditing) {
    const canvas = document.getElementById('canvas');
    if (!canvas || typeof previewOf !== 'function') return 0;
    const changed: HTMLElement[] = [],
      ctx = typeof editorPreviewContext === 'function' ? editorPreviewContext(ed) : null;
    canvas.querySelectorAll('.lw[data-i]').forEach((el: SF.LayoutTryWidgetElement): number | void => {
      const w = ed.draft.widgets[Number(el.dataset.i)],
        val = el.querySelector(':scope > .lw-val'),
        def = w && Widgets.def(w.type);
      if (!val || !def || def.button || notInRally(def, w)) return;
      // (one content() call gives the words and the colour; previewOf would make the same call for the words alone)
      const o =
          ctx && typeof WidgetPreview !== 'undefined' ? WidgetPreview.content({ ...w, lane: w.lane || 0, previewContext: ctx }) : null,
        html = o ? o.html : previewOf(def, w),
        look = o ? [o.color, o.bg, o.disabled].join('|') : ''; // (a car in the pits or under a penalty: the colour changes, the text may not)
      if (el._ltHtml === html && el._ltLook === look) return;
      const last = el._ltHtml,
        sameLook = el._ltLook === look;
      el._ltHtml = html;
      el._ltLook = look;
      if (sameLook && patchDigits(val, last, html) && fitHolds(val, w)) return;
      if (!sameLook && last === html) return changed.push(el); // (the colour alone)
      val.innerHTML = html;
      changed.push(el);
    });
    if (changed.length && typeof fitEditorWidgets === 'function') fitEditorWidgets(changed);
    return changed.length;
  }
  // the bar and its timer; refresh() draws the canvas again
  function mount({ ed, refresh, select }: { ed: SF.LayoutEditing; refresh: () => void; select: (i: number) => void }) {
    if (inRally(ed)) return RallyEditor.mount({ ed, refresh, select });
    ed.ltSelect = select; // (a widget named in a warning: a click selects it)
    const bar = document.getElementById('e-try');
    if (!bar) return;
    const paint = () => {
      bar.innerHTML = barHtml(ed);
      bar.classList.toggle('on', !!ed.play);
    };
    const redraw = () => {
      compute(ed);
      paint();
      refresh();
    };
    paint();
    bar.onclick = (ev: SF.DomEventOn<HTMLElement, MouseEvent>) => {
      const b = ev.target.closest && ev.target.closest('button');
      if (!b) return;
      const d = b.dataset;
      // (the buttons but Try it are drawn only while the sample race plays: ed.play is there)
      if (d.lt === 'start') start(ed, { fresh: true });
      if (d.lt === 'pause') ed.play!.running = false;
      if (d.lt === 'resume') ed.play!.running = true;
      if (d.lt === 'stop') ed.play = null;
      if (d.ltMoment) {
        ed.play!.moment = d.ltMoment;
        if (d.ltMoment === 'lights') ed.play!.t = 0;
        else if (ed.play!.t < 30000) ed.play!.t = 30000; // (a few laps in, so there is something to see)
        ed.play!.running = !STILL.has(d.ltMoment);
      }
      if (d.ltLanes) ed.play!.lanes = Number(d.ltLanes);
      if (d.ltSpeed) ed.play!.speed = Number(d.ltSpeed);
      redraw();
    };
    if (ed.playTimer) clearInterval(ed.playTimer);
    ed.playTimer = setInterval(() => {
      if (state.editing !== ed || !document.getElementById('e-try')) {
        clearInterval(ed.playTimer!); // (this timer: set before it first runs)
        ed.playTimer = null;
        return;
      }
      const p = ed.play;
      if (!p || !p.running || document.hidden) return;
      p.t += 500 * p.speed;
      if (p.moment === 'lights' && p.t >= 4000) {
        p.moment = 'racing'; // (the lights go out: the race is on)
        p.t = 0;
      }
      if (p.t > 45 * 60000) p.t = 30000; // (a long try starts again)
      compute(ed);
      paint();
      paintFrame(ed);
    }, 500);
    if (ed.play) redraw();
  }

  // ---- the widgets with words they do not know ----
  function warnHtml(ed: SF.LayoutEditing) {
    if (typeof LayoutCheck === 'undefined') return '';
    const sel = ed.sel || [],
      list = LayoutCheck.problems(ed.draft).filter(p => !sel.length || sel.includes(ed.draft.widgets[p.index]));
    if (!list.length) return '';
    const n = list.length;
    return `<b>⚠ ${sel.length ? 'This widget shows' : n === 1 ? '1 widget shows' : n + ' widgets show'} a word it does not know</b>${list
      .map(
        p =>
          `<p>${sel.length ? '' : `<button type="button" class="lt-pick" data-lt-pick="${p.index}">“${esc(p.title)}”${p.lane ? ` (lane ${p.lane})` : ''}</button>: `}${p.words
            .map(x => esc(LayoutCheck.advice(x, ed.draft.widgets[p.index].type)).replace(/\{(\w+)\}/g, '<code>{$1}</code>'))
            .join(' ')}</p>`
      )
      .join('')}`;
  }
  function refreshWarn(ed: SF.LayoutEditing, side: HTMLElement | null) {
    if (!side) return;
    let el = side.querySelector('#lt-warn');
    const html = warnHtml(ed) + (inRally(ed) ? RallyEditor.warnHtml(ed.draft, ed.sel || []) : '');
    if (!html) return el && el.remove();
    if (!el) {
      el = document.createElement('div');
      el.id = 'lt-warn';
      el.className = 'lt-warn';
      el.setAttribute('role', 'status');
      el.onclick = (ev: SF.DomEventOn<HTMLElement, MouseEvent>) => {
        const b = ev.target.closest && ev.target.closest('[data-lt-pick]');
        if (b && ed.ltSelect) ed.ltSelect(Number(b.dataset.ltPick));
      };
      // (right under the stage choice, where it can be solved; without one at the end)
      const choice = side.querySelector('.rl-stage');
      if (choice) choice.after(el);
      else side.append(el);
    }
    if (el.innerHTML !== html) el.innerHTML = html;
  }
  const bad = (w: SF.Widget) => typeof LayoutCheck !== 'undefined' && LayoutCheck.unknownWords(w).length > 0;

  // ---- the live screens that show a layout ----
  const screens = () => (typeof LiveHost !== 'undefined' ? LiveHost.set().screens : []);
  const usedBy = (id: string) => LayoutCheck.usedBy(screens(), id, x => ScreenSet.label(x, LiveShow.nameOf));
  function usedLine(list: { id: string; name: string }[]) {
    if (!list.length) return '<span class="lt-none">Not on a live screen yet</span>';
    return `${ico('setup')}<b>On ${list.length} live ${list.length === 1 ? 'screen' : 'screens'}</b>${list
      .slice(0, 4)
      .map(u => `<span class="lt-pill">${esc(u.name)}</span>`)
      .join('')}${list.length > 4 ? `<span class="lt-pill">+${list.length - 4}</span>` : ''}`;
  }
  // the cards of the list: which screens show each layout
  function cards(box: HTMLElement, layouts: SF.LayoutListItem[]) {
    layouts.forEach(l => {
      const el = box.querySelector(`[data-lt-used="${typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(l.id) : l.id}"]`);
      if (el) el.innerHTML = usedLine(usedBy(l.id));
    });
  }

  // (2.4.0) the chart designs and picture sets: the layouts and leaderboard rows that use each, filled in under its card
  async function uses(box: HTMLElement | null) {
    if (!box || !box.querySelectorAll || typeof LayoutCheck === 'undefined') return;
    const els = [...box.querySelectorAll('[data-lt-uses]')];
    if (!els.length) return;
    const read = (e: SF.Entity) => Promise.resolve(api.list ? api.list(e) : []).catch(() => []);
    const lists = await Promise.all([read('layouts'), read('rowdesigns')]);
    els.forEach(el => {
      if (el.isConnected !== false) el.innerHTML = LayoutCheck.usesLine(LayoutCheck.layoutsUsing(el.dataset.ltUses, lists));
    });
  }
  // ---- Delete: the live screens that show it, and what they show instead -> { instead } or null ----
  function askDelete(l: SF.LayoutListItem) {
    const used = usedBy(l.id),
      others = used.length ? LiveShow.choices().filter(x => x.id !== l.id && x.id !== ScreenSet.HOME) : [];
    return new Promise<{ instead: string } | null>(resolve => {
      const d = document.createElement('dialog');
      d.className = 'appdlg lt-del';
      d.innerHTML = `<h3>Delete “${esc(l.name)}”?</h3><div class="appdlg-body">${
        used.length
          ? `<p>These live screens show it. Choose what they show instead.</p><ul class="lt-dellist">${used.map(u => `<li><b>${esc(u.name)}</b></li>`).join('')}</ul>
        <label class="lt-instead">They show instead<select data-lt-instead>${others.map(x => `<option value="${esc(x.id)}"${x.id === ScreenSet.HALL ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>`
          : '<p>No live screen shows it.</p>'
      }<p class="muted">This can't be undone.</p></div><div class="row appdlg-buttons"><button type="button" class="btn" data-lt-no>Cancel</button><button type="button" class="btn danger" data-lt-yes>Delete</button></div>`;
      document.body.append(d);
      const sel = d.querySelector('[data-lt-instead]') as HTMLSelectElement | null,
        no = d.querySelector('[data-lt-no]') as HTMLButtonElement;
      const done = (v: { instead: string } | null) => {
        d.close();
        d.remove();
        resolve(v);
      };
      d.addEventListener('cancel', ev => {
        ev.preventDefault();
        done(null);
      });
      no.onclick = () => done(null);
      (d.querySelector('[data-lt-yes]') as HTMLButtonElement).onclick = () => done({ instead: sel ? sel.value : '' });
      d.showModal();
      no.focus();
    });
  }
  // deletes the layout after asking; the live screens that show it are changed first -> true when it was deleted
  async function remove(l: SF.LayoutListItem) {
    const a = await askDelete(l);
    if (!a) return false;
    if (a.instead) await LiveHost.change(x => LayoutCheck.replaceIn(x.screens, l.id, a.instead));
    await api.remove('layouts', l.id);
    return true;
  }
  return {
    MOMENTS,
    uses,
    paintFrame,
    patchDigits,
    lanesOf,
    start,
    compute,
    shared,
    off,
    barHtml,
    mount,
    warnHtml,
    refreshWarn,
    bad,
    usedLine,
    cards,
    askDelete,
    remove
  };
})();
if (typeof module !== 'undefined') module.exports = LayoutTry;
