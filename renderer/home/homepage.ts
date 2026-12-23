// Home of SlotForge Rally: the title card, Start the rally across the top, and the cards of homecatalogue.ts under it. This file reads what they need from
// the storage, keeps them up to date while a rally runs in Hall Control (only text that changed is written; a frame only the clocks), and does what the
// buttons say. The words and numbers are those of startcard.ts, homeboards.ts and homefacts.ts.
const HomePageLib = (function (root: any) {
  // any: the page's window, which the module hangs its global on
  type Data = SF.HomeData;
  type Rec = Record<string, any>; // any: a record of the Database
  const T = HallText,
    C = HomeCatalogue;
  const { esc, ico } = T;
  const PICK_KEY = 'sf-home-rally',
    MODE_KEY = 'sf-home-mode',
    PRACTICE_KEY = 'sf-home-practice',
    SOFT_MS = 400,
    NIGHTS = 8;
  const keep = (key: string, value?: string): string => {
    try {
      if (value !== undefined) localStorage.setItem(key, value);
      return localStorage.getItem(key) || '';
    } catch {
      return '';
    }
  };

  /** the rally that is picked on the card ('': none). The live screens with the page "home" name the same one */
  function pick(id: string) {
    keep(PICK_KEY, id);
    tellPick();
  }
  const tellPick = () => typeof api !== 'undefined' && api.homePicked?.(keep(PICK_KEY));

  let page: HTMLElement | null = null,
    data: Data | null = null,
    grid: SF.HomeGrid | null = null,
    drawing = 0, // (a drawing that is overtaken by another one stops)
    frameId = 0,
    lives: [Element, string][] = [],
    slotsKey = '', // the order of the stages on the card, as it was built
    seenScene: SF.HallScene | null = null,
    bestsKey = '', // the results the best times on the page were read after
    lastSecond = -1,
    menu: HTMLElement | null = null,
    rulebooks: Rec[] = [],
    classes: Rec[] = [],
    championships: Rec[] = [],
    tries: SF.RallyRunRow[] = [], // the newest runs of the stage, driver and car that are chosen for practice
    copied: SF.RallyEventRow | null = null;
  const custom = { open: false, sel: 0, typing: false, timer: 0 as unknown as ReturnType<typeof setTimeout> };
  const shown = () => !!page && page.isConnected && state.tab === 'home';
  // (a rally that runs has its own clock: a check can hold it still)
  const wallNow = () => HallControl.session()?.clock.wall() ?? Date.now(),
    today = () => new Date(wallNow()).toLocaleDateString('sv-SE');

  // ---- reading ----
  const safe = <V>(what: string, p: Promise<V>, other: V): Promise<V> => p.catch(e => (console.error(`Home could not read ${what}:`, e), other)); // prettier-ignore
  const list = (e: SF.Entity): Promise<Rec[]> => safe(e, Promise.resolve(api.list(e)) as Promise<Rec[]>, []);
  // what was worked out of a stored rally, until it changes
  const nights = new Map<string, SF.HomeNight | null>(),
    inputs = new Map<string, SF.RallyStandingsInput | null>();
  const keyOf = (e: SF.RallyEventRow) => `${e.eventId}|${e.revision}|${e.updatedAt}`;
  async function inputOf(e: SF.RallyEventRow) {
    const k = keyOf(e);
    if (!inputs.has(k)) inputs.set(k, await safe('a rally', api.rallyStandingsInput(e.eventId), null));
    return inputs.get(k)!;
  }
  async function nightOf(e: SF.RallyEventRow) {
    const k = keyOf(e);
    if (!nights.has(k)) {
      const x = await inputOf(e);
      nights.set(k, x && HomeFacts.night(x));
    }
    return nights.get(k)!;
  }
  // the rally on the card when nothing runs: the one that was picked, else tonight's (the same as in the Record Book), else the nearest; one that is
  // finished is left out, and so is a planned one of long ago
  function choose(events: readonly SF.RallyEventRow[]): SF.RallyEventRow | null {
    const picked = keep(PICK_KEY),
      own = events.find(e => e.eventId === picked);
    if (own) return own;
    const day = (d: string) => Math.round((new Date(d + 'T12:00').getTime() - new Date(today() + 'T12:00').getTime()) / 864e5),
      far = (e: SF.RallyEventRow) => Math.abs(day(e.date) || 0) + (e.summary?.runsDone ? 0 : 0.5) + (day(e.date) < 0 ? 0.25 : 0);
    const left = events.filter(e => e.state !== 'final' && (e.summary?.runsDone || !(day(e.date) < -7))),
      tonight = RallyRecords.tonight(left, today());
    // (one that was never finished is only the nearest when no other is nearer)
    return tonight && Math.abs(day(tonight.date)) < 2
      ? tonight
      : left.sort((a, b) => far(a) - far(b) || RallyRecords.byLastRun(a, b))[0] || null;
  }
  let stored: { key: string; scene: SF.HallScene } | null = null;
  async function sceneOf(eventId: string, key: string): Promise<SF.HallScene | null> {
    if (stored?.key === key) return stored.scene;
    const s = await ResultsBook.openSession(eventId, HallControl.store());
    if (!s) return null;
    stored = { key, scene: s.scene(1) };
    return stored.scene;
  }
  function stateOf(sc: SF.HallScene): SF.HomeRallyState {
    if (HallControl.session()) return 'running';
    if (HallControl.pending()?.eventId === sc.event.id) return 'crashed';
    if (sc.event.state === 'final') return 'finished';
    return sc.view.runsDone || ['running', 'provisional'].includes(sc.event.state) ? 'paused' : 'planned';
  }
  function practiceNow(
    stages: readonly SF.RallyStage[],
    drivers: readonly Rec[],
    cars: readonly Rec[],
    last: SF.RallyRunRow | undefined
  ): SF.HomePractice | null {
    // prettier-ignore
    let old: Partial<SF.HomePractice> = {};
    try {
      old = JSON.parse(keep(PRACTICE_KEY) || '{}') || {};
    } catch {
      /* (what was kept cannot be read: the usual) */
    }
    if (!stages.length) return null;
    const known = (l: readonly { id: string }[], ...ids: (string | undefined)[]) => ids.find(id => id && l.some(x => x.id === id)) || l[0]?.id || '', // prettier-ignore
      n = (v: unknown, min: number, max: number, def: number) => (Number.isFinite(Number(v)) && v !== undefined ? Math.max(min, Math.min(max, Math.round(Number(v)))) : def); // prettier-ignore
    return {
      stageId: known(stages, old.stageId, last?.stageId),
      driverId: known(drivers as { id: string }[], old.driverId, last?.driverId),
      carId: known(cars as { id: string }[], old.carId, last?.carId),
      warmup: n(old.warmup, 0, 10, 5),
      runs: n(old.runs, 1, 50, 1),
      ghost: old.ghost !== false
    };
  }

  // the best times the page shows, and no others (a result of the rally that runs is saved first)
  async function bestsOf(d: Pick<Data, 'mode' | 'scene' | 'practice'>): Promise<SF.RallyBestRow[]> {
    const want = HomeFacts.bestsWanted(d);
    if (!want) return [];
    if (d.mode === 'night') await HallControl.session()?.saved();
    return safe('the best times', api.rallyBests(want), []);
  }
  async function newBests(sc: SF.HallScene) {
    const key = HomeFacts.resultsKey(sc);
    if (key === bestsKey) return;
    bestsKey = key;
    const d = data!,
      bests = await bestsOf(d);
    if (data !== d || key !== bestsKey || !shown()) return; // (the page was read again, or there is a newer result)
    d.bests = bests;
    update();
  }

  const triesOf = async (p: SF.HomePractice | null): Promise<SF.RallyRunRow[]> =>
    p?.driverId && p.carId ? (await api.rallyRuns({ stageId: p.stageId, driverId: p.driverId, carId: p.carId, limit: 50 })).runs : [];
  const peopleOf = <D extends { driverType?: unknown; retired?: unknown }>(l: readonly D[]) =>
    l.filter(d => d.driverType !== 'virtual' && !d.retired);
  async function load(): Promise<{ data: Data }> {
    const now = wallNow(),
      can = await safe('the storage', api.rallyStatus(), { available: false, message: '' }),
      ask = <V>(what: string, f: () => Promise<V>, other: V) => (can.available ? safe(what, f(), other) : Promise.resolve(other));
    const [tracks, drivers, cars, books, cls, champs, events, figures, records, driven] = await Promise.all([
      list('tracks'), list('drivers'), list('slotcars'), list('rulebooks' as SF.Entity), list('raceclasses'), list('championships'),
      ask('the rallies', () => api.rallyEvents({ context: 'event' }), []),
      ask('the figures', () => api.rallyHome({ now }), null as SF.RallyHomeFigures | null),
      ask('the records', () => api.rallyRecords({}), []),
      ask('the runs', async () => (await api.rallyRuns({ limit: 1 })).runs, [])
    ]); // prettier-ignore
    HallPeople.learn(drivers); // (their photos: they are here already)
    rulebooks = books;
    classes = cls;
    championships = champs.filter(c => c && !c.retired);
    const people = peopleOf(drivers),
      stages = tracks.map((t, i) => RallyRecords.stageOf(t, i + 1)),
      session = HallControl.session(),
      pending = HallControl.pending(),
      row = session || pending ? null : choose(events),
      name = (id: string) => events.find(e => e.eventId === id);
    let scene: SF.HallScene | null = null;
    if (session) scene = HallControl.scene() || session.scene(1);
    else if (pending) {
      const e = name(pending.eventId);
      scene = await safe('the rally that was open', sceneOf(pending.eventId, e ? keyOf(e) : pending.eventId + '|' + pending.wall), null);
    } else if (row) scene = await safe('the rally', sceneOf(row.eventId, keyOf(row) + '|' + today()), null);
    const finals = events.filter(e => e.state === 'final' && !e.simulated).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : RallyRecords.byLastRun(a, b))); // prettier-ignore
    copied =
      events
        .filter(e => !e.simulated && e.summary?.cars)
        .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : RallyRecords.byLastRun(a, b)))[0] || null;
    const nights: SF.HomeNight[] = [];
    for (const e of finals.slice(0, NIGHTS)) {
      const n = await nightOf(e);
      if (n) nights.push(n);
    }
    // the championship of the rally, or the one that was changed last
    const champ = championships.find(c => c.id === scene?.event.championship?.id) || championships[championships.length - 1];
    let season: SF.HomeSeason | null = null;
    if (champ) {
      const c = RallyRecords.champOf(champ),
        book = rulebooks.find(b => b.id === champ.rulebook),
        cfg = RallyRulebook.resolve(book ? RallyRecords.rulebookOf(book) : null, {}).cfg,
        rounds: SF.RallyStandingsInput[] = [];
      for (const r of c.rounds) {
        const e = r.eventId ? name(r.eventId) : null;
        if (!e || e.simulated || !e.summary?.runsDone) continue;
        const x = await inputOf(e);
        if (x) rounds.push(x);
      }
      try {
        season = HomeFacts.season(champ, cfg, rounds, new Map(drivers.map(d => [String(d.id), RallyRecords.driverName(d)])));
      } catch (e) {
        console.error('Home could not work out the championship:', e);
      }
    }
    // (the rally of a round can be deleted: the round is free again)
    if (season?.next?.eventId && !name(season.next.eventId)) season = { ...season, next: { ...season.next, eventId: null } };
    const mode: SF.HomeMode = keep(MODE_KEY) === 'practice' && !session ? 'practice' : scene ? 'night' : 'none';
    const practice = practiceNow(stages, people, cars, driven[0]);
    tries = mode === 'practice' ? await ask('the last runs', () => triesOf(practice), []) : [];
    bestsKey = scene ? HomeFacts.resultsKey(scene) : '';
    const bests = can.available ? await bestsOf({ mode, scene, practice }) : [];
    return {
      data: {
        now, mode, scene, events, figures, records, bests, stages, cars, nights, season,
        state: scene ? stateOf(scene) : null,
        drivers: people,
        practice,
        photo: id => HallPeople.photos[id] || ''
      }
    }; // prettier-ignore
  }

  // ---- the checks (the pill of the card, and the lights of the main menu) ----
  const stagesOf = (d: Data): SF.RallyStage[] =>
    d.mode === 'practice' && d.practice
      ? d.stages.filter(s => s.id === d.practice!.stageId)
      : d.scene?.event.stages.map(HallTiming.own) || [];
  const timingOf = (d: Data): SF.HomeCheck[] =>
    RallyCheck.stages(StageSources.views(state.settings || {}, stagesOf(d)), d.mode !== 'practice' && !!d.scene?.event.simulated);
  const net: { on: boolean; url: string; error: string; password: boolean; backup: SF.AutoBackupStatus | null } = { on: false, url: '', error: '', password: false, backup: null }; // prettier-ignore
  // the live screens that something is wrong with
  const troubles = () => {
    if (typeof LiveHost === 'undefined') return [];
    const set = LiveHost.set().screens;
    return LiveHost.troubles().flatMap(t => {
      const x = set.find(y => y.id === t.id);
      return x ? [{ what: t.what, no: x.no, monitor: x.monitor?.no }] : [];
    });
  };
  const network = (n: typeof net) => RallyCheck.network({ ...n, screens: HallControl.screens(), troubles: troubles(), now: wallNow() });
  // what is in the database can change on another page: the last line of the status menu counts it again when the menu opens
  let counted: Parameters<typeof RallyCheck.foot>[0] | null = null;
  async function count(): Promise<void> {
    const [tracks, drivers, cars, figures] = await Promise.all([
      list('tracks'),
      list('drivers'),
      list('slotcars'),
      safe('the figures', api.rallyHome({ now: wallNow() }), data?.figures ?? null)
    ]);
    counted = { drivers: peopleOf(drivers), cars, stages: tracks.map((t, i) => RallyRecords.stageOf(t, i + 1)), figures };
  }
  /** what the lights of the main menu say about the rally on Home (before Home was read: the stages of the database, what times them, and the network) */
  function status(): SF.HomeStatus {
    if (!data) {
      const views = StageSources.views(state.settings || {}),
        timed = RallyCheck.stages(views).filter(x => x.level !== 'bad').length;
      return { name: '', running: false, stages: views.length, timed, timing: RallyCheck.timing(views), next: [], network: network({ ...net, on: !!state.settings?.netOn }), foot: '' }; // prettier-ignore
    }
    const session = HallControl.session(),
      sc = session ? HallControl.scene() || data.scene : data.state === 'running' ? null : data.scene,
      list = sc ? sc.event.stages.map(HallTiming.own) : data.stages,
      sim = !!sc?.event.simulated,
      views = StageSources.views(state.settings || {}, list),
      lines = RallyCheck.stages(views, sim);
    return {
      name: sc?.event.name || '',
      running: !!session,
      stages: views.length,
      timed: lines.filter(x => x.level !== 'bad').length,
      timing: RallyCheck.timing(views, sim),
      next: HomeFacts.checks(sc, session ? 'running' : sc && data.state),
      network: network(net),
      foot: RallyCheck.foot(counted || data)
    };
  }

  // ---- drawing ----
  function hero(d: Data): string {
    const S = state.settings,
      header = homeHeaderHtml(S),
      cls = header ? ` has-pic${typeof Banner !== 'undefined' && Banner.logoOn(S) && Banner.logoLeft(S) ? ' logo-left' : ''}` : '',
      sc = d.mode === 'night' ? d.scene : null,
      spot = d.mode === 'practice' && d.stages.find(s => s.id === d.practice?.stageId),
      day = new Date(d.now).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
      what = d.mode === 'practice' ? 'Practice at home' : sc ? '' : 'Nothing planned tonight';
    return `<div class="hm-hero${cls}">${header || T.HERO_ART}<div class="hm-band"><div class="hm-flag" aria-hidden="true"></div><button type="button" class="btn hm-customize-btn" id="hmcustom" aria-expanded="${custom.open}" aria-controls="hm-customize" title="Choose the cards of Home and where they sit">${ico('custom', 15)}Customize</button><h2>${esc(sc?.event.name || (spot ? `Practice on ${spot.name}` : welcomeOf()))}</h2><p class="hm-sub">${esc([day, sc && HomeFacts.otherDay(sc, d.now) ? `${StartCard.label(d, sc)}: ${T.day(sc.event.date)}` : '', sc ? StartCard.hours(sc) : '', what].filter(Boolean).join(' · '))}</p></div></div>`;
  }
  function notice(d: Data): string {
    const p = HallControl.pending();
    if (d.state !== 'crashed' || !p) return '';
    const done = p.snapshot.runs.filter(r => r.status !== null).length;
    return `<div class="rm-notice" role="status">${ico('alert', 18)}<span><b>This rally was still open when the app stopped</b> (${T.hm(p.wall)}, ${T.plural(done, 'run')} with a result). Nothing is lost: resume it, and every stage is where it was. A car that was running is called again, or its stopwatch time is typed.</span></div>`;
  }
  function nextRound(): { champ: string; n: number; of: number } | null {
    const s = data?.season;
    return s?.next && !s.next.eventId ? { champ: s.name, n: s.next.n, of: s.rounds } : null;
  }
  function cardHtml(d: Data): { cls: string; html: string } {
    if (d.mode === 'practice')
      return { cls: 'rm-start', html: StartCard.practice(d, timingOf(d), tries, classes.map(RallyRecords.classOf)) };
    if (!d.scene)
      return { cls: 'rm-start rm-ec', html: StartCard.none(d, { last: copied && { name: copied.name, date: copied.date, cars: copied.summary.cars }, round: nextRound() }) }; // prettier-ignore
    return { cls: 'rm-start', html: StartCard.night(d, timingOf(d), HomeFacts.checks(d.scene, d.state), notice(d)) };
  }
  // what the setup guide and the storage have to say, under the card
  function under(d: Data): string {
    const out: string[] = [],
      sc = d.scene;
    if (HallControl.noStorage())
      out.push(`<div class="rm-notice" role="alert">${ico('alert', 18)}<span>${esc(HallControl.noStorage())}</span></div>`);
    if (sc?.event.simulated && d.state !== 'running')
      out.push(`<div class="rm-notice off">${ico('info', 18)}<span><b>The demo rally</b> runs on the virtual hall. Its runs never count for records, personal bests or the history.</span><button type="button" class="btn sm" data-hdo="nodemo">${ico('trash', 15)}Delete the demo rally</button></div>`); // prettier-ignore
    if (!d.stages.length && ['done', 'skipped'].includes(state.settings.setupGuide as string) && d.mode !== 'none')
      out.push(`<div class="rm-notice off">${ico('info', 18)}<span>There are no stages yet.</span><button type="button" class="btn sm" data-hdo="guide">Open the setup guide</button></div>`); // prettier-ignore
    return out.join('');
  }
  function gridHtml(d: Data): string {
    return grid!.boards.map((b, i) => `<div class="rm-cell" data-hcellof="${i}" data-card="${esc(C.cardOf(b))}" style="${HomeCustomize.place(b)}">${HomeBoards.html(d, b)}</div>`).join(''); // prettier-ignore
  }
  const at = (sel: string) => page!.querySelector(sel) as HTMLElement | null;
  const findLives = () => (lives = ([...page!.querySelectorAll('[data-live]')] as HTMLElement[]).map(el => [el, el.dataset.live!]));

  async function render(view: HTMLElement): Promise<void> {
    const mine = ++drawing;
    clearTimeout(custom.timer);
    const got = await load();
    if (mine !== drawing || state.tab !== 'home') return;
    // a fresh install gets the setup guide instead, until it is finished or skipped; started again it comes back, also with rallies
    if (
      typeof SetupWizard !== 'undefined' &&
      !HallControl.session() &&
      SetupWizard.shouldShow(state.settings, { setups: got.data.events.length })
    ) {
      // prettier-ignore
      page = null;
      return SetupWizard.render(view, { tracks: await list('tracks'), drivers: got.data.drivers, cars: got.data.cars } as Parameters<typeof SetupWizard.render>[1]); // prettier-ignore
    }
    data = got.data;
    counted = null;
    page = document.createElement('div');
    page.className = 'rm';
    page.addEventListener('click', click);
    page.addEventListener('change', changed);
    page.addEventListener('input', ev => {
      if ((ev.target as HTMLElement).matches?.('[data-hopt]')) custom.typing = true;
    });
    view.replaceChildren(page);
    build();
    if (api.homeChanged) api.homeChanged(); // (the second screen draws its Home again)
    if (typeof mountHwDetect === 'function') mountHwDetect();
    if (typeof MainBar !== 'undefined') MainBar.lights();
    void backup(mine);
    cancelAnimationFrame(frameId);
    frameId = requestAnimationFrame(frame);
  }
  // the network and the backup, asked after the page is drawn
  async function backup(mine: number) {
    const [n, b] = await Promise.all([api.netStatus?.().catch(() => null), api.autoBackupStatus?.().catch(() => null)]);
    if (mine !== drawing) return;
    Object.assign(net, { on: !!n?.on, url: n?.urls?.[0]?.url || '', error: n?.error || '', password: !!n?.passwordSet, backup: b || null });
    if (typeof MainBar !== 'undefined') MainBar.lights();
  }
  // the whole page from what was read
  function build() {
    const d = data!,
      card = cardHtml(d);
    grid = C.gridFor(state.settings, d.mode, HomeGame.on(d.scene));
    custom.sel = Math.max(0, Math.min(custom.sel, grid.boards.length - 1));
    page!.innerHTML = `${hero(d)}<section class="card hm-customize" id="hm-customize"${custom.open ? '' : ' hidden'}>${custom.open ? panel() : ''}</section><div id="hm-detect" hidden></div><section class="${card.cls}" id="rm-start">${card.html}</section><div class="rm-under">${under(d)}</div><div class="rm-grid" id="homegrid" style="--cols:${grid.cols}">${gridHtml(d)}</div>`;
    slotsKey = d.scene && d.mode === 'night' ? HomeFacts.order(d.scene).join() : '';
    seenScene = d.scene;
    // (what stands there now is what a change is compared with)
    prime(d);
    findLives();
    tick();
  }
  const panel = () => HomeCustomize.html(grid!, custom.sel, !state.settings.homeGrid, HomeGame.on(data!.scene));
  /** the parts that can change while Home is shown: each with its text */
  function parts(d: Data): [HTMLElement | null, string][] {
    const out: [HTMLElement | null, string][] = [];
    if (d.mode === 'night' && d.scene) {
      out.push([at('[data-hp="head"]'), StartCard.head(d)], [at('[data-hp="slot"]'), StartCard.slotLine(d)], [at('[data-hp="foot"]'), StartCard.foot(d, timingOf(d), HomeFacts.checks(d.scene, d.state))]); // prettier-ignore
      for (const el of [...page!.querySelectorAll('[data-hslot]')] as HTMLElement[]) {
        const s = StartCard.slot(d, Number(el.dataset.hslot));
        if (el.className !== 'rm-slot' + s.cls) el.className = 'rm-slot' + s.cls;
        out.push([el, s.html]);
      }
    }
    grid!.boards.forEach((b, i) => out.push([at(`[data-hcellof="${i}"]`), HomeBoards.html(d, b)]));
    return out;
  }
  function prime(d: Data) {
    for (const [el, html] of parts(d)) T.patch(el, html);
  }
  // something changed: only the parts that are different are written
  function update() {
    const d = data!;
    d.now = wallNow();
    if (d.mode === 'night' && d.scene && HomeFacts.order(d.scene).join() !== slotsKey) {
      // (another stage comes first: the slots stand in another order)
      const box = at('.rm-stages');
      slotsKey = HomeFacts.order(d.scene).join();
      if (box) for (const n of HomeFacts.order(d.scene)) box.append(box.querySelector(`[data-hslot="${n}"]`)!);
    }
    let any = false;
    for (const [el, html] of parts(d)) any = T.patch(el, html) || any;
    const line = at('[data-hp="slot"]');
    if (line) line.hidden = !line.firstChild;
    if (any) {
      findLives();
      tick();
    }
  }
  // the moving values: the clocks, the time to the next change, the countdown
  function tick() {
    if (!data || !grid) return;
    const sc = data.scene,
      s = HallControl.session(),
      v = {
        ...HomeBoards.liveValues(data, grid, wallNow()),
        ...(sc && s ? StartCard.liveValues(sc, s.clock.nowUs()) : {})
      };
    for (const [el, name] of lives) T.text(el, (v as Record<string, string>)[name] ?? '');
  }
  function frame() {
    if (!shown()) {
      closeMenu();
      return;
    }
    frameId = requestAnimationFrame(frame);
    const s = HallControl.session(),
      sc = s && HallControl.scene();
    if (sc && data!.state === 'running' && sc !== seenScene) {
      seenScene = data!.scene = sc;
      update();
      void newBests(sc);
    }
    const second = Math.floor(Date.now() / 1000);
    if (s ? lives.length : second !== lastSecond) tick();
    lastSecond = second;
  }
  const again = () => root.render() as Promise<void>;

  // ---- Customize ----
  function drawPanel() {
    const box = at('#hm-customize')!,
      el = document.activeElement as HTMLInputElement | null,
      id = el && box.contains(el) ? el.id : '',
      from = id && /^(text|textarea)$/.test(el!.type) ? el!.selectionStart : null;
    box.hidden = !custom.open;
    box.innerHTML = custom.open ? panel() : '';
    at('#hmcustom')?.setAttribute('aria-expanded', String(custom.open));
    const to = id ? (document.getElementById(id) as HTMLInputElement | null) : null;
    to?.focus();
    if (to && from !== null) to.setSelectionRange(from, from);
  }
  async function saveGrid(g: SF.HomeGrid | null, soft = false) {
    state.settings = await api.setSettings({ homeGrid: g });
    if (!page) return;
    grid = C.gridFor(state.settings, data!.mode, HomeGame.on(data!.scene));
    custom.sel = Math.max(0, Math.min(custom.sel, grid.boards.length - 1));
    const box = at('#homegrid')!;
    box.style.setProperty('--cols', String(grid.cols));
    box.innerHTML = gridHtml(data!);
    prime(data!);
    findLives();
    tick();
    clearTimeout(custom.timer);
    if (!soft) drawPanel();
    // (a field was left: the panel waits until the next one is not being typed in)
    else custom.timer = setTimeout(() => void (shown() && !custom.typing && drawPanel()), SOFT_MS);
  }
  function changed(ev: Event) {
    const t = ev.target as HTMLInputElement;
    custom.typing = false;
    const r = HomeCustomize.change(grid!, custom.sel, t);
    if (!r) return;
    custom.sel = r.sel;
    void saveGrid(r.grid, r.soft);
  }

  // ---- a small menu under a button (the rally, a driver, a car) ----
  function closeMenu() {
    menu?.remove();
    menu = null;
  }
  interface Item {
    id: string;
    text: string;
    sub?: string;
    on?: boolean;
  }
  function openMenu(button: HTMLElement, title: string, items: Item[], pick: (id: string) => void) {
    if (menu) return closeMenu();
    const box = document.createElement('div'),
      find = items.length > 10;
    box.className = 'rh rh-menu rm-menu';
    box.setAttribute('role', 'menu');
    box.innerHTML = `<h4>${esc(title)}</h4>${find ? '<input type="search" placeholder="Search" aria-label="Search">' : ''}<div class="rm-menul">${items.map(x => `<button type="button" role="menuitem" data-id="${esc(x.id)}"${x.on ? ' aria-current="true"' : ''}><b>${esc(x.text)}</b>${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</button>`).join('')}</div>`;
    document.body.appendChild(box);
    menu = box;
    const r = button.getBoundingClientRect(),
      h = box.offsetHeight;
    box.style.left = Math.max(8, Math.min(r.left, innerWidth - box.offsetWidth - 8)) + 'px';
    box.style.top = Math.max(8, Math.min(r.bottom + 6, innerHeight - h - 8)) + 'px';
    const input = box.querySelector('input');
    (input || (box.querySelector('button') as HTMLElement | null))?.focus();
    if (input)
      input.oninput = () => {
        const q = input.value.trim().toLowerCase();
        for (const b of [...box.querySelectorAll('button')] as HTMLElement[]) b.hidden = !b.textContent!.toLowerCase().includes(q);
      };
    box.onclick = ev => {
      const id = ((ev.target as HTMLElement).closest('[data-id]') as HTMLElement | null)?.dataset.id;
      if (id === undefined) return;
      closeMenu();
      pick(id);
    };
    box.onkeydown = ev => {
      const l = ([...box.querySelectorAll('button')] as HTMLElement[]).filter(b => !b.hidden),
        i = l.indexOf(document.activeElement as HTMLElement);
      if (ev.key === 'Escape') (closeMenu(), button.isConnected && button.focus());
      else if (ev.key === 'ArrowDown') l[Math.min(l.length - 1, i + 1)]?.focus();
      else if (ev.key === 'ArrowUp') (i > 0 ? l[i - 1] : input || l[0])?.focus();
      else return;
      ev.preventDefault();
      ev.stopPropagation();
    };
  }
  if (typeof document !== 'undefined' && document.addEventListener)
    document.addEventListener('click', ev => {
      if (menu && !menu.contains(ev.target as Node) && !(ev.target as HTMLElement).closest?.('[aria-haspopup="menu"]')) closeMenu();
    });

  // ---- what the buttons do ----
  const failed = (what: string) => (e: unknown) => Dialog.alert(`${what}: ${(e as Error)?.message || e}`);
  const toHall = async () => {
    state.tab = 'hall';
    await again();
  };
  // a stage without timing is no reason to stay at home: start anyway, or its times are typed by hand
  async function timingOk(d: Data): Promise<boolean> {
    if (d.scene!.event.simulated) return true;
    const views = StageSources.views(state.settings, d.scene!.event.stages.map(HallTiming.own)).filter(v => v.level === 'bad');
    if (!views.length) return true;
    const which = `${views.length > 1 ? 'Stages' : 'Stage'} ${HomeFacts.list(views.map(v => String(v.stage.stage)))}`,
      one = views.length === 1,
      how = await Dialog.choose(`${which} ${one ? 'has' : 'have'} no timing: start anyway, or type the time in by hand?`, {
        title: one ? 'A stage is not timed' : `${views.length} stages are not timed`,
        choices: [
          { value: 'start', label: 'Start anyway', note: 'The timing can still be connected while the rally runs.', ok: 'Start the rally' },
          { value: 'hand', label: 'Type the time in by hand', note: `${one ? 'That stage gets' : 'Those stages get'} the keyboard: its own key at the start and the finish, or the time of a stopwatch.`, ok: 'Start by hand' }, // prettier-ignore
          { value: 'desk', label: 'Look at the timing first', note: 'Opens the Timing Desk.', ok: 'Open the Timing Desk' }
        ]
      });
    if (how === 'desk') statusGo('desk');
    if (how !== 'start' && how !== 'hand') return false;
    if (how === 'hand') {
      let settings = state.settings;
      for (const v of views)
        settings = { ...settings, stageSources: StageSources.assign(settings, v.stage, { device: KeyboardDevice.ID }, d.scene!.event.stages.map(HallTiming.own)) }; // prettier-ignore
      state.settings = await api.setSettings({ stageSources: settings.stageSources });
    }
    return true;
  }
  async function start() {
    const d = data!,
      red = HomeFacts.checks(d.scene, d.state).filter(x => x.level === 'bad');
    if (red.length) {
      const fix = await Dialog.confirm(red.map(x => x.title + (x.sub ? `: ${x.sub}` : '')).join('\n'), { title: 'The rally cannot start yet', ok: 'Open the rally', cancel: 'Not now' }); // prettier-ignore
      if (fix) await openEvent(d.scene!.event.id);
      return;
    }
    if (!(await timingOk(d))) return;
    await HallControl.openStored(d.scene!.event.id);
    pick('');
    await toHall();
  }
  const goRecords = async (sub: string) => {
    Object.assign(state, { tab: 'database', sub });
    await again();
  };
  const openEvent = (id: string) => RallySetup.open({ eventId: id });
  // ---- a new rally: the wizard of Rally Setup, with what is known filled in ----
  const stageRefs = (ids: string[]) => ids.map((id, i) => ({ ...RallyRecords.stageOf(data!.stages.find(s => s.id === id) as unknown as Rec, i + 1), id })); // prettier-ignore
  const newRally = (from?: Rec) => RallySetup.make(from);
  const freshEntry = (e: SF.RallyEntry, i: number): SF.RallyEntry => ({
    ...e,
    entryId: `e${i + 1}`,
    checkIn: 'notYet',
    scrut: [],
    parc: []
  });
  async function ready(id: string) {
    if (id === 'demo') return demo();
    if (id === 'club') {
      const cls = classes[0];
      return newRally({ name: 'Club night', stages: stageRefs(data!.stages.slice(0, 3).map(s => s.id)), classes: cls ? [RallyRecords.classOf(cls)] : [] }); // prettier-ignore
    }
    const all: Rec[] = await api.list('events' as SF.Entity),
      last = copied && all.find(x => x.id === copied!.eventId);
    if (id === 'copy' && last) return newRally(last);
    if (id === 'round') await round(last || null);
  }
  // when the round starts and on which stages: as the last rally, unless something else is chosen (the start time is remembered)
  function askRound(name: string, old: SF.RallyEvent | null): Promise<{ time: string; stages: string[] | null } | null> {
    const on = HomeFacts.roundStages(old?.stages, data!.stages),
      known = data!.stages.map(x => ({ id: x.id, name: x.name })),
      gone = (old?.stages || []).filter(x => !known.some(k => k.id === x.id)),
      all = [...on.flatMap(id => [...known, ...gone].find(x => x.id === id) || []), ...known.filter(x => !on.includes(x.id))];
    return HallPads.ask<{ time: string; stages: string[] | null }>({
      title: name,
      sub: 'The cars and the rules come from the championship',
      body: `<div class="rh-frow rh-short"><span>First car at</span><span><input type="time" class="rh-line" data-round-time value="${HomeFacts.roundTime(state.settings?.roundTime)}" aria-label="First car at"></span></div><div class="rh-frow rh-short rh-top"><span>Stages</span><span class="rm-rstages">${all.map(x => `<label><input type="checkbox" data-round-stage="${T.esc(x.id)}"${on.includes(x.id) ? ' checked' : ''}> ${T.esc(x.name)}</label>`).join('') || 'No stages in the Database yet. They can be added in Rally Setup.'}</span></div>`,
      foot: '<button type="button" class="btn" data-close>Cancel</button><button type="button" class="btn primary" data-send>Make the rally</button>',
      focus: '[data-round-time]',
      send: (box, fail) => {
        const time = (box.querySelector('[data-round-time]') as HTMLInputElement).value,
          ids = ([...box.querySelectorAll('[data-round-stage]:checked')] as HTMLElement[]).map(x => x.dataset.roundStage!);
        if (HomeFacts.roundTime(time) !== time) return void fail('Give the time of the first car.', '[data-round-time]');
        if (all.length && !ids.length) return void fail('Choose at least one stage.');
        return { time, stages: HomeFacts.roundPicked(ids, old?.stages) };
      }
    });
  }
  // the next round of the championship: its roster as entries, each with the car (and number) of the last rally. The rally is saved at once: the round
  // of the championship names it.
  async function round(last: Rec | null) {
    const s = data!.season!,
      rec = championships.find(c => c.id === s.id)!,
      champ = RallyRecords.champOf(rec),
      n = s.next!.n,
      old = last ? RallyRecords.eventOf(last, {}).event : null,
      asked = await askRound(`${champ.name}: ${s.next!.name}`, old);
    if (!asked) return;
    if (asked.time !== HomeFacts.roundTime(state.settings?.roundTime)) state.settings = await api.setSettings({ roundTime: asked.time });
    // (a stage of the last rally keeps its place and its own rules, also one that is not in the Database any more)
    const left = [...(old?.stages || [])],
      take = (id: string) =>
        left.splice(
          left.findIndex(x => x.id === id),
          1
        )[0],
      chosen = (ids: string[]) => ids.map((id, i) => ({ ...(left.some(x => x.id === id) ? take(id) : stageRefs([id])[0]), stage: i + 1 }));
    const all: Rec[] = await api.list('drivers'),
      book = rulebooks.find(b => b.id === rec.rulebook),
      cfg = RallyRulebook.resolve(book ? RallyRecords.rulebookOf(book) : null, {}).cfg,
      entries: SF.RallyEntry[] = [];
    // (who has a car on the list of the championship gets that one, with its number and class)
    const listed = RallyRecords.seasonEntries(champ.roster.filter(x => x.from <= n), { drivers: all, slotcars: data!.cars, classes: old?.classes.length ? old.classes : classes.map(RallyRecords.classOf) }).found; // prettier-ignore
    for (const x of listed) entries.push(RallyRecords.entryOf({ driver: all.find(d => d.id === x.driverId)!, car: data!.cars.find(c => c.id === x.carId)!, no: x.no || 0, entryId: '', classId: x.classId }, cfg, s.next!.date)); // prettier-ignore
    for (const r of champ.roster.filter(x => (x.from || 1) <= n && !listed.some(l => l.driverId === x.driverId))) {
      const driver = all.find(d => d.id === r.driverId);
      if (!driver) continue;
      const was = old?.entries.filter(e => e.driverId === r.driverId) || [];
      if (was.length) entries.push(...was);
      else {
        const last = await safe('the last run', api.rallyRuns({ driverId: r.driverId, limit: 1 }), null),
          car = data!.cars.find(c => c.id === last?.runs[0]?.carId) || data!.cars.find(c => !entries.some(e => e.carId === c.id)); // prettier-ignore
        if (car) entries.push(RallyRecords.entryOf({ driver, car, no: 0, entryId: '' }, cfg, s.next!.date));
      }
    }
    const used = new Set<number>(),
      numbered = entries.map((e, i) => {
        let no = e.no;
        for (let x = 1; !no || used.has(no); x++) no = x;
        used.add(no);
        return freshEntry({ ...e, no }, i);
      }),
      eventId = `rally-${Date.now().toString(36)}`,
      date = s.next!.date || today(),
      cls = old?.classes.length ? old.classes : classes.map(RallyRecords.classOf),
      draft = RallyRecords.eventDraft(
        { id: eventId, name: `${champ.name}: ${s.next!.name}`, date, startWall: new Date(`${date}T${asked.time}`).getTime(), rulebookId: champ.rulebookId, stages: asked.stages ? chosen(asked.stages) : old!.stages, classes: cls, entries: numbered, state: 'setup', championship: { id: champ.id, round: n } },
        { rulebooks }
      ); // prettier-ignore
    const { id: _id, ...fields } = draft,
      made: Rec = await api.add('events' as SF.Entity, { ...fields, custom: {} } as Parameters<typeof api.add>[1]);
    await api.update('championships', rec.id, {
      rounds: rec.rounds.map((r: Rec, i: number) => (i + 1 === n ? { ...r, event: made.id } : r))
    });
    pick(made.id);
    await openEvent(made.id);
  }
  async function demo() {
    await HallControl.open({ event: HallDemo.event(Date.now()) });
    await toHall();
  }
  async function removeDemo(eventId: string) {
    const r = await api.rallyEventRemove({ saveKey: `${eventId}:remove:${Date.now()}`, eventId });
    if (!r.ok) throw new Error(r.error || 'It was not deleted.');
    if (keep(PICK_KEY) === eventId) pick('');
    await again();
  }
  async function pickRally(button: HTMLElement) {
    if (HallControl.session()) return void RallyResults.open({ page: 'standings' });
    const now = data!.scene?.event.id,
      open = data!.events.filter(e => e.state !== 'final').sort((a, b) => (a.date < b.date ? 1 : -1));
    openMenu(
      button,
      'Which rally',
      [
        ...open.map(e => ({ id: 'e:' + e.eventId, text: e.name, sub: [T.day(e.date, true), e.summary?.runsDone ? `${T.plural(e.summary.runsDone, 'run')} done` : 'not started', e.simulated ? 'virtual hall' : ''].filter(Boolean).join(' · '), on: e.eventId === now })), // prettier-ignore
        { id: 'edit', text: 'Open this rally…', sub: 'Stages, entries, groups and rotation' },
        { id: 'new', text: 'New rally…' },
        { id: 'all', text: 'All rallies', sub: 'Also the finished ones: results and reports' }
      ],
      id => {
        if (id === 'new') void newRally().catch(failed('The form could not be opened'));
        else if (id === 'all') void RallyResults.open({ page: 'rallies' });
        else if (id === 'edit') void openEvent(now!);
        else {
          pick(id.slice(2));
          void again();
        }
      }
    );
  }
  async function setPractice(p: Partial<SF.HomePractice>) {
    const now = (data!.practice = { ...data!.practice!, ...p });
    keep(PRACTICE_KEY, JSON.stringify(now));
    if (p.stageId || p.driverId || p.carId) {
      const [found, bests] = await Promise.all([safe('the last runs', triesOf(now), []), bestsOf(data!)]);
      if (data?.practice !== now) return; // (another choice was made meanwhile)
      tries = found;
      data.bests = bests;
    }
    build();
  }
  function tryStage(stageId?: string) {
    state.tab = 'home';
    keep(MODE_KEY, 'practice');
    if (stageId && data!.practice) keep(PRACTICE_KEY, JSON.stringify({ ...data!.practice, stageId }));
    void again();
  }
  async function practice() {
    const p = data!.practice!;
    if (!p.driverId || !p.carId) return Dialog.alert('Choose a driver and a car first.');
    // (the practice run is a page of its own: practicerun.ts)
    if (root.PracticeRun?.start) return root.PracticeRun.start({ ...p });
    await Dialog.alert('The practice screen is not in this version yet. In a rally, every stage can have practice laps before the timed run.', { title: 'Practice run' }); // prettier-ignore
  }
  function liveScreens() {
    state.tab = 'live'; // (the page Live Screens; api.liveOpen is the second screen of the lap race)
    return again();
  }
  /** a button of the checks: where it is put right */
  function statusGo(go: string): boolean {
    if (go === 'live') void liveScreens();
    else if (go === 'event') void (data?.scene ? openEvent(data.scene.event.id) : newRally());
    else if (go === 'newrally') void newRally();
    else if (go === 'rulebook') void RallySetup.open({ sub: 'rulebooks' });
    else if (go === 'rotation') void rotation();
    else if (go === 'desk' || go === 'stagetest') {
      Object.assign(state, { tab: 'settings', settingsSub: 'hardware', hwSub: go === 'desk' ? 'desk' : 'test' });
      void again();
    } else return false;
    return true;
  }
  async function rotation() {
    if (HallControl.session()) await HallControl.rotation();
    else if (data?.scene) await HallPads.show('Group rotation', data.scene.event.name, RotationStrip.table(data.scene));
  }
  function shortcut(key: string) {
    const to = C.SHORTCUTS.find((s: SF.HomeShortcut) => s.key === key)?.to;
    if (key === 'live') return void liveScreens();
    if (!to) return;
    if (to.results) return void RallyResults.open({ page: to.results as 'standings' });
    Object.assign(state, { tab: to.tab, ...(to.sub ? { sub: to.sub } : {}), ...(to.settingsSub ? { settingsSub: to.settingsSub } : {}) });
    void again();
  }
  async function act(what: string, b: HTMLElement) {
    switch (what) {
      case 'hall':
        return toHall();
      case 'start':
        return start();
      case 'resume':
        await HallControl.resume();
        return toHall();
      case 'drop':
        if (
          await Dialog.confirm('The results that were accepted stay saved. Where every stage was is forgotten.', {
            title: 'Close this rally?',
            ok: 'Close it',
            cancel: 'Keep it',
            danger: true
          })
        ) {
          // prettier-ignore
          await HallControl.dropCheckpoint();
          await again();
        }
        return;
      case 'results':
        return void RallyResults.open({ eventId: data!.scene!.event.id });
      case 'newrally':
        return newRally();
      case 'ready':
        return ready(b.dataset.ready!);
      case 'nodemo':
        return removeDemo(data!.scene!.event.id);
      case 'pick':
        return pickRally(b);
      case 'rotation':
        return rotation();
      case 'check':
        return void MainBar.openStatus();
      case 'try':
        return tryStage(b.dataset.stage);
      case 'sensors':
        return void statusGo('stagetest');
      case 'newstage':
        await goRecords('tracks');
        return openForm('tracks', null);
      case 'guide':
        state.settings = await api.setSettings({ setupGuide: { step: 0 } });
        return again();
      case 'practice':
        return practice();
      case 'ghost':
        return setPractice({ ghost: !data!.practice!.ghost });
      case 'driver':
        return openMenu(b, 'Driver', data!.drivers.map(d => ({ id: d.id, text: RallyRecords.driverName(d), sub: d.name && d.nickname ? d.nickname : '', on: d.id === data!.practice!.driverId })), driverId => setPractice({ driverId })); // prettier-ignore
      case 'car':
        return openMenu(b, 'Car', data!.cars.map(c => ({ id: c.id, text: RallyRecords.carName(c), sub: classes.find(k => k.id === c.raceClass)?.name || '', on: c.id === data!.practice!.carId })), carId => setPractice({ carId })); // prettier-ignore
    }
  }
  function click(ev: MouseEvent): void {
    const b = (ev.target as HTMLElement).closest('button') as HTMLButtonElement | null;
    if (!b || !data) return;
    const v = b.dataset;
    if (b.id === 'hmcustom') {
      custom.open = !custom.open;
      return drawPanel();
    }
    if (v.hgrid) return void saveGrid(HomeCustomize.resize(grid!, v.hgrid));
    if (v.hsel !== undefined) {
      custom.sel = Number(v.hsel) || 0;
      return drawPanel();
    }
    if ('hdefault' in v) {
      custom.sel = 0;
      return void saveGrid(null);
    }
    if (v.hedit) {
      custom.open = true;
      custom.sel = Math.max(0, grid!.boards.findIndex(x => C.cardOf(x) === v.hedit)); // prettier-ignore
      drawPanel();
      at('#hm-customize')!.scrollIntoView({ block: 'start' });
      document.getElementById(v.hedit === 'notes' ? 'hg-text' : 'hg-when')?.focus();
      return;
    }
    if (v.hby) {
      const i = grid!.boards.findIndex(x => C.cardOf(x) === 'standings');
      return void saveGrid(C.setOpt(grid!, i, { by: v.hby }));
    }
    if (v.hmode) {
      keep(MODE_KEY, v.hmode === 'practice' ? 'practice' : '');
      return void again();
    }
    if (v.hgo) return shortcut(v.hgo);
    if (v.hrally) return void RallyResults.open({ eventId: v.hrally });
    if (v.hcar) {
      const car = data.cars.find(c => c.id === v.hcar);
      return void goRecords('slotcars').then(() => car && openForm('slotcars', car));
    }
    if (v.hstage) return void setPractice({ stageId: v.hstage });
    if (v.hstep) {
      const k = v.hstep as 'warmup' | 'runs';
      return void setPractice({ [k]: data.practice![k] + Number(v.by) });
    }
    if (v.hdo) {
      ev.stopPropagation();
      act(v.hdo, b).catch(failed('That did not work'));
    }
  }

  const pub = {
    render,
    status,
    count,
    statusGo,
    newRally,
    start: () => act('start', page!),
    /** a thing to do of Find (RallyFind.actions) */
    async find(id: string): Promise<void> {
      if (id === 'sensors') return void statusGo('stagetest');
      if (HallControl.session() && (id === 'start' || id === 'demo')) return toHall();
      if (id === 'practice') return tryStage();
      if (!data) data = (await load()).data;
      if (id === 'newrally') return newRally();
      if (id === 'demo') return demo();
      state.tab = 'home';
      keep(MODE_KEY, '');
      await again();
      (at('.rm-gobtn,[data-hdo="newrally"]') as HTMLButtonElement | null)?.click();
    },
    /** what the red button says now, and the rally it is about */
    now: () =>
      data?.scene ? { button: StartCard.button(data).text, name: data.scene.event.name } : { button: 'Start the rally', name: '' },
    /** a rally on the card (from Find) */
    async show(eventId: string) {
      pick(eventId);
      keep(MODE_KEY, '');
      state.tab = 'home';
      await again();
    },
    /** the rally that was picked for the card */
    picked: () => keep(PICK_KEY) || null,
    /** says it to the live screens (when the app opens) */
    tellPick,
    /** what Home was drawn from last (for the checks) */
    data: () => data
  };
  root.HomePage = pub;
  return pub;
})(typeof window !== 'undefined' ? window : globalThis);
declare var HomePage: typeof HomePageLib;
