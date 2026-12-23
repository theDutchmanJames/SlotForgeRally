// What a widget shows in the editors: the sample rally (RallySample), drawn by the same code as on a screen. An old lap-race layout gets the sample race
// (lapsample.ts), and no race is made before one is asked for.
const WidgetPreviewLib = (function (root: any) {
  // any: the page's global object (window, or globalThis in Node): the engine and the other modules are read from it and WidgetPreview is set on it
  const dep = (file: string, name: string) => (typeof module !== 'undefined' ? require!('./' + file + '.js') : root[name]);
  const TYPES = new Set(
    dep('widgets', 'Widgets')
      .REGISTRY.filter((d: SF.WidgetKind) => !d.button)
      .map((d: SF.WidgetKind) => d.type)
  );
  const laneColorsOf = (layout: Partial<SF.WidgetLayout>) => (lane: number) => {
    const lc = layout.laneColors?.[lane] || {};
    return { bg: lc.bg || '', color: lc.text || '' };
  };
  function state(w: any = {}, options: SF.PreviewOptions = {}) {
    // any: a widget, or a preview's copy of one with its preview context and scenario (read as they are)
    const assets = w.previewContext || {},
      flag = w.previewState; // (optional transient state belongs to the preview host, never to saved options)
    // A rally: the sample rally, at the moment and stage the editor asks for
    if (root.RallyAdapt?.registered() && assets.rallyState !== null) {
      const layout = options.layout || assets.layout || w.previewLayout || { widgets: [] };
      return {
        phase: 'running',
        ...assets,
        ...options,
        preview: true,
        layout,
        now: options.offset || 0,
        carByLane: () => null,
        laneColorsOf: laneColorsOf(layout),
        ...(assets.rallyState || root.RallyWidgets.sampleState()),
        commands: true
      };
    }
    // Without a rally (rallyState: null): the sample race. (2.4.0) A race that moves (play) comes in ready, through the options or the preview context
    const race = dep('lapsample', 'LapSample'),
      base = options.play || assets.play || race.race(race.pick(w.type, options.scenario || w.previewScenario)),
      layout = options.layout || assets.layout || w.previewLayout || base.layout;
    const S = {
      ...base,
      ...assets,
      ...options,
      preview: true,
      layout,
      now: base.now + (options.offset || 0),
      laneColorsOf: laneColorsOf(layout)
    };
    // A layout preview of a chosen track shows its own number of lanes
    if (
      w.type === 'racechart' &&
      assets.chartPreviewTrack &&
      (S.chartDesigns || []).find((d: SF.ChartDesign) => d.id === w.opt?.chartDesign)?.style === 'track'
    ) {
      S.track = assets.chartPreviewTrack;
      S.eng = { ...S.eng, cars: S.eng.cars.filter((c: SF.Car) => c.lane < Number(S.track.lanes)), rivals: [] };
    }
    if (w.type === 'nextheat') S.phase = 'between';
    return flag
      ? {
          ...S,
          phase: flag === 'red' ? 'paused' : flag === 'yellow' ? 'running' : flag,
          eng: { ...S.eng, flag: ['red', 'yellow'].includes(flag) ? flag : S.eng.flag }
        }
      : S;
  }
  function content(w: any, options?: SF.PreviewOptions) {
    // any: a widget, or a preview's copy of one with its preview context and scenario (read as they are)
    if (!TYPES.has(w.type)) return null;
    return dep('timing', 'Timing').content({ ...w, lane: w.lane ?? 0 }, state(w, options));
  }
  function values(scope: string, scenario = 'race', lane = 0) {
    const S = state({}, { scenario }),
      T = dep('timing', 'Timing'),
      v = T.composeValues(S, scope === 'lane' ? S.carByLane(lane) : null, S.now);
    if (scenario === 'missing') Object.keys(v).forEach(k => (v[k] = null));
    return v;
  }
  const api = { TYPES, state, content, values };
  root.WidgetPreview = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var WidgetPreview: typeof WidgetPreviewLib;
