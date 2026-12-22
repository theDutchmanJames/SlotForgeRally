'use strict';
// Runs under the application's single-instance lock, before opening a database. A new profile starts on SQLite; a profile that holds only a JSON database
// (made by a test or a tool) keeps it.
const fs = require('node:fs'),
  path = require('node:path'),
  Activation = require('./storage-activation');
function assertFresh(profile: string) {
  const traces = fs
    .readdirSync(profile)
    .filter(
      (name: string) => /^slotforge-rally(?:\.|$)/i.test(name) || /^(?:sqlite(?:$|-)|storage-backend\.|race-resume(?:\.|$))/i.test(name)
    );
  if (traces.length)
    throw Error(
      'Existing database or recovery files were found, but the main database is missing. Restore your database before continuing; SlotForge Rally has not created an empty replacement.'
    );
}
async function startup(profile: string, { checkpoint }: { checkpoint?: (stage: string) => void } = {}) {
  fs.mkdirSync(profile, { recursive: true });
  // Pending work always resumes, including an interrupted first installation.
  if (fs.existsSync(path.join(profile, 'storage-backend.json')) || fs.existsSync(path.join(profile, 'sqlite-activation-request.json')))
    return Activation.startup(profile, { checkpoint });
  const source = path.join(profile, 'slotforge-rally.json');
  if (!fs.existsSync(source)) {
    assertFresh(profile);
    Activation.requestNew(profile);
    return Activation.startup(profile, { checkpoint });
  }
  if (!fs.lstatSync(source).isFile()) throw Error('The JSON database must be a regular file.');
  return null;
}
module.exports = { startup, assertFresh };
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
