'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const D=require('../main/db'),Runtime=require('../main/sqlite-runtime'),{migrateCopy}=require('../main/sqlite-migration'),{forkCopy}=require('../main/sqlite-working');
/** The JSON database a test starts from (db.js), the parts a seed changes and the fixture uses. */
interface SqliteAppDb { data: Record<string, unknown[]>; saveNow(): void; writesIdle(): Promise<void> }
async function fixture(t: import('node:test').TestContext,seed: (db: SqliteAppDb) => void=()=>{}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sf-app-')),source=path.join(dir,'source.json'),db: SqliteAppDb=new D(source);db.data.drivers=[{id:'old',name:'Original'}];db.saveNow();
 (seed)(db);db.saveNow();const original=fs.readFileSync(source),profile=path.join(dir,'profile');fs.mkdirSync(profile);fs.writeFileSync(path.join(profile,'sqlite-test-profile.json'),JSON.stringify({format:Runtime.FORMAT,version:1}));
 migrateCopy({source,destination:path.join(dir,'copy')});forkCopy(path.join(dir,'copy'),path.join(profile,'working'));
 const runtime=await Runtime.open(profile);t.after(async()=>{await runtime.lifecycle.shutdown();await db.writesIdle();assert.deepEqual(fs.readFileSync(source),original);fs.rmSync(dir,{recursive:true,force:true});});return {dir,profile,runtime};
}
test('application write adapter preserves editor return shapes, custom fields, media and reopening',async (t: import('node:test').TestContext)=>{
 const {runtime:r,profile}=await fixture(t),repo=r.records,field=await repo.addCustomField('drivers',{label:'Club',type:'text',group:'personal'});
 const row=await repo.add('drivers',{name:'New',avatar:'data:image/png;base64,YWJj',custom:{[field.id]:'Club'},unknown:{x:[{},null]}});assert(row.id);assert.equal(row.custom[field.id],'Club');
 const snapshot=r.client.snapshot;r.client.snapshot=()=>{throw Error('Revision checks must not reconstruct the record.');};
 const patch={name:'Edited',unknown:{keep:1}},save=repo.update('drivers',row.id,patch);patch.unknown.keep=99;assert.equal((await save).unknown.keep,1);r.client.snapshot=snapshot;
 assert.equal((await repo.setCustomFieldGroup('drivers',field.id,'avatar')).group,'avatar');
 await r.lifecycle.updateSettings({theme:'light'});await r.lifecycle.shutdown();
 const reopened=await Runtime.open(profile);try{assert.equal(reopened.lifecycle.settings().theme,'light');assert.equal((await reopened.records.get('drivers',row.id)).avatar,'data:image/png;base64,YWJj');await reopened.records.removeCustomField('drivers',field.id);assert.equal((await reopened.records.get('drivers',row.id)).custom[field.id],undefined);await reopened.records.remove('drivers',row.id);assert.equal(await reopened.records.get('drivers',row.id),null);}finally{await reopened.lifecycle.shutdown();}
});
test('the races and laps of an older version are read by nobody and stay in the file when their driver, car and stage go',async (t: import('node:test').TestContext)=>{
 const {runtime:r,profile}=await fixture(t,(db: SqliteAppDb)=>{db.data.drivers=[{id:'d',name:'Driver'}];db.data.slotcars=[{id:'c',model:'Car'}];db.data.tracks=[{id:'t',name:'Track',length:10}];
  db.data.sessions=[{id:'old',trackId:'t',date:'2026-10-01',standings:[{driverId:'d',carId:'c'}]}];db.data.laps=[{id:'l',sessionId:'old',driverId:'d',carId:'c',trackId:'t',time:1500}];});
 for(const [kind,id] of [['sessions','old'],['laps','l']]){await assert.rejects(r.records.update(kind,id,{time:20}),/supported record type/);await assert.rejects(r.records.remove(kind,id),/supported record type/);await assert.rejects(r.records.add(kind,{}),/supported record type/);}
 for(const [kind,id] of [['drivers','d'],['slotcars','c'],['tracks','t']])await r.records.remove(kind,id);
 await r.lifecycle.shutdown();
 const db=new (require('node:sqlite').DatabaseSync)(path.join(profile,'working','working.sqlite'));
 try{assert.deepEqual(db.prepare("SELECT entity,id FROM records WHERE entity IN ('sessions','laps') ORDER BY entity").all().map((x: { entity: string; id: string })=>x.entity+' '+x.id),['laps l','sessions old']);}finally{db.close();}
});
test('runtime shutdown drains accepted editor writes and refuses new ones',async (t: import('node:test').TestContext)=>{
 const {runtime:r,profile}=await fixture(t);const saves=Array.from({length:12},(_,i)=>r.records.add('tracks',{name:'Track '+i,lanes:2}));const stop=r.lifecycle.shutdown();await assert.rejects(r.records.add('tracks',{name:'Late'}),/shutting down/);await Promise.all([...saves,stop]);
 const other=await Runtime.open(profile);try{assert.equal((await other.records.list('tracks')).length,12);}finally{await other.lifecycle.shutdown();}
});
test('test profile selection refuses normal data, unmarked, packaged and invalid databases',async (t: import('node:test').TestContext)=>{
 const {runtime:r,dir,profile}=await fixture(t);assert.equal(Runtime.validateProfile(profile,path.join(dir,'normal')),fs.realpathSync(profile));
 assert.throws(()=>Runtime.validateProfile(profile,profile),/existing application/);assert.throws(()=>Runtime.validateProfile(profile,path.join(dir,'normal'),true),/packaged/);
 fs.writeFileSync(path.join(profile,'slotforge-rally.json'),'{}');assert.throws(()=>Runtime.validateProfile(profile,path.join(dir,'normal')),/existing application/);fs.unlinkSync(path.join(profile,'slotforge-rally.json'));
 assert.throws(()=>Runtime.validateProfile(dir,path.join(dir,'normal')),/ENOENT/);
 await r.lifecycle.shutdown();fs.writeFileSync(path.join(profile,'working','working.sqlite'),'bad database');await assert.rejects(Runtime.open(profile));assert.equal(fs.readFileSync(path.join(profile,'working','working.sqlite'),'utf8'),'bad database');
});
