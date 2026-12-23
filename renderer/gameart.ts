// The line pictures of the rally game systems (SlotForge Rally): the weather, a tyre with its wear, a car seen from above with its damage. SVG text in
// the colours of the text around it; used by the service park and by the game widgets. No names from the database come in here.
const GameArtLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const CLOUD = '<path d="M6.5 15.5a4 4 0 0 1 .4-8 5.2 5.2 0 0 1 10-.3 3.7 3.7 0 0 1 .3 8.3z"/>';
  const drop = (x: number, y: number, l = 2.6) => `<path d="M${x} ${y}v${l}"/>`,
    dot = (x: number, y: number) => `<path d="M${x} ${y}h.01" stroke-width="2.4"/>`;
  const WEATHER: Record<string, string> = {
    dry: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3 7 7M17 17l1.7 1.7M18.7 5.3 17 7M7 17l-1.7 1.7"/>',
    damp: CLOUD + drop(9, 18.6, 1.4) + drop(15, 18.6, 1.4),
    wet: CLOUD + drop(8, 18.2) + drop(12, 19.2) + drop(16, 18.2),
    heavyRain: CLOUD + '<path d="m8.5 17.8-1.5 4M12.8 17.8l-1.5 4M17 17.8l-1.5 4"/>',
    lightSnow: CLOUD + dot(8.5, 19) + dot(12, 21) + dot(15.5, 19),
    snow: '<path d="M12 2.5v19M3.8 7.2l16.4 9.6M20.2 7.2 3.8 16.8"/><path d="m9.5 4 2.5 2.4L14.5 4M9.5 20l2.5-2.4 2.5 2.4M3.6 10.4l3.3-1-.8-3.4M20.4 13.6l-3.3 1 .8 3.4M20.4 10.4l-3.3-1 .8-3.4M3.6 13.6l3.3 1-.8 3.4"/>',
    fog: '<path d="M4 7h12M8 11h12M4 15h14M9 19h9"/>'
  };
  const COLOUR: Record<string, string> = { dry: '#e8b73a', damp: '#6fb1ff', wet: '#4c9aff', heavyRain: '#3b7de0', lightSnow: '#a9d2ff', snow: '#8cc4ff', fog: '#a8b0bb' }; // prettier-ignore
  const svg = (body: string, size: number | string, cls = '', box = 24) => `<svg${cls ? ` class="${cls}"` : ''} viewBox="0 0 ${box} ${box}" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`; // prettier-ignore
  type W = { state: string; fog: boolean } | null | undefined;
  const key = (w: W) => (!w ? 'dry' : w.state === 'dry' && w.fog ? 'fog' : w.state);
  const weather = (w: W, size: number | string = 24, cls = '') => svg(WEATHER[key(w)] || WEATHER.dry, size, cls);
  const colour = (w: W) => COLOUR[key(w)] || COLOUR.dry;

  // a tyre standing up: how much of it is left as a level, or a flat one with a flash
  function tyre(leftPct: number, flat = false): string {
    const h = Math.max(0, Math.min(100, leftPct)) * 0.68;
    const grooves = [16, 26, 36, 46, 56, 66]
      .map(y => `<path d="M16 ${y}h28" stroke="currentColor" stroke-opacity=".35" stroke-width="3"/>`)
      .join('');
    return `<svg viewBox="0 0 60 80" aria-hidden="true"><rect x="7" y="4" width="46" height="72" rx="13" fill="currentColor" fill-opacity=".08"/>${
      flat
        ? '<path d="M8 58q11 -6 22 0t22 0v6a12 12 0 0 1-12 12H20A12 12 0 0 1 8 64z" fill="var(--gw-bad,#e5484d)" fill-opacity=".45"/><path d="M34 22 24 42h11l-6 16" fill="none" stroke="var(--gw-bad,#e5484d)" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>'
        : `${grooves}<rect x="11" y="${(74 - h).toFixed(1)}" width="38" height="${h.toFixed(1)}" rx="8" fill="var(--gw-level,#3ecf8e)" fill-opacity=".55"/>`
    }<rect x="7" y="4" width="46" height="72" rx="13" fill="none" stroke="${flat ? 'var(--gw-bad,#e5484d)' : 'currentColor'}" stroke-opacity="${flat ? 1 : 0.55}" stroke-width="3"/></svg>`;
  }
  // a car from above, nose up; a part in the colour of its level: -1 repaired, 0 none, 1 and 2 amber and orange, 3 red
  function car(levels: Record<string, number>): string {
    const c = (p: string) =>
        levels[p] === -1 ? '#3ecf8e' : ['currentColor', '#f2b705', '#ff7a3d', '#e5484d'][Math.max(0, Math.min(3, levels[p] || 0))],
      o = (p: string) => (levels[p] ? 0.95 : 0.22);
    const wheel = (x: number, y: number) => `<rect x="${x}" y="${y}" width="9" height="17" rx="3" fill="${c('suspension')}" fill-opacity="${levels.suspension ? 0.95 : 0.4}"/>`; // prettier-ignore
    return `<svg viewBox="0 0 60 84" aria-hidden="true">${wheel(2, 12)}${wheel(49, 12)}${wheel(2, 56)}${wheel(49, 56)}<rect x="12" y="3" width="36" height="78" rx="12" fill="${levels.body ? c('body') : 'currentColor'}" fill-opacity="${levels.body ? 0.45 : 0.14}" stroke="currentColor" stroke-opacity=".55" stroke-width="2"/><rect x="18" y="7" width="24" height="5" rx="2" fill="${c('cooling')}" fill-opacity="${o('cooling')}"/><rect x="18" y="14" width="24" height="15" rx="3" fill="${c('engine')}" fill-opacity="${o('engine')}"/><rect x="17" y="34" width="26" height="18" rx="4" fill="currentColor" fill-opacity=".3"/><rect x="21" y="57" width="18" height="13" rx="3" fill="${c('gearbox')}" fill-opacity="${o('gearbox')}"/></svg>`;
  }

  const api = { weather, colour, tyre, car };
  root.GameArt = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var GameArt: typeof GameArtLib;
