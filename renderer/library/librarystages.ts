// The stages of the hall (SlotForge Rally, Database › Stages): what the card of a stage shows, and the Stage editor. A stage is made here (its type, laps,
// length, start and finish, splits, its own rules and its artwork); what times it is chosen in the dialog of the Timing Hardware pages, which this opens.
// The editor only shows what the type of the stage uses. Records are per stage and class and per way of driving: a change of the type, the laps or the start
// begins a new list, and says so.
const LibraryStagesLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const S: typeof RallyStageLib = node ? require!('../rally/stage.js') : root.RallyStage;
  const Rules: typeof RallyRulebookLib = node ? require!('../rally/rulebook.js') : root.RallyRulebook;
  const Rec: typeof RallyRecordsLib = node ? require!('../rallyrecords.js') : root.RallyRecords;
  const Src: typeof StageSourcesLib = node ? require!('../stagesources.js') : root.StageSources;
  const L: typeof LibraryLookLib = node ? require!('./librarylook.js') : root.LibraryLook;
  const Forms: typeof RallyFormsLib = node ? require!('../rallyforms.js') : root.RallyForms;
  const { esc, ico } = L;
  type Any = any; // any: a record of the database, or a field of the form
  type Book = Awaited<ReturnType<typeof LibraryBookLib.load>>;
  const app = () => (root.api || {}) as Any;
  const settings = (): SF.Settings => (typeof state !== 'undefined' && state.settings) || {};

  // ---- a stage with what times it ----
  // (its number is the one the Timing Hardware pages give it: the backup key goes by it)
  const numberOf = (id: string) => Src.stages().find(s => s.id === id)?.stage || Src.stages().length + 1;
  // (the settings of a stage, worked out once as long as the stage stays as it is: a library of forty asks for all of them on every page)
  const cfgs = new Map<string, SF.RallyStageCfg>();
  function cfgOf(stage: SF.RallyStage): SF.RallyStageCfg {
    const key = JSON.stringify(stage);
    let cfg = cfgs.get(key);
    if (!cfg) {
      if (cfgs.size > 500) cfgs.clear();
      cfgs.set(key, (cfg = S.cfgFor(stage)));
    }
    return cfg;
  }
  function hardware(rec: Any) {
    const v = Src.view(Rec.stageOf(rec, numberOf(rec.id || '')), settings()),
      cfg = cfgOf(v.stage);
    // (a split goes by the name it was given)
    const names = Rec.splitNames(rec),
      roles = v.roles.map(r => ({ ...r, label: names[Number(/^split(\d+)$/.exec(r.at.role)?.[1]) - 1] || r.label }));
    return { ...v, roles, cfg, variant: Rec.variantOf(cfg) };
  }
  type Hardware = ReturnType<typeof hardware>;
  // (a board that is not plugged in cannot say which inputs it has: what was chosen for it still counts as chosen)
  const away = (v: Hardware) => !!v.device && !v.device.connected;
  // what is not mapped, in a few words ('' when every role has its sensor)
  function missing(v: Hardware): string {
    const x = v.issues.find(i => i.level === 'bad' && !(i.code === 'unknownInput' && away(v)) && ['noSource', 'roleMissing', 'unknownDevice', 'unknownInput', 'lapLineOnly', 'inputTwice', 'roleTwice'].includes(i.code)); // prettier-ignore
    return !x ? '' : x.code === 'roleMissing' && x.role ? `${Src.roleName(x.role)} not mapped` : x.code === 'noSource' ? 'Not timed yet' : 'Not mapped'; // prettier-ignore
  }
  const lengthText = (s: SF.RallyStage) =>
    !s.lengthM ? '' : (s.type === 'crossover' ? '2 × ' : '') + (typeof Speed !== 'undefined' ? Speed.lengthText(s.lengthM, Speed.distUnitOf(settings())) : `${s.lengthM} m`); // prettier-ignore
  function cardOf(rec: Any, book: Book): SF.GarageStage {
    const v = hardware(rec),
      at = book.tonight?.stages.find(s => s.id === rec.id),
      colour = at?.colour || (at ? Src.colourOf(at as SF.RallyStage) : L.colourOf(rec)),
      why = missing(v);
    return {
      cfg: v.stage,
      line: `${L.typeName(v.stage.type)} · ${L.driven(v.stage)}`,
      art: L.art(v.stage, at ? colour : 'var(--muted)'),
      surface: L.cap(v.stage.surface),
      length: lengthText(v.stage),
      record: L.time(book.record(rec.id, v.variant)?.us).replace('–', ''),
      colour,
      tonight: at ? { stage: at.stage, name: book.tonight!.name } : null,
      device: v.device?.name || '',
      missing: why,
      why: why ? v.issues.find(i => i.level === 'bad' && i.code !== 'unknownInput')?.text || why : ''
    };
  }

  // ---- the sensor test of a stage: the page of the Timing Hardware ----
  async function test(id: string) {
    await StageHwView.load();
    if (!Src.stages().some(s => s.id === id))
      return void Dialog.alert("A rally is open: only its stages can be tested now. Close it on Home to test another one.", { title: 'Not in the rally that is open' }); // prettier-ignore
    StageHwView.startTest(id);
    state.tab = 'settings';
    state.settingsSub = 'hardware';
    state.hwSub = 'test';
    render();
  }

  // ---- the editor ----
  interface Edit {
    item: Any | null;
    draft: Any;
    /** the draft as it was opened or saved */
    was: string;
    rules: ReturnType<typeof RallyFormsLib.open>;
    say: string;
    busy: boolean;
  }
  let ed: Edit | null = null,
    host: HTMLElement | null = null,
    book: Book | null = null,
    leave: () => unknown = () => {};
  const FRESH = { type: 'lapLoop', laps: 3, lanes: 1, scale: '1:32', surface: 'tarmac', splits: 0, overrides: {}, crossoverMode: 'double', crossoverStartLane: '1', finishBy: 'beam' }; // prettier-ignore
  const START = 'run.startType',
    MAX = 'run.maxTimeSec';
  const rulesOf = (draft: Any) =>
    Forms.open({
      fields: [{ key: 'overrides', type: 'rallyrules', scope: 'stage' }],
      // (the start and the max time have their own rows)
      value: () => Object.fromEntries(Object.entries(Rec.flat(draft.overrides)).filter(([p]) => p !== START && p !== MAX)),
      other: k => draft[k],
      refs: {}
    });
  function begin(item: Any | null, preset?: Any) {
    const draft = { ...FRESH, ...(preset || {}), ...JSON.parse(JSON.stringify(item || {})) };
    draft.type ||= 'lapLoop';
    draft.surface = String(draft.surface || 'tarmac').toLowerCase();
    draft.overrides = Rec.flat(draft.overrides);
    ed = { item, draft, was: JSON.stringify(draft), rules: rulesOf(draft), say: '', busy: false };
  }
  const dirty = () => !!ed && JSON.stringify(ed.draft) !== ed.was;
  /** asks before changes are lost; true: the editor may close */
  async function mayLeave(): Promise<boolean> {
    return !dirty() || !!(await Dialog.confirm('Discard your unsaved changes to this stage?', { ok: 'Discard changes', cancel: 'Keep editing', danger: true })); // prettier-ignore
  }
  const close = () => void (ed = null);

  // the words of the mockup's "In plain words"
  function plainWords(v: Hardware): string {
    const s = v.stage,
      run = v.cfg.run,
      splits = s.splits ? ` with ${L.plural(s.splits, 'split beam')}` : '',
      long = lengthText(s) ? `, ${lengthText(s)}` : '',
      b = (t: string) => `<b>${esc(t)}</b>`;
    const what =
      s.type === 'pointToPoint'
        ? `A ${b('point-to-point stage')} on ${s.surface}${long} from the start beam to the finish beam${splits}.`
        : s.type === 'crossover'
          ? `A ${b('two-lane loop with a crossover')} on ${s.surface}${long}. ${s.crossoverMode === 'parallel' ? `Two cars drive at once, a lane each, for ${L.plural(s.laps, 'lap')}.` : `A lap is both lanes: the car crosses over and comes back to the line${s.laps === 1 ? '' : `, ${s.laps} times`}.`}` // prettier-ignore
          : s.type === 'longLoop'
            ? `A ${b('long loop')} on ${s.surface}${long}${splits}: one lap is the whole run.`
            : `A ${b('lap loop')} on ${s.surface}${long} a lap${splits}. A run is ${b(L.plural(s.laps, 'lap'))}.`;
    const start = { standing: 'Cars start standing on the light countdown', flying: 'Cars start flying: the clock starts at the first crossing', power: 'The clock starts when the track gets power', manual: 'The clock is started by hand' }[run.startType]; // prettier-ignore
    const end = s.finishByHand ? 'the desk stops it' : s.type === 'pointToPoint' || s.startFinish ? 'it stops at the finish beam' : `it stops at the line after the last lap`; // prettier-ignore
    const max = ` or at ${run.maxTimeSec} s (${Object.hasOwn(Rec.flat(s.overrides), MAX) ? 'its own max time' : 'rulebook'})`;
    const by = v.device
      ? ` Timed by ${b(v.device.name)}: ${v.roles.map(r => r.label.toLowerCase()).join(', ')}.`
      : ' Nothing times it yet.';
    return `${what} ${start}; ${end},${max}.${by}`;
  }

  const row = (title: string, text: string, control: string, cls = '') =>
    `<div class="ss-row${cls ? ' ' + cls : ''}"><span class="ss-t"><b>${esc(title)}</b><small>${text}</small></span><span class="ss-ctl">${control}</span></div>`; // prettier-ignore
  const step = (key: string, value: unknown, o: { min?: number; max?: number; by?: number; label: string; unit?: string; off?: boolean }) =>
    `<span class="ss-step${o.off ? ' off' : ''}"><button type="button" class="ss-stepb" data-step="${key}" data-by="${-(o.by ?? 1)}" aria-label="Less"${o.off ? ' disabled' : ''}>−</button><input type="number" data-f="${key}" value="${esc(value)}"${o.min !== undefined ? ` min="${o.min}"` : ''}${o.max !== undefined ? ` max="${o.max}"` : ''} step="any" aria-label="${esc(o.label)}"${o.off ? ' disabled' : ''}><button type="button" class="ss-stepb" data-step="${key}" data-by="${o.by ?? 1}" aria-label="More"${o.off ? ' disabled' : ''}>+</button></span>${o.unit ? `<span class="ss-unit">${esc(o.unit)}</span>` : ''}`; // prettier-ignore
  const sw = (key: string, on: boolean, label: string) => `<input type="checkbox" class="ss-switch" data-f="${key}"${on ? ' checked' : ''} aria-label="${esc(label)}">`; // prettier-ignore

  // the big drawing: every sensor where the car meets it
  const ROAD = 'M40 140 C150 140 140 70 250 78 S360 140 430 104 S520 30 600 38 S690 40 720 30';
  const LOOP = 'M150 34 H610 a52 52 0 0 1 0 104 H430 q-40 0 -60 -22 q-18 -22 -60 -22 H150 a30 30 0 0 1 0 -60 Z';
  const CROSS = 'M90 86 C90 20 300 20 380 86 S670 152 670 86 S460 20 380 86 S90 152 90 86 Z';
  const SPOTS = [[262, 79], [512, 52], [345, 118], [600, 38], [160, 118], [430, 104], [210, 86], [560, 42], [300, 92]]; // prettier-ignore
  const ROUND = [[610, 34], [500, 138], [310, 94], [662, 86], [220, 34], [370, 116], [560, 138], [150, 94], [440, 34]]; // prettier-ignore
  function big(v: Hardware): string {
    const s = v.stage,
      line = s.type === 'crossover' ? CROSS : s.startFinish ? ROAD : LOOP,
      n = v.roles.length;
    const at = v.roles.map((_, i): [number, number] =>
      s.startFinish
        ? i === 0
          ? [48, 140]
          : i === n - 1
            ? [712, 32]
            : (SPOTS[i - 1] as [number, number])
        : s.type === 'crossover'
          ? i
            ? [250, 122]
            : [250, 48]
          : i === 0
            ? [380, 34]
            : (ROUND[i - 1] as [number, number])
    );
    // (the splits stand in driving order, whichever of the places they got)
    if (s.startFinish) at.splice(1, n - 2, ...at.slice(1, n - 1).sort((a, b) => a[0] - b[0]));
    const seen = !!v.source?.tested;
    const marks = v.roles.map((r, i) => { const [x, y] = at[i], low = y > 100 && s.startFinish, side = s.type === 'crossover' && !i, tx = side ? x + 10 : x, by = side ? 30 : low ? 40 : 38, how = side ? 'start' : 'middle'; return `<line x1="${x}" y1="${y - 22}" x2="${x}" y2="${y + 22}" stroke="var(--ink)" stroke-width="2.5" stroke-dasharray="4 3"/><circle cx="${x}" cy="${y - 27}" r="5" fill="${r.input ? (seen ? '#3ecf8e' : 'var(--muted)') : '#f2b705'}"/><text x="${tx}" y="${y + by}" text-anchor="${how}">${esc(r.label)}</text><text class="m" x="${tx}" y="${y + by + 14}" text-anchor="${how}">${esc(r.where || r.input || 'no sensor')}</text>`; }).join(''); // prettier-ignore
    return `<div class="lib-big"><svg viewBox="0 0 760 200" role="img" aria-label="The sensors of this stage: ${esc(v.roles.map(r => r.label).join(', '))}"><path d="${line}" fill="none" stroke="color-mix(in srgb,var(--ink) 14%,transparent)" stroke-width="22" stroke-linecap="round"/><path d="${line}" fill="none" stroke="${colour()}" stroke-width="4" stroke-linecap="round"/>${marks}</svg></div>`; // prettier-ignore
  }
  const tonightAt = () => (ed?.item && book?.tonight?.stages.find(s => s.id === ed!.item.id)) || null;
  const colour = () => (L.HEX.test(ed!.draft.colour || '') ? ed!.draft.colour : tonightAt() ? Src.colourOf(tonightAt() as SF.RallyStage) : 'var(--accent)'); // prettier-ignore

  const clock = (t: number) => {
    const d = new Date(t),
      hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    return d.toDateString() === new Date().toDateString() ? hm : L.day(t);
  };
  function sensors(v: Hardware): string {
    const saved = !!ed!.item,
      seen = v.source?.tested ? `<span class="lib-seen">Seen ${esc(clock(v.source.tested))}</span>` : '<span class="lib-seen no">Not tested yet</span>',
      pin = (text: string, sub: string, none = false) => `<button type="button" class="lib-pin${none ? ' none' : ''}" data-do="source"${saved ? '' : ' disabled'} aria-haspopup="dialog">${esc(text)}${sub ? ` <span>${esc(sub)}</span>` : ''}</button>`, // prettier-ignore
      go = `<button type="button" class="btn sm ghost" data-do="test"${saved ? '' : ' disabled'}>Test</button>`,
      dev = v.device,
      dot = (r: SF.RallyRoleAt) => (r.role === 'start' ? '#fff' : r.role === 'finish' ? 'var(--ink)' : r.role === 'lap' ? colour() : 'var(--muted)'); // prettier-ignore
    const roles = v.roles.map(r => { const d = r.device && Devices.get(r.device); return `<tr><td><span class="lib-role"><i style="--rc:${dot(r.at)}"></i>${esc(r.label)}</span></td><td>${r.input ? pin(d ? d.name : 'A device that is gone', r.where || r.input) : pin('Choose a sensor', '', true)}</td><td>${r.input ? seen : '<span class="lib-seen bad">Not mapped</span>'}</td><td class="lib-n">${go}</td></tr>`; }).join(''); // prettier-ignore
    const out = v.source?.outputs || {},
      flying = v.cfg.run.startType !== 'standing',
      power = !!dev && StageLimits.relay(v),
      outputs = [
        ['Start lights', out.lights ? dev!.name : flying ? 'Not used with this start' : 'On the screen', !!out.lights],
        ['Stage power relay', power ? dev!.name : 'Not switched by the app', power],
        ['Marshal button', out.marshal ? dev!.name : 'None: the key of the desk', !!out.marshal]
      ].map(([a, t, on]) => `<tr><td><span class="lib-role">${esc(a)}</span></td><td>${pin(String(t), '', !on)}</td><td>${on ? '' : '<span class="lib-dim">–</span>'}</td><td class="lib-n">${on ? go : ''}</td></tr>`).join(''); // prettier-ignore
    const off = away(v),
      problems = off ? [{ level: 'warn', text: `${dev!.name} is not connected: what it times cannot be checked now` }] : v.issues.filter(i => i.code !== 'notTested' && i.code !== 'noSource'), // prettier-ignore
      say = saved ? '' : '<p class="ss-note">Save the stage first; then choose what times it.</p>';
    return `${big(v)}<div class="lib-box lib-scroll"><table class="lib-roles"><thead><tr><th>Role</th><th>Timing input</th><th>Last test</th><th></th></tr></thead><tbody>${roles}<tr><td colspan="4" class="lib-eye">Outputs (optional)</td></tr>${outputs}<tr><td><span class="lib-role">Keyboard backup</span></td><td colspan="3"><span class="lib-mono">${esc(v.key || 'No key')}</span> <span class="lib-dim">at every beam, when its source does not answer</span></td></tr></tbody></table></div>${problems.length ? `<div class="lib-warn${problems.some(i => i.level === 'bad') ? ' bad' : ''}">${ico('alert', 15)}<span>${problems.map(i => esc(i.text) + '.').join('<br>')}</span></div>` : ''}${say}<div class="lib-row"><button type="button" class="btn" data-do="source"${saved ? '' : ' disabled'}>${v.device ? 'Change what times it…' : 'Choose what times it…'}</button><button type="button" class="btn" data-do="test"${saved && v.source ? '' : ' disabled'}>${ico('timing', 15)}Test this stage</button></div>`; // prettier-ignore
  }

  // the records of the way the stage is driven now
  function records(v: Hardware): string {
    const id = ed!.item?.id;
    if (!id || !book) return '<p class="ss-note">Records appear here after the first rally on this stage.</p>';
    const all = book.record(id, v.variant),
      classes: Any[] = state.refs.raceclasses || [],
      list = classes.map(c => ({ c, r: book!.record(id, v.variant, c.id) })),
      gone = book.current.filter(r => r.stageId === id && r.variant === v.variant && r.classId && !classes.some(c => c.id === r.classId));
    const card = (badge: string, r: SF.RallyRecordRow | null) =>
      `<button type="button" class="lib-rpc" data-do="record" data-class="${esc(r?.classId || '')}"${r ? '' : ' disabled'}>${badge}<b class="${r ? 'gold' : ''}">${L.time(r?.us)}</b><small>${r ? esc([r.driverName, r.carName, L.day(r.wall), all && r.runId === all.runId && r.eventId === all.eventId && r.classId ? 'overall' : ''].filter(Boolean).join(' · ')) : 'No time in this class yet'}</small></button>`; // prettier-ignore
    const others = book.variants(id).filter(x => x !== v.variant);
    return `<div class="lib-rpcs">${list.map(x => card(L.badge(x.c), x.r)).join('')}${gone.map(r => card(L.badge({ name: r.className }), r)).join('')}</div>${others.length ? `<p class="ss-note">Records of another way of driving are kept in the Record Book: ${esc(others.map(L.variantText).join('; '))}.</p>` : ''}`; // prettier-ignore
  }

  function html(): string {
    const e = ed!,
      d = e.draft,
      v = hardware({ ...d, id: e.item?.id || '' }),
      s = v.stage,
      at = tonightAt(),
      flat = Rec.flat(d.overrides),
      own = Object.hasOwn(flat, MAX),
      ds = !!v.device && DeviceFacts.needsFlying(v.device.facts, Src.startOf(Rec.stageOf(d))),
      stats = e.item && book ? book.stageStats(e.item.id) : null,
      extra = Object.keys(flat).filter(p => p !== START && p !== MAX).length,
      why = missing(v),
      ready = v.level === 'ok',
      picture = typeof d.picture === 'string' ? d.picture : '',
      code = String(d.code || '').trim() || String(d.name || '?').split(/[^\p{L}\p{N}]+/u).map(w => w[0] || '').join('').slice(0, 3).toUpperCase(), // prettier-ignore
      before = e.item ? hardware(e.item).variant : '',
      moved = !!before && before !== v.variant && !!book?.variants(e.item.id).includes(before);
    const state = !String(d.name || '').trim()
      ? 'Give it a name'
      : why || (ready ? 'Ready to time' : away(v) ? `${v.device!.name} is not connected` : v.issues[0]?.text || '');
    const ri = (id: string, icon: string, title: string, text: string, w = '') =>
      `<button type="button" class="lib-ri" data-to="${id}">${ico(icon, 17)}<span><b>${title}</b><small>${esc(text)}</small></span>${w ? `<span class="w ${w === 'Set' ? 'set' : w === 'Missing' ? 'miss' : 'chg'}">${w}</span>` : ''}</button>`; // prettier-ignore
    const lines = [L.typeName(s.type), lengthText(s), s.surface].filter(Boolean).join(' · ');
    const rail = `<nav class="lib-rail" aria-label="The parts of this stage"><p class="lib-rl">This stage</p>${ri('stage', 'pin', 'The stage', lines, d.name && d.length ? 'Set' : 'Missing')}${ri('start', 'flag', 'Start &amp; finish', `${L.START[v.cfg.run.startType]} · ${s.finishByHand ? 'by hand' : s.startFinish ? 'finish beam' : 'at the line'}`, 'Set')}${ri('sensors', 'timing', 'Sensors', why ? why : `${L.plural(v.roles.length, 'role')} · ${v.source?.tested ? 'seen ' + clock(v.source.tested) : 'not tested yet'}`, why ? 'Missing' : 'Set')}${ri('max', 'clock', 'Max time', own ? `Its own · ${flat[MAX]} s` : `From the rulebook · ${v.cfg.run.maxTimeSec} s`, own ? 'Own' : '')}<p class="lib-rl two">Only if you need it</p>${ri('rules', 'rules', 'Other rules', extra ? `${L.plural(extra, 'rule')} of its own` : 'As the rulebook', extra ? 'Own' : '')}${ri('art', 'layers', 'Artwork', picture ? 'A picture' : `Code badge ${code}`)}${ri('records', 'star', 'Records per class', book && e.item ? `${book.current.filter(r => r.stageId === e.item.id && r.variant === v.variant && r.classId).length} classes · ${L.time(book.record(e.item.id, v.variant)?.us)} overall` : 'None yet')}${stats?.runs ? `<div class="lib-used">Raced on<br><b>${L.count(stats.runs)} ${stats.runs === 1 ? 'run' : 'runs'} · ${stats.events} ${stats.events === 1 ? 'rally' : 'rallies'}</b>${book!.record(e.item.id, v.variant) ? `<br>Record ${L.time(book!.record(e.item.id, v.variant)!.us)} · ${esc(book!.record(e.item.id, v.variant)!.driverName)}` : ''}</div>` : ''}</nav>`; // prettier-ignore
    const sec = (id: string, icon: string, title: string, ask: string, body: string, right = '') =>
      `<section class="lib-sec" id="lib-s-${id}"><div class="lib-sech"><span class="lib-si">${ico(icon, 18)}</span><div><strong>${title}</strong><small>${ask}</small></div>${right ? `<span class="lib-r">${right}</span>` : ''}</div>${body}</section>`; // prettier-ignore
    const loops = s.type === 'lapLoop' || s.type === 'crossover',
      unit = typeof Speed !== 'undefined' && Speed.distUnitOf(settings()) === 'ft' ? 'ft' : 'm',
      shown = d.length === undefined || d.length === '' ? '' : unit === 'ft' ? Speed.lengthTyped(d.length, 'ft') : d.length,
      where = { lapLoop: 'One lap, along the slot.', pointToPoint: 'Start beam to finish beam, along the slot.', crossover: 'One lap of one lane, along the slot. Both lanes together are twice that.', longLoop: 'One lap, along the slot.' }[s.type]; // prettier-ignore
    const theStage = `<div class="lib-types" role="radiogroup" aria-label="Kind of stage">${L.TYPES.map(t => `<button type="button" role="radio" class="lib-kcard${s.type === t.id ? ' on' : ''}" aria-checked="${s.type === t.id}" data-type="${t.id}">${L.art({ type: t.id, splits: t.id === 'pointToPoint' ? 2 : 0 }, s.type === t.id ? colour() : 'var(--muted)')}<b>${t.name}</b><small>${t.hint}</small></button>`).join('')}</div>
<div class="ss-sheet">${row('Name', 'As people say it.', `<input type="text" class="lib-in" data-f="name" maxlength="80" value="${esc(d.name || '')}" aria-label="Name">`)}
${loops ? row(s.type === 'crossover' ? 'Laps' : 'Laps', s.type === 'crossover' && s.crossoverMode === 'double' ? 'Double laps: both lanes once.' : 'How many laps a run is.', step('laps', d.laps ?? s.laps, { min: 1, max: 999, label: 'Laps', unit: s.type === 'crossover' && s.crossoverMode === 'double' ? 'double laps' : 'laps' })) : row('Laps', s.type === 'longLoop' ? 'A long loop is one lap.' : 'A point-to-point is one run from start to finish.', step('laps', 1, { label: 'Laps', off: true }), 'ss-off')}
${row('Length', where, step('length', shown, { min: 0, by: 0.1, label: 'Length', unit: s.type === 'crossover' ? `${unit} a lane` : unit }))}
${
  s.type === 'crossover'
    ? row(
        'The two lanes',
        'One car crosses over and drives both lanes. Or two cars at once, a lane and a clock each.',
        L.seg(
          'crossoverMode',
          [
            ['double', 'One car, both lanes'],
            ['parallel', 'Two cars, a lane each']
          ],
          s.crossoverMode,
          'The two lanes'
        )
      ) +
      (s.crossoverMode === 'double'
        ? row(
            'The car starts on',
            'The lane at the start line.',
            L.seg(
              'crossoverStartLane',
              [
                ['1', 'Lane 1'],
                ['2', 'Lane 2']
              ],
              String(s.crossoverStartLane),
              'The car starts on'
            )
          )
        : '')
    : row('Lanes', 'One car at a time, so one lane is driven.', '<span class="lib-mono">1</span>')
}
${row(
  'Surface',
  'Shown on screens; used by the tyres when that game system is on.',
  L.seg(
    'surface',
    L.SURFACES.map((x): [string, string] => [x, L.cap(x)]),
    s.surface,
    'Surface'
  )
)}
${s.type === 'crossover' ? '' : row('Split beams', 'Extra beams between start and finish, for split times.', step('splits', s.splits, { min: 0, max: 9, label: 'Split beams' }))}
${s.splits ? row('Names of the splits', 'Empty: Split 1, Split 2.', `<span class="lib-splits">${Array.from({ length: s.splits }, (_, i) => `<input type="text" class="lib-in sm" data-split="${i}" maxlength="24" value="${esc((d.splitNames || [])[i] || '')}" placeholder="Split ${i + 1}" aria-label="Name of split ${i + 1}">`).join('')}</span>`) : ''}
${row('Scale', 'For the speed at scale.', `<input type="text" class="lib-in sm" data-f="scale" maxlength="12" value="${esc(d.scale || '')}" aria-label="Scale">`)}</div>`;
    const startStop = `<div class="ss-sheet">${row('Start type', ds ? `${esc(v.device!.name)} cannot do the start of this stage: it has a flying start while it times it.` : v.source?.flying ? `A flying start is set for ${esc(v.device?.name || 'its source')}. Take that tick off under Sensors first, in the window of what times this stage.` : 'Standing: lights count down, the clock starts at green.', L.seg('start', (['standing', 'flying', 'power', 'manual'] as const).map((x): [string, string, boolean] => [x, L.START[x], (ds || !!v.source?.flying) && x !== 'flying']), v.cfg.run.startType, 'Start type'))}
${s.type === 'longLoop' ? row('A start and a finish beam', 'Off: one lap line starts and ends the run.', sw('startFinish', d.startFinish === 'yes', 'A start and a finish beam')) : ''}
${row('Finish', 'Stopping by hand is always there as a fallback.', L.seg('finishBy', [['beam', s.startFinish ? 'At the finish beam' : 'At the line'], ['hand', 'Stopped by hand']], s.finishByHand ? 'hand' : 'beam', 'Finish'))}</div>`; // prettier-ignore
    const max = `<div class="ss-sheet">${row('Own max time for this stage', `Off: the max time of the rulebook (Default rulebook: ${Rules.resolve(null).cfg.run.maxTimeSec} s).`, sw('ownMax', own, 'Own max time for this stage'))}${row('Max time', 'The run ends by itself here.', step('max', own ? flat[MAX] : v.cfg.run.maxTimeSec, { min: 10, max: 7200, by: 5, label: 'Max time', unit: 's', off: !own }), own ? 'ss-sub' : 'ss-sub ss-off')}</div>`; // prettier-ignore
    const art = `<div class="lib-artrow"><div class="lib-artbox">${picture ? `<img src="${esc(picture)}" alt="">` : `<span class="lib-code" style="--sc:${colour()}">${at ? L.number({ stage: at.stage, colour: colour() }) : ''}${esc(code)}</span>`}</div><div class="ss-sheet">${row('Code', 'Two or three letters on the coloured badge. Used when there is no picture.', `<input type="text" class="lib-in xs" data-f="code" maxlength="3" value="${esc(d.code || '')}" placeholder="${esc(code)}" aria-label="Code">`)}${row('Colour', 'Marks this stage on every screen.', `<span class="lib-sw" role="group" aria-label="Colour">${Src.COLOURS.map(c => `<button type="button" style="--c:${c}" class="${String(d.colour || '').toLowerCase() === c ? 'on' : ''}" data-colour="${c}" aria-label="${c}" aria-pressed="${String(d.colour || '').toLowerCase() === c}"></button>`).join('')}<input type="color" data-f="colour" value="${L.HEX.test(d.colour || '') && d.colour.length === 7 ? d.colour : '#8a93a0'}" aria-label="Another colour"></span>`)}${row('Stage map', 'A picture or drawing of the stage, for the TV and the results.', `<button type="button" class="btn sm" data-do="picture">${ico('layers', 14)}Choose a picture…</button>${picture ? '<button type="button" class="btn sm ghost" data-do="nopicture">Remove</button>' : '<span class="ss-unit">none</span>'}`)}</div></div><label class="lib-notes">Notes<textarea data-f="notes" rows="2" maxlength="2000">${esc(d.notes || '')}</textarea></label>`; // prettier-ignore
    return `<div class="rh lib lib-ed" style="--c:${colour()}"><header class="lib-hd"><span class="lib-hdart">${L.stagePicture(s, colour(), picture)}</span><div class="lib-hdt"><span class="lib-eye">Stage${at ? ` · in tonight's rally as stage ${at.stage}` : e.item ? '' : ' · new'}</span><h3>${esc(d.name || 'New stage')}</h3><div class="lib-pills">${[L.typeName(s.type), L.cap(s.surface), L.driven(s), lengthText(s), L.START[v.cfg.run.startType], v.device?.name || ''].filter(Boolean).map((t, i) => `<span${i ? '' : ' class="k"'}>${esc(t)}</span>`).join('')}</div></div><span class="lib-ready${ready && d.name ? '' : ' off'}">${esc(state)}</span></header>
<div class="lib-body">${rail}<div class="lib-main" data-parts="2"><div class="lib-say"><span class="lib-si">${ico('say', 18)}</span><div><b>In plain words</b><p>${plainWords(v)}</p></div></div>
${sec('stage', 'pin', 'The stage', 'How is it driven?', theStage)}${sec('start', 'flag', 'Start &amp; finish', 'How does the clock start and stop?', startStop)}
${sec('sensors', 'timing', 'Sensors', 'Which input plays which part?', sensors(v), `<span class="lib-ready${why ? ' off' : ''}">${why ? esc(why) : 'Every role mapped'}</span>`)}
${sec('max', 'clock', 'Max time', 'When does a run end on its own?', max)}${sec('rules', 'rules', 'Other rules of this stage', 'Only what differs from the rulebook.', `<div class="lib-box lib-pad">${e.rules.html(e.rules.fields[0])}</div>`)}
${sec('art', 'layers', 'Artwork', 'What the hall TV shows for this stage', art)}${sec('records', 'star', 'Records per class', 'From rallies; practice is kept apart', records(v))}</div></div>
<footer class="lib-foot"><span class="def">${moved ? `<span class="lib-warntext">Records count per type, laps, start and length. ${esc(L.variantText(v.variant))} begins a new list; the old one stays in the Record Book.</span>` : esc(e.say) || (stats?.runs ? `${L.count(stats.runs)} ${stats.runs === 1 ? 'run' : 'runs'} recorded on this stage.` : 'No run on this stage yet.')}</span>${e.item ? '<button type="button" class="btn ghost" data-do="more" aria-haspopup="menu">More…</button>' : ''}<button type="button" class="btn" data-do="cancel">${dirty() ? 'Cancel' : 'Close'}</button><button type="button" class="btn primary" data-do="save"${e.busy || !String(d.name || '').trim() ? ' disabled' : ''}>Save stage</button></footer></div>`; // prettier-ignore
  }

  // draws it again, and leaves the keyboard and the page where they were
  function draw() {
    if (!host || !ed || !host.isConnected) return;
    const on = document.activeElement as HTMLElement | null,
      inside = !!on && host.contains(on),
      key =
        inside &&
        (['f', 'split', 'step', 'type', 'seg', 'do', 'to', 'colour', 'rv', 'ra'] as const).find(k => on!.dataset[k] !== undefined),
      sel = key && `[data-${key}="${CSS.escape(on!.dataset[key]!)}"]${on!.dataset.v ? `[data-v="${CSS.escape(on!.dataset.v)}"]` : ''}${on!.dataset.by ? `[data-by="${on!.dataset.by}"]` : ''}`, // prettier-ignore
      top = document.scrollingElement?.scrollTop;
    host.innerHTML = html();
    if (sel) host.querySelector<HTMLElement>(sel)?.focus({ preventScroll: true });
    if (top !== undefined && document.scrollingElement) document.scrollingElement.scrollTop = top;
  }

  const over = (path: string, v: unknown) => {
    const o = { ...ed!.draft.overrides };
    if (v === undefined) delete o[path];
    else o[path] = v;
    ed!.draft.overrides = o;
  };
  const LIMITS: Record<string, [number, number]> = { laps: [1, 999], splits: [0, 9], max: [10, 7200], length: [0, 100000] };
  function put(key: string, raw: Any) {
    const d = ed!.draft;
    if (LIMITS[key]) {
      const n = Number(String(raw).replace(',', '.')),
        [min, max] = LIMITS[key];
      if (raw === '' && key === 'length') return void (d.length = '');
      if (raw === '' || !Number.isFinite(n)) return;
      let x = Math.min(max, Math.max(min, key === 'length' ? Math.round(n * 1000) / 1000 : Math.round(n)));
      if (key === 'length' && Speed.distUnitOf(settings()) === 'ft') x = Speed.lengthKept(x, 'ft');
      if (key === 'max') over(MAX, x);
      else d[key] = x;
    } else if (key === 'ownMax') over(MAX, raw ? Rules.resolve(null).cfg.run.maxTimeSec : undefined);
    else if (key === 'start') over(START, raw === Rules.resolve(null).cfg.run.startType ? undefined : raw);
    else if (key === 'startFinish') d.startFinish = raw ? 'yes' : '';
    else if (key === 'code')
      d.code = String(raw).replace(/[^\p{L}\p{N}]/gu, '').slice(0, 3).toUpperCase(); // prettier-ignore
    else d[key] = String(raw);
  }
  function change(ev: Event) {
    const t = ev.target as HTMLInputElement;
    if (!ed) return;
    const rf = t.closest<HTMLElement>('[data-rf]');
    if (rf && t.dataset.rv !== undefined) {
      ed.rules.act(rf.dataset.rf!, t.dataset.rv, t.type === 'checkbox' ? t.checked : t.value);
      return rulesBack();
    }
    if (t.dataset.split !== undefined) {
      const l = Array.from({ length: Number(ed.draft.splits) || 0 }, (_, i) => String((ed!.draft.splitNames || [])[i] || ''));
      l[Number(t.dataset.split)] = t.value.trim();
      ed.draft.splitNames = l;
    } else if (t.dataset.f) put(t.dataset.f, t.type === 'checkbox' ? t.checked : t.value);
    else return;
    draw();
  }
  function rulesBack() {
    const own = Rec.flat(ed!.draft.overrides),
      keep = Object.fromEntries([START, MAX].filter(p => Object.hasOwn(own, p)).map(p => [p, own[p]]));
    ed!.draft.overrides = { ...keep, ...(ed!.rules.value(ed!.rules.fields[0]) as Any) };
    draw();
  }
  async function choosePicture() {
    const file = await new Promise<File | null>(done => {
      const i = document.createElement('input');
      i.type = 'file';
      i.accept = 'image/*';
      i.onchange = () => done(i.files?.[0] || null);
      i.click();
    });
    if (!file || !ed) return;
    try {
      ed.draft.picture = await resizeImage(file, 1024);
      draw();
    } catch (e: unknown) {
      void Dialog.alert('This picture could not be read: ' + (e as Error).message);
    }
  }
  async function save(): Promise<boolean> {
    const e = ed;
    if (!e || e.busy || !String(e.draft.name || '').trim()) return false;
    e.busy = true;
    const { id: _id, revision: _revision, ...d } = e.draft,
      type = d.type as SF.RallyStage['type'],
      out = { ...d, name: String(d.name).trim(), lanes: type === 'crossover' ? 2 : 1 };
    try {
      const saved = e.item ? await app().update('tracks', e.item.id, out) : await app().add('tracks', out);
      const item = (saved && saved.id ? saved : null) || (await app().list('tracks')).find((t: Any) => t.id === e.item?.id || t.name === out.name); // prettier-ignore
      e.busy = false;
      if (out.picture !== e.item?.picture) void root.RallyArt?.load();
      await StageHwView.load();
      if (ed !== e) return true;
      const first = !e.item;
      begin(item);
      if (!first) {
        close();
        leave();
        return true;
      }
      ed!.say = 'Saved. Now choose what times it.';
      draw();
      host?.querySelector('#lib-s-sensors')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
      return true;
    } catch (x: unknown) {
      e.busy = false;
      draw();
      await Dialog.alert('The stage was not saved: ' + (x as Error).message);
      return false;
    }
  }
  async function act(what: string, b: HTMLElement): Promise<unknown> {
    const e = ed!;
    switch (what) {
      case 'cancel':
        if (!(await mayLeave())) return;
        close();
        return leave();
      case 'save':
        return void (await save());
      case 'picture':
        return choosePicture();
      case 'nopicture':
        e.draft.picture = '';
        return draw();
      case 'record':
        if (!(await mayLeave())) return;
        close();
        return void LibraryPages.go('records', { stageId: e.item.id, classId: b.dataset.class || '' });
      case 'source':
        if (dirty() && !(await savedFirst('what times it'))) return;
        return StageHwView.source(ed!.item.id, draw);
      case 'test':
        if (dirty() && !(await savedFirst('its test'))) return;
        close();
        return test(e.item.id);
      case 'more':
        return void garageMenu(b, [{ act: 'duplicate', label: 'Duplicate' }, { act: 'form', label: 'Every field…' }, '-', { act: 'delete', label: 'Delete…', danger: true }], a => void more(a)); // prettier-ignore
      default:
        return undefined;
    }
  }
  // the hardware goes by the stage as it is saved
  async function savedFirst(what: string): Promise<boolean> {
    if (!(await Dialog.confirm(`Save the changes to this stage first?\n\nThe sensors go by the stage as it is saved.`, { title: 'Before ' + what, ok: 'Save and go on' }))) return false; // prettier-ignore
    const e = ed!,
      { id: _id, revision: _revision, ...d } = e.draft;
    try {
      const saved = await app().update('tracks', e.item.id, { ...d, lanes: d.type === 'crossover' ? 2 : 1 });
      await StageHwView.load();
      begin(saved && saved.id ? saved : { ...e.item, ...d });
      draw();
      return true;
    } catch (x: unknown) {
      await Dialog.alert('The stage was not saved: ' + (x as Error).message);
      return false;
    }
  }
  async function more(a: string) {
    const item = ed!.item;
    if (!(await mayLeave())) return;
    if (a === 'duplicate') {
      begin(null, setupCopyData(item, await app().list('tracks')));
      ed!.was = '';
      return draw();
    }
    close();
    await leave();
    if (a === 'form') return openForm('tracks', item, { plain: true });
    if (a === 'delete') await manager?.act?.('delete', item, item);
  }
  function click(ev: MouseEvent) {
    const b = (ev.target as HTMLElement).closest('button');
    if (!b || b.disabled || !ed) return;
    const x = b.dataset,
      rf = b.closest('[data-rf]') as HTMLElement | null;
    if (rf && x.ra !== undefined) {
      ed.rules.act(rf.dataset.rf!, x.ra, null);
      return rulesBack();
    }
    if (x.to) return void host!.querySelector('#lib-s-' + x.to)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    if (x.do) return void act(x.do, b);
    if (x.type) {
      ed.draft.type = x.type;
      if (x.type === 'crossover' && Number(ed.draft.laps) === 3 && !ed.item) ed.draft.laps = 2;
    } else if (x.seg) put(x.seg, x.v);
    else if (x.colour) ed.draft.colour = x.colour;
    else if (x.step) {
      const now = Number(host!.querySelector<HTMLInputElement>(`input[data-f="${x.step}"]`)?.value) || 0;
      put(x.step, Math.round((now + Number(x.by)) * 1000) / 1000);
    } else return;
    draw();
  }

  let opened = 0;
  /** draws the open editor in a box; done: called when it closes */
  function mount(box: HTMLElement, b: Book, done: () => unknown) {
    host = box;
    book = b;
    leave = done;
    // (always a new page: two sections a frame, from the top)
    if (root.LibraryDraw) root.LibraryDraw.put(box, 'stage editor ' + ++opened, html());
    else box.innerHTML = html();
    box.onclick = ev => click(ev as MouseEvent);
    box.onchange = change;
    box.onkeydown = null;
    box.onsubmit = null;
  }

  const api = { hardware, missing, cardOf, test, begin, mount, mayLeave, close, plainWords, open: () => !!ed, draft: () => ed?.draft, lengthText }; // prettier-ignore
  root.LibraryStages = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var LibraryStages: typeof LibraryStagesLib;
