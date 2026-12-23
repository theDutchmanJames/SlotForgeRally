// App Settings > Rally Director: the steps of a time penalty in Run review, phones and tablets.

function renderPadSettings(box: any) {
  // any: the settings box (it keeps its own _goBound mark)
  const g = AdjustPad.byId('time')!; // (the seconds of a penalty: a button for each in Run review of Hall Control)
  box.innerHTML = `<section data-settings-group="values"><h3>Penalty steps</h3><p class="muted" style="max-width:70ch">Run review in Hall Control has a button for each of these, to add seconds to a stage time; the − and + beside them go one second at a time. What a jump start and a late car cost by themselves is in the rulebook.</p>
    <div class="field" style="max-width:520px"><label for="pad-time">Seconds of a penalty</label>
      <input id="pad-time" type="text" inputmode="decimal" autocomplete="off" data-padlist="time" value="${esc(AdjustPad.listText(AdjustPad.valuesOf(state.settings || {}, g.id)))}" aria-describedby="pad-time-hint">
      <span class="muted hint" id="pad-time-hint">Up to ${AdjustPad.MAXV} values, separated by commas. ${g.whole ? 'Whole numbers.' : 'Use a dot for decimals (a comma also works: 0,5).'} The standard is ${esc(AdjustPad.listText(g.defaults))}.</span></div>
    <div class="row"><button type="button" class="btn" id="pad-reset">All steps back to the standard values</button></div>
    </section>${typeof netAccessHtml === 'function' ? netAccessHtml() : ''}`;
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
    const inp = ev.target && ev.target.closest ? ev.target.closest('[data-padlist]') : null;
    if (!inp) return;
    const list = AdjustPad.clean(g.id, inp.value);
    inp.value = AdjustPad.listText(list); // (what is kept: sorted, without doubles and mistakes)
    state.settings = await api.setSettings({ [g.key]: list });
  };
  box.onclick = async (ev: MouseEvent & { target: Element }) => {
    if (!ev.target?.closest?.('#pad-reset')) return;
    state.settings = await api.setSettings({ [g.key]: g.defaults.slice() });
    renderPadSettings(box);
  };
}
