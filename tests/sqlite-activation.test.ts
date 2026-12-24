'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const Activation=require('../main/storage-activation'),D=require('../main/db'),Runtime=require('../main/sqlite-runtime');
// The children take 1 to 4 s on a busy computer; the app itself waits up to 10 minutes for its database worker. A child without a code was ended by this limit
// (or by the system), which the message says, instead of only "null instead of 73".
const CHILD_MS=180000;
function stopped(r: { status: number | null; signal: NodeJS.Signals | null; error?: Error; stderr: unknown }){
 assert.equal(r.status,73,r.status===null?'The child did not end by itself: '+[r.signal,r.error?.message].filter(Boolean).join(', '):String(r.stderr));
}
/** the JSON database of the app (db.js) as a fixture's setup fills it: its data, and its settings */
type ActivationDb = SF.JsonDatabaseHandle & { setSettings(patch: object): void; setResume(snapshot: object): void };
function fixture(t: import('node:test').TestContext,setup: (db: ActivationDb) => void=()=>{}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sf-activation-')),db: any=new D(path.join(dir,'slotforge-rally.json'));db.data.drivers=[{id:'driver',name:'Kept'}];db.data.slotcars=[{id:'car',model:'Kept'}];db.saveNow(); // any: a Database of db.js (required untyped)
 setup(db);db.saveNow();const original=fs.readFileSync(db.file);t.after(async()=>{await db.writesIdle();assert.deepEqual(fs.readFileSync(db.file),original);fs.rmSync(dir,{recursive:true,force:true});});return {dir,db};
}
test('activation is explicit, verified, durable and never falls back to legacy JSON',async (t: import('node:test').TestContext)=>{
 const {dir}=fixture(t);assert.equal(await Activation.startup(dir),null);Activation.request(dir);const chosen=await Activation.startup(dir);assert.equal(chosen.backend,'sqlite');
 let r=await Runtime.open(chosen.directory,{profileRoot:dir});await r.records.update('drivers','driver',{name:'SQLite only'});await r.lifecycle.shutdown();
 r=await Runtime.open((await Activation.startup(dir)).directory,{profileRoot:dir});assert.equal((await r.records.get('drivers','driver')).name,'SQLite only');await r.lifecycle.shutdown();
 fs.writeFileSync(path.join(chosen.directory,'working','working.sqlite'),'broken');await assert.rejects(Runtime.open(chosen.directory));assert.equal(Activation.selected(dir).generation,chosen.generation);
 fs.writeFileSync(path.join(dir,'storage-backend.json'),'{broken');await assert.rejects(Activation.startup(dir),/cannot be read/);
});
for(const phase of ['before-copy','copy-verified','fork-created','working-verified','before-publish','after-publish'])test('abrupt activation exit at '+phase+' preserves a recoverable selection',async (t: import('node:test').TestContext)=>{
 const {dir}=fixture(t);Activation.request(dir);
 const script="require(process.argv[1]).startup(process.argv[2],{checkpoint:p=>{if(p===process.argv[3])process.exit(73)}}).then(()=>process.exit(0)).catch(()=>process.exit(1));";
 const result=spawnSync(process.execPath,['-e',script,require.resolve('../main/storage-activation'),dir,phase],{stdio:'pipe',windowsHide:true,timeout:CHILD_MS});stopped(result);
 const published=Activation.selected(dir);assert.equal(!!published,phase==='after-publish');const selected=await Activation.startup(dir);if(published)assert.equal(selected.generation,published.generation);
 const r=await Runtime.open(selected.directory,{profileRoot:dir});try{assert.equal((await r.records.get('drivers','driver')).name,'Kept');}finally{await r.lifecycle.shutdown();}
});
test('invalid requests and escaping selections fail closed without a new database',async (t: import('node:test').TestContext)=>{
 const {dir}=fixture(t);fs.writeFileSync(path.join(dir,'sqlite-activation-request.json'),JSON.stringify({format:Activation.REQUEST,version:9,id:'x'}));await assert.rejects(Activation.startup(dir),/Invalid/);
 fs.writeFileSync(path.join(dir,'storage-backend.json'),JSON.stringify({format:Activation.FORMAT,version:1,backend:'sqlite',generation:'../elsewhere'}));await assert.rejects(Activation.startup(dir),/Unsupported/);assert(!fs.existsSync(path.join(dir,'sqlite')));
});

