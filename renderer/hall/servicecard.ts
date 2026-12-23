// The service card and the lists around it as text (SlotForge Rally, approved preview service.html): who of a group still has to choose, one car's card
// with tyres, fuel and repairs against its budget, and the weather of the night. The values come from rallygame.ts; servicepark.ts puts it on the page.
const ServiceCardLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const G: typeof RallyGameLib = node ? require!('../rallygame.js') : root.RallyGame;
  const A: typeof GameArtLib = node ? require!('../gameart.js') : root.GameArt;
  const T: typeof HallTextLib = node ? require!('./halltext.js') : root.HallText;
  const P: typeof PhoneCardLib = node ? require!('../phonecard.js') : root.PhoneCard;
  const Damage: typeof RallyDamageLib = node ? require!('../rally/systems/damage.js') : root.RallyDamage;
  const Service: typeof RallyServiceLib = node ? require!('../rally/systems/service.js') : root.RallyService;
  const Weather: typeof RallyWeatherLib = node ? require!('../rally/systems/weather.js') : root.RallyWeather;
  type In = SF.RallyGameInput;
  type Card = SF.RallyServiceCard;
  type Stop = SF.RallyGameStop;
  const { esc } = T;
  const n1 = (v: number) => String(Math.round(v * 10) / 10);
  const pct = (v: number) => (v ? `+${Math.round(v * 100) / 100} %` : '0 %');
  const mmss = (min: number) => T.mmss(min * 60000);
  const min = (v: number) => `${n1(v)} min`;
  const words = (list: string[]) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`);
  const entryOf = (x: In, id: string) => x.event.entries.find(e => e.entryId === id)!;
  const stageOf = (x: In, n: number) => x.event.stages.find(s => s.stage === n)!;
  const low = (s: string) => s.toLowerCase();

  const parkTitle = (p: Pick<SF.RallyGamePark, 'group' | 'loop'>) => `${p.group ? `Group ${p.group} · ` : ''}${p.loop ? `after loop ${p.loop}` : 'before the start'}`; // prettier-ignore
  // what a system that is only shown never does
  const mode = (m: SF.RallySystemMode) => `<em class="rh-sv-mode${m === 'clock' ? ' rh-clock' : ''}">${G.modeWord(m)}</em>`;

  // ---- the cars of a group ----
  // where a card came from
  function status(s: Stop, x: In): [string, string] {
    if (s.state === 'out') return ['Out of the rally', ''];
    if (s.state === 'waiting') return ['Still on its loop', ''];
    if (s.own) {
      const from = s.own.auto ? 'Automatic service' : /^phone/i.test(s.own.by || '') ? 'Sent from phone' : 'Done';
      return [s.state === 'closed' ? `${from} · called` : from, 'good'];
    }
    if (s.state === 'closed')
      return [
        s.loop ? (x.cfg.game.service.nobodyChooses === 'skip' ? 'No service · called' : 'Automatic service · called') : 'Started',
        ''
      ];
    return ['Nobody chose yet', 'warn'];
  }
  // (`ask`: a card that a phone sent and that waits for the desk; only what servicepark.ts and serviceask.ts know of it)
  type Ask = { card: Card; device: string; wall: number } | null;
  function row(x: In, s: Stop, on: boolean, ask: Ask): string {
    const e = entryOf(x, s.entryId),
      [word, tone] = status(s, x),
      auto = !s.own && s.state === 'open';
    const right = !s.loop
      ? `<b>${esc(G.compounds(x, s).find(c => c.id === s.stop.card.tyres)?.name || '')}</b><small>${x.cfg.game.fuel.mode === 'off' ? '' : n1(s.stop.card.fuelL) + ' L'}</small>`
      : s.state === 'waiting' || s.state === 'out'
        ? '<b>–</b>'
        : auto
          ? `<b>${x.cfg.game.service.nobodyChooses === 'skip' ? '–' : 'auto?'}</b>`
          : `<b${s.stop.lateMin ? ' class="rh-bad"' : ''}>${min(s.stop.minutes)}</b><small>of ${n1(x.cfg.game.service.budgetMin)}</small>`;
    return `<button type="button" class="rh-sv-row${on ? ' rh-on' : ''}" data-sv-car="${esc(s.entryId)}"${on ? ' aria-current="true"' : ''}>${T.plate(e.no)}<span><b>${esc(e.carName || T.nameOf(e))}</b><small>${esc(T.nameOf(e))} · <i class="${ask ? 'rh-warn' : tone ? 'rh-' + tone : ''}">${esc(ask ? 'Sent from phone, waits' : on && auto ? 'Choosing' : word)}</i></small></span><span class="rh-sv-min">${right}</span></button>`;
  }
  function list(x: In, p: SF.RallyGamePark, sel: string | null, askOf: (s: Stop) => Ask = () => null): string {
    const n = p.stops.filter(s => s.state === 'open' && !s.own && !askOf(s)).length;
    return `<header><b>${p.group ? `Group ${esc(p.group)}` : 'Cars'} · ${T.plural(p.stops.length, 'car')}</b><button type="button" class="btn sm" data-sv="autoAll"${n ? '' : ' disabled'} title="${n ? `Automatic ${p.loop ? 'service' : 'choice'} for ${T.plural(n, 'car')} nobody has chosen for` : 'Every car that can be chosen for has a card'}">Auto ${p.loop ? 'service' : 'choose'} the rest</button></header>${p.stops.map(s => row(x, s, s.entryId === sel, askOf(s))).join('')}`;
  }
  // a button per group and loop; the ones with cars that wait for a card first in the eye
  const tabs = (parks: readonly SF.RallyGamePark[], at: number) =>
    parks
      .map(
        (p, i) =>
          `<button type="button" data-sv-park="${i}" aria-pressed="${i === at}">${p.group ? `<b>${esc(p.group)}</b>` : ''}<span>${p.loop ? `Loop ${p.loop}` : 'Start'}</span>${p.todo ? `<i class="rh-warn">${p.todo}</i>` : p.open ? '<i class="rh-good">✓</i>' : ''}</button>`
      ) // prettier-ignore
      .join('');

  // ---- one car ----
  const forecast = (x: In, n: SF.RallyGameNext) => {
    const s = stageOf(x, n.stage);
    return `<span class="rh-sv-chip" title="${esc(n.weather?.forecast ? 'Forecast' : '')}">${T.tile(s, 'sm')}${esc(s.name)} · ${esc(s.surface)}${n.weather ? ` · ${A.weather(n.weather, 14)} ${esc(low(n.weather.text))}` : ''}</span>`;
  };
  const sw = (on: boolean, name: string, label: string, off = false) =>
    `<button type="button" role="switch" class="rh-sv-sw" aria-checked="${on}" aria-label="${esc(label)}" ${name}${off ? ' disabled' : ''}><i></i></button>`;
  const level = (n: number) =>
    `<span class="rh-sv-lv rh-l${n}" role="img" aria-label="level ${n} of ${Damage.MAX}">${'<i></i>'.repeat(Damage.MAX)}</span>`;
  const head = (icon: string, tone: string, title: string, sub: string, right: string) =>
    `<div class="rh-sv-h rh-${tone}"><span>${T.ico(icon)}</span><b>${title}</b><small>${sub}</small><em>${right}</em></div>`;

  function tyres(x: In, s: Stop, card: Card, look: ReturnType<typeof G.look>): string {
    const cfg = x.cfg,
      m = G.modeOf(cfg, 'tyres');
    if (m === 'off') return '';
    const car = s.stop.before,
      left = Service.setsLeft(car, cfg),
      of = cfg.game.tyres.setsPerEvent,
      list = G.compounds(x, s),
      nameOf = (id: string) => list.find(c => c.id === id)?.name || id,
      keep = card.tyres === 'keep',
      set = !s.loop
        ? ''
        : of
          ? left
            ? `set ${car.setsUsed + (keep ? 0 : 1)} of ${of}`
            : `no set left of ${of}`
          : 'as many sets as you like';
    const pick = (id: string, name: string, costs: string, fits: string, off = false) =>
      `<button type="button" class="rh-sv-c" data-sv-tyre="${esc(id)}" aria-pressed="${card.tyres === id}"${off ? ' disabled' : ''}><b>${esc(name)}</b><small>${costs}</small><em>${fits}</em></button>`;
    const spare = card.spare ?? cfg.game.tyres.spare.carry,
      sp = cfg.game.tyres.spare;
    return `<section>${head('tyre', 'ty', 'Tyres', [set, mode(m)].filter(Boolean).join(' · '), s.loop ? mmss(look.min.tyres) : '')}
