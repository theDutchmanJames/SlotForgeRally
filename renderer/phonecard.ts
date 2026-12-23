// The service card on the racer's phone (SlotForge Rally, approved preview service.html §5): what a phone gets of the service of one car, which choices may
// come back from it (a fixed list of fields and values, checked by the server and by the main window), and the card as text. The numbers come from
// rallygame.ts, as on the card of the desk. Pure.
const PhoneCardLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const G: typeof RallyGameLib = node ? require!('./rallygame.js') : root.RallyGame;
  const A: typeof GameArtLib = node ? require!('./gameart.js') : root.GameArt;
  const T: typeof HallTextLib = node ? require!('./hall/halltext.js') : root.HallText;
  const Damage: typeof RallyDamageLib = node ? require!('./rally/systems/damage.js') : root.RallyDamage;
  const Service: typeof RallyServiceLib = node ? require!('./rally/systems/service.js') : root.RallyService;
  const Tyres: typeof RallyTyresLib = node ? require!('./rally/systems/tyres.js') : root.RallyTyres;
  type Card = SF.RallyServiceCard;
  type Stop = SF.RallyGameStop;
  type Rules = SF.RallyFramePhone['rules'];
  type Mine = SF.RallyPhoneStop;
  const FUEL_MAX = 150;
  const { esc } = T;
  const cfgOf = (rules: Rules) => ({ game: rules }) as unknown as SF.RallyCfg;
  /** a rally in which there is something to choose at service */
  const has = (cfg: SF.RallyCfg) => (['service', 'tyres', 'fuel'] as const).some(k => cfg.game[k].mode !== 'off');

  // ---- what a phone gets ----
  // (who gave a card is for the desk)
  function bare(c: Card): Card {
    const { by: _b, wall: _w, ...rest } = c;
    return rest;
  }
  // the stop a car is at: the one that can be chosen; else the last one that is closed; else the first one to come
  const pick = (stops: readonly Stop[]) => stops.find(s => s.state === 'open') || stops.filter(s => s.state === 'closed' || s.state === 'out').pop() || stops[0]; // prettier-ignore
  /** the cars of the rally with the stop they are at, for the frame; null while there is nothing to choose */
  function of(x: SF.RallyGameInput, atOnce: boolean, askOf: (s: Stop) => SF.RallyPhoneAsk | null = () => null): SF.RallyFramePhone | null {
    if (!has(x.cfg)) return null;
    const by = new Map<string, Stop[]>();
    for (const p of G.parks(x)) for (const s of p.stops) by.set(s.entryId, [...(by.get(s.entryId) || []), s]);
    const { service, tyres, fuel, damage, weather } = x.cfg.game;
    const cars: Record<string, Mine> = {};
    for (const [id, stops] of by) {
      const s = pick([...stops].sort((a, b) => a.loop - b.loop)),
        d = s.stop.before.damage;
      cars[id] = {
        stop: { ...s, own: s.own && bare(s.own), stop: { ...s.stop, card: bare(s.stop.card) } },
        advice: fuel.mode === 'off' ? 0 : G.adviceL(x, s),
        causes: s.loop ? Object.fromEntries(Damage.PARTS.filter(p => d[p] > 0).map(p => [p, G.causeOf(x, id, p)?.source || 'Damage'])) : {},
        ask: askOf(s)
      };
    }
    return { rules: { service, tyres, fuel, damage, weather: { mode: weather.mode } }, atOnce, cars };
  }

  // ---- what may come back ----
  // the choices as they are when nobody has touched the card
  const start = (s: Stop): Card => (s.loop ? { tyres: 'keep', fuelL: 0, repair: [] } : own4(s.stop.card));
  // (only what a phone can choose; `levels` of an automatic card is not one of them)
  function own4(c: Card): Card {
    return { tyres: c.tyres, fuelL: c.fuelL, repair: [...c.repair], ...(c.spare === undefined ? {} : { spare: c.spare }) };
  }
  const FIELDS = ['tyres', 'fuelL', 'repair', 'spare'];
  // A card from a phone: a clean copy, or null. Only these four fields, each with a value the card on the phone can give for this stop.
  function check(s: Stop, rules: Rules, v: unknown): Card | null {
    const c = v as Record<string, unknown> | null;
    if (!c || typeof c !== 'object' || Array.isArray(c) || !Object.keys(c).every(k => FIELDS.includes(k))) return null;
    const cfg = cfgOf(rules),
      as = start(s), // (what is there already may stay, also a tank the automatic service filled to a tenth of a litre)
      { tyres, fuelL, repair, spare } = c;
    if (tyres !== as.tyres) {
      if (typeof tyres !== 'string' || rules.tyres.mode === 'off' || !Tyres.compounds(cfg).includes(tyres)) return null;
      if (s.loop && !Service.setsLeft(s.stop.before, cfg)) return null;
    }
    if (fuelL !== as.fuelL && !(rules.fuel.mode !== 'off' && s.own && fuelL === s.own.fuelL)) {
      if (rules.fuel.mode === 'off' || !Number.isInteger(fuelL)) return null;
      const l = fuelL as number;
      if (l < 1 || l > FUEL_MAX || (s.loop && l <= s.stop.before.fuelL)) return null;
    }
    if (!Array.isArray(repair) || new Set(repair).size !== repair.length) return null;
    if (repair.length && (!s.loop || rules.damage.mode === 'off')) return null;
    if (!repair.every(p => Damage.PARTS.includes(p) && s.stop.before.damage[p as SF.RallyPart] > 0)) return null;
    if (spare !== undefined && (typeof spare !== 'boolean' || (rules.tyres.mode === 'off' && spare !== as.spare))) return null;
    return { tyres: tyres as string, fuelL: fuelL as number, repair: Damage.PARTS.filter(p => repair.includes(p)), ...(spare === undefined ? {} : { spare }) }; // prettier-ignore
  }

  // ---- choosing ----
  // fuel in whole litres; at service never less than what is in the tank, and 0 is no refuelling
  function fuelL(s: Stop, litres: number, up: boolean): number {
    const tank = Math.ceil(s.stop.before.fuelL),
      want = Math.max(0, Math.min(FUEL_MAX, Math.round(litres)));
    return s.loop && want <= tank ? (up && want > 0 ? Math.min(FUEL_MAX, tank + 1) : 0) : Math.max(s.loop ? 0 : 1, want);
  }
  /** the card with one button pressed: 'tyre:…', 'part:…', 'spare', 'less' or 'more' */
  function press(s: Stop, rules: Rules, card: Card, what: string): Card {
    const c = own4(card),
      [k, v] = what.split(':');
    if (k === 'tyre') c.tyres = v;
    else if (k === 'spare') c.spare = !(c.spare ?? rules.tyres.spare.carry);
    else if (k === 'part')
      c.repair = c.repair.includes(v as SF.RallyPart) ? c.repair.filter(p => p !== v) : [...c.repair, v as SF.RallyPart]; // prettier-ignore
    else c.fuelL = fuelL(s, (c.fuelL || s.stop.before.fuelL) + (k === 'more' ? 1 : -1), k === 'more');
    return c;
  }
  /** the card as it is sent: only the four fields, and no part that is whole */
  const send = (s: Stop, c: Card): Card => ({ ...own4(c), repair: c.repair.filter(p => s.stop.before.damage[p] > 0) });
  /** what the card shows while nothing was pressed: what was sent, else what counts, else nothing yet */
  const shown = (m: Mine): Card => (m.ask?.state === 'waiting' ? m.ask.card : m.stop.own || (m.stop.state === 'open' ? start(m.stop) : m.stop.stop.card)); // prettier-ignore

  // ---- in words ----
  const n1 = (v: number) => String(Math.round(v * 10) / 10);
  const pct = (v: number) => (v ? `+${Math.round(v * 100) / 100} %` : '0 %');
  const mmss = (min: number) => T.mmss(min * 60000);
  const words = (list: string[]) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`);
  /** a card in one line: 'new Gravel soft, 18 L, repairs: suspension' */
  function text(cfg: SF.RallyCfg, s: Stop, c: Card): string {
    const on = (k: SF.RallyGameSystem) => cfg.game[k].mode !== 'off',
      spare = c.spare !== undefined && c.spare !== cfg.game.tyres.spare.carry;
    return [
      ...(on('tyres') ? [c.tyres === 'keep' ? 'keep the tyres' : `${s.loop ? 'new ' : ''}${Tyres.nameOf(c.tyres, cfg)}`] : []),
      ...(on('tyres') && spare ? [c.spare ? 'with the spare wheel' : 'without the spare wheel'] : []),
      ...(on('fuel') ? [c.fuelL ? `${n1(c.fuelL)} L` : 'no fuel'] : []),
      ...(on('damage') && s.loop ? [c.repair.length ? `repairs: ${words(c.repair.map(p => G.PART[p].toLowerCase()))}` : 'no repairs'] : [])
    ].join(', ');
  }
  // (the state of what this car's phone sent, and what it means: [tone, title, text])
  function word(m: Mine, atOnce: boolean): [string, string, string] | null {
    const s = m.stop;
    if (s.state === 'out') return ['bad', 'Out of the rally', 'There is no service for this car any more.'];
    if (s.state === 'waiting') return ['', 'Not yet', `The card opens when the last run of loop ${s.loop} has a result.`];
    if (m.ask?.state === 'late')
      return ['bad', 'Too late', 'Your car was called before the desk accepted your card. What you see here is what counts.'];
    if (s.state === 'closed') return ['', 'Closed', s.loop ? 'Your car was called: this service is closed.' : 'Your car has started: this cannot change any more.']; // prettier-ignore
    if (m.ask?.state === 'waiting')
      return ['warn', 'Sent to the desk', 'It counts when the desk accepts it. You can still change it and send it again.'];
    if (m.ask?.state === 'refused') return ['bad', 'The desk did not accept it', 'Choose again, or ask at the desk.'];
    if (m.ask?.state === 'desk')
      return ['', 'The desk chose for you', 'What you see here is what counts. You can still ask for something else.'];
    if (m.ask?.state === 'accepted') return ['ok', atOnce ? 'Your card counts' : 'The desk accepted your card', 'You can still change it until your car is called.']; // prettier-ignore
    if (s.own) return ['ok', 'The desk has a card for you', 'You can still ask for something else until your car is called.'];
    return null;
  }

  // ---- the card on the phone ----
  const sw = (what: string, on: boolean, label: string, off: boolean) => `<button type="button" role="switch" class="lp-sv-sw" data-pc="${what}" aria-checked="${on}" aria-label="${esc(label)}"${off ? ' disabled' : ''}><i></i></button>`; // prettier-ignore
  /** the card of the followed car; `draft`: what was pressed and is not sent, `error`: why it could not be sent */
  function html(f: SF.RallyFrame, id: string, draft: Card | null = null, error = ''): string {
    const p = f.phone,
      m = p?.cars[id];
    if (!p || !m) return '<p class="lp-hint">There is no service card for this car.</p>';
    const s = m.stop,
      cfg = cfgOf(p.rules),
      open = s.state === 'open',
      c = (open && draft) || shown(m),
      x = { event: { stages: f.stages, entries: [{ entryId: id, classId: f.cars[id].classId }] }, cfg, results: [] } as unknown as SF.RallyGameInput, // prettier-ignore
      { inTime: _i, ...plain } = c,
      look = G.look(x, s, plain),
      off = open ? '' : ' disabled',
      g = p.rules,
      note = (k: 'service' | 'tyres' | 'fuel' | 'damage') => (g[k].mode === 'show' ? ' <em>show only</em>' : ''),
      nameOf = (n: number) => f.stages.find(v => v.stage === n)?.name || `Stage ${n}`,
      before = s.stop.before;
    const say = word(m, p.atOnce),
      parts: string[] = [];
    if (say) parts.push(`<div class="lp-sv-say ${say[0]}" role="status"><b>${esc(say[1])}</b><span>${esc(say[2])}</span></div>`);
    parts.push(`<div class="lp-sv-next">${s.next.map(n => { const st = f.stages.find(v => v.stage === n.stage)!; return `<span>${T.tile(st, 'sm')}<b>${esc(st.name)}</b><small>${esc(st.surface)}${n.weather ? ` · ${A.weather(n.weather, 14)} ${esc(n.weather.text.toLowerCase())}${n.weather.forecast ? ' (forecast)' : ''}` : ''}</small></span>`; }).join('')}</div>`); // prettier-ignore
    if (s.loop && g.service.mode !== 'off') {
      const over = look.minutes - look.budget;
      parts.push(`<div class="lp-sv-bud"><b class="${over > 0 ? 'bad' : ''}">${mmss(look.minutes)}</b><span>of ${mmss(look.budget)} used<small>${mmss(Math.abs(over))} ${over > 0 ? 'over' : 'left'}${note('service')}</small></span><em class="${look.lateMin ? 'bad' : ''}">${look.lateMin ? `+${look.penaltySec.toFixed(2)} on the next stage` : 'On time'}</em></div>`); // prettier-ignore
    }
    if (g.tyres.mode !== 'off') {
      const list = G.compounds(x, s),
        left = Service.setsLeft(before, cfg),
        btn = (t: string, name: string, small: string, no = false) => `<button type="button" data-pc="tyre:${esc(t)}" aria-pressed="${c.tyres === t}"${no ? ' disabled' : off}><b>${esc(name)}</b><small>${small}</small></button>`; // prettier-ignore
      const fits = (v: (typeof list)[number]) => (v.fits.length ? ` · fits ${words([...new Set(v.fits)].map(n => 'S' + n))}` : '');
      parts.push(`<section><h3>Tyres${note('tyres')}${s.loop && g.tyres.setsPerEvent ? `<small>${left ? T.plural(left, 'new set') + ' left' : 'no new set left'}</small>` : ''}</h3><div class="lp-sv-pick">${s.loop ? btn('keep', 'Keep this set', `${esc(list.find(v => v.id === before.tyres.compound)?.name || before.tyres.compound)}, worn ${Math.round(before.tyres.wear)} %`) : ''}${list.map(v => btn(v.id, v.name, v.pct.map(pct).join(' · ') + esc(fits(v)), s.loop > 0 && !left)).join('')}</div><div class="lp-sv-row"><span><b>Spare wheel</b><small>${pct(g.tyres.spare.weightPct)} weight; a puncture costs at most ${n1(g.tyres.spare.fitSec)} s</small></span>${sw('spare', c.spare ?? g.tyres.spare.carry, 'Carry a spare wheel', !open)}</div></section>`); // prettier-ignore
    }
    if (g.fuel.mode !== 'off')
      parts.push(`<section><h3>Fuel${note('fuel')}</h3><div class="lp-sv-row"><span><b>${s.loop && !c.fuelL ? `No fuel: ${n1(before.fuelL)} L in the tank` : `${n1(look.tank)} L at the start`}</b><small>Needs about ${n1(look.needL)} L; ${n1(m.advice)} L keeps the reserve.${look.dry ? ` <i class="bad">${n1(look.tank)} L is not enough.</i>` : ''}</small></span><span class="lp-sv-step"><button type="button" data-pc="less" aria-label="Less fuel"${off}>−</button><output>${n1(look.tank)} L</output><button type="button" data-pc="more" aria-label="More fuel"${off}>+</button></span></div></section>`); // prettier-ignore
    if (g.damage.mode !== 'off' && s.loop) {
      const bad = Damage.PARTS.filter(q => before.damage[q] > 0);
      parts.push(`<section><h3>Repairs${note('damage')}</h3>${bad.map(q => { const some = c.repair.includes(q) ? undefined : c.levels?.[q], broken = before.damage[q] >= Damage.MAX, must = broken && some === undefined; return `<div class="lp-sv-row"><span><b>${G.PART[q]} · level ${before.damage[q]}</b><small>${esc(m.causes[q] || 'Damage')} · ${must ? 'the car cannot go on without it' : broken ? (some ? `mended by one level only, within the time: level ${before.damage[q] - some} stays` : 'still broken: the car cannot drive') : `costs ${pct(G.damagePct({ [q]: before.damage[q] }, cfg))} until repaired`}</small></span><em>${n1(Service.minutes({ tyres: 'keep', fuelL: 0, repair: some === undefined ? [q] : [], levels: c.levels }, { ...Damage.none(), [q]: before.damage[q] }, cfg))} min</em>${sw('part:' + q, must || c.repair.includes(q), `Repair the ${G.PART[q].toLowerCase()}`, !open || must)}</div>`; }).join('') || '<p>No damage.</p>'}</section>`); // prettier-ignore
    }
    if (open && look.later)
      parts.push(`<p class="lp-hint">${look.later.what === 'tyres' ? 'Keep the tyres' : `Leave the ${G.PART[look.later.what].toLowerCase()}`} for later: on time, but ${pct(look.later.pct)} on ${esc(words(s.next.map(n => nameOf(n.stage))))}.</p>`); // prettier-ignore
    if (open)
      parts.push(`<p class="lp-err" role="alert">${esc(error)}</p><button type="button" class="btn primary lp-sv-go" data-pc-send>${look.lateMin ? `Done · ${look.lateMin} min late` : 'Done'}</button><p class="lp-hint">${p.atOnce ? 'It counts at once' : 'The desk sees your choice and accepts it'}. You can change it until your car is called on ${esc(s.next[0] ? nameOf(s.next[0].stage) : 'its next stage')}.${g.service.nobodyChooses === 'skip' || !s.loop ? '' : ' Without a card the automatic service does it.'}</p>`); // prettier-ignore
    return `<section class="lp-card lp-sv"><div class="lp-sh"><span>${s.loop ? `Service card · after loop ${s.loop}` : 'What your car starts with'}</span><span>car ${esc(String(f.cars[id].no))}</span></div>${parts.join('')}</section>`;
  }

  const api = { FUEL_MAX, has, of, check, start, press, send, shown, fuelL, text, word, html };
  root.PhoneCard = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var PhoneCard: typeof PhoneCardLib;
