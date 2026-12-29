// The KandiCUT app: the page in its own window.
// It starts server/index.js, shows its page, and stops it again on quit.
// Runs in Electron, which scripts/package.mjs puts around it.
import { app, BrowserWindow, Menu, dialog, ipcMain, powerMonitor, powerSaveBlocker, shell } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fork, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { portTaken, runningState } from '../server/already-running.js';
import { overallProgress } from '../server/desktop.js';
import { moveOldData, userDataDir } from '../server/platform.js';
import { installLinux } from '../scripts/shortcut-files.mjs';
import { appFolder, strangers } from '../server/layout.js';
import { themeOf } from '../public/js/themes.js';
import { shortVersion } from '../public/js/time.js';
import { startPage, warmUp } from './warm.mjs';
import { beingUpdated, blink, electronLanguage, frameColors, isOwnPage, mayOpen, opener, quitQuestion, relaunchWith, repairShortcut, savedBounds, showProgress, statusOf, tutorialsLink } from './logic.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT) || 4545;
const PAGE = `http://localhost:${PORT}/`;
const MAC = process.platform === 'darwin';
const VERSION = shortVersion(JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version);
const BAR = 46; // the height of the bar at the top; .titlebar in app.css
const DATA = process.env.KANDI_DATA_DIR || userDataDir();
const WINDOW_DIR = path.join(DATA, 'window'); // Chromium's own files, and the window's size
const SPLASH = path.join(WINDOW_DIR, 'splash.txt'); // the theme's colors, for launcher.cs
const OPENER = opener(process.execPath, { exists: fs.existsSync });
const HAS_SPLASH = Boolean(process.env.KANDI_SPLASH); // launcher.cs shows one already
delete process.env.KANDI_SPLASH;
const BOUNDS = path.join(WINDOW_DIR, 'bounds.json');

let win = null;
let server = null; // our server's process; null when showing one that was already running
let status = { capturing: false, working: false, held: [] };
let shown = -1; // the progress on the icon
let leaving = false;
let startAgain = false; // opened again while still closing
let awake = null;
let swap = null; // an update to restart into: { runtime, script, plan } (server/app-update.js)
let ready = null; // the same for one that's ready, and waits until the app closes
let shuttingDown = false; // the computer
const UPDATE = path.join(DATA, 'app-update.json');
const TRYING = Boolean(process.env.KANDI_TRY); // desktop/swap.mjs looks whether this version works: no window, and it closes again

function readJson(file) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return {}; } }

app.setName('KandiCUT');
app.setAppUserModelId('ChampsDJ.KandiCUT');
if (!process.env.KANDI_DATA_DIR) moveOldData(DATA);
fs.mkdirSync(WINDOW_DIR, { recursive: true });
app.setPath('userData', WINDOW_DIR);
if (process.platform === 'win32' && !process.env.KANDI_HIDDEN) {
  try { repairShortcut(path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'KandiCUT.lnk'), OPENER, { shell, exists: fs.existsSync }); } catch (err) { console.error(err.message); }
}
const language = electronLanguage(app.getPreferredSystemLanguages());
if (language) app.commandLine.appendSwitch('lang', language);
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
      if (m.type === 'blink' && !process.env.KANDI_HIDDEN) blink(win);
      if (m.type === 'restart') { startAgain = true; leave().then(() => { startAgain = leaving; }); } // not if you'd rather stay
      if (m.type === 'swap') { swap = m; leave(); }
      if (m.type === 'update-ready') ready = m;
      if (m.type === 'trash') proc.send({ type: 'trashed', id: m.id, error: await shell.trashItem(m.file).then(() => '', (err) => err.message || 'no answer') });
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

/** Something already uses our port: fine if it's KandiCUT started from Git, so show that one. */
async function checkRunning() {
  const state = await otherState();
  if (!state) throw new Error(portTaken(PORT));
  follow(state);
  watchOther();
}

const otherState = () => runningState(PORT);
const otherProgress = overallProgress();
const follow = (state) => setStatus({ ...statusOf(state), progress: otherProgress(state.jobs || []) });

/** Follow a server we didn't start. When it's closed, start our own and carry on. */
async function watchOther() {
  for (let missed = 0; missed < 3 && !leaving;) {
    await new Promise((r) => setTimeout(r, 2000));
    const state = await otherState();
    missed = state ? 0 : missed + 1;
    if (state) follow(state);
  }
  if (leaving) return;
  setStatus({});
  try {
    await startServer();
    await win?.loadURL(PAGE);
  } catch (err) { fail(err); }
}

