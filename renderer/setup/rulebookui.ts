// Rulebooks on screen (SlotForge Rally): the Profile Cards, and the editor: a window with the groups at the side, a slim row per rule, Simple and Advanced,
// "Default: …" on a rule that differs, the plain words and the differences. The same editor changes the rules of one rally or of one stage: then the
// rulebook (or the rally) is what it is compared with, and only what differs is kept. Rules, limits and texts are the engine's.
const RulebookUILib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const Rules: typeof RallyRulebookLib = node ? require!('../rally/rulebook.js') : root.RallyRulebook;
  const Ch: typeof RallyChampLib = node ? require!('../rally/championship.js') : root.RallyChamp;
  const Rec: typeof RallyRecordsLib = node ? require!('../rallyrecords.js') : root.RallyRecords;
  const Forms: typeof RallyFormsLib = node ? require!('../rallyforms.js') : root.RallyForms;
  const W: typeof RulebookWordsLib = node ? require!('./rulebookwords.js') : root.RulebookWords;
  const K: typeof SetupKitLib = node ? require!('./setupkit.js') : root.SetupKit;
  const Plug: typeof RulebookPluginLib = node ? require!('./rulebookplugin.js') : root.RulebookPlugin;
  const { esc, ico } = K;
  type Values = Record<string, any>; // any: the value of a rule, by its path
  type Refs = SF.RallyFormRefs;
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const plural = (n: number, one: string, more = one + 's') => `${n} ${n === 1 ? one : more}`;
  const chipsHtml = (values: Values, changed?: ReadonlySet<string>) =>
    `<span class="ru-chips">${W.chips(values, changed)
      .map(c => `<span${c.changed ? ' class="ru-on" title="Differs from the Default rulebook"' : ''}>${esc(c.text)}</span>`)
      .join('')}</span>`;

  // ---- the cards ----
  // used: rulebook id → the names of the rallies and championships that use it
  function cards(books: readonly Values[], used: Record<string, string[]>): string {
    return `<div class="ru-cards">${books
      .map(b => {
        const own = !Rec.isDefault(b),
          diff = own ? Rec.differences(b).length : 0,
          who = used[own ? b.id : Rec.DEFAULT_ID] || [],
          id = String(b.id),
          a = (act: string, label: string, cls = 'sm ghost') => K.btn(act, label, { id, cls });
        return `<article class="ru-card${own ? '' : ' ru-def'}" data-book="${esc(id)}"><header><span class="rq-tile">${ico('rules', 20)}</span><div><span class="rq-eye">Rulebook · ${own ? (b.imported ? 'imported' : 'your copy') : 'built in'}</span><h3>${esc(b.name || 'Rulebook')}</h3></div>${own ? '' : '<span class="ru-badge">Default</span>'}</header>${chipsHtml(Rec.rulebookOf(b))}<dl>${W.cardRows(Rec.rulebookOf(b)).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl><p class="ru-used">${who.length ? `Used by <b>${esc(who[0])}</b>${who.length > 1 ? ` and ${who.length - 1} more` : ''}` : 'Not used by an event yet'}${own ? ` · ${diff ? plural(diff, 'difference') : 'as the Default'}` : ''}</p><footer>${own ? a('edit', 'Edit', 'sm') : a('edit', 'View', 'sm')}${a('copy', 'Copy')}${own ? a('rename', 'Rename') : ''}${a('export', 'Export')}${own ? a('delete', 'Delete', 'sm ghost ru-del') : ''}</footer></article>`; // prettier-ignore
      })
      .join('')}</div>`;
  }

  // ---- one rule: the control that fits it ----
  const AMONG: [string, string][] = [
    ['', 'Every car'],
    ['tag:junior', 'Juniors'],
    ['tag:newcomer', 'Newcomers'],
    ['rtr:', 'Ready-to-run cars']
  ];
  // every tag a driver of the club has, or an award or a table of this rulebook names, beside the two of the default awards
  const tagsIn = (refs: Refs, list: readonly SF.RallyAward[]): [string, string][] =>
    [...new Set([...refs.drivers.flatMap(d => Rec.tagsOf(d)), ...list.flatMap(a => a.filter.tag || [])])].filter(t => t !== 'junior' && t !== 'newcomer').sort().map((t): [string, string] => ['tag:' + t, Ch.tagLabel(t)]); // prettier-ignore
  const clubsIn = (refs: Refs, list: readonly SF.RallyAward[]): [string, string][] => {
    const all = new Map<string, string>();
    for (const c of [...list.map(a => a.filter.club), ...refs.drivers.map(d => d.club)]) {
      const t = String(c || '').trim();
      if (t && !all.has(t.toLowerCase())) all.set(t.toLowerCase(), t);
    }
    return [...all.values()].sort().map(t => ['club:' + t, `Club: ${t}`]);
  };
  const AWARD_RULE: [string, string][] = [
    ['lowestTotal', 'Lowest total time'],
    ['mostStageWins', 'Most stage wins'],
    ['fastestStage', 'Fastest stage time'],
    ['fewestNotes', 'Fewest marshal notes']
  ];
  const SURFACES = ['gravel', 'tarmac', 'snow', 'mixed'];
  const amongOf = (a: SF.RallyAward) => (a.filter.tag ? 'tag:' + a.filter.tag : a.filter.club ? 'club:' + a.filter.club : a.filter.rtr ? 'rtr:' : a.filter.classId ? 'class:' + a.filter.classId : ''); // prettier-ignore
  // what the rules of Screens & sound can name: read when the editor opens
  let named: Record<string, SF.RallyPick[]> = {};
  async function loadNamed() {
    const get = async (f: () => unknown) => ((await Promise.resolve().then(f).catch(() => [])) || []) as SF.RallyPick[]; // prettier-ignore
    named = {
      'show.layout': await get(() => LiveShow.choices().filter(l => LiveShow.needsStage(l.id))),
      'show.audioSet': await get(() => api.list('audiosets'))
    };
  }
  /** the other rulebooks of the club, and the Default one where the rules are compared with something else */
  async function loadOthers(title: string, baseName: string): Promise<Other[]> {
    const books = ((await Promise.resolve().then(() => api.list('rulebooks' as SF.Entity)).catch(() => [])) || []) as unknown as Record<string, unknown>[]; // prettier-ignore
    return [...(baseName === 'Default' ? [] : [Rec.DEFAULT_RECORD() as Record<string, unknown>]), ...books.filter(b => !Rec.isDefault(b))]
      .filter(b => b.name !== title)
      .map(b => ({ id: String(b.id), name: String(b.name), values: { ...Rec.flat(Rules.DEFAULT), ...Rec.flat(Rec.rulebookOf(b)) } }));
  }
  /** what a rule can name, with what it names now (also when that is not on this computer) */
  const namesFor = (path: string, now: SF.RallyPick | null): SF.RallyPick[] => {
    const list = named[path] || [];
    return now && !list.some(x => x.id === now.id) ? [now, ...list] : list;
  };
  function control(f: SF.RallyRuleField, v: any, refs: Refs, off: boolean): string {
    // any: the value of the rule -- prettier-ignore
    const name = f.path;
    if (f.group === 'show') return K.pick(name, [['', 'As on this computer'], ...namesFor(name, v).map((x): [string, string] => [x.id, x.name])], v?.id || '', f.label, off); // prettier-ignore
    if (f.type === 'bool') return K.sw(name, v === true, f.label, off);
    if (f.type === 'enum') {
      const o = f.options!,
        short = o.length <= 5 && o.reduce((n, x) => n + x[1].length, 0) <= 58;
      return short ? K.seg(name, o, v, f.label, off) : K.pick(name, o, v, f.label, off);
    }
    if (f.type === 'int' || f.type === 'num') return K.step(name, v, { label: f.label, min: f.min, max: f.max, by: W.stepOf(f), unit: W.UNIT[name] || f.unit, off }); // prettier-ignore
    if (f.type === 'numbers' && !f.length) return K.input(name, (v as number[]).join('-'), f.label, { off });
    if (name === 'champ.tagTables')
      return K.input(name, (v as string[]).join(', '), f.label, { off, hold: 'Such as newcomer, veteran', max: 200 });
    if (name === 'awards')
      return `<span class="ru-list">${(v as SF.RallyAward[]).map((a, i) => `<span class="ru-item">${K.sw(`awards|${i}.on`, a.on, a.label, off)}${K.input(`awards|${i}.label`, a.label, 'Name of the award', { max: 60, off })}${K.pick(`awards|${i}.rule`, AWARD_RULE, a.rule, `How ${a.label} is won`, off)}${K.pick(`awards|${i}.among`, [...AMONG, ...tagsIn(refs, v), ...clubsIn(refs, v), ...refs.raceclasses.map((c): [string, string] => ['class:' + c.id, String(c.name)])], amongOf(a), `Who can win ${a.label}`, off)}${K.pick(`awards|${i}.surface`, [['', 'On every stage'], ...SURFACES.map((s): [string, string] => [s, 'On ' + s])], a.filter.surface || '', `Where ${a.label} counts`, off)}${off ? '' : K.btn('drop', '×', { id: `awards|${i}`, cls: 'sm ghost', title: 'Take it out' })}</span>`).join('')}${off ? '' : K.btn('more', 'Add your own award', { id: name })}</span>`; // prettier-ignore
    if (name === 'control.checklist')
      return `<span class="ru-list">${(v as SF.RallyCheckItem[]).map((x, i) => `<span class="ru-item">${K.sw(`${name}|${i}.on`, x.on, x.label, off)}${K.input(`${name}|${i}.label`, x.label, 'What is checked', { max: 60, off })}${x.kind === 'measure' ? `<small class="rq-hint">${x.field === 'rearAxleMm' ? 'measured, against the class' : 'measured'}</small>` : '<small class="rq-hint">pass or fail</small>'}${off || (f.def as SF.RallyCheckItem[]).some(d => d.id === x.id) ? '' : K.btn('drop', '×', { id: `${name}|${i}`, cls: 'sm ghost', title: 'Take it out' })}</span>`).join('')}${off ? '' : K.btn('more', 'Add your own check', { id: name })}</span>`; // prettier-ignore
    const html = Forms.ruleHtml(f, v, f.path, refs);
    return off ? `<fieldset disabled class="ru-off">${html}</fieldset>` : html;
  }
  const slug = (list: readonly { id: string }[], start: string) => {
    let n = 1;
    while (list.some(x => x.id === start + n)) n++;
    return start + n;
  };
  // A list of numbers as it is typed: 25-20-16, 25 20 16, or 25,20,16. A comma in a number (2,5) is a decimal sign only when the numbers are kept apart by
  // something else.
  function numbersOf(typed: unknown): number[] {
    const text = String(typed),
      list = !/[^\d.,]/.test(text.trim()) || /\d,\d+,\d/.test(text);
    return (text.match(list ? /\d+(?:\.\d+)?/g : /\d+(?:[.,]\d+)?/g) || []).map(x => Number(x.replace(',', '.')));
  }
  // the value of a rule after `name` (path, or path|part) was set
  function setRule(values: Values, name: string, typed: any, refs: Refs): Values {
    // any: what the control holds -- prettier-ignore
    const [path, at = ''] = [name.split('|')[0], name.split('|').slice(1).join('|')],
      f = Rules.field(path)!,
      now = values[path];
    if (typed === null) return values;
    let v: any; // any: the value of the rule
    // (a chance with a switch of its own: off is 0, on is the usual chance)
    if (at === 'on' && f.type === 'num') v = typed === true ? f.def : 0;
    else if (f.group === 'show') {
      const x = namesFor(path, now).find(y => y.id === typed);
      v = x ? { id: x.id, name: x.name } : null;
    } else if (f.type === 'numbers' && !f.length && !at)
      v = numbersOf(typed).slice(0, 60);
    else if ((path === 'awards' || path === 'control.checklist') && at) {
      const [i, key] = at.split('.'),
        list = structuredClone(now),
        x = list[Number(i)];
      if (key === 'on') x.on = typed === true;
      else if (key === 'label') x.label = String(typed).trim() || x.label;
      else if (key === 'rule') x.rule = typed;
      else if (key === 'surface') x.filter = { ...x.filter, surface: typed || undefined };
      else if (key === 'among') {
        const [kind, ...more] = String(typed).split(':'),
          id = more.join(':');
        x.filter = { ...(x.filter.surface ? { surface: x.filter.surface } : {}), ...(kind === 'tag' ? { tag: id } : kind === 'club' ? { club: id } : kind === 'rtr' ? { rtr: true } : kind === 'class' ? { classId: id } : {}) }; // prettier-ignore
      }
      v = list;
    } else v = Forms.ruleSet(f, now, at, typed, refs);
    // (the engine says what the rule can hold: a number outside its limits becomes the limit)
    const fixed = Rules.get(Rules.clean({ [path]: v }).rulebook, path);
    return { ...values, [path]: fixed };
  }
  function addItem(values: Values, path: string): Values {
    const list = values[path];
    return {
      ...values,
      [path]:
        path === 'awards'
          ? [...list, { id: slug(list, 'own'), label: 'Own award', on: true, filter: {}, rule: 'lowestTotal' }]
          : [...list, { id: slug(list, 'own'), label: 'Own check', on: true, kind: 'tick' }]
    };
  }

  // ---- the parts of the editor (pure) ----
  interface Other {
    id: string;
    name: string;
    values: Values;
  }
  interface View {
    values: Values;
    base: Values;
    /** what the base is called: 'Default', 'Rulebook' */
    baseName: string;
    group: string;
    find: string;
    mode: 'rules' | 'words' | 'diff' | 'sections';
    advanced: boolean;
    open: boolean;
    readOnly: boolean;
    refs: Refs;
    /** other rulebooks to compare with, and the one that is chosen ('' = the base) */
    others?: readonly Other[];
    against?: string;
    /** the sections this club never uses */
    hidden?: readonly string[];
    /** a championship follows this rulebook, so its championship rules do something, also as they are in the Default rulebook */
    champ?: boolean;
    /** one stage: only what a stage may set itself */
    stage?: boolean;
  }
  const changedOf = (v: Pick<View, 'values' | 'base'>) => new Set(Rules.SCHEMA.filter(f => !same(v.values[f.path], v.base[f.path])).map(f => f.path)); // prettier-ignore
  const only = (v: View, list: SF.RallyRuleField[]) => (v.stage ? list.filter(f => f.stage) : list);
  // what another rule does to this one ('' : nothing)
  const warnOf = (path: string, values: Values) =>
    path === 'penalties.lateToLineSec' && values[path] && !values['run.callRepeatSec']
      ? 'Never offered now: "Repeat the call after" (under Start and run) is 0, so a car is called once.'
      : '';
  // own: another control or hint for this rule, or a line under it (HTML)
  function rowOf(v: View, f: SF.RallyRuleField, own: { control?: string; hint?: string; under?: string } = {}): string {
    if (Plug.has(f.path)) own = { control: Plug.control(f.path, v.values[f.path], v.readOnly), under: Plug.under(f.path, v.values[f.path], v.readOnly), ...own }; // prettier-ignore
    const diff = !same(v.values[f.path], v.base[f.path]),
      under = W.needs(f.path),
      wide =
        [
          'awards',
          'control.checklist',
          'penalties.own',
          'champ.points',
          'entries.classes',
          'game.tyres.table',
          'game.weather.startRain',
          'game.weather.startSnow'
        ].includes(f.path) || f.type === 'enums';
    return K.row(f.label, own.hint ?? W.HINTS[f.path] ?? '', own.control ?? control(f, v.values[f.path], v.refs, v.readOnly), {
      cls: `${under ? 'ss-sub' : ''}${diff ? ' ru-diff' : ''}${wide ? ' ru-wide' : ''}`,
      under: (own.under || '') + ((w: string) => (w ? `<span class="ss-desc ru-amb">${esc(w)}</span>` : ''))(warnOf(f.path, v.values)) + (diff ? `<span class="ru-was">${esc(v.baseName)}: ${esc(Rules.valueText(f.path, v.base[f.path]))}${v.readOnly ? '' : ` <button type="button" class="rq-link" data-do="reset" data-id="${esc(f.path)}">Reset</button>`}</span>` : '') // prettier-ignore
    });
  }
  function rulesHtml(v: View): string {
    if (v.find.trim()) {
      const hits = only(v, W.find(v.find, v.values));
      return hits.length ? W.GROUPS.filter(g => hits.some(f => f.group === g.id)).map(g => `<h4 class="ru-g">${esc(g.label)}</h4><div class="ss-sheet">${hits.filter(f => f.group === g.id).map(f => rowOf(v, f)).join('')}</div>`).join('') : K.empty('search', 'No rule found', 'Try another word, such as "lights", "tie" or "points".'); // prettier-ignore
    }
    const g = W.GROUPS.find(x => x.id === v.group)!,
      head = `<div class="ru-gh"><h3>${esc(g.label)}</h3><p>${esc(g.ask)}</p></div>`;
    // (WP8: the rally game systems get their own section here, with its tables per system: RulebookUI.setGameSection)
    if (v.group === 'game') return head + (gameSection ? gameSection(v) : gamePlace(v));
    const changed = changedOf(v),
      { shown, more } = W.rows(v.group, v.values, v.advanced || v.open, changed),
      a = only(v, shown),
      b = only(v, more);
    if (!a.length && !b.length) return head + K.empty('rules', 'Nothing here for one stage', 'These rules are the same for the whole rally.'); // prettier-ignore
    return `${head}<div class="ss-sheet">${a.map(f => rowOf(v, f)).join('')}</div>${b.length ? `<button type="button" class="ru-more" data-do="open"><b>Only if you need it · ${plural(b.length, 'row')}</b><span>${esc(b.slice(0, 5).map(f => f.label).join(' · '))}${b.length > 5 ? ' …' : ''}</span></button>` : ''}`; // prettier-ignore
  }
  let gameSection: ((v: View) => string) | null = null;
  const gamePlace = (v: View) =>
    `<div class="ru-game" data-game-systems>${K.empty('dice', W.status('game', W.cfgOf(v.values)) === 'All off' ? 'The game systems are off' : 'Some game systems are on', 'With everything off, a run is just its measured time and nothing on screen mentions tyres or weather. The settings of the game systems come in a later version.')}</div>`; // prettier-ignore
  function wordsHtml(values: Values): string {
    return `<div class="ru-words"><h3>How tonight works</h3>${W.plain(values).map(([h, t]) => `<h4>${esc(h)}</h4><p>${esc(t)}</p>`).join('')}</div>`; // prettier-ignore
  }
  function diffHtml(v: Pick<View, 'values' | 'base' | 'baseName' | 'readOnly'>, name: string): string {
    const list = Rules.diff(v.values, v.base),
      other = v.baseName === 'Default' ? 'the Default rulebook' : ['Rulebook', 'Rally'].includes(v.baseName) ? 'the ' + v.baseName.toLowerCase() : v.baseName; // prettier-ignore
    if (!list.length) return K.empty('check', 'No differences', `Every rule is as in ${other}.`); // prettier-ignore
    let group = '';
    return `<div class="rq-box"><header><b>Differs from ${esc(other)}</b><small>${plural(list.length, 'difference')}</small>${v.readOnly ? '' : `<span class="rq-r">${K.btn('reset-all', 'Reset all', { cls: 'sm ghost' })}</span>`}</header><div class="rq-scroll"><table class="rq-t ru-dt"><thead><tr><th>Setting</th><th>${esc(v.baseName)}</th><th>${esc(name)}</th><th></th></tr></thead><tbody>${list.map(d => { const h = d.group === group ? '' : `<tr class="rq-blk"><td colspan="4">${esc(d.group)}</td></tr>`; group = d.group; return `${h}<tr><td>${esc(d.label)}</td><td><s>${esc(d.fromText)}</s></td><td><b>${esc(d.toText)}</b></td><td>${v.readOnly ? '' : `<button type="button" class="rq-link" data-do="reset" data-id="${esc((d.paths || [d.path]).join(' '))}">Reset</button>`}</td></tr>`; }).join('')}</tbody></table></div></div>`; // prettier-ignore
  }
  /** the differences with the base, or with another rulebook of the club */
  function compareHtml(v: View, name: string): string {
    const x = v.others?.find(o => o.id === v.against),
      first = v.baseName === 'Default' ? 'Default rulebook' : `The ${v.baseName.toLowerCase()} it follows`;
    const pick = v.others?.length ? `<div class="ss-sheet ru-against">${K.row('Compare with', '', K.pick('against', [['', first], ...v.others.map((o): [string, string] => [o.id, o.name])], x?.id || '', 'Compare with'))}</div>` : ''; // prettier-ignore
    return pick + (x ? diffHtml({ values: v.values, base: x.values, baseName: x.name, readOnly: true }, name) : diffHtml(v, name));
  }
  function railHtml(v: View, usedBy: readonly string[]): string {
    const c = W.cfgOf(v.values),
      changed = new Set([...changedOf(v)].map(p => Rules.field(p)!.group)),
      item = (g: (typeof W.GROUPS)[number]) => `<button type="button" data-do="group" data-id="${g.id}"${v.mode === 'rules' && !v.find.trim() && g.id === v.group ? ' aria-current="true"' : ''}>${ico(g.icon)}<span><b>${esc(g.label)}</b><small>${esc(W.status(g.id, c))}</small></span>${changed.has(g.id) ? '<em>Changed</em>' : ''}</button>`, // prettier-ignore
      groups = v.stage ? W.GROUPS.filter(g => Rules.SCHEMA.some(f => f.stage && f.group === g.id)) : W.GROUPS,
      away = groups.filter(g => !v.stage && v.hidden?.includes(g.id)),
      still = away.filter(g => W.isOn(g.id, c) || (g.id === 'champ' && !!v.champ)),
      seen = groups.filter(g => !away.includes(g)),
      line = (g: (typeof W.GROUPS)[number]) => `<button type="button" class="ru-line" data-do="group" data-id="${g.id}"${v.mode === 'rules' && !v.find.trim() && g.id === v.group ? ' aria-current="true"' : ''}><span>${esc(g.label)}</span><em>On</em></button>`; // prettier-ignore
    return `<label class="rq-find">${ico('search', 14)}<input type="search" data-find placeholder="Search settings" aria-label="Search settings" value="${esc(v.find)}"></label><div class="rq-rl">${v.stage ? 'Rules of a stage' : 'Simple settings first'}</div>${seen.filter(g => g.first).map(item).join('')}${v.stage ? '' : `${seen.some(g => !g.first) ? `<div class="rq-rl">Only if you need it</div>${seen.filter(g => !g.first).map(item).join('')}` : ''}${still.length ? `<div class="rq-rl">Hidden, but switched on</div>${still.map(line).join('')}` : ''}<button type="button" class="ru-line" data-do="sections"${v.mode === 'sections' ? ' aria-current="true"' : ''}><span>Choose the sections</span><em>${away.length ? `${away.length} hidden` : ''}</em></button><div class="ru-usedby"><b>Used by</b>${usedBy.length ? usedBy.slice(0, 4).map(x => `<span>${esc(x)}</span>`).join('') : '<span>Nothing yet</span>'}</div>`}`; // prettier-ignore
  }
  const sectionsHtml = (v: View) =>
    `<div class="ru-gh"><h3>Which sections does your club use?</h3><p>What you switch off is left out of the list, in every rulebook. The rules in it stay as they are, and a section that does something stays in the list as a line.</p></div><div class="ss-sheet">${W.GROUPS.filter(g => W.CAN_HIDE.includes(g.id)).map(g => K.row(g.label, g.ask, K.sw('section|' + g.id, !v.hidden?.includes(g.id), g.label))).join('')}</div>`; // prettier-ignore
  const mainHtml = (v: View, name: string) =>
    v.mode === 'sections' ? sectionsHtml(v) : v.mode === 'words' ? wordsHtml(v.values) : v.mode === 'diff' ? compareHtml(v, name) : `${v.stage ? '' : `<button type="button" class="ru-plain" data-do="words"><b>In plain words</b><span>${esc(Rules.describe(W.cfgOf(v.values))[Math.max(0, W.GROUPS.findIndex(g => g.id === v.group))])}</span></button>`}${rulesHtml(v)}`; // prettier-ignore

  // ---- the window ----
  interface EditOptions {
    title: string;
    eyebrow: string;
    values: Values;
    /** what the values are compared with (default: the Default rulebook) */
    base?: Values;
    baseName?: string;
    refs: Refs;
    usedBy?: readonly string[];
    champ?: boolean;
    readOnly?: boolean;
    stage?: boolean;
    ok?: string;
    foot?: string;
    group?: string;
    /** saves the values: '' or why it could not */
    save: (values: Values, differ: Values) => Promise<string | void>;
    /** the built-in rulebook: the button that makes a copy to change */
    copy?: () => unknown;
  }
  async function edit(o: EditOptions): Promise<boolean> {
    const base = o.base || Rec.flat(Rules.DEFAULT),
      start: Values = { ...Rec.flat(Rules.DEFAULT), ...o.values },
      v: View = { values: structuredClone(start), base: { ...Rec.flat(Rules.DEFAULT), ...base }, baseName: o.baseName || 'Default', group: o.group || 'run', find: '', mode: 'rules', advanced: SettingsSheet.level() === 'advanced', open: false, readOnly: !!o.readOnly, refs: o.refs, stage: o.stage, champ: !!o.champ, hidden: W.hiddenOf(state.settings?.hiddenRules) }; // prettier-ignore
    let again = false;
    const r = await K.win<'saved'>({
      label: o.title,
      cls: 'ru-editor',
      before: async () => same(v.values, start) || (await Dialog.confirm('Discard your unsaved changes?', { ok: 'Discard changes', cancel: 'Keep editing', danger: true })) === true, // prettier-ignore
      draw() {
        const n = Rules.diff(v.values, v.base).length;
        return K.frame({
          eyebrow: o.eyebrow,
          title: o.title,
          under: o.stage ? '' : chipsHtml(v.values, changedOf(v)),
          right: `${n ? `<span class="ru-badge">${plural(n, 'difference')}</span>` : ''}${SettingsSheet.levelHtml()}`,
          body: `<div class="ru-eb"><nav class="rq-rail" data-scroll aria-label="Groups of rules">${railHtml(v, o.usedBy || [])}</nav><main class="rq-main" data-scroll>${mainHtml(v, o.title)}</main></div>`,
          foot: `<span class="rq-hint">${esc(o.foot || '')}</span>${v.mode === 'words' ? K.btn('print', 'Print the rule sheet', { cls: 'ghost' }) : ''}${K.btn(v.mode === 'diff' ? 'rules' : 'diff', v.mode === 'diff' ? 'Back to the rules' : `Differences (${n})`, { cls: 'ghost' })}${v.readOnly ? `${K.btn('close', 'Close', { cls: '' })}${o.copy ? K.btn('copy', 'Copy to change', { cls: 'primary' }) : ''}` : `${K.btn('close', 'Cancel', { cls: '' })}${K.btn('save', o.ok || 'Save rulebook', { cls: 'primary' })}`}` // prettier-ignore
        });
      },
      hands(w) {
        const go = (more: Partial<View>) => {
          Object.assign(v, more);
          w.draw();
          if (more.group || more.mode) w.box.querySelector('main')!.scrollTop = 0;
        };
        const section = async (id: string, use: boolean) => {
          const hidden = W.CAN_HIDE.filter(g => (g === id ? !use : v.hidden!.includes(g)));
          state.settings = await api.setSettings({ hiddenRules: hidden });
          go({ hidden });
        };
        const plugin = async (path: string, id: string) => {
          try {
            const rules = await Plug.take(path, id);
            go({ values: { ...v.values, [path]: rules } });
          } catch (e) {
            w.draw(); // (the choice goes back to what the rulebook has)
            await Dialog.alert((e as Error).message, { title: 'These rules cannot be used' });
          }
        };
        if (!o.stage)
          void Promise.all([Plug.load(), loadNamed(), loadOthers(o.title, v.baseName).then(l => (v.others = l))]).then(
            () => w.box.open && w.draw()
          );
        w.box.addEventListener('click', (ev: MouseEvent) => {
          const t = ev.target as HTMLElement,
            l = t.closest('[data-level]') as HTMLElement | null,
            ra = t.closest('[data-ra]') as HTMLElement | null;
          if (l) {
            SettingsSheet.setLevel(l.dataset.level);
            return go({ advanced: SettingsSheet.level() === 'advanced', open: false });
          }
          if (ra && !v.readOnly) go({ values: setRule(v.values, ra.dataset.ra!, true, v.refs) });
        });
        w.box.addEventListener('change', (ev: Event) => {
          const f = ev.target as HTMLInputElement;
          if (f.dataset?.rv === undefined || v.readOnly) return;
          go({ values: setRule(v.values, f.dataset.rv, f.type === 'checkbox' ? f.checked : f.value, v.refs) });
        });
        w.box.addEventListener('input', (ev: Event) => {
          const f = ev.target as HTMLInputElement;
          if (f.dataset?.find === undefined) return;
          const at = f.selectionStart;
          Object.assign(v, { find: f.value, mode: 'rules' });
          w.draw();
          const back = w.box.querySelector('[data-find]') as HTMLInputElement;
          back.focus();
          back.setSelectionRange(at, at);
        });
        return {
          set: (name, value) =>
            name === 'against'
              ? go({ against: String(value) })
              : name.startsWith('section|')
                ? void section(name.slice(8), value === true)
                : v.readOnly
                  ? undefined
                  : Plug.has(name)
                    ? plugin(name, String(value))
                    : go({ values: setRule(v.values, name, value, v.refs) }),
          async act(name, el) {
            const id = el.dataset.id || '';
            if (name === 'group') return go({ group: id, mode: 'rules', find: '', open: false });
            if (name === 'open') return go({ open: true });
            if (name === 'print') {
              try {
                const r = await RuleSheet.print({ name: o.title, words: W.plain(v.values) });
                if (r?.saved) await Dialog.alert(`The rule sheet is saved: ${r.path}`);
              } catch (e: unknown) {
                await Dialog.alert('Could not make the PDF: ' + (e as Error).message);
              }
              return;
            }
            if (name === 'words' || name === 'diff' || name === 'rules' || name === 'sections') return go({ mode: name });
            if (name === 'plugin-again') return plugin(id, v.values[id].id);
            if (name === 'reset') return go({ values: { ...v.values, ...Object.fromEntries(id.split(' ').map(p => [p, structuredClone(v.base[p])])) } }); // prettier-ignore
            if (name === 'reset-all') return go({ values: structuredClone(v.base) });
            if (name === 'more') return go({ values: addItem(v.values, id) });
            if (name === 'drop') {
              const [path, i] = id.split('|');
              return go({ values: { ...v.values, [path]: v.values[path].filter((_: unknown, k: number) => k !== Number(i)) } });
            }
            if (name === 'copy') {
              again = true;
              return w.close();
            }
            if (name === 'save') {
              const differ = Object.fromEntries([...changedOf(v)].map(p => [p, v.values[p]])),
                why = await o.save(v.values, differ);
              if (why) return w.fail(why);
              w.close('saved');
            }
          }
        };
      }
    });
    if (again) await o.copy!();
    return r === 'saved';
  }
  /** a file that was read: its differences are shown before anything is saved */
  async function importPreview(record: Values, warnings: readonly string[]): Promise<boolean> {
    const v = { values: Rec.flat(Rec.rulebookOf({ id: 'x', ...record })), base: Rec.flat(Rules.DEFAULT), baseName: 'Default', readOnly: true }; // prettier-ignore
    const r = await K.win<true>({
      label: 'Import a rulebook',
      cls: 'ru-mid',
      draw: () =>
        K.frame({
          eyebrow: 'Import a rulebook',
          title: record.name,
          under: chipsHtml(v.values),
          body: `<div class="ru-wb" data-scroll>${warnings.length ? `<p class="ru-warn">${ico('alert', 15)}${esc(`${plural(warnings.length, 'thing')} in the file could not be used and ${warnings.length === 1 ? 'was' : 'were'} changed or left out.`)}</p>` : ''}${diffHtml(v, record.name)}</div>`, // prettier-ignore
          foot: `${K.btn('close', 'Cancel', { cls: '' })}${K.btn('ok', 'Import it', { cls: 'primary' })}`
        }),
      hands: w => ({ act: name => (name === 'ok' ? w.close(true) : undefined) })
    });
    return r === true;
  }

  const parts = {
    cards,
    chipsHtml,
    control,
    setRule,
    addItem,
    rulesHtml,
    railHtml,
    mainHtml,
    wordsHtml,
    diffHtml,
    compareHtml,
    changedOf,
    rowOf,
    edit,
    importPreview,
    /** WP8: what draws the section "Rally game systems" of the editor; without it the section says that they come later */
    setGameSection(f: typeof gameSection) {
      gameSection = f;
    }
  };
  root.RulebookUI = parts;
  if (typeof module !== 'undefined') module.exports = parts;
  return parts;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RulebookUI: typeof RulebookUILib;
