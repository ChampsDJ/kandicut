// The app with its own window: how the server and the window talk, what the
// window allows, and how the app is put together for each system. The finished
// app itself is started and checked by `npm run package`.

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import zlib from 'node:zlib';
import { fork, execFileSync } from 'node:child_process';
import { beingUpdated, blink, electronLanguage, frameColors, isOwnPage, isWebLink, mayOpen, opener, quitQuestion, repairShortcut, savedBounds, showProgress, statusOf, tutorialsLink } from '../desktop/logic.mjs';
import { overallProgress } from '../server/desktop.js';
import { ideaIssueLink, ideaLink, issueLink, reportLink, systemDetails } from '../public/js/links.js';
import { sizeFactor } from '../public/js/themes.js';
import { DESKTOP_FILES, LINUX_START, appPackageJson, icns, infoPlist, macApp, trimElectron } from '../scripts/desktop-package.mjs';
import { isProgram } from '../scripts/package.mjs';
import { desktopEntry } from '../scripts/shortcut-files.mjs';
import { readZip } from '../server/zip.js';
import { makeZip } from './helpers/zip.js';
import { writeTarGz } from '../scripts/tar.mjs';
import { FFMPEG, FFPROBE, ROOT, makeClip, needsMedia, sleep, tempDir } from './helpers/harness.js';

const WIN = process.platform === 'win32';
const tmp = tempDir('desktop-test');
after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

// ---- the window's rules ----------------------------------------------------------

test('only the app\'s own page opens in the window; web links go to the browser', () => {
  const page = 'http://localhost:4545/';
  assert.ok(isOwnPage('http://localhost:4545/#cut', page));
  for (const url of ['http://localhost:4546/', 'https://localhost:4545/', 'http://localhost:4545.evil.test/', 'file:///C:/x', 'nonsense']) assert.ok(!isOwnPage(url, page), url);
  assert.ok(isWebLink('https://www.neonpicnic.example/day-2/'));
  for (const url of ['file:///C:/Windows/System32/calc.exe', 'ms-settings:', 'javascript:alert(1)', '']) assert.ok(!isWebLink(url), url);
});

test('the only emails that may be started are the report and an idea, with their subject', () => {
  const link = reportLink('3.4.2');
  const url = new URL(link);
  assert.deepEqual([url.protocol, url.pathname, url.searchParams.get('subject')], ['mailto:', 'webdev@champsentertainment.com', 'KandiCUT 3.4.2: Problem Report']);
  assert.ok(mayOpen(link, '3.4.2') && mayOpen('https://github.com/ChampsDJ/kandicut', '3.4.2'));
  const idea = new URL(ideaLink());
  assert.deepEqual([idea.pathname, idea.searchParams.get('subject')], ['webdev@champsentertainment.com', 'KandiCUT: Add-On Idea']);
  assert.ok(mayOpen(ideaLink(), '3.4.2') && mayOpen(ideaIssueLink(), '3.4.2'));
  for (const other of [`${ideaLink()}&attach=C:/secret.txt`, `${link}&attach=C:/secret.txt`, 'mailto:someone@else.test', 'file:///C:/x']) assert.ok(!mayOpen(other, '3.4.2'), other);
});

test('a GitHub issue starts with the versions, and nothing about whoever writes it', () => {
  const state = { version: '4.0', platform: { os: 'win32', home: 'C:/Users/Mossy' }, config: { outputDir: 'C:/Users/Mossy/Videos' }, tools: { streamlink: { ok: true, version: '8.1', bin: 'C:/Users/Mossy/streamlink.exe' }, ytdlp: { ok: false, bin: 'x' }, ffmpeg: { ok: true, version: '9.1' } } };
  const details = systemDetails(state);
  assert.equal(details, 'KandiCUT 4.0\nWindows\nstreamlink 8.1\nyt-dlp not working\nffmpeg 9.1');
  const link = issueLink(details);
  assert.ok(mayOpen(link, '4.0') && !link.includes('Mossy'));
  assert.ok(new URL(link).searchParams.get('body').endsWith(details), 'also with the line breaks');
  assert.equal(systemDetails({}), 'KandiCUT', 'before anything is known');
});

