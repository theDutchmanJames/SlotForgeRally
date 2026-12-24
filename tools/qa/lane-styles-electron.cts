// Production editor, database and shared canvas. Isolated data; no timing hardware is opened.
const { app } = require('electron'), fs = require('fs'), path = require('path');
const data = path.join(__dirname, '../../.tmp-test/lane-styles-electron-' + process.pid); fs.mkdirSync(data, { recursive: true }); app.setPath('appData', data); app.disableHardwareAcceleration();
const wait = (ms: number) => new Promise(r => setTimeout(r, ms)); let done = false;
const timeout = setTimeout(() => { console.error('Lane style Electron check timed out'); app.exit(1); }, 30000); timeout.unref();
app.on('browser-window-created', (_e: Electron.Event, win: Electron.BrowserWindow) => {
  win.hide(); win.on('show', () => win.hide());
  win.webContents.on('did-finish-load', async () => {
    if (done || !win.webContents.getURL().endsWith('index.html')) return; done = true;
    try {
      await wait(600);
      const result = await win.webContents.executeJavaScript(`(async()=>{
        const assert=(v,m)=>{if(!v)throw Error(m)},change=(id,value)=>{const el=document.getElementById(id);el.value=value;el.dispatchEvent(new Event('change',{bubbles:true}));};
        const d={name:'Lane styles QA',ratioW:16,ratioH:9,guides:{v:[],h:[]},laneColors:[{bg:'#e5484d',text:'#ffffff'},{bg:'#3b82f6',text:'#ffffff'}],widgets:[Widgets.newWidget('name',0,20,20),Widgets.newWidget('lastlap',1,260,20)]};
        state.tab='custom';state.customSub='layouts';state.editing={id:null,draft:d,sel:[d.widgets[0]],snap:true,dirty:true,drivers:[],cars:[],teams:[],customWidgets:[],imageSets:[],rowDesigns:[]};await render();
        assert(!document.getElementById('e-lanestyle')&&!/Lane colour style/.test(document.querySelector('#view').textContent),'Page settings has no Lane colour style');d.laneColorStyle='top';await render();const set=(key,value)=>{const el=document.querySelector('[data-ws=appearance][data-key='+key+']');el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));};set('accent','lane');await new Promise(r=>setTimeout(r,300));set('edge','top');set('edge','left');await editorSave();
        let saved=(await api.list('layouts')).find(l=>l.name==='Lane styles QA');assert(saved.laneColorStyle==='top'&&saved.widgets[0].appearance.accent==='lane'&&Frame.appearance(saved.widgets[0],saved).edge==='left','real database save: '+JSON.stringify([saved.laneColorStyle,saved.widgets[0].appearance]));
        editorUndo();assert(state.editing.draft.widgets[0].appearance.edge==='top','undo');editorRedo();assert(state.editing.draft.widgets[0].appearance.edge==='left','redo');
        const copy=await api.add('layouts',{...structuredClone(saved),id:undefined,name:'Copied lane styles QA'});assert(copy.laneColorStyle==='top'&&copy.widgets[0].appearance.edge==='left','copy');
        state.editing=null;await render();state.editing={id:saved.id,draft:structuredClone(saved),sel:[],snap:true,dirty:false,drivers:[],cars:[],teams:[],customWidgets:[],imageSets:[],rowDesigns:[]};await render();assert(document.querySelectorAll('#canvas .lw').length===2&&state.editing.draft.laneColorStyle==='top','a saved page that holds it opens, and keeps it');
        const host=document.createElement('div');host.className='canvas';host.style.width='1000px';host.style.height='562px';document.body.appendChild(host);
        // (the screens of a rally draw the saved layout from the frame of the event)
        const now=RallySample.frame('now'),nodes=LiveCanvas.build(host,JSON.parse(JSON.stringify(saved)),8);LiveCanvas.paint(nodes,{eng:{},rally:now.frame,nowUs:now.nowUs,rallyScreen:StageBinding.screen(null),layout:saved});
        assert(nodes[0].el.classList.contains('lcstripe-side')&&!/lcstripe/.test(nodes[1].el.className),'the live screen draws the accent, and nothing of the old setting');const side=getComputedStyle(nodes[0].el,'::after');assert(side.borderLeftWidth!=='0px'&&side.backgroundImage==='none','side stripe follows the rounded border edge');const probe=document.createElement('div');probe.style.backgroundColor='var(--panel)';host.appendChild(probe);assert(getComputedStyle(nodes[1].el).backgroundColor===getComputedStyle(probe).backgroundColor,'neutral theme background');host.remove();
        return {realEditor:true,database:true,copy:true,reopen:true,undoRedo:true,liveScreen:true,curvedSideStripe:true};
      })()`);
      console.log('ELECTRON LANE STYLES PASSED ' + JSON.stringify(result)); clearTimeout(timeout); require('./qa-completion.cts').complete(); app.quit();
    } catch (x) { console.error(x); app.exit(1); }
  });
});
require('../../main/main');
