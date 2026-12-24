// The pages of Results (SlotForge Rally) as HTML: standings (overall, per class, per group), the stage matrix, stage results, side awards, the final check,
// the championship after the round, and the card of a run with game effects. They only draw a book (resultsbook.ts); every name is escaped. No state.
const ResultsPagesLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const T: typeof HallTextLib = node ? require!('../hall/halltext.js') : root.HallText;
  const Ruling: typeof RallyRulingLib = node ? require!('../rally/ruling.js') : root.RallyRuling;
  const Rot: typeof RallyRotationLib = node ? require!('../rally/rotation.js') : root.RallyRotation;
  const PhoneRun: typeof PhoneRunLib = node ? require!('../phonerun.js') : root.PhoneRun;
  const B: typeof ResultsBookLib = node ? require!('./resultsbook.js') : root.ResultsBook;
  const D: typeof StageDeskLib = node ? require!('../hall/stagedesk.js') : root.StageDesk;
  type Book = ReturnType<typeof ResultsBookLib.make>;
  type Row = SF.RallyStandingRow;
  const { esc } = T;
  /** how the pages are looked at */
  interface View {
    by: 'overall' | 'class' | 'group';
    /** '' all, a class id, 'junior', or 'tag:' and another driver tag */
    only: string;
    find: string;
    stage: number;
    cell: 'stage' | 'measured' | 'all';
    /** the table of the championship */
    champ: string;
  }

  /** the live screens this page can be put on (null: this is not the rally that is open), the one that is chosen, and what each shows now */
  interface Casts {
    screens: { id: string; name: string; stage: number | null }[];
    chosen: string;
  }

  // ---- pieces ----
  const stamp = (b: Book) => `<span class="rq-stamp${b.isFinal ? ' rq-final' : ''}">${b.isFinal ? 'Final' : 'Provisional'}</span>`;
  const cls = (b: Book, id: string) => {
    const c = b.classOf(id);
    const m = root.RallyArt ? root.RallyArt.mark({ id: c?.id }) : '';
    return c ? `<span class="rq-cls${m ? ' ra-on' : ''}" style="--kc:${colour(c.colour)}">${m}${esc(c.name)}</span>` : '';
  };
  const colour = (c: string | undefined) => (/^#[0-9a-f]{3,8}$/i.test(c || '') ? c! : '#8a93a0');
  const plate = (no: unknown) => `<span class="rq-no">${esc(no)}</span>`;
  const who = (b: Book, id: string, car = true) => {
    const e = b.entry(id);
    return e ? `<div class="rq-who">${plate(e.no)}<span><b>${esc(T.nameOf(e))}</b>${e.tags.includes('junior') ? ' <span class="rq-jr" title="Junior">JR</span>' : ''}${e.tags.filter(t => t !== 'junior').map(t => ` <span class="rq-tag">${esc(t)}</span>`).join('')}${car ? `<small>${esc(e.carName || '')}</small>` : ''}</span></div>` : ''; // prettier-ignore
  };
  const tie = (b: Book, r: Row) => (r.tie ? `<span class="rq-tag rq-tie" title="Equal totals: decided by the ${esc(B.TIE[r.tie.decidedBy])}">${esc(b.tieText(r))}</span>` : ''); // prettier-ignore
  const seg = (name: string, list: [string, string][], on: string, label: string) =>
    `<span class="rq-seg" role="group" aria-label="${esc(label)}">${list.map(([id, t]) => `<button type="button" class="btn" data-${name}="${esc(id)}" aria-pressed="${id === on}">${t}</button>`).join('')}</span>`; // prettier-ignore
  const empty = (icon: string, title: string, text: string) =>
    `<div class="rq-empty"><span class="rq-tile">${T.ico(icon, 22)}</span><div><h3>${esc(title)}</h3><p>${esc(text)}</p></div></div>`;
  const note = (icon: string, lead: string, more: string, use: string) =>
    `<div class="rq-note"><span class="rq-tile">${T.ico(icon, 20)}</span><p class="rq-lead">${esc(lead)}</p><p class="rq-more">${esc(more)}</p>${use ? `<p class="rq-use">${T.ico('arrow', 14)}<span>${esc(use)}</span></p>` : ''}</div>`; // prettier-ignore
  const head = (b: Book, title: string, right = '') =>
    `<div class="rq-head"><h1>${esc(title)}</h1><button type="button" class="ru-help" data-hlp-open="${title === 'Final check' ? 'finalcheck' : 'results'}" aria-label="Help: ${esc(title)}" title="Help">?</button>${stamp(b)}<span class="rq-sub">${esc(b.sub())} · updated ${T.hm(b.wall)}</span>${right ? `<span class="rq-r">${right}</span>` : ''}</div>`;
  const posCls = (r: Row) => (r.pos !== null && !r.block && r.pos <= 3 ? ` rq-p${r.pos}` : '');
  const label = (r: Row) => r.label || '–';
  const lead = (r: Row) => (r.pos === 1 && !r.block ? ' rq-leader' : r.block ? ' rq-part' : '');
  // the heading of a block of groups that ran other stages, before its first row
  function blockRow(b: Book, st: SF.RallyStandings, rows: readonly Row[], i: number, cols: number): string {
    const r = rows[i],
      block = r.block && (!i || rows[i - 1].block !== r.block) ? st.blocks.find(x => x.id === r.block) : null;
    return block ? `<tr class="rq-blk"><td colspan="${cols}">${esc(b.blockText(block))}</td></tr>` : '';
  }
  const gap = (b: Book, r: Row) => (r.pos === null ? '–' : r.progress !== null ? r.progress : r.pos === 1 ? '–' : b.gap(r.gapUs));
  const front = (b: Book, r: Row) => (r.pos === null || r.gapFrontUs === null ? '–' : b.gap(r.gapFrontUs));
  // the gap columns the rulebook asks for (Gaps to): the leader, the car in front, or both
  const gapHeads = (b: Book) => { const to = b.cfg.results.gapsTo; return [...(to === 'carInFront' ? [] : ['Gap']), ...(to === 'leader' ? [] : ['To car in front'])]; }; // prettier-ignore
  const gapCells = (b: Book, r: Row) => gapHeads(b).map(h => (h === 'Gap' ? gap(b, r) : front(b, r)));
  const totalHead = (b: Book) => (b.partial && !b.notYet ? `Total (${T.plural(b.sc.standings.after, 'stage')})` : 'Total');
  const filterOf = (v: View): SF.RallyFilter | undefined =>
    v.only === 'junior'
      ? { tag: 'junior' }
      : v.only.startsWith('tag:')
        ? { tag: v.only.slice(4) }
        : v.only
          ? { classId: v.only }
          : undefined;
  const found = (b: Book, v: View, id: string) => {
    const q = v.find.trim().toLowerCase(),
      e = b.entry(id);
    return !q || `${e?.no} ${e?.driverName} ${e?.carName}`.toLowerCase().includes(q);
  };
  const only = (b: Book, v: View, juniors = true) => {
    const list: [string, string][] = [['', 'All'], ...b.event.classes.map((c): [string, string] => [c.id, esc(c.name)])];
    if (juniors && B.juniors(b.event)) list.push(['junior', 'Juniors']);
    if (juniors) for (const t of B.tags(b.event)) list.push(['tag:' + t, esc(B.tagLabel(t))]);
    return seg('only', list, v.only, 'Which cars');
  };
  const runCell = (entryId: string, stage: number) => `data-run="${esc(`${entryId}@${stage}`)}" tabindex="0" role="button"`;

  // ---- 1 standings ----
  function overall(b: Book, v: View): string {
    const st = b.standings(filterOf(v)),
      rows = st.rows.filter(r => found(b, v, r.entryId));
    if (!rows.length) return `<div class="rq-box">${empty('search', 'No car found', 'Try another name, car or number, or show all classes.')}</div>`; // prettier-ignore
    const body = rows
      .map(
        (r, i) =>
          `${blockRow(b, st, rows, i, 9 + gapHeads(b).length)}<tr class="rq-row${posCls(r)}${lead(r)}" data-car="${esc(r.entryId)}"><td class="rq-pos">${esc(label(r))}</td><td>${who(b, r.entryId)}</td><td>${cls(b, r.classId)}</td><td>${r.groupId ? `<span class="rq-grp">${esc(r.groupId)}</span>` : ''}</td><td class="rq-n">${r.done}/${b.event.stages.length}</td><td class="rq-n rq-dim">${b.total(r.soFarUs)}</td><td class="rq-n rq-dim">${b.penaltyUs(r.entryId) ? b.gap(b.penaltyUs(r.entryId)) : '–'}</td><td class="rq-n rq-strong">${r.done ? b.total(r.totalUs) : '–'}${tie(b, r)}</td>${gapCells(
            b,
            r
          )
            .map(x => `<td class="rq-n rq-dim">${x}</td>`)
            .join('')}<td class="rq-n">${r.block || r.classPos === null ? '–' : r.classPos}</td></tr>`
      )
      .join('');
    const rule = b.cfg.results.tieBreaks.map(x => B.TIE[x]).filter((x, i) => x !== 'shared place' || !i);
    return `<div class="rq-box"><div class="rq-scroll"><table class="rq-t"><thead><tr><th>Pos</th><th>Car · driver</th><th>Class</th><th>Group</th><th class="rq-n">Stages</th><th class="rq-n">So far</th><th class="rq-n" title="Penalties that count, all stages">Pen.</th><th class="rq-n">${esc(totalHead(b))}</th>${gapHeads(b).map(h => `<th class="rq-n">${h}</th>`).join('')}<th class="rq-n">In class</th></tr></thead><tbody>${body}</tbody></table></div><footer>${T.plural(b.cars, 'car')} · ${T.plural(b.drivers, 'driver')} · tie-break: ${esc(rule.join(', then '))} · max time ${b.time(b.cfg.run.maxTimeSec * 1e6)} · times to ${(10 ** -b.how.dp!).toFixed(b.how.dp)} s</footer></div>`; // prettier-ignore
  }
  function classTable(b: Book, classId: string, v: View): string {
    const c = b.classOf(classId)!,
      st = b.standings({ classId }),
      rows = st.rows.filter(r => found(b, v, r.entryId));
    return `<div class="rq-box rq-kc" style="--kc:${colour(c.colour)}"><header><b>${esc(c.name)}</b><small>${T.plural(st.rows.length, 'car')}</small><span class="rq-r">${stamp(b)}</span></header><table class="rq-t"><tbody>${rows.map(r => `<tr class="rq-row${posCls(r)}${r.block ? ' rq-part' : ''}" data-car="${esc(r.entryId)}"><td class="rq-pos">${r.block ? '–' : esc(label(r))}</td><td>${who(b, r.entryId, false)}</td><td class="rq-n rq-strong">${r.done ? b.total(r.totalUs) : '–'}</td><td class="rq-n rq-dim">${r.block ? `${esc(r.progress)} · ${esc(r.groupId || '')}` : gapCells(b, r)[0]}</td></tr>`).join('') || '<tr><td class="rq-dim">No car.</td></tr>'}</tbody></table></div>`; // prettier-ignore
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
      c.status !== null ? `<td class="rq-n${c.stageWin ? ' rq-win' : ''}${c.status !== 'ok' ? ' rq-red' : ''}" ${runCell(r.entryId, c.stage)}>${esc(c.shown)}${marks(c)}</td>` : `<td class="rq-n rq-dim">${c.live ? live(b, c) : now?.stage === c.stage && now.next[0] === r.entryId ? 'next' : '·'}</td>`; // prettier-ignore
    return `<div class="rq-box"><header><b>Group ${esc(id)}</b><small>${esc(sub)}</small><span class="rq-r">${stamp(b)}</span></header><div class="rq-scroll"><table class="rq-t"><thead><tr><th>In group</th><th>Car · driver</th><th>Class</th>${cols.map(c => `<th class="rq-n" title="${esc(b.stageOf(c.stage).name)}">S${c.stage}</th>`).join('')}<th class="rq-n">${esc(totalHead(b))}</th><th class="rq-n">Overall</th><th class="rq-n">Gap in group</th></tr></thead><tbody>${rows.map(r => `<tr class="rq-row${r.pos !== null && r.pos <= 3 ? ` rq-p${r.pos}` : ''}"><td class="rq-pos">${r.pos ?? '–'}</td><td>${who(b, r.entryId)}</td><td>${cls(b, r.classId)}</td>${cols.map(c => cell(r, r.cells.find(x => x.stage === c.stage)!)).join('')}<td class="rq-n rq-strong">${r.done ? b.total(r.totalUs) : '–'}</td><td class="rq-n">${r.overallPos === null ? '–' : r.block ? esc(r.block + r.overallPos) : 'P' + r.overallPos}</td><td class="rq-n rq-dim">${r.pos === null || r.pos === 1 ? '–' : b.gap(r.gapUs)}</td></tr>`).join('')}</tbody></table></div></div>`; // prettier-ignore
  }
  function standings(b: Book, v: View): string {
    const groups = b.event.groups.filter(g => b.event.entries.some(e => e.groupId === g.id)),
      other = b.sc.standings.blocks.filter(x => x.id),
      ways: [string, string][] = [['overall', 'Overall'], ['class', 'Per class'], ...(groups.length ? [['group', 'Per group'] as [string, string]] : [])]; // prettier-ignore
    const more = [
      b.notYet,
      'They change the moment a run ends.',
      b.partial && other.length ? `While the groups run different stages, Pos compares cars on the same ${T.plural(b.sc.standings.after, 'stage')}; ${other.flatMap(x => x.groups).length > 1 ? 'groups' : 'group'} ${B.list(other.flatMap(x => x.groups))} ${other.flatMap(x => x.groups).length > 1 ? 'are ranked in their own blocks' : 'is ranked in its own block'}.` : '', // prettier-ignore
      `A tie is decided by the ${B.TIE[b.cfg.results.tieBreaks[0]]} (rulebook).`
    ];
    const body =
      v.by === 'class'
        ? `<div class="rq-three">${b.event.classes.map(c => classTable(b, c.id, v)).join('')}</div>`
        : v.by === 'group' && groups.length
          ? `<div class="rq-stack">${groups.map(g => groupTable(b, g.id, v)).join('')}</div>`
          : overall(b, v);
    return `${head(b, 'Standings')}${note('lines', 'The standings add up every stage time, max times and penalties included. Lowest total wins.', more.filter(Boolean).join(' '), v.by === 'group' ? 'Click a time for the run detail.' : 'Click a car for its runs. The hall screens show the same table.')}
<div class="rq-strip">${seg('by', ways, v.by, 'How to list')}${v.by === 'overall' ? only(b, v) : ''}<span class="rq-r"><label class="rq-find">${T.ico('search')}<input type="search" data-find placeholder="Find a car" aria-label="Find a car" value="${esc(v.find)}"></label><button type="button" class="btn ghost" data-page="export">${T.ico('down')}Export…</button></span></div>${body}`; // prettier-ignore
  }

  // ---- 2 the stage matrix ----
  const marks = (c: Pick<SF.RallyMatrixCell, 'marks' | 'status'>) =>
    `${c.status === 'MT' ? '<span class="rq-mt">MT</span>' : ''}${c.marks.M ? '<span class="rq-mk rq-m" title="Manual time">M</span>' : ''}${c.marks.R ? '<span class="rq-mk rq-rr" title="Re-run">R</span>' : ''}${c.marks.edited ? '<span class="rq-mk rq-e" title="Edited time">E</span>' : ''}`; // prettier-ignore
  const LIVE: Record<string, string> = { CarCalled: 'called', Practice: 'practice', Ready: 'ready', Countdown: 'countdown', JumpStart: 'jump start', Void: 're-run' }; // prettier-ignore
  function live(b: Book, c: SF.RallyMatrixCell): string {
    const d = b.sc.view.desks.find(x => x.stage === c.stage),
      inner =
        c.live === 'Running'
          ? `${T.live(`clock-${c.stage}`)}${d && d.laps > 1 ? ` · lap ${Math.min(d.lap, d.laps)}/${d.laps}` : ''}`
          : esc(LIVE[c.live || ''] || '');
    return inner ? `<span class="rq-live" style="--sc:${T.colourOf(b.stageOf(c.stage))}">${inner}</span>` : '—';
  }
  // the effects of the game systems in a cell: counted ones as letters, the ones on Show only as dashed badges (they are never added)
  const letters = (r: SF.RallyResult | null, b: Book) => {
    const e = b.effectsOf(r),
      of = (list: SF.RallyEffect[]) => [...new Set(list.map(x => x.system))];
    return `${of(e.counted).map(s => `<span class="rq-mk rq-fx" title="${esc(e.counted.filter(x => x.system === s).map(x => `${x.label} ${b.gap(x.us)}`).join(', '))}">${esc(B.SYSTEM[s]?.[0] || '?')}</span>`).join('')}${of(e.shown).map(s => `<span class="rq-mk rq-show" title="Show only, not counted: ${esc(e.shown.filter(x => x.system === s).map(x => `${x.label} ${b.gap(x.us)}`).join(', '))}">${esc(B.SYSTEM[s]?.[0] || '?')}</span>`).join('')}`; // prettier-ignore
  };
  function matrixCell(b: Book, r: SF.RallyMatrix['rows'][number], c: SF.RallyMatrixCell, v: View, fx: boolean): string {
    if (c.status === null) return c.live ? `<td class="rq-c rq-on">${live(b, c)}</td>` : `<td class="rq-c rq-nx">—</td>`;
    const res = b.resultOf(r.entryId, c.stage),
      cl = `rq-c${c.stageWin ? ' rq-w' : c.classStageWin ? ' rq-cw' : ''}${c.status !== 'ok' ? ' rq-red' : ''}${c.tieDecided ? ' rq-td' : ''}`,
      title = [`Car ${r.no} on Stage ${c.stage}`, res?.reason ? B.REASON[res.reason] || res.reason : '', c.tieDecided ? 'this time decided the tie' : ''].filter(Boolean).join(' · '), // prettier-ignore
      attrs = `class="${cl}" ${runCell(r.entryId, c.stage)} title="${esc(title)}"`,
      sup = c.pos ? `<sup>${c.pos}</sup>` : '';
    if (!fx || v.cell === 'stage' || !res) return `<td ${attrs}>${esc(c.shown)}${marks(c)}${fx ? letters(res, b) : ''}${sup}</td>`;
    if (v.cell === 'measured') return `<td ${attrs}>${res.measuredUs === null ? esc(c.shown) : b.time(res.measuredUs)}${marks(c)}</td>`;
    const e = b.effectsOf(res);
    return `<td ${attrs}><span class="rq-fx3"><small>${res.measuredUs === null ? '—' : b.time(res.measuredUs)}</small><em>${e.counted.map(x => esc(`${b.gap(x.us)} ${x.label.toLowerCase()}`)).join('<br>')}${e.shown.map(x => `<i>${esc(`(${b.gap(x.us)}) ${x.label.toLowerCase()}`)}</i>`).join('')}</em><b>${esc(c.shown)}${marks(c)}${letters(res, b)}</b></span></td>`; // prettier-ignore
  }
  function matrix(b: Book, v: View): string {
    const m = b.matrix(filterOf(v)),
      fx = b.systems.length > 0,
      st = m.standings,
      first = (id: string | null) => (b.name(id) || '').split(' ')[0],
      cols = 5 + m.columns.length;
    const heads = m.columns
      .map(c => `<th><button type="button" class="rq-sth" data-stage-page="${c.stage}" title="Open the results of this stage">${T.tile(b.stageOf(c.stage), 'sm')} ${esc(b.stageOf(c.stage).name)}</button><small>${c.best !== null ? `${esc(first(c.bestEntry))} ${b.time(c.best)} · ` : ''}${T.plural(c.runs, 'run')}</small></th>`)
      .join(''); // prettier-ignore
    const rows = m.rows
      .map(
        (r, i) =>
          `${blockRow(b, st, m.rows, i, cols)}<tr class="rq-row${posCls(r)}${lead(r)}" style="--kc:${colour(b.classOf(r.classId)?.colour)}"><td class="rq-l rq-pos">${esc(label(r))}</td><td class="rq-l"><div class="rq-who">${plate(r.no)}<b>${esc(b.name(r.entryId))}</b>${cls(b, r.classId)}</div></td>${r.cells.map(c => matrixCell(b, r, c, v, fx)).join('')}<td class="rq-dim">${b.total(r.soFarUs)}</td><td class="rq-tot">${r.done ? b.total(r.totalUs) : '–'}</td><td class="rq-dim">${gap(b, r)}${tie(b, r)}</td></tr>`
      )
      .join('');
    const legend = [
      '<span><i class="rq-lw"></i>Stage win</span>',
      '<span><i class="rq-lc"></i>Class stage win (class colour)</span>',
      '<span><span class="rq-mt">MT</span>Max time (breakdown or not finished)</span>',
      '<span><span class="rq-mk rq-m">M</span>Manual time</span>',
      '<span><span class="rq-mk rq-rr">R</span>Re-run</span>',
      '<span><sup>3</sup>stage position</span>',
      ...(fx ? b.systems.map(s => `<span><span class="rq-mk ${b.cfg.game[s].mode === 'clock' ? 'rq-fx' : 'rq-show'}">${B.SYSTEM[s][0]}</span>${esc(B.SYSTEM[s][1])}${b.cfg.game[s].mode === 'show' ? ', show only' : ''}</span>`) : []) // prettier-ignore
    ].join('');
    return `${head(b, 'Stage matrix')}<div class="rq-box"><header><b>${esc(b.event.name)}</b>${b.notYet ? `<small>${esc(b.notYet)}</small>` : ''}${fx ? `<small>${esc(b.systemsText())}</small>` : ''}<span class="rq-r">${fx ? seg('cell', [['stage', 'Stage time'], ['measured', 'Measured'], ['all', 'All three']], v.cell, 'What a cell shows') : ''}${only(b, v, false)}</span></header><div class="rq-scroll"><table class="rq-mx"><thead><tr><th class="rq-l">Pos</th><th class="rq-l">Car · driver</th>${heads}<th>So far</th><th>Total${b.partial && !b.notYet ? `<small>${T.plural(st.after, 'stage')}</small>` : ''}</th><th>Gap</th></tr></thead><tbody>${rows}</tbody></table></div><footer class="rq-legend">${legend}${fx ? '<span>Effects never change track power: time only.</span>' : ''}</footer></div>`; // prettier-ignore
  }

  // ---- 3 stage results ----
  // Show on Screen 2: the results of this stage on a live screen, until they are taken off it
  function castHtml(c: Casts | null | undefined, stage: number): string {
    if (!c) return '';
    if (!c.screens.length) return `<button type="button" class="btn rq-cast" data-do="screens" title="There is no live screen yet: make one first">${T.ico('cast')}Show on a screen</button>`; // prettier-ignore
    const s = c.screens.find(x => x.id === c.chosen) || c.screens[0],
      on = s.stage === stage;
    return `${c.screens.length > 1 ? `<select data-pick="cast" aria-label="Which live screen">${c.screens.map(x => `<option value="${esc(x.id)}"${x === s ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select>` : ''}<button type="button" class="btn rq-cast" data-cast="${esc(s.id)}" data-on="${on ? '' : '1'}" aria-pressed="${on}" title="${on ? 'The screen goes back to its own layout' : `${esc(s.name)} shows this until you take it off`}">${T.ico('cast')}${on ? 'Take off' : 'Show on'} ${esc(s.name)}</button>`; // prettier-ignore
  }
  function stage(b: Book, v: View, casts?: Casts | null): string {
    const s = b.stageOf(v.stage),
      f = filterOf(v),
      rows = b.stageRows(v.stage, f),
      ran = D.ranOf(b.sc, v.stage),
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
      [r.classPos === 1 && r.status === 'ok' ? `<span class="rq-pill" title="The fastest of its class on this stage">Fastest ${esc(b.classOf(r.classId)?.name)}</span>` : '', `<span class="rq-hint">${esc(b.noteOf(r))}</span>`].filter(Boolean).join(' '); // prettier-ignore
    const body = rows.length
      ? `<div class="rq-scroll"><table class="rq-t"><thead><tr><th>Pos</th><th>Car · driver</th><th>Class</th>${Array.from({ length: splits }, (_, k) => `<th class="rq-n">${splitName(k)}</th>`).join('')}${fx ? '<th class="rq-n">Measured</th><th class="rq-n">Effects</th>' : ''}<th class="rq-n">Stage time</th><th class="rq-n">Gap</th><th class="rq-n">In class</th><th>Note</th></tr></thead><tbody>${rows
          .map(r => {
            const e = b.effectsOf(r.result);
            return `<tr class="rq-row${r.pos !== null && r.pos <= 3 ? ` rq-p${r.pos}` : ''}" ${runCell(r.entryId, v.stage)}><td class="rq-pos">${r.pos ?? '–'}</td><td>${who(b, r.entryId)}</td><td>${cls(b, r.classId)}</td>${r.splits.map(x => `<td class="rq-n${x.best ? ' rq-win' : ' rq-soft'}">${x.us === null ? '—' : b.time(x.us)}</td>`).join('')}${fx ? `<td class="rq-n rq-soft">${b.time(r.measuredUs)}</td><td class="rq-n rq-fxt">${e.counted.map(x => `<span class="rq-fxb">${esc(x.label)} ${esc(b.gap(x.us))}</span>`).join('') || (e.shown.length ? '' : '–')}${e.shown.map(x => `<span class="rq-dash" title="Show only, not counted">${esc(x.label)} ${esc(b.gap(x.us))}</span>`).join('')}</td>` : ''}<td class="rq-n rq-strong${r.pos === 1 && r.status === 'ok' ? ' rq-win' : ''}${r.status !== 'ok' ? ' rq-red' : ''}">${r.us === null ? esc(r.status) : b.time(r.us)}${marks(r)}</td><td class="rq-n rq-dim">${r.us === null || r.us === leader ? '–' : b.gap(r.gapUs)}</td><td class="rq-n">${r.classPos ?? '–'}</td><td>${notes(r)}</td></tr>`;
          })
          .join('')}</tbody></table></div>` // prettier-ignore
      : empty('clock', 'No car has run this stage yet', 'The results appear here the moment the first run ends.');
    const foot = [`Stage ${s.stage} · ${s.name}`, T.stageText(c), `${s.lengthM} m`, src ? `timed by ${src.name}` : '', `${ran.n} of ${ran.of} runs`, rec ? `record ${b.time(rec.us)} (${[rec.name, T.day(rec.date, true)].filter(Boolean).join(', ')})` : '', best ? `stage best tonight ${b.time(best.us)} (${best.entryIds.map(b.name).join(', ')})` : ''].filter(Boolean).join(' · '); // prettier-ignore
    return `${head(b, 'Stage results')}<div class="rq-box"><header>${seg('stage', b.event.stages.map((x): [string, string] => [String(x.stage), `${T.tile(x, 'sm')} ${esc(x.name)}`]), String(v.stage), 'Which stage')}<span class="rq-r">${only(b, v, false)}${castHtml(casts, v.stage)}</span></header>${body}<footer>${esc(foot)}</footer></div>`; // prettier-ignore
  }

  // ---- 4 the Director's final check ----
  const LEVEL = { ok: ['ok', 'check', 'Checked'], look: ['look', 'alert', 'Look at this'], block: ['block', 'ban', 'Stops the publication'] } as const; // prettier-ignore
  function changes(b: Book): string {
    const list = b.changes();
    if (!list.length) return '';
    return `<section class="rq-changes"><header><b>Your changes · ${list.length}</b><span>What the Director changed tonight, with the reason</span></header>${list
      .map(c => {
        const e = b.entry(c.line.entryId),
          up = c.before !== null && Number(c.before) > Number(c.now),
          down = c.before !== null && Number(c.before) < Number(c.now),
          place = (x: string) => (/^\d/.test(x) ? 'P' + x : x || '–');
        return `<button type="button" class="rq-ch" data-run="${esc(c.line.runId)}" title="Open this run"><span class="rq-kind">${esc(c.kind)}</span>${plate(e?.no ?? '?')}<span><b>${esc(T.nameOf(e))}</b><small>${esc(`Stage ${c.line.stage}: ${c.words} · ${T.hm(c.line.wall)}`)}</small></span><span class="rq-mv${up ? ' rq-up' : down ? ' rq-down' : ''}" title="${c.before === null ? 'The place now' : 'The place without this change, and with it'}">${c.before === null ? '' : `${esc(place(c.before))} → `}${esc(place(c.now))}</span></button>`;
      })
      .join('')}<p>A change is undone in the audit trail; the old value is always kept there. <button type="button" class="rq-link" data-do="audit">Open the audit trail</button></p></section>`; // prettier-ignore
  }
  function ties(b: Book): string {
    return b
      .ties()
      .map((t, n) => {
        const partOf = (r: Row) => t.parts.findIndex(p => p.includes(r)),
          stages = [...new Set(t.cuts.flatMap(c => c.stage ?? []))],
          rules = [...new Set(t.cuts.map(c => c.rule))].map(x => B.TIE[x]),
          shared = t.parts.filter(p => p.length > 1),
          places = shared.map(p => `${b.listed(p.map(r => r.no))} share ${(p[0].block || 'P') + p[0].pos}`).join('; ');
        const cards = t.rows.map(r => {
          const won = !partOf(r) && t.cuts.length > 0,
            at = stages.map(s => ({ s, us: b.stageRows(s).find(x => x.entryId === r.entryId)?.us }));
          return `<div class="rq-tiec${won ? ' rq-won' : ''}"><div class="rq-who">${plate(r.no)}<b>${esc(b.name(r.entryId))}</b>${cls(b, r.classId)}</div><dl><dt>Total</dt><dd>${b.total(r.totalUs)}</dd>${at.map(x => (x.us === undefined ? '' : `<dt>Stage ${x.s}</dt><dd${won && x.s === t.stage ? ' class="rq-dec"' : ''}>${b.time(x.us)}</dd>`)).join('')}</dl><span class="rq-res">${r.pos === null ? '–' : (r.block || 'P') + r.pos} · class ${r.classPos === null ? '–' : 'P' + r.classPos}</span></div>`;
        });
        // (between two cars: equal, and when a rule put the one before the other by how much)
        const between = (r: Row, next: Row) => {
          const c = partOf(r) === partOf(next) ? null : t.cuts[partOf(r)];
          return `<span class="rq-eq">=${c && c.diffUs !== null ? `<small>${esc(b.gap(c.diffUs).replace('+', ''))} on S${c.stage}</small>` : ''}</span>`;
        };
        const title = !t.cuts.length ? 'A tie, shared' : shared.length ? 'A tie, partly shared' : 'A tie, decided',
          how = t.cuts.length ? `<b>${esc(b.listed(rules))}</b> ${rules.length > 1 ? 'decide' : 'decides'}${places ? ` · cars ${esc(places)}` : ''}` : `<b>${esc(B.TIE.shared)}</b>`;
        return `<section class="rq-tiebox"${n ? '' : ' id="rq-ties"'}><header><b>${title}</b><span>Equal totals of ${b.total(t.totalUs)} · rulebook: ${how}</span></header><div class="rq-tieg">${cards.map((c, i) => (i ? between(t.rows[i - 1], t.rows[i]) : '') + c).join('')}</div></section>`;
      })
      .join(''); // prettier-ignore
  }
  function top(b: Book, n = 10): string {
    const rows = b.sc.standings.rows.slice(0, n);
    return `<div class="rq-box"><header><b>${b.isFinal ? 'Final standings' : 'Standings'}</b><span class="rq-r">${stamp(b)}</span></header><table class="rq-t rq-small"><tbody>${rows.map(r => `<tr class="rq-row${posCls(r)}" data-car="${esc(r.entryId)}"><td class="rq-pos">${esc(label(r))}</td><td><div class="rq-who">${plate(r.no)}<b>${esc(b.name(r.entryId))}</b>${tie(b, r)}</div></td><td>${cls(b, r.classId)}</td><td class="rq-n rq-strong">${r.done ? b.total(r.totalUs) : '–'}</td><td class="rq-n rq-dim">${gap(b, r)}</td></tr>`).join('')}</tbody></table><footer>${b.notYet ? `${esc(b.notYet)} ` : ''}${b.stageWins().length ? `Stage wins: ${b.stageWins().map(w => `${esc(b.name(w.entryId))} ${w.stages.length}`).join(' · ')}` : 'No stage has been won yet.'}</footer></div>`; // prettier-ignore
  }
  function check(b: Book, more: { readOnly?: string; unsaved?: number } = {}): string {
    const rows = b.checkRows(),
      stop = b.blocked(),
      last = b.published(),
      end = b.protestEnd(),
      ready = b.event.state === 'provisional' && !stop.length && !more.unsaved,
      open = b.event.protests.filter(p => p.open),
      gone = Rot.excluded(b.results),
      waits = b.event.entries.filter(e => e.checkIn === 'in' && !gone.has(e.entryId)).flatMap(e => (e.pending || []).map(p => ({ e, p })));
    const intro = b.isFinal
      ? 'The event is locked. A time can only change after "Unlock", and that is written in the audit trail. Live screens and exports say Final.'
      : 'Final locks the event: times can then only change with "Unlock", which is logged. Live screens and exports switch from Provisional to Final.' +
        (b.cfg.results.finalAfter !== 'lastRun'
          ? ''
          : b.event.unlocked
            ? ' You unlocked this result, so it stays provisional until you publish it again.'
            : ' With this rulebook Hall Control does it by itself after the last run, once nothing below stands in the way.');
    const go = { matrix: ['page', 'matrix', 'Open the matrix'], audit: ['do', 'audit', 'Open the audit trail'], ties: ['do', 'ties', 'See the ties'] } as const; // prettier-ignore
    const lines = rows
      .map(r => {
        const [c, icon, word] = LEVEL[r.level],
          g = r.go ? go[r.go] : null;
        return `<div class="rq-ck" data-check="${esc(r.id)}" data-level="${r.level}"><span class="rq-dot rq-${c}" role="img" aria-label="${word}" title="${word}">${T.ico(icon, 15)}</span><div><b>${esc(r.title)}</b><small>${esc(r.text)}</small></div><div class="rq-ckr">${r.count === '' ? '' : `<span class="rq-num">${esc(r.count)}</span>`}${g ? `<button type="button" class="btn sm ghost" data-${g[0]}="${g[1]}">${g[2]}</button>` : ''}${r.id === 'protests' && !b.isFinal && !more.readOnly ? '<button type="button" class="btn sm ghost" data-do="protest">Note a protest…</button>' : ''}</div></div>`;
      })
      .join(''); // prettier-ignore
    const protests = open.length ? `<section class="rq-protests">${open.map(p => `<div><span>${esc(p.text)}</span>${more.readOnly ? '' : `<button type="button" class="btn sm" data-protest="${esc(p.id)}">Settled…</button>`}</div>`).join('')}</section>` : ''; // prettier-ignore
    // (a penalty that waited for a next run: after the last run the Director decides)
    const pending = waits.length ? `<section class="rq-protests">${waits.map(({ e, p }) => `<div><span>Car ${esc(e.no)} ${esc(T.nameOf(e))}: ${esc(p.label)}, +${esc(p.sec)} s. It waits for a next run.</span>${more.readOnly || b.isFinal ? '' : `<button type="button" class="btn sm" data-pending="${esc(e.entryId)}|${esc(p.id)}" data-how="apply">Put it on the last run…</button> <button type="button" class="btn sm ghost" data-pending="${esc(e.entryId)}|${esc(p.id)}" data-how="drop">Drop it…</button>`}</div>`).join('')}</section>` : ''; // prettier-ignore
    const status = more.unsaved
      ? `${T.plural(more.unsaved, 'save')} did not work: the results are not stored yet.`
      : b.isFinal
        ? `${last?.by === 'System' ? 'Final by the rulebook, after the last run' : `Published by ${last?.by || 'the Director'}`}${last ? ` · ${T.hm(last.wall)}` : ''}`
        : stop.length
          ? stop.map(x => x.text).join(' ')
          : `Checked ${T.hm(b.wall)}${end !== null && b.cfg.results.protestMin ? ` · protest time closed ${T.hm(end)}` : ''}`;
    const buttons = b.isFinal
      ? `<button type="button" class="btn ghost" data-page="export">${T.ico('down')}Export…</button>${more.readOnly ? '' : `<button type="button" class="btn" data-do="unlock">${T.ico('lock')}Unlock…</button>`}`
      : `<button type="button" class="btn ghost" data-do="pdf">${T.ico('pdf')}Save a provisional PDF</button><button type="button" class="btn" data-page="standings">Keep provisional</button>${more.unsaved ? '<button type="button" class="btn" data-do="retry">Try to save again</button>' : ''}<button type="button" class="btn primary" data-do="publish"${ready && !more.readOnly ? '' : ' disabled'}>${T.ico('lock')}Publish as final</button>`; // prettier-ignore
    return `${head(b, 'Final check')}<div class="rq-two"><div class="rq-fc"><header><div class="rq-eye">Director's final check · ${esc(b.event.name)}</div><h2>${b.isFinal ? 'The results are final' : 'Make the results final'}</h2><p>${esc(intro)}</p>${more.readOnly ? `<p class="rq-warn">${esc(more.readOnly)}</p>` : ''}</header><div>${lines}</div>${pending}${protests}${changes(b)}${ties(b)}<div class="rq-foot"><span class="rq-hint">${esc(status)}</span><div class="rq-r">${buttons}</div></div></div><div>${top(b)}</div></div>`; // prettier-ignore
  }

  // ---- 5 side awards, championship ----
  function awards(b: Book): string {
    const list = b.awardCards(),
      icon: Record<string, string> = { lowestTotal: 'star', mostStageWins: 'flag', fastestStage: 'clock', fewestNotes: 'check' };
    const cards = list.map((a, i) => `<div class="rq-aw"><span class="rq-awt">${T.ico(icon[b.awards()[i].rule] || 'star', 18)}${esc(a.label)}</span><b>${esc(a.names) || 'Nobody yet'}</b><span>${esc(a.who) || 'No car in this award has a total yet.'}</span><span class="rq-num">${esc(a.fact) || '–'}</span><span class="rq-rule">${esc(a.rule)}</span></div>`).join(''); // prettier-ignore
    const best = b.bests();
    const bests = `<div class="rq-box"><header><b>Stage bests</b><small>The fastest of the night, overall and per class</small></header><div class="rq-scroll"><table class="rq-t rq-small"><thead><tr><th>Stage</th><th>Overall</th>${b.event.classes.map(c => `<th>${esc(c.name)}</th>`).join('')}</tr></thead><tbody>${best.map(x => `<tr><td><div class="rq-who">${T.tile(b.stageOf(x.stage), 'sm')}<b>${esc(b.stageOf(x.stage).name)}</b></div></td>${[x.overall, ...b.event.classes.map(c => x.classes[c.id])].map((y, i) => `<td>${y ? `<span class="rq-num${i ? '' : ' rq-win'}">${b.time(y.us)}</span> ${y.entryIds.map(id => `${esc(b.name(id))} <span class="rq-hint">${esc(b.entry(id)?.no)}</span>`).join(', ')}` : '–'}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>`; // prettier-ignore
    return `${head(b, 'Side awards')}${list.length ? `<div class="rq-awards">${cards}</div>` : `<div class="rq-box">${empty('star', 'No side awards', 'The rulebook of this rally has none switched on.')}</div>`}${bests}`;
  }
  function championship(b: Book, v: View): string {
    const c = b.champ();
    if (!c) {
      const text = !b.event.championship ? 'This rally is not a round of a championship.' : b.imaginary ? 'Imaginary cars drove in this rally: a rally on the virtual hall never counts for a championship, a record or a personal best.' : b.roundNo === null ? 'This rally is not a round of its championship any more: the championship has other rounds now. You can change them in Rally Setup, Championships.' : `This rally is round ${b.roundNo} of a championship. Its table is not here yet: the championship has no rounds stored in the app.`; // prettier-ignore
      return `${head(b, 'Championship')}<div class="rq-box">${empty('championship', 'No championship table', text)}</div>`;
    }
    const table = c.tables.find(t => t.id === v.champ) || c.tables[0],
      s = table.season,
      next = c.champ.rounds.filter(r => r.n > c.n).sort((x, y) => x.n - y.n)[0],
      most = Math.max(1, ...s.rows.map(r => r.total)),
      tops = s.cols.map(col => Math.max(...s.rows.map(r => r.cells.find(x => x.n === col.n)?.pts || 0))),
      rules = c.cfg,
      ps = rules.powerStage.on ? c.round.scores.filter(x => x.ps).sort((x, y) => y.ps - x.ps) : [],
      psStage = b.event.powerStage ?? b.event.stages[b.event.stages.length - 1].stage;
    const track = `<div class="rq-season"><div><b>${esc(c.champ.name)}</b><small>Round ${c.n} of ${c.champ.rounds.length}${rules.champ.bestN ? ` · best ${rules.champ.bestN} of ${c.champ.rounds.length} count` : ''}${rules.powerStage.on ? ` · power stage bonus ${rules.powerStage.points.join(' / ')}` : ''}</small></div><ol style="--n:${s.cols.length}">${s.cols.map(col => `<li class="${col.n === c.n ? 'rq-now' : c.open.includes(col.n) ? 'rq-open' : col.state === 'open' ? '' : 'rq-done'}">R${col.n} · ${col.n === c.n ? 'this rally' : esc(T.day(col.date))}${c.open.includes(col.n) ? ' · not final yet' : ''}</li>`).join('')}</ol>${next ? `<div class="rq-next"><small>Next round</small><b>${esc(next.name)}</b><small>${esc(T.day(next.date, true))}</small></div>` : '<div class="rq-next"><small>The last round</small></div>'}</div>`; // prettier-ignore
    const rows = s.rows
      .map(r => {
        const e = c.carOf(r.id);
        return `<tr class="rq-row${r.pos <= 3 ? ` rq-p${r.pos}` : ''}"><td class="rq-pos">${r.pos}</td><td><div class="rq-who">${table.id === 'teams' ? '' : e ? plate(e.no) : '<span class="rq-no rq-none">–</span>'}<b>${esc(c.name(r.id))}</b>${r.tie ? `<span class="rq-tag rq-tie">tie · ${esc({ mostWins: 'most wins', mostSeconds: 'most seconds', bestLast: 'best last result', shared: 'shared' }[r.tie.decidedBy])}</span>` : ''}</div></td>${r.cells.map((x, i) => `<td class="rq-n${x.state === 'score' && x.pts && !x.provisional && x.pts === tops[i] ? ' rq-top' : ''}${(x.n === c.n && !b.isFinal) || (x.provisional && x.state === 'score') ? ' rq-prov' : ''}${x.state === 'score' ? '' : ' rq-dim'}"${x.provisional && x.state === 'score' ? ' title="This round is not final yet: its points do not count"' : ''}>${x.state !== 'score' ? '·' : x.dropped ? `<s title="Dropped: only the best rounds count">${x.pts}</s>` : x.pts}${x.state === 'score' && x.ps ? `<span class="rq-ps">PS +${x.ps}</span>` : ''}${x.n === c.n && table.id !== 'teams' ? pluginPts(c.round.scores.find(y => y.driverId === r.id && (table.id === 'overall' || !rules.champ.perClass || y.classId === table.id))) : ''}</td>`).join('')}<td class="rq-n rq-pts">${r.total}<i style="width:${Math.round((60 * r.total) / most)}px"></i></td><td class="rq-n rq-dim">${r.gap ? '−' + r.gap : '–'}</td></tr>`;
      })
      .join(''); // prettier-ignore
    const foot = [`Points ${rules.champ.points.join('-')}`, ps.length ? `power stage bonus (Stage ${psStage} ${b.stageOf(psStage).name}: ${ps.map(x => `${c.name(x.driverId).split(' ')[0]} ${x.ps}`).join(', ')})` : '', rules.champ.bestN ? `dropped rounds are struck through once more than ${rules.champ.bestN} are driven` : '', `tie: ${rules.champ.tieBreaks.map(x => ({ mostWins: 'most wins', mostSeconds: 'most seconds', bestLast: 'best last result', shared: 'shared' })[x])[0]}`].filter(Boolean).join(' · '); // prettier-ignore
    return `${head(b, 'Championship')}${track}<div class="rq-box"><header><b>Championship · ${esc(table.label)}</b><small>${rules.champ.perClass ? 'Points per class' : 'A driver scores with the best car of the round'}${b.isFinal ? '' : ' · this round is provisional'}</small><span class="rq-r">${c.tables.length > 1 ? seg('champ', c.tables.map((t): [string, string] => [t.id, esc(t.label)]), table.id, 'Which table') : ''}${b.isFinal ? '' : '<button type="button" class="btn sm ghost" data-do="give-points">Give points…</button>'}<button type="button" class="btn sm ghost" data-do="champ-png">${T.ico('screen')}Save image</button><button type="button" class="btn sm ghost" data-do="champ-csv">${T.ico('down')}Save CSV</button></span></header><div class="rq-scroll"><table class="rq-t"><thead><tr><th>Pos</th><th>${table.id === 'teams' ? 'Team' : 'Driver'}</th>${s.cols.map(col => `<th class="rq-n" title="${esc(col.name)}">R${col.n}${col.n === c.n ? ' · this rally' : ''}</th>`).join('')}<th class="rq-n">Points</th><th class="rq-n">Gap</th></tr></thead><tbody>${rows}</tbody></table></div>${c.openText ? `<p class="rq-hint rq-notfinal">${esc(c.openText)}</p>` : ''}<footer>${esc(foot)}</footer></div>${pluginBox(b, c.round.scores, c.name)}`; // prettier-ignore
  }
  // the points of a rule plugin: beside the round, and each with its reason (the Director can take one off)
  const signed = (n: number) => (n < 0 ? '−' : '+') + Math.abs(n);
  const byDirector = (x: SF.RallyPointsRuling) => x.id.startsWith(Ruling.GIVEN);
  function pluginPts(s: SF.RallyRoundScore | undefined): string {
    const all = (s?.rules || []).filter(x => !x.removed),
      sum = (list: typeof all, mark: string) => (list.length ? `<span class="rq-ps" title="${esc(list.map(x => `${x.label} ${signed(x.pts)}`).join(', '))}">${mark} ${signed(Math.round(list.reduce((n, x) => n + x.pts, 0) * 100) / 100)}</span>` : ''); // prettier-ignore
    return (
      sum(
        all.filter(x => !byDirector(x)),
        'PL'
      ) + sum(all.filter(byDirector), 'DIR')
    );
  }
  function pluginBox(b: Book, scores: readonly SF.RallyRoundScore[], name: (id: string) => string): string {
    const rows = scores.flatMap(s => (s.rules || []).map(x => ({ s, x })));
    if (!rows.length) return '';
    return `<div class="rq-box"><header><b>${rows.every(r => byDirector(r.x)) ? 'Points from the Director' : rows.some(r => byDirector(r.x)) ? 'Points from a plugin and the Director' : 'Points from a plugin'}</b><small>${[rows.some(r => !byDirector(r.x)) ? 'PL' : '', rows.some(r => byDirector(r.x)) ? 'DIR' : ''].filter(Boolean).join(' and ')} in the table; on top of the points of the place</small></header><div class="rq-scroll"><table class="rq-t rq-small"><thead><tr><th>Driver</th><th>Why</th><th class="rq-n">Points</th><th></th></tr></thead><tbody>${rows.map(({ s, x }) => `<tr class="rq-row${x.removed ? ' rq-dim' : ''}"><td>${esc(name(s.driverId))}</td><td>${esc(x.label)}</td><td class="rq-n">${x.removed ? `<s>${signed(x.pts)}</s>` : signed(x.pts)}</td><td>${b.isFinal ? '' : `<button type="button" class="btn sm ghost" data-points="${esc(x.id)}" data-how="${x.removed ? 'on' : 'off'}">${x.removed ? 'Let them count…' : 'Take off…'}</button>`}</td></tr>`).join('')}</tbody></table></div></div>`; // prettier-ignore
  }

  // how an effect came to its time (phonerun.ts: the phone of the racer says it in the same words)
  const how = (b: Book, stageNo: number, x: SF.RallyEffect): string => PhoneRun.how(b.cfg, b.stageOf(stageNo).surface, x, b.event.seed);
  // the laps of a run, with where the puncture was
  function lapsOf(b: Book, stageNo: number, r: SF.RallyResult): string {
    const laps = r.laps || [],
      cross = b.stageOf(stageNo).type === 'crossover',
      hit = (r.effects || []).find(x => x.kind === 'puncture' && typeof x.detail.pointUs === 'number')?.detail.pointUs as
        number | undefined;
    if (hit === undefined || laps.length < 2) return '';
    const at = laps.findIndex(l => l.cumUs !== null && hit < l.cumUs);
    const lane = (i: number) => ((i % 2 === 0) === (b.stageOf(stageNo).crossoverStartLane !== 2) ? 1 : 2);
    return `<div class="rq-lp">${laps.map((l, i) => { const from = i ? laps[i - 1].cumUs : 0; return `<div${i === at ? ' class="rq-hit"' : ''}><small>${cross ? `Lap ${Math.floor(i / 2) + 1} · lane ${lane(i)}` : `Lap ${i + 1}`}</small><b>${l.cumUs === null || from === null ? '–' : b.time(l.cumUs - from)}</b>${i === at ? '<em>puncture here</em>' : ''}</div>`; }).join('')}</div>`; // prettier-ignore
  }

  // ---- a run with effects: Measured · Effects · Stage time ----
  function effects(b: Book, entryId: string, stageNo: number): string {
    const r = b.resultOf(entryId, stageNo)!,
      e = b.entry(entryId)!,
      row = b.stageRows(stageNo).find(x => x.entryId === entryId)!,
      fx = b.effectsOf(r),
      detail = (x: SF.RallyEffect) => how(b, stageNo, x);
    const pens = (r.penalties || []).filter(p => !p.removed);
    // (its place on measured time: how many timed runs of the stage were faster before the effects)
    const faster = b.stageRows(stageNo).filter(x => x.status === 'ok' && x.measuredUs !== null && r.measuredUs !== null && x.measuredUs < r.measuredUs).length; // prettier-ignore
    const add = fx.counted.reduce((n, x) => n + x.us, 0) + pens.reduce((n, p) => n + (p.counted === false ? 0 : p.us), 0);
    const sum = r.status === 'ok' && row.us !== null ? `<div class="rq-eq"><div><small>Measured</small><b>${b.time(r.measuredUs)}</b></div><i>+</i><div class="rq-fxt"><small>Effects${pens.length ? ' and penalties' : ''}</small><b>${b.time(add)}</b></div><i>=</i><div class="rq-tot"><small>Stage time</small><b>${b.time(row.us)}</b></div></div>` : ''; // prettier-ignore
    return `<div class="rq-rd"><div class="rq-who">${plate(e.no)}<span><b>${esc(T.nameOf(e))}</b><small>${esc(e.carName || '')}</small></span>${cls(b, e.classId)}</div>${sum}${lapsOf(b, stageNo, r)}<dl><dt>Measured (${esc(T.stageText({ ...b.sc.cfgOf(stageNo) }).split(' · ').slice(0, 2).join(', '))})</dt><dd>${b.time(r.measuredUs)}</dd>${fx.counted.map(x => `<dt>${esc([x.label, detail(x)].filter(Boolean).join(' · '))}</dt><dd class="rq-fxt">${esc(b.gap(x.us))}</dd>`).join('')}${pens.map(p => `<dt>${esc(p.label)}${p.counted === false ? ' <span class="rq-dash">show only</span>' : ''}</dt><dd>${p.counted === false ? `(${esc(b.gap(p.us))})` : p.us ? esc(b.gap(p.us)) : ''}</dd>`).join('')}${fx.shown.map(x => `<dt>${esc([x.label, detail(x)].filter(Boolean).join(' · '))} <span class="rq-dash">show only</span></dt><dd class="rq-dim">(${esc(b.gap(x.us))})</dd>`).join('')}<dt class="rq-sum">Stage time</dt><dd class="rq-sum">${row.us === null ? esc(row.status) : b.time(row.us)}</dd></dl><p>${r.status === 'ok' ? `Stage position ${faster + 1} on measured time, ${row.pos ?? '–'} as it counts (${T.plural(b.stageRows(stageNo).length, 'run')} on Stage ${stageNo}). ` : ''}The measured time is always kept; effects change the time only, never the track power.</p></div>`; // prettier-ignore
  }

  const api = { standings, matrix, stage, check, awards, championship, effects, seg, stamp, plate, cls, who, colour, head, empty, note };
  root.ResultsPages = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var ResultsPages: typeof ResultsPagesLib;
