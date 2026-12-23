'use strict';
const backend=process.argv[2]||'json';if(!['json','sqlite'].includes(backend))throw Error('Choose json or sqlite.');
process.env.SF_MEDIA_QA_BACKEND=backend;
require('./qualified-ui.cts')('media-reads-electron.cts',require('./pictures.cjs').folder('media-reads',backend),310000);
require('./qa-completion.cts').complete();
