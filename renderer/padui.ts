// App Settings > Rally Director: the steps of a time penalty, the reasons and the notes, the keys of Hall Control, the pads of the Director page (what a
// choice means is in hall/hallchoices.ts and hall/hallkeys.ts), and phones and tablets.
let padKeyAsk = ''; // the action that waits for a new key

function renderPadSettings(box: any) {
  // any: the settings box (it keeps its own _goBound mark)
  const g = AdjustPad.byId('time')!; // (the seconds of a penalty: a button for each in Run review of Hall Control)
  box.innerHTML = `<section data-settings-group="values"><h3>Penalty steps</h3><p class="muted" style="max-width:70ch">Run review in Hall Control has a button for each of these, to add seconds to a stage time; the − and + beside them go one second at a time. What a jump start and a late car cost by themselves is in the rulebook.</p>
    <div class="field" style="max-width:520px"><label for="pad-time">Seconds of a penalty</label>
      <input id="pad-time" type="text" inputmode="decimal" autocomplete="off" data-padlist="time" value="${esc(AdjustPad.listText(AdjustPad.valuesOf(state.settings || {}, g.id)))}" aria-describedby="pad-time-hint">
      <span class="muted hint" id="pad-time-hint">Up to ${AdjustPad.MAXV} values, separated by commas. ${g.whole ? 'Whole numbers.' : 'Use a dot for decimals (a comma also works: 0,5).'} The standard is ${esc(AdjustPad.listText(g.defaults))}.</span></div>
    <div class="field" style="max-width:520px"><label for="pad-champ">Championship points</label>
      <input id="pad-champ" type="text" inputmode="decimal" autocomplete="off" data-padlist="champ" value="${esc(AdjustPad.listText(AdjustPad.valuesOf(state.settings || {}, 'champ')))}" aria-describedby="pad-champ-hint">
      <span class="muted hint" id="pad-champ-hint">The Director can give or take these in a round of a championship: in Results, and on the Director page when its button is on. The standard is ${esc(AdjustPad.listText(AdjustPad.byId('champ')!.defaults))}.</span></div>
    <div class="row"><button type="button" class="btn" id="pad-reset">All steps back to the standard values</button></div>
    </section>
    <section data-settings-group="reasons"><h3>Reasons</h3><p class="muted" style="max-width:70ch">Every correction needs a reason. These are offered as buttons; another one can always be typed. One on a line, at most 12. An empty field has the usual ones again.</p>
    <div class="pad-lists">${HallChoices.GROUPS.map(([id, t]) => `<div class="field"><label for="hr-${id}">${esc(t)}</label><textarea id="hr-${id}" rows="4" data-hall-reasons="${id}">${esc(HallChoices.reasons(state.settings, id).join('\n'))}</textarea></div>`).join('')}</div></section>
    <section data-settings-group="notes"><h3>Marshal notes</h3><p class="muted" style="max-width:70ch">The words a marshal can press for a note with a run. A word that is off stays on the notes that have it already.</p>
    <div class="pad-ticks">${HallChoices.NOTES.map(([k, t]) => `<label><input type="checkbox" data-hall-note="${k}"${HallChoices.notes(state.settings).some(n => n.kind === k) ? ' checked' : ''}> ${esc(t)}</label>`).join('')}</div>
    <div class="field" style="max-width:520px"><label for="hall-notes-own">Words of your own</label><textarea id="hall-notes-own" rows="4" data-hall-own-notes>${esc(HallChoices.lines(state.settings?.hallNotes?.own).join('\n'))}</textarea><span class="muted hint">One on a line, at most 12.</span></div></section>
    <section data-settings-group="keys"><h3>Keys of Hall Control</h3><p class="muted" style="max-width:70ch">Press a button here, then the new key: a letter, a digit, Space, Enter or Esc. Shift with the key of Call car chooses the car. Shift+Esc always stops the whole hall. The timing keys of the stages are on Timing Hardware › Keyboard backup.</p>
    <div class="pad-keys">${HallKeys.ACTIONS.map(([id, , t]) => `<div class="row"><span>${esc(t)}</span><button type="button" class="btn sm" data-hall-key="${id}" aria-label="Key of ${esc(t)}">${padKeyAsk === id ? 'Press a key…' : esc(HallKeys.keyOf(id, state.settings) || 'No key')}</button></div>`).join('')}</div>
    <div class="row"><button type="button" class="btn" id="hall-keys-reset">All keys back to the usual ones</button></div></section>
    <section data-settings-group="pads"><h3>Director page</h3><p class="muted" style="max-width:70ch">The buttons on the Director page of a phone or tablet. Hall Control on this computer always has them all.</p>
    <div class="pad-ticks">${HallChoices.PADS.map(([id, t]) => `<label><input type="checkbox" data-director-pad="${id}"${HallChoices.pads(state.settings).includes(id) ? ' checked' : ''}> ${esc(t)}</label>`).join('')}</div></section>${typeof netAccessHtml === 'function' ? netAccessHtml() : ''}`;
  if (typeof AppSettingsPage !== 'undefined') AppSettingsPage.enhance(box, 'director');
  // (2.4.0, Settings Hub) Phones and tablets: the password and pairing a phone (they were Director access under Connections)
  if (typeof bindNetAccess === 'function') bindNetAccess();
  if (box.addEventListener && !box._goBound) {
    box._goBound = true;
    box.addEventListener('click', (ev: MouseEvent & { target: Element }) => {
      const g = ev.target.closest && ev.target.closest('[data-settings-go]');
      if (!g) return;
      state.settingsSub = g.dataset.settingsGo;
      renderSettings();
    });
  }
  box.onchange = async (ev: Event & { target: Element }) => {
    if (await hallChoice(ev.target as HTMLElement)) return;
    const inp = ev.target && ev.target.closest ? ev.target.closest('[data-padlist]') : null;
    if (!inp) return;
    const of = AdjustPad.byId(inp.dataset.padlist)!,
      list = AdjustPad.clean(of.id, inp.value);
    inp.value = AdjustPad.listText(list); // (what is kept: sorted, without doubles and mistakes)
    state.settings = await api.setSettings({ [of.key]: list });
  };
  box.onclick = async (ev: MouseEvent & { target: Element }) => {
    const b = ev.target?.closest?.('button') as HTMLElement | null;
    if (b?.dataset.hallKey) {
      const id = b.dataset.hallKey;
      padKeyAsk = padKeyAsk === id ? '' : id;
      renderPadSettings(box);
      return void (box.querySelector(`[data-hall-key="${id}"]`) as HTMLElement | null)?.focus();
    }
    if (b?.id === 'hall-keys-reset') {
      padKeyAsk = '';
      state.settings = await api.setSettings({ hallKeys: {} });
      return renderPadSettings(box);
    }
    if (b?.id !== 'pad-reset') return;
    state.settings = await api.setSettings(Object.fromEntries([g, AdjustPad.byId('champ')!].map(x => [x.key, x.defaults.slice()])));
    renderPadSettings(box);
  };
}

