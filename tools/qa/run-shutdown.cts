'use strict';
const run=require('./qualified-ui.cts');
for(const mode of ['sqlite','json']){process.env.SF_SHUTDOWN_QA_MODE=mode;run('shutdown-electron.cts',require('./pictures.cjs').folder('shutdown',mode),90000);}
require('./qa-completion.cts').complete();
