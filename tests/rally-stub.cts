'use strict';
// The rally option of server.ts for tests that are about the server itself (logins, the origin of a request, addresses): no rally is open, and every
// Director command that passes the checks of rally-net.ts goes into the list of the caller. The rally pages themselves are tested in rallynet.test.ts.
const Screens = require('../renderer/screenset.js');
const CMD = { stage: 3, commands: ['skip'], args: {}, seen: 'e15' };
const rally = (cmds: unknown[]) => ({
  whole: () => ({ t: 'none' }),
  screen: () => null,
  next: async () => ({ now: 1, rally: null }),
  paused: () => false,
  pages: () => Screens.pages({ rules: true }),
  layout: () => null,
  onShown: () => {},
  onCommand: async (c: unknown) => (cmds.push(c), { ok: true })
});
module.exports = { CMD, rally };
