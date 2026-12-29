// The watch list with a fake streamlink, the messages about captures, and updates of the tools from a pretend website.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { Watch } from '../server/watch.js';
import { captureNews } from '../server/notify.js';
import { builtIn, download, downloaded, get, install, launcher, newer, newest, tryFfmpeg, updatedDirs, useBuiltIn } from '../server/updates.js';
import { ENCODERS, encodeArgs } from '../server/encode.js';
import { cleanExport, FORMATS } from '../public/js/formats.js';
import { builtInPresets } from '../server/presets.js';
import { FFMPEG, startServer, makeClip, needsMedia as media, ROOT, sleep, tempDir } from './helpers/harness.js';

const tmp = tempDir('watch-test');
const [REC, LIVE] = [path.join(tmp, 'rec'), path.join(tmp, 'live')];
let srv;

before(async () => {
  for (const d of [REC, LIVE]) fs.mkdirSync(d);
  if (media.skip) return;
  makeClip(path.join(tmp, 'stream.ts'), { seconds: 20, format: 'mpegts' });
  srv = await startServer({
    config: { outputDir: REC, streamlinkPath: path.join(ROOT, 'test', 'fixtures', 'fake-streamlink.mjs'), autoRemux: false, preset: 'Any Show', presets: [...builtInPresets(), { name: 'Neon Picnic', settings: {} }] },
    env: { FAKE_STREAM_TS: path.join(tmp, 'stream.ts'), FAKE_LIVE_DIR: LIVE, KANDI_RECONNECT_SECONDS: '0', KANDI_WATCH_SECONDS: '1' },
  });
});
after(async () => {
  await srv?.stop();
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

const url = 'https://example.com/by-file/mossy';
const set = (watch) => srv.api('PUT', '/api/config', { watch });
const statusOf = async () => (await srv.state()).watching[0]?.status;

test('a channel on the watch list is recorded when it goes live, and not again after Stop', media, async () => {
  const names = () => fs.readdirSync(REC).filter((f) => f.endsWith('.ts')).sort();
  const day = new Date().toLocaleDateString('sv');
  fs.writeFileSync(path.join(REC, `Mossy ${day}.mp4`), 'an older recording');
  await set({ on: true, list: [{ name: 'Mossy', url, tool: 'streamlink' }] });
  await srv.waitFor(async () => (await statusOf()) === 'offline', { what: 'the first look' });
  assert.deepEqual(names(), []);

  fs.writeFileSync(path.join(LIVE, 'mossy'), '');
  const c = await srv.waitFor(async () => (await srv.state()).captures.find((x) => x.status === 'recording'), { what: 'the recording' });
  assert.equal(c.file, `Mossy ${day} 2.ts`, 'never over another recording');
  await srv.waitFor(async () => (await statusOf()) === 'recording', { what: 'the list to say so' });

  await srv.api('POST', '/api/capture/stop', { id: c.id });
  await srv.waitFor(async () => (await statusOf()) === 'done', { what: 'the stop' });
  await sleep(2500);
  assert.equal((await srv.state()).captures.some((x) => x.status !== 'idle'), false, 'it was stopped by hand, so it stays stopped');

  fs.rmSync(path.join(LIVE, 'mossy'));
  await srv.waitFor(async () => (await statusOf()) === 'offline', { what: 'the end of the stream' });
  fs.writeFileSync(path.join(LIVE, 'mossy'), '');
  await srv.waitFor(async () => (await srv.state()).captures.some((x) => x.status === 'recording'), { what: 'the next stream' });
  await srv.waitFor(() => names().length > 1, { what: 'its file' }); // it's there a moment after the recording starts
  assert.deepEqual(names(), [`Mossy ${day} 2.ts`, `Mossy ${day} 3.ts`]);

  await set({ on: false, list: [{ name: 'Mossy', url, tool: 'streamlink' }] });
  assert.equal((await srv.state()).captures.some((x) => x.status === 'recording'), true, 'turning it off leaves what is being recorded alone');
  await srv.api('POST', '/api/capture/stop', {});
  await srv.waitFor(async () => (await srv.state()).captures.every((x) => x.status === 'idle'), { what: 'the stop' });
});

test('a channel nobody can check says why, and another preset has a list of its own', media, async () => {
  await set({ on: true, list: [{ name: 'B', url: 'https://example.com/broken/x' }, { name: 'B', url: 'https://example.com/broken/x' }, { url: 'file:///etc' }] });
  await srv.waitFor(async () => (await statusOf()) === 'problem', { what: 'the problem' });
  const { watching, config } = await srv.state();
  assert.match(watching[0].note, /timed out/);
  assert.equal(config.watch.list.length, 1, 'no doubles, only links');
  await srv.api('POST', '/api/preset', { action: 'use', name: 'Neon Picnic' });
  assert.deepEqual((await srv.state()).watching, []);
  await srv.api('POST', '/api/preset', { action: 'use', name: 'Any Show' });
  assert.equal((await srv.state()).config.watch.on, true, 'it belongs to the preset');
  await set({ on: false, list: [] });
});

test('a recording that comes to nothing is tried again later, not every minute', async () => {
  let starts = 0;
  const channel = { url: 'https://x.tv/a', tool: 'streamlink' };
  const w = new Watch({ get: () => ({ on: true, list: [channel] }), check: async () => ({ live: true, title: '' }), recording: () => false, start: async () => { starts += 1; }, every: 999 });
  await w.look(channel);
  w.ended({ url: 'https://X.tv/a/', bytes: 0 });
  await w.look(channel);
  assert.equal(starts, 1);
  w.ended({ url: channel.url, bytes: 5 });
  w.of(channel.url).notBefore = 0;
  await w.look(channel);
  assert.equal(starts, 2, 'a stream that ended and came back is a new recording');
  w.close();
});

test('without an interval it looks every minute, never nonstop', async () => {
  let checks = 0;
  const w = new Watch({ get: () => ({ on: true, list: [{ url, tool: 'streamlink' }] }), check: async () => { checks += 1; return { live: false }; }, recording: () => null, start: () => {}, every: undefined });
  w.refresh();
  await sleep(200);
  w.close();
  assert.equal(checks, 1);
});

test('messages: when a recording starts, drops, comes back, ends or fails', () => {
  const news = captureNews();
  const c = { id: 1, file: 'a.ts', bytes: 0 };
  const say = (status, more) => news({ ...c, status, ...more })?.title;
  assert.deepEqual([say('waiting'), say('recording'), say('recording'), say('reconnecting'), say('recording'), say('idle', { bytes: 5e6 })],
    [undefined, 'Recording Started', undefined, 'The Stream Dropped', 'The Stream Is Back', 'Recording Ended']);
  say('waiting');
  assert.equal(say('idle'), 'Nothing Was Recorded');
  say('waiting');
  assert.deepEqual(news({ ...c, status: 'idle', tool: 'streamlink', trouble: { text: 'Something changed', fix: true } }), { title: 'Nothing Was Recorded', body: 'a.ts: Something changed', level: 'error', fix: 'streamlink' });
  say('recording');
  assert.equal(say('idle', { bytes: 5, stopped: 'by hand' }), undefined);
});

// ---- updates --------------------------------------------------------------------

test('which version is newer', () => {
  assert.ok(newer('8.7.0-1', '8.6.3-1') && newer('8.6.3-2', '8.6.3-1') && newer('2026.12.12', '2026.9.30') && newer('10.0', '9.9'));
  assert.ok(!newer('8.6.3-1', '8.6.3-1') && !newer('8.6.3', '8.6.3-1') && !newer('2026.12.12', '2026.12.12'));
});

test('an update is checked, tried and only then used', { skip: process.platform !== 'win32' && 'uses a Windows program' }, async () => {
  const root = path.join(tmp, 'app');
  const home = path.join(tmp, 'tools');
  fs.mkdirSync(path.join(root, 'tools'), { recursive: true });
  const own = (v) => fs.writeFileSync(path.join(root, 'tools', 'THIRD-PARTY.txt'), `Has:\n\nstreamlink ${v} (BSD)\nyt-dlp 2026.1.1 (The Unlicense)\n`);
  own('8.0.0-1');
  assert.equal(builtIn('streamlink', root), '8.0.0-1');
  assert.equal(builtIn('streamlink', tmp), null);

  // A "streamlink" that starts: Windows' own whoami, in the same folders as the real one.
  const pack = path.join(tmp, 'pack', 'streamlink-9.0.0-1');
  for (const d of ['bin', 'ffmpeg']) fs.mkdirSync(path.join(pack, d), { recursive: true });
  const put = (program) => { fs.copyFileSync(path.join(process.env.SystemRoot, 'System32', program), path.join(pack, 'bin', 'streamlink.exe')); execFileSync(path.join(process.env.SystemRoot, 'System32', 'tar.exe'), ['-a', '-cf', path.join(tmp, 'sl.zip'), '-C', path.join(tmp, 'pack'), 'streamlink-9.0.0-1']); };
  fs.writeFileSync(path.join(pack, 'ffmpeg', 'ffmpeg.exe'), 'not needed');
  put('where.exe'); // fails with --version
  let digest = null;
  const web = http.createServer((req, res) => {
    if (req.url === '/sl.zip') return res.end(fs.readFileSync(path.join(tmp, 'sl.zip')));
    const sum = digest || crypto.createHash('sha256').update(fs.readFileSync(path.join(tmp, 'sl.zip'))).digest('hex');
    res.end(JSON.stringify({ tag_name: '9.0.0-1', assets: [{ name: 'streamlink-9.0.0-1-py315-x86_64.zip', digest: `sha256:${sum}`, size: 1000, browser_download_url: `http://localhost:${web.address().port}/sl.zip` }] }));
  });
  await new Promise((r) => web.listen(0, '127.0.0.1', r));
  const sites = { github: `http://localhost:${web.address().port}` };
  const get = async () => install('streamlink', await newest('streamlink', { sites }), { root, home });
  try {
    digest = 'a'.repeat(64);
    await assert.rejects(get(), /doesn't match its checksum/);
    digest = null;
    await assert.rejects(get(), /doesn't start here, so the old one stays/);
    assert.equal(downloaded('streamlink', root, home), null);
    assert.deepEqual(fs.readdirSync(path.join(home, 'streamlink')), [], 'nothing is left behind');
    // Now one that works: tar.exe knows --version.
    put('tar.exe');
    assert.equal(await get(), '9.0.0-1');
    const first = downloaded('streamlink', root, home).dir;
    assert.equal(path.basename(first), '9.0.0-1');
    // Once more, while the first may be recording: that one is left alone.
    await get();
    assert.ok(fs.existsSync(path.join(first, 'bin', 'streamlink.exe')));
    // A version is the name of a folder, so it can't be just anything.
    for (const version of ['..', '.', '../../x', '', 'latest', undefined]) await assert.rejects(install('streamlink', { version, files: [] }, { root, home }), /isn't a version/, String(version));
    fs.writeFileSync(path.join(home, 'yt-dlp.txt'), 'still here');
    for (const saved of [{ version: '99', folder: '..' }, { version: '..' }]) {
      fs.mkdirSync(path.join(home, 'yt-dlp'), { recursive: true });
      fs.writeFileSync(path.join(home, 'yt-dlp', 'current.json'), JSON.stringify(saved));
      assert.equal(downloaded('yt-dlp', root, home), null);
    }
    assert.ok(fs.existsSync(path.join(home, 'yt-dlp.txt')));
  } finally { web.close(); }
  const dir = path.join(home, 'streamlink', '9.0.0-1-2');
  assert.deepEqual(updatedDirs(root, { home }), [path.join(dir, 'bin')]);
  assert.equal(fs.existsSync(path.join(dir, 'ffmpeg')), false);
  own('9.0.0-1');
  assert.deepEqual(updatedDirs(root, { home }), [], 'a new KandiCUT with the same version uses its own');
  own('8.0.0-1');
  useBuiltIn('streamlink', home);
  assert.deepEqual(updatedDirs(root, { home, tidy: true }), []);
  assert.deepEqual(fs.readdirSync(path.join(home, 'streamlink')), [], 'and the old folders are tidied up');
});

test('on a Mac and Linux it is the package from PyPI, with the parts it asks for', async () => {
  const sum = 'b'.repeat(64);
  const wheel = (name) => [{ filename: `${name}-py3-none-any.whl`, url: 'http://localhost/x', size: 5, digests: { sha256: sum } }];
  const asked = [];
  const web = http.createServer((req, res) => {
    asked.push(req.url);
    res.end(JSON.stringify(req.url.includes('ejs') ? { info: { version: '0.9.0' }, urls: wheel('ejs') } : { info: { version: '2027.1.1', requires_dist: ['yt-dlp-ejs==0.9.0; extra == "default"'] }, urls: wheel('yt') }));
  });
  await new Promise((r) => web.listen(0, '127.0.0.1', r));
  try {
    const found = await newest('yt-dlp', { platform: 'linux', sites: { pypi: `http://localhost:${web.address().port}` } });
    assert.equal(found.version, '2027.1.1');
    assert.deepEqual(found.files.map((f) => f.name), ['yt-py3-none-any.whl', 'ejs-py3-none-any.whl']);
    assert.deepEqual(asked, ['/pypi/yt-dlp/json', '/pypi/yt-dlp-ejs/0.9.0/json']);
  } finally { web.close(); }
  const text = launcher("/Users/o'neil/python3.13", '/a b/site', 'yt_dlp');
  assert.match(text, /^#!\/bin\/sh\nexec '\/Users\/o'\\''neil\/python3\.13' -I -c '/);
});

test('ffmpeg: the same builds as in the app, for every system', async () => {
  const sum = 'c'.repeat(64);
  const asset = (n) => ({ name: `ffmpeg-${n}`, digest: `sha256:${sum}`, size: 5, browser_download_url: `http://localhost/${n}` });
  let probe = '10.2';
  const web = http.createServer((req, res) => {
    if (req.url.startsWith('/redirect/')) return res.writeHead(307, { location: `/download/macos/arm64/1_${req.url.endsWith('ffprobe.zip') ? probe : '10.2'}/${req.url.split('/').pop()}` }).end();
    if (req.url.endsWith('.sha256')) return res.end(`${sum}  x.zip\n`);
    res.end(JSON.stringify({ assets: ['master-latest-win64-gpl.zip', 'n9.1-latest-win64-gpl-9.1.zip', 'n10.1-latest-win64-gpl-10.1.zip', 'n10.1-latest-win64-gpl-shared-10.1.zip', 'n10.1-latest-linux64-gpl-10.1.tar.xz'].map(asset) }));
  });
  await new Promise((r) => web.listen(0, '127.0.0.1', r));
  const at = `http://localhost:${web.address().port}`;
  const ask = (platform, arch) => newest('ffmpeg', { platform, arch, sites: { github: at, mac: at } });
  try {
    const win = await ask('win32', 'x64');
    assert.deepEqual([win.version, win.files.map((f) => f.name)], ['10.1', ['ffmpeg-n10.1-latest-win64-gpl-10.1.zip']]);
    assert.equal((await ask('linux', 'x64')).files[0].name, 'ffmpeg-n10.1-latest-linux64-gpl-10.1.tar.xz');
    await assert.rejects(ask('linux', 'arm64'), /No ffmpeg build/);
    const mac = await ask('darwin', 'arm64');
    assert.deepEqual([mac.version, mac.files.map((f) => f.url), mac.files[0].sha256], ['10.2', ['ffmpeg', 'ffprobe'].map((n) => `${at}/download/macos/arm64/1_10.2/${n}.zip`), sum]);
    probe = '10.1';
    await assert.rejects(ask('darwin', 'arm64'), /just being published/);
  } finally { web.close(); }
});

test('a download may be slow, but not stand still, and only comes over a safe line', async () => {
  const data = Buffer.from('0123456789');
  let stops = false;
  const web = http.createServer((req, res) => {
    let i = 0;
    const more = setInterval(() => { if (stops && i === 3) return; res.write(data.subarray(i, i + 1)); if (++i === data.length) { clearInterval(more); res.end(); } }, 60);
    res.on('close', () => clearInterval(more));
  });
  await new Promise((r) => web.listen(0, '127.0.0.1', r));
  const file = { name: 'tool.zip', url: `http://localhost:${web.address().port}/`, sha256: crypto.createHash('sha256').update(data).digest('hex') };
  const to = path.join(tmp, 'slow.zip');
  try {
    let got = 0;
    await download(file, to, (n) => { got += n; }, { quiet: 0.4 }); // longer than that altogether
    assert.deepEqual([got, fs.readFileSync(to, 'utf8')], [10, '0123456789']);
    stops = true;
    await assert.rejects(download(file, to, () => {}, { quiet: 0.4 }), /download of tool\.zip stopped halfway/);
  } finally { web.closeAllConnections(); web.close(); }
  await assert.rejects(get('http://example.com/tool.zip'), /isn't a safe address/);
});

test('a new ffmpeg has to have every encoder an export uses', () => {
  const info = { video: { width: 1920, height: 1080, fps: 30 }, audio: { codec: 'pcm_s16le' } };
  const used = new Set(FORMATS.filter((f) => !['copy', 'custom'].includes(f.kind)).flatMap(({ id }) => { const { args } = encodeArgs(cleanExport({ format: id }), { info }); return args.filter((_, i) => /^-c:[av]$/.test(args[i - 1])); }));
  assert.deepEqual([...used].sort(), [...ENCODERS].sort());
});

test('a new ffmpeg has to finish an export first, and Undo goes back', { skip: (process.platform !== 'win32' || !FFMPEG || !FFMPEG.includes('.ffmpeg')) && 'uses a Windows program' }, async () => {
  const root = path.join(tmp, 'ff app'), home = path.join(tmp, 'ff tools'), tar = path.join(process.env.SystemRoot, 'System32', 'tar.exe');
  fs.mkdirSync(path.join(root, 'tools'), { recursive: true });
  fs.writeFileSync(path.join(root, 'tools', 'THIRD-PARTY.txt'), 'ffmpeg 9.1 (GPL version 3)\n');
  const pack = path.join(tmp, 'ff pack', 'ffmpeg-n99.0', 'bin');
  fs.cpSync(path.dirname(FFMPEG), pack, { recursive: true });
  fs.writeFileSync(path.join(pack, 'ffplay.exe'), 'not needed');
  const zip = path.join(tmp, 'ff.zip');
  const files = () => { execFileSync(tar, ['-a', '--options', 'zip:compression=store', '-cf', zip, '-C', path.join(tmp, 'ff pack'), 'ffmpeg-n99.0']); return [{ name: 'ffmpeg.zip', url: `http://localhost:${web.address().port}/`, size: fs.statSync(zip).size, sha256: crypto.createHash('sha256').update(fs.readFileSync(zip)).digest('hex') }]; };
  const web = http.createServer((req, res) => fs.createReadStream(zip).pipe(res));
  await new Promise((r) => web.listen(0, '127.0.0.1', r));
  try {
    assert.equal(await install('ffmpeg', { version: '99.0', files: files() }, { root, home }), '99.0');
    const { dir } = downloaded('ffmpeg', root, home);
    assert.deepEqual(updatedDirs(root, { home }), [dir]);
    assert.ok(fs.existsSync(path.join(dir, 'ffprobe.exe')) && !fs.existsSync(path.join(dir, 'ffplay.exe')) && !fs.existsSync(path.join(dir, 'try.mp4')));
    await assert.rejects(tryFfmpeg(dir, '.exe', { seconds: 0.01 }), /didn't manage a test export/, 'one that never finishes');
    fs.copyFileSync(path.join(process.env.SystemRoot, 'System32', 'where.exe'), path.join(pack, 'ffmpeg.exe'));
    await assert.rejects(install('ffmpeg', { version: '100.0', files: files() }, { root, home }), /doesn't start here, so the old one stays/);
    assert.equal(downloaded('ffmpeg', root, home).version, '99.0');
    useBuiltIn('ffmpeg', home);
    assert.deepEqual(updatedDirs(root, { home, tidy: true }), []);
    assert.deepEqual(fs.readdirSync(path.join(home, 'ffmpeg')), []);
  } finally { web.close(); }
});

test('tools that did not come with the app are left alone', media, async () => {
  const { updates } = await srv.state();
  assert.deepEqual([updates.streamlink.mine, updates['yt-dlp'].mine], [false, false]);
  assert.equal((await srv.api('POST', '/api/tools/update', { name: 'streamlink' })).status, 400);
  assert.equal((await srv.api('POST', '/api/tools/update', { name: '__proto__' })).status, 400);
  assert.equal((await srv.api('POST', '/api/tools/builtin', { name: 'yt-dlp' })).status, 400);
  assert.deepEqual((await srv.api('POST', '/api/tools/newest', {})).json, {});
});
