// Delta Timers: a widget that shows a time (as the ordinary widget does) and, beside it (or, since 1.18.0 when you choose so, below it), how far a lane is from something to compare with:
// a green badge (▼ −0.045) when it is faster, a red one (▲ +0.321) when it is slower. A negative difference is a faster one.
// This file makes the markup; the difference comes from rallyadapt.ts.
const DeltaLib = (function (root: any) {
  const esc = (x: string | null | undefined) =>
    String(x ?? '').replace(/[&<>"]/g, c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }) as Record<string, string>)[c]);
  // black or white text, whichever reads better on a colour (#rrggbb)
  const onColor = (hex: string) => {
    const n = parseInt(String(hex).slice(1), 16) || 0;
    return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 150 ? '#000' : '#fff';
  };
  const DEFAULTS = { fasterColor: '#2ee57f', slowerColor: '#d62828', equalColor: '#6b7380' };
  // only a plain #rrggbb gets into a style: a damaged or imported file can never add anything else to the page
  const colorOf = (opt: SF.DeltaOptions | null | undefined, key: string) =>
    opt && /^#[0-9a-fA-F]{6}$/.test(String(opt[key] ?? '')) ? (opt[key] as string) : (DEFAULTS as Record<string, string>)[key];

  // ---- how it looks ----
  const decimalsOf = (opt: SF.DeltaOptions | null | undefined) => {
    const n = Math.round(Number(opt && opt.decimals));
    return Number.isFinite(n) ? Math.max(1, Math.min(3, n)) : 3;
  };
  // the size of a difference as text with the chosen number of decimals ("0.456", "1:02.30"); equal when it rounds to nothing
  function format(ms: number, decimals?: string | number | null) {
    const d = decimalsOf({ decimals }),
      unit = Math.pow(10, 3 - d),
      r = Math.round(Math.abs(ms) / unit) * unit;
    const m = Math.floor(r / 60000),
      s = ((r % 60000) / 1000).toFixed(d);
    return { dir: r === 0 ? 'equal' : ms < 0 ? 'fast' : 'slow', text: m ? m + ':' + s.padStart(d + 3, '0') : s };
  }
  const WHY = { ref: 'Nothing to compare with yet.' };
  const SIGN = { fast: '−', slow: '+', equal: '' };
  // the arrow: "up" (the standard) points up for a faster time, as in "you are 0.045 up on the pace"; "down" the other way round; "none" has no arrow
  const ARROWS = { up: { fast: '▲', slow: '▼' }, down: { fast: '▼', slow: '▲' } };
  const arrowOf = (opt: SF.DeltaOptions | null | undefined) => {
    const a = opt && opt.arrow;
    return a === 'down' ? 'down' : a === 'none' || a === false ? 'none' : 'up';
  }; // (a widget from 0.91.0 has true or false here)
  // how the value and the badge sit (1.18.0): "row" (the standard) has the value on the left and the badge on the right, "column" has the value on top and the badge below it
  const layoutOf = (opt: SF.DeltaOptions | null | undefined) => (opt && opt.direction === 'column' ? 'column' : 'row');
  // the look: "filled" (the standard) is a solid block, "outlined" has only the outline and the text in the colour
  const styleOf = (opt: SF.DeltaOptions | null | undefined) => (opt && opt.style === 'outlined' ? 'outlined' : 'filled');
  // The size and the text of the badge (settings of the widget). Scale: the whole badge, in percent (100 is the standard). Outline: the thickness of the line around it,
  // in hundredths of the text size; the standard is a line for the outlined look and none for the filled one. Bold is on until it is switched off; italic is off until it is switched on.
  const scaleOf = (opt: SF.DeltaOptions | null | undefined) => {
    const n = Number(opt && opt.badgeScale);
    // (opt is never null here: its one caller, timing.ts widgetContent, passes Widgets.resolveOpt's object, which is {} for a widget without options)
    return Number.isFinite(n) && opt!.badgeScale !== '' ? Math.max(30, Math.min(200, Math.round(n))) : 100;
  };
  const outlineDefault = (opt: SF.DeltaOptions | null | undefined) => (styleOf(opt) === 'outlined' ? 14 : 0);
  const outlineOf = (opt: SF.DeltaOptions | null | undefined) => {
    const n = Number(opt && opt.badgeOutline);
    return opt && opt.badgeOutline !== undefined && opt.badgeOutline !== '' && Number.isFinite(n)
      ? Math.max(0, Math.min(40, n))
      : outlineDefault(opt);
  };
  const boldOf = (opt: SF.DeltaOptions | null | undefined) => !(opt && opt.badgeBold === false);
  const italicOf = (opt: SF.DeltaOptions | null | undefined) => !!(opt && opt.badgeItalic);
  // the style="" pieces for the size and the text; nothing for a standard badge, so a widget that has none of these settings looks exactly as before
  function sizeStyle(opt: SF.DeltaOptions | null | undefined) {
    const k = scaleOf(opt) / 100,
      out = [];
    if (k !== 1)
      out.push(
        `font-size:calc(.95em*${k})`,
        'align-self:center',
        layoutOf(opt) === 'column' ? `width:min(100%,calc((100% - .32em)*${k}))` : `height:min(100%,calc((100% - .32em)*${k}))`,
        'margin:0'
      ); // (the standard badge fills the height of the widget, or its width when the badge is below the value; a scaled one is a share of it)
    if (!boldOf(opt)) out.push('font-weight:400');
    if (italicOf(opt)) out.push('font-style:italic');
    return out;
  }
  function badge(res: SF.DeltaResult | null | undefined, opt: SF.DeltaOptions | null | undefined) {
    const size = sizeStyle(opt);
    if (!res || res.ms === null || res.ms === undefined)
      return `<span class="dlt-badge dlt-none" title="${esc((WHY as Record<string, string>)[(res && res.why)!] || WHY.ref)}"${size.length ? ` style="${size.join(';')}"` : ''}>–</span>`;
    const f = format(res.ms, opt && opt.decimals),
      col = colorOf(opt, f.dir === 'fast' ? 'fasterColor' : f.dir === 'slow' ? 'slowerColor' : 'equalColor'),
      kind = arrowOf(opt),
      outlined = styleOf(opt) === 'outlined';
    const arrow =
      f.dir !== 'equal' && kind !== 'none' ? `<span class="dlt-arrow">${(ARROWS[kind] as Record<string, string>)[f.dir]}</span>` : '';
    const title =
      f.dir === 'equal'
        ? `The same as ${res.who || 'the other'}`
        : `${f.text} s ${f.dir === 'fast' ? 'faster' : 'slower'} than ${res.who || 'the other'}`;
    const look = outlined ? `background:transparent;color:${col};border-color:${col}` : `background:${col};color:${onColor(col)}`;
    const line = outlineOf(opt),
      custom = opt && opt.badgeOutline !== undefined && opt.badgeOutline !== ''; // (the line of the outlined look is in the style sheet; a chosen thickness is put in the style)
    const edge =
      custom || !outlined
        ? line > 0
          ? [
              `border:${line / 100}em solid ${outlined ? col : onColor(col)}`,
              'box-sizing:border-box',
              ...(outlined ? [] : ['box-shadow:none'])
            ]
          : outlined
            ? ['border:0', 'box-shadow:none']
            : []
        : [];
    return `<span class="dlt-badge dlt-${f.dir}${outlined ? ' dlt-outlined' : ''}" style="${[look, ...edge, ...size].join(';')}" title="${esc(title)}">${arrow}${(SIGN as Record<string, string>)[f.dir]}${f.text}</span>`;
  }
  // how many figures wide a piece of the widget is (a name in small letters beside a record counts for half)
  const figuresOf = (h: string) => {
    const all = h.replace(/<small[^>]*>[\s\S]*?<\/small>/g, m => '.'.repeat(Math.ceil(m.replace(/<[^>]*>/g, '').length * 0.55)));
    return Math.max(
      1,
      all
        .replace(/<[^>]*>/g, '')
        .replace(/&[a-z0-9#]+;/gi, '.')
        .trim().length
    );
  };
  // the widget: the ordinary widget's content on the left, the badge on the right (or the content on top and the badge below it)
  // from: whose value the left side shows when it is not the lane's own (a tooltip)
  const wrap = (baseHtml: string, res: SF.DeltaResult | null | undefined, opt: SF.DeltaOptions | null | undefined, from?: string) =>
    `<span class="dlt${layoutOf(opt) === 'column' ? ' dlt-col' : ''}" style="--dv:${figuresOf(baseHtml)};--db:${figuresOf(badge(res, opt))}"><span class="dlt-val"${from ? ` title="${esc('Shows ' + from)}"` : ''}>${baseHtml}</span>${badge(res, opt)}</span>`;

  // ---- the arrow and the number fit the badge (1.18.1) ----
  // The text of the badge (the arrow and the difference, "▲ −0.045" or "▼ +1:02.345") is made smaller, just enough to stay inside the badge, so nothing sticks out of the green or red
  // block however the widget is resized: a narrow widget with the badge below the value, a long difference, a short widget with big text. A badge that already fits is left as it is.
  // Works in the browser only: it measures the page. measure(badge) -> { boxW, boxH, w, h, em } can be replaced, to test: the room in the badge, the room its text needs (both with
  // the padding), and the size of its text in em of the widget.
  const FIT_MIN = 0.2; // (never smaller than a fifth: a widget this small has no room for a badge)
  // by how much the text has to shrink: 1 when it fits, else the share (in hundredths, rounded down) that makes it fit
  function fitFactor(m: SF.DeltaMeasure | null | undefined) {
    if (!m || !(m.boxW > 0) || !(m.boxH > 0) || !(m.w > 0) || !(m.h > 0)) return 1; // (not on the screen yet: nothing to measure)
    if (m.w <= m.boxW + 0.5 && m.h <= m.boxH + 0.5) return 1;
    return Math.max(FIT_MIN, Math.floor(Math.min(m.boxW / m.w, m.boxH / m.h) * 100) / 100);
  }
  const measureBadge = (b: HTMLElement) => {
    const r = document.createRange();
    r.selectNodeContents(b);
    const t = r.getBoundingClientRect(),
      // (2.10.3) the text's width on the screen, in the badge's own pixels: a race screen drawn smaller (the preview beside the race controls is scaled down) gives a
      // smaller width on the screen than the badge's clientWidth, and a long difference ("+1:09.970") was taken to fit while it ran out of the badge on both sides
      br = typeof b.getBoundingClientRect === 'function' ? b.getBoundingClientRect() : null,
      sx = br && b.offsetWidth > 0 && br.width > 0 ? br.width / b.offsetWidth : 1,
      cs = getComputedStyle(b),
      px = (k: 'paddingLeft' | 'paddingRight' | 'paddingTop' | 'paddingBottom' | 'fontSize') => parseFloat(cs[k]) || 0,
      pcs = b.parentNode ? getComputedStyle(b.parentNode as Element) : null,
      up = pcs ? parseFloat(pcs.fontSize) || 0 : 0;
    // row: true when the badge sits in a row of the widget (the value and the badge side by side): there it is exactly as wide as its text, and only its height is the room it has; false in a
    // column (the value on top, the badge below): there the badge is as wide as the widget and as high as its text; undefined when that is not known (1.60.4, see fitBadge)
    const flex = !!pcs && /flex/.test(pcs.display || '') && cs.flexGrow === '0',
      dir = flex ? String(pcs.flexDirection || '') : '';
    return {
      boxW: b.clientWidth,
      boxH: b.clientHeight,
      w: t.width / sx + px('paddingLeft') + px('paddingRight'),
      h: px('fontSize') * 1.1 + px('paddingTop') + px('paddingBottom'),
      em: up > 0 ? px('fontSize') / up : 0,
      row: /^row/.test(dir) ? true : /^column/.test(dir) ? false : undefined
    };
  };
  // 1.60.3: a Delta Timer on the race screen is drawn again at every update (the difference changes all the time) and every time the badge was measured, which makes the page lay itself out
  // again: about 1 to 1.5 ms for each Delta Timer on a Raspberry Pi, a third of the whole update. A badge that fitted with room to spare (SLACK of the room it has) is not measured again as long as
  // its text has the same shape (the same signs and the same number of figures: the figures of a widget are as wide as each other) and its widget has not changed size; every RECHECK
  // updates it is measured anyway. The widget's own ResizeObserver (canvas.js) calls fit(), which forgets what was fitted.
  // 1.60.4: in a row (the standard, value and badge side by side) the badge is as wide as its text, so the width is no room at all, and its height does not depend on the figures: a badge that
  // fitted there fits the next time with the same shape (1.60.3 asked for spare width in a row too, which is never there: the Pi log still showed 2.3 ms of fitting for two Lap Time Deltas,
  // and the test setup measured the badge at every update, 15.7 times a second). In a column (the value on top) the badge is as wide as the widget and as high as its text, so a tenth of spare
  // width is asked for. A measure that does not say which (an older stand-in) must have a tenth to spare both ways, as in 1.60.3.
  const SLACK = 0.1,
    RECHECK = 30;
  const roomyOf = (m: SF.DeltaMeasure) =>
    m.row === true ? true : m.row === false ? m.w <= m.boxW * (1 - SLACK) : m.w <= m.boxW * (1 - SLACK) && m.h <= m.boxH * (1 - SLACK);
  const shapeOf = (b: HTMLElement) =>
    `${String(b.textContent).replace(/[0-9]/g, '0')}|${b.className}|${b.getAttribute ? b.getAttribute('style') || '' : ''}`;
  // 1.60.7: a badge that had to be made smaller was measured at every look (1.60.3 to 1.60.6 only left alone a badge that fitted with room to spare, and the Pi report of 1.60.5 showed a
  // Lap Time Delta that is almost twice too wide for its widget: 129 looks in 10 seconds, 129 measures). What it comes out at depends on the shape of its text (the signs, the number of
  // figures, the class and the style: the figures are as wide as each other, the badge is set in tabular figures) and on the size of its widget (a resize makes fit() forget everything), so
  // the size that was found is kept with the shape and put on the next badge of that shape without measuring, until the RECHECK-th look or until the shape changes. A badge that did not
  // fit in the end (three tries were not enough) is not kept: it is measured again. One that is at the smallest size (a fifth) is kept:
  // measuring it again cannot make it smaller. A badge that fitted without room to spare and without shrinking ('tight') is still measured every time.
  // the badge's own size from the markup (the size setting) is kept in data-fit and put back before every fit, so a widget that gets bigger again gets its full text back
  // memo, i: where the last fit of this badge was kept (fitQuick), or nothing: measure
  // note (1.60.5, given by the Performance report while somebody looks; changes nothing): called with what happened to this badge: { why, how, steps, m, key, prev }. why: 'skip' (left alone), 'first'
  // (nothing known about it yet), 'shape' (its text changed shape), 'recheck' (the regular check), 'again' (it did not fit with room to spare the last time); when it was measured, how: 'roomy',
  // 'shrunk' (made smaller, in steps steps), 'tight' (it fitted, without room to spare) or 'unknown' (not on the screen), m: the first measure. A badge that is left alone says how: 'kept' (1.60.7)
  // when it was given the smaller size that was found before.
  function fitBadge(
    b: HTMLElement,
    measure: ((b: HTMLElement) => SF.DeltaMeasure) | null | undefined,
    memo?: (SF.DeltaFitMemo | null)[] | null,
    i?: number,
    note?: (what: object) => void
  ) {
    if (!b || !b.style || !b.dataset) return;
    const key = memo ? shapeOf(b) : null,
      was = memo ? memo[i as number] : null;
    if (was && was.key === key && ++was.n < RECHECK) {
      // (the same shape: with room to spare it fits as it is, one that was made smaller gets the size that was found)
      if (was.size) {
        if (b.dataset.fit === undefined) b.dataset.fit = b.style.getPropertyValue('font-size');
        b.style.setProperty('font-size', was.size, 'important');
      }
      if (note) tell(note, was.size ? { why: 'skip', how: 'kept' } : { why: 'skip' });
      return;
    }
    if (b.dataset.fit === undefined) b.dataset.fit = b.style.getPropertyValue('font-size');
    if (b.dataset.fit) b.style.setProperty('font-size', b.dataset.fit);
    else b.style.removeProperty('font-size');
    let all = 1,
      roomy = false,
      steps = 0,
      first = null,
      fitted = false;
    for (let k = 0; k < 3 && all > FIT_MIN; k++) {
      // (more than once: the size of the badge itself follows its text a little)
      const m = (measure || measureBadge)(b),
        f = fitFactor(m);
      if (k === 0) first = m;
      if (f >= 1 || !(m.em > 0)) {
        roomy = f >= 1 && k === 0 && roomyOf(m);
        fitted = f >= 1 && m.em > 0;
        break;
      } // (fitted: seen to fit, with a text size that was really measured)
      all *= f;
      steps++;
      b.style.setProperty('font-size', `${(m.em * f).toFixed(4)}em`, 'important');
    }
    if (memo)
      memo[i as number] = roomy
        ? { key, n: 0 }
        : (fitted || all <= FIT_MIN) && all < 1
          ? { key, n: 0, size: b.style.getPropertyValue('font-size') }
          : null; // (1.60.7: the size a shrunk badge came out at is kept too)
    if (note)
      tell(note, {
        why: !memo ? 'first' : was === undefined ? 'first' : was === null ? 'again' : was.key === key ? 'recheck' : 'shape',
        how: !(first && first.boxW > 0 && first.boxH > 0 && first.w > 0 && first.h > 0)
          ? 'unknown'
          : roomy
            ? 'roomy'
            : all < 1
              ? 'shrunk'
              : 'tight',
        steps,
        m: first,
        key,
        prev: was ? was.key : null
      });
  }
  // (a report that fails must not stop a badge from being fitted)
  const tell = (note: (what: object) => void, what: object) => {
    try {
      note(what);
    } catch (x) {
      /* the report is not important enough */
    }
  };
  // every badge in root (a value box, a canvas, a leaderboard)
  function fit(root: SF.DeltaRoot | null | undefined, measure?: ((b: HTMLElement) => SF.DeltaMeasure) | null) {
    if (!root || !root.querySelectorAll) return;
    root._dfit = null; // (measured now: what was kept about an earlier fit may be out of date, the widget or the window changed size)
    Array.from(root.querySelectorAll('.dlt-badge')).forEach(b => fitBadge(b, measure));
  }
  // the badge of a widget on the race screen: as fit(), but a badge with room to spare is only measured now and then (see above)
  function fitQuick(
    root: SF.DeltaRoot | null | undefined,
    measure: ((b: HTMLElement) => SF.DeltaMeasure) | null | undefined,
    note: ((what: object) => void) | null | undefined
  ) {
    if (!root || !root.querySelectorAll) return;
    const memo = root._dfit || (root._dfit = []);
    Array.from(root.querySelectorAll('.dlt-badge')).forEach((b, i) =>
      fitBadge(b, measure, memo, i, typeof note === 'function' ? note : undefined)
    );
  }

  // ---- the settings of a widget in the layout editor ----
  // show(opt): the setting only appears when it is of use; rerender: changing it redraws the settings
  function options() {
    const out = [];
    out.push({
      key: 'direction',
      label: 'Value and badge',
      type: 'select',
      default: 'row',
      rerender: true,
      choices: [
        ['row', 'Left and right: the value on the left, the badge on the right'],
        ['column', 'Top and bottom: the value on top, the badge below']
      ],
      hintOf: (v: string) =>
        v === 'column'
          ? 'The value and the badge share the height of the widget, so give it room: make the widget taller, or the text smaller. The badge is as wide as the widget; "Size of the badge" makes it narrower. The arrow and the number shrink when the badge is too small for them.'
          : 'The badge fills the height of the widget, beside the value. The arrow and the number shrink when the badge is too small for them.'
    });
    out.push({
      key: 'decimals',
      label: 'Decimals of the difference',
      type: 'select',
      default: '3',
      choices: [
        ['3', '3 (0.456)'],
        ['2', '2 (0.46)'],
        ['1', '1 (0.5)']
      ]
    });
    out.push({
      key: 'style',
      label: 'Look of the badge',
      type: 'select',
      default: 'filled',
      rerender: true,
      choices: [
        ['filled', 'Filled (a solid block)'],
        ['outlined', 'Outlined (only the outline and the text)']
      ],
      hintOf: (v: string) =>
        v === 'outlined'
          ? 'Only the outline and the text have the colour, the inside is empty.'
          : 'The whole block has the colour; the text turns black or white to be readable on it.'
    });
    out.push({
      key: 'badgeScale',
      label: 'Size of the badge',
      type: 'range',
      default: 100,
      min: 30,
      max: 200,
      step: 5,
      unit: '%',
      hint: '100% is the standard: the badge fills the height of the widget (its width when the badge is below the value). A smaller or larger badge scales its text, outline and padding with it.'
    });
    out.push({
      key: 'badgeOutline',
      label: 'Outline thickness',
      type: 'range',
      default: 0,
      defaultOf: outlineDefault,
      min: 0,
      max: 40,
      step: 1,
      unit: '%',
      hint: 'The line around the badge, as a share of its text size. The outlined look has a line as standard; on the filled look the line has the colour of the text.'
    });
    out.push({ key: 'badgeBold', label: 'Badge text in bold', type: 'checkbox', default: true });
    out.push({ key: 'badgeItalic', label: 'Badge text in italic', type: 'checkbox', default: false });
    out.push({
      key: 'arrow',
      label: 'Arrow in the badge',
      type: 'select',
      default: 'up',
      choices: [
        ['up', '▲ faster, ▼ slower'],
        ['down', '▼ faster, ▲ slower'],
        ['none', 'No arrow']
      ]
    });
    out.push({ key: 'fasterColor', label: 'Colour when faster', type: 'color', default: DEFAULTS.fasterColor });
    out.push({ key: 'slowerColor', label: 'Colour when slower', type: 'color', default: DEFAULTS.slowerColor });
    out.push({ key: 'equalColor', label: 'Colour when equal', type: 'color', default: DEFAULTS.equalColor });
    return out;
  }

  const api = {
    DEFAULTS,
    WHY,
    format,
    badge,
    wrap,
    options,
    onColor,
    colorOf,
    decimalsOf,
    arrowOf,
    styleOf,
    layoutOf,
    scaleOf,
    outlineOf,
    boldOf,
    italicOf,
    sizeStyle,
    fitFactor,
    fit,
    fitQuick,
    measureBadge,
    roomyOf,
    SLACK,
    RECHECK,
    ARROWS
  };
  root.Delta = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var Delta: typeof DeltaLib;
