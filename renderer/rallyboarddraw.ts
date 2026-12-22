// The boards of SlotForge Rally as drawings, from the real header layout of each board: a Mega 2560, an Uno, a Nano and an ESP32 DevKit. Every pin has a
// place; a pin with a role takes the colour of its stage, an input filled, an output outlined; a pin that is lit has a green ring. Used by the pin page, the
// pin map that can be printed, and the wiring articles of Help. Pure: it makes SVG text.
const RallyBoardDrawLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  type Mark = { c: string; out?: boolean; title?: string };
  type Marks = Record<string, Mark>;
  type Opt = { marks?: Marks; hit?: string; hitText?: string; sr?: number; chain?: readonly string[] };
  const MONO = 'font-family="SF Roboto Mono,Consolas,monospace"';
  const e = (t: unknown) =>
    String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);
  const text = (x: number, y: number, t: string, o: { a?: string; s?: number; c?: string; b?: boolean; r?: number } = {}) =>
    `<text x="${x}" y="${y}"${o.a ? ` text-anchor="${o.a}"` : ''} ${MONO} font-size="${o.s || 9}"${o.b ? ' font-weight="700"' : ''} fill="${o.c || 'var(--muted)'}"${o.r ? ` transform="rotate(${o.r} ${x} ${y})"` : ''}>${e(t)}</text>`;
  const base = (x: number, y: number, w: number, h: number, t: string) =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="color-mix(in srgb,var(--ink) 6%,var(--panel))" stroke="var(--line)" stroke-width="2"/>${text(x + w / 2, y + h / 2 + 4, t, { a: 'middle', s: 12 })}`;
  const usb = (x: number, y: number, w = 44, h = 24) =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="var(--panel)" stroke="var(--muted)" stroke-width="1.5"/>${text(x + w / 2, y + h / 2 + 3.5, 'USB', { a: 'middle', s: 9 })}`;
  const CHAIN = '#f2b705';

  // one pin: its square, and the ring when it is lit
  function pad(id: string, x: number, y: number, o: Opt): string {
    const m = o.marks?.[id],
      ch = o.chain?.includes(id),
      c = m ? m.c : ch ? CHAIN : '',
      hollow = !m || m.out;
    return `<rect class="rbd-pin" ${/^(D|A|IO)\d+$/.test(id) ? `data-rb-pin="${id}"` : ''} x="${x}" y="${y}" width="10" height="10" rx="2" fill="${hollow ? 'var(--bg)' : c}" stroke="${c || 'var(--muted)'}" stroke-width="${c ? 2 : 1}"${c ? '' : ' opacity=".7"'}><title>${e(id.replace(/^IO/, 'GPIO ') + (m?.title ? ' · ' + m.title : ch ? ' · 74HC595 chain' : ''))}</title></rect>${
      o.hit === id
        ? `<circle cx="${x + 5}" cy="${y + 5}" r="10" fill="none" stroke="#3ecf8e" stroke-width="2.5"/><circle cx="${x + 5}" cy="${y + 5}" r="5" fill="#3ecf8e"/>`
        : ''
    }`;
  }
  const inkOf = (id: string, o: Opt) => o.marks?.[id]?.c || (o.chain?.includes(id) ? CHAIN : '');
  // the words beside the lit pin, inside the board
  function call(x: number, y: number, o: Opt, right = false): string {
    if (!o.hitText) return '';
    const w = Math.min(190, 16 + o.hitText.length * 6.1),
      bx = right ? x - 46 - w : x + 46;
    return `<path d="M${right ? x - 6 : x + 16} ${y + 5}H${right ? bx + w : bx}" stroke="#3ecf8e" stroke-width="1.5" stroke-dasharray="3 3"/><rect x="${bx}" y="${y - 6}" width="${w}" height="22" rx="5" fill="var(--panel)" stroke="#3ecf8e"/><text x="${bx + w / 2}" y="${y + 9}" text-anchor="middle" font-family="Segoe UI" font-size="11" font-weight="600" fill="var(--ink)">${e(o.hitText)}</text>`;
  }

  function mega(o: Opt): [string, string] {
    let s = base(40, 30, 240, 390, 'MEGA 2560') + usb(124, 18),
      at = '';
    // the top headers: D2 … D21
    for (let n = 2; n <= 21; n++) {
      const x = 56 + (n - 2) * 10.6,
        id = 'D' + n,
        c = inkOf(id, o);
      s += pad(id, x, 64, o);
      if (c || o.hit === id) s += text(x + 5, 88, String(n), { a: 'middle', s: 8.5, b: true, c: c || '#3ecf8e' });
      if (o.hit === id) at = call(x < 160 ? x : x - 10, 96, o, x > 160);
    }
    s += text(58, 104, 'D2 … D21', { s: 8.5 });
    for (let i = 0; i < 16; i++) {
      const id = 'A' + i,
        y = 112 + i * 18.5,
        c = inkOf(id, o);
      s += pad(id, 50, y, o) + text(44, y + 9, id, { a: 'end', s: 9.5, b: !!c, c });
      if (o.hit === id) at = call(54, y, o);
    }
    for (let r = 0; r < 16; r++) {
      const y = 112 + r * 18.5,
        a = 'D' + (22 + r * 2),
        b = 'D' + (23 + r * 2),
        c = inkOf(a, o) || inkOf(b, o);
      s += pad(a, 246, y, o) + pad(b, 259, y, o) + text(276, y + 9, `${22 + r * 2}·${23 + r * 2}`, { s: 9, b: !!c, c });
      if (o.hit === a || o.hit === b) at = call(246, y, o, true);
    }
    return ['0 0 320 440', s + at];
  }
  const ESP_L = ['3V3', 'EN', 'IO36', 'IO39', 'IO34', 'IO35', 'IO32', 'IO33', 'IO25', 'IO26', 'IO27', 'IO14', 'IO12', 'GND', 'IO13', 'SD2', 'SD3', 'CMD', '5V']; // prettier-ignore
  const ESP_R = ['GND', 'IO23', 'IO22', 'TX', 'RX', 'IO21', 'GND', 'IO19', 'IO18', 'IO5', 'IO17', 'IO16', 'IO4', 'IO0', 'IO2', 'IO15', 'SD1', 'SD0', 'CLK']; // prettier-ignore
  function esp32(o: Opt): [string, string] {
    let s = base(90, 14, 160, 272, 'ESP32') + usb(148, 4, 44, 18),
      at = '';
    [ESP_L, ESP_R].forEach((list, k) =>
      list.forEach((id, i) => {
        const y = 28 + i * 13.4,
          x = k ? 234 : 96,
          c = inkOf(id, o),
          name = id.replace(/^IO/, 'GPIO ');
        s +=
          pad(id, x, y, o) + (k ? text(252, y + 9, name, { s: 9.5, b: !!c, c }) : text(88, y + 9, name, { a: 'end', s: 9.5, b: !!c, c }));
        if (o.hit === id) at = call(x, y, { ...o, hitText: (o.hitText || '').slice(0, 14) }, !!k);
      })
    );
    return ['0 0 340 300', s + at];
  }

  // the chips of the chain beside an Uno or Nano, and their four wires
  function chips(o: Opt, x: number, wires: string): string {
    const n = Math.max(0, Math.min(4, o.sr || 0));
    let s = '';
    for (let k = 0; k < n; k++) {
      const y = 22 + k * 74,
        any = Object.entries(o.marks || {}).find(([id]) => /^Q/.test(id) && Math.floor(Number(id.slice(1)) / 8) === k);
      s += `<rect x="${x}" y="${y}" width="96" height="60" rx="6" fill="color-mix(in srgb,var(--ink) 10%,var(--panel))" stroke="var(--muted)" stroke-width="1.5"/>${text(x + 48, y + 28, '74HC595 · ' + (k + 1), { a: 'middle', s: 10, c: 'var(--ink)' })}${text(x + 48, y + 44, any ? (any[1].title || '').split(' · ')[0] : 'free', { a: 'middle', s: 9.5 })}`;
      for (let q = 0; q < 8; q++) {
        const m = o.marks?.['Q' + (k * 8 + q)];
        s += `<rect data-rb-pin="Q${k * 8 + q}" x="${x + 104}" y="${y + 1 + q * 7.4}" width="12" height="5.5" rx="1" fill="${m ? m.c : 'var(--bg)'}" stroke="${m ? m.c : CHAIN}" stroke-width="1"><title>${e(`Q${k * 8 + q}${m?.title ? ' · ' + m.title : ''}`)}</title></rect>`;
      }
      s += text(x + 121, y + 34, `Q${k * 8}–Q${k * 8 + 7}`, { s: 9 });
      if (k) s += `<path d="M${x + 48} ${y - 14}V${y}" stroke="${CHAIN}" stroke-width="2" stroke-dasharray="4 3"/>`;
    }
    return n ? wires + s : '';
  }
  const NANO_T = ['D12', 'D11', 'D10', 'D9', 'D8', 'D7', 'D6', 'D5', 'D4', 'D3', 'D2', 'GND', 'RST', 'RX', 'TX'],
    NANO_B = ['D13', '3V3', 'REF', 'A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', '5V', 'RST', 'GND', 'VIN'];
  function nano(o: Opt): [string, string] {
    let s = base(20, 90, 230, 110, 'NANO') + usb(4, 132, 34, 24),
      at = '';
    const put = (list: string[], y: number, ty: number, down: boolean) =>
      list.forEach((id, i) => {
        const x = 30 + i * 14.4,
          c = inkOf(id, o);
        s += pad(id, x, y, o) + text(x + 5, ty, id, { a: down ? 'end' : 'start', s: 8.5, r: -50, b: !!c, c });
        if (o.hit === id) at = call(x < 130 ? x - 30 : x + 30, down ? y - 24 : y + 24, o, x >= 130);
      });
    put(NANO_T, 98, 88, false);
    put(NANO_B, 182, 206, true);
    const xOf = (id: string) => 35 + (NANO_T.includes(id) ? NANO_T.indexOf(id) : NANO_B.indexOf(id)) * 14.4;
    const top = (id: string, y: number, to: number) => `<path d="M${xOf(id)} 98V${y}H286V${to}H300" fill="none" stroke="${CHAIN}" stroke-width="1.6"/>`,
      wires = top('D11', 44, 34) + top('D10', 50, 46) + top('D8', 56, 58) + `<path d="M${xOf('D13')} 192V226H280V70H300" fill="none" stroke="${CHAIN}" stroke-width="1.6"/>` + `<text x="24" y="250" font-family="Segoe UI" font-size="10.5" fill="var(--muted)">data D11 · clock D13 · latch D8 · OE D10</text>`; // prettier-ignore
    return [`0 0 470 ${Math.max(262, 30 + 74 * Math.min(4, o.sr || 0))}`, s + chips(o, 300, wires) + at];
  }
  const UNO_T = ['SCL', 'SDA', 'REF', 'GND', 'D13', 'D12', 'D11', 'D10', 'D9', 'D8', 'D7', 'D6', 'D5', 'D4', 'D3', 'D2', 'TX', 'RX'],
    UNO_B = ['IOR', 'RST', '3V3', '5V', 'GND', 'GND', 'VIN', 'A0', 'A1', 'A2', 'A3', 'A4', 'A5'];
  function uno(o: Opt): [string, string] {
    let s = base(16, 74, 250, 160, 'UNO') + usb(2, 104, 40, 34),
      at = '';
    UNO_T.forEach((id, i) => {
      const x = 30 + i * 12.4 + (i > 9 ? 6 : 0),
        c = inkOf(id, o);
      s += pad(id, x, 82, o) + text(x + 5, 70, id, { s: 8.5, r: -50, b: !!c, c });
      if (o.hit === id) at = call(x < 150 ? x - 20 : x + 20, 110, o, x >= 150);
    });
    UNO_B.forEach((id, i) => {
      const x = 92 + i * 12.4 + (i > 6 ? 8 : 0),
        c = inkOf(id, o);
      s += pad(id, x, 216, o) + text(x + 5, 242, id, { a: 'end', s: 8.5, r: -50, b: !!c, c });
      if (o.hit === id) at = call(x + 20, 188, o, true);
    });
    const xOf = (id: string) => 35 + UNO_T.indexOf(id) * 12.4,
      top = (id: string, y: number, to: number) => `<path d="M${xOf(id)} 82V${y}H284V${to}H300" fill="none" stroke="${CHAIN}" stroke-width="1.6"/>`; // prettier-ignore
    const wires = top('D11', 28, 34) + top('D13', 22, 46) + top('D8', 40, 58) + top('D10', 34, 70) + `<text x="24" y="272" font-family="Segoe UI" font-size="10.5" fill="var(--muted)">data D11 · clock D13 · latch D8 · OE D10</text>`; // prettier-ignore
    return [`0 0 470 ${Math.max(280, 30 + 74 * Math.min(4, o.sr || 0))}`, s + chips(o, 300, wires) + at];
  }
  const NAMES: Record<SF.RallyBoardKind, string> = {
    mega: 'Arduino Mega 2560',
    uno: 'Arduino Uno',
    nano: 'Arduino Nano',
    esp32: 'ESP32 DevKit'
  };
  // the drawing of a board: <svg>
  function draw(board: SF.RallyBoardKind, o: Opt = {}): string {
    const [box, inside] = { mega, esp32, nano, uno }[board](o);
    return `<svg class="rbd-draw" viewBox="${box}" role="img" aria-label="${NAMES[board]} with its pins marked">${inside}</svg>`;
  }

  const api = { draw, NAMES };
  root.RallyBoardDraw = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallyBoardDraw: typeof RallyBoardDrawLib;
