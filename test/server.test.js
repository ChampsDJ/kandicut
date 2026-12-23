// End-to-end tests: start the real server on a spare port with throwaway
// settings (KANDI_DATA_DIR) and throwaway recordings/sets folders, then drive it
// over HTTP like the page does. Never touches the real settings or folders.
//
// The export tests need ffmpeg + ffprobe with libx264: set FFMPEG / FFPROBE,
// or have them on PATH. Without them those tests skip.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, startServer, makeClip, mediaDuration as duration, needsMedia as media, FFMPEG, tempDir, realConfigStamp } from './helpers/harness.js';

const tmp = tempDir('server-test');
const REC = path.join(tmp, 'rec');
const MEGA = path.join(tmp, 'mega');
const REAL_CONFIG_BEFORE = realConfigStamp();
let srv;
const api = (...a) => srv.api(...a);
const raw = (...a) => srv.raw(...a);
const waitJobs = (...a) => srv.waitJobs(...a);

before(async () => {
  fs.mkdirSync(REC, { recursive: true });
  fs.mkdirSync(MEGA, { recursive: true });
  if (FFMPEG) makeClip(path.join(REC, 'EDCMNL-99.mp4'));
  fs.writeFileSync(path.join(REC, 'notes.txt'), 'not a video');
  srv = await startServer({ config: { outputDir: REC, setsDir: MEGA }, env: { REAL_FFMPEG: FFMPEG || '' } });
});