function setStatus({ capturing = false, working = false, held = [], watching = false, progress = -1 }) {
  if (progress !== shown) showProgress(win, shown = progress);
  status = { capturing, working, held };
  // Don't let the computer go to sleep in the middle of a show.
  const busy = capturing || working || watching;
  if (busy && awake === null) awake = powerSaveBlocker.start('prevent-app-suspension');
  if (!busy && awake !== null) { powerSaveBlocker.stop(awake); awake = null; }
}

/** Browse…: the system's own window, on top of ours. */
async function pick({ kind, start, exts }) {
  try {
    const r = await dialog.showOpenDialog(win, {
      defaultPath: start || undefined,
      ...(kind === 'folder'
        ? { title: 'Choose a Folder', properties: ['openDirectory', 'createDirectory'] }
        : kind === 'video'
          ? { title: 'Choose a Video to Cut', properties: ['openFile'], filters: [{ name: 'Videos', extensions: exts }] }
          : kind === 'addon'
            ? { title: 'Choose the Add-On', properties: ['openFile'], filters: [{ name: 'Add-Ons', extensions: ['zip'] }] }
            : { title: 'Choose the Cover Image', properties: ['openFile'], filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp'] }] }),
    });
    return { path: r.canceled ? null : r.filePaths[0] };
  } catch (err) {
    return { error: err.message };
  }
}

// ---- the window ------------------------------------------------------------------

let frame = {}; // the colors of the system's buttons
const overlay = () => ({ ...frame, height: BAR });
const lights = () => ({ x: 14, y: (BAR - 14) / 2 }); // a Mac's three buttons, in the middle of the bar

const savedConfig = () => readJson(path.join(DATA, 'config.json')); // {}: the first start

/** On a slow disk: a small window with the logo, until the real one is there. */
function showStarting() {
  const { colors } = themeOf(savedConfig().theme);
  const small = new BrowserWindow({ show: !process.env.KANDI_HIDDEN, width: 480, height: 200, frame: false, resizable: false, center: true, backgroundColor: colors.bg, title: 'KandiCUT', webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, javascript: false, devTools: false } });
  small.loadURL(startPage({ colors, logo: fs.readFileSync(path.join(ROOT, 'public', 'logo.svg')) })).catch(() => {});
  return small;
}

/** The next splash screen has the colors of today's theme. */
function keepColors() {
  if (process.platform === 'win32') try { fs.writeFileSync(SPLASH, `${frame.color} ${frame.symbolColor}`); } catch { /* then it's the usual ones */ }
}

function openWindow() {
  let saved = null;
  try { saved = JSON.parse(fs.readFileSync(BOUNDS, 'utf8')); } catch { /* first start */ }
  const config = savedConfig();
  const { colors } = themeOf(config.theme);
  frame = { color: colors.panel, symbolColor: colors.ink };
  keepColors();
  win = new BrowserWindow({
    ...savedBounds(saved),
    // The page draws the bar at the top, with the menu in it. The system puts its own buttons on it.
    titleBarStyle: 'hidden',
    ...(MAC ? { trafficLightPosition: lights() } : { titleBarOverlay: overlay() }),
    minWidth: 720,
    minHeight: 500,
    fullscreenable: false,
    show: false,
    backgroundColor: colors.bg,
    ...(process.platform === 'linux' ? { icon: path.join(ROOT, 'assets', 'icon-256.png') } : {}),
    webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false, devTools: false, zoomFactor: 1 },
  });
  const page = win.webContents;
  page.on('did-finish-load', () => page.setZoomFactor(1)); // up to 3.10 Display Size was this, and Chromium remembers it
  // A pin on the taskbar has to open the app with its splash screen too.
  if (process.platform === 'win32') win.setAppDetails({ appId: 'ChampsDJ.KandiCUT', appIconPath: OPENER, appIconIndex: 0, relaunchCommand: `"${OPENER}"`, relaunchDisplayName: 'KandiCUT' });
  // Maximizing shows a window, so that waits as well: the splash screen goes when there's something to see.
  win.once('ready-to-show', () => {
    if (!process.env.KANDI_HIDDEN) { if (saved?.maximized) win.maximize(); win.show(); }
    showProgress(win, shown); // there's no icon before that
  });
  win.on('focus', () => win.flashFrame(false));
  for (const end of ['query-session-end', 'session-end']) win.on(end, () => { shuttingDown = true; }); // Windows
  win.on('close', (e) => { if (!leaving) { e.preventDefault(); leave(); } });

  // Only our own page opens in here. Links to the web go to the browser, and the report to the email program.
  page.setWindowOpenHandler(({ url }) => {
    goOut(url);
    return { action: 'deny' };
  });
  page.on('will-navigate', (e) => {
    if (isOwnPage(e.url, PAGE)) return;
    e.preventDefault();
    goOut(e.url);
  });
  // For the packaging check: close the window like its X button does (the page's own window.close() skips that).
  if (process.env.KANDI_DEBUG_PORT) page.on('page-title-updated', (_, title) => { if (title === 'close the window') win.close(); });
  page.on('will-attach-webview', (e) => e.preventDefault());
  // The page only ever needs to copy text.
  page.session.setPermissionRequestHandler((_, permission, allow) => allow(permission === 'clipboard-sanitized-write'));
  page.session.setPermissionCheckHandler((_, permission) => permission === 'clipboard-sanitized-write');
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

/** Install the update that's ready, now that the app closes? Not while the computer shuts down, and never over somebody's own files. The next start still has it. */
function mayInstall() {
  if (!ready || shuttingDown || TRYING) return false;
  try { return !strangers(appFolder(ROOT), ROOT).length; } catch { return false; }
}

/** Close the app: ask if something is running, save, stop the server, quit. */
async function leave() {
  if (leaving) return;
  const question = quitQuestion(status);
  if (!swap && server && question && !await askQuit(question)) return;
  if (leaving) return;
  leaving = true;
  if (!TRYING) try { fs.writeFileSync(BOUNDS, JSON.stringify({ ...win.getNormalBounds(), maximized: win.isMaximized() })); } catch { /* the usual size next time */ }
  try {
    // The page saves what was just typed when it's told it's closing.
    await Promise.race([
      win.webContents.executeJavaScript(`dispatchEvent(new Event('beforeunload')); new Promise((r) => setTimeout(r, 300))`),
      new Promise((r) => setTimeout(r, 2000)),
    ]);
  } catch { /* nothing to save */ }
  win?.hide();
  const pids = [process.pid, server?.pid].filter(Boolean);
  if (server) {
    const gone = new Promise((r) => server.once('exit', r));
    server.send({ type: 'quit' });
    await Promise.race([gone, new Promise((r) => setTimeout(r, status.held.length ? 65000 : 12000))]);
  }
  const onClose = !swap && mayInstall();
  if (swap || onClose) {
    // It waits until we're gone and puts the new version in our place. After a restart it opens it, and after closing it only tries it.
    const { KANDI_UPDATED, ...env } = process.env;
    const { runtime, script, plan } = swap || ready;
    const helper = spawn(runtime, [script, plan, ...pids.map(String)], { cwd: os.tmpdir(), detached: true, stdio: 'ignore', windowsHide: true, env: { ...env, ELECTRON_RUN_AS_NODE: '1', ...(onClose && !startAgain ? { KANDI_ON_CLOSE: '1' } : {}) } });
    helper.on('error', (err) => console.error(err.message));
    helper.unref();
    if (onClose && helper.pid) try { fs.writeFileSync(UPDATE, JSON.stringify({ ...JSON.parse(fs.readFileSync(UPDATE, 'utf8')), helper: { pid: helper.pid, at: Date.now() } })); } catch { /* opening it right now may be too early then */ }
  } else if (startAgain) app.relaunch(...relaunchWith(OPENER));
  app.exit(0);
}

function fail(err) {
  if (leaving) return;
  leaving = true;
  console.error(err.message);
  if (process.env.KANDI_HIDDEN) return app.exit(1);
  dialog.showErrorBox('KandiCUT Couldn\'t Start', err.message);
  app.exit(1);
}

// ---- the menu --------------------------------------------------------------------

/** Returns { exists: true } instead of replacing one without being told to. */
function makeShortcut(replace) {
  if (process.platform !== 'win32') return installLinux(ROOT, { start: path.join(appFolder(ROOT) || path.dirname(process.execPath), 'kandicut'), terminal: false }), {};
  const link = path.join(app.getPath('desktop'), 'KandiCUT.lnk');
  if (fs.existsSync(link) && !replace) return { exists: true };
  if (!shell.writeShortcutLink(link, 'create', { target: OPENER, cwd: path.dirname(OPENER), description: 'Record live streams and cut them into sets', appUserModelId: 'ChampsDJ.KandiCUT' })) throw new Error('Windows refused to write it.');
  return {};
}

const ask = (what) => () => win?.webContents.send('ask', { what });
/** Hand a link to the system. Without an email program, the page shows the address. */
function goOut(url) {
  if (mayOpen(url, VERSION)) shell.openExternal(url).catch(() => { if (url.startsWith('mailto:')) ask('no-email')(); });
}
const page = (fn) => () => fn(win.webContents);
const edit = (label, accelerator, fn) => ({ label, accelerator, registerAccelerator: false, click: page(fn) }); // the page handles these keys itself
const LINE = { type: 'separator' };

/** The menu. On a Mac the system shows it; elsewhere the page does (public/js/desktop.js), and the keys work through this one. */
const about = { label: MAC ? 'About KandiCUT' : 'About', click: ask('about') };
const quit = { label: MAC ? 'Quit KandiCUT' : 'Quit', accelerator: 'CmdOrCtrl+Q', click: () => leave() };
const MENU = [
  ...(MAC ? [{ label: 'KandiCUT', submenu: [about, LINE, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, LINE, quit] }] : []),
  { label: 'File', submenu: [
    { label: 'Open in Browser', click: () => shell.openExternal(PAGE) },
    ...(MAC ? [] : [{ label: 'Make Desktop Shortcut', click: ask('shortcut') }, LINE, quit]),
  ] },
  MAC ? { role: 'editMenu' } : { label: 'Edit', submenu: [
    edit('Undo', 'Ctrl+Z', (p) => p.send('ask', { what: 'undo' })), edit('Redo', 'Ctrl+Y', (p) => p.send('ask', { what: 'redo' })), LINE, // the sets', or a text box's own
    edit('Cut', 'Ctrl+X', (p) => p.cut()), edit('Copy', 'Ctrl+C', (p) => p.copy()), edit('Paste', 'Ctrl+V', (p) => p.paste()), edit('Select All', 'Ctrl+A', (p) => p.selectAll()),
  ] },
  { label: 'Help', ...(MAC ? { role: 'help' } : {}), submenu: [
    { label: 'Tutorials', click: () => shell.openExternal(tutorialsLink(VERSION, fs.existsSync(path.join(ROOT, 'tools')))) },
    { label: 'What\'s New', click: ask('news') },
    { label: 'Report a Problem', click: ask('report') },
    LINE,
    ...(MAC ? [] : [about]), // a Mac has it in the first menu
    { label: 'Check for Updates', click: ask('update') },
  ] },
];

/** What the page may ask of the window (desktop/preload.cjs). Only our own page may. */
function listenToPage() {
  const own = (e) => win && e.sender === win.webContents && isOwnPage(e.senderFrame?.url || '', PAGE);
  const handle = (name, fn) => ipcMain.handle(name, (e, ...args) => { if (!own(e)) throw new Error('Not allowed'); return fn(...args); });
  const on = (name, fn) => ipcMain.on(name, (e, ...args) => { if (own(e)) fn(...args); });
  handle('start', () => ({
    mac: MAC,
    menus: MAC ? [] : MENU.map((m) => ({ label: m.label, items: m.submenu.map((i) => (i.type === 'separator' ? { separator: true } : { label: i.label, keys: (i.accelerator || '').replace('CmdOrCtrl', 'Ctrl') })) })),
  }));
  handle('shortcut', makeShortcut);
  on('menu', (id) => { const [m, i] = id.split('.').map(Number); if (!MAC) MENU[m]?.submenu[i]?.click?.(); });
  const drawFrame = () => { if (MAC) win.setWindowButtonPosition?.(lights()); else win.setTitleBarOverlay?.(overlay()); };
  on('frame', (colors) => { const c = frameColors(colors); if (!c) return; frame = c; keepColors(); win.setBackgroundColor(c.color); drawFrame(); });
  on('window', (what) => {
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

const updating = TRYING || process.env.KANDI_UPDATED ? '' : beingUpdated(readJson(UPDATE), { alive: (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } } });
if (updating) {
  // Closed a moment ago, and the new version is being put in place. It opens when that's done.
  try { fs.writeFileSync(path.join(updating, 'open'), ''); } catch { /* it just finished */ }
  app.exit(0);
} else if (!app.requestSingleInstanceLock()) {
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
    if (TRYING) app.dock?.hide();
    powerMonitor.on('shutdown', () => { shuttingDown = true; }); // macOS and Linux
    Menu.setApplicationMenu(Menu.buildFromTemplate(MENU));
    listenToPage();
    let small = null;
    await warmUp(process.execPath, { onSlow: () => { if (!HAS_SPLASH) small = showStarting(); } });
    await startServer();
    const there = openWindow();
    if (small) win.once('ready-to-show', () => { if (!small.isDestroyed()) small.destroy(); });
    await there;
    // After an update: tells desktop/swap.mjs that this version works. Without it, the old one comes back.
    if (process.env.KANDI_UPDATED) fs.writeFileSync(process.env.KANDI_UPDATED, 'yes');
    delete process.env.KANDI_UPDATED;
    if (TRYING) leave();
  }).catch(fail);
}
