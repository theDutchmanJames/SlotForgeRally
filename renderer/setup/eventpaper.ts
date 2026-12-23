// The paper of a rally in preparation (SlotForge Rally): the group list and rotation sheet for the wall, and the check sheets for the scrutineer. The blank
// time cards are those of Results (ResultsReport.cards). Black on white, saved as a PDF by the app.
const EventPaperLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const Rot: typeof RallyRotationLib = node ? require!('../rally/rotation.js') : root.RallyRotation;
  const T: typeof HallTextLib = node ? require!('../hall/halltext.js') : root.HallText;
  const C: typeof EventCheckLib = node ? require!('./eventcheck.js') : root.EventCheck;
  const { esc } = T;
  const CSS = `*{box-sizing:border-box}html,body{margin:0;padding:0;color:#14171c;font:10pt/1.4 "Segoe UI",sans-serif}h1{margin:0;font:italic 700 24pt/1 "SF Barlow Condensed",sans-serif;text-transform:uppercase}h2{margin:7mm 0 2mm;font:italic 700 15pt/1 "SF Barlow Condensed",sans-serif;text-transform:uppercase}p{margin:1mm 0 5mm;color:#59616c}table{width:100%;border-collapse:collapse}th,td{padding:1.8mm 2mm;border:.2mm solid #b8bec6;text-align:left;vertical-align:middle}th{font-size:8pt;text-transform:uppercase;letter-spacing:.06em;color:#59616c}thead{display:table-header-group}tr{break-inside:avoid}td.n{font:600 11pt "SF Roboto Mono",monospace;white-space:nowrap}.g{display:grid;grid-template-columns:1fr 1fr;gap:5mm}.g section{break-inside:avoid;border:.3mm solid #14171c;border-radius:2mm;padding:3mm 4mm}.g h2{margin:0 0 2mm}.g ul{margin:0;padding:0;list-style:none}.g li{display:flex;justify-content:space-between;padding:1mm 0;border-top:.2mm solid #d5d9de}.new{break-before:page}.box{display:inline-block;width:5mm;height:5mm;border:.3mm solid #14171c}.w{min-width:24mm}`; // prettier-ignore
  const doc = (event: SF.RallyEvent, title: string, body: string, wide = false) =>
    `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc(event.name)} – ${esc(title)}</title><style>/*SF-PDF-FONTS*/@page{size:A4${wide ? ' landscape' : ''};margin:12mm}${CSS}</style></head><body><h1>${esc(event.name)}</h1><p>${esc([title, T.day(event.date, true)].filter(Boolean).join(' · '))}</p>${body}</body></html>`; // prettier-ignore

  function groups(event: SF.RallyEvent, cfg: SF.RallyCfg): string {
    const rot = event.rotation,
      times = (n: number) => (event.startWall === null ? `Slot ${n}` : `${T.hm(Rot.slotTimes(event, n, cfg).startWall)} – ${T.hm(Rot.slotTimes(event, n, cfg).endWall)}`); // prettier-ignore
    // (a break is a row of its own)
    const pause = (n: number, of: number) => {
      const b = n < of ? Rot.breakAfter(event, n) : null;
      return b ? `<tr><td class="n">${b.min} min</td><td colspan="${event.stages.length}">${esc(b.name || 'Break')}</td></tr>` : '';
    };
    const list = `<div class="g">${event.groups.map(g => `<section><h2>Group ${esc(g.id)}</h2><ul>${g.driverIds.map(id => { const mine = event.entries.filter(e => e.driverId === id && e.checkIn !== 'wd' && Rot.inGroup(e, g)); return `<li><span>${esc(T.nameOf(mine[0] || event.entries.find(e => e.driverId === id)))}</span><b>${mine.map(e => e.no).join(' · ')}</b></li>`; }).join('')}</ul></section>`).join('')}</div>`; // prettier-ignore
    // (who marshals first on a stage in a slot; with the reverse order of the standings nobody knows it yet)
    const marshal = (stage: number, slot: number) => {
      const g = rot?.groups.find(x => Rot.cellOf(rot, slot, x) === stage),
        order = g && cfg.groups.runOrder !== 'reverseStandings' ? Rot.orderOf(event, g, stage, slot, cfg) : [],
        e = event.entries.find(x => x.entryId === Rot.marshalFor(event, stage, slot, order, order[0], cfg));
      return e ? `<br><small>Marshal${cfg.groups.marshals === 'freeGroup' ? '' : ' first'}: ${e.no} ${esc(T.nameOf(e))}</small>` : '';
    };
    const grid = rot ? `<h2 class="new">Rotation</h2><table><thead><tr><th>Time</th>${event.stages.map(s => `<th>${s.stage} ${esc(s.name)}</th>`).join('')}</tr></thead><tbody>${rot.cells.map((c, i) => `<tr><td class="n">${times(i + 1)}</td>${event.stages.map(s => `<td><b>${esc(rot.groups.filter(g => c[g] === s.stage).map(g => 'Group ' + g).join(', ')) || '–'}</b>${marshal(s.stage, i + 1)}</td>`).join('')}</tr>${pause(i + 1, rot.slots)}`).join('')}</tbody></table>` : ''; // prettier-ignore
    return doc(event, 'Groups and rotation', `<h2>Groups</h2>${list}${grid}`, true);
  }
  function checks(event: SF.RallyEvent, cfg: SF.RallyCfg): string {
    const items = cfg.control.checklist.filter(x => x.on),
      list = event.entries.filter(e => e.checkIn !== 'wd' && e.checkIn !== 'dns').sort((a, b) => a.no - b.no);
    return doc(event, 'Check sheet', `<table><thead><tr><th>No.</th><th>Car · driver</th><th>Class</th>${items.map(i => `<th>${esc(i.label)}</th>`).join('')}<th class="w">Note</th></tr></thead><tbody>${list.map(e => `<tr><td class="n">${e.no}</td><td><b>${esc(e.carName || '')}</b><br>${esc(T.nameOf(e))}</td><td>${esc(event.classes.find(c => c.id === e.classId)?.name || '')}</td>${items.map(i => `<td>${i.kind === 'tick' ? '<span class="box"></span>' : `____ <small>${esc(C.limitText(event, e, i.field))}</small>`}</td>`).join('')}<td></td></tr>`).join('')}</tbody></table>`, true); // prettier-ignore
  }

  const api = { groups, checks };
  root.EventPaper = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var EventPaper: typeof EventPaperLib;
