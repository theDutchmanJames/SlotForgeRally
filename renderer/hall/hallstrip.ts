// The race strip under the Pit Wall while a rally runs (SlotForge Rally): the slot, the stages where something happens (the running ones first), the leader
// and the way back to the stages. Text only; mainbar.ts shows it, the running clocks are filled in every frame.
const HallStripLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const T: typeof HallTextLib = node ? require!('./halltext.js') : root.HallText;
  const D: typeof StageDeskLib = node ? require!('./stagedesk.js') : root.StageDesk;
  const U: typeof RallyUnitsLib = node ? require!('../rally/units.js') : root.RallyUnits;
  type Scene = SF.HallScene;
  const { esc, live } = T;
  const RANK: Record<string, number> = { Running: 0, Countdown: 1, JumpStart: 1, Finished: 2, MaxTime: 2, DNF: 2, Ready: 3, Practice: 4, CarCalled: 5, Void: 6 }; // prettier-ignore

  function stage(sc: Scene, d: SF.RallyHallDeskView): string {
    const e = sc.entry(d.entryId),
      s = D.stageOf(sc, d.stage),
      loud = RANK[d.state] < 3,
      p2p = sc.cfgOf(d.stage).stage.startFinish;
    const what: Record<string, string> = {
      Running: `${p2p ? 'running' : `lap ${Math.min(d.lap, d.laps)}/${d.laps}`} <span class="rh-mono">${live(`clock-${d.stage}`)}</span>`,
      Countdown: 'countdown',
      JumpStart: 'jump start',
      Finished: `<span class="rh-mono">${esc(T.time(d.result?.shownUs ?? d.result?.measuredUs, sc.cfg.timing))}</span>`,
      MaxTime: 'max time',
      DNF: 'DNF',
      Ready: 'ready',
      Practice: 'practice',
      CarCalled: 'called',
      Void: 're-run'
    };
    return `<span class="rh-sx">${T.tile(s)}${loud ? `<span class="rh-nm">${esc(s.name)}</span>` : ''}<b>#${e?.no ?? '?'}</b>${what[d.state] || ''}</span>`;
  }
  function html(sc: Scene, here: boolean): string {
    const rot = sc.event.rotation,
      lead = sc.standings.rows.find(r => r.pos === 1 && !r.block),
      list = sc.view.desks
        .filter(d => d.entryId && RANK[d.state] !== undefined)
        .sort((a, b) => RANK[a.state] - RANK[b.state] || a.stage - b.stage);
    return [
      `<b><span class="rh-live-dot"></span>${esc(sc.event.name.split(/\s+[–-]\s+/)[0])}</b>`,
      rot && sc.view.slot ? `<span class="rh-sx">Slot <span class="rh-mono">${sc.view.slot}</span> of <span class="rh-mono">${rot.slots}</span></span>` : '', // prettier-ignore
      ...list.map(d => stage(sc, d)),
      lead ? `<span class="rh-sx rh-opt">Leader <b>#${lead.no} ${esc(T.nameOf(sc.entry(lead.entryId)))}</b> <span class="rh-mono">${esc(U.fmtTotal(lead.totalUs, sc.cfg.timing))}</span></span>` : '', // prettier-ignore
      `<span class="rh-r"><button type="button" class="btn sm" data-hall-back${here ? ' disabled title="You are in Hall Control"' : ''}>Back to the stages</button></span>`
    ].join('');
  }
  // the strip as one line of plain text (tests, and the title of the strip)
  const text = (sc: Scene, values: Record<string, string>) =>
    T.fill(html(sc, true), values)
      .replace(/<\/span><span class="rh-(sx|r)/g, ' · $&')
      .replace(/<\/b><span class="rh-sx/, ' · $&')
      .replace(/<[^>]+>/g, m => (/^<(b|span class="rh-(nm|mono|st-tile))/.test(m) ? ' ' : /^<\/(b|span)/.test(m) ? ' ' : ''))
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, '&')
      .replace(/\s+/g, ' ')
      .trim();

  const api = { html, text };
  root.HallStrip = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var HallStrip: typeof HallStripLib;
