// The Hall Control bar (SlotForge Rally): the whole hall at a glance. A stripe with a piece per stage in the colour of its run state, what is going on in
// words, a row per stage, the clock of the slot, the hall's own buttons and the timing sources. Text only; hallcontrol.ts puts it on the page and
// fills the moving values (data-live) every frame.
const HallBarLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const T: typeof HallTextLib = node ? require!('./halltext.js') : root.HallText;
  const D: typeof StageDeskLib = node ? require!('./stagedesk.js') : root.StageDesk;
  const Rot: typeof RallyRotationLib = node ? require!('../rally/rotation.js') : root.RallyRotation;
  const S: typeof RallyStageLib = node ? require!('../rally/stage.js') : root.RallyStage;
  type Scene = SF.HallScene;
  const { esc, live } = T;
  const isRunning = (s: SF.RallyDeskState) => s === 'Running' || s === 'Countdown';

  const stripe = (sc: Scene) => sc.view.desks.map(d => `<i class="${T.stateClass(d.state)}" title="${esc(`Stage ${d.stage} ${d.name}: ${T.stateWord(d.state)}`)}"></i>`).join(''); // prettier-ignore

  // the big line and the line under it
  function words(sc: Scene): { kick: string; title: string; sub: string } {
    const ds = sc.view.desks,
      no = (d: SF.RallyHallDeskView) => sc.entry(d.entryId)?.no,
      busy = ds.filter(d => isRunning(d.state)).length,
      late = (d: SF.RallyHallDeskView) => (d.late?.amber ? ` (group ${d.group} ${T.late(d.late.min)} late)` : '');
    // ('Stage 4 running · Stage 5 lights'; stages that do the same are named together)
    const by = new Map<string, number[]>();
    for (const d of ds) {
      const what = { Running: d.held ? 'stopped by the marshal' : 'running', Countdown: 'lights', JumpStart: 'jump start', Finished: 'finished', MaxTime: 'max time', DNF: 'DNF' }[d.state as string]; // prettier-ignore
      if (what) by.set(what, [...(by.get(what) || []), d.stage]);
    }
    const loud = [...by].map(([what, list]) => `${list.length > 1 ? 'Stages' : 'Stage'} ${list.join(', ')} ${what}`);
    const lost = [...new Set((sc.view.leftBehind || []).map(x => x.stage))].map(n => `Stage ${n} was left without ${T.plural(sc.view.leftBehind.filter(x => x.stage === n).length, 'car')} that still ${sc.view.leftBehind.filter(x => x.stage === n).length > 1 ? 'have' : 'has'} to run`); // prettier-ignore
    const quiet = [
      ...lost,
      ...ds.filter(d => d.state === 'Practice').map(d => `car ${no(d)} in practice on Stage ${d.stage}`),
      ...ds.filter(d => d.state === 'Ready').map(d => `car ${no(d)} ready on Stage ${d.stage}`),
      ...ds.filter(d => d.state === 'CarCalled').map(d => `car ${no(d)} called to Stage ${d.stage}${late(d)}`),
      ...ds.filter(d => d.state === 'Void').map(d => `Stage ${d.stage} waits for a re-run of car ${no(d)}`),
      ...ds.filter(d => d.state === 'Idle' && !D.whereOf(sc, d.stage).group).map(d => `Stage ${d.stage} free this slot`)
    ].join(' · ');
    const kick = { draft: 'Not started', checkin: 'Check-in', running: 'Hall live', provisional: 'Provisional result', final: 'Final result' }[sc.event.state as string] || 'Hall Control'; // prettier-ignore
    return {
      kick: `${kick}${busy ? ` · ${T.plural(busy, 'stage')} running` : ''}`,
      title: loud.join(' · ') || (sc.event.state === 'running' ? 'No stage running' : sc.event.state === 'provisional' ? 'Every run has a result' : 'Ready for the first car'), // prettier-ignore
      sub: quiet ? quiet[0].toUpperCase() + quiet.slice(1) : 'Nothing is waiting'
    };
  }
  const about = (sc: Scene) => {
    const e = sc.event,
      g = e.groups;
    return [
      e.name,
      T.day(e.date, true),
      T.plural(e.stages.length, 'stage'),
      T.plural(e.entries.filter(x => x.checkIn === 'in').length, 'car'),
      g.length > 1 ? `groups ${g[0].id}–${g[g.length - 1].id}` : ''
    ]
      .filter(Boolean)
      .join(' · ');
  };
  function state(sc: Scene): string {
    const w = words(sc);
    return `<span class="rh-hb-dot${sc.event.state === 'running' ? '' : ' rh-off'}"></span><div><div class="rh-hb-race">${esc(about(sc))}</div><div class="rh-hb-k">${esc(w.kick)}</div><div class="rh-hb-t">${esc(w.title)}</div><div class="rh-hb-s">${esc(w.sub)}</div></div>`;
  }

  // one row per stage: [class, text]; the moving values are clock-N and ago-N
  function row(sc: Scene, d: SF.RallyHallDeskView): string {
    const e = sc.entry(d.entryId),
      s = D.stageOf(sc, d.stage),
      cfg = sc.cfgOf(d.stage),
      w = D.whereOf(sc, d.stage),
      how = sc.cfg.timing,
      name = T.nameOf(e),
      delta = d.live?.leader?.deltaUs,
      dim = (t: string) => `<span class="rh-t rh-ago">${t}</span>`;
    let word = T.stateWord(d.state),
      who = esc(name),
      right = dim('–');
    switch (d.state) {
      case 'Idle': {
        const next = sc.entry(d.next[0]);
        who = esc(next ? `Next: ${next.no} ${T.nameOf(next)}` : w.group ? `Group ${w.group} is done here` : `Free this slot${w.nextGroup ? ` · group ${w.nextGroup.group} at ${T.hm(w.nextGroup.startWall)}` : ''}`); // prettier-ignore
        break;
      }
      case 'CarCalled':
        who = esc(`${name} · ${s.name}`);
        right = dim(live(`ago-${d.stage}`));
        break;
      case 'Practice':
        who = esc(`${name}${cfg.run.practice.mode === 'laps' ? ` · lap ${Math.min(d.lap, d.laps)} of ${d.laps}` : ''}`);
        right = dim(cfg.run.practice.mode === 'laps' ? `${Math.min(d.lap, d.laps)} / ${d.laps}` : '–');
        break;
      case 'Countdown':
        who = `${esc(name)} · ${T.lamps(cfg.run.lights.reds, d.lights.reds)}`;
        right = dim(`${d.lights.reds} / ${cfg.run.lights.reds}`);
        break;
      case 'Running':
        if (!cfg.stage.startFinish) word = `Lap ${Math.min(d.lap, d.laps)} / ${d.laps}`;
        if (d.held) word = 'Stopped';
        who = esc(`${name}${delta !== null && delta !== undefined ? ' · ' + T.gap(delta, how) : ''}`);
        right = `<span class="rh-t">${live(`clock-${d.stage}`)}</span>`;
        break;
      case 'Finished':
      case 'MaxTime':
      case 'DNF':
        who = esc(`${name}${d.live?.pos ? ` · P${d.live.pos}` : ''}`);
        right = `<span class="rh-t">${esc(d.result?.status === 'DNF' ? 'DNF' : T.time(d.result?.shownUs ?? d.result?.measuredUs, how))}</span>`;
        break;
      case 'Closed':
        who = 'Every run is done';
    }
    return `${T.tile(s)}<span class="rh-w"><i></i>${esc(word)}</span><span class="rh-who">${e ? T.plate(e.no) : ''}<span>${who}</span></span>${right}`;
  }
  const rowClass = (sc: Scene, d: SF.RallyHallDeskView) => `rh-hb-r ${T.stateClass(d.state)}${sc.focus === d.stage ? ' rh-foc' : ''}`;

  // when the last slot ends by the plan
  function endsAt(sc: Scene): string {
    const rot = sc.event.rotation;
    return rot && sc.event.startWall !== null ? T.hm(Rot.slotTimes(sc.event, rot.slots, sc.cfg).endWall) : '';
  }
  // the clock of the slot: what is left of it, or of the changeover to the next one; in a break (ev11) its name, and the time to the next slot
  const clock = (sc: Scene) => {
    const c = sc.view.clock,
      ends = endsAt(sc);
    if (!c) return `<b>${live('wall')}</b><small>${esc(T.plural(sc.view.runsLeft, 'run'))} left</small>`;
    const what = { before: `Until slot ${c.slot}`, stage: `Left in slot ${c.slot}`, changeover: c.pause ? `${c.pause.name || 'Break'}, then slot ${c.slot + 1}` : `Slot ${c.slot} is over`, over: 'Over the plan' }[c.phase]; // prettier-ignore
    return `<b>${live('slot')}</b><small>${esc(what)}</small><em>${live('wall')}${ends ? ` · ends ${ends}` : ''}</em>`;
  };
  function liveValues(sc: Scene, nowUs: number): Record<string, string> {
    const wall = sc.view.wall + (nowUs - sc.view.nowUs) / 1000,
      c = sc.view.clock,
      out: Record<string, string> = { wall: T.hm(wall) };
    if (c?.pause) out.slot = T.toGo(wall, Rot.slotTimes(sc.event, c.slot + 1, sc.cfg).startWall);
    else if (c) out.slot = c.phase === 'before' ? T.away(wall, c.startWall) : c.phase === 'over' ? '+' + T.away(c.endWall, wall) : T.away(wall, c.endWall); // prettier-ignore
    for (const d of sc.view.desks) {
      const v = D.liveValues(d, sc, nowUs);
      if (v.clock) out[`clock-${d.stage}`] = v.clock;
      if (v.ago) out[`ago-${d.stage}`] = v.ago;
    }
    return out;
  }

  // 'S1–3', 'S5', 'S1, S3'
  function stagesText(list: readonly number[]): string {
    const s = [...list].sort((a, b) => a - b);
    return s.length > 1 && s[s.length - 1] - s[0] === s.length - 1 ? `S${s[0]}–${s[s.length - 1]}` : s.map(x => 'S' + x).join(', ');
  }
  const pills = (sc: Scene) =>
    sc.sources
      .map(x => `<span class="rh-pill${T.levelClass(x.state)}" title="${esc(x.text)}"><i></i><b>${esc(x.name)}</b> ${esc([x.detail, stagesText(x.stages)].filter(Boolean).join(' · '))}</span>`) // prettier-ignore
      .join('') +
    (sc.unsaved ? `<button type="button" class="btn sm danger" data-hall="retry">${T.plural(sc.unsaved, 'save')} failed · try again</button>` : ''); // prettier-ignore
  const BUTTONS = [
    ['slot', 'Next slot', '', 'call groups on'],
    ['announce', 'Announce', '', 'standings'],
    ['screen', 'Run screen', 'F11', 'full screen'],
    ['stop', 'Hall stop', 'Shift Esc', 'every stage stops']
  ];
  const buttons = () => BUTTONS.map(([id, label, key, sub]) => `<button type="button" class="btn${id === 'stop' ? ' rh-stop' : ''}" data-hall="${id}"${id === 'stop' ? ' title="Every countdown stops, and the power goes off where a relay switches it (Ctrl+Esc, or Shift+Esc)"' : ''}><span>${label}</span><small><kbd>${T.esc(key || HallKeys.keyOf(id as 'slot') || '–')}</kbd>${sub}</small></button>`).join(''); // prettier-ignore

  const frame = (sc: Scene) =>
    `<div class="rh-hb-flag" data-bar="stripe"></div><div class="rh-hb-in"><div class="rh-hb-state" data-bar="state"></div><div class="rh-hb-rows">${sc.view.desks.map(d => `<div data-bar="row" data-stage="${d.stage}"></div>`).join('')}</div><div class="rh-hb-clock" data-bar="clock"></div><div class="rh-hb-ctl">${buttons()}<div class="rh-hb-pills"><span data-bar="pills"></span><button type="button" class="btn ghost" data-hall="tools" aria-haspopup="menu">${T.ico('sliders')}Tools</button><button type="button" class="btn ghost" data-hlp-open="hallcontrol" aria-label="Help: Hall Control" title="Help (Shift+F1)">?</button></div></div></div>`;
  // a stage in a few words for its card on the Timing Desk
  const TONES = { Practice: 'prac', CarCalled: 'blue', Ready: 'blue', Countdown: 'bad', JumpStart: 'warn', Running: 'ok', MaxTime: 'warn', DNF: 'warn', Void: 'warn' } as Partial<Record<SF.RallyDeskState, SF.StageLive['tone']>>; // prettier-ignore
  function stageLive(sc: Scene, stage: number, nowUs: number): SF.StageLive | null {
    const d = sc.view.desks.find(x => x.stage === stage);
    if (!d) return null;
    const e = sc.entry(d.entryId),
      cfg = sc.cfgOf(stage),
      clock = D.liveValues(d, sc, nowUs).clock,
      before = sc.where.find(w => w.stage === stage)?.lastFinisher,
      busy = d.state === 'Running' || d.state === 'Practice',
      first = S.roles(cfg.stage).needed[0];
    return {
      text: d.held ? 'Stopped by the marshal' : T.stateWord(d.state),
      tone: d.held ? 'bad' : TONES[d.state] || 'off',
      ...(busy ? { running: true } : {}),
      ...(busy && clock ? { clock } : {}),
      ...(e ? { note: [`car ${e.no} ${T.nameOf(e)}`, busy && !cfg.stage.startFinish ? `${d.state === 'Practice' ? 'practice ' : ''}lap ${Math.min(d.lap, d.laps)} of ${d.laps}` : ''].filter(Boolean).join(' · ') } : {}), // prettier-ignore
      ...(d.expected
        ? { armed: [d.expected] }
        : ['CarCalled', 'Ready', 'Countdown', 'Practice'].includes(d.state)
          ? { armed: [first] }
          : {}),
      ...(d.state === 'Countdown' ? { reds: d.lights.reds } : {}),
      ...(d.lights.green ? { green: true } : {}),
      ...(d.power === null ? {} : { power: d.power }),
      ...(before ? { last: `previous car ${T.time(before.result.shownUs ?? before.result.measuredUs, sc.cfg.timing)}` } : {})
    };
  }
  // the whole bar as text, with its moving values (tests)
  function html(sc: Scene): string {
    const rows = sc.view.desks.map(d => `<div class="${rowClass(sc, d)}">${row(sc, d)}</div>`).join('');
    return T.fill(`${stripe(sc)}${state(sc)}${rows}${clock(sc)}${buttons()}${pills(sc)}`, liveValues(sc, sc.view.nowUs));
  }

  const api = { stripe, words, about, state, row, rowClass, clock, liveValues, stagesText, stageLive, pills, frame, html };
  root.HallBar = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var HallBar: typeof HallBarLib;
