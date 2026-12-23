// Read-only race information. Shared by editor samples, timing and leaderboard rows.
const StrategyWidgetsLib = (function (root: any) {
  // any: the page's window (or Node's globalThis), read for the sibling modules by name
  const E = typeof module !== 'undefined' ? require!('./engine.js') : root.RaceEngine;
  const esc = (s: string | null | undefined) =>
    String(s ?? '').replace(/[&<>"]/g, c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }) as Record<string, string>)[c]);
  const clock = (ms: number) => {
    const n = Math.max(0, Math.ceil(ms / 100));
    return `${String(Math.floor(n / 600)).padStart(2, '0')}:${String(Math.floor(n / 10) % 60).padStart(2, '0')}.${n % 10}`;
  };
  const detail = { key: 'details', label: 'Show supporting detail', type: 'checkbox', default: true };
  const DEFINITIONS = [
    [
      'fuelrange',
      'Fuel Range',
      'Slotcar',
      [
        {
          key: 'sampleLaps',
          label: 'Recent clean laps for estimate (a saved estimate setting can override)',
          type: 'number',
          min: 3,
          max: 20,
          step: 1,
          default: 5
        }
      ]
    ],
    ['gapnext', 'Gap to Next Driver', 'Position and Progress', [{ ...detail }]]
  ];
  const TYPES = new Set(DEFINITIONS.map(d => d[0]));
  const model = (value: string, note = '', tone = '', progress: number | null = null, bare = false) => ({
    value,
    note,
    tone,
    progress,
    bare
  });
  // a value whose note is only for a widget made in the Widget Studio and the All-in-One cards: the widget itself shows the value alone, as large as it fits
  const alone = (value: string, note: string, tone = '') => model(value, note, tone, null, true);
  const unavailable = (note: string) => model('—', note);
  const timeAt = (e: SF.Race, t: number) => (e.status === 'paused' ? e.pausedAt : e.status === 'finished' ? e.endAt : t);
  const out = (c: SF.Car) => (c.dq ? model('DQ', 'Driver disqualified', 'bad') : c.retired ? model('OUT', 'Driver retired') : null);
  const pendingMs = (c: SF.Car) =>
    (c.pending || []).reduce((n: number, p) => n + (p.kind === 'stopgo' ? Math.max(0, Number(p.seconds) || 0) * 1000 : 0), 0);
  function read(type: string, c: SF.Car, S: any, opt: SF.WidgetOptions = {}) {
    // any: the timing page's state (timing.ts S): the engine, with the optional parts of every system, and the clock
    const e = S.eng,
      i = e.cars.indexOf(c),
      t = timeAt(e, S.now),
      terminal = out(c);
    if (terminal) return terminal;
    if (type === 'fuelrange') {
      if (!e.fuel || !e.fuel.on) return unavailable('Fuel system off');
      const Est = typeof module !== 'undefined' ? require!('./estimates.js') : root.Estimates;
      const policy = Est?.policy(e.cfg?.calculations?.estimates || {});
      const count = Math.max(3, Math.min(20, Math.round(policy?.fuelWindow || Number(opt.sampleLaps) || 5)));
      const samples = (c.fuelSamples || [])
        .filter(
          (x: { used: number; lap: number }) =>
            x &&
            Number.isFinite(x.used) &&
            x.used > 0 &&
            x.lap < c.laps.length &&
            !(c.invalid || []).includes(x.lap) &&
            !(c.removed || []).includes(x.lap) &&
            !(c.bad || [])[x.lap] &&
            !(c.pitLaps || []).includes(x.lap)
        )
        .slice(-count);
      if (samples.length < 3) return unavailable(`Learning · ${samples.length}/3 clean laps`);
      const remaining = e.fuelOf(i, t),
        used =
          policy?.fuelMethod === 'median'
            ? Est.pace(
                'median',
                samples.map((x: { used: number; lap: number }) => x.used),
                { minimum: 3 }
              )
            : samples.reduce((n: number, x: { used: number; lap: number }) => n + x.used, 0) / samples.length;
      if (!Number.isFinite(remaining)) return unavailable('Fuel unavailable');
      const laps = Math.max(0, remaining) / used;
      return alone(`≈ ${laps.toFixed(1)} laps`, `Estimated · last ${samples.length} laps`, laps < 2 ? 'warn' : '');
    }
    if (type === 'gapnext') {
      const T = typeof Timing !== 'undefined' ? Timing : typeof module !== 'undefined' ? null : globalThis.Timing,
        rows = e.standings(),
        row = rows.find((r: { car: SF.Car; pos: number }) => r.car === c),
        gap = (T && T.gapsOf ? T.gapsOf(S) : e.gapInfo())[i]; // (2.4.0: once a paint, not once a widget)
      if (!row || !gap) return unavailable('No classified position');
      if (row.pos === 1) return model('LEADER', 'No driver ahead');
      if (!Number.isFinite(gap.ahead)) return unavailable('Waiting for comparable laps');
      const ahead = rows[row.pos - 2];
      return model('+' + E.fmtTime(gap.ahead), `To ${ahead.car.driverName || 'driver'} · P${ahead.pos}`);
    }
    // the penalty a car still has to serve: the Penalty value of the Lane Card, the Timing Bar and the Driver Dashboard
    if (type === 'penaltyserve') {
      const queue = c.pending || [],
        ms = pendingMs(c);
      if (!queue.length) return alone('CLEAR', 'No pit penalties outstanding', 'good');
      const h = e.pitHoldOf(i, t);
      let left = ms;
      if (c.blockAt != null && e.status !== 'ready') {
        if (h && c.pit) left = Math.min(ms, Math.max(0, c.pit.start + e.pitControl.seconds * 1000 + (c.pit.penaltyMs || 0) + ms - t));
        // Legacy stops serve the first penalty from sensor arrival. Subsequent penalties
        // are shown as queued; do not invent an additive countdown for that old mode.
        else if (queue[0].kind === 'stopgo')
          left = Math.max(0, queue[0].seconds * 1000 - (t - c.blockAt)) + Math.max(0, ms - queue[0].seconds * 1000);
      }
      const drive = queue.filter((p: SF.PendingPenalty) => p.kind === 'drivethrough').length;
      const note = `${queue.length} pit ${queue.length === 1 ? 'penalty' : 'penalties'}${drive ? ` · ${drive} drive-through` : ''}${e.status === 'paused' ? ' · paused' : ''}`;
      // (how many there are stands before the time when there is more than one: no line of its own)
      return alone((queue.length > 1 ? queue.length + ' × ' : '') + (ms ? clock(left) : 'PIT'), note, 'warn');
    }
    return unavailable('');
  }
  function html(m: ReturnType<typeof model>, opt: SF.WidgetOptions = {}) {
    const tone = ['good', 'warn', 'bad'].includes(m.tone) ? m.tone : '';
    const note = opt.details !== false && m.note && !m.bare ? `<span class="strategy-note">${esc(m.note)}</span>` : '';
    const bar =
      opt.progress !== false && Number.isFinite(m.progress)
        ? `<span class="strategy-track" role="progressbar" aria-label="Stop progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(m.progress! * 100)}"><span style="width:${Math.max(0, Math.min(100, m.progress! * 100))}%"></span></span>`
        : '';
    return `<span class="strategy-widget strategy-${tone || 'plain'}"><strong class="strategy-value">${esc(m.value)}</strong>${note}${bar}</span>`;
  }
  const SAMPLES = {
    fuelrange: model('≈ 18.4 laps', ''),
    gapnext: model('+0.825', 'To Bjornie · P2')
  };
  const api = {
    TYPES,
    DEFINITIONS,
    read,
    html,
    clock,
    sample: (type: string, opt: SF.WidgetOptions) => html((SAMPLES as Record<string, ReturnType<typeof model>>)[type], opt)
  };
  root.StrategyWidgets = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var StrategyWidgets: typeof StrategyWidgetsLib;
