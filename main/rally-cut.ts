'use strict';
// What of the rally goes over the network (SlotForge Rally): the frame of the main window is cut on the server to what a device may see, before anything is
// sent. A phone gets what the pages need that the club has switched on; a browser screen what its own layouts draw; the buttons of a Director page go only
// to a device that is logged in. What is left out is empty in the frame (no list, no car), so every page can still be drawn from it.
type Frame = SF.RallyFrame;
type Stage = SF.RallyFrameStage;
const PARTS = ['cars', 'people', 'run', 'last', 'turn', 'rows', 'best', 'records', 'maps', 'device', 'power', 'commands', 'slot', 'rotation', 'standings', 'groups', 'places', 'cells', 'awards', 'champ', 'feed', 'practice', 'effects', 'fuel', 'tyres', 'damage', 'service', 'weather', 'mycard', 'myrun', 'asks', 'desk', 'plugins'] as const; // prettier-ignore
// (mycard: the service card of one car, for the phone that follows it and nobody else: it needs the number of the car, see cutter)
// (myrun: its runs with what the game systems did, in the same way. asks: the service cards that wait, for a Director who is logged in)
// (desk: the rules and the choices of the Director page, in the same way as asks)
// (plugins: the views of the plugin widgets on this screen, and no others: see cutter)
// (maps: the pictures of the stages; effects: what the game systems did to a time, on a run and in the matrix; fuel … weather: the parts of RallyFrame.game)
type Part = (typeof PARTS)[number];

// what the pages of livephones.ts read (tests/rallycut.test.ts draws every page from its cut and from the whole frame: the same page)
const HALL_LAYOUT = () =>
  ((require('../renderer/layouts/rally').get('rally-hall-overview')?.widgets || []) as SF.Widget[]).flatMap(partsOf); // prettier-ignore -- (Hall overview on a wide screen)
