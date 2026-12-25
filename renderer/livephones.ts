// The rally pages in a browser on the network (SlotForge Rally, approved mockup live-screens.html §5): the Live Desk with My car on top, the standings,
// the stage matrix, who's next, a stage, the results and the club's rules, all view only; and the Director pages of a stage behind the password. Drawn
// from the rally frame the timing computer sends (rallyshare.ts); the clocks run here. What a Director button does is decided on the timing computer.
const LivePhonesLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const Pc: typeof PhoneCardLib = node ? require!('./phonecard.js') : root.PhoneCard;
  const Pr: typeof PhoneRunLib = node ? require!('./phonerun.js') : root.PhoneRun;
  const F: typeof RallyFrameLib = node ? require!('./rallyframe.js') : root.RallyFrame;
  const U: typeof RallyUnitsLib = node ? require!('./rally/units.js') : root.RallyUnits;
  const Fs: typeof FirstStageLib = node ? require!('./firststage.js') : root.FirstStage;
  const S: typeof ScreenSetLib = node ? require!('./screenset.js') : root.ScreenSet;
  const T: typeof HallTextLib = node ? require!('./hall/halltext.js') : root.HallText;
  const Ruling: typeof RallyRulingLib = node ? require!('./rally/ruling.js') : root.RallyRuling;
  const Choices: typeof HallChoicesLib = node ? require!('./hall/hallchoices.js') : root.HallChoices;
  const K: typeof HallKeysLib = node ? require!('./hall/hallkeys.js') : root.HallKeys;
  const Art: typeof RallyArtLib = node ? require!('./rallyart.js') : root.RallyArt;
  type Frame = SF.RallyFrame;
  type Stage = SF.RallyFrameStage;
  type Page = SF.LivePageId | 'desk';
  const { esc } = T;
  /** what a page is drawn from, beside the frame */
  interface View {
    f: Frame;
    now: number;
    /** the car this phone follows (an entry's id) */
    me: string | null;
    /** the chip that is on: 'all', a class ('c:…'), a group ('g:…') or a stage's number */
    tab: string;
    pages: SF.LivePages;
    buzz: boolean;
    /** the service card that was changed here and is not sent yet, and why it could not be sent */
    card?: SF.RallyServiceCard | null;
    error?: string;
    /** why a service card could not be accepted or refused (Director) */
    askError?: string;
  }
  const FRESH_MS = 15 * 60000; // (Just finished: for a quarter of an hour, or until something is next)

  // ---- words and small pieces ----
  const ico = (n: string, size = 20) => (typeof LiveScreens !== 'undefined' ? LiveScreens.ico(n, size) : '');
  const time = (f: Frame, us: number | null | undefined) => (us === null || us === undefined ? '–' : U.fmtStage(us, f.timing));
  const total = (f: Frame, us: number | null | undefined) => Fs.total(us, x => U.fmtTotal(x, f.timing));
  // before every group has finished a stage: the line that says so, and the time so far in the place of a total
  const startLine = (f: Frame) => (Fs.ofFrame(f) ? `<p class="lp-hint">${Fs.frameWords(f)}. The times are the time so far.</p>` : '');
  const totalOf = (f: Frame, r: SF.RallyFrameRow) =>
    Fs.ofFrame(f) ? `${total(f, r.soFarUs)}${r.soFarUs ? '<small>so far</small>' : ''}` : total(f, r.totalUs);
  const gap = (f: Frame, us: number | null | undefined) => (us === null || us === undefined ? '' : U.fmtGap(us, f.timing));
  const hm = (f: Frame, wall: number | null | undefined) => (wall == null ? '' : new Date(wall + (f.timing.zoneMin || 0) * 60000).toISOString().slice(11, 16)); // prettier-ignore
  const colour = (c: unknown) => (typeof c === 'string' && /^#[0-9a-f]{3,8}$/i.test(c) ? c : '#8a93a0');
  const chip = (s: Stage, size = '') => `<span class="lp-st ${size}" style="--sc:${colour(s.colour)}">${s.stage}</span>`;
  const plate = (n: number) => `<span class="lp-no">${n}</span>`;
  const badge = (f: Frame, id: string) => {
    const c = f.classes.find(x => x.id === id);
    const m = Art.markHtml(c?.badge);
    return c ? `<span class="lp-cls${m ? ' ra-on' : ''}" style="--kc:${colour(c.colour)}">${m}${esc(c.name)}</span>` : '';
  };
  const short = (name: string) => esc(name.replace(/^(\S)\S*\s+(?=\S)/, '$1. '));
  const STATE: Record<SF.RallyDeskState, [string, string]> = {
    Idle: ['', 'Idle'],
    CarCalled: ['amb', 'Car called'],
    Practice: ['blue', 'Practice'],
    Ready: ['', 'Ready'],
    Countdown: ['red', 'Countdown'],
    JumpStart: ['amb', 'Jump start'],
    Running: ['ok', 'Running'],
    Finished: ['', 'Finished'],
    MaxTime: ['red', 'Max time'],
    DNF: ['red', 'DNF'],
    Void: ['amb', 'Re-run'],
    Closed: ['', 'Closed']
  };
  const stateWord = (s: Stage) => (s.held ? 'Stopped' : s.state === 'Idle' && !s.group ? 'Free' : STATE[s.state][1]);
  const pill = (s: Stage) => `<span class="ls-pill ${STATE[s.state][0]}${s.state === 'Running' ? ' live' : ''}">${stateWord(s)}</span>`;
  const running = (s: Stage) => `<span class="lp-run" data-run="${tabOf(s)}">${esc(time_(s, 0))}</span>`;
  const time_ = (_s: Stage, us: number) => U.fmtStage(us, { dp: 2 });
  const chips = (list: [string, string][], on: string) => `<div class="lp-chips" role="group" aria-label="Show">${list.map(([id, t]) => `<button type="button" data-tab="${esc(id)}" aria-pressed="${id === on}">${esc(t)}</button>`).join('')}</div>`; // prettier-ignore
  const resultCell = (f: Frame, c: SF.RallyFrameCell | undefined) => (!c || c.status === null ? '–' : c.status === 'ok' ? time(f, c.us) : c.status === 'MT' ? `${time(f, c.us)} MT` : c.status); // prettier-ignore

  // ---- where a car stands ----
  // the stages its group still goes to, in the order of the rotation: [stage, slot, the moment it starts]
  function ahead(f: Frame, id: string): { s: Stage; slot: number; wall: number }[] {
    const g = f.rotation?.groups.find(x => x.id === f.cars[id]?.group);
    return (g?.cells || []).flatMap(c => {
      const i = f.stages.findIndex(s => s.stage === c.stage);
      return i >= 0 && c.state !== 'done' && f.cells[id]?.[i]?.status == null ? [{ s: f.stages[i], slot: c.slot, wall: c.startWall }] : [];
    });
  }
  // (a stage with a car on each lane is two)
  const desks = (f: Frame): Stage[] => f.stages.flatMap(s => s.lanes || [s]);
  // the news of a car, for the card at the top of its page: { kind (its look), k (the line above), title, text }
  function news(f: Frame, id: string, now: number): { kind: string; k: string; stage: Stage | null; title: string; text: string } {
    const car = f.cars[id],
      on = desks(f).find(s => s.run?.entryId === id && !['Finished', 'MaxTime', 'DNF'].includes(s.state)),
      next = ahead(f, id).filter(x => x.s.stage !== on?.stage)[0],
      then = next ? `Next: Stage ${next.s.stage} ${next.s.name} with group ${car.group} in slot ${next.slot}, from ${hm(f, next.wall)}.` : 'All stages driven.'; // prettier-ignore
    if (on)
      switch (on.state) {
        case 'CarCalled':
        case 'Void':
          return {
            kind: 'call',
            k: 'To the line',
            stage: on,
            title: on.name,
            text: `Car ${car.no} is called to the line of stage ${on.stage}.`
          };
        case 'Practice':
          return { kind: 'on', k: 'Practice', stage: on, title: on.name, text: 'Practice never counts. The timed run is next.' };
        case 'Running':
          return { kind: 'on', k: 'On the stage now', stage: on, title: on.name, text: on.run!.laps > 1 ? `Lap ${on.run!.lap} of ${on.run!.laps}` : 'On the way to the finish' }; // prettier-ignore
        default:
          return { kind: 'on', k: stateWord(on), stage: on, title: on.name, text: 'The start is next.' };
      }
    const up = f.stages.find(s => s.next[0] === id) || f.stages.find(s => s.next[1] === id);
    if (up)
      return up.next[0] === id
        ? { kind: 'call', k: 'Get ready', stage: up, title: up.name, text: `You are next on stage ${up.stage}: bring car ${car.no} to the start.` } // prettier-ignore
        : { kind: 'on', k: 'Almost', stage: up, title: up.name, text: `One car before you on stage ${up.stage}.` };
    const ran = f.feed.find(x => x.entryId === id && ['finish', 'manual', 'maxTime', 'dnf'].includes(x.kind)),
      last = ran && F.wallAt(f, now) - ran.wall < FRESH_MS ? f.stages.find(s => s.stage === ran.stage) : null;
    if (last && f.event.state !== 'final') {
      const c = f.cells[id]?.[f.stages.indexOf(last)];
      return { kind: 'done', k: 'Just finished', stage: last, title: `${last.name} ${resultCell(f, c)}`, text: `${c?.status === 'ok' && c.pos ? `P${c.pos} on the stage${c.pos === 1 && !(c.M && last.best && last.best.us !== c.us) ? ', the best time tonight' : ''}. ` : ''}${then}` }; // prettier-ignore
    }
    if (f.event.state === 'final') {
      const row = f.standings.overall.find(r => r.entryId === id);
      return { kind: 'done', k: 'Final result', stage: null, title: row?.pos ? `P${row.pos} overall` : 'The rally is over', text: `${total(f, row?.totalUs)} over ${f.event.of} stages.` }; // prettier-ignore
    }
    return next ? { kind: 'on', k: 'Next for you', stage: next.s, title: next.s.name, text: then } : { kind: 'on', k: 'Done', stage: null, title: 'All stages driven', text: 'Thank you for driving.' }; // prettier-ignore
  }

  // ---- the pages, as text ----
  const wait = '<div class="lp-empty"><b>No rally is open</b><p>This page fills in as soon as the rally starts. Leave it open.</p></div>';
  function desk(v: View): string {
    const { f, me, pages } = v,
      busy = f.stages.filter(s => ['Running', 'Countdown'].includes(s.state)).map(s => s.stage),
      car = me ? f.cars[me] : null,
      n = me ? news(f, me, v.now) : null;
    const tile = (id: Page, icon: string, name: string, note: string, cls = '') => `<button type="button" class="lp-tile ${cls}" data-go="${id}">${ico(icon, 20)}<b>${esc(name)}</b><span>${esc(note)}</span><i></i></button>`; // prettier-ignore
    const NOTE: Partial<Record<Page, string>> = { hall: 'Every stage live', standings: 'Overall, classes, groups', matrix: 'Cars × stages', next: 'On stage now and next', stage: 'The clock of one stage', results: f.event.state === 'final' ? 'The podiums' : 'Stage results', rules: 'The club handbook' }; // prettier-ignore
    const follow = S.PAGES.filter(p => p[0] !== 'mycar' && p[0] !== 'director' && pages[p[0]]).map(p => tile(p[0], p[3], p[1], NOTE[p[0]] || p[2], p[0] === 'results' ? 'gold' : '')); // prettier-ignore
    const where = busy.length ? `stage${busy.length > 1 ? 's' : ''} ${busy.join(' and ')} running` : f.event.state === 'final' ? 'final result' : 'between two cars'; // prettier-ignore
    return `<section class="lp-air"><span class="lp-airtag"><i></i>On air</span><div><strong>${esc(f.event.name)}</strong><span>${f.event.after ? `After stage ${f.event.after} of ${f.event.of} · ` : ''}${where}</span></div></section>
<h2 class="lp-gh">Follow the rally<small>view only</small></h2>${pages.mycar ? (car && n ? tile('mycar', 'pin', `My car · ${car.no}`, `${car.name} · ${n.k}: ${n.title}`, 'me') : tile('mycar', 'pin', 'My car', 'Pick your car: your times and when you are next', 'me')) : ''}${follow.join('')}
${pages.director ? `<h2 class="lp-gh">Run the rally<small>password</small></h2>${tile('director', 'lock', 'Director', 'A pad per stage', 'dir')}` : ''}`;
  }
  function pickCar(f: Frame): string {
    const cars = Object.entries(f.cars).sort((a, b) => a[1].no - b[1].no);
    return `<p class="lp-say">Which car do you follow? This phone remembers it.</p><div class="lp-pick">${cars.map(([id, c]) => `<button type="button" data-me="${esc(id)}">${plate(c.no)}<span>${esc(c.name)}<small>${esc(c.car)}</small></span></button>`).join('')}</div>`; // prettier-ignore
  }
  function mycar(v: View): string {
    const { f, me } = v;
    if (!me || !f.cars[me]) return pickCar(f);
    const car = f.cars[me],
      n = news(f, me, v.now),
      row = f.standings.overall.find(r => r.entryId === me),
      cls = f.standings.classes[car.classId] || [],
      own = cls.find(r => r.entryId === me),
      second = cls.find(r => r.entryId !== me && r.pos !== null && r.block === own?.block),
      name = f.classes.find(c => c.id === car.classId)?.name || '',
      cells = f.cells[me] || [],
      todo = new Map(ahead(f, me).map(x => [x.s.stage, x]));
    const place = (r: SF.RallyFrameRow | undefined) => (r?.label ? (/^\d+$/.test(r.label) ? 'P' + r.label : r.label) : '–');
    const lines = f.stages
      .map((s, i) => {
        const c = cells[i],
          at = s.rows.find(r => r.entryId === me)?.at.map(x => x.us).filter(x => x !== null) || [], // prettier-ignore
          t = todo.get(s.stage),
          here = F.bothOf(s)?.find(x => x.run!.entryId === me) || s, // (two cars at once: the lane of this car)
          on = here.run?.entryId === me && !c?.status;
        const note = on
          ? stateWord(here)
          : !c?.status
            ? t
              ? `slot ${t.slot} · from ${hm(f, t.wall)}`
              : 'not driven yet'
            : c.win
              ? s.runs < s.of ? 'fastest so far' : 'stage win' // prettier-ignore
              : [...(s.type === 'pointToPoint' && at.length ? [at.map(x => time(f, x)).join(' · ')] : [s.laps > 1 ? `${s.laps} laps` : '']), c.penaltyUs ? `+${time(f, c.penaltyUs)} penalty` : '', c.M ? 'timed by hand' : '', c.R ? 're-run' : ''].filter(Boolean).join(' · '); // prettier-ignore
        return `<div class="lp-tc${c?.status ? '' : ' nx'}">${chip(s, 'sm')}<span>${esc(s.name)}<small>${esc(note)}</small></span><b class="${c?.win ? 'w' : ''}">${on && here.state === 'Running' ? running(here) : resultCell(f, c)}</b><span class="p${c?.win ? ' w' : ''}">${c?.pos ? 'P' + c.pos : ''}</span></div>`;
      })
      .join('');
    // (My car has more sides with the game systems: at service it opens on the card, and after a run that they changed on that run)
    const mine = f.phone?.cars[me],
      ran = f.effects?.[me],
      has = [...(mine ? [['card', 'Service card']] : []), ...(ran ? [['run', 'My runs']] : []), ['time', 'Time card']] as [
        string,
        string
      ][],
      side = has.some(x => x[0] === v.tab) ? v.tab : mine?.stop.state === 'open' ? 'card' : n.kind === 'done' && ran?.[0].stage === n.stage?.stage && f.event.state !== 'final' ? 'run' : 'time', // prettier-ignore
      sides = has.length > 1 ? chips(has, side) : '';
    if (side === 'run') return `${sides}${Pr.html(f, me)}${mine ? '<button type="button" class="btn lp-rn-go" data-tab="card">My Service card</button>' : ''}<button type="button" class="lp-link" data-me="">Follow another car</button>`; // prettier-ignore
    if (side === 'card') return `${sides}${Pc.html(f, me, v.card, v.error)}<button type="button" class="lp-link" data-me="">Follow another car</button>`; // prettier-ignore
    return `${sides}<section class="lp-news ${n.kind}"><div class="k"><i></i>${esc(n.k)}</div><h2>${n.stage ? chip(n.stage, 'lg') : ''}<span>${esc(n.title)}</span>${n.stage?.state === 'Running' && n.stage.run?.entryId === me ? running(n.stage) : ''}</h2><p>${esc(n.text)}</p></section>
<div class="lp-facts"><div><small>Overall</small><b>${place(row)}</b><em>${row?.gapUs ? gap(f, row.gapUs) : row?.progress || (row?.pos === 1 ? 'leads' : '')}</em></div><div><small>${esc(name)}</small><b>${own?.classPos ? 'P' + own.classPos : place(own)}</b><em>${own?.gapUs ? gap(f, own.gapUs) : own?.progress || (own?.pos === 1 && second?.gapUs ? `by ${time(f, second.gapUs)}` : '')}</em></div><div><small>Total so far</small><b class="t">${total(f, row?.done ? row.soFarUs : null)}</b><em>${row?.done || 0} of ${f.event.of}</em></div></div>${Fs.ofFrame(f) ? `<p class="lp-hint">${Fs.frameWords(f)}.</p>` : ''}
<section class="lp-card"><div class="lp-sh"><span>My time card</span><span>stage · pos</span></div>${lines}<div class="lp-tc tot"><span></span><span><strong>Total</strong><small>${row?.pos && row.totalUs !== row.soFarUs ? `ranked on ${f.event.after} stages: ${total(f, row.totalUs)}` : ''}</small></span><b>${total(f, row?.done ? row.soFarUs : null)}</b><span class="p">${place(row)}</span></div></section>
<label class="lp-sw"><span>Buzz when my car is called<small>On this phone only</small></span><input type="checkbox" class="ss-switch" data-buzz${v.buzz ? ' checked' : ''}></label><button type="button" class="lp-link" data-me="">Follow another car</button>`;
  }
  const filters = (f: Frame, groups: boolean): [string, string][] => [
    ['all', groups ? 'Overall' : 'All'],
    ...f.classes.map((c): [string, string] => ['c:' + c.id, c.name]),
    ...(groups ? (f.rotation?.groups || []).map((g): [string, string] => ['g:' + g.id, 'Group ' + g.id]) : [])
  ];
  const listOf = (f: Frame, tab: string) => (tab.startsWith('c:') ? f.standings.classes[tab.slice(2)] : tab.startsWith('g:') ? f.standings.groups[tab.slice(2)] : f.standings.overall) || f.standings.overall; // prettier-ignore
  function standings(v: View): string {
    const { f } = v;
    const rows = listOf(f, v.tab).map(r => {
      const c = f.cars[r.entryId];
      return `<div class="lp-row${r.label === '1' ? ' p1' : ''}${r.entryId === v.me ? ' me' : ''}"><span class="p">${esc(r.label || '–')}</span>${plate(c.no)}<div><b>${esc(c.name)}</b><small>${badge(f, c.classId)}${r.done}/${f.event.of} run</small></div><span class="t">${totalOf(f, r)}${Fs.ofFrame(f) ? '' : `<small>${r.gapUs ? gap(f, r.gapUs) : esc(r.progress || (r.pos === 1 ? '–' : ''))}</small>`}</span></div>`;
    });
    return `${chips(filters(f, true), v.tab)}${startLine(f)}<section class="lp-card"><div class="lp-sh"><span>Pos · car</span><span>total · gap</span></div>${rows.join('')}</section>${f.standings.blocks.length > 1 ? '<p class="lp-hint">Cars that ran other stages stand below, in their own group: their totals do not compare yet.</p>' : ''}`;
  }
  function matrix(v: View): string {
    const { f } = v;
    const rows = listOf(f, v.tab).map(r => {
      const c = f.cars[r.entryId],
        cells = f.cells[r.entryId] || [];
      return `<tr class="${r.entryId === v.me ? 'me' : ''}"><td>${plate(c.no)} ${short(c.name)}</td>${f.stages.map((st, i) => { const x = cells[i], s = F.bothOf(st)?.find(y => y.run!.entryId === r.entryId) || st, on = s.run?.entryId === r.entryId && !x?.status; return `<td class="${x?.win ? 'w' : ''}${x?.status && x.status !== 'ok' ? ' mt' : ''}${x?.status ? '' : ' nx'}">${on ? (s.state === 'Running' && s.run!.laps > 1 ? `lap ${s.run!.lap}/${s.run!.laps}` : esc(stateWord(s).toLowerCase())) : resultCell(f, x)}</td>`; }).join('')}<td><b>${total(f, Fs.ofFrame(f) ? r.soFarUs : r.totalUs)}</b></td></tr>`; // prettier-ignore
    });
    return `${chips(filters(f, false), v.tab)}${startLine(f)}<div class="lp-mx" data-keep tabindex="0" role="region" aria-label="Stage matrix, scroll sideways"><table><thead><tr><th>Car</th>${f.stages.map(s => `<th>${chip(s, 'sm')}</th>`).join('')}<th>${Fs.ofFrame(f) ? 'So far' : 'Total'}</th></tr></thead><tbody>${rows.join('')}</tbody></table></div><p class="lp-hint">Purple: stage best · MT: max time${f.event.after && f.event.state !== 'final' ? ` · the total counts the stages every car of a block has driven` : ''}</p>`;
  }
  const WEIGHT: SF.RallyDeskState[] = ['Running', 'Countdown', 'JumpStart', 'Ready', 'Practice', 'CarCalled', 'Void', 'Finished', 'MaxTime', 'DNF', 'Idle', 'Closed']; // prettier-ignore
  // (its column in the cells)
  const colOf = (f: Frame, s: Stage) => f.stages.findIndex(x => x.stage === s.stage);
  const byState = (f: Frame) => [...f.stages].sort((a, b) => Number(!a.group) - Number(!b.group) || WEIGHT.indexOf(a.state) - WEIGHT.indexOf(b.state) || a.stage - b.stage); // prettier-ignore
  function next(v: View): string {
    const { f, me } = v,
      mine = me ? ahead(f, me) : [];
    const line = (when: string, id: string | null, words: string, right = '', own = id !== null && id === me) => `<div class="lp-q${own ? ' me' : ''}"><small>${esc(when)}</small>${id ? plate(f.cars[id].no) : '<span></span>'}<span>${words}</span><span class="r">${own && !right ? 'you' : right}</span></div>`; // prettier-ignore
    return byState(f)
      .map(s => {
        const up = mine.find(x => x.s.stage === s.stage && !s.order.includes(me!) && x.s.group !== f.cars[me!].group),
          rows = [
            ...(F.bothOf(s) || [s]).flatMap(x => { const r = x.run; return r ? [line(s.lanes && x !== s ? `Lane ${x.lane}` : ['Finished', 'MaxTime', 'DNF'].includes(x.state) ? 'Last' : 'Now', r.entryId, esc(f.cars[r.entryId].name), x.state === 'Running' ? running(x) : s.lateMin ? `${s.lateMin} min late` : r.result ? time(f, r.result.us) : x !== s ? esc(stateWord(x)) : '')] : []; }), // prettier-ignore
            ...s.next.slice(0, 2).map((id, i) => line(i ? 'Then' : 'Next', id, esc(f.cars[id].name))),
            ...(s.nextGroup ? [line(hm(f, s.nextGroup.startWall), null, `Group ${esc(s.nextGroup.group)}`)] : []),
            ...(up ? [line(hm(f, up.wall), me, `${esc(f.cars[me!].name)} · group ${esc(f.cars[me!].group)}`)] : [])
          ];
        return `<section class="lp-next" style="--sc:${colour(s.colour)}"><header>${chip(s, 'sm')}<b>${esc(s.name)}</b>${pill(s)}</header>${rows.join('') || line('', null, 'No car is due here')}</section>`;
      })
      .join('');
  }
  // one stage: the car, the clock, its laps or splits, and the best so far. The big one keeps its height whatever happens on the stage, with or without a
  // car: the buttons of the Director are below it (livescreens.css, .big)
  function stageCard(v: View, s: Stage, big: boolean): string {
    const { f } = v,
      both = F.bothOf(s); // (two cars at once: each with its lane, its state and its clock)
    const next = !big && s.next[0] ? `<div class="lp-q"><small>Next</small>${plate(f.cars[s.next[0]].no)}<span>${esc(f.cars[s.next[0]].name)}</span><span></span></div>` : ''; // prettier-ignore
    const body = both
      ? both.map(x => `<div class="lp-lane"><b>Lane ${x.lane}</b>${pill(x)}</div>${carBlock(f, x, big)}`).join('')
      : carBlock(f, s, big);
    return `<section class="lp-next${big ? ' big' : ''}" style="--sc:${colour(s.colour)}"><header>${chip(s, 'sm')}<b>${esc(s.name)}</b>${both ? '' : pill(s)}</header>${body}${next}</section>`; // prettier-ignore
  }
  function carBlock(f: Frame, s: Stage, big: boolean): string {
    const r = s.run,
      c = r ? f.cars[r.entryId] : null,
      res = r?.result,
      clock = !r ? '–' : s.state === 'Running' ? running(s) : s.state === 'Countdown' ? `<span class="lp-lamps" data-lamps="${tabOf(s)}">${'<i></i>'.repeat(5)}</span>` : res ? time(f, res.us) : s.state === 'Practice' ? (f.event.practiceLaps ? `lap ${r.lap} of ${f.event.practiceLaps}` : 'on the stage') : s.state === 'CarCalled' ? 'to the line' : ['Ready', 'JumpStart', 'Void'].includes(s.state) ? esc(stateWord(s)) : '0.00'; // prettier-ignore
    const digits = !!r && (s.state === 'Running' || !!res);
    const pts = big && r ? r.points.map(p => `<div class="${p.state}"><small>${esc(p.label)}</small><b>${p.lapUs !== null ? time(f, p.lapUs) : p.us !== null ? time(f, p.us) : '–'}</b><em class="${(p.gapUs ?? 0) > 0 ? 'up' : 'dn'}">${p.gapUs !== null ? gap(f, p.gapUs) : ''}</em></div>`).join('') : ''; // prettier-ignore
    const side = res?.pos ? `P${res.pos}${res.gapUs ? ` · ${gap(f, res.gapUs)}` : ''}` : r?.projected ? `P${r.projected.pos} at ${esc(r.projected.at.replace(/^L(\d+)/, 'lap $1').replace(/S(\d+)$/, 'split $1').toLowerCase())}` : r && s.state === 'Running' && r.laps > 1 ? `lap ${r.lap} of ${r.laps}` : ''; // prettier-ignore
    return `<div class="lp-clock"><div>${c ? `${plate(c.no)}<span>${esc(c.name)}<small>${esc(c.car)}</small></span>` : `<span class="muted">${s.nextGroup ? `Group ${esc(s.nextGroup.group)} next, ${hm(f, s.nextGroup.startWall)}` : 'No car on the stage'}</span>`}</div><strong class="${digits ? 'd' : ''}">${clock}</strong><em>${side}</em></div>${big || pts ? `<div class="lp-pts">${pts}</div>` : ''}`; // prettier-ignore
  }
  const stageTabs = (f: Frame): [string, string][] => f.stages.map(s => [String(s.stage), `${s.stage} ${s.name}`]);
  const stageFor = (v: View) => v.f.stages.find(s => String(s.stage) === v.tab) || byState(v.f)[0];
  function stageRows(v: View, s: Stage, max = 99): string {
    const { f } = v,
      rows = s.rows.slice(0, max).map(r => {
        const c = f.cars[r.entryId];
        return `<div class="lp-row${r.pos === 1 ? ' p1' : ''}${r.entryId === v.me ? ' me' : ''}"><span class="p">${r.pos ?? '–'}</span>${plate(c.no)}<div><b>${esc(c.name)}</b><small>${badge(f, c.classId)}${r.classPos === 1 ? 'class best' : ''}</small></div><span class="t${r.pos === 1 && r.status === 'ok' ? ' w' : ''}">${r.status === 'ok' ? time(f, r.us) : r.status === 'MT' ? `${time(f, r.us)} MT` : r.status}<small>${r.gapUs ? gap(f, r.gapUs) : ''}</small></span></div>`;
      });
    return `<section class="lp-card"><div class="lp-sh"><span>Stage ${s.stage} · ${s.runs} of ${s.of} runs</span><span>time · gap</span></div>${rows.join('') || '<p class="lp-none">No results yet.</p>'}</section>`;
  }
  const stagePage = (v: View): string => {
    const s = stageFor(v);
    return `${chips(stageTabs(v.f), String(s.stage))}${stageCard(v, s, true)}${stageRows(v, s, 10)}`;
  };
  const hall = (v: View): string => `${byState(v.f).map(s => stageCard(v, s, false)).join('')}<section class="lp-card"><div class="lp-sh"><span>Standings</span><span>${v.f.event.stamp}</span></div>${startLine(v.f)}${v.f.standings.overall.slice(0, 5).map(r => `<div class="lp-row${r.pos === 1 ? ' p1' : ''}${r.entryId === v.me ? ' me' : ''}"><span class="p">${esc(r.label || '–')}</span>${plate(v.f.cars[r.entryId].no)}<div><b>${esc(v.f.cars[r.entryId].name)}</b></div><span class="t">${totalOf(v.f, r)}</span></div>`).join('')}</section>`; // prettier-ignore
  function results(v: View): string {
    const { f } = v,
      final = f.event.state === 'final',
      tab = v.tab === 'all' && !final ? String(f.stages[0].stage) : v.tab;
    const three = (title: string, rows: SF.RallyFrameRow[]) => `<section class="lp-card"><div class="lp-sh"><span>${esc(title)}</span><span>total · gap</span></div>${rows.filter(r => r.pos !== null).slice(0, 3).map((r, i) => `<div class="lp-row pod${i + 1}${r.entryId === v.me ? ' me' : ''}"><span class="p">${i + 1}</span>${plate(f.cars[r.entryId].no)}<div><b>${esc(f.cars[r.entryId].name)}</b><small>${esc(f.cars[r.entryId].car)}</small></div><span class="t">${total(f, r.totalUs)}<small>${r.gapUs ? gap(f, r.gapUs) : ''}</small></span></div>`).join('')}</section>`; // prettier-ignore
    const s = f.stages.find(x => String(x.stage) === tab);
    const awards = f.awards.filter(a => a.winners.length).map(a => `<div class="lp-row"><span class="p">★</span>${plate(f.cars[a.winners[0].entryId].no)}<div><b>${esc(f.cars[a.winners[0].entryId].name)}</b><small>${esc(a.label)}</small></div><span class="t">${a.winners[0].us ? total(f, a.winners[0].us) : ''}</span></div>`).join(''); // prettier-ignore
    return `${chips([...(final ? [['all', 'Podiums'] as [string, string]] : []), ...stageTabs(f)], s ? String(s.stage) : 'all')}${s ? stageRows(v, s) : `${three('Overall', f.standings.overall)}${f.classes.filter(c => c.cars).map(c => three(c.name, f.standings.classes[c.id] || [])).join('')}${awards ? `<section class="lp-card"><div class="lp-sh"><span>Side awards</span><span></span></div>${awards}</section>` : ''}`}<p class="lp-hint">${final ? 'Final result.' : 'Provisional until the final check of the Director.'}</p>`; // prettier-ignore
  }

  // ---- the Director pages ----
  // (the pads the club chose; DNF is one more, that a desk has no key cap for)
  const deskOf = (f: Frame): SF.RallyFrameDesk => f.desk || { rules: [], ...Choices.forPhones(null) };
  function capsOf(f: Frame, s: Stage): SF.HallCap[] {
    const on = deskOf(f).pads;
    return [...allCaps(s), { id: 'dnf', key: '', label: 'DNF', enabled: s.commands.includes('dnf'), act: false, does: { commands: ['dnf'] } } as unknown as SF.HallCap, { id: 'points', key: '', label: 'Points', enabled: !!deskOf(f).pointSteps?.length, act: false, does: { pad: 'points' } } as unknown as SF.HallCap].filter(c => on.includes(c.id)); // prettier-ignore
  }
  const allCaps = (s: Stage) =>
    K.caps(
      {
        state: s.state,
        held: s.held,
        attempt: s.run?.attempt ?? null,
        commands: s.commands,
        next: s.next,
        group: s.group,
        expected: null
      } as any,
      s.startType === 'flying'
    ); // any: the fields of a desk that the caps read, prettier-ignore
  function login(open: boolean): string {
    return `<section class="lp-lock">${ico('lock', 24)}<h2>Director</h2>${open ? `<p>Call cars, start and stop runs, max time, re-runs and time edits for every stage.</p><input type="password" data-pass maxlength="40" autocomplete="current-password" placeholder="Password" aria-label="Director password"><div class="lp-keys">${['1', '2', '3', '4', '5', '6', '7', '8', '9', 'x', '0', 'go'].map(k => `<button type="button" data-key="${k}"${k === 'x' ? ' aria-label="Delete the last character"' : ''}${k === 'go' ? ' class="go"' : ''}>${k === 'x' ? '⌫' : k === 'go' ? 'Log in' : k}</button>`).join('')}</div>` : '<p>No Director password is set, so this page is closed. Set one in Live Screens › Network on the timing computer.</p>'}<p class="lp-err" role="alert"></p></section>`; // prettier-ignore
  }
  // (a tab for each desk: '3', and '4/1' and '4/2' for the lanes of a stage with two cars at once)
  const tabOf = (s: Stage) => s.stage + (s.lane ? '/' + s.lane : '');
  const deskFor = (v: View): Stage => {
    const s = byState(v.f)[0];
    return desks(v.f).find(x => tabOf(x) === v.tab) || s.lanes?.find(x => x.lane === s.lane) || s;
  };
  const EMPTY = '<div class="lp-q"></div>'; // (a row without a car keeps its room: a button below it stays where it is)
  function director(v: View): string {
    const { f } = v,
      all = desks(f),
      s = deskFor(v),
      act = capsOf(f, s);
    const tabs = `<div class="lp-stages" role="group" aria-label="Stage">${all.map(x => `<button type="button" data-tab="${tabOf(x)}" aria-pressed="${x === s}" style="--sc:${colour(x.colour)}" title="${esc(x.name)}${x.lane ? ` lane ${x.lane}` : ''}"><b>${x.stage}${x.lane ? `<sub>L${x.lane}</sub>` : ''}</b><small>${x.run?.first?.open && x.commands.includes('startWas') ? 'Question' : esc(stateWord(x))}</small></button>`).join('')}</div>`; // prettier-ignore
    const last = deskOf(f).pads.includes('correct') && s.last && s.last.entryId !== s.run?.entryId ? `<div class="lp-q"><small>Last</small>${plate(f.cars[s.last.entryId].no)}<span>${esc(f.cars[s.last.entryId].name)} ${esc(resultCell(f, f.cells[s.last.entryId]?.[colOf(f, s)]))}</span><button type="button" class="btn sm" data-fix="${esc(s.last.entryId)}">Correct</button></div>` : ''; // prettier-ignore
    return `${tabs}${stageCard(v, s, true)}<div class="lp-caps">${act.map(c => `<button type="button" data-cap="${c.id}" class="${c.act ? 'act' : ''}"${c.enabled ? '' : ' disabled'}>${esc(c.label)}</button>`).join('')}</div><p class="lp-msg" role="status" data-msg></p>${firstAsk(s)}<section class="lp-next lp-list" style="--sc:${colour(s.colour)}">${[0, 1].map(i => [s.next[i], i] as const).map(([id, i]) => !id ? EMPTY : `<div class="lp-q"><small>${i ? 'Then' : 'Next'}</small>${plate(f.cars[id].no)}<span>${esc(f.cars[id].name)}</span><span></span></div>`).join('')}${last || (deskOf(f).pads.includes('correct') ? EMPTY : '')}</section>${asked(v)}`; // prettier-ignore
  }
  // what the first crossing after the green was, asked as on the desk; the row is there only while the desk can still take the answer,
  // below the buttons of the stage, which never move (a phone may not show that far down: the tab of the stage says "Question" as long as it is open)
  const firstAsk = (s: Stage): string =>
    s.run?.first && s.commands.includes('startWas')
      ? `<div class="lp-first" role="group" aria-label="The first crossing of the line"><p>${esc(T.firstAsk(s.run.first).replace(/^./, x => x.toUpperCase()))}</p>${T.firstSaid(s.run.first).map(([was, t]) => `<button type="button" data-was="${was}" data-car="${esc(s.run!.entryId)}" data-attempt="${s.run!.attempt}" aria-pressed="${s.run!.first!.was === was}">${t}</button>`).join('')}</div>` // prettier-ignore
      : '';
  // the service cards that racers sent; below the buttons of the stage, which never move when a card comes in
  const asked = (v: View) => (v.f.asks?.length ? `<section class="lp-card lp-asks"><div class="lp-sh"><span>Service cards from phones</span><span>${v.f.asks.length} waiting</span></div>${v.f.asks.map(a => `<div class="lp-ask">${plate(v.f.cars[a.entryId].no)}<span><b>${esc(v.f.cars[a.entryId].name)}</b><small>${hm(v.f, a.wall)} · ${a.loop ? `after loop ${a.loop}` : 'before the start'}${a.time ? ' · ' + esc(a.time) : ''}</small><em>${esc(a.text)}</em></span>${['refuseCard', 'acceptCard'].map(k => `<button type="button" class="btn" data-ask="${k}" data-car="${esc(a.entryId)}" data-loop="${a.loop}" data-sent="${a.wall}">${k === 'acceptCard' ? 'Accept' : 'Refuse'}</button>`).join('')}</div>`).join('')}</section>` : '') + (v.askError ? `<p class="lp-err" role="alert">${esc(v.askError)}</p>` : ''); // prettier-ignore

  /** the page of the rules: how the rally is run in the words of its rulebook, then the handbook of the club */
  function rulesHtml(own: string | null | undefined, rally: Pick<SF.LiveNext, 'name' | 'words'> | null): string {
    const book = RichText.text(own) ? RichText.clean(own) : '',
      words = rally?.words?.length ? `<section class="lp-rules"><h2>${esc(rally.name)}</h2>${rally.words.map(([h, t]) => `<h3>${esc(h)}</h3><p>${esc(t)}</p>`).join('')}</section>` : ''; // prettier-ignore
    return (
      words + (book || !words ? `<section class="lp-rules">${book || '<p class="muted">No rules are written yet.</p>'}</section>` : '')
    );
  }
  const DRAW: Record<Exclude<Page, 'rules'>, (v: View) => string> = {
    desk,
    mycar,
    standings,
    matrix,
    next,
    stage: stagePage,
    hall,
    results,
    director
  };
  const TITLE = Object.fromEntries(S.PAGES.map(p => [p[0], p[1]])) as Record<Page, string>;
  function subtitle(page: Page, v: View): string {
    const { f, me } = v,
      car = me ? f.cars[me] : null;
    switch (page) {
      case 'mycar':
        return car ? `${car.name} · ${car.car} · ${f.classes.find(c => c.id === car.classId)?.name || ''}` : 'Pick your car';
      case 'standings':
        return `${f.event.after ? `After stage ${f.event.after} of ${f.event.of} · ` : ''}${f.event.stamp}`;
      case 'matrix':
        return 'Swipe sideways for every stage';
      case 'next':
        return f.slot ? `Slot ${f.slot.n} of ${f.slot.of}` : f.event.name;
      case 'director':
        return f.asks?.length ? `${T.plural(f.asks.length, 'service card')} below` : 'These buttons change the rally';
      default:
        return f.event.name;
    }
  }
  const title = (page: Page, v: View | null) =>
    page === 'mycar' && v?.me && v.f.cars[v.me] ? `My car · ${v.f.cars[v.me].no}` : TITLE[page] || '';

  // ---- the page itself ----
  const keep = (key: string, value?: string): string => {
    try {
      if (value !== undefined) localStorage.setItem(key, value);
      return localStorage.getItem(key) || '';
    } catch {
      return '';
    }
  };
  function mount(view: HTMLElement) {
    document.body.classList.add('lv-window', 'lp-body');
    (document.querySelector('header') as HTMLElement).hidden = true;
    document.title = (state.settings.appName || '').trim() || 'SlotForge Rally';
    const feed = LiveShow.follow(),
      tabs: Partial<Record<Page, string>> = {};
    let page: Page = 'desk',
      show: ReturnType<typeof LiveShow.create> | null = null, // (the hall as a whole layout, on a wide screen)
      passwordSet = true,
      tonight: SF.LiveNext | null = null, // (the rally whose rules are shown in words)
      draft: { of: string; card: SF.RallyServiceCard } | null = null, // (the service card as it is pressed here, for one stop of one car)
      cardError = '',
      askError = '',
      restUntil = 0, // (after a service card was answered: the next one moves up under the finger)
      called = '',
      waiting = false;
    view.innerHTML =
      '<div class="lp"><div data-part="bar"></div><p class="lp-lost" data-lost hidden>No connection with the timing computer. <button type="button" class="btn sm" data-again>Try again</button></p><div data-part="body"></div></div>';
    const at = (sel: string) => view.querySelector(sel) as HTMLElement;
    const pages = () => api.rallyInfo!().pages || S.pages(null);
    // the followed car: its number is kept, so it is found again at the next rally
    const me = (f: Frame) => Object.keys(f.cars).find(id => String(f.cars[id].no) === keep('sf-rally-car')) || null;
    const stopKey = (f: Frame, id: string | null) => {
      const s = id ? f.phone?.cars[id]?.stop : null;
      return s ? `${f.event.id}|${s.entryId}|${s.loop}` : '';
    };
    // a button of the service card; `what` empty: Done
    async function choose(what: string): Promise<void> {
      const v = viewOf(),
        m = v?.me ? v.f.phone?.cars[v.me] : null;
      if (!m || waiting) return;
      const now = v!.card || Pc.shown(m);
      cardError = '';
      if (what) {
        draft = { of: stopKey(v!.f, v!.me), card: Pc.press(m.stop, v!.f.phone!.rules, now, what) };
        draw();
        return void (view.querySelector(`[data-pc="${CSS.escape(what)}"]`) as HTMLElement | null)?.focus({ preventScroll: true });
      }
      waiting = true;
      const a = await api.rallyCard!(String(v!.f.cars[v!.me!].no), m.stop.loop, Pc.send(m.stop, now));
      waiting = false;
      if (a.ok) draft = null;
      else cardError = a.error || 'That did not work.';
      draw();
    }
    const viewOf = (): View | null => {
      const f = feed.frame();
      if (!f) return null;
      const mine = me(f);
      return { f, now: feed.nowUs(), me: mine, tab: tabs[page] || 'all', pages: pages(), buzz: keep('sf-rally-buzz') !== 'off', card: draft && draft.of === stopKey(f, mine) ? draft.card : null, error: cardError, askError }; // prettier-ignore
    };
    // The timing computer sends this device what its page needs (the service card of the car it follows), so it has to know. Asked with every change of the
    // rally: at the start of the page there is no rally yet, and so no car.
    let toldHere = '';
    function here() {
      const v = viewOf(),
        tab = tabs[page] || '';
      const of = !v ? '' : page === 'mycar' ? (v.me ? String(v.f.cars[v.me].no) : '') : page === 'stage' ? String(stageFor(v).stage) : page === 'director' ? String(deskFor(v).stage) : tab.startsWith('c:') ? v.f.classes.find(c => c.id === tab.slice(2))?.name || '' : tab.startsWith('g:') ? 'Group ' + tab.slice(2) : ''; // prettier-ignore
      const now = of.replace(/[^\p{L}\p{N} &'._-]/gu, '').slice(0, 40);
      if (toldHere === page + '|' + now) return;
      toldHere = page + '|' + now;
      api.rallyHere!(page, now);
    }
    function go(p: Page, push = true) {
      page = p;
      show?.dispose();
      show = null;
      if (push) history.pushState(null, '', '#rally' + (p === 'desk' ? '' : '/' + p));
      T.patch(at('[data-part="body"]'), '');
      if (p === 'director') askDirector();
      if (p === 'rules') askRules();
      draw();
      here();
      scrollTo(0, 0);
    }
    function askRules() {
      api.screenNext!()
        .then((n: { rally: SF.LiveNext | null }) => {
          tonight = n.rally;
          draw();
        })
        .catch(() => {});
    }
    function askDirector() {
      api.directorInfo!()
        .then((d: { passwordSet: boolean }) => {
          passwordSet = !!d.passwordSet;
          draw();
        })
        .catch(() => {});
    }
    function draw() {
      const v = viewOf(),
        dir = page === 'director';
      if (page !== 'desk' && !pages()[page]) return go('desk');
      T.patch(at('[data-part="bar"]'), page === 'desk' ? '' : `<div class="lp-bar${dir ? ' dir' : ''}"><button type="button" class="btn sm" data-go="desk">${ico('back', 15)}Live</button><div><b>${esc(title(page, v))}</b><span>${esc(v ? subtitle(page, v) : '')}${page === 'next' && v?.f.slot ? ' · <i data-slot></i> left' : ''}</span></div>${dir ? '<span class="ls-pill red">Control</span>' : `<span class="ls-pill ok live">Live</span>`}</div>`); // prettier-ignore
      const body = at('[data-part="body"]');
      if (page === 'rules') return void T.patch(body, rulesHtml(state.settings.rules, tonight));
      if (dir && !api.directorAuthed!()) return void T.patch(body, login(passwordSet));
      if (!v) return void T.patch(body, page === 'desk' ? wait + deskWithout() : wait);
      if (page === 'hall' && innerWidth >= 800) {
        if (!show) {
          T.patch(body, '<div class="lp-hall"><div></div></div>');
          show = LiveShow.create(body.querySelector('.lp-hall > div')!, {
            screen: S.clean({ id: 'phone', finish: false })!,
            source: feed,
            every: 66
          });
        }
        return;
      }
      show?.dispose();
      show = null;
      // (the Director page stays on its stage: without this it goes along with the busiest one, and the buttons are those of another stage)
      if (dir) tabs.director = tabOf(deskFor(v));
      const moving = () => [...body.querySelectorAll('.lp-first button,.lp-list button,.lp-asks button')].map(b => `${(b as HTMLElement).dataset.was || (b as HTMLElement).dataset.ask || 'fix'}|${Math.round(b.getBoundingClientRect().top + scrollY)}`).join(), // prettier-ignore
        was = dir ? moving() : '',
        tabsLeft = body.querySelector('.lp-stages')?.scrollLeft;
      const left = body.querySelector('[data-keep]')?.scrollLeft,
        chipsLeft = body.querySelector('.lp-chips')?.scrollLeft;
      if (!T.patch(body, DRAW[page](v))) return;
      if (left) body.querySelector('[data-keep]')!.scrollLeft = left;
      if (tabsLeft) body.querySelector('.lp-stages')!.scrollLeft = tabsLeft;
      // (the question and the service cards come and go below the buttons of the stage: a press right after they moved was meant for another one)
      if (dir && was && moving() !== was) restUntil = performance.now() + 700;
      const point = body.querySelector('.big .lp-pts .run') as HTMLElement | null;
      if (point) point.parentElement!.scrollLeft = Math.max(0, point.offsetLeft - point.parentElement!.offsetLeft - 90);
      const row = body.querySelector('.lp-chips'),
        on = row?.querySelector('[aria-pressed=true]') as HTMLElement | null;
      if (row) row.scrollLeft = chipsLeft ?? Math.max(0, (on?.offsetLeft ?? 0) - row.offsetLeft - 60);
      clocks();
    }
    // (before a rally: the rules and the Director page are there all the same; and the race of the old lap engine)
    const deskWithout = () => (pages().rules ? `<button type="button" class="lp-tile" data-go="rules">${ico('book', 20)}<b>Racing rules</b><span>The club handbook</span><i></i></button>` : ''); // prettier-ignore
    function clocks() {
      const v = viewOf();
      if (!v) return;
      view.querySelectorAll('[data-run]').forEach((el: HTMLElement) => {
        const s = desks(v.f).find(x => tabOf(x) === el.dataset.run);
        if (s) T.text(el, time(v.f, F.clockUs(s, v.now)));
      });
      view.querySelectorAll('[data-lamps]').forEach((el: HTMLElement) => {
        const s = desks(v.f).find(x => tabOf(x) === el.dataset.lamps),
          l = s && F.lights(s, v.now),
          cls = l ? `lp-lamps ${l.colour} n${l.lit}` : 'lp-lamps';
        if (el.className !== cls) el.className = cls;
      });
      const slot = view.querySelector('[data-slot]');
      if (slot && v.f.slot) T.text(slot, T.toGo(F.wallAt(v.f, v.now), v.f.slot.endWall));
    }
    // the phone buzzes once when its car is called
    function buzz() {
      const v = viewOf(),
        s = v?.me ? desks(v.f).find(x => x.run?.entryId === v.me && x.state === 'CarCalled') : null,
        now = s ? `${v!.f.event.id}|${s.stage}|${s.run!.entryId}` : '';
      if (now && now !== called && v!.buzz) navigator.vibrate?.([300, 120, 300]);
      called = now;
    }

    // ---- the Director's buttons ----
    const say = (text: string, bad = false) => {
      const el = view.querySelector('[data-msg]');
      if (!el) return;
      el.textContent = text;
      el.classList.toggle('bad', bad);
    };
    async function send(s: Stage, commands: SF.RallyPhoneCommand['commands'], args: SF.RallyPhoneCommand['args'] = {}): Promise<void> {
      if (waiting) return;
      waiting = true;
      say('Sending…');
      const a = await api.rallyCommand!({
        stage: s.stage,
        ...(s.lane ? { lane: s.lane } : {}),
        commands,
        args,
        seen: s.run?.entryId || ''
      });
      waiting = false;
      if (!api.directorAuthed!()) draw();
      if (a.ok) return say('');
      const why = a.error || 'That did not work.';
      if (a.anyway && args.entryId && (await Dialog.confirm(`${why}\n\nThe Director can call the car anyway. That is written in the audit trail.`, { title: 'Call it anyway?', ok: 'Call the car', cancel: 'Leave it' }))) return send(s, commands, { ...args, override: true, reason: why.slice(0, 300) }); // prettier-ignore
      say(why, true);
    }
    // what the first crossing was: for the car and the attempt of the button that was pressed
    async function sayFirst(d: DOMStringMap): Promise<void> {
      const v = viewOf(),
        s = v && deskFor(v);
      if (!s || performance.now() < restUntil) return;
      if (s.run?.entryId !== d.car || String(s.run?.attempt) !== d.attempt)
        return say('This stage moved on: look again before you press.', true);
      return send(s, ['startWas'], { was: d.was as 'start' | 'lap', attempt: Number(d.attempt) });
    }
    // a service card of a racer: accept or refuse the one that is shown
    async function answerCard(d: DOMStringMap): Promise<void> {
      const v = viewOf();
      if (!v || waiting || performance.now() < restUntil) return;
      waiting = true;
      const a = await api.rallyCommand!({ stage: stageFor(v).stage, commands: [d.ask as 'acceptCard' | 'refuseCard'], args: { entryId: d.car, loop: Number(d.loop), sent: Number(d.sent) } }); // prettier-ignore
      waiting = false;
      restUntil = performance.now() + 700;
      askError = a.ok ? '' : a.error || 'That did not work.';
      draw();
    }
    // a small window with fields; gives the form, or null
    function sheet(title: string, html: string, ok: string, ready?: (box: HTMLDialogElement) => void): Promise<FormData | null> {
      return new Promise(resolve => {
        const box = document.createElement('dialog');
        box.className = 'lp-sheet';
        box.innerHTML = `<form method="dialog"><h2>${esc(title)}</h2>${html}<div class="lp-two"><button type="button" class="btn" data-no>Cancel</button><button type="submit" class="btn primary" value="ok">${esc(ok)}</button></div></form>`;
        (box.querySelector('[data-no]') as HTMLElement).onclick = () => box.close('');
        box.onclick = (ev: MouseEvent) => {
          const b = (ev.target as HTMLElement).closest('[data-why]') as HTMLElement | null;
          if (b) (box.querySelector('[name=reason]') as HTMLInputElement).value = b.dataset.why!;
        };
        box.onclose = () => {
          const f = box.returnValue === 'ok' ? new FormData(box.querySelector('form')!) : null;
          box.remove();
          resolve(f);
        };
        document.body.appendChild(box);
        ready?.(box);
        box.showModal();
      });
    }
    const why = (list: readonly string[]) => `<div class="lp-why">${list.map(t => `<button type="button" data-why="${esc(t)}">${esc(t)}</button>`).join('')}</div><label>Reason<input name="reason" required maxlength="300" autocomplete="off"></label>`; // prettier-ignore
    const timeField =
      '<label>Stage time<input name="time" required inputmode="decimal" autocomplete="off" placeholder="27.10 or 1:02.34"></label>';
    const cars = (f: Frame, ids: string[]) => `<label>Car<select name="car">${ids.map(id => `<option value="${esc(id)}">${f.cars[id].no} · ${esc(f.cars[id].name)}</option>`).join('')}</select></label>`; // prettier-ignore
    const open = (f: Frame, s: Stage) => {
      const i = colOf(f, s),
        left = Object.keys(f.cars).filter(id => f.cells[id]?.[i]?.status == null),
        here = s.order.filter(id => left.includes(id));
      return [...here, ...left.filter(id => !here.includes(id)).sort((a, b) => f.cars[a].no - f.cars[b].no)];
    };
    async function correct(s: Stage, id: string, f: Frame) {
      const { rules, steps, reasons } = deskOf(f),
        i = colOf(f, s),
        has = f.cells[id]?.[i]?.status != null; // (a penalty is for a run with a result)
      const r = await sheet(
        `Correct car ${f.cars[id].no} on stage ${s.stage}`,
        `<label>What<select name="what"><option value="time">New time</option><option value="penalty">Penalty in seconds</option>${has ? rules.map(x => `<option value="${esc(x.id)}">${esc(x.text)}</option>`).join('') : ''}</select></label><label data-value><span>Stage time</span><input name="value" required inputmode="decimal" autocomplete="off" placeholder="27.10"></label><div class="lp-why" data-steps hidden>${steps.map(n => `<button type="button" data-sec="${n}">+${n} s</button>`).join('')}</div><div data-reasons>${why(reasons.time)}</div>`,
        'Save',
        box => {
          const what = box.querySelector('[name=what]') as HTMLSelectElement,
            value = box.querySelector('[name=value]') as HTMLInputElement,
            at = (sel: string) => box.querySelector(sel) as HTMLElement,
            reason = () => box.querySelector('[name=reason]') as HTMLInputElement;
          let own = '';
          at('[data-steps]').onclick = ev => {
            const b = (ev.target as HTMLElement).closest('[data-sec]') as HTMLElement | null;
            if (b) value.value = b.dataset.sec!;
          };
          what.onchange = () => {
            const rule = ruleOf(what.value);
            value.disabled = !!rule;
            at('[data-value]').hidden = !!rule;
            at('[data-value] span').textContent = what.value === 'time' ? 'Stage time' : 'Seconds of penalty';
            value.placeholder = what.value === 'time' ? '27.10' : '5';
            at('[data-steps]').hidden = what.value !== 'penalty';
            // (the name of the rule is the reason, until another one is written)
            const said = reason().value;
            at('[data-reasons]').innerHTML = why(what.value === 'time' ? reasons.time : reasons.penalty);
            reason().value = !said || said === own ? rule : said;
            own = rule;
          };
        }
      );
      if (!r) return;
      const what = String(r.get('what')),
        reason = String(r.get('reason')).trim();
      if (ruleOf(what)) return send(s, ['rulePenalty'], { entryId: id, rule: what, reason });
      const us = T.parse(String(r.get('value')));
      if (!us) return say('This is not a time: type 27.10 or 1:02.34.', true);
      return what === 'time' ? send(s, ['editTime'], { entryId: id, us, reason }) : send(s, ['penalty'], { entryId: id, sec: us / 1e6, reason }); // prettier-ignore
    }
    // championship points for a car of this rally, on top of what its place gives; less than nothing takes them away
    async function givePoints(s: Stage, f: Frame) {
      const { pointSteps = [], reasons } = deskOf(f),
        now = s.run?.entryId || s.last?.entryId || '',
        ids = Object.keys(f.cars).sort((a, b) => Number(b === now) - Number(a === now) || f.cars[a].no - f.cars[b].no),
        steps = [...pointSteps.map(n => -n).reverse(), ...pointSteps];
      const r = await sheet(
        'Championship points',
        `${cars(f, ids)}<label>Points<input name="pts" required inputmode="text" autocomplete="off" placeholder="2, or −2 to take them away"></label><div class="lp-why" data-steps>${steps.map(n => `<button type="button" data-pts="${n}">${n < 0 ? '−' : '+'}${Math.abs(n)}</button>`).join('')}</div>${why(reasons.penalty)}`,
        'Give the points',
        box => {
          (box.querySelector('[data-steps]') as HTMLElement).onclick = ev => {
            const b = (ev.target as HTMLElement).closest('[data-pts]') as HTMLElement | null;
            if (b) (box.querySelector('[name=pts]') as HTMLInputElement).value = b.dataset.pts!;
          };
        }
      );
      if (!r) return;
      const pts = Ruling.readPoints(String(r.get('pts')));
      if (pts === null) return say('Type the points as a number that is not 0: 2 or −2.', true);
      return send(s, ['points'], { entryId: String(r.get('car')), pts, reason: String(r.get('reason')).trim() });
    }
    const ruleOf = (what: string) => (what === 'wrongConfig' ? 'Wrong configuration' : what.startsWith('own:') ? what.slice(4) : '');
    async function cap(id: string) {
      const v = viewOf();
      if (!v) return;
      const { f } = v,
        s = deskFor(v),
        c = capsOf(f, s).find(x => x.id === id),
        car = s.run?.entryId || '';
      if (!c?.does) return;
      if ('commands' in c.does) {
        const first = c.does.commands[0];
        if (first === 'next' && s.state === 'Idle') return send(s, ['call'], { entryId: s.next[0] });
        if (first === 'call') return send(s, ['call'], { entryId: car });
        if (first === 'dnf') {
          const r = await sheet(`Car ${f.cars[car].no} did not finish?`, why(deskOf(f).reasons.dnf), 'It did not finish');
          return r ? send(s, ['dnf'], { reason: String(r.get('reason')).trim() }) : undefined;
        }
        return send(s, c.does.commands);
      }
      // (a pad that only the phone has)
      if (String(c.does.pad) === 'points') return givePoints(s, f);
      switch (c.does.pad) {
        case 'callAgain':
          return send(s, ['callAgain']);
        case 'review':
          return correct(s, car, f);
        case 'call': {
          const r = await sheet(`Call a car to stage ${s.stage}`, cars(f, open(f, s)), 'Call the car');
          return r ? send(s, ['call'], { entryId: String(r.get('car')) }) : undefined;
        }
        case 'rerun': {
          const r = await sheet(`Car ${f.cars[car].no} runs again?`, `<p class="muted">The old run stops counting but stays in the audit trail.</p>${why(deskOf(f).reasons.void)}`, 'Give a re-run'); // prettier-ignore
          return r ? send(s, ['rerun'], { reason: String(r.get('reason')) }) : undefined;
        }
        case 'note': {
          const r = await sheet('Note with this run', `<label>What happened<select name="kind">${[...deskOf(f).notes, { kind: 'other', label: 'Something else' }].map((n, k) => `<option value="${k}">${esc(n.label)}</option>`).join('')}</select></label><label>In words<input name="text" maxlength="300" autocomplete="off"></label>`, 'Save the note'); // prettier-ignore
          if (!r) return;
          // (a word of the club is a note of the kind "other" with that text)
          const n = deskOf(f).notes[Number(r.get('kind'))],
            text = [n?.kind === 'other' ? n.label : '', String(r.get('text')).trim()].filter(Boolean).join(': ');
          return send(s, ['note'], { kind: n?.kind || 'other', text });
        }
        case 'type': {
          // (the car on the desk; else a car that still has to run here)
          const own = ['CarCalled', 'Ready', 'Running', 'Void'].includes(s.state) ? car : '',
            r = await sheet(`Type a time for stage ${s.stage}`, `${own ? `<p>Car ${f.cars[own].no} · ${esc(f.cars[own].name)}</p>` : cars(f, open(f, s))}${timeField}${why(deskOf(f).reasons.time)}`, 'Save the time'); // prettier-ignore
          if (!r) return;
          const us = T.parse(String(r.get('time'))),
            more = { us: us || 0, from: 'stopwatch', reason: String(r.get('reason')).trim() };
          if (!us) return say('This is not a time: type 27.10 or 1:02.34.', true);
          return own ? send(s, ['typeTime'], more) : send(s, ['typeOther'], { ...more, entryId: String(r.get('car')) });
        }
      }
    }
    async function logIn() {
      const f = view.querySelector('[data-pass]') as HTMLInputElement,
        err = view.querySelector('.lp-err') as HTMLElement;
      if (!f.value) return f.focus();
      err.textContent = '';
      try {
        await api.directorLogin!(f.value);
        draw();
      } catch (e) {
        const code = (e as { code?: string }).code;
        err.textContent =
          code === 'wrong' ? 'This is not the password.' : code === 'nopassword' ? 'No password is set.' : (e as Error).message;
        f.value = '';
      }
    }

    view.addEventListener('click', (ev: MouseEvent) => {
      const b = (ev.target as HTMLElement).closest('button') as HTMLButtonElement | null;
      if (!b) return;
      const d = b.dataset;
      if (d.go) go(d.go as Page);
      else if (d.tab) {
        tabs[page] = d.tab;
        draw();
        here();
      } else if (d.me !== undefined) {
        const f = feed.frame();
        keep('sf-rally-car', d.me && f ? String(f.cars[d.me].no) : '');
        draw();
        here();
        scrollTo(0, 0);
      } else if (d.pc) choose(d.pc);
      else if ('pcSend' in d) choose('');
      else if (d.ask) answerCard(d);
      else if (d.was) sayFirst(d);
      else if (d.cap) cap(d.cap);
      else if (d.fix) {
        const v = viewOf();
        if (v) correct(deskFor(v), d.fix, v.f);
      } else if (d.key) {
        const f = view.querySelector('[data-pass]') as HTMLInputElement;
        if (d.key === 'go') logIn();
        else f.value = d.key === 'x' ? f.value.slice(0, -1) : f.value + d.key;
      } else if ('again' in d) api.liveReconnect!();
    });
    view.addEventListener('change', (ev: Event) => {
      if ('buzz' in (ev.target as HTMLElement).dataset) keep('sf-rally-buzz', (ev.target as HTMLInputElement).checked ? 'on' : 'off');
    });
    view.addEventListener('keydown', (ev: KeyboardEvent) => {
      if (ev.key === 'Enter' && (ev.target as HTMLElement).matches('[data-pass]')) logIn();
    });
    const fromHash = (): Page => {
      const p = /^#rally\/(\w+)$/.exec(location.hash)?.[1] as Page | undefined;
      return p && TITLE[p] ? p : 'desk';
    };
    addEventListener('popstate', () => go(fromHash(), false));
    feed.onChange(() => {
      draw();
      here();
      buzz();
    });
    api.onRallyInfo!(draw);
    let seconds = 0;
    setInterval(() => {
      clocks();
      if (++seconds % 10) return;
      const off = !api.liveLink!().connected || (!!feed.frame() && feed.stale());
      at('[data-lost]').hidden = !off || performance.now() < 4000;
      if (seconds % 100 === 0) draw(); // (Just finished ends, a moment passes)
    }, 100);
    go(fromHash(), false);
    if (api.startPage!() === 'director') {
      go('director');
      api.pairing!().then((ok: boolean) => {
        draw();
        const err = view.querySelector('.lp-err');
        if (!ok && err) err.textContent = api.pairError!();
      });
    }
  }

  const pub = { mount, news, ahead, capsOf, DRAW, login, title, subtitle };
  root.LivePhones = pub;
  if (node) module!.exports = pub;
  return pub;
})(typeof window !== 'undefined' ? window : globalThis);
declare var LivePhones: typeof LivePhonesLib;
