// The audit trail (SlotForge Rally): every change of tonight in words: when, which stage, what kind, which car, before and after, who and why. The same
// lines are in the window of Hall Control and on paper. Text only.
const AuditTrailLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const T: typeof HallTextLib = node ? require!('./halltext.js') : root.HallText;
  type Line = SF.RallyAuditEntry;
  type Scene = Pick<SF.HallScene, 'event' | 'entry' | 'results' | 'cfg'>;
  const { esc } = T;
  type Small = {
    stageShown?: string | null;
    penalties?: string[];
    waived?: string[];
    pts?: number;
    label?: string;
    status?: string | null;
    [x: string]: unknown;
  };

  // what the Director or the desk changed on a result (the rest of the trail is the hall's own log)
  const CHANGES = ['typeTime', 'editTime', 'penalty', 'bonus', 'removePenalty', 'setStatus', 'void', 'restore', 'recalculate', 'undo', 'restart', 'dnf', 'dropPenalty', 'addDamage', 'weather']; // prettier-ignore
  const isChange = (a: Line) => CHANGES.includes(a.action);
  const TAGS: Record<string, [string, string]> = {
    typeTime: ['mn', 'Typed'],
    editTime: ['ed', 'Edited'],
    setStatus: ['mx', 'Status'],
    void: ['vd', 'Void'],
    restore: ['vd', 'Put back'],
    recalculate: ['ed', 'Worked out'],
    undo: ['vd', 'Undo'],
    accept: ['vd', 'Accepted'],
    jumpStart: ['pn', 'Jump start'],
    startWas: ['ed', 'First pass'],
    breakdown: ['mx', 'Breakdown'],
    dnf: ['pn', 'DNF'],
    restart: ['vd', 'Restart'],
    marshalStop: ['pn', 'Marshal'],
    hallStop: ['pn', 'Hall stop'],
    override: ['ed', 'Override'],
    dropPenalty: ['vd', 'Dropped'],
    serviceCard: ['ed', 'Service'],
    addDamage: ['pn', 'Damage'],
    weather: ['ed', 'Weather'],
    pluginPointsOff: ['ed', 'Points'],
    pluginPointsOn: ['ed', 'Points'],
    pointsGiven: ['ed', 'Points'],
    pointsOff: ['ed', 'Points'],
    pointsOn: ['ed', 'Points']
  };
  // 'missedStageRun' → 'Missed stage run'
  const plain = (action: string) => action.replace(/([a-z])([A-Z])/g, (_, a: string, b: string) => `${a} ${b.toLowerCase()}`).replace(/^./, c => c.toUpperCase()); // prettier-ignore
  const small = (v: unknown): Small => (v && typeof v === 'object' ? (v as Small) : {});
  // the penalty that is in one list and not in the other: '+5.00 Jump start'
  const penaltyOf = (a: Small, b: Small) => (a.penalties || []).find(p => !(b.penalties || []).includes(p)) || '';
  // the line of a rule plugin that was taken off (or, undone, put back): it is not a penalty of the run itself
  const waivedOf = (a: Small, b: Small) => (b.waived || []).find(p => !(a.waived || []).includes(p)) || '';
  const seconds = (p: string) => (/^[+-][\d.:]+/.exec(p)?.[0] || '').replace(/\.00$/, '').replace('-', '−');

  function tag(a: Line): [string, string] {
    const before = small(a.before),
      after = small(a.after);
    if (a.action === 'penalty' || a.action === 'bonus') return [a.action === 'bonus' ? 'ed' : 'pn', `${seconds(penaltyOf(after, before)) || (a.action === 'bonus' ? 'Bonus' : 'Penalty')} s`]; // prettier-ignore
    if (a.action === 'removePenalty') {
      const w = waivedOf(before, after),
        s = seconds(w || penaltyOf(before, after));
      return ['pn', w && !s ? 'Penalty' : `${s.replace('+', '−') || '−'} s`];
    }
    if (a.action === 'setStatus') return ['mx', String(after.status || 'Status')];
    return TAGS[a.action] || ['vd', plain(a.action)];
  }
  // a service card: 'new set, 18 L, repairs suspension'
  function cardWords(v: unknown, sc: Scene): string {
    const c = small(v) as Partial<SF.RallyServiceCard>;
    const does = [c.tyres && c.tyres !== 'keep' ? sc.cfg.game.tyres.table[c.tyres]?.label || c.tyres : 'same tyres', c.fuelL ? `${c.fuelL} L` : '', c.repair?.length ? `repairs ${c.repair.join(', ')}` : '', ...Object.entries(c.levels || {}).map(([p, n]) => (n ? `mends ${p} by ${n}` : `leaves ${p} broken`))].filter(Boolean).join(', '); // prettier-ignore
    return c.auto ? `automatic: ${does}` : does;
  }
  // what happened, without when and where
  /** one decision on several stages is undone as one: which stages */
  const stagesBack = (stages: readonly number[]) =>
    stages.length > 1 ? `\n\nThis was one decision: stages ${stages.join(', ')} are all put back.` : '';
  function words(a: Line, sc: Scene): string {
    const e = sc.entry(a.entryId),
      before = small(a.before),
      after = small(a.after),
      now = a.runId ? sc.results.find(r => r.runId === a.runId) : null,
      shown = (x: Small) => x.stageShown ?? null,
      from = shown(before),
      to = shown(after),
      move = from !== to && to ? (from ? `${from} → ${to}` : to) : '';
    const what: Record<string, string> = {
      typeTime: `${move || to || ''} (M)`,
      removePenalty: `${(waivedOf(before, after) || penaltyOf(before, after)).replace(/^([+-][\d.:]+) (.*)$/, (_, s: string, l: string) => `${l.toLowerCase()} ${seconds(s)} s`)} removed`,
      pluginPointsOff: `points of a plugin taken off: ${before.label || ''}`,
      pluginPointsOn: `points of a plugin count again: ${after.label || ''}`,
      pointsGiven: `${(after.pts ?? 0) < 0 ? '−' : '+'}${Math.abs(after.pts ?? 0)} championship points`,
      pointsOff: `championship points taken off: ${before.label || ''}`,
      pointsOn: `championship points count again: ${after.label || ''}`,
      ...(a.action === 'undo' && waivedOf(after, before) ? { undo: `${waivedOf(after, before)} counts again` } : {}),
      penalty: `${penaltyOf(after, before)}${move ? ` · ${move}` : ''}`,
      bonus: `${penaltyOf(after, before)}${move ? ` · ${move}` : ''}`,
      dropPenalty: `${before.label || 'Penalty'} +${before.sec ?? 0} s dropped`,
      serviceCard: cardWords(a.after, sc),
      addDamage: `${after.part} level ${after.levels}`,
      weather: `slot ${after.slot}: ${plain(String(before.weather)).toLowerCase()} → ${plain(String(after.weather)).toLowerCase()}`,
      void: from ? `${from} voided` : 'run voided'
    };
    const rerun = a.action === 'void' && now?.marks?.R && now.status ? `re-run ${T.resultText(now, sc.cfg.timing)} (R)` : '';
    return [e ? `Car ${e.no}` : '', what[a.action] ?? move, a.reason, rerun].filter(Boolean).join(' · ');
  }

  // newest first; all: also the hall's own log (accepts, calls, slots)
  const lines = (audit: readonly Line[], all = false) => audit.filter(a => all || isChange(a)).slice().reverse(); // prettier-ignore
  function table(audit: readonly Line[], sc: Scene, all = false): string {
    const list = lines(audit, all);
    if (!list.length) return '<p class="muted">Nothing has been changed tonight.</p>';
    return `<table class="rh-sheet rh-audit"><tbody>${list
      .map(a => {
        const s = sc.event.stages.find(x => x.stage === a.stage),
          [cls, word] = tag(a);
        return `<tr${a.undoneBy ? ' class="rh-undone" title="Undone"' : ''}${a.runId ? ` data-run="${esc(a.runId)}"` : ''}><td class="rh-n">${T.hm(a.wall)}</td><td>${s ? T.tile(s, 'sm') : ''}</td><td><span class="rh-tag rh-${cls}">${esc(word)}</span></td><td>${esc(words(a, sc))}</td><td class="muted">${esc(a.by)}</td></tr>`;
      })
      .join('')}</tbody></table>`;
  }
  // the trail as a page of its own, for the PDF
  function paper(audit: readonly Line[], sc: Scene): string {
    const rows = lines(audit).reverse().map(a => `<tr${a.undoneBy ? ' style="text-decoration:line-through;color:#777"' : ''}><td>${T.hm(a.wall)}</td><td>${esc(a.stage ? `${a.stage} ${sc.event.stages.find(s => s.stage === a.stage)?.name || ''}` : '')}</td><td>${esc(tag(a)[1])}</td><td>${esc(words(a, sc))}</td><td>${esc(a.by)}</td></tr>`).join(''); // prettier-ignore
    return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Audit trail</title><style>body{font:11pt "Segoe UI",system-ui,sans-serif;color:#111;margin:14mm}h1{font-size:18pt;margin:0}p{margin:2mm 0 6mm;color:#555}table{width:100%;border-collapse:collapse}th,td{text-align:left;vertical-align:top;padding:2mm;border-bottom:1px solid #ccc}th{font-size:8pt;text-transform:uppercase;letter-spacing:.1em;color:#555}</style></head><body><h1>Audit trail</h1><p>${esc(sc.event.name)} · ${esc(T.day(sc.event.date, true))} · every change of a result, with its reason</p><table><thead><tr><th>Time</th><th>Stage</th><th>What</th><th>Change</th><th>By</th></tr></thead><tbody>${rows || '<tr><td colspan="5">Nothing was changed.</td></tr>'}</tbody></table></body></html>`;
  }

  const api = { CHANGES, isChange, tag, words, stagesBack, lines, table, paper };
  root.AuditTrail = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var AuditTrail: typeof AuditTrailLib;
