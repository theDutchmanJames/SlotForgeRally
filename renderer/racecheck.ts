// The status lights of the main menu (2.4.0, SlotForgeRestyle.md "Status Lights"): what the three lights say and what their drop-down shows.
// Timing (a line per stage), Next (what must be fixed before the start, what is good to know, what is ready) and Network. Red: must be put right;
// amber: good to know; green: ready; grey: off. Pure: Home gives it what it knows (home/homepage.ts status), the main menu draws it (mainbar.ts).
const RaceCheckLib = (function (root: any) {
  // any: the page's global object (window, or globalThis in Node): RaceCheck is set on it
  const esc = (s: string | null | undefined) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]
    );
  const RANK = { bad: 3, warn: 2, ok: 1, off: 0 };
  const worst = (items: { level: string }[]) =>
    items.reduce(
      (w: string, x: { level: string }) => ((RANK as Record<string, number>)[x.level] > (RANK as Record<string, number>)[w] ? x.level : w),
      'off'
    ); // (only things that are off: grey)
  const plural = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;

  // the rally of tonight (home/homepage.ts status): its three subjects come worked out
  function build(r: SF.HomeStatus) {
    const bad = r.next.filter(x => x.level === 'bad').length,
      warn = r.next.filter(x => x.level === 'warn').length,
      timingLevel = worst(r.timing),
      sections: SF.RaceCheckSection[] = [
        { key: 'race', title: 'Next', items: r.next, level: r.running && !bad ? (warn ? 'warn' : 'ok') : worst(r.next), note: bad ? `Not ready: ${bad} to fix` : !r.name ? '' : `${r.running ? 'Running' : 'Ready'}${warn ? ` · ${warn} to know` : ''}` }, // prettier-ignore
        { key: 'timing', title: r.stages ? `Timing · ${plural(r.stages, 'stage', 'stages')}` : 'Timing', items: r.timing, level: timingLevel, note: r.stages ? (r.timed === r.stages ? 'Every stage is timed' : `${r.timed} of ${r.stages} timed`) : '' }, // prettier-ignore
        { key: 'sharing', title: 'Network', items: r.network, level: worst(r.network), note: '' }
      ];
    return { sections, lights: { timing: timingLevel, race: sections[0].level, sharing: sections[2].level }, ready: !bad, bad, warn, foot: r.foot, word: r.running ? 'Running' : !r.name ? 'No rally' : bad || timingLevel === 'bad' ? 'Not ready' : 'Ready' }; // prettier-ignore
  }

  const COLOR = { bad: '#e5484d', warn: '#f2b705', ok: '#3ecf8e', off: '#5b6270' };
  const NAMES = { timing: 'Timing', race: 'Next', sharing: 'Network' };
  // the button of the main menu: three lights in the order Timing, Next, Network
  function lightsHtml(c: { lights: Record<string, string>; word?: string }, open: boolean) {
    const say = (k: string) =>
      `${(NAMES as Record<string, string>)[k]}: ${({ bad: 'needs you', warn: 'good to know', ok: 'ready', off: 'off' } as Record<string, string>)[c.lights[k]]}`;
    return `<button type="button" class="mb-st" id="mb-st" aria-haspopup="dialog" aria-expanded="${open ? 'true' : 'false'}" title="${esc(['timing', 'race', 'sharing'].map(say).join(' · '))}" aria-label="Status: ${esc(['timing', 'race', 'sharing'].map(say).join(', '))}">${c.word ? `<em>${esc(c.word)}</em>` : ''}${[
      'timing',
      'race',
      'sharing'
    ]
      .map(k => `<i class="${esc(c.lights[k])}" style="--c:${(COLOR as Record<string, string>)[c.lights[k]]}" aria-hidden="true"></i>`)
      .join('')}<b aria-hidden="true">▾</b></button>`;
  }
  const mark = { ok: '✓', bad: '!', warn: 'i', off: '–' };
  // the drop-down: a section per light, what is in it, a button to put it right; along the bottom what is in the database
  function panelHtml(c: { sections: any[]; foot?: string }, o: { live?: string } = {}) {
    // any: the sections of build(), looked up by key (the types would keep the ones that are not found)
    return `${['timing', 'race', 'sharing']
      .map(k => c.sections.find((s: SF.RaceCheckSection) => s.key === k))
      .filter(s => s && s.items.length)
      .map(
        s =>
          `<section class="mbs-sec" data-sec="${esc(s.key)}"><div class="mbs-h" style="--c:${(COLOR as Record<string, string>)[s.level]}"><i aria-hidden="true"></i><b>${esc(s.title)}</b>${s.note ? `<small>${esc(s.note)}</small>` : ''}</div><ul>${s.items
            .map(
              (x: SF.RaceCheckItem) =>
                `<li class="${esc(x.level)}"><i aria-hidden="true">${(mark as Record<string, string>)[x.level]}</i><span>${esc(x.title)}${x.sub && x.sub !== x.title ? `<small>${esc(x.sub)}</small>` : ''}${x.inputs ? `<em class="mbs-in">${x.inputs.map(i => `<b class="${i.ok ? 'ok' : 'warn'}">${esc(i.text)}</b>`).join('')}</em>` : ''}</span>${x.fix ? `<button type="button" class="btn" data-st-go="${esc(x.fix.go)}">${esc(x.fix.label)}</button>` : '<span></span>'}</li>`
            )
            .join('')}</ul></section>`
      )
      .join(
        ''
      )}${c.foot || o.live ? `<div class="mbs-foot"><span>${esc(c.foot || '')}</span>${o.live ? `<span>${esc(o.live)}</span>` : ''}</div>` : ''}`;
  }

  const api = { build, lightsHtml, panelHtml, COLOR, worst };
  root.RaceCheck = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RaceCheck: typeof RaceCheckLib;