after(async () => {
  await srv?.stop();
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

test('presets: each show keeps its own settings', async () => {
  const preset = (action, name) => api('POST', '/api/preset', { action, name });
  const before = (await srv.state()).config;
  assert.equal(before.preset, 'MNL', 'settings from version 2 became the MNL preset');
  assert.deepEqual(before.presets.map((p) => p.name), ['Any Show', 'MNL']);
  assert.equal((await preset('use', 'Any Show')).json.captureName, '{event}');
  assert.equal((await srv.state()).config.outputDir, REC, 'folders stay when a preset has none of its own');
  assert.equal((await preset('add', 'Festival')).json.preset, 'Festival');
  await api('PUT', '/api/config', { channelUrl: 'https://example.com/live', setTemplate: '{artist}.mp4' });
  assert.equal((await preset('use', 'MNL')).json.channelUrl, before.channelUrl);
  const back = (await preset('use', 'Festival')).json;
  assert.deepEqual([back.channelUrl, back.setTemplate], ['https://example.com/live', '{artist}.mp4'], 'saving the settings saved the preset');
  for (const [action, name] of [['add', 'festival'], ['add', ' '], ['use', 'nope'], ['delete', 'nope'], ['explode', 'MNL']]) assert.equal((await preset(action, name)).status, 400, `${action} ${name}`);
  assert.equal(back.episodePage, false);
  await preset('use', 'MNL');
  const own = path.join(REC, 'own');
  const fresh = (await api('POST', '/api/preset', { action: 'add', name: 'Desert', channelUrl: 'https://example.com/a', outputDir: own, setsDir: '' })).json;
  assert.deepEqual([fresh.outputDir, fresh.setsDir, fresh.channelUrl, fresh.captureName, fresh.episodePage, fresh.sitePath], [own, '', 'https://example.com/a', '{event}', false, ''], 'its own folders, and nothing of MNL');
  assert.equal((await api('PUT', '/api/config', { episodePage: true })).json.episodePage, false, 'only MNL has the Episode Page');
  assert.equal((await api('POST', '/api/preset', { action: 'add', name: 'Bad', outputDir: 'not/a/full/path' })).status, 400);
  const streams = [{ stage: 'Main', url: 'https://example.com/1', tool: 'streamlink' }, { stage: 'Tent', url: 'https://example.com/2', tool: 'yt-dlp' }];
  await api('PUT', '/api/config', { streams });
  await preset('use', 'MNL');
  const again = (await preset('use', 'Desert')).json;
  assert.deepEqual([again.streams, again.channelUrl], [streams, 'https://example.com/1'], 'its streams come back');
  // So does its quality; anything unknown is the best.
  const q = (c) => [c.streamQuality, c.videoQuality];
  assert.deepEqual(q((await api('PUT', '/api/config', { streamQuality: '720', videoQuality: '1440' })).json), ['720', '1440']);
  assert.deepEqual(q((await preset('use', 'MNL')).json), ['best', 'best']);
  assert.deepEqual(q((await preset('use', 'Desert')).json), ['720', '1440']);
  assert.deepEqual(q((await api('PUT', '/api/config', { streamQuality: '--force', videoQuality: 'worst' })).json), ['best', 'best']);
  // MNL is only ever live on its own channel.
  const channel = [{ stage: '', url: 'https://www.twitch.tv/edcdiscordmusicnight', tool: 'streamlink' }];
  await preset('use', 'MNL');
  assert.deepEqual((await api('PUT', '/api/config', { streams })).json.streams, channel, 'no second stream');
  assert.deepEqual((await api('PUT', '/api/config', { streams: [streams[1]] })).json.streams, channel, 'no YouTube');
  assert.equal((await api('PUT', '/api/config', { streams: [streams[0]] })).json.channelUrl, 'https://example.com/1', 'another link can be typed');
  assert.equal((await api('PUT', '/api/config', { oneStream: false })).json.oneStream, true);
  await preset('use', 'Desert');
  const mnl = (await preset('use', 'MNL')).json;
  assert.deepEqual([mnl.streams, mnl.channelUrl, mnl.presets.find((p) => p.name === 'MNL').settings.channelUrl], [channel, channel[0].url, channel[0].url], 'and switching to it brings the channel back');
  assert.equal((await preset('use', 'Desert')).json.oneStream, false);
  assert.equal((await preset('delete', 'Desert')).json.preset, 'Any Show');
  await preset('use', 'Festival');
  assert.equal((await preset('delete', 'Festival')).json.preset, 'Any Show', 'deleting the one in use goes to the default');
  assert.equal((await preset('delete', 'Any Show')).status, 400, 'which always stays');
  await preset('use', 'MNL');
  const { presets, ...now } = (await srv.state()).config;
  const { presets: _, ...was } = before;
  assert.deepEqual(now, was, 'MNL is as it was');
});

test('just looking at the files never creates a folder', async () => {
  const dir = path.join(tmp, 'not-there');
  await api('PUT', '/api/config', { setsDir: dir });
  fs.rmSync(dir, { recursive: true });
  try {
    const { json } = await api('GET', '/api/files');
    assert.deepEqual([json.setsDir, json.setFiles, json.setsSeparate], [dir, [], true]);
    assert.equal(fs.existsSync(dir), false);
  } finally { await api('PUT', '/api/config', { setsDir: MEGA }); }
});

// ---- exporting sets -----------------------------------------------------------

const SETS = [
  { name: 'Test One', start: '0:00', end: '0:20', filename: 'test_one_vol99.mp4' },
  { name: 'Test Two', start: '0:20', end: '1:30', filename: 'test_two_vol99.mp4' }, // past the end: trimmed
];

test('export refuses bad sets before running anything', media, async () => {
  const cases = [
    [{ source: 'EDCMNL-99.mp4', segments: [] }, /No sets/],
    [{ source: 'EDCMNL-99.mp4', segments: [{ name: 'A', start: '0:30', end: '0:10', filename: 'a.mp4' }] }, /after start/],
    [{ source: 'EDCMNL-99.mp4', segments: [{ name: 'A', start: '5:00', end: '6:00', filename: 'a.mp4' }] }, /after the video ends/],
    [{ source: 'EDCMNL-99.mp4', segments: [{ name: 'A', start: 'abc', end: '0:10', filename: 'a.mp4' }] }, /invalid/],
    [{ source: 'EDCMNL-99.mp4', segments: [{ name: 'A', start: '-0:10', end: '0:10', filename: 'a.mp4' }] }, /invalid|before the start/],
    [{ source: 'EDCMNL-99.mp4', segments: [SETS[0], { ...SETS[1], filename: 'TEST_ONE_vol99.mp4' }] }, /both write/],
    [{ source: 'nope.mp4', segments: SETS }, /not found/],
  ];
  for (const [body, msg] of cases) {
    const res = await api('POST', '/api/export', body);
    assert.equal(res.status >= 400, true, JSON.stringify(body));
    assert.match(res.json.error, msg);
  }
  assert.deepEqual(fs.readdirSync(MEGA), [], 'nothing written');
});

test('export writes each set exactly into the Exports Folder, via a .tmp file', media, async () => {
  const res = await api('POST', '/api/export', { source: 'EDCMNL-99.mp4', segments: SETS });
  assert.equal(res.status, 200, res.text);
  assert.ok(res.json.every((j) => j.output.endsWith('.mp4.tmp') && j.target === path.join(MEGA, path.basename(j.target))));
  const done = await waitJobs(res.json.map((j) => j.id));
  assert.deepEqual(done.map((j) => j.status), ['done', 'done'], JSON.stringify(done.map((j) => j.error)));
  assert.deepEqual(fs.readdirSync(MEGA).sort(), ['test_one_vol99.mp4', 'test_two_vol99.mp4'], 'no .tmp left behind');
  assert.ok(Math.abs(duration(path.join(MEGA, 'test_one_vol99.mp4')) - 20) < 2.5);
  assert.ok(Math.abs(duration(path.join(MEGA, 'test_two_vol99.mp4')) - 40) < 2.5, 'trimmed to the end of the video');
  const { json } = await api('GET', '/api/files');
  assert.deepEqual(json.setFiles.map((f) => f.name).sort(), ['test_one_vol99.mp4', 'test_two_vol99.mp4']);
});

test('exporting again needs an explicit overwrite', media, async () => {
  const before = fs.statSync(path.join(MEGA, 'test_one_vol99.mp4')).mtimeMs;
  const res = await api('POST', '/api/export', { source: 'EDCMNL-99.mp4', segments: [SETS[0]] });
  assert.equal(res.status, 409);
  assert.match(res.json.error, /test_one_vol99\.mp4/);
  const again = await api('POST', '/api/export', { source: 'EDCMNL-99.mp4', segments: [{ ...SETS[0], end: '0:10' }], overwrite: true });
  assert.equal(again.status, 200, again.text);
  await waitJobs(again.json.map((j) => j.id));
  assert.ok(fs.statSync(path.join(MEGA, 'test_one_vol99.mp4')).mtimeMs > before);
  assert.ok(Math.abs(duration(path.join(MEGA, 'test_one_vol99.mp4')) - 10) < 2.5, 'replaced with the new cut');
});

test('with no Exports Folder, a set can\'t overwrite the recording it\'s cut from', media, async () => {
  assert.equal((await api('PUT', '/api/config', { setsDir: '' })).status, 200);
  try {
    const res = await api('POST', '/api/export', { source: 'EDCMNL-99.mp4', segments: [{ name: 'Oops', start: 0, end: 5, filename: 'edcmnl-99.mp4' }] });
    assert.equal(res.status, 400);
    assert.match(res.json.error, /overwrite the source/);
  } finally {
    await api('PUT', '/api/config', { setsDir: MEGA });
  }
});

/** Run `fn` with a slow ffmpeg, so there's time to poke at a job while it runs. */
async function withSlowFfmpeg(fn) {
  await api('PUT', '/api/config', { ffmpegPath: path.join(ROOT, 'test', 'fixtures', 'slow-ffmpeg.mjs') });
  try { return await fn(); } finally { await api('PUT', '/api/config', { ffmpegPath: FFMPEG }); }
}
const SLOW = { source: 'EDCMNL-99.mp4', segments: [{ name: 'Slow', start: 0, end: 60, filename: 'slow_vol99.mp4' }] };

test('while a set exports: no double export, no deleting it, and cancel leaves nothing behind', media, () => withSlowFfmpeg(async () => {
  const res = await api('POST', '/api/export', SLOW);
  assert.equal(res.status, 200, res.text);
  const id = res.json[0].id;
  try {
    // Clicking Export twice must not queue the same file twice.
    const twice = await api('POST', '/api/export', SLOW);
    assert.equal(twice.status, 409, twice.text);
    assert.match(twice.json.error, /already being exported/);
    // Neither the set being written nor the recording it's cut from can be deleted.
    let del = await api('POST', '/api/files/delete', { folder: 'sets', name: 'slow_vol99.mp4', confirm: true });
    assert.ok([404, 409].includes(del.status), del.text);
    del = await api('POST', '/api/files/delete', { folder: 'recordings', name: 'EDCMNL-99.mp4', confirm: true });
    assert.equal(del.status, 409);
    assert.ok(fs.existsSync(path.join(REC, 'EDCMNL-99.mp4')));
  } finally {
    await api('POST', `/api/jobs/${id}/cancel`, {});
  }
  const [job] = await waitJobs([id]);
  assert.equal(job.status, 'canceled');
  await new Promise((r) => setTimeout(r, 300));
  assert.ok(!fs.readdirSync(MEGA).some((f) => f.startsWith('slow_vol99')), 'no .tmp or partial file left');
}));

test('canceling Convert Again keeps the .mp4 you already had', media, async () => {
  const ts = path.join(REC, 'EDCMNL-98.ts');
  const mp4 = path.join(REC, 'EDCMNL-98.mp4');
  makeClip(ts, { seconds: 5, format: 'mpegts' });
  fs.writeFileSync(mp4, 'the good one');
  assert.equal((await api('POST', '/api/remux', { file: 'EDCMNL-98.ts' })).status, 409, 'replacing it has to be asked for');
  await withSlowFfmpeg(async () => {
    const job = (await api('POST', '/api/remux', { file: 'EDCMNL-98.ts', overwrite: true })).json;
    await srv.waitFor(() => fs.existsSync(`${mp4}.tmp`), { what: 'the convert to start' });
    assert.equal(fs.readFileSync(mp4, 'utf8'), 'the good one', 'untouched while converting');
    assert.ok(!(await api('GET', '/api/files')).json.files.some((f) => f.name.endsWith('.tmp')), 'the .tmp isn\'t listed');
    await api('POST', `/api/jobs/${job.id}/cancel`, {});
    const [done] = await waitJobs([job.id]);
    assert.equal(done.status, 'canceled');
  });
  assert.equal(fs.readFileSync(mp4, 'utf8'), 'the good one');
  await srv.waitFor(() => !fs.existsSync(`${mp4}.tmp`), { timeout: 3000, what: 'the .tmp to go' });

  const again = (await api('POST', '/api/remux', { file: 'EDCMNL-98.ts', overwrite: true })).json;
  const [done] = await waitJobs([again.id]);
  assert.equal(done.status, 'done', done.error);
  assert.ok(Math.abs(duration(mp4) - 5) < 1.5, 'and a finished one replaces it');
});

test('Convert clicked twice converts once', media, () => withSlowFfmpeg(async () => {
  makeClip(path.join(REC, 'EDCMNL-97.ts'), { seconds: 5, format: 'mpegts' });
  const both = await Promise.all([1, 2].map(() => api('POST', '/api/remux', { file: 'EDCMNL-97.ts' })));
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409], JSON.stringify(both.map((r) => r.text)));
  assert.match((await api('POST', '/api/remux', { file: 'EDCMNL-97.ts', overwrite: true })).json.error, /already being converted/);
  const [done] = await waitJobs([both.find((r) => r.status === 200).json.id]);
  assert.equal(done.status, 'done', done.error);
}));

