// Customize on Home (SlotForge Rally): the little squares of the grid, a card for every cell and the options of the card that is picked. The page keeps the
// grid (homepage.ts); this draws the panel and says what a click or a change makes of the grid.
const HomeCustomizeLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const C: typeof HomeCatalogueLib = node ? require!('./homecatalogue.js') : root.HomeCatalogue;
  const T: typeof HallTextLib = node ? require!('../hall/halltext.js') : root.HallText;
  type Grid = SF.HomeGrid;
  type Option = SF.HomeCardOption;
  const { esc } = T;
  const place = (b: SF.HomeGridBoard) => `grid-column:${b.c} / span ${b.w};grid-row:${b.r} / span ${b.h}`;

  function field(b: SF.HomeGridBoard, o: Option): string {
    const v = C.optionOf(b, o.key),
      attrs = `id="hg-${esc(o.key)}" data-hopt="${esc(o.key)}"`;
    if (o.type === 'check')
      return `<div class="field"><label class="inline"><input ${attrs} type="checkbox"${v ? ' checked' : ''}> ${esc(o.label)}</label></div>`;
    const input =
      o.type === 'longtext'
        ? `<textarea ${attrs} rows="${o.rows || 5}" maxlength="${o.max}" placeholder="${esc(o.placeholder || '')}">${esc(v)}</textarea>`
        : o.type === 'select'
          ? `<select ${attrs}>${o.choices!.map(([k, t]: string[]) => `<option value="${esc(k)}"${v === k ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`
          : o.type === 'number'
            ? `<input ${attrs} type="number" min="${o.min}" max="${o.max}" step="1" value="${esc(v)}">`
            : `<input ${attrs} type="${o.input === 'datetime-local' ? 'datetime-local' : 'text'}" maxlength="${o.max}" value="${esc(v)}" placeholder="${esc(o.placeholder || '')}">`;
    return `<div class="field${o.type === 'longtext' ? ' hm-wide' : ''}"><label for="hg-${esc(o.key)}">${esc(o.label)}</label>${input}</div>`;
  }

  function html(g: Grid, sel: number, usual: boolean, on: readonly SF.RallyGameSystem[] = []): string {
    const b = g.boards[sel],
      choice = (cur: string, i: number) =>
        `<option value=""${cur ? '' : ' selected'}>(empty)</option>${C.available(g, i, on).map(c => `<option value="${esc(c.key)}"${c.key === cur ? ' selected' : ''}>${esc(c.label + (c.system && !on.includes(c.system) ? ' (off in this rally)' : ''))}</option>`).join('')}`, // prettier-ignore
      squares = Array.from({ length: C.MAXR * C.MAXC }, (_, k) => {
        const c = (k % C.MAXC) + 1,
          r = Math.floor(k / C.MAXC) + 1;
        return `<button type="button" class="lv-gp${c <= g.cols && r <= g.rows ? ' on' : ''}" data-hgrid="${c},${r}" aria-label="${T.plural(c, 'column')} by ${T.plural(r, 'row')}" aria-pressed="${c === g.cols && r === g.rows}"></button>`;
      }).join(''),
      map = C.cells(g)
        .map((x: SF.HomeGridCell) =>
          x.board
            ? `<div class="lv-gcell${x.index === sel ? ' sel' : ''}" style="${place(x.board)}"><select aria-label="Card in ${esc(C.where(x.board))}" data-hcell="${x.index}">${choice(C.cardOf(x.board), x.index!)}</select><button type="button" class="btn" data-hsel="${x.index}" aria-pressed="${x.index === sel}">Settings</button></div>`
            : `<div class="lv-gcell empty" style="grid-column:${x.c};grid-row:${x.r}"><select aria-label="Card in column ${x.c}, row ${x.r}" data-hadd="${x.c},${x.r}">${choice('', -1)}</select></div>`
        )
        .join('');
    let one = '<p class="muted">Pick a card for a cell to see its settings here.</p>';
    if (b) {
      const max = C.maxSpan(g, b),
        info = C.info(C.cardOf(b))!,
        span = (key: 'w' | 'h', label: string) =>
          `<div class="field"><label for="hg-${key}">${label}</label><select id="hg-${key}" data-hspan="${key}">${Array.from({ length: max[key] }, (_, i) => `<option value="${i + 1}"${b[key] === i + 1 ? ' selected' : ''}>${i + 1}</option>`).join('')}</select></div>`;
      one = `<fieldset class="lv-optset"><legend>Card ${sel + 1}: ${esc(info.label)} (${esc(C.where(b))})</legend><p class="hint2">${esc(info.note)}</p><div class="lv-optgrid">${span('w', 'Columns it covers')}${span('h', 'Rows it covers')}${info.options.map(o => field(b, o)).join('')}</div></fieldset>`;
    }
    return `<h3>Customize Home</h3><p class="hint2">Start the rally always runs across the top of Home. Pick the grid for the cards under it with the little squares, then choose a card for every cell. Until you change something, Home shows other cards on a rally night, on a night with nothing planned and at practice.</p>
      <div class="lv-gridtool"><div class="field"><span class="lbl" id="hg-gridlabel">Grid</span><div class="lv-gridpick" role="group" aria-labelledby="hg-gridlabel">${squares}</div><output id="hg-gridsize">${esc(C.sizeText(g))}</output></div>
      <div class="field"><span class="lbl">Card in every cell</span><div class="hm-fixedbar" aria-hidden="true">Start the rally <small>always across the top of Home</small></div><div class="lv-gridmap" style="grid-template-columns:repeat(${g.cols},minmax(0,1fr))">${map}</div></div></div>${one}
      <div class="row"><button type="button" class="btn" data-hdefault${usual ? ' disabled' : ''} title="Put the cards back the way Home was before you customized it">Back to the usual Home</button></div>`;
  }

  /** what a change of a control makes of the grid; null: it is not one of Customize. soft: typing, Home may wait with drawing the panel */
  function change(
    g: Grid,
    sel: number,
    t: { dataset: DOMStringMap; value: string; type: string; checked?: boolean }
  ): { grid: Grid; sel: number; soft?: boolean } | null {
    // prettier-ignore
    const d = t.dataset;
    if (d.hadd !== undefined) {
      const [c, r] = d.hadd.split(',').map(Number);
      if (!t.value) return { grid: g, sel };
      const next = C.add(g, c, r, t.value);
      return { grid: next, sel: Math.max(0, next.boards.findIndex((x: SF.HomeGridBoard) => x.c === c && x.r === r)) }; // prettier-ignore
    }
    if (d.hcell !== undefined) {
      const i = Number(d.hcell);
      return { grid: t.value ? C.setCard(g, i, t.value) : C.remove(g, i), sel: t.value ? i : 0 };
    }
    const b = g.boards[sel];
    if (!b) return null;
    if (d.hspan) return { grid: C.setSpan(g, sel, d.hspan === 'w' ? Number(t.value) : b.w, d.hspan === 'h' ? Number(t.value) : b.h), sel };
    if (d.hopt) return { grid: C.setOpt(g, sel, { [d.hopt]: t.type === 'checkbox' ? !!t.checked : t.value }), sel, soft: ['text', 'number', 'textarea', 'datetime-local'].includes(t.type) }; // prettier-ignore
    return null;
  }
  const resize = (g: Grid, square: string): Grid => {
    const [c, r] = square.split(',').map(Number);
    return C.resize(g, c, r);
  };

  const api = { html, change, resize, place };
  root.HomeCustomize = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var HomeCustomize: typeof HomeCustomizeLib;
