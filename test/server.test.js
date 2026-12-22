// End-to-end tests: start the real server on a spare port with throwaway
// settings (MNL_DATA_DIR) and throwaway recordings/sets folders, then drive it
// over HTTP like the page does. Never touches the real settings or folders.
//
// The export tests need ffmpeg + ffprobe with libx264: set FFMPEG / FFPROBE,
// or have them on PATH (or in D:\ffmpeg\bin). Without them those tests skip.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import net from 'node:net';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mnl-server-test-'));
const DATA = path.join(tmp, 'data');
const REC = path.join(tmp, 'rec');
const MEGA = path.join(tmp, 'mega');
const SETS99 = path.join(MEGA, 'Discord_Music_Night_LIVE_Vol_99'); // made by hand, unpadded
let port;
let server;
let serverLog = '';
const realConfigStamp = () => { try { const st = fs.statSync(path.join(ROOT, 'data', 'config.json')); return `${st.size}:${st.mtimeMs}`; } catch { return 'none'; } };
const REAL_CONFIG_BEFORE = realConfigStamp();

function findTool(name) {
  const env = process.env[name.toUpperCase()];
  const candidates = [env, name, process.platform === 'win32' ? `D:\\ffmpeg\\bin\\${name}.exe` : null].filter(Boolean);
  for (const c of candidates) {
    try {
      const out = execFileSync(c, name === 'ffmpeg' ? ['-hide_banner', '-encoders'] : ['-version'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
      if (name === 'ffmpeg' && !out.includes('libx264')) continue;
      return c;
    } catch { /* try the next one */ }
  }
  return null;
}
const FFMPEG = findTool('ffmpeg');
const FFPROBE = findTool('ffprobe');
const media = FFMPEG && FFPROBE ? {} : { skip: 'needs ffmpeg (with libx264) and ffprobe' };

function freePort() {
  return new Promise((resolve) => {
    const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}

async function api(method, url, body, headers = {}) {
  const res = await fetch(`http://localhost:${port}${url}`, {
    method,
    headers: body === undefined ? headers : { 'Content-Type': 'application/json', ...headers },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: res.status, json, text };
}

/** A raw request, for things fetch won't send (a foreign Host header, odd paths). */
function raw(pathname, { method = 'GET', host = `localhost:${port}` } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: pathname, method, headers: { Host: host } }, (res) => {
      let text = '';
      res.on('data', (c) => { text += c; });
      res.on('end', () => resolve({ status: res.statusCode, text }));
    });
    req.on('error', reject);
    req.end();
  });
}

async function waitJobs(ids, timeout = 60000) {
  const t0 = Date.now();
  for (;;) {
    const { json } = await api('GET', '/api/state');
    const list = json.jobs.filter((j) => ids.includes(j.id));
    if (list.every((j) => !['queued', 'running'].includes(j.status))) return list;
    if (Date.now() - t0 > timeout) throw new Error(`jobs still running: ${JSON.stringify(list.map((j) => [j.label, j.status]))}`);
    await new Promise((r) => setTimeout(r, 150));
  }
}

function duration(file) {
  return Number(execFileSync(FFPROBE, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { encoding: 'utf8' }));
}

before(async () => {
  fs.mkdirSync(DATA, { recursive: true });
  fs.mkdirSync(REC, { recursive: true });
  fs.mkdirSync(SETS99, { recursive: true });
  fs.writeFileSync(path.join(DATA, 'config.json'), JSON.stringify({
    outputDir: REC,
    setsDir: MEGA,
    sitePath: '',
    ffmpegPath: FFMPEG || 'ffmpeg-missing',
    ffprobePath: FFPROBE || 'ffprobe-missing',
    streamlinkPath: 'streamlink-missing',
  }));
  if (FFMPEG) {
    execFileSync(FFMPEG, ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=duration=60:size=320x240:rate=25', '-f', 'lavfi', '-i', 'sine=duration=60',
      '-c:v', 'libx264', '-preset', 'ultrafast', '-g', '25', '-c:a', 'aac', '-shortest', path.join(REC, 'EDCMNL-99.mp4')]);
  }
  fs.writeFileSync(path.join(REC, 'notes.txt'), 'not a video');
  port = await freePort();
  server = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
    env: { ...process.env, PORT: String(port), MNL_DATA_DIR: DATA },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout.on('data', (c) => { serverLog += c; });
  server.stderr.on('data', (c) => { serverLog += c; });
  const t0 = Date.now();
  while (!serverLog.includes('running at')) {
    if (Date.now() - t0 > 15000 || server.exitCode !== null) throw new Error(`server didn't start:\n${serverLog}`);
    await new Promise((r) => setTimeout(r, 50));
  }
});

