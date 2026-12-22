// Hall Control keys (SlotForge Rally): the ten fixed key caps of every Stage Desk, what each of them does in every run state (and which one is the next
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
  function caps(d: View, flying = false): SF.HallCap[] {
    const act = nextCap(d);
    return CAPS.map(([id, key, label]) => {
      const does = doesNow(id, d);
      return { id, key, label: labelOf(id, label, d, flying), enabled: !!does, act: id === act && !!does, does };
    });
  }

  type Ev = Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'> & { repeat?: boolean };
  const LETTERS: Record<string, SF.HallKeyHit> = {
    c: { on: 'desk', cap: 'call' },
    p: { on: 'desk', cap: 'practice' },
    ' ': { on: 'desk', cap: 'start' },
    escape: { on: 'desk', cap: 'stop' },
    b: { on: 'desk', cap: 'max' },
    enter: { on: 'desk', cap: 'accept' },
    r: { on: 'desk', cap: 'rerun' },
    n: { on: 'desk', cap: 'next' },
    m: { on: 'desk', cap: 'note' },
    t: { on: 'desk', cap: 'type' },
    g: { on: 'hall', what: 'slot' },
    a: { on: 'hall', what: 'announce' },
    f11: { on: 'hall', what: 'screen' },
    tab: { on: 'nextDesk' }
  };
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
    if (e.shiftKey) return key === 'c' ? { on: 'pickCar' } : null;
    return LETTERS[key] || null;
  }

  const api = { CAPS, caps, read };
  root.HallKeys = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var HallKeys: typeof HallKeysLib;
