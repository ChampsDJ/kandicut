// yt-dlp: YouTube lives and finished videos, with a stand-in (test/fixtures/fake-yt-dlp.mjs).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { startServer, makeClip, needsMedia, FFMPEG, ROOT, tempDir } from './helpers/harness.js';
import { pickStream } from '../server/capture.js';
import { downloadArgs, downloadProgress, liveArgs, liveLink, notLiveYet, withoutAddresses, ytdlpEnv, sizesOf } from '../server/ytdlp.js';
import { Capture } from '../server/capture.js';
import { unfinished } from '../server/from-start.js';

const tmp = tempDir('ytdlp-test');
const REC = path.join(tmp, 'rec');
const STREAM = path.join(tmp, 'stream.ts');
let srv;
before(async () => {
  fs.mkdirSync(REC, { recursive: true });
  if (FFMPEG) makeClip(STREAM, { seconds: 5, format: 'mpegts' });
  if (FFMPEG) makeParts(path.join(tmp, 'parts'));
  srv = await startServer({
    config: { outputDir: REC, ytdlpPath: path.join(ROOT, 'test', 'fixtures', 'fake-yt-dlp.mjs'), retrySeconds: 1, autoRemux: false },
    env: { FAKE_STREAM_TS: STREAM, FAKE_YT_COUNT: path.join(tmp, 'count'), FAKE_YT_PARTS: path.join(tmp, 'parts'), KANDI_RECONNECT_SECONDS: '0' },
  });
});
after(async () => {
  await srv?.stop();
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});
const start = (event, page, extra = {}) => srv.api('POST', '/api/capture/start', { event, tool: 'yt-dlp', channelUrl: `https://fake.test/${page}`, retrySeconds: 1, ...extra });
const ended = () => srv.waitFor(async () => { const c = (await srv.state()).captures.at(-1); return c?.status === 'idle' && c; }, { what: 'the capture to end', timeout: 20000 });
const leftovers = () => fs.readdirSync(REC).filter((n) => n.startsWith('.'));

test('a link can never be taken for an option, and other settings on the computer are left out', () => {
  for (const args of [liveArgs({}, 'https://x.test/1'), downloadArgs({}, 'https://x.test/1')]) {
    assert.deepEqual(args.slice(-2), ['--', 'https://x.test/1']);
    assert.ok(args.includes('--ignore-config'));
  }
  assert.ok(liveArgs({}, 'x').join(' ').includes('live_status=is_live'), 'a live that ended is not downloaded into the recording');
});

test('a quality is the most to take, and Best takes everything', () => {
  const sort = (args) => args[args.indexOf('-S') + 1];
  for (const make of [liveArgs, downloadArgs]) {
    assert.match(sort(make({}, 'x')), /^res,/);
    assert.match(sort(make({ quality: 'best' }, 'x')), /^res,/);
    assert.match(sort(make({ quality: '720' }, 'x')), /^res:720,/);
  }
  assert.deepEqual(pickStream('best', 'x'), ['x', 'best']);
  assert.deepEqual(pickStream('720', 'x'), ['--stream-sorting-excludes', '>720p60', 'x', 'best,best-unfiltered'], 'a channel with only larger ones is still recorded');
});

test('it finds the tools inside the app, whose folders join PATH after the start', () => {
  const before = process.env.PATH;
  try {
    process.env.PATH = `/tools/yt-dlp${path.delimiter}${before}`;
    assert.ok(ytdlpEnv().PATH.startsWith('/tools/yt-dlp'));
  } finally { process.env.PATH = before; }
});

test("a channel's own page means what it streams now", () => {
  assert.equal(liveLink('https://www.youtube.com/@neonpicnic'), 'https://www.youtube.com/@neonpicnic/live');
  assert.equal(liveLink('https://youtube.com/channel/UC123/'), 'https://youtube.com/channel/UC123/live');
  for (const same of ['https://www.youtube.com/watch?v=abc', 'https://www.youtube.com/@neonpicnic/live', 'https://youtu.be/abc', 'https://vimeo.com/1']) assert.equal(liveLink(same), same);
  assert.ok(notLiveYet('ERROR: [youtube] x: This live event will begin in 3 hours.'));
  assert.ok(!notLiveYet('ERROR: [youtube] x: This video is unavailable'));
});

