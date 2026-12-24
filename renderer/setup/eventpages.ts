// The pages of a rally before and beside the driving (SlotForge Rally): the list of rallies, the dashboard with what blocks the start, entries, check-in and
// scrutineering, groups and rotation, parc fermé. Only HTML from the scene of the hall (HallRun.scene) and the lines of eventcheck.ts; the presses are
// handled in eventui.ts.
const EventPagesLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const Ev: typeof RallyEventLib = node ? require!('../rally/event.js') : root.RallyEvent;
  const Rot: typeof RallyRotationLib = node ? require!('../rally/rotation.js') : root.RallyRotation;
  const Rules: typeof RallyRulebookLib = node ? require!('../rally/rulebook.js') : root.RallyRulebook;
  const Units: typeof RallyUnitsLib = node ? require!('../rally/units.js') : root.RallyUnits;
  const T: typeof HallTextLib = node ? require!('../hall/halltext.js') : root.HallText;
  const C: typeof EventCheckLib = node ? require!('./eventcheck.js') : root.EventCheck;
  const K: typeof SetupKitLib = node ? require!('./setupkit.js') : root.SetupKit;
  const { esc, ico, btn } = K,
    { plural } = T;
  type Entry = SF.RallyEntry;
  type Line = ReturnType<typeof C.lines>[number];
  interface Data {
    sc: SF.HallScene;
    lines: readonly Line[];
    plan: ReturnType<typeof C.plan>;
    hardware: readonly SF.StageHardware[];
    /** now, of the clock of the hall */
    wall: number;
    /** beside the event: its series, its rulebook, its venue */
    series: string;
    book: string;
    venue: string;
    /** a rally that is open in Hall Control */
    inHall: boolean;
    /** how many of the championship's list can still be entered (null: no championship, or no list) */
    season?: number | null;
    /** why nothing can be changed ('' : it can) */
    locked: string;
    undo?: string;
    /** when each car was checked in, by entry (from the audit trail) */
    since?: Record<string, number>;
    /** what a class asks that is not filled in on the car, by entry */
    ask?: Record<string, string>;
  }
  interface View {
    find: string;
    only: string;
    rotation: 'slot' | 'group';
    slot: number;
    group: string;
  }
  const started = (e: Pick<SF.RallyEvent, 'state'>) => ['running', 'provisional', 'final'].includes(e.state);
  const STATE: Record<SF.RallyEventState, string> = {
    setup: 'Being prepared',
    checkin: 'Check-in',
    running: 'Running',
    provisional: 'Provisional',
    final: 'Final'
  };
  const chip = (id: string, label: string, n: number, now: string, dot = '') => `<button type="button" class="ru-chip" data-do="only" data-id="${esc(id)}" aria-pressed="${id === now}">${dot ? `<i class="ru-d ru-${dot}"></i>` : ''}${esc(label)} <span class="rq-num">${n}</span></button>`; // prettier-ignore
  const search = (v: Pick<View, 'find'>, hold = 'Car number or driver') => `<label class="rq-find">${ico('search', 14)}<input type="search" data-find placeholder="${hold}" aria-label="${hold}" value="${esc(v.find)}"></label>`; // prettier-ignore
  const who = (e: Entry) =>
    `${esc(T.nameOf(e))}${e.tags.includes('junior') ? ' <span class="rq-jr">JR</span>' : ''}${e.tags
      .filter(t => t !== 'junior')
      .map(t => ` <span class="rq-tag">${esc(t)}</span>`)
      .join('')}`;
  const cls = (d: Pick<Data, 'sc'>, id: string) => {
    const c = d.sc.event.classes.find(x => x.id === id);
    const m = root.RallyArt ? root.RallyArt.mark({ id: c?.id }) : '';
    return c ? `<span class="rq-cls${m ? ' ra-on' : ''}" style="--kc:${esc(/^#[0-9a-f]{3,8}$/i.test(c.colour || '') ? c.colour : '#8c939c')}">${m}${esc(c.name)}</span>` : '<span class="rq-red">No class</span>'; // prettier-ignore
  };
  const grp = (g: string | null) => (g ? `<span class="rq-grp">${esc(g)}</span>` : '<span class="rq-dim">–</span>');
  const has = (e: Entry, find: string) => {
    const f = find.trim().toLowerCase();
    return !f || (/^\d+$/.test(f) ? String(e.no) === f : `${T.nameOf(e)} ${e.carName || ''} ${e.club || ''}`.toLowerCase().includes(f));
  };
  const shares = (entries: readonly Entry[]) => {
    const n = new Map<string, Entry[]>();
    for (const e of entries.filter(x => x.checkIn !== 'wd')) n.set(e.carId, [...(n.get(e.carId) || []), e]);
    return (e: Entry) => (n.get(e.carId) || []).filter(x => x.driverId !== e.driverId);
  };
  const lockedNote = (d: Data) => (d.locked ? `<p class="ru-warn">${ico('lock', 15)}${esc(d.locked)}</p>` : '');

  // ---- the list ----
  interface Card {
    id: string;
    name: string;
    date: string;
    state: SF.RallyEventState;
    today: boolean;
    series: string;
    venue: string;
    stages: { stage: number; name: string; colour?: string }[];
    cars: number;
    drivers: number;
    runs: number;
    leader: string;
    /** the rally of the hall that is open */
    open: boolean;
  }
  function list(cards: readonly Card[], v: { find: string; only: string }, season: string): string {
    const f = v.find.trim().toLowerCase(),
      shown = cards.filter(c => (v.only !== 'season' || c.date.startsWith(season)) && (!f || `${c.name} ${c.venue} ${c.series}`.toLowerCase().includes(f))); // prettier-ignore
    const card = (c: Card) => {
      const over = c.state === 'provisional' || c.state === 'final',
        [day, month] = c.date ? [String(Number(c.date.slice(8, 10))), new Date(c.date + 'T12:00:00').toLocaleDateString('en-GB', { month: 'short' })] : ['–', '']; // prettier-ignore
      return `<article class="ru-ev" data-event="${esc(c.id)}"><div class="ru-date"><b>${esc(day)}</b><span>${esc(month)}</span></div><div class="ru-evb"><header><div><span class="rq-eye">${esc([c.today ? 'Today' : T.day(c.date, true), c.series].filter(Boolean).join(' · '))}</span><h3>${esc(c.name)}</h3></div><span class="ru-badge ru-s-${c.state}">${esc(STATE[c.state])}</span></header><div class="ru-stripes">${c.stages.map(s => `<i style="background:${esc(T.colourOf(s))}" title="${esc(`Stage ${s.stage} ${s.name}`)}"></i>`).join('')}</div><p class="ru-nums"><span><b>${c.stages.length}</b> ${c.stages.length === 1 ? 'stage' : 'stages'}</span><span><b>${c.drivers}</b> ${c.drivers === 1 ? 'driver' : 'drivers'}</span><span><b>${c.cars}</b> ${c.cars === 1 ? 'car' : 'cars'}</span>${c.leader ? `<span>First: <b>${esc(c.leader)}</b></span>` : c.venue ? `<span>${esc(c.venue)}</span>` : ''}</p><footer>${btn('event', 'Open', { id: c.id })}${c.open ? btn('hall', 'To the stages', { cls: 'sm ghost' }) : ''}${over || c.runs ? btn('results', 'Results', { id: c.id, cls: 'sm ghost' }) : ''}${K.menu(`More for ${c.name}`, [btn('copy-event', 'New rally from this one…', { id: c.id, cls: 'sm ghost' }), btn('basics-of', 'Name, date and notes…', { id: c.id, cls: 'sm ghost' }), btn('delete-event', 'Delete…', { id: c.id, cls: 'sm ghost ru-del', off: c.open ? 'Close it in Hall Control first' : false })])}</footer></div></article>`; // prettier-ignore
    };
    return `${K.head('Events', 'rallies')}${K.note('flag', 'A rally is one event: its stages, its entries, its groups and its rules.', 'Make it here, check everybody in, and start it. While it runs you work in Hall Control; the results stay with it.')}<div class="ru-bar">${btn('new-event', 'New rally', { cls: 'primary', icon: 'plus' })}${btn('from-event', 'From a previous event…', { cls: '', off: cards.length ? false : 'There is no rally yet' })}<span class="rq-r">${chip('', 'All', cards.length, v.only)}${chip('season', 'This year', cards.filter(c => c.date.startsWith(season)).length, v.only)}${search(v, 'Search rallies')}</span></div>${shown.length ? `<div class="ru-evs">${shown.map(card).join('')}</div>` : cards.length ? K.empty('search', 'No rally found', 'Try another word, or look at all rallies.') : K.empty('flag', 'No rally yet', 'New rally asks for a name, the stages, the entries and the groups, one step at a time.')}`; // prettier-ignore
  }

  // ---- the dashboard ----
  const ICON = { block: 'alert', look: 'info', ok: 'check' };
  const lineHtml = (l: Line) => `<div class="rq-ck ru-l-${l.level}" data-line="${esc(l.id)}"><span class="rq-dot rq-${l.level}">${ico(ICON[l.level], 15)}</span><div><b>${esc(l.title)}</b><small>${esc(l.text)}</small></div><div class="rq-ckr">${l.fix ? btn(l.fix.act, l.fix.label, { id: l.fix.id }) : ''}</div></div>`; // prettier-ignore
  function stageTiles(d: Data): string {
    const e = d.sc.event;
    return `<div class="ru-stages">${e.stages
      .map(s => {
        const h = d.hardware.find(x => x.stage.stage === s.stage),
          first = d.plan.groups.find(g => g.first === s.stage),
          byKey = !!h?.source && h.level === 'bad' && h.keyNow && !!h.key,
          bad = h && (h.level !== 'ok' || !h.source),
          timing = !h ? '' : !h.source ? 'Typed by hand' : byKey ? `Timed by key ${h.key}` : h.level === 'ok' ? (h.source.tested ? `Tested ${T.hm(h.source.tested)}` : 'Timed') : h.issues[0]?.text || 'Look at the timing'; // prettier-ignore
        // (no picture at all: no row for them; one stage has one: the others show their drawing)
        const pics = !!root.RallyArt && !!root.LibraryLook && e.stages.some(x => root.RallyArt.stage(x.id));
        return `<div class="ru-st" style="--sc:${esc(T.colourOf(s))}">${pics ? `<i class="ru-stpic">${root.LibraryLook.stagePicture(s, T.colourOf(s))}</i>` : ''}<b>${T.tile(s, 'sm')}${esc(s.name)}</b><small>${esc(T.stageText(d.sc.cfgOf(s.stage)))}</small><small><span class="${bad ? (h!.level === 'bad' && !byKey ? 'rq-red' : 'ru-amb') : 'ru-okc'}">${esc(timing)}</span>${first ? ` · first: group ${esc(first.id)}` : ''}</small></div>`; // prettier-ignore
      })
      .join('')}</div>`;
  }
  function dashboard(d: Data): string {
    const e = d.sc.event,
      n = C.counts(e),
      stop = C.blocked(d.lines),
      look = d.lines.filter(l => l.level === 'look'),
      on = started(e),
      p = d.plan;
    const when = [T.day(e.date, true), e.startWall !== null ? `${T.hm(e.startWall)}${p.endWall ? `–${T.hm(p.endWall)}` : ''}` : 'no start time', d.venue].filter(Boolean).join(' · '); // prettier-ignore
    const button = on
      ? e.state === 'running'
        ? btn('hall-open', d.inHall ? 'To the stages' : 'Open Hall Control', { cls: 'primary ru-go', off: d.locked || false })
        : btn('results', 'Results', { id: e.id, cls: 'primary ru-go' })
      : d.inHall
        ? btn('hall-open', 'To the stages', { cls: 'primary ru-go' })
      : `${btn('start', 'Start the rally', { cls: 'primary ru-go', off: d.locked || (stop.length ? `${plural(stop.length, 'thing')} to fix first` : false) })}<small class="${stop.length ? 'rq-red' : 'rq-dim'}">${stop.length ? `${plural(stop.length, 'thing')} to fix first` : 'Everything is ready'}</small>`; // prettier-ignore
    const hero = `<section class="ru-hero"><div><span class="rq-eye">Rally event · ${esc(when)}</span><h1>${esc(e.name)} <button type="button" class="ru-help" data-hlp-open="rallies" aria-label="Help: ${esc(e.name)}" title="Help">?</button></h1><p class="ru-nums"><span><b>${n.drivers}</b> ${n.drivers === 1 ? 'driver' : 'drivers'}</span><span><b>${n.all}</b> ${n.all === 1 ? 'car' : 'cars'}</span><span><b>${e.stages.length}</b> ${e.stages.length === 1 ? 'stage' : 'stages'}</span>${e.groups.length ? `<span><b>${e.groups.length}</b> ${e.groups.length === 1 ? 'group' : 'groups'}</span>` : ''}<span>Rulebook <b>${esc(d.book)}</b></span>${d.series ? `<span>${esc(d.series)}</span>` : ''}</p></div><div class="ru-start">${button}</div>${stageTiles(d)}<div class="ru-change">${on ? '' : `${btn('basics', 'Name, date and rulebook…', { cls: 'sm ghost', off: d.locked || false })}${btn('stages', 'Stages…', { cls: 'sm ghost', off: d.locked || false })}${btn('classes', 'Classes…', { cls: 'sm ghost', off: d.locked || false })}`}${btn('rules', 'Rules of this rally…', { cls: 'sm ghost', off: d.locked || (e.state === 'final' ? 'The result is final. Unlock it first.' : false) })}</div></section>`; // prettier-ignore
    return hero + lockedNote(d) + (on ? running(d) : `<div class="rq-box"><header><b>${d.inHall ? 'Before the first car' : 'What still blocks the start'}</b><small>${d.inHall ? 'The rally is open in Hall Control' : 'Red first, then amber'}</small><span class="rq-r">${stop.length ? `<span class="ru-badge ru-s-block">${stop.length} to fix</span>` : ''}${look.length ? `<span class="ru-badge ru-s-look">${look.length} to know</span>` : ''}</span></header>${d.lines.map(lineHtml).join('')}</div>${planBox(d)}`); // prettier-ignore
  }
  function planBox(d: Data): string {
    const e = d.sc.event,
      p = d.plan;
    if (!e.groups.length) return '';
    return `<div class="rq-box"><header><b>The plan</b><span class="rq-r">${btn('page', 'Groups & rotation', { id: 'groups', cls: 'sm ghost' })}</span></header>${p.slots.length ? `<ol class="ru-time" style="--n:${p.slots.length}">${p.slots.map(s => `<li><i></i><span>${s.known ? T.hm(s.startWall) : `Slot ${s.slot}`}</span></li>`).join('')}</ol>` : ''}<div class="rq-scroll"><table class="rq-t"><thead><tr><th>Group</th><th>Drivers</th><th class="rq-n">Cars</th><th>Starts on</th></tr></thead><tbody>${e.groups.map(g => { const x = p.groups.find(y => y.id === g.id)!, s = e.stages.find(y => y.stage === x.first); return `<tr><td>${grp(g.id)}</td><td class="ru-wrap">${esc(g.driverIds.map(id => T.nameOf(e.entries.find(y => y.driverId === id)).split(' ')[0]).join(', '))}</td><td class="rq-n">${x.cars}</td><td>${s ? `${T.tile(s, 'sm')} ${esc(s.name)}` : p.slots.length ? '<span class="rq-dim">Waits a slot</span>' : '–'}</td></tr>`; }).join('')}</tbody></table></div>${p.endWall ? `<footer>The last slot ends at about ${T.hm(p.endWall)}.</footer>` : ''}</div>`; // prettier-ignore
  }
  function running(d: Data): string {
    const e = d.sc.event,
      v = d.sc.view,
      know = d.lines.filter(l => l.level !== 'ok' && !['other', 'resume', 'time'].includes(l.id)),
      top = d.sc.standings.rows.filter(r => !r.block).slice(0, 6);
    return `<div class="rq-two"><div class="rq-box"><header><b>Standings</b><small>${plural(v.runsDone, 'run')} done · ${v.runsLeft} to go${e.state === 'running' && e.rotation ? ` · slot ${v.slot} of ${e.rotation.slots}` : ''}</small><span class="rq-r">${btn('results', 'All standings', { id: e.id, cls: 'sm ghost' })}</span></header><div class="rq-scroll"><table class="rq-t"><thead><tr><th>Pos</th><th>Car · driver</th><th class="rq-n">Stages</th><th class="rq-n">Total</th></tr></thead><tbody>${top.map(r => { const x = d.sc.entry(r.entryId)!; return `<tr class="rq-p${r.pos}"><td class="rq-pos">${esc(r.label || '–')}</td><td><div class="rq-who"><span class="rq-no">${x.no}</span><div><b>${who(x)}</b><small>${esc(x.carName || '')}</small></div></div></td><td class="rq-n">${r.done}</td><td class="rq-n">${FirstStage.total(r.totalUs, us => esc(Units.fmtTotal(us, d.sc.cfg.timing)))}</td></tr>`; }).join('') || '<tr><td colspan="4" class="rq-dim">No times yet</td></tr>'}</tbody></table></div>${top.length && FirstStage.ofScene(d.sc) ? `<footer>${FirstStage.eventWords(e)}.</footer>` : ''}</div><div class="rq-box"><header><b>Good to know</b></header>${know.length ? know.map(l => lineHtml({ ...l, level: l.level === 'block' ? 'block' : 'look' })).join('') : `<div class="rq-ck"><span class="rq-dot rq-ok">${ico('check', 15)}</span><div><b>Nothing needs you here</b><small>Everything about the runs is in Hall Control.</small></div></div>`}</div></div>`; // prettier-ignore
  }

  // ---- entries ----
  const CHECK: Record<SF.RallyCheckIn, [string, string]> = { in: ['Checked in', 'ok'], notYet: ['Not yet', 'amb'], dns: ['No-show', 'red'], wd: ['Withdrawn', 'dim'] }; // prettier-ignore
  const checkText = (e: Entry) => `<span class="${{ ok: 'ru-okc', amb: 'ru-amb', red: 'rq-red', dim: 'rq-dim' }[CHECK[e.checkIn][1]]}">${CHECK[e.checkIn][0]}</span>`; // prettier-ignore
  const scrutPill = (d: Data, e: Entry) => {
    const s = Ev.scrutState(e);
    if (!d.sc.cfg.control.scrutineering) return '<span class="rq-dim">–</span>';
    return s === 'none' ? '<span class="rq-dim">Not yet</span>' : `<span class="ru-badge ru-s-${s === 'passed' ? 'final' : 'block'}">${s === 'passed' ? 'Passed' : e.letStart ? 'Failed · may start' : 'Failed'}</span>`; // prettier-ignore
  };
  function entries(d: Data, v: View): string {
    const e = d.sc.event,
      cfg = d.sc.cfg,
      share = shares(e.entries),
      by = (id: string) => (x: Entry) => !id || (id === 'junior' ? x.tags.includes('junior') : id.startsWith('tag:') ? x.tags.includes(id.slice(4)) : id === 'over' ? !Ev.checkLimits(e.entries, x, cfg).ok : x.classId === id), // prettier-ignore
      rows = e.entries.filter(x => by(v.only)(x) && has(x, v.find)),
      off = d.locked || (e.state === 'final' ? 'The result is final' : false),
      live = started(e),
      juniors = e.entries.filter(by('junior')).length;
    const note = (x: Entry) =>
      [
        x.late ? `Late entry${x.late.missed.length ? `: missed stage ${x.late.missed.join(', ')}` : ''}${x.late.later?.length ? `, runs stage ${x.late.later.join(', ')} later` : ''}` : '',
        share(x).length ? `Shares the car with ${share(x).map(T.nameOf).join(', ')}` : '',
        x.checkIn === 'wd' || Ev.checkLimits(e.entries, x, cfg).ok ? '' : 'Over the entry limit',
        x.rtr ? 'Ready-to-run' : ''
      ].filter(Boolean).join(' · '); // prettier-ignore
    return `${K.head('Entries', 'entries', '', `${plural(new Set(e.entries.map(x => x.driverId)).size, 'driver')} · ${plural(e.entries.length, 'car')}`)}${K.note('users', 'An entry is a driver with a car, in one class.', `A driver can enter more than one car${cfg.entries.perClassPerDriver ? `, ${plural(cfg.entries.perClassPerDriver, 'car')} per class by the rulebook` : ''}. A car can be shared when the rulebook allows it.`)}${lockedNote(d)}<div class="ru-bar">${btn(live ? 'late' : 'add-entry', live ? 'Add a late entry' : 'Add entry', { cls: 'primary', icon: 'plus', off })}${live ? '' : `${btn('import-entries', 'Import entries…', { cls: '', off })}${typeof d.season === 'number' ? btn('season-entries', d.season ? `From the championship (${d.season})` : 'From the championship', { cls: '', off: off || (d.season ? false : 'Everybody on its list who has a car there is entered.') }) : ''}${btn('copy-entries', 'Copy from another rally…', { cls: '', off })}`}<span class="rq-r">${search(v)}</span></div><div class="ru-chips2">${chip('', 'All', e.entries.length, v.only)}${e.classes.map(c => chip(c.id, c.name, e.entries.filter(by(c.id)).length, v.only)).join('')}${juniors ? chip('junior', 'Junior', juniors, v.only) : ''}${[...new Set(e.entries.flatMap(x => x.tags))].filter(t => t !== 'junior').sort().map(t => chip('tag:' + t, t, e.entries.filter(by('tag:' + t)).length, v.only)).join('')}</div>${rows.length ? `<div class="rq-box"><div class="rq-scroll"><table class="rq-t"><thead><tr><th>No.</th><th>Driver</th><th>Car</th><th>Class</th><th>Group</th><th>Check-in</th><th>Scrutineering</th><th>Notes</th><th></th></tr></thead><tbody>${rows.map(x => `<tr${x.checkIn === 'wd' ? ' class="rq-part"' : ''} data-entry="${esc(x.entryId)}"><td><span class="rq-no">${x.no}</span></td><td class="rq-strong">${who(x)}${x.club ? `<small class="ru-under">${esc(x.club)}</small>` : ''}</td><td>${esc(x.carName || '')}</td><td>${cls(d, x.classId)}</td><td>${grp(x.groupId)}</td><td>${checkText(x)}</td><td>${scrutPill(d, x)}</td><td class="ru-wrap rq-dim">${esc(note(x))}</td><td>${off ? '' : K.menu(`More for car ${x.no}`, [live ? '' : btn('edit-entry', 'Change…', { id: x.entryId, cls: 'sm ghost' }), x.checkIn === 'wd' ? btn('check-in', 'Back in the rally', { id: x.entryId, cls: 'sm ghost' }) : btn('withdraw', 'Withdraw…', { id: x.entryId, cls: 'sm ghost' }), live && e.state === 'running' ? btn('again', 'Enter again…', { id: x.entryId, cls: 'sm ghost' }) : '', live ? '' : btn('remove-entry', 'Take it out', { id: x.entryId, cls: 'sm ghost ru-del' })].filter(Boolean))}</td></tr>`).join('')}</tbody></table></div></div>` : e.entries.length ? K.empty('search', 'No entry found', 'Try another number, name or class.') : K.empty('users', 'No entries yet', 'Add the drivers one by one, or bring them in from a file or another rally.')}`; // prettier-ignore
  }

  // ---- check-in and scrutineering ----
  const short = (label: string) => (label.length > 16 ? label.slice(0, 15).trimEnd() + '…' : label);
  function checkin(d: Data, v: View): string {
    const e = d.sc.event,
      cfg = d.sc.cfg,
      on = cfg.control.scrutineering,
      items = on ? cfg.control.checklist.filter(x => x.on) : [],
      n = C.counts(e),
      off = d.locked || (e.state === 'final' ? 'The result is final' : false),
      fee = cfg.entries.fee,
      by = (x: Entry) =>
        !v.only ||
        (v.only === 'unpaid' ? !x.paid : v.only === 'passed' || v.only === 'failed' ? Ev.scrutState(x) === v.only : x.checkIn === 'notYet'),
      list = e.entries.filter(x => x.checkIn !== 'wd'),
      rows = list.filter(x => by(x) && has(x, v.find));
    const cell = (x: Entry, i: SF.RallyCheckItem) => {
      const last = x.scrut[x.scrut.length - 1]?.items.find(y => y.id === i.id);
      if (!last) return '<td class="rq-dim">–</td>';
      if (last.value !== undefined) {
        const m = /[\d.]+(?= \w+$|$)/.exec(C.limitText(e, x, i.field));
        return `<td class="rq-num${last.pass ? '' : ' rq-red'}" title="${esc(C.limitText(e, x, i.field))}">${esc(last.value)}${m ? `<small> / ${esc(m[0])}</small>` : ''}</td>`; // prettier-ignore
      }
      return `<td><span class="ru-tick${last.pass ? '' : ' ru-no'}" role="img" aria-label="${last.pass ? 'Pass' : 'Fail'}">${last.pass ? ico('check', 13) : '×'}</span></td>`; // prettier-ignore
    };
    const row = (x: Entry) => {
      const s = Ev.scrutState(x),
        bad = on && s === 'failed',
        inn = x.checkIn === 'in';
      return `<tr class="${bad ? 'ru-bad' : ''}" data-entry="${esc(x.entryId)}"><td><span class="rq-no">${x.no}</span></td><td><b class="rq-strong">${esc(x.carName || '')}</b><small class="ru-under">${who(x)}</small>${bad ? `<small class="ru-under rq-red">${esc(C.whyFailed(e, x, cfg))}${x.letStart ? ` The Director lets it start: ${esc(x.letStart.reason)}` : ''}</small>` : ''}${on && s === 'none' && d.ask?.[x.entryId] ? `<small class="ru-under ru-amb">${esc(d.ask[x.entryId])}: look at it</small>` : ''}</td><td>${inn ? (d.since?.[x.entryId] ? `<span class="ru-okc rq-num">${ico('check', 13)} ${T.hm(d.since[x.entryId])}</span>` : checkText(x)) : `${btn('check-in', 'Check in', { id: x.entryId, off })}`}${x.checkIn === 'dns' ? ` ${checkText(x)}` : ''}</td>${fee ? `<td>${x.paid ? `<span class="ru-okc">${ico('check', 13)} Paid</span>` : btn('paid', 'Mark as paid', { id: x.entryId, cls: 'sm', off, title: `The entry fee of car ${x.no} is paid` })}</td>` : ''}${on ? `<td>${cls(d, x.classId)}</td>${items.map(i => cell(x, i)).join('')}<td>${scrutPill(d, x)}</td>` : ''}<td class="ru-acts">${on && inn ? btn('car', s === 'failed' ? 'Check again' : s === 'none' ? 'Check the car' : 'See', { id: x.entryId, cls: s === 'passed' ? 'sm ghost' : 'sm', off }) : ''}${off ? '' : K.menu(`More for car ${x.no}`, [bad && !x.letStart && inn && cfg.control.failedCar === 'blocked' ? btn('let-start', 'Let it start (Director)…', { id: x.entryId, cls: 'sm ghost' }) : '', inn ? btn('not-in', 'Not here yet', { id: x.entryId, cls: 'sm ghost' }) : '', fee && x.paid ? btn('paid', 'Fee is not paid', { id: x.entryId, cls: 'sm ghost' }) : '', x.checkIn !== 'dns' ? btn('no-show', 'No-show (DNS)', { id: x.entryId, cls: 'sm ghost' }) : ''].filter(Boolean))}</td></tr>`; // prettier-ignore
    };
    const right = on ? `<span class="rq-inline">A failed car is</span>${K.seg('failedCar', [['blocked', 'Blocked'], ['flagged', 'Flagged only']], cfg.control.failedCar, 'A failed car is', !!off)}` : ''; // prettier-ignore
    return `${K.head('Check-in & scrutineering', 'entries', right)}${K.note('check', on ? 'Check each car in, then run the scrutineering checklist on it before it may start.' : 'Check each car in when its driver is there.', on ? 'What is checked comes from the rulebook, the limits from the class. A second check after a repair keeps the first one.' : 'A car that is not checked in cannot be called to a stage. Scrutineering is off for this rally.')}${lockedNote(d)}<div class="ru-bar">${chip('', 'All', list.length, v.only)}${on ? chip('passed', 'Passed', n.passed, v.only, 'ok') + chip('failed', 'Failed', n.failed, v.only, 'red') : ''}${chip('notYet', 'Not checked in', n.notYet, v.only, 'amb')}${fee ? chip('unpaid', 'Fee not paid', list.filter(x => !x.paid).length, v.only, 'amb') : ''}<span class="rq-r">${n.notYet ? btn('all-in', `Check in all ${n.notYet}`, { off, cls: '' }) : ''}${on ? btn('print-check', 'Print check sheets', { cls: '' }) : btn('scrut-on', 'Switch scrutineering on', { off, cls: '' })}${search(v)}</span></div>${rows.length ? `<div class="rq-box"><div class="rq-scroll"><table class="rq-t"><thead><tr><th>No.</th><th>Car · driver</th><th>Check-in</th>${fee ? '<th>Fee</th>' : ''}${on ? `<th>Class</th>${items.map(i => `<th title="${esc(i.label)}">${esc(short(i.label))}</th>`).join('')}<th>Result</th>` : ''}<th></th></tr></thead><tbody>${rows.map(row).join('')}</tbody></table></div></div>` : list.length ? K.empty('search', 'No car here', 'Choose All to see every car.') : K.empty('users', 'No entries yet', 'Add the entries first.', btn('page', 'Entries', { id: 'entries' }))}`; // prettier-ignore
  }

  // ---- groups and rotation ----
  const fieldOf = (path: string) => Rules.field(path)!.options as [string, string][];
  function groups(d: Data, v: View): string {
    const e = d.sc.event,
      cfg = d.sc.cfg,
      g = cfg.groups,
      p = d.plan,
      on = started(e),
      off = d.locked || (e.state === 'final' ? 'The result is final' : false),
      fixed = !!off || on,
      free = Rot.driversOf(C.asIn(e.entries)),
      inGroup = new Set(e.groups.flatMap(x => x.driverIds)),
      loose = free.filter(x => !inGroup.has(x.driverId)),
      share = shares(e.entries);
    const driver = (id: string, at: string | null) => {
      const mine = e.entries.filter(x => x.driverId === id && x.checkIn !== 'wd' && (!at || !x.groupId || x.groupId === at)),
        x = mine[0] || e.entries.find(y => y.driverId === id);
      if (!x) return '';
      const link = mine.some(y => share(y).length);
      return `<li class="ru-dr" data-driver="${esc(id)}"${fixed ? '' : ' draggable="true"'}>${fixed ? '' : '<span class="ru-grip" aria-hidden="true">⠿</span>'}<span class="ru-dn">${who(x)}${link ? ` <span class="ru-link" title="Shares a car">${'∞'}</span>` : ''}</span><span class="ru-nos">${mine.map(y => `<span class="rq-num">${y.no}</span>`).join('')}</span>${fixed ? '' : `<select data-move="${esc(id)}" aria-label="Move ${esc(T.nameOf(x))} to a group"><option value="">⋯</option>${e.groups.filter(y => y.id !== at).map(y => `<option value="${esc(y.id)}">Move to group ${esc(y.id)}</option>`).join('')}</select>`}</li>`; // prettier-ignore
    };
    const cards = e.groups.map(x => {
      const y = p.groups.find(z => z.id === x.id)!,
        s = e.stages.find(z => z.stage === y.first),
        over = p.load.filter(l => l.group === x.id && l.over);
      return `<section class="ru-group" data-group="${esc(x.id)}"><header>${grp(x.id)}<b>Group ${esc(x.id)}</b><small>${plural(y.drivers, 'driver')} · ${plural(y.cars, 'car')}</small></header><ul>${x.driverIds.map(id => driver(id, x.id)).join('')}</ul><p class="ru-drop">Drop here</p><footer>${over.length ? `<span class="ru-amb">Needs ${Math.ceil(over[0].needMin)} of ${over[0].slotMin} minutes</span>` : s ? `Starts on ${esc(s.name)}${p.slots[0]?.known ? ` at ${T.hm(p.slots[0].startWall)}` : ''}` : p.slots.length ? 'Waits in the first slot' : 'Any free stage'}</footer></section>`; // prettier-ignore
    });
    const sec = g.perCarSec,
      load = p.busiest ? `The busiest slot needs about ${Math.ceil(p.busiest.needMin)} of ${p.busiest.slotMin} minutes (≈ ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')} a car).` : ''; // prettier-ignore
    const make = `<div class="ss-sheet">${K.row('Make groups', 'Balanced spreads the cars evenly; By class keeps a class together.', `${K.seg('groups.make', fieldOf('groups.make'), g.make, 'Make groups', fixed)}${btn('make', e.groups.length ? 'Make again' : 'Make the groups', { icon: 'rotation', off: off || (on ? 'The rally has started' : !free.length ? 'There are no entries' : false) })}`)}${K.row('Drivers per group', `${plural(free.length, 'driver')} in groups of ${g.size} gives ${plural(Rot.groupCount(free.length, g.size), 'group')}.`, K.step('groups.size', g.size, { label: 'Drivers per group', min: Rules.field('groups.size')!.min, max: Rules.field('groups.size')!.max, off: fixed }))}${K.row('Keep together', 'Drivers who share a car always are; add others who want to be in one group.', `${e.keepTogether.map(x => `<span class="ru-badge">${esc(x.map(id => T.nameOf(e.entries.find(y => y.driverId === id))).join(' + '))}</span>`).join('')}${btn('pairs', 'Edit…', { off: fixed })}`)}</div>`; // prettier-ignore
    const top = `${K.head('Groups & rotation', 'groups', `${d.undo ? btn('undo', `Undo: ${d.undo}`, { icon: 'undo' }) : ''}${btn('print-groups', 'Print…', { icon: 'pdf', cls: 'sm ghost', off: e.groups.length ? false : 'There are no groups yet' })}`)}${K.note('rotation', 'A group is a few drivers who go round the stages together, one stage per time slot.', 'Drag a driver to another group, or use the ⋯ beside the name. Drag a group in the rotation to swap it with another one.')}${lockedNote(d)}`; // prettier-ignore
    const mode = `<h3 class="ru-h2">Rotation<span class="rq-r">${K.seg('view.rotation', [['slot', 'By slot'], ['group', 'By group']], v.rotation, 'Show the rotation')}</span></h3><div class="ss-sheet">${K.row('Rotation', { golf: 'Golf: every group on another stage, one stage on each slot.', fixed: 'Fixed order: every group starts at the first stage, one slot after the other.', free: 'Free running: any free stage, any time.', none: 'No groups: one run order per stage.' }[g.mode], K.seg('groups.mode', fieldOf('groups.mode'), g.mode, 'Rotation', fixed))}${g.mode === 'golf' || g.mode === 'fixed' ? K.row('Time per slot', 'Plus a changeover; a stage can have its own length.', `${K.step('groups.slotMin', g.slotMin, { label: 'Minutes per slot', min: Rules.field('groups.slotMin')!.min, max: Rules.field('groups.slotMin')!.max, unit: 'min', off: !!off })}${K.step('groups.changeoverMin', g.changeoverMin, { label: 'Minutes changeover', min: Rules.field('groups.changeoverMin')!.min, max: Rules.field('groups.changeoverMin')!.max, unit: 'min changeover', off: !!off })}`) : ''}${(g.mode === 'golf' || g.mode === 'fixed') && e.rotation ? K.row('Breaks', 'Dinner, or a pause for the timing: everything after it moves.', `${breaksText(e.breaks)}${btn('breaks', e.breaks.length ? 'Edit…' : 'Add a break…', { off })}`) : ''}</div>`; // prettier-ignore
    const looseBox = loose.length && e.groups.length ? `<section class="ru-group ru-loose" data-group=""><header><b>No group yet</b><small>${plural(loose.length, 'driver')}</small></header><ul>${loose.map(x => driver(x.driverId, null)).join('')}</ul></section>` : ''; // prettier-ignore
    const body = g.mode === 'none' ? K.empty('rotation', 'No groups tonight', 'Every stage has one run order with all cars.') : e.groups.length ? `<div class="ru-groups">${looseBox}${cards.join('')}</div><p class="ru-say">Cars per group ${p.groups.map(x => x.cars).join(' · ')}. ${esc(load)}</p>` : K.empty('users', 'No groups yet', free.length ? 'Choose how they are made and press Make the groups.' : 'Add the entries first.', free.length ? '' : btn('page', 'Entries', { id: 'entries' })); // prettier-ignore
    return top + (g.mode === 'none' ? '' : make) + body + mode + (e.rotation && e.groups.length ? grid(d, v, !!off) : '') + orders(d, v, !!off); // prettier-ignore
  }
  const breaksText = (l: readonly SF.RallyBreak[]) => l.map(b => `<span class="ru-badge">${esc(b.name || 'Break')} · ${b.min} min after slot ${b.afterSlot}</span>`).join(''); // prettier-ignore
  // where a slot stands: done, now, or still to come (only that can be changed)
  const slotState = (e: SF.RallyEvent, slot: number) => (!started(e) ? 'next' : slot < e.slot || e.state !== 'running' ? 'done' : slot === e.slot ? 'now' : 'next'); // prettier-ignore
  function grid(d: Data, v: View, off: boolean): string {
    const e = d.sc.event,
      rot = e.rotation!,
      issues = Rot.validate(rot),
      cars = (id: string) => d.plan.groups.find(g => g.id === id)?.cars || 0,
      ran = (id: string, stage: number) => {
        const mine = new Set(e.entries.filter(x => x.groupId === id).map(x => x.entryId));
        return d.sc.results.filter(r => r.stage === stage && r.status && mine.has(r.entryId)).length;
      },
      bad = (slot: number, group: string) => issues.some(i => i.level === 'block' && i.slot === slot && (!i.group || i.group === group)),
      time = (slot: number) => {
        const t = d.plan.slots[slot - 1],
          s = slotState(e, slot);
        return `<th scope="row" class="ru-sl-${s}"><b class="rq-num">${t?.known ? T.hm(t.startWall) : `Slot ${slot}`}</b><small>${s === 'done' ? 'done' : s === 'now' ? 'now' : t?.known ? `to ${T.hm(t.endWall)}` : ''}</small></th>`; // prettier-ignore
      };
    const cell = (slot: number, group: string, stage: number) => {
      const s = slotState(e, slot),
        l = d.plan.load.find(x => x.slot === slot && x.group === group),
        drag = !off && s === 'next';
      return `<div class="ru-cell ru-c-${s}${l?.over && s === 'next' ? ' ru-late' : ''}${bad(slot, group) ? ' ru-wrong' : ''}" data-cell="${slot}|${esc(group)}"${drag ? ' draggable="true"' : ''}>${grp(group)}<span>Group ${esc(group)}<small>${s === 'next' ? `${plural(cars(group), 'car')}${l?.over ? ` · needs ${Math.ceil(l.needMin)} min` : ''}` : `${ran(group, stage)} of ${cars(group)} run`}</small></span></div>`; // prettier-ignore
    };
    const slots = Array.from({ length: rot.slots }, (_, i) => i + 1);
    const pause = (n: number) => {
      const b = n < rot.slots ? Rot.breakAfter(e, n) : null;
      return b ? `<tr class="ru-pause"><th scope="row"><b class="rq-num">${esc(C.breakTime(e, n, d.sc.cfg).split(' ')[0])}</b><small>${b.min} min</small></th><td colspan="${e.stages.length}">${esc(b.name || 'Break')}</td></tr>` : ''; // prettier-ignore
    };
    const table =
      v.rotation === 'slot'
        ? `<thead><tr><th>Slot</th>${e.stages.map(s => `<th class="ru-gs" style="--sc:${esc(T.colourOf(s))}">${T.tile(s, 'sm')}<span>${esc(s.name)}<small>${esc(T.stageText(d.sc.cfgOf(s.stage)))}</small></span></th>`).join('')}</tr></thead><tbody>${slots.map(n => `<tr>${time(n)}${e.stages.map(s => { const at = rot.groups.filter(g => Rot.cellOf(rot, n, g) === s.stage); return `<td data-stagecell="${n}|${s.stage}">${at.map(g => cell(n, g, s.stage)).join('') || '<div class="ru-cell ru-free">Free</div>'}</td>`; }).join('')}</tr>${pause(n)}`).join('')}</tbody>` // prettier-ignore
        : `<thead><tr><th>Group</th>${slots.map(n => `<th>${d.plan.slots[n - 1]?.known ? T.hm(d.plan.slots[n - 1].startWall) : `Slot ${n}`}</th>`).join('')}</tr></thead><tbody>${rot.groups.map(g => `<tr><th scope="row">${grp(g)}</th>${slots.map(n => { const s = Rot.cellOf(rot, n, g), can = !off && slotState(e, n) === 'next', x = e.stages.find(y => y.stage === s); return `<td class="${bad(n, g) ? 'ru-wrong' : ''}">${can ? K.pick(`cell|${n}|${g}`, [['', 'Waits'], ...e.stages.map((y): [string, string] => [String(y.stage), `${y.stage} ${y.name}`])], s ?? '', `Group ${g} in slot ${n}`) : x ? `${T.tile(x, 'sm')} ${esc(x.name)}` : '<span class="rq-dim">Waits</span>'}</td>`; }).join('')}</tr>`).join('')}</tbody>`; // prettier-ignore
    return `<div class="rq-box ru-gridbox"><div class="rq-scroll"><table class="ru-grid">${table}</table></div>${issues.length ? `<div class="ru-issues">${issues.map(i => `<p class="${i.level === 'block' ? 'rq-red' : 'ru-amb'}">${esc(i.text)}</p>`).join('')}</div>` : ''}<footer class="ru-legend">${started(e) ? '<span>Grey: done</span><span class="rq-red">Ringed: now</span>' : ''}<span class="ru-amb">Amber: the slot is short</span><span>Dashed: stage free this slot</span><span class="rq-r">${btn('plan', 'Plan it again', { cls: 'sm ghost', off: off || started(e) })}${btn('plan-random', 'Draw it at random', { cls: 'sm ghost', off: off || started(e) })}</span></footer></div>`; // prettier-ignore
  }
  // the run order of one slot, and who goes first where
  function orders(d: Data, v: View, off: boolean): string {
    const e = d.sc.event,
      cfg = d.sc.cfg,
      rot = e.rotation,
      whole = cfg.groups.mode === 'none';
    if (!whole && !rot) return '';
    const list = whole ? '*' : '',
      ev: SF.RallyEvent = started(e)
        ? e
        : { ...e, entries: C.asIn(e.entries).concat(e.entries.filter(x => x.checkIn === 'dns' || x.checkIn === 'wd')) },
      slot = whole ? 1 : Math.min(Math.max(1, v.slot || e.slot || 1), rot!.slots),
      rank = d.sc.standings.rows.map(r => r.entryId),
      at = whole ? e.stages.map(s => ({ s, g: list })) : e.stages.flatMap(s => rot!.groups.filter(g => Rot.cellOf(rot!, slot, g) === s.stage).map(g => ({ s, g }))), // prettier-ignore
      state = whole ? (started(e) ? 'now' : 'next') : slotState(e, slot),
      can = !off && state === 'next';
    const card = ({ s, g }: (typeof at)[number]) => {
      const ids = Rot.orderOf(ev, g, s.stage, slot, cfg, rank),
        hand = !!e.runOrders[Rot.orderKey(s.stage, slot)],
        wrong = new Set(Rot.checkOrder(ids, e.entries).flatMap(i => (i.at !== undefined ? [i.at] : [])));
      return `<section class="ru-order" style="--sc:${esc(T.colourOf(s))}" data-order="${s.stage}|${slot}|${esc(g)}"><header>${T.tile(s, 'sm')}<div><b>${esc(s.name)}</b><small>${hand ? 'Set by hand' : esc(T.stageText(d.sc.cfgOf(s.stage)))}</small></div>${whole ? '' : grp(g)}</header><ol>${ids.map((id, i) => { const x = e.entries.find(y => y.entryId === id)!, r = d.sc.results.find(y => y.entryId === id && y.stage === s.stage && y.status); return `<li data-turn="${esc(id)}"${can ? ' draggable="true"' : ''} class="${wrong.has(i) ? 'ru-late' : ''}"${wrong.has(i) ? ' title="The same driver or the same car twice in a row"' : ''}><small>${i + 1}</small><span class="rq-num">${x.no}</span><span class="ru-dn">${who(x)}</span>${r ? `<span class="rq-num rq-dim">${esc(T.resultText(r, { dp: cfg.timing.dp }))}</span>` : can ? `<span class="ru-ud">${btn('turn', '↑', { id: `${s.stage}|${slot}|${g}|${id}|-1`, cls: 'sm ghost', title: 'Earlier', off: !i })}${btn('turn', '↓', { id: `${s.stage}|${slot}|${g}|${id}|1`, cls: 'sm ghost', title: 'Later', off: i === ids.length - 1 })}</span>` : ''}</li>`; }).join('')}</ol>${wrong.size ? '<p class="ru-amb">A driver or a shared car runs twice in a row.</p>' : ''}${hand && can ? `<footer>${btn('order-reset', 'Back to the rule', { id: `${s.stage}|${slot}`, cls: 'sm ghost' })}</footer>` : ''}</section>`; // prettier-ignore
    };
    const by = K.seg('groups.runOrder', fieldOf('groups.runOrder'), cfg.groups.runOrder, 'Order in a group', off);
    const pickSlot = whole ? '' : K.pick('view.slot', Array.from({ length: rot!.slots }, (_, i): [string, string] => [String(i + 1), `Slot ${i + 1}${d.plan.slots[i]?.known ? ` · ${T.hm(d.plan.slots[i].startWall)}` : ''}`]), slot, 'Slot'); // prettier-ignore
    let first = '';
    const g = whole ? null : e.groups.find(x => x.id === v.group) || e.groups[0];
    if (g) {
      const turns = e.stages.map(s => {
        const n = rot!.cells.findIndex(c => c[g.id] === s.stage) + 1;
        return n ? Rot.orderOf(ev, g.id, s.stage, n, cfg, rank).map(id => e.entries.find(x => x.entryId === id)!.driverId) : [];
      });
      first = `<div class="rq-box"><header><b>Group ${esc(g.id)} · who goes first</b><small>The turn of each driver's first car</small><span class="rq-r">${K.pick('view.group', e.groups.map((x): [string, string] => [x.id, `Group ${x.id}`]), g.id, 'Group')}</span></header><div class="rq-scroll"><table class="rq-t"><thead><tr><th>Driver</th>${e.stages.map(s => `<th class="rq-n">${T.tile(s, 'sm')}</th>`).join('')}</tr></thead><tbody>${g.driverIds.map(id => `<tr><td class="rq-strong">${esc(T.nameOf(e.entries.find(x => x.driverId === id)))}</td>${turns.map(t => { const n = t.indexOf(id) + 1; return `<td class="rq-n">${n === 1 ? '<span class="rq-grp">1</span>' : n || '–'}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div></div>`; // prettier-ignore
    }
    return `<h3 class="ru-h2">Run order${pickSlot}<span class="rq-r">${by}</span></h3><div class="ru-orders">${at.map(card).join('')}</div>${first}`; // prettier-ignore
  }

  // ---- parc fermé ----
  /** when a car has to be at its next stage as far as the plan says; null: there is no next one, or no times */
  function nextTurn(sc: SF.HallScene, entryId: string): { stage: number; wall: number } | null {
    const e = sc.event,
      x = sc.entry(entryId);
    if (!x?.groupId || !e.rotation || e.startWall === null) return null;
    for (let slot = Math.max(1, e.slot); slot <= e.rotation.slots; slot++) {
      const stage = Rot.cellOf(e.rotation, slot, x.groupId);
      if (stage === null || sc.results.some(r => r.entryId === entryId && r.stage === stage && r.status)) continue;
      const at = Rot.orderOf(e, x.groupId, stage, slot, sc.cfg, sc.standings.rows.map(r => r.entryId)).indexOf(entryId); // prettier-ignore
      if (at >= 0) return { stage, wall: Rot.slotTimes(e, slot, sc.cfg, stage).startWall + at * sc.cfg.groups.perCarSec * 1000 };
    }
    return null;
  }
  function parc(d: Data, v: View): string {
    const e = d.sc.event,
      c = d.sc.cfg.control,
      off = d.locked || (e.state === 'final' ? 'The result is final' : false),
      note = K.note('lock', 'Parc fermé keeps the cars on their own table between runs.', 'A car goes in after its run and may come out shortly before its next turn. Nobody works on a car that is in.'); // prettier-ignore
    if (!c.parcFerme)
      return `${K.head('Parc fermé', 'entries')}${note}${lockedNote(d)}${K.empty('lock', 'Parc fermé is off', 'The rulebook of this rally does not use it.', btn('parc-on', 'Switch it on for this rally', { cls: 'primary', off }))}`; // prettier-ignore
    const rows = e.entries.filter(x => x.checkIn === 'in' && has(x, v.find)),
      inNow = e.entries.filter(x => x.parc.length && x.parc[x.parc.length - 1].outWall === undefined).length;
    const row = (x: Entry) => {
      const p = x.parc[x.parc.length - 1],
        inside = !!p && p.outWall === undefined,
        due = p?.outDueWall ?? null,
        lateMin = inside && due !== null && d.wall > due ? Math.ceil((d.wall - due) / 60000) : 0,
        pen = (x.pending || []).filter(y => y.source === 'parcFerme').reduce((n, y) => n + y.sec, 0);
      return `<tr data-entry="${esc(x.entryId)}" class="${lateMin ? 'ru-bad' : ''}"><td><span class="rq-no">${x.no}</span></td><td><b class="rq-strong">${esc(x.carName || '')}</b><small class="ru-under">${who(x)}</small></td><td class="rq-num">${p ? T.hm(p.inWall) : '–'}</td><td class="rq-num">${due !== null ? T.hm(due) : '–'}</td><td class="rq-num">${p?.outWall !== undefined ? T.hm(p.outWall) : '–'}</td><td>${inside ? (lateMin ? `<span class="rq-red">${lateMin} min late</span>` : '<span class="ru-okc">In parc fermé</span>') : p ? 'Out' : '<span class="rq-dim">Not in yet</span>'}</td><td class="rq-num">${pen ? `+${pen} s` : '–'}</td><td>${btn(inside ? 'parc-out' : 'parc-in', inside ? 'Out' : 'In', { id: x.entryId, off: off || (started(e) ? false : 'The rally has not started') })}</td></tr>`; // prettier-ignore
    };
    return `${K.head('Parc fermé', 'entries', btn('parc-off', 'Switch it off for this rally', { cls: 'sm ghost', off }), `${plural(inNow, 'car')} in`)}${note}${lockedNote(d)}<div class="ru-bar"><span class="rq-hint">Late out costs ${c.lateOutSecPerMin} s a minute · out ${c.outBeforeTurnMin} minutes before the turn</span><span class="rq-r">${search(v)}</span></div>${rows.length ? `<div class="rq-box"><div class="rq-scroll"><table class="rq-t"><thead><tr><th>No.</th><th>Car · driver</th><th>In</th><th>Out due</th><th>Out</th><th>State</th><th>Penalty</th><th></th></tr></thead><tbody>${rows.map(row).join('')}</tbody></table></div></div>` : K.empty('check', 'No car is checked in', 'Cars are listed here when they are checked in.')}`; // prettier-ignore
  }

  const api = { STATE, started, slotState, list, dashboard, entries, checkin, groups, parc, nextTurn };
  root.EventPages = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var EventPages: typeof EventPagesLib;
