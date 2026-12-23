const D = require('./renderer/plugindisplay'),
  Rally = require('./renderer/rallyplugins');
class DisplayHost {
  // (TypeScript: the fields the methods set, type-only; typed later)
  declare busy: boolean;
  declare last: number;
  declare runtime: any; // any: the plugin runtime (pluginruntime.ts Runtime): typed, its reads give unknown values (the plugins' replies, a manifest's fields) that this file uses by field
  constructor(runtime: DisplayHost['runtime']) {
    this.runtime = runtime;
    this.busy = false;
    this.last = 0;
  }
  catalog() {
    return this.runtime.store.state.plugins
      .filter((p: SF.DisplayHostPlugin) => p.current.manifest.display)
      .map((p: SF.DisplayHostPlugin) => ({
        id: p.current.manifest.id,
        name: p.current.manifest.name,
        version: p.current.manifest.version,
        state: this.runtime.state(p.current.manifest.id).state,
        display: p.current.manifest.display
      }));
  }
  resolve(
    r: any // any: untrusted IPC payload (a contribution request, checked here)
  ) {
    if (
      !r ||
      !['widgets', 'pages', 'tools'].includes(r.kind) ||
      Object.keys(r).some(k => !['key', 'plugin', 'item', 'kind', 'lane', 'stage', 'settings'].includes(k))
    )
      throw Error('Unknown contribution kind or field.');
    if (typeof r.plugin !== 'string' || r.plugin.length > 80 || typeof r.item !== 'string' || r.item.length > 40)
      throw Error('Invalid contribution identity.');
    const p = this.runtime.store.get(r.plugin);
    // (r.stage is there: it is drawn in a rally)
    if (r.kind === 'widgets' && r.stage !== undefined && p.current.manifest.display && p.current.manifest.display.api !== 2)
      throw Error('This plugin widget is made for a lap race. It cannot show a rally.');
    const d = p.current.manifest.display?.[r.kind].find((x: { id: string }) => x.id === r.item);
    if (!d) throw Error('Plugin contribution is missing.');
    if (
      r.kind === 'widgets' &&
      ((d.scope === 'lane' && (!Number.isInteger(r.lane) || r.lane < 0 || r.lane > 7)) || (d.scope === 'race' && r.lane !== null))
    )
      throw Error('Widget lane does not match its scope.');
    if (r.kind === 'widgets' && ((d.scope === 'stage' && (!Number.isInteger(r.stage) || r.stage < 1 || r.stage > 40)) || (d.scope === 'rally' && r.stage !== null)))
      throw Error(d.scope === 'stage' ? 'Choose a stage for this plugin widget.' : 'This plugin widget is about the whole rally.'); // prettier-ignore
    const raw = r.settings || {};
    if (typeof raw !== 'object' || Array.isArray(raw)) throw Error('Invalid contribution inputs.');
    const current =
      r.kind === 'widgets'
        ? Object.fromEntries(Object.entries<unknown>(raw).filter(([key]) => d.settings.some((f: { id: string }) => f.id === key)))
        : raw;
    return { ...r, settings: D.inputs(d.settings, current) };
  }
  async render(snapshot: unknown, requests: unknown) {
    if (this.busy || Date.now() - this.last < 200) throw Error('Display refresh is already in progress.');
    if (!Array.isArray(requests) || requests.length > 32) throw Error('Display request limit is 32.');
    const clean = (snapshot as { api?: unknown } | null)?.api === 2 ? Rally.clean(snapshot) : D.cleanSnapshot(snapshot);
    this.busy = true;
    this.last = Date.now();
    try {
      const groups = new Map<string, ReturnType<DisplayHost['resolve']>[]>(),
        result: Record<string, { error?: string; view?: unknown }> = {};
      for (const r of requests) {
        if (typeof r?.key !== 'string' || r.key.length > 4000 || ['__proto__', 'constructor', 'prototype'].includes(r.key))
          throw Error('Invalid display key.');
        if (r.kind === 'tools') throw Error('Tools require an explicit action.');
        try {
          const c = this.resolve(r);
          if (this.runtime.store.get(c.plugin).current.manifest.display.api !== clean.api) throw Error(clean.api === 2 ? 'This plugin page is made for a lap race. It cannot show a rally.' : 'This plugin shows a rally, not a lap race.'); // prettier-ignore
          if (!groups.has(c.plugin)) groups.set(c.plugin, []);
          groups.get(c.plugin)!.push(c);
        } catch (e: unknown) {
          result[r.key] = { error: (e as Error).message };
        }
      }
      await Promise.all(
        [...groups].map(async ([id, items]) => {
          try {
            const views = await this.runtime.display(id, { snapshot: clean, requests: items });
            if (!Array.isArray(views) || views.length !== items.length) throw Error('Plugin returned an incomplete display.');
            items.forEach((r: { key: string }, i: number) => {
              try {
                result[r.key] = { view: D.view(views[i]) };
              } catch (e: unknown) {
                result[r.key] = { error: (e as Error).message };
              }
            });
          } catch (e: unknown) {
            items.forEach((r: { key: string }) => {
              result[r.key] = { error: (e as Error).message };
            });
          }
        })
      );
      if (JSON.stringify(result).length > 128000)
        return Object.fromEntries(
          requests.map(r => [r.key, { error: 'Combined plugin displays exceed 128 KB. Use fewer or simpler widgets.' }])
        );
      return result;
    } finally {
      this.busy = false;
    }
  }
  async tool(
    request: any // any: untrusted IPC payload (a tool request, checked by resolve())
  ) {
    const r = this.resolve({ ...request, kind: 'tools' });
    return D.view(await this.runtime.display(r.plugin, { tool: r }));
  }
}
module.exports = { DisplayHost };
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
