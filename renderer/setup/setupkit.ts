// The pieces every page of Rally Setup is built from (SlotForge Rally): the controls (segmented choice, stepper, switch, list, text), the page note, a
// window, a menu, and wire(): one place that turns presses and typing into set(name, value) and act(name, element). Drawing again keeps what is being typed in.
// The HTML pieces are pure; win(), wire() and redraw() need the page.
const SetupKitLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const T: typeof HallTextLib = node ? require!('../hall/halltext.js') : root.HallText;
  const { esc, ico } = T;
  type Option = readonly [value: string | number, label: string];

  // ---- controls: every one of them names what it sets with data-in ----
  const seg = (name: string, options: readonly Option[], now: unknown, label: string, off = false) =>
    `<span class="ss-seg" role="group" aria-label="${esc(label)}">${options.map(([v, l]) => `<button type="button" data-in="${esc(name)}" data-v="${esc(v)}" class="${String(v) === String(now) ? 'on' : ''}" aria-pressed="${String(v) === String(now)}"${off ? ' disabled' : ''}>${esc(l)}</button>`).join('')}</span>`; // prettier-ignore
  const step = (name: string, v: number, o: { label: string; min?: number; max?: number; by?: number; unit?: string; off?: boolean }) => {
    const by = o.by ?? 1,
      b = (d: number, sign: string, say: string) => `<button type="button" class="ss-stepb" tabindex="-1" data-in="${esc(name)}" data-by="${d * by}" aria-label="${esc(say)}: ${esc(o.label)}"${o.off ? ' disabled' : ''}>${sign}</button>`; // prettier-ignore
    return `<span class="ss-step${o.off ? ' off' : ''}">${b(-1, '−', 'Less')}<input type="number" data-in="${esc(name)}" value="${esc(v)}" step="any"${o.min !== undefined ? ` min="${o.min}"` : ''}${o.max !== undefined ? ` max="${o.max}"` : ''} aria-label="${esc(o.label)}"${o.off ? ' disabled' : ''}>${b(1, '+', 'More')}${o.unit ? `<span class="ss-unit">${esc(o.unit)}</span>` : ''}</span>`; // prettier-ignore
  };
  const sw = (name: string, on: boolean, label: string, off = false) => `<input type="checkbox" class="ss-switch" data-in="${esc(name)}" aria-label="${esc(label)}"${on ? ' checked' : ''}${off ? ' disabled' : ''}>`; // prettier-ignore
  const pick = (name: string, options: readonly Option[], now: unknown, label: string, off = false) =>
    `<select data-in="${esc(name)}" aria-label="${esc(label)}"${off ? ' disabled' : ''}>${options.map(([v, l]) => `<option value="${esc(v)}"${String(v) === String(now ?? '') ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`; // prettier-ignore
  const input = (name: string, v: unknown, label: string, o: { type?: string; hold?: string; max?: number; off?: boolean } = {}) =>
    `<input type="${o.type || 'text'}" data-in="${esc(name)}" value="${esc(v)}" aria-label="${esc(label)}"${o.hold ? ` placeholder="${esc(o.hold)}"` : ''}${o.max ? ` maxlength="${o.max}"` : ''}${o.off ? ' disabled' : ''}>`; // prettier-ignore
  // a button that does something: data-do, and what it is about
  const btn = (act: string, label: string, o: { id?: string; cls?: string; icon?: string; title?: string; off?: boolean | string } = {}) =>
    `<button type="button" class="btn ${o.cls ?? 'sm'}" data-do="${esc(act)}"${o.id !== undefined ? ` data-id="${esc(o.id)}"` : ''}${o.off ? ' disabled' : ''}${typeof o.off === 'string' || o.title ? ` title="${esc(typeof o.off === 'string' ? o.off : o.title)}"` : ''}>${o.icon ? ico(o.icon, 15) : ''}${esc(label)}</button>`; // prettier-ignore
  const row = (title: string, hint: string, control: string, o: { cls?: string; under?: string } = {}) =>
    `<div class="ss-row${o.cls ? ' ' + o.cls : ''}"><div class="ss-t"><b>${esc(title)}</b>${hint ? `<span class="ss-desc">${esc(hint)}</span>` : ''}${o.under || ''}</div><div class="ss-ctl">${control}</div></div>`; // prettier-ignore

  // ---- parts of a page ----
  const head = (title: string, help: string, right = '', sub = '') =>
    `<div class="rq-head"><h1>${esc(title)}</h1><button type="button" class="ru-help" data-hlp-open="${esc(help)}" aria-label="Help: ${esc(title)}" title="Help">?</button>${sub ? `<span class="rq-sub">${esc(sub)}</span>` : ''}${right ? `<span class="rq-r">${right}</span>` : ''}</div>`; // prettier-ignore
  const note = (icon: string, lead: string, more: string, use = '') =>
    `<div class="rq-note"><span class="rq-tile">${ico(icon, 20)}</span><p class="rq-lead">${esc(lead)}</p><p class="rq-more">${esc(more)}</p>${use ? `<p class="rq-use">${ico('arrow', 14)}${esc(use)}</p>` : ''}</div>`; // prettier-ignore
  const empty = (icon: string, title: string, text: string, more = '') =>
    `<div class="rq-empty"><span class="rq-tile">${ico(icon, 20)}</span><div><h3>${esc(title)}</h3><p>${esc(text)}</p>${more}</div></div>`;
  // a menu under ⋯ (details, so it works from the keyboard)
  const menu = (label: string, items: string[]) =>
    items.length ? `<details class="ru-menu"><summary class="btn sm" aria-label="${esc(label)}" title="${esc(label)}">⋯</summary><div>${items.join('')}</div></details>` : ''; // prettier-ignore

  // ---- the page ----
  interface Hands {
    set?: (name: string, value: any, el: HTMLElement) => unknown; // any: text, a number or a tick, by the control
    act?: (name: string, el: HTMLElement) => unknown;
    /** a problem in one of the two (default: said in a window) */
    fail?: (text: string) => void;
  }
  // one listener per kind for a whole box; it stays when the box is drawn again
  function wire(box: HTMLElement, hands: Hands) {
    const run = async (f: () => unknown) => {
      try {
        await f();
      } catch (e) {
        console.warn('Rally Setup:', e);
        const text = (e as Error)?.message || String(e);
        if (hands.fail) hands.fail(text);
        else await Dialog.alert(text);
      }
    };
    box.addEventListener('click', (ev: MouseEvent) => {
      const t = ev.target as HTMLElement,
        b = t.closest('[data-do],[data-in][data-v],[data-in][data-by]') as HTMLElement | null;
      if (!t.closest('.ru-menu')) box.querySelectorAll('.ru-menu[open]').forEach((m: Element) => m.removeAttribute('open'));
      if (!b || !box.contains(b) || (b as HTMLButtonElement).disabled) return;
      if (b.dataset.do !== undefined) {
        b.closest('.ru-menu')?.removeAttribute('open');
        return void run(() => hands.act?.(b.dataset.do!, b));
      }
      if (b.dataset.v !== undefined) return void run(() => hands.set?.(b.dataset.in!, b.dataset.v, b));
      const field = b.parentElement!.querySelector('input') as HTMLInputElement,
        lo = field.min === '' ? -Infinity : Number(field.min),
        hi = field.max === '' ? Infinity : Number(field.max),
        n = Math.round((Number(field.value) + Number(b.dataset.by)) * 1000) / 1000,
        v = Math.max(lo, Math.min(hi, n));
      field.value = String(v);
      void run(() => hands.set?.(b.dataset.in!, v, field));
    });
    box.addEventListener('change', (ev: Event) => {
      const f = ev.target as HTMLInputElement;
      if (f.dataset?.in === undefined) return;
      if (f.type === 'number') {
        // (an empty field is no number: the old one is drawn again)
        const n = f.value.trim() === '' ? NaN : Number(f.value);
        const v = Number.isFinite(n) ? Math.max(f.min === '' ? -Infinity : Number(f.min), Math.min(f.max === '' ? Infinity : Number(f.max), n)) : null; // prettier-ignore
        return void run(() => hands.set?.(f.dataset.in!, v, f));
      }
      void run(() => hands.set?.(f.dataset.in!, f.type === 'checkbox' ? f.checked : f.value, f));
    });
  }
  // writes a part of the page again and gives the focus back to the control that had it
  function redraw(el: HTMLElement, html: string) {
    const had = document.activeElement as HTMLElement | null,
      inside = !!had && el.contains(had),
      key = (x: HTMLElement) => ['in', 'v', 'by', 'do', 'id', 'rv', 'ra', 'at'].map(k => x.dataset[k] ?? '').join('|'),
      name = inside ? key(had!) : '',
      caret = inside && had instanceof HTMLInputElement && had.type !== 'number' ? had.selectionStart : null;
    el.innerHTML = html;
    if (!name.replaceAll('|', '')) return;
    const back = ([...el.querySelectorAll('button,input,select,textarea,summary')] as HTMLElement[]).find(x => key(x) === name);
    back?.focus({ preventScroll: true });
    if (back instanceof HTMLInputElement && caret !== null) {
      try {
        back.setSelectionRange(caret, caret);
      } catch {
        /* a date or a time has no caret */
      }
    }
  }
  /** a window over the page. draw() gives all of it; close(v) ends it with an answer. before() may keep it open (changes that are not saved) */
  function win<V>(o: {
    label: string;
    cls?: string;
    draw: () => string;
    before?: () => Promise<boolean>;
    hands: (w: { draw(): void; close(v?: V): void; box: HTMLDialogElement; fail(text: string): void }) => Hands;
  }): Promise<V | null> {
    return new Promise(done => {
      const box = document.createElement('dialog');
      let answer: V | null = null,
        asking = false;
      box.className = `rh rh-dlg rq ru-win ${o.cls || ''}`;
      box.setAttribute('aria-label', o.label);
      const w = {
        box,
        draw: () => {
          const top = [...box.querySelectorAll('[data-scroll]')].map(x => x.scrollTop);
          redraw(box, o.draw());
          // (a new list is at its top: writing that too would lay the page out once more before the window is shown)
          box.querySelectorAll('[data-scroll]').forEach((x: Element, i: number) => {
            if (top[i]) x.scrollTop = top[i];
          });
        },
        close: (v?: V) => {
          answer = v ?? null;
          box.close();
        },
        fail: (text: string) => {
          const p = box.querySelector('.rh-err');
          if (p) p.textContent = text;
          else void Dialog.alert(text);
        }
      };
      const leave = async () => {
        if (asking) return;
        asking = true;
        const ok = !o.before || (await o.before());
        asking = false;
        if (ok) box.close();
      };
      const hands = o.hands(w);
      wire(box, { fail: w.fail, ...hands, act: (name, el) => (name === 'close' ? leave() : hands.act?.(name, el)) });
      box.addEventListener('cancel', (ev: Event) => {
        if (ev.target !== box) return;
        ev.preventDefault();
        void leave();
      });
      box.addEventListener('close', (ev: Event) => {
        if (ev.target !== box) return;
        box.remove();
        done(answer);
      });
      document.body.appendChild(box);
      w.draw();
      box.showModal();
    });
  }
  const frame = (o: { eyebrow: string; title: string; under?: string; right?: string; body: string; foot: string; err?: boolean }) =>
    `<header class="ru-wh"><div><span class="rq-eye">${esc(o.eyebrow)}</span><h2>${esc(o.title)}</h2>${o.under || ''}</div><span class="rq-r">${o.right || ''}<button type="button" class="btn sm ghost" data-do="close" aria-label="Close">×</button></span></header>${o.body}<p class="rh-err" role="alert"></p><footer class="ru-wf">${o.foot}</footer>`; // prettier-ignore

  /** one or more questions in a small window; check() gives a sentence when an answer cannot be used */
  function ask<A extends Record<string, any>>(o: {
    title: string;
    eyebrow?: string;
    text?: string;
    ok: string;
    start: A;
    rows: (a: A) => string;
    check?: (a: A) => string;
    danger?: boolean;
    wide?: boolean;
  }): Promise<A | null> {
    // any: an answer per control -- prettier-ignore
    const a: Record<string, any> = structuredClone(o.start); // any: as A
    return win<A>({
      label: o.title,
      cls: o.wide ? 'ru-mid' : 'ru-small',
      draw: () => frame({ eyebrow: o.eyebrow || 'Rally Setup', title: o.title, body: `<div class="ru-wb" data-scroll>${o.text ? `<p class="rq-hint">${esc(o.text)}</p>` : ''}${o.rows(a as A)}</div>`, foot: `${btn('close', 'Cancel', { cls: '' })}${btn('ok', o.ok, { cls: 'primary' })}` }), // prettier-ignore
      hands: w => ({
        set(name, v) {
          a[name] = v;
          w.draw();
        },
        act(name) {
          if (name !== 'ok') return;
          const why = o.check?.(a as A);
          if (why) return w.fail(why);
          w.close(a as A);
        }
      })
    });
  }
  /** a reason is needed: it goes into the audit trail */
  const reason = async (title: string, text: string, ok: string) =>
    (
      await ask({
        title,
        text,
        ok,
        start: { reason: '' },
        rows: a => row('Reason', '', input('reason', a.reason, 'Reason', { max: 200 }), { cls: 'ru-wide' }),
        check: a => (String(a.reason).trim() ? '' : 'Write it down first: it goes into the audit trail.')
      })
    )?.reason.trim() || null;

  // a file of the computer as text (null: cancelled)
  function openFile(accept: string): Promise<string | null> {
    return new Promise((done, no) => {
      const f = document.createElement('input');
      f.type = 'file';
      f.accept = accept;
      f.addEventListener('cancel', () => done(null));
      f.addEventListener('change', () => {
        const x = f.files?.[0];
        if (!x) return done(null);
        if (x.size > 8 * 1024 * 1024) return no(new Error('This file is too large.'));
        x.text().then(done, no);
      });
      f.click();
    });
  }

  const api = { esc, ico, seg, step, sw, pick, input, btn, row, head, note, empty, menu, wire, redraw, win, frame, ask, reason, openFile }; // prettier-ignore
  root.SetupKit = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var SetupKit: typeof SetupKitLib;
