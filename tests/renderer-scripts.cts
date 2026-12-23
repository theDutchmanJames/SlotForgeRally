'use strict';
// The renderer's scripts as renderer/index.html loads them. Screen tests name the scripts they need ('engine.js', ...);
// expand() puts in front of each one the parts that index.html loads from the folder of the same name (renderer/engine/ for
// engine.js), so a file split into parts needs no change in the tests that use it.
const fs = require('node:fs'),
  path = require('node:path');
const order = [...fs.readFileSync(path.join(__dirname, '..', 'renderer', 'index.html'), 'utf8').matchAll(/<script src="([^"]+)"/g)].map(
  m => m[1]
);
// dialogs.js (the app's own confirm and alert) and lapfacts.js (times and lengths in words) are loaded early by every page, so they come first unless the list names them
const ALWAYS = ['dialogs.js', 'lapfacts.js'];
// a part that was taken out of a script into a file of its own comes right after it
const AFTER: Record<string, string[]> = { 'sound.js': ['racecalls.js'], 'widgetpreview.js': ['lapsample.js'] };
const expand = (list: string[]) => [
  ...ALWAYS.filter(f => order.includes(f) && !list.includes(f)),
  ...list.flatMap((f: string) => {
    const dir = f.replace(/\.js$/, '') + '/';
    return [...order.filter(s => s.startsWith(dir)), f, ...(AFTER[f] || []).filter(x => !list.includes(x))];
  })
];
module.exports = { order, expand };
