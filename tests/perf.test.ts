// The Performance report (renderer/perf.js): the monitor of this window (frames, long tasks, writes left out), what the core of the app tells made safe, the hall and the
// screens of the rally (counted by renderer/screenmeter.js, tests/screenmeter.test.ts), the gauges, the rows, the notes and the report.
const Perf = require('../renderer/perf.js');
/** A gauge of the performance panel (perf.js gauges): which figure and how healthy it is. */
interface PerfTestGauge { key: string; tone: string }
let fails = 0;
const ok: (m: string, c: unknown, ...more: unknown[]) => void = (m, c) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const near = (a: unknown, b: number, d: number) => typeof a === 'number' && Math.abs(a - b) <= d;

// ---- the monitor ----
{ const M = Perf.createMonitor({ now: () => 0 });
  const s0 = M.snapshot(0);
  ok('a monitor that has seen nothing has no figures (and no long tasks)', s0.fps === null && s0.slowest === null && s0.skipped === null && s0.longCount === 0 && s0.longMax === 0 && s0.seconds === 0);
  for (let i = 0; i <= 180; i++) M.frame(i * 1000 / 60);
  const s1 = M.snapshot(3000);
  ok('3 seconds of frames at 60 a second: 60 frames a second, the slowest frame about 17 ms', near(s1.fps, 60, 1) && near(s1.slowest, 17, 1) && near(s1.seconds, 3, 0.1));
  M.frame(3200); // a frame that came 200 ms late
  const s2 = M.snapshot(3200);
  ok('...one frame that came late is the slowest frame, and the frames a second go down a little', s2.slowest === 183 || s2.slowest === 200 || near(s2.slowest, 190, 12));
  const s3 = M.snapshot(14000);
  ok('...and after ten seconds of nothing it is forgotten (no frames, no slow frame)', s3.slowest === null && s3.fps === 0);
  const F = Perf.createMonitor({ now: () => 0 });
  F.frame(0); F.frame(100);
  ok('less than half a second of looking is not enough for frames a second (null, not a wrong number)', F.snapshot(100).fps === null); }

{ const M = Perf.createMonitor({ now: () => 0 });
  M.frame(0);
  M.long(80, 100); M.long(250, 500); M.long(NaN, 600);
  const t = M.snapshot(2200);
  ok('long tasks: the number and the longest', t.longCount === 2 && t.longMax === 250);
  ok('...they are forgotten after ten seconds', M.snapshot(11000).longCount === 0 && M.snapshot(11000).longMax === 0);
  const K = Perf.createMonitor({ now: () => 0 });
  K.skipped(0, 0); K.skipped(500, 1000); K.skipped(1000, 2000);
  ok('writes left out: the difference of the total over the time (500 a second)', K.snapshot(2000).skipped === 500);
  const K2 = Perf.createMonitor({ now: () => 0 }); K2.skipped(100, 0);
  ok('...one sample is not enough (null)', K2.snapshot(10).skipped === null);
  K2.skipped(50, 1000);
  ok('...a total that went down (a reload) is never a negative number', K2.snapshot(1000).skipped === 0);
  M.reset();
  const r = M.snapshot(5000);
  ok('reset forgets everything', r.fps === null && r.longCount === 0 && r.skipped === null && r.seconds === 0); }

{ let t = 1000; const M = Perf.createMonitor({ now: () => t });
  M.frame(); t += 17; M.frame(); t += 17; M.frame(); M.long(60);
  const s = M.snapshot();
  ok('without a time given the monitor uses its own clock', s.slowest === 17 && s.longCount === 1); }

// ---- what the core of the app tells, made safe ----
{ ok('nothing, or something that is not a list of figures, gives nothing', Perf.cleanMain(null) === null && Perf.cleanMain(undefined) === null && Perf.cleanMain('x') === null && Perf.cleanMain(5) === null);
  const m = Perf.cleanMain({});
  ok('an empty answer is an answer with zeros and unknowns (nothing breaks)', m && m.procs.total === 0 && m.gpu.drawsWindow === null && m.gpu.drawsContent === null && m.thermal.tempC === null && m.lag.max10 === null && m.display.width === 0 && m.display.scale === 1 && m.os.load.length === 0 && m.switches.length === 0);
  const g = Perf.cleanMain({ metrics: [{ type: 'Browser', cpu: 3.14, memMB: 100 }, { type: 'Tab', cpu: 20.04, memMB: 300 }, { type: 'Tab', cpu: 5, memMB: 100 }, { type: 'GPU', cpu: 7.5, memMB: 200 }, { type: 'Utility', cpu: 1, memMB: 40 }, { type: 'Zygote', cpu: 0.5 }],
    gpuStatus: { gpu_compositing: 'enabled_on', rasterization: 'disabled_software', opengl: 'enabled_on', secret: 'x', webgl: 'enabled_readback' },
    gpuDevice: 'V3D 7.1', display: { width: 1920, height: 1080, scale: 1.5, count: 2 }, session: 'wayland', switches: ['--ozone-platform=x11', '--disable-gpu'],
    os: { platform: 'linux', arch: 'arm64', release: '6.6', model: 'Raspberry Pi 5', cpuModel: 'Cortex-A76', cpus: 4, memoryMB: 8000, freeMB: 4000, load: [1.234, 0.9, 0.5, 9] },
    thermal: { tempC: 61.26, mhz: 2399.6, maxMhz: 2400, governor: 'ondemand' }, versions: { app: '1.60.0', electron: '38', chrome: '140', node: '22' },
    lag: { max10: 12.4, max60: 40, all: 90 }, at: 123 });
  ok('the processes are added up by kind: window (Tab), graphics (GPU), core (Browser), other', g.procs.window === 25 && g.procs.graphics === 7.5 && g.procs.core === 3.1 && g.procs.other === 1.5 && near(g.procs.total, 37.2, 0.05) && g.procs.memoryMB === 740);
  ok('the graphics: composited by the card and rasterized by the processor are told apart, and only the known status keys are kept', g.gpu.drawsWindow === true && g.gpu.drawsContent === false && g.gpu.status.opengl === 'enabled_on' && g.gpu.status.secret === undefined && g.gpu.device === 'V3D 7.1');
  ok('screen, session, switches, computer, processor, versions and stalls are carried over (rounded)', g.display.width === 1920 && g.display.scale === 1.5 && g.display.count === 2 && g.session === 'wayland' && g.switches.length === 2 && g.os.cpus === 4 && g.os.model === 'Raspberry Pi 5' && g.os.load.length === 3 && g.os.load[0] === 1.2 && g.thermal.tempC === 61.3 && g.thermal.mhz === 2400 && g.versions.electron === '38' && g.lag.max10 === 12 && g.lag.all === 90 && g.at === 123);
  const old = Perf.cleanMain({ gpuStatus: { compositing: 'disabled_off' } });
  ok('an older name for the compositing is understood too', old.gpu.drawsWindow === false);
  const bad = Perf.cleanMain({ metrics: [null, 'x', { type: 'Tab', cpu: NaN }, { type: 'Tab', cpu: -50 }, { type: 'Tab', cpu: 1e9 }], display: { width: -5, height: 'x', scale: 1e9 }, os: { cpus: 1e9, load: ['a', null, 2] }, thermal: { tempC: 1e9, mhz: -1 }, lag: { max10: -4, max60: 'x' },
    session: 'wayland\u0000\u0007evil', switches: new Array(50).fill('--x'), gpuDevice: 'y'.repeat(1000) });
  ok('nonsense is made safe: negative, huge and missing figures are clamped, text is cleaned and cut, a list is cut', bad.procs.window === 10000 && bad.display.width === 0 && bad.display.height === 0 && bad.display.scale === 20 && bad.os.cpus === 1024 && bad.os.load.join() === '0,0,2' && bad.thermal.tempC === 200 && bad.thermal.mhz === 0 && bad.lag.max10 === 0 && bad.lag.max60 === null && !/[\u0000-\u001f]/.test(bad.session) && bad.switches.length === 12 && bad.gpu.device.length === 160); }

