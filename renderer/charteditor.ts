// Separate saved chart designs; Layout Editor only places and links widgets. The previews draw the sample rally.
let chartEd: any = null, // any: the chart design being edited: { id, draft (read and written by field name), dirty, previewTheme, narrow }
  chartClasses: SF.RaceClass[] = [], // (the classes of the club, for "One class")
  chartListObserver: ResizeObserver | null = null; // (2.4.0 review: the ResizeObserver of the cards of the list)
async function renderChartEditor(box: HTMLElement) {
  manager = null;
  if (chartEd) return renderChartForm(box);
  const designs = await api.list('chartdesigns');
  chartClasses = await api.list('raceclasses');
  // (2.4.0) every design is a card with a small version of the chart, drawn from the sample rally (at 640 × 360 and scaled to the card)
  const valueOf = (d: ReturnType<typeof ChartWidgets.clean>) =>
    d.style === 'track'
      ? 'The car on its stage, by the splits'
      : d.style === 'position'
        ? 'Places in the standings'
        : ['box', 'hist', 'heat'].includes(d.style)
          ? 'Stage times'
          : ChartWidgets.METRICS.find(x => x[0] === d.metric)![1];
  box.innerHTML = `<div class="row"><button class="btn primary" id="chart-new"${designs.length ? '' : ' hidden'}>＋ New chart design</button></div>${
    designs.length
      ? `<div class="lgrid">${designs
          .map(r => {
            const d = ChartWidgets.clean(r);
            return `<div class="card lcard"><div class="lsketch lchart" data-chart-preview="${esc(r.id)}"></div><div class="lbody"><h3>${esc(d.name)}</h3><p class="muted">${esc(valueOf(d))}</p><div class="lmeta"><span>${esc(ChartWidgets.STYLES.find(x => x[0] === d.style)![1])}</span></div><div class="lt-usedline" data-lt-uses="${esc(r.id)}"></div></div><div class="lactions"><button class="btn" data-chart-edit="${esc(r.id)}">Edit</button><button class="btn" data-chart-copy="${esc(r.id)}">Duplicate</button><button class="btn danger" data-chart-delete="${esc(r.id)}">Delete</button></div></div>`;
          })
          .join('')}</div>`
      : typeof EmptyCard !== 'undefined'
        ? EmptyCard.html('charts', { proxy: 'chart-new' })
        : '<div class="lempty"><p class="muted">No chart designs yet.</p></div>'
  }<p id="chart-list-message" role="status"></p>`;
  if (typeof LayoutTry !== 'undefined') LayoutTry.uses(box).catch(() => {}); // (2.4.0: the layouts that use each design)
  // (2.4.0 review) one observer for all the cards of the list; the one of the list drawn before is let go (it held the old cards)
  chartListObserver?.disconnect();
  chartListObserver = null;
  const fits = new Map();
  if (typeof ResizeObserver !== 'undefined')
    chartListObserver = new ResizeObserver(entries => entries.forEach(e => fits.get(e.target)?.()));
  if (typeof document !== 'undefined' && box.querySelector)
    designs.forEach(r => {
      const el = box.querySelector(`[data-chart-preview="${typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(r.id) : r.id}"]`);
      if (!el) return;
      const d = ChartWidgets.clean(r);
      try {
        el.innerHTML = `<div class="lchart-stage">${ChartWidgets.sample(d, 640, 360)}</div>`;
        const stage = el.firstChild,
          fit = () => stage.isConnected && (stage.style.transform = `scale(${(el.clientWidth || 640) / 640})`);
        fit();
        if (chartListObserver) {
          fits.set(el, fit);
          chartListObserver.observe(el);
        }
      } catch {
        el.innerHTML = '<span class="muted">No preview</span>';
      }
    });
  box.onclick = async (ev: MouseEvent) => {
    const b = (ev.target as HTMLElement).closest('button');
    if (!b) return;
    try {
      if (b.id === 'chart-new') {
        chartEd = { id: null, draft: ChartWidgets.clean({ count: 8 }), dirty: true };
        return renderChartForm(box);
      }
      const r = designs.find(r => r.id === (b.dataset.chartEdit || b.dataset.chartCopy || b.dataset.chartDelete));
      if (!r) return;
      if (b.dataset.chartEdit) {
        chartEd = { id: r.id, draft: ChartWidgets.clean(r), dirty: false };
        return renderChartForm(box);
      }
      if (b.dataset.chartCopy) await api.add('chartdesigns', { ...ChartWidgets.clean(r), name: r.name + ' (copy)' });
      if (b.dataset.chartDelete) {
        if (
          !(await Dialog.confirm(`Delete chart "${r.name}"? Widgets using it will ask for another design. This cannot be undone.`, {
            ok: 'Delete',
            danger: true
          }))
        )
          return;
        await api.remove('chartdesigns', r.id);
        if (chartEd || box.isConnected === false) return; // (the list was left while the question was open)
      }
      return renderChartEditor(box);
    } catch (e: unknown) {
      box.querySelector('#chart-list-message').textContent = 'Could not save: ' + (e as Error).message;
    }
  };
}
function renderChartForm(box: HTMLElement) {
  box.onclick = null;
  const ed = chartEd,
    d = ed.draft;
  const options = (key: string, list: (string | number)[][]) =>
    list
      .map(
        ([v, label]: (string | number)[]) => `<option value="${v}"${String(d[key]) === String(v) ? ' selected' : ''}>${esc(label)}</option>`
      )
      .join('');
  const select = (key: string, label: string, list: (string | number)[][]) =>
    `<label class="field">${label}<select data-chart-field="${key}">${options(key, list)}</select></label>`;
  const number = (key: string, label: string, min: number, max: number, step = 1) =>
    `<label class="field">${label}<input type="number" data-chart-field="${key}" min="${min}" max="${max}" step="${step}" value="${d[key]}"></label>`;
  const toggle = (key: string, label: string) =>
    `<label class="chart-switch">${label}<input type="checkbox" data-chart-field="${key}"${d[key] ? ' checked' : ''}></label>`;
  const folder = (name: string, content: string, open = false) =>
    `<details${open ? ' open' : ''}><summary>${name}</summary><div class="chart-fields">${content}</div></details>`;
  // (2.4.0) the Pit Board on top: back to the charts, the name and the note, the saved state and Save; the kinds of chart as one quiet choice below
  box.innerHTML = `<div class="chart-editor">${pitBoard({
    back: 'Chart designs',
    backId: 'chart-back',
    eyebrow: ed.id ? 'Chart design' : 'New chart design',
    name: `<input type="text" class="pb-name" data-chart-field="name" maxlength="100" value="${esc(d.name)}" aria-label="Design name">`,
    note: `<input type="text" class="pb-note" data-chart-field="note" maxlength="500" value="${esc(d.note)}" placeholder="Click to add a note" aria-label="Note">`,
    msgId: 'chart-save-message',
    saveId: 'chart-save',
    save: 'Save chart',
    tools:
      pbGroup(
        'Kind',
        `<span class="seg chart-style-choices" role="group" aria-label="Kind of chart">${ChartWidgets.STYLES.map(
          ([v, label]) =>
            `<button type="button" class="btn${v === d.style ? ' on' : ''}" data-chart-style="${v}" aria-pressed="${v === d.style}">${label}</button>`
        ).join('')}</span>`
      ) +
      `<div class="pb-grp end"><label class="pb-tool pb-toggle" title="See how the chart looks in a narrow widget"><input type="checkbox" id="chart-narrow"${ed.narrow ? ' checked' : ''}>${pbIcon('screen')}<span>Narrow widget</span></label></div>`
  })}<div class="chart-editor-grid"><div><div class="chart-preview-head"><span id="chart-preview-description">The sample rally</span>${typeof WidgetThemes !== 'undefined' ? `<label>Widget theme<select id="chart-preview-theme">${WidgetThemes.THEMES.map(([k, t]) => `<option value="${esc(k)}"${k === (ed.previewTheme || '') ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>` : ''}</div><div class="chart-preview-frame"><div id="chart-preview" class="chart-preview${ed.narrow ? ' narrow' : ''}"></div></div><div class="chart-words"><b>IN PLAIN WORDS</b><p id="chart-words"></p></div></div><aside class="chart-settings">${folder(
    'Compare',
    `<div id="chart-metric">${select('metric', 'Value', ChartWidgets.METRICS)}</div>` +
      select('drivers', 'Which cars', ChartWidgets.CARS) +
      `<div id="chart-class">${select('classId', 'Class', [['', 'Choose a class'], ...chartClasses.map(c => [c.id, c.name || '(unnamed)']), ...(d.classId && !chartClasses.some(c => c.id === d.classId) ? [[d.classId, 'A class that is not there any more']] : [])])}<div id="chart-placein">${select('placeIn', 'Show the place', ChartWidgets.PLACE_IN)}</div></div>` + // prettier-ignore
      `<div id="chart-group">${select('group', 'Group', ChartWidgets.GROUPS)}</div>` +
      `<div id="chart-numbers"><label class="field">Car numbers, such as 3, 7, 12<input type="text" data-chart-field="numbers" maxlength="200" value="${esc(d.numbers)}"></label></div>` +
      `<div id="chart-count"><label class="field">How many<input type="number" data-chart-field="count" min="3" max="20" step="1" value="${d.count ?? 8}"></label><p class="muted">A chart shows as many of them as it can write readably, and says so when it is too small.</p></div>` +
      `<div id="chart-lanes" class="chart-lanes">${Array.from({ length: 8 }, (_, i) => `<label><input type="checkbox" data-chart-lane="${i}"${d.lanes.includes(i) ? ' checked' : ''}>Place ${i + 1}</label>`).join('')}</div><div id="chart-one">${select(
        'lane',
        'Place',
        Array.from({ length: 8 }, (_, i) => [i, 'Place ' + (i + 1)])
      )}</div><div id="chart-aggregate">${select('aggregate', 'Calculate using', [
        ['all', 'All stages so far'],
        ['rolling', 'The last stages']
      ])}<div id="chart-window">${number('window', 'How many stages', 2, 100)}</div></div>`,
    true
  )}${folder(
    'Style Settings',
    `<div id="chart-box-options">${select('whisker', 'Whiskers', [
      ['range', 'Fastest to slowest stage'],
      ['iqr', '1.5 × IQR · show outliers']
    ])}<p class="muted">The box holds the middle half of the stage times. The line is the median. Outliers count too.</p></div><div id="chart-hist-options">${select(
      'bin',
      'Width of a bar',
      [
        ['0.1', '0.10 seconds'],
        ['0.2', '0.20 seconds'],
        ['0.5', '0.50 seconds']
      ]
    )}${select('frequency', 'Bar height', [
      ['count', 'Number of stages'],
      ['percent', 'Percentage of the stages']
    ])}<p class="muted">All drivers share the same bars and scale. With a wide range of times the bars get wider.</p></div><div id="chart-heat-options">${toggle('labels', 'Show the times in the cells')}<p class="muted">Every time is compared with the best time of its stage: the darker, the slower. A narrow widget shows fewer stages.</p></div><div id="chart-position-options">${select(
      'places',
      'Show the places',
      [
        ['slot', 'After each slot'],
        ['stage', 'After each stage']
      ]
    )}<p class="muted">The place in the standings, with the first place at the top. A correction or a penalty changes the past places too. After each slot: also while the groups have run different stages; those lines are dashed. After each stage: only once every car has run it.</p></div><div id="chart-track-options">${select(
      'trackStage',
      'Stage',
      [
        ['all', 'All stages'],
        ['screen', 'The stage of the screen'],
        ...Array.from({ length: Math.max(12, Number(d.trackStage) || 0) }, (_, i) => [String(i + 1), 'Stage ' + (i + 1)])
      ]
    )}<div id="chart-track-empty">${toggle('empty', 'Also stages without a car')}</div>${select('drawing', 'Drawing', [
      ['road', 'A road'],
      ['line', 'A straight line']
    ])}<p class="muted">The app does not know the real shape of a stage. The road shows its kind: a sprint, a loop or a crossover. A small chart always draws lines.</p>${select(
      'pace',
      'Between two timing points',
      [
        ['median', 'At the middle pace of the runs before'],
        ['average', 'At the average pace of the runs before'],
        ['track', 'At the pace of the best run'],
        ['last', 'At the pace of the last run']
      ]
    )}${select('motion', 'Movement', [
      ['10', 'Smooth'],
      ['4', 'Calm (four steps a second)'],
      ['0', 'Only at the timing points']
    ])}${toggle('labels', 'Running time')}${toggle('legend', 'Line that explains the chart')}<p class="muted">The place is certain at every timing point. Before the first run on a stage the car waits at each of them.</p></div>`,
    true
  )}${folder(
    'History',
    select('history', 'Show', [
      ['10', 'Last 10 stages'],
      ['20', 'Last 20 stages'],
      ['50', 'Last 50 stages'],
      ['100', 'Last 100 stages'],
      ['all', 'The whole rally']
    ]) + '<p class="muted" id="chart-history-note"></p>',
    true
  )}${folder(
    'Reference',
    select('reference', 'Reference line', [
      ['none', d.style === 'delta' ? 'The best time of each stage' : 'None'],
      ['manual', 'A time of your own']
    ]) +
      `<div id="chart-manual">${number('manual', 'Your time (seconds)', 0.001, 3600, 0.001)}</div><p class="muted">A Delta Trend shows how far a time is from this line.</p>`
  )}${folder(
    'Appearance',
    toggle('legend', 'Driver legend') +
      `<div id="chart-lines">${toggle('excluded', 'Mark stages without a time')}${toggle('points', 'Point markers')}${toggle('patterns', 'Different line patterns')}${number('thickness', 'Line thickness (px)', 1, 5, 0.5)}</div>` +
      select('scale', 'Time axis', [
        ['auto', 'Automatic range'],
        ['fixed', 'Fixed range']
      ]) +
      `<div id="chart-limits" class="formgrid">${number('min', 'Minimum (seconds)', -3600, 3600, 0.1)}${number('max', 'Maximum (seconds)', -3600, 3600, 0.1)}</div><p class="muted">The colours follow the layout. Comparison bars always start at zero.</p>`
  )}</aside></div></div>`;
  const preview = box.querySelector('#chart-preview'),
    message = box.querySelector('#chart-save-message');
  const paint = () => {
    if (!preview.isConnected) return;
    preview.style.height = (({ hist: 660, box: 480, heat: 480, position: 480 } as Record<string, number>)[ed.draft.style] || 340) + 'px';
    // (2026-12) the look of a widget theme, as a placed chart has it: the preview is the widget (a preview only, nothing is saved)
    const theme = typeof WidgetThemes !== 'undefined' ? WidgetThemes.clean(ed.previewTheme) || '' : '';
    const cw = { type: 'racechart', options: {}, lane: null } as unknown as SF.Widget,
      TL = { widgetTheme: theme, laneColors: Widgets.LANES } as unknown as SF.WidgetLayout;
    preview.className =
      'chart-preview' + (ed.narrow ? ' narrow' : '') + (theme ? ' lw live chart-widget chart-themed' + WidgetThemes.classOf(cw, TL) : '');
    if (typeof WidgetThemes !== 'undefined') WidgetThemes.apply(preview, cw, TL);
    const frame = preview.closest('.chart-preview-frame') as HTMLElement | null;
    if (frame) frame.style.background = (theme && WidgetThemes.TOKENS[theme]?.page) || '';
    preview.innerHTML = ChartWidgets.sample(ed.draft, preview.clientWidth - 24, preview.clientHeight - 24); // prettier-ignore
  };
  const refresh = () => {
    const q = (id: string) => box.querySelector('#chart-' + id),
      style = ed.draft.style,
      bars = style === 'bars',
      extra = ['track', 'box', 'hist', 'position', 'heat'].includes(style);
    for (const k of ['box', 'hist', 'position', 'heat', 'track']) q(k + '-options').hidden = style !== k;
    q('metric').hidden = extra || (style === 'delta' && ed.draft.reference !== 'manual');
    q('box-options').closest('details').hidden = !extra;
    q('track-empty').hidden = ed.draft.trackStage !== 'all';
    for (const k of ['history', 'thickness']) box.querySelector(`[data-chart-field="${k}"]`).closest('details').hidden = style === 'track';
    for (const k of ['points', 'patterns']) box.querySelector(`[data-chart-field="${k}"]`).closest('label').hidden = extra;
    box.querySelector('[data-chart-field="excluded"]').closest('label').hidden = !['trend', 'delta'].includes(style);
    box.querySelector('[data-chart-field="reference"]').closest('details').hidden = extra;
    const which = ed.draft.drivers;
    q('class').hidden = which !== 'class';
    q('placein').hidden = style !== 'position';
    q('group').hidden = which !== 'group';
    q('numbers').hidden = which !== 'hand';
    q('count').hidden = !ChartWidgets.counted(which) || style === 'track';
    q('lanes').hidden = ed.draft.drivers !== 'selected' || style === 'track';
    // (Live Track is about the cars on the stages: a place in the standings is no choice there)
    for (const o of box.querySelectorAll('[data-chart-field="drivers"] option')) {
      o.hidden = style === 'track' && ['selected', 'one', 'stage'].includes(o.value);
      if (o.value === 'all') o.textContent = style === 'track' ? 'Every car' : ChartWidgets.CARS[0][1];
    }
    q('one').hidden = ed.draft.drivers !== 'one' || style === 'track';
    q('aggregate').hidden = extra || !['average', 'median'].includes(ed.draft.metric);
    q('window').hidden = ed.draft.aggregate !== 'rolling';
    q('manual').hidden = ed.draft.reference !== 'manual';
    q('limits').hidden = extra || bars || ed.draft.scale !== 'fixed';
    q('lines').hidden = bars || (extra && style !== 'position');
    box.querySelector('[data-chart-field="history"]').disabled = bars;
    box.querySelector('[data-chart-field="scale"]').closest('label').hidden = extra;
    box.querySelector('[data-chart-field="scale"]').disabled = bars || extra;
    const ref = box.querySelector('[data-chart-field="reference"]');
    // (a target, a record or a personal best of a track is no line in a rally)
    ref.value = ed.draft.reference === 'manual' ? 'manual' : 'none';
    const slots = style === 'position' && ed.draft.places !== 'stage';
    q('history-note').textContent = bars
      ? 'Each bar is the latest value. Average and median use the stages you choose above.'
      : slots
        ? 'Here the number counts slots.'
        : 'The stages stand in the order of the rally.';
    const who =
        ed.draft.drivers === 'one'
          ? `the car on place ${Number(ed.draft.lane) + 1}`
          : ed.draft.drivers === 'selected'
            ? 'the cars on the chosen places'
            : which === 'class'
              ? `the first ${ed.draft.count ?? 8} cars of ${chartClasses.find(c => c.id === ed.draft.classId)?.name || 'one class'}`
              : which === 'group'
                ? `the first ${ed.draft.count ?? 8} cars of group ${ed.draft.group}`
                : which === 'stage'
                  ? 'the cars on a stage now'
                  : which === 'hand'
                    ? 'the cars you picked'
                    : `the first ${ed.draft.count ?? 8} cars of the standings`,
      what: Record<string, string> = {
        box: 'how far apart the stage times are',
        hist: 'how often each stage time came',
        heat: 'the time on every stage against the best time there',
        position: `the place in ${which === 'class' && ed.draft.placeIn === 'class' ? 'the class' : 'the standings'} after each ${slots ? 'slot' : 'stage'}`
      };
    q('words').textContent =
      style === 'track'
        ? `Shows where the car is on ${ed.draft.trackStage === 'all' ? 'every stage' : ed.draft.trackStage === 'screen' ? 'the stage of the screen' : 'stage ' + ed.draft.trackStage}. It is certain at every timing point, and an estimate in between. A chart never changes a result.`
        : `For ${who}: ${what[style] || (style === 'delta' && ed.draft.reference !== 'manual' ? 'the gap to the best time of each stage' : ChartWidgets.METRICS.find(x => x[0] === ed.draft.metric)![1].replace(/^./, c => c.toLowerCase()))}. A chart never changes a result.`;
    paint();
  };
  box.oninput = (ev: Event) => {
    const t = ev.target as SF.FormControl,
      k = t.dataset.chartField;
    if (t.id === 'chart-preview-theme') {
      ed.previewTheme = t.value;
      paint();
      return;
    }
    if (t.id === 'chart-narrow') {
      ed.narrow = (t as HTMLInputElement).checked;
      preview.classList.toggle('narrow', ed.narrow);
      paint();
      return;
    }
    if (t.dataset.chartLane !== undefined) {
      const i = +t.dataset.chartLane;
      ed.draft.lanes = (t as HTMLInputElement).checked
        ? [...new Set([...ed.draft.lanes, i])]
        : ed.draft.lanes.filter((n: number) => n !== i);
    } else if (k)
      ed.draft[k] =
        t.type === 'checkbox' ? (t as HTMLInputElement).checked : t.type === 'number' || k === 'lane' ? Number(t.value) : t.value;
    else return;
    // (a design from before "How many" keeps its look until its cars are chosen again)
    if (k === 'drivers' && ed.draft.count === null && !['selected', 'one'].includes(t.value)) ed.draft.count = 8;
    ed.dirty = true;
    message.textContent = 'Unsaved changes';
    refresh();
  };
  box.onclick = (ev: MouseEvent) => {
    const b = (ev.target as HTMLElement).closest('[data-chart-style]');
    if (!b) return;
    ed.draft.style = b.dataset.chartStyle;
    if (ed.draft.style === 'delta' && ed.draft.reference === 'none') ed.draft.reference = 'track'; // (clean() keeps no 'none' for a Delta Trend; in a rally it is the stage best)
    if (ed.draft.style === 'delta') {
      ed.draft.min = -1;
      ed.draft.max = 1;
    } else {
      ed.draft.min = 9;
      ed.draft.max = 12;
    }
    ed.dirty = true;
    renderChartForm(box);
  };
  pbWatch(box, () => ed.dirty);
  box.querySelector('#chart-back').onclick = async () => {
    if (
      ed.dirty &&
      !(await Dialog.confirm('Discard unsaved changes to this chart?', { ok: 'Discard changes', cancel: 'Keep editing', danger: true }))
    )
      return;
    if (chartEd !== ed) return; // (the chart was left while the question was open)
    if (ed.observer) ed.observer.disconnect();
    chartEd = null;
    box.oninput = null;
    renderChartEditor(box);
  };
  box.querySelector('#chart-save').onclick = async () => {
    if (!ed.draft.name.trim()) {
      message.textContent = 'Enter a design name.';
      return;
    }
    const invalid = [...box.querySelectorAll('input[type="number"]')].find(
      input => input.getClientRects().length && !input.checkValidity()
    );
    if (invalid) {
      invalid.reportValidity();
      message.textContent = 'Check the highlighted number before saving.';
      return;
    }
    if (['trend', 'delta'].includes(ed.draft.style) && ed.draft.scale === 'fixed' && !(ed.draft.max > ed.draft.min)) {
      message.textContent = 'Maximum must be greater than minimum.';
      return;
    }
    const data = ChartWidgets.clean(ed.draft),
      token = JSON.stringify(ed.draft),
      button = box.querySelector('#chart-save');
    button.disabled = true;
    try {
      if (ed.id) await api.update('chartdesigns', ed.id, data);
      else ed.id = (await api.add('chartdesigns', data)).id;
      ed.dirty = JSON.stringify(ed.draft) !== token;
      message.textContent = ed.dirty ? 'New changes still need saving.' : 'Saved. Every widget using this design is updated.';
    } catch (e: unknown) {
      message.textContent = 'Could not save: ' + (e as Error).message;
    } finally {
      button.disabled = false;
    }
  };
  refresh();
  // Observe size only; defer writes to avoid resize loops in embedded previews.
  if (ed.observer) ed.observer.disconnect();
  let pending = false,
    last = '';
  ed.observer = new ResizeObserver(() => {
    const size = preview.clientWidth + ':' + preview.clientHeight;
    if (size === last || pending) return;
    last = size;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      paint();
    });
  });
  ed.observer.observe(preview);
}
