// (2.4.0, SlotForgeRestyle.md "Garage") the Database lists of stages, drivers, teams and cars: a card that says what a thing is at a glance (a car drawn
// in its livery with its number, a driver's helmet and callsign, a stage drawn by its type), its figures from the rallies, the filters and the sorts of the
// Control Strip, the rows of the list, the empty card, the gearing of a car worked out, and a club list read from a CSV file.
// Pure: it makes text and numbers only, so it can be tested without a screen. renderer/database/manager.js draws it and wires the buttons.
const GarageLib = (function (root: any) {
  // any: the page's window (or Node's globalThis), read for the sibling modules by name
  'use strict';
  const esc = (v: unknown) =>
    String(v ?? '').replace(
      /[&<>"']/g,
      c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]
    );
  const LANES = ['#e5484d', '#3b82f6', '#f5c211', '#3ecf8e', '#a855f7', '#f97316', '#14b8a6', '#ec4899'];
  // the colours a car can be painted in when nothing is set: from the words of its livery, or one made from its name
  const WORDS = [
    ['red', '#d92d20'],
    ['rosso', '#d92d20'],
    ['blue', '#1f6feb'],
    ['gulf', '#7cc4e8'],
    ['green', '#0f9d58'],
    ['yellow', '#f5c211'],
    ['orange', '#f97316'],
    ['white', '#eeeeee'],
    ['silver', '#b8bec7'],
    ['black', '#22262c'],
    ['purple', '#7c3aed'],
    ['pink', '#ec4899'],
    ['gold', '#d4a017']
  ];
  const PAINT = ['#1f6feb', '#d92d20', '#0f9d58', '#f97316', '#7c3aed', '#14b8a6', '#d4a017', '#eeeeee', '#4d8fd6', '#e11d2e'];
  const hash = (t: unknown) => {
    let n = 0;
    for (const ch of String(t || '')) n = (n * 31 + ch.charCodeAt(0)) >>> 0;
    return n;
  };
  const isColor = (c: unknown) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);
  // the light letters or the dark ones on a colour
  const light = (c: string) => {
    const n = parseInt(c.slice(1), 16);
    return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 170;
  };
  // [body, stripe] of a car: the colours chosen for it, else the colour words of its livery, else one from its name
  function carColors(car: SF.Slotcar | null | undefined, colors: unknown) {
    const own = (Array.isArray(colors) ? colors : []).filter(isColor);
    if (own.length) return [own[0], own[1] || (light(own[0]) ? '#22262c' : '#ffffff')];
    const words = String((car && car.livery) || '').toLowerCase(),
      found = WORDS.filter(([w]) => words.includes(w)).map(([, c]) => c);
    if (found.length) return [found[0], found[1] || (light(found[0]) ? '#22262c' : '#ffffff')];
    const body = PAINT[hash(car && (car.id || car.name)) % PAINT.length];
    return [body, light(body) ? '#e11d2e' : '#ffffff'];
  }
  // the race number of a car: its own, or the "#18" at the end of its name
  function numberOf(car: Partial<Pick<SF.Slotcar, 'number' | 'name'>> | null | undefined, title: unknown) {
    const own = String((car && car.number) ?? '').trim();
    if (own) return own.slice(0, 3);
    const m = /#\s*(\d{1,3})\b/.exec(String(title || (car && car.name) || ''));
    return m ? m[1] : '';
  }
  // a slot car seen from above, in its livery, with its number on the roundel
  function carSvg(colors: string[], number: string, key = 'c') {
    const [body, stripe] = colors,
      g = 'gx' + (hash(key + body + number) % 1e6);
    return `<svg viewBox="0 0 220 124" aria-hidden="true" class="gx-carsvg"><defs><linearGradient id="${g}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${body}"/><stop offset="1" stop-color="${body}" stop-opacity=".72"/></linearGradient></defs><path d="M0 62h220" stroke="currentColor" stroke-opacity=".08" stroke-width="30"/><path d="M0 62h220" stroke="currentColor" stroke-opacity=".18" stroke-width="1.5" stroke-dasharray="6 8"/><rect x="52" y="30" width="18" height="12" rx="3" fill="#111"/><rect x="52" y="82" width="18" height="12" rx="3" fill="#111"/><rect x="146" y="28" width="22" height="14" rx="3" fill="#111"/><rect x="146" y="82" width="22" height="14" rx="3" fill="#111"/><path d="M34 62c0-14 10-24 30-26l60-3c22-1 40 2 58 8 8 3 12 10 12 21s-4 18-12 21c-18 6-36 9-58 8l-60-3c-20-2-30-12-30-26z" fill="url(#${g})" stroke="#000" stroke-opacity=".25"/><path d="M34 62h160" stroke="${stripe}" stroke-opacity=".85" stroke-width="7"/><path d="M96 44c8-3 26-4 38-2 6 1 9 10 9 20s-3 19-9 20c-12 2-30 1-38-2-3-5-4-11-4-18s1-13 4-18z" fill="#0d1117" fill-opacity=".82"/>${number ? `<circle cx="166" cy="62" r="13" fill="#fff"/><text x="166" y="67" text-anchor="middle" font-family="'SF Roboto Mono',Consolas,monospace" font-weight="700" font-size="${number.length > 2 ? 11 : 14}" fill="#111">${esc(number)}</text>` : ''}<rect x="26" y="50" width="6" height="24" rx="2" fill="#2a2f36"/></svg>`;
  }
  // a track drawn as an oval with its lanes in the lane colours (up to 8) and the start line
  function trackSvg(lanes: unknown) {
    const n = Math.min(8, Math.max(1, Math.floor(Number(lanes)) || 1)),
      w = 220,
      h = 124,
      gap = Math.min(7, 30 / n);
    return `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true" class="gx-tracksvg"><rect x="24" y="18" width="${w - 48}" height="${h - 36}" rx="${(h - 36) / 2}" fill="none" stroke="currentColor" stroke-opacity=".12" stroke-width="${n * gap + 10}"/>${Array.from(
      { length: n },
      (_, k) => {
        const o = (k - (n - 1) / 2) * gap;
        return `<rect x="${24 - o}" y="${18 - o}" width="${w - 48 + 2 * o}" height="${h - 36 + 2 * o}" rx="${(h - 36) / 2 + o}" fill="none" stroke="${LANES[k]}" stroke-width="1.8"/>`;
      }
    ).join(
      ''
    )}<path d="M${w / 2} ${18 - (n * gap) / 2 - 4}v${n * gap + 8}" stroke="currentColor" stroke-width="2.5" stroke-dasharray="2 2"/></svg>`;
  }
  // the colour of a driver: their own, else one of the lane colours made from their name; and the helmet picture that goes with it
  function driverColor(d: any) {
    // any: a driver, or nothing (its colour is read after isColor)
    return isColor(d && d.color) ? d.color : LANES[hash(d && (d.id || d.name)) % LANES.length];
  }
  function helmetOf(d: Partial<SF.Driver>) {
    const c = driverColor(d).toLowerCase(),
      at = LANES.indexOf(c);
    if (at >= 0) return at + 1;
    // the nearest lane colour
    const rgb = (x: string) => [parseInt(x.slice(1, 3), 16), parseInt(x.slice(3, 5), 16), parseInt(x.slice(5, 7), 16)];
    const [r, g, b] = rgb(c);
    let best = 0,
      gapBest = Infinity;
    LANES.forEach((l, i) => {
      const [R, G, B] = rgb(l),
        gap = (R - r) ** 2 + (G - g) ** 2 + (B - b) ** 2;
      if (gap < gapBest) {
        gapBest = gap;
        best = i;
      }
    });
    return best + 1;
  }
  const short = (name: unknown) => {
    const p = String(name || '')
      .trim()
      .split(/\s+/);
    return p.length > 1 ? `${p[0]} ${p[p.length - 1][0]}.` : p[0] || '';
  };
  const lap = (ms: number) => {
    if (!(ms > 0)) return '';
    const s = ms / 1000;
    return s < 60 ? s.toFixed(3) : `${Math.floor(s / 60)}:${(s % 60).toFixed(3).padStart(6, '0')}`;
  };
  // (made once: a list writes hundreds of them)
  const WHOLE = new Intl.NumberFormat('en-US'),
    DAY_MONTH = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
  const day = (iso: string) => {
    const t = Date.parse(iso);
    return Number.isFinite(t) ? DAY_MONTH.format(t) : '';
  };
  const count = (n: unknown) => WHOLE.format(Number(n || 0));
  // the availability of a car in three words; any other text is kept as it is
  const AVAILABLE = ['Available', 'Kept for one driver', 'Out for repair'];
  const canRace = (car: SF.Slotcar | null | undefined) => {
    const a = String((car && car.availability) || '').trim();
    return !a || /^avail/i.test(a);
  };
  // ---- filters and sorts of the Control Strip ----
  // [id, label, test(item, ctx)] for each list; a filter with nothing in it is left out (All stays)
  // (what the cards of a list know of its items: database/garageactions.ts garageContext; a filter is [id, label, test, tone, colour])
  type GarageCtx = ReturnType<typeof garageContext>;
  type GarageFilterDef = [string, string, (i: any, c: GarageCtx) => boolean, string?, string?]; // any: a record of the list (each test reads its own kind)
  const FILTERS: Record<string, GarageFilterDef[]> = {
    slotcars: [
      ['all', 'All', () => true],
      ['rtr', 'Ready to run', (i: SF.Slotcar) => i.rtr === 'yes'],
      ['none', 'No class', (i: SF.Slotcar, c: GarageCtx) => !c.classOf(i), 'amber'],
      ['due', 'Service due', (i: SF.Slotcar, c: GarageCtx) => c.due(i), 'amber'],
      ['off', 'Not available', (i: SF.Slotcar, c: GarageCtx) => !canRace(i) && !c.archived(i)],
      ['archived', 'Archived', (i: SF.Slotcar, c: GarageCtx) => c.archived(i)]
    ],
    drivers: [
      ['racing', 'Racing', (i: SF.Driver) => !i.retired],
      ['junior', 'Junior', (i: SF.Driver, c: GarageCtx) => c.junior(i)],
      ['retired', 'Retired', (i: SF.Driver) => !!i.retired],
      ['all', 'All', () => true]
    ],
    tracks: [
      ['all', 'All', () => true],
      ['tonight', 'Tonight', (i: SF.RecordBase, c: GarageCtx) => !!c.stage(i)?.tonight],
      ...(['lapLoop', 'pointToPoint', 'crossover', 'longLoop'] as const).map((k, n): GarageFilterDef => [
        k,
        ['Lap loop', 'Point-to-point', 'Crossover', 'Long loop'][n],
        (i: SF.RecordBase, c: GarageCtx) => c.stage(i)?.cfg.type === k
      ]),
      ['unmapped', 'Not mapped', (i: SF.RecordBase, c: GarageCtx) => !!c.stage(i)?.missing, 'amber']
    ],
    teams: [['all', 'All', () => true]]
  };
  // (the cars: a chip for every class that has one, after All)
  const defsOf = (e: string, ctx: GarageCtx): GarageFilterDef[] => {
    const list = FILTERS[e] || FILTERS.teams;
    if (e !== 'slotcars') return list;
    const ids = (ctx.classes || []).map((k): GarageFilterDef => ['class:' + k.id, String(k.name || 'Class'), (i: SF.Slotcar) => i.raceClass === k.id, '', k.color]); // prettier-ignore
    return [list[0], ...ids, ...list.slice(1)];
  };
  function filters(e: string, items: any, ctx: any): SF.GarageFilter[] {
    // any: the records of the list, each read by the fields of its kind; any: garageContext's answers (the manager passes them as possibly null)
    const list = defsOf(e, ctx);
    return list
      .map(([id, label, test, tone, colour]) => ({
        id,
        label,
        tone: tone || '',
        ...(colour ? { colour } : {}),
        n: items.filter((i: any) => test(i, ctx)).length // any: a record of the list
      }))
      .filter((f: SF.GarageFilter) => f.n > 0 || f.id === 'all' || f.id === list[0][0]);
  }
  function filterItems(e: string, id: string, items: any, ctx: any) {
    // any: the records of the list, as in filters; any: garageContext's answers, as in filters
    const f = defsOf(e, ctx).find(x => x[0] === id);
    return f ? items.filter((i: any) => f[2](i, ctx)) : items; // any: a record of the list
  }
  const SORTS = {
    slotcars: [
      ['name', 'Name'],
      ['runs', 'Most runs'],
      ['wins', 'Most stage wins'],
      ['gap', 'Closest to the winner'],
      ['recent', 'Driven lately']
    ],
    drivers: [
      ['name', 'Name'],
      ['wins', 'Most stage wins'],
      ['class', 'Most class wins'],
      ['events', 'Most rallies'],
      ['gap', 'Closest to the winner'],
      ['recent', 'Driven lately']
    ],
    tracks: [
      ['tonight', 'Tonight first'],
      ['name', 'Name'],
      ['runs', 'Most runs'],
      ['length', 'Longest']
    ],
    teams: [
      ['name', 'Name'],
      ['wins', 'Most stage wins']
    ]
  };
  // sorted: the name order of the database stays for 'name' and breaks every tie
  function sortItems(e: string, key: string, items: any, ctx: any) {
    // any: the records of the list, as in filters; any: garageContext's answers, as in filters
    if (key === 'name' || !((SORTS as Record<string, string[][]>)[e] || []).some((s: string[]) => s[0] === key)) return items;
    const st = (i: any) => ctx.stat(i) || {}; // any: a record of the list
    const by = (
      {
        runs: (i: any) => -(st(i).runs || 0), // any: a record of the list
        wins: (i: any) => -(st(i).stageWins || 0), // any: a record of the list
        class: (i: any) => -(st(i).classWins || 0), // any: a record of the list
        events: (i: any) => -(st(i).events || 0), // any: a record of the list
        gap: (i: any) => st(i).gapUs ?? Infinity, // any: a record of the list
        recent: (i: any) => -(st(i).lastWall || 0), // any: a record of the list
        tonight: (i: any) => ctx.stage(i)?.tonight?.stage ?? 1e6, // any: a record of the list
        length: (i: any) => -(Number(i.length) || 0) // any: a record of the list
      } as Record<string, (i: unknown) => number>
    )[key];
    return items
      .map((i: unknown, n: number) => [i, n])
      .sort((a: [unknown, number], b: [unknown, number]) => (by(a[0]) === by(b[0]) ? a[1] - b[1] : by(a[0]) - by(b[0])))
      .map((x: [unknown, number]) => x[0]);
  }
  // the page of a long list that is shown: the cars 48 at a time, the others 100. A page past the end is the last one.
  function pageOf<T>(e: string, list: T[], index: number) {
    const size = e === 'slotcars' ? 48 : 100,
      of = Math.max(1, Math.ceil(list.length / size)),
      at = Math.max(0, Math.min(index, of - 1));
    return { rows: list.slice(at * size, (at + 1) * size), index: at, of, from: at * size + 1 };
  }
  // ---- the figures under a card, the lines on top, the empty card ----
  const ic = (d: string, s = 14) =>
    `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const ICON = {
    edit: ic('<path d="M4 20h4L19 9l-4-4L4 16z"/>'),
    more: ic('<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>', 16),
    wrench: ic('<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L4 17l3 3 5.3-5.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.5-.5-.5-2.5z"/>', 12),
    oval: ic('<path d="M5 12a7 5 0 1 0 14 0a7 5 0 1 0-14 0"/>'),
    beam: ic('<path d="M4 5v14M20 5v14M4 12h3M10 12h4M17 12h3"/>'),
    team: ic(
      '<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14c2.8 0 5 2.2 5 5"/>',
      34
    ),
    driver: ic('<circle cx="12" cy="9" r="5"/><path d="M7 9h10M4 21c1-4 4-6 8-6s7 2 8 6"/>', 34),
    car: ic('<path d="M3 14l2-5h14l2 5v4H3z"/><circle cx="7.5" cy="18" r="1.8"/><circle cx="16.5" cy="18" r="1.8"/>', 34),
    track: ic('<path d="M5 12a7 5 0 1 0 14 0a7 5 0 1 0-14 0"/><path d="M12 5v3"/>', 34)
  };
  const stat = (label: string, value: unknown, cls = '') =>
    `<div><small>${label}</small><b class="${value ? cls : 'none'}">${value ? esc(value) : '—'}</b></div>`;
  // the three figures of a card, and the line over the name. A stage win is purple, a record gold.
  const HEADS_OF: Record<string, string[]> = {
    slotcars: ['Runs', 'Stage wins', 'Max times'],
    drivers: ['Stage wins', 'Class wins', 'Rallies'],
    tracks: ['Record', 'Runs', 'Length'],
    teams: ['Drivers', 'Stage wins', 'Class wins']
  };
  function figures(e: string, i: any, ctx: Pick<GarageCtx, 'stat' | 'title' | 'stage' | 'drivers' | 'junior'>): SF.GarageFigures {
    // any: a record of the list (a car, a driver, a stage or a team), read by the fields of its kind
    const s = ctx.stat(i),
      n = (v: number | undefined, all = s?.runs) => (all ? count(v) : ''),
      row = (...v: (string | string[])[]) => v.map((x, k): [string, string, string?] => [HEADS_OF[e][k], ...((Array.isArray(x) ? x : [x]) as [string, string?])]); // prettier-ignore
    if (e === 'slotcars')
      return {
        // (who drove it; before its first run what it is)
        eye: ctx.drivers(i).join(' · ') || [i.maker || i.manufacturer || i.brand, i.scale].filter(Boolean).join(' · '),
        stats: row(n(s?.runs), [n(s?.stageWins), s?.stageWins ? 'fl' : ''], n(s?.maxTimes))
      };
    if (e === 'drivers') {
      const born = /^(\d{4})/.exec(String(i.dateOfBirth || '')),
        eye = `Driver${born && ctx.junior(i) ? ' · born ' + born[1] : ''}`; // (that the driver is a junior is the badge)
      return {
        eye: i.nickname ? `“${i.nickname}” · ${eye}` : eye,
        stats: row([n(s?.stageWins), s?.stageWins ? 'fl' : ''], n(s?.classWins), n(s?.events))
      };
    }
    if (e === 'tracks') {
      const x = ctx.stage(i);
      return { eye: x?.line || 'Stage', stats: row([x?.record || '', 'gold'], n(s?.runs), x?.length || '') };
    }
    const members = Array.isArray(i.drivers) ? i.drivers.length : 0;
    return {
      eye: members ? `${members} ${members === 1 ? 'driver' : 'drivers'}` : 'No drivers yet',
      stats: row(members ? String(members) : '', [n(s?.stageWins), s?.stageWins ? 'fl' : ''], n(s?.classWins))
    };
  }
  // the badges on the picture, from the left; `end`: at the right end
  function badges(e: string, i: any, ctx: GarageCtx): SF.GarageBadge[] {
    // any: a record of the list, as in figures
    const out: (SF.GarageBadge | null)[] = [];
    if (e === 'slotcars') {
      const c = ctx.classOf(i);
      out.push(
        c
          ? { text: String(c.name || 'Class'), tone: 'cls', colour: c.color, mark: root.RallyArt ? root.RallyArt.mark(c) : '' }
          : { text: 'No class', tone: '' }
      );
      if (i.rtr === 'yes') out.push({ text: 'RTR', tone: '', title: 'Ready to run' });
      out.push(
        ctx.archived(i)
          ? { text: 'Archived', tone: 'off', end: true }
          : ctx.due(i)
            ? { text: 'Service due', tone: 'due', end: true }
            : !canRace(i)
              ? { text: String(i.availability).trim(), tone: 'off', end: true }
              : null
      );
    }
    if (e === 'drivers') {
      if (ctx.junior(i)) out.push({ text: 'Junior', tone: 'jr' });
      for (const t of String(i.tags || '').split(/[,;]/)) if (t.trim()) out.push({ text: t.trim(), tone: '' });
      if (String(i.club || '').trim()) out.push({ text: String(i.club).trim(), tone: '' });
      if (i.retired) out.push({ text: 'Retired', tone: 'off', end: true });
      else if (!ctx.stat(i)?.runs) out.push({ text: 'No runs yet', tone: '', end: true });
    }
    if (e === 'tracks') {
      const x = ctx.stage(i);
      if (x) {
        out.push({ text: x.surface, tone: '' });
        out.push(x.missing ? { text: x.missing, tone: 'due plain', title: x.why } : x.device ? { text: x.device, tone: '' } : null);
        if (x.tonight) out.push({ text: String(x.tonight.stage), tone: 'num', colour: x.colour, end: true, title: `Stage ${x.tonight.stage} of ${x.tonight.name}` }); // prettier-ignore
      }
    }
    return out.filter((b): b is SF.GarageBadge => !!b);
  }
  const badge = (b: SF.GarageBadge, first: boolean) =>
    b.tone === 'num'
      ? `<span class="gx-num${first ? ' end' : ''}" style="--sc:${esc(b.colour)}" title="${esc(b.title)}">${esc(b.text)}</span>`
      : `<span class="gx-badge${first ? ' end' : ''}${b.tone ? ' ' + b.tone : ''}"${b.colour ? ` style="--cc:${esc(b.colour)}"` : ''}${b.title ? ` title="${esc(b.title)}"` : ''}>${b.tone === 'due' ? ICON.wrench : ''}${b.mark || ''}${esc(b.text)}</span>`;
  const badgesHtml = (list: SF.GarageBadge[]) =>
    list.length ? `<div class="gx-badges">${list.map((b, n) => badge(b, !!b.end && !list[n - 1]?.end)).join('')}</div>` : '';
  // the picture of a card: the item's own photo (picture is HTML made by the page), else its drawing
  function pictureOf(e: string, i: any, ctx: GarageCtx, picture: string | undefined) {
    // any: a record of the list, as in figures
    if (picture) return picture;
    if (e === 'slotcars') return carSvg(carColors(i, ctx.colors(i)), numberOf(i, ctx.title(i)), i.id);
    if (e === 'tracks') return ctx.stage(i)?.art || trackSvg(i.lanes);
    if (e === 'drivers') {
      const cs = String(i.callsign || '').trim();
      return `<div class="gx-helm"><img src="avatars/Lane${helmetOf(i)}.png" alt=""><div class="gx-cs"><b class="${cs ? '' : 'ghost'}">${esc((cs || String(i.name || '?').replace(/\s+/g, '')).slice(0, 3).toUpperCase())}</b>${i.flag ? `<span class="gx-flag"><span class="fi fi-${esc(String(i.flag).toLowerCase())}"></span>${esc(String(i.flag).toUpperCase())}</span>` : ''}</div></div>`;
    }
    return `<span class="gx-icon-big">${ICON.team}</span>`;
  }
  // a card: picture (with badges), the line over the name, the name in Barlow, three figures, extra rows chosen in View settings, the foot
  function cardHtml(e: string, i: any, ctx: any, o: SF.GarageCardOptions = {}) {
    // any: a record of the list, as in figures; any: garageContext's answers, as in filters
    const t = ctx.title(i),
      f = figures(e, i, ctx),
      color = e === 'drivers' ? driverColor(i) : '',
      on = e === 'tracks' ? ctx.stage(i)?.tonight && ctx.stage(i).colour : '';
    return `<article class="gx-card${ctx.archived(i) || i.retired ? ' dim' : ''}${on ? ' ev' : ''}" data-view="${esc(i.id)}" tabindex="0" aria-label="View ${esc(t)}"${color ? ` style="--c:${color}"` : on ? ` style="--sc:${esc(on)}"` : ''}><div class="gx-pic${o.picture ? ' photo' : ''}">${pictureOf(e, i, ctx, o.picture)}${color ? '<span class="gx-line"></span>' : ''}${badgesHtml(badges(e, i, ctx))}</div>
<div class="gx-body">${f.eye ? `<span class="gx-eye">${esc(f.eye)}</span>` : ''}<h3>${o.logo || ''}${esc(t)}</h3>${o.mark || ''}<div class="gx-stats">${f.stats.map(([a, b, c]) => stat(a, b, c)).join('')}</div>${o.details || ''}</div>
<div class="gx-foot"><button class="btn sm" type="button" data-edit="${esc(i.id)}">${ICON.edit}Edit</button>${e === 'tracks' ? `<button class="btn sm ghost" type="button" data-test="${esc(i.id)}">${ICON.beam}Test</button>` : ''}<button class="btn sm ghost icon gx-more" type="button" data-more="${esc(i.id)}" aria-haspopup="menu" aria-label="More for ${esc(t)}" title="More">${ICON.more}</button></div></article>`;
  }
  // the head of the list view and a row: a tick, a small picture, the name, the figures, the extra columns, the buttons
  function rowHead(e: string, cols: { label: string }[], all: boolean) {
    const heads = HEADS_OF[e] || HEADS_OF.teams;
    return `<div class="gx-tr h" role="row"><span><input type="checkbox" class="gx-cb" data-pick-all aria-label="Choose all on this page"${all ? ' checked' : ''}></span><span></span><span>Name</span>${cols.map((c: { label: string }) => `<span>${esc(c.label)}</span>`).join('')}${heads.map(a => `<span>${a}</span>`).join('')}<span></span></div>`;
  }
  function rowHtml(e: string, i: any, ctx: any, o: SF.GarageCardOptions = {}) {
    // any: a record of the list, as in figures; any: garageContext's answers, as in filters
    const t = ctx.title(i),
      f = figures(e, i, ctx);
    const thumb =
      o.picture ||
      (e === 'drivers'
        ? `<img src="avatars/Lane${helmetOf(i)}.png" alt="" class="gx-thhelm">`
        : e === 'slotcars'
          ? carSvg(carColors(i, ctx.colors(i)), numberOf(i, t), i.id + 'r')
          : e === 'tracks'
            ? ctx.stage(i)?.art || trackSvg(i.lanes)
            : ICON.team);
    const chips = badges(e, i, ctx).map(b => ` <i class="chip${b.tone ? ' ' + b.tone : ''}"${b.colour ? ` style="--cc:${esc(b.colour)};--sc:${esc(b.colour)}"` : ''}>${b.mark || ''}${esc(b.text)}</i>`); // prettier-ignore
    return `<div class="gx-tr${o.picked ? ' sel' : ''}${ctx.archived(i) || i.retired ? ' dim' : ''}" role="row" data-view="${esc(i.id)}" tabindex="0" aria-label="View ${esc(t)}"><span><input type="checkbox" class="gx-cb" data-pick="${esc(i.id)}" aria-label="Choose ${esc(t)}"${o.picked ? ' checked' : ''}></span><span class="th">${thumb}</span><span class="n"><b>${o.logo || ''}${esc(t)}</b><small>${esc(f.eye)}${chips.join('')}</small></span>${(o.cells || []).map((c: string) => `<span class="x">${c}</span>`).join('')}${f.stats.map(([, v, c]) => `<span class="m${v ? (c ? ' ' + c : '') : ' none'}">${v ? esc(v) : '—'}</span>`).join('')}<span class="acts"><button class="btn sm" type="button" data-edit="${esc(i.id)}">${ICON.edit}Edit</button><button class="btn sm ghost icon gx-more" type="button" data-more="${esc(i.id)}" aria-haspopup="menu" aria-label="More for ${esc(t)}" title="More">${ICON.more}</button></span></div>`;
  }
  // the line under the title: what is in the list, in figures
  function summary(e: string, items: any, ctx: any) {
    // any: the records of the list, as in filters; any: garageContext's answers, as in filters
    const parts = [];
    const n = (v: unknown, what: string) => parts.push(`<span><b>${esc(v)}</b>${esc(what)}</span>`);
    const runs = items.reduce((a: number, i: any) => a + (ctx.stat(i)?.runs || 0), 0); // any: a record of the list
    if (e === 'slotcars') {
      n(count(items.length), items.length === 1 ? 'car' : 'cars');
      if (runs) n(count(runs), 'stage runs');
      for (const c of ctx.classes || []) {
        const k = items.filter((i: any) => i.raceClass === c.id).length; // any: a record of the list
        if (k) n(count(k), c.name);
      }
      const none = items.filter((i: any) => !ctx.classOf(i)).length; // any: a record of the list
      if (none) parts.push(`<span class="due"><b>${none}</b>without a class</span>`);
      const due = items.filter((i: any) => ctx.due(i)).length; // any: a record of the list
      if (due) parts.push(`<span class="due"><b>${due}</b>due for a service</span>`);
    } else if (e === 'drivers') {
      n(count(items.length), items.length === 1 ? 'driver' : 'drivers');
      const jr = items.filter((i: any) => ctx.junior(i)).length; // any: a record of the list
      if (jr) n(count(jr), jr === 1 ? 'junior' : 'juniors');
      const drove = items.filter((i: any) => ctx.stat(i)?.lastWall >= ctx.now - 30 * 864e5).length; // any: a record of the list
      if (drove) n(count(drove), 'drove this month');
    } else if (e === 'tracks') {
      n(count(items.length), items.length === 1 ? 'stage' : 'stages');
      if (runs) n(count(runs), 'timed runs');
      const tonight = items.filter((i: any) => ctx.stage(i)?.tonight).length, // any: a record of the list
        open = items.filter((i: any) => ctx.stage(i)?.missing).length; // any: a record of the list
      if (tonight) n(count(tonight), "in tonight's rally");
      if (open) parts.push(`<span class="due"><b>${open}</b>with a role not mapped</span>`);
    } else n(count(items.length), items.length === 1 ? 'team' : 'teams');
    return `<div class="gx-sum">${parts.join('')}</div>`;
  }
  const EMPTY = {
    slotcars: [
      'car',
      'No cars yet',
      'Add the cars of your club: what they are, their class and how they look. Their stage runs, stage wins and best times come from your rallies.',
      'Add a car'
    ],
    drivers: [
      'driver',
      'No drivers yet',
      'Add the people who drive at your club, or read them all at once from a list (a CSV file from a spreadsheet: name, nickname, callsign, country).',
      'Add a driver'
    ],
    tracks: [
      'track',
      'No stages yet',
      'Add the stages of your hall: what a car drives there, and how long it is. Records are kept per stage and class.',
      'Add a stage'
    ],
    teams: ['team', 'No teams yet', 'A team is two or more drivers. Their points add up in the team table of a championship.', 'Add a team']
  };
  function emptyHtml(e: string, o: { searching?: string; filtered?: string; plural?: string } = {}) {
    if (o.searching)
      return `<div class="gx-empty small"><div><h3>Nothing found</h3><p>No ${esc(o.plural || 'items')} match “${esc(o.searching)}”.</p><div class="row"><button class="btn" type="button" data-clear-search>Clear the search</button></div></div></div>`;
    if (o.filtered)
      return `<div class="gx-empty small"><div><h3>Nothing here</h3><p>None of the ${esc(o.plural || 'items')} are ${esc(o.filtered.toLowerCase())}.</p><div class="row"><button class="btn" type="button" data-gx-filter="all">Show all</button></div></div></div>`;
    const [icon, title, text, add] = (EMPTY as Record<string, string[]>)[e] || EMPTY.teams;
    return `<div class="gx-empty"><span class="t">${(ICON as Record<string, string>)[icon]}</span><div><h3>${esc(title)}</h3><p>${esc(text)}</p><div class="row"><button class="btn primary" type="button" id="add">${esc(add)}</button>${e === 'drivers' ? '<button class="btn" type="button" data-gx-import>Import a club list</button>' : ''}</div></div></div>`;
  }
  // the Control Strip: Add (and the page's own import), the search, the filters with their counts, the sort, List / Grid, the page's More
  function stripHtml(o: SF.GarageStripOptions) {
    const search = ic('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>', 15),
      grid = ic(
        '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>'
      ),
      list = ic('<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>'),
      plus = ic('<path d="M12 5v14M5 12h14"/>', 15),
      upload = ic('<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>');
    const chips =
      (o.filters || []).length > 1
        ? `<div class="gx-chips" role="group" aria-label="Show">${o.filters.map((f: SF.GarageFilter) => `<button type="button" class="gx-chip${f.id === o.filter ? ' on' : ''}${f.tone ? ' ' + f.tone : ''}"${f.colour ? ` style="--cc:${esc(f.colour)}"` : ''} data-gx-filter="${esc(f.id)}" aria-pressed="${f.id === o.filter}">${f.tone === 'amber' || f.colour ? '<i aria-hidden="true"></i>' : ''}${esc(f.label)}<small>${count(f.n)}</small></button>`).join('')}</div>`
        : '';
    const sorts = (SORTS as Record<string, string[][]>)[o.e] || [];
    return `<div class="gx-strip">
<button class="btn primary" type="button" id="add">${plus}${o.e === 'slotcars' ? 'Add car' : o.e === 'tracks' ? 'Add stage' : 'Add ' + esc(o.label)}</button>${o.e === 'drivers' ? `<button class="btn" type="button" data-gx-import>${upload}Import a club list</button>` : ''}
<form class="gx-search" data-catalogue-search role="search"><label>${search}<span class="hs-vh">Find ${esc(o.plural)}</span><input name="search" type="search" maxlength="200" value="${esc(o.search || '')}" placeholder="${esc(o.placeholder || 'Find ' + o.plural)}" aria-label="Find ${esc(o.plural)}"></label></form>
${chips}${sorts.length > 1 ? `<label class="gx-sort">${ic('<path d="M7 4v16M3 16l4 4 4-4M17 20V4M13 8l4-4 4 4"/>')}<span>Sort</span><select data-gx-sort aria-label="Sort">${sorts.map(([k, l]: string[]) => `<option value="${k}"${k === o.sort ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>` : ''}
<span class="gx-gear" role="group" aria-label="View"><button type="button" class="${o.mode === 'grid' ? 'on' : ''}" id="vgrid" aria-pressed="${o.mode === 'grid'}" title="Cards">${grid}<span class="hs-vh">Cards</span></button><button type="button" class="${o.mode === 'list' ? 'on' : ''}" id="vlist" aria-pressed="${o.mode === 'list'}" title="List">${list}<span class="hs-vh">List</span></button></span>
<button class="btn ghost icon gx-more" type="button" data-gx-page-more aria-haspopup="menu" aria-label="More: extra fields, view settings, refresh" title="More">${ICON.more}</button></div>`;
  }
  // the bar over the list when some are chosen: how many, and what can be done with all of them
  function bulkHtml(e: string, n: number) {
    if (!n) return '';
    const acts =
      e === 'slotcars'
        ? [
            ['class', 'Set class…'],
            ['service', 'Mark serviced'],
            ['delete', 'Delete…']
          ]
        : e === 'drivers'
          ? [
              ['retire', 'Retire'],
              ['unretire', 'Back to racing'],
              ['delete', 'Delete…']
            ]
          : [['delete', 'Delete…']];
    return `<div class="gx-bulk" role="region" aria-label="Chosen"><b>${n} chosen</b><span class="sp"></span>${acts.map(([k, l]) => `<button type="button" class="btn sm" data-bulk="${k}">${esc(l)}</button>`).join('')}<button type="button" class="btn sm ghost" data-bulk="clear">Clear</button></div>`;
  }
  // a menu of a card or of the page: [{ act, label, danger, disabled, note }]
  function menuHtml(items: ('-' | SF.GarageMenuItem)[], label = 'More') {
    return `<div class="gx-menu" role="menu" aria-label="${esc(label)}">${items
      .map((m: '-' | SF.GarageMenuItem) =>
        m === '-'
          ? '<hr>'
          : `<button type="button" role="menuitem" class="${m.danger ? 'danger' : ''}" data-act="${esc(m.act)}"${m.disabled ? ' disabled' : ''}${m.note ? ` title="${esc(m.note)}"` : ''}>${esc(m.label)}${m.note && m.disabled ? `<small>${esc(m.note)}</small>` : ''}</button>`
      )
      .join('')}</div>`;
  }
  // ---- the gearing of a car, worked out ----
  // pinion and crown teeth (or "12:36" typed as gearing), the rear tyre in mm, the motor's rpm, the scale: the ratio, the distance of one motor turn, the speed in theory
  function gearing(v: Record<string, unknown> = {}, scale = '') {
    let pinion = Number(v.pinion),
      crown = Number(v.gear);
    if (!(pinion > 0 && crown > 0)) {
      const m = /(\d+(?:\.\d+)?)\s*[:/x-]\s*(\d+(?:\.\d+)?)/i.exec(String(v.gearing || ''));
      if (m) {
        pinion = Number(m[1]);
        crown = Number(m[2]);
      }
    }
    if (!(pinion > 0 && crown > 0)) return null;
    if (pinion > crown) [pinion, crown] = [crown, pinion];
    const ratio = crown / pinion,
      tyre = Number(v.rearDiameter),
      rpm = Number(v.ratedRpm),
      per = tyre > 0 ? (Math.PI * tyre) / ratio : null,
      kmh = per && rpm > 0 ? (per * rpm * 60) / 1e6 : null,
      m = /^1\s*:\s*(\d+)$/.exec(String(scale).trim()),
      factor = m ? Number(m[1]) : 0;
    return {
      pinion,
      crown,
      ratio,
      ratioText: `${ratio.toFixed(2)} : 1`,
      per,
      perText: per ? `${per.toFixed(1)} mm` : '',
      kmh,
      kmhText: kmh ? `${Math.round(kmh)} km/h` : '',
      scaleText: kmh && factor ? `${count(Math.round(kmh * factor))} km/h at scale` : ''
    };
  }
  // ---- a club list read from a CSV file ----
  // the cells of each line (commas or semicolons, quotes as a spreadsheet writes them)
  function parseCsv(text: unknown) {
    const src = String(text || '').replace(/^﻿/, ''),
      first = src.split(/\r?\n/, 1)[0] || '',
      sep =
        (first.match(/;/g) || []).length > (first.match(/,/g) || []).length
          ? ';'
          : first.includes('\t') && !first.includes(',')
            ? '\t'
            : ',';
    const rows = [];
    let row = [],
      cell = '',
      q = false;
    for (let k = 0; k < src.length; k++) {
      const ch = src[k];
      if (q) {
        if (ch === '"' && src[k + 1] === '"') {
          cell += '"';
          k++;
        } else if (ch === '"') q = false;
        else cell += ch;
      } else if (ch === '"' && cell === '') q = true;
      else if (ch === sep) {
        row.push(cell);
        cell = '';
      } else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && src[k + 1] === '\n') k++;
        row.push(cell);
        rows.push(row);
        row = [];
        cell = '';
      } else cell += ch;
    }
    if (cell !== '' || row.length) {
      row.push(cell);
      rows.push(row);
    }
    return rows.map(r => r.map(c => c.trim())).filter(r => r.some(c => c));
  }
  const HEADS = {
    name: /^(name|driver|full ?name|naam|driver name)$/i,
    first: /^(first ?name|given ?name|voornaam)$/i,
    last: /^(last ?name|surname|family ?name|achternaam)$/i,
    nickname: /^(nick ?name|nick|alias|bijnaam)$/i,
    callsign: /^(call ?sign|code|short|tag|abbr)$/i,
    flag: /^(country|flag|nation|land|nationality)$/i
  };
  // the drivers of a CSV: [{ name, nickname, callsign, flag }]; a name already in the database (or twice in the file) is skipped with its reason
  function roster(text: unknown, existing: { name?: string }[] = [], countries: string[][] = []) {
    const rows = parseCsv(text);
    if (!rows.length) return { drivers: [], skipped: [], columns: [] };
    const head = rows[0].map(h => Object.keys(HEADS).find(k => (HEADS as Record<string, RegExp>)[k].test(h)) || '');
    const hasHead = head.some(Boolean);
    const cols = hasHead ? head : ['name', 'nickname', 'callsign', 'flag'];
    const body = hasHead ? rows.slice(1) : rows;
    const known = new Set(
        existing.map((d: { name?: string }) =>
          String(d.name || '')
            .trim()
            .toLowerCase()
        )
      ),
      seen = new Set();
    const codeOf = (v: unknown) => {
      const s = String(v || '').trim();
      if (!s) return '';
      if (/^[a-z]{2}$/i.test(s)) return s.toUpperCase();
      const hit = countries.find(([_c, n]) => String(n).toLowerCase() === s.toLowerCase());
      return hit ? hit[0] : '';
    };
    const drivers = [],
      skipped = [];
    for (const r of body) {
      const v: Record<string, string> = {};
      cols.forEach((k, n) => {
        if (k && r[n] !== undefined && v[k] === undefined) v[k] = r[n];
      });
      const name = String(v.name || [v.first, v.last].filter(Boolean).join(' '))
        .trim()
        .slice(0, 80);
      if (!name) {
        skipped.push({ name: r.join(' '), why: 'no name' });
        continue;
      }
      const key = name.toLowerCase();
      if (known.has(key)) {
        skipped.push({ name, why: 'already in the database' });
        continue;
      }
      if (seen.has(key)) {
        skipped.push({ name, why: 'twice in the file' });
        continue;
      }
      seen.add(key);
      const d: { name: string; nickname?: string; callsign?: string; flag?: string } = { name };
      if (v.nickname) d.nickname = String(v.nickname).slice(0, 40);
      const cs = String(v.callsign || '')
        .replace(/[^a-z0-9]/gi, '')
        .slice(0, 3)
        .toUpperCase();
      if (cs) d.callsign = cs;
      const flag = codeOf(v.flag);
      if (flag) d.flag = flag;
      drivers.push(d);
    }
    return { drivers, skipped, columns: hasHead ? cols.filter(Boolean) : ['name', 'nickname', 'callsign', 'flag'] };
  }
  // two drivers that look like the same person: the same name, or one name that starts the other ("Anna" and "Anna A.")
  function lookAlikes(d: SF.Driver, all: SF.Driver[]) {
    const n = String(d.name || '')
      .trim()
      .toLowerCase()
      .replace(/\.$/, '');
    if (!n) return [];
    const first = n.split(/\s+/)[0];
    return all.filter((x: SF.Driver) => {
      if (x.id === d.id) return false;
      const m = String(x.name || '')
        .trim()
        .toLowerCase()
        .replace(/\.$/, '');
      return m === n || m.split(/\s+/)[0] === first;
    });
  }
  // the service log of a car: newest first, at most 50 lines
  function logAdd(log: unknown, entry: { date?: string; note?: string; laps?: number }) {
    const list = Array.isArray(log) ? log.filter(x => x && x.date) : [];
    return [
      { date: entry.date, note: String(entry.note || '').slice(0, 200), laps: Number.isFinite(entry.laps) ? entry.laps : null },
      ...list
    ].slice(0, 50);
  }
  const api = {
    LANES,
    AVAILABLE,
    SORTS,
    carColors,
    numberOf,
    carSvg,
    trackSvg,
    driverColor,
    helmetOf,
    lap,
    day,
    short,
    canRace,
    filters,
    filterItems,
    sortItems,
    figures,
    badges,
    pictureOf,
    cardHtml,
    pageOf,
    rowHead,
    rowHtml,
    summary,
    emptyHtml,
    menuHtml,
    stripHtml,
    bulkHtml,
    gearing,
    parseCsv,
    roster,
    lookAlikes,
    logAdd,
    ICON
  };
  root.Garage = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var Garage: typeof GarageLib;
