// The keyboard as a timing device: one key per stage (F1 for stage 1 … F5, or another key), for a stage without hardware and as the backup of every other
// stage. A press is "the next timing point of this stage": the engine makes it the start, the splits and the finish in turn. Typed times and paper time
// cards are times by hand too; Hall Control asks for them (typeTime).
// The keys are read only where a page listens to them (Hall Control, the sensor test): read() says what a key is, press() is the press.
const KeyboardDeviceLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const Facts: typeof DeviceFactsLib = node ? require!('./devicefacts.js') : root.DeviceFacts;
  const ID = 'keyboard';
  type Settings = SF.Settings | null | undefined;
  type Stage = Pick<SF.RallyStage, 'stage' | 'id'>;

  // the keys Hall Control uses itself (hallkeys.ts: a club can choose them), and full screen. (F1 with Shift stays Help everywhere)
  const taken = (settings: Settings): string[] => {
    const K: typeof HallKeysLib = node ? require!('./hall/hallkeys.js') : root.HallKeys;
    return [...Object.values(K.keysOf(settings)), 'F11', 'F12'];
  };
  const usual = (stage: number) => (stage >= 1 && stage <= 5 ? 'F' + stage : '');
  const keyOf = (s: Stage, settings: Settings): string => settings?.stageSources?.[s.id]?.key || usual(s.stage);
  // the name of a pressed key as it is kept: 'F3', 'K', '7'; '' for one that cannot be a timing key
  function nameOf(e: Pick<KeyboardEvent, 'key' | 'code'>): string {
    const key = String(e.key || '');
    if (/^F([1-9]|1\d)$/.test(key)) return key;
    const digit = /^(?:Digit|Numpad)(\d)$/.exec(e.code || '');
    if (digit) return digit[1];
    return /^[a-z]$/i.test(key) ? key.toUpperCase() : '';
  }
  // whether a key can be the key of a stage: '' or why not
  function whyNot(key: string, s: Stage, stages: readonly (Stage & { name: string })[], settings: Settings): string {
    if (!key) return 'Choose a function key, a letter or a digit.';
    if (taken(settings).includes(key)) return `${key} already does something else in the app. Choose another key.`;
    const other = stages.find(x => x.id !== s.id && keyOf(x, settings) === key);
    return other ? `${key} is the key of stage ${other.stage} ${other.name}.` : '';
  }
  const range = (stages: readonly Stage[], settings: Settings) => {
    const keys = stages.map(s => keyOf(s, settings)).filter(Boolean);
    const run = keys.every((k, i) => k === 'F' + (i + 1));
    return run && keys.length > 1 ? `F1–F${keys.length}` : keys.join(' · ');
  };

  // What a key press means, or null when it is no key of a stage: press (the next timing point), undo (Ctrl+Shift with the key: the last press was wrong)
  // or type (Ctrl with the key: type a time). field: a text field has the focus.
  type Ev = Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'> & { repeat?: boolean };
  function read(
    e: Ev,
    stages: readonly Stage[],
    settings: Settings,
    field = false
  ): { stage: number; act: 'press' | 'undo' | 'type' } | null {
    if (e.repeat || e.altKey) return null;
    const key = nameOf(e);
    if (!key || (field && (!/^F\d/.test(key) || settings?.keysInFields === false))) return null;
    const s = stages.find(x => keyOf(x, settings) === key);
    if (!s) return null;
    const ctrl = e.ctrlKey || e.metaKey;
    // (Ctrl with a letter or a digit is a shortcut of the page)
    if (ctrl && !/^F\d/.test(key)) return null;
    if (e.shiftKey && !ctrl) return null;
    return { stage: s.stage, act: ctrl ? (e.shiftKey ? 'undo' : 'type') : 'press' };
  }
  // whether a press of the backup key counts now: 'fails' (the usual choice) only while the source of the stage does not answer
  const counts = (settings: Settings, sourceAnswers: boolean) => {
    const w = settings?.backupKeys || 'fails';
    return w === 'always' || (w === 'fails' && !sourceAnswers);
  };

  function create(o: { settings: () => Settings }) {
    const events = new Set<(id: string, e: SF.DeviceEvent) => void>();
    const inputOf = (stage: number) => 'key:' + stage;
    const press = (stage: number, at = performance.now()) => events.forEach(f => f(ID, { input: inputOf(stage), at, raw: 'key press' }));
    const instance = (): SF.DeviceInstance => ({
      id: ID,
      kind: ID,
      name: 'Keyboard',
      detail: '',
      about: 'Always there',
      connected: true,
      status: { state: 'ok', text: 'Ready', short: 'by hand', health: [] },
      facts: Facts.of(ID),
      inputs: s => (s ? [{ id: inputOf(s.stage), label: keyOf(s, o.settings()) || 'typed times' }] : []),
      bindStage(stage, _roles, sink) {
        const D: typeof DevicesLib = node ? require!('./devices.js') : root.Devices,
          hall = D.toHall(sink),
          hear = (_id: string, e: SF.DeviceEvent) => {
            if (e.input === inputOf(stage.stage)) sink.crossing({ stage: stage.stage, role: 'next', tUs: hall(e.at), source: ID });
          };
        events.add(hear);
        return { off: () => void events.delete(hear), command() {} };
      }
    });
    const kind: SF.DeviceKind = {
      id: ID,
      name: 'Keyboard',
      icon: 'keyboard',
      instances: () => [instance()],
      onEvent(f) {
        events.add(f);
        return () => void events.delete(f);
      },
      onChange: () => () => {}
    };
    return { kind, press };
  }

  const api = { ID, taken, usual, keyOf, nameOf, whyNot, range, read, counts, create };
  root.KeyboardDevice = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var KeyboardDevice: typeof KeyboardDeviceLib;
