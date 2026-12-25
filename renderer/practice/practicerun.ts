// The practice page (SlotForge Rally): a stage, a car, its setup and a ghost, and run after run. Before a run it shows the ghost and today's runs, during a run
// the clock, both cars on the strip of the stage and the difference at every split, after it the result with a note. The hall behind it is
// practicesession.ts; the pieces of the page (html) are pure. PracticeRun.start({ stageId, driverId, carId, … }) opens it from Home,
// PracticeRun.open() from anywhere else.
const PracticeRunLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const F: typeof PracticeFactsLib = node ? require!('./practicefacts.js') : root.PracticeFacts;
  const T: typeof HallTextLib = node ? require!('../hall/halltext.js') : root.HallText;
  const K: typeof SetupKitLib = node ? require!('../setup/setupkit.js') : root.SetupKit;
  const St: typeof RallyStageLib = node ? require!('../rally/stage.js') : root.RallyStage;
  const Rec: typeof RallyRecordsLib = node ? require!('../rallyrecords.js') : root.RallyRecords;
  const P: typeof MyPagesLib = node ? require!('./mypages.js') : root.MyPages;
  type R = Record<string, any>; // any: a record of the database, read by its fields
  type Row = SF.PracticeRow;
  type Ghost = SF.PracticeGhost & { load?: () => Promise<SF.PracticePoint[]> };
  const { esc, ico, live } = T;
  const ordinal = (n: number) => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
  const TONE = (us: number | null) => (us === null ? '' : us < 0 ? ' rh-good' : us > 0 ? ' rh-bad' : '');

  // ---- what the page is drawn from ----
  interface Look {
    stages: SF.PracticeStage[];
    stage: SF.PracticeStage;
    cars: R[];
    car: R;
    cls: R | null;
    driver: R;
    drivers: R[];
    setup: string;
    ghosts: Ghost[];
    ghost: Ghost | null;
    /** the personal best and the stage record beside the splits (as they were before this run) */
    pb: Ghost | null;
    record: Ghost | null;
    spots: SF.PracticeSpot[];
    best: (number | null)[];
    /** every run of this driver, car and stage as it is now, and the ones of today */
    mine: Row[];
    today: Row[];
    phase: SF.PracticePhase;
    lights: { of: number; reds: number; green: boolean };
    points: SF.PracticePoint[];
    /** the run that has just finished; null: a new one is next */
    done: SF.PracticeDone | null;
    doneRow: Row | null;
    /** its place among the times of this driver in the class of the car */
    place: string;
    source: SF.HallSource | null;
    byHand: boolean;
    conditions: boolean;
    say: boolean;
    virtual: boolean;
    warmup: number;
    runs: number;
    left: number;
    gapSec: number;
    /** what is in the way ('' when nothing is) */
    stop: string;
    toHall: boolean;
    said: string;
    how: SF.RallyShow;
  }
  const time = (us: number | null | undefined, v: Look) => (us === null || us === undefined ? '–.––' : T.time(us, v.how));
  const gap = (us: number | null, v: Look) => (us === null ? '' : us === 0 ? '±0.00' : T.gap(us, v.how));
  const isPb = (v: Look) => !!v.done && v.done.status === 'ok' && !v.done.jump && v.done.us !== null && (!v.pb || v.done.us < v.pb.us) && !v.done.sim && v.doneRow?.status !== 'EXC'; // prettier-ignore
  const number = (car: R) =>
    typeof Garage !== 'undefined' ? Garage.numberOf(car as Partial<SF.Slotcar>, Rec.carName(car)) : String(car.number || '');

  // ---- the pieces ----
  const PHASE: Record<SF.PracticePhase, [string, string]> = {
    ready: ['call', 'Ready'],
    gap: ['call', 'Next run soon'],
    warmup: ['prac', 'Warm-up laps'],
    armed: ['ready', 'Armed'],
    countdown: ['count', 'Start lights'],
    jump: ['jump', 'Jump start'],
    running: ['run', 'Running']
  };
  function head(v: Look): string {
    const s = v.stage,
      busy = !['ready', 'gap'].includes(v.phase),
      over = v.done && !busy,
      [tone, word] = over ? (isPb(v) ? ['pb', 'New personal best'] : v.done!.status === 'ok' ? ['fin', 'Finished'] : v.done!.status === 'MT' ? ['max', 'Max time'] : ['dnf', 'Stopped']) : PHASE[v.phase], // prettier-ignore
      who = [Rec.carName(v.car), v.setup].filter(Boolean).join(' · '),
      sub = busy ? `${who}${v.ghost ? ` · ghost: ${v.ghost.label.replace(/^M/, 'm')} ${time(v.ghost.us, v)}` : ''}` : over ? `${who}${v.doneRow ? ` · run ${v.today.indexOf(v.doneRow) + 1} today` : ''}` : `${T.stageText(v.stage.cfg)}${s.stage.lengthM ? ` · ${St.distanceM(s.stage)} m` : ''} · max time ${s.cfg.run.maxTimeSec} s`; // prettier-ignore
    return `<div class="pr-hd" style="--sc:${T.colourOf(s.stage)}">${T.tile(s.stage, 'lg')}<div><h1>${esc(s.name)}</h1><p>${esc(sub)}</p></div><span class="pr-r"><span class="pr-state rh-rs-${tone}" role="status"><i></i>${esc(word)}</span>${busy ? K.btn('stop', 'Stop', { icon: 'square', title: 'Stops the run (Esc)' }) : ''}</span></div>`;
  }
  function clock(v: Look): string {
    const over = v.done && ['ready', 'gap'].includes(v.phase),
      lamps = `<span class="pr-lamps" role="img" aria-label="${v.lights.green ? 'green' : `${v.lights.reds} of ${v.lights.of} reds`}">${Array.from({ length: v.lights.of }, (_, i) => `<i${i < v.lights.reds && !v.lights.green ? ' class="on"' : ''}></i>`).join('')}<i class="go${v.lights.green ? ' on' : ''}"></i></span>`; // prettier-ignore
    if (over) {
      const d = v.done!,
        pb = isPb(v),
        toPb = d.status === 'ok' && v.pb && d.us !== null ? d.us - v.pb.us : null,
        toRec = d.status === 'ok' && v.record && d.us !== null ? d.us - v.record.us : null;
      return `${lamps}<div class="pr-time"><span class="rh-eye">${v.doneRow ? `Run ${v.today.indexOf(v.doneRow) + 1} today` : d.sim ? 'Virtual hall · not kept' : 'Being saved…'}</span><b class="${pb ? 'rh-best' : d.status === 'ok' ? '' : 'rh-bad'}">${d.status === 'ok' || d.status === 'MT' ? time(d.us, v) : d.status || '–'}</b></div>
        <div class="pr-aside">${toPb !== null ? `<b class="pr-delta${pb ? ' pr-new' : TONE(toPb)}">${gap(toPb, v)} to my PB</b>` : d.status === 'ok' ? `<b class="pr-delta pr-new">${d.sim ? 'A made-up car' : 'First time with this car here'}</b>` : `<b class="pr-delta">${d.status === 'MT' ? 'Over max time: kept, never a PB' : 'Kept in the history, never a PB'}</b>`}<span>${esc([toRec !== null ? `${gap(toRec, v)} to the stage record` : '', v.place].filter(Boolean).join(' · '))}</span>${v.phase === 'gap' ? `<span class="pr-gap">Next run in ${live('gap', 'b')} s · ${T.plural(v.left, 'run')} to go</span>` : ''}</div>`; // prettier-ignore
    }
    if (v.phase === 'running')
      return `${lamps}<div class="pr-time"><span class="rh-eye">Run ${v.today.length + 1} today</span>${live('clock', 'b')}</div><div class="pr-aside">${v.ghost && v.ghost.points.length ? `<span data-live="at"></span>${live('delta', 'b', 'pr-big')}${live('where')}` : `<span>No ghost: just the clock</span>`}</div>`; // prettier-ignore
    const say: Partial<Record<SF.PracticePhase, string>> = { warmup: 'Warm-up laps do not count. Press Space when the car is at the start.', armed: { flying: 'The first crossing starts the clock.', standing: 'Press Space for the start lights.' }[v.stage.cfg.run.startType as string] || 'Press Space to start.', countdown: 'Hold it until the lights go out.', jump: 'The car left too early. Press Space to start again.', gap: `The next run starts by itself. ${T.plural(v.left, 'run')} to go.` }; // prettier-ignore
    return `${lamps}<div class="pr-time"><span class="rh-eye">Run ${v.today.length + 1} today${v.runs > 1 && v.phase === 'ready' ? ` · ${v.runs} back to back` : ''}</span><b class="pr-dim">0.00</b></div><div class="pr-aside">${say[v.phase] ? `<span class="pr-say">${esc(say[v.phase])}</span>` : v.ghost ? `<span>Ghost · ${esc(v.ghost.label.replace(/^My /, ''))}</span><b class="pr-big${v.ghost.kind === 'record' || v.ghost.kind === 'class' ? ' pr-gold' : ' rh-best'}">${time(v.ghost.us, v)}</b>${v.record && v.ghost.kind !== 'record' ? `<span>stage record <b class="pr-gold rh-mono">${time(v.record.us, v)}</b></span>` : ''}` : `<span>${v.record ? `stage record <b class="pr-gold rh-mono">${time(v.record.us, v)}</b>` : 'No time on this stage yet: the first one is a personal best.'}</span>`}</div>`; // prettier-ignore
  }
  const pct = (x: number) => (Math.round(x * 1e4) / 100).toFixed(2) + '%';
  function strip(v: Look): string {
    const running = v.phase === 'running',
      pbAt = (key: string) => v.pb?.points.find(p => p.key === key)?.cumUs ?? null,
      my = (key: string) => v.points.find(p => p.key === key)?.cumUs ?? null,
      many = v.spots.length > 7,
      marks = v.spots.map((s, i) => {
        const us = running ? my(s.key) : null,
          pb = pbAt(s.key);
        // (a loop with many points: only the laps have their words)
        const words = !many || s.key === 'F' || (!s.key.includes('S') && v.spots.length < 17);
        return `<li class="${us !== null ? 'on' : ''}${i === v.spots.length - 1 ? ' end' : ''}" style="left:${pct(s.at)}"><i></i>${words ? `<b>${esc(s.label)}</b><span>${us !== null ? time(us, v) : s.key === 'F' && !running && v.stage.stage.lengthM ? `${St.distanceM(v.stage.stage)} m${pb !== null ? ' · PB ' + time(pb, v) : ''}` : pb !== null ? 'PB ' + time(pb, v) : ''}</span>` : ''}</li>`; // prettier-ignore
      });
    return `<div class="pr-track" style="--sc:${T.colourOf(v.stage.stage)}"><span class="pr-line"></span><span class="pr-way" data-move="way"></span><ol><li class="start on" style="left:0"><i></i><b>Start</b><span>${running ? time(0, v) : '0.0 m'}</span></li>${marks.join('')}</ol>${running && v.ghost?.points.length ? `<span class="pr-ghost" data-move="ghost" title="The ghost: ${esc(v.ghost.label)}">${v.ghost.kind === 'pb' ? 'PB' : ico('ghost', 14) || 'G'}</span>` : ''}<span class="pr-car" data-move="me">${esc(number(v.car) || Rec.driverName(v.driver).slice(0, 1) || '●')}</span></div>`;
  }
  function tiles(v: Look): string {
    const over = !!v.done && ['ready', 'gap'].includes(v.phase),
      pts = over ? v.done!.points : v.phase === 'running' ? v.points : [],
      rows = F.rows(v.spots, pts, { pb: v.pb?.points, record: v.record?.points, best: v.best }),
      ghostUs = (key: string) => v.ghost?.points.find(p => p.key === key)?.cumUs ?? null;
    if (over && v.done!.status !== 'ok' && !pts.length) return '';
    const show = rows.length > 9 ? rows.filter(r => !r.key.includes('S') || r.key === 'F') : rows; // (a loop of many laps with splits: per lap)
    return show
      .map(r => {
        const under = r.us === null
          ? v.phase === 'running' && v.ghost ? (ghostUs(r.key) !== null ? 'ghost ' + time(ghostUs(r.key), v) : '') : [r.pbUs !== null ? 'PB ' + time(r.pbUs, v) : '', r.recordUs !== null ? 'record ' + time(r.recordUs, v) : ''].filter(Boolean).join(' · ') || 'no time yet'
          : over
            ? [r.toPbUs !== null ? `<span class="${TONE(r.toPbUs).trim()}">${gap(r.toPbUs, v)}</span>` : '', r.sectorUs !== null ? `sector ${time(r.sectorUs, v)}${r.bestSector ? ' <b class="rh-best">best</b>' : ''}` : ''].filter(Boolean).join(' · ')
            : [r.toPbUs !== null ? `<span class="${TONE(r.toPbUs).trim()}">${gap(r.toPbUs, v)}</span> to PB` : '', r.toRecordUs !== null ? `${gap(r.toRecordUs, v)} to record` : ''].filter(Boolean).join(' · '); // prettier-ignore
        const cls =
          r.us === null ? '' : r.toPbUs === null ? ' has' : r.toPbUs < 0 ? (over ? ' best' : ' good') : r.toPbUs > 0 ? ' slow' : ' has';
        return `<div class="pr-tile${cls}"><span class="rh-eye">${esc(r.label)}</span><b class="rh-mono">${time(r.us, v)}</b><small>${under || '&nbsp;'}</small></div>`;
      })
      .join('');
  }
  /** the runs of today, the last ones (all: all of them) */
  function today(v: Look, n = 12): string {
    const then = F.toBestThen(v.mine),
      best = F.bestOf(v.mine),
      list = v.today.slice(-n),
      row = (r: Row) => {
        const d = then.get(r) ?? null,
          state = F.isBad(r)
            ? 'bad run'
            : r.status === 'MT'
              ? 'max time'
              : r.status === 'DNF'
                ? 'stopped'
                : r.status === 'ok'
                  ? r.counts
                    ? ''
                    : r.manual
                      ? 'timed by hand'
                      : 'jump start'
                  : r.status || 'no time';
        return `<li class="${r === best ? 'pb' : ''}${state ? ' off' : ''}"><span>${v.today.indexOf(r) + 1}</span><span>${T.hm(r.wall)}</span><em>${esc([r.setupName !== v.setup ? r.setupName : '', r.conditions].filter(Boolean).join(' · '))}</em><b>${r.shownUs !== null && r.status !== 'DNF' ? time(r.shownUs, v) : '–'}</b><i class="${state ? '' : TONE(d).trim()}">${state || (d === null ? 'first' : gap(d, v))}</i></li>`; // prettier-ignore
      };
    const b = F.bestOf(v.today);
    return `<section class="pr-card pr-today"><div class="pr-ch"><h2>Today's runs</h2><span>${esc([v.stage.name, Rec.carName(v.car), v.setup].filter(Boolean).join(' · '))}</span><span class="pr-r">${v.today.length ? `<span class="pr-pill">${T.plural(v.today.length, 'run')}</span>` : ''}${b ? `<span class="pr-pill pr-vio">best ${time(b.shownUs, v)}${b === best ? ' · PB' : ''}</span>` : ''}</span></div>${list.length ? `${v.today.length > n ? `<p class="pr-more">The last ${n} of ${v.today.length}. ${K.btn('runs', 'All runs', { cls: 'sm ghost' })}</p>` : ''}<ol>${list.map(row).join('')}</ol>` : `<p class="pr-none">No runs with this car on this stage today.${v.mine.length ? ` ${T.plural(v.mine.length, 'run')} before today.` : ''}</p>`}</section>`; // prettier-ignore
  }
  function note(v: Look): string {
    if (!v.doneRow) return v.done?.sim ? `<section class="pr-card pr-note"><h3>Driven on the virtual hall</h3><p>A made-up car drove this run, so nothing is kept. Switch the virtual hall off to practise yourself.</p></section>` : ''; // prettier-ignore
    const r = v.doneRow,
      badRun = F.isBad(r);
    return `<section class="pr-card pr-note"><h3>Note on this run</h3><textarea data-in="note" rows="2" maxlength="900" aria-label="Note on this run" placeholder="What did you change, and what did it do?">${esc(r.conditions)}</textarea><div class="pr-chips">${r.setupName ? `<span class="pr-chip on">${esc(r.setupName)}</span>` : ''}${K.btn('run-setup', r.setupName ? '+ setup change…' : '+ setup…', { cls: 'pr-chip' })}${K.btn(badRun ? 'good' : 'bad', badRun ? 'Not a bad run' : 'Mark as bad run', { cls: 'pr-chip', title: badRun ? 'Its time counts again' : 'It stays in the history, and is never a personal best' })}</div></section>`; // prettier-ignore
  }
  const under = (v: Look) => {
    const over = !!v.done && ['ready', 'gap'].includes(v.phase);
    if (!over) return v.phase === 'running' ? '' : today(v);
    const n = note(v);
    return `<div class="${n ? 'pr-two' : ''}">${n}${today(v, 6)}</div><div class="pr-next">${v.phase === 'gap' ? K.btn('stop', 'Stop after this run', { icon: 'square' }) : K.btn('go', 'Next run', { cls: 'primary', icon: 'arrow', off: v.stop || false })}${v.done!.status === 'ok' && v.done!.points.length ? K.btn('as-ghost', 'Race this run as the ghost', {}) : ''}${K.btn('change', 'Change car or stage', { cls: 'ghost' })}</div>`;
  };

  // ---- the choices on the right ----
  const field = (label: string, html: string) => `<div class="pr-f"><span class="pr-l">${esc(label)}</span>${html}</div>`;
  const choice = (name: string, label: string, lead: string, title: string, sub: string, options: [string, string][], now: string) =>
    `<label class="pr-pick">${lead}<span><b>${esc(title)}</b><small>${sub}</small></span>${ico('chevron', 16)}${K.pick(name, options, now, label)}</label>`;
  function carArt(car: R): string {
    if (typeof Garage === 'undefined') return '';
    return `<span class="pr-art">${Garage.carSvg(Garage.carColors(car as unknown as SF.Slotcar, car.color ? [car.color] : car.colors), number(car), 'pr' + car.id)}</span>`;
  }
  function side(v: Look): string {
    const list = F.setups(v.car),
      set = list.find(s => s.name === v.setup),
      ghost = (g: Ghost | null) => {
        const id = g ? g.kind : 'none',
          on = (v.ghost?.kind || 'none') === id;
        return `<button type="button" class="pr-g${on ? ' on' : ''}" role="radio" aria-checked="${on}" data-do="ghost" data-id="${id}"><i></i><span><b>${esc(g ? g.label : 'No ghost')}</b><small>${esc(g ? g.who : 'just the clock')}</small></span>${g ? `<em class="${g.kind === 'pb' || g.kind === 'run' ? 'rh-best' : g.kind === 'record' ? 'pr-gold' : ''}">${time(g.us, v)}</em>` : ''}</button>`; // prettier-ignore
      },
      swt = (name: string, on: boolean, title: string, text: string) => `<label class="pr-sw">${K.sw(name, on, title)}<span><b>${esc(title)}</b><small>${esc(text)}</small></span></label>`, // prettier-ignore
      src = v.source,
      keys = src?.key ? `${src.key} or Space` : 'Space',
      timed = v.virtual
        ? { name: 'Virtual hall', sub: 'a made-up car drives: nothing is kept', tone: 'ok', word: 'ready' }
        : src && !src.byHand
          ? { name: src.name, sub: [src.detail, src.inputs, src.state !== 'ok' && src.key ? `key ${src.key} as a backup` : ''].filter(Boolean).join(' · '), tone: src.state, word: src.state === 'ok' ? 'ready' : src.text } // prettier-ignore
          : { name: 'Keyboard', sub: `${keys} at every split and at the finish`, tone: 'ok', word: 'by hand' };
    return `<aside class="pr-side" aria-label="What you practise">
      ${field(
        'Stage',
        choice(
          'stage',
          'Stage',
          T.tile(v.stage.stage),
          v.stage.name,
          esc(`${St.distanceM(v.stage.stage) || '–'} m · ${v.stage.stage.surface}`),
          v.stages.map(s => [s.id, `${s.stage.stage} ${s.name}`]),
          v.stage.id
        )
      )}
      ${field(
        'Car',
        choice(
          'car',
          'Car',
          carArt(v.car),
          Rec.carName(v.car),
          `${v.cls ? P.clsOf(v.cls) : 'no class'}${number(v.car) ? ` · car ${esc(number(v.car))}` : ''}`,
          v.cars.map(c => [c.id, Rec.carName(c)]),
          v.car.id
        )
      )}
      ${field('Setup', choice('setup', 'Setup', ico('cog', 18), v.setup || 'No setup', esc(set ? F.setupLine(set) || 'no details yet' : list.length ? 'choose what is on the car' : 'name what you change on the car'), [['', 'No setup'], ...list.map((s): [string, string] => [s.name, s.name]), ['+', 'New setup…']], v.setup))}
      ${field('Ghost', `<div role="radiogroup" aria-label="Ghost" class="pr-gs">${v.ghosts.map(ghost).join('')}${ghost(null)}</div>`)}
      ${swt('conditions', v.conditions, 'Event conditions', v.conditions ? `The rulebook's start lights and jump rule, max time ${v.stage.cfg.run.maxTimeSec} s` : 'Off: quick lights, a jump start always starts again')}
      ${swt('say', v.say, 'Call it out', '"Split one, four hundredths up" and "New personal best"')}
      ${swt('virtual', v.virtual, 'Try it on the virtual hall', 'Without track or hardware, to see how a stage works')}
      <div class="pr-steps">${field('Warm-up laps', K.step('warmup', v.warmup, { label: 'Warm-up laps before the first run', min: 0, max: 10 }))}${field('Runs', K.step('runs', v.runs, { label: 'Runs back to back', min: 1, max: 50 }))}</div>
      ${field('Timed by', `<div class="pr-src">${ico('timing', 18)}<span><b>${esc(timed.name)}</b><small>${esc(timed.sub)}</small></span><span class="pr-pill${timed.tone === 'ok' ? ' pr-ok' : timed.tone === 'bad' ? ' pr-badp' : ' pr-warn'}">${esc(timed.word)}</span></div>${!v.virtual && (!src || src.byHand) ? K.btn('hardware', 'Give it a timing device…', { cls: 'sm ghost' }) : ''}`)}
      ${(v.done && v.phase === 'ready') || !['ready', 'warmup', 'jump'].includes(v.phase) ? '' : K.btn('go', v.phase === 'ready' ? 'Start the run' : v.phase === 'warmup' ? 'To the start' : 'Start again', { cls: 'primary pr-go', icon: 'arrow', off: v.stop || false })}
      <p class="pr-keys">or press <kbd>Space</kbd> · <kbd>Esc</kbd> stops a run</p>
    </aside>`;
  }
  const bar = (v: Pick<Look, 'drivers' | 'driver'>) =>
    `<div class="pr-bar">${K.btn('home', 'Home', { cls: 'sm ghost', icon: 'home' })}<b>Practice</b><button type="button" class="ru-help" data-hlp-open="practice" aria-label="Help: Practice" title="Help">?</button><span class="pr-r"><label class="pr-as">Racing as ${K.pick('driver', v.drivers.map((d): [string, string] => [d.id, Rec.driverName(d)]), v.driver?.id, 'Racing as')}</label>${K.btn('settings', '', { cls: 'sm ghost', icon: 'cog', title: 'Practice settings' })}</span></div>`; // prettier-ignore

  // ---- words for the voice ----
  const SMALL = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
  /** −0.04 s → 'four hundredths up' */
  function spoken(us: number): string {
    const h = Math.round(Math.abs(us) / 10000),
      side_ = us < 0 ? 'up' : 'down';
    if (!h) return 'level with the ghost';
    if (h < 10) return `${SMALL[h]} ${h === 1 ? 'hundredth' : 'hundredths'} ${side_}`;
    if (h < 100 && h % 10 === 0) return `${SMALL[h / 10]} ${h === 10 ? 'tenth' : 'tenths'} ${side_}`;
    return `${(h / 100).toFixed(2)} seconds ${side_}`;
  }
  const spokenPoint = (label: string) => label.replace(/(\d+)/g, n => SMALL[Number(n)] || n).replace(' · ', ', ');

  // ---- the page itself ----
  type Lists = Awaited<ReturnType<typeof PracticeBookLib.load>>;
  type Session = ReturnType<typeof PracticeSessionLib.create>;
  const KEY = 'sf-practice';
  const at = { stageId: '', carId: '', setup: '', ghost: 'pb' as SF.PracticeGhostKind, warmup: 0, runs: 1, virtual: false };
  let box: HTMLElement | null = null,
    lists: Lists | null = null,
    mine: Row[] = [],
    session: Session | null = null,
    done: SF.PracticeDone | null = null,
    before: { pb: Ghost | null; best: (number | null)[] } | null = null, // the personal best a finished run is held against
    runGhost: Ghost | null = null,
    asked: Ghost | null = null, // a run of the history that was asked for as the ghost
    ghosts: Ghost[] = [],
    frame = 0,
    seq = 0,
    drawnPhase = '',
    drawnPoints = -1,
    drawnReds = '',
    said = '',
    calls: ReturnType<typeof RallyCalls.create> | null = null,
    ownVirtual = false,
    provider: SF.StageProvider | null = null,
    opening = false;
  const own = () => {
    const p = (state.settings?.practice || {}) as {
      conditions?: unknown;
      say?: unknown;
      gapSec?: unknown;
      rulebookId?: unknown;
      gapTo?: unknown;
    };
    return { conditions: p.conditions !== false, say: p.say !== false, gapSec: typeof p.gapSec === 'number' && p.gapSec >= 3 && p.gapSec <= 600 ? p.gapSec : 20, rulebookId: typeof p.rulebookId === 'string' ? p.rulebookId : '', gapTo: p.gapTo === 'class' ? ('class' as const) : ('all' as const) }; // prettier-ignore
  };
  async function keepOwn(patch: Partial<ReturnType<typeof own>>) {
    state.settings = await api.setSettings({ practice: { ...own(), ...patch } });
  }
  function keep() {
    try {
      localStorage.setItem(KEY, JSON.stringify(at));
    } catch {
      /* (no storage: the usual choices next time) */
    }
  }
  function remembered() {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) || '{}');
      for (const k of ['stageId', 'carId', 'setup'] as const) if (typeof v[k] === 'string') at[k] = v[k];
      if (['pb', 'record', 'class', 'shared', 'none'].includes(v.ghost)) at.ghost = v.ghost;
      if (v.virtual === true) at.virtual = true;
    } catch {
      /* (what was kept cannot be read: the usual) */
    }
  }
  const shown = () => !!box && box.isConnected && state.tab === 'practice';
  const driver = () => PracticeBook.driverOf(lists!);
  const stage = () => lists!.stages.find(s => s.id === at.stageId) || lists!.stages[0] || null;
  function cars(): R[] {
    const d = driver(),
      list = d ? PracticeBook.carsOf(lists!, d.id) : [];
    return list.length ? list : lists!.cars;
  }
  const car = () => cars().find(c => c.id === at.carId) || lists!.cars.find(c => c.id === at.carId) || cars()[0] || null;
  function setup(): string {
    const list = F.setups(car());
    return list.some(s => s.name === at.setup) ? at.setup : '';
  }
  const rulebook = () => {
    const id = own().rulebookId,
      r = id && lists!.rulebooks.find(b => b.id === id);
    return r ? Rec.rulebookOf(r) : null;
  };
  // the stage with the rules of practice: what the page says is what the session does
  function practised(s: SF.PracticeStage): SF.PracticeStage {
    return session ? { ...s, cfg: session.hall.cfgOf(session.n) } : { ...s, cfg: St.cfgFor(s.stage, rulebook()) };
  }

  function look(): Look | null {
    const s = stage(),
      c = car(),
      d = driver();
    if (!s || !c || !d) return null;
    const mineHere = mine.filter(r => F.fits(s, r) && r.context === 'practice'),
      day = F.dayOf(Date.now()),
      today_ = mineHere.filter(r => F.dayOf(r.wall) === day).sort(F.oldFirst),
      ghost = at.ghost === 'none' ? null : at.ghost === 'run' && runGhost ? runGhost : ghosts.find(g => g.kind === at.ghost) || ghosts.find(g => g.kind === 'pb') || ghosts[0] || null, // prettier-ignore
      over = done && ['ready', 'gap'].includes(session?.phase() || 'ready'),
      pb = over && before ? before.pb : ghosts.find(g => g.kind === 'pb') || null,
      p = practised(s),
      bulbs = session?.hall.view(session.clock.nowUs()).desks[0]?.lights,
      cls = PracticeBook.classOf(lists!, c),
      doneRow = done ? mineHere.find(r => r.eventId === done!.eventId && r.runId === done!.runId) || null : null,
      record = ghosts.find(g => g.kind === 'record') || null,
      known = ghost?.points.length ? ghost.points : pb?.points.length ? pb.points : null,
      spots = F.course(p.cfg, s.names, known);
    let place = '';
    if (done?.status === 'ok' && done.us !== null && cls && !done.sim) {
      const others = lists!.bests.filter(b => b.context === 'practice' && b.driverId === d.id && b.carId !== c.id && F.fits(s, b) && lists!.cars.find(x => x.id === b.carId)?.raceClass === cls.id); // prettier-ignore
      if (others.length) place = `${ordinal(others.filter(b => b.us < done!.us!).length + 1)} of my ${cls.name} times`;
    }
    const hall = HallControl.active();
    return { stages: lists!.stages, stage: p, cars: cars().includes(c) ? cars() : [c, ...cars()], car: c, cls, driver: d, drivers: lists!.drivers, setup: setup(), ghosts: runGhost ? [runGhost, ...ghosts] : ghosts, ghost, pb, record, spots, best: over && before ? before.best : F.bestSectors(spots, mineHere).us, mine: mineHere, today: today_, phase: session?.phase() || 'ready', lights: { of: p.cfg.run.lights.reds || 5, reds: bulbs?.reds || 0, green: !!bulbs?.green }, points: session?.points() || [], done: over ? done : null, doneRow, place, source: session?.run.scene(session.n).source(session.n) || null, byHand: !!session?.byHand(), conditions: own().conditions, say: own().say, virtual: at.virtual, warmup: at.warmup, runs: at.runs, left: session?.left() || 0, gapSec: own().gapSec, stop: hall ? 'A rally is open in Hall Control: it has the timing devices.' : lists!.message, toHall: hall, said, how: p.cfg.timing }; // prettier-ignore
  }

  // ---- the session behind the page ----
  async function closeSession() {
    const s = session;
    session = null;
    calls?.stop();
    calls = null;
    if (!s) return;
    await s.close();
    if (StageSources.provider() === provider) StageSources.setProvider(HallDevices.database);
    provider = null;
    if (ownVirtual) HallDevices.virtual.set(false);
    ownVirtual = false;
    void StageHwView.load();
  }
  // a new hall for what is chosen now; the page can be looked at without one (a rally is open, or nothing can be kept)
  async function openSession() {
    await closeSession();
    const s = stage(),
      c = car(),
      d = driver();
    if (!shown() || !s || !c || !d || HallControl.active() || lists!.message) return;
    const o = own(),
      virtual = at.virtual,
      // (on the virtual hall this stage is given to it, whatever times it usually)
      settings = (): SF.Settings => (virtual ? { ...state.settings, stageSources: { ...state.settings?.stageSources, [s.id]: { device: 'virtual', roles: [], outputs: { lights: false, power: false } } } } as unknown as SF.Settings : state.settings || {}), // prettier-ignore
      w: SF.PracticeWant = { stage: s, driver: d, car: c, cls: PracticeBook.classOf(lists!, c), setup: setup(), rulebook: rulebook(), conditions: o.conditions, warmup: at.warmup, runs: at.runs, gapSec: o.gapSec, virtual }; // prettier-ignore
    const now = PracticeSession.create({ want: w, store: HallStore.app(api as unknown as Parameters<typeof HallStore.app>[0]), timing: { settings, press: HallDevices.keyboard.press }, done: over, saved: () => void saved(now) }); // prettier-ignore
    session = now;
    provider = {
      list: () => now.run.timing?.stages || [],
      title: () => `Practice on ${s.name}`,
      rulebook: now.hall.rulebook,
      overrides: () => now.hall.event().overrides,
      fallback: HallTiming.fallback(now.hall.event()),
      mayChange: n => now.run.mayChange(n),
      changed: () => now.run.rewire()
    };
    StageSources.setProvider(provider);
    if (virtual && !HallDevices.virtual.isOn()) {
      ownVirtual = true;
      HallDevices.virtual.set(true);
    }
    now.start();
    const frames = RallyFrame.create({ hall: now.hall });
    calls = RallyCalls.create({
      frame: () => frames.frame(now.clock.nowUs()),
      on: () => own().say,
      driverOf: id => now.hall.event().entries.find(e => e.entryId === id)?.driverId
    });
    const voice = calls;
    RallyRecords.audioSet(now.hall.cfg(), state.settings?.hallAudioSet, id => api.getRecord!('audiosets', id)).then(r => r && voice.use(Sound.normalize(r))).catch(e => console.error('The Audio Set:', e)); // prettier-ignore
    void StageHwView.load();
  }
  function over(r: SF.PracticeDone) {
    const v = look();
    done = r;
    if (v) before = { pb: v.pb, best: v.best };
    if (r.status === 'ok' && r.us !== null) {
      const pb = before?.pb,
        first = !pb && !r.sim;
      const time = (r.us / 1e6).toFixed(2);
      if (r.jump) calls?.say('rprjump');
      else if (first || (pb && r.us < pb.us && !r.sim)) calls?.say('rprpb', { time });
      else {
        calls?.say('rprtime', { time });
        if (v?.ghost) calls?.say('rprghost', { gap: spoken(r.us - v.ghost.us) });
      }
    } else calls?.say(r.status === 'MT' ? 'rprmax' : 'rprstop');
    drawnPhase = '';
    draw();
  }
  async function saved(of: Session) {
    if (session !== of) return;
    const s = seq;
    try {
      await readRuns();
      lists!.bests = await PracticeBook.bestsOf(driver());
    } catch (e) {
      said = 'The runs could not be read: ' + (e as Error).message;
    }
    if (s !== seq || !shown()) return;
    await makeGhosts();
    draw();
  }
  async function readRuns() {
    const s = stage(),
      c = car(),
      d = driver();
    mine = s && c && d && !lists!.message ? await PracticeBook.runs({ driverId: d.id, carId: c.id, stageId: s.id }) : [];
  }
  const loaded = new Map<string, SF.PracticePoint[]>();
  async function makeGhosts() {
    const s = stage(),
      c = car(),
      d = driver();
    ghosts = s && c && d ? PracticeBook.ghosts(lists!, s, d, c, mine) : [];
    for (const g of ghosts)
      if (g.load) {
        const key = [s!.id, g.kind, g.us, g.who].join('|');
        if (!loaded.has(key)) loaded.set(key, await g.load().catch(() => []));
        g.points = loaded.get(key)!;
      }
  }

  // ---- drawing ----
  const put_ = new WeakMap<HTMLElement, string>(); // what every part shows now: only what changed is drawn again
  const part = (n: string) => box!.querySelector(`[data-at="${n}"]`) as HTMLElement;
  function draw() {
    if (!shown()) return;
    const v = look();
    if (!v) return empty();
    if (!box!.querySelector('[data-at="head"]')) box!.innerHTML = `<div data-at="bar"></div><div class="pr-body"><main class="pr-main"><div data-at="stop"></div><div data-at="head"></div><section class="pr-card pr-clock" data-at="clock"></section><section class="pr-card pr-strip" data-at="strip"></section><div class="pr-tiles" data-at="tiles"></div><div data-at="under"></div></main><div data-at="side"></div></div>`; // prettier-ignore
    const put = (n: string, html: string) => {
      const el = part(n);
      if (put_.get(el) === html) return;
      put_.set(el, html);
      K.redraw(el, html);
    };
    put('bar', bar(v));
    put('stop', v.stop ? `<div class="ru-warn">${ico('alert', 16)}<span>${esc(v.stop)}${v.toHall ? ' Practice waits until it is closed; a rally has practice laps of its own.' : ''}</span>${v.toHall ? K.btn('hall', 'Open Hall Control') : ''}</div>` : v.said ? `<div class="ru-warn" role="alert">${ico('alert', 16)}<span>${esc(v.said)}</span></div>` : ''); // prettier-ignore
    put('head', head(v));
    put('clock', clock(v));
    put('strip', strip(v));
    part('strip').hidden = !!v.done && v.phase !== 'running';
    put('tiles', tiles(v));
    // (what is typed in the note stays, until it is saved)
    if (document.activeElement?.getAttribute('data-in') !== 'note') put('under', under(v));
    put('side', side(v));
    box!.classList.toggle('pr-running', !['ready', 'gap'].includes(v.phase));
    move(v);
  }
  function empty() {
    const what = !lists!.stages.length ? ['pin', 'There is no stage yet', 'Make one in the Database: its kind, its length and its splits. Then practise on it.', 'tracks', 'Go to the stages'] : !lists!.drivers.length ? ['driver', 'There is no driver yet', 'Add yourself as a driver first: every run is kept under a name.', 'drivers', 'Go to the drivers'] : ['car', 'There is no car yet', 'Add a car first: personal bests are kept per car.', 'slotcars', 'Go to the cars']; // prettier-ignore
    box!.innerHTML = `<div class="pr-bar">${K.btn('home', 'Home', { cls: 'sm ghost', icon: 'home' })}<b>Practice</b><button type="button" class="ru-help" data-hlp-open="practice" aria-label="Help: Practice" title="Help">?</button></div><div class="pr-body pr-one">${K.empty(what[0], what[1], what[2], K.btn('database', what[4], { id: what[3], cls: 'primary' }))}</div>`;
  }
  let sayAt = '';
  function move(v: Look | null) {
    if (!session || !box) return;
    const us = session.clock.nowUs(),
      d = session.hall.view(us).desks[0],
      text = (n: string, t: string) => T.text(box!.querySelector(`[data-live="${n}"]`), t),
      place = (n: string, x: number) => {
        const el = box!.querySelector(`[data-move="${n}"]`) as HTMLElement | null;
        if (el) el.style.setProperty(n === 'way' ? 'width' : 'left', pct(x));
      };
    if (session.phase() === 'gap') text('gap', String(Math.ceil(session.gapSec() ?? 0)));
    if (session.phase() !== 'running') return void (place('me', 0), place('way', 0));
    const w = v || last;
    if (!w || !d) return;
    const t = d.clockUs ?? 0;
    text('clock', T.time(t, w.how));
    const g = w.ghost?.points.length ? w.ghost.points : null,
      c = F.chase(w.spots, g || w.pb?.points || [], w.points, t, St.distanceM(w.stage.stage));
    place('me', c.meAt);
    place('way', c.meAt);
    if (!g) return;
    place('ghost', c.ghostAt);
    const el = box.querySelector('[data-live="delta"]');
    text('delta', c.deltaUs === null ? '–.––' : gap(c.deltaUs, w));
    if (el) el.className = 'pr-big' + TONE(c.deltaUs);
    text('at', c.key ? `to the ghost at ${w.spots.find(s => s.key === c.key)!.label.replace(/^[A-Z]/, x => x.toLowerCase())}` : 'to the ghost at the first split'); // prettier-ignore
    text(
      'where',
      c.key && St.distanceM(w.stage.stage) ? `ghost is ${Math.abs(c.gapM).toFixed(2)} m ${c.gapM >= 0 ? 'behind' : 'ahead'}` : ''
    );
  }
  let last: Look | null = null;
  // the clock moves every frame; the pieces are drawn again when a point was passed, a lamp changed or the state is another
  function loop() {
    frame = requestAnimationFrame(loop);
    if (!shown() || !session) return;
    const phase = session.phase(),
      points = session.points(),
      bulbs = JSON.stringify(session.hall.view(session.clock.nowUs()).desks[0]?.lights);
    if (phase !== drawnPhase || points.length !== drawnPoints || bulbs !== drawnReds || session.run.unsaved()) {
      if (session.run.unsaved()) said = 'A run is not saved yet: ' + session.run.saveError();
      else if (said.startsWith('A run is not saved')) said = '';
      drawnPhase = phase;
      drawnPoints = points.length;
      drawnReds = bulbs;
      last = look();
      draw();
      call(phase, points);
    } else move(null);
  }
  // what is said at a split: once per point
  function call(phase: string, points: SF.PracticePoint[]) {
    if (phase !== 'running' || !points.length || !last?.ghost) return void (sayAt = '');
    const p = points[points.length - 1],
      g = last.ghost.points.find(x => x.key === p.key),
      spot = last.spots.find(s => s.key === p.key);
    if (p.key === sayAt || p.key === 'F' || !g || !spot) return;
    sayAt = p.key;
    // (laps of a second or two leave no time for a sentence at every beam)
    if (last.spots.length <= 8 || !p.key.includes('S'))
      calls?.say('rprsplit', { split: spokenPoint(spot.label), gap: spoken(p.cumUs - g.cumUs) });
  }

  // ---- presses, choices and keys ----
  function go() {
    if (!session || HallControl.active()) return;
    if (['ready', 'gap'].includes(session.phase()) && !(session.last() && session.phase() === 'gap'))
      runGhost = at.ghost === 'run' ? runGhost : null;
    const why = session.go();
    said = why;
    if (why) draw();
  }
  async function again(o: { runs?: boolean } = {}) {
    const n = ++seq;
    if (o.runs !== false) {
      await readRuns();
      if (n !== seq) return;
      done = before = null;
      await makeGhosts();
    }
    if (n !== seq || !shown()) return;
    await openSession();
    drawnPhase = '';
    keep();
    draw();
  }
  async function set(name: string, value: any) {
    // any: text, a number or a tick, by the control
    const busy = session && !['ready', 'gap'].includes(session.phase());
    if (busy && !['note', 'say'].includes(name)) return draw(); // (nothing changes under a car that runs)
    switch (name) {
      case 'stage':
        at.stageId = value;
        runGhost = null;
        return again();
      case 'car':
        at.carId = value;
        at.setup = F.currentSetup(car())?.name || '';
        runGhost = null;
        return again();
      case 'driver':
        await PracticeBook.raceAs(value);
        if (!lists!.message) lists!.bests = await PracticeBook.bestsOf(driver());
        runGhost = null;
        at.carId = cars()[0]?.id || '';
        at.setup = F.currentSetup(car())?.name || '';
        return again();
      case 'setup':
        if (value === '+') {
          const made = await MyRacing.newSetup(car()!.id);
          if (made) {
            lists!.cars = (await api.list('slotcars')) as R[];
            at.setup = made;
          }
        } else at.setup = value;
        session?.setSetup(setup());
        keep();
        return draw();
      case 'warmup':
      case 'runs':
        at[name] = value ?? (name === 'runs' ? 1 : 0);
        return again({ runs: false });
      case 'virtual':
        at.virtual = !!value;
        return again({ runs: false });
      case 'conditions':
      case 'say':
        await keepOwn({ [name]: !!value });
        return name === 'say' ? draw() : again({ runs: false });
      case 'note':
        if (done) await change(() => PracticeBook.edit(done!, { conditions: String(value).trim() }));
    }
  }
  // a change on the run that has just finished
  async function change(f: () => Promise<unknown>) {
    await f();
    if (!session) return;
    await saved(session);
  }
  async function act(name: string, el: HTMLElement) {
    const id = el.dataset.id || '';
    switch (name) {
      case 'go':
        return go();
      case 'stop':
        session?.stop();
        return draw();
      case 'ghost': {
        if (session && !['ready', 'gap'].includes(session.phase())) return;
        at.ghost = id as SF.PracticeGhostKind;
        keep();
        return draw();
      }
      case 'as-ghost':
        if (!done) return;
        runGhost = { kind: 'run', label: 'The last run you chose', who: [T.hm(done.wall), done.setup].filter(Boolean).join(' · '), us: done.us!, points: done.points }; // prettier-ignore
        at.ghost = 'run';
        done = null;
        return draw();
      case 'change':
        done = null;
        draw();
        return (part('side').querySelector('select') as HTMLElement | null)?.focus();
      case 'bad':
      case 'good':
        return done && change(() => PracticeBook.bad(done!, name === 'bad'));
      case 'run-setup': {
        const r = done && mine.find(x => x.eventId === done!.eventId && x.runId === done!.runId);
        if (!r) return;
        const list = F.setups(car()),
          a = await K.ask({ title: 'The setup of this run', eyebrow: 'Practice', text: 'A run always carries the setup it was driven with, so a chart can say which one was quicker.', ok: 'Save', start: { name: r.setupName, next: true }, rows: x => K.row('Setup', '', K.pick('name', [['', 'No setup'], ...list.map((s): [string, string] => [s.name, s.name]), ['+', 'New setup…']], x.name, 'Setup')) + K.row('Drive on with it', 'The next runs are noted with this setup too.', K.sw('next', x.next, 'Drive on with it')) }); // prettier-ignore
        if (!a) return;
        let chosen = a.name;
        if (chosen === '+') {
          chosen = (await MyRacing.newSetup(car()!.id)) || '';
          if (!chosen) return;
          lists!.cars = (await api.list('slotcars')) as R[];
        }
        if (a.next) {
          at.setup = chosen;
          session?.setSetup(chosen);
          keep();
        }
        return change(() => PracticeBook.edit(r, { setupName: chosen }));
      }
      case 'runs':
        return MyRacing.open('runs', { stageId: stage()!.id, carId: car()!.id });
      case 'home':
        state.tab = 'home';
        return render();
      case 'hall':
        state.tab = 'hall';
        return render();
      case 'database':
        state.tab = 'database';
        state.sub = id;
        return render();
      case 'hardware':
        Object.assign(state, { tab: 'settings', settingsSub: 'hardware' });
        return render();
      case 'settings':
        return settingsWindow();
    }
  }
  async function settingsWindow() {
    const o = own(),
      a = await K.ask({ title: 'Practice settings', eyebrow: 'Practice', ok: 'Save', start: { ...o }, rows: x => K.row('Between runs back to back', 'Time to put the car at the start again.', K.step('gapSec', x.gapSec, { label: 'Between runs back to back', min: 3, max: 600, by: 5, unit: 's' })) + K.row('Rulebook for event conditions', 'Its start lights, jump start rule and max time.', K.pick('rulebookId', [['', 'Default rulebook'], ...lists!.rulebooks.map((b): [string, string] => [b.id, b.name])], x.rulebookId, 'Rulebook')) + K.row('Personal bests are compared with', 'In the table of personal bests, under My racing.', K.seg('gapTo', [['all', 'Stage record'], ['class', 'Class record']], x.gapTo, 'Compared with')) }); // prettier-ignore
    if (!a) return;
    await keepOwn(a);
    if (shown()) await again({ runs: false });
  }
  function keydown(ev: KeyboardEvent) {
    if (!shown() || !session || document.querySelector('dialog[open]')) return;
    const el = document.activeElement as HTMLElement | null,
      typing = !!el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable) && !el.matches('input[type="checkbox"]'),
      hit = KeyboardDevice.read(ev, session.hall.event().stages as unknown as SF.RallyStage[], state.settings, typing),
      take = () => {
        ev.preventDefault();
        ev.stopPropagation();
      };
    if (hit && hit.act !== 'type') {
      take();
      return void (hit.act === 'undo' ? session.run.undoKey(session.n) : session.run.key(session.n));
    }
    if (ev.repeat || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (ev.key === 'Escape' && session.phase() !== 'ready') {
      take();
      session.stop();
      return draw();
    }
    // (Space presses a button that was reached with Tab; anywhere else it is the run)
    if (ev.key !== ' ' || typing || (el && el.matches('button,input') && el.matches(':focus-visible') && session.phase() !== 'running'))
      return;
    take();
    go();
  }
  if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('keydown', keydown, true);

  // ---- coming and going ----
  // draws the page in `view` (app.ts render, tab 'practice')
  async function renderPage(view: HTMLElement) {
    const n = ++seq;
    document.body.classList.add('rq-on');
    box = document.createElement('div');
    box.className = 'rh rq ru pr';
    box.innerHTML = '<p class="muted pr-wait">Loading…</p>';
    view.replaceChildren(box);
    K.wire(box, { set, act });
    if (!opening) remembered();
    opening = false;
    runGhost = asked;
    asked = null;
    lists = await PracticeBook.load();
    if (n !== seq || !shown()) return;
    // (the first time: this driver from now on)
    if (!PracticeBook.me(lists) && driver()) await PracticeBook.raceAs(driver()!.id);
    if (stage()) at.stageId = stage()!.id;
    if (car()) {
      at.carId = car()!.id;
      if (!setup()) at.setup = F.currentSetup(car())?.name || '';
    }
    await again();
    cancelAnimationFrame(frame);
    if (shown()) loop();
  }
  /** another page is shown: the session ends; a car that was running has no time */
  function hide() {
    if (!box) return;
    seq++;
    cancelAnimationFrame(frame);
    document.body.classList.remove('rq-on');
    box = null;
    done = before = runGhost = null;
    void closeSession().catch(e => console.error('Closing the practice:', e));
  }
  /** opens the practice page: from the Start the rally card on Home, a stage of the library, a personal best … */
  async function start(o: SF.PracticeStart = {}): Promise<void> {
    remembered();
    opening = true;
    if (o.driverId && o.driverId !== state.settings?.racingAs) await PracticeBook.raceAs(o.driverId);
    if (o.stageId) at.stageId = o.stageId;
    if (o.carId && o.carId !== at.carId) {
      at.carId = o.carId;
      at.setup = '';
    }
    if (o.setup !== undefined) at.setup = o.setup;
    const n = (v: unknown, min: number, max: number, def: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, Math.round(v))) : def); // prettier-ignore
    at.warmup = n(o.warmup, 0, 10, 0);
    at.runs = n(o.runs, 1, 50, 1);
    if (o.ghost !== undefined) at.ghost = o.ghost ? (at.ghost === 'none' ? 'pb' : at.ghost) : 'none';
    if (o.ghostRun) {
      asked = { kind: 'run', label: 'The run you chose', ...o.ghostRun };
      at.ghost = 'run';
    }
    at.virtual = false;
    keep();
    state.tab = 'practice' as typeof state.tab;
    window.scrollTo?.(0, 0);
    await render();
  }

  const api_ = {
    html: { head, clock, strip, tiles, today, under, side, bar }, spoken, spokenPoint, own, keepOwn, settingsWindow,
    start, open: start, render: renderPage, hide, session: () => session,
    /** the tab this page is shown under */
    tab: () => 'home'
  }; // prettier-ignore
  root.PracticeRun = api_;
  if (typeof module !== 'undefined') module.exports = api_;
  return api_;
})(typeof window !== 'undefined' ? window : globalThis);
declare var PracticeRun: typeof PracticeRunLib;
