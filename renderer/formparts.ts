// A window with a long form opens at once (SlotForge Rally): its frame and first fields are shown together with the window, the rest follows a part a frame,
// from the top down, so nothing that is shown moves. The whole form is in the page from the start, only not drawn yet: every field has its value,
// a save takes all of them, and what is typed meanwhile stays. Whoever is faster than that (a click, Tab, Enter) gets the whole form first.
const FormPartsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const WAIT = 'fp-wait',
    // so many elements are styled in one frame, about 5 ms on a slow computer
    ELEMENTS = 160;
  /** what is still to come in a window: all() shows it now, done is when it is whole */
  const busy = new WeakMap<Element, { all: () => void; done: Promise<void> }>();

  const size = (x: Element) => x.getElementsByTagName('*').length + 1;
  /** what is in this box, from the top down, in pieces of at most so many elements where that can be */
  function pieces(box: Element): Element[] {
    return [...box.children].flatMap(x => (size(x) > ELEMENTS && !x.matches('select,svg,table,summary,.field') ? pieces(x) : [x]));
  }

  /** shows the window (or what was written in it, when it is open already) with the first part of what is in `body`; the rest follows by itself */
  function show(box: HTMLDialogElement, body: Element | null | undefined): void {
    busy.get(box)?.all();
    const later = body ? pieces(body) : [];
    for (let n = 0; later.length && (!n || n + size(later[0]) <= ELEMENTS);) n += size(later.shift()!);
    // (a window that is not shown gets no frames, and a short form is as quick in one go)
    if (document.hidden || later.reduce((n, x) => n + size(x), 0) < ELEMENTS / 2) {
      if (!box.open) box.showModal();
      return;
    }
    let ready = () => {},
      over = false;
    const events = ['pointerdown', 'click', 'keydown', 'submit'],
      next = (most: number) => {
        // (a window whose content was replaced has nothing to wait for)
        for (let n = 0; later.length && (!n || n + size(later[0]) <= most);) {
          const x = later.shift()!;
          n += size(x);
          x.classList.remove(WAIT);
        }
        if (later.length || over) return;
        over = true;
        for (const e of events) box.removeEventListener(e, hurry, true);
        box.classList.remove('fp-open');
        busy.delete(box);
        ready();
      },
      all = () => next(Infinity),
      hurry = (ev: Event) => {
        const key = (ev as KeyboardEvent).key;
        if (ev.type !== 'keydown' || key === 'Tab' || key === 'Enter') all();
      },
      frame = () => {
        if (over) return;
        if (box.open && later[0].isConnected) next(ELEMENTS);
        else all();
        if (!over) requestAnimationFrame(frame);
      };
    for (const x of later) x.classList.add(WAIT);
    for (const e of events) box.addEventListener(e, hurry, true);
    busy.set(box, { all, done: new Promise<void>(r => (ready = r)) });
    box.classList.add('fp-open');
    if (!box.open) box.showModal();
    // (the frame after the one that shows the window)
    requestAnimationFrame(() => requestAnimationFrame(frame));
  }
  /** when the window this is in is whole */
  const whole = (x: Element): Promise<void> => busy.get(x.closest('dialog') || x)?.done || Promise.resolve();

  const api = { show, whole };
  root.FormParts = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var FormParts: typeof FormPartsLib;
