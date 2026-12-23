// The KandiCUT app: the same page as the browser version, in its own window.
// It starts server/index.js, shows its page, and stops it again on quit.
// Runs in Electron, which scripts/package.mjs puts around it.
import { app, BrowserWindow, Menu, dialog, ipcMain, powerSaveBlocker, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { portTaken, runningState } from '../server/already-running.js';
import { moveOldData, userDataDir } from '../server/platform.js';
import { installLinux } from '../scripts/shortcut-files.mjs';
import { themeOf } from '../public/js/themes.js';
import { frameColors, isOwnPage, isWebLink, quitQuestion, savedBounds, statusOf } from './logic.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT) || 4545;
const PAGE = `http://localhost:${PORT}/`;
const MAC = process.platform === 'darwin';
const BAR = 36; // the height of the bar at the top; .titlebar in app.css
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
  if (!state) throw new Error(portTaken(PORT));
  setStatus(statusOf(state));
  watchOther();
}

const otherState = () => runningState(PORT);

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
  let theme;
  try { theme = JSON.parse(fs.readFileSync(path.join(DATA, 'config.json'), 'utf8')).theme; } catch { /* first start */ }
  const { colors } = themeOf(theme);
  win = new BrowserWindow({
    ...savedBounds(saved),
    // The page draws the bar at the top, with the menu in it. The system puts its own buttons on it.
    titleBarStyle: 'hidden',
    ...(MAC ? {} : { titleBarOverlay: { color: colors.panel, symbolColor: colors.ink, height: BAR } }),
    minWidth: 720,
    minHeight: 500,
    show: false,
    backgroundColor: colors.bg,
    ...(process.platform === 'linux' ? { icon: path.join(ROOT, 'assets', 'icon-256.png') } : {}),
    webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false },
  });
  const page = win.webContents;
  if (saved?.maximized) win.maximize();
  if (!process.env.KANDI_HIDDEN) win.once('ready-to-show', () => win.show());
  win.on('close', (e) => { if (!leaving) { e.preventDefault(); leave(); } });

  // Esc always leaves full screen, whatever the page is doing.
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown' || input.key !== 'Escape' || !win.isFullScreen()) return;
    e.preventDefault();
    win.setFullScreen(false);
  });
  for (const [event, on] of [['enter-full-screen', true], ['leave-full-screen', false]]) win.on(event, () => page.send('full-screen', on));

  // Only our own page opens in here. Links to the web go to the browser.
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

let asking = null; // { id, asked, resolve }
/** Ask in the page. If it doesn't react, the system's own question comes instead, so closing always works. */
async function askQuit(question) {
  if (asking) return false; // already on the screen
  const id = Date.now();
  if (win.isMinimized()) win.restore();
  win.focus();
  const answer = new Promise((resolve) => { asking = { id, resolve }; });
  win.webContents.send('ask', { what: 'quit', id, ...question });
  const slow = new Promise((r) => setTimeout(() => r('no answer'), 2000));
  const asked = new Promise((r) => { asking.asked = () => r('asked'); });
  try {
    if (await Promise.race([asked, slow]) === 'asked') return await answer;
  } finally { asking = null; }
  const { response } = await dialog.showMessageBox(win, { type: 'warning', title: 'KandiCUT', ...question, buttons: ['Keep Running', 'Quit Anyway'], defaultId: 0, cancelId: 0, noLink: true });
  return response === 1;
}

