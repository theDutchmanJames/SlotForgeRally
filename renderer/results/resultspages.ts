// The pages of Results (SlotForge Rally) as HTML: standings (overall, per class, per group), the stage matrix, stage results, side awards, the final check,
// the championship after the round, and the card of a run with game effects. They only draw a book (resultsbook.ts); every name is escaped. No state.
const ResultsPagesLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const T: typeof HallTextLib = node ? require!('../hall/halltext.js') : root.HallText;
  const B: typeof ResultsBookLib = node ? require!('./resultsbook.js') : root.ResultsBook;
  type Book = ReturnType<typeof ResultsBookLib.make>;
  type Row = SF.RallyStandingRow;
  const { esc } = T;
  /** how the pages are looked at */
  interface View {
    by: 'overall' | 'class' | 'group';
    /** '' all, a class id, or 'junior' */
    only: string;
    find: string;
    stage: number;
    cell: 'stage' | 'measured' | 'all';
    /** the table of the championship */
    champ: string;
  }

  // ---- pieces ----
  const stamp = (b: Book) => `<span class="rr-stamp${b.isFinal ? ' rr-final' : ''}">${b.isFinal ? 'Final' : 'Provisional'}</span>`;
  const cls = (b: Book, id: string) => {
    const c = b.classOf(id);
    return c ? `<span class="rr-cls" style="--kc:${colour(c.colour)}">${esc(c.name)}</span>` : '';
  };
  const colour = (c: string | undefined) => (/^#[0-9a-f]{3,8}$/i.test(c || '') ? c! : '#8a93a0');
  const plate = (no: unknown) => `<span class="rr-no">${esc(no)}</span>`;
  const who = (b: Book, id: string, car = true) => {
    const e = b.entry(id);
    return e ? `<div class="rr-who">${plate(e.no)}<span><b>${esc(T.nameOf(e))}</b>${e.tags.includes('junior') ? ' <span class="rr-jr" title="Junior">JR</span>' : ''}${car ? `<small>${esc(e.carName || '')}</small>` : ''}</span></div>` : ''; // prettier-ignore
  };
  const tie = (b: Book, r: Row) => (r.tie ? `<span class="rr-tag rr-tie" title="Equal totals: decided by the ${esc(B.TIE[r.tie.decidedBy])}">${esc(b.tieText(r))}</span>` : ''); // prettier-ignore
  const seg = (name: string, list: [string, string][], on: string, label: string) =>
    `<span class="rr-seg" role="group" aria-label="${esc(label)}">${list.map(([id, t]) => `<button type="button" class="btn" data-${name}="${esc(id)}" aria-pressed="${id === on}">${t}</button>`).join('')}</span>`; // prettier-ignore
  const empty = (icon: string, title: string, text: string) =>
    `<div class="rr-empty"><span class="rr-tile">${T.ico(icon, 22)}</span><div><h3>${esc(title)}</h3><p>${esc(text)}</p></div></div>`;
  const note = (icon: string, lead: string, more: string, use: string) =>
    `<div class="rr-note"><span class="rr-tile">${T.ico(icon, 20)}</span><p class="rr-lead">${esc(lead)}</p><p class="rr-more">${esc(more)}</p>${use ? `<p class="rr-use">${T.ico('arrow', 14)}<span>${esc(use)}</span></p>` : ''}</div>`; // prettier-ignore
  const head = (b: Book, title: string, right = '') =>
    `<div class="rr-head"><h1>${esc(title)}</h1>${stamp(b)}<span class="rr-sub">${esc(b.sub())} · updated ${T.hm(b.wall)}</span>${right ? `<span class="rr-r">${right}</span>` : ''}</div>`;
  const posCls = (r: Row) => (r.pos !== null && !r.block && r.pos <= 3 ? ` rr-p${r.pos}` : '');
  const label = (r: Row) => r.label || '–';
  const lead = (r: Row) => (r.pos === 1 && !r.block ? ' rr-leader' : r.block ? ' rr-part' : '');
  // the heading of a block of groups that ran other stages, before its first row
  function blockRow(b: Book, st: SF.RallyStandings, rows: readonly Row[], i: number, cols: number): string {
    const r = rows[i],
      block = r.block && (!i || rows[i - 1].block !== r.block) ? st.blocks.find(x => x.id === r.block) : null;
    return block ? `<tr class="rr-blk"><td colspan="${cols}">${esc(b.blockText(block))}</td></tr>` : '';
  }
  const gap = (b: Book, r: Row) => (r.pos === null ? '–' : r.progress !== null ? r.progress : r.pos === 1 ? '–' : b.gap(r.gapUs));
  const front = (b: Book, r: Row) => (r.pos === null || r.gapFrontUs === null ? '–' : b.gap(r.gapFrontUs));
  const totalHead = (b: Book) => (b.partial ? `Total (${T.plural(b.sc.standings.after, 'stage')})` : 'Total');
  const filterOf = (v: View): SF.RallyFilter | undefined => (v.only === 'junior' ? { tag: 'junior' } : v.only ? { classId: v.only } : undefined);
  const found = (b: Book, v: View, id: string) => {
    const q = v.find.trim().toLowerCase(),
      e = b.entry(id);
    return !q || `${e?.no} ${e?.driverName} ${e?.carName}`.toLowerCase().includes(q);
  };
  const only = (b: Book, v: View, juniors = true) => {
    const list: [string, string][] = [['', 'All'], ...b.event.classes.map((c): [string, string] => [c.id, esc(c.name)])];
    if (juniors && B.juniors(b.event)) list.push(['junior', 'Juniors']);
    return seg('only', list, v.only, 'Which cars');
  };
  const runCell = (entryId: string, stage: number) => `data-run="${esc(`${entryId}@${stage}`)}" tabindex="0" role="button"`;

  // ---- 1 standings ----
  function overall(b: Book, v: View): string {
    const st = b.standings(filterOf(v)),
      rows = st.rows.filter(r => found(b, v, r.entryId));
    if (!rows.length) return `<div class="rr-box">${empty('search', 'No car found', 'Try another name, car or number, or show all classes.')}</div>`; // prettier-ignore
    const body = rows
      .map(
        (r, i) =>
          `${blockRow(b, st, rows, i, 11)}<tr class="rr-row${posCls(r)}${lead(r)}" data-car="${esc(r.entryId)}"><td class="rr-pos">${esc(label(r))}</td><td>${who(b, r.entryId)}</td><td>${cls(b, r.classId)}</td><td>${r.groupId ? `<span class="rr-grp">${esc(r.groupId)}</span>` : ''}</td><td class="rr-n">${r.done}/${b.event.stages.length}</td><td class="rr-n rr-dim">${b.total(r.soFarUs)}</td><td class="rr-n rr-dim">${b.penaltyUs(r.entryId) ? b.gap(b.penaltyUs(r.entryId)) : '–'}</td><td class="rr-n rr-strong">${r.done ? b.total(r.totalUs) : '–'}${tie(b, r)}</td><td class="rr-n rr-dim">${gap(b, r)}</td><td class="rr-n rr-dim">${front(b, r)}</td><td class="rr-n">${r.block || r.classPos === null ? '–' : r.classPos}</td></tr>`
      )
      .join('');
    const rule = b.cfg.results.tieBreaks.map(x => B.TIE[x]).filter((x, i) => x !== 'shared place' || !i);
    return `<div class="rr-box"><div class="rr-scroll"><table class="rr-t"><thead><tr><th>Pos</th><th>Car · driver</th><th>Class</th><th>Group</th><th class="rr-n">Stages</th><th class="rr-n">So far</th><th class="rr-n" title="Penalties that count, all stages">Pen.</th><th class="rr-n">${esc(totalHead(b))}</th><th class="rr-n">Gap</th><th class="rr-n">To car in front</th><th class="rr-n">In class</th></tr></thead><tbody>${body}</tbody></table></div><footer>${T.plural(b.cars, 'car')} · ${T.plural(b.drivers, 'driver')} · tie-break: ${esc(rule.join(', then '))} · max time ${b.time(b.cfg.run.maxTimeSec * 1e6)} · times to ${(10 ** -b.how.dp!).toFixed(b.how.dp)} s</footer></div>`; // prettier-ignore
  }
  function classTable(b: Book, classId: string, v: View): string {
    const c = b.classOf(classId)!,
      st = b.standings({ classId }),
      rows = st.rows.filter(r => found(b, v, r.entryId));
    return `<div class="rr-box rr-kc" style="--kc:${colour(c.colour)}"><header><b>${esc(c.name)}</b><small>${T.plural(st.rows.length, 'car')}</small><span class="rr-r">${stamp(b)}</span></header><table class="rr-t"><tbody>${rows.map(r => `<tr class="rr-row${posCls(r)}${r.block ? ' rr-part' : ''}" data-car="${esc(r.entryId)}"><td class="rr-pos">${r.block ? '–' : esc(label(r))}</td><td>${who(b, r.entryId, false)}</td><td class="rr-n rr-strong">${r.done ? b.total(r.totalUs) : '–'}</td><td class="rr-n rr-dim">${r.block ? `${esc(r.progress)} · ${esc(r.groupId || '')}` : gap(b, r)}</td></tr>`).join('') || '<tr><td class="rr-dim">No car.</td></tr>'}</tbody></table></div>`; // prettier-ignore
  }
  function groupTable(b: Book, id: string, v: View): string {
    const g = b.event.groups.find(x => x.id === id)!,
      m = b.matrix({ groupId: id }),
      rows = m.rows.filter(r => found(b, v, r.entryId)),
      now = b.isFinal ? null : b.sc.view.desks.find(d => d.group === id) || null,
      cols = m.columns.filter(c => m.rows.some(r => { const x = r.cells.find(y => y.stage === c.stage)!; return x.status !== null || !!x.live; }) || now?.stage === c.stage), // prettier-ignore
      names = g.driverIds.map(d => (b.event.entries.find(e => e.driverId === d)?.driverName || '').split(' ')[0]).filter(Boolean),
      order = now?.order.map(x => b.entry(x)?.no).filter(Boolean) || [];
    const sub = [names.join(', '), T.plural(m.rows.length, 'car'), now && b.sc.view.runsLeft ? `now on Stage ${now.stage} ${now.name}` : '', order.length && b.sc.view.runsLeft ? `run order ${order.join(', ')}` : ''].filter(Boolean).join(' · '); // prettier-ignore
    const cell = (r: Row, c: SF.RallyMatrixCell) =>
      c.status !== null ? `<td class="rr-n${c.stageWin ? ' rr-win' : ''}${c.status !== 'ok' ? ' rr-red' : ''}" ${runCell(r.entryId, c.stage)}>${esc(c.shown)}${marks(c)}</td>` : `<td class="rr-n rr-dim">${c.live ? live(b, c) : now?.stage === c.stage && now.next[0] === r.entryId ? 'next' : '·'}</td>`; // prettier-ignore
    return `<div class="rr-box"><header><b>Group ${esc(id)}</b><small>${esc(sub)}</small><span class="rr-r">${stamp(b)}</span></header><div class="rr-scroll"><table class="rr-t"><thead><tr><th>In group</th><th>Car · driver</th><th>Class</th>${cols.map(c => `<th class="rr-n" title="${esc(b.stageOf(c.stage).name)}">S${c.stage}</th>`).join('')}<th class="rr-n">${esc(totalHead(b))}</th><th class="rr-n">Overall</th><th class="rr-n">Gap in group</th></tr></thead><tbody>${rows.map(r => `<tr class="rr-row${r.pos !== null && r.pos <= 3 ? ` rr-p${r.pos}` : ''}"><td class="rr-pos">${r.pos ?? '–'}</td><td>${who(b, r.entryId)}</td><td>${cls(b, r.classId)}</td>${cols.map(c => cell(r, r.cells.find(x => x.stage === c.stage)!)).join('')}<td class="rr-n rr-strong">${r.done ? b.total(r.totalUs) : '–'}</td><td class="rr-n">${r.overallPos === null ? '–' : r.block ? esc(r.block + r.overallPos) : 'P' + r.overallPos}</td><td class="rr-n rr-dim">${r.pos === null || r.pos === 1 ? '–' : b.gap(r.gapUs)}</td></tr>`).join('')}</tbody></table></div></div>`; // prettier-ignore
  }
  function standings(b: Book, v: View): string {
    const groups = b.event.groups.filter(g => b.event.entries.some(e => e.groupId === g.id)),
      other = b.sc.standings.blocks.filter(x => x.id),
      ways: [string, string][] = [['overall', 'Overall'], ['class', 'Per class'], ...(groups.length ? [['group', 'Per group'] as [string, string]] : [])]; // prettier-ignore
    const more = [
      'They change the moment a run ends.',
      b.partial && other.length ? `While the groups run different stages, Pos compares cars on the same ${T.plural(b.sc.standings.after, 'stage')}; ${other.flatMap(x => x.groups).length > 1 ? 'groups' : 'group'} ${B.list(other.flatMap(x => x.groups))} ${other.flatMap(x => x.groups).length > 1 ? 'are ranked in their own blocks' : 'is ranked in its own block'}.` : '', // prettier-ignore
      `A tie is decided by the ${B.TIE[b.cfg.results.tieBreaks[0]]} (rulebook).`
    ];
    const body =
      v.by === 'class'
        ? `<div class="rr-three">${b.event.classes.map(c => classTable(b, c.id, v)).join('')}</div>`
        : v.by === 'group' && groups.length
          ? `<div class="rr-stack">${groups.map(g => groupTable(b, g.id, v)).join('')}</div>`
          : overall(b, v);
    return `${head(b, 'Standings')}${note('lines', 'The standings add up every stage time, max times and penalties included. Lowest total wins.', more.filter(Boolean).join(' '), v.by === 'group' ? 'Click a time for the run detail.' : 'Click a car for its runs. The hall screens show the same table.')}
<div class="rr-strip">${seg('by', ways, v.by, 'How to list')}${v.by === 'overall' ? only(b, v) : ''}<span class="rr-r"><label class="rr-find">${T.ico('search')}<input type="search" data-find placeholder="Find a car" aria-label="Find a car" value="${esc(v.find)}"></label><button type="button" class="btn ghost" data-page="export">${T.ico('down')}Export…</button></span></div>${body}`; // prettier-ignore
  }

  // ---- 2 the stage matrix ----
  const marks = (c: Pick<SF.RallyMatrixCell, 'marks' | 'status'>) =>
    `${c.status === 'MT' ? '<span class="rr-mt">MT</span>' : ''}${c.marks.M ? '<span class="rr-mk rr-m" title="Manual time">M</span>' : ''}${c.marks.R ? '<span class="rr-mk rr-rr" title="Re-run">R</span>' : ''}${c.marks.edited ? '<span class="rr-mk rr-e" title="Edited time">E</span>' : ''}`; // prettier-ignore
  const LIVE: Record<string, string> = { CarCalled: 'called', Practice: 'practice', Ready: 'ready', Countdown: 'countdown', JumpStart: 'jump start', Void: 're-run' }; // prettier-ignore
  function live(b: Book, c: SF.RallyMatrixCell): string {
    const d = b.sc.view.desks.find(x => x.stage === c.stage),
      inner =
        c.live === 'Running'
          ? `${T.live(`clock-${c.stage}`)}${d && d.laps > 1 ? ` · lap ${Math.min(d.lap, d.laps)}/${d.laps}` : ''}`
          : esc(LIVE[c.live || ''] || '');
    return inner ? `<span class="rr-live" style="--sc:${T.colourOf(b.stageOf(c.stage))}">${inner}</span>` : '—';
  }
  // the effects of the game systems in a cell: counted ones as letters, the ones on Show only as dashed badges (they are never added)
  const letters = (r: SF.RallyResult | null, b: Book) => {
    const e = b.effectsOf(r),
      of = (list: SF.RallyEffect[]) => [...new Set(list.map(x => x.system))];
    return `${of(e.counted).map(s => `<span class="rr-mk rr-fx" title="${esc(e.counted.filter(x => x.system === s).map(x => `${x.label} ${b.gap(x.us)}`).join(', '))}">${esc(B.SYSTEM[s]?.[0] || '?')}</span>`).join('')}${of(e.shown).map(s => `<span class="rr-mk rr-show" title="Show only, not counted: ${esc(e.shown.filter(x => x.system === s).map(x => `${x.label} ${b.gap(x.us)}`).join(', '))}">${esc(B.SYSTEM[s]?.[0] || '?')}</span>`).join('')}`; // prettier-ignore
  };
  function matrixCell(b: Book, r: SF.RallyMatrix['rows'][number], c: SF.RallyMatrixCell, v: View, fx: boolean): string {
    if (c.status === null)
      return c.live ? `<td class="rr-c rr-on">${live(b, c)}</td>` : `<td class="rr-c rr-nx">—</td>`;
    const res = b.resultOf(r.entryId, c.stage),
      cl = `rr-c${c.stageWin ? ' rr-w' : c.classStageWin ? ' rr-cw' : ''}${c.status !== 'ok' ? ' rr-red' : ''}${c.tieDecided ? ' rr-td' : ''}`,
      title = [`Car ${r.no} on Stage ${c.stage}`, res?.reason ? B.REASON[res.reason] || res.reason : '', c.tieDecided ? 'this time decided the tie' : ''].filter(Boolean).join(' · '), // prettier-ignore
      attrs = `class="${cl}" ${runCell(r.entryId, c.stage)} title="${esc(title)}"`,
      sup = c.pos ? `<sup>${c.pos}</sup>` : '';
    if (!fx || v.cell === 'stage' || !res) return `<td ${attrs}>${esc(c.shown)}${marks(c)}${fx ? letters(res, b) : ''}${sup}</td>`;
    if (v.cell === 'measured') return `<td ${attrs}>${res.measuredUs === null ? esc(c.shown) : b.time(res.measuredUs)}${marks(c)}</td>`;
    const e = b.effectsOf(res);
    return `<td ${attrs}><span class="rr-fx3"><small>${res.measuredUs === null ? '—' : b.time(res.measuredUs)}</small><em>${e.counted.map(x => esc(`${b.gap(x.us)} ${x.label.toLowerCase()}`)).join('<br>')}${e.shown.map(x => `<i>${esc(`(${b.gap(x.us)}) ${x.label.toLowerCase()}`)}</i>`).join('')}</em><b>${esc(c.shown)}${marks(c)}${letters(res, b)}</b></span></td>`; // prettier-ignore
  }
  function matrix(b: Book, v: View): string {
    const m = b.matrix(filterOf(v)),
      fx = b.systems.length > 0,
      st = m.standings,
      first = (id: string | null) => (b.name(id) || '').split(' ')[0],
      cols = 5 + m.columns.length;
    const heads = m.columns
      .map(c => `<th><button type="button" class="rr-sth" data-stage-page="${c.stage}" title="Open the results of this stage">${T.tile(b.stageOf(c.stage), 'sm')} ${esc(b.stageOf(c.stage).name)}</button><small>${c.best !== null ? `${esc(first(c.bestEntry))} ${b.time(c.best)} · ` : ''}${T.plural(c.runs, 'run')}</small></th>`)
      .join(''); // prettier-ignore
    const rows = m.rows
      .map(
        (r, i) =>
          `${blockRow(b, st, m.rows, i, cols)}<tr class="rr-row${posCls(r)}${lead(r)}" style="--kc:${colour(b.classOf(r.classId)?.colour)}"><td class="rr-l rr-pos">${esc(label(r))}</td><td class="rr-l"><div class="rr-who">${plate(r.no)}<b>${esc(b.name(r.entryId))}</b>${cls(b, r.classId)}</div></td>${r.cells.map(c => matrixCell(b, r, c, v, fx)).join('')}<td class="rr-dim">${b.total(r.soFarUs)}</td><td class="rr-tot">${r.done ? b.total(r.totalUs) : '–'}</td><td class="rr-dim">${gap(b, r)}${tie(b, r)}</td></tr>`
      )
      .join('');
    const legend = [
      '<span><i class="rr-lw"></i>Stage win</span>',
      '<span><i class="rr-lc"></i>Class stage win (class colour)</span>',
      '<span><span class="rr-mt">MT</span>Max time (breakdown or not finished)</span>',
      '<span><span class="rr-mk rr-m">M</span>Manual time</span>',
      '<span><span class="rr-mk rr-rr">R</span>Re-run</span>',
      '<span><sup>3</sup>stage position</span>',
      ...(fx ? b.systems.map(s => `<span><span class="rr-mk ${b.cfg.game[s].mode === 'clock' ? 'rr-fx' : 'rr-show'}">${B.SYSTEM[s][0]}</span>${esc(B.SYSTEM[s][1])}${b.cfg.game[s].mode === 'show' ? ', show only' : ''}</span>`) : []) // prettier-ignore
    ].join('');
    return `${head(b, 'Stage matrix')}<div class="rr-box"><header><b>Stage matrix${fx ? ' · effects' : ''}</b><small>${esc(b.event.name)}${fx ? ` · ${esc(b.systemsText())}` : ''}</small><span class="rr-r">${fx ? seg('cell', [['stage', 'Stage time'], ['measured', 'Measured'], ['all', 'All three']], v.cell, 'What a cell shows') : ''}${only(b, v, false)}</span></header><div class="rr-scroll"><table class="rr-mx"><thead><tr><th class="rr-l">Pos</th><th class="rr-l">Car · driver</th>${heads}<th>So far</th><th>Total${b.partial ? `<small>${T.plural(st.after, 'stage')}</small>` : ''}</th><th>Gap</th></tr></thead><tbody>${rows}</tbody></table></div><footer class="rr-legend">${legend}${fx ? '<span>Effects never change track power: time only.</span>' : ''}</footer></div>`; // prettier-ignore
  }

  // ---- 3 stage results ----
  function stage(b: Book, v: View): string {
    const s = b.stageOf(v.stage),
      f = filterOf(v),
      rows = b.stageRows(v.stage, f),
      all = b.stageRows(v.stage),
      splits = Math.max(0, ...rows.map(r => r.splits.length)),
      fx = b.systems.length > 0,
      c = b.sc.cfgOf(v.stage),
      rec = (b.sc.records[v.stage] || []).find(r => r.classId === null),
      best = b.bests().find(x => x.stage === v.stage)?.overall,
      src = b.sc.source(v.stage);
    const multi = c.stage.type !== 'pointToPoint' && c.stage.splits > 0 && c.stage.laps > 1,
      splitName = (k: number) => (multi ? `L${Math.floor(k / c.stage.splits) + 1} S${(k % c.stage.splits) + 1}` : `Split ${k + 1}`),
      leader = rows[0]?.pos === 1 ? rows[0].us : null;
    const notes = (r: SF.RallyStageRow) =>
      [r.classPos === 1 && r.status === 'ok' ? `<span class="rr-pill" title="The fastest of its class on this stage">Fastest ${esc(b.classOf(r.classId)?.name)}</span>` : '', `<span class="rr-hint">${esc(b.noteOf(r))}</span>`].filter(Boolean).join(' '); // prettier-ignore
    const body = rows.length
      ? `<div class="rr-scroll"><table class="rr-t"><thead><tr><th>Pos</th><th>Car · driver</th><th>Class</th>${Array.from({ length: splits }, (_, k) => `<th class="rr-n">${splitName(k)}</th>`).join('')}${fx ? '<th class="rr-n">Measured</th><th class="rr-n">Effects</th>' : ''}<th class="rr-n">Stage time</th><th class="rr-n">Gap</th><th class="rr-n">In class</th><th>Note</th></tr></thead><tbody>${rows
          .map(r => {
            const e = b.effectsOf(r.result);
            return `<tr class="rr-row${r.pos !== null && r.pos <= 3 ? ` rr-p${r.pos}` : ''}" ${runCell(r.entryId, v.stage)}><td class="rr-pos">${r.pos ?? '–'}</td><td>${who(b, r.entryId)}</td><td>${cls(b, r.classId)}</td>${r.splits.map(x => `<td class="rr-n${x.best ? ' rr-win' : ' rr-soft'}">${x.us === null ? '—' : b.time(x.us)}</td>`).join('')}${fx ? `<td class="rr-n rr-soft">${b.time(r.measuredUs)}</td><td class="rr-n rr-fxt">${e.counted.map(x => esc(b.gap(x.us))).join(' ') || (e.shown.length ? '' : '–')}${e.shown.map(x => `<span class="rr-dash" title="${esc(x.label)}: show only, not counted">${esc(b.gap(x.us))}</span>`).join('')}</td>` : ''}<td class="rr-n rr-strong${r.pos === 1 && r.status === 'ok' ? ' rr-win' : ''}${r.status !== 'ok' ? ' rr-red' : ''}">${r.us === null ? esc(r.status) : b.time(r.us)}${marks(r)}</td><td class="rr-n rr-dim">${r.us === null || r.us === leader ? '–' : b.gap(r.gapUs)}</td><td class="rr-n">${r.classPos ?? '–'}</td><td>${notes(r)}</td></tr>`;
          })
          .join('')}</tbody></table></div>` // prettier-ignore
      : empty('clock', 'No car has run this stage yet', 'The results appear here the moment the first run ends.');
    const foot = [`Stage ${s.stage} · ${s.name}`, T.stageText(c), `${s.lengthM} m`, src ? `timed by ${src.name}` : '', `${all.length} of ${b.cars} runs`, rec ? `record ${b.time(rec.us)} (${[rec.name, T.day(rec.date, true)].filter(Boolean).join(', ')})` : '', best ? `stage best tonight ${b.time(best.us)} (${best.entryIds.map(b.name).join(', ')})` : ''].filter(Boolean).join(' · '); // prettier-ignore
    return `${head(b, 'Stage results')}<div class="rr-box"><header>${seg('stage', b.event.stages.map((x): [string, string] => [String(x.stage), `${T.tile(x, 'sm')} ${esc(x.name)}`]), String(v.stage), 'Which stage')}<span class="rr-r">${only(b, v, false)}</span></header>${body}<footer>${esc(foot)}</footer></div>`; // prettier-ignore
  }

  // ---- 4 the Director's final check ----
  const LEVEL = { ok: ['ok', 'check', 'Checked'], look: ['look', 'alert', 'Look at this'], block: ['block', 'ban', 'Stops the publication'] } as const; // prettier-ignore
  function changes(b: Book): string {
    const list = b.changes();
    if (!list.length) return '';
    return `<section class="rr-changes"><header><b>Your changes · ${list.length}</b><span>What the Director changed tonight, with the reason</span></header>${list
      .map(c => {
        const e = b.entry(c.line.entryId),
          up = c.before !== null && Number(c.before) > Number(c.now),
          down = c.before !== null && Number(c.before) < Number(c.now),
          place = (x: string) => (/^\d/.test(x) ? 'P' + x : x || '–');
        return `<button type="button" class="rr-ch" data-run="${esc(c.line.runId)}" title="Open this run"><span class="rr-kind">${esc(c.kind)}</span>${plate(e?.no ?? '?')}<span><b>${esc(T.nameOf(e))}</b><small>${esc(`Stage ${c.line.stage}: ${c.words} · ${T.hm(c.line.wall)}`)}</small></span><span class="rr-mv${up ? ' rr-up' : down ? ' rr-down' : ''}" title="${c.before === null ? 'The place now' : 'The place without this change, and with it'}">${c.before === null ? '' : `${esc(place(c.before))} → `}${esc(place(c.now))}</span></button>`;
      })
      .join('')}<p>A change is undone in the audit trail; the old value is always kept there. <button type="button" class="rr-link" data-do="audit">Open the audit trail</button></p></section>`; // prettier-ignore
  }
  function ties(b: Book): string {
    return b
      .ties()
      .map((t, n) => {
        const cards = t.rows.map((r, i) => {
          const won = i === 0 && t.rule !== 'shared',
            at = t.stage ? b.stageRows(t.stage).find(x => x.entryId === r.entryId) : null;
          return `<div class="rr-tiec${won ? ' rr-won' : ''}"><div class="rr-who">${plate(r.no)}<b>${esc(b.name(r.entryId))}</b>${cls(b, r.classId)}</div><dl><dt>Total</dt><dd>${b.total(r.totalUs)}</dd>${at ? `<dt>Stage ${t.stage}</dt><dd${won ? ' class="rr-dec"' : ''}>${b.time(at.us)}</dd>` : ''}</dl><span class="rr-res">${r.pos === null ? '–' : (r.block || 'P') + r.pos} · class ${r.classPos === null ? '–' : 'P' + r.classPos}</span></div>`;
        });
        return `<section class="rr-tiebox"${n ? '' : ' id="rr-ties"'}><header><b>${t.rule === 'shared' ? 'A tie, shared' : 'A tie, decided'}</b><span>Equal totals of ${b.total(t.totalUs)} · rulebook: <b>${esc(B.TIE[t.rule])}</b>${t.rule === 'shared' ? '' : ' decides'}</span></header><div class="rr-tieg">${cards.join(`<span class="rr-eq">=${t.diffUs !== null ? `<small>${esc(b.gap(t.diffUs).replace('+', ''))} on S${t.stage}</small>` : ''}</span>`)}</div></section>`;
      })
      .join(''); // prettier-ignore
  }
  function top(b: Book, n = 10): string {
    const rows = b.sc.standings.rows.slice(0, n);
    return `<div class="rr-box"><header><b>${b.isFinal ? 'Final standings' : 'Standings'}</b><span class="rr-r">${stamp(b)}</span></header><table class="rr-t rr-small"><tbody>${rows.map(r => `<tr class="rr-row${posCls(r)}" data-car="${esc(r.entryId)}"><td class="rr-pos">${esc(label(r))}</td><td><div class="rr-who">${plate(r.no)}<b>${esc(b.name(r.entryId))}</b>${tie(b, r)}</div></td><td>${cls(b, r.classId)}</td><td class="rr-n rr-strong">${r.done ? b.total(r.totalUs) : '–'}</td><td class="rr-n rr-dim">${gap(b, r)}</td></tr>`).join('')}</tbody></table><footer>${b.stageWins().length ? `Stage wins: ${b.stageWins().map(w => `${esc(b.name(w.entryId))} ${w.stages.length}`).join(' · ')}` : 'No stage has been won yet.'}</footer></div>`; // prettier-ignore
  }
  function check(b: Book, more: { readOnly?: string; unsaved?: number } = {}): string {
    const rows = b.checkRows(),
      stop = b.blocked(),
      last = b.published(),
      end = b.protestEnd(),
      ready = b.event.state === 'provisional' && !stop.length && !more.unsaved,
      open = b.event.protests.filter(p => p.open);
    const intro = b.isFinal
      ? 'The event is locked. A time can only change after "Unlock", and that is written in the audit trail. Live screens and exports say Final.'
      : 'Final locks the event: times can then only change with "Unlock", which is logged. Live screens and exports switch from Provisional to Final.';
    const go = { matrix: ['page', 'matrix', 'Open the matrix'], audit: ['do', 'audit', 'Open the audit trail'], ties: ['do', 'ties', 'See the ties'] } as const; // prettier-ignore
    const lines = rows
      .map(r => {
        const [c, icon, word] = LEVEL[r.level],
          g = r.go ? go[r.go] : null;
        return `<div class="rr-ck" data-check="${esc(r.id)}" data-level="${r.level}"><span class="rr-dot rr-${c}" role="img" aria-label="${word}" title="${word}">${T.ico(icon, 15)}</span><div><b>${esc(r.title)}</b><small>${esc(r.text)}</small></div><div class="rr-ckr">${r.count === '' ? '' : `<span class="rr-num">${esc(r.count)}</span>`}${g ? `<button type="button" class="btn sm ghost" data-${g[0]}="${g[1]}">${g[2]}</button>` : ''}${r.id === 'protests' && !b.isFinal && !more.readOnly ? '<button type="button" class="btn sm ghost" data-do="protest">Note a protest…</button>' : ''}</div></div>`;
      })
      .join(''); // prettier-ignore
    const protests = open.length ? `<section class="rr-protests">${open.map(p => `<div><span>${esc(p.text)}</span>${more.readOnly ? '' : `<button type="button" class="btn sm" data-protest="${esc(p.id)}">Settled…</button>`}</div>`).join('')}</section>` : ''; // prettier-ignore
    const status = more.unsaved
      ? `${T.plural(more.unsaved, 'save')} did not work: the results are not stored yet.`
      : b.isFinal
        ? `Published by ${last?.by || 'the Director'}${last ? ` · ${T.hm(last.wall)}` : ''}`
        : stop.length
          ? stop.map(x => x.text).join(' ')
          : `Checked ${T.hm(b.wall)}${end !== null && b.cfg.results.protestMin ? ` · protest time closed ${T.hm(end)}` : ''}`;
    const buttons = b.isFinal
      ? `<button type="button" class="btn ghost" data-page="export">${T.ico('down')}Export…</button>${more.readOnly ? '' : `<button type="button" class="btn" data-do="unlock">${T.ico('lock')}Unlock…</button>`}`
      : `<button type="button" class="btn ghost" data-do="pdf">${T.ico('pdf')}Save a provisional PDF</button><button type="button" class="btn" data-page="standings">Keep provisional</button>${more.unsaved ? '<button type="button" class="btn" data-do="retry">Try to save again</button>' : ''}<button type="button" class="btn primary" data-do="publish"${ready && !more.readOnly ? '' : ' disabled'}>${T.ico('lock')}Publish as final</button>`; // prettier-ignore
    return `${head(b, 'Final check')}<div class="rr-two"><div class="rr-fc"><header><div class="rr-eye">Director's final check · ${esc(b.event.name)}</div><h2>${b.isFinal ? 'The results are final' : 'Make the results final'}</h2><p>${esc(intro)}</p>${more.readOnly ? `<p class="rr-warn">${esc(more.readOnly)}</p>` : ''}</header><div>${lines}</div>${protests}${changes(b)}${ties(b)}<div class="rr-foot"><span class="rr-hint">${esc(status)}</span><div class="rr-r">${buttons}</div></div></div><div>${top(b)}</div></div>`; // prettier-ignore
  }

  // ---- 5 side awards, championship ----
  function awards(b: Book): string {
    const list = b.awardCards(),
      icon: Record<string, string> = { lowestTotal: 'star', mostStageWins: 'flag', fastestStage: 'clock', fewestNotes: 'check' };
    const cards = list.map((a, i) => `<div class="rr-aw"><span class="rr-awt">${T.ico(icon[b.awards()[i].rule] || 'star', 18)}${esc(a.label)}</span><b>${esc(a.names) || 'Nobody yet'}</b><span>${esc(a.who) || 'No car in this award has a total yet.'}</span><span class="rr-num">${esc(a.fact) || '–'}</span><span class="rr-rule">${esc(a.rule)}</span></div>`).join(''); // prettier-ignore
    const best = b.bests();
    const bests = `<div class="rr-box"><header><b>Stage bests</b><small>The fastest of the night, overall and per class</small></header><div class="rr-scroll"><table class="rr-t rr-small"><thead><tr><th>Stage</th><th>Overall</th>${b.event.classes.map(c => `<th>${esc(c.name)}</th>`).join('')}</tr></thead><tbody>${best.map(x => `<tr><td><div class="rr-who">${T.tile(b.stageOf(x.stage), 'sm')}<b>${esc(b.stageOf(x.stage).name)}</b></div></td>${[x.overall, ...b.event.classes.map(c => x.classes[c.id])].map((y, i) => `<td>${y ? `<span class="rr-num${i ? '' : ' rr-win'}">${b.time(y.us)}</span> ${y.entryIds.map(id => `${esc(b.name(id))} <span class="rr-hint">${esc(b.entry(id)?.no)}</span>`).join(', ')}` : '–'}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>`; // prettier-ignore
    return `${head(b, 'Side awards')}${list.length ? `<div class="rr-awards">${cards}</div>` : `<div class="rr-box">${empty('star', 'No side awards', 'The rulebook of this rally has none switched on.')}</div>`}${bests}`;
  }
  function championship(b: Book, v: View): string {
    const c = b.champ();
    if (!c) {
      const text = !b.event.championship ? 'This rally is not a round of a championship.' : b.event.simulated ? 'A rally on the virtual hall never counts for a real championship.' : `This rally is round ${b.event.championship.round} of a championship. Its table is not here yet: the championship has no rounds stored in the app.`; // prettier-ignore
      return `${head(b, 'Championship')}<div class="rr-box">${empty('championship', 'No championship table', text)}</div>`;
    }
    const table = c.tables.find(t => t.id === v.champ) || c.tables[0],
      s = table.season,
      next = c.champ.rounds.filter(r => r.n > c.n).sort((x, y) => x.n - y.n)[0],
      most = Math.max(1, ...s.rows.map(r => r.total)),
      tops = s.cols.map(col => Math.max(...s.rows.map(r => r.cells.find(x => x.n === col.n)?.pts || 0))),
      rules = c.cfg,
      ps = rules.powerStage.on ? c.round.scores.filter(x => x.ps).sort((x, y) => y.ps - x.ps) : [],
      psStage = b.event.powerStage ?? b.event.stages[b.event.stages.length - 1].stage;
    const track = `<div class="rr-season"><div><b>${esc(c.champ.name)}</b><small>Round ${c.n} of ${c.champ.rounds.length}${rules.champ.bestN ? ` · best ${rules.champ.bestN} of ${c.champ.rounds.length} count` : ''}${rules.powerStage.on ? ` · power stage bonus ${rules.powerStage.points.join(' / ')}` : ''}</small></div><ol style="--n:${s.cols.length}">${s.cols.map(col => `<li class="${col.n === c.n ? 'rr-now' : col.state === 'open' ? '' : 'rr-done'}">R${col.n} · ${col.n === c.n ? 'this rally' : esc(T.day(col.date))}</li>`).join('')}</ol>${next ? `<div class="rr-next"><small>Next round</small><b>${esc(next.name)}</b><small>${esc(T.day(next.date, true))}</small></div>` : '<div class="rr-next"><small>The last round</small></div>'}</div>`; // prettier-ignore
    const rows = s.rows
      .map(r => {
        const e = c.carOf(r.id);
        return `<tr class="rr-row${r.pos <= 3 ? ` rr-p${r.pos}` : ''}"><td class="rr-pos">${r.pos}</td><td><div class="rr-who">${table.id === 'teams' ? '' : e ? plate(e.no) : '<span class="rr-no rr-none">–</span>'}<b>${esc(c.name(r.id))}</b>${r.tie ? `<span class="rr-tag rr-tie">tie · ${esc({ mostWins: 'most wins', mostSeconds: 'most seconds', bestLast: 'best last result', shared: 'shared' }[r.tie.decidedBy])}</span>` : ''}</div></td>${r.cells.map((x, i) => `<td class="rr-n${x.state === 'score' && x.pts && x.pts === tops[i] ? ' rr-top' : ''}${x.n === c.n && !b.isFinal ? ' rr-prov' : ''}${x.state === 'score' ? '' : ' rr-dim'}">${x.state !== 'score' ? '·' : x.dropped ? `<s title="Dropped: only the best rounds count">${x.pts}</s>` : x.pts}${x.state === 'score' && x.ps ? `<span class="rr-ps">PS +${x.ps}</span>` : ''}</td>`).join('')}<td class="rr-n rr-pts">${r.total}<i style="width:${Math.round((60 * r.total) / most)}px"></i></td><td class="rr-n rr-dim">${r.gap ? '−' + r.gap : '–'}</td></tr>`;
      })
      .join(''); // prettier-ignore
    const foot = [`Points ${rules.champ.points.join('-')}`, ps.length ? `power stage bonus (Stage ${psStage} ${b.stageOf(psStage).name}: ${ps.map(x => `${c.name(x.driverId).split(' ')[0]} ${x.ps}`).join(', ')})` : '', rules.champ.bestN ? `dropped rounds are struck through once more than ${rules.champ.bestN} are driven` : '', `tie: ${rules.champ.tieBreaks.map(x => ({ mostWins: 'most wins', mostSeconds: 'most seconds', bestLast: 'best last result', shared: 'shared' })[x])[0]}`].filter(Boolean).join(' · '); // prettier-ignore
    return `${head(b, 'Championship')}${track}<div class="rr-box"><header><b>Championship · ${esc(table.label)}</b><small>${rules.champ.perClass ? 'Points per class' : 'A driver scores with the best car of the round'}${b.isFinal ? '' : ' · this round is provisional'}</small><span class="rr-r">${c.tables.length > 1 ? seg('champ', c.tables.map((t): [string, string] => [t.id, esc(t.label)]), table.id, 'Which table') : ''}<button type="button" class="btn sm ghost" data-do="champ-csv">${T.ico('down')}Save CSV</button></span></header><div class="rr-scroll"><table class="rr-t"><thead><tr><th>Pos</th><th>${table.id === 'teams' ? 'Team' : 'Driver'}</th>${s.cols.map(col => `<th class="rr-n" title="${esc(col.name)}">R${col.n}${col.n === c.n ? ' · this rally' : ''}</th>`).join('')}<th class="rr-n">Points</th><th class="rr-n">Gap</th></tr></thead><tbody>${rows}</tbody></table></div><footer>${esc(foot)}</footer></div>`; // prettier-ignore
  }

  // ---- a run with effects: Measured · Effects · Stage time ----
  function effects(b: Book, entryId: string, stageNo: number): string {
    const r = b.resultOf(entryId, stageNo)!,
      e = b.entry(entryId)!,
      row = b.stageRows(stageNo).find(x => x.entryId === entryId)!,
      fx = b.effectsOf(r),
      detail = (x: SF.RallyEffect) => [typeof x.detail.lap === 'number' ? `lap ${x.detail.lap}` : '', typeof x.detail.compound === 'string' ? x.detail.compound.replace(/([A-Z])/g, ' $1').toLowerCase() : '', typeof x.detail.chance === 'number' ? `chance ${Math.round(x.detail.chance * 1000) / 10} %, drawn from seed ${b.event.seed}` : ''].filter(Boolean).join(' · '); // prettier-ignore
    const pens = (r.penalties || []).filter(p => !p.removed);
    // (its place on measured time: how many timed runs of the stage were faster before the effects)
    const faster = b.stageRows(stageNo).filter(x => x.status === 'ok' && x.measuredUs !== null && r.measuredUs !== null && x.measuredUs < r.measuredUs).length; // prettier-ignore
    return `<div class="rr-rd"><div class="rr-who">${plate(e.no)}<span><b>${esc(T.nameOf(e))}</b><small>${esc(e.carName || '')}</small></span>${cls(b, e.classId)}</div><dl><dt>Measured (${esc(T.stageText({ ...b.sc.cfgOf(stageNo) }).split(' · ').slice(0, 2).join(', '))})</dt><dd>${b.time(r.measuredUs)}</dd>${fx.counted.map(x => `<dt>${esc([x.label, detail(x)].filter(Boolean).join(' · '))}</dt><dd class="rr-fxt">${esc(b.gap(x.us))}</dd>`).join('')}${pens.map(p => `<dt>${esc(p.label)}${p.counted === false ? ' <span class="rr-dash">show only</span>' : ''}</dt><dd>${p.counted === false ? `(${esc(b.gap(p.us))})` : esc(b.gap(p.us))}</dd>`).join('')}${fx.shown.map(x => `<dt>${esc([x.label, detail(x)].filter(Boolean).join(' · '))} <span class="rr-dash">show only</span></dt><dd class="rr-dim">(${esc(b.gap(x.us))})</dd>`).join('')}<dt class="rr-sum">Stage time</dt><dd class="rr-sum">${row.us === null ? esc(row.status) : b.time(row.us)}</dd></dl><p>${r.status === 'ok' ? `Stage position ${faster + 1} on measured time, ${row.pos ?? '–'} as it counts (${T.plural(b.stageRows(stageNo).length, 'run')} on Stage ${stageNo}). ` : ''}The measured time is always kept; effects change the time only, never the track power.</p></div>`; // prettier-ignore
  }

  const api = { standings, matrix, stage, check, awards, championship, effects, seg, stamp, plate, cls, who, colour, head, empty, note };
  root.ResultsPages = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var ResultsPages: typeof ResultsPagesLib;
