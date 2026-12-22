// (2.4.0, SlotForgeRestyle.md "Profile Cards") Settings as named profiles: a page lists the Club default (the settings, used by a race setup that chooses no
// profile) and the profiles as cards, with which race setups use them; a race setup chooses one. A profile record holds the same keys as the settings, so
// one reader reads both, and the editor of the settings edits whichever profile is open.
// The base of the rulebooks and their sections (SlotForge Rally, WP2): a kind of profile is added with register(); nothing uses one yet.
// Pure part (tested without a screen): KINDS, register, usedBy, copyOf, nameError. The page uses the app's globals.
const ProfilesLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const esc = (s: unknown) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]
    );
  const KINDS: Record<string, SF.ProfileKind> = {};
  const register = (kind: string, K: SF.ProfileKind) => {
    KINDS[kind] = K;
  };
  // the race setups that use a profile (id '' = the Club default)
  function usedBy(kind: string, setups: SF.RaceSetup[] | null | undefined, id: string | null | undefined, ids: unknown[] = []) {
    const K = KINDS[kind],
      known = new Set<unknown>(ids);
    return (setups || [])
      .filter((s: SF.RaceSetup) => !!s && (!K.uses || K.uses(s)))
      .filter((s: SF.RaceSetup) => {
        const own = s[K.field] && known.has(s[K.field]) ? s[K.field] : ''; // (a profile that is gone: the Club default)
        return own === (id || '');
      })
      .map((s: SF.RaceSetup) => s.name || 'Race setup');
  }
  // the settings of a profile (or of the settings): only its own keys
  function copyOf(kind: string, from: Record<string, unknown> | null | undefined) {
    const out = {};
    for (const k of KINDS[kind].keys)
      if (from && from[k] !== undefined) (out as Record<string, unknown>)[k] = JSON.parse(JSON.stringify(from[k]));
    return out;
  }
  function nameError(name: string | null | undefined, others: unknown[] = []) {
    const n = String(name || '').trim();
    if (!n) return 'Give the profile a name.';
    if (n.length > 60) return 'Use 60 letters or fewer.';
    if (/^club default$/i.test(n)) return 'That name is kept for the Club default.';
    if (
      others.some(
        o =>
          String(o || '')
            .trim()
            .toLowerCase() === n.toLowerCase()
      )
    )
      return 'Another profile has that name.';
    return '';
  }

  // ---- which profile the editor of a kind is editing: null = the Club default (the settings) ----
  const editing: Record<string, SF.RecordBase | null | undefined> = {};
  const source = (kind: string) => editing[kind] || (typeof state !== 'undefined' ? state.settings : {});
  async function save(kind: string, patch: Partial<SF.Settings>) {
    const rec = editing[kind];
    if (!rec) {
      state.settings = await api.setSettings(patch);
      return state.settings;
    }
    await api.update(KINDS[kind].entity, rec.id, patch);
    Object.assign(rec, patch);
    return rec;
  }
  const eyebrow = (kind: string, fallback: string) =>
    editing[kind] ? `${KINDS[kind].one} · ${editing[kind].name || 'Profile'}` : `Club default · ${fallback}`;

  // ---- the page: the Club default and the profiles as cards ----
  async function render(kind: string, box: HTMLElement, note = '') {
    const K = KINDS[kind];
    const [list, setups] = await Promise.all([api.list(K.entity).catch(() => []), api.list('racesetups').catch(() => [])]);
    if (box.isConnected === false) return;
    const ids = list.map(r => r.id);
    const ico = (n: string) => (typeof Icons !== 'undefined' && Icons.has && Icons.has(n) ? Icons.svg(n, { size: 20, stroke: 1.8 }) : '');
    const card = (rec: SF.RecordBase | null, src: SF.RecordBase | SF.Settings) => {
      const used = usedBy(kind, setups, rec ? rec.id : '', ids),
        rows = K.rows ? K.rows(src) : [];
      return `<article class="pf-card${rec ? '' : ' pf-def'}" data-pf="${rec ? esc(rec.id) : ''}" style="--pf:${K.tone}"><div class="pf-top"><span class="pf-ic">${ico(K.icon)}</span><div><span class="pf-k">${esc(K.title)}</span><h3>${esc(rec ? rec.name || 'Profile' : 'Club default')}</h3></div>${
        rec ? '' : '<span class="pf-badge" title="Used by a race setup that chooses no profile">Club default</span>'
      }</div><div class="pf-chips">${(K.chips ? K.chips(src) : [])
        .filter(Boolean)
        .map(p => `<span>${esc(p)}</span>`)
        .join('')}</div><div class="pf-rows">${rows
        .map(([title, text]) => `<div><b>${esc(title)}</b><span>${esc(text)}</span></div>`)
        .join('')}</div><div class="pf-used">${
        used.length
          ? `Used by ${used
              .slice(0, 3)
              .map((n: string) => `<b>${esc(n)}</b>`)
              .join(', ')}${used.length > 3 ? ` +${used.length - 3}` : ''}`
          : rec
            ? 'Not used by a race setup yet'
            : 'Used by setups that choose no profile'
      }</div><div class="pf-foot"><button type="button" class="btn sm" data-pf-edit>Edit</button><button type="button" class="btn sm" data-pf-copy>Copy</button>${
        rec
          ? `<button type="button" class="btn sm ghost" data-pf-rename>Rename</button><button type="button" class="btn sm ghost pf-del" data-pf-del${used.length ? ` title="Used by ${esc(used.join(', '))}"` : ''}>Delete</button>`
          : ''
      }</div></article>`;
    };
    box.innerHTML = `<div class="pf"><div class="pf-bar"><button type="button" class="btn primary" data-pf-new>＋ New profile</button><span>${esc(K.explainer || 'A race setup chooses one; the Club default is used when it chooses none.')}</span></div>${note ? `<p class="pf-note" role="status">${esc(note)}</p>` : ''}<div class="pf-grid">${card(null, state.settings)}${list
      .map(r => card(r, r))
      .join('')}</div><div class="pf-ed" hidden></div></div>`;
    box.onclick = async (ev): Promise<any> => {
      // any: the paths return what they call (Dialog.alert gives unknown), and noImplicitReturns takes only any or void here
      const b = (ev.target as Element).closest && (ev.target as Element).closest('button');
      if (!b || !box.contains(b)) return;
      const c = b.closest('[data-pf]'),
        rec = c && c.dataset.pf ? list.find(r => r.id === c.dataset.pf) : null;
      const names = list.map(r => r.name);
      if (b.hasAttribute('data-pf-new') || b.hasAttribute('data-pf-copy')) {
        const from = b.hasAttribute('data-pf-copy') ? (rec ? rec : state.settings) : null;
        const name = await ask(
          b.hasAttribute('data-pf-copy') ? `Copy of ${rec ? rec.name : 'Club default'}` : '',
          names,
          b.hasAttribute('data-pf-copy') ? 'Copy the profile' : 'New ' + K.one
        );
        if (name === null) return;
        const made = await api.add(K.entity, {
          name,
          ...copyOf(kind, from || (K.standard ? K.standard() : {}))
        });
        editing[kind] = made;
        await render(kind, box, `${name} is made. Choose it in a race setup.`);
        return open(kind, box);
      }
      if (b.hasAttribute('data-pf-rename') && rec) {
        const name = await ask(
          rec.name,
          names.filter(n => n !== rec.name),
          'Rename the profile'
        );
        if (name === null) return;
        await api.update(K.entity, rec.id, { name });
        return render(kind, box);
      }
      if (b.hasAttribute('data-pf-del') && rec) {
        const used = usedBy(kind, setups, rec.id, ids);
        if (used.length)
          return Dialog.alert(
            `${rec.name} is used by ${used.join(', ')}.\n\nChoose another profile in ${used.length === 1 ? 'that race setup' : 'those race setups'} first.`
          );
        if (!(await Dialog.confirm(`Delete the profile "${rec.name}"?\n\nThis can't be undone.`, { ok: 'Delete', danger: true }))) return;
        await api.remove(K.entity, rec.id);
        return render(kind, box, `${rec.name} is deleted.`);
      }
      if (b.hasAttribute('data-pf-edit')) {
        editing[kind] = rec;
        return open(kind, box);
      }
    };
  }
  // the editor of before, for the profile that is open, as its window; when it is closed the cards are drawn again
  async function open(kind: string, box: HTMLElement) {
    const K = KINDS[kind];
    const host = box.querySelector('.pf-ed');
    if (!host) return;
    host.hidden = false;
    host.innerHTML = '';
    if (K.edit) await K.edit(host);
    let tries = 0;
    const pop = () => {
      const go = host.querySelector('.sy-lopen');
      if (go) {
        go.click();
        // (the editor draws itself again as it saves: the whole editor area is watched; closed = no window of it is open any more)
        if (typeof MutationObserver !== 'undefined') {
          const mo = new MutationObserver(() => {
            const form = host.querySelector('.rsform');
            if (!form || (form.hidden && !host.querySelector('.rsform.sy-pop'))) {
              mo.disconnect();
              editing[kind] = null;
              if (box.isConnected !== false) render(kind, box);
            }
          });
          mo.observe(host, { attributes: true, attributeFilter: ['hidden', 'class'], subtree: true, childList: true });
        }
      } else if (tries++ < 20) setTimeout(pop, 25);
    };
    pop();
  }
  // a name, asked in the app's own window: the name, or null
  function ask(value: unknown, others: unknown[], title: string) {
    return new Promise<string | null>(resolve => {
      const d = document.createElement('dialog');
      d.className = 'appdlg pf-ask';
      d.innerHTML = `<h3>${esc(title)}</h3><label class="pf-f">Name<input type="text" maxlength="60" value="${esc(value)}" autocomplete="off"></label><p class="pf-err" role="alert"></p><div class="row appdlg-buttons"><button type="button" class="btn" data-no>Cancel</button><button type="button" class="btn primary" data-yes>Save</button></div>`;
      document.body.appendChild(d);
      const input = d.querySelector('input'),
        err = d.querySelector('.pf-err');
      const done = (v: string | null) => {
        d.close();
        d.remove();
        resolve(v);
      };
      const yes = (): string | void => {
        const e = nameError(input.value, others);
        if (e) return (err.textContent = e);
        done(input.value.trim());
      };
      d.querySelector('[data-yes]').onclick = yes;
      d.querySelector('[data-no]').onclick = () => done(null);
      input.onkeydown = (ev: KeyboardEvent) => ev.key === 'Enter' && yes();
      d.addEventListener('cancel', ev => {
        ev.preventDefault();
        done(null);
      });
      d.showModal();
      input.focus();
      input.select();
    });
  }

  const api_ = { KINDS, register, usedBy, copyOf, nameError, editing, source, save, eyebrow, render, open };
  root.Profiles = api_;
  if (typeof module !== 'undefined') module.exports = api_;
  return api_;
})(typeof window !== 'undefined' ? window : globalThis);
declare var Profiles: typeof ProfilesLib;