const PAGE: Record<string, readonly Part[]> = {
  // (My car follows any car that is picked there, without a login: its times and its place. The card on the first page reads the same.)
  mycar: ['run', 'turn', 'rows', 'rotation', 'standings', 'cells', 'feed'],
  standings: ['rotation', 'standings', 'groups'],
  matrix: ['run', 'standings', 'cells'],
  next: ['run', 'turn', 'slot', 'rotation', 'cells'],
  stage: ['run', 'turn', 'rows'],
  hall: ['run', 'turn', 'standings'],
  results: ['rows', 'standings', 'awards'],
  director: ['run', 'last', 'turn', 'commands', 'cells', 'asks', 'desk']
};
// what the widgets of rallywidgets.ts read, with every choice of their settings (checked in the same way)
const WIDGET: Record<string, readonly Part[]> = {
  raclock: ['run', 'turn', 'records'],
  ramaxtime: ['run'],
  ralights: ['run'],
  ratime: ['run', 'turn', 'records'],
  rasplitboard: ['run', 'last', 'rows'],
  rasplitbar: ['run', 'best', 'records', 'practice'],
  raprov: ['run', 'last', 'turn', 'rows', 'records'],
  rastageinfo: ['records', 'maps', 'device', 'practice'],
  rastagecard: ['run', 'turn', 'best', 'records'],
  raresult: ['last', 'rows', 'effects'],
  racar: ['run', 'turn'],
  rastate: ['run', 'turn'],
  ranext: ['turn'],
  ramarshal: ['turn'],
  rabuttons: ['last', 'commands'],
  rastandings: ['standings'],
  raclasses: ['standings'],
  raline: ['standings'],
  rabattle: ['standings', 'cells'],
  raoverview: ['standings'],
  racontrol: ['run'],
  rawall: ['best', 'records', 'slot', 'standings', 'cells', 'awards'],
  raleaders: ['best', 'standings'],
  ramatrix: ['run', 'standings', 'cells', 'effects'],
  rastageresults: ['turn', 'rows'],
  raonstage: ['run', 'turn', 'best', 'records', 'slot'],
  rabanner: ['standings'],
  raprogress: ['run', 'last', 'slot', 'rotation', 'cells'],
  rafeed: ['run', 'feed'],
  rastagebest: ['feed'],
  rarow: ['run', 'turn', 'commands'],
  rahallbuttons: ['slot'],
  rastamp: [],
  rarotation: ['turn', 'slot', 'rotation'],
  raslot: ['slot'],
  rarunorder: ['run', 'turn', 'rows'],
  ratimecard: ['run', 'last', 'turn', 'rotation', 'standings', 'cells'],
  rapodium: ['people', 'standings'],
  raawards: ['awards'],
  rachamp: ['champ'],
  rahardware: ['run', 'device', 'power'],
  rapbests: ['records', 'practice'],
  raruns: ['practice'],
  raghost: ['run', 'best', 'practice'],
  rafuel: ['run', 'turn', 'fuel'],
  ratyres: ['run', 'turn', 'tyres'],
  radamage: ['run', 'turn', 'damage'],
  raweather: ['run', 'slot', 'rotation', 'weather'],
  pluginlane: ['plugins'],
  pluginrace: ['plugins']
};
// (Fuel Load as a service card reads the service and not the tank)
const SERVICE: readonly Part[] = ['run', 'turn', 'service'];
// a widget of Timing in a rally, or a value by itself (rallyadapt.ts): it can show any value of rallyvalues.ts, so its screen gets all that values are made of
const VALUES: readonly Part[] = PARTS.filter(p => !['places', 'maps', 'device', 'power', 'commands', 'effects', 'fuel', 'tyres', 'damage', 'service', 'weather', 'mycard', 'myrun', 'asks', 'desk', 'plugins'].includes(p)); // prettier-ignore
// (a chart also has the places after every slot)
const CHART: readonly Part[] = [...VALUES, 'places'];
let timing: Set<string> | null = null;
const partsOf = (w: { type: string; opt?: Record<string, unknown> }): readonly Part[] => {
  if (w.type === 'rafuel' && w.opt?.look === 'service') return SERVICE;
  if (w.type === 'racechart' || (w.opt?.composition && JSON.stringify(w.opt.composition).includes('racechart'))) return CHART; // (also inside a canvas widget)
  if (Object.hasOwn(WIDGET, w.type)) return WIDGET[w.type];
  const A = require('../renderer/rallyadapt') as { VALUE: string; KINDS: Record<string, unknown> };
  timing ||= new Set([A.VALUE, ...Object.keys(A.KINDS)]);
  return timing.has(w.type) ? VALUES : [];
};
// a screen by itself (liveplayer.ts, liveshow.ts): the result of a finish, and the results of its stage between two cars
const FINISH = ['rastageinfo', 'rastate', 'raresult', 'rasplitbar', 'rastageresults', 'ranext'],
  BETWEEN = ['rastageinfo', 'rastate', 'rasplitboard', 'ranext'];

