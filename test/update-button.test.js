// The update button, pressed for real: the app's own page in Chrome, the real server in a folder that looks like the
// downloaded app, and a pretend GitHub that has a newer version, none, a damaged one or a very slow one. Everything
// happens up to the moment the window would close; what comes after that is in app-update.test.js.

import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { execFileSync, fork } from 'node:child_process';
import { AppUpdate, fileFor } from '../server/app-update.js';
import { layoutOf, listAll } from '../server/layout.js';
import { findChrome, openBrowser } from './helpers/browser.js';
import { CAN_STOP, stopTree, ROOT, sleep, tempDir } from './helpers/harness.js';

const ready = findChrome() ? {} : { skip: 'needs Chrome (or Edge/Chromium)' };
const WIN = process.platform === 'win32';
const L = layoutOf();
const tmp = fs.realpathSync.native(tempDir('update button'));
const NAME = { win32: 'KandiCUT', darwin: 'KandiCUT.app' }[process.platform] || 'kandicut-app';
const [HOME, REC, DATA] = ['here', 'rec', 'data'].map((d) => path.join(tmp, d));
const folder = path.join(HOME, NAME);
const root = path.join(folder, ...L.app);
const q = JSON.stringify;

// ---- the stage ------------------------------------------------------------------

const github = { version: '9.0', body: '## New\n\n- **Dragging** a video in', data: Buffer.alloc(0), sum: '', slow: false, down: false, asked: [] };
const web = http.createServer(async (req, res) => {
  github.asked.push(req.url.split('/').at(-1));
  if (github.down) return res.writeHead(503).end();
  const name = fileFor(github.version);
  if (req.url === '/repos/ChampsDJ/kandicut/releases/latest') return res.end(JSON.stringify({ tag_name: `v${github.version}`, body: github.body, assets: [{ name, size: github.data.length, digest: `sha256:${github.sum}` }] }));
  if (!req.url.endsWith(`/v${github.version}/${name}`)) return res.writeHead(404).end();
  if (!github.slow) return res.end(github.data);
  for (let i = 0; i < 100 && !res.destroyed; i++) { res.write(github.data.subarray(i * 1000, (i + 1) * 1000)); await sleep(100); }
});

/** Files of the app in a folder, with Node.js in place of Electron. */
function makeApp(dir, version) {
  const app = path.join(dir, ...L.app);
  for (const d of ['server', 'public', 'desktop', 'assets']) fs.cpSync(path.join(ROOT, d), path.join(app, d), { recursive: true });
  fs.mkdirSync(path.dirname(path.join(dir, ...L.runs)), { recursive: true });
  fs.copyFileSync(process.execPath, path.join(dir, ...L.runs));
  fs.writeFileSync(path.join(app, 'package.json'), q({ version, type: 'module' }));
  fs.writeFileSync(path.join(app, 'files.txt'), '');
  fs.writeFileSync(path.join(app, 'files.txt'), listAll(dir).join('\n'));
}

const sent = []; // what the server tells the window
let proc;
let url;
let page;

