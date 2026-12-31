// When KandiCUT says no, so nothing gets lost: files in use, names that appear meanwhile, tools without a checksum, recordings without a picture.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { FFMPEG, needsMedia, makeClip, ROOT, startServer, tempDir } from './helpers/harness.js';
import { JobManager } from '../server/jobs.js';
import { Captures } from '../server/capture.js';
import { newest } from '../server/updates.js';

const tmp = tempDir('refusals');
const REC = path.join(tmp, 'rec'), SETS = path.join(tmp, 'sets');
let srv;
before(async () => {
  for (const d of [REC, SETS]) fs.mkdirSync(d);
  if (needsMedia.skip) return;
  makeClip(path.join(REC, 'Neon.mp4'), { seconds: 20 });
  execFileSync(FFMPEG, ['-v', 'error', '-f', 'lavfi', '-i', 'sine=duration=20', '-c:a', 'aac', '-aac_coder', 'twoloop', path.join(REC, 'Only Sound.mp4')]);
  srv = await startServer({
    config: { outputDir: REC, setsDir: SETS, captureName: '{event}', streamlinkPath: path.join(ROOT, 'test/fixtures/fake-streamlink.mjs'), ytdlpPath: path.join(ROOT, 'test/fixtures/fake-yt-dlp.mjs') },
    env: { FAKE_STREAM_TS: path.join(REC, 'Neon.mp4'), KANDI_RECONNECT_SECONDS: '0' }, desktop: () => null,
  });
});
after(async () => { await srv?.stop(); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); });
const no = async (method, url, body, status, why) => { const r = await srv.api(method, url, body); assert.equal(r.status, status, `${url}: ${r.text.slice(0, 200)}`); assert.match(r.json.error, why); };

test('a recording without a picture', needsMedia, async () => {
  await srv.api('PUT', '/api/config', { exportAs: { format: 'h264' } });
  await no('POST', '/api/export', { source: 'Only Sound.mp4', segments: [{ start: 0, end: 5, name: 'Mossy', filename: 'a.mp4' }] }, 400, /has no picture/);
  await no('POST', '/api/clip', { source: 'Only Sound.mp4', start: '0', length: 5, name: 'x' }, 400, /no picture/);
  await srv.api('PUT', '/api/config', { exportAs: { format: 'original' } });
});

test('while a download runs, its file is nobody else\'s, and KandiCUT doesn\'t restart', needsMedia, async () => {
  const link = 'https://fake.test/slow-video';
  const { json } = await srv.api('POST', '/api/capture/start', { event: 'Slow', tool: 'yt-dlp', channelUrl: link });
  assert.ok(json.download, JSON.stringify(json));
  const again = await srv.api('POST', '/api/downloads', { videos: [{ url: link, name: 'Slow' }] });
  assert.deepEqual([again.json.queued, again.json.skipped], [[], ['Slow']], 'left out, not made twice');
  await no('POST', '/api/addons/restart', {}, 409, /A job is still running/);
  // Somebody else's file with that name appears meanwhile: it stays.
  fs.writeFileSync(path.join(REC, 'Slow.mp4'), 'mine');
  await srv.api('POST', '/api/jobs/cancel-all', {});
  await srv.waitFor(async () => (await srv.state()).jobs.every((j) => !['queued', 'running'].includes(j.status)), { what: 'it to stop' });
  assert.equal(fs.readFileSync(path.join(REC, 'Slow.mp4'), 'utf8'), 'mine');
});

test('a file that appears during a download is never replaced', needsMedia, async () => {
  const [id] = (await srv.api('POST', '/api/downloads', { videos: [{ url: 'https://fake.test/video', name: 'Quick' }] })).json.queued;
  fs.writeFileSync(path.join(REC, 'Quick.mp4'), 'mine');
  const [job] = await srv.waitJobs([id]);
  assert.equal(job.status, 'failed');
  assert.match(job.error, /appeared in the meantime/);
  assert.equal(fs.readFileSync(path.join(REC, 'Quick.mp4'), 'utf8'), 'mine');
  assert.deepEqual(fs.readdirSync(REC).filter((f) => f.startsWith('.')), []);
});

test('while something is recorded: no other preset, no restart, no deleting', needsMedia, async () => {
  const { json: c } = await srv.api('POST', '/api/capture/start', { event: 'Live', channelUrl: 'https://fake.test/slow', retrySeconds: 1 });
  await srv.waitFor(async () => (await srv.state()).captures.some((x) => x.status === 'recording'), { what: 'the recording' });
  await no('POST', '/api/preset', { action: 'use', name: 'Any Show' }, 409, /Stop the capture/);
  await no('POST', '/api/addons/restart', {}, 409, /A capture is running/);
  await no('POST', '/api/files/delete', { name: c.file, confirm: true, forGood: true }, 409, /being recorded right now/);
  await srv.api('POST', '/api/capture/stop', { id: c.id });
  await srv.waitFor(async () => (await srv.state()).captures.every((x) => x.status === 'idle'), { what: 'the end' });
});

