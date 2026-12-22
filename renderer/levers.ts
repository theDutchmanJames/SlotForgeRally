// The fuel levers: how a percentage hinders or helps a car in a race that has fuel (the weather on the wrong tyres, worn or fresh tyres).
// A percentage is a signed whole number: negative = the car is hindered, positive = the car is helped, 0 = nothing. It changes how much fuel a lap uses,
// how fast the car refuels and (when that is switched on) how big its tank is; the system says which of the three it changes.
// Pure: no screen, no clock (engine.js applies it).
const LeversLib = (function (root: any) {
  // any: the page's window or Node's globalThis, given its global by name
  const MAXP = 90; // a car never gets more than 90 %
  const cap = (v: number) => Math.max(-MAXP, Math.min(MAXP, v));
  // mix([[percentage, { use, rate, tank }], ...]) adds up the percentages of the sources, lever by lever (a source only counts for the levers that are switched
  // on for it), and gives the multipliers for the fuel used per lap, the refuelling speed and the size of the tank.
  function mix(parts: [unknown, { use?: boolean; rate?: boolean; tank?: boolean } | null | undefined][] | null | undefined): {
    use: number;
    rate: number;
    tank: number;
  } {
    let u = 0,
      r = 0,
      t = 0;
    (parts || []).forEach(([pct, c]) => {
      const n = cap(Math.round(Number(pct) || 0));
      if (!n || !c) return;
      if (c.use !== false) u += n;
      if (c.rate !== false) r += n;
      if (c.tank === true) t += n;
    });
    return { use: 1 - cap(u) / 100, rate: 1 + cap(r) / 100, tank: 1 + cap(t) / 100 };
  }
  const api = { MAXP, mix };
  root.Levers = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var Levers: typeof LeversLib;
