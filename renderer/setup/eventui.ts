// What the pages of a rally do (SlotForge Rally): every press of eventpages.ts becomes a command of the engine through EventDesk, saved before the page says
// so. Groups, rotation and run orders can be undone while the page is open. rallysetup.ts draws the pages and hands the presses over.
const EventUILib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const T = HallText,
    P = EventPages,
    C = EventCheck,
    K = SetupKit,
    F = EventForms,
    D = EventDesk,
    Rec = RallyRecords,
    Rot = RallyRotation,
    Rules = RallyRulebook;
  const { plural } = T;
  type Row = Record<string, any>; // any: a record of the database
  type Lists = Record<string, Row[]>;
  type Page = 'dashboard' | 'entries' | 'checkin' | 'groups' | 'parc';
  type Plan = Pick<SF.RallyEvent, 'groups' | 'rotation' | 'runOrders' | 'entries'>;
  type View = Parameters<typeof P.entries>[1];
  const PAGES: [Page, string, string][] = [
    ['dashboard', 'Event dashboard', 'gauge'],
    ['entries', 'Entries', 'users'],
    ['checkin', 'Check-in & scrutineering', 'check'],
    ['groups', 'Groups & rotation', 'rotation'],
    ['parc', 'Parc fermé', 'lock']
  ];

  let page: Page = 'dashboard',
    record: Row = {},
    lists: Lists = {};
  const view: View = { find: '', only: '', rotation: 'slot', slot: 0, group: '' };
  const undo: { label: string; plan: Plan }[] = [];
  const event = () => D.session()!.hall.event();
  const cfg = () => D.session()!.hall.cfg();

  /** opens a rally on a page; false: it is not there */
  async function open(eventId: string, to: Page, all: Lists): Promise<boolean> {
    const other = record.id !== eventId;
    lists = all;
    record = all.events.find(r => r.id === eventId) || {};
    if (!record.id || !(await D.open(eventId, false))) return false;
    if (other) {
      undo.length = 0;
      Object.assign(view, { slot: 0, group: '' });
    }
    if (other || page !== to) Object.assign(view, { find: '', only: '' });
    page = to;
    return true;
  }
  function data(): Parameters<typeof P.dashboard>[0] {
    const s = D.session()!,
      sc = s.scene(),
      e = sc.event,
      hardware = e.stages.map(x => StageSources.view(sc.cfgOf(x.stage).stage, state.settings)),
      hall = HallControl.active() ? HallControl.session()!.hall.event() : null,
      champ = (lists.championships || []).find(c => c.id === e.championship?.id),
      book = (lists.rulebooks || []).find(r => r.id === e.rulebookId);
    return {
      sc,
      hardware,
      lines: C.lines(e, sc.cfg, {
        hardware,
        other: hall && hall.id !== e.id ? hall.name : '',
        resume: !!D.locked(),
        season: season()?.classes,
        cars: lists.slotcars
      }),
      plan: C.plan(e, sc.cfg),
      wall: s.clock.wall(),
      series: champ ? `${champ.name} · round ${e.championship!.round} of ${Rec.champOf(champ).rounds.length}` : '',
      book: `${book?.name || 'Default rulebook'}${Object.keys(Rec.flat(e.overrides)).length ? ' + own rules' : ''}`,
      venue: String(record.venue || ''),
      season: season()?.roster.length ? Rec.seasonEntries(season()!.roster, { drivers: lists.drivers, slotcars: lists.slotcars, classes: e.classes, entries: e.entries }).found.length : null, // prettier-ignore
      inHall: D.inHall(),
      locked: D.locked(),
      undo: undo[undo.length - 1]?.label,
      ask: Object.fromEntries(e.entries.flatMap(x => { const c = lists.slotcars.find(r => r.id === x.carId); return c ? [[x.entryId, C.askText(Rec.carOf(c), e.classes.find(k => k.id === x.classId))]] : []; })), // prettier-ignore
      since: Object.fromEntries(s.hall.audit().filter(a => a.action === 'checkIn' && a.entryId && (a.after as Row)?.checkIn === 'in').map(a => [a.entryId, a.wall])) // prettier-ignore
    };
  }
  const html = () => (page === 'dashboard' ? P.dashboard(data()) : P[page](data(), view));
  /** changes when the page has to be drawn again (also with the clock of the parc fermé) */
  const key = () => (D.session() ? `${D.session()!.version()}|${event().state}|${page === 'parc' ? Math.floor(D.session()!.clock.wall() / 10000) : ''}` : ''); // prettier-ignore
  const railCount = (p: Page): string => {
    const e = event(),
      n = C.counts(e);
    return { dashboard: '', entries: String(n.all), checkin: `${n.in}/${n.all}`, groups: String(e.groups.length || ''), parc: cfg().control.parcFerme ? 'On' : 'Off' }[p]; // prettier-ignore
  };

  // ---- changes ----
  const started = () => P.started(event());
  const line = (who: SF.RallyCtx, action: string, x: Partial<SF.RallyEventAudit>): SF.RallyEventAudit => ({ wall: who.wall, by: who.by, action, before: null, after: null, reason: '', ...x }); // prettier-ignore
  // the plan changed: before the start without a line in the audit trail, later with one
  async function plan(label: string, action: string, fn: (e: SF.RallyEvent) => SF.RallyEvent, keep = true) {
    const old = event(),
      was: Plan = { groups: old.groups, rotation: old.rotation, runOrders: old.runOrders, entries: old.entries };
    await D.change((e, who) => {
      const next = fn(e);
      return { event: next, ...(P.started(e) ? { audit: line(who, action, { after: { what: label }, reason: label }) } : {}) };
    });
    if (keep) undo.push({ label, plan: was });
    if (undo.length > 30) undo.shift();
  }
  async function takeBack() {
    const u = undo.pop();
    if (!u) return;
    const group = new Map(u.plan.groups.flatMap(g => g.driverIds.map(id => [id, g.id] as const)));
    // (somebody who was entered since keeps the group he has, when it is still there)
    await plan(`Undo: ${u.label}`, 'planUndo', e => {
      const extra = e.entries.filter(x => !u.plan.entries.some(y => y.driverId === x.driverId) && x.groupId);
      const groups = u.plan.groups.map(g => ({ ...g, driverIds: [...g.driverIds, ...new Set(extra.filter(x => x.groupId === g.id && !g.driverIds.includes(x.driverId)).map(x => x.driverId))] })); // prettier-ignore
      return { ...e, groups, rotation: u.plan.rotation, runOrders: u.plan.runOrders, entries: e.entries.map(x => ({ ...x, groupId: group.get(x.driverId) ?? (groups.find(g => g.driverIds.includes(x.driverId))?.id || null) })) }; // prettier-ignore
    }, false); // prettier-ignore
  }
  /** a rule of this rally: only what differs from its rulebook is kept */
  async function rule(path: string, value: unknown) {
    const base = Rules.get(Rules.resolve(D.session()!.hall.rulebook()).cfg, path),
      own = { ...Rec.flat(event().overrides), [path]: value };
    if (JSON.stringify(base) === JSON.stringify(value)) delete own[path];
    await D.overrides(own);
    // (another mode, or no groups at all: the rotation follows)
    if (path === 'groups.mode' && !started()) await plan('Rotation', 'rotation', e => ({ ...C.withGroups({ ...e, rotation: null }, e.groups, cfg()) }), false); // prettier-ignore
  }
  const entry = (id: string) => event().entries.find(e => e.entryId === id)!;
  /** what the championship of this rally says for it (null: it counts for none) */
  const season = () => {
    const at = event().championship,
      rec = at && (lists.championships || []).find(c => c.id === at.id);
    return rec ? Rec.seasonOf(rec, at.round, lists.events) : null;
  };
  // the drivers of the championship who are not entered yet
  async function seasonEntries() {
    const s = season();
    if (!s) return;
    const r = Rec.seasonEntries(s.roster, { drivers: lists.drivers, slotcars: lists.slotcars, classes: event().classes, entries: event().entries }); // prettier-ignore
    await addMany(r.found, r.noCar.length ? [`Without a car in the championship: ${r.noCar.join(', ')}. Add these by hand.`] : [], cfg());
  }
  // the entry, with a question when it goes over a limit
  // again: the entry of a driver who enters once more, with another car or in another class; the times of the old entry stay with it
  async function add(late: boolean, again?: SF.RallyEntry) {
    const e = event(),
      c = cfg(),
      results = D.session()!.hall.results();
    const s = season(),
      p = await F.entry({ event: e, cfg: c, lists, season: s, ...(again ? { again } : {}), pairs: state.settings?.driverCars, ...(late ? { late: { missed: (g: string) => RallyEvent.missedStages(event(), g, c, D.session()!.clock.wall(), results) } } : {}) }); // prettier-ignore
    if (!p) return;
    const x = F.entryOf(
      { ...p, no: p.no ?? RallyEvent.nextNumber(event().entries, p, c, { roster: s?.roster, classes: event().classes }) },
      lists,
      c,
      e.date,
      F.newId(event().entries)
    );
    if (late) {
      const enter = () => D.done(h => h.hall.lateEntry({ ...x, groupId: p.groupId, late: { wall: 0, missed: p.missed || [] } }, h.ctx(), { anyway: p.anyway })); // prettier-ignore
      if (!again || !p.withdraw) return void (await enter());
      const put = (to: SF.RallyCheckIn, why: string) => D.change((ev, who) => RallyEvent.setCheckIn(ev, again.entryId, to, who, why));
      await put('wd', `Entered again as car ${x.no}`);
      try {
        await enter();
      } catch (e) {
        await put(again.checkIn, 'Not entered again');
        throw e;
      }
    }
    // (a driver who is in a group already takes his new car there)
    else await D.change((ev, who) => RallyEvent.addEntry(ev, { ...x, groupId: ev.groups.find(g => g.driverIds.includes(x.driverId))?.id ?? null }, c, who, { anyway: p.anyway })); // prettier-ignore
  }
  async function change(id: string) {
    const old = entry(id),
      p = await F.entry({ event: event(), cfg: cfg(), lists, old, season: season() });
    if (!p) return;
    const x = F.entryOf({ ...p, no: p.no ?? old.no }, lists, cfg(), event().date, id);
    // (once the rally runs, the car stays with its group, also with another driver: that group has the same stages behind it)
    await D.change(e => {
      const groupId = old.driverId === x.driverId || (started() && old.groupId) ? old.groupId : (e.groups.find(g => g.driverIds.includes(x.driverId))?.id ?? null), // prettier-ignore
        groups = started() ? e.groups.map(g => (g.id === groupId && !g.driverIds.includes(x.driverId) ? { ...g, driverIds: [...g.driverIds, x.driverId] } : g)) : e.groups; // prettier-ignore
      return tidy({ ...e, groups, entries: e.entries.map(y => (y.entryId === id ? { ...x, checkIn: y.checkIn, scrut: y.carId === x.carId && y.classId === x.classId ? y.scrut : [], groupId } : y)) }); // prettier-ignore
    });
  }
  // nobody stays in a group without an entry
  function tidy(e: SF.RallyEvent): { event: SF.RallyEvent } {
    const here = new Set(e.entries.map(x => x.driverId)),
      groups = e.groups.map(g => ({ ...g, driverIds: g.driverIds.filter(id => here.has(id)) }));
    return { event: groups.some((g, i) => g.driverIds.length !== e.groups[i].driverIds.length) ? { ...e, groups } : e };
  }
  async function importEntries() {
    const text = await K.openFile('.csv,.txt,.tsv');
    if (text === null) return;
    const e = event(),
      r = await F.fileEntries({ name: e.name, text, lists, classes: e.classes, entries: e.entries });
    if (r) await addMany(r.rows, r.problems, cfg());
  }
  async function addMany(rows: { driverId: string; carId: string; classId: string; no?: number }[], problems: string[], c: SF.RallyCfg) {
    let n = 0,
      more: string[] = [];
    await D.change(e => {
      const r = F.addRows(e, rows, { cfg: c, lists, season: season() });
      [n, more] = [r.added.length, r.problems];
      return { event: r.event };
    });
    await Dialog.alert(F.addedText(n, [...problems, ...more]));
  }
  async function pickRally(title: string, not = ''): Promise<Row | null> {
    const list = lists.events.filter(r => r.id !== not).sort((a, b) => String(b.date).localeCompare(String(a.date)));
    if (!list.length) {
      await Dialog.alert('There is no other rally yet.');
      return null;
    }
    const a = await K.ask({ title, ok: 'Choose', start: { id: list[0].id as string }, rows: x => K.row('Rally', '', K.pick('id', list.map((r): [string, string] => [r.id, `${T.day(r.date, true)} · ${r.name}`]), x.id, 'Rally'), { cls: 'ru-wide' }) }); // prettier-ignore
    return a ? list.find(r => r.id === a.id)! : null;
  }
  async function copyEntries() {
    const r = await pickRally('Copy the entries of which rally?', event().id);
    if (!r) return;
    const e = event(),
      rows = ((r.entries || []) as SF.RallyEntry[]).filter(x => x.checkIn !== 'wd' && !e.entries.some(y => y.driverId === x.driverId && y.carId === x.carId)), // prettier-ignore
      gone = rows.filter(x => !lists.drivers.some(d => d.id === x.driverId) || !lists.slotcars.some(c => c.id === x.carId));
    await addMany(
      rows.filter(x => !gone.includes(x)).map(x => ({ driverId: x.driverId, carId: x.carId, no: x.no, classId: e.classes.some(c => c.id === x.classId) ? x.classId : C.classFor(Rec.carOf(lists.slotcars.find(c => c.id === x.carId)!), e.classes) })), // prettier-ignore
      gone.map(x => `Car ${x.no}: its driver or car is not in the database any more.`),
      cfg()
    );
  }

  // ---- the windows of the dashboard ----
  const reload = async () => {
    lists.events = (await api.list('events' as SF.Entity)) as Row[];
    record = lists.events.find(r => r.id === record.id) || record;
  };
  async function basics(rec: Row = record): Promise<boolean> {
    const e = rec === record && D.session() ? event() : null,
      free = !e || !P.started(e);
    const books = Rec.hasStarted(rec) || !free ? [] : EventWizard.bookList(lists),
      bookNow = books.some(b => b[0] === rec.rulebookId) ? String(rec.rulebookId) : Rec.DEFAULT_ID; // (one that was deleted: the rally goes by the Default rulebook)
    const a = await K.ask({ title: 'Name, date and rulebook', eyebrow: String(rec.name), ok: 'Save', wide: true, start: { name: String(rec.name || ''), date: String(rec.date || ''), time: rec.startWall ? T.hm(rec.startWall) : '', venue: String(rec.venue || ''), notes: String(rec.notes || ''), rulebookId: bookNow }, rows: x => `<div class="ss-sheet">${K.row('Name', '', K.input('name', x.name, 'Name', { max: 120 }), { cls: 'ru-wide' })}${K.row('Date', '', K.input('date', x.date, 'Date', { type: 'date' }))}${free && !['running', 'provisional', 'final'].includes(rec.state) ? K.row('First car at', 'The start of slot 1.', K.input('time', x.time, 'First car at', { type: 'time' })) : ''}${K.row('Where', '', K.input('venue', x.venue, 'Where', { max: 120 }), { cls: 'ru-wide' })}${books.length ? K.row('Rulebook', x.rulebookId !== bookNow && Object.keys(Rec.flat(rec.overrides)).length ? 'What you changed for this rally only starts again.' : 'How this rally is run. It can change until the start.', K.pick('rulebookId', books, x.rulebookId, 'Rulebook')) : ''}${K.row('Notes', '', K.input('notes', x.notes, 'Notes', { max: 500 }), { cls: 'ru-wide' })}</div>`, check: x => (!x.name.trim() ? 'Give the rally a name.' : !x.date ? 'Choose a date.' : '') }); // prettier-ignore
    if (!a) return false;
    const { time, rulebookId, ...rest } = a,
      next = {
        ...rest,
        name: a.name.trim(),
        ...(['running', 'provisional', 'final'].includes(rec.state) ? {} : { startWall: EventWizard.startOf(a.date, time) })
      };
    if (HallControl.active() && HallControl.session()!.hall.event().id === rec.id) throw new Error('This rally is open in Hall Control. Close it there before you change this.'); // prettier-ignore
    if (books.length && rulebookId !== bookNow) {
      await D.open(rec.id);
      await D.rewrite(rec.id, r => EventWizard.rebook({ ...r, ...next }, rulebookId, lists), lists);
      undo.length = 0;
    } else {
      if (D.session()?.hall.event().id === rec.id) await D.drop();
      await api.update('events' as SF.Entity, rec.id, next as any); // any: a part of a record
    }
    await reload();
    return true;
  }
  async function stages() {
    const now = F.stagePicks((record.stages || []) as Row[]),
      start = JSON.stringify(now),
      c = cfg(),
      values = { ...Rec.flat(Rules.DEFAULT), ...Rec.flat(D.session()!.hall.rulebook()), ...Rec.flat(event().overrides) };
    const a = { power: record.powerStage ?? null };
    const ok = await K.win<true>({
      label: 'The stages of this rally',
      cls: 'ru-mid',
      before: async () => JSON.stringify(now) === start || (await Dialog.confirm('Discard your unsaved changes?', { ok: 'Discard changes', cancel: 'Keep editing', danger: true })) === true, // prettier-ignore
      draw: () => K.frame({ eyebrow: record.name, title: 'Stages', body: `<div class="ru-wb" data-scroll>${F.stagesHtml(now, lists.tracks, c)}${c.powerStage.on ? `<div class="ss-sheet">${K.row('Power stage', 'Bonus points for its fastest drivers. Without a choice it is the last stage.', K.pick('power', [['', 'The last stage'], ...now.map((s, i): [string, string] => [String(i + 1), `${i + 1} ${lists.tracks.find(t => t.id === s.id)?.name || ''}`])], a.power ?? '', 'Power stage'))}</div>` : ''}</div>`, foot: `<span class="rq-hint">The rotation is planned again when the stages change.</span>${K.btn('close', 'Cancel', { cls: '' })}${K.btn('ok', 'Save the stages', { cls: 'primary' })}` }), // prettier-ignore
      hands(w) {
        SetupDrag.wire(w.box, { item: '[data-stage]', target: '[data-stage]', drop: (x, y) => {
          now.splice(Number(y.dataset.stage), 0, now.splice(Number(x.dataset.stage), 1)[0]);
          w.draw();
        } }); // prettier-ignore
        return {
          set: (_n, v) => void (a.power = v ? Number(v) : null),
          async act(name, el) {
            if (name === 'ok') return now.length ? w.close(true) : w.fail('A rally needs at least one stage.');
            if (await F.stagesAct(name, el.dataset.id || '', now, { lists, cfg: c, values })) return w.draw();
            return undefined;
          }
        };
      }
    });
    if (!ok) return;
    // (other stages: an order made by hand for stage 2 says nothing about another stage 2)
    const same = String(now.map(s => s.id)) === String(((record.stages || []) as Row[]).map(s => s.id));
    await D.rewrite(
      record.id,
      r => ({ ...r, stages: now, powerStage: a.power, ...(same ? {} : { rotation: null, runOrders: {} }) }),
      lists
    );
    undo.length = 0;
    await reload();
  }
  async function breaks() {
    const e = event(),
      now = await F.breaks({ name: e.name, now: e.breaks, slots: e.rotation?.slots || 0, from: started() ? e.slot || 1 : 1, time: (l, n) => EventCheck.breakTime({ ...e, breaks: [...l] }, n, cfg()) }); // prettier-ignore
    if (!now) return;
    await D.change((x, who) => {
      const r = RallyEvent.setBreaks(x, now, who);
      return 'error' in r || started() ? r : { event: r.event };
    });
  }
  async function classes() {
    const count = (id: string) => event().entries.filter(e => e.classId === id).length;
    const a = await K.ask({ title: 'Classes of this rally', eyebrow: record.name, ok: 'Save the classes', wide: true, start: Object.fromEntries(event().classes.map(c => ['class|' + c.id, true])) as Record<string, boolean>, rows: x => F.classesHtml(Object.keys(x).filter(k => x[k]).map(k => k.slice(6)), lists.raceclasses, count), check: x => ((bad: SF.RallyClass | undefined) => (bad ? `${bad.name} still has ${plural(count(bad.id), 'car')}. Move them to another class first.` : ''))(event().classes.find(c => !x['class|' + c.id] && count(c.id))) }); // prettier-ignore
    if (!a) return;
    await D.rewrite(record.id, r => ({ ...r, classes: lists.raceclasses.filter(c => a['class|' + c.id]).map(c => Rec.classOf(c)) }), lists);
    await reload();
  }
  async function rules() {
    const base = { ...Rec.flat(Rules.DEFAULT), ...Rec.flat(D.session()!.hall.rulebook()) },
      on = started(),
      book = lists.rulebooks.find(r => r.id === event().rulebookId)?.name || 'Default rulebook';
    await RulebookUI.edit({ eyebrow: 'Rules of this rally', title: event().name, values: { ...base, ...Rec.flat(event().overrides) }, base, baseName: 'Rulebook', refs: F.refsOf(lists), usedBy: [event().name], ok: 'Save the rules', foot: on ? 'Results that are there are worked out again with the new rules.' : `Only for this rally. Everything else follows ${book}.`, save: async (_v, differ): Promise<string> => {
      // (while it runs: what the change does to the places is shown first)
      if (on) {
        const s = D.session()!,
          p = s.hall.recalculate({ overrides: differ }, s.ctx(), true);
        if (p.error) return p.error;
        const name = (id: string) => T.nameOf(entry(id));
        if ((p.changes.length || p.places.length) && !(await Dialog.confirm([`${plural(p.changes.length, 'result')} will change.`, ...p.places.slice(0, 8).map(x => `${name(x.entryId)}: ${x.before || '–'} → ${x.after}`)].join('\n'), { title: 'Work the results out again?', ok: 'Change the rules' }))) return 'Nothing has been changed yet.'; // prettier-ignore
      }
      const mode = cfg().groups.mode;
      await D.overrides(differ);
      if (!started() && cfg().groups.mode !== mode) await plan('Rotation', 'rotation', e => C.withGroups({ ...e, rotation: null }, e.groups, cfg()), false); // prettier-ignore
      return '';
    } }); // prettier-ignore
  }
  async function pairs() {
    const e = event(),
      drivers = [...new Map(e.entries.filter(x => x.checkIn !== 'wd').map(x => [x.driverId, T.nameOf(x)])).entries()] as [string, string][];
    const a = await K.ask({ title: 'Keep together', text: 'Choose two drivers who want to be in one group. It is used when the groups are made.', ok: 'Done', wide: true, start: { list: structuredClone(e.keepTogether), a: '', b: '' } as Row, rows: x => `${x.list.map((p: string[], i: number) => `<p>${T.esc(p.map(id => drivers.find(d => d[0] === id)?.[1] || '').join(' and '))} ${K.sw('drop|' + i, true, 'Keep these two together')}</p>`).join('')}<div class="ru-bar">${K.pick('a', [['', 'A driver…'], ...drivers], x.a, 'The first driver')}${K.pick('b', [['', 'With…'], ...drivers.filter(d => d[0] !== x.a)], x.b, 'The second driver')}</div>` }); // prettier-ignore
    if (!a) return;
    const list = [...(a.list as string[][]).filter((_, i) => a['drop|' + i] !== false), ...(a.a && a.b && a.a !== a.b ? [[a.a, a.b]] : [])];
    await D.change((x, who) => ({ event: { ...x, keepTogether: list }, ...(started() ? { audit: line(who, 'keepTogether', { after: { what: 'Keep together' }, reason: 'Keep together' }) } : {}) })); // prettier-ignore
  }
  async function save(what: string, job: () => Promise<{ saved: boolean; path?: string } | undefined>) {
    try {
      const r = await job();
      if (r?.saved) await Dialog.alert(`${what} saved: ${r.path}`);
    } catch (e: unknown) {
      await Dialog.alert(`${what} could not be made: ${(e as Error).message}`);
    }
  }
  async function print() {
    const e = event(),
      a = await K.ask({ title: 'Print for the wall and the marshals', ok: 'Save as PDF', start: { what: 'groups' }, rows: x => K.row('What', '', K.seg('what', [['groups', 'Groups and rotation'], ['sheets', 'Marshal sheets'], ['blank', 'Time cards']], x.what, 'What'), { cls: 'ru-wide' }) }); // prettier-ignore
    if (!a) return;
    const s = D.session()!,
      book = () => ResultsBook.make({ sc: s.scene(), audit: s.hall.audit(), runs: s.hall.runs(), wall: s.clock.wall() }),
      name = (x: string) => `${e.name} ${x}`.replace(/[\\/:*?"<>|]+/g, ' ') + '.pdf';
    await save('The PDF', () => api.exportPdf(a.what === 'groups' ? EventPaper.groups(e, cfg()) : ResultsReport.cards(book(), a.what as 'sheets' | 'blank'), name(a.what === 'groups' ? 'groups' : a.what === 'sheets' ? 'marshal sheets' : 'time cards'))); // prettier-ignore
  }

  // ---- moving things ----
  async function move(driverId: string, to: string) {
    const e = event(),
      drivers = Rot.driversOf(C.asIn(e.entries)),
      name = T.nameOf(e.entries.find(x => x.driverId === driverId)),
      keep = cfg().groups.keepSharedTogether;
    let r = Rot.moveDriver(e.groups, driverId, to, { drivers, keepSharedTogether: keep });
    if ('error' in r) {
      if (!r.with) throw new Error(r.error);
      const others = r.with.map(id => T.nameOf(e.entries.find(x => x.driverId === id))).join(' and ');
      if (!(await Dialog.confirm(`${name} shares a car with ${others}. They stay in one group.`, { title: 'Move them together?', ok: 'Move them together' }))) return; // prettier-ignore
      r = Rot.moveDriver(e.groups, driverId, to, { drivers, keepSharedTogether: keep, together: true });
      if ('error' in r) throw new Error(r.error);
    }
    const groups = r.groups;
    await plan(`${name} to group ${to}`, 'groups', x => C.withGroups(x, groups, cfg()));
  }
  // two groups change places in a slot, or a group goes to a free stage
  async function swap(slot: number, group: string, stage: number | null) {
    await plan(`Group ${group} in slot ${slot}`, 'rotation', e => {
      const other = stage === null ? undefined : e.rotation!.groups.find(g => g !== group && Rot.cellOf(e.rotation!, slot, g) === stage),
        was = Rot.cellOf(e.rotation!, slot, group);
      let r = Rot.setCell(e.rotation!, slot, group, stage);
      if (other && !('error' in r)) r = Rot.setCell(r.rotation, slot, other, was);
      if ('error' in r) throw new Error(r.error);
      return { ...e, rotation: r.rotation };
    });
  }
  async function turn(stage: number, slot: number, group: string, entryId: string, to: number) {
    const e = event(),
      ids = Rot.orderOf({ ...e, entries: started() ? e.entries : C.asIn(e.entries) }, group, stage, slot, cfg(), D.session()!.scene().standings.rows.map(r => r.entryId)), // prettier-ignore
      from = ids.indexOf(entryId);
    if (from < 0 || to < 0 || to >= ids.length || to === from) return;
    ids.splice(to, 0, ids.splice(from, 1)[0]);
    await plan(`Run order of stage ${stage}`, 'runOrder', x => ({ ...x, runOrders: { ...x.runOrders, [Rot.orderKey(stage, slot)]: ids } })); // prettier-ignore
  }
  function drags(box: HTMLElement, after: () => unknown) {
    const go = (f: () => Promise<unknown>) => void f().then(after, e => Dialog.alert((e as Error).message).then(after));
    const slotOf = (x: string | undefined) => (x || '').split('|')[0];
    SetupDrag.wire(
      box,
      { item: '[data-driver]', target: '[data-group]', may: (a, b) => !!b.dataset.group && !b.contains(a), drop: (a, b) => go(() => move(a.dataset.driver!, b.dataset.group!)) }, // prettier-ignore
      { item: '[data-cell]', target: '[data-stagecell]', may: (a, b) => slotOf(a.dataset.cell) === slotOf(b.dataset.stagecell) && !b.contains(a), drop: (a, b) => go(() => swap(Number(slotOf(a.dataset.cell)), a.dataset.cell!.split('|')[1], Number(b.dataset.stagecell!.split('|')[1]))) }, // prettier-ignore
      { item: '[data-turn]', target: '[data-turn]', may: (a, b) => a.parentElement === b.parentElement, drop: (a, b) => go(() => { const [stage, slot, group] = (a.closest('[data-order]') as HTMLElement).dataset.order!.split('|'); return turn(Number(stage), Number(slot), group, a.dataset.turn!, [...b.parentElement!.children].indexOf(b)); }) } // prettier-ignore
    );
  }

  // ---- the controls ----
  async function set(name: string, value: any): Promise<void> {
    // any: text, a number or a tick, by the control -- prettier-ignore
    const [what, a, b] = name.split('|');
    if (what === 'view.rotation') view.rotation = value;
    else if (what === 'view.slot') view.slot = Number(value);
    else if (what === 'view.group') view.group = value;
    else if (what === 'failedCar') await rule('control.failedCar', value);
    else if (what === 'cell') await swap(Number(a), b, value === '' ? null : Number(value));
    else if (what.startsWith('groups.') && value !== null) await rule(what, value);
  }
  async function act(name: string, el: HTMLElement): Promise<boolean> {
    const id = el.dataset.id || '',
      checkIn = (s: SF.RallyCheckIn, reason = '') => D.change((e, who) => RallyEvent.setCheckIn(e, id, s, who, reason));
    switch (name) {
      case 'only':
        view.only = id;
        break;
      case 'undo':
        await takeBack();
        break;
      case 'basics':
        await basics();
        break;
      case 'stages':
        await stages();
        break;
      case 'breaks':
        await breaks();
        break;
      case 'classes':
        await classes();
        break;
      case 'rules':
        await rules();
        break;
      case 'add-entry':
      case 'late':
        await add(name === 'late');
        break;
      case 'again':
        await add(true, entry(id));
        break;
      case 'edit-entry':
        await change(id);
        break;
      case 'remove-entry':
        if (await Dialog.confirm(`Car ${entry(id).no}, ${T.nameOf(entry(id))}, is taken off the entry list.`, { title: 'Take this entry out?', ok: 'Take it out' })) await D.change(e => tidy({ ...e, entries: e.entries.filter(x => x.entryId !== id) })); // prettier-ignore
        break;
      case 'withdraw': {
        const why = await K.reason(`Withdraw car ${entry(id).no}?`, `${T.nameOf(entry(id))} stops with this car. Its times stay, but it is not classified.`, 'Withdraw'); // prettier-ignore
        if (why) await checkIn('wd', why);
        break;
      }
      case 'import-entries':
        await importEntries();
        break;
      case 'season-entries':
        await seasonEntries();
        break;
      case 'copy-entries':
        await copyEntries();
        break;
      case 'check-in':
        await checkIn('in');
        break;
      case 'paid':
        await D.change((e, who) => RallyEvent.setPaid(e, id, !entry(id).paid, who));
        break;
      case 'not-in':
        await checkIn('notYet');
        break;
      case 'no-show':
        await checkIn('dns');
        break;
      case 'all-in':
        // (one save for all of them, with a line each)
        for (const x of event().entries.filter(y => y.checkIn === 'notYet')) await D.change((e, who) => RallyEvent.setCheckIn(e, x.entryId, 'in', who)); // prettier-ignore
        break;
      case 'car': {
        const r = await F.car({ event: event(), cfg: cfg(), entry: entry(id), car: lists.slotcars.find(r => r.id === entry(id).carId) });
        if (r) await D.change((e, who) => RallyEvent.scrutinise(e, id, r, cfg(), who));
        const wrong = r && (await HallPads.wrongConfig(D.session(), id)); // (it drove since it last passed: the rulebook's rule for a wrong configuration)
        if (wrong) await D.done(s => s.hall.wrongConfig(id, wrong, s.ctx()));
        break;
      }
      case 'let-start': {
        const why = await K.reason(`Let car ${entry(id).no} start?`, `It failed scrutineering: ${C.whyFailed(event(), entry(id), cfg())} The Director answers for it.`, 'Let it start'); // prettier-ignore
        if (why) await D.change((e, who) => RallyEvent.letStart(e, id, who, why));
        break;
      }
      case 'scrut-on':
        await rule('control.scrutineering', true);
        break;
      case 'parc-on':
      case 'parc-off':
        await rule('control.parcFerme', name === 'parc-on');
        break;
      case 'parc-in':
        await D.change((e, who) => RallyEvent.parcIn(e, id, P.nextTurn(D.session()!.scene(), id)?.wall ?? null, cfg(), who));
        break;
      case 'parc-out':
        await D.change((e, who) => RallyEvent.parcOut(e, id, cfg(), who));
        break;
      case 'print-check':
        await save('The check sheets', () => api.exportPdf(EventPaper.checks(event(), cfg()), `${event().name} check sheets.pdf`.replace(/[\\/:*?"<>|]+/g, ' '))); // prettier-ignore
        break;
      case 'print-groups':
        await print();
        break;
      case 'make': {
        // (again is another draw; the balanced groups are the same every time)
        const seed = event().groups.length ? event().seed + 1 : event().seed;
        await plan('The groups made again', 'groups', e => C.withGroups({ ...e, seed }, C.makeGroups({ ...e, seed }, cfg()), cfg(), { seed })); // prettier-ignore
        break;
      }
      case 'pairs':
        await pairs();
        break;
      case 'plan':
      case 'plan-random': {
        const seed = name === 'plan' ? event().seed : event().seed + 1;
        await plan('The rotation planned again', 'rotation', e => ({ ...e, seed, rotation: Rot.planRotation(e.groups, e.stages, cfg(), seed, { how: name === 'plan' ? 'balanced' : 'random' }) })); // prettier-ignore
        break;
      }
      case 'turn': {
        const [stage, slot, group, entryId, by] = id.split('|'),
          at = [...(el.closest('ol')?.children || [])].indexOf(el.closest('li')!);
        await turn(Number(stage), Number(slot), group, entryId, at + Number(by));
        break;
      }
      case 'order-reset':
        await plan('The run order by the rule', 'runOrder', e => ({ ...e, runOrders: Object.fromEntries(Object.entries(e.runOrders).filter(([k]) => k !== id.replace('|', '@'))) })); // prettier-ignore
        break;
      default:
        return false;
    }
    return true;
  }

  const api_ = { PAGES, view, open, html, key, railCount, data, set, act, move, drags, basics, pickRally, page: () => page };
  root.EventUI = api_;
  return api_;
})(typeof window !== 'undefined' ? window : globalThis);
declare var EventUI: typeof EventUILib;
