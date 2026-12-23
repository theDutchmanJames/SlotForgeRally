const { app } = require('electron');
const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '../..');
const out = path.resolve(__dirname, '../../../outputs/code-audit');fs.mkdirSync(out,{recursive:true});
const data = path.join(root, '.tmp-test/audit-' + process.pid);
fs.mkdirSync(data, { recursive: true }); app.setPath('appData', data); app.disableHardwareAcceleration();
const wait = (ms: number) => new Promise(r => setTimeout(r, ms)); let done = false;
setTimeout(() => { console.error('Out of time after 90 s: ' + (done ? 'the page was there' : 'the page never came')); app.exit(1); }, 90000).unref();
app.on('browser-window-created', (_: Electron.Event, win: Electron.BrowserWindow) => {
  win.hide(); win.webContents.on('did-finish-load', async () => {
    if (done || !win.webContents.getURL().endsWith('index.html')) return;
    done = true;
    try {
      await wait(600); win.setMinimumSize(0, 0); win.setContentSize(1200, 900); win.showInactive();
      const result = await win.webContents.executeJavaScript(`(async()=>{
        const d={ratioW:16,ratioH:9,radius:14,laneColorStyle:'side',laneColors:[{bg:'#2fafd7',text:'#fff'}],widgets:[]};
        const variants=[['Default left',{}],['Top',{laneColorStyle:'top'}],['Right',{laneColorStyle:'right'}],['Border off',{borderMode:'off'}],['Custom border',{borderMode:'custom',borderColor:'#ff0099'}],['Zero border',{borderWidth:0}],['Transparency 30%',{transparency:30}],['Square corners',{radius:0}]];
        variants.forEach(([label,extra],i)=>d.widgets.push({...Widgets.newWidget('laptime',0,20+(i%4)*245,40+Math.floor(i/4)*145),w:225,h:100,title:label,opt:{stageFrom:'fixed',stageNo:4},...extra}));
        state.editing={draft:d,sel:[],drivers:[],cars:[],teams:[],customWidgets:[],imageSets:[],rowDesigns:[]};
        document.body.innerHTML='<main style="padding:20px"><h2>Production stripe audit — identical settings, editor vs live</h2><h3>Layout Editor</h3><div id="editor-audit" class="canvas" style="width:1100px;height:340px"></div><h3>Live renderer</h3><div id="live-audit" class="canvas" style="width:1100px;height:340px"></div></main>';
        document.getElementById('editor-audit').innerHTML=d.widgets.map(w=>widgetHtml(w,false,false,d)).join('');
        // (the live screen of a rally: the frame of the sample event, on stage 4)
        const now=RallySample.frame('now'),nodes=LiveCanvas.build(document.getElementById('live-audit'),d,8);LiveCanvas.paint(nodes,{eng:{},rally:JSON.parse(JSON.stringify(now.frame)),nowUs:now.nowUs,rallyScreen:StageBinding.screen(null),layout:d});
        const values=nodes.map(n=>n.val.textContent);if(values.some(v=>!/\\d/.test(v)))throw Error('A live widget has no value of the rally: '+values.join());
        const inspect=el=>{const s=getComputedStyle(el,'::after');return {title:el.querySelector('.lw-title')?.textContent,classes:el.className,left:s.borderLeftColor,leftWidth:s.borderLeftWidth,top:s.borderTopColor,topWidth:s.borderTopWidth,right:s.borderRightColor,rightWidth:s.borderRightWidth,radius:s.borderRadius,background:s.backgroundColor};};
        const editor=[...document.querySelectorAll('#editor-audit > .lw')].map(inspect),live=nodes.map(n=>inspect(n.el));
        for(const [i,x] of live.entries()) {const key=i===1?'top':i===2?'right':'left';if(x[key]!==editor[i][key]||parseFloat(x[key+'Width'])<=0)throw Error('Editor/live stripe disagreement '+i);}
        // Same computed corner geometry for every supported radius, including near-square.
        const probe=nodes[0].el,originalRadius=probe.style.borderRadius;
        for(const radius of [0,2,14,50]) {probe.style.borderRadius=radius+'px';if(getComputedStyle(probe,'::after').borderTopLeftRadius!==getComputedStyle(probe).borderTopLeftRadius)throw Error('Stripe radius mismatch');}
        probe.style.borderRadius=originalRadius;
        return {editor,live};
      })()`);
      await wait(300);
      fs.writeFileSync(path.join(out,'stripes-repaired.json'),JSON.stringify(result,null,2));
      fs.writeFileSync(path.join(out,'stripes-repaired.png'),(await win.webContents.capturePage()).toPNG());
      const rows = await win.webContents.executeJavaScript(`(async()=>{
        document.body.innerHTML='<main style="padding:20px"><h2>Leaderboard row stripes</h2><div id="rows-probe" style="width:1000px;container-type:inline-size"></div><h2>Classic leaderboard stripes</h2><div id="classic-probe" style="width:1000px;container-type:inline-size"></div></main>';
        const layout={laneColorStyle:'side',laneColors:[{bg:'#2fafd7',text:'#fff'},{bg:'#e5484d',text:'#fff'}]};
        document.getElementById('rows-probe').innerHTML=Rows.sampleHtml({...Rows.defaultDesign(),states:false},2,[],{laneColorStyle:'side',layout});
        document.getElementById('classic-probe').innerHTML=Widgets.sampleOf(Widgets.def('leaderboard'),0,{...Widgets.newWidget('leaderboard',null),laneColorStyle:'side',previewLayout:layout});
        const boards=['rows-probe','classic-probe'].map(id=>[...document.querySelectorAll('#'+id+' .rrow')].filter(x=>/Pieter Jansen|Sanne de Vries/.test(x.textContent)).length);return {boards,stripes:[...document.querySelectorAll('[class*="lcstripe"]')].map(el=>{const s=getComputedStyle(el),a=getComputedStyle(el,'::after');return {tag:el.tagName,classes:el.className,left:s.borderLeftWidth,leftColor:s.borderLeftColor,bg:s.backgroundImage,after:a.content,afterBackground:a.backgroundImage,afterLeft:a.borderLeftWidth};})};
      })()`);
      // A row of a rally is a car, and a car has no lane: the boards show the cars of the event, without the stripe of a lane.
      if(rows.boards.some((n: number)=>n<1)||rows.stripes.length)throw Error('Leaderboards of a rally: '+JSON.stringify(rows));
      await wait(200);fs.writeFileSync(path.join(out,'leaderboard-stripes-repaired.json'),JSON.stringify(rows,null,2));
      fs.writeFileSync(path.join(out,'leaderboard-stripes-repaired.png'),(await win.webContents.capturePage()).toPNG());
      // The palette of the Layout Editor offers every widget that is there, and none of the removed race systems (SlotForge Rally, WP1).
      const palette = await win.webContents.executeJavaScript(`(async()=>{
        const removed=['bop','pace','pitstop','dpitstop','distance','servicestop','penaltyserve','needsattention','aiopit','aiostrategy','safetycartarget','stinttime','tokenclock','enduroclock','stints','currentdriver','nextdriver','swaptimer','swapsignal'];
        document.body.innerHTML='<main id="palette-probe"></main>';
        const groups=new Map();for(const d of Widgets.REGISTRY.filter(x=>!x.hidden)){if(!groups.has(d.group))groups.set(d.group,[]);groups.get(d.group).push(d.type);}
        const left=removed.filter(t=>Widgets.def(t)),blank=Widgets.REGISTRY.filter(d=>{const w=Widgets.newWidget(d.type,d.perLane?0:null,0,0);return typeof Widgets.sampleOf(d,0,w)!=='string';}).map(d=>d.type);
        return {groups:Object.fromEntries(groups),left,blank};
      })()`);
      if(palette.left.length)throw Error('Removed widgets are still in the palette: '+palette.left.join());
      if(palette.blank.length)throw Error('Widgets without a sample: '+palette.blank.join());
      fs.writeFileSync(path.join(out,'palette.json'),JSON.stringify(palette.groups,null,2));
      if(result.live.some((x: { leftWidth: string; topWidth: string; rightWidth: string })=>parseFloat(x.leftWidth)+parseFloat(x.topWidth)+parseFloat(x.rightWidth)<=0))throw Error('Missing live stripe');console.log('STRIPES CAPTURED, NO REMOVED WIDGET IN THE PALETTE');require('./qa-completion.cts').complete();app.quit();
    } catch(e) { console.error(e); app.exit(1); }
  });
});
require(path.join(root,'main'));
