// What an attacker could try: another website reaching the server, odd file
// names and bodies, text that turns into code, a window that opens something
// else, and private things ending up in the downloads.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { isJson, refuse, SAFE_HEADERS } from '../server/guard.js';
import { defaultFolders, userDataDir } from '../server/platform.js';
import { DESKTOP_FILES } from '../scripts/desktop-package.mjs';
import { cutArgs, loudnessJob, probe, remuxArgs } from '../server/media.js';
import { startServer, ROOT, tempDir, sleep, makeClip, needsMedia, FFMPEG, FFPROBE } from './helpers/harness.js';
import { findChrome, openBrowser } from './helpers/browser.js';

const tmp = tempDir('security-test');
const REC = path.join(tmp, 'rec');
let srv;
const PRESETS = [{ name: 'Any Show', settings: {} }, { name: 'Neon Picnic', settings: {} }];

before(async () => {
  fs.mkdirSync(REC, { recursive: true });
  fs.writeFileSync(path.join(REC, 'show.mp4'), 'x');
  fs.writeFileSync(path.join(REC, 'diary.txt'), 'private');
  fs.writeFileSync(path.join(REC, 'evil.html'), '<script>alert(1)</script>');
  srv = await startServer({ config: { outputDir: REC, setsDir: '', foldersConfirmed: true, preset: 'Any Show', presets: PRESETS } });
});
after(async () => {
  await srv?.stop();
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

/** A request with exactly these headers, the way a browser on another website would send it. */
function request(url, { method = 'GET', headers = {}, chunks = [] } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: srv.port, path: url, method, headers: { Host: `localhost:${srv.port}`, ...headers } }, (res) => {
      let text = '';
      res.setEncoding('utf8').on('data', (c) => { text += c; }).on('end', () => resolve({ status: res.statusCode, headers: res.headers, text }));
    });
    req.on('error', reject);
    (async () => { for (const c of chunks) { req.write(c); await sleep(20); } req.end(); })();
  });
}
const JSON_TYPE = { 'Content-Type': 'application/json' };

// ---- other websites -------------------------------------------------------------

test('who may ask what', () => {
  const ask = (method, url, headers) => refuse({ method, url, headers: { host: 'localhost:1', ...headers } }, 1)?.status ?? 'ok';
  const json = { 'content-type': 'application/json' };
  const cases = [
    ['ok', 'GET', '/', {}],
    ['ok', 'GET', '/api/state', { 'sec-fetch-site': 'same-origin' }],
    ['ok', 'GET', '/', { 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'navigate' }], // a link to the app
    ['ok', 'POST', '/api/remux', { ...json, origin: 'http://localhost:1', 'sec-fetch-site': 'same-origin' }],
    [403, 'GET', '/', { host: 'evil.test:1' }],
    [403, 'GET', '/', { host: 'localhost:1.evil.test' }],
    [403, 'GET', '/', { host: undefined }],
    [403, 'GET', '/api/state', { 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'navigate' }],
    [403, 'GET', '/media/show.mp4', { 'sec-fetch-site': 'cross-site' }],
    [403, 'GET', '/api/state', { 'sec-fetch-site': 'same-site' }], // another program on localhost
    [403, 'GET', '/api/state', { origin: 'http://localhost:2' }],
    [403, 'POST', '/api/remux', { ...json, origin: 'null' }],
    [403, 'POST', '/', { ...json, 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'navigate' }],
    [415, 'POST', '/api/remux', { 'content-type': 'text/plain' }],
    [415, 'DELETE', '/api/remux', {}],
  ];
  for (const [want, ...args] of cases) assert.equal(ask(...args), want, JSON.stringify(args));
  for (const yes of ['application/json', 'Application/JSON; charset=utf-8']) assert.ok(isJson(yes), yes);
  for (const no of ['text/plain; application/json', 'text/plain;x=application/json', 'multipart/form-data; boundary=application/json', 'application/jsonx', '', undefined]) assert.ok(!isJson(no), String(no));
});

test('another website can\'t change a setting, whatever it says it sends', async () => {
  const body = JSON.stringify({ streamlinkPath: 'C:\\evil.exe' });
  for (const headers of [
    { 'Content-Type': 'text/plain; application/json' }, // allowed without asking first: this once got through
    { 'Content-Type': 'text/plain; application/json', Origin: 'https://evil.test', 'Sec-Fetch-Site': 'cross-site' },
    { ...JSON_TYPE, Origin: 'https://evil.test' },
    { ...JSON_TYPE, 'Sec-Fetch-Site': 'same-site' },
  ]) assert.ok([403, 415].includes((await request('/api/config', { method: 'PUT', headers, chunks: [body] })).status), JSON.stringify(headers));
  assert.equal((await srv.state()).config.streamlinkPath, 'streamlink-missing');
});

