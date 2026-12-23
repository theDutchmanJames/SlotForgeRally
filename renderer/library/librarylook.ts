// The Database pages of the rally (SlotForge Rally): what the cards, the record cards, the stage editor and the Record Book share. The drawing of a stage by
// its type, the badges of a class and of tonight's stages, and the words of a stage. No state, no page.
const LibraryLookLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const T: typeof HallTextLib = node ? require!('../hall/halltext.js') : root.HallText;
  const U: typeof RallyUnitsLib = node ? require!('../rally/units.js') : root.RallyUnits;
  const { esc, ico } = T;
  type Kind = SF.RallyStage['type'];
  const HEX = /^#[0-9a-f]{3,8}$/i;
  const TYPES: readonly { id: Kind; name: string; hint: string }[] = [
    { id: 'lapLoop', name: 'Lap loop', hint: 'N laps on one lane' },
    { id: 'pointToPoint', name: 'Point-to-point', hint: 'Start beam to finish beam, hillclimbs' },
    { id: 'crossover', name: 'Two-lane crossover', hint: 'One lap = both lanes' },
    { id: 'longLoop', name: 'Long loop', hint: 'One lap, minutes long' }
  ];
  const typeName = (k: unknown) => (TYPES.find(t => t.id === k) || TYPES[0]).name;
  const SURFACES = ['gravel', 'tarmac', 'snow', 'mixed'];
  const START: Record<string, string> = { standing: 'Standing start', flying: 'Flying start', power: 'On track power', manual: 'Manual' };
  const cap = (t: unknown) => String(t || '').replace(/^./, c => c.toUpperCase());
  const plural = T.plural;

  // ---- the drawing of a stage: the track as a thick line, its colour on it, the start (white), the finish (chequered) and a tick per split ----
  const PATH: Record<Kind, string> = {
    lapLoop: 'M40 30 H150 a28 28 0 0 1 0 56 H118 q-14 0 -20 -12 q-6 -12 -22 -12 H52 a14 14 0 0 1 0 -28 Z',
    pointToPoint: 'M22 92 C60 92 52 58 86 60 S120 88 140 64 S160 22 184 20',
    crossover: 'M30 55 C30 18 90 18 100 55 S170 92 170 55 S110 18 100 55 S30 92 30 55 Z',
    longLoop: 'M24 60 C24 20 70 16 84 40 S120 72 140 40 S190 30 182 70 S120 100 80 92 S24 96 24 60 Z'
  };
  // where a split can stand, along the drawing
  const AT: Record<Kind, [number, number][]> = {
    lapLoop: [[172, 58], [98, 74], [62, 62], [150, 86], [130, 30], [160, 32], [118, 86], [80, 62], [40, 48]],
    pointToPoint: [[86, 60], [138, 65], [112, 74], [58, 74], [160, 36], [98, 66], [126, 74], [44, 88], [172, 24]],
    crossover: [],
    longLoop: [[84, 40], [140, 40], [182, 70], [120, 90], [60, 88], [112, 56], [50, 26], [165, 42], [30, 80]]
  }; // prettier-ignore
  let seq = 0;
  const flag = (x: number, y: number, w: number, h: number, id: string) =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="url(#${id})" stroke="#111" stroke-width=".6"/>`;
  function art(s: { type?: unknown; splits?: unknown; startFinish?: unknown }, colour = 'var(--muted)'): string {
    const k = (TYPES.find(t => t.id === s.type) || TYPES[0]).id,
      id = 'lib-chq' + ++seq,
      n = Math.max(0, Math.min(9, Math.floor(Number(s.splits)) || 0)),
      line = (w: number, c: string) => `<path d="${PATH[k]}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`, // prettier-ignore
      start = (x: number, y: number, w: number, h: number) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#fff" stroke="#111" stroke-width="1"/>`, // prettier-ignore
      marks =
        k === 'pointToPoint'
          ? start(18, 84, 5, 16) + flag(180, 12, 7, 16, id)
          : k === 'crossover'
            ? start(56, 17, 5, 16)
            : k === 'longLoop'
              ? start(18, 52, 16, 5) + (s.startFinish === true || s.startFinish === 'yes' ? flag(17, 66, 16, 6, id) : '')
              : start(96, 22, 5, 16);
    const ticks = AT[k].slice(0, n).map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4" fill="var(--panel)" stroke="var(--ink)" stroke-width="1.8"/>`).join(''); // prettier-ignore
    return `<svg class="lib-art" viewBox="0 0 200 110" aria-hidden="true"><defs><pattern id="${id}" width="4" height="4" patternUnits="userSpaceOnUse"><rect width="4" height="4" fill="#fff"/><path d="M0 0h2v2H0zM2 2h2v2H2z" fill="#111"/></pattern></defs>${line(13, 'color-mix(in srgb,var(--ink) 16%,transparent)')}${line(3, colour)}${marks}${ticks}</svg>`; // prettier-ignore
  }

  /** a stage as a picture: its own, else its drawing (own: of a stage that is being edited) */
  function stagePicture(
    s: { id?: string; type?: unknown; splits?: unknown; startFinish?: unknown },
    colour?: string,
    own?: string
  ): string {
    const p = own ?? (root.RallyArt ? (root.RallyArt.stage(s.id) as string) : '');
    return p ? `<img class="lib-stpic" src="${esc(p)}" alt="">` : art(s, colour);
  }

  // ---- badges ----
  type ClassLike =
    { id?: string; name?: string; color?: string; colour?: string; badge?: unknown; badgePicture?: unknown } | null | undefined;
  // (a short text or a picture takes the place of the dot)
  const mark = (c: ClassLike): string => (root.RallyArt ? root.RallyArt.mark(c) : '');
  const classColour = (c: ClassLike) => (HEX.test(c?.color || c?.colour || '') ? (c!.color || c!.colour)! : '#8a93a0');
  const badge = (c: ClassLike) => (c ? `<span class="rh-cls${mark(c) ? ' ra-on' : ''}" style="--cc:${classColour(c)}">${mark(c)}${esc(c.name || 'Class')}</span>` : ''); // prettier-ignore
  const tag = (text: unknown, tone = '') => `<span class="lib-tg${tone ? ' ' + tone : ''}">${esc(text)}</span>`;
  const colourOf = (s: { colour?: unknown }) => (HEX.test(String(s.colour || '')) ? String(s.colour) : 'var(--muted)');
  // the number of a stage tonight; a dash for a stage that is not driven tonight
  const number = (s: { stage: number; colour?: string } | null, size: '' | 'sm' | 'lg' = '') =>
    s ? T.tile(s, size) : `<span class="rh-st-tile lib-none${size === 'sm' ? ' sm' : size ? ' rh-lg' : ''}">–</span>`;

  // ---- words ----
  // how much is driven: '3 laps', '2 double laps', '2 splits'
  function driven(s: SF.RallyStage): string {
    if (s.type === 'crossover') return s.crossoverMode === 'parallel' ? `${plural(s.laps, 'lap')} a lane` : plural(s.laps, 'double lap');
    if (s.type === 'lapLoop') return plural(s.laps, 'lap');
    return s.splits ? plural(s.splits, 'split') : s.type === 'longLoop' ? '1 lap' : 'no splits';
  }
  // 'lapLoop/3/standing' as words, for a record from before a stage was changed
  function variantText(v: string): string {
    const [type, laps, start, way] = v.split('/'),
      kind = type.replace('-parallel', '') as Kind,
      n = Number(laps) || 1;
    return [typeName(kind), kind === 'crossover' ? plural(n, type === kind ? 'double lap' : 'lap') : kind === 'lapLoop' ? plural(n, 'lap') : '', start === 'flying' ? 'flying start' : 'standing start', way === 'reverse' ? 'reverse' : ''].filter(Boolean).join(' · '); // prettier-ignore
  }
  // a length of a lap in the unit of the settings, and the one a record or a run was driven on
  const metres = (m: number) => (typeof Speed !== 'undefined' ? Speed.lengthText(m, Speed.distUnitOf(state.settings)) : m + ' m');
  const lapText = (m: number | null) => (m ? 'on ' + metres(m) : 'length not known');
  const day = (wall: number, year = false) => {
    const d = new Date(wall);
    return wall ? T.day(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, year) : ''; // prettier-ignore
  };
  const WHOLE = new Intl.NumberFormat('en-US'); // (made once: a list of 300 cars writes 2000 numbers)
  const count = (n: number) => WHOLE.format(n);
  const time = (us: number | null | undefined) => U.fmtStage(us);
  const gap = (us: number | null | undefined) => (us === 0 ? '0.00' : U.fmtGap(us));
  // the main title and the words under it, as on every page of the Database
  const note = (icon: string, lead: string, more: string) =>
    `<div class="lib-note"><span class="lib-tile">${ico(icon, 20)}</span><p class="lib-lead">${esc(lead)}</p><p class="lib-more">${esc(more)}</p></div>`;
  const empty = (icon: string, title: string, text: string, buttons = '') =>
    `<div class="gx-empty"><span class="t">${ico(icon, 34)}</span><div><h3>${esc(title)}</h3><p>${esc(text)}</p>${buttons ? `<div class="row">${buttons}</div>` : ''}</div></div>`; // prettier-ignore
  const seg = (name: string, items: readonly (readonly [string, string, boolean?])[], on: string, label = '') =>
    `<span class="ss-seg" role="group"${label ? ` aria-label="${esc(label)}"` : ''}>${items.map(([id, text, off]) => `<button type="button" class="${id === on ? 'on' : ''}" data-seg="${name}" data-v="${esc(id)}" aria-pressed="${id === on}"${off ? ' disabled' : ''}>${esc(text)}</button>`).join('')}</span>`; // prettier-ignore

  const api = { TYPES, SURFACES, START, HEX, typeName, cap, plural, art, stagePicture, mark, badge, classColour, tag, colourOf, number, driven, variantText, metres, lapText, day, count, time, gap, note, empty, seg, esc, ico }; // prettier-ignore
  root.LibraryLook = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var LibraryLook: typeof LibraryLookLib;
