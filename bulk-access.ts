'use strict';
// Serialise reviewed imports/restores and restrict destructive bulk actions to the main window.
module.exports = function createBulkAccess({
  ipcMain,
  getMain,
  isRacing,
  rallyOpen = () => ''
}: {
  ipcMain: import('electron').IpcMain;
  getMain: () => import('electron').BrowserWindow | null | undefined;
  isRacing: () => boolean;
  /** '' or why not, while a rally is open (rally-guard.ts refusal) */
  rallyOpen?: (what: string) => string;
}) {
  let busy = false;
  const idle = () => {
    const why = rallyOpen('before you import or restore data');
    if (why) throw Error(why);
    if (isRacing()) throw Error('A car is on a stage, or a race is open. Finish that before importing or restoring data.');
  };
  function handle(name: string, fn: (event: import('electron').IpcMainInvokeEvent, ...args: any[]) => unknown) {
    // any: untrusted IPC payload (each handler checks its own)
    const mutation = [
      'transfer:open',
      'transfer:apply',
      'backup:open',
      'backup:restore',
      'backup:native-save',
      'backup:native-restore',
      'library:restore',
      'backups:pick'
    ].includes(name);
    ipcMain.handle(name, async (event: import('electron').IpcMainInvokeEvent, ...args: unknown[]) => {
      const win = getMain();
      if (
        !win ||
        win.isDestroyed() ||
        event.sender !== win.webContents ||
        (event.senderFrame !== undefined && event.senderFrame !== win.webContents.mainFrame)
      )
        throw Error('Import and backup are managed from the main app window.');
      if (mutation) {
        idle();
        if (busy) throw Error('Another import or restore is in progress.');
        busy = true;
      }
      try {
        return await fn(event, ...args);
      } finally {
        if (mutation) busy = false;
      }
    });
  }
  return { handle, idle, busy: () => busy }; // (busy: an import or restore runs now; automatic backups wait for it)
};
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
