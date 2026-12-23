// The form fields of the rally records (SlotForge Rally): a rule of a rulebook, the rules a stage or a rally has of its own, the sensors a stage needs, the
// names of its splits, the named setups of a car, and the stages, classes, entries, groups and rotation of a rally. The generic form (database.ts) opens
// one of these per form and gives it its clicks and changes; the value of every field is kept here, in the shape the engine has (rallyrecords.ts).
// Pure but for wire-free HTML: html() makes it, act() changes the value, so it can be tested without a page.
const RallyFormsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const Rules: typeof RallyRulebookLib = node ? require!('./rally/rulebook.js') : root.RallyRulebook;
  const S: typeof RallyStageLib = node ? require!('./rally/stage.js') : root.RallyStage;
  const Ev: typeof RallyEventLib = node ? require!('./rally/event.js') : root.RallyEvent;
  const Rot: typeof RallyRotationLib = node ? require!('./rally/rotation.js') : root.RallyRotation;
  const Rec: typeof RallyRecordsLib = node ? require!('./rallyrecords.js') : root.RallyRecords;
  type Any = any; // any: a value of a record as the form keeps it, by the kind of the field
  const KINDS = ['rallyrule', 'rallyrules', 'rallyroles', 'rallysplits', 'rallysetups', 'rallystages', 'rallyclasses', 'rallyentries', 'rallyplan', 'rallypower', 'rallystart', 'rallystate']; // prettier-ignore
  const has = (type: unknown) => KINDS.includes(String(type));
  const esc = (s: unknown) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  const copy = <T>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
  const list = (v: unknown): Any[] => (Array.isArray(v) ? v : []);
  const isObj = (v: unknown): v is Record<string, Any> => !!v && typeof v === 'object' && !Array.isArray(v);
  const STATES: Record<string, string> = { setup: 'Being prepared', checkin: 'Check-in', running: 'Running', provisional: 'Provisional results', final: 'Final' }; // prettier-ignore
  const CHECKIN: [string, string][] = [
    ['notYet', 'Not yet'],
    ['in', 'Checked in'],
    ['dns', 'No show'],
    ['wd', 'Withdrawn']
  ];

  const option = (v: unknown, label: unknown, now: unknown) => `<option value="${esc(v)}"${String(v ?? '') === String(now ?? '') ? ' selected' : ''}>${esc(label)}</option>`; // prettier-ignore
  const button = (act: string, label: string, more = '', name = '') => `<button type="button" class="btn sm" data-ra="${esc(act)}"${name ? ` aria-label="${esc(name)}" title="${esc(name)}"` : ''}${more}>${label}</button>`; // prettier-ignore
  // an input that writes to `at` of its field (the act 'set')
  const input = (at: string, v: unknown, o: { type?: string; label: string; min?: number; max?: number; step?: number | 'any'; size?: number; hold?: string }) =>
    `<input data-rv="${esc(at)}" type="${o.type || 'text'}" value="${esc(v)}" aria-label="${esc(o.label)}"${o.min !== undefined ? ` min="${o.min}"` : ''}${o.max !== undefined ? ` max="${o.max}"` : ''}${o.type === 'number' ? ` step="${o.step ?? 'any'}"` : ''}${o.size ? ` size="${o.size}"` : ''}${o.hold ? ` placeholder="${esc(o.hold)}"` : ''}>`; // prettier-ignore
  const select = (at: string, options: string, label: string) =>
    `<select data-rv="${esc(at)}" aria-label="${esc(label)}">${options}</select>`;
  const tick = (at: string, on: boolean, label: string) => `<label class="inline"><input type="checkbox" data-rv="${esc(at)}"${on ? ' checked' : ''}> ${esc(label)}</label>`; // prettier-ignore

  // ---- one rule: its control by the type the engine gives it, and what was typed as the engine's value ----
  // at: where the value goes ('' for the field itself, or the path of the rule in a list of rules)
  function ruleHtml(f: SF.RallyRuleField, v: Any, at: string, refs: SF.RallyFormRefs): string {
    const p = (x: string) => (at ? at + '|' + x : x),
      unit = f.unit ? ` <span class="muted">${esc(f.unit)}</span>` : '';
    switch (f.type) {
      case 'bool':
        return select(p(''), option('true', 'Yes', String(v)) + option('false', 'No', String(v)), f.label);
      case 'enum':
        return select(p(''), (f.options || []).map(([k, l]) => option(k, l, v)).join(''), f.label);
      case 'int':
      case 'num':
        return input(p(''), v, { type: 'number', label: f.label, min: f.min, max: f.max, step: f.type === 'int' ? 1 : 'any' }) + unit;
      case 'pair':
      case 'numbers': {
        const l = list(v);
        return (
          l.map((n, i) => input(p('n' + i), n, { type: 'number', label: `${f.label} ${i + 1}`, min: f.min, max: f.max })).join(f.type === 'pair' ? ' to ' : ' ') + unit + (f.type === 'numbers' && !f.length ? ' ' + button(p('more'), '+', '', 'One more') + (l.length > 1 ? button(p('less'), '−', '', 'One less') : '') : '') // prettier-ignore
        );
      }
      case 'enums':
        // (an order: every option has a place, or is left out)
        return `<span class="rf-order">${list(v).map((k, i) => `<span class="rf-chip">${i + 1}. ${esc((f.options || []).find(o => o[0] === k)?.[1] ?? k)}${i ? button(p('up' + i), '↑', '', 'Earlier') : ''}${list(v).length > 1 ? button(p('drop' + i), '×', '', 'Leave out') : ''}</span>`).join('')}${select(p('add'), option('', 'Add…', '') + (f.options || []).filter(o => !list(v).includes(o[0])).map(([k, l]) => option(k, l, '')).join(''), 'Add to ' + f.label)}</span>`; // prettier-ignore
      default:
        return customHtml(f, v, p, refs);
    }
  }
  function customHtml(f: SF.RallyRuleField, v: Any, p: (x: string) => string, refs: SF.RallyFormRefs): string {
    if (f.path === 'entries.classes') {
      const now = new Set(list(v).map(c => c.id)),
        gone = list(v).filter(c => !refs.raceclasses.some(r => r.id === c.id));
      return `<span class="rf-list">${[...refs.raceclasses.map(r => [r.id, r.name]), ...gone.map(c => [c.id, c.name])].map(([id, name]) => tick(p('c' + id), now.has(id), name)).join('')}</span>`; // prettier-ignore
    }
    if (f.path === 'penalties.own')
      return `<span class="rf-list">${list(v).map((x, i) => `<span class="rf-row">${input(p(i + '.label'), x.label, { label: 'Name of the penalty', hold: 'Cut a corner' })} ${input(p(i + '.sec'), x.sec, { type: 'number', label: 'Seconds' })} <span class="muted">s</span> ${button(p('drop' + i), '×', '', 'Remove this penalty')}</span>`).join('')}${button(p('more'), 'Add a penalty or bonus')}<span class="muted hint">A bonus has a number below 0.</span></span>`; // prettier-ignore
    // (awards and the checklist: which of them are on; making a new one is for the rulebook page)
    if (Array.isArray(f.def))
      return `<span class="rf-list">${list(v)
        .map((x, i) => tick(p(i + '.on'), x.on === true, x.label))
        .join('')}</span>`;
    if (f.path === 'game.tyres.table')
      return `<table class="fields rf-table"><tr><th>Compound</th><th>Gravel</th><th>Tarmac</th><th>Snow</th><th>Wet</th></tr>${Object.entries<Any>(isObj(v) ? v : {}).map(([k, r]) => `<tr><td>${esc(r.label || k)}</td>${['gravel', 'tarmac', 'snow', 'wet'].map(c => `<td>${input(p(k + '.' + c), r[c], { type: 'number', label: `${r.label || k} on ${c}, % slower`, min: -20, max: 50 })}</td>`).join('')}</tr>`).join('')}</table>`; // prettier-ignore
    // one number for every class, or one per class
    if (isObj(v)) return `<span class="rf-list">${Object.entries(v).map(([k, n]) => `<span class="rf-row">${esc(k === 'default' ? 'The other classes' : refs.raceclasses.find(c => c.id === k)?.name || k)} ${input(p('k' + k), n, { type: 'number', label: `${f.label}, ${k}` })}</span>`).join('')}${button(p('one'), 'One number for every class')}</span>`; // prettier-ignore
    return input(p(''), v, { type: 'number', label: f.label }) + ` <span class="muted">${esc(f.unit || '')}</span> ` + button(p('each'), 'A number per class'); // prettier-ignore
  }
  // the value of a rule after something was typed or pressed at `at`
  function ruleSet(f: SF.RallyRuleField, v: Any, at: string, typed: Any, refs: SF.RallyFormRefs): Any {
    const n = typed === '' || typed === null ? NaN : Number(typed),
      m = /^(\D+)(\d+)$/.exec(at);
    switch (f.type) {
      case 'bool':
        return typed === true || typed === 'true';
      case 'enum':
        return (f.options || []).find(o => String(o[0]) === String(typed))?.[0] ?? v;
      case 'int':
      case 'num':
        return Number.isFinite(n) ? (f.type === 'int' ? Math.round(n) : n) : copy(f.def);
      case 'pair':
      case 'numbers': {
        const l = [...list(v)];
        if (at === 'more') l.push(l.length ? Math.max(f.min ?? 0, l[l.length - 1] - 1) : 0);
        else if (at === 'less') l.pop();
        else if (m && Number.isFinite(n)) l[Number(m[2])] = n;
        return l;
      }
      case 'enums': {
        const l = [...list(v)],
          i = m ? Number(m[2]) : -1;
        if (at === 'add' && typed) l.push((f.options || []).find(o => String(o[0]) === String(typed))![0]);
        else if (m?.[1] === 'up') l.splice(i - 1, 0, ...l.splice(i, 1));
        else if (m?.[1] === 'drop') l.splice(i, 1);
        // (what ends the list stays at the end)
        return f.endsWith && l.includes(f.endsWith) ? [...l.filter(x => x !== f.endsWith), f.endsWith] : l;
      }
    }
    if (f.path === 'entries.classes') {
      const id = at.slice(1),
        l = list(v).filter(c => c.id !== id),
        rec = refs.raceclasses.find(r => r.id === id);
      return typed ? [...l, rec ? Rec.classOf(rec) : list(v).find(c => c.id === id)].filter(Boolean) : l;
    }
    if (f.path === 'penalties.own') {
      const l = copy(list(v));
      if (at === 'more') l.push({ label: 'New penalty', sec: 5 });
      else if (m?.[1] === 'drop') l.splice(Number(m[2]), 1);
      else {
        const [i, key] = at.split('.');
        if (key === 'label') l[Number(i)].label = String(typed);
        else if (Number.isFinite(n)) l[Number(i)].sec = n;
      }
      return l;
    }
    if (Array.isArray(f.def)) {
      const l = copy(list(v));
      l[Number(at.split('.')[0])].on = typed === true;
      return l;
    }
    if (f.path === 'game.tyres.table') {
      const dot = at.lastIndexOf('.');
      return Number.isFinite(n) ? { ...v, [at.slice(0, dot)]: { ...v[at.slice(0, dot)], [at.slice(dot + 1)]: n } } : v;
    }
    if (at === 'each') return { default: v, ...Object.fromEntries(refs.raceclasses.map(c => [c.id, v])) };
    if (at === 'one') return isObj(v) ? (v.default ?? Object.values(v)[0]) : v;
    if (at.startsWith('k') && isObj(v)) return Number.isFinite(n) ? { ...v, [at.slice(1)]: n } : v;
    return Number.isFinite(n) ? n : copy(f.def);
  }

  // ---- a form ----
  /**
   * The rally fields of one open form. `value` gives the start value of a field, `other` what the form holds for another field (text), `refs` the records to
   * choose from. html(f) draws a field, act() changes its value (true: it was one of ours; the field is drawn again when `redraw` says so).
   */
  function open(o: {
    fields: SF.RallyFormField[];
    value: (f: SF.RallyFormField) => unknown;
    other: (key: string) => unknown;
    refs: Partial<SF.RallyFormRefs>;
    item?: Record<string, Any> | null;
    newId?: () => string;
  }) {
    const refs: SF.RallyFormRefs = { tracks: [], raceclasses: [], drivers: [], slotcars: [], rulebooks: [], championships: [], ...o.refs }, // prettier-ignore
      mine = o.fields.filter(f => has(f.type)),
      by = new Map(mine.map(f => [f.id ?? f.key, f])),
      now = new Map<string, Any>(),
      started = Rec.hasStarted(o.item),
      newId = o.newId || (() => 'e' + Math.random().toString(36).slice(2, 10));
    let groups: SF.RallyGroup[] | null = null;
    for (const f of mine) {
      let v = copy(o.value(f)) as Any;
      if (f.type === 'rallyrule') v ??= copy(Rules.get(Rules.DEFAULT, f.key));
      else if (f.type === 'rallyrules') v = Rec.flat(v);
      else if (['rallysplits', 'rallysetups', 'rallystages', 'rallyclasses', 'rallyentries'].includes(f.type)) v = list(v);
      now.set(f.key, v);
    }
    // the rally as it is in the form now (its rulebook and its own rules decide about groups and numbers)
    const draft = (): Record<string, Any> => ({ ...(o.item || {}), id: o.item?.id || 'new', name: '', ...Object.fromEntries(now), rulebookId: o.other('rulebookId') || Rec.DEFAULT_ID, date: String(o.other('date') || ''), ...(groups ? { groups } : {}) }); // prettier-ignore
    const cfg = () => {
      const { event, rulebook } = Rec.eventOf(draft(), refs);
      return Rules.resolve(rulebook, event.overrides).cfg;
    };
    const name = (l: SF.RallyFormRefs[keyof SF.RallyFormRefs], id: unknown, title: (r: Any) => string, was = '') => {
      const r = l.find(x => x.id === id);
      return r ? title(r) : was || (id ? '(deleted)' : '');
    };
    const title = (r: Any) => String(r.name || '(unnamed)');
    const pick = (l: readonly Any[], id: unknown, t: (r: Any) => string, was = '') => option('', 'Choose…', id) + l.map(r => option(r.id, t(r), id)).join('') + (id && !l.some(r => r.id === id) ? option(id, was || '(deleted)', id) : ''); // prettier-ignore

    // ---- drawing ----
    function body(f: SF.RallyFormField): string {
      const v = now.get(f.key);
      switch (f.type) {
        case 'rallyrule': {
          const r = Rules.field(f.key)!,
            same = JSON.stringify(v) === JSON.stringify(Rules.get(Rules.DEFAULT, f.key));
          return `${ruleHtml(r, v, '', refs)}${same ? '' : ` <span class="muted hint rf-was">Default: ${esc(Rules.valueText(f.key, Rules.get(Rules.DEFAULT, f.key)))}</span>`}`; // prettier-ignore
        }
        case 'rallyrules': {
          if (started && f.scope === 'event') return Object.keys(v).length ? `<ul class="rf-roles">${Object.keys(v).map(p => `<li>${esc(Rules.field(p)!.label)}: ${esc(Rules.valueText(p, v[p]))}</li>`).join('')}</ul>` : '<p class="muted">Everything goes by the rulebook.</p>'; // prettier-ignore
          const free = Rules.SCHEMA.filter(r => (f.scope !== 'stage' || r.stage) && !Object.hasOwn(v, r.path));
          return `<div class="rf-list">${Object.keys(v).map(path => { const r = Rules.field(path)!; return `<div class="rf-row"><b>${esc(r.label)}</b> ${ruleHtml(r, v[path], path, refs)} ${button('drop|' + path, '×', '', 'As the rulebook says')}</div>`; }).join('') || `<p class="muted">Everything goes by the rulebook.</p>`}</div>${select('add', option('', 'Change a rule…', '') + Rules.GROUPS.map(g => { const l = free.filter(r => r.group === g.id); return l.length ? `<optgroup label="${esc(g.label)}">${l.map(r => option(r.path, r.label, '')).join('')}</optgroup>` : ''; }).join(''), 'Change a rule')}`; // prettier-ignore
        }
        case 'rallyroles': {
          const s = Rec.stageOf({ id: 'x', type: o.other('type'), splits: o.other('splits'), startFinish: o.other('startFinish'), marshalButton: o.other('marshalButton') }), // prettier-ignore
            need = S.roles(s).needed.map(r => S.roleText(r) + (r.lane ? ` of lane ${r.lane}` : '')),
            splits = Array.from({ length: s.splits }, (_, i) => `split ${i + 1}`),
            all = [...need.slice(0, 1), ...splits, ...need.slice(1), ...(s.marshalButton ? ['marshal button'] : [])];
          return `<ul class="rf-roles">${all.map(r => `<li>${esc(r[0].toUpperCase() + r.slice(1))}</li>`).join('')}</ul>`;
        }
        case 'rallysplits': {
          const n = Math.max(0, Math.min(9, Math.round(Number(o.other('splits')) || 0)));
          return n ? `<div class="rf-list">${Array.from({ length: n }, (_, i) => input(String(i), v[i] || '', { label: `Name of split ${i + 1}`, hold: `Split ${i + 1}` })).join('')}</div>` : '<p class="muted">No split beams.</p>'; // prettier-ignore
        }
        case 'rallysetups':
          return `<div class="rf-list">${v.map((x: Any, i: number) => `<div class="rf-row">${input(i + '.name', x.name, { label: 'Name of the setup', hold: 'Snow' })}${input(i + '.tyres', x.tyres, { label: 'Tyres', hold: 'Tyres' })}${input(i + '.gearing', x.gearing, { label: 'Gearing', hold: 'Gearing' })}${input(i + '.notes', x.notes, { label: 'Notes', hold: 'Notes' })}${button('drop' + i, '×', '', 'Remove this setup')}</div>`).join('')}</div>${button('more', 'Add a setup')}`; // prettier-ignore
        case 'rallystate':
          return `<b>${esc(STATES[v as string] || STATES.setup)}</b>${started ? '<p class="muted">This rally has started: its stages, entries, groups and rules are changed in Hall Control.</p>' : ''}`; // prettier-ignore
        case 'rallystart': {
          const d = typeof v === 'number' ? new Date(v) : null,
            two = (n: number) => String(n).padStart(2, '0');
          return started ? esc(d ? `${two(d.getHours())}:${two(d.getMinutes())}` : '–') : input('', d ? `${two(d.getHours())}:${two(d.getMinutes())}` : '', { type: 'time', label: 'Start of the first slot' }); // prettier-ignore
        }
        case 'rallystages':
          if (started) return `<ol class="rf-roles">${v.map((x: Any) => `<li>${esc(x.name)}</li>`).join('')}</ol>`;
          return `<div class="rf-list">${v.map((x: Any, i: number) => `<div class="rf-row"><span class="rf-no">${i + 1}</span>${select(i + '.id', pick(refs.tracks, x.id, title, x.name), `Stage ${i + 1}`)}${i ? button('up' + i, '↑', '', 'Earlier') : ''}${button('drop' + i, '×', '', 'Leave this stage out')}</div>`).join('')}</div>${button('more', 'Add a stage', refs.tracks.length ? '' : ' disabled')}${refs.tracks.length ? '' : '<p class="muted">Make the stages first, under Database, Stages.</p>'}`; // prettier-ignore
        case 'rallyclasses': {
          const on = new Set(v.map((c: Any) => c.id));
          if (started) return esc(v.map((c: Any) => c.name).join(', ') || '–');
          return `<div class="rf-list">${refs.raceclasses.map(c => tick('c' + c.id, on.has(c.id), title(c))).join('') || '<p class="muted">Make the classes first, under Rally Setup, Classes.</p>'}</div>`; // prettier-ignore
        }
        case 'rallypower': {
          const stages: Any[] = now.get('stages') || [];
          return started ? esc(stages[(v || 0) - 1]?.name || 'The last stage') : select('', option('', 'The last stage', v) + stages.map((x, i) => option(i + 1, `${i + 1} ${name(refs.tracks, x.id, title, x.name)}`, v)).join(''), 'Power stage'); // prettier-ignore
        }
        case 'rallyentries':
          return entriesHtml(v);
        default:
          return planHtml();
      }
    }
    function entriesHtml(v: SF.RallyEntry[]): string {
      const head = '<tr><th>No.</th><th>Driver</th><th>Car</th><th>Class</th><th>Group</th><th>Junior</th><th>Ready-to-run</th><th>Check-in</th><th></th></tr>'; // prettier-ignore
      if (started) return `<div class="wrap"><table class="fields rf-table">${head}${v.map(e => `<tr><td>${e.no}</td><td>${esc(e.driverName)}</td><td>${esc(e.carName)}</td><td>${esc(classes().find(c => c.id === e.classId)?.name || e.classId)}</td><td>${esc(e.groupId || '')}</td><td>${e.tags.includes('junior') ? 'Yes' : ''}</td><td>${e.rtr ? 'Yes' : ''}</td><td>${esc(CHECKIN.find(c => c[0] === e.checkIn)?.[1])}</td><td></td></tr>`).join('')}</table></div>`; // prettier-ignore
      const letters = Array.from({ length: Math.max(4, new Set(v.map(e => e.groupId)).size + 1) }, (_, i) => String.fromCharCode(65 + i)),
        rows = v.map((e, i) => {
          const c = refs.slotcars.find(x => x.id === e.carId),
            k = c && classes().find(x => x.id === e.classId),
            why = k ? Ev.eligible(Rec.carOf(c), k).failed.map(x => (x.value === undefined ? `${WORD[x.field] || x.field} not filled in` : `${WORD[x.field] || x.field} ${x.value}`)) : []; // prettier-ignore
          return `<tr><td>${input(i + '.no', e.no, { type: 'number', label: 'Car number', min: 1, step: 1 })}</td><td>${select(i + '.driverId', pick(refs.drivers, e.driverId, Rec.driverName, e.driverName), 'Driver')}</td><td>${select(i + '.carId', pick(refs.slotcars, e.carId, Rec.carName, e.carName), 'Car')}</td><td>${select(i + '.classId', pick(classes(), e.classId, title), 'Class')}${why.length ? `<span class="muted hint">Outside the class: ${esc(why.join(', '))}</span>` : ''}</td><td>${select(i + '.groupId', option('', '–', e.groupId) + letters.map(l => option(l, l, e.groupId)).join(''), 'Group')}</td><td>${tick(i + '.junior', e.tags.includes('junior'), '')}</td><td>${tick(i + '.rtr', e.rtr, '')}</td><td>${select(i + '.checkIn', CHECKIN.map(([a, b]) => option(a, b, e.checkIn)).join(''), 'Check-in')}</td><td>${button('drop' + i, '×', '', 'Remove this entry')}</td></tr>`; // prettier-ignore
        });
      return `${rows.length ? `<div class="wrap"><table class="fields rf-table">${head}${rows.join('')}</table></div>` : '<p class="muted">No entries yet.</p>'}${button('more', 'Add an entry')}`; // prettier-ignore
    }
    const WORD: Record<string, string> = {
      firstRallied: 'first rallied',
      rearAxleMm: 'rear axle',
      noMagnet: 'magnet',
      motorInline: 'inline motor',
      rtr: 'ready to run'
    };
    const classes = (): SF.RallyClass[] => list(now.get('classes'));
    function planHtml(): string {
      const e = started ? (o.item as Any) : Rec.eventDraft(draft(), refs),
        gs: SF.RallyGroup[] = e.groups || [],
        rot: SF.RallyRotation | null = e.rotation,
        who = (id: string) => name(refs.drivers, id, Rec.driverName, e.entries.find((x: Any) => x.driverId === id)?.driverName);
      const make = started ? '' : button('groups', gs.length ? 'Make the groups again' : 'Make the groups', e.entries.length ? '' : ' disabled') + (rot ? button('plan', 'Shuffle the rotation') : ''); // prettier-ignore
      if (!gs.length) return `<p class="muted">No groups yet. Choose a group for every entry above, or let them be made.</p>${make}`;
      return `<ul class="rf-roles">${gs.map(g => `<li><b>${esc(g.id)}</b> ${esc(g.driverIds.map(who).join(', '))}</li>`).join('')}</ul>${rot ? `<div class="wrap"><table class="fields rf-table"><tr><th>Group</th>${rot.cells.map((_, i) => `<th>Slot ${i + 1}</th>`).join('')}</tr>${gs.map(g => `<tr><td>${esc(g.id)}</td>${rot.cells.map(c => `<td>${c[g.id] ? `${c[g.id]} ${esc(e.stages[c[g.id]! - 1]?.name || '')}` : 'rest'}</td>`).join('')}</tr>`).join('')}</table></div>` : ''}${make}`; // prettier-ignore
    }
    // ---- the header, the sentence and the side list of the form ----
    const many = (n: number, one: string, more = one + 's') => `${n} ${n === 1 ? one : more}`;
    function words(e: string, v: Any) {
      const named = !!String(v.name || '').trim(),
        ready = named ? { ok: true, text: 'Ready to use' } : { ok: false, text: 'Give it a name' },
        rail: Record<string, { rail: string; row: string; state: string }> = {},
        note = (id: string, t: string, set: boolean) => void (rail[id] = { rail: t, row: t, state: set ? 'ok' : 'plain' });
      if (e === 'rulebooks') {
        const diff = Rec.differences({ id: 'x', ...draft() }),
          say = diff.length ? [{ t: 'The Default rulebook with ' }, { t: many(diff.length, 'other rule'), b: true }, { t: `: ${diff.slice(0, 4).map(d => Rules.field(d.path)!.label.toLowerCase()).join(', ')}${diff.length > 4 ? ' and more' : ''}.` }] : [{ t: 'The same rules as the Default rulebook.' }]; // prettier-ignore
        for (const g of Rules.GROUPS) {
          const n = diff.filter(d => Rules.field(d.path)!.group === g.id).length;
          note(g.id, n ? many(n, 'rule') + ' changed' : 'As the Default', n > 0);
        }
        return { pills: [{ text: diff.length ? many(diff.length, 'difference') : 'As the Default', tone: '' }], say, ready, notes: {}, strip: null, rail }; // prettier-ignore
      }
      const d = draft() as Any,
        n = { stages: list(d.stages).length, classes: list(d.classes).length, entries: list(d.entries).length, rules: Object.keys(d.overrides || {}).length }, // prettier-ignore
        groups = (started ? list((o.item as Any).groups).map((g: Any) => g.id) : list(d.entries).map((x: Any) => x.groupId)).filter(
          Boolean
        ),
        g = new Set(groups).size,
        full = n.stages > 0 && n.entries > 0;
      note('basics', String(v.date || 'No date yet'), !!v.date);
      note('stages', `${many(n.stages, 'stage')}, ${many(n.classes, 'class', 'classes')}`, n.stages > 0);
      note('entries', n.entries ? many(n.entries, 'entry', 'entries') : 'No entries yet', n.entries > 0);
      note('plan', g ? many(g, 'group') : 'No groups yet', g > 0);
      note('rules', n.rules ? many(n.rules, 'rule') + ' of its own' : 'As the rulebook', n.rules > 0);
      return {
        pills: [{ text: STATES[(o.item as Any)?.state] || STATES.setup, tone: '' }],
        say: full ? [{ t: many(n.entries, 'entry', 'entries'), b: true }, { t: ' on ' }, { t: many(n.stages, 'stage'), b: true }, { t: g ? `, in ${many(g, 'group')}.` : '. The groups are not made yet.' }] : [{ t: `Add ${n.stages ? '' : 'the stages'}${n.stages || n.entries ? '' : ' and '}${n.entries ? '' : 'the entries'}.` }], // prettier-ignore
        ready: named && !full ? { ok: false, text: n.stages ? 'Add the entries' : 'Add the stages' } : ready,
        notes: {},
        strip: null,
        rail
      };
    }

    const html = (f: SF.RallyFormField) => `<div class="rf" data-rf="${esc(f.id ?? f.key)}">${body(f)}</div>`;

    // ---- changes ----
    // fieldId: data-rf of the box; at: data-rv or data-ra; typed: what the control holds. Gives the fields to draw again ([]: only the value changed)
    function act(fieldId: string, at: string, typed: Any): string[] | null {
      const f = by.get(fieldId);
      if (!f) return null;
      const v = now.get(f.key),
        set = (x: Any) => void now.set(f.key, x),
        m = /^(\D+)(\d+)$/.exec(at),
        dot = at.indexOf('.'),
        i = Number(dot > 0 ? at.slice(0, dot) : m?.[2]),
        key = at.slice(dot + 1),
        again = (...keys: string[]) => [f.key, ...keys].map(k => mine.find(x => x.key === k)).filter(Boolean).map(x => x!.id ?? x!.key); // prettier-ignore
      switch (f.type) {
        case 'rallyrule':
          set(ruleSet(Rules.field(f.key)!, v, at, typed, refs));
          return again();
        case 'rallyrules': {
          if (at === 'add') {
            if (typed) set({ ...v, [typed]: copy(Rules.get(Rules.DEFAULT, typed)) });
            return again('rotation');
          }
          const [a, ...rest] = at.split('|');
          if (a === 'drop') set(Object.fromEntries(Object.entries(v).filter(([p]) => p !== rest[0])));
          else set({ ...v, [a]: ruleSet(Rules.field(a)!, v[a], rest.join('|'), typed, refs) });
          return again('rotation');
        }
        case 'rallysplits': {
          const l = [...v];
          l[Number(at)] = String(typed).trim();
          set(Array.from(l, x => x || ''));
          return [];
        }
        case 'rallysetups':
          if (at === 'more') set([...v, { id: newId(), name: '', tyres: '', gearing: '', notes: '' }]);
          else if (m?.[1] === 'drop') set(v.filter((_: Any, n: number) => n !== i));
          else {
            set(v.map((x: Any, n: number) => (n === i ? { ...x, [key]: String(typed).trim() } : x)));
            return [];
          }
          return again();
        case 'rallystart': {
          const t = /^(\d{1,2}):(\d{2})$/.exec(String(typed)),
            day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(o.other('date') || ''));
          const d = day ? new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3])) : new Date();
          set(t ? d.setHours(Number(t[1]), Number(t[2]), 0, 0) : null);
          return [];
        }
        case 'rallystages':
          if (at === 'more') {
            const free = refs.tracks.find(t => !v.some((x: Any) => x.id === t.id)) || refs.tracks[0];
            if (free) set([...v, { id: free.id }]);
          } else if (m?.[1] === 'drop') set(v.filter((_: Any, n: number) => n !== i));
          else if (m?.[1] === 'up') {
            const l = [...v];
            l.splice(i - 1, 0, ...l.splice(i, 1));
            set(l);
          } else if (key === 'id' && typed) set(v.map((x: Any, n: number) => (n === i ? { id: String(typed) } : x)));
          set(now.get(f.key).map((x: Any, n: number) => ({ ...x, stage: n + 1 })));
          return again('powerStage', 'rotation');
        case 'rallyclasses': {
          const id = at.slice(1),
            rec = refs.raceclasses.find(c => c.id === id);
          set(typed && rec ? [...v.filter((c: Any) => c.id !== id), Rec.classOf(rec)] : v.filter((c: Any) => c.id !== id));
          return again('entries');
        }
        case 'rallypower':
          set(typed ? Number(typed) : null);
          return [];
        case 'rallyentries':
          return entryAct(f, v, at, typed, m?.[1] || '', i, key) ? again('rotation') : [];
        case 'rallyplan': {
          const c = cfg(),
            entries: SF.RallyEntry[] = now.get('entries') || [],
            seed = Math.floor(Math.random() * 1e9) + 1;
          if (at === 'groups') {
            const made = Rot.makeGroups(
                Rot.driversOf(
                  entries
                    .filter(e => e.driverId && e.carId && !['dns', 'wd'].includes(e.checkIn))
                    .map(e => ({ ...e, checkIn: 'in' as const }))
                ),
                c,
                seed
              ),
              of = new Map(made.flatMap(g => g.driverIds.map(d => [d, g.id])));
            now.set('entries', entries.map(e => ({ ...e, groupId: of.get(e.driverId) ?? null }))); // prettier-ignore
            set(null);
            return again('entries');
          }
          const e = Rec.eventDraft(draft(), refs);
          set(Rot.planRotation(e.groups, e.stages, c, seed, { how: 'random' }));
          return again();
        }
        default:
          return [];
      }
    }
    function entryAct(f: SF.RallyFormField, v: SF.RallyEntry[], at: string, typed: Any, what: string, i: number, key: string): boolean {
      const put = (x: SF.RallyEntry[]) => void now.set(f.key, x);
      if (at === 'more') {
        const no = v.reduce((n, e) => Math.max(n, e.no), 0) + 1;
        put([...v, { entryId: newId(), no, driverId: '', carId: '', classId: '', groupId: null, tags: [], rtr: false, checkIn: 'notYet', scrut: [], parc: [] }]); // prettier-ignore
        return true;
      }
      if (what === 'drop') {
        put(v.filter((_, n) => n !== i));
        return true;
      }
      const e = { ...v[i] },
        driver = () => refs.drivers.find(d => d.id === e.driverId),
        car = () => refs.slotcars.find(c => c.id === e.carId);
      if (key === 'no') e.no = Math.max(1, Math.round(Number(typed) || e.no));
      else if (key === 'driverId') {
        e.driverId = String(typed);
        e.driverName = Rec.driverName(driver());
        e.groupId = v.find((x, n) => n !== i && x.driverId === e.driverId)?.groupId ?? e.groupId;
        if (driver()) e.tags = [...e.tags.filter(t => t !== 'junior'), ...(Rec.isJunior(driver()!, cfg(), String(o.other('date') || '')) ? ['junior'] : [])]; // prettier-ignore
      } else if (key === 'carId') {
        e.carId = String(typed);
        e.carName = Rec.carName(car());
        const c = car();
        if (c) {
          e.rtr = Rec.carOf(c).rtr === true;
          const fits = classes().filter(k => Ev.eligible(Rec.carOf(c), k).ok);
          e.classId = classes().some(k => k.id === c.raceClass) ? c.raceClass : fits.length === 1 ? fits[0].id : e.classId;
        }
      } else if (key === 'junior') e.tags = [...e.tags.filter(t => t !== 'junior'), ...(typed ? ['junior'] : [])];
      else if (key === 'rtr') e.rtr = typed === true;
      else if (key === 'groupId') e.groupId = String(typed) || null;
      else (e as Any)[key] = typed;
      // (a group is of drivers: both cars of a driver go along)
      put(v.map((x, n) => (n === i ? e : key === 'groupId' && x.driverId === e.driverId ? { ...x, groupId: e.groupId } : x)));
      return key !== 'no' && key !== 'junior' && key !== 'rtr';
    }

    // ---- what is saved ----
    const value = (f: SF.RallyFormField) => copy(now.get(f.key));
    /** what is wrong with the rally in the form (null: nothing); and the whole record of an event, put in order */
    function finish(built: Record<string, Any>): { error: string } | { patch: Record<string, Any> } {
      if (!mine.some(f => f.type === 'rallystages')) return { patch: {} };
      if (started) {
        // (only what is not the engine's can be changed here; a name and a date can)
        const kept = Object.fromEntries(Rec.EVENT_KEYS.filter(k => k in o.item! && k !== 'id').map(k => [k, copy(o.item![k])]));
        return { patch: { ...kept, name: built.name || kept.name, date: built.date || kept.date } };
      }
      const e: SF.RallyEntry[] = built.entries || [],
        half = e.find(x => !x.driverId || !x.carId),
        twice = e.find((x, i) => e.findIndex(y => y.no === x.no) < i),
        double = (built.stages as Any[]).find((x, i, l) => l.findIndex(y => y.id === x.id) < i);
      if (half) return { error: `Choose a driver and a car for number ${half.no}, or remove that entry.` };
      if (twice) return { error: `Number ${twice.no} is used twice.` };
      if (double && !(built.stages as Any[]).every(x => x.id)) return { error: 'Choose every stage.' };
      const { id: _id, ...rest } = Rec.eventDraft({ ...draft(), ...built, id: o.item?.id || 'new' }, refs);
      return { patch: Object.fromEntries(Rec.EVENT_KEYS.filter(k => k !== 'id' && rest[k] !== undefined).map(k => [k, rest[k]])) };
    }
    return { html, act, value, finish, words, fields: mine };
  }

  const api = { KINDS, has, STATES, ruleHtml, ruleSet, open };
  root.RallyForms = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallyForms: typeof RallyFormsLib;
