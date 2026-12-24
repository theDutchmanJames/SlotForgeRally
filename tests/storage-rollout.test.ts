'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const Rollout=require('../main/storage-rollout'),Activation=require('../main/storage-activation'),Runtime=require('../main/sqlite-runtime'),D=require('../main/db');
function profile(t: import('node:test').TestContext,json=false){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sf-rollout-'));if(json){const d=new D(path.join(dir,'slotforge-rally.json'));d.data.drivers=[{id:'kept',name:'Original'}];d.saveNow();}t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;}
test('fresh installation uses SQLite defaults, persists writes and reopens without JSON',async (t: import('node:test').TestContext)=>{
 const p=profile(t);fs.mkdirSync(path.join(p,'Cache'));const chosen=await Rollout.startup(p);assert.equal(chosen.origin,'new');assert(!fs.existsSync(path.join(p,'slotforge-rally.json')));
 let r=await Runtime.open(chosen.directory,{profileRoot:p});assert.equal(r.lifecycle.settings().theme,'dark');await r.records.add('drivers',{name:'New driver'});await r.lifecycle.shutdown();
 assert.equal((await Rollout.startup(p)).generation,chosen.generation);r=await Runtime.open(chosen.directory,{profileRoot:p});try{assert.equal((await r.records.list('drivers'))[0].name,'New driver');}finally{await r.lifecycle.shutdown();}
});
test('a profile that holds only a JSON database keeps it, untouched and without a question',async (t: import('node:test').TestContext)=>{
 const p=profile(t,true),files=['slotforge-rally.json','slotforge-rally.settings.json'],bytes=files.map(f=>fs.readFileSync(path.join(p,f)));
 assert.equal(await Rollout.startup(p),null);files.forEach((f,i)=>assert.deepEqual(fs.readFileSync(path.join(p,f)),bytes[i]));assert(!fs.existsSync(path.join(p,'sqlite')));
});
for(const phase of ['before-copy','copy-verified','fork-created','working-verified','before-publish','after-publish'])test('fresh installation recovers an abrupt exit at '+phase,async (t: import('node:test').TestContext)=>{
 const p=profile(t),script="require(process.argv[1]).startup(process.argv[2],{checkpoint:p=>{if(p===process.argv[3])process.exit(73)}}).catch(e=>{console.error(e);process.exit(1)});";
 const result=spawnSync(process.execPath,['-e',script,require.resolve('../main/storage-rollout'),p,phase],{stdio:'pipe',windowsHide:true,timeout:30000});assert.equal(result.status,73,String(result.stderr));assert.equal(Activation.canCancel(p),false);
 const published=Activation.selected(p),chosen=await Rollout.startup(p);if(published)assert.equal(chosen.generation,published.generation);assert(!fs.existsSync(path.join(p,'slotforge-rally.json')));
 const r=await Runtime.open(chosen.directory,{profileRoot:p});await r.lifecycle.shutdown();
});
for(const trace of ['slotforge-rally.settings.json','slotforge-rally.damaged-123.json','race-resume.json','sqlite','storage-backend.json'])test('missing JSON with '+trace+' never creates an empty replacement',async (t: import('node:test').TestContext)=>{
 const p=profile(t);fs.writeFileSync(path.join(p,trace),'{}');await assert.rejects(Rollout.startup(p));assert(!fs.existsSync(path.join(p,'sqlite-activation-request.json')));
});
test('new creation refuses legacy data appearing before publication',async (t: import('node:test').TestContext)=>{
 const p=profile(t);await assert.rejects(Rollout.startup(p,{checkpoint:(stage: string)=>{if(stage==='working-verified')fs.writeFileSync(path.join(p,'slotforge-rally.json'),'{}');}}),/Legacy files appeared/);assert.equal(Activation.selected(p),null);assert.equal(fs.readFileSync(path.join(p,'slotforge-rally.json'),'utf8'),'{}');
});
test('null storage metadata never falls back to JSON',async (t: import('node:test').TestContext)=>{
 const p=profile(t,true);
 for(const name of ['storage-backend.json','sqlite-activation-request.json']){fs.writeFileSync(path.join(p,name),'null');await assert.rejects(Rollout.startup(p),/cannot be read/);fs.unlinkSync(path.join(p,name));}
});
