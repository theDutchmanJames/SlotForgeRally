// The setup guide on Home: from an empty app to a timed run on every stage, in eight steps (setupguide.ts: how they look; guiderun.ts: the test run).
// It shows on a fresh install until it is finished or skipped; App Settings, Help and Find start it again. Every step can be skipped and opened again with its
// light, and what a step makes is a record of the Database or a setting that every other page uses too. A page the guide sends you to has a pill that
// brings you back (state.guideBack).
const SetupWizardLib = (function (root: any) {
  // any: the page's window or Node's globalThis, given its global by name
  const G: typeof SetupGuideLib = typeof module !== 'undefined' ? require!('./setupguide.js') : root.SetupGuide;
  const { STEPS, VERSION, PRESETS, shouldShow, progressOf, namesOf, esc } = G;
  type Rec = Record<string, any>; // any: a record of the database, read by its fields
  type Lists = Record<'tracks' | 'drivers' | 'slotcars' | 'raceclasses' | 'audiosets' | 'events', Rec[]>;
  type Session = ReturnType<typeof GuideRunLib.create>;

  let box: HTMLElement | null = null, // the guide on the page
    drawn = '', // the step that is in it
    lists: Lists = { tracks: [], drivers: [], slotcars: [], raceclasses: [], audiosets: [], events: [] },
    draft: SF.GuideStageDraft | null = null, // the stage that is typed
    boxes = 6, // rows for new drivers
    pictures: Record<number, string> = {},
    run: Session | null = null,
    ownVirtual = false, // the virtual hall came on for the test run
    virtual: boolean | null = null, // the test run with imaginary cars; null: not chosen yet
    fast = false,
    timer: any = 0, // any: an interval's id
    asked = 0,
    wanted: Record<string, { layout?: string; stage?: number }> = {}, // what is picked for a monitor before its screen is opened
    shows: { dispose(): void }[] = [], // the small pictures of the screens
    unwatch: (() => void) | null = null;

  const settings = (): SF.Settings => state.settings || {};
  const now = () => progressOf(settings());
  const step = () => STEPS[now().step][0];
  const inPage = () => !!box && box.isConnected && state.tab === 'home';
  const find = (l: Rec[], id: unknown) => l.find(r => r.id === id) || null;
  async function save(patch: Partial<SF.Settings>) {
    state.settings = await api.setSettings(patch);
  }
  const keep = (more: Partial<SF.GuideProgress> = {}) => save({ setupGuide: { ...now(), ...more, v: VERSION } });
  const words = (e: unknown) => String((e as Error)?.message || e).replace(/^.*Error: /, '');
  let said = ''; // (a page that is drawn again, as the test run does ten times a second, keeps what was said)
  function msg(t: string) {
    said = t;
    const m = box?.querySelector('#wz-msg');
    if (m) m.textContent = t;
  }

  // ---- the lists ----
  async function read() {
    const names = Object.keys(lists) as (keyof Lists)[],
      got = await Promise.all(names.map(n => api.list(n).catch(() => [])));
    lists = Object.fromEntries(names.map((n, i) => [n, got[i] || []])) as unknown as Lists;
  }
  const pairs = () => G.pairsOf(settings().driverCars, lists.drivers, lists.slotcars, lists.raceclasses);
  const views = () => StageSources.views(settings());
  const openRally = () => (typeof HallControl !== 'undefined' && HallControl.session()) || null;
  const demosOf = () => lists.events.filter(e => e.simulated && String(e.id).startsWith('demo-') && e.id !== openRally()?.hall.event().id);

  // ---- drawing ----
  // o: the lists Home has read; the guide reads its own (with the classes and the Audio Sets)
  async function render(view: any, _o: SF.SetupGuideLists = {}) {
    // any: the element of the page
    const mine = ++asked;
    await read();
    await StageHwView.load();
    if (mine !== asked || state.tab !== 'home') return;
    view.innerHTML = '<div id="wz"></div>';
    box = view.querySelector('#wz') as HTMLElement;
    drawn = '';
    box.onclick = ev => void click(ev);
    box.oninput = ev => typed(ev);
    box.onchange = ev => void changed(ev);
    draw();
  }
  const quote = (preset: string) => {
    const id = PRESETS.find(p => p[0] === preset)?.[2],
      call = RallyCalls.CALLS.find(c => c.id === id);
    return call ? Announcer.fill(call.lines[0], Announcer.SAMPLE) : '';
  };
  const ownSet = () => {
    const id = settings().hallAudioSet;
    return id && id !== now().audio.setId ? String(find(lists.audiosets, id)?.name || '') : '';
  };
  const presetNow = () => now().audio.preset || 'Quiet club night';
  function pageOf(id: string): string {
    switch (id) {
      case 'stages':
        if (!draft && !lists.tracks.length) draft = G.draftOf(null, 1);
        return G.stagesHtml(lists.tracks, draft) + G.foot(1, { skip: 'Skip this step' });
      case 'drivers':
        return G.driversHtml(lists.drivers, boxes) + G.foot(2, { skip: 'Skip this step' });
      case 'cars':
        return G.carsHtml(lists.drivers, lists.slotcars, lists.raceclasses, pairs()) + G.foot(3);
      case 'hardware':
        return G.hardwareHtml(views(), Devices.all(), [['mega', 'Mega'], ['uno', 'Uno'], ['nano', 'Nano'], ['esp32', 'ESP32']], StageLimits.lines(views(), v => StageSources.cfgFor(v.stage as SF.RallyStage), StageSources.stages())) + G.foot(4, { skip: 'Skip this step' }); // prettier-ignore
      case 'sensors':
        return G.sensorsHtml(views()) + G.foot(5, { hint: G.leftToCheck(views()) });
      case 'screens':
        return (
          G.screensHtml(presetNow(), ownSet(), ownSet() ? '' : quote(presetNow()), screensNow()) + G.foot(6, { skip: 'Skip this step' })
        );
      case 'run':
        return G.runHtml(runPage()) + G.foot(7, { quiet: !!run && (virtual ? !run.done() : run.stages.some(s => run!.view(s.stage).state === 'Running')), more: run?.tickets.length ? '<button type="button" class="btn ghost" data-wz="ticket">Save the ticket</button>' : '' }); // prettier-ignore
      default:
        return G.welcomeHtml() + G.foot(0);
    }
  }
  // a field of the draft as the page writes it (no length: empty)
  const shown = (k: string) => String((draft as Rec)[k] || (k === 'lengthM' || k === 'name' ? '' : 0));
  function draw() {
    if (!box) return;
    const p = now(),
      id = STEPS[p.step][0],
      green = id === 'run' && !!run?.done(),
      fresh = id !== drawn;
    if (fresh) leaveStep(id);
    if (id === 'run' && !run) begin();
    const html = `<section class="card wz-card${id === 'sensors' ? ' wide' : ''}">${G.head(p.step, green ? 'Timed' : '', green)}${pageOf(id)}</section>`.replace('id="wz-msg" role="status">', x => x + esc(fresh ? '' : said)); // prettier-ignore
    if (fresh) said = '';
    if (fresh) box.innerHTML = html;
    else if (id === 'sensors') return hint();
    else StageHwView.put(box, html);
    drawn = id;
    if (id === 'screens') {
      if (fresh) watchScreens();
      screenPictures();
    }
    // (a field that was typed in does not follow its attribute any more)
    if (draft && id === 'stages')
      for (const el of box.querySelectorAll<HTMLInputElement>('[data-wzf]')) {
        const v = shown(el.dataset.wzf!);
        if (el !== document.activeElement && el.value !== v) el.value = v;
      }
    if (!fresh) return;
    if (id === 'sensors' && views().length) StageHwView.show(box.querySelector('#wz-sensors') as HTMLElement, 'test');
    if (id === 'sensors' || id === 'run') {
      timer = setInterval(() => (!inPage() ? stop() : id === 'run' ? tick() : hint()), id === 'run' ? 100 : 700);
      if (timer?.unref) timer.unref();
    }
    if (id === 'drivers') box.querySelector<HTMLInputElement>('[data-wzname]')?.focus();
  }
  function hint() {
    const el = box?.querySelector('#wz-hint'),
      t = G.leftToCheck(views());
    if (el && el.textContent !== t) el.textContent = t;
  }
  // what a step keeps running ends with it
  function leaveStep(to: string) {
    clearInterval(timer);
    timer = 0;
    if (drawn === 'sensors') StageHwView.stop();
    unwatch?.();
    unwatch = null;
    noPictures();
    if (to !== 'run') endRun();
  }
  /** another page is shown */
  function stop() {
    leaveStep('');
    box = null;
    drawn = '';
  }
  async function go(n: number, more: Partial<SF.GuideProgress> = {}) {
    draft = null;
    await keep({ ...more, step: Math.max(0, Math.min(STEPS.length - 1, n)) });
    await read();
    await StageHwView.load(); // (the stages may be new)
    draw();
    box?.scrollIntoView?.({ block: 'start' });
  }

  // ---- your stages ----
  // the open stage goes into the Database: false when that failed
  async function keepStage(always: boolean): Promise<boolean> {
    const d = draft;
    if (!d) return true;
    const at = d.id ? lists.tracks.findIndex(r => r.id === d.id) : lists.tracks.length,
      old = d.id ? lists.tracks[at] : null;
    if (d.touched || (always && !d.id)) {
      const rec = G.recordOf(d, old, at + 1);
      if (d.id) await api.update('tracks', d.id, rec);
      else await api.add('tracks', rec);
      await read();
      await StageHwView.load();
    }
    draft = null;
    return true;
  }
  function typed(ev: Event) {
    const t = ev.target as HTMLInputElement;
    if (t.dataset.wzf !== 'name' || !draft) return;
    draft = G.change(draft, 'name', t.value);
    const el = box!.querySelector('[data-wzname-of]');
    if (el) el.textContent = t.value || t.placeholder;
  }

  // ---- drivers ----
  async function keepDrivers() {
    const rows = [...box!.querySelectorAll<HTMLElement>('[data-wzrow]')].map((el, i) => ({
      name: el.querySelector<HTMLInputElement>('[data-wzname]')!.value,
      junior: el.querySelector<HTMLInputElement>('[data-wzjunior]')!.checked,
      avatar: pictures[i] || ''
    }));
    for (const name of namesOf(rows.map(r => r.name))) {
      // (a driver who is in the Database already is not made twice)
      if (lists.drivers.some(d => String(d.name || '').toLocaleLowerCase() === name.toLocaleLowerCase())) continue;
      const r = rows.find(x => x.name.trim() === name)!;
      await api.add('drivers', { name, ...(r.junior ? { junior: 'yes' } : {}), ...(r.avatar ? { avatar: r.avatar } : {}) });
    }
    pictures = {};
    boxes = 3;
  }

  // ---- cars ----
  const setPair = (driver: string, cls: string, car: string) => {
    const all = pairs(),
      mine = { ...all[driver] };
    if (car) mine[cls] = car;
    else delete mine[cls];
    return save({ driverCars: { ...all, [driver]: mine } });
  };
  function carDialog(driverId: string, classId: string) {
    const driver = find(lists.drivers, driverId),
      cls = find(lists.raceclasses, classId);
    if (!driver || !cls) return;
    const d = document.createElement('dialog');
    d.className = 'appdlg wz-dlg';
    d.innerHTML = G.carDialogHtml(driver, cls, lists.slotcars, find(lists.slotcars, pairs()[driverId]?.[classId]));
    document.body.appendChild(d);
    const $ = (id: string) => d.querySelector<HTMLInputElement>('#' + id)!,
      pick = d.querySelector<HTMLSelectElement>('#wz-carpick'),
      close = () => (d.close(), d.remove());
    if (pick) pick.onchange = () => ($('wz-newcar').hidden = !!pick.value);
    d.addEventListener('cancel', (ev: Event) => (ev.preventDefault(), close()));
    let busy = false;
    const use = async () => {
      if (busy) return;
      let id = pick?.value || '';
      const name = $('wz-cname').value.trim();
      if (!id && !name) {
        $('wz-cmsg').textContent = 'Type the make and model, or choose one of your cars.';
        return $('wz-cname').focus();
      }
      busy = true;
      try {
        if (!id) {
          const year = Number($('wz-cyear').value),
            axle = Number($('wz-caxle').value);
          id = (await api.add('slotcars', { model: name, raceClass: classId, ...(year ? { firstRallied: year } : {}), ...(axle ? { rearAxleMm: axle } : {}), ...($('wz-crtr').checked ? { rtr: 'yes' } : {}) })).id; // prettier-ignore
        }
        await setPair(driverId, classId, id);
        close();
        await read();
        draw();
      } catch (e) {
        busy = false;
        $('wz-cmsg').textContent = 'Could not save: ' + words(e);
      }
    };
    d.querySelector('form')!.onsubmit = (ev: Event) => (ev.preventDefault(), void use());
    d.onclick = async ev => {
      const what = (ev.target as HTMLElement).closest<HTMLElement>('[data-c]')?.dataset.c;
      if (what === 'cancel') close();
      if (what === 'none') {
        await setPair(driverId, classId, '');
        close();
        draw();
      }
    };
    d.showModal();
    (pick || $('wz-cname')).focus();
  }

  // ---- timing hardware ----
  // the stages that nothing times yet get their key
  async function keysForTheRest() {
    let map = settings().stageSources || {};
    const list = StageSources.stages().filter(s => !map[s.id]?.device);
    for (const s of list) map = StageSources.assign({ ...settings(), stageSources: map }, s, { device: G.KEYS });
    if (list.length) await save({ stageSources: map });
  }
  async function giveSource(id: string, device: string) {
    const s = StageSources.stages().find(x => x.id === id);
    if (s) await StageHwView.use(id, StageSources.assign(settings(), s, { device }));
    draw();
  }
  // a page the guide sends you to; the pill brings you back
  function sendTo(dest: Partial<SF.AppState>) {
    const p = now();
    state.guideBack = { step: p.step + 1, title: STEPS[p.step][1] };
    Object.assign(state, dest);
    return render_();
  }
  const render_ = () => (root.render as () => Promise<void>)();
  const hardwarePage = (sub: string) => sendTo({ tab: 'settings', settingsSub: 'hardware', hwSub: sub });

  // ---- the live screens ----
  // A screen made here is a live screen like any other (LiveHost): the Live Screens page has it too, and it goes with the first rally that opens.
  const screenAt = (key: string): SF.LiveScreen | null => {
    const { displays, screens } = LiveHost.state(),
      list = LiveHost.set().screens.filter(s => s.kind === 'window'),
      placed = (s: SF.LiveScreen) => displays.find(d => d.id === screens.find(x => x.id === s.id)?.displayId);
    return list.find(s => (key === 'window' ? !s.monitor : ScreenSet.displayOf(s.monitor, displays)?.id === Number(key) || (!s.monitor && String(placed(s)?.id) === key))) || null; // prettier-ignore
  };
  function screenCard(key: string, display: SF.LiveDisplay | null, i: number): SF.GuideScreenCard {
    const s = screenAt(key),
      stages = StageSources.stages(),
      own = wanted[key] || {},
      // (a TV for everybody first, then a clock beside each stage)
      layout = own.layout || s?.layout || (i && stages[i - 1] ? ScreenSet.SIDE : ScreenSet.HALL),
      needsStage = LiveShow.needsStage(layout);
    return { key, display, layout, needsStage, stage: needsStage ? (own.stage ?? s?.stage ?? stages[Math.max(0, i - 1)]?.stage ?? null) : null, on: !!s?.on }; // prettier-ignore
  }
  function screensNow(): SF.GuideScreens {
    const { displays } = LiveHost.state(),
      net = LiveHost.network(),
      others = displays.filter(d => !d.main);
    return {
      main: displays.find(d => d.main) || null,
      cards: others.length ? others.map((d, i) => screenCard(String(d.id), d, i)) : [screenCard('window', null, 0)],
      layouts: LiveShow.choices().map((l): [string, string] => [l.id, l.name]),
      stages: StageSources.stages(),
      net: { on: net.on, error: net.error, password: net.passwordSet, svg: net.urls[0]?.svg || '', address: (net.urls[0]?.url || '').replace(/^http:\/\/|\/$/g, '') } // prettier-ignore
    };
  }
  // the pictures, drawn with a rally that is made up
  function screenPictures() {
    noPictures();
    const sample = RallyWidgets.sampleState('now', null),
      cards = screensNow().cards;
    for (const el of box!.querySelectorAll<HTMLElement>('[data-wzmon]')) {
      const c = cards.find(x => x.key === el.dataset.wzmon),
        host = document.createElement('div');
      el.replaceChildren(host);
      const screen = ScreenSet.clean({ id: 'guide', finish: false, layout: c?.layout || 'rally-hall-control', stage: c?.stage ?? null })!;
      shows.push(LiveShow.create(host, { screen, source: { frame: () => sample.rally!, nowUs: () => sample.nowUs! }, base: 960, every: 60000 })); // prettier-ignore
    }
  }
  function noPictures() {
    shows.forEach(x => x.dispose());
    shows = [];
  }
  function watchScreens() {
    let last = JSON.stringify(screensNow());
    unwatch = LiveHost.onChange(what => {
      if (what === 'frame' || !inPage()) return;
      const now = JSON.stringify(screensNow());
      if (now === last) return;
      last = now;
      draw();
    });
    void LiveShow.load().then(() => drawn === 'screens' && inPage() && draw());
    void LiveHost.readNetwork();
  }
  // opens the screen of a card, or gives the one that is there what the card says
  function openScreen(key: string): Promise<void> {
    const c = screensNow().cards.find(x => x.key === key),
      had = screenAt(key);
    if (!c) return Promise.resolve();
    delete wanted[key];
    const more = { layout: c.layout, stage: c.stage, on: true };
    return LiveHost.change(x => {
      const s = x.screens.find(y => y.id === had?.id);
      // (a layout picked here is what the screen shows: a playlist made on the Live Screens page ends only when another layout is picked)
      if (s) Object.assign(s, more, s.layout === c.layout ? {} : { playlist: false });
      else x.screens.push(ScreenSet.make({ others: x.screens, stageLayout: c.needsStage, monitor: c.display && ScreenSet.monitorOf(c.display), ...more })); // prettier-ignore
    });
  }
  async function pickScreen(key: string, patch: { layout?: string; stage?: number }) {
    wanted[key] = { ...wanted[key], ...patch };
    // (one that is open changes at once)
    if (screenAt(key)?.on) await openScreen(key);
    draw();
  }

  // ---- commentary ----
  async function setVoice(name: string) {
    const preset = PRESETS.find(p => p[0] === name)?.[0];
    if (!preset) return;
    if (typeof HallControl !== 'undefined') HallControl.setVoice(preset !== 'Off');
    let setId = now().audio.setId;
    if (preset !== 'Off') {
      // (one Audio Set of the guide, made again when another preset is chosen)
      const set = { ...Sound.profile(Sound.defaultSet('Rally commentary'), preset), name: 'Rally commentary' };
      if (find(lists.audiosets, setId)) await api.update('audiosets', setId, set);
      else setId = (await api.add('audiosets', set)).id;
      await save({ hallAudioSet: setId });
      if (typeof HallControl !== 'undefined') HallControl.audioSet?.();
    }
    await keep({ audio: { preset, setId } });
    await read();
    draw();
  }
  function hear() {
    const own = ownSet() && find(lists.audiosets, settings().hallAudioSet),
      preset = presetNow(),
      id = own ? 'rcall' : PRESETS.find(p => p[0] === preset)?.[2] || 'rcall';
    Sound.stop();
    Sound.say(own ? Sound.normalize(own) : Sound.profile(Sound.defaultSet(), preset), id, { ...Announcer.SAMPLE } as SF.SoundVars);
  }

  // ---- the test run ----
  function begin() {
    if (openRally() || !StageSources.stages().length) return;
    const stages = StageSources.stages();
    // (without any hardware the imaginary cars drive; the keys are a choice)
    virtual ??= G.byKeys(views());
    const classes = lists.raceclasses.map(RallyRecords.classOf);
    if (virtual && !HallDevices.virtual.isOn()) {
      HallDevices.virtual.set(true);
      ownVirtual = true;
    }
    run = GuideRun.create({ stages, classes, entrants: GuideRun.entrants(lists.drivers as SF.Driver[], lists.slotcars as SF.Slotcar[], pairs(), classes), settings, press: HallDevices.keyboard.press, virtual, seed: (Date.now() % 1e6) + 1 }); // prettier-ignore
    if (virtual && fast) run.session.clock.rate(4);
  }
  function endRun() {
    void run?.stop();
    run = null;
    if (ownVirtual) HallDevices.virtual.set(false);
    ownVirtual = false;
  }
  function tick() {
    if (!run) return;
    run.look();
    draw();
  }
  const lastTicket = () => run?.tickets.at(-1) || null;
  function ticketNow(): string {
    const t = lastTicket();
    if (!t || !run) return '';
    const s = run.stages.find(x => x.stage === t.stage)!;
    return G.ticketHtml(t, s, { start: run.view(t.stage).startType, how: run.how, cls: find(lists.raceclasses, t.entry.classId)?.name, rank: run.rank(t) }); // prettier-ignore
  }
  const runPage = (): SF.GuideRunPage => ({
    open: openRally()?.hall.event().name || '',
    stages: (run?.stages || []).map(stage => ({ stage, now: run!.view(stage.stage) })),
    virtual: !!virtual,
    fast,
    keys: G.byKeys(views()),
    done: !!run?.done(),
    how: run?.how || {},
    ticket: ticketNow(),
    demos: demosOf().length
  });
  async function demo() {
    endRun();
    if (!openRally()) await HallControl.open({ event: HallDemo.event(Date.now()) });
    return state.tab === 'home' ? sendTo({ tab: 'hall' }) : (Object.assign(state, { tab: 'hall' }), render_());
  }
  async function undemo() {
    const l = demosOf();
    if (!(await Dialog.confirm(`Delete ${l.length > 1 ? `${l.length} demo rallies` : 'the demo rally'} with ${l.length > 1 ? 'their' : 'its'} results?\n\nYour own rallies, stages and drivers stay.`, { title: 'Delete the demo', ok: 'Delete', cancel: 'Keep it', danger: true }))) return; // prettier-ignore
    for (const e of l) await api.remove('events', e.id);
    await read();
    draw();
  }
  // the key of a stage, while the test run is on the page
  function onKey(ev: KeyboardEvent) {
    if (!run || virtual || !inPage() || document.querySelector('dialog[open]')) return;
    const k = KeyboardDevice.read(ev, run.stages, settings(), !!(ev.target as HTMLElement)?.closest?.('input,textarea,select'));
    if (k?.act !== 'press') return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    run.key(k.stage);
  }
  if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('keydown', onKey, true);
  if (typeof Devices !== 'undefined') Devices.onChange(() => inPage() && drawn === 'hardware' && draw());

  // ---- the ends ----
  async function finish(how: 'done' | 'skipped') {
    stop();
    draft = null;
    virtual = null;
    await save({ setupGuide: how });
    return render_();
  }
  async function next() {
    const n = now().step;
    switch (step()) {
      case 'stages':
        await keepStage(true);
        break;
      case 'drivers':
        await keepDrivers();
        break;
      case 'hardware':
        await keysForTheRest();
        break;
      case 'screens':
        if (!ownSet() && !now().audio.preset) await setVoice(presetNow());
        break;
      case 'run':
        return finish('done');
    }
    return go(n + 1);
  }

  // ---- the buttons ----
  async function changed(ev: Event) {
    const t = ev.target as HTMLInputElement;
    if (t.dataset.wzf && t.dataset.wzf !== 'name' && draft) {
      draft = G.change(draft, t.dataset.wzf as keyof SF.GuideStageDraft, t.value);
      t.value = shown(t.dataset.wzf);
      return draw();
    }
    if (t.dataset.wzlayout) return pickScreen(t.dataset.wzlayout, { layout: t.value });
    if (t.dataset.wzstage && t.value) return pickScreen(t.dataset.wzstage, { stage: Number(t.value) });
    if (t.dataset.wzfast !== undefined) {
      fast = t.checked;
      run?.session.clock.rate(fast ? 4 : 1);
    }
    if (t.dataset.wzpic !== undefined && t.files?.[0]) {
      const label = t.closest('.wz-pic') as HTMLElement;
      try {
        const url = await resizeImage(t.files[0], 512);
        pictures[Number(t.dataset.wzpic)] = url;
        label.style.backgroundImage = `url("${url}")`;
        label.classList.add('has');
      } catch (e) {
        msg('This picture cannot be used: ' + words(e));
      }
    }
  }
  let working = false; // one save at a time
  async function click(ev: MouseEvent) {
    const t = ev.target as HTMLElement;
    // (the sensor test has its own buttons; the ones that open another page go through the guide)
    const other = t.closest<HTMLElement>('[data-sh-page],[data-sh-open]');
    if (other) {
      const to = other.dataset.shPage || other.dataset.shOpen!;
      return void (to === 'desk' && drawn === 'sensors' && !G.leftToCheck(views()) ? next() : hardwarePage(to));
    }
    if (t.closest('[data-sh-go]')) return void sendTo({ tab: 'database', dbSub: 'tracks' });
    const b = t.closest<HTMLButtonElement>('[data-wz]');
    if (!b || b.disabled || working) return;
    const x = b.dataset;
    working = true;
    msg('');
    try {
      await act(x);
    } catch (e) {
      console.error('The setup guide:', e);
      msg('That did not work: ' + words(e));
    } finally {
      working = false;
    }
  }
  async function act(x: DOMStringMap): Promise<unknown> {
    const n = Number(x.n);
    switch (x.wz) {
      case 'next':
        return next();
      case 'over':
      case 'back':
      case 'step':
        // (what was typed is kept; a stage nobody touched is not made)
        if (step() === 'stages') await keepStage(false);
        if (step() === 'drivers') await keepDrivers();
        return go(x.wz === 'over' ? now().step + 1 : x.wz === 'back' ? now().step - 1 : n);
      case 'skip': {
        const ok = await Dialog.confirm('Skip the setup guide? It does not come back by itself; App Settings can start it again.\n\nWhat was already added (stages, drivers, cars) stays.', { title: 'Skip the guide', ok: 'Skip the guide', cancel: 'Keep going' }); // prettier-ignore
        return ok ? finish('skipped') : undefined;
      }
      // the stages
      case 'add':
      case 'edit':
        await keepStage(false);
        draft = G.draftOf(x.wz === 'edit' ? find(lists.tracks, x.id) : null, x.wz === 'edit' ? lists.tracks.findIndex(r => r.id === x.id) + 1 : lists.tracks.length + 1); // prettier-ignore
        draw();
        return box?.querySelector<HTMLInputElement>('[data-wzf="name"]')?.focus();
      case 'undraft':
        draft = null;
        if (!lists.tracks.length) draft = G.draftOf(null, 1);
        return draw();
      case 'keep':
        await keepStage(true);
        return draw();
      case 'set':
        if (draft) draft = G.change(draft, x.key as keyof SF.GuideStageDraft, x.v);
        return draw();
      case 'by':
        if (draft) draft = G.change(draft, x.key as keyof SF.GuideStageDraft, Number((draft as Rec)[x.key!] || 0) + Number(x.v));
        return draw();
      // the drivers and their cars
      case 'morenames':
        boxes++;
        draw();
        return [...box!.querySelectorAll<HTMLInputElement>('[data-wzname]')].at(-1)?.focus();
      case 'junior':
        await api.update('drivers', x.id!, { junior: find(lists.drivers, x.id)?.junior === 'yes' ? '' : 'yes' });
        await read();
        return draw();
      case 'car':
        return carDialog(x.driver!, x.class!);
      case 'page':
        return sendTo({ tab: x.tab, dbSub: x.sub });
      // the hardware
      case 'source':
        return giveSource(x.id!, x.v!);
      case 'pins':
        return StageHwView.source(x.id!);
      case 'port':
        return StageHwView.addDialog();
      case 'zip':
        RallyBoardPage.zip(x.v as SF.RallyBoardKind);
        return msg('The zip is in your Downloads folder. HOW-TO-UPLOAD.txt in it has the steps.');
      case 'wiring':
        return HelpDesk.open('rallyboard');
      // the live screens
      case 'scropen':
        await openScreen(x.key!);
        return draw();
      case 'scrclose': {
        const id = screenAt(x.key!)?.id;
        await LiveHost.change(s => s.screens.forEach(y => y.id === id && (y.on = false)));
        return draw();
      }
      case 'scrwhich':
        return api.screensIdentify(null);
      case 'share':
        await save({ netOn: !!x.v });
        await LiveHost.readNetwork();
        return draw();
      // the voice
      case 'voice':
        return x.v ? setVoice(x.v) : undefined;
      case 'hear':
        return hear();
      // the test run
      case 'cars':
        endRun();
        virtual = x.v === 'virtual';
        return draw();
      case 'go':
        run?.go(n);
        return draw();
      case 'goall':
        run?.goAll();
        return draw();
      case 'key':
        return run?.key(n);
      case 'cancel':
        run?.cancel(n);
        return draw();
      case 'ticket':
        if (!run?.tickets.length) return undefined;
        msg('The picture is being made…');
        return api
          .exportPng(G.ticketPage(ticketNow()), `Stage ${lastTicket()!.stage} ticket.png`)
          .then(r => msg(r.saved ? `The picture is saved: ${r.path}` : ''))
          .catch((e: Error) => msg('The picture could not be made: ' + e.message));
      case 'hall':
        return sendTo({ tab: 'hall' });
      case 'demo':
        return demo();
      case 'undemo':
        return undemo();
      default:
        return undefined;
    }
  }

  // "Back to the guide": while the guide sent you to another page, a pill at the bottom of the window brings you back to its step
  function pill() {
    if (typeof document === 'undefined') return;
    const S = typeof state !== 'undefined' ? state : null,
      g = S?.settings?.setupGuide,
      show = !!(S?.guideBack && S.tab !== 'home' && g && typeof g === 'object');
    let el = document.getElementById('wz-back');
    if (!show) {
      if (el) el.remove();
      if (S && S.tab === 'home') S.guideBack = null;
      return;
    }
    if (!el) {
      el = document.createElement('div');
      el.id = 'wz-back';
      el.setAttribute('role', 'region');
      el.setAttribute('aria-label', 'Setup guide');
      document.body.appendChild(el);
      el.onclick = (ev: SF.DomEventOn) => {
        if (!ev.target?.closest?.('[data-wzback]')) return;
        S!.guideBack = null;
        S!.tab = 'home';
        void render_();
      };
    }
    el.innerHTML = `<b>Setup guide</b><span>step ${S!.guideBack!.step} · ${esc(S!.guideBack!.title)}</span><button type="button" class="btn primary sm" data-wzback>← Back to the guide</button>`;
  }
  /** starts the guide again, from its first step on Home (App Settings, Find and Home). Not while a rally is open: Home shows that rally then */
  async function again(): Promise<boolean> {
    const s = typeof HallControl !== 'undefined' ? HallControl.session() : null;
    if (s) {
      await Dialog.alert(`"${s.hall.event().name}" is open in Hall Control. Close that rally first, then start the guide again.`, { title: 'The setup guide has to wait' }); // prettier-ignore
      return false;
    }
    await save({ setupGuide: { step: 0 } });
    state.tab = 'home';
    await render_();
    return true;
  }
  const guide = { STEPS, VERSION, PRESETS, shouldShow, progressOf, namesOf, render, stop, pill, demo, again };
  root.SetupWizard = guide;
  if (typeof module !== 'undefined') module.exports = guide;
  return guide;
})(typeof window !== 'undefined' ? window : globalThis);
declare var SetupWizard: typeof SetupWizardLib;
