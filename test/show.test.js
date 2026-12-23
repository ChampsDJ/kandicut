// The show's shape from its audio: waiting room → show start, and the silent
// end screen. Unit tests on level arrays, then the whole path (ffmpeg decode →
// analysis job → cache → API) on a generated video with everything at known times.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { findShowStart, findShowEnd } from '../public/js/show.js';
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
  makeShowVideo(FFMPEG, path.join(tmp, 'show.wav'), path.join(rec, 'EDCMNL-77.mp4'));
  srv = await startServer({ config: { outputDir: rec } });
});

after(async () => {
  await srv?.stop();
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

test('Analyze Audio Levels runs as a job and caches the result', needsMedia, async () => {
  assert.equal((await srv.api('GET', '/api/loudness?file=EDCMNL-77.mp4')).json.data, null, 'nothing before analyzing');
  const job = (await srv.api('POST', '/api/loudness', { file: 'EDCMNL-77.mp4' })).json;
  const again = (await srv.api('POST', '/api/loudness', { file: 'EDCMNL-77.mp4' })).json;
  assert.equal(again.id, job.id, 'clicking twice doesn\'t start a second analysis');
  const [done] = await srv.waitJobs([job.id]);
  assert.equal(done.status, 'done', done.error);
  analysis = (await srv.api('GET', '/api/loudness?file=EDCMNL-77.mp4')).json.data;
  assert.ok(analysis, 'cached');
  assert.ok(Math.abs(analysis.levels.length - SHOW.length) <= 1, `${analysis.levels.length} levels`);
});

test('finds the show start after the waiting room and the end screen', needsMedia, () => {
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
    assert.deepEqual((await srv.api('GET', '/api/loudness?file=EDCMNL-77.mp4')).json.data, { levels: [Number(pitch)] });
    fs.rmSync(old);
  }
  assert.equal((await srv.api('GET', '/api/loudness?file=EDCMNL-77.mp4')).json.data, null);
});
