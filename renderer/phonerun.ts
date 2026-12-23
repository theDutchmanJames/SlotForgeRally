// The runs of the followed car on its phone, each with what the game systems did to it (SlotForge Rally, approved preview service.html §5, picture H): the
// measured time, each effect and penalty with why, and the stage time. Every number comes from the result as the engine keeps it; nothing is worked out
// here. Also how an effect came to its time in words (`how`), as Results shows it. Pure.
const PhoneRunLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const T: typeof HallTextLib = node ? require!('./hall/halltext.js') : root.HallText;
  const U: typeof RallyUnitsLib = node ? require!('./rally/units.js') : root.RallyUnits;
  const { esc } = T;

  const lane = (d: Record<string, unknown>) =>
    typeof d.lap === 'number' ? `lap ${d.lap}${typeof d.lane === 'number' ? `, lane ${d.lane}` : ''}` : '';
  /** how an effect came to its time, from what the engine kept with it; `seed`: with the draw of a random event (not on a phone) */
  function how(cfg: SF.RallyCfg, surface: string, x: SF.RallyEffect, seed: number | null = null): string {
    const d = x.detail as Record<string, any>, // any: each kind of effect keeps other values
      n = (v: unknown) => (typeof v === 'number' ? String(Math.round(v * 100) / 100) : ''),
      low = (v: unknown) =>
        String(v)
          .replace(/([A-Z])/g, ' $1')
          .trim()
          .toLowerCase(),
      pct = typeof d.pct === 'number' ? `+${n(d.pct)} %` : '';
    const own: Record<string, string[]> = {
      puncture: [seed === null ? '' : lane(d), seed !== null && typeof d.chance === 'number' ? `chance ${Math.round(d.chance * 1000) / 10} %, drawn from seed ${seed}` : '', d.wear ? `${Math.round(d.wear)} % worn on ${surface}` : '', d.spare ? 'the spare wheel went on' : pct ? `${pct} on the rest of the stage` : ''],
      wrongTyre: [`${low(cfg.game.tyres.table[d.compound]?.label || d.compound)} on ${surface}${d.weather && d.weather !== 'dry' ? `, ${low(d.weather)}` : ''}`, pct],
      worn: [`worn ${n(d.wear)} %`, pct],
      fuelWeight: [n(d.fuelL) && `${n(d.fuelL)} L on board`, pct],
      carried: ['from an earlier stage', pct && `${pct} a level`],
      weather: [pct]
    }; // prettier-ignore
    const said = own[x.kind] || [
      d.part ? `${low(d.part)}, level ${n(d.levels)}` : '',
      pct && d.part ? `${pct} a level on the rest of the stage` : pct
    ];
    return [...said, d.showOnly ? 'what the show only systems would add' : ''].filter(Boolean).join(' · ');
  }

  /** the runs of every car that the game systems did something to, the newest first; null while they are all off */
  function of(x: Pick<SF.RallyGameInput, 'event' | 'cfg' | 'results'>): Record<string, SF.RallyPhoneRun[]> | null {
    const g = x.cfg.game;
    if (!(['fuel', 'tyres', 'damage', 'service', 'weather'] as const).some(k => g[k].mode !== 'off') && !g.luck?.random) return null;
    const out: Record<string, SF.RallyPhoneRun[]> = {};
    for (const r of [...x.results].sort((a, b) => (b.wall ?? 0) - (a.wall ?? 0))) {
      if (r.status === null || r.made || !r.effects?.length) continue;
      const surface = x.event.stages.find(s => s.stage === r.stage)?.surface || '',
        line = (e: SF.RallyEffect): SF.RallyPhoneRunLine => ({ label: [e.label, e.kind === 'puncture' ? lane(e.detail) : ''].filter(Boolean).join(' · '), hint: how(x.cfg, surface, e), us: e.us, counted: e.counted }); // prettier-ignore
      (out[r.entryId] ||= []).push({
        stage: r.stage,
        measuredUs: r.measuredUs,
        lines: [
          ...r.effects.filter(e => e.counted).map(line),
          ...(r.penalties || []).filter(p => !p.removed).map(p => ({ label: p.label, hint: '', us: p.us, counted: p.counted !== false })),
          ...r.effects.filter(e => !e.counted).map(line)
        ]
      });
    }
    return out;
  }

  const nth = (n: number) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
  /** the runs of the followed car: the stage, the time with its place and how it came about; and the total */
  function html(f: SF.RallyFrame, id: string): string {
    const row = f.standings.overall.find(r => r.entryId === id);
    return `${(f.effects?.[id] || []).map((m, i) => one(f, id, m, !i)).join('')}<section class="lp-card lp-rn"><div class="lp-rn-l"><span><b>Total after ${T.plural(row?.done || 0, 'stage')}</b><small>${row?.label ? `${/^\d+$/.test(row.label) ? nth(Number(row.label)) : esc(row.label)} overall${row.gapUs ? ` · ${esc(U.fmtGap(row.gapUs, f.timing))}` : ''}` : ''}</small></span><i>${esc(row?.done ? U.fmtTotal(row.soFarUs ?? 0, f.timing) : '–')}</i></div></section>`; // prettier-ignore
  }
  function one(f: SF.RallyFrame, id: string, m: SF.RallyPhoneRun, first: boolean): string {
    const i = f.stages.findIndex(s => s.stage === m.stage),
      s = f.stages[i],
      car = f.cars[id];
    if (!s || !car) return '';
    const c = f.cells[id]?.[i],
      time = (us: number | null | undefined) => (us == null ? '–' : U.fmtStage(us, f.timing)),
      gap = (us: number) => U.fmtGap(us, f.timing),
      result = !c || c.status === null ? '–' : c.status === 'ok' ? time(c.us) : c.status === 'MT' ? `${time(c.us)} MT` : c.status,
      line = (title: string, hint: string, right: string, cls = '') => `<div class="lp-rn-l${cls}"><span><b>${esc(title)}</b>${hint ? `<small>${hint}</small>` : ''}</span><i>${esc(right)}</i></div>`; // prettier-ignore
    const lines = m.lines.map(l => line(l.label, [esc(l.hint), l.counted ? '' : '<em>show only</em>'].filter(Boolean).join(' · '), l.us ? (l.counted ? gap(l.us) : `(${gap(l.us)})`) : '', l.counted ? ' add' : ' no')); // prettier-ignore
    const place = c?.pos ? `${nth(c.pos)} of ${s.runs} on the stage${s.runs < s.of ? ' so far' : ''}` : '';
    return `<section class="lp-card lp-rn">${first ? `<header>${`<span class="lp-no">${esc(String(car.no))}</span>`}<span><b>${esc(car.car)}</b><small>${esc(car.name)} · ${esc(f.classes.find(k => k.id === car.classId)?.name || '')}</small></span></header>` : ''}<div class="lp-rn-s">${T.tile(s, 'sm')}<b>${esc(s.name)}</b><span class="ls-pill">${esc(f.event.stamp.toLowerCase())}</span></div><div class="lp-rn-t"><small>Stage time</small><b>${esc(result)}</b><small>${place}</small></div>${line('Measured', '', time(m.measuredUs))}${lines.join('')}${line('Stage time', '', result, ' sum')}</section>`;
  }

  const api = { how, of, html };
  root.PhoneRun = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var PhoneRun: typeof PhoneRunLib;
