// The one picker of a COM port (from SlotForge Grid). Asking for a port (navigator.serial.requestPort()) makes Electron's main process list the ports and
// send the list to this window (api.onHwChoose); the person picks one here and the answer goes back (api.hwChosen). Ports that are in use are shown and
// cannot be picked, so nobody connects the same device twice. (The pages of the Trackmate and the DS still ask on the page itself.)
const PortPickerLib = (function (root: any) {
  // any: the page's window or Node's globalThis
  type Port = SF.HwPickDevice;
  type Used = { name: string; usb: string; port?: string };
  const esc = (v: unknown) =>
    String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
  const hex4 = (n: unknown) => Number(n).toString(16).padStart(4, '0').toUpperCase();
  const usbOf = (p: Port) => (p.vendorId === undefined ? '' : hex4(p.vendorId) + ':' + hex4(p.productId || 0));
  const nameOf = (p: Port) => String(p.displayName || p.name || p.deviceName || p.productName || p.portName || 'Serial port').slice(0, 80);
  // Which ports of the list are in use, by portId: the name says so when it is known. The list only has names and USB numbers, so ports with the same
  // numbers can only be told apart when all of them are in use.
  function inUse(list: readonly Port[], used: readonly Used[]): Record<string, string> {
    const out: Record<string, string> = {};
    for (const u of used) {
      const exact = u.port ? list.find(p => p.portName === u.port) : undefined,
        alike = u.usb ? list.filter(p => usbOf(p) === u.usb && !out[p.portId || '']) : [],
        left = used.filter(x => x.usb === u.usb).length;
      const hit = exact || (alike.length && alike.length <= left ? alike[0] : undefined);
      if (hit) out[hit.portId || ''] = u.name;
    }
    return out;
  }
  function listHtml(list: readonly Port[], used: Record<string, string>, fresh: readonly string[], on: string) {
    return `<ul class="sh-ports" role="radiogroup" aria-label="Ports">${list
      .map(p => {
        const id = p.portId || '',
          by = used[id],
          usb = usbOf(p),
          isNew = !by && !!usb && fresh.includes(usb);
        const more = [usb && `USB ${usb}`, by ? `${by}, already connected` : isNew ? 'just plugged in' : usb ? '' : 'not a USB device'].filter(Boolean).join(' · '); // prettier-ignore
        return `<li><button type="button" role="radio" data-port="${esc(id)}" aria-checked="${id === on}"${by ? ' disabled' : ''}><i></i><span class="num">${esc(p.portName || '')}</span><span>${esc(nameOf(p))}<small>${esc(more)}</small></span>${by ? '<span class="sh-pill ok"><i></i>In use</span>' : isNew ? '<span class="sh-pill blue"><i></i>New</span>' : '<span></span>'}</button></li>`;
      })
      .join('')}</ul>`;
  }
  let lastName = '';
  // the list as a window; '' when nothing is picked
  async function choose(list: readonly Port[], o: { used?: readonly Used[]; fresh?: readonly string[] } = {}): Promise<string> {
    lastName = '';
    if (!list.length) {
      if (root.Dialog)
        await root.Dialog.alert('No port was found. Plug the device in (and switch it on), then try again.', { title: 'No port found' });
      return '';
    }
    const used = inUse(list, o.used || []),
      fresh = o.fresh || [],
      free = list.filter(p => !used[p.portId || '']);
    let on = (free.find(p => fresh.includes(usbOf(p))) || free.find(p => p.vendorId !== undefined) || free[0])?.portId || '';
    return new Promise(resolve => {
      const d = document.createElement('dialog');
      d.className = 'appdlg sh sh-dlg';
      d.setAttribute('aria-labelledby', 'sh-porttitle');
      const draw = () => {
        const p = list.find(x => (x.portId || '') === on);
        d.innerHTML = `<header class="sh-dh"><span class="sh-badge">?</span><div><h3 id="sh-porttitle">Choose a port</h3><small>Which port is the timing device on?</small></div></header><div class="sh-db">${listHtml(list, used, fresh, on)}</div><footer class="sh-df"><span class="sp"></span><button type="button" class="btn" data-cancel>Cancel</button><button type="button" class="btn primary" data-ok${on ? '' : ' disabled'}>Connect ${esc(p?.portName || '')}</button></footer>`;
      };
      const close = (id: string) => {
        const p = list.find(x => (x.portId || '') === id);
        lastName = p ? String(p.portName || nameOf(p)) : '';
        d.close();
        d.remove();
        resolve(id);
      };
      d.onclick = (ev: MouseEvent) => {
        const b = (ev.target as HTMLElement).closest('button');
        if (!b) return;
        if (b.hasAttribute('data-cancel')) return close('');
        if (b.hasAttribute('data-ok')) return close(on);
        on = b.dataset.port || '';
        draw();
        (d.querySelector(`[data-port="${CSS.escape(on)}"]`) as HTMLElement | null)?.focus();
      };
      d.addEventListener('cancel', ev => {
        ev.preventDefault();
        close('');
      });
      draw();
      document.body.appendChild(d);
      d.showModal();
    });
  }
  /** Web Serial in this window (the desktop app) */
  const can = () => typeof navigator !== 'undefined' && !!navigator.serial;
  // ask for a port: { port, name } or null when none was picked (or the window cannot use ports)
  async function request(o: { used?: readonly Used[]; fresh?: readonly string[] } = {}): Promise<{ port: any; name: string } | null> {
    // any: a Web Serial port (not in the DOM types)
    if (!can()) return null;
    const api = root.api;
    // (the page of a device may have taken the question for itself: it is asked here now)
    if (api?.onHwChoose)
      api.onHwChoose(async (_kind: string, list: Port[]) => api.hwChosen(await choose(Array.isArray(list) ? list : [], o)));
    try {
      const port = await navigator.serial.requestPort();
      return port ? { port, name: lastName } : null;
    } catch (x) {
      if ((x as Error).name === 'NotFoundError') return null;
      throw x;
    }
  }
  const api = { request, choose, inUse, listHtml, usbOf, can };
  root.PortPicker = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var PortPicker: typeof PortPickerLib;
