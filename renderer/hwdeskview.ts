// App Settings › Timing Hardware: the pages of the hall come first (the Timing Desk with a card per stage, Devices, the sensor test, the backup keys:
// stagehwview.ts), then every device by its name: a DS or Trackmate under its big card with its sections as tabs (SettingsRail, secTabs), Diagnostics behind a
// switch, finding the lane order, and the Forgotten devices. The words and the cards are made by renderer/hwdesk.js.
// Uses the page's globals (state, api, render, timingConnectedNow, the connect and close functions of every interface page).

// the lanes of a Trackmate: as many as are set on its page, else 4
const deskLanes = () => {
  const own = Number(state.settings?.tmLanes);
  return own > 0 ? Math.min(8, own) : 4;
};
// (2.4.0 review) a Connect press connects: the port chosen on the page, else the remembered one, also when "connect when the app starts" is off
const DESK_CONNECT = {
  trackmate: () =>
    typeof hw !== 'undefined' && hw.dev && !hw.open && typeof tmOpen === 'function'
      ? tmOpen(hw.kind === 'serial')
      : typeof tmAutoConnect === 'function' && tmAutoConnect(true),
  ds: () =>
    typeof dsc !== 'undefined' && dsc.dev && !dsc.open && typeof dscOpen === 'function'
      ? dscOpen()
      : typeof dscAutoConnect === 'function' && dscAutoConnect()
};
const DESK_CLOSE = {
  trackmate: () => typeof tmClose === 'function' && tmClose(),
  ds: () => typeof dscClose === 'function' && dscClose()
};
const deskConnected = (): Record<string, boolean> => timingConnectedNow();
let deskNote = '',
  deskTimer: any = 0; // any: a timer (the tests' Node can unref it)
