const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../renderer/plugindisplayclient.js'),'utf8');
/** What the page asks the plugin worker to draw (renderer/plugindisplayclient.js): the field this test reads. */
interface PluginDisplayTestRequest { key: string }
let now=0,calls: { s: unknown; req: PluginDisplayTestRequest[] }[]=[],settle;
const c: import('node:vm').Context={console,Date,performance:{now:()=>now},document:{hidden:true},setInterval:()=>1,PluginDisplay:{},LiveHost:{frame:()=>state.rally},RallyPlugins:{snapshot:(rally: unknown,_us: number,preview: boolean)=>({rally,preview})},api:{pluginDisplayCatalog:async()=>[],pluginDisplayRender:async(s: unknown,req: PluginDisplayTestRequest[])=>{calls.push({s,req});return Object.fromEntries(req.map((r)=>[r.key,{view:{kind:'text',text:r.key}}]));}}};c.window=c;vm.createContext(c);vm.runInContext(source,c);const client=c.PluginDisplayClient;
const req=(key: string,kind='widgets')=>({key,kind,plugin:'test.views',item:'view',lane:0,settings:{}}),state={rally:{at:{us:1},stages:[]}},shown=(key: string)=>client.read(req(key),state);
(async()=>{
 for(let i=0;i<100;i++)client.read(req('same'),state);await client.tick();assert.equal(calls.length,1);assert.equal(calls[0].req.length,1,'100 identical widgets share one worker request');
 client.read(req('private-page','pages'),state);now=500;await client.tick();assert.equal(shown('same').view.text,'same');assert.equal((calls[0].s as { preview: boolean }).preview,false,'the running rally is no preview');
 now=1801;await client.tick();assert.equal(calls.length,2);assert.equal(shown('same'),undefined,'Hidden/unused demands and cache expire');now=3100;await client.tick();calls.length=0;
 for(let i=0;i<40;i++)client.read(req(String(i)),state);now=3300;await client.tick();assert.equal(calls.at(-1)!.req.length,32);assert.match(client.read(req('39'),state).error,/32 distinct/);
 let entered=0;c.api.pluginDisplayRender=async()=>{entered++;return new Promise(r=>{settle=r;});};now=3800;const pending=client.tick();await Promise.resolve();await client.tick();assert.equal(entered,1,'Overlapping refresh skips work');settle!({});await pending;
 assert.equal(client.read(req('0'),{rally:{at:{us:1},stages:[]}}),undefined,'the sample of an editor never shows what the running rally got');
 const say=(error: string)=>{c.api.pluginDisplayRender=async()=>{throw Error("Error invoking remote method 'plugins:displayRender': Error: "+error);};};
 c.api.pluginDisplayRender=async()=>({kept:{view:{kind:'text',text:'There'}}});now=9000;client.read(req('kept'),state);await client.tick();
 say('Display refresh is already in progress.');now=9500;client.read(req('kept'),state);await client.tick();assert.equal(client.read(req('kept'),state).view.text,'There','two rounds too close together change nothing');
 say('Manage plugins in the main app window.');now=10000;client.read(req('kept'),state);await client.tick();assert.equal(client.read(req('kept'),state).error,'Manage plugins in the main app window.','an error without the name of the call');
 console.log('PLUGIN DISPLAY CLIENT PASSED: deduplication, bounded batches, hidden demand expiry, overlap, and the rally apart from the sample.');
})().catch(e=>{console.error(e);process.exitCode=1;});