// a choice for the desks that changed; false: it was something else
async function hallChoice(el: HTMLElement): Promise<boolean> {
  const d = el.dataset || {},
    list = (sel: string, on: boolean) =>
      [...el.closest('section,details')!.querySelectorAll(sel)].filter(x => (x as HTMLInputElement).checked === on) as HTMLElement[];
  if (d.hallReasons) {
    const group = d.hallReasons as SF.HallReasonGroup,
      lines = HallChoices.lines((el as HTMLTextAreaElement).value),
      own = { ...(state.settings?.hallReasons || {}) };
    // (the usual ones are not kept: a later version may have better ones)
    if (lines.length && lines.join('\n') !== HallChoices.REASONS[group].join('\n')) own[group] = lines;
    else delete own[group];
    state.settings = await api.setSettings({ hallReasons: own });
    (el as HTMLTextAreaElement).value = HallChoices.reasons(state.settings, group).join('\n');
  } else if (d.hallNote)
    state.settings = await api.setSettings({ hallNotes: { ...(state.settings?.hallNotes || {}), off: list('[data-hall-note]', false).map(x => x.dataset.hallNote!) } }); // prettier-ignore
  else if ('hallOwnNotes' in d) {
    const own = HallChoices.lines((el as HTMLTextAreaElement).value);
    state.settings = await api.setSettings({ hallNotes: { ...(state.settings?.hallNotes || {}), own } });
    (el as HTMLTextAreaElement).value = own.join('\n');
  } else if (d.directorPad)
    state.settings = await api.setSettings({ directorPads: list('[data-director-pad]', true).map(x => x.dataset.directorPad!) }); // prettier-ignore
  else return false;
  return true;
}
// the new key of an action: the next key that is pressed while the page waits for it
if (typeof window !== 'undefined' && window.addEventListener)
  window.addEventListener(
    'keydown',
    ev => {
      const box = document.getElementById?.('settingsbox'),
        id = padKeyAsk as SF.HallKeyId;
      if (!id || document.querySelector('dialog[open]') || ['Shift', 'Control', 'Alt', 'Meta', 'Tab'].includes(ev.key)) return;
      padKeyAsk = '';
      if (!box?.querySelector('[data-hall-key]')) return; // (the page was left)
      ev.preventDefault();
      ev.stopImmediatePropagation();
      const key = HallKeys.nameOf(ev),
        why = HallKeys.whyNot(key, id, state.settings, StageSources.stages());
      if (why) return void Dialog.alert(why, { title: 'Not this key' }).then(() => renderPadSettings(box));
      const own = { ...(state.settings?.hallKeys || {}), [id]: key };
      if (HallKeys.ACTIONS.find(x => x[0] === id)![1] === key) delete own[id];
      api.setSettings({ hallKeys: own }).then((s: SF.Settings) => {
        state.settings = s;
        renderPadSettings(box);
      });
    },
    true
  );