<div class="rh-sv-cs">${s.loop ? pick('keep', 'Keep this set', `${esc(nameOf(car.tyres.compound))}<br>worn ${Math.round(car.tyres.wear)} %`, '') : ''}${list.map(c => pick(c.id, c.name, c.pct.map(v => esc(pct(v))).join(' · '), c.fits.length ? 'fits ' + esc(words([...new Set(c.fits.map(n => `S${n}`))])) : '', s.loop > 0 && !left)).join('')}</div>
<div class="rh-sv-wear"><span>Now: ${esc(low(nameOf(car.tyres.compound)))}, worn</span><span class="rh-sv-meter"><i class="${car.tyres.wear >= cfg.game.tyres.cliffPct ? 'rh-worn' : ''}" style="width:${Math.min(100, Math.max(0, car.tyres.wear))}%"></i></span><b>${Math.round(car.tyres.wear)} %${keep || !s.loop ? '' : ' → new set <i class="rh-good">0 %</i>'}</b></div>
<div class="rh-sv-spare"><b>Spare wheel</b><span>Carry it: ${pct(sp.weightPct)} weight, and a puncture costs at most ${n1(sp.fitSec)} s.</span>${sw(spare, 'data-sv="spare"', 'Carry a spare wheel')}</div></section>`;
  }
  function fuel(x: In, s: Stop, card: Card, look: ReturnType<typeof G.look>): string {
    const m = G.modeOf(x.cfg, 'fuel');
    if (m === 'off') return '';
    const tank = s.stop.before.fuelL,
      what = s.loop ? `Loop ${s.loop + 1}` : 'The first loop',
      advice = G.adviceL(x, s);
    const need = `${what} needs about ${n1(look.needL)} L; ${n1(advice)} L keeps the reserve.`,
      dry = look.dry
        ? `<i class="rh-bad">${n1(look.tank)} L is not enough: the car runs dry${m === 'clock' ? '' : ' (shown, not counted)'}.</i>`
        : '';
    return `<section>${head('fuel', 'fu', 'Fuel', mode(m), s.loop ? mmss(look.min.fuel) : '')}<div class="rh-sv-line"><span><b>${s.loop && !card.fuelL ? `No fuel: ${n1(tank)} L in the tank` : `Fuel for ${low(what)}`}</b><small>${need} Every 10 L adds ${n1(x.cfg.game.fuel.weightPctPer10L)} %${m === 'clock' ? '' : ' (shown, not counted)'}. ${dry}</small></span><span class="rh-sv-step"><button type="button" data-sv="less" aria-label="Less fuel">−</button><input inputmode="numeric" data-sv-fuel value="${n1(card.fuelL || (s.loop ? 0 : tank))}" aria-label="Fuel when the car leaves, in litres"><button type="button" data-sv="more" aria-label="More fuel">+</button></span><span class="rh-sv-w">L · ${pct(look.weightPct)}</span></div></section>`;
  }
  function repairs(x: In, s: Stop, card: Card, look: ReturnType<typeof G.look>): string {
    const m = G.modeOf(x.cfg, 'damage');
    if (m === 'off' || !s.loop) return '';
    const d = s.stop.before.damage,
      bad = Damage.PARTS.filter(p => d[p] > 0),
      fine = Damage.PARTS.filter(p => !d[p]);
    const line = (p: SF.RallyPart) => {
      const some = card.repair.includes(p) ? undefined : card.levels?.[p], // (mended only so far, by the automatic service)
        must = d[p] >= Damage.MAX && some === undefined,
        c = G.causeOf(x, s.entryId, p),
        from = c ? `${c.source}, ${stageOf(x, c.stage)?.name || ''}` : 'Damage';
      return `<div class="rh-sv-line rh-part">${sw(must || card.repair.includes(p), `data-sv-part="${p}"`, `Repair the ${low(G.PART[p])}`, must)}<span><b>${G.PART[p]}</b><small>${esc(from)} · ${must ? 'the car cannot go on without it' : d[p] >= Damage.MAX && some !== undefined ? (some ? `mended by one level only, within the time: level ${d[p] - some} stays` : 'still broken: the car cannot drive') : `costs ${pct(G.damagePct({ [p]: d[p] }, x.cfg))} until repaired`}</small></span>${level(d[p])}<em>${min(Service.minutes({ tyres: 'keep', fuelL: 0, repair: some === undefined ? [p] : [], levels: card.levels }, { ...Damage.none(), [p]: d[p] }, x.cfg))}</em></div>`;
    };
    return `<section>${head('damage', 're', 'Repairs', `damage ${mode(m)}`, mmss(look.min.repairs))}${bad.map(line).join('')}${fine.length ? `<div class="rh-sv-line rh-part rh-none"><span><b>${esc(fine.map((p, i) => (i ? low(G.PART[p]) : G.PART[p])).join(' · '))}</b><small>No damage</small></span>${level(0)}<em>–</em></div>` : ''}</section>`;
  }
  const LATE = {
    tyres: 'the tyres',
    body: 'the body',
    suspension: 'the suspension',
    gearbox: 'the gearbox',
    engine: 'the engine',
    cooling: 'the cooling'
  };
  function budget(x: In, look: ReturnType<typeof G.look>): string {
    const g = x.cfg.game.service,
      over = look.minutes - look.budget,
      scale = Math.max(look.minutes, look.budget) || 1,
      bit = (cls: string, v: number) => (v ? `<i class="rh-${cls}" style="width:${((100 * v) / scale).toFixed(2)}%"></i>` : ''),
      key = (cls: string, name: string, v: number) => `<span><i class="rh-${cls}"></i>${name} <b>${mmss(v)}</b></span>`,
      cost = `+${look.penaltySec.toFixed(2)}`;
    return `<div class="rh-sv-bud"><div><b class="rh-sv-big${over > 0 ? ' rh-bad' : ''}">${mmss(look.minutes)}</b><span>of ${mmss(look.budget)} used · <b class="${over > 0 ? 'rh-bad' : 'rh-good'}">${mmss(Math.abs(over))}</b> ${over > 0 ? 'over' : 'left'}</span><span class="rh-sv-ok${look.lateMin ? ' rh-late' : ''}">${look.lateMin ? `${cost} on the next stage${g.mode === 'clock' ? '' : ', not counted'}` : 'On time'}</span></div><div class="rh-sv-stack">${bit('ty', look.min.tyres)}${bit('fu', look.min.fuel)}${bit('re', look.min.repairs)}</div><div class="rh-sv-key">${G.modeOf(x.cfg, 'tyres') === 'off' ? '' : key('ty', 'Tyres', look.min.tyres)}${G.modeOf(x.cfg, 'fuel') === 'off' ? '' : key('fu', 'Fuel', look.min.fuel)}${G.modeOf(x.cfg, 'damage') === 'off' ? '' : key('re', 'Repairs', look.min.repairs)}<span>Late: <b>+${g.lateSecPerMin.toFixed(2)}</b> a minute over${g.mode === 'clock' ? '' : ' (show only)'}</span></div></div>`;
  }
  // what the automatic service within the service time had to leave, and what comes of it; '' when all of it was done
  function leftText(x: In, left: ReturnType<typeof G.look>['left']): string {
    if (!left || !(left.tyres || left.fuel || left.parts.length)) return '';
    const stuck = left.parts.filter(p => p.level >= Damage.MAX),
      what = [
        ...(left.tyres ? ['the worn tyres stay on'] : []),
        ...(left.fuel ? ['no fuel is added'] : []),
        ...left.parts.map(p => (p.level < p.was ? `the ${low(G.PART[p.part])} is mended by one level only, to level ${p.level}` : `the ${low(G.PART[p.part])} stays at level ${p.level}`)) // prettier-ignore
      ];
    return `Not everything fits in ${n1(x.cfg.game.service.budgetMin)} minutes: ${words(what)}.${stuck.length ? ` The car cannot drive with a broken ${words(stuck.map(p => low(G.PART[p.part])))}, until its next service or a card of your own.` : ''}`;
  }
  // what the Director reads at the foot of a card
  function closes(x: In, s: Stop): string {
    if (s.state === 'waiting') return 'This car is still on its loop: the card opens when its last run has a result.';
    if (s.state === 'out') return 'This car is out of the rally.';
    if (s.state === 'closed')
      return s.loop ? 'The car has been called: this service is closed.' : 'The car has started: this cannot change any more.';
    const first = s.next[0] && stageOf(x, s.next[0].stage);
    return `Changes stay open until the car is called on ${first?.name || 'its next stage'}.`;
  }
  // The card of one stop with the choices as they are now. `error`: why it was not kept.
  function card(x: In, s: Stop, c: Card, error = '', ask: Ask = null): string {
    const e = entryOf(x, s.entryId),
      look = G.look(x, s, c),
      open = s.state === 'open',
      l = look.later;
    const late = l
      ? `<div class="rh-sv-late" role="note">${T.ico('penalty')}<span>${l.what === 'tyres' ? 'Keep the tyres' : `Leave ${LATE[l.what]}`} for later: on time, but <b>${pct(l.pct)}</b> on ${esc(words(s.next.map(n => stageOf(x, n.stage).name)))}${l.what === 'tyres' ? ' for the worn set' : ' until it is repaired'}.</span></div>`
      : '';
    const left = leftText(x, look.left),
      sent = ask && G.look(x, s, ask.card);
    // (what a racer asks for: it counts when the desk accepts it)
    const asks = sent ? `<div class="rh-sv-ask" role="note"><span><b>Sent from a phone</b><small>${esc(ask.device)} · ${T.hm(ask.wall)}</small></span><span class="rh-sv-what">${esc(P.text(x.cfg, s, ask.card))}<small>${s.loop ? `${mmss(sent.minutes)} of ${mmss(sent.budget)}${sent.lateMin ? ` · ${sent.lateMin} min late` : ''}` : ''}</small></span><span class="rh-sv-yn"><button type="button" class="btn sm" data-sv="refuse">Refuse</button><button type="button" class="btn sm" data-sv="accept">Accept</button></span></div>` : ''; // prettier-ignore
    return `<div class="rh-sv-top">${T.plate(e.no)}<div><small>${s.loop ? 'Service card' : 'What the car starts with'} · ${esc(parkTitle({ group: x.event.rotation ? e.groupId : null, loop: s.loop }))}</small><b>${esc(T.nameOf(e))} · ${esc(e.carName || '')}</b><span class="rh-sv-next">${s.next.map(n => forecast(x, n)).join('')}</span></div>${T.badge(x.event, e.classId)}</div>
