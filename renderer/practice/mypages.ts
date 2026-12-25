// The pages of My racing (SlotForge Rally) as text: the personal bests per stage and car, the run history with its charts, the statistics of the driver with
// a rival beside him, and the stage library. myracing.ts reads what they need and handles the presses; the garage is mygarage.ts. Pure.
const MyPagesLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const F: typeof PracticeFactsLib = node ? require!('./practicefacts.js') : root.PracticeFacts;
  const C: typeof PracticeChartsLib = node ? require!('./practicecharts.js') : root.PracticeCharts;
  const M: typeof MyStatsLib = node ? require!('./mystats.js') : root.MyStats;
  const Sf: typeof SfStageLib = node ? require!('./sfstage.js') : root.SfStage;
  const T: typeof HallTextLib = node ? require!('../hall/halltext.js') : root.HallText;
  const K: typeof SetupKitLib = node ? require!('../setup/setupkit.js') : root.SetupKit;
  const U: typeof RallyUnitsLib = node ? require!('../rally/units.js') : root.RallyUnits;
  const St: typeof RallyStageLib = node ? require!('../rally/stage.js') : root.RallyStage;
  const Rec: typeof RallyRecordsLib = node ? require!('../rallyrecords.js') : root.RallyRecords;
  type R = Record<string, any>; // any: a record of the database, read by its fields
  type Row = SF.PracticeRow;
  const { esc, ico } = T;
  const time = (us: number | null | undefined) => (us === null || us === undefined ? '–' : T.time(us));
  const gap = (us: number | null) => (us === null ? '' : us === 0 ? '±0.00' : T.gap(us));
  const tone = (us: number | null) => (us === null || us === 0 ? '' : us < 0 ? 'rh-good' : 'rh-bad');
  const day = (wall: number | null | undefined) => T.day(F.dayOf(wall));
  const num = (n: number) => n.toLocaleString('en-US');
  const mark = (c: R): string => (root.RallyArt ? root.RallyArt.mark(c) : '');
  const clsOf = (c: R | null | undefined) => (c ? `<span class="rh-cls${mark(c) ? ' ra-on' : ''}" style="--cc:${colour(c)}">${mark(c)}${esc(c.name)}</span>` : ''); // prettier-ignore
  const colour = (c: R | null | undefined) => (/^#[0-9a-f]{6}$/i.test(c?.color || '') ? c!.color : '#8a93a0');
  const box = (title: string, sub: string, body: string, right = '', cls = '') =>
    `<section class="pr-card ${cls}"><div class="pr-ch"><h2>${esc(title)}</h2>${sub ? `<span>${esc(sub)}</span>` : ''}${right ? `<span class="pr-r">${right}</span>` : ''}</div>${body}</section>`;
  const chip = (name: string, v: string, label: string, n: number | null, on: boolean, dot = '') => `<button type="button" class="ru-chip" data-in="${name}" data-v="${esc(v)}" aria-pressed="${on}">${dot}${esc(label)}${n === null ? '' : ` <span class="rq-num">${n}</span>`}</button>`; // prettier-ignore
  const find = (value: string, label: string) => `<label class="rq-find">${ico('search', 15)}<input type="search" data-find value="${esc(value)}" placeholder="${esc(label)}" aria-label="${esc(label)}"></label>`; // prettier-ignore
  const CONTEXTS: [string, string][] = [['practice', 'Practice'], ['event', 'Events'], ['', 'Both']]; // prettier-ignore
  const what = (c: SF.RallyContext | '') => (c === 'practice' ? 'practice PB' : c === 'event' ? 'event PB' : 'personal best');

  // ---- personal bests ----
  interface Bests {
    rows: SF.PracticeTableRow[];
    stages: SF.PracticeStage[];
    cars: R[];
    classOf: (car: R) => R | null;
    carName: (car: R) => string;
    context: SF.RallyContext | '';
    gapTo: 'all' | 'class';
    at: { stageId: string; carId: string } | null;
    today: string;
    side: string;
  }
  function bests(v: Bests): string {
    const top = `${K.head('Personal bests', 'mybests', K.seg('context', CONTEXTS, v.context, 'Which runs'))}${K.note('star', 'Your best time on every stage with every car, and how far it is from the stage record.', `The quickest car on a stage is purple; a time that is also the stage record is gold. Practice times never become club records. A stage of another length, or with other laps, starts new personal bests. Differences are with the ${v.gapTo === 'class' ? "record of the car's class" : 'stage record'}.`)}`; // prettier-ignore
    if (!v.cars.length || !v.rows.some(r => Object.keys(r.cells).length))
      return top + K.empty('star', v.context === 'event' ? 'No event times yet' : 'No personal bests yet', v.context === 'event' ? 'They come from the rallies you drive.' : 'Drive a stage at home: your first time on it is a personal best.', v.context === 'event' ? '' : K.btn('practise', 'Start practising', { cls: 'primary', icon: 'arrow' })); // prettier-ignore
    const head = v.cars.map(c => `<th scope="col">${clsOf(v.classOf(c))}<b>${esc(v.carName(c))}</b></th>`).join(''),
      line = (r: SF.PracticeTableRow, i: number) => {
        const s = v.stages[i],
          file = Sf.shared(s.record.shared)?.records.reduce<SF.StageFileRecord | null>((b, x) => (b && b.us <= x.us ? b : x), null);
        const cells = v.cars.map(c => {
          const p = r.cells[c.id];
          if (!p) return '<td><span class="pb-none">no runs</span></td>';
          const on = v.at?.stageId === s.id && v.at.carId === c.id,
            gapText = p.record ? 'stage record' : p.gapUs !== null ? gap(p.gapUs) : p.quickest ? 'my best here' : gap(p.us - Math.min(...Object.values(r.cells).map(x => x.us))); // prettier-ignore
          return `<td><button type="button" class="pb-c${p.record ? ' gold' : p.quickest ? ' best' : ''}${on ? ' on' : ''}" data-do="cell" data-id="${esc(s.id + '|' + c.id)}" aria-pressed="${on}"><b>${time(p.us)}</b><small>${gapText}${F.dayOf(p.best.wall) === v.today ? ' · today' : ''}</small></button></td>`; // prettier-ignore
        });
        const rec = r.record
          ? `<b class="pr-gold rh-mono">${time(r.record.us)}</b><small>${esc(r.record.driverName)}</small>`
          : file
            ? `<b class="rh-mono">${time(file.us)}</b><small>${esc([file.driver, 'from the stage file'].filter(Boolean).join(', '))}</small>`
            : '<span class="pb-none">none yet</span>';
        return `<tr style="--sc:${T.colourOf(s.stage)}"><th scope="row"><b>${esc(s.name)}</b><small>${esc(shortLine(s))}</small></th>${cells.join('')}<td class="pb-rec">${rec}</td></tr>`;
      };
    return `${top}<div class="pb-two"><div class="pr-card rq-scroll"><table class="pb-t"><thead><tr><th scope="col">Stage</th>${head}<th scope="col">Stage record</th></tr></thead><tbody>${v.rows.map(line).join('')}</tbody></table></div>${v.side}</div>`; // prettier-ignore
  }
  const shortLine = (s: SF.PracticeStage) => [s.stage.laps > 1 ? T.plural(s.stage.laps, s.stage.type === 'crossover' ? 'double lap' : 'lap') : s.stage.splits ? T.plural(s.stage.splits, 'split') : '', (s.stage.surface || '').toLowerCase()].filter(Boolean).join(' · ') || T.stageText(s.cfg); // prettier-ignore

  /** beside the table: one stage with one car. runs: all of this driver, car and stage in the chosen kind */
  function best(v: {
    stage: SF.PracticeStage;
    car: R;
    carName: string;
    runs: Row[];
    context: SF.RallyContext | '';
    gapUs: number | null;
    gapTo: 'all' | 'class';
    eventPb: SF.RallyBestRow | null;
    record: SF.RallyRecordRow | null;
    today: string;
  }): string {
    // prettier-ignore
    const pb = F.bestOf(v.runs);
    if (!pb) return '';
    const spots = F.course(v.stage.cfg, v.stage.names, pb.points),
      b = F.bestSectors(spots, v.runs),
      rows = F.rows(spots, pb.points || [], { best: b.us }),
      nr = F.numbers(v.runs).get(pb),
      few = spots.length > 8 ? rows.filter(r => !r.key.includes('S')) : rows, // (a loop with many points: per lap)
      gold = !!v.record && v.record.eventId === pb.eventId && v.record.runId === pb.runId,
      ev = v.context === 'practice' && v.eventPb,
      evGold = ev && v.record?.eventId === ev.eventId && v.record.runId === ev.runId;
    const table = pb.points?.length && few === rows ? `<table class="rq-t rq-small pb-s"><thead><tr><th>Split</th><th class="rq-n">PB run</th><th class="rq-n">Sector</th><th class="rq-n">Best sector</th></tr></thead><tbody>${rows.map((r, i) => `<tr><td>${esc(r.label)}</td><td class="rq-n rh-mono">${time(r.us)}</td><td class="rq-n rh-mono${r.bestSector ? ' rh-best' : ''}">${time(r.sectorUs)}</td><td class="rq-n rh-mono rh-best">${time(b.us[i])}</td></tr>`).join('')}</tbody></table>${b.idealUs !== null ? `<p class="pb-p">Best sectors together: <b class="rh-mono rh-best">${time(b.idealUs)}</b> (the ideal run).</p>` : ''}` : pb.points?.length ? `<table class="rq-t rq-small pb-s"><thead><tr><th>Lap</th><th class="rq-n">PB run</th></tr></thead><tbody>${few.map(r => `<tr><td>${esc(r.label)}</td><td class="rq-n rh-mono">${time(r.us)}</td></tr>`).join('')}</tbody></table>` : ''; // prettier-ignore
    const dl = (k: string, x: string) => `<div><dt>${esc(k)}</dt><dd>${x}</dd></div>`;
    return `<aside class="pr-card pb-side" aria-label="${esc(`${v.stage.name} with the ${v.carName}`)}"><div class="pr-ch">${T.tile(v.stage.stage, 'sm')}<h2>${esc(v.stage.name)} · ${esc(v.carName)}</h2></div><div class="pb-in">
      <span class="rh-eye">${esc(`${what(v.context)} · ${F.dayOf(pb.wall) === v.today ? 'today' : day(pb.wall)}${pb.context === 'practice' ? `, run ${nr}` : ', ' + pb.eventName}`)}</span><b class="pb-big ${gold ? 'pr-gold' : 'rh-best'}">${time(pb.shownUs)}</b>
      <p class="pb-p">${gold ? 'This is the stage record.' : v.gapUs !== null ? `${gap(v.gapUs)} to the ${v.gapTo === 'class' ? 'class' : 'stage'} record` : 'No club record on this stage yet'}${ev ? ` · event PB <b class="rh-mono${evGold ? ' pr-gold' : ''}">${time(ev.us)}</b>${evGold ? ` (the stage record, ${day(ev.wall)})` : ''}` : ''}</p>
      ${table}<dl>${dl('Setup', esc(pb.setupName || 'not noted'))}${dl('Runs on this pair', String(v.runs.length))}${dl('Average of the last 10', `<span class="rh-mono">${time(F.average(v.runs, 10))}</span>`)}</dl>
      <span class="rh-eye">How the PB came down</span><ol class="pb-steps">${F.steps(v.runs).slice(0, 8).map((s, i) => `<li><span>${day(s.run.wall)}</span><b class="${i ? '' : 'rh-best'}">${time(s.run.shownUs)}</b><em>${esc(s.gainUs === null ? 'first runs' : s.run.setupName)}${s.gainUs === null ? '' : `${s.run.setupName ? ' · ' : ''}<span class="rh-good">${gap(s.gainUs)}</span>`}</em></li>`).join('')}</ol>
      <div class="rq-btns">${K.btn('practise-pair', 'Practise against it', { icon: 'arrow' })}${K.btn('runs-pair', 'All runs', { cls: 'sm ghost' })}</div></div></aside>`; // prettier-ignore
  }

  // ---- the run history ----
  interface Runs {
    stages: SF.PracticeStage[];
    stage: SF.PracticeStage;
    cars: R[];
    car: R;
    carName: (c: R) => string;
    context: SF.RallyContext | '';
    setup: string | null;
    bad: boolean;
    days: number;
    /** all of this stage, car and kind */
    all: Row[];
    /** those of the period and the setup that are shown */
    shown: Row[];
    recordUs: number | null;
    more: boolean;
    /** which part of a long list: 0 is the newest */
    page?: number;
  }
  const PAGE = 50,
    count = (n: number) => n.toLocaleString('en-GB');
  const PERIODS: [string, string][] = [['7', '7 days'], ['42', '6 weeks'], ['0', 'All']]; // prettier-ignore
  const chart = (title: string, right: string, say: string, body: string, wide = false) =>
    `<section class="pr-card pc-card${wide ? ' wide' : ''}"><div class="pc-h"><h2>${esc(title)}</h2><span class="pr-r">${esc(right)}</span></div><p>${esc(say)}</p>${body || '<p class="pr-none">More runs are needed for this one.</p>'}</section>`;
  function runs(v: Runs): string {
    const names = F.bySetup(v.all).map(g => g.setup),
      nBad = v.all.filter(F.isBad).length,
      dot = (s: string) => `<i class="ru-d ${C.toneOf(names, s)}"></i>`,
      list = v.shown,
      ok = F.usable(list),
      pb = F.bestOf(v.all),
      part = !!pb && !list.includes(pb), // (the best run is of another period or setup)
      nr = F.numbers(v.all),
      then = F.toBestThen(v.all),
      spots = F.course(v.stage.cfg, v.stage.names, pb?.points),
      cols = spots.length > 6 ? spots.filter(s => !s.key.includes('S')).slice(-6) : spots;
    const strip = `<div class="rq-strip pr-filter">${T.tile(v.stage.stage, 'sm')}${K.pick('r-stage', v.stages.map((s): [string, string] => [s.id, s.name]), v.stage.id, 'Stage')}${K.pick('r-car', v.cars.map((c): [string, string] => [c.id, v.carName(c)]), v.car.id, 'Car')}${K.seg('context', CONTEXTS, v.context, 'Which runs')}<span class="pr-sep"></span>${chip('r-setup', '*', 'All setups', v.all.length - (v.bad ? 0 : nBad), v.setup === null)}${names.map(s => chip('r-setup', s, s || 'No setup', v.all.filter(r => r.setupName === s && (v.bad || !F.isBad(r))).length, v.setup === s, dot(s))).join('')}${nBad ? chip('r-bad', v.bad ? '' : '1', v.bad ? 'Bad runs shown' : 'Bad runs hidden', nBad, v.bad) : ''}<span class="pr-r">${K.seg('r-days', PERIODS, String(v.days), 'Period')}</span></div>`; // prettier-ignore
    const top = `${K.head('Runs', 'myruns', K.btn('csv', 'Save as CSV…', { icon: 'download', off: !list.length }))}${strip}`;
    if (!v.all.length)
      return top + K.empty('chart', 'No runs yet', `Nothing driven on ${v.stage.name} with the ${v.carName(v.car)}${v.context === 'practice' ? ' in practice' : v.context === 'event' ? ' at a rally' : ''}.`, K.btn('practise-here', 'Practise it', { cls: 'primary', icon: 'arrow' })); // prettier-ignore
    if (!list.length)
      return top + K.empty('chart', 'No runs in this period', `The last one was on ${day(Math.max(...v.all.map(r => r.wall || 0)))}.`, K.btn('all-days', 'Show all')); // prettier-ignore
    const one = v.setup ?? (F.bySetup(ok).pop()?.setup || ''),
      times = ok.filter(r => r.setupName === one).map(r => r.shownUs!);
    const charts = `<div class="pc-grid2">${chart('Run Trend', `every run · ${part ? 'the best' : 'PB'} as a step · record dashed`, C.sayTrend(list, part), C.trend(list, { recordUs: v.recordUs, setups: names, part }) + legend(list, names, v.recordUs, part), true)}${
      pb ? chart('Delta to PB', 'last 12 runs · per split', C.sayDelta(spots, list, pb), C.delta(spots, list, pb)) : ''
    }${chart('Run Spread by setup', 'box = middle half', C.saySpread(list), C.spread(F.bySetup(list), { recordUs: v.recordUs, setups: names }))}${chart('Run Distribution', 'per 0.10 s', `How often each time came up${names.length > 1 ? `, ${one || 'without a setup'} only` : ''}.`, C.bars(times, C.toneOf(names, one)))}${chart('Split Heatmap', 'last 10 runs · sector times', 'Purple: best sector. Green: within 0.05. Amber: 0.15 or more off.', C.heat(spots, ok, F.bestSectors(spots, ok).us, nr))}</div>`; // prettier-ignore
    const rows = [...list].sort((a, b) => F.oldFirst(b, a)),
      // (thousands of rows come in pages; the charts, the best times and the CSV file always have all of them)
      long = rows.length > 300,
      last = Math.ceil(rows.length / PAGE) - 1,
      page = Math.max(0, Math.min(v.page || 0, last)),
      show = long ? rows.slice(page * PAGE, (page + 1) * PAGE) : v.more ? rows : rows.slice(0, 50),
      word: Record<string, string> = { MT: 'max time', DNF: 'stopped', DNS: 'not started', EXC: 'excluded' };
    const tr = (r: Row) => {
      const id = `${r.eventId}|${r.runId}`,
        d = then.get(r) ?? null,
        state = F.isBad(r)
          ? 'bad run'
          : word[r.status || ''] || (r.counts ? '' : r.manual ? 'timed by hand' : r.status ? 'jump start' : 'no time');
      const menu = K.menu(`Run of ${day(r.wall)} ${T.hm(r.wall)}`, r.context === 'practice' ? [K.btn('run-edit', 'Note and setup…', { id }), r.points?.length && r.status === 'ok' ? K.btn('run-ghost', 'Race it as the ghost', { id }) : '', K.btn(F.isBad(r) ? 'run-good' : 'run-bad', F.isBad(r) ? 'Not a bad run' : 'Mark as bad run', { id }), K.btn('run-del', 'Delete this run…', { id, cls: 'sm ru-del' })].filter(Boolean) : [K.btn('run-edit', 'Note and setup…', { id })]); // prettier-ignore
      return `<tr class="${r === pb ? 'pb-row' : ''}${state ? ' off' : ''}"><td>${day(r.wall)} <small>${T.hm(r.wall)}</small></td><td>${r.context === 'practice' ? nr.get(r) : `<span class="rq-tag">${esc(r.eventName)}</span>`}</td>${cols.map(s => `<td class="rq-n rh-mono${s.key === 'F' ? ' rq-strong' : ''}${s.key === 'F' && r === pb ? ' rh-best' : ''}">${s.key === 'F' ? (r.status === 'DNF' || r.shownUs === null ? '–' : time(r.shownUs)) : time(r.points?.find(p => p.key === s.key)?.cumUs)}</td>`).join('')}<td class="rq-n rh-mono ${state ? '' : tone(d)}">${state || (d === null ? 'first' : gap(d))}</td><td>${r.setupName ? `${dot(r.setupName)} ${esc(r.setupName)}` : '–'}</td><td class="ru-wrap">${esc(r.conditions)}</td><td class="ru-acts">${menu}</td></tr>`; // prettier-ignore
    };
    return `${top}${charts}${box('Every run', T.plural(rows.length, 'run'), `<div class="rq-scroll"><table class="rq-t rq-small pr-runs"><thead><tr><th>Date</th><th>Run</th>${cols.map(s => `<th class="rq-n">${esc(s.label)}</th>`).join('')}<th class="rq-n">To PB then</th><th>Setup</th><th>Note</th><th><span class="pr-sr">Actions</span></th></tr></thead><tbody>${show.map(tr).join('')}</tbody></table></div>${long ? `<div class="pr-foot"><span>Runs ${count(page * PAGE + 1)}–${count(page * PAGE + show.length)} of ${count(rows.length)}</span>${K.btn('run-page', 'Newer', { id: String(page - 1), off: !page })}${K.btn('run-page', 'Older', { id: String(page + 1), off: page >= last })}</div>` : rows.length > show.length ? `<div class="pr-foot">${K.btn('more', `Show all ${rows.length} runs`, {})}</div>` : ''}`)}`; // prettier-ignore
  }
  const legend = (list: Row[], names: string[], recordUs: number | null, part: boolean) =>
    `<ul class="pc-legend">${F.bySetup(list).map(g => `<li><i class="ru-d ${C.toneOf(names, g.setup)}"></i>${esc(g.setup || 'no setup')}</li>`).join('')}<li><i class="pc-k-pb"></i>${part ? 'best of these' : 'personal best'}</li>${recordUs !== null ? `<li><i class="pc-k-rec"></i>stage record ${time(recordUs)}</li>` : ''}${list.some(r => !r.counts) ? '<li><i class="ru-d pc-off"></i>does not count (at the top edge)</li>' : ''}</ul>`; // prettier-ignore

  // ---- my statistics ----
  const TABS: [string, string][] = [['overview', 'Overview'], ['events', 'Events'], ['stages', 'Stages'], ['cars', 'Cars'], ['compare', 'Compare']]; // prettier-ignore
  interface Stats {
    driver: R;
    face: string;
    events: SF.MyEvent[];
    cars: number;
    tab: string;
    rival: string;
    span: 'last' | 'all';
    carName: (id: string) => string;
    today: string;
  }
  const tabs = (name: string, list: [string, string, number | null][], now: string) =>
    `<div class="pr-tabs" role="tablist">${list.map(([id, label, n]) => `<button type="button" role="tab" data-in="${name}" data-v="${id}" aria-selected="${id === now}">${esc(label)}${n === null ? '' : ` <span>${n}</span>`}</button>`).join('')}</div>`; // prettier-ignore
  const place = (n: number | null, label = '') => `<span class="my-pos${n && n < 4 ? ' p' + n : ''}">${n ?? esc(label || '–')}</span>`;
  function stats(v: Stats): string {
    const f = M.figures(v.events),
      per = M.perStage(v.events),
      list = [...v.events].sort((a, b) => M.oldFirst(b, a)),
      last = list[0],
      who = Rec.driverName(v.driver),
      tonight = last && last.date === v.today,
      since = f.since ? T.day(f.since, true) : '';
    const hero = `<section class="my-hero"><span class="my-face">${v.face}</span><div><span class="rh-eye">Driver · results and records</span><h1>${esc(who)}</h1><p>${esc([since ? `Rallying since ${since}` : 'No rally driven yet', tonight ? `tonight: ${last.name}${last.state === 'final' ? '' : ', ' + (last.state === 'provisional' ? 'provisional' : 'running')}` : '', T.plural(v.cars, 'car'), per.length ? T.plural(per.length, 'stage') : ''].filter(Boolean).join(' · '))}</p></div><span class="pr-r">${K.btn('driver', 'Open in Drivers')}<button type="button" class="ru-help" data-hlp-open="mystats" aria-label="Help: My statistics" title="Help">?</button></span></section>`; // prettier-ignore
    if (!v.events.length)
      return hero + K.empty('flag', 'No rallies yet', 'Your places, stage wins and gaps come from the rallies on this computer. Practice stays out of them.', K.btn('practise', 'Practise a stage')); // prettier-ignore
    const rivals = M.rivals(v.events),
      nav = tabs('s-tab', TABS.map(([id, l]): [string, string, number | null] => [id, l, id === 'overview' ? null : id === 'events' ? list.length : id === 'stages' ? per.length : id === 'cars' ? M.perCar(v.events).length : rivals.length]), v.tab); // prettier-ignore
    const tile = (label: string, value: string | number, under: string, cls = '') => `<div class="my-tile"><span class="rh-eye">${esc(label)}</span><b class="rh-mono ${cls}">${value}</b><small>${esc(under)}</small></div>`; // prettier-ignore
    const pct = (n: number) => (f.stages ? Math.round((n / f.stages) * 100) : 0) + ' %';
    if (v.tab === 'events')
      return `${hero}${nav}${box('Events', T.plural(list.length, 'rally', 'rallies'), `<div class="rq-scroll"><table class="rq-t"><thead><tr><th>Date</th><th>Event</th><th>Car</th><th>Class</th><th class="rq-n">Overall</th><th class="rq-n">In class</th><th class="rq-n">Total</th><th class="rq-n">Gap</th><th class="rq-n">Stage wins</th></tr></thead><tbody>${list.map(e => `<tr><td>${T.day(e.date, true)}</td><td class="rq-strong">${esc(e.name)}${e.state === 'final' ? '' : ` <span class="rq-tag">${M.isOver(e) ? 'provisional' : `after stage ${e.after} of ${e.of}`}</span>`}</td><td>${esc(v.carName(e.carId))}</td><td>${esc(e.className)}</td><td class="rq-n">${place(e.pos, e.label)}</td><td class="rq-n rh-mono">${e.classPos ?? '–'}</td><td class="rq-n rh-mono">${U.fmtTotal(e.totalUs, e.timing)}</td><td class="rq-n rh-mono">${e.pos === 1 ? 'winner' : gap(e.gapUs)}</td><td class="rq-n rh-mono">${e.stages.filter(s => s.pos === 1).length || '–'}</td></tr>`).join('')}</tbody></table></div>`)}`; // prettier-ignore
    if (v.tab === 'stages')
      return `${hero}${nav}${box('Stages', 'at rallies', `<div class="rq-scroll"><table class="rq-t"><thead><tr><th>Stage</th><th class="rq-n">Times driven</th><th class="rq-n">Best time</th><th class="rq-n">Best place</th><th class="rq-n">Wins</th><th class="rq-n">Average gap to the winner</th></tr></thead><tbody>${per.map(s => `<tr><td><span class="rq-who">${T.tile(s, 'sm')}<b>${esc(s.name)}</b></span></td><td class="rq-n rh-mono">${s.n}</td><td class="rq-n rh-mono">${time(s.bestUs)}</td><td class="rq-n rh-mono">${s.bestPos ?? '–'}</td><td class="rq-n rh-mono">${s.wins || '–'}</td><td class="rq-n rh-mono">${s.avgGapUs === null ? '–' : gap(s.avgGapUs)}</td></tr>`).join('')}</tbody></table></div><p class="pr-foot">Max times are left out of the averages. Best times of stages that were changed in between are not told apart here: Personal bests does that.</p>`)}`; // prettier-ignore
    if (v.tab === 'cars')
      return `${hero}${nav}${box('Cars', 'at rallies', `<div class="rq-scroll"><table class="rq-t"><thead><tr><th>Car</th><th>Class</th><th class="rq-n">Rallies</th><th class="rq-n">Class wins</th><th class="rq-n">Podiums</th><th class="rq-n">Stage wins</th><th class="rq-n">Average gap</th><th class="rq-n">Max times</th></tr></thead><tbody>${M.perCar(v.events).map(c => `<tr><td class="rq-strong">${esc(v.carName(c.carId))}</td><td>${esc(c.className)}</td><td class="rq-n rh-mono">${c.events}</td><td class="rq-n rh-mono">${c.classWins || '–'}</td><td class="rq-n rh-mono">${c.podiums || '–'}</td><td class="rq-n rh-mono">${c.stageWins || '–'}</td><td class="rq-n rh-mono">${c.gapUs === null ? '–' : gap(c.gapUs)}</td><td class="rq-n rh-mono">${c.maxTimes || '–'}</td></tr>`).join('')}</tbody></table></div>`)}`; // prettier-ignore
    if (v.tab === 'compare') return `${hero}${nav}${versus(v, rivals, who)}`;
    const form = list.slice(0, 8).reverse(),
      suits = M.suits(v.events),
      most = Math.max(1, ...suits.map(s => s.gapUs)),
      say = last && last.state !== 'final' ? `${last.name} is ${M.isOver(last) ? 'provisional' : 'still running'}, after stage ${last.after} of ${last.of}: ${last.pos ? `${last.pos}${['', 'st', 'nd', 'rd'][last.pos] || 'th'} overall` : 'no place yet'}${last.gapUs ? ' ' + gap(last.gapUs) : ''}${last.classPos ? `, ${last.classPos}${['', 'st', 'nd', 'rd'][last.classPos] || 'th'} in ${last.className}` : ''}.` : ''; // prettier-ignore
    return `${hero}${nav}<div class="my-tiles">${tile('Events', f.events, since ? 'since ' + since : '')}${tile('Stage wins', f.stageWins, `of ${T.plural(f.stages, 'stage')} · ${pct(f.stageWins)}`, f.stageWins ? 'rh-best' : '')}${tile('Class wins', f.classWins, 'rallies won in class')}${tile('Podiums', f.podiums, `overall · ${T.plural(f.wins, 'win')}`)}${tile('Gap to the winner', f.gapUs === null ? '–' : gap(f.gapUs), 'average per event')}${tile('Max times', f.maxTimes, `${pct(f.maxTimes)} of stages`, f.maxTimes ? 'rh-bad' : '')}</div>
      <div class="pc-grid2">${box('Form', `last ${T.plural(form.length, 'event')} · overall place, class under it`, `<div class="pb-in"><ol class="my-form">${form.map(e => `<li class="${e.state === 'final' ? '' : 'now'}" title="${esc(e.name)}">${place(e.pos, e.label)}<span>${T.day(e.date)}</span><small>${e.classPos ? 'C' + e.classPos : '–'}${e.state === 'final' ? '' : ' · now'}</small></li>`).join('')}</ol>${say ? `<p class="pb-p">${esc(say)}</p>` : ''}</div>`)}
      ${box('Which stages suit me', 'average gap to the stage winner', `<div class="pb-in">${suits.length ? `<ul class="my-bars">${suits.map(s => `<li><span>${esc(s.label)}</span><i><u style="width:${Math.max(1, (s.gapUs / most) * 100).toFixed(1)}%"></u></i><b class="rh-mono">${s.gapUs ? gap(s.gapUs) : 'winner'}</b></li>`).join('')}</ul>` : ''}<p class="pb-p">Shorter is better. Max times are left out of the averages.</p></div>`)}</div>${versus(v, rivals, who)}`; // prettier-ignore
  }
  function versus(v: Stats, rivals: ReturnType<typeof M.rivals>, who: string): string {
    if (!rivals.length) return '';
    const id = rivals.some(r => r.driverId === v.rival) ? v.rival : M.nearest(v.events),
      c = M.compare(v.events, id),
      first = (n: string) => n.split(' ')[0] || n,
      me = first(who),
      other = first(c.name),
      pairs = v.span === 'last' ? c.last?.pairs || [] : c.all,
      total = v.span === 'last' ? c.last?.total : null,
      most = Math.max(1, ...pairs.map(p => Math.abs(p.diffUs)), Math.abs(total?.diffUs || 0)),
      bar = (d: number) => `<i class="my-vs"><u class="${d < 0 ? 'good' : 'bad'}" style="width:${((Math.abs(d) / most) * 48).toFixed(1)}%"></u></i>`,
      row = (label: string, a: number, b: number, d: number, cls = '') => `<li class="${cls}"><span>${label}</span><b class="rh-mono${d < 0 ? ' rh-best' : ''}">${time(a)}</b>${bar(d)}<b class="rh-mono${d > 0 ? ' rh-best' : ''}">${time(b)}</b><em class="rh-mono ${tone(d)}">${gap(d)}</em></li>`; // prettier-ignore
    return `<section class="pr-card my-versus"><div class="pr-ch"><h2>Compare with a rival</h2>${K.pick('s-rival', rivals.map((r): [string, string] => [r.driverId, r.name]), id, 'Rival')}<span>${T.plural(c.events, 'event')} together · quicker on <b>${T.plural(c.quicker, 'stage')}</b>, ${esc(other)} on <b>${c.slower}</b></span><span class="pr-r">${K.seg('s-span', [['last', c.last?.event.date === v.today ? 'Tonight' : 'Last event'], ['all', 'All events']], v.span, 'Which rallies')}</span></div><div class="pb-in">${pairs.length ? `<ol class="my-cmp"><li class="hd"><span>Stage</span><b>${esc(me)}</b><i>ahead ← → behind</i><b>${esc(other)}</b><em>Gap</em></li>${pairs.map(p => row(`${T.tile(p, 'sm')} ${esc(p.name)}${v.span === 'all' && p.n > 1 ? ` <small>${p.n} times</small>` : ''}`, p.us, p.otherUs, p.diffUs)).join('')}${total ? row('Total', total.us, total.otherUs, total.diffUs, 'sum') : ''}</ol><p class="pb-p">Bars from the middle: green where ${esc(me)} was quicker, red where ${esc(other)} was. ${v.span === 'last' ? `${esc(c.last!.event.name)}, ${T.day(c.last!.event.date)}. ` : 'Averages over the rallies together. '}Only stages where both have a time are compared.</p>` : `<p class="pb-p">No stage where both of you have a time${v.span === 'last' ? ` at ${esc(c.last?.event.name || 'the last event')}` : ''}.</p>`}</div></section>`; // prettier-ignore
  }

  // ---- the stage library ----
  /** a small drawing of the kind of stage with its beams (used when a stage has no picture) */
  function drawing(s: SF.RallyStage): string {
    const mark = (x: number, y: number, t: string) => `<path d="M${x} ${y - 9}v18"/><text x="${x}" y="${y - 13}" text-anchor="middle">${t}</text>`; // prettier-ignore
    if (s.type === 'pointToPoint') {
      const at = [[24, 72], [70, 48], [96, 38], [130, 58], [160, 62], [196, 28]], // prettier-ignore
        n = s.splits,
        spots = Array.from({ length: Math.min(n, 4) }, (_, i) => at[Math.min(4, Math.round(((i + 1) * 5) / (Math.min(n, 4) + 1)))]);
      return `<svg viewBox="0 0 220 96" class="lb-art" aria-hidden="true"><path class="w" d="M24 72C52 72 66 38 96 38s40 26 64 24 18-34 36-34"/><g>${mark(24, 72, 'S')}${spots.map(([x, y], i) => mark(x, y, String(i + 1))).join('')}${mark(196, 28, 'F')}</g></svg>`; // prettier-ignore
    }
    const two = s.type === 'crossover';
    return `<svg viewBox="0 0 220 96" class="lb-art" aria-hidden="true">${two ? '<rect class="w" x="44" y="22" width="132" height="54" rx="27"/><rect class="w" x="60" y="37" width="100" height="24" rx="12"/><path class="w x" d="M100 24l22 14M122 24l-22 14"/>' : '<path class="w" d="M58 26h88a22 22 0 0 1 0 50h-30c-14 0-16-16-30-16H58a17 17 0 0 1 0-34z"/>'}<g>${mark(two ? 78 : 110, two ? 28 : 26, 'lap')}</g></svg>`; // prettier-ignore
  }
  interface Library {
    stages: SF.PracticeStage[];
    records: SF.RallyRecordRow[];
    classes: R[];
    bests: SF.RallyBestRow[];
    driverId: string;
    mine: readonly string[];
    find: string;
    only: string;
  }
  function recordsOf(v: Pick<Library, 'records' | 'classes' | 'bests' | 'driverId'>, s: SF.PracticeStage) {
    return v.classes.flatMap(c => {
      const r = v.records.find(x => x.current && x.classId === c.id && F.fits(s, x));
      return r ? [{ cls: c, us: r.us, who: r.driverName, row: r }] : [];
    });
  }
  function library(v: Library): string {
    const f = v.find.trim().toLowerCase(),
      isMine = (s: SF.PracticeStage) => v.mine.includes(s.id),
      loop = (s: SF.PracticeStage) => s.stage.type !== 'pointToPoint',
      FILTERS: [string, string, (s: SF.PracticeStage) => boolean][] = [['', 'All', () => true], ['club', 'Club stages', s => !isMine(s)], ['mine', 'Mine', isMine], ['loops', 'Loops', loop], ['p2p', 'Point-to-point', s => !loop(s)]]; // prettier-ignore
    const pass = (FILTERS.find(x => x[0] === v.only) || FILTERS[0])[2],
      list = v.stages.filter(s => pass(s) && (!f || s.name.toLowerCase().includes(f)));
    const card = (s: SF.PracticeStage) => {
      const recs = recordsOf(v, s),
        file = Sf.shared(s.record.shared),
        my = v.bests.filter(b => b.driverId === v.driverId && F.fits(s, b)).sort((a, b) => a.us - b.us)[0],
        rows = recs.length
          ? recs.map(r => `<li>${clsOf(r.cls)}<b class="pr-gold rh-mono">${time(r.us)}</b><span>${esc(r.who)}</span></li>`)
          : (file?.records || []).slice(0, 4).map(r => `<li><span class="rq-tag">${esc(r.className || 'All classes')}</span><b class="rh-mono">${time(r.us)}</b><span>${esc([r.driver, r.wall ? day(r.wall) : ''].filter(Boolean).join(', '))}</span></li>`); // prettier-ignore
      return `<article class="lb-card" style="--sc:${T.colourOf(s.stage)}"><div class="lb-pic">${/^(data:image\/|sfpic:)/.test(String(s.record.picture || '')) ? `<img src="${esc(s.record.picture)}" alt="">` : drawing(s.stage)}</div><div class="lb-b"><div class="lb-t">${T.tile(s.stage, 'sm')}<h2>${esc(s.name)}</h2><span class="pr-pill${isMine(s) ? ' pr-vio' : ''}">${isMine(s) ? 'Mine' : 'Club'}</span></div><p>${esc([T.stageText(s.cfg), s.stage.lengthM ? St.distanceM(s.stage) + ' m' : ''].filter(Boolean).join(' · '))}</p>${rows.length ? `<ul>${rows.join('')}</ul>${!recs.length && file ? `<p class="lb-file">Records from the stage file${file.from ? ' ' + esc(file.from) : ''}. They stay apart from your club's own.</p>` : ''}` : '<p class="lb-file">No records yet.</p>'}${my ? `<p class="lb-my">My best <b class="rh-mono rh-best">${time(my.us)}</b> ${esc(my.carName)}</p>` : ''}</div><div class="lb-f">${K.btn('practise', 'Practise', { id: s.id })}<span class="pr-r">${K.btn('export', 'Export…', { id: s.id, icon: 'upload', cls: 'sm ghost' })}${K.menu('More about ' + s.name, [K.btn('stage-edit', 'Edit the stage…', { id: s.id }), K.btn('stage-mine', isMine(s) ? 'It is a club stage' : 'It is my home stage', { id: s.id }), ...(file ? [K.btn('stage-forget', 'Forget the times of the file', { id: s.id, cls: 'sm ru-del' })] : [])])}</span></div></article>`; // prettier-ignore
    };
    return `${K.head('Stage library', 'stagelibrary', K.btn('import', 'Import a stage…', { icon: 'download' }) + K.btn('stage-new', 'New stage', { cls: 'primary', icon: 'plus' }))}<div class="rq-strip pr-filter">${find(v.find, 'Search stages')}${FILTERS.map(([id, l, p]) => chip('l-only', id, l, v.stages.filter(p).length, v.only === id)).join('')}</div>${list.length ? `<div class="lb-cards">${list.map(card).join('')}</div>` : v.stages.length ? K.empty('search', 'Nothing found', 'No stage fits this search.') : K.empty('pin', 'No stages yet', 'Make one, or import the file of a stage that somebody sent you.')}`; // prettier-ignore
  }

  const api = { bests, best, runs, stats, library, recordsOf, drawing, clsOf, colour, chip, find, tabs, box, time, gap, tone, day, num, shortLine, PERIODS }; // prettier-ignore
  root.MyPages = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var MyPages: typeof MyPagesLib;