test("the log doesn't tell anyone your internet address", () => {
  const line = "[https @ 01] Opening 'https://rr6---sn-x.googlevideo.com/videoplayback/id/7/ip/203.0.113.9/seg.ts' for reading";
  assert.equal(withoutAddresses(line), "[https @ 01] Opening '(video address)' for reading");
  assert.equal(withoutAddresses('https://x.test/a?b=1&ip=203.0.113.9'), '(video address)');
  assert.equal(withoutAddresses('Extracting URL: https://www.youtube.com/watch?v=abc'), 'Extracting URL: https://www.youtube.com/watch?v=abc');
});

test('download progress: picture, then sound, never backwards', () => {
  const lines = [];
  const job = { progress: 0 };
  const read = downloadProgress((l) => lines.push(l));
  const at = (text) => { read(text, job); return Number(job.progress.toFixed(3)); };
  assert.equal(at('[download] Destination: video.f1.mp4\nkandi   5'), 0);
  assert.equal(at('0.0%\n'), 0.5);
  assert.equal(at('[download] Destination: video.f2.m4a\nkandi  0.0%\n'), 0.93, 'it said no sizes');
  assert.equal(at('kandi 100.0%\n'), 0.98);
  assert.equal(lines.length, 2);
});

test('a live is recorded', needsMedia, async () => {
  const res = await start('50', 'live');
  assert.equal(res.status, 200, res.text);
  assert.deepEqual([res.json.file, res.json.tool], ['Neon-50.ts', 'yt-dlp']);
  assert.equal((await ended()).bytes, fs.statSync(STREAM).size);
  assert.deepEqual(fs.readFileSync(path.join(REC, 'Neon-50.ts')), fs.readFileSync(STREAM));
  const again = await start('50', 'live');
  assert.equal(again.status, 409);
  assert.match(again.text, /already exists/);
});

test('a live that has not begun is waited for', needsMedia, async () => {
  assert.equal((await start('51', 'soon')).json.status, 'waiting');
  const c = await ended();
  assert.equal(c.bytes, fs.statSync(STREAM).size);
  assert.match(c.log.join('\n'), /Not live yet\. Checking again in 1 seconds/);
});

/** What yt-dlp leaves behind of a live stream: picture and sound as fragmented .mp4 files of their own. */
function makeParts(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const whole = path.join(tmp, 'whole.mp4');
  if (!fs.existsSync(whole)) makeClip(whole, { seconds: 5 });
  for (const [name, map] of [['picture.mp4', '0:v:0'], ['sound.mp4', '0:a:0']]) execFileSync(FFMPEG, ['-v', 'error', '-y', '-i', whole, '-map', map, '-c', 'copy', '-movflags', 'frag_keyframe+empty_moov+default_base_moof', '-f', 'mp4', path.join(dir, name)]);
}
const joined = (event) => srv.waitFor(async () => (await srv.state()).jobs.find((j) => j.type === 'join' && j.label.includes(event) && !['queued', 'running'].includes(j.status)), { what: 'the parts to be put together' });

test('a live stream from its start: stopped or ended, picture and sound become one .ts', needsMedia, async () => {
  for (const [event, mode] of [['61', 'live'], ['62', 'ends-live']]) {
    const res = await start(event, mode, { fromStart: true, convert: event === '62' });
    assert.equal(res.status, 200, res.text);
    assert.equal(res.json.fromStart, true);
    const c = await srv.waitFor(async () => (await srv.state()).captures.find((x) => x.file === `Neon-${event}.ts` && x.status === 'recording'), { what: 'it to record' });
    assert.ok(c.bytes > 10000);
    assert.equal(leftovers().length, 1, 'in a hidden folder');
    if (mode === 'live') {
      const still = await fetch(`${srv.url}/api/capture/still?id=${c.id}`);
      assert.equal(still.headers.get('content-type'), 'image/jpeg', 'with a picture of it');
      await srv.api('POST', '/api/capture/stop', {});
    }
    await ended();
    const job = await joined(event);
    assert.equal(job.status, 'done', job.error);
    const info = await srv.api('GET', `/api/probe?file=Neon-${event}.ts`);
    assert.ok(Math.abs(info.json.duration - 5) < 0.5, `${info.json.duration} s`);
    assert.deepEqual([info.json.video.codec, info.json.audio.codec], ['h264', 'aac']);
    assert.deepEqual(leftovers(), []);
    // Set times are found by when the stream began, not when you pressed Start.
    const began = JSON.parse(fs.readFileSync(path.join(srv.dataDir, 'recordings.json'), 'utf8'));
    const [, { startedAt }] = Object.entries(began).find(([k]) => k.toLowerCase().includes(`neon-${event}`));
    assert.ok(Math.abs(Date.now() - 3600000 - startedAt) < 60000, 'an hour ago');
  }
  await srv.waitFor(async () => fs.existsSync(path.join(REC, 'Neon-62.mp4')), { what: 'the .mp4' });
  assert.equal((await start('61', 'live', { fromStart: true })).status, 409, 'never replaced without asking');
  assert.equal((await start('63', 'video', { fromStart: true })).json.download?.file ?? 'Neon-63.mp4', 'Neon-63.mp4', 'a finished video is just downloaded');
});

