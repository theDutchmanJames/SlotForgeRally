// The small windows of Hall Control (SlotForge Rally): type a time (a stopwatch, a lap counter, a time card), the paper time cards of a stage in one go, a
// marshal note, a re-run with its reason, and which car to call. Each asks one thing and gives the answer back; hallcontrol.ts hands it to the hall.
const HallPadsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const T: typeof HallTextLib = node ? require!('./halltext.js') : root.HallText;
  const D: typeof StageDeskLib = node ? require!('./stagedesk.js') : root.StageDesk;
  const Choices: typeof HallChoicesLib = node ? require!('./hallchoices.js') : root.HallChoices;
  const Rot: typeof RallyRotationLib = node ? require!('../rally/rotation.js') : root.RallyRotation;
  const K: typeof RallyCorrectionsLib = node ? require!('../rally/corrections.js') : root.RallyCorrections;
  type Scene = SF.HallScene;
  type Session = ReturnType<typeof HallRunLib.create>;
  const { esc } = T;

  // a window that gives one answer, or null when it is closed. `click` and `send` give the answer (or nothing yet)
  function ask<V>(o: {
    title: string;
    sub: string;
    body: string;
    foot: string;
    colour?: string;
    wide?: boolean;
    /** a button that was pressed */
    click?: (b: HTMLButtonElement, box: HTMLDialogElement) => V | void;
    /** Enter, or the button with data-send */
    send: (box: HTMLDialogElement, fail: (text: string, field?: string) => void) => V | void;
    focus?: string;
  }): Promise<V | null> {
    return new Promise(resolve => {
      const box = document.createElement('dialog');
      let answer: V | null = null;
      box.className = `rh rh-dlg rh-pad${o.wide ? ' rh-wide' : ''}`;
      box.setAttribute('aria-label', o.title);
      if (o.colour) box.style.setProperty('--sc', o.colour);
      box.innerHTML = `<div class="rh-pad-h"><b>${esc(o.title)}</b><small>${esc(o.sub)}</small></div><div class="rh-pad-b">${o.body}</div><p class="rh-err" role="alert"></p><div class="rh-pad-f">${o.foot}</div>`;
      const done = (v: V | void | undefined) => {
        if (v === undefined) return;
        answer = v as V;
        box.close();
      };
      const fail = (text: string, field?: string) => {
        (box.querySelector('.rh-err') as HTMLElement).textContent = text;
        if (field) (box.querySelector(field) as HTMLElement | null)?.focus();
      };
      box.addEventListener('click', (ev: MouseEvent) => {
        const b = (ev.target as HTMLElement).closest('button') as HTMLButtonElement | null;
        if (!b) return;
        if ('close' in b.dataset) box.close();
        else if ('send' in b.dataset) done(o.send(box, fail));
        else if (b.dataset.reason !== undefined) {
          // (a reason chip fills the reason in)
          const f = box.querySelector('[data-reason-text]') as HTMLInputElement;
          f.value = b.dataset.reason;
          box.querySelectorAll('[data-reason]').forEach((x: HTMLElement) => x.classList.toggle('rh-on', x === b));
          fail('');
        } else done(o.click?.(b, box));
      });
      box.addEventListener('keydown', (ev: KeyboardEvent) => {
        if (ev.key !== 'Enter' || (ev.target as HTMLElement).tagName === 'BUTTON') return;
        ev.preventDefault();
        done(o.send(box, fail));
      });
      box.addEventListener('close', () => {
        box.remove();
        resolve(answer);
      });
      document.body.appendChild(box);
      box.showModal();
      if (o.focus) (box.querySelector(o.focus) as HTMLElement | null)?.focus();
    });
  }
  const reasons = (list: readonly string[], on = '') =>
    `<div class="rh-frow rh-short"><span>Reason <span class="rh-bad">*</span></span><span><input class="rh-line" data-reason-text maxlength="300" value="${esc(on)}" aria-label="Reason" aria-required="true"><span class="rh-chips">${list.map(t => `<button type="button" class="rh-chip${t === on ? ' rh-on' : ''}" data-reason="${esc(t)}">${esc(t)}</button>`).join('')}</span></span></div>`;
  const settings = () => (typeof state !== 'undefined' ? state.settings : null),
    offered = (group: SF.HallReasonGroup) => Choices.reasons(settings(), group);
  const reasonOf = (box: HTMLElement) => (box.querySelector('[data-reason-text]') as HTMLInputElement).value.trim();
  const CANCEL = '<button type="button" class="btn" data-close>Cancel</button>';
  const carWords = (sc: Scene, id: string | null) => {
    const e = sc.entry(id);
    return e ? `car ${e.no} ${T.nameOf(e)}` : 'no car';
  };
  const sourceOf = (reason: string): NonNullable<SF.RallyCommandArgs['from']> => (/card/i.test(reason) ? 'timeCard' : /no hardware/i.test(reason) ? 'noHardware' : 'stopwatch'); // prettier-ignore

  // ---- type a time ----
  type Typed = { entryId: string; us: number | 'MT' | 'DNF'; reason: string; from: NonNullable<SF.RallyCommandArgs['from']> };
  // the cars of this stage without a result, the ones whose turn it is first
  function openCars(sc: Scene, stage: number): SF.RallyEntry[] {
    const done = new Set([...sc.rows(stage).map(r => r.entryId), ...Rot.excluded(sc.results)]),
      order = D.deskOf(sc, stage).order;
    return sc.event.entries
      .filter(e => e.checkIn === 'in' && !done.has(e.entryId))
      .sort((a, b) => (order.includes(a.entryId) ? order.indexOf(a.entryId) : 999) - (order.includes(b.entryId) ? order.indexOf(b.entryId) : 999) || a.no - b.no); // prettier-ignore
  }
  const PAD = ['7', '8', '9', 'Laps +', '4', '5', '6', 'Minutes :', '1', '2', '3', 'Max time', '0', '.', '⌫', 'DNF'];
  function typeTime(sc: Scene, stage: number, entryId: string | null): Promise<Typed | null> {
    const s = D.stageOf(sc, stage),
      cars = openCars(sc, stage);
    const picks = entryId ? '' : `<div class="rh-frow rh-short"><span>Car</span><span><select class="rh-line" data-car>${cars.map(e => `<option value="${esc(e.entryId)}">${e.no} ${esc(T.nameOf(e))} · ${esc(e.carName || '')}</option>`).join('')}</select></span></div>`; // prettier-ignore
    if (!entryId && !cars.length) return Promise.resolve(null);
    const field = (box: HTMLElement) => box.querySelector('[data-time]') as HTMLInputElement;
    const give = (box: HTMLElement, us: Typed['us'], fail: (t: string, f?: string) => void): Typed | void => {
      const reason = reasonOf(box);
      if (!reason) return fail('Give a reason.', '[data-reason-text]');
      return { entryId: entryId || (box.querySelector('[data-car]') as HTMLSelectElement).value, us, reason, from: sourceOf(reason) };
    };
    return ask<Typed>({
      title: 'Type a time',
      sub: `Stage ${stage} ${s.name}${entryId ? ' · ' + carWords(sc, entryId) : ''}`,
      colour: T.colourOf(s),
      body: `<label class="rh-disp"><small>Stage time</small><input data-time inputmode="decimal" autocomplete="off" spellcheck="false" placeholder="0.00" aria-label="Stage time, in seconds or minutes:seconds"></label><div class="rh-np">${PAD.map(k => `<button type="button" data-pad="${esc(k)}"${k.length > 1 ? ' class="rh-word"' : ''}>${esc(k)}</button>`).join('')}</div>${picks}${reasons(offered('type'))}`,
      foot: `<span class="muted">Enter saves · marked <span class="rh-mtag">M</span></span>${CANCEL}<button type="button" class="btn primary" data-send>Save time</button>`,
      focus: '[data-time]',
      click(b, box) {
        const f = field(box),
          k = b.dataset.pad || '',
          fail = (t: string, x?: string) => {
            (box.querySelector('.rh-err') as HTMLElement).textContent = t;
            if (x) (box.querySelector(x) as HTMLElement)?.focus();
          };
        if (k === 'Max time') return give(box, 'MT', fail);
        if (k === 'DNF') return give(box, 'DNF', fail);
        if (k === '⌫') f.value = f.value.slice(0, -1);
        else if (k) f.value += k === 'Laps +' ? '+' : k === 'Minutes :' ? ':' : k;
        f.focus();
        return undefined;
      },
      send(box, fail) {
        const us = T.parse(field(box).value);
        if (us === null) return fail('Type the time: 27.10, 1:02.34, or laps added up: 12.10+11.86.', '[data-time]');
        return give(box, us, fail);
      }
    });
  }

  // ---- paper time cards: a stage at once ----
  type Cards = { list: { entryId: string; stage: number; us: number | 'MT' | 'DNF' | 'DNS' }[]; reason: string };
  // what stands on a card: a time, or MT, DNF, DNS; null: not readable
  function cardOf(text: string): number | 'MT' | 'DNF' | 'DNS' | null {
    const t = text.trim().toUpperCase();
    return t === 'MT' || t === 'DNF' || t === 'DNS' ? t : T.parse(t);
  }
  function timeCards(sc: Scene, stage: number): Promise<Cards | null> {
    const cars = openCars(sc, stage).filter(e => e.entryId !== D.deskOf(sc, stage).entryId),
      s = D.stageOf(sc, stage);
    return ask<Cards>({
      title: 'Paper time cards',
      sub: `Stage ${stage} ${s.name} · every car without a time`,
      colour: T.colourOf(s),
      wide: true,
      body: cars.length
        ? `<p class="muted">Type a time (27.10 or 1:02.34), or MT, DNF or DNS. Leave the others empty.</p><div class="rh-cards">${cars.map(e => `<label>${T.plate(e.no, true)}<span>${esc(T.nameOf(e))} <small class="muted">${e.groupId ? `group ${esc(e.groupId)}` : ''}</small></span><input class="rh-line" data-card="${esc(e.entryId)}" autocomplete="off" aria-label="Time of car ${e.no}"></label>`).join('')}</div>${reasons(offered('cards'), offered('cards')[0])}`
        : '<p>Every car has a result on this stage.</p>',
      foot: `<span class="muted">Marked <span class="rh-mtag">M</span>, accepted at once</span>${CANCEL}${cars.length ? '<button type="button" class="btn primary" data-send>Save the cards</button>' : ''}`,
      focus: '[data-card]',
      send(box, fail) {
        const list: Cards['list'] = [];
        for (const f of box.querySelectorAll('[data-card]') as NodeListOf<HTMLInputElement>) {
          if (!f.value.trim()) continue;
          const us = cardOf(f.value);
          if (us === null) return fail(`"${f.value}" is not a time.`, `[data-card="${f.dataset.card}"]`);
          list.push({ entryId: f.dataset.card!, stage, us });
        }
        if (!list.length) return fail('Type at least one time.', '[data-card]');
        const reason = reasonOf(box);
        return reason ? { list, reason } : fail('Give a reason.', '[data-reason-text]');
      }
    });
  }

  // ---- a marshal note ----
  type Note = { kind: SF.RallyNote['kind']; text: string };
  function note(sc: Scene, stage: number): Promise<Note | null> {
    const s = D.stageOf(sc, stage);
    return ask<Note>({
      title: 'Marshal note',
      sub: `Stage ${stage} ${s.name} · ${carWords(sc, D.deskOf(sc, stage).entryId)}`,
      colour: T.colourOf(s),
      body: `<input class="rh-line" data-text maxlength="200" placeholder="What happened?" aria-label="Marshal note"><span class="rh-chips">${Choices.notes(
        settings()
      )
        .map(
          n =>
            `<button type="button" class="rh-chip" data-kind="${n.kind}"${n.kind === 'other' ? ` data-word="${esc(n.label)}"` : ''}>${esc(n.label)}</button>`
        )
        .join('')}</span><p class="muted">One press on a word saves it at once, with the text when there is one.</p>`,
      foot: `${CANCEL}<button type="button" class="btn primary" data-send>Add note</button>`,
      focus: '[data-text]',
      click: (b, box) => (b.dataset.kind ? { kind: b.dataset.kind as Note['kind'], text: [b.dataset.word, (box.querySelector('[data-text]') as HTMLInputElement).value.trim()].filter(Boolean).join(': ') } : undefined), // prettier-ignore
      send(box, fail) {
        const text = (box.querySelector('[data-text]') as HTMLInputElement).value.trim();
        return text ? { kind: 'other', text } : fail('Type the note, or choose a word.', '[data-text]');
      }
    });
  }

  // ---- a re-run (or, when the rulebook has one left, a restart) ----
  function rerun(sc: Scene, stage: number): Promise<{ how: 'rerun' | 'restart'; reason: string } | null> {
    const d = D.deskOf(sc, stage),
      e = sc.entry(d.entryId)!;
    const give = (how: 'rerun' | 'restart', box: HTMLElement, fail: (t: string, f?: string) => void) => {
      const reason = reasonOf(box);
      return reason ? { how, reason } : fail('Give a reason.', '[data-reason-text]');
    };
    return ask<{ how: 'rerun' | 'restart'; reason: string }>({
      title: 'Void this run?',
      sub: `Stage ${stage} · ${carWords(sc, d.entryId)}`,
      colour: T.colourOf(D.stageOf(sc, stage)),
      body: `<div class="rh-flag"><span class="rh-fb">${T.ico('rotation', 20) || '↻'}</span><div><b>Car ${e.no} runs Stage ${stage} again.</b><p class="muted">The old run stops counting but stays in the audit trail. The desk goes to <i>Void · re-run</i> and calls car ${e.no} when you are ready.</p></div></div>${reasons(offered('void'))}`,
      foot: `<button type="button" class="btn" data-close>Keep the run</button>${d.commands.includes('restart') ? '<button type="button" class="btn" data-restart>Use its restart</button>' : ''}<button type="button" class="btn primary" data-send>Void and re-run</button>`,
      focus: '[data-reason-text]',
      click: (b, box) => ('restart' in b.dataset ? (give('restart', box, t => ((box.querySelector('.rh-err') as HTMLElement).textContent = t)) as undefined) : undefined), // prettier-ignore
      send: (box, fail) => give('rerun', box, fail) as undefined
    });
  }

  // ---- a car that is not as it was inspected ----
  // the check of the scrutineer failed: what the rulebook does with the stages it drove since it passed. Gives the reason, or null (nothing to do, or not now)
  function wrongConfig(session: Session | null, entryId: string): Promise<string | null> {
    const hall = session?.hall,
      e = hall?.event().entries.find(x => x.entryId === entryId),
      last = e?.scrut[e.scrut.length - 1];
    if (!hall || !e || last?.result !== 'failed' || hall.event().state === 'final') return Promise.resolve(null);
    const driven = hall.sinceInspection(entryId),
      p = hall.cfg().penalties;
    if (!driven.length || hall.results().some(r => r.entryId === entryId && r.status === 'EXC')) return Promise.resolve(null);
    const stages = [...driven].sort((a, b) => a.stage - b.stage).map(r => r.stage),
      on = `Stage${stages.length > 1 ? 's' : ''} ${stages.join(', ')}`;
    const hit = hall.wrongRuns(entryId).map(r => r.stage).sort((a, b) => a - b), // prettier-ignore
      where = `on ${hit.length > 1 ? 'each of the stages' : 'stage'} ${hit.join(', ')}`,
      does = { seconds: `+${p.wrongConfigSec} s ${where}`, maxTime: `max time ${where}`, exclusion: 'the car is excluded from the rally' }[
        p.wrongConfig
      ];
    const failed = last.items.filter(i => !i.pass).map(i => hall.cfg().control.checklist.find(x => x.id === i.id)?.label || i.id);
    return ask<string>({
      title: 'Wrong configuration?',
      sub: `Car ${e.no} ${T.nameOf(e)} failed the check and has driven since it last passed`,
      body: `<div class="rh-flag"><div><b>The rulebook says: ${esc(does)}.</b><p class="muted">${on} ${stages.length > 1 ? 'were' : 'was'} driven since the last check that passed. The change is in the audit trail and can be undone.</p></div></div>${reasons([K.WRONG], [K.WRONG, failed.join(', '), last.note].filter(Boolean).join(': ').slice(0, 300))}`,
      foot: `<button type="button" class="btn" data-close>Leave the times</button><button type="button" class="btn primary" data-send>Carry it out</button>`,
      focus: '[data-reason-text]',
      send: (box, fail) => reasonOf(box) || fail('Give a reason.', '[data-reason-text]')
    });
  }

  // ---- which car to call ----
  function callCar(sc: Scene, stage: number): Promise<string | null> {
    const cars = openCars(sc, stage),
      d = D.deskOf(sc, stage),
      s = D.stageOf(sc, stage),
      busy = (id: string) => sc.view.desks.find(x => x.entryId === id && !['Idle', 'Closed'].includes(x.state));
    return ask<string>({
      title: 'Call a car',
      sub: `Stage ${stage} ${s.name} · ${d.group ? `group ${d.group} is here` : 'free this slot'}`,
      colour: T.colourOf(s),
      wide: true,
      body: cars.length
        ? `<div class="rh-carlist">${cars.map(e => `<button type="button" data-id="${esc(e.entryId)}"${busy(e.entryId) ? ' disabled' : ''}>${T.plate(e.no, true)}<span>${esc(T.nameOf(e))} <small class="muted">${esc(e.carName || '')}</small></span><em>${busy(e.entryId) ? `on stage ${busy(e.entryId)!.stage}` : e.entryId === d.next[0] ? 'next' : e.groupId ? `group ${esc(e.groupId)}` : ''}</em></button>`).join('')}</div>`
        : '<p>Every car has run this stage.</p>',
      foot: CANCEL,
      focus: '[data-id]:not(:disabled)',
      click: b => b.dataset.id,
      send: () => undefined
    });
  }

  // any page text in a window with a Close button (the audit trail, the rotation)
  function show(title: string, sub: string, body: string, foot = '', click?: (b: HTMLButtonElement, box: HTMLDialogElement) => void) {
    return ask<never>({
      title,
      sub,
      body,
      wide: true,
      foot: `${foot}<button type="button" class="btn rh-end" data-close>Close</button>`,
      click: (b, box) => click?.(b, box) as undefined,
      send: () => undefined
    });
  }

  const api = { typeTime, timeCards, cardOf, note, rerun, wrongConfig, callCar, show, openCars, sourceOf, ask, reasons, reasonOf, CANCEL };
  root.HallPads = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var HallPads: typeof HallPadsLib;
