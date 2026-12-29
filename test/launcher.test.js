// KandiCUT.exe on Windows (desktop/launcher.cs), built and started for real: the splash screen comes before the app and
// goes when its window is there, and updates, scripts and tests get the app itself. Its windows open off the screen.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { buildLauncher } from '../scripts/desktop-package.mjs';
import { programTarget } from '../scripts/package.mjs';
import { opener, relaunchWith } from '../desktop/logic.mjs';
import { ROOT, sleep, tempDir } from './helpers/harness.js';

const only = { skip: process.platform !== 'win32' && 'Windows only' };
const tmp = tempDir('launcher ünï'); // with a space, and letters that aren't English
const asNode = path.join(tmp, 'as node'); // there the app is Node, which takes a script like Electron does
const asApp = path.join(tmp, 'as app'); // there it's a window: fixtures/splash-app.cs
const exe = (dir) => path.join(dir, 'KandiCUT.exe');
const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(kandi_|electron_)/i.test(k)));
let count = 0;

/** Node as a program with windows, like Electron is: a console program would open an empty console on the screen. */
function windowed(data) {
  const at = data.readUInt32LE(0x3c) + 0x5c; // "Subsystem" in the header: 3 is a console, 2 is windows
  assert.equal(data.readUInt16LE(at), 3);
  data.writeUInt16LE(2, at);
  return data;
}

before(() => {
  if (only.skip) return;
  for (const d of [asNode, asApp]) fs.mkdirSync(d, { recursive: true });
  buildLauncher(exe(asNode));
  fs.copyFileSync(exe(asNode), exe(asApp));
  fs.writeFileSync(path.join(asNode, 'KandiCUT-app.exe'), windowed(fs.readFileSync(process.execPath)));
  execFileSync(path.join(process.env.SystemRoot, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'), ['/nologo', '/target:winexe', '/platform:x64', `/out:${path.join(asApp, 'KandiCUT-app.exe')}`, '/r:System.Drawing.dll', '/r:System.Windows.Forms.dll', path.join(ROOT, 'test', 'fixtures', 'splash-app.cs')]);
  for (const f of ['ffmpeg.dll', 'icudtl.dat', 'dxcompiler.dll', 'notes.txt']) fs.writeFileSync(path.join(asApp, f), 'x'.repeat(1000));
});
after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 }));

/** Open the pretend app like a click does. `said()`: what the splash wrote down; `app()`: what the app did. */
function open(env = {}, dir = asApp) {
  const log = path.join(tmp, `log ${++count}`);
  const read = (f) => { try { return fs.readFileSync(f, 'utf8').trim().split('\n'); } catch { return []; } };
  const from = Date.now();
  const proc = spawn(exe(dir), [], { stdio: 'ignore', env: { ...clean, KANDI_DATA_DIR: tmp, KANDI_SPLASH_LOG: log, APP_WAIT: '700', APP_LIFE: '1500', ...env } });
  const gone = new Promise((r) => proc.once('exit', (code) => r({ code, ms: Date.now() - from })));
  const until = async (check, what) => { for (let i = 0; !check(); i++) { if (i > 300) throw new Error(`timed out waiting for ${what}`); await sleep(50); } };
  const close = async () => { fs.writeFileSync(`${log}.close`, ''); await until(() => read(`${log}.app`).includes('closed'), 'the app to close'); };
  return { proc, gone, log, until, close, said: () => read(log), app: () => read(`${log}.app`) };
}

test('it is a small program for 64-bit Windows', only, () => {
  const data = fs.readFileSync(exe(asNode));
  assert.equal(programTarget(data), 'win32-x64');
  assert.ok(data.length < 1e6, `${data.length} bytes`);
});

test('a script runs as if it were the app: arguments, output and exit code', only, () => {
  const args = ['-e', 'console.log(JSON.stringify(process.argv.slice(1))); console.error("oh no"); process.exit(7)', 'a b', 'say "hi"', 'Ünï', 'C:\\with\\', ''];
  const log = path.join(tmp, 'script');
  const r = spawnSync(exe(asNode), args, { encoding: 'utf8', timeout: 30000, env: { ...clean, ELECTRON_RUN_AS_NODE: '1', KANDI_SPLASH_LOG: log } });
  assert.deepEqual([r.status, JSON.parse(r.stdout), r.stderr.trim()], [7, args.slice(2), 'oh no']);
  assert.ok(!fs.existsSync(log), 'no splash screen');
});

test('hidden, as the release checks start it: no splash screen, and the exit code comes through', only, () => {
  const log = path.join(tmp, 'hidden');
  const r = spawnSync(exe(asNode), ['-e', 'console.log("log"); process.exit(3)'], { encoding: 'utf8', timeout: 30000, env: { ...clean, KANDI_HIDDEN: '1', KANDI_SPLASH_LOG: log } });
  assert.deepEqual([r.status, r.stdout.trim(), fs.existsSync(log)], [3, 'log', false]);
});

test('without the app next to it, it says so', only, () => {
  const alone = path.join(tmp, 'alone');
  fs.mkdirSync(alone);
  fs.copyFileSync(exe(asNode), exe(alone));
  const r = spawnSync(exe(alone), [], { encoding: 'utf8', timeout: 30000, env: { ...clean, KANDI_HIDDEN: '1' } });
  assert.equal(r.status, 1);
  assert.ok(r.stderr.trim(), 'a reason');
});

