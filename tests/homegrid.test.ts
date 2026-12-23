// The cards of Home in a grid: the rules (homegrid.ts, with the places of livegrid.ts) for a list of cards: a grid that always holds together, and the
// changes Customize makes. The cards of the rally Home themselves are tested in rallyhome.test.ts.
const fs = require('fs');
/** A card of the grid: its cell, its span and what it is. */
interface HomeGridTestBoard { c: number; r: number; w: number; h: number; opt: { card: string; [option: string]: unknown } }
/** A grid as homegrid.ts makes and changes it. */
interface HomeGridTestGrid { cols: number; rows: number; boards: HomeGridTestBoard[] }
const HG = require('../renderer/homegrid.js');
let fails = 0;
const ok = (name: string, cond: unknown) => {
  console.log((cond ? 'ok   ' : 'FAIL ') + name);
  if (!cond) fails++;
};
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const board = (card: string, c: number, r: number, w = 1, h = 1, opt: Record<string, unknown> = {}) => ({ c, r, w, h, opt: { card, ...opt } });
const count = { key: 'count', label: 'How many', type: 'select', default: '5', choices: [['3', '3'], ['5', '5'], ['8', '8']] }; // prettier-ignore
const CARDS = ['next', 'last', 'top', 'notes', 'clock'].map(key => ({ key, label: key, note: '', options: key === 'top' ? [count] : [] }));
const DEFAULT = { cols: 3, rows: 1, boards: [board('next', 1, 1), board('last', 2, 1), board('top', 3, 1)] };
const G = HG.make(CARDS, [], DEFAULT);
const spots = (g: HomeGridTestGrid) => g.boards.map(b => `${G.cardOf(b)}@${b.c}.${b.r}:${b.w}x${b.h}`).join(' ');
const FIRST = 'next@1.1:1x1 last@2.1:1x1 top@3.1:1x1';

// ---- the grid until one is saved, and a grid that holds together ----
ok('without a saved grid, or with one that is not a grid, Home has the default', spots(G.gridOf({})) === FIRST && same(G.gridOf(null), G.gridOf({})) && same(G.gridOf({ homeGrid: 'x' }), G.gridOf({}))); // prettier-ignore
ok('...and asking for it does not change it', G.isDefault(G.gridOf({})) && spots(DEFAULT) === FIRST);
const wild = { cols: 3, rows: 2, boards: [board('top', 1, 1, 9, 1, { count: '8' }), board('top', 1, 2), board('bogus', 2, 2), {}, board('last', 3, 1), board('notes', 9, 9)] }; // prettier-ignore
const t = G.tidy(wild);
ok('a card that is not known, a board without a card, a card that is in twice and one outside the grid are dropped', t.boards.every((b: HomeGridTestBoard) => ['top', 'last'].includes(G.cardOf(b))) && t.boards.filter((b: HomeGridTestBoard) => G.cardOf(b) === 'top').length === 1); // prettier-ignore
ok('...no card sticks out and no two share a cell', t.boards.every((a: HomeGridTestBoard, i: number) => a.c + a.w - 1 <= t.cols && a.r + a.h - 1 <= t.rows && t.boards.every((b: HomeGridTestBoard, k: number) => k === i || a.c + a.w <= b.c || b.c + b.w <= a.c || a.r + a.h <= b.r || b.r + b.h <= a.r))); // prettier-ignore
ok('...a tidy grid stays as it is, and the options of a card are kept', same(G.tidy(t), t) && G.optionOf(t.boards[0], 'count') === '8');
ok('a grid of before, with Start a race in it, loses that card and keeps the others', !spots(G.gridOf({ homeGrid: { cols: 3, rows: 2, boards: [board('start', 1, 1, 2, 2), board('last', 3, 1)] } })).includes('start') && spots(G.gridOf({ homeGrid: { cols: 3, rows: 2, boards: [board('start', 1, 1, 2, 2), board('last', 3, 1)] } })).startsWith('last@')); // prettier-ignore

// ---- the changes of Customize ----
const d = G.gridOf({}),
  big = G.resize(d, 4, 2);
ok('a bigger grid keeps the cards where they are; a smaller one drops those that no longer fit', spots(big) === FIRST && big.cols === 4 && big.rows === 2 && spots(G.resize(d, 2, 1)) === 'next@1.1:1x1 last@2.1:1x1'); // prettier-ignore
ok('the size stays inside 6 columns by 4 rows', G.MAXC === 6 && G.MAXR === 4 && G.resize(d, 99, 99).cols === 6 && G.resize(d, 99, 99).rows === 4);
const a = G.add(big, 4, 1, 'notes');
ok('a card for an empty cell; the grid that was given is not changed', spots(a).includes('notes@4.1:1x1') && !spots(big).includes('notes'));
ok('...a card that is in the grid, one that is not known and a cell that is taken change nothing', spots(G.add(big, 4, 1, 'top')) === spots(big) && spots(G.add(big, 4, 1, 'bogus')) === spots(big) && spots(G.add(big, 1, 1, 'notes')) === spots(big)); // prettier-ignore
const at = (g: HomeGridTestGrid, card: string) => g.boards.findIndex(b => G.cardOf(b) === card);
ok('taking a card away leaves its cell empty and the others where they are', spots(G.remove(a, at(a, 'last'))) === 'next@1.1:1x1 top@3.1:1x1 notes@4.1:1x1'); // prettier-ignore
ok('another card for a cell keeps the cell', spots(G.setCard(a, at(a, 'last'), 'clock')).includes('clock@2.1:1x1'));
const o = G.setOpt(a, at(a, 'top'), { count: '8', bogus: 1, card: 'last' });
ok('an option of a card: only its own options, and never the card itself', G.cardOf(o.boards[at(o, 'top')]) === 'top' && G.optionOf(o.boards[at(o, 'top')], 'count') === '8' && !('bogus' in o.boards[at(o, 'top')].opt)); // prettier-ignore
ok('...a value that is not one of the choices is the default', G.optionOf({ opt: { card: 'top', count: '7' } }, 'count') === '5'); // prettier-ignore
ok('a taller card needs free cells below; one that would cover another card changes nothing', spots(G.setSpan(a, at(a, 'next'), 1, 2)).includes('next@1.1:1x2') && spots(G.setSpan(a, at(a, 'next'), 2, 1)) === spots(a)); // prettier-ignore
ok('a cell can have the cards that are not in the grid, and the card it has now', same(G.available(a, at(a, 'notes')).map((c: { key: string }) => c.key), ['notes', 'clock'])); // prettier-ignore
ok('a grid that is saved is the grid that comes back', same(G.gridOf({ homeGrid: o }), o) && !G.isDefault(o));

// ---- the stylesheet and the page ----
const css = fs.readFileSync(__dirname + '/../renderer/styles.css', 'utf8'),
  html = fs.readFileSync(__dirname + '/../renderer/index.html', 'utf8');
ok('the picker and the map of cells have their styles', /\.lv-gp\.on\{background:var\(--accent\)/.test(css) && /\.lv-gridpick\{display:grid/.test(css));
ok('the page loads the rules before the cards of Home', html.indexOf('livegrid.js') < html.indexOf('homegrid.js') && html.indexOf('homegrid.js') < html.indexOf('home/homecatalogue.js')); // prettier-ignore

console.log(fails ? fails + ' HOME GRID TESTS FAILED' : 'ALL HOME GRID TESTS PASSED');
process.exit(fails ? 1 : 0);
