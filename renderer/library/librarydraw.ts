// How the Database puts a page on the screen (SlotForge Rally) without keeping it busy: a list of hundreds is drawn in parts, a part a frame, and a page that
// is shown already is only changed where it differs, so the focus, the scroll position and the pictures stay.
// A list that may be long says so in its HTML: data-parts="8" on the element that holds the rows (8 of them in each frame).
const LibraryDrawLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  /** what each box shows: the page, and the element that was put there for it (another page that writes in the box takes that away) */
  const shown = new WeakMap<Element, { key: string; first: Element | null }>();
  // (one page is drawn at a time: a newer one, or another box, ends what was still to come)
  let turn = 0,
    drawing: Promise<void> = Promise.resolve();

  /** the box shows this page now, whole or its first part */
  function shows(box: Element, key: string): boolean {
    const s = shown.get(box);
    return !!s && s.key === key && !!s.first && s.first === box.firstElementChild;
  }
  const kind = (n: Node) => (n instanceof Element ? `${n.nodeName} ${n.id} ${(n.getAttribute('class') || '').split(' ')[0]}` : n.nodeName);

  // ---- change what differs ----
  function attributes(a: Element, b: Element) {
    // (a picture that was loaded for this record stays: catalogue.ts gives it its src)
    const same = a.getAttribute('data-catalogue-picture');
    for (const x of [...a.attributes])
      if (!b.hasAttribute(x.name) && !(x.name === 'src' && same !== null && same === b.getAttribute('data-catalogue-picture')))
        a.removeAttribute(x.name);
    for (const x of [...b.attributes]) if (a.getAttribute(x.name) !== x.value) a.setAttribute(x.name, x.value);
  }
  // the same, also in what a person did to a field of it (ticked, chosen, typed), which its HTML does not say
  type Field = HTMLInputElement & HTMLOptionElement;
  const fields = (n: Node) => (n instanceof Element ? [...(n.matches('input,option') ? [n] : []), ...n.querySelectorAll('input,option')] : []) as Field[]; // prettier-ignore
  function equal(a: Node, b: Node): boolean {
    if (!a.isEqualNode(b)) return false;
    const to = fields(b);
    return fields(a).every((x, i) => x.checked === to[i].checked && x.selected === to[i].selected && x.value === to[i].value);
  }
  // what a person did to a field is not in its attributes. A field with the focus is being typed in: it keeps what it says
  function field(a: Element, b: Element) {
    if (a instanceof HTMLInputElement && b instanceof HTMLInputElement) {
      if (a.checked !== b.checked) a.checked = b.checked;
      if (a.value !== b.value && a !== document.activeElement) a.value = b.value;
    } else if (a instanceof HTMLOptionElement && b instanceof HTMLOptionElement && a.selected !== b.selected) a.selected = b.selected;
  }
  // (what stands below a list that is still growing is shown when it has its place)
  function grow(a: Element, turns: (() => void)[], parts: number, later: (() => void)[], grows: boolean) {
    const block = a.closest('.lib-box') || a;
    if (grows) block.setAttribute('data-drawing', '');
    for (let i = 0; i < turns.length; i += parts) later.push(() => turns.slice(i, i + parts).forEach(f => f()));
    if (grows) later.push(() => block.removeAttribute('data-drawing'));
  }
  /** something new for the page: of a long list in it only the first part, the rest takes its turn */
  function fresh(n: Node, later: (() => void)[]): Node {
    if (n instanceof Element)
      for (const list of [...(n.matches('[data-parts]') ? [n] : []), ...n.querySelectorAll('[data-parts]')]) {
        const parts = Number(list.getAttribute('data-parts')) || Infinity,
          rest = [...list.childNodes].slice(parts);
        if (!rest.length) continue;
        for (const x of rest) x.remove();
        grow(list, rest.map(x => () => list.append(x)), parts, later, true); // prettier-ignore
      }
    return n;
  }
  function change(a: Node, b: Node, later: (() => void)[]) {
    if (kind(a) !== kind(b)) return void (a as ChildNode).replaceWith(fresh(b, later));
    if (!(a instanceof Element) || !(b instanceof Element)) {
      if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue;
      return;
    }
    if (equal(a, b)) return;
    attributes(a, b);
    children(a, b, later);
    field(a, b);
  }
  function children(a: Element, b: Element | DocumentFragment, later: (() => void)[]) {
    const next = [...b.childNodes],
      parts = Number(b instanceof Element && b.getAttribute('data-parts')) || Infinity,
      turns: (() => void)[] = [],
      count = a.childNodes.length;
    // each new one beside the old one it takes the place of: the next of its kind (a bar that comes above a table does not make the table again)
    const old: (ChildNode | null)[] = [];
    let at = a.firstChild;
    for (const n of next) {
      let x = at;
      while (x && kind(x) !== kind(n)) x = x.nextSibling;
      old.push(x);
      while (x && at !== x) {
        const gone = at!;
        at = gone.nextSibling;
        gone.remove();
      }
      if (x) at = x.nextSibling;
      else if (at) a.insertBefore(fresh(n, later), at);
    }
    // (what is too much goes at once: the page has the length it will have)
    while (at) {
      const gone = at;
      at = gone.nextSibling;
      gone.remove();
    }
    let now = 0;
    next.forEach((n, i) => {
      const had = old[i];
      if (n.parentNode === a || (had && equal(had, n))) return;
      const put = () => (had ? change(had, n, later) : void a.append(fresh(n, later)));
      if (now++ < parts) put();
      else turns.push(put);
    });
    if (!turns.length) return;
    grow(a, turns, parts, later, count < next.length);
  }

  /** puts a page in the box; `part` is called whenever there is more of it. The rest of a long list follows by itself: rest() */
  function put(box: HTMLElement, key: string, html: string, part: () => void = () => {}): void {
    const mine = ++turn,
      later: (() => void)[] = [],
      t = document.createElement('template');
    t.innerHTML = html;
    if (!shows(box, key)) box.replaceChildren();
    for (const x of box.querySelectorAll('[data-drawing]')) x.removeAttribute('data-drawing');
    // (what has the focus stays where it is on the screen, also when something comes above it: a page that is not scrolled moves for nobody)
    const f = window.scrollY > 0 && box.contains(document.activeElement) ? document.activeElement : null,
      top = f && f.getBoundingClientRect().top;
    children(box, t.content, later);
    if (f?.isConnected && top !== null && top >= 0 && top < innerHeight) {
      const by = f.getBoundingClientRect().top - top;
      if (Math.abs(by) >= 1) window.scrollBy(0, by);
    }
    shown.set(box, { key, first: box.firstElementChild });
    part();
    drawing = !later.length
      ? Promise.resolve()
      : new Promise(done => {
          const more = () => {
            if (mine !== turn || !shows(box, key)) return done();
            // (a window that is not shown gets no frames: it is drawn in one go)
            do later.shift()!();
            while (later.length && document.hidden);
            part();
            if (later.length) requestAnimationFrame(more);
            else done();
          };
          if (document.hidden) more();
          else requestAnimationFrame(more);
        });
  }

  const api = { put, shows, rest: () => drawing };
  root.LibraryDraw = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var LibraryDraw: typeof LibraryDrawLib;