test('a click: the splash screen first, then the app, and it goes when the window is there', only, async () => {
  const a = open({ APP_LIFE: '' });
  await a.until(() => a.said().length, 'the splash screen');
  assert.match(a.said()[0], /^shown /);
  await a.until(() => a.said().includes('started'), 'the app to be started');
  assert.ok(!a.app().includes('window') && !a.said().includes('done'), 'it stays while the app is loading');
  const { code } = await a.gone;
  assert.deepEqual([code, a.said().slice(1), a.app()], [0, ['started', 'done'], ['app 1', 'window']], 'only the app is left, and it knows about the splash screen');
  assert.ok(fs.statSync(`${a.log}.png`).size > 5000, 'something is drawn');
  await a.close();
});

test('clicked again while the window is open: no splash screen', only, async () => {
  const a = open({ APP_LIFE: '' });
  await a.gone;
  const b = open({ APP_EXIT: '1', APP_WAIT: '0' });
  assert.equal((await b.gone).code, 0);
  assert.ok(!a.app().includes('closed'), 'the first one is still open');
  await b.until(() => b.app().length, 'the app, which brings its window to the front');
  assert.deepEqual(b.said(), []);
  await a.close();
});

test('an app that stops right away takes the splash screen with it', only, async () => {
  const a = open({ APP_EXIT: '5', APP_WAIT: '300' });
  assert.equal((await a.gone).code, 5, a.said().join()); // it once said "Process has exited", if the app went at a bad moment
  assert.deepEqual(a.said().slice(1), ['started', 'done']);
});

test('after an update it stays until the app closes, because the update watches it', only, async () => {
  const a = open({ KANDI_UPDATED: path.join(tmp, 'updated') });
  assert.equal((await a.gone).code, 0);
  assert.equal(a.app().at(-1), 'closed');
  assert.ok(a.said().includes('done'), 'the splash screen went');
});

test('a slow disk: what every start needs is read first, and nothing else', only, async () => {
  const a = open({ KANDI_SPLASH_SLOW: '1', APP_LIFE: '300' });
  await a.gone;
  const said = a.said();
  assert.deepEqual(said.filter((l) => l.startsWith('read ')), ['read KandiCUT-app.exe', 'read ffmpeg.dll', 'read icudtl.dat']);
  assert.ok(said.indexOf('read icudtl.dat') < said.indexOf('started'));
  await a.until(() => a.app().includes('closed'), 'the app to close');
});

test('the splash screen has the colors of the theme, or the usual ones', only, async () => {
  const file = path.join(tmp, 'window', 'splash.txt');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  for (const [text, color] of [['#fffaf6 #2e2019', '#FFFAF6'], ['no colors', '#202227']]) {
    fs.writeFileSync(file, text);
    const a = open({ APP_EXIT: '1', APP_WAIT: '0' });
    assert.equal((await a.gone).code, 1, 'the app\'s own exit code');
    assert.deepEqual(a.said(), [`shown ${color}`, 'started', 'done'], 'and no message, although the app closed at once');
  }
});

test('it also finds the app in app/, and reads its big files there', only, async () => {
  const top = path.join(tmp, 'apart');
  fs.cpSync(asApp, path.join(top, 'app'), { recursive: true });
  fs.renameSync(path.join(top, 'app', 'KandiCUT.exe'), exe(top));
  fs.writeFileSync(path.join(top, 'wrong.dll'), 'x');
  const a = open({ KANDI_SPLASH_SLOW: '1' }, top);
  assert.equal((await a.gone).code, 0);
  assert.deepEqual(a.said().filter((l) => l.startsWith('read ')), ['read KandiCUT-app.exe', 'read ffmpeg.dll', 'read icudtl.dat']);
  await a.until(() => a.app().includes('closed'), 'the app to close');
});

test('shortcuts and restarts open KandiCUT.exe, not the app behind it', () => {
  const there = () => true;
  assert.equal(opener('F:\\K\\KandiCUT-app.exe', { platform: 'win32', exists: there }), 'F:\\K\\KandiCUT.exe');
  const apart = (f) => f === 'F:\\K\\KandiCUT.exe';
  assert.equal(opener('F:\\K\\app\\KandiCUT-app.exe', { platform: 'win32', exists: apart }), 'F:\\K\\KandiCUT.exe', 'with the app in app/');
  assert.equal(opener('F:\\K\\other\\KandiCUT-app.exe', { platform: 'win32', exists: apart }), 'F:\\K\\other\\KandiCUT-app.exe');
  assert.equal(opener('F:\\K\\electron.exe', { platform: 'win32', exists: () => false }), 'F:\\K\\electron.exe');
  for (const platform of ['darwin', 'linux']) assert.equal(opener('/k/kandicut-app', { platform, exists: there }), '/k/kandicut-app');
});

test('a restart goes through the splash screen on Windows, and keeps the options it was started with elsewhere', () => {
  assert.deepEqual(relaunchWith('F:\\K\\KandiCUT.exe', 'win32'), [{ execPath: 'F:\\K\\KandiCUT.exe' }]);
  for (const platform of ['darwin', 'linux']) assert.deepEqual(relaunchWith('/k/kandicut-app', platform), [], 'Electron repeats --no-sandbox by itself then');
});
