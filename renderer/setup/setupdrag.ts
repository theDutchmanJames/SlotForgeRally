// Drag and drop on the pages of Rally Setup (SlotForge Rally): what can be picked up, where it can be dropped, and the mark on the place it would go. Every
// drag also has a button or a list that does the same, for the keyboard and a touch screen.
const SetupDragLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  interface Drag {
    item: string;
    target: string;
    /** may it go there? (default: anywhere but on itself) */
    may?: (from: HTMLElement, to: HTMLElement) => boolean;
    drop: (from: HTMLElement, to: HTMLElement) => unknown;
  }
  function wire(box: HTMLElement, ...kinds: Drag[]) {
    let from: HTMLElement | null = null,
      kind: Drag | null = null,
      over: HTMLElement | null = null;
    const mark = (el: HTMLElement | null) => {
      if (over === el) return;
      over?.classList.remove('ru-over');
      over = el;
      over?.classList.add('ru-over');
    };
    const to = (ev: DragEvent) => {
      const t = from && kind ? ((ev.target as HTMLElement).closest?.(kind.target) as HTMLElement | null) : null;
      return t && t !== from && box.contains(t) && (!kind!.may || kind!.may(from!, t)) ? t : null;
    };
    const end = () => {
      mark(null);
      from?.classList.remove('ru-drag');
      box.classList.remove('ru-dragging');
      from = kind = null;
    };
    box.addEventListener('dragstart', (ev: DragEvent) => {
      const t = ev.target as HTMLElement;
      kind = kinds.find(k => t.closest?.(k.item + '[draggable="true"]')) || null;
      from = kind ? (t.closest(kind.item) as HTMLElement) : null;
      if (!from) return;
      ev.dataTransfer!.effectAllowed = 'move';
      ev.dataTransfer!.setData('text/plain', from.textContent || '');
      from.classList.add('ru-drag');
      box.classList.add('ru-dragging');
    });
    box.addEventListener('dragover', (ev: DragEvent) => {
      const t = to(ev);
      mark(t);
      if (t) ev.preventDefault();
    });
    box.addEventListener('drop', (ev: DragEvent) => {
      const t = to(ev),
        a = from,
        k = kind;
      if (!t || !a || !k) return end();
      ev.preventDefault();
      end();
      k.drop(a, t);
    });
    box.addEventListener('dragend', end);
  }
  const api = { wire };
  root.SetupDrag = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var SetupDrag: typeof SetupDragLib;
