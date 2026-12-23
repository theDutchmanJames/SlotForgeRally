// Writes the example plugins of a rally as .slotforge-plugin files: node tools/node-ts.cts tools/plugin-examples.cts <folder>. The app does not hold them:
// somebody who wants to make a plugin installs one to try it, and starts from its code (tools/fixtures/rally-*-plugin.cjs).
const fs = require('node:fs'),
  path = require('node:path');
const folder = process.argv[2];
if (!folder) {
  console.error('Give the folder to write the example plugins to.');
  process.exit(1);
}
fs.mkdirSync(folder, { recursive: true });
for (const which of ['display', 'rules']) {
  const pack = require(`./fixtures/rally-${which}-plugin.cjs`).make(),
    file = path.join(folder, `${pack.manifest.id}.slotforge-plugin`);
  fs.writeFileSync(file, JSON.stringify(pack, null, 2));
  console.log(file);
}
export type {}; // (a module of its own)
