// The Database pages of the rally, put on the page (SlotForge Rally): the list on the left, the Record Book, the rally results, the championship standings,
// Statistics, the car make logos, and the pages that stand in for a list: the Stage editor, the classes and the record card of a car, a driver or a stage.
// The lists of cars, drivers, teams and stages themselves are the Garage (database/manager.ts), which asks mount() first.
const LibraryPagesLib = (function (root: any) {
  // any: the page's window, which the module hangs its global on
  const L = LibraryLook;
  const { esc, ico } = L;
  type Any = any; // any: a record of the database
  type Book = Awaited<ReturnType<typeof LibraryBook.load>>;
  type Kind = 'drivers' | 'cars' | 'tracks';
  const app = () => (root.api || {}) as Any;

  // ---- the list on the left (database/basics.ts SUBS) ----
  // the number of records behind a name of the list; nothing waits for it
  async function counts(rail: HTMLElement | null) {
    for (const e of ['tracks', 'slotcars', 'drivers', 'teams', 'raceclasses']) {
      const n = await referenceList(e).then((l: Any[]) => l.filter(x => !x.archived && !x.retired).length).catch(() => 0), // prettier-ignore
        b = rail?.isConnected && rail.querySelector?.(`[data-id="${e}"]`);
      if (!b) return;
      b.querySelector('.lib-cnt')?.remove();
      if (n) b.insertAdjacentHTML('beforeend', `<small class="lib-cnt">${n}</small>`);
    }
  }

  // ---- where everybody is ----
  const at: {
    card: { e: string; id: string } | null;
    book: { practice: boolean; only: 'all' | 'tonight'; q: string; at: { stageId: string; variant: string; classId: string } | null };
    rallies: { q: string };
    stats: { kind: Kind; id: string; q: string; variant: string; length: string; sort: { by: string; up: boolean } };
    champ: { id: string; table: string };
    said: string;
  } = { card: null, book: { practice: false, only: 'all', q: '', at: null }, rallies: { q: '' }, stats: { kind: 'drivers', id: '', q: '', variant: '', length: '', sort: { by: 'stageWins', up: false } }, champ: { id: '', table: '' }, said: '' }; // prettier-ignore
  let book: Book | null = null,
    stages: Any[] = [],
    cars: Any[] = [],
    run = 0;

  // the stages with the way each is driven now (what times it can decide the start), and its line of words
  function around(): Parameters<typeof LibraryCards.bestTable>[1] {
    const by = new Map(stages.map(s => [s.id, s.variant]));
    return { stages, classes: state.refs.raceclasses || [], now: id => by.get(id) || '' };
  }
  // (the page answers to the mouse between working things out and drawing them)
  const breath = () => new Promise<void>(r => setTimeout(r));
  async function read() {
    const [b, classes] = await Promise.all([LibraryBook.load(), app().list('raceclasses')]);
    book = b;
    state.refs.raceclasses = classes;
    const list: typeof stages = [];
    for (const r of b.tracks as Any[]) {
      // (the rules of a stage take a moment to work out: not those of forty in one go)
      if (list.length % 10 === 9) await breath();
      list.push(stageOf(r));
    }
    stages = list;
    await breath();
    return b;
  }
  function stageOf(r: Any): (typeof stages)[number] {
    const h = LibraryStages.hardware(r);
    return {
      id: r.id,
      name: r.name,
      variant: h.variant,
      cfg: h.stage,
      colour: L.colourOf(r),
      line: `${L.typeName(h.stage.type)} · ${L.driven(h.stage)}`
    };
  }
  const failed = (b: Book) => (b.message ? `<p class="lib-warn bad" role="alert">${ico('alert', 15)}<span>The results could not be read: ${esc(b.message)}</span></p>` : ''); // prettier-ignore

  // ---- the pages of their own ----
  // (drawn in parts, and only what differs from what is shown: librarydraw.ts)
  const put = (box: HTMLElement, page: string, html: string) => LibraryDraw.put(box, 'page:' + page, html);
  type Page = (box: HTMLElement, mine: () => boolean) => Promise<void>;
  const PAGES: Record<string, Page> = {
    async records(box, mine) {
      const b = await read();
      cars = await referenceList('slotcars');
      if (!mine()) return;
      const v = at.book;
      if (v.practice) await b.want({ practice: true, top: true });
      // (it opens with a history on the page: the first stage)
      if (!v.at && !v.practice) {
        const r = LibraryRecords.matrix(b, around(), v, cars).rows.find(x => x.all);
        if (r) v.at = { stageId: r.stageId, variant: r.variant, classId: r.cells.find(Boolean)?.classId || '' };
      } else if (v.at && !v.at.variant) v.at.variant = around().now(v.at.stageId);
      if (v.at) await b.want({ stageId: v.at.stageId, practice: v.practice });
      if (!mine()) return;
      put(box, 'records', failed(b) + LibraryRecords.page(b, around(), v, cars, at.said));
    },
    async rallies(box, mine) {
      const b = await read();
      if (mine()) put(box, 'rallies', failed(b) + LibraryRecords.archive(b, around(), at.rallies.q));
    },
    async standings(box, mine) {
      const [b, champs, rulebooks, drivers, teams] = await Promise.all([read(), app().list('championships'), app().list('rulebooks'), referenceList('drivers'), referenceList('teams')]); // prettier-ignore
      // (the newest first; a championship of lap races has no rulebook and no rally in it)
      const list = champs
        .filter((c: Any) => c.rulebookId || (c.rounds || []).some((r: Any) => r.event) || (c.given || []).length)
        .reverse();
      if (mine()) put(box, 'standings', failed(b) + LibraryRecords.standings(b, { champs: list, rulebooks, drivers, teams, classes: state.refs.raceclasses || [], ...at.champ })); // prettier-ignore
    },
    async statistics(box, mine) {
      const s = at.stats,
        [b, people] = await Promise.all([read(), s.kind === 'tracks' ? [] : referenceList(s.kind === 'cars' ? 'slotcars' : 'drivers')]);
      if (s.id) await b.want({ [{ drivers: 'driverId', cars: 'carId', tracks: 'stageId' }[s.kind]]: s.id });
      if (!mine()) return;
      put(box, ['statistics', s.kind, s.id].join(':'), failed(b) + (s.id ? LibraryCards.detail(b, around(), s.kind, s.id, people, s.variant, s.length) : LibraryCards.overview(b, around(), s.kind, people, s.sort, s.q))); // prettier-ignore
    },
    async makers(box, mine) {
      const list = await referenceList('slotcars');
      await CarMakers.load(true);
      if (!mine()) return;
      CarMakers.noteCars(list);
      put(box, 'makers', makersHtml(list));
    }
  };
  function makersHtml(list: Any[]): string {
    const names = new Map<string, string>();
    for (const n of [...list.map(c => c.manufacturer), ...CarMakers.rows().map(m => m.name)]) if (CarMakers.key(n) && !names.has(CarMakers.key(n))) names.set(CarMakers.key(n), String(n).trim()); // prettier-ignore
    const card = (n: string) => {
      const logo = CarMakers.logoOf(n),
        k = CarMakers.countOf(n);
      return `<article class="lib-mk"><span class="lib-mkp">${logo ? `<img src="${esc(logo)}" alt="${esc(n)} logo">` : `<i>${esc(n.slice(0, 2).toUpperCase())}</i>`}</span><span><b>${esc(n)}</b><small>${k ? L.plural(k, 'car') : 'No car now'}</small></span><span class="lib-row"><button type="button" class="btn sm" data-logo="${esc(n)}">${logo ? 'Change…' : 'Choose…'}</button>${logo ? `<button type="button" class="btn sm ghost" data-nologo="${esc(n)}">Remove</button>` : ''}</span></article>`; // prettier-ignore
    };
    const all = [...names.values()].sort((a, b) => a.localeCompare(b));
    return `<div class="rh lib">${L.note('garage', 'One logo per car make, shown with every car of that make.', 'The makes come from the Manufacturer of your cars. An SVG, or a PNG with a see-through background, looks best.')}<p class="lib-said" role="status">${esc(at.said)}</p>${all.length ? `<div class="lib-mks">${all.map(card).join('')}</div>` : L.empty('car', 'No car makes yet', 'Fill in the Manufacturer of a car first.')}</div>`; // prettier-ignore
  }
  async function logo(name: string, box: HTMLElement) {
    const file = await new Promise<File | null>(done => {
      const i = document.createElement('input');
      i.type = 'file';
      i.accept = 'image/*';
      i.onchange = () => done(i.files?.[0] || null);
      i.click();
    });
    if (!file) return;
    try {
      await CarMakers.setLogo(name, await CarMakers.readFile(file));
      at.said = `The logo of ${name} is saved.`;
    } catch (e: unknown) {
      at.said = (e as Error).message;
    }
    return draw(box, 'makers');
  }

  // ---- drawing, and what a click does on any of them ----
  const has = (sub: string) => Object.hasOwn(PAGES, sub);
  async function draw(box: HTMLElement, sub: string) {
    // (a PDF that is ready, or a search, after another page was opened: that page is being drawn, and keeps its turn)
    if (!box.isConnected || state.tab !== 'database' || state.sub !== sub) return;
    const n = ++run;
    subRun++; // (a list that is still being read does not paint over this page)
    if (!box.childElementCount) box.innerHTML = '<p class="muted">Loading…</p>';
    wire(box, () => draw(box, sub));
    box.ariaBusy = 'true';
    try {
      await PAGES[sub](box, () => n === run && box.isConnected && state.tab === 'database' && state.sub === sub);
    } finally {
      if (n === run) box.ariaBusy = null;
    }
  }
  let typing: ReturnType<typeof setTimeout> | undefined;
  function wire(box: HTMLElement, again: () => unknown) {
    box.onsubmit = null;
    box.onkeydown = null;
    box.oninput = ev => {
      const t = ev.target as HTMLInputElement;
      if (t.dataset?.find === undefined) return;
      if (state.sub === 'records') at.book.q = t.value;
      else if (state.sub === 'rallies') at.rallies.q = t.value;
      else at.stats.q = t.value;
      clearTimeout(typing);
      typing = setTimeout(async () => {
        const from = t.selectionStart;
        await again();
        const f = box.querySelector<HTMLInputElement>('[data-find]');
        if (f === document.activeElement) return; // (it stayed, with what was typed since)
        f?.focus();
        if (from !== null) f?.setSelectionRange(from, from);
      }, 180);
    };
    box.onchange = ev => {
      const t = ev.target as HTMLSelectElement;
      if (t.dataset?.champ === undefined) return;
      at.champ = { id: t.value, table: '' };
      void again();
    };
    box.onclick = ev => void click(ev as MouseEvent, box, again);
  }
  async function click(ev: MouseEvent, box: HTMLElement, again: () => unknown): Promise<unknown> {
    const b = (ev.target as HTMLElement).closest('button');
    if (!b || b.disabled) return undefined;
    const x = b.dataset;
    if (x.event)
      return RallyResults.open({ eventId: x.event, ...(x.stage ? { page: 'stage' as const, stage: stageNo(x.event, x.stage) } : {}) });
    if (x.card) return go(x.card, { id: x.id });
    if (x.stats) return go('statistics', { kind: x.stats, id: x.id });
    if (x.logo) return logo(x.logo, box);
    if (x.nologo) {
      if (!(await Dialog.confirm(`Take the logo of ${x.nologo} away?`, { ok: 'Remove', danger: true }))) return undefined;
      await CarMakers.setLogo(x.nologo, '');
      at.said = '';
      return again();
    }
    if (x.cell) at.book.at = { stageId: x.cell, variant: x.variant || '', classId: x.class || '' };
    else if (x.only) at.book.only = x.only as 'all';
    else if (x.sort)
      at.stats.sort = { by: x.sort, up: at.stats.sort.by === x.sort ? !at.stats.sort.up : x.sort === 'name' || x.sort === 'gap' || x.sort === 'record' || x.sort === 'avg' }; // prettier-ignore
    else if (x.seg === 'context') at.book = { ...at.book, practice: x.v === 'practice', at: null };
    else if (x.seg === 'kind')
      at.stats = { ...at.stats, kind: x.v as Kind, id: '', q: '', sort: x.v === 'tracks' ? { by: 'runs', up: false } : { by: 'stageWins', up: false } }; // prettier-ignore
    else if (x.seg === 'variant') Object.assign(at.stats, { variant: x.v || '', length: '' });
    else if (x.seg === 'length') at.stats.length = x.v || '';
    else if (x.seg === 'table') at.champ.table = x.v || '';
    else if (x.do === 'stats-back') at.stats.id = '';
    else if (x.do === 'record-book') return go('records', { stageId: x.id });
    else if (x.do === 'champs') {
      state.tab = 'setup';
      state.setupSub = 'championships';
      return render();
    } else if (x.do === 'csv' || x.do === 'pdf') {
      await save(x.do);
      return again();
    } else return undefined;
    at.said = '';
    const key = (['cell', 'only', 'sort', 'seg'] as const).find(k => x[k] !== undefined),
      sel = key && `[data-${key}="${CSS.escape(x[key]!)}"]${x.class !== undefined ? `[data-class="${CSS.escape(x.class)}"]` : ''}${x.v !== undefined ? `[data-v="${CSS.escape(x.v)}"]` : ''}${x.variant ? `[data-variant="${CSS.escape(x.variant)}"]` : ''}`; // prettier-ignore
    await again();
    if (sel) {
      // (far down a long list it comes a few frames later)
      if (!box.querySelector(sel)) await LibraryDraw.rest();
      box.querySelector<HTMLElement>(sel)?.focus({ preventScroll: true });
    }
    return undefined;
  }
  const stageNo = (eventId: string, stageId: string) => book?.digests.find(d => d.event.id === eventId)?.event.stages.find(s => s.id === stageId)?.stage; // prettier-ignore
  // (the same choice of commas or semicolons as on the Results pages)
  function csvStyle(): 'comma' | 'semicolon' {
    return RallyResults.csvStyle();
  }
  async function save(how: string) {
    const day = new Date().toISOString().slice(0, 10),
      name = `${at.book.practice ? 'Practice bests' : 'Record Book'} ${day}`;
    try {
      if (at.book.practice) await book!.want({ practice: true, top: true });
      const r = how === 'pdf' ? await app().exportPdf(LibraryRecords.paper(book!, around(), at.book, cars), name + '.pdf') : await app().shareSave(LibraryRecords.csv(LibraryRecords.csvRows(book!, around(), at.book, cars), csvStyle()), name + '.csv', 'csv'); // prettier-ignore
      at.said = r?.saved ? `Saved: ${r.path}` : '';
    } catch (e: unknown) {
      at.said = 'Not saved: ' + (e as Error).message;
    }
  }

  // ---- the pages that stand in for a list ----
  const CARD = new Set(['tracks', 'slotcars', 'drivers']);
  /** true: this box shows a page of the library now, not the list */
  async function mount(box: HTMLElement, e: string): Promise<boolean> {
    const n = ++run,
      mine = () => n === run && box.isConnected;
    box.oninput = null;
    const list = () => mountManager(box, e);
    if (e === 'raceclasses') {
      const [classes, all] = await Promise.all([app().list('raceclasses'), referenceList('slotcars')]);
      if (!mine()) return true;
      state.refs.raceclasses = classes;
      manager = { box, e, act: null };
      LibraryClasses.mount(box, classes, all, list);
      return true;
    }
    if (e === 'tracks' && LibraryStages.open()) {
      const b = await read();
      if (!mine()) return true;
      manager = { box, e, act: null };
      LibraryStages.mount(box, b, list);
      return true;
    }
    if (at.card?.e !== e) return false;
    return card(box, e, at.card.id, mine);
  }
  const recordOf = async (e: string, id: string) => (app().getRecord && (await app().getRecord(e, id).catch(() => null))) || (await app().list(e)).find((x: Any) => x.id === id) || null; // prettier-ignore
  async function card(box: HTMLElement, e: string, id: string, mine: () => boolean): Promise<boolean> {
    const [b, item] = await Promise.all([read(), recordOf(e, id)]);
    if (!mine()) return true;
    if (!item) {
      at.card = null;
      return false;
    }
    const [custom, , months] = await Promise.all([
      app().customFields(e),
      b.want({ [e === 'slotcars' ? 'carId' : 'driverId']: id }),
      e === 'drivers' ? Promise.resolve(app().rallyProgress?.({ driverId: id })).catch(() => []) : []
    ]);
    state.custom[e] = custom;
    if (!mine()) return true;
    manager = { box, e, act: null };
    const cfg = RallyRulebook.resolve(null).cfg,
      gx = garageContext(e, [item], b),
      s = state.schema[e],
      img = s.image && item[s.image];
    const stageNow: Parameters<typeof LibraryProgress.html>[1] = {
      name: (sid, was) => String(around().stages.find(s => s.id === sid)?.name || was),
      now: around().now
    };
    const look = {
      picture: typeof img === 'string' && img ? `<img src="${esc(img)}" alt="" style="transform:${Widgets.frameTransform(item[s.image + 'Frame'])}">` : Garage.pictureOf(e, item, gx, undefined), // prettier-ignore
      details: detailsOf(e, item),
      junior: e === 'drivers' && RallyRecords.isJunior(item, cfg, new Date().toISOString().slice(0, 10)),
      progress: months?.length ? LibraryProgress.html(months, stageNow) : ''
    };
    box.innerHTML = failed(b) + (e === 'slotcars' ? LibraryCards.carCard : LibraryCards.driverCard)(b, around(), item, look);
    wire(box, () => mountManager(box, e));
    const progress = box.querySelector<HTMLSelectElement>('[data-progress]');
    if (progress)
      progress.onchange = () =>
        (box.querySelector('[data-progress-of]')!.innerHTML = LibraryProgress.body(months!, progress.value, stageNow));
    box.onclick = ev => {
      const what = (ev.target as HTMLElement).closest('button')?.dataset.do;
      if (what === 'close') return ((at.card = null), void mountManager(box, e));
      if (what === 'edit') return void openForm(e, item);
      if (what === 'all') return void openView(e, item);
      void click(ev as MouseEvent, box, () => mountManager(box, e));
    };
    box.onkeydown = ev => {
      if ((ev as KeyboardEvent).key === 'Escape' && !document.querySelector('dialog[open]')) ((at.card = null), void mountManager(box, e));
    };
    return true;
  }
  // every field that is filled in. The factors of the lap race (tyre choice, damage, failures) are rules of the game systems in a rally: not here.
  const NOT = new Set(['tyreCompound', 'damageFactor', 'failureFactor', 'tyreSystem', 'virtualRivalSystem', 'driverType', 'lapsDriven', 'lapsSinceService', 'servicesDone']); // prettier-ignore
  function detailsOf(e: string, item: Any) {
    const s = state.schema[e],
      full = (v: unknown) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length);
    const RALLY = new Set(['raceClass', 'junior', 'number']);
    return [
      ...s.fields
        .filter((f: Any) => !['image', 'gallery', 'rallysetups'].includes(f.type) && !NOT.has(f.key) && f.key !== 'name' && isShown(f, (k: string) => item[k]) && full(item[f.key])) // prettier-ignore
        .map((f: Any) => ({ label: fl(f), html: f.type === 'longtext' ? esc(item[f.key]).replace(/\n/g, '<br>') : cell(f, item[f.key]), rally: f.group === 'rally' || RALLY.has(f.key), wide: f.type === 'longtext' })), // prettier-ignore
      ...(e === 'slotcars' ? RallyRecords.setupsOf(item).map(x => ({ label: 'Setup ' + x.name, html: esc([x.tyres, x.gearing, x.notes].filter(Boolean).join(' · ') || '–'), rally: true, wide: true })) : []), // prettier-ignore
      ...(state.custom[e] || []).filter((f: Any) => full((item.custom || {})[f.id])).map((f: Any) => ({ label: f.label, html: esc(item.custom[f.id]), rally: false })) // prettier-ignore
    ];
  }

  // ---- coming and going ----
  /** a card is opened from a list; a stage has its statistics */
  function show(e: string, id: string, box: HTMLElement) {
    if (e === 'tracks') return go('statistics', { kind: 'tracks', id });
    at.card = { e, id };
    window.scrollTo?.(0, 0);
    return mountManager(box, e);
  }
  /** the editor of a stage or a class on the page of its list; false: there is no such page now (the dialog is used) */
  function edit(e: string, item: Any, preset?: Any): boolean {
    if (preset?.plain || !manager || manager.e !== e || !manager.box?.isConnected) return false;
    if (e === 'tracks') LibraryStages.begin(item || null, preset);
    else LibraryClasses.begin(item || null, preset);
    window.scrollTo?.(0, 0);
    void mountManager(manager.box, e);
    return true;
  }
  /** another page opens one of these: a record card ('slotcars', 'drivers' with id), the Record Book at a stage, statistics of somebody */
  async function go(sub: string, o: { id?: string; kind?: string; stageId?: string; classId?: string; championship?: string } = {}) {
    if (!(await mayLeave())) return;
    leave();
    if (sub === 'statistics' && o.kind) {
      if (at.stats.kind !== o.kind) at.stats.sort = o.kind === 'tracks' ? { by: 'runs', up: false } : { by: 'stageWins', up: false };
      Object.assign(at.stats, {
        kind: o.kind as Kind,
        id: o.id || '',
        q: state.sub === 'statistics' && at.stats.kind === o.kind ? at.stats.q : '',
        variant: '',
        length: ''
      });
    }
    if (sub === 'records' && o.stageId) at.book = { practice: false, only: 'all', q: '', at: { stageId: o.stageId, variant: '', classId: o.classId || '' } }; // prettier-ignore
    if (sub === 'standings' && o.championship) at.champ = { id: o.championship, table: '' };
    if (CARD.has(sub) && o.id) at.card = { e: sub, id: o.id };
    state.tab = 'database';
    state.sub = sub;
    window.scrollTo?.(0, 0);
    return render();
  }
  /** something is open on top of this page of the list: a click on its name goes back to the page itself */
  const deep = (sub: string) => at.card?.e === sub || (sub === 'tracks' && LibraryStages.open()) || (sub === 'statistics' && !!at.stats.id);
  const mayLeave = async () => (await LibraryStages.mayLeave()) && (await LibraryClasses.mayLeave());
  function leave() {
    LibraryStages.close();
    LibraryClasses.close();
    at.card = null;
    at.stats.id = '';
    at.said = '';
  }

  const api = { counts, has, draw, mount, show, edit, go, deep, mayLeave, leave, cards: (e: string) => CARD.has(e) };
  root.LibraryPages = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var LibraryPages: typeof LibraryPagesLib;
