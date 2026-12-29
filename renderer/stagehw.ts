// App Settings › Timing Hardware for the hall (docs/previews/hardware.html §1–3, 9–11): the Timing Desk with a card per stage, the Devices, the sensor test
// per stage, what the lanes of a DS or Trackmate time, the backup keys, and the window that says what times a stage. Pure: it makes HTML from the views of
// stagesources.ts and the instances of devices.ts; hwdeskview.ts puts it on the page and does what the buttons say (data-sh-…).
const StageHwLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const Src: typeof StageSourcesLib = node ? require!('./stagesources.js') : root.StageSources;
  const Facts: typeof DeviceFactsLib = node ? require!('./devicefacts.js') : root.DeviceFacts;
  const Keys: typeof KeyboardDeviceLib = node ? require!('./keyboarddevice.js') : root.KeyboardDevice;
  const Limits: typeof StageLimitsLib = node ? require!('./stagelimits.js') : root.StageLimits;
  const Repeat: typeof LightRepeatLib = node ? require!('./lightrepeat.js') : root.LightRepeat;
  const Test: typeof StageTestLib = node ? require!('./stagetest.js') : root.StageTest;
  type View = SF.StageHardware;
  type Device = SF.DeviceInstance;

  const esc = (v: unknown) =>
    String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
  // text with its ports, pins, keys, numbers and times in the number font
  const num = (t: string) =>
    esc(t).replace(
      /(?<![\w&#])(?:COM\d+|USB [0-9A-F]{4}:[0-9A-F]{4}|GPIO \d+|F\d+(?:–F\d+)?|±?\d[\d.:–]*(?:×|(?: (?:ms|µs|s|baud)\b)?)|[AD]\d+)(?!\w)/g,
      m => `<span class="num">${m}</span>`
    );
  const P: Record<string, string> = {
    board: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>',
    box: '<rect x="3" y="7" width="18" height="10" rx="2"/><path d="M7 7V4M12 7V4M17 7V4M7 20v-3M12 20v-3M17 20v-3"/>',
    virtual: '<path d="M20 11a8 8 0 0 0-14.3-4L3 9.5M4 13a8 8 0 0 0 14.3 4l2.7-2.5M3 4.5v5h5M21 19.5v-5h-5"/>',
    keyboard: '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
    timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M9 2h6"/>',
    check: '<path d="m5 12 5 5 9-10"/>',
    power: '<path d="M12 3v9M6.3 7a8 8 0 1 0 11.4 0"/>',
    hand: '<path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V11M11 10.5v-6a1.5 1.5 0 0 1 3 0v6M14 11V6.5a1.5 1.5 0 0 1 3 0V14a7 7 0 0 1-7 7c-2.5 0-4-1-5.3-3.2L3 14.5a1.5 1.5 0 0 1 2.5-1.6L8 15.5"/>',
    bulb: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.8 10.6c.7.6 1.1 1.4 1.3 2.4h5c.2-1 .6-1.8 1.3-2.4A6 6 0 0 0 12 3z"/>',
    cut: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M8.6 7.8 20 16M8.6 16.2 20 8"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    usb: '<circle cx="12" cy="20" r="2"/><path d="M12 18V3M9 6l3-3 3 3M12 14l-5-3V8M12 12l5-3V7"/><circle cx="7" cy="7" r="1.4"/><path d="M15.6 4.6h2.8v2.8h-2.8z"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
    alert: '<path d="M12 3 2 20h20zM12 10v4M12 17h.01"/>',
    lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    wrench: '<path d="M14.5 6.5a4 4 0 0 1 5-1l-2.8 2.8 1 1L20.5 6.5a4 4 0 0 1-5.3 5.3L7 20a2.1 2.1 0 0 1-3-3l8.2-8.2a4 4 0 0 1 2.3-2.3z"/>',
    car: '<path d="M3 14l2-5a2 2 0 0 1 2-1h8l3 5 3 1v4H3z"/><circle cx="7.5" cy="18" r="1.8"/><circle cx="17" cy="18" r="1.8"/>'
  };
  const ic = (name: string, cls = '') => `<svg class="sh-ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[name] || ''}</svg>`;
  const tile = (s: SF.RallyStage, size = '') => `<span class="sh-stn ${size}" style="--c:${Src.colourOf(s)}">${s.stage}</span>`;
  const pill = (tone: string, text: string, run = false) => `<span class="sh-pill ${tone}${run ? ' run' : ''}"><i></i>${esc(text)}</span>`;
  const btn = (attr: string, text: string, o: { cls?: string; icon?: string; off?: boolean } = {}) =>
    `<button type="button" class="btn ${o.cls ?? 'sm'}" ${attr}${o.off ? ' disabled' : ''}>${o.icon ? ic(o.icon, 's') : ''}${esc(text)}</button>`;
  const cap = (key: string, flash = false) => (key ? `<kbd class="sh-kc${flash ? ' hit' : ''}">${esc(key)}</kbd>` : '');
  const seg = (name: string, list: [string, string][], now: string, label: string) =>
    `<span class="sh-seg" role="group" aria-label="${esc(label)}">${list.map(([id, t]) => `<button type="button" data-sh-${name}="${id}" aria-pressed="${id === now}">${esc(t)}</button>`).join('')}</span>`;
  const head = (title: string, sub: string, right = '') =>
    `<header class="sh-head"><div><h2>${esc(title)}</h2><small>${esc(sub)}</small></div>${right ? `<div class="r">${right}</div>` : ''}</header>`;
  const two = (n: number) => String(n).padStart(2, '0');
  // the time of day of a moment (epoch ms): 20:42:45.79
  function clock(wall: number, dp = 2) {
    const d = new Date(wall);
    return `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}.${String(d.getMilliseconds()).padStart(3, '0').slice(0, dp)}`;
  }
  const ago = (ms: number) => (ms < 60000 ? `${(ms / 1000).toFixed(1)} s ago` : `${Math.round(ms / 60000)} min ago`);
  const plural = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;

  // ---- the Timing Desk ----
  type Now = {
    /** ms on the steady clock, and what it takes to the time of day */
    now: number;
    wall: number;
    last(device: string, input: string): SF.DeviceEvent | null;
    live?(stage: number): SF.StageLive | null;
    advanced?: boolean;
    /** the decimals of a time of day (App Settings › Display and units) */
    dp?: number;
  };
  // the last crossing of a stage: which role, and when
  function lastOf(v: View, o: Now) {
    let best: { label: string; at: number } | null = null;
    for (const r of v.roles) {
      const e = r.input ? o.last(r.device, r.input) : null;
      if (e && (!best || e.at > best.at)) best = { label: r.label, at: e.at };
    }
    return best;
  }
  function rolesHtml(v: View, o: Now, live: SF.StageLive | null) {
    return `<div class="sh-roles">${v.roles
      .map(r => {
        const e = r.input ? o.last(r.device, r.input) : null,
          since = e ? o.now - e.at : Infinity,
          armed = live?.armed?.some(a => a.role === r.at.role && (a.lane || 0) === (r.at.lane || 0)),
          lane = v.device?.facts.inputs === 'lapLine' || v.device?.facts.inputs === 'sensors',
          tone = !r.where ? 'miss' : since < 900 ? 'hit' : armed ? 'armed' : '',
          under = !r.where ? 'no sensor' : lane && since < 600000 ? ago(since) : r.where;
        const more = o.advanced && r.where ? `<small>${num(e ? clock(e.at + o.wall, 3) : 'not seen yet')}</small>${v.device?.blackout ? `<small title="Blackout: two pulses closer together than this count as one">${num(v.device.blackout(r.input) + ' ms')}</small>` : ''}` : ''; // prettier-ignore
        return `<div class="sh-rl ${tone}"><i></i><b>${esc(r.label)}</b><small>${esc(under)}</small>${more}</div>`;
      })
      .join('')}</div>`;
  }
  const gantry = (reds = 0, green = false, big = false) =>
    `<span class="sh-gan${big ? ' big' : ''}" role="img" aria-label="Start lights: ${green ? 'green' : reds ? reds + ' red' : 'off'}">${[1, 2, 3, 4, 5].map(i => `<b class="${i <= reds ? 'r' : ''}"></b>`).join('')}<span></span><b class="${green ? 'g' : ''}"></b></span>`;
  function outputsHtml(v: View, live: SF.StageLive | null) {
    const f = v.device?.facts,
      on = f?.virtual ? { lights: true, power: true, marshal: false } : v.source?.outputs || {};
    if (!f) return '';
    // (the board cut it by itself, and a person has to give it back)
    const held = v.device?.powerHeld?.(v.stage.stage);
    if (held)
      return `<div class="sh-out"><span class="sh-o">${ic('power', 's')}Power <b>off</b></span><span class="sh-o na">${esc(held)}</span>${btn(`data-sh-back="${esc(v.stage.id)}"`, 'Power back on')}</div>`;
    const na = (icon: string, t: string) => `<span class="sh-o na">${ic(icon, 's')}${t}</span>`,
      yes = (icon: string, t: string, w: string) => `<span class="sh-o">${ic(icon, 's')}${t} <b>${w}</b></span>`;
    return `<div class="sh-out">${
      on.lights
        ? `<span class="sh-o">${gantry(live?.reds, live?.green)}</span>`
        : na('bulb', v.startType === 'standing' ? 'Lights on the screen' : 'No lights')
    }${on.power && (f.virtual || Limits.relay(v)) ? yes('power', 'Power', live ? (live.power ? 'on' : 'off') : 'relay') : na('power', 'No power control')}${
      on.marshal ? yes('hand', 'Marshal', 'ready') : f.maxCut ? '' : na('cut', 'Max time: clock only')
    }${v.repeats?.length ? yes('bulb', 'Lights also on', esc(v.repeats.join(' + '))) : ''}</div>`;
  }
  // what is wrong with a stage in a word or two, and the buttons that put it right
  const WORD: Record<SF.StageIssue['code'], string> = {
    noSource: 'No source yet',
    unknownDevice: 'Device not known',
    unknownInput: 'Role missing',
    roleTwice: 'Set twice',
    inputTwice: 'Set twice',
    roleMissing: 'Role missing',
    roleUnused: 'Role not used',
    lapLineOnly: 'Cannot time it',
    needsFlying: 'Flying start needed',
    noLights: 'No lights',
    noPower: 'No power control',
    noMarshal: 'No marshal button',
    keyTwice: 'Same key twice',
    notConnected: 'Not timed',
    device: 'Look at it',
    board: 'Look at it',
    notTested: 'Not tested',
    repeat: 'Extra lights'
  };
  function fixes(v: View, i: SF.StageIssue): string {
    const id = esc(v.stage.id),
      change = (t: string, first = true) => btn(`data-sh-source="${id}"`, t, { cls: first ? 'sm' : 'sm ghost' });
    switch (i.code) {
      case 'noSource':
        return change('Choose what times it');
      case 'notConnected':
        // (it is connected, but says nothing that can be read: connecting it again does not help, its page does)
        if (v.device?.connected && !v.device.facts.virtual)
          return btn(`data-sh-open="${esc(v.device.id)}"`, `Open ${v.device.name}`) + change('Change the source', false);
        return btn(`data-sh-connect="${esc(v.source!.device)}"`, `${v.device?.facts.virtual ? 'Start' : 'Reconnect'} ${v.device?.name || 'it'}`) + change('Change the source', false); // prettier-ignore
      case 'roleMissing':
        return change('Give it a sensor') + btn(`data-sh-test="${id}"`, 'Test the sensors', { cls: 'sm ghost' });
      case 'needsFlying':
        return btn(`data-sh-flying="${id}"`, 'Make it a flying start') + change('Change the source', false);
      case 'notTested':
        return btn(`data-sh-test="${id}"`, 'Test the sensors');
      case 'device':
      case 'board':
        return btn(`data-sh-open="${esc(v.device?.id)}"`, `Open ${v.device?.name}`, { cls: 'sm ghost' });
      case 'repeat':
        return change('Extra lights');
      case 'keyTwice':
        return btn('data-sh-page="keys"', 'Backup keys');
      default:
        return change('Change the source');
    }
  }
  type Double = { role: string; ms: number; input: string; device: string; can: boolean } | null;
  function cardHtml(v: View, o: Now & { double?: Double; pressed?: boolean; lost?: Record<string, number> }) {
    const s = v.stage,
      d = v.device,
      issue = v.issues.find(i => i.level === v.level) || null,
      live = v.level === 'bad' ? null : o.live?.(s.stage) || null,
      last = lastOf(v, o),
      older = (issue?.code === 'device' || issue?.code === 'repeat') && !!live,
      say = issue && !older ? issue : null;
    const p = say
      ? pill(say.code === 'roleMissing' ? 'warn' : say.level, WORD[say.code])
      : o.double
        ? pill('warn', 'Double pulse')
        : live
          ? pill(live.tone, live.text, live.running)
          : issue
            ? pill('warn', d!.status.text)
            : pill('ok', 'Ready');
    const lanes =
        d?.facts.inputs === 'lapLine' || d?.facts.inputs === 'sensors'
          ? [...new Set(v.roles.map(r => r.where.split(' · ')[0]).filter(Boolean))].join(' + ')
          : '',
      took = issue?.code === 'notConnected' && v.keyNow && v.key;
    const source = !v.source
      ? ''
      : took
        ? `<div class="sh-src">${ic('keyboard', 's')}<b>Keyboard ${esc(v.key)} took over</b><span class="hl warn"><i></i>backup</span></div>`
        : `<button type="button" class="sh-src" data-sh-source="${esc(s.id)}" title="Change what times this stage">${
            d
              ? `${ic({ board: 'board', box: 'box', virtual: 'virtual', keyboard: 'keyboard' }[iconOf(d)], 's')}<b>${esc(d.name)}</b><span class="num">${esc([lanes, d.id === 'keyboard' ? v.key : d.detail].filter(Boolean).join(' · '))}</span><span class="hl ${d.status.state === 'ok' ? '' : d.status.state === 'off' ? 'bad' : 'warn'}"><i></i>${esc(d.status.short || d.status.text)}</span>`
              : `${ic('alert', 's')}<b>A device that is not known any more</b>`
          }</button>`;
    const lastText = last
      ? `Last ${num(clock(last.at + o.wall, o.dp))} · ${esc(last.label.toLowerCase())}${live?.last ? ` · ${num(live.last)}` : ''}`
      : live?.last
        ? num(live.last)
        : 'No crossing yet';
    return `<article class="sh-sc${live?.running ? ' on' : ''}" style="--c:${Src.colourOf(s)}" data-sh-card="${esc(s.id)}"><div class="sh-sch">${tile(s)}<div><b>${esc(s.name)}</b><small>${esc(say ? (say.code === 'notConnected' && o.lost?.[d!.id] ? `${d!.name} stopped answering ${clock(o.lost[d!.id], 0).slice(0, 8)}` : say.text) : o.double ? `${o.double.role} sent 2 pulses in ${o.double.ms} ms` : Src.describe(s, v.startType))}</small></div>${p}</div>${source}${
      live?.clock
        ? `<div class="sh-run${live.running && live.clock !== '0.00' ? '' : ' still'}"><b>${esc(live.clock)}</b><small>${num(live.note || '')}</small></div>`
        : ''
    }${v.source && !took ? rolesHtml(v, o, live) : ''}${
      say
        ? `<div class="sh-out">${fixes(v, say)}</div>`
        : o.double
          ? `<div class="sh-out">${o.double.can ? btn(`data-sh-blackout="${esc(o.double.device)}|${esc(o.double.input)}"`, 'Raise its blackout to 50 ms') : ''}${btn(`data-sh-test="${esc(s.id)}"`, 'Test the sensors', { cls: 'sm ghost' })}</div>`
          : outputsHtml(v, live)
    }<div class="sh-foot"><span class="lt">${took && d!.facts.maxCut && !d!.facts.virtual ? 'In its safe state a board switches its relays off and its lights to red.' : lastText}</span>${cap(v.key, o.pressed)}</div></article>`;
  }
  const iconOf = (d: Pick<Device, 'kind'>): SF.DeviceIcon => (root.Devices?.kind?.(d.kind)?.icon as SF.DeviceIcon) || 'box';

  // who times what: [name, stages]
  function sources(views: readonly View[]) {
    const m = new Map<string, { name: string; stages: number[] }>();
    for (const v of views)
      if (v.device) m.set(v.device.id, { name: v.device.name, stages: [...(m.get(v.device.id)?.stages || []), v.stage.stage] });
    return [...m.values()];
  }
  const stageWord = (l: readonly number[]) => `${l.length === 1 ? 'stage' : 'stages'} ${Src.numbers(l)}`;
  function heroHtml(views: readonly View[], settings: SF.Settings, title: string) {
    const by = sources(views),
      bad = views.filter(v => v.level === 'bad').length,
      warn = views.filter(v => v.level === 'warn').length,
      n = views.length,
      tone = bad ? 'bad' : warn ? 'warn' : 'ok';
    const h = bad
      ? `${n - bad} of ${plural(n, 'stage', 'stages')} timed`
      : `${plural(n, 'stage', 'stages')}, ${plural(by.length, 'source', 'sources')}, all answering`;
    const backup = settings.backupKeys !== 'never' && Keys.range(views.filter(v => v.device?.id !== Keys.ID).map(v => v.stage), settings); // prettier-ignore
    return `<section class="sh-hero ${tone}"><div class="sh-id"><span class="k">${num(title || 'What times the stages')}</span><h3>${esc(h)}</h3><div class="facts">${pill(tone, bad ? 'Timing: needs you' : warn ? 'Timing: look at ' + plural(warn, 'stage', 'stages') : 'Timing')}${[
      ...by.map(x => `<span><b>${esc(x.name)}</b> ${num(stageWord(x.stages))}</span>`),
      ...(backup ? [`<span>keys <b>${num(backup)}</b> as backup</span>`] : [])
    ].join(
      '<span aria-hidden="true">·</span>'
    )}</div></div><div class="acts">${btn('data-sh-page="test"', 'Test the sensors', { cls: 'primary', icon: 'check', off: !by.length })}${btn('data-sh-page="devices"', 'Devices', { cls: '', icon: 'usb' })}</div></section>`;
  }
  const emptyHtml = () =>
    `<section class="sh-ec"><div class="sh-ecl"><span class="sh-ectile">${ic('timer', 'l')}</span><h4>No stages yet</h4><p>Make the stages of your hall in the Database. Then each of them gets its own timing here: a Rally board, a lane of a DS or Trackmate, or a key.</p><ul class="sh-ecadds"><li>${ic('check', 's')}Several devices at the same time, each for its own stages</li><li>${ic('check', 's')}A live light for every sensor</li><li>${ic('check', 's')}A backup key per stage</li></ul><div class="row">${btn('data-sh-go="database"', 'Open the Database', { cls: 'primary' })}${btn('data-sh-page="devices"', 'Connect a device first', { cls: 'ghost' })}</div></div></section>`;
  /** what the rulebook asks and the timing does not do: to know, nothing to put right */
  const limitsHtml = (l: readonly { title: string; text: string }[], title: string) =>
    l.length ? `<div class="sh-info sh-limits">${ic('info')}<div><b>${esc(title)}</b><ul>${l.map(x => `<li><b>${esc(x.title)}.</b> ${esc(x.text)}</li>`).join('')}</ul></div></div>` : ''; // prettier-ignore
  function deskHtml(
    views: readonly View[],
    settings: SF.Settings,
    o: Now & {
      title?: string;
      doubles?: Record<string, Double>;
      pressed?: Record<string, boolean>;
      lost?: Record<string, number>;
      limits?: ReturnType<typeof Limits.lines>;
    }
  ) {
    const top =
      head(
        'Timing Desk',
        'Every stage, what times it and how it stands.',
        seg('adv', [['', 'Simple'], ['1', 'Advanced']], o.advanced ? '1' : '', 'How much every card shows') // prettier-ignore
      ) +
      `<div class="sh-sn">${`<span class="sh-snt">${ic('timer', 's')}</span>`}<p>Each stage gets its own timing source: a Rally board, a lane of a DS or Trackmate, or the keyboard. They all work at the same time.</p></div>`;
    if (!views.length) return top + emptyHtml();
    return `${top}${heroHtml(views, settings, o.title || '')}<div class="sh-desk">${views
      .map(v => cardHtml(v, { ...o, double: o.doubles?.[v.stage.id] || null, pressed: o.pressed?.[v.stage.id] }))
      .join('')}</div>${limitsHtml(o.limits || [], 'What your timing does not do')}`;
  }

  // ---- Devices ----
  type Offer = { key: string; info: SF.UsbInfo; hint: string; board: boolean };
  function plugHtml(x: Offer) {
    return `<section class="sh-plug" data-sh-offer="${esc(x.key)}"><span class="ti">${ic('usb', 'l')}</span><div><b>A USB device was plugged in</b><p><span class="num">USB ${esc(x.key)}</span>${x.hint ? ` · ${esc(x.hint)}` : ''}. SlotForge Rally has not seen it before.</p></div><div class="sh-acts">${x.board ? btn('data-sh-is="board"', 'Connect as a Rally board') : ''}${btn('data-sh-is="ds"', 'It is a DS', { cls: x.board ? 'sm ghost' : 'sm' })}${btn('data-sh-is="trackmate"', 'It is a Trackmate', { cls: x.board ? 'sm ghost' : 'sm' })}${btn('data-sh-is=""', 'Not timing hardware', { cls: 'sm ghost' })}</div></section>`;
  }
  function feedsOf(d: Device, views: readonly View[], settings: SF.Settings) {
    const key = d.id === Keys.ID,
      mine = views.filter(v => (key ? v.key : v.source && (v.source.device === d.id || v.source.roles.some(r => r.device === d.id)))),
      lanes = d.facts.inputs === 'lapLine' || d.facts.inputs === 'sensors' ? d.inputs().filter(i => !i.role) : [],
      used = new Set(mine.flatMap(v => v.roles.filter(r => r.device === d.id).map(r => r.input))),
      list = (l: SF.DeviceInput[]) => Src.numbers(l.map(i => Number(i.id.slice(5)))),
      free = lanes.filter(i => !used.has(i.id)),
      taken = lanes.filter(i => used.has(i.id));
    const text = key
      ? settings.backupKeys === 'never' ? 'keys' : 'backup keys' // prettier-ignore
      : d.facts.virtual
        ? mine.length ? 'imaginary cars' : 'Any stage you give it, for trying a night without hardware' // prettier-ignore
        : lanes.length
          ? [taken.length && `${taken.length > 1 ? 'lanes' : 'lane'} ${list(taken)}`, free.length && d.connected && `${free.length > 1 ? 'lanes' : 'lane'} ${list(free)} free`].filter(Boolean).join(' · ') // prettier-ignore
          : d.counts || (mine.length ? '' : 'Times no stage yet');
    const shows = views.filter(v => Repeat.of(settings, v.stage.id).some(x => x.device === d.id)).map(v => v.stage.stage);
    return { stages: mine.map(v => v.stage), text: [text, shows.length && `also shows the lights of ${stageWord(shows)}`].filter(Boolean).join(' · ') }; // prettier-ignore
  }
  function rowHtml(d: Device, views: readonly View[], settings: SF.Settings) {
    const f = feedsOf(d, views, settings),
      st = d.status,
      key = d.id === Keys.ID,
      health = key ? [`Keys ${Keys.range(views.map(v => v.stage), settings) || 'none yet'}`, 'Typed times allowed'] : st.health || [], // prettier-ignore
      tone = st.state === 'ok' ? 'ok' : st.state === 'off' ? 'off' : 'warn';
    const act = d.facts.virtual
      ? btn(`data-sh-${d.connected ? 'close' : 'connect'}="${esc(d.id)}"`, d.connected ? 'Stop it' : 'Start it', { cls: 'sm ghost' })
      : `${!d.connected && st.text !== 'Not set up' ? btn(`data-sh-connect="${esc(d.id)}"`, 'Connect') : ''}${btn(`data-sh-open="${esc(d.id)}"`, st.text === 'Not set up' ? 'Set up' : 'Open', { cls: d.connected ? 'sm' : 'sm ghost' })}`; // prettier-ignore
    return `<article class="sh-dv ${tone}" data-sh-device="${esc(d.id)}"><span class="ti">${ic(iconOf(d), 'l')}</span><div class="sh-name"><b>${esc(d.name)}</b><small>${num(d.about || d.detail)}</small></div><div class="sh-feeds">${f.stages.map(s => tile(s, 'xs')).join('')}<span>${num(f.text)}</span></div><div class="sh-health">${health.map((h, i) => `<span${i === 0 && st.state === 'warn' ? ' class="w"' : ''}>${num(h)}</span>`).join('')}</div><div class="sh-acts">${pill(tone, st.text)}${act}</div></article>`;
  }
  const inOrder = (devices: readonly Device[]) => {
    const rank = (d: Device) =>
      d.id === Keys.ID ? 4 : d.facts.virtual ? 3 : d.status.text === 'Not set up' ? 2 : iconOf(d) === 'board' ? 0 : 1;
    return [...devices].sort((a, b) => rank(a) - rank(b));
  };
  function devicesHtml(devices: readonly Device[], views: readonly View[], settings: SF.Settings, offers: readonly Offer[] = []) {
    const list = inOrder(devices);
    return `${head('Devices', 'Every timing device on this computer and the stages it feeds.', btn('data-sh-add', 'Add a device', { cls: 'primary', icon: 'plus' }))}${offers.map(plugHtml).join('')}<div class="sh-dvs">${list.map(d => rowHtml(d, views, settings)).join('')}</div>`;
  }

  // ---- the sensor test ----
  function testHtml(
    views: readonly View[],
    at: string,
    T: ReturnType<typeof Test.create> | null,
    o: { devices: string; day?: (ms: number) => string; say?: string } = { devices: '' }
  ) {
    const top = head('Sensor test', 'Walk a car through a stage: every sensor lights up in turn.');
    if (!views.length) return top + emptyHtml();
    const v = views.find(x => x.stage.id === at) || views[0],
      s = v.stage,
      done = views.filter(x => x.source?.tested).length,
      nx = T ? Test.next(T) : -1,
      i = views.indexOf(v),
      strip = views
        .map(
          x =>
            `<button type="button" class="${x === v ? 'now' : x.source?.tested ? 'done' : ''}" style="--c:${Src.colourOf(x.stage)}" data-sh-tstage="${esc(x.stage.id)}" aria-pressed="${x === v}">${tile(x.stage, 'sm')}${esc(x.stage.name)}${x.source?.tested ? '<em class="sh-mk ok">✓</em>' : ''}</button>`
        )
        .join('');
    const off = v.issues.find(x => x.level === 'bad');
    let body: string;
    if (!T || off)
      body = `<div class="sh-amb">${ic('alert')}<span><b>${esc(off?.text || 'Nothing to test on this stage')}.</b> ${off?.code === 'notConnected' ? 'Its sensors light up here as soon as it answers.' : 'Put it right first, then test the sensors.'}</span><div class="r">${off ? fixes(v, off) : ''}</div></div>`; // prettier-ignore
    else {
      const gaps = Test.gaps(T),
        byKey = v.device!.facts.inputs === 'next',
        wk = v.roles.map((r, k) => {
          const x = T.seen[k],
            bad = x.double !== null || T.swap?.got === k,
            under = [r.where, x.double !== null && `2 pulses in ${x.double} ms`, x.n > 1 && x.double === null && `${x.n} times`].filter(Boolean).join(' · '); // prettier-ignore
          return `<div class="sh-wk ${bad ? 'bad' : x.n ? 'ok' : k === nx ? 'now' : ''}"><span class="lt"></span><b>${esc(r.label)}</b><small>${esc(under)}</small>${
            x.double !== null
              ? '<em class="w">! double pulse</em>'
              : T.swap?.got === k
                ? '<em class="w">! too early</em>'
                : x.n
                  ? '<em class="ok">✓ seen</em>'
                  : k === nx
                    ? `<em class="go">${byKey ? `Press ${esc(v.key)}` : k ? 'Go on' : 'Drive now'}</em>`
                    : '<em class="muted">waiting</em>'
          }</div>`;
        }),
        lap = !s.startFinish && T.lap !== null ? `<span>lap <b class="num">${(T.lap / 1000).toFixed(2)}</b></span>` : '';
      body = `<div class="sh-walk" style="--n:${v.roles.length}">${wk.join('')}</div>${
        gaps.length || lap
          ? `<div class="sh-gaps">${gaps.map((g, k) => `<span>${esc(v.roles[k].label.toLowerCase())} → ${esc(v.roles[k + 1].label.toLowerCase())} ${g === null ? '…' : `<b class="num">${(g / 1000).toFixed(2)}</b>`}</span>`).join('')}${lap}</div>`
          : ''
      }`;
      const dbl = T.seen.findIndex(x => x.double !== null);
      if (T.swap) {
        const a = v.roles[T.swap.want],
          b = v.roles[T.swap.got];
        body += `<div class="sh-amb">${ic('alert')}<span><b>${esc(b.label)} lit before ${esc(a.label)}.</b> The two sensors may be swapped, or ${esc(a.label)} did not see the car.</span><div class="r">${byKey || v.device!.facts.virtual ? '' : btn('data-sh-swap', `Swap ${a.label} and ${b.label}`)}${btn('data-sh-tagain', 'Drive again', { cls: 'sm ghost' })}</div></div>`;
      } else if (dbl >= 0) {
        const r = v.roles[dbl],
          d = v.device!,
          can = !!d.setBlackout;
        body += `<div class="sh-amb">${ic('alert')}<span><b>${esc(r.label)} sent two pulses for one car.</b> The guide flag and the back of the car may both have broken the beam. ${can ? `Raise the blackout of ${num(r.where)} from ${num((d.blackout?.(r.input) || 0) + ' ms')} to ${num('50 ms')}.` : 'SlotForge Rally counts them as one; look at the sensor if it keeps doing this.'}</span><div class="r">${can ? btn(`data-sh-blackout="${esc(d.id)}|${esc(r.input)}"`, 'Raise to 50 ms') : ''}${btn('data-sh-tagain', can ? 'Not now' : 'Test it again', { cls: 'sm ghost' })}</div></div>`;
      }
    }
    const outs = v.device?.connected ? v.device.outputState?.(s.id) : null,
      list = Test.outputs(outs),
      outHtml = list.length
        ? `<div class="sh-outs"><h5>Its outputs</h5>${outs!.busy ? `<p>${esc(outs!.busy)}: its outputs are left alone.</p>` : ''}${list.map(x => `<div class="sh-ot"><span class="sh-o ${x.on ? 'on' : ''}">${ic(x.id === 'lights' ? 'bulb' : x.id === 'power' ? 'power' : 'hand', 's')}<b>${x.label}</b></span><small>${esc(x.text)}</small><span class="r">${x.tests.map(([id, t]) => btn(`data-sh-out="${id}"`, t)).join('')}</span></div>`).join('')}${o.say ? `<p class="w">${esc(o.say)}</p>` : ''}</div>`
        : '';
    const reed = v.device && !v.device.facts.byHand && !v.device.facts.virtual ? REED : '',
      walk = v.device?.walk && v.device.connected ? btn('data-sh-walk', 'Send a virtual car', { cls: '', icon: 'car' }) : '',
      last = i === views.length - 1;
    return `${top}<section class="sh-win"><header><div><span class="eye">Sensor test · hardware</span><h3>Test the sensors</h3></div>${o.devices ? pill('ok', o.devices) : ''}</header><div class="wb"><div class="sh-stp">${strip}</div>${body}${outHtml}${reed}</div><footer><span class="hint">${num(`${done} of ${plural(views.length, 'stage', 'stages')} tested.`)}${v.source?.outputs?.power ? ' Stage power stays off while you test the sensors.' : ''}</span><span class="sp"></span>${walk}${btn('data-sh-tagain', 'Start this stage again', { cls: '', off: !T })}${last ? btn('data-sh-page="desk"', 'Done', { cls: 'primary' }) : btn(`data-sh-tstage="${esc(views[i + 1].stage.id)}"`, 'Next stage', { cls: 'primary' })}</footer></section>`;
  }
  const REED = `<div class="sh-reed"><svg viewBox="0 0 52 40" aria-hidden="true"><rect x="6" y="14" width="40" height="12" rx="6"/><path d="M2 20h8M42 20h8M18 20h6M28 20h6"/><path d="M10 6l32 28" stroke-width="3"/></svg><div><b>Reed switches will not work here.</b><p>Rally cars carry no magnets, so a reed switch never closes. Use IR beams across the slot, or dead strips (the braid shorts a gap in the rail).</p></div></div>`;

  // ---- the lanes of a DS or Trackmate ----
  const mark = (ok: boolean) => `<span class="sh-mk ${ok ? 'ok' : 'warn'}">${ok ? '✓' : '!'}</span>`;
  function canHtml(d: Device) {
    const n = d.inputs().filter(i => !i.role).length,
      ds = d.kind === 'ds',
      li = (ok: boolean, t: string, more = '') => `<li>${mark(ok)}<span>${t}${more ? `<small>${more}</small>` : ''}</span></li>`;
    return `<div class="sh-can"><div><h5>${mark(true)}What a ${ds ? 'DS lane' : 'Trackmate sensor'} can do</h5><ul>${ds ? li(true, 'Be the <b>lap line</b> of one lap-loop stage', `Each lane a different stage: up to ${n} stages on a ${esc(d.name)}.`) : li(true, 'Be the <b>lap line</b>, <b>start</b>, <b>split</b> or <b>finish</b> of a stage', `The ${n} sensors run on one clock. Share them out as you like: ${n} lap loops, or 2 stages with a start, 2 splits and a finish.`)}${li(true, '<b>Standing start</b>, with the lights on the screen', 'The car waits before the sensor. A crossing before the green is a jump start.')}${li(true, '<b>Flying start</b>: the clock starts at the first crossing')}${li(true, 'Lap times and the stage time to 0.01 s', ds ? 'Measured by the box itself.' : 'By the clock of the box itself.')}${ds ? '' : li(true, 'Trackcall as the marshal button of all its stages')}</ul></div><div><h5>${mark(false)}What it cannot do</h5><ul>${li(false, 'No start lights at the stage', ds ? 'The box takes no commands from the app.' : 'The box has no outputs for lights.')}${li(false, 'No power control and no max-time cut', `${ds ? '' : 'It has one relay for the whole box: switching it would stop every stage it times. '}At max time the app stops the clock; the car must be taken off by hand.`)}${ds ? li(false, 'No point-to-point stage and no splits', 'That needs more sensors on the same stage, on one clock.') : ''}</ul></div></div>`;
  }
  // a lap counter nobody connected yet
  function boxEmptyHtml(d: Device) {
    const ds = d.kind === 'ds',
      name = ds ? 'DS' : 'Trackmate',
      warn = (t: string) => `<span>${mark(false)} ${t}</span>`;
    return `<section class="sh-ec two"><div class="sh-ecl"><span class="sh-ectile">${ic('box', 'l')}</span><h4>No ${name} yet</h4><p>${ds ? 'Connect a DS to time lap-loop stages, one stage per lane.' : 'Connect a Trackmate to time your stages: every sensor can be a lap line, a start, a split or a finish.'}</p><ul class="sh-ecadds"><li>${ic('check', 's')}${ds ? 'A lane per stage: 2 on a DS-200, up to 8 on a DS-300' : 'Sensors A–H: up to 8 lap loops from one box, or fewer stages with a start, splits and a finish'}</li><li>${ic('check', 's')}Lap and stage times, with a standing or a flying start</li>${ds ? '' : `<li>${ic('check', 's')}Trackcall as a marshal button for all its stages</li>`}</ul><div class="row">${btn(`data-sh-add="${esc(d.kind)}"`, `Connect a ${name}`, { cls: 'primary', icon: 'usb' })}${btn(`data-sh-tryvirtual="${esc(d.kind)}"`, `Try the virtual ${ds ? 'DS box' : name}`, { cls: 'ghost' })}</div></div><div class="sh-ecr"><b>Good to know</b>${ds ? warn('The box takes no commands from the app: no start lights, no power.') : warn('The Trackmate has <b>one power relay</b> for the whole box: cutting it stops every stage it times.')}${warn(ds ? 'No point-to-point stages.' : 'No start lights at the stage: they are on the screen.')}<span>A Rally board does both, per stage.</span></div></section>`;
  }
  function lanesHtml(d: Device, views: readonly View[], o: Pick<Now, 'now' | 'last'>) {
    const lanes = d.inputs().filter(i => !i.role),
      // what a lane can be: the lap line of a loop, or one lane of a crossover; a sensor of a Trackmate any timing point
      any = d.facts.inputs === 'sensors',
      ds = !any,
      places = views.flatMap(v => (Facts.cannot(d.facts, v.stage) ? [] : v.roles.filter(r => any || r.at.role === 'lap').map(r => ({ v, at: r.at, r })))), // prettier-ignore
      no = views.filter(v => Facts.cannot(d.facts, v.stage)).map(v => v.stage.name);
    const rows = lanes.map((lane, i) => {
      const mine = places.find(p => p.r.device === d.id && p.r.input === lane.id),
        e = o.last(d.id, lane.id),
        lit = !!e && o.now - e.at < 900,
        free = places.filter(p => p.v.device?.id !== d.id).map(p => p.v.stage.name);
      const why = mine
        ? `${esc(
            Src.describe(mine.v.stage, mine.v.startType)
              .replace(/ · [^·]*$/, '')
              .toLowerCase()
          )} · ${mine.v.startType === 'flying' ? 'flying start' : mine.v.startType === 'standing' ? 'standing start, lights on the screen' : 'started by hand'}`
        : i === lanes.findIndex(l => !places.some(p => p.r.device === d.id && p.r.input === l.id))
          ? `${free.length ? `Can time: <b>${esc([...new Set(free)].join(', '))}</b>. ` : ''}${no.length ? `Not: ${esc(no.join(', '))} (point-to-point).` : ''}`
          : '';
      return `<div class="sh-lm${mine ? ' used' : ''}"${mine ? ` style="--c:${Src.colourOf(mine.v.stage)}"` : ''}><span class="ln">${esc(lane.label.replace(/^l/, 'L'))}</span><span class="lit${lit ? ' on' : ''}" data-sh-lit="${esc(lane.id)}"></span><select data-sh-lane="${esc(lane.id)}" aria-label="What ${esc(lane.label)} times"><option value="">Not used</option>${places.map(p => `<option value="${esc(p.v.stage.id)}|${p.at.lane || ''}|${p.at.role}"${p === mine ? ' selected' : ''}>${p.v.stage.stage} ${esc(p.v.stage.name)} · ${esc(p.r.label.toLowerCase())}</option>`).join('')}</select><span class="why">${why}</span></div>`;
    });
    if (d.status.text === 'Not set up' && !views.some(v => v.roles.some(r => r.device === d.id)))
      return `<div class="sh sh-in" id="sh-lanes">${boxEmptyHtml(d)}</div>`;
    const cross = views.find(v => v.stage.type === 'crossover');
    return `<div class="sh sh-in" id="sh-lanes">${canHtml(d)}${views.length ? `<div class="sh-lanes">${rows.join('')}</div>` : emptyHtml()}<div class="sh-info">${ic('info')}<span>With a <b>standing start</b> the lights count down on the screen and the car waits <b>before</b> the sensor. Where the car stands on the sensor its start is missed.${cross ? ` ${esc(cross.stage.name)} can use two ${ds ? 'lanes' : 'sensors'}, one per lane.` : ''}</span></div></div>`;
  }

  // ---- the backup keys ----
  function keysHtml(views: readonly View[], settings: SF.Settings, ask = '') {
    const w = settings.backupKeys || 'fails',
      way = (v: View) => (v.stage.startFinish ? v.roles.map(r => r.label.toLowerCase()).join(' → ') : 'press = next lap line');
    const rows = views.map(v => {
      const own = v.device?.id === Keys.ID,
        by = v.device && !own ? `Backup · ${v.device.name}${v.device.facts.inputs === 'lapLine' || v.device.facts.inputs === 'sensors' ? ' ' + (v.roles[0]?.where.split(' · ')[0] || '') : ''} times it` : own ? 'The key times this stage' : 'Nothing times this stage yet', // prettier-ignore
        when = own ? pill('ok', 'Times this stage') : pill('off', { fails: 'Only if it fails', always: 'Always', never: 'Never' }[w]!);
      return `<div class="sh-kr" style="--c:${Src.colourOf(v.stage)}">${tile(v.stage, 'sm')}<div><b>${esc(v.stage.name)}</b><small>${esc(by)}</small></div><button type="button" class="sh-kc${ask === v.stage.id ? ' ask' : ''}" data-sh-key="${esc(v.stage.id)}" title="Change the key">${ask === v.stage.id ? 'press a key' : esc(v.key || 'none')}</button><span class="kx">${esc(way(v))}</span><span class="kx">${when}</span></div>`;
    });
    const row = (t: string, hint: string, ctl: string) =>
      `<div class="sh-row"><div><b>${t}</b><small>${hint}</small></div><div class="ctl">${ctl}</div></div>`;
    return `${head('Keyboard backup', 'A key per stage, for when a sensor fails or a stage has none.')}${views.length ? `<div class="sh-keys">${rows.join('')}</div>` : emptyHtml()}<h4 class="sh-gh">How the keys work</h4><div class="sh-sheet">${row(
      'Backup keys work',
      'Only if the source fails, or always (a marshal presses along with the beams; the beam counts).',
      seg(
        'keyswork',
        [
          ['fails', 'Only if it fails'],
          ['always', 'Always'],
          ['never', 'Never']
        ],
        w,
        'When the backup keys work'
      )
    )}${row('Where they work', 'In Hall Control. On other pages the keys do nothing, so typing is never taken for a crossing.', '')}${row('Undo the last press', 'Ctrl and Shift with the stage’s key.', `${cap('Ctrl')}+${cap('Shift')}+${cap('F1–F5')}`)}${row('Type a time', 'Ctrl with the stage’s key: type <span class="num">42.31</span> from a stopwatch or lap counter.', `${cap('Ctrl')}+${cap('F1–F5')}`)}${row('Keys while a text field has focus', 'F keys still time while you type a name in Hall Control.', `<button type="button" role="switch" class="sh-sw" data-sh-fields aria-checked="${settings.keysInFields !== false}" aria-label="Keys while a text field has focus"></button>`)}</div>`;
  }

  // ---- the start lights once more, on lamps somewhere else (in the window of what times this stage) ----
  function repeatHtml(
    s: SF.RallyStage,
    draft: SF.StageSource | null,
    devices: readonly Device[],
    o: { stages: readonly SF.RallyStage[]; repeats?: readonly SF.LightRepeat[]; say?: string }
  ): string {
    const list = o.repeats || [],
      two = s.type === 'crossover' && s.crossoverMode === 'parallel',
      at = (k: string) => list.find(x => Repeat.keyOf(x) === k),
      places = Repeat.places(devices).filter(p => !p.lamps.stage || at(p.device.id + '|' + p.lamps.group)),
      // (chosen once, and not there any more: it can still be taken off)
      lost = list.filter(x => !places.some(p => p.device.id === x.device && p.lamps.group === x.group));
    if (!places.length && !lost.length) return '';
    const row = (k: string, name: string, small: string, test: boolean) => {
      const now = at(k),
        lane = !now ? '' : now.lane ? String(now.lane) : 'all',
        pick = two
          ? `<select data-sh-repeat="${esc(k)}" aria-label="${esc(name)}">${[['', 'Off'], ['all', 'Both lanes'], ['1', 'Lane 1'], ['2', 'Lane 2']].map(([v, t]) => `<option value="${v}"${v === lane ? ' selected' : ''}>${t}</option>`).join('')}</select>`
          : `<input type="checkbox" data-sh-repeat="${esc(k)}"${now ? ' checked' : ''}>`; // prettier-ignore
      return `<div class="sh-rep"><label class="sh-tick">${pick} <span>${esc(name)} <small>${esc(small)}</small></span></label>${test ? btn(`data-sh-lamptest="${esc(k)}"`, 'Light them', { cls: 'sm ghost' }) : ''}</div>`;
    };
    const start = Src.startOf(draft ? Src.apply(s, draft, devices.find(d => d.id === draft.device)?.facts) : s);
    return `<h4 class="sh-gh">Show the start lights somewhere else too</h4><div class="sh-reps">${places
      .map(({ device: d, lamps: l }) => {
        const owner = l.stage && o.stages.find(x => x.id === l.stage),
          why = l.stage ? `belongs to ${owner ? `stage ${owner.stage}` : 'another stage'}` : !d.connected ? 'not connected' : '';
        return row(`${d.id}|${l.group}`, `${d.name} · slot ${l.group}`, [Repeat.lampsText(l), why].filter(Boolean).join(' · '), !why);
      })
      .join('')}${lost.map(x => row(Repeat.keyOf(x), `${devices.find(d => d.id === x.device)?.name || 'A board that is not known any more'} · slot ${x.group}`, 'has no lamps now', false)).join('')}</div>${o.say ? `<p class="hint">${esc(o.say)}</p>` : ''}<p class="hint">${
      start === 'standing'
        ? 'For the audience, or the far side of the track. These lamps only show: the start, the jump start and the times stay with what times the stage, and they can be a moment later.'
        : 'This stage has no start lights with this start: these lamps only turn red when the car is stopped.'
    }</p>`; // prettier-ignore
  }

  // ---- what times this stage (a window) ----
  function sourceHtml(
    v: View,
    draft: SF.StageSource | null,
    devices: readonly Device[],
    o: {
      stages: readonly SF.RallyStage[];
      settings: SF.Settings;
      limits?: ReturnType<typeof Limits.lines>;
      /** the extra lights as they are chosen now, and why a test of them did not start */
      repeats?: readonly SF.LightRepeat[];
      /** only the extra lights are changed: they can be kept, whatever is wrong with the source */
      changed?: boolean;
      say?: string;
    }
  ) {
    const s = v.stage,
      raw = o.stages.find(x => x.id === s.id) || s,
      d = draft && devices.find(x => x.id === draft.device),
      issues = draft ? Src.check(raw, draft, { ...o, get: id => devices.find(x => x.id === id) || null }) : [],
      used = Src.taken(o.stages, o.settings, s.id);
    const cards = inOrder(devices)
      .map(x => {
        const no = Facts.cannot(x.facts, s),
          on = x.id === draft?.device,
          sub = no || (x.facts.inputs === 'lapLine' ? 'Lap line · lights on the screen' : x.facts.inputs === 'sensors' ? 'Any sensor of the stage · lights on the screen' : x.id === Keys.ID ? `${v.key || 'A key'} is every sensor in turn` : x.imaginary ? 'Imaginary cars, to try it out: the rally does not count' : x.about || x.detail); // prettier-ignore
        return `<label class="sh-pick${on ? ' on' : ''}${no ? ' no' : ''}"><input type="radio" name="sh-source" value="${esc(x.id)}"${on ? ' checked' : ''}${no ? ' disabled' : ''}><span class="ti">${ic(iconOf(x))}</span><span><b>${esc(x.name)}</b><small>${esc(sub)}</small></span>${pill(x.status.state === 'ok' ? 'ok' : x.status.state === 'off' ? 'off' : 'warn', x.status.text)}</label>`;
      })
      .join('');
    const byName = d && (d.facts.inputs === 'next' || d.facts.virtual),
      rolesNow = draft && d && !byName ? Src.beams(raw) : [],
      inputs = d ? d.inputs(raw).filter(i => i.role !== 'marshal') : [];
    const roles = rolesNow
      .map((r, i) => {
        const now = draft!.roles.find(x => x.role === r.role && (x.lane || 0) === (r.lane || 0))?.input || '';
        return `<label class="sh-rolepick"><span>${esc(Src.roleName(r))}</span><select data-sh-role="${i}"><option value="">No sensor</option>${inputs
          .map(x => {
            const other = used.get(d!.id + '|' + x.id);
            return `<option value="${esc(x.id)}"${x.id === now ? ' selected' : ''}>${esc(x.label)}${other ? ` (now stage ${other.stage})` : ''}</option>`;
          })
          .join('')}</select></label>`;
      })
      .join('');
    const outs: [SF.StageOutput, string][] = [['lights', 'Start lights'], ['power', 'Power relay'], ['marshal', 'Marshal button']]; // prettier-ignore
    const outputs =
      d && !byName && d.facts.inputs === 'roles'
        ? outs
            .filter(([k]) => d.facts[k])
            .map(
              ([k, t]) =>
                `<label class="sh-tick"><input type="checkbox" data-sh-output="${k}"${draft!.outputs?.[k] ? ' checked' : ''}> ${t}</label>`
            )
            .join('')
        : '';
    // (a lap counter has no start lights: they are on the screen, or the stage gets a flying start while it is timed by this)
    const start = draft && d && Src.startOf(raw),
      forced = !!start && Facts.needsFlying(d!.facts, start),
      choice = !!start && start !== 'flying' && !byName && !d!.facts.lights && d!.facts.starts.includes('flying') && !forced;
    const flying = forced
      ? `<div class="sh-info">${ic('info')}<span>${esc(s.name)} gets a <b>flying start</b> while ${esc(d!.facts.unit)} times it: the clock starts at the first crossing.</span></div>`
      : choice
        ? `<h4 class="sh-gh">The start</h4><div class="sh-ticks"><label class="sh-tick"><input type="checkbox" data-sh-fly${draft!.flying ? ' checked' : ''}> Flying start while ${esc(d!.facts.unit)} times it</label></div><p class="hint">${draft!.flying ? 'The first crossing starts the clock, without start lights.' : start === 'standing' ? 'Now: a standing start. The lights count down on the screen, and the car waits <b>before</b> the sensor.' : 'Now: the start is given by hand.'}</p>`
        : '';
    const unreal = d?.imaginary
      ? `<div class="sh-amb">${ic('alert')}<span><b>With this the rally does not count.</b> Its cars are imaginary: a rally with even one stage like that never counts for a championship, a record or a personal best, also when it was planned as a normal rally.</span></div>`
      : '';
    const bad = issues.filter(i => i.level === 'bad'),
      extra = repeatHtml(raw, draft, devices, o);
    return `<header class="sh-dh">${tile(s)}<div><span class="eye">What times this stage</span><h3>${esc(s.name)}</h3></div></header><div class="sh-db"><div class="sh-picks">${cards}</div>${roles ? `<h4 class="sh-gh">Its sensors</h4><div class="sh-roleset">${roles}</div>` : ''}${outputs ? `<h4 class="sh-gh">What the board does here</h4><div class="sh-ticks">${outputs}</div>` : ''}${unreal}${flying}${extra}${bad.map(i => `<div class="sh-amb">${ic('alert')}<span>${esc(i.text)}.</span></div>`).join('')}${limitsHtml(o.limits || [], 'What it does not do here')}</div><footer class="sh-df">${v.source ? btn('data-sh-none', 'Nothing times it', { cls: 'ghost' }) : ''}<span class="sp"></span>${btn('data-sh-cancel', 'Cancel', { cls: '' })}${btn('data-sh-save', 'Use this', { cls: 'primary', off: !o.changed && (!draft || bad.length > 0) })}</footer>`;
  }

  // ---- adding a device (a window) ----
  function addHtml(
    kinds: readonly { kind: SF.DeviceKind; free: boolean }[],
    now: SF.DeviceKind,
    o: { model: string; busy: boolean; done: boolean; can: boolean; card: string }
  ) {
    const H: typeof HardwareLib = node ? require!('./hardware.js') : root.Hardware;
    const picks = kinds
      .map(({ kind: k, free }) => {
        const on = k === now;
        return `<label class="sh-pick${on ? ' on' : ''}${free || on ? '' : ' no'}"><input type="radio" name="sh-kind" value="${esc(k.id)}"${on ? ' checked' : ''}${free && !o.busy ? '' : ' disabled'}><span class="ti">${ic(k.icon)}</span><span><b>${esc(k.name)}</b><small>${esc(k.what)}</small></span>${free ? '' : pill('ok', 'Connected')}</label>`;
      })
      .join('');
    const model =
      now.id === 'ds'
        ? `<label class="sh-rolepick"><span>Model</span><select name="sh-model"${o.busy ? ' disabled' : ''}>${H.DS_TYPES.filter(([id]) => id !== 'ds0045').map(([id, t]) => `<option value="${id}"${id === o.model ? ' selected' : ''}>${t}</option>`).join('')}</select></label>` // prettier-ignore
        : '';
    return `<header class="sh-dh"><span class="sh-badge">+</span><div><h3>Add a device</h3><small>What do you want to connect? It works beside the devices you have.</small></div></header><div class="sh-db"><div class="sh-picks">${picks}</div>${model}${o.card}${o.can ? '' : '<p class="sh-hint">Ports can only be used in the desktop app.</p>'}</div><footer class="sh-df">${now.useVirtual && !o.done ? btn('data-sh-virtual', 'Try a virtual one', { cls: 'ghost', off: o.busy }) : ''}<span class="sp"></span>${btn('data-sh-cancel', o.done ? 'Done' : 'Cancel', { cls: '', off: o.busy })}${o.done ? btn('data-sh-give', 'Give it stages', { cls: 'primary' }) : btn('data-sh-pick', 'Choose the port', { cls: 'primary', icon: 'usb', off: o.busy || !o.can })}</footer>`;
  }

  // ---- the virtual hall ----
  function virtualHtml(d: Device, views: readonly View[], settings: SF.Settings) {
    const left = views.filter(v => !v.source).length;
    return `${head('Virtual hall', 'Imaginary cars on your own stages, to try a rally night without hardware.')}${rowHtml(d, views, settings)}<div class="sh-info">${ic('info')}<span>A stage that is given to the virtual hall drives by itself in Hall Control: practice, start, splits and finish, with a pace of its own for every car. It goes off when you close the app, and comes on again when a stage is still given to it. <b>A rally on the virtual hall never counts</b> for a championship, a record or a personal best, not even with one stage on it. Give the stage to a real device or to the keys for a rally that counts.</span></div>${
      views.length
        ? `<h4 class="sh-gh">Stages</h4><div class="sh-sheet">${views
            .map(
              v =>
                `<div class="sh-row"><div class="st">${tile(v.stage, 'sm')}<div><b>${esc(v.stage.name)}</b><small>${esc(v.device ? 'Timed by ' + v.device.name : 'Nothing times it yet')}</small></div></div><div class="ctl">${btn(`data-sh-source="${esc(v.stage.id)}"`, 'Change')}</div></div>`
            )
            .join(
              ''
            )}</div>${left ? `<div class="row">${btn('data-sh-everyvirtual', `Give it the ${plural(left, 'stage', 'stages')} without a source`, { cls: '' })}</div>` : ''}`
        : emptyHtml()
    }`;
  }

  // ---- Diagnostics: what came in ----
  function diagHtml(devices: readonly Device[], log: readonly { id: string; e: SF.DeviceEvent }[], views: readonly View[], wall: number) {
    const role = (id: string, input: string) => {
      const v = views.find(x => x.roles.some(r => r.device === id && r.input === input));
      return v ? `stage ${v.stage.stage} · ${v.roles.find(r => r.device === id && r.input === input)!.label.toLowerCase()}` : '';
    };
    const name = (id: string) => devices.find(d => d.id === id)?.name || id;
    const rows = log
      .slice(-120)
      .reverse()
      .map(
        ({ id, e }) =>
          `<tr><td class="num">${clock(e.at + wall, 3)}</td><td>${esc(name(id))}</td><td class="num">${esc(e.input.replace(':', ' '))}</td><td>${num(role(id, e.input))}</td><td class="num">${e.hw === undefined ? '' : e.hw.toFixed(1)}</td><td>${num(e.raw || '')}</td></tr>`
      )
      .join('');
    return `${head('Diagnostics', 'Every crossing as it came in, with the clock of its device. For finding faults.', btn('data-sh-copylog', 'Copy the list', { cls: '', off: !log.length }))}<div class="sh-log"><table><thead><tr><th>Time</th><th>Device</th><th>Input</th><th>Goes to</th><th>Device clock, ms</th><th>What it said</th></tr></thead><tbody>${rows || '<tr><td colspan="6" class="muted">Nothing yet. Break a beam, pass a car over a lap line, or press a stage key in the sensor test.</td></tr>'}</tbody></table></div><p class="sh-hint">The raw bytes of the Trackmate and the DS are on their own pages, when Diagnostics is switched on there.</p>`;
  }

  const api = { esc, num, ic, pill, clock, ago, sources, stageWord, deskHtml, cardHtml, devicesHtml, feedsOf, testHtml, canHtml, lanesHtml, keysHtml, sourceHtml, addHtml, virtualHtml, diagHtml, emptyHtml, iconOf }; // prettier-ignore
  root.StageHw = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var StageHw: typeof StageHwLib;
