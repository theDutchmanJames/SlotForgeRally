// The three lights of the main menu for a rally (SlotForge Rally): Timing (every stage of the rally and what times it, a line per device), Next (homefacts.ts
// checks) and Network (the live screens, the phones, the backup). Pure: Home gives it what it knows, racecheck.ts draws it.
const RallyCheckLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const T: typeof HallTextLib = node ? require!('../hall/halltext.js') : root.HallText;
  const F: typeof HomeFactsLib = node ? require!('./homefacts.js') : root.HomeFacts;
  type Item = SF.RaceCheckItem;
  const { plural } = T;
  const RANK: Record<string, number> = { bad: 0, warn: 1, ok: 2, off: 3 };
  const sorted = <V extends { level: string }>(l: V[]) => l.sort((a, b) => RANK[a.level] - RANK[b.level]);

  type View = Pick<SF.StageHardware, 'stage' | 'startType' | 'source' | 'device' | 'roles' | 'issues' | 'level' | 'key' | 'keyNow'>;
  /** one line per stage, for the card and its pill. simulated: a stage without a source is timed by the virtual hall */
  function stages(views: readonly View[], simulated = false): SF.HomeCheck[] {
    return views.map(v => {
      const name = `${v.stage.stage} ${v.stage.name}`;
      if (!v.source && simulated) return { level: 'ok', title: `${name} · virtual hall`, sub: 'virtual hall' };
      if (v.level === 'ok')
        return v.device?.facts.inputs === 'next' && !v.device.facts.virtual
          ? { level: 'off', title: `${name} · timed by hand`, sub: `keyboard ${v.key}` }
          : { level: 'ok', title: `${name} · ${v.device!.name}`, sub: v.device!.name };
      const x = v.issues.find(i => i.level === v.level) || v.issues[0],
        fix = x.code === 'notTested' ? { go: 'stagetest', label: 'Test it' } : { go: 'desk', label: 'Timing Desk' };
      return { level: v.level, title: `${name} · ${x.text}`, sub: v.device?.name || '', fix };
    });
  }
  /** the lines of the Timing section: what needs you per stage, what is fine per device */
  function timing(views: readonly View[], simulated = false): Item[] {
    const lines = stages(views, simulated),
      out: Item[] = lines.flatMap((x, i) => {
        if (x.level !== 'bad' && x.level !== 'warn') return [];
        const v = views[i],
          hand = v.keyNow && v.key && v.issues[0]?.code === 'notConnected';
        return [{ ...x, title: `Stage ${x.title}`, sub: hand ? `${v.key} times it by hand until it is back` : '' }];
      }),
      by = new Map<string, number[]>();
    lines.forEach((x, i) => {
      if (x.level === 'ok' || x.level === 'off') by.set(x.sub || '', [...(by.get(x.sub || '') || []), i]);
    });
    for (const [name, list] of by) {
      const inputs = list.flatMap(i => views[i].roles.filter(r => r.where && lines[i].level === 'ok').map(r => ({ text: `S${views[i].stage.stage} ${r.label.toLowerCase()}`, ok: true }))), // prettier-ignore
        start = [...new Set(list.map(i => T.START[views[i].startType]))].join(', '),
        hand = lines[list[0]].level === 'off';
      out.push({
        level: hand ? 'off' : 'ok',
        title: name[0].toUpperCase() + name.slice(1),
        sub: `${list.length > 1 ? 'Stages' : 'Stage'} ${F.list(list.map(i => String(views[i].stage.stage)))} · ${hand ? 'timed by hand' : start}`,
        ...(inputs.length ? { inputs } : {}),
        ...(!hand && !simulated ? { fix: { go: 'stagetest', label: 'Sensor check' } } : {})
      });
    }
    const unreal = views.filter(v => v.device?.imaginary);
    if (unreal.length && !simulated)
      out.push({ level: 'warn', title: `Imaginary cars on ${unreal.length > 1 ? 'stages' : 'stage'} ${F.list(unreal.map(v => String(v.stage.stage)))}`, sub: 'A rally with them never counts for a championship, a record or a personal best', fix: { go: 'desk', label: 'Timing Desk' } }); // prettier-ignore
    const keys = views.filter(v => v.key && !v.keyNow).map(v => v.key);
    if (keys.length && !simulated) out.push({ level: 'ok', title: `Keyboard backup ${keys.length > 1 ? `${keys[0]}–${keys[keys.length - 1]}` : keys[0]}`, sub: 'Start and stop of a stage if a beam fails' }); // prettier-ignore
    return sorted(out);
  }

  interface Net {
    /** sharing on the network is on, its address, and what is wrong with it */
    on: boolean;
    url?: string;
    error?: string;
    password?: boolean;
    /** the live screens that are open */
    screens: string[];
    /** what is wrong with a live screen (livehost.ts) */
    troubles?: { what: string; no: number; monitor?: number }[];
    backup?: SF.AutoBackupStatus | null;
    now: number;
  }
  function network(n: Net): Item[] {
    const out: Item[] = [],
      b = n.backup;
    out.push(
      n.screens.length
        ? { level: 'ok', title: n.screens.join(' · '), sub: 'Live screens', fix: { go: 'live', label: 'Live screens' } }
        : { level: 'off', title: 'No live screen is open', sub: 'The standings and the stages on a second screen', fix: { go: 'live', label: 'Live screens' } }
    ); // prettier-ignore
    for (const t of n.troubles || [])
      out.push({
        level: 'warn',
        title: `Screen ${t.no} ${t.what === 'monitor' ? 'cannot be shown' : t.what === 'page' ? 'did not open' : 'has no stage'}`,
        sub: t.what === 'monitor' ? `Display ${t.monitor ?? ''} is not found; it opens again when the monitor is back` : t.what === 'page' ? 'Switch it off and on to try again' : 'Its layout follows the stage of the screen',
        fix: { go: 'live', label: 'Live screens' }
      }); // prettier-ignore
    if (n.on && n.error) out.push({ level: 'warn', title: 'The network page does not work', sub: n.error, fix: { go: 'connections', label: 'Connections' } }); // prettier-ignore
    else if (n.on) out.push({ level: 'ok', title: 'Shared on the network', sub: [n.url, n.password ? 'Director pages need the password' : 'View only: no password is set'].filter(Boolean).join(' · '), fix: { go: 'qr', label: 'Show QR code' } }); // prettier-ignore
    else out.push({ level: 'off', title: 'Not shared on the network', sub: 'Phones and tablets can follow when it is on', fix: { go: 'connections', label: 'Connections' } }); // prettier-ignore
    if (b?.on && b.ok === false) out.push({ level: 'warn', title: 'The last backup failed', sub: b.error || 'Make a backup now, or see why', fix: { go: 'backup', label: 'Backups' } }); // prettier-ignore
    else if (b?.on && b.lastAt) {
      const at = new Date(b.lastAt).getTime(),
        same = new Date(at).toDateString() === new Date(n.now).toDateString();
      out.push({ level: 'ok', title: `Backup ${same ? '' : T.day(new Date(at).toLocaleDateString('sv-SE')) + ' '}${T.hm(at)}${same ? ' today' : ''}`, sub: 'Made by itself' }); // prettier-ignore
    } else if (b && !b.on) out.push({ level: 'off', title: 'No automatic backup', sub: 'A copy of everything, made by itself', fix: { go: 'backup', label: 'Backups' } }); // prettier-ignore
    return sorted(out);
  }
  /** what is in the database, for the last line */
  const foot = (d: Pick<SF.HomeData, 'drivers' | 'cars' | 'stages' | 'figures'>) =>
    `In the database: ${[plural(d.drivers.length, 'driver'), plural(d.cars.length, 'car'), plural(d.stages.length, 'stage'), ...(d.figures ? [plural(d.figures.rallies, 'rally', 'rallies'), `${d.figures.runs.toLocaleString('en-US')} ${d.figures.runs === 1 ? 'stage run' : 'stage runs'}`] : [])].join(' · ')}`; // prettier-ignore

  const api = { stages, timing, network, foot };
  root.RallyCheck = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallyCheck: typeof RallyCheckLib;
