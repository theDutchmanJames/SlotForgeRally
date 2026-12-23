'use strict';
// "First club night", the two sheets to print (renderer/nightsheet.ts): the names on it are names on the screen, the keys are the real ones, and it says what the Help says.
const test: typeof import('node:test') = require('node:test');
const assert: typeof import('node:assert/strict') = require('node:assert/strict');
const fs: typeof import('node:fs') = require('node:fs');
const path: typeof import('node:path') = require('node:path');
const root = path.join(__dirname, '..');
const Night = require('../renderer/nightsheet.js');
const Help = require('../renderer/help.js'),
  View = require('../renderer/helpview.js');
const lines = [...Night.BEFORE, ['During', Night.DURING] as const, ...Night.WRONG].flatMap(([, x]) => x);
const norm = (s: string) => s.replace(/&amp;/g, '&').replace(/&gt;/g, '>').replace(/’|\\'/g, "'").toLowerCase();
const files = (dir: string): string[] =>
  fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap(e =>
      e.isDirectory()
        ? files(path.join(dir, e.name))
        : /\.(ts|js|html)$/.test(e.name) && !/^(help|nightsheet)/.test(e.name)
          ? [path.join(dir, e.name)]
          : []
    );

test('a name in bold is a name on the screen, or a key', () => {
  const screens = norm(files(path.join(root, 'renderer')).map(f => fs.readFileSync(f, 'utf8')).join('\n')); // prettier-ignore
  for (const l of lines)
    for (const m of l.matchAll(/<b>([^<]+)<\/b>/g))
      for (const name of m[1].split(' → ')) assert(/^(F\d|[A-Z]|Shift\+\w+)$/.test(name) || screens.includes(norm(name)), name);
});
test('the keys are those of Hall Control', () => {
  const src = fs.readFileSync(path.join(root, 'renderer/hall/hallkeys.js'), 'utf8'),
    help = Help.folders().find((t: { id: string }) => t.id === 'hallkeys').body as string;
  for (const [k] of Night.KEYS) {
    if (/^[A-Z]$/.test(k)) assert(src.includes(`'${k}'`), k);
    assert(help.includes(`<b>${k}</b>`) || (k === 'Ctrl+1 to 5' && help.includes('<b>Ctrl+5</b>')), k + ' stands in the Help too');
  }
});
test('two sheets, without a date, a script or an address; the Help offers them in its two articles about the night', () => {
  for (const mono of [false, true]) {
    const html = Night.html({ mono });
    assert.equal(html.match(/<main class="ns/g)?.length, 2);
    assert(!/<script|https?:|undefined|\[object/.test(html.replace(/http:\/\/www\.w3\.org\S+/g, '')));
    for (const h of ['A few days before', 'During the rally', 'Danger on a track', 'The app or the computer stops'])
      assert(html.includes(h), h);
  }
  const v = View.create({ folders: Help.folders, WELCOME: Help.WELCOME });
  for (const id of ['firstnight', 'wrongnight', 'hallkeys']) {
    v.select(id);
    assert.equal(v.html().includes('data-help-nightsheet'), id !== 'hallkeys', id);
  }
  const page = fs.readFileSync(path.join(root, 'renderer/index.html'), 'utf8');
  assert(page.indexOf('racereport.js') < page.indexOf('nightsheet.js'));
});