test('the window only takes real colors, and shortcuts open the program with the splash screen', () => {
  assert.deepEqual(frameColors({ color: '#1C1F26', symbolColor: '#ffffff', more: 1 }), { color: '#1C1F26', symbolColor: '#ffffff' });
  for (const bad of [undefined, {}, { color: 'red', symbolColor: '#ffffff' }, { color: '#1c1f26;x', symbolColor: '#ffffff' }]) assert.equal(frameColors(bad), null);
  const at = (program, ...there) => opener(program, { platform: 'win32', exists: (f) => there.includes(f) });
  assert.equal(at('D:\\K\\app\\KandiCUT-app.exe', 'D:\\K\\KandiCUT.exe'), 'D:\\K\\KandiCUT.exe');
  assert.equal(at('D:\\K\\KandiCUT-app.exe', 'D:\\K\\KandiCUT.exe'), 'D:\\K\\KandiCUT.exe');
  assert.equal(at('D:\\K\\electron.exe', 'D:\\KandiCUT.exe'), 'D:\\K\\electron.exe', 'never one from somewhere else');
  assert.equal(opener('/opt/k/kandicut-app', { platform: 'linux', exists: () => true }), '/opt/k/kandicut-app');
});

test('the Help menu: what to read first, then About and Check for Updates', () => {
  const main = fs.readFileSync(path.join(ROOT, 'desktop', 'main.mjs'), 'utf8');
  const help = main.slice(main.indexOf("label: 'Help'"), main.indexOf('/** What the page may ask'));
  const labels = [...help.replaceAll("\\'", '’').matchAll(/label: '([^']*)'|^\s*(LINE),$|\[(about)\]/gm)].map((m) => m[1] ?? m[2] ?? m[3]);
  assert.deepEqual(labels, ['Help', 'Tutorials', 'What’s New', 'Report a Problem', 'LINE', 'about', 'Check for Updates']);
});

test('Tutorials opens the ones of this version, also when there are newer ones', () => {
  assert.equal(tutorialsLink('3.10', true), 'https://github.com/ChampsDJ/kandicut/tree/v3.10/docs/tutorials');
  assert.equal(tutorialsLink('3.10', false), 'https://github.com/ChampsDJ/kandicut/tree/main/docs/tutorials');
});

test('a Start menu shortcut to a copy that is gone gets the running one, any other is left alone', () => {
  const run = (target, there) => {
    const wrote = [];
    const shell = { readShortcutLink: () => { if (!target) throw new Error('not a shortcut'); return { target }; }, writeShortcutLink: (...a) => { wrote.push(a); return true; } };
    return [repairShortcut('/menu/K.lnk', '/new/K.exe', { shell, exists: (f) => there.includes(f) }), wrote.map(([link, how, { target: to, icon }]) => [link, how, to, icon])];
  };
  assert.deepEqual(run('/old/K.exe', ['/menu/K.lnk']), [true, [['/menu/K.lnk', 'update', '/new/K.exe', '/new/K.exe']]]);
  assert.deepEqual(run('/old/K.exe', ['/menu/K.lnk', '/old/K.exe']), [false, []], 'the other copy is still there');
  assert.deepEqual(run('/old/K.exe', []), [false, []], 'never makes one');
  assert.deepEqual(run(null, ['/menu/K.lnk']), [false, []], 'broken');
});

test('opening the app while its update is put in place waits for that, but never for another program', () => {
  const state = { work: 'w', helper: { pid: 7, at: 1000 } };
  const alive = (pid) => pid === 7;
  assert.equal(beingUpdated(state, { now: 2000, alive }), 'w');
  assert.equal(beingUpdated(state, { now: 2000, alive: () => false }), '');
  assert.equal(beingUpdated(state, { now: 1000 + 6 * 60000, alive }), '', 'after a restart of the computer the number can be anyone\'s');
  for (const none of [{}, null, { work: 'w' }]) assert.equal(beingUpdated(none, { now: 2000, alive }), '');
});

