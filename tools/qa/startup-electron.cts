'use strict';
const {app,nativeTheme,dialog,ipcMain}=require('electron'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const appRoot=process.env.SF_STARTUP_QA_APP_ROOT||path.resolve(__dirname,'../..'),fromApp=(name: string)=>require(path.join(appRoot,name));
const mode=process.env.SF_STARTUP_QA_MODE||'normal',out=process.env.SF_STARTUP_QA_OUTPUT||path.resolve(__dirname,'../../../outputs/rally-qa/startup',mode);fs.mkdirSync(out,{recursive:true});
const profile=fs.mkdtempSync(path.join(out,'profile-'));app.setPath('appData',profile);process.env.LOCALAPPDATA=path.join(profile,'local');app.disableHardwareAcceleration();
require('./qa-completion.cts').preventRelaunch(app);require('./file-diagnostics.cts')(path.join(profile,'diagnostics.log'),()=>app.exit(1));
const wait=(ms: number)=>new Promise(r=>setTimeout(r,ms)),runtime=fromApp("sqlite-runtime"),open=runtime.open;
let release: (value?: unknown) => void,userData='',started=false,finished=false,directory: unknown,feedback: Electron.BrowserWindow,mainCount=0,verified=false,opened: any,writeFinished=false,renderDelayed=false;const errors: { title?: string; message?: string; writeError?: string }[]=[]; // any: untyped require (what the app's sqlite-runtime opens)
dialog.showErrorBox=(title: string,message: string)=>{errors.push({title,message});console.error(title,message);};
const Feedback=fromApp("startup-feedback"),createFeedback=Feedback.create;
let splashAt=0;
// The app opens its data when the startup window is on the screen, or after 5 s without it (startup-feedback.ts: a window that does not paint must not hold up the data).
const shownInTime=()=>{const late=performance.now()-splashAt;if(feedback?.isVisible())return true;console.log(`The startup window was not painted after ${Math.round(late)} ms (a busy computer)`);return late>=4900;};
Feedback.create=(options: { BrowserWindow: typeof Electron.BrowserWindow })=>createFeedback({...options,BrowserWindow:class extends options.BrowserWindow{constructor(value: Electron.BrowserWindowConstructorOptions){super(value);feedback=this;splashAt=performance.now();}}});
const gate=new Promise(resolve=>{release=resolve;});
runtime.open=async(...args: unknown[])=>{started=true;directory=args[0];assert.ok(shownInTime(),'feedback is visible before storage opens');await gate;if(mode==='storage-failure')throw Error('QA storage unavailable');const result=await open(...args);opened=result;finished=true;return result;};
const rollout=fromApp("storage-rollout"),rolloutStartup=rollout.startup;
rollout.startup=async(...args: unknown[])=>{if(mode.startsWith('large-')){started=true;assert.ok(shownInTime());await gate;}const result=await rolloutStartup(...args);if(mode==='large-json')finished=true;return result;};
if(mode.startsWith('large-')){
 const dir=path.join(profile,'slotforge-rally');fs.mkdirSync(dir,{recursive:true});const db=new(fromApp("db"))(path.join(dir,'slotforge-rally.json'));
 db.data.drivers=Array.from({length:2000},(_,i)=>({id:'qa-driver-'+i,name:'QA Driver '+i}));
 const {championship:_c,...sample}=require('./fixtures/load-rally.cts').bundle('final').rally.events[0].event;
 db.data.slotcars=Array.from({length:4000},(_,i)=>({id:'qa-car-'+i,model:'QA Car '+i}));
 db.data.events=Array.from({length:300},(_,i)=>({...sample,id:'qa-rally-'+i,name:'QA Rally '+i}));db.save();
 if(mode==='large-sqlite')fromApp("storage-activation").request(dir);
}
// Delay the first renderer read; this used to expose an unfinished main window.
const handle=ipcMain.handle.bind(ipcMain);
ipcMain.handle=(channel: string,listener: (...args: [Electron.IpcMainInvokeEvent, ...unknown[]]) => unknown)=>handle(channel,async(...args: [Electron.IpcMainInvokeEvent, ...unknown[]])=>{
 if(channel==='settings:get'&&['slow-render','boot-failure'].includes(mode)&&!renderDelayed){renderDelayed=true;await wait(750);const win=require('electron').BrowserWindow.fromWebContents(args[0].sender);assert.ok(feedback.isVisible());assert.equal(win.isVisible(),false);if(mode==='boot-failure')throw Error('QA first screen failed');}
 return listener(...args);
});
const realExit=app.exit.bind(app);
app.exit=(code?: number)=>{
 if(mode==='storage-failure'&&code===1&&errors.length===1&&errors[0].message==='QA storage unavailable'){
  assert.equal(mainCount,0);assert.equal(finished,false);assert.equal(opened,undefined);fs.writeFileSync(path.join(out,'result.json'),JSON.stringify({passed:true,mode,profile,errors}));require('./qa-completion.cts').complete();realExit(0);return;
 }realExit(code);
};
const timer=setTimeout(()=>app.exit(2),60000);
// Every page process has normal priority from its first moment, or a full computer keeps the page away (the switch at the top of main.ts)
const priorities: number[]=[];
app.on('browser-window-created',(_: Electron.Event,win: Electron.BrowserWindow)=>{
 const look=setInterval(()=>{if(win.isDestroyed())return clearInterval(look);const pid=win.webContents.getOSProcessId();if(pid)try{priorities.push(require('node:os').getPriority(pid));}catch{}/* (the process has just ended) */},10);
 win.webContents.once('did-finish-load',()=>clearInterval(look));

 if(mode==='load-failure'){
  const load=win.loadFile.bind(win);win.loadFile=(file: string,...args: [options?: Electron.LoadFileOptions])=>{
   if(path.basename(file)!=='index.html')return load(file,...args);
   const command=opened.client.command.bind(opened.client);opened.client.command=async (value: unknown)=>{await wait(150);return command(value);};
   opened.records.add('drivers',{name:'Accepted before page failure'}).then(()=>{writeFinished=true;},(error: unknown)=>errors.push({writeError:(error as Error).message}));
   return Promise.reject(Error('QA main page could not load'));
  };
 }
 if(mode==='early-close')win.once('ready-to-show',()=>win.close());
 win.webContents.on('did-finish-load',async()=>{try{
  if(win.isDestroyed())return; // (early-close: the window went while its page was still loading)
  const url=win.webContents.getURL();
  if(url.endsWith('startup.html')){
   if(mode==='early-close')return;
   feedback=win;for(let i=0;i<400&&!started;i++)await wait(25);assert.ok(started);assert.equal(finished,false);
   assert.equal(await win.webContents.executeJavaScript('typeof window.api'),'undefined');
   for(const theme of ['dark','light']){nativeTheme.themeSource=theme;await wait(200);assert(await win.webContents.executeJavaScript('document.documentElement.scrollWidth<=innerWidth && document.documentElement.scrollHeight<=innerHeight'));const image=await win.webContents.capturePage(undefined,{stayHidden:true,stayAwake:true});fs.writeFileSync(path.join(out,theme+'.png'),image.toPNG());}
   if(mode==='close'){win.close();await wait(60);assert.equal(finished,false);assert.equal(mainCount,0);}
   release();
  }else if(url.endsWith('index.html')){
   assert.ok(priorities.length>0&&priorities.every(p=>p===0),'the priority of the page processes while they load: '+[...new Set(priorities)]);
   assert.equal(require('node:os').getPriority(),require('node:os').constants.priority.PRIORITY_ABOVE_NORMAL,'the process that stores the crossings goes one step before the others');
   mainCount++;assert.notEqual(mode,'close');assert.ok(finished);
   for(let i=0;i<600&&!feedback.isDestroyed();i++)await wait(25);assert.ok(feedback.isDestroyed(),'splash closes after first render');assert.ok(win.isVisible());
   assert.equal((await win.webContents.executeJavaScript('api.storageStatus()')).backend,mode==='large-json'?'json':'sqlite');
   if(mode.startsWith('large-'))assert.deepEqual(await win.webContents.executeJavaScript("Promise.all(['drivers','slotcars','events'].map(e=>api.list(e))).then(l=>l.map(x=>x.length))"),[2000,4000,300]);
   if(mode==='boot-failure')assert.match(await win.webContents.executeJavaScript('document.body.innerText'),/QA first screen failed/);
   else assert.equal(await win.webContents.executeJavaScript('!!document.querySelector("#bootfailed")'),false);
   // (SlotForge Rally) its own profile folder, never SlotForge Timing's: <appData>\slotforge-rally
   userData=app.getPath('userData');assert.equal(path.relative(path.join(profile,'slotforge-rally'),userData),'','the profile folder is slotforge-rally');console.log('userData: '+userData);
   fs.writeFileSync(path.join(out,'main.png'),(await win.webContents.capturePage()).toPNG());verified=true;app.quit();
  }
 }catch(error){console.error(error);clearTimeout(timer);app.exit(1);}});
});
app.on('will-quit',()=>{
 try{if(mode==='early-close'){assert.equal(mainCount,0);assert.equal(started,false);assert.deepEqual(errors,[]);require('./qa-completion.cts').complete();clearTimeout(timer);fs.writeFileSync(path.join(out,'result.json'),JSON.stringify({passed:true,mode,profile}));return;}assert.ok(finished);if(mode==='close'||mode==='load-failure'){assert.equal(mainCount,0);const s=new(fromApp("sqlite-working").WorkingStore)(path.join(directory,'working'));try{assert.equal(s.statement('PRAGMA integrity_check').get().integrity_check,'ok');if(mode==='load-failure'){assert.ok(writeFinished);assert.equal(s.statement("SELECT COUNT(*) n FROM fields WHERE entity='drivers' AND path='[\"name\"]' AND json=?").get(JSON.stringify('Accepted before page failure')).n,1);assert.ok(feedback.isDestroyed());assert.equal(errors.length,1);assert.match(errors[0].message,/QA main page could not load/);}verified=true;}finally{s.close();}}
 if(mode!=='load-failure')assert.deepEqual(errors,[]);
 assert.ok(verified);fs.writeFileSync(path.join(out,'result.json'),JSON.stringify({passed:true,mode,profile,userData,mainCount,finished,writeFinished,renderDelayed,errors}));require('./qa-completion.cts').complete();clearTimeout(timer);
 }catch(error){console.error(error);app.exit(1);}
});
fromApp("main");
