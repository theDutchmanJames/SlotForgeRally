// The rules in words, for people who race (SlotForge Rally): the sheet to print, the text for the club handbook, and the window that asks which rules.
// The texts are the engine's (RulebookWords.plain); this only sets them. The words are HTML that RichText.clean lets through unchanged.
const RuleSheetLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const K: typeof SetupKitLib = node ? require!('./setupkit.js') : root.SetupKit;
  const W: typeof RulebookWordsLib = node ? require!('./rulebookwords.js') : root.RulebookWords;
  const Rec: typeof RallyRecordsLib = node ? require!('../rallyrecords.js') : root.RallyRecords;
  const { esc } = K;
  type Words = readonly (readonly [string, string])[];
  /** rules that can be put on paper: of the rally of now, or a rulebook */
  type Row = Record<string, any>; // any: a record of the database
  interface Sheet {
    id: string;
    name: string;
    note: string;
    words: Words;
  }

  /** the texts as HTML: a heading and a paragraph per group */
  const wordsHtml = (words: Words) => words.map(([h, t]) => `<h3>${esc(h)}</h3><p>${esc(t)}</p>`).join('');
  /** for the handbook: with the name of the rules above it */
  const handbook = (s: Pick<Sheet, 'name' | 'words'>) => `<h2>${esc(s.name)}</h2>${wordsHtml(s.words)}`;
  const fileName = (name: string) => `${name} rules`.replace(/[\\/:*?"<>|\s]+/g, ' ') + '.pdf';
  /** prints the sheet to a PDF */
  const print = (s: Pick<Sheet, 'name' | 'words'>) =>
    root.api.exportPdf(Report.rulesHtml({ mono: state.settings.pdfMode === 'mono', title: s.name, html: wordsHtml(s.words) }), fileName(s.name)) as Promise<{ saved?: boolean; path?: string }>; // prettier-ignore

  /** the rules to choose from: the rally that is open or the next one that is planned, then the rulebooks */
  function sheets(next: SF.LiveNext | null, books: readonly Row[]): Sheet[] {
    const of = (b: Row): Sheet => ({ id: 'book:' + b.id, name: String(b.name), note: 'Rulebook', words: W.plain(Rec.rulebookOf(b)) });
    return [
      ...(next?.words ? [{ id: 'rally', name: next.name, note: 'This rally, with its own rules', words: next.words }] : []),
      ...[Rec.DEFAULT_RECORD() as Row, ...books.filter(b => !Rec.isDefault(b))].map(of)
    ];
  }
  /** asks which rules, and whether they go to paper or into the handbook */
  async function choose(): Promise<{ how: 'insert' | 'print'; sheet: Sheet } | null> {
    const quiet = async <T>(f: () => Promise<T>, none: T) => f().catch(() => none);
    const [next, books] = await Promise.all([
        quiet(async () => (await root.api.screenNext()).rally as SF.LiveNext | null, null),
        quiet(async () => (await root.api.list('rulebooks')) as Row[], [])
      ]),
      all = sheets(next, books);
    let now = all[0];
    return K.win<{ how: 'insert' | 'print'; sheet: Sheet }>({
      label: 'A rulebook in words',
      cls: 'ru-mid',
      draw: () =>
        K.frame({
          eyebrow: 'Racing Rules',
          title: 'A rulebook in words',
          body: `<div class="ru-wb" data-scroll><div class="ss-sheet">${K.row('Which rules', 'The text is written from the settings. In the handbook it is text like any other: insert it again after the rules change.', K.pick('sheet', all.map((s): [string, string] => [s.id, s.id === 'rally' ? `${s.name} (this rally)` : s.name]), now.id, 'Which rules'))}</div><div class="ru-words">${wordsHtml(now.words).replaceAll('h3>', 'h4>')}</div></div>`, // prettier-ignore
          foot: `${K.btn('close', 'Cancel', { cls: '' })}${K.btn('print', 'Print the rule sheet', { cls: '' })}${K.btn('insert', 'Insert in the handbook', { cls: 'primary' })}`
        }),
      hands: w => ({
        set: (_name, id) => {
          now = all.find(s => s.id === id) || now;
          w.draw();
        },
        act: name => (name === 'insert' || name === 'print' ? w.close({ how: name, sheet: now }) : undefined)
      })
    });
  }

  const api = { wordsHtml, handbook, fileName, print, sheets, choose };
  root.RuleSheet = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RuleSheet: typeof RuleSheetLib;
