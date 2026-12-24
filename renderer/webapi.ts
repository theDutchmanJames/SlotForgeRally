// The same `api` the app window gets from preload.js, for a browser on another device (network access).
// A browser gets the rally pages only: it can read, never write, and the Director pages ask for the password.
// In the app itself window.api already exists, so nothing here runs.
(function () {
  if (typeof window === 'undefined' || window.api) return;
  const getJson = async (u: string) => {
    const r = await fetch(u, { cache: 'no-store' });
    if (!r.ok) throw new Error(r.statusText);
    return r.json();
  };
  const postJson = async (u: string, data: unknown) => {
    const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const e: Error & { code?: string } = new Error(j.error || r.statusText);
      e.code = j.error;
      throw e;
    }
    return j;
  };
  const store = (k: string, v?: string | null) => {
    try {
      if (v === undefined) return JSON.parse(sessionStorage.getItem(k) || 'null');
      if (v === null) sessionStorage.removeItem(k);
      else sessionStorage.setItem(k, JSON.stringify(v));
    } catch {
      /* storage blocked */
    }
    return null;
  };
  const local: (v?: any) => any = v => {
    // any: what to store, or nothing; any: this device's own settings (parsed JSON)
    try {
      if (v === undefined) return JSON.parse(localStorage.getItem('slt-viewer') || '{}');
      localStorage.setItem('slt-viewer', JSON.stringify(v));
    } catch {
      /* storage blocked */
    }
    return v || {};
  };
  // (2.3.0) a QR code of App Settings opens this page with a one-time code: it logs this device in to the Race Director, then the code is gone from the address
  const pairCode = (/^#pair=([0-9a-f]{16,64})$/i.exec(location.hash) || [])[1] || '';
  if (pairCode) history.replaceState(null, '', location.pathname + location.search + '#rally');
  let pairError = '';
  let token = store('slt-token'),
    base = {};
  const no = () => Promise.reject(new Error('This device can only follow the race.'));
  // (SlotForge Rally) the rally, which pages the club has switched on, and the number of this device at the timing computer
  const rally = {
    lists: new Set<(m: SF.RallyMessage) => void>(),
    infoLists: new Set<() => void>(),
    layoutLists: new Set<() => void>(),
    info: { pages: null as SF.LivePages | null, paused: false },
    id: '',
    here: { view: 'desk', of: '', shown: undefined as unknown }
  };
  // (one at a time, and then only what counts by then: of two that are under way at once the first can arrive last, and the timing computer would
  // go on with a page or a car that this device has left. Another connection does not wait for the one before it)
  let telling = '',
    more = false;
  const tellHere = async () => {
    const id = rally.id;
    more = true;
    if (!id || telling === id) return;
    telling = id;
    while (more && rally.id === id) {
      more = false;
      await postJson('/api/here', { id, ...rally.here, ...(rally.here.view === 'director' && token ? { token } : {}) }).catch(() => {});
    }
    if (telling === id) telling = '';
  };
  let es: EventSource | null = null,
    retryT: ReturnType<typeof setTimeout> | null = null,
    retryMs = 2000;
  // (audit 2026-11) whether the live stream is up, for a "Reconnecting" sign: { connected, since }
  const link = { connected: false, since: Date.now() },
    linkLists = new Set<(link: { connected: boolean; since: number }) => void>();
  const setLink = (on: boolean) => {
    if (link.connected === on) return;
    link.connected = on;
    link.since = Date.now();
    linkLists.forEach(f => f({ ...link }));
  };
  const stream = () => {
    if (es || typeof EventSource === 'undefined') return;
    if (retryT) clearTimeout(retryT);
    es = new EventSource('/events?rally=1');
    const mine = es;
    const hear = (name: string, f: (data: any) => void) =>
      // any: wire data of the timing computer
      mine.addEventListener(name, (e: MessageEvent) => {
        lastEventAt = Date.now();
        try {
          f(JSON.parse(e.data));
        } catch {
          /* bad message */
        }
      });
    const info = (change: Partial<typeof rally.info>) => {
      Object.assign(rally.info, change);
      rally.infoLists.forEach(f => f());
    };
    hear('hello', d => {
      const again = !!rally.id;
      rally.id = String(d.id || '');
      tellHere();
      info(d.info || {});
      if (again) rally.layoutLists.forEach(f => f()); // (what was saved while this device was away)
    });
    hear('rally', m => rally.lists.forEach(f => f(m)));
    hear('pages', pages => info({ pages }));
    hear('screens', d => info({ paused: !!d.paused }));
    hear('layouts', () => rally.layoutLists.forEach(f => f()));
    // (after the stream reconnects, for instance when the wifi dropped or Timing let go of a device that fell behind, the whole state is fetched again:
    // a new picture snapshot of the same race may have been missed. Audit 2026-11: the moving part goes along, so the next message fits and is not
    // fetched a second time)
    es.addEventListener('open', () => {
      retryMs = 2000;
      setLink(true);
    });
    // (audit 2026-11) an answer that is not a stream (503: too many connections, or Timing restarting its server) ends an EventSource for good:
    // make a new one after a while, longer each time (up to 30 s)
    es.addEventListener('error', () => {
      if (es !== mine) return;
      setLink(false);
      if (mine.readyState !== 2) return; // (CONNECTING: the browser tries again by itself)
      mine.close();
      es = null;
      retryT = setTimeout(stream, retryMs);
      retryMs = Math.min(30000, retryMs * 2);
    });
  };
  let lastEventAt = 0;
  const reconnectNow: (force?: boolean) => boolean = force => {
    if (!force && link.connected && es && es.readyState === 1) return false;
    if (retryT) clearTimeout(retryT);
    retryT = null;
    retryMs = 2000;
    if (es) {
      try {
        es.close();
      } catch {
        /* gone */
      }
      es = null;
    }
    stream();
    return true;
  };
  if (typeof document !== 'undefined' && document.addEventListener)
    document.addEventListener('visibilitychange', () => {
      // (a phone that slept may hold a connection that only looks open: nothing came for a while, so a new one)
      if (document.visibilityState === 'visible' && rally.lists.size) reconnectNow(Date.now() - lastEventAt > 5000);
    });
  if (typeof window.addEventListener === 'function')
    window.addEventListener('online', () => {
      if (rally.lists.size) reconnectNow();
    });
  window.api = {
    web: true,
    schema: () => getJson('/api/schema'),
    getSettings: async () => {
      base = await getJson('/api/settings');
      return { ...base, ...local() };
    }, // what this device chose itself (leaderboard options...) stays on this device
    // (a null takes the setting out of this device's own, so the computer's shows again: the Driver stats page uses it to go back to the layout of the computer)
    setSettings: async (patch: Record<string, unknown>) => {
      const next = { ...local(), ...patch };
      Object.keys(next).forEach(k => {
        if (next[k] === null) delete next[k];
      });
      local(next);
      return { ...base, ...local() };
    },
    ownSettings: () => local(), // what this device chose itself (the Driver stats page tells a layout of its own from the computer's)
    list: (e: string) => getJson('/api/list/' + encodeURIComponent(e)),
    customFields: (e: string) => getJson('/api/custom/' + encodeURIComponent(e)),
    dbPath: async () => '',
    perfStats: async () => null, // (a browser on another device has no link to the core of the app)
    // the rally pages (livephones.ts, liveshow.ts)
    // (as this device may see it; before the stream has said who this is there is nothing to ask: the stream brings the rally itself)
    rallyLiveGet: async () => (rally.id ? (await getJson('/api/rally?id=' + encodeURIComponent(rally.id))).message : null),
    onRallyLive: (f: (m: SF.RallyMessage) => void) => {
      rally.lists.add(f);
      stream();
      return () => rally.lists.delete(f);
    },
    rallyInfo: () => rally.info,
    onRallyInfo: (f: () => void) => {
      rally.infoLists.add(f);
      return () => rally.infoLists.delete(f);
    },
    // (a layout, a design or the look of the app was saved on the timing computer: a browser screen reads them again)
    onLayouts: (f: () => void) => {
      rally.layoutLists.add(f);
      return () => rally.layoutLists.delete(f);
    },
    // (which page this device is on, for the list on the timing computer; a browser screen also says what it shows)
    rallyHere: (view: string, of = '', shown?: unknown) => {
      rally.here = { view, of, shown };
      tellHere();
    },
    // (what the page home of a screen says: the next rally, or none)
    screenNext: () => getJson('/api/next'),
    screenOf: (id: string) => getJson('/api/screen/' + encodeURIComponent(id)),
    // the service card of the car this phone follows
    rallyCard: async (car: string, loop: number, card: unknown): Promise<SF.LiveAnswer> => {
      try {
        return await postJson('/api/service', { id: rally.id, car, loop, card });
      } catch (e: any) {
        // any: a rejected request: an error with its code
        return { ok: false, error: e.message || 'The timing computer did not answer.' };
      }
    },
    // a command of a Director page, and what the timing computer says to it
    rallyCommand: async (cmd: unknown): Promise<SF.LiveAnswer> => {
      try {
        return await postJson('/api/rally', { token, cmd });
      } catch (e: any) {
        // any: a rejected request: an error with its code
        if (e.code === 'login') {
          token = null;
          store('slt-token', null);
          return { ok: false, error: 'Your Director login ran out. Log in again.' };
        }
        return {
          ok: false,
          error: e.code === 'bad command' ? 'This could not be sent.' : e.message || 'The timing computer did not answer.'
        };
      }
    },
    liveLink: () => ({ ...link }),
    // (2.5.2) reconnect now: a tap on the Reconnecting pill, or a phone that wakes up or gets its wifi back (no waiting for the next try)
    liveReconnect: () => reconnectNow(true),
    onLiveLink: (f: (link: { connected: boolean; since: number }) => void) => {
      linkLists.add(f);
      return () => linkLists.delete(f);
    },
    liveFullscreen: async (on?: boolean) => {
      try {
        const d = document,
          want = on === undefined ? !d.fullscreenElement : !!on;
        if (want) await d.documentElement.requestFullscreen();
        else if (d.fullscreenElement) await d.exitFullscreen();
        return !!d.fullscreenElement;
      } catch {
        return false;
      }
    },
    // the Director
    directorInfo: () => getJson('/api/director'),
    directorAuthed: () => !!token,
    // the page to open first ('director' after scanning a pairing QR code, else '') and the pairing itself (resolves when done; pairError says why it failed)
    startPage: () => (pairCode ? 'director' : ''),
    pairing: () => paired,
    pairError: () => pairError,
    directorLogin: async (password: string) => {
      const r = await postJson('/api/auth', { password });
      token = r.token;
      store('slt-token', token);
      tellHere(); // (a Director page gets its buttons now)
    },
    add: no,
    update: no,
    remove: no,
    addCustomField: no,
    removeCustomField: no,
    setCustomFieldGroup: no,
    exportPdf: async () => ({ saved: false }),
    exportPng: async () => ({ saved: false })
  } as any; // any: the phone's smaller api (SF.Api describes the computer's, where every method is there)
  const paired = !pairCode
    ? Promise.resolve(false)
    : postJson('/api/pair', { code: pairCode }).then(
        r => {
          token = r.token;
          store('slt-token', token);
          tellHere(); // (a Director page gets its buttons now)
          return true;
        },
        e => {
          pairError =
            e.code === 'pair'
              ? 'This QR code was already used or is too old. Make a new one in App Settings on the timing computer, or log in with the password.'
              : 'Could not pair: ' + e.message;
          return false;
        }
      );
  // a browser opens straight onto the rally pages (livephones.ts), also with the address of the old race pages (#live) that somebody kept
  if (!location.hash || location.hash === '#live') location.hash = '#rally';
})();
