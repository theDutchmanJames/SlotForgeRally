// Transient, lane-scoped presentation. No timing, layout or content mutations.
const LapHighlightsLib = (function (root: any) {
  // any: the page's window or Node's globalThis: Frame and matchMedia are read by name
  const F = () => (typeof module !== 'undefined' ? require!('./frame.js') : root.Frame);
  const keys = [
    'lapEnabled',
    'lapAppearance',
    'lapSource',
    'lapKeepRecords',
    'lapIntensity',
    'lapDuration',
    'lapColor',
    'lapPbColor',
    'lapRecordColor',
    'lapClassColor',
    'lapLeaderColor',
    'lapMaxColor'
  ];
  function settings(w: Partial<SF.Widget> = {}, layout: Partial<SF.WidgetLayout> = {}) {
    const a = F().appearance(w, layout),
      saved = { ...layout.widgetAppearance, ...w.appearance };
    // Old explicitly saved Lap Time colours remain meaningful. New widgets use
    // the shared defaults, and a new colour selection takes precedence.
    if (!Object.hasOwn(saved, 'lapPbColor') && F().hex(w.opt?.pbColor)) a.lapPbColor = F().hex(w.opt!.pbColor);
    if (!Object.hasOwn(saved, 'lapRecordColor') && F().hex(w.opt?.recordColor)) a.lapRecordColor = F().hex(w.opt!.recordColor);
    return a;
  }
  // (2.10.2, speed) the layers of a widget stay once made and are used again for the next lap: a layer that is put in the page makes the browser
  // check the page's :has() rules from the top down (some 300 elements restyled, about 5 ms), and at a lap crossing every widget of the lane
  // flashed: two new layers each, 50 at once, a freeze of the race screen. Between flashes a layer is invisible (opacity 0, no pointer).
  const mounted = new WeakMap<Element, { layers: Map<string, HTMLElement>; animations: Animation[] }>();
  // stop a flash; its layers stay for the next one
  function stop(el: Element) {
    const m = mounted.get(el);
    if (!m) return;
    m.animations.forEach((a: Animation) => a.cancel());
    m.animations = [];
  }
  // stop a flash and take its layers away (the widget left the page, the flashes were switched off)
  function cancel(el: Element) {
    const m = mounted.get(el);
    if (m) {
      m.animations.forEach((a: Animation) => a.cancel());
      m.layers.forEach((e: Element) => e.remove());
      mounted.delete(el);
    }
  }
  const TYPES = ['surface', 'glow'];
  const wanted = (a: ReturnType<typeof settings>) => TYPES.filter(type => a.lapAppearance === 'both' || a.lapAppearance === type);
  // the layers a widget's flash uses, made once (and made again only when the look of the flash asks for others)
  function layersOf(el: HTMLElement, a: ReturnType<typeof settings>) {
    let m = mounted.get(el);
    if (!m) mounted.set(el, (m = { layers: new Map(), animations: [] }));
    const want = wanted(a);
    for (const [type, layer] of m.layers)
      if (!want.includes(type) || layer.parentNode !== el) {
        layer.remove();
        m.layers.delete(type);
      }
    for (const type of want) {
      if (m.layers.has(type)) continue;
      const layer: HTMLElement = el.ownerDocument.createElement('span');
      layer.className = 'lap-highlight lap-highlight-' + type;
      layer.setAttribute('aria-hidden', 'true');
      el.appendChild(layer);
      m.layers.set(type, layer);
    }
    return m;
  }
  // make the layers before the race, so the first lap does not put them in the page either
  function prepare(el: HTMLElement | null | undefined, w: Partial<SF.Widget>, layout: Partial<SF.WidgetLayout>) {
    const a = settings(w, layout);
    if (!a.lapEnabled || el?.nodeType !== 1 || !el.animate) return;
    layersOf(el, a);
  }
  // keep: the layers stay after the flash (a widget's own frame). The cells of a leaderboard row give theirs back, so the table keeps the shape
  // its content is written in and can be updated in place (LiveCanvas.setHtml).
  function pulse(el: HTMLElement, w: Partial<SF.Widget>, layout: Partial<SF.WidgetLayout>, kind = '', age = 0, keep = true) {
    const a = settings(w, layout);
    stop(el);
    if (!a.lapEnabled || el?.nodeType !== 1 || !el.animate || age < 0 || age >= a.lapDuration) return;
    const lane = F().laneColour(w, layout),
      eventColour =
        (
          { record: a.lapRecordColor, pb: a.lapPbColor, class: a.lapClassColor, leader: a.lapLeaderColor, max: a.lapMaxColor } as Record<
            string,
            string
          >
        )[kind] || a.lapColor;
    const colour = a.lapSource === 'lane' && lane && !(a.lapKeepRecords && kind) ? lane : eventColour;
    const m = layersOf(el, a),
      animations: Animation[] = [];
    m.animations = animations;
    for (const [type, layer] of m.layers) {
      layer.style.setProperty('--lap-flash', colour);
      const peak = Math.min(1, (a.lapIntensity / 100) * (type === 'glow' ? 1.7 : 0.65)),
        reduced = root.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      const frames = reduced
        ? [{ opacity: peak }, { opacity: peak }]
        : [
            { opacity: 0, offset: 0 },
            { opacity: peak, offset: 0.12 },
            { opacity: peak * 0.6, offset: 0.38 },
            { opacity: 0, offset: 1 }
          ];
      const animation: Animation = layer.animate(frames, { duration: a.lapDuration, easing: 'ease-out' });
      animation.currentTime = age;
      animations.push(animation);
    }
    Promise.all(animations.map((x: Animation) => x.finished.catch(() => {}))).then(() => {
      if (mounted.get(el) === m && m.animations === animations) (keep ? stop : cancel)(el);
    });
  }
  function dispose(n: any) {
    // any: a mounted widget node (WidgetView.mount) that keeps its lap state
    for (const el of n.lapTargets || []) cancel(el);
    if (n.el) cancel(n.el); // (its layers were made with the widget: a stage without news never became a target)
    n.lapTargets?.clear();
  }
  function update(n: any, S: any) {
    // any: a mounted widget node (WidgetView.mount) that keeps its lap state; any: the shared state of the rally
    if (S.rally) root.RallyAdapt?.highlight(n, S, api);
  }
  const api = { keys, settings, prepare, pulse, stop, cancel, update, dispose };
  root.LapHighlights = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var LapHighlights: typeof LapHighlightsLib;
