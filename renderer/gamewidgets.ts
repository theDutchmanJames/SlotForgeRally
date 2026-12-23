// The four widgets of the rally game systems (SlotForge Rally, widgets.html §2): Fuel Load (also as a service card), Tyre State with a puncture, the
// Damage Panel, and Weather & Conditions. rallywidgets.ts takes them into its list and lends them its helpers, so they have the same looks, sizes and
// themes. They read RallyFrame.game (rallygame.ts, screen) and do no sums. A system that is off draws nothing; the editor's sample rally always has them.
const GameWidgetsLib = (function (root: any) {
  // any: the page's window or Node's globalThis; the other modules are read from it by name
  const node = typeof module !== 'undefined';
  const Art: typeof GameArtLib = node ? require!('./gameart.js') : root.GameArt;
  const Sample = () => (node ? require!('./rallysample.js') : root.RallySample);
  type Stage = SF.RallyFrameStage;
  type Opt = SF.WidgetOptionSpec;
  type System = SF.RallyGameSystem;
  /** what a drawing gets of rallywidgets.ts */
  interface Draw {
    f: SF.RallyFrame;
    now: number;
    o: Record<string, any>; // any: the widget's options, each read as its own kind
    s: Stage;
    title: string | null;
  }
  interface Drawn {
    html: string;
    cls?: string;
    stage?: Stage | null;
  }
  interface Kit {
    esc: (v: unknown) => string;
    head: (d: any, words: string, right?: string, s?: Stage | null) => string; // any: its own Draw, which has more in it
    quiet: (d: any, words: string, title?: string) => string; // any: the same
    chip: (s: Stage) => string;
    time: (d: any, us: number | null | undefined) => string; // any: the same
    gap: (d: any, us: number | null | undefined) => string; // any: the same
    clock: (wall: number | null | undefined) => string;
  }
  type Make<K> = (type: string, label: string, title: string, folder: string, scope: 'stage' | 'hall', w: number, h: number, em: number, options: Opt[]) => K; // prettier-ignore
  const TYPES = new Set(['rafuel', 'ratyres', 'radamage', 'raweather']);

  /** the four kinds, for the list of rallywidgets.ts */
  function kinds<K>(
    K: Make<K>,
    sel: (key: string, label: string, choices: [string, string][]) => Opt,
    num: (key: string, label: string, min: number, max: number, dflt: number) => Opt
  ): K[] {
    const CAR = num('carNo', 'Car number (0 = the car on the stage)', 0, 999, 0),
      G = 'Game systems';
    return [
      K('rafuel', 'Fuel Load', 'Fuel load', G, 'stage', 400, 116, 29, [sel('look', 'Shows', [['fuel', 'Fuel'], ['service', 'The service card']]), CAR]), // prettier-ignore
      K('ratyres', 'Tyre State', 'Tyres', G, 'stage', 400, 160, 24, [CAR]),
      K('radamage', 'Damage Panel', 'Damage', G, 'stage', 480, 180, 30, [num('rows', 'Parts at least', 0, 5, 3), CAR]),
      K('raweather', 'Weather & Conditions', 'Conditions', G, 'stage', 640, 124, 42, [
        sel('show', 'Shows', [['all', 'Every stage now'], ['slots', 'Every stage through the night'], ['one', 'One stage']]) // prettier-ignore
      ])
    ];
  }
  /** whether the widget is about a stage of its choice */
  const isStage = (w: { type: string; opt?: Record<string, unknown> }) =>
    w.type === 'raweather' ? w.opt?.show === 'one' : !Number(w.opt?.carNo);
  // (the sample rally of the editor is driven without the systems: its previews take them from a copy that has them on)
  const gameOf = (f: SF.RallyFrame): SF.RallyFrameGame | null => f.game || (f.event.id === Sample()?.ID ? Sample().game() : null);

  const n1 = (v: number) => (Math.round(v * 10) / 10).toFixed(1),
    n = (v: number) => String(Math.round(v * 10) / 10),
    plus = (v: number) => `${v > 0 ? '+' : ''}${n(v)} %`,
    share = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 1000) / 10 + '%';
  const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

  function draw(kit: Kit): Record<string, (d: Draw) => Drawn> {
    const { esc, head, quiet, chip, time, gap, clock } = kit;
    // how the effect counts, and a few words beside it
    const foot = (g: SF.RallyFrameGame, s: System, ...more: string[]) =>
      `<div class="gfx">Effect <b class="${g.modes[s] === 'clock' ? 'gclk' : 'gshow'}">${g.modes[s] === 'clock' ? 'On the clock' : 'Show only'}</b>${more.filter(Boolean).map(x => `<span>${esc(x)}</span>`).join('')}</div>`; // prettier-ignore
    const stageBy = (d: Draw, no: number | null) => d.f.stages.find(s => s.stage === no) || null;
    // the car of the widget: the one that was set, the one on the stage, or the one that comes next
    function who(d: Draw): { id: string; car: SF.RallyFrameCar; stage: Stage | null } | null {
      const no = Number(d.o.carNo) || 0,
        id = no ? Object.keys(d.f.cars).find(k => d.f.cars[k].no === no) : d.s?.run?.entryId || d.s?.next[0];
      return id ? { id, car: d.f.cars[id], stage: no ? null : d.s } : null;
    }
    // the frame of a car widget: nothing when its system is off, words when there is no car
    function ofCar(
      d: Draw,
      system: System,
      title: string,
      f: (g: SF.RallyFrameGame, c: SF.RallyFrameGameCar, car: SF.RallyFrameCar, s: Stage | null) => Drawn
    ): Drawn {
      const g = gameOf(d.f);
      if (!g || g.modes[system] === 'off') return { html: '' };
      const w = who(d),
        c = w && g.cars[w.id];
      if (!w || !c) return { html: quiet(d, Number(d.o.carNo) ? 'This car is not in the rally' : 'No car on this stage', title), stage: d.s }; // prettier-ignore
      const stage = w.stage || stageBy(d, c.next) || d.s || null;
      const r = f(g, c, w.car, stage);
      return { ...r, cls: `gw stripe ${r.cls || ''}`, stage: r.stage || stage };
    }
    const DRY: Record<string, string> = { maxTime: 'max time', dnf: 'DNF' };

    function service(d: Draw): Drawn {
      return ofCar(d, 'service', 'Service', (g, c, car, s) => {
        const v = c.service,
          top = head(d, `Service · car ${car.no}`, `${n(g.budgetMin)} min budget`, s);
        if (!v) return { html: `${top}<div class="quiet">Service comes after the next stages</div>` };
        const min = (m: number) => (m ? `${n(m)} min` : ''),
          cell = (k: string, big: string, small: string) =>
            `<div class="cell"><small>${k}</small><b>${esc(big)}</b><span class="wsub">${esc(small) || '&nbsp;'}</span></div>`;
        const cells = [
          g.modes.tyres === 'off' ? '' : cell('Tyres', v.tyres, [v.newSet ? 'new set' : 'the same set', min(v.min.tyres)].filter(Boolean).join(' · ')), // prettier-ignore
          g.modes.fuel === 'off' ? '' : cell('Fuel', `${n(v.fuelL)} L`, min(v.min.fuel)),
          g.modes.damage === 'off' ? '' : cell('Repair', v.repairs.map(r => r.name).join(', ') || 'Nothing', v.repairs.length ? [v.repairs.length === 1 ? `level ${v.repairs[0].level}` : '', min(v.min.repairs)].filter(Boolean).join(' · ') : '') // prettier-ignore
        ].join('');
        const left = Math.max(0, g.budgetMin - v.minutes) * 60,
          mmss = `${Math.floor(left / 60)}:${String(Math.round(left % 60)).padStart(2, '0')}`;
        return {
          html: `${top}<div class="gcells">${cells}</div><div class="row full"><span class="wsub">Used ${n(v.minutes)} of ${n(g.budgetMin)} min${v.open && !v.chosen ? ' · automatic, nobody has chosen' : ''}</span><span class="fig end ${v.lateMin ? 'gbad' : 'ggood'}">${v.lateMin ? `${n(v.lateMin)} min late` : `${mmss} left`}</span></div>${foot(g, 'service', v.lateMin ? `Late: ${gap(d, v.penaltySec * 1000000)}` : '')}` // prettier-ignore
        };
      });
    }

    return {
      rafuel(d) {
        if (d.o.look === 'service') return service(d);
        return ofCar(d, 'fuel', 'Fuel load', (g, c, car, s) => {
          const x = c.fuel!,
            next = stageBy(d, c.next),
            full = Math.max(x.atL, x.loopL, x.needL, 0.1);
          const words = x.dry && next
            ? `Not enough for ${next.name} (${n1(x.needL)} L) · running dry = ${DRY[g.dry] || `${gap(d, g.drySec * 1000000)}`}`
            : [`${n(x.atL)} L at ${c.service ? 'service' : 'the start'}`, x.used ? `\u2212${n1(x.used.l)} L on ${stageBy(d, x.used.stage)?.name || `Stage ${x.used.stage}`}` : '', next ? `needs ${n1(x.needL)} L for Stage ${next.stage}` : 'no stage left'].filter(Boolean).join(' · '); // prettier-ignore
          return {
            html: `${head(d, 'Fuel load', `Car ${car.no}`, s)}<div class="gfuel"><span class="gbar${x.dry ? ' glow' : ''}"><i style="width:${share(x.l / full)}"></i>${next ? `<em style="left:${share(x.needL / full)}"></em>` : ''}</span><span class="fig">${n1(x.l)} L</span></div><span class="wsub${x.dry ? ' gink' : ''}">${esc(words)}</span>${foot(g, 'fuel', `${plus(x.weightPct)} weight`)}` // prettier-ignore
          };
        });
      },

      ratyres(d) {
        return ofCar(d, 'tyres', 'Tyres', (g, c, car, s) => {
          const t = c.tyres!,
            p = c.puncture;
          if (p) {
            const st = stageBy(d, p.stage),
              at = p.lap ? ` · lap ${p.lap}${p.lane ? `, lane ${p.lane}` : ''}` : '';
            return {
              html: `${head(d, 'Tyres', `Car ${car.no}${st ? ' · ' + esc(st.name) : ''}`, st || s)}<div class="gtyre"><span class="gpic">${Art.tyre(0, true)}</span><div class="gsay"><span class="gtag gred">Puncture${at}</span>${p.counted ? `<span class="gsum">${time(d, p.measuredUs)} <b>${gap(d, p.us)}</b>${p.otherUs ? ` ${gap(d, p.otherUs)}` : ''} = ${time(d, p.totalUs)}</span><span class="wsub">Measured · puncture · ${p.otherUs ? 'other effects · ' : ''}stage time</span>` : `<span class="gsum">${time(d, p.measuredUs)}</span><span class="wsub">${gap(d, p.us)}, not counted</span>`}</div></div>${foot(g, 'tyres', p.spare ? 'The spare wheel went on' : '', `Seed ${g.seed}`)}`,
              stage: st // prettier-ignore
            };
          }
          const left = Math.max(0, 100 - t.wear);
          return {
            html: `${head(d, 'Tyres', `Car ${car.no}`, s)}<div class="gtyre"><span class="gpic">${Art.tyre(left)}<b>${Math.round(left)}%</b></span><div class="gsay"><span class="wn big">${esc(t.name)}</span><span class="wsub">${[t.fresh ? (c.service ? 'New set at service' : 'New set') : `${Math.round(t.wear)} % worn`, t.on ? `next: ${esc(t.on)}` : ''].filter(Boolean).join(' · ')}</span>${t.pct > 0 ? `<span class="gtag gamb">Wrong for ${esc(t.on)} ${plus(t.pct)}</span>` : ''}${t.worn ? `<span class="gtag gamb">Worn ${plus(t.wornPct)}</span>` : ''}${!t.pct && !t.worn && t.on ? '<span class="gtag ggrn">Right for the stage</span>' : ''}</div></div>${foot(g, 'tyres', t.spare ? 'Spare wheel carried' : '')}`, // prettier-ignore
            cls: left < 40 ? 'gworn' : ''
          };
        });
      },

      radamage(d) {
        return ofCar(d, 'damage', 'Damage', (g, c, car, s) => {
          const x = c.damage!,
            rows = Math.max(0, Number(d.o.rows ?? 3)),
            out = x.out ? x.parts.find(p => p.level >= 3) : null,
            row = (k: string, v: string, tone = '') => `<div class="gdrow ${tone}"><span>${esc(k)}</span><b>${esc(v)}</b></div>`;
          const list = out
            ? [row(out.name, `${out.level} · out`, 'gr3'), out.from ? row('Source', out.from) : '', row('Result', x.out === 'event' ? 'Out of the rally' : 'Max time')] // prettier-ignore
            : x.parts.map(p => row(p.name, p.repaired ? 'repaired' : `level ${p.level}`, p.repaired ? 'gr0' : 'gr' + p.level));
          for (const p of ['Suspension', 'Engine', 'Gearbox', 'Cooling', 'Body']) if (!out && list.length < rows && !x.parts.some(v => v.name === p)) list.push(row(p, '0')); // prettier-ignore
          const levels = Object.fromEntries(x.parts.map(p => [p.part, p.repaired ? -1 : p.level])),
            fixed = x.parts.some(p => p.repaired) && c.service ? `Repaired at service${c.service.min.repairs ? `, ${n(c.service.min.repairs)} min` : ''}` : ''; // prettier-ignore
          return {
            html: `${head(d, 'Damage', `Car ${car.no}${car.car ? ' · ' + esc(car.car) : ''}`, s)}<div class="gdam"><span class="gpic">${Art.car(levels)}</span><div class="grows">${list.join('') || '<span class="wsub">No damage</span>'}</div></div>${foot(g, 'damage', out ? (g.heavy === 'retire' ? 'Retired' : 'Back after the next service') : fixed, !out && x.pct ? `${plus(x.pct)} on a stage` : '')}` // prettier-ignore
          };
        });
      },

      raweather(d) {
        const g = gameOf(d.f);
        if (!g || g.modes.weather === 'off') return { html: '' };
        const f = d.f,
          count = g.weather[0]?.slots.length || 1,
          slot = Math.max(1, Math.min(count, f.slot?.n || (f.event.stamp === 'final' || f.event.runs === f.event.runsOf ? count : 1))),
          of = (stage: number, k = slot) => g.weather.find(w => w.stage === stage)?.slots[k - 1] || null,
          by = g.weatherBy === 'hand' ? 'Entered by hand' : `Drawn from seed ${g.seed}`,
          icon = (w: SF.RallyFrameWeather, size: string) => `<i class="gwi" style="color:${Art.colour(w)}">${Art.weather(w, size)}</i>`;
        if (d.o.show === 'one') {
          const s = d.s,
            w = of(s.stage),
            next = of(s.stage, slot + 1);
          if (!w) return { html: quiet(d, 'No weather for this stage', 'Conditions'), stage: s };
          const tyres = w.tyres.slice(0, 2).map(t => `${t.name} ${t.pct ? plus(t.pct) : '+0 %'}`).join(', '); // prettier-ignore
          return {
            html: `${head(d, `${esc(s.name)} · now`, '', s)}<div class="gone">${icon(w, '3.2em')}<div class="gsay"><span class="wn big">${esc(w.text)}</span><span class="wsub">${esc([upper(s.surface), w.pct ? `${plus(w.pct)} for every car` : '', tyres].filter(Boolean).join(' · '))}</span></div></div>${foot(g, 'weather', next ? `Then ${next.text.toLowerCase()}` : '', g.equalDraw && g.random ? 'Equal draw per class' : '')}`, // prettier-ignore
            cls: 'gw top',
            stage: s
          };
        }
        const words = foot(g, 'weather', g.modes.tyres === 'off' ? '' : 'Tyre choice advice at service');
        if (d.o.show === 'slots') {
          const cells = f.rotation?.groups[0]?.cells || [],
            start = f.slot && cells.length ? new Map(cells.map(c => [c.slot, clock(c.startWall)])) : new Map<number, string>(),
            all = Array.from({ length: count }, (_, i) => i + 1);
          return {
            html: `${head(d, 'Weather through the night', by)}<div class="gslots" style="--n:${count}"><span></span>${all.map(k => `<small class="${k === slot ? 'gnow' : ''}">${start.get(k) || `Slot ${k}`}${k === slot ? ' · now' : ''}</small>`).join('')}${f.stages.map(s => `<span class="row">${chip(s)}<span class="wn">${esc(s.name)}</span></span>${all.map(k => { const w = of(s.stage, k); return w ? `<span class="gcell${w.forecast ? ' gfc' : ''}${k === slot ? ' gnow' : ''}" style="--wc:${Art.colour(w)}">${icon(w, '1.15em')}${esc(w.text)}</span>` : '<span></span>'; }).join('')}`).join('')}</div>${foot(g, 'weather', 'Dashed: the forecast')}`, // prettier-ignore
            cls: 'gw'
          };
        }
        const busy = (s: Stage) => !!s.run && s.state !== 'Idle' && s.state !== 'Closed';
        return {
          html: `${head(d, 'Conditions now', by)}<div class="gtiles">${f.stages.map(s => { const w = of(s.stage), next = of(s.stage, slot + 1); return w ? `<div class="gtile${busy(s) ? ' gnow' : ''}" style="--lc:${/^#[0-9a-f]{3,8}$/i.test(s.colour) ? s.colour : '#8a93a0'}">${icon(w, '1.7em')}<b>${esc(w.text)}</b><small>Stage ${s.stage}${next && next.text !== w.text ? ` · then ${esc(next.text.toLowerCase())}` : ''}</small></div>` : ''; }).join('')}</div>${words}`, // prettier-ignore
          cls: 'gw'
        };
      }
    };
  }

  const api = { TYPES, kinds, isStage, draw };
  root.GameWidgets = api;
  if (node) module!.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var GameWidgets: typeof GameWidgetsLib;
