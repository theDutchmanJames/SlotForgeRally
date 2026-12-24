// Real Electron runtime, isolated fixture; optionally load storage from an ASAR.
const { app } = require('electron');
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const root = process.argv[2] || path.resolve(__dirname, '../..');
const Client = require(path.join(root, 'main/sqlite-client.js'));
const out = require('./pictures.cjs').folder('sqlite-copy');
fs.mkdirSync(out, { recursive: true });
const dir = fs.mkdtempSync(path.join(out, 'runtime-'));
require('./file-diagnostics.cts')(path.join(dir,'diagnostics.log'),()=>app.exit(1));
app.setPath('userData', path.join(dir, 'profile')); app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const client = new Client(), writer = new Client(), reopened = new Client();
  try {
    const source = path.join(dir, 'copy.json'), destination = path.join(dir, 'bundle');
    fs.writeFileSync(source, JSON.stringify({ version: 1, drivers: [{ id: 'd', name: 'Runtime', custom: { club: 'SlotForge' } }], slotcars:[{id:'car',model:'Runtime car'}] }));
    const report = await client.migrate(source, destination);
    await client.open(destination);
    assert.equal((await client.field('drivers', 'd', ['custom', 'club'])).value, 'SlotForge');
    assert.equal((await client.get('drivers', 'd')).value.name, 'Runtime');
    await client.close();
    const work = path.join(dir, 'working');
    await writer.forkCopy(destination, work); await writer.openWorking(work);
    const Repository=require(path.join(root,'main/sqlite-repository.js')),repository=new Repository(writer);
    await repository.update('drivers','d',{name:'Updated runtime'},{commandId:'edit-driver',expectedRevision:0});
    // the sample rally with its runs, and one run saved again
    await writer.command({ id: 'runtime-import', type: 'importItems', bundle: require('./fixtures/load-rally.cts').bundle('now') });
    const record = (await writer.request('rallyRead', 'run', ['winter-3', 'e7@2'])).run;
    const command = { id: 'runtime-run', type: 'rallyRunSave', save: { saveKey: 'runtime-run', eventId: 'winter-3', run: record } };
    const result = await writer.command(command);
    await writer.close();
    await reopened.openWorking(work);
    assert.deepEqual(await reopened.command(command), result);
    assert.equal((await reopened.changes()).length, 3);
    assert.equal((await reopened.get('drivers','d')).value.name,'Updated runtime');
    const compat=new(require(path.join(root,'main/compatibility-read')).SqliteCompatibilityReads)(reopened);
    const appRecords=new(require(path.join(root,'main/sqlite-app-repository')))(reopened);
    const appTrack=await appRecords.add('tracks',{name:'Packaged editor track',lanes:2});
    assert.equal((await appRecords.update('tracks',appTrack.id,{name:'Edited packaged track'})).name,'Edited packaged track');
    await appRecords.remove('tracks',appTrack.id);assert.equal(await appRecords.get('tracks',appTrack.id),null);
    assert.equal((await compat.list('drivers'))[0].name,'Updated runtime');assert.equal((await compat.choices('drivers'))[0].id,'d');
    const catalogue=await reopened.catalogue('drivers',{limit:1,search:'updated'});
    assert.equal(catalogue.items[0].record.name,'Updated runtime');assert.equal(catalogue.next,null);
    const rally=(kind: string,...args: unknown[])=>reopened.request('rallyRead',kind,args);
    assert.deepEqual((await rally('events')).map((e: { eventId: string })=>e.eventId),['winter-3','winter-2','winter-1']);
    assert.ok((await rally('standingsInput','winter-3')).runs.length>=74);assert.equal((await rally('records')).length>0,true);
    const references=await reopened.referencePage('drivers',{limit:1});
    assert.equal(references.items[0].name,'Updated runtime');
    assert.equal((await reopened.referenceDetails('drivers',['d'],references.revision))[0].name,'Updated runtime');
    const workingRepo=new Repository(reopened);
    const book=await workingRepo.add('rulebooks',{name:'Packaged rulebook'},{commandId:'packaged-rulebook'});
    assert.equal((await reopened.get('rulebooks',book.recordId)).value.name,'Packaged rulebook');
    const Life=require(path.join(root,'main/storage-lifecycle')),lifecycle=await new Life.StorageLifecycle(new Life.SqliteLifecycleBackend(reopened)).initialize();
    await lifecycle.updateSettings({theme:'light',packagedLifecycle:true});
    const hall=require('./fixtures/load-rally.cts').fixture('now').rally.checkpoints[0].snapshot;
    await reopened.request('rallyCheckpoint',null,hall);assert.equal((await rally('checkpoint','winter-3')).eventId,'winter-3');
    assert.equal((await lifecycle.diagnostics()).backend,'sqlite');
    const bulkFile=path.join(dir,'legacy-backup.json');await reopened.exportLegacy(bulkFile);assert.equal(JSON.parse(fs.readFileSync(bulkFile)).data.drivers[0].name,'Updated runtime');
    const snapshot=path.join(dir,'native-backup'),restore=path.join(dir,'native-restore');await reopened.backupSnapshot(snapshot);await reopened.restoreSnapshot(snapshot,restore);
    const restoredClient=new Client();try{await restoredClient.openWorking(restore);assert.equal((await restoredClient.get('drivers','d')).value.name,'Updated runtime');assert.ok((await restoredClient.request('rallyRead','standingsInput',['winter-3'])).runs.length>=74);const restoredLife=await new Life.StorageLifecycle(new Life.SqliteLifecycleBackend(restoredClient)).initialize();assert.equal(restoredLife.settings().packagedLifecycle,true);assert.equal((await restoredClient.request('rallyRead','checkpoint',['winter-3'])).eventId,'winter-3');await restoredLife.shutdown();}finally{await restoredClient.close();}
    await lifecycle.shutdown();
    const activeProfile=path.join(dir,'activation-profile');fs.mkdirSync(activeProfile);fs.copyFileSync(source,path.join(activeProfile,'slotforge-rally.json'));
    const Activation=require(path.join(root,'main/storage-activation'));Activation.request(activeProfile);const selection=await Activation.startup(activeProfile);
    const activated=await require(path.join(root,'main/sqlite-runtime')).open(selection.directory,{profileRoot:activeProfile});
    try{
      assert.equal((await activated.records.get('drivers','d')).name,'Runtime');await activated.records.update('drivers','d',{name:'Activated in ASAR'});
      const intent={id:'packaged-editor-retry',scope:await activated.records.editorScope(),operation:'add',args:['drivers',{name:'Packaged retry'}]};
      const first=await activated.records.editorSave(intent),again=await activated.records.editorSave(intent);
      assert.equal(first.value.id,again.value.id);assert.equal((await activated.records.list('drivers')).filter((d: { name: string })=>d.name==='Packaged retry').length,1);
    }finally{await activated.lifecycle.shutdown();}
    // Verify repair modules and schema preflight from the packaged dependency graph.
    const {WorkingStore}=require(path.join(root,'main/sqlite-working'));
    let repaired=new WorkingStore(path.join(selection.directory,'working'));
    repaired.db.exec('DROP INDEX rally_run_stage; DROP INDEX rally_record_run');repaired.close();
    repaired=new WorkingStore(path.join(selection.directory,'working'));
    assert.equal(repaired.statement('PRAGMA integrity_check').get().integrity_check,'ok');
    assert.equal(repaired.statement("SELECT count(*) n FROM sqlite_master WHERE type='index' AND name IN ('rally_run_stage','rally_record_run')").get().n,2);
    repaired.db.exec('DROP TABLE rally_attempts');repaired.close();
    assert.throws(()=>new WorkingStore(path.join(selection.directory,'working')),(e: { code?: unknown })=>e.code==='STORAGE_STRUCTURE_INVALID');
    fs.writeFileSync(path.join(dir, 'result.json'), JSON.stringify({ passed: true, root, versions: process.versions, report }, null, 2));
    console.log('SQLITE ELECTRON COPY, WRITE ADAPTERS AND DELIVERY ACKNOWLEDGEMENTS PASS: ' + root); require('./qa-completion.cts').complete(); app.exit(0);
  } catch (error) { console.error(error); await Promise.all([client.cancel(), writer.cancel(), reopened.cancel()]); app.exit(1); }
});
