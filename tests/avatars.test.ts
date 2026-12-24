// The helmets of the app (renderer/avatars), for a driver without a picture, and the settings of the Avatar widget.
const STANDARD = Array.from({ length: 8 }, (_, i) => `avatars/Lane${i + 1}.png`);
const W = require('../renderer/widgets.js');
let fails = 0;
const ok = (name: string, cond: boolean) => { console.log((cond ? 'ok   ' : 'FAIL ') + name); if (!cond) fails++; };

{ const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..');
  const head = (f: string) => { const b = fs.readFileSync(path.join(root, 'renderer', f)); return { sig: b.subarray(0, 8).toString('hex'), w: b.readUInt32BE(16), h: b.readUInt32BE(20), depth: b[24], type: b[25], size: b.length }; };
  ok('every helmet is a PNG file that is there: 768 x 768 pixels with a transparent background (colour type 6, an alpha channel), as made', STANDARD.every((f: string) => { const h = head(f); return h.sig === '89504e470d0a1a0a' && h.w === 768 && h.h === 768 && h.depth === 8 && h.type === 6 && h.size > 100000; }));
  ok('...and they are in the installer (the whole renderer folder is)', require('../package.json').build.files.includes('renderer/**')); }

// the widget
const d = W.def('avatar');
ok('the Avatar widget has a choice of avatars, a Mirror tick box and the position and zoom', d.options.map((o: SF.WidgetOptionSpec) => o.key).join() === 'imageSet,avatarMirror,frame' && d.options[0].kind === 'avatars' && d.options[0].type === 'imageset' && d.options[1].type === 'checkbox' && d.options[1].default === false);
ok('a picture set of avatars is filled in by resolveOpt; any other kind of set is not', W.resolveOpt({ type: 'avatar', opt: { imageSet: 'a' } }, [{ id: 'a', kind: 'avatars', images: { 2: 'p' } }]).laneAvatars[2] === 'p' && W.resolveOpt({ type: 'avatar', opt: { imageSet: 'a' } }, [{ id: 'a', kind: 'fuel', images: ['p'] }]).laneAvatars === undefined);
ok('avatarHtml: the frame, the zoom and the mirror, and a picture address cannot break out of the page', (() => { const h = W.avatarHtml('a"b<c', { avatarMirror: true, frame: { zoom: 2, x: 0, y: 0 } }); return h.startsWith('<span class="avframe"><img class="avimg"') && h.includes('src="a&quot;b&lt;c"') && h.includes('scale(2) scaleX(-1)'); })());

console.log(fails ? `\n${fails} AVATAR TESTS FAILED` : '\navatars: all PASSED');
process.exit(fails ? 1 : 0);
