// Current Help is product guidance, not a historical changelog. Keep it short
// and tied to the names and workflows users see in the application today.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const root = path.join(__dirname, '..');
const Help = require(path.join(root, 'renderer/help.js'));
/** A folder of the Help (Help.folders). */
interface HelpCurTestFolder { id: string; title: string; note: string; body: string }
const plain = (html: string) => html.replace(/<svg[^]*?<\/svg>/g, '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const source = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');
const folders = Help.folders(), folder = (id: string) => folders.find((x: HelpCurTestFolder) => x.id === id);
const words = (id: string) => plain(folder(id).body);

assert.equal(Help.SECTIONS.length, 4, 'Help keeps its four top-level sections');
assert.equal(new Set(folders.map((x: HelpCurTestFolder) => x.id)).size, folders.length, 'every Help folder has a unique id');
assert(folders.every((x: HelpCurTestFolder) => x.title.length > 3 && x.note.length > 5 && /<li>/.test(x.body)), 'every folder has a useful title, note and task-focused content');
assert(folders.every((x: HelpCurTestFolder) => plain(x.body).length < 1400), 'every Help folder stays under the at-a-glance wording cap');

assert(words('results').includes('Provisional') && words('results').includes('Stage matrix'), 'Results explains provisional results and the matrix');
assert(words('charteditor').includes('Charts → Rally Chart') && words('charteditor').includes('Delta Trend') && words('charteditor').includes('never changes a result'), 'Chart Editor explains the design, the widget and that it only shows');
assert(/max time/i.test(words('scoring')) && /tie/i.test(words('scoring')) && /best rounds/.test(words('scoring')), 'Scoring explained says what the page answers');
assert(words('rallies').includes('what still blocks the start') && words('rulebooks').includes('rulebook, then the rally, then the stage'), 'Rally Setup Help follows the pages');
assert(words('run').includes('Jump start') && words('run').includes('Accept'), 'a run is explained from call to result');
assert(words('finalcheck').includes('Publish as final') && words('finalcheck').includes('Unlock'), 'the end of the rally is explained');
assert(words('rallygame').includes('Show only'), 'the game systems are explained');

const all = plain(Help.WELCOME+folders.map((f: HelpCurTestFolder)=>f.body).join(''));
for (const tab of ['Scoring explained', 'Rally Results Screen', 'Timing Hardware', 'Layout Editor']) assert(all.includes(tab), `Help names ${tab}`);
for (const [name, file] of [['Scoring explained', 'renderer/app.js'], ['Rally Results Screen', 'renderer/editor.js']]) assert(source(file).includes(name), `${name} Help points to a current application screen`);

const html = Help.html();
assert(html.includes('data-system="fuel"') && html.includes('data-system="penalty"'), 'an article about one system has its colour');
assert(folders.every((f: HelpCurTestFolder)=>html.includes('data-help-topic="'+f.id+'"')), 'every existing topic is reachable in the navigation');
assert(html.includes('data-help-search') && html.includes('Your first rally'), 'Help opens its searchable first-rally guide');
console.log('Current Help: passed.');
