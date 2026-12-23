// The rotation strip (SlotForge Rally): under the Hall Control bar, which group is on which stage in this slot, how far it is, who is late, and which
// group comes to a stage that is free; and rotationTable(), the whole plan (slots × stages) for the Tools window. Text only.
const RotationStripLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const T: typeof HallTextLib = node ? require!('./halltext.js') : root.HallText;
  const D: typeof StageDeskLib = node ? require!('./stagedesk.js') : root.StageDesk;
  const Rot: typeof RallyRotationLib = node ? require!('../rally/rotation.js') : root.RallyRotation;
  type Scene = SF.HallScene;
  const { esc } = T;

  function head(sc: Scene): string {
    const rot = sc.event.rotation,
      c = sc.view.clock;
    if (!rot || !c) return '';
    const len = c.endWall - c.startWall,
      part = c.phase === 'before' ? 0 : Math.round((100 * (len - c.leftMs)) / len);
    const bars = Array.from({ length: rot.slots }, (_, i) => (i + 1 < c.slot ? '<i class="rh-d"></i>' : i + 1 === c.slot ? `<i class="rh-n" style="--p:${part}%"></i>` : '<i></i>')).join(''); // prettier-ignore
    return `<b>Group rotation</b><small>Slot ${c.slot} of ${rot.slots} · ${T.hm(c.startWall)}–${T.hm(c.endWall)} · ${sc.cfg.groups.slotMin} min per stage</small><span class="rh-slots" title="Slot ${c.slot} of ${rot.slots}">${bars}</span>`;
  }
  // the cars that this stage lost: their group went on without them, or they have no group
  const left = (sc: Scene, stage: number) => {
    const cars = (sc.view.leftBehind || []).filter(x => x.stage === stage).map(x => sc.entry(x.entryId)?.no);
    return cars.length ? `<small class="rh-bad" title="Call ${cars.length > 1 ? 'them' : 'it'} with Call another car…">Still to run here: car ${cars.join(', ')}</small>` : ''; // prettier-ignore
  };
  function cell(sc: Scene, stage: number): string {
    const lost = left(sc, stage);
    const w = D.whereOf(sc, stage),
      d = D.deskOf(sc, stage),
      s = D.stageOf(sc, stage);
    if (!w.group) {
      const n = w.nextGroup;
      return `${T.tile(s)}<b>Free <em>this slot</em></b><small>${n ? `${n.slot === sc.view.slot + 1 ? 'Next slot' : `Slot ${n.slot}`}: Group ${esc(n.group)} at ${T.hm(n.startWall)}` : 'No group comes here any more'}</small>${lost}`;
    }
    const now = !!d.entryId && !['Idle', 'Closed'].includes(d.state),
      m = sc.entry(w.marshal.now),
      late = d.late?.amber ? ` · ${T.late(d.late.min)} late` : w.late ? ' · still here' : '',
      bar = Array.from({ length: w.of }, (_, i) => `<i${i < w.done ? ' class="rh-d"' : i === w.done && now ? ' class="rh-n"' : ''}></i>`).join(''); // prettier-ignore
    return `${T.tile(s)}<b>Group ${esc(w.group)} <em>${w.done >= w.of ? 'done' : `car ${w.done + 1} of ${w.of}`}${esc(late)}</em></b><span class="rh-gbar">${bar}</span>${w.waiting ? `<small class="rh-warn">Group ${esc(w.waiting)} waits</small>` : m ? `<small>Marshal ${m.no} ${esc(T.nameOf(m))}</small>` : ''}${lost}`;
  }
  const cellClass = (sc: Scene, stage: number) => (D.whereOf(sc, stage).group ? 'rh-rc' : 'rh-rc rh-open');
  const shown = (sc: Scene) => !!sc.event.rotation && !!sc.view.clock;
  const frame = (sc: Scene) => `<div class="rh-rot-h" data-rot="head"></div>${sc.event.stages.map(s => `<div data-rot="cell" data-stage="${s.stage}" style="--sc:${T.colourOf(s)}"></div>`).join('')}`; // prettier-ignore
  const html = (sc: Scene) => (shown(sc) ? head(sc) + sc.event.stages.map(s => `<div class="${cellClass(sc, s.stage)}">${cell(sc, s.stage)}</div>`).join('') : ''); // prettier-ignore

  // the whole plan: a row per slot, a column per stage
  function table(sc: Scene): string {
    const rot = sc.event.rotation;
    if (!rot) return '<p class="muted">This rally has no rotation: every car runs every stage in its own time.</p>';
    const rows = rot.cells.map((c, i) => {
      const t = Rot.slotTimes(sc.event, i + 1, sc.cfg),
        at = (stage: number) => rot.groups.find(g => c[g] === stage);
      return `<tr${i + 1 === sc.view.slot ? ' class="rh-now"' : ''}><td class="rh-n">${i + 1}</td><td class="rh-n">${T.hm(t.startWall)}–${T.hm(t.endWall)}</td>${sc.event.stages.map(s => `<td>${at(s.stage) ? `Group ${esc(at(s.stage))}` : '<span class="muted">free</span>'}</td>`).join('')}</tr>`;
    });
    return `<table class="rh-sheet"><thead><tr><th class="rh-n">Slot</th><th class="rh-n">Time</th>${sc.event.stages.map(s => `<th>${T.tile(s, 'sm')} ${esc(s.name)}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
  }

  const api = { head, cell, cellClass, shown, frame, html, table };
  root.RotationStrip = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RotationStrip: typeof RotationStripLib;