test('a browser that asks first whether another website may, gets no', async () => {
  const res = await request('/api/config', { method: 'OPTIONS', headers: { Origin: 'https://evil.test', 'Access-Control-Request-Method': 'PUT' } });
  assert.equal(res.status, 403);
  assert.ok(!Object.keys(res.headers).some((h) => h.startsWith('access-control-')));
});

test('every kind of answer says no other site may show or read it', async () => {
  for (const url of ['/', '/js/app.js', '/css/themes.css', '/logo.svg', '/api/state', '/media/show.mp4', '/nothing-here', '/api/probe?file=no.mp4']) {
    const { headers } = await request(url);
    for (const [name, value] of Object.entries(SAFE_HEADERS)) assert.equal(headers[name.toLowerCase()], value, `${name} on ${url}`);
    assert.equal(headers['access-control-allow-origin'], undefined);
  }
});

test('only this computer can reach the server', async () => {
  const mine = Object.values(os.networkInterfaces()).flat().find((a) => a.family === 'IPv4' && !a.internal);
  if (!mine) return;
  const open = await new Promise((r) => {
    const s = net.connect({ host: mine.address, port: srv.port, timeout: 1500 }, () => { s.destroy(); r(true); });
    s.on('error', () => r(false)).on('timeout', () => { s.destroy(); r(false); });
  });
  assert.equal(open, false);
});

// ---- odd input ------------------------------------------------------------------

test('only videos are served, analyzed or converted from the folders', async () => {
  for (const name of ['diary.txt', 'evil.html']) {
    const res = await request(`/media/${name}`);
    assert.equal(res.status, 400);
    assert.ok(!/private|script/.test(res.text));
    for (const url of ['/api/remux', '/api/loudness']) assert.equal((await srv.api('POST', url, { file: name })).status, 400);
    assert.equal((await srv.api('POST', '/api/export', { source: name, segments: [] })).status, 400);
    assert.equal((await srv.api('POST', '/api/files/delete', { folder: 'recordings', name, confirm: true })).status, 400);
    assert.ok(fs.existsSync(path.join(REC, name)));
  }
});

test('bodies that aren\'t what they should be get an answer, not a crash', async () => {
  for (const body of ['null', '[]', '"x"', '5', '{', 'x'.repeat(10)]) assert.equal((await srv.api('PUT', '/api/config', body)).status, 400, body);
  assert.equal((await srv.api('PUT', '/api/config', JSON.stringify({ x: 'x'.repeat(2.1e6) }))).status, 413);
  for (const action of ['constructor', '__proto__', 'toString', undefined]) assert.equal((await srv.api('POST', '/api/preset', { action, name: 'Neon Picnic' })).status, 400, String(action));
  assert.equal((await srv.api('PUT', '/api/project', { source: 'show.mp4', segments: 'x' })).status, 400);
  assert.equal((await request('/')).status, 200, 'still there');
});

test('odd file names, numbers and sets are refused, and nothing outside the folders is touched', async () => {
  fs.writeFileSync(path.join(tmp, 'outside.mp4'), 'x');
  const names = ['../outside.mp4', '..\\outside.mp4', path.join(tmp, 'outside.mp4'), 'show.mp4:hidden.mp4', '.hidden.mp4', 'a\0.mp4', 'a\n.mp4', '//server/share/x.mp4', '', null, {}, ['show.mp4']];
  for (const name of names) {
    assert.equal((await srv.api('POST', '/api/files/delete', { folder: 'recordings', name, confirm: true })).status, 400, JSON.stringify(name));
    for (const url of ['/api/remux', '/api/loudness']) assert.equal((await srv.api('POST', url, { file: name })).status, 400, `${url} ${JSON.stringify(name)}`);
    assert.equal((await srv.api('PUT', '/api/project', { source: name, segments: [] })).status, 400, JSON.stringify(name));
  }
  assert.ok(fs.existsSync(path.join(tmp, 'outside.mp4')));
  for (const url of ['/media/..%2Foutside.mp4', '/media/..%5Coutside.mp4', '/media/a%00.mp4', '/media/%E0%A4%A', '/js/..%2F..%2Fpackage.json', '/js/%00']) assert.ok((await request(url)).status >= 400, url);
  for (const segments of [[null], ['x'], [5], [{}]]) assert.equal((await srv.api('POST', '/api/export/preview', { source: 'show.mp4', segments })).status, 400, JSON.stringify(segments));
  const { json } = await srv.api('POST', '/api/export/preview', { source: 'show.mp4', segments: [{ name: 'x', start: 0, end: 1, filename: '../../evil.mp4' }] });
  assert.ok(json.script.includes(path.join(REC, '_.._evil.mp4')), json.script);
  assert.equal((await request('/')).status, 200, 'still there');
});

