// A plugin package that is made for a lap race (the first interface of the displays or of the rules, as SlotForge Timing has it). SlotForge Rally refuses it;
// the tests and checks install it to see that.
const PARTS = {
  display: {
    display: {
      api: 1,
      widgets: [{ id: 'pace', label: 'Lane pace card', scope: 'lane' }],
      pages: [{ id: 'overview', label: 'Race overview' }],
      tools: []
    }
  },
  rules: { rules: { api: 1, label: 'Club challenge' } }
};
const CODE = `const text = () => ({ kind: 'text', text: 'A lap race' });
exports.widgets = { pace: text };
exports.pages = { overview: text };
exports.rules = () => ({ fuelMultiplier: 2 });`;
/** part: 'display' or 'rules' */
exports.make = (part = 'display') => ({
  format: 'slotforge-code-plugin',
  apiVersion: 1,
  manifest: {
    id: 'example.race-' + part,
    name: 'Race Companion',
    version: '1.0.0',
    author: 'SlotForge API example',
    license: 'MIT',
    minAppVersion: '0.1.0',
    runtime: 'node',
    ...PARTS[part]
  },
  entry: 'index.cjs',
  files: { 'index.cjs': Buffer.from(CODE).toString('base64') }
});
