// The Stage Desk (SlotForge Rally): the card of one stage in Hall Control, and the same desk grown for one stage in focus. parts() writes a desk as a few
// pieces of page text from the scene of the running hall; values that move with a clock are left open (data-live) and come from live(), so a running
// clock only changes its own text. Create(el) keeps a desk on the page up to date with them. The text functions need no page (tests).
const StageDeskLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const T: typeof HallTextLib = node ? require!('./halltext.js') : root.HallText;
  const Choices: typeof HallChoicesLib = node ? require!('./hallchoices.js') : root.HallChoices;
  const K: typeof HallKeysLib = node ? require!('./hallkeys.js') : root.HallKeys;
  const L: typeof RallyLightsLib = node ? require!('../rally/lights.js') : root.RallyLights;
  const R: typeof RallyRunLib = node ? require!('../rally/run.js') : root.RallyRun;
  const Rot: typeof RallyRotationLib = node ? require!('../rally/rotation.js') : root.RallyRotation;
  const G: typeof RallyGameLib = node ? require!('../rallygame.js') : root.RallyGame;
  const St: typeof RallyStandingsLib = node ? require!('../rally/standings.js') : root.RallyStandings;
  type Desk = SF.RallyHallDeskView;
  type Scene = SF.HallScene;
  const { esc, live, mono } = T;
  const RING = 2 * Math.PI * 22,
    RING_BIG = 2 * Math.PI * 52;

  // the best run of a stage tonight (the rulebook can leave out the times made by hand)
  const bestRow = (sc: Scene, stage: number) => {
    const rows = sc.rows(stage);
    return rows.find(r => St.isBest(r, rows, sc.cfg));
  };
  const deskOf = (sc: Scene, stage: number) => sc.view.desks.find(d => d.stage === stage)!;
  const whereOf = (sc: Scene, stage: number) => sc.where.find(w => w.stage === stage)!;
  const stageOf = (sc: Scene, stage: number) => sc.event.stages.find(s => s.stage === stage)!;
  const flying = (sc: Scene, stage: number) => sc.cfgOf(stage).run.startType === 'flying';
  const caps = (sc: Scene, stage: number) => K.caps(deskOf(sc, stage), flying(sc, stage));

  // ---- the moving values ----
  const clockUs = (d: Desk, nowUs: number): number | null =>
    d.state === 'Running' && d.timing?.startUs !== null && d.timing?.startUs !== undefined
      ? Math.max(0, nowUs - d.timing.startUs)
      : d.clockUs;
  const lastLine = (d: Desk) => d.timing?.laps.filter(l => l.cumUs !== null).pop()?.cumUs ?? 0;
  const lastPoint = (d: Desk) => Math.max(lastLine(d), ...(d.timing?.splits.map(s => s.cumUs) || []), ...(d.timing?.halves.map(h => h.cumUs ?? 0) || [])); // prettier-ignore
  function liveValues(d: Desk, sc: Scene, nowUs: number): Record<string, string> {
    const how = sc.cfg.timing,
      us = clockUs(d, nowUs),
      called = d.state === 'CarCalled' ? sc.calledUs(d.stage) : null,
      out: Record<string, string> = {};
    if (called !== null) out.ago = T.mmss((nowUs - called) / 1000);
    if (d.state === 'Running' && us !== null) {
      out.clock = T.time(us, how);
      out.lap = T.time(us - lastLine(d), how);
      out.sector = T.time(us - lastPoint(d), how);
      out.left = (Math.max(0, d.maxTimeUs - us) / 1e6).toFixed(1);
    }
    return out;
  }
  // how much of the max time is left (0…1), for the ring
  const leftPart = (d: Desk, nowUs: number) => {
    const us = d.state === 'Running' ? (clockUs(d, nowUs) ?? 0) : null;
    return us === null ? 1 : Math.max(0, 1 - us / d.maxTimeUs);
  };
  const tone = (left: number) => (left <= 0.02 ? ' rh-red' : left <= 0.17 ? ' rh-amber' : '');

  // ---- words ----
  const place = (sc: Scene, stage: number) => {
    const w = whereOf(sc, stage);
    return w.group ? `group ${w.group}${w.of ? `, car ${Math.min(w.of, w.done + 1)} of ${w.of}` : ''}` : '';
  };
  const lateText = (d: Desk) => (d.late?.amber && d.group ? `group ${d.group} ${T.late(d.late.min)} late` : '');
  function firstRun(sc: Scene, stage: number): string {
    const s = sc.cfgOf(stage).stage;
    return s.startFinish ? (s.splits ? T.plural(s.splits, 'split') : '1 run') : s.type === 'crossover' && s.crossoverMode !== 'parallel' ? T.plural(s.laps, 'double lap') : T.plural(s.laps, 'lap'); // prettier-ignore
  }
  const side = (a: string, b: string, digits = false) => `${esc(a)}<br>${digits ? `<span class="rh-num">${esc(b)}</span>` : esc(b)}`;
  function pointWord(key: string, sc: Scene, stage: number): string {
    const m = /^L(\d+)(?:S(\d+))?$/.exec(key),
      s = sc.cfgOf(stage).stage;
    if (!m) return 'at the finish';
    if (s.startFinish) return `at split ${m[2]}`;
    return s.type === 'crossover' && m[2] ? `halfway lap ${m[1]}` : m[2] ? `at lap ${m[1]}, split ${m[2]}` : `at lap ${m[1]}`;
  }
  const WHY: Record<string, string> = {
    maxTime: 'the clock reached the max time',
    breakdown: 'breakdown',
    marshal: 'stopped by the marshal',
    dnf: 'did not finish',
    missed: 'missed',
    plugin: 'by the rules of a plugin'
  };
  const FLAGS: Record<string, string> = {
    beamMiss: 'a beam missed the car',
    missingSplit: 'a split is missing',
    order: 'splits out of order',
    noDeparture: 'the start beam did not see the car leave',
    startAfterEarly: 'left early; its next crossing of the line is the start, not a lap',
    lapAfterEarly: T.firstAsk({ early: true }),
    againAfterEarly: T.firstAsk({ early: true, p2p: true }),
    lateStart: T.firstAsk({ early: false }),
    startMissed: 'the start beam missed the car',
    lapShort: 'one lap short: perhaps the start beam missed the car',
    lateFinish: 'the finish came in after the max time',
    finishMissed: 'the finish beam missed the car'
  };
  // the flags that are a question to the desk (RallyRun.firstOf)
  const ASKS = ['lateStart', 'lapAfterEarly', 'againAfterEarly'];
  const flagsText = (flags: readonly string[]) => flags.map(f => FLAGS[f]).filter(Boolean).join(' · '); // prettier-ignore

  // before the start: the car came late out of service, and what that does to this run
  function serviceLate(d: Desk, sc: Scene): string {
    const l = d.entryId && sc.cfg.game.service.mode !== 'off' ? G.lateFor(G.ofScene(sc), d.entryId, d.stage) : null;
    if (!l) return '';
    return `<span class="rh-warn">${esc(`${l.min} min late from service${l.counted ? `: +${l.sec} s` : ' (only shown)'}`)}</span> · `;
  }

  // The first crossing after the green came late, or after an early departure: the desk asks which of the two it was, and shows what was said, until the
  // run is accepted
  function lateAsk(d: Desk, sc: Scene): string {
    if (!d.commands.includes('startWas')) return '';
    const a = sc.run(d.runId)?.attempts.find(x => x.n === d.attempt),
      first = a && R.firstOf(a, sc.cfgOf(d.stage));
    if (!first) return '';
    return `<span class="rh-late" role="group" aria-label="The first crossing of the line">${T.firstSaid(first)
      .map(([was, t]) => `<button type="button" class="btn sm" data-was="${was}" aria-pressed="${first.was === was}">${t}</button>`)
      .join('')}</span>`;
  }
  const upper = (s: string) => s.replace(/^./, c => c.toUpperCase());

  // the band under the head: what is going on, one line about it, and what comes next
  function band(d: Desk, sc: Scene): { title: string; sub: string; side: string } {
    const st = d.stage,
      relay = () => !!sc.source(st)?.power, // (only then the power went off)
      w = whereOf(sc, st),
      cfg = sc.cfgOf(st),
      e = sc.entry(d.entryId),
      how = sc.cfg.timing,
      classed = sc.event.classes.length > 0, // (without classes the desk does not speak of them)
      late = lateText(d);
    switch (d.state) {
      case 'Idle': {
        const next = sc.entry(d.next[0]);
        if (next)
          return {
            title: 'Idle',
            sub: esc(`Next: car ${next.no} ${T.nameOf(next)}${late ? ' · ' + late : ''}`),
            side: d.group ? side(`Group ${d.group}`, `car ${Math.min(w.of, w.done + 1)} of ${w.of}`) : ''
          };
        if (w.group) return { title: 'Idle · group done', sub: esc(`Every car of group ${w.group} has run this stage`), side: '' };
        const g = w.nextGroup;
        return {
          title: 'Idle · free this slot',
          sub: esc(sc.view.slot ? `No group on this stage in slot ${sc.view.slot} · a re-run could go here` : 'No car is due here'),
          side: g ? side(`Group ${g.group}`, T.hm(g.startWall), true) : ''
        };
      }
      case 'CarCalled':
        return {
          title: 'Car called',
          sub: `${serviceLate(d, sc)}${esc(`"Car ${e?.no} to the line"`)} · called ${live('ago')} ago${late ? ' · ' + esc(late) : ''}`,
          side: d.commands.includes('practice')
            ? side('Practice next', cfg.run.practice.mode === 'laps' ? T.plural(cfg.run.practice.laps, 'lap') : `${cfg.run.practice.timeSec} s`, true) // prettier-ignore
            : side('Timed run next', firstRun(sc, st), true)
        };
      case 'Practice': {
        const done = d.practice?.laps.map(l => T.time(l.us, how)).join(' / ');
        return {
          title: cfg.run.practice.mode === 'laps' ? `Practice · lap ${Math.min(d.lap, d.laps)} of ${d.laps}` : 'Practice',
          sub: serviceLate(d, sc) + esc(['Never counts', done || place(sc, st)].filter(Boolean).join(' · ')),
          side: side('Timed run next', firstRun(sc, st), true)
        };
      }
      case 'Ready':
        return flying(sc, st)
          ? { title: 'Ready', sub: serviceLate(d, sc) + 'Armed · the first crossing starts the clock', side: side('Flying', 'start') }
          : {
              title: 'Ready',
              sub: `${serviceLate(d, sc)}Car at the start${d.power && relay() ? ' · power on' : ''} · lights armed`,
              side: side('Start', 'next')
            };
      case 'Countdown': {
        const reds = cfg.run.lights.reds;
        return {
          title: 'Countdown',
          sub: `${T.lamps(reds, d.lights.reds)}&nbsp; ${d.lightsOnScreen ? 'lights on the screen' : 'lights on the board'} · ${watched(sc, st) ? 'jump start watched' : 'no sensor watches a jump start'}`,
          side: side(`${d.lights.reds} of ${reds}`, 'reds')
        };
      }
      case 'JumpStart': {
        const { jump } = cfg.run,
          counted = jump.mode === 'restartThenPenalty', // (else every jump start is a restart)
          left = jump.restarts - d.jumps,
          next = !counted
            ? ''
            : L.jumpLeadsTo(jump, d.jumps + 1) === 'penalty'
              ? ` · next time +${jump.penaltySec} s`
              : ` · ${T.plural(left, 'more free restart')}`;
        return {
          title: 'Jump start',
          sub: esc(`The car left before green${next}`),
          side: side('Restart', counted ? `${d.jumps} of ${jump.restarts}` : `number ${d.jumps}`)
        };
      }
      case 'Running': {
        const s = cfg.stage,
          at = d.expected?.role || '',
          to = at.startsWith('split') ? `to split ${at.slice(5)}` : 'to the finish',
          pos = d.live?.projectedPos,
          lap = d.timing?.laps.filter(l => l.us !== null).pop(),
          began = d.timing?.startUs ? sc.view.wall - (sc.view.nowUs - d.timing.startUs) / 1000 : null;
        if (d.held)
          return {
            title: 'Stopped by the marshal',
            sub: relay() ? 'The power is off, the clock goes on' : 'The track still has power: take the car off by hand. The clock goes on',
            side: side('Continue', 'or re-run')
          };
        const start = flying(sc, st) ? `Flying start at ${T.hm(began, true)}` : `Green at ${T.hm(began, true)}`;
        return {
          title: `Running · ${s.startFinish ? to : `lap ${Math.min(d.lap, d.laps)} of ${d.laps}`}`,
          sub: d.timing?.flags.some(f => ASKS.includes(f))
            ? esc(upper(FLAGS[ASKS.find(f => d.timing!.flags.includes(f))!]))
            : esc(start + (lap && !s.startFinish ? ` · last pass ${T.time(lap.us, how)}` : '')),
          side: pos ? side('Projected', `P${pos} stage`) : ''
        };
      }
      case 'Finished': {
        const flags = flagsText(d.result?.flags || []);
        return {
          title: 'Finished · check it',
          sub: esc(flags ? flags[0].toUpperCase() + flags.slice(1) : 'Shown as provisional until accepted'),
          side: d.live?.pos ? side(`P${d.live.pos} stage`, classed ? `P${d.live.classPos} class` : '') : ''
        };
      }
      case 'MaxTime':
        return {
          title: 'Max time',
          sub: d.timing?.flags.some(f => ASKS.includes(f) || f === 'lapShort')
            ? esc(upper(flagsText(d.timing.flags)))
            : esc(
                `${(WHY[d.result?.reason || ''] || d.result?.reason || 'max time').replace(/^./, c => c.toUpperCase())} · counts as ${T.time(d.maxTimeUs, how)}${relay() ? '' : ' · the track still has power'}`
              ),
          side: ''
        };
      case 'DNF':
        return { title: 'DNF', sub: esc((d.result?.reason ? WHY[d.result.reason] || d.result.reason : 'Did not finish').replace(/^./, c => c.toUpperCase())), side: '' }; // prettier-ignore
      case 'Void': {
        const why = voidReason(d, sc);
        return {
          title: 'Void · re-run',
          sub: esc(`${why ? why + ' · ' : ''}old run kept in the audit trail`),
          side: side('Call it', 'again')
        };
      }
      default:
        return { title: 'Stage closed', sub: `${relay() ? 'Power off · r' : 'R'}eopen from Tools`, side: `${w.done || ''}` };
    }
  }
  const voidReason = (d: Desk, sc: Scene) => (sc.run(d.runId)?.corrections.filter(c => c.kind === 'void' && !c.undoneBy).pop()?.reason || '').replace(/^./, c => c.toUpperCase()); // prettier-ignore

  // the laps or splits of the run as small cells: [label, time, kind]
  type Cell = { label: string; text: string; kind: '' | 'run' | 'empty' | 'best'; live?: string; cum?: string; delta?: number | null };
  function cells(d: Desk, sc: Scene): Cell[] {
    const cfg = sc.cfgOf(d.stage),
      s = cfg.stage,
      how = sc.cfg.timing,
      t = d.entryId && !['CarCalled', 'Practice', 'Void'].includes(d.state) ? d.timing : null,
      running = d.state === 'Running';
    const cell = (label: string, us: number | null | undefined, now: boolean, name: string, more: Partial<Cell> = {}): Cell =>
      us !== null && us !== undefined ? { label, text: T.time(us, how), kind: '', ...more } : now ? { label, text: '', kind: 'run', live: name } : { label, text: '–', kind: 'empty', ...more }; // prettier-ignore
    if (!d.entryId) {
      const best = bestRow(sc, d.stage);
      if (!best) return [];
      const out: Cell[] = best.splits.slice(0, 4).map((x, i) => ({ label: `Best S${i + 1}`, text: T.time(x.us, how), kind: x.us === null ? 'empty' : 'best' })); // prettier-ignore
      return [...out, { label: 'Best', text: T.time(best.us, how), kind: 'best' }];
    }
    if (s.startFinish) {
      const out = Array.from({ length: s.splits }, (_, i) => {
        const x = t?.splits.find(y => y.k === i + 1);
        return cell(`Split ${i + 1}`, x?.cumUs, running && d.expected?.role === `split${i + 1}`, 'clock', { cum: T.time(x?.cumUs, how) });
      });
      return [...out, cell('Finish', t?.end === 'finished' ? t.measuredUs : null, running && d.expected?.role === 'finish', 'clock')];
    }
    if (s.type === 'crossover' && s.crossoverMode === 'double') {
      return Array.from({ length: s.laps * 2 }, (_, i) => {
        const h = t?.halves[i],
          first = i % 2 === 0;
        return cell(first ? `Lap ${i / 2 + 1} · L${s.crossoverStartLane}` : `L${s.crossoverStartLane === 1 ? 2 : 1}`, h?.us, running && t?.halves.length === i, 'sector', { cum: T.time(h?.cumUs, how) }); // prettier-ignore
      });
    }
    const all = Array.from({ length: s.laps }, (_, i) => {
      const l = t?.laps[i],
        before = t?.laps[i - 1];
      return cell(`Lap ${i + 1}`, l?.us, running && d.lap === i + 1, 'lap', { cum: T.time(l?.cumUs, how), delta: l?.us && before?.us ? l.us - before.us : null }); // prettier-ignore
    });
    // (a long run: the laps around the one the car is on)
    const from = Math.max(0, Math.min(all.length - 8, d.lap - 6));
    return all.length > 8 ? all.slice(from, from + 8) : all;
  }

  // the facts: the leader, the class (or the record while the class leader is the stage leader), the timing source, the last finisher, the next cars
  function facts(d: Desk, sc: Scene): { label: string; html: string; right: string; run?: string }[] {
    const how = sc.cfg.timing,
      e = sc.entry(d.entryId) || sc.entry(whereOf(sc, d.stage).next2[0]),
      rows = sc.rows(d.stage).filter(r => r.status === 'ok' && r.us !== null && r.entryId !== d.entryId),
      lead = rows[0],
      cls = rows.find(r => r.classId === e?.classId),
      rec = (sc.records[d.stage] || []).find(r => r.classId === null),
      w = whereOf(sc, d.stage),
      dim = (s: string) => `<span class="muted">${s}</span>`,
      who = (r: SF.RallyStageRow) => {
        const x = sc.entry(r.entryId);
        return `· ${r.no} ${T.nameOf(x)}`;
      },
      point = (l: SF.RallyLeader | null | undefined) => (l?.points.length ? l.points[l.points.length - 1] : null),
      delta = (us: number) => `<span class="rh-d ${us > 0 ? 'rh-bad' : 'rh-good'}">${esc(T.gap(us, how))}</span>`,
      out: { label: string; html: string; right: string; run?: string }[] = [];
    const lp = point(d.live?.leader),
      cp = point(d.live?.classLeader);
    out.push({
      label: 'Leader',
      html: lead
        ? `${mono(T.time(lead.us, how))} ${dim(esc(who(lead) + (lp ? ` · ${pointWord(lp.key, sc, d.stage)}` : '')))}`
        : dim('no time yet'),
      right: lp ? delta(lp.deltaUs) : rec ? dim(`rec ${mono(T.time(rec.us, how))}`) : ''
    });
    const className = T.className(sc.event, e?.classId);
    if (rec && lp && cls && lead && cls.entryId === lead.entryId)
      out.push({
        label: 'Record',
        html: `${mono(T.time(rec.us, how))} ${dim(esc(`· ${rec.no ? rec.no + ' ' : ''}${rec.name}${rec.date ? ' · ' + T.day(rec.date) : ''}`))}`,
        right: dim(esc(className))
      });
    else if (sc.event.classes.length)
      out.push({
        label: 'Class',
        html: cls ? `${mono(T.time(cls.us, how))} ${dim(esc(who(cls)))}` : dim('no time in this class yet'),
        right: cp && cls ? delta(cp.deltaUs) : dim(esc(className))
      });
    const src = sc.source(d.stage);
    out.push({
      label: 'Timing',
      html: `<span class="rh-src${T.levelClass(src?.state)}"${src?.why ? ` title="${esc(src.why)}"` : ''}><i></i>${esc(src ? `${src.name}${src.kind === 'ds' ? ' · ' + src.detail : ''} · ${src.inputs} · ${src.outputs}` : 'No source: type the times')}</span>`,
      right: dim(esc(src?.text || 'none'))
    });
    const [now, then] = [w.marshal.now, w.marshal.next].map(sc.entry);
    if (now || then)
      out.push({
        label: 'Marshal',
        html: now ? `${T.plate(now.no, true)} ${esc(T.nameOf(now))}` : dim('nobody yet'),
        right: then ? dim(esc(`then ${then.no} ${T.nameOf(then)}`)) : ''
      });
    const last = w.lastFinisher,
      le = sc.entry(last?.entryId);
    out.push({
      label: 'Last',
      html: last && le ? `${T.plate(le.no, true)} ${esc(T.nameOf(le))} ${dim(esc(`· ${w.group ? '' : `group ${le.groupId ?? '–'} · `}`) + mono(T.hm(last.result.wall)))}` : dim('nobody yet'), // prettier-ignore
      right: last ? `<span class="rh-d">${esc(T.resultText(last.result, how))}</span>` : '',
      ...(last ? { run: last.result.runId } : {})
    });
    const [a, b] = w.next2.map(sc.entry);
    out.push({
      label: 'Next',
      html: a ? `${T.plate(a.no, true)} ${esc(T.nameOf(a))}${b ? ' ' + dim(esc(`· then ${b.no} ${T.nameOf(b)}`)) : ''}` : dim('nobody'),
      right: ''
    });
    return out;
  }

  // the cars that ran a stage tonight, and how many there are: a car that went home after its run is one of both, a no-show of neither
  function ranOf(sc: Scene, stage: number): { n: number; of: number } {
    const ran = sc.rows(stage).filter(r => Rot.isRun(r.result)).map(r => r.entryId); // prettier-ignore
    const out = Rot.excluded(sc.results);
    return { n: ran.length, of: new Set([...ran, ...sc.event.entries.filter(e => e.checkIn === 'in' && !out.has(e.entryId)).map(e => e.entryId)]).size }; // prettier-ignore
  }
  // a jump start is seen by a sensor or by the board: with only the key nobody watches it
  const watched = (sc: Scene, stage: number) => {
    const src = sc.source(stage);
    return !!src?.id && !src.byHand;
  };

  function clockLine(d: Desk, sc: Scene): { text: string; cls: string; small: string } {
    const how = sc.cfg.timing,
      s = sc.cfgOf(d.stage).stage;
    switch (d.state) {
      case 'Idle': {
        const { n, of } = ranOf(sc, d.stage);
        return { text: '–', cls: 'rh-dim', small: `${d.group ? 'Waiting' : 'Free'} · ${n} of ${of} run` };
      }
      case 'Running':
        return {
          text: live('clock'),
          cls: '',
          small: s.startFinish ? 'Running' : `Running · lap ${Math.min(d.lap, d.laps)}: ${live('lap')}`
        };
      case 'Finished':
      case 'MaxTime': {
        const o = d.result,
          extra =
            (o?.penalties as SF.RallyResultPenalty[] | undefined)
              ?.filter(p => !p.removed && p.counted !== false)
              .reduce((n, p) => n + p.us, 0) || 0;
        return {
          text: esc(T.time(o?.shownUs ?? o?.measuredUs, how)),
          cls: d.state === 'MaxTime' ? 'rh-mx' : '',
          small: d.state === 'MaxTime' ? 'Max time' : esc(`${o?.marks.M ? 'Manual time' : 'Stage time'}${extra ? ` · ${T.time(o?.measuredUs, how)} ${T.gap(extra, how)}` : ' · provisional'}`) // prettier-ignore
        };
      }
      case 'DNF':
        return { text: 'DNF', cls: 'rh-mx', small: 'Did not finish' };
      case 'Closed': {
        const best = bestRow(sc, d.stage);
        return { text: esc(T.time(best?.us, how)), cls: 'rh-best', small: 'Stage best' };
      }
      default:
        return {
          text: esc(T.time(0, how)),
          cls: 'rh-dim',
          small: { Practice: 'Practice · timed run not started', Countdown: 'Starts on green', Ready: 'Ready to start', JumpStart: 'Starts again', Void: 'Waits for the re-run' }[d.state as string] || 'Not started' // prettier-ignore
        };
    }
  }
  function ring(d: Desk, sc: Scene, big = false): string {
    const len = big ? RING_BIG : RING,
      off = !d.entryId && !d.power && !!sc.source(d.stage)?.power,
      left = d.state === 'Running' ? leftPart(d, sc.view.nowUs) : off || d.state === 'MaxTime' ? 0 : 1,
      box = big ? [120, 60, 52] : [54, 27, 22],
      text = d.state === 'Running' ? live('left') : off ? 'OFF' : String(Math.round(d.maxTimeUs / 1e6)),
      small = d.state === 'Running' ? (big ? 'S TO MAX' : 'TO MAX') : off ? 'POWER' : 'MAX';
    return `<span class="rh-ring${big ? ' rh-big' : ''}${d.state === 'Running' ? tone(left) : ''}" data-ring="${len.toFixed(1)}"><svg viewBox="0 0 ${box[0]} ${box[0]}" aria-hidden="true"><circle class="rh-bg" cx="${box[1]}" cy="${box[1]}" r="${box[2]}"/><circle class="rh-fg${left ? '' : ' rh-none'}" cx="${box[1]}" cy="${box[1]}" r="${box[2]}"${d.state === 'Running' ? '' : ` stroke-dasharray="${(left * len).toFixed(1)} ${len.toFixed(1)}"`}/></svg><b>${text}<small>${small}</small></b></span>`;
  }

  // ---- the ten key caps ----
  function capClass(c: SF.HallCap, focus: boolean): string {
    return ['btn', c.id === 'stop' ? 'rh-stp' : '', c.id === 'max' ? 'rh-mxt' : '', c.act ? 'rh-act' : '', c.act && focus ? 'primary' : ''].filter(Boolean).join(' '); // prettier-ignore
  }
  const capsHtml = (list: readonly SF.HallCap[], focus: boolean, big = false) =>
    `<div class="rh-sk${big ? ' rh-big' : ''}">${list
      .map(c => `<button type="button" class="${capClass(c, focus)}" data-cap="${c.id}"${c.enabled ? '' : ' disabled'}><span>${esc(c.label)}</span><small><kbd>${esc(c.key)}</kbd></small></button>`)
      .join('')}</div>`; // prettier-ignore

  // two cars at once: which lane the desk shows, and what the other one does (Ctrl and the number of the stage again changes over too)
  function lanesHtml(sc: Scene, stage: number): string {
    const both = sc.lanes?.(stage) || [],
      now = deskOf(sc, stage).lane;
    if (both.length < 2) return '';
    return `<span class="rh-lanes" role="group" aria-label="Which lane">${both.map(d => { const e = sc.entry(d.entryId); return `<button type="button" class="${T.stateClass(d.state)}" data-lane="${d.lane}" aria-pressed="${d.lane === now}" title="Lane ${d.lane}: ${esc(T.stateWord(d.state))}${e ? ` · ${e.no} ${esc(T.nameOf(e))}` : ''} (Ctrl ${stage} changes the lane)"><i></i>Lane ${d.lane}</button>`; }).join('')}</span>`; // prettier-ignore
  }

  // ---- the desk as text ----
  type Parts = Record<'head' | 'band' | 'car' | 'clock' | 'mini' | 'facts' | 'say', string>;
  function parts(stage: number, sc: Scene): Parts {
    const d = deskOf(sc, stage),
      s = stageOf(sc, stage),
      e = sc.entry(d.entryId),
      b = band(d, sc),
      c = clockLine(d, sc),
      list = cells(d, sc),
      w = whereOf(sc, stage),
      m = sc.message(stage),
      n = w.nextGroup,
      first = sc.entry(w.next2[0]);
    const none = n && first ? `No car on the stage. Slot ${n.slot} at ${T.hm(n.startWall)}: group ${n.group}, ${first.no} ${T.nameOf(first)} first.` : first ? `No car on the stage. ${first.no} ${T.nameOf(first)} is next.` : 'No car on the stage.'; // prettier-ignore
    return {
      head: `${T.tile(s, 'lg')}<span class="rh-nm"><b>${esc(s.name)}</b><small>${esc(T.stageText(sc.cfgOf(stage)))}</small></span>${lanesHtml(sc, stage)}<span class="rh-fk"><span>focus <kbd>Ctrl ${stage}</kbd></span>${((key: string) => (key ? `<span>timing <kbd>${esc(key)}</kbd></span>` : ''))(timingKey(sc, stage))}</span>`,
      band: `<b>${esc(b.title)}</b><small>${b.sub}</small><span class="rh-k">${b.side}</span>${lateAsk(d, sc)}`,
      car: e
        ? `${T.face(sc.photo(e.driverId))}<span class="rh-who"><b>${T.plate(e.no)}<span>${esc(T.nameOf(e))}</span></b><small>${esc(T.carOf(e))} ${T.badge(sc.event, e.classId)}</small></span>`
        : `<p>${esc(d.state === 'Closed' ? 'Every run of this stage is done.' : none)}</p>`,
      clock: `<span class="rh-t"><b class="${c.cls}">${c.text}</b><small>${c.small}</small></span>${ring(d, sc)}`,
      mini: list.length
        ? `<div class="rh-mini" style="--n:${list.length}">${list.map(x => `<span${x.kind ? ` class="rh-${x.kind}"` : ''}><small>${esc(x.label)}</small>${x.live ? live(x.live) : esc(x.text)}</span>`).join('')}</div>`
        : '',
      facts: facts(d, sc)
        .map(f => `<div class="rh-fr"${f.run ? ` data-run="${esc(f.run)}" title="Open this run"` : ''}><i>${f.label}</i><span>${f.html}</span><span>${f.right}</span></div>`)
        .join(''), // prettier-ignore
      say: m ? `<p class="rh-say rh-${m.tone}">${esc(m.text)}</p>` : ''
    };
  }
  // the key that times a stage: its own, or the usual one when nothing is known of its timing ('' : it has none)
  function timingKey(sc: Scene, stage: number): string {
    const src = sc.source(stage);
    return src ? src.key : stage <= 5 ? `F${stage}` : '';
  }
  const deskClass = (d: Desk, sc: Scene) => `rh-sd ${T.stateClass(d.state)}${sc.focus === d.stage ? ' rh-foc' : ''}`;
  const FRAME =
    '<div class="rh-sd-h" data-part="head"></div><div class="rh-band" data-part="band"></div><div class="rh-sd-car" data-part="car"></div><div class="rh-sd-clock" data-part="clock"></div><div data-part="mini"></div><div class="rh-facts" data-part="facts"></div><div data-part="say" role="status"></div>';
  // a whole desk as text, with its moving values filled in (tests, print)
  function html(stage: number, sc: Scene): string {
    const d = deskOf(sc, stage),
      p = parts(stage, sc),
      frame = FRAME.replace(/data-part="(\w+)"([^>]*)>/g, (all, name: keyof Parts) => all + p[name]);
    return T.fill(`<article class="${deskClass(d, sc)}" style="--sc:${T.colourOf(stageOf(sc, stage))}" data-stage="${stage}">${sc.focus === stage ? '<span class="rh-foctag">Keys here</span>' : ''}${frame}${capsHtml(caps(sc, stage), sc.focus === stage)}</article>`, liveValues(d, sc, sc.view.nowUs)); // prettier-ignore
  }

  // ---- one stage in focus ----
  type BigParts = Record<'head' | 'band' | 'car' | 'clock' | 'laps' | 'deltas' | 'say' | 'table' | 'order' | 'source' | 'notes', string>;
  function bigParts(stage: number, sc: Scene): BigParts {
    const d = deskOf(sc, stage),
      s = stageOf(sc, stage),
      cfg = sc.cfgOf(stage),
      how = sc.cfg.timing,
      e = sc.entry(d.entryId),
      b = band(d, sc),
      c = clockLine(d, sc),
      rows = sc.rows(stage),
      rec = (sc.records[stage] || []).find(r => r.classId === null),
      w = whereOf(sc, stage),
      m = sc.message(stage),
      standing = sc.standings.rows.find(r => r.entryId === d.entryId),
      ran = ranOf(sc, stage),
      run = d.runId ? sc.results.find(r => r.runId === d.runId && r.status !== null) : null;
    const others = rows.filter(r => r.entryId !== d.entryId && r.status === 'ok'),
      lead = others[0],
      cls = others.find(r => r.classId === e?.classId),
      last = (l: SF.RallyLeader | null | undefined) => (l?.points.length ? l.points[l.points.length - 1] : null),
      deltaTile = (title: string, row: SF.RallyStageRow | undefined, l: SF.RallyLeader | null | undefined, extra = '') => {
        const p = last(l),
          gapUs = p ? p.deltaUs : null;
        return `<div><small>${esc(title)}</small><b class="${gapUs === null ? 'rh-dim' : gapUs > 0 ? 'rh-bad' : 'rh-good'}">${gapUs === null ? '–' : esc(T.gap(gapUs, how))}</b><span>${row ? esc(`${row.no} ${T.nameOf(sc.entry(row.entryId))} · `) + mono(T.time(row.us, how)) + esc((p ? ` · ${pointWord(p.key, sc, stage)}` : '') + extra) : 'no time yet'}</span></div>`;
      };
    const same = lead && cls && lead.entryId === cls.entryId,
      classed = sc.event.classes.length > 0,
      posNow = d.live?.pos ?? d.live?.projectedPos,
      posClass = d.live?.classPos ?? d.live?.projectedClassPos;
    const deltas = [
      deltaTile(
        same && classed ? 'To the stage and class leader' : 'To the stage leader',
        lead,
        d.live?.leader,
        same && classed ? ` · ${T.className(sc.event, e?.classId)}` : ''
      ),
      same || !e || !classed ? '' : deltaTile('To the class leader', cls, d.live?.classLeader, ` · ${T.className(sc.event, e.classId)}`),
      `<div><small>Stage record</small><b>${rec ? esc(T.time(rec.us, how)) : '–'}</b><span>${rec ? esc([rec.name, rec.car, T.day(rec.date, true)].filter(Boolean).join(' · ')) : 'none yet'}</span></div>`,
      `<div><small>${d.live?.pos ? 'Position on the stage' : 'Provisional position'}</small><b>${posNow ? `P${posNow} <span class="rh-unit">stage</span>` : '–'}</b><span>${esc([posClass && classed ? `P${posClass} in class` : '', standing?.label ? `overall ${/^\d/.test(standing.label) ? 'P' : ''}${standing.label} after stage ${sc.standings.after}` : ''].filter(Boolean).join(' · ')) || 'nothing to compare yet'}</span></div>`
    ].filter(Boolean);
    const practice = d.state === 'Practice' ? '' : practiceText(d, sc);
    const list = cells(d, sc);
    const onStage = e && !run ? `<tr class="rh-now"><td>·</td><td>${T.plate(e.no, true)}</td><td>${esc(T.nameOf(e))} · ${esc(T.stateWord(d.state).toLowerCase())}</td><td class="rh-n">${d.state === 'Running' ? live('clock') : '–'}</td><td class="rh-n">${last(d.live?.leader) ? `<span class="${last(d.live?.leader)!.deltaUs > 0 ? 'rh-bad' : 'rh-good'}">${esc(T.gap(last(d.live?.leader)!.deltaUs, how))}</span>` : ''}</td></tr>` : ''; // prettier-ignore
    // the five fastest, and the car on the stage when it has its time
    const shown = rows.filter((r, i) => i < 5 || r.entryId === d.entryId);
    const doneOn = (id: string) => rows.find(r => r.entryId === id);
    const src = sc.source(stage),
      pass = src?.lastPass,
      key = timingKey(sc, stage);
    const start = { standing: `Standing start · ${T.plural(cfg.run.lights.reds, 'red')}, then green`, flying: 'Flying start · first crossing', power: 'Start on power', manual: 'By hand' }[cfg.run.startType]; // prettier-ignore
    const by = [w.marshal.now, w.marshal.next].map(sc.entry).filter(x => !!x).map(x => `${x.no} ${T.nameOf(x)}`); // prettier-ignore
    return {
      head: `${T.tile(s, 'lg')}<span class="rh-nm"><b>${esc(s.name)}</b><small>${esc(T.stageText(cfg))}${rec ? ` · record ${mono(T.time(rec.us, how))}` : ''}</small></span>${lanesHtml(sc, stage)}<span class="rh-r">${w.group ? `<span class="rh-chip">Group ${esc(w.group)} · car ${Math.min(w.of, w.done + 1)} of ${w.of}</span>` : ''}${practice ? `<span class="rh-chip">Practice done · ${mono(practice)}</span>` : ''}</span>`,
      band: `<b>${esc(b.title)}</b><small>${b.sub}</small><span class="rh-k">${b.side}</span>${lateAsk(d, sc)}`,
      car: e
        ? `${T.face(sc.photo(e.driverId))}<div><b>${T.plate(e.no)}${esc(T.nameOf(e))}</b><small>${esc(T.carOf(e))} ${T.badge(sc.event, e.classId)}${standing?.pos ? ` overall ${/^\d/.test(standing.label) ? 'P' : ''}${esc(standing.label)} now` : ''}</small></div>`
        : `<div><b class="muted">No car on the stage</b><small>${w.next2[0] ? esc(`Next: ${sc.entry(w.next2[0])!.no} ${T.nameOf(sc.entry(w.next2[0]))}`) : ''}</small></div>`,
      clock: `<div class="rh-bigclock"><b class="${c.cls}">${c.text}</b><small>${d.state === 'Running' ? `Running stage time${cfg.stage.startFinish ? '' : ` · lap ${Math.min(d.lap, d.laps)} so far ${live('lap')}`}` : c.small}</small></div>${d.state === 'Countdown' || d.state === 'JumpStart' || d.lights.green ? T.lamps(cfg.run.lights.reds, d.lights.reds, d.lights.green).replace('rh-lamps5', 'rh-lamps5 rh-huge') : ''}${ring(d, sc, true)}`,
      laps: list.length
        ? `<div class="rh-laps" style="--n:${Math.min(8, Math.max(2, list.length))}">${list
            .map((x, i) => {
              const fast = x.delta !== null && x.delta !== undefined && x.delta < 0;
              const small = x.kind === 'run' ? 'running' : x.kind === 'empty' ? (i === list.length - 1 ? 'finish' : '') : x.cum || '';
              const note = x.kind === 'run' ? '…' : x.delta !== null && x.delta !== undefined ? T.gap(x.delta, how).replace('-', '−') : x.kind === '' && !cfg.stage.startFinish && i === 0 ? 'first lap' : ''; // prettier-ignore
              return `<div${x.kind ? ` class="rh-${x.kind}"` : ''}><small><span>${esc(x.label)}</span><span>${esc(small)}</span></small><b>${x.live ? live(x.live) : esc(x.text)}</b><em class="${note === '…' || !x.delta ? 'muted' : fast ? 'rh-good' : 'rh-bad'}">${esc(note) || '&nbsp;'}</em></div>`;
            })
            .join('')}</div>`
        : '',
      deltas: `<div class="rh-dlt" style="--n:${deltas.length}">${deltas.join('')}</div>`,
      say: m ? `<p class="rh-say rh-${m.tone}">${esc(m.text)}</p>` : '',
      table: `<h4>${esc(s.name)} tonight<span class="rh-r muted">${ran.n} of ${ran.of}</span></h4><table class="rh-sheet"><thead><tr><th>#</th><th>Car</th><th>Driver</th><th class="rh-n">Time</th><th class="rh-n">Gap</th></tr></thead><tbody>${shown
        .map(r => `<tr data-run="${esc(r.result.runId)}" title="Open this run"${r.entryId === d.entryId ? ' class="rh-now"' : ''}><td>${r.pos ?? '–'}</td><td>${T.plate(r.no, true)}</td><td>${esc(T.nameOf(sc.entry(r.entryId)))} ${T.badge(sc.event, r.classId, true)}</td><td class="rh-n${r.pos === 1 ? ' rh-best' : ''}">${esc(T.resultText(r.result, how))}</td><td class="rh-n muted">${r.gapUs ? esc(T.gap(r.gapUs, how)) : '–'}</td></tr>`)
        .join('')}${onStage}</tbody></table>`, // prettier-ignore
      order: `<h4>${w.group ? `Group ${esc(w.group)} · run order` : w.nextGroup ? `Group ${esc(w.nextGroup.group)} · from ${T.hm(w.nextGroup.startWall)}` : 'Run order'}</h4><div class="rh-ro">${(d.order.length ? d.order : w.next2)
        .map(id => {
          const x = sc.entry(id),
            r = doneOn(id),
            now = id === d.entryId && !r;
          if (!x) return '';
          return `<div class="${now ? 'rh-now' : ''}"${r ? ` data-run="${esc(r.result.runId)}" title="Open this run"` : now ? '' : ` data-call="${esc(id)}" title="Call this car"`}>${r ? T.ico('check', 14) : `<span class="rh-mono">${now ? '▶' : ''}</span>`}${T.plate(x.no, true)}<span>${esc(T.nameOf(x))}</span><em class="${r?.pos === 1 ? 'rh-best' : ''}">${r ? esc(T.resultText(r.result, how)) : now ? (d.state === 'Running' && !cfg.stage.startFinish ? `lap ${Math.min(d.lap, d.laps)}` : esc(T.stateWord(d.state).toLowerCase())) : id === d.next[0] ? 'next' : ''}</em></div>`;
        })
        .join('') || '<p>No group on this stage now.</p>'}</div>${by.length ? `<p class="muted">Marshal: ${esc(by.join(', then '))}</p>` : ''}`, // prettier-ignore
      source: `<h4>Timing source</h4><div class="rh-kv"><span>${cfg.stage.startFinish ? 'Beams' : 'Lap line'}</span><span class="rh-src${T.levelClass(src?.state)}"${src?.why ? ` title="${esc(src.why)}"` : ''}><i></i>${esc(src ? [src.name, src.detail, src.state === 'ok' ? '' : src.text].filter(Boolean).join(' · ') : 'none')}${pass ? ` · last pass ${T.hm(pass, true)}` : ''}</span><span>Start</span><span>${esc(start)}</span><span>Lights · power</span><span>${esc(src && src.outputs !== 'no lights/power' ? src.outputs : src?.kind === 'ds' ? 'Not on a DS: by hand' : 'By hand')}</span><span>Backup key</span><span>${key ? `<kbd>${esc(key)}</kbd> = ${esc(keyWord(cfg.stage))}${src && !src.keyNow ? ', when the source is lost' : ''}` : 'none'}</span><span>Max time</span><span>${mono(T.time(d.maxTimeUs, how))}${cfg.run.maxWarnBeforeSec ? ` · warning at ${mono(T.time(d.maxTimeUs - cfg.run.maxWarnBeforeSec * 1e6, how))}` : ''}</span></div>`,
      notes: notesHtml(d)
    };
  }
  // the laps of the practice this car has had here
  function practiceText(d: Desk, sc: Scene): string {
    const a = sc
      .run(d.runId)
      ?.attempts.filter(x => x.kind === 'practice')
      .pop();
    return a ? R.practice(a, sc.cfgOf(d.stage)).laps.map(l => T.time(l.us, sc.cfg.timing)).join(' / ') : ''; // prettier-ignore
  }
  // what a press of the backup key stands for
  const keyWord = (s: SF.RallyStage) =>
    s.startFinish ? 'the next beam' : s.type === 'crossover' ? 'the next crossing (lane 1, then lane 2)' : 'a crossing of the lap line'; // prettier-ignore
  const noteWord = (n: Pick<SF.RallyNote, 'kind' | 'text'>) => [Choices.NOTES.find(x => x[0] === n.kind)?.[1] || '', n.text].filter(Boolean).join(': '); // prettier-ignore
  function notesHtml(d: Desk): string {
    const on = d.attempt !== null && d.commands.includes('note'),
      list = (d.result?.notes || []) as SF.RallyNote[];
    return `<h4>Marshal note <kbd>${esc(K.keyOf('note'))}</kbd></h4>${list.map(n => `<p class="rh-note">${esc(noteWord(n))}${n.atUs !== undefined ? ' · at ' + mono(T.time(n.atUs)) : ''}</p>`).join('')}<p>Goes with this run; shown in the run detail and the report.</p><div class="rh-note-in"><input data-note maxlength="200" aria-label="Marshal note" placeholder="${on ? 'What happened?' : 'No car is on its run now'}"${on ? '' : ' disabled'}><button type="button" class="btn sm" data-note-add${on ? '' : ' disabled'}>Add</button></div><div class="rh-chips">${Choices.notes(
      typeof state !== 'undefined' ? state.settings : null
    )
      .map(
        n =>
          `<button type="button" class="rh-chip" data-note-kind="${n.kind}"${n.kind === 'other' ? ` data-note-word="${esc(n.label)}"` : ''}${on ? '' : ' disabled'}>${esc(n.label)}</button>`
      )
      .join('')}</div>`;
  }
  const BIG_FRAME =
    '<article class="rh-bd"><div class="rh-bd-h" data-part="head"></div><div class="rh-band" data-part="band"></div><div class="rh-bd-car" data-part="car"></div><div class="rh-bd-clk" data-part="clock"></div><div data-part="laps"></div><div data-part="deltas"></div><div data-part="say" role="status"></div><div data-caps></div></article><div class="rh-fcol"><div class="rh-box" data-part="table"></div><div class="rh-box" data-part="order"></div><div class="rh-box" data-part="source"></div><div class="rh-box" data-part="notes"></div></div>';

  // ---- on the page ----
  // Keeps one desk on the page up to date: draw(scene) after a change, frame(scene, nowUs) for every frame a clock runs. el gets the desk.
  function create(el: HTMLElement, stage: number, big = false) {
    el.innerHTML = big ? BIG_FRAME : FRAME + '<div data-caps></div>';
    const at: Record<string, HTMLElement> = {};
    el.querySelectorAll('[data-part]').forEach((x: HTMLElement) => (at[x.dataset.part!] = x));
    const capBox = el.querySelector('[data-caps]') as HTMLElement;
    capBox.innerHTML = capsHtml(
      K.CAPS.map(([id, , label]) => ({ id, key: K.keyOf(id), label, enabled: false, act: false, does: null })),
      false,
      big
    );
    const buttons = [...capBox.querySelectorAll('button')] as HTMLButtonElement[];
    let lives: [Element, string][] = [],
      rings: { box: HTMLElement; arc: Element; len: number; was: string; tone: string }[] = [],
      tag: HTMLElement | null = null;
    function find() {
      lives = [...el.querySelectorAll('[data-live]')].map((x: HTMLElement) => [x, x.dataset.live!]);
      rings = [...el.querySelectorAll('[data-ring]')].map((x: HTMLElement) => ({
        box: x,
        arc: x.querySelector('.rh-fg')!,
        len: Number(x.dataset.ring),
        was: '',
        tone: ''
      }));
    }
    function frame(sc: Scene, nowUs: number) {
      const d = deskOf(sc, stage),
        values = lives.length ? liveValues(d, sc, nowUs) : {};
      for (const [x, name] of lives) T.text(x, values[name] ?? '');
      if (d.state !== 'Running') return;
      const left = leftPart(d, nowUs);
      for (const r of rings) {
        const now = `${(left * r.len).toFixed(1)} ${r.len.toFixed(1)}`,
          t = tone(left).trim();
        if (now !== r.was) r.arc.setAttribute('stroke-dasharray', (r.was = now));
        if (t !== r.tone) {
          if (r.tone) r.box.classList.remove(r.tone);
          if (t) r.box.classList.add(t);
          r.tone = t;
        }
      }
    }
    function draw(sc: Scene, nowUs: number) {
      const d = deskOf(sc, stage),
        foc = sc.focus === stage,
        p: Record<string, string> = big ? bigParts(stage, sc) : parts(stage, sc);
      const cls = big ? `rh-fbody ${T.stateClass(d.state)}` : deskClass(d, sc);
      if (el.className !== cls) el.className = cls;
      el.style.setProperty('--sc', T.colourOf(stageOf(sc, stage)));
      if (!big && foc !== !!tag) {
        if (foc) {
          tag = document.createElement('span');
          tag.className = 'rh-foctag';
          tag.textContent = 'Keys here';
          el.prepend(tag);
        } else {
          tag?.remove();
          tag = null;
        }
      }
      let changed = false;
      for (const k of Object.keys(p)) {
        // (a note that is being typed is left alone)
        if (k === 'notes' && at[k]?.contains(document.activeElement) && (at[k].querySelector('[data-note]') as HTMLInputElement)?.value) continue; // prettier-ignore
        if (T.patch(at[k], p[k])) changed = true;
      }
      if (!big) at.car.classList.toggle('rh-none', !d.entryId);
      caps(sc, stage).forEach((c, i) => {
        const b = buttons[i],
          want = capClass(c, foc);
        if (b.className !== want) b.className = want;
        if (b.disabled === c.enabled) b.disabled = !c.enabled;
        T.text(b.firstElementChild, c.label);
      });
      if (changed) find();
      frame(sc, nowUs);
    }
    return { el, stage, big, draw, frame };
  }

  const api = { ASKS, timingKey, lateAsk, ranOf, parts, bigParts, html, caps, cells, band, facts, liveValues, clockUs, deskOf, stageOf, whereOf, pointWord, keyWord, noteWord, flagsText, FLAGS, WHY, create }; // prettier-ignore
  root.StageDesk = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var StageDesk: typeof StageDeskLib;