test('a recording from the start that was never finished is finished at the next start', needsMedia, async () => {
  const mine = path.join(tmp, 'unfinished'); // the other server here also looks for these in its own folder, 8 s after it starts
  const work = path.join(mine, '.kandicut-live-old');
  makeParts(work);
  fs.renameSync(path.join(work, 'picture.mp4'), path.join(work, 'live.f299.mp4.part'));
  fs.renameSync(path.join(work, 'sound.mp4'), path.join(work, 'live.f140.mp4.part'));
  fs.writeFileSync(path.join(work, 'about.json'), JSON.stringify({ fileName: 'Neon-64.ts' }));
  fs.writeFileSync(path.join(mine, 'Neon-64.ts'), 'somebody else\'s');
  assert.deepEqual(unfinished([mine]), [], 'somebody may still be recording into it');
  const old = (Date.now() - 600000) / 1000;
  for (const f of [...fs.readdirSync(work).map((n) => path.join(work, n)), work]) fs.utimesSync(f, old, old);
  const other = await startServer({ config: { outputDir: mine }, env: { KANDI_FINISH_MS: '100' } });
  try {
    await other.waitFor(async () => (await other.state()).jobs.some((j) => j.type === 'join' && j.status === 'done'), { what: 'it to be put together' });
  } finally { await other.stop(); }
  assert.equal(fs.readFileSync(path.join(mine, 'Neon-64.ts'), 'utf8'), 'somebody else\'s');
  assert.ok(fs.readdirSync(mine).some((n) => /^.*Neon-64 \(2\)\.ts$/.test(n)), fs.readdirSync(mine).join());
  assert.equal(fs.existsSync(work), false);
});

test('waiting can be stopped, and leaves no empty file', needsMedia, async () => {
  fs.writeFileSync(path.join(tmp, 'count'), '-1000');
  await start('52', 'soon');
  await srv.waitFor(async () => /Not live yet/.test((await srv.state()).captures.at(-1).log.join()), { what: 'the first check' });
  await srv.api('POST', '/api/capture/stop', {});
  await ended();
  assert.equal(fs.existsSync(path.join(REC, 'Neon-52.ts')), false);
});

test('a finished video is downloaded, as an .mp4 of this event', needsMedia, async () => {
  const { json } = await start('53', 'video', { stage: 'Main' });
  assert.equal(json.download.label, 'Download Neon Picnic 2025 → Neon-53 - Main.mp4');
  const [job] = await srv.waitJobs([json.download.id]);
  assert.equal(job.status, 'done', job.error);
  assert.deepEqual(fs.readFileSync(path.join(REC, 'Neon-53 - Main.mp4')), fs.readFileSync(STREAM));
  assert.match(job.command, /-S res,fps/);
  await srv.api('PUT', '/api/config', { videoQuality: '480' });
  assert.deepEqual(leftovers(), []);
  assert.equal((await start('53', 'video', { stage: 'Main' })).status, 409, 'never replaced without asking');
  const [over] = await srv.waitJobs([(await start('53', 'video', { stage: 'Main', overwrite: true })).json.download.id]);
  assert.equal(over.status, 'done', over.error);
  assert.match(over.command, /-S res:480,fps/);
  await srv.api('PUT', '/api/config', { videoQuality: 'best' });
});

