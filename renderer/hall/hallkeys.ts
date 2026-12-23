// Hall Control keys (SlotForge Rally): the ten key caps of every Stage Desk, what each of them does in every run state (and which one is the next
// action), and which key goes where: letters to the focused desk, Ctrl+1…5 choose the desk, F1–F5 are the backup timing keys of their own stage whichever
// desk has focus. Pure: no page. A cap that cannot be used now is dimmed, never hidden.
const HallKeysLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  // (loads after the hall)
  const Keys = (): typeof KeyboardDeviceLib => (node ? require!('../keyboarddevice.js') : root.KeyboardDevice);
  type View = Pick<SF.RallyHallDeskView, 'state' | 'held' | 'attempt' | 'commands' | 'next' | 'group' | 'expected'>;
  const CAPS: [SF.HallCapId, string, string][] = [
    ['call', 'C', 'Call car'],
    ['practice', 'P', 'Practice'],
    ['start', 'Space', 'Start'],
    ['stop', 'Esc', 'Stop'],
    ['max', 'B', 'Max time'],
    ['accept', 'Enter', 'Accept'],
    ['rerun', 'R', 'Re-run'],
    ['next', 'N', 'Next car'],
    ['note', 'M', 'Note'],
    ['type', 'T', 'Type time']
  ];

  // ---- the keys of App Settings › Rally Director ----
  // (settings.hallKeys: what is not there, or cannot be a key, has its usual key. A key is kept as it is written on the cap: 'C', '7', 'Space')
  type Settings = SF.Settings | null | undefined;
  const ACTIONS: readonly [SF.HallKeyId, string, string][] = [...CAPS, ['slot', 'G', 'Next slot'], ['announce', 'A', 'Announce']];
  const GOOD = /^(?:[A-Z0-9]|Space|Esc|Enter)$/;
  function keysOf(settings: Settings): Record<SF.HallKeyId, string> {
    const own = settings?.hallKeys || {},
      out = {} as Record<SF.HallKeyId, string>,
      mine = (id: SF.HallKeyId) => typeof own[id] === 'string' && GOOD.test(own[id]);
    // (two for one key: the first of the list that asked for it keeps it, and the other its usual key, or none when that is taken)
    for (const [id] of ACTIONS) if (mine(id) && !Object.values(out).includes(own[id])) out[id] = own[id];
    for (const [id, key] of ACTIONS) out[id] ??= Object.values(out).includes(key) ? '' : key;
    return out;
  }
  const settingsNow = (): Settings => (typeof state !== 'undefined' && state ? state.settings : null);
  /** the key of an action, for a page that shows it */
  const keyOf = (id: SF.HallKeyId, settings: Settings = settingsNow()) => keysOf(settings)[id];
  /** the name of a pressed key as it is kept, '' for one that cannot be chosen */
  function nameOf(e: Pick<KeyboardEvent, 'key' | 'code'>): string {
    const key = String(e.key || ''),
      digit = /^(?:Digit|Numpad)(\d)$/.exec(e.code || '');
    if (digit) return digit[1];
    return key === ' ' ? 'Space' : key === 'Escape' ? 'Esc' : key === 'Enter' ? key : /^[a-z]$/i.test(key) ? key.toUpperCase() : /^\d$/.test(key) ? key : ''; // prettier-ignore
  }
  /** whether a key can be the key of an action: '' or why not. stages: the timing keys that are in use */
  function whyNot(key: string, id: SF.HallKeyId, settings: Settings, stages: readonly Pick<SF.RallyStage, 'stage' | 'id'>[] = []): string {
    if (!GOOD.test(key)) return 'Choose a letter, a digit, Space, Enter or Esc.';
    const now = keysOf(settings),
      other = ACTIONS.find(([x]) => x !== id && now[x] === key);
    if (other) return `${key} is the key of ${other[2]}. Give that another key first.`;
    const s = stages.find(x => Keys().keyOf(x, settings) === key);
    return s ? `${key} is the timing key of stage ${s.stage}.` : '';
  }

  // what a cap does in this state; null: nothing
  function doesNow(id: SF.HallCapId, d: View): SF.HallDo | null {
    const can = (c: SF.RallyCommandName) => d.commands.includes(c),
      run = (...commands: SF.RallyCommandName[]): SF.HallDo => ({ commands });
    switch (id) {
      case 'call':
        if (d.state === 'Idle') return d.next.length ? run('next') : { pad: 'call' };
        if (d.state === 'Void') return run('call');
        return d.state === 'CarCalled' ? { pad: 'callAgain' } : null;
      case 'practice':
        return can('practice') ? run('practice') : null;
      case 'start':
        if (d.held) return run('continueRun');
        for (const c of ['start', 'arm', 'restartJump'] as const) if (can(c)) return run(c);
        return null;
      case 'stop':
        for (const c of ['stop', 'abort', 'endPractice'] as const) if (can(c)) return run(c);
        return null;
      case 'max':
        // (in the countdown Abort comes first)
        return can('breakdown') && d.state !== 'Countdown' ? run('breakdown') : null;
      case 'accept':
        return can('accept') ? run('accept') : null;
      case 'rerun':
        return can('rerun') && d.state !== 'Idle' ? { pad: 'rerun' } : null;
      case 'next':
        if (!d.next.length) return null;
        if (d.state === 'CarCalled') return run('skip', 'next');
        if (d.state === 'MaxTime' || d.state === 'DNF') return run('accept', 'next');
        return can('next') ? run('next') : null;
      case 'note':
        return can('note') && d.attempt !== null ? { pad: 'note' } : null;
      case 'type':
        if (['Finished', 'MaxTime', 'DNF'].includes(d.state)) return { pad: 'review' };
        return ['Countdown', 'JumpStart', 'Closed'].includes(d.state) ? null : { pad: 'type' };
    }
  }
  // the cap that moves the desk on
  function nextCap(d: View): SF.HallCapId | null {
    switch (d.state) {
      case 'Idle':
        return d.next.length ? 'call' : null;
      case 'Void':
        return 'call';
      case 'CarCalled':
        return d.commands.includes('practice') ? 'practice' : 'start';
      case 'Practice':
      case 'JumpStart':
        return 'start';
      case 'Ready':
        return d.commands.includes('start') ? 'start' : null;
      case 'Running':
        return d.held ? 'start' : null;
      case 'Finished':
      case 'MaxTime':
      case 'DNF':
        return 'accept';
      default:
        return null;
    }
  }
  function labelOf(id: SF.HallCapId, label: string, d: View, flying: boolean): string {
    if (id === 'start') return d.held ? 'Continue' : d.state === 'JumpStart' ? 'Restart' : flying ? 'Arm' : label;
    if (id === 'stop') return d.state === 'Countdown' || d.state === 'Ready' ? 'Abort' : label;
    if (id === 'type') return ['Finished', 'MaxTime', 'DNF'].includes(d.state) ? 'Correct' : label;
    return label;
  }
  // the ten caps of a desk, always in the same order; flying: the stage has a flying start, so there is nothing to start by hand
  function caps(d: View, flying = false, settings: Settings = settingsNow()): SF.HallCap[] {
    const act = nextCap(d),
      keys = keysOf(settings);
    return CAPS.map(([id, , label]) => {
      const does = doesNow(id, d);
      return { id, key: keys[id], label: labelOf(id, label, d, flying), enabled: !!does, act: id === act && !!does, does };
    });
  }

  type Ev = Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'> & { repeat?: boolean };
  // Where a key goes, or null when Hall Control does nothing with it. `stages`: how many desks there are. `busy`: a field or a window has the keys, so
  // only the backup timing keys and the hall stop count.
  // The keys of the stages are the ones of the settings (keyboarddevice.ts); without the stages themselves F1 to F5.
  function read(
    e: Ev,
    stages: number,
    busy = false,
    own?: { stages: readonly Pick<SF.RallyStage, 'stage' | 'id'>[]; settings: SF.Settings }
  ): SF.HallKeyHit | null {
    const key = String(e.key).toLowerCase(),
      ctrl = e.ctrlKey || e.metaKey;
    if (e.repeat || e.altKey) return null;
    // (Shift+Esc on every key cap: Windows keeps Ctrl+Esc for its Start menu; where the app does get Ctrl+Esc it works too)
    if (key === 'escape' && (ctrl || e.shiftKey)) return { on: 'hall', what: 'stop' };
    const t = Keys().read(e, own?.stages || Array.from({ length: stages }, (_, i) => ({ stage: i + 1, id: '' })), own?.settings, busy);
    if (t) return { on: 'timing', stage: t.stage, ...(t.act === 'press' ? {} : { act: t.act }) };
    if (/^f[1-9]$/.test(key)) return null;
    if (busy) return null;
    if (ctrl) {
      const n = /^(?:Digit|Numpad)([1-9])$/.exec(e.code || '')?.[1] ?? (/^[1-9]$/.test(key) ? key : '');
      return n && !e.shiftKey && Number(n) <= stages ? { on: 'focus', stage: Number(n) } : null;
    }
    if (key === 'f11') return e.shiftKey ? null : { on: 'hall', what: 'screen' };
    if (key === 'tab') return e.shiftKey ? null : { on: 'nextDesk' };
    const name = nameOf(e),
      keys = keysOf(own?.settings),
      id = name ? ACTIONS.find(([x]) => keys[x] === name)?.[0] : undefined;
    if (!id) return null;
    // (Shift with the key of Call car: choose which car)
    if (e.shiftKey) return id === 'call' ? { on: 'pickCar' } : null;
    return id === 'slot' || id === 'announce' ? { on: 'hall', what: id } : { on: 'desk', cap: id };
  }

  const api = { CAPS, ACTIONS, caps, read, keysOf, keyOf, nameOf, whyNot };
  root.HallKeys = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var HallKeys: typeof HallKeysLib;