before(async () => {
  if (ready.skip) return;
  for (const d of [HOME, REC, DATA]) fs.mkdirSync(d);
  makeApp(folder, '3.4.0');
  makeApp(path.join(tmp, 'next', NAME), '9.0.0');
  const file = path.join(tmp, WIN ? 'next.zip' : 'next.tar');
  execFileSync(WIN ? path.join(process.env.SystemRoot, 'System32', 'tar.exe') : 'tar', [...(WIN ? ['-a', '--options', 'zip:compression=store'] : []), '-cf', file, '-C', path.join(tmp, 'next'), NAME]);
  github.data = fs.readFileSync(file);
  github.sum = crypto.createHash('sha256').update(github.data).digest('hex'); // the app looks by itself soon after it starts
  await new Promise((r) => web.listen(0, '127.0.0.1', r));
  const port = await new Promise((r) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port: p } = s.address(); s.close(() => r(p)); }); });
  url = `http://localhost:${port}`;
  fs.writeFileSync(path.join(DATA, 'config.json'), q({ outputDir: REC, foldersConfirmed: true, streamlinkPath: path.join(ROOT, 'test', 'fixtures', 'fake-streamlink.mjs'), presets: [] }));
  proc = fork(path.join(root, 'server', 'index.js'), [], { execArgv: CAN_STOP, cwd: tmp, env: { ...process.env, KANDI_DESKTOP: '1', PORT: String(port), KANDI_DATA_DIR: DATA, KANDI_UPDATE_SITE: `http://127.0.0.1:${web.address().port}` }, stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
  proc.on('message', (m) => sent.push(m));
  for (let i = 0; i < 200 && !sent.some((m) => m.type === 'ready'); i++) await sleep(50);
  page = await openBrowser({ width: 1500, height: 950 });
  // What the app's window gives the page (desktop/preload.cjs), so the bar and its menu are there.
  await page.initScript(`window.kandi = {
    start: async () => ({ mac: false, menus: [{ label: 'Help', items: [{ label: 'Check for Updates', keys: '' }] }] }),
    run: () => window.askPage({ what: 'update' }), onAsk: (fn) => { window.askPage = fn; }, frame() {}, window() {}, answer() {}, shortcut() {},
  };
  { // counts what the page has saved in the settings
    const real = window.fetch;
    window.saved = 0;
    window.fetch = async (at, how) => { const r = await real(at, how); if (how?.method === 'PUT') window.saved++; return r; };
  }`);
});
after(async () => {
  await page?.close();
  if (proc) await stopTree(proc);
  web.closeAllConnections();
  web.close();
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

const post = (at, body = {}) => fetch(`${url}${at}`, { method: at === '/api/config' ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body: q(body) }).then((r) => r.json());
const status = () => fetch(`${url}/api/app`).then((r) => r.json());
const badge = () => page.evaluate(`(() => { const b = document.querySelector('#update-badge'); return b.getClientRects().length ? b.textContent : ''; })()`);
const title = () => page.evaluate(`document.querySelector('#dlg').open ? document.querySelector('#dlg-title').textContent : ''`);
const asks = (words) => page.waitFor(`document.querySelector('#dlg').open && document.querySelector('#dlg-title').textContent.includes(${q(words)})`, { what: `the window "${words}"`, timeout: 30000 });
const says = (words) => page.waitFor(`document.querySelector('#toasts').textContent.includes(${q(words)})`, { what: `the message "${words}"`, timeout: 30000 });
const shut = async (button) => { await page.click(button); await page.waitFor(`!document.querySelector('#dlg').open`); await sleep(60); };
/** Press Later or Never, and wait until that's saved: on a slow computer it could arrive in the middle of the next test. */
const answer = async (button) => {
  const before = await page.evaluate('window.saved');
  await shut(button);
  await page.waitFor(`window.saved > ${before}`, { what: 'the answer to be saved' });
};
const left = () => fs.readdirSync(HOME);

/** Every test starts with an app that was just opened, and a GitHub that works. */
beforeEach(async () => {
  if (ready.skip) return;
  await post('/api/app/cancel');
  await post('/api/config', { skippedUpdate: '', laterUpdate: '' });
  for (let i = 0; i < 100 && (await status()).phase === 'getting'; i++) await sleep(50);
  Object.assign(github, { version: '9.0', sum: crypto.createHash('sha256').update(github.data).digest('hex'), slow: false, down: false });
  await page.goto(`${url}/?${Date.now()}#settings`);
  await page.waitFor(`!document.querySelector('#update-panel').hidden && document.querySelector('#menus button')`, { what: 'the page' });
  await page.click('[data-pane="updates"]');
  github.asked.length = 0;
});

// ---- the tests ------------------------------------------------------------------

test('the button shows up by itself when there is a new version', ready, async () => {
  await page.waitFor(`document.querySelector('#update-badge').getClientRects().length`, { what: 'the button in the bar', timeout: 20000 });
  assert.equal(await badge(), 'Update to 9.0');
  assert.ok(!github.asked.some((f) => f.startsWith('kandicut-')), 'looking downloads nothing');
  assert.deepEqual(left(), [NAME]);
});

test('it says what\'s new, and closing it changes nothing', ready, async () => {
  await page.click('#update-badge');
  await asks('Update to KandiCUT 9.0?');
  assert.match(await page.evaluate(`document.querySelector('#dlg-body').textContent`), /You have 3\.4\.[^]*Dragging a video in/);
  await page.key('Escape');
  await page.waitFor(`!document.querySelector('#dlg').open`, { what: 'the window to close' });
  assert.deepEqual([(await status()).phase, github.asked.length, await badge()], ['', 0, 'Update to 9.0']);
});

test('Help → Check for Updates does the same, and two clicks ask once', ready, async () => {
  await page.click('#menus button');
  await page.click('#menus [data-run]');
  await asks('Update to KandiCUT 9.0?');
  await page.evaluate(`askPage({ what: 'update' })`);
  await answer('#dlg-cancel');
  await sleep(200);
  assert.equal(await title(), '', 'no second window waits behind it');
});

test('a release that had no file for this computer yet is looked at again', ready, async () => {
  github.sum = '';
  await post('/api/app/check');
  await page.waitFor(`document.querySelector('#update-badge').textContent === 'Update to 9.0'`);
  await page.click('#update-badge');
  await asks('KandiCUT 9.0 Is Out');
  await shut('#dlg-ok');
  github.sum = crypto.createHash('sha256').update(github.data).digest('hex');
  await page.click('#update-badge');
  await asks('Update to KandiCUT 9.0?');
  await answer('#dlg-cancel');
});

test('a damaged download is refused, says why, and can be tried again', ready, async () => {
  github.sum = '0'.repeat(64);
  await page.click('#update-badge');
  await asks('Update to');
  await page.click('#dlg-ok');
  await says("doesn't match its checksum");
  assert.deepEqual(left(), [NAME], 'nothing is left behind');
  assert.equal(await badge(), 'Update to 9.0');
  assert.ok(!sent.some((m) => m.type === 'swap'));
});

test('Cancel Update stops the download and cleans up', ready, async () => {
  github.slow = true;
  await page.click('#update-badge');
  await asks('Update to');
  await page.click('#dlg-ok');
  await asks('Getting KandiCUT 9.0');
  await page.key('Escape');
  await sleep(200);
  assert.match(await title(), /^Getting/, 'Escape doesn\'t cancel it by accident');
  assert.match(await badge(), /^Updating… \d+%$/);
  await shut('#dlg-cancel');
  for (let i = 0; i < 100 && (await status()).phase; i++) await sleep(50);
  assert.deepEqual([(await status()).phase, left()], ['', [NAME]]);
  assert.equal(await badge(), 'Update to 9.0');
});

test('your own files in the app\'s folder are named, and stay', ready, async () => {
  const mine = path.join(folder, 'Day 1.mp4');
  fs.writeFileSync(mine, 'the only copy');
  try {
    await page.click('#update-badge');
    await asks('Update to');
    await page.click('#dlg-ok');
    await says('Day 1.mp4');
    assert.equal(fs.readFileSync(mine, 'utf8'), 'the only copy');
    assert.ok(!github.asked.some((f) => f.startsWith('kandicut-')), 'not even downloaded');
  } finally { fs.rmSync(mine); }
});

test('no internet: it says so, and works again later', ready, async () => {
  github.down = true;
  await page.click('#update-badge');
  await asks('Update to');
  await page.click('#dlg-ok');
  await says('answered with an error');
  assert.equal((await status()).phase, '');
});

const quiet = () => page.evaluate(`document.querySelector('#update-badge').hidden`);
const again = async () => { // like opening the app again: the page only loads once in there
  await page.goto(`${url}/?${Date.now()}#settings`);
  await page.waitFor(`!document.querySelector('#update-panel').hidden && document.querySelector('#menus button')`, { what: 'the page' });
};

test('Never: quiet about that version, also after opening the app again, but not about the next', ready, async () => {
  await page.click('#update-badge');
  await asks('Update to KandiCUT 9.0?');
  assert.deepEqual(await page.evaluate(`['ok', 'cancel', 'other'].map((b) => document.querySelector('#dlg-' + b).textContent)`), ['Update', 'Later', 'Never']);
  await answer('#dlg-other');
  await page.waitFor(`document.querySelector('#update-badge').hidden`, { what: 'the button to go' });
  await post('/api/app/check'); // what happens every hour
  await sleep(200);
  assert.equal(await quiet(), true, 'nothing after looking again');
  await again();
  await sleep(300);
  assert.deepEqual([await quiet(), await title()], [true, ''], 'nothing after opening it again');
  await page.click('#menus button');
  await page.click('#menus [data-run]');
  await asks('Update to KandiCUT 9.0?'); // asked for it: it's still there
  await page.key('Escape');
  github.version = '9.1';
  await post('/api/app/check');
  await page.waitFor(`!document.querySelector('#update-badge').hidden && document.querySelector('#update-badge').textContent === 'Update to 9.1'`, { what: 'the next version' });
  github.version = '9.0'; // as the other tests expect it
  await post('/api/app/check');
});

test('Later: quiet until the app is opened again, and then it asks once by itself', ready, async () => {
  await page.click('#update-badge');
  await asks('Update to KandiCUT 9.0?');
  await answer('#dlg-cancel');
  await page.waitFor(`document.querySelector('#update-badge').hidden`, { what: 'the button to go' });
  await post('/api/app/check');
  await sleep(200);
  assert.deepEqual([await quiet(), await title()], [true, ''], 'the hourly look says nothing');
  await again();
  await asks('Update to KandiCUT 9.0?');
  await answer('#dlg-cancel');
  await post('/api/app/check');
  await sleep(300);
  assert.deepEqual([await quiet(), await title()], [true, ''], 'only once');
  await again();
  await asks('Update to KandiCUT 9.0?');
  await answer('#dlg-other');
  await again();
  await sleep(300);
  assert.equal(await title(), '', 'Never after Later ends it');
});

test('the button is next to the Help menu, and lower than the bar', ready, async () => {
  const [help, button, bar] = JSON.parse(await page.evaluate(`JSON.stringify(['#menus', '#update-badge', '#titlebar'].map((s) => { const b = document.querySelector(s).getBoundingClientRect(); return { left: b.left, right: b.right, height: b.height }; }))`));
  assert.ok(button.left >= help.right && button.left - help.right < 20, JSON.stringify([help, button]));
  assert.ok(button.height < bar.height - 8, JSON.stringify([button, bar]));
});

test('it looks when it starts and every hour, never more', () => {
  assert.equal(new AppUpdate({ root: tempDir('none'), version: '3.4.2', dataDir: tempDir('none') }).every, 3600e3);
});

test('Every Hour turns the looking off, and is kept', ready, async () => {
  await page.click('#update-on');
  for (let i = 0; i < 40 && JSON.parse(fs.readFileSync(path.join(DATA, 'config.json'), 'utf8')).appUpdates; i++) await sleep(50);
  assert.equal(JSON.parse(fs.readFileSync(path.join(DATA, 'config.json'), 'utf8')).appUpdates, false);
  await post('/api/config', { appUpdates: true });
});

test('during a capture the update waits; after it, one click restarts into it', ready, async () => {
  const { error } = await post('/api/capture/start', { event: 'Day 1', channelUrl: 'https://x.example/offline' }); // waits for the channel until it's stopped
  assert.equal(error, undefined);
  await page.click('#update-badge');
  await asks('Update to');
  await page.click('#dlg-ok');
  await asks('The Update Is Waiting'); // it had the progress open, and would restart by itself otherwise
  assert.match(await page.evaluate(`document.querySelector('#dlg-body').textContent`), /A capture is running \(Day 1/);
  await shut('#dlg-ok');
  assert.equal(await badge(), 'Restart to Update');
  assert.match((await post('/api/app/restart')).error, /A capture is running/, 'the server refuses too, whoever asks');
  assert.ok(!sent.some((m) => m.type === 'swap'));

  await post('/api/capture/stop');
  for (let i = 0; i < 200 && (await status()).busy; i++) await sleep(50);
  await page.click('#update-badge');
  await asks('Restart Now?');
  await shut('#dlg-ok');
  for (let i = 0; i < 100 && !sent.some((m) => m.type === 'swap'); i++) await sleep(50);
  const [swap, more] = sent.filter((m) => m.type === 'swap');
  assert.ok(swap && !more, 'the window is told once');
  const plan = JSON.parse(fs.readFileSync(swap.plan, 'utf8'));
  assert.deepEqual([plan.folder, plan.from, plan.version, plan.start], [folder, '3.4', '9.0', path.join(folder, ...L.start)]);
  for (const f of [swap.runtime, swap.script, plan.fresh]) assert.ok(fs.existsSync(f), f);
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version, '3.4.0', 'the app itself is untouched until it has closed');
  assert.deepEqual(page.errors.filter((e) => !/503|502/.test(e)), []);
});

/** Quit and open the app again, without the window that would install an update. */
async function reopen() {
  await stopTree(proc);
  const env = { ...process.env, KANDI_DESKTOP: '1', PORT: new URL(url).port, KANDI_DATA_DIR: DATA, KANDI_UPDATE_SITE: `http://127.0.0.1:${web.address().port}` };
  sent.length = 0;
  proc = fork(path.join(root, 'server', 'index.js'), [], { execArgv: CAN_STOP, cwd: tmp, env, stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
  proc.on('message', (m) => sent.push(m));
  for (let i = 0; i < 200 && !sent.some((m) => m.type === 'ready'); i++) await sleep(50);
  await page.goto(`${url}/?again${Date.now()}#settings`);
  await page.click('[data-pane="updates"]');
  await page.waitFor(`!document.querySelector('#update-panel').hidden`);
}

test('an update that was ready is still there after another start, and closing the app can install it', ready, async () => {
  await reopen();
  assert.equal(await badge(), 'Restart to Update');
  assert.equal(sent.filter((m) => m.type === 'update-ready' && fs.existsSync(m.plan)).length, 1, 'the window knows it too');
  assert.equal(left().length, 2);
});

test('with the newest version, checking says so', ready, async () => {
  // The update that's ready was made for another version of the app, like after a new download.
  const state = path.join(DATA, 'app-update.json');
  fs.writeFileSync(state, q({ ...JSON.parse(fs.readFileSync(state, 'utf8')), from: '3.3' }));
  await reopen();
  github.version = '3.4';
  assert.equal(await badge(), '');
  await page.click('#update-now');
  await says('You have the newest version, 3.4.');
  assert.equal(await title(), '');
  for (let i = 0; i < 200 && left().length > 1; i++) await sleep(100);
  assert.deepEqual(left(), [NAME], 'an update that no longer fits is tidied up');
});
