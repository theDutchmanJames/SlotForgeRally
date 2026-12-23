// The form fields of the rally records (SlotForge Rally): the control of one rule (the rulebook editor uses it as well), the rules a stage has of its own, the
// sensors a stage needs, the names of its splits and the named setups of a car. The generic form (database.ts) and the Stage page open one of these per form
// and give it its clicks and changes; the value of every field is kept here, in the shape the engine has (rallyrecords.ts).
// (A rally and a rulebook have pages of their own under Rally Setup, no form.)
// Pure but for wire-free HTML: html() makes it, act() changes the value, so it can be tested without a page.
const RallyFormsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const Rules: typeof RallyRulebookLib = node ? require!('./rally/rulebook.js') : root.RallyRulebook;
  const S: typeof RallyStageLib = node ? require!('./rally/stage.js') : root.RallyStage;
  const Rec: typeof RallyRecordsLib = node ? require!('./rallyrecords.js') : root.RallyRecords;
  type Any = any; // any: a value of a record as the form keeps it, by the kind of the field
  const KINDS = ['rallyrules', 'rallyroles', 'rallysplits', 'rallysetups'];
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
    if (f.path === 'champ.tagTables') return input(p(''), list(v).join(', '), { label: f.label, hold: 'newcomer, veteran' });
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
    if (f.path === 'champ.tagTables') return String(typed ?? '').split(/[,;]/).map(x => x.trim().toLowerCase()).filter(Boolean); // prettier-ignore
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
      newId = o.newId || (() => 'e' + Math.random().toString(36).slice(2, 10));
    for (const f of mine) {
      let v = copy(o.value(f)) as Any;
      if (f.type === 'rallyrules') v = Rec.flat(v);
      else if (['rallysplits', 'rallysetups'].includes(f.type)) v = list(v);
      now.set(f.key, v);
    }
    // ---- drawing ----
    function body(f: SF.RallyFormField): string {
      const v = now.get(f.key);
      switch (f.type) {
        case 'rallyrules': {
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
        default:
          return '';
      }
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
        case 'rallyrules': {
          if (at === 'add') {
            if (typed) set({ ...v, [typed]: copy(Rules.get(Rules.DEFAULT, typed)) });
            return again();
          }
          const [a, ...rest] = at.split('|');
          if (a === 'drop') set(Object.fromEntries(Object.entries(v).filter(([p]) => p !== rest[0])));
          else set({ ...v, [a]: ruleSet(Rules.field(a)!, v[a], rest.join('|'), typed, refs) });
          return again();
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
        default:
          return [];
      }
    }
    // ---- what is saved ----
    const value = (f: SF.RallyFormField) => copy(now.get(f.key));
    return { html, act, value, fields: mine };
  }

  const api = { KINDS, has, STATES, ruleHtml, ruleSet, open };
  root.RallyForms = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallyForms: typeof RallyFormsLib;
