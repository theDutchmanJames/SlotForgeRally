function openForm(e: string, item?: any, preset?: any) {
  // any: a record of any kind, read by field key; any: the values a new record starts with, read by key
  // preset: values a new item starts with (Race Setups: Start from a kind)
  if ((e === 'tracks' || e === 'raceclasses') && typeof LibraryPages !== 'undefined' && LibraryPages.edit(e, item, preset)) return; // (a page of its own: renderer/library/)
  if (typeof RallySetup !== 'undefined' && RallySetup.edit(e, item)) return; // (rallies and rulebooks: the pages of Rally Setup)
  const s = state.schema[e];
  const fields = [
    ...s.fields.map((f: SF.DbField) => ({ ...f, id: f.key, custom: false })),
    ...(e === 'slotcars' ? [...CAR_STATS, CAR_TRACKS] : []),
    ...(state.custom[e] || []).map((f: SF.DbCustomField) => ({ ...f, custom: true }))
  ];
  // (1.1.0) a retired group (the old SlotForge Nano / Uno sketch's 'box') is not in the form at all: not drawn and not read on save, so the values a record
  // already has are kept as they are (the save keeps the keys the form does not have)
  const retired = new Set(
    (Array.isArray(s.groups) ? s.groups : []).filter((g: { retired?: boolean }) => g.retired).map((g: { id: string }) => g.id)
  );
  for (let i = fields.length - 1; i >= 0; i--) if (!fields[i].custom && retired.has(fields[i].group as string)) fields.splice(i, 1);
  // (2.4.0 review) a copy (Duplicate) brings its own extra fields: preset.custom when there is no item
  const customStart = (item ? item.custom : preset && preset.custom) || {};
  const val = (f: SF.DbFormField) =>
    f.custom
      ? customStart[f.id]
      : item
        ? e === 'slotcars' && f.key === 'lapsSinceService'
          ? CarStats.sinceOf(item)
          : e === 'slotcars' && f.key === 'lapsDriven'
            ? CarStats.lapsDriven(item)
            : e === 'slotcars' && f.key === 'servicesDone'
              ? CarStats.servicesOf(item)
              : e === 'tracks' && f.key === 'laneModifier'
                ? Speed.modifier(item)
                : e === 'tracks' && f.key === 'netTurns' && item.netTurns === undefined
                  ? f.default
                  : item[f.key]
        : preset && !f.custom && preset[f.key] !== undefined
          ? preset[f.key]
          : f.default;
  const imgs: Record<string, string> = {},
    frames: Record<string, SF.PictureFrame> = {},
    mainKey = s.image;
  let pieces = ((item && item.lengthPieces) || (!item && preset && preset.lengthPieces) || []).map(
    (p: { count: unknown; mm: unknown }) => ({
      count: p.count,
      mm: p.mm
    })
  );
  if (!pieces.length) pieces = [{ count: '', mm: 200 }];
  let gal = Array.isArray(item && item[s.gallery]) ? [...item[s.gallery]] : [],
    galSel: number | null = null;
  const memF = fields.find(f => f.type === 'members');
  let members = memF && item && Array.isArray(item[memF.key]) ? item[memF.key].filter(Boolean) : []; // (the drivers of a team, in order)
  fields
    .filter(f => f.type === 'image')
    .forEach(f => {
      imgs[f.id] = val(f) || '';
      if (!f.custom) frames[f.id] = Widgets.frameOf(item && item[f.key + 'Frame']);
    });
  const frameBlock = (f: SF.DbFormField) =>
    f.type === 'image' && !f.custom
      ? `<div class="field frame full" id="frame-${f.id}" data-frame="${f.id}">${frameInner(imgs[f.id], frames[f.id], '4 / 3', false)}</div>`
      : '';
  const redrawFrame = (key: string) => {
    byId('frame-' + key).innerHTML = frameInner(imgs[key], frames[key], '4 / 3', false);
    attachFrames(
      dlg,
      k => frames[k],
      (k, f) => {
        frames[k] = f;
      }
    );
  };
  const fieldOf = (k: string) => fields.find(f => !f.custom && f.key === k);
  const valueOf = (k: string) => {
    const g = fieldOf(k);
    const x: unknown = g ? val(g) : '';
    return x === undefined || x === null ? '' : x;
  };
  // (the fields of a rally record, such as the rules a stage has of its own or the setups of a car: rallyforms.ts keeps their values)
  let formDrawn = false;
  const rally =
    typeof RallyForms !== 'undefined' && fields.some(f => RallyForms.has(f.type))
      ? RallyForms.open({
          fields: fields as SF.RallyFormField[],
          value: f => val(f as SF.DbFormField),
          other: k => (formDrawn && byId('f-' + k) ? byId('f-' + k).value : valueOf(k)),
          refs: state.refs as Partial<SF.RallyFormRefs>,
          item
        })
      : null;
  const redrawRally = (ids: string[]) => {
    for (const f of rally ? rally.fields : [])
      if (ids.includes(f.id || f.key)) {
        const el = dlg.querySelector(`.rf[data-rf="${f.id}"]`);
        if (el) el.outerHTML = rally!.html(f);
      }
  };
  // a click or a change in one of them; true: it was one of ours
  const rallyAct = (t: HTMLElement | null | undefined, how: 'click' | 'change') => {
    const el = rally && t && typeof t.closest === 'function' ? t.closest<HTMLElement>(how === 'click' ? '[data-ra]' : '[data-rv]') : null,
      own = !!el && (how === 'click' ? el.dataset?.ra : el.dataset?.rv) !== undefined,
      boxEl = own ? el!.closest<HTMLElement>('[data-rf]') : null;
    if (!rally || !el || !boxEl) return false;
    const c = el as HTMLInputElement,
      again = rally.act(boxEl.dataset.rf!, how === 'click' ? el.dataset.ra! : el.dataset.rv!, how === 'click' ? null : c.type === 'checkbox' ? c.checked : c.value); // prettier-ignore
    if (!again) return false;
    const at = el.dataset.rv;
    redrawRally(again);
    sayDraw(); // (the header, the sentence and the side list follow)
    // (the control that was used was drawn again: the keyboard keeps its place)
    if (at !== undefined && again.includes(boxEl.dataset.rf!)) dlg.querySelector(`.rf[data-rf="${boxEl.dataset.rf}"] [data-rv="${CSS.escape(at)}"]`)?.focus(); // prettier-ignore
    return true;
  };
  const one = (f: SF.DbFormField) =>
    fieldHtml(f, val(f), {
      rally,
      pieces,
      members
    }) + frameBlock(f);
  // a schema with groups: the fields in collapsible sections with a coloured header, in the order of the groups (fields without a group of their own, such as your own fields, go last)
  const live = fields; // (a retired group's fields are already out of the form, above)
  const defs: Omit<SF.DbFormGroup, 'fields'>[] | null =
    Array.isArray(s.groups) && s.groups.length ? s.groups.filter((g: { retired?: boolean }) => !g.retired) : null;
  const groups: SF.DbFormGroup[] | null = defs
    ? [
        ...defs.map(g => ({ ...g, fields: live.filter(f => f.group === g.id) })),
        { id: '_more', title: 'More', note: '', fields: live.filter(f => !defs.some(g => g.id === f.group)) }
      ].filter(g => g.fields.length)
    : null;
  // The form has a rail, and its sections are made of the groups; see schema.js, rail
  const railDefs = groups && Array.isArray(s.rail) && s.rail.length ? s.rail : null;
  const sections: SF.DbFormSection[] | null = railDefs
    ? railDefs
        .map((r: any) => ({ ...r, groups: r.groups.map((id: string) => groups!.find(g => g.id === id)).filter(Boolean) })) // any: a section of the schema's rail, its groups by id (state.schema is not typed)
        .filter((r: SF.DbFormSection) => r.groups.length)
    : null;
  if (sections) {
    const left = groups!.filter(g => !sections.some(x => x.groups.includes(g)));
    if (left.length) sections.push({ id: '_more', title: 'More', ask: 'Other settings.', icon: 'sliders', optional: true, groups: left });
  } // (a setting that is in no section is not lost)
  const opened = (
    defs
      ? ((formOpen as Record<string, Set<string>>)[e] =
          (formOpen as Record<string, Set<string>>)[e] ||
          new Set((railDefs || defs).filter((g: { open?: boolean }) => g.open).map((g: { id: string }) => g.id)))
      : null
  ) as Set<string>; // (read only in a form whose schema has groups)
  const nameField = sections ? fieldOf('name') : null; // (in a form with a rail the name is in the header, not in the first section)
  // (2.4.0, SlotForgeRestyle.md "Track Sheet", "Driver Sheet", "Team Sheet") a track, a driver or a team: a sheet with a rail (sheets.js)
  const sheet = !!sections && typeof DbSheet !== 'undefined' && DbSheet.ENTITIES.includes(e);
  const sheetCtx = {
    ft: dUnit() === 'ft',
    country: (code: string) => ((typeof COUNTRIES !== 'undefined' ? COUNTRIES : []).find(c => c[0] === code) || [])[1] || '',
    className: (id: string) => {
      const c = id && (state.refs.raceclasses || []).find(x => x.id === id);
      return c ? titleOf('raceclasses', c) : '';
    },
    members: () => members
  };
  let sheetUpdate: ReturnType<typeof DbSheet.wire> | null = null;
  const tileName = e === 'slotcars' ? 'car' : ((SETUP_LOOK as Record<string, string[]>)[e] || [])[0] || 'layers';
  const frameWords = {
    navLabel: `The sections of this ${s.label.toLowerCase()}`,
    caption: e === 'slotcars' ? 'This car' : `This ${s.label.toLowerCase()}`,
    save: `Save ${s.label.toLowerCase()}`,
    ...(sheet ? { more: DbSheet.moreHtml(e, item) } : {})
  };
  if (sheet) sections.forEach(x => opened.add(x.id)); // (a sheet shows every section, one under the other, as the car's Build Sheet)
  let railCurrent = sections ? (sections.find(x => opened.has(x.id)) || sections[0]).id : ''; // (the section that the rail points at: the one that was opened last)
  const sectionBody = (x: SF.DbFormSection) =>
    x.groups.length === 1 && x.groups[0].id === x.id
      ? RailForm.grid(
          x.groups[0].fields
            .filter(f => f !== nameField)
            .map(one)
            .join(''),
          x.cols
        )
      : x.groups
          .map(g =>
            RailForm.sub(
              g.id,
              g.bare ? '' : g.title,
              g.bare ? '' : g.note,
              g.fields
                .filter(f => f !== nameField)
                .map(one)
                .join(''),
              x.cols
            )
          )
          .join('');
  dlg.innerHTML = sections
    ? RailForm.shell({
        eyebrow: `${item ? 'Edit' : 'New'} ${s.label.toLowerCase()}`,
        cls: (setupToneClass(e) + (sheet ? ` ts-sheet ts-${e}` : '')).trim(),
        icon: (n: string) => Icons.svg(n, { size: 20, stroke: 1.7 }),
        ...frameWords,
        tile: Icons.svg(tileName, { size: 26, stroke: 1.6 }),
        name: nameField ? one(nameField) : '',
        sections: sections.map(x => ({
          id: x.id,
          title: x.title,
          ask: x.ask,
          icon: x.icon,
          open: opened.has(x.id),
          optional: !!x.optional,
          live: !!x.live,
          body: sectionBody(x)
        }))
      })
    : `<form id="frm"${setupToneClass(e) ? ` class="${setupToneClass(e).trim()}"` : ''}><h3>${item ? 'Edit' : 'New'} ${esc(s.label.toLowerCase())}</h3>
    ${
      groups
        ? `<div class="formgrid grouped"><div class="fgtools"><button type="button" class="btn" data-fgall="1">Open all</button><button type="button" class="btn" data-fgall="0">Close all</button></div>${groups
            .map(
              g =>
                `<details class="fgroup" data-fg="${esc(g.id)}"${opened.has(g.id) ? ' open' : ''}><summary><strong>${esc(g.title)}</strong>${g.note ? ` <span class="muted">${esc(g.note)}</span>` : ''}</summary><div class="fgrid">${g.fields.map(one).join('')}</div></details>`
            )
            .join('')}</div>`
        : `<div class="formgrid">${fields.map(one).join('')}</div>`
    }
    <p class="error" id="err" role="alert"></p>
    <div class="row"><button class="btn primary" type="submit">Save</button><button class="btn" type="button" id="cancel">Cancel</button></div></form>`;
  formDrawn = true;
  const getValue = (k: string) => byId('f-' + k)?.value;
  // the pills and the sentence "In plain words" at the top of the form follow what is typed
  const formValues = () => {
    // what the form holds now, by setting
    const v: SF.SystemFormValues = {};
    fields.forEach(f => {
      if (f.custom) return;
      const el = byId('f-' + f.id);
      if (el) v[f.key] = el.dataset && el.dataset.du === 'ft' ? keptValue(f, el) : el.value;
    });
    return v;
  };
  // (2.4.0, "Build Sheet") a car in one line: its name, scale, number and gearing; ready to race once it has a name
  const carSheet = (v: SF.SystemFormValues) => {
    const t = titleOf(e, v),
      gear = typeof Garage !== 'undefined' ? Garage.gearing({ gearing: v.gearing }, v.scale as string) : null,
      pills = [v.scale, v.number ? '#' + v.number : '', gear ? gear.ratioText : '', v.availability || '']
        .filter(Boolean)
        .map(text => ({ text, tone: '' }));
    const say = t
      ? [
          { t: t, b: true },
          {
            t:
              [v.scale ? ', ' + v.scale : '', v.motor ? ', with a ' + v.motor : '', gear ? `, geared ${gear.ratioText}` : ''].join('') + '.'
          }
        ]
      : [{ t: 'Give the car a brand or a model, so it can be found on the grid.' }];
    return {
      pills,
      say,
      ready: t ? { ok: true, text: v.availability ? v.availability : 'Ready to race' } : { ok: false, text: 'Give it a name' },
      notes: {},
      strip: null
    };
  };
  const railDraw = (v: SF.SystemFormValues, notes: Parameters<typeof RailForm.live>[2]) => {
    if (!sections) return;
    const info: Record<string, ReturnType<typeof DbSheet.rail>[keyof ReturnType<typeof DbSheet.rail>]> = sheet
      ? DbSheet.rail(e, v, sheetCtx)
      : {};
    const visible: Record<string, boolean> = {};
    sections.forEach(x => {
      visible[x.id] = x.groups.some(g => g.fields.some(f => isShown(f, getValue)));
    });
    RailForm.sync(byId, info, visible, railCurrent);
    if (sheet && byId('rs-optional')) {
      // (a sheet: "Only if you need it" only when one of its rows is shown, a human driver has no Virtual Rival)
      let n = byId('rs-optional').nextElementSibling,
        any = false;
      for (; n && n.classList && n.classList.contains('rsri'); n = n.nextElementSibling) if (!n.hidden) any = true;
      byId('rs-optional').hidden = !any;
    }
    RailForm.live(byId, info, notes, (n: string) => Icons.svg(n, { size: 18, stroke: 1.8 })); // (1.73.0: the note under the settings of a section that has one)
  };
  // the header (the picture of the kind, the pills, Ready to race), the sentence "In plain words" and the rail follow what is typed and chosen
  const sayDraw = () => {
    const box = byId('rssay');
    if (!box) return;
    const v = formValues();
    const d = sheet ? DbSheet.describe(e, v, sheetCtx) : carSheet(v);
    const pills = byId('rspills'),
      ready = byId('rsready'),
      tile = byId('rstile');
    if (pills) pills.innerHTML = d.pills.map(p => `<span class="rspill${p.tone ? ' ' + p.tone : ''}">${esc(p.text)}</span>`).join('');
    if (ready) {
      ready.className = 'rsready' + (d.ready.ok ? ' ok' : '');
      ready.innerHTML = `${Icons.svg(d.ready.ok ? 'check' : 'penalty', { size: 15, stroke: 2 })}${esc(d.ready.text)}`;
    }
    if (tile)
      tile.innerHTML =
        e === 'slotcars' && typeof Garage !== 'undefined'
          ? Garage.carSvg(
              Garage.carColors(
                { id: item?.id || 'new', name: titleOf(e, v) },
                v.colour ? [v.colour] : (item && GarageLooks.of(item.id).colors) || []
              ),
              Garage.numberOf(v, titleOf(e, v)),
              'form'
            )
          : sheet
            ? e === 'tracks'
              ? DbSheet.trackSvg(v)
              : v[e === 'drivers' ? 'avatar' : 'picture']
                ? `<img class="ts-face" src="${esc(v[e === 'drivers' ? 'avatar' : 'picture'])}" alt="">`
                : e === 'drivers'
                  ? '<img class="ts-face ts-helmet" src="avatars/Lane1.png" alt="">'
                  : Icons.svg('users', { size: 30, stroke: 1.6 })
            : Icons.svg(tileName, { size: 26, stroke: 1.6 });
    if (tile) tile.classList.toggle('rscar', e === 'slotcars');
    if (tile) tile.classList.toggle('ts-tile', sheet);
    if (sheetUpdate) sheetUpdate(); // (the lanes, the lane strip, the sector boxes, the callsign follow the form)
    box.innerHTML = `<span class="rsic rssayic">${Icons.svg('say', { size: 20, stroke: 1.7 })}</span><div class="rssaytext"><span class="rseye">In plain words</span><p>${d.say.map((p: { t: string; b?: boolean }) => (p.b ? `<b>${esc(p.t)}</b>` : esc(p.t))).join('')}</p></div>`;
    railDraw(v, d.notes);
  };
  // the buttons, the switches and the cards show what the form holds (1.70.0: they are only a face for the settings, which are kept as before)
  const syncControls = () => {
    fields.forEach(f => {
      if (f.ui === 'switch' || f.ui === 'seg' || f.ui === 'cards') FormUI.sync(dlg, f, getValue(f.key));
    });
  };
  // a button was pressed: the setting takes its value, and everything that follows from it (what is shown, the words, the buttons) is drawn again
  const setValues = (out: Record<string, unknown>) => {
    let changed = false;
    Object.entries(out).forEach(([k, v]) => {
      const el = byId('f-' + k);
      if (el && el.value !== v) {
        el.value = v;
        changed = true;
      }
    });
    if (changed) refreshShown();
  };
  const refreshShown = () => {
    sayDraw();
    syncControls();
    fields.forEach(f => {
      const w = dlg.querySelector(`[data-key="${f.id}"]`);
      if (w) w.hidden = !isShown(f, getValue);
    });
    if (groups)
      groups.forEach(g => {
        const el = dlg.querySelector(`[data-fg="${g.id}"]`);
        if (el) el.hidden = !g.fields.some(f => isShown(f, getValue));
      }); // a group with nothing to show is not shown
    if (sections)
      sections.forEach(x => {
        const el = dlg.querySelector(`[data-fg="${x.id}"]`);
        if (el) el.hidden = !x.groups.some(g => g.fields.some(f => isShown(f, getValue)));
      }); // (1.71.0: nor is a section whose groups have nothing to show)
  };
  const drawGallery = () => {
    const box = byId('gal-box');
    if (!box) return;
    box.innerHTML =
      gal
        .map(
          (
            src,
            i
          ) => `<figure class="galitem${i === galSel ? ' sel' : ''}"><img class="galthumb" src="${esc(src)}" alt="Picture ${i + 1}" data-galview="${i}">
      <figcaption><button type="button" class="btn" data-galmain="${i}">Make main</button> <button type="button" class="btn danger" data-galdel="${i}">Remove</button></figcaption></figure>`
        )
        .join('') + (galSel !== null && gal[galSel] ? `<img class="galbig" src="${esc(gal[galSel])}" alt="Selected picture">` : '');
  };
  // (2.4.0 review) what the sheet holds, to tell whether something was changed since it opened
  let sheetStart: string | null = null;
  const sheetNow = () => JSON.stringify([formValues(), members, imgs, gal]);
  // (2.4.0) the controls of a sheet over its fields, and the lane boxes of a race setup
  if (sheet)
    sheetUpdate = DbSheet.wire(dlg, e, {
      ...sheetCtx,
      item,
      values: formValues,
      book: async () => LibraryBook.load(),
      act: async (act: string) => {
        if (!item) return;
        // (2.4.0 review) the More menu closes the form: what was typed and not saved is asked about first
        if (
          sheetStart !== null &&
          sheetNow() !== sheetStart &&
          !(await Dialog.confirm('This form has changes that are not saved. Close it without saving them?', {
            ok: 'Discard changes',
            cancel: 'Keep editing',
            danger: true
          }))
        )
          return;
        dlg.close();
        // (2.4.0 review) the whole record goes with it: the list is drawn again when the form closes, and could not look it up then
        if (manager && manager.e === e && typeof manager.act === 'function') return manager.act(act, item, item);
      }
    });
  drawGallery();
  refreshShown();
  if (sheet) sheetStart = sheetNow(); // (2.4.0 review)
  // the statistics of a slotcar (1.30.0): what the form says about the service interval, the button that starts the count again, and the mileage
  let serviceReset: false | string = false; // (false, or the time of the reset)
  const syncService = () => {
    const el = byId('svc-note');
    if (!el) return;
    const st = CarStats.status(
      { serviceInterval: (byId('f-serviceInterval') || {}).value },
      serviceReset ? 0 : item ? CarStats.sinceOf(item) : 0
    );
    el.textContent = CarStats.note(st) + (serviceReset ? ' The count starts again at 0 when you save.' : '');
    el.classList.toggle('due', st.due);
  };
  syncService();
  if (e === 'slotcars' && byId('f-_mileage')) {
    // the statistics that are worked out from the database (1.30.0 the mileage, 1.33.0 the others)
    const target = byId('f-_byTrack'),
      current = () => byId('f-_byTrack') === target;
    const fill = (d: CarFigures) => {
      if (!current()) return;
      const t = carStatTexts(d);
      CAR_STATS.forEach(f => {
        byId('f-' + f.key).value = (t as Record<string, string>)[f.key];
      });
      target.innerHTML = carTracksHtml(d);
      if (serviceReset) byId('f-_mileageSince').value = LapFacts.fmtDist(0, dUnit());
    }; // (after Reset the distance since the service starts again at 0)
    if (!item) fill(noCarStats());
    else {
      CAR_STATS.forEach(f => {
        byId('f-' + f.key).value = 'Calculating…';
      });
      loadCarStats(item)
        .then(fill)
        .catch(() => {
          if (!current()) return;
          CAR_STATS.forEach(f => {
            byId('f-' + f.key).value = '–';
          });
          target.textContent = '–';
        });
    }
  }
  if (groups)
    dlg.querySelectorAll('.fgroup').forEach((el: HTMLDetailsElement) => {
      el.ontoggle = () => {
        const g = el.dataset.fg!;
        if (el.open) {
          const fresh = !opened.has(g);
          opened.add(g);
          if (sections && fresh) {
            railCurrent = g;
            sayDraw();
          }
        } else opened.delete(g);
      };
    }); // remembered for the next time the form opens (1.71.0: the rail points at the section that was opened last)
  attachFrames(
    dlg,
    k => frames[k],
    (k, f) => {
      frames[k] = f;
    }
  );
  const onClick = (ev: SF.DomEventOn<HTMLElement, MouseEvent>) => {
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.id === 'cancel') dlg.close();
    const d = b.dataset || {};
    if (d.rail !== undefined && sections) {
      // a row of the rail: open that section and go to it (1.71.0)
      const el = dlg.querySelector(`[data-fg="${d.rail}"]`);
      if (!el) return;
      el.open = true;
      opened.add(d.rail);
      railCurrent = d.rail;
      sayDraw();
      const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' });
      const head = el.querySelector && el.querySelector('summary');
      if (head && typeof head.focus === 'function') head.focus({ preventScroll: true });
      return;
    }
    if (d.pick) {
      setValues({ [d.pick]: d.on !== undefined ? (getValue(d.pick) === d.on ? d.off : d.on) : d.val });
      return;
    } // (a button of a segmented choice or of cards, or a switch: 1.70.0)
    if (d.svcreset) {
      // the car was serviced: the count starts again at 0 (kept when the form is saved), and the day is today
      serviceReset ||= new Date().toISOString();
      byId('f-lapsSinceService').value = 0;
      byId('f-serviceDate').value = plainDate(serviceReset);
      byId('f-servicesDone').value = CarStats.servicesOf(item) + 1;
      byId('f-_mileageSince').value = LapFacts.fmtDist(0, dUnit());
      syncService();
      return;
    }
    if (d.fgall !== undefined && groups) {
      // open or close every group
      opened.clear();
      if (d.fgall === '1') groups.forEach(g => opened.add(g.id));
      dlg.querySelectorAll('.fgroup').forEach((el: HTMLDetailsElement) => {
        el.open = d.fgall === '1';
      });
      return;
    }
    if (memF && (d.memadd || d.memup !== undefined || d.memdown !== undefined || d.memdel !== undefined)) {
      // the drivers of a team: add, move, remove
      if (d.memadd) {
        const pick = byId('mem-pick').value;
        if (pick && !members.includes(pick)) members.push(pick);
      } else if (d.memdel !== undefined) members.splice(Number(d.memdel), 1);
      else {
        const i = Number(d.memup !== undefined ? d.memup : d.memdown),
          j = d.memup !== undefined ? i - 1 : i + 1;
        if (j >= 0 && j < members.length && i >= 0 && i < members.length) [members[i], members[j]] = [members[j], members[i]];
      }
      byId('mem-box').innerHTML = memRows(members, state.refs[memF.ref] || []);
      if (sheet) sayDraw(); // (2.4.0: the Team Sheet counts the drivers in its header and rail)
      return;
    }
    if (d.calcopen) {
      byId('calc').hidden = !byId('calc').hidden;
      return;
    }
    if (d.calcadd) {
      pieces.push({ count: '', mm: pieces.length ? pieces[pieces.length - 1].mm : 200 });
      byId('calc-rows').innerHTML = calcRows(pieces);
      byId('calc-total').textContent = Speed.lengthText(Speed.lengthFromPieces(pieces), dUnit());
      return;
    }
    if (d.calcdel !== undefined) {
      pieces.splice(Number(d.calcdel), 1);
      if (!pieces.length) pieces.push({ count: '', mm: 200 });
      byId('calc-rows').innerHTML = calcRows(pieces);
      byId('calc-total').textContent = Speed.lengthText(Speed.lengthFromPieces(pieces), dUnit());
      return;
    }
    if (d.calcuse) {
      const t = Speed.lengthFromPieces(pieces);
      if (t > 0) {
        const el = byId('f-length');
        el.value = Speed.lengthTyped(t, dUnit());
        if (dUnit() === 'ft' && el.dataset) {
          el.dataset.du = 'ft';
          el.dataset.shown = String(el.value);
          el.dataset.keep = String(t);
        }
      }
      return;
    }
    if (d.galview !== undefined) {
      galSel = galSel === Number(d.galview) ? null : Number(d.galview);
      drawGallery();
      return;
    }
    if (d.galdel !== undefined) {
      gal.splice(Number(d.galdel), 1);
      galSel = null;
      drawGallery();
      return;
    }
    if (d.galmain !== undefined) {
      // this picture becomes the main one; the old main picture goes into the gallery
      const i = Number(d.galmain),
        old = imgs[mainKey];
      imgs[mainKey] = gal[i];
      frames[mainKey] = Widgets.frameOf(null);
      if (old) gal[i] = old;
      else gal.splice(i, 1);
      galSel = null;
      const im = byId('f-' + mainKey + '-img');
      im.src = imgs[mainKey];
      im.hidden = false;
      redrawFrame(mainKey);
      drawGallery();
      return;
    }
    if (b.dataset.clear) {
      imgs[b.dataset.clear] = '';
      frames[b.dataset.clear] = Widgets.frameOf(null);
      byId('f-' + b.dataset.clear + '-img').hidden = true;
      byId('f-' + b.dataset.clear).value = '';
      redrawFrame(b.dataset.clear);
    }
  };
  let classSaving = false;
  dlg.onclick = async (ev: SF.DomEventOn<HTMLElement, MouseEvent>) => {
    if (rallyAct(ev.target, 'click')) return;
    const button = ev.target.closest('[data-class-create]');
    if (button?.dataset?.classCreate) {
      if (classSaving) return;
      const key = button.dataset.classCreate,
        input = byId('f-' + key + '-new'),
        label = input.value.trim();
      if (!label) {
        byId('err').textContent = 'Enter a Race Class name, such as GT3 or Prototype.';
        input.focus();
        return;
      }
      classSaving = true;
      button.disabled = true;
      try {
        const list = await api.list('raceclasses');
        let cls = list.find(
          c =>
            String(c.name || '')
              .trim()
              .toLocaleLowerCase() === label.toLocaleLowerCase()
        ); // (2.4.0 review: a class without a name)
        if (!cls) {
          cls = await api.add('raceclasses', { name: label, color: '#63b9db', icon: 'car' });
          list.push(cls);
        }
        state.refs.raceclasses = list;
        const select = byId('f-' + key);
        select.innerHTML =
          '<option value="">No class selected</option>' + list.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('');
        select.value = cls.id;
        input.value = '';
        onInput({ target: select });
        byId('err').textContent = '';
      } catch (x) {
        byId('err').textContent = 'Could not create the Race Class: ' + (x as Error).message;
      } finally {
        classSaving = false;
        button.disabled = false;
      }
      return;
    }
    onClick(ev);
    if (sections) sayDraw();
  };
  const onInput = (ev: { target: SF.DataInput }) => {
    const t = ev.target;
    if (t && t.id === 'f-serviceInterval') {
      syncService();
      return;
    }
    const c = t && t.classList && t.dataset && t.dataset.i !== undefined;
    if (!c) return;
    const p = pieces[Number(t.dataset.i)];
    if (!p) return;
    if (t.className.includes('calc-count')) p.count = t.value;
    else if (t.className.includes('calc-mm')) p.mm = dUnit() === 'ft' && t.value !== '' ? Speed.smallKept(t.value, 'ft') : t.value;
    byId('calc-total').textContent = Speed.lengthText(Speed.lengthFromPieces(pieces), dUnit());
  };
  dlg.oninput = (ev: { target: SF.DataInput }) => {
    onInput(ev);
    if (sections) sayDraw();
  };
  dlg.onchange = async (ev: { target: SF.DataInput }) => {
    const t = ev.target;
    if (rallyAct(t as unknown as HTMLElement, 'change')) return;
    refreshShown();
    if (rally) redrawRally(rally.fields.filter(f => ['rallyroles', 'rallysplits'].includes(f.type)).map(f => f.id || f.key)); // (they follow the other fields)
    if (t.dataset && t.dataset.gallery && t.files) {
      // more pictures for the gallery
      const room = GALLERY_MAX - gal.length;
      try {
        for (const file of [...t.files].slice(0, Math.max(0, room))) gal.push(await resizeImage(file, 1024));
        byId('err').textContent = t.files.length > room ? `Only ${GALLERY_MAX} extra pictures fit; the rest were skipped.` : '';
      } catch (x) {
        byId('err').textContent = (x as Error).message;
      }
      t.value = '';
      drawGallery();
      return;
    }
    if (t.type === 'file' && t.files![0]) {
      const key = t.id.slice(2);
      try {
        imgs[key] = await resizeImage(t.files![0], 512);
        frames[key] = Widgets.frameOf(null); // a new picture starts centred
        const im = byId(t.id + '-img');
        im.src = imgs[key];
        im.hidden = false;
        redrawFrame(key);
        byId('err').textContent = '';
      } catch (x) {
        byId('err').textContent = (x as Error).message;
      }
    }
    if (t.tagName === 'SELECT' && byId(t.id + '-flag')) byId(t.id + '-flag').innerHTML = flagHtml(t.value);
  };
  // (2.4.0 review) a copy keeps what is not a field of the form (the design of a track, for example); the form's own values go over it
  const presetExtra = () =>
    Object.fromEntries(
      Object.entries((!item && preset) || {}).filter(
        ([k]) => !['id', 'custom', 'lengthPieces'].includes(k) && !k.startsWith('_') && !fields.some(f => f.key === k)
      )
    );
  let saving = false;
  let makeLogo: ReturnType<typeof CarMakers.mount> | null = null; // (2026-12: the logo of the car make, below)
  // the car is saved, its make's logo not: say so (saving the car again could add it twice), the logo can be chosen again
  const logoFailed = (x: Error) =>
    void Dialog.alert(
      'The car is saved, but the logo of its make could not be saved: ' +
        (x && x.message ? x.message : x) +
        ' Open the car and upload it again.'
    );
  byId('frm').onsubmit = async (ev: SubmitEvent) => {
    ev.preventDefault();
    if (saving || classSaving) return;
    const built: any = {}, // any: the record being built from the form, a value per field key
      custom = { ...customStart };
    for (const f of fields) {
      if (f.automatic) {
        if (!item) built[f.key] = f.type === 'datetime' ? '' : 0;
        continue;
      }
      if (f.transient || f.type === 'carstat' || f.type === 'cartracks') continue; // (worked out or drawn for the form, not kept)
      if (rally && RallyForms.has(f.type)) {
        built[f.key] = rally.value(f as SF.RallyFormField);
        continue;
      }
      if (f.type === 'gallery') {
        built[f.key] = [...gal];
        continue;
      }
      if (f.type === 'members') {
        built[f.key] = members.filter((id: string) => (state.refs[f.ref] || []).some(x => x.id === id));
        continue;
      }
      const el = byId('f-' + f.id);
      let v;
      if (f.type === 'image') {
        v = imgs[f.id];
        if (!f.custom) built[f.key + 'Frame'] = v ? frames[f.id] : null;
      } else if (f.type === 'number' || f.type === 'tracklength')
        v = el.value === '' ? '' : el.dataset && el.dataset.du === 'ft' ? keptValue(f, el) : Number(el.value);
      else {
        v = el.dataset && el.dataset.du === 'ft' ? keptValue(f, el) : el.value.trim();
        if (f.uppercase) v = v.toUpperCase();
      }
      if (f.type === 'numberlist' && isShown(f, getValue)) {
        v = ListNum.tidy(v); // (a decimal comma is made a dot: 15,4 is 15.4 metres)
        if (!(f.optional && v === '') && !/^\s*\d+(\.\d+)?(\s*,\s*\d+(\.\d+)?)*\s*$/.test(v)) {
          // (an optional list may stay empty)
          byId('err').textContent = 'Please enter numbers separated by commas, for example 10, 8, 6.';
          return;
        }
      }
      if (f.type === 'tracklength') {
        // keep the pieces only while they still add up to the length
        const used = pieces
          .filter((p: { count: unknown; mm: unknown }) => Number(p.count) > 0 && Number(p.mm) > 0)
          .map((p: { count: unknown; mm: unknown }) => ({ count: Number(p.count), mm: Number(p.mm) }));
        built.lengthPieces = used.length && Speed.lengthFromPieces(used) === v ? used : [];
      }
      if (f.custom) custom[f.id] = v;
      else built[f.key] = v;
    }
    if (e === 'slotcars') {
      // the service interval is a whole number of laps (empty = none); Reset starts the count again today
      // Laps Driven (1.51.0) can be typed: a whole number from 0. It is only sent when it was changed (a race that is saved while the form is open keeps its laps), and an empty box leaves it as it is (a new car starts at 0).
      const typedLaps = built.lapsDriven;
      if (typedLaps !== '' && typedLaps !== undefined && !(Number.isInteger(typedLaps) && typedLaps >= 0)) {
        byId('err').textContent = 'Please enter Laps Driven as a whole number, 0 or more.';
        return;
      }
      if (item && (typedLaps === '' || typedLaps === undefined || typedLaps === CarStats.lapsDriven(item))) delete built.lapsDriven;
      else if (typedLaps === '' || typedLaps === undefined) built.lapsDriven = 0;
      if (built.serviceInterval !== '' && built.serviceInterval !== undefined)
        built.serviceInterval = Math.max(1, Math.floor(Number(built.serviceInterval)) || 1);
      if (serviceReset) {
        built.lapsSinceService = 0;
        built.serviceDate = serviceReset;
        built.servicesDone = CarStats.servicesOf(item) + 1;
      }
    }
    if (e === 'tracks' && built.laneModifier === 'measured') {
      // one length for every lane
      const list = String(built.laneLengths || '')
          .split(',')
          .map((x: string) => x.trim())
          .filter((x: string, i, a) => x !== '' || i < a.length - 1),
        n = Number(built.lanes);
      if (list.length !== n || list.some((x: string) => !(Number(x) > 0))) {
        byId('err').textContent =
          `Please enter the length of every lane: ${n} numbers above 0, separated by commas (you entered ${list.filter((x: string) => Number(x) > 0).length}).`;
        return;
      }
    }
    if (!s.title.some((k: string) => String(built[k] ?? '').length)) {
      byId('err').textContent =
        'Please fill in ' + s.title.map((k: string) => s.fields.find((f: SF.DbField) => f.key === k).label).join(' or ') + '.';
      return;
    }
    saving = true; // (a second click while the first is being written would add the row twice)
    try {
      await (item
        ? api.update(e as SF.Entity, item.id, { ...built, custom })
        : api.add(e as SF.Entity, { ...presetExtra(), ...built, custom }));
      if (e === 'slotcars' && makeLogo) await makeLogo.save(String(built.manufacturer ?? '')).catch((x: Error) => logoFailed(x)); // (2026-12: the logo of the car make)
      if (e === 'slotcars' && item && serviceReset && typeof GarageLooks !== 'undefined')
        await GarageLooks.log(item.id, { laps: CarStats.sinceOf(item) }).catch(() => {}); // (2.4.0: a line in the service log of the car)
      dlg.close();
    } catch (x) {
      byId('err').textContent = 'It could not be saved: ' + (x && (x as Error).message ? (x as Error).message : x);
    } finally {
      // (the form stays open: nothing is lost)
      saving = false;
    }
  };
  // (the rows of the sheet are made before the window is shown: moving a field that has the focus, in a window that is shown, draws it all again each time)
  if (sections && !sheet && typeof SystemSheet !== 'undefined') SystemSheet.enhance(byId('frm'));
  // (2026-12) the logo of the car make, after the Model: one for every car of the make (renderer/carmakers.ts)
  const modelBox = e === 'slotcars' && typeof CarMakers !== 'undefined' ? dlg.querySelector('.field[data-key="model"]') : null;
  if (modelBox) {
    const box = document.createElement('div');
    box.className = 'field full cm-box';
    box.dataset.cmBox = '';
    modelBox.after(box);
    const makeInput = () => byId('f-manufacturer') as HTMLInputElement | null;
    makeLogo = CarMakers.mount(
      box,
      () => (makeInput() ? makeInput()!.value : ''),
      (make: string) => CarMakers.countOf(make),
      () => {}
    );
    makeInput()?.addEventListener('input', () => makeLogo && makeLogo.draw());
  }
  // (it is already open when Edit was pressed in the view card)
  if (sections && typeof FormParts !== 'undefined') FormParts.show(dlg, dlg.querySelector('.rsmain'));
  else if (!dlg.open) dlg.showModal();
  if (groups) {
    const first = byId('f-' + fields[0].id);
    if (first && first.focus) first.focus();
  } // the first field, as before, not the Open all button above the groups
}

