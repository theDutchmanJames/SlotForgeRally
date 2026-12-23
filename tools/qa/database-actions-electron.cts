const {app}=require('electron'),fs=require('fs'),path=require('path'),assert=require('node:assert/strict');
const out=path.resolve(__dirname,'../../.tmp-test/database-actions-out'),data=path.resolve(__dirname,'../../.tmp-test/database-actions-'+process.pid);
fs.mkdirSync(out,{recursive:true});fs.mkdirSync(data,{recursive:true});app.setPath('appData',data);app.disableHardwareAcceleration();
let done=false,step='start';const wait=(ms: number)=>new Promise(r=>setTimeout(r,ms)),timer=setTimeout(()=>{console.error('DATABASE ACTIONS: out of time, after: '+step);app.exit(1);},240000);
app.on('browser-window-created',(_: Electron.Event,win: Electron.BrowserWindow)=>{win.hide();win.webContents.on('did-finish-load',async()=>{
 if(done||!win.webContents.getURL().endsWith('index.html'))return;done=true;const run=(code: string)=>win.webContents.executeJavaScript('(async()=>{'+code+'})()');
 try{
  await wait(300);win.setContentSize(1280,900);await run(`window.qaErrors=[];addEventListener('error',e=>qaErrors.push(e.message));addEventListener('unhandledrejection',e=>qaErrors.push(String(e.reason)));`);
  const entities=await run('return [...COPY_SETUP_ENTITIES];');
  for(const entity of entities){step='copy '+entity;
   await run(`window.seed={...Object.fromEntries(state.schema['${entity}'].fields.filter(f=>f.default!==undefined).map(f=>[f.key,f.default])),name:'Club setup',track:'track-reference',custom:{note:'Retained'},auditNested:{items:[1,2,3]}};window.original=await api.add('${entity}',seed);window.originalJSON=JSON.stringify(original);state.tab='setup';state.setupSub='fuel';await render();`);
   for(const mode of ['list','grid']){
    await run(`state.settings.dbView=state.settings.setupView='${mode}';await mountManager(document.getElementById('setupmgr'),'${entity}');const b=document.querySelector('[data-copy="'+original.id+'"]');if(!b)throw Error('Missing Copy: ${entity}/${mode}');await document.getElementById('setupmgr').onclick({target:b});`);
    const info=await run(`const rows=await api.list('${entity}'),copy=rows.find(x=>x.name==='Club setup (${mode==='list'?'copy':'copy 2'})');if(!copy)throw Error('Copy missing from saved list');if(!document.querySelector('[data-edit="'+copy.id+'"]'))throw Error('Copy missing from screen');const expected={...original,id:copy.id,name:copy.name};if(JSON.stringify(copy)!==JSON.stringify(expected))throw Error('Copy changed fields');await api.update('${entity}',copy.id,{name:copy.name+' edited',auditNested:{items:[99]}});const source=(await api.list('${entity}')).find(x=>x.id===original.id);if(JSON.stringify(source)!==originalJSON)throw Error('Source changed');await api.update('${entity}',copy.id,{name:'Club setup (${mode==='list'?'copy':'copy 2'})'});return {id:copy.id,source:original.id};`);
    assert.notEqual(info.id,info.source);
   }
  }
  await run(`state.setupSub='fuel';await render();`);await wait(80);fs.writeFileSync(path.join(out,'copy-fuel.png'),(await win.webContents.capturePage()).toPNG());
  for(const width of [480,760]){
   win.setMinimumSize(0,0);win.setContentSize(width,900);await wait(60);
   assert(await run(`return [...document.querySelectorAll('.gcard .row button')].every(b=>{const r=b.getBoundingClientRect(),c=b.closest('.gcard').getBoundingClientRect();return r.left>=c.left+10&&r.right<=c.right-10;});`),'copy actions fit narrow cards');
  }
  win.setContentSize(1280,900);
  for(const entity of ['tracks','drivers','slotcars']){step='order '+entity;
   await run(`for(const n of ['Zulu','Car 10','Car 2','alpha'])await api.add('${entity}',${entity==='slotcars'?' {brand:n,manufacturer:"Test",model:"GT"}':' {name:n,lanes:2}'});state.tab='database';state.sub='${entity}';await render();window.storedOrder=(await api.list('${entity}')).map(x=>x.id).join();`);
   for(const mode of ['list','grid']){
    await run(`state.settings.dbView='${mode}';await mountManager(document.getElementById('subview'),'${entity}');`);
    const names=await run(`return [...document.querySelectorAll('#subview [data-view]')].map(x=>x.getAttribute('aria-label').replace(/^View /,''));`);
    assert.deepEqual(names,entity==='slotcars'?['alpha Test GT','Car 2 Test GT','Car 10 Test GT','Zulu Test GT']:['alpha','Car 2','Car 10','Zulu']);
    assert(await run(`return (await api.list('${entity}')).map(x=>x.id).join()===storedOrder;`),'view sorting changed persisted order');
    assert(await run(`return !document.querySelector('#subview [data-copy]');`),'database records must not get setup Copy action');
   }
  }
  await run(`state.sub='drivers';await render();`);await wait(80);fs.writeFileSync(path.join(out,'alphabetical-drivers.png'),(await win.webContents.capturePage()).toPNG());
  // (SlotForge Rally) the forms of the rally records, used as a person does: a stage with its sensors, a car, a rulebook copied from the built-in one, a rally
  await run(`window.put=(sel,v)=>{const el=document.querySelector('#dlg '+sel)||document.querySelector('dialog[open] '+sel);if(!el)throw Error('Missing '+sel);if(el.type==='checkbox')el.checked=!!v;else el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));};
   window.press=sel=>{const b=document.querySelector('dialog[open] '+sel);if(!b)throw Error('Missing '+sel);b.click();};
   window.save=async()=>{const f=document.querySelector('dialog[open] #frm');f.dispatchEvent(new Event('submit',{cancelable:true}));for(let i=0;i<40&&document.querySelector('dialog[open] #frm');i++)await new Promise(r=>setTimeout(r,50));const e=document.querySelector('dialog[open] #err');if(e&&document.querySelector('dialog[open] #frm'))throw Error('Not saved: '+e.textContent);};`);
  const shot=async(name: string)=>{step=name;await wait(150);fs.writeFileSync(path.join(out,name+'.png'),(await win.webContents.capturePage()).toPNG());};
  // (a stage has an editor of its own: renderer/library/librarystages.ts)
  await run(`state.tab='database';state.sub='tracks';await render();openForm('tracks',null);
   window.there=async sel=>{for(let i=0;i<60;i++){const el=document.querySelector('#subview '+sel);if(el)return el;await new Promise(r=>setTimeout(r,50));}throw Error('Missing '+sel);};
   window.fill=async(sel,v)=>{const el=await there(sel);if(el.type==='checkbox')el.checked=!!v;else el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));};
   await fill('[data-f="name"]','Quarry Climb');(await there('[data-type="pointToPoint"]')).click();await fill('[data-f="length"]','9.8');await fill('[data-f="splits"]','2');await fill('[data-split="1"]','Bridge');await fill('[data-f="ownMax"]',true);await fill('[data-f="max"]','60');`);
  await shot('stage-editor');
  assert.deepEqual(await run(`return [...document.querySelectorAll('#subview .lib-roles tbody tr')].map(x=>x.cells[0].textContent.trim()).slice(0,4);`),['Start','Split 1','Bridge','Finish']);
  await run(`(await there('[data-do="save"]')).click();for(let i=0;i<80&&!(await api.list('tracks')).some(x=>x.name==='Quarry Climb');i++)await new Promise(r=>setTimeout(r,50));`);await wait(300);
  const stage=await run(`return (await api.list('tracks')).find(x=>x.name==='Quarry Climb');`);
  assert.deepEqual([stage.type,stage.length,stage.splits,stage.splitNames,stage.overrides],['pointToPoint',9.8,2,['','Bridge'],{'run.maxTimeSec':60}]);
  await run(`state.sub='slotcars';await render();openForm('slotcars',null);put('[id="f-manufacturer"]','Ford');put('[id="f-model"]','Escort Mk2');put('[id="f-raceClass"]','classic');put('[id="f-firstRallied"]','1975');put('[id="f-rearAxleMm"]','57.4');press('[data-pick="rtr"]');press('[data-rf="setups"] [data-ra="more"]');put('[data-rf="setups"] [data-rv="0.name"]','Snow');`);await shot('car-form');await run('await save();');
  const car=await run(`return (await api.list('slotcars')).find(x=>x.model==='Escort Mk2');`);
  assert.deepEqual([car.raceClass,car.firstRallied,car.rearAxleMm,car.rtr,car.setups[0].name],['classic',1975,57.4,'yes','Snow']);
  // a rulebook and a rally are opened by Find, on their own pages in Rally Setup (not in a plain form); the rally is made with the wizard
  await run(`window.until=async(f,what)=>{for(let i=0;i<100;i++){const x=await f();if(x)return x;await new Promise(r=>setTimeout(r,60));}throw Error('Not in time: '+what);};
   window.hit=async sel=>{(await until(()=>{const l=[...document.querySelectorAll('dialog[open] '+sel)];return l.pop()||[...document.querySelectorAll('.ru '+sel)].pop();},sel)).click();await new Promise(r=>setTimeout(r,250));};
   window.type=async(sel,v)=>{const el=await until(()=>document.querySelector('dialog[open] '+sel),sel);el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));await new Promise(r=>setTimeout(r,150));};
   window.find=async(t,action)=>{document.dispatchEvent(new KeyboardEvent('keydown',{key:'k',ctrlKey:true,bubbles:true}));const inp=await until(()=>document.querySelector('.mb-find-box:not([hidden]) input'),'Find');inp.value=t;inp.dispatchEvent(new Event('input',{bubbles:true}));const row=await until(()=>[...document.querySelectorAll('.mb-find-box [id^="mb-fo"]')].find(x=>x.querySelector('.n').textContent.trim()===t),'Find: '+t);if(!action)return row.click();row.dispatchEvent(new MouseEvent('mousemove',{bubbles:true}));(await until(()=>{const b=[...document.querySelectorAll('.mb-find-box [data-act]')].find(x=>x.textContent.includes(action));if(!b)row.dispatchEvent(new MouseEvent('mouseover',{bubbles:true}));return b;},'Find: '+action)).click();};
   await api.add('rulebooks',{...RallyRecords.DEFAULT_RECORD(),id:undefined,builtin:undefined,name:'Short nights'});await api.add('drivers',{name:'Jeroen Bakker van den Heuvel'});state.tab='home';await render();`);
  await run(`await find('Short nights');await until(()=>document.querySelector('dialog[open]')?.textContent.includes('Short nights'),'the editor of the rulebook');if(document.querySelector('#dlg[open]'))throw Error('the plain form of a rulebook');await type('[data-in="run.maxTimeSec"]:not([data-by])','90');`);await shot('rulebook-form');
  await run(`await hit('[data-do="ok"],dialog[open] [data-do="save"]');await until(()=>!document.querySelector('dialog[open]'),'the rulebook is saved');`);
  assert.deepEqual(await run(`const r=(await api.list('rulebooks')).find(x=>x.name==='Short nights');return RallyRecords.differences(r).map(d=>[d.path,d.to]);`),[['run.maxTimeSec',90]]);
  await assert.rejects(run(`await api.update('rulebooks','default',{name:'x'});`),/built in/);
  await run(`openForm('events',null);await type('[data-in="name"]','Club Night 4');await type('[data-in="date"]','2027-01-26');await hit('[data-do="next"]');await hit('.ru-plist button');await hit('[data-do="next"]');await hit('[data-do="add"]');await hit('[data-in="driverId"]');await hit('[data-in="carId"]');`);await shot('rally-entry');
  await run(`await hit('[data-do="ok"]');await hit('[data-do="next"]');await hit('[data-do="next"]');await hit('[data-do="create"]');await until(()=>!document.querySelector('dialog[open]'),'the rally is made');state.tab='home';await render();await find('Club Night 4','Open the rally');await until(()=>document.querySelector('.ru')?.textContent.includes('What still blocks the start'),'the page of the rally');if(document.querySelector('dialog[open]'))throw Error('the plain form of a rally');`);
  const rally=await run(`const r=(await api.list('events')).find(x=>x.name==='Club Night 4');return {row:(await api.rallyEvents())[0],event:(await api.rallyEvent(r.id)).event};`);
  assert.deepEqual([rally.row.name,rally.row.state,rally.event.stages[0].name,rally.event.stages[0].lengthM,rally.event.entries[0].classId,rally.event.groups.length,rally.event.rotation.slots],['Club Night 4','setup','Quarry Climb',9.8,'classic',1,1]);
  await assert.rejects(run(`await api.remove('tracks','${stage.id}');`),/used in "Club Night 4"/);
  await shot('rallies-list');
  // Re-read the saved records through the main-process API.
  assert(await run(`return (await api.list('tyrewearsystems')).length===3;`));
  assert.deepEqual(await run('return qaErrors'),[]);
  fs.writeFileSync(path.join(out,'results.json'),JSON.stringify({passed:true,checks:['eight setup types copied in List and Cards/Grid','unique IDs and copy names','all saved fields and links retained','editing a copy leaves original unchanged','tracks, drivers and slotcars A–Z in both views','stored record order unchanged','a stage, a car, a rulebook and a rally made with their forms','no runtime errors']},null,2));
  console.log('DATABASE ACTIONS ELECTRON PASS');clearTimeout(timer);app.quit();
 }catch(e){console.error(e);fs.writeFileSync(path.join(out,'failure.png'),(await win.webContents.capturePage()).toPNG());app.exit(1);}
});});require('../../main');
