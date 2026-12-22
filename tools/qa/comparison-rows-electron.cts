// Exercise the actual renderer and persistence with isolated app data.
const {app,dialog}=require('electron'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const out=path.resolve(__dirname,'../../../outputs/comparison-rows'),data=path.resolve(__dirname,'../../.tmp-test/comparison-rows-'+process.pid);
fs.mkdirSync(out,{recursive:true});fs.mkdirSync(data,{recursive:true});app.setPath('appData',data);app.disableHardwareAcceleration();
require('./qa-completion.cts').preventRelaunch(app);require('./file-diagnostics.cts')(path.join(data,'diagnostics.log'),()=>app.exit(1));
dialog.showErrorBox=(t: string,m: string)=>{console.error(t,m);app.exit(1);};
let done=false;const wait=(ms: number)=>new Promise(r=>setTimeout(r,ms)),timer=setTimeout(()=>app.exit(1),120000);
app.on('browser-window-created',(_: Electron.Event,win: Electron.BrowserWindow)=>{win.hide();win.webContents.on('did-finish-load',async()=>{
 if(done||!win.webContents.getURL().endsWith('index.html'))return;done=true;
 const run=(code: string)=>win.webContents.executeJavaScript('(async()=>{'+code+'})()');
 const shot=async (name: string)=>fs.writeFileSync(path.join(out,name+'.png'),(await win.webContents.capturePage()).toPNG());
 try{
  await wait(350);win.setMinimumSize(0,0);win.setContentSize(1440,1000);
  await run(`window.qaErrors=[];addEventListener('error',e=>qaErrors.push(e.message));addEventListener('unhandledrejection',e=>qaErrors.push(String(e.reason)));
   const track=await api.add('tracks',{name:'Slotrace Circuit',lanes:2});window.qaBase={track:track.id,sessionType:'race',raceBy:'laps',laps:65,name:'Saturday Club Grand Prix'};
   for(const [field,entity] of [['fuelRules','fuelrules'],['penaltySystem','penaltysystems'],['damageSystem','damagesystems'],['tyreWear','tyrewearsystems'],['weather','weathersystems']]){
    const row=await api.add(entity,{...Object.fromEntries(state.schema[entity].fields.filter(f=>f.default!==undefined).map(f=>[f.key,f.default])),name:'Club '+field});qaBase[field]=row.id;
   }
   window.qaSetup=await api.add('racesetups',qaBase);
   await api.add('racesetups',{name:'Free Practice',track:track.id,sessionType:'practice'});
   await api.add('racesetups',{...qaBase,name:'Heats — the evening session',sessionType:'heats'});
   await api.add('racesetups',{name:'Solo evening',track:track.id,sessionType:'solo'});
   state.settings.setupView='grid';state.tab='setup';state.setupSub='setups';setupFilter='all';await render();`);
  await wait(150);
  const themes=await run(`return Theme.THEMES.filter(x=>x[0]!=='custom').map(x=>x[0]);`),report=[];
  for(const theme of [...themes,'custom-dark','custom-light']){
   await run(`state.settings.theme=${JSON.stringify(theme.startsWith('custom')?'custom':theme)};state.settings.customColors=${JSON.stringify(theme==='custom-light'?{bg:'#f2f5f3',panel:'#ffffff',ink:'#15251c',muted:'#52675a',line:'#bccbbf',accent:'#397352'}:{bg:'#141522',panel:'#23243a',ink:'#f5edff',muted:'#b0acc9',line:'#41435e',accent:'#bb9be8'})};applyTheme();await render();await document.fonts.ready;`);
   for(let attempt=0;attempt<100&&!await run(`return document.querySelectorAll('.rscards>.rscard').length===4&&document.querySelectorAll('.rs-systems').length===2;`);attempt++)await wait(20);
   const palette=await run(`return [...document.querySelectorAll('.rscards>.rscard')].map(c=>[...c.querySelectorAll('.rs-systems>.rs-system')].map(b=>b.title));`);
   assert(palette.some((names: string[])=>names.length===5)&&palette.some((names: string[])=>!names.length),theme+' a card names the systems of its setup, and a setup without says so');report.push({theme,palette});
   await shot(theme);
   // Initial Add/Edit colour and live switches use the same theme palette as cards.
   for(const editing of [false,true]){
    await run(`openForm('racesetups',${editing?'qaSetup':'null'},${editing?'undefined':"{sessionType:'practice'}"});`);
    assert.equal(await run(`return document.getElementById('frm').dataset.sessionKind;`),editing?'race':'practice','initial form session');
    const name=await run(`return document.getElementById('f-name').value;`);
    for(const kind of ['practice','heats','solo','race']){
     await run(`document.querySelector('#frm button[data-kind="${kind}"]').click();`);
     await wait(60); // Let Electron paint the new session before capturing its visual state.
     assert(await run(`return document.getElementById('frm').dataset.sessionKind==='${kind}';`),theme+' '+kind+' the open form follows the kind');
     assert.equal(await run(`return document.getElementById('f-name').value;`),name,'colour update retains input');
     if(editing&&['dark','light'].includes(theme)&&['practice','race'].includes(kind))await shot('edit-'+theme+'-'+kind);
    }
    await run(`dlg.close();`);
   }
  }
  await run(`state.settings.theme='dark';applyTheme();await render();`);
  let lastColumns=5;
  for(const width of [2560,2400,1920,1800,1440,1200,1199,900,600,420]){
   win.setContentSize(width,1000);await wait(90);
   const geometry=await run(`const cards=[...document.querySelectorAll('.rscards>.rscard')];return {width:innerWidth,scroll:document.documentElement.scrollWidth,cards:cards.map(c=>{const r=c.getBoundingClientRect();return {left:r.left,right:r.right,buttons:[...c.querySelectorAll('button')].map(b=>{const q=b.getBoundingClientRect();return {left:q.left,right:q.right,height:q.height,overflow:b.scrollWidth>b.clientWidth+1};})};})};`);
   assert(geometry.scroll<=geometry.width+1,JSON.stringify(geometry));
   assert(geometry.cards.every((c: {left: number; right: number; buttons: {left: number; right: number; overflow: boolean}[]})=>c.left>=0&&c.right<=width&&c.buttons.every((b)=>b.left>=c.left&&b.right<=c.right&&!b.overflow)),width+' card contents fit');
   const columns=await run(`return getComputedStyle(document.querySelector('.rscards')).gridTemplateColumns.split(' ').length;`);assert(columns<=lastColumns&&(width>420||columns===1),width+' responsive card columns: '+columns);lastColumns=columns; // (fewer on a narrower window, one on a phone)
   assert(await run(`const rows=new Map();for(const card of document.querySelectorAll('.rscards>.rscard')){const r=card.getBoundingClientRect(),footer=card.querySelector('.rsactions').getBoundingClientRect(),key=Math.round(r.top);if(!rows.has(key))rows.set(key,[]);rows.get(key).push({height:r.height,footer:footer.bottom});}return [...rows.values()].every(row=>row.every(x=>Math.abs(x.height-row[0].height)<1&&Math.abs(x.footer-row[0].footer)<1));`),width+' equal card heights and aligned actions within each row');
   await shot('width-'+width);
   if(width===420){await run(`document.querySelector('.rscards').scrollIntoView();`);await wait(40);await shot('card-420');await run(`scrollTo(0,0);`);}
  }
  win.setContentSize(1440,1000);
  await run(`await document.getElementById('setupmgr').onclick({target:document.querySelector('[data-rsf="practice"]')});`);
  assert.equal(await run(`return document.querySelectorAll('.rscards>.rscard').length;`),1,'filter');
  await run(`await document.getElementById('setupmgr').onclick({target:document.querySelector('[data-rsf="all"]')});await document.getElementById('setupmgr').onclick({target:document.querySelector('[data-copy="'+qaSetup.id+'"]')});`);
  assert(await run(`window.qaCopy=(await api.list('racesetups')).find(x=>x.name===qaSetup.name+' (copy)');return qaCopy&&qaCopy.id!==qaSetup.id&&qaCopy.fuelRules===qaSetup.fuelRules;`),'independent copy keeps links');
  await run(`const asked=document.getElementById('setupmgr').onclick({target:document.querySelector('[data-del="'+qaCopy.id+'"]')});for(let i=0;i<50&&!document.querySelector('dialog.appdlg[open]');i++)await new Promise(r=>setTimeout(r,20));[...document.querySelectorAll('dialog.appdlg[open] button')].pop().click();await asked;`);await wait(80);
  assert(await run(`return !(await api.list('racesetups')).some(x=>x.id===qaCopy.id);`),'delete copied setup');
  await run(`await document.getElementById('setupmgr').onclick({target:document.getElementById('vlist')});`);
  assert(await run(`return !!document.querySelector('#setupmgr table')&&state.settings.setupView==='list';`),'table alternative');
  await run(`await document.getElementById('setupmgr').onclick({target:document.getElementById('vgrid')});await document.getElementById('setupmgr').onclick({target:document.querySelector('[data-edit="'+qaSetup.id+'"]')});`);await wait(80);
  assert(await run(`return dlg.open&&!!document.getElementById('f-name');`),'edit form opens');await run(`dlg.close();`);
  for(const id of ['fuel','tyrewear','penalties','damage']){
   await run(`document.querySelector('#setuptabs [data-id="${id}"]').click();`);await wait(120);
   assert(await run(`return state.setupSub==='${id}'&&document.querySelectorAll('#setuptabs [data-id="${id}"]').length===1&&document.querySelector('#setuptabs [data-id="${id}"]').getAttribute('aria-selected')==='true';`),id+' opens from the side list');
  }
  // Interleaved records, including equal types and an unknown future type.
  await run(`for(const [name,sessionType] of [['Practice second','practice'],['Heats test','heats'],['Race second','race'],['Future type','future']])await api.add('racesetups',{name,sessionType});window.qaStoredOrder=(await api.list('racesetups')).map(x=>x.id);state.setupSub='setups';await render();`);
  for(const mode of ['grid','list']){
   await run(`state.settings.setupView='${mode}';await mountManager(document.getElementById('setupmgr'),'racesetups');`);
   assert.deepEqual(await run(`const rows=await api.list('racesetups');return [...document.querySelectorAll('#setupmgr [data-edit]')].map(b=>rows.find(x=>x.id===b.dataset.edit).name);`),['Free Practice','Practice second','Saturday Club Grand Prix','Race second','Heats — the evening session','Heats test','Solo evening','Future type'],mode+' session order, stable within type, unknown last');
  }
  assert(await run(`return JSON.stringify((await api.list('racesetups')).map(x=>x.id))===JSON.stringify(qaStoredOrder);`),'sorting does not mutate saved record order');
  assert.deepEqual(await run('return qaErrors'),[]);
  fs.writeFileSync(path.join(out,'results.json'),JSON.stringify({passed:true,report,checks:['10 theme palettes','10 widths from 420 to 2560px','one to five cards per row','the systems on a card','filters','copy and delete','table view','edit form','the side list','no runtime errors']},null,2));
  require('./qa-completion.cts').complete();clearTimeout(timer);app.quit();
 }catch(e){console.error(e);await shot('failure');app.exit(1);}
});});require('../../main');
