// The few things the page may ask of the app window. Runs sandboxed; the page
// itself has no access to Node.js or Electron.
const { contextBridge, ipcRenderer: ipc } = require('electron');

contextBridge.exposeInMainWorld('kandi', {
  start: () => ipc.invoke('start'),
  run: (id) => ipc.send('menu', String(id)),
  frame: ({ color, symbolColor }) => ipc.send('frame', { color: String(color), symbolColor: String(symbolColor) }),
  size: (size) => ipc.send('size', String(size)),
  window: (what) => ipc.send('window', String(what)),
  shortcut: (replace) => ipc.invoke('shortcut', Boolean(replace)),
  answer: (id, value) => ipc.send('answer', { id, value }),
  onAsk: (fn) => ipc.on('ask', (_, m) => fn(m)),
});
