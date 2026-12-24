// The drawings of the start lights of a stage (SlotForge Rally, approved mockup widgets.html, Start Lights): five lamps in a row in their holder, one above
// the other for the Tower, in twelve light styles. Timing's own Start Lights widget has its own drawings (Widgets.lightsHtml); a picture set replaces both.
// "Neon gate" is not in the mockup: it stays Timing's. The colours come from the widget: red counting down, green at the start, amber after a jump start.
const StageLightsLib = (function (root: any) {
  // any: the page's window or Node's globalThis
  const COLOURS = { red: '#ff2d2d', green: '#2bd94a', amber: '#ffb000' };
  type Colour = keyof typeof COLOURS;
  const STYLES = ['classic', 'gantry', 'led', 'bar', 'neon', 'bulbs', 'tower', 'ledbeam', 'scoreboard', 'enamel'];
  const DARK = 'fill="#07080b" stroke="#2d333c"',
    LAMPS = [0, 1, 2, 3, 4];
  const dim = (c: string) => `color-mix(in srgb,${c} 16%,#0b0d10)`;
  const circle = (x: number, y: number, r: number, rest: string) => `<circle cx="${x}" cy="${y}" r="${+r.toFixed(2)}" ${rest}/>`;
  const rect = (x: number, y: number, w: number, h: number, r: number, rest: string) =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" ${rest}/>`;

  // one round lamp: a glow behind it, the lamp, a glint
  const plain = (x: number, y: number, r: number, c: string, on: boolean, id: string) =>
    (on ? circle(x, y, r * 1.2, `fill="${c}" filter="url(#${id}-g)" opacity=".8"`) : '') +
    circle(x, y, r, `style="fill:${on ? c : dim(c)}" stroke="#05060a" stroke-width="2.5"`) +
    (on ? circle(x - r * 0.3, y - r * 0.3, r * 0.27, 'fill="#fff" opacity=".45"') : '');

  const LAMP: Record<string, (x: number, y: number, c: string, on: boolean, id: string) => string> = {
    classic: (x, y, c, on, id) => plain(x, y, 30, c, on, id),
    gantry: (x, _y, c, on, id) => plain(x, 52, 22, c, on, id) + plain(x, 94, 17, c, on, id),
    bulbs: (x, y, c, on, id) =>
      (on ? circle(x, y, 40.5, `fill="${c}" opacity=".5" filter="url(#${id}-g)"`) : '') +
      circle(x, y, 35, `fill="url(#${id}-c)"`) +
      circle(x, y, 31.5, 'fill="#101214"') +
      circle(x, y, 30, `style="fill:${on ? `color-mix(in srgb,${c} 80%,#fff6c8)` : `color-mix(in srgb,${c} 18%,#141414)`}"`) +
      `<ellipse cx="${x - 9.9}" cy="${y - 11.4}" rx="9" ry="5.4" fill="#fff" opacity="${on ? 0.7 : 0.2}" transform="rotate(-30 ${x - 9.9} ${y - 11.4})"/>`,
    neon: (x, y, c, on, id) =>
      on
        ? circle(x, y, 30, `fill="none" stroke="${c}" stroke-width="9" filter="url(#${id}-g)"`) +
          circle(x, y, 30, `style="fill:none;stroke:color-mix(in srgb,${c} 55%,#fff)" stroke-width="3"`) +
          circle(x, y, 13.5, `fill="${c}" filter="url(#${id}-h)"`)
        : circle(x, y, 30, `style="fill:none;stroke:color-mix(in srgb,${c} 28%,#2a2f38)" stroke-width="3"`),
    led: (x, y, c, on, id) => {
      const step = 30 / 2.9;
      let dots = '';
      // (the LEDs of a lamp are one path of dots: the picture has a tenth of the elements)
      for (let q = -4; q <= 4; q++)
        for (let p = -4; p <= 4; p++) {
          const dx = p * step + (q & 1 ? step / 2 : 0),
            dy = q * step * 0.87;
          if (dx * dx + dy * dy <= 26.4 * 26.4) dots += `M${(x + dx).toFixed(1)} ${(y + dy).toFixed(1)}h0`;
        }
      return (
        circle(x, y, 33, `${DARK} stroke-width="2"`) +
        (on ? circle(x, y, 30, `fill="${c}" opacity=".5" filter="url(#${id}-h)"`) : '') +
        `<path d="${dots}" style="fill:none;stroke:${on ? `color-mix(in srgb,${c} 70%,#fff)` : '#1c2027'}" stroke-width="${(step * 0.84).toFixed(2)}" stroke-linecap="round"/>`
      );
    },
    enamel: (x, y, c, on, id) =>
      circle(x, y, 34, 'fill="#6d5426"') +
      circle(x, y, 31.5, 'fill="#b08d4a"') +
      (on ? circle(x, y, 33, `fill="${c}" opacity=".6" filter="url(#${id}-h)"`) : '') +
      circle(x, y, 29, `fill="${on ? c : '#2c3c5c'}"`) +
      circle(x - 9.6, y - 10.2, 7.2, `fill="#fff" opacity="${on ? 0.5 : 0.13}"`),
    scoreboard: (x, y, c, on) =>
      rect(x - 28, y - 28, 56, 56, 3, `fill="${on ? c : '#c9d2df'}" stroke="#0c1a2e" stroke-width="2"`) +
      (on ? rect(x - 24, y - 24, 48, 14, 0, 'fill="#fff" opacity=".35"') : ''),
    bar: (x, y, c, on, id) =>
      rect(x - 38, y - 20, 76, 40, 12, `style="fill:${on ? c : dim(c)}"`) +
      (on
        ? rect(x - 38, y - 20, 76, 40, 12, `fill="${c}" filter="url(#${id}-g)" opacity=".7"`) +
          rect(x - 32, y - 16, 64, 7, 3.5, 'fill="#fff" opacity=".35"')
        : ''),
    ledbeam: (x, y, c, on, id) =>
      rect(x - 40, y - 8, 80, 16, 8, `style="fill:${on ? c : dim(c)}"`) +
      (on ? rect(x - 40, y - 8, 80, 16, 8, `fill="${c}" filter="url(#${id}-g)"`) : '')
  };

  // what the lamps are in (LED cluster and Classic bulbs have no holder)
  const HOLDER: Record<string, string> = {
    classic: rect(4, 4, 432, 88, 44, `${DARK} stroke-width="2.5"`),
    gantry:
      rect(4, 4, 432, 16, 4, 'fill="#5a616c"') +
      LAMPS.map(
        i => rect(46 + i * 84, 18, 12, 10, 0, 'fill="#3a3f47"') + rect(16 + i * 84, 26, 72, 90, 9, `${DARK} stroke-width="2"`)
      ).join(''),
    bar: rect(4, 18, 432, 60, 30, `${DARK} stroke-width="2.5"`),
    ledbeam: rect(4, 18, 432, 60, 30, `${DARK} stroke-width="2.5"`),
    enamel: rect(4, 4, 432, 88, 10, 'fill="#1d2a44" stroke="#b08d4a" stroke-width="4"'),
    scoreboard: rect(4, 4, 432, 88, 4, 'fill="#f4f6fa" stroke="#0c1a2e" stroke-width="3"') + rect(4, 84, 432, 8, 0, 'fill="#f2b33d"'),
    neon: rect(4, 4, 432, 88, 6, 'fill="rgba(12,6,26,.7)" stroke="rgba(0,240,255,.45)" stroke-width="2"')
  };

  const made = new Map<string, string>(); // (180 pictures at most: ten styles, three colours, none to five on)
  /** the picture of a light style with so many lamps on; '' for a style that this file does not draw */
  function html(style: string, on: number, colour: Colour): string {
    if (!STYLES.includes(style)) return '';
    const lit = Math.max(0, Math.min(5, Math.floor(Number(on) || 0))),
      c = COLOURS[colour] || COLOURS.red,
      key = style + colour + lit,
      had = made.get(key);
    if (had) return had;
    // (named after what they are: two widgets that share a name share the same definitions)
    const id = `rl-${style}-${c.slice(1)}`,
      blur = (name: string, by: number) =>
        `<filter id="${id}-${name}" x="-80%" y="-80%" width="260%" height="260%"><feGaussianBlur stdDeviation="${by}"/></filter>`,
      chrome = `<linearGradient id="${id}-c" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f4f6f8"/><stop offset=".45" stop-color="#8d949c"/><stop offset=".7" stop-color="#d9dde1"/><stop offset="1" stop-color="#5d646c"/></linearGradient>`,
      tower = style === 'tower',
      box = tower ? '0 0 80 330' : style === 'gantry' ? '0 0 440 120' : '0 0 440 96';
    const lamps = tower
      ? rect(6, 4, 68, 322, 14, `${DARK} stroke-width="2.5"`) + LAMPS.map(i => plain(40, 38 + i * 63, 24, c, i < lit, id)).join('')
      : (HOLDER[style] || '') + LAMPS.map(i => LAMP[style](52 + i * 84, 48, c, i < lit, id)).join('');
    const out = `<svg class="slsvg slsvg-${style}" viewBox="${box}" role="img" aria-label="Start lights: ${lit} of 5 on, ${colour}"><defs>${blur('g', 6)}${blur('h', 2.4)}${style === 'bulbs' ? chrome : ''}</defs>${lamps}</svg>`;
    made.set(key, out);
    return out;
  }

  const api = { html, STYLES, COLOURS };
  root.StageLights = api;
  if (typeof module !== 'undefined') module!.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var StageLights: typeof StageLightsLib;
