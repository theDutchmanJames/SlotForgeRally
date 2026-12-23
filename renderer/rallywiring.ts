// The help articles about the Rally board: what it is, its page, and the wiring of every kind of board with a drawing (made from the ready-made layouts of
// rallylink.ts, so a drawing is always the layout the app really gives). help.ts puts them in the folder Timing hardware.
const RallyWiringLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const K: typeof RallyLinkLib = node ? require!('./rallylink.js') : root.RallyLink;
  const D: typeof RallyBoardDrawLib = node ? require!('./rallyboarddraw.js') : root.RallyBoardDraw;
  const COLOURS = ['#2f9fc5', '#76a747', '#e08a2e', '#9b7be0'];
  type Kind = SF.RallyBoardKind;
  const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');

  // a ready-made layout as a drawing, and as a table
  function marks(l: SF.RallyBoardLayout) {
    const m: Record<string, { c: string; out?: boolean; title: string }> = {};
    l.slots.forEach((s, i) => {
      for (const r of K.IN_ROLES) if (s.inputs[r.key]) m[s.inputs[r.key]!.pin] = { c: COLOURS[i], title: `Stage ${i + 1} · ${r.label.toLowerCase()}` }; // prettier-ignore
      for (const r of K.OUT_ROLES) if (s.outputs[r.key]) m[s.outputs[r.key]!.pin] = { c: COLOURS[i], out: true, title: `Stage ${i + 1} · ${r.label.toLowerCase()}` }; // prettier-ignore
    });
    return m;
  }
  function figure(board: Kind, key: string) {
    const r = K.readyLayouts(board).find(x => x.key === key)!,
      sr = r.layout.options.sr;
    return `<div class="help-board">${D.draw(board, { marks: marks(r.layout), sr, chain: sr ? K.chainPins(board) : [] })}<small>The ready-made layout “${esc(r.label)}”: a colour per stage, inputs filled, outputs outlined.</small></div>`;
  }
  const li = (list: readonly string[]) => `<ul>${list.map(x => `<li>${x}</li>`).join('')}</ul>`;
  const pin = (p: string) => esc(K.pinLabel(p).replace(/ \(.*/, ''));
  const stageLine = (l: SF.RallyBoardLayout, i: number) => {
    const s = l.slots[i],
      o = s.outputs,
      ins = K.IN_ROLES.filter(r => s.inputs[r.key]).map(r => `${s.inputs.lap2 && r.key === 'lap1' ? 'lap line, lane 1' : r.label.toLowerCase()} <b>${pin(s.inputs[r.key]!.pin)}</b>`); // prettier-ignore
    return `Stage ${i + 1}: ${ins.join(', ')}; reds <b>${pin(o.red1!.pin)}</b> to <b>${pin(o.red5!.pin)}</b>, green <b>${pin(o.green!.pin)}</b>, power relay <b>${pin(o.power!.pin)}</b>.`;
  };
  const lines = (board: Kind, key: string) => {
    const l = K.readyLayouts(board).find(x => x.key === key)!.layout;
    return l.slots.flatMap((s, i) => (Object.keys(s.inputs).length ? [stageLine(l, i)] : []));
  };
  const BEAMS =
    'A beam or dead strip goes between its pin and GND: the pin goes <b>LOW</b> when a car breaks it. The board has the pull-up itself.';
  const SKETCH = 'First put the sketch on it: its page, <b>Sketch</b>, <b>Download the sketch</b>.';

  const ARTICLES: SF.HelpFolder[] = [
    {
      id: 'rallyboard',
      title: 'The Rally board',
      note: 'An Arduino or ESP32 that times stages, runs the lights and cuts the power',
      body: `${li([
        'A <b>Rally board</b> is an Arduino Mega (4 stages), Uno or Nano (2) or ESP32 (3) with the Rally sketch. It times every beam, runs the <b>start lights</b> and sees a jump start, switches the <b>power</b> of each stage, cuts it at <b>max time</b>, and has a <b>marshal button</b> per stage.',
        'Several boards work at the same time. <b>App Settings › Timing Hardware › Devices › Add a device</b> connects one; after that it connects by itself on any USB port, because its letter is saved on the board.',
        '<b>Board &amp; pins</b>: start from a <b>ready-made layout</b>, or click a pin to give it a role. <b>Find the beam</b> lights the pin of the beam you break. <b>Find the sensors</b>: roll a car through each stage, and every pin that lights becomes the next role.',
        'Nothing changes on the board until <b>Save to the board</b>. It keeps timing with its old pins until then, and takes no new ones while a stage on it is armed or running.',
        '<b>Outputs test</b> runs the countdown on the real lights, switches a relay for 5 seconds after asking if the stage is clear, and shows the marshal button. There you also set the <b>max-time cut</b> and the <b>safe state</b>.',
        '<b>Power back on</b>: after a marshal stop outside a run, or when the board lost the app, the power of a stage waits for you. The button is on the card of the stage in the Timing Desk and under Outputs test.',
        'No board? <b>Add a device</b>, Rally board, <b>Try a virtual one</b> gives a virtual Mega and ESP32 with imaginary cars.'
      ])}`
    },
    {
      id: 'rallywiremega',
      title: 'Wiring an Arduino Mega',
      note: 'Up to 4 stages, every output on its own pin',
      body: `${figure('mega', 'hall')}${li([
        SKETCH,
        BEAMS,
        ...lines('mega', 'hall'),
        'Beams belong on a <b>fast pin</b>: A8–A15, D2, D3, D10–D15, D18–D21, D50–D53. On another pin a beam can be 1 ms late; a marshal button is fine there.',
        'A lamp or relay never hangs straight on a pin: use a ULN2803A (8 channels) or a relay module. D13 cannot be an output: the Mega blinks it when it starts.',
        'The layout <b>4 stages with up to 2 splits</b> uses every fast pin but a few; its marshal buttons are on slow pins on purpose.'
      ])}`
    },
    {
      id: 'rallywirenano',
      title: 'Wiring an Uno or Nano',
      note: '1 or 2 stages; the lights and relays on a 74HC595 chain',
      body: `${figure('nano', 'laps2')}${li([
        SKETCH + ' Some Nano copies need Tools › Processor › ATmega328P (Old Bootloader).',
        BEAMS,
        ...lines('nano', 'laps2'),
        'The outputs hang on a chain of <b>74HC595</b> chips, one per stage, on <b>4 wires</b>: data D11 (pin 14), clock D13 (pin 11), latch D8 (pin 12) and output enable D10 (pin 13). Pin 9 of the first chip goes to pin 14 of the next.',
        'Every chip: pin 16 to 5 V, pin 8 to GND, pin 10 to 5 V, and 100 nF across the supply.',
        '<b>Do not leave out two resistors:</b> 10 k from output enable (D10) to 5 V, and 10 k from the latch (D8) to GND. The Arduino restarts every time its port opens; without them a power relay can click then.',
        'The chip outputs drive a ULN2803A or a relay module, never a lamp or coil directly.'
      ])}`
    },
    {
      id: 'rallywireesp',
      title: 'Wiring an ESP32',
      note: '2 stages on its own pins, 3 with a chain',
      body: `${figure('esp32', 'esp2')}${li([
        SKETCH + ' If the upload waits at “Connecting…”, hold the BOOT button for 2 s.',
        'The classic ESP32 only (DevKit, WROOM-32), over USB. Its radio is never used.',
        '<b>3.3 V, never 5 V, on a pin.</b> A 5 V sensor needs a divider, or a 3.3 V sensor module.',
        ...lines('esp32', 'esp2'),
        'GPIO 34, 35, 36 and 39 are inputs only and have <b>no pull-up</b>: use a sensor with its own, or a 10 k resistor to 3V3.',
        'No power relay on GPIO 2, 5, 12, 14 or 15: they move while the chip starts. The board refuses it. GPIO 2, 12 and 15 are for lamps only, and GPIO 12 never gets a pull-up.'
      ])}`
    },
    {
      id: 'rallysafety',
      title: 'Power, marshal and safety',
      note: 'What the board does by itself',
      body: li([
        'A <b>power relay</b> must cut the track when it is <b>not</b> pulled in, so a board without power leaves its stages dead. At every start all relays are off.',
        'The <b>marshal button</b> cuts its own stage at once, also when the computer is slow, and lights its reds. The clock runs on; the Director continues the run, gives a re-run or ends it.',
        'At <b>max time</b> (from the rulebook) the board cuts the power itself, a little later than the app would, so a car on the finish line is never cut short.',
        'When the board hears nothing from the app for 2 seconds it goes to its <b>safe state</b>: power off, lights red. It keeps timing, and sends what was missed when the app is back.',
        'An <b>older sketch</b> is an amber warning. It keeps timing; what it cannot do, the app does, or leaves out. Upload the new one after the event.',
        '<b>The board is not a safety device.</b> Keep a switch in the track supply within reach.'
      ])
    }
  ];
  const api = { ARTICLES, figure };
  root.RallyWiring = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallyWiring: typeof RallyWiringLib;