// the big card of a DS or Trackmate: how it stands, its port, which lane times which stage
function deskHero(id: string) {
  const d = Devices.get(id);
  if (!d) return '';
  const on = d.connected,
    lanes = StageSources.views(state.settings || {}).flatMap(v =>
      v.roles.filter(r => r.device === d.id).map(r => `${r.where.split(' · ')[0]} → stage ${v.stage.stage}`)
    );
  return HwDesk.heroHtml({
    id: d.id,
    slim: true,
    kicker: d.id === 'ds' ? 'DS Electronics' : 'Lap counter',
    name: d.name,
    tone: on ? (d.status.state === 'ok' ? 'use' : 'warn') : 'off',
    state: d.status.text,
    facts: [...(on && d.detail ? [[d.detail, '']] : []), ...lanes.map(t => [t, ''])],
    note: deskNote,
    actions: [
      ...(on
        ? [{ id: 'test', label: 'Test the sensors', icon: 'check' }]
        : [
            { id: d.status.text === 'Not set up' ? 'add' : 'connect', label: 'Connect', primary: true, icon: 'bolt' },
            { id: 'connection', label: 'Choose the port' }
          ]),
      ...(on && d.id === 'trackmate' ? [{ id: 'order', label: 'Find the lane order', icon: 'swap' }] : []),
      ...(on ? [{ id: 'disconnect', label: 'Disconnect' }] : [])
    ]
  });
}
// the pages of Timing hardware, in the order of the side list: the hall, every device by its name, and what is only needed now and then
type DeskTab = { id: string; label: string; cap: string; icon: string; hall?: boolean };
function deskTabs(): DeskTab[] {
  const icon = (n: string) => StageHw.ic(n, 's'),
    MORE = 'Only if you need it';
  return [
    { id: 'desk', label: 'Timing Desk', cap: 'The hall', icon: icon('timer'), hall: true },
    { id: 'devices', label: 'Devices', cap: 'The hall', icon: icon('usb'), hall: true },
    { id: 'test', label: 'Sensor test', cap: 'The hall', icon: icon('check'), hall: true },
    ...Devices.all()
      .filter(d => d.id !== KeyboardDevice.ID && d.id !== VirtualHall.ID)
      .sort((a, b) => Number(StageHw.iconOf(b) === 'board') - Number(StageHw.iconOf(a) === 'board')) // (the boards first)
      .map(d => ({ id: d.id, label: d.name, cap: 'Devices', icon: icon(StageHw.iconOf(d)), hall: true })),
    { id: 'virtual', label: 'Virtual hall', cap: 'Devices', icon: icon('virtual'), hall: true },
    { id: 'keys', label: 'Keyboard backup', cap: 'Devices', icon: icon('keyboard'), hall: true },
    { id: 'forgotten', label: 'Forgotten devices', cap: MORE, icon: icon('lock') },
    { id: 'diag', label: 'Diagnostics', cap: MORE, icon: icon('wrench'), hall: true }
  ];
}
// what stands under every page of the hall in the side list, and its light
function deskRail(tabs: DeskTab[]) {
  document.querySelectorAll?.('#hwtabs .tab').forEach(b => {
    const s = b.querySelector('.hwt-state'),
      t = tabs.find(x => x.id === b.dataset.id);
    if (!s || !t || !t.hall) return;
    const r = StageHwView.railOf(t.id),
      words = `<i aria-hidden="true"></i>${esc(r.sub)}`,
      tone = r.tone === 'ok' ? 'on' : r.tone;
    if (s.innerHTML !== words) s.innerHTML = words;
    if (s.dataset.state !== tone) s.dataset.state = tone;
  });
}
// the side list of a page of the hall follows what happens: other devices, a connection, a stage that is timed now
function deskFollow(box: HTMLElement, el: HTMLElement, was: DeskTab[]) {
  const names = (t: DeskTab[]) => t.map(x => x.id + x.label).join('|');
  deskTimer = setInterval(() => {
    if (!el.isConnected) return clearInterval(deskTimer);
    const now = deskTabs();
    if (names(now) !== names(was)) {
      clearInterval(deskTimer);
      return void renderHardwareArea(box);
    }
    deskRail(now);
  }, 700);
  if (deskTimer && deskTimer.unref) deskTimer.unref();
}
function renderTimingDesk(box: HTMLElement) {
  clearInterval(deskTimer);
  void StageHwView.load(); // (the stages as they are in the Database now: the page follows when they changed)
  const tabs = deskTabs();
  if (!tabs.some(t => t.id === state.hwSub)) state.hwSub = 'desk';
  box.innerHTML = `<div class="sub" id="hwtabs" role="tablist"></div><div id="hwhero"></div><div id="hwbox" class="hd-box"></div><div id="hwdiag"></div>`;
  renderTabs(
    document.getElementById('hwtabs'),
    tabs.map(t => [t.id, t.label]),
    state.hwSub,
    (id: string) => {
      deskNote = '';
      state.hwSub = id;
      renderHardwareArea(box);
    }
  );
  // every tab says how it stands
  document.querySelectorAll?.('#hwtabs .tab').forEach(b => {
    const id = b.dataset.id,
      tab = tabs.find(t => t.id === id);
    if (!tab) return;
    Object.assign(b.dataset, { cap: tab.cap, icon: tab.icon });
    const hall = tab.hall ? StageHwView.railOf(id) : null, // (only Forgotten devices is no page of the hall)
      st = hall ? [hall.tone === 'ok' ? 'on' : hall.tone, hall.sub] : ['off', `${(state.settings.hwIgnored || []).length} set aside`];
    b.insertAdjacentHTML?.('beforeend', `<span class="hwt-state" data-state="${st[0]}"><i aria-hidden="true"></i>${esc(st[1])}</span>`);
  });
  const hero = document.getElementById('hwhero'),
    body = document.getElementById('hwbox'),
    diag = document.getElementById('hwdiag');
  StageHwView.stop();
  const board = StageHwView.PAGES.includes(state.hwSub) ? null : Devices.get(state.hwSub);
  if (StageHwView.PAGES.includes(state.hwSub) || (board && !HwDesk.deviceOf(state.hwSub))) {
    // (a board has the page its kind gives; without one it is on the list of devices)
    const own = board && Devices.kind(board.kind)?.renderPage;
    if (own) own(body, state.hwSub);
    else StageHwView.show(body, board ? 'devices' : state.hwSub);
    return deskFollow(box, hero, tabs);
  }
  if (state.hwSub !== 'forgotten') hero.innerHTML = deskHero(state.hwSub);
  hero.onclick = (ev: SF.DomEventOn<HTMLElement, MouseEvent>) => deskAct(ev.target.closest('[data-hd-act]'), box);
  // the page follows a connection that changes (a port chosen below, a cable pulled): the big card and the tabs are drawn again
  const sigOf = () => JSON.stringify(deskConnected());
  const sig = sigOf();
  deskTimer = setInterval(() => {
    if (!hero.isConnected) return clearInterval(deskTimer);
    if (sigOf() !== sig) {
      if (deskConnected()[state.hwSub]) deskNote = '';
      clearInterval(deskTimer);
      return renderHardwareArea(box);
    }
    // (the big card of a DS or Trackmate names the stages it times)
    if (Devices.get(state.hwSub)) {
      deskRail(tabs);
      const card = deskHero(state.hwSub);
      if (hero.dataset.card !== card) {
        hero.dataset.card = card;
        hero.innerHTML = card;
      }
    }
  }, 500);
  if (deskTimer && deskTimer.unref) deskTimer.unref();
  if (state.hwSub === 'forgotten') {
    hero.innerHTML = '';
    body.innerHTML = `<div class="hd-h"><h3>Forgotten devices</h3><span>USB devices you said are not timing hardware. SlotForge Rally does not ask about them again until you choose Ask again.</span></div>${HwDesk.forgottenHtml(state.settings.hwIgnored, (k: string) => (typeof HwDetect !== 'undefined' && (HwDetect as any).nameOf ? (HwDetect as any).nameOf(k) : ''))}`; // any: HwDetect has no nameOf (yet): it is read only when there; any: the same
    body.onclick = async (ev: SF.DomEventOn<HTMLElement, MouseEvent>) => {
      const b = ev.target.closest('[data-hd-unforget]');
      if (!b) return;
      state.settings = await api.setSettings({
        hwIgnored: (state.settings.hwIgnored || []).filter((k: string) => k !== b.dataset.hdUnforget)
      });
      renderHardwareArea(box);
    };
    return;
  }
  // an interface page: its own page under the big card, the Diagnostics switch under it
  const dev = HwDesk.deviceOf(state.hwSub);
  diag.innerHTML = dev!.diag.length
    ? `<label class="hd-fold"><span class="ico">${HwDesk.ICON.plugin(16)}</span><span><b>Diagnostics</b> · ${
        dev!.id === 'ds'
          ? 'making a capture for the developers, checking a saved capture, the raw data'
          : dev!.id === 'trackmate'
            ? 'the raw serial data, a HID finder and sending bytes by hand'
            : 'the raw data and the saved logs'
      }. For finding faults with the interface.</span><input type="checkbox" role="switch" data-hd-diag${state.settings.hwDiagnostics ? ' checked' : ''}></label>`
    : '';
  diag.onchange = async (ev: SF.DomEventOn<HTMLInputElement>) => {
    if (!ev.target.matches('[data-hd-diag]')) return;
    state.settings = await api.setSettings({ hwDiagnostics: ev.target.checked });
    renderHardwareArea(box);
  };
  if (state.hwSub === 'ds') return renderDsSettings(body);
  renderHardwareSettings(body);
}
async function deskAct(b: HTMLButtonElement | null, box: HTMLElement): Promise<any> {
  // any: what the action gives back (nothing, or the answer of a dialog it opened); some paths give nothing
  if (!b || b.disabled) return;
  const id = state.hwSub,
    act = b.dataset.hdAct;
  if (act === 'add') return StageHwView.addDialog(id);
  if (act === 'test') {
    // (the stage it times, else the page of the sensor test, where a stage is chosen)
    const v = StageSources.views(state.settings).find(x => x.roles.some(r => r.device === id));
    if (v) StageHwView.startTest(v.stage.id);
    return StageHwView.open('test');
  }
  // (audit 2026-11) while a race is open the timing hardware is not disconnected or remapped from here (it would end the race, or count laps for the wrong car)
  if ((act === 'disconnect' || act === 'order') && typeof raceKept === 'function' && raceKept()) {
    deskNote = 'Finish or leave the race before disconnecting or changing the timing hardware.';
    return renderHardwareArea(box);
  }
  if (act === 'disconnect') {
    b.disabled = true;
    try {
      await (DESK_CLOSE as Record<string, () => unknown>)[id]();
    } finally {
      renderHardwareArea(box);
    }
    return;
  }
  if (act === 'connect') {
    b.disabled = true;
    try {
      await (DESK_CONNECT as Record<string, () => unknown>)[id]();
    } catch (x) {
      /* said below */
    }
    await new Promise(r => setTimeout(r, 400));
    deskNote = deskConnected()[id] ? '' : 'Not connected yet: choose its port under Connection.';
    return renderHardwareArea(box);
  }
  if (act === 'connection') return SettingsRail.show && SettingsRail.show('connection');
  if (act === 'order') return deskOrder(id, box);
}
// find the lane order: drive one car over the sensor of each lane, in order; Timing sets which sensor counts for which lane
function deskOrder(id: string, box: HTMLElement) {
  const dev = HwDesk.deviceOf(id);
  if (!dev || !dev.map) return;
  const n = deskLanes(),
    oldMap = Trackmate.laneMap(state.settings[dev.map]),
    W = HwDesk.orderStart(n, oldMap);
  const d = document.createElement('dialog');
  d.className = 'appdlg hd-win';
  d.innerHTML = `<div class="hd-whd"><div><span class="hd-k">${esc(dev.name)} · lanes</span><h2>Find the lane order</h2></div></div><div class="hd-wb"><p class="muted">Drive one car over the sensor of each lane, in order: lane 1 first. SlotForge Rally listens and sets which sensor counts for which lane.</p><div data-steps></div><div data-say role="status"></div></div><div class="row appdlg-buttons"><button type="button" class="btn" data-cancel>Cancel</button><button type="button" class="btn primary" data-ok disabled>Use this order</button></div>`;
  document.body.appendChild(d);
  // the raw sensor of a crossing: the Trackmate sends its sensor (the only interface with a lane map here)
  const link = Trackmate.link;
  const draw = () => {
    d.querySelector('[data-steps]').innerHTML = HwDesk.orderStepsHtml(W);
    const r = HwDesk.orderResult(W);
    d.querySelector('[data-say]').innerHTML = r.changes.length
      ? `<div class="hd-say">${r.changes.map((c: { lane: number; sensor: number; was: number }) => esc(HwDesk.changeText(c))).join(' ')} ${r.done ? 'Use this order to swap them.' : ''}</div>`
      : W.step
        ? `<div class="hd-say ok">So far every lane is on the sensor it was set to.</div>`
        : '';
    d.querySelector('[data-ok]').disabled = !r.done;
  };
  let lastAt = 0;
  const off = link.on((e: any) => {
    // any: wire data (an event of the link)
    if (!e || e.type !== 'hit') return;
    const now = performance.now();
    if (now - lastAt < 250) return; // (one car on one sensor sends more than one crossing)
    lastAt = now;
    const sensor = e.lane;
    if (HwDesk.orderHit(W, sensor)) draw();
  });
  const close = () => {
    off();
    d.close();
    d.remove();
  };
  d.onclick = async (ev: MouseEvent) => {
    const redo = (ev.target as HTMLElement).closest('[data-hd-redo]');
    if (redo) {
      HwDesk.orderRedo(W, Number(redo.dataset.hdRedo));
      return draw();
    }
    if ((ev.target as HTMLElement).closest('[data-cancel]')) return close();
    if ((ev.target as HTMLElement).closest('[data-ok]')) {
      const r = HwDesk.orderResult(W);
      state.settings = await api.setSettings({ [dev.map]: r.map });
      close();
      renderHardwareArea(box);
    }
  };
  d.addEventListener('cancel', ev => {
    ev.preventDefault();
    close();
  });
  draw();
  d.showModal();
}
