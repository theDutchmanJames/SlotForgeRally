// The Record Book per stage and class (SlotForge Rally, Database), the archive of rally results and the championship standings. Records and their history come
// from the storage through the book (librarybook.ts), tables of a championship from the engine. HTML, CSV rows and the PDF page; librarypages.ts draws them.
const LibraryRecordsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const L: typeof LibraryLookLib = node ? require!('./librarylook.js') : root.LibraryLook;
  const C: typeof LibraryCardsLib = node ? require!('./librarycards.js') : root.LibraryCards;
  const Sh: typeof ResultsShareLib = node ? require!('../results/resultsshare.js') : root.ResultsShare;
  const T: typeof HallTextLib = node ? require!('../hall/halltext.js') : root.HallText;
  const U: typeof RallyUnitsLib = node ? require!('../rally/units.js') : root.RallyUnits;
  const { esc, ico } = L;
  type Any = any; // any: a record of the database
  type Book = ReturnType<typeof LibraryBookLib.make>;
  type Around = Parameters<typeof LibraryCardsLib.bestTable>[1];
  interface View {
    practice: boolean;
    only: 'all' | 'tonight';
    q: string;
    /** the cell that is open; classId '': overall */
    at: { stageId: string; variant: string; classId: string } | null;
  }

  // ---- the matrix: a row per stage and way of driving, a cell per class ----
  interface Cell {
    classId: string;
    us: number;
    driverId: string;
    driverName: string;
    carName: string;
    wall: number;
    /** the record of all classes together */
    best: boolean;
    /** set in the rally of tonight */
    fresh: boolean;
    provisional: boolean;
    manual: boolean;
  }
  interface Row {
    stageId: string;
    name: string;
    variant: string;
    /** the way the stage is driven now */
    now: boolean;
    cells: (Cell | null)[];
    all: Cell | null;
    /** the classes ('': overall) with only records of the stage before its length changed */
    before: string[];
  }
  const hit = (q: string, ...t: string[]) => t.join(' ').toLowerCase().includes(q.trim().toLowerCase());
  /** the classes of the club, and those of records whose class is gone */
  const classesOf = (b: Book, a: Around): Any[] => [
    ...a.classes,
    ...[...new Map(b.records.filter(r => r.classId && !a.classes.some(c => c.id === r.classId)).map(r => [r.classId, { id: r.classId, name: r.className || 'Class' }])).values()] // prettier-ignore
  ];
  function matrix(b: Book, a: Around, view: View, cars: readonly Any[] = []): { classes: Any[]; rows: Row[] } {
    const classes = classesOf(b, a),
      // (practice: the personal best of each driver and car, in the class the car has now; there is no history of it)
      practice = view.practice ? b.bests({ practice: true }) : [],
      classOf = new Map(cars.map(c => [c.id, String(c.raceClass || '')])),
      ids = [...new Set([...a.stages.map(s => s.id), ...(view.practice ? practice : b.records).map(r => r.stageId)])],
      rows: Row[] = [];
    for (const stageId of ids) {
      const now = a.now(stageId),
        ways = view.practice ? [...new Set([now, ...practice.filter(p => p.stageId === stageId).map(p => p.variant)])].filter(Boolean) : b.variants(stageId, now); // prettier-ignore
      for (const variant of ways) {
        const cell = (classId: string): Cell | null => {
          if (view.practice) {
            const p = practice.find(x => x.stageId === stageId && x.variant === variant && (!classId || classOf.get(x.carId) === classId));
            return p ? { classId, us: p.us, driverId: p.driverId, driverName: p.driverName, carName: p.carName, wall: p.wall, best: false, fresh: false, provisional: false, manual: false } : null; // prettier-ignore
          }
          const r = b.record(stageId, variant, classId);
          return r ? { classId, us: r.us, driverId: r.driverId, driverName: r.driverName, carName: r.carName, wall: r.wall, best: false, fresh: !!b.tonight && r.eventId === b.tonight.eventId, provisional: r.provisional, manual: r.manual } : null; // prettier-ignore
        };
        const all = cell(''),
          cells = classes.map(c => cell(c.id)),
          before = view.practice ? [] : [...classes.map(c => c.id), ''].filter((id, i) => !(cells[i] || (id === '' && all)) && b.history(stageId, variant, id).length); // prettier-ignore
        for (const c of cells) if (c && all && c.us === all.us) c.best = true;
        // (a stage without a time yet has one row; an old way of driving only when it has a record)
        if (!all && !before.length && variant !== now) continue;
        if (view.only === 'tonight' && !C.tonightAt(b, stageId)) continue;
        const name = C.stageName(b, a, stageId);
        if (view.q.trim() && !hit(view.q, name) && ![all, ...cells].some(c => c && hit(view.q, c.driverName, c.carName))) continue;
        rows.push({ stageId, name, variant, now: variant === now, cells, all, before });
      }
    }
    return { classes, rows: rows.sort((x, y) => C.byStage(b, a)(x, y) || Number(y.now) - Number(x.now)) };
  }

  // ---- the page ----
  const lapText = (m: number | null) => (!m ? 'length not known' : `on ${typeof Speed !== 'undefined' ? Speed.lengthText(m, Speed.distUnitOf(state.settings)) : m + ' m'}`); // prettier-ignore
  const same = (v: View['at'], r: Row, classId: string) => !!v && v.stageId === r.stageId && v.variant === r.variant && v.classId === classId; // prettier-ignore
  function cellHtml(r: Row, c: Cell | null, view: View, overall: boolean, title: string, classId = ''): string {
    const on = same(view.at, r, c?.classId ?? classId);
    if (!c && r.before.includes(classId))
      return `<td><button type="button" class="lib-rbc${overall ? ' all' : ''}${on ? ' on' : ''}" data-cell="${esc(r.stageId)}" data-variant="${esc(r.variant)}" data-class="${esc(classId)}" aria-pressed="${on}" aria-label="${esc(`${r.name}, ${title}: no record on this length yet; the earlier ones`)}"><b>–</b><small>No time on this length yet</small></button></td>`; // prettier-ignore
    if (!c) return '<td><span class="lib-rn">–</span></td>';
    return `<td><button type="button" class="lib-rbc${overall ? ' all' : ''}${on ? ' on' : ''}" data-cell="${esc(r.stageId)}" data-variant="${esc(r.variant)}" data-class="${esc(c.classId)}" aria-pressed="${on}" aria-label="${esc(`${r.name}, ${title}: ${L.time(c.us)}, ${c.driverName}`)}"><b${(overall || c.best) && !view.practice ? ' class="gold"' : ''}>${L.time(c.us)}${c.fresh ? '<span class="lib-new">New tonight</span>' : ''}${c.manual ? '<span class="lib-m" title="A hand time">M</span>' : ''}</b><small>${esc(overall ? c.driverName : [c.driverName, c.carName, L.day(c.wall)].filter(Boolean).join(' · '))}</small></button></td>`; // prettier-ignore
  }
  function historyHtml(b: Book, a: Around, v: NonNullable<View['at']>, classes: readonly Any[]): string {
    const cls = classes.find(c => c.id === v.classId) || null,
      list = b.history(v.stageId, v.variant, v.classId),
      at = C.tonightAt(b, v.stageId),
      rec = list.find(r => r.current) || null,
      tn = b.tonight && at ? b.bestOf(b.tonight.eventId, v.stageId, v.classId) : null,
      who = tn && b.entries.find(e => e.eventId === b.tonight!.eventId && e.entryId === tn.entryId);
    const line = (r: SF.LibraryRecord) =>
      `<li class="${r.current ? 'on' : ''}"><b class="lib-mono${r.current ? ' gold' : ''}">${L.time(r.us)}</b><span class="lib-mono lib-dim">${esc(L.day(r.wall, true))}</span><span><button type="button" class="lib-link" data-event="${esc(r.eventId)}" data-stage="${esc(r.stageId)}">${esc([r.driverName, r.carName].filter(Boolean).join(' · '))}<small>${esc([r.eventName, r.current ? r.days ? `stands ${L.plural(r.days, 'day')}` : 'new' : `stood ${r.days ? L.plural(r.days, 'day') : 'less than a day'}`, r.byUs ? '−' + (r.byUs / 1e6).toFixed(2) : 'the first', lengths || !r.lapM ? lapText(r.lapM) : '', r.provisional ? 'not final yet' : ''].filter(Boolean).join(' · '))}</small></button></span>${r.current ? '<span class="lib-recb">Record</span>' : ''}</li>`; // prettier-ignore
    const lengths = new Set(list.map(r => r.lapM)).size > 1 || !rec; // (the stage was made longer or shorter: every record says its length)
    const say =
      tn && rec
        ? tn.runId === rec.runId && tn.eventId === rec.eventId
        ? `Tonight's best is the record: <b>${L.time(tn.us)}</b> ${esc(who?.driverName)}.`
        : `Tonight's best${cls ? ` in ${esc(cls.name)}` : ''}: <b>${L.time(tn.us)}</b> ${esc(who?.driverName)}, ${L.gap(tn.us! - rec.us)} to the record.` // prettier-ignore
        : '';
    const beaten = list.filter(r => r.byUs !== null).length;
    return `<section class="lib-box lib-sbox lib-hisbox" id="lib-his"><header>${L.number(at)}<h4>${esc(C.stageName(b, a, v.stageId))} · ${esc(cls?.name || 'overall')}</h4>${L.badge(cls)}<span class="lib-r">${beaten > 0 ? `Beaten ${beaten === 1 ? 'once' : beaten + ' times'}` : ''}</span></header>${v.variant === a.now(v.stageId) ? '' : `<p class="lib-dim lib-pad">${esc(L.variantText(v.variant))}: not how this stage is driven now.</p>`}${rec ? '' : '<p class="lib-dim lib-pad">The length of this stage has changed. These records were driven on the length before; the next accepted run is the first record of the stage as it is now.</p>'}<ol class="lib-his">${list.map(line).join('')}</ol>${say ? `<p class="lib-quote">${say}</p>` : ''}</section>`; // prettier-ignore
  }
  // the best of every driver and car on the stage of the open cell
  function bestsHtml(b: Book, a: Around, v: NonNullable<View['at']>, practice: boolean): string {
    const list = b.bests({ stageId: v.stageId, practice }).filter(x => x.variant === v.variant).slice(0, 8), // prettier-ignore
      rec = practice ? list[0] : b.record(v.stageId, v.variant);
    return `<section class="lib-box lib-sbox"><header><h4>Best per car · ${esc(C.stageName(b, a, v.stageId))}</h4></header><div class="lib-scroll"><table class="lib-t"><thead><tr><th>Car</th><th class="lib-n">Best</th><th class="lib-n">${practice ? 'To the best' : 'To record'}</th></tr></thead><tbody>${list.map(x => `<tr><td><button type="button" class="lib-link" data-stats="cars" data-id="${esc(x.carId)}">${esc(x.carName)}<small>${esc(x.driverName)}</small></button></td><td class="lib-n best">${L.time(x.us)}</td><td class="lib-n${rec && x.us <= rec.us ? ' gold' : ''}">${!rec ? '–' : x.us <= rec.us ? (practice ? 'best' : 'record') : L.gap(x.us - rec.us)}</td></tr>`).join('') || '<tr><td colspan="3" class="lib-dim">No time on this length yet.</td></tr>'}</tbody></table></div></section>`; // prettier-ignore
  }
  function page(b: Book, a: Around, view: View, cars: readonly Any[], said = ''): string {
    const { classes, rows } = matrix(b, a, view, cars),
      stages = new Set([...a.stages.map(s => s.id), ...b.records.map(r => r.stageId)]).size,
      chip = (id: View['only'], t: string, n: number) => `<button type="button" class="gx-chip${view.only === id ? ' on' : ''}" data-only="${id}" aria-pressed="${view.only === id}">${t} <small>${n}</small></button>`; // prettier-ignore
    const table = rows.some(r => r.all || r.before.length)
      ? `<div class="lib-box lib-scroll"><table class="lib-rbm"><thead><tr><th>Stage</th>${classes.map(c => `<th>${L.badge(c)}</th>`).join('')}<th>Overall</th></tr></thead><tbody>${rows
          .map(r => {
            const at = C.tonightAt(b, r.stageId),
              s = a.stages.find(x => x.id === r.stageId);
            return `<tr><th scope="row"><button type="button" class="lib-rbs" data-stats="tracks" data-id="${esc(r.stageId)}" style="--sc:${at ? L.colourOf(at) : 'var(--line)'}">${L.number(at, 'sm')}<span><b>${esc(r.name)}</b><small>${esc(r.now && s?.line ? s.line : L.variantText(r.variant))}${s ? '' : ' · deleted'}</small></span></button></th>${r.cells.map((c, i) => cellHtml(r, c, view, false, classes[i].name, classes[i].id)).join('')}${cellHtml(r, r.all, view, true, 'overall')}</tr>`; // prettier-ignore
          })
          .join('')}</tbody></table></div>`
      : L.empty('star', view.q || view.only === 'tonight' ? 'Nothing found' : view.practice ? 'No practice times yet' : 'No records yet', view.q || view.only === 'tonight' ? 'Look at all stages, or try another name.' : 'The first accepted run on a stage is its first record.'); // prettier-ignore
    const at = view.at && rows.some(r => r.stageId === view.at!.stageId && r.variant === view.at!.variant) ? view.at : null;
    return `<div class="rh lib"><div class="lib-strip"><label class="lib-find">${ico('search', 15)}<input type="search" data-find placeholder="Search a driver or car" value="${esc(view.q)}" aria-label="Search a driver, a car or a stage"></label>${chip('all', 'All stages', stages)}${b.tonight ? chip('tonight', 'Tonight’s', b.tonight.stages.length) : ''}<span class="lib-r">${L.seg('context', [['event', 'Rallies'], ['practice', 'Practice']], view.practice ? 'practice' : 'event', 'Records of')}<button type="button" class="btn sm ghost" data-do="csv">Export CSV</button><button type="button" class="btn sm ghost" data-do="pdf">Export PDF</button></span></div><p class="lib-said" role="status">${esc(said)}</p>${view.practice ? '<p class="lib-dim">Practice times are kept apart: they never become a record of the club. A car counts in the class it has now.</p>' : ''}${table}${at ? `<div class="lib-two wide">${view.practice ? '' : historyHtml(b, a, at, classes)}${bestsHtml(b, a, at, view.practice)}</div>` : ''}</div>`; // prettier-ignore
  }

  // ---- outside the app ----
  type CsvRow = Parameters<typeof ResultsShareLib.csv>[0][number];
  const iso = (wall: number) => {
    const d = new Date(wall);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  /** every record with its history (practice: the best per class); times in seconds */
  function csvRows(b: Book, a: Around, view: View, cars: readonly Any[] = []): CsvRow[] {
    const { classes, rows } = matrix(b, a, view, cars),
      out: CsvRow[] = [['stage', 'type', 'class', 'time', 'driver', 'car', 'date', 'rally', 'record', 'days', 'final', 'lap m']],
      name = (id: string) => (id ? classes.find(c => c.id === id)?.name || '' : 'Overall');
    for (const r of rows)
      for (const id of [...classes.map(c => c.id), ''])
        if (view.practice) {
          const c = id ? r.cells[classes.findIndex(x => x.id === id)] : r.all;
          if (c) out.push([r.name, L.variantText(r.variant), name(id), { us: c.us, dp: 3 }, c.driverName, c.carName, iso(c.wall), '', 'practice', '', '', '']); // prettier-ignore
        } else for (const h of b.history(r.stageId, r.variant, id)) out.push([r.name, L.variantText(r.variant), name(id), { us: h.us, dp: 3 }, h.driverName, h.carName, iso(h.wall), h.eventName, h.current ? 'now' : 'before', h.days, h.provisional ? 'no' : 'yes', h.lapM ?? '']); // prettier-ignore
    return out;
  }
  const csv = (rows: CsvRow[], style: 'comma' | 'semicolon') => Sh.csv(rows, style);
  /** the Record Book on paper (A4, on its side); names are escaped, the fonts are put in by main.ts */
  function paper(b: Book, a: Around, view: View, cars: readonly Any[] = []): string {
    const { classes, rows } = matrix(b, a, view, cars),
      cell = (c: Cell | null, all: boolean) => (c ? `<td class="${c.best || all ? 'g' : ''}"><b>${L.time(c.us)}</b><small>${esc(c.driverName)}<br>${esc(c.carName)} · ${esc(L.day(c.wall, true))}${c.provisional ? ' · not final' : ''}</small></td>` : '<td>–</td>'), // prettier-ignore
      title = view.practice ? 'Practice bests' : 'Record Book';
    return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${title}</title><style>/*SF-PDF-FONTS*/
@page{size:A4 landscape;margin:12mm 12mm 14mm;@bottom-right{content:"SlotForge Rally · page " counter(page) " of " counter(pages);font:7pt "Segoe UI",sans-serif;color:#59616c}}
html,body{margin:0;-webkit-print-color-adjust:exact;print-color-adjust:exact;font:9pt/1.35 "Segoe UI",sans-serif;color:#1d2229}
h1{margin:0;font:italic 700 24pt/1 "SF Barlow Condensed",sans-serif;text-transform:uppercase}p{margin:1mm 0 5mm;color:#59616c}
table{width:100%;border-collapse:collapse}th,td{padding:2mm 2.5mm;border-bottom:.25mm solid #d8dce2;text-align:left;vertical-align:top}thead{display:table-header-group}thead th{border-bottom:.5mm solid #1d2229;font-size:8pt}tr{break-inside:avoid}
td b{font:700 12pt "SF Roboto Mono",monospace}td.g b{color:#8a5a00}small{display:block;font-size:7.5pt;color:#59616c}</style></head><body><h1>${title}</h1><p>${esc(L.day(b.now, true))} · the fastest accepted run per stage and class${view.practice ? ' in practice' : ', from the rallies of the club'}</p><table><thead><tr><th>Stage</th>${classes.map(c => `<th>${esc(c.name)}</th>`).join('')}<th>Overall</th></tr></thead><tbody>${rows.filter(r => r.all).map(r => `<tr><td>${esc(r.name)}<small>${esc(L.variantText(r.variant))}</small></td>${r.cells.map(c => cell(c, false)).join('')}${cell(r.all, true)}</tr>`).join('')}</tbody></table></body></html>`; // prettier-ignore
  }

  // ---- the archive of rally results ----
  function archive(b: Book, a: Around, q: string): string {
    const list = [...b.digests]
      .sort((x, y) => (x.event.date < y.event.date ? 1 : -1))
      .filter(d => {
        const mine = b.entries.filter(e => e.eventId === d.event.id);
        return !q.trim() || hit(q, d.event.name, d.event.date, ...mine.flatMap(e => [e.driverName, e.carName]));
      });
    const rows = list.map(d => {
      const mine = b.entries.filter(e => e.eventId === d.event.id),
        first = mine.find(e => e.pos === 1),
        winners = d.event.classes.flatMap(c => {
          const w = mine.find(e => e.classId === c.id && e.classPos === 1);
          return w ? [`${L.badge(a.classes.find(x => x.id === c.id) || c)} ${esc(w.driverName)}`] : [];
        });
      return `<tr><td><button type="button" class="lib-link" data-event="${esc(d.event.id)}">${esc(d.event.name)}<small>${esc(T.day(d.event.date, true))}</small></button></td><td><span class="lib-ready${d.final ? '' : ' off'}">${d.final ? 'Final' : d.event.state === 'provisional' ? 'Provisional' : d.event.state === 'running' ? 'Running' : 'Not final'}</span></td><td class="lib-n">${d.event.entries.length}</td><td class="lib-n">${d.event.stages.length}</td><td>${first ? `${d.final ? '<b>' : ''}${esc(first.driverName)}${d.final ? '</b>' : ''}<small>${esc(first.carName)}${d.final ? '' : ' leads'}</small>` : '–'}</td><td class="lib-n">${first ? U.fmtTotal(first.totalUs) : '–'}</td><td class="lib-winners">${d.final ? winners.join('<br>') : '–'}</td></tr>`; // prettier-ignore
    });
    const table = rows.length
      ? `<div class="lib-box lib-scroll"><table class="lib-t lib-big-t"><thead><tr><th>Rally</th><th>Result</th><th class="lib-n">Entries</th><th class="lib-n">Stages</th><th>Winner</th><th class="lib-n">Total</th><th>Class winners</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>`
      : L.empty('flag', q ? 'Nothing found' : 'No rally results yet', q ? 'Try another name, or a driver who was there.' : 'Every rally that is driven comes here, with its times, corrections and exports.'); // prettier-ignore
    const others = [...b.unreal]
        .filter(r => !q.trim() || hit(q, r.name, r.date, r.summary?.leader?.driverName || ''))
        .sort((x, y) => (x.date < y.date ? 1 : -1)),
      unreal = others.length
        ? `<h3>With imaginary cars</h3><p class="muted">These count for no championship, record, personal best or statistic.</p><div class="lib-box lib-scroll"><table class="lib-t lib-big-t"><thead><tr><th>Rally</th><th>Result</th><th class="lib-n">Runs</th><th>First</th></tr></thead><tbody>${others.map(r => `<tr><td><button type="button" class="lib-link" data-event="${esc(r.eventId)}">${esc(r.name)}<small>${esc(T.day(r.date, true))}</small></button></td><td><span class="lib-ready off">Does not count</span></td><td class="lib-n">${r.summary?.runsDone || 0}</td><td>${esc(r.summary?.leader?.driverName || '–')}</td></tr>`).join('')}</tbody></table></div>` // prettier-ignore
        : '';
    return `<div class="rh lib">${L.note('flag', 'Every rally of the club, with its result.', 'Open one for its standings, the stage matrix, the audit trail, and the PDF, CSV and pictures to share. Demo rallies are not here: open those from Hall Control.')}<div class="lib-strip"><label class="lib-find">${ico('search', 15)}<input type="search" data-find placeholder="Find a rally, a driver or a car" value="${esc(q)}" aria-label="Find a rally"></label></div>${table}${unreal}</div>`; // prettier-ignore
  }

  // ---- the championship standings ----
  function tablesOf(c: ReturnType<Book['championship']>, classes: readonly Any[]): { id: string; name: string; season: SF.RallySeason }[] {
    const t = c.tables,
      name = (id: string) => String(classes.find(x => x.id === id)?.name || c.cfg.entries.classes.find(x => x.id === id)?.name || 'Class');
    return [
      ...(t.drivers ? [{ id: 'drivers', name: 'Drivers', season: t.drivers }] : []),
      ...(t.classes ? Object.entries(t.classes).map(([id, season]) => ({ id: 'class:' + id, name: name(id), season })) : []),
      ...(t.juniors?.rows.length ? [{ id: 'juniors', name: 'Juniors', season: t.juniors }] : []),
      ...(t.teams ? [{ id: 'teams', name: 'Teams', season: t.teams }] : [])
    ];
  }
  function standings(
    b: Book,
    o: {
      champs: readonly Any[];
      rulebooks: readonly Any[];
      drivers: readonly Any[];
      teams: readonly Any[];
      classes: readonly Any[];
      id: string;
      table: string;
    }
  ): string {
    // prettier-ignore
    const rec = o.champs.find(c => c.id === o.id) || o.champs[0];
    if (!rec) return `<div class="rh lib">${L.empty('championship', 'No championship yet', 'Make one in Rally Setup, with a round for each rally.', '<button type="button" class="btn primary" data-do="champs">Open Championships</button>')}</div>`; // prettier-ignore
    const c = b.championship(rec, o.rulebooks),
      tables = tablesOf(c, o.classes),
      t = tables.find(x => x.id === o.table) || tables[0],
      who = (id: string) => String((t?.id === 'teams' ? c.champ.teams?.find(x => x.id === id)?.name || o.teams.find(x => x.id === id)?.name : o.drivers.find(x => x.id === id)?.name || b.entries.find(e => e.driverId === id)?.driverName) || 'Somebody who is gone'); // prettier-ignore
    const best = c.cfg.champ.bestN;
    const body = !t?.season.rows.length
      ? L.empty('championship', 'No points yet', 'The table fills when the first round has a result.')
      : `<div class="lib-box lib-scroll"><table class="lib-t lib-big-t lib-season"><thead><tr><th></th><th>${t.id === 'teams' ? 'Team' : 'Driver'}</th>${t.season.cols.map(x => `<th class="lib-n" title="${esc(x.name)}">R${x.n}</th>`).join('')}<th class="lib-n">Points</th><th class="lib-n">Gap</th></tr></thead><tbody>${t.season.rows.map(r => `<tr><td class="lib-n">${r.pos}</td><td>${t.id === 'teams' ? `<b>${esc(who(r.id))}</b>` : `<button type="button" class="lib-link" data-stats="drivers" data-id="${esc(r.id)}">${esc(who(r.id))}</button>`}</td>${r.cells.map(x => `<td class="lib-n${x.dropped ? ' drop' : ''}${x.provisional ? ' prov' : ''}"${x.dropped ? ' title="Does not count: not among the best rounds"' : x.provisional ? ' title="This round is not final yet"' : ''}>${x.state === 'score' ? x.pts : x.state === 'na' ? '–' : ''}</td>`).join('')}<td class="lib-n"><b class="${r.pos === 1 ? 'gold' : ''}">${r.total}</b></td><td class="lib-n">${r.gap ? '−' + Math.abs(r.gap) : '–'}</td></tr>`).join('')}</tbody></table></div>`; // prettier-ignore
    const rounds = `<ol class="lib-rounds">${c.champ.rounds.map(r => { const d = b.digests.find(x => x.event.id === r.eventId), has = c.rounds.find(x => x.n === r.n); return `<li class="${has ? (has.provisional ? 'prov' : 'done') : ''}">${d ? `<button type="button" class="lib-link" data-event="${esc(r.eventId)}">` : '<span>'}<b>R${r.n} · ${esc(r.name || 'Round ' + r.n)}</b><small>${esc([r.date ? T.day(r.date, true) : '', has ? (has.provisional ? 'not final yet' : 'counts') : 'to come'].filter(Boolean).join(' · '))}</small>${d ? '</button>' : '</span>'}</li>`; }).join('')}</ol>`; // prettier-ignore
    return `<div class="rh lib"><div class="lib-strip">${o.champs.length > 1 ? `<select data-champ aria-label="Championship">${o.champs.map(x => `<option value="${esc(x.id)}"${x.id === rec.id ? ' selected' : ''}>${esc(x.name || 'Championship')}</option>`).join('')}</select>` : `<b class="lib-champ">${esc(rec.name || 'Championship')}</b>`}${tables.length > 1 ? L.seg('table', tables.map((x): [string, string] => [x.id, x.name]), t?.id || '', 'Table') : ''}<span class="lib-r"><button type="button" class="btn sm ghost" data-do="champs">Set up</button></span></div>${rounds}${body}<p class="lib-dim">${best ? `The best ${best} of ${c.champ.rounds.length} rounds count; a round that does not count is struck through. ` : ''}${c.rounds.some(r => r.provisional) ? 'A round that is not final yet is shown, and counts when its result is published.' : ''}</p></div>`; // prettier-ignore
  }

  const api = { matrix, page, csvRows, csv, paper, archive, standings, tablesOf };
  root.LibraryRecords = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var LibraryRecords: typeof LibraryRecordsLib;