test('quitting asks first only while something is running', () => {
  assert.match(quitQuestion({ capturing: true, working: true }).message, /Capture Is Running/);
  assert.match(quitQuestion({ capturing: false, working: true }).message, /Job Is Still Running/);
  assert.match(quitQuestion({ held: ['The page is being published'] }).detail, /^The page is being published\. That's finished first/);
  assert.equal(quitQuestion({ capturing: false, working: false }), null);
});

test('a server the app didn\'t start is followed through its state', () => {
  const s = (capture, jobs) => statusOf({ captures: capture ? [{ status: 'idle' }, { status: capture }] : [], jobs });
  assert.deepEqual(s('idle', [{ status: 'done', type: 'cut' }, { status: 'running', type: 'loudness' }]), { capturing: false, working: false, held: [] });
  assert.equal(s('waiting', []).capturing, true);
  assert.equal(s('idle', [{ status: 'running', type: 'loudness' }, { status: 'queued', type: 'cut' }]).working, true);
});

test('nothing the app loads depends on how it was started', () => {
  const seen = new Set();
  const visit = (file) => {
    if (seen.has(file)) return;
    seen.add(file);
    const text = fs.readFileSync(file, 'utf8');
    assert.ok(!text.includes('process.argv'), `${path.relative(ROOT, file)} looks at process.argv`);
    for (const [, from] of text.matchAll(/^import .* from '(\.[^']+)'/gm)) {
      const next = path.resolve(path.dirname(file), from);
      assert.match(path.relative(ROOT, next).replaceAll('\\', '/'), DESKTOP_FILES, 'it is in the download');
      visit(next);
    }
  };
  visit(path.join(ROOT, 'desktop', 'main.mjs'));
  assert.ok(seen.size >= 4);
});

test('three sizes, and nothing in between', () => {
  const [small, normal, large] = ['small', 'normal', 'large'].map(sizeFactor);
  assert.ok(small < 1 && small > 0.8 && normal === 1 && large > 1 && large < 1.25);
  for (const odd of ['huge', '__proto__', undefined, 5]) assert.equal(sizeFactor(odd), 1, String(odd));
});

test('the window remembers its size, and ignores nonsense', () => {
  assert.deepEqual(savedBounds({ x: -5000, y: 0, width: 1200.4, height: 800 }), { width: 1200, height: 800 });
  for (const bad of [null, {}, { width: 10, height: 10 }, { width: 'x', height: 900 }]) assert.deepEqual(savedBounds(bad), { width: 1500, height: 950 });
});

// ---- the server as the window's child --------------------------------------------

const freePort = () => new Promise((r) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });

const started = new Set(); // a test that fails must not leave its server behind
after(() => { for (const p of started) p.kill(); });

