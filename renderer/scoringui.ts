// App Settings › Scoring explained on the page (scoring.ts has the questions, the examples and the engine behind them): Try it, where nothing is saved,
// beside the rules it follows (the ones of the rally that is open in Hall Control, or the standard rulebook), then how each number is worked out.
const ScoringPage = (() => {
  let at = 'totals';
  const typed: Record<string, SF.ScoringValues> = {}, // per question
    changed: Record<string, Record<string, unknown>> = {}; // the rules changed in Try it, per question
  const settings = (): SF.Settings => state.settings || {};
  const ico = (n: string) => Icons.svg(n, { size: 18, stroke: 1.7 });

  // the rules the page explains, and whose they are
  function rules(): { cfg: SF.RallyCfg; name: string } {
    const open = typeof HallControl !== 'undefined' && HallControl.session() ? HallControl.scene() : null;
    if (open) return { cfg: open.cfg, name: open.event.name };
    const how = Speed.timesOf(settings());
    return { cfg: RallyRulebook.resolve(null, { 'timing.dp': how.dp, 'timing.display': how.display }).cfg, name: 'Standard rulebook' };
  }

  // a control of Try it: a value of the example (data-sx) or a rule (data-sx-rule)
  function control(attr: string, f: { kind: string; options?: readonly (readonly (string | number)[])[]; unit?: string }, value: unknown) {
    if (f.kind === 'tick') return `<input type="checkbox" class="ss-switch" ${attr}${value ? ' checked' : ''}>`;
    if (f.kind === 'pick')
      return `<select ${attr}>${f.options!.map(([k, t]) => `<option value="${esc(k)}"${String(k) === String(value) ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
    return `<span class="sx-in"><input type="text" inputmode="decimal" autocomplete="off" ${attr} value="${esc(value)}"${f.kind === 'place' ? ' placeholder="–"' : ''}>${f.unit || f.kind === 'time' ? `<i>${esc(f.unit || 's')}</i>` : ''}</span>`;
  }
  const label = (text: string, inner: string, cls = '') => `<label class="sx-f ${cls}"><span>${esc(text)}</span>${inner}</label>`;
  const EASY = ['enum', 'int', 'num', 'bool'];

  function html(): string {
    const t = Scoring.topic(at),
      r = rules(),
      v = Scoring.valuesOf(t, typed[t.id]),
      cfg = Scoring.cfgOf(r.cfg, changed[t.id]);
    const numbers = t.fields.filter(f => f.kind !== 'tick' && f.kind !== 'pick'),
      choices = t.fields.filter(f => f.kind === 'tick' || f.kind === 'pick'),
      tries = t.rules.map(p => RallyRulebook.field(p)!).filter(f => EASY.includes(f.type));
    if (t.id === 'ties' && !v.tie) v.tie = cfg.results.tieBreaks[0];
    const kind = (type: string) => ({ enum: 'pick', bool: 'tick' })[type] || 'num';
    return `<section class="sx" data-topic="${t.id}"><nav class="sx-topics" aria-label="Questions">${Scoring.TOPICS.map(
      x =>
        `<button type="button" data-sx-topic="${x.id}" data-icon="${esc(ico(x.icon))}" aria-pressed="${x.id === t.id}"><strong>${esc(x.title)}</strong><small>${esc(x.sub)}</small></button>`
    ).join('')}</nav>
    <header class="sx-hd"><div><h2>${esc(t.question)}</h2><p>${esc(t.line)}</p></div><button type="button" class="btn" data-sx-sheet title="Every question with its formulas on one page, to print for the wall">Save as a sheet…</button></header>
    <div class="sx-two"><section class="sx-try" aria-label="Try it"><div class="sx-h"><h3>Try it</h3><span class="sx-tag">Nothing is saved</span><button type="button" class="btn sm ghost" data-sx-reset>Start again</button></div>
      <div class="sx-b">${choices.length ? `<div class="sx-choices">${choices.map(f => label(f.label, control(`data-sx="${f.key}"`, f, v[f.key]), f.kind)).join('')}</div>` : ''}<div class="sx-fields" style="--n:${t.columns}">${numbers.map(f => label(f.label, control(`data-sx="${f.key}"`, f, v[f.key]))).join('')}</div>
      <div class="sx-out" aria-live="polite"></div></div></section>
    ${
      t.rules.length
        ? `<section class="sx-rules" aria-label="The rules"><div class="sx-h"><h3>The rules</h3><span class="sx-from">${esc(r.name)}</span></div><dl></dl>${
            tries.length
              ? `<div class="sx-if"><h4>What if the rule was…</h4>${tries.map(f => label(f.label, control(`data-sx-rule="${f.path}"`, { kind: kind(f.type), options: f.options, unit: f.unit }, RallyRulebook.get(cfg, f.path)), kind(f.type))).join('')}</div>`
              : ''
          }</section>`
        : ''
    }</div>
    <section class="sx-how" aria-label="How it is worked out"><div class="sx-h"><h3>How it is worked out</h3><span class="sx-from">with the numbers of Try it</span></div><div class="sx-cards">${t.formulas
      .map(
        f =>
          `<article><h4>${esc(f.title)}</h4><code>${esc(f.equation)}</code><p>${esc(f.text)}</p><p class="sx-live" data-sx-live="${f.key}"></p></article>`
      )
      .join('')}</div></section></section>`;
  }

  // the answers: the table, the rules and the lines under the formulas
  function answer(box: HTMLElement) {
    const r = rules(),
      w = Scoring.work(at, r.cfg, { values: typed[at], changed: changed[at], settings: settings() }),
      out = box.querySelector('.sx-out'),
      dl = box.querySelector('.sx-rules dl');
    const num = (s: string) => (/\d/.test(s) || s === '–' ? ' class="n"' : '');
    out.innerHTML = `<div class="sx-tw"><table><thead><tr>${w.table.head.map(x => `<th scope="col">${esc(x)}</th>`).join('')}</tr></thead><tbody>${w.table.rows
      .map(
        x =>
          `<tr${x.first ? ' class="first"' : ''}>${x.cells.map(c => (typeof c === 'string' ? `<td${num(c)}>${esc(c)}</td>` : `<td class="n"><s title="Dropped: it does not count">${esc(c.text)}</s></td>`)).join('')}</tr>`
      )
      .join('')}</tbody></table></div>`;
    if (dl)
      dl.innerHTML = Scoring.rulesOf(at, r.cfg, w.cfg)
        .map(x => `<div><dt>${esc(x.label)}</dt><dd>${esc(x.text)}${x.trying ? `<em>Try it: ${esc(x.trying)}</em>` : ''}</dd></div>`)
        .join('');
    box.querySelectorAll('[data-sx-live]').forEach((el: HTMLElement) => (el.textContent = w.live[el.dataset.sxLive!] || ''));
  }

  async function sheet(b: HTMLButtonElement) {
    const r = rules(),
      name = settings().appName || 'SlotForge Rally';
    b.disabled = true;
    try {
      await api.shareSave(Scoring.sheetHtml(r.cfg, { title: 'How the scoring works', rulebook: `${name} · ${r.name}`, settings: settings() }), 'How the scoring works.html', 'html'); // prettier-ignore
    } catch (e: unknown) {
      await Dialog.alert('The sheet could not be saved: ' + (e as Error).message);
    } finally {
      b.disabled = false;
    }
  }

  function render(box: HTMLElement) {
    box.innerHTML = html();
    answer(box);
    box.oninput = (ev: Event) => {
      const el = ev.target as HTMLInputElement,
        key = el.dataset?.sx,
        path = el.dataset?.sxRule,
        raw = el.type === 'checkbox' ? el.checked : el.value;
      if (key) {
        const v = Scoring.read(
          Scoring.topic(at).fields.find(f => f.key === key)!,
          raw
        );
        el.setAttribute('aria-invalid', String(v === null));
        if (v === null) return;
        (typed[at] ||= {})[key] = v;
      } else if (path) {
        const f = RallyRulebook.field(path)!,
          n = Number(String(raw).trim().replace(',', '.')),
          bad = (f.type === 'int' || f.type === 'num') && (String(raw).trim() === '' || !(n >= f.min! && n <= f.max!) || (f.type === 'int' && !Number.isInteger(n))); // prettier-ignore
        el.setAttribute('aria-invalid', String(bad));
        if (bad) return;
        (changed[at] ||= {})[path] = f.type === 'bool' ? raw : f.type === 'enum' ? f.options!.find(o => String(o[0]) === raw)![0] : n;
      } else return;
      answer(box);
    };
    box.onclick = (ev: MouseEvent) => {
      const b = (ev.target as HTMLElement).closest?.('button') as HTMLButtonElement | null;
      if (!b) return;
      if (b.dataset.sxTopic) at = b.dataset.sxTopic;
      else if ('sxReset' in b.dataset) {
        delete typed[at];
        delete changed[at];
      } else {
        if ('sxSheet' in b.dataset) void sheet(b);
        return;
      }
      render(box);
    };
  }
  return { render };
})();
