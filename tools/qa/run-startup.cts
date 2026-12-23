'use strict';
const path=require('node:path'),run=require('./qualified-ui.cts');
// node tools/node-ts.cts tools/qa/run-startup.cts [mode ...]: every scenario one after the other, or only the named ones (to run some side by side)
const MODES=['normal','slow-render','boot-failure','close','load-failure','large-json','large-sqlite','early-close','storage-failure'],named=process.argv.slice(2);
for(const mode of named.length?named:MODES){process.env.SF_STARTUP_QA_MODE=mode;run('startup-electron.cts',path.resolve(__dirname,'../../../outputs/rally-qa/startup',mode),75000,{windowsHide:false});}
require('./qa-completion.cts').complete();
