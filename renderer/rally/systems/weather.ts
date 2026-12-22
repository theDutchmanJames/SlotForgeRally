// Weather of a rally (ENGINE-SPEC §9.7): a state per stage per slot, set by the Director or drawn from the seed of the event, and a forecast that may be
// wrong. Virtual only: it works through the choice of tyres (tyres.ts) and, when the rulebook says so, as a % of the measured time. Pure; every draw is
// keyed, so the weather of a slot never depends on who asked first.
// Rain falls on gravel, tarmac and mixed stages (dry – damp – wet – heavy rain), snow on snow stages (dry – light snow – snow); fog is a flag of its own.
const RallyWeatherLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const Rng: typeof RallyRng = typeof module !== 'undefined' ? require!('../rng.js') : root.RallyRng;
  type State = SF.RallyWeather['state'];
  type Cfg = Pick<SF.RallyCfg, 'game'>;
  const RAIN: State[] = ['dry', 'damp', 'wet', 'heavyRain'],
    SNOW: State[] = ['dry', 'lightSnow', 'snow'];
  const NAMES: Record<SF.RallyWeatherState, string> = {
    dry: 'Dry',
    damp: 'Damp',
    wet: 'Wet',
    heavyRain: 'Heavy rain',
    lightSnow: 'Light snow',
    snow: 'Snow',
    fog: 'Fog'
  };
  const text = (w: SF.RallyWeather) => (w.fog ? (w.state === 'dry' ? 'Fog' : NAMES[w.state] + ', fog') : NAMES[w.state]);
  const scaleOf = (surface: SF.RallySurface) => (surface === 'snow' ? SNOW : RAIN);
  // one step up or down a scale; at an end inward
  const step = (scale: State[], at: number, up: boolean) => (at === 0 ? 1 : at === scale.length - 1 ? at - 1 : at + (up ? 1 : -1));

  // the drawn weather of one stage, slot 1…n
  function timeline(
    stage: Pick<SF.RallyEventStage, 'stage' | 'surface'>,
    slots: number,
    cfg: Cfg,
    seed: number,
    draw = Rng.draw
  ): SF.RallyWeather[] {
    const w = cfg.game.weather,
      scale = scaleOf(stage.surface),
      weights = scale === SNOW ? w.startSnow : w.startRain,
      sum = weights.reduce((a, b) => a + b, 0);
    let u = draw(seed, 'wx', stage.stage, 1) * sum,
      at = 0;
    if (sum > 0) while (at < scale.length - 1 && u >= weights[at]) u -= weights[at++];
    const out: SF.RallyWeather[] = [];
    for (let slot = 1; slot <= slots; slot++) {
      if (slot > 1 && draw(seed, 'wx', stage.stage, slot) < w.changePct / 100)
        at = step(scale, at, draw(seed, 'wxDir', stage.stage, slot) < 0.5);
      out.push({ state: scale[at], fog: draw(seed, 'wxFog', stage.stage, slot) < w.fogPct / 100 });
    }
    return out;
  }
  const fromHand = (v: SF.RallyWeatherState | undefined): SF.RallyWeather =>
    !v || v === 'fog' ? { state: 'dry', fog: v === 'fog' } : { state: v, fog: false };

  // the weather on a stage in a slot (1…n); dry when the system is off
  function at(
    event: Pick<SF.RallyEvent, 'stages' | 'weather' | 'seed'>,
    stage: number,
    slot: number,
    cfg: Cfg,
    draw = Rng.draw
  ): SF.RallyWeather {
    const s = event.stages.find(x => x.stage === stage);
    if (!s || cfg.game.weather.mode === 'off') return { state: 'dry', fog: false };
    if (cfg.game.weather.from === 'hand') {
      const v = event.weather[stage];
      return fromHand(Array.isArray(v) ? (v[slot - 1] ?? v[v.length - 1]) : v);
    }
    return timeline(s, Math.max(1, slot), cfg, event.seed, draw)[Math.max(1, slot) - 1];
  }
  // What the forecast says for a stage in a later slot. `uncertain`: right in forecastHitPct % of the cases, else a neighbouring state.
  function forecast(
    event: Pick<SF.RallyEvent, 'stages' | 'weather' | 'seed'>,
    stage: number,
    slot: number,
    cfg: Cfg,
    draw = Rng.draw
  ): SF.RallyWeather {
    const w = cfg.game.weather,
      real = at(event, stage, slot, cfg, draw),
      s = event.stages.find(x => x.stage === stage);
    if (w.mode === 'off' || w.forecast === 'accurate' || !s) return real;
    if (draw(event.seed, 'fc', stage, slot) < w.forecastHitPct / 100) return real;
    const scale = scaleOf(s.surface),
      i = scale.indexOf(real.state);
    // (a state set by hand that is not on the scale of this surface has no neighbour)
    return i < 0 ? real : { state: scale[step(scale, i, draw(event.seed, 'fcDir', stage, slot) < 0.5)], fog: real.fog };
  }

  // the time the weather itself costs (game.weather.timePct, all 0 in the default rulebook), in µs
  const pctOf = (w: SF.RallyWeather, cfg: Cfg) => {
    const t = cfg.game.weather.timePct;
    return t[w.state] + (w.fog ? t.fog : 0);
  };
  const costUs = (w: SF.RallyWeather, measuredUs: number, cfg: Cfg) => Math.round((pctOf(w, cfg) / 100) * measuredUs);

  const api = { RAIN, SNOW, NAMES, text, timeline, at, forecast, pctOf, costUs };
  root.RallyWeather = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallyWeather: typeof RallyWeatherLib;
