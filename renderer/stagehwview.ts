// The pages of App Settings › Timing Hardware that are about the hall (stagehw.ts makes them): the Timing Desk, Devices, the sensor test, the virtual hall,
// the backup keys and Diagnostics, the lanes on the pages of the DS and the Trackmate, and the windows that add a device and choose what times a stage.
// hwdeskview.ts opens them. A page is drawn again as things happen, without touching what did not change (the focus and an open list stay).
const StageHwView = (() => {
  const PAGES = ['desk', 'devices', 'test', 'virtual', 'keys', 'diag'];
  type Tally = ReturnType<typeof StageTest.create>;
  const settings = (): SF.Settings => state.settings || {};
  const views = () => StageSources.views(settings());
  const viewOf = (id: string) => views().find(v => v.stage.id === id) || null;
  const wall = () => Date.now() - performance.now();
  const doubles: Record<string, NonNullable<Parameters<typeof StageHw.cardHtml>[1]['double']>> = {}; // by stage
  let timer: any = 0, // any: an interval's id (0: none)
    box: HTMLElement | null = null,
    page = '',
    testAt = '', // the stage under test
    tally: Tally | null = null,
    askKey = '', // the stage that waits for a new key
    lanesAgain: (() => void) | null = null; // draws the lanes of the open device page

  async function save(patch: Partial<SF.Settings>) {
    state.settings = await api.setSettings(patch);
    StageSources.provider().changed?.();
    draw();
    if (typeof MainBar !== 'undefined') MainBar.lights();
  }
  // saves what times the stages, unless a car is on a stage that would get another source (false)
  async function sourcesNow(map: Record<string, SF.StageSource>, more: Partial<SF.Settings> = {}): Promise<boolean> {
    const no = StageSources.refused(settings(), map);
    if (no.length) {
      await Dialog.alert(no.map(x => x.why).join('\n'), { title: 'Not while a car is on the stage' });
      draw();
      return false;
    }
    await save({ ...more, stageSources: map });
    return true;
  }

  // Makes a like b, part by part: what is the same stays the element it was
  function morph(a: Node, b: Node) {
    if (a.nodeType !== b.nodeType || a.nodeName !== b.nodeName) return void (a as ChildNode).replaceWith(b);
    if (a.nodeType !== 1) {
      if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue;
      return;
    }
    const x = a as Element,
      y = b as Element;
    for (const { name } of [...x.attributes]) if (!y.hasAttribute(name)) x.removeAttribute(name);
    for (const { name, value } of [...y.attributes]) if (x.getAttribute(name) !== value) x.setAttribute(name, value);
    // (a box that was clicked, or a list that was used, no longer follows its attribute)
    if (x instanceof HTMLInputElement && (x.type === 'checkbox' || x.type === 'radio')) x.checked = x.defaultChecked;
    inside(x, y);
    if (x instanceof HTMLSelectElement) x.value = (y as HTMLSelectElement).value;
  }
  function inside(x: Element, y: Element) {
    const from = [...x.childNodes],
      to = [...y.childNodes];
    to.forEach((n, i) => (from[i] ? morph(from[i], n) : x.append(n)));
    from.slice(to.length).forEach(n => n.remove());
  }
  function put(el: HTMLElement, html: string) {
    if (!el.firstChild) return void (el.innerHTML = html);
    const t = document.createElement('div');
    t.innerHTML = html;
    inside(el, t);
  }

  const limitsOf = (v: readonly SF.StageHardware[]) => StageLimits.lines(v, x => StageSources.cfgFor(x.stage as SF.RallyStage), StageSources.stages()); // prettier-ignore
  const nowOf = () => ({ now: performance.now(), wall: wall(), last: Devices.last, live: StageSources.provider().live, advanced: !!settings().hwAdvanced, dp: Speed.timesOf(settings()).dp }); // prettier-ignore
  const offersNow = () =>
    (typeof HwDetect === 'undefined' ? [] : HwDetect.offers)
      .filter(o => o.action === 'ask' || o.action === 'failed')
      .map(o => ({ key: o.key, info: o.info, hint: (HwDetect.describe(o.info).hint || HwDetect.describe(o.info).name.replace(/ \([0-9A-F:]+\)$/, '')).replace(/\.$/, ''), board: !!Devices.kind('board') })); // prettier-ignore
  const pressedNow = () =>
    Object.fromEntries(
      StageSources.stages().map(s => [s.id, performance.now() - (Devices.last(KeyboardDevice.ID, 'key:' + s.stage)?.at ?? -1e9) < 400])
    );
  function html(id: string): string {
    const v = views(),
      S = settings();
    switch (id) {
      case 'devices':
        return StageHw.devicesHtml(Devices.all(), v, S, offersNow());
      case 'test':
        return StageHw.testHtml(v, testAt, tally, { say: outSay, devices: StageHw.sources(v.filter(x => x.device?.connected)).map(x => x.name).join(' · ') }); // prettier-ignore
      case 'keys':
        return StageHw.keysHtml(v, S, askKey);
      case 'virtual':
        return StageHw.virtualHtml(Devices.get(VirtualHall.ID)!, v, S);
      case 'diag':
        return StageHw.diagHtml(Devices.all(), Devices.log(), v, wall());
      default:
        return StageHw.deskHtml(v, S, {
          ...nowOf(),
          title: StageSources.provider().title?.() || '',
          doubles,
          pressed: pressedNow(),
          lost,
          limits: limitsOf(v)
        });
    }
  }
  function draw() {
    if (!box) return;
    if (box.isConnected === false) return stop();
    put(box, html(page));
  }
  function stop() {
    clearInterval(timer);
    timer = 0;
    box = null;
    askKey = '';
  }

  // ---- what comes in while a page is open ----
  Devices.onEvent((id, e) => {
    if (e.note || e.covered) return;
    const now = StageSources.stages().length ? views() : [];
    // two pulses of one sensor for one car: said on its card (the engine counts them as one)
    for (const v of now) {
      const r = v.roles.find(x => x.device === id && x.input === e.input);
      if (!r || v.device?.facts.inputs !== 'roles') continue;
      const l = Devices.log().filter(x => x.id === id && x.e.input === e.input),
        gap = l.length > 1 ? e.at - l[l.length - 2].e.at : Infinity;
      if (gap > 0 && gap < 100) doubles[v.stage.id] = { role: r.label, ms: Math.max(1, Math.round(gap)), input: e.input, device: id, can: !!v.device.setBlackout }; // prettier-ignore
    }
    if (page !== 'test' || !box || !tally) return;
    const v = now.find(x => x.stage.id === testAt);
    if (!v) return;
    const byKey = v.device?.facts.inputs === 'next',
      before = StageTest.passed(tally);
    // (one key is every sensor in turn; a loop starts over at its line)
    if (byKey) {
      if (id === v.device!.id && e.input === v.roles[0]?.input) StageTest.hit(tally, Math.max(0, StageTest.next(tally)), e.at);
    } else v.roles.forEach((r, i) => r.device === id && r.input === e.input && StageTest.hit(tally!, i, e.at));
    if (!before && StageTest.passed(tally)) void sourcesNow(StageSources.patch(settings(), v.stage, { tested: Date.now() }));
    else draw();
  });
  // when a device stopped answering (time of day), for the card of its stages
  const lost: Record<string, number> = {},
    here: Record<string, boolean> = {};
  Devices.onChange(() => {
    for (const d of Devices.all()) {
      if (here[d.id] && !d.connected) lost[d.id] = Date.now();
      else if (d.connected) delete lost[d.id];
      here[d.id] = d.connected;
    }
    if (typeof MainBar !== 'undefined' && document.getElementById?.('mb-lights')) MainBar.lights();
    if (box) draw();
  });
  let outSay = ''; // why an output test did not start
  function startTest(id: string) {
    testAt = id;
    outSay = '';
    const v = viewOf(id);
    tally = v && v.source ? StageTest.create(v.roles.map(r => r.at)) : null;
  }
  // the keys: a new key for a stage, or a press while its stage is tested. Nowhere else a key does anything here
  if (typeof window !== 'undefined' && window.addEventListener)
    window.addEventListener(
      'keydown',
      ev => {
        if (!box || box.isConnected === false || document.querySelector('dialog[open]')) return;
        const stages = StageSources.stages();
        if (page === 'keys' && askKey) {
          if (['Shift', 'Control', 'Alt', 'Meta', 'Tab'].includes(ev.key)) return;
          ev.preventDefault();
          ev.stopImmediatePropagation();
          const s = stages.find(x => x.id === askKey)!;
          askKey = '';
          if (ev.key === 'Escape') return draw();
          const key = KeyboardDevice.nameOf(ev),
            why = KeyboardDevice.whyNot(key, s, stages, settings());
          if (why) return void Dialog.alert(why, { title: 'Not this key' }).then(draw);
          return void sourcesNow(StageSources.patch(settings(), s, { key }));
        }
        if (page !== 'test') return;
        const k = KeyboardDevice.read(ev, stages, settings(), !!(ev.target as HTMLElement)?.closest?.('input,textarea,select'));
        if (!k || k.act !== 'press') return;
        ev.preventDefault();
        ev.stopImmediatePropagation();
        HallDevices.keyboard.press(k.stage);
      },
      true
    );

  // ---- what times a stage ----
  // (done: called when it closes, for the stage editor of the Database, which shows what was chosen)
  function sourceDialog(id: string, done?: () => void) {
    const v = viewOf(id);
    if (!v) return done?.();
    const stages = StageSources.stages(),
      raw = stages.find(s => s.id === id)!;
    let map = { ...(settings().stageSources || {}) },
      repeats = LightRepeat.of(settings(), id),
      say = ''; // why the extra lights could not be lit
    const changedLights = () => JSON.stringify(repeats) !== JSON.stringify(LightRepeat.of(settings(), id)),
      onlyLights = () => changedLights() && JSON.stringify(map[id]) === JSON.stringify(settings().stageSources?.[id]);
    const d = document.createElement('dialog');
    d.className = 'appdlg sh sh-dlg wide';
    const drawIt = () =>
      put(
        d,
        StageHw.sourceHtml(v, map[id]?.device ? map[id] : null, Devices.all(), {
          stages,
          settings: settings(),
          repeats,
          changed: onlyLights(),
          say,
          limits: limitsOf([
            StageSources.view(raw, { ...settings(), stageSources: map, lightRepeats: LightRepeat.set(settings(), id, repeats) })
          ])
        })
      );
    const close = () => {
      d.close();
      d.remove();
    };
    const change = (next: Partial<SF.StageSource>) => {
      map = StageSources.assign({ ...settings(), stageSources: map }, raw, next, stages);
      drawIt();
    };
    d.onchange = ev => {
      const t = ev.target as HTMLInputElement & HTMLSelectElement,
        src = map[id];
      if (t.dataset.shRepeat) {
        const [device, group] = t.dataset.shRepeat.split('|'),
          tick = (ev.target as HTMLElement).nodeName === 'INPUT',
          on = tick ? t.checked : !!t.value,
          lane = tick ? 0 : Number(t.value) || 0; // ('all': both)
        repeats = repeats.filter(x => LightRepeat.keyOf(x) !== t.dataset.shRepeat);
        if (on) repeats = [...repeats, { device, group, ...(lane ? { lane: lane as SF.RallyLane } : {}) }];
        return drawIt();
      }
      if (t.name === 'sh-source') return change({ device: t.value });
      if (t.dataset.shRole !== undefined) {
        const r = StageSources.beams(raw)[Number(t.dataset.shRole)],
          rest = src.roles.filter(x => !(x.role === r.role && (x.lane || 0) === (r.lane || 0)));
        return change({ roles: t.value ? [...rest, { ...r, device: src.device, input: t.value }] : rest });
      }
      if (t.dataset.shFly !== undefined) return change({ flying: t.checked });
      if (t.dataset.shOutput) return change({ outputs: { ...src.outputs, [t.dataset.shOutput]: t.checked } });
    };
    d.onclick = async ev => {
      const b = (ev.target as HTMLElement).closest('button');
      if (!b || b.disabled) return;
      if (b.hasAttribute('data-sh-cancel')) return close();
      if (b.hasAttribute('data-sh-none')) {
        close();
        await sourcesNow(StageSources.assign(settings(), raw, null, stages));
        return done?.();
      }
      if (b.dataset.shLamptest) {
        const [device, group] = b.dataset.shLamptest.split('|'),
          r = Devices.get(device)?.testLamps?.(group);
        say = r?.text || '';
        return drawIt();
      }
      if (b.hasAttribute('data-sh-save')) {
        const lights = changedLights() ? { lightRepeats: LightRepeat.set(settings(), id, repeats) } : {},
          only = onlyLights();
        close();
        // (both or neither: a source that may not change now keeps the lights as they were too)
        if (only) await save(lights);
        else await useSource(id, map, lights);
        done?.();
      }
    };
    d.addEventListener('cancel', ev => {
      ev.preventDefault();
      close();
    });
    document.body.appendChild(d);
    drawIt();
    d.showModal();
  }
  async function useSource(id: string, map: Record<string, SF.StageSource>, more: Partial<SF.Settings> = {}) {
    const src = map[id],
      dev = Devices.get(src?.device);
    if (!(await sourcesNow(map, more))) return;
    await dev?.prepare?.(src.roles);
    if (dev?.facts.virtual && !dev.connected) await dev.connect?.();
    if (testAt === id) startTest(id);
    draw();
  }
  const flyingOk = (s: SF.RallyStage, unit: string) =>
    Dialog.confirm(`${unit[0].toUpperCase() + unit.slice(1)} cannot do the start that ${s.name} has now.\n\nWhile ${unit} times it, ${s.name} has a flying start: the clock starts at the first crossing.`, { title: 'Make it a flying start?', ok: 'Flying start', cancel: 'Leave it' }); // prettier-ignore

  // ---- a new device ----
  const used = () =>
    Devices.claims().map(({ port, id }) => {
      const d = Devices.get(id),
        i = (port as { getInfo?(): SF.UsbInfo }).getInfo?.() || {};
      return { name: d?.name || id, usb: HwDetect.idOf(i), port: /^(COM|tty|cu)/.test(d?.detail || '') ? d!.detail : undefined };
    });
  function addDialog(first = '') {
    const kinds = Devices.kinds().filter(k => k.usePort),
      free = (k: SF.DeviceKind) => k.id === 'board' || !k.instances().some(d => d.connected);
    let kind = kinds.find(k => k.id === first) || kinds.find(free) || kinds[0],
      model = settings().dsType || 'ds200',
      st: Parameters<typeof ConnectCard.html>[1] | null = null,
      port: any = null, // any: a Web Serial port
      name = '',
      busy = false;
    const d = document.createElement('dialog');
    d.className = 'appdlg sh sh-dlg wide';
    const drawIt = () => put(d, StageHw.addHtml(kinds.map(k => ({ kind: k, free: free(k) })), kind, { model, busy, done: st?.is === 'connected', can: PortPicker.can(), card: st ? ConnectCard.html(`Connect ${/^[AEIOU]/i.test(kind.name) ? 'an' : 'a'} ${kind.name}`, st) : '' })); // prettier-ignore
    const close = () => {
      d.close();
      d.remove();
      draw();
    };
    const found = async () => {
      // (a board says hello with its id within 2 s; a box is there when its port is open)
      const before = new Set(kind.instances().filter(x => x.connected).map(x => x.id)); // prettier-ignore
      let error = '';
      st = { is: 'looking', text: `Opening ${name || 'the port'}…` };
      busy = true;
      drawIt();
      try {
        if (await kind.usePort!(port, { name, model })) {
          for (let i = 0; i < 25 && !kind.instances().some(x => x.connected && !before.has(x.id)); i++)
            await new Promise(r => setTimeout(r, 100));
        }
      } catch (x) {
        error = (x as Error).message;
      }
      const it = kind.instances().find(x => x.connected && !before.has(x.id));
      busy = false;
      if (it) {
        st = { is: 'connected', text: `${it.name}${name ? ' on ' + name : ''}. ${StageHw.feedsOf(it, views(), settings()).stages.length ? 'Its stages are timed again.' : 'It times no stage yet.'}` }; // prettier-ignore
        const i = port?.getInfo?.() || {};
        if (kind.key && i.usbVendorId !== undefined) await save({ [kind.key]: { vid: i.usbVendorId, pid: i.usbProductId, at: new Date().toISOString() } } as Partial<SF.Settings>); // prettier-ignore
        HwDetect.drop(HwDetect.idOf(i));
      } else st = { is: 'none', title: `${name || 'The port'} did not answer as ${/^[AEIOU]/i.test(kind.name) ? 'an' : 'a'} ${kind.name}`, error, checklist: kind.checklist || [], again: !!port }; // prettier-ignore
      drawIt();
    };
    const pick = async () => {
      const got = await PortPicker.request({ used: used(), fresh: HwDetect.offers.map(o => o.key) });
      if (!got) return;
      ({ port, name } = got);
      await found();
    };
    d.onchange = ev => {
      const t = ev.target as HTMLInputElement;
      if (t.name === 'sh-kind') {
        kind = kinds.find(k => k.id === t.value)!;
        st = null;
      }
      if (t.name === 'sh-model') model = t.value;
      drawIt();
    };
    d.onclick = async ev => {
      const b = (ev.target as HTMLElement).closest('button');
      if (!b || b.disabled) return;
      if (b.hasAttribute('data-sh-cancel')) return close();
      if (b.hasAttribute('data-sh-pick') || b.dataset.cc === 'myself') return pick();
      if (b.dataset.cc === 'again') return found();
      if (b.hasAttribute('data-sh-virtual')) {
        busy = true;
        drawIt();
        if (kind.id === 'ds') await save({ dsType: DsTiming.supported(model) ? model : 'ds200' });
        await kind.useVirtual!();
        busy = false;
        st = { is: 'connected', text: `The virtual ${kind.name} is on, for this session only. Its imaginary cars drive by themselves.` };
        return drawIt();
      }
      if (b.hasAttribute('data-sh-give')) {
        close();
        open(kind.instances()[0]?.id || kind.id, 'stages');
      }
    };
    d.addEventListener('cancel', ev => {
      ev.preventDefault();
      if (!busy) close();
    });
    document.body.appendChild(d);
    drawIt();
    d.showModal();
  }
  async function isIt(key: string, what: string) {
    const offer = HwDetect.offers.find(o => o.key === key);
    if (!offer) return;
    if (!what) {
      const name = HwDetect.describe(offer.info).name;
      if (!(await Dialog.confirm(`Set ${name} aside?\n\nSlotForge Rally will not ask about it again. You can bring it back under Forgotten devices.`, { title: 'Not timing hardware', ok: 'Set it aside', cancel: 'Keep asking' }))) return; // prettier-ignore
      HwDetect.drop(key);
      return save({ hwIgnored: [...new Set([...(settings().hwIgnored || []), key])] });
    }
    const ds = what === 'ds' ? await Dialog.choose('Which DS is it?', { title: 'DS Electronics', choices: [{ value: 'ds200', label: 'DS-200' }, { value: 'ds300', label: 'DS-300' }] }) : ''; // prettier-ignore
    if (what === 'ds' && !ds) return;
    const r = await hwUseOffer(what, offer, { ds: String(ds || '') || undefined, lap: false });
    if (r.ok === false) return void Dialog.alert(HwDetect.failText(what, r.error), { title: 'It did not connect' });
    HwDetect.drop(key);
    draw();
  }

  // ---- the buttons ----
  function open(id: string, section = '') {
    const area = document.getElementById('settingsbox');
    state.hwSub = id === VirtualHall.ID ? 'virtual' : id === KeyboardDevice.ID ? 'keys' : id;
    if (area) renderHardwareArea(area);
    if (section && typeof SettingsRail !== 'undefined') setTimeout(() => SettingsRail.show(section), 60);
  }
  async function click(ev: MouseEvent) {
    const t = ev.target as HTMLElement,
      b = t.closest('button');
    if (!b) {
      // (a click on a card opens the page of what times it)
      const card = t.closest('[data-sh-card]'),
        v = card && viewOf(card.dataset.shCard!);
      return v ? (v.device ? open(v.device.id, 'stages') : sourceDialog(v.stage.id)) : undefined;
    }
    if (b.disabled) return;
    const x = b.dataset;
    if (x.shPage) return open(x.shPage);
    if (x.shOpen) return open(x.shOpen);
    if (x.shGo === 'database') {
      state.tab = 'database';
      state.sub = 'tracks';
      return render();
    }
    if (x.shAdv !== undefined) return save({ hwAdvanced: !!x.shAdv });
    if (x.shKeyswork) return save({ backupKeys: x.shKeyswork as SF.Settings['backupKeys'] });
    if (b.hasAttribute('data-sh-fields')) return save({ keysInFields: settings().keysInFields === false });
    if (x.shKey) {
      askKey = askKey === x.shKey ? '' : x.shKey;
      return draw();
    }
    if (x.shBack) {
      const v = viewOf(x.shBack);
      return v?.device && void powerBack(v.device.id, v.stage.stage, v.stage.name);
    }
    if (x.shSource) return sourceDialog(x.shSource);
    if (b.hasAttribute('data-sh-add')) return addDialog(x.shAdd);
    if (x.shTryvirtual) {
      await Devices.kind(x.shTryvirtual)?.useVirtual?.();
      return lanesAgain?.();
    }
    if (x.shIs !== undefined) return isIt(t.closest<HTMLElement>('[data-sh-offer]')!.dataset.shOffer!, x.shIs);
    if (x.shConnect || x.shClose) {
      const id = (x.shConnect || x.shClose)!,
        d = Devices.get(id);
      if (!d) return;
      b.disabled = true;
      await (x.shConnect ? d.connect?.() : d.close?.());
      await new Promise(r => setTimeout(r, 300));
      b.disabled = false;
      draw();
      if (x.shConnect && !Devices.get(id)?.connected) {
        const again = await Dialog.confirm(`${d.name} was not found. Is it plugged in and switched on?`, { title: 'Not connected', ok: 'Choose its port', cancel: 'Close' }); // prettier-ignore
        if (again) addDialog(d.kind);
      }
      return;
    }
    if (x.shFlying) {
      const v = viewOf(x.shFlying)!;
      if (!(await flyingOk(v.stage, v.device!.facts.unit))) return;
      const map = settings().stageSources || {};
      return void sourcesNow({ ...map, [v.stage.id]: { ...map[v.stage.id], flying: true } });
    }
    if (x.shBlackout) {
      const [id, input] = x.shBlackout.split('|');
      await Devices.get(id)?.setBlackout?.(input, 50);
      for (const k of Object.keys(doubles)) if (doubles[k].device === id && doubles[k].input === input) delete doubles[k];
      if (page === 'test') startTest(testAt);
      return draw();
    }
    // the sensor test
    if (x.shTest || x.shTstage) {
      startTest((x.shTest || x.shTstage)!);
      return page === 'test' ? draw() : open('test');
    }
    if (b.hasAttribute('data-sh-tagain')) {
      startTest(testAt);
      return draw();
    }
    if (x.shOut) {
      const v = viewOf(testAt),
        what = x.shOut as SF.DeviceOutputTest;
      if (!v?.device?.testOutput) return;
      if (what !== 'off' && StageSources.provider().live?.(v.stage.stage)?.running)
        outSay = `${v.stage.name} is in use: its outputs are left alone.`;
      else {
        if (what === 'power' && !(await Dialog.confirm(`Put power on ${v.stage.name} for 5 seconds?\n\nIs the stage clear?`, { title: 'Test the power relay', ok: 'Power on', cancel: 'Cancel' }))) return; // prettier-ignore
        const r = v.device.testOutput(v.stage.id, what);
        outSay = r.ok ? '' : r.text;
      }
      return draw();
    }
    if (b.hasAttribute('data-sh-walk')) {
      startTest(testAt);
      const v = viewOf(testAt);
      v?.device?.walk?.(v.stage);
      return draw();
    }
    if (b.hasAttribute('data-sh-swap') && tally?.swap) {
      const v = viewOf(testAt)!,
        a = v.roles[tally.swap.want],
        c = v.roles[tally.swap.got],
        src = v.source!,
        is = (r: SF.RallyRoleAt, y: SF.RallyRoleAt) => r.role === y.role && (r.lane || 0) === (y.lane || 0);
      const roles = src.roles.map(r => (is(r, a.at) ? { ...r, input: c.input } : is(r, c.at) ? { ...r, input: a.input } : r));
      await sourcesNow(StageSources.assign(settings(), StageSources.stages().find(s => s.id === testAt)!, { roles, outputs: src.outputs })); // prettier-ignore
      startTest(testAt);
      return draw();
    }
    if (b.hasAttribute('data-sh-everyvirtual')) {
      let map = settings().stageSources || {};
      for (const s of StageSources.stages())
        if (!map[s.id]?.device) map = StageSources.assign({ ...settings(), stageSources: map }, s, { device: VirtualHall.ID });
      if (await sourcesNow(map)) HallDevices.virtual.set(true);
      return draw();
    }
    if (b.hasAttribute('data-sh-copylog')) {
      const text = Devices.log().map(({ id, e }) => [StageHw.clock(e.at + wall(), 3), id, e.input, e.hw ?? '', e.raw || ''].join('\t')); // prettier-ignore
      await navigator.clipboard.writeText(text.join('\r\n'));
      b.textContent = 'Copied';
    }
  }

  // ---- the lanes on the page of a DS or Trackmate ----
  const lanesHtml = (id: string) => {
    const d = Devices.get(id);
    return d ? StageHw.lanesHtml(d, views(), nowOf()) : '';
  };
  function bindLanes(host: HTMLElement | null, id: string) {
    if (!host) return;
    // (made anew: an answer that was taken back leaves its list at the old choice)
    const again = () => void (host.innerHTML = lanesHtml(id).replace(/^<div class="sh sh-in" id="sh-lanes">|<\/div>$/g, ''));
    lanesAgain = () => host.isConnected && again();
    host.onclick = ev => {
      if ((ev.target as HTMLElement).closest('button')) return void click(ev);
    };
    host.onchange = async ev => {
      const t = ev.target as HTMLSelectElement;
      if (!t.dataset.shLane) return;
      ev.stopPropagation();
      const input = t.dataset.shLane,
        stages = StageSources.stages(),
        [to, lane, role = 'lap'] = t.value.split('|'),
        was = views().find(v => v.roles.some(r => r.device === id && r.input === input));
      let map = settings().stageSources || {};
      const change = (s: SF.RallyStage, next: Partial<SF.StageSource> | null) =>
        (map = StageSources.assign({ ...settings(), stageSources: map }, s, next, stages));
      if (was) {
        const left = was.source!.roles.filter(r => !(r.device === id && r.input === input)),
          s = stages.find(x => x.id === was.stage.id)!;
        change(s, left.some(r => r.role !== 'marshal') ? { roles: left } : null);
      }
      if (to) {
        const s = stages.find(x => x.id === to)!,
          d = Devices.get(id)!;
        if (DeviceFacts.needsFlying(d.facts, StageSources.startOf(s)) && !(await flyingOk(s, d.facts.unit))) return again();
        const keep = map[to]?.device === id ? map[to].roles.filter(r => (r.lane || 0) !== Number(lane || 0) || r.role !== role) : [],
          button = d.inputs().find(i => i.role === 'marshal'),
          roles: SF.StageRole[] = [
            ...keep,
            { role: role as SF.RallyRole, device: id, input, ...(lane ? { lane: Number(lane) as SF.RallyLane } : {}) }
          ];
        if (button && !roles.some(r => r.role === 'marshal')) roles.push({ role: 'marshal', device: id, input: button.id });
        change(s, { device: id, roles });
        await useSource(to, map);
      } else await sourcesNow(map);
      again();
    };
    const lit: any = setInterval(() => {
      // any: an interval's id
      if (!host.isConnected) return clearInterval(lit);
      const d = Devices.get(id);
      host.querySelectorAll('[data-sh-lit]').forEach(el => {
        const e = d && Devices.last(id, (el as HTMLElement).dataset.shLit!);
        el.classList.toggle('on', !!e && performance.now() - e.at < 900);
      });
    }, 150);
    if (lit && lit.unref) lit.unref();
  }

  // the line under a page in the side list, and its light
  function railOf(id: string): { sub: string; tone: '' | 'ok' | 'warn' | 'bad' } {
    const v = StageSources.stages().length ? views() : [],
      n = v.length,
      bad = v.filter(x => x.level === 'bad').length;
    if (id === 'desk') return { sub: !n ? 'No stages yet' : bad ? `${n - bad} of ${n} stages timed` : `${n} ${n === 1 ? 'stage' : 'stages'} · all timed`, tone: !n ? '' : bad ? 'bad' : v.some(x => x.level === 'warn') ? 'warn' : 'ok' }; // prettier-ignore
    if (id === 'devices') {
      const on = Devices.all().filter(d => d.connected && d.id !== KeyboardDevice.ID).length,
        fresh = offersNow().length;
      return { sub: `${on} connected${fresh ? ` · ${fresh} new` : ''}`, tone: on ? 'ok' : '' };
    }
    if (id === 'test') {
      const done = v.map(x => x.source?.tested || 0),
        all = n > 0 && done.every(Boolean);
      return { sub: !n ? 'No stages yet' : all ? `All stages · ${StageHw.clock(Math.max(...done)).slice(0, 5)}` : `${done.filter(Boolean).length} of ${n} stages tested`, tone: all ? 'ok' : '' }; // prettier-ignore
    }
    if (id === 'keys') return { sub: settings().backupKeys === 'never' ? 'Off' : KeyboardDevice.range(StageSources.stages(), settings()) || 'A key per stage', tone: settings().backupKeys === 'never' ? '' : 'ok' }; // prettier-ignore
    if (id === 'diag') return { sub: 'Every crossing · device clocks', tone: '' };
    const d = Devices.get(id === 'virtual' ? VirtualHall.ID : id);
    if (!d) return { sub: '', tone: '' };
    const st = StageHw.feedsOf(d, v, settings()).stages.map(s => s.stage);
    return {
      sub: d.connected
        ? [d.status.state === 'ok' ? d.detail : d.status.text.toLowerCase(), st.length ? StageHw.stageWord(st) : '']
            .filter(Boolean)
            .join(' · ')
        : d.status.text,
      tone: d.connected ? (d.status.state === 'ok' ? 'ok' : 'warn') : st.length ? 'bad' : ''
    };
  }
  // (the first stage that is not tested yet)
  function firstTest() {
    const v = views();
    startTest((v.find(x => x.source && !x.source.tested) || v[0])?.stage.id || '');
  }
  // draws a page and keeps it up to date while it is on screen
  function show(el: HTMLElement, id: string) {
    stop();
    box = el;
    page = id;
    el.classList.add('sh');
    if (id === 'test' && !viewOf(testAt)) {
      firstTest();
    }
    el.innerHTML = '';
    draw();
    el.onclick = ev => void click(ev);
    const live = ['desk', 'devices', 'diag'].includes(id);
    timer = setInterval(() => (el.isConnected === false ? stop() : live && draw()), id === 'desk' ? 200 : 1000);
    if (timer && timer.unref) timer.unref();
  }
  /** the stages from their provider, then the light of the main menu */
  async function load() {
    const was = JSON.stringify(StageSources.stages());
    try {
      await StageSources.load();
    } catch (x) {
      console.error('The stages could not be read:', x);
    }
    if (JSON.stringify(StageSources.stages()) !== was) {
      if (box && page === 'test' && !viewOf(testAt)) firstTest();
      draw();
      lanesAgain?.();
    }
    if (typeof MainBar !== 'undefined' && document.getElementById?.('mb-lights')) MainBar.lights();
  }
  // the power of a stage again, after its board cut it: a person says so
  async function powerBack(id: string, stage: number, name: string): Promise<boolean> {
    const d = Devices.get(id),
      why = d?.powerHeld?.(stage);
    if (!d?.powerBack || !why) return false;
    if (!(await Dialog.confirm(`${why}.\n\nPut the power of ${name} back on? Is the stage clear?`, { title: 'Power back on', ok: 'Power on', cancel: 'Leave it off' }))) return false; // prettier-ignore
    const r = d.powerBack(stage);
    if (!r.ok) await Dialog.alert(r.text, { title: 'The power stays off' });
    return r.ok;
  }
  return {
    PAGES,
    show,
    stop,
    railOf,
    lanesHtml,
    bindLanes,
    load,
    open,
    startTest,
    addDialog,
    source: sourceDialog,
    use: useSource,
    powerBack,
    put
  };
})();
