// Verify the worker entry point from an ASAR archive, as in a packaged build.
const {app,utilityProcess}=require('electron'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {Store}=require('../../main/pluginstore'),{Runtime}=require('../../main/pluginruntime'),P=require('../../main/pluginpackage');
const root=path.resolve(__dirname,'../../.tmp-test/plugin-asar-'+process.pid);fs.mkdirSync(root,{recursive:true});app.setPath('userData',path.join(root,'app'));app.disableHardwareAcceleration();
setTimeout(()=>app.exit(2),30000).unref();
app.whenReady().then(async()=>{
 let host;
 try{
  const src=path.join(root,'source'),archive=path.join(root,'app.asar');fs.mkdirSync(path.join(src,'main'),{recursive:true});fs.copyFileSync(path.resolve(__dirname,'../../main/pluginworker.js'),path.join(src,'main/pluginworker.js'));
  // (the renderer files are TypeScript now: a packaged build takes them compiled from app/, which npm run build writes)
  fs.mkdirSync(path.join(src,'renderer'));fs.mkdirSync(path.join(src,'renderer/rally'));for(const f of ['plugindisplay.js','rally/ruling.js'])fs.copyFileSync(path.resolve(__dirname,'../../app/renderer',f),path.join(src,'renderer',f));
  await require('@electron/asar').createPackage(src,archive);
  const store=new Store(path.join(root,'plugins'),'0.1.0');store.install({format:P.FORMAT,apiVersion:1,manifest:{id:'test.asar',name:'ASAR worker',version:'1.0.0',author:'Tests',license:'MIT',minAppVersion:'0.1.0',runtime:'node',commands:[{id:'read',label:'Read'}]},entry:'main.cjs',files:{'main.cjs':Buffer.from(`exports.commands={read:()=>42};`).toString('base64')}});
  host=new Runtime(store,(init: {dataDir: string})=>utilityProcess.fork(path.join(archive,'main/pluginworker.js'),[],{cwd:init.dataDir,stdio:'pipe'}));
  await host.start('test.asar');assert.equal(await host.command('test.asar','read'),'42');
  const displayPack=require('../fixtures/rally-display-plugin.cjs').make();store.install(displayPack);await host.start(displayPack.manifest.id);
  const display=new (require('../../main/plugindisplayhost').DisplayHost)(host);assert.match(JSON.stringify(await display.tool({plugin:displayPack.manifest.id,item:'duration',settings:{}})),/minutes/);
  const rulePack=require('../fixtures/rally-rules-plugin.cjs').make();store.install(rulePack);await host.start(rulePack.manifest.id);
  const rules=new (require('../../main/pluginrulehost').RuleHost)(host);assert.equal((await rules.prepare(rulePack.manifest.id)).plan.stage.length,3);
  await host.shutdown();assert.equal(fs.existsSync(host.marker),false);
  console.log('PLUGIN ASAR PASSED: archived worker loads external plugins, executes commands and shuts down cleanly.');app.quit();
 }catch(e){console.error(e);if(host)await host.shutdown();app.exit(1);}
});
