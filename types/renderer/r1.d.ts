// The small shapes of the race page and its engine (renderer/race.ts, renderer/engine.ts and the other files of set r1, docs/typescript-plan.md,
// phase 8), each written from the code that makes it, and the fields the global types lacked for these files (interface merging).
declare namespace SF {
  /** (merged into SF.PendingPenalty, types/shared/race.d.ts) */
  interface PendingPenalty {
    /** set on a waiting penalty when a race resumes (engine.ts R.resume): it was given before the next crossing */
    beforeResume?: boolean;
  }

  /** what widgetfonts.ts reads of a widget (or a row): its own font choices, and its bold and italic switches */
  interface WidgetFontOwner {
    fonts?: Record<string, unknown>;
    titleBold?: boolean;
    titleItalic?: boolean;
    valueBold?: boolean;
    valueItalic?: boolean;
  }
  /** what widgetfonts.ts reads of a layout: the font choices of its widgets */
  interface WidgetFontLayout {
    widgetFonts?: Record<string, unknown>;
  }

  /** a setting as formui.ts draws it (a field of the settings forms, with its ui) */
  interface FormUISetting {
    id: string;
    ui: string;
    options: string[][];
    /** the values offered as buttons, in this order */
    offer?: string[];
    full?: boolean;
    optional?: boolean;
    optionalMark?: boolean;
    /** a switch: the stored value of On */
    on?: string;
    third?: boolean;
    icons?: Record<string, string>;
    min?: number | string;
    label?: string;
  }
  /** what formui.ts field is told besides the setting: its words */
  interface FormUIContext {
    label?: string;
    hint?: string;
    icon?: (name: string) => string;
  }

  /** a rule of an image widget (widgetbuilder.ts, widgets.ts): if the variable compares so with the value (and the 'and' conditions hold), it shows its picture */
  interface WidgetImageRule {
    var: string;
    op?: string;
    value: string;
    image: string;
    and?: { var: string; op?: string; value: string }[];
  }

  /** a section of a form with a rail (railform.ts section and item): a card that folds, and its row in the rail */
  interface RailSection {
    id: string;
    title: string;
    /** what it answers, shown while it is open */
    ask?: string;
    icon?: string;
    open?: boolean;
    optional?: boolean;
    /** its settings, as HTML */
    body?: string;
    domId?: string;
    railTitle?: string;
    /** it has a place for a note under its settings */
    live?: boolean;
  }
  /** the words and the parts of a form with a rail (railform.ts shell) */
  interface RailFormOptions {
    sections: RailSection[];
    icon?: (name: string) => string;
    eyebrow?: string;
    tile?: string;
    name?: string;
    used?: unknown[] | null;
    usedHtml?: string;
    usedNone?: string;
    usedIcon?: string;
    say?: string;
    cls?: string;
    error?: string;
    navLabel?: string;
    caption?: string;
    save?: string;
    page?: boolean;
    tag?: string;
    formId?: string;
    tools?: string;
    foot?: string;
    more?: string;
  }

  /** the timer of the Performance line that canvas.ts paint reports to (PerfUI.widgetTimer): the time of every widget's drawing, styling and fitting */
  interface PaintTimer {
    now(): number;
    add(type: string, draw: number, style: number, fit: number): void;
    note?(type: string, r: unknown): void;
  }

  /** the big band of the Timing hardware desk (hwdesk.ts heroHtml): the device, its state, its facts and its buttons */
  interface HwHero {
    id: string;
    /** the lower card of a device page */
    slim?: boolean;
    name?: string;
    kicker?: string;
    state?: string;
    tone?: string;
    /** [value, words] */
    facts?: (string | number | undefined)[][];
    note?: string;
    actions?: { id: string; label: string; primary?: boolean; disabled?: boolean; icon?: string }[];
  }
  /** the lane order wizard of the hardware desk (hwdesk.ts orderStart): the lanes, the step, the sensor found for every lane so far, and the map before */
  interface LaneOrderWizard {
    lanes: number;
    step: number;
    sensors: number[];
    old: number[];
  }

  /** a lap that flashes on the screens (race.ts live.flash, laphighlights.ts record): when, its time, record or personal best, which lap */
  interface LapFlash {
    at: number;
    time: number;
    kind: string;
    index?: number | null;
  }

  /** a message read from the Trackmate's byte stream (hardware.ts trackmateParser): a clock tick, a lane letter, the Trackcall button, or other bytes */
  type TrackmateMessage =
    | { type: 'tick'; ms: number; raw?: number[] }
    | { type: 'lane'; lane: number; raw?: number[] }
    | { type: 'call'; raw?: number[] }
    | { type: 'other'; raw?: number[] };
}