// ---- the cut ----
const NO_LIGHTS = { startUs: null, green: false, jump: false } as const;
// (only what is named here goes out: a field that a later version adds to the frame stays home until it has its part)
const STAGE = ['stage', 'lane', 'key', 'id', 'name', 'colour', 'type', 'laps', 'splits', 'points', 'lengthM', 'scale', 'surface', 'startType', 'maxUs', 'state', 'held', 'run', 'lights', 'change', 'last', 'group', 'waiting', 'lateMin', 'order', 'next', 'nextGroup', 'marshal', 'runs', 'of', 'best', 'classBest', 'rows', 'record', 'classRecords', 'device', 'relay', 'power', 'commands', 'picture'] as const; // prettier-ignore
// a result without what the game systems did to it
function plainResult<R extends SF.RallyFrameResult>(r: R): R {
  const { shown: _shown, ...rest } = r;
  return { ...rest, effects: [] } as unknown as R;
}
const plainCells = (all: Frame['cells']): Frame['cells'] => (Object.values(all).some(l => l.some(c => c.fx)) ? Object.fromEntries(Object.entries(all).map(([id, l]) => [id, l.map(({ fx: _fx, ...c }) => c)])) : all); // prettier-ignore
// (that there was a service, and how long the repairs took, is on the other cards too: the rest of it only for the service card)
const visited = (v: NonNullable<SF.RallyFrameGameCar['service']>, repairs: boolean) => ({ loop: 0, open: false, chosen: true, tyres: '', newSet: false, fuelL: 0, repairs: [], min: { tyres: 0, fuel: 0, repairs: repairs ? v.min.repairs : 0 }, minutes: 0, lateMin: 0, penaltySec: 0 }); // prettier-ignore
/** the game systems, of which only the parts that are asked for; null when there is none */
function cutGame(g: SF.RallyFrameGame, has: (p: Part) => boolean): SF.RallyFrameGame | null {
  const car = (['fuel', 'tyres', 'damage', 'service'] as const).filter(has),
    weather = has('weather');
  if (!car.length && !weather) return null;
  const cars = Object.fromEntries(Object.entries(g.cars).map(([id, c]) => [id, { next: c.next, fuel: has('fuel') ? c.fuel : null, tyres: has('tyres') ? c.tyres : null, puncture: has('tyres') ? c.puncture : null, damage: has('damage') ? c.damage : null, service: has('service') ? c.service : c.service && visited(c.service, has('damage')) }])); // prettier-ignore
  return { modes: g.modes, seed: weather ? g.seed : 0, random: g.random, equalDraw: g.equalDraw, budgetMin: g.budgetMin, dry: g.dry, drySec: g.drySec, heavy: g.heavy, weatherBy: g.weatherBy, cars: car.length ? cars : {}, weather: weather ? g.weather : [] }; // prettier-ignore
}
function cutStage(s: Stage, has: (p: Part) => boolean): Stage {
  const out = Object.fromEntries(STAGE.filter(k => k in s).map(k => [k, s[k]])) as unknown as Stage;
  if (!has('run')) Object.assign(out, { run: null, lights: { ...s.lights, ...NO_LIGHTS } });
  if (!has('last')) out.last = null;
  if (!has('effects')) {
    if (out.last) out.last = plainResult(out.last);
    if (out.run?.result) out.run = { ...out.run, result: plainResult(out.run.result) };
  }
  if (!has('turn'))
    Object.assign(out, {
      group: null,
      waiting: null,
      lateMin: null,
      order: [],
      next: [],
      nextGroup: null,
      marshal: null
    });
  if (!has('rows')) out.rows = [];
  if (!has('best')) Object.assign(out, { best: null, classBest: {} });
  if (!has('records')) Object.assign(out, { record: null, classRecords: {} });
  if (!has('maps')) delete out.picture;
  if (!has('device')) out.device = null;
  if (!has('power')) out.power = null;
  if (!has('commands')) {
    out.commands = [];
    if (out.run?.first) {
      const { first: _first, ...run } = out.run; // (a question for who has the buttons)
      out.run = run;
    }
  }
  // (both cars of a two-lane stage, each cut in the same way; its map is on the stage)
  if (s.lanes) out.lanes = s.lanes.map(x => cutStage({ ...x, picture: undefined }, has)).map(({ picture: _p, ...x }) => x);
  return out;
}
// (the key of a plugin view without its stage: the same for every stage a widget can come to show)
const ofPlugin = (key: string): string => {
  const [source, , settings] = JSON.parse(key);
  return JSON.stringify([source, settings]);
};
/** the plugin widgets of a screen, for the cutter */
const pluginsOf = (layouts: readonly (SF.WidgetLayout | null | undefined)[]): string[] => {
  const { TYPES, request } = require('../renderer/plugindisplay') as { TYPES: Set<string>; request: (w: unknown, stage: number | null) => { key: string } | null }; // prettier-ignore
  return [...new Set(layouts.flatMap(l => (l?.widgets || []).filter(w => TYPES.has(w.type)).flatMap(w => request(w, null)?.key || []).map(ofPlugin)))].sort(); // prettier-ignore
};
/** the entry with this number, as the My car page finds it */
const carOf = (f: Pick<Frame, 'cars'>, no: string): string | null => Object.keys(f.cars).find(id => String(f.cars[id].no) === no) || null;
/** a cutter for one set of parts; `car`: the number of the car whose service card and runs go along (only with the parts 'mycard' and 'myrun'); `plugins`: the plugin widgets of the screen (pluginsOf). What did not change is the same object in the next cut too, so a patch (rallyframe.ts diff) holds only what changed. */
function cutter(parts: readonly Part[], car = '', plugins: readonly string[] = []) {
  const set = new Set<Part>(parts),
    has = (p: Part) => set.has(p);
  if (parts.some(p => !['slot', 'device', 'power', 'commands', 'practice', 'weather', 'desk', 'plugins'].includes(p))) set.add('cars'); // (a list names its cars)
  const WHO = ['club', 'nickname', 'callsign', 'team', 'make', 'avatar', 'flag', 'makeLogo', 'teamPicture', 'picture'];
  let cars: { from: Frame['cars']; to: Frame['cars'] } | null = null;
  // (who the drivers are, from the Database: only where a widget shows it)
  const plain = (all: Frame['cars']): Frame['cars'] => {
    if (cars?.from !== all) {
      const to = Object.fromEntries(Object.entries(all).map(([id, c]) => [id, Object.fromEntries(Object.entries(c).filter(([k]) => !WHO.includes(k)))])) as unknown as Frame['cars']; // prettier-ignore
      cars = { from: all, to: cars && JSON.stringify(cars.to) === JSON.stringify(to) ? cars.to : to };
    }
    return cars.to;
  };
  const NONE = { cars: {}, cells: {}, awards: [], feed: [], standings: { overall: [], blocks: [], classes: {}, groups: {} } };
  // (the same part of the same frame is the same object; one that comes out the same again too)
  const once = <T extends object>(f: (v: T) => T | null) => {
    let last: { from: T; to: T | null } | null = null;
    return (from: T): T | null => {
      if (last?.from === from) return last.to;
      const to = f(from);
      last = { from, to: last && JSON.stringify(last.to) === JSON.stringify(to) ? last.to : to };
      return last.to;
    };
  };
  // (one car, and only by its number: without one there is no card at all)
  const mine = (f: Frame): SF.RallyFramePhone | null => {
    const id = car && f.phone ? carOf(f, car) : null;
    if (!id || !f.phone!.cars[id]) return null;
    if (card?.from !== f.phone || card.id !== id) {
      const to = { rules: f.phone!.rules, atOnce: f.phone!.atOnce, cars: { [id]: f.phone!.cars[id] } };
      card = { from: f.phone!, id, to: card && JSON.stringify(card.to) === JSON.stringify(to) ? card.to : to };
    }
    return card.to;
  };
  let card: { from: SF.RallyFramePhone; id: string; to: SF.RallyFramePhone } | null = null;
  // (the same for its runs)
  const runOf = (f: Frame): Frame['effects'] => {
    const id = car && f.effects ? carOf(f, car) : null,
      to = id && f.effects![id] ? { [id]: f.effects![id] } : null;
    if (JSON.stringify(to) !== JSON.stringify(ran)) ran = to;
    return ran;
  };
  let ran: Frame['effects'] = null;
  const game = once((g: SF.RallyFrameGame) => cutGame(g, has)),
    cells = once(plainCells);
  const views = once((all: NonNullable<Frame['plugins']>) => {
    const own = Object.entries(all).filter(([key]) => plugins.includes(ofPlugin(key)));
    return own.length ? Object.fromEntries(own) : null;
  });
  let was: { from: Stage; to: Stage }[] = [],
    standings: { from: Frame['standings']; to: Frame['standings'] } | null = null;
  // (a field that is the same in both is the old object, also the ones that are empty here)
  const settle = (to: Stage, old: Stage | undefined): Stage => {
    if (!old) return to;
    const a = to as unknown as Record<string, unknown>,
      b = old as unknown as Record<string, unknown>;
    let changed = false;
    for (const k of Object.keys(a)) {
      if (a[k] === b[k]) continue;
      if (JSON.stringify(a[k]) === JSON.stringify(b[k])) a[k] = b[k];
      else changed = true;
    }
    return changed ? to : old;
  };
  return (f: Frame): Frame => {
    const next = f.stages.map((from, i) => (was[i]?.from === from ? was[i] : { from, to: settle(cutStage(from, has), was[i]?.to) }));
    was = next;
    if (has('standings') && !(has('groups') && has('places'))) {
      if (standings?.from !== f.standings) {
        const { places, ...to } = f.standings;
        standings = { from: f.standings, to: { ...to, ...(has('places') && places ? { places } : {}), ...(has('groups') ? {} : { groups: NONE.standings.groups }) } }; // prettier-ignore
      }
    } else standings = { from: f.standings, to: has('standings') ? f.standings : NONE.standings };
    return {
      v: f.v,
      rev: f.rev,
      at: f.at,
      timing: f.timing,
      event: f.event,
      classes: f.classes,
      cars: !has('cars') ? NONE.cars : has('people') ? f.cars : plain(f.cars),
      slot: has('slot') ? f.slot : null,
      rotation: has('rotation') ? f.rotation : null,
      standings: standings.to,
      cells: !has('cells') ? NONE.cells : has('effects') ? f.cells : cells(f.cells)!,
      awards: has('awards') ? f.awards : NONE.awards,
      champ: has('champ') ? f.champ : null,
      feed: has('feed') ? f.feed : NONE.feed,
      practice: has('practice') ? f.practice : null,
      game: f.game && game(f.game),
      phone: has('mycard') ? mine(f) : null,
      effects: has('myrun') ? runOf(f) : null,
      asks: has('asks') ? f.asks : null,
      desk: has('desk') ? f.desk : null,
      plugins: has('plugins') && f.plugins ? views(f.plugins) : null,
      stages: next.map(x => x.to)
    };
  };
}

