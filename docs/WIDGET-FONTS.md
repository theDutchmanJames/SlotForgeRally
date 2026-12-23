# Widget fonts

**Layout Editor → Widget appearance → Fonts** sets the letters of a whole layout; the settings of a widget have their own. The title, the main value and the
supporting text each have a family and a weight. Resetting one gives it that of the layout again.

## What comes with the app

| Choice | Weights |
| --- | --- |
| Inter | 100 to 900 |
| High Visibility: Inter Black | 900 |
| Barlow Condensed | 400, 700, 900 |
| Roboto Mono | 100 to 700 |
| Titillium Web | 400, 600, 700, 900 |
| Courier Prime | 400, 700 |
| Chakra Petch | 500, 600, 700 |
| Original / theme | What the widget had by itself |

Russo One is there for the marks of the app itself. The files and their licences (SIL Open Font License) are in `renderer/fonts/`; `sources.json` there has where each came from and
its fingerprint. No font is ever fetched while the app runs.

The fonts of the computer can be chosen too, after you ask for the list. Only the name is stored, never the file: on a computer without that font the widget
shows Inter, and keeps your choice.

## How it works

- `renderer/widgetfonts.ts` checks what is stored and gives a widget its letters: those of the layout, then its own. The live windows and the phones use the same.
- After a font has loaded, a widget is fitted into its box again.
- The digits of a clock with segments are drawn, and keep their design.
- Numbers get digits of one width where the font has them.

Tests: `tests/widgetfonts.test.ts`, with the fingerprint and the licence of every file.
