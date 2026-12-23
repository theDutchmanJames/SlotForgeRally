// The two cards of Home that belong to the rally game systems (SlotForge Rally): the weather per stage, and the tyres of the cars. They are only offered
// while the rulebook of the rally has their system on. Every value comes from rallygame.ts, which asks the engine; nothing is worked out here. No page.
const HomeGameLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const G: typeof RallyGameLib = node ? require!('../rallygame.js') : root.RallyGame;
  const A: typeof GameArtLib = node ? require!('../gameart.js') : root.GameArt;
  const T: typeof HallTextLib = node ? require!('../hall/halltext.js') : root.HallText;
  const Service: typeof RallyServiceLib = node ? require!('../rally/systems/service.js') : root.RallyService;
  const Rot: typeof RallyRotationLib = node ? require!('../rally/rotation.js') : root.RallyRotation;
  const Fx: typeof RallyEffectsLib = node ? require!('../rally/systems/effects.js') : root.RallyEffects;
  type Scene = SF.HallScene;
  const { esc } = T;
  const n1 = (v: number) => String(Math.round(v * 10) / 10);
  const pct = (v: number) => `+${Math.round(v * 100) / 100} %`;
  const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
  const badge = (text: string, clock: boolean) => `<span class="rm-sys${clock ? ' rm-clk' : ''}">${esc(text)}</span>`;

  /** the systems of the rally on Home that are on */
  const on = (s: Pick<Scene, 'cfg'> | null): SF.RallyGameSystem[] =>
    s ? (Object.keys(G.SYSTEM) as SF.RallyGameSystem[]).filter(k => G.modeOf(s.cfg, k) !== 'off') : [];
  // (the same scene gives the same screen: both cards read it)
  const known = new WeakMap<Scene, SF.RallyFrameGame | null>();
  function screen(s: Scene): SF.RallyFrameGame | null {
    if (!known.has(s)) known.set(s, G.screen(G.ofScene(s)));
    return known.get(s)!;
  }

  // ---- the weather ----
  const HARD: Record<SF.RallyWeatherState, number> = { dry: 0, damp: 1, fog: 2, lightSnow: 3, wet: 3, snow: 4, heavyRain: 4 };
  function weather(s: Scene) {
    const g = screen(s);
    if (!g || g.modes.weather === 'off') return null;
    const count = g.weather[0]?.slots.length || 1,
      over = s.event.state === 'provisional' || s.event.state === 'final',
      slot = over ? count : Math.max(1, Math.min(count, s.event.slot || 1)),
      now = g.weather.map(w => ({ stage: s.event.stages.find(e => e.stage === w.stage)!, at: w.slots[slot - 1], then: w.slots[slot] })),
      hard = (w: SF.RallyFrameWeather) => HARD[w.state] + (w.fog ? 1 : 0);
    if (!now.length) return { icon: 'weather', body: '<p class="rm-none">This rally has no stages yet.</p>' };
    // the stage with the worst weather is the one to look at, and the first change that comes
    const top = now.reduce((a, b) => (hard(b.at) > hard(a.at) ? b : a)),
      change = now.find(x => x.then && x.then.text !== x.at.text),
      hand = g.weatherBy === 'hand',
      unsure = !hand && s.cfg.game.weather.forecast === 'uncertain' ? ' (uncertain)' : '',
      clock = g.modes.weather === 'clock';
    const say = `Stage ${top.stage.stage} ${top.at.forecast ? `at the start, forecast${unsure}` : over ? 'at the end' : 'now'}`,
      then = change
        ? ` · ${hand ? 'then' : 'forecast for'} Stage ${change.stage.stage}: <b>${esc(change.then.text.toLowerCase())}</b>${unsure}`
        : '';
    return {
      icon: 'weather',
      cls: `sky${['lightSnow', 'snow'].includes(top.at.state) ? ' snow' : ''}`,
      head: badge(`${hand ? 'By hand' : 'Simulated'} · ${G.modeWord(g.modes.weather)}`, clock),
      body: `<div class="rm-sky">${A.weather(top.at, 50)}<b>${esc(top.at.text)}</b><span>${esc(say)}${then}</span></div><div class="rm-wx" style="--n:${Math.min(now.length, 5)}">${now.map(x => `<div${x === top ? ' class="now"' : ''} style="--c:${T.colourOf(x.stage)}" title="${esc(`${x.stage.name}${x.then ? `, next slot: ${x.then.text.toLowerCase()}` : ''}`)}"><b>S${x.stage.stage}</b>${A.weather(x.at, 18)}${esc(x.at.text)}</div>`).join('')}</div>`, // prettier-ignore
      foot: `${hand ? 'Set by the Director in Hall Control.' : `Seed <b>${esc(g.seed)}</b> · the same weather for every car on a stage in the same slot.`} ${g.modes.tyres === 'off' ? '' : 'Changes which tyres are right. '}${clock ? 'On the clock: it changes times as the rulebook says.' : 'Show only: it never changes a time.'}` // prettier-ignore
    };
  }

  // ---- the tyres ----
  // how the set of a car looks: its name, a line under it and how much of it is worn
  const set = (name: string, sub: string, wear: number | null, cliff: number, cls = '') =>
    `<div class="rm-set${cls}${wear === null || wear < cliff * 0.7 ? '' : wear < cliff ? ' warn' : ' bad'}">${cls.includes(' on') ? '<span class="mtd">ON</span>' : ''}<b>${esc(name)}</b><small>${esc(sub)}</small>${wear === null ? '' : `<span class="life"><i style="width:${Math.max(2, Math.min(100, wear)).toFixed(0)}%"></i></span>`}</div>`; // prettier-ignore
  function carHtml(s: Scene, e: SF.RallyEntry, c: SF.RallyFrameGameCar): string {
    const x = G.ofScene(s),
      { cfg } = s,
      t = c.tyres!,
      cliff = cfg.game.tyres.cliffPct,
      has = (stage: number) => s.results.some(r => r.entryId === e.entryId && r.stage === stage && Rot.hasResult(r)),
      stops = G.stopsOf(x, e.entryId),
      past = stops.filter(p => p.state === 'closed' || (p.state === 'open' && !!p.own)).pop(),
      fresh = !!past && past.loop > 0 && !past.next.some(n => has(n.stage)),
      // the set that came off at the last service where it was changed
      off = stops.filter(p => p.loop > 0 && p.stop.card.tyres !== 'keep' && (p === past || p.state === 'closed')).pop(),
      left = Service.setsLeft((past || stops[0])?.stop.after || { setsUsed: 1 }, cfg),
      of = cfg.game.tyres.setsPerEvent,
      waits = stops.some(p => p.loop > 0 && p.state === 'open' && !p.own),
      v = fresh ? c.service : null;
    const facts = [
      T.nameOf(e),
      c.fuel ? `fuel ${n1(c.fuel.l)} L` : '',
      v?.repairs.length
        ? `repair: ${v.repairs.map(r => `${r.name.toLowerCase()}, level ${r.level}`).join('; ')} (${n1(v.min.repairs)} min)`
        : '',
      waits ? 'at service, nothing chosen yet' : ''
    ].filter(Boolean);
    const sets = [
      set(
        `${t.name}${t.wear ? '' : ' · new'}`,
        `${n1(t.wear)} % worn${t.fresh && fresh ? ' · fitted at service' : ''}`,
        t.wear,
        cliff,
        ' on'
      ),
      off ? set(G.nameOfTyre(off.stop.before.tyres.compound, cfg), `${n1(off.stop.before.tyres.wear)} % worn · taken off`, off.stop.before.tyres.wear, cliff) : '', // prettier-ignore
      G.modeOf(cfg, 'service') === 'off' ? '' : set(left === Infinity ? 'New sets' : left ? `${T.plural(left, 'new set')} left` : 'No new set left', of ? `of ${of} for the rally` : 'as many as you like', null, cliff), // prettier-ignore
      t.spare ? set('Spare wheel', `carried · ${pct(cfg.game.tyres.spare.weightPct)} weight`, null, cliff) : ''
    ].join('');
    return `<div class="rm-tcar"><div class="rm-tcn">${T.plate(e.no, true)}<span>${esc(e.carName || T.nameOf(e))} <small>· ${esc(facts.join(' · '))}</small></span></div><div class="rm-sets">${sets}</div>${effect(s, e)}</div>`;
  }
  // the last run the tyres did something to, as the sum of the results
  function effect(s: Scene, e: SF.RallyEntry): string {
    const ofTyres = (r: SF.RallyResult) => (r.effects || []).filter(f => f.system === 'tyres'),
      // (in the order the car drives its stages)
      last = Fx.planOf(s.event, e).flatMap(p => s.results.filter(r => r.entryId === e.entryId && r.stage === p.stage && r.status === 'ok' && ofTyres(r).length > 0)).pop(); // prettier-ignore
    if (!last || last.measuredUs === null || last.stageUs == null) return '';
    const mine = ofTyres(last);
    const how = s.cfg.timing,
      st = s.event.stages.find(q => q.stage === last.stage)!,
      what = `${mine.some(f => f.kind === 'puncture') ? 'Puncture' : 'Tyres'} on Stage ${st.stage}`,
      counted = mine.some(f => f.counted),
      own = mine.filter(f => f.counted).reduce((a, f) => a + f.us, 0),
      other = last.stageUs - last.measuredUs - own,
      plain = (us: number) => T.gap(us, how).replace('+', ''),
      num = (t: string, cls = '') => `<span class="rm-num${cls}">${esc(t)}</span>`,
      sum = counted
        ? `<span class="muted">Measured</span>${num(T.time(last.measuredUs, how))}<span class="muted">+ tyres</span>${num(plain(own), ' eff')}${other ? `<span class="muted">${other > 0 ? '+' : '−'} other effects</span>${num(plain(Math.abs(other)), ' eff')}` : ''}<span class="muted">= stage time</span>${num(T.time(last.stageUs, how), ' sum')}` // prettier-ignore
        : `<span class="muted">Stage time</span>${num(T.time(last.stageUs, how), ' sum')}${num(T.gap(mine.reduce((a, f) => a + f.us, 0), how), ' eff')}<span class="muted">shown, not counted</span>`; // prettier-ignore
    return `<div class="rm-fx">${T.tile(st, 'sm')}<b>${esc(what)}</b>${sum}</div>`;
  }
  function tyres(s: Scene, count: number) {
    const g = screen(s);
    if (!g || g.modes.tyres === 'off') return null;
    // the cars at service first (the ones with a card before the ones without), then the cars that still drive, then the ones that are done
    const rank = (id: string) => {
      const c = g.cars[id];
      return c.service?.open ? (c.service.chosen ? 0 : 1) : c.next !== null ? 2 : 3;
    };
    const cars = s.event.entries.filter(e => g.cars[e.entryId]?.tyres && g.cars[e.entryId].damage?.out !== 'event').sort((a, b) => rank(a.entryId) - rank(b.entryId) || a.no - b.no), // prettier-ignore
      list = cars.slice(0, count),
      clock = g.modes.tyres === 'clock';
    return {
      icon: 'tyre',
      tag: g.modes.service === 'off' ? '' : `${n1(g.budgetMin)} min service`,
      head: badge(cap(G.modeWord(g.modes.tyres)), clock),
      body: list.length
        ? list.map(e => carHtml(s, e, g.cars[e.entryId])).join('')
        : '<p class="rm-none">The tyres show when the cars have checked in.</p>',
      foot: `${clock ? 'Tyres are <b>on the clock</b> in this rulebook, so results show <b>Measured · Effects · Stage time</b>; the measured time is always kept.' : 'Tyres are <b>show only</b> in this rulebook: no time changes.'}${cars.length > list.length ? ` ${list.length} of ${cars.length} cars.` : ''}` // prettier-ignore
    };
  }

  const api = { on, weather, tyres };
  root.HomeGame = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var HomeGame: typeof HomeGameLib;
