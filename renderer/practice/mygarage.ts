// The garage of a driver (SlotForge Rally, My racing): his rally cars per class with their figures, and the page of one car: what it is, its named setups
// with what they did, its service, the check before scrutineering and its results. As text; myracing.ts reads what it needs and handles the presses. Pure.
const MyGarageLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const F: typeof PracticeFactsLib = node ? require!('./practicefacts.js') : root.PracticeFacts;
  const P: typeof MyPagesLib = node ? require!('./mypages.js') : root.MyPages;
  const T: typeof HallTextLib = node ? require!('../hall/halltext.js') : root.HallText;
  const K: typeof SetupKitLib = node ? require!('../setup/setupkit.js') : root.SetupKit;
  const Rec: typeof RallyRecordsLib = node ? require!('../rallyrecords.js') : root.RallyRecords;
  const G: typeof GarageLib = node ? require!('../garage.js') : root.Garage;
  const Cs: typeof CarStats = node ? require!('../carstats.js') : root.CarStats;
  type R = Record<string, any>; // any: a record of the database, read by its fields
  type Row = SF.PracticeRow;
  const { esc, ico } = T;
  const { time, gap, day, chip, box } = P;
  /** what a car did, for this driver */
  interface Did {
    runs: number;
    /** his quickest place: the stage where this car is his best one, else its newest best */
    best: { us: number; stage: string } | null;
    pbs: number;
    events: number;
    /** laps since the last service */
    since: number;
    due: boolean;
  }
  const number = (car: R) => G.numberOf(car as Partial<SF.Slotcar>, Rec.carName(car));
  function art(car: R, colors?: unknown): string {
    const pic = String(car.picture || '');
    if (/^(data:image\/|sfpic:)/.test(pic)) return `<img src="${esc(pic)}" alt="">`;
    return G.carSvg(
      G.carColors(car as unknown as SF.Slotcar, colors ?? (car.colour ? [car.colour] : undefined)),
      number(car),
      'mg' + car.id
    );
  }
  /** the laps of the rallies and the practice since the last service, on top of what the car itself counted */
  function wear(car: R, runs: readonly Row[]): { since: number; due: boolean; interval: number } {
    const at = Date.parse(car.serviceDate) || 0,
      laps = runs.filter(r => r.carId === car.id && (r.wall ?? 0) > at && r.status !== 'DNS').reduce((n, r) => n + (Number(r.variant.split('/')[1]) || 1), 0), // prettier-ignore
      st = Cs.status(car as SF.Slotcar, Cs.sinceOf(car as SF.Slotcar) + laps);
    return { since: st.since, due: st.due, interval: st.interval };
  }
  /** the figures of every car of the garage */
  function did(o: {
    cars: readonly R[];
    runs: readonly Row[];
    bests: readonly SF.RallyBestRow[];
    stages: readonly SF.PracticeStage[];
  }): Map<string, Did> {
    const now = o.bests.filter(b => o.stages.some(s => F.fits(s, b))),
      quickest = new Map<string, SF.RallyBestRow>();
    for (const b of now) if (!quickest.has(b.stageId) || b.us < quickest.get(b.stageId)!.us) quickest.set(b.stageId, b);
    return new Map(o.cars.map((c): [string, Did] => {
      const own = o.runs.filter(r => r.carId === c.id && r.status !== 'DNS'),
        first = [...quickest.values()].filter(b => b.carId === c.id).sort((a, b) => b.wall - a.wall),
        top = first[0] || now.filter(b => b.carId === c.id).sort((a, b) => b.wall - a.wall)[0],
        w = wear(c, own);
      return [c.id, { runs: own.length, best: top ? { us: top.us, stage: top.stageName } : null, pbs: first.length, events: new Set(own.filter(r => r.context === 'event').map(r => r.eventId)).size, since: w.since, due: w.due }];
    })); // prettier-ignore
  }

  interface Garage_ {
    cars: R[];
    classes: R[];
    did: Map<string, Did>;
    find: string;
    only: string;
    view: 'cards' | 'list';
    colors: (car: R) => unknown;
    carName: (car: R) => string;
  }
  const classLine = (c: R | null) => {
    if (!c) return 'Not in a class yet: choose one under Edit.';
    const rules = Rec.classOf(c).rules,
      yr = rules.find(r => r.field === 'firstRallied'),
      ax = rules.find(r => r.field === 'rearAxleMm');
    return [yr ? (Array.isArray(yr.value) ? `${yr.value[0]}–${yr.value[1]}` : yr.op.startsWith('<') ? `first rallied before ${Number(yr.value) + (yr.op === '<=' ? 1 : 0)}` : `${yr.value} and later`) : '', ax ? `rear axle max ${ax.value} mm` : ''].filter(Boolean).join(' · '); // prettier-ignore
  };
  function garage(v: Garage_): string {
    const f = v.find.trim().toLowerCase(),
      cls = (c: R) => v.classes.find(x => x.id === c.raceClass) || null,
      due = v.cars.filter(c => v.did.get(c.id)?.due),
      most = Math.max(0, ...[...v.did.values()].map(d => d.pbs)),
      pass = (c: R) => (!v.only || (v.only === 'due' ? due.includes(c) : (cls(c)?.id || 'none') === v.only)) && (!f || `${v.carName(c)} ${number(c)}`.toLowerCase().includes(f)); // prettier-ignore
    const groups = [...v.classes, null]
        .map(k => ({ k, all: v.cars.filter(c => (cls(c)?.id || null) === (k?.id || null)) }))
        .filter(g => g.all.length),
      list = v.cars.filter(pass);
    const dot = (k: R | null) => `<i class="ru-d" style="background:${P.colour(k)}"></i>`;
    const top = `${K.head('Garage', 'mygarage', K.btn('car-add', 'Add a car', { cls: 'primary', icon: 'plus' }))}${v.cars.length ? `<div class="rq-strip pr-filter">${P.find(v.find, 'Search my cars')}${chip('g-only', '', 'All', v.cars.length, !v.only)}${groups.map(g => chip('g-only', g.k?.id || 'none', g.k?.name || 'No class', g.all.length, v.only === (g.k?.id || 'none'), dot(g.k))).join('')}${due.length ? chip('g-only', 'due', 'Service due', due.length, v.only === 'due', '<i class="ru-d ru-amb"></i>') : ''}<span class="pr-r">${K.seg('g-view', [['cards', 'Cards'], ['list', 'List']], v.view, 'How the cars are shown')}</span></div>` : ''}`; // prettier-ignore
    if (!v.cars.length)
      return top + K.empty('car', 'Your garage is empty', 'Put the cars you drive in it: one of the club, or a new one. A car you practise with comes in by itself.'); // prettier-ignore
    if (!list.length) return top + K.empty('search', 'Nothing found', 'No car fits this search.');
    const menu = (c: R) => K.menu('More about the ' + v.carName(c), [K.btn('practise-car', 'Practise with it', { id: c.id }), K.btn('car-edit', 'Edit the car…', { id: c.id }), K.btn('car-serviced', 'Mark serviced…', { id: c.id }), K.btn('car-out', 'Take it out of my garage', { id: c.id })]); // prettier-ignore
    const badges = (c: R) => {
      const d = v.did.get(c.id)!,
        a = c.availability;
      return [d.due ? '<span class="pr-pill pr-warn">Service due</span>' : '', number(c) ? `<span class="pr-pill">Car ${esc(number(c))}</span>` : '', most && d.pbs === most ? '<span class="pr-pill pr-vio">Most PBs</span>' : '', a === 'Out for repair' ? '<span class="pr-pill pr-badp">Out for repair</span>' : a ? `<span class="pr-pill">${esc(a)}</span>` : ''].join(''); // prettier-ignore
    };
    const eye = (c: R) => [c.scale || '', c.rearAxleMm ? `axle ${c.rearAxleMm} mm` : '', c.firstRallied || ''].filter(Boolean).join(' · ');
    if (v.view === 'list')
      return `${top}${box('My cars', T.plural(list.length, 'car'), `<div class="rq-scroll"><table class="rq-t"><thead><tr><th>Car</th><th>Class</th><th class="rq-n">Runs</th><th class="rq-n">Best</th><th>On</th><th class="rq-n">Events</th><th class="rq-n">Laps since service</th><th></th></tr></thead><tbody>${list.map(c => { const d = v.did.get(c.id)!; return `<tr><td><button type="button" class="rq-link" data-do="car" data-id="${esc(c.id)}">${esc(v.carName(c))}</button> ${badges(c)}</td><td>${P.clsOf(cls(c))}</td><td class="rq-n rh-mono">${P.num(d.runs)}</td><td class="rq-n rh-mono">${time(d.best?.us)}</td><td>${esc(d.best?.stage || '')}</td><td class="rq-n rh-mono">${d.events}</td><td class="rq-n rh-mono">${P.num(d.since)}</td><td class="ru-acts">${menu(c)}</td></tr>`; }).join('')}</tbody></table></div>`)}`; // prettier-ignore
    const card = (c: R) => {
      const d = v.did.get(c.id)!;
      return `<article class="mg-card"><button type="button" class="mg-pic" data-do="car" data-id="${esc(c.id)}" aria-label="Open the ${esc(v.carName(c))}">${art(c, v.colors(c))}</button><div class="mg-tags">${badges(c)}</div><div class="mg-b"><span class="rh-eye">${esc(eye(c))}</span><h3>${esc(v.carName(c))}</h3></div><dl><div><dd>${P.num(d.runs)}</dd><dt>runs</dt></div><div><dd class="${d.best ? 'rh-best' : ''}">${d.best ? time(d.best.us) : '–'}</dd><dt>${esc(d.best?.stage || 'no time yet')}</dt></div><div><dd>${d.events}</dd><dt>events</dt></div></dl><div class="mg-f">${K.btn('car-setups', 'Setups', { id: c.id })}<span class="pr-r">${menu(c)}</span></div></article>`; // prettier-ignore
    };
    return `${top}<div class="mg-cols">${groups.map(g => ({ ...g, all: g.all.filter(pass) })).filter(g => g.all.length).map(g => `<section class="mg-col"><p>${g.k ? P.clsOf(g.k) : '<b>No class</b>'} <span>${esc(classLine(g.k))}</span></p>${g.all.map(card).join('')}</section>`).join('')}</div>`; // prettier-ignore
  }

  // ---- one car ----
  interface CarPage {
    car: R;
    cls: R | null;
    carName: string;
    colors: unknown;
    tab: string;
    /** every run of this driver with the car */
    runs: Row[];
    stages: SF.PracticeStage[];
    records: SF.RallyRecordRow[];
    /** the setup that is open */
    setup: string;
    cfg: SF.RallyCfg;
    log: { date?: string; note?: string; laps?: number | null }[];
    did: Did;
  }
  /** the best time of a setup: on a stage where it holds the personal best, else where it was driven most */
  function setupBest(name: string, v: Pick<CarPage, 'runs' | 'stages'>): { us: number; stage: string; pb: boolean } | null {
    const per = v.stages
      .map(s => {
        const all = v.runs.filter(r => F.fits(s, r)),
          own = all.filter(r => r.setupName === name),
          best = F.bestOf(own);
        return (
          best && { n: own.length, us: best.shownUs!, stage: s.name, pb: F.bestOf(all.filter(r => r.context === best.context)) === best }
        );
      })
      .filter((x): x is NonNullable<typeof x> => !!x);
    return per.sort((a, b) => Number(b.pb) - Number(a.pb) || b.n - a.n)[0] || null;
  }
  /** what changed on the car and what it did: new setups, personal bests, runs with a note, records at rallies; the newest first */
  function timeline(
    v: Pick<CarPage, 'runs' | 'stages' | 'records'>,
    most = 14
  ): { wall: number; title: string; sub: string; tag: string; tone: string }[] {
    const out: { wall: number; title: string; sub: string; tag: string; tone: string }[] = [],
      sorted = [...v.runs].sort(F.oldFirst),
      seen = new Set<string>();
    const gain = new Map<Row, number | null>(),
      nr = new Map<Row, number>();
    for (const s of v.stages) {
      const mine = sorted.filter(r => F.fits(s, r) && r.context === 'practice');
      for (const x of F.steps(mine)) gain.set(x.run, x.gainUs);
      for (const [r, n] of F.numbers(mine)) nr.set(r, n);
    }
    for (const r of sorted) {
      const isRecord = v.records.some(x => !x.classId && x.eventId === r.eventId && x.runId === r.runId),
        first = !!r.setupName && !seen.has(r.setupName),
        g = gain.get(r);
      if (r.setupName) seen.add(r.setupName);
      const line = `${r.stageName}${nr.has(r) ? ` · run ${nr.get(r)}` : ''}${r.shownUs !== null && r.status === 'ok' ? ' · ' + time(r.shownUs) : ''}`;
      if (r.context === 'event') {
        if (isRecord || r.conditions) out.push({ wall: r.wall || 0, title: r.eventName, sub: `event · ${line}${isRecord ? ', stage record' : ''}${r.conditions ? ' · ' + r.conditions : ''}`, tag: isRecord ? 'record' : '', tone: isRecord ? 'gold' : '' }); // prettier-ignore
        continue;
      }
      if (!first && !g && !r.conditions) continue;
      out.push({ wall: r.wall || 0, title: first ? `New setup: ${r.setupName}` : r.conditions || `Practice PB ${time(r.shownUs)}`, sub: first && r.conditions ? `${line} · ${r.conditions}` : line, tag: g ? gap(g) : F.isBad(r) ? 'bad run' : r.status === 'MT' ? 'max time' : '', tone: g ? 'good' : '' }); // prettier-ignore
    }
    out.sort((a, b) => b.wall - a.wall);
    const top = out.find(x => x.tone === 'good');
    if (top) top.tone = 'best';
    return out.slice(0, most);
  }
  const TABS: [string, string][] = [['car', 'The car'], ['setups', 'Setups'], ['service', 'Service'], ['scrut', 'Scrutineering'], ['results', 'Results']]; // prettier-ignore
  function checks(v: CarPage): string {
    return `<ul class="mg-checks">${F.precheck(v.car, v.cls, v.cfg).map(c => `<li class="${c.state}">${c.state === 'ok' ? ico('check', 14) : c.state === 'no' ? ico('x', 14) : '<i>?</i>'}<span><b>${esc(c.label)}</b>${c.text ? ` ${esc(c.text)}` : ''}</span></li>`).join('')}</ul>`; // prettier-ignore
  }
  function car(v: CarPage): string {
    const list = F.setups(v.car),
      at = list.find(s => s.name === v.setup) || list.find(s => s.current) || list[0] || null,
      ready = v.car.availability === 'Out for repair' ? ['pr-badp', 'Out for repair'] : v.did.due ? ['pr-warn', 'Service due'] : ['pr-ok', 'Ready to run']; // prettier-ignore
    const top = `<div class="mg-back">${K.btn('garage', 'Garage', { cls: 'sm ghost', icon: 'undo' })}</div><header class="mg-top"><span class="mg-art">${art(v.car, v.colors)}</span><div><span class="rh-eye">${esc(['My car', v.cls?.name, number(v.car) ? 'car ' + number(v.car) : ''].filter(Boolean).join(' · '))}</span><h1>${esc(v.carName)}</h1><p>${P.clsOf(v.cls)}<span class="pr-pill ${ready[0]}">${ready[1]}</span><span class="pr-pill">${T.plural(v.did.runs, 'run')} · ${T.plural(v.did.events, 'event')}</span></p></div><span class="pr-r">${K.btn('practise-car', 'Practise with it', { id: v.car.id })}${K.btn('car-edit', 'Edit car', { id: v.car.id })}${K.btn('setup-new', 'New setup', { cls: 'primary', icon: 'plus' })}</span></header>${P.tabs('c-tab', TABS.map(([id, l]): [string, string, number | null] => [id, l, id === 'setups' ? list.length : null]), v.tab)}`; // prettier-ignore
    if (v.tab === 'car') {
      const c = v.car,
        rows: [string, unknown][] = [['Make', c.manufacturer], ['Brand', c.brand], ['Model', c.model], ['Livery', c.livery], ['Race number', c.number], ['Scale', c.scale], ['First rallied', c.firstRallied], ['Rear axle', c.rearAxleMm ? c.rearAxleMm + ' mm' : ''], ['Motor', c.motor], ['Tyres', c.tyres], ['Gearing', c.gearing], ['Weight', c.weight], ['Ready to run (RTR)', c.rtr === 'yes' || c.rtr === true ? 'yes' : ''], ['Notes', c.notes]]; // prettier-ignore
      return `${top}${box('The car', 'from the Database', `<dl class="mg-dl">${rows.filter(([, x]) => x !== undefined && x !== null && x !== '').map(([k, x]) => `<div><dt>${esc(k)}</dt><dd>${esc(x)}</dd></div>`).join('')}</dl>`)}`; // prettier-ignore
    }
    if (v.tab === 'service') {
      const w = Cs.note({ ...Cs.status(v.car as SF.Slotcar, v.did.since) });
      return `${top}${box('Service', v.car.serviceDate ? `last on ${T.day(F.dayOf(Date.parse(v.car.serviceDate)), true)}` : 'not serviced yet', `<div class="pb-in"><p class="pb-p">${esc(`${T.plural(v.did.since, 'lap')} since the last service. ${w}`)}</p><div class="rq-btns">${K.btn('car-serviced', 'Mark serviced…', { id: v.car.id })}</div></div>`)}${v.log.length ? box('Service log', T.plural(v.log.length, 'service'), `<table class="rq-t rq-small"><thead><tr><th>Date</th><th class="rq-n">After</th><th>What was done</th></tr></thead><tbody>${v.log.map(l => `<tr><td>${T.day(F.dayOf(Date.parse(l.date || '')), true)}</td><td class="rq-n rh-mono">${T.plural(Number(l.laps) || 0, 'lap')}</td><td class="ru-wrap">${esc(l.note || '')}</td></tr>`).join('')}</tbody></table>`) : ''}`; // prettier-ignore
    }
    if (v.tab === 'scrut')
      return `${top}${box('Scrutineering', "pre-checked from the car's fields, with the Default rulebook", `<div class="pb-in">${checks(v)}<p class="pb-p">A question mark is looked at on the car itself. The scrutineer decides at the rally; its rulebook can ask for other things.</p></div>`)}`; // prettier-ignore
    if (v.tab === 'results') {
      const rows = v.stages.map(s => ({ s, e: F.bestOf(v.runs.filter(r => r.context === 'event' && F.fits(s, r))), p: F.bestOf(v.runs.filter(r => r.context === 'practice' && F.fits(s, r))), n: v.runs.filter(r => F.fits(s, r)).length })).filter(x => x.n); // prettier-ignore
      return top + (rows.length ? box('Results', 'my best with this car', `<table class="rq-t"><thead><tr><th>Stage</th><th class="rq-n">Runs</th><th class="rq-n">Practice PB</th><th class="rq-n">Event PB</th><th>Setup of the best run</th></tr></thead><tbody>${rows.map(({ s, e, p, n }) => { const rec = !!e && v.records.some(x => !x.classId && x.eventId === e.eventId && x.runId === e.runId), b = F.bestOf([e, p].filter((x): x is Row => !!x)); return `<tr><td><span class="rq-who">${T.tile(s.stage, 'sm')}<b>${esc(s.name)}</b></span></td><td class="rq-n rh-mono">${n}</td><td class="rq-n rh-mono">${time(p?.shownUs)}</td><td class="rq-n rh-mono ${rec ? 'pr-gold' : ''}">${time(e?.shownUs)}${rec ? ' · record' : ''}</td><td>${esc(b?.setupName || '–')}</td></tr>`; }).join('')}</tbody></table>`) : K.empty('flag', 'No runs yet', 'Its times per stage come here, from practice and from rallies.')); // prettier-ignore
    }
    if (!list.length)
      return `${top}${K.empty('cog', 'No setups yet', 'Give what is on the car a name, such as Tarmac soft. Every run is noted with it, so you can see which one is quicker.')}${box('Scrutineering', "pre-checked from the car's fields", `<div class="pb-in">${checks(v)}</div>`)}`; // prettier-ignore
    const card = (s: SF.CarSetup) => {
      const n = v.runs.filter(r => r.setupName === s.name).length,
        b = setupBest(s.name, v),
        words = F.SETUP_FIELDS.map(([k]) => (s as unknown as Record<string, string>)[k]).filter(Boolean);
      return `<button type="button" class="mg-set${s === at ? ' on' : ''}" data-do="setup" data-id="${esc(s.name)}" aria-pressed="${s === at}"><span class="mg-sh"><b>${esc(s.name)}</b>${s.current ? '<span class="pr-pill pr-ok">on the car</span>' : ''}${b ? `<span class="pr-r"><b class="rh-mono${b.pb ? ' rh-best' : ''}">${time(b.us)}</b><small>${esc(b.stage)}${b.pb ? ' PB' : ''}</small></span>` : ''}</span><span class="ru-chips">${words.map(w => `<span>${esc(w)}</span>`).join('')}<span>${T.plural(n, 'run')}</span></span></button>`; // prettier-ignore
    };
    const used = at ? v.runs.filter(r => r.setupName === at.name).length : 0,
      open = at
        ? `<section class="pr-card"><div class="pr-ch"><h2>${esc(at.name)}</h2><span>${[at.made ? 'made ' + day(at.made) : '', used ? `used for ${T.plural(used, 'run')}` : 'not driven yet'].filter(Boolean).join(' · ')}</span><span class="pr-r">${at.current ? '' : K.btn('setup-on', 'It is on the car', { id: at.name })}${K.btn('setup-edit', 'Edit…', { id: at.name })}${K.menu('More about ' + at.name, [K.btn('setup-copy', 'Copy…', { id: at.name }), K.btn('setup-del', 'Delete…', { id: at.name, cls: 'sm ru-del' })])}</span></div><dl class="mg-vals">${F.SETUP_FIELDS.map(([k, label]) => { const t = (at as unknown as Record<string, string>)[k], r = k === 'gearing' ? F.ratio(t) : null; return `<div><dt>${esc(label)}</dt><dd>${esc(t || '–')}${r ? `<small>${r.toFixed(2)}</small>` : ''}</dd></div>`; }).join('')}<div class="wide"><dt>Notes</dt><dd>${esc(at.notes || '–')}</dd></div></dl></section>` // prettier-ignore
        : '',
      tl = timeline(v);
    return `${top}<div class="mg-two"><div><div class="mg-sets">${list.map(card).join('')}</div>${box('Scrutineering', "pre-checked from the car's fields", `<div class="pb-in">${checks(v)}</div>`)}</div><div>${open}${box('Setup notes per run', 'what changed and what it did', tl.length ? `<ol class="mg-time">${tl.map(x => `<li class="${x.tone}"><span>${day(x.wall)}</span><i></i><div><b>${esc(x.title)}</b><small>${esc(x.sub)}</small></div><em class="rh-mono">${esc(x.tag)}</em></li>`).join('')}</ol>` : '<p class="pr-none">Write a note after a run: what you changed, and what it did.</p>')}</div></div>`; // prettier-ignore
  }
  /** the fields of a setup in a window */
  const form = (a: Record<string, unknown>) =>
    K.row('Name', 'Such as Tarmac soft, or Gravel and snow.', K.input('name', a.name, 'Name', { max: 60 }), { cls: 'ru-wide' }) + F.SETUP_FIELDS.map(([k, label, hold]) => K.row(label, '', K.input(k, a[k] || '', label, { max: 120, hold }), { cls: 'ru-wide' })).join('') + K.row('Notes', '', `<textarea data-in="notes" rows="3" maxlength="2000" aria-label="Notes">${esc(a.notes || '')}</textarea>`, { cls: 'ru-wide' }); // prettier-ignore

  const api = { did, wear, garage, car, setupBest, timeline, classLine, form, art, number };
  root.MyGarage = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var MyGarage: typeof MyGarageLib;
