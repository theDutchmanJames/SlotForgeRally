// The record card of a car, a driver or a stage (SlotForge Rally, Database), and Statistics: the figures of the club from the book (librarybook.ts), with the
// class check of a car by the engine. HTML only: librarypages.ts draws it and wires the buttons.
const LibraryCardsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const L: typeof LibraryLookLib = node ? require!('./librarylook.js') : root.LibraryLook;
  const Rec: typeof RallyRecordsLib = node ? require!('../rallyrecords.js') : root.RallyRecords;
  const Ev: typeof RallyEventLib = node ? require!('../rally/event.js') : root.RallyEvent;
  const U: typeof RallyUnitsLib = node ? require!('../rally/units.js') : root.RallyUnits;
  const { esc, ico } = L;
  type Any = any; // any: a record of the database
  type Book = ReturnType<typeof LibraryBookLib.make>;
  type Kind = 'drivers' | 'cars' | 'tracks';
  const KEY = { drivers: 'driverId', cars: 'carId' } as const;
  /** what the pages know besides the book: the stages and classes of the database, and the way each stage is driven now */
  interface Around {
    stages: readonly Any[];
    classes: readonly Any[];
    now: (stageId: string) => string;
  }

  const tile = (label: string, value: string, note: string, tone = '') =>
    `<div class="lib-st"><small>${esc(label)}</small><b${tone ? ` class="${tone}"` : ''}>${esc(value)}</b><em>${esc(note)}</em></div>`;
  const box = (title: string, right: string, body: string, cls = '') =>
    `<section class="lib-box lib-sbox${cls ? ' ' + cls : ''}"><header><h4 class="lib-eye">${esc(title)}</h4>${right ? `<span class="lib-r">${esc(right)}</span>` : ''}</header>${body}</section>`; // prettier-ignore
  const th = (list: readonly [string, boolean?][]) => `<thead><tr>${list.map(([t, n]) => `<th${n ? ' class="lib-n"' : ''}>${esc(t)}</th>`).join('')}</tr></thead>`; // prettier-ignore
  const tonightAt = (b: Book, id: string) => b.tonight?.stages.find(s => s.id === id) || null;
  const stageName = (b: Book, a: Around, id: string) => String(a.stages.find(s => s.id === id)?.name || b.oldName(id) || 'A stage that is gone'); // prettier-ignore
  // a stage in a table; the way it was driven is said when it is not the way of now
  const stageCell = (b: Book, a: Around, id: string, variant: string) =>
    `<button type="button" class="lib-link lib-stage" data-stats="tracks" data-id="${esc(id)}">${L.number(tonightAt(b, id), 'sm')}<span>${esc(stageName(b, a, id))}${variant === a.now(id) ? '' : `<small>${esc(L.variantText(variant))}</small>`}</span></button>`; // prettier-ignore
  const byStage = (b: Book, a: Around) => (x: { stageId: string }, y: { stageId: string }) =>
    (tonightAt(b, x.stageId)?.stage ?? 99) - (tonightAt(b, y.stageId)?.stage ?? 99) || stageName(b, a, x.stageId).localeCompare(stageName(b, a, y.stageId)); // prettier-ignore

  // ---- a car or a driver ----
  function tiles(b: Book, key: 'driverId' | 'carId', id: string): string {
    const f = b.figures(key, id),
      since = f.firstWall
        ? 'since ' + new Date(f.firstWall).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })
        : 'no run yet';
    return `<div class="lib-sts">${tile('Stage runs', L.count(f.runs), since)}${tile('Stage wins', L.count(f.stageWins), 'in final rallies', f.stageWins ? 'best' : '')}${tile('Class wins', L.count(f.classWins), `of ${L.plural(f.finals, 'final rally', 'final rallies')}`)}${tile('Max times', L.count(f.maxTimes), f.runs ? `${((100 * f.maxTimes) / f.runs).toFixed(1)} % of runs` : '–')}${tile('Avg gap to winner', L.gap(f.gapUs), 'per stage')}${tile('Records held', L.count(f.held), f.heldOverall ? `${f.heldOverall} overall` : 'per class', f.held ? 'gold' : '')}</div>`; // prettier-ignore
  }
  function bestTable(b: Book, a: Around, key: 'driverId' | 'carId', id: string): string {
    const seen = new Set<string>(),
      list = b.bests({ [key]: id }).filter(x => !seen.has(x.stageId + x.variant) && seen.add(x.stageId + x.variant)).sort(byStage(b, a)); // prettier-ignore
    if (!list.length) return '<p class="lib-dim lib-pad">No time on a stage yet.</p>';
    const lines = list.map(x => {
      const all = b.record(x.stageId, x.variant),
        own = b.current.some(r => r.runId === x.runId && r.eventId === x.eventId && r.classId !== ''),
        first = !!all && all.runId === x.runId && all.eventId === x.eventId;
      return `<tr><td>${stageCell(b, a, x.stageId, x.variant)}</td><td class="lib-n best">${L.time(x.us)}</td><td class="lib-n gold">${L.time(all?.us)}</td><td class="lib-n${first || own ? ' gold' : ''}">${first ? 'record' : `${all ? L.gap(x.us - all.us) : '–'}${own ? '<small>class record</small>' : ''}`}</td></tr>`; // prettier-ignore
    });
    return `<div class="lib-scroll"><table class="lib-t">${th([['Stage'], ['Best', true], ['Record', true], ['Gap', true]])}<tbody>${lines.join('')}</tbody></table></div>`; // prettier-ignore
  }
  function historyTable(b: Book, a: Around, key: 'driverId' | 'carId', id: string): string {
    const list = b.entriesOf(key, id);
    if (!list.length) return '<p class="lib-dim lib-pad">Not entered in a rally yet.</p>';
    const lines = list.map(e => {
      const who = key === 'carId' ? e.driverName : e.carName,
        pos = (n: number | null) => (!e.final ? '–' : n === null ? esc(e.label || '–') : `P${n}`);
      return `<tr><td><button type="button" class="lib-link" data-event="${esc(e.eventId)}">${esc(e.eventName)}<small>${esc(HallTextOf().day(e.date, true))}${e.final ? '' : ' · not final yet'}</small></button></td><td>${esc(who)}</td><td>${L.badge(a.classes.find(c => c.id === e.classId) || { name: e.className })}</td><td class="lib-n${e.final && e.pos === 1 ? ' gold' : ''}">${pos(e.pos)}</td><td class="lib-n">${pos(e.classPos)}</td><td class="lib-n">${e.totalUs ? U.fmtTotal(e.totalUs, e.timing) : '–'}</td><td class="lib-n${e.stageWins ? ' best' : ''}">${e.stageWins || '–'}</td><td class="lib-n">${e.maxTimes || '–'}</td></tr>`; // prettier-ignore
    });
    return `<div class="lib-scroll"><table class="lib-t">${th([['Rally'], [key === 'carId' ? 'Driver' : 'Car'], ['Class'], ['Place', true], ['In class', true], ['Total', true], ['Stage wins', true], ['Max times', true]])}<tbody>${lines.join('')}</tbody></table></div>`; // prettier-ignore
  }
  const HallTextOf = () => (node ? require!('../hall/halltext.js') : root.HallText) as typeof HallTextLib;

  // the rules of the class against the car, one by one: the engine says what passes
  const RULE: Record<string, { icon: string; what: (v: unknown) => string; rule: (r: SF.RallyClassRule, c: Any) => string; none: string }> =
    {
      // prettier-ignore
      firstRallied: { icon: 'clock', what: v => `First rallied ${v}`, rule: (r, c) => `${c.name}: ${Array.isArray(r.value) ? r.value.join('–') : r.op === '<' ? `before ${r.value}` : `${r.value} and later`}`, none: 'First rallied: not filled in' }, // prettier-ignore
      rearAxleMm: { icon: 'car', what: v => `${v} mm`, rule: r => `Rear axle, max ${r.value}`, none: 'Rear axle: not measured' },
      noMagnet: {
        icon: 'shield',
        what: v => (v ? 'No magnet' : 'Has a magnet'),
        rule: () => 'No magnets in this class',
        none: 'Magnet: not filled in'
      },
      motorInline: {
        icon: 'cog',
        what: v => (v ? 'Inline motor' : 'Not an inline motor'),
        rule: () => 'Inline motors only',
        none: 'Motor: not filled in'
      },
      motorInlineOrAngled: { icon: 'cog', what: () => 'Motor', rule: () => 'Inline or angled motors', none: 'Motor: not filled in' }, // prettier-ignore
      rtr: {
        icon: 'garage',
        what: v => (v ? 'Ready to run' : 'Kit build'),
        rule: () => 'No ready-to-run cars',
        none: 'Ready to run: not filled in'
      }
    };
  function classCheck(car: Any, cls: Any | null): string {
    if (!cls) return `<p class="lib-dim lib-pad">This car has no class. Choose one with Edit.</p>`;
    const c = Rec.classOf(cls),
      seen = Rec.carOf(car),
      rtr = seen.rtr === true;
    const cells = c.rules.map(rule => {
      const r = RULE[rule.field],
        e = Ev.eligible(seen, { ...c, rules: [rule] }),
        tone = e.unknown.length ? 'unknown' : e.ok ? 'ok' : 'bad';
      return `<div class="lib-chk ${tone}">${ico(r?.icon || 'rules', 17)}<span><b>${esc(tone === 'unknown' ? r?.none || rule.field : rule.field.startsWith('motorInline') ? Rec.MOTOR[Rec.motorOf(car)] : r ? r.what(seen[rule.field]) : seen[rule.field])}</b><small>${esc(r ? r.rule(rule, cls) : rule.field)}</small></span>${ico(tone === 'ok' ? 'check' : tone === 'bad' ? 'x' : 'alert', 14)}</div>`; // prettier-ignore
    });
    return `<div class="lib-chks">${cells.join('') || '<p class="lib-dim">This class has no rules: every car fits.</p>'}</div><p class="lib-quote">Ready-to-run: <b>${rtr ? 'yes' : 'no'}</b>${rtr ? ', so it can win the best ready-to-run award.' : ', so not in the best ready-to-run award.'}</p>`; // prettier-ignore
  }

  // ---- a stage ----
  // the runs that are not in the figures, and the ones nobody wrote the length of
  function lengthNote(b: Book, id: string, variant: string, lapM?: number): string {
    const s = b.stageStats(id, variant, lapM),
      now = b.lapNow(id),
      other = lapM !== undefined,
      older = L.plural(s.left, other ? 'run' : 'older run');
    const say = [
      s.left ? `${s.left === 1 ? `${older} on another length is` : `${older} on another length are`} left out: times of two lengths do not compare.` : '', // prettier-ignore
      s.unknown && (s.left || s.unknown < s.runs) ? `${L.plural(s.unknown, 'run')} with the length not known ${s.unknown === 1 ? 'is' : 'are'} counted in.` : '', // prettier-ignore
      other && now !== null ? `The stage is ${L.metres(now)} now.` : ''
    ].filter(Boolean);
    return say.length ? `<p class="lib-lennote">${ico('info', 14)}<span>${esc(say.join(' '))}</span></p>` : '';
  }
  function stageTiles(b: Book, id: string, variant: string, lapM?: number): string {
    const s = b.stageStats(id, variant, lapM),
      r = b.record(id, variant, '', lapM);
    return `<div class="lib-sts">${tile('Runs', L.count(s.runs), `in ${L.plural(s.events, 'rally', 'rallies')}`)}${tile('Record', L.time(r?.us), r ? r.driverName : 'no time yet', r ? 'gold' : '')}${tile('Average', L.time(s.avgUs), 'every run with a time')}${tile('In the middle', L.time(s.medianUs), 'half are faster')}${tile('Spread', s.spreadUs === null ? '–' : '±' + (s.spreadUs / 1e6).toFixed(2), 'standard deviation')}${tile('Max times', L.count(s.maxTimes), s.runs ? `${((100 * s.maxTimes) / s.runs).toFixed(1)} % of runs` : '–')}</div>`; // prettier-ignore
  }
  /** the times of a stage in up to 12 equal steps, for the bars */
  function steps(times: readonly number[]): { from: number; to: number; n: number }[] {
    if (!times.length) return [];
    const min = times[0],
      max = times[times.length - 1],
      n = max === min ? 1 : Math.min(12, Math.max(4, Math.ceil(Math.sqrt(times.length)))),
      w = (max - min) / n || 1;
    const out = Array.from({ length: n }, (_, i) => ({ from: Math.round(min + i * w), to: Math.round(min + (i + 1) * w), n: 0 }));
    for (const t of times) out[Math.min(n - 1, Math.floor((t - min) / w))].n++;
    return out;
  }
  function spread(b: Book, id: string, variant: string, lapM?: number): string {
    const list = steps(b.stageStats(id, variant, lapM).times),
      top = Math.max(1, ...list.map(x => x.n));
    if (!list.length) return `<p class="lib-dim lib-pad">${none(b, id, variant)}</p>`;
    return `<div class="lib-hist" role="img" aria-label="How the times are spread: ${esc(list.filter(x => x.n).map(x => `${x.n} between ${L.time(x.from)} and ${L.time(x.to)}`).join(', '))}">${list.map(x => `<div title="${L.time(x.from)} to ${L.time(x.to)}: ${L.plural(x.n, 'run')}"><em>${x.n || ''}</em><i style="--h:${Math.round((100 * x.n) / top)}%"></i></div>`).join('')}</div><div class="lib-histx"><span>${L.time(list[0].from)}</span><span>${L.time(list[list.length - 1].to)}</span></div>`; // prettier-ignore
  }
  // whether a run of this stage has another length than the others: then a time without one says so
  const mixed = (b: Book, id: string, variant: string) => b.lengths(id, variant).length > 1 || b.stageStats(id, variant).unknown < b.stageStats(id, variant).runs; // prettier-ignore
  const none = (b: Book, id: string, variant: string) => (b.stageStats(id, variant).left ? 'No time on this length yet.' : 'No time on this stage yet.'); // prettier-ignore
  function recordTable(b: Book, a: Around, id: string, variant: string, lapM?: number): string {
    const list = b.recordsOf(id, variant, lapM).sort((x, y) => (x.classId ? 1 : 0) - (y.classId ? 1 : 0) || x.us - y.us);
    const more = mixed(b, id, variant);
    if (!list.length) return '<p class="lib-dim lib-pad">No record yet.</p>';
    return `<div class="lib-scroll"><table class="lib-t">${th([['Class'], ['Record', true], ['Driver'], ['Date', true]])}<tbody>${list.map(r => `<tr><td>${r.classId ? L.badge(a.classes.find(c => c.id === r.classId) || { name: r.className }) : '<b>Overall</b>'}</td><td class="lib-n gold">${L.time(r.us)}</td><td>${esc(r.driverName)}<small>${esc([r.carName, r.lapM === null && more ? L.lapText(null) : ''].filter(Boolean).join(' · '))}</small></td><td class="lib-n">${esc(L.day(r.wall, true))}</td></tr>`).join('')}</tbody></table></div>`; // prettier-ignore
  }
  function fastestTable(b: Book, id: string, variant: string, lapM?: number): string {
    const all = b.record(id, variant, '', lapM),
      more = mixed(b, id, variant),
      list = b.bests({ stageId: id, lapM }).filter(x => x.variant === variant).slice(0, 10); // prettier-ignore
    if (!list.length) return `<p class="lib-dim lib-pad">${none(b, id, variant)}</p>`;
    return `<div class="lib-scroll"><table class="lib-t">${th([['', true], ['Driver'], ['Best', true], ['Gap', true], ['Runs', true]])}<tbody>${list.map((x, i) => `<tr><td class="lib-n">${i + 1}</td><td><button type="button" class="lib-link" data-stats="drivers" data-id="${esc(x.driverId)}">${esc(x.driverName)}<small>${esc([x.carName, x.lapM === null && more ? L.lapText(null) : ''].filter(Boolean).join(' · '))}</small></button></td><td class="lib-n best">${L.time(x.us)}</td><td class="lib-n">${all ? L.gap(x.us - all.us) : '–'}</td><td class="lib-n">${x.runs}</td></tr>`).join('')}</tbody></table></div>`; // prettier-ignore
  }

  // ---- the record card ----
  const pill = (t: unknown) => (t ? `<span>${esc(t)}</span>` : '');
  interface CardLook {
    /** the photo, or the drawing of it */
    picture: string;
    /** the rows of Details: label, HTML of the value, a rally field, over the whole width */
    details: readonly { label: string; html: string; rally: boolean; wide?: boolean }[];
    junior?: boolean;
    /** a driver: the best and average times per month (libraryprogress.ts) */
    progress?: string;
  }
  function frame(o: {
    kind: string;
    badge?: string;
    title: string;
    pills: string;
    picture: string;
    id: string;
    body: string;
    stats: Kind;
  }): string {
    return `<div class="rh lib"><article class="lib-rc"><header class="lib-rch"><div class="lib-rcp">${o.picture}</div><div class="lib-rct"><span class="lib-eye">${esc(o.kind)}${o.badge ? ' · ' + o.badge : ''}</span><h3>${esc(o.title)}</h3><div class="lib-pills">${o.pills}</div></div><div class="lib-rcb"><button type="button" class="btn sm" data-stats="${o.stats}" data-id="${esc(o.id)}">Statistics</button><button type="button" class="btn sm" data-do="edit">Edit</button><button type="button" class="btn sm ghost icon" data-do="close" aria-label="Close this card">${ico('x', 16)}</button></div></header><div class="lib-rcm">${o.body}</div></article></div>`; // prettier-ignore
  }
  const details = (l: CardLook) =>
    box('Details', '', `<dl class="lib-dl">${l.details.map(d => `<div${d.wide ? ' class="wide"' : ''}><dt>${esc(d.label)}${d.rally ? ' <span class="lib-ral">rally</span>' : ''}</dt><dd>${d.html}</dd></div>`).join('') || '<p class="lib-dim">Nothing more is filled in.</p>'}</dl><p class="lib-row"><button type="button" class="btn sm ghost" data-do="all">Pictures and every field…</button></p>`); // prettier-ignore
  function carCard(b: Book, a: Around, car: Any, l: CardLook): string {
    const cls = a.classes.find(c => c.id === car.raceClass) || null,
      who = b.entriesOf('carId', car.id)[0]?.driverName;
    return frame({
      kind: 'Slotcar',
      badge: L.badge(cls),
      title: Rec.carName(car),
      pills:
        pill(who) +
        pill(car.number ? `Usually no. ${car.number}` : '') +
        pill(car.scale) +
        pill(car.rtr === 'yes' ? 'Ready to run' : 'Kit build'),
      picture: l.picture,
      id: car.id,
      stats: 'cars',
      body: `${box('Statistics', 'rallies of the club, without practice', tiles(b, 'carId', car.id))}<div class="lib-two">${box('Best per stage', '', bestTable(b, a, 'carId', car.id))}${box('Class check', 'from the rally fields', classCheck(car, cls))}</div>${box('Rallies', 'newest first', historyTable(b, a, 'carId', car.id))}${details(l)}` // prettier-ignore
    });
  }
  function driverCard(b: Book, a: Around, d: Any, l: CardLook): string {
    const n = new Set(b.entriesOf('driverId', d.id).map(e => e.carId)).size;
    return frame({
      kind: 'Driver',
      badge: l.junior ? '<span class="lib-jr">Junior</span>' : '',
      title: d.name || 'Driver',
      pills:
        pill(d.nickname ? `“${d.nickname}”` : '') + pill(d.callsign) + pill(n ? L.plural(n, 'car') : '') + pill(d.retired ? 'Retired' : ''),
      picture: l.picture,
      id: d.id,
      stats: 'drivers',
      body: `${box('Statistics', 'rallies of the club, without practice', tiles(b, 'driverId', d.id))}${box('Best per stage', '', bestTable(b, a, 'driverId', d.id))}${l.progress ? box('Progress', 'best and average time per month', l.progress) : ''}${box('Rallies', 'newest first', historyTable(b, a, 'driverId', d.id))}${details(l)}` // prettier-ignore
    });
  }

  // ---- Statistics ----
  const KINDS: readonly [Kind, string][] = [['drivers', 'Drivers'], ['cars', 'Cars'], ['tracks', 'Stages']]; // prettier-ignore
  type Sort = { by: string; up: boolean };
  type Row = { id: string; name: string; sub: string; [k: string]: string | number | null };
  function statRows(b: Book, a: Around, kind: Kind, people: readonly Any[]): Row[] {
    if (kind === 'tracks')
      return a.stages.map(s => {
        const v = a.now(s.id),
          x = b.stageStats(s.id, v);
        return { id: s.id, name: String(s.name || 'Stage'), sub: L.variantText(v), runs: x.runs, events: x.events, left: x.left, record: b.record(s.id, v)?.us ?? null, avg: x.avgUs, spread: x.spreadUs, maxTimes: x.maxTimes }; // prettier-ignore
      });
    const key = KEY[kind];
    return people.map(p => {
      const f = b.figures(key, p.id);
      return { id: p.id, name: kind === 'cars' ? Rec.carName(p) : String(p.name || 'Driver'), sub: kind === 'cars' ? String(a.classes.find(c => c.id === p.raceClass)?.name || 'No class') : '', events: f.events, runs: f.runs, stageWins: f.stageWins, classWins: f.classWins, maxTimes: f.maxTimes, gap: f.gapUs, held: f.held }; // prettier-ignore
    });
  }
  const COLS: Record<'people' | 'tracks', readonly [string, string, ('us' | 'gap' | 'spread')?, string?][]> = {
    people: [['events', 'Rallies'], ['runs', 'Runs'], ['stageWins', 'Stage wins', undefined, 'best'], ['classWins', 'Class wins'], ['maxTimes', 'Max times'], ['gap', 'Avg gap', 'gap'], ['held', 'Records', undefined, 'gold']], // prettier-ignore
    tracks: [['events', 'Rallies'], ['runs', 'Runs'], ['record', 'Record', 'us', 'gold'], ['avg', 'Average', 'us'], ['spread', 'Spread', 'spread'], ['maxTimes', 'Max times']] // prettier-ignore
  };
  /** what is missing goes last, whichever way it is sorted */
  function sorted(rows: readonly Row[], s: Sort): Row[] {
    return [...rows].sort((x, y) => {
      const a = x[s.by],
        b = y[s.by];
      if (a === null || b === null) return a === b ? x.name.localeCompare(y.name) : a === null ? 1 : -1;
      const d = typeof a === 'string' ? a.localeCompare(String(b)) : a - Number(b);
      return (s.up ? d : -d) || x.name.localeCompare(y.name);
    });
  }
  // (in the column of the runs: how many are not in the figures of the row)
  const leftText = (n: number) => `<small title="${esc(`${L.plural(n, 'run')} on another length of the stage: left out, times of two lengths do not compare`)}">+${n} on another length</small>`; // prettier-ignore
  function overview(b: Book, a: Around, kind: Kind, people: readonly Any[], sort: Sort, q: string): string {
    const cols = COLS[kind === 'tracks' ? 'tracks' : 'people'],
      all = statRows(b, a, kind, people),
      rows = sorted(all.filter(r => (r.name + ' ' + r.sub).toLowerCase().includes(q.trim().toLowerCase())), sort), // prettier-ignore
      show = (v: string | number | null, how?: string) => (v === null ? '–' : how === 'us' ? L.time(Number(v)) : how === 'gap' ? L.gap(Number(v)) : how === 'spread' ? '±' + (Number(v) / 1e6).toFixed(2) : L.count(Number(v))), // prettier-ignore
      head = (id: string, t: string, n = true) => `<th${n ? ' class="lib-n"' : ''} aria-sort="${sort.by === id ? (sort.up ? 'ascending' : 'descending') : 'none'}"><button type="button" class="lib-sort${sort.by === id ? ' on' : ''}" data-sort="${id}">${esc(t)}${sort.by === id ? (sort.up ? ' ↑' : ' ↓') : ''}</button></th>`; // prettier-ignore
    const lines = rows.map(r => `<tr><td><button type="button" class="lib-link" data-stats="${kind}" data-id="${esc(r.id)}">${esc(r.name)}${r.sub ? `<small>${esc(r.sub)}</small>` : ''}</button></td>${cols.map(([k, , how, tone]) => `<td class="lib-n${tone && r[k] ? ' ' + tone : ''}">${show(r[k], how)}${k === 'runs' && r.left ? leftText(Number(r.left)) : ''}</td>`).join('')}</tr>`); // prettier-ignore
    const body = rows.length
      ? `<div class="lib-box lib-scroll"><table class="lib-t lib-big-t"><thead><tr>${head('name', KINDS.find(k => k[0] === kind)![1], false)}${cols.map(c => head(c[0], c[1])).join('')}</tr></thead><tbody data-parts="8">${lines.join('')}</tbody></table></div>` // prettier-ignore
      : L.empty(
          'gauge',
          q ? 'Nothing found' : 'Nothing to count yet',
          q ? 'Try another name.' : 'The figures come from the rallies of the club, as soon as runs are accepted.'
        );
    return `<div class="rh lib">${L.note('gauge', 'What everybody and every stage did in the rallies of the club.', 'Runs count as soon as they are accepted. Wins, places and gaps count when the result of a rally is final. Practice and simulated rallies never count.')}<div class="lib-strip">${L.seg('kind', KINDS, kind, 'Statistics of')}<label class="lib-find">${ico('search', 15)}<input type="search" data-find placeholder="Find a name" value="${esc(q)}" aria-label="Find a name"></label></div>${body}</div>`; // prettier-ignore
  }
  function perStageTable(b: Book, a: Around, key: 'driverId' | 'carId', id: string): string {
    const list = b.perStage(key, id).sort(byStage(b, a));
    if (!list.length) return '<p class="lib-dim lib-pad">No stage run yet.</p>';
    return `<div class="lib-scroll"><table class="lib-t">${th([['Stage'], ['Runs', true], ['Best', true], ['Average', true], ['Stage wins', true], ['Max times', true], ['Avg gap', true]])}<tbody>${list.map(x => `<tr><td>${stageCell(b, a, x.stageId, x.variant)}</td><td class="lib-n">${x.runs || '–'}${x.left ? leftText(x.left) : ''}</td><td class="lib-n best">${L.time(x.bestUs)}</td><td class="lib-n">${L.time(x.avgUs)}</td><td class="lib-n${x.stageWins ? ' best' : ''}">${x.stageWins || '–'}</td><td class="lib-n">${x.maxTimes || '–'}</td><td class="lib-n">${L.gap(x.gapUs)}</td></tr>`).join('')}</tbody></table></div>`; // prettier-ignore
  }
  /** the same table for the form of a car and its card with every field: the times with the way and the length they were driven on (read first: want) */
  function stagesPlain(b: Book, key: 'driverId' | 'carId', id: string): string {
    const a: Around = { stages: b.tracks, classes: [], now: () => '' },
      list = b.perStage(key, id).sort(byStage(b, a)),
      f = b.figures(key, id),
      open = f.events - f.finals;
    const note = (t: string) => `<p class="muted">${esc(t)}</p>`,
      table = list.length
        ? `<table class="fields svc-tracks"><thead><tr><th>Stage</th><th>Runs</th><th>Best</th><th>Average</th></tr></thead><tbody>${list.map(x => `<tr><td>${esc(stageName(b, a, x.stageId))}<small class="muted"> ${esc([L.variantText(x.variant), L.lapText(x.lapM)].join(' · '))}</small></td><td>${x.runs || '–'}${x.left ? leftText(x.left) : ''}</td><td>${L.time(x.bestUs)}</td><td>${L.time(x.avgUs)}</td></tr>`).join('')}</tbody></table>` // prettier-ignore
        : '<span class="muted">No stage run in a rally yet.</span>';
    return `${table}${open ? note(`${L.plural(open, 'rally is', 'rallies are')} not final yet: wins count when the result is final.`) : ''}${note('From the rallies of the club. Practice counts only for the mileage, the last day driven and the sessions; imaginary cars count for nothing.')}`; // prettier-ignore
  }
  function detail(b: Book, a: Around, kind: Kind, id: string, people: readonly Any[], variant = '', length = ''): string {
    const back = `<button type="button" class="btn sm ghost" data-do="stats-back">← All ${KINDS.find(k => k[0] === kind)![1].toLowerCase()}</button>`;
    if (kind === 'tracks') {
      const now = a.now(id),
        ways = b.variants(id, now),
        v = ways.includes(variant) ? variant : now,
        s = a.stages.find(x => x.id === id),
        long = b.lengths(id, v),
        nowM = b.lapNow(id),
        // (undefined: the length of now)
        lapM = long.find(m => m !== nowM && String(m) === length);
      return `<div class="rh lib"><div class="lib-row">${back}<button type="button" class="btn sm lib-r" data-do="record-book" data-id="${esc(id)}">Record Book</button></div><div class="lib-dh">${s?.cfg ? `<span class="lib-hdart" style="--c:${tonightAt(b, id) ? L.colourOf(tonightAt(b, id)!) : s.colour}">${L.stagePicture(s.cfg, s.colour)}</span>` : ''}${L.number(tonightAt(b, id), 'lg')}<div><h3>${esc(stageName(b, a, id))}</h3><p>${esc(L.variantText(v))}</p></div>${s ? '' : '<span class="lib-dim">This stage is deleted; its runs stay.</span>'}</div>${ways.length > 1 ? `<div class="lib-row">${L.seg('variant', ways.map((x): [string, string] => [x, L.variantText(x) + (x === now ? ' (now)' : '')]), v, 'How it was driven')}</div>` : ''}${long.length > 1 ? `<div class="lib-row">${L.seg('length', long.map((m): [string, string] => [m === nowM ? '' : String(m), L.metres(m) + (m === nowM ? ' (now)' : '')]), lapM === undefined ? '' : String(lapM), 'Length of the stage')}</div>` : ''}${stageTiles(b, id, v, lapM)}${lengthNote(b, id, v, lapM)}<div class="lib-two">${box('How the times are spread', '', spread(b, id, v, lapM))}${box('Records', '', recordTable(b, a, id, v, lapM))}</div>${box('Fastest', 'best of each driver and car', fastestTable(b, id, v, lapM))}</div>`; // prettier-ignore
    }
    const key = KEY[kind],
      p = people.find(x => x.id === id),
      e = b.entriesOf(key, id)[0],
      name = p ? (kind === 'cars' ? Rec.carName(p) : p.name) : (kind === 'cars' ? e?.carName : e?.driverName) || 'Somebody who is gone';
    return `<div class="rh lib"><div class="lib-row">${back}${p ? `<button type="button" class="btn sm lib-r" data-card="${kind === 'cars' ? 'slotcars' : 'drivers'}" data-id="${esc(id)}">Record card</button>` : ''}</div><div class="lib-dh"><span class="lib-tile">${ico(kind === 'cars' ? 'car' : 'driver', 22)}</span><div><h3>${esc(name)}</h3></div></div>${tiles(b, key, id)}${box('Per stage', '', perStageTable(b, a, key, id))}${box('Rallies', 'newest first', historyTable(b, a, key, id))}</div>`; // prettier-ignore
  }

  const api = { tiles, bestTable, historyTable, classCheck, carCard, driverCard, statRows, sorted, steps, overview, detail, stagesPlain, stageName, tonightAt, byStage, KINDS }; // prettier-ignore
  root.LibraryCards = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var LibraryCards: typeof LibraryCardsLib;
