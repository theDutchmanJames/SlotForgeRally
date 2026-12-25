// What each kind of timing device can do for a stage, in one list (the pattern of SlotForge Grid's devicefacts.ts). The checks of stagesources.ts, the
// pages and the sensor test ask this list, never the name of a device; a new device only fills in its own row.
//   LIST      the kinds side by side
//   DEFAULTS  what a device that says nothing about it is taken to do: time any role, nothing else
//   of()      the facts of a kind, with what the device itself says on top
//   cannot()  why a device cannot time a stage at all, in words; '' when it can
const DeviceFactsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  type Facts = SF.DeviceFacts;
  const ANY_START = ['standing', 'flying', 'power', 'manual'] as const;
  const DEFAULTS: Facts = {
    unit: 'the device',
    inputs: 'roles',
    starts: ANY_START,
    lights: false,
    power: false,
    marshal: false,
    maxCut: false,
    byHand: false,
    virtual: false,
    mute: false
  };
  const LIST: Record<string, Partial<Facts>> = {
    board: { unit: 'the board', lights: true, power: true, marshal: true, maxCut: true },
    // the box of a lap counter takes no commands for a stage. A Trackmate has up to eight sensors on one clock, so each can be a start, a split, a finish
    // or a lap line. (Its one relay is for the whole box, so it is no output of a stage; its Trackcall button reaches every stage it times.) A DS measures
    // laps, a clock per lane: a lane can only be a lap line. Neither has start lights, so with a standing start they count down on the screen: the car waits
    // before the sensor, and its first crossing is its departure (an early one is a jump start).
    trackmate: { unit: 'the Trackmate', inputs: 'sensors', starts: ['standing', 'flying', 'manual'], marshal: true },
    ds: { unit: 'the DS', inputs: 'lapLine', starts: ['standing', 'flying', 'manual'], mute: true, oneBridge: true },
    // one key, for whatever the stage expects next; the start lights are on the screen
    keyboard: { unit: 'the keyboard', inputs: 'next', byHand: true },
    virtual: { unit: 'the virtual hall', lights: true, power: true, marshal: true, maxCut: true, virtual: true }
  };
  const of = (kind: string, own: Partial<Facts> = {}): Facts => ({ ...DEFAULTS, ...LIST[kind], ...own });

  const the = (f: Facts) => f.unit[0].toUpperCase() + f.unit.slice(1);
  // (the start of a stage is no reason: it can be made a flying start, see needsFlying)
  function cannot(f: Facts, s: SF.RallyStage): string {
    if (f.inputs === 'lapLine' && s.startFinish) return `${the(f)} only has lap lines: ${s.name} needs a start and a finish sensor.`;
    return '';
  }
  const needsFlying = (f: Facts, startType: SF.RallyCfg['run']['startType']) =>
    !f.starts.includes(startType) && f.starts.includes('flying');

  const api = { DEFAULTS, LIST, of, cannot, needsFlying, the };
  root.DeviceFacts = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var DeviceFacts: typeof DeviceFactsLib;
