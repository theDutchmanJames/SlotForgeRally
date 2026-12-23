// (2.4.0, SlotForgeRestyle.md "Try It") beside the layouts: the live screens that show one (a chip in the editor, a line on the cards), the widgets
// with words they do not know, and Delete that says what changes. The sample rally on the canvas is in rallyeditor.ts.
const LayoutTry = (() => {
  const esc = (s: unknown) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]
    );
  const ico = (n: string, size = 14) => (typeof Icons !== 'undefined' && Icons.has(n) ? Icons.svg(n, { size, stroke: 1.8 }) : '');
  // ---- the widgets with words they do not know ----
  function warnHtml(ed: SF.LayoutEditing) {
    if (typeof LayoutCheck === 'undefined') return '';
    const sel = ed.sel || [],
      list = LayoutCheck.problems(ed.draft).filter(p => !sel.length || sel.includes(ed.draft.widgets[p.index]));
    if (!list.length) return '';
    const n = list.length;
    return `<b>⚠ ${sel.length ? 'This widget shows' : n === 1 ? '1 widget shows' : n + ' widgets show'} a word it does not know</b>${list
      .map(
        p =>
          `<p>${sel.length ? '' : `<button type="button" class="lt-pick" data-lt-pick="${p.index}">“${esc(p.title)}”</button>: `}${p.words
            .map(x => esc(LayoutCheck.advice(x, ed.draft.widgets[p.index].type)).replace(/\{(\w+)\}/g, '<code>{$1}</code>'))
            .join(' ')}</p>`
      )
      .join('')}`;
  }
  function refreshWarn(ed: SF.LayoutEditing, side: HTMLElement | null) {
    if (!side) return;
    let el = side.querySelector('#lt-warn');
    const html = warnHtml(ed) + RallyEditor.warnHtml(ed.draft, ed.sel || []);
    if (!html) return el && el.remove();
    if (!el) {
      el = document.createElement('div');
      el.id = 'lt-warn';
      el.className = 'lt-warn';
      el.setAttribute('role', 'status');
      el.onclick = (ev: SF.DomEventOn<HTMLElement, MouseEvent>) => {
        const b = ev.target.closest && ev.target.closest('[data-lt-pick]');
        if (b && ed.ltSelect) ed.ltSelect(Number(b.dataset.ltPick));
      };
      // (right under the stage choice, where it can be solved; without one at the end)
      const choice = side.querySelector('.rl-stage');
      if (choice) choice.after(el);
      else side.append(el);
    }
    if (el.innerHTML !== html) el.innerHTML = html;
  }
  const bad = (w: SF.Widget) => typeof LayoutCheck !== 'undefined' && LayoutCheck.unknownWords(w).length > 0;

  // ---- the live screens that show a layout ----
  const screens = () => (typeof LiveHost !== 'undefined' ? LiveHost.set().screens : []);
  const usedBy = (id: string) => LayoutCheck.usedBy(screens(), id, x => ScreenSet.label(x, LiveShow.nameOf));
  function usedLine(list: { id: string; name: string }[]) {
    if (!list.length) return '<span class="lt-none">Not on a live screen yet</span>';
    return `${ico('setup')}<b>On ${list.length} live ${list.length === 1 ? 'screen' : 'screens'}</b>${list
      .slice(0, 4)
      .map(u => `<span class="lt-pill">${esc(u.name)}</span>`)
      .join('')}${list.length > 4 ? `<span class="lt-pill">+${list.length - 4}</span>` : ''}`;
  }
  // the cards of the list: which screens show each layout
  function cards(box: HTMLElement, layouts: SF.LayoutListItem[]) {
    layouts.forEach(l => {
      const el = box.querySelector(`[data-lt-used="${typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(l.id) : l.id}"]`);
      if (el) el.innerHTML = usedLine(usedBy(l.id));
    });
  }

  // (2.4.0) the chart designs and picture sets: the layouts and leaderboard rows that use each, filled in under its card
  async function uses(box: HTMLElement | null) {
    if (!box || !box.querySelectorAll || typeof LayoutCheck === 'undefined') return;
    const els = [...box.querySelectorAll('[data-lt-uses]')];
    if (!els.length) return;
    const read = (e: SF.Entity) => Promise.resolve(api.list ? api.list(e) : []).catch(() => []);
    const lists = await Promise.all([read('layouts'), read('rowdesigns')]);
    els.forEach(el => {
      if (el.isConnected !== false) el.innerHTML = LayoutCheck.usesLine(LayoutCheck.layoutsUsing(el.dataset.ltUses, lists));
    });
  }
  // ---- Delete: the live screens that show it, and what they show instead -> { instead } or null ----
  function askDelete(l: SF.LayoutListItem) {
    const used = usedBy(l.id),
      others = used.length ? LiveShow.choices().filter(x => x.id !== l.id && x.id !== ScreenSet.HOME) : [];
    return new Promise<{ instead: string } | null>(resolve => {
      const d = document.createElement('dialog');
      d.className = 'appdlg lt-del';
      d.innerHTML = `<h3>Delete “${esc(l.name)}”?</h3><div class="appdlg-body">${
        used.length
          ? `<p>These live screens show it. Choose what they show instead.</p><ul class="lt-dellist">${used.map(u => `<li><b>${esc(u.name)}</b></li>`).join('')}</ul>
        <label class="lt-instead">They show instead<select data-lt-instead>${others.map(x => `<option value="${esc(x.id)}"${x.id === ScreenSet.HALL ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>`
          : '<p>No live screen shows it.</p>'
      }<p class="muted">This can't be undone.</p></div><div class="row appdlg-buttons"><button type="button" class="btn" data-lt-no>Cancel</button><button type="button" class="btn danger" data-lt-yes>Delete</button></div>`;
      document.body.append(d);
      const sel = d.querySelector('[data-lt-instead]') as HTMLSelectElement | null,
        no = d.querySelector('[data-lt-no]') as HTMLButtonElement;
      const done = (v: { instead: string } | null) => {
        d.close();
        d.remove();
        resolve(v);
      };
      d.addEventListener('cancel', ev => {
        ev.preventDefault();
        done(null);
      });
      no.onclick = () => done(null);
      (d.querySelector('[data-lt-yes]') as HTMLButtonElement).onclick = () => done({ instead: sel ? sel.value : '' });
      d.showModal();
      no.focus();
    });
  }
  // deletes the layout after asking; the live screens that show it are changed first -> true when it was deleted
  async function remove(l: SF.LayoutListItem) {
    const a = await askDelete(l);
    if (!a) return false;
    if (a.instead) await LiveHost.change(x => LayoutCheck.replaceIn(x.screens, l.id, a.instead));
    await api.remove('layouts', l.id);
    return true;
  }
  return {
    uses,
    warnHtml,
    refreshWarn,
    bad,
    usedLine,
    cards,
    askDelete,
    remove
  };
})();
if (typeof module !== 'undefined') module.exports = LayoutTry;