/** Start the server the way desktop/main.mjs does. */
async function asDesktop({ config = {}, port, env = {}, addon } = {}) {
  const data = fs.mkdtempSync(path.join(tmp, 'data-'));
  if (addon) fs.cpSync(addon, path.join(data, 'addons', 'roof'), { recursive: true });
  fs.writeFileSync(path.join(data, 'config.json'), JSON.stringify({ outputDir: data, ffmpegPath: FFMPEG || 'none', ffprobePath: FFPROBE || 'none', streamlinkPath: 'none', ...config }));
  port ||= await freePort();
  const proc = fork(path.join(ROOT, 'server', 'index.js'), [], { env: { ...process.env, KANDI_DESKTOP: '1', PORT: String(port), KANDI_DATA_DIR: data, KANDI_ADDONS_DIR: path.join(data, 'addons'), ...env }, stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
  started.add(proc);
  proc.once('exit', () => started.delete(proc));
  const got = [];
  proc.on('message', (m) => got.push(m));
  const exited = new Promise((r) => proc.once('exit', r));
  const message = async (check, what) => {
    for (let i = 0; i < 400; i++) { const m = got.find(check); if (m) return m; await sleep(25); }
    throw new Error(`no message: ${what}`);
  };
  const api = async (url, body) => {
    const res = await fetch(`http://localhost:${port}${url}`, body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { status: res.status, json: await res.json() };
  };
  return { proc, data, port, got, exited, message, api };
}

test('Browse… opens the window\'s own picker, one at a time', async () => {
  const d = await asDesktop();
  try {
    await d.message((m) => m.type === 'ready', 'ready');
    const first = d.api('/api/pick-folder', { start: path.join(d.data, 'not', 'there') });
    const ask = await d.message((m) => m.type === 'pick', 'the picker');
    assert.deepEqual([ask.kind, ask.start], ['folder', d.data], 'starts in the nearest folder that exists');
    assert.match((await d.api('/api/pick-image', {})).json.error, /already open/);
    d.proc.send({ type: 'picked', id: ask.id, path: '/chosen' });
    assert.deepEqual((await first).json, { path: '/chosen' });

    for (const [answer, check] of [[{ path: null }, (r) => assert.deepEqual(r.json, { path: null })], [{ error: 'boom' }, (r) => assert.match(r.json.error, /boom/)]]) {
      d.got.length = 0;
      const next = d.api('/api/pick-image', {});
      const { id, kind } = await d.message((m) => m.type === 'pick', 'the next picker');
      assert.equal(kind, 'image');
      d.proc.send({ type: 'picked', id, ...answer });
      check(await next);
    }
  } finally {
    d.proc.send({ type: 'quit' });
    assert.equal(await d.exited, 0, 'quits when the window says so');
  }
});

test('files go to the bin through the window, and for good only when somebody says so', async () => {
  const d = await asDesktop();
  try {
    await d.message((m) => m.type === 'ready', 'ready');
    const file = path.join(d.data, 'Neon-1.ts');
    fs.writeFileSync(file, 'x');
    const del = (more) => d.api('/api/files/delete', { folder: 'recordings', name: 'Neon-1.ts', confirm: true, ...more });
    let answer = del();
    let ask = await d.message((m) => m.type === 'trash', 'the question to the window');
    assert.equal(ask.file, file);
    d.proc.send({ type: 'trashed', id: ask.id, error: 'too large' });
    assert.deepEqual((await answer).json, { stays: 'Neon-1.ts', why: 'too large' });
    assert.ok(fs.existsSync(file), 'never for good by itself');
    d.got.length = 0;
    answer = del();
    ask = await d.message((m) => m.type === 'trash', 'the question to the window');
    fs.rmSync(file); // what the window does
    d.proc.send({ type: 'trashed', id: ask.id, error: '' });
    assert.deepEqual((await answer).json, { deleted: 'Neon-1.ts', trashed: true });
    fs.writeFileSync(file, 'x');
    assert.deepEqual((await del({ forGood: true })).json, { deleted: 'Neon-1.ts' });
    assert.equal(fs.existsSync(file), false);
  } finally { d.proc.send({ type: 'quit' }); await d.exited; }
});

test('what an add-on is in the middle of is finished before the app closes', async () => {
  const d = await asDesktop({ addon: path.join(ROOT, 'test', 'fixtures', 'addon') });
  await d.message((m) => m.type === 'ready', 'ready');
  await d.api('/api/addons/roof/busy', { on: true });
  const status = await d.message((m) => m.type === 'status' && m.held.length, 'that something is held');
  assert.match(quitQuestion(status).detail, /^The roof is being painted\. /);
  d.proc.send({ type: 'quit' });
  await sleep(700);
  assert.equal(d.proc.exitCode, null, 'it waits');
  await d.api('/api/addons/roof/busy', { on: false }).catch(() => {}); // the answer may not make it anymore
  assert.equal(await d.exited, 0);
});

test('the icon only blinks when nobody is looking', () => {
  const win = (focused, gone = false) => { const w = { calls: [], isDestroyed: () => gone, isFocused: () => focused, flashFrame: (on) => w.calls.push(on) }; return w; };
  const [away, here, closed] = [win(false), win(true), win(false, true)];
  assert.deepEqual([blink(away), blink(here), blink(closed), blink(null)], [true, false, false, false]);
  assert.deepEqual([away.calls, here.calls, closed.calls], [[true], [], []]);
  const main = fs.readFileSync(path.join(ROOT, 'desktop', 'main.mjs'), 'utf8');
  assert.match(main, /win\.on\('focus', \(\) => win\.flashFrame\(false\)\)/, 'and stops once you do');
  assert.doesNotMatch(main, /\bNotification\b/, 'nothing goes through the system');
});

test('one bar for everything that is going on, and a new one after that', () => {
  const far = overallProgress();
  const job = (id, status, progress = 0, type = 'cut') => ({ id, status, progress, type });
  assert.equal(far([]), -1);
  assert.equal(far([job(1, 'running', 0.5, 'loudness')]), -1, 'reading the sound is not something to wait for');
  assert.equal(far([job(2, 'running'), job(3, 'queued')]), 0);
  assert.equal(far([job(2, 'running', 0.5), job(3, 'queued')]), 0.25);
  assert.equal(far([job(2, 'done', 1), job(3, 'running')]), 0.5);
  assert.equal(far([job(3, 'running', 0.5)]), 0.75, 'also when the finished one was cleared');
  assert.equal(far([job(3, 'running', 0.5), job(4, 'queued')]), 0.5);
  assert.equal(far([job(3, 'running', 0.5), job(4, 'canceled')]), 0.75, 'a canceled one no longer counts');
  assert.equal(far([job(3, 'failed', 0.5)]), -1);
  assert.equal(far([job(3, 'failed', 0.5), job(5, 'running', 0.1)]), 0.1, 'and starts again');
});

test('the icon shows it, and nothing afterward', () => {
  const win = { calls: [], isDestroyed: () => false, setProgressBar: (...a) => win.calls.push(a) };
  for (const p of [0, 0.4, 1, -1]) showProgress(win, p);
  assert.deepEqual(win.calls, [[2, { mode: 'indeterminate' }], [0.4, { mode: 'normal' }], [1, { mode: 'normal' }], [-1]]);
  showProgress(null, 0.5);
  showProgress({ isDestroyed: () => true }, 0.5);
});

test('an export tells the window how far it is, and when it is done', needsMedia, async () => {
  const d = await asDesktop({ config: { ffmpegPath: path.join(ROOT, 'test', 'fixtures', 'slow-ffmpeg.mjs') }, env: { REAL_FFMPEG: FFMPEG } });
  try {
    await d.message((m) => m.type === 'ready', 'ready');
    makeClip(path.join(d.data, 'Neon-72.mp4'), { seconds: 5 });
    await d.api('/api/export', { source: 'Neon-72.mp4', segments: [{ name: 'A', start: 0, end: 2, filename: 'a.mp4' }, { name: 'B', start: 2, end: 4, filename: 'b.mp4' }] });
    await d.message((m) => m.type === 'status' && m.progress === 0, 'that it started');
    await d.message((m) => m.type === 'status' && m.progress >= 0.5 && m.progress < 1, 'that the first one is done');
    await d.message((m) => m.type === 'status' && !m.working && m.progress === -1 && d.got.indexOf(m) > d.got.findIndex((x) => x.progress >= 0.5), 'the end');
    const bar = d.got.filter((m) => m.type === 'status' && m.progress >= 0).map((m) => m.progress);
    assert.deepEqual(bar, [...bar].sort((a, b) => a - b), 'never back');
  } finally {
    d.proc.send({ type: 'quit' });
    await d.exited;
  }
});

test('a notification makes the icon blink, and a watch list keeps the computer awake', async () => {
  const d = await asDesktop({ config: { preset: 'Any Show', presets: [{ name: 'Any Show', settings: {} }], watch: { on: true, list: [{ name: 'a', url: 'http://127.0.0.1:1/a' }] } } });
  try {
    await d.message((m) => m.type === 'ready', 'ready');
    await d.api('/api/notify/try', {});
    await d.message((m) => m.type === 'blink', 'the icon to blink');
    await sleep(5500);
    assert.equal(d.got.filter((m) => m.type === 'blink').length, 2, 'once more, when you had time to go to another window');
    const status = await d.message((m) => m.type === 'status' && m.watching, 'the watch list');
    assert.equal(status.capturing, false, 'quitting asks nothing for it');
  } finally {
    d.proc.send({ type: 'quit' });
    assert.equal(await d.exited, 0);
  }
});

test('quitting during a capture keeps the recording, on every system', needsMedia, async () => {
  const stream = path.join(tmp, 'stream.ts');
  makeClip(stream, { seconds: 60, format: 'mpegts' });
  const d = await asDesktop({ config: { streamlinkPath: path.join(ROOT, 'test', 'fixtures', 'fake-streamlink.mjs'), autoRemux: true, captureName: 'Neon-{number}' }, env: { FAKE_STREAM_TS: stream } });
  await d.message((m) => m.type === 'ready', 'ready');
  await d.api('/api/capture/start', { event: '70', channelUrl: 'https://fake.test/slow' });
  await d.message((m) => m.type === 'status' && m.capturing, 'that a capture is running');
  const file = path.join(d.data, 'Neon-70.ts');
  for (let i = 0; i < 200 && !(fs.existsSync(file) && fs.statSync(file).size); i++) await sleep(50);
  d.proc.send({ type: 'quit' });
  assert.equal(await d.exited, 0);
  const { size } = fs.statSync(file);
  assert.ok(size > 0);
  await sleep(500);
  assert.equal(fs.statSync(file).size, size, 'streamlink stopped too');
  assert.ok(!fs.existsSync(path.join(d.data, 'Neon-70.mp4')), 'no convert was started on the way out');
});

test('exports waiting behind the audio analysis count as work', needsMedia, async () => {
  const d = await asDesktop({ config: { ffmpegPath: path.join(ROOT, 'test', 'fixtures', 'slow-ffmpeg.mjs') }, env: { REAL_FFMPEG: FFMPEG } });
  try {
    await d.message((m) => m.type === 'ready', 'ready');
    makeClip(path.join(d.data, 'Neon-71.mp4'), { seconds: 5 });
    await d.api('/api/loudness', { file: 'Neon-71.mp4' });
    const { json } = await d.api('/api/export', { source: 'Neon-71.mp4', segments: [{ name: 'A', start: 0, end: 4, filename: 'a_vol71.mp4' }] });
    await d.message((m) => m.type === 'status' && m.working, 'that work is waiting');
    const jobs = (await d.api('/api/state')).json.jobs;
    assert.equal(jobs.find((j) => j.id === json[0].id).status, 'queued', 'still behind the analysis');
  } finally {
    d.proc.send({ type: 'quit' });
    await d.exited;
  }
});

test('if the window crashes, the server doesn\'t stay behind', async () => {
  const d = await asDesktop();
  await d.message((m) => m.type === 'ready', 'ready');
  d.proc.disconnect();
  assert.equal(await d.exited, 0);
});

test('when KandiCUT already runs, the window is told instead of failing', async () => {
  const first = await asDesktop();
  await first.message((m) => m.type === 'ready', 'ready');
  const second = await asDesktop({ port: first.port });
  await second.message((m) => m.type === 'port-in-use', 'that the port is taken');
  assert.equal(await second.exited, 0);
  assert.equal((await first.api('/api/state')).status, 200, 'the first one is still fine');
  first.proc.send({ type: 'quit' });
  await first.exited;
});

// ---- putting the app together ----------------------------------------------------

const PLIST = `<plist><dict>${['CFBundleDisplayName', 'CFBundleName', 'CFBundleIdentifier', 'CFBundleIconFile', 'CFBundleShortVersionString', 'CFBundleVersion', 'LSApplicationCategoryType', 'CFBundleExecutable'].map((k) => `\n\t<key>${k}</key>\n\t<string>Electron</string>`).join('')}
\t<key>ElectronAsarIntegrity</key>
\t<dict>
\t\t<key>Resources/default_app.asar</key>
\t\t<dict>
\t\t\t<key>hash</key>
\t\t\t<string>abc</string>
\t\t</dict>
\t</dict>
\t<key>NSCameraUsageDescription</key>
\t<string>This app needs access to the camera</string>
\t<key>LSMinimumSystemVersion</key>
\t<string>13.0</string>
</dict></plist>`;

test('the Mac app gets our name, and none of Electron\'s permissions', () => {
  const xml = infoPlist(PLIST, '2.0.0');
  assert.match(xml, /<key>CFBundleName<\/key>\s*<string>KandiCUT</);
  assert.match(xml, /<key>CFBundleVersion<\/key>\s*<string>2\.0\.0</);
  assert.match(xml, /<key>CFBundleExecutable<\/key>\s*<string>Electron</, 'the program keeps its name');
  assert.match(xml, /<key>LSMinimumSystemVersion<\/key>\s*<string>13\.0</);
  assert.doesNotMatch(xml, /Camera|AsarIntegrity|default_app/);
  assert.equal(xml.match(/<dict>/g).length, xml.match(/<\/dict>/g).length);
  assert.throws(() => infoPlist('<plist/>', '1'), /no CFBundle/);
});

test('the Mac app keeps its links and permissions all the way into the download', async () => {
  const zip = path.join(tmp, 'electron.zip');
  const fw = 'Electron.app/Contents/Frameworks/X.framework';
  makeZip(zip, [
    { name: 'LICENSE', data: 'mit' },
    { name: 'Electron.app/Contents/', data: '' },
    { name: 'Electron.app/Contents/Info.plist', data: PLIST },
    { name: 'Electron.app/Contents/MacOS/Electron', data: 'program '.repeat(500), mode: 0o755 },
    { name: 'Electron.app/Contents/Resources/default_app.asar', data: 'demo' },
    { name: `${fw}/Versions/A/X`, data: 'lib', mode: 0o755 },
    { name: `${fw}/Versions/Current`, link: 'A' },
  ]);
  const entries = macApp(zip, { version: '2.0.0', icon: Buffer.from('png'), ours: [{ name: 'tools/ffmpeg/ffmpeg', data: Buffer.from('ff'), mode: 0o755 }] });
  const out = path.join(tmp, 'mac.tar.gz');
  await writeTarGz(out, entries);
  const list = execFileSync(WIN ? path.join(process.env.SystemRoot, 'System32', 'tar.exe') : 'tar', ['-tvf', out], { encoding: 'utf8' }).trim().split(/\r?\n/);
  const find = (s) => list.find((l) => l.includes(s));
  assert.match(find('MacOS/Electron'), /^-rwxr-xr-x/);
  assert.match(find('Versions/Current'), /^lrwxrwxrwx.*Versions\/Current -> A$/);
  assert.match(find('Resources/app/tools/ffmpeg/ffmpeg'), /^-rwxr-xr-x/);
  assert.ok(find('Resources/kandicut.icns') && find('electron-LICENSE'));
  assert.ok(!find('default_app'));
  assert.ok(list.every((l) => l.includes(' KandiCUT.app/')), 'everything is inside the app');
});

test('a damaged zip is refused', () => {
  const zip = path.join(tmp, 'bad.zip');
  makeZip(zip, [{ name: 'a', link: 'hello' }]);
  assert.deepEqual(readZip(zip), [{ name: 'a', link: 'hello' }]);
  const buf = fs.readFileSync(zip);
  buf[31] ^= 1; // the first byte of the content
  fs.writeFileSync(zip, buf);
  assert.throws(() => readZip(zip), /damaged/);
  assert.throws(() => { fs.writeFileSync(zip, 'not a zip'); readZip(zip); }, /isn't a zip/);
});

test('the icon file is a valid icns with a 256 pixel PNG', () => {
  const png = fs.readFileSync(path.join(ROOT, 'assets', 'icon-256.png'));
  const file = icns(png);
  assert.deepEqual([file.toString('latin1', 0, 4), file.readUInt32BE(4), file.toString('latin1', 8, 12), file.readUInt32BE(12)], ['icns', file.length, 'ic08', png.length + 8]);
  assert.equal(png.readUInt32BE(16), 256);
});

test('each download gets the right files', () => {
  for (const f of ['desktop/main.mjs', 'desktop/logic.mjs', 'desktop/swap.mjs', 'docs/CHANGELOG.md', 'server/index.js', 'server/desktop.js', 'public/index.html', 'scripts/shortcut-files.mjs', 'assets/icon-256.png']) assert.match(f, DESKTOP_FILES);
  for (const f of ['test/desktop.test.js', 'scripts/start.cmd', 'docs/ROADMAP.md', 'docs/tutorials/install.md', 'CLAUDE.md', 'data/config.json', 'scripts/package.mjs']) assert.doesNotMatch(f, DESKTOP_FILES);
  for (const f of ['kandicut', 'kandicut-app', 'chrome_crashpad_handler', 'resources/app/tools/ffmpeg/ffmpeg', 'resources/app/tools/python/bin/python3.13']) assert.ok(isProgram(f), f);
  assert.ok(!isProgram('resources/app/server/index.js'));
  const pkg = JSON.parse(appPackageJson('2.0.0'));
  assert.ok(fs.existsSync(path.join(ROOT, pkg.main)));
});

test('the Linux app starts from any folder, and its shortcut needs no terminal', { skip: WIN && !fs.existsSync('C:/Program Files/Git/bin/sh.exe') && 'needs sh' }, () => {
  const dir = path.join(tmp, "DJ's app");
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'kandicut'), LINUX_START, { mode: 0o755 });
  fs.writeFileSync(path.join(dir, 'kandicut-app'), '#!/bin/sh\necho "started $*"\n', { mode: 0o755 });
  const out = execFileSync(WIN ? 'C:/Program Files/Git/bin/sh.exe' : '/bin/sh', [path.join(dir, 'kandicut').replaceAll('\\', '/'), 'x'], { encoding: 'utf8' });
  assert.match(out, /^started (--no-sandbox )?x\n$/);
  // Also with everything else in app/ (server/layout.js).
  fs.mkdirSync(path.join(dir, 'app'));
  fs.renameSync(path.join(dir, 'kandicut-app'), path.join(dir, 'app', 'kandicut-app'));
  assert.match(execFileSync(WIN ? 'C:/Program Files/Git/bin/sh.exe' : '/bin/sh', [path.join(dir, 'kandicut').replaceAll('\\', '/'), 'y'], { encoding: 'utf8' }), /^started (--no-sandbox )?y\n$/);
  const entry = desktopEntry('/opt/app/resources/app', { start: '/opt/app/kandicut', terminal: false });
  assert.match(entry, /^Exec=\/bin\/sh "\/opt\/app\/kandicut"$/m);
  assert.match(entry, /^Terminal=false$/m);
});

test('dates and times look right with only two of Electron\'s languages', () => {
  for (const us of [['en-US'], ['en-US', 'nl-NL'], ['es-US'], ['en'], [], undefined]) assert.equal(electronLanguage(us, 'win32'), null, String(us));
  for (const other of ['nl-NL', 'de', 'en-GB', 'en-AU', 'es-419', 'ru-RU']) for (const os of ['win32', 'linux']) assert.equal(electronLanguage([other, 'en-US'], os), 'en-GB', other);
  assert.equal(electronLanguage(['nl-NL'], 'darwin'), null, 'a Mac has all of them');
});

test('the parts of Electron that are never used are left out, and nothing else', () => {
  const dir = path.join(tmp, 'trim');
  fs.mkdirSync(path.join(dir, 'locales'), { recursive: true });
  const stay = ['locales/en-GB.pak', 'locales/en-US.pak', 'resources.pak', 'vk_swiftshader.dll', 'vulkan-1.dll'];
  for (const f of [...stay, 'dxcompiler.dll', 'locales/de.pak', 'locales/en-US_FEMININE.pak']) fs.writeFileSync(path.join(dir, f), 'x');
  trimElectron(dir);
  assert.deepEqual(fs.readdirSync(dir, { recursive: true }).map((f) => f.replaceAll('\\', '/')).filter((f) => f !== 'locales').sort(), stay);
  fs.rmSync(path.join(dir, 'locales', 'en-GB.pak'));
  assert.throws(() => trimElectron(dir), /en-GB\.pak/);
});
