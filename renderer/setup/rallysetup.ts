// Rally Setup (SlotForge Rally): the tab with Events, Rulebooks, Classes and Championships, and beside an open rally its own pages. This file holds which page
// is shown, reads the lists, draws the page and hands the presses to the part they belong to. It also gives Results the championship of a rally.
const RallySetupLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const T = HallText,
    K = SetupKit,
    Rec = RallyRecords;
  type Row = Record<string, any>; // any: a record of the database
  type Lists = Record<string, Row[]>;
  type EventPage = 'dashboard' | 'entries' | 'checkin' | 'groups' | 'parc';
  const PAGES: [string, string, string][] = [
    ['rallies', 'Events', 'flag'],
    ['rulebooks', 'Rulebooks', 'rules'],
    ['classes', 'Classes', 'layers'],
    ['championships', 'Championships', 'championship']
  ];
  const LISTS = ['events', 'rulebooks', 'raceclasses', 'championships', 'tracks', 'drivers', 'slotcars', 'teams'];
  const LOOK_MS = 400;
  /** the pages of this tab (the race systems of before are drawn by editor.ts until they go) */
  const has = (sub: unknown) => PAGES.some(p => p[0] === sub);

  let box: HTMLElement | null = null,
    lists: Lists = {},
    seq = 0,
    timer: any = null, // any: the id of setInterval
    drawn = '',
    eventId = '', // the rally that is open here
    eventPage: EventPage | '' = '',
    champId = '',
    table = 'overall',
    busy = false;
  const find = { text: '', only: '' };
  const stored = () => typeof HallControl !== 'undefined' && HallControl.store().kind === 'app';
  async function read(): Promise<Lists> {
    const got = await Promise.all(LISTS.map(e => api.list(e as SF.Entity)));
    return (lists = Object.fromEntries(LISTS.map((e, i) => [e, got[i] as Row[]])));
  }
  const shown = () => !!box && box.isConnected;

  // ---- going somewhere ----
  /** what other pages call: a page of this tab, or a rally on one of its pages */
  async function open(o: { sub?: string; eventId?: string; page?: EventPage; champId?: string } = {}) {
    state.tab = 'setup';
    state.setupSub = o.sub || 'rallies';
    eventId = o.eventId || (o.sub ? '' : eventId);
    eventPage = o.eventId ? o.page || 'dashboard' : '';
    champId = o.champId || '';
    await render();
    window.scrollTo(0, 0);
  }
  const go = (sub: string, more: Partial<{ eventPage: EventPage | ''; champId: string }> = {}) => {
    if (state.setupSub !== sub) Object.assign(find, { text: '', only: '' }); // (a rally that is opened and closed keeps what was chosen in the list)
    state.setupSub = sub;
    eventPage = more.eventPage ?? '';
    champId = more.champId ?? '';
    return draw(true);
  };

  // ---- the page ----
  async function renderPage(el: HTMLElement) {
    const mine = ++seq;
    document.body.classList.add('rq-on');
    box = document.createElement('div');
    box.className = 'rh rq ru';
    box.innerHTML = '<nav class="rq-rail" data-at="rail" aria-label="Rally Setup"></nav><main class="rq-main" data-at="main"></main>';
    el.replaceChildren(box);
    K.wire(box, { set, act });
    box.addEventListener('input', (ev: Event) => {
      const f = ev.target as HTMLInputElement;
      if (f.dataset?.find === undefined) return;
      const at = f.selectionStart;
      if (eventPage) EventUI.view.find = f.value;
      else find.text = f.value;
      void draw().then(() => {
        const back = box?.querySelector('[data-find]') as HTMLInputElement | null;
        back?.focus({ preventScroll: true });
        back?.setSelectionRange(at, at);
      });
    });
    box.addEventListener('change', (ev: Event) => {
      const f = ev.target as HTMLSelectElement;
      if (f.dataset?.move !== undefined && f.value) void run(() => EventUI.move(f.dataset.move!, f.value));
    });
    EventUI.drags(box, () => draw());
    clearInterval(timer);
    timer = setInterval(look, LOOK_MS);
    if (mine === seq) await draw(true);
  }
  const at = (n: string) => box!.querySelector(`[data-at="${n}"]`) as HTMLElement;
  // a rally that runs changes under the page: drawn again, unless somebody is busy with a control on it
  function look() {
    if (!shown() || !eventPage) return;
    if (busy || document.querySelector('dialog[open]') || box!.classList.contains('ru-dragging')) return;
    const f = document.activeElement;
    if (f && box!.contains(f) && f.matches('input,select')) return;
    if (EventUI.key() !== drawn) void draw();
  }
  function rail(): string {
    const e = eventPage ? EventDesk.session()?.hall.event() : null,
      count: Record<string, number> = { rallies: lists.events.length, rulebooks: lists.rulebooks.filter(r => !Rec.isDefault(r)).length + 1, classes: lists.raceclasses.length, championships: lists.championships.length }; // prettier-ignore
    const item = (act: string, id: string, icon: string, label: string, n: string | number, on: boolean) => `<button type="button" data-do="${act}" data-id="${id}"${on ? ' aria-current="page"' : ''}>${T.ico(icon)}<span>${T.esc(label)}</span>${n !== '' ? `<em class="rq-num">${T.esc(n)}</em>` : ''}</button>`; // prettier-ignore
    const results = e && (e.state === 'running' || e.state === 'provisional' || e.state === 'final');
    return `<p class="ru-rt">Rally Setup</p>${PAGES.map(([id, label, icon]) => item('sub', id, icon, label, count[id], !eventPage && state.setupSub === id)).join('')}${e ? `<div class="rq-rl">${T.esc(e.name)}</div>${EventUI.PAGES.map(([id, label, icon]) => item('page', id, icon, label, EventUI.railCount(id), eventPage === id)).join('')}${results ? `<div class="rq-rl">Results</div>${item('result-page', 'standings', 'lines', 'Standings', '', false)}${item('result-page', 'matrix', 'database', 'Stage matrix', '', false)}${item('result-page', 'check', 'lock', 'Final check and lock…', '', false)}` : ''}` : ''}`; // prettier-ignore
  }
  async function draw(fresh = false): Promise<void> {
    if (!shown()) return;
    const mine = ++seq;
    if (fresh || !lists.events) await read();
    if (mine !== seq || !shown()) return;
    if (!stored()) {
      K.redraw(at('main'), K.empty('database', 'This needs the standard database', 'Rallies cannot be kept in the old one-file database that the app opened. Make a backup under App Settings, Backups and storage. A new installation starts with the right database and can restore that backup.')); // prettier-ignore
      return;
    }
    let html = '';
    if (state.setupSub !== 'rallies') eventPage = '';
    if (eventPage && !(await EventUI.open(eventId, eventPage, lists))) eventPage = '';
    if (mine !== seq || !shown()) return;
    const sub = state.setupSub as string;
    if (eventPage) {
      drawn = EventUI.key();
      html = EventUI.html();
    } else {
      if (!HallControl.active() || EventDesk.inHall()) await EventDesk.drop();
      html = sub === 'rulebooks' ? books() : sub === 'championships' ? await champs() : sub === 'classes' ? '' : await rallies();
    }
    if (mine !== seq || !shown()) return;
    K.redraw(at('rail'), rail());
    if (sub === 'classes' && !eventPage) {
      if (!at('main').querySelector('[data-classes]')) {
        at('main').innerHTML = `${K.head('Classes', 'rallyclasses')}${K.note('layers', 'A class is a kind of car: which cars may be in it is asked of the car itself.', 'Year, scale, brand or your own tag. A car outside its class is told at the entry, or stopped, by the rulebook.')}<div data-classes></div>`; // prettier-ignore
        await mountManager(at('main').querySelector('[data-classes]'), 'raceclasses');
      }
      return;
    }
    K.redraw(at('main'), html);
  }
  async function rallies(): Promise<string> {
    const rows = ((await api.rallyEvents({ context: 'event' })) as SF.RallyEventRow[]) || [],
      by = new Map(rows.map(r => [r.eventId, r])),
      hall = HallControl.active() ? HallControl.session()!.hall.event() : null,
      today = EventWizard.dayOf(Date.now());
    const cards = lists.events
      .map(r => {
        const e = hall && hall.id === r.id ? hall : Rec.eventOf(r, lists).event,
          s = by.get(r.id)?.summary,
          champ = lists.championships.find(c => c.id === e.championship?.id),
          on = e.entries.filter(x => x.checkIn !== 'wd');
        return { id: String(r.id), name: e.name, date: e.date, state: e.state, today: e.date === today, series: champ ? `${champ.name} · round ${e.championship!.round}` : '', venue: String(r.venue || ''), stages: e.stages, cars: on.length, drivers: new Set(on.map(x => x.driverId)).size, runs: s?.runsDone || 0, leader: ['provisional', 'final'].includes(e.state) ? s?.leader?.driverName || '' : '', open: hall?.id === r.id }; // prettier-ignore
      })
      .sort((a, b) => (a.open !== b.open ? (a.open ? -1 : 1) : b.date.localeCompare(a.date)));
    return EventPages.list(cards, { find: find.text, only: find.only }, today.slice(0, 4));
  }

  // ---- rulebooks ----
  const used = (): Record<string, string[]> => {
    const out: Record<string, string[]> = {},
      put = (id: unknown, name: unknown) => {
        const k = lists.rulebooks.some(b => b.id === id && !Rec.isDefault(b)) ? String(id) : Rec.DEFAULT_ID;
        (out[k] ||= []).push(String(name));
      };
    for (const e of lists.events) if (e.state !== 'final') put(e.rulebookId, e.name);
    for (const c of lists.championships) put(c.rulebook, c.name);
    return out;
  };
  const own = () => lists.rulebooks.filter(r => !Rec.isDefault(r)).sort((a, b) => String(a.name).localeCompare(String(b.name)));
  function books(): string {
    const f = find.text.trim().toLowerCase(),
      all = [Rec.DEFAULT_RECORD() as Row, ...own()],
      list = all.filter(b => String(b.name).toLowerCase().includes(f));
    return `${K.head('Rulebooks', 'rulebooks')}${K.note('rules', 'A rulebook says how a rally is run and who wins it.', 'Every rally follows one. The Default rulebook is built in; copy it to make your own, and change only what your club does differently.', 'A rally that has started keeps the rules it started with.')}<div class="ru-bar">${K.btn('book-new', 'New rulebook', { cls: 'primary', icon: 'plus' })}${K.btn('book-game', 'New Rally game night', { cls: '', icon: 'dice', title: GameSection.PRESET.about })}<span class="rq-hint">Starts as a copy of the Default rulebook.</span><span class="rq-r">${K.btn('book-import', 'Import a rulebook…', { cls: '' })}<label class="rq-find">${T.ico('search', 14)}<input type="search" data-find placeholder="Search rulebooks" aria-label="Search rulebooks" value="${T.esc(find.text)}"></label></span></div>${list.length ? RulebookUI.cards(list, used()) : K.empty('search', 'No rulebook found', 'Try another word.')}`; // prettier-ignore
  }
  const freeName = (name: string) => {
    let n = 1,
      out = name;
    while (own().some(b => b.name === out)) out = `${name} ${++n}`;
    return out;
  };
  const book = (id: string) => own().find(b => b.id === id) || null;
  const valuesOf = (b: Row | null) => ({ ...Rec.flat(RallyRulebook.DEFAULT), ...Rec.flat(Rec.rulebookOf(b)) });
  async function newBook(from: Row | null, name: string, edit = true) {
    const { id: _id, builtin: _b, ...rec } = Rec.rulebookRecord(Rec.rulebookOf(from), freeName(name)) as Row,
      row = (await api.add('rulebooks' as SF.Entity, rec as any)) as Row; // any: a record of the database
    await draw(true);
    if (edit) await editBook(row.id);
  }
  async function editBook(id: string) {
    const b = book(id),
      name = b ? String(b.name) : 'Default rulebook',
      who = used()[b ? id : Rec.DEFAULT_ID] || [];
    await RulebookUI.edit({
      eyebrow: b ? `Rulebook · your copy${who.length ? ` · used by ${T.plural(who.length, 'event')}` : ''}` : 'Rulebook · built in',
      title: name,
      values: valuesOf(b),
      refs: EventForms.refsOf(lists),
      usedBy: who,
      champ: lists.championships.some(c => (book(String(c.rulebook || '')) ? c.rulebook : Rec.DEFAULT_ID) === (b ? id : Rec.DEFAULT_ID)),
      readOnly: !b,
      foot: b ? (who.length ? `Used by ${who[0]}${who.length > 1 ? ` and ${who.length - 1} more` : ''}: rallies that have not started follow it.` : '') : 'The Default rulebook cannot be changed. Make a copy of it.', // prettier-ignore
      copy: () => newBook(b, `${name} (copy)`),
      save: async values => {
        const { rulebook } = RallyRulebook.clean(values),
          { id: _id, ...rec } = Rec.rulebookRecord({ ...rulebook, name }, name) as Row;
        await api.update('rulebooks' as SF.Entity, id, rec as any); // any: a record of the database
      }
    });
    await draw(true);
  }

  // ---- championships ----
  const input = async (id: string) => {
    const h = HallControl.active() ? HallControl.session()!.hall : null;
    if (h && h.event().id === id) return { event: h.event(), rulebook: h.rulebook(), runs: h.runs() };
    return (await api.rallyStandingsInput(id)) as { event: SF.RallyEvent; rulebook: unknown; runs: SF.RallyRunRecord[] } | null;
  };
  async function champs(): Promise<string> {
    const c = champId && lists.championships.find(x => x.id === champId);
    if (!c) return RallySeason.list(lists.championships, lists);
    return RallySeason.detail(c, await RallySeason.season(c, lists, input), lists, table);
  }
  // Results asks for the season a rally belongs to; it adds the rally itself, with what is on its screen
  async function championshipOf(event: SF.RallyEvent) {
    if (!event.championship || !stored()) return null;
    const l = await read(),
      rec = l.championships.find(c => c.id === event.championship!.id);
    return rec ? RallySeason.season(rec, l, input, event.id) : null;
  }

  // ---- presses ----
  async function run(f: () => unknown) {
    busy = true;
    try {
      await f();
    } catch (e) {
      await Dialog.alert((e as Error).message || String(e));
    } finally {
      busy = false;
      await draw();
    }
  }
  function set(name: string, value: unknown): unknown {
    if (name === 'view.table') {
      table = String(value);
      return draw();
    }
    return eventPage ? run(() => EventUI.set(name, value)) : undefined;
  }
  async function start() {
    const id = eventId;
    if (EventCheck.blocked(EventUI.data().lines).length && !EventDesk.inHall() && !EventPages.started(EventDesk.session()!.hall.event()))
      return;
    if (!EventDesk.inHall()) {
      await EventDesk.session()!.saved();
      await EventDesk.drop();
      await HallControl.openStored(id);
    }
    state.tab = 'hall';
    await render();
  }
  async function act(name: string, el: HTMLElement): Promise<unknown> {
    const none = undefined,
      id = el.dataset.id || '';
    switch (name) {
      case 'sub':
        return go(id);
      case 'event':
        eventId = id;
        return go('rallies', { eventPage: 'dashboard' });
      case 'page':
        window.scrollTo(0, 0);
        return go('rallies', { eventPage: id as EventPage });
      case 'only':
        if (eventPage) break;
        find.only = id;
        return draw();
      case 'hall':
        state.tab = 'hall';
        return render();
      case 'home':
        state.tab = 'home';
        return render();
      case 'desk':
      case 'test':
        Object.assign(state, { tab: 'settings', settingsSub: 'hardware', hwSub: name });
        return render();
      case 'start':
      case 'hall-open':
        return start();
      case 'results':
        return RallyResults.open({ eventId: id });
      case 'result-page':
        return RallyResults.open({ eventId, page: id as 'standings' });
      case 'new-event':
      case 'from-event':
      case 'copy-event': {
        const from = name === 'new-event' ? null : name === 'copy-event' ? lists.events.find(r => r.id === id) : await EventUI.pickRally('From which rally?'); // prettier-ignore
        if (name !== 'new-event' && !from) return none;
        const made = await EventWizard.run(lists, from);
        if (!made) return none;
        eventId = made;
        return go('rallies', { eventPage: 'dashboard' });
      }
      case 'basics-of':
        if (await EventUI.basics(lists.events.find(r => r.id === id)!)) await draw(true);
        return none;
      case 'delete-event': {
        const r = lists.events.find(x => x.id === id)!,
          round = lists.championships.find(c => (c.rounds || []).some((x: Row) => x.event === id));
        if (!(await Dialog.confirm(`${r.name}, with its entries and every run, is deleted.${round ? ` It is a round of ${round.name}.` : ''} This cannot be undone.`, { title: 'Delete this rally?', ok: 'Delete', danger: true }))) return none; // prettier-ignore
        await EventDesk.drop();
        await api.remove('events' as SF.Entity, id);
        return draw(true);
      }
      case 'book-new':
        return newBook(null, 'My rulebook');
      case 'book-game':
        return newBook({ id: 'preset', ...GameSection.PRESET.values }, GameSection.PRESET.name);
      case 'edit':
        return editBook(id);
      case 'copy':
        return newBook(book(id), `${book(id)?.name || 'Default rulebook'} (copy)`, false);
      case 'rename': {
        const a = await K.ask({ title: 'Rename the rulebook', ok: 'Rename', start: { name: String(book(id)!.name) }, rows: x => K.row('Name', '', K.input('name', x.name, 'Name', { max: 80 }), { cls: 'ru-wide' }), check: x => (x.name.trim() ? '' : 'Give it a name.') }); // prettier-ignore
        if (a) await api.update('rulebooks' as SF.Entity, id, { name: a.name.trim() } as any); // any: a part of a record
        return draw(true);
      }
      case 'export': {
        const b = book(id) || Rec.DEFAULT_RECORD(),
          r = await api.shareSave(RulebookWords.toFile(b), `${String(b.name).replace(/[\\/:*?"<>|]+/g, ' ')}.json`, 'json');
        return r.saved ? Dialog.alert(`The rulebook is saved: ${r.path}`) : undefined;
      }
      case 'delete': {
        const why = Rec.inUse(lists, 'rulebooks', id);
        if (why) return Dialog.alert(why);
        if (!(await Dialog.confirm(`"${book(id)!.name}" is deleted. This cannot be undone.`, { title: 'Delete this rulebook?', ok: 'Delete', danger: true }))) return none; // prettier-ignore
        await api.remove('rulebooks' as SF.Entity, id);
        return draw(true);
      }
      case 'book-import': {
        const text = await K.openFile('.json');
        if (text === null) return none;
        const r = RulebookWords.fromFile(text);
        if ('error' in r) return Dialog.alert(r.error);
        if (!(await RulebookUI.importPreview(r.record, r.warnings))) return none;
        await api.add('rulebooks' as SF.Entity, { ...r.record, name: freeName(String(r.record.name)) } as any); // any: a record of the database
        return draw(true);
      }
      case 'champ':
        return go('championships', { champId: id });
      case 'champ-list':
        return go('championships');
      case 'champ-new':
      case 'champ-edit': {
        const made = await RallySeason.edit(name === 'champ-new' ? null : lists.championships.find(c => c.id === id)!, lists);
        return made ? go('championships', { champId: made }) : undefined;
      }
      case 'champ-delete':
        if (!(await Dialog.confirm(`"${lists.championships.find(c => c.id === id)!.name}" is deleted. The rallies stay. This cannot be undone.`, { title: 'Delete this championship?', ok: 'Delete', danger: true }))) return none; // prettier-ignore
        await api.remove('championships', id);
        return draw(true);
    }
    return eventPage ? run(() => EventUI.act(name, el)) : undefined;
  }
  /** the wizard for a new rally, from anywhere in the app. from: a rally to copy, or (without an id) what is filled in to begin with */
  async function make(from?: Row | null): Promise<void> {
    await open({ sub: 'rallies' });
    if (!from) return void (await act('new-event', document.createElement('i')));
    const made = await EventWizard.run(lists, from);
    if (made) await open({ eventId: made });
  }
  /** a rally or a rulebook that is opened from somewhere else (Find): on its own page here. null: a new one. False: it is neither */
  function edit(e: string, item?: Row | null): boolean {
    if (e === 'events') void (item ? open({ eventId: String(item.id) }) : make());
    else if (e === 'rulebooks')
      void open({ sub: 'rulebooks' }).then(() => (stored() ? (item ? editBook(String(item.id)) : newBook(null, 'My rulebook')) : undefined)); // prettier-ignore
    else return false;
    return true;
  }
  // another tab is shown
  function hide() {
    if (!box) return;
    seq++;
    clearInterval(timer);
    document.body.classList.remove('rq-on');
    box = null;
    void EventDesk.drop();
  }

  if (typeof RallyResults !== 'undefined') RallyResults.setChampionship(championshipOf);
  const api_ = { PAGES, has, open, make, edit, render: renderPage, hide, championshipOf };
  root.RallySetup = api_;
  return api_;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallySetup: typeof RallySetupLib;
