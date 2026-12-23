// The pages to print that are not results: the QR code of the network address, and the racing rules of the club. The results of a rally have their own pages
// (results/resultsreport.ts). Pure (it only returns HTML), so it can be tested without a screen; the app turns the HTML into a PDF.
const ReportLib = (function (root: any) {
  // any: the page's window or Node's globalThis: its modules are read by name
  const RT = typeof module !== 'undefined' ? require!('./richtext.js') : root.RichText;
  const esc = (s: string | number | null | undefined) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]
    );
  // ---- the style sheet: SlotForge on paper. --a the accent; Monochrome sets it to black ----
  function css(mono?: boolean) {
    return `/*SF-PDF-FONTS*/
      @page { size: A4; margin: 10mm 11mm; }
      * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      body { margin: 0; color: #15181d; font: 8.6pt/1.35 "Segoe UI", Arial, Helvetica, sans-serif; --a: #e5484d; --line: #d9dde3; --soft: #f5f6f8; --mut: #6b7280; }
      ${
        mono
          ? `body { --a: #15181d; --soft: #fff; }
      .rp-check { opacity: .55; } .rp-mark svg * { fill: #15181d !important; }`
          : ''
      }
      h1, h2, .rp-k, .rp-date b { margin: 0; }
      h1 { font: italic 700 25pt/1 "SF Barlow", "Barlow Condensed", "Bahnschrift SemiCondensed", "Arial Narrow", sans-serif; text-transform: uppercase; letter-spacing: -.2pt; }
      h2 { font: 700 7pt/1.2 "Segoe UI", Arial, sans-serif; letter-spacing: 1.4pt; text-transform: uppercase; color: var(--mut); margin: 0 0 5pt; }
      .rp-k { display: block; font: 700 6.8pt/1.2 "Segoe UI", Arial, sans-serif; letter-spacing: 1.6pt; text-transform: uppercase; color: var(--a); margin-bottom: 3pt; }
      .rp-meta { margin: 4pt 0 0; color: #3d434c; font-size: 8.6pt; }
      /* the head of a page */
      .rp-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 14pt; padding: 0 0 7pt; border-top: 3pt solid var(--a); padding-top: 8pt; }
      .rp-hr { display: flex; align-items: center; gap: 10pt; }
      .rp-date { display: grid; place-items: center; width: 40pt; height: 40pt; border: 1pt solid var(--line); border-radius: 6pt; background: var(--soft); line-height: 1; }
      .rp-date b { font: italic 700 18pt/1 "SF Barlow", "Barlow Condensed", "Arial Narrow", sans-serif; } .rp-date small { font-size: 6.5pt; letter-spacing: .8pt; text-transform: uppercase; color: var(--mut); }
      .rp-mark svg { display: block; height: 11pt; width: auto; }
      .rp-head .rp-mark svg { height: 14pt; }
      .rp-check { height: 5pt; margin: 0 0 9pt; background: repeating-conic-gradient(#15181d 0 25%, #fff 0 50%) 0 0 / 5pt 5pt; opacity: .85; }
      .rp-foot { display: flex; justify-content: space-between; align-items: center; margin-top: 10pt; padding-top: 5pt; border-top: .8pt solid var(--line); font-size: 7pt; color: var(--mut); }
      thead { display: table-header-group; } tr { page-break-inside: avoid; }`;
  }
  function printDoc({ title, mono, body, extra = '' }: { title: string; mono?: boolean; body: string; extra?: string }) {
    return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><style>
      ${css(mono)}
      ${extra}
    </style></head><body class="${mono ? 'pdf-mono' : 'pdf-colour'}">${body}</body></html>`;
  }
  const mark = '<span class="rp-mark"><!--SF-PDF-WORDMARK--></span>';
  /** the head of a page: a small line above, the title, a line below it, and the date of today at the right (dated: false leaves it out) */
  function head({
    kicker,
    title,
    sub,
    right,
    dated = true
  }: {
    kicker: string;
    title: string;
    sub: string;
    right?: string;
    dated?: boolean;
  }) {
    const d = new Date();
    return `<header class="rp-head"><div class="rp-ht"><span class="rp-k">${esc(kicker)}</span><h1>${esc(title)}</h1><p class="rp-meta">${sub}</p></div><div class="rp-hr">${right || ''}${dated ? `<span class="rp-date"><b>${d.getDate()}</b><small>${esc(d.toLocaleString('en-GB', { month: 'short' }))} ${d.getFullYear()}</small></span>` : ''}</div></header><div class="rp-check" aria-hidden="true"></div>`;
  }

  // A page to print: the QR code of a network address, big enough to scan from a print on the wall
  function qrHtml({ title, url, svg, mono }: { title: string; url: string; svg: string; mono?: boolean }) {
    // (2.4.0) the page to pin on the wall: the head of the prints, the code large in a card with a checkered edge, the address, three steps
    const steps = ['Open the camera of your phone', 'Point it at the code', 'Follow the rally live'];
    return printDoc({
      title,
      mono,
      extra: `.qr-card { margin: 12mm auto 0; width: 158mm; padding: 6mm; border: 1pt solid var(--line); border-radius: 8pt; background: #fff; box-shadow: 0 0 0 3pt #fff, 0 0 0 5pt #15181d; }
      .qr { width: 146mm; height: 146mm; margin: 0 auto; } .qr svg { width: 100%; height: 100%; display: block; }
      .url { margin: 8mm 0 0; text-align: center; font: 700 17pt "SF Mono", "Roboto Mono", Consolas, monospace; word-break: break-all; }
      .qr-steps { display: grid; grid-template-columns: repeat(3, 1fr); gap: 5mm; margin: 9mm 0 0; }
      .qr-steps div { display: flex; align-items: center; gap: 3mm; padding: 3mm 4mm; border: .8pt solid var(--line); border-left: 2.4pt solid var(--a); font-size: 10pt; font-weight: 600; }
      .qr-steps b { font: italic 700 20pt/1 "SF Barlow", "Barlow Condensed", "Arial Narrow", sans-serif; color: var(--a); }
      .small { margin: 6mm 0 0; text-align: center; font-size: 9pt; color: var(--mut); }`,
      body: `<main>${head({ kicker: 'Live rally', title, sub: 'Scan this code with your phone camera to follow the rally live.', right: mark })}
      <div class="qr-card"><div class="qr">${svg}</div></div><p class="url">${esc(url)}</p>
      <div class="qr-steps">${steps.map((t, i) => `<div><b>${i + 1}</b>${esc(t)}</div>`).join('')}</div>
      <p class="small">Your phone must be on the same wifi network as the timing computer.</p>
      <footer class="rp-foot"><span>Made with SlotForge Rally</span><span></span></footer></main>`
    });
  }

  // The credit under the racing rules on the screen (Racing Rules tab). It is not on the printed page: that is the club's own page.
  const CREDIT = [
    'This App has been made by theDutchmanJames, Codex & Claude.',
    'Special thanks to Bjorn and Joanne and the members of:',
    '@SlotForum.com: Kevan, Roguejackal, Jivko, Dangermouse, beardy56, DeanJ, pfuetze,',
    'Slotranger, Angelsoft, Gripping Pneus, Steve-E-D, martincheman and many more!'
  ];
  // The racing rules as a page to hand out: the club's own formatting and a clear title (no credit on it)
  function rulesHtml({ title, html, mono }: { title: string; html: string; mono?: boolean }) {
    // (2.4.0) the club's own page: the head of the prints without the wordmark, the club's formatting in the look of the app (no app credit on it)
    const body = `<main class="rl">${head({ kicker: 'Racing rules', title, sub: '' })}<div class="body">${RT.clean(html)}</div><footer class="rp-foot"><span>${esc(title)}</span><span></span></footer></main>`;
    const extra = `body { font-size: 10.5pt; line-height: 1.55; } .rl .rp-meta:empty { display: none; }
      .body { margin-top: 2mm; } .body h1, .body h2, .body h3 { margin: 1.1em 0 .35em; page-break-after: avoid; font-family: "SF Barlow", "Barlow Condensed", "Arial Narrow", sans-serif; font-style: italic; font-weight: 700; text-transform: uppercase; letter-spacing: 0; color: #15181d; }
      .body h1 { font-size: 18pt; } .body h2 { font-size: 14pt; padding-left: 7pt; border-left: 3pt solid var(--a); } .body h3 { font-size: 11.5pt; }
      .body ul, .body ol { padding-left: 1.4em; } .body li { margin: .15em 0; } .body li::marker { color: var(--a); font-weight: 700; } .body li, .body p { page-break-inside: avoid; }
      .body blockquote { margin: .7em 0; padding: .4em .9em; border-left: 3pt solid var(--a); background: var(--soft); color: #333; } .body hr { border: 0; border-top: 1pt solid var(--line); margin: 1.2em 0; }
      .body table { border-collapse: collapse; width: 100%; font-size: 9.5pt; } .body th { text-align: left; font: 700 7pt "Segoe UI", Arial, sans-serif; letter-spacing: 1pt; text-transform: uppercase; color: var(--mut); border-bottom: 1pt solid #15181d; padding: 3pt 5pt; } .body td { border-bottom: .6pt solid var(--line); padding: 3pt 5pt; }`;
    return printDoc({ title, mono, extra: '@page { size: A4; margin: 14mm 16mm; }' + extra, body });
  }

  const api = { qrHtml, rulesHtml, CREDIT, printDoc, head, mark };
  root.Report = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var Report: typeof ReportLib;