for(const phase of ['cascade-written','domain-written','before-commit','after-commit'])test('an abrupt exit at '+phase+' in a command of several steps keeps all of it or nothing',async (t: import('node:test').TestContext)=>{
 const {dir}=fixture(t,db=>{db.data.teams=[{id:'team',name:'Team',drivers:['driver','other']}];});Activation.request(dir);const selected=await Activation.startup(dir),work=path.join(selected.directory,'working');
 const command={id:'crash',type:'removeRecord',entity:'drivers',recordId:'driver',expectedRevision:0};
 const file=path.join(dir,'command.json');fs.writeFileSync(file,JSON.stringify(command));
 const script="const S=require(process.argv[1]).WorkingStore,s=new S(process.argv[2],{checkpoint:p=>{if(p===process.argv[4])process.exit(73)}});s.command(JSON.parse(require('fs').readFileSync(process.argv[3])));if(process.argv[4]==='after-commit')process.exit(73);s.close();";
 const result=spawnSync(process.execPath,['-e',script,require.resolve('../main/sqlite-working'),work,file,phase],{stdio:'pipe',windowsHide:true,timeout:CHILD_MS});stopped(result);
 const r=await Runtime.open(selected.directory);try{
  const committed=phase==='after-commit';assert.equal(!!await r.records.get('drivers','driver'),!committed);assert.deepEqual((await r.records.get('teams','team')).drivers,committed?['other']:['driver','other']);
  await r.client.command(command);assert.equal(await r.records.get('drivers','driver'),null);assert.deepEqual((await r.records.get('teams','team')).drivers,['other']);
 }finally{await r.lifecycle.shutdown();}
});
for(const phase of ['copy-verified','fork-created','before-publish','after-publish'])test('restore activation survives exit at '+phase+' and keeps the previous SQLite generation',async (t: import('node:test').TestContext)=>{
 const {dir}=fixture(t);Activation.request(dir);const original=await Activation.startup(dir);let r=await Runtime.open(original.directory);
 const file=path.join(dir,'backup.json');await r.bulk.backup(file,{});await r.records.update('drivers','driver',{name:'After backup'});await r.lifecycle.shutdown();
 await Activation.requestRestore(dir,file,await Activation.digest(file));
 const script="require(process.argv[1]).startup(process.argv[2],{checkpoint:p=>{if(p===process.argv[3])process.exit(73)}}).catch(()=>process.exit(1));";
 const result=spawnSync(process.execPath,['-e',script,require.resolve('../main/storage-activation'),dir,phase],{stdio:'pipe',windowsHide:true,timeout:CHILD_MS});stopped(result);
 const selected=await Activation.startup(dir);assert.notEqual(selected.generation,original.generation);
 r=await Runtime.open(selected.directory);assert.equal((await r.records.get('drivers','driver')).name,'Kept');await r.lifecycle.shutdown();
 r=await Runtime.open(original.directory);assert.equal((await r.records.get('drivers','driver')).name,'After backup');await r.lifecycle.shutdown();
});
test('changed restore input is rejected and changed JSON cannot be activated',async (t: import('node:test').TestContext)=>{
 const {dir,db}=fixture(t);Activation.request(dir);await assert.rejects(Activation.startup(dir,{checkpoint:(p: string)=>{if(p==='working-verified')fs.writeFileSync(db.file,'{}');}}),/changed before activation/);
 // Restore the generated source before the fixture's unchanged-source check.
 db.saveNow();assert.equal(Activation.selected(dir),null);const selected=await Activation.startup(dir),r=await Runtime.open(selected.directory);const file=path.join(dir,'backup.json');await r.bulk.backup(file,{});await r.lifecycle.shutdown();
 const hash=await Activation.digest(file);fs.appendFileSync(file,' ');await assert.rejects(Activation.requestRestore(dir,file,hash),/changed after/);assert.equal(Activation.selected(dir).generation,selected.generation);
});
test('pending changes can be cancelled without removing either database or completed selection',async (t: import('node:test').TestContext)=>{
 const {dir}=fixture(t);Activation.request(dir);assert.equal(Activation.canCancel(dir),true);Activation.cancel(dir);assert.equal(await Activation.startup(dir),null);
 Activation.request(dir);const selected=await Activation.startup(dir);const r=await Runtime.open(selected.directory),file=path.join(dir,'backup.json');await r.bulk.backup(file,{});await r.lifecycle.shutdown();
 await Activation.requestRestore(dir,file,await Activation.digest(file));assert.equal(Activation.canCancel(dir),true);Activation.cancel(dir);assert.equal((await Activation.startup(dir)).generation,selected.generation);assert.equal(Activation.canCancel(dir),false);
 await assert.rejects(Activation.requestRestore(dir,file,await Activation.digest(file),{beforePublish:()=>{throw Error('Race started');}}),/Race started/);assert.equal(Activation.canCancel(dir),false);
});
test('SQLite performance reports describe SQLite',()=>{
 const P=require('../renderer/perf');
 const main=P.cleanMain({database:{backend:'sqlite',physicalBytes:8192,media:{count:2,bytes:4096}}});const report=P.report(null,main,{});assert.match(report,/SQLite storage/);assert.doesNotMatch(report,/Race save: 0|Database file \(1\.61/);
});

test('shutdown drains an accepted save without failing its settings refresh',async (t: import('node:test').TestContext)=>{
 const {dir}=fixture(t);Activation.request(dir);const chosen=await Activation.startup(dir);let r=await Runtime.open(chosen.directory);
 const saving=r.records.add('teams',{name:'Last save'}),closing=r.lifecycle.shutdown();
 const {id}=await saving;await closing;r=await Runtime.open(chosen.directory);try{assert.equal((await r.records.list('teams'))[0].id,id);}finally{await r.lifecycle.shutdown();}
});

test('conversion reconciles already-saved legacy recovery identities on its copy',async (t: import('node:test').TestContext)=>{
 const {dir}=fixture(t,(db: ActivationDb)=>{
  db.data.sessions=[{id:'saved',saveKey:'legacy-run',standings:[]},{id:'other',saveKey:'other-run',standings:[]}];
  db.setResume({v:1,race:{storageRunId:'legacy-run',setup:{id:'race'}},eng:{v:1},phase:'review'});
 });
 const before=fs.readFileSync(path.join(dir,'race-resume.json'));Activation.request(dir);const chosen=await Activation.startup(dir),r=await Runtime.open(chosen.directory);
 try{assert.equal(await r.lifecycle.resume(),null);assert.equal((await r.client.command({id:'still-writes',type:'addRecord',entity:'teams',item:{name:'Team'}})).revision,1);}finally{await r.lifecycle.shutdown();}
 assert.deepEqual(fs.readFileSync(path.join(dir,'race-resume.json')),before);
});
