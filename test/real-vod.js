// Cut accuracy on a REAL recording. Opt-in: `npm run test:real` (not part of
// `npm test`). Uses the newest EDCMNL-*.mp4 in the recordings folder from your
// settings, or the file in $MNL_REAL_VOD. The recording is only read: the
// server runs with throwaway settings, and the test sets go to a temp folder
// that's deleted afterwards.
//
// Each cut's audio is lined up against the recording's audio to measure where
// it really starts, so "within 2 s" is checked, not assumed.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { startServer, mediaDuration, FFMPEG, FFPROBE, ROOT, tempDir } from './helpers/harness.js';

function findVod() {
  if (process.env.MNL_REAL_VOD) return process.env.MNL_REAL_VOD;
  let dir;
  try { dir = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'config.json'), 'utf8')).outputDir; } catch { return null; }
  if (!dir || !fs.existsSync(dir)) return null;
  const vods = fs.readdirSync(dir).filter((f) => /^EDCMNL-\d+\.mp4$/i.test(f)).map((f) => path.join(dir, f));
  return vods.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0] || null;
}

const VOD = findVod();
const ready = VOD && FFMPEG && FFPROBE ? {} : { skip: 'no real recording found (or no ffmpeg); set MNL_REAL_VOD' };
const tmp = tempDir('real-vod');
let srv;
let vodStat;
let length;

before(async () => {
  if (ready.skip) return;
  vodStat = fs.statSync(VOD);
  length = mediaDuration(VOD);
  srv = await startServer({ config: { outputDir: path.dirname(VOD), setsDir: tmp, episodeFolder: '' } });
});

after(async () => {
  await srv?.stop();
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

/** Mono audio at `rate` Hz as numbers, from `start` for `seconds`. */
function audio(file, start, seconds, rate = 1000) {
  const buf = execFileSync(FFMPEG, ['-v', 'error', '-ss', String(Math.max(0, start)), '-i', file, '-t', String(seconds),
    '-map', '0:a:0', '-ac', '1', '-ar', String(rate), '-f', 's16le', 'pipe:1'], { maxBuffer: 64 << 20 });
  const out = new Float64Array(buf.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = buf.readInt16LE(i * 2) / 32768;
  return out;
}

/**
 * Where does the cut really start, compared with where it was asked to start?
 * Slides the cut's first 5 s of audio along 20 s of the recording around the
 * asked-for time. Returns seconds (negative = starts early) and how well it matched.
 */
function measureStart(cutFile, askedStart, rate = 1000) {
  const before = 10;
  const src = audio(VOD, askedStart - before, 20, rate);
  const cut = audio(cutFile, 0, 5, rate);
  const n = cut.length;
  const norm = (a, off) => Math.sqrt(a.subarray(off, off + n).reduce((s, v) => s + v * v, 0)) || 1;
  const cutNorm = norm(cut, 0);
  let best = { lag: 0, score: -Infinity };
  for (let lag = 0; lag + n <= src.length; lag++) {
    let dot = 0;
    for (let i = 0; i < n; i++) dot += cut[i] * src[lag + i];
    const score = dot / (cutNorm * norm(src, lag));
    if (score > best.score) best = { lag, score };
  }
  return { offset: best.lag / rate - Math.min(before, askedStart), match: best.score };
}

async function exportOne(name, start, end, encode) {
  const filename = `${name}.mp4`;
  const res = await srv.api('POST', '/api/export', { source: path.basename(VOD), segments: [{ name, start, end, filename }], encode });
  assert.equal(res.status, 200, res.text);
  const [job] = await srv.waitJobs(res.json.map((j) => j.id), 10 * 60 * 1000);
  assert.equal(job.status, 'done', job.error);
  return path.join(tmp, filename);
}

test('original-quality cuts start within 2 s of the asked-for time, through the show', ready, async (t) => {
  t.diagnostic(`recording: ${VOD} (${(length / 3600).toFixed(2)} h)`);
  for (const frac of [0.15, 0.5, 0.85]) {
    const start = Math.round(length * frac * 10) / 10;
    const file = await exportOne(`copy_${Math.round(frac * 100)}`, start, start + 60, { mode: 'copy' });
    const { offset, match } = measureStart(file, start);
    t.diagnostic(`cut at ${start.toFixed(1)} s: starts ${offset >= 0 ? '+' : ''}${offset.toFixed(3)} s off (match ${match.toFixed(3)}), ${mediaDuration(file).toFixed(2)} s long`);
    assert.ok(match > 0.6, `the cut's audio matches the recording (${match.toFixed(3)})`);
    assert.ok(Math.abs(offset) <= 2, `starts ${offset.toFixed(3)} s off`);
    assert.ok(Math.abs(mediaDuration(file) - 60) <= 2.5, 'about the asked-for length');
  }
});

test('re-encoded cuts are frame-exact', ready, async (t) => {
  const start = Math.round(length * 0.33 * 10) / 10;
  const file = await exportOne('x264_33', start, start + 10, { mode: 'x264', preset: 'ultrafast' });
  const { offset, match } = measureStart(file, start);
  t.diagnostic(`re-encoded cut at ${start.toFixed(1)} s: starts ${offset >= 0 ? '+' : ''}${offset.toFixed(3)} s off (match ${match.toFixed(3)})`);
  assert.ok(match > 0.8);
  assert.ok(Math.abs(offset) <= 0.1, `starts ${offset.toFixed(3)} s off`);
  assert.ok(Math.abs(mediaDuration(file) - 10) <= 0.2);
});

test('the recording was only read', ready, () => {
  const now = fs.statSync(VOD);
  assert.equal(now.size, vodStat.size);
  assert.equal(now.mtimeMs, vodStat.mtimeMs);
});
