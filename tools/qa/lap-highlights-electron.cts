// Stage Highlights: the settings in the Layout Editor, and the widgets of a rally that flash when their stage has a split, a finish or a max time.
const {app}=require('electron'),fs=require('fs'),path=require('path'),assert=require('node:assert/strict');
const out=path.resolve(__dirname,'../../../outputs/lap-highlights-implementation');fs.mkdirSync(out,{recursive:true});
app.setPath('appData',path.resolve(__dirname,'../../.tmp-test/lap-highlights-'+process.pid));app.disableHardwareAcceleration();
const wait=(ms: number)=>new Promise(r=>setTimeout(r,ms));let done=false;setTimeout(()=>app.exit(2),120000).unref();
app.on('browser-window-created',(_: Electron.Event,win: Electron.BrowserWindow)=>win.webContents.on('did-finish-load',async()=>{
 if(done||!win.webContents.getURL().endsWith('index.html'))return;done=true;
 const run=(code: string)=>win.webContents.executeJavaScript('(async()=>{'+code+'})()');
 const capture=async (name: string)=>{await wait(80);fs.writeFileSync(path.join(out,name+'.png'),(await win.webContents.capturePage()).toPNG());};
 try{
  win.setMinimumSize(0,0);win.setContentSize(1280,900);win.showInactive();await wait(350);
  await run(`window.lapErrors=[];addEventListener('error',e=>lapErrors.push(e.message));window.ck=(v,m)=>{if(!v)throw Error(m)};
   state.tab='custom';state.customSub='layouts';state.sideOpen=new Set(['status']);
   const w={...Widgets.newWidget('name',0,20,20),w:500,h:180};
   state.editing={id:null,draft:{name:'Lap Highlights QA',ratioW:10,ratioH:6,widgets:[w],guides:{v:[],h:[]}},sel:[w],snap:false,dirty:true,drivers:[],cars:[],teams:[],customWidgets:[],imageSets:[],rowDesigns:[],chartDesigns:[]};await render();
   window.setLap=(key,value)=>{const el=document.querySelector('#side [data-key="'+key+'"]');ck(el,'Missing setting '+key);if(el.type==='checkbox')el.checked=value;else el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));};
   setLap('lapIntensity',35);setLap('lapDuration',1050);setLap('lapPbColor','#24cc78');setLap('lapClassColor','#1188ee');setLap('lapLeaderColor','#ddaa11');setLap('lapMaxColor','#cc2244');ck(!document.querySelector('#side [data-key="lapSource"]'),'No lane colours in a rally');
   document.querySelector('#side [data-lap-preview="pb"]').click();ck(document.querySelector('.lap-settings-preview .lap-highlight'),'Preview works');
   for(const [kind,colour] of [['pb','#24cc78'],['class','#1188ee'],['leader','#ddaa11'],['max','#cc2244']]){document.querySelector('#side [data-lap-preview="'+kind+'"]').click();ck(document.querySelector('.lap-settings-preview .lap-highlight').style.getPropertyValue('--lap-flash')===colour,'Preview of '+kind);}
   const saved=await api.add('layouts',state.editing.draft),loaded=(await api.list('layouts')).find(x=>x.id===saved.id);ck(loaded.widgets[0].appearance.lapDuration===1050,'Round trip duration');ck(loaded.widgets[0].appearance.lapPbColor==='#24cc78','Round trip colour');ck(loaded.widgets[0].appearance.lapClassColor==='#1188ee'&&loaded.widgets[0].appearance.lapLeaderColor==='#ddaa11'&&loaded.widgets[0].appearance.lapMaxColor==='#cc2244','Round trip colours of a rally');
   document.getElementById('e-appearance').click();ck(document.querySelector('#dlg [data-key="lapEnabled"]')||document.querySelector('dialog [data-key="lapEnabled"]'),'Layout defaults contain controls');for(const kind of ['class','leader','max']){document.querySelector('dialog[open] [data-lap-preview="'+kind+'"]').click();ck(document.querySelector('dialog[open] .lap-settings-preview .lap-highlight'),'Preview for a whole layout: '+kind);}document.querySelector('dialog[open]').close();
  `);await capture('editor');
  await run(`
   const start=RallySample.frame('finish');window.rally=start.frame;window.at=start.nowUs;window.news=100;
   window.look={lapDuration:1050,lapIntensity:35,lapColor:'#101010',lapPbColor:'#202020',lapRecordColor:'#303030',lapClassColor:'#404040',lapLeaderColor:'#505050',lapMaxColor:'#606060'};
   window.lapLayout={name:'Stage Highlights',scope:'hall',ratioW:10,ratioH:6,widgets:[],guides:{v:[],h:[]},widgetAppearance:look,laneColors:[{bg:'#2f9fc5'},{bg:'#e1b836'}]};
   ['name','laptime','raclock','rasplitboard'].forEach((type,i)=>{for(let row=0;row<2;row++)lapLayout.widgets.push({...Widgets.newWidget(type,0,15+i*245,20+row*190),w:230,h:170,appearance:{source:'theme',border:'shade',edge:'left',radiusPixels:14},opt:{stageFrom:'fixed',stageNo:row?4:2}});});
   lapLayout.widgets.push({...Widgets.newWidget('leaderboard',null,15,410),w:725,h:170},{...Widgets.newWidget('clock',null,755,410),w:230,h:170});
   window.state4=(layout=lapLayout)=>({eng:{},rally,nowUs:at,rallyScreen:StageBinding.screen(null),layout});
   document.body.innerHTML='<div id="lap-canvas" class="canvas live" style="width:1200px"></div>';window.nodes=LiveCanvas.build(document.getElementById('lap-canvas'),lapLayout,8);window.paint=()=>LiveCanvas.paint(nodes,state4());paint();paint();
   window.flash=n=>!!n.el.querySelector('.lap-highlight')&&n.el.querySelector('.lap-highlight').getAnimations().some(a=>a.playState==='running'||a.playState==='paused');window.colour=n=>n.el.querySelector('.lap-highlight').style.getPropertyValue('--lap-flash');
   window.still=()=>document.getAnimations().forEach(a=>a.cancel());
   ck(nodes.every(n=>!flash(n)),'Opening a screen is no news');
   // what a stage tells: a split, a finish with its result, a max time
   window.happens=(kind,result={},leads=false,stage=2)=>{still();rally=structuredClone(rally);at+=2000000;const s=rally.stages[stage-1];ck(s.run?.points,'A car is on stage '+stage);const mine=s.run.result.entryId;for(const x of rally.standings.overall)if(x.entryId===mine)Object.assign(x,{pos:leads?1:3,block:null});else if(x.pos===1&&leads)x.pos=2;else if(x.pos===3&&!leads)x.pos=1;
    if(kind==='finish')s.run={...s.run,result:{...s.run.result,status:'ok',record:false,stageBest:false,classBest:false,pb:false,...result}};s.change={...s.change,n:++news,kind,us:at};paint();};
   window.on=stage=>nodes.filter(n=>n.w.opt?.stageNo===stage);
   window.assertPulse=(colourOf)=>{ck(on(2).length===4&&on(2).every(flash),'Every widget of the stage pulses: '+on(2).map(n=>n.w.type+' '+RallyWidgets.isStageWidget(n.w)+' '+JSON.stringify([n.rallySeen,n.rallyStage])+' '+flash(n)).join(', '));ck(on(4).every(n=>!flash(n)),'Other stage steady');ck(nodes.filter(n=>['clock','leaderboard'].includes(n.w.type)).every(n=>!flash(n)),'Widgets of the whole hall steady');ck(on(2).every(n=>colour(n)===colourOf),'Colour '+colourOf+' but '+colour(on(2)[0]));};
   window.freeze=()=>document.getAnimations().forEach(a=>{a.pause();a.currentTime=126;});
   happens('finish');assertPulse(look.lapColor);freeze();
   const n=on(2)[0],content=n.val.firstChild,animation=n.el.querySelector('.lap-highlight').getAnimations()[0];paint();ck(n.el.querySelector('.lap-highlight').getAnimations()[0]===animation,'Unchanged frame does not restart animation');ck(n.val.firstChild===content,'Unchanged content retained');
  `);await capture('finish');
  for(const [name,result,leads,colour] of [['personal-best',{pb:true},false,'lapPbColor'],['class-best',{pb:true,classBest:true},false,'lapClassColor'],['leader',{pb:true,classBest:true},true,'lapLeaderColor'],['stage-best',{pb:true,classBest:true,stageBest:true},true,'lapRecordColor'],['record',{record:true},false,'lapRecordColor']] as [string,object,boolean,string][]){
   await run(`happens('finish',${JSON.stringify(result)},${leads});assertPulse(look.${colour});freeze();`);await capture(name);
  }
  await run(`happens('maxTime');assertPulse(look.lapMaxColor);happens('finish',{status:'dnf',record:true});assertPulse(look.lapColor);happens('split');ck(on(2).every(flash),'A split pulses');happens('green');ck(nodes.every(n=>!flash(n)),'Green is no split and no finish');`);
  const themes=await run(`return Theme.THEMES.filter(t=>t[0]!=='custom').map(t=>t[0]);`);
  for(const theme of themes){await run(`state.settings.theme='${theme}';applyTheme();happens('finish',{record:true});assertPulse(look.lapRecordColor);freeze();`);await capture('record-'+theme);}
  await run(`
   const host=document.createElement('div');host.className='canvas';host.style.cssText='position:fixed;left:20px;top:20px;width:500px;height:180px;z-index:999999';document.body.append(host);
   const custom={...Widgets.newWidget('textlane',0,0,0),w:1000,h:360,opt:{composition:WidgetCompose.template('timing'),stageFrom:'fixed',stageNo:2},appearance:{source:'custom',baseColor:'#ffffff',fill:'gradient',gradientSource:'lane',lapAppearance:'glow',radiusPixels:14}};
   const layout={scope:'hall',ratioW:1000,ratioH:360,laneColors:lapLayout.laneColors,widgetAppearance:look,widgets:[custom]};const own=LiveCanvas.build(host,layout,8,{maxH:0}),draw=()=>LiveCanvas.paint(own,state4(layout));draw();const n=own[0],rect=n.el.getBoundingClientRect(),background=n.el.style.background;
   happens('finish',{pb:true});draw();ck(n.el.querySelector('.lap-highlight-glow'),'Builder composition pulses');ck(!n.el.querySelector('.lap-highlight-surface'),'Glow only');ck(n.el.style.background===background&&n.el.getBoundingClientRect().width===rect.width,'Gradient and dimensions preserved');ck(colour(n)===look.lapPbColor,'Event colour');
   const animation=n.el.querySelector('.lap-highlight').getAnimations()[0];for(let i=0;i<100;i++)draw();ck(n.el.querySelector('.lap-highlight').getAnimations()[0]===animation,'100 paints do not restart pulse');
   // a screen that opens after the news does not play it again; the next news it does
   const late=document.createElement('div');late.className='canvas';late.style.cssText='width:500px';document.body.append(late);const opened=LiveCanvas.build(late,layout,8,{maxH:0});LiveCanvas.paint(opened,state4(layout));LiveCanvas.paint(opened,state4(layout));ck(!flash(opened[0]),'Late viewer does not replay old event');
   happens('split');LiveCanvas.paint(opened,state4(layout));ck(flash(opened[0]),'New event pulses on the late viewer');
   LiveCanvas.dispose(own);LiveCanvas.dispose(opened);ck(!n.el.querySelector('.lap-highlight')&&!opened[0].el.querySelector('.lap-highlight'),'Dispose clears overlays');host.remove();late.remove();
   on(2)[0].w.appearance.lapEnabled=false;happens('finish',{record:true});ck(!flash(on(2)[0])&&on(2).slice(1).every(flash),'Disabled override');
   for(const n of nodes)LapHighlights.dispose(n);paint();ck(nodes.every(n=>!n.el.querySelector('.lap-highlight')),'Dispose clears overlays, and the same news does not come back');
  `);
  assert.deepEqual(await run('return lapErrors;'),[]);
  fs.writeFileSync(path.join(out,'checks.json'),JSON.stringify({passed:true,themes,checks:['Editor controls','Save/reopen','Layout defaults','Stage isolation','Widgets of the whole hall steady','A colour for each kind: finish, personal best, class best, leader, stage best, record, max time, split','A DNF is no record','No repaint/restart','Builder composition','Late viewer and fresh event','Off override','Disposal']},null,2));
  console.log('STAGE HIGHLIGHTS ELECTRON PASSED');require('./qa-completion.cts').complete();app.quit();
 }catch(e){console.error(e);await capture('failure');app.exit(1);}
}));require('../../main');
