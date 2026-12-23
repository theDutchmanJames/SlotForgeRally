// The standard layout that a lap-race app made when it was copied to edit: 80 widgets, a part of which is not in Rally. The editor
// must still open, change and save one, and lose none of its widgets (screens.test.ts, tools/old-database.cts).
module.exports = (Widgets: { newWidget(type: string, lane?: number | null, x?: number, y?: number): SF.Widget }) => {
  const widgets: SF.Widget[] = [];
  const add = (type: string, x: number, y: number, w: number, h: number, lane?: number) =>
    widgets[widgets.push(Object.assign(Widgets.newWidget(type, lane, x, y), { w, h })) - 1];
  add('clock', 10, 10, 200, 60);
  add('info', 220, 10, 330, 60);
  add('flag', 560, 10, 200, 60);
  add('lights', 770, 10, 220, 60);
  const COLS: [string, number, number, string][] = [
    ['position', 30, 60, 'Pos'],
    ['name', 95, 255, 'Driver'],
    ['lap', 355, 95, 'Lap'],
    ['laptime', 455, 135, 'Lap time'],
    ['lastlap', 595, 135, 'Last lap'],
    ['bestlap', 735, 135, 'Best lap'],
    ['gap', 875, 115, 'Gap']
  ];
  for (const [, x, w, text] of COLS) Object.assign(add('textrace', x, 78, w, 22), { opt: { text }, textSize: '9', textColor: '#98a0ab' });
  for (let lane = 0; lane < 8; lane++) {
    const y = 104 + lane * 47;
    add('lanecolor', 10, y, 14, 43, lane).showTitle = false;
    for (const [type, x, w] of COLS) add(type, x, y, w, 43, lane).showTitle = false;
  }
  add('start', 10, 490, 150, 62);
  add('pause', 170, 490, 170, 62);
  add('stop', 350, 490, 120, 62);
  add('yellow', 480, 490, 170, 62);
  add('red', 660, 490, 150, 62);
  return { name: 'My layout', ratioW: 16, ratioH: 9, widgets, guides: { v: [], h: [] }, laneColors: [] };
};
