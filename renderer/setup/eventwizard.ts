// New rally (SlotForge Rally): five steps from a name to a rally that is ready for the check-in. The rally under construction is the record itself, read as
// the engine reads it (RallyRecords.eventOf), so every number on the way is the real one. Nothing is stored before the last step.
const EventWizardLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const Ev: typeof RallyEventLib = node ? require!('../rally/event.js') : root.RallyEvent;
  const Rules: typeof RallyRulebookLib = node ? require!('../rally/rulebook.js') : root.RallyRulebook;
  const Rec: typeof RallyRecordsLib = node ? require!('../rallyrecords.js') : root.RallyRecords;
  const T: typeof HallTextLib = node ? require!('../hall/halltext.js') : root.HallText;
  const W: typeof RulebookWordsLib = node ? require!('./rulebookwords.js') : root.RulebookWords;
  const C: typeof EventCheckLib = node ? require!('./eventcheck.js') : root.EventCheck;
  const K: typeof SetupKitLib = node ? require!('./setupkit.js') : root.SetupKit;
  const F: typeof EventFormsLib = node ? require!('./eventforms.js') : root.EventForms;
  const { esc, btn } = K,
    { plural } = T;
  type Row = Record<string, any>; // any: a record of the database
  type Lists = Record<string, Row[]>;
  const STEPS = ['Name & rulebook', 'Stages', 'Classes & entries', 'Groups & slots', 'Check & create'];

  interface Draft {
    name: string;
    date: string;
    time: string;
    venue: string;
    rulebookId: string;
    champ: string;
    /** which round of it this is: the number (1, 2, …), 'new', or '' when nobody said it yet */
    round: string;
    /** the rulebook was chosen here, or it is the one of the rally that this one is made from: a championship does not change it */
    ruled: boolean;
    overrides: Row;
    stages: ReturnType<typeof F.stagePicks>;
    classes: string[];
    /** the classes were ticked here, or are those of the rally that this one is made from: another rulebook does not change them */
    classed: boolean;
    entries: SF.RallyEntry[];
    groups: SF.RallyGroup[];
    keepTogether: string[][];
    breaks: SF.RallyBreak[];
    seed: number;
  }
  const two = (n: number) => String(n).padStart(2, '0');
  const dayOf = (wall: number) => ((d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`)(new Date(wall));
  /** the start of slot 1 (null: no time, or no date) */
  const startOf = (date: string, time: string): number | null => {
    const w = date && /^\d\d:\d\d$/.test(time) ? new Date(`${date}T${time}:00`).getTime() : NaN;
    return Number.isFinite(w) ? w : null;
  };
  /** the classes of a rulebook that are in the database, with the ones that must stay. All of the database when it has none of them; a rulebook without
      classes gives none */
  function classesOf(rulebookId: string, lists: Lists, stay: readonly string[] = []): string[] {
    const book = lists.rulebooks.find(r => r.id === rulebookId),
      own = Rules.resolve(book ? Rec.rulebookOf(book) : null).cfg.entries.classes,
      there = lists.raceclasses.filter(r => own.some(c => c.id === r.id)),
      all = own.length > 0 && !there.length;
    return lists.raceclasses.filter(r => all || there.includes(r) || stay.includes(r.id)).map(r => r.id);
  }
  /** an empty draft, or one made from a rally of before: its stages, classes, rules, entries and groups, with everybody still to check in */
  function fresh(lists: Lists, wall: number, from?: Row | null): Draft {
    const d: Draft = { name: '', date: dayOf(wall), time: '19:00', venue: '', rulebookId: Rec.DEFAULT_ID, champ: '', round: '', ruled: false, overrides: {}, stages: [], classes: [], classed: false, entries: [], groups: [], keepTogether: [], breaks: [], seed: (Math.floor(wall / 1000) % 999983) + 1 }; // prettier-ignore
    if (!from) {
      d.classes = classesOf(d.rulebookId, lists);
      return d;
    }
    const there = (list: string, id: unknown) => lists[list].some(r => r.id === id);
    const entries = ((from.entries || []) as SF.RallyEntry[]).filter(
        e => there('drivers', e.driverId) && there('slotcars', e.carId) && e.checkIn !== 'wd'
      ),
      ids = new Set(entries.map(e => e.driverId));
    const made: Draft = {
      ...d,
      name: from.id ? `${String(from.name || 'Rally')} (copy)` : String(from.name || ''),
      time: from.startWall ? T.hm(from.startWall) : d.time,
      venue: String(from.venue || ''),
      rulebookId: there('rulebooks', from.rulebookId) ? from.rulebookId : Rec.DEFAULT_ID,
      ruled: there('rulebooks', from.rulebookId) && from.rulebookId !== Rec.DEFAULT_ID,
      overrides: Rec.flat(from.overrides),
      breaks: structuredClone((Array.isArray(from.breaks) ? from.breaks : []) as SF.RallyBreak[]),
      stages: F.stagePicks(((from.stages || []) as Row[]).filter(s => there('tracks', s.id))),
      classes: ((from.classes || []) as Row[]).map(c => c.id).filter(id => there('raceclasses', id)),
      classed: Array.isArray(from.classes),
      entries: entries.map(e => ({ entryId: e.entryId, no: e.no, driverId: e.driverId, driverName: e.driverName, carId: e.carId, carName: e.carName, classId: e.classId, groupId: e.groupId, tags: [...(e.tags || [])], rtr: !!e.rtr, checkIn: 'notYet' as const, scrut: [], parc: [] })), // prettier-ignore
      groups: ((from.groups || []) as SF.RallyGroup[]).map(g => ({ id: g.id, driverIds: g.driverIds.filter(id => ids.has(id)) })).filter(g => g.driverIds.length), // prettier-ignore
      keepTogether: ((from.keepTogether || []) as string[][]).map(p => p.filter(id => ids.has(id))).filter(p => p.length > 1)
    };
    return entered(made, lists);
  }
  // the entries as the rules and the date of this rally make them (who is a junior depends on both)
  function entered(d: Draft, lists: Lists): Draft {
    if (!d.entries.length) return d;
    const { cfg } = engine(d, lists);
    return { ...d, entries: d.entries.map(e => F.entryOf(e, lists, cfg, d.date, e.entryId)) };
  }
  /** the record of the database this draft makes (without an id) */
  function record(d: Draft, lists: Lists): Row {
    const group = new Map(d.groups.flatMap(g => g.driverIds.map(id => [id, g.id] as const))),
      classes = d.classes.map(id => Rec.classOf(lists.raceclasses.find(r => r.id === id)!));
    const { id: _id, ...r } = Rec.eventDraft({ id: 'new', name: d.name.trim() || 'New rally', date: d.date, venue: d.venue.trim(), rulebookId: d.rulebookId, overrides: d.overrides, stages: d.stages, classes, entries: d.entries.map(e => ({ ...e, groupId: group.get(e.driverId) ?? null })), keepTogether: d.keepTogether, breaks: d.breaks, seed: d.seed, state: 'setup', startWall: startOf(d.date, d.time) }, lists); // prettier-ignore
    return { custom: {}, ...r };
  }
  function engine(d: Draft, lists: Lists): { event: SF.RallyEvent; cfg: SF.RallyCfg; values: Row; base: Row } {
    const { event, rulebook } = Rec.eventOf({ ...record(d, lists), id: 'new' }, lists),
      cfg = Rules.resolve(rulebook, event.overrides).cfg,
      base = { ...Rec.flat(Rules.DEFAULT), ...Rec.flat(rulebook) };
    return { event, cfg, base, values: { ...base, ...d.overrides } };
  }
  /**
   * The round of the championship that this rally is. A round that is planned for its date is the one. On another date somebody has to say it, when there are
   * rounds without a rally: the evening was moved, or it is a new round. at: its place in the list, -1 for a new one; ask: nobody said it yet.
   */
  function roundOf(d: Draft, lists: Lists): { at: number; ask: boolean; open: { at: number; name: string; date: string }[] } {
    const rec = d.champ ? lists.championships.find(c => c.id === d.champ) : null,
      open = ((rec?.rounds || []) as Row[]).map((r, at) => ({ r, at })).filter(x => !x.r.event && !(x.r.scores || []).length).map(({ r, at }) => ({ at, name: String(r.name || `Round ${at + 1}`), date: String(r.date || '') })), // prettier-ignore
      said = open.find(x => String(x.at + 1) === d.round),
      day = open.find(x => x.date === d.date);
    if (d.round === 'new') return { at: -1, ask: false, open };
    const it = said || day;
    return { at: it ? it.at : -1, ask: !it && open.length > 0, open };
  }
  // The draft after its rulebook changed: the classes of that rulebook (unless they were ticked by hand; one with a car in it stays), its juniors, and groups
  // made again when it makes them another way.
  function followed(old: Draft, d: Draft, lists: Lists): Draft {
    if (old.rulebookId === d.rulebookId && JSON.stringify(old.overrides) === JSON.stringify(d.overrides)) return d;
    const how = (x: Draft) => (({ mode, size, make }) => JSON.stringify([mode, size, make]))(engine(x, lists).cfg.groups),
      stay = d.entries.map(e => e.classId),
      next = entered(d.classed ? d : { ...d, classes: classesOf(d.rulebookId, lists, stay) }, lists);
    return next.groups.length && how(old) !== how(next) ? grouped(next, lists) : next;
  }
  /** the rulebook is chosen here: what was changed for this rally only starts again */
  const withBook = (d: Draft, rulebookId: string, lists: Lists): Draft =>
    followed(d, { ...d, rulebookId, overrides: {}, ruled: true }, lists);
  /** the rulebooks to choose from */
  const bookList = (lists: Lists): [string, string][] => [[Rec.DEFAULT_ID, 'Default rulebook'], ...lists.rulebooks.filter(r => !Rec.isDefault(r)).map((r): [string, string] => [r.id, String(r.name)])]; // prettier-ignore
  /**
   * The record of a rally that has not started, under another rulebook: what was changed for this rally only starts again, its classes follow when they are
   * still those of the old rulebook (one with a car in it stays), and who is a junior now by age is one. Entries, groups and check-in stay; the rotation is
   * planned again when the new rulebook makes it another way.
   */
  function rebook(rec: Row, rulebookId: string, lists: Lists): Row {
    if (rec.rulebookId === rulebookId || Rec.hasStarted(rec)) return rec;
    const entries = (rec.entries || []) as SF.RallyEntry[],
      now = ((rec.classes || []) as Row[]).map(c => String(c.id)),
      followsBook = String([...now].sort()) === String([...classesOf(rec.rulebookId || Rec.DEFAULT_ID, lists)].sort()),
      next: Row = { ...rec, rulebookId, overrides: {} };
    if (followsBook)
      next.classes = classesOf(rulebookId, lists, entries.map(e => e.classId)).map(id => Rec.classOf(lists.raceclasses.find(r => r.id === id)!)); // prettier-ignore
    const how = (r: Row) => {
        const { event, rulebook } = Rec.eventOf(r, lists);
        return Rules.resolve(rulebook, event.overrides).cfg;
      },
      cfg = how(next);
    if (how(rec).groups.mode !== cfg.groups.mode) next.rotation = null;
    next.entries = entries.map(e => {
      const d = lists.drivers.find(r => r.id === e.driverId),
        tags = e.tags || [];
      return d && !tags.includes('junior') && Rec.isJunior(d, cfg, String(rec.date || '')) ? { ...e, tags: ['junior', ...tags] } : e;
    });
    return next;
  }
  // the rulebook a draft gets with this championship: that of the championship, unless somebody chose one here
  function withChamp(d: Draft, champ: string, lists: Lists): Draft {
    const rec = lists.championships.find(c => c.id === champ),
      id = lists.rulebooks.some(r => r.id === rec?.rulebook) ? String(rec!.rulebook) : Rec.DEFAULT_ID,
      next = { ...d, champ, round: '' };
    return d.ruled || id === d.rulebookId ? next : followed(d, { ...next, rulebookId: id, overrides: {} }, lists);
  }
  // what the championship says for the round this rally becomes
  function seasonOf(d: Draft, lists: Lists) {
    const rec = d.champ ? lists.championships.find(c => c.id === d.champ) : null,
      { at } = roundOf(d, lists);
    return rec ? Rec.seasonOf(rec, at + 1, lists.events) : null;
  }
  const seasonNew = (d: Draft, lists: Lists, classes: readonly SF.RallyClass[]) =>
    Rec.seasonEntries(seasonOf(d, lists)?.roster || [], { drivers: lists.drivers, slotcars: lists.slotcars, classes, entries: d.entries });
  /** a list of entries (from a file, or from the championship) in the draft, checked as the ones that are typed */
  function withRows(d: Draft, lists: Lists, rows: Parameters<typeof F.addRows>[1]) {
    const { event, cfg } = engine(d, lists),
      r = F.addRows({ ...event, entries: d.entries }, rows, { cfg, lists, season: seasonOf(d, lists) });
    return { d: { ...d, entries: r.event.entries }, added: r.added.length, problems: r.problems };
  }
  // the groups by the rule, for everybody who is entered
  function grouped(d: Draft, lists: Lists): Draft {
    const x = engine(d, lists);
    if (x.cfg.groups.mode === 'none' || !d.entries.length) return { ...d, groups: [] };
    return { ...d, groups: C.makeGroups({ ...x.event, groups: d.groups }, x.cfg) };
  }
  /** what is missing in a step ('' : go on) */
  function missing(step: number, d: Draft, lists?: Lists): string {
    if (step === 0 && !d.name.trim()) return 'Give the rally a name.';
    if (step === 0 && !d.date) return 'Choose a date.';
    if (step === 0 && lists && roundOf(d, lists).ask) return 'Say which round of the championship this is.';
    if (step === 1 && !d.stages.length) return 'Choose at least one stage.';
    return '';
  }
  /** the rally in one line, as the last step says it */
  function plain(d: Draft, lists: Lists): string {
    const { event, cfg } = engine(d, lists),
      g = cfg.groups,
      flying = event.stages.filter(s => Rules.resolve(null, { ...d.overrides, ...Rec.flat(s.overrides) }).cfg.run.startType === 'flying'),
      sizes = event.groups.map(x => x.driverIds.length),
      p = cfg.run.practice;
    const what = [plural(event.stages.length, 'stage'), event.classes.length ? plural(event.classes.length, 'class', 'classes') : '', plural(event.entries.length, 'car')].filter(Boolean).join(', '); // prettier-ignore
    return `${what}${event.groups.length ? ` in ${plural(event.groups.length, 'group')} of ${[...new Set(sizes)].sort().join(' or ')}` : ''}${g.mode === 'golf' || g.mode === 'fixed' ? `, ${g.slotMin} minutes a stage` : ''}. ${cfg.run.startType === 'flying' ? 'Flying start' : 'Standing start'}${cfg.run.startType !== 'flying' && flying.length && flying.length < event.stages.length ? ` (flying on ${flying.map(s => s.name).join(', ')})` : ''}, ${cfg.run.maxTimeSec} s max, ${p.mode === 'laps' ? plural(p.laps, 'practice lap') : p.mode === 'time' ? `${p.timeSec} s practice` : 'no practice'}.`; // prettier-ignore
  }

  // which round it is: asked when no round without a rally is planned for this date
  function roundRow(d: Draft, lists: Lists): string {
    const { at, ask, open } = roundOf(d, lists);
    if (!d.champ) return '';
    if (!open.length) return K.row('Which round', 'Every round has a rally: this one becomes a new round.', '');
    const day = (x: { date: string }) => (x.date ? T.day(x.date) : 'no date');
    return K.row('Which round', ask ? `No round is planned for ${T.day(d.date)}.` : at < 0 ? 'It comes after the others.' : open.find(x => x.at === at)!.date === d.date ? 'Planned for this date.' : 'The round gets the date of this rally.', K.pick('round', [...(ask ? [['', 'Choose the round'] as [string, string]] : []), ...open.map((x): [string, string] => [String(x.at + 1), `Round ${x.at + 1}: ${x.name} (${day(x)})`]), ['new', 'A new round']], ask ? '' : at < 0 ? 'new' : String(at + 1), 'Which round')); // prettier-ignore
  }

  // ---- the steps on screen ----
  function stepHtml(step: number, d: Draft, lists: Lists, pairs?: unknown): string {
    const x = engine(d, lists),
      g = x.cfg.groups;
    if (step === 0)
      return `<h3>What is it called, and by which rules?</h3><div class="ss-sheet">${K.row('Name', '', K.input('name', d.name, 'Name', { hold: 'Such as Winter Stages, club night 3', max: 120 }), { cls: 'ru-wide' })}${K.row('Date', '', K.input('date', d.date, 'Date', { type: 'date' }))}${K.row('First car at', 'The start of slot 1. The other times follow from it.', K.input('time', d.time, 'First car at', { type: 'time' }))}${K.row('Where', '', K.input('venue', d.venue, 'Where', { max: 120 }), { cls: 'ru-wide' })}${K.row('Rulebook', !d.ruled && d.champ ? 'The one of the championship. You can choose another.' : 'How this rally is run. You can still change a rule for this rally only.', K.pick('rulebookId', bookList(lists), d.rulebookId, 'Rulebook'))}${K.row('Round of a championship', 'Its points then count for that season.', K.pick('champ', [['', 'None'], ...lists.championships.map((r): [string, string] => [r.id, String(r.name)])], d.champ, 'Round of a championship'))}${roundRow(d, lists)}</div><p class="ru-say">${esc(W.chips(x.values).map(c => c.text).join(' · '))}</p>`; // prettier-ignore
    if (step === 1) return `<h3>Which stages tonight?</h3>${F.stagesHtml(d.stages, lists.tracks, x.cfg)}`;
    if (step === 2)
      return `<h3>Which classes, and who drives what?</h3>${F.classesHtml(d.classes, lists.raceclasses, id => d.entries.filter(e => e.classId === id).length)}<div class="ru-bar ru-gap">${btn('add', 'Add entry', { icon: 'plus', cls: '' })}${((n: number) => (n ? btn('season', `From the championship (${n})`, { cls: '' }) : ''))(seasonNew(d, lists, x.event.classes).found.length)}${((n: number) => (n ? btn('suggest', `Suggested entries (${n})…`, { cls: '' }) : ''))(F.suggestions(x.event, pairs, lists).length)}${btn('import', 'Import entries…', { cls: 'ghost' })}<span class="rq-r rq-hint">${plural(new Set(d.entries.map(e => e.driverId)).size, 'driver')} · ${plural(d.entries.length, 'car')}</span></div>${d.entries.length ? `<div class="rq-box"><div class="rq-scroll"><table class="rq-t rq-small"><tbody>${d.entries.map(e => `<tr><td><span class="rq-no">${e.no}</span></td><td class="rq-strong">${esc(T.nameOf(e))}</td><td>${esc(e.carName || '')}</td><td>${esc(x.event.classes.find(c => c.id === e.classId)?.name || '') || '<span class="rq-red">No class</span>'}</td><td>${btn('drop-entry', '×', { id: e.entryId, cls: 'sm ghost', title: `Take car ${e.no} out` })}</td></tr>`).join('')}</tbody></table></div></div>` : '<p class="rq-hint">You can also add the entries later, and at the door on the night itself.</p>'}`; // prettier-ignore
    if (step === 3) {
      const opt = (p: string) => Rules.field(p)!.options as [string, string][],
        num = (p: string, label: string, unit?: string) => K.step('rule|' + p, Rules.get(x.cfg, p) as number, { label, min: Rules.field(p)!.min, max: Rules.field(p)!.max, unit }), // prettier-ignore
        slots = g.mode === 'golf' || g.mode === 'fixed',
        p = C.plan(x.event, x.cfg);
      return `<h3>Who drives together, and how long is a slot?</h3><div class="ss-sheet">${K.row('Rotation', 'Golf: every group on another stage, one stage further each slot.', K.seg('rule|groups.mode', opt('groups.mode'), g.mode, 'Rotation'))}${g.mode === 'none' ? '' : `${K.row('Drivers per group', '', num('groups.size', 'Drivers per group'))}${K.row('Make groups', 'Drivers who share a car stay together.', `${K.seg('rule|groups.make', opt('groups.make'), g.make, 'Make groups')}${btn('regroup', 'Make them', { off: !d.entries.length })}`)}`}${slots ? K.row('Time per slot', 'With a changeover after it.', num('groups.slotMin', 'Minutes per slot', 'min') + num('groups.changeoverMin', 'Minutes changeover', 'min changeover')) + (x.event.rotation ? K.row('Breaks', 'Dinner, or a pause for the timing.', `<span class="rq-hint">${esc(d.breaks.map(b => `${b.name || 'Break'}: ${b.min} min after slot ${b.afterSlot}`).join(', '))}</span>${btn('breaks', d.breaks.length ? 'Edit…' : 'Add a break…')}`) : '') : ''}</div>${x.event.groups.length ? `<div class="ru-groups ru-gap">${x.event.groups.map(y => `<section class="ru-group"><header><span class="rq-grp">${esc(y.id)}</span><b>Group ${esc(y.id)}</b><small>${plural(p.groups.find(z => z.id === y.id)!.cars, 'car')}</small></header><ul>${y.driverIds.map(id => `<li class="ru-dr"><span class="ru-dn">${esc(T.nameOf(d.entries.find(e => e.driverId === id)))}</span></li>`).join('')}</ul></section>`).join('')}</div>` : ''}<p class="ru-say">${esc([p.slots.length ? `${plural(p.slots.length, 'slot')}` : '', p.endWall && x.event.startWall !== null ? `from ${T.hm(x.event.startWall)} to about ${T.hm(p.endWall)}` : '', p.busiest ? `the busiest slot needs about ${Math.ceil(p.busiest.needMin)} of ${p.busiest.slotMin} minutes` : ''].filter(Boolean).join(', ') || 'The slots follow from the stages and the groups.')}</p>`; // prettier-ignore
    }
    const look = C.lines(x.event, x.cfg, { season: seasonOf(d, lists)?.classes, cars: lists.slotcars }).filter(
      l => l.level !== 'ok' && !['checkin', 'untimed'].includes(l.id)
    );
    return `<h3>Is this right?</h3><div class="ru-hero ru-sum"><div><span class="rq-eye">${esc([T.day(d.date, true), x.event.startWall !== null ? T.hm(x.event.startWall) : '', d.venue].filter(Boolean).join(' · '))}</span><h1>${esc(d.name)}</h1><p>${esc(plain(d, lists))}</p></div></div>${look.length ? `<div class="rq-box ru-gap"><header><b>Still to do after this</b></header>${look.map(l => `<div class="rq-ck"><span class="rq-dot rq-${l.level === 'block' ? 'block' : 'look'}">${K.ico(l.level === 'block' ? 'alert' : 'info', 15)}</span><div><b>${esc(l.title)}</b><small>${esc(l.text)}</small></div></div>`).join('')}</div>` : ''}<details class="ru-plain2"><summary>In plain words: how it works</summary>${W.plain(x.values).map(([h, t]) => `<h4>${esc(h)}</h4><p>${esc(t)}</p>`).join('')}</details>`; // prettier-ignore
  }

  // ---- the window ----
  /** gives the id of the new rally, or null */
  async function run(lists: Lists, from?: Row | null): Promise<string | null> {
    let d = fresh(lists, Date.now(), from),
      step = 0,
      touched = false,
      busy = false;
    const id = await K.win<string>({
      label: 'New rally',
      cls: 'ru-editor ru-wizard',
      before: async () => !touched || (await Dialog.confirm('Discard this rally? Nothing of it has been saved.', { ok: 'Discard it', cancel: 'Keep editing', danger: true })) === true, // prettier-ignore
      draw: () =>
        K.frame({
          eyebrow: 'New rally',
          title: d.name || 'New rally',
          right: `<span class="rq-hint">Step ${step + 1} of ${STEPS.length}</span>`,
          body: `<div class="ru-eb"><nav class="rq-rail" aria-label="Steps">${STEPS.map((s, i) => `<button type="button" data-do="step" data-id="${i}"${i === step ? ' aria-current="step"' : ''}><span class="rq-grp">${i < step ? '✓' : i + 1}</span><span>${esc(s)}</span></button>`).join('')}</nav><main class="rq-main" data-scroll>${stepHtml(step, d, lists, state.settings?.driverCars)}</main></div>`, // prettier-ignore
          foot: `${step ? btn('back', 'Back', { cls: '' }) : btn('close', 'Cancel', { cls: '' })}${step < 4 ? btn('next', 'Next', { cls: 'primary' }) : btn('create', 'Create the rally', { cls: 'primary' })}` // prettier-ignore
        }),
      hands(w) {
        const redraw = () => ((touched = true), w.draw());
        const go = (to: number) => {
          for (let i = 0; i < to; i++) {
            const why = missing(i, d, lists);
            if (!why) continue;
            step = i;
            w.draw();
            return w.fail(why);
          }
          // (groups are made as soon as there is somebody to put in them)
          if (to >= 3 && d.entries.some(e => !d.groups.some(g => g.driverIds.includes(e.driverId)))) d = grouped(d, lists);
          step = to;
          w.draw();
          w.box.querySelector('main')!.scrollTop = 0;
        };
        SetupDrag.wire(w.box, { item: '[data-stage]', target: '[data-stage]', drop: (a, b) => {
          d.stages.splice(Number(b.dataset.stage), 0, d.stages.splice(Number(a.dataset.stage), 1)[0]);
          redraw();
        } }); // prettier-ignore
        return {
          set(name, v) {
            const [what, id] = name.split('|');
            if (what === 'class') ((d.classes = v ? [...d.classes, id] : d.classes.filter(x => x !== id)), (d.classed = true));
            else if (what === 'rule') {
              const { base } = engine(d, lists);
              d.overrides = { ...d.overrides, [id]: v };
              if (JSON.stringify(base[id]) === JSON.stringify(v)) delete d.overrides[id];
              if (['groups.mode', 'groups.size', 'groups.make'].includes(id)) d = grouped(d, lists);
            } else {
              if (name === 'champ') d = withChamp(d, String(v), lists);
              else if (name === 'rulebookId') d = withBook(d, String(v), lists);
              else (d as unknown as Row)[name] = v;
              if (name === 'date') d = entered(d, lists);
            }
            redraw();
          },
          async act(name, el) {
            const id = el.dataset.id || '';
            if (name === 'next') return go(step + 1);
            if (name === 'back') return go(step - 1);
            if (name === 'step') return go(Number(id));
            if (name === 'regroup') {
              d.seed++;
              d = grouped(d, lists);
              return redraw();
            }
            if (name === 'drop-entry') {
              d.entries = d.entries.filter(e => e.entryId !== id);
              const left = new Set(d.entries.map(e => e.driverId));
              d.groups = d.groups.map(g => ({ ...g, driverIds: g.driverIds.filter(x => left.has(x)) })).filter(g => g.driverIds.length);
              return redraw();
            }
            if (name.startsWith('stage-')) {
              const { cfg, values } = engine(d, lists);
              if (await F.stagesAct(name, id, d.stages, { lists, cfg, values })) redraw();
              return;
            }
            if (name === 'add') {
              const { event, cfg } = engine(d, lists),
                s = seasonOf(d, lists),
                p = await F.entry({ event, cfg, lists, season: s, pairs: state.settings?.driverCars });
              if (!p) return;
              d.entries.push(F.entryOf({ ...p, no: p.no ?? Ev.nextNumber(event.entries, p, cfg, { roster: s?.roster, classes: event.classes }) }, lists, cfg, d.date, F.newId(d.entries))); // prettier-ignore
              return redraw();
            }
            if (name === 'season') {
              const r = seasonNew(d, lists, engine(d, lists).event.classes),
                made = withRows(d, lists, r.found),
                say = [...(r.noCar.length ? [`Without a car in the championship: ${r.noCar.join(', ')}. Add these by hand.`] : []), ...made.problems]; // prettier-ignore
              d = made.d;
              redraw();
              if (say.length) await Dialog.alert(F.addedText(made.added, say));
              return;
            }
            if (name === 'suggest') {
              const { event, cfg } = engine(d, lists),
                more = await F.suggest({ event, cfg, lists, date: d.date, pairs: state.settings?.driverCars, season: seasonOf(d, lists) }); // prettier-ignore
              if (more) d.entries.push(...more);
              return redraw();
            }
            if (name === 'breaks') {
              const { event, cfg } = engine(d, lists),
                l = await F.breaks({ name: d.name || 'New rally', now: d.breaks, slots: event.rotation?.slots || 0, from: 1, time: (b, n) => C.breakTime({ ...event, breaks: [...b] }, n, cfg) }); // prettier-ignore
              if (!l) return;
              const r = Ev.setBreaks(event, l, { wall: Date.now(), by: 'Desk' });
              if ('error' in r) throw new Error(r.error);
              d.breaks = r.event.breaks;
              return redraw();
            }
            if (name === 'import') {
              const text = await K.openFile('.csv,.txt,.tsv');
              if (text === null) return;
              const { event } = engine(d, lists),
                r = await F.fileEntries({ name: d.name || 'New rally', text, lists, classes: event.classes, entries: d.entries });
              if (!r) return;
              const made = withRows(d, lists, r.rows);
              d = made.d;
              redraw();
              return void (await Dialog.alert(F.addedText(made.added, [...r.problems, ...made.problems])));
            }
            if (name === 'create' && !busy) {
              busy = true;
              try {
                w.close(await create(d, lists));
              } finally {
                busy = false;
              }
            }
          }
        };
      }
    });
    return id;
  }
  async function create(d: Draft, lists: Lists): Promise<string> {
    const row = (await api.add('events' as SF.Entity, record(d, lists) as any)) as Row; // any: a record of the database
    if (d.champ) await RallySeason.link(d.champ, { id: row.id, name: d.name, date: d.date }, roundOf(d, lists).at);
    return String(row.id);
  }

  const api_ = {
    STEPS,
    fresh,
    classesOf,
    roundOf,
    withChamp,
    withBook,
    withRows,
    bookList,
    rebook,
    record,
    engine,
    grouped,
    missing,
    plain,
    stepHtml,
    startOf,
    dayOf,
    run
  };
  root.EventWizard = api_;
  if (typeof module !== 'undefined') module.exports = api_;
  return api_;
})(typeof window !== 'undefined' ? window : globalThis);
declare var EventWizard: typeof EventWizardLib;
