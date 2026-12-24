const P = require('./pluginpackage'),
  Ruling = require('../renderer/rally/ruling');
class RuleHost {
  // (TypeScript: the fields the methods set, type-only)
  declare runtime: any; // any: the plugin runtime (pluginruntime.ts Runtime): typed, its reads give unknown values (the plugins' replies, a manifest's fields) that this file uses by field
  constructor(runtime: any) {
    // any: the plugin runtime (pluginruntime.ts Runtime): typed, its reads give unknown values (the plugins' replies, a manifest's fields) that this file uses by field
    this.runtime = runtime;
  }
  catalog() {
    return this.runtime
      .list()
      .plugins.filter((p: { manifest: { rules?: { api: number } } }) => p.manifest.rules?.api === 2)
      .map((p: any) => ({
        // any: a plugin as the runtime lists it (pluginruntime.ts list), its manifest's rules read by name
        id: p.manifest.id,
        label: p.manifest.rules.label,
        description: p.manifest.rules.description,
        state: p.state,
        version: p.manifest.version,
        digest: p.digest,
        api: p.manifest.rules.api
      }));
  }
  async prepare(id: unknown) {
    P.ok(typeof id === 'string' && P.id(id), 'Choose a valid rule plugin.');
    const { current } = this.runtime.store.get(id);
    P.ok(current.manifest.rules, 'This plugin does not contribute rules.');
    this.runtime.store.verify(id); // Recheck installed files, not just library metadata.
    return Ruling.snapshot({
      api: 2,
      id,
      name: current.manifest.rules.label,
      version: current.manifest.version,
      digest: current.digest,
      plan: await this.runtime.prepareRule(id)
    });
  }
}
module.exports = { RuleHost };
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