${asks}${s.loop ? budget(x, look) : ''}<fieldset${open ? '' : ' disabled'}>${tyres(x, s, c, look)}${fuel(x, s, c, look)}${repairs(x, s, c, look)}</fieldset>${late}${left ? `<div class="rh-sv-late" role="note">${T.ico('info')}<span>${esc(left)}</span></div>` : ''}
<p class="rh-err" role="alert">${esc(error || (look.refused ? 'There is no tyre set left: the old set stays on.' : ''))}</p>
<div class="rh-sv-foot"><span>${esc(closes(x, s))}</span>${open ? `<button type="button" class="btn" data-sv="auto">${s.loop ? 'Auto service' : 'Auto choose'}</button><button type="button" class="btn ghost" data-sv="reset">Reset</button><button type="button" class="btn primary" data-sv="done">Done${look.lateMin ? ` · ${look.lateMin} min late` : ''}</button>` : ''}</div>`;
  }
  // what the automatic service is going to do, line by line
  function autoText(x: In, s: Stop): string {
    const c = G.autoFor(x, s),
      look = G.look(x, s, c),
      e = entryOf(x, s.entryId),
      wear = Math.round(s.stop.before.tyres.wear),
      names = Damage.PARTS.filter(p => c.repair.includes(p)).map(p => low(G.PART[p])),
      on = (k: SF.RallyGameSystem) => G.modeOf(x.cfg, k) !== 'off';
    return [
      `The automatic service for car ${e.no}, ${e.carName || ''} (${T.nameOf(e)}):`,
      '',
      ...(on('tyres')
        ? [
            c.tyres === 'keep'
              ? `• keep the tyres (worn ${wear} %)${look.left?.tyres ? ', no time for a new set' : ''} · 0 min`
              : `• a new set, the old one is worn ${wear} % · ${min(look.min.tyres)}`
          ]
        : []),
      ...(on('fuel')
        ? [look.left?.fuel ? '• no time for fuel · 0 min' : `• fuel for loop ${s.loop + 1}: ${n1(c.fuelL)} L · ${min(look.min.fuel)}`]
        : []),
      ...(on('damage')
        ? [
            c.inTime
              ? `• repair${look.left?.parts.length ? ' what fits' : ' everything'}: ${words(look.fixed.map(p => low(G.PART[p]))) || 'nothing'} · ${min(look.min.repairs)}`
              : names.length
                ? `• repair everything: ${words(names)} · ${min(look.min.repairs)}`
                : '• repair everything: nothing damaged · 0 min'
          ]
        : []),
      ...(leftText(x, look.left) ? ['', leftText(x, look.left)] : []),
      '',
      `${n1(look.minutes)} of ${n1(look.budget)} minutes${look.lateMin ? `, ${look.lateMin} late` : ''}. ${closes(x, s).replace('Changes stay open', 'It can still be changed')}`
    ].join('\n');
  }

  // ---- the weather of the night ----
  const HAND = 'typed in by the Director';
  function weatherText(x: In): string {
    const w = x.cfg.game.weather;
    return w.from === 'hand'
      ? HAND
      : `drawn from seed ${x.event.seed} · forecast ${w.forecast === 'accurate' ? 'always right' : `right ${n1(w.forecastHitPct)} % of the time`}`;
  }
  function weather(x: In, wallOf: (slot: number) => number | null): string {
    const n = G.slotsOf(x.event),
      now = x.event.slot || 0,
      hand = x.cfg.game.weather.from === 'hand' && x.event.state !== 'final',
      slots = Array.from({ length: n }, (_, i) => i + 1);
    const cards = x.event.stages
      .map(s => {
        const w = G.weatherAt(x, s.stage, Math.max(1, Math.min(n, now || 1)))!,
          next = now && now < n ? G.weatherAt(x, s.stage, now + 1) : null,
          best = G.modeOf(x.cfg, 'tyres') === 'off' ? '' : `Best tyre: <b>${esc(G.bestTyre(x, s.stage, w))}</b>`;
        return `<div class="rh-wx-c" style="--sc:${T.colourOf(s)};--wx:${A.colour(w)}"><div class="rh-wx-h">${T.tile(s, 'sm')}<b>${esc(s.name)}</b><small>${esc(s.surface)}</small></div>${A.weather(w, 34)}<strong>${esc(w.text)}</strong><small>${w.forecast ? 'Forecast for slot 1' : `Now, in slot ${now}`}</small>${next ? `<small>Then: ${esc(low(next.text))}</small>` : ''}<p>${best}</p></div>`;
      })
      .join('');
    const cell = (s: SF.RallyEventStage, k: number) => {
      const w = G.weatherAt(x, s.stage, k)!,
        style = `style="--wx:${A.colour(w)}"`;
      return hand
        ? `<select data-wx-stage="${s.stage}" data-wx-slot="${k}" ${style} aria-label="Weather on stage ${s.stage} in slot ${k}">${G.statesOf(
            s.surface
          )
            .map(v => `<option value="${v}"${(w.fog ? 'fog' : w.state) === v ? ' selected' : ''}>${esc(Weather.NAMES[v])}</option>`)
            .join('')}</select>`
        : `<span class="rh-wx-w${w.forecast ? ' rh-fc' : ''}" ${style} title="${w.forecast ? 'Forecast' : ''}">${esc(w.text)}</span>`;
    };
    const m = G.modeOf(x.cfg, 'weather');
    return `<div class="rh-wx-cs">${cards}</div><div class="rh-wx-t"><header><b>Through the night</b><small>Per stage and slot: what each group meets</small></header><div class="rh-wx-g" style="--n:${n}"><span></span>${slots.map(k => `<span class="rh-wx-s${k === now ? ' rh-now' : ''}">${wallOf(k) === null ? `Slot ${k}` : T.hm(wallOf(k))}${k === now ? ' · now' : ''}</span>`).join('')}${x.event.stages.map(s => `<span class="rh-wx-n">${T.tile(s, 'sm')}${esc(s.name)}</span>${slots.map(k => cell(s, k)).join('')}`).join('')}</div><p class="muted">${m === 'clock' ? 'Weather is on the clock: it changes times by what the rulebook says.' : 'Weather is show only: it is on the screens and in the calls, and changes no time.'} ${hand ? 'A choice counts for its slot and the slots after it. Changing a slot that has been driven works its effects out again.' : 'Dashed: the forecast. A slot shows its real weather when it begins.'}</p></div>`;
  }

  const api = { status, list, tabs, card, autoText, parkTitle, weather, weatherText, closes };
  root.ServiceCard = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var ServiceCard: typeof ServiceCardLib;