// ---- the figures of this window, and a rally with its hall, Hall Control and screens ----
const R0 = { fps: 58, slowest: 41, longCount: 0, longMax: 0, skipped: 900, seconds: 10 };
const WALL = new Date(2026, 9, 20, 14, 5, 9).getTime();
const span = (o = {}) => ({ seconds: 10, fps: 60, gap: 18, avg: 2.1, draw: 6.4, ...o });
const figures = (o: Record<string, unknown> = {}) => ({ on: true, at: WALL, now: span(), half: span({ seconds: 30 }), since: WALL, worst: { gap: 41, draw: 12.5, long: 0 }, widgets: [], ...o });
const rally = (o: Record<string, unknown> = {}) => ({ since: WALL, hall: figures({ now: span({ fps: 49, gap: 31, avg: 0.4 }), worst: { gap: 88, draw: 3.2, long: 0 } }), page: figures(), screens: [], ...o });
const screen = (no: number, o: Record<string, unknown> = {}, x: Record<string, unknown> = {}) => ({ no, kind: 'window', figures: figures(o), age: 500, ...x });
const M0 = Perf.cleanMain({ metrics: [{ type: 'Tab', cpu: 14.2 }, { type: 'GPU', cpu: 6.5 }, { type: 'Browser', cpu: 3.1 }], lag: { max10: 14 }, os: { cpus: 1 } });

// ---- the gauges ----
{ const slow = screen(3, { now: span({ fps: 41, gap: 96, avg: 9.5 }) }), g = Perf.gauges(rally({ screens: [screen(2), slow] }), M0), by = (k: string) => g.find((x: PerfTestGauge) => x.key === k);
  ok('the gauges: the longest pause of the hall, and of Hall Control and the live screens the one that does worst, with its name', g.map((x: PerfTestGauge) => x.key).join() === 'hall,fps,slowest,draw,cpu,stall' && by('hall').value === '31 ms' && by('fps').value === '41/s' && by('fps').sub === 'Live screen 3' && by('slowest').value === '96 ms' && by('draw').value === '9.5 ms' && by('cpu').value === '24%' && by('stall').value === '14 ms');
  ok('...with a colour for how healthy it is', by('hall').tone === 'good' && by('fps').tone === 'warn' && by('slowest').tone === 'warn' && by('draw').tone === 'warn' && by('cpu').tone === 'good' && by('stall').tone === 'good');
  const t = Perf.gauges(rally({ hall: figures({ now: span({ gap: 240 }) }), page: figures({ now: span({ fps: 22, gap: 300, avg: 30 }) }) }), Perf.cleanMain({ metrics: [{ type: 'Tab', cpu: 90 }], lag: { max10: 140 }, os: { cpus: 1 } }));
  ok('...and bad when it is bad', t.length === 6 && t.every((x: PerfTestGauge) => x.tone === 'bad'));
  ok('without a rally there are no gauges of screens (no figure that looks real and is not), without the core none of the computer', Perf.gauges(null, M0).map((x: PerfTestGauge) => x.key).join() === 'cpu,stall' && Perf.gauges(null, null).length === 0);
  ok('...a screen that is hidden, that told nothing, or whose figures are old, is in no gauge', Perf.gauges(rally({ page: figures({ on: false }), screens: [screen(2, { on: false }), screen(3, {}, { age: Perf.LATE_MS + 1 }), screen(4, {}, { figures: null })] }), null).map((x: PerfTestGauge) => x.key).join() === 'hall');
  ok('...and in the first moments the hall says that it is measuring', Perf.gauges(rally({ hall: figures({ now: null }) }), null)[0].value === 'measuring…'); }

// ---- the rally in the report ----
{ const text = (o: unknown, more = {}) => Perf.report(R0, M0, { rally: o, wall: WALL + 65000, nameOf: (t: string) => (t === 'stagetimer' ? 'Stage Timer' : t), ...more });
  const rep = text(rally({ page: figures({ on: false, now: span({ fps: 57 }) }), screens: [screen(2, { worst: { gap: 210, draw: 33.3, long: 74 }, widgets: [{ type: 'stagetimer', ms: 5400, max: 7.2 }, { type: 'x', ms: 300, max: 1 }] }), screen(3, {}, { kind: 'browser', figures: null }), screen(4, {}, { figures: null }), screen(5, {}, { age: 42000 }), screen(6, { on: false }), screen(7, { now: null, since: WALL + 60000 })] }));
  ok('the report says since when the rally is open, and how often and how long the hall looks at the timing', rep.includes('Rally: open since 14:05:09') && rep.includes('The hall (timing and rules, on every page): looks 49 times a second, 0.4 ms each, longest pause 31 ms (last 10 seconds)'));
  ok('...Hall Control is not on the screen while the report is read: what it was when it was last there, with that time', rep.includes('Hall Control: not on the screen now; when it was last there (14:05:09): 57 frames a second, slowest frame 18 ms, drawing 2.1 ms a frame, at most 6.4 ms') && text(rally()).includes('Hall Control: 60 frames a second'));
  ok('...each live screen in its own window', rep.includes('Live screen 2: 60 frames a second, slowest frame 18 ms, drawing 2.1 ms a frame, at most 6.4 ms'));
  ok('...and one that cannot be measured says why, without a figure', rep.includes('Live screen 3: in a browser on another device, which is not measured here') && rep.includes('Live screen 4: opening, no figures yet') && rep.includes('Live screen 5: no figures for 42 seconds: that window stands still, or is hidden') && rep.includes('Live screen 6: hidden or minimized') && rep.includes('Live screen 7: measuring'));
  ok('the worst since the rally was opened, for the hall and for every screen', rep.includes('Worst since the rally was opened (14:05:09, 1 min 5 s ago)') && rep.includes('  The hall: longest pause 88 ms, longest look 3.2 ms') && rep.includes('  Live screen 2: slowest frame 210 ms, most drawing in a frame 33.3 ms, window stood still up to 74 ms') && rep.includes('  Hall Control: slowest frame 41 ms, most drawing in a frame 12.5 ms, window stood still never over 50 ms'));
  ok('...a screen that opened later says since when it is measured', rep.includes('  Live screen 7 (measured since 14:06:09): '));
  ok('the widgets that took most of the drawing, by their names', rep.includes('  Live screen 2: Stage Timer 5.4 s (7.2 ms) · x 300 ms (1 ms)'));
  ok('without a rally the report says so, and has no worst figures', text(null).includes('Rally: none is open, so no screen of a rally is measured') && !/Worst since|Live screen|The hall|Widgets that/.test(text(null)));
  ok('a rally without live screens says that none is open, and a page that was never shown says that', text(rally()).includes('Live screens: none is open') && text(rally({ page: figures({ on: false, at: 0, now: null }) })).includes('Hall Control: not shown yet'));
  ok('nothing of the lap race is left in the words', !/\brace\b|\blap|Delta Timer|undefined|NaN/i.test(rep.replace(/Raspberry/g, '')), rep); }
{ const has = (o: unknown, re: RegExp) => Perf.notes(R0, null, o).some((x: string) => re.test(x)), at = (n: Record<string, unknown>) => rally({ screens: [screen(2, { now: span(n) })] });
  ok('notes: a live screen under 25 frames a second, or with over 16 ms of drawing, is named', has(at({ fps: 24 }), /^Live screen 2 draws 24 frames/) && !has(at({ fps: 25 }), /draws/) && has(at({ avg: 16.1 }), /^Live screen 2 needs 16.1 ms/) && !has(at({ avg: 16 }), /needs/));
  ok('...and a hall that did not look for 150 ms, with what that means for the times', has(rally({ hall: figures({ now: span({ gap: 150 }) }) }), /did not look at the timing for 150 ms.*its own clock still has the right times/) && !has(rally({ hall: figures({ now: span({ gap: 149 }) }) }), /look at the timing/));
  ok('...when all is well there is no note', Perf.notes(R0, M0, rally({ screens: [screen(2)] })).length === 0); }

// ---- the notes ----
{ const hot = Perf.cleanMain({ gpuStatus: { gpu_compositing: 'enabled_on', rasterization: 'enabled_on' }, thermal: { tempC: 55, mhz: 2400, maxMhz: 2400 }, lag: { max10: 5 }, os: { cpus: 4, memoryMB: 8000, freeMB: 4000 }, metrics: [{ type: 'Tab', cpu: 20 }] });
  ok('when all is well there is nothing to note', Perf.notes(R0, hot).length === 0 && Perf.notes(null, null).length === 0);
  const has = (r: unknown, m: unknown, re: RegExp) => Perf.notes(r, m).some((x: string) => re.test(x));
  ok('software drawing of the window is noted, with what it usually means on a Raspberry Pi', has(R0, Perf.cleanMain({ gpuStatus: { gpu_compositing: 'disabled_software' } }), /drawn in software.*Raspberry Pi/));
  ok('...the card drawing the window but not what is in it is noted', has(R0, Perf.cleanMain({ gpuStatus: { gpu_compositing: 'enabled_on', rasterization: 'disabled_software' } }), /not what is in it/));
  ok('...a hot processor (80 °C and over)', has(R0, Perf.cleanMain({ thermal: { tempC: 82 } }), /hot \(82 °C\)/) && !has(R0, Perf.cleanMain({ thermal: { tempC: 79.9 } }), /hot/));
  ok('...a processor that runs far below its top speed', has(R0, Perf.cleanMain({ thermal: { tempC: 50, mhz: 1000, maxMhz: 2400 } }), /1000 MHz of 2400 MHz/) && !has(R0, Perf.cleanMain({ thermal: { tempC: 50, mhz: 2000, maxMhz: 2400 } }), /MHz/));
  ok('...the core of the app stuck for 100 ms or more', has(R0, Perf.cleanMain({ lag: { max10: 100 } }), /stuck for 100 ms/) && !has(R0, Perf.cleanMain({ lag: { max10: 99 } }), /stuck/));
  ok('...a computer nearly out of memory, and an app that uses nearly all of the processor', has(R0, Perf.cleanMain({ os: { memoryMB: 8000, freeMB: 700 } }), /out of memory/) && has(R0, Perf.cleanMain({ os: { cpus: 4 }, metrics: [{ type: 'Tab', cpu: 290 }] }), /nearly all of the processor/));
  ok('...a window that draws less than 25 frames a second, a window that was stuck', has({ ...R0, fps: 24 }, null, /24 frames a second/) && !has({ ...R0, fps: 25 }, null, /frames a second/) && has({ ...R0, longCount: 2, longMax: 300 }, null, /2 time\(s\).*300 ms/)); }

