'use strict';
// 2.4.0: the Layout Editor was slow with a big layout and the sample race lagged. Opening a layout read the canvas height after every widget's
// lane label moved (a new layout of the page per widget); fitting a widget measured it after the last one's fit; and every frame of the sample race
// fitted every widget whose numbers moved. Now: the height is read once, all boxes are measured before any fit, a widget on a canvas is laid out on
// its own (contain), and a frame where only the numbers moved writes the new numbers into the widget as it stands, without a new fit.
const test = require('node:test'),
  assert = require('node:assert/strict');
const { code, has } = require('./source.cjs');

// a small stand-in for the page: elements, text, a template that reads simple markup, and a walker over elements and text
/** A node of the stand-in page: an element (1), a text (3) or a fragment (11), with what layouttry.js and the test read of it. */
interface EditorSpeedNode {
  nodeType: number;
  nodeName?: string;
  data?: string;
  ownerDocument?: unknown;
  childNodes: EditorSpeedNode[];
  attributes: { name: string; value: string }[];
  /** an element only */
  getAttribute?(this: EditorSpeedNode, n: string): string | null;
  /** an element only */
  setAttribute?(this: EditorSpeedNode, n: string, v: string): void;
}
function node(type: number, props: Partial<EditorSpeedNode>): EditorSpeedNode {
  return { nodeType: type, childNodes: [], attributes: [], ...props };
}
function parse(html: string, doc: unknown): EditorSpeedNode {
  const root = node(11, { ownerDocument: doc }),
    stack = [root];
  for (const m of html.matchAll(/<(\/?)(\w+)([^>]*)>|([^<]+)/g)) {
    const top = stack[stack.length - 1];
    if (m[4] !== undefined) top.childNodes.push(node(3, { nodeName: '#text', data: m[4] }));
    else if (m[1]) stack.pop();
    else {
      const attrs = [...m[3].matchAll(/(\w[\w-]*)="([^"]*)"/g)].map(a => ({ name: a[1], value: a[2] }));
      const el = node(1, {
        nodeName: m[2].toUpperCase(),
        attributes: attrs,
        getAttribute(this: EditorSpeedNode, n: string) {
          const a = this.attributes.find(x => x.name === n);
          return a ? a.value : null;
        },
        setAttribute(this: EditorSpeedNode, n: string, v: string) {
          const a = this.attributes.find(x => x.name === n);
          if (a) a.value = v;
          else this.attributes.push({ name: n, value: v });
        }
      });
      top.childNodes.push(el);
      stack.push(el);
    }
  }
  return root;
}
const doc = {
  createElement: () => ({
    set innerHTML(h: string) {
      (this as { content?: EditorSpeedNode }).content = parse(h, doc);
    }
  }),
  createTreeWalker(root: EditorSpeedNode) {
    const list: EditorSpeedNode[] = [];
    const walk = (n: EditorSpeedNode): void => n.childNodes.forEach(c => (list.push(c), walk(c)));
    walk(root);
    let i = -1;
    return { nextNode: () => list[++i] || null };
  }
};
const texts = (n: EditorSpeedNode): string => n.childNodes.map(c => (c.nodeType === 3 ? c.data : texts(c))).join('');

test('the editor reads the canvas height once, and measures every widget before it fits any', () => {
  const EC = code('renderer/editorcanvas.js');
  assert.ok(has(EC, '* height() < 20;'));
  assert.ok(!has(EC, '* canvas.clientHeight < 20;'));
  const E = code('renderer/editor.js');
  assert.ok(
    has(E, 'for (const el of list) el._sfBox = { width: el.getBoundingClientRect().width, cw: el.clientWidth, ch: el.clientHeight };')
  );
  assert.ok(has(code('renderer/frame.js'), 'const box = el._sfBox ||'));
  assert.ok(/\.canvas>\.lw\{contain:size layout style\}/.test(code('renderer/styles.css')));
});
