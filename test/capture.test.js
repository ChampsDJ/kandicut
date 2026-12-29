// Capture end to end, with a fake streamlink (test/fixtures/fake-streamlink.mjs)
// that waits offline, goes live, writes a real .ts file, and can be stopped.
// Runs in throwaway folders; needs ffmpeg for the test stream and the convert.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { Capture, Captures } from '../server/capture.js';
import { troubleIn } from '../public/js/trouble.js';
import { startServer, makeClip, mediaDuration, needsMedia, FFMPEG, ROOT, tempDir, sleep } from './helpers/harness.js';

const FAKE = path.join(ROOT, 'test', 'fixtures', 'fake-streamlink.mjs');
const tmp = tempDir('capture-test');
const REC = path.join(tmp, 'rec');
const STREAM = path.join(tmp, 'stream.ts'); // what the fake "channel" sends: 20 s
let srv;

before(async () => {
  fs.mkdirSync(REC, { recursive: true });
  if (FFMPEG) makeClip(STREAM, { seconds: 20, format: 'mpegts' });
  srv = await startServer({
    config: { outputDir: REC, streamlinkPath: FAKE, retrySeconds: 1, autoRemux: true },
    env: { FAKE_STREAM_TS: STREAM, KANDI_RECONNECT_SECONDS: '0' }, // here, the end of the stream is the end
  });
});