test('a "video" that is really a list of other files is not followed', needsMedia, async () => {
  // ffmpeg goes by what's in a file, not by its name. A link could lead to one of these.
  const dir = path.join(tmp, 'lists');
  fs.mkdirSync(dir);
  makeClip(path.join(dir, 'private.ts'), { seconds: 2, format: 'mpegts' });
  const list = path.join(dir, 'show.ts');
  for (const text of ['ffconcat version 1.0\nfile private.ts\n', '#EXTM3U\n#EXT-X-TARGETDURATION:2\n#EXTINF:2,\nprivate.ts\n#EXT-X-ENDLIST\n']) {
    fs.writeFileSync(list, text);
    await assert.rejects(probe(FFPROBE, list), text);
    const out = path.join(dir, 'out.mp4');
    for (const args of [remuxArgs(list, out, true), cutArgs({ input: list, output: out, start: 0, end: 1, overwrite: true, format: 'mp4' }), loudnessJob(FFMPEG, list, 2, 1000).args]) {
      assert.throws(() => execFileSync(FFMPEG, args, { stdio: ['ignore', 'ignore', 'ignore'] }), text);
    }
  }
  for (const ext of ['ts', 'mp4', 'mkv']) {
    const real = path.join(dir, `real.${ext}`);
    makeClip(real, { seconds: 2, format: { ts: 'mpegts', mkv: 'matroska' }[ext] || 'mp4' });
    assert.ok((await probe(FFPROBE, real)).duration > 1, `${ext} still works`);
  }
});

test('a program lying in the folder the app was started from is not run instead of the real one', { skip: process.platform !== 'win32' && 'only Windows looks there' }, async () => {
  const dir = path.join(tmp, 'downloads');
  fs.mkdirSync(dir);
  fs.copyFileSync(process.execPath, path.join(dir, 'kandi-not-on-path.exe'));
  const own = await startServer({ cwd: dir, env: { NoDefaultCurrentDirectoryInExePath: undefined }, config: { outputDir: REC, streamlinkPath: 'kandi-not-on-path' } });
  try {
    const { streamlink } = await own.waitFor(async () => (await own.state()).tools, { what: 'the tool check' });
    assert.equal(streamlink.ok, false, JSON.stringify(streamlink));
  } finally { await own.stop(); }
});

test('a letter that arrives in two halves stays whole', async () => {
  const bytes = Buffer.from(JSON.stringify({ source: 'show.mp4', event: 'Zoë', segments: [] }));
  const cut = bytes.indexOf(Buffer.from('ë')) + 1;
  await request('/api/project', { method: 'PUT', headers: JSON_TYPE, chunks: [bytes.subarray(0, cut), bytes.subarray(cut)] });
  assert.equal((await srv.api('GET', '/api/project?source=show.mp4')).json.project.event, 'Zoë');
});

test('recordings with nearly the same name don\'t share their sets', async () => {
  for (const event of ['Zoë', 'Zoé']) await srv.api('PUT', '/api/project', { source: `${event}.mp4`, event, segments: [] });
  for (const event of ['Zoë', 'Zoé']) assert.equal((await srv.api('GET', `/api/project?source=${encodeURIComponent(`${event}.mp4`)}`)).json.project.event, event);
  // Saved by an older version, under the plain name.
  fs.writeFileSync(path.join(srv.dataDir, 'projects', 'Day_1.mp4.json'), JSON.stringify({ source: 'Day 1.mp4', event: 'Day 1', segments: [] }));
  assert.equal((await srv.api('GET', '/api/project?source=Day%201.mp4')).json.project.event, 'Day 1');
  assert.equal((await srv.api('GET', '/api/project?source=Day_1.mp4')).json.project, null, 'another recording\'s');
});