// ---- the report ----
{ const m = Perf.cleanMain({ metrics: [{ type: 'Tab', cpu: 14.2, memMB: 300 }, { type: 'GPU', cpu: 6.5, memMB: 100 }, { type: 'Browser', cpu: 3.1, memMB: 100 }], gpuStatus: { gpu_compositing: 'disabled_software', rasterization: 'disabled_software' }, gpuDevice: 'V3D 7.1', display: { width: 1920, height: 1080, scale: 1, count: 1 }, session: 'wayland', switches: ['--disable-gpu'],
    os: { platform: 'linux', arch: 'arm64', release: '6.6', model: 'Raspberry Pi 5 Model B', cpuModel: 'Cortex-A76', cpus: 4, memoryMB: 8192, freeMB: 5120, load: [1.2, 0.9, 0.6] }, thermal: { tempC: 62.5, mhz: 2400, maxMhz: 2400, governor: 'ondemand' }, versions: { app: '1.60.0', electron: '38.0.0', chrome: '140.0', node: '22.0' }, lag: { max10: 14, max60: 40, all: 120 } });
  const rep = Perf.report(R0, m, { when: '20 Oct 2026, 14:30', screen: { w: 1920, h: 1080, dpr: 1 } });
  const L = rep.split('\n');
  ok('the report starts with the app, its version and the moment', L[0] === 'SlotForge Rally 1.60.0: performance report (20 Oct 2026, 14:30)');
  ok('...tells the computer (a Raspberry Pi says which one), its memory, the load, the processor (heat and speed) and the screen', rep.includes('Computer: Raspberry Pi 5 Model B, 4 x Cortex-A76, 8 GB memory (5 GB free) [linux 6.6]') && rep.includes('Load average: 1.2 / 0.9 / 0.6') && rep.includes('Processor: 62.5 °C, 2400 MHz of 2400 MHz, ondemand') && rep.includes('Screen: 1920 x 1080, wayland session'));
  ok('...the graphics in words (software in capitals), their status, and what the app was started with', rep.includes('Graphics: window drawn by SOFTWARE (the processor), contents drawn by the processor [V3D 7.1]') && rep.includes('Graphics status: gpu_compositing=disabled_software, rasterization=disabled_software') && rep.includes('Started with: --disable-gpu'));
  ok('...the window, its frames, the long tasks and the writes left out', rep.includes('Window: 1920 x 1080') && rep.includes('This window, frames: 58 a second, slowest frame 41 ms') && rep.includes('This window, stuck (long tasks over 50 ms): 0 time(s), longest 0 ms') && rep.includes('Writes to the page left out because the value was the same: 900 a second'));
  ok('...the CPU of the app in its parts and the stalls of the core', rep.includes('CPU of the app (% of one core): total 24, window 14, graphics 7, core 3, other 0; memory 500 MB') && rep.includes('Core of the app stalled: up to 14 ms (10 s), 40 ms (60 s), 120 ms (since measuring began)'));
  ok('...and the notes at the end', rep.includes('\nNotes:\n- The window is drawn in software'));
  const win = Perf.report(R0, Perf.cleanMain({ os: { platform: 'win32', load: [0, 0, 0] } }), {});
  ok('what the system does not tell is left out: no load average of 0 (Windows has none), no screen of 0 x 0', !/Load average|Screen:/.test(win));
  const none = Perf.report(null, null, {});
  ok('a report without any figures still says what it is, that the core did not answer, and that no rally is open', none.includes('performance report') && none.includes('The core of the app did not answer') && none.includes('Rally: none is open') && !none.includes('Notes:'));
  const idle = Perf.report({ ...R0, skipped: null }, m, {});
  ok('writes that were not counted are a dash', idle.includes('left out because the value was the same: –'));
  ok('the version comes from the core of the app when the window does not give it', Perf.report(R0, m, {}).startsWith('SlotForge Rally 1.60.0: performance report')); }

// ---- 1.60.3: the look of the page in the report (the depth and the layers of the widgets), and the slow frames of a hidden window
{ const m = Perf.cleanMain({ metrics: [{ type: 'Tab', cpu: 14.2, memMB: 300 }] });
  const lines = (x: unknown) => Perf.report(R0, m, x).split('\n'), at = (L: string[], re: RegExp) => L.findIndex((l: string) => re.test(l));
  const soft = lines({ look: { depth: 'Soft lift (35)', layers: true } });
  ok('the report has a Look line: the depth, and whether the changing text of the widgets is on layers of their own', soft.includes('Look: depth Soft lift (35), widgets on their own layers: on'));
  ok('...it comes right before the line of the rally (the two are read together)', at(soft, /^Look:/) >= 0 && at(soft, /^Look:/) + 1 === at(soft, /^Rally:/));
  ok('...and with the tickbox off it says off, with Flat it says Flat', lines({ look: { depth: 'Flat', layers: false } }).includes('Look: depth Flat, widgets on their own layers: off'));
  ok('...a window that does not know its look (an older page, an error) gives no Look line at all', !lines({}).some((l: string) => /^Look:/.test(l)) && !lines({ look: null }).some((l: string) => /^Look:/.test(l)));
  ok('...a depth without a name is "unknown", and a long or odd one is cut (it is text of the page)', lines({ look: { depth: '', layers: true } }).includes('Look: depth unknown, widgets on their own layers: on') && lines({ look: { depth: 'x'.repeat(500), layers: true } }).find((l: string) => /^Look:/.test(l)).length < 120);
  ok('...a report without figures (the core did not answer) still has it', Perf.report(null, null, { look: { depth: 'Soft lift (35)', layers: true } }).includes('Look: depth Soft lift (35)')); }
// ---- 1.60.6: the report says whether the big pictures of the widgets go to the page as short links
{ const m = Perf.cleanMain({ metrics: [{ type: 'Tab', cpu: 14.2, memMB: 300 }] });
  const lines = (x: unknown) => Perf.report(R0, m, x).split('\n'), at = (L: string[], re: RegExp) => L.findIndex((l: string) => re.test(l));
  const on = lines({ look: { depth: 'Soft lift (35)', layers: true }, links: { on: true, count: 10, bytes: 4087519 } });
  ok('the report says that the big pictures go to the page as short links, how many are kept and how much they hold', on.includes('Big pictures in the widgets as short links (1.60.6): on, 10 kept, 4.1 MB'));
  ok('...it comes between the Look line and the line of the rally', at(on, /^Big pictures/) === at(on, /^Look:/) + 1 && at(on, /^Rally:/) === at(on, /^Big pictures/) + 1);
  ok('...switched off it says off and nothing more', lines({ links: { on: false, count: 0, bytes: 0 } }).includes('Big pictures in the widgets as short links (1.60.6): off'));
  ok('...a window that does not know (an older page, an error) gives no such line', !lines({}).some((l: string) => /^Big pictures/.test(l)) && !lines({ links: null }).some((l: string) => /^Big pictures/.test(l)) && !lines({ links: 'on' }).some((l: string) => /^Big pictures/.test(l)));
  ok('...odd figures do not break the line', lines({ links: { on: true, count: 'x', bytes: 'y' } }).includes('Big pictures in the widgets as short links (1.60.6): on, – kept, 0 MB'));
  ok('...a report without figures (the core did not answer) still has it', Perf.report(null, null, { links: { on: true, count: 2, bytes: 2e6 } }).includes('short links (1.60.6): on, 2 kept, 2 MB')); }
{ const M = Perf.createMonitor({ now: () => 0, wall: () => 5000 });
  M.loaf({ dur: 150, script: 1, render: 1, forced: 0 }, 1700); M.loaf({ dur: 5000, script: 0, render: 0, forced: 0 }, 1800); M.loaf({ dur: 2001, script: 0, render: 0, forced: 0 }, 1850); M.loaf({ dur: 2000, script: 0, render: 0, forced: 0 }, 1900);
  const s = M.snapshot(2000);
  ok('a slow frame over two seconds (the window was hidden or the computer slept) is not counted: not in the slow frames', s.loaf && s.loaf.count === 2 && s.loaf.max === 2000);
  ok('...the same as with the frames: 2000 ms is still a slow frame, 2001 is not', s.loaf.count === 2); }
{ const M = Perf.createMonitor({ now: () => 0, wall: () => 5000 }); M.loaf({ dur: 90000, script: 0, render: 0, forced: 0 }, 100);
  ok('...and a monitor that only saw such a frame has seen no slow frame at all', M.snapshot(200).loaf === null); }


