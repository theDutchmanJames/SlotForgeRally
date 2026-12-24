const assert=require('node:assert/strict'),C=require('../renderer/widgetcompose'),W=require('../renderer/widgets'),T=require('../renderer/timing'),P=require('../renderer/widgetpreview');
/** An entry of the composer's catalogue (C.catalog): a value a block can show. */
interface WcTestCatalogEntry { key: string; type?: string }
/** A block of a composition (C.clean), the parts the test builds and reads. */
interface WcTestBlock { kind: string; id?: string; children?: WcTestBlock[] }
require('../renderer/rallywidgets.js').register(W);require('../renderer/rallyadapt.js').register(W);
let count=0;const test=(name: string,fn: () => void)=>{fn();count++;console.log('ok '+name);};
/** the sample rally: a car under way on stage 4 */
const night=P.state({});
const text=(composition: unknown,type='textlane')=>({...W.newWidget(type,null,0,0),opt:{composition}});
test('the catalogue is unique, a whole-rally text has only values of the rally, a stage text those too',()=>{const keys=(scope: string)=>C.catalog(scope).map((x: WcTestCatalogEntry)=>x.key),stage=keys('lane'),rally=keys('race');assert.equal(new Set(stage).size,stage.length);for(const k of ['stagename','split1','maxtime','overall','slotleft'])assert(stage.includes(k),k);assert(rally.includes('slotleft'));assert(!rally.includes('split1'));assert(rally.every((k: string)=>stage.includes(k)));for(const k of ['fuelpct','tyrelife','inpit','heat'])assert(!stage.includes(k),k);});
test('limits imported nesting and block count, repairs duplicate ids and rejects unsafe images',()=>{let n: WcTestBlock={kind:'value'};for(let i=0;i<100;i++)n={kind:'row',children:[n]};assert(JSON.stringify(C.clean({root:n})).length<10000);const d=C.clean({root:{kind:'row',children:Array.from({length:100},()=>({kind:'image',id:'same',image:'javascript:alert(1)'}))}});assert.equal(d.root.children.length,79);assert.equal(new Set(d.root.children.map((x: WcTestBlock)=>x.id)).size,79);assert.equal(d.root.children[0].image,'');});
test('typed rules distinguish missing, false and zero; first match wins',()=>{assert(C.test({key:'x',op:'eq',value:'0'},{x:0}));assert(!C.test({key:'x',op:'lt',value:'5'},{x:null}));assert(C.test({key:'x',op:'missing'},{}));assert(C.test({key:'x',op:'eq',value:'false'},{x:false}));assert(!C.test({key:'x',op:'lt',value:'5'},{x:'2 L'}));const n={rules:[{conditions:[{key:'x',op:'eq',value:'0'}],action:'hide'},{conditions:[{key:'x',op:'present'}],action:'text'}]};assert.equal(C.matched(n,{x:0}).action,'hide');});
test('text and rule replacements are escaped and unknown data does not become zero',()=>{const doc={root:{kind:'column',children:[{kind:'value',key:'name'},{kind:'text',text:'<b>{name}</b>'},{kind:'bar',key:'fuelpct'}]}};const h=C.render(doc,{name:'<script>x</script>',fuelpct:null});assert(!h.includes('<script>'));assert(h.includes('&lt;script&gt;'));assert(!h.includes('aria-valuenow'));assert(h.includes('—'));});
test('every template draws the sample rally, in the editor and in a layout',()=>{for(const kind of ['stagecard','timecard','stagetile','matrixrow','podiumstep'])for(const type of ['textlane','textrace']){const w=text(C.freeTemplate(kind),type);assert(W.sampleOf(W.def(type),0,w).includes('wc-root'),kind);const html=T.content(w,night).html;assert(html.includes('wc-root'),kind);assert(!/undefined|NaN/.test(html),kind);}});
test('typed values come from the run on the stage, and what it has not is unavailable',()=>{const v=T.composeValues(night,true);assert.equal(v.stage,4);assert.equal(v.maxtime,120);assert.equal(v.split1,12.1);assert.equal(v.running,true);assert.equal(v.split3,null,'not reached');assert.equal(T.composeValues(night,false).split1,null,'a text for the whole rally has no car');});
test('standard components retain their renderer; texts, boards and buttons are no components',()=>{const w=text({root:{kind:'component',component:'bestlap'}});assert(T.content(w,night).html.includes(T.content(W.newWidget('bestlap',null,0,0),night).html));for(const scope of ['lane','race'])assert(!C.components(scope).some((x: SF.WidgetKind)=>x.button||x.gone||x.type.startsWith('text')||x.type==='leaderboard'));assert(!C.components('race').some((x: SF.WidgetKind)=>x.perLane));});
test('every offered standard component draws in the sample rally',()=>{for(const scope of ['lane','race'])for(const component of C.components(scope)){const html=T.content(text({root:{kind:'component',component:component.type}},scope==='lane'?'textlane':'textrace'),night).html;assert(html.includes('wc-component'),component.type);assert(!/undefined|NaN/.test(html),component.type);}});
test('export/import carries chart dependencies and remaps embedded references',()=>{const DB=require('../main/db'),Transfer=require('../main/transfer'),fs=require('fs'),os=require('os'),path=require('path'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'composer-'));const a=new DB(path.join(dir,'a.json')),b=new DB(path.join(dir,'b.json'));const chart=a.add('chartdesigns',{name:'Trend'}),doc={root:{kind:'component',component:'racechart',options:{chartDesign:chart.id}}},custom=a.add('customwidgets',{name:'Chart card',type:'textrace',composition:doc}),layout=a.add('layouts',{name:'Display',widgets:[{type:'textrace',opt:{composition:doc}}]});const bundle=Transfer.collect(a.data,{customwidgets:[custom.id],layouts:[layout.id]},true);assert.equal(bundle.items.chartdesigns.length,1);Transfer.apply(b,bundle);const id=b.list('chartdesigns')[0].id;assert.notEqual(id,chart.id);assert.equal(b.list('customwidgets')[0].composition.root.options.chartDesign,id);assert.equal(b.list('layouts')[0].widgets[0].opt.composition.root.options.chartDesign,id);});
test('malformed imported nodes, rules and containers cannot crash rendering',()=>{
  for(const doc of [null,[],42,{root:42},{root:[]},{root:{kind:'row',children:{}}},{root:{rules:[null,42,{conditions:{}},{conditions:[null,42]}]}}])
    assert.doesNotThrow(()=>C.render(doc),JSON.stringify(doc));
});
test('non-finite readings are unavailable and never produce invalid meter geometry',()=>{
  for(const value of [NaN,Infinity,-Infinity]){
    assert(C.test({key:'fuelpct',op:'missing'},{fuelpct:value}));
    assert(!C.test({key:'fuelpct',op:'present'},{fuelpct:value}));
    const html=C.render({root:{kind:'gauge',key:'fuelpct'}},{fuelpct:value});
    assert(!html.includes('aria-valuenow'));assert(!html.includes('NaN'));
  }
});
test('every value of the catalogue has the type it says, and a missing one satisfies a missing rule',()=>{
  const v=T.composeValues(night,true);
  for(const f of C.catalog('lane'))assert(v[f.key]==null||typeof v[f.key]===(f.type==='text'?'string':f.type),f.key+' is no '+f.type);
  for(const key of ['split3','pb','late'])assert(C.test({key,op:'missing'},v),key);
});
test('empty icon text can be supplied by a matching rule',()=>{
  const html=C.render({root:{kind:'icon',text:'',rules:[{conditions:[{key:'inpit',op:'eq',value:'true'}],action:'text',text:'PIT OPEN'}]}},{inpit:true});
  assert(html.includes('PIT OPEN'));
});
test('saved picture sets and teams travel with custom widgets, layouts and leaderboard rows',()=>{
  const Transfer=require('../main/transfer'),doc={root:{kind:'row',children:[{kind:'component',component:'avatar',options:{imageSet:'none'}},{kind:'component',component:'tyrelife',options:{imageSet:'pics'}},{kind:'component',component:'teamname',options:{team:'team'}}]}};
  const data={imagesets:[{id:'pics',name:'Tyres',kind:'tyres'}],teams:[{id:'team',name:'Blue',drivers:[]}],customwidgets:[{id:'custom',name:'Custom',composition:doc}],layouts:[{id:'layout',widgets:[{type:'textlane',opt:{composition:doc}}]}],rowdesigns:[{id:'row',widgets:[{type:'textlane',opt:{composition:doc}}]}]};
  for(const entity of ['customwidgets','layouts','rowdesigns']){
    const bundle=Transfer.collect(data,{[entity]:[(data as Record<string, { id: string }[]>)[entity][0].id]});assert.equal(bundle.items.imagesets.length,1);assert.equal(bundle.items.teams.length,1);
    const DB=require('../main/db'),fs=require('fs'),os=require('os'),path=require('path'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'composer-refs-'));
    try{const db=new DB(path.join(dir,'db.json'));Transfer.apply(db,bundle);const row=db.list(entity)[0],copied=entity==='customwidgets'?row.composition:row.widgets[0].opt.composition;
      assert.equal(copied.root.children[0].options.imageSet,'none');assert.equal(copied.root.children[1].options.imageSet,db.list('imagesets')[0].id);assert.equal(copied.root.children[2].options.team,db.list('teams')[0].id);
    }finally{fs.rmSync(dir,{recursive:true,force:true});}
  }
});
test('free canvas geometry, locks and groups survive database export and import',()=>{
  const DB=require('../main/db'),Transfer=require('../main/transfer'),fs=require('fs'),os=require('os'),path=require('path'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'free-transfer-'));
  try{const a=new DB(path.join(dir,'a.json')),b=new DB(path.join(dir,'b.json')),doc=C.freeTemplate('timecard');doc.root.children[0].locked=true;doc.root.children[1].frame.x=34.1234;
    const row=a.add('customwidgets',{name:'Free timing',type:'textlane',composition:doc});Transfer.apply(b,Transfer.collect(a.data,{customwidgets:[row.id]}));assert.deepEqual(b.list('customwidgets')[0].composition,doc);
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
console.log('WIDGET COMPOSER PASSED ('+count+' groups)');
