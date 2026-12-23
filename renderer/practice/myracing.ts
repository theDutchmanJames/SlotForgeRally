// My racing (SlotForge Rally): the pages of the one who drives on this computer, as a group in the Database: Personal bests, Runs, Garage, My statistics and
// the Stage library, with "Racing as" above them. It reads (practicebook.ts), asks the pure pages for their text (mypages.ts, mygarage.ts) and does what
// is pressed. MyRacing.open(page, { stageId, carId, setup }) opens one from anywhere; has(sub), draw(box, sub) and rail(list) are for the Database.
const MyRacingLib = (function (root: any) {
  // any: the page's window, which the module hangs its global on
  const F = PracticeFacts,
    B = PracticeBook,
    K = SetupKit,
    T = HallText;
  const { esc, ico } = T;
  type R = Record<string, any>; // any: a record of the database, read by its fields
  type Row = SF.PracticeRow;
  type Lists = Awaited<ReturnType<typeof B.load>>;
  const PAGES: [string, string, string][] = [['my-bests', 'Personal bests', 'star'], ['my-runs', 'Runs', 'stairs'], ['my-garage', 'Garage', 'car'], ['my-stats', 'My statistics', 'driver'], ['my-library', 'Stage library', 'pin']]; // prettier-ignore
  const has = (sub: unknown) => PAGES.some(p => p[0] === sub);
  // the Database gets its list: these pages first, as a group of their own
  if (typeof SUBS !== 'undefined' && !SUBS.some((s: string[]) => has(s[0]))) {
    SUBS.unshift(...PAGES.map(([id, label]) => [id, label]));
    Object.assign(SUB_ICONS, Object.fromEntries(PAGES.map(([id, , icon]) => [id, icon])));
    Object.assign(SUB_GROUPS, { 'my-bests': 'My racing' });
  }
  const at = {
    stageId: '', carId: '', context: 'practice' as SF.RallyContext | '', setup: null as string | null, bad: false, days: 42, more: false, page: 0,
    cell: null as { stageId: string; carId: string } | null,
    car: '', carTab: 'setups', openSetup: '', gFind: '', gOnly: '', gView: 'cards' as 'cards' | 'list',
    sTab: 'overview', rival: '', span: 'last' as 'last' | 'all', lFind: '', lOnly: ''
  }; // prettier-ignore
  let box: HTMLElement | null = null,
    sub = '',
    lists: Lists | null = null,
    runsHere: Row[] = [], // what the page shows now
    seq = 0;
  const shown = () => !!box && box.isConnected && state.tab === 'database' && state.sub === sub;
  const driver = (): R | null => (lists ? B.me(lists) || lists.drivers[0] || null : null);
  const classOf = (c: R) => B.classOf(lists!, c);
  const carById = (id: string) => lists!.cars.find(c => c.id === id) || null;
  const colorsOf = (c: R) => GarageLooks.of(c.id).colors || (c.colour ? [c.colour] : undefined);
  const myStages = (): string[] => state.settings?.homeStages || [];

  // ---- reading ----
  // the cars of a table: his own, and those with a time of this kind; the one with the most best times first
  function columns(rows: SF.PracticeTableRow[]): R[] {
    const wins = (id: string) => rows.filter(r => r.cells[id]?.quickest).length,
      times = (id: string) => rows.filter(r => r.cells[id]).length;
    return lists!.cars.filter(c => times(c.id)).sort((a, b) => wins(b.id) - wins(a.id) || times(b.id) - times(a.id) || B.carName(a).localeCompare(B.carName(b))); // prettier-ignore
  }
  // (all runs of a driver, a car and a stage can be thousands: another kind, period or page does not read them again. A change on a run does)
  let kept: { key: string; rows: Promise<Row[]> } | null = null;
  async function history(driverId: string, carId: string, stageId: string, context = at.context): Promise<Row[]> {
    const key = [driverId, carId, stageId].join('|');
    if (kept?.key !== key) {
      const mine = { key, rows: B.runs({ driverId, carId, stageId }) };
      kept = mine;
      mine.rows.catch(() => {
        if (kept === mine) kept = null; // (it could not be read: the next time it is tried again)
      });
    }
    return (await kept!.rows).filter(r => !context || r.context === context);
  }
  const known = new Map<string, SF.MyEvent | null>(); // a rally as a driver drove it, by its revision
  async function events(driverId: string): Promise<SF.MyEvent[]> {
    if (lists!.message) return [];
    const rows = (await api.rallyEvents({ context: 'event' })).filter(e => !e.simulated && e.summary.runsDone),
      out: SF.MyEvent[] = [];
    for (const e of rows) {
      const key = [driverId, e.eventId, e.revision].join('|');
      if (!known.has(key)) {
        const input = await api.rallyStandingsInput(e.eventId);
        known.set(key, input ? MyStats.eventOf(input, driverId, Date.now()) : null);
      }
      const v = known.get(key);
      if (v) out.push(v);
    }
    return out;
  }

  // ---- the pages ----
  const today = () => F.dayOf(Date.now());
  async function bests(d: R): Promise<string> {
    const gapTo = PracticeRun.own().gapTo,
      rows = F.table({ stages: lists!.stages, bests: lists!.bests, records: lists!.records, driverId: d.id, context: at.context, gapTo, classOf: id => String(carById(id)?.raceClass || '') }), // prettier-ignore
      cars = columns(rows);
    const cellOf = (c: typeof at.cell) => (c && rows[lists!.stages.findIndex(s => s.id === c.stageId)]?.cells[c.carId]) || null;
    // (it opens with a time on the page: the newest personal best)
    if (!cellOf(at.cell)) {
      const newest = rows.flatMap(r => Object.values(r.cells)).sort((a, b) => b.best.wall - a.best.wall)[0];
      at.cell = newest ? { stageId: newest.best.stageId, carId: newest.best.carId } : null;
    }
    let side = '';
    const c = cellOf(at.cell);
    if (at.cell && c) {
      const i = lists!.stages.findIndex(s => s.id === at.cell!.stageId),
        stage = lists!.stages[i],
        car = carById(at.cell.carId)!,
        runs = (await history(d.id, car.id, stage.id)).filter(r => F.fits(stage, r)); // prettier-ignore
      side = MyPages.best({ stage, car, carName: B.carName(car), runs, context: at.context, gapUs: c.gapUs, gapTo, eventPb: lists!.bests.find(b => b.context === 'event' && b.driverId === d.id && b.carId === car.id && F.fits(stage, b)) || null, record: rows[i].record, today: today() }); // prettier-ignore
    }
    return MyPages.bests({ rows, stages: lists!.stages, cars, classOf, carName: B.carName, context: at.context, gapTo, at: at.cell, today: today(), side }); // prettier-ignore
  }
  async function runs(d: R): Promise<string> {
    const garage = B.carsOf(lists!, d.id),
      newest = lists!.bests.filter(b => b.driverId === d.id).sort((a, b) => b.wall - a.wall)[0];
    const stage = lists!.stages.find(s => s.id === at.stageId) || lists!.stages.find(s => s.id === newest?.stageId) || lists!.stages[0],
      car = carById(at.carId) || carById(newest?.carId || '') || garage[0] || lists!.cars[0];
    if (!stage || !car) return K.head('Runs', 'myruns') + K.empty('stairs', 'No runs yet', 'They come from practice and from rallies: a stage and a car are needed first.'); // prettier-ignore
    at.stageId = stage.id;
    at.carId = car.id;
    const all = (await history(d.id, car.id, stage.id)).filter(r => F.fits(stage, r)); // prettier-ignore
    if (at.setup !== null && !all.some(r => r.setupName === at.setup)) at.setup = null;
    const from = at.days ? Date.now() - at.days * 864e5 : 0;
    runsHere = all.filter(r => (r.wall || 0) >= from && (at.setup === null || r.setupName === at.setup) && (at.bad || !F.isBad(r)));
    const record = lists!.records.find(r => r.current && !r.classId && F.fits(stage, r));
    return MyPages.runs({ stages: lists!.stages, stage, cars: garage.includes(car) ? garage : [car, ...garage], car, carName: B.carName, context: at.context, setup: at.setup, bad: at.bad, days: at.days, all, shown: runsHere, recordUs: record?.us ?? null, more: at.more, page: at.page }); // prettier-ignore
  }
  async function garage(d: R): Promise<string> {
    const cars = B.carsOf(lists!, d.id),
      open = at.car && carById(at.car),
      all = lists!.message ? [] : await B.runs({ driverId: d.id, ...(open ? { carId: open.id } : {}) }, !!open),
      did = MyGarage.did({ cars: open ? [open] : cars, runs: all, bests: lists!.bests.filter(b => b.driverId === d.id), stages: lists!.stages }); // prettier-ignore
    if (open)
      return MyGarage.car({ car: open, cls: classOf(open), carName: B.carName(open), colors: colorsOf(open), tab: at.carTab, runs: all, stages: lists!.stages, records: lists!.records.filter(r => r.current), setup: at.openSetup, cfg: RallyRulebook.resolve(null).cfg, log: GarageLooks.of(open.id).log || [], did: did.get(open.id)! }); // prettier-ignore
    at.car = '';
    return MyGarage.garage({ cars, classes: lists!.classes, did, find: at.gFind, only: at.gOnly, view: at.gView, colors: colorsOf, carName: B.carName }); // prettier-ignore
  }
  async function stats(d: R): Promise<string> {
    const list = await events(d.id);
    return MyPages.stats({ driver: d, face: d.avatar ? `<img src="${esc(d.avatar)}" alt="">` : `<img src="avatars/Lane${Garage.helmetOf(d as Partial<SF.Driver>)}.png" alt="">`, events: list, cars: B.carsOf(lists!, d.id).length, tab: at.sTab, rival: at.rival, span: at.span, carName: id => B.carName(carById(id)) || 'a car that is gone', today: today() }); // prettier-ignore
  }
  const library = (d: R | null) => MyPages.library({ stages: lists!.stages, records: lists!.records, classes: lists!.classes, bests: lists!.bests, driverId: d?.id || '', mine: myStages(), find: at.lFind, only: at.lOnly }); // prettier-ignore

  // ---- drawing ----
  /** draws a page of My racing in the box of the Database */
  async function draw(target: HTMLElement, which: string): Promise<void> {
    sub = which;
    box = document.createElement('div');
    box.className = 'rh rq ru pr my';
    box.innerHTML = '<p class="muted">Loading…</p>';
    target.replaceChildren(box);
    K.wire(box, { set, act });
    box.addEventListener('input', (ev: Event) => {
      const f = ev.target as HTMLInputElement;
      if (f.dataset?.find === undefined) return;
      const pos = f.selectionStart;
      if (sub === 'my-garage') at.gFind = f.value;
      else at.lFind = f.value;
      void again(false).then(() => {
        const back = box?.querySelector('[data-find]') as HTMLInputElement | null;
        back?.focus({ preventScroll: true });
        back?.setSelectionRange(pos, pos);
      });
    });
    await again();
  }
  async function again(fresh = true): Promise<void> {
    const mine = ++seq,
      el = box!;
    if (fresh || !lists) {
      kept = null;
      lists = await B.load();
    }
    if (mine !== seq || !el.isConnected) return;
    const d = driver();
    let html: string;
    if (sub === 'my-library') html = library(d);
    else if (!d)
      html = K.head(PAGES.find(p => p[0] === sub)![1], sub.replace('-', '')) + K.empty('driver', 'Who are you?', 'Add yourself as a driver first. Your times, cars and statistics are kept under your name.', K.btn('driver-new', 'Add a driver', { cls: 'primary', icon: 'plus' })); // prettier-ignore
    else html = await (sub === 'my-bests' ? bests(d) : sub === 'my-runs' ? runs(d) : sub === 'my-garage' ? garage(d) : stats(d));
    if (mine !== seq || !el.isConnected) return;
    if (kept) await new Promise(r => setTimeout(r)); // (working out thousands of runs and drawing them are two steps: the window stays quick)
    if (mine !== seq || !el.isConnected) return;
    if (lists.message && sub !== 'my-library')
      html = `<div class="ru-warn">${ico('alert', 16)}<span>${esc(lists.message)}</span></div>${html}`;
    K.redraw(el, html);
  }
  /** "Racing as" above the list of the Database, and the numbers behind the names */
  function rail(list: HTMLElement | null): void {
    if (!list?.parentElement) return;
    let el = list.parentElement.querySelector('.my-as') as HTMLElement | null;
    if (!el) {
      el = document.createElement('label');
      el.className = 'my-as';
      list.before(el);
      el.addEventListener('change', (ev: Event) => {
        const f = ev.target as HTMLSelectElement;
        void B.raceAs(f.value).then(() => {
          at.cell = null;
          at.car = '';
          rail(list);
          if (shown()) return again();
          return undefined;
        });
      });
    }
    const target = el;
    void (async () => {
      const people = ((await api.list('drivers')) as R[]).filter(d => d.driverType !== 'virtual' && !d.retired),
        now = people.find(d => d.id === state.settings?.racingAs) || null;
      if (!target.isConnected) return;
      target.hidden = !people.length;
      const face = now || people[0];
      target.innerHTML = `${face ? `<img src="${esc(now?.avatar || `avatars/Lane${Garage.helmetOf(face as Partial<SF.Driver>)}.png`)}" alt="">` : ''}<span><small>Racing as</small>${K.pick('racing-as', [...(now ? [] : [['', 'Choose…'] as [string, string]]), ...people.map((p): [string, string] => [p.id, RallyRecords.driverName(p)])], now?.id || '', 'Racing as')}</span>`; // prettier-ignore
    })().catch(e => console.error('Racing as:', e));
  }

  // ---- choices ----
  async function set(name: string, v: any) {
    // any: text, a number or a tick, by the control
    if (name === 'context' || name.startsWith('r-')) at.page = 0; // (another choice of runs starts at the newest)
    switch (name) {
      case 'context':
        at.context = v;
        at.setup = null;
        return again(false);
      case 'r-stage':
      case 'r-car':
        at[name === 'r-stage' ? 'stageId' : 'carId'] = v;
        at.setup = null;
        at.more = false;
        return again(false);
      case 'r-setup':
        at.setup = v === '*' ? null : v;
        return again(false);
      case 'r-bad':
        at.bad = !!v;
        return again(false);
      case 'r-days':
        at.days = Number(v);
        return again(false);
      case 'g-only':
        at.gOnly = v;
        return again(false);
      case 'g-view':
        at.gView = v;
        return again(false);
      case 'c-tab':
        at.carTab = v;
        return again(false);
      case 's-tab':
        at.sTab = v;
        return again(false);
      case 's-rival':
        at.rival = v;
        return again(false);
      case 's-span':
        at.span = v;
        return again(false);
      case 'l-only':
        at.lOnly = v;
        return again(false);
    }
  }

  // ---- setups ----
  const blank = () => ({ name: '', notes: '', ...Object.fromEntries(F.SETUP_FIELDS.map(([k]) => [k, ''])) }) as Record<string, string>;
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const values = (a: Record<string, unknown>) => ({ name: String(a.name).trim(), notes: String(a.notes || '').trim(), ...Object.fromEntries(F.SETUP_FIELDS.map(([k]) => [k, String(a[k] || '').trim()])) }); // prettier-ignore
  const nameCheck = (names: readonly string[]) => (a: Record<string, unknown>) =>
    !String(a.name).trim() ? 'Give it a name first.' : names.some(n => same(n, String(a.name))) ? 'This car already has a setup with that name.' : ''; // prettier-ignore
  /** a new setup on a car; gives its name (null: cancelled) */
  async function newSetup(carId: string, from: Record<string, string> | null = null): Promise<string | null> {
    const car = (await api.getRecord!('slotcars', carId)) as R | null;
    if (!car) return null;
    const had = F.setups(car),
      a = await K.ask({
        title: from ? 'Copy a setup' : 'New setup',
        eyebrow: B.carName(car),
        text: 'What is on the car now, under a name. Only the name is needed.',
        ok: 'Save the setup',
        wide: true,
        start: { ...blank(), ...(from || {}), current: true } as Record<string, any>,
        rows: x =>
          MyGarage.form(x) +
          K.row(
            'It is on the car now',
            'The next runs are noted with it, at a rally too.',
            K.sw('current', x.current, 'It is on the car now')
          ),
        check: nameCheck(had.map(s => s.name))
      }); // prettier-ignore -- any: text and one tick
    if (!a) return null;
    const made = { id: crypto.randomUUID(), ...values(a), made: Date.now(), current: !!a.current } as unknown as SF.CarSetup;
    await B.setups(carId, l => [...l.map(s => (a.current ? { ...s, current: false } : s)), made]);
    return made.name;
  }
  async function editSetup(car: R, name: string) {
    const s = F.setups(car).find(x => x.name === name);
    if (!s) return;
    const d = driver(),
      used = lists!.message || !d ? 0 : (await B.runs({ carId: car.id }, false)).filter(r => r.setupName === name).length;
    const old = values(s as unknown as Record<string, unknown>),
      a = await K.ask({
        title: `Edit ${name}`,
        eyebrow: B.carName(car),
        ok: 'Save',
        wide: true,
        start: { ...old } as Record<string, any>,
        rows: MyGarage.form,
        check: nameCheck(
          F.setups(car)
            .filter(x => x.name !== name)
            .map(x => x.name)
        )
      }); // prettier-ignore -- any: text
    if (!a) return;
    const next = values(a) as Record<string, string>,
      changed = F.SETUP_FIELDS.some(([k]) => next[k] !== (old as Record<string, string>)[k]);
    if (used && changed) {
      const how = await K.ask({ title: 'This setup has runs', eyebrow: name, text: `${T.plural(used, 'run was', 'runs were')} driven with ${name}. Save this as a new setup, or change it for the old runs too?`, ok: 'Save', start: { how: 'new', name: same(next.name, name) ? `${name} (new)` : next.name }, rows: x => K.row('What is different now', '', K.seg('how', [['new', 'A new setup'], ['old', 'The old runs too']], x.how, 'How it is saved')) + (x.how === 'new' ? K.row('Its name', '', K.input('name', x.name, 'Its name', { max: 60 }), { cls: 'ru-wide' }) : ''), check: x => (x.how === 'new' ? nameCheck(F.setups(car).map(y => y.name))(x) : '') }); // prettier-ignore
      if (!how) return;
      if (how.how === 'new') {
        const made = {
          ...next,
          name: String(how.name).trim(),
          id: crypto.randomUUID(),
          made: Date.now(),
          current: !!s.current
        } as unknown as SF.CarSetup;
        await B.setups(car.id, l => [...l.map(x => (s.current ? { ...x, current: false } : x)), made]);
        at.openSetup = made.name;
        return again();
      }
    }
    // (the runs carry the name: they go along with a new one)
    if (next.name !== name && used) await B.rename(car.id, name, next.name);
    await B.setups(car.id, l => l.map(x => (x.name === name || x.id === s.id ? ({ ...x, ...next } as SF.CarSetup) : x)));
    at.openSetup = next.name;
    await again();
  }

  // ---- a run ----
  async function editRun(r: Row) {
    const names = F.setups(carById(r.carId)).map(s => s.name),
      all = r.setupName && !names.includes(r.setupName) ? [...names, r.setupName] : names,
      a = await K.ask({ title: 'Note and setup', eyebrow: `${r.stageName} · ${MyPages.day(r.wall)} ${T.hm(r.wall)}`, ok: 'Save', start: { note: r.conditions, setup: r.setupName }, rows: x => K.row('Setup', '', K.pick('setup', [['', 'No setup'], ...all.map((n): [string, string] => [n, n])], x.setup, 'Setup')) + K.row('Note', 'What you changed, and what it did.', `<textarea data-in="note" rows="3" maxlength="900" aria-label="Note">${esc(x.note)}</textarea>`, { cls: 'ru-wide' }) }); // prettier-ignore
    if (!a) return;
    await B.edit(r, { setupName: a.setup, conditions: String(a.note).trim() });
    await again();
  }

  // ---- the stage file ----
  const TICK = (name: string, on: boolean, title: string, text: string, right = '', off = false) => `<label class="lb-tick${off ? ' off' : ''}"><input type="checkbox" data-in="${name}"${on ? ' checked' : ''}${off ? ' disabled' : ''}><span><b>${esc(title)}</b><small>${esc(text)}</small></span>${right ? `<em>${esc(right)}</em>` : ''}</label>`; // prettier-ignore
  const size = (n: number) => (n < 1000 ? `${n} bytes` : n < 1e6 ? `${Math.round(n / 1000)} KB` : `${(n / 1e6).toFixed(1)} MB`);
  async function exportStage(id: string) {
    const s = lists!.stages.find(x => x.id === id);
    if (!s) return;
    const d = driver(),
      full = ((await api.getRecord!('tracks', id)) as R | null) || s.record,
      pic = SfStage.picture(full.picture),
      recs = MyPages.recordsOf({ records: lists!.records, classes: lists!.classes, bests: lists!.bests, driverId: d?.id || '' }, s).map((r): SF.StageFileRecord => ({ us: r.us, className: String(r.cls.name), driver: r.who, car: r.row.carName, wall: r.row.wall })), // prettier-ignore
      own = d && !lists!.message ? F.usable(await B.runs({ driverId: d.id, stageId: id })).filter(r => F.fits(s, r) && r.context === 'practice' && r.points?.length && r.points[r.points.length - 1].cumUs === r.shownUs) : [], // prettier-ignore
      runs = own.map((r): SF.StageFileRun => ({ us: r.shownUs!, driver: r.driverName, car: r.carName, setup: r.setupName, wall: r.wall || 0, points: r.points! })), // prettier-ignore
      a = { pic: !!pic, recs: !!recs.length, runs: false },
      make = () => SfStage.make({ record: full, ...(a.pic ? { picture: pic } : {}), ...(a.recs ? { records: recs } : {}), ...(a.runs ? { runs } : {}), app: String(state.version || ''), now: Date.now() }), // prettier-ignore
      cars = [...new Set(own.map(r => r.carName))];
    make(); // (a stage that cannot be shared says so here)
    await K.win<true>({
      label: `Export ${s.name}`,
      cls: 'ru-mid',
      draw: () => K.frame({ eyebrow: 'Stage library', title: `Export ${s.name}`, under: '<p class="rq-hint">One file to send to the club or keep as a copy.</p>', body: `<div class="ru-wb lb-ticks" data-scroll>${TICK('stage', true, 'The stage', [T.stageText(s.cfg), s.stage.lengthM ? s.stage.lengthM + ' m' : '', `max time ${s.cfg.run.maxTimeSec} s`].filter(Boolean).join(' · '), 'always', true)}${TICK('pic', a.pic, 'The picture', pic ? size(Math.round(pic.length * 0.75)) : full.picture ? 'This kind of picture cannot go along' : 'This stage has no picture', '', !pic)}${TICK('recs', a.recs, 'Records per class', recs.length ? `${T.plural(recs.length, 'record')}, with names and cars` : 'There are none yet', '', !recs.length)}${TICK('runs', a.runs, 'My practice runs', runs.length ? `${T.plural(Math.min(runs.length, SfStage.MAX.runs), 'run')} with ${cars.length === 1 ? 'the ' + cars[0] : T.plural(cars.length, 'car')} under your name, for a friend's ghost` : 'There are none with split times', '', !runs.length)}<p class="lb-name">${ico('rules', 16)}<b>${esc(SfStage.fileName(s.name))}</b><span>${size(new TextEncoder().encode(make()).length)}</span></p></div>`, foot: `${K.btn('close', 'Cancel', { cls: 'ghost' })}${K.btn('save', 'Save the file…', { cls: 'primary' })}`, err: true }), // prettier-ignore
      hands: w => ({
        set(name, v) {
          if (name in a) a[name as keyof typeof a] = !!v;
          w.draw();
        },
        async act(name) {
          if (name !== 'save') return;
          const r = await api.shareSave!(make(), SfStage.fileName(s.name), 'sfstage');
          if (r?.saved) w.close(true);
        }
      })
    });
  }
  // the fields that make a stage what it is: an update brings them along when they differ
  const SHAPE = [
    'type',
    'length',
    'laps',
    'splits',
    'splitNames',
    'startFinish',
    'finishBy',
    'crossoverMode',
    'crossoverStartLane',
    'overrides'
  ];
  /** the import of a stage file, from its text: shows what is in it and asks */
  async function importText(text: string): Promise<boolean> {
    const f = SfStage.read(text),
      stage = F.stageOf({ id: 'file', ...f.stage }, 1),
      had = lists!.stages.find(s => same(s.name, f.name)) || null,
      off = had ? SfStage.differs(had.record, f.stage) : [],
      best = Math.min(...f.records.map(r => r.us), ...f.runs.map(r => r.us)),
      d = driver(),
      my = had && d ? lists!.bests.filter(b => b.driverId === d.id && F.fits(had, b)).sort((a, b) => a.us - b.us)[0] : null;
    let free = f.name;
    for (let n = 2; lists!.stages.some(s => same(s.name, free)); n++) free = `${f.name} (${n})`;
    const a = { how: had ? 'update' : 'new' },
      fact = (k: string, v: string) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`,
      radio = (how: string, title: string, sub_: string) => `<button type="button" class="pr-g${a.how === how ? ' on' : ''}" role="radio" aria-checked="${a.how === how}" data-in="how" data-v="${how}"><i></i><span><b>${esc(title)}</b><small>${esc(sub_)}</small></span></button>`; // prettier-ignore
    const beams = [
      'start',
      ...Array.from({ length: stage.stage.splits }, (_, i) => (stage.names[i] || '').replace(/^Split /, 'split ') || `split ${i + 1}`),
      'finish'
    ];
    const ok = await K.win<true>({
      label: `Import ${f.name}`,
      cls: 'ru-mid',
      draw: () => K.frame({ eyebrow: 'Stage library', title: `Import ${f.name}`, under: `<p class="rq-hint">${esc([f.made ? `made on ${T.day(F.dayOf(f.made), true)}` : '', f.app ? `with SlotForge Rally ${f.app}` : ''].filter(Boolean).join(' ') || 'A stage file')}</p>`, body: `<div class="ru-wb" data-scroll><div class="lb-facts"><span class="lb-pic" style="--sc:#8a93a0">${f.picture ? `<img src="${esc(f.picture)}" alt="">` : MyPages.drawing(stage.stage)}</span><dl>${fact('Type', T.stageText(stage.cfg).split(' · ')[0])}${fact('Length · surface', [stage.stage.lengthM ? stage.stage.lengthM + ' m' : 'not known', stage.stage.surface].filter(Boolean).join(' · '))}${stage.stage.type === 'pointToPoint' ? fact('Sensors', beams.join(' · ')) : fact('Laps', `${stage.stage.laps}${stage.stage.splits ? ` · ${T.plural(stage.stage.splits, 'split')}` : ''}`)}${fact('Start · max time', `${stage.cfg.run.startType} · ${stage.cfg.run.maxTimeSec} s`)}${fact('Records and runs', f.records.length || f.runs.length ? `${f.records.length} · ${T.plural(f.runs.length, 'run')} · best ${MyPages.time(best)}` : 'none')}</dl></div>${had ? `<div class="ru-warn">${ico('alert', 16)}<span><b>You already have a stage named ${esc(had.name)}</b>${off.length ? `, but it is not the same: the file has ${esc(off.join(', '))}. After an update your times start again.` : ', and it is the same one.'}${my ? ` Your ${MyPages.time(my.us)} with the ${esc(my.carName)} stays in your history either way.` : ''}</span></div><div role="radiogroup" aria-label="How to import it" class="pr-gs">${radio('update', `Update my ${had.name}`, off.length ? 'Takes what the stage is, its picture and the times of the file' : 'Takes the picture and the times of the file; my runs and PBs stay')}${radio('both', 'Keep both', `Adds it as "${free}"; PBs start fresh there`)}</div>` : ''}${f.records.length || f.runs.length ? '<p class="rq-hint">The times in the file are shown with the name of who drove them. They are never mixed with the results of your club.</p>' : ''}</div>`, foot: `${K.btn('close', 'Cancel', { cls: 'ghost' })}${K.btn('import', 'Import', { cls: 'primary' })}`, err: true }), // prettier-ignore
      hands: w => ({
        set(_name, v) {
          a.how = v;
          w.draw();
        },
        async act(name) {
          if (name !== 'import') return;
          const extra: R = { ...(f.picture ? { picture: f.picture } : {}), ...(f.records.length || f.runs.length ? { shared: { from: '', at: Date.now(), records: f.records, runs: f.runs } } : {}) }; // prettier-ignore
          if (had && a.how === 'update')
            await api.update('tracks', had.id, { ...(off.length ? Object.fromEntries(SHAPE.map(k => [k, f.stage[k] ?? (k === 'overrides' ? {} : k === 'splitNames' ? [] : '')])) : {}), ...extra } as Partial<SF.Track>); // prettier-ignore
          else await api.add('tracks', { ...f.stage, ...extra, name: free } as unknown as Parameters<typeof api.add>[1]);
          w.close(true);
        }
      })
    });
    if (ok) await again();
    return !!ok;
  }

  // ---- presses ----
  // a form of the Database over this page; afterwards the page is read again (new: what was added)
  async function form(e: SF.Entity, id: string | null, added?: (id: string) => unknown) {
    const before = new Set(((await api.list(e)) as R[]).map(r => r.id));
    const [custom, classes] = await Promise.all([api.customFields(e), api.list('raceclasses'), ...(e === 'slotcars' ? [referenceList('drivers')] : [])]); // prettier-ignore
    state.custom[e] = custom as (typeof state.custom)[string];
    state.refs.raceclasses = classes as (typeof state.refs)[string];
    const item = id ? await api.getRecord!(e, id) : null;
    if (id && !item) return;
    manager = null;
    openForm(e, item);
    dlg.addEventListener('close', async () => {
      const fresh = ((await api.list(e)) as R[]).find(r => !before.has(r.id));
      if (fresh && added) await added(fresh.id);
      if (shown()) await again();
    }, { once: true }); // prettier-ignore
  }
  async function act(name: string, el: HTMLElement) {
    const id = el.dataset.id || '',
      d = driver();
    switch (name) {
      case 'practise':
        return PracticeRun.start(id ? { stageId: id } : {});
      case 'practise-pair':
        return PracticeRun.start({ ...at.cell!, ghost: true });
      case 'practise-here':
        return PracticeRun.start({ stageId: at.stageId, carId: at.carId });
      case 'practise-car':
        return PracticeRun.start({ carId: id });
      // personal bests and runs
      case 'cell': {
        const [stageId, carId] = id.split('|');
        at.cell = { stageId, carId };
        return again(false);
      }
      case 'runs-pair':
        return open('runs', at.cell!);
      case 'more':
        at.more = true;
        return again(false);
      case 'run-page':
        at.page = Number(id);
        await again(false);
        box?.querySelector('.pr-runs')?.closest('section')?.scrollIntoView({ block: 'start' });
        return;
      case 'all-days':
        at.page = 0;
        at.days = 0;
        at.setup = null;
        return again(false);
      case 'csv': {
        const s = lists!.stages.find(x => x.id === at.stageId)!,
          comma = (1.5).toLocaleString().includes(','); // (a computer that writes 1,5 opens a list with semicolons)
        const all = await history(d!.id, at.carId, s.id),
          nr = F.numbers(await history(d!.id, at.carId, s.id, '')),
          byId = new Map([...nr].map(([r, n]) => [r.eventId + '|' + r.runId, n]));
        const text = F.csv(F.course(s.cfg, s.names), runsHere, { separator: comma ? ';' : ',', all: all.filter(r => F.fits(s, r)), numberOf: new Map(runsHere.map(r => [r, byId.get(r.eventId + '|' + r.runId) ?? 0])) }); // prettier-ignore
        await api.shareSave!(text, `${s.name} - ${B.carName(carById(at.carId))}.csv`.replace(/[\\/:*?"<>|]/g, '-'), 'csv');
        return;
      }
      case 'run-edit':
      case 'run-ghost':
      case 'run-bad':
      case 'run-good':
      case 'run-del': {
        const r = runsHere.find(x => `${x.eventId}|${x.runId}` === id);
        if (!r) return;
        if (name === 'run-edit') return editRun(r);
        if (name === 'run-ghost')
          return PracticeRun.start({ stageId: r.stageId, carId: r.carId, ghostRun: { us: r.shownUs!, who: `${MyPages.day(r.wall)}${r.setupName ? ' · ' + r.setupName : ''}`, points: r.points! } }); // prettier-ignore
        if (name === 'run-del') {
          if (!(await Dialog.confirm(`Delete this run of ${MyPages.day(r.wall)}, ${MyPages.time(r.shownUs)}? It cannot be brought back. Mark it as a bad run to keep it without it counting.`, { ok: 'Delete the run', danger: true }))) return; // prettier-ignore
          await B.remove(r);
        } else await B.bad(r, name === 'run-bad');
        return again();
      }
      // the garage
      case 'garage':
        at.car = '';
        return again(false);
      case 'car':
      case 'car-setups':
        at.car = id;
        at.carTab = name === 'car' ? at.carTab : 'setups';
        at.openSetup = '';
        window.scrollTo?.(0, 0);
        return again(false);
      case 'car-add': {
        const mine = new Set(B.carsOf(lists!, d!.id).map(c => c.id)),
          rest = lists!.cars.filter(c => !mine.has(c.id)).sort((a, b) => B.carName(a).localeCompare(B.carName(b)));
        const a = await K.ask({ title: 'Add a car', eyebrow: 'Garage', text: 'A car of the club, or one that is not in the Database yet.', ok: 'Add', start: { id: rest[0]?.id || '+' }, rows: x => K.row('Car', '', K.pick('id', [...rest.map((c): [string, string] => [c.id, `${B.carName(c)}${MyGarage.number(c) ? ' · ' + MyGarage.number(c) : ''}`]), ['+', 'A new car…']], x.id, 'Car')) }); // prettier-ignore
        if (!a) return;
        if (a.id === '+') return form('slotcars', null, made => B.putInGarage(d!.id, made, true));
        await B.putInGarage(d!.id, a.id, true);
        return again();
      }
      case 'car-edit':
        return form('slotcars', id);
      case 'car-out':
        await B.putInGarage(d!.id, id, false);
        return again();
      case 'car-serviced': {
        const c = carById(id)!,
          w = MyGarage.wear(c, lists!.message ? [] : await B.runs({ carId: id }, false)),
          a = await K.ask({ title: 'Mark serviced', eyebrow: B.carName(c), text: `${T.plural(w.since, 'lap')} since the last service. They start again at 0.`, ok: 'Mark serviced', start: { note: '' }, rows: x => K.row('What was done', 'It goes into the service log.', K.input('note', x.note, 'What was done', { max: 200, hold: 'New braid, axles oiled' }), { cls: 'ru-wide' }) }); // prettier-ignore
        if (!a) return;
        await garageServiced('slotcars', { ...c, lapsSinceService: w.since } as unknown as SF.Slotcar, String(a.note).trim());
        return again();
      }
      case 'setup':
        at.openSetup = id;
        return again(false);
      case 'setup-new': {
        const made = await newSetup(at.car);
        if (made) at.openSetup = made;
        return again();
      }
      case 'setup-copy': {
        const s = F.setups(carById(at.car)).find(x => x.name === id)!,
          made = await newSetup(at.car, {
            ...(values(s as unknown as Record<string, unknown>) as Record<string, string>),
            name: `${id} (copy)`
          });
        if (made) at.openSetup = made;
        return again();
      }
      case 'setup-edit':
        return editSetup(carById(at.car)!, id);
      case 'setup-on':
        await B.setups(at.car, l => l.map(s => ({ ...s, current: s.name === id })));
        return again();
      case 'setup-del':
        if (!(await Dialog.confirm(`Delete the setup ${id}? Runs that were driven with it keep its name.`, { ok: 'Delete the setup', danger: true }))) return; // prettier-ignore
        await B.setups(at.car, l => l.filter(s => s.name !== id));
        at.openSetup = '';
        return again();
      // statistics
      case 'driver':
        state.sub = 'drivers';
        await render();
        return form('drivers', d!.id);
      case 'driver-new':
        return form('drivers', null, made => B.raceAs(made).then(() => rail(byId('subtabs'))));
      // the library
      case 'import': {
        const text = await K.openFile('.sfstage');
        return text !== null && (await importText(text));
      }
      case 'export':
        return exportStage(id);
      case 'stage-new':
        return form('tracks', null);
      case 'stage-edit':
        return form('tracks', id);
      case 'stage-mine':
        state.settings = await api.setSettings({ homeStages: myStages().includes(id) ? myStages().filter(x => x !== id) : [...myStages(), id] }); // prettier-ignore
        return again(false);
      case 'stage-forget':
        await api.update('tracks', id, { shared: null } as unknown as Partial<SF.Track>);
        return again();
    }
  }

  /** opens a page of My racing: 'bests', 'runs', 'garage', 'stats' or 'library' */
  async function open(page = 'bests', o: { stageId?: string; carId?: string; setup?: string } = {}): Promise<void> {
    const id = has(page) ? page : has('my-' + page) ? 'my-' + page : 'my-bests';
    if (id === 'my-bests' && o.stageId && o.carId) at.cell = { stageId: o.stageId, carId: o.carId };
    if (id === 'my-runs')
      Object.assign(at, { stageId: o.stageId || at.stageId, carId: o.carId || at.carId, setup: null, more: false, page: 0 });
    if (id === 'my-garage') Object.assign(at, { car: o.carId || '', carTab: 'setups', openSetup: o.setup || '' });
    state.tab = 'database';
    state.sub = id;
    window.scrollTo?.(0, 0);
    await render();
  }

  const api_ = { PAGES, has, draw, rail, open, newSetup, importText, at };
  root.MyRacing = api_;
  if (typeof module !== 'undefined') module.exports = api_;
  return api_;
})(typeof window !== 'undefined' ? window : globalThis);
declare var MyRacing: typeof MyRacingLib;
