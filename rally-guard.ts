'use strict';
// A rally that is open in Hall Control, as the main process knows it: the main window says which one and which cars are on a stage (rally:open). While it is
// open nothing may replace or reload the database, whatever button or key asked for it; an automatic backup waits until no car drives; the computer and its
// screen stay awake (App Settings, Performance); closing the app with a car on a stage asks first.
interface GuardOptions {
  /** the setting: keep the computer awake (on unless it is false) */
  awakeOn(): boolean;
  /** no sleep from now on, and the function that ends it (Electron's powerSaveBlocker) */
  keepAwake(): () => void;
  /** the last car that drove is off its stage, or the rally is closed */
  onQuiet?(): void;
}
const clean = (x: unknown, n: number) => String(x ?? '').replace(/\s+/g, ' ').trim().slice(0, n); // prettier-ignore

function createRallyGuard(o: GuardOptions) {
  let now: SF.RallyOpen | null = null,
    release: (() => void) | null = null,
    watched: Electron.WebContents | null = null;
  const driving = () => !!now?.cars.some(c => c.driving);
  function awake() {
    const want = !!now && o.awakeOn();
    if (want && !release) release = o.keepAwake();
    else if (!want && release) {
      release();
      release = null;
    }
  }
  /** what the main window says; null: no rally is open. Anything that is not a rally counts as none. */
  function set(m: any) {
    // any: untrusted IPC payload, checked here
    const was = driving(),
      id = m && typeof m === 'object' ? clean(m.eventId, 200) : '';
    now = id
      ? {
          eventId: id,
          name: clean(m.name, 80) || 'A rally',
          cars: (Array.isArray(m.cars) ? m.cars : [])
            .slice(0, 50)
            .map((c: any) => ({ stage: Number(c?.stage) || 0, no: clean(c?.no, 12) || '?', driving: c?.driving === true })) // any: as m
        }
      : null;
    awake();
    if (was && !driving()) o.onQuiet?.();
  }
  /** the page of the main window: gone, crashed or loaded again, it has no hall any more */
  function watch(wc: Electron.WebContents) {
    if (watched === wc) return;
    watched = wc;
    const off = () => set(null);
    wc.on('render-process-gone', off);
    wc.on('destroyed', off);
    wc.on('did-start-navigation', (_e: unknown, _url: string, inPage: boolean, isMain: boolean) => {
      if (isMain !== false && !inPage) off();
    });
  }
  /** '' or the sentence that refuses it. what: 'before you import or restore data' */
  const refusal = (what: string) =>
    now ? `The rally "${now.name}" is open. Close the rally first (Hall Control, Tools, Close this rally) ${what}.` : '';
  /** throws the refusal */
  function free(what: string) {
    const why = refusal(what);
    if (why) throw Error(why);
  }
  /** the question before the app closes, or null when no car is on a stage */
  function question(): { message: string; detail: string } | null {
    if (!now?.cars.length) return null;
    const list = now.cars.map(c => `car ${c.no} on stage ${c.stage}`),
      text = list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}` : list[0],
      many = now.cars.length > 1,
      drive = now.cars.filter(c => c.driving).length;
    return {
      message: many ? 'Cars are still on a stage.' : 'A car is still on a stage.',
      detail:
        `${now.name}: ${text}.\n` +
        (drive ? `The run of a car that is driving stops without a time: that car drives again when you go on with the rally. ` : '') +
        'Accepted results stay saved, and Home offers to go on with the rally the next time.'
    };
  }
  return {
    set,
    watch,
    refusal,
    free,
    question,
    /** the setting changed */
    awake,
    isOpen: () => !!now,
    isEvent: (id: unknown) => !!now && now.eventId === id,
    driving
  };
}
module.exports = { createRallyGuard };
export type { createRallyGuard }; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