test('Convert Again works while the old .mp4 is playing in the browser', media, async () => {
  const mp4 = path.join(REC, 'EDCMNL-97.mp4');
  // Big enough that the browser can't take it all at once, so it stays open.
  fs.writeFileSync(mp4, Buffer.alloc(60 << 20));
  const res = await fetch(`${srv.url}/media/EDCMNL-97.mp4`);
  const reader = res.body.getReader();
  await reader.read();
  const job = (await api('POST', '/api/remux', { file: 'EDCMNL-97.ts', overwrite: true })).json;
  const [done] = await waitJobs([job.id]);
  assert.equal(done.status, 'done', done.error);
  assert.ok(Math.abs(duration(mp4) - 5) < 1.5);
  await reader.cancel().catch(() => {});
});

test('sets keep the original video and audio, until another format is chosen', media, async () => {
  const res = await api('POST', '/api/export', { source: 'EDCMNL-99.mp4', segments: [{ name: 'X', start: 0, end: 5, filename: 'x_vol8.mp4' }], encode: { mode: 'x264' } });
  const [job] = await waitJobs(res.json.map((j) => j.id));
  assert.match(job.command, / -c copy /);
  assert.ok(!job.command.includes('libx264'));
  assert.ok(!('encode' in (await api('GET', '/api/state')).json.config));
});

