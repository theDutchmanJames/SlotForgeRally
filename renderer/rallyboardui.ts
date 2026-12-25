// The page of a SlotForge Rally board under App Settings › Timing Hardware (docs/previews/hardware.html §4–8): Connection, Board & pins, Find the sensors,
// Outputs test, Sketch and Diagnostics, the window that gives a pin its role, the pin map to print. Pure: it makes HTML from what rallyboard.ts knows;
// rallyboardpage.ts puts it on the page and does what the buttons say (data-rb-…).
const RallyBoardUiLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const K: typeof RallyLinkLib = node ? require!('./rallylink.js') : root.RallyLink;
  const P: typeof RallyPinsLib = node ? require!('./rallypins.js') : root.RallyPins;
  const D: typeof RallyBoardDrawLib = node ? require!('./rallyboarddraw.js') : root.RallyBoardDraw;
  const Src: typeof StageSourcesLib = node ? require!('./stagesources.js') : root.StageSources;
  const H: typeof StageHwLib = node ? require!('./stagehw.js') : root.StageHw;
  const { esc, num, ic, pill } = H;
  type Kind = SF.RallyBoardKind;
  type Layout = SF.RallyBoardLayout;
  type Role = SF.RallyBoardInRole | SF.RallyBoardOutRole;

  const TABS = [
    ['connection', 'Connection'],
    ['pins', 'Board & pins'],
    ['find', 'Find the sensors'],
    ['outputs', 'Outputs test'],
    ['sketch', 'Sketch'],
    ['diag', 'Diagnostics']
  ] as const;
  type Tab = (typeof TABS)[number][0];
  const WORD: Record<Kind, { name: string; facts: string; what: string }> = {
    mega: { name: 'Mega 2560', facts: '70 pins · 4 µs', what: 'Up to 4 stages, each with beams, start lights, a power relay and a marshal button, all on its own pins.' }, // prettier-ignore
    uno: { name: 'Uno', facts: '20 pins · 4 µs', what: '1 or 2 stages. Lights and relays through a 74HC595 chain (4 wires).' },
    nano: { name: 'Nano', facts: '22 pins · 4 µs', what: 'As the Uno, on the small board. Fits in the start box of a stage.' },
    esp32: { name: 'ESP32', facts: 'fast pins · 1 µs', what: '2 or 3 stages, outputs on its own pins. USB only.' }
  };
  /** what the page shows; rallyboardpage.ts fills it in */
  type View = {
    id: string;
    d: SF.DeviceInstance;
    board: Kind;
    letter: string | null;
    name: string;
    uid: string | null;
    fresh: boolean;
    tab: Tab;
    /** the pins as the page has them, and as the board has them */
    layout: Layout;
    changes: string[];
    changed: Set<string>;
    /** the stages of the app, which slot each has here, and what times the ones that are not here */
    stages: readonly SF.RallyStage[];
    places: Record<number, string>;
    /** two cars at once with a slot for each lane: whose slot */
    lanes?: Record<number, number>;
    elsewhere: Record<string, string>;
    sketch: SF.RallyBoardSketchState;
    /** ms of the day */
    clock(ms: number): string;
    find: { on: boolean; hit: { pin: string; at: number } | null; text: string };
    walk: ReturnType<typeof P.findStart> | null;
    walkNote?: string;
    slots: readonly (SF.RallyBoardState | undefined)[];
    pressed: Record<number, number>;
    /** a stage that must not be touched now */
    live: Record<number, string>;
    held: Record<number, string>;
    busy: string;
    saving: boolean;
    say?: { tone: 'ok' | 'warn'; text: string } | null;
    max: Record<number, number>;
    /** the stages (by slot) that the board does not cut at max time, and why */
    noCut?: Record<number, string>;
    cut: boolean;
    marginMs: number;
    /** the rulebook lets a marshal press pass */
    ignoreMarshal: boolean;
    log: readonly { at: number; out: boolean; text: string }[];
    otherSketches: string[];
  };
  const btn = (attr: string, text: string, o: { cls?: string; icon?: string; off?: boolean; title?: string } = {}) =>
    `<button type="button" class="btn ${o.cls ?? 'sm'}" ${attr}${o.off ? ' disabled' : ''}${o.title ? ` title="${esc(o.title)}"` : ''}>${o.icon ? ic(o.icon, 's') : ''}${esc(text)}</button>`;
  const gh = (t: string, right = '') => `<h4 class="sh-gh rbd-gh">${esc(t)}${right ? `<span class="r">${right}</span>` : ''}</h4>`;
  const amb = (html: string, right = '') =>
    `<div class="sh-amb">${ic('alert')}<span>${html}</span>${right ? `<div class="r">${right}</div>` : ''}</div>`;
  const info = (html: string) => `<div class="sh-info">${ic('info')}<span>${html}</span></div>`;
  const row = (t: string, hint: string, ctl: string, sub = false) =>
    `<div class="sh-row${sub ? ' rbd-sub' : ''}"><div><b>${t}</b><small>${hint}</small></div><div class="ctl">${ctl}</div></div>`;
  const sw = (attr: string, on: boolean, label: string) =>
    `<button type="button" role="switch" class="sh-sw" ${attr} aria-checked="${on}" aria-label="${esc(label)}"></button><span>${on ? 'On' : 'Off'}</span>`;
  const step = (name: string, value: string, unit: string, label: string) =>
    `<span class="rbd-step" role="group" aria-label="${esc(label)}"><button type="button" data-rb-step="${name}|-1" aria-label="Less">−</button><b class="num">${esc(value)}</b><button type="button" data-rb-step="${name}|1" aria-label="More">+</button></span><span>${esc(unit)}</span>`;
  const seg = (name: string, list: [string, string][], now: string, label: string) =>
    `<span class="sh-seg" role="group" aria-label="${esc(label)}">${list.map(([id, t]) => `<button type="button" data-rb-${name}="${esc(id)}" aria-pressed="${id === now}">${esc(t)}</button>`).join('')}</span>`;
  const GREY = 'var(--muted)';
  const stageOn = (v: Pick<View, 'places' | 'stages'>, slot: number) => v.stages.find(s => s.id === v.places[slot]) || null;
  const colour = (v: Pick<View, 'places' | 'stages'>, slot: number) => {
    const s = stageOn(v, slot);
    return s ? Src.colourOf(s) : GREY;
  };
  const tile = (v: Pick<View, 'places' | 'stages'>, slot: number, size = '') => {
    const s = stageOn(v, slot);
    return `<span class="sh-stn ${size}" style="--c:${colour(v, slot)}">${s ? s.stage : '–'}</span>`;
  };
  const nameOn = (v: Pick<View, 'places' | 'stages' | 'lanes'>, slot: number) =>
    stageOn(v, slot) ? stageOn(v, slot)!.name + (v.lanes?.[slot] ? ` · lane ${v.lanes[slot]}` : '') : `Slot ${slot} · no stage yet`;
  const usedSlots = (l: Layout) => l.slots.flatMap((s, i) => (Object.keys(s.inputs).length + Object.keys(s.outputs).length ? [i + 1] : []));

  // ---- the big card ----
  function heroHtml(v: View) {
    const on = v.d.connected,
      st = v.d.status,
      tone = !on ? 'off' : st.state === 'ok' ? 'ok' : 'warn',
      mine = Object.entries(v.places).flatMap(([slot, id]) => (id && usedSlots(v.layout).includes(Number(slot)) ? [v.stages.find(s => s.id === id)?.stage || 0] : [])).filter(Boolean); // prettier-ignore
    const facts = [
      esc(v.d.detail).replace(' · ', ' on '),
      mine.length ? H.stageWord(mine).replace(/([\d–, and]+)$/, '<b>$1</b>') : 'times no stage yet',
      esc(v.d.counts || ''),
      v.sketch.fw ? `sketch <b class="num">${esc(v.sketch.fw)}</b>` : ''
    ].filter(Boolean);
    return `<section class="rbd-hero ${tone}"><span class="rbd-pic">${ic('board', 'l')}</span><div class="rbd-id"><span class="k">Rally board${v.letter ? ' ' + esc(v.letter) : ''}</span><h2>${esc(v.name)}</h2><div class="facts">${pill(tone, on && st.state !== 'ok' ? `Connected · ${st.text.toLowerCase()}` : st.text)}<span>${facts.join(' · ')}</span></div></div><div class="acts">${
      on
        ? btn('data-rb-test', 'Test the sensors', { cls: '', icon: 'check', off: !mine.length }) +
          btn('data-rb-close', 'Disconnect', { cls: 'ghost' })
        : btn('data-rb-connect', v.d.about?.startsWith('Virtual') ? 'Start it' : 'Connect', { cls: 'primary', icon: 'usb' })
    }</div></section>`;
  }
  const tabsHtml = (v: View) =>
    `<div class="rbd-tabs" role="tablist">${TABS.map(([id, t]) => {
      const mark = (id === 'pins' && v.changes.length) || (id === 'sketch' && ['older', 'other', 'proto'].includes(v.sketch.state));
      return `<button type="button" role="tab" data-rb-tab="${id}" aria-selected="${id === v.tab}">${esc(t)}${mark ? '<i title="Look here"></i>' : ''}</button>`;
    }).join('')}</div>`;

  // ---- a new board ----
  function welcomeHtml(v: View) {
    const ready = K.readyLayouts(v.board);
    return `<section class="sh-win rbd-new"><header><div><span class="eye">New board</span><h3>This is Board ${esc(v.letter || '?')}</h3></div>${pill('blue', 'It times no stage yet')}</header><div class="wb"><p>The letter is saved on the board, so SlotForge Rally knows it on any USB port. Give it a name too, such as the place where it hangs.</p><div class="rbd-names"><label>Letter<select data-rb-letter>${letters(v)}</select></label><label>Name<input type="text" data-rb-name maxlength="20" value="${esc(v.name.startsWith('Board ') ? '' : v.name)}" placeholder="Hall board"></label>${btn('data-rb-rename', 'Use this name')}</div>${gh('What is wired to it?')}<div class="rbd-layouts">${ready.map(r => `<button type="button" data-rb-ready="${esc(r.key)}">${esc(r.label)}</button>`).join('')}<button type="button" data-rb-tab="find">I don’t know: find the sensors</button><button type="button" data-rb-tab="pins">Set every pin myself</button></div></div></section>`;
  }
  const letters = (v: Pick<View, 'letter'>) =>
    Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ', l => `<option${l === v.letter ? ' selected' : ''}>${l}</option>`).join('');

  function connectionHtml(v: View) {
    const h = v.d.status.health || [];
    return `${v.d.connected ? '' : amb('<b>This board is not connected.</b> It connects by itself when it is plugged in. Its pins are remembered here, and you can prepare changes now.')}${gh('Connection')}<div class="sh-sheet">${row('Port', 'The board is known by its own number, so any USB port will do.', `<code>${esc(v.d.detail.split(' · ').pop())}</code>`)}${row('Its health', h.slice(1).map(esc).join('<br>') || 'Not known while it is not connected.', '')}${row('Letter and name', 'Saved on the board.', `<select data-rb-letter aria-label="Letter"${v.d.connected ? '' : ' disabled'}>${letters(v)}</select><input type="text" data-rb-name maxlength="20" value="${esc(v.name)}" aria-label="Name"${v.d.connected ? '' : ' disabled'}>${btn('data-rb-rename', 'Save the name', { off: !v.d.connected })}`)}</div>${gh('Its stages')}${placesHtml(v)}<div class="row">${btn('data-rb-forget', 'Forget this board', { cls: 'ghost sm' })}</div>`;
  }
  // which stage is on which slot
  function placesHtml(v: View) {
    const slots = usedSlots(v.layout);
    if (!slots.length)
      return info(
        'This board has no pins yet. Start from a ready-made layout under <b>Board &amp; pins</b>, or let a car find them under <b>Find the sensors</b>.'
      );
    return `<div class="sh-sheet">${slots
      .map(n => {
        const now = v.places[n] || '';
        return `<div class="sh-row"><div class="st">${tile(v, n, 'sm')}<div><b>${esc(nameOn(v, n))}</b><small>${esc(
          P.rows(v.layout, n, v.board)
            .map(r => r.text)
            .join(' · ')
        )}</small></div></div><div class="ctl"><select data-rb-place="${n}" aria-label="The stage of slot ${n}"><option value="">No stage</option>${v.stages.map(s => `<option value="${esc(s.id)}"${s.id === now ? ' selected' : ''}>${s.stage} ${esc(s.name)}${v.elsewhere[s.id] ? ` (now ${esc(v.elsewhere[s.id])})` : ''}</option>`).join('')}</select></div></div>`;
      })
      .join('')}</div>`;
  }

  // ---- the pins ----
  const kindOf = (r: ReturnType<typeof P.rows>[number]) =>
    r.out
      ? `<small>${/^Q/.test(r.pins[0]) ? 'via 595' : 'output'}</small>`
      : r.fast
        ? '<span class="rbd-fast">fast pin</span>'
        : r.slow
          ? '<span class="rbd-slow">slow pin</span>'
          : '<small>input</small>';
  const optsOf = (r: ReturnType<typeof P.rows>[number]) =>
    r.roles[0] === 'marshal'
      ? r.inv ? 'Active high' : '' // prettier-ignore
      : r.out
        ? r.inv ? 'On = LOW' : r.roles[0] === 'power' ? 'On = HIGH' : '' // prettier-ignore
        : `Active ${r.inv ? 'high' : 'low'} · ${r.blackoutMs} ms${r.edge === 'c' ? ' · on release' : ''}`;
  function aboutSlot(v: View, n: number) {
    const s = v.layout.slots[n - 1],
      st = stageOn(v, n),
      beams = K.BEAMS.filter(r => s.inputs[r as SF.RallyBoardInRole]).length,
      o = P.outputsOf(v.layout, n);
    const type = st ? { lapLoop: 'lap loop', pointToPoint: 'point-to-point', crossover: 'two lanes', longLoop: 'long loop' }[st.type] : '';
    return [type, `${beams} ${beams === 1 ? 'beam' : 'beams'}`, o.lights && 'lights', o.power && 'relay', o.marshal && 'marshal'].filter(Boolean).join(' · '); // prettier-ignore
  }
  // the sensors a stage needs that this slot does not have yet
  function missing(v: View, n: number): SF.RallyRoleAt[] {
    const st = stageOn(v, n);
    if (!st) return [];
    if (v.lanes?.[n]) return [];
    if (st.type === 'crossover' && st.crossoverMode === 'parallel' && P.oneLane(v.layout, n)) return [{ role: 'lap', lane: 2 }];
    const have = P.inputs(v.layout).filter(i => i.group === String(n));
    return Src.beams(st).filter(b => !have.some(i => i.role === b.role && (i.lane || 0) === (b.lane || 0)));
  }
  function tableHtml(v: View, print = false) {
    const left = P.free(v.layout, v.board),
      cols = print ? 3 : 4,
      one = (pins: string[], fast: boolean) =>
        pins
          .map(p => `<button type="button" class="rbd-freepin" data-rb-pin="${p}">${esc(K.pinLabel(p).replace(/ \(.*/, ''))}</button>`)
          .join('') + (fast && pins.length ? '<small>fast</small>' : '');
    const body = usedSlots(v.layout)
      .map(n => {
        const gap = missing(v, n);
        return `<tr class="g" style="--c:${colour(v, n)}"><td colspan="${cols}">${tile(v, n, 'xs')}<b>${esc(nameOn(v, n))}</b><small>${esc(aboutSlot(v, n))}</small></td></tr>${P.rows(
          v.layout,
          n,
          v.board
        )
          .map(r => {
            const hit = !!v.find.hit && r.pins.includes(v.find.hit.pin),
              chg = r.pins.some(p => v.changed.has(p));
            return `<tr class="${hit ? 'hitrow ' : ''}${chg ? 'chg' : ''}" data-rb-row="${r.pins[0]}"${print ? '' : ' tabindex="0"'}><td class="p"><i class="${r.out ? 'out' : ''}${hit ? ' on' : ''}"></i>${esc(r.text)}</td><td><span class="rbd-rc" style="--c:${colour(v, n)}">${tile(v, n, 'xs')}${esc(r.label)}</span></td><td class="k">${kindOf(r)}</td>${print ? '' : `<td class="a">${optsOf(r) ? `<span class="rbd-opt">${num(optsOf(r))}</span>` : ''}</td>`}</tr>`;
          })
          .join(
            ''
          )}${gap.map(g => `<tr class="gap"><td class="p"><i></i>–</td><td colspan="${cols - 1}"><b>${esc(Src.roleName(g))} has no pin.</b> ${print ? '' : `<small>Break its beam while Find the beam is on, or choose a free pin below.</small>`}</td></tr>`).join('')}`;
      })
      .join('');
    const slotWord = left.slots.length ? `room for ${left.slots.length === 1 ? 'one more stage' : left.slots.length + ' more stages'}` : 'every stage slot is used'; // prettier-ignore
    const chain = v.layout.options.sr
      ? `<tr class="g free"><td colspan="${cols}"><b>74HC595 chain</b><small>${v.layout.options.sr} ${v.layout.options.sr === 1 ? 'chip' : 'chips'} · data ${K.infoOf(v.board).chain.data} · clock ${K.infoOf(v.board).chain.clock} · latch ${K.infoOf(v.board).chain.latch} · output enable ${K.infoOf(v.board).chain.oe}</small></td></tr>` // prettier-ignore
      : '';
    return `<table class="rbd-pins"><thead><tr><th>Pin</th><th>Stage role</th><th class="k">Kind</th>${print ? '' : '<th class="a">Options</th>'}</tr></thead><tbody>${body}${chain}<tr class="g free"><td colspan="${cols}"><b>Free</b><small>${esc(slotWord)}</small></td></tr>${
      print
        ? `<tr><td colspan="3">${esc([P.span(left.fast) && P.span(left.fast) + ' (fast)', P.span(left.rest)].filter(Boolean).join(' · '))}</td></tr>`
        : `<tr><td colspan="${cols}"><div class="rbd-free">${one(left.fast, true)}${left.rest.length ? `<details${left.rest.length < 20 ? ' open' : ''}><summary>${left.rest.length} more pins</summary><div class="rbd-free">${one(left.rest, false)}</div></details>` : ''}${left.q.length ? `<details><summary>${left.q.length} chain outputs</summary><div class="rbd-free">${one(left.q, false)}</div></details>` : ''}</div></td></tr>`
    }</tbody></table>`;
  }
  function marksOf(v: Pick<View, 'layout' | 'places' | 'stages'>) {
    const m: Record<string, { c: string; out?: boolean; title: string }> = {};
    for (const [pin, at] of P.used(v.layout)) {
      const s = stageOn(v, at.slot);
      m[pin] = { c: colour(v, at.slot), out: !P.isIn(at.role), title: `${s ? 'Stage ' + s.stage : 'Slot ' + at.slot} · ${P.label(v.layout, at.slot, at.role).toLowerCase()}` }; // prettier-ignore
    }
    return m;
  }
  function figHtml(v: View, print = false) {
    const sr = v.layout.options.sr,
      marks = marksOf(v),
      hit = v.find.hit?.pin;
    return `<div class="rbd-fig ${v.board}">${D.draw(v.board, { marks, sr, chain: sr ? K.chainPins(v.board) : [], ...(hit && !print ? { hit, hitText: `${K.pinLabel(hit)}${marks[hit] ? ' · ' + marks[hit].title.replace(' · ', ' ') : ''}` } : {}) })}<div class="lg">${usedSlots(
      v.layout
    )
      .map(n => `<span><i style="--c:${colour(v, n)}"></i>${esc(stageOn(v, n) ? 'Stage ' + stageOn(v, n)!.stage : 'Slot ' + n)}</span>`)
      .join(
        ''
      )}<span><i class="o" style="--c:${GREY}"></i>outputs are outlined</span></div>${print ? '' : `<p>${v.board === 'esp32' ? 'GPIO 34–39 are inputs only: right for beams, never for lights. ' : ''}A lit pin is the beam that was just broken. Click a pin to give it a role.</p>`}</div>`;
  }
  function pinsHtml(v: View) {
    const ready = K.readyLayouts(v.board),
      now =
        ready.find(r => JSON.stringify(P.change(r.layout, l => (l.options = v.layout.options))) === JSON.stringify(v.layout))?.key || '',
      warn = K.check(v.layout, v.board).filter(w => !/start beam but no|finish beam but no|Lane 2 has/.test(w.text));
    const f = v.find;
    // (an Uno and a Nano have their chain by the layout; the others can add one)
    const sr = v.layout.options.sr,
      ch = K.infoOf(v.board).chain,
      four = P.span([ch.data, ch.clock, ch.latch, ch.oe]),
      chain =
        ['mega', 'esp32'].includes(v.board) && (sr || !v.sketch.missing.includes('chain'))
          ? `${gh('More outputs')}<div class="sh-sheet">${row('74HC595 chips on this board', sr ? `${sr * 8} more outputs, Q0–Q${sr * 8 - 1}: pick them below for lights and relays. Data ${num(K.pinLabel(ch.data))}, clock ${num(K.pinLabel(ch.clock))}, latch ${num(K.pinLabel(ch.latch))}, output enable ${num(K.pinLabel(ch.oe))} are kept for them.` : `Each chip gives 8 outputs for lights and relays. The chain takes 4 pins of the board: ${num(four)}.`, seg('chips', Array.from({ length: K.SR_MAX + 1 }, (_, i): [string, string] => [String(i), i ? String(i) : 'None']), String(sr), 'How many 74HC595 chips'))}</div>` // prettier-ignore
          : '';
    return `${gh('The board')}<div class="rbd-tiles">${K.BOARDS.map(b => `<div class="rbd-bt${b === v.board ? ' on' : ''}"${b === v.board ? ' aria-current="true"' : ''}><b>${WORD[b].name}</b><em>${WORD[b].facts}</em><small>${WORD[b].what}</small></div>`).join('')}</div>${gh('Ready-made layouts', '<span class="sh-hint">Replaces every pin; your stages stay.</span>')}<div class="rbd-layouts">${ready.map(r => `<button type="button" data-rb-ready="${esc(r.key)}" aria-pressed="${r.key === now}">${esc(r.label)}</button>`).join('')}</div>${chain}${gh('Pins by stage', btn('data-rb-print', 'Print the pin map', { cls: 'sm ghost' }))}<div class="rbd-find"><button type="button" class="beam" data-rb-finder aria-pressed="${f.on}"${v.d.connected ? '' : ' disabled'}><i></i>Find the beam · ${f.on ? 'on' : 'off'}</button><span class="hit">${f.text || (f.on ? 'Break a beam or press a button: its pin lights here.' : v.d.connected ? 'Switch it on, then break a beam: its pin lights here.' : 'Works when the board is connected.')}</span><label class="in">${ic('usb', 's')}<input type="text" data-rb-goto placeholder="Find a wire: type a pin" aria-label="Find a pin"></label></div>${warn.length ? amb(warn.map(w => `<b>${esc(nameOn(v, w.slot))}${w.role ? ' · ' + esc(P.label(v.layout, w.slot, w.role).toLowerCase()) : ''}:</b> ${num(w.text)}`).join('<br>')) : ''}<div class="rbd-pm">${tableHtml(v)}${figHtml(v)}</div>${gh('Its stages')}${placesHtml(v)}`; // prettier-ignore
  }

  // ---- the window of a pin ----
  function pinHtml(v: View, pin: string, pick: { slot: number; role: Role | '' }) {
    const at = P.used(v.layout).get(pin),
      i = K.infoOf(v.board),
      out = K.isQ(pin),
      fast = i.fast.has(pin),
      canIn = !out && !P.problem(v.layout, pin, 'start', v.board),
      canOut = !P.problem(v.layout, pin, 'red1', v.board),
      slot = pick.slot,
      s = v.layout.slots[slot - 1],
      stage = stageOn(v, slot),
      needs = stage ? Src.beams(stage).map(b => P.boardRole(b)) : [];
    const slotsHtml = v.layout.slots
      .map((_, k) => {
        const n = k + 1;
        return `<button type="button" data-rb-pslot="${n}" aria-pressed="${n === slot}" style="--c:${colour(v, n)}">${tile(v, n, 'sm')}${esc(stageOn(v, n)?.name || 'Slot ' + n)}</button>`;
      })
      .join('');
    // (no countdown lights an amber lamp: it is only there for a layout that has one)
    const roleBtn = (r: Role) => {
      const has = P.isIn(r) ? s.inputs[r]?.pin : s.outputs[r]?.pin,
        why = P.problem(v.layout, pin, r, v.board),
        taken = !!has && has !== pin;
      return `<button type="button" data-rb-prole="${r}" aria-pressed="${pick.role === r}"${why ? ` disabled title="${esc(why)}"` : taken ? ` class="taken" title="Now on ${esc(K.pinLabel(has!))}: it moves here"` : ''}>${esc(P.label(v.layout, slot, r).replace(' · ', ' '))}</button>`;
    };
    // (the roles of its stage first; the others when there is no stage to say)
    const beams = K.BEAMS.filter(r => !stage || needs.includes(r) || s.inputs[r as SF.RallyBoardInRole]) as SF.RallyBoardInRole[];
    const role = pick.role,
      isIn = role && P.isIn(role),
      slow = !!isIn && role !== 'marshal' && !fast,
      noPull = !!isIn && i.noPullup.has(pin),
      cur =
        at && at.slot === slot && at.role === role
          ? P.isIn(at.role)
            ? s.inputs[at.role]
            : s.outputs[at.role as SF.RallyBoardOutRole]
          : null,
      c = (cur || {}) as Partial<SF.RallyBoardInPin>;
    const better = P.free(v.layout, v.board).fast;
    return `<header class="sh-dh"><span class="sh-badge num">${esc(pin.replace(/^IO/, ''))}</span><div><h3 class="num">${esc(K.pinLabel(pin))}</h3><small>${[canIn && 'input', canOut && (out ? 'chain output' : 'output')].filter(Boolean).join(' or ') || 'cannot be used now'}${canIn ? (fast ? ' · fast pin (timed by an interrupt)' : ' · slow pin') : ''}</small></div></header><div class="sh-db">${slow ? amb(`<b>${esc(K.pinLabel(pin))} is not a fast pin.</b> A beam on it can be up to <span class="num">1 ms</span> late, which shows at 0.01 s. ${better.length ? `Use a fast pin (${num(P.span(better))}) for beams` : 'Every fast pin is used'}; it is fine for a marshal button.`) : ''}${noPull ? amb(`<b>${esc(K.pinLabel(pin))} has no pull-up.</b> Use a sensor with its own, or a 10 k resistor to 3V3.`) : ''}<div class="rbd-lab">Stage<div class="rbd-pick">${slotsHtml}</div></div>${canIn ? `<div class="rbd-lab">Sensor<div class="rbd-roles">${beams.map(roleBtn).join('')}${roleBtn('marshal')}</div></div>` : ''}${
      canOut
        ? `<div class="rbd-lab">Output<div class="rbd-roles">${K.OUT_KEYS.filter(r => r !== 'amber' || s.outputs.amber)
            .map(roleBtn)
            .join('')}</div></div>`
        : ''
    }${
      role
        ? `<div class="sh-sheet">${row(isIn ? (role === 'marshal' ? 'The button is' : 'A beam counts when it is') : 'On is', isIn ? 'Active low: most IR modules, dead strips and buttons to GND.' : 'Some relay modules pull in on LOW.', seg('pinv', isIn ? [['0', 'Active low'], ['1', 'Active high']] : [['0', 'HIGH'], ['1', 'LOW']], String(c.inv || 0), 'Which level counts'))}${isIn && role !== 'marshal' ? row('Ignore it again for', 'One car counts once. Raise it when a beam sends double pulses.', step('pblack', String(c.blackoutMs ?? K.BLACKOUT), 'ms', 'Blackout')) + row('It counts when the beam', 'Release suits a car that stands on the start beam.', seg('pedge', [['b', 'Breaks'], ['c', 'Clears']], c.edge || 'b', 'Which edge counts')) : ''}</div>` // prettier-ignore
        : ''
    }</div><footer class="sh-df">${at ? btn('data-rb-pfree', 'Make it free', { cls: 'ghost' }) : ''}<span class="sp"></span>${btn('data-rb-cancel', 'Cancel', { cls: '' })}${btn('data-rb-puse', `Use ${K.pinLabel(pin).replace(/ \(.*/, '')}`, { cls: 'primary', off: !role })}</footer>`;
  }

  // ---- find the sensors ----
  function findHtml(v: View) {
    const F = v.walk;
    if (!v.d.connected) return amb('<b>The board is not connected.</b> Connect it first: its pins light up here when a car breaks a beam.');
    if (!F || !F.stages.length)
      return `${info('Roll a car through a stage and every sensor it breaks becomes the next role, so nobody has to read pin numbers. First say which stages are wired to this board.')}${gh('Which stages does this board time?')}<div class="rbd-pick big">${v.stages
        .map(s => `<button type="button" data-rb-fstage="${esc(s.id)}" aria-pressed="${Object.values(v.places).includes(s.id)}" style="--c:${Src.colourOf(s)}"><span class="sh-stn sm" style="--c:${Src.colourOf(s)}">${s.stage}</span>${esc(s.name)}${v.elsewhere[s.id] ? `<small>now ${esc(v.elsewhere[s.id])}</small>` : ''}</button>`)
        .join('')}</div>${v.stages.length ? '' : info('Make the stages of your hall in the Database first.')}<div class="row">${btn('data-rb-fstart', 'Start', { cls: 'primary', off: !Object.values(v.places).some(Boolean) })}</div>`; // prettier-ignore
    const s = F.stages[F.now],
      nx = P.nextRole(F),
      got = (slot: number) => F.found.filter(x => x.slot === slot).length,
      other = P.findOther(v.layout, F).filter(x => x.slot === s.slot);
    const strip = F.stages
      .map((x, i) => {
        const n = got(x.slot),
          all = n >= x.roles.length;
        return `<button type="button" class="${i === F.now ? 'now' : all ? 'done' : ''}" style="--c:${colour(v, x.slot)}" data-rb-fgo="${i}">${tile(v, x.slot, 'sm')}${esc(x.name)}${all ? '<em class="sh-mk ok">✓</em>' : i === F.now ? ` · ${n} of ${x.roles.length}` : ''}</button>`;
      })
      .join('');
    const list = s.roles
      .map((r, i) => {
        const x = F.found.find(y => y.slot === s.slot && y.role === r),
          now = r === nx;
        return `<li class="${x ? 'ok' : now ? 'now' : 'wait'}"><span class="nn">${i + 1}</span><i></i><span class="pin">${x ? esc(K.pinLabel(x.pin)) : '…'}</span><span class="ar">→</span><b>${esc(P.label(v.layout, s.slot, r))}</b><span class="t">${x ? esc(v.clock(x.at)) : now ? (r === 'marshal' ? 'press it' : i ? 'roll on' : 'roll a car') : ''}</span></li>`;
      })
      .join('');
    return `<section class="sh-win"><header><div><span class="eye">${esc(v.name)} · ${esc(s.name)} · ${s.roles.length} ${s.roles.length === 1 ? 'sensor' : 'sensors'}${v.slots[s.slot - 1]?.power ? '' : ' · stage power is off'}</span><h3>Find the sensors</h3></div></header><div class="wb"><div class="sh-stp">${strip}</div><p>Roll a car <b>slowly by hand</b> through <b>${esc(s.name)}</b>, ${s.roles.includes('start') ? 'from behind the start beam to past the finish' : 'over its lap line'}${s.roles.includes('marshal') ? ', then press its marshal button' : ''}. Each pin that lights becomes the next role.</p><ul class="rbd-found">${list}</ul>${F.other ? amb(`<b>${esc(K.pinLabel(F.other.pin))} is already ${esc(F.stages.find(x => x.slot === F.other!.slot)?.name)} · ${esc(P.label(v.layout, F.other.slot, F.other.role).toLowerCase())}.</b> Roll the car over ${esc(s.name)}, or do the other stage again.`) : ''}${v.walkNote ? amb(v.walkNote, btn('data-rb-tab="diag"', 'Open Diagnostics', { cls: 'sm ghost' })) : ''}${other.length ? amb(`<b>${esc(other.map(x => K.pinLabel(x.pin)).join(' and '))} ${other.length === 1 ? 'is' : 'are'} wired another way round</b> than the pins on this page (${esc(other.map(x => `${P.label(v.layout, x.slot, x.role).toLowerCase()} was on ${K.pinLabel(v.layout.slots[x.slot - 1].inputs[x.role]!.pin)}`).join(', '))}). SlotForge Rally takes them as wired; your wiring can stay as it is.`) : ''}</div><footer>${btn('data-rb-fagain', 'Start this stage again', { cls: '' })}<span class="sp"></span>${btn('data-rb-fcancel', 'Cancel', { cls: '' })}${btn('data-rb-fuse', P.findDone(F) || !F.found.length ? 'Use these pins' : `Use the ${F.found.length} found`, { cls: 'primary', off: !F.found.length })}</footer></section>`;
  }

  // ---- the outputs, safety and max time ----
  const gantry = (l: string) => {
    const reds = /^[1-5]$/.test(l) ? Number(l) : l === 'S' || l === 'A' || l === 'T' ? 5 : 0,
      green = l === 'G' || l === 'A';
    return `<span class="sh-gan big" role="img" aria-label="Start lights: ${l === 'T' ? 'a test runs' : green ? 'green' : reds ? reds + ' red' : 'off'}">${[1, 2, 3, 4, 5].map(i => `<b class="${i <= reds && l !== 'T' ? 'r' : l === 'T' ? 't' : ''}"></b>`).join('')}<span></span><b class="${green ? 'g' : l === 'T' ? 't' : ''}"></b></span>`;
  };
  function outputsHtml(v: View) {
    const slots = usedSlots(v.layout),
      off = !v.d.connected;
    const cards = slots
      .map(n => {
        const q = v.slots[n - 1],
          o = P.outputsOf(v.layout, n),
          live = v.live[n] || '',
          testing = q?.cause === 'test',
          at = v.pressed[n],
          no = off || !!live;
        return `<article class="rbd-ot" style="--c:${colour(v, n)}"><header>${tile(v, n, 'sm')}<b>${esc(nameOn(v, n))}</b><small class="num">${esc(
          P.rows(v.layout, n, v.board)
            .filter(r => r.out || r.roles[0] === 'marshal')
            .map(r => r.text)
            .join(' · ')
        )}</small></header>${live ? `<p class="rbd-live">${esc(live)}: its outputs are left alone.</p>` : ''}<div class="rbd-or"><span>Start lights</span>${o.lights ? `${gantry(q?.lights || '0')}<div class="r">${testing && q?.lights === 'T' ? btn('data-rb-stop', 'Stop') : btn(`data-rb-count="${n}"`, 'Countdown', { off: no }) + btn(`data-rb-bulbs="${n}"`, 'Light every bulb', { cls: 'sm ghost', off: no })}</div>` : '<small>none on this stage</small>'}</div><div class="rbd-or"><span>Power relay</span>${o.power ? `<span class="rbd-onoff" role="group" aria-label="Power of ${esc(nameOn(v, n))}"><button type="button" class="off" data-rb-power="${n}|0" aria-pressed="${!q?.power}"${off ? ' disabled' : ''}>Off</button><button type="button" class="on" data-rb-power="${n}|1" aria-pressed="${!!q?.power}"${no ? ' disabled' : ''}>On</button></span><small>${v.held[n] ? esc(v.held[n]) : q?.power ? (testing ? '5 s test, then off' : 'on') : 'On tests it for 5 s'}</small>${v.held[n] ? `<div class="r">${btn(`data-rb-back="${n}"`, 'Power back on', { icon: 'power' })}</div>` : q?.cause === 'marshal' && !live ? `<div class="r">${btn(`data-rb-clear="${n}"`, 'End the marshal stop', { off })}</div>` : ''}` : '<small>none: this board cannot cut this stage</small>'}</div><div class="rbd-or"><span>Marshal button</span>${o.marshal ? (at ? pill('ok', `Seen ${v.clock(at).slice(0, 8)}`) + `<small>${v.layout.slots[n - 1].mb === 'cut' ? 'cuts the power at once' : 'only reported'}</small>` : pill('off', 'Press it now…')) : '<small>none on this stage</small>'}</div></article>`;
      })
      .join('');
    const L = v.layout,
      beams = L.slots.flatMap(s => K.BEAMS.map(r => s.inputs[r as SF.RallyBoardInRole]).filter(Boolean)) as SF.RallyBoardInPin[],
      invs = new Set(beams.map(b => b.inv)),
      blacks = new Set(beams.map(b => b.blackoutMs)),
      mbs = new Set(slots.map(n => L.slots[n - 1].mb));
    const max = Object.entries(v.max)
      .filter(([n]) => slots.includes(Number(n)))
      .map(([n, sec]) => `${tile(v, Number(n), 'xs')} <code>${sec.toFixed(2)} s</code>`)
      .join(' ');
    const noCut = v.cut
      ? Object.entries(v.noCut || {})
          .filter(([, why]) => why)
          .map(([n, why]) =>
            row(
              `${esc(nameOn(v, Number(n)))}: the app cuts, not the board`,
              `For this stage ${esc(why)}. The app switches the relay off at max time, as long as the computer answers.`,
              tile(v, Number(n), 'xs'),
              true
            )
          ) // prettier-ignore
          .join('')
      : '';
    return `${amb('Testing a <b>power relay</b> puts power on the track of that stage for real. SlotForge Rally asks “Is the stage clear?” first, and only that stage is touched.')}${off ? amb('<b>The board is not connected.</b> Connect it to test its outputs.') : ''}${slots.length ? `<div class="rbd-otest">${cards}</div>` : info('This board has no pins yet.')}${gh('At max time')}<div class="sh-sheet">${row('The board cuts the power at max time', 'The timer of each stage runs on the board itself. At max time it switches the relay of that stage off, also when the computer is busy, and tells the app.', sw('data-rb-cut', v.cut, 'The board cuts the power at max time'))}${row('Cut a little later', 'A margin, so a car that crosses the finish at the last moment is never cut short.', step('margin', (v.marginMs / 1000).toFixed(2), 's', 'Margin'), true)}${max ? row('Max time per stage', 'From the rulebook. Change it in Rally Setup.', max, true) : ''}${noCut}</div>${gh('If the computer is lost')}<div class="sh-sheet">${row('Safe state after no word from the app for', 'Every stage on this board: power off, lights red. A stage that runs keeps its time on the board and sends it when the app is back. Then the power waits for you.', step('safe', (L.options.safe / 1000).toFixed(1), 's', 'Safe state after'))}</div>${v.ignoreMarshal && mbs.has('cut') && slots.some(n => L.slots[n - 1].inputs.marshal) ? amb('<b>The rulebook ignores the marshal button</b>, but this board cuts the power when it is pressed, for a moment, until the app gives it back.', btn('data-rb-mball="rep"', 'Let the board only report it')) : ''}${gh('Marshal button')}<div class="sh-sheet">${row('What a press does on the board', 'On its own stage only, at once, also when the computer is slow.', seg('mball', [['cut', 'Cut power, ask the Director'], ['rep', 'Only report it']], mbs.size === 1 ? [...mbs][0] : '', 'What a marshal press does'))}</div>${gh('Only if you need it · sensors')}<div class="sh-sheet">${row('A beam counts when it is', 'Active low suits most IR beam modules and dead strips; active high some optical sensors.', seg('invall', [['0', 'Active low'], ['1', 'Active high'], ...(invs.size > 1 ? [['', 'Per pin'] as [string, string]] : [])], invs.size > 1 ? '' : String([...invs][0] ?? 0), 'Which level counts'))}${row('Ignore a beam again for (blackout)', 'One car that crosses a beam counts once. Raise it when a beam sends double pulses.', step('blackall', blacks.size > 1 ? 'per pin' : String([...blacks][0] ?? K.BLACKOUT), 'ms', 'Blackout'))}${row('Shortest break that counts', 'Shorter breaks are taken as noise.', step('glitch', (L.options.glitch / 1000).toFixed(1), 'ms', 'Shortest break'))}</div>`; // prettier-ignore
  }

  // ---- the sketch ----
  const MISSING: Partial<Record<SF.RallyBoardFeature, string>> = {
    cut: 'the max-time cut on the board',
    start: 'the start countdown on the board',
    seq: 'sending lost lines again',
    held: 'telling that a car stands on a beam',
    xb: 'the double-pulse hint',
    finder: 'finding the sensors',
    test: 'the outputs test',
    noisy: 'naming a sensor that keeps switching'
  };
  function sketchHtml(v: View, s: { version: string; zip(b: Kind): string; size(b: Kind): number; runs: Partial<Record<Kind, string>> }) {
    const k = v.sketch,
      b = v.board,
      esp = b === 'esp32',
      port = v.d.detail.split(' · ').pop() || '',
      folder = s.zip(b).replace(/-[\d.]+\.zip$/, ''),
      lost = k.missing.map(f => MISSING[f]).filter(Boolean);
    const say =
      k.state === 'older'
        ? amb(
            `<b>This board runs an older sketch.</b> It times well${lost.length ? `, but it lacks ${esc(lost.join(', '))}: SlotForge Rally does that itself, or leaves it out` : ''}. Upload the new sketch after tonight’s event, not during it.`
          )
        : k.state === 'newer'
          ? info('This board has a newer sketch than this SlotForge Rally. It works; update SlotForge Rally when you can.')
          : k.state === 'proto'
            ? amb('<b>This board needs a newer SlotForge Rally.</b> Update the app, or upload the sketch below.')
            : '';
    const PROC: Record<Kind, string> = {
      mega: 'Arduino Mega or Mega 2560',
      uno: 'Arduino Uno',
      nano: 'Arduino Nano',
      esp32: 'ESP32 Dev Module'
    };
    const note: Record<Kind, string> = {
      mega: 'Every output on its own pin.',
      uno: 'Outputs through a 74HC595 chain; the wiring is in the zip.',
      nano: 'Some copies need Tools › Processor › ATmega328P (Old Bootloader).',
      esp32: 'The classic ESP32 (DevKit, WROOM-32), not the S2, S3 or C3.'
    };
    return `${say}<div class="rbd-ver"><div class="${k.state === 'older' ? 'w' : ''}"><small>On the board</small><b>${esc(k.fw || '–')}</b></div><div><small>This app has</small><b>${esc(s.version)}</b></div><div><small>Protocol</small><b>SFRALLY ${K.PROTO}</b></div></div><div class="rbd-sk"><section class="rbd-card"><h4>The sketch for ${esp ? 'an ESP32' : b === 'uno' ? 'an Uno' : 'a ' + WORD[b].name}</h4><div class="rbd-zip"><div><b>${esc(s.zip(b))}</b><span class="num">${s.size(b)} KB</span></div><code>${esc(folder)}/${esc(folder)}.ino</code><code>rally_core.h · board_${b === 'nano' ? 'uno' : b}.h</code><code>HOW-TO-UPLOAD.txt · README.md · PINS.txt</code></div><p class="sh-hint">The pins and the letter stay on the board, in its own memory, so the same sketch fits every ${esc(WORD[b].name)}. PINS.txt is the pin map of this board, for the wiring.</p><div class="row">${btn(`data-rb-zip="${b}"`, 'Download the sketch', { cls: 'primary' })}</div></section><section class="rbd-card"><h4>Upload it with the Arduino IDE</h4><ol class="rbd-steps"><li><span><b>Unzip</b> the file and open <code>${esc(folder)}.ino</code> in the Arduino IDE (2.x).</span></li><li><span><b>Boards Manager:</b> ${esp ? 'install <b>esp32 by Espressif Systems</b> once.' : 'install <b>Arduino AVR Boards</b> once, when it is not there.'}</span></li><li><span><b>Tools › Board:</b> ${PROC[b]}. <b>Tools › Port:</b> <code>${esc(/^(COM|tty|cu)/.test(port) ? port : 'the board')}</code>.${b === 'nano' ? '<small>A copy may need Processor: ATmega328P (Old Bootloader).</small>' : ''}</span></li><li><span><b>Disconnect</b> the board in SlotForge Rally first, so the port is free.</span></li><li><span>Click <b>Upload</b>.${esp ? ' If it waits at <i>Connecting…</i>, hold the <b>BOOT</b> button of the board for 2 s.' : ''}</span></li><li><span>Back here: <b>Connect</b>. The board says <code>${esc(s.version)}</code>${k.state === 'older' ? ' and this warning goes' : ''}.</span></li></ol></section></div>${gh('Every board type')}<div class="sh-sheet">${K.BOARDS.map(x => row(WORD[x].name, `${note[x]}${s.runs[x] ? ' ' + esc(s.runs[x]) : ''}`, `<code>${esc(s.zip(x))}</code>${btn(`data-rb-zip="${x}"`, 'Download')}`)).join('')}</div>`; // prettier-ignore
  }

  // ---- diagnostics ----
  function diagHtml(v: View) {
    const h = v.d.status.health || [];
    return `<div class="sh-sheet">${row('The board', h.map(esc).join('<br>') || 'Not connected.', v.uid ? `<code>uid ${esc(v.uid)}</code>` : '')}</div>${gh('What it says and hears', btn('data-rb-copy', 'Copy the list', { cls: 'sm ghost', off: !v.log.length }))}<pre class="rbd-log num">${
      v.log
        .slice(-160)
        .reverse()
        .map(l => `<span class="${l.out ? 'o' : ''}">${esc(v.clock(l.at))} ${l.out ? '&gt;' : '&lt;'} ${esc(l.text)}</span>`)
        .join('\n') || 'Nothing yet.'
    }</pre><p class="sh-hint">The newest line is on top; &gt; is what SlotForge Rally sent. The protocol is in docs/slotforge-rally/PROTOCOL.md of the source.</p>`;
  }

  // ---- the page ----
  function saveHtml(v: View) {
    const n = v.changes.length;
    if (!n) return v.say ? `<div class="rbd-save said ${v.say.tone}" role="status">${ic(v.say.tone === 'ok' ? 'check' : 'alert')}<span>${esc(v.say.text)}</span></div>` : ''; // prettier-ignore
    return `<div class="rbd-save" role="status">${ic('alert')}<span><b>${n} ${n === 1 ? 'change is' : 'changes are'} not on the board yet:</b> ${num(v.changes.slice(0, 2).join('; '))}${n > 2 ? ` and ${n - 2} more` : ''}. ${v.busy ? esc(v.busy) + ': the board times on with its old pins.' : 'The board times on with its old pins until you save.'}${v.say ? `<br><b class="w">${esc(v.say.text)}</b>` : ''}</span><div class="r">${btn('data-rb-undo', 'Undo', { cls: '', off: v.saving })}${btn('data-rb-save', v.saving ? 'Saving…' : 'Save to the board', { cls: 'primary', off: v.saving || !v.d.connected || !!v.busy })}</div></div>`;
  }
  function pageHtml(v: View, sketch: Parameters<typeof sketchHtml>[1]) {
    const part =
      v.tab === 'connection' ? connectionHtml(v) : v.tab === 'pins' ? pinsHtml(v) : v.tab === 'find' ? findHtml(v) : v.tab === 'outputs' ? outputsHtml(v) : v.tab === 'sketch' ? sketchHtml(v, sketch) : diagHtml(v); // prettier-ignore
    return `${heroHtml(v)}${tabsHtml(v)}${v.fresh && v.d.connected && ['connection', 'pins'].includes(v.tab) && !v.changes.length ? welcomeHtml(v) : ''}<div class="rbd-part" role="tabpanel">${part}</div>${saveHtml(v)}`;
  }
  // the pin map on paper: a page of its own
  function printHtml(v: View, date: string) {
    return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Pin map · ${esc(v.name)}</title><style>:root{--ink:#111;--muted:#555;--line:#bbb;--panel:#fff;--bg:#fff;--ok:#17804f;--warn:#8a6400}body{margin:14mm;font:12px "Segoe UI",sans-serif;color:#111}h1{margin:0 0 2px;font-size:20px}p{margin:0 0 10px;color:#555}.w{display:grid;grid-template-columns:1fr 270px;gap:16px;align-items:start}.w.nano,.w.uno{grid-template-columns:1fr}table{width:100%;border-collapse:collapse}th,td{padding:3px 8px;border-bottom:1px solid #ccc;text-align:left}tr.g td{border-left:4px solid var(--c);background:#f4f4f4}.sh-stn{display:inline-block;min-width:14px;margin-right:6px;text-align:center;border-radius:3px;background:var(--c);font-weight:700}.sh-stn.xs{font-size:10px}.lg span{margin-right:10px}.lg i{display:inline-block;width:9px;height:9px;margin-right:4px;background:var(--c)}.lg i.o{background:none;border:2px solid var(--c)}small{color:#555;margin-left:6px}svg{width:100%}@media print{*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}</style></head><body><h1>${esc(v.name)}${v.letter ? ` · Board ${esc(v.letter)}` : ''}</h1><p>${esc(K.BOARD_NAMES[v.board])} · ${esc(date)}${v.changes.length ? ' · with changes that are not on the board yet' : ''}</p><div class="w ${v.board}">${tableHtml(v, true)}${figHtml(v, true)}</div></body></html>`;
  }

  const api = { TABS, WORD, heroHtml, tabsHtml, welcomeHtml, connectionHtml, pinsHtml, pinHtml, findHtml, outputsHtml, sketchHtml, diagHtml, saveHtml, pageHtml, printHtml, marksOf, missing, usedSlots }; // prettier-ignore
  root.RallyBoardUi = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallyBoardUi: typeof RallyBoardUiLib;
