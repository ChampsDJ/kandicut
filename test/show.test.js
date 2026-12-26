// The show's shape from its audio: waiting room → show start, and the silent
// end screen. Unit tests on level arrays, then the whole path (ffmpeg decode →
// analysis job → cache → API) on a generated video with everything at known times.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { findShowStart, findShowEnd } from '../public/js/show.js';
import { readWave } from '../public/js/timeline.js';
import { startServer, needsMedia, FFMPEG, tempDir } from './helpers/harness.js';
import { writeShowWav, makeShowVideo } from './fixtures/demo-show.js';

// ---- on level arrays (one dB value per second) --------------------------------

const levels = (...parts) => parts.flatMap(([secs, db]) => Array.from({ length: secs }, (_, i) => db + ((i * 7) % 5) * 0.4));

test('show start: where the waiting-room music gives way to the show', () => {
  assert.equal(findShowStart(levels([600, -38], [3000, -15])), 598);
});

test('show start: none when the recording starts mid-show, is short, or opens silent', () => {
  assert.equal(findShowStart(levels([3600, -15])), null, 'mid-show');
  assert.equal(findShowStart(levels([100, -38], [150, -15])), null, 'under 5 minutes');
  assert.equal(findShowStart(levels([200, -90], [3000, -15])), null, 'silence, not a waiting room');
});

test('show start: a short loud moment in the waiting room isn\'t the start', () => {
  assert.equal(findShowStart(levels([300, -38], [5, -12], [295, -38], [3000, -15])), 598);
});

test('show end: only silence that runs to the end of the file counts', () => {
  assert.equal(findShowEnd(levels([3000, -15], [60, -90])), 3000);
  assert.equal(findShowEnd(levels([1000, -15], [60, -90], [2000, -15])), null, 'a quiet moment mid-show');
  assert.equal(findShowEnd(levels([3000, -15], [5, -90])), null, 'a few seconds isn\'t an end screen');
  assert.equal(findShowEnd([]), null);
});

// ---- the whole path, on a generated show ---------------------------------------

const SHOW = {
  length: 420,
  start: 150, // waiting room before this
  end: 390, // silent end screen after this
};

const tmp = tempDir('show-test');
let srv;
let analysis;

before(async () => {
  if (!FFMPEG) return;
  const rec = path.join(tmp, 'rec');
  fs.mkdirSync(rec, { recursive: true });
  writeShowWav(path.join(tmp, 'show.wav'), SHOW);
  makeShowVideo(FFMPEG, path.join(tmp, 'show.wav'), path.join(rec, 'Neon-77.mp4'));
  srv = await startServer({ config: { outputDir: rec } });
});