/** Close the app: ask if something is running, save, stop the server, quit. */
async function leave() {
  if (leaving) return;
  const question = quitQuestion(status);
  if (server && question && !await askQuit(question)) return;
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

/** Returns { exists: true } instead of replacing one without being told to. */
function makeShortcut(replace) {
  if (process.platform !== 'win32') return installLinux(ROOT, { start: path.join(path.dirname(process.execPath), 'kandicut'), terminal: false }), {};
  const link = path.join(app.getPath('desktop'), 'KandiCUT.lnk');
  if (fs.existsSync(link) && !replace) return { exists: true };
  if (!shell.writeShortcutLink(link, 'create', { target: process.execPath, cwd: path.dirname(process.execPath), description: 'Record live streams and cut them into sets', appUserModelId: 'ChampsDJ.KandiCUT' })) throw new Error('Windows refused to write it.');
  return {};
}

const ask = (what) => () => win?.webContents.send('ask', { what });
const page = (fn) => () => fn(win.webContents);
const zoom = (by) => page((p) => p.setZoomLevel(by ? Math.max(-3, Math.min(4, p.getZoomLevel() + by)) : 0));
const edit = (label, accelerator, fn) => ({ label, accelerator, registerAccelerator: false, click: page(fn) }); // the page handles these keys itself
const LINE = { type: 'separator' };

/** The menu. On a Mac the system shows it; elsewhere the page does (public/js/desktop.js), and the keys work through this one. */
const about = { label: 'About KandiCUT', click: ask('about') };
const quit = { label: MAC ? 'Quit KandiCUT' : 'Quit', accelerator: 'CmdOrCtrl+Q', click: () => leave() };
const MENU = [
  ...(MAC ? [{ label: 'KandiCUT', submenu: [about, LINE, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, LINE, quit] }] : []),
  { label: 'File', submenu: [
    { label: 'Open in Browser', click: () => shell.openExternal(PAGE) },
    ...(MAC ? [] : [{ label: 'Make Desktop Shortcut', click: ask('shortcut') }, LINE, quit]),
  ] },
  MAC ? { role: 'editMenu' } : { label: 'Edit', submenu: [
    edit('Undo', 'Ctrl+Z', (p) => p.undo()), edit('Redo', 'Ctrl+Y', (p) => p.redo()), LINE,
    edit('Cut', 'Ctrl+X', (p) => p.cut()), edit('Copy', 'Ctrl+C', (p) => p.copy()), edit('Paste', 'Ctrl+V', (p) => p.paste()), edit('Select All', 'Ctrl+A', (p) => p.selectAll()),
  ] },
  { label: 'View', submenu: [
    { label: 'Full Screen', accelerator: MAC ? 'Ctrl+Cmd+F' : 'F11', click: () => win.setFullScreen(!win.isFullScreen()) }, LINE,
    { label: 'Zoom In', accelerator: 'CmdOrCtrl+Plus', click: zoom(0.5) }, { label: 'Zoom Out', accelerator: 'CmdOrCtrl+-', click: zoom(-0.5) }, { label: 'Actual Size', accelerator: 'CmdOrCtrl+0', click: zoom(0) }, LINE,
    { label: 'Reload', accelerator: 'CmdOrCtrl+R', click: page((p) => p.reload()) },
    { label: 'Developer Tools', accelerator: MAC ? 'Alt+Cmd+I' : 'Ctrl+Shift+I', click: page((p) => p.toggleDevTools()) },
  ] },
  { label: 'Help', ...(MAC ? { role: 'help' } : {}), submenu: [
    { label: 'Tutorials', click: () => shell.openExternal(`${REPO}/tree/main/tutorials`) },
    { label: 'What\'s New', click: () => shell.openExternal(`${REPO}/releases`) },
    { label: 'Report a Problem', click: () => shell.openExternal(`${REPO}/issues`) },
    { label: 'KandiCUT on GitHub', click: () => shell.openExternal(REPO) },
    ...(MAC ? [] : [LINE, about]),
  ] },
];

/** What the page may ask of the window (desktop/preload.cjs). Only our own page may. */
function listenToPage() {
  const own = (e) => win && e.sender === win.webContents && isOwnPage(e.senderFrame?.url || '', PAGE);
  const handle = (name, fn) => ipcMain.handle(name, (e, ...args) => { if (!own(e)) throw new Error('Not allowed'); return fn(...args); });
  const on = (name, fn) => ipcMain.on(name, (e, ...args) => { if (own(e)) fn(...args); });
  handle('start', () => ({
    mac: MAC,
    fullScreen: win.isFullScreen(),
    menus: MAC ? [] : MENU.map((m) => ({ label: m.label, items: m.submenu.map((i) => (i.type === 'separator' ? { separator: true } : { label: i.label, keys: (i.accelerator || '').replace('CmdOrCtrl', 'Ctrl').replace('Plus', '+') })) })),
  }));
  handle('shortcut', makeShortcut);
  on('menu', (id) => { const [m, i] = id.split('.').map(Number); if (!MAC) MENU[m]?.submenu[i]?.click?.(); });
  on('frame', (colors) => { const c = frameColors(colors); if (!c) return; win.setBackgroundColor(c.color); if (!MAC) win.setTitleBarOverlay?.({ ...c, height: BAR }); });
  on('window', (what) => {
    if (what === 'full') win.setFullScreen(false);
    if (what === 'minimize') win.minimize();
    if (what === 'maximize') { if (win.isMaximized()) win.unmaximize(); else win.maximize(); }
    if (what === 'close') win.close();
  });
  on('answer', ({ id, value }) => {
    if (asking?.id !== id) return;
    if (value === 'asking') asking.asked(); else asking.resolve(value === true);
  });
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
    Menu.setApplicationMenu(Menu.buildFromTemplate(MENU));
    listenToPage();
    await startServer();
    await openWindow();
  }).catch(fail);
}
