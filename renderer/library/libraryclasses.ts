// The classes of the club (SlotForge Rally, Database › Classes, and the same page in Rally Setup): a card per class with its rules, and the class editor under
// the cards. A class is a few measured rules; the engine checks a car against them (RallyEvent.eligible), here they are only written down.
const LibraryClassesLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const Rec: typeof RallyRecordsLib = node ? require!('../rallyrecords.js') : root.RallyRecords;
  const L: typeof LibraryLookLib = node ? require!('./librarylook.js') : root.LibraryLook;
  const { esc, ico } = L;
  type Any = any; // any: a class record, read by its fields
  const app = () => (root.api || {}) as Any;
  const COLOURS = ['#c9a227', '#3fb0a8', '#5b8def', '#d0743c', '#a07ad8', '#8a9099'];
  const num = (v: unknown) => (v === '' || v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v));

  // ---- words ----
  function years(c: Any): string {
    const from = num(c.yearFrom),
      to = num(c.yearTo);
    return from !== null && to !== null ? (from === to ? `${from}` : `${from}–${to}`) : to !== null ? `before ${to + 1}` : from !== null ? `${from} and later` : 'any year'; // prettier-ignore
  }
  const rows = (c: Any, cars: number): [string, string][] => [
    ['First rallied', years(c)],
    ['Rear axle max', num(c.rearAxleMax) === null ? 'no limit' : `${num(c.rearAxleMax)} mm`],
    ['Magnets', c.magnets === 'no' ? 'none' : 'allowed'],
    ['Motor', c.motorType === 'inline' ? 'inline' : c.motorType === 'angled' ? 'inline or angled' : 'any'],
    ['Ready to run', c.rtrAllowed === 'no' ? 'not allowed' : 'allowed'],
    ['Cars', String(cars)]
  ];
  // the letters of the tile: 'C', '80', 'M'
  const letters = (name: unknown) => (/^\d+/.exec(String(name || ''))?.[0] || String(name || '?').trim()[0] || '?').slice(0, 2).toUpperCase(); // prettier-ignore

  // (its picture, else its own letters, else the ones of its name)
  const tile = (c: Any) => `<span class="lib-ct">${typeof c.badgePicture === 'string' && c.badgePicture.startsWith('data:image/') ? `<img src="${esc(c.badgePicture)}" alt="">` : esc(String(c.badge || '').trim() || letters(c.name))}</span>`; // prettier-ignore

  // ---- the editor ----
  type Span = 'before' | 'between' | 'from' | 'any';
  interface Edit {
    item: Any | null;
    draft: Any;
    span: Span;
    was: string;
    error: string;
  }
  let ed: Edit | null = null,
    host: HTMLElement | null = null,
    cars: Any[] = [],
    list: Any[] = [],
    again: () => unknown = () => {};
  const spanOf = (c: Any): Span => (num(c.yearFrom) !== null ? (num(c.yearTo) !== null ? 'between' : 'from') : num(c.yearTo) !== null ? 'before' : 'any'); // prettier-ignore
  function begin(item: Any | null, preset?: Any) {
    const draft = { name: '', badge: '', badgePicture: '', color: COLOURS.find(c => !list.some(x => x.color === c)) || COLOURS[5], icon: 'car', yearFrom: '', yearTo: '', rearAxleMax: '', magnets: '', motorType: '', rtrAllowed: '', ...(preset || {}), ...(item || {}) }; // prettier-ignore
    ed = { item, draft, span: spanOf(draft), was: JSON.stringify(draft), error: '' };
  }
  const dirty = () => !!ed && JSON.stringify(ed.draft) !== ed.was;
  const mayLeave = async (): Promise<boolean> => !dirty() || !!(await Dialog.confirm('Discard your unsaved changes to this class?', { ok: 'Discard changes', cancel: 'Keep editing', danger: true })); // prettier-ignore
  /** what stops it from being saved ('' when nothing does) */
  function problem(d: Any, others: readonly Any[], span: Span = spanOf(d)): string {
    const name = String(d.name || '').trim(),
      from = num(d.yearFrom),
      to = num(d.yearTo);
    if (!name) return 'Give the class a name.';
    if (others.some(c => String(c.name || '').trim().toLowerCase() === name.toLowerCase())) return `There is a class ${name} already.`; // prettier-ignore
    if ((span === 'between' && (from === null || to === null)) || (span === 'before' && to === null) || (span === 'from' && from === null)) return 'Fill in the year, or choose Any year.'; // prettier-ignore
    if (from !== null && to !== null && from > to) return 'The first year is after the last one.';
    return '';
  }
  const row = (t: string, s: string, c: string) => `<div class="ss-row"><span class="ss-t"><b>${t}</b>${s ? `<small>${s}</small>` : ''}</span><span class="ss-ctl">${c}</span></div>`; // prettier-ignore
  const year = (key: string, v: Any, label: string, add = 0) => `<input type="number" class="lib-in xs" data-f="${key}" data-add="${add}" min="1900" max="2100" step="1" value="${num(v) === null ? '' : num(v)! + add}" aria-label="${label}">`; // prettier-ignore
  function editor(): string {
    const { draft: d, item, span, error } = ed!;
    const span2 = { before: year('yearTo', d.yearTo, 'Before the year', 1), between: year('yearFrom', d.yearFrom, 'From the year') + '<span class="ss-unit">to</span>' + year('yearTo', d.yearTo, 'To the year'), from: year('yearFrom', d.yearFrom, 'From the year'), any: '' }[span]; // prettier-ignore
    const axle = num(d.rearAxleMax);
    return `<section class="lib-class ss-sheet" id="lib-class-ed" aria-label="${esc(d.name || 'New class')}"><header class="lib-classh">${L.badge({ name: d.name || 'New class', color: d.color, badge: d.badge, badgePicture: d.badgePicture })}<b>${item ? esc(d.name) + ' · eligibility' : 'New class'}</b><span class="lib-r"><button type="button" class="btn sm" data-do="cancel">Cancel</button><button type="button" class="btn sm primary" data-do="save">Save class</button></span></header>${error ? `<p class="lib-warn bad" role="alert">${ico('alert', 15)}<span>${esc(error)}</span></p>` : ''}
${row('Name', '', `<input type="text" class="lib-in" data-f="name" maxlength="40" value="${esc(d.name)}" aria-label="Name">`)}
${row('Badge colour', 'Used only on class badges.', `<span class="lib-sw" role="group" aria-label="Badge colour">${COLOURS.map(c => `<button type="button" style="--c:${c}" data-colour="${c}" class="${String(d.color).toLowerCase() === c ? 'on' : ''}" aria-label="${c}" aria-pressed="${String(d.color).toLowerCase() === c}"></button>`).join('')}<input type="color" data-f="color" value="${/^#[0-9a-f]{6}$/i.test(d.color) ? d.color : COLOURS[5]}" aria-label="Another colour"></span>`)}
${row('On the badge', 'In place of the dot: one to three letters, or a small picture. Empty: the dot.', `<input type="text" class="lib-in xs" data-f="badge" maxlength="3" value="${esc(d.badge || '')}" placeholder="${esc(letters(d.name))}" aria-label="Letters on the badge"${d.badgePicture ? ' disabled' : ''}><button type="button" class="btn sm" data-do="picture">${ico('layers', 14)}${d.badgePicture ? 'Another picture…' : 'Choose a picture…'}</button>${d.badgePicture ? '<button type="button" class="btn sm ghost" data-do="nopicture">Remove the picture</button>' : ''}`)}
${row('The car first rallied', '', L.seg('span', [['any', 'any year'], ['before', 'before'], ['between', 'from … to'], ['from', 'from']], span, 'The car first rallied') + span2)}
${row('Rear axle width', 'Over the outside of the rear tyres. Checked at scrutineering. Empty: no limit.', `<span class="ss-unit">max</span><span class="ss-step"><button type="button" class="ss-stepb" data-step="-0.5" aria-label="Less">−</button><input type="number" data-f="rearAxleMax" min="0" step="any" value="${axle ?? ''}" aria-label="Rear axle width, the most"><button type="button" class="ss-stepb" data-step="0.5" aria-label="More">+</button></span><span class="ss-unit">mm</span>`)}
${row('Magnets', '', L.seg('magnets', [['no', 'Not allowed'], ['', 'Allowed']], d.magnets === 'no' ? 'no' : '', 'Magnets'))}
${row('Motor', '', L.seg('motorType', [['inline', 'Inline only'], ['angled', 'Inline or angled'], ['', 'Any']], ['inline', 'angled'].includes(d.motorType) ? d.motorType : '', 'Motor'))}
${row('Ready-to-run cars', 'Allowed; they can also win the best ready-to-run award.', `<input type="checkbox" class="ss-switch" data-f="rtr"${d.rtrAllowed === 'no' ? '' : ' checked'} aria-label="Ready-to-run cars">`)}</section>`; // prettier-ignore
  }

  function html(): string {
    const card = (c: Any) => {
      const n = cars.filter(x => x.raceClass === c.id && !x.archived).length;
      return `<article class="lib-cc${ed?.item?.id === c.id ? ' on' : ''}" style="--cc:${L.classColour(c)}"><header>${tile(c)}<span><small class="lib-eye">Class</small><h3>${esc(c.name || 'Class')}</h3></span>${L.badge(c)}</header><dl>${rows(c, n).map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl><footer><button type="button" class="btn sm" data-edit="${esc(c.id)}">Edit</button><button type="button" class="btn sm" data-copy="${esc(c.id)}">Duplicate</button><button type="button" class="btn sm ghost icon lib-r" data-more="${esc(c.id)}" aria-label="More for ${esc(c.name)}" aria-haspopup="menu">${ico('more', 16)}</button></footer></article>`; // prettier-ignore
    };
    // (in Rally Setup every page has its own note on top)
    return `<div class="rh lib">${state.tab === 'database' ? L.note('layers', 'A class groups cars that may race each other, by era and by a few measured rules.', 'A car outside the rules of its class gets a warning when it is entered; the rulebook can make that a block. Each class has its own results and its own records.') : ''}
<div class="lib-row"><button type="button" class="btn${ed ? '' : ' primary'}" data-do="add">${ico('plus', 15)}Add class</button><button type="button" class="btn ghost" data-do="reset">Reset to the three eras</button></div>
${list.length ? `<div class="lib-ccs">${list.map(card).join('')}</div>` : L.empty('layers', 'No classes yet', 'Start with the three eras, or make your own.')}${ed ? editor() : ''}</div>`; // prettier-ignore
  }
  function draw() {
    if (!host || !host.isConnected) return;
    const on = document.activeElement as HTMLElement | null,
      f = on && host.contains(on) ? on.dataset : null,
      sel = f?.f ? `[data-f="${f.f}"]` : f?.seg ? `[data-seg="${f.seg}"][data-v="${CSS.escape(f.v || '')}"]` : f?.step ? `[data-step="${f.step}"]` : f?.colour ? `[data-colour="${f.colour}"]` : ''; // prettier-ignore
    host.innerHTML = html();
    if (sel) host.querySelector<HTMLElement>(sel)?.focus({ preventScroll: true });
  }
  const open = () => (draw(), host?.querySelector('#lib-class-ed')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  async function save() {
    const e = ed!,
      { id: _id, revision: _revision, ...d } = e.draft;
    e.error = problem(d, list.filter(c => c.id !== e.item?.id), e.span); // prettier-ignore
    if (e.error) return draw();
    try {
      const out = { ...d, name: String(d.name).trim() };
      await (e.item ? app().update('raceclasses', e.item.id, out) : app().add('raceclasses', out));
      ed = null;
      await root.RallyArt?.load();
      await again();
    } catch (x: unknown) {
      e.error = 'The class was not saved: ' + (x as Error).message;
      draw();
    }
  }
  // A badge is drawn at 16 pixels, on every row of every screen: its picture is kept at 96, whatever the quality of the other pictures is.
  async function choosePicture() {
    const file = await new Promise<File | null>(done => {
      const i = document.createElement('input');
      i.type = 'file';
      i.accept = 'image/*';
      i.onchange = () => done(i.files?.[0] || null);
      i.click();
    });
    if (!file || !ed) return;
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const w = img.naturalWidth || 96,
        h = img.naturalHeight || 96,
        k = Math.min(1, 96 / Math.max(w, h)),
        c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(w * k));
      c.height = Math.max(1, Math.round(h * k));
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      ed.draft.badgePicture = c.toDataURL('image/png');
      ed.error = '';
    } catch {
      ed.error = 'That file is not a picture.';
    } finally {
      URL.revokeObjectURL(url);
    }
    draw();
  }
  /** the three classes of a new database: added when they are gone, put back when they were changed; other classes stay */
  async function reset() {
    const seeds = Rec.defaultClasses() as Any[],
      find = (s: Any) => list.find(c => c.id === s.id) || list.find(c => String(c.name || '').trim().toLowerCase() === String(s.name).toLowerCase()); // prettier-ignore
    if (!(await Dialog.confirm(`Set ${seeds.map(s => s.name).join(', ')} back to the rules of a new database?\n\nTheir years and rear axle widths, no magnets, an inline motor (Modern: inline or angled), ready-to-run cars allowed. A car that does not fit any more gets a warning when it is entered. Your other classes stay as they are, and so do results and records.`, { title: 'Reset to the three eras', ok: 'Reset' }))) return; // prettier-ignore
    for (const s of seeds) {
      const { id: _id, ...d } = s,
        had = find(s),
        full = { magnets: '', motorType: '', rtrAllowed: '', ...d };
      await (had ? app().update('raceclasses', had.id, { ...full, custom: had.custom || {} }) : app().add('raceclasses', full));
    }
    ed = null;
    await again();
  }
  async function remove(c: Any) {
    const n = cars.filter(x => x.raceClass === c.id).length;
    if (!(await Dialog.confirm(`Delete ${c.name}?${n ? `\n\n${L.plural(n, 'car')} will have no class.` : ''}\n\nResults and records of this class stay. This can't be undone.`, { ok: 'Delete', danger: true }))) return; // prettier-ignore
    try {
      await app().remove('raceclasses', c.id);
    } catch (x: unknown) {
      return void Dialog.alert((x as Error).message.replace(/^Error invoking remote method '[^']*': (Error: )?/, ''));
    }
    if (ed?.item?.id === c.id) ed = null;
    await again();
  }
  async function click(ev: MouseEvent) {
    const b = (ev.target as HTMLElement).closest('button');
    if (!b || b.disabled) return;
    const x = b.dataset,
      of = (id: string) => list.find(c => c.id === id);
    if (ed && x.seg) {
      if (x.seg === 'span') {
        ed.span = x.v as Span;
        if (x.v !== 'between' && x.v !== 'from') ed.draft.yearFrom = '';
        if (x.v !== 'between' && x.v !== 'before') ed.draft.yearTo = '';
      } else ed.draft[x.seg] = x.v;
      return draw();
    }
    if (ed && x.colour) return ((ed.draft.color = x.colour), draw());
    if (ed && x.step) {
      ed.draft.rearAxleMax = Math.max(0, Math.round(((num(ed.draft.rearAxleMax) ?? 60) + Number(x.step)) * 10) / 10);
      return draw();
    }
    if (x.do === 'save') return save();
    if (ed && x.do === 'picture') return choosePicture();
    if (ed && x.do === 'nopicture') return ((ed.draft.badgePicture = ''), draw());
    if (x.do === 'reset') return (await mayLeave()) ? reset() : undefined;
    if (x.do === 'cancel') return (await mayLeave()) ? ((ed = null), draw()) : undefined;
    if (x.more) return garageMenu(b, [{ act: 'delete', label: 'Delete…', danger: true }], () => void remove(of(x.more!)));
    if (x.do !== 'add' && !x.edit && !x.copy) return;
    if (!(await mayLeave())) return;
    if (x.copy) begin(null, setupCopyData(of(x.copy), list));
    else begin(x.edit ? of(x.edit) : null);
    open();
  }
  function change(ev: Event) {
    const t = ev.target as HTMLInputElement,
      key = t.dataset?.f;
    if (!ed || !key) return;
    if (key === 'rtr') ed.draft.rtrAllowed = t.checked ? '' : 'no';
    else if (key === 'name' || key === 'color' || key === 'badge') ed.draft[key] = key === 'badge' ? t.value.trim() : t.value;
    else ed.draft[key] = t.value === '' ? '' : Number(t.value) - Number(t.dataset.add || 0);
    ed.error = '';
    draw();
  }
  function mount(box: HTMLElement, classes: Any[], allCars: Any[], redraw: () => unknown) {
    host = box;
    list = classes;
    cars = allCars;
    again = redraw;
    box.onclick = ev => void click(ev as MouseEvent);
    box.onchange = change;
    box.onkeydown = null;
    box.onsubmit = null;
    box.innerHTML = html();
  }
  const api = { years, rows, letters, problem, begin, mount, mayLeave, open: () => !!ed, close: () => void (ed = null) };
  root.LibraryClasses = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var LibraryClasses: typeof LibraryClassesLib;
