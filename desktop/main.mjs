// The KandiCUT app: the same page as the browser version, in its own window.
// It starts server/index.js, shows its page, and stops it again on quit.
// Runs in Electron, which scripts/package.mjs puts around it.
import { app, BrowserWindow, Menu, dialog, powerSaveBlocker, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { moveOldData, userDataDir } from '../server/platform.js';
import { installLinux } from '../scripts/shortcut-files.mjs';
import { isOwnPage, isWebLink, quitQuestion, savedBounds, statusOf } from './logic.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT) || 4545;
const PAGE = `http://localhost:${PORT}/`;
const REPO = 'https://github.com/ChampsDJ/mnl-vods';
const DATA = process.env.KANDI_DATA_DIR || userDataDir();
const WINDOW_DIR = path.join(DATA, 'window'); // Chromium's own files, and the window's size
const BOUNDS = path.join(WINDOW_DIR, 'bounds.json');

let win = null;
let server = null; // our server's process; null when showing one that was already running
let status = { capturing: false, working: false, publishing: false };
let leaving = false;
let startAgain = false; // opened again while still closing
let awake = null;

app.setName('KandiCUT');
app.setAppUserModelId('ChampsDJ.KandiCUT');
if (!process.env.KANDI_DATA_DIR) moveOldData(DATA);
fs.mkdirSync(WINDOW_DIR, { recursive: true });
app.setPath('userData', WINDOW_DIR);
// For the packaging check: lets it look at the page.
if (process.env.KANDI_DEBUG_PORT) app.commandLine.appendSwitch('remote-debugging-port', process.env.KANDI_DEBUG_PORT);

// ---- the server ------------------------------------------------------------------

/** Start the server. Resolves once its page can be opened. */
function startServer() {
  return new Promise((resolve, reject) => {
    let log = '';
    const proc = fork(path.join(ROOT, 'server', 'index.js'), [], {
      execPath: process.execPath,
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', KANDI_DESKTOP: '1', PORT: String(PORT), KANDI_DATA_DIR: DATA },
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
      windowsHide: true,
    });
    for (const s of [proc.stdout, proc.stderr]) s.on('data', (c) => { log = (log + c).slice(-4000); });
    proc.on('message', async (m) => {
      if (m.type === 'ready') { server = proc; resolve(); }
      if (m.type === 'port-in-use') resolve(checkRunning());
      if (m.type === 'status') setStatus(m);
      if (m.type === 'pick') proc.send({ type: 'picked', id: m.id, ...await pick(m) });
    });
    proc.on('error', reject);
    proc.on('exit', (code) => {
      reject(new Error(log.trim() || `The app's server stopped (exit ${code}).`));
      if (server !== proc) return;
      server = null;
      setStatus({});
      if (!leaving) fail(new Error(`The app's server stopped (exit ${code}).\n\n${log.trim().slice(-1500)}`));
    });
  });
}

/** Something already uses our port: fine if it's KandiCUT (the browser version), so show that one. */
async function checkRunning() {
  const state = await otherState();
  if (!state) throw new Error(`Another program is using port ${PORT}, which KandiCUT needs. Close it and try again.`);
  setStatus(statusOf(state));
  watchOther();
}

const otherState = () => fetch(`${PAGE}api/state`, { signal: AbortSignal.timeout(5000) })
  .then((r) => r.json()).then((s) => (s?.config?.streamlinkPath ? s : null)).catch(() => null);

/** Follow a server we didn't start. When it's closed, start our own and carry on. */
async function watchOther() {
  for (let missed = 0; missed < 3 && !leaving;) {
    await new Promise((r) => setTimeout(r, 2000));
    const state = await otherState();
    missed = state ? 0 : missed + 1;
    if (state) setStatus(statusOf(state));
  }
  if (leaving) return;
  setStatus({});
  try {
    await startServer();
    await win?.loadURL(PAGE);
  } catch (err) { fail(err); }
}

function setStatus({ capturing = false, working = false, publishing = false }) {
  status = { capturing, working, publishing };
  // Don't let the computer go to sleep in the middle of a show.
  const busy = capturing || working;
  if (busy && awake === null) awake = powerSaveBlocker.start('prevent-app-suspension');
  if (!busy && awake !== null) { powerSaveBlocker.stop(awake); awake = null; }
}

/** Browse…: the system's own window, on top of ours. */
async function pick({ kind, start }) {
  try {
    const r = await dialog.showOpenDialog(win, {
      defaultPath: start || undefined,
      ...(kind === 'folder'
        ? { title: 'Choose a Folder', properties: ['openDirectory', 'createDirectory'] }
        : { title: 'Choose the Cover Image', properties: ['openFile'], filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp'] }] }),
    });
    return { path: r.canceled ? null : r.filePaths[0] };
  } catch (err) {
    return { error: err.message };
  }
}

// ---- the window ------------------------------------------------------------------

function openWindow() {
  let saved = null;
  try { saved = JSON.parse(fs.readFileSync(BOUNDS, 'utf8')); } catch { /* first start */ }
  win = new BrowserWindow({
    ...savedBounds(saved),
    minWidth: 720,
    minHeight: 500,
    show: false,
    backgroundColor: '#150a2e',
    ...(process.platform === 'linux' ? { icon: path.join(ROOT, 'assets', 'icon-256.png') } : {}),
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false },
  });
  if (saved?.maximized) win.maximize();
  if (!process.env.KANDI_HIDDEN) win.once('ready-to-show', () => win.show());
  win.on('close', (e) => { if (!leaving) { e.preventDefault(); leave(); } });

  // Only our own page opens in here. Links to the web go to the browser.
  const page = win.webContents;
  page.setWindowOpenHandler(({ url }) => {
    if (isWebLink(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  page.on('will-navigate', (e) => {
    if (isOwnPage(e.url, PAGE)) return;
    e.preventDefault();
    if (isWebLink(e.url)) shell.openExternal(e.url);
  });
  // For the packaging check: close the window like its X button does (the page's own window.close() skips that).
  if (process.env.KANDI_DEBUG_PORT) page.on('page-title-updated', (_, title) => { if (title === 'close the window') win.close(); });
  page.on('will-attach-webview', (e) => e.preventDefault());
  page.session.setPermissionRequestHandler((_, permission, allow) => allow(permission === 'clipboard-sanitized-write'));
  return win.loadURL(PAGE);
}

/** Close the app: ask if something is running, save, stop the server, quit. */
async function leave() {
  if (leaving) return;
  const question = quitQuestion(status);
  if (server && question) {
    const { response } = await dialog.showMessageBox(win, { type: 'warning', title: 'KandiCUT', ...question, buttons: ['Keep Running', 'Quit Anyway'], defaultId: 0, cancelId: 0, noLink: true });
    if (response !== 1) return;
  }
  if (leaving) return;
  leaving = true;
  try { fs.writeFileSync(BOUNDS, JSON.stringify({ ...win.getNormalBounds(), maximized: win.isMaximized() })); } catch { /* the usual size next time */ }
  try {
    // The page saves what was just typed when it's told it's closing.
    await Promise.race([
      win.webContents.executeJavaScript(`dispatchEvent(new Event('beforeunload')); new Promise((r) => setTimeout(r, 300))`),
      new Promise((r) => setTimeout(r, 2000)),
    ]);
  } catch { /* nothing to save */ }
  win?.hide();
  if (server) {
    const gone = new Promise((r) => server.once('exit', r));
    server.send({ type: 'quit' });
    await Promise.race([gone, new Promise((r) => setTimeout(r, status.publishing ? 65000 : 12000))]);
  }
  if (startAgain) app.relaunch();
  app.exit(0);
}

function fail(err) {
  if (leaving) return;
  leaving = true;
  console.error(err.message);
  if (process.env.KANDI_HIDDEN) return app.exit(1);
  dialog.showErrorBox('KandiCUT couldn\'t start', err.message);
  app.exit(1);
}

// ---- the menu --------------------------------------------------------------------

async function makeShortcut() {
  try {
    if (process.platform === 'win32') {
      const link = path.join(app.getPath('desktop'), 'KandiCUT.lnk');
      if (fs.existsSync(link)) {
        const { response } = await dialog.showMessageBox(win, { type: 'question', message: 'There is already a KandiCUT shortcut on your desktop.', detail: 'Replace it with one that opens this app?', buttons: ['Cancel', 'Replace'], defaultId: 1, cancelId: 0, noLink: true });
        if (response !== 1) return;
      }
      if (!shell.writeShortcutLink(link, 'create', { target: process.execPath, cwd: path.dirname(process.execPath), description: 'Record live streams and cut them into sets', appUserModelId: 'ChampsDJ.KandiCUT' })) throw new Error('Windows refused to write it.');
    } else {
      installLinux(ROOT, { start: path.join(path.dirname(process.execPath), 'kandicut'), terminal: false });
    }
    await dialog.showMessageBox(win, { type: 'info', message: 'The shortcut is on your desktop.' });
  } catch (err) {
    dialog.showErrorBox('Couldn\'t make the shortcut', err.message);
  }
}

function buildMenu() {
  const mac = process.platform === 'darwin';
  const quit = { label: mac ? 'Quit KandiCUT' : 'Quit', accelerator: 'CmdOrCtrl+Q', click: leave };
  const about = { label: 'About KandiCUT', click: () => app.showAboutPanel() };
  app.setAboutPanelOptions({ applicationName: 'KandiCUT', applicationVersion: app.getVersion(), copyright: `MIT License\n${REPO}`, iconPath: path.join(ROOT, 'assets', 'icon-256.png') });
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(mac ? [{ label: 'KandiCUT', submenu: [about, { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, quit] }] : []),
    { label: 'File', submenu: [
      { label: 'Open in Browser', click: () => shell.openExternal(PAGE) },
      ...(mac ? [] : [{ label: 'Make Desktop Shortcut', click: makeShortcut }, { type: 'separator' }, quit]),
    ] },
    { role: 'editMenu' },
    { label: 'View', submenu: [{ role: 'reload' }, { type: 'separator' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }, { role: 'toggleDevTools' }] },
    { role: 'help', submenu: [
      { label: 'Guide', click: () => shell.openExternal(`${REPO}#using-it-tab-by-tab`) },
      { label: 'What\'s New', click: () => shell.openExternal(`${REPO}/releases`) },
      { label: 'Report a Problem', click: () => shell.openExternal(`${REPO}/issues`) },
      ...(mac ? [] : [{ type: 'separator' }, about]),
    ] },
  ]));
}

// ---- start -----------------------------------------------------------------------

if (!app.requestSingleInstanceLock()) {
  app.exit(0); // already open: that one comes to the front instead
} else {
  app.on('second-instance', () => {
    if (leaving) startAgain = true;
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  app.on('before-quit', (e) => { if (!leaving && win) { e.preventDefault(); leave(); } });
  app.on('window-all-closed', () => { if (!leaving) app.exit(0); });
  app.whenReady().then(async () => {
    buildMenu();
    await startServer();
    await openWindow();
  }).catch(fail);
}
