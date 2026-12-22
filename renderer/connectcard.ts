// The Connect card of a device (from SlotForge Grid): it says what happens while a device is connected (looking, connected, nothing found), and when it did
// not answer what to look at, with Try again and Choose it myself. Pure; the window that adds a device (hwdeskview.ts) draws it.
const ConnectCardLib = (function (root: any) {
  // any: the page's window or Node's globalThis
  const esc = (v: unknown) =>
    String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
  type State =
    | { is: 'looking'; text: string }
    | { is: 'connected'; text: string }
    | { is: 'none'; title: string; error?: string; checklist: readonly string[]; again?: boolean }
    | { is: 'unavailable'; text: string };
  function html(title: string, s: State, more = '') {
    const body =
      s.is === 'none'
        ? `<div class="sh-none" role="alert"><b>${esc(s.title)}</b>${s.error ? `<p>${esc(s.error)}</p>` : ''}<ul>${s.checklist.map(t => `<li>${esc(t)}</li>`).join('')}</ul><div class="row">${s.again === false ? '' : '<button type="button" class="btn sm" data-cc="again">Try again</button>'}<button type="button" class="btn sm" data-cc="myself">Choose it myself (the list of ports)</button></div></div>`
        : `<p class="sh-cstate ${s.is === 'connected' ? 'ok' : s.is}" role="status"><i aria-hidden="true"></i><span>${esc(s.text)}</span></p>`;
    return `<section class="sh-cx"><h5>${esc(title)}</h5>${body}${more}</section>`;
  }
  const api = { html };
  root.ConnectCard = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var ConnectCard: typeof ConnectCardLib;