after(async () => {
  await srv?.stop();
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

let lastJobId = 0; // jobs made after the latest start() are the ones to look at
async function start(event, extra = {}) {
  lastJobId = Math.max(0, ...(await srv.state()).jobs.map((j) => j.id));
  return srv.api('POST', '/api/capture/start', { event, retrySeconds: 1, ...extra });
}
const captureOf = async () => (await srv.state()).captures.at(-1) ?? { status: 'idle' };

/** Wait for the capture to finish, noting every status it passed through. */
async function watchCapture(timeout = 30000) {
  const seen = [];
  const final = await srv.waitFor(async () => {
    const c = await captureOf();
    if (seen.at(-1) !== c.status) seen.push(c.status);
    return c.status === 'idle' && c;
  }, { timeout, every: 50, what: 'the capture to end' });
  return { seen, final };
}

async function convertJobFor(name) {
  const job = await srv.waitFor(async () => (await srv.state()).jobs.find((j) => j.id > lastJobId && j.type === 'remux' && j.file === name), { timeout: 5000, what: `a convert job for ${name}` });
  const [done] = await srv.waitJobs([job.id]);
  return done;
}

test('a capture that can\'t start leaves nothing in the list', () => {
  const file = path.join(REC, 'there.ts');
  fs.writeFileSync(file, 'x');
  const captures = new Captures();
  assert.throws(() => captures.start({ tool: 'yt-dlp', url: 'https://www.youtube.com/@x', outPath: file, fileName: 'there.ts', bin: 'none', retrySeconds: 1 }), /EEXIST/);
  assert.deepEqual([captures.list(), captures.busy, fs.readFileSync(file, 'utf8')], [[], false, 'x']);
  fs.rmSync(file);
});

test('the tool check sees the (fake) streamlink', needsMedia, async () => {
  const tools = await srv.waitFor(async () => (await srv.state()).tools, { what: 'the tool check' });
  assert.equal(tools?.streamlink?.ok, true, JSON.stringify(tools?.streamlink));
});

test('waits while the channel is offline, records when it goes live, then converts to .mp4', needsMedia, async () => {
  const res = await start('50', { channelUrl: 'https://fake.test/offline-then-live' });
  assert.equal(res.status, 200, res.text);
  assert.equal(res.json.status, 'waiting');
  assert.equal(res.json.file, 'Neon-50.ts');
  assert.match(res.json.command, /--retry-streams 1 --output .*Neon-50\.ts https:\/\/fake\.test\/offline-then-live best/);
  const { seen, final } = await watchCapture();
  assert.deepEqual(seen.filter((s) => s !== 'stopping'), ['waiting', 'recording', 'idle']);
  assert.ok(final.log.filter((l) => /Waiting for streams/.test(l)).length >= 2, final.log.join('\n'));
  assert.equal(final.bytes, fs.statSync(STREAM).size, 'the whole stream was saved');
  assert.match(final.log.join('\n'), /Saved Neon-50\.ts/);
  const job = await convertJobFor('Neon-50.ts');
  assert.equal(job.status, 'done', job.error);
  assert.ok(Math.abs(mediaDuration(path.join(REC, 'Neon-50.mp4')) - 20) < 1.5);
  assert.ok(fs.existsSync(path.join(REC, 'Neon-50.ts')), 'the .ts is kept');
});

test('while recording: not the same stream or file twice, no deleting the file, no changing the folder; Stop keeps what was recorded', needsMedia, async () => {
  const res = await start('51', { channelUrl: 'https://fake.test/slow' });
  assert.equal(res.status, 200, res.text);
  try {
    await srv.waitFor(async () => (await captureOf()).status === 'recording', { what: 'recording' });
    await sleep(2500); // some of the stream arrives
    // A picture of it, made at most every 45 s. Its length and size come once it's done.
    const still = async (id) => { const r = await fetch(`${srv.url}/api/capture/still?id=${id}`); return { status: r.status, type: r.headers.get('content-type'), bytes: Buffer.from(await r.arrayBuffer()) }; };
    const { id } = await captureOf();
    const first = await still(id);
    assert.deepEqual([first.status, first.type, first.bytes.subarray(0, 2).toString('hex')], [200, 'image/jpeg', 'ffd8']);
    assert.ok(first.bytes.equals((await still(id)).bytes), 'the same one for a while');
    for (const no of [id + 1, 'x', '']) assert.equal((await still(no)).status, 404);
    assert.deepEqual((await srv.api('GET', '/api/about?file=Neon-51.ts')).json, { sets: [] });
    for (const [event, link] of [['52', 'https://fake.test/slow/'], ['51', 'https://fake.test/live']]) {
      const again = await start(event, { channelUrl: link });
      assert.equal(again.status, 409, again.text);
      assert.match(again.text, /being recorded right now/);
    }
    const del = await srv.api('POST', '/api/files/delete', { folder: 'recordings', name: 'Neon-51.ts', confirm: true });
    assert.equal(del.status, 409, del.text);
    const move = await srv.api('PUT', '/api/config', { outputDir: path.join(tmp, 'elsewhere') });
    assert.equal(move.status, 409, move.text);
  } finally {
    assert.equal((await srv.api('POST', '/api/capture/stop', {})).json.stopped, true);
  }
  const { final } = await watchCapture();
  assert.ok(final.bytes > 0 && final.bytes < fs.statSync(STREAM).size, `partial: ${final.bytes}`);
  const job = await convertJobFor('Neon-51.ts');
  assert.equal(job.status, 'done', job.error);
  const d = mediaDuration(path.join(REC, 'Neon-51.mp4'));
  assert.ok(d > 0.5 && d < 19, `the part that was recorded plays: ${d}s`);
});

test('several streams at once, each in its own file; stopping one leaves the others', needsMedia, async () => {
  const captures = async () => (await srv.state()).captures;
  for (const stage of ['Main Stage', 'Tent']) assert.equal((await start('60', { stage, channelUrl: `https://fake.test/slow?${stage[0]}` })).status, 200, stage);
  assert.equal((await start('60', { stage: 'tent', channelUrl: 'https://fake.test/slow?other' })).status, 409, 'two stages with one name');
  try {
    await srv.waitFor(async () => (await captures()).filter((c) => c.status === 'recording').length === 2, { what: 'both recording' });
    await sleep(2000);
    const [main] = await captures();
    assert.equal((await srv.api('POST', '/api/capture/stop', { id: main.id })).json.stopped, true);
    await srv.waitFor(async () => (await captures())[0].status === 'idle', { what: 'the first to stop' });
    const [a, b] = await captures();
    assert.deepEqual([a.stage, a.file, b.stage, b.status], ['Main Stage', 'Neon-60 - Main Stage.ts', 'Tent', 'recording']);
    assert.equal((await srv.api('PUT', '/api/config', { outputDir: path.join(tmp, 'elsewhere') })).status, 409, 'one still records');
    assert.equal((await srv.api('POST', '/api/files/delete', { folder: 'recordings', name: b.file, confirm: true })).status, 409);
  } finally { await srv.api('POST', '/api/capture/stop', {}); }
  await srv.waitFor(async () => (await captures()).every((c) => c.status === 'idle'), { what: 'all to stop' });
  for (const stage of ['Main Stage', 'Tent']) {
    assert.equal((await convertJobFor(`Neon-60 - ${stage}.ts`)).status, 'done');
    assert.ok(mediaDuration(path.join(REC, `Neon-60 - ${stage}.mp4`)) > 0.5, stage);
  }
  lastJobId = Math.max(...(await srv.state()).jobs.map((j) => j.id));
});

test('stopping before the channel goes live records nothing and converts nothing', needsMedia, async () => {
  assert.equal((await start('53', { channelUrl: 'https://fake.test/offline' })).status, 200);
  await sleep(1500);
  assert.equal((await captureOf()).status, 'waiting');
  await srv.api('POST', '/api/capture/stop', {});
  const { final } = await watchCapture();
  assert.equal(final.bytes, 0);
  assert.match(final.log.join('\n'), /Nothing was recorded/);
  assert.ok(!fs.existsSync(path.join(REC, 'Neon-53.ts')));
  await sleep(500);
  assert.deepEqual((await srv.state()).jobs.filter((j) => j.id > lastJobId), [], 'no convert job');
});

test('a schedule: starts at its time, stops at its time, and remembers when it began', needsMedia, async () => {
  for (const [bad, why] of [[{ stopAt: Date.now() - 1000 }, /already over/], [{ startAt: Date.now() + 9e5, stopAt: Date.now() + 5e5 }, /after the start/], [{ startAt: 'soon' }, /isn't a date/]]) {
    const res = await start('70', { channelUrl: 'https://fake.test/slow', ...bad });
    assert.equal(res.status, 400);
    assert.match(res.json.error, why);
  }
  const startAt = Date.now() + 2500;
  assert.equal((await start('70', { channelUrl: 'https://fake.test/slow', startAt, stopAt: startAt + 5000 })).status, 200);
  assert.equal((await captureOf()).status, 'scheduled');
  assert.ok(!fs.existsSync(path.join(REC, 'Neon-70.ts')));
  const { seen, final } = await watchCapture();
  assert.ok(seen.includes('recording'), seen.join());
  assert.ok(final.recordingSince >= startAt && final.endedAt >= startAt + 5000 && final.endedAt < startAt + 12000);
  assert.match(final.log.join('\n'), /It's the stop time/);
  assert.equal((await convertJobFor('Neon-70.ts')).status, 'done');
  const { json } = await srv.api('GET', '/api/recording?file=Neon-70.mp4');
  assert.deepEqual(json, { startedAt: final.recordingSince, drops: [] });
});

test('canceling a schedule leaves an older recording with that name alone', needsMedia, async () => {
  const file = path.join(REC, 'Neon-71.ts');
  fs.writeFileSync(file, 'an older one');
  assert.equal((await start('71', { channelUrl: 'https://fake.test/live', startAt: Date.now() + 60000, overwrite: true })).status, 200);
  await srv.api('POST', '/api/capture/stop', {});
  const { final } = await watchCapture();
  assert.equal(final.bytes, 0);
  assert.equal(fs.readFileSync(file, 'utf8'), 'an older one');
  await sleep(300);
  assert.deepEqual((await srv.state()).jobs.filter((j) => j.id > lastJobId), []);
  const { json } = await srv.api('GET', '/api/recording?file=Neon-71.ts');
  assert.deepEqual([json.startedAt, json.endedAt > 0], [null, true], 'only the file\'s date is known');
  fs.rmSync(file);
});

test('an existing recording is never overwritten without saying so', needsMedia, async () => {
  const before = fs.statSync(path.join(REC, 'Neon-50.ts')).mtimeMs;
  const res = await start('50', { channelUrl: 'https://fake.test/live' });
  assert.equal(res.status, 409);
  assert.match(res.json.error, /already exist/);
  assert.equal(fs.statSync(path.join(REC, 'Neon-50.ts')).mtimeMs, before);

  const ok = await start('50', { channelUrl: 'https://fake.test/live', overwrite: true });
  assert.equal(ok.status, 200, ok.text);
  assert.match(ok.json.command, /--force/);
  const { final } = await watchCapture();
  assert.equal(final.bytes, fs.statSync(STREAM).size);
  assert.equal((await convertJobFor('Neon-50.ts')).status, 'done');
});

test('recording a Vol again asks before its .mp4 is replaced, even when the .ts is gone', needsMedia, async () => {
  const mp4 = path.join(REC, 'Neon-58.mp4');
  fs.writeFileSync(mp4, 'the full show');
  const res = await start('58', { channelUrl: 'https://fake.test/live' });
  assert.equal(res.status, 409);
  assert.match(res.json.error, /^Neon-58\.mp4 already exists$/);
  fs.writeFileSync(path.join(REC, 'Neon-58.ts'), 'x');
  assert.match((await start('58', { channelUrl: 'https://fake.test/live' })).json.error, /^Neon-58\.ts and Neon-58\.mp4 already exist$/);
  assert.equal(fs.readFileSync(mp4, 'utf8'), 'the full show');
  assert.equal((await captureOf()).status, 'idle');
});

test('with Auto-Convert off, a capture is left as .ts', needsMedia, async () => {
  await srv.api('PUT', '/api/config', { autoRemux: false });
  try {
    assert.equal((await start('54', { channelUrl: 'https://fake.test/live' })).status, 200);
    const { final } = await watchCapture();
    assert.ok(final.bytes > 0);
    await sleep(500);
    assert.deepEqual((await srv.state()).jobs.filter((j) => j.id > lastJobId), []);
    assert.ok(!fs.existsSync(path.join(REC, 'Neon-54.mp4')));
  } finally {
    await srv.api('PUT', '/api/config', { autoRemux: true });
  }
});

test('the quality chosen for channels is the most it records', needsMedia, async () => {
  await srv.api('PUT', '/api/config', { streamQuality: '720' });
  const res = await start('59', { channelUrl: 'https://fake.test/live' });
  assert.match(res.json.command, /--stream-sorting-excludes .*>720p60.* https:\/\/fake\.test\/live best,best-unfiltered$/);
  assert.equal((await watchCapture()).final.bytes, fs.statSync(STREAM).size);
  await convertJobFor('Neon-59.ts');
  await srv.api('PUT', '/api/config', { streamQuality: 'best' });
});

test('records the best quality until another is chosen in the app', needsMedia, async () => {
  const res = await start('57', { channelUrl: 'https://fake.test/live', quality: 'worst' });
  assert.match(res.json.command, / best$/);
  await watchCapture();
  await convertJobFor('Neon-57.ts');
  assert.equal((await srv.api('GET', '/api/streams?url=https://fake.test/live')).status, 404, 'the quality list is gone');
});

// Windows can't send a program Ctrl+C from outside, so this runs on macOS and Linux only.
const posix = process.platform === 'win32' ? { skip: 'macOS and Linux only' } : needsMedia;
test('Ctrl+C or closing the terminal stops streamlink, keeps the recording and quits', posix, async () => {
  for (const signal of ['SIGINT', 'SIGHUP']) {
    const rec = path.join(tmp, signal);
    const s = await startServer({ config: { outputDir: rec, streamlinkPath: FAKE, autoRemux: true }, env: { FAKE_STREAM_TS: STREAM } });
    try {
      await s.api('POST', '/api/capture/start', { event: '60', channelUrl: 'https://fake.test/slow' });
      const file = path.join(rec, 'Neon-60.ts');
      await s.waitFor(() => fs.existsSync(file) && fs.statSync(file).size > 0, { what: 'the recording' });
      assert.equal(await s.quit(signal), 0, 'a clean exit');
      const size = fs.statSync(file).size;
      await sleep(600);
      assert.equal(fs.statSync(file).size, size, 'streamlink is no longer writing');
      assert.deepEqual(fs.readdirSync(rec), ['Neon-60.ts'], 'no convert was started on the way out');
    } finally {
      await s.stop();
    }
  }
});

/** The same, but looking for a dropped stream for `seconds`. */
async function withReconnect(seconds, run) {
  const rec = path.join(tmp, `drops-${seconds}`);
  const s = await startServer({ config: { outputDir: rec, streamlinkPath: FAKE, retrySeconds: 1, autoRemux: true }, env: { FAKE_STREAM_TS: STREAM, KANDI_RECONNECT_SECONDS: String(seconds) } });
  try { await run(s, rec); } finally { await s.stop(); }
}
const statusIs = (s, status) => s.waitFor(async () => { const c = (await s.state()).captures.at(-1); return c.status === status && c; }, { every: 40, what: status });

test('a stream that drops and comes back is recorded into the same file', needsMedia, () => withReconnect(15, async (s, rec) => {
  await s.api('POST', '/api/capture/start', { event: '61', channelUrl: 'https://fake.test/drops' });
  const c = await statusIs(s, 'reconnecting');
  assert.ok(c.reconnectUntil > Date.now(), 'says until when it looks');
  assert.equal((await s.api('POST', '/api/capture/start', { event: '62', channelUrl: 'https://fake.test/drops' })).status, 409, 'still busy with that stream');
  assert.equal((await s.api('POST', '/api/files/delete', { folder: 'recordings', name: 'Neon-61.ts', confirm: true })).status, 409, 'the file is still in use');
  assert.deepEqual((await s.state()).jobs, [], 'not converted yet');
  const back = await statusIs(s, 'recording');
  assert.equal(back.drops.length, 1);
  assert.ok(back.drops[0].seconds >= 1 && back.drops[0].seconds < 10, JSON.stringify(back.drops));
  const known = (await s.api('GET', '/api/recording?file=Neon-61.ts')).json;
  assert.deepEqual(known, { startedAt: back.recordingSince, drops: [{ at: back.drops[0].at, seconds: back.drops[0].seconds, bytes: back.drops[0].bytes }] }, 'set times can be found around it');
  // It ends (which looks like another drop), and Stop says: that was all.
  await statusIs(s, 'reconnecting');
  await s.api('POST', '/api/capture/stop', {});
  const end = await statusIs(s, 'idle');
  assert.equal(end.drops.length, 1, 'the end of the show is no drop');
  assert.ok(fs.readFileSync(path.join(rec, 'Neon-61.ts')).equals(fs.readFileSync(STREAM)), 'both halves, in order, in one file');
  await s.waitFor(() => fs.existsSync(path.join(rec, 'Neon-61.mp4')), { what: 'the .mp4' });
  assert.ok(Math.abs(mediaDuration(path.join(rec, 'Neon-61.mp4')) - 20) < 1.5);
  assert.deepEqual(fs.readdirSync(rec).sort(), ['Neon-61.mp4', 'Neon-61.ts']);
}));

test('a stream that stays away ends the capture, keeps the recording and converts it', needsMedia, () => withReconnect(3, async (s, rec) => {
  const t0 = Date.now();
  await s.api('POST', '/api/capture/start', { event: '63', channelUrl: 'https://fake.test/drops-for-good' });
  await statusIs(s, 'reconnecting');
  const end = await statusIs(s, 'idle');
  assert.ok(Date.now() - t0 < 15000);
  assert.match(end.log.join('\n'), /didn't come back within 3 seconds/);
  assert.deepEqual(end.drops, []);
  assert.ok(end.bytes > 0 && end.bytes < fs.statSync(STREAM).size);
  await s.waitFor(() => fs.existsSync(path.join(rec, 'Neon-63.mp4')), { what: 'the .mp4' });
}));

test('an error while it waits is shown, goes when checks work again, and a newer streamlink is used right away', needsMedia, async () => {
  const fixed = path.join(tmp, 'fixed');
  const file = path.join(tmp, 'outdated.ts');
  process.env.FAKE_FIXED = fixed;
  process.env.FAKE_STREAM_TS = STREAM;
  const captures = new Captures();
  const over = new Promise((onEnd) => { captures.start({ tool: 'streamlink', bin: FAKE, url: 'https://fake.test/outdated', retrySeconds: 1, outPath: file, fileName: 'outdated.ts', reconnectSeconds: 0, onEnd }); });
  const [c] = captures.all;
  try {
    for (let i = 0; !c.state.trouble; i++) { assert.ok(i < 200, c.state.log.join('\n')); await sleep(50); }
    assert.deepEqual([c.state.status, c.state.trouble.text, c.state.trouble.fix], ['waiting', 'Unable to validate response text: ValidationError(dict)', true]);
    captures.tryAgain('yt-dlp');
    assert.ok(c.state.trouble, 'that was another tool');
    fs.writeFileSync(fixed, '');
    captures.tryAgain('streamlink');
    const state = await over;
    assert.equal(state.bytes, fs.statSync(STREAM).size, state.log.join('\n'));
    assert.equal(state.trouble, null);
  } finally { captures.stop(); delete process.env.FAKE_FIXED; delete process.env.FAKE_STREAM_TS; }
  // streamlink doesn't say when a check works again.
  const one = new Capture();
  Object.assign(one, { active: true, opts: { retrySeconds: 10 } });
  Object.assign(one.state, { status: 'waiting', path: file, bytes: fs.statSync(file).size, trouble: { text: 'x', at: Date.now() - 60000 } });
  one.check();
  assert.ok(one.state.trouble, 'two checks can fail in a row');
  one.state.trouble.at -= 6000;
  one.check();
  assert.equal(one.state.trouble, null);
});

test('what went wrong in few words, and whether a newer tool may help', () => {
  const of = (text) => { const t = troubleIn(text); return t && [t.text, t.fix]; };
  assert.equal(of('[cli][info] Waiting for streams, retrying every 30 second(s)'), null);
  assert.deepEqual(of('[cli][error] Unable to open URL: https://gql.twitch.tv/gql (400 Client Error: Bad Request for url: https://gql.twitch.tv/gql?token=secret)'), ['Unable to open URL: gql.twitch.tv (400 Client Error: Bad Request for url: gql.twitch.tv', true]);
  assert.deepEqual(of("[cli][error] Unable to open URL: https://x.tv (HTTPSConnectionPool(host='x.tv', port=443): Max retries exceeded: getaddrinfo failed)"), ['no internet, or the site gives no answer', false]);
  assert.deepEqual(of("error: The specified stream(s) '9p' could not be found"), ["The specified stream(s) '9p' could not be found", false]);
  assert.deepEqual(of('Traceback (most recent call last):\n  File "x"\nKeyError: 1'), ['it stopped with an error of its own', true]);
  for (const no of ['Private video. Sign in if you\'ve been granted access', 'This video has been removed by the uploader', 'Join this channel to get access to members-only content', 'Unsupported URL: https://x.y', "Sign in to confirm you're not a bot"]) assert.equal(of(`ERROR: [youtube] xx: ${no}`)[1], false, no);
  for (const yes of ['Requested format is not available', 'unable to download video data: HTTP Error 403: Forbidden', 'Signature extraction failed']) assert.equal(of(`ERROR: [youtube] xx: ${yes}`)[1], true, yes);
});

test('streamlink errors end the capture with the reason in the log', needsMedia, async () => {
  assert.equal((await start('55', { channelUrl: 'https://fake.test/no-streams' })).status, 200);
  let { final } = await watchCapture();
  assert.match(final.log.join('\n'), /could not be found/);
  assert.equal(final.bytes, 0);

  await srv.api('PUT', '/api/config', { streamlinkPath: path.join(tmp, 'no-such-streamlink.exe') });
  try {
    assert.equal((await start('56', { channelUrl: 'https://fake.test/live' })).status, 200);
    ({ final } = await watchCapture());
    assert.match(final.log.join('\n'), /is streamlink installed/);
  } finally {
    await srv.api('PUT', '/api/config', { streamlinkPath: FAKE });
  }
});

test('an event name can be any text, but never a path', async () => {
  for (const event of ['', ' ', '...', 'x'.repeat(130)]) assert.equal((await start(event, { channelUrl: 'https://fake.test/live' })).status, 400, event);
  for (const channelUrl of ['--config=x', 'file:///etc/passwd', 'https://a b', 'twitch']) assert.equal((await start('50', { channelUrl })).status, 400, channelUrl);
  assert.equal((await captureOf()).status, 'idle');
  await srv.api('PUT', '/api/config', { captureName: '{event}' });
  const res = await start('../Night 1: "Über"', { channelUrl: 'https://fake.test/no-streams' });
  assert.equal(res.json.file, '_Night 1_ _Über_.ts');
  await srv.waitFor(async () => (await captureOf()).status === 'idle', { what: 'the capture to end' });
});

test('every stream is recorded in its own quality, and nonsense is the best there is', needsMedia, async () => {
  for (const [quality, asked] of [['720', /720p/], [undefined, /best/], ['; rm', /best/]]) {
    assert.equal((await start('80', { channelUrl: 'https://fake.test/offline', quality })).status, 200);
    const c = await srv.waitFor(async () => { const now = await captureOf(); return now.status === 'waiting' && now; }, { what: 'it to wait for the stream' });
    assert.match(c.command, asked);
    assert.doesNotMatch(c.command, /rm/);
    await srv.api('POST', '/api/capture/stop', {});
    await srv.waitFor(async () => (await captureOf()).status === 'idle', { what: 'it to stop' });
  }
});

test('a recording that dropped in the middle of a piece of sound can be converted and cut', needsMedia, async () => {
  const whole = fs.readFileSync(STREAM);
  const file = path.join(REC, 'Halfway.ts');
  const copies = () => spawnSync(FFMPEG, ['-v', 'error', '-y', '-i', file, '-c', 'copy', '-f', 'mp4', path.join(tmp, 'halfway.mp4')]).status === 0;
  const middle = Math.floor(whole.length / 188 / 2);
  let broken = false;
  for (let n = 0; n < 200 && !broken; n++) { // not every place is in the middle of some sound
    fs.writeFileSync(file, Buffer.concat([whole.subarray(0, (middle + n) * 188), whole]));
    broken = !copies();
  }
  assert.ok(broken, 'ffmpeg by itself gives up on it');
  const before = fs.readFileSync(file);
  const sets = path.join(tmp, 'sets');
  await srv.api('PUT', '/api/config', { setsDir: sets });

  const asked = await srv.api('POST', '/api/remux', { file: 'Halfway.ts' });
  assert.equal(asked.status, 200, asked.text);
  const cut = await srv.api('POST', '/api/export', { source: 'Halfway.ts', segments: [{ name: 'Across', start: 5, end: 15, filename: 'Across.mp4' }] });
  assert.equal(cut.status, 200, cut.text);
  const jobs = await srv.waitJobs([asked.json.id, cut.json[0].id]);
  for (const j of jobs) assert.equal(j.status, 'done', `${j.label}: ${j.error}`);
  assert.ok(jobs[0].log.some((l) => /Trying again without that piece/.test(l)));
  const seconds = mediaDuration(path.join(REC, 'Halfway.mp4'));
  assert.ok(Math.abs(seconds - 30) < 1.5, `all of it: ${seconds}`);
  assert.ok(fs.readdirSync(sets).join() === 'Across.mp4', fs.readdirSync(sets).join());
  assert.ok(before.equals(fs.readFileSync(file)), 'the recording stays as it was');

  // Nothing is left out of a good one.
  fs.copyFileSync(STREAM, path.join(REC, 'Good.ts'));
  const [good] = await srv.waitJobs([(await srv.api('POST', '/api/remux', { file: 'Good.ts' })).json.id]);
  assert.equal(good.status, 'done', good.error);
  assert.doesNotMatch(good.command, /discardcorrupt/);
});
