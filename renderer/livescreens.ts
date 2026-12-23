// The Live Screens page (SlotForge Rally, approved mockup live-screens.html §1–3): the monitors, a card per screen with a live picture of what it shows,
// the settings of the chosen screen, and the network: the address with its QR code, which pages phones may open, the Director password and who follows.
// Everything it shows comes from livehost.ts and everything it changes goes back there. A part of the page is written again only when its text changed.
const LiveScreensLib = (function (root: any) {
  // any: the page's window, which the module hangs its global on
  const T = HallText,
    S = ScreenSet,
    { esc } = T;
  const ADV_KEY = 'sf-live-advanced';
  const ICONS: Record<string, string> = {
    monitor: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>',
    tv: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="m17 2-5 5-5-5"/>',
    laptop: '<rect x="4" y="4" width="16" height="11" rx="1.5"/><path d="M2 19h20l-1.5-4h-17z"/>',
    phone: '<rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M11 18h2"/>',
    wifi: '<path d="M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M2 9a15 15 0 0 1 20 0"/><circle cx="12" cy="19.5" r="1"/>',
    qr: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4v-3"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    table: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M3 15h18M9 4v16M15 4v16"/>',
    trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3a3 3 0 0 1-3 4M7 5H4a3 3 0 0 0 3 4"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    play: '<path d="M7 4v16l13-8z"/>',
    pause: '<path d="M8 5v14M16 5v14"/>',
    refresh: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
    printer: '<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 14h12v7H6z"/>',
    cycle: '<path d="M17 2l4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>',
    pin: '<path d="M12 22s7-6.5 7-12a7 7 0 0 0-14 0c0 5.5 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/>',
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
    alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
    back: '<path d="m15 18-6-6 6-6"/>',
    book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/>'
  };
  const ico = (n: string, size = 16) =>
    ICONS[n]
      ? `<svg class="ico" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n]}</svg>`
      : T.ico(n, size);

  let page: HTMLElement | null = null,
    sub: 'screens' | 'network' = 'screens',
    chosen = '',
    advanced = false,
    more = false,
    listKey = '',
    pics = new Map<string, ReturnType<typeof LiveShow.create>>(),
    off: (() => void) | null = null,
    clock: ReturnType<typeof setInterval> | null = null,
    password = false; // (the field for a new Director password is open)

  // ---- words ----
  const set = () => LiveHost.set();
  const live = () => LiveHost.state();
  const statusOf = (id: string) => live().screens.find(s => s.id === id) || null;
  const nameOf = (s: SF.LiveScreen) => S.label(s, LiveShow.nameOf);
  const event = () => HallControl.session()?.hall.event() || null;
  const stages = () => event()?.stages || [];
  // the layout for a new screen beside a stage: what the rules of the rally say, when it is here
  const sideLayout = () => {
    const id = HallControl.session()?.hall.cfg().show?.layout?.id;
    return id && LiveShow.needsStage(id) ? id : S.SIDE;
  };
  const stageOf = (n: number | null) => stages().find(s => s.stage === n) || null;
  const mainDisplay = () => live().displays.find(d => d.main) || null;
  const needs = (s: SF.LiveScreen) => S.list(s).some(x => LiveShow.needsStage(x.layout));
  // the display of a screen: where its window is, or the one it was put on
  function whereOf(s: SF.LiveScreen): { no: number; name: string; w: number; h: number; here: boolean } | null {
    const st = statusOf(s.id),
      d = live().displays.find(x => x.id === st?.displayId) || S.displayOf(s.monitor, live().displays);
    if (d) return { ...d, here: true };
    return s.monitor ? { ...s.monitor, here: false } : null;
  }
  function pill(s: SF.LiveScreen): string {
    const st = statusOf(s.id)?.state;
    if (s.on && needs(s) && s.stage === null) return '<span class="ls-pill amb">No stage</span>';
    if (st === 'showing') return '<span class="ls-pill ok live">Showing</span>';
    if (st === 'opening') return '<span class="ls-pill">Opening</span>';
    if (st === 'stuck') return '<span class="ls-pill amb">Did not open</span>';
    if (st === 'waiting') return '<span class="ls-pill amb">Monitor gone</span>';
    return `<span class="ls-pill">${s.kind === 'browser' && s.on ? 'Not opened yet' : 'Off'}</span>`;
  }
  const btn = (cls: string, attrs: string, inner: string) => `<button type="button" class="btn ${cls}" ${attrs}>${inner}</button>`;
  const sw = (field: string, on: boolean, label: string, extra = '') => `<input type="checkbox" class="ss-switch" data-f="${field}" aria-label="${esc(label)}"${on ? ' checked' : ''}${extra}>`; // prettier-ignore
  const onOff = (field: string, on: boolean, label: string) => `<span class="ss-swl">${on ? 'On' : 'Off'}</span>${sw(field, on, label)}`;
  const row = (title: string, hint: string, ctl: string, cls = '') => `<div class="ss-row ${cls}"><div class="ss-t"><b>${title}</b>${hint ? `<span class="ls-hint">${hint}</span>` : ''}</div><div class="ss-ctl">${ctl}</div></div>`; // prettier-ignore
  const step = (field: string, v: number, min: number, max: number, by: number, label: string) => `<span class="ss-step"><button type="button" class="ss-stepb" data-step="${field}" data-by="${-by}" aria-label="${esc(label)}: less">−</button><input type="number" inputmode="numeric" data-f="${field}" min="${min}" max="${max}" step="${by}" value="${v}" aria-label="${esc(label)}"><button type="button" class="ss-stepb" data-step="${field}" data-by="${by}" aria-label="${esc(label)}: more">+</button></span>`; // prettier-ignore
  const pick = (field: string, now: string, list: [string, string][], label: string) => `<select data-f="${field}" aria-label="${esc(label)}">${list.map(([v, t]) => `<option value="${esc(v)}"${v === now ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`; // prettier-ignore
  const stagePick = (id: string, now: number | null) => `<span class="ls-stages" role="group" aria-label="Stage">${stages().map(s => `<button type="button" data-stage="${s.stage}" data-of="${esc(id)}" style="--sc:${T.colourOf(s)}" aria-pressed="${s.stage === now}" title="Stage ${s.stage} · ${esc(s.name)}">${s.stage}</button>`).join('') || '<span class="muted">Open a rally first</span>'}</span>`; // prettier-ignore

  // ---- the parts of the page ----
  const NOTE = `<div class="ls-note"><span class="ls-note-tile">${ico('cast', 20)}</span><p class="ls-lead">A live screen is a window on a monitor or TV, or a page in a browser on the network, that shows the rally.</p><p class="ls-more">Each screen shows one layout, or a playlist of layouts that take turns. Stage-side screens follow one stage. Screens only show, they never change the rally.</p><p class="ls-use">${T.ico('arrow')}<span>Saved with the event; which monitor each is on stays with this computer. Layouts are made in Customization › Layouts.</span></p></div>`;
  function monitorsHtml(): string {
    const list = live().displays,
      mine = set().screens.find(s => s.id === chosen),
      at = mine ? (whereOf(mine)?.no ?? null) : (mainDisplay()?.no ?? null),
      size = (w: number) => Math.round(Math.min(200, 40 + w / 24));
    const gone = set().screens.filter(s => s.on && statusOf(s.id)?.state === 'waiting' && s.monitor);
    const what = (d: SF.LiveDisplay) => [...(d.main ? ['Main window'] : []), ...set().screens.filter(s => statusOf(s.id)?.displayId === d.id).map(s => `Screen ${s.no} · ${nameOf(s)}`)].join('<br>'); // prettier-ignore
    const tile = (no: number, name: string, w: number, h: number, text: string, cls: string) =>
      `<div class="ls-mon"><div class="${cls}" style="width:${size(w || 1920)}px;height:${Math.round((size(w || 1920) * (h || 1080)) / (w || 1920))}px"><small>${w} × ${h}</small>${no}</div><b>Display ${no} · ${esc(name)}</b><span>${text}</span></div>`;
    return `<div><div class="ls-eye">Monitors on this computer · ${list.length} found</div><div class="ls-map">${list.map(d => tile(d.no, d.name, d.w, d.h, what(d).split('<br>').map(esc).join('<br>') || 'Free', d.no === at ? 'sel' : '')).join('')}${gone.map(s => tile(s.monitor!.no, s.monitor!.name, s.monitor!.w, s.monitor!.h, `Not found · Screen ${s.no} waits`, 'gone')).join('')}</div></div>
<div class="ls-mons-side"><div>${btn('', 'data-do="identify"', `${ico('target')}Identify all`)}${btn('ghost', 'data-do="refresh"', `${ico('refresh')}Find monitors again`)}</div><span>${live().checked ? `Last check ${T.hm(live().checked)}${live().change ? ' · ' + esc(live().change) : ''}` : ''}</span></div>`; // prettier-ignore
  }
  function stripHtml(): string {
    const list = set().screens,
      total = list.length + 1,
      many = list.some(s => s.playlist && s.items.length > 1);
    return `${btn('primary', 'data-do="add"', `${T.ico('plus')}Add a screen`)}<span class="muted">${total} screen${total === 1 ? '' : 's'} · ${LiveHost.stateWords()}</span>${many ? `<span class="ls-end">${btn('sm ghost', 'data-do="pause"', set().paused ? `${ico('play')}Go on with the playlists` : `${ico('pause')}Pause all playlists`)}</span>` : ''}`; // prettier-ignore
  }
  function noticesHtml(): string {
    const main = mainDisplay();
    return LiveHost.troubles()
      .map(t => {
        const s = set().screens.find(x => x.id === t.id)!,
          name = `Screen ${s.no} (${esc(nameOf(s))}${s.stage ? `, Stage ${s.stage}` : ''})`;
        return t.what === 'monitor'
          ? `<div class="ls-warn">${ico('alert', 22)}<div><b>Display ${s.monitor?.no ?? ''} is not found</b><span>${name} is waiting for it. It opens again by itself when the monitor is back.</span></div><div>${main ? btn('sm', `data-do="here" data-id="${esc(s.id)}"`, `Show on Display ${main.no}`) : ''}</div></div>`
          : t.what === 'page'
            ? `<div class="ls-warn">${ico('alert', 22)}<div><b>${name.replace(/ \(.*/, '')} did not open</b><span>Its window is there, but its page did not come. Switch the screen off and on to try again.</span></div></div>`
            : `<div class="ls-warn">${T.ico('layers', 22)}<div><b>${name.replace(/ \(.*/, '')} has no stage</b><span>Its layout (${esc(LiveShow.nameOf(s.layout))}) follows this screen's stage. Pick one, or the clock stays empty.</span></div><div>${stagePick(s.id, null)}</div></div>`;
      })
      .join('');
  }
  function playWords(s: SF.LiveScreen): string {
    if (s.pin) return `Stage results of stage ${s.pin.stage}, until you take them off`;
    if (s.playlist && s.items.length) return `Playlist of ${s.items.length} · ${S.round(s)} s round${set().paused ? ' · paused' : ''}`;
    return `No playlist${needs(s) && s.between !== 'clock' ? ` · ${s.between === 'stage' ? 'stage results' : 'standings'} between cars` : ''}`;
  }
  function cardHtml(s: SF.LiveScreen): string {
    const at = whereOf(s),
      stage = stageOf(s.stage);
    const where =
      s.kind === 'browser'
        ? `${ico('wifi')}<b class="ls-num">${esc(screenAddress(s) || 'Sharing is off')}</b>`
        : `${ico(at && at.w >= 3000 ? 'tv' : 'monitor')}${at ? `Display ${at.no} · ${esc(at.name)} · ${statusOf(s.id)?.full || (s.full && !at.here) ? 'full screen' : s.full && statusOf(s.id)?.state !== 'showing' ? 'full screen' : 'window'}` : 'No monitor chosen'}`;
    return `<div class="ls-card-h"><b>Screen ${s.no} · ${esc(nameOf(s))}</b>${pill(s)}<input type="checkbox" class="ss-switch" data-on="${esc(s.id)}" aria-label="Show screen ${s.no}"${s.on ? ' checked' : ''}></div>
<div class="ls-facts"><span>${where}</span><span>${ico('monitor')}<b>${esc(LiveShow.nameOf(s.layout))}</b> · ${needs(s) ? (stage ? `${T.tile(stage, 'sm')} ${esc(stage.name)}` : s.stage ? `Stage ${s.stage}` : 'no stage') : 'Whole hall'}</span><span>${ico('cycle')}${playWords(s)}</span></div>
<div class="ls-btns">${s.pin ? btn('sm', `data-do="unpin" data-id="${esc(s.id)}"`, 'Take off the stage results') : ''}${s.kind === 'window' ? btn('sm', `data-do="identify" data-id="${esc(s.id)}"`, `${ico('target')}Identify`) : btn('sm', `data-do="copy" data-id="${esc(s.id)}"`, 'Copy the address')}${btn('sm ghost', `data-do="choose" data-id="${esc(s.id)}"`, 'Settings')}</div>`;
  }
  function mainHtml(): string {
    const d = mainDisplay();
    return `<div class="ls-card-h"><b>Main window</b><span class="ls-pill ok live">Showing</span></div>
<div class="ls-facts"><span>${ico('laptop')}${d ? `Display ${d.no} · ${esc(d.name)} · this window` : 'This window'}</span><span>${ico('monitor')}<b>Hall Control</b> · All stages</span><span>${ico('cycle')}No playlist</span></div>
<div class="ls-btns">${btn('sm', 'data-do="identify" data-id="main"', `${ico('target')}Identify`)}<span class="muted">The Director's window. Always on.</span></div>`;
  }
  const VIEW: Record<string, string> = { desk: 'Live Desk', screen: 'Screen', ...Object.fromEntries(S.PAGES.map(p => [p[0], p[1]])) };
  function phonesHtml(): string {
    const n = LiveHost.network(),
      list = n.viewers.filter(v => v.view !== 'screen'),
      by = new Map<string, number>();
    for (const v of list) by.set(VIEW[v.view], (by.get(VIEW[v.view]) || 0) + 1);
    const views = [...by].sort((a, b) => b[1] - a[1]).map(([t, k]) => `${esc(t)} ${k}`).join(' · '); // prettier-ignore
    return `<div class="ls-card-h"><b>Phones on the network</b>${n.on ? `<span class="ls-pill ok live">${list.length} following</span>` : '<span class="ls-pill">Off</span>'}</div>
<div class="ls-facts"><span>${ico('wifi')}${n.on ? `<b class="ls-num">${esc(address())}</b> · view only` : n.error ? esc(n.error) : 'Sharing is off: phones cannot follow yet'}</span><span>${T.ico('lock')}Director pages: ${!S.pages(state.settings.livePages).director ? 'switched off' : n.passwordSet ? `password set · ${n.directors ? `${n.directors} signed in` : 'nobody signed in'}` : 'no password, so closed'}</span><span>${ico('eye')}${views || 'Nobody follows now'}</span></div>
<div class="ls-btns">${btn('sm', 'data-do="network"', n.on ? `${ico('qr')}QR code` : `${ico('wifi')}Switch sharing on`)}${btn('sm ghost', 'data-do="netsettings"', 'Network settings')}</div>`;
  }
  const address = () => (LiveHost.network().urls[0]?.url || '').replace(/^http:\/\/|\/$/g, '');
  const screenAddress = (s: SF.LiveScreen) => (LiveHost.network().on && address() ? `${address()}/#live=${s.id}` : '');

  // ---- the settings of a screen ----
  function detailHtml(): string {
    const s = set().screens.find(x => x.id === chosen);
    if (!s)
      return `<header>${T.ico('info', 20)}<h3>Main window · Hall Control</h3></header><p class="muted">This is the window you work in. It has no settings here: it always shows Hall Control or the page you open. Choose a screen on the left, or add one.</p>`;
    const at = whereOf(s),
      st = stageOf(s.stage),
      side = needs(s),
      list = live().displays,
      layouts = LiveShow.choices().map((l): [string, string] => [l.id, l.name + (l.own ? ' (yours)' : '')]),
      shown = statusOf(s.id);
    const monitors: [string, string][] = [
      ...list.map((d): [string, string] => [String(d.id), `Display ${d.no} · ${d.name}${d.main ? ' (this window)' : ''}`]),
      ...(s.monitor && !S.displayOf(s.monitor, list)
        ? [['gone', `Display ${s.monitor.no} · ${s.monitor.name} (not found)`] as [string, string]]
        : []),
      ...(!s.monitor ? [['', 'The first free monitor'] as [string, string]] : [])
    ];
    const where =
      (advanced || s.kind === 'browser' ? row('Name', "Shown in this list and in the title of its window. Empty: the name of the layout.", `<input type="text" class="ss-text" data-f="name" maxlength="60" value="${esc(s.name)}" placeholder="${esc(LiveShow.nameOf(s.layout))}" aria-label="Name">`) : '') +
      (s.kind === 'window'
        ? row('Monitor', at ? `Display ${at.no} · ${esc(at.name)} · ${at.w} × ${at.h}.` : 'Pick where it goes.', pick('monitor', s.monitor ? (S.displayOf(s.monitor, list) ? String(S.displayOf(s.monitor, list)!.id) : 'gone') : '', monitors, 'Monitor')) +
          row('Full screen', at && mainDisplay()?.no === at.no ? 'Not on the monitor of this window: there it stays a window.' : 'No title bar or menu. Esc on that screen goes back to a window.', onOff('full', s.full, 'Full screen')) +
          row('Open when the event opens', '', onOff('auto', s.auto, 'Open when the event opens'))
        : row('Address', LiveHost.network().on ? 'Open it once in the browser of that TV, tablet or laptop, and leave it open.' : 'Switch sharing on first (Phones on the network).', `<code class="ls-num">${esc(screenAddress(s) || '–')}</code>${btn('sm', `data-do="copy" data-id="${esc(s.id)}"`, 'Copy')}`)); // prettier-ignore
    const items = s.items
      .map((x, i) => {
        const now = shown?.shown && s.playlist && shown.shown.index === i && shown.shown.what !== 'idle',
          words = now ? `<span data-left>${leftWords(shown!)}</span>` : ['rally-standings', 'rally-matrix'].includes(x.layout) ? 'pages by itself' : ''; // prettier-ignore
        return `<div class="ls-item${now ? ' now' : ''}" data-item="${i}" draggable="true"><button type="button" class="ls-grip" data-grip="${i}" aria-label="Move ${esc(LiveShow.nameOf(x.layout))}: arrow up or down" title="Drag, or use the arrow keys">⋮⋮</button><span class="ls-num">${i + 1}</span><div><b>${esc(LiveShow.nameOf(x.layout))}</b>${words ? `<small>${words}</small>` : ''}</div><span class="ls-sec">${step('sec:' + i, x.sec, S.SEC.min, S.SEC.max, 5, 'Seconds')}<span class="ss-unit">s</span></span>${btn('sm icon ghost', `data-do="drop" data-i="${i}" aria-label="Remove ${esc(LiveShow.nameOf(x.layout))}"`, T.ico('x'))}</div>`;
      })
      .join('');
    const add = `<div class="ls-add"><select data-f="additem" aria-label="Add a layout"><option value="">+ Add a layout</option>${layouts.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('')}</select><span>${s.items.length ? `Total round ${S.round(s)} s` : 'Add the layouts that take turns.'}</span></div>`; // prettier-ignore
    const what =
      row('Layout', esc(LiveShow.noteOf(s.layout)), pick('layout', s.layout, layouts.some(l => l[0] === s.layout) ? layouts : [[s.layout, LiveShow.nameOf(s.layout)], ...layouts], 'Layout')) +
      row('Stage', side ? (st ? `Stage ${st.stage} · ${esc(st.name)} · ${esc(T.stageText(HallControl.session()!.hall.cfgOf(st.stage)))}.` : 'Pick the stage this screen stands at.') : 'Only for one-stage layouts. This layout shows every stage.', side ? stagePick(s.id, s.stage) : '<span class="ls-none">Whole hall</span>', side ? '' : 'ss-off') +
      row('Playlist', side && !s.playlist ? 'A stage-side screen usually stays on its clock.' : 'Take turns between layouts. Off: always the layout above.', onOff('playlist', s.playlist, 'Playlist')); // prettier-ignore
    const finish = `${step('finishSec', s.finishSec, S.FINISH.min, S.FINISH.max, 1, 'Seconds')}<span class="ss-unit">s</span>${sw('finish', s.finish, 'Show a finish at once')}`;
    const rest =
      side && !s.playlist
        ? row('Between cars', 'After a finish: the Run Result, then this, then the next car.', `<span class="ss-seg" role="group" aria-label="Between cars">${[['clock', 'Clock'], ['stage', 'Stage results'], ['standings', 'Standings']].map(([v, t]) => `<button type="button" class="${s.between === v ? 'on' : ''}" aria-pressed="${s.between === v}" data-set="between" data-v="${v}">${t}</button>`).join('')}</span>`) +
          row('Hold the Run Result for', '', finish, 'ss-sub')
        : row('Show a finish at once', 'When any stage finishes a run, jump to its Run Result for a moment, then back.', finish, 'ss-sub') +
          (advanced && s.playlist ? row('Hold while a run is live', `Stay on ${esc(LiveShow.nameOf(S.list(s)[0].layout))} while any car is on a stage.`, onOff('hold', s.hold, 'Hold while a run is live'), 'ss-sub') : ''); // prettier-ignore
    const extra = `<button type="button" class="ls-fold" data-do="more" aria-expanded="${more}">Only if you need it · size, no rally open, mouse pointer, screen saver</button>${
      more
        ? `<div class="ss-sheet">${row('Size on the screen', 'Smaller when a TV cuts off its edges.', `${step('zoom', s.zoom, S.ZOOM.min, S.ZOOM.max, 1, 'Percent')}<span class="ss-unit">%</span>`)}${row('While no rally is open', 'Before the first car, or after the night.', pick('idle', s.idle, [['name', 'The name of the app'], ['home', 'Home for the audience'], ['black', 'Black']], 'While no rally is open'))}${S.list(s).some(x => x.layout === S.HOME) ? row('Home during the rally', 'The stages: who is on each stage now and next, and the standings.', pick('home', s.home, [['hall', 'The stages and the standings'], ['name', 'Only the name of the rally']], 'Home during the rally')) : ''}${row('Mouse pointer', 'Off: it hides after a moment.', onOff('pointer', s.pointer, 'Mouse pointer'))}${s.kind === 'window' ? row('Keep the monitor awake', 'No screen saver while this screen is open.', onOff('awake', s.awake, 'Keep the monitor awake')) : ''}</div>`
        : ''
    }`; // prettier-ignore
    return `<header><span class="ls-no">${s.no}</span><h3>Screen ${s.no} · ${esc(nameOf(s))}</h3>${pill(s)}<span class="ls-end">${s.kind === 'window' ? btn('sm', `data-do="identify" data-id="${esc(s.id)}"`, `${ico('target')}Identify`) : ''}${btn('sm ghost', 'data-do="look"', `${ico('eye')}Look here`)}</span></header>
<div class="ss-gh">Where</div><div class="ss-sheet">${where}</div><div class="ss-gh">What it shows</div><div class="ss-sheet">${what}${s.playlist ? `<div class="ls-list">${items}</div>${add}` : ''}</div><div class="ss-sheet">${rest}</div>${advanced ? extra : ''}
<div class="ls-foot">${btn('sm ghost', 'data-do="remove"', `${T.ico('trash')}Remove this screen`)}</div>`;
  }
  function leftWords(st: SF.LiveScreenStatus): string {
    const v = st.shown;
    if (v?.what === 'finish') return 'Showing a finish';
    if (v?.leftMs == null) return set().paused ? 'Now showing · paused' : 'Now showing';
    return `Now showing · ${Math.max(0, Math.ceil((v.leftMs - (Date.now() - st.at)) / 1000))} s left`;
  }

  // ---- no screens yet ----
  const emptyHtml = () => {
    const last = S.last(state.settings.liveScreens, set().eventId),
      n = stages().length;
    return `<div><span class="ls-note-tile">${ico('cast', 20)}</span><h3>No live screens yet</h3><ul><li>A TV for the hall: every stage, live clocks and the standings</li><li>A clock beside each stage: running time, splits and position</li><li>Phones follow along on the network, no app to install</li></ul><div class="ls-btns">${btn('primary', 'data-do="add"', `${T.ico('plus')}Add a screen`)}${last ? btn('', 'data-do="last"', `Use the ${T.plural(last.screens.length, 'screen')} of last time`) : ''}${n ? btn('', 'data-do="standard"', `Use the standard set (hall TV + ${T.plural(n, 'clock')})`) : ''}</div></div><div class="ls-pic" data-pic="empty"></div>`; // prettier-ignore
  };

  // ---- the network ----
  function networkHtml(): string {
    const n = LiveHost.network(),
      pages = S.pages(state.settings.livePages),
      list = n.viewers,
      target = set().screens.find(s => s.kind === 'window' && statusOf(s.id)?.state === 'showing');
    const tile = ([id, name, note, icon]: (typeof S.PAGES)[number]) => `<label class="ls-tile${id === 'director' ? ' dir' : ''}">${ico(icon)}<b>${esc(name)}</b><span>${esc(note)}</span><input type="checkbox" class="ss-switch" data-page="${id}" aria-label="${esc(name)}"${pages[id] ? ' checked' : ''}></label>`; // prettier-ignore
    const min = (since: number) => `${Math.max(0, Math.floor((Date.now() - since) / 60000))} min`;
    const qr = n.on
      ? n.urls.length
        ? `<div class="ls-qrimg">${n.urls[0].svg}</div><span class="ls-addr">${esc(address())}</span><small>Scan to follow the rally. Same Wi-Fi as this computer.</small>${n.urls.length > 1 ? `<small>Also: ${n.urls.slice(1).map(u => esc(u.url.replace(/^http:\/\/|\/$/g, ''))).join(', ')}</small>` : ''}${target ? btn('sm', `data-do="qr" data-id="${esc(target.id)}"`, `${ico('cast')}Show the QR on Screen ${target.no}`) : ''}${btn('sm ghost', 'data-do="print"', `${ico('printer')}Print a QR sheet`)}`
        : '<p class="muted">No Wi-Fi or network connection was found on this computer.</p>'
      : `<div class="ls-qroff">${ico('wifi', 40)}</div><b>Sharing is off</b><small>Phones, tablets and browser screens can follow once you switch it on. Only on your own Wi-Fi.</small>${n.error ? `<p class="error" role="alert">${esc(n.error)}</p>` : ''}`; // prettier-ignore
    return `<div class="ls-qrbox">${qr}<label class="ls-share"><span>Share on my network</span><input type="checkbox" class="ss-switch" data-share aria-label="Share on my network"${n.on ? ' checked' : ''}></label></div>
<div class="ls-net-cols"><div><div class="ss-gh">Follow the rally · view only</div><div class="ss-sheet">${S.PAGES.filter(p => p[0] !== 'director').map(tile).join('')}</div>${pages.mycar ? '<p class="ls-anycar muted">My car can follow any car without a login, so everyone on your Wi-Fi can see the times and places of every car.</p>' + phoneRows() : ''}</div>
<div><div class="ss-gh">Run the rally · Director password</div><div class="ss-sheet">${tile(S.PAGES.find(p => p[0] === 'director')!)}${row('Director password', n.passwordSet ? 'Set. Whoever knows it can run the stages from a phone.' : 'Not set: the Director page stays closed.', password ? `<input type="text" class="ss-text" id="ls-pass" maxlength="40" autocomplete="off" placeholder="New password" aria-label="New Director password">${btn('sm', 'data-do="passok"', 'Save')}` : `${n.passwordSet ? '<span class="ls-num ls-dots" aria-hidden="true">●●●●●●</span>' : ''}${btn('sm', 'data-do="pass"', n.passwordSet ? 'Change' : 'Set one')}`)}${n.on && n.passwordSet && pages.director ? row('Pair a phone', 'A QR code that logs one phone in, without typing.', btn('sm', 'data-do="pair"', `${ico('qr')}Show the code`)) : ''}</div>
<div class="ss-gh">Connected now · ${T.plural(list.length, 'device')}</div><div class="ss-sheet">${list.map(v => `<div class="ls-dev">${ico(/TV|Windows|Mac|Linux/.test(v.device) ? 'monitor' : 'phone')}<span>${esc(v.device)}<small>${esc(VIEW[v.view])}${v.of ? ' · ' + esc(v.view === 'screen' ? nameOfScreen(v.of) : v.of) : ''}</small></span><span class="ls-num">${min(v.since)}</span></div>`).join('') || `<p class="ls-nobody muted">${n.on ? 'Nobody follows yet. Scan the code with a phone.' : 'Nobody: sharing is off.'}</p>`}</div></div></div>`; // prettier-ignore
  }
  // (only with My car on: that is the page the card is on)
  function phoneRows(): string {
    const on = state.settings.phoneService === true,
      sw = (key: string, label: string, v: boolean, off = false) =>
        `<input type="checkbox" class="ss-switch" data-phone="${key}" aria-label="${label}"${v ? ' checked' : ''}${off ? ' disabled' : ''}>`;
    return `<div class="ss-gh">Game systems on My car</div><div class="ss-sheet">${row('Racers choose on their phone', 'Tyres, fuel and repairs of the car a phone follows, until that car is called. The desk sees each card in the Service park and accepts it.', sw('phoneService', 'Racers choose on their phone', on))}${on ? row('Count at once', 'A card counts without the desk. My car has no login: anyone on your Wi-Fi can then choose for any car.', sw('phoneServiceNow', 'Count at once', state.settings.phoneServiceNow === true)) : ''}${row('Show what the game systems did', `The runs of the car a phone follows: the measured time, what a puncture, tyres or damage added, and why. There is no login: anyone on your Wi-Fi can follow any car.${on ? ' Always on while racers choose on their phone.' : ''}`, sw('phoneEffects', 'Show what the game systems did', on || state.settings.phoneEffects === true, on))}</div>`;
  }
  const nameOfScreen = (id: string) => {
    const s = set().screens.find(x => x.id === id);
    return s ? `${s.no} ${nameOf(s)}` : '';
  };

  // ---- drawing ----
  const at = (sel: string) => page!.querySelector(sel) as HTMLElement | null;
  function part(name: string, html: string) {
    const el = at(`[data-part="${name}"]`);
    if (!el) return;
    // (a field that is being typed in keeps the focus and what was typed)
    const f = el.contains(document.activeElement) ? (document.activeElement as HTMLInputElement) : null,
      key = f?.dataset?.f || (f?.id ? '#' + f.id : ''),
      typed = f && key && f.type !== 'checkbox' && f.tagName === 'INPUT' ? f.value : null;
    if (!T.patch(el, html) || !key) return;
    const again = (key[0] === '#' ? el.querySelector(key) : [...el.querySelectorAll('[data-f]')].find((x: HTMLElement) => x.dataset.f === key)) as HTMLInputElement | null; // prettier-ignore
    if (typed !== null && again && document.hasFocus()) again.value = typed;
    again?.focus({ preventScroll: true });
  }
  function build() {
    dropPics();
    listKey = '';
    page!.innerHTML =
      sub === 'network'
        ? `<h1 class="ls-h1"><button type="button" class="btn sm ghost" data-do="screens">${ico('back')}Live Screens</button><span>Network</span><button type="button" class="ru-help" data-hlp-open="network" aria-label="Help: Network" title="Help">?</button><span class="ls-end" data-part="server"></span></h1><div class="ls-net" data-part="network"></div>`
        : `<h1 class="ls-h1"><span>Live Screens</span><button type="button" class="ru-help" data-hlp-open="livescreens" aria-label="Help: Live Screens" title="Help">?</button><span class="ls-end"><span class="ls-simadv" role="group" aria-label="How much to show"><button type="button" data-adv="0">Simple</button><button type="button" data-adv="1">Advanced</button></span></span></h1>${NOTE}<div class="ls-mons" data-part="monitors"></div><div data-part="notices" class="ls-notices"></div><div data-part="race"></div><div class="ls-empty" data-part="empty" hidden></div><div class="ls-grid"><div><div class="ls-strip" data-part="strip"></div><div class="ls-cards" data-cards></div></div><div class="ls-detail" data-part="detail"></div></div>`; // prettier-ignore
  }
  function dropPics() {
    pics.forEach(p => p.dispose());
    pics = new Map();
  }
  // what a window says it shows, for its picture
  const mirror = (id: string) => (): SF.LiveScreenView | null => {
    const v = statusOf(id)?.shown;
    return v ? { what: v.what, layout: v.layout, stage: v.stage, index: v.index, until: null } : null;
  };
  function cards() {
    const list = set().screens,
      box = at('[data-cards]')!,
      key = list.map(s => s.id).join();
    if (key !== listKey || !box.childElementCount) {
      listKey = key;
      dropPics();
      const card = (id: string, no: string) => `<article class="ls-card" data-card="${esc(id)}"><div class="ls-pic" data-pic="${esc(id)}">${no ? `<span class="ls-pic-no">${no}</span>` : ''}</div><div data-part="card-${esc(id)}"></div></article>`; // prettier-ignore
      box.innerHTML = card('main', '1') + list.map(s => card(s.id, String(s.no))).join('') + card('phones', '');
      // (the pictures: made with the card, drawn twice a second)
      const pic = (id: string, screen: SF.LiveScreen, mine?: () => SF.LiveScreenView | null) => {
        const host = document.createElement('div');
        at(`[data-pic="${id}"]`)!.prepend(host);
        pics.set(id, LiveShow.create(host, { screen, source: LiveHost, base: 960, every: 500, ...(mine ? { mirror: mine } : {}) }));
      };
      pic('main', S.clean({ id: 'main', layout: 'rally-hall-control', finish: false })!);
      for (const s of list) pic(s.id, s, mirror(s.id));
    }
    part('card-main', mainHtml());
    for (const s of list) {
      part('card-' + s.id, cardHtml(s));
      pics.get(s.id)?.set({ ...s, playlist: false, finish: false }, true);
    }
    part('card-phones', phonesHtml());
    const count = `<span>${ico('phone', 28)}<b class="ls-num">${LiveHost.counts().phones}</b></span>`;
    T.patch(at('[data-pic="phones"]'), count);
    box.querySelectorAll('[data-card]').forEach((el: HTMLElement) => {
      const s = list.find(x => x.id === el.dataset.card),
        on = el.dataset.card === chosen;
      el.className = `ls-card${on ? ' on' : ''}${s && statusOf(s.id)?.state === 'waiting' ? ' warn' : ''}${s && statusOf(s.id)?.state !== 'showing' ? ' off' : ''}`;
    });
  }
  function draw() {
    if (!page?.isConnected) return;
    if (sub === 'network') {
      const n = LiveHost.network();
      part('server', `<span class="ls-pill ${n.on ? 'ok live' : ''}">${n.on ? 'Server on' : 'Server off'}</span>`);
      part('network', networkHtml());
      return;
    }
    if (chosen && !set().screens.some(s => s.id === chosen)) chosen = '';
    if (!chosen && set().screens.length) chosen = set().screens[0].id;
    page.querySelectorAll('[data-adv]').forEach((b: HTMLElement) => b.setAttribute('aria-pressed', String((b.dataset.adv === '1') === advanced))); // prettier-ignore
    const none = !set().screens.length;
    cards();
    part('monitors', monitorsHtml());
    part('notices', noticesHtml());
    const empty = at('[data-part="empty"]')!;
    empty.hidden = !none;
    if (none) {
      const was = empty.innerHTML;
      part('empty', emptyHtml());
      if (empty.innerHTML !== was) {
        pics.get('empty')?.dispose();
        const host = document.createElement('div');
        at('[data-pic="empty"]')!.append(host);
        const sample = RallyWidgets.sampleState('now', null);
        pics.set('empty', LiveShow.create(host, { screen: S.clean({ id: 'empty', finish: false })!, source: { frame: () => sample.rally!, nowUs: () => sample.nowUs! }, base: 960, every: 60000 })); // prettier-ignore
      }
    }
    // (one red button: while there are no screens it stands in the empty card)
    (at('.ls-strip') as HTMLElement).hidden = none;
    at('[data-part="detail"]')!.hidden = none;
    at('.ls-grid')!.classList.toggle('one', none);
    if (!none) {
      part('strip', stripHtml());
      part('detail', detailHtml());
    }
  }

  // ---- what the page changes ----
  const patch = (id: string, p: Partial<SF.LiveScreen>) =>
    LiveHost.change(x => {
      const s = x.screens.find(y => y.id === id);
      if (s) Object.assign(s, p);
    });
  function field(el: HTMLInputElement | HTMLSelectElement) {
    const f = el.dataset.f!,
      s = set().screens.find(x => x.id === chosen);
    if (!s) return;
    const on = (el as HTMLInputElement).checked,
      n = Math.round(Number(el.value));
    if (f === 'monitor') {
      const d = live().displays.find(x => String(x.id) === el.value);
      return void (d && patch(s.id, { monitor: S.monitorOf(d) }));
    }
    if (f === 'additem') return void (el.value && patch(s.id, { items: [...s.items, { layout: el.value, sec: S.SEC.standard }] }));
    if (f.startsWith('sec:')) {
      const i = Number(f.slice(4));
      return void patch(s.id, { items: s.items.map((x, k) => (k === i && n ? { ...x, sec: n } : x)) });
    }
    if (f === 'playlist' && on && !s.items.length)
      return void patch(s.id, { playlist: true, items: [{ layout: s.layout, sec: 40 }, { layout: s.layout === 'rally-standings' ? 'rally-matrix' : 'rally-standings', sec: 20 }] }); // prettier-ignore
    if (f === 'layout') return void patch(s.id, { layout: el.value });
    if (el.type === 'checkbox') return void patch(s.id, { [f]: on });
    if (el.type === 'number') return void (n && patch(s.id, { [f]: n }));
    patch(s.id, { [f]: el.value });
  }
  function move(from: number, to: number) {
    const s = set().screens.find(x => x.id === chosen);
    if (!s || to < 0 || to >= s.items.length || from === to) return;
    const items = [...s.items];
    items.splice(to, 0, ...items.splice(from, 1));
    patch(s.id, { items });
  }
  async function add() {
    const opt = (what: string, icon: string, title: string, note: string) => `<button type="button" class="ls-opt" data-kind="${what}"><i>${icon}</i><b>${title}</b><span>${note}</span></button>`; // prettier-ignore
    const n = stages().length,
      kind = await ask('Add a screen', opt('window', ico('monitor', 20), 'A window on a monitor or TV', 'Plugged into this computer (HDMI, DisplayPort). Full screen on the monitor you pick.') + opt('browser', ico('wifi', 20), 'A browser screen on the network', 'A smart TV, tablet or old laptop in the hall opens its own address and shows the layout you pick.') + opt('standard', T.ico('layers', 20), 'The standard set', n ? `A hall TV and one clock per stage (${n + 1} screens), ready to place on your monitors.` : 'A hall TV and one clock per stage. Open a rally first.')); // prettier-ignore
    if (kind === 'standard') return standard();
    if (kind !== 'window' && kind !== 'browser') return;
    const others = set().screens,
      hall = !others.some(s => s.layout === S.HALL),
      free = live().displays.find(d => !d.main && !others.some(s => s.on && S.displayOf(s.monitor, live().displays)?.id === d.id)),
      s = S.make({ others, kind, layout: hall ? S.HALL : sideLayout(), stageLayout: !hall, monitor: kind === 'window' && free ? S.monitorOf(free) : null }); // prettier-ignore
    chosen = s.id;
    await LiveHost.change(x => void x.screens.push(s));
  }
  function standard() {
    const list = S.standard(stages(), live().displays, sideLayout());
    if (!set().screens.length) chosen = list[0].id;
    return LiveHost.change(x => {
      for (const s of list) x.screens.push({ ...s, no: Math.max(1, ...x.screens.map(y => y.no)) + 1 });
    });
  }
  // a small window with buttons; gives the data-kind of the one that was pressed
  function ask(title: string, body: string, wide = false): Promise<string> {
    return new Promise(resolve => {
      const box = document.createElement('dialog');
      box.className = `ls-dlg${wide ? ' wide' : ''}`;
      box.setAttribute('aria-label', title);
      box.innerHTML = `<div class="ls-eye">${esc(title)}</div>${body}<div class="ls-btns">${btn('ghost', 'data-kind=""', 'Close')}</div>`;
      box.onclick = (ev: MouseEvent) => {
        const b = (ev.target as HTMLElement).closest('[data-kind]') as HTMLElement | null;
        if (!b && ev.target !== box) return;
        box.returnValue = b?.dataset.kind || '';
        box.close(box.returnValue);
      };
      box.onclose = () => {
        box.remove();
        resolve(box.returnValue);
      };
      document.body.appendChild(box);
      box.showModal();
    });
  }
  // what a screen shows, large in this window
  async function look() {
    const s = set().screens.find(x => x.id === chosen);
    if (!s) return;
    const done = ask(`Screen ${s.no} · ${nameOf(s)}`, '<div class="ls-pic" data-look></div>', true),
      host = document.createElement('div');
    document.querySelector('.ls-dlg [data-look]')!.append(host);
    const show = LiveShow.create(host, { screen: s, source: LiveHost, base: 1280, ...(statusOf(s.id)?.state === 'showing' ? { mirror: mirror(s.id) } : {}) }); // prettier-ignore
    await done;
    show.dispose();
  }
  async function pair() {
    const p = await api.netPair();
    if (p.error) return void Dialog.alert(p.error);
    const min = Math.round((Date.parse(p.expiresAt) - Date.now()) / 60000);
    await ask('Pair a phone', `<div class="ls-pair">${p.urls.map((u: { svg: string; url: string }) => `<div><div class="ls-qrimg">${u.svg}</div><code>${esc(u.url.replace(/#pair=.*/, ''))}</code></div>`).join('')}</div><p class="muted">Scan it with the camera of the phone: it opens the rally pages, logged in as Director. For one phone, once, within ${min} minutes.</p>`); // prettier-ignore
  }
  async function print() {
    const u = LiveHost.network().urls[0];
    if (!u) return;
    try {
      const name = event()?.name || (state.settings.appName || '').trim() || DEFAULT_NAME;
      const r = await api.exportPdf(Report.qrHtml({ mono: state.settings.pdfMode === 'mono', title: name, url: u.url, svg: u.svg }), 'QR code rally.pdf'); // prettier-ignore
      if (r?.saved) Dialog.alert('Saved to ' + r.path);
    } catch (e) {
      Dialog.alert('Could not make the PDF: ' + (e as Error).message);
    }
  }
  async function settings(p: Partial<SF.Settings>) {
    state.settings = await api.setSettings(p);
    await LiveHost.readNetwork();
  }
  async function act(b: HTMLElement) {
    const { do: what, id = '' } = b.dataset;
    switch (what) {
      case 'add':
        return add();
      case 'standard':
        return standard();
      case 'last': {
        const last = S.last(state.settings.liveScreens, set().eventId);
        return last && LiveHost.change(x => void (x.screens = last.screens));
      }
      case 'unpin':
        return patch(id, { pin: null });
      case 'identify':
        return api.screensIdentify(id || null);
      case 'refresh':
        return LiveHost.take(await api.screensRefresh());
      case 'pause':
        return LiveHost.change(x => void (x.paused = !x.paused));
      case 'choose':
        chosen = id;
        draw();
        return at('[data-part="detail"]')?.scrollIntoView({ block: 'nearest' });
      case 'here': {
        const d = mainDisplay();
        return d && patch(id, { monitor: S.monitorOf(d) });
      }
      case 'drop':
        return patch(chosen, {
          items: set()
            .screens.find(s => s.id === chosen)!
            .items.filter((_, i) => i !== Number(b.dataset.i))
        });
      case 'remove': {
        const s = set().screens.find(x => x.id === chosen)!;
        if (!(await Dialog.confirm(`Screen ${s.no} (${nameOf(s)}) and its settings go. Its window closes.`, { title: 'Remove this screen?', ok: 'Remove it', cancel: 'Keep it', danger: true }))) return; // prettier-ignore
        chosen = '';
        return LiveHost.change(x => void (x.screens = x.screens.filter(y => y.id !== s.id)));
      }
      case 'more':
        more = !more;
        return draw();
      case 'look':
        return look();
      case 'copy': {
        const s = set().screens.find(x => x.id === (id || chosen)),
          url = s && screenAddress(s);
        if (!url) return Dialog.alert('Switch sharing on first: then this screen has an address.');
        await navigator.clipboard.writeText('http://' + url);
        b.textContent = 'Copied';
        return;
      }
      case 'network':
      case 'screens':
        sub = what;
        build();
        return draw();
      case 'netsettings':
        state.tab = 'settings';
        state.settingsSub = 'sharing';
        return render();
      case 'pass':
        password = true;
        draw();
        return document.getElementById('ls-pass')?.focus();
      case 'passok':
        password = false;
        return settings({ netPassword: (document.getElementById('ls-pass') as HTMLInputElement).value.trim() });
      case 'pair':
        return pair();
      case 'print':
        return print();
      case 'qr':
        return api.screensQr(id);
    }
  }
  function bind(el: HTMLElement) {
    const failed = (e: unknown) => {
      console.error(e);
      Dialog.alert('That did not work: ' + ((e as Error)?.message || e));
    };
    el.addEventListener('click', (ev: MouseEvent) => {
      const t = ev.target as HTMLElement,
        b = t.closest('button') as HTMLButtonElement | null;
      if (b?.dataset.do) return void act(b).catch(failed);
      if (b?.dataset.stage) return void patch(b.dataset.of!, { stage: Number(b.dataset.stage) });
      if (b?.dataset.set) return void patch(chosen, { [b.dataset.set]: b.dataset.v });
      if (b?.dataset.adv) {
        advanced = b.dataset.adv === '1';
        try {
          localStorage.setItem(ADV_KEY, advanced ? '1' : '');
        } catch {
          /* (no storage: it is chosen again next time) */
        }
        return draw();
      }
      if (b?.dataset.step) {
        const f = b.parentElement!.querySelector('input') as HTMLInputElement;
        f.value = String(Math.max(Number(f.min), Math.min(Number(f.max), Number(f.value) + Number(b.dataset.by))));
        return field(f);
      }
      const card = t.closest('[data-card]') as HTMLElement | null;
      if (card && !t.closest('input,button') && set().screens.some(s => s.id === card.dataset.card)) {
        chosen = card.dataset.card!;
        draw();
      }
    });
    el.addEventListener('change', (ev: Event) => {
      const t = ev.target as HTMLInputElement;
      if (t.dataset.on) return void patch(t.dataset.on, { on: t.checked });
      if (t.dataset.page) return void settings({ livePages: { ...S.pages(state.settings.livePages), [t.dataset.page]: t.checked } }).catch(failed); // prettier-ignore
      if (t.dataset.phone) return void settings({ [t.dataset.phone]: t.checked }).catch(failed);
      if ('share' in t.dataset) return void settings({ netOn: t.checked }).catch(failed);
      if (t.dataset.f) field(t);
    });
    el.addEventListener('keydown', (ev: KeyboardEvent) => {
      const g = (ev.target as HTMLElement).closest('[data-grip]') as HTMLElement | null;
      if (ev.key === 'Enter' && (ev.target as HTMLElement).id === 'ls-pass') return (at('[data-do="passok"]') as HTMLElement).click();
      if (!g || !['ArrowUp', 'ArrowDown'].includes(ev.key)) return;
      ev.preventDefault();
      const i = Number(g.dataset.grip),
        to = i + (ev.key === 'ArrowUp' ? -1 : 1);
      move(i, to);
      (at(`[data-grip="${to}"]`) as HTMLElement | null)?.focus();
    });
    let from = -1;
    el.addEventListener('dragstart', (ev: DragEvent) => {
      const it = (ev.target as HTMLElement).closest?.('[data-item]') as HTMLElement | null;
      from = it ? Number(it.dataset.item) : -1;
    });
    el.addEventListener('dragover', (ev: DragEvent) => {
      if (from >= 0 && (ev.target as HTMLElement).closest('[data-item]')) ev.preventDefault();
    });
    el.addEventListener('drop', (ev: DragEvent) => {
      const it = (ev.target as HTMLElement).closest('[data-item]') as HTMLElement | null;
      if (it && from >= 0) move(from, Number(it.dataset.item));
      from = -1;
    });
  }

  // draws the page in `view` (app.ts render, tab 'live')
  let asked = 0; // (one more with every opening and every leaving of the page)
  async function renderPage(view: HTMLElement) {
    hide();
    try {
      advanced = localStorage.getItem(ADV_KEY) === '1';
    } catch {
      /* (no storage: Simple) */
    }
    const mine = ++asked;
    await LiveShow.load();
    // (another page was asked for while the layouts were read: it stays, and this one does not start its clock and listener behind it)
    if (mine !== asked) return;
    page = document.createElement('div');
    page.className = 'lsm';
    bind(page);
    view.replaceChildren(page);
    build();
    off = LiveHost.onChange(what => {
      if (what !== 'frame' || !page?.querySelector('[data-part="detail"]')) draw();
    });
    clock = setInterval(() => {
      const el = page?.querySelector('[data-left]'),
        st = statusOf(chosen);
      if (el && st) T.text(el, leftWords(st));
      if (sub === 'network') draw();
    }, 1000);
    LiveHost.readNetwork();
    draw();
  }
  function hide() {
    asked++;
    off?.();
    off = null;
    if (clock) clearInterval(clock);
    clock = null;
    dropPics();
    page = null;
    password = false;
  }
  const open = (what: typeof sub = 'screens') => {
    sub = what;
    state.tab = 'live';
    return render();
  };

  const pub = { render: renderPage, hide, open, ico };
  root.LiveScreens = pub;
  return pub;
})(typeof window !== 'undefined' ? window : globalThis);
declare var LiveScreens: typeof LiveScreensLib;