after(async () => {
  if (server && server.exitCode === null) {
    server.kill();
    await new Promise((r) => server.once('exit', r));
  }
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

// ---- the server stays locked down ---------------------------------------------

test('requests from other sites are refused (Host header check)', async () => {
  const res = await raw('/api/state', { host: 'evil.example:80' });
  assert.equal(res.status, 403);
  assert.equal((await raw('/api/state')).status, 200);
});

test('state-changing requests must be JSON, so a web page form post can\'t trigger them', async () => {
  const res = await api('POST', '/api/files/delete', 'folder=recordings&name=EDCMNL-99.mp4&confirm=true',
    { 'Content-Type': 'application/x-www-form-urlencoded' });
  assert.equal(res.status, 415);
});

test('file names can\'t escape the recordings folder', async () => {
  for (const p of ['/media/..%2Fdata%2Fconfig.json', '/media/..%5Cdata%5Cconfig.json', '/media/%2E%2E%2F%2E%2E%2Fwindows%2Fwin.ini']) {
    const res = await raw(p);
    assert.ok(res.status >= 400, `${p} → ${res.status}`);
    assert.ok(!res.text.includes('outputDir'), `${p} leaked a file`);
  }
  for (const source of ['../x.mp4', '..\\x.mp4', 'C:\\Windows\\win.ini', '.hidden.mp4']) {
    const res = await api('PUT', '/api/project', { source, segments: [] });
    assert.equal(res.status, 400, source);
  }
});

test('the app\'s own files can\'t be read through the static file route', async () => {
  for (const p of ['/..%2Fserver%2Fconfig.js', '/..%5Cserver%5Cconfig.js', '/%2E%2E/package.json']) {
    const res = await raw(p);
    assert.ok(res.status >= 400, `${p} → ${res.status}`);
    assert.ok(!res.text.includes('DEFAULTS') && !res.text.includes('"scripts"'), `${p} leaked a file`);
  }
});

test('broken URLs and missing files get a clear 4xx, not a server error', async () => {
  for (const p of ['/%E0%A4%A', '/media/%E0%A4%A', '/media/missing.mp4', '/api/probe?file=%E0%A4%A', '/api/probe?file=missing.mp4', '/api/probe', '/api/loudness?file=missing.mp4']) {
    const res = await raw(p);
    assert.ok(res.status >= 400 && res.status < 500, `${p} → ${res.status} ${res.text.slice(0, 80)}`);
  }
  const res = await api('POST', '/api/loudness', { file: 'missing.mp4' });
  assert.equal(res.status, 404);
});

test('the cover preview only serves the image the user picked', async () => {
  const img = path.join(tmp, 'secret.png');
  fs.writeFileSync(img, 'png');
  const res = await api('GET', `/api/site/image?path=${encodeURIComponent(img)}`);
  assert.equal(res.status, 403);
});

// ---- settings -----------------------------------------------------------------

test('folder settings must be full paths', async () => {
  assert.equal((await api('PUT', '/api/config', { outputDir: 'relative\\rec' })).status, 400);
  assert.equal((await api('PUT', '/api/config', { setsDir: 'sets' })).status, 400);
  assert.equal((await api('PUT', '/api/config', { sitePath: 'site' })).status, 400);
  const { json } = await api('GET', '/api/state');
  assert.equal(json.config.outputDir, REC, 'a refused change must not be saved');
});

test('the Episode Folder must be a plain name with the Vol number in it', async () => {
  for (const bad of ['Vol', '..\\{ep}', 'a/{ep}', 'Vol:{ep}', '.{ep}']) {
    assert.equal((await api('PUT', '/api/config', { episodeFolder: bad })).status, 400, bad);
  }
  const { json } = await api('GET', '/api/state');
  assert.equal(json.config.episodeFolder, 'Discord_Music_Night_LIVE_Vol_{ep3}');
});

test('the Vol # can\'t be used to point outside the sets folder', async () => {
  for (const ep of ['..', '../x', '..\\x', 'a b', '1.5']) {
    const res = await api('POST', '/api/open-folder', { folder: 'sets', episode: ep });
    assert.equal(res.status, 400, ep);
    const files = await api('GET', `/api/files?setsEp=${encodeURIComponent(ep)}`);
    assert.equal(files.json.setsDir, null, ep);
  }
});

test('the Files tab finds a Vol\'s existing folder, whatever its padding', async () => {
  for (const ep of ['99', '099']) {
    const { json } = await api('GET', `/api/files?setsEp=${ep}`);
    assert.equal(json.setsDir, SETS99);
    assert.equal(json.setsFolderExists, true);
  }
  const { json } = await api('GET', '/api/files?setsEp=7');
  assert.equal(json.setsDir, path.join(MEGA, 'Discord_Music_Night_LIVE_Vol_007'));
  assert.equal(json.setsFolderExists, false);
  assert.equal(fs.existsSync(json.setsDir), false, 'just looking must not create the folder');
});

// ---- exporting sets -----------------------------------------------------------

const SETS = [
  { name: 'Test One', start: '0:00', end: '0:20', filename: 'test_one_vol99.mp4' },
  { name: 'Test Two', start: '0:20', end: '1:30', filename: 'test_two_vol99.mp4' }, // past the end: trimmed
];

test('export refuses bad sets before running anything', media, async () => {
  const cases = [
    [{ source: 'EDCMNL-99.mp4', segments: SETS }, /Vol #/],
    [{ source: 'EDCMNL-99.mp4', episode: '99', segments: [] }, /No sets/],
    [{ source: 'EDCMNL-99.mp4', episode: '99', segments: [{ name: 'A', start: '0:30', end: '0:10', filename: 'a.mp4' }] }, /after start/],
    [{ source: 'EDCMNL-99.mp4', episode: '99', segments: [{ name: 'A', start: '5:00', end: '6:00', filename: 'a.mp4' }] }, /after the video ends/],
    [{ source: 'EDCMNL-99.mp4', episode: '99', segments: [{ name: 'A', start: 'abc', end: '0:10', filename: 'a.mp4' }] }, /invalid/],
    [{ source: 'EDCMNL-99.mp4', episode: '99', segments: [{ name: 'A', start: '-0:10', end: '0:10', filename: 'a.mp4' }] }, /invalid|before the start/],
    [{ source: 'EDCMNL-99.mp4', episode: '99', segments: [SETS[0], { ...SETS[1], filename: 'TEST_ONE_vol99.mp4' }] }, /both write/],
    [{ source: 'nope.mp4', episode: '99', segments: SETS }, /not found/],
  ];
  for (const [body, msg] of cases) {
    const res = await api('POST', '/api/export', body);
    assert.equal(res.status >= 400, true, JSON.stringify(body));
    assert.match(res.json.error, msg);
  }
  assert.deepEqual(fs.readdirSync(SETS99), [], 'nothing written');
});

test('export writes each set into the Vol\'s existing folder, via a .tmp file', media, async () => {
  const res = await api('POST', '/api/export', { source: 'EDCMNL-99.mp4', episode: '99', segments: SETS, encode: { mode: 'copy' } });
  assert.equal(res.status, 200, res.text);
  assert.ok(res.json.every((j) => j.output.endsWith('.mp4.tmp') && j.target === path.join(SETS99, path.basename(j.target))));
  const done = await waitJobs(res.json.map((j) => j.id));
  assert.deepEqual(done.map((j) => j.status), ['done', 'done'], JSON.stringify(done.map((j) => j.error)));
  assert.deepEqual(fs.readdirSync(SETS99).sort(), ['test_one_vol99.mp4', 'test_two_vol99.mp4'], 'no .tmp left behind');
  assert.ok(Math.abs(duration(path.join(SETS99, 'test_one_vol99.mp4')) - 20) < 2.5);
  assert.ok(Math.abs(duration(path.join(SETS99, 'test_two_vol99.mp4')) - 40) < 2.5, 'trimmed to the end of the video');
  const { json } = await api('GET', '/api/files?setsEp=99');
  assert.deepEqual(json.setFiles.map((f) => f.name).sort(), ['test_one_vol99.mp4', 'test_two_vol99.mp4']);
});

test('exporting again needs an explicit overwrite', media, async () => {
  const before = fs.statSync(path.join(SETS99, 'test_one_vol99.mp4')).mtimeMs;
  const res = await api('POST', '/api/export', { source: 'EDCMNL-99.mp4', episode: '99', segments: [SETS[0]] });
  assert.equal(res.status, 409);
  assert.match(res.json.error, /test_one_vol99\.mp4/);
  const again = await api('POST', '/api/export', { source: 'EDCMNL-99.mp4', episode: '99', segments: [{ ...SETS[0], end: '0:10' }], overwrite: true });
  assert.equal(again.status, 200, again.text);
  await waitJobs(again.json.map((j) => j.id));
  assert.ok(fs.statSync(path.join(SETS99, 'test_one_vol99.mp4')).mtimeMs > before);
  assert.ok(Math.abs(duration(path.join(SETS99, 'test_one_vol99.mp4')) - 10) < 2.5, 'replaced with the new cut');
});

test('a new Vol gets a new, zero-padded folder', media, async () => {
  const res = await api('POST', '/api/export', { source: 'EDCMNL-99.mp4', episode: '7', segments: [{ name: 'X', start: 0, end: 5, filename: 'x_vol7.mp4' }] });
  assert.equal(res.status, 200, res.text);
  await waitJobs(res.json.map((j) => j.id));
  assert.ok(fs.existsSync(path.join(MEGA, 'Discord_Music_Night_LIVE_Vol_007', 'x_vol7.mp4')));
});

test('with no Episode Folder, sets go straight into the Sets Folder', media, async () => {
  assert.equal((await api('PUT', '/api/config', { episodeFolder: '' })).status, 200);
  try {
    const res = await api('POST', '/api/export', { source: 'EDCMNL-99.mp4', segments: [{ name: 'Flat', start: 0, end: 5, filename: 'flat.mp4' }] });
    assert.equal(res.status, 200, res.text);
    await waitJobs(res.json.map((j) => j.id));
    assert.ok(fs.existsSync(path.join(MEGA, 'flat.mp4')));
  } finally {
    await api('PUT', '/api/config', { episodeFolder: 'Discord_Music_Night_LIVE_Vol_{ep3}' });
  }
});

test('with no Sets Folder, a set can\'t overwrite the recording it\'s cut from', media, async () => {
  assert.equal((await api('PUT', '/api/config', { setsDir: '' })).status, 200);
  try {
    const res = await api('POST', '/api/export', { source: 'EDCMNL-99.mp4', episode: '99', segments: [{ name: 'Oops', start: 0, end: 5, filename: 'edcmnl-99.mp4' }] });
    assert.equal(res.status, 400);
    assert.match(res.json.error, /overwrite the source/);
  } finally {
    await api('PUT', '/api/config', { setsDir: MEGA });
  }
});

// A slow re-encode, so there's time to poke at it while it runs.
const SLOW = { source: 'EDCMNL-99.mp4', episode: '99', segments: [{ name: 'Slow', start: 0, end: 60, filename: 'slow_vol99.mp4' }], encode: { mode: 'x264', preset: 'veryslow' } };

test('while a set exports: no double export, no deleting it, and cancel leaves nothing behind', media, async () => {
  const res = await api('POST', '/api/export', SLOW);
  assert.equal(res.status, 200, res.text);
  const id = res.json[0].id;
  try {
    // Clicking Export twice must not queue the same file twice.
    const twice = await api('POST', '/api/export', SLOW);
    assert.equal(twice.status, 409, twice.text);
    assert.match(twice.json.error, /already being exported/);
    // Neither the set being written nor the recording it's cut from can be deleted.
    let del = await api('POST', '/api/files/delete', { folder: 'sets', episode: '99', name: 'slow_vol99.mp4', confirm: true });
    assert.ok([404, 409].includes(del.status), del.text);
    del = await api('POST', '/api/files/delete', { folder: 'recordings', name: 'EDCMNL-99.mp4', confirm: true });
    assert.equal(del.status, 409);
    assert.ok(fs.existsSync(path.join(REC, 'EDCMNL-99.mp4')));
  } finally {
    await api('POST', `/api/jobs/${id}/cancel`, {});
    await api('PUT', '/api/config', { encode: { mode: 'copy' } });
  }
  const [job] = await waitJobs([id]);
  assert.equal(job.status, 'canceled');
  await new Promise((r) => setTimeout(r, 300));
  assert.ok(!fs.readdirSync(SETS99).some((f) => f.startsWith('slow_vol99')), 'no .tmp or partial file left');
});

test('a set that appears while exporting isn\'t silently replaced', media, async () => {
  const res = await api('POST', '/api/export', { ...SLOW, segments: [{ ...SLOW.segments[0], end: 10 }] });
  assert.equal(res.status, 200, res.text);
  fs.writeFileSync(path.join(SETS99, 'slow_vol99.mp4'), 'someone else\'s file');
  const [job] = await waitJobs(res.json.map((j) => j.id));
  assert.equal(job.status, 'failed');
  assert.match(job.error, /appeared while exporting/);
  assert.equal(fs.readFileSync(path.join(SETS99, 'slow_vol99.mp4'), 'utf8'), 'someone else\'s file');
  assert.ok(!fs.existsSync(path.join(SETS99, 'slow_vol99.mp4.tmp')));
  fs.rmSync(path.join(SETS99, 'slow_vol99.mp4'));
  await api('PUT', '/api/config', { encode: { mode: 'copy' } });
});

// ---- deleting files ---------------------------------------------------------

test('delete needs confirmation, a bare video file name, and the right folder', async () => {
  fs.writeFileSync(path.join(SETS99, 'gone_vol99.mp4'), 'x');
  const cases = [
    [{ folder: 'sets', episode: '99', name: 'gone_vol99.mp4' }, 400, /confirmation/],
    [{ folder: 'sets', episode: '99', name: 'gone_vol99.mp4', confirm: 'yes' }, 400, /confirmation/],
    [{ folder: 'sets', name: 'gone_vol99.mp4', confirm: true }, 400, /Vol #/],
    [{ folder: 'sets', episode: '99', name: '..\\..\\rec\\EDCMNL-99.mp4', confirm: true }, 400, /Bad file name/],
    [{ folder: 'sets', episode: '99', name: '../gone_vol99.mp4', confirm: true }, 400, /Bad file name/],
    [{ folder: 'recordings', name: 'notes.txt', confirm: true }, 400, /Only video/],
    [{ folder: 'recordings', name: 'missing.mp4', confirm: true }, 404, /already gone/],
  ];
  for (const [body, status, msg] of cases) {
    const res = await api('POST', '/api/files/delete', body);
    assert.equal(res.status, status, JSON.stringify(body));
    assert.match(res.json.error, msg);
  }
  assert.ok(fs.existsSync(path.join(SETS99, 'gone_vol99.mp4')));
  assert.ok(fs.existsSync(path.join(REC, 'notes.txt')));
  const ok = await api('POST', '/api/files/delete', { folder: 'sets', episode: '99', name: 'gone_vol99.mp4', confirm: true });
  assert.equal(ok.status, 200);
  assert.ok(!fs.existsSync(path.join(SETS99, 'gone_vol99.mp4')));
  assert.ok(fs.existsSync(path.join(REC, 'EDCMNL-99.mp4')), 'the recording with a similar name is untouched');
});

test('the real settings file is never touched by these tests', () => {
  assert.equal(realConfigStamp(), REAL_CONFIG_BEFORE);
  assert.ok(fs.existsSync(path.join(DATA, 'projects')), 'the server used the throwaway data folder');
});
