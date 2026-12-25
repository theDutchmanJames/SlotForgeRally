// Start the rally (SlotForge Rally): the card across the top of Home. On a rally night a slot per stage with who is on it and who is next, the time slot, the
// checks and one red button that follows the state of the rally; without a rally the ways to make one; at practice one stage with one driver and one car.
// Text only: homepage.ts puts it on the page, fills the moving values and does what the buttons say.
const StartCardLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const F: typeof HomeFactsLib = node ? require!('./homefacts.js') : root.HomeFacts;
  const B: typeof HomeBoardsLib = node ? require!('./homeboards.js') : root.HomeBoards;
  const T: typeof HallTextLib = node ? require!('../hall/halltext.js') : root.HallText;
  const Bar: typeof HallBarLib = node ? require!('../hall/hallbar.js') : root.HallBar;
  const Records: typeof RallyRecordsLib = node ? require!('../rallyrecords.js') : root.RallyRecords;
  type Data = SF.HomeData;
  type Scene = SF.HallScene;
  const { esc, ico, live, plural } = T;

  // ---- the words of a rally ----
  /** the red button by the state of the card */
  function button(d: Data): { go: string; text: string; icon: string } {
    if (d.mode === 'practice') return { go: 'practice', text: 'Start practice run', icon: 'play' };
    switch (d.state) {
      case 'running':
        return { go: 'hall', text: 'Open Hall Control', icon: 'arrow' };
      case 'crashed':
        return { go: 'resume', text: 'Resume the rally', icon: 'play' };
      case 'paused':
        // (every run is in: what is left is the final check, a page of Results)
        if (d.scene?.event.state === 'provisional' || (d.scene && F.allDone(d.scene)))
          return { go: 'results', text: 'Open the results', icon: 'arrow' };
        return { go: 'start', text: 'Continue the rally', icon: 'play' };
      case 'finished':
        return { go: 'results', text: 'Open the results', icon: 'arrow' };
      case 'planned':
        return { go: 'start', text: 'Start the rally', icon: 'play' };
      default:
        return { go: 'newrally', text: 'New rally', icon: 'plus' };
    }
  }
  function label(d: Data, sc: Scene): string {
    const today = new Date(d.now).toLocaleDateString('sv-SE');
    return d.state === 'finished' ? 'Finished rally' : sc.event.date === today || (d.state === 'running' && !F.otherDay(sc, sc.view.wall)) ? "Tonight's rally" : sc.event.date > today ? 'Next rally' : 'This rally'; // prettier-ignore
  }
  // the hours by the plan: 19:00–21:25
  function hours(sc: Scene): string {
    const r = F.rotation(sc);
    return sc.event.startWall === null ? '' : T.hm(sc.event.startWall) + (r ? `–${T.hm(r.endWall)}` : '');
  }
  function chips(d: Data, sc: Scene): string {
    const e = sc.event,
      inside = e.entries.filter(x => x.checkIn !== 'wd'),
      people = new Set(inside.map(x => x.driverId)).size,
      sizes = e.groups.map(g => new Set(g.driverIds.filter(id => inside.some(x => x.driverId === id))).size),
      even = sizes.length && sizes.every(n => n === sizes[0]),
      st = sc.standings,
      chip = (icon: string, a: string, b = '', cls = '') => `<span class="rm-chip${cls}">${icon}${esc(a)}${b ? ` <small>${esc(b)}</small>` : ''}</span>`,
      state =
        d.state === 'running'
          ? chip('<i class="rm-dot"></i>', 'Running', st.after ? `after stage ${st.after} of ${st.of}` : 'the first stage', ' live')
          : d.state === 'crashed' || d.state === 'paused'
            ? chip('<i class="rm-dot amber"></i>', d.state === 'crashed' ? 'Still open' : F.allDone(sc) ? 'All runs done' : 'Under way', F.allDone(sc) ? 'not final yet' : `${sc.view.runsDone} of ${plural(F.runsOf(sc), 'run')} done`) // prettier-ignore
            : d.state === 'finished'
              ? chip('<i class="rm-dot off"></i>', 'Final')
              : chip('<i class="rm-dot off"></i>', e.state === 'checkin' ? 'Check-in' : 'Not started', hours(sc) ? `${T.day(e.date)} · ${hours(sc)}` : T.day(e.date)); // prettier-ignore
    return [
      state,
      chip(
        ico('users', 14),
        plural(people, 'driver'),
        `${plural(inside.length, 'car')}${e.classes.length ? ` · ${plural(e.classes.length, 'class', 'classes')}` : ''}`
      ),
      e.groups.length
        ? chip('', e.groups.length > 1 ? `Groups ${e.groups[0].id}–${e.groups[e.groups.length - 1].id}` : `Group ${e.groups[0].id}`, `${even ? `${e.groups.length} × ${sizes[0]} · ` : ''}${sc.cfg.groups.slotMin} min a stage`) // prettier-ignore
        : '',
      e.simulated ? chip('', 'Demo', 'virtual hall') : '',
      chip(ico('rules', 14), String(sc.cfg.name || 'Default rulebook'))
    ].join('');
  }
  const modes = (d: Data) =>
    `<span class="rm-mode" role="group" aria-label="Mode"><button type="button" data-hmode="night" aria-pressed="${d.mode !== 'practice'}"${d.mode !== 'practice' ? ' class="on"' : ''}>${ico('flag', 14)}Rally night</button><button type="button" data-hmode="practice" aria-pressed="${d.mode === 'practice'}"${d.mode === 'practice' ? ' class="on"' : ''}>${ico('timing', 14)}Practice run</button></span>`;
  function head(d: Data): string {
    const sc = d.scene!;
    return `<span class="rm-tile">${ico('route', 22)}</span><div class="rm-ht"><span class="rm-eye">${label(d, sc)}</span><button type="button" class="rm-title" data-hdo="pick" aria-haspopup="menu" title="Choose another rally"><h3>${esc(sc.event.name)}</h3>${ico('chevron', 16)}</button><div class="rm-chips">${chips(d, sc)}</div></div><div class="r">${modes(d)}</div>`;
  }
  // which time slot, how much of it is gone, the next change
  function slotLine(d: Data): string {
    const sc = d.scene!,
      r = F.rotation(sc),
      c = sc.view.clock;
    if (!r || d.state !== 'running' || !c) return '';
    const gone = F.otherDay(sc, sc.view.wall) && sc.view.wall > r.now.startWall;
    const len = r.now.endWall - r.now.startWall,
      part = Math.max(0, Math.min(100, Math.round((100 * (sc.view.wall - r.now.startWall)) / len))),
      when = { before: `starts ${F.otherDay(sc, sc.view.wall) ? T.day(sc.event.date) + ' at ' : ''}${T.hm(r.now.startWall)}`, stage: `slot ends ${T.hm(r.now.endWall)}`, changeover: `slot ${r.slot + 1} starts ${T.hm(r.next?.startWall)}`, over: 'over the plan' }[c.phase],
      still = gone || c.phase === 'over' || F.allDone(sc); // prettier-ignore
    return `<span><b>Time slot ${r.slot} of ${r.slots}</b> <span class="muted">· ${T.hm(r.now.startWall)}–${T.hm(r.now.endWall)}</span></span><span class="rm-fill"><span style="width:${part}%"></span></span><span class="t">${esc(F.allDone(sc) ? 'every run is done' : gone ? `the plan was for ${T.day(sc.event.date)}` : when)}${still ? '' : ` <small>· in</small> ${live('left')}`}</span>`;
  }

  // ---- a stage ----
  const SHORT: Record<string, string> = { lapLoop: 'Lap loop', pointToPoint: 'Point-to-point', crossover: 'Two-lane crossover', longLoop: 'Long loop' }; // prettier-ignore
  function about(sc: Scene, stage: number): string {
    const c = sc.cfgOf(stage),
      s = c.stage,
      src = sc.source(stage);
    return [
      SHORT[s.type],
      s.type === 'lapLoop'
        ? plural(s.laps, 'lap')
        : s.type === 'crossover'
          ? plural(s.laps, 'double lap')
          : s.lengthM
            ? `${s.lengthM} m`
            : '',
      s.splits ? plural(s.splits, 'split') : '',
      s.surface,
      T.START[c.run.startType],
      src?.name || ''
    ]
      .filter(Boolean)
      .join(' · ');
  }
  // what the desk of a stage shows under the car
  function doing(sc: Scene, stage: number): string {
    const x = F.deskOf(sc, stage),
      how = sc.cfg.timing,
      c = sc.cfgOf(stage),
      w = sc.where.find(y => y.stage === stage),
      beat = F.beat(sc, stage),
      record = beat.record ? `<span class="vs">record ${esc(T.time(beat.record.us, how))}</span>` : '',
      before = w?.lastFinisher && sc.entry(w.lastFinisher.entryId),
      last = before ? `last: #${before.no} ${esc(T.nameOf(before).split(' ')[0])} <b class="rm-num">${esc(T.resultText(w!.lastFinisher!.result, how))}</b>` : '', // prettier-ignore
      best = beat.best
        ? `${F.otherDay(sc, sc.view.wall) ? 'best so far' : 'best tonight'} <b class="rm-num rm-best">${esc(T.time(beat.best.us, how))}</b>`
        : '',
      late = x.late?.amber && x.group ? `Group ${esc(x.group)} <b>${T.late(x.late.min)} late</b>` : '',
      line = (l: string[]) => `<span class="ln">${l.filter(Boolean).join(' · ')}</span>`;
    switch (x.state) {
      case 'Running':
        return `<span class="rm-clock">${live(`clock-${stage}`)}${c.stage.startFinish ? '' : `<small>lap ${Math.min(x.lap, x.laps)}/${x.laps}</small>`}</span>${x.held ? '<span class="vs hot">stopped by the marshal</span>' : record}`;
      case 'Countdown':
      case 'JumpStart':
        return `<span class="rm-lights" role="img" aria-label="${x.lights.reds} of ${c.run.lights.reds} reds lit">${Array.from({ length: c.run.lights.reds }, (_, i) => `<b${x.lights.green ? ' class="g"' : i < x.lights.reds ? ' class="r"' : ''}></b>`).join('')}</span><span class="rm-clock dim">${x.state === 'JumpStart' ? 'Jump start' : '0.00'}</span>${record}`;
      case 'Practice':
        return line([
          c.run.practice.mode === 'laps' ? `Practice lap <b>${Math.min(x.lap, x.laps)} of ${x.laps}</b>` : 'Practice',
          last || best
        ]);
      case 'Finished':
      case 'MaxTime':
      case 'DNF':
        return `<span class="rm-clock">${esc(T.resultText(x.result, how))}${x.live?.pos ? `<small>P${x.live.pos}</small>` : ''}</span>${record}`;
      default:
        return line([late, last, best]);
    }
  }
  function slot(d: Data, stage: number): { html: string; cls: string } {
    const sc = d.scene!,
      s = sc.event.stages.find(x => x.stage === stage)!,
      x = F.deskOf(sc, stage),
      w = sc.where.find(y => y.stage === stage),
      e = sc.entry(x.entryId),
      after = F.nextOn(sc, stage),
      next = sc.entry(after[0]),
      photo = (id: string) => sc.photo(id) || d.photo(id),
      on = d.state === 'running',
      top = `${T.tile(s, 'lg')}<span class="rm-eye">Stage ${stage} · ${esc(s.name)}</span><span class="meta">${esc(about(sc, stage))}</span>`,
      state = `<span class="state"><span class="rm-rs ${T.stateClass(x.state)}${x.state === 'Running' ? ' beat' : ''}"><i></i>${esc(T.stateWord(x.state))}</span></span>`;
    const here = F.hereOn(sc, stage)?.group,
      group = here && here !== '*' ? here : (next?.groupId ?? null),
      progress = group && w?.of && w.group === group ? `Group ${group} · ${w.done} of ${w.of}` : group ? `Group ${group}` : '',
      line = (p: SF.RallyEntry) => `<div class="next"><span class="lab">Next</span>${B.mini(photo(p.driverId))}<span class="who"><b>#${p.no} ${esc(T.nameOf(p))}</b> · ${esc(p.carName || '')}</span><span class="grp">${esc(progress)}</span></div>`; // prettier-ignore
    if (e)
      return {
        cls: '',
        html: `${top}<div class="now"><span class="nm">${esc(T.nameOf(e))}</span><span class="car">${T.plate(e.no)}<span>${esc(e.carName || '')}</span>${T.badge(sc.event, e.classId)}${e.tags.includes('junior') ? '<span class="muted">· junior</span>' : ''}</span><div class="live">${doing(sc, stage)}</div></div>${next ? line(next) : ''}<span class="por">${B.portrait(photo(e.driverId))}</span>${state}`
      };
    if (next)
      return {
        cls: ' wait',
        html: `${top}<div class="now"><span class="nm">${esc(T.nameOf(next))}</span><span class="car">${T.plate(next.no)}<span>${esc(next.carName || '')}</span>${T.badge(sc.event, next.classId)}</span><div class="live">${on && next.checkIn !== 'notYet' ? doing(sc, stage) : `<span class="ln">${group ? `Group <b>${esc(group)}</b> ${sc.event.slot > 0 ? 'is here' : 'starts here'}` : 'First car'}${next.checkIn === 'notYet' ? ' · not checked in yet' : ''}</span>`}</div></div>${sc.entry(after[1]) ? line(sc.entry(after[1])!) : ''}<span class="por">${B.portrait(photo(next.driverId))}</span>${on ? state : ''}`
      };
    // (free: who comes, and when)
    const none = F.nobody(sc, stage),
      g = none ? null : F.groupTo(sc, stage),
      who = g ? F.comingUp(sc, g.group, stage, g.slot).slice(0, 2) : [],
      title = none ? none.title : on || sc.event.slot > 0 ? 'Free this slot' : 'Free at the start';
    return {
      cls: ' open',
      html: `${top}<div class="now"><span class="nm">${title}</span><span class="car muted">${g ? `Group ${esc(g.group)}${g.startWall ? ` at ${T.hm(g.startWall)}` : ''}${who.length ? ` (${who.map(y => `#${y.no} ${esc(T.nameOf(y).split(' ')[0])}`).join(', ')} first)` : ''}${on ? ' · the stage is free until then' : ''}` : esc(none?.why || '')}</span></div><div class="acts"><button type="button" class="btn sm" data-hdo="try" data-stage="${esc(s.id)}">${ico('timing', 15)}Practice run</button><button type="button" class="btn sm ghost" data-hdo="sensors" data-stage="${esc(s.id)}">${ico('lines', 15)}Sensor check</button></div><span class="por">${B.HELMET}</span>${on ? state : ''}`
    };
  }

  // ---- the foot ----
  /** the pill of the checks: how the timing is, and how much there is to know */
  function pill(timing: readonly SF.HomeCheck[], next: readonly SF.HomeCheck[], one = ''): string {
    const bad = [...timing, ...next].filter(x => x.level === 'bad').length,
      warn = [...timing, ...next].filter(x => x.level === 'warn').length,
      n = timing.length,
      ok = timing.filter(x => x.level !== 'bad').length,
      text = !n ? 'No timing chosen yet' : one ? `${one} ${ok ? 'timed' : 'not timed'}` : ok === n ? (n === 1 ? 'The stage is timed' : `All ${plural(n, 'stage')} timed`) : `${ok} of ${plural(n, 'stage')} timed`; // prettier-ignore
    return `<button type="button" class="rm-check${bad ? ' bad' : warn ? ' warn' : n ? '' : ' off'}" data-hdo="check" aria-haspopup="dialog"><i></i>${esc(text)}${bad ? ` · <em class="hot">${bad} to fix</em>` : warn ? ` · <em>${warn} to know</em>` : ''} · Check${ico('chevron', 14)}</button>`;
  }
  function foot(d: Data, timing: readonly SF.HomeCheck[], next: readonly SF.HomeCheck[]): string {
    const b = button(d),
      go = `<button type="button" class="rm-gobtn" data-hdo="${b.go}">${b.icon === 'play' ? `<svg class="fill" viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="M7 4v16l12-8z"/></svg>` : ''}${b.text}${b.icon === 'arrow' ? ico('arrow', 18) : ''}</button>`;
    if (d.mode === 'practice')
      return `${pill(timing, [], F.practiceOf(d)?.stage.name || '')}<span class="rm-rule">Practice runs are kept for your PBs and history, <b>never in rally results</b></span><span class="sp"></span>${go}`;
    const cfg = d.scene!.cfg;
    return `${pill(timing, next)}<span class="rm-rule">Max time <b class="rm-num">${cfg.run.maxTimeSec} s</b> · jump start: <b>${esc(F.jumpText(cfg))}</b> · tie-break: <b>${esc(F.tieText(cfg))}</b></span><span class="sp"></span>${d.state === 'crashed' ? '<button type="button" class="btn" data-hdo="drop">Close it</button>' : ''}${d.scene!.event.rotation ? `<button type="button" class="btn" data-hdo="rotation">${ico('rotation', 15)}Rotation board</button>` : ''}${go}`;
  }

  // ---- the whole card ----
  function night(d: Data, timing: readonly SF.HomeCheck[], next: readonly SF.HomeCheck[], notice = ''): string {
    const sc = d.scene!,
      line = slotLine(d);
    return `<div class="rm-head" data-hp="head">${head(d)}</div>${notice}<div class="rm-rot" data-hp="slot"${line ? '' : ' hidden'}>${line}</div><div class="rm-stages">${F.order(
      sc
    )
      .map(n => {
        const s = slot(d, n),
          st = sc.event.stages.find(x => x.stage === n)!;
        return `<div class="rm-slot${s.cls}" data-hslot="${n}" style="--c:${T.colourOf(st)};--sc:${T.colourOf(st)}">${s.html}</div>`;
      })
      .join(
        ''
      )}${sc.event.stages.length ? '' : '<p class="rm-none">This rally has no stages yet. Open it to choose them.</p>'}</div><div class="rm-hfoot" data-hp="foot">${foot(d, timing, next)}</div>`;
  }
  /** no rally yet: the ways to make one. `last`: the rally to copy; `round`: the next round of the championship */
  function none(
    d: Data,
    more: {
      last?: { name: string; date: string; cars: number } | null;
      round?: { champ: string; n: number; of: number } | null;
      guide?: boolean;
    }
  ): string {
    // prettier-ignore
    const add = (t: string) => `<li>${ico('check', 16)}${t}</li>`,
      start = (id: string, t: string, text: string) => `<button type="button" class="rm-ready" data-hdo="ready" data-ready="${id}"><b>${t}</b>${text}<em>${id === 'demo' ? 'Start the demo' : 'Use and edit'}</em></button>`,
      cell = (c: string, i: number) => `<span class="c${c ? ' on' : ''}" style="--c:${T.COLOURS[i]}">${c || '–'}</span>`,
      plan: [string, string[]][] = [
        ['19:00', ['A', 'C', 'B', 'D', '']],
        ['19:30', ['B', 'A', '', 'C', 'D']],
        ['20:00', ['D', 'B', 'A', '', 'C']]
      ];
    return `<div class="rm-ec-l"><div class="rm-ec-hd"><span class="rm-tile">${ico('route', 22)}</span><div><h3>No rally yet</h3><p>Plan tonight's rally: stages, entries, groups and the rotation. It starts from the default rulebook.</p></div>${d.stages.length && d.drivers.length ? `<div class="r">${modes(d)}</div>` : ''}</div>
      <ul class="rm-clean rm-adds">${add('Every stage timed at once, each with its own clock; a Rally board adds lights and power')}${add('Groups rotate golf-style around the stages, with a time slot per stage')}${add('Live standings overall and per class on every live screen')}</ul>
      <div class="rm-acts"><button type="button" class="btn primary" data-hdo="newrally">${ico('plus', 15)}New rally</button><button type="button" class="btn" data-hdo="try">${ico('timing', 15)}Practice run</button><span class="rm-hint">or <button type="button" class="rm-link" data-hdo="guide">open the setup guide again</button></span></div>
      <div class="rm-starts">${start('club', 'Club night', '3 stages, 1 group, everyone in one class')}${more.last ? start('copy', 'Copy the last rally', `${esc(more.last.name)} · ${esc(T.day(more.last.date))} · ${plural(more.last.cars, 'car')}`) : ''}${more.round ? start('round', 'Next championship round', `${esc(more.round.champ)}, round ${more.round.n} of ${more.round.of} · the roster as entries`) : ''}${start('demo', 'Demo rally', '22 cars, 5 stages and 4 groups on the virtual hall: no hardware needed')}</div></div>
      <div class="rm-ec-r"><div class="rm-minirot"><span></span>${T.COLOURS.map((c, i) => `<span class="h" style="--c:${c}">S${i + 1}</span>`).join('')}${plan.map(([t, l]) => `<span class="g">${t}</span>${l.map(cell).join('')}`).join('')}</div><p class="rm-hint">A rally night on the rotation board: 25 minutes on each stage, 5 minutes to change, then every group moves on.</p></div>`;
  }

  /** practice: one stage, one driver, one car */
  function practice(
    d: Data,
    timing: readonly SF.HomeCheck[],
    recent: readonly SF.RallyRunRow[] = [],
    classes: readonly SF.RallyClass[] = []
  ): string {
    // prettier-ignore
    const p = d.practice!,
      f = F.practiceOf(d);
    if (!f) return `<div class="rm-head"><span class="rm-tile">${ico('timing', 22)}</span><div class="rm-ht"><span class="rm-eye">Practice run</span><h3>No stage yet</h3></div><div class="r">${modes(d)}</div></div><p class="rm-none">Make a stage in the Database first: its name, its length and how it is timed.</p><div class="rm-hfoot"><span class="sp"></span><button type="button" class="rm-gobtn" data-hdo="newstage">Add a stage</button></div>`; // prettier-ignore
    const s = f.stage,
      driver = d.drivers.find(x => x.id === p.driverId),
      car = d.cars.find(x => x.id === p.carId),
      who = driver ? Records.driverName(driver) : 'Choose a driver',
      what = car ? Records.carName(car) : 'No car chosen',
      laps = s.type === 'lapLoop' ? plural(s.laps, 'lap') : s.type === 'crossover' ? plural(s.laps, 'double lap') : '',
      src = timing[0],
      mine = f.classRecord && f.classRecord.driverId === p.driverId,
      chip = (a: string, b = '') => `<span class="rm-chip">${esc(a)}${b ? ` <small>${esc(b)}</small>` : ''}</span>`,
      step = (key: string, n: number, min: number, max: number, name: string) => `<span class="rm-step" role="group" aria-label="${name}"><button type="button" data-hstep="${key}" data-by="-1" aria-label="Fewer"${n <= min ? ' disabled' : ''}>−</button><output>${n}</output><button type="button" data-hstep="${key}" data-by="1" aria-label="More"${n >= max ? ' disabled' : ''}>+</button></span>`, // prettier-ignore
      times = recent.filter(r => r.stageId === s.id && r.driverId === p.driverId && r.carId === p.carId && r.measuredUs !== null && r.status === 'ok').slice(0, 5), // prettier-ignore
      fast = Math.min(...times.map(r => r.measuredUs!)),
      start = T.START[f.cfg.run.startType];
    const live = f.pb !== null
        ? `<span class="rm-clock best">${esc(T.time(f.pb))}<small>PB</small></span><span class="vs">${[f.record ? (f.pb <= f.record.us ? 'the stage record' : `${esc(T.gap(f.pb - f.record.us))} to the record`) : '', f.classRecord ? `${esc(f.classRecord.className)} record ${esc(T.time(f.classRecord.us))}${mine ? ` (yours, ${esc(T.day(new Date(f.classRecord.wall).toLocaleDateString('sv-SE')))})` : ''}` : ''].filter(Boolean).join(' · ')}</span>`
        : `<span class="ln">No time yet with this car on this stage</span>`; // prettier-ignore
    return `<div class="rm-head"><span class="rm-tile">${ico('timing', 22)}</span><div class="rm-ht"><span class="rm-eye">Practice run</span><h3>${esc(s.name)}</h3><div class="rm-chips">${chip(SHORT[s.type], [laps, s.lengthM ? `${s.lengthM} m` : ''].filter(Boolean).join(' · '))}${chip(start[0].toUpperCase() + start.slice(1))}${src?.sub ? chip(src.sub) : ''}</div></div><div class="r">${modes(d)}</div></div>
      <div class="rm-prac"><div class="rm-slot big" style="--c:${T.colourOf(s)};--sc:${T.colourOf(s)}">${T.tile(s, 'lg')}<span class="rm-eye">Stage ${s.stage} · ${esc(s.name)}${s.surface ? ` · ${esc(s.surface)}` : ''}</span><span class="meta">${esc([laps, `max time ${f.cfg.run.maxTimeSec} s`, f.record ? `record ${T.time(f.record.us)} (${f.record.driverName})` : 'no record yet'].filter(Boolean).join(' · '))}</span>
        <div class="now"><span class="nm">${esc(who)}</span><span class="car"><span>${esc(what)}</span>${car ? B.badge(classes, String(car.raceClass || '')) : ''}</span><div class="live">${live}</div></div>
        <div class="acts"><button type="button" class="btn sm ghost" data-hdo="driver" aria-haspopup="menu">${ico('users', 15)}Change driver</button><button type="button" class="btn sm ghost" data-hdo="car" aria-haspopup="menu">${ico('car', 15)}Browse cars</button></div>
        <span class="por">${B.portrait(d.photo(p.driverId))}</span><span class="state"><span class="rm-rs rh-rs-prac"><i></i>Practice</span></span></div>
      <div class="rm-pick"><div class="rm-row"><span>Stage</span><span class="rm-stpick">${d.stages.map(x => `<button type="button" data-hstage="${esc(x.id)}" aria-pressed="${x.id === s.id}" style="--c:${T.colourOf(x)}"${x.id === s.id ? ' class="on"' : ''}>${T.tile(x, 'sm')}${esc(x.name)}</button>`).join('')}</span></div>
        <div class="rm-row"><span>Warm-up laps</span><span>${step('warmup', p.warmup, 0, 10, 'Warm-up laps')} <span class="rm-hint">before the timed run</span></span></div>
        <div class="rm-row"><span>Runs</span><span>${step('runs', p.runs, 1, 50, 'Runs')} <span class="rm-hint">back to back, 20 s apart</span></span></div>
        <div class="rm-row"><span>Ghost</span><button type="button" class="rm-tgl${p.ghost ? ' on' : ''}" role="switch" aria-checked="${p.ghost}" data-hdo="ghost"><i></i>Race my PB on the screen</button></div>
        <div class="rm-row"><span>Last 5 runs</span><span class="rm-num">${times.length ? times.map(r => (r.measuredUs === fast ? `<span class="good">${esc(T.time(r.measuredUs))}</span>` : esc(T.time(r.measuredUs)))).join(' · ') : '–'}</span></div></div></div>
      <div class="rm-hfoot">${foot(d, timing, [])}</div>`;
  }

  const liveValues = (sc: Scene, nowUs: number) => Bar.liveValues(sc, nowUs);
  const api = { button, label, hours, chips, head, slotLine, about, slot, pill, foot, night, none, practice, liveValues };
  root.StartCard = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var StartCard: typeof StartCardLib;