after(async () => {
  await srv?.stop();
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

test('Analyze Audio Levels runs as a job and caches the result', needsMedia, async () => {
  assert.equal((await srv.api('GET', '/api/loudness?file=Neon-77.mp4')).json.data, null, 'nothing before analyzing');
  const job = (await srv.api('POST', '/api/loudness', { file: 'Neon-77.mp4' })).json;
  const again = (await srv.api('POST', '/api/loudness', { file: 'Neon-77.mp4' })).json;
  assert.equal(again.id, job.id, 'clicking twice doesn\'t start a second analysis');
  const [done] = await srv.waitJobs([job.id]);
  assert.equal(done.status, 'done', done.error);
  analysis = (await srv.api('GET', '/api/loudness?file=Neon-77.mp4')).json.data;
  assert.ok(analysis, 'cached');
  assert.ok(Math.abs(analysis.levels.length - SHOW.length) <= 1, `${analysis.levels.length} levels`);
});

test('finds the show start after the waiting room and the end screen', needsMedia, () => {
  // The waveform: 20 times a second the highest and lowest peak and the middle, as loud as the seconds say.
  const wave = readWave(analysis);
  assert.equal(wave.rate, 20);
  assert.ok(Math.abs(wave.length - SHOW.length * 20) <= 20, `${wave.length} pieces`);
  for (const s of [10, Math.round(SHOW.length / 2)]) {
    const middle = Math.sqrt(Array.from({ length: 20 }, (_, i) => (wave.bytes[(s * 20 + i) * 3 + 2] / 255) ** 2).reduce((a, b) => a + b, 0) / 20);
    assert.ok(Math.abs(20 * Math.log10(middle) - analysis.levels[s]) < 1.5, `second ${s}: ${middle} and ${analysis.levels[s]} dB`);
    assert.ok(wave.bytes[s * 60] >= wave.bytes[s * 60 + 2], 'a peak is never lower than the middle');
  }
  assert.equal(readWave({ levels: [1] }), null, 'an analysis from before 4.0 has none');

  const start = findShowStart(analysis.levels);
  const end = findShowEnd(analysis.levels);
  assert.ok(start !== null && Math.abs(start - (SHOW.start - 2)) <= 2, `show start ${start}`);
  assert.ok(end !== null && Math.abs(end - SHOW.end) <= 1, `show end ${end}`);
});

test('an analysis made by 3.1 or older is still used', needsMedia, async () => {
  const dir = path.join(srv.dataDir, 'cache');
  const [name] = fs.readdirSync(dir);
  for (const pitch of ['3150', '1000']) {
    const old = path.join(dir, name.replace('.analysis', `-${pitch}.analysis`));
    fs.writeFileSync(old, JSON.stringify({ rate: 1, levels: [Number(pitch)], dingHz: Number(pitch), dings: [] }));
    fs.rmSync(path.join(dir, name), { force: true });
    assert.deepEqual((await srv.api('GET', '/api/loudness?file=Neon-77.mp4')).json.data, { levels: [Number(pitch)] });
    fs.rmSync(old);
  }
  assert.equal((await srv.api('GET', '/api/loudness?file=Neon-77.mp4')).json.data, null);
});

test('every video has a picture from a random moment, made once', needsMedia, async () => {
  const get = async (file) => { const r = await fetch(`${srv.url}/api/still?file=${encodeURIComponent(file)}`); return { status: r.status, type: r.headers.get('content-type'), bytes: Buffer.from(await r.arrayBuffer()) }; };
  const all = await Promise.all([get('Neon-77.mp4'), get('Neon-77.mp4')]);
  for (const one of all) assert.deepEqual([one.status, one.type, one.bytes.subarray(0, 2).toString('hex')], [200, 'image/jpeg', 'ffd8']);
  assert.ok(all[0].bytes.equals(all[1].bytes) && all[0].bytes.equals((await get('Neon-77.mp4')).bytes), 'the same one from then on');
  assert.equal((await get('nothing.mp4')).status, 404);
  assert.equal((await get('../secret.mp4')).status, 400, 'only what is in the recordings folder');
  assert.equal((await get('notes.txt')).status, 400);
});

test('Files knows how long a video is, how large its picture is, and which of its sets were exported', needsMedia, async () => {
  const seg = (name, start, end, more) => ({ name, start, end, filename: `${name}.mp4`, ...more });
  await srv.api('PUT', '/api/project', { source: 'Neon-77.mp4', event: '77', segments: [seg('Mossy', 10, 40), seg('Solara', 40, 100, { enabled: false })] });
  const { setsDir } = await srv.api('GET', '/api/files').then((r) => r.json);
  fs.mkdirSync(setsDir, { recursive: true });
  const done = path.join(setsDir, 'Mossy.mp4');
  fs.copyFileSync(path.join((await srv.state()).config.outputDir, 'Neon-77.mp4'), done);
  const about = async (file, folder = '') => (await srv.api('GET', `/api/about?file=${encodeURIComponent(file)}&folder=${folder}`));
  const { json } = await about('Neon-77.mp4');
  assert.ok(json.duration > 100 && json.width > 0 && json.height > 0, JSON.stringify(json));
  assert.deepEqual(json.sets.map((s) => [s.name, s.length, s.on, s.done]), [['Mossy', 30, true, true], ['Solara', 60, false, false]]);
  const set = (await about('Mossy.mp4', 'sets')).json;
  assert.deepEqual([set.duration, set.sets], [json.duration, []]);
  // Both folders only by bare names, and it never opens anything else.
  for (const folder of ['', 'sets']) for (const [file, status] of [['nothing.mp4', 404], ['../Neon-77.mp4', 400], ['C:/x.mp4', 400], ['notes.txt', 400]]) {
    assert.equal((await about(file, folder)).status, status, `${folder} ${file}`);
    assert.equal((await srv.api('POST', '/api/show-file', { folder, name: file })).status, status);
    assert.equal((await srv.api('GET', `/api/still?folder=${folder}&file=${encodeURIComponent(file)}`)).status, status);
  }
});
