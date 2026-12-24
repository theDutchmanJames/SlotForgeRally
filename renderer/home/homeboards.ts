// The cards of Home as text (SlotForge Rally): one function per card of homecatalogue.ts, from what homefacts.ts gives. homepage.ts puts them in the grid
// and fills the moving values (data-live). No page, no clock.
const HomeBoardsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const F: typeof HomeFactsLib = node ? require!('./homefacts.js') : root.HomeFacts;
  const C: typeof HomeCatalogueLib = node ? require!('./homecatalogue.js') : root.HomeCatalogue;
  const T: typeof HallTextLib = node ? require!('../hall/halltext.js') : root.HallText;
  const U: typeof RallyUnitsLib = node ? require!('../rally/units.js') : root.RallyUnits;
  const Car: typeof CarStatsLib = node ? require!('../carstats.js') : root.CarStats;
  const Records: typeof RallyRecordsLib = node ? require!('../rallyrecords.js') : root.RallyRecords;
  const Game: typeof HomeGameLib = node ? require!('./homegame.js') : root.HomeGame;
  const Fs: typeof FirstStageLib = node ? require!('../firststage.js') : root.FirstStage;
  type Data = SF.HomeData;
  type Board = SF.HomeGridBoard;
  const { esc, ico, live, plural } = T;
  const HELMET =
    '<svg viewBox="0 0 120 140" aria-hidden="true"><path d="M8 140c3-26 22-40 52-40s49 14 52 40z" fill="currentColor" opacity=".55"/><path d="M47 92h28v14H47z" fill="currentColor" opacity=".4"/><path d="M26 66c0-30 18-48 42-48 24 0 40 18 40 44 0 18-8 30-20 34H44c-12-4-18-16-18-30z" fill="currentColor"/><path d="M58 46h48c2 8 1 18-3 24H66c-7 0-12-5-12-12 0-6 1-10 4-12z" fill="#0e1216" opacity=".5"/><path d="M31 60c9-22 33-31 55-27" fill="none" stroke="#fff" stroke-opacity=".3" stroke-width="6" stroke-linecap="round"/></svg>';
  const own = (photo: string) => /^(data:image\/|blob:|avatars\/|sfpic:|file:)/.test(photo);
  const portrait = (photo: string) => (own(photo) ? `<img src="${esc(photo)}" alt="">` : HELMET);
  const mini = (photo: string, colour = '') => `<span class="rm-mini"${colour ? ` style="--c:${colour}"` : ''}>${portrait(photo)}</span>`;
  const sc = (colour: string) => `style="--c:${colour}"`;
  const tile = (s: { stage: number; colour?: string }) => T.tile(s, 'sm');
  const num = (v: string | number) => `<b class="rm-num">${esc(v)}</b>`;
  const first = (name: string) => name.split(' ')[0];
  const thousands = (n: number) => n.toLocaleString('en-US');
  const km = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`);
  const day = (d: string | number, year = false) => T.day(typeof d === 'number' ? new Date(d).toLocaleDateString('sv-SE') : d, year);

  interface Out {
    title?: string;
    icon: string;
    tag?: string;
    head?: string;
    body: string;
    foot?: string;
    cls?: string;
  }
  const empty = (text: string) => `<p class="rm-none">${esc(text)}</p>`;
  const badge = (list: readonly SF.RallyClass[], id: string) => T.badge({ classes: list } as unknown as SF.RallyEvent, id);
  const NO_RALLY = 'This card fills in when a rally is on Home.';

  // ---- the rally ----
  function standings(d: Data, b: Board): Out {
    const by = C.optionOf(b, 'by') as string,
      n = Number(C.optionOf(b, 'count')),
      s = d.scene,
      head = `<span class="rm-minisel" role="group" aria-label="Standings">${[['overall', 'Overall'], ['class', 'Class'], ['group', 'Group']].map(([k, t]) => `<button type="button" data-hby="${k}" aria-pressed="${k === by}"${k === by ? ' class="on"' : ''}>${t}</button>`).join('')}</span>`; // prettier-ignore
    if (!s) return { icon: 'board', body: empty(NO_RALLY) };
    const st = s.standings,
      how = s.cfg.timing,
      early = Fs.ofScene(s), // (nobody has a place yet: the times so far, and the line that says when it starts)
      tag = early ? st.stamp : `after stage ${st.after} of ${st.of} · ${st.stamp}`,
      shown = s.event.stages.filter(x => s.results.some(r => r.stage === x.stage && r.status !== null)).map(x => x.stage),
      compared = st.blocks[0]?.stages.length ? st.blocks[0].stages : shown,
      bests = new Map(compared.map(x => [x, F.beat(s, x).best?.us ?? null]));
    if (!st.rows.some(r => r.done)) return { icon: 'board', head, tag: 'not started', body: empty('Nobody has a time yet. The standings follow every accepted run.') }; // prettier-ignore
    const cell = (r: SF.RallyStandingRow, stage: number) => {
      const x = s.results.find(y => y.entryId === r.entryId && y.stage === stage);
      if (!x || x.status === null) return '<td class="rm-open">–</td>';
      const row = s.rows(stage).find(y => y.entryId === r.entryId),
        us = row?.us ?? null;
      if (x.status !== 'ok') return `<td class="rm-mx">${us !== null ? esc(T.time(us, how)) : ''}<small>${esc(x.status)}</small></td>`;
      return `<td${us !== null && us === bests.get(stage) ? ' class="rm-best"' : ''}>${esc(T.time(us, how))}</td>`;
    };
    const line = (r: SF.RallyStandingRow, place: string, gap: string, far = false) => {
      const e = s.entry(r.entryId);
      return `<tr class="${place === '1' ? 'p1' : ''}${far ? ' far' : ''}"><td class="pos">${esc(place)}</td><td class="l who">${T.plate(r.no, true)}<span>${esc(T.nameOf(e))} <span class="cm">· ${esc(e?.carName || '')}</span></span></td><td class="l opt">${T.badge(s.event, r.classId)}</td>${compared.map(x => cell(r, x)).join('')}<td class="tot">${Fs.total(early ? r.soFarUs : r.totalUs, us => esc(U.fmtTotal(us, how)))}</td><td class="gap">${esc(gap)}</td></tr>`;
    };
    const headRow = `<thead><tr><th>Pos</th><th class="l">Driver · car</th><th class="l opt">Class</th>${compared.map(x => `<th>S${x}</th>`).join('')}<th>${early ? 'So far' : 'Total'}</th><th>Gap</th></tr></thead>`,
      cols = 5 + compared.length,
      gapOf = (us: number | null) => (us ? T.gap(us, how) : '–'),
      main = st.rows.filter(r => !r.block),
      section = (name: string, rows: string) => `<tr class="rm-sec"><td colspan="${cols}">${name}</td></tr>${rows}`;
    let body: string;
    if (by === 'class')
      body = s.event.classes
        .flatMap(c => {
          const rows = main.filter(r => r.classId === c.id).slice(0, Math.max(1, Math.round(n / 2)));
          return rows.length ? [section(T.badge(s.event, c.id), rows.map(r => line(r, r.classPos ? String(r.classPos) : r.label, gapOf(r.classGapUs))).join(''))] : []; // prettier-ignore
        })
        .join('');
    else if (by === 'group')
      body = s.event.groups
        .flatMap(g => {
          const rows = st.rows.filter(r => r.groupId === g.id && r.done).slice(0, Math.max(1, Math.round(n / 2)));
          return rows.length ? [section(`Group ${esc(g.id)}`, rows.map(r => line(r, r.label || '–', r.progress || gapOf(r.gapUs))).join(''))] : []; // prettier-ignore
        })
        .join('');
    else {
      const rows = main.slice(0, n),
        last = main.filter(r => r.pos !== null)[main.filter(r => r.pos !== null).length - 1];
      body = rows.map(r => line(r, r.label || '–', gapOf(r.gapUs))).join('') + (last && !rows.includes(last) ? line(last, last.label, gapOf(last.gapUs), true) : ''); // prettier-ignore
    }
    if (!body) {
      const some = by === 'class' ? s.event.classes.length : s.event.groups.length,
        [one, all] = by === 'class' ? ['class', 'classes'] : ['group', 'groups'];
      body = `<tr><td class="l" colspan="${cols}">${some ? `No ${one} has a time yet.` : `This rally has no ${all}.`}</td></tr>`;
    }
    const leaders = s.event.classes.flatMap(c => {
        const r = main.find(x => x.classId === c.id && x.classPos === 1);
        return r ? [`<b>${esc(c.name)}</b> ${esc(T.nameOf(s.entry(r.entryId)))}`] : [];
      }),
      others = st.blocks.slice(1).flatMap(x => x.groups),
      foot = [
        early ? `${Fs.eventWords(s.event)}.` : '',
        leaders.length ? `Class leaders: ${leaders.join(' · ')}.` : '',
        'Purple = fastest on the stage.',
        others.length && st.blocks[0].groups.length
          ? `${st.blocks[0].groups.length > 1 ? 'Groups' : 'Group'} ${esc(F.list(st.blocks[0].groups))} (${plural(st.blocks[0].cars, 'car')}) compare on ${plural(st.blocks[0].stages.length, 'stage')}; ${others.length > 1 ? 'groups' : 'group'} ${esc(F.list(others))} ran other stages and ${others.length > 1 ? 'rank in their own blocks' : 'ranks in its own block'}.`
          : ''
      ];
    return { icon: 'board', head, tag, body: `<div class="rm-scroll"><table class="rm-sd">${headRow}<tbody>${body}</tbody></table></div>`, foot: foot.filter(Boolean).join(' ') }; // prettier-ignore
  }

  function rotation(d: Data): Out {
    const s = d.scene,
      r = s && F.rotation(s);
    if (s && F.allDone(s)) return { icon: 'refresh', body: empty('Every run is done: nobody has to change stages any more.') };
    if (!s || !r)
      return {
        icon: 'refresh',
        body: empty(
          s
            ? s.cfg.groups.mode === 'free'
              ? 'The groups choose their own order: there is no rotation.'
              : 'This rally has no rotation: every car runs every stage in its own time.'
            : NO_RALLY
        )
      };
    const tag = `${s.cfg.groups.mode === 'golf' ? 'golf-style' : 'fixed order'} · ${s.cfg.groups.slotMin} min a stage`,
      stage = (n: number) => s.event.stages.find(x => x.stage === n)!,
      planned = s.event.startWall !== null,
      before = s.view.slot < 1 || (s.view.clock?.phase === 'before' && r.slot === 1 && !s.view.runsDone);
    const other = F.otherDay(s, d.now),
      past = other && s.event.startWall !== null && s.event.startWall < d.now,
      date = other ? T.day(s.event.date) : '';
    if (before) {
      const rows = r.groups.map(g => {
        const to = s.event.rotation!.cells[0][g.group];
        return `<li><b>Group ${esc(g.group)}</b><span class="dn"></span><span class="to">${to ? `${tile(stage(to))}${esc(stage(to).name)}` : 'Rest'}</span><span class="muted">${plural(s.event.entries.filter(e => e.groupId === g.group && e.checkIn !== 'wd').length, 'car')}</span></li>`; // prettier-ignore
      });
      return { icon: 'refresh', tag, body: `<div class="rm-rotc"><span class="big">${planned ? live('rotation') : '–'}</span><b>${planned ? past ? `Was planned for ${date}, ${T.hm(r.now.startWall)}` : other ? `Slot 1 starts ${date} at ${T.hm(r.now.startWall)}` : `Slot 1 starts at ${T.hm(r.now.startWall)}` : 'No start time yet'}</b><small>${plural(r.slots, 'time slot')}${planned ? ` · the last one ends ${T.hm(r.endWall)}` : ''}</small></div><ul class="rm-clean rm-mv">${rows.join('')}</ul>` }; // prettier-ignore
    }
    const clock = s.view.clock,
      top = past
        ? `<b>The plan was for ${date}</b><small>Time slot ${r.slot} of ${r.slots} · ${s.view.runsDone} of ${F.runsOf(s)} runs done</small>`
        : r.next
          ? `<b>Slot ${r.slot + 1} starts at ${T.hm(r.next.startWall)}</b><small>Time slot ${r.slot + 1} of ${r.slots} · ${clock?.phase === 'changeover' ? `slot ${r.slot} is over: change stages` : `slot ${r.slot} ends ${T.hm(r.now.endWall)}, then ${s.cfg.groups.changeoverMin} min to change`}</small>`
          : `<b>The last slot</b><small>Time slot ${r.slot} of ${r.slots} · ends ${T.hm(r.now.endWall)}</small>`,
      rows = r.groups.map(g => {
        const left = g.of - g.done,
          to = g.to ? stage(g.to) : null,
          way =
            g.from && to && g.to !== g.from
              ? `${tile(stage(g.from))}${ico('arrow', 13)}${tile(to)}${esc(to.name)}`
              : g.from
                ? `${tile(stage(g.from))}${esc(stage(g.from).name)}`
                : to
                  ? `${ico('arrow', 13)}${tile(to)}${esc(to.name)}`
                  : r.next
                    ? 'Rests'
                    : 'Done';
        return `<li><b>Group ${esc(g.group)}</b><span class="dn">${g.from ? `${g.done}/${g.of}` : ''}</span><span class="to">${way}</span><span class="muted">${g.from && left ? `${left} to run` : 'ready'}</span></li>`;
      });
    const foot = [
      ...(d.state === 'running' ? r.late : []).map(
        l => `Group ${esc(l.group)} is <b>${T.late(l.min)} late</b> on ${esc(stage(l.stage).name)}.`
      ),
      past
        ? 'The full plan is on the <b>Rotation board</b>.'
        : `The last slot ends <b>${T.hm(r.endWall)}</b>; the full plan is on the <b>Rotation board</b>.`
    ].join(' ');
    return { icon: 'refresh', tag, body: `<div class="rm-rotc"><span class="big">${live('rotation')}</span>${top}</div><ul class="rm-clean rm-mv">${rows.join('')}</ul>`, foot }; // prettier-ignore
  }

  function record(d: Data, b: Board): Out {
    const s = d.scene;
    if (!s) {
      const l = d.records.filter(r => !r.classId && r.current);
      return l.length ? { ...records(d, b), title: 'Records to beat' } : { icon: 'board', cls: 'rec', body: empty('No records yet: the first finished stage run in a rally sets one.') }; // prettier-ignore
    }
    if (!s.event.stages.length) return { icon: 'board', cls: 'rec', body: empty('This rally has no stages yet.') };
    const name = C.optionOf(b, 'class') as string,
      cls = F.classId(s, name),
      how = s.cfg.timing,
      stages = F.order(s),
      top = F.beat(s, stages[0], cls),
      cfg = s.cfgOf(stages[0]),
      state = F.deskOf(s, stages[0]).state,
      busy = ['Running', 'Countdown', 'Practice'].includes(state) ? ' · running now' : '',
      laps = cfg.stage.startFinish ? T.TYPE[cfg.stage.type] : plural(cfg.stage.laps, 'lap'),
      r = top.record;
    const plate = `<div class="rm-rec"><div><span class="rm-eye">Stage ${top.stage.stage} · ${esc(top.stage.name)}${busy}</span><div class="big">${r ? esc(T.time(r.us, how)) : 'No record'}</div><span class="who">${r ? `<b>${esc(r.name)}</b>${r.car ? ` · ${esc(r.car)}` : ''}${r.date ? ` · ${esc(day(r.date, true))}` : ''}` : 'The first finished run sets it'}</span></div><div class="side">${tile(top.stage)}<span>${esc(laps)} · ${esc(cfg.run.startType)}</span>${top.best ? `<span>${F.otherDay(s, d.now) ? 'best' : 'tonight'} <b class="rm-num">${esc(T.time(top.best.us, how))}</b></span>` : ''}</div></div>`;
    const rows = stages
      .slice(1)
      .sort((x, y) => x - y)
      .map(n => {
        const x = F.beat(s, n, cls);
        return `<li ${sc(T.colourOf(x.stage))}><i></i>${tile(x.stage)}<span class="who">${x.record ? `<b>${esc(T.time(x.record.us, how))}</b> ${esc(x.record.name)}` : 'No record yet'}</span><span class="t">${x.best ? esc(T.time(x.best.us, how)) : '–'}</span><span class="d">${x.gapUs === null ? '' : x.gapUs <= 0 ? 'record' : esc(T.gap(x.gapUs, how))}</span></li>`;
      });
    return {
      icon: 'board',
      cls: 'rec',
      tag: cls ? T.className(s.event, cls) : 'All classes',
      body: plate + (rows.length ? `<ul class="rm-clean rm-vs">${rows.join('')}</ul>` : ''),
      foot: `Record · <b>closest ${F.otherDay(s, d.now) ? 'in this rally' : 'tonight'}</b> · gap.${name && !cls ? ` There is no class ${esc(name)} in this rally.` : ''}`
    };
  }

  function overview(d: Data): Out {
    const s = d.scene;
    if (!s) return { icon: 'gauge', body: empty(NO_RALLY) };
    const how = s.cfg.timing,
      rows = s.event.stages.map(x => {
        const o = F.overview(s, x.stage);
        return `<li ${sc(T.colourOf(x))}>${tile(x)}<span class="rm-fill"><span style="width:${o.part}%"></span><b>${o.best !== null ? esc(T.time(o.best, how)) : 'no runs yet'}</b><em>${o.runs ? plural(o.runs, 'run') : ''}</em></span><span class="rm-avg">${o.average !== null ? esc(T.time(o.average, how)) : '–'}</span><span class="mxr${o.max ? ' hot' : ''}">${o.runs ? `${o.max} of ${o.runs}` : '–'}</span></li>`;
      });
    return {
      icon: 'gauge',
      tag: `${F.otherDay(s, d.now) ? day(s.event.date) : 'tonight'} · ${s.view.runsDone} of ${plural(F.runsOf(s), 'run')}`,
      body: `<ul class="rm-clean rm-so"><li><span></span><span class="hd">Best · bar = average vs record</span><span class="hd r">Average</span><span class="hd r">Max time</span></li>${rows.join('')}</ul>`,
      foot: 'Averages leave out max times.'
    };
  }

  function bests(d: Data): Out {
    const s = d.scene;
    if (!s) return { icon: 'timing', body: empty(NO_RALLY) };
    const how = s.cfg.timing,
      l = F.nextUp(s, d.bests).slice(0, 5),
      rows = l.map(x => {
        const st = s.event.stages.find(y => y.stage === x.stage)!;
        return `<li>${tile(st)}${mini(s.photo(x.entry.driverId) || d.photo(x.entry.driverId), T.colourOf(st))}<span class="who"><b>#${x.entry.no} ${esc(T.nameOf(x.entry))}</b> <small>· ${esc(x.entry.carName || '')}</small></span><span class="t">${x.us !== null ? esc(T.time(x.us, how)) : 'first run'}</span><span class="d">${x.gapUs === null ? '' : x.gapUs <= 0 ? 'record' : esc(T.gap(x.gapUs, how))}</span></li>`;
      });
    return {
      icon: 'timing',
      tag: l.length ? `the next car on ${l.length > 1 ? 'Stages' : 'Stage'} ${F.list(l.map(x => String(x.stage)))}` : '',
      body: rows.length ? `<ul class="rm-clean rm-tw">${rows.join('')}</ul>` : empty('No car is waiting for a stage.'),
      foot: 'PB of that driver and car on that stage · gap to the stage record.'
    };
  }

  function rules(d: Data): Out {
    const s = d.scene;
    if (!s) return { icon: 'rules', body: empty(NO_RALLY) };
    const { cfg, event } = s,
      START = { standing: 'Standing', flying: 'Flying', power: 'On power', manual: 'By hand' },
      odd = event.stages.filter(x => s.cfgOf(x.stage).run.startType !== cfg.run.startType).map(x => `S${x.stage} ${START[s.cfgOf(x.stage).run.startType].toLowerCase()}`), // prettier-ignore
      p = cfg.run.practice,
      { perClassPerDriver, perDriver } = cfg.entries,
      classed = event.classes.length > 0,
      // (without classes the limit of a class is that of the whole rally)
      each = classed ? perDriver : Math.min(...[perDriver, perClassPerDriver].filter(n => n > 0), Infinity),
      cars = [classed && perClassPerDriver ? `${plural(perClassPerDriver, 'car')} a class` : '', each && each < Infinity ? `${plural(each, 'car')} a driver` : ''].filter(Boolean), // prettier-ignore
      max = event.stages.filter(x => s.cfgOf(x.stage).run.maxTimeSec !== cfg.run.maxTimeSec).map(x => `S${x.stage} ${s.cfgOf(x.stage).run.maxTimeSec} s`), // prettier-ignore
      SYSTEMS: [keyof SF.RallyCfg['game'], string][] = [['service', 'Service'], ['fuel', 'Fuel'], ['tyres', 'Tyres'], ['damage', 'Damage'], ['weather', 'Weather']], // prettier-ignore
      on = SYSTEMS.filter(([k]) => (cfg.game[k] as { mode?: string }).mode !== 'off').map(x => x[1]),
      tiles: [string, string, string][] = [
        ['#e5484d', 'Max time', `<span class="rm-num">${cfg.run.maxTimeSec} s</span> a stage${esc(max.map(x => ` · ${x}`).join(''))}`],
        ['#f2b705', 'Start', esc([START[cfg.run.startType], ...odd].join(' · '))],
        ['#3fb0a8', 'Practice', p.mode === 'laps' && p.laps ? `<span class="rm-num">${p.laps}</span> ${p.laps === 1 ? 'lap' : 'laps'} first` : p.mode === 'time' ? `<span class="rm-num">${p.timeSec} s</span> first` : 'None'], // prettier-ignore
        ['#ff7a3d', 'Jump start', esc(F.jumpText(cfg)[0].toUpperCase() + F.jumpText(cfg).slice(1))],
        ['#b57aff', 'Tie-break', esc(F.tieText(cfg)[0].toUpperCase() + F.tieText(cfg).slice(1))],
        ['#5b8def', 'Cars', cars.length ? `At most ${cars.join(', ')}` : 'As many cars as you like']
      ];
    const awards = cfg.awards.filter(a => a.on).map(a => a.label.toLowerCase());
    return {
      icon: 'rules',
      tag: String(cfg.name || 'Default rulebook'),
      body: `<div class="rm-brief">${tiles.map(([c, k, v]) => `<div style="--bc:${c}"><small>${k}</small><b>${v}</b></div>`).join('')}<div${on.length ? ' style="--bc:#9cc8ff"' : ' class="off"'}><small>Game systems</small><b>${on.length ? esc(on.join(', ')) : 'All off'}</b></div></div>`,
      foot: `Times to <b>${cfg.timing.dp === 3 ? '0.001' : cfg.timing.dp === 1 ? '0.1' : '0.01'} s</b> · total time wins${awards.length ? ` · class winners, ${esc(awards.join(', '))}` : ''}.`
    };
  }

  // ---- the history ----
  function last(d: Data): Out {
    const n = d.nights[0];
    if (!n || !n.rows.length)
      return { icon: 'flag', body: empty(n ? `Nobody was classified in ${n.name}.` : 'No rally has been finished yet.') };
    const w = n.rows[0],
      wins = n.stageWins.slice(0, 4);
    return {
      icon: 'flag',
      tag: `${n.name.split(/\s+[–-]\s+/).pop()} · ${day(n.date, true)}`,
      body: `<button type="button" class="rm-resw" data-hrally="${esc(n.eventId)}">${ico('board', 26)}<span><b>${esc(w.name)}</b><small>Overall winner${w.car ? ` · ${esc(w.car)}` : ''}</small></span><span class="t">${esc(U.fmtTotal(w.totalUs))}<small>${plural(n.stages.length, 'stage')} · ${plural(n.cars, 'car')}</small></span></button>${n.classes.length ? `<div class="rm-awards">${n.classes.map(c => `<div><small>${esc(c.name)}</small><span>${esc(c.driver)}</span></div>`).join('')}</div>` : ''}`,
      foot: [
        wins.length
          ? `Stage wins: ${wins.map((x, i) => (i ? `${esc(first(x.name))} ${x.n}` : `<b>${esc(first(x.name))} ${x.n}</b>`)).join(' · ')}`
          : '',
        n.junior ? `best junior <b>${esc(n.junior)}</b>` : ''
      ]
        .filter(Boolean)
        .join(' · ')
    };
  }
  const since = (date: string) => (date ? `since ${T.day(date).split(' ')[1]}${date.slice(0, 4) === String(new Date().getFullYear()) ? '' : ' ' + date.slice(0, 4)}` : ''); // prettier-ignore
  function glance(d: Data): Out {
    const f = d.figures;
    if (!f || (!f.runs && !d.stages.length)) return { icon: 'gauge', body: empty('Nothing has been driven yet.') };
    const top = Math.max(1, ...f.weeks),
      most = (k: 'rallyWins' | 'stageWins') => [...f.drivers].sort((a, b) => b[k] - a[k] || (a.driverName < b.driverName ? -1 : 1))[0],
      r = most('rallyWins'),
      s = most('stageWins');
    return {
      icon: 'gauge',
      tag: 'all rallies and practice',
      body: `<div class="rm-odo"><div><small>Rallies</small><b>${thousands(f.rallies)}</b><span>${esc(since(f.since)) || 'none yet'}</span></div><div><small>Stage runs</small><b>${thousands(f.runs)}</b><span>${f.distanceM ? esc(km(f.distanceM)) : 'events + practice'}</span></div><div><small>Stages</small><b>${thousands(d.stages.length)}</b><span>in the Database</span></div></div><div class="rm-wk" role="img" aria-label="Stage runs per week, the last 12 weeks: ${f.weeks.join(', ')}" title="Stage runs per week, the last 12 weeks">${f.weeks.map((n, i) => `<i${i === f.weeks.length - 1 ? ' class="on"' : ''} style="height:${Math.max(4, Math.round((100 * n) / top))}%"></i>`).join('')}</div>`,
      foot: [r?.rallyWins ? `Most rally wins: <b>${esc(r.driverName)} ${r.rallyWins}</b>` : '', s?.stageWins ? `most stage wins: <b>${esc(s.driverName)} ${s.stageWins}</b>` : ''] // prettier-ignore
        .filter(Boolean)
        .join(' · ')
    };
  }
  function recent(d: Data, b: Board): Out {
    const l = d.events.filter(e => !e.simulated && e.summary?.runsDone).slice(0, Number(C.optionOf(b, 'count')));
    return {
      icon: 'flag',
      body: l.length
        ? `<ul class="rm-clean rm-list">${l.map(e => `<li><button type="button" data-hrally="${esc(e.eventId)}"><span class="dt">${esc(day(e.date))}</span><span class="who"><b>${esc(e.name)}</b> <small>${plural(e.summary.cars, 'car')} · ${plural(e.summary.stages, 'stage')}</small></span><span class="t">${e.state === 'final' ? '' : '<small>so far</small> '}${esc(e.summary.leader?.driverName || '–')}</span></button></li>`).join('')}</ul>`
        : empty('No rally has been run yet.')
    };
  }
  function fastest(d: Data, b: Board): Out {
    const n = Number(C.optionOf(b, 'count')),
      week = d.figures?.week || [],
      only = d.mode === 'practice' ? d.practice?.stageId : '',
      keys = [...new Set(week.map(r => `${r.stageId}|${r.variant}`))],
      size = (k: string) => week.filter(r => `${r.stageId}|${r.variant}` === k).length,
      best = keys.filter(k => !only || k.startsWith(only + '|')).sort((x, y) => size(y) - size(x)),
      shown = C.optionOf(b, 'scope') === 'all' ? keys : best.slice(0, 1),
      colour = (id: string) => T.colourOf(d.stages.find(s => s.id === id) || null),
      solo = d.mode === 'practice' && new Set(week.map(r => r.driverId)).size === 1,
      WEEKDAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const table = (k: string) => {
      const l = week.filter(r => `${r.stageId}|${r.variant}` === k),
        c = colour(l[0].stageId);
      return `${shown.length > 1 ? `<h5 class="rm-h5">${esc(l[0].stageName)}</h5>` : ''}<ul class="rm-clean rm-tw">${l
        .slice(0, n)
        .map(
          (r, i) =>
            `<li><span class="pos${i ? '' : ' p1'}">${i + 1}</span>${mini(d.photo(r.driverId), c)}<span class="who"><b>${esc(solo ? r.carName : r.driverName)}</b> <small>· ${esc(solo ? r.setupName || r.className : r.carName)}</small></span><span class="t${i ? '' : ' rm-best'}">${esc(T.time(r.us))}</span><span class="d">${WEEKDAY[new Date(r.wall).getDay()]}</span></li>`
        ) // prettier-ignore
        .join('')}</ul>`;
    };
    const one = shown.length === 1 ? week.find(r => `${r.stageId}|${r.variant}` === shown[0]) : null;
    return { icon: 'timing', tag: one ? one.stageName : 'since Monday', body: shown.length ? shown.map(table).join('') : empty('No stage times since Monday.') }; // prettier-ignore
  }
  function records(d: Data, b: Board): Out {
    const all = C.cardOf(b) === 'records' && C.optionOf(b, 'classes') === true,
      l = d.records.filter(r => r.current && (all || !r.classId)),
      at = (id: string) => {
        const i = d.stages.findIndex(s => s.id === id);
        return i < 0 ? 999 : i;
      },
      rows = [...l].sort((x, y) => at(x.stageId) - at(y.stageId) || (x.variant < y.variant ? -1 : x.variant > y.variant ? 1 : 0) || (x.classId < y.classId ? -1 : 1)); // prettier-ignore
    const about = (v: string) => {
      const [type, laps, start] = v.split('/');
      return [type === 'lapLoop' ? plural(Number(laps), 'lap') : '', start === 'standing' ? '' : start].filter(Boolean).join(', ');
    };
    return {
      icon: 'board',
      cls: 'rec',
      tag: rows.length ? plural(new Set(rows.map(r => r.stageId)).size, 'stage') : '',
      body: rows.length
        ? `<ul class="rm-clean rm-vs rm-all">${rows.map(r => `<li ${sc(T.colourOf(d.stages.find(s => s.id === r.stageId) || null))}><i></i><span class="who"><b>${esc(r.stageName)}</b> ${esc([r.classId ? r.className : '', about(r.variant)].filter(Boolean).join(' · '))}<small>${esc(r.driverName)} · ${esc(r.carName)}</small></span><span class="t">${esc(T.time(r.us))}</span><span class="d">${esc(day(r.wall))}</span></li>`).join('')}</ul>`
        : empty('No records yet: the first finished stage run in a rally sets one.')
    };
  }
  function top(d: Data, b: Board): Out {
    const what = C.optionOf(b, 'what') as string,
      key = ({ rallies: 'rallyWins', classes: 'classWins', stages: 'stageWins' } as const)[what as 'rallies'],
      year = C.optionOf(b, 'period') === 'year',
      l = (d.figures?.drivers || []).map(x => ({ x, n: (year ? x.year : x)[key] })).filter(x => x.n > 0).sort((p, q) => q.n - p.n || (p.x.driverName < q.x.driverName ? -1 : 1)).slice(0, Number(C.optionOf(b, 'count'))); // prettier-ignore
    const words = { rallies: 'rally wins', classes: 'class wins', stages: 'stage wins' }[what];
    return {
      icon: 'star',
      tag: `${words} · ${year ? 'this year' : 'all time'}`,
      body: l.length ? `<ul class="rm-clean rm-bars">${l.map(({ x, n }) => `<li>${mini(d.photo(x.driverId))}<span class="who"><b>${esc(x.driverName)}</b><span class="rm-fill"><span style="width:${Math.round((100 * n) / l[0].n)}%"></span></span></span>${num(n)}</li>`).join('')}</ul>` : empty(`No ${words} ${year ? 'this year' : 'yet'}.`) // prettier-ignore
    };
  }
  function champ(d: Data, b: Board): Out {
    const s = d.season;
    if (!s) return { icon: 'championship', body: empty('There is no championship yet. Its rounds are rallies.') };
    const l = s.rows.filter(r => r.total > 0).slice(0, Number(C.optionOf(b, 'count')));
    return {
      icon: 'championship',
      tag: `${s.name} · ${s.done} of ${s.rounds} rounds`,
      body: l.length ? `<ul class="rm-clean rm-bars">${l.map(r => `<li><span class="pos${r.pos === 1 ? ' p1' : ''}">${r.pos}</span><span class="who"><b>${esc(r.name)}</b><span class="rm-fill"><span style="width:${Math.round((100 * r.total) / l[0].total)}%"></span></span></span>${num(r.total)}</li>`).join('')}</ul>` : empty('No round has been finished yet.'), // prettier-ignore
      foot: s.next
        ? `Next round: <b>${esc(s.next.name)}</b>${s.next.date ? ` · ${esc(day(s.next.date, true))}` : ''}`
        : 'Every round has been driven.'
    };
  }
  const people = (d: Data): string[] => {
    const s = d.scene;
    if (d.mode === 'practice' && d.practice?.driverId) return [d.practice.driverId];
    return s ? [...new Set([...s.standings.rows.map(r => r.driverId), ...s.event.entries.map(e => e.driverId)])] : [];
  };
  function form(d: Data, b: Board): Out {
    const ids = people(d),
      nights = d.nights.slice(0, 5),
      l = F.form(ids.length ? ids : [...new Set(nights.flatMap(n => n.rows.map(r => r.driverId)))], nights).slice(
        0,
        Number(C.optionOf(b, 'count'))
      );
    return {
      icon: 'gauge',
      tag: nights.length ? `the last ${nights.length === 1 ? 'rally' : `${nights.length} rallies`}` : '',
      body: l.length ? `<ul class="rm-clean rm-tw rm-form">${l.map(r => `<li>${mini(d.photo(r.driverId))}<span class="who"><b>${esc(r.name)}</b></span><span class="pl">${r.places.map(p => `<i class="p${p}">${p}</i>`).join('')}</span><span class="d">${r.gapUs ? esc(T.gap(r.gapUs)) : '–'}</span></li>`).join('')}</ul>` : empty('None of these drivers has finished a rally yet.'), // prettier-ignore
      foot: l.length ? 'Places, the newest first · average gap to the winner.' : ''
    };
  }
  function h2h(d: Data, b: Board): Out {
    const x = F.headToHead(d, String(C.optionOf(b, 'a') || ''), String(C.optionOf(b, 'b') || ''));
    if (!x) return { icon: 'users', body: empty('Two drivers with a result are needed.') };
    const won = x.stages.reduce((n, s) => (s.a !== null && s.b !== null && s.a !== s.b ? { a: n.a + (s.a < s.b ? 1 : 0), b: n.b + (s.b < s.a ? 1 : 0) } : n), { a: 0, b: 0 }), // prettier-ignore
      t = (v: number | null, o: number | null) => `<span class="t${v !== null && o !== null && v < o ? ' win' : ''}">${v !== null ? esc(T.time(v)) : '–'}</span>`; // prettier-ignore
    return {
      icon: 'users',
      tag: d.scene ? (F.otherDay(d.scene, d.now) ? 'this rally' : 'tonight') : 'the last rally',
      body: `<div class="rm-h2h"><span>${mini(d.photo(x.a.id))}<b>${esc(x.a.name)}</b></span><strong class="rm-num">${won.a}–${won.b}</strong><span>${mini(d.photo(x.b.id))}<b>${esc(x.b.name)}</b></span></div><ul class="rm-clean rm-duel">${x.stages.map(s => `<li>${t(s.a, s.b)}<span>${tile(s)}${esc(s.name)}</span>${t(s.b, s.a)}</li>`).join('')}</ul>`,
      foot: x.nights.a || x.nights.b ? `In front in rallies: <b>${esc(first(x.a.name))} ${x.nights.a}</b> · ${esc(first(x.b.name))} ${x.nights.b}` : 'No finished rally with both of them yet.' // prettier-ignore
    };
  }
  function mileage(d: Data, b: Board): Out {
    const year = C.optionOf(b, 'period') === 'year',
      l = (d.figures?.cars || []).map(c => ({ c, n: year ? c.runsYear : c.runs, m: year ? c.distanceYear : c.distanceM })).filter(x => x.n).sort((p, q) => q.n - p.n).slice(0, Number(C.optionOf(b, 'count'))), // prettier-ignore
      due = dues(d, 100)[0];
    return {
      icon: 'car',
      tag: year ? 'this year' : 'all time',
      body: l.length ? `<div class="rm-odo">${l.map(x => `<button type="button" data-hcar="${esc(x.c.carId)}"><small>${esc(x.c.carName)}</small><b>${thousands(x.n)}</b><span>${x.n === 1 ? 'run' : 'runs'} · ${esc(km(x.m))}</span></button>`).join('')}</div>` : empty('No car has driven a stage yet.'), // prettier-ignore
      foot: `From the stage lengths of every run.${due ? ` <b>${esc(due.name)}</b>: service ${due.due ? 'due' : `due in ${thousands(due.left!)} laps`}.` : ''}`
    };
  }
  const dues = (d: Data, soon: number) => Car.dueList({ cars: d.cars, name: c => Records.carName(c as Record<string, unknown>), soon });
  function service(d: Data, b: Board): Out {
    const only = C.optionOf(b, 'show') === 'due',
      l = dues(d, Number(C.optionOf(b, 'within'))).filter(x => !only || x.due).slice(0, Number(C.optionOf(b, 'count'))); // prettier-ignore
    return {
      icon: 'cog',
      tag: l.length ? `${l.filter(x => x.due).length} due` : '',
      body: l.length ? `<ul class="rm-clean rm-bars">${l.map(x => `<li><button type="button" data-hcar="${esc(x.carId)}"><span class="who"><b>${esc(x.name)}</b><span class="rm-fill${x.due ? ' hot' : ''}"><span style="width:${Math.min(100, Math.round((100 * x.since) / x.interval))}%"></span></span></span><span class="t${x.due ? ' hot' : ''}">${x.due ? (x.over ? `${thousands(x.over)} laps over` : 'due now') : `${thousands(x.left!)} laps to go`}</span></button></li>`).join('')}</ul>` : empty(d.cars.some(c => Number(c.serviceInterval) > 0) ? 'No car needs a service.' : 'Give a car a service interval in Database, Slotcars.') // prettier-ignore
    };
  }
  function milestones(d: Data, b: Board): Out {
    const l = F.milestones(d, people(d), d.mode === 'practice' ? d.practice?.stageId : '').slice(0, Number(C.optionOf(b, 'count')));
    return {
      icon: 'star',
      tag: 'next up',
      body: l.length ? `<ul class="rm-clean rm-tw rm-miles">${l.map(x => `<li>${mini(d.photo(x.driverId))}<span class="who"><b>${esc(x.title)}</b> <small>${esc(x.who)}</small></span><span class="t">${esc(x.text)}</span><span class="d">to go</span></li>`).join('')}</ul>` : empty('The first runs make the first milestones.') // prettier-ignore
    };
  }

  // ---- your own words ----
  function notes(d: Data, b: Board): Out {
    const lines = String(C.optionOf(b, 'text') || '')
      .split('\n')
      .map(x => x.trim())
      .filter(Boolean);
    return {
      icon: 'note',
      cls: 'notes' + (C.optionOf(b, 'size') === 'large' ? ' big' : ''),
      title: C.optionOf(b, 'showTitle') === false ? '' : String(C.optionOf(b, 'title') || 'Notes'),
      body: lines.length ? `<ol class="rm-clean rm-nl">${lines.map(x => `<li>${esc(x)}</li>`).join('')}</ol>` : `${empty(`What everybody should know${!d.scene ? '' : F.otherDay(d.scene, d.now) ? ' at this rally' : ' tonight'}.`)}<button type="button" class="btn sm" data-hedit="notes">${ico('text', 15)}Write a note</button>` // prettier-ignore
    };
  }
  // when the countdown is at zero: what was typed, or the start of the next planned rally
  function countdownTo(d: Data, b: Board): { at: number; name: string } | null {
    const typed = String(C.optionOf(b, 'when') || ''),
      own = typed ? new Date(typed).getTime() : NaN,
      title = String(C.optionOf(b, 'title') || '');
    if (Number.isFinite(own)) return { at: own, name: title || 'Rally night' };
    const s = d.scene;
    if (s && d.state === 'planned' && s.event.startWall && (s.event.startWall > d.now || !F.otherDay(s, d.now)))
      return { at: s.event.startWall, name: title || s.event.name };
    const next = d.season?.next;
    if (next?.date) {
      const at = new Date(`${next.date}T19:00`).getTime();
      if (at > d.now) return { at, name: title || next.name };
    }
    return null;
  }
  function countdown(d: Data, b: Board): Out {
    const x = countdownTo(d, b),
      where = String(C.optionOf(b, 'where') || '');
    if (!x) return { icon: 'bell', body: `${empty('No rally with a start time is planned.')}<button type="button" class="btn sm" data-hedit="countdown">${ico('text', 15)}Type a moment</button>` }; // prettier-ignore
    const box = (n: string, t: string) => `<div><b>${live(n)}</b><small>${t}</small></div>`;
    return {
      icon: 'bell',
      tag: `to ${x.name}`,
      body: x.at <= d.now ? `<p class="rm-now">${esc(String(C.optionOf(b, 'done') || 'Rally night!'))}</p>` : `<div class="rm-cdn">${box('cd-d', 'days')}${box('cd-h', 'hours')}${box('cd-m', 'min')}</div><span class="rm-hint">${esc([`${day(x.at, true)} ${T.hm(x.at)}`, where].filter(Boolean).join(' · '))}</span>` // prettier-ignore
    };
  }
  function shortcuts(_d: Data, b: Board): Out {
    const l = C.shortcutsOf(b);
    return { icon: 'arrow', body: l.length ? `<div class="rm-go">${l.map(s => `<button type="button" class="btn sm" data-hgo="${esc(s.key)}">${esc(s.label)}</button>`).join('')}</div>` : empty('Choose the pages under Customize.') }; // prettier-ignore
  }

  // the cards of the game systems: nothing while their system is off
  const raweather = (d: Data) => (d.scene ? Game.weather(d.scene) : null);
  const ratyres = (d: Data, b: Board) => (d.scene ? Game.tyres(d.scene, Number(C.optionOf(b, 'count'))) : null);

  const DRAW: Record<string, (d: Data, b: Board) => Out | null> = { standings, rotation, record, overview, bests, rules, last, glance, recent, fastest, records, top, champ, form, h2h, mileage, service, milestones, notes, countdown, shortcuts, raweather, ratyres }; // prettier-ignore
  /** a card of the grid */
  function html(d: Data, b: Board): string {
    const key = C.cardOf(b),
      info = C.info(key),
      f = DRAW[key];
    if (!info || !f) return '';
    const o = f(d, b);
    if (!o) return '';
    const title = o.title ?? info.label;
    return `<article class="rm-card${o.cls ? ' ' + o.cls : ''}" aria-label="${esc(title || info.label)}">${title ? `<header>${ico(o.icon, 18)}<h4>${esc(title)}</h4>${o.head || ''}${o.tag ? `<span class="tag">${esc(o.tag)}</span>` : ''}</header>` : ''}<div class="bd">${o.body}</div>${o.foot ? `<div class="rm-foot">${o.foot}</div>` : ''}</article>`;
  }
  /** the moving values of the cards */
  function liveValues(d: Data, g: SF.HomeGrid, wall: number): Record<string, string> {
    const out: Record<string, string> = {},
      s = d.scene,
      r = s && F.rotation(s),
      cd = g.boards.find(b => C.cardOf(b) === 'countdown'),
      to = cd && countdownTo(d, cd);
    if (s && r) {
      const early = !s.view.runsDone && wall < r.now.startWall,
        gone = F.otherDay(s, wall) && wall > r.now.startWall,
        at = early ? r.now.startWall : (r.next?.startWall ?? r.now.endWall);
      // (12:04 is what is left of the slot; in the changeover, or before the start, what is left until the next one)
      const slot = !early && wall < r.now.endWall ? r.now.endWall : at;
      out.left = wall < slot ? T.away(wall, slot) : '0:00';
      out.rotation = wall < slot ? (slot - wall < 864e5 ? T.away(wall, slot) : `in ${T.away(wall, slot)}`) : gone ? '–' : '0:00';
    }
    if (to) {
      const min = Math.max(0, Math.floor((to.at - wall) / 60000)),
        two = (n: number) => String(n).padStart(2, '0');
      out['cd-d'] = two(Math.floor(min / 1440));
      out['cd-h'] = two(Math.floor(min / 60) % 24);
      out['cd-m'] = two(min % 60);
    }
    return out;
  }

  const api = { HELMET, portrait, mini, badge, html, liveValues, countdownTo, DRAW };
  root.HomeBoards = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var HomeBoards: typeof HomeBoardsLib;