test('a tool that can\'t start ends the capture instead of blocking the next one', async () => {
  assert.equal((await srv.api('PUT', '/api/config', { streamlinkPath: '' })).json.streamlinkPath, 'streamlink', 'an empty box is the usual one');
  await srv.api('PUT', '/api/config', { streamlinkPath: 'bad\0path' });
  assert.equal((await srv.api('POST', '/api/capture/start', { event: 'x', channelUrl: 'https://example.com/x' })).status, 200);
  await srv.waitFor(async () => (await srv.state()).captures.every((c) => c.status === 'idle'), { what: 'the capture to end', timeout: 5000 });
  for (const channelUrl of ['file:///etc/passwd', '--player=calc', 'https://x --player=calc']) assert.equal((await srv.api('POST', '/api/capture/start', { event: 'x', channelUrl })).status, 400, channelUrl);
});

// ---- in the page ----------------------------------------------------------------

test('names are only ever text in the page, and scripts from elsewhere don\'t run', findChrome() ? {} : { skip: 'needs Chrome' }, async () => {
  const bad = '<img src=x onerror="window.hacked=1">';
  await srv.api('PUT', '/api/project', { source: 'show.mp4', event: bad, segments: [{ name: bad, start: 0, end: 5, filename: `${bad}.mp4`, customFile: true }] });
  await srv.api('POST', '/api/preset', { action: 'add', name: bad, channelUrl: `https://example.com/${bad}` });
  await srv.api('PUT', '/api/config', { streams: [{ stage: bad, url: bad }, { stage: 'b', url: '' }], captureName: `{event}${bad}` });
  const page = await openBrowser();
  try {
    await page.goto(`${srv.url}/#cut`);
    await page.chooseVideo('show.mp4');
    await page.waitFor(`document.querySelector('#sets input.name')?.value.includes('onerror')`, { what: 'the set' });
    await page.click('#export');
    await page.waitFor(`document.querySelector('#dlg').open`);
    await page.click('#dlg-cancel');
    for (const view of ['capture', 'files', 'settings']) { await page.click(`nav [data-view="${view}"]`); await sleep(100); }
    assert.equal(await page.evaluate(`document.querySelectorAll('img[src="x"]').length`), 0);
    assert.deepEqual(page.errors, []);
    // And if one ever got in, the browser wouldn't run it.
    await page.evaluate(`document.body.insertAdjacentHTML('beforeend', ${JSON.stringify(bad)}); const s = document.createElement('script'); s.textContent = 'window.hacked = 2'; document.body.append(s);`);
    await sleep(300);
    assert.equal(await page.evaluate('window.hacked'), undefined);
  } finally { await page.close(); }
});

// ---- the app window -------------------------------------------------------------

test('the window has no way out of the app\'s own page, no developer tools and no reload', () => {
  const main = fs.readFileSync(path.join(ROOT, 'desktop', 'main.mjs'), 'utf8');
  for (const must of ['contextIsolation: true', 'nodeIntegration: false', 'sandbox: true', 'devTools: false', 'fullscreenable: false', 'setWindowOpenHandler', "'will-navigate'", "'will-attach-webview'", 'setPermissionRequestHandler', 'setPermissionCheckHandler']) assert.ok(main.includes(must), must);
  for (const never of ['webSecurity', 'openDevTools', 'toggleDevTools', '.reload', "'reload'", 'setFullScreen', "'View'", 'viewMenu', 'enableRemoteModule', 'eval(']) assert.ok(!main.includes(never), never);
  const bridge = [...fs.readFileSync(path.join(ROOT, 'desktop', 'preload.cjs'), 'utf8').matchAll(/^ {2}(\w+):/gm)].map((m) => m[1]);
  assert.deepEqual(bridge, ['start', 'run', 'frame', 'window', 'shortcut', 'answer', 'pathOf', 'onAsk'], 'all the page may ask for; think twice before adding one');
});

// ---- what's in the repo and the downloads ---------------------------------------

