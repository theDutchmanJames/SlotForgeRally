// The service park of Hall Control (SlotForge Rally): a window with the groups between two loops, the cars that still have to choose and one car's card,
// and the weather of the night. A choice is kept on the event through the running hall, so it is saved and written in the audit trail like everything
// else, and a card closes when its car is called. The hall goes on under the window. Also the small window for damage given by the Director.
const ServiceParkLib = (function (root: any) {
  // any: the page's window, which the module hangs its global on
  const Ask = ServiceAsk,
    T = HallText,
    G = RallyGame,
    C = ServiceCard;
  type Session = ReturnType<typeof HallRun.create>;
  type Card = SF.RallyServiceCard;
  type Tab = 'service' | 'weather';
  const { esc } = T;
  let box: HTMLDialogElement | null = null;

  const inputOf = (s: Session) => G.ofScene(s.scene());
  // which windows this rally has: nothing while every game system is off
  function has(cfg: SF.RallyCfg): { service: boolean; weather: boolean; damage: boolean } {
    const on = (s: SF.RallyGameSystem) => cfg.game[s].mode !== 'off';
    return {
      service: on('service') || on('tyres') || on('fuel'),
      weather: on('weather'),
      damage: on('damage') && cfg.game.damage.sources.director
    };
  }
  /** keeps a card of the desk; '' or why not */
  function give(s: Session, entryId: string, loop: number, card: Card, by?: string): string {
    return Ask.keep(s, entryId, loop, card, by);
  }

  function open(s: Session, more: { tab?: Tab; onClose?: () => void } = {}) {
    if (box) return;
    const can = has(s.hall.cfg());
    if (!can.service && !can.weather) return;
    let tab: Tab = more.tab === 'weather' && can.weather ? 'weather' : can.service ? 'service' : 'weather',
      at = -1, // the group and loop that is shown
      car: string | null = null,
      error = '',
      seen = '',
      timer: any = null; // any: an interval's id (Node and the page have different ones)
    const drafts = new Map<string, Card>(); // the choices that are not kept yet, by entry and loop
    const dlg = document.createElement('dialog');
    box = dlg;
    dlg.className = 'rh rh-dlg rh-sv';
    dlg.setAttribute('aria-label', 'Service park');
    dlg.innerHTML = `<div class="rh-sv-bar"><b data-at="title"></b><span class="rh-gs" role="group" aria-label="What to show"${can.service && can.weather ? '' : ' hidden'}><button type="button" data-sv-tab="service">Service</button><button type="button" data-sv-tab="weather">Weather</button></span><span class="muted" data-at="sub"></span><span class="rh-end"></span>${can.damage ? '<button type="button" class="btn sm" data-sv="damage">Give damage…</button>' : ''}<button type="button" class="btn sm" data-sv="close">Close</button></div><div data-at="service"><div class="rh-sv-tabs" data-at="tabs" role="group" aria-label="Group and loop"></div><div class="rh-sv-g"><div class="rh-sv-l" data-at="list"></div><article class="rh-sv-card" data-at="card"></article></div></div><div data-at="weather" class="rh-wx"></div>`;
    const part = (n: string) => dlg.querySelector(`[data-at="${n}"]`) as HTMLElement;

    const asks = () => new Map(Ask.waiting(s).map(a => [`${a.entryId}@${a.loop}`, a]));
    const stamp = () => `${s.version()}|${Ask.turn()}`;
    const parksOf = () => G.parks(inputOf(s)).filter(p => p.loop > 0 || can.service);
    // the group that waits for its cards now; else the last one that had service
    function choosePark(parks: SF.RallyGamePark[]) {
      const todo = (loop: (n: number) => boolean) => parks.findIndex(p => loop(p.loop) && p.todo > 0 && p.todo === p.open);
      const sent = asks();
      const first = [parks.findIndex(p => p.stops.some(v => sent.has(keyOf(v)))), parks.findIndex(p => p.loop > 0 && p.todo > 0), parks.findIndex(p => p.loop > 0 && p.open > 0), todo(n => n === 0), parks.findIndex(p => p.open > 0)].find(i => i >= 0); // prettier-ignore
      at = first ?? parks.length - 1;
      car = null;
    }
    const chosen = () => {
      const p = parksOf()[at];
      return p ? { p, stop: p.stops.find(v => v.entryId === car) || null } : null;
    };
    const keyOf = (v: SF.RallyGameStop) => `${v.entryId}@${v.loop}`;
    const saved = (v: SF.RallyGameStop): Card =>
      v.own ? { ...v.own } : v.loop ? (v.state === 'open' ? { ...G.EMPTY } : { ...v.stop.card }) : { ...v.stop.card };
    const cardOf = (v: SF.RallyGameStop): Card => (v.state === 'open' && drafts.get(keyOf(v))) || saved(v);

    function draw() {
      const sent = asks(); // (first: a card that is too late changes what follows)
      seen = stamp();
      const x = inputOf(s),
        focus = document.activeElement as HTMLElement | null,
        mark = focus && dlg.contains(focus) ? ['data-sv', 'data-sv-tyre', 'data-sv-part', 'data-sv-car', 'data-sv-park', 'data-sv-fuel'].map(a => (focus.hasAttribute(a) ? `[${a}="${CSS.escape(focus.getAttribute(a)!)}"]` : '')).find(Boolean) : ''; // prettier-ignore
      T.text(part('title'), tab === 'service' ? 'Service park' : 'Weather');
      dlg.querySelectorAll('[data-sv-tab]').forEach((b: HTMLElement) => b.setAttribute('aria-pressed', String(b.dataset.svTab === tab)));
      part('service').hidden = tab !== 'service';
      part('weather').hidden = tab !== 'weather';
      if (tab === 'weather') {
        T.text(part('sub'), C.weatherText(x));
        T.patch(part('weather'), C.weather(x, slot => (x.event.rotation && x.event.startWall !== null ? RallyRotation.slotTimes(x.event, slot, x.cfg).startWall : null))); // prettier-ignore
        return;
      }
      const parks = parksOf();
      if (at < 0 || at >= parks.length) choosePark(parks);
      const p = parks[at];
      if (!p) return void T.patch(part('list'), '<p class="muted">No car has checked in yet.</p>');
      if (!p.stops.some(v => v.entryId === car))
        car = (
          p.stops.find(v => sent.has(keyOf(v))) ||
          p.stops.find(v => v.state === 'open' && !v.own) ||
          p.stops.find(v => v.state === 'open') ||
          p.stops[0]
        ).entryId;
      const stop = p.stops.find(v => v.entryId === car)!;
      T.text(part('sub'), `${C.parkTitle(p)} · ${T.hm(s.clock.wall())}`);
      T.patch(part('tabs'), C.tabs(parks, at));
      T.patch(
        part('list'),
        C.list(x, p, car, v => sent.get(keyOf(v)) || null)
      );
      T.patch(part('card'), C.card(x, stop, cardOf(stop), error, sent.get(keyOf(stop)) || null));
      // (the text was written again: the keyboard stays where it was)
      if (mark && !dlg.contains(document.activeElement)) (dlg.querySelector(mark) as HTMLElement | null)?.focus();
    }
    const edit = (v: SF.RallyGameStop, to: Partial<Card>) => {
      const { auto: _, inTime: _i, by: _b, wall: _w, ...own } = cardOf(v);
      drafts.set(keyOf(v), { ...own, ...to });
      error = '';
    };
    const fuelTo = (v: SF.RallyGameStop, litres: number, up: boolean) => edit(v, { fuelL: PhoneCard.fuelL(v, litres, up) });
    function keep(v: SF.RallyGameStop, card: Card): boolean {
      error = give(s, v.entryId, v.loop, card);
      if (error) return false;
      drafts.delete(keyOf(v));
      return true;
    }
    async function act(b: HTMLElement) {
      const d = b.dataset,
        now = chosen();
      if (d.svTab) tab = d.svTab as Tab;
      else if (d.sv === 'close') return dlg.close();
      else if (d.sv === 'damage') return void damage(s, car).then(() => box === dlg && draw());
      else if (d.svPark) {
        at = Number(d.svPark);
        car = null;
      } else if (d.svCar) car = d.svCar;
      else if (d.sv === 'autoAll' && now) {
        const x = inputOf(s),
          sent = asks(),
          list = now.p.stops.filter(v => v.state === 'open' && !v.own && !sent.has(keyOf(v)));
        const ok = await Dialog.confirm(`${now.p.loop ? 'Every car nobody has chosen for gets the automatic service of the rulebook' : 'Every car nobody has chosen for starts on the best tyres for its first loop, with the fuel the rulebook advises'}: ${list.map(v => x.event.entries.find(e => e.entryId === v.entryId)?.no).join(', ')}.\n\nIt can still be changed until a car is called.`, { title: `Choose for ${T.plural(list.length, 'car')}?`, ok: 'Choose for them', cancel: 'Not yet' }); // prettier-ignore
        if (!ok || box !== dlg) return;
        for (const v of list) if (!keep(v, G.autoFor(x, v))) break;
      } else if (now?.stop && now.stop.state === 'open') {
        const v = now.stop,
          c = cardOf(v);
        if (d.svTyre) edit(v, { tyres: d.svTyre });
        else if (d.svPart)
          edit(v, {
            // (a broken part that was mended only so far: now as a whole)
            ...(c.levels ? { levels: Object.fromEntries(Object.entries(c.levels).filter(([p]) => p !== d.svPart)) } : {}),
            repair: c.repair.includes(d.svPart as SF.RallyPart)
              ? c.repair.filter(p => p !== d.svPart)
              : [...c.repair, d.svPart as SF.RallyPart]
          });
        else if (d.sv === 'spare') edit(v, { spare: !(c.spare ?? s.hall.cfg().game.tyres.spare.carry) });
        else if (d.sv === 'less' || d.sv === 'more')
          fuelTo(v, (c.fuelL || v.stop.before.fuelL) + (d.sv === 'more' ? 1 : -1), d.sv === 'more');
        else if (d.sv === 'refuse') Ask.refuse(s, v);
        else if (d.sv === 'accept') {
          error = Ask.accept(s, v);
          if (!error) drafts.delete(keyOf(v));
        } else if (d.sv === 'reset') (drafts.delete(keyOf(v)), (error = ''));
        else if (d.sv === 'auto') {
          const x = inputOf(s),
            e = x.event.entries.find(y => y.entryId === v.entryId)!;
          if (v.loop && !(await Dialog.confirm(C.autoText(x, v), { title: `Auto service for car ${e.no}?`, ok: 'Apply auto service', cancel: 'Cancel' }))) return; // prettier-ignore
          if (box !== dlg) return;
          keep(v, G.autoFor(x, v));
        } else if (d.sv === 'done' && keep(v, c)) {
          // (on to the next car nobody has chosen for)
          const next = chosen()?.p.stops.find(y => y.state === 'open' && !y.own);
          if (next) car = next.entryId;
        }
      }
      draw();
    }
    dlg.addEventListener('click', (ev: MouseEvent) => {
      const b = (ev.target as HTMLElement).closest('button');
      if (b) act(b as HTMLElement).catch(e => console.error('Service park:', e));
    });
    dlg.addEventListener('change', (ev: Event) => {
      const el = ev.target as HTMLInputElement,
        now = chosen();
      if (el.dataset.svFuel !== undefined && now?.stop?.state === 'open') {
        const litres = Number(el.value.replace(',', '.'));
        if (Number.isFinite(litres)) fuelTo(now.stop, litres, false);
        // (what was typed may be the text that is there already)
        draw();
        const f = part('card').querySelector('[data-sv-fuel]') as HTMLInputElement | null;
        if (f) f.value = f.getAttribute('value') || '';
      }
      if (el.dataset.wxStage) {
        const ctx = s.ctx(),
          o = s.take(s.hall.change(e => G.setWeather(e, Number(el.dataset.wxStage), Number(el.dataset.wxSlot), el.value as SF.RallyWeatherState, ctx), ctx)); // prettier-ignore
        if (o.error) Dialog.alert(o.error);
        draw();
      }
    });
    dlg.addEventListener('close', () => {
      clearInterval(timer);
      dlg.remove();
      box = null;
      more.onClose?.();
    });
    document.body.appendChild(dlg);
    dlg.showModal();
    draw();
    // (the hall goes on: a car that is called closes its card here too)
    timer = setInterval(() => {
      if (stamp() !== seen && !(document.activeElement as HTMLElement | null)?.matches?.('[data-sv-fuel],[data-wx-stage]')) draw();
    }, 500);
  }
  const close = () => box?.close();

  // ---- damage by the Director ----
  async function damage(s: Session, carId: string | null = null): Promise<void> {
    const sc = s.scene(),
      cars = sc.event.entries.filter(e => e.checkIn === 'in'),
      done = (id: string, stage: number) => sc.results.some(r => r.entryId === id && r.stage === stage && RallyRotation.hasResult(r)),
      onDesk = sc.view.desks.find(d => d.stage === sc.focus && d.entryId),
      first = carId || onDesk?.entryId || cars[0]?.entryId;
    if (!first) return;
    const stageFor = (id: string) => sc.view.desks.find(d => d.entryId === id)?.stage ?? RallyEffects.planOf(sc.event, sc.entry(id)!).find(p => !done(id, p.stage))?.stage ?? sc.event.stages[0].stage; // prettier-ignore
    const pick = (name: string, label: string, list: [string, string][], on: string) => `<div class="rh-frow rh-short"><span>${label}</span><span><select class="rh-line" data-${name} aria-label="${label}">${list.map(([v, t]) => `<option value="${esc(v)}"${v === on ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></span></div>`; // prettier-ignore
    const m = sc.cfg.game.damage,
      r = await HallPads.ask<Omit<SF.RallyDamageOrder, 'by' | 'wall'>>({
        title: 'Give damage',
        sub: 'Damage the marshal or the Director saw. It is virtual: the car itself is not touched.',
        body: `${pick('car', 'Car', cars.map(e => [e.entryId, `${e.no} ${T.nameOf(e)} · ${e.carName || ''}`]), first)}${pick('part', 'Part', RallyDamage.PARTS.map(p => [p, G.PART[p]]), 'suspension')}${pick('level', 'How bad', [['1', 'Level 1'], ['2', 'Level 2'], ['3', `Level 3 · ${m.heavy === 'retire' ? 'out of the rally' : 'back after the next service'}`]], '1')}${pick('stage', 'From stage', sc.event.stages.map(x => [String(x.stage), `${x.stage} ${x.name}`]), String(stageFor(first)))}${HallPads.reasons(['Hit the barrier', 'Rolled', 'Landed hard', 'Lost a wheel'])}<p class="muted">Every level costs ${m.pctPerLevel} % from that stage until it is repaired${m.mode === 'clock' ? '' : ' (show only: it changes no time)'}. A stage the car has driven is worked out again.</p>`, // prettier-ignore
        foot: `${HallPads.CANCEL}<button type="button" class="btn primary" data-send>Give damage</button>`,
        focus: '[data-part]',
        send(b, fail) {
          const v = (n: string) => (b.querySelector(`[data-${n}]`) as HTMLSelectElement).value,
            reason = HallPads.reasonOf(b);
          if (!reason) return fail('Give a reason.', '[data-reason-text]');
          return { entryId: v('car'), part: v('part') as SF.RallyPart, levels: Number(v('level')), stage: Number(v('stage')), reason };
        }
      });
    if (!r) return;
    const ctx = s.ctx(),
      o = s.take(s.hall.change(e => RallyDamage.addDamage(e, r, ctx), ctx));
    if (o.error) await Dialog.alert(o.error);
  }

  // ---- what Hall Control says about it ----
  /** the lines of the Tools menu: [id, text, the small words] */
  function tools(cfg: SF.RallyCfg): [string, string, string][] {
    const h = has(cfg);
    return [
      ...(h.service ? [['service', 'Service park…', 'tyres, fuel and repairs between the loops'] as [string, string, string]] : []),
      ...(h.weather ? [['weather', 'Weather…', 'the night per stage and slot'] as [string, string, string]] : []),
      ...(h.damage ? [['damage', 'Give damage…', 'what the marshal or you saw'] as [string, string, string]] : [])
    ];
  }
  /** the pill in the bar while a group is between two loops ('' when there is none) */
  function cue(sc: SF.HallScene, s: Session | null = null): string {
    const list = G.inService(G.ofScene(sc)),
      sent = s && has(sc.cfg).service ? Ask.waiting(s).length : 0,
      asks = sent ? `${T.plural(sent, 'card')} sent from ${sent > 1 ? 'phones' : 'a phone'}` : '';
    if (!list.length)
      return (
        asks &&
        `<button type="button" class="rh-pill rh-sv-pill" data-service title="Accept or refuse what the racers chose"><i></i><b>Start cards</b> ${asks}</button>`
      );
    const todo = list.reduce((a, p) => a + p.todo, 0),
      groups = list.map(p => p.group).filter(Boolean);
    return `<button type="button" class="rh-pill rh-sv-pill" data-service title="Tyres, fuel and repairs before the next loop"><i></i><b>Service${groups.length ? ` · ${groups.length > 1 ? 'groups' : 'group'} ${esc(groups.join(', '))}` : ''}</b> ${todo ? `${T.plural(todo, 'car')} without a card` : 'all chosen'}${asks && ' · ' + asks}</button>`;
  }

  const api = { has, give, open, close, damage, tools, cue, isOpen: () => !!box };
  root.ServicePark = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var ServicePark: typeof ServiceParkLib;
