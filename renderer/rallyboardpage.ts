// Puts the page of a Rally board (rallyboardui.ts) on App Settings › Timing Hardware and does what its buttons say. The boards themselves are
// HallDevices.boards (rallyboard.ts). A change of pins stays a draft until Save to the board; the page is drawn again as things happen, without touching
// what did not change.
const RallyBoardPage = (() => {
  type View = Parameters<typeof RallyBoardUi.pageHtml>[0];
  type Tab = View['tab'];
  type Kind = SF.RallyBoardKind;
  type Role = SF.RallyBoardInRole | SF.RallyBoardOutRole;
  const boards = () => HallDevices.boards;
  const settings = (): SF.Settings => state.settings || {};
  const wall = () => Date.now() - performance.now();
  const NOTHING_MS = 10000;
  let box: HTMLElement | null = null,
    id = '',
    tab: Tab = 'pins',
    timer: any = 0, // any: an interval's id
    finder = false, // "Find the beam" is on
    hit: { pin: string; at: number } | null = null,
    walk: ReturnType<typeof RallyPins.findStart> | null = null,
    say: View['say'] = null,
    saving = false,
    listening = ''; // the board that has finder mode on now

  const link = () => boards().link(id);
  const cfgOf = (s: SF.RallyStage) => RallyStage.cfgFor(s, StageSources.provider().rulebook?.());
  function view(): View {
    const b = boards(),
      layout = b.draftOf(id),
      stages = StageSources.stages(),
      places = b.places(id),
      L = link(),
      was = b.layoutOf(id),
      changed = new Set<string>();
    const old = was ? RallyPins.used(was) : new Map();
    for (const [pin, at] of RallyPins.used(layout)) {
      const x = old.get(pin),
        cfgNow = JSON.stringify(layout.slots[at.slot - 1][RallyPins.isIn(at.role) ? 'inputs' : 'outputs']),
        cfgWas = x && was ? JSON.stringify(was.slots[at.slot - 1][RallyPins.isIn(at.role) ? 'inputs' : 'outputs']) : '';
      if (!x || x.slot !== at.slot || x.role !== at.role || (cfgNow !== cfgWas && !same(was!, layout, at.slot, at.role))) changed.add(pin);
    }
    const elsewhere = Object.fromEntries(
      Object.entries(settings().stageSources || {}).flatMap(([stage, s]) =>
        s.device && s.device !== id ? [[stage, Devices.get(s.device)?.name || 'another device']] : []
      )
    );
    const live: Record<number, string> = {},
      held: Record<number, string> = {},
      max: Record<number, number> = {},
      noCut: Record<number, string> = {};
    let ignoreMarshal = false;
    const d = Devices.get(id)!;
    for (const [slot, stage] of Object.entries(places)) {
      const s = stages.find(x => x.id === stage),
        n = Number(slot);
      if (!s) continue;
      const now = StageSources.provider().live?.(s.stage),
        q = L?.slots[n - 1];
      if (now?.running) live[n] = now.text;
      else if (q && ['armed', 'countdown', 'running'].includes(q.state)) live[n] = q.state === 'armed' ? 'Ready to start' : 'Running';
      const h = d.powerHeld?.(s.stage);
      if (h) held[n] = h;
      const run = cfgOf(s).run;
      max[n] = run.maxTimeSec;
      const src = StageSources.sourceOf(s, settings());
      if (src?.device === id) noCut[n] = b.noCut(id, src, cfgOf(StageSources.forHall(s, settings())));
      if (run.marshalButton === 'ignore') ignoreMarshal = true;
    }
    const at = hit && RallyPins.used(layout).get(hit.pin),
      s = at && b.stageOn(id, at.slot);
    const text = !hit
      ? ''
      : `Last: <b class="num">${StageHw.esc(RallyLink.pinLabel(hit.pin))}</b> → ${at ? `<b>${StageHw.esc(`${s ? 'Stage ' + s.stage : 'Slot ' + at.slot} · ${RallyPins.label(layout, at.slot, at.role)}`)}</b>` : `<button type="button" class="btn sm" data-rb-pin="${hit.pin}">Give it a role</button>`} · <span class="num ok">${StageHw.clock(hit.at + wall(), 3)}</span>`;
    const saved = b.saved(id);
    return {
      id,
      d,
      board: b.boardOf(id),
      letter: b.letterOf(id),
      name: b.nameOf(id),
      uid: L?.version?.uid || saved.uid || null,
      fresh: b.isFresh(id) && !Object.values(places).some(Boolean) && !RallyBoardUi.usedSlots(layout).length,
      tab,
      layout,
      changes: b.changesOf(id),
      changed,
      stages,
      places,
      lanes: Object.fromEntries(Object.keys(places).flatMap(n => (b.laneAt(id, Number(n)) ? [[n, b.laneAt(id, Number(n))!]] : []))),
      elsewhere,
      sketch: L ? L.sketch() : { ...RallyLink.sketchState(null, []), fw: saved.fw || '' },
      clock: ms => StageHw.clock(ms + wall(), 3),
      find: { on: finder, hit, text },
      walk,
      walkNote: walk && walk.found.length < walk.stages.flatMap(x => x.roles).length && performance.now() - walk.lastAt > NOTHING_MS ? '<b>Nothing seen for 10 s.</b> Is the light of the beam on, and is its wire on this board?' : '', // prettier-ignore
      slots: L?.slots || [],
      pressed: b.pressed(id),
      live,
      held,
      busy: b.busy(id),
      saving,
      say,
      max,
      noCut,
      cut: saved.cut !== false,
      marginMs: saved.marginMs ?? RallyBoards.CUT_MARGIN_MS,
      ignoreMarshal,
      log: L?.lastLines || [],
      otherSketches: []
    };
  }
  const same = (a: SF.RallyBoardLayout, b: SF.RallyBoardLayout, slot: number, r: Role) => {
    const k = RallyPins.isIn(r) ? 'inputs' : 'outputs',
      of = (l: SF.RallyBoardLayout) => JSON.stringify((l.slots[slot - 1][k] as Record<string, unknown>)[r]);
    return of(a) === of(b);
  };
  const filesOf = (b: Kind, id: string) => {
    const L = boards().draftOf(id),
      mine = boards().boardOf(id) === b,
      stages = L.slots.map((_, i) => {
        const s = boards().stageOn(id, i + 1);
        return s ? `Stage ${s.stage} ${s.name}` : undefined;
      });
    const pins = mine ? RallyLink.pinsText(L, { board: b, id: boards().letterOf(id), name: boards().nameOf(id), uid: boards().saved(id).uid, stages, date: new Date().toISOString().slice(0, 10) }) : null; // prettier-ignore
    return RallySketch.filesFor(b, { pins });
  };
  const sketchFacts = () => ({
    version: RallySketch.version,
    zip: (b: Kind) => RallySketch.zipName(b),
    size: (b: Kind) => Math.round(filesOf(b, id).reduce((n, f) => n + f.text.length, 0) / 1024),
    runs: Object.fromEntries(boards().ids().filter(x => x !== id && boards().saved(x).fw).map(x => [boards().boardOf(x), `${boards().nameOf(x)} runs ${boards().saved(x).fw}.`])) as Partial<Record<Kind, string>> // prettier-ignore
  });
  function draw() {
    if (!box) return;
    if (box.isConnected === false || state.hwSub !== id) return stop();
    if (!Devices.get(id)) return;
    StageHwView.put(box, RallyBoardUi.pageHtml(view(), sketchFacts()));
  }

  // ---- finder mode on the board, only while the page wants it ----
  function follow() {
    const want = box && (finder || (tab === 'find' && walk)) ? id : '';
    if (listening && listening !== want) boards().link(listening)?.send(RallyLink.C.finder(false));
    if (want && want !== listening) boards().link(want)?.send(RallyLink.C.finder(true));
    listening = want;
  }
  function stop() {
    clearInterval(timer);
    timer = 0;
    box = null;
    finder = false;
    walk = null;
    follow();
  }

  function show(el: HTMLElement, board: string) {
    stop();
    if (id !== board) {
      hit = null;
      say = null;
    }
    id = board;
    box = el;
    el.classList.add('sh', 'rbd');
    el.innerHTML = '';
    draw();
    el.onclick = ev => void click(ev);
    el.onchange = ev => void change(ev);
    el.onkeydown = ev => {
      const r = (ev.target as HTMLElement).closest<HTMLElement>('[data-rb-row]');
      if (r && ev.target === r && (ev.key === 'Enter' || ev.key === ' ')) {
        ev.preventDefault();
        pinDialog(r.dataset.rbRow!);
      } else if (ev.key === 'Enter' && (ev.target as HTMLElement).matches('[data-rb-goto]')) goto(ev.target as HTMLInputElement);
    };
    timer = setInterval(() => (el.isConnected === false ? stop() : draw()), 1000);
    if (timer.unref) timer.unref();
  }

  // ---- what the boards say while the page is open ----
  function onMessage(from: string, m: SF.RallyBoardMessage) {
    if (from !== id || !box) return;
    if (m.type === 'finder') {
      const L = boards().draftOf(id),
        at = RallyPins.used(L).get(m.pin),
        cfg = at && RallyPins.isIn(at.role) ? L.slots[at.slot - 1].inputs[at.role] : null,
        active = m.level === (cfg?.inv ? 1 : 0);
      if (walk) RallyPins.findHit(walk, m.pin, m.level, m.at, !!cfg?.inv);
      if (active) hit = { pin: m.pin, at: m.at };
      draw();
    } else if (m.type === 'error' && tab === 'outputs') {
      say = { tone: 'warn', text: `The board said: ${m.text}.` };
      draw();
    } else if (m.type === 'restart' || m.type === 'ready') {
      // (a restart ends finder mode on the board)
      if (listening === id) {
        listening = '';
        follow();
      }
      draw();
    } else if (['state', 'marshal', 'layout', 'safe', 'noisy'].includes(m.type)) draw();
  }

  // ---- changes ----
  const edit = (l: SF.RallyBoardLayout, place?: { slot: number; stage: string }) => {
    say = null;
    boards().edit(id, l, place);
    draw();
  };
  const placeOk = async (stage: string) => {
    const by = view().elsewhere[stage],
      s = StageSources.stages().find(x => x.id === stage)!;
    return (
      !by ||
      (await Dialog.confirm(`${by} times ${s.name} now.\n\nWhen you save, ${boards().nameOf(id)} times it, and ${by} does not any more.`, {
        title: 'Move this stage?',
        ok: 'Move it here',
        cancel: 'Leave it'
      }))
    );
  };
  async function change(ev: Event) {
    const t = ev.target as HTMLInputElement & HTMLSelectElement;
    if (t.dataset.rbPlace) {
      const slot = Number(t.dataset.rbPlace);
      if (t.value && !(await placeOk(t.value))) return draw();
      return edit(boards().draftOf(id), { slot, stage: t.value });
    }
    if (t.hasAttribute('data-rb-goto')) return goto(t);
  }
  function goto(t: HTMLInputElement) {
    const v = t.value.trim();
    if (!v) return;
    const pin = RallyLink.normPin(/^\d+$/.test(v) ? (boards().boardOf(id) === 'esp32' ? 'IO' : 'D') + v : v, boards().boardOf(id));
    if (!pin) return void Dialog.alert(`${v} is not a pin of this board.`, { title: 'No such pin' });
    t.value = '';
    pinDialog(pin);
  }
  const freeSlot = () => {
    const p = boards().places(id),
      used = RallyBoardUi.usedSlots(boards().draftOf(id)),
      all = boards()
        .draftOf(id)
        .slots.map((_, i) => i + 1);
    return all.find(n => used.includes(n) && !p[n]) ?? all.find(n => !used.includes(n) && !p[n]) ?? null;
  };

  async function click(ev: MouseEvent): Promise<any> {
    // any: nothing, or what a window it opened gave back
    const t = ev.target as HTMLElement,
      b = t.closest('button');
    if (!b) {
      const pin = t.closest('[data-rb-pin]')?.getAttribute('data-rb-pin') || t.closest('[data-rb-row]')?.getAttribute('data-rb-row');
      return pin ? pinDialog(pin) : undefined;
    }
    if (b.disabled) return;
    const x = b.dataset,
      L = link(),
      B = boards(),
      has = (a: string) => b.hasAttribute('data-rb-' + a);
    if (x.rbTab) {
      tab = x.rbTab as Tab;
      say = null;
      if (tab !== 'pins') finder = false;
      if (tab !== 'find') walk = null;
      follow();
      return draw();
    }
    if (x.rbPin) return pinDialog(x.rbPin);
    if (has('connect')) {
      b.disabled = true;
      const ok = await B.kind
        .instances()
        .find(i => i.id === id)
        ?.connect?.();
      b.disabled = false;
      draw();
      if (!ok && !B.connected(id) && (await Dialog.confirm(`${B.nameOf(id)} was not found. Is it plugged in?`, { title: 'Not connected', ok: 'Choose its port', cancel: 'Close' }))) StageHwView.addDialog('board'); // prettier-ignore
      return;
    }
    if (has('close')) {
      if (B.busy(id) && !(await Dialog.confirm(`${B.busy(id)} on this board.\n\nWithout the board its times do not come in, and its power goes off.`, { title: 'Disconnect the board?', ok: 'Disconnect', cancel: 'Keep it' }))) return; // prettier-ignore
      return Devices.get(id)?.close?.();
    }
    if (has('test')) {
      const first = Object.values(B.places(id)).find(Boolean);
      if (first) StageHwView.startTest(first);
      return StageHwView.open('test');
    }
    if (has('rename')) {
      const name = box!.querySelector<HTMLInputElement>('[data-rb-name]')?.value.trim(),
        letter = box!.querySelector<HTMLSelectElement>('[data-rb-letter]')?.value,
        was = new Set(B.ids());
      b.disabled = true;
      const r = await B.welcome(id, { letter, name });
      b.disabled = false;
      say = { tone: r.ok ? 'ok' : 'warn', text: r.text };
      const next = B.ids().find(i => !was.has(i));
      if (r.ok && next) StageHwView.open(next);
      return draw();
    }
    if (has('forget')) {
      if (!(await Dialog.confirm(`Forget ${B.nameOf(id)}?\n\nSlotForge Rally does not connect it by itself any more, and its stages have no timing. The board keeps its own pins.`, { title: 'Forget this board', ok: 'Forget it', cancel: 'Keep it' }))) return; // prettier-ignore
      await B.forget(id);
      return StageHwView.open('devices');
    }
    if (x.rbReady) {
      const r = RallyLink.readyLayouts(B.boardOf(id)).find(y => y.key === x.rbReady)!,
        now = B.draftOf(id);
      if (RallyBoardUi.usedSlots(now).length && !(await Dialog.confirm(`Replace every pin with the layout “${r.label}”?\n\nYour stages stay. Nothing goes to the board until you save.`, { title: 'Ready-made layout', ok: 'Use this layout', cancel: 'Keep my pins' }))) return; // prettier-ignore
      tab = 'pins';
      edit(RallyPins.ready(now, r.layout));
      return suggestPlaces();
    }
    if (x.rbChips) {
      const { layout, lost } = RallyPins.chips(B.draftOf(id), Number(x.rbChips), B.boardOf(id)),
        what = lost.map(l => `${RallyLink.pinLabel(l.pin)}: ${B.slotName(id, l.slot)}, ${RallyPins.label(B.draftOf(id), l.slot, l.role).toLowerCase()}`); // prettier-ignore
      if (what.length && !(await Dialog.confirm(`These lose their pin and need another one:\n\n${what.join('\n')}\n\nNothing goes to the board until you save.`, { title: '74HC595 chips', ok: 'Change the chips', cancel: 'Cancel' }))) return; // prettier-ignore
      return edit(layout);
    }
    if (has('print')) return print();
    if (has('finder')) {
      finder = !finder;
      follow();
      return draw();
    }
    if (has('undo')) {
      B.undo(id);
      say = null;
      return draw();
    }
    if (has('save')) return save();
    // ---- find the sensors
    if (x.rbFstage) {
      const p = B.places(id),
        at = Object.keys(p).filter(n => p[Number(n)] === x.rbFstage);
      for (const n of at) edit(B.draftOf(id), { slot: Number(n), stage: '' });
      if (at.length) return;
      const slot = freeSlot();
      if (!slot) return Dialog.alert(`${B.nameOf(id)} has ${B.draftOf(id).slots.length} stage slots, and all are used.`, { title: 'No slot left' }); // prettier-ignore
      return (await placeOk(x.rbFstage)) ? edit(B.draftOf(id), { slot, stage: x.rbFstage }) : undefined;
    }
    if (has('fstart')) {
      const p = B.places(id),
        lay = B.draftOf(id);
      walk = RallyPins.findStart(
        Object.keys(p)
          .map(Number)
          .filter(n => p[n])
          .sort((a, c) => (B.stageOn(id, a)?.stage || 0) - (B.stageOn(id, c)?.stage || 0))
          .flatMap(slot => {
            const s = B.stageOn(id, slot);
            if (!s) return [];
            const roles = B.laneAt(id, slot) ? ['lap1' as const] : StageSources.beams(s).map(r => RallyPins.boardRole(r)).filter(r => r !== null); // prettier-ignore
            return [
              {
                slot,
                name: s.name + (B.laneAt(id, slot) ? ` lane ${B.laneAt(id, slot)}` : ''),
                roles: lay.slots[slot - 1].inputs.marshal ? [...roles, 'marshal' as const] : roles
              }
            ];
          }),
        performance.now()
      );
      follow();
      return draw();
    }
    if (x.rbFgo && walk) {
      walk.now = Number(x.rbFgo);
      return draw();
    }
    if (has('fagain') && walk) {
      RallyPins.findAgain(walk);
      walk.lastAt = performance.now();
      return draw();
    }
    if (has('fcancel')) {
      walk = null;
      follow();
      return draw();
    }
    if (has('fuse') && walk) {
      const next = RallyPins.findUse(B.draftOf(id), walk);
      walk = null;
      tab = 'pins';
      follow();
      return edit(next);
    }
    // ---- the outputs
    const send = (cmd: string) => {
      const r = L?.send(cmd) || 'closed';
      say = r === 'sent' ? null : { tone: 'warn', text: r === 'closed' ? 'The board is not connected.' : 'The board does not answer now. Try again in a moment.' }; // prettier-ignore
      draw();
    };
    if (x.rbCount) return send(RallyLink.C.testCountdown(Number(x.rbCount), 'G', 1000));
    if (x.rbBulbs) return send(RallyLink.C.testLights(Number(x.rbBulbs), 3000));
    if (x.rbClear) return send(RallyLink.C.clear(Number(x.rbClear)));
    if (has('stop')) return send(RallyLink.C.testOff());
    if (x.rbPower) {
      const [slot, on] = x.rbPower.split('|').map(Number),
        name = B.stageOn(id, slot)?.name || `slot ${slot}`;
      if (!on) {
        send(RallyLink.C.testOff());
        return send(RallyLink.C.power(slot, false));
      }
      if (!(await Dialog.confirm(`Put power on ${name} for 5 seconds?\n\nIs the stage clear?`, { title: 'Test the power relay', ok: 'Power on', cancel: 'Cancel' }))) return; // prettier-ignore
      return send(RallyLink.C.testOutput(slot, 'power', 5000));
    }
    if (x.rbBack) {
      const s = B.stageOn(id, Number(x.rbBack));
      if (s && (await StageHwView.powerBack(id, s.stage, s.name))) draw();
      return;
    }
    if (has('cut')) {
      await B.keep(id, { cut: B.saved(id).cut === false });
      return draw();
    }
    if (x.rbMball) return edit(RallyPins.change(B.draftOf(id), l => l.slots.forEach(s => (s.mb = x.rbMball as 'cut' | 'rep'))));
    if (x.rbInvall) return edit(RallyPins.change(B.draftOf(id), l => l.slots.forEach(s => RallyLink.BEAMS.forEach(r => s.inputs[r as SF.RallyBoardInRole] && (s.inputs[r as SF.RallyBoardInRole]!.inv = x.rbInvall === '1' ? 1 : 0))))); // prettier-ignore
    if (x.rbStep) {
      const [what, by] = x.rbStep.split('|'),
        d = Number(by),
        lay = B.draftOf(id);
      if (what === 'margin') {
        await B.keep(id, { marginMs: Math.max(0, Math.min(5000, (B.saved(id).marginMs ?? RallyBoards.CUT_MARGIN_MS) + d * 50)) });
        return draw();
      }
      return edit(
        RallyPins.change(lay, l => {
          if (what === 'safe') l.options.safe = Math.max(1000, Math.min(60000, l.options.safe + d * 500));
          if (what === 'glitch') l.options.glitch = Math.max(0, Math.min(10000, l.options.glitch + d * 100));
          if (what === 'blackall')
            for (const s of l.slots)
              for (const r of RallyLink.BEAMS as SF.RallyBoardInRole[])
                if (s.inputs[r]) s.inputs[r]!.blackoutMs = Math.max(0, Math.min(RallyLink.BLACKOUT_MAX, s.inputs[r]!.blackoutMs + d * 5));
        })
      );
    }
    if (x.rbZip) return download(x.rbZip as Kind);
    if (has('copy')) {
      await navigator.clipboard.writeText((L?.lastLines || []).map(l => `${StageHw.clock(l.at + wall(), 3)} ${l.out ? '>' : '<'} ${l.text}`).join('\r\n')); // prettier-ignore
      b.textContent = 'Copied';
    }
  }
  // the stages that nothing times yet, on the slots that fit them: a layout that was just chosen is of use at once
  function suggestPlaces() {
    const B = boards(),
      free = StageSources.stages().filter(s => !settings().stageSources?.[s.id]?.device && !Object.values(B.places(id)).includes(s.id));
    for (const slot of RallyBoardUi.usedSlots(B.draftOf(id))) {
      if (B.places(id)[slot]) continue;
      const have = RallyPins.inputs(B.draftOf(id)).filter(i => i.group === String(slot) && i.role !== 'marshal'),
        i = free.findIndex(s => {
          const need = StageSources.beams(s);
          return need.length === have.length && need.every(r => have.some(h => h.role === r.role && (h.lane || 0) === (r.lane || 0)));
        });
      if (i >= 0) B.edit(id, B.draftOf(id), { slot, stage: free.splice(i, 1)[0].id });
    }
    draw();
  }
  async function save() {
    saving = true;
    say = null;
    draw();
    const r = await boards().save(id);
    saving = false;
    say = { tone: r.ok ? 'ok' : 'warn', text: r.text };
    await StageHwView.load();
    draw();
  }
  // (of: the board whose pins go along; without one the pins of the sketch itself)
  function zip(
    b: Kind,
    of = boards()
      .ids()
      .find(x => boards().boardOf(x) === b)
  ) {
    const bytes = ZipFile.make(of ? filesOf(b, of) : RallySketch.filesFor(b, {})),
      a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/zip' }));
    a.download = RallySketch.zipName(b);
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }
  function download(b: Kind) {
    zip(b, id);
    say = { tone: 'ok', text: `${RallySketch.zipName(b)} is in your Downloads folder. HOW-TO-UPLOAD.txt in it has the steps.` };
    draw();
  }
  function print() {
    const f = document.createElement('iframe');
    f.className = 'rbd-print';
    f.srcdoc = RallyBoardUi.printHtml(view(), new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }));
    f.onload = () => {
      f.contentWindow!.onafterprint = () => f.remove();
      f.contentWindow!.print();
    };
    document.body.appendChild(f);
  }

  // ---- the window of a pin ----
  function pinDialog(pin: string) {
    const B = boards(),
      at = RallyPins.used(B.draftOf(id)).get(pin),
      gaps = [1, 2, 3, 4].find(n => n <= B.draftOf(id).slots.length && RallyBoardUi.missing(view(), n).length),
      pick: { slot: number; role: Role | '' } = {
        slot: at?.slot || gaps || Number(Object.keys(B.places(id))[0]) || 1,
        role: at?.role || ''
      };
    // (the window has a layout of its own: Cancel leaves everything)
    let lay = B.draftOf(id);
    const d = document.createElement('dialog');
    d.className = 'appdlg sh sh-dlg rbd rbd-dlg';
    const drawIt = () => StageHwView.put(d, RallyBoardUi.pinHtml({ ...view(), layout: lay }, pin, pick));
    const close = () => {
      d.close();
      d.remove();
      draw();
    };
    const set = (more: Partial<SF.RallyBoardInPin>) => {
      if (pick.role) lay = RallyPins.setRole(lay, pick.slot, pick.role, pin, more);
      drawIt();
    };
    d.onclick = ev => {
      const b = (ev.target as HTMLElement).closest('button');
      if (!b || b.disabled) return;
      const x = b.dataset;
      if (b.hasAttribute('data-rb-cancel')) return close();
      if (x.rbPslot) {
        pick.slot = Number(x.rbPslot);
        if (pick.role) set({});
        return drawIt();
      }
      if (x.rbProle) {
        const was = RallyPins.used(lay).get(pin);
        if (was && was.role !== x.rbProle) lay = RallyPins.without(lay, pin);
        pick.role = x.rbProle as Role;
        return set({});
      }
      if (x.rbPinv) return set({ inv: x.rbPinv === '1' ? 1 : 0 });
      if (x.rbPedge) return set({ edge: x.rbPedge as 'b' | 'c' });
      if (x.rbStep) {
        const now = RallyPins.isIn(pick.role as Role) ? lay.slots[pick.slot - 1].inputs[pick.role as SF.RallyBoardInRole] : null;
        return set({ blackoutMs: Math.max(0, Math.min(RallyLink.BLACKOUT_MAX, (now?.blackoutMs ?? RallyLink.BLACKOUT) + Number(x.rbStep.split('|')[1]) * 5)) }); // prettier-ignore
      }
      if (b.hasAttribute('data-rb-pfree')) {
        lay = RallyPins.without(B.draftOf(id), pin);
        edit(lay);
        return close();
      }
      if (b.hasAttribute('data-rb-puse')) {
        set({});
        edit(lay);
        close();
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
  /** opens the page of a board at one of its parts */
  function open(board: string, part?: Tab) {
    if (part) tab = part;
    StageHwView.open(board);
  }
  return { show, stop, open, onMessage, draw, zip };
})();
