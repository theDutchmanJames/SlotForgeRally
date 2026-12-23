// The main window's side of the live screens (SlotForge Rally): it makes the rally frame of the running hall and sends it to the other screens
// (rallyshare.ts), keeps the screens of the event in the settings and gives them to the main process (livewindows.ts), and knows what is showing and who
// follows on the network. The Live Screens page, the button in the main bar and the Sharing light read it from here. No page of its own.
const LiveHostLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const S: typeof ScreenSetLib = typeof module !== 'undefined' ? require!('./screenset.js') : root.ScreenSet;
  type Session = NonNullable<ReturnType<typeof HallControlLib.session>>;
  interface Network {
    on: boolean;
    port: number;
    error: string;
    passwordSet: boolean;
    urls: { url: string; svg: string }[];
    viewers: SF.LiveViewer[];
    directors: number;
  }
  const TICK_MS = 50,
    /** what changes with the clock alone (a group that gets late): looked at twice a second */
    LOOK_MS = 500,
    SAVE_MS = 400;
  const NOTHING: SF.LiveScreensState = { displays: [], screens: [], checked: 0, change: '' };
  const NO_NET: Network = { on: false, port: 0, error: '', passwordSet: false, urls: [], viewers: [], directors: 0 };

  let session: Session | null = null,
    frames: ReturnType<typeof RallyFrame.create> | null = null,
    frame: SF.RallyFrame | null = null,
    sid = '',
    version = -1,
    lookedMs = 0,
    set: SF.LiveScreenSet = { eventId: '', screens: [], paused: false },
    screens: SF.LiveScreensState = NOTHING,
    net: Network = NO_NET,
    saving: ReturnType<typeof setTimeout> | null = null,
    netTimer: ReturnType<typeof setTimeout> | null = null,
    timer: ReturnType<typeof setInterval> | null = null;
  const listeners = new Set<(what: 'frame' | 'screens' | 'network') => void>();
  const tell = (what: 'frame' | 'screens' | 'network') => listeners.forEach(f => f(what));
  const out = RallyShare.sender(m => api.rallyLive?.(m));
  const settings = () => (typeof state !== 'undefined' ? state.settings : {}) as SF.Settings;

  // ---- the frame of the running hall ----
  let recordsOf: SF.HallRecords | null = null,
    records: SF.RallyRecordIn[] = [];
  function recordsNow(): SF.RallyRecordIn[] {
    const now = HallControl.scene()?.records || null;
    if (now === recordsOf || !session) return records;
    recordsOf = now;
    const event = session.hall.event();
    records = Object.entries(now || {}).flatMap(([n, list]) => {
      const stageId = event.stages.find(s => s.stage === Number(n))?.id;
      return stageId ? list.map(r => ({ stageId, us: r.us, name: r.name, car: r.car || '', classId: r.classId || event.entries.find(e => e.no === r.no)?.classId || '', ...(r.date ? { date: r.date } : {}) })) : []; // prettier-ignore
    });
    return records;
  }
  // the timing source of every stage, as the screens show it
  function devicesNow(): Record<number, SF.RallyFrameDevice> {
    if (!session) return {};
    const s = session;
    return Object.fromEntries(
      s.hall.event().stages.flatMap(({ stage }) => {
        const src = s.timing?.of(stage);
        if (!src) return [];
        const ok = src.state !== 'bad';
        const device: SF.RallyFrameDevice = {
          source: src.name,
          ...(src.detail ? { port: src.detail } : {}),
          connected: ok,
          sensors: src.inputs.split(' · ').map(label => ({ role: label, label, ok })),
          power: src.power ? (s.desksOf(stage).some(d => d.power) ? 'on' : 'off') : 'none',
          lights: src.lights ? 'ready' : 'none',
          marshal: 'none',
          ...(src.state === 'ok' ? {} : { note: src.why || src.text })
        };
        return [[stage, device]];
      })
    );
  }
  // the service cards for the phones: only while the club lets racers choose there (App Settings of the network), and made again only when something changed
  const byPhone = () => ({
    service: settings().phoneService === true && S.pages(settings().livePages).mycar,
    atOnce: settings().phoneServiceNow === true
  });
  let cards: { of: string; phone: SF.RallyFramePhone | null } | null = null;
  function phoneNow(): SF.RallyFramePhone | null {
    const on = byPhone();
    if (!session || !on.service) return null;
    ServiceAsk.waiting(session);
    const key = `${sid}|${session.version()}|${ServiceAsk.turn()}|${on.atOnce}`;
    if (cards?.of !== key) cards = { of: key, phone: ServiceAsk.frame(session, on.atOnce) };
    return cards.phone;
  }
  // the runs of every car that the game systems changed; and the cards that wait, for the Director's page
  let runs: { of: string; list: Record<string, SF.RallyPhoneRun[]> | null } | null = null;
  function effectsNow(): Record<string, SF.RallyPhoneRun[]> | null {
    if (!session || !(byPhone().service || (settings().phoneEffects === true && S.pages(settings().livePages).mycar))) return null;
    const key = `${sid}|${session.version()}`;
    if (runs?.of !== key) runs = { of: key, list: PhoneRun.of(session.scene()) };
    return runs.list;
  }
  const asksNow = () => (session && byPhone().service ? ServiceAsk.list(session) : null);
  // the plugin widgets on the screens that are on, also in their playlists: asked for here, because only this window may ask a plugin
  function pluginsNow(): Record<string, SF.RallyPluginView> | null {
    if (!frame || typeof PluginDisplayClient === 'undefined' || typeof LiveShow === 'undefined') return null;
    const list = set.screens.filter(s => s.on).flatMap(s => [s.layout, ...(s.playlist ? s.items.map(x => x.layout) : [])].map(id => ({ widgets: LiveShow.layout(id)?.widgets, stage: s.stage }))); // prettier-ignore
    return PluginDisplayClient.rallyViews(list, { rally: frame, nowUs: nowUs() });
  }
  function tick() {
    const s = typeof HallControl !== 'undefined' ? HallControl.session() : null,
      now = performance.now();
    if (s !== session) {
      session = s;
      frames = null;
      frame = null;
      version = -1;
      recordsOf = null;
      records = [];
      if (s) {
        sid = s.hall.event().id + '|' + Math.random().toString(36).slice(2, 8);
        frames = RallyFrame.create({
          hall: s.hall,
          records: recordsNow,
          devices: devicesNow,
          phone: phoneNow,
          effects: effectsNow,
          asks: asksNow,
          desk: () => HallChoices.forPhones(settings()),
          plugins: pluginsNow,
          ...HallPeople.source(s.hall.event),
          zoneMin: -new Date().getTimezoneOffset()
        });
        opened(s.hall.event().id);
      } else out.stop();
      tell('frame');
    }
    if (!s || !frames) return;
    if (s.version() === version && now - lookedMs < LOOK_MS) return;
    version = s.version();
    lookedMs = now;
    const f = frames.frame(s.clock.nowUs()),
      fresh = f !== frame;
    frame = f;
    if (typeof state !== 'undefined') state.rally = { frame: f, nowUs }; // (for whatever draws a rally widget in this window)
    out.push(sid, f, now, s.clock.rate());
    if (fresh) tell('frame');
  }
  const nowUs = () => session?.clock.nowUs() ?? 0;

  // ---- the screens of the event ----
  async function apply() {
    if (api.screensApply) take(await api.screensApply({ screens: set.screens, paused: set.paused }));
  }
  function take(s: SF.LiveScreensState | null | undefined) {
    if (!s) return;
    screens = s;
    // (a screen without a monitor of its own got one: it stays there from now on)
    for (const x of set.screens) {
      const d = !x.monitor && x.kind === 'window' && s.displays.find(y => y.id === s.screens.find(z => z.id === x.id)?.displayId);
      if (d && !d.main) {
        x.monitor = S.monitorOf(d);
        save();
      }
    }
    tell('screens');
  }
  function save() {
    if (saving) clearTimeout(saving);
    saving = setTimeout(async () => {
      saving = null;
      try {
        const now = await api.setSettings({ liveScreens: S.put(settings().liveScreens, set) });
        if (typeof state !== 'undefined') state.settings = now;
        await toEvent();
      } catch (e) {
        console.error('The live screens could not be saved:', e);
      }
    }, SAVE_MS);
  }
  // The record of the event has the screens too (screenset.ts forEvent). A rally that is not stored (the demo, a practice) has no record.
  let written = '';
  async function toEvent() {
    const { eventId } = set,
      screens = S.forEvent(set),
      text = JSON.stringify([eventId, screens]);
    if (!eventId || text === written || !(await api.getRecord!('events', eventId))) return;
    await api.update('events', eventId, { screens });
    written = text;
  }
  async function fromEvent(eventId: string) {
    const before = set;
    try {
      const rec = (await api.getRecord!('events', eventId)) as { screens?: unknown } | null;
      if (set !== before || !rec) return; // (something was changed meanwhile, or another rally was opened)
      if (Array.isArray(rec.screens)) {
        set = S.fromEvent(eventId, rec.screens, set);
        written = JSON.stringify([eventId, S.forEvent(set)]);
      } else if (set.screens.length) save();
    } catch (e) {
      console.error('The screens of the event could not be read:', e);
    }
  }
  // an event opens: its own screens, and the ones that open with it
  async function opened(eventId: string) {
    if (set.eventId !== eventId) {
      const mine = S.setOf(settings().liveScreens, eventId);
      // (screens that were made before any rally was open go with the first one; the demo only borrows them)
      set = !mine.screens.length && (!set.eventId || set.eventId.startsWith('demo-')) && set.screens.length ? { ...set, eventId } : mine;
    }
    await fromEvent(eventId);
    if (set.eventId !== eventId) return;
    set = { ...set, screens: set.screens.map(s => ({ ...s, on: s.kind === 'browser' ? s.on : s.auto })) };
    tell('screens');
    await apply();
  }
  /** changes the screens: f gets a copy to change. They are saved, and the windows follow. */
  function change(f: (s: SF.LiveScreenSet) => void) {
    const next = structuredClone(set);
    f(next);
    set = { ...S.cleanSet(next), eventId: set.eventId };
    save();
    tell('screens');
    return apply();
  }

  // ---- the network ----
  function networkSoon() {
    if (netTimer) return;
    netTimer = setTimeout(() => {
      netTimer = null;
      readNetwork();
    }, 150);
  }
  async function readNetwork(): Promise<Network> {
    try {
      net = { ...NO_NET, ...(api.screensNetwork ? await api.screensNetwork() : {}) };
    } catch (e) {
      console.error('The network could not be read:', e);
    }
    tell('network');
    return net;
  }

  // ---- in short, for the button and the lights ----
  const showing = () => 1 + set.screens.filter(s => screens.screens.find(x => x.id === s.id)?.state === 'showing').length; // (1: the main window)
  // how it is with the screens, in words. A screen that is switched on is only called showing when its page is there.
  function stateWords(): string {
    const at = (state: SF.LiveScreenStatus['state']) =>
        set.screens.filter(s => s.on && screens.screens.find(x => x.id === s.id)?.state === state).length,
      n = showing();
    if (n === set.screens.length + 1) return 'all showing';
    const gone = at('stuck') + at('waiting');
    return [`${n} showing`, at('opening') ? `${at('opening')} opening` : '', gone ? `${gone} not there` : ''].filter(Boolean).join(', ');
  }
  const phones = () => net.viewers.filter(v => v.view !== 'screen').length;
  function counts() {
    const n = showing(),
      p = phones();
    return { screens: n, phones: p, text: net.on ? `${n} + ${p}` : String(n), air: !!session && (n > 1 || p > 0) };
  }
  const troubles = () => S.troubles(set, screens, id => (typeof LiveShow !== 'undefined' ? LiveShow.needsStage(id) : false));

  function boot() {
    if (timer || !api.screensApply) return;
    const last = S.cleanStore(settings().liveScreens).sets[0];
    // (no rally is open yet: the screens of the last one are there to look at, and none opens by itself)
    if (last) set = { ...last, screens: last.screens.map(s => ({ ...s, on: s.kind === 'browser' && s.on })) };
    api.onScreens((m: { state?: SF.LiveScreensState; closed?: string; network?: boolean }) => {
      if (m.state) take(m.state);
      if (m.closed) change(s => s.screens.forEach(x => x.id === m.closed && (x.on = false)));
      if (m.network) networkSoon();
    });
    api.onRallyAgain(() => out.again());
    api.onRallyPhone((c: SF.RallyPhoneCommand | SF.RallyPhoneCard) =>
      'card' in c ? ServiceAsk.run(HallControl.session(), c, byPhone()) : HallPhone.run(HallControl.session(), c, HallControl.callAgain)
    );
    // (the card in Hall Control names the screens that are on)
    HallControl.setScreens(() => ['Main · Hall Control', ...set.screens.filter(s => screens.screens.find(x => x.id === s.id)?.state === 'showing').map(s => `Screen ${s.no} · ${S.label(s, LiveShow.nameOf)}`), ...(phones() ? [`LAN · ${phones()} ${phones() === 1 ? 'phone' : 'phones'}`] : [])]); // prettier-ignore
    timer = setInterval(tick, TICK_MS);
    api.screensRefresh().then(take).then(apply, (e: unknown) => console.error('The monitors could not be read:', e)); // prettier-ignore
    readNetwork();
  }

  const pub = {
    boot,
    tick,
    frame: () => frame,
    nowUs,
    rate: () => session?.clock.rate() ?? 1,
    set: () => set,
    state: () => screens,
    change,
    take,
    network: () => net,
    readNetwork,
    counts,
    stateWords,
    troubles,
    onChange(f: (what: 'frame' | 'screens' | 'network') => void) {
      listeners.add(f);
      return () => void listeners.delete(f);
    }
  };
  root.LiveHost = pub;
  if (typeof module !== 'undefined') module.exports = pub;
  return pub;
})(typeof window !== 'undefined' ? window : globalThis);
declare var LiveHost: typeof LiveHostLib;