test('a part of a video: the end of it, and parts that are not there', needsMedia, async () => {
  const size = fs.statSync(path.join(REC, 'Neon.mp4')).size;
  const part = async (range) => { const r = await fetch(`${srv.url}/media/Neon.mp4`, { headers: { Range: range, Connection: 'close' } }); const b = await r.arrayBuffer(); return [r.status, r.headers.get('content-range'), b.byteLength]; };
  assert.deepEqual(await part('bytes=-10'), [206, `bytes ${size - 10}-${size - 1}/${size}`, 10]);
  assert.deepEqual(await part(`bytes=${size - 3}-999999999999`), [206, `bytes ${size - 3}-${size - 1}/${size}`, 3]);
  for (const r of [`bytes=${size}-`, 'bytes=9-3']) assert.deepEqual((await part(r)).slice(0, 2), [416, `bytes */${size}`], r);
});

test('a program that is not there ends its job with a reason, and the list of jobs stays short', async () => {
  const jobs = new JobManager();
  const done = new Promise((r) => jobs.on('job', (j) => j.status === 'failed' && r(j)));
  jobs.add({ type: 'x', label: 'x', bin: path.join(tmp, 'not-there'), args: [] });
  assert.match((await done).error, /installed and on PATH/);
  for (let i = 0; i < 60; i++) { const { id } = jobs.add({ type: 'x', label: `${i}`, bin: process.execPath, args: ['-e', 'setTimeout(() => {}, 9000)'], lane: 'l' }); if (i) jobs.cancel(id); }
  assert.ok(jobs.list().length <= 53, `${jobs.list().length}`);
  assert.ok(jobs.list().some((j) => j.status === 'running'), 'what runs is never dropped from it');
  jobs.close();
});

test('a schedule that cannot start says so, and another recording with that name stays', async () => {
  const captures = new Captures(), file = path.join(tmp, 'there.ts');
  const over = new Promise((onEnd) => captures.start({ tool: 'yt-dlp', bin: 'none', url: 'https://x.test/live', retrySeconds: 1, startAt: Date.now() + 300, outPath: file, fileName: 'there.ts', reconnectSeconds: 0, onEnd }));
  fs.writeFileSync(file, 'mine');
  const state = await over;
  assert.match(state.log.join('\n'), /Couldn't start: EEXIST/);
  assert.equal(fs.readFileSync(file, 'utf8'), 'mine');
});

test('a newer tool without a checksum, or from another place, is not used', async () => {
  let asset = {}, location = '/x/1_9.9/ffmpeg.zip', wheel = {};
  const web = http.createServer((req, res) => {
    if (req.url.startsWith('/redirect/')) return res.writeHead(307, { location }).end();
    if (req.url.endsWith('.sha256')) return res.end('<html>');
    res.end(JSON.stringify(req.url.includes('/pypi/') ? { info: { version: '9.9' }, urls: [wheel] } : { tag_name: '9.9', assets: [asset] }));
  });
  await new Promise((r) => web.listen(0, '127.0.0.1', r));
  const at = `http://localhost:${web.address().port}`;
  const ask = (name, platform, arch = 'x64') => newest(name, { platform, arch, sites: { github: at, mac: at, pypi: at } });
  try {
    for (const digest of [undefined, null, 'md5:abc']) {
      asset = { name: 'ffmpeg-n9.9-latest-win64-gpl-9.9.zip', digest, browser_download_url: `${at}/x` };
      await assert.rejects(ask('ffmpeg', 'win32'), /no checksum/);
      asset = { name: 'streamlink-9.9-1-py313-x86_64.zip', digest, browser_download_url: `${at}/x` };
      await assert.rejects(ask('streamlink', 'win32'), /no checksum/);
    }
    await assert.rejects(ask('ffmpeg', 'darwin', 'arm64'), /no checksum/);
    location = 'https://elsewhere.test/x/1_9.9/ffmpeg.zip';
    await assert.rejects(ask('ffmpeg', 'darwin', 'arm64'), /can't be used here/);
    wheel = { filename: 'yt_dlp-9.9-py3-none-any.whl', url: `${at}/w`, digests: { sha256: 'nope' } };
    await assert.rejects(ask('yt-dlp', 'linux'), /can't be used here/);
  } finally { web.close(); }
});
