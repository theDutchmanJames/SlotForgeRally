/** the display part of a plugin manifest (tools/fixtures/rally-display-plugin.cjs), as the tests break it */
interface DisplayManifestTest {
  api: number;
  widgets: { scope?: string }[];
  pages: { settings: { id: string }[] }[];
  tools: { settings: { default?: unknown }[] }[];
}
/** a node of a plugin's display view (plugindisplay.ts view): text, or a column of nodes */
interface DisplayNodeTest {
  kind: string;
  text?: string;
  children?: DisplayNodeTest[];
}
const assert=require('node:assert/strict'),path=require('node:path'),{fork}=require('node:child_process');
const D=require('../renderer/plugindisplay'),P=require('../main/pluginpackage'),W=require('../renderer/widgets'),T=require('../renderer/timing'),R=require('../renderer/rallyplugins'),RW=require('../renderer/rallywidgets');RW.register(W);require('../renderer/rallyadapt').register(W);
const {Store}=require('../main/pluginstore'),{Runtime}=require('../main/pluginruntime'),{DisplayHost}=require('../main/plugindisplayhost'),{make}=require('../tools/fixtures/rally-display-plugin.cjs');
const pack=P.validate(make());assert.deepEqual(P.validate(pack),pack);
const legacy=make();delete legacy.manifest.display;assert(!Object.hasOwn(P.validate(legacy).manifest,'display'),'Legacy manifest digest has no new default field');
for(const change of [(d: DisplayManifestTest)=>d.widgets.push(d.widgets[0]),(d: DisplayManifestTest)=>d.widgets[0].scope='host',(d: DisplayManifestTest)=>d.api=1,(d: DisplayManifestTest)=>d.pages[0].settings.push({...d.pages[0].settings[0],id:'__proto__'}),(d: DisplayManifestTest)=>d.tools[0].settings[0].default=Infinity]){const p=make();change(p.manifest.display);assert.throws(()=>P.validate(p));}
for(const v of [{kind:'html',text:'<script>'},{kind:'text',text:'a',style:'color:red'},{kind:'bar',value:101},{kind:'line',points:[1]},{kind:'text',text:'x'.repeat(501)}])assert.throws(()=>D.view(v));
let deep: DisplayNodeTest={kind:'text',text:'x'};for(let i=0;i<7;i++)deep={kind:'column',children:[deep]};assert.throws(()=>D.view(deep));
assert(!D.html({kind:'text',text:'<img src=x onerror=alert(1)>'}).includes('<img'));
assert.throws(()=>D.view({kind:'bar',value:1e9,min:1e9,max:1e9}),/positive range/);
const {rally,nowUs}=RW.sampleState(),S={rally,nowUs,layout:{}},snapshot=R.clean(R.snapshot(rally,nowUs,true));
const widget={...W.newWidget('pluginlane',0,0,0),opt:{pluginView:'example.rally-companion/target',plugin_sec_per_m:4,plugin_heading:'My pace'}};
const req=D.request(widget,1);assert.equal(req.settings.sec_per_m,4);assert.match(D.content(widget,S,1).html,/Loading/);assert.match(T.content(widget,S).html,/Loading/);
assert.deepEqual(D.request(JSON.parse(JSON.stringify(widget)),1),req,'Saved layouts retain stable selection and options');
const root=require('./tidy.cts')(path.resolve(__dirname,'../.tmp-test/plugin-display-'+process.pid)),store=new Store(root,'0.1.0');
const DB=require('../main/db'),Transfer=require('../main/transfer'),Packs=require('../main/contentpacks');
const source=new DB(path.join(root,'source.json')),target=new DB(path.join(root,'target.json'));
const layout=source.add('layouts',{name:'Plugin layout',ratioW:10,ratioH:6,widgets:[widget]});
const bundle=Transfer.collect(source.data,{layouts:[layout.id]});Transfer.apply(target,bundle);
assert.deepEqual(target.data.layouts.at(-1).widgets[0].opt,widget.opt,'Export/import preserves plugin selection and settings without installation');
const contentPack=Packs.create(source.data,{layouts:[layout.id]},{id:'test.plugin-layout',name:'Plugin layout',author:'Tests',license:'MIT',version:'1.0.0',minAppVersion:'0.1.0'},[],'0.1.0');assert.deepEqual(contentPack.items.layouts[0].widgets[0].opt,widget.opt);assert(!contentPack.files,'Content sharing contains no executable plugin');
const launch=(init: { dataDir: string })=>{const c=fork(path.resolve(__dirname,'../main/pluginworker.js'),[],{cwd:init.dataDir,stdio:['ignore','pipe','pipe','ipc']});c.postMessage=(m: unknown)=>c.send(m);return c;};
const wait=(ms: number)=>new Promise(r=>setTimeout(r,ms));
(async()=>{const runtime=new Runtime(store,launch),host=new DisplayHost(runtime);try{
 store.install(pack);assert.equal(host.catalog()[0].state,'stopped');await runtime.start(pack.manifest.id);
 const views=await host.render(snapshot,[req]);assert.match(D.content(widget,{...S,rally:{...rally,plugins:views}},1).html,/My pace/);assert.match(D.html(views[req.key].view),new RegExp((rally.stages[0].lengthM*4).toFixed(2)));
 const old={...req,settings:{...req.settings,retired_option:'kept'}};assert(!Object.hasOwn(host.resolve(old).settings,'retired_option'));assert.equal(old.settings.retired_option,'kept','Removed inputs remain available for layout rollback');
 await assert.rejects(()=>host.render(snapshot,[req]),/refresh/);await wait(210);
 const bad={...req,key:'missing',item:'gone'},wrongStage={...req,key:'stage',stage:99};const errors=await host.render(snapshot,[bad,wrongStage]);assert.match(errors.missing.error,/missing/);assert.match(errors.stage.error,/Choose a stage/);
 const tool=await host.tool({plugin:pack.manifest.id,item:'duration',settings:{cars:20,stages:4,stages_at_once:4,sec_per_run:60}});assert.match(D.html(tool),/20 minutes/);assert.throws(()=>host.resolve({...req,settings:{sec_per_m:999}}));
 // Rendering and commands have separate pending requests in one worker.
 const combined=make();combined.manifest.id='test.combined';combined.manifest.commands=[{id:'ping',label:'Ping'}];combined.manifest.display={api:2,widgets:[{id:'slow',label:'Slow async view',scope:'rally'}]};combined.files[combined.entry]=Buffer.from(`exports.commands={ping:()=>'pong'};exports.widgets={slow:async()=>{await new Promise(r=>setTimeout(r,150));return {kind:'text',text:'Ready'};}};`).toString('base64');store.install(combined);await runtime.start(combined.manifest.id);
 const pending=runtime.display(combined.manifest.id,{snapshot,requests:[{kind:'widgets',item:'slow',settings:{},stage:null}]});assert.equal(await runtime.command(combined.manifest.id,'ping'),'pong');assert.equal((await pending)[0].text,'Ready');await runtime.stop(combined.manifest.id);
 await runtime.stop(pack.manifest.id);await wait(210);const stopped=await host.render(snapshot,[req]);assert.match(stopped[req.key].error,/not running/);assert.equal(widget.opt.pluginView,'example.rally-companion/target');
 const hang=make();hang.manifest.id='test.display-timeout';hang.files[hang.entry]=Buffer.from(`exports.widgets={target:()=>new Promise(()=>{}),podium:()=>({kind:'text',text:'ok'})};exports.pages={even:()=>({kind:'text',text:'ok'})};exports.tools={duration:()=>({kind:'text',text:'ok'})};`).toString('base64');store.install(hang);await runtime.start(hang.manifest.id);await assert.rejects(()=>runtime.display(hang.manifest.id,{snapshot,requests:[req]}),/timed out/);assert.throws(()=>runtime.display(hang.manifest.id,{}),/Restart/);assert.equal(runtime.state(hang.manifest.id).state,'running','Async display timeout does not kill the background worker');
 console.log('PLUGIN DISPLAY PASSED: schema, escaping, bounds, saved layouts, snapshots, worker rendering, tools, lifecycle and timeout isolation.');
}finally{await runtime.shutdown();}})().catch(e=>{console.error(e);process.exitCode=1;});
