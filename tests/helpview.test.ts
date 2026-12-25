const assert=require('node:assert/strict'),Help=require('../renderer/help'),V=require('../renderer/helpview');
const v=V.create({folders:Help.folders,WELCOME:Help.WELCOME}),topics=Help.folders(),ids=v.groups.flatMap((g: HelpGroup)=>g.ids);
/** a group of topics of the help view (helpview.js create: groups) */
interface HelpGroup { id: string; ids: string[] }
assert.equal(topics.length,81,'(81: with what works on which timing hardware, and the late start; Racers choose on their phone; the articles of SlotForge Rally, Practice and My racing; what explained a lap race is gone) all current topics');assert(ids.includes('statistics'));assert(ids.includes('rallyboard')&&!ids.includes('slotforgemega'));assert(!ids.includes('swapseats'));assert(!ids.includes('solo'));assert(!ids.includes('phidget'));assert(!ids.includes('paddock'));assert(!ids.includes('dscapture'));assert(ids.includes('sqlitestorage'));assert.equal(new Set(ids).size,ids.length);assert.deepEqual([...ids].sort(),topics.map((t: { id: string })=>t.id).sort());
for(const t of topics){assert(v.search(t.title).some((x: { id: string })=>x.id===t.id),'search reaches '+t.id);assert(v.select(t.id));assert(v.html().includes(t.body),'full article is available: '+t.id);}
assert.equal(v.select('not-a-topic'),false);assert(v.select('start-guide'));assert(v.html().includes('Your first rally'));
assert.equal(v.search('Stage highlights')[0].id,'laphighlights');assert(v.search('flash').some((t: { id: string })=>t.id==='laphighlights'));
assert.deepEqual(v.search('re-run').map((x: { id: string })=>x.id),v.search('re run').map((x: { id: string })=>x.id));assert(v.search('DS-200b').some((x: { id: string })=>x.id==='hardware'),'search includes body content');
assert.equal(v.search('no_such_topic_9273').length,0);assert.equal(v.search(' ').length,0);
v.state.query='<img src=x onerror=alert(1)>';assert(!v.html().includes('<img'));assert(v.html().includes('&lt;img'));assert(!v.html().includes('undefined'));
const sample=JSON.stringify(Help.SECTIONS);v.select('corrections');assert(v.state.opened.has('hall'));v.state.articleOpened.add('corrections');assert(v.html().includes('Typing and correcting a time'));assert.equal(JSON.stringify(Help.SECTIONS),sample);
assert.deepEqual(V.ROUTES.rulebooks,{tab:'setup',setupSub:'rulebooks'});assert.equal(V.ROUTES.unknown,undefined);
// Event delegation must ignore unrelated and forged controls, and copy routes.
let dest: Record<string, string> | undefined;const box: SF.ScreenTestBox={innerHTML:'',querySelectorAll:()=>[]};v.render(box,{onNavigate:(d: Record<string, string>)=>{dest=d;}});box.onclick({target:{closest:()=>null}});box.onclick({target:{}});
box.onclick({target:{closest:()=>({dataset:{helpRoute:'unknown'}})}});assert.equal(dest,undefined);
box.onclick({target:{closest:()=>({dataset:{helpRoute:'rulebooks'}})}});
Promise.resolve().then(()=>{assert.deepEqual(dest,V.ROUTES.rulebooks);dest!.setupSub='wrong';assert.equal(V.ROUTES.rulebooks.setupSub,'rulebooks');console.log('Help view: all topics, grouping, full-content search, escaping, state and navigation passed.');});

for(const id of ['paddock','paddockcatalogue','paddockfiles','trackbuilder'])assert(!v.groups.some((g: HelpGroup)=>g.ids.includes(id)));


for(const id of ['paddockhistory','paddockhistorical','paddockhistoryuploads'])assert(!v.groups.some((g: HelpGroup)=>g.ids.includes(id)));
