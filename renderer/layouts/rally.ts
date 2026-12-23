// The nine ready-made layouts of SlotForge Rally (approved mockup layouts.html §1–3), as data. A row is [widget, x, y, width, height, settings, text size,
// title]: the place in hundredths of the page, the text size as a layout has it (tenths of a hundredth of its width), the largest the widget takes.
// scope: 'hall' for the whole hall, 'stage' for one stage: its widgets show the stage of the screen they are on. make() gives fresh layouts.
const RallyLayoutsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  type Row = [string, number, number, number, number, Record<string, unknown>?, number?, string?];
  interface Plan {
    id: string;
    name: string;
    note: string;
    scope: 'hall' | 'stage';
    /** the filter of the Layouts page */
    kind: 'director' | 'hall' | 'stage' | 'home';
    theme?: string;
    rows: Row[];
  }
  const TEXT = 12.2; // (a widget without a text size of its own)
  const NO_HEAD = '-'; // (a widget that shows no title line)
  const on = (stage: number, more: Record<string, unknown> = {}) => ({ stageFrom: 'fixed', stageNo: stage, ...more });
  const LAYOUTS: Plan[] = [
    {
      id: 'rally-stage-run',
      name: 'Stage Run',
      note: "The Director's screen for one stage: the car, the big clock, laps or splits, the run buttons, the next car and the stage results.",
      scope: 'stage',
      kind: 'director',
      rows: [
        ['rastageinfo', 1.5, 2, 40, 13, { look: 'line' }],
        ['racar', 43, 2, 55.5, 13, { state: true }],
        ['raclock', 1.5, 17, 50, 38, { style: 'led', ledRun: 'red' }, TEXT, 'Running stage time'],
        ['rasplitbar', 53, 17, 45.5, 38, { cols: 2, foot: true }],
        ['rabuttons', 1.5, 57, 50, 17],
        ['ranext', 53, 57, 45.5, 17],
        ['rastageresults', 1.5, 76, 97, 22]
      ]
    },
    {
      id: 'rally-hall-control',
      name: 'Hall Control',
      note: "The Director's main screen when several stages run: a row per stage with its state, car, clock and buttons, the standings and the hall feed.",
      scope: 'hall',
      kind: 'director',
      rows: [
        ['rabanner', 1.5, 2, 46, 10],
        ['raslot', 49, 2, 49.5, 10],
        ...[1, 2, 3, 4, 5].map((s): Row => ['rarow', 1.5, 14 + (s - 1) * 11, 60, 10, on(s), 13]),
        ['rastandings', 63, 14, 35.5, 55, { rows: 8, blocks: false, pageSec: 12 }, 9.5],
        ['rahallbuttons', 1.5, 70, 60, 28],
        ['rafeed', 63, 71, 35.5, 27, { rows: 3 }, 9.5]
      ]
    },
    {
      id: 'rally-hall-overview',
      name: 'Hall Overview TV',
      note: 'The hall TV: On Stage Now for every stage with live clocks, the overall standings, the class leaders and the hall feed.',
      scope: 'hall',
      kind: 'hall',
      rows: [
        ['rabanner', 1.5, 2, 38, 10.5],
        ['rastagebest', 40.5, 2, 33, 10.5],
        ['raslot', 75, 2, 23.5, 10.5],
        ...[1, 2, 3, 4, 5].map((s): Row => ['raonstage', 1.5 + (s - 1) * 19.5, 14.5, 18.5, 31, on(s, { show: 'one' })]),
        ['rastandings', 1.5, 48, 47, 50, { rows: 13 }, 10.2],
        ['raleaders', 50, 48, 23.5, 50, {}, 10.5],
        ['rafeed', 75, 48, 23.5, 50, { rows: 9 }, 10.5]
      ]
    },
    {
      id: 'rally-stage-side',
      name: 'Stage-side Clock',
      note: 'A screen beside one stage: the huge running time, the splits with their gaps, the place after the finish and the next car.',
      scope: 'stage',
      kind: 'stage',
      rows: [
        ['rastageinfo', 1.5, 2, 52, 13, { look: 'line' }],
        ['rastate', 55, 2, 43.5, 13],
        ['racar', 1.5, 17, 62, 11, {}, 13],
        ['raclock', 1.5, 30, 62, 40, { style: 'led', ledRun: 'red' }, TEXT, 'Stage time'],
        ['raprov', 65, 17, 33.5, 53, { look: 'big' }, 13],
        ['rasplitbar', 1.5, 72, 97, 14, {}, 13.5, NO_HEAD],
        ['ranext', 1.5, 88, 97, 10, { look: 'line' }]
      ]
    },
    {
      id: 'rally-standings',
      name: 'Standings & Classes',
      note: 'The overall standings and a board per class side by side; a big entry pages by itself.',
      scope: 'hall',
      kind: 'hall',
      theme: 'grandprix',
      rows: [
        ['rabanner', 1.5, 2, 46, 10, {}, 11.5],
        ['rastamp', 49, 2, 49.5, 10, { beside: 'words' }],
        ['rastandings', 1.5, 14, 46, 72, { rows: 14, pageSec: 15 }, 10.5],
        ['raclasses', 49, 14, 49.5, 72, { rows: 12 }, 10.5],
        ['rafeed', 1.5, 88, 97, 10, { look: 'line', rows: 5 }, 11.5]
      ]
    },
    {
      id: 'rally-matrix',
      name: 'Stage Matrix',
      note: 'Every car on every stage with totals, stage bests and max times; pick a class on the screen, and it pages by itself.',
      scope: 'hall',
      kind: 'hall',
      rows: [
        ['rabanner', 1.5, 2, 46, 10],
        ['rastamp', 49, 2, 49.5, 10, { beside: 'classes' }],
        ['ramatrix', 1.5, 14, 97, 84, { rows: 12, cars: false, stamp: false }, 15.5]
      ]
    },
    {
      id: 'rally-rotation',
      name: 'Group Rotation',
      note: 'Which group is on which stage now and next, the countdown of the slot and the run order inside each group.',
      scope: 'hall',
      kind: 'hall',
      rows: [
        ['rabanner', 1.5, 2, 46, 10],
        ['raslot', 49, 2, 49.5, 10],
        ['rarotation', 1.5, 14, 97, 50, { look: 'stages' }, 13],
        ...[1, 2, 3, 4, 5].map((s): Row => ['rarunorder', 1.5 + (s - 1) * 19.5, 66, 18.5, 32, on(s), 10.5])
      ]
    },
    {
      id: 'rally-podium',
      name: 'Results Podium',
      note: 'The overall podium and one per class, the side awards and the Provisional or Final stamp.',
      scope: 'hall',
      kind: 'hall',
      theme: 'endurance',
      rows: [
        ['rabanner', 1.5, 2, 70, 12],
        ['rastamp', 73, 2, 25.5, 12],
        ['rapodium', 1.5, 16, 46, 48, { surnames: true, stamp: false }],
        ['rapodium', 49, 16, 49.5, 48, { what: 'class', cls: 'Classic', surnames: true, stamp: false }],
        ['rapodium', 1.5, 66, 31, 32, { what: 'class', cls: '80s & 90s', surnames: true, stamp: false }],
        ['rapodium', 34, 66, 31, 32, { what: 'class', cls: 'Modern', surnames: true, stamp: false }],
        ['raawards', 66.5, 66, 32, 32, { stamp: false }]
      ]
    },
    {
      id: 'rally-practice',
      name: 'Practice',
      note: 'Practice at home on one stage: the running time, the splits against your personal best, the last runs and the records.',
      scope: 'stage',
      kind: 'home',
      rows: [
        ['rastageinfo', 1.5, 2, 50, 12, { look: 'line' }],
        ['rapbests', 53, 2, 45.5, 12],
        ['raclock', 1.5, 16, 60, 46, { style: 'led', ledRun: 'yellow' }, TEXT, 'Running time'],
        ['raruns', 63, 16, 35.5, 46],
        ['rasplitbar', 1.5, 64, 97, 16, { against: 'pb' }, 13.5, NO_HEAD],
        ['raghost', 1.5, 82, 97, 16]
      ]
    }
  ];
  const HEIGHT = 562.5; // (16 : 9 of 1000 wide)
  const round = (n: number) => Math.round(n * 10) / 10;

  function layoutOf(p: Plan): SF.WidgetLayout {
    return {
      id: p.id,
      name: p.name,
      note: p.note,
      scope: p.scope,
      ratioW: 16,
      ratioH: 9,
      ...(p.theme ? { widgetTheme: p.theme } : {}),
      guides: { v: [], h: [] },
      laneColors: [],
      widgets: p.rows.map(
        ([type, x, y, w, h, opt = {}, text = TEXT, title = ''], i) =>
          ({
            id: `${p.id}-${i + 1}`,
            type,
            lane: null,
            x: round(x * 10),
            y: round((y * HEIGHT) / 100),
            w: round(w * 10),
            h: round((h * HEIGHT) / 100),
            textSize: text ? String(text) : '',
            textColor: '',
            bgColor: '',
            title: title === NO_HEAD ? '' : title,
            showTitle: title !== NO_HEAD,
            titleSize: '',
            titleBold: false,
            valueBold: true,
            valueItalic: false,
            opt: { ...opt }
          }) as unknown as SF.Widget
      )
    } as SF.WidgetLayout;
  }
  const make = (): SF.WidgetLayout[] => LAYOUTS.map(layoutOf);
  const get = (id: string): SF.WidgetLayout | null => {
    const p = LAYOUTS.find(x => x.id === id);
    return p ? layoutOf(p) : null;
  };
  /**
   * Home for the audience while the rally is open: who is on every stage now and next, and the standings; at the end the podium. It is no layout to
   * choose or to change: a live screen makes it for the stages of the rally (up to five beside each other, more in two rows).
   */
  function home(stages: readonly number[], over = false): SF.WidgetLayout {
    const across = stages.length > 5 ? Math.ceil(stages.length / 2) : Math.max(1, stages.length),
      lines = Math.ceil(stages.length / across) || 1,
      w = (97 - (across - 1)) / across,
      high = lines > 1 ? 23 : 38,
      top = 14.5 + lines * (high + 1.5);
    const rows: Row[] = over
      ? [
          ['rabanner', 1.5, 2, 70, 11],
          ['rastamp', 73, 2, 25.5, 11],
          ['rapodium', 1.5, 15, 42, 48, { surnames: true, stamp: false }],
          ['rapodium', 1.5, 65, 42, 33, { what: 'winners', surnames: true, stamp: false }],
          ['rastandings', 45, 15, 53.5, 83, { rows: 12, stamp: false }, 17]
        ]
      : [
          ['rabanner', 1.5, 2, 70, 11],
          ['raslot', 73, 2, 25.5, 11],
          // (a tile names the car that is on the stage and the one that is next)
          ...stages.map((s, i): Row => ['raonstage', 1.5 + (i % across) * (w + 1), 14.5 + Math.floor(i / across) * (high + 1.5), w, high, on(s, { show: 'one' }), across > 4 ? TEXT : 16]), // prettier-ignore
          ['rastandings', 1.5, top, 60, 98 - top, { rows: lines > 1 ? 6 : 8 }, 15],
          ['raleaders', 62.5, top, 36, 98 - top, { bests: false }, 15]
        ];
    return layoutOf({ id: 'home', name: 'Home for the audience', note: '', scope: 'hall', kind: 'hall', rows });
  }
  /** which of the page's filters a layout is under */
  const kindOf = (id: string) => LAYOUTS.find(x => x.id === id)?.kind ?? null;

  const api = { IDS: LAYOUTS.map(p => p.id), make, get, kindOf, home };
  root.RallyLayouts = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallyLayouts: typeof RallyLayoutsLib;