// ---- the edges (found by breaking the figures on purpose) ----
{ const clean = Perf.cleanMain, has = (r: unknown, m: unknown, re: RegExp) => Perf.notes(r, m).some((x: string) => re.test(x));
  const R = { fps: 58, slowest: 41, longCount: 0, longMax: 0, skipped: 900, seconds: 10 };
  ok('notes: graphics that the core did not tell about are not "software" (nothing is noted)', Perf.notes(R, clean({})).length === 0 && !has(R, clean({ gpuStatus: { gpu_compositing: 'enabled_on' } }), /not what is in it/) && !has(R, clean({ gpuStatus: { rasterization: 'enabled_on' } }), /software/));
  ok('notes: exactly 80 °C is hot; exactly 70% of the top speed is not slow, one MHz less is', has(R, clean({ thermal: { tempC: 80 } }), /hot \(80 °C\)/) && !has(R, clean({ thermal: { tempC: 50, mhz: 1680, maxMhz: 2400 } }), /MHz/) && has(R, clean({ thermal: { tempC: 50, mhz: 1679, maxMhz: 2400 } }), /MHz/));
  ok('notes: exactly 10% of the memory free is not "nearly out"; 799 of 8000 MB is; 15% is not', !has(R, clean({ os: { memoryMB: 8000, freeMB: 800 } }), /memory/) && has(R, clean({ os: { memoryMB: 8000, freeMB: 799 } }), /out of memory/) && !has(R, clean({ os: { memoryMB: 8000, freeMB: 1200 } }), /memory/));
  ok('notes: 280% of 4 processors is not "nearly all", 281% is; 240% is not', !has(R, clean({ os: { cpus: 4 }, metrics: [{ type: 'Tab', cpu: 280 }] }), /processor/) && has(R, clean({ os: { cpus: 4 }, metrics: [{ type: 'Tab', cpu: 281 }] }), /nearly all of the processor/) && !has(R, clean({ os: { cpus: 4 }, metrics: [{ type: 'Tab', cpu: 240 }] }), /processor/));
  ok('at most 64 processes are added up', clean({ metrics: new Array(100).fill({ type: 'Tab', cpu: 1 }) }).procs.window === 64); }

{ const A = Perf.createMonitor({ now: () => 0 });
  A.frame(1000);
  ok('monitor: a first frame has nothing before it, so there is no slowest frame yet', A.snapshot(1000).slowest === null);
  const W = Perf.createMonitor({ now: () => 0 });
  for (let t = 0; t <= 8000; t += 100) W.frame(t);
  for (let t = 8000 + 1000 / 60; t <= 10000; t += 1000 / 60) W.frame(t);
  ok('...the frames a second are those of the last two seconds (60 here), not of the last ten (20)', near(W.snapshot(10000).fps, 60, 2));
  const K = Perf.createMonitor({ now: () => 0 }); K.skipped(0, 0); K.skipped(1000, 2000); K.skipped('x', 2500); K.skipped(NaN, 2600);
  ok('...a total of writes that is not a number is left out', K.snapshot(2600).skipped === 500);
  const D = Perf.createMonitor({ now: () => 0 }); D.skipped(100, 1000); D.skipped(900, 1000);
  ok('...two totals at the same moment give no rate (not infinity)', D.snapshot(1000).skipped === null); }

// ---- the browser's own account of slow frames ----
{ const f = Perf.loafFrom({ duration: 120, startTime: 1000, renderStart: 1070, scripts: [{ duration: 40, forcedStyleAndLayoutDuration: 8, sourceFunctionName: 'update', sourceURL: 'file:///app/renderer/race.js?x=1', invoker: 'TimerHandler:setInterval' }, { duration: 20, forcedStyleAndLayoutDuration: 2, invoker: 'FrameRequestCallback' }] });
  ok('a slow frame: the length, the scripts together (60), the drawing of the page after the scripts (1120 - 1070 = 50), the layout the scripts forced (10)', f.dur === 120 && f.script === 60 && f.render === 50 && f.forced === 10);
  ok('...the biggest script is named by its function and file, without the folder and the query', f.top.name === 'update race.js' && f.top.ms === 40);
  const g = Perf.loafFrom({ duration: 80, startTime: 0, renderStart: 0, scripts: [{ duration: 10, invoker: 'FrameRequestCallback' }] });
  ok('...a frame with no render time known gives 0 for it, and a script without a function name is named by who called it', g.render === 0 && g.top.name === 'FrameRequestCallback');
  const h = Perf.loafFrom({ duration: 50, startTime: 0, renderStart: 10, scripts: [{ duration: 500, forcedStyleAndLayoutDuration: 900 }] });
  ok('...scripts cannot be longer than the frame (50), the forced layout cannot be more than the scripts', h.script === 50 && h.forced === 50 && h.top.name === 'script');
  ok('...a frame with no scripts has no biggest script', Perf.loafFrom({ duration: 70, startTime: 0, renderStart: 20 }).top === null);
  ok('...rubbish gives null (nothing, no duration, a negative one, not a number)', Perf.loafFrom(null) === null && Perf.loafFrom({}) === null && Perf.loafFrom({ duration: -5 }) === null && Perf.loafFrom({ duration: 'x' }) === null && Perf.loafFrom('a') === null);
  const k = Perf.loafFrom({ duration: 60, startTime: 0, renderStart: 30, scripts: [null, 'x', { duration: -3 }, { duration: 'y' }, { duration: 10, forcedStyleAndLayoutDuration: -4 }, { duration: NaN }] });
  ok('...scripts that are rubbish are skipped (only the one of 10 ms counts, a negative forced time is nothing)', k.script === 10 && k.forced === 0);
  const many = Array.from({ length: 100 }, () => ({ duration: 1 }));
  ok('...at most 60 scripts are looked at', Perf.loafFrom({ duration: 500, startTime: 0, renderStart: 400, scripts: many }).script === 60);
  const long = 'x'.repeat(200);
  ok('...a long name is cut', Perf.loafFrom({ duration: 50, startTime: 0, renderStart: 10, scripts: [{ duration: 5, sourceFunctionName: long, sourceURL: '/a/' + long }] }).top.name.length <= 71); }

{ const M = Perf.createMonitor({ now: () => 0 });
  M.frame(0);
  ok('a monitor that has seen no slow frame says null (no figures at all)', M.snapshot(100).loaf === null);
  M.loaf({ dur: 100, script: 60, render: 30, forced: 10, top: { name: 'a race.js', ms: 40 } }, 100);
  M.loaf({ dur: 200, script: 100, render: 90, forced: 20, top: { name: 'a race.js', ms: 60 } }, 200);
  M.loaf({ dur: 60, script: 20, render: 30, forced: 0, top: { name: 'b canvas.js', ms: 10 } }, 300);
  const l = M.snapshot(1000).loaf;
  ok('slow frames: the number (3), the average (120), the longest (200), the average script (60), drawing (50) and forced layout (10)', l.count === 3 && l.avg === 120 && l.max === 200 && l.script === 60 && l.render === 50 && near(l.forced, 10, 1e-9));
  ok('...the slowest scripts, as an average over the slow frames: a race.js (40 + 60) / 3, then b canvas.js (10 / 3)', l.top.length === 2 && l.top[0].name === 'a race.js' && near(l.top[0].ms, 100 / 3, 1e-9) && l.top[1].name === 'b canvas.js' && near(l.top[1].ms, 10 / 3, 1e-9));
  M.loaf(null, 400); M.loaf({ dur: 'x' }, 400); M.loaf({}, 400);
  ok('...rubbish is not counted', M.snapshot(1000).loaf.count === 3);
  ok('...and after ten seconds they are forgotten', M.snapshot(11000).loaf === null);
  const N = Perf.createMonitor({ now: () => 0 }); for (let i = 0; i < 6; i++) N.loaf({ dur: 100, script: 1, render: 1, forced: 0, top: { name: 's' + i, ms: i + 1 } }, 100);
  ok('...at most three scripts are named', N.snapshot(200).loaf.top.length === 3 && N.snapshot(200).loaf.top[0].name === 's5');
  N.loaf({ dur: 100, script: 1, render: 1, forced: 0 }, 150);
  ok('...a slow frame without a script to name is counted but names nothing', N.snapshot(200).loaf.count === 7); }


