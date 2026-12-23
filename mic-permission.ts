// The microphone (Audio sets, Driver names, Record): who may use it, and when. The answer is no, except for one request for sound only, from the app's own
// main window, just after the person pressed Record there. The page asks for that turn with mic:open and gives it back with mic:close as soon as the
// microphone is on (or refused); a turn that is not given back ends by itself. Live windows, frames, plugins, phones and every request with video: never.
const TURN_MS = 10000;
type Details = { mediaType?: string; mediaTypes?: readonly string[]; isMainFrame?: boolean; requestingUrl?: string };
type Sender = Pick<Electron.IpcMainInvokeEvent, 'sender' | 'senderFrame'>;
function createMicPermission(o: {
  mainWindow: () => Electron.BrowserWindow | null;
  page: string; // the address of the app's page (file:///…/renderer/index.html)
  askSystem?: () => Promise<boolean>; // macOS asks the person once itself, and remembers the answer
  now?: () => number;
}) {
  const now = o.now || (() => performance.now());
  let until = 0,
    asked = true;
  const main = (): Electron.WebContents | null => {
    const win = o.mainWindow();
    return win && !win.isDestroyed() ? win.webContents : null;
  };
  const guard = (e: Sender): void => {
    const wc = main();
    if (!wc || e.sender !== wc || e.senderFrame !== wc.mainFrame) throw Error('A name is recorded in the main app window.');
  };
  const end = (): void => {
    until = 0;
    asked = true;
  };
  // the page itself in the main window (not a frame in it, and not another page), while a turn lasts
  const turn = (wc: Electron.WebContents | null, d?: Details): boolean =>
    now() < until && !!wc && wc === main() && d?.isMainFrame === true && (d.requestingUrl || '').split(/[?#]/)[0] === o.page;
  return {
    async open(e: Sender): Promise<{ ok: boolean; why?: string }> {
      guard(e);
      end();
      if (o.askSystem && !(await o.askSystem().catch(() => false))) return { ok: false, why: 'system' };
      until = now() + TURN_MS;
      asked = false;
      return { ok: true };
    },
    close(e: Sender): void {
      guard(e);
      end();
    },
    // Chromium looks whether it may (also when it lists the devices): only for sound, only during the turn
    check: (wc: Electron.WebContents | null, permission: string, d?: Details): boolean =>
      permission === 'media' && d?.mediaType === 'audio' && turn(wc, d),
    // the request itself: one per turn
    request(wc: Electron.WebContents | null, permission: string, d?: Details): boolean {
      const kinds = d?.mediaTypes || [];
      if (permission !== 'media' || asked || kinds.length !== 1 || kinds[0] !== 'audio' || !turn(wc, d)) return false;
      asked = true;
      return true;
    }
  };
}
module.exports = { createMicPermission, TURN_MS };
