// The cards of Home in a grid (1.25.0): the places. Which card sits in which cell is set under Customize on Home, the way the Leaderboard page sets its boards (livegrid.js):
// the grid is picked with the little squares (up to 6 columns by 4 rows), a card is chosen for every cell, and a card can cover more cells (wider, taller).
// Pure rules, no page and no settings store. The grid is { cols, rows, boards: [{ c, r, w, h, opt }] } as in livegrid.js, and opt.card says which card the board is
// (plus the options of that card). The rules of the grid itself (limits, no overlap, reading order) are those of livegrid.js; this file adds:
// - the options of a card: their values, checked;
// - every card at most once, and a card it does not know is dropped;
// - the card 'start' is never in the grid (it is across the top of Home).
// Which cards there are is not known here: make(CARDS, SHORTCUTS, DEFAULT) gives the rules for a list of cards, their shortcuts and the grid until one is saved.
const HomeGridLib = (function (root: any) {
  // any: the page's window or Node's globalThis: its modules are read by name
  const LG = typeof module !== 'undefined' ? require!('./livegrid.js') : root.LiveGrid;

  // The rules for one list of cards: the rally Home has its list in home/homecatalogue.ts, the Home of the lap race in homecards.ts.
  const make = (CARDS: SF.HomeCard[], SHORTCUTS: SF.HomeShortcut[], DEFAULT: SF.HomeGrid) => {
    const KEYS = CARDS.map(c => c.key);
    const info = (key: string): SF.HomeCard | null => CARDS.find(c => c.key === key) || null;
    const cardOf = (b: { opt?: { card?: unknown } } | null | undefined) => (b && b.opt && typeof b.opt.card === 'string' ? b.opt.card : '');

    // A grid saved before 2.4.0 has Start a race in it. It is taken out, and the other cards move up and left into the room it leaves, in reading order and
    // each as wide and tall as it was (the first place where it fits, row by row), so nothing is lost and no empty cells are left where it was.
    function packed(g: SF.HomeGrid) {
      const cols = g.cols,
        boards: SF.HomeGridBoard[] = [],
        free = (c: number, r: number, w: number, h: number) =>
          !boards.some(o => c < o.c + o.w && o.c < c + w && r < o.r + o.h && o.r < r + h);
      for (const b of g.boards.filter((x: SF.HomeGridBoard) => cardOf(x) !== 'start')) {
        const w = Math.min(b.w, cols);
        let at = null;
        for (let r = 1; r + b.h - 1 <= LG.MAXR && !at; r++)
          for (let c = 1; c + w - 1 <= cols && !at; c++) if (free(c, r, w, b.h)) at = { c, r };
        if (at) boards.push({ ...b, c: at.c, r: at.r, w });
      }
      const rows = Math.max(1, ...boards.map(b => b.r + b.h - 1));
      return { cols, rows, boards };
    }

    // Any grid (from the settings, a file, a mistake) made into one that holds together: only known cards, each once, and the grid rules of livegrid.js.
    // Start a race is never in it (2.4.0): a grid of before that has it is packed (above).
    function tidy(g: any) {
      // any: a grid from anywhere (the settings, a file, a mistake), checked here
      const seen = new Set();
      const boards = (g && Array.isArray(g.boards) ? g.boards : []).filter((b: SF.HomeGridBoard) => {
        const k = cardOf(b);
        if (!KEYS.includes(k) || seen.has(k)) return false;
        seen.add(k);
        return true;
      });
      const out = LG.clean({ cols: g && g.cols, rows: g && g.rows, boards });
      return out.boards.some((b: SF.HomeGridBoard) => cardOf(b) === 'start') ? LG.clean(packed(out)) : out;
    }
    const gridOf = (s: { homeGrid?: unknown } | null | undefined) =>
      tidy(s && s.homeGrid && typeof s.homeGrid === 'object' && !Array.isArray(s.homeGrid) ? s.homeGrid : DEFAULT);
    const same = (a: unknown, b: unknown) => JSON.stringify(tidy(a)) === JSON.stringify(tidy(b));
    const isDefault = (g: unknown) => same(g, DEFAULT);

    const used = (g: SF.HomeGrid | null | undefined) => new Set((g && g.boards ? g.boards : []).map(cardOf));
    // The cards a cell can have: the ones that are not in the grid yet (Start a race is never offered, it is across the top of Home), and the card the cell has now.
    const available = (g: SF.HomeGrid, i: number) => {
      const u = used(g),
        now = g.boards[i] ? cardOf(g.boards[i]) : '';
      return CARDS.filter(c => !c.fixed && (!u.has(c.key) || c.key === now));
    };

    // A number in the other units (1.26.0): a temperature in Celsius or Fahrenheit, a speed in km/h or mph; whole, and inside the limits of the option (the same sums as weather.js).
    const convert = (o: SF.HomeCardOption, v: number, to: string) => {
      const n =
        o.unit === 'temp' ? (to === 'imperial' ? (v * 9) / 5 + 32 : ((v - 32) * 5) / 9) : to === 'imperial' ? v * 0.621371 : v / 0.621371;
      return Math.min(o.max!, Math.max(o.min!, Math.round(n)));
    };
    // The value of an option of a board: what was chosen when it is one of the choices, else the default. A "check" is true or false; a "number" is a whole number
    // inside its limits (its default, in the units of the card, when it was never typed); a "text" is a line of at most `max` characters, a "longtext" the same with new lines kept (1.28.0); a picture set is the id of a set.
    function optionOf(board: SF.HomeGridBoard | null | undefined, name: string): any {
      // any: the value by the option's type: true or false, a number or a text (callers read it as that)
      const card = info(cardOf(board)),
        o = card && card.options.find((x: SF.HomeCardOption) => x.key === name);
      if (!o) return undefined;
      const v = board && board.opt ? board.opt[name] : undefined;
      if (o.type === 'check') return typeof v === 'boolean' ? v : o.default;
      if (o.type === 'text') return typeof v === 'string' ? v.trim().slice(0, o.max) : o.default;
      if (o.type === 'longtext') return typeof v === 'string' ? v.replace(/\r\n?/g, '\n').trim().slice(0, o.max) : o.default; // (lines stay lines)
      if (o.type === 'imageset') return typeof v === 'string' && v.length <= 64 ? v : '';
      if (o.type === 'number') {
        const n = typeof v === 'string' && v.trim() !== '' ? Number(v.replace(',', '.')) : v;
        if (typeof n === 'number' && Number.isFinite(n)) return Math.min(o.max!, Math.max(o.min!, Math.round(n)));
        return o.unit && optionOf(board, 'units') === 'imperial' ? convert(o, o.default as number, 'imperial') : o.default;
      }
      return o.choices!.some(([k]: string[]) => k === String(v)) ? String(v) : o.default;
    }
    // The pages that are on in a Shortcuts card, in the order of the list.
    const shortcutsOf = (board: SF.HomeGridBoard | null | undefined) => SHORTCUTS.filter(s => optionOf(board, 'go_' + s.key));
    // The changes. Each gives a new grid and leaves the old one alone; a change that cannot be made gives the grid back as it was.
    const resize = (g: SF.HomeGrid, cols: number, rows: number) => tidy(LG.resize(g, cols, rows));
    function add(g: SF.HomeGrid, c: number, r: number, key: string) {
      const card = info(key);
      return !card || card.fixed || used(g).has(key) ? g : tidy(LG.add(g, c, r, { card: key }));
    }
    function remove(g: SF.HomeGrid, i: number) {
      const b = g.boards[i];
      return !b || cardOf(b) === 'start' ? g : tidy(LG.remove(g, i));
    }
    function setCard(g: SF.HomeGrid, i: number, key: string) {
      const b = g.boards[i],
        card = info(key);
      return !b || cardOf(b) === 'start' || !card || card.fixed || (used(g).has(key) && cardOf(b) !== key)
        ? g
        : cardOf(b) === key
          ? g
          : tidy(LG.setOptAll(g, i, { card: key }));
    }
    function setOpt(g: SF.HomeGrid, i: number, patch: Record<string, unknown> | null | undefined) {
      // only the options of the card of that board
      const b = g.boards[i],
        card = b && info(cardOf(b));
      if (!card) return g;
      const keep: Record<string, unknown> = {};
      Object.keys(patch || {}).forEach(k => {
        if (card.options.some((o: SF.HomeCardOption) => o.key === k)) keep[k] = patch![k];
      });
      const u = card.options.find((o: SF.HomeCardOption) => o.key === 'units');
      if (u && keep.units !== undefined) {
        // other units: the numbers that go with them are changed too (31 °C becomes 88 °F), unless the same change brings its own number
        const from = optionOf(b, 'units'),
          to = u.choices!.some(([k]: string[]) => k === String(keep.units)) ? String(keep.units) : from;
        if (to !== from)
          card.options
            .filter((o: SF.HomeCardOption) => o.unit)
            .forEach((o: SF.HomeCardOption) => {
              if (!(o.key in keep)) keep[o.key] = convert(o, optionOf(b, o.key), to);
            });
      }
      return tidy(LG.setOpt(g, i, keep));
    }
    const setSpan = (g: SF.HomeGrid, i: number, w: number, h: string | number) => tidy(LG.setSpan(g, i, w, h));

    return {
      CARDS,
      KEYS,
      SHORTCUTS,
      DEFAULT,
      MAXC: LG.MAXC,
      MAXR: LG.MAXR,
      info,
      cardOf,
      tidy,
      gridOf,
      same,
      isDefault,
      used,
      available,
      optionOf,
      shortcutsOf,
      cells: LG.cells,
      maxSpan: LG.maxSpan,
      sizeText: LG.sizeText,
      where: LG.where,
      resize,
      add,
      remove,
      setCard,
      setOpt,
      setSpan
    };
  };
  const api = { make };
  root.HomeGrid = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var HomeGrid: typeof HomeGridLib;
