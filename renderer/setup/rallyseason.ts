// The championships of rallies (SlotForge Rally): their rounds from the stored rallies (RallyChamp.round) or from points that were given, the table as it
// stands, and the season for the Championship page of Results. The points are the engine's; here they are only collected and shown.
const RallySeasonLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const Ch: typeof RallyChampLib = node ? require!('../rally/championship.js') : root.RallyChamp;
  const Rules: typeof RallyRulebookLib = node ? require!('../rally/rulebook.js') : root.RallyRulebook;
  const Rec: typeof RallyRecordsLib = node ? require!('../rallyrecords.js') : root.RallyRecords;
  const T: typeof HallTextLib = node ? require!('../hall/halltext.js') : root.HallText;
  const K: typeof SetupKitLib = node ? require!('./setupkit.js') : root.SetupKit;
  const { esc, btn } = K,
    { plural } = T;
  type Row = Record<string, any>; // any: a record of the database
  type Lists = Record<string, Row[]>;
  type Input = { event: SF.RallyEvent; rulebook: unknown; runs: readonly SF.RallyRunRecord[] };
  type Season = { champ: SF.RallyChampionship; rounds: SF.RallyRound[]; cfg: SF.RallyCfg; names: Record<string, string> };

  /** the rules of a season: those of the championship's rulebook */
  const cfgOf = (rec: Row, lists: Lists): SF.RallyCfg => Rules.resolve(Rec.rulebookOf(lists.rulebooks.find(r => r.id === rec.rulebook))).cfg; // prettier-ignore
  /**
   * The rounds that are known. Given points win; else the rally itself is read (`read`) and worked out with its own rules, but with the points and the power
   * stage of the championship. A rally that has not started is still to come. skip: a round somebody else adds (the rally that is on screen in Results).
   */
  async function rounds(rec: Row, lists: Lists, read: (eventId: string) => Promise<Input | null>, skip = ''): Promise<SF.RallyRound[]> {
    const champ = Rec.champOf(rec, lists.teams),
      cfg = cfgOf(rec, lists),
      given = Rec.givenRounds(rec),
      out: SF.RallyRound[] = [];
    for (const r of champ.rounds) {
      if (r.eventId && r.eventId === skip) continue;
      const g = given.find(x => x.n === r.n);
      if (g) {
        out.push(g);
        continue;
      }
      const x = r.eventId ? await read(r.eventId) : null;
      if (!x || !['running', 'provisional', 'final'].includes(x.event.state)) continue;
      const own = Rules.resolve(x.rulebook, x.event.overrides).cfg;
      out.push({ ...Ch.round({ ...x.event, championship: { id: champ.id, round: r.n } }, x.runs, { ...own, champ: cfg.champ, powerStage: cfg.powerStage }, champ), n: r.n }); // prettier-ignore
    }
    return out;
  }
  const names = (rec: Row, lists: Lists, all: readonly SF.RallyRound[] = []): Record<string, string> =>
    Object.fromEntries([...new Set([...Rec.champOf(rec).roster.map(r => r.driverId), ...all.flatMap(r => r.scores.map(s => s.driverId))])].map(id => [id, Rec.driverName(lists.drivers.find(d => d.id === id)) || 'A driver who is gone'])); // prettier-ignore
  async function season(rec: Row, lists: Lists, read: (eventId: string) => Promise<Input | null>, skip = ''): Promise<Season> {
    const list = await rounds(rec, lists, read, skip);
    return { champ: Rec.champOf(rec, lists.teams), rounds: list, cfg: cfgOf(rec, lists), names: names(rec, lists, list) };
  }
  function tables(s: Season, lists: Lists): { id: string; label: string; season: SF.RallySeason }[] {
    const t = Ch.tables(s.champ, s.rounds, s.cfg, lists.raceclasses.map(c => c.id)); // prettier-ignore
    return [
      ...(t.drivers ? [{ id: 'overall', label: 'Overall', season: t.drivers }] : []),
      ...Object.entries(t.classes || {}).filter(([, x]) => x.rows.length).map(([id, x]) => ({ id, label: String(lists.raceclasses.find(c => c.id === id)?.name || id), season: x })), // prettier-ignore
      ...(t.juniors ? [{ id: 'juniors', label: 'Juniors', season: t.juniors }] : []),
      ...t.tags.map(x => ({ id: 'tag:' + x.tag, label: x.label, season: x.season })),
      ...(t.teams ? [{ id: 'teams', label: 'Teams', season: t.teams }] : [])
    ];
  }

  // ---- the pages ----
  const roundState = (rec: Row, i: number, lists: Lists): string => {
    const r = rec.rounds[i],
      e = r.event ? (lists.events || []).find(x => x.id === r.event) : null;
    if (Array.isArray(r.scores) && r.scores.length) return 'Points given';
    if (!r.event) return 'To come';
    if (!e) return 'The rally is gone';
    return ({ running: 'Running', provisional: 'Provisional', final: 'Final' } as Record<string, string>)[e.state] || 'To come';
  };
  function list(recs: readonly Row[], lists: Lists): string {
    const cards = recs.map(r => {
      const rs = Rec.champOf(r).rounds,
        cfg = cfgOf(r, lists),
        done = rs.filter((_, i) => !['To come', 'The rally is gone'].includes(roundState(r, i, lists))).length;
      return `<article class="ru-card" data-champ="${esc(r.id)}"><header><span class="rq-tile">${K.ico('championship', 20)}</span><div><span class="rq-eye">Championship</span><h3>${esc(r.name || 'Championship')}</h3></div></header><dl><dt>Rounds</dt><dd>${done} of ${rs.length} driven</dd><dt>Points</dt><dd>${esc(cfg.champ.points.slice(0, 5).join('-'))}${cfg.champ.points.length > 5 ? '…' : ''}</dd><dt>Counts</dt><dd>${cfg.champ.bestN ? `The best ${cfg.champ.bestN} rounds` : 'Every round'}</dd><dt>Drivers</dt><dd>${(r.roster || []).length ? plural(r.roster.length, 'driver') : 'Everybody who drives'}</dd></dl><footer>${btn('champ', 'Open', { id: r.id })}${btn('champ-edit', 'Change', { id: r.id, cls: 'sm ghost' })}${btn('champ-delete', 'Delete', { id: r.id, cls: 'sm ghost ru-del' })}</footer></article>`; // prettier-ignore
    });
    return `${K.head('Championships', 'rallychampionships')}${K.note('championship', 'A championship adds up the points of its rounds; every round is a rally.', 'Points, dropped rounds and ties come from its rulebook. A round from before the app can be given as points.')}<div class="ru-bar">${btn('champ-new', 'New championship', { cls: 'primary', icon: 'plus' })}</div>${cards.length ? `<div class="ru-cards">${cards.join('')}</div>` : K.empty('championship', 'No championship yet', 'Make one, and say which rallies are its rounds.')}`; // prettier-ignore
  }
  const TIE: Record<string, string> = {
    mostWins: 'most wins',
    mostSeconds: 'most seconds',
    bestLast: 'best last result',
    shared: 'shared'
  };
  function detail(rec: Row, s: Season, lists: Lists, which: string): string {
    const all = tables(s, lists),
      t = all.find(x => x.id === which) || all[0],
      name = (id: string) => s.names[id] || s.champ.teams?.find(x => x.id === id)?.name || id,
      c = s.cfg.champ;
    const track = s.champ.rounds.map((r, i) => { const st = roundState(rec, i, lists); return `<tr><td class="rq-num">${r.n}</td><td class="rq-strong">${esc(r.name)}</td><td>${esc(T.day(r.date, true))}</td><td>${esc(st)}</td><td>${r.eventId && (lists.events || []).some(e => e.id === r.eventId) ? btn('event', 'Open the rally', { id: r.eventId, cls: 'sm ghost' }) : ''}</td></tr>`; }).join(''); // prettier-ignore
    const rows = (t?.season.rows || []).map(r => `<tr class="rq-p${r.pos}"><td class="rq-pos">${r.pos}</td><td class="rq-strong">${esc(name(r.id))}${r.guest ? ' <span class="rq-tag">guest</span>' : ''}${r.tie ? ` <span class="rq-tag rq-tie">tie · ${esc(TIE[r.tie.decidedBy])}</span>` : ''}</td>${r.cells.map(x => `<td class="rq-n${x.state === 'score' ? '' : ' rq-dim'}">${x.state !== 'score' ? '·' : x.dropped ? `<s title="Dropped">${x.pts}</s>` : x.pts}${x.provisional ? '<sup title="This round is not final yet">p</sup>' : ''}</td>`).join('')}<td class="rq-n"><b>${r.total}</b></td><td class="rq-n">${r.gap ? '−' + r.gap : '–'}</td></tr>`).join(''); // prettier-ignore
    return `${K.head(s.champ.name, 'rallychampionships', `${btn('champ-list', 'All championships', { cls: 'sm ghost' })}${btn('champ-edit', 'Change…', { id: String(rec.id) })}`)}<div class="rq-box"><header><b>Standings</b><small>${c.perClass ? 'Points per class' : 'A driver scores with the best car of the round'}${c.bestN ? ` · best ${c.bestN} of ${s.champ.rounds.length} count` : ''}</small><span class="rq-r">${all.length > 1 ? K.seg('view.table', all.map((x): [string, string] => [x.id, x.label]), t.id, 'Which table') : ''}</span></header>${rows ? `<div class="rq-scroll"><table class="rq-t"><thead><tr><th>Pos</th><th>${t.id === 'teams' ? 'Team' : 'Driver'}</th>${t.season.cols.map(x => `<th class="rq-n" title="${esc(x.name)}">R${x.n}</th>`).join('')}<th class="rq-n">Points</th><th class="rq-n">Gap</th></tr></thead><tbody>${rows}</tbody></table></div><footer>Points ${esc(c.points.join('-'))} · ties: ${esc(c.tieBreaks.map(x => TIE[x]).join(', '))}</footer>` : K.empty('championship', 'No points yet', 'The table fills when the first round is driven, or when you give the points of a round.')}</div><div class="rq-box"><header><b>Rounds</b></header>${track ? `<div class="rq-scroll"><table class="rq-t"><tbody>${track}</tbody></table></div>` : K.empty('flag', 'No rounds yet', 'Press Change to add the rallies of this season.')}</div>`; // prettier-ignore
  }

  // ---- the editor ----
  /** the points of a round typed as lines: "Name 25" */
  function readScores(text: string, drivers: readonly Row[]): { scores: { driver: string; points: number }[]; problems: string[] } {
    const scores: { driver: string; points: number }[] = [],
      problems: string[] = [],
      flat = (s: unknown) => String(s ?? '').toLowerCase().replace(/\s+/g, ' ').trim(); // prettier-ignore
    for (const l of text.split(/\r?\n/).filter(x => x.trim())) {
      const m = /^(.*?)[\s,;:]+(-?\d+(?:[.,]\d+)?)\s*$/.exec(l),
        d = m && drivers.find(x => [Rec.driverName(x), x.nickname].filter(Boolean).some(n => flat(n) === flat(m[1])));
      if (!m) problems.push(`"${l.trim()}": write a name and the points.`);
      else if (!d) problems.push(`There is no driver "${m[1].trim()}" in the database.`);
      else if (scores.some(s => s.driver === d.id)) problems.push(`${Rec.driverName(d)} is there twice.`);
      else scores.push({ driver: d.id, points: Number(m[2].replace(',', '.')) });
    }
    return { scores, problems };
  }
  const scoresText = (r: Row, drivers: readonly Row[]) => ((r.scores || []) as Row[]).map(s => `${Rec.driverName(drivers.find(d => d.id === s.driver)) || s.driver} ${s.points}`).join('\n'); // prettier-ignore
  async function edit(old: Row | null, lists: Lists): Promise<string | null> {
    const d: Row = structuredClone(old || { name: '', rulebook: Rec.DEFAULT_ID, rounds: [], roster: [] });
    d.rounds = Array.isArray(d.rounds) ? d.rounds : [];
    d.roster = Array.isArray(d.roster) ? d.roster : [];
    const start = JSON.stringify(d);
    // the last round that has entries, for the cars of the list
    const lastRound = (): Row | null => {
      for (const r of [...(d.rounds as Row[])].reverse()) {
        const e = r.event && lists.events.find(x => x.id === r.event);
        if (e && (e.entries || []).length) return e;
      }
      return null;
    };
    // (a place on the list without a car is filled first; a car that is there keeps its number and class)
    const fill = (e: Row) => {
      for (const x of (e.entries as SF.RallyEntry[]).filter(y => y.checkIn !== 'wd')) {
        const mine = (d.roster as Row[]).filter(r => r.driver === x.driverId),
          at = mine.find(r => r.car === x.carId) || mine.find(r => !r.car);
        if (at) Object.assign(at, { car: x.carId, no: at.no || x.no, class: at.class || x.classId });
        else d.roster.push({ driver: x.driverId, from: 1, ...(mine[0]?.from ? { from: mine[0].from } : {}), ...(mine[0]?.team ? { team: mine[0].team } : {}), car: x.carId, no: x.no, class: x.classId }); // prettier-ignore
      }
    };
    const taken = (id: string) => lists.championships.some(c => c.id !== old?.id && (c.rounds || []).some((r: Row) => r.event === id));
    return K.win<string>({
      label: old ? 'Change the championship' : 'New championship',
      cls: 'ru-mid',
      before: async () => JSON.stringify(d) === start || (await Dialog.confirm('Discard your unsaved changes?', { ok: 'Discard changes', cancel: 'Keep editing', danger: true })) === true, // prettier-ignore
      draw() {
        const round = (r: Row, i: number) => {
          const e = lists.events.find(x => x.id === r.event);
          return `<li class="ru-dr"><span class="rq-grp">${i + 1}</span><span class="ru-dn">${e ? `<b>${esc(e.name)}</b><small>${esc(T.day(e.date, true))}</small>` : `${K.input(`round|${i}|name`, r.name || '', `Name of round ${i + 1}`, { hold: `Round ${i + 1}`, max: 80 })}${K.input(`round|${i}|date`, r.date || '', `Date of round ${i + 1}`, { type: 'date' })}`}</span><span class="ru-ud">${K.pick(`round|${i}|event`, [['', 'No rally yet'], ...lists.events.filter(x => x.id === r.event || (!x.simulated && !taken(x.id) && !d.rounds.some((y: Row) => y.event === x.id))).map((x): [string, string] => [x.id, String(x.name)])], r.event || '', `The rally of round ${i + 1}`)}${btn('round-points', (r.scores || []).length ? `Points given (${r.scores.length})` : 'Give points…', { id: String(i), cls: 'sm ghost' })}${btn('round-up', '↑', { id: String(i), cls: 'sm ghost', title: 'Earlier', off: !i })}${btn('round-out', '×', { id: String(i), cls: 'sm ghost', title: 'Take this round out' })}</span></li>`; // prettier-ignore
        };
        const cfg = cfgOf(d, lists),
          carText = (r: Row) => [r.no ? `Car ${r.no}` : '', r.car ? Rec.carName(lists.slotcars.find(c => c.id === r.car)) || 'A car that is gone' : 'No car yet', lists.raceclasses.find(c => c.id === r.class)?.name].filter(Boolean).join(' · '), // prettier-ignore
          typed = [...new Set((d.roster as Row[]).map(r => String(r.team || '')))].filter(t => t && !lists.teams?.some(x => x.id === t)),
          // (a team of the Database, or only a name)
          teamOf = (r: Row, i: number) =>
            !cfg.champ.teams.on
              ? ''
              : cfg.champ.teams.members === 'database'
                ? `<span class="rq-hint">${esc(
                    lists.teams
                      .filter(t => (t.drivers || []).includes(r.driver))
                      .map(t => t.name)
                      .join(', ') || 'In no team'
                  )}</span>`
                : lists.teams?.length
                  ? K.pick(`roster|${i}|team`, [['', 'No team'], ...lists.teams.map((t): [string, string] => [t.id, String(t.name || 'Team')]), ...typed.map((t): [string, string] => [t, t]), ['+', 'Another name…']], r.team || '', 'Team') // prettier-ignore
                  : K.input(`roster|${i}|team`, r.team || '', 'Team', { hold: 'Team', max: 40 }),
          free = lists.drivers.filter(x => !d.roster.some((r: Row) => r.driver === x.id));
        return K.frame({
          eyebrow: 'Championship',
          title: d.name || 'New championship',
          body: `<div class="ru-wb" data-scroll><div class="ss-sheet">${K.row('Name', '', K.input('name', d.name, 'Name', { max: 80, hold: 'Such as Winter Series' }), { cls: 'ru-wide' })}${K.row('Rulebook', `Points ${cfg.champ.points.slice(0, 6).join('-')} · ${cfg.champ.bestN ? `best ${cfg.champ.bestN} count` : 'every round counts'}`, K.pick('rulebook', [[Rec.DEFAULT_ID, 'Default rulebook'], ...lists.rulebooks.filter(r => !Rec.isDefault(r)).map((r): [string, string] => [r.id, String(r.name)])], d.rulebook, 'Rulebook'))}</div><h4 class="ru-g">Rounds</h4>${d.rounds.length ? `<ol class="ru-sorder">${d.rounds.map(round).join('')}</ol>` : '<p class="rq-hint">Add a round for every rally of the season, also those to come.</p>'}<div class="ru-bar ru-gap">${btn('round-add', 'Add a round', { icon: 'plus' })}</div><h4 class="ru-g">Drivers of the championship</h4><p class="rq-hint">Leave it empty and everybody who drives scores. Somebody who is not on the list is a guest. With a car, a number and a class here, the entries of each round are made from this list.</p>${d.roster.length ? `<ul class="ru-sorder">${d.roster.map((r: Row, i: number) => `<li class="ru-dr" data-roster="${i}"><span class="ru-dn"><b>${esc(Rec.driverName(lists.drivers.find(x => x.id === r.driver)) || 'A driver who is gone')}</b><small>${esc(carText(r))}</small></span><span class="ru-ud">${btn('roster-car', r.car ? 'Change the car…' : 'Car and number…', { id: String(i), cls: 'sm ghost' })}${r.car ? btn('roster-more', '+ car', { id: String(i), cls: 'sm ghost', title: 'Another car of this driver' }) : ''}<label class="rq-inline">from round ${K.input(`roster|${i}|from`, r.from || 1, 'From round', { type: 'number' })}</label>${teamOf(r, i)}${btn('roster-out', '×', { id: String(i), cls: 'sm ghost', title: 'Take this driver out' })}</span></li>`).join('')}</ul>` : ''}<div class="ru-bar ru-gap">${free.length ? K.pick('add-driver', [['', 'Add a driver…'], ...free.map((x): [string, string] => [x.id, Rec.driverName(x)])], '', 'Add a driver') : ''}${lastRound() ? btn('roster-fill', 'Take the cars of the last round', { cls: '', title: 'The drivers, cars, numbers and classes of the last rally of this championship that has entries' }) : ''}</div></div>`, // prettier-ignore
          foot: `${btn('close', 'Cancel', { cls: '' })}${btn('ok', 'Save championship', { cls: 'primary' })}`
        });
      },
      hands: w => ({
        async set(name, v) {
          const [what, i, key] = name.split('|');
          if (what === 'roster' && key === 'team' && v === '+') {
            const a = await K.ask({ title: 'A team that is only a name', text: 'It is not in the Database; the points of its drivers are added all the same.', ok: 'Use this name', start: { team: '' }, rows: x => K.row('Name', '', K.input('team', x.team, 'Name of the team', { max: 40 })), check: x => (String(x.team).trim() ? '' : 'Write a name.') }); // prettier-ignore
            if (a) d.roster[Number(i)].team = String(a.team).trim();
            return w.draw();
          }
          if (what === 'round') {
            const r = d.rounds[Number(i)];
            r[key] = v;
            const e = key === 'event' ? lists.events.find(x => x.id === v) : null;
            if (e) Object.assign(r, { name: e.name, date: e.date });
          } else if (what === 'roster') {
            // (the team and the first round are the driver's, also when he is on the list with two cars)
            const to = key === 'from' ? Math.max(1, Math.round(Number(v) || 1)) : v,
              who = d.roster[Number(i)].driver;
            for (const r of d.roster as Row[]) if (r.driver === who) r[key] = to;
          } else if (what === 'add-driver') v && d.roster.push({ driver: v, from: 1 });
          else d[name] = v;
          w.draw();
        },
        async act(name, el) {
          const i = Number(el.dataset.id);
          if (name === 'round-add') d.rounds.push({ name: '', date: '', event: '' });
          else if (name === 'round-out') d.rounds.splice(i, 1);
          else if (name === 'round-up') d.rounds.splice(i - 1, 0, d.rounds.splice(i, 1)[0]);
          else if (name === 'roster-out') d.roster.splice(i, 1);
          else if (name === 'roster-fill') fill(lastRound()!);
          else if (name === 'roster-car' || name === 'roster-more') {
            const r = d.roster[i],
              a = await EventForms.seasonCar({ who: Rec.driverName(lists.drivers.find(x => x.id === r.driver)) || 'Driver', lists, classes: lists.raceclasses.map(c => Rec.classOf(c)), now: name === 'roster-more' ? { car: '', no: null, class: '' } : { car: r.car || '', no: r.no || null, class: r.class || '' } }); // prettier-ignore
            if (!a || (name === 'roster-more' && !a.car)) return;
            const to = { ...r, car: a.car, no: a.no || '', class: a.class };
            if (name === 'roster-more') d.roster.splice(i + 1, 0, to);
            else d.roster[i] = to;
          } else if (name === 'round-points') {
            const a = await K.ask({ title: `Points of round ${i + 1}`, text: 'One driver per line: the name and the points. These count instead of the rally itself; empty it to use the rally again.', ok: 'Save the points', wide: true, start: { text: scoresText(d.rounds[i], lists.drivers) }, rows: x => `<textarea class="rh-reason" data-in="text" rows="10" aria-label="Points">${esc(x.text)}</textarea>`, check: x => readScores(x.text, lists.drivers).problems[0] || '' }); // prettier-ignore
            if (!a) return;
            const { scores } = readScores(a.text, lists.drivers);
            if (scores.length) d.rounds[i].scores = scores;
            else delete d.rounds[i].scores;
          } else if (name === 'ok') {
            if (!String(d.name).trim()) return w.fail('Give the championship a name.');
            const nos = (d.roster as Row[]).filter(r => r.no),
              twice = nos.find((r, n) => nos.findIndex(x => Number(x.no) === Number(r.no)) !== n);
            if (twice) return w.fail(`Car number ${twice.no} is on the list twice.`);
            d.name = String(d.name).trim();
            const { id: _id, ...rec } = d;
            if (old) await api.update('championships', old.id, rec as any); // any: a record of the database
            return w.close(old ? String(old.id) : String(((await api.add('championships', { custom: {}, ...rec } as any)) as Row).id)); // any: as above
          }
          w.draw();
        }
      })
    });
  }
  /** a rally becomes a round: the one at this place in the list (EventWizard.roundOf), which then has the date it is driven on, or a new one at the end (-1) */
  async function link(champId: string, e: { id: string; name: string; date: string }, place: number): Promise<void> {
    const rec = ((await api.list('championships')) as Row[]).find(r => r.id === champId);
    if (!rec) return;
    const list_: Row[] = structuredClone(Array.isArray(rec.rounds) ? rec.rounds : []),
      at = list_[place];
    // (never over a round that has got a rally or points in the meantime)
    if (at && !at.event && !(at.scores || []).length) Object.assign(at, { event: e.id, name: e.name, date: e.date });
    else list_.push({ name: e.name, date: e.date, event: e.id });
    await api.update('championships', champId, { rounds: list_ } as any); // any: a part of a record
  }

  const api_ = { cfgOf, rounds, season, tables, roundState, list, detail, readScores, scoresText, edit, link };
  root.RallySeason = api_;
  if (typeof module !== 'undefined') module.exports = api_;
  return api_;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallySeason: typeof RallySeasonLib;