// The groups an extra field can be put in: the groups of the form, then More (the default, and where a field goes whose group is not known)
const groupChoices = (e: string, current?: string) => {
  const known = (state.schema[e].groups || []).some((g: SF.DbFormGroup) => g.id === current);
  return [...(state.schema[e].groups || []).map((g: SF.DbFormGroup) => [g.id, g.title]), ['', 'More']]
    .map(([id, title]) => `<option value="${esc(id)}"${id === (known ? current : '') ? ' selected' : ''}>${esc(title)}</option>`)
    .join('');
};

async function openExtra(e: string) {
  const s = state.schema[e];
  const list = await api.customFields(e);
  state.custom[e] = list;
  const grouped = (s.groups || []).length > 0;
  dlg.innerHTML =
    `<div${setupToneClass(e) ? ` class="${setupToneClass(e).trim()}"` : ''}><h3>Extra fields for ${esc(s.plural.toLowerCase())}</h3>
    <p class="muted">Extra fields are for your own information. They don't affect lap times or records.</p>` +
    (list.length
      ? `<ul class="xf">${list.map((f: SF.DbFormField) => `<li><span>${esc(f.label)} <span class="muted">(${(XTYPES as Record<string, string>)[f.type]})</span></span>${grouped ? `<select data-grp="${esc(f.id)}" aria-label="Group of ${esc(f.label)}" title="Where this field appears in the form">${groupChoices(e, f.group)}</select>` : ''}${f.shared ? '<span class="muted">Shared field</span>' : `<button class="btn danger" data-rm="${esc(f.id)}">Delete</button>`}</li>`).join('')}</ul>`
      : '<p class="muted">No extra fields yet.</p>') +
    `<div class="field"><label for="xl">New field name</label><input id="xl" type="text"></div>
     <div class="field"><label for="xt">Type</label><select id="xt">${Object.entries(XTYPES)
       .map(([k, v]) => `<option value="${k}">${v}</option>`)
       .join('')}</select></div>
     <div class="field" id="xow" hidden><label for="xo">Options (separate with commas)</label><input id="xo" type="text"></div>
     ${grouped ? `<div class="field"><label for="xg">Group in the form</label><select id="xg">${groupChoices(e, '')}</select><span class="muted hint">Where the field appears. You can change it later in the list above.</span></div>` : ''}
     <p class="error" id="err" role="alert"></p>
     <div class="row"><button class="btn primary" id="xadd">Add field</button><button class="btn" id="xclose">Close</button></div></div>`;
  dlg.onchange = async (ev: SF.DomEventOn<HTMLInputElement | HTMLSelectElement>) => {
    const t = ev.target;
    if (t.id === 'xt') byId('xow').hidden = t.value !== 'list';
    if (t.dataset && t.dataset.grp) {
      const f = list.find((x: SF.DbFormField) => x.id === t.dataset.grp);
      if (!f) return;
      const before = f.group || '';
      try {
        const saved = await api.setCustomFieldGroup(e, f.id, t.value);
        f.group = saved && typeof saved.group === 'string' ? saved.group : t.value;
      } catch (x) {
        t.value = before;
        byId('err').textContent = 'The group could not be changed: ' + (x as Error).message;
      }
    }
  };
  dlg.onclick = async (ev: SF.DomEventOn<HTMLElement, MouseEvent>) => {
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.id === 'xclose') return dlg.close();
    if (
      b.dataset.rm &&
      (await Dialog.confirm('Delete this extra field? Its values are removed from every item.', { ok: 'Delete the field', danger: true }))
    ) {
      await api.removeCustomField(e, b.dataset.rm);
      if (b.isConnected === false) return; // (the window was closed or changed while the question was open)
      return openExtra(e);
    }
    if (b.id === 'xadd') {
      const label = byId('xl').value.trim(),
        type = byId('xt').value;
      const options = byId('xo')
        .value.split(',')
        .map((x: string) => x.trim())
        .filter(Boolean);
      if (!label) return void (byId('err').textContent = 'Please enter a name for the field.');
      if (type === 'list' && !options.length) return void (byId('err').textContent = 'Please enter at least one option.');
      await api.addCustomField(e, { label, type, options: type === 'list' ? options : [], group: grouped ? byId('xg').value : '' });
      openExtra(e);
    }
  };
  if (!dlg.open) dlg.showModal();
}
