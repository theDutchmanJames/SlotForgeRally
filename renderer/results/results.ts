// Results (SlotForge Rally): the pages under Hall Control for the rally that is running, and the same pages for any stored rally: standings, stage matrix,
// stage results, side awards, the Director's final check, the championship, export. This file holds what is open, draws the page again when something
// changed, and turns clicks into commands; the numbers come from resultsbook.ts, the pages from resultspages.ts, paper and files from resultsreport.ts and
// resultsshare.ts. Other pages open it with RallyResults.open({ eventId, page }).
const RallyResultsLib = (function (root: any) {
  // any: the page's window, which the module hangs its global on
  type Session = ReturnType<typeof HallRun.create>;
  type Book = ReturnType<typeof ResultsBookLib.make>;
  type View = Parameters<typeof ResultsPagesLib.standings>[1];
  type Champ = ReturnType<NonNullable<SF.RallyFrameSource['championship']>>;
  type Page = 'standings' | 'matrix' | 'stage' | 'awards' | 'check' | 'championship' | 'export' | 'rallies';
  const T = HallText,
    P = ResultsPages,
    Sh = ResultsShare,
    R = ResultsReport;
  const { esc } = T;
  const PAGES: [Page, string, string][] = [
    ['standings', 'Standings', 'lines'],
    ['matrix', 'Stage matrix', 'database'],
    ['stage', 'Stage results', 'clock'],
    ['awards', 'Side awards', 'star'],
    ['check', 'Final check', 'check'],
    ['championship', 'Championship', 'championship'],
    ['export', 'Export', 'down']
  ];
  const A4_PX = (210 * 96) / 25.4,
    LOOK_MS = 250,
    CLOCK_MS = 100;
  const STYLE_KEY = 'sf-results-csv';

  let session: Session | null = null, // the hall of Hall Control, or a stored rally on its own (ResultsBook.openSession)
    own = false, // the session is a stored rally of this page
    readOnly = '',
    wanted: string | null = null, // the event that is asked for; null: the hall, or the list
    page: Page = 'standings',
    view: View = { by: 'overall', only: '', find: '', stage: 1, cell: 'stage', champ: '' },
    champ: { id: string; value: Champ } | null = null,
    champOf: (event: SF.RallyEvent) => Champ | Promise<Champ> = () => null,
    records: SF.RallyRecordRow[] = [],
    plugins: { id: string }[] | null = null,
    box: HTMLElement | null = null,
    drawn = '',
    timers: any[] = [], // any: the ids of setInterval
    seq = 0, // a page that was asked for later wins
    fresh = false; // a new page starts at its top
  const out = { subject: 'overall', csv: 'matrix', mono: false, cards: 'blank', group: '' };
  const said = { text: '', bad: false };

  const app = (): any => (typeof api !== 'undefined' ? api : null); // any: the calls of the preload script; which ones are there is looked at before use
  const hall = () => (typeof HallControl !== 'undefined' && HallControl.active() ? HallControl.session() : null);
  const shown = () => !!box && box.isConnected;
  const csvStyle = (): 'comma' | 'semicolon' => {
    let kept: string | null = null;
    try {
      kept = localStorage.getItem(STYLE_KEY);
    } catch {
      /* the storage of the page is off */
    }
    // (a computer that writes 1,5 has a spreadsheet that wants semicolons)
    return kept === 'comma' || kept === 'semicolon' ? kept : (1.5).toLocaleString().includes(',') ? 'semicolon' : 'comma';
  };

  // ---- opening ----
  /** what other pages call: Results of a stored rally (eventId), of the hall that is open, or without either the list of rallies */
  function open(o: { eventId?: string | null; page?: Page; stage?: number } = {}) {
    wanted = o.page === 'rallies' ? null : (o.eventId ?? null);
    page = o.page || 'standings';
    if (o.stage) view.stage = o.stage;
    if (!hall() && !wanted) page = 'rallies';
    view = { ...view, find: '', only: '' };
    fresh = true;
    say('');
    state.tab = 'results';
    return render();
  }
  function drop() {
    if (session && own) void session.stop(); // (its last save is waited for; it never writes a checkpoint)
    session = null;
    own = false;
  }
  // makes sure the right session is there; false: there is nothing to show but the list
  async function ready(): Promise<boolean> {
    const h = hall(),
      id = wanted;
    if (h && (!id || h.hall.event().id === id)) {
      if (session !== h) {
        drop();
        session = h;
        readOnly = '';
      }
    } else if (!id) {
      drop();
      return false;
    } else if (!session || !own || session.hall.event().id !== id) {
      drop();
      const store = HallControl.store(),
        s = await ResultsBook.openSession(id, store);
      if (!s || wanted !== id) return false;
      session = s;
      own = true;
      const c = await store.loadCheckpoint(id).catch(() => null);
      readOnly =
        c && c.eventId === id && c.snapshot.event.state !== 'final'
          ? 'This rally was still open when the app stopped. Resume it or close it on Home before you change or publish anything.'
          : '';
    }
    await around();
    return true;
  }
  // what stands beside the event: its championship, and the records it set
  async function around() {
    const e = session!.hall.event();
    plugins = await RulebookPlugin.load();
    try {
      if (e.championship && champ?.id !== e.id) champ = { id: e.id, value: await champOf(e) };
      const x = app()?.rallyMatrixInput && HallControl.store().kind === 'app' ? await app().rallyMatrixInput(e.id) : null;
      records = x ? x.records.filter((r: SF.RallyRecordRow) => r.eventId === e.id && r.current) : [];
    } catch (err) {
      console.error('Results could not read the championship or the records:', err);
    }
  }
  function book(): Book {
    const s = session!;
    return ResultsBook.make({ sc: s.scene(), audit: s.hall.audit(), runs: s.hall.runs(), wall: s.clock.wall(), championship: champ && champ.id === s.hall.event().id ? champ.value : null, newRecords: records, plugins }); // prettier-ignore
  }

  // ---- the page (app.ts render, tab 'results') ----
  async function renderPage(el: HTMLElement) {
    const mine = ++seq;
    stop();
    document.body.classList.add('rq-on');
    const there = await ready();
    if (mine !== seq || state.tab !== 'results') return;
    if (!there) page = 'rallies';
    box = document.createElement('div');
    box.className = 'rh rq';
    box.innerHTML = '<nav class="rq-rail" data-at="rail" aria-label="Results"></nav><main class="rq-main" data-at="main"></main>';
    box.addEventListener('click', click);
    box.addEventListener('input', input);
    box.addEventListener('keydown', (ev: KeyboardEvent) => {
      const t = ev.target as HTMLElement;
      if ((ev.key === 'Enter' || ev.key === ' ') && t.matches('[role="button"][data-run]')) {
        ev.preventDefault();
        t.click();
      }
    });
    el.replaceChildren(box);
    drawn = '';
    await draw();
    if (mine !== seq) return;
    if (session) {
      timers = [setInterval(look, LOOK_MS), setInterval(clocks, CLOCK_MS)];
      clocks();
    }
  }
  const at = (n: string) => box!.querySelector(`[data-at="${n}"]`) as HTMLElement;
  // draws again what changed; the search field and the button that had the focus keep it
  async function draw() {
    if (!shown()) return;
    const mine = seq,
      e = session?.hall.event(),
      h = hall();
    if (session && !e!.stages.some(s => s.stage === view.stage)) view.stage = e!.stages[0].stage;
    T.patch(at('rail'), `<h2>${h && !own ? 'Hall Control' : 'Results'}</h2><div class="rq-rl">Rallies</div>${h ? `<button type="button" data-do="stages">${T.ico('flag')}The stages</button>` : ''}<button type="button" data-page="rallies"${page === 'rallies' ? ' aria-current="page"' : ''}>${T.ico('stairs')}All rallies</button>${session ? `<div class="rq-rl">${esc(e!.name)}</div>${PAGES.map(([id, t, icon]) => `<button type="button" data-page="${id}"${page === id ? ' aria-current="page"' : ''}>${T.ico(icon)}${t}</button>`).join('')}` : ''}`); // prettier-ignore
    let html = '';
    if (page === 'rallies') html = await rallies();
    else if (session) {
      const b = book();
      html =
        page === 'matrix' ? P.matrix(b, view) : page === 'stage' ? P.stage(b, view, casts()) : page === 'awards' ? P.awards(b) : page === 'check' ? P.check(b, { readOnly, unsaved: session.unsaved() }) : page === 'championship' ? P.championship(b, view) : page === 'export' ? exports(b) : P.standings(b, view); // prettier-ignore
      drawn = stateKey();
    }
    if (mine !== seq || !shown()) return;
    const main = at('main'),
      had = document.activeElement as HTMLElement | null,
      name = had && main.contains(had) ? [...had.attributes].find(a => a.name.startsWith('data-')) : null,
      caret = had instanceof HTMLInputElement ? had.selectionStart : null;
    if (T.patch(main, html)) {
      if (page === 'export') pictures();
      if (name) {
        const back = [...main.querySelectorAll(`[${name.name}]`)].find(x => x.getAttribute(name.name) === name.value) as HTMLElement | undefined; // prettier-ignore
        back?.focus({ preventScroll: true });
        if (back instanceof HTMLInputElement && caret !== null) back.setSelectionRange(caret, caret);
      }
    }
    if (fresh) (window.scrollTo(0, 0), (fresh = false));
    clocks();
  }
  // (the final check also changes with the clock: the protest time)
  const stateKey = () => (session ? `${session.version()}|${session.hall.event().state}|${page === 'check' ? Math.floor(session.clock.wall() / 5000) : ''}${page === 'stage' ? '|' + JSON.stringify(casts()) : ''}` : ''); // prettier-ignore
  function look() {
    if (!shown()) return stop();
    // (Hall Control was closed: its rally is read from the storage now)
    if (session && !own && hall() !== session) {
      wanted = session.hall.event().id;
      return void render();
    }
    if (stateKey() !== drawn) void draw();
  }
  function clocks() {
    const live = session && shown() ? ([...box!.querySelectorAll('[data-live]')] as HTMLElement[]) : [];
    if (!live.length) return;
    const now = session!.clock.nowUs(),
      v = HallBar.liveValues(session!.scene(), now);
    for (const el of live) T.text(el, v[el.dataset.live!] ?? '');
  }
  function stop() {
    timers.forEach(clearInterval);
    timers = [];
  }
  // another page is shown
  function hide() {
    if (!box && !own) return;
    seq++;
    stop();
    document.body.classList.remove('rq-on');
    box = null;
    champ = null; // (its rounds or its rulebook can be changed on another page: it is read again when this one is opened)
    drop();
  }

  // ---- all rallies ----
  async function rallies(): Promise<string> {
    let rows: { id: string; name: string; date: string; state: SF.RallyEventState; runs: number; cars: string; leader: string; simulated: boolean }[] = [], // prettier-ignore
      problem = '';
    try {
      if (HallControl.store().kind === 'app')
        rows = ((await app().rallyEvents({ context: 'event' })) as SF.RallyEventRow[]).map(r => ({ id: r.eventId, name: r.name, date: r.date, state: r.state, runs: r.summary?.runsDone || 0, cars: r.summary ? `${T.plural(r.summary.cars, 'car')} · ${T.plural(r.summary.stages, 'stage')}` : '', leader: r.summary?.leader ? `${r.summary.leader.no} ${r.summary.leader.driverName} · ${RallyUnits.fmtTotal(r.summary.leader.totalUs)}` : '', simulated: r.simulated })); // prettier-ignore
      else rows = (await HallControl.store().events()).map(r => ({ id: r.eventId, name: r.name, date: r.date, state: r.state, runs: r.runsDone, cars: '', leader: '', simulated: false })); // prettier-ignore
    } catch (e) {
      problem = (e as Error).message;
    }
    const h = hall()?.hall.event().id;
    const list = rows.length
      ? `<div class="rq-box"><div class="rq-scroll"><table class="rq-t"><thead><tr><th>Date</th><th>Rally</th><th class="rq-n">Runs</th><th>First</th><th>Result</th><th></th></tr></thead><tbody>${rows.map(r => `<tr class="rq-row"><td>${esc(T.day(r.date, true))}</td><td><b>${esc(r.name)}</b>${r.simulated ? ' <span class="rq-tag">virtual hall</span>' : ''}<small class="rq-hint" style="display:block">${esc(r.cars)}</small></td><td class="rq-n">${r.runs}</td><td>${esc(r.leader) || '–'}</td><td>${r.state === 'final' ? '<span class="rq-stamp rq-final">Final</span>' : r.id === h ? '<span class="rq-stamp">Running now</span>' : '<span class="rq-stamp">Provisional</span>'}</td><td class="rq-n"><button type="button" class="btn sm" data-event="${esc(r.id)}">Open the results</button></td></tr>`).join('')}</tbody></table></div></div>` // prettier-ignore
      : `<div class="rq-box">${P.empty('flag', problem ? 'The rallies could not be read' : 'No rally has been run yet', problem || 'Every rally you run in Hall Control is kept here with its results.')}</div>`;
    return `<div class="rq-head"><h1>All rallies</h1><button type="button" class="ru-help" data-hlp-open="results" aria-label="Help: All rallies" title="Help">?</button><span class="rq-sub">${T.plural(rows.length, 'rally', 'rallies')} stored</span></div>${list}`;
  }

  // ---- export ----
  const pick = (name: string, list: [string, string][], on: string, label: string) =>
    `<select data-pick="${name}" aria-label="${esc(label)}">${list.map(([id, t]) => `<option value="${esc(id)}"${id === on ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`; // prettier-ignore
  function csvText(b: Book): string {
    return Sh.csv(out.csv === 'runs' ? Sh.runRows(b) : out.csv === 'champ' ? Sh.champRows(b) : Sh.matrixRows(b), csvStyle());
  }
  function exports(b: Book): string {
    const lines = csvText(b).replace(/^\ufeff/, '').trimEnd().split('\r\n'), // prettier-ignore
      subjects: [string, string][] = [['overall', 'Overall'], ...b.event.classes.map((c): [string, string] => ['class:' + c.id, esc(c.name)]), ['stages', 'Stage winners'], ...(b.champ()?.tables.slice(0, 1) || []).map((t): [string, string] => ['champ:' + t.id, 'Championship'])], // prettier-ignore
      cars = b.sc.standings.rows.map((r): [string, string] => ['car:' + r.entryId, `${r.no} ${b.name(r.entryId)}`]),
      groups: [string, string][] = [['', 'All groups'], ...b.event.groups.map((g): [string, string] => [g.id, 'Group ' + g.id])],
      style = csvStyle();
    const kinds: [string, string][] = [['blank', 'Blank, a card per car'], ['sheets', 'Blank, a sheet per group and stage'], ['nameless', 'Blank, without a name'], ['filled', 'With the times so far']]; // prettier-ignore
    return `${P.head(b, 'Export')}<p class="rq-hint rq-said${said.bad ? ' rq-red' : ''}" role="status">${esc(said.text) || `Every export says ${b.isFinal ? 'Final' : 'Provisional'} and carries the name of the event.`}</p><div class="rq-ex"><div><div class="rq-a4" data-shadow="report" role="img" aria-label="Page one of the rally report"></div><div class="rq-btns rq-mid"><button type="button" class="btn primary" data-do="pdf">${T.ico('pdf')}Save the PDF report</button>${P.seg('mono', [['', 'Colour'], ['1', 'Monochrome']], out.mono ? '1' : '', 'Ink')}</div><p class="rq-hint rq-center">Page one. After it: the class results, the stage matrix, a page per stage, side awards and championship, the final check with the audit trail, and a time card per driver.</p></div>
<div class="rq-stack"><div class="rq-box"><header><b>CSV</b><small>For a spreadsheet or the club website</small><span class="rq-r"><button type="button" class="btn sm" data-do="csv">${T.ico('down')}Save CSV</button></span></header><div class="rq-pad"><div class="rq-btns">${P.seg('csv', [['matrix', 'Stage matrix'], ['runs', 'Every run'], ...(b.champ() ? [['champ', 'Championship'] as [string, string]] : [])], out.csv, 'What to save')}${P.seg('style', [['comma', 'Point: 41.86'], ['semicolon', 'Comma: 41,86']], style, 'How your spreadsheet writes numbers')}</div><pre class="rq-pre" tabindex="0">${esc(lines.slice(0, 8).join('\n'))}${lines.length > 8 ? `\n…  (${T.plural(lines.length - 1, 'row')})` : ''}</pre></div></div>
<div class="rq-box"><header><b>Web page</b><small>One file with every table, for the club website or to send on. It opens in any browser; nothing is uploaded.</small><span class="rq-r"><button type="button" class="btn sm" data-do="web">${T.ico('down')}Save web page</button></span></header></div>
<div class="rq-box"><header><b>Forum and social</b><small>An image sized for posting, and a plain-text table</small></header><div class="rq-share"><div class="rq-card" data-shadow="card" role="img" aria-label="The picture to share"></div><div class="rq-stack">${P.seg('subject', subjects, out.subject, 'What to share')}<label class="rq-inline">Time card of ${pick('subject', [['', 'choose a car'], ...cars], out.subject.startsWith('car:') ? out.subject : '', 'Time card of a car')}</label><pre class="rq-pre" tabindex="0">${esc(Sh.text(b, out.subject))}</pre><div class="rq-btns"><button type="button" class="btn sm" data-do="png">${T.ico('screen')}Save image (1080 × 1350)</button><button type="button" class="btn sm" data-do="bb">${T.ico('say')}Copy as forum table</button><button type="button" class="btn sm ghost" data-do="text">${T.ico('text')}Copy as plain text</button></div></div></div></div>
<div class="rq-box"><header><b>Time cards</b><small>Paper for the marshals, and a card for every driver to take home</small></header><div class="rq-pad rq-btns">${pick('cards', kinds, out.cards, 'Which cards')}${b.event.groups.length && out.cards !== 'nameless' ? pick('group', groups, out.group, 'Which group') : ''}<button type="button" class="btn sm" data-do="cards">${T.ico('pdf')}Save as PDF to print</button></div><footer>Times from paper are typed in Hall Control: Tools › Paper time cards. They are marked (M).</footer></div></div></div>`; // prettier-ignore
  }
  // page one of the report and the picture, as they will be saved: drawn from the same HTML in a shadow root, at the size of the page
  function pictures() {
    const b = book();
    for (const [name, css, html, width] of [
      [
        'report',
        R.CSS + `.pg{box-sizing:border-box;width:${A4_PX}px;min-height:${(A4_PX * 297) / 210}px;padding:45px}`,
        `<div class="pg${out.mono ? ' mono' : ''}">${R.first(b)}</div>`,
        A4_PX
      ],
      ['card', Sh.CARD_CSS, Sh.card(b, out.subject), 1080]
    ] as [string, string, string, number][]) {
      // prettier-ignore
      const el = box!.querySelector(`[data-shadow="${name}"]`) as HTMLElement | null;
      if (!el) continue;
      const shadow = el.shadowRoot || el.attachShadow({ mode: 'open' });
      shadow.innerHTML = `<style>${css}</style><div style="transform-origin:0 0;width:${width}px" data-fit>${html}</div>`;
      const fit = () => ((shadow.querySelector('[data-fit]') as HTMLElement).style.transform = `scale(${el.clientWidth / width})`);
      fit();
      new ResizeObserver(fit).observe(el);
    }
  }
  function say(text: string, bad = false) {
    said.text = text;
    said.bad = bad;
  }
  // one export: what it did is said on the page (or in a window on another page)
  async function save(what: string, job: () => Promise<{ saved: boolean; path?: string } | undefined>) {
    say(`${what} is being made…`);
    if (page === 'export') await draw();
    try {
      const r = await job();
      if (r?.saved) say(`${what} saved: ${r.path}`);
      else say('');
    } catch (e) {
      say(`${what} could not be made: ${(e as Error).message}`, true);
    }
    if (page === 'export') await draw();
    else if (said.text) await Dialog.alert(said.text);
  }
  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text);
      say(`${what} copied: paste it where you want it.`);
    } catch (e) {
      say('It could not be copied: ' + (e as Error).message, true);
    }
    await draw();
  }

  // ---- windows ----
  // asks for a reason (needed); null: cancelled
  function askReason(o: { title: string; text: string; ok: string; label?: string }): Promise<string | null> {
    return new Promise(done => {
      const d = document.createElement('dialog');
      d.className = 'rh rh-dlg rh-pad rq-ask';
      d.innerHTML = `<form method="dialog"><div class="rh-pad-h"><b>${esc(o.title)}</b></div><div class="rh-pad-b"><p>${esc(o.text)}</p><label>${esc(o.label || 'Reason')}<textarea class="rh-reason" maxlength="300" required></textarea></label></div><p class="rh-err" role="alert"></p><div class="rh-pad-f"><button type="button" class="btn" data-no>Cancel</button><button type="submit" class="btn primary">${esc(o.ok)}</button></div></form>`; // prettier-ignore
      let answer: string | null = null;
      const field = d.querySelector('textarea') as HTMLTextAreaElement;
      d.querySelector('form')!.addEventListener('submit', (ev: Event) => {
        answer = field.value.trim() || null;
        if (answer) return;
        ev.preventDefault();
        d.querySelector('.rh-err')!.textContent = 'Write it down first: it goes into the audit trail.';
        field.focus();
      });
      // (the empty field is told in our own words)
      (d.querySelector('form') as HTMLFormElement).noValidate = true;
      d.querySelector('[data-no]')!.addEventListener('click', () => d.close());
      d.addEventListener('close', () => {
        d.remove();
        done(answer);
      });
      document.body.appendChild(d);
      d.showModal();
      field.focus();
    });
  }
  const locked = () => (readOnly ? (void Dialog.alert(readOnly), true) : false);
  // one change of the event: said when it is refused, and when it could not be saved
  async function change(o: SF.RallyDeskOutput): Promise<boolean> {
    if (o.error) {
      await Dialog.alert(o.error);
      return false;
    }
    const s = session!;
    await s.saved();
    await draw();
    if (s.unsaved()) {
      await Dialog.alert(`It could not be saved: ${s.notSaved()}\n\nTry again on the final check page.`);
      return false;
    }
    return true;
  }
  async function publish() {
    if (!session || locked()) return;
    const b = book(),
      rows = b.sc.standings.rows.filter(r => r.pos !== null && !r.block),
      second = rows[1],
      win = rows[0] ? (second && second.pos! > 1 ? `${b.name(rows[0].entryId)} wins by ${b.gap(second.gapUs).replace('+', '')}.` : second ? `${b.name(rows[0].entryId)} and ${b.name(second.entryId)} share the win.` : `${b.name(rows[0].entryId)} wins.`) : ''; // prettier-ignore
    const ok = await Dialog.confirm(`${b.event.name} becomes final. ${win}\n\nThe event is locked${b.roundNo !== null && !(b.imaginary && !b.champ()) ? ` and round ${b.roundNo} counts for the championship` : ''}. ${b.roundNo !== null && b.imaginary && !b.champ() ? `Imaginary cars drove in it, so round ${b.roundNo} does not count for the championship. ` : ''}You can unlock it later; that is logged.`, { title: 'Publish the results as final?', ok: 'Publish as final', cancel: 'Cancel' }); // prettier-ignore
    if (!ok || !session) return;
    if (await change(session.take(session.hall.publish(session.ctx())))) {
      await around();
      await draw();
    }
  }
  async function unlock() {
    if (!session || locked()) return;
    const reason = await askReason({ title: 'Unlock the results?', text: 'They become provisional again and times can be changed. The unlocking and its reason go into the audit trail. Publish again when you are done.', ok: 'Unlock' }); // prettier-ignore
    if (reason && session) await change(session.take(session.hall.unlock(reason, session.ctx())));
  }
  // a protest keeps the result from being published until the Director has settled it
  async function protest(id?: string) {
    if (!session || locked()) return;
    const old = session.hall.event().protests.find(p => p.id === id),
      reason = await askReason(old ? { title: 'Settle this protest?', text: old.text, ok: 'It is settled', label: 'What was decided' } : { title: 'Note a protest', text: 'The results cannot be published until it is settled.', ok: 'Note it', label: 'Who protests, and about what' }); // prettier-ignore
    if (!reason || !session) return;
    const c = session.ctx();
    await change(
      session.take(
        session.hall.change(e => {
          if (e.state === 'final') return { error: 'The result is final. Unlock it first.' };
          const protests = old ? e.protests.map(p => (p.id === id ? { ...p, open: false } : p)) : [...e.protests, { id: `p${e.protests.length + 1}-${c.wall}`, text: reason, open: true }]; // prettier-ignore
          return { event: { ...e, protests }, audit: { wall: c.wall, by: c.by, action: old ? 'protestSettled' : 'protest', before: old ? { text: old.text } : null, after: old ? { settled: true } : { text: reason }, reason } }; // prettier-ignore
        }, c)
      )
    );
  }
  // a penalty that still waits for a next run: on the last run of the car, or dropped, both with a reason
  async function pending(id: string, apply: boolean) {
    if (!session || locked()) return;
    const [entryId, penalty] = id.split('|'),
      e = session.hall.event().entries.find(x => x.entryId === entryId),
      p = e?.pending?.find(x => x.id === penalty);
    if (!e || !p) return;
    const reason = await askReason({ title: apply ? 'Put it on the last run?' : 'Drop this penalty?', text: `Car ${e.no}: ${p.label}, +${p.sec} s. ${apply ? 'It is added to the last run of the car that has a time.' : 'The car does not get it.'} The reason goes into the audit trail.`, ok: apply ? 'Put it on' : 'Drop it' }); // prettier-ignore
    if (reason && session) await change(session.take(session.hall.settlePending(entryId, penalty, { apply, reason }, session.ctx())));
  }
  // the points of a rule plugin: off, or on again, with a reason
  async function points(id: string, off: boolean) {
    if (!session || locked()) return;
    const x = book().champ()?.round.scores.flatMap(s => s.rules || []).find(y => y.id === id); // prettier-ignore
    if (!x) return;
    const reason = await askReason({ title: off ? 'Take these points off?' : 'Let these points count?', text: `${x.label}: ${x.pts > 0 ? '+' : ''}${x.pts}. The reason goes into the audit trail.`, ok: off ? 'Take them off' : 'Let them count' }); // prettier-ignore
    if (!reason || !session) return;
    const c = session.ctx();
    if (await change(session.take(session.hall.change(e => RallyRuling.waive(e, id, off, `${x.label} ${x.pts > 0 ? '+' : ''}${x.pts}`, { by: c.by, wall: c.wall }, reason), c)))) await draw(); // prettier-ignore
  }
  // points of the Director for a car of this round (they can be taken off again below the table)
  async function givePoints() {
    if (!session || locked()) return;
    const steps = AdjustPad.valuesOf(state.settings || {}, 'champ'),
      cars = [...session.hall.event().entries].sort((a, b) => a.no - b.no);
    const got = await new Promise<{ entryId: string; pts: number; reason: string } | null>(done => {
      const d = document.createElement('dialog');
      d.className = 'rh rh-dlg rh-pad rq-ask';
      d.innerHTML = `<form method="dialog"><div class="rh-pad-h"><b>Championship points</b></div><div class="rh-pad-b"><p>On top of the points of the place, for the driver of this car. The reason goes into the audit trail.</p><label>Car<select name="car">${cars.map(e => `<option value="${esc(e.entryId)}">${e.no} · ${esc(e.driverName || '')}</option>`).join('')}</select></label><label>Points<input name="pts" autocomplete="off" placeholder="2, or −2 to take them away"></label><div>${[...steps.map(n => -n).reverse(), ...steps].map(n => `<button type="button" class="btn sm" data-pts="${n}">${n < 0 ? '−' : '+'}${Math.abs(n)}</button>`).join(' ')}</div><label>Reason<textarea class="rh-reason" name="reason" maxlength="300"></textarea></label><p class="rh-err" role="alert"></p></div><div class="rh-pad-f"><button type="button" class="btn" data-no>Cancel</button><button type="submit" class="btn primary">Give the points</button></div></form>`; // prettier-ignore
      let answer: { entryId: string; pts: number; reason: string } | null = null;
      const form = d.querySelector('form') as HTMLFormElement,
        field = (n: string) => form.elements.namedItem(n) as HTMLInputElement;
      form.addEventListener('submit', (ev: Event) => {
        const pts = RallyRuling.readPoints(field('pts').value),
          reason = field('reason').value.trim();
        if (pts !== null && reason) return void (answer = { entryId: field('car').value, pts, reason });
        ev.preventDefault();
        d.querySelector('.rh-err')!.textContent = pts === null ? 'Type the points as a number that is not 0: 2 or −2.' : 'Write the reason down first: it goes into the audit trail.'; // prettier-ignore
        field(pts === null ? 'pts' : 'reason').focus();
      });
      form.addEventListener('input', () => (d.querySelector('.rh-err')!.textContent = ''));
      d.addEventListener('click', (ev: MouseEvent) => {
        const b = (ev.target as HTMLElement).closest('[data-pts]') as HTMLElement | null;
        if (b) field('pts').value = b.dataset.pts!;
      });
      d.querySelector('[data-no]')!.addEventListener('click', () => d.close());
      d.addEventListener('close', () => {
        d.remove();
        done(answer);
      });
      document.body.appendChild(d);
      d.showModal();
      field('pts').focus();
    });
    if (!got || !session) return;
    const c = session.ctx();
    await change(
      session.take(session.hall.change(e => RallyRuling.give(e, got.entryId, got.pts, { by: c.by, wall: c.wall }, got.reason), c))
    );
  }
  async function audit(all = false): Promise<void> {
    if (!session) return;
    const s = session,
      list = s.hall.audit(),
      last = AuditTrail.lines(list).find(a => a.correctionId && !a.undoneBy && a.action !== 'undo'),
      may = last && s.hall.event().state !== 'final' && !readOnly,
      foot = `${may ? `<button type="button" class="btn sm ghost" data-undo>${T.ico('undo')}Undo last</button>` : ''}<button type="button" class="btn sm ghost" data-print>${T.ico('pdf')}Print</button><button type="button" class="btn sm ghost" data-all>${all ? 'Only the changes' : 'Everything'}</button>`; // prettier-ignore
    await HallPads.show(
      'Audit trail',
      `Every change · who, when, why · ${s.hall.event().name}`,
      AuditTrail.table(list, s.scene(), all),
      foot,
      (b, d) => {
        // prettier-ignore
        if ('all' in b.dataset) (d.close(), void audit(!all));
      else if ('print' in b.dataset) void save('The audit trail', () => app().exportPdf(AuditTrail.paper(list, s.scene()), book().fileName('audit trail') + '.pdf')); // prettier-ignore
      else if ('undo' in b.dataset) (d.close(), void undo(last!));
      }
    );
  }
  async function undo(a: SF.RallyAuditEntry) {
    const ok = await Dialog.confirm(`${AuditTrail.words(a, session!.scene())}${AuditTrail.stagesBack(session!.hall.undoStages(a.id))}\n\nThe change stays in the audit trail, marked as undone.`, { title: 'Undo the last change?', ok: 'Undo it', cancel: 'Keep it' }); // prettier-ignore
    if (ok && session && (await change(session.take(session.hall.undo(a.id, session.ctx()))))) await audit();
  }
  // a run: with effects of the game systems first what they did, else (or after it) the run review of Hall Control
  function run(runId: string, straight = false) {
    if (!session) return;
    const cut = runId.lastIndexOf('@'),
      entryId = runId.slice(0, cut),
      stage = Number(runId.slice(cut + 1)),
      b = book(),
      e = b.entry(entryId);
    if (!straight && b.resultOf(entryId, stage)?.effects?.length) {
      const foot = `<button type="button" class="btn sm" data-recalc>Recalculate the event…</button><button type="button" class="btn sm ghost" data-edit>Correct this run…</button>`;
      return void HallPads.show(
        `Run detail · car ${e?.no} · ${b.stageOf(stage).name}`,
        `Stage ${stage} · ${b.event.name} · ${b.isFinal ? 'final' : 'provisional'}`,
        P.effects(b, entryId, stage),
        foot,
        (x, d) => {
          // prettier-ignore
          d.close();
          if ('edit' in x.dataset) run(runId, true);
          else if ('recalc' in x.dataset) void recalculate();
        }
      );
    }
    if (!locked()) RunReview.open(session, runId, { onAudit: () => void audit() });
  }
  // works every effect out again from the measured times, the notes, the service cards and the seed
  async function recalculate() {
    if (!session || locked()) return;
    const s = session,
      r = s.hall.recalculate({}, s.ctx(), true);
    if (r.error) return void Dialog.alert(r.error);
    if (!r.changes.length) return void Dialog.alert('Nothing changes: every result already follows from the measured times and the rules of this rally.', { title: 'Recalculated' }); // prettier-ignore
    const b = book(),
      moved = r.places.slice(0, 6).map(m => `Car ${b.entry(m.entryId)?.no}: ${m.before || '–'} → ${m.after || '–'}`).join('\n'); // prettier-ignore
    if (await Dialog.confirm(`${T.plural(r.changes.length, 'run')} would change.\n\n${moved || 'The places stay as they are.'}`, { title: 'Recalculate the event?', ok: 'Recalculate', cancel: 'Leave it' })) await change(s.take(s.hall.recalculate({}, s.ctx()))); // prettier-ignore
  }

  // ---- on a live screen ----
  let castOn = '';
  /** the live screens of the rally that is open (null: these are the results of another one, which no screen can show) */
  function casts() {
    if (own || typeof LiveHost === 'undefined' || !session || LiveHost.set().eventId !== session.hall.event().id) return null;
    const all = LiveHost.set().screens,
      on = all.filter(s => s.on);
    return {
      chosen: castOn,
      screens: (on.length ? on : all).map(s => ({ id: s.id, name: `Screen ${s.no}`, stage: s.pin?.stage ?? null }))
    };
  }
  async function cast(id: string, on: boolean) {
    const stage = view.stage;
    castOn = id;
    const done = LiveHost.change(x => {
      const s = x.screens.find(y => y.id === id);
      if (s) Object.assign(s, on ? { pin: { layout: 'stage-board', stage }, on: true } : { pin: null });
    });
    await draw();
    await done;
  }

  // ---- clicks ----
  function input(ev: Event) {
    const el = ev.target as HTMLInputElement | HTMLSelectElement;
    if ('find' in el.dataset) view.find = el.value;
    else if (el.dataset.pick === 'subject') out.subject = el.value || 'overall';
    else if (el.dataset.pick === 'cards') out.cards = el.value;
    else if (el.dataset.pick === 'group') out.group = el.value;
    else if (el.dataset.pick === 'cast') castOn = el.value;
    else return;
    void draw();
  }
  function click(ev: MouseEvent) {
    const el = (ev.target as HTMLElement).closest('button,[data-run],[data-car]') as HTMLElement | null;
    if (!el || (el as HTMLButtonElement).disabled) return;
    const v = el.dataset,
      set = (more: Partial<View>) => {
        view = { ...view, ...more };
        void draw();
      },
      go = (p: Page) => {
        page = p;
        fresh = true;
        say('');
        void draw();
      };
    if (v.cast) return void cast(v.cast, !!v.on);
    if (v.page) return go(v.page as Page);
    if (v.event) return void open({ eventId: v.event });
    if (v.stagePage) return ((view = { ...view, stage: Number(v.stagePage) }), go('stage'));
    if (v.by) return set({ by: v.by as View['by'] });
    if (v.only !== undefined) return set({ only: v.only });
    if (v.cell) return set({ cell: v.cell as View['cell'] });
    if (v.stage) return set({ stage: Number(v.stage) });
    if (v.champ) return set({ champ: v.champ });
    if (v.mono !== undefined || v.csv || v.style || v.subject) {
      if (v.mono !== undefined) out.mono = !!v.mono;
      if (v.csv) out.csv = v.csv;
      if (v.subject) out.subject = v.subject;
      if (v.style)
        try {
          localStorage.setItem(STYLE_KEY, v.style);
        } catch {
          /* it is asked again next time */
        }
      return void redraw();
    }
    if (v.protest) return void protest(v.protest);
    if (v.points) return void points(v.points, v.how === 'off');
    if (v.pending) return void pending(v.pending, v.how === 'apply');
    if (v.run) return run(v.run);
    if (v.car) {
      const last = session!.hall.results().filter(r => r.entryId === v.car && r.status !== null).sort((a, b) => (b.wall ?? 0) - (a.wall ?? 0))[0]; // prettier-ignore
      return void (last && run(last.runId));
    }
    switch (v.do) {
      case 'screens':
        state.tab = 'live';
        return void render();
      case 'stages':
        state.tab = 'hall';
        return void render();
      case 'publish':
        return void publish();
      case 'unlock':
        return void unlock();
      case 'protest':
        return void protest();
      case 'audit':
        return void audit();
      case 'ties':
        return void document.getElementById('rq-ties')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      case 'retry':
        return void session!.retry().then(draw);
      case 'pdf':
        return void save('The PDF report', () => (b => app().exportPdf(R.report(b, out.mono), b.fileName('results') + '.pdf'))(book()));
      case 'web':
        return void save('The web page', () => (b => app().shareSave(R.web(b), b.fileName('results') + '.html', 'html'))(book()));
      case 'csv':
        return void save('The CSV file', () => (b => app().shareSave(csvText(b), b.fileName({ runs: 'runs', champ: 'championship' }[out.csv] || 'stage matrix') + '.csv', 'csv'))(book())); // prettier-ignore
      case 'give-points':
        return void givePoints();
      case 'champ-csv':
        return void save('The CSV file', () => (b => app().shareSave(Sh.csv(Sh.champRows(b, view.champ), csvStyle()), b.fileName('championship') + '.csv', 'csv'))(book())); // prettier-ignore
      case 'champ-png':
        return void save('The image', () => (b => { const id = 'champ:' + (b.champ()!.tables.find(t => t.id === view.champ) || b.champ()!.tables[0]).id; return app().exportPng(Sh.cardPage(b, id), b.fileName(Sh.subject(b, id).of) + '.png'); })(book())); // prettier-ignore
      case 'png':
        return void save('The image', () => (b => app().exportPng(Sh.cardPage(b, out.subject), b.fileName(Sh.subject(b, out.subject).of) + '.png'))(book())); // prettier-ignore
      case 'cards':
        return void save('The time cards', () => (b => app().exportPdf(R.cards(b, out.cards as 'blank', out.cards === 'nameless' ? '' : out.group, out.mono), b.fileName('time cards') + '.pdf'))(book())); // prettier-ignore
      case 'bb':
        return void copy(Sh.text(book(), out.subject, true), 'The forum table');
      case 'text':
        return void copy(Sh.text(book(), out.subject), 'The table');
    }
  }
  const redraw = async () => {
    await draw();
    if (page === 'export' && shown()) pictures(); // (the ink of the report is not in the text of the page)
  };

  const pub = {
    PAGES, open, render: renderPage, hide,
    /** forgets the stored rally that was opened here, when its last save is done: the database is changed in another way, so it is read again */
    async drop() {
      const s = own ? session : null;
      drop();
      await s?.saved();
    },
    /** the tab that is lit while Results is shown */
    tab: () => (hall() && !own ? 'hall' : 'home'),
    /** where the championship of a rally comes from: it, its rounds before this one, and its settings (the championships page sets this) */
    setChampionship(f: (event: SF.RallyEvent) => Champ | Promise<Champ>) {
      champOf = f;
      champ = null;
    },
    csvStyle,
    session: () => session,
    book: () => (session ? book() : null),
    page: () => page
  }; // prettier-ignore
  root.RallyResults = pub;
  return pub;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallyResults: typeof RallyResultsLib;