// ---- a row every 30 seconds ----
{ const M = Perf.createMonitor({ now: () => 0, wall: () => WALL + T }), m = Perf.cleanMain({ metrics: [{ type: 'Tab', cpu: 20.4, memMB: 900.6 }] }); let T = 0;
  const o = rally({ hall: figures({ half: span({ gap: 45 }) }), page: figures({ half: span({ fps: 59, gap: 30 }) }), screens: [screen(2, { half: span({ fps: 44, gap: 120 }) }), screen(3, { on: false }), screen(4, { half: span({ fps: 1 }) }, { age: Perf.LATE_MS + 1 })] });
  ok('without a rally there is no row (and none is due)', M.due(1000) === false && M.sample(o, m, {}, 1000) === false && M.snapshot(1000).history.length === 0);
  M.rallyOpened(WALL);
  ok('when a rally is open the first row is due at once, and taken', M.due(1000) === true && M.sample(o, m, { heapMB: 100.4 }, 1000) === true);
  ok('...the seconds since the rally was opened, the longest pause of the hall, of the screens that are on the fewest frames and the slowest frame, memory and CPU', JSON.stringify(M.snapshot(1000).history[0]) === JSON.stringify({ at: 0, hall: 45, fps: 44, gap: 120, screens: 2, memMB: 901, cpu: 20, heapMB: 100 }), JSON.stringify(M.snapshot(1000).history[0]));
  ok('...the next one is due after 30 seconds (a timer that comes a moment early is good too)', M.due(30000) === false && M.sample(o, m, {}, 30000) === false && M.due(30600) === true); T = 31000;
  M.sample(rally({ hall: figures({ half: null }), page: figures({ on: false }) }), null, null, 32000); const q = M.snapshot(32000).history[1];
  ok('...what is not known is null, never a zero', q.at === 31 && q.hall === null && q.fps === null && q.gap === null && q.screens === 0 && q.memMB === null && q.cpu === null && q.heapMB === null);
  const rep = Perf.report(M.snapshot(32000), null, { rally: o, wall: WALL });
  ok('the rows in the report', rep.includes('Since the rally was opened, one row every 30 seconds') && rep.includes('  0:00  hall 45 ms · 2 screens: 44 frames/s, slowest frame 120 ms · app 901 MB · window 100 MB · CPU 20%') && rep.includes('  0:31  hall – ms · no screen on · app – MB'), rep);
  M.reset(); ok('...looking again keeps the rows', M.snapshot(33000).history.length === 2);
  M.rallyClosed(); ok('...closing the rally keeps them too (the report can be copied afterwards), but adds none', M.snapshot(33000).history.length === 2 && M.due(99000) === false);
  M.rallyOpened(WALL + 1); ok('...and the next rally starts them again', M.snapshot(33000).history.length === 0 && M.due(33001) === true); }
{ let T = 0; const M = Perf.createMonitor({ now: () => 0, wall: () => WALL + T }); M.rallyOpened(WALL);
  for (let i = 0; i < 100; i++) { T = i * 30000; M.sample(rally(), null, {}, T); }
  const rows = Perf.report(M.snapshot(T), null, {}).split('\n').filter((x: string) => /^ {2}\d+:\d\d {2}/.test(x));
  ok('a long rally: at most 24 rows are in the report, spread over the rally, with the first and the last', rows.length === 24 && rows[0].startsWith('  0:00') && rows[1].startsWith('  2:00') && rows[2].startsWith('  4:30') && rows[22].startsWith('  47:30') && rows[23].startsWith('  49:30'));
  for (let i = 100; i < 260; i++) { T = i * 30000; M.sample(rally(), null, {}, T); }
  const h = M.snapshot(T).history; h[0].hall = 999;
  ok('...at most 240 rows are kept (two hours): the oldest go, and the snapshot gives copies', h.length === Perf.HIST_MAX && h.length === 240 && h[239].at === 259 * 30 && M.snapshot(T).history[0].hall !== 999); }

// ---- the marks ----
{ const M = Perf.createMonitor({ now: () => 0, wall: () => 4242 });
  M.mark('Race started'); M.mark('  Live Race tab pressed \u0001 ', 5000); M.mark(''); M.mark('   '); M.mark(null); M.mark(5); M.mark(undefined);
  const ms = M.snapshot(0).marks;
  ok('marks: the text and the clock time (the clock of the monitor when none is given), rubbish and empty ones are left out, control characters and spaces cleaned', ms.length === 2 && ms[0].text === 'Race started' && ms[0].at === 4242 && ms[1].text === 'Live Race tab pressed' && ms[1].at === 5000);
  M.mark('x'.repeat(200));
  ok('...a long text is cut at 80', M.snapshot(0).marks[2].text.length === 80);
  const M2 = Perf.createMonitor({ now: () => 0 }); for (let i = 0; i < 50; i++) M2.mark('m' + i, i);
  const m2 = M2.snapshot(0).marks;
  ok('...at most 40 are kept, the newest', m2.length === 40 && m2[0].text === 'm10' && m2[39].text === 'm49');
  m2[0].text = 'changed';
  ok('...the snapshot gives copies', M2.snapshot(0).marks[0].text === 'm10'); }

// ---- what the core tells: windows, stalls, marks ----
{ const raw = { at: 5, metrics: [{ type: 'Browser', pid: 1, cpu: 2, memMB: 100 }, { type: 'Tab', pid: 11, cpu: 20.04, memMB: 900.4 }, { type: 'Tab', pid: 12, cpu: 25, memMB: 700 }, { type: 'GPU', pid: 3, cpu: 3, memMB: 300 }],
    windows: [{ main: true, pid: 11, visible: true, minimized: false, focused: false, live: false }, { no: 2, pid: 12, visible: false, minimized: true, focused: true, live: true }],
    stalls: [{ at: 100, ms: 1468.4 }], marks: [{ at: 90, text: 'Live screen opened (1460 ms in the core)' }] };
  const m = Perf.cleanMain(raw);
  ok('each window gets the CPU and the memory of its own process (by the number of the process)', m.windows.length === 2 && m.windows[0].cpu === 20 && m.windows[0].memMB === 900 && m.windows[1].cpu === 25 && m.windows[1].memMB === 700);
  ok('...whether it is the main window or a live screen, and which one, shown, minimized and in front', m.windows[0].main === true && m.windows[0].no === 0 && m.windows[1].no === 2 && m.windows[1].main === false && m.windows[0].live === false && m.windows[0].visible === true && m.windows[1].live === true && m.windows[1].visible === false && m.windows[1].minimized === true && m.windows[1].focused === true);
  ok('...two windows with two processes do not share', m.windows[0].shares === false && m.windows[1].shares === false);
  ok('the stalls and the marks come through (the stall rounded)', m.stalls.length === 1 && m.stalls[0].at === 100 && m.stalls[0].ms === 1468 && m.marks.length === 1 && m.marks[0].at === 90 && m.marks[0].text.startsWith('Live screen opened'));
  const two = Perf.cleanMain({ metrics: [{ type: 'Tab', pid: 11, cpu: 30, memMB: 800 }], windows: [{ title: 'A', pid: 11 }, { title: 'B', pid: 11, live: true }] });
  ok('two windows in one process say so (one process for both) and both have the figures of it', two.windows[0].shares === true && two.windows[1].shares === true && two.windows[0].cpu === 30 && two.windows[1].memMB === 800);
  const one = Perf.cleanMain({ metrics: [{ type: 'Tab', pid: 11, cpu: 30, memMB: 800 }], windows: [{ title: 'A', pid: 11 }] });
  ok('a single window does not share', one.windows[0].shares === false);
  const lone = Perf.cleanMain({ metrics: [{ type: 'GPU', pid: 3, cpu: 5, memMB: 100 }], windows: [{ title: 'A', pid: 3 }, { title: 'B' }, { title: 'C', pid: 'x' }] });
  ok('a window whose process is not a window process (the GPU), or has no number, has no figures', lone.windows[0].cpu === null && lone.windows[0].memMB === null && lone.windows[1].pid === null && lone.windows[1].cpu === null && lone.windows[2].pid === null && lone.windows[1].shares === false);
  const none = Perf.cleanMain({ metrics: [] });
  ok('an answer without windows, stalls or marks (an older app) gives empty lists', none.windows.length === 0 && none.stalls.length === 0 && none.marks.length === 0);
  const bad = Perf.cleanMain({ windows: 'x', stalls: 5, marks: { a: 1 } });
  ok('...and a wrong kind of answer too', bad.windows.length === 0 && bad.stalls.length === 0 && bad.marks.length === 0);
  const junk = Perf.cleanMain({ windows: [null, 'x', 5, { no: 77, pid: 1 }].concat(Array.from({ length: 40 }, (_, i) => ({ no: i, pid: 100 + i }))), stalls: [null, { at: 1 }, { ms: 1 }, { at: 'x', ms: 5 }, { at: 1, ms: 'x' }].concat((Array as any).from({ length: 20 }, (_: unknown, i: number) => ({ at: i, ms: 100 + i }))), marks: [null, { at: 1 }, { text: 'x' }, { at: 1, text: '' }, { at: 1, text: '  ' }, { at: 'a', text: 'b' }].concat(Array.from({ length: 30 }, (_, i) => ({ at: i, text: 'm' + i }))) }); // any: a list of rubbish on purpose: concat would refuse the good stalls beside its mixed kinds
  ok('windows: rubbish is skipped and at most 24 are given', junk.windows.length === 24 && junk.windows[0].no === 77);
  ok('stalls: rubbish is skipped and at most the last 10 are given', junk.stalls.length === 10 && junk.stalls[9].ms === 119 && junk.stalls[0].ms === 110);
  ok('marks: rubbish is skipped and at most the last 20 are given', junk.marks.length === 20 && junk.marks[19].text === 'm29' && junk.marks[0].text === 'm10');
  const big = Perf.cleanMain({ stalls: [{ at: 1, ms: 1e9 }, { at: 2, ms: -5 }], marks: [{ at: 1, text: 'x'.repeat(300) }], windows: [{ no: 1e9, title: 'the name of a club' }] });
  ok('a stall is kept within an hour, below zero is zero, long texts are cut, and no title of a window comes through (it can have the name of a club)', big.stalls[0].ms === 3600000 && big.stalls[1].ms === 0 && big.marks[0].text.length === 100 && big.windows[0].no === 1000 && !/club/.test(JSON.stringify(big))); }

