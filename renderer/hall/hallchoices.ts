// What a club chooses for the desks of Hall Control and the Director page of a phone (App Settings › Rally Director): the pads of that page, the reasons
// that are offered with a correction, and the words of a marshal note. Settings can come from a backup or another version, so every list is made good
// here; nothing chosen gives the usual lists. The keys of a desk are in hallkeys.ts. Pure: no page.
const HallChoicesLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const Keys: typeof HallKeysLib = node ? require!('./hallkeys.js') : root.HallKeys;
  const Pads: typeof AdjustPadLib = node ? require!('../adjustpad.js') : root.AdjustPad;
  type Settings = SF.Settings | null | undefined;
  type Note = SF.HallNoteWord;

  // ---- the pads of the Director page ----
  // (the last field: whether it is there when nothing was chosen)
  const PADS: readonly [SF.DirectorPad, string, boolean][] = [
    ...Keys.CAPS.map(([id, , label]): [SF.DirectorPad, string, boolean] => [id, label, true]),
    ['dnf', 'Did not finish', false],
    ['correct', 'Correct the last car', true],
    ['points', 'Championship points', false]
  ];
  const pads = (s: Settings): SF.DirectorPad[] => {
    const own = s?.directorPads;
    return PADS.filter(([id, , on]) => (Array.isArray(own) ? own.includes(id) : on)).map(x => x[0]);
  };

  // ---- the reasons ----
  const GROUPS: readonly [SF.HallReasonGroup, string][] = [
    ['time', 'Edit a time'],
    ['type', 'Type a time'],
    ['cards', 'Paper time cards'],
    ['penalty', 'Time penalty'],
    ['void', 'Void · re-run'],
    ['max', 'Max time'],
    ['dnf', 'Did not finish'],
    ['more', 'Other changes of a run']
  ];
  const REASONS: Readonly<Record<SF.HallReasonGroup, readonly string[]>> = {
    time: ['Beam triggered by hand', 'Beam missed the car', 'Wrong car on the stage', 'Typing error'],
    type: ['Beam missed the car', 'No hardware', 'Time card'],
    cards: ['Time card', 'No hardware', 'Computer was off'],
    penalty: ['Second jump start', 'Marshal saw the car standing still', 'Cut the track', 'Late to the line'],
    void: ['Wrong car on the stage', 'Beam missed the car', 'Other car on the track', 'Power failure'],
    max: ['Breakdown', 'Not finished in time', 'Outside help'],
    dnf: ['Breakdown', 'Driver stopped', 'Off the track'],
    more: ['Did not start', 'Car not as inspected', 'Entered by mistake', 'Decision of the Director']
  };
  const MOST = 12,
    LONG = 80;
  /** lines of text, or a list, as a clean list: no empty ones, none twice */
  function lines(v: unknown): string[] {
    const list = typeof v === 'string' ? v.split('\n') : Array.isArray(v) ? v : [];
    const out = list.filter((x): x is string => typeof x === 'string').map(x => x.replace(/\s+/g, ' ').trim().slice(0, LONG)).filter(Boolean); // prettier-ignore
    return [...new Set(out)].slice(0, MOST);
  }
  function reasons(s: Settings, group: SF.HallReasonGroup): readonly string[] {
    const own = lines(s?.hallReasons?.[group]);
    return own.length ? own : REASONS[group];
  }

  // ---- the words of a marshal note ----
  // (a word of the club is a note of the kind "other" with that text: the kinds themselves count in the results and for damage)
  const NOTES: readonly [SF.RallyNote['kind'], string][] = [
    ['deslot', 'Deslot'],
    ['carPutBack', 'Car put back'],
    ['barrier', 'Touched the barrier'],
    ['offTrack', 'Off the track'],
    ['marshalSlow', 'Slow marshal'],
    ['beamMiss', 'Beam missed the car']
  ];
  function notes(s: Settings): Note[] {
    const off = Array.isArray(s?.hallNotes?.off) ? s!.hallNotes!.off! : [];
    return [
      ...NOTES.filter(([k]) => !off.includes(k)).map(([kind, label]) => ({ kind, label })),
      ...lines(s?.hallNotes?.own).map(label => ({ kind: 'other' as const, label }))
    ];
  }

  /** all of it for the Director page of a phone */
  const forPhones = (s: Settings): Omit<SF.RallyFrameDesk, 'rules'> => ({
    pads: pads(s),
    steps: Pads.valuesOf(s || {}, 'time'),
    pointSteps: Pads.valuesOf(s || {}, 'champ'),
    reasons: {
      time: [...reasons(s, 'time')],
      penalty: [...reasons(s, 'penalty')],
      void: [...reasons(s, 'void')],
      dnf: [...reasons(s, 'dnf')]
    },
    notes: notes(s)
  });

  const api = { PADS, pads, GROUPS, REASONS, reasons, lines, NOTES, notes, forPhones };
  root.HallChoices = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var HallChoices: typeof HallChoicesLib;
