'use strict';
const {app}=require('electron'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const out=require('./pictures.cjs').folder('ds-timing');fs.mkdirSync(out,{recursive:true});
const isolated=fs.mkdtempSync(path.join(out,'profile-'));app.setPath('appData',isolated);process.env.LOCALAPPDATA=path.join(isolated,'local');app.disableHardwareAcceleration();
require('./qa-completion.cts').preventRelaunch(app);require('./file-diagnostics.cts')(path.join(out,'diagnostics.log'),()=>app.exit(1));
const profile=path.join(isolated,'slotforge-rally');fs.mkdirSync(profile);
const db=new(require('../../main/db'))(path.join(profile,'slotforge-rally.json'));db.saveNow();let done=false;const timer=setTimeout(()=>app.exit(2),240000),wait=(ms: number)=>new Promise(r=>setTimeout(r,ms));
const trace=(s: string)=>fs.appendFileSync(path.join(out,'steps.log'),s+'\n');
app.on('browser-window-created',(_: Electron.Event,win: Electron.BrowserWindow)=>{win.hide();win.webContents.setBackgroundThrottling(false);win.webContents.on('did-finish-load',async()=>{
 if(done||!win.webContents.getURL().endsWith('index.html'))return;done=true;
 const run=(code: string)=>win.webContents.executeJavaScript('(async()=>{'+code+'})()');
 const until=async (expr: string)=>{for(let n=0;n<200;n++){if(await run('return '+expr))return;await wait(50);}throw Error('Timed out: '+expr);};
 try{
  await until("typeof state!=='undefined'&&state.schema.slotcars");await wait(400);trace('loaded');
  await run(`window.dsErrors=[];addEventListener('error',e=>dsErrors.push(e.message));addEventListener('unhandledrejection',e=>dsErrors.push(String(e.reason)));state.tab='settings';state.settingsSub='hardware';state.hwSub='ds';state.settings.dsType='ds200';await render();`);
  assert(await run(`return Hardware.TIMING.some(t=>t[0]==='ds');`)); // (the hardware choice moved to the hardware desk)
  await run(`await setTimingHw('ds');state.settings=await api.setSettings({dsType:'ds200'});renderHardwareArea(document.querySelector('#settingsbox'));`);
  for(const theme of ['dark','light','rally','midnight','forest','sunset','violet','carbon','ocean','custom']) {
   win.setMinimumSize(0,0);win.setContentSize(1400,1000);
   await run(`state.settings.theme='${theme}';applyTheme();document.querySelectorAll('[data-interface-section]').forEach(s=>s.open=['connection','racing'].includes(s.dataset.interfaceSection));scrollTo(0,0);`);await wait(60);
   assert(await run('return document.documentElement.scrollWidth<=innerWidth+1'));fs.writeFileSync(path.join(out,'setup-'+theme+'.png'),(await win.webContents.capturePage()).toPNG());
  }
  win.setContentSize(600,900);await wait(100);assert(await run('return document.documentElement.scrollWidth<=innerWidth+1'));fs.writeFileSync(path.join(out,'setup-600.png'),(await win.webContents.capturePage()).toPNG());trace('themes verified');
  win.setContentSize(1400,1000);
  await run(`window.sendDs=(lane,n,marker=false,code=null)=>{if(dscType()==='ds030'){dsController.enqueue(Uint8Array.from(code!==null?[code]:marker?[128>>(lane-1),0,238,0]:[128>>(lane-1),0,81,35]));return;}const b=new Uint8Array(21);b[0]=224;b[1]=n%256;b[2]=21;b[7]=code===null?27:0;b[8]=code||0;b[10]=['ds200','ds200b'].includes(dscType())?lane:128>>(lane-1);b[12]=n;b[20]=235;if(marker)b.set([0,170,171,170,170],13);else b.set([0,0,0,81,35],13);b[18]=DsProtocol.checksum(b);dsController.enqueue(b);};`);
  // every model times stage 4 while the virtual hall times stage 2 (and has stages 1, 3 and 5), through the real hall of the engine
  const stages=require('../../tests/fixtures/rally/winter-event.ts');
  const hall=(model: string)=>run(`state.settings=await api.setSettings({dsType:'${model}'});state.tab='settings';state.settingsSub='hardware';state.hwSub='ds';await render();window.dsWritten=0;dsc.dev={open:async()=>{},setSignals:async()=>{},getSignals:async()=>({}),close:async()=>{},readable:new ReadableStream({start(c){window.dsController=c;}}),get writable(){dsWritten++;throw Error('No DS protocol writes');}};await document.querySelector('#ds-conn').onclick();
   StageSources.setProvider({list:()=>${JSON.stringify(stages.STAGES)}});await StageHwView.load();const st=StageSources.stages();let S=state.settings;
   for(const s of st)S={...S,stageSources:StageSources.assign(S,s,{device:s.stage===4?'ds':'virtual'},st)};state.settings=await api.setSettings({stageSources:S.stageSources});HallDevices.virtual.set(true);
   const list=StageSources.views(state.settings).map(v=>v.stage),t0=performance.now(),us=()=>Math.round((performance.now()-t0)*1000);
   window.hall=RallyHall.create({event:{...${JSON.stringify(stages.event('now'))},stages:list,state:'running'},rulebook:{groups:{mode:'free'},run:{practice:{mode:'none'},lights:{reds:1,randomDelayMs:[0,0]}},timing:{minLapSec:0,blackoutMs:100}},nowUs:0,wall:Date.now()});
   const take=o=>o.out.forEach(c=>night.command(c,us()));
   window.night=StageSources.bindAll(st,()=>state.settings,{nowUs:us,crossing:c=>take(hall.crossing(c)),status:s=>take(hall.status(s))},{seed:3,references:{2:{finishSec:2,splitsSec:[0.6,1.3]}},cfgOf:n=>hall.cfgOf(n)});
   window.go=(n,c,a={})=>{const r=hall.command(n,c,a,{nowUs:us(),wall:Date.now(),by:'Director'});if(r.error)throw Error(c+' '+n+': '+r.error);take(r);};
   window.beat=setInterval(()=>{for(const n of [2,4]){const d=hall.desk(n).data,r=hall.runs().find(x=>x.stage===n&&x.entryId===d.entryId);night.desk({stage:n,state:d.state,entryId:d.entryId,attempt:d.attempt,startUs:r?.attempts.at(-1)?.timing?.startUs??null,held:d.held});}take(hall.tick(us()));night.tick(us());},20);
   window.dsLost=()=>StageSources.views(state.settings).find(v=>v.stage.stage===4).issues.some(i=>i.code==='notConnected');
   go(4,'call',{entryId:'e12',override:true});go(2,'call',{entryId:'e7',override:true});go(4,'arm');go(2,'arm');go(2,'start');sendDs(1,1,true);sendDs(2,1,true);`);
  const closeHall=()=>run("clearInterval(beat);night.off();HallDevices.virtual.set(false);await dscClose();");
  for(const model of ['ds200','ds300','ds200b','ds300rc','ds030']) {const d30=model==='ds030';
   trace(model+' setup');await hall(model);
   assert(await run(`return DsTiming.link.connected&&document.querySelector('.tm-headerstate').textContent.includes('Connected for timing');`));
   assert.equal(await run('return dsLost()'),false);
   // the same lap sent twice counts once (the DS-030 sends no lap counter: a repeat is a lap there), another lane is not the stage, and the pause button of the box does nothing to a run
   // (the laps come about as fast as the box says they were: a time of the DS-030, which has no counter, counts only when it fits the clock of the computer)
   await wait(500);await run(`sendDs(1,2);${d30?'':'sendDs(1,2);'}sendDs(2,2);`);
   await wait(200);await run(`sendDs(1,2,false,${d30?0xa3:165});`);await wait(40);await run(`sendDs(1,2,false,${d30?0xa1:166});`);
   for(let n=3;n<=5;n++){assert.equal(await run('return hall.desk(4).data.state'),'Running');await wait(n===3?250:500);await run(`sendDs(1,${n});`);}
   await until("hall.desk(4).data.state==='Finished'&&hall.desk(2).data.state==='Finished'");
   const night=await run("return {ds:hall.runs().find(r=>r.stage===4).attempts[0].timing,sim:hall.runs().find(r=>r.stage===2).attempts[0].timing,power:night.facts(4)};");
   assert.equal(night.ds.measuredUs,4*512300,'four laps as the DS measured them');assert.equal(night.sim.splits.length,2);assert.equal(night.power.lights,false);
   fs.writeFileSync(path.join(out,'connected-'+model+'.png'),(await win.webContents.capturePage()).toPNG());
   assert.equal(await run('return dsWritten'),0);await closeHall();trace(model+' complete');
  }
  // the cable comes out during a run: the stage says so, and the run stays open for the Rally Director
  await hall('ds200');await wait(400);await run('sendDs(1,2);');await wait(80);await run('await dscClose();');await until('dsLost()');await wait(200);
  assert.equal(await run('return hall.desk(4).data.state'),'Running');await closeHall();trace('the cable comes out');
  await run("state.settings.dsType='ds0045';renderDsSettings(document.querySelector('#hwbox'));");assert(await run("return document.querySelector('#hwbox').textContent.includes('Capture only')"));
  assert.deepEqual(await run('return dsErrors'),[]);trace('PASS');
  fs.writeFileSync(path.join(out,'results.json'),JSON.stringify({passed:true,models:['ds200','ds300','ds200b','ds300rc','ds030'],checks:['9 themes','600px layout','real renderer serial input','measured duration','duplicate suppression','the pause button of the box leaves a run alone','a lost cable is told and leaves the run open','no protocol writes','other models capture-only','no renderer errors','every model on stage 4 beside the virtual hall']},null,2));
  clearTimeout(timer);require('./qa-completion.cts').complete();app.exit(0);
 }catch(e: unknown){fs.writeFileSync(path.join(out,'failure.txt'),(e as Error).stack);fs.writeFileSync(path.join(out,'failure.png'),(await win.webContents.capturePage()).toPNG());clearTimeout(timer);app.exit(1);}
});});require('../../main/main');
