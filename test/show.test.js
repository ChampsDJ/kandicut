// The show's shape from its audio: waiting room → show start, the host's
// dings, and the silent end screen. Unit tests on level arrays, then the whole
// path (ffmpeg decode → analysis job → cache → API → set suggestions) on a
// generated video with everything at known times.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { findShowStart, findShowEnd, suggestBounds } from '../public/js/show.js';
import { startServer, needsMedia, FFMPEG, tempDir } from './helpers/harness.js';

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

// ---- the whole path, on a generated show ---------------------------------------

const RATE = 8000;
const SHOW = {
  length: 420,
  start: 150, // waiting room before this
  end: 390, // silent end screen after this
  dings: [200, 260, 320], // loud, at 3150 Hz
  quietDing: 230,
  beep: 290, // 1000 Hz: not a ding
};

function showWav(file) {
  const n = SHOW.length * RATE;
  const pcm = Buffer.alloc(44 + n * 2);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const burst = (t, at, freq, amp) => (t >= at && t < at + 0.8 ? amp * Math.sin(2 * Math.PI * freq * t) * Math.exp(-(t - at) * 2) : null);
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    let v;
    if (t >= SHOW.end) v = 0;
    else if (t < SHOW.start) v = 0.02 * rnd() + 0.015 * Math.sin(2 * Math.PI * 220 * t);
    else v = 0.12 * rnd() + 0.2 * Math.sin(2 * Math.PI * 110 * t) + 0.08 * Math.sin(2 * Math.PI * 440 * t);
    for (const at of SHOW.dings) v = burst(t, at, 3150, 0.3) !== null ? 0.002 * rnd() + burst(t, at, 3150, 0.3) : v;
    if (burst(t, SHOW.quietDing, 3150, 0.04) !== null) v = 0.002 * rnd() + burst(t, SHOW.quietDing, 3150, 0.04);
    if (burst(t, SHOW.beep, 1000, 0.3) !== null) v = 0.002 * rnd() + burst(t, SHOW.beep, 1000, 0.3);
    pcm.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(v * 32767))), 44 + i * 2);
  }
  pcm.write('RIFF', 0); pcm.writeUInt32LE(36 + n * 2, 4); pcm.write('WAVE', 8);
  pcm.write('fmt ', 12); pcm.writeUInt32LE(16, 16); pcm.writeUInt16LE(1, 20); pcm.writeUInt16LE(1, 22);
  pcm.writeUInt32LE(RATE, 24); pcm.writeUInt32LE(RATE * 2, 28); pcm.writeUInt16LE(2, 32); pcm.writeUInt16LE(16, 34);
  pcm.write('data', 36); pcm.writeUInt32LE(n * 2, 40);
  fs.writeFileSync(file, pcm);
}

const tmp = tempDir('show-test');
let srv;
let analysis;

before(async () => {
  if (!FFMPEG) return;
  const rec = path.join(tmp, 'rec');
  fs.mkdirSync(rec, { recursive: true });
  showWav(path.join(tmp, 'show.wav'));
  // A real video like a capture: H.264 + AAC at 48 kHz.
  execFileSync(FFMPEG, ['-v', 'error', '-f', 'lavfi', '-i', `color=c=black:s=160x120:r=5:d=${SHOW.length}`, '-i', path.join(tmp, 'show.wav'),
    '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', '-ar', '48000', '-b:a', '128k', '-shortest', path.join(rec, 'EDCMNL-77.mp4')]);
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
  assert.deepEqual(quiet.map((d) => Math.round(d.t)), [SHOW.quietDing]);
  assert.ok(!analysis.dings.some((d) => Math.abs(d.t - SHOW.beep) < 2), 'the 1000 Hz beep isn\'t a ding');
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