{ const M = Perf.createMonitor({ now: () => 0 }); M.frame(0); for (let i = 0; i < 20; i++) M.frame(i * 16.7 + 17);
  const r = M.snapshot(400), rep = Perf.report(r, null, {});
  ok('a report without a rally, a slow frame or a window has none of the new parts', !/Widgets that|Slow frames|Worst since|Since the rally was|Windows \(|stuck for over|What happened/.test(rep)); }

{ const M = Perf.createMonitor({ now: () => 0 }); M.frame(0);
  M.mark('a'); const r = M.snapshot(100);
  const m = Perf.cleanMain({ marks: [{ at: 1, text: 'from the core' }, { at: 5e12, text: 'late' }] });
  const rep = Perf.report(r, m, {}), ev = rep.split('\n').filter((x: string) => /^ {2}\d\d:\d\d:\d\d {2}/.test(x));
  ok('what happened: the marks of the window and of the core are put in the order of the clock', ev.length === 3 && ev[0].includes('from the core') && ev[1].includes(' a') && ev[2].includes('late'));
  const many = Perf.cleanMain({ marks: Array.from({ length: 30 }, (_, i) => ({ at: i + 1, text: 'e' + i })) });
  const rep2 = Perf.report(null, many, {}).split('\n').filter((x: string) => /^ {2}\d\d:\d\d:\d\d {2}/.test(x));
  ok('...at most the last 24 are in the report (1.61.1: room for the saves and the lists sent), and the core is given at most 20 of them', rep2.length === 20 && rep2[19].includes('e29') && rep2[0].includes('e10'));
  const mixed = Perf.report({ marks: Array.from({ length: 10 }, (_, i) => ({ at: 100 + i * 2, text: 'w' + i })) }, Perf.cleanMain({ marks: Array.from({ length: 20 }, (_, i) => ({ at: 101 + i * 2, text: 'c' + i })) }), {}).split('\n').filter((x: string) => /^ {2}\d\d:\d\d:\d\d {2}/.test(x));
  ok('...with the notes of the window and of the core together the last 24 are in the report, in the order of the clock', mixed.length === 24 && mixed[23].includes('c19') && mixed[0].includes('w3') && mixed[1].includes('c3') && mixed[2].includes('w4')); }

{ const rep = Perf.report(null, Perf.cleanMain({ windows: [{ main: true, pid: 11 }, { no: 2, pid: 12, live: true, visible: false, minimized: true }, { pid: 14 }], metrics: [{ type: 'Tab', pid: 12, cpu: 5, memMB: 50 }] }), {});
  ok('the windows by what they are, never by a title; hidden and minimized are said; no process figures say unknown', rep.includes('  Main window: CPU unknown, memory unknown') && rep.includes('  Live screen 2: CPU 5%, 50 MB, hidden, minimized') && rep.includes('  Another window: CPU unknown'));
  const sh = Perf.report(null, Perf.cleanMain({ windows: [{ title: 'A', pid: 1 }, { title: 'B', pid: 1 }], metrics: [{ type: 'Tab', pid: 1, cpu: 9, memMB: 99 }] }), {});
  ok('...two windows in one process say so', sh.split('(one process for both windows)').length === 3); }

// ---- the notes ----
{ const base = { fps: 60, longCount: 0, longMax: 0, loaf: null, history: [] };
  const has = (r: unknown, m: unknown, s: string) => Perf.notes(r, m).some((x: string) => x.includes(s));
  ok('a slow frame that is mostly drawing the page says so (render over script)', has({ ...base, loaf: { count: 3, avg: 100, max: 120, script: 40, render: 50, forced: 0, top: [] } }, null, 'more time goes in drawing the page') && !has({ ...base, loaf: { count: 3, avg: 100, max: 120, script: 50, render: 50, forced: 0, top: [] } }, null, 'more time goes in drawing the page'));
  ok('...forced layout: 5 ms and a quarter of the script is named', has({ ...base, loaf: { count: 3, avg: 100, max: 120, script: 20, render: 5, forced: 5, top: [] } }, null, 'the page measuring itself again and again'));
  ok('...4.9 ms is not', !has({ ...base, loaf: { count: 3, avg: 100, max: 120, script: 20, render: 5, forced: 4.9, top: [] } }, null, 'measuring itself'));
  ok('...5 ms of 40 ms script (under a quarter) is not', !has({ ...base, loaf: { count: 3, avg: 100, max: 120, script: 40, render: 5, forced: 5, top: [] } }, null, 'measuring itself'));
  const row = (at: number, o: Record<string, unknown> = {}) => ({ at, hall: 30, fps: 30, gap: 40, screens: 1, memMB: 1000, cpu: 20, heapMB: 100, ...o });
  const hist = (a: unknown, b: unknown, n = 3) => ({ ...base, history: [a, ...Array.from({ length: n - 2 }, (_, i) => row(30 + i * 5)), b] });
  ok('the memory of this window doubled and 100 MB more: named; 99 MB more is not; x1.99 is not', has(hist(row(0, { heapMB: 100 }), row(60, { heapMB: 200 })), null, 'The memory of this window grew from 100 MB to 200 MB') && !has(hist(row(0, { heapMB: 100 }), row(60, { heapMB: 199 })), null, 'memory of this window') && !has(hist(row(0, { heapMB: 1000 }), row(60, { heapMB: 1900 })), null, 'memory of this window'));
  ok('...no figure: not named', !has(hist(row(0, { heapMB: null }), row(60, { heapMB: 900 })), null, 'memory of this window') && !has(hist(row(0, { heapMB: 100 }), row(60, { heapMB: null })), null, 'memory of this window'));
  ok('the memory of the app grew by half and 500 MB: named; 499 more is not; x1.49 is not', has(hist(row(0, { memMB: 1000 }), row(60, { memMB: 1500 })), null, 'The memory of the app grew from 1000 MB to 1500 MB') && !has(hist(row(0, { memMB: 1000 }), row(60, { memMB: 1499 })), null, 'memory of the app') && !has(hist(row(0, { memMB: 2000 }), row(60, { memMB: 2990 })), null, 'memory of the app'));
  const cm = (o: Record<string, unknown> = {}) => Perf.cleanMain({ windows: [{ title: 'Race', pid: 1 }], ...o });
  ok('two live screens or more that do not keep up: that each window costs is noted; not when they do, and not for one', (() => { const two = cm({ windows: [{ main: true }, { no: 2, live: true }, { no: 3, live: true }] }), r = (fps: number) => rally({ screens: [screen(2), screen(3, { now: span({ fps }) })] }), n = (m: unknown, o: unknown) => Perf.notes(null, m, o).some((x: string) => /each one that you close/.test(x)); return n(two, r(29)) && !n(two, r(30)) && !n(cm({ windows: [{ no: 2, live: true }] }), r(5)); })());
  ok('a stall of 500 ms is named with its time; 499 ms is not; the latest big one is named', has(null, cm({ stalls: [{ at: 1760970061000, ms: 500 }] }), 'was stuck for 500 ms at') && !has(null, cm({ stalls: [{ at: 1, ms: 499 }] }), 'was stuck for') && has(null, cm({ stalls: [{ at: 1, ms: 900 }, { at: 2, ms: 600 }, { at: 3, ms: 100 }] }), 'stuck for 600 ms'));
  ok('when all is well there is nothing to note', Perf.notes({ ...base, history: [row(0), row(30), row(60)] }, cm()).length === 0); }

// ---- 1.60.1, the edges (found by breaking the code on purpose and seeing what the tests did not notice) ----

{ const L = Perf.loafFrom({ duration: 100, startTime: 0, scripts: [{ duration: 10, sourceFunctionName: 'a' }, { duration: 40, sourceFunctionName: 'b', sourceURL: 'http://x/y/race.js?v=1' }, { duration: 20, sourceFunctionName: 'c' }] });
  ok('the biggest script of a slow frame is named (not the first one)', L.top.name === 'b race.js' && L.top.ms === 40);
  const E = Perf.loafFrom({ duration: 100, startTime: 0, scripts: [{ duration: 20, sourceFunctionName: 'first' }, { duration: 20, sourceFunctionName: 'second' }] });
  ok('...of two that are as big the first one', E.top.name === 'first');
  ok('the time of drawing the page is what is left of the frame after the render started (never below zero)', Perf.loafFrom({ duration: 50, startTime: 100, renderStart: 120, scripts: [] }).render === 30 && Perf.loafFrom({ duration: 50, startTime: 100, renderStart: 200, scripts: [] }).render === 0); }

{ const w = Perf.cleanMain({ windows: [{ main: true }, { no: 2, visible: false, live: true }] }).windows;
  ok('a window that does not say whether it is shown is shown, and one that does not say it is a live screen is not (and not minimized or in front)', w[0].visible === true && w[0].live === false && w[0].minimized === false && w[0].focused === false && w[1].visible === false && w[1].live === true);
  const rep = Perf.report(null, Perf.cleanMain({ windows: [{ main: true }] }), {});
  ok('...so the report does not call it hidden', rep.includes('  Main window: CPU unknown, memory unknown') && !/hidden|minimized|in front/.test(rep));
  const s = Perf.cleanMain({ stalls: [null, { at: 1 }, { ms: 1 }, { at: 'x', ms: 5 }, { at: 5, ms: 'x' }, { at: 6, ms: 200 }] }).stalls;
  ok('a stall needs a time and a length (rubbish is left out, also when there are only a few)', s.length === 1 && s[0].at === 6 && s[0].ms === 200);
  const k = Perf.cleanMain({ marks: [null, { at: 1 }, { text: 'x' }, { at: 2, text: '' }, { at: 3, text: '   ' }, { at: 4, text: 5 }, { at: 'x', text: 'y' }, { at: 5, text: 'ok' }] }).marks;
  ok('a mark needs a time and a text (rubbish and empty ones are left out, also when there are only a few)', k.length === 1 && k[0].at === 5 && k[0].text === 'ok'); }

// ---- the notes at their edges ----
{ const base = { fps: 60, longCount: 0, longMax: 0, loaf: null, history: [] };
  const has = (r: unknown, m: unknown, s: string) => Perf.notes(r, m).some((x: string) => x.includes(s));
  const loaf = (script: number, forced: number) => ({ ...base, loaf: { count: 3, avg: 100, max: 120, script, render: 5, forced, top: [] } });
  const row = (at: number, o: Record<string, unknown> = {}) => ({ at, hall: 30, fps: 30, gap: 40, screens: 1, memMB: 1000, cpu: 20, heapMB: 100, ...o });
  ok('slow frames: forced layout is named from 5 ms and a quarter of the script, not under 5 ms of a small script (4.9 of 10), not under a quarter of a big one (24.9 of 100)', has(loaf(100, 25), null, 'measuring itself') && !has(loaf(100, 24.9), null, 'measuring itself') && !has(loaf(10, 4.9), null, 'measuring itself') && has(loaf(10, 5), null, 'measuring itself'));
  const hist = (...rows: unknown[]) => ({ ...base, history: rows });
  ok('the memory of this window: x2 but only 99 MB more is not named; 100 MB more is', !has(hist(row(0, { heapMB: 40 }), row(30), row(60, { heapMB: 139 })), null, 'memory of this window') && has(hist(row(0, { heapMB: 40 }), row(30), row(60, { heapMB: 140 })), null, 'memory of this window'));
  ok('the memory of the app: x1.8 but only 499 MB more is not named; 500 MB more is', !has(hist(row(0, { memMB: 600 }), row(30), row(60, { memMB: 1099 })), null, 'memory of the app') && has(hist(row(0, { memMB: 600 }), row(30), row(60, { memMB: 1100 })), null, 'memory of the app')); }

// ---- 1.60.2: the note about drawing the page needs figures the browser really gave ----
{ const base = { fps: 60, longCount: 0, longMax: 0, loaf: null, history: [] };
  const has = (r: unknown, s: string) => Perf.notes(r, null).some((x: string) => x.includes(s));
  const lo = (script: number, render: number, avg = 100) => ({ ...base, loaf: { count: 3, avg, max: 120, script, render, forced: 0, top: [] } });
  ok('slow frames with 0 ms of scripts and 0 ms of drawing (the browser gave no detail) do not say the page is drawn too slowly', !has(lo(0, 0), 'drawing the page'));
  ok('...nor does a little drawing (4.9 ms) that is more than the scripts', !has(lo(0, 4.9), 'drawing the page') && !has(lo(1, 4.9), 'drawing the page'));
  ok('...5 ms of drawing that is more than the scripts is named', has(lo(0, 5), 'drawing the page') && has(lo(4, 5), 'drawing the page'));
  ok('...drawing that is not more than the scripts is not named', !has(lo(5, 5), 'drawing the page') && !has(lo(60, 30), 'drawing the page'));
  const rep = (script: number, render: number, avg: number) => { const M = Perf.createMonitor({ now: () => 0 }); M.loaf({ dur: avg, script, render, forced: 0 }, 100); return Perf.report(M.snapshot(200), Perf.cleanMain({}), { when: 'x' }); };
  ok('the report says so when the browser does not tell where the time of the slow frames went (scripts and drawing together under a quarter)', rep(0, 0, 100).includes('drawing the page 0 ms (the browser does not say where the rest of the time went)') && rep(10, 14, 100).includes('(the browser does not say'));
  ok('...and does not when it does (a quarter or more)', !rep(10, 15, 100).includes('the browser does not say') && !rep(60, 30, 120).includes('the browser does not say')); }

// ---- the report at its edges ----
{ const wall = WALL;
  const Q = Perf.createMonitor({ now: () => 0 }); Q.frame(0); Q.loaf({ dur: 100, script: 50, render: 20, forced: 0, top: null }, 10);
  const rq = Perf.report(Q.snapshot(100), null, {});
  ok('slow frames without a named script have no line of slowest scripts', rq.includes('Slow frames (over 50 ms)') && !rq.includes('slowest scripts'));
  const none = Perf.report(null, Perf.cleanMain({ metrics: [] }), {});
  ok('a core that tells no windows and no stalls has no list of them in the report', !none.includes('Windows (') && !none.includes('stuck for over'));
  const stalls = Perf.report(null, Perf.cleanMain({ stalls: [{ at: wall, ms: 250 }] }), {});
  ok('...and one that tells a stall has it with the clock time', stalls.includes('The core of the app was stuck for over 100 ms at: 14:05:09 (250 ms)') && !stalls.includes('Windows (')); }

// ---- 1.61.0: the database in the report ----
{ const DB = { file: { bytes: 147200000, saves: 12, lastMs: 913.46, maxMs: 1210.4, textMs: 402.2, fileMs: 511.3, failed: 0 }, settings: { bytes: 5120, writes: 9, lastMs: 1.84, maxMs: 6.2, failed: 0 }, tables: [{ name: 'drivers', bytes: 91000000 }, { name: 'laps', bytes: 41500000 }, { name: 'audioSets', bytes: 9300000 }, { name: 'cars', bytes: 800000 }, { name: 'tracks', bytes: 412000 }, { name: 'sixth', bytes: 1 }], total: 147200000 };
  const m = Perf.cleanMain({ database: DB }), rep = Perf.report(R0, m, {}), L = rep.split('\n'), at = (re: RegExp) => L.findIndex((x: string) => re.test(x)), has = (r: unknown, mm: unknown, re: RegExp) => Perf.notes(r, mm).some((x: string) => re.test(x));
  ok('1.61.0: the report tells the database file: its size, the saves since the start, the last, the time of the text and of the file, the slowest, the failed', rep.includes('Database file (1.61.0): 147.2 MB, 12 saved since the app started (saving in the background is off), last 913.5 ms (making the text 402.2, writing the file 511.3), slowest 1210.4 ms in the core, 0 failed'));
  ok('...the settings file: size, written, last, slowest, failed', rep.includes('Settings file: 5.1 KB, 9 written, last 1.8 ms, slowest 6.2 ms, 0 failed'));
  ok('...and the biggest parts, five of them, counted (the sixth is left out)', rep.includes('Biggest parts of the database (counted, about): drivers 91 MB, laps 41.5 MB, audioSets 9.3 MB, cars 800 KB, tracks 412 KB') && !rep.includes('sixth'));
  ok('...in order, before the notes', at(/^Database file/) > 0 && at(/^Settings file/) === at(/^Database file/) + 1 && at(/^Biggest parts/) === at(/^Database file/) + 2 && at(/^Notes:/) > at(/^Biggest parts/));
  ok('...a database that saves in 150 ms or more is noted, with what it means and what is written apart', has(R0, m, /Saving the whole database \(147\.2 MB\) took up to 1210 ms.*Settings are written apart/) && has(R0, Perf.cleanMain({ database: { ...DB, file: { ...DB.file, maxMs: 150 } } }), /took up to 150 ms/) && !has(R0, Perf.cleanMain({ database: { ...DB, file: { ...DB.file, maxMs: 149 } } }), /whole database/));
  ok('...a save of the database that failed is noted, and so is a write of the settings file (each on its own)', has(R0, Perf.cleanMain({ database: { ...DB, file: { ...DB.file, failed: 2 } } }), /^2 save\(s\) of the database could not be written/) && !has(R0, Perf.cleanMain({ database: { ...DB, file: { ...DB.file, failed: 2 } } }), /settings file/) && has(R0, Perf.cleanMain({ database: { ...DB, settings: { ...DB.settings, failed: 3 } } }), /^3 write\(s\) of the settings file could not be done/) && !has(R0, m, /could not be/));
  const none = Perf.report(R0, Perf.cleanMain({}), {});
  ok('...a core that tells nothing about the database (an older one, or an error) prints no line and no "undefined" or "NaN"', !none.includes('Database file') && !none.includes('Settings file') && !none.includes('Biggest parts') && !/undefined|NaN/.test(none + rep));
  const junk = Perf.cleanMain({ database: { file: { bytes: -5, saves: 'x', lastMs: NaN, maxMs: 1e99, textMs: null, fileMs: {}, failed: Infinity }, settings: 'no', tables: [null, 3, { name: 7, bytes: 1 }, { name: 'ok', bytes: 'big' }, { name: 'fine', bytes: 2048 }, { name: 'x'.repeat(200), bytes: 5 }], total: 'x' } });
  const jr = Perf.report(R0, junk, {});
  ok('...nonsense from the core is made safe: sizes clamp to what is possible, bad tables are left out, long names are cut', junk.database.has === true && junk.database.file.bytes === 0 && junk.database.file.saves === 0 && junk.database.file.maxMs <= 1e7 && junk.database.settings.bytes === 0 && junk.database.tables.length === 2 && junk.database.tables[0].name === 'fine' && junk.database.tables[1].name.length <= 40 && !/undefined|NaN|Infinity/.test(jr));
  ok('...cleanMain gives a database that has nothing in it when the core tells nothing', Perf.cleanMain({}).database.has === false && Perf.cleanMain({}).database.tables.length === 0);
  const tiny = Perf.report(R0, Perf.cleanMain({ database: { file: { bytes: 999000, saves: 1 }, settings: { bytes: 0 }, tables: [] } }), {});
  ok('...a size under a million is in KB, the line of the parts is left out when no table is told', tiny.includes('Database file (1.61.0): 999 KB') && !tiny.includes('Biggest parts'));
}

// ---- 1.61.2: the database saved in the background, in the report ----
{ const base = { bytes: 154900000, saves: 6, lastMs: 12.44, maxMs: 374.6, textMs: 12.44, fileMs: 480.23, failed: 0 };
  const mk = (f: Record<string, unknown>) => Perf.cleanMain({ database: { file: { ...base, ...f }, settings: { bytes: 5120, writes: 1 }, tables: [] } }), line = (m: unknown) => Perf.report(R0, m, {}).split('\n').find((x: string) => x.startsWith('Database file')), has = (m: unknown, re: RegExp) => Perf.notes(R0, m).some((x: string) => re.test(x));
  ok('1.61.2: the last save was in the background: the line says how long the core was busy (the text) and that the file was written in the background, and how many of the saves were', line(mk({ background: true, on: true, bgSaves: 5, bgMaxMs: 12.44 })) === 'Database file (1.61.0): 154.9 MB, 6 saved since the app started, 5 of them in the background, last 12.4 ms in the core (making the text 12.4; the file was written in the background in 480.2 ms), slowest 374.6 ms in the core, 0 failed');
  ok('...switched on but nothing saved in the background yet (only the start): the line says it is on', line(mk({ on: true })) === 'Database file (1.61.0): 154.9 MB, 6 saved since the app started (saving in the background is on), last 12.4 ms (making the text 12.4, writing the file 480.2), slowest 374.6 ms in the core, 0 failed');
  ok('...switched off: the line says it is off', line(mk({ on: false })).includes('(saving in the background is off)') && line(mk({})).includes('(saving in the background is off)'));
  ok('...switched off and a save of 150 ms or more: the note says how to switch it on', has(mk({ on: false, maxMs: 374.6 }), /Saving the whole database \(154\.9 MB\) took up to 375 ms, and the core waits for it.*Switch on 'Save changes to the database in the background' \(App Settings > Performance\)/));
  ok('...switched on, the slow save at the start of the program is no note (the core waits for that one in any case)', !has(mk({ on: true, maxMs: 374.6, bgMaxMs: 12.44, background: true, bgSaves: 5 }), /Saving the whole database|took the core/));
  ok('...switched on and making the text took the core 100 ms or more: a note that says when that happens', has(mk({ on: true, background: true, bgSaves: 2, bgMaxMs: 100 }), /^Making the text of a save in the background took the core up to 100 ms\. That happens when everything has to be made again/) && !has(mk({ on: true, background: true, bgSaves: 2, bgMaxMs: 99.9 }), /Making the text/));
  ok('...switched off again, a slow background save from earlier in the session is no note', !has(mk({ on: false, background: false, bgSaves: 3, bgMaxMs: 300, maxMs: 10 }), /Making the text/));
  ok('...cleanMain keeps the new figures and makes nonsense safe', mk({ background: 1, on: 'yes', bgSaves: 7, bgMaxMs: 3 }).database.file.background === true && mk({ background: 1, on: 'yes', bgSaves: 7, bgMaxMs: 3 }).database.file.bgSaves === 7 && mk({ bgSaves: 'x', bgMaxMs: NaN }).database.file.bgSaves === 0 && mk({ bgMaxMs: 1e99 }).database.file.bgMaxMs <= 1e7 && mk({}).database.file.background === false && mk({}).database.file.on === false);
  ok('...nothing to print as undefined or NaN', !/undefined|NaN/.test(Perf.report(R0, mk({ background: true, on: true, bgSaves: 5 }), {})));
}

{
 const stats=Perf.cleanMain({database:{backend:'sqlite',physicalBytes:4096,reusableBytes:1024,freeBytes:8192,media:{bytes:100,count:4,uniqueCount:1,savedBytes:300}}});
 ok('SQLite report distinguishes shared bodies, references and reusable space',stats.database.sqlite.uniqueCount===1&&stats.database.sqlite.savedBytes===300&&/4 media references sharing 1 unique bodies/.test(Perf.report(R0,stats,{}))&&/deleting media may not shrink/.test(Perf.report(R0,stats,{})));
 ok('unavailable SQLite free space is never presented as zero available',/could not be read/.test(Perf.report(R0,Perf.cleanMain({database:{backend:'sqlite'}}),{})));
}
console.log(fails ? `\n${fails} FAILED` : '\nperf PASSED');
process.exit(fails ? 1 : 0);
