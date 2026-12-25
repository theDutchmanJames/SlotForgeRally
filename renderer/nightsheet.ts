// "First club night" (SlotForge Rally): two sheets of paper for whoever runs the evening: before it and during it on the first, what to do when something
// goes wrong on the second, so that one still helps when the computer does not. The words are those of the Help articles firstnight, wrongnight and
// hallkeys: change them together (tests/nightsheet.test.ts looks for the names on the pages of the app).
const NightSheetLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  /** a line to tick; <b> is a name on the screen or a key */
  type Lines = readonly string[];
  const BEFORE: readonly (readonly [string, Lines])[] = [
    [
      'A few days before',
      [
        'Put the stages, drivers and cars in the <b>Database</b>.',
        'Say what times each stage in the <b>Timing Desk</b>, and walk a car through the <b>Sensor test</b> of every stage.',
        'With relays: test them while the track supply is off. Is there a real switch in the track supply, within reach?',
        'Run the <b>Demo rally</b> on Home from start to end.',
        'Make the rally: <b>Rally Setup → Events → New rally</b>.',
        '<b>Back up now</b> (<b>App Settings → Backups and storage</b>), and a copy on a USB stick.'
      ]
    ],
    [
      'One hour before',
      [
        'Mains power for the laptop. Open the app and the rally. Every stage has its timing: the light <b>Timing</b> is green.',
        'One car through every stage: each sensor is seen, the lights work. With relays: the power goes on and off.',
        'The screens in <b>Live Screens</b> show what they should. Phones: the QR code is on the wall.',
        'Sound: <b>Announce</b> can be heard in the whole hall.',
        'On paper: the groups for the wall, marshal sheets and empty time cards (<b>Groups &amp; rotation → Print…</b>). A stopwatch and a pen at every stage.'
      ]
    ],
    [
      'When people arrive',
      [
        '<b>Check-in &amp; scrutineering</b>: tick who is here, and check the cars.',
        'Somebody is not here, or somebody is new? Change it now, then look at <b>Groups &amp; rotation</b> once more.',
        'The <b>Event dashboard</b> says what still blocks the start.',
        'Tell everybody: who marshals, the max time, what a jump start costs, and that a marshal may always stop a stage.'
      ]
    ]
  ];
  const DURING: Lines = [
    '<b>Start the rally</b>. For every car: call it, practice, start, look at the time, accept it. The lit button is the next thing to do.',
    '<b>Next slot</b> when a slot is over: every group walks to its next stage.',
    'After the last run: <b>Tools → Final check</b>. Settle what is red, look at what is amber.',
    'Wait for protests, then <b>Publish as final</b>. Prize giving.',
    '<b>Export</b> the PDF, <b>Tools → Close this rally</b>, <b>Back up now</b>.'
  ];
  const KEYS: readonly (readonly [string, string])[] = [
    ['C', 'call the car'],
    ['P', 'practice'],
    ['Space', 'start'],
    ['Esc', 'stop this stage'],
    ['Enter', 'accept the time'],
    ['N', 'accept, and call the next'],
    ['R', 're-run'],
    ['B', 'max time'],
    ['T', 'type a time'],
    ['M', 'note'],
    ['G', 'next slot'],
    ['Ctrl+1 to 5', 'choose the desk'],
    ['F1 to F5', 'a sensor by hand'],
    ['Shift+Esc', 'HALL STOP']
  ];
  const WRONG: readonly (readonly [string, Lines])[] = [
    [
      'Danger on a track',
      [
        '<b>Shift+Esc</b>, or the button <b>Hall stop</b>: every countdown stops, and a stage with a relay loses its power. A stage without one still has power: use the switch in the track supply.',
        'First the track, then the app: look that nobody has a hand on a stage before you go on.'
      ]
    ],
    [
      'A sensor or a device does not answer',
      [
        'Go on by hand: <b>F1</b> to <b>F5</b> is stage 1 to 5. Press when the car crosses each sensor. Or type a stopwatch time with <b>T</b>.',
        'Between two cars: look at the plug and the cable. A device the app knows connects by itself.',
        'It stays away? Go on with the key for the rest of the evening. Do not upload a sketch during a rally.'
      ]
    ],
    [
      'A wrong time, or the wrong car',
      [
        'Click the run: <b>Edit time</b>, a penalty, or <b>Void · re-run</b>. Give the reason. The old time stays in the <b>Audit trail</b>.',
        'The wrong car was called and has not started: <b>Shift+C</b>, and pick the right one.',
        'You are not sure? Write it down, go on, and settle it in the <b>Final check</b>.'
      ]
    ],
    [
      'A car breaks down, or comes off',
      ['The marshal puts it back. It cannot go on: <b>B</b>, the max time. Should it drive again? <b>R</b>, with a reason.']
    ],
    [
      'The app or the computer stops',
      [
        'Write down the car on every stage, and its stopwatch time.',
        'Start the app, then <b>Resume the rally</b> on Home. Every accepted time is there.',
        'The car that was running: call it again with <b>C</b>, or type its time with <b>T</b>.'
      ]
    ],
    [
      'The mains fails, or the computer is broken',
      [
        'Go on with stopwatches and the time cards: car, stage, time, penalty.',
        'Later: <b>Tools → Paper time cards</b> takes a whole stage at once.',
        'Another computer: install the app, restore the last backup, type in the cards.'
      ]
    ],
    ['A save failed', ['Press <b>try again</b> in Hall Control. Do not close the rally before it is saved.']],
    [
      'Screens and phones',
      [
        'They only show: the rally goes on without them. A screen that is gone comes back when its monitor is there again.',
        'A phone finds nothing: is it on the same Wi-Fi, and is <b>Share on my network</b> on?'
      ]
    ],
    [
      'A tie, or a protest',
      ['A tie: the rulebook decides, and the <b>Final check</b> shows how. A protest: note it there. The results wait until it is settled.']
    ]
  ];
  const TITLE = 'First club night';
  const list = (x: Lines) => `<ul>${x.map(l => `<li>${l}</li>`).join('')}</ul>`;
  const part = ([h, x]: readonly [string, Lines]) => `<section><h2>${h}</h2>${list(x)}</section>`;
  /** the two sheets as one page to print */
  function html(o: { mono?: boolean } = {}): string {
    const R: typeof ReportLib = typeof module !== 'undefined' ? require!('./report.js') : root.Report;
    const head = (sub: string) => R.head({ kicker: 'SlotForge Rally', title: TITLE, sub, right: R.mark, dated: false });
    const extra = `@page { size: A4; margin: 11mm 13mm; } body { font-size: 10.4pt; line-height: 1.38; }
      .ns { break-after: page; } .ns:last-child { break-after: auto; } .ns .rp-meta:empty { display: none; }
      .ns h2 { margin: 3.2mm 0 1mm; font: italic 700 13pt "SF Barlow", "Barlow Condensed", "Arial Narrow", sans-serif; text-transform: uppercase; break-after: avoid; }
      .ns ul { margin: 0; padding: 0; list-style: none; } .ns li { position: relative; margin: .9mm 0; padding-left: 6mm; break-inside: avoid; }
      .ns li::before { content: ''; position: absolute; left: 0; top: .5mm; width: 3.1mm; height: 3.1mm; border: .8pt solid #15181d; border-radius: .6mm; }
      .ns-wrong li::before { width: 1.6mm; height: 1.6mm; top: 1.4mm; left: 1mm; background: var(--a); border: 0; border-radius: 50%; } .ns section { break-inside: avoid; }
      .ns-keys { display: grid; grid-template-columns: repeat(3, 1fr); gap: 1mm 4mm; margin: 1.4mm 0 0; } .ns-keys b { display: inline-block; min-width: 21mm; margin-right: 1.5mm; font-family: "SF Mono", "Roboto Mono", Consolas, monospace; font-size: 8.6pt; }
      .ns-notes { margin: 4mm 0 0; padding: 2mm 3mm 13mm; border: .8pt solid var(--line); border-radius: 2mm; color: var(--mut); font-size: 8.5pt; }`;
    const body = `<main class="ns">${head('Before the evening, and during it')}${BEFORE.map(part).join('')}${part(['During the rally', DURING])}
      <section><h2>The keys of Hall Control</h2><div class="ns-keys">${KEYS.map(([k, t]) => `<span><b>${k}</b>${t}</span>`).join('')}</div></section></main>
      <main class="ns ns-wrong">${head('When something goes wrong: keep this one beside the computer')}${WRONG.map(part).join('')}<div class="ns-notes">Notes, and who to call</div></main>`;
    return R.printDoc({ title: TITLE, mono: o.mono, extra, body });
  }
  /** saves the sheets as a PDF, from the button of the Help */
  async function print(b: HTMLButtonElement): Promise<void> {
    b.disabled = true;
    try {
      await root.api.exportPdf(html({ mono: typeof state !== 'undefined' && state.settings.pdfMode === 'mono' }), `${TITLE}.pdf`);
    } catch (e) {
      await Dialog.alert('The sheets could not be saved: ' + (e as Error).message);
    } finally {
      b.disabled = false;
    }
  }
  const api = { BEFORE, DURING, KEYS, WRONG, TITLE, html, print };
  root.NightSheet = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var NightSheet: typeof NightSheetLib;
