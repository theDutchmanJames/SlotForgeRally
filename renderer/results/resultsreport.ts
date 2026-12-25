// The rally on paper (SlotForge Rally): the rally report (overall, class winners, stage winners, side awards and championship on page one; then the classes,
// the stage matrix, every stage, the awards, the final check with the audit trail, and a card per driver), and time cards, filled in or blank, a card per
// car or a sheet per group and stage. Pure HTML for the PDF printer of main.ts, which allows no script and no file from outside. Every name is escaped.
const ResultsReportLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const T: typeof HallTextLib = node ? require!('../hall/halltext.js') : root.HallText;
  const Audit: typeof AuditTrailLib = node ? require!('../hall/audittrail.js') : root.AuditTrail;
  const D: typeof StageDeskLib = node ? require!('../hall/stagedesk.js') : root.StageDesk;
  const Rot: typeof RallyRotationLib = node ? require!('../rally/rotation.js') : root.RallyRotation;
  const P: typeof ResultsPagesLib = node ? require!('./resultspages.js') : root.ResultsPages;
  const Sh: typeof ResultsShareLib = node ? require!('./resultsshare.js') : root.ResultsShare;
  const B: typeof ResultsBookLib = node ? require!('./resultsbook.js') : root.ResultsBook;
  type Book = ReturnType<typeof ResultsBookLib.make>;
  type Row = SF.RallyStandingRow;
  const { esc } = T;
  const HEAD = "'SF Barlow','SF Barlow Condensed','Bahnschrift',sans-serif",
    MONO = "'SF Mono','SF Roboto Mono',Consolas,monospace";
  // (mm and pt: the same rules draw the page on the screen, in a shadow root of 210 mm wide)
  const CSS = `.pg{font:8.2pt/1.35 "Segoe UI",system-ui,sans-serif;color:#1d2229;background:#fff}
.pg *{box-sizing:border-box}
.pg section{break-before:page}.pg section.first{break-before:auto}
.ah{display:flex;justify-content:space-between;align-items:flex-end;gap:8mm;padding-bottom:3mm;border-bottom:.6mm solid #1d2229}
.ah>div:last-child{text-align:right;flex:none;max-width:45%}
.ah svg{display:block;height:5.4mm;width:auto;color:#1d2229;margin-bottom:1.2mm}
.ah b{display:block;font:italic 700 20pt/1 ${HEAD};text-transform:uppercase;overflow-wrap:anywhere}
.ah span{color:#59616c}
.st{display:inline-block;margin-top:1.4mm;padding:.5mm 2.6mm;border:.5mm solid #17804f;border-radius:.8mm;color:#17804f!important;font:800 8pt/1.4 "Segoe UI",sans-serif;letter-spacing:.2em;text-transform:uppercase}
.st.pr{border-color:#9a6b00;color:#9a6b00!important}
h2{margin:5mm 0 1.6mm;font:italic 700 13pt/1.1 ${HEAD};text-transform:uppercase;break-after:avoid;display:flex;gap:2mm;align-items:baseline}
h2 small{font:400 8pt "Segoe UI",sans-serif;text-transform:none;color:#59616c}
table{width:100%;border-collapse:collapse}
thead{display:table-header-group}tr{break-inside:avoid}
th{padding:1mm 1.2mm;text-align:right;font:600 6.4pt "Segoe UI",sans-serif;letter-spacing:.09em;text-transform:uppercase;color:#59616c;border-bottom:.3mm solid #8c939c;white-space:nowrap}
td{padding:.85mm 1.2mm;text-align:right;border-bottom:.15mm solid #d9dce0;font-family:${MONO};font-size:7.6pt;white-space:nowrap;font-variant-numeric:tabular-nums}
th.l,td.l{text-align:left}td.l{font-family:"Segoe UI",sans-serif;font-size:8.2pt}
td.w{background:#f0e6ff;color:#5b21b6;font-weight:700}td.b{font-weight:700}td.mt{color:#b42318}td.d{color:#59616c}
td.wrap{white-space:normal}
td sup{font-size:5.6pt;color:#59616c;margin-left:.6mm;vertical-align:1mm;line-height:0}
td.cw{box-shadow:inset 0 -.5mm 0 var(--k)}
.k{display:inline-block;width:2mm;height:2mm;border-radius:50%;background:var(--k);margin-right:1.4mm}
.no{display:inline-block;min-width:6mm;margin-right:1mm;font:700 7.6pt ${MONO};text-align:right}
tr.blk td{background:#f1f2f4;color:#59616c;font:600 6.8pt "Segoe UI",sans-serif;letter-spacing:.07em;text-transform:uppercase;text-align:left}
.two{display:grid;grid-template-columns:1fr 1fr;gap:0 7mm}
.nt{margin-top:3mm;padding-top:1.6mm;border-top:.15mm solid #d9dce0;color:#59616c}
.tc{break-inside:avoid;margin-top:6mm;border:.3mm solid #8c939c;border-radius:1.6mm;padding:3.4mm 4mm}
.tc>header{display:flex;align-items:center;gap:3mm;margin-bottom:1.6mm}
.tc>header b{font:italic 700 15pt/1 ${HEAD};text-transform:uppercase}
.tc>header small{color:#59616c;font-size:8pt}
.tc>header .big{margin-left:auto;text-align:right;font:700 13pt/1.1 ${MONO}}.tc>header .big small{display:block;font:400 7.6pt "Segoe UI",sans-serif}
.plate{display:inline-grid;place-items:center;min-width:10mm;height:8mm;padding:0 1.6mm;border:.5mm solid #1d2229;border-radius:1mm;font:italic 700 15pt/1 ${HEAD}}
.cards{display:grid;grid-template-columns:1fr 1fr;gap:6mm}
.bc{break-inside:avoid;border:.35mm solid #1d2229;border-radius:1.6mm;padding:3mm 3.4mm;min-height:var(--ch,118mm);display:flex;flex-direction:column}
.bc h3{margin:0;font:italic 700 12pt/1.05 ${HEAD};text-transform:uppercase}
.bc .hd{display:flex;gap:2.4mm;align-items:center;padding-bottom:2mm;border-bottom:.35mm solid #1d2229}
.bc .hd small{display:block;color:#59616c;font-size:7.4pt}
.bc table{margin-top:1.4mm}.bc td{height:13.5mm;border:.2mm solid #8c939c}.bc th{border:0;font-size:5.8pt;padding:.6mm 1mm}
.bc td.l{width:31mm;border-left:0;font-size:7.6pt;white-space:normal;line-height:1.15}.bc td.l small{color:#59616c;display:block;font-size:6.4pt}
.bc .sg{margin-top:auto;padding-top:2.4mm;display:grid;grid-template-columns:1.2fr 1fr;gap:4mm;font-size:7pt;color:#59616c}.bc .sg span{border-top:.2mm solid #8c939c;padding-top:.8mm;margin-top:6mm}
.sheet td{height:9mm}.sheet td.x{border:.2mm solid #8c939c}
.mono td.w{background:#e6e6e6;color:#000}.mono .k{background:#fff;border:.3mm solid #444}.mono .st,.mono .st.pr{border-color:#1d2229;color:#1d2229!important}.mono td.mt{color:#000;font-style:italic}.mono td.cw{box-shadow:inset 0 -.5mm 0 #888}.mono svg path[fill="#e5484d"]{fill:#1d2229}`;
  // the page numbers and the name at the foot are margin boxes of the page itself
  const quoted = (s: string) => `"${s.replace(/[\u0000-\u001f<>"\\]/g, c => '\\' + c.charCodeAt(0).toString(16) + ' ')}"`; // eslint-disable-line no-control-regex
  const doc = (b: Book, title: string, body: string, mono = false, wide = false) =>
    `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc(b.event.name)} – ${esc(title)}</title><style>/*SF-PDF-FONTS*/
@page{size:A4${wide ? ' landscape' : ''};margin:12mm 12mm 14mm;@bottom-left{content:${quoted(`${b.event.name} · ${b.isFinal ? 'Final' : 'Provisional'}`)};font:7pt "Segoe UI",sans-serif;color:#59616c}@bottom-right{content:"SlotForge Rally · page " counter(page) " of " counter(pages);font:7pt "Segoe UI",sans-serif;color:#59616c}}
html,body{margin:0;padding:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}
${CSS}</style></head><body><div class="pg${mono ? ' mono' : ''}">${body}</div></body></html>`; // prettier-ignore

  // ---- pieces ----
  const kc = (b: Book, classId: string) => `style="--k:${P.colour(b.classOf(classId)?.colour)}"`;
  const dot = (b: Book, classId: string) => `<span class="k" ${kc(b, classId)}></span>`;
  const car = (b: Book, id: string, withCar = false) => {
    const e = b.entry(id);
    return e ? `${dot(b, e.classId)}<span class="no">${esc(e.no)}</span> ${esc(T.nameOf(e))}${withCar && e.carName ? ` <span style="color:#59616c">· ${esc(e.carName)}</span>` : ''}` : ''; // prettier-ignore
  };
  const stamp = (b: Book) => `<span class="st${b.isFinal ? '' : ' pr'}">${b.isFinal ? 'Final' : 'Provisional'}</span>`;
  const gap = (b: Book, r: Row) => (r.pos === null ? '–' : r.progress !== null ? r.progress : r.pos === 1 ? '–' : b.gap(r.gapUs));
  const front = (b: Book, r: Row) => (r.pos === null || r.gapFrontUs === null ? '–' : b.gap(r.gapFrontUs));
  // the gap columns the rulebook asks for (Gaps to), as on the Results page
  const gapHeads = (b: Book) => { const to = b.cfg.results.gapsTo; return [...(to === 'carInFront' ? [] : ['Gap']), ...(to === 'leader' ? [] : ['To front'])]; }; // prettier-ignore
  const gapTh = (b: Book) =>
    gapHeads(b)
      .map(h => `<th>${h}</th>`)
      .join('');
  const gapCells = (b: Book, r: Row) =>
    gapHeads(b)
      .map(h => `<td class="d">${h === 'Gap' ? gap(b, r) : front(b, r)}</td>`)
      .join('');
  const marks = (c: Pick<SF.RallyMatrixCell, 'marks' | 'status'>) => (Sh.markWords(c) ? ' ' + Sh.markWords(c).replaceAll('+', ' ') : '');
  function head(b: Book, right = '', stamped = true): string {
    const c = b.champ(),
      night =
        b.event.startWall !== null && b.event.provisionalAt !== null ? `${T.hm(b.event.startWall)}–${T.hm(b.event.provisionalAt)}` : '';
    return `<div class="ah"><div>${Sh.WORDMARK}<b>${esc(b.event.name)}</b><span>${[esc(T.day(b.event.date, true)), night, T.plural(b.event.stages.length, 'stage'), T.plural(b.cars, 'car'), T.plural(b.drivers, 'driver')].filter(Boolean).join(' · ')}</span></div><div>${right || (c ? `<span>Round ${c.n} of ${c.champ.rounds.length} · ${esc(c.champ.name)}</span>` : '')}${stamped ? `<br>${stamp(b)}` : ''}</div></div>`; // prettier-ignore
  }
  const blk = (b: Book, st: SF.RallyStandings, rows: readonly Row[], i: number, cols: number) => {
    const r = rows[i],
      x = r.block && (!i || rows[i - 1].block !== r.block) ? st.blocks.find(y => y.id === r.block) : null;
    return x ? `<tr class="blk"><td colspan="${cols}">${esc(b.blockText(x))}</td></tr>` : '';
  };
  // the cars with their stage times: page one, and with the places on the stage the matrix
  function times(b: Book, places: boolean): string {
    const m = b.matrix(),
      cols = 4 + gapHeads(b).length + m.columns.length;
    return `<table><thead><tr><th class="l">Pos</th><th class="l">Car · driver</th>${m.columns.map(c => `<th>S${c.stage}</th>`).join('')}${b.partial ? '<th>So far</th>' : ''}<th>Total</th>${gapTh(b)}</tr></thead><tbody>${m.rows.map((r, i) => `${blk(b, m.standings, m.rows, i, cols)}<tr><td class="l">${esc(r.label || '–')}</td><td class="l">${car(b, r.entryId)}</td>${r.cells.map(c => `<td class="${c.stageWin ? 'w' : places && c.classStageWin ? 'cw' : ''}${c.status && c.status !== 'ok' ? ' mt' : ''}" ${places ? kc(b, r.classId) : ''}>${c.status === null ? '–' : esc(c.shown + marks(c))}${places && c.pos ? `<sup>${c.pos}</sup>` : ''}</td>`).join('')}${b.partial ? `<td class="d">${b.total(r.soFarUs)}</td>` : ''}<td class="b">${r.done ? b.total(r.totalUs) : '–'}</td>${gapCells(b, r)}</tr>`).join('')}</tbody></table>`; // prettier-ignore
  }
  // 'Tie: A (1) and B (2) share the place, ahead of C (3) on the first stage time (43.66 vs 43.80)'
  const tieLine = (b: Book) =>
    b
      .ties()
      .map(t => {
        const who = (p: SF.RallyStandingRow[]) => p.map(r => `${esc(b.name(r.entryId))} (${r.no})`).join(' and '),
          at = (r: SF.RallyStandingRow, stage: number) => b.time(b.stageRows(stage).find(x => x.entryId === r.entryId)?.us),
          [first, ...rest] = t.parts;
        const steps = rest.map((p, i) => {
          const c = t.cuts[i];
          return `${i ? 'then' : 'ahead of'} ${who(p)}${p.length > 1 ? ' together' : ''} on the ${esc(B.TIE[c.rule])}${c.stage ? ` (${at(t.parts[i][0], c.stage)} vs ${at(p[0], c.stage)})` : ''}`;
        });
        return `Tie: ${who(first)}${first.length > 1 ? ` share the place${steps.length ? ',' : ''}` : ''}${steps.length ? ' ' + steps.join(', ') : ''}`;
      })
      .join(' · ');

  // page one: the night on one page
  function first(b: Book): string {
    const c = b.champ(),
      champ = c?.tables[0],
      aw = b.awardCards().filter(a => a.names),
      records = b.isFinal ? b.newRecords || [] : [];
    const winners = b.event.classes.map(k => ({ k, r: b.standings({ classId: k.id }).rows.find(r => r.pos === 1 && !r.block) })).filter(x => x.r); // prettier-ignore
    const small = [
      winners.length ? `<div><h2>Class winners</h2><table>${winners.map(({ k, r }) => `<tr><td class="l">${dot(b, k.id)}${esc(k.name)}</td><td class="l">${esc(b.name(r!.entryId))}</td><td>${b.total(r!.totalUs)}</td></tr>`).join('')}</table></div>` : '', // prettier-ignore
      `<div><h2>Stage winners</h2><table>${b.winners().map(x => `<tr><td class="l">S${x.stage} ${esc(b.stageOf(x.stage).name)}</td><td class="l">${x.overall ? x.overall.entryIds.map(id => esc(b.name(id))).join(', ') : '–'}</td><td>${x.overall ? b.time(x.overall.us) : '–'}</td></tr>`).join('')}</table></div>`, // prettier-ignore
      aw.length ? `<div><h2>Side awards</h2><table>${aw.map(a => `<tr><td class="l">${esc(a.label)}</td><td class="l wrap">${a.winners.map(w => `${esc(b.name(w.entryId))} · car ${esc(b.entry(w.entryId)?.no)}`).join(', ')}</td><td>${a.winners[0].us !== null ? (a.winners[0].stage ? b.time(a.winners[0].us) : b.total(a.winners[0].us)) : `${a.winners[0].count}${a.winners.length > 1 ? ' each' : ''}`}</td></tr>`).join('')}</table></div>` : '', // prettier-ignore
      c && champ ? `<div><h2>Championship after round ${c.n}</h2><table>${champ.season.rows.slice(0, 5).map(r => `<tr><td class="l">${r.pos} ${esc(c.name(r.id))}</td><td>${r.total}</td></tr>`).join('')}</table>${c.openText ? `<div class="nt">${esc(c.openText)}</div>` : ''}</div>` : '', // prettier-ignore
      records.length ? `<div><h2>Stage records</h2><table>${records.map(r => `<tr><td class="l">${esc(r.stageName)}${r.classId ? ` · ${esc(r.className)}` : ''}</td><td class="l">${esc(r.driverName)}</td><td>${b.time(r.us)}</td></tr>`).join('')}</table></div>` : '' // prettier-ignore
    ].filter(Boolean);
    const n = b.changes().length,
      foot = [tieLine(b), n ? `${T.plural(n, 'change')} by the Director: see the audit trail` : ''].filter(Boolean).join(' · ');
    return `<section class="first">${head(b)}<h2>Overall${b.partial ? `<small>${b.notYet ? esc(b.notYet) : `after stage ${b.sc.standings.after} of ${b.sc.standings.of}`}</small>` : ''}</h2>${times(b, false)}<div class="two">${small.join('')}</div>${foot ? `<div class="nt">${foot}</div>` : ''}</section>`; // prettier-ignore
  }
  function classes(b: Book): string {
    const one = (c: SF.RallyClass) => {
      const st = b.standings({ classId: c.id });
      return st.rows.length ? `<h2>${dot(b, c.id)}${esc(c.name)}<small>${T.plural(st.rows.length, 'car')}</small></h2><table><thead><tr><th class="l">Pos</th><th class="l">Car · driver</th><th>Overall</th><th>Total</th>${gapTh(b)}</tr></thead><tbody>${st.rows.map((r, i) => `${blk(b, st, st.rows, i, 4 + gapHeads(b).length)}<tr><td class="l">${esc(r.label || '–')}</td><td class="l">${car(b, r.entryId, true)}</td><td class="d">${r.overallPos === null ? '–' : (r.block || 'P') + r.overallPos}</td><td class="b">${r.done ? b.total(r.totalUs) : '–'}</td>${gapCells(b, r)}</tr>`).join('')}</tbody></table>` : ''; // prettier-ignore
    };
    return `<section>${head(b, '<span>Class results</span>')}${b.notYet ? `<div class="nt">${esc(b.notYet)}</div>` : ''}${b.event.classes.map(one).join('')}</section>`;
  }
  const matrix = (b: Book) =>
    `<section>${head(b, '<span>Stage matrix</span>')}<h2>Stage matrix<small>the small figure is the place on the stage · a line in the class colour is a class stage win</small></h2>${times(b, true)}<div class="nt">${b.notYet ? `${esc(b.notYet)} ` : ''}MT max time · M manual time · R re-run · E edited time. ${b.event.stages.map(s => `S${s.stage} ${esc(s.name)}`).join(' · ')}</div></section>`; // prettier-ignore
  function stages(b: Book): string {
    const one = (s: SF.RallyEventStage) => {
      const rows = b.stageRows(s.stage),
        ran = D.ranOf(b.sc, s.stage),
        splits = Math.min(8, Math.max(0, ...rows.map(r => r.splits.length))),
        fx = b.systems.length > 0;
      return `<section>${head(b, `<span>Stage ${s.stage} of ${b.event.stages.length}</span>`)}<h2>Stage ${s.stage} · ${esc(s.name)}<small>${esc(T.stageText(b.sc.cfgOf(s.stage)))} · ${esc(s.lengthM)} m · ${ran.n} of ${ran.of} runs</small></h2><table><thead><tr><th class="l">Pos</th><th class="l">Car · driver</th>${Array.from({ length: splits }, (_, i) => `<th>Split ${i + 1}</th>`).join('')}${fx ? '<th>Measured</th><th>Effects</th>' : ''}<th>Time</th><th>Gap</th><th>Class</th><th class="l">Note</th></tr></thead><tbody>${rows
        .map(r => {
          const e = b.effectsOf(r.result);
          return `<tr><td class="l">${r.pos ?? '–'}</td><td class="l">${car(b, r.entryId)}</td>${Array.from({ length: splits }, (_, i) => `<td class="${r.splits[i]?.best ? 'w' : 'd'}">${r.splits[i]?.us != null ? b.time(r.splits[i].us) : '–'}</td>`).join('')}${fx ? `<td class="d">${b.time(r.measuredUs)}</td><td>${e.counted.map(x => esc(`${b.gap(x.us)} ${x.label.toLowerCase()}`)).join('<br>') || '–'}${e.shown.map(x => `<br><i>(${esc(`${b.gap(x.us)} ${x.label.toLowerCase()}`)}, show only)</i>`).join('')}</td>` : ''}<td class="b${r.pos === 1 && r.status === 'ok' ? ' w' : ''}${r.status !== 'ok' ? ' mt' : ''}">${r.us === null ? esc(r.status) : b.time(r.us)}${marks(r)}</td><td class="d">${r.gapUs ? b.gap(r.gapUs) : '–'}</td><td>${r.classPos ?? '–'}</td><td class="l wrap d">${esc(b.noteOf(r))}</td></tr>`;
        })
        .join('') || `<tr><td class="l" colspan="${7 + splits}">No runs yet.</td></tr>`}</tbody></table></section>`; // prettier-ignore
    };
    return b.event.stages.map(one).join('');
  }
  function extras(b: Book): string {
    const aw = b.awardCards(),
      c = b.champ();
    if (!aw.length && !c) return '';
    const champ = (c?.tables || []).map(t => `<h2>${esc(c!.champ.name)} · ${esc(t.label)}<small>after round ${c!.n}${b.isFinal ? '' : ', provisional'}</small></h2><table><thead><tr><th class="l">Pos</th><th class="l">${t.id === 'teams' ? 'Team' : 'Driver'}</th>${t.season.cols.map(x => `<th>R${x.n}</th>`).join('')}<th>Points</th><th>Gap</th></tr></thead><tbody>${t.season.rows.map(r => `<tr><td class="l">${r.pos}</td><td class="l">${esc(c!.name(r.id))}</td>${r.cells.map(x => `<td class="${x.state === 'score' ? '' : 'd'}">${x.state !== 'score' ? '·' : x.dropped ? `<s>${x.pts}</s>` : x.provisional ? `(${x.pts})` : x.pts}</td>`).join('')}<td class="b">${r.total}</td><td class="d">${r.gap ? '−' + r.gap : '–'}</td></tr>`).join('')}</tbody></table>${c!.openText ? `<div class="nt">In brackets: ${esc(c!.openText)}</div>` : ''}`).join(''); // prettier-ignore
    return `<section>${head(b, '<span>Side awards and championship</span>')}${aw.length ? `<h2>Side awards</h2><table><thead><tr><th class="l">Award</th><th class="l">Winner</th><th class="l">Detail</th></tr></thead><tbody>${aw.map(a => `<tr><td class="l">${esc(a.label)}</td><td class="l"><b>${esc(a.names) || '–'}</b></td><td class="l wrap">${esc([a.who, a.fact].filter(Boolean).join(' · '))}<br><span style="color:#59616c">${esc(a.rule)}</span></td></tr>`).join('')}</tbody></table>` : ''}${champ}</section>`; // prettier-ignore
  }
  // what the Director checked, and every change with its reason (also the undone ones, the locks and the unlocks)
  function audit(b: Book): string {
    const LEVEL = { ok: 'ok', look: 'looked at', block: 'open' },
      lines = b.audit.filter(a => Audit.isChange(a) || ['publish', 'unlock', 'protest', 'protestSettled', 'override', 'letStart'].includes(a.action)), // prettier-ignore
      stageName = (n: number | undefined) => (n ? `S${n} ${b.event.stages.find(s => s.stage === n)?.name || ''}` : '');
    return `<section>${head(b, "<span>Director's final check</span>")}<h2>Director's final check${b.published() && b.isFinal ? `<small>${b.published()!.by === 'System' ? `final by the rulebook ${T.hm(b.published()!.wall)}` : `published ${T.hm(b.published()!.wall)} by ${esc(b.published()!.by)}`}</small>` : '<small>not published</small>'}</h2><table><tbody>${b.checkRows().map(r => `<tr><td class="l"><b>${esc(r.title)}</b></td><td class="l wrap">${esc(r.text)}</td><td>${b.isFinal && r.level === 'block' ? '–' : LEVEL[r.level]}</td></tr>`).join('')}</tbody></table>${b.ties().length ? `<div class="nt">${tieLine(b)}</div>` : ''}<h2>Audit trail<small>every change of a result, with its reason</small></h2><table><thead><tr><th class="l">Time</th><th class="l">Stage</th><th class="l">What</th><th class="l">Change</th><th class="l">By</th></tr></thead><tbody>${lines.map(a => `<tr${a.undoneBy ? ' style="text-decoration:line-through;color:#777"' : ''}><td class="l">${T.hm(a.wall)}</td><td class="l">${esc(stageName(a.stage))}</td><td class="l">${esc(Audit.tag(a)[1])}</td><td class="l wrap">${esc(Audit.words(a, b.sc))}</td><td class="l">${esc(a.by)}</td></tr>`).join('') || '<tr><td class="l" colspan="5">Nothing was changed.</td></tr>'}</tbody></table></section>`; // prettier-ignore
  }

  // ---- time cards ----
  // the stages of a car in the order its group runs them
  function planOf(b: Book, e: SF.RallyEntry): number[] {
    const plan = b.event.rotation?.cells.map(c => c[e.groupId || '']).filter((s): s is number => !!s) || [],
      all = b.event.stages.map(s => s.stage);
    return [...plan.filter(s => all.includes(s)), ...all.filter(s => !plan.includes(s))];
  }
  function filled(b: Book, e: SF.RallyEntry): string {
    const row = b.matrix().rows.find(r => r.entryId === e.entryId);
    if (!row) return '';
    const cells = planOf(b, e).map(s => ({ c: row.cells.find(x => x.stage === s)!, r: b.stageRows(s).find(x => x.entryId === e.entryId) || null })); // prettier-ignore
    const line = ({ c, r }: (typeof cells)[number]) => {
      const pens = (r?.result.penalties || []).map(p => `${p.removed ? '<s>' : ''}${p.us ? b.gap(p.us) + ' ' : ''}${esc(p.source === 'plugin' ? p.label : p.label.toLowerCase())}${p.removed ? '</s> removed' : ''}`),
        fx = b.effectsOf(r?.result || null),
        more = [r ? esc(b.noteOf(r).split(' · ').filter(x => !(r.result.penalties || []).some(p => x.toLowerCase().startsWith(p.label.toLowerCase()))).join(' · ')) : '', ...pens, ...fx.counted.map(x => `${b.gap(x.us)} ${esc(x.label.toLowerCase())}`), ...fx.shown.map(x => `(${b.gap(x.us)} ${esc(x.label.toLowerCase())}, show only)`)]; // prettier-ignore
      return `<tr><td class="l">S${c.stage} ${esc(b.stageOf(c.stage).name)}</td><td class="d">${r ? r.splits.map(x => (x.us === null ? '–' : b.time(x.us))).join('  ') : ''}</td><td class="b${c.stageWin ? ' w' : ''}${c.status && c.status !== 'ok' ? ' mt' : ''}">${c.status === null ? '–' : esc(c.shown + marks(c))}</td><td>${c.pos ?? '–'}</td><td>${c.classPos ?? '–'}</td><td class="d">${r?.gapUs ? b.gap(r.gapUs) : '–'}</td><td class="l wrap d">${more.filter(Boolean).join(' · ')}</td></tr>`;
    }; // prettier-ignore
    return `<div class="tc"><header><span class="plate">${esc(e.no)}</span><div><b>${esc(T.nameOf(e))}</b><small style="display:block">${dot(b, e.classId)}${esc([e.carName, b.classOf(e.classId)?.name, e.groupId ? `Group ${e.groupId}` : '', e.tags.includes('junior') ? 'junior' : '', e.rtr ? 'ready-to-run' : ''].filter(Boolean).join(' · '))}</small></div><div class="big">${row.done ? b.total(b.partial ? row.soFarUs : row.totalUs) : '–'}<small>${row.pos === null ? esc(row.label || 'not classified yet') : `${b.partial && row.block ? '' : 'P'}${esc(row.label)} overall${row.classPos !== null && !row.block ? ` · P${row.classPos} in class` : ''}`}${b.isFinal ? '' : ' · provisional'}</small></div></header><table><thead><tr><th class="l">Stage</th><th>Splits</th><th>Time</th><th>Pos</th><th>Class</th><th>Gap</th><th class="l">Notes</th></tr></thead><tbody>${cells.map(line).join('')}</tbody></table></div>`; // prettier-ignore
  }
  // a card per driver, with all of the driver's cars
  function driverCards(b: Book): string {
    const by = new Map<string, SF.RallyEntry[]>();
    for (const r of b.matrix().rows) {
      const e = b.entry(r.entryId)!;
      by.set(e.driverId, [...(by.get(e.driverId) || []), e]);
    }
    const cards = [...by.values()].map(list => `<div style="break-inside:avoid">${list.map(e => filled(b, e)).join('')}</div>`);
    return cards.length ? `<section>${head(b, '<span>Time cards per driver</span>')}${cards.join('')}</section>` : '';
  }
  // a blank card for a car: its stages in the order of its group, boxes for the times and for the marshal
  function blank(b: Book, e: SF.RallyEntry | null): string {
    const list = e ? planOf(b, e) : b.event.stages.map(s => s.stage),
      splits = Math.min(3, Math.max(0, ...b.event.stages.map(s => (b.sc.cfgOf(s.stage).stage.startFinish ? b.sc.cfgOf(s.stage).stage.splits : 0)))); // prettier-ignore
    const line = '<span style="display:inline-block;min-width:38mm;border-bottom:.2mm solid #8c939c">&nbsp;</span>';
    return `<article class="bc"><div class="hd"><span class="plate">${e ? esc(e.no) : '&nbsp;'}</span><div style="min-width:0"><h3>${e ? esc(T.nameOf(e)) : line}</h3><small>${e ? esc([e.carName, b.classOf(e.classId)?.name, e.groupId ? `Group ${e.groupId}` : ''].filter(Boolean).join(' · ')) : 'Car, class and group'}</small></div></div><table><thead><tr><th class="l">Stage</th>${Array.from({ length: splits }, (_, i) => `<th>Split ${i + 1}</th>`).join('')}<th>Stage time</th><th>Pen.</th><th>Marshal</th></tr></thead><tbody>${list.map(s => `<tr><td class="l"><b>${s}</b> ${esc(b.stageOf(s).name)}<small>${esc(T.stageText(b.sc.cfgOf(s)).split(' · ').slice(1, 3).join(' · '))}</small></td>${Array.from({ length: splits }, (_, i) => `<td${b.sc.cfgOf(s).stage.startFinish && i < b.sc.cfgOf(s).stage.splits ? '' : ' style="background:#eceef0"'}></td>`).join('')}<td style="width:18mm"></td><td style="width:8mm"></td><td style="width:12mm"></td></tr>`).join('')}</tbody></table><div class="sg"><span>Signature of the driver</span><span>Total</span></div><div style="margin-top:1.6mm;font-size:6.6pt;color:#59616c">${esc(b.event.name)} · ${esc(T.day(b.event.date, true))} · max time ${b.time(b.cfg.run.maxTimeSec * 1e6)}</div></article>`; // prettier-ignore
  }
  // a sheet per group and stage for the marshal: the cars in their run order
  function sheets(b: Book, groupIds: readonly string[]): string {
    const out: string[] = [];
    for (const [i, cell] of (b.event.rotation?.cells || []).entries())
      for (const g of groupIds) {
        const s = cell[g];
        if (!s) continue;
        const order = Rot.orderOf(b.event, g, s, i + 1, b.cfg),
          c = b.sc.cfgOf(s),
          splits = c.stage.startFinish ? Math.min(4, c.stage.splits) : 0;
        out.push(`<section${out.length ? '' : ' class="first"'}>${head(b, `<span>Slot ${i + 1} · Group ${esc(g)}</span>`, false)}<h2>Stage ${s} · ${esc(b.stageOf(s).name)}<small>${esc(T.stageText(c))} · max time ${b.time(c.run.maxTimeSec * 1e6)}</small></h2><table class="sheet"><thead><tr><th class="l">Turn</th><th class="l">Car · driver</th>${Array.from({ length: splits }, (_, k) => `<th>Split ${k + 1}</th>`).join('')}<th>Stage time</th><th>Penalty</th><th class="l">Notes of the marshal</th></tr></thead><tbody>${order.map((id, k) => `<tr><td class="l">${k + 1}</td><td class="l">${car(b, id, true)}</td>${'<td class="x" style="width:18mm"></td>'.repeat(splits)}<td class="x" style="width:26mm"></td><td class="x" style="width:16mm"></td><td class="x" style="width:44mm"></td></tr>`).join('')}</tbody></table><div class="nt" style="margin-top:14mm;width:70mm">Signature of the marshal</div></section>`); // prettier-ignore
      }
    return out.join('');
  }
  /** kind: 'filled' (the times so far), 'blank' (a card per car), 'nameless' (a page of empty cards), 'sheets' (per group and stage) */
  type CardKind = 'filled' | 'blank' | 'nameless' | 'sheets';
  function cards(b: Book, kind: CardKind, group = '', mono = false): string {
    const list = b.event.entries.filter(e => e.checkIn !== 'dns' && e.checkIn !== 'wd' && (!group || e.groupId === group)).sort((x, y) => (x.groupId || '').localeCompare(y.groupId || '') || x.no - y.no), // prettier-ignore
      // (two rows of cards on a page; from six stages on, one row)
      grid = (items: string[]) => `<div class="cards" style="--ch:${b.event.stages.length > 6 ? 240 : 129}mm">${items.join('')}</div>`;
    const body =
      kind === 'filled'
        ? `<section class="first">${head(b, '<span>Time cards</span>')}${list.map(e => filled(b, e)).join('')}</section>`
        : kind === 'sheets'
          ? sheets(b, b.event.groups.map(g => g.id).filter(g => !group || g === group)) // prettier-ignore
          : grid(kind === 'nameless' ? Array.from({ length: b.event.stages.length > 6 ? 2 : 4 }, () => blank(b, null)) : list.map(e => blank(b, e))); // prettier-ignore
    return doc(b, 'Time cards', body || '<p>This rally has no rotation: print a card per car.</p>', mono);
  }

  const pages = (b: Book) => [first(b), classes(b), matrix(b), stages(b), extras(b), audit(b), driverCards(b)].join('');
  // (a rally with many stages is printed on its side: the matrix has to fit)
  const report = (b: Book, mono = false) => doc(b, 'Rally report', pages(b), mono, b.event.stages.length > 8);
  // ---- the web page: every table in one file that opens in any browser. No script, nothing from the internet, nothing sent anywhere ----
  const WEB_CSS = `body{background:#eceef1}
.pg{max-width:1180px;margin:0 auto;padding:0 24px 40px;font-size:14px}
nav{position:sticky;top:0;z-index:1;display:flex;flex-wrap:wrap;gap:4px 16px;padding:12px 0;background:#fff;border-bottom:1px solid #d9dce0;font-size:14px}
nav a{color:#1d2229}
.pg section{overflow-x:auto;padding:6px 0 18px}
.part~.part .ah,.part section~section .ah{display:none}
.part{scroll-margin-top:52px}
.ah{flex-wrap:wrap;gap:8px 24px;padding-top:20px}.ah b{font-size:clamp(24px,6vw,34px)}.ah svg{height:24px}
.st{font-size:12px}h2{margin:22px 0 8px;font-size:22px}h2 small{font-size:13px}
th{padding:5px 7px;font-size:11px}td,td.l{padding:4px 7px;font-size:13px}td sup{font-size:9px}
.k{width:9px;height:9px;margin-right:6px}.no{min-width:24px;font-size:13px}tr.blk td{font-size:12px}
.tc>header b{font-size:22px}.tc>header small,.tc>header .big small{font-size:12px}.tc>header .big{font-size:20px}.plate{font-size:22px;min-width:40px;height:32px}
.two{grid-template-columns:repeat(auto-fit,minmax(min(100%,380px),1fr))}
@media print{body{background:#fff}nav{display:none}.pg{max-width:none;padding:0}}`;
  function web(b: Book): string {
    const parts = ([['overall', 'Overall', first(b)], ['classes', 'Classes', classes(b)], ['matrix', 'Stage matrix', matrix(b)], ['stages', 'Stages', stages(b)], ['awards', b.champ() ? 'Awards and championship' : 'Side awards', extras(b)], ['cards', 'Time cards', driverCards(b)]] as const).filter(p => p[2]); // prettier-ignore
    return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:"><title>${esc(b.event.name)} – results (${b.isFinal ? 'final' : 'provisional'})</title><style>${CSS}\n${WEB_CSS}</style></head><body><div class="pg"><nav>${parts.map(([id, label]) => `<a href="#${id}">${label}</a>`).join('')}</nav>${parts.map(([id, , html]) => `<div class="part" id="${id}">${html}</div>`).join('')}</div></body></html>`; // prettier-ignore
  }

  const api = { report, first, cards, web, CSS, planOf };
  root.ResultsReport = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var ResultsReport: typeof ResultsReportLib;
