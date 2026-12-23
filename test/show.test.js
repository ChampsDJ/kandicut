// The show's shape from its audio: waiting room → show start, the host's
// dings, and the silent end screen. Unit tests on level arrays, then the whole
// path (ffmpeg decode → analysis job → cache → API → set suggestions) on a
// generated video with everything at known times.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { findShowStart, findShowEnd, guessSetChanges, suggestBounds } from '../public/js/show.js';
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

test('suggested sets: show start → each loud ding + offset → show end', () => {
  const dings = [{ t: 10, dur: 0.5 }, { t: 1000, dur: 0.6 }, { t: 2000, dur: 0.7 }, { t: 2990, dur: 0.5 }];
  assert.deepEqual(suggestBounds(dings, { showStart: 30, showEnd: 3000, duration: 3600, offset: 2.5 }), [30, 1003.1, 2003.2, 3000]);
  assert.deepEqual(suggestBounds(dings.slice(1, 3), { duration: 3600, offset: 0 }), [0, 1000.6, 2000.7, 3600], 'no start/end found');
  assert.deepEqual(suggestBounds([], { showStart: 30, showEnd: 3000, duration: 3600 }), [30, 3000]);
});

test('guessed set changes: where the music drops out between sets', () => {
  const show = levels([600, -38], [3000, -15], [20, -45], [3000, -12], [25, -60], [3000, -18], [60, -90]);
  const shape = { showStart: 598, showEnd: 9645 };
  const found = guessSetChanges(show, shape);
  assert.deepEqual(found.map((g) => g.loud), [true, true], JSON.stringify(found));
  [3600, 6620].forEach((at, i) => assert.ok(found[i].t >= at && found[i].t <= at + 25, `${found[i].t} is in the break at ${at}`));
  assert.deepEqual(suggestBounds(found.map((g) => ({ ...g, dur: 0 })), { ...shape, duration: 9705, offset: 0 }), [598, found[0].t, found[1].t, 9645]);
});

test('guessed set changes: quieter tracks, short stops and the edges of a show are not one', () => {
  assert.deepEqual(guessSetChanges(levels([3000, -15], [120, -22], [3000, -15])), [], 'a calm part');
  assert.deepEqual(guessSetChanges(levels([3000, -15], [3, -60], [3000, -15])), [], 'a drop in the music');
  assert.deepEqual(guessSetChanges(levels([100, -15], [25, -60], [3000, -15], [25, -60], [100, -15])), [], 'right at the start and end');
  assert.deepEqual(guessSetChanges(levels([3000, -15], [20, -29], [3000, -15])).map((g) => g.loud), [false], 'a smaller drop is a weaker guess');
  const twice = guessSetChanges(levels([3000, -15], [25, -50], [200, -15], [25, -70], [3000, -15]));
  assert.equal(twice.length, 1, 'two drops in one break are one change');
  assert.ok(twice[0].t >= 3225, 'the deeper one');
  for (const none of [null, [], levels([300, -15])]) assert.deepEqual(guessSetChanges(none), []);
});

// ---- the whole path, on a generated show ---------------------------------------

const SHOW = {
  length: 420,
  start: 150, // waiting room before this
  end: 390, // silent end screen after this
  dings: [200, 260, 320], // loud, at 3150 Hz
  quietDings: [230],
  beeps: [290], // 1000 Hz: not a ding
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
  srv = await startServer({ config: { outputDir: rec, dingHz: 3150 } });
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

test('finds the loud dings at the right times, and tells the quiet one apart', needsMedia, async () => {
  const loud = analysis.dings.filter((d) => d.loud);
  const quiet = analysis.dings.filter((d) => !d.loud);
  assert.deepEqual(loud.map((d) => Math.round(d.t)), SHOW.dings, JSON.stringify(analysis.dings));
  for (const d of loud) assert.ok(Math.abs(d.t - Math.round(d.t)) < 0.25, `ding at ${d.t} lands within 0.25 s`);
  assert.deepEqual(quiet.map((d) => Math.round(d.t)), [SHOW.quietDings[0]]);
  assert.ok(!analysis.dings.some((d) => Math.abs(d.t - SHOW.beeps[0]) < 2), 'the 1000 Hz beep isn\'t a ding');
});

test('finds the show start after the waiting room and the end screen', needsMedia, () => {
  const start = findShowStart(analysis.levels);
  const end = findShowEnd(analysis.levels);
  assert.ok(start !== null && Math.abs(start - (SHOW.start - 2)) <= 2, `show start ${start}`);
  assert.ok(end !== null && Math.abs(end - SHOW.end) <= 1, `show end ${end}`);
});

test('Suggest Sets From Dings cuts just after each ding, from show start to show end', needsMedia, () => {
  const loud = analysis.dings.filter((d) => d.loud);
  const bounds = suggestBounds(loud, { showStart: findShowStart(analysis.levels), showEnd: findShowEnd(analysis.levels), duration: SHOW.length, offset: 2.5 });
  assert.equal(bounds.length, SHOW.dings.length + 2, JSON.stringify(bounds));
  SHOW.dings.forEach((at, i) => {
    const cut = bounds[i + 1];
    assert.ok(cut > at + 2.5 && cut < at + 4.5, `cut ${cut} just after the ding at ${at}`);
  });
});

test('changing the ding pitch needs a fresh analysis', needsMedia, async () => {
  await srv.api('PUT', '/api/config', { dingHz: 2000 });
  assert.equal((await srv.api('GET', '/api/loudness?file=EDCMNL-77.mp4')).json.data, null);
  await srv.api('PUT', '/api/config', { dingHz: 3150 });
  assert.ok((await srv.api('GET', '/api/loudness?file=EDCMNL-77.mp4')).json.data);
});
