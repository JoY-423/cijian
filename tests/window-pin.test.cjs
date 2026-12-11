const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const sourceDirectory = path.join(__dirname, '..', 'src');

test('window pin IPC toggles only the requesting window and never writes learning data', async () => {
  const handlers = new Map();
  const windows = new Map();
  let writes = 0;

  class TestWindow {
    constructor(options) {
      this.options = options;
      this.webContents = {};
      this.pinned = false;
      this.destroyed = false;
      windows.set(this.webContents, this);
    }
    static fromWebContents(sender) { return windows.get(sender); }
    isDestroyed() { return this.destroyed; }
    isAlwaysOnTop() { return this.pinned; }
    setAlwaysOnTop(pinned) { this.pinned = pinned; }
    loadFile() {}
  }

  const electron = {
    app: {
      requestSingleInstanceLock: () => true,
      whenReady: () => Promise.resolve(),
      getPath: (name) => path.join(__dirname, 'fixture', name),
      on() {}
    },
    BrowserWindow: TestWindow,
    ipcMain: { handle: (channel, handler) => handlers.set(channel, handler) },
    shell: {}
  };
  const fakeFs = {
    readFile: async () => { throw Object.assign(new Error('No private import'), { code: 'ENOENT' }); },
    writeFile: async () => { writes++; },
    mkdir: async () => { writes++; },
    rename: async () => { writes++; }
  };
  vm.runInNewContext(fs.readFileSync(path.join(sourceDirectory, 'main.js'), 'utf8'), {
    require: (name) => name === 'electron' ? electron : name === 'node:fs/promises' ? fakeFs : require(name),
    __dirname: sourceDirectory,
    process,
    console
  });
  await new Promise(setImmediate);

  const window = [...windows.values()][0];
  assert.ok(window, 'the normal app startup creates a window');
  assert.equal(window.options.webPreferences.contextIsolation, true);
  assert.equal(window.options.webPreferences.nodeIntegration, false);
  const otherWindow = new TestWindow({});
  const event = { sender: window.webContents };
  const get = handlers.get('window:get-always-on-top');
  const toggle = handlers.get('window:toggle-always-on-top');

  assert.equal(get(event), false);
  assert.equal(toggle(event), true);
  assert.equal(get(event), true, 'a reloaded renderer reads the real current state');
  assert.equal(otherWindow.pinned, false, 'other windows are not changed');
  assert.equal(toggle(event), false, 'pinning can be cancelled');
  for (let index = 0; index < 10; index++) {
    assert.equal(toggle(event), index % 2 === 0);
  }
  assert.equal(get(event), false);
  assert.equal(writes, 0);

  window.destroyed = true;
  assert.throws(() => get(event), /Window is unavailable/);
  assert.throws(() => toggle(event), /Window is unavailable/);
  assert.throws(() => get({ sender: {} }), /Window is unavailable/);
  assert.throws(() => toggle({ sender: {} }), /Window is unavailable/);
});

test('the isolated preload exposes pin actions through dedicated IPC channels', async () => {
  let api;
  const calls = [];
  vm.runInNewContext(fs.readFileSync(path.join(sourceDirectory, 'preload.js'), 'utf8'), {
    require: () => ({
      contextBridge: {
        exposeInMainWorld: (name, value) => {
          assert.equal(name, 'linguaShelf');
          api = value;
        }
      },
      ipcRenderer: {
        invoke: async (...args) => { calls.push(args); return true; }
      }
    })
  });
  assert.equal(await api.getAlwaysOnTop(), true);
  assert.equal(await api.toggleAlwaysOnTop(), true);
  assert.deepEqual(calls, [
    ['window:get-always-on-top'],
    ['window:toggle-always-on-top']
  ]);
});
