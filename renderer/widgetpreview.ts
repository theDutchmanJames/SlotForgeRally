// What a widget shows in the editors: the sample rally (RallySample), drawn by the same code as on a screen.
const WidgetPreviewLib = (function (root: any) {
  // any: the page's global object (window, or globalThis in Node): the engine and the other modules are read from it and WidgetPreview is set on it
  const dep = (file: string, name: string) => (typeof module !== 'undefined' ? require!('./' + file + '.js') : root[name]);
  const TYPES = new Set(
    dep('widgets', 'Widgets')
      .REGISTRY.filter((d: SF.WidgetKind) => !d.gone)
      .map((d: SF.WidgetKind) => d.type)
  );
  const laneColorsOf = (layout: Partial<SF.WidgetLayout>) => (lane: number) => {
    const lc = layout.laneColors?.[lane] || {};
    return { bg: lc.bg || '', color: lc.text || '' };
  };
  function state(w: any = {}, options: SF.PreviewOptions = {}) {
    // any: a widget, or a preview's copy of one with its preview context and scenario (read as they are)
    const assets = w.previewContext || {},
      layout = options.layout || assets.layout || w.previewLayout || { widgets: [] };
    return {
      phase: 'running',
      ...assets,
      ...options,
      preview: true,
      layout,
      now: options.offset || 0,
      carByLane: () => null,
      laneColorsOf: laneColorsOf(layout),
      ...(assets.rallyState || dep('rallywidgets', 'RallyWidgets').sampleState()),
      commands: true
    };
  }
  function content(w: any, options?: SF.PreviewOptions) {
    // any: a widget, or a preview's copy of one with its preview context and scenario (read as they are)
    if (!TYPES.has(w.type)) return null;
    return dep('timing', 'Timing').content({ ...w, lane: w.lane ?? 0 }, state(w, options));
  }
  /** the variables of a driver's text (lane) or of the rally's (race), from the sample rally */
  function values(scope: string, scenario = '') {
    const v = dep('timing', 'Timing').composeValues(state(), scope === 'lane');
    if (scenario === 'missing') Object.keys(v).forEach(k => (v[k] = null));
    return v;
  }
  const api = { TYPES, state, content, values };
  root.WidgetPreview = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var WidgetPreview: typeof WidgetPreviewLib;