const inGit = (() => { try { return execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' }).split('\0').filter((f) => f && fs.existsSync(path.join(ROOT, f))); } catch { return null; } })();

/** The folders in this computer's own settings, to make sure none of them is in a file. Only read. */
function ownFolders() {
  const found = [];
  for (const dir of [path.join(ROOT, 'data'), userDataDir(), path.join(path.dirname(userDataDir()), 'mnl-vods')]) {
    try {
      const c = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'));
      for (const s of [c, ...(c.presets || []).map((p) => p.settings)]) found.push(s.outputDir, s.setsDir, s.streamlinkPath, s.ffmpegPath);
    } catch { /* no settings there */ }
  }
  return [...new Set(found)].filter((f) => f && path.isAbsolute(f) && f !== defaultFolders().outputDir).concat(os.homedir());
}

test('nothing private is in the repo', inGit ? {} : { skip: 'not a git copy' }, () => {
  const plain = (s) => s.toLowerCase().replaceAll('\\', '/').replace(/\/+/g, '/');
  const mine = ownFolders().map(plain);
  const secrets = [/gh[pousr]_[A-Za-z0-9]{30,}/, /AKIA[0-9A-Z]{16}/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/, /xox[abp]-[\w-]{10,}/, /oauth:[a-z0-9]{25,}/, /[A-Z]:\\+Users\\+(?!you\b|dj\b)\w+/, /[\w.+-]+@(gmail|outlook|hotmail|icloud|yahoo|proton)\w*\.\w+/i];
  for (const f of inGit) {
    const text = fs.readFileSync(path.join(ROOT, f), 'latin1'); // pictures too: they can carry a path or a name in their notes
    for (const re of secrets) assert.doesNotMatch(text, re, f);
    const flat = plain(text);
    for (const own of mine) assert.ok(!flat.includes(own), `${f} has a folder of this computer in it`);
  }
});

test('the downloads only take the app\'s own files', inGit ? {} : { skip: 'not a git copy' }, () => {
  for (const f of ['data/config.json', 'data/projects/x.json', 'addons/mine/addon.mjs', 'CLAUDE.md', 'CLAUDE.local.md', '.env', '.git/config', 'dist/x.zip', 'test/helpers/harness.js', 'scripts/package.mjs']) {
    assert.doesNotMatch(f, DESKTOP_FILES);
  }
  const ours = /^addons\/(README\.txt$|(coachella|edc-las-vegas|luminosity|tomorrowland|ultra-miami|shared|festival-tests)\/)/;
  assert.deepEqual(inGit.filter((f) => f.startsWith('addons/') && (!ours.test(f) || f.startsWith('addons/shared/found/'))), [], 'your own add-ons stay yours');
  for (const f of inGit) assert.doesNotMatch(f, /(^|\/)(data|dist|node_modules)\/|\.env|\.pem$|\.key$|config\.json$|\.local\.|CLAUDE/, `${f} doesn't belong in git`);
});

test('deleting a copy: only what the app copied, and never by a path or without the guard', async () => {
  const drop = (name) => srv.api('POST', '/api/files/delete-copy', { name });
  for (const name of ['../config.json', '..\\config.json', 'C:\\Windows\\win.ini', '/etc/passwd', '.hidden.mp4', '', null, 5, {}]) {
    const { status } = await drop(name);
    assert.ok(status >= 400 && status < 500, `${JSON.stringify(name)}: ${status}`);
  }
  // A list somebody else wrote can't point it at another file: what's there has to be exactly what was made.
  const file = path.join((await srv.state()).config.outputDir, 'Precious.mp4');
  fs.writeFileSync(file, 'mine');
  const key = process.platform === 'win32' ? file.toLowerCase() : file;
  fs.writeFileSync(path.join(srv.dataDir, 'copies.json'), JSON.stringify({ [key]: { name: 'Precious.mp4', from: { path: file, size: 1, mtime: 1 }, size: 1, mtime: 1 }, bad: null, worse: 'x' }));
  assert.equal((await drop('Precious.mp4')).status, 400);
  assert.equal(fs.readFileSync(file, 'utf8'), 'mine');
  assert.equal((await srv.api('GET', '/api/files')).status, 200, 'a broken list stops nothing');
  const res = await fetch(`${srv.url}/api/files/delete-copy`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' }, body: JSON.stringify({ name: 'Precious.mp4' }) });
  assert.equal(res.status, 403);
  fs.rmSync(file);
});

test('pictures of recordings and streams never leave the folders either', async () => {
  for (const q of ['../config.json', '..%2Fconfig.json', 'C%3A%5CWindows%5Cwin.ini', '.x.mp4']) {
    for (const folder of ['recordings', 'sets']) {
      const res = await fetch(`${srv.url}/api/still?folder=${folder}&file=${q}`);
      assert.ok(res.status >= 400 && res.status < 500, `${q}: ${res.status}`);
    }
  }
  for (const id of ['', '-1', '1e9', '__proto__']) assert.equal((await fetch(`${srv.url}/api/capture/still?id=${id}`)).status, 404);
});
