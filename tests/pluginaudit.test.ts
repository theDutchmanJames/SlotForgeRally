const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const P=require('../main/pluginpackage'),{Store}=require('../main/pluginstore'),Packs=require('../main/contentpacks'),D=require('../renderer/plugindisplay');
const root=require('./tidy.cts')(path.resolve(__dirname,'../.tmp-test/plugin-audit-'+process.pid));fs.mkdirSync(root,{recursive:true});

test('verified package and registry must describe the same plugin',()=>{
 const store=new Store(path.join(root,'metadata'),'1.99.2'),pack=require('../tools/fixtures/rally-display-plugin.cjs').make();store.install(pack);
 const disk=JSON.parse(fs.readFileSync(store.file,'utf8'));disk.plugins[0].current.manifest.name='Altered manifest';fs.writeFileSync(store.file,JSON.stringify(disk));
 const loaded=new Store(store.root,'1.99.2');assert.equal(loaded.error,'');
 assert.throws(()=>loaded.verify(pack.manifest.id),/manifest|metadata/i);
});

test('content-pack rollback cannot change pack identity',()=>{
 const store=new Packs.Store(path.join(root,'packs.json'),'1.99.2');
 const pack={format:Packs.FORMAT,apiVersion:1,manifest:{id:'test.pack',name:'Test',version:'1.0.0',author:'Test',license:'MIT',minAppVersion:'1.99.2'},items:{},themes:[{id:'theme',name:'Theme',colors:require('../renderer/theme').customOf({})}]};
 store.install(pack);store.install({...pack,manifest:{...pack.manifest,version:'1.1.0'}});
 const disk=JSON.parse(fs.readFileSync(store.file,'utf8'));disk.packs[0].previous.manifest.id='another.pack';fs.writeFileSync(store.file,JSON.stringify(disk));
 const loaded=new Packs.Store(store.file,'1.99.2');assert.match(loaded.error,/rollback identity/i);assert.throws(()=>loaded.rollback('test.pack'));
});

test('tool remains locked through display refresh and empty numeric input stays empty',async()=>{
 let callbacks,finish,calls=0,lastRequest;
 const field={value:''},button={disabled:false,dataset:{},hasAttribute:(k: string)=>k==='data-run'},status={},message={},output={innerHTML:''};
 const box: any={ // any: test fake (pluginpages.js gives it its onclick, which the test calls)
 isConnected:true,innerHTML:'',querySelector:(s: string)=>s==='[data-run]'?button:s==='[data-page-runtime]'?status:s==='[data-page-message]'?message:s==='.pd-page-output'?output:field};
 const catalog=[{id:'test.tool',name:'Tool',state:'running',display:{pages:[],tools:[{id:'estimate',label:'Estimate',settings:[{id:'number',type:'number',min:0,max:10,default:1}]}]}}];
 const c: any={ // any: sandbox value (the page of pluginpages.js: the script adds renderPluginPages, the test replaces its parts)
 PluginDisplay:D,PluginDisplayClient:{refresh:async()=>{},catalog:()=>catalog,setPage:(v: { paint(): void })=>callbacks=v},RallyWidgets:{sampleState:()=>({})},LiveHost:{frame:()=>null,nowUs:()=>0},PluginsPage:{field:()=>''},api:{pluginDisplayTool:(r: { settings: Record<string, unknown> })=>{calls++;lastRequest=r;return new Promise(resolve=>{finish=resolve;});}}};vm.createContext(c);
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../renderer/pluginpages.js'),'utf8'),c);await c.renderPluginPages(box);
 assert(box.innerHTML.includes('<span class="pd-kind">Tool</span><h3>Estimate</h3>')&&box.innerHTML.includes('data-state="running">Tool · running')&&box.innerHTML.includes('<div class="pd-sec pd-inputs"><h4 class="pd-k">Inputs</h4>')&&box.innerHTML.includes('<h4 class="pd-k">Result</h4><div class="pd-page-output"'),'2.4.0 Plugin Desk: the head says Tool, the plugin is a status pill, the inputs and the result are boxes');
 const running=box.onclick({target:{closest:()=>button}});callbacks!.paint();
 assert.equal(button.disabled,true,'Refresh must not unlock a pending tool');
 await box.onclick({target:{closest:()=>button}});assert.equal(calls,1);assert.equal(lastRequest!.settings.number,null,'Blank is not numeric zero');
 finish!({kind:'text',text:'Done'});await running;assert.equal(button.disabled,false);assert.match(output.innerHTML,/Done/);
 field.value='1';const again=box.onclick({target:{closest:()=>button}});
 assert(!output.innerHTML.includes('Done'),'A new run clears the previous result');
 await box.onclick({target:{closest:()=>({dataset:{page:'0'},hasAttribute:()=>false})}});callbacks!.paint();assert(button.disabled);
 finish!({kind:'text',text:'Old page result'});await again;assert(!output.innerHTML.includes('Old page result'),'Returning to a page must not insert an obsolete run');
 c.api.pluginDisplayTool=async()=>{throw Error('Tool failed');};await box.onclick({target:{closest:()=>button}});assert(!button.disabled);assert.match(output.innerHTML,/Tool failed/);
 c.LiveHost.frame=()=>({});callbacks!.paint();assert(button.disabled,'The lock of a running rally still applies after a tool finishes');
});

test('a timing plugin is refused with a clear message: Rally times with its own interfaces only',()=>{
 const pack=require('../tools/fixtures/rally-display-plugin.cjs').make();pack.manifest.timing={api:1,label:'Sensors',channels:2,inputs:['lap'],outputs:[],simulation:true};
 assert.throws(()=>P.validate(pack),/does not support timing plugins/);
});
