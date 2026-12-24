'use strict';
// 2.4.0: the first start with a large database sat on the opening screen for a long time: the opening screen says what it is doing.
const test = require('node:test'),
  assert = require('node:assert/strict');

test('the opening screen shows a new status line and title, the newest replacing the one before', async () => {
  const { EventEmitter } = require('node:events');
  let win;
  const inserted = new Map();
  let key = 0;
  class Window extends EventEmitter {
    constructor(_options: unknown) {
      super();
      win = this;
      this.webContents = new EventEmitter();
      this.webContents.setWindowOpenHandler = () => {};
      this.webContents.insertCSS = async (css: string) => {
        inserted.set(++key, css);
        return key;
      };
      this.webContents.removeInsertedCSS = async (k: number) => inserted.delete(k);
    }
    loadFile() {
      return Promise.resolve();
    }
    show() {}
    isVisible() {
      return true;
    }
    setTitle(t: string) {
      this.title = t;
    }
    isDestroyed() {
      return false;
    }
    destroy() {}
  }
  const f = require('../main/startup-feedback').create({ BrowserWindow: Window, quit: () => {} });
  f.status('Copying your cars into the car library: 10 of 800');
  await new Promise(r => setImmediate(r));
  f.status('Copying your race history into the car library: 5 of 2,500 races');
  await new Promise(r => setImmediate(r));
  assert.equal(win!.title, 'Opening SlotForge Rally · Copying your race history into the car library: 5 of 2,500 races');
  assert.equal(inserted.size, 1, 'one status at a time');
  assert.match([...inserted.values()][0], /\.status::after\{content:"Copying your race history into the car library: 5 of 2,500 races"/);
  f.dispose();
});