// ---- who gets which parts ----
const sorted = (list: Iterable<Part>): Part[] => {
  const set = new Set(list);
  return PARTS.filter(p => set.has(p));
};
/** a phone: the pages that are on; the Director pages only for a device that is logged in */
const ofPages = (pages: SF.LivePages, director: boolean): Part[] => sorted(Object.entries(PAGE).flatMap(([page, parts]) => (pages[page as SF.LivePageId] && (page !== 'director' || director) ? [...parts, ...(page === 'hall' ? HALL_LAYOUT() : [])] : []))); // prettier-ignore
/** a browser screen: what its layouts draw (null: a layout that is not there) */
const ofScreen = (screen: SF.LiveScreen, layouts: readonly (SF.WidgetLayout | null | undefined)[]): Part[] =>
  sorted([
    ...layouts.flatMap(l => (l?.widgets || []).flatMap(partsOf)),
    ...(screen.pin ? ['rastageinfo', 'rastate', 'rasplitboard'].flatMap(t => WIDGET[t]) : []),
    ...(screen.finish ? FINISH.flatMap(t => WIDGET[t]) : []),
    ...(screen.between === 'stage' ? BETWEEN.flatMap(t => WIDGET[t]) : [])
  ]);
/** the layouts a screen can show, by id */
const layoutsOf = (s: SF.LiveScreen): string[] => [...new Set([s.layout, ...(s.playlist ? s.items.map(x => x.layout) : []), ...(s.between === 'standings' ? ['rally-standings'] : [])])]; // prettier-ignore

module.exports = { carOf, pluginsOf, PARTS, PAGE, WIDGET, VALUES, FINISH, BETWEEN, partsOf, cutter, ofPages, ofScreen, layoutsOf };
export type { Part }; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
