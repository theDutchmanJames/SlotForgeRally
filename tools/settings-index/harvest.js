// Runs inside the main window of the app (for instance through the remote debugging port): opens every App Settings page and returns the words
// of its sections, settings and buttons as JSON, for generate.cts. It only reads: nothing is changed or saved.
document.querySelector('dialog[open]')?.close();
const w = ms => new Promise(r => setTimeout(r, ms));
// (every page of App Settings but Help; Timing Hardware page by page)
const pages = SETTINGS_TABS.map(t => t[0])
  .filter(p => p !== 'help')
  .flatMap(p => (p === 'hardware' ? HARDWARE.map(hwSub => [p, { hwSub }]) : [[p, {}]]));
const clean = t =>
  String(t || '')
    .replace(/\s+/g, ' ')
    .replace(/[:…]+$/, '')
    .trim();
// the words of an element itself: its own text, or its first part when it has none (a count or a line of help beside the name is not its name)
const first = el => {
  const mine = clean([...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join(' '));
  if (mine) return mine;
  const kid = [...el.children].find(x => !x.matches('svg,i,input,select,textarea,.hint,small') && clean(x.textContent));
  return kid ? first(kid) : '';
};
// (what is a value and not a setting: a choice of a row of choices, a card of a device or a theme, a state, an example)
const VALUE = '.seg,.ss-seg,[role=radiogroup],[role=tablist],nav,.trlist,.trdep,.trent,.netlist,.tr-row,[data-settings-group=create] details,option';
const out = [];
const seen = new Set();
for (const t of GeneralPage.TOPICS) out.push({ text: t[1], kind: 'section', sub: GENERAL_TOPIC_PAGE[t[0]] });
for (const [page, extra] of pages) {
  state.tab = 'settings';
  state.settingsSub = page;
  if (extra.hwSub) state.hwSub = extra.hwSub;
  await render();
  await w(1500);
  const box = document.getElementById('settingsbox');
  
  // (the topics of the old General page are all on each of its pages, the others out of sight: a setting belongs to the page of its topic)
  const add = (text, kind, el) => {
    const topic = el?.closest('[data-gtopic]')?.dataset.gtopic,
      sub = GENERAL_TOPIC_PAGE[topic] || page;
    text = clean(text);
    if (!text || text.length < 3 || text.length > 90 || seen.has(text)) return;
    seen.add(text);
    out.push({ text, kind, sub, ...extra });
  };
  box.querySelectorAll('h2, h3, h4, legend, details > summary').forEach(e => {
    if (!e.closest(VALUE)) add(first(e).replace(/^[^A-Za-z0-9]+/, ''), 'section', e);
  });
  // (a row of a settings sheet has its name in front of the control)
  box.querySelectorAll('.ss-row > .ss-t').forEach(t => add(first(t), 'setting', t));
  box.querySelectorAll('label').forEach(l => {
    if (!l.closest(VALUE) && !l.querySelector('input[type=radio]')) add(first(l), 'setting', l);
  });
  box.querySelectorAll('button').forEach(b => {
    if (b.querySelector('b,strong,small') || b.closest(VALUE) || b.disabled) return; // (a section of the page: its title is collected above)
    const t = first(b).replace(/^[^A-Za-z0-9]+/, '');
    if (t.length > 6 && !/^(Open all|Close all|Cancel|Save|Done|OK|Previous|Next|Connect|Disconnect.*|Save log|Copy log|Clear)$/.test(t)) add(t, 'action', b);
  });
}
return JSON.stringify(out);
