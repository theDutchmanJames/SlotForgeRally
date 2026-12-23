// Rule plugins in the rulebook editor (SlotForge Rally): the two rules "Stage rules from a plugin" and "Points from a plugin". Choosing one asks the plugin
// once for its rules (main process, at most two seconds) and keeps the answer in the rulebook; the plugin is not needed after that. So this says what a
// plugin does, whether it is still on this computer and whether it would give other rules now. The rules themselves: rally/ruling.ts.
const RulebookPluginLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const K: typeof SetupKitLib = node ? require!('./setupkit.js') : root.SetupKit;
  const { esc } = K;
  type Snapshot = SF.RallyRuleSnapshot;
  /** a rule plugin that is installed; null: not asked yet, or this window cannot ask */
  interface Installed {
    id: string;
    label: string;
    description: string;
    state: string;
    version: string;
    digest: string;
    api: number;
  }
  const PARTS: Record<string, 'stage' | 'points'> = { 'penalties.plugin': 'stage', 'champ.plugin': 'points' };
  const has = (path: string) => Object.hasOwn(PARTS, path);
  const app = () => root.api as SF.Api | undefined;
  let known: Installed[] | null = null;
  /** asks the app which rule plugins there are */
  async function load(): Promise<Installed[] | null> {
    try {
      const all = (await app()?.pluginRuleCatalog?.()) as Installed[] | undefined;
      known = all ? all.filter(p => p.api === 2) : null;
    } catch {
      known = null;
    }
    return known;
  }
  const again = (s: Snapshot, list = known) => list?.find(p => p.id === s.id && p.digest !== s.digest) || null;
  /** what is good to know about the plugin of saved rules: '' when all is as it was */
  function about(s: Snapshot, list = known): string {
    if (!list) return '';
    const p = list.find(x => x.id === s.id);
    if (!p) return 'This plugin is not on this computer. Its rules were kept with the rulebook, so they go on working.';
    return p.digest === s.digest ? '' : `Version ${p.version} is installed now. The rules here are still those of version ${s.version}.`;
  }
  function control(path: string, now: Snapshot | null, off = false, list = known): string {
    const rows = (list || []).map((p): [string, string] => [p.id, `${p.label} ${p.version}${p.state === 'running' ? '' : ' (stopped)'}`]);
    // (the rules that are kept stay in the list as they are, also when the plugin is gone or newer)
    const shown = now ? [...rows.filter(([id]) => id !== now.id), [now.id, `${now.name} ${now.version}`] as [string, string]] : rows;
    return K.pick(path, [['', 'Off'], ...shown], now?.id || '', PARTS[path] === 'stage' ? 'Stage rules from a plugin' : 'Points from a plugin', off || (!now && !rows.length)); // prettier-ignore
  }
  function under(path: string, now: Snapshot | null, off = false, list = known): string {
    if (!now) return list && !list.length ? '<span class="rq-hint">No rule plugin for rallies is installed (App Settings → Plugins).</span>' : ''; // prettier-ignore
    const says = about(now, list),
      newer = !off && again(now, list);
    return `<span class="rq-hint">${esc(now.plan[PARTS[path]].map(r => r.reason).join(' · '))}</span>${says ? `<br><span class="rq-hint">${esc(says)}${newer ? ` ${K.btn('plugin-again', 'Take the rules of ' + newer.version, { id: path })}` : ''}</span>` : ''}`; // prettier-ignore
  }
  /** the rules of a plugin for this rule of the rulebook: asked from the plugin now; an error says why it cannot */
  async function take(path: string, id: string): Promise<Snapshot | null> {
    if (!id) return null;
    const part = PARTS[path];
    let s: Snapshot;
    try {
      s = (await app()!.pluginRulePrepare!(id, null)) as Snapshot;
    } catch (e) {
      // (Electron puts the name of the call before what went wrong)
      throw Error((e as Error).message.replace(/^Error invoking remote method '[^']*': (?:Error: )?/, ''));
    }
    if (!s.plan[part].length) throw Error(part === 'stage' ? 'This plugin has no rules for stage times.' : 'This plugin has no rules for points.'); // prettier-ignore
    return { ...s, plan: part === 'stage' ? { stage: s.plan.stage, points: [] } : { stage: [], points: s.plan.points } };
  }

  const api = { has, load, about, control, under, take };
  root.RulebookPlugin = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RulebookPlugin: typeof RulebookPluginLib;
