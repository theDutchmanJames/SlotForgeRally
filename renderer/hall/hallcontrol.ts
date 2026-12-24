// Hall Control (SlotForge Rally): the screen the organiser runs a rally night from. It opens an event (or the hall that was open when the app stopped),
// shows the bar, the rotation, a Stage Desk per stage or one stage in focus, and turns keys and buttons into commands of the running hall (hallrun.ts).
// The hall goes on while another page is shown; the red tab and the race strip lead back. Only text that changed is written: a change redraws the parts
// that are different, a frame only the running clocks.
const HallControlLib = (function (root: any) {
  // any: the page's window, which the module hangs its global on
  type Session = ReturnType<typeof HallRun.create>;
  type Desk = ReturnType<typeof StageDesk.create>;
  const T = HallText,
    D = StageDesk;
  const { esc } = T;
  const SIZE_KEY = 'sf-hall-monitor',
    VOICE_KEY = 'sf-hall-voice',
    SECOND_US = 1e6;
  const by = 'Director';

  let session: Session | null = null,
    pending: SF.HallCheckpoint | null = null, // the hall that was open when the app stopped
    store: SF.HallStore | null = null,
    focus = 1,
    /** the stage that is shown big, or null: all of them */
    zoom: number | null = null,
    monitor = 'hide',
    voice = true,
    page: HTMLElement | null = null,
    desks: Desk[] = [],
    scene: SF.HallScene | null = null,
    drawn = -1,
    asked = -1, // (the cards from the phones: serviceask.ts)
    drawnUs = 0,
    frameId = 0,
    bars: { row: Map<number, HTMLElement>; live: [Element, string][] } = { row: new Map(), live: [] },
    menu: HTMLElement | null = null,
    unphoto: (() => void) | null = null,
    noStorage = '', // what to do when the rally storage is not there
    screens: () => string[] = () => [];
  const keep = (key: string, value?: string): string | null => {
    try {
      if (value !== undefined) localStorage.setItem(key, value);
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  };
  // (boot() looks for the rally storage of the app; before that, and in a check, there is only memory)
  const theStore = () => (store ??= HallStore.memory());
  const active = () => !!session;
  const shown = () => !!page && page.isConnected;

  // ---- opening and closing ----
  interface OpenOptions {
    event?: SF.RallyEvent;
    rulebook?: unknown;
    runs?: SF.RallyRunRecord[];
    /** a hall as it was (a checkpoint, or the frozen scene of a check) */
    snapshot?: SF.RallyHallSnapshot;
    clock?: SF.HallClock;
    /** for the checks: other settings, the luck of the virtual hall */
    timing?: Partial<SF.HallTimingOptions>;
    records?: SF.HallRecords;
    store?: SF.HallStore;
    /** save every run of the hall, not only the new ones */
    saveAll?: boolean;
    focus?: number;
    voice?: boolean;
  }
  async function open(o: OpenOptions, changed: readonly string[] = []): Promise<Session> {
    if (session) throw new Error('A rally is already open in Hall Control.');
    if (o.store) store = o.store;
    const wall = Date.now(),
      clock = o.clock || HallRun.clock({ wall, us: o.snapshot?.wallAt0 ? Math.max(o.snapshot.nowUs, (wall - o.snapshot.wallAt0) * 1000) : 1e6 }),
      hall = o.snapshot ? RallyHall.restore(o.snapshot.wallAt0 ? o.snapshot : { ...o.snapshot, wallAt0: clock.wall() - clock.nowUs() / 1000 }, clock.nowUs()) : RallyHall.create({ event: o.event!, rulebook: o.rulebook, runs: o.runs, nowUs: clock.nowUs(), wall: clock.wall() }); // prettier-ignore
    return begin(hall, clock, o, changed);
  }
  function begin(
    hall: Session['hall'],
    clock: SF.HallClock,
    o: OpenOptions,
    changed: readonly string[],
    audit: { savedAudit?: number; unsavedAudit?: readonly string[] } = {}
  ): Session {
    const event = hall.event(),
      timing: SF.HallTimingOptions = { settings: () => state.settings || {}, press: HallDevices.keyboard.press, ...o.timing };
    StageSources.setProvider(providerOf(hall, event));
    session = HallRun.create({ hall, clock, store: theStore(), timing, by, photos: HallPeople.photos, ...(typeof ScreenMeter !== 'undefined' ? { meter: ScreenMeter.hall } : {}), ...(o.records ? { records: o.records } : {}), ...audit }); // prettier-ignore
    if (o.voice !== undefined) voice = o.voice;
    session.onNotices(heard);
    if (typeof ScreenMeter !== 'undefined') ScreenMeter.opened();
    unphoto?.();
    unphoto = HallPeople.onChange(() => session?.touch()); // (the faces of the drivers are read a moment later)
    commentary();
    session.start(o.saveAll ? 'all' : changed);
    hardware();
    void StageHwView.load();
    pending = null;
    zoom = null;
    focus = o.focus && event.stages.some(s => s.stage === o.focus) ? o.focus : event.stages[0]?.stage || 1;
    drawn = -1;
    scene = null;
    finalSeen = null;
    tellMain();
    clearInterval(telling);
    telling = setInterval(tellMain, 100);
    if (typeof addEventListener === 'function') addEventListener('beforeunload', hold);
    loop();
    return session;
  }
  // ---- what the main process knows of it (rally-guard.ts): which rally is open, and the cars on its stages ----
  let told = '',
    telling: any = null; // any: an interval's id (the page and Node have different ones)
  function tellMain() {
    if (typeof api === 'undefined' || !api.rallyOpen) return;
    const e = session?.hall.event(),
      m: SF.RallyOpen | null = e
        ? {
            eventId: e.id,
            name: e.name,
            cars: e.stages
              .flatMap(({ stage }) => session!.desksOf(stage))
              .flatMap(({ stage, state, entryId }) => {
                const id = ['Practice', 'Ready', 'Countdown', 'JumpStart', 'Running'].includes(state) ? entryId : null;
                return id ? [{ stage, no: String(e.entries.find(x => x.entryId === id)?.no ?? '?'), driving: ['Practice', 'Ready', 'Countdown', 'JumpStart', 'Running'].includes(state!) }] : []; // prettier-ignore
              })
          }
        : null,
      now = JSON.stringify(m);
    if (now === told) return;
    told = now;
    api.rallyOpen(m);
  }
  /** the page is not loaded again while a rally is open (main.ts reloadGuard says why); closing the app is asked for there */
  const hold = (e: Event) => e.preventDefault();
  /** before the app closes: the last results and where every stage is go to the storage. '' or what is not saved */
  async function flush(): Promise<string> {
    const s = session;
    if (!s) return '';
    const why = await s.secure();
    await s.checkpoint();
    return why;
  }
  // ---- the devices ----
  let wasDevices = '', // how the sources were when the page was drawn last
    ownVirtual = false; // the virtual hall came on for this rally
  // the stages of tonight for the Timing Desk, the sensor test and the Status Light
  function providerOf(hall: Session['hall'], event: SF.RallyEvent): SF.StageProvider {
    return {
      list: () => session?.timing?.stages || event.stages.map(HallTiming.own),
      title: () =>
        scene?.standings.after ? `${scene.event.name} · after stage ${scene.standings.after} of ${scene.standings.of}` : event.name,
      rulebook: hall.rulebook,
      overrides: () => hall.event().overrides,
      fallback: HallTiming.fallback(event),
      mayChange: stage => session?.mayChange(stage) || '',
      changed() {
        session?.rewire();
        hardware();
      },
      live: stage => (scene ? HallBar.stageLive(scene, stage, session!.clock.nowUs()) : null)
    };
  }
  // a device came, went or feels different: the desks, the bar and the light say so
  function hardware() {
    if (!session?.timing) return;
    const now = JSON.stringify(session.timing.list()) + JSON.stringify(session.timing.stages.map(s => session!.timing!.of(s.stage)));
    if (now === wasDevices) return;
    wasDevices = now;
    if (
      !HallDevices.virtual.isOn() &&
      !ownVirtual &&
      session.hall.event().simulated &&
      session.timing.list().some(x => x.id === VirtualHall.ID)
    ) {
      ownVirtual = true;
      return HallDevices.virtual.set(true); // (tells its change: this is called again)
    }
    session.touch();
  }
  // an event of the storage, as far as it has been run
  // (one that was still open when the app stopped goes on from there: only the checkpoint knows what was not saved)
  async function openStored(eventId: string): Promise<void> {
    const c = await theStore().loadCheckpoint(eventId).catch(() => null); // prettier-ignore
    if (c && c.snapshot?.event?.state !== 'final') {
      pending = c;
      return resume();
    }
    const snapshot = await theStore().loadEvent(eventId);
    if (!snapshot) throw new Error('This rally is not in the storage any more.');
    await open({ snapshot });
  }
  // the hall that was open when the app stopped
  async function resume(): Promise<void> {
    if (session) return;
    const known = !!pending,
      c = await lastCheckpoint();
    if (!c && known) throw new Error('This rally is not in the storage any more.');
    if (!c) return;
    const stored = await storedOf(c);
    if (session) return;
    const wall = Date.now(),
      clock = HallRun.clock({ wall, us: Math.max(c.snapshot.nowUs, (wall - c.snapshot.wallAt0) * 1000) }),
      r = HallRun.resume(c, clock.nowUs(), wall, stored),
      s = begin(r.hall, clock, {}, [...r.changed, ...r.cars.filter(x => x.was === 'running').map(x => `${x.entryId}@${x.stage}`)], { savedAudit: r.savedAudit, unsavedAudit: r.unsaved }); // prettier-ignore
    for (const x of r.cars) {
      const no = s.hall.event().entries.find(e => e.entryId === x.entryId)?.no;
      s.say(x.stage, x.was === 'running' ? `The app stopped while car ${no} was running: call it again, or type its stopwatch time.` : `The app stopped: car ${no} is called again.`, 'warn', 120 * SECOND_US); // prettier-ignore
    }
    for (const id of r.other) {
      const at = id.lastIndexOf('@'),
        no = s.hall.event().entries.find(e => e.entryId === id.slice(0, at))?.no;
      s.say(Number(id.slice(at + 1)), `The database had another result of car ${no} on this stage, and that one is kept: check it.`, 'warn', 120 * SECOND_US); // prettier-ignore
    }
  }
  // the checkpoint as it is stored now (a driver can have been merged, or the rally deleted, since the app started); the one of the start when it cannot be read
  async function lastCheckpoint(): Promise<SF.HallCheckpoint | null> {
    const was = pending;
    try {
      const c = await theStore().loadCheckpoint(was?.eventId);
      if (!c) pending = null;
      return c;
    } catch (e) {
      console.error('Hall Control could not read the hall that was open:', e);
      return was;
    }
  }
  // the event of a checkpoint in the storage; null: nothing of it is there, or it cannot be read (everything is saved again then: that does no harm)
  const storedOf = (c: SF.HallCheckpoint) =>
    theStore()
      .loadEvent(c.eventId)
      .catch(e => (console.error('Hall Control could not read the saved rally:', e), null));
  /** keep: the hall is offered again (what could not be saved is only in its checkpoint) */
  async function close(keep = false): Promise<void> {
    if (!session) return;
    const s = session;
    ServicePark.close();
    await s.stop(!keep);
    cancelAnimationFrame(frameId);
    race?.dispose();
    race = null;
    calls?.stop();
    calls = null;
    session = null;
    if (typeof ScreenMeter !== 'undefined') ScreenMeter.closed();
    wasDevices = '';
    if (ownVirtual) HallDevices.virtual.set(false);
    ownVirtual = false;
    StageSources.setProvider(HallDevices.database);
    void StageHwView.load();
    scene = null;
    page = null;
    desks = [];
    clearInterval(telling);
    if (typeof removeEventListener === 'function') removeEventListener('beforeunload', hold);
    tellMain();
    await findPending();
  }
  // the newest hall that was open and was not closed
  async function findPending(): Promise<void> {
    try {
      const c = await theStore().loadCheckpoint();
      if (!session) pending = c && c.snapshot?.event?.state !== 'final' ? c : null;
    } catch (e) {
      console.error('Hall Control could not read the hall that was open:', e);
    }
  }
  // at the start of the app: is there a hall to go on with?
  async function boot(): Promise<void> {
    Devices.onChange(hardware);
    monitor = keep(SIZE_KEY) || 'hide';
    voice = keep(VOICE_KEY) !== 'off';
    try {
      const found = await HallStore.choose(
        typeof api !== 'undefined' ? (api as any) : null,
        typeof indexedDB !== 'undefined' ? indexedDB : null
      ); // any: the preload calls, looked up by name
      store = found.store;
      noStorage = found.why;
    } catch (e) {
      console.error('Hall Control could not find its storage:', e);
    }
    await findPending();
  }

  // ---- the voice ----
  // The commentary (rallycalls.ts): the Audio Set chosen for the hall says the notices, each stage in its turn. One frame serves it.
  let calls: ReturnType<typeof RallyCalls.create> | null = null;
  function commentary() {
    const s = session!,
      frames = RallyFrame.create({ hall: s.hall, ...HallPeople.source(s.hall.event) });
    calls = RallyCalls.create({
      frame: () => (session ? frames.frame(s.clock.nowUs()) : null),
      on: () => voice,
      driverOf: id => s.hall.event().entries.find(e => e.entryId === id)?.driverId
    });
    calls.look();
    if (typeof api !== 'undefined')
      RallyRecords.audioSet(s.hall.cfg(), state.settings?.hallAudioSet, id => api.getRecord!('audiosets', id))
        .then(r => r && session === s && calls?.use(Sound.normalize(r)))
        .catch(e => console.error('The Audio Set of the hall:', e));
  }
  const speak = (text: string) => calls?.free(text);
  const callText = (stage: number, id: string | null | undefined) => {
    const e = session!.hall.event().entries.find(x => x.entryId === id),
      s = session!.hall.event().stages.find(x => x.stage === stage);
    return e ? `Car ${e.no}, ${T.nameOf(e)}, to the line of stage ${stage}, ${s?.name}.` : '';
  };
  function heard(list: SF.RallyNotice[]) {
    calls?.hear(list);
    for (const n of list) {
      // (a change on a stage that is not shown big flashes its tile)
      if (zoom && n.stage !== zoom && page) flash(n.stage);
    }
  }
  function flash(stage: number) {
    const b = page!.querySelector(`.rh-gsel [data-zoom="${stage}"]`);
    b?.classList.remove('rh-flash');
    requestAnimationFrame(() => b?.classList.add('rh-flash'));
  }

  // ---- what the keys and the buttons do ----
  function fail(stage: number, text: string) {
    session!.say(stage, text, 'bad');
  }
  async function call(stage: number, entryId: string) {
    const o = session!.command(stage, 'call', { entryId });
    if (!o.error) return;
    // (the rotation or scrutineering is in the way: the Director may let it happen, and says so)
    const sc = session!.scene(focus),
      group = sc.entry(entryId)?.groupId,
      home = sc.where.find(w => w.group && w.group === group && w.stage !== stage && w.done < w.of);
    // (the rotation takes a group to have left a stage as soon as one of its cars has a result on a later one)
    const warn = home ? `\n\nGroup ${group} still has cars to run on stage ${home.stage}. When stage ${stage} comes later in its plan, the group counts as gone from stage ${home.stage} after this run.` : ''; // prettier-ignore
    const ok = await Dialog.confirm(o.error + warn + '\n\nThe Director can call the car anyway. That is written in the audit trail.', { title: 'Call it anyway?', ok: 'Call the car', cancel: 'Leave it' }); // prettier-ignore
    if (!ok || !session) return;
    const again = session.command(stage, 'call', { entryId, override: true, reason: o.error });
    if (again.error) fail(stage, again.error);
  }
  async function pickCar(stage: number) {
    const d = session!.desk(stage)?.data;
    if (!d || !['Idle', 'CarCalled'].includes(d.state)) return fail(stage, 'Another car can be called when this one is done.');
    const id = await HallPads.callCar(session!.scene(focus), stage);
    if (!id || !session) return;
    if (session.desk(stage)?.data.state === 'CarCalled') session.command(stage, 'skip');
    await call(stage, id);
  }
  async function typed(stage: number) {
    const d = session!.desk(stage)!.data,
      // (the car on the desk; in practice and on a free stage the time is for another car: a time card)
      own = ['CarCalled', 'Ready', 'Running', 'Void'].includes(d.state) ? d.entryId : null,
      r = await HallPads.typeTime(session!.scene(focus), stage, own);
    if (!r) {
      if (!own && session && !HallPads.openCars(session.scene(focus), stage).length) fail(stage, 'Every car has a result on this stage.');
      return;
    }
    if (!session) return;
    let o: SF.RallyDeskOutput;
    if (typeof r.us === 'number' && own) o = session.command(stage, 'typeTime', { us: r.us, from: r.from, reason: r.reason });
    else if (own && ['Running', 'Ready'].includes(session.desk(stage)!.data.state)) {
      // (a car on its way: the desk ends the run)
      const running = session.desk(stage)!.data.state === 'Running';
      o = r.us === 'DNF' && running ? session.command(stage, 'dnf', { reason: r.reason }) : session.command(stage, 'breakdown', { reason: r.reason }); // prettier-ignore
    } else {
      o = session.take(session.hall.typeTimes([{ entryId: r.entryId, stage, us: r.us }], r.from, r.reason, session.ctx()));
      if (!o.error && own && session.desk(stage)!.data.state === 'CarCalled') session.command(stage, 'skip');
    }
    if (o.error) fail(stage, o.error);
  }
  async function timeCards(stage: number) {
    const r = await HallPads.timeCards(session!.scene(focus), stage);
    if (!r || !session) return;
    const o = session.take(session.hall.typeTimes(r.list, 'timeCard', r.reason, session.ctx()));
    if (o.error) fail(stage, o.error);
    else session.say(stage, `${T.plural(r.list.length, 'time card')} saved.`);
  }
  async function cap(stage: number, id: SF.HallCapId) {
    if (!session) return;
    const c = D.caps(session.scene(focus), stage).find(x => x.id === id);
    if (!c?.does) return;
    if ('commands' in c.does) {
      const d = session.desk(stage)!.data,
        first = c.does.commands[0];
      if (first === 'next' && d.state === 'Idle') {
        const next = session.scene(focus).view.desks.find(x => x.stage === stage)?.next[0];
        if (next) return call(stage, next);
      }
      if (first === 'call' && d.entryId) return call(stage, d.entryId);
      const o = session.commands(stage, c.does.commands);
      if (o.error) fail(stage, o.error);
      return;
    }
    switch (c.does.pad) {
      case 'call':
        return pickCar(stage);
      case 'callAgain':
        return speak(callText(stage, session.desk(stage)!.data.entryId));
      case 'review':
        return review(session.scene(focus).view.desks.find(x => x.stage === stage)!.runId!);
      case 'type':
        return typed(stage);
      case 'note': {
        const n = await HallPads.note(session.scene(focus), stage);
        if (n && session) addNote(stage, n.kind, n.text);
        return;
      }
      case 'rerun': {
        const r = await HallPads.rerun(session.scene(focus), stage);
        if (!r || !session) return;
        const o = session.command(stage, r.how, { reason: r.reason });
        if (o.error) fail(stage, o.error);
      }
    }
  }
  function addNote(stage: number, kind: SF.RallyNote['kind'], text: string) {
    const o = session!.command(stage, 'note', { kind, text });
    if (o.error) fail(stage, o.error);
    else session!.say(stage, 'Note saved with this run.');
  }
  function review(
    runId: string,
    mode?: Parameters<typeof RunReview.open>[2] extends infer M | undefined ? (M extends { mode?: infer X } ? X : never) : never
  ) {
    // prettier-ignore
    if (session) RunReview.open(session, runId, { ...(mode ? { mode } : {}), onAudit: () => void auditTrail() });
  }
  async function hallStop() {
    if (!session) return;
    const ok = await Dialog.confirm('Every stage loses its power and every countdown is aborted. A car that is running keeps its clock: continue it, or give it a re-run.', { title: 'Stop the whole hall?', ok: 'Stop the hall', cancel: 'Keep running', danger: true }); // prettier-ignore
    if (ok && session) session.take(session.hall.hallStop(session.ctx()));
  }
  async function nextSlot() {
    if (!session) return;
    const hall = session.hall,
      e = hall.event(),
      go = RallyRotation.canAdvance(e, e.slot || 1, hall.results(), hall.cfg());
    if (!e.rotation) return fail(focus, 'This rally has no rotation.');
    if (go.last) return fail(focus, 'This is the last slot.');
    // (also the cars whose group went on without them: nobody calls those by itself)
    const sc = session.scene(focus),
      cars = (ids: readonly string[]) => `car ${ids.map(id => sc.entry(id)?.no ?? '?').join(', ')}`,
      waits = go.busy.map(b => `Group ${b.group} still has to run ${cars(hall.order(b.stage).filter(id => !hall.results().some(r => r.entryId === id && r.stage === b.stage && r.status)))} on stage ${b.stage}.`), // prettier-ignore
      lost = [...new Set(sc.view.leftBehind.map(x => x.stage))].map(n => `Stage ${n} was left without ${cars(sc.view.leftBehind.filter(x => x.stage === n).map(x => x.entryId))}: call it there with "Call another car…".`), // prettier-ignore
      left = [...waits, ...lost].join('\n');
    if (left && !(await Dialog.confirm(`${left}${waits.length ? '\n\nA group stays on its stage until its cars are done; the next group waits for it.' : ''}`, { title: `Start slot ${e.slot + 1}?`, ok: `Start slot ${e.slot + 1}`, cancel: 'Not yet' }))) return; // prettier-ignore
    if (!session) return;
    const o = session.take(hall.nextSlot(session.ctx()));
    if (o.error) return fail(focus, o.error);
  }
  function announce() {
    if (session) calls?.say('rstandings', { standings: HallRun.standingsText(session.scene(focus)) });
  }
  async function fullScreen() {
    if (!page) return;
    if (document.fullscreenElement) return void document.exitFullscreen();
    if (monitor === 'hide') setMonitor('l');
    await (page.querySelector('[data-monitor]') as HTMLElement)?.requestFullscreen?.().catch(e => console.error('Full screen:', e));
  }
  async function auditTrail(all = false) {
    if (!session) return;
    const sc = session.scene(focus),
      list = session.hall.audit(),
      last = AuditTrail.lines(list).find(a => a.correctionId && !a.undoneBy && a.action !== 'undo');
    const foot = `<button type="button" class="btn sm ghost" data-undo${last ? '' : ' disabled'}>${T.ico('undo')}Undo last</button><button type="button" class="btn sm ghost" data-print>${T.ico('pdf')}Print</button><button type="button" class="btn sm ghost" data-all>${all ? 'Only the changes' : 'Everything'}</button>`; // prettier-ignore
    await HallPads.show(
      'Audit trail',
      `Every change tonight · who, when, why · ${sc.event.name}`,
      AuditTrail.table(list, sc, all),
      foot,
      (b, box) => {
        if ('undo' in b.dataset) undoLast().then(done => void (done && (box.close(), auditTrail(all))));
        else if ('all' in b.dataset) (box.close(), auditTrail(!all));
        else if ('print' in b.dataset) print();
        else if (b.dataset.run) (box.close(), review(b.dataset.run));
      }
    );
  }
  async function print() {
    if (!session || typeof api === 'undefined' || !api.exportPdf) return;
    try {
      const r = await api.exportPdf(AuditTrail.paper(session.hall.audit(), session.scene(focus)), 'Audit trail.pdf');
      if (r?.path) await Dialog.alert('Saved to ' + r.path);
    } catch (e) {
      await Dialog.alert('Could not make the PDF: ' + (e as Error).message);
    }
  }
  async function undoLast(): Promise<boolean> {
    if (!session) return false;
    const sc = session.scene(focus),
      last = AuditTrail.lines(session.hall.audit()).find(a => a.correctionId && !a.undoneBy && a.action !== 'undo');
    if (!last) return false;
    const ok = await Dialog.confirm(`${AuditTrail.words(last, sc)}${AuditTrail.stagesBack(session.hall.undoStages(last.id))}\n\nThe change stays in the audit trail, marked as undone.`, { title: 'Undo the last change?', ok: 'Undo it', cancel: 'Keep it' }); // prettier-ignore
    if (!ok || !session) return false;
    const o = session.take(session.hall.undo(last.id, session.ctx()));
    if (o.error) await Dialog.alert(o.error);
    return !o.error;
  }
  async function closeStage(stage: number) {
    const s = session!,
      d = s.desk(stage)!.data;
    if (d.state === 'Closed') return void s.command(stage, 'reopen');
    let o = s.command(stage, 'close');
    if (
      o.error &&
      d.state === 'Idle' &&
      (await Dialog.confirm(`${o.error}\n\nClose the stage anyway?`, {
        title: `Close stage ${stage}?`,
        ok: 'Close it',
        cancel: 'Keep it open'
      }))
    )
      // prettier-ignore
      o = s.command(stage, 'close', { force: true, reason: 'Closed by the Director' });
    else if (o.error && d.state === 'Idle') return;
    if (o.error) fail(stage, o.error);
  }
  const closeAnyway = (why: string) => Dialog.confirm(why, { title: 'Not everything is saved', ok: 'Close anyway', cancel: 'Stay', danger: true }); // prettier-ignore
  async function leave() {
    if (!session) return;
    const left = session.scene(focus).view.runsLeft,
      ok = await Dialog.confirm(left ? `${T.plural(left, 'run')} still to drive. ${session.unsaved() ? 'Not all results are saved yet: that is tried once more first. After that' : 'The results so far are saved, but'} Hall Control forgets where every stage was.` : `Every run has a result${session.unsaved() ? '. Not all of it is saved yet: that is tried once more first.' : ', and all of it is saved.'}`, { title: 'Close this rally?', ok: 'Close the rally', cancel: 'Stay', danger: left > 0 }); // prettier-ignore
    if (!ok || !session) return;
    const s = session,
      why = await s.secure(),
      keep = !!why && !s.filed();
    if (why && !(await closeAnyway(why + (keep ? '\n\nHome will offer to go on with this rally, with everything that is not saved.' : ''))))
      return;
    if (session !== s) return;
    await close(keep);
    state.tab = 'home';
    render();
  }

  // ---- Tools ----
  function tools(button: HTMLElement) {
    if (menu) return closeMenu();
    const s = session!,
      closed = s.desk(focus)?.data.state === 'Closed',
      item = (id: string, text: string, sub = '') => `<button type="button" role="menuitem" data-tool="${id}"><b>${esc(text)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</button>`; // prettier-ignore
    menu = document.createElement('div');
    menu.className = 'rh rh-menu';
    menu.setAttribute('role', 'menu');
    menu.innerHTML = `<h4>Stage ${focus}</h4>${item('pick', 'Call another car…', 'Shift+C · any car that still has to run here')}${item('cards', 'Paper time cards…', 'type a stack of cards in one go')}${item('close', closed ? 'Reopen this stage' : 'Close this stage', closed ? '' : 'every run done: power off')}<h4>Hall</h4>${item('results', 'Results…', 'standings, matrix, awards, export')}${item('check', 'Final check…', 'make the results final')}${item('audit', 'Audit trail…', 'every change, who and why')}${ServicePark.tools(
      s.hall.cfg()
    )
      .map(t => item(...t))
      .join(
        ''
      )}${item('rotation', 'The whole rotation…')}${item('voice', voice ? 'Voice calls: on' : 'Voice calls: off', 'calls cars and groups aloud')}${item('leave', 'Close this rally…', 'when the night is over')}`;
    document.body.appendChild(menu);
    const r = button.getBoundingClientRect();
    menu.style.top = Math.round(r.bottom + 6) + 'px';
    menu.style.right = Math.max(8, Math.round(innerWidth - r.right)) + 'px';
    (menu.querySelector('button') as HTMLElement).focus();
    menu.onclick = (ev: MouseEvent) => {
      const id = (ev.target as HTMLElement).closest('[data-tool]')?.getAttribute('data-tool');
      if (!id) return;
      closeMenu();
      if (id === 'pick') pickCar(focus);
      else if (id === 'cards') timeCards(focus);
      else if (id === 'close') closeStage(focus);
      else if (id === 'results' || id === 'check') RallyResults.open({ page: id === 'check' ? 'check' : 'standings' });
      else if (id === 'audit') auditTrail();
      else if (id === 'service' || id === 'weather') ServicePark.open(s, { tab: id });
      else if (id === 'damage') ServicePark.damage(s);
      else if (id === 'rotation') HallPads.show('Group rotation', s.hall.event().name, RotationStrip.table(s.scene(focus)));
      else if (id === 'voice') keep(VOICE_KEY, (voice = !voice) ? 'on' : 'off');
      else if (id === 'leave') leave();
    };
  }
  function closeMenu() {
    menu?.remove();
    menu = null;
  }

  // ---- the page ----
  const kbd = (id: SF.HallKeyId) => `<kbd>${T.esc(HallKeys.keyOf(id) || '–')}</kbd>`;
  const hints = () => [
    ['Focus', '<kbd>Ctrl 1</kbd>…<kbd>Ctrl 5</kbd> or click'],
    ['Focused desk', `${kbd('call')} call ${kbd('practice')} practice ${kbd('start')} start ${kbd('stop')} stop ${kbd('max')} max time ${kbd('accept')} accept ${kbd('rerun')} re-run ${kbd('next')} next ${kbd('note')} note ${kbd('type')} time`], // prettier-ignore
    [
      'Timing backup',
      '<kbd>F1</kbd>…<kbd>F5</kbd> one per stage, with <kbd>Ctrl Shift</kbd> take it back, with <kbd>Ctrl</kbd> type a time'
    ],
    ['Hall', `${kbd('slot')} next slot <kbd>Shift Esc</kbd> hall stop`],
    ['Help', '<kbd>Shift F1</kbd>']
  ];
  const at = (sel: string) => page!.querySelector(sel) as HTMLElement | null;
  function build() {
    const sc = scene!;
    race?.dispose();
    race = null;
    page!.className = `rh rh-hall-page${zoom ? ' rh-zoom' : ''}`;
    if (zoom) {
      page!.innerHTML = `<div class="rh-hb"><div class="rh-hb-flag" data-bar="stripe"></div></div><div class="rh-fbar"><span class="rh-gsel" role="group" aria-label="Which stage"><button type="button" data-zoom="0">All stages</button>${sc.event.stages.map(s => `<button type="button" data-zoom="${s.stage}" title="Stage ${s.stage} ${esc(s.name)}"${s.stage === zoom ? ' aria-current="true"' : ''}>${T.tile(s)}${s.stage === zoom ? esc(s.name) : ''}<i></i></button>`).join('')}</span><span class="muted">Other stages keep running; a change there flashes their tile.</span><span class="rh-end" data-bar="source"></span></div><div data-desk="${zoom}"></div>`;
      desks = [D.create(at('[data-desk]')!, zoom, true)];
    } else {
      page!.innerHTML = `<div class="rh-hb">${HallBar.frame(sc)}</div><div class="rh-rot" data-rotation>${RotationStrip.frame(sc)}</div><div class="rh-hall-body"><div class="rh-mon-row"><b>Run screen</b><small>The stages at a glance, for a second screen or a guest</small><span class="rh-seg2" role="group" aria-label="Size of the run screen">${[['hide', 'Hide'], ['s', 'S'], ['m', 'M'], ['l', 'L']].map(([id, t]) => `<button type="button" data-size="${id}">${t}</button>`).join('')}</span><button type="button" class="btn sm ghost icon" data-hall="screen" title="Full screen (F11)" aria-label="Full screen">${T.ico('screen')}</button></div><div class="rh-monitor" data-monitor></div><div class="rh-desks">${sc.event.stages.map(s => `<article data-desk="${s.stage}" aria-label="Stage ${s.stage} ${esc(s.name)}"></article>`).join('')}<aside class="rh-hall" data-card></aside></div><div class="rh-keys">${hints().map(([b, t]) => `<span><b>${b}</b> ${t}</span>`).join('')}</div></div>`; // prettier-ignore
      desks = ([...page!.querySelectorAll('[data-desk]')] as HTMLElement[]).map(el => D.create(el, Number(el.dataset.desk)));
      setMonitor(monitor, false);
    }
    bars = { row: new Map(([...page!.querySelectorAll('[data-bar="row"]')] as HTMLElement[]).map(el => [Number(el.dataset.stage), el])), live: [] }; // prettier-ignore
  }
  function setMonitor(size: string, save = true) {
    monitor = ['s', 'm', 'l'].includes(size) ? size : 'hide';
    if (save) keep(SIZE_KEY, monitor);
    const box = at('[data-monitor]');
    if (!box) return;
    box.hidden = monitor === 'hide';
    box.dataset.monitor = monitor;
    page!.querySelectorAll('[data-size]').forEach((b: HTMLElement) => b.setAttribute('aria-pressed', String(b.dataset.size === monitor)));
    raceScreen();
  }
  // the race screen: the Hall Control layout as a live screen shows it, and its buttons work here (liveshow.ts)
  let race: ReturnType<typeof LiveShow.create> | null = null;
  function raceScreen() {
    race?.dispose();
    race = null;
    const box = page && at('[data-monitor]');
    if (!box || monitor === 'hide' || typeof LiveShow === 'undefined') return;
    LiveHost.tick(); // (a hall that has just opened: its first frame)
    const screen = ScreenSet.clean({ id: 'race-screen', layout: 'rally-hall-control', finish: false })!;
    race = LiveShow.create(box, { screen, source: LiveHost, onCommand: (stage, name, lane) => void widget(stage, name, lane) });
  }
  // a run or hall button of a rally widget: what the same button of the desk does
  async function widget(stage: number, name: string, lane?: SF.RallyLane) {
    if (!session) return;
    if (lane) setLane(stage, lane); // (two cars at once: the button of that car)
    if (!stage) {
      (({ hallStop, nextSlot, announce }) as Record<string, () => unknown>)[name]?.();
      return;
    }
    const d = session.desk(stage)?.data;
    if (!d) return;
    const last = LiveHost.frame()?.stages.find(s => s.stage === stage)?.last,
      about = ['Finished', 'MaxTime', 'DNF'].includes(d.state) ? d.entryId : last?.entryId;
    if (name === 'penalty' || name === 'editTime') return about ? review(`${about}@${stage}`, name === 'penalty' ? 'penalty' : 'time') : undefined; // prettier-ignore
    if (name === 'call' || name === 'next' || name === 'rerun') return cap(stage, name);
    if (name === 'accept') return cap(stage, d.state === 'Finished' ? 'next' : 'accept');
    if (name === 'powerOff') {
      const how = d.state === 'Running' ? 'stop' : ['Countdown', 'Ready'].includes(d.state) ? 'abort' : d.state === 'Practice' ? 'endPractice' : null; // prettier-ignore
      const o = how && session.command(stage, how);
      if (o && o.error) return fail(stage, o.error);
      // (a rulebook with the power always on, or on after the finish, leaves it on there)
      return void session.take(session.hall.powerOff(stage, session.laneOf(stage), session.ctx()));
    }
    const o = session.command(stage, name as SF.RallyCommandName, name === 'dnf' ? { reason: 'Ended by the Director' } : {});
    if (o.error) fail(stage, o.error);
  }
  // the card in the last place: standings, progress, the latest results, the screens
  function cardHtml(sc: SF.HallScene): string {
    const how = sc.cfg.timing,
      st = sc.standings,
      top = st.rows.filter(r => r.pos !== null && !r.block).slice(0, 6),
      latest = sc.results.filter(r => r.status !== null && r.wall !== undefined && r.reason !== 'missed').sort((a, b) => b.wall! - a.wall!).slice(0, 4), // prettier-ignore
      list = screens();
    return `<div class="rh-hall-h"><b>Standings</b><span class="muted">${st.after ? `after stage ${st.after} of ${st.of}` : 'not started yet'}</span><span class="rh-stamp${st.stamp === 'final' ? ' rh-final' : ''}">${st.stamp}</span><button type="button" class="btn sm ghost rh-end" data-results>Results</button></div>
<div class="rh-stand">${top.length ? top.map((r, i) => `<button type="button" class="rh-str" data-car="${esc(r.entryId)}" title="Open the runs of this car"><span class="rh-pos${r.pos! <= 3 ? ` rh-p${r.pos}` : ''}">${r.pos}</span>${T.plate(r.no, true)}<span class="rh-nn">${esc(T.nameOf(sc.entry(r.entryId)))}</span>${T.badge(sc.event, r.classId, true)}<span class="rh-tt">${esc(i ? T.gap(r.gapUs, how) : RallyUnits.fmtTotal(r.totalUs, how))}</span></button>`).join('') : `<p class="muted">${FirstStage.eventWords(sc.event)}.</p>`}</div>
<div class="rh-prog"><div class="rh-l"><span>Event progress</span><span><b>${sc.view.runsDone}</b> / ${sc.view.runsDone + sc.view.runsLeft} runs</span></div><div class="rh-pbar">${sc.event.stages.map(s => ({ s, ran: D.ranOf(sc, s.stage) })).map(({ s, ran }) => `<i style="--sc:${T.colourOf(s)};--p:${ran.of ? Math.round((100 * ran.n) / ran.of) : 0}%" title="Stage ${s.stage} · ${ran.n}/${ran.of}"></i>`).join('')}</div></div>
<div class="rh-feed">${latest.map(r => { const e = sc.entry(r.entryId), row = sc.rows(r.stage).find(x => x.entryId === r.entryId); return e ? `<button type="button" data-run="${esc(r.runId)}" title="Open this run"><em>${T.hm(r.wall)}</em>${T.tile(D.stageOf(sc, r.stage), 'sm')}<span><b>${e.no}</b> ${esc(T.nameOf(e))} ${T.mono(T.resultText(r, how))}${row?.pos ? ` · P${row.pos} on stage` : ''}</span></button>` : ''; }).join('') || '<p class="muted">No results yet.</p>'}</div>${list.length ? `<div class="rh-scr">${list.map(t => `<span><i></i>${esc(t)}</span>`).join('')}</div>` : ''}`; // prettier-ignore
  }

  function draw(now: number) {
    const s = session!;
    scene = s.scene(focus);
    drawn = s.version();
    asked = ServiceAsk.turn();
    drawnUs = now;
    calls?.look();
    finished(s);
    if (!shown()) return;
    const sc = scene;
    if (!desks.length || desks[0].big !== !!zoom || (zoom && desks[0].stage !== zoom)) build();
    T.patch(at('[data-bar="stripe"]'), HallBar.stripe(sc));
    let changed = false;
    if (zoom) {
      const src = sc.source(zoom);
      T.patch(at('[data-bar="source"]'), src ? `<span class="rh-pill${T.levelClass(src.state)}" title="${esc(src.why)}"><i></i><b>${esc(src.name)}</b> ${esc([src.detail, src.inputs].filter(Boolean).join(' · '))}</span>` : ''); // prettier-ignore
      for (const d of sc.view.desks) {
        const b = page!.querySelector(`.rh-gsel [data-zoom="${d.stage}"] i`);
        if (b && b.className !== T.stateClass(d.state)) b.className = T.stateClass(d.state);
      }
    } else {
      T.patch(at('[data-bar="state"]'), HallBar.state(sc));
      changed = T.patch(at('[data-bar="clock"]'), HallBar.clock(sc)) || changed;
      T.patch(at('[data-bar="pills"]'), ServicePark.cue(sc, session) + HallBar.pills(sc));
      for (const d of sc.view.desks) {
        const el = bars.row.get(d.stage)!,
          cls = HallBar.rowClass(sc, d);
        if (el.className !== cls) el.className = cls;
        changed = T.patch(el, HallBar.row(sc, d)) || changed;
      }
      const rot = at('[data-rotation]')!;
      rot.hidden = !RotationStrip.shown(sc);
      if (!rot.hidden) {
        T.patch(at('[data-rot="head"]'), RotationStrip.head(sc));
        rot.querySelectorAll('[data-rot="cell"]').forEach((el: HTMLElement) => {
          const n = Number(el.dataset.stage),
            cls = RotationStrip.cellClass(sc, n);
          if (el.className !== cls) el.className = cls;
          T.patch(el, RotationStrip.cell(sc, n));
        });
      }
      T.patch(at('[data-card]'), cardHtml(sc));
    }
    if (changed) bars.live = ([...page!.querySelectorAll('.rh-hb [data-live]')] as HTMLElement[]).map(x => [x, x.dataset.live!]); // prettier-ignore
    for (const d of desks) d.draw(sc, now);
  }
  // the results are final: the podium screens over this window, once (rallyover.ts)
  let finalSeen: boolean | null = null;
  function finished(s: Session) {
    const final = s.hall.event().state === 'final',
      news = final && finalSeen === false;
    finalSeen = final;
    if (!news || !page || typeof RallyOver === 'undefined') return;
    const frames = RallyFrame.create({ hall: s.hall, ...HallPeople.source(s.hall.event) }),
      saved = new Date(s.clock.wall()).toISOString().slice(11, 16);
    RallyOver.show({
      frame: () => frames.frame(s.clock.nowUs()),
      settings: typeof state !== 'undefined' ? state.settings?.rallyOver : null,
      saved: `Final · ${saved}`,
      actions: [
        ['close', 'Close the event', 'primary'],
        ['back', 'Back to Hall Control', '']
      ],
      act: k => {
        if (k !== 'close') return;
        RallyOver.close();
        leave().catch(e => console.error('Closing the event:', e));
      }
    });
  }
  function loop() {
    frameId = requestAnimationFrame(loop);
    if (!session) return cancelAnimationFrame(frameId);
    const began = performance.now();
    drawFrame(session);
    // (how this page keeps up, for the Performance report; on another page it is not there to keep up)
    if (typeof ScreenMeter === 'undefined') return;
    if (shown() && !document.hidden) ScreenMeter.page.frame(began, performance.now() - began);
    else ScreenMeter.page.away();
  }
  function drawFrame(session: Session) {
    const now = session.clock.nowUs();
    // (a change, or a new second: minutes late, the clock of the slot)
    if (session.version() !== drawn || ServiceAsk.turn() !== asked || now - drawnUs >= SECOND_US || !scene) {
      draw(now);
      if (typeof MainBar !== 'undefined') MainBar.strip();
    }
    const sc = scene!;
    if (shown()) {
      for (const d of desks) d.frame(sc, now);
      if (bars.live.length) {
        const v = HallBar.liveValues(sc, now);
        for (const [el, name] of bars.live) T.text(el, v[name] ?? '');
      }
    }
    stripFrame(sc, now);
  }

  // ---- the race strip (mainbar.ts strip() calls this while a rally is open) ----
  let stripLive: [Element, string][] = [],
    stripEl: HTMLElement | null = null;
  function strip(el: HTMLElement) {
    if (!session) return;
    if (!scene) scene = session.scene(focus);
    if (T.patch(el, HallStrip.html(scene, state.tab === 'hall')) || stripEl !== el) {
      stripEl = el;
      stripLive = ([...el.querySelectorAll('[data-live]')] as HTMLElement[]).map(x => [x, x.dataset.live!]);
      stripFrame(scene, session.clock.nowUs());
    }
  }
  function stripFrame(sc: SF.HallScene, now: number) {
    if (!stripLive.length || !stripEl || stripEl.hidden) return;
    const v = HallBar.liveValues(sc, now);
    for (const [el, name] of stripLive) T.text(el, v[name] ?? '');
  }

  function setFocus(stage: number) {
    if (!session || !session.desk(stage)) return;
    focus = stage;
    if (zoom) zoom = stage;
    drawn = -1;
  }
  function setLane(stage: number, lane: SF.RallyLane) {
    session?.setLane(stage, lane);
    setFocus(stage);
  }
  function setZoom(stage: number | null) {
    zoom = stage;
    if (stage) focus = stage;
    desks = [];
    drawn = -1;
    if (page) page.scrollIntoView?.({ block: 'start' });
  }

  // draws the page in `view` (app.ts render, tab 'hall')
  function renderPage(view: HTMLElement) {
    if (!session) {
      view.innerHTML = '<section class="card"><h3>No rally is open</h3><p>Start a rally from Home.</p></section>';
      return;
    }
    document.body.classList.add('rh-on');
    page = document.createElement('div');
    page.addEventListener('click', click);
    page.addEventListener('dblclick', (ev: MouseEvent) => {
      const el = (ev.target as HTMLElement).closest('[data-desk]') as HTMLElement | null;
      if (el && !zoom && !(ev.target as HTMLElement).closest('button')) setZoom(Number(el.dataset.desk));
    });
    page.addEventListener('keydown', (ev: KeyboardEvent) => {
      if (ev.key === 'Enter' && (ev.target as HTMLElement).matches('[data-note]'))
        (page!.querySelector('[data-note-add]') as HTMLElement).click();
    });
    desks = [];
    view.replaceChildren(page);
    draw(session.clock.nowUs());
    if (typeof MainBar !== 'undefined') MainBar.strip(); // (Back to the stages is dimmed here)
  }
  // another page is shown: the hall goes on
  function hide() {
    if (!page) return;
    document.body.classList.remove('rh-on');
    closeMenu();
    race?.dispose();
    race = null;
    page = null;
    desks = [];
    if (typeof MainBar !== 'undefined') MainBar.strip();
  }

  function click(ev: MouseEvent) {
    const t = ev.target as HTMLElement,
      b = t.closest('button') as HTMLButtonElement | null,
      deskEl = t.closest('[data-desk]') as HTMLElement | null,
      stage = deskEl ? Number(deskEl.dataset.desk) : focus;
    if (deskEl && stage !== focus) setFocus(stage);
    const run = (t.closest('[data-run]') as HTMLElement | null)?.dataset.run,
      callId = (t.closest('[data-call]') as HTMLElement | null)?.dataset.call;
    if (run) return review(run);
    if (callId) return void (session?.desk(stage)?.data.state === 'Idle' ? call(stage, callId) : fail(stage, 'Another car can be called when this one is done.')); // prettier-ignore
    if (!b) return;
    const v = b.dataset;
    if (v.lane) return setLane(stage, Number(v.lane) as SF.RallyLane);
    // (a pressed button lets go of the keyboard: Space and Enter belong to the desk)
    if (ev.detail) b.blur();
    if (v.was) {
      const o = session!.command(stage, 'startWas', { was: v.was as 'start' | 'lap' });
      if (o.error) fail(stage, o.error);
    } else if (v.cap) cap(stage, v.cap as SF.HallCapId);
    else if ('results' in v) RallyResults.open();
    else if ('service' in v) ServicePark.open(session!);
    else if (v.hall === 'slot') nextSlot();
    else if (v.hall === 'announce') announce();
    else if (v.hall === 'screen') fullScreen();
    else if (v.hall === 'stop') hallStop();
    else if (v.hall === 'tools') tools(b);
    else if (v.hall === 'retry') session?.retry();
    else if (v.size) setMonitor(v.size);
    else if (v.zoom !== undefined) setZoom(Number(v.zoom) || null);
    else if (v.car) {
      const last = scene!.results.filter(r => r.entryId === v.car && r.status !== null).sort((x, y) => (y.wall ?? 0) - (x.wall ?? 0))[0];
      if (last) review(last.runId);
    } else if (v.noteKind || 'noteAdd' in v) {
      const f = page!.querySelector('[data-note]') as HTMLInputElement,
        text = f.value.trim();
      if (!v.noteKind && !text) return f.focus();
      f.value = '';
      f.blur();
      // (a word of the club, with what was typed beside it)
      addNote(stage, (v.noteKind as SF.RallyNote['kind']) || 'other', [v.noteWord, text].filter(Boolean).join(': '));
    }
  }

  // ---- keys ----
  function keydown(ev: KeyboardEvent) {
    if (!session || !shown() || (typeof state !== 'undefined' && state.tab !== 'hall')) return;
    const el = document.activeElement as HTMLElement | null,
      typing = !!el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable),
      modal = !!document.querySelector('dialog[open]') || !!menu;
    if (menu && ev.key === 'Escape') {
      closeMenu();
      ev.preventDefault();
      return;
    }
    const hit = HallKeys.read(ev, session.hall.event().stages.length, typing || modal, { stages: session.hall.event().stages as unknown as SF.RallyStage[], settings: state.settings || {} }); // prettier-ignore
    if (!hit) return;
    // (somebody goes through the buttons with Shift+Tab: Enter and Space press the one that has the focus)
    const onButton = !!el && el.tagName === 'BUTTON' && el.matches(':focus-visible');
    if (onButton && (ev.key === 'Enter' || ev.key === ' ' || ev.key === 'Tab')) return;
    ev.preventDefault();
    ev.stopPropagation();
    if (hit.on === 'timing') {
      if (hit.act === 'undo') session.undoKey(hit.stage);
      else if (hit.act !== 'type') session.key(hit.stage);
      else if (!modal) typed(hit.stage);
      return;
    }
    if (hit.on === 'focus') {
      // (two cars at once: the same key again shows the other lane)
      if (hit.stage === focus && session.laneOf(focus)) return setLane(focus, session.laneOf(focus) === 1 ? 2 : 1);
      return setFocus(hit.stage);
    }
    if (hit.on === 'nextDesk') {
      const list = session.hall.event().stages.map(s => s.stage);
      return setFocus(list[(list.indexOf(focus) + 1) % list.length]);
    }
    if (hit.on === 'pickCar') return void pickCar(focus);
    if (hit.on === 'desk') return void cap(focus, hit.cap);
    if (modal && hit.what === 'stop' && document.querySelector('dialog.appdlg[open]')) return;
    ({ slot: nextSlot, announce, screen: fullScreen, stop: hallStop })[hit.what]();
  }
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('keydown', keydown, true);
    document.addEventListener('click', (ev: MouseEvent) => {
      if (menu && !(ev.target as HTMLElement).closest?.('.rh-menu,[data-hall="tools"]')) closeMenu();
    });
  }

  // ---- for Home ----
  /** the hall that was open when the app stopped is closed: its accepted results stay saved, and those that never were are saved first */
  async function dropCheckpoint(): Promise<void> {
    if (!pending) return;
    const c = await lastCheckpoint();
    if (c) {
      const m = HallRun.merge(c, await storedOf(c));
      if (m.unsaved.length || m.changed.length) {
        const clock = HallRun.clock({ wall: Date.now(), us: c.snapshot.nowUs }),
          store = { ...theStore(), saveCheckpoint: async () => {}, clearCheckpoint: async () => {} },
          s = HallRun.create({ hall: RallyHall.restore(m.snapshot, clock.nowUs()), clock, store, by, unsavedAudit: m.unsaved });
        s.saveAgain(m.changed);
        await s.saved();
        const why = await s.secure();
        await s.stop(true);
        if (why && !(await closeAnyway(why))) return;
      }
      await theStore().clearCheckpoint(c.eventId);
    }
    await findPending();
  }

  const pub = {
    tellMain, flush, open, openStored, resume, close, boot, active, strip, hide, dropCheckpoint, render: renderPage, setFocus, setZoom, cap,
    session: () => session,
    /** the hall that was open when the app stopped, until it is resumed or closed */
    pending: () => (session ? null : pending),
    /** why rallies cannot be saved in the database of the app ('' : they can) */
    noStorage: () => noStorage,
    rotation: () => session && HallPads.show('Group rotation', session.hall.event().name, RotationStrip.table(session.scene(focus))),
    /** the voice of the hall, as its button in Hall Control */
    setVoice: (on: boolean) => keep(VOICE_KEY, (voice = on) ? 'on' : 'off'),
    store: theStore,
    scene: () => scene,
    /** calls the car on a desk aloud once more (a Director page on a phone) */
    callAgain: (stage: number, entryId?: string | null) => session && speak(callText(stage, entryId ?? session.desk(stage)?.data.entryId)),
    screens: () => screens(),
    /** a page of Hall Control, opened by Find (RallyFind.pages) */
    async page(id: string) {
      const last = session?.hall.runs().filter(r => r.status !== null).at(-1);
      if (id === 'review' && last) review(last.runId);
      else if (id === 'audit') await auditTrail(true);
      else if (id === 'rotation') await pub.rotation();
    },
    /** the live screens that are open, by name (livehost.ts) */
    setScreens(f: () => string[]) {
      screens = f;
      drawn = -1;
    }
  }; // prettier-ignore
  root.HallControl = pub;
  return pub;
})(typeof window !== 'undefined' ? window : globalThis);
declare var HallControl: typeof HallControlLib;
