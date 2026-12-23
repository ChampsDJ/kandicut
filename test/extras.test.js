// What can be added to exported sets (details, cover, same loudness, fades, chapters), clips, and the tracklist.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { asOneFile, canDo, cleanExtras, cropOf, DEFAULT_EXTRAS, describeExtras, fullShowName, shapeOf, tracklist } from '../public/js/extras.js';
import { chaptersText, gainFor, levelFilters, readMeasure } from '../server/extras.js';
import { DEFAULT_EXPORT } from '../public/js/formats.js';
import { builtInPresets } from '../server/presets.js';
import { startServer, needsMedia as media, FFMPEG, FFPROBE, tempDir } from './helpers/harness.js';

const tmp = tempDir('extras-test');
const [REC, SETS] = [path.join(tmp, 'rec'), path.join(tmp, 'sets')];
let srv;

// 40 s, a keyframe every 4 s, and white with a tone from 10 s on. The tone is much louder from 20 s.
before(async () => {
  if (media.skip) return;
  for (const dir of [REC, SETS]) fs.mkdirSync(dir);
  execFileSync(FFMPEG, ['-v', 'error', '-y', '-f', 'lavfi', '-i', "color=black:s=640x360:r=25:d=40,drawbox=enable='gte(t,10)':color=white:t=fill",
    '-f', 'lavfi', '-i', "sine=frequency=440:sample_rate=48000:duration=40,volume='if(lt(t,10),0,if(lt(t,20),0.3,3))':eval=frame",
    '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-g', '100', '-sc_threshold', '0', '-c:a', 'aac', '-aac_coder', 'twoloop', path.join(REC, 'show.mp4')]);
  execFileSync(FFMPEG, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=red:s=2000x1000', '-frames:v', '1', path.join(tmp, 'My Cover.png')]);
  srv = await startServer({ config: { outputDir: REC, setsDir: SETS, preset: 'Any Show', presets: builtInPresets() } });
});
after(async () => {
  await srv?.stop();
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

const TWO = [{ name: 'Quiet = One', start: 9, end: 19, filename: 'one.mp4' }, { name: 'Loud Two', start: 21, end: 31, filename: 'two.mp4' }];
const look = (file) => JSON.parse(execFileSync(FFPROBE, ['-v', 'error', '-show_chapters', '-show_entries', 'stream=codec_type,codec_name,width,height,start_time,duration:stream_disposition=attached_pic:format=duration:format_tags:stream_tags', '-of', 'json', file], { encoding: 'utf8' }));
const real = (info) => info.streams.filter((s) => s.codec_type !== 'data');
const decode = (file, args) => execFileSync(FFMPEG, ['-v', 'error', '-i', file, ...args, 'pipe:1'], { maxBuffer: 1 << 28 });
const white = (file) => decode(file, ['-map', '0:v:0', '-vf', 'fps=50,scale=16:16', '-pix_fmt', 'gray', '-f', 'rawvideo']).findIndex((v, i) => i % 256 === 0 && v > 128) / 256 / 50;
const samples = (file) => { const b = decode(file, ['-map', '0:a:0', '-ac', '1', '-ar', '8000', '-f', 's16le']); return new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const tone = (file) => samples(file).findIndex((v) => Math.abs(v) > 500) / 8000;
const loudest = (pcm, from, to) => pcm.slice(from * 8000, to * 8000).reduce((m, v) => Math.max(m, Math.abs(v)), 0);
const loudness = (file, from, to) => readMeasure(spawnSync(FFMPEG, ['-hide_banner', '-ss', String(from), '-to', String(to), '-i', file, '-map', '0:a:0', '-af', 'ebur128=peak=true:framelog=quiet', '-f', 'null', '-'], { encoding: 'utf8' }).stderr).loudness;

async function run(extras, choice = {}, segments = TWO) {
  const saved = await srv.api('PUT', '/api/config', { extras: { ...DEFAULT_EXTRAS, ...extras }, exportAs: { ...DEFAULT_EXPORT, gpu: false, ...choice } });
  assert.equal(saved.status, 200, saved.text);
  const res = await srv.api('POST', '/api/export', { source: 'show.mp4', event: 'Vol 9', overwrite: true, segments });
  assert.equal(res.status, 200, res.text);
  const jobs = await srv.waitJobs(res.json.map((j) => j.id));
  for (const j of jobs) assert.equal(j.status, 'done', `${j.error}\n${j.command}\n${j.log.join('\n')}`);
  return jobs.map((j) => j.target);
}

test('details and a cover go in the file, and the picture stays untouched', media, async () => {
  const { json: { cover } } = await srv.api('POST', '/api/cover', { path: path.join(tmp, 'My Cover.png') });
  assert.match(cover, /^[0-9a-f]{16}\.jpg$/);
  assert.equal((await srv.api('GET', `/api/cover?name=${cover}`)).status, 200);
  for (const format of ['original', 'h264', 'mp3', 'aac', 'flac']) {
    const [file] = await run({ cover }, { format });
    const info = look(file);
    const { tags } = info.format;
    const tag = (k) => tags[k] ?? tags[k.toUpperCase()];
    assert.deepEqual([tag('title'), tag('artist'), tag('album')], ['Quiet = One - Vol 9', 'Quiet = One', 'Vol 9'], format);
    const pic = info.streams.filter((s) => s.disposition.attached_pic);
    assert.equal(pic.length, 1, `${format}: ${JSON.stringify(info.streams)}`);
    assert.deepEqual([pic[0].codec_name, pic[0].width, pic[0].height], ['mjpeg', 1400, 700]);
    assert.ok(decode(file, ['-map', `0:${info.streams.indexOf(pic[0])}`, '-frames:v', '1', '-pix_fmt', 'rgb24', '-f', 'rawvideo'])[0] > 200, 'a red picture');
  }
  const [mkvLike] = await run({ cover }, { format: 'opus' });
  assert.equal(real(look(mkvLike)).length, 1, 'no room for a cover: none');
  const [bare] = await run({ details: false });
  assert.equal(look(bare).format.tags.artist, undefined);
});

test('the same loudness: a quiet and a loud set end up alike, and Original keeps its picture', media, async () => {
  for (const format of ['original', 'aac', 'h264']) {
    const files = await run({ level: true }, { format });
    const [a, b] = files.map((f) => loudness(f, 3, 9));
    assert.ok(Math.abs(a - b) < 1.2 && Math.abs(b + 14) < 1.2, `${format}: ${a} and ${b}`);
  }
  // Copied picture and new sound: both start at the keyframe (8 s), and still fit together.
  const [file] = await run({ level: true });
  const [v, a] = real(look(file));
  assert.equal(v.codec_name, 'h264');
  assert.ok(Math.abs(v.duration - a.duration) < 0.2, `picture ${v.duration}, sound ${a.duration}`);
  assert.ok(Math.abs(white(file) - 2) < 0.06 && Math.abs(tone(file) - 2) < 0.06, `${white(file)} and ${tone(file)}`);
});

test('picture and sound stay together in any recording: 29.97 fps, B-frames, .mkv, a clock that starts late', media, async () => {
  // White with a tone from 12.012 s on. Keyframes every 60 frames (2.002 s); cuts right after one, in between, and right before the next.
  const make = (name, more) => execFileSync(FFMPEG, ['-v', 'error', '-y', '-f', 'lavfi', '-i', "color=black:s=320x180:r=30000/1001:d=30,drawbox=enable='gte(t,12.012)':color=white:t=fill",
    '-f', 'lavfi', '-i', "sine=frequency=440:sample_rate=48000:duration=30,volume='if(lt(t,12.012),0,1)':eval=frame", '-c:v', 'libx264', '-bf', '3', '-pix_fmt', 'yuv420p', '-g', '60', '-sc_threshold', '0', '-c:a', 'aac', '-aac_coder', 'twoloop', ...more, path.join(REC, name)]);
  make('b.mkv', []);
  make('b.ts', ['-output_ts_offset', '7', '-f', 'mpegts']);
  execFileSync(FFMPEG, ['-v', 'error', '-y', '-i', path.join(REC, 'b.ts'), '-c', 'copy', path.join(REC, 'b.mp4')]);
  for (const [level, source] of [[true, 'b.mkv'], [true, 'b.mp4'], [true, 'b.ts'], [false, 'b.ts']]) for (const [start, lead] of [[10.06, 2.002], [11, 2.002], [9.9, 4.004]]) {
    await srv.api('PUT', '/api/config', { extras: { ...DEFAULT_EXTRAS, level }, exportAs: DEFAULT_EXPORT });
    const res = await srv.api('POST', '/api/export', { source, event: 'x', overwrite: true, segments: [{ name: 'A', start, end: 20, filename: 'sync.mp4' }] });
    const [job] = await srv.waitJobs(res.json.map((j) => j.id));
    assert.equal(job.status, 'done', `${source}: ${job.error}`);
    const [first, second] = look(job.target).streams;
    const said = spawnSync(FFMPEG, ['-hide_banner', '-i', job.target, '-vf', 'blackdetect=d=0.05:pix_th=0.3', '-af', 'silencedetect=d=0.05:n=-40dB', '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
    const [v, a] = [/black_end:([\d.]+)/, /silence_end: ([\d.]+)/].map((r) => Number(r.exec(said)?.[1]));
    assert.ok(Number(first.start_time) < 0.3, `${source}: the picture is there from the start (${first.start_time})`);
    assert.ok(Math.abs(v - a) < 0.07, `${source} from ${start}: picture at ${v}, sound at ${a}`);
    assert.ok(v < lead + 0.25, `${source} from ${start}: it starts at the keyframe right before, not one earlier (${v})`);
    assert.ok(Math.abs(second.duration - (20 - 12.012 + v)) < 0.35, `${source}: the sound lasts until the end (${second.duration})`);
  }
});

test('fades: the sound always, the picture when it is made anew', media, async () => {
  const set = [{ name: 'Loud', start: 22, end: 32, filename: 'fade.mp4' }];
  const [copied] = await run({ fadeIn: 2, fadeOut: 3 }, {}, set); // from the keyframe at 20 s: 12 s long
  const pcm = samples(copied);
  assert.ok(loudest(pcm, 0, 0.2) < 0.2 * loudest(pcm, 4, 5), 'it starts quietly');
  assert.ok(loudest(pcm, 11.7, 12) < 0.2 * loudest(pcm, 4, 5), 'and ends quietly');
  assert.ok(decode(copied, ['-map', '0:v:0', '-frames:v', '1', '-pix_fmt', 'gray', '-f', 'rawvideo'])[0] > 200, 'the picture is as it was');
  const [made] = await run({ fadeIn: 2, fadeOut: 3 }, { format: 'h264' }, set);
  assert.ok(decode(made, ['-map', '0:v:0', '-frames:v', '1', '-pix_fmt', 'gray', '-f', 'rawvideo'])[0] < 40, 'it starts in black');
});

test('one file with a chapter for each set', media, async () => {
  for (const format of ['original', 'h264', 'mp3']) {
    const files = await run({ oneFile: true, level: format === 'original' }, { format });
    assert.equal(files.length, 1);
    assert.equal(path.basename(files[0]), `Vol 9 - Full Show.${format === 'mp3' ? 'mp3' : 'mp4'}`);
    const { chapters, format: { duration } } = look(files[0]);
    const lead = format === 'original' ? 1 : 0; // the keyframe is at 8 s, the first set at 9 s
    assert.deepEqual(chapters.map((c) => c.tags.title), ['Quiet = One', 'Loud Two']);
    assert.ok(Math.abs(chapters[1].start_time - 12 - lead) < 0.05 && Number(chapters[0].start_time) === 0, JSON.stringify(chapters));
    assert.ok(Math.abs(duration - 22 - lead) < 0.2, `${format}: ${duration}`);
  }
  const file = path.join(SETS, 'Vol 9 - Full Show.mp4');
  await run({ oneFile: true, level: true });
  assert.ok(Math.abs(loudness(file, 3, 10) - loudness(file, 14, 22)) < 1.5, 'each set is made as loud as the others');
  assert.deepEqual(fs.readdirSync(path.join(srv.dataDir, 'cache')).filter((f) => f.startsWith('chapters-')), []);
  await run({ oneFile: true }, { format: 'flac' }); // no chapters in there, but it works
});

test('commands to paste say what they leave out', media, async () => {
  await srv.api('PUT', '/api/config', { extras: { level: true, oneFile: true, fadeIn: 1 }, exportAs: DEFAULT_EXPORT });
  const { json } = await srv.api('POST', '/api/export/preview', { source: 'show.mp4', event: 'Vol 9', segments: TWO });
  assert.deepEqual(json.left, ['the same loudness', 'chapters']);
  assert.match(json.script, /artist=Vol 9/);
});

test('a clip: its length, its shape and never over another file by accident', media, async () => {
  const make = (more) => srv.api('POST', '/api/clip', { source: 'show.mp4', event: 'Vol 9', artist: 'Crux', start: 9, length: 5, name: 'clip', shape: 'same', ...more });
  const done = async (res) => { assert.equal(res.status, 200, res.text); const [j] = await srv.waitJobs([res.json.id]); assert.equal(j.status, 'done', `${j.error}\n${j.command}`); return j.target; };
  const plain = await done(await make({}));
  assert.ok(Math.abs(white(plain) - 1) < 0.06 && Math.abs(tone(plain) - 1) < 0.06, 'cut exactly');
  assert.equal((await make({})).status, 409);
  const size = (f) => { const [v] = real(look(f)); return `${v.width}x${v.height}`; };
  assert.equal(size(plain), '640x360');
  assert.equal(size(await done(await make({ overwrite: true, shape: 'upright', at: 1 }))), '1080x1920');
  const whole = await done(await make({ overwrite: true, shape: 'upright', whole: true }));
  assert.equal(size(whole), '1080x1920');
  assert.ok(Math.abs(look(whole).format.duration - 5) < 0.1);
  assert.equal(size(await done(await make({ overwrite: true, shape: 'square' }))), '1080x1080');
  assert.equal((await make({ name: 'x', start: 99 })).status, 400);
  assert.equal((await make({ name: 'x', length: 9999 })).status, 400);
  assert.equal((await make({ name: '' })).status, 400);
  assert.equal((await make({ source: '../show.mp4' })).status, 400);
});

test('only a picture can be a cover', media, async () => {
  assert.equal((await srv.api('POST', '/api/cover', { path: path.join(REC, 'show.mp4') })).status, 400);
  assert.equal((await srv.api('POST', '/api/cover', { path: 'cover.png' })).status, 400);
  fs.writeFileSync(path.join(tmp, 'fake.png'), 'not a picture');
  assert.equal((await srv.api('POST', '/api/cover', { path: path.join(tmp, 'fake.png') })).status, 400);
  assert.equal((await srv.api('GET', '/api/cover?name=../config.json')).status, 400);
});

test('settings, names and what a format has room for', () => {
  assert.deepEqual(cleanExtras(null), DEFAULT_EXTRAS);
  assert.deepEqual(cleanExtras({ cover: '../x.jpg', fadeIn: '2', fadeOut: 99, level: 'yes', details: false }), { ...DEFAULT_EXTRAS, details: false, fadeIn: 2 });
  assert.equal(describeExtras({ ...DEFAULT_EXTRAS, oneFile: true, level: true }, { format: 'custom', ext: 'wav' }), 'one file');
  assert.equal(describeExtras({ ...DEFAULT_EXTRAS, oneFile: true, fadeOut: 2 }, { format: 'original' }), 'one file with chapters · fades');
  assert.deepEqual(canDo({ format: 'original' }), { cover: true, sound: true, picture: false, chapters: true });
  assert.equal(fullShowName('EDCMNL-{number}', '50'), 'EDCMNL-50 - Full Show');
  assert.deepEqual(asOneFile([{ name: 'B', start: 50, end: 90 }, { name: 'A', start: 10, end: 40 }], 'x').chapters, [{ name: 'A', start: 0, end: 40, stop: 30 }, { name: 'B', start: 40, end: 80, stop: 80 }]);
});

test('the tracklist starts at 0:00, as YouTube wants it', () => {
  const sets = [{ name: 'Crux', start: 125, end: 3700 }, { name: 'Ada Vale', start: 3725.6, end: 7300 }];
  assert.equal(tracklist(sets), '0:00:00 Start\n0:02:05 Crux\n1:02:05 Ada Vale');
  assert.equal(tracklist(sets, { from: 125 }), '0:00:00 Crux\n1:00:00 Ada Vale');
  assert.equal(tracklist([{ name: '', start: 0, end: 60 }, { name: 'B', start: 61, end: 90 }]), '0:00 Set 1\n1:01 B');
  assert.equal(tracklist([]), '');
});

test('loudness, chapters and crops in numbers', () => {
  assert.deepEqual(readMeasure('x\nSummary:\n  I:  -20.5 LUFS\n  Threshold: -30\n  Peak:  -3.0 dBFS\n'), { loudness: -20.5, peak: -3 });
  assert.equal(readMeasure('Summary:\n I: -70.0 LUFS\n Peak: -inf dBFS'), null);
  assert.equal(gainFor({ loudness: -20.5 }), 6.5);
  assert.equal(gainFor({ loudness: -55 }), 20);
  assert.deepEqual(levelFilters([{ end: 1, gain: 0, peak: -1 }]), []);
  assert.deepEqual(levelFilters([{ end: 1, gain: -4, peak: 0 }]), ['volume=-4dB']);
  assert.match(levelFilters([{ end: 5, gain: 6, peak: -3 }, { end: 9, gain: 0, peak: -3 }]).join(), /^volume=eval=frame:volume='if\(lt\(t,5\.000\),1\.9953,1\.0000\)',alimiter=/);
  assert.match(chaptersText([{ name: 'A = B; #1\nx', start: 0, end: 4 }], 1), /START=0\nEND=5000\ntitle=A \\= B\\; \\#1 x\n/);
  assert.deepEqual(cropOf(shapeOf('upright'), { width: 1920, height: 1080 }, 0), { x: 0, y: 0, width: 606, height: 1080 });
  assert.deepEqual(cropOf(shapeOf('upright'), { width: 1920, height: 1080 }, 1).x, 1314);
  assert.deepEqual(cropOf(shapeOf('square'), { width: 720, height: 1280 }), { x: 0, y: 280, width: 720, height: 720 });
});
