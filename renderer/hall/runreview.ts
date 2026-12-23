// Run review (SlotForge Rally): one run in a window of its own: what the beams saw, its laps, crossings, penalties and notes on the left, and on the right
// what can be changed: the time, a penalty, a re-run, max time, DNF, and what is needed only now and then. Every change needs a reason, says first what it
// moves, and goes into the audit trail; the old value is never deleted. correctionOf() and the texts need no page (tests).
const RunReviewLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const T: typeof HallTextLib = node ? require!('./halltext.js') : root.HallText;
  const D: typeof StageDeskLib = node ? require!('./stagedesk.js') : root.StageDesk;
  const Choices: typeof HallChoicesLib = node ? require!('./hallchoices.js') : root.HallChoices;
  const K: typeof RallyCorrectionsLib = node ? require!('../rally/corrections.js') : root.RallyCorrections;
  const R: typeof RallyRunLib = node ? require!('../rally/run.js') : root.RallyRun;
  const S: typeof RallyStageLib = node ? require!('../rally/stage.js') : root.RallyStage;
  type Scene = SF.HallScene;
  type Session = ReturnType<typeof HallRun.create>;
  type Detail = NonNullable<ReturnType<Session['hall']['detail']>>;
  const { esc, mono } = T;

  type Mode = 'time' | 'penalty' | 'void' | 'max' | 'dnf' | 'more';
  interface Draft {
    mode: Mode;
    /** the time as it is typed */
    time: string;
    from: NonNullable<SF.RallyCommandArgs['from']>;
    reason: string;
    /** seconds, − for a bonus */
    penalty: number;
    /** a rule of the rulebook instead of seconds: 'wrongConfig', or 'own:' and the name of an own penalty or bonus */
    rule: string | null;
    /** the id of the penalty that goes */
    remove: string | null;
    more: 'DNS' | 'EXC' | 'ok' | 'recalculate' | 'lap' | 'start' | number;
  }
  const MODES: [Mode, string][] = [
    ['time', 'Edit time'],
    ['penalty', 'Time penalty'],
    ['void', 'Void · re-run'],
    ['max', 'Max time'],
    ['dnf', 'DNF'],
    ['more', 'More']
  ];
  const FROM: [Draft['from'], string][] = [
    ['stopwatch', 'Stopwatch'],
    ['lapCounter', 'Lap counter'],
    ['video', 'Video'],
    ['timeCard', 'Time card']
  ];
  // (the club's own, or the usual ones)
  const reasonsOf = (mode: Mode) => Choices.reasons(typeof state !== 'undefined' ? state.settings : null, mode);
  const fresh = (): Draft => ({ mode: 'time', time: '', from: 'stopwatch', reason: '', penalty: 5, rule: null, remove: null, more: 'DNS' });

  // the correction a draft stands for, or what is still missing. hasTime: the run has a measured time (it is edited; otherwise it is typed, marked M).
  // cfg: the rulebook, for its own rules
  function correctionOf(
    d: Draft,
    hasTime: boolean,
    cfg?: Pick<SF.RallyCfg, 'penalties'>
  ): SF.RallyCorrectionInput | { error: string; wants: 'time' | 'reason' | 'penalty' } {
    const reason = d.reason.trim(),
      needs = (c: SF.RallyCorrectionInput) => (reason ? { ...c, reason } : { error: 'Give a reason.', wants: 'reason' as const });
    switch (d.mode) {
      case 'time': {
        const us = T.parse(d.time);
        if (us === null)
          return { error: d.time.trim() ? 'This is not a time: type 27.10 or 1:02.34.' : 'Type the new time.', wants: 'time' };
        return needs(hasTime ? { kind: 'editTime', value: { us } } : { kind: 'typeTime', value: { us, from: d.from } });
      }
      case 'penalty':
        if (d.remove) return needs({ kind: 'removePenalty', value: d.remove });
        if (d.rule) {
          const c = cfg ? K.byRule(cfg, d.rule, reason) : { error: 'There is no rulebook here.' };
          return 'error' in c ? { ...c, wants: 'penalty' } : needs(c);
        }
        if (!d.penalty) return { error: 'Set the seconds.', wants: 'penalty' };
        return needs({ kind: d.penalty < 0 ? 'bonus' : 'penalty', value: { sec: Math.abs(d.penalty), label: d.penalty < 0 ? 'Bonus' : 'Time penalty' } }); // prettier-ignore
      case 'void':
        return needs({ kind: 'void' });
      case 'max':
        return needs({ kind: 'setStatus', value: 'MT' });
      case 'dnf':
        return needs({ kind: 'setStatus', value: 'DNF' });
      default:
        if (typeof d.more === 'number') return needs({ kind: 'restore', value: d.more });
        if (d.more === 'lap' || d.more === 'start') return needs({ kind: 'recalculate', value: d.more });
        return d.more === 'recalculate' ? { kind: 'recalculate' } : needs({ kind: 'setStatus', value: d.more });
    }
  }

  // ---- the left side ----
  const attemptOf = (x: Detail) => {
    const n = x.result && 'attempt' in x.result ? (x.result as SF.RallyOfficial).attempt : x.run.counting;
    return x.run.attempts.find(a => a.n === n) || x.run.attempts.filter(a => a.kind === 'timed').pop() || null;
  };
  // the points of a run as the board saw them: [name, µs of that part, seen | missed | open]
  function points(x: Detail, cfg: SF.RallyStageCfg): { name: string; us: number | null; state: 'seen' | 'missed' | 'open' }[] {
    const s = cfg.stage,
      t = attemptOf(x)?.timing || null,
      raw: { name: string; us: number | null }[] = [];
    if (s.startFinish) {
      for (let k = 1; k <= s.splits; k++) {
        const p = t?.splits.find(y => y.k === k);
        raw.push({ name: `split ${k}`, us: p ? (p.sectorUs ?? p.cumUs) : null });
      }
      raw.push({ name: 'finish', us: t?.end === 'finished' ? (t.finishSectorUs ?? t.measuredUs ?? null) : null });
    } else if (S.runCfg(cfg).kind === 'crossover')
      for (let i = 0; i < s.laps * 2; i++)
        raw.push({ name: `lap ${Math.floor(i / 2) + 1} L${i % 2 ? 2 : 1}`, us: t?.halves[i]?.us ?? null });
    else for (let i = 0; i < s.laps; i++) raw.push({ name: `lap ${i + 1}`, us: t?.laps[i]?.us ?? null });
    const last = raw.reduce((n, p, i) => (p.us === null ? n : i), -1),
      done = t?.end === 'finished';
    // (the first point after the last one that saw the car is the one that missed it)
    return raw.map((p, i) => ({ ...p, state: p.us !== null ? 'seen' : i < last || (!done && i === last + 1 && !!t?.startUs) ? 'missed' : 'open' })); // prettier-ignore
  }
  function chart(x: Detail, cfg: SF.RallyStageCfg, how: SF.RallyCfg['timing']): string {
    const list = points(x, cfg),
      most = Math.max(1, ...list.map(p => p.us || 0));
    return `<div class="rh-beams">${list
      .map(p => `<span class="rh-${p.state}"><small>${p.us !== null ? esc(T.time(p.us, how)) : '&nbsp;'}</small><i style="height:${p.us === null ? 14 : Math.max(14, Math.round((100 * p.us) / most))}%"></i><small>${esc(p.name)} ${p.state === 'seen' ? '✓' : p.state === 'missed' ? '?' : '–'}</small></span>`)
      .join('')}</div>`; // prettier-ignore
  }
  // the first crossing after the green came late, or after an early departure: was it the start, or a lap? (asked, or answered before)
  function lateOf(x: Detail, cfg: SF.RallyStageCfg): SF.RallyFirst | null {
    const a = attemptOf(x);
    return a && a.end !== 'open' ? R.firstOf(a, cfg) : null;
  }
  const lateButtons = (d: Draft, first: SF.RallyFirst | null) =>
    first
      ? `<p class="rh-late" role="group" aria-label="The first crossing of the line">${T.firstSaid(first.early)
          .map(
            ([was, t]) =>
              `<button type="button" class="btn sm" data-late="${was}" aria-pressed="${d.mode === 'more' && d.more === was}">${t}</button>`
          )
          .join('')}</p>`
      : '';
  function story(x: Detail, cfg: SF.RallyStageCfg): string {
    const missed = points(x, cfg).find(p => p.state === 'missed'),
      a = attemptOf(x),
      flags = D.flagsText(a?.timing?.flags || []);
    if (!a) return 'There is no run of this car on this stage yet: type its time.';
    if (a.timing?.flags.some(f => f === 'lateStart' || f === 'lapAfterEarly' || f === 'lapShort'))
      return flags[0].toUpperCase() + flags.slice(1) + '.';
    if (missed) {
      const name = missed.name.replace(/^./, c => c.toUpperCase());
      return a.timing?.end === 'finished' ? `${name} never saw the car; the finish did, so the time counts.` : `${name} never saw the car, so the run could not close by itself: type the time.`; // prettier-ignore
    }
    if (a.cut) return `The run was ended: ${D.WHY[a.cut.why] || a.cut.why}${a.cut.text ? ` (${a.cut.text})` : ''}.`;
    return flags ? flags[0].toUpperCase() + flags.slice(1) + '.' : 'Every beam saw the car.';
  }
  const VERDICT: Record<string, string> = {
    departure: 'left the start',
    startAgain: 'the start, after leaving early: not a lap',
    start: 'started the clock',
    lap: 'lap',
    split: 'split',
    finish: 'finish',
    debounced: 'double pulse, ignored',
    merged: 'key press beside a beam, ignored',
    ghost: 'too soon for a lap, ignored',
    unknownRole: 'not used on this stage',
    duplicate: 'seen twice, ignored',
    doubleTrigger: 'other lane at once, ignored',
    beforeStart: 'before the start, ignored',
    afterEnd: 'after the end, ignored',
    overTime: 'after the max time',
    extra: 'extra, ignored',
    late: 'too late, ignored',
    undone: 'taken back, ignored'
  };
  function crossings(x: Detail, how: SF.RallyCfg['timing']): string {
    const a = attemptOf(x),
      list = x.attempts.find(y => y.n === a?.n)?.crossings || [],
      from = a?.timing?.startUs ?? a?.greenUs ?? list[0]?.tUs ?? 0;
    if (!list.length) return '<p class="muted">No beam saw this run.</p>';
    return `<table class="rh-sheet"><tbody>${list.map(c => `<tr><td class="rh-n">${esc(T.time(c.tUs - from, { ...how, dp: 3 }))}</td><td>${esc(c.role === 'next' ? 'key' : S.roleText({ role: c.role }))}${c.lane ? ` L${c.lane}` : ''}</td><td class="muted">${esc(c.source)}</td><td>${esc(VERDICT[c.verdict || ''] || c.verdict || '')}</td></tr>`).join('')}</tbody></table>`; // prettier-ignore
  }

  function left(x: Detail, sc: Scene, d: Draft): string {
    const run = x.run,
      cfg = sc.cfgOf(run.stage),
      how = sc.cfg.timing,
      e = sc.entry(run.entryId)!,
      r = x.result,
      c = correctionOf(d, hasTime(x), sc.cfg),
      a = attemptOf(x),
      practice = run.attempts.filter(y => y.kind === 'practice').length,
      others = run.attempts.filter(y => y.kind === 'timed' && y.n !== a?.n);
    const was = T.resultText(r, how) === '–' ? 'no time' : T.resultText(r, how),
      changed = d.mode === 'time' && !('error' in c) ? T.time((c.value as { us: number }).us, how) : d.mode === 'max' ? T.time(S.runCfg(cfg).maxUs, how) : d.mode === 'dnf' ? 'DNF' : d.mode === 'void' ? 're-run' : '', // prettier-ignore
      marks = [r?.marks?.M || (d.mode === 'time' && !hasTime(x)) ? '<span class="rh-mtag">M</span> manual' : '', r?.marks?.R ? 'R re-run' : '', r?.marks?.edited ? 'edited' : ''].filter(Boolean); // prettier-ignore
    const pens = r?.penalties || [];
    const m = cfg.stage.lengthM > 0 ? S.distanceM(cfg.stage) : 0,
      speed = typeof Speed !== 'undefined' && r?.status === 'ok' && r.measuredUs ? Speed.stageSpeed(m, r.measuredUs / 1e6, cfg.stage.scale, (typeof state !== 'undefined' && state.settings) || {}) : ''; // prettier-ignore
    const notes = run.attempts.flatMap(y => y.notes),
      fx = r?.effects || [];
    return `<div class="rh-runsum" style="--sc:${T.colourOf(cfg.stage)}">${T.face(sc.photo(e.driverId))}<div><b>${T.plate(e.no)} ${esc(T.nameOf(e))}</b><small>${esc([practice ? 'Practice done' : 'No practice', { standing: 'standing start', flying: 'flying start', power: 'start on power', manual: 'started by hand' }[cfg.run.startType], others.length ? T.plural(others.length, 'earlier attempt') : '', run.accepted ? 'accepted' : 'not accepted yet'].filter(Boolean).join(' · '))}</small></div></div>
<div class="rh-tm"><div><small>${r?.marks?.M ? 'Typed' : 'Measured'}</small><b>${changed ? `<s>${esc(was)}</s>` : esc(r?.measuredUs ? T.time(r.measuredUs, how) + (r.status === 'MT' ? ' MT' : '') : was)}</b></div><div><small>${changed ? 'New time' : 'Stage time'}</small><b class="${changed ? 'rh-warn' : ''}">${esc(changed || was)}</b></div><div><small>Marked</small><b>${marks.join(', ') || '–'}</b></div></div>
${speed ? `<p class="muted">Average ${mono(speed)}</p>` : ''}<div class="rh-eye">Beams as the board saw them</div>${chart(x, cfg, how)}<p class="muted">${esc(story(x, cfg))}</p>${lateButtons(d, lateOf(x, cfg))}
${pens.length ? `<div class="rh-eye">Penalties</div>${pens.map(p => `<p>${p.removed ? '<s>' : ''}${p.us ? mono(T.gap(p.us, how)) + ' ' : ''}${esc(p.label)}${p.removed ? '</s> removed' : p.counted === false ? (p.source === 'plugin' ? ' · not counted: the status counts' : ' · show only, not counted') : ''}</p>`).join('')}` : ''}
${fx.length ? `<div class="rh-eye">Effects of the game systems</div><p class="rh-fx">${fx.map(f => `<span class="${f.counted ? 'rh-cnt' : ''}"${f.counted ? '' : ' title="Show only: it changes no time"'}>${esc(f.label)} ${mono(T.gap(f.us, how))}${f.counted ? '' : ' not counted'}</span>`).join('')}</p>` : ''}
<div class="rh-eye">Marshal notes</div>${notes.length ? notes.map(n => `<p>"${esc(D.noteWord(n))}" · ${esc(n.by)}, ${T.hm(n.wall)}</p>`).join('') : '<p class="muted">None.</p>'}
<details><summary>Every crossing (${x.attempts.find(y => y.n === a?.n)?.crossings.length || 0})</summary>${crossings(x, how)}</details>`;
  }
  const hasTime = (x: Detail) => !!x.result && x.result.status !== null && x.result.measuredUs !== null && x.result.status === 'ok';

  // ---- the right side ----
  // (the name of the rule is the reason, until the Director writes another one)
  const ruleWords = (rule: string | null) => (rule === 'wrongConfig' ? K.WRONG : (rule || '').slice(4));
  // the seconds of App Settings › Rally Director
  const steps = (): number[] =>
    typeof AdjustPad !== 'undefined' && typeof state !== 'undefined' ? AdjustPad.valuesOf(state.settings || {}, 'time') : [5, 10, 30];
  function chips(list: readonly string[], on: string, name: string): string {
    return `<span class="rh-chips">${list.map(t => `<button type="button" class="rh-chip${t === on ? ' rh-on' : ''}" data-${name}="${esc(t)}" aria-pressed="${t === on}">${esc(t)}</button>`).join('')}</span>`;
  }
  function fields(x: Detail, sc: Scene, d: Draft): string {
    const how = sc.cfg.timing,
      had = hasTime(x),
      pens = (x.result?.penalties || []).filter(p => !p.removed),
      a = attemptOf(x),
      e = sc.entry(x.run.entryId)!,
      row = (label: string, html: string, top = false) =>
        `<div class="rh-frow${top ? ' rh-top' : ''}"><span>${label}</span><span>${html}</span></div>`;
    let body = '';
    if (d.mode === 'time')
      body =
        row('Stage time', `<span class="rh-tin"><input value="${esc(had ? T.time(x.result!.measuredUs, how) : '–')}" disabled aria-label="Old time"><span class="rh-arrow">→</span><input class="rh-chg" data-field="time" value="${esc(d.time)}" inputmode="decimal" autocomplete="off" placeholder="0.00" aria-label="New time"><span class="rh-chip rh-on">${had ? 'marked edited' : '<span class="rh-mtag">M</span>typed in, marked manual'}</span></span>`) + // prettier-ignore
        (had ? '' : row('Where from', `<span class="rh-chips">${FROM.map(([id, t]) => `<button type="button" class="rh-chip${d.from === id ? ' rh-on' : ''}" data-from="${id}">${t}</button>`).join('')}</span>`)); // prettier-ignore
    else if (d.mode === 'penalty')
      body =
        (pens.length ? row('Now', `<span class="rh-chips">${pens.map(p => `<button type="button" class="rh-chip${d.remove === p.id ? ' rh-on' : ''}" data-remove="${esc(p.id)}">Remove ${esc(p.source === 'plugin' ? p.label : p.label.toLowerCase())}${p.us ? ' ' + mono(T.gap(p.us, how)) : ''}</button>`).join('')}</span>`) : '') + // prettier-ignore
        row('Rulebook', `<span class="rh-chips">${K.rules(sc.cfg).map(({ id, text: t }) => `<button type="button" class="rh-chip${d.rule === id ? ' rh-on' : ''}" data-rule="${esc(id)}" aria-pressed="${d.rule === id}">${esc(t)}</button>`).join('')}</span>`) + // prettier-ignore
        row('Steps', `<span class="rh-chips">${steps().map(s => `<button type="button" class="rh-chip${!d.remove && !d.rule && d.penalty === s ? ' rh-on' : ''}" data-pen="${s}" aria-pressed="${!d.remove && !d.rule && d.penalty === s}">${mono('+' + s)} s</button>`).join('')}</span>`) + // prettier-ignore
        row('Penalty', `<span class="rh-tin"><span class="rh-step"><button type="button" data-step="-1" aria-label="Less">−</button><b>${d.remove || d.rule ? '0.00' : d.penalty.toFixed(2)}</b><button type="button" data-step="1" aria-label="More">+</button></span><span class="muted">s${d.rule ? ' · as the rulebook says' : d.penalty < 0 && !d.remove ? ' · a bonus' : d.remove ? ' · was ' + esc(T.gap(pens.find(p => p.id === d.remove)?.us, how)) : ''}</span></span>`); // prettier-ignore
    else if (d.mode === 'void')
      body = `<div class="rh-flag"><span class="rh-fb">${T.ico('rotation', 20) || '↻'}</span><div><b>Car ${e.no} runs Stage ${x.run.stage} again.</b><p class="muted">The old run stops counting but stays in the audit trail. The desk goes to <i>Void · re-run</i> and calls car ${e.no} when you are ready.</p></div></div>`;
    else if (d.mode === 'max')
      body = `<p>The stage counts as the max time, ${mono(T.time(S.runCfg(sc.cfgOf(x.run.stage)).maxUs, how))}.</p>`;
    else if (d.mode === 'dnf')
      body = `<p>The car did not finish this stage. In this rulebook that counts as ${sc.cfg.results.dnfCounts === 'maxTime' ? 'the max time' : 'no result: the car is not classified'}.</p>`; // prettier-ignore
    else {
      const go = a?.greenUs ?? a?.powerUs,
        early =
          !S.runCfg(sc.cfgOf(x.run.stage)).behind || go === undefined || a?.timing?.departureUs === undefined
            ? false
            : a.timing.departureUs < go,
        first = lateOf(x, sc.cfgOf(x.run.stage)),
        other = !early || first ? '' : a!.timing!.flags.includes('startAfterEarly') ? 'lap' : 'start';
      const back = x.run.attempts.filter(y => y.kind === 'timed' && y.n !== a?.n && !['open', 'jump', 'aborted'].includes(y.was ?? y.end)),
        opt = (v: string | number, t: string) => `<button type="button" class="rh-chip${String(d.more) === String(v) ? ' rh-on' : ''}" data-more="${v}">${esc(t)}</button>`; // prettier-ignore
      body = row('Change to', `<span class="rh-chips">${opt('DNS', 'Did not start')}${opt('EXC', 'Excluded')}${x.result && x.result.status !== 'ok' ? opt('ok', 'Back to its time') : ''}${back.map(y => opt(y.n, `Count attempt ${y.n}${y.timing?.measuredUs ? ` (${T.time(y.timing.measuredUs, how)})` : ''}`)).join('')}${other ? opt(other, other === 'lap' ? 'The crossing after the early one was a lap' : 'The crossing after the early one was the start') : ''}${first ? T.firstSaid(first.early).map(([was, t]) => opt(was, t)).join('') : ''}${a ? opt('recalculate', 'Work out again from the beams') : ''}</span>`, true); // prettier-ignore
    }
    const known = reasonsOf(d.mode).find(t => d.reason.startsWith(t)) || '';
    const why = d.mode === 'more' && d.more === 'recalculate' ? '' : row('Reason <span class="rh-bad">*</span>', `<textarea class="rh-reason" data-field="reason" maxlength="300" aria-label="Reason" aria-required="true">${esc(d.reason)}</textarea>${chips(reasonsOf(d.mode), known, 'reason')}`, true); // prettier-ignore
    return body + why;
  }
  // what a correction moves, in sentences
  function effect(x: Detail, sc: Scene, p: ReturnType<Session['preview']>): string {
    if ('error' in p) return `<p class="rh-warn">${esc(p.error)}</p>`;
    const how = sc.cfg.timing,
      e = sc.entry(x.run.entryId)!,
      was = p.before && p.before.status !== null ? T.resultText(p.before, how) : 'no time',
      now = p.after && p.after.status !== null ? T.resultText(p.after, how) : 'no time',
      row = p.rows.find(r => r.entryId === e.entryId),
      old = sc.rows(x.run.stage).find(r => r.entryId === e.entryId),
      place = (r: SF.RallyStageRow | undefined) => (r?.pos ? `P${r.pos}` : 'no place');
    const out = [`Stage ${x.run.stage} · ${esc(T.nameOf(e))} <span class="rh-mv">${esc(was)} → ${esc(now)}${p.after?.marks?.M ? ' (M)' : ''}</span>${p.after?.status === null && was !== 'no time' ? ' · the car runs again' : ''}`]; // prettier-ignore
    if (old?.pos !== row?.pos) out.push(`On the stage <span class="rh-mv">${place(old)} → ${place(row)}</span>${row?.classPos ? ` · P${row.classPos} in ${esc(T.className(sc.event, e.classId))}` : ''}`); // prettier-ignore
    const moved = p.moved.map(m => ({ ...m, e: sc.entry(m.entryId)! })).sort((a, b) => (a.entryId === e.entryId ? -1 : b.entryId === e.entryId ? 1 : a.e.no - b.e.no)); // prettier-ignore
    if (moved.length)
      out.push(`Overall: ${moved.slice(0, 4).map(m => `${m.e.no} ${esc(T.nameOf(m.e))} <span class="rh-mv">${esc(m.before)} → ${esc(m.after)}</span>`).join(' · ')}${moved.length > 4 ? ` and ${T.plural(moved.length - 4, 'more car', 'more cars')}` : ''}`); // prettier-ignore
    else out.push('The overall places stay as they are.');
    return out.map(t => `<div>${t}</div>`).join('') + `<div class="muted">${p.after?.marks?.M ? 'The time shows with an M in every result and on the live screens, at once.' : 'Every result and live screen follows at once.'}</div>`; // prettier-ignore
  }
  function head(x: Detail, sc: Scene): string {
    const e = sc.entry(x.run.entryId)!,
      s = D.stageOf(sc, x.run.stage),
      cell = sc.event.rotation?.cells.findIndex(c => c[e.groupId || ''] === x.run.stage) ?? -1,
      src = sc.source(x.run.stage),
      a = attemptOf(x),
      when = x.result?.wall ?? a?.endWall ?? a?.wall;
    const mine = sc.results.filter(r => r.entryId === e.entryId && r.status !== null).sort((p, q) => p.stage - q.stage);
    return `${T.tile(s, 'lg')}<div><div class="rh-eye">${esc([`Run detail · Stage ${s.stage} ${s.name}`, when ? `run at ${T.hm(when)}` : 'not run yet', e.groupId ? `Group ${e.groupId}` : '', cell >= 0 ? `slot ${cell + 1}` : ''].filter(Boolean).join(' · '))}</div><h3>Correct this run</h3><p>${esc(`Car ${e.no} ${T.nameOf(e)} · ${[T.className(sc.event, e.classId) && e.carName ? `${e.carName} · ${T.className(sc.event, e.classId)}` : e.carName, e.tags.includes('junior') ? 'junior' : ''].filter(Boolean).join(' · ')}${src ? ` · timed by ${src.name}, ${src.inputs}` : ''}`)}</p></div><div class="rh-x">${mine.length > 1 ? `<span class="rh-other" aria-label="The other stages of this car">${mine.map(r => `<button type="button" data-open="${esc(r.runId)}" title="Stage ${r.stage}: ${esc(T.resultText(r, sc.cfg.timing))}"${r.runId === x.run.runId ? ' aria-current="true"' : ''}>${T.tile(D.stageOf(sc, r.stage), 'sm')}</button>`).join('')}</span>` : ''}<button type="button" class="btn icon ghost" data-close title="Close" aria-label="Close">${T.ico('x')}</button></div>`;
  }

  // ---- the window ----
  function open(
    session: Session,
    runId: string,
    more: { mode?: Mode; onAudit?: () => void; onDone?: () => void } = {}
  ): HTMLDialogElement | null {
    const hall = session.hall,
      at = runId.lastIndexOf('@');
    let id = runId,
      draft: Draft = { ...fresh(), ...(more.mode ? { mode: more.mode } : {}) },
      timer: any = null; // any: a timer's id
    const detail = (): Detail =>
      hall.detail(id) || {
        run: { runId: id, entryId: id.slice(0, id.lastIndexOf('@')), stage: Number(id.slice(id.lastIndexOf('@') + 1)), attempts: [], counting: null, corrections: [], accepted: false, status: null }, // prettier-ignore
        result: null,
        attempts: [],
        audit: []
      };
    if (at < 0) return null;
    const box = document.createElement('dialog');
    box.className = 'rh rh-dlg rh-ww';
    box.setAttribute('aria-label', 'Correct this run');
    box.innerHTML = `<div class="rh-ww-h" data-at="head"></div><div class="rh-ww-b"><div class="rh-ww-l" data-at="left"></div><div class="rh-ww-r"><div class="rh-gs" role="group" aria-label="What to change">${MODES.map(([m, t]) => `<button type="button" data-mode="${m}">${t}</button>`).join('')}</div><div data-at="fields" class="rh-fields"></div><div class="rh-eff"><b>What this changes</b><div data-at="effect"></div></div><div class="rh-who-line"><span data-at="who"></span></div></div></div><div class="rh-ww-f"><button type="button" class="btn ghost" data-audit>${T.ico('lines')}Audit trail</button><span class="muted">${hall.event().state === 'final' ? 'The result is final: unlock it first.' : 'Results stay <b>provisional</b> until the final check.'}</span><span class="rh-err" role="alert" data-at="error"></span><span class="rh-r"><button type="button" class="btn" data-close>Cancel</button><button type="button" class="btn primary" data-save>${T.ico('check')}Save correction</button></span></div>`;
    const part = (n: string) => box.querySelector(`[data-at="${n}"]`) as HTMLElement;
    function drawLeft() {
      const sc = session.scene(),
        x = detail(),
        c = correctionOf(draft, hasTime(x), sc.cfg);
      T.patch(part('left'), left(x, sc, draft));
      T.patch(part('effect'), 'error' in c ? `<div class="muted">${esc(c.error)}</div>` : effect(x, sc, session.preview(id, c)));
      T.patch(
        part('who'),
        `Changed by <b>${esc(session.ctx().by)}</b> · ${T.hm(session.clock.wall())} · kept in the audit trail, the old value too`
      );
    }
    function draw() {
      const sc = session.scene(),
        x = detail();
      box.style.setProperty('--sc', T.colourOf(D.stageOf(sc, x.run.stage)));
      T.patch(part('head'), head(x, sc));
      T.patch(part('fields'), fields(x, sc, draft));
      box
        .querySelectorAll('[data-mode]')
        .forEach((b: HTMLElement) => b.setAttribute('aria-pressed', String(b.dataset.mode === draft.mode)));
      part('error').textContent = '';
      drawLeft();
    }
    const soon = () => {
      clearTimeout(timer);
      timer = setTimeout(drawLeft, 150);
    };
    const field = (n: string) => box.querySelector(`[data-field="${n}"]`) as HTMLInputElement | null;
    function set(more_: Partial<Draft>, focus = '') {
      draft = { ...draft, ...more_ };
      draw();
      if (focus) field(focus)?.focus();
    }
    function save() {
      const c = correctionOf(draft, hasTime(detail()), session.scene().cfg);
      if ('error' in c) {
        part('error').textContent = c.error;
        field(c.wants)?.focus();
        return;
      }
      const o = session.take(hall.correct(id, c, session.ctx()));
      if (o.error) {
        part('error').textContent = o.error;
        return;
      }
      box.close();
      more.onDone?.();
    }
    box.addEventListener('input', (ev: Event) => {
      const el = ev.target as HTMLInputElement;
      if (el.dataset.field === 'time') draft.time = el.value;
      if (el.dataset.field === 'reason') draft.reason = el.value;
      soon();
    });
    box.addEventListener('keydown', (ev: KeyboardEvent) => {
      if (
        ev.key === 'Enter' &&
        (ev.target as HTMLElement).tagName !== 'BUTTON' &&
        ((ev.target as HTMLElement).tagName !== 'TEXTAREA' || ev.ctrlKey)
      ) {
        // prettier-ignore
        ev.preventDefault();
        save();
      }
    });
    box.addEventListener('click', (ev: MouseEvent) => {
      const b = (ev.target as HTMLElement).closest('button') as HTMLButtonElement | null;
      if (!b) return;
      const v = b.dataset;
      if ('close' in v) box.close();
      else if ('save' in v) save();
      else if ('audit' in v) more.onAudit?.();
      else if (v.open) {
        id = v.open;
        set(fresh());
      } else if (v.mode) set({ mode: v.mode as Mode, remove: null, rule: null }, v.mode === 'time' ? 'time' : 'reason');
      else if (v.from) set({ from: v.from as Draft['from'] });
      else if (v.reason) set({ reason: v.reason }, 'reason');
      else if (v.rule) {
        const off = draft.rule === v.rule,
          own = !draft.reason.trim() || draft.reason === ruleWords(draft.rule);
        set({ rule: off ? null : v.rule, remove: null, ...(own ? { reason: off ? '' : ruleWords(v.rule) } : {}) }, 'reason');
      } else if (v.remove) set({ remove: draft.remove === v.remove ? null : v.remove, rule: null });
      else if (v.pen) set({ remove: null, rule: null, penalty: Number(v.pen) });
      else if (v.step) set({ remove: null, rule: null, penalty: draft.remove ? Number(v.step) : draft.penalty + Number(v.step) });
      else if (v.late)
        set({ mode: 'more', more: v.late as 'lap' | 'start', reason: draft.reason || (v.late === 'lap' ? 'The start beam missed the car' : 'The car left late') }); // prettier-ignore
      else if (v.more) set({ more: /^\d+$/.test(v.more) ? Number(v.more) : (v.more as 'DNS') });
    });
    box.addEventListener('close', () => {
      clearTimeout(timer);
      box.remove();
    });
    document.body.appendChild(box);
    draw();
    box.showModal();
    field('time')?.focus();
    return box;
  }

  const api = { MODES, FROM, VERDICT, fresh, correctionOf, points, chart, story, crossings, lateOf, left, fields, effect, head, hasTime, open }; // prettier-ignore
  root.RunReview = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RunReview: typeof RunReviewLib;