test('a video in several sizes: the page is told which, and gets the one you chose', needsMedia, async () => {
  const { choose } = (await start('58', 'sized-video', { choose: true })).json;
  assert.equal(choose.title, 'Neon Picnic 2025');
  // Of two pictures the one yt-dlp takes too, with the sound that goes with it. Without a size it's worked out.
  assert.deepEqual(choose.sizes, [{ size: 2160, fps: 60, bytes: 201e6 }, { size: 1080, fps: 60, bytes: 100e6 }, { size: 720, fps: 30, bytes: 41e6 }]);
  assert.deepEqual((await srv.state()).jobs.filter((j) => /Neon-58/.test(j.label)), [], 'nothing is downloaded yet');
  const { download } = (await start('58', 'sized-video', { choose: true, size: 1080 })).json;
  const [job] = await srv.waitJobs([download.id]);
  assert.match(job.command, /-S res:1080,fps/);
  const only = (await start('59', 'video', { choose: true })).json.download;
  assert.ok(only, 'nothing to choose from');
  await srv.waitJobs([only.id]);
  const odd = (await start('60', 'sized-video', { size: '1;x' })).json.download;
  const [safe] = await srv.waitJobs([odd.id]); // the next test counts what's left of downloads
  assert.doesNotMatch(safe.command, /1;x/);
  // Upright, one file with picture and sound, and sites that say nothing.
  assert.deepEqual(sizesOf([{ height: 1920, width: 1080, fps: 30, vcodec: 'avc1', acodec: 'mp4a', filesize_approx: 5 }], 10), [{ size: 1080, fps: 30, bytes: 5 }]);
  assert.deepEqual([sizesOf(undefined), sizesOf([{ vcodec: 'avc1' }]), sizesOf([{ height: 480, width: 854 }])], [[], [], [{ size: 480, fps: 0, bytes: 0 }]]);
});

test("a download doesn't hold up the other jobs, and canceling it leaves nothing behind", needsMedia, async () => {
  const { download } = (await start('54', 'slow-video')).json;
  await srv.waitFor(async () => (await srv.state()).jobs.find((j) => j.id === download.id).progress > 0.4, { what: 'progress' });
  assert.equal(leftovers().length, 1);
  assert.deepEqual((await srv.state()).recordings?.filter((f) => /video/.test(f.name)) ?? [], [], 'not listed while half-done');
  const next = await start('55', 'video');
  const [job] = await srv.waitJobs([next.json.download.id]);
  assert.equal(job.status, 'done', job.error);
  await srv.api('POST', `/api/jobs/${download.id}/cancel`, {});
  const [stopped] = await srv.waitJobs([download.id]);
  assert.equal(stopped.status, 'canceled');
  assert.deepEqual(leftovers(), []);
  assert.equal(fs.existsSync(path.join(REC, 'Neon-54.mp4')), false);
});

test("a moment without internet doesn't end the wait for a live", needsMedia, async () => {
  assert.equal((await start('57', 'hiccup')).json.status, 'waiting');
  const c = await ended();
  assert.equal(c.bytes, fs.statSync(STREAM).size, c.log.join('\n'));
  assert.equal(c.log.filter((l) => /That check didn't work/.test(l)).length, 2);
});

test('a stream that comes and goes within a second still ends', async () => {
  const tool = path.join(tmp, 'burst.mjs');
  const once = path.join(tmp, 'burst-done');
  fs.writeFileSync(tool, `import fs from 'node:fs';
if (fs.existsSync(${JSON.stringify(once)})) { console.error('ERROR: The channel is not currently live'); process.exit(1); }
fs.writeFileSync(${JSON.stringify(once)}, ''); fs.writeSync(1, Buffer.alloc(1880));`);
  const capture = new Capture();
  const done = new Promise((r) => { capture.start({ id: 1, tool: 'yt-dlp', bin: tool, url: 'https://fake.test/x', retrySeconds: 1, outPath: path.join(tmp, 'burst.ts'), fileName: 'burst.ts', reconnectSeconds: 2, onEnd: r }); });
  const state = await Promise.race([done, new Promise((r) => { setTimeout(r, 15000, null).unref(); })]);
  if (!state) capture.stop();
  assert.ok(state, 'it went on looking forever');
  assert.equal(state.bytes, 1880);
  assert.match(state.log.join('\n'), /didn't come back within 2 seconds/);
});

test('links it can’t use say why', needsMedia, async () => {
  const bad = await start('56', 'nothing');
  assert.equal(bad.status, 400);
  assert.match(bad.text, /yt-dlp can't use that link: xx: This video is unavailable/);
  assert.equal(bad.json.fix, undefined, 'a newer yt-dlp changes nothing about that');
  const old = await start('56', 'outdated');
  assert.deepEqual([old.status, old.json.error, old.json.fix], [400, "yt-dlp can't use that link: xx: Unable to extract player response", 'yt-dlp']);
  assert.match((await start('56', 'list')).text, /list of videos/);
  assert.deepEqual(fs.readdirSync(REC).filter((n) => n.includes('56')), []);
});
