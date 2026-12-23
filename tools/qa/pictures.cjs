// Where a check leaves its pictures and figures: inside its own worktree, .tmp-test/electron-checks/<name>-shots (not in git), so two worktrees never write over
// each other's. SF_QA_OUT=<folder>: <name>-shots inside that folder, for who wants them somewhere else. No other file of tools/qa names a path outside the
// worktree (tests/electronchecks.test.ts).
'use strict';
const fs = require('node:fs'),
  path = require('node:path');
const repo = path.resolve(__dirname, '../..');
/** the folder of a check (made when it is not there); more: folders inside it */
function folder(name, ...more) {
  const own = process.env.SF_QA_OUT ? path.resolve(process.env.SF_QA_OUT) : path.join(repo, '.tmp-test', 'electron-checks'),
    dir = path.join(own, name.replace(/:/g, '-') + '-shots', ...more);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}
/** an approved mockup, to lay beside a picture: only read, and not on every computer */
const mockup = file => path.resolve(repo, '../Rally/docs/previews', file);
module.exports = { folder, mockup };
