// (2.4.0, SlotForgeRestyle.md "Find Everything") what Find (Ctrl K) searches, and how: every kind of thing of the app (drivers, cars, tracks, teams,
// rallies, rulebooks, classes, championships, layouts and the other Customization items, settings, Help and pages), each with a line of
// facts and a preview; the best match first (a whole word, the start of a word, a few letters in order, one letter wrong), the things linked to it
// (the rallies on a stage, of a driver), the count of every kind for the filter chips, and the actions of each (the first one is Enter).
// Pure: mainbar.js reads the lists and draws the panel; tests/findeverything.test.js checks this file in Node.
const FindIndexLib = (function (root: any) {
  // any: the page's window or Node's globalThis: the module is set on it by name
  'use strict';
  const norm = (s: unknown) =>
    String(s === null || s === undefined ? '' : s)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9.:]+/g, ' ')
      .trim();
  const lap = (ms: unknown) => (Number(ms) > 0 ? (Number(ms) / 1000).toFixed(3) : '');
  const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;
  const DAY: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' };
  // (2.4.0 review, speed) the date formats are made once: making one per date was most of the time of building the index (14x faster with 1000 races)
  const FMT = {
    day: new Intl.DateTimeFormat('en-GB', DAY),
    year: new Intl.DateTimeFormat('en-GB', { ...DAY, year: 'numeric' })
  };
  const dayText = (iso: string | number | Date, year?: boolean) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : (year ? FMT.year : FMT.day).format(d).replace(/,/g, '');
  };

  // the filter chips, in their order; the kinds that are not a chip of their own count under All only
  const KINDS = [
    ['all', 'All'],
    ['driver', 'Drivers'],
    ['car', 'Cars'],
    ['track', 'Stages'],
    ['team', 'Teams'],
    ['rally', 'Rallies'],
    ['run', 'Runs'],
    ['book', 'Rulebooks'],
    ['class', 'Classes'],
    ['champ', 'Championships'],
    ['custom', 'Customization'],
    ['setting', 'Settings'],
    ['help', 'Help'],
    ['page', 'Pages']
  ];
  // the groups of the list, in their order (under All)
  const GROUPS = [
    ['do', 'Do'],
    ['run', 'Cars and runs'],
    ['driver', 'Drivers'],
    ['car', 'Cars'],
    ['track', 'Stages'],
    ['team', 'Teams'],
    ['rally', 'Rallies'],
    ['book', 'Rulebooks'],
    ['class', 'Classes'],
    ['champ', 'Championships'],
    ['custom', 'Customization'],
    ['page', 'Pages'],
    ['setting', 'Settings'],
    ['help', 'Help']
  ];
  const ORDER = Object.fromEntries(GROUPS.map(([k], i) => [k, i]));
  const ICON = {
    driver: 'driver',
    car: 'car',
    track: 'pin',
    team: 'users',
    rally: 'flag',
    run: 'timing',
    book: 'rules',
    class: 'layers',
    champ: 'championship',
    custom: 'custom',
    setting: 'settings',
    help: 'info',
    page: 'arrow',
    do: 'bolt'
  };

  // an item ready to be searched: its key, its icon, its words
  function prep(it: SF.FindEntry) {
    it.key = it.kind + ':' + (it.id || it.t);
    it.icon = it.icon || (ICON as Record<string, string>)[it.kind];
    it.tn = norm(it.t);
    it.tw = it.tn.split(' ').filter(Boolean);
    it.ow = norm([it.sub, it.w, ...(it.words || [])].join(' '))
      .split(' ')
      .filter(Boolean);
    return it as SF.FindItem;
  }

  // ---- the index: one item per thing, with its words, its facts and its links ----
  // D: { drivers, slotcars, tracks, teams, championships, layouts, rowdesigns, chartdesigns, customwidgets, audiosets, imagesets, rally (the lists of
  //      home/rallyfind.ts), help: [{ id, title, note }], pages: [{ t, w, icon, go }], actions: [{ t, w, icon, id, sub }] }
  // ctx: { titleOf(e, x) }
  function build(D: any = {}, ctx: SF.FindContext = {}) {
    // any: the lists of records by kind (and Help, the pages and the actions), read loosely
    const items: SF.FindItem[] = [];
    const titleOf = (e: string, x: { name?: string }) => (ctx.titleOf ? ctx.titleOf(e, x) : x.name) || '';
    const list = (k: string) => (Array.isArray(D[k]) ? D[k].filter(x => x && x.id) : []);
    // (what rallies say about a thing: home/rallyfind.ts)
    const over = (it: SF.FindEntry): SF.FindEntry =>
      D.rally && ['track', 'driver', 'car', 'champ'].includes(it.kind)
        ? {
            ...it,
            ...root.RallyFind.facts(it.kind, it.rec, D.rally, it.more),
            ...(it.kind === 'track' ? {} : { words: it.words })
          }
        : it;
    const add = (raw: SF.FindEntry) => {
      const it = over(raw);
      if (String(it.t || '').trim() && it.t !== '(unnamed)') items.push(prep(it));
    };
    const teamOf = new Map();
    list('teams').forEach(t => (t.drivers || []).forEach((d: string) => teamOf.set(d, t)));
    const nameOf = (k: string, id: unknown) => {
      const x = list(k).find(y => y.id === id);
      return x ? titleOf(k, x) : '';
    };

    list('drivers').forEach(d => {
      const team = teamOf.get(d.id),
        more = team ? 'Team ' + team.name : '';
      add({ kind: 'driver', id: d.id, e: 'drivers', t: titleOf('drivers', d), sub: more, more, w: 'Driver', words: [d.nickname, d.callsign, team && team.name], rec: d, kicker: 'Driver' }); // prettier-ignore
    });
    list('slotcars').forEach(c => {
      const more = c.brand || c.make || '';
      add({ kind: 'car', id: c.id, e: 'slotcars', t: titleOf('slotcars', c), sub: more, more, w: 'Slotcar', words: [c.number, c.brand, c.make, c.model], rec: c, kicker: 'Slotcar' }); // prettier-ignore
    });
    list('tracks').forEach(t => add({ kind: 'track', id: t.id, e: 'tracks', t: t.name, sub: '', w: 'Stage', rec: t, kicker: 'Stage' }));
    list('teams').forEach(t => {
      const names = (t.drivers || []).map((id: string) => nameOf('drivers', id)).filter(Boolean);
      add({
        kind: 'team',
        id: t.id,
        e: 'teams',
        t: t.name,
        sub: names.length
          ? plural(names.length, 'driver') + ': ' + names.slice(0, 4).join(', ') + (names.length > 4 ? '…' : '')
          : 'no drivers yet',
        w: 'Team',
        words: names,
        rec: t,
        links: t.drivers || [],
        facts: [
          ['Drivers', names.length],
          ['Class', t.raceClass || '–']
        ],
        lines: names,
        kicker: 'Team'
      });
    });
    if (D.rally) root.RallyFind.entries(D.rally).forEach(add);
    list('championships').forEach(
      c =>
      add({ kind: 'champ', id: c.id, e: 'championships', t: c.name, sub: '', w: 'Championship', rec: c, links: (c.roster || []).map((r: { driver?: string }) => r.driver).filter(Boolean), kicker: 'Championship' }) // prettier-ignore
    );
    [
      ['layouts', 'layouts', 'Layout', 'screen'],
      ['rowdesigns', 'rows', 'Leaderboard row', 'lines'],
      ['chartdesigns', 'charts', 'Chart', 'gauge'],
      ['customwidgets', 'widgets', 'Widget', 'layers'],
      ['audiosets', 'audio', 'Audio set', 'say'],
      ['imagesets', 'images', 'Picture set', 'paint']
    ].forEach(([e, sub, what, icon]) =>
      list(e).forEach(r =>
        add({
          kind: 'custom',
          id: r.id,
          e,
          t: r.name,
          sub: [what, r.note, r.widgets ? plural(r.widgets.length, 'widget') : ''].filter(Boolean).join(' · '),
          w: 'Customization',
          icon,
          kicker: what,
          page: { tab: 'custom', customSub: sub }
        })
      )
    );
    (Array.isArray(D.help) ? D.help : []).forEach((h: { id: string; title: string; note?: string; words?: unknown[] }) =>
      add({ kind: 'help', id: h.id, t: h.title, sub: h.note || '', w: 'Help', kicker: 'Help', words: h.words })
    );
    (Array.isArray(D.pages) ? D.pages : []).forEach((p: Partial<SF.FindEntry>) =>
      add({ kind: 'page', ...p, id: p.id || p.t + '@' + (p.w || '') })
    );
    (Array.isArray(D.actions) ? D.actions : []).forEach((a: Partial<SF.FindEntry>) => add({ kind: 'do', ...a }));
    return items;
  }

  // ---- matching ----
  // the letters of a in b in order, from the first one ("clb" in "club"); one letter wrong, missing, extra or two swapped ("anan" for "anna")
  const inOrder = (a: string, b: string) => {
    if (a[0] !== b[0]) return false;
    let i = 0;
    for (const ch of b) if (ch === a[i]) i++;
    return i === a.length;
  };
  function near(a: string, b: string) {
    if (Math.abs(a.length - b.length) > 1) return false;
    const m = a.length,
      n = b.length,
      d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
    for (let j = 1; j <= n; j++) d[0][j] = j;
    for (let i = 1; i <= m; i++)
      for (let j = 1; j <= n; j++) {
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    return d[m][n] <= 1;
  }
  // how well one typed word matches: 0 not at all
  function wordScore(w: string, it: SF.FindItem) {
    let s = 0;
    for (const x of it.tw) {
      if (x === w) s = Math.max(s, 100);
      else if (x.startsWith(w)) s = Math.max(s, 80);
      else if (w.length >= 3 && x.includes(w)) s = Math.max(s, 55);
      else if (w.length >= 3 && inOrder(w, x)) s = Math.max(s, 35);
      else if (w.length >= 4 && (near(w, x) || near(w, x.slice(0, w.length)))) s = Math.max(s, 30);
    }
    if (s >= 80) return s;
    for (const x of it.ow) {
      if (x === w) s = Math.max(s, 45);
      else if (x.startsWith(w)) s = Math.max(s, 40);
      else if (w.length >= 4 && x.includes(w)) s = Math.max(s, 25);
      else if (w.length >= 5 && near(w, x)) s = Math.max(s, 15);
    }
    return s;
  }
  // every typed word is in the title itself (whole, its start or a part of it), not only in the line under it or in its other words
  const titled = (it: SF.FindItem, q: unknown) =>
    norm(q)
      .split(' ')
      .filter(Boolean)
      .every(w => it.tw.some((x: string) => x.startsWith(w) || (w.length >= 3 && x.includes(w))));
  // the score of an item for what was typed: -1 when a word is not found
  function score(it: SF.FindItem, q: unknown) {
    const n = norm(q),
      words = n.split(' ').filter(Boolean);
    if (!words.length) return 0;
    let total = 0;
    for (const w of words) {
      const s = wordScore(w, it);
      if (!s) return -1;
      total += s;
    }
    total = total / words.length;
    if (it.tn === n) total += 60;
    else if (it.tn.startsWith(n)) total += 30;
    else if (it.tn.includes(n)) total += 10;
    return total;
  }

  // ---- the search: { best, list (with their groups), counts } ----
  // o: { kind: a chip ('all' default), recent: [keys], settings: [items of the settings search], max }
  function search(
    items: SF.FindItem[],
    q: unknown,
    o: SF.FindSearchOptions = {}
  ): { best: SF.FindItem | null; list: any; counts: Record<string, number> } {
    // any: the items found, with their group (mainbar.ts keeps them in a variable typed by its first value)
    const raw = String(q || ''),
      only = /^\s*>/.test(raw),
      text = only ? raw.replace(/^\s*>/, '') : raw,
      kind = o.kind && o.kind !== 'all' ? o.kind : '';
    const pool = (only ? items.filter((x: SF.FindItem) => x.kind === 'do') : items).concat(
      only ? [] : o.settings || [],
      only ? [] : o.found || []
    );
    const counts = { all: 0 };
    // "Its rallies": the rallies linked to one thing (a track, a driver, a car, a championship), the newest first
    if (o.of && o.of.id) {
      const list = items
        .filter((x: SF.FindItem) => x.kind === 'rally' && (x.links || []).includes(o.of!.id) && (!norm(text) || score(x, text) > 0))
        .sort((a: SF.FindItem, b: SF.FindItem) => String(b.date || '').localeCompare(String(a.date || '')));
      return {
        best: list[0] || null,
        list: list.slice(0, o.max || 60).map((x: SF.FindItem) => ({ ...x, g: linkedTitle(o.of) || 'Rallies' })),
        counts: countOf(list)
      };
    }
    if (!norm(text)) {
      // nothing typed: Recent and Do; a chip lists all of its kind (the rallies newest first)
      if (kind) {
        const all = pool.filter((x: SF.FindItem) => x.kind === kind);
        all.sort((a: SF.FindItem, b: SF.FindItem) =>
          kind === 'rally' ? String(b.date || '').localeCompare(String(a.date || '')) : a.t.localeCompare(b.t)
        );
        return {
          best: all[0] || null,
          list: all.slice(0, o.max || 60).map((x: SF.FindItem) => ({ ...x, g: GROUPS.find(g => g[0] === kind)![1] })),
          counts: countOf(pool)
        };
      }
      const byKey = new Map(items.map((x: SF.FindItem): [string, SF.FindItem] => [x.key, x]));
      // (a record that is gone is left out; a setting is kept as it was opened)
      const recent = (only ? [] : o.recent || [])
        .map((r: string | SF.FindItem) =>
          typeof r === 'string' ? byKey.get(r) : r && (byKey.get(r.key) || (r.kind === 'setting' && r.setting ? r : null))
        )
        .filter((x: SF.FindItem | null | undefined) => x && x.t) as SF.FindItem[];
      const dos = pool.filter((x: SF.FindItem) => x.kind === 'do');
      const list = [
        ...recent.slice(0, 6).map((x: SF.FindItem) => ({ ...x, g: 'Recent' })),
        ...dos.map((x: SF.FindItem) => ({ ...x, g: 'Do' }))
      ];
      return { best: list[0] || null, list, counts: countOf(pool) };
    }
    // what has the words in its own title comes first, whatever kind it is; the rest follows under More
    const hits: { x: SF.FindItem; s: number; own: boolean }[] = [];
    pool.forEach((x: SF.FindItem) => {
      const s = ['setting', 'run'].includes(x.kind) && x.score !== undefined ? x.score : score(x, text);
      const own = x.kind === 'run' || titled(x, text); // (a run was looked up for what was typed)
      if (s > 0 && (own || !o.titles)) hits.push({ x, s, own });
    });
    hits.sort(
      (a, b) =>
        Number(b.own) - Number(a.own) ||
        b.s - a.s ||
        (a.x.kind === 'rally' && b.x.kind === 'rally'
          ? String(b.x.date || '').localeCompare(String(a.x.date || ''))
          : ORDER[a.x.kind] - ORDER[b.x.kind])
    );
    hits.forEach(h => {
      counts.all++;
      (counts as Record<string, number>)[h.x.kind] = ((counts as Record<string, number>)[h.x.kind] || 0) + 1;
    });
    const shown = kind ? hits.filter(h => h.x.kind === kind) : hits;
    if (!shown.length) return { best: null, list: [], counts };
    const best = shown[0].x;
    const out = [{ ...best, g: 'Best match' }];
    const used = new Set([best.key]);
    // the things linked to the best match: the rallies on a stage, of a driver or a car, of a championship; the drivers of a team
    if (!kind || kind === 'rally') {
      const linked = linkedOf(items, best).filter((x: SF.FindItem) => !used.has(x.key));
      if (linked.length) {
        const g = linkedTitle(best);
        linked.slice(0, kind ? 30 : 4).forEach((x: SF.FindItem) => {
          used.add(x.key);
          out.push({ ...x, g });
        });
      }
    }
    const per = {};
    const more = !kind && shown[0].own ? 'More' : '';
    shown.forEach(({ x, own }) => {
      if (used.has(x.key)) return;
      (per as Record<string, number>)[x.kind] = ((per as Record<string, number>)[x.kind] || 0) + 1;
      if (!kind && (per as Record<string, number>)[x.kind] > (x.kind === 'rally' ? 4 : 5)) return;
      if (kind && (per as Record<string, number>)[x.kind] > (o.max || 60)) return;
      used.add(x.key);
      out.push({ ...x, g: more && !own ? more : (GROUPS.find(g => g[0] === x.kind) || ['', 'More'])[1] });
    });
    // under All the groups follow each other in the order of GROUPS (what only mentions the words last, under More), after the best match and its links
    const lt = linkedTitle(best),
      head = out.filter(x => x.g === 'Best match' || (lt && x.g === lt)),
      rest = out.filter(x => !head.includes(x));
    rest.sort((a, b) => Number(a.g === more) - Number(b.g === more) || ORDER[a.kind] - ORDER[b.kind]);
    return { best, list: [...head, ...rest], counts };
  }
  const countOf = (pool: SF.FindItem[]) => {
    const c = { all: pool.length };
    pool.forEach((x: SF.FindItem) => ((c as Record<string, number>)[x.kind] = ((c as Record<string, number>)[x.kind] || 0) + 1));
    return c;
  };
  function linkedOf(items: SF.FindItem[], best: SF.FindItem | null | undefined) {
    if (!best) return [];
    if (best.kind === 'team') return items.filter((x: SF.FindItem) => x.kind === 'driver' && (best.links || []).includes(x.id));
    if (best.kind === 'driver') {
      const teams = items.filter((x: SF.FindItem) => x.kind === 'team' && (x.links || []).includes(best.id));
      const champs = items.filter((x: SF.FindItem) => x.kind === 'champ' && (x.links || []).includes(best.id));
      return [...teams, ...champs, ...driven(items, best.id)];
    }
    if (['track', 'car', 'champ'].includes(best.kind)) return driven(items, best.id);
    return [];
  }
  // the rallies of a thing, the newest first
  const driven = (items: SF.FindItem[], id: unknown) =>
    items
      .filter((x: SF.FindItem) => x.kind === 'rally' && (x.links || []).includes(id))
      .sort((a: SF.FindItem, b: SF.FindItem) => String(b.date || '').localeCompare(String(a.date || '')));
  const LINKED = { track: 'Rallies on ', car: 'Rallies with ', champ: 'Rallies of ', driver: 'With ', team: 'Drivers of ' };
  const linkedTitle = (best: Pick<SF.FindItem, 'kind' | 't'> | null | undefined) => {
    const words = best && (LINKED as Record<string, string>)[best.kind];
    return words ? words + best.t : '';
  };

  // ---- the actions of an item: [{ id, label, icon }], the first one is Enter ----
  function actionsOf(it: SF.FindItem | null | undefined) {
    if (!it) return [];
    const rallies = { id: 'rallies', label: 'Its rallies', icon: 'flag' };
    switch (it.kind) {
      case 'driver':
        return [
          { id: 'edit', label: 'Edit the driver', icon: 'driver' },
          { ...rallies, label: 'Their rallies' }
        ];
      case 'car':
        return [{ id: 'edit', label: 'Edit the car', icon: 'car' }, rallies];
      case 'track':
        return [{ id: 'edit', label: 'Edit the stage', icon: 'pin' }, rallies];
      case 'team':
        return [{ id: 'edit', label: 'Edit the team', icon: 'users' }];
      case 'rally':
        return [
          ...(it.started ? [{ id: 'results', label: 'Its results', icon: 'board' }] : []),
          { id: 'edit', label: 'Open the rally', icon: 'setup' },
          { id: 'home', label: 'Put it on Home', icon: 'home' }
        ];
      case 'run':
        return it.started ? [{ id: 'results', label: 'Show it in the results', icon: 'board' }] : [{ id: 'edit', label: 'Open the rally', icon: 'setup' }]; // prettier-ignore
      case 'book':
        return [{ id: 'edit', label: 'Open the rulebook', icon: 'rules' }];
      case 'class':
        return [{ id: 'edit', label: 'Edit the class', icon: 'layers' }];
      case 'champ':
        return [
          { id: 'standings', label: 'The standings', icon: 'championship' },
          { id: 'edit', label: 'Edit the championship', icon: 'setup' },
          rallies
        ];
      case 'custom':
        return [{ id: 'edit', label: 'Edit it', icon: it.icon || 'sliders' }];
      case 'help':
        return [{ id: 'open', label: 'Read it in Help', icon: 'info' }];
      case 'do':
        return [{ id: 'open', label: it.t, icon: it.icon }];
      default:
        return [{ id: 'open', label: 'Open', icon: 'arrow' }];
    }
  }

  // ---- Recent: the last things opened (the newest first, each once) ----
  const RECENT_MAX = 8;
  function remember(list: unknown, it: SF.FindItem | null | undefined) {
    if (!it || !it.key || it.kind === 'do') return Array.isArray(list) ? list : [];
    const keep: Partial<SF.FindItem> = { key: it.key, kind: it.kind, t: it.t, w: it.w, icon: it.icon };
    if (it.kind === 'setting') keep.setting = it.setting;
    if (it.kind === 'page') keep.go = it.go;
    return [keep, ...(Array.isArray(list) ? list : []).filter(x => x && x.key !== it.key)].slice(0, RECENT_MAX);
  }

  const api = {
    KINDS,
    GROUPS,
    ICON,
    norm,
    prep,
    lap,
    build,
    score,
    search,
    actionsOf,
    remember,
    linkedOf,
    near,
    inOrder,
    dayText
  };
  root.FindIndex = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var FindIndex: typeof FindIndexLib;