test('Copy ffmpeg Commands uses this system\'s quoting, one command per set', media, async () => {
  const { json } = await api('POST', '/api/export/preview', { source: 'EDCMNL-99.mp4', segments: [SETS[0], { ...SETS[1], filename: 'two words.mp4' }] });
  const [first, second] = json.script.split(process.platform === 'win32' ? ' && ^\n' : ' && \\\n');
  assert.ok(first.endsWith('test_one_vol99.mp4') && first.includes(' -c copy '), first);
  assert.match(second, process.platform === 'win32' ? /two words\.mp4"$/ : /two words\.mp4'$/);
  fs.renameSync(MEGA, `${MEGA}-away`);
  try {
    const fresh = (await api('POST', '/api/export/preview', { source: 'EDCMNL-99.mp4', segments: [SETS[0]] })).json.script;
    assert.match(fresh, /^mkdir .*mega/, 'a missing folder is made first');
  } finally { fs.renameSync(`${MEGA}-away`, MEGA); }
});

test('says how much room is left on the disks', async () => {
  const { json } = await api('GET', '/api/space');
  assert.ok(json.recordings > 0 && json.sets > 0, JSON.stringify(json));
});

test('the page is told what system it runs on', async () => {
  const { platform } = (await api('GET', '/api/state')).json;
  assert.equal(platform.os, process.platform);
  assert.equal(platform.sep, path.sep);
});

test('a browser that hangs up mid-video doesn\'t bother the server', media, async () => {
  for (let i = 0; i < 5; i++) {
    const ctl = new AbortController();
    const res = await fetch(`${srv.url}/media/EDCMNL-99.mp4`, { signal: ctl.signal });
    await res.body.getReader().read();
    ctl.abort();
  }
  const part = await fetch(`${srv.url}/media/EDCMNL-99.mp4`, { headers: { Range: 'bytes=0-99' } });
  assert.equal(part.status, 206);
  assert.equal((await part.arrayBuffer()).byteLength, 100);
});

test('a set that appears while exporting isn\'t silently replaced', media, () => withSlowFfmpeg(async () => {
  const res = await api('POST', '/api/export', { ...SLOW, segments: [{ ...SLOW.segments[0], end: 10 }] });
  assert.equal(res.status, 200, res.text);
  fs.writeFileSync(path.join(MEGA, 'slow_vol99.mp4'), 'someone else\'s file');
  const [job] = await waitJobs(res.json.map((j) => j.id));
  assert.equal(job.status, 'failed');
  assert.match(job.error, /appeared in the meantime/);
  assert.equal(fs.readFileSync(path.join(MEGA, 'slow_vol99.mp4'), 'utf8'), 'someone else\'s file');
  assert.ok(!fs.existsSync(path.join(MEGA, 'slow_vol99.mp4.tmp')));
  fs.rmSync(path.join(MEGA, 'slow_vol99.mp4'));
}));

// ---- deleting files ---------------------------------------------------------

test('delete needs confirmation, a bare video file name, and the right folder', async () => {
  fs.writeFileSync(path.join(MEGA, 'gone_vol99.mp4'), 'x');
  const cases = [
    [{ folder: 'sets', name: 'gone_vol99.mp4' }, 400, /confirmation/],
    [{ folder: 'sets', name: 'gone_vol99.mp4', confirm: 'yes' }, 400, /confirmation/],
    [{ folder: 'sets', name: '..\\..\\rec\\EDCMNL-99.mp4', confirm: true }, 400, /Bad file name/],
    [{ folder: 'sets', name: '../gone_vol99.mp4', confirm: true }, 400, /Bad file name/],
    [{ folder: 'recordings', name: 'notes.txt', confirm: true }, 400, /Only recordings and sets/],
    [{ folder: 'recordings', name: 'missing.mp4', confirm: true }, 404, /already gone/],
  ];
  for (const [body, status, msg] of cases) {
    const res = await api('POST', '/api/files/delete', body);
    assert.equal(res.status, status, JSON.stringify(body));
    assert.match(res.json.error, msg);
  }
  assert.ok(fs.existsSync(path.join(MEGA, 'gone_vol99.mp4')));
  assert.ok(fs.existsSync(path.join(REC, 'notes.txt')));
  const ok = await api('POST', '/api/files/delete', { folder: 'sets', name: 'gone_vol99.mp4', confirm: true });
  assert.equal(ok.status, 200);
  assert.ok(!fs.existsSync(path.join(MEGA, 'gone_vol99.mp4')));
  assert.ok(fs.existsSync(path.join(REC, 'EDCMNL-99.mp4')), 'the recording with a similar name is untouched');
});

test('the real settings file is never touched by these tests', () => {
  assert.equal(realConfigStamp(), REAL_CONFIG_BEFORE);
  assert.ok(fs.existsSync(path.join(srv.dataDir, 'projects')), 'the server used the throwaway data folder');
});
