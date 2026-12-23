// The page "home" of a live screen (SlotForge Rally): the name of the rally, its start and a countdown, in the look of the Home page. Without a planned
// rally the name and the logo of the club. A window of the app, a browser that is a screen and the pictures in the Live Screens page show the same.
const LiveHomeLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const T: typeof HallText = typeof module !== 'undefined' ? require!('./hall/halltext.js') : root.HallText;
  const { esc } = T;
  const ASK_MS = 30000;

  /** what the page says at a moment: the rally that is open, else the next one that is planned, else nothing (the club) */
  function model(f: SF.RallyFrame | null, next: SF.LiveNext | null, wall: number): SF.LiveHomeView | null {
    if (f) {
      const { name, date, state, runs } = f.event,
        first = next?.id === f.event.id ? next.at : null;
      if (state === 'provisional' || state === 'final') return { name, date, at: null, line: 'The rally is over' };
      if (runs || state === 'running') return { name, date, at: null, line: 'The rally is under way' };
      return { name, date, at: first, line: first !== null && first <= wall ? 'The rally is about to start' : '' };
    }
    if (!next) return null;
    if (next.stage)
      return { name: next.name, date: next.date, at: null, line: next.stage === 'over' ? 'The rally is over' : 'The rally is under way' };
    return {
      name: next.name,
      date: next.date,
      at: next.at,
      line: next.at !== null && next.at <= wall ? 'The rally is about to start' : ''
    };
  }
  /** which page it is: the name of the rally with its countdown, the hall while it is under way, or the podium at the end */
  function phase(f: SF.RallyFrame | null): 'name' | 'hall' | 'over' {
    if (!f) return 'name';
    const { state, runs } = f.event;
    if (state === 'provisional' || state === 'final') return 'over';
    return runs || state === 'running' ? 'hall' : 'name';
  }
  const two = (n: number) => String(n).padStart(2, '0');
  /** the countdown: days, hours and minutes; in the last day hours, minutes and seconds. Nothing at the start itself */
  function left(at: number | null, wall: number): [string, string][] {
    const s = at === null ? 0 : Math.ceil((at - wall) / 1000);
    if (s <= 0) return [];
    if (s > 86400) {
      const m = Math.ceil(s / 60);
      return [[String(Math.floor(m / 1440)), Math.floor(m / 1440) === 1 ? 'day' : 'days'], [two(Math.floor(m / 60) % 24), 'hours'], [two(m % 60), 'min']]; // prettier-ignore
    }
    return [[two(Math.floor(s / 3600)), 'hours'], [two(Math.floor(s / 60) % 60), 'min'], [two(s % 60), 'sec']]; // prettier-ignore
  }
  /** the page but for the numbers of the countdown */
  function html(v: SF.LiveHomeView | null, club: { name: string; logo: string; header: string; logoLeft: boolean }): string {
    if (!v)
      return `<div class="lh-club">${club.logo ? `<img class="lh-logo" src="${esc(club.logo)}" alt="">` : club.name ? '' : MARK}${club.name ? `<h1>${esc(club.name)}</h1>` : ''}</div>`; // prettier-ignore
    const when = [v.date ? T.day(v.date, true) : '', v.at === null ? '' : `starts at ${T.hm(v.at)}`].filter(Boolean).join(' · ');
    return `<div class="hm-hero lh-hero${club.header ? ` has-pic${club.logoLeft ? ' logo-left' : ''}` : ''}">${club.header || T.HERO_ART}<div class="hm-band"><div class="hm-flag" aria-hidden="true"></div><h2>${esc(v.name)}</h2><p class="hm-sub">${esc([club.name, when].filter(Boolean).join(' · '))}</p>${v.line ? `<p class="rm-now lh-line">${esc(v.line)}</p>` : v.at !== null ? '<div class="rm-cdn lh-left"></div>' : ''}</div></div>`; // prettier-ignore
  }
  const MARK = '<span class="ls-name-mark"><img src="assets/brand/rally-icon.png" alt=""><img class="ls-name-word" src="assets/brand/rally-wordmark-dark.svg" alt="SlotForge Rally"></span>'; // prettier-ignore

  /** draws the page in an element and keeps it up to date (a second at a time); returns what stops it */
  function mount(el: HTMLElement, frame: () => { f: SF.RallyFrame | null; wall: number }): () => void {
    let next: SF.LiveNext | null = null,
      ahead = 0, // (the clock of the timing computer against the one of this screen)
      asked = -Infinity,
      seen = '',
      own: SF.Settings | null = null,
      cells = '',
      done = false;
    async function ask() {
      asked = performance.now();
      try {
        const m = (await api.screenNext()) as { now: number; rally: SF.LiveNext | null };
        if (done) return;
        next = m.rally;
        ahead = m.now - Date.now();
      } catch (e) {
        console.error('The next rally could not be read:', e); // (what was there stays, and it is asked again)
      }
      draw();
    }
    function draw() {
      if (done) return;
      const { f, wall } = frame(),
        now = f ? wall : Date.now() + ahead,
        S = state.settings,
        v = model(f, next, now),
        key = JSON.stringify(v);
      // (the pictures of the settings are large: they are only looked at again when the settings came in again)
      if (key !== seen || S !== own) {
        el.innerHTML = html(v, {
          name: (S.appName || '').trim(),
          logo: S.clubLogo || '',
          header: homeHeaderHtml(S),
          logoLeft: Banner.logoOn(S) && Banner.logoLeft(S)
        });
        seen = key;
        own = S;
        cells = '';
      }
      const box = el.querySelector('.lh-left');
      if (box && v) {
        const list = left(v.at, now),
          words = list.map(x => x[1]).join();
        if (words !== cells) {
          cells = words;
          box.innerHTML = list.map(([, w]) => `<div><b></b><small>${w}</small></div>`).join('');
        }
        [...box.querySelectorAll('b')].forEach((b, i) => T.text(b, list[i][0]));
      }
      if (!f && performance.now() - asked > ASK_MS) void ask();
    }
    void ask();
    const timer = setInterval(draw, 1000);
    return () => {
      done = true;
      clearInterval(timer);
    };
  }

  const pub = { model, phase, left, html, mount };
  root.LiveHome = pub;
  if (typeof module !== 'undefined') module.exports = pub;
  return pub;
})(typeof window !== 'undefined' ? window : globalThis);
declare var LiveHome: typeof LiveHomeLib;
