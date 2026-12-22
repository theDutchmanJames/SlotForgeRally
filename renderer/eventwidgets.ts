// The Recent Events widget: what happened in the race, read-only. Event indexing is incremental and bounded;
// mounting a widget never creates events, starts timers or changes race rules.
const EventWidgetsLib = (function (root: any) {
  // any: the page's window (or Node's globalThis), read for the sibling modules by name
  const esc = (v: string) =>
    String(v ?? '').replace(
      /[&<>"']/g,
      c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]
    );
  const CATEGORIES = [
    ['damage', 'Damage and failures', '#ed777b'],
    ['penalty', 'Penalties', '#edbf45'],
    ['fuel', 'Fuel', '#45bf88'],
    ['tyres', 'Tyres', '#ba96fa'],
    ['flags', 'Flags and track calls', '#edce65'],
    ['pits', 'Pit stops', '#65bde6'],
    ['weather', 'Weather', '#6ba6f0']
  ];
  const TYPES = new Set(['recentevents']);
  const lane = {
    key: 'lanes',
    label: 'Show lanes',
    type: 'select',
    default: 'all',
    choices: [['all', 'All lanes'], ...Array.from({ length: 8 }, (_, i) => [String(i), 'Lane ' + (i + 1)])]
  };
  const options = () => [
    { ...lane },
    {
      key: 'maxItems',
      label: 'Maximum recent events shown',
      type: 'number',
      default: 6,
      min: 1,
      max: 20,
      step: 1
    },
    { key: 'details', label: 'Show supporting detail', type: 'checkbox', default: true },
    { key: 'laneLabels', label: 'Show lane numbers', type: 'checkbox', default: true },
    { key: 'timestamps', label: 'Show race elapsed time', type: 'checkbox', default: true },
    ...CATEGORIES.map(([key, label]) => ({
      key: 'show' + key,
      label: 'Include ' + label.toLowerCase(),
      type: 'checkbox',
      default: true
    }))
  ];
  const bound = (v: unknown, d: number, min: number, max: number) =>
    Number.isFinite(Number(v)) ? Math.min(max, Math.max(min, Math.round(Number(v)))) : d;
  const selected = (lane: number, opt: SF.WidgetOptions) =>
    opt.lanes === undefined || opt.lanes === 'all' || String(lane) === String(opt.lanes);
  const tone = (category: string) => CATEGORIES.find(c => c[0] === category)?.[2] || '#aab3be';
  const tyreName = (e: SF.Race, code: string) => e.cfg?.tyrewear?.tyres?.[code]?.name || code || '';
  const clock = (ms: any) =>
    // any: a time in ms, or null or nothing (Number.isFinite checks it)
    Number.isFinite(ms)
      ? Math.floor(Math.max(0, ms) / 60000)
          .toString()
          .padStart(2, '0') +
        ':' +
        Math.floor((Math.max(0, ms) / 1000) % 60)
          .toString()
          .padStart(2, '0')
      : '—';
  function describe(event: any, compound = (code: string) => code || '') {
    // any: an event of the race, read by its type (each type has fields of its own)
    const x = event,
      n = Number(x.points) || 0,
      seconds = (v: number) => (Number.isFinite(v) ? (v / 1000).toFixed(1) + ' s' : '');
    switch (x.type) {
      case 'damage':
        return ['damage', x.delta < 0 ? 'Damage reduced' : 'Damage recorded', n + ' damage points' + (x.name ? ' · ' + x.name : '')];
      case 'failure':
        return ['damage', x.name || 'Car failure', 'Pit service required'];
      case 'repaired':
        return ['damage', 'Damage repaired', x.name || 'Repair completed'];
      case 'failurerepaired':
      case 'failurecleared':
        return ['damage', 'Failure cleared', x.name || ''];
      case 'damageout':
      case 'failureout':
        return ['damage', x.how === 'dq' ? 'Driver disqualified' : 'Car retired', x.name || ''];
      case 'damagelate':
      case 'failurelate':
        return ['damage', 'Repair deadline missed', x.name || 'Pit now'];
      case 'repairearly':
      case 'failureearly':
        return ['damage', 'Repair unfinished', x.name || 'Left the pits early'];
      case 'penalty':
        return ['penalty', x.delta < 0 ? 'Penalty points reduced' : 'Penalty points added', n + ' points total'];
      case 'assigned':
        return ['penalty', 'Penalty assigned', x.name || ''];
      case 'served':
        return ['penalty', 'Penalty served', x.name || ''];
      case 'forgiven':
        return ['penalty', 'Penalty forgiven', x.name || ''];
      case 'leftearly':
        return ['penalty', 'Penalty not completed', x.name || 'Left the pits early'];
      case 'disqualified':
        return ['penalty', 'Driver disqualified', x.why === 'unserved' ? 'Unserved penalty' : ''];
      case 'reinstated':
        return ['penalty', 'Driver reinstated', ''];
      case 'fuelwarning':
        return ['fuel', x.level === 2 ? 'Fuel critical' : 'Low fuel', Math.max(0, Math.round(x.percent)) + '% remaining'];
      case 'fuelrecovered':
        return [
          'fuel',
          x.level === 0 ? 'Fuel warning cleared' : 'Fuel level improving',
          Math.max(0, Math.round(x.percent)) + '% remaining'
        ];
      case 'outoffuel':
        return ['fuel', 'Fuel tank empty', ''];
      case 'retired':
        return [x.why === 'tyres' ? 'tyres' : 'fuel', 'Car retired', x.why === 'tyres' ? 'Tyres worn out' : 'Fuel tank empty'];
      case 'tyrelevel':
        return ['tyres', 'Tyre life warning', compound(x.tyre) + ' tyres · ' + Math.round(x.life) + '% life'];
      case 'tyreworn':
        return ['tyres', 'Tyres worn out', compound(x.tyre)];
      case 'tyrefresh':
        return ['tyres', 'New tyres fitted', compound(x.tyre) + ' tyres · 100% life'];
      case 'tyreset':
        return ['tyres', 'Tyres changed', compound(x.tyre)];
      case 'tyres':
        return ['tyres', 'Weather tyres fitted', compound(x.tyre)];
      case 'tyrequeue':
        return ['tyres', x.tyre ? 'Tyre change queued' : 'Tyre choice reset', compound(x.tyre)];
      case 'tyrelast':
        return ['tyres', 'Last tyre set fitted', compound(x.tyre)];
      case 'mandatory':
        return x.ok
          ? null
          : [
              'tyres',
              'Mandatory tyre rule missed',
              (x.stops || 0) + ' of ' + (x.need || 0) + ' stops completed' + (x.how ? ' · ' + x.how + ' consequence' : '')
            ];
      case 'tyreearly':
        return ['tyres', 'Tyre change unfinished', 'Left the pits early'];
      case 'tyrenone':
        return ['tyres', 'No tyre set available', compound(x.asked || x.tyre)];
      case 'tyredue':
        return ['tyres', 'Tyre stop due', compound(x.tyre)];
      case 'raceflag':
        return [
          'flags',
          x.flag === 'red' ? 'Red flag raised' : x.flag === 'yellow' ? 'Yellow flag raised' : 'Green flag · racing resumed',
          x.by === 'call' ? 'Track call' : x.by === 'resume' ? 'Race resumed' : 'Race Director'
        ];
      case 'yellowfast':
        return [
          'flags',
          'Too fast under yellow',
          seconds(x.ms) + ' · target ' + seconds(x.target) + (x.points ? ' · ' + x.points + ' penalty points' : '')
        ];
      case 'redlap':
        return ['flags', 'Lap invalidated · red flag', 'Excluded from best laps and records'];
      case 'call':
        return ['flags', 'Track call requested', 'Awaiting the Race Director'];
      case 'callend':
        return [
          'flags',
          'Track call resolved',
          ((
            {
              penalty: 'Penalty assigned',
              lapplus: 'A lap given',
              lapminus: 'A lap taken',
              red: 'Red flag',
              resume: 'Racing resumed'
            } as Record<string, string>
          )[x.how] || 'Dismissed') + (x.note ? ' · ' + x.note : '')
        ]; // (2.4.0: the decisions of Race Control, and what happened in words)
      case 'pitstart':
        return ['pits', 'Entered the pits', ''];
      case 'pitend':
        return [
          'pits',
          'Left the pits',
          seconds(x.duration) + (x.refuelled > 0 ? ' · ' + Number(x.refuelled).toFixed(1) + ' L added' : '')
        ];
      case 'weather':
        return ['weather', 'Weather changed', x.state || ''];
      default:
        return null;
    }
  }
  // One index per engine. Viewers replace arrays but preserve the unchanged prefix.
  // Keep only the newest 50 entries per category/lane, rather than rescanning laps.
  const indexes = new WeakMap();
  function recent(S: any, opt: SF.WidgetOptions = {}) {
    // any: the timing page's state (timing.ts S): the engine, with the optional parts of every system, and the clock
    const e = S.eng,
      events = e.events || [];
    let index = indexes.get(e);
    if (!index || events.length < index.length || (index.length && events[index.length - 1] !== index.last))
      index = { length: 0, last: null, buckets: new Map() };
    const changed = events.length !== index.length || !index.rows;
    for (let i = index.length; i < events.length; i++) {
      const event = events[i];
      if (!event || typeof event !== 'object') continue;
      // The engine records the compound change and fresh life together. Present one stop.
      const next = events[i + 1];
      if (event.type === 'tyres' && next?.type === 'tyrefresh' && next.car === event.car && next.t === event.t) continue;
      const d = describe(event, code => tyreName(e, code));
      if (!d) continue;
      const c = e.cars[event.car],
        candidate = Number.isInteger(event.lane) ? event.lane : c?.lane,
        lane = Number.isInteger(candidate) && candidate >= 0 && candidate < 8 ? candidate : -1;
      const row = {
        category: d[0],
        title: d[1],
        detail: d[2],
        lane,
        name: event.driverName ?? c?.driverName ?? '',
        raceMs: Number.isFinite(event.raceMs) ? event.raceMs : null,
        sequence: i
      };
      const key = row.category + ':' + lane,
        list = index.buckets.get(key) || [];
      list.push(row);
      if (list.length > 50) list.shift();
      index.buckets.set(key, list);
    }
    index.length = events.length;
    index.last = events.at(-1);
    indexes.set(e, index);
    if (changed)
      index.rows = [...index.buckets.values()]
        .flat()
        .sort((a, b) => (b.raceMs ?? -Infinity) - (a.raceMs ?? -Infinity) || b.sequence - a.sequence);
    const rows = [],
      limit = bound(opt.maxItems, 6, 1, 20);
    let total = 0;
    // Multiple widgets share the sorted index; unchanged paint frames never re-sort history.
    for (const row of index.rows)
      if (opt['show' + row.category] !== false && (row.lane < 0 || selected(row.lane, opt))) {
        total++;
        if (rows.length < limit) rows.push(row);
      }
    return { rows, total, status: e.status };
  }
  function html(m: { rows: SF.EventWidgetRow[]; total: number }, opt: SF.WidgetOptions = {}) {
    const limit = bound(opt.maxItems, 6, 1, 20),
      rows = m.rows.slice(0, limit);
    const items = rows
      .map(
        (row: SF.EventWidgetRow) =>
          `<div class="pcw-row" style="--pcw-tone:${tone(row.category)}">${opt.timestamps !== false ? `<time>${clock(row.raceMs)}</time>` : ''}${opt.laneLabels !== false && row.lane >= 0 ? `<span class="pcw-lane">${row.lane + 1}</span>` : ''}<div class="pcw-message"><strong>${esc(row.name ? row.name + ' · ' : '')}${esc(row.title)}</strong>${opt.details !== false && row.detail ? `<small>${esc(row.detail)}</small>` : ''}</div></div>`
      )
      .join('');
    return `<div class="pcw" data-total="${m.total}" role="group" aria-label="Recent Events"><div class="pcw-meta"><span>Newest first</span></div><div class="pcw-rows">${items || '<div class="pcw-empty">No matching events yet</div>'}</div><small class="pcw-more"${m.total <= rows.length ? ' hidden' : ''}>+${Math.max(0, m.total - rows.length)} more</small></div>`;
  }
  function content(S: any, opt: SF.WidgetOptions = {}) {
    // any: the timing page's state (timing.ts S): the engine, with the optional parts of every system, and the clock
    return { html: html(recent(S, opt), opt) };
  }
  function fit(n: { val: HTMLElement; el: HTMLElement; w: SF.Widget }) {
    const frame = root.Frame,
      box = n.val.querySelector('.pcw');
    if (!box) return;
    const rows = [...box.querySelectorAll('.pcw-row')],
      more = box.querySelector('.pcw-more'),
      total = Number(box.dataset.total) || 0;
    rows.forEach(row => (row.hidden = false));
    const update = (count: number) => {
      more.hidden = total <= count;
      more.textContent = '+' + Math.max(0, total - count) + ' more · enlarge widget to see more';
    };
    let count = rows.length;
    update(count);
    frame.fit(n.el, { ...n.w, layoutKind: 'events' });
    while (count > 0 && n.el.dataset.fitStatus === 'too-small') {
      rows[--count].hidden = true;
      update(count);
      frame.fit(n.el, { ...n.w, layoutKind: 'events' });
    }
  }
  const api = { TYPES, CATEGORIES, options, recent, describe, html, content, fit, clock };
  root.EventWidgets = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var EventWidgets: typeof EventWidgetsLib;
