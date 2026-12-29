// The timing devices of the hall and the stages they time (renderer/devices.ts, stagesources.ts, devicefacts.ts, keyboarddevice.ts, virtualhall.ts,
// lapboxes.ts). A kind of device registers once; it has one or more instances ('ds', 'board:A', 'board:B'), all connected at the same time. A stage takes
// its roles (start, split, finish, lap line) from inputs of instances. Moments of a device (`at`) are ms on the computer's steady clock
// (performance.now()); what goes to the engine (tUs) is µs on the clock of the hall.
declare namespace SF {
  /** how a USB serial port is recognised as this kind (HwDetect.VENDORS) */
  interface DeviceUsb {
    vid: number;
    /** a port with this vendor is very likely this kind */
    likely?: boolean;
    name?: string;
    hint?: string;
  }
  /** an input that can be a role of a stage: a pin of a board, a lane of a lap counter, a key */
  interface DeviceInput {
    id: string;
    /** 'A9', 'lane 1', 'F3' */
    label: string;
    /** what the device itself says it is (a board's own layout): suggested when a stage is given to the device */
    role?: RallyRole;
    lane?: RallyLane;
    /** the inputs that belong together (the stage slot of a board): a stage takes all its roles from one group */
    group?: string;
  }
  /** what a device can do for a stage (devicefacts.ts) */
  interface DeviceFacts {
    /** 'the DS', 'the board': the part that acts, for the words on the screens */
    unit: string;
    /** what its inputs can be: 'roles' anything, and it knows itself what each one is; 'sensors' anything a person says (one clock for all of them);
     *  'lapLine' only a lap line; 'next' a key that is every role in turn */
    inputs: 'roles' | 'sensors' | 'lapLine' | 'next';
    /** the ways a stage it times can start */
    starts: readonly RallyCfg['run']['startType'][];
    /** outputs per stage */
    lights: boolean;
    power: boolean;
    /** a button the marshal of a stage can press */
    marshal: boolean;
    /** cuts the power at max time by itself */
    maxCut: boolean;
    /** all its lanes pass under one timing bridge */
    oneBridge?: true;
    /** its times are taken by hand (the result is marked M) */
    byHand: boolean;
    /** nothing real is timed */
    virtual: boolean;
    /** it says nothing between two cars, so nobody can tell a quiet box from a dead one */
    mute: boolean;
  }
  type DeviceState = 'ok' | 'warn' | 'looking' | 'off';
  interface DeviceStatus {
    state: DeviceState;
    /** 'Connected', 'Listening', 'Older sketch', 'Not set up' */
    text: string;
    /** the short word on a stage card: 'listening', '4 ms' */
    short?: string;
    /** connected, but nothing comes in: its stages are not timed */
    silent?: boolean;
    /** lines about its health, for the Devices page */
    health?: string[];
  }
  /** something a device reported at one of its inputs */
  interface DeviceEvent {
    input: string;
    at: number;
    /** the same moment on a clock of the device itself (ms), and which clock: events of one clock keep the device's own differences */
    hw?: number;
    clock?: string;
    /** the steps between its events are certain (the device counts them), so a late message never moves them */
    sure?: boolean;
    /** the crossings of this input that got lost just before this one, when the device can tell */
    missed?: number;
    /** no crossing, but something to say on every stage the device times (the DS was stopped by hand) */
    note?: string;
    /** a car stands on the sensor ('on') or has left it ('off'): no crossing */
    covered?: 'on' | 'off';
    /** what came in, for Diagnostics */
    raw?: string;
  }
  /** an input of a device that has a role on a stage */
  interface StageRole extends RallyRoleAt {
    /** the instance: 'board:A' */
    device: string;
    /** its input: 'A9', 'lane:1' */
    input: string;
  }
  /** what a stage may ask of its device beside the times */
  type StageOutput = 'lights' | 'power' | 'marshal';
  /** what times a stage, as it is saved (settings.stageSources, by the id of the stage) */
  interface StageSource {
    /** the instance that times it: gets the engine's commands and names the stage's source */
    device: string;
    /** (empty for the keyboard and the virtual hall: they are every role) */
    roles: StageRole[];
    outputs?: Partial<Record<StageOutput, boolean>>;
    /** this source needs a flying start, whatever the stage says */
    flying?: boolean;
    /** the backup key, when it is not the usual one */
    key?: string;
    /** when its sensors were last all seen in the sensor test (epoch ms) */
    tested?: number;
  }
  /** (settings.devices, by instance id) what the app remembers of a device */
  interface DeviceSetting {
    name?: string;
    [field: string]: unknown;
  }
  /** where a bound stage delivers */
  interface DeviceSink {
    crossing(c: RallyCrossing & { stage: number }): void;
    status(s: RallyStatusEvent & { stage: number }): void;
    /** the clock of the hall, µs */
    nowUs(): number;
    /** a word for the desk of a stage: its device went away or came back, a crossing it could not time */
    notice?(n: DeviceNotice): void;
  }
  interface DeviceNotice {
    stage: number;
    device: string;
    kind: 'lost' | 'back' | 'missed' | 'covered' | 'box' | 'info';
    text: string;
    /** a sensor of this stage keeps switching (the voice says so too) */
    noisy?: true;
  }
  /** what the desk of a stage does now: only a device that drives cars itself (the virtual hall) wants to know */
  interface DeviceDeskHint {
    stage: number;
    /** two cars at once: whose desk */
    lane?: RallyLane;
    state: RallyDeskState;
    entryId: string | null;
    attempt: number | null;
    startUs: number | null;
    held: boolean;
  }
  interface DeviceBindOptions {
    /** the settings in force on the stage (default: the stage with the default rulebook) */
    cfg?: RallyStageCfg;
    /** the instance that times the stage, also when it has no role by name (the keyboard, the virtual hall) */
    device?: string;
    outputs?: Partial<Record<StageOutput, boolean>>;
    /** every sensor of the stage, also those of other devices */
    all?: readonly StageRole[];
    /** for the virtual hall: who drives, and the seed of the evening */
    entries?: readonly { entryId: string }[];
    seed?: number;
    noise?: Partial<RallySimNoise>;
    references?: Record<number, RallySimReference>;
  }
  /** a stage bound to its device: takes the engine's commands until off() */
  interface DeviceBinding {
    off(): void;
    command(c: RallyDeskCommand, nowUs: number): void;
    desk?(d: DeviceDeskHint): void;
    /** at least every 50 ms */
    tick?(nowUs: number): void;
  }
  /** one device: a board, a box, the keyboard */
  type DeviceOutputTest = 'countdown' | 'lights' | 'power' | 'off';
  /** the outputs and the marshal button of a stage (DeviceInstance.outputState) */
  interface DeviceOutputs {
    /** undefined: the stage has none here */
    lights?: string;
    power?: boolean;
    /** the last press (ms, performance.now), or null */
    marshal?: number | null;
    /** a test runs now */
    testing: boolean;
    /** why it cannot be tested now ('' = it can) */
    busy: string;
  }
  interface DeviceInstance {
    /** 'ds', 'board:A': also the source of its crossings unless `source` says otherwise */
    id: string;
    kind: string;
    name: string;
    /** 'Mega · COM3' */
    detail: string;
    /** the longer line on the Devices page */
    about?: string;
    source?: string;
    /** its cars are imaginary: a rally on it counts for nothing (the virtual hall, a virtual Rally board) */
    imaginary?: boolean;
    connected: boolean;
    status: DeviceStatus;
    facts: DeviceFacts;
    /** whether a car stands on this sensor now, when the device can tell */
    covered?(input: string): boolean;
    /** its inputs (stage: the ones it has for this stage: the key, the beams of the virtual hall) */
    inputs(stage?: RallyStage): DeviceInput[];
    /** '10 inputs · 21 outputs' */
    counts?: string;
    connect?(): Promise<unknown> | unknown;
    close?(): Promise<unknown> | unknown;
    /** a stage was given to it: what it has to be told (the Trackmate its number of lanes) */
    prepare?(roles: readonly StageRole[]): Promise<unknown> | unknown;
    /** a bind of its own (a board, the virtual hall); without one the registry passes its events on (Devices.bindInputs) */
    bindStage?(stage: RallyStage, roles: readonly StageRole[], sink: DeviceSink, o: DeviceBindOptions): DeviceBinding;
    /** the power of a stage was cut by the device itself and waits for a person: why ('' = it was not), and giving it back */
    powerHeld?(stage: number): string;
    powerBack?(stage: number): { ok: boolean; text: string };
    /** the outputs of a stage (its id) as they are now, and a test of one: null when the device has none for it */
    outputState?(stage: string): DeviceOutputs | null;
    testOutput?(stage: string, what: DeviceOutputTest): { ok: boolean; text: string };
    /** a virtual car goes round this stage now, for the sensor test */
    walk?(stage: RallyStage): void;
    /** the shortest time between two pulses of an input that counts (ms), and setting it */
    blackout?(input: string): number;
    setBlackout?(input: string, ms: number): Promise<unknown> | unknown;
    /** what is wrong, or worth a look, with a stage on this device that only the device itself can tell */
    issues?(stage: RallyStage, src: StageSource, cfg: RallyStageCfg): Pick<StageIssue, 'level' | 'text'>[];
    /** its groups of start lights */
    lamps?(): DeviceLamps[];
    /** lets a group that is of no stage show this ('0', '1'–'5', 'G', 'S'); true: the device says that it does */
    showLamps?(group: string, state: string): boolean;
    /** what the start lights of a stage it times show now; null: it has none there, or cannot say */
    lampsOf?(stage: number, lane?: number): string | null;
    /** lights a group for a moment, to see which lamps they are */
    testLamps?(group: string): { ok: boolean; text: string };
  }
  /** a group of start lights of a device (DeviceInstance.lamps) */
  interface DeviceLamps {
    /** the group of pins: '2' */
    group: string;
    reds: number;
    green: boolean;
    /** the stage (its id) that has these lights as its own: they show nothing else */
    stage: string;
  }
  /** (settings.lightRepeats, by the id of the stage) lamps somewhere else that show the start lights of a stage too (lightrepeat.ts) */
  interface LightRepeat {
    device: string;
    group: string;
    /** two cars at once: of this lane only */
    lane?: RallyLane;
  }
  /** a kind of device as it registers itself (Devices.register) */
  interface DeviceKind {
    id: string;
    /** 'DS Electronics' */
    name: string;
    /** the answer when the app asks what a plugged-in device is, and the line under it */
    short?: string;
    what?: string;
    icon: DeviceIcon;
    /** the setting that remembers its USB device ({ vid, pid }) */
    key?: string;
    usb?: DeviceUsb[];
    /** the devices of this kind the app knows, connected or not */
    instances(): DeviceInstance[];
    onEvent(cb: (id: string, e: DeviceEvent) => void): () => void;
    /** instances, connections or health changed */
    onChange(cb: () => void): () => void;
    /** a plugged-in port with these USB numbers is one of its devices (a kind with several devices; without it `key` decides) */
    knows?(info: UsbInfo): boolean;
    /** listens on a port that `knows` its numbers, without writing anything, and connects it when it is one of its devices (true). null: it could not listen */
    takes?(port: unknown): Promise<boolean | null>;
    /** connects every device of this kind that is remembered and plugged in; never asks anything */
    autoConnect?(): Promise<unknown> | unknown;
    /** connects a port as a new or known device of this kind; it claims the port (Devices.claim) while it has it open */
    usePort?(port: unknown, o?: { name?: string; model?: string }): Promise<boolean>;
    useVirtual?(): Promise<unknown> | unknown;
    /** what to look at when a port does not answer */
    checklist?: string[];
    /** its own page under Timing hardware (default: the page the app has for it) */
    renderPage?(box: HTMLElement, id: string): void;
  }
  type DeviceIcon = 'board' | 'box' | 'virtual' | 'keyboard';
  /** something that is wrong with what times a stage (stagesources.ts check) */
  interface StageIssue {
    /** bad: this stage cannot be timed like this; warn: it can, but look at it */
    level: 'bad' | 'warn';
    code:
      | 'noSource'
      | 'unknownDevice'
      | 'unknownInput'
      | 'roleTwice'
      | 'inputTwice'
      | 'roleMissing'
      | 'roleUnused'
      | 'lapLineOnly'
      | 'needsFlying'
      | 'noLights'
      | 'noPower'
      | 'noMarshal'
      | 'keyTwice'
      | 'board'
      | 'notConnected'
      | 'device'
      | 'notTested'
      | 'repeat';
    text: string;
    role?: RallyRoleAt;
  }
  /** a stage with what times it, as the pages show it (stagesources.ts view) */
  interface StageHardware {
    stage: RallyStage;
    startType: RallyCfg['run']['startType'];
    source: StageSource | null;
    device: DeviceInstance | null;
    roles: { at: RallyRoleAt; label: string; input: string; device: string; where: string }[];
    issues: StageIssue[];
    level: 'ok' | 'warn' | 'bad';
    /** its backup key, and whether the key times the stage now (as its source, or because the source does not answer) */
    key: string;
    keyNow: boolean;
    /** the devices with lamps that show its start lights too */
    repeats: string[];
  }
  /** what the hall says about a stage while an event runs (StageSources.setProvider live) */
  interface StageLive {
    /** the run state in words and its colour */
    text: string;
    tone: 'ok' | 'warn' | 'bad' | 'blue' | 'prac' | 'off';
    running?: boolean;
    clock?: string;
    note?: string;
    /** the roles expected next */
    armed?: RallyRoleAt[];
    reds?: number;
    green?: boolean;
    power?: boolean;
    last?: string;
  }
  /** where the stages come from (StageSources.setProvider): the Database now, tonight's event with Hall Control */
  interface StageProvider {
    list(): Promise<readonly RallyStage[]> | readonly RallyStage[];
    /** the event and how far it is: 'Winter Stages – Club Night 3 · after stage 3 of 5' */
    title?(): string;
    rulebook?(): unknown;
    /** the rules of the event itself */
    overrides?(): Record<string, unknown> | undefined;
    live?(stage: number): StageLive | null;
    /** what times a stage nobody gave a source (the demo rally: the virtual hall) */
    fallback?(stage: Pick<RallyStage, 'id'>): StageSource | null;
    /** '' or why a stage cannot get another source now */
    mayChange?(stage: number): string;
    /** the settings of the hardware were changed (settings.stageSources, the backup keys) */
    changed?(): void;
  }
}
