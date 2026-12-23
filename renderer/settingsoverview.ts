// App Settings › Overview (hardware.html §1): the first page of App Settings. On top a band that says whether the rally night is ready, with a small card per
// stage: what times it, its lights, power and marshal button, and its sensor test. Then the pages grouped by task (Look and feel, Rally night, Your data,
// This computer), a tile for each with how it stands in a short line, and a dot when it is set (green) or asks for a look (amber). A card opens the
// Timing Desk, a tile its page. The words are made by tiles(), stageLines() and hall(), pure functions (tested).
const SettingsOverview = (() => {
  const h = (s: string | null | undefined) =>
    String(s === undefined || s === null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  const GROUPS: [string, string, string[]][] = [
    ['Look and feel', 'How the app looks and counts', ['display', 'theme', 'home']],
    ['Rally night', 'What has to work when the stages run', ['hardware', 'director', 'sharing', 'scoring']],
    ['Your data', 'Backups and what you added', ['transfer', 'packs', 'plugins']],
    ['This computer', 'How the app runs here', ['performance', 'updates']]
  ];
  const ICON = {
    display: 'screen',
    theme: 'paint',
    home: 'home',
    hardware: 'timing',
    director: 'director',
    sharing: 'screen',
    scoring: 'balance',
    transfer: 'database',
    packs: 'layers',
    plugins: 'bolt',
    performance: 'gauge',
    updates: 'bell'
  };
  const NAME = {
    display: 'Display and units',
    theme: 'App Theme',
    home: 'Home and club',
    hardware: 'Timing Hardware',
    director: 'Rally Director',
    sharing: 'Share the rally',
    scoring: 'Scoring explained',
    transfer: 'Backups and storage',
    packs: 'Content Packs',
    plugins: 'Plugins',
    performance: 'Performance',
    updates: 'Updates and help'
  };
  const cap = (t: string) => (t ? t[0].toUpperCase() + t.slice(1) : '');
  const plural = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;
  // ---- the stages: each a small card with what times it, its outputs and its test ----
  const clock = (ms: number) => new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  // the lines of a stage card, from the same view as the Timing Desk (stagesources.ts), so both say the same
  function stageLines(v: SF.StageHardware): { text: string; tone: 'ok' | 'warn' | 'bad' | '' }[] {
    const src = v.source,
      d = v.device,
      first = v.issues.find(i => i.level === v.level);
    if (!src || !d) return [{ text: first?.text || 'Nothing times it yet', tone: 'bad' }];
    const by = d.facts.inputs === 'next' ? `Key ${v.key}` : v.stage.type === 'crossover' ? '2 lap lines' : v.roles.length > 1 ? `${v.roles.length} sensors` : 'lap line', // prettier-ignore
      out = d.facts.virtual ? ['lights', 'power'] : (['lights', 'power', 'marshal'] as const).filter(k => src.outputs?.[k]),
      lines: { text: string; tone: 'ok' | 'warn' | 'bad' | '' }[] = [{ text: `${d.name} · ${by}`, tone: 'ok' }];
    if (first && first.code !== 'notTested') lines.push({ text: first.text, tone: v.level === 'bad' ? 'bad' : 'warn' });
    else lines.push({ text: out.length ? cap(out.join(', ')) : 'Lights on the screen, no power', tone: 'ok' });
    if (d.facts.inputs !== 'next' && !d.facts.virtual)
      lines.push(src.tested ? { text: 'Tested ' + clock(src.tested), tone: 'ok' } : { text: 'Not tested yet', tone: 'warn' });
    return lines;
  }
  // is everything timed? the words of the band and of the Timing hardware tile
  function hall(views: SF.StageHardware[]) {
    const n = views.length,
      timed = views.filter(v => v.level !== 'bad').length,
      need = views.filter(v => v.device && v.device.facts.inputs !== 'next' && !v.device.facts.virtual),
      tested = need.length > 0 && need.every(v => v.source?.tested) ? Math.max(...need.map(v => v.source!.tested!)) : 0,
      open = views.filter(v => v.level !== 'ok'),
      word = (v: SF.StageHardware) => {
        const i = v.issues.find(x => x.level === v.level)!;
        return i.code === 'device' || i.code === 'notConnected'
          ? i.text
          : `Stage ${v.stage.stage}: ${i.text[0].toLowerCase() + i.text.slice(1)}`;
      };
    return {
      ready: n > 0 && timed === n,
      line: !n
        ? 'no stages yet'
        : `${timed} of ${n} ${n === 1 ? 'stage' : 'stages'} timed${tested ? `, sensors tested ${clock(tested)}` : ''}`,
      look: [...new Set(open.map(word))]
    };
  }

  // what every tile says. S: the settings; x (all may be missing): { stages: the views of the stages, devices: the names of what is connected,
  // hw: { name, id, device } (the lap race's interface), backups: (api.backupList), plugins, packs, version, lib: { uiScale, times, speed, dist } (the
  // words of the levels) } -> { page: { line, tone: 'ok' | 'warn' | '', note } }
  function tiles(S: SF.Settings | null | undefined, x: any = {}) {
    // any: the facts gather() collects, read with a fallback of {} (every one may be missing: a test gives a few)
    S = S || {};
    const t: Record<string, SF.SettingsTile> = {};
    const L = x.lib || {};
    t.display = {
      line: [L.times, L.dist, L.speed, L.uiScale === '100%' ? '' : L.uiScale].filter(Boolean).join(' · ') || 'times, units and size',
      tone: 'ok'
    };
    t.theme = { line: cap(String(S.theme || 'dark').replace(/-/g, ' ')) + (S.accent ? ' · own accent' : ''), tone: 'ok' };
    t.home = {
      line: [S.appName ? 'own name' : 'the standard name', S.homeHeader ? 'header picture' : '', S.clubLogo ? 'club logo' : '']
        .filter(Boolean)
        .join(' · '),
      tone: 'ok'
    };
    const hw = x.hw || {},
      views: SF.StageHardware[] = x.stages || [];
    if (views.length) {
      const all = hall(views);
      t.hardware = {
        line: (x.devices || []).join(' · ') || 'No device connected',
        tone: all.look.length ? 'warn' : 'ok',
        ...(all.look.length ? { note: all.look[0] + (all.look.length > 1 ? ` (+${all.look.length - 1})` : '') } : {})
      };
    } else
      t.hardware =
        !hw.id || hw.id === 'none'
          ? { line: 'No stages yet', tone: 'warn', note: 'No stage to time yet' }
          : { line: hw.name + (hw.device ? ' · remembered' : ''), ...(hw.device ? { tone: 'ok' } : {}) };
    t.director = S.netPassword ? { line: 'Password set', tone: 'ok' } : { line: 'This computer only' };
    t.sharing = S.netOn ? { line: `On · port ${S.netPort || 8787}`, tone: 'ok' } : { line: 'Off: no phone follows the rally' };
    t.scoring = { line: 'Totals · max time · ties', tone: 'ok' };
    const b = x.backups;
    if (b && Array.isArray(b.list)) {
      const last = b.list.find((y: SF.BackupEntry) => !y.other), // (not one of another installation)
        st = b.status || {};
      const late = st.on && st.next && Date.parse(st.next) < (x.now || Date.now()) - 864e5;
      const bad = st.ok === false;
      t.transfer = {
        line:
          (last
            ? 'Backed up ' +
              String(x.when ? x.when(last.date) : last.date)
                .replace(/^Today/, 'today')
                .replace(/^Yesterday/, 'yesterday')
            : 'No backup yet') + (x.storage ? ' · ' + x.storage : ''),
        tone: bad || !last || late || b.sameDrive ? 'warn' : 'ok',
        note: bad
          ? 'The last backup failed'
          : !last
            ? 'No backup yet'
            : late
              ? 'The automatic backup is late'
              : b.sameDrive
                ? 'The backups are on the same drive'
                : ''
      };
    } else t.transfer = { line: 'Backups, export, import' + (x.storage ? ' · ' + x.storage : '') };
    t.packs = {
      tone: 'ok',
      line: Number.isFinite(x.packs)
        ? x.packs
          ? plural(x.packs, 'pack', 'packs') + ' installed'
          : 'None installed'
        : 'Collections to share'
    };
    t.plugins = {
      tone: 'ok',
      line: Number.isFinite(x.plugins)
        ? x.plugins
          ? plural(x.plugins, 'plugin', 'plugins') + ' installed'
          : 'None installed'
        : 'Extra features'
    };
    t.performance = {
      line: [S.perfLine ? 'line on the race screen' : 'quiet', S.layers === false ? 'one layer' : ''].filter(Boolean).join(' · ')
    };
    t.updates = { line: x.version ? 'Version ' + x.version : 'New versions and help' };
    return t;
  }
  // the band on top: ready for the rally night, and what to look at
  function band(t: Record<string, SF.SettingsTile>, views: SF.StageHardware[] = []) {
    const all = hall(views),
      look = Object.keys(t).filter(k => t[k].tone === 'warn' && !(k === 'hardware' && views.length));
    return {
      ready: all.ready, // (without stages there is no rally to be ready for, also when the lap race has its timing hardware)
      line: views.length ? all.line : 'make your stages and choose what times them',
      look: [...(views.length ? all.look : []), ...look.map(k => t[k].note || (NAME as Record<string, string>)[k])]
    };
  }
  function html(t: Record<string, SF.SettingsTile>, views: SF.StageHardware[] = []) {
    const ico = (n: string) => (typeof Icons !== 'undefined' ? Icons.svg(n, { size: 20, stroke: 1.7 }) : '');
    const b = band(t, views),
      colour = (v: SF.StageHardware) => (typeof StageSources !== 'undefined' ? StageSources.colourOf(v.stage) : v.stage.colour || '');
    return `<div class="so"><header class="gs-head so-hd"><span class="gs-headico">${ico('cog')}</span><div><h2>App Settings</h2><p>Everything about this computer and the hall. The rules of the rally are in Rally Setup.</p></div></header>
      <div class="so-band"><span class="so-pill big ${b.ready ? 'ok' : 'warn'}"><i></i><b>${b.ready ? 'Ready for the rally night' : 'Not ready for the rally night'}</b> · ${h(b.line)}</span>${
        b.look.length
          ? `<span class="so-pill warn"><i></i><b>${plural(b.look.length, 'thing', 'things')} to look at</b> · ${h(b.look.slice(0, 3).join(' · '))}</span>`
          : ''
      }</div>${
        views.length
          ? `<div class="so-ready">${views
              .map(
                v =>
                  `<button type="button" data-so-desk style="--c:${h(colour(v))}"><b><span class="sh-stn sm" style="--c:${h(colour(v))}">${v.stage.stage}</span>${h(v.stage.name)}</b>${stageLines(
                    v
                  )
                    .map(l => `<span class="${l.tone}"><i></i>${h(l.text)}</span>`)
                    .join('')}</button>`
              )
              .join('')}</div>`
          : ''
      }
      ${GROUPS.map(
        ([g, sub, ids]) =>
          `<section class="so-grp"><div class="so-gh"><h3>${h(g)}</h3><small>${h(sub)}</small></div><div class="so-tiles">${ids
            .map(id => {
              const x = t[id] || { line: '' };
              return `<button type="button" class="so-t" data-so-go="${id}"><span class="so-ic">${ico((ICON as Record<string, string>)[id])}</span><b>${h((NAME as Record<string, string>)[id])}</b><small>${h(x.line)}</small>${x.tone === 'warn' && x.note ? `<em>${h(x.note)}</em>` : ''}${x.tone ? `<i class="so-dot ${x.tone}" role="img" aria-label="${x.tone === 'ok' ? 'Set' : 'Look at it'}"></i>` : ''}</button>`;
            })
            .join('')}</div></section>`
      ).join('')}</div>`;
  }
  const stageViews = (S: SF.Settings): SF.StageHardware[] =>
    typeof StageSources !== 'undefined' && StageSources.stages().length ? StageSources.views(S) : [];
  async function gather() {
    const S = (typeof state !== 'undefined' && state.settings) || {};
    const safe = async <T>(f: () => T | Promise<T>, d = null) => {
      try {
        return await f();
      } catch {
        return d;
      }
    };
    const id = typeof Hardware !== 'undefined' ? Hardware.timingChosen(S) : '';
    const hwName =
      typeof Hardware !== 'undefined' ? ((Hardware.TIMING.find(x => x[0] === id) || [])[1] || '').replace(/\s*\(.*\)$/, '') : '';
    const store = api.storageStatus ? await safe(() => api.storageStatus!()) : null;
    const plugins = await safe(() => (api.pluginsList ? api.pluginsList() : null));
    const packs = await safe(() => (api.packsList ? api.packsList() : null));
    return {
      stages: stageViews(S),
      devices:
        typeof Devices !== 'undefined'
          ? Devices.all()
              .filter(d => d.connected)
              .sort((a, b) => Number(a.id === KeyboardDevice.ID) - Number(b.id === KeyboardDevice.ID))
              .map(d => (d.id === KeyboardDevice.ID ? 'keys' : d.name))
          : [],
      hw: { id, name: hwName, device: !!(S.tmDevice || S.dsDevice || Object.keys(S.devices || {}).length) },
      backups: await safe(() => (api.backupList ? api.backupList() : null)),
      when: typeof bvWhen === 'function' ? bvWhen : null,
      storage: store ? (store.backend === 'sqlite' ? 'SQLite' : 'JSON') : '',
      plugins: plugins && Array.isArray(plugins.plugins) ? plugins.plugins.length : NaN,
      packs: packs && Array.isArray(packs.packs) ? packs.packs.length : NaN,
      version: (plugins && plugins.appVersion) || (packs && packs.appVersion) || '',
      lib: {
        uiScale: typeof UiScale !== 'undefined' ? UiScale.levelOf(S.uiScale) + '%' : '',
        times: typeof Speed !== 'undefined' ? Speed.TIME_DP.find(d => d[0] === Speed.timesOf(S).dp)![1] : '',
        speed: typeof Speed !== 'undefined' ? Speed.unitName(Speed.unitOf(S)) : '',
        dist: typeof Speed !== 'undefined' ? (Speed.distUnitOf(S) === 'ft' ? 'feet' : 'metres') : ''
      }
    };
  }
  async function render(box: HTMLElement | null | undefined): Promise<void> {
    if (!box) return;
    const S = (typeof state !== 'undefined' && state.settings) || {};
    const views = stageViews(S);
    box.innerHTML = html(tiles(S, { stages: views }), views);
    const ticket = ((render as typeof render & { n?: number }).n = ((render as typeof render & { n?: number }).n || 0) + 1); // (a count kept on the function: the last drawing wins)
    box.onclick = (ev: MouseEvent) => {
      const b =
        (ev.target as HTMLElement) && (ev.target as HTMLElement).closest
          ? (ev.target as HTMLElement).closest('[data-so-go],[data-so-desk]')
          : null;
      if (!b) return;
      state.settingsSub = b.dataset.soGo || 'hardware';
      if (!b.dataset.soGo) state.hwSub = 'desk';
      renderSettings();
    };
    const x = await gather();
    if (
      ticket !== (render as typeof render & { n?: number }).n ||
      (typeof state !== 'undefined' && state.settingsSub !== 'overview') ||
      box.isConnected === false
    )
      return;
    box.innerHTML = html(tiles(S, x), x.stages);
  }
  return { tiles, stageLines, hall, band, html, render, GROUPS, NAME };
})();
if (typeof module !== 'undefined') module.exports = SettingsOverview;
