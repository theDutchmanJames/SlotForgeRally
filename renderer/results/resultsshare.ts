// The results of a rally outside the app (SlotForge Rally): CSV for a spreadsheet (the stage matrix, every run, the championship), a table to paste in a
// forum or a message, and the picture to post (1080 x 1350). Everything reads the book (resultsbook.ts); every one carries the event's name and
// Provisional or Final. Text only: main.ts writes the files.
const ResultsShareLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const T: typeof HallTextLib = node ? require!('../hall/halltext.js') : root.HallText;
  const P: typeof ResultsPagesLib = node ? require!('./resultspages.js') : root.ResultsPages;
  type Book = ReturnType<typeof ResultsBookLib.make>;
  const { esc } = T;

  // ---- CSV ----
  /** 'comma': 41.86, 42.31 (English spreadsheets); 'semicolon': 41,86; 42,31 (most of Europe) */
  type Style = 'comma' | 'semicolon';
  interface Num {
    us: number | null;
    dp: number;
    /** as a clock time: 3:08.12 */
    clock?: string;
  }
  type Cell = string | number | null | undefined | Num;
  const num = (b: Book, us: number | null | undefined): Num => ({ us: us ?? null, dp: b.how.dp ?? 2 });
  // Text somebody typed (a name, a car, a reason) must never start a formula in a spreadsheet: = + - @ (also full width, also after spaces or a tab) get
  // an apostrophe in front. Line breaks and other control characters become a space.
  function safe(text: unknown): string {
    // eslint-disable-next-line no-control-regex
    const t = String(text ?? '').replace(/[\u0000-\u001f\u007f\u0085\u2028\u2029]+/g, ' ');
    return /^[\s"']*[=+\-@\uff1d\uff0b\uff0d\uff20\u2212]/.test(t) ? "'" + t : t;
  }
  function csv(rows: readonly Cell[][], style: Style): string {
    const sep = style === 'comma' ? ',' : ';',
      point = (s: string) => (style === 'comma' ? s : s.replace('.', ','));
    const cell = (v: Cell): string => {
      if (v === null || v === undefined) return '';
      if (typeof v === 'number') return point(String(v));
      if (typeof v === 'object') return v.us === null ? '' : point(v.clock ?? (v.us / 1e6).toFixed(v.dp));
      const t = safe(v);
      return /[",;\t]/.test(t) || t !== t.trim() ? `"${t.replace(/"/g, '""')}"` : t;
    };
    // (the mark in front says UTF-8, or Excel reads Škoda wrong)
    return '\ufeff' + rows.map(r => r.map(cell).join(sep)).join('\r\n') + '\r\n';
  }
  const markWords = (c: Pick<SF.RallyMatrixCell, 'marks' | 'status'>) => [c.status === 'MT' ? 'MT' : '', c.marks.M ? 'M' : '', c.marks.R ? 'R' : '', c.marks.edited ? 'E' : ''].filter(Boolean).join('+'); // prettier-ignore

  // the stage matrix, a row per car: the times as numbers, so a spreadsheet can add them up; what a time is (MT, M, R) is in its own column
  function matrixRows(b: Book): Cell[][] {
    const m = b.matrix(),
      status = b.isFinal ? 'final' : 'provisional';
    return [
      ['pos', 'no', 'driver', 'car', 'class', 'group', ...m.columns.map(c => 's' + c.stage), 'stages', 'total', 'total_s', 'gap_s', 'class_pos', 'marks', 'tie', 'status'], // prettier-ignore
      ...m.rows.map((r): Cell[] => {
        const e = b.entry(r.entryId);
        return [
          r.label,
          r.no,
          b.name(r.entryId),
          e?.carName || '',
          b.classOf(r.classId)?.name || '',
          r.groupId || '',
          ...r.cells.map((c): Cell => (c.us !== null ? num(b, c.us) : c.status || '')),
          r.done,
          r.totalUs ? { ...num(b, r.totalUs), clock: b.total(r.totalUs) } : '',
          r.totalUs ? num(b, r.totalUs) : '',
          r.pos !== null && r.progress === null ? num(b, r.gapUs) : '',
          r.block ? '' : r.classPos,
          r.cells.filter(c => markWords(c)).map(c => `S${c.stage}:${markWords(c)}`).join(' '), // prettier-ignore
          r.tie ? b.tieText(r) : '',
          status
        ];
      })
    ];
  }
  // every run, a row each: splits, the measured time, penalties and effects apart
  function runRows(b: Book): Cell[][] {
    const stages = b.event.stages.map(s => ({ s, rows: b.stageRows(s.stage) })),
      splits = Math.max(0, ...stages.flatMap(x => x.rows.map(r => r.splits.length)));
    return [
      ['stage', 'stage_name', 'pos', 'no', 'driver', 'car', 'class', ...Array.from({ length: splits }, (_, i) => `split${i + 1}`), 'measured', 'penalties', 'effects', 'stage_time', 'gap', 'class_pos', 'result', 'marks', 'note', 'time_of_day', 'status'], // prettier-ignore
      ...stages.flatMap(({ s, rows }) =>
        rows.map((r): Cell[] => {
          const e = b.entry(r.entryId),
            pen = (r.result.penalties || []).filter(p => !p.removed && p.counted !== false).reduce((n, p) => n + p.us, 0),
            fx = b.effectsOf(r.result).counted.reduce((n, x) => n + x.us, 0);
          return [s.stage, s.name, r.pos, r.no, b.name(r.entryId), e?.carName || '', b.classOf(r.classId)?.name || '', ...Array.from({ length: splits }, (_, i): Cell => (r.splits[i] ? num(b, r.splits[i].us) : '')), num(b, r.measuredUs), num(b, pen), num(b, fx), num(b, r.us), num(b, r.gapUs), r.classPos, r.status, markWords(r), b.noteOf(r), T.hm(r.result.wall).replace('–', ''), b.isFinal ? 'final' : 'provisional']; // prettier-ignore
        })
      )
    ];
  }
  function champRows(b: Book, tableId = ''): Cell[][] {
    const c = b.champ(),
      t = c?.tables.find(x => x.id === tableId) || c?.tables[0];
    if (!c || !t) return [];
    const plug = c.round.scores.some(s => s.rules?.length); // (a column more, only when a plugin or the Director gave points)
    return [
      [
        'pos',
        t.id === 'teams' ? 'team' : 'driver',
        ...t.season.cols.map(x => 'r' + x.n),
        'points',
        'gap',
        'dropped',
        ...(c.open.length ? ['not_final'] : []), // (rounds of which the points are here and not in the total)
        ...(plug
          ? [c.round.scores.every(s => (s.rules || []).every(x => x.id.startsWith('plugin-points:'))) ? 'plugin_points' : 'extra_points']
          : []),
        'status'
      ],
      ...t.season.rows.map((r): Cell[] => [r.pos, c.name(r.id), ...r.cells.map((x): Cell => (x.state === 'score' ? x.pts : '')), r.total, r.gap, r.cells.filter(x => x.dropped).map(x => 'R' + x.n).join(' '), ...(c.open.length ? [r.cells.filter(x => x.provisional && x.state === 'score').map(x => 'R' + x.n).join(' ')] : []), ...(plug ? [t.id === 'teams' ? '' : c.round.scores.filter(s => s.driverId === r.id && (!c.cfg.champ.perClass || t.id === 'overall' || s.classId === t.id)).flatMap(s => s.rules || []).map(x => `${x.label} ${x.pts > 0 ? '+' : ''}${x.pts}${x.removed ? ' removed' : ''}`).join(' · ')] : []), b.isFinal ? 'final' : `round ${c.n} provisional`]) // prettier-ignore
    ];
  }

  // ---- what is shared: all cars, a class, the stage winners, or the time card of a car ----
  interface Subject {
    id: string;
    title: string;
    /** the line beside the name of the event */
    of: string;
    colour: string;
    rows: { pos: string; no: string; name: string; sub: string; value: string }[];
    foot: string;
  }
  // subject: 'overall', 'class:<id>', 'stages', 'car:<entryId>', 'champ:<table>' (the championship after this round)
  function subject(b: Book, id: string): Subject {
    const wins = (entryId: string) => (b.stageWins().find(w => w.entryId === entryId)?.stages || []).map(s => 'S' + s);
    const table = id.startsWith('champ:') ? b.champ()?.tables.find(t => t.id === id.slice(6)) : null;
    if (table) {
      const c = b.champ()!;
      return {
        id,
        title: c.champ.name,
        of: `${table.id === 'overall' ? 'Championship' : table.label} · after round ${c.n} of ${c.champ.rounds.length}`,
        colour: P.colour(b.classOf(table.id)?.colour || '#f2b705'),
        rows: table.season.rows.map(r => ({ pos: String(r.pos), no: '', name: c.name(r.id), sub: r.cells.flatMap((x, i) => (x.state === 'score' ? [`R${table.season.cols[i].n} ${x.pts}${x.dropped ? ' (dropped)' : x.provisional ? ' (not final)' : ''}`] : [])).join(' · '), value: `${r.total} pt` })), // prettier-ignore
        foot: c.openText
      };
    }
    if (id === 'stages')
      return {
        id,
        title: 'Stage winners',
        of: 'Stage winners',
        colour: '#b57aff',
        rows: b.winners().map(x => ({ pos: String(x.stage), no: x.overall ? String(b.entry(x.overall.entryIds[0])?.no) : '', name: x.overall ? x.overall.entryIds.map(b.name).join(', ') : '–', sub: b.stageOf(x.stage).name, value: x.overall ? b.time(x.overall.us) : '–' })), // prettier-ignore
        foot: ''
      };
    if (id.startsWith('car:')) {
      const e = b.entry(id.slice(4)),
        row = b.matrix().rows.find(r => r.entryId === e?.entryId);
      if (e && row)
        return {
          id,
          title: T.nameOf(e),
          of: `Time card · car ${e.no}`,
          colour: P.colour(b.classOf(e.classId)?.colour),
          rows: row.cells.map(c => ({ pos: String(c.stage), no: '', name: b.stageOf(c.stage).name, sub: [c.pos ? `P${c.pos} on the stage` : '', c.classPos ? `P${c.classPos} in ${b.classOf(e.classId)?.name}` : '', markWords(c).replaceAll('+', ' ')].filter(Boolean).join(' · '), value: c.status === null ? '–' : c.shown })), // prettier-ignore
          foot: [e.carName, `total ${b.total(row.soFarUs)}`, row.pos !== null ? `P${row.label} overall` : '', row.classPos !== null && !row.block ? `P${row.classPos} in class` : ''].filter(Boolean).join(' · ') // prettier-ignore
        };
    }
    const c = id.startsWith('class:') ? b.classOf(id.slice(6)) : null,
      list = b.standings(c ? { classId: c.id } : undefined).rows,
      winners = b.stageWins().filter(w => list.some(r => r.entryId === w.entryId));
    return {
      id: c ? id : 'overall',
      title: c ? 'Class result' : 'Rally result',
      of: c ? c.name : 'Overall',
      colour: c ? P.colour(c.colour) : '#e5484d',
      rows: list.map(r => ({
        pos: r.label || '–',
        no: String(r.no),
        name: b.name(r.entryId),
        sub: b.entry(r.entryId)?.carName || '',
        value: !r.done ? '–' : r.pos === 1 || r.pos === null || r.progress !== null ? b.total(r.totalUs) : b.gap(r.gapUs)
      })),
      foot: [b.notYet, winners.length ? `Stage wins: ${winners.map(w => `${b.name(w.entryId)} ${wins(w.entryId).join(', ')}`).join(' · ')}` : ''].filter(Boolean).join(' ') // prettier-ignore
    };
  }

  // the table as plain text, in columns; bb: as a post for a forum (a bold title and a code block, which keeps the columns)
  function text(b: Book, id: string, bb = false): string {
    // (a name cannot close the block or start a tag)
    // eslint-disable-next-line no-control-regex
    const plain = (t: string) => { const x = t.replace(/[\u0000-\u001f\u2028\u2029]+/g, ' '); return bb ? x.replaceAll('[', '(').replaceAll(']', ')') : x; }, // prettier-ignore
      s = subject(b, id),
      rows = s.rows.map(r => [r.pos.length < 3 ? r.pos + '.' : r.pos, r.no, r.name, r.sub, r.value].map(plain)),
      wide = [0, 1, 2, 3, 4].map(i => Math.max(0, ...rows.map(r => r[i].length))),
      line = (r: string[]) => [r[0].padEnd(wide[0]), ...(wide[1] ? [r[1].padStart(wide[1])] : []), r[2].padEnd(wide[2]), r[3].padEnd(wide[3]), r[4].padStart(wide[4])].join('  '), // prettier-ignore
      head = plain(`${b.event.name} · ${s.of} · ${b.isFinal ? 'FINAL' : 'PROVISIONAL'}`),
      body = [...rows.map(line), ...(s.foot ? [plain(s.foot)] : [])].join('\n');
    return bb ? `[b]${head}[/b]\n[code]\n${body}\n[/code]` : `${head}\n${body}`;
  }

  // ---- the picture ----
  // DATA §10, option A: the bars and letters in the colour of the text, the chevron always red
  const WORDMARK = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 392 90.34" role="img" aria-label="SlotForge Rally"><g transform="translate(-22.42 -16.83)"><path fill="currentColor" d="M82.38,30.71H24.52q-2.1,0-2.1,2.25V37.1a1.87,1.87,0,0,0,2.1,2.13H82.38a1.88,1.88,0,0,0,2.11-2.13V33C84.49,31.46,83.78,30.71,82.38,30.71Z"/><path fill="currentColor" d="M82.38,18.84H24.52c-1.4,0-2.1.74-2.1,2.24v4.14a1.87,1.87,0,0,0,2.1,2.13H82.38a1.88,1.88,0,0,0,2.11-2.13V21.08C84.49,19.58,83.78,18.84,82.38,18.84Z"/></g><path fill="#e5484d" d="M14 27h21l23 31-23 31H14l23-31z"/><text x="74" y="88.4" font-size="124" font-family="'SF Barlow','SF Barlow Condensed',sans-serif" font-style="normal" font-weight="700" fill="currentColor" stroke="currentColor" stroke-width="3.2" stroke-linejoin="round" textLength="316" lengthAdjust="spacingAndGlyphs">RALLY</text></svg>`;
  const CARD_CSS = `*{box-sizing:border-box;margin:0;padding:0}
.card{position:relative;width:1080px;height:1350px;overflow:hidden;display:flex;flex-direction:column;padding:64px 72px 52px;background:linear-gradient(165deg,#1f242c,#12151a 55%,#0b0d10);color:#f2f2f2;font-family:'SF Barlow','SF Barlow Condensed',sans-serif}
.chq{position:absolute;left:0;right:0;top:0;height:28px;background:conic-gradient(#f2f2f2 25%,#14171c 0 50%,#f2f2f2 0 75%,#14171c 0) 0 0/28px 28px;opacity:.85}
.k{margin-top:12px;font:700 27px/1.3 'SF Barlow','SF Barlow Condensed',sans-serif;letter-spacing:.12em;text-transform:uppercase;color:#aeb9c9}
.k i{font-style:normal;color:#f2b705}.k i.fin{color:#3ecf8e}
h1{margin:14px 0 18px;font:italic 700 112px/.95 'SF Barlow','SF Barlow Condensed',sans-serif;text-transform:uppercase;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;padding-right:8px}
.of{align-self:flex-start;max-width:100%;padding:6px 20px;border-radius:9px;background:var(--c);color:#0d1216;font:700 32px/1.25 'SF Barlow','SF Barlow Condensed',sans-serif;letter-spacing:.08em;text-transform:uppercase;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.list{margin-top:26px;flex:1;min-height:0}
.r{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:28px;align-items:center;height:var(--h);border-top:2px solid rgba(255,255,255,.14)}
.p{display:grid;place-items:center;min-width:calc(var(--h)*.6);height:calc(var(--h)*.6);padding:0 10px;border-radius:12px;background:rgba(255,255,255,.12);font:italic 700 calc(var(--h)*.4)/1 'SF Barlow','SF Barlow Condensed',sans-serif}
.p1{background:#d4a400;color:#14171c}.p2{background:#c4ccd8;color:#14171c}.p3{background:#c07a3e;color:#14171c}
.n{min-width:0}.n b,.n small{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.n b{font:italic 700 calc(var(--h)*.36)/1.15 'SF Barlow','SF Barlow Condensed',sans-serif;text-transform:uppercase;padding-right:6px}
.n small{font:400 calc(var(--h)*.19)/1.35 'Segoe UI',system-ui,sans-serif;color:#aeb9c9}
.v{font:600 calc(var(--h)*.31)/1 'SF Mono','SF Roboto Mono',Consolas,monospace;font-variant-numeric:tabular-nums}
.more{padding-top:14px;border-top:2px solid rgba(255,255,255,.14);font:400 26px/1.4 'Segoe UI',system-ui,sans-serif;color:#aeb9c9}
.bt{display:flex;justify-content:space-between;align-items:flex-end;gap:30px;margin-top:24px;font:400 27px/1.3 'Segoe UI',system-ui,sans-serif;color:#aeb9c9}
.bt svg{height:46px;width:auto;flex:none;color:#f2f2f2}`;
  function card(b: Book, id: string): string {
    const s = subject(b, id),
      most = 8,
      rows = s.rows.slice(0, s.rows.length > most ? most : undefined),
      h = Math.max(82, Math.min(150, Math.floor((s.foot && id.startsWith('champ:') ? 725 : 790) / Math.max(rows.length, 3)))),
      place = !id.startsWith('car:') && id !== 'stages';
    const rest =
        s.rows.length > most
          ? `and ${T.plural(s.rows.length - most, id.startsWith('champ:') ? (id === 'champ:teams' ? 'more team' : 'more driver') : 'more car')}`
          : '',
      // (what is said about the points of a championship also stands under a long list)
      more = [rest, rest && !id.startsWith('champ:') ? '' : s.foot].filter(Boolean).join('. ');
    return `<div class="card" style="--c:${s.colour};--h:${h}px"><div class="chq"></div><div class="k">${esc(b.event.name)} · <i${b.isFinal ? ' class="fin"' : ''}>${b.isFinal ? 'Final' : 'Provisional'}</i></div><h1>${esc(s.title).replace(/(\d)–(?=\d)/g, '$1\u2060–\u2060')}</h1><span class="of">${esc(s.of)}</span><div class="list">${rows.map(r => `<div class="r"><span class="p${place && /^[123]$/.test(r.pos) ? ` p${r.pos}` : ''}">${esc(r.pos)}</span><div class="n"><b>${esc(r.name)}</b><small>${esc([r.sub, r.no && `car ${r.no}`].filter(Boolean).join(' · '))}</small></div><span class="v">${esc(r.value)}</span></div>`).join('')}${more ? `<div class="more">${esc(more)}</div>` : ''}</div><div class="bt"><span>${esc(T.day(b.event.date, true))} · ${T.plural(b.event.stages.length, 'stage')} · ${T.plural(b.cars, 'car')}</span>${WORDMARK}</div></div>`; // prettier-ignore
  }
  const cardPage = (b: Book, id: string) =>
    `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc(b.event.name)}</title><style>/*SF-PDF-FONTS*/\nhtml,body{width:1080px;height:1350px;overflow:hidden;background:#12151a}\n${CARD_CSS}</style></head><body>${card(b, id)}</body></html>`; // prettier-ignore

  const api = { safe, csv, matrixRows, runRows, champRows, markWords, subject, text, card, cardPage, CARD_CSS, WORDMARK };
  root.ResultsShare = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var ResultsShare: typeof ResultsShareLib;
