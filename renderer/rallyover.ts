// Rally finished, and the pages between two groups (SlotForge Rally): Timing's Chequered Flag for a rally. A band with who won in the colour of the
// winner's class and at most three facts, one subject at a time that fills the screen (the result, the classes, the stage wins, the rally story, the
// awards; between groups the matrix and where the groups go next), and, in the Hall Control window, a bar with the actions and the subjects. The Results
// Wall widget shows the same pages on a hall screen, in turns. Every size is in --ro, a 1412th of the width of its box. Pure: HTML from the rally frame.
const RallyOverLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const U: typeof RallyUnitsLib = node ? require!('./rally/units.js') : root.RallyUnits;
  const Fs: typeof FirstStageLib = node ? require!('./firststage.js') : root.FirstStage;
  type Frame = SF.RallyFrame;
  const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, x => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[x]); // prettier-ignore
  const hex = (c: unknown) => (/^#[0-9a-f]{3,8}$/i.test(String(c)) ? String(c) : '#8a93a0');
  const VIEWS: [string, string][] = [
    ['result', 'Result'],
    ['classes', 'Classes'],
    ['stages', 'Stage wins'],
    ['story', 'Rally story'],
    ['awards', 'Awards'],
    ['matrix', 'Matrix'],
    ['next', 'Next groups']
  ];
  const ids = VIEWS.map(v => v[0]);
  const LOOKS = ['classic', 'grandprix', 'endurance', 'heritage', 'nightrace', 'stageboard'];

  /** the setting of the results screens: which pages, how long each, the look */
  function clean(raw: any): SF.RallyOverSettings {
    // any: the setting as saved
    const r = raw && typeof raw === 'object' ? raw : {},
      views = (Array.isArray(r.views) ? r.views : []).filter((v: unknown) => ids.includes(String(v)));
    return { views: views.length ? ids.filter(v => views.includes(v)) : ['result', 'classes', 'stages', 'story', 'awards'], sec: Math.max(5, Math.min(60, Math.round(Number(r.sec)) || 12)), look: LOOKS.includes(r.look) ? r.look : 'classic' }; // prettier-ignore
  }

  // ---- the figures ----
  const T = (f: Frame, us: number | null | undefined) => (us == null ? '–' : U.fmtStage(us, f.timing));
  const total = (f: Frame, us: number | null | undefined) => Fs.total(us, x => U.fmtTotal(x, f.timing));
  const none = (f: Frame) => (Fs.ofFrame(f) ? Fs.frameWords(f) + '.' : 'No results yet.');
  const gap = (f: Frame, us: number | null | undefined) => (us == null ? '' : U.fmtGap(us, f.timing).replace('-', '\u2212'));
  const car = (f: Frame, id: string) => f.cars[id];
  const classOf = (f: Frame, id: string) => f.classes.find(c => c.id === f.cars[id]?.classId);
  const placed = (f: Frame) => f.standings.overall.filter(r => r.pos !== null && !r.block);
  const wins = (f: Frame, id: string) => (f.cells[id] || []).filter(c => c.win).length;
  /** who led after every stage, and the gap of the first cars to that leader; only cars with a time on every stage so far count */
  function story(f: Frame, cars = 6): { after: { leader: string; gaps: Record<string, number> }[]; changes: number; ids: string[] } {
    const top = placed(f).map(r => r.entryId),
      after: { leader: string; gaps: Record<string, number> }[] = [];
    f.stages.forEach((_s, i) => {
      const sums = top.flatMap(id => {
        const c = (f.cells[id] || []).slice(0, i + 1);
        return c.length === i + 1 && c.every(x => x.us !== null) ? [[id, c.reduce((a, x) => a + x.us!, 0)] as [string, number]] : [];
      });
      if (!sums.length) return;
      const best = sums.reduce((a, b) => (b[1] < a[1] ? b : a));
      after.push({ leader: best[0], gaps: Object.fromEntries(sums.map(([id, t]) => [id, t - best[1]])) });
    });
    return { after, changes: after.filter((x, i) => i > 0 && x.leader !== after[i - 1].leader).length, ids: top.slice(0, cars) };
  }
  function facts(f: Frame): { k: string; v: string; who: string }[] {
    const out: { k: string; v: string; who: string }[] = [],
      name = (id: string) => `car ${car(f, id).no} · ${car(f, id).name}`;
    const most = placed(f).reduce<{ id: string; n: number } | null>((a, r) => (wins(f, r.entryId) > (a?.n || 0) ? { id: r.entryId, n: wins(f, r.entryId) } : a), null); // prettier-ignore
    if (most) out.push({ k: 'Most stage wins', v: String(most.n), who: name(most.id) });
    const fights = f.classes.flatMap(c => { const [a, b] = (f.standings.classes[c.id] || []).filter(r => r.pos !== null && !r.block); return a && b && b.gapUs !== null ? [{ c, a, b }] : []; }).sort((x, y) => x.b.gapUs! - y.b.gapUs!); // prettier-ignore
    if (fights.length) out.push({ k: 'Closest class fight', v: gap(f, fights[0].b.gapUs), who: `${fights[0].c.name}: ${car(f, fights[0].a.entryId).name} and ${car(f, fights[0].b.entryId).name}` }); // prettier-ignore
    const s = story(f);
    if (s.after.length > 1) out.push({ k: 'Changes of the lead', v: String(s.changes), who: s.changes ? `last taken by ${car(f, s.after[s.after.length - 1].leader).name}` : `${car(f, s.after[0].leader).name} led from the first stage` }); // prettier-ignore
    const mt = Object.values(f.cells)
      .flat()
      .filter(c => c.status === 'MT').length;
    out.push({ k: 'Max times', v: String(mt), who: mt ? 'the clock ran out' : 'every run came home in time' });
    return out;
  }

  // ---- the pages ----
  const page = (title: string, sub: string, body: string) => `<h3>${title}<small>${sub}</small></h3>${body}`;
  const empty = (t: string) => `<p class="rov-none">${t}</p>`;
  const PAGE: Record<string, (f: Frame, rows: number) => string> = {
    result(f, rows) {
      const list = placed(f).slice(0, rows);
      if (!list.length) return page('Result', '', empty(none(f)));
      return page('Result', `total time over ${f.stages.length} stages · stage wins in purple`, `<div class="rov-list" style="--rows:${list.length}">${list.map((r, i) => { const c = car(f, r.entryId), cells = f.cells[r.entryId] || [], at = cells.reduce((b, x, n) => (x.us !== null && (b < 0 || x.us - (f.stages[n].best?.us ?? x.us) < cells[b].us! - (f.stages[b].best?.us ?? cells[b].us!)) ? n : b), -1), n = wins(f, r.entryId); const off = at < 0 ? 0 : cells[at].us! - (f.stages[at].best?.us ?? cells[at].us!); return `<div class="rov-row p${r.pos}"><b class="rov-p">${esc(r.label)}</b><i style="background:${hex(classOf(f, r.entryId)?.colour)}"></i><span class="rov-n"><b>${esc(c.name)}</b><small>${esc([c.car, classOf(f, r.entryId)?.name].filter(Boolean).join(' · '))}</small></span><span class="rov-v"><b>${i ? gap(f, r.gapUs) : total(f, r.totalUs)}</b><small>${i ? 'gap' : 'total'}</small></span><span class="rov-v win"><b>${n || '–'}</b><small>stage wins</small></span><span class="rov-v"><b>${at < 0 ? '–' : `S${f.stages[at].stage} ${T(f, cells[at].us)}`}</b><small>best stage${at < 0 ? '' : off ? ` · ${gap(f, off)}` : ' · win'}</small></span></div>`; }).join('')}</div>`); // prettier-ignore
    },
    classes(f) {
      const list = f.classes.filter(c => (f.standings.classes[c.id] || []).some(r => r.pos !== null)).slice(0, 4);
      if (!list.length) return page('Class winners', '', empty(none(f)));
      const P = new Map(f.standings.overall.map(r => [r.entryId, r.label]));
      return page('Class winners', 'the first three of every class, gap to the class winner', `<div class="rov-classes">${list.map(c => `<section style="--cc:${hex(c.colour)}"><h4>${esc(c.name)}<small>${c.cars} ${c.cars === 1 ? 'car' : 'cars'}</small></h4>${f.standings.classes[c.id].filter(r => r.pos !== null).slice(0, 3).map((r, i) => `<div class="rov-cr p${i + 1}"><b class="rov-p">${esc(r.label)}</b><span class="rov-n"><b>${esc(car(f, r.entryId).name)}</b><small>${esc(car(f, r.entryId).car)} · car ${car(f, r.entryId).no} · P${esc(P.get(r.entryId))} overall</small></span><strong>${i ? r.progress || gap(f, r.gapUs) : total(f, r.totalUs)}</strong></div>`).join('')}</section>`).join('')}</div>`); // prettier-ignore
    },
    stages(f) {
      const second = (n: number, not: string) => Object.entries(f.cells).filter(([id, c]) => id !== not && c[n]?.us != null).reduce<number | null>((a, [, c]) => (a === null || c[n].us! < a ? c[n].us! : a), null); // prettier-ignore
      return page('Stage wins', 'the fastest time of the event on every stage', `<div class="rov-list" style="--rows:${Math.max(5, f.stages.length)}">${f.stages.map((s, i) => { const b = s.best, next = b ? second(i, b.entryId) : null; return `<div class="rov-row"><b class="rov-p" style="background:${hex(s.colour)};color:#0b0e12">${s.stage}</b><i style="background:${b ? hex(classOf(f, b.entryId)?.colour) : 'none'}"></i><span class="rov-n"><b>${b ? esc(car(f, b.entryId).name) : '–'}</b><small>${esc(s.name)}${b ? ` · ${esc(car(f, b.entryId).car)}` : ''}</small></span><span class="rov-v win"><b>${T(f, b?.us)}</b><small>stage best</small></span><span class="rov-v"><b>${b && next !== null ? gap(f, next - b.us) : '–'}</b><small>to the second</small></span><span class="rov-v"><b>${s.record ? T(f, s.record.us) : '–'}</b><small>stage record</small></span></div>`; }).join('')}</div>`); // prettier-ignore
    },
    story(f) {
      const s = story(f);
      if (s.after.length < 2) return page('Rally story', '', empty('The story starts after two stages.'));
      const W = 860,
        H = 400,
        most = Math.max(1, ...s.after.flatMap(a => s.ids.map(id => a.gaps[id] || 0))),
        x = (i: number) => 40 + (i * (W - 260)) / (s.after.length - 1),
        y = (us: number) => 24 + (us / most) * (H - 70);
      // (names at the right that would touch are moved apart)
      const ends = s.ids.map(id => ({ id, y: y(s.after[s.after.length - 1].gaps[id] || 0) })).sort((a, b) => a.y - b.y);
      ends.forEach((e, i) => i && e.y < ends[i - 1].y + 24 && (e.y = ends[i - 1].y + 24));
      const DASH = ['', '10 5', '3 5', '14 4 3 4', '1 6', '20 6'];
      const line = (id: string, n: number) => `<polyline points="${s.after.flatMap((a, i) => (a.gaps[id] === undefined ? [] : [`${x(i).toFixed(1)},${y(a.gaps[id]).toFixed(1)}`])).join(' ')}" fill="none" stroke="${hex(classOf(f, id)?.colour)}" stroke-width="4" stroke-linejoin="round" stroke-dasharray="${DASH[n % DASH.length]}"/>`; // prettier-ignore
      const chart = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="The gap to the leader after every stage">${s.after.map((_a, i) => `<line x1="${x(i)}" x2="${x(i)}" y1="14" y2="${H - 36}" class="rov-grid"/><text x="${x(i)}" y="${H - 12}" text-anchor="middle">S${f.stages[i].stage}</text>`).join('')}${s.ids.map(line).join('')}${ends.map(e => `<text x="${W - 206}" y="${e.y + 6}" class="rov-end">${esc(car(f, e.id).name)}</text>`).join('')}</svg>`; // prettier-ignore
      return page('Rally story', 'the gap to the leader after every stage', `<div class="rov-story"><figure>${chart}</figure><dl>${facts(f).map(x => `<div><dt>${esc(x.k)}</dt><dd><b>${esc(x.v)}</b><small>${esc(x.who)}</small></dd></div>`).join('')}</dl></div>`); // prettier-ignore
    },
    awards(f) {
      const list = f.awards.filter(a => a.winners.length).slice(0, 6);
      if (!list.length) return page('Awards', '', empty('This rally has no side awards.'));
      return page('Awards', 'beside the overall and class results', `<div class="rov-list" style="--rows:${Math.max(5, list.length)}">${list.map(a => { const w = a.winners[0], c = car(f, w.entryId); return `<div class="rov-row"><b class="rov-p">${c.no}</b><i style="background:${hex(classOf(f, w.entryId)?.colour)}"></i><span class="rov-n"><b>${esc(c.name)}</b><small>${esc([c.car, a.winners.length > 1 ? `shared by ${a.winners.length}` : ''].filter(Boolean).join(' · '))}</small></span><span class="rov-v wide"><b>${w.count !== null ? w.count : w.stage !== null ? T(f, w.us) : total(f, w.us)}</b><small>${esc(a.label)}</small></span></div>`; }).join('')}</div>`); // prettier-ignore
    },
    matrix(f, rows) {
      const list = f.standings.overall.slice(0, Math.max(rows, 10));
      return page('Matrix', `${f.event.runs} of ${f.event.runsOf} runs`, `<table class="rov-mx"><tr><th></th><th></th>${f.stages.map(s => `<th style="--lc:${hex(s.colour)}">${s.stage} ${esc(s.name)}</th>`).join('')}<th>Total</th></tr>${list.map(r => `<tr><td>${esc(r.label)}</td><td><b>${car(f, r.entryId).no}</b> ${esc(car(f, r.entryId).name)}</td>${f.stages.map((_s, i) => { const c = f.cells[r.entryId]?.[i]; return `<td class="${c?.win ? 'win' : c?.status === 'MT' ? 'mt' : ''}">${!c?.status ? '·' : c.us === null ? c.status : T(f, c.us)}</td>`; }).join('')}<td><b>${r.done ? total(f, r.totalUs) : '–'}</b></td></tr>`).join('')}</table>`); // prettier-ignore
    },
    next(f) {
      const m = f.slot?.moves || [];
      if (!m.length) return page('Next groups', '', empty('There is no next slot.'));
      return page('Next groups', `slot ${f.slot!.n + 1} of ${f.slot!.of}`, `<div class="rov-list" style="--rows:${Math.max(5, m.length)}">${m.map(x => { const s = f.stages.find(k => k.stage === x.stage), first = Object.values(f.cars).filter(c => c.group === x.group).length; return `<div class="rov-row"><b class="rov-p">${esc(x.group)}</b><i style="background:${hex(s?.colour)}"></i><span class="rov-n"><b>Stage ${x.stage} · ${esc(s?.name)}</b><small>${first} cars</small></span></div>`; }).join('')}</div>`); // prettier-ignore
    }
  };
  const nameOf = (v: string) => VIEWS.find(x => x[0] === v)?.[1] || v;
  /** which page a hall screen shows at a moment: they take turns */
  const turn = (views: string[], sec: number, nowUs: number) =>
    views[Math.floor(nowUs / 1000000 / Math.max(1, sec)) % Math.max(1, views.length)] || 'result';

  /** the whole screen. o.actions: the bar of the Hall Control window ([key, words, look]); without it there is no bar */
  function html(
    f: Frame,
    o: {
      view?: string;
      views?: string[];
      look?: string;
      actions?: [string, string, string?][];
      saved?: string;
      rows?: number;
      stamp?: boolean;
    } = {}
  ): string {
    // prettier-ignore
    const top = placed(f),
      a = top[0],
      b = top[1],
      done = f.event.state === 'final' || (f.event.runs === f.event.runsOf && f.event.runs > 0),
      final = f.event.stamp === 'final',
      view = PAGE[o.view || ''] ? o.view! : 'result',
      chip = (k: string, v: string, tone = '') => `<span class="rov-chip ${tone}"><small>${k}</small><b>${v}</b></span>`;
    const said = !a ? (Fs.ofFrame(f) && f.event.runs ? 'The first stage' : 'No results yet') : done ? (b?.gapUs ? `${esc(car(f, a.entryId).name)} <em>wins by ${T(f, b.gapUs)}</em>` : `${esc(car(f, a.entryId).name)} <em>wins</em>`) : `${esc(car(f, a.entryId).name)} <em>leads${b?.gapUs ? ` by ${T(f, b.gapUs)}` : ''}</em>`; // prettier-ignore
    const n = a ? wins(f, a.entryId) : 0,
      stamp = o.stamp !== false && !f.event.hideStamp;
    // the title takes the room beside the figures: a letter of this type is 0.38 of its size wide
    const letters = said.replace(/<[^>]*>/g, '').replace(/&[^;]+;/g, 'x').length,
      size = Math.max(2.4, Math.min(5.6, (a && stamp && !final ? 50 : 55) / (letters * 0.38)));
    const hero = `<header class="rov-hero" style="--cc:${hex(a && classOf(f, a.entryId)?.colour)}"><div><span class="rov-k">${esc(f.event.name)} · ${done ? 'rally finished' : f.event.after ? `after stage ${f.event.after}` : 'under way'} · ${f.stages.length} stages · ${Object.keys(f.cars).length} cars</span><h2 style="font-size:${size.toFixed(2)}em">${said}</h2></div><div class="rov-chips">${a ? chip('Stage wins', String(n), 'win') + chip('Total', total(f, a.totalUs)) : ''}${stamp ? chip('Results', final ? 'Final' : 'Provisional', final ? 'ok' : 'prov') : ''}</div></header>`; // prettier-ignore
    const bar = o.actions ? `<footer class="rov-bar">${o.actions.map(([k, t, look]) => `<button type="button" class="btn ${look || ''}" data-rov="${esc(k)}">${esc(t)}</button>`).join('')}${o.saved ? `<span class="rov-saved">${esc(o.saved)}</span>` : ''}<span class="rov-tabs" role="group" aria-label="What is shown">${(o.views || ids).map(v => `<button type="button" data-rov-view="${v}" aria-pressed="${v === view}">${nameOf(v)}</button>`).join('')}</span></footer>` : ''; // prettier-ignore
    return `<div class="rov rov-${LOOKS.includes(o.look || '') ? o.look : 'classic'}"><div class="rov-in">${hero}<main class="rov-page rov-v-${view}">${PAGE[view](f, o.rows || 6)}</main>${bar}</div></div>`;
  }

  // ---- in the Hall Control window ----
  let open: HTMLElement | null = null;
  const close = () => {
    open?.remove();
    open = null;
    root.document?.documentElement.classList.remove('rov-on');
  };
  /** shows the screen over the window until it is put away; act(key) hears the buttons ('back' closes it) */
  function show(o: {
    frame: () => Frame | null;
    actions: [string, string, string?][];
    act: (key: string) => void;
    saved?: string;
    settings?: unknown;
  }): HTMLElement | null {
    // prettier-ignore
    const doc = root.document as Document,
      s = clean(o.settings),
      box = doc.createElement('div');
    let view = s.views[0];
    const draw = () => {
      const f = o.frame();
      if (f) box.innerHTML = html(f, { view, views: s.views, look: s.look, actions: o.actions, saved: o.saved });
    };
    close();
    box.className = 'rov-over';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'Rally finished');
    box.tabIndex = -1;
    box.onclick = ev => {
      const b = (ev.target as Element).closest('button') as HTMLElement | null;
      if (!b) return;
      if (b.dataset.rovView) {
        view = b.dataset.rovView;
        draw();
        (box.querySelector(`[data-rov-view="${view}"]`) as HTMLElement | null)?.focus();
      } else if (b.dataset.rov === 'back') close();
      else if (b.dataset.rov) o.act(b.dataset.rov);
    };
    box.onkeydown = ev => {
      if (ev.key !== 'Escape') return;
      ev.stopPropagation();
      close();
    };
    draw();
    doc.body.append(box);
    doc.documentElement.classList.add('rov-on');
    box.focus();
    return (open = box);
  }

  // ---- Customization: the results screens ----
  const NAMES: Record<string, string> = { classic: 'Classic', grandprix: 'Grand Prix TV', endurance: 'Endurance', heritage: 'Heritage', nightrace: 'Night Race', stageboard: 'Stage Board' }; // prettier-ignore
  let shown = 'classes';
  /** the page of Customization: the look, the pages and their time, the stamp, with the real screen as preview */
  function settingsPage(
    box: HTMLElement,
    settings: Record<string, unknown>,
    save: (patch: Record<string, unknown>) => Promise<unknown>,
    sample: Frame
  ) {
    const s = clean(settings.rallyOver),
      stamp = settings.rallyStamp !== 'off';
    if (!s.views.includes(shown)) shown = s.views[0];
    box.innerHTML = `<div class="rov-set"><div class="rov-form">
      <label class="field"><span>Look</span><select data-rov-look>${LOOKS.map(l => `<option value="${l}"${l === s.look ? ' selected' : ''}>${NAMES[l]}</option>`).join('')}</select></label>
      <fieldset class="field"><legend>Pages</legend>${VIEWS.map(([k, t]) => `<label class="inline"><input type="checkbox" data-rov-page="${k}"${s.views.includes(k) ? ' checked' : ''}> ${t}${k === 'matrix' || k === 'next' ? ' <small class="muted">between groups</small>' : ''}</label>`).join('')}</fieldset>
      <label class="field"><span>On a hall screen each page stays for (seconds)</span><input type="number" min="5" max="60" data-rov-sec value="${s.sec}"></label>
      <label class="inline"><input type="checkbox" data-rov-stamp${stamp ? ' checked' : ''}> Provisional or Final stamp on every screen with results</label>
      <p class="muted">The Hall Control window shows these pages when the results are final. For a hall screen, place the Results Wall widget on a layout.</p></div>
      <div class="rov-prev" inert>${html(stamp ? sample : { ...sample, event: { ...sample.event, hideStamp: true } }, {
        view: shown,
        views: s.views,
        look: s.look,
        actions: [
          ['close', 'Close the event', 'primary'],
          ['back', 'Back to Hall Control']
        ]
      })}</div>
      <div class="lt-seg" role="group" aria-label="Page in the preview">${s.views.map(v => `<button type="button" data-rov-show="${v}" aria-pressed="${v === shown}"${v === shown ? ' class="on"' : ''}>${nameOf(v)}</button>`).join('')}</div></div>`;
    const again = () => box.isConnected && settingsPage(box, settings, save, sample);
    const put = async (patch: Record<string, unknown>) => {
      Object.assign(settings, patch);
      await save(patch);
      again();
    };
    box.onclick = ev => {
      const b = (ev.target as Element).closest('[data-rov-show]') as HTMLElement | null;
      if (!b) return;
      shown = b.dataset.rovShow!;
      again();
    };
    box.onchange = ev => {
      const t = ev.target as HTMLInputElement;
      if ('rovStamp' in t.dataset) return void put({ rallyStamp: t.checked ? '' : 'off' });
      const next = { ...s, views: ids.filter(v => (box.querySelector(`[data-rov-page="${v}"]`) as HTMLInputElement).checked), sec: Number((box.querySelector('[data-rov-sec]') as HTMLInputElement).value), look: (box.querySelector('[data-rov-look]') as HTMLSelectElement).value }; // prettier-ignore
      void put({ rallyOver: clean(next) });
    };
  }

  const api = { VIEWS, LOOKS, clean, story, facts, turn, html, show, close, isOpen: () => !!open, settingsPage };
  root.RallyOver = api;
  if (node) module!.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallyOver: typeof RallyOverLib;
