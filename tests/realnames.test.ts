'use strict';
// No name of a real championship, club or organisation in what the app shows, brings along or is tested with: every text of the app (comments do not
// count), the sample rally, the hall of the demo, the content packs, the test data and the pages (audit for 1.0, section 4). Names of car makes and
// models are allowed. The Help has a stricter list of its own (help.test.ts). And no text calls a driver, a marshal or the Director he or she: the app does
// not know.
const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');
const { stripTypeScriptTypes } = require('node:module');
const root = [path.join(__dirname, '..'), path.join(__dirname, '..', '..')].find(d =>
  fs.existsSync(path.join(d, 'tools', 'run-tests.cts'))
)!;
const REAL =
  /\b(?:WRC\d?|ERC|WRX|FIA|FIM|IMSA|NASCAR|BTCC|DTM|WEC|KNAF|KNMV|ADAC|DMSB|ACI Sport|FFSA|Motorsport UK|MotoGP|IndyCar|Formula (?:1|One|E)|F1 (?:race|car|team)s?|World Rally|European Rally Champion\w*|Le Mans|Dakar|Monte[- ]Carlo|Rallye|RAC Rally|Safari Rally|Tour de Corse|Acropolis|Rallycross|Red Bull|Ypres)\b/i;
// Texts of the lap race that WP10 changes or removes (its builder knows): this list goes empty then.
const WAITING = /^(?:schema|renderer.editor|tests.screens\.test|tests.weather\.test)\.ts: .*Formula 1/;
/** the texts of a source file: without its comments */
function texts(file: string): string {
  const s = fs.readFileSync(file, 'utf8');
  if (/\.(?:html|css)$/.test(file)) return s.replace(/<!--[\s\S]*?-->|\/\*[\s\S]*?\*\//g, '');
  if (!/\.(?:ts|cts|js|cjs)$/.test(file)) return s;
  const js = /ts$/.test(file) ? stripTypeScriptTypes(s) : s;
  // (a comment is on lines of its own, or after code and a space; a "//" in an address stays)
  return js
    .replace(/^\s*\/\*[\s\S]*?\*\//gm, '')
    .replace(/^\s*\/\/.*$/gm, '')
    .replace(/[ \t]\/\/ .*$/gm, '');
}
function* files(dir: string, ext: RegExp): Generator<string> {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (!/^(?:node_modules|app|\.git|\.tmp-test|out|dist)$/.test(e.name)) yield* files(f, ext);
    } else if (ext.test(e.name) && !/^(?:help|realnames)\.test\.ts$/.test(e.name)) yield f;
  }
}
const found = (list: Iterable<string>): string[] => {
  const out: string[] = [];
  for (const f of list)
    for (const line of texts(f).split('\n')) {
      const m = REAL.exec(line);
      const at = m && `${path.relative(root, f)}: ${line.slice(Math.max(0, m.index - 40), m.index + 60).trim()}`;
      if (at && !WAITING.test(at)) out.push(at);
    }
  return out;
};

test('the check finds a name, and leaves words that only look like one', () => {
  for (const x of ['Subaru Impreza WRC', 'as in Formula 1', 'the FIA rules', 'World Rally car']) assert.match(x, REAL);
  for (const x of ['Subaru Impreza Rally', 'Group B to stage 5', 'press F1', 'commercial', 'Winter Stages', 'the rally car'])
    assert.doesNotMatch(x, REAL);
});
test('no text of the app and none of its pages names one', () => {
  const main = fs
    .readdirSync(root)
    .filter((f: string) => /\.(?:ts|js|html)$/.test(f) && !/\.d\.ts$/.test(f))
    .map((f: string) => path.join(root, f));
  assert.ok(main.length > 20, 'the files of the main process are read');
  assert.deepEqual(found([...main, ...files(path.join(root, 'renderer'), /(?<!\.d)\.(?:ts|js|html|css|json)$/)]), []);
});
test('no content pack, sample, test data and check names one', () => {
  assert.deepEqual(found(files(path.join(root, 'docs'), /\.(?:slotforge-\w+|sfstage|json|csv)$/)), []);
  assert.deepEqual(found(files(path.join(root, 'tools'), /\.(?:ts|cts|cjs|js|json|csv)$/)), []);
  assert.deepEqual(found(files(path.join(root, 'tests'), /\.(?:ts|cts|cjs|js|json|csv)$/)), []);
});
// (a word of a text: the name of a class or an id has a - or a : beside it)
const PERSON = /(?:^|[\s"'`>(])(?:[Hh]e|[Hh]im|[Hh]is|[Hh]imself|[Ss]he|[Hh]ers?|[Hh]erself)(?=[\s.,;!?)<]|$)/,
  // the lap race: these texts go with WP10
  GOES = /^(?:schema|renderer.championshipui|renderer.champpoints|renderer.systemwords)\.ts$/;
test('no text of the app says he or she of a driver, a marshal or the Director', () => {
  for (const x of ['the laps of his team', 'He gets no points', 'if he starts', 'to her.']) assert.match(x, PERSON);
  for (const x of ['id="lib-his"', "her: 'heritage'", 'chq-he', 'the', 'they', 'where', 'this']) assert.doesNotMatch(x, PERSON);
  const main = fs.readdirSync(root).filter((f: string) => /\.(?:ts|js|html)$/.test(f) && !/\.d\.ts$/.test(f)).map((f: string) => path.join(root, f)), // prettier-ignore
    out = [];
  for (const f of [...main, ...files(path.join(root, 'renderer'), /(?<!\.d)\.(?:ts|js|html)$/)]) {
    const name = path.relative(root, f);
    if (GOES.test(name)) continue;
    for (const line of texts(f).split('\n')) {
      const m = PERSON.exec(line);
      if (m) out.push(`${name}: ${line.slice(Math.max(0, m.index - 50), m.index + 50).trim()}`);
    }
  }
  assert.deepEqual(out, []);
});
export type {};
