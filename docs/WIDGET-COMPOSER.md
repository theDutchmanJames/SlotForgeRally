# Widget Builder

**Customization → Widget Builder → New composed widget** makes a widget of your own from blocks. Older text and image widgets keep their simple editor.

## Making one

- **Start from** a Stage Card, a Time Card, a tile of On Stage Now, a Matrix row, a Podium step, a standard widget, or nothing.
- **Shows** says for whom it is: one car, or the whole rally. <!-- after-lap-engine: the choice itself still says "One driver / lane" and "The whole race"; write here what it says then -->
- **Blocks**: values, combined text, pictures, icons, bars, rings, gauges, standard widgets, rows, columns, grids, a free canvas, dividers and spacers. Buttons
  cannot be in a widget, and a leaderboard of your own cannot be inside another one.
- **Values** stand in folders with a search field. A value that is not there stays empty; it never becomes a zero.
- **Rules** hide a block, replace its text or icon, or give it emphasis. The first rule that is true wins; a rule asks for all or for any of its conditions.

The preview draws the sample rally with the same code as a live screen. It has cases such as missing data and long names, and you can type example values.
Nothing in it can touch the hardware or a rally.

## On a layout

A widget is copied into a layout, not linked to it: changing the one in the library does not change a layout by itself. On the layout it still has the shared background, border, accent, letters
and depth. Charts, picture sets and teams that a widget uses go along in an export.

## Limits

80 blocks, six levels, 12 rules per block and eight conditions per rule. No script, formula or CSS is ever run. What an imported widget has wrong is
put right before it is drawn.

## In the source

| File | What |
| --- | --- |
| `renderer/widgetcompose.ts` | The blocks, the values, the rules and the templates, and how they are drawn |
| `renderer/widgetfree.ts` | The free canvas |
| `renderer/widgetstudio.ts` | The editor with its preview |
| `renderer/widgetbuilder.ts`, `renderer/widgetworkshop.ts` | The library, and the layouts that use a widget |
| `renderer/rallyvalues.ts` | What each value is in a rally |

Tests: `npm run test:widget-composer`, and `npm run test:rally-editor:electron` in the real app.
