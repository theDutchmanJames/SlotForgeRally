// The example plugins of a rally (tools/fixtures) in this process: their manifest as the app reads it, and what their functions give.
const { validate } = require('../../../main/pluginpackage.js');
function example(which: 'rules' | 'display') {
  const pack = validate(require(`../../../tools/fixtures/rally-${which}-plugin.cjs`).make(), '0.1.0'),
    settings = Object.fromEntries(pack.manifest.settings.map((f: { id: string; default: unknown }) => [f.id, f.default])),
    module = { exports: {} as any }; // any: what a plugin exports
  new Function('module', 'exports', 'require', Buffer.from(pack.files[pack.entry], 'base64').toString())(module, module.exports, require);
  return { pack, exports: module.exports, plan: (more: object = {}) => module.exports.rules({ settings: { ...settings, ...more } }) };
}
module.exports = { example };
export type {}; // (a module of its own)
