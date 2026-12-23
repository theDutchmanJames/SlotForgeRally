// The rally game systems in the rulebook editor (SlotForge Rally, WP8): every system Off, Show only or On the clock, and a box with the rules of each system
// that is on. All of it is off in the Default rulebook, and every source of damage and of luck has its own switch. The rules, limits and sums are the
// engine's (rally/rulebook.ts, rally/systems); this only draws them, in the place RulebookUI keeps for it. Also here: the ready-made "Rally game night".
const GameSectionLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const Rules: typeof RallyRulebookLib = node ? require!('../rally/rulebook.js') : root.RallyRulebook;
  const Service: typeof RallyServiceLib = node ? require!('../rally/systems/service.js') : root.RallyService;
  const Sky: typeof RallyWeatherLib = node ? require!('../rally/systems/weather.js') : root.RallyWeather;
  const W: typeof RulebookWordsLib = node ? require!('./rulebookwords.js') : root.RulebookWords;
  const K: typeof SetupKitLib = node ? require!('./setupkit.js') : root.SetupKit;
  const UI: typeof RulebookUILib = node ? require!('./rulebookui.js') : root.RulebookUI;
  const { esc, ico } = K;
  type View = Parameters<typeof UI.rulesHtml>[0];
  type System = SF.RallyGameSystem;
  type Box = System | 'luck';

  // a night with every system to look at. Nothing of it is on the clock: whether a system may change the official time is for the club to choose
  const PRESET = {
    name: 'Rally game night',
    about: 'Every game system on, but only shown: no time changes until you put a system on the clock',
    values: {
      'game.service.mode': 'show',
      'game.fuel.mode': 'show',
      'game.tyres.mode': 'show',
      'game.tyres.spare.carry': true,
      'game.damage.mode': 'show',
      'game.damage.sources.deslot': false,
      'game.weather.mode': 'show',
      'game.luck.random': true
    } as Record<string, unknown>
  };

  const LOOK: Record<Box, { icon: string; title: string; sub: string }> = {
    service: { icon: 'damage', title: 'Service park & loops', sub: 'Where every choice is made' },
    tyres: { icon: 'tyre', title: 'Tyres', sub: 'Surface and weather, wear, punctures' },
    damage: { icon: 'alert', title: 'Damage & failures', sub: 'Every source has its own switch' },
    weather: { icon: 'weather', title: 'Weather', sub: 'Conditions per stage and slot' },
    fuel: { icon: 'fuel', title: 'Fuel load', sub: 'Weight, not a pit lane' },
    luck: { icon: 'dice', title: 'Luck and fairness', sub: 'Random events, and the same for everyone' }
  };
  const LIST: System[] = ['service', 'fuel', 'tyres', 'damage', 'weather'],
    BOXES: Box[] = ['service', 'tyres', 'damage', 'weather', 'fuel', 'luck'],
    COMPOUND = ['gravel', 'tarmac', 'snow', 'wet'] as const;
  const F = (path: string) => Rules.field(path)!;
  const modeOf = (v: View, s: System) => String(v.values[`game.${s}.mode`]) as SF.RallySystemMode;

  // the five systems, each with its three choices
  function systems(v: View): string {
    return `<div class="gs-list">${LIST.map(s => {
      const m = modeOf(v, s),
        path = `game.${s}.mode`,
        diff = m !== v.base[path];
      return `<div class="gs-sys gs-${s}${m === 'off' ? ' gs-off' : ''}${diff ? ' gs-diff' : ''}"><span class="gs-ic">${ico(LOOK[s].icon, 20)}</span><span><b>${esc(LOOK[s].title)}</b><small>${esc(W.HINTS[path])}</small>${diff ? `<span class="ru-was">${esc(v.baseName)}: ${esc(Rules.valueText(path, v.base[path]))}</span>` : ''}</span>${K.seg(path, F(path).options!, m, LOOK[s].title, v.readOnly)}</div>`; // prettier-ignore
    }).join('')}</div>`;
  }

  // ---- the controls the general rows do not have ----
  const small = (text: string) => `<span class="gs-note">${esc(text)}</span>`;
  // the compounds against the surfaces: numbers to read, or to type in Advanced
  function table(v: View): string {
    const f = F('game.tyres.table'),
      rows = Object.entries(v.values[f.path] as SF.RallyTyreTable),
      type = v.advanced && !v.readOnly,
      say = (n: number) => `${n > 0 ? '+' : ''}${n} %`;
    const html = `<table class="gs-table"><thead><tr><th scope="col">Compound</th>${COMPOUND.map(c => `<th scope="col">${c[0].toUpperCase() + c.slice(1)}</th>`).join('')}</tr></thead><tbody>${rows.map(([id, r]) => `<tr><th scope="row">${esc(r.label || id)}</th>${COMPOUND.map(c => (type ? `<td><input type="number" step="any" data-rv="${esc(`${f.path}|${id}.${c}`)}" value="${esc(r[c])}" aria-label="${esc(`${r.label || id} on ${c}`)}, %"></td>` : `<td class="${r[c] < 1 ? 'gs-good' : r[c] >= 3 ? 'gs-bad' : ''}">${esc(say(r[c]))}</td>`)).join('')}</tr>`).join('')}</tbody></table>`; // prettier-ignore
    return UI.rowOf(v, f, { control: html, hint: 'How much slower a compound is. The best tyre is 0 %.' });
  }
  // one number for every class, or one per class
  function perClass(v: View, path: string): string {
    const f = F(path),
      now = v.values[path] as number | Record<string, number>;
    if (typeof now !== 'number' || v.readOnly) return UI.rowOf(v, f);
    const each = v.refs.raceclasses?.length ? `<button type="button" class="rq-link" data-ra="${esc(path)}|each">A number per class</button>` : ''; // prettier-ignore
    return UI.rowOf(v, f, { control: K.step(path, now, { label: f.label, min: 0, by: 0.1, unit: f.unit }), under: each });
  }
  const LUCK_OFF = 'Random events are off under Luck and fairness, so this does not happen.';
  function puncture(v: View): string {
    const f = F('game.tyres.punctureBasePct'),
      now = Number(v.values[f.path]);
    return UI.rowOf(v, f, {
      control: K.sw(f.path + '|on', now > 0, 'Punctures', v.readOnly) + (now > 0 ? UI.control(f, now, v.refs, v.readOnly) : ''),
      under: now > 0 && v.values['game.luck.random'] !== true ? small(LUCK_OFF) : ''
    });
  }
  // how likely each weather is at the start, every number under its own name
  function start(v: View, f: SF.RallyRuleField, scale: readonly SF.RallyWeatherState[]): string {
    const now = v.values[f.path] as number[],
      html = scale.map((s, i) => `<label class="gs-part"><span>${esc(Sky.NAMES[s])}</span><input type="number" step="any" min="${f.min}" max="${f.max}" data-rv="${esc(f.path)}|n${i}" value="${esc(now[i])}"${v.readOnly ? ' disabled' : ''}></label>`).join(''); // prettier-ignore
    return UI.rowOf(v, f, { control: `<span class="gs-parts">${html}</span>`, hint: 'In parts of 100: a bigger number is more likely.' });
  }
  function row(v: View, f: SF.RallyRuleField): string {
    if (f.path === 'game.tyres.table') return table(v);
    if (f.path === 'game.tyres.punctureBasePct') return puncture(v);
    if (f.path === 'game.weather.startRain') return start(v, f, Sky.RAIN);
    if (f.path === 'game.weather.startSnow') return start(v, f, Sky.SNOW);
    if (f.path === 'game.fuel.useLPerScaleKm' || f.path.startsWith('game.damage.failPerScaleKm.')) return perClass(v, f.path);
    if (f.path === 'game.damage.sources.random' && v.values[f.path] === true && v.values['game.luck.random'] !== true) return UI.rowOf(v, f, { under: small(LUCK_OFF) }); // prettier-ignore
    return UI.rowOf(v, f);
  }

  // ---- a box per system that is on ----
  // how a night of five stages is cut into loops (the engine cuts it)
  function loops(v: View): string {
    const s = W.cfgOf(v.values).game.service,
      all = Service.loopsOf([1, 2, 3, 4, 5], s.loops);
    return `<div class="gs-loops" aria-label="Example with five stages">${all.map((l, i) => `<span class="gs-loop"><em>Loop ${i + 1}</em>${l.length} ${l.length === 1 ? 'stage' : 'stages'}</span>`).join(`<span class="gs-stop">${ico('damage', 14)}Service · ${esc(s.budgetMin)} min</span>`)}<small>A rally of five stages</small></div>`; // prettier-ignore
  }
  function note(v: View, b: Box): string {
    const c = W.cfgOf(v.values).game;
    if (b === 'weather') {
      const free = c.weather.mode === 'clock' && Object.values(c.weather.timePct).every(x => !x);
      return `<p class="gs-foot">${esc((c.tyres.mode === 'off' ? 'With Tyres on, wet and snow also change which tyres are right.' : 'Wet and snow change which tyres are right: see the table under Tyres.') + (free ? ' The weather itself costs no time yet: set how much slower it is with the rows "Slower in …" in Advanced.' : ''))}</p>`; // prettier-ignore
    }
    if (b === 'damage' && !Object.values(c.damage.sources).some(Boolean))
      return '<p class="gs-foot">Every source is off, so no car gets damage.</p>';
    return '';
  }
  function box(v: View, b: Box, shown: SF.RallyRuleField[]): string {
    const rows = shown.filter(f => f.path.startsWith(`game.${b}.`) && !f.path.endsWith('.mode'));
    if (!rows.length) return '';
    const m = b === 'luck' ? '' : Rules.valueText(`game.${b}.mode`, modeOf(v, b));
    return `<section class="gs-box gs-${b}" aria-label="${esc(LOOK[b].title)}"><header><span class="gs-ic">${ico(LOOK[b].icon, 17)}</span><span><h4>${esc(LOOK[b].title)}</h4><small>${esc(LOOK[b].sub)}</small></span>${m ? `<span class="ru-badge${m === 'On the clock' ? ' gs-clock' : ''}">${esc(m)}</span>` : ''}</header>${b === 'service' ? loops(v) : ''}<div class="ss-sheet">${rows.map(f => row(v, f)).join('')}</div>${note(v, b)}</section>`; // prettier-ignore
  }
  function html(v: View): string {
    const { shown, more } = W.rows('game', v.values, v.advanced || v.open, UI.changedOf(v)),
      on = LIST.filter(s => modeOf(v, s) !== 'off'),
      boxes = BOXES.map(b => box(v, b, shown)).join('');
    const say = !on.length
      ? 'With everything off, a run is just its measured time and nothing on screen mentions tyres or weather.' + (v.readOnly ? ' Copy this rulebook, or make a new Rally game night, to switch systems on.' : '') // prettier-ignore
      : on.some(s => modeOf(v, s) === 'clock')
        ? 'On the clock adds the effect to the measured time. The measured time is always kept, so the rally can be worked out again with other settings.'
        : 'Show only: the systems are on the screens and in the commentary, and no time changes.';
    return `<div class="gs-all">${systems(v)}<p class="gs-say">${ico('info', 17)}<span>${esc(say)} Track power is never touched.</span></p>${boxes ? `<div class="gs-boxes">${boxes}</div>` : ''}${more.length ? `<button type="button" class="ru-more" data-do="open"><b>Only if you need it · ${more.length} ${more.length === 1 ? 'row' : 'rows'}</b><span>${esc(more.slice(0, 5).map(f => f.label).join(' · '))}${more.length > 5 ? ' …' : ''}</span></button>` : ''}</div>`; // prettier-ignore
  }

  const api = { PRESET, LOOK, html };
  if (!node) UI.setGameSection(html);
  root.GameSection = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var GameSection: typeof GameSectionLib;
