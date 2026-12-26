// Export formats: every one for real, cut where it was set, and what may be in your own ffmpeg options.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { openArgs } from '../server/open-video.js';
import { cardsFor, customArgs, encodeArgs, tryArgs } from '../server/encode.js';
import { bitrate, cleanExport, DEFAULT_EXPORT, describe, FORMATS, resultOf, sizeOf, withExt } from '../public/js/formats.js';
import { hoursLeft, hoursText, usualRate } from '../public/js/space.js';
import { startServer, needsMedia as media, FFMPEG, FFPROBE, tempDir } from './helpers/harness.js';

const tmp = tempDir('export-test');
const [REC, SETS] = [path.join(tmp, 'rec'), path.join(tmp, 'sets')];
const CHANGE = 7.4; // seconds: from black and silent to white with a tone, far from any keyframe
let srv;

before(async () => {
  if (media.skip) return;
  for (const dir of [REC, SETS]) fs.mkdirSync(dir);
  execFileSync(FFMPEG, ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=black:s=640x360:r=50:d=20,drawbox=enable='gte(t,${CHANGE})':color=white:t=fill`,
    '-f', 'lavfi', '-i', `sine=frequency=440:sample_rate=48000:duration=20,volume='if(gte(t,${CHANGE}),4,0)':eval=frame`,
    '-c:v', 'libx264', '-preset', 'ultrafast', '-g', '1000', '-c:a', 'aac', '-aac_coder', 'twoloop', path.join(REC, 'show.mp4')]);
  srv = await startServer({ config: { outputDir: REC, setsDir: SETS } });
});
after(async () => {
  await srv?.stop();
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

const decode = (file, args) => execFileSync(FFMPEG, ['-v', 'error', '-i', file, ...args, 'pipe:1'], { maxBuffer: 1 << 28 });
/** When the picture turns white, and when the tone starts, in seconds. */
const lights = (file) => decode(file, ['-map', '0:v', '-vf', 'fps=50,scale=16:16', '-pix_fmt', 'gray', '-f', 'rawvideo']).findIndex((v, i) => i % 256 === 0 && v > 128) / 256 / 50;
function tone(file) {
  const pcm = decode(file, ['-map', '0:a', '-ac', '1', '-ar', '8000', '-f', 's16le']);
  for (let i = 0; i < pcm.length; i += 2) if (Math.abs(pcm.readInt16LE(i)) > 2000) return i / 2 / 8000;
  return -1;
}
const streams = (file) => JSON.parse(execFileSync(FFPROBE, ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,height,avg_frame_rate:format=duration,size', '-of', 'json', file], { encoding: 'utf8' }));

async function exportAs(choice, segment = {}) {
  assert.equal((await srv.api('PUT', '/api/config', { exportAs: { ...DEFAULT_EXPORT, gpu: false, ...choice } })).status, 200);
  const res = await srv.api('POST', '/api/export', { source: 'show.mp4', overwrite: true, segments: [{ name: 'One', start: CHANGE - 1, end: CHANGE + 2, filename: 'one.mp4', ...segment }] });
  assert.equal(res.status, 200, res.text);
  const [job] = await srv.waitJobs(res.json.map((j) => j.id));
  assert.equal(job.status, 'done', `${choice.format}: ${job.error}\n${job.command}`);
  return job.target;
}

test('every format makes a file that plays, cut exactly where it was set', media, async () => {
  const want = { h264: 'h264', h265: 'hevc', av1: 'av1', prores: 'prores', dnxhr: 'dnxhd', mp3: 'mp3', aac: 'aac', opus: 'opus', flac: 'flac', wav: 'pcm_s16le' };
  const listed = execFileSync(FFMPEG, ['-hide_banner', '-encoders'], { encoding: 'utf8' });
  for (const [format, codec] of Object.entries(want)) {
    const needs = { h265: 'libx265', av1: 'libsvtav1', mp3: 'libmp3lame', opus: 'libopus' }[format];
    if (needs && !listed.includes(needs)) continue; // not in this ffmpeg; the one that comes with the app has them all
    const file = await exportAs({ format });
    const { ext, kind } = FORMATS.find((f) => f.id === format);
    assert.equal(path.basename(file), `one.${ext}`);
    const { streams: list, format: { duration } } = streams(file);
    assert.deepEqual(list.map((s) => s.codec_name), kind === 'audio' ? [codec] : [codec, kind === 'edit' ? 'pcm_s16le' : 'aac'], format);
    assert.ok(Math.abs(duration - 3) < 0.1, `${format}: ${duration} s`);
    assert.ok(Math.abs(tone(file) - 1) < 0.05, `${format}: the sound is at ${tone(file)}`);
    if (kind !== 'audio') assert.ok(Math.abs(lights(file) - 1) < 0.03, `${format}: the picture is at ${lights(file)}`);
  }
  assert.ok(fs.readdirSync(SETS).every((f) => !f.endsWith('.tmp')));
});

test('AAC never uses the coder that hangs when sound starts after silence', () => {
  const info = { video: { codec: 'prores', width: 640, height: 360, fps: 50 }, audio: { codec: 'pcm_s16le' } };
  const lists = [
    ...['h264', 'h265', 'av1', 'aac'].map((format) => encodeArgs(cleanExport({ format }), { info, sound: ['volume=1'] }).args),
    encodeArgs(cleanExport({ format: 'custom', options: '-c:v libx264 -c:a aac' }), { info }).args,
    openArgs({ input: 'a', output: 'b', info, plan: { video: 'make', audio: 'make' } }),
    openArgs({ input: 'a', output: 'b', info, plan: { video: 'copy', audio: 'make' } }),
  ];
  for (const args of lists) assert.equal(args[args.indexOf('-aac_coder') + 1], 'twoloop', args.join(' '));
  for (const f of fs.readdirSync('server').filter((n) => n !== 'encode.js')) assert.doesNotMatch(fs.readFileSync(path.join('server', f), 'utf8'), /'-c:a', 'aac'/, `${f} takes AAC from encode.js`);
});

test('size, frame rate and file size do what they say', media, async () => {
  const small = streams(await exportAs({ format: 'h264', height: '480', fps: '25' })).streams[0];
  assert.deepEqual([small.height, small.avg_frame_rate], [360, '25/1'], 'never larger than the recording');
  const info = { video: { width: 1920, height: 1080, fps: 60000 / 1001 } };
  assert.match(encodeArgs(cleanExport({ format: 'h264', height: '720', fps: '30' }), { info }).args.join(' '), /fps=30000\/1001,scale=-2:720,/);
  assert.doesNotMatch(encodeArgs(cleanExport({ format: 'h264', height: '2160', fps: '60' }), { info }).args.join(' '), /fps=|scale=/);
  const bits = Number(encodeArgs(cleanExport({ format: 'h264', quality: 'size', megabytes: 900 }), { info, seconds: 3600 }).args.join(' ').match(/-b:v (\d+)/)[1]);
  assert.ok(((bits + 192000) * 3600) / 8 < 900e6 && ((bits + 192000) * 3600) / 8 > 830e6);
  assert.throws(() => encodeArgs(cleanExport({ format: 'dnxhr' }), { info: { video: { width: 160, height: 90, fps: 25 } } }), /at least 256×120/);
  assert.throws(() => encodeArgs(cleanExport({ format: 'h264', quality: 'size', megabytes: 20 }), { info, seconds: 3600 }), /too small.*at least \d+ MB/);
});

test('a preset keeps its format, and Original is the usual one', media, async () => {
  await srv.api('POST', '/api/preset', { action: 'add', name: 'Podcast' });
  assert.equal((await srv.state()).config.exportAs.format, 'original');
  await srv.api('PUT', '/api/config', { exportAs: { format: 'mp3', quality: 'high' }, timeZone: 'Europe/Amsterdam' });
  await srv.api('POST', '/api/preset', { action: 'use', name: 'Any Show' });
  assert.equal((await srv.state()).config.timeZone, '');
  await srv.api('POST', '/api/preset', { action: 'use', name: 'Podcast' });
  const { config } = await srv.state();
  assert.deepEqual([config.exportAs.format, config.exportAs.quality, config.timeZone], ['mp3', 'high', 'Europe/Amsterdam']);
  await srv.api('PUT', '/api/config', { exportAs: DEFAULT_EXPORT, timeZone: 'Nowhere/Town' });
  assert.equal((await srv.state()).config.timeZone, '');
});

test('exported sound is listed with the sets, can be deleted there, and is never replaced without asking', media, async () => {
  const file = path.basename(await exportAs({ format: 'mp3' }, { filename: 'two.mp4' }));
  assert.ok((await srv.api('GET', '/api/files')).json.setFiles.some((f) => f.name === file));
  const again = await srv.api('POST', '/api/export', { source: 'show.mp4', segments: [{ name: 'Two', start: 1, end: 3, filename: 'two.mp4' }] });
  assert.equal(again.status, 409);
  assert.match(again.json.error, /two\.mp3/);
  fs.writeFileSync(path.join(REC, 'song.mp3'), 'x');
  assert.equal((await srv.api('POST', '/api/files/delete', { folder: 'recordings', name: 'song.mp3', confirm: true })).status, 400, 'nothing of ours');
  assert.equal((await srv.api('POST', '/api/files/delete', { folder: 'sets', name: file, confirm: true })).status, 200);
});

test('your own options are used, and explained when they can\'t be', media, async () => {
  const file = await exportAs({ format: 'custom', ext: 'mkv', options: '-c:v libx264 -crf 30 -vf "scale=-2:180" -c:a copy' });
  assert.equal(path.basename(file), 'one.mkv');
  assert.equal(streams(file).streams[0].height, 180);
  const bad = await srv.api('PUT', '/api/config', { exportAs: { format: 'custom', options: '-i other.mp4' } });
  assert.deepEqual([bad.status, /-i can't be used/.test(bad.json.error)], [400, true]);
  assert.equal((await srv.state()).config.exportAs.ext, 'mkv', 'the ones that work are still there');
});

test('your own options can\'t open other files or write anywhere else', () => {
  assert.deepEqual(customArgs(`-c:v libx264 -metadata 'title=My Set' -an`), ['-c:v', 'libx264', '-metadata', 'title=My Set', '-an']);
  for (const fine of ['-vf scale=-2:720,format=yuv420p', `-vf "[in]crop=100:100:0:0,eq='brightness=0.1'"`, '-af volume=2dB,alimiter=limit=0.9', '-svtav1-params film-grain=8']) assert.equal(customArgs(fine).length, 2, fine);
  for (const bad of ['', '-c copy out.mp4', 'x.mp4', '-y', '-i a.mp4', '-an out.mp4', '-/filter:v x', '-f tee', '-vf movie=a.mp4', '-vf "[in]null[a];amovie=b"', '-vf scale=1:2,subtitles=a.srt', "-vf scale='1':2,ass=a",
    '-vf lut3d=file=x', `-vf "'movie'=a.mp4"`, '-vf \\m\\o\\v\\i\\e=a.mp4', `-vf "null='\\',movie=a.mp4,null='"`, `-vf "null,'movie=a"`, '-vf null,', '-x265-params scaling-list=a', '-x264-params stats=C:/x', '-x265-params csv=a', '-x264-params opencl-clbin=a', '-x265-params film-grain=a.bin', '-c:v', '"-c copy', '-attach x', '-vstats_file x', '-passlogfile x', '-progress x', '-map 0', '-dump_attachment x']) assert.throws(() => customArgs(bad), Error, bad);
});

test('graphics cards: every system tries its own, with the same options as an export', () => {
  assert.deepEqual(cardsFor('win32').map((c) => c.name), ['NVIDIA', 'Intel', 'AMD']);
  assert.deepEqual(cardsFor('darwin')[0].encoders, { h264: 'h264_videotoolbox', h265: 'hevc_videotoolbox', av1: 'av1_videotoolbox' });
  for (const os of ['win32', 'darwin', 'linux']) for (const gpu of cardsFor(os)) for (const [format, encoder] of Object.entries(gpu.encoders)) {
    assert.ok(tryArgs(encoder, format).includes(encoder));
    for (const quality of ['high', 'normal', 'small', 'size']) {
      const { args, before } = encodeArgs(cleanExport({ format, quality }), { info: {}, seconds: 600, gpu });
      assert.ok(args.includes(encoder) && !args.some((a) => /undefined|NaN|null/.test(a)), args.join(' '));
      assert.equal(before.length > 0, encoder.endsWith('vaapi'));
    }
    assert.ok(!encodeArgs(cleanExport({ format, gpu: false }), { gpu }).args.includes(encoder), 'only when you want it');
  }
});

test('choices, names and estimates', () => {
  assert.deepEqual(cleanExport({ format: 'exe', height: 7, megabytes: -3, gpu: 0, ext: 'bat' }), { ...DEFAULT_EXPORT, megabytes: 1 });
  assert.deepEqual(cleanExport(null), DEFAULT_EXPORT);
  assert.deepEqual([withExt('J.A.R. - Vol 5.mp4', 'mp3'), withExt('two', 'mov'), withExt('a.MP4', 'mp4'), withExt(' ', 'mp4')], ['J.A.R. - Vol 5.mp3', 'two.mov', 'a.mp4', '']);
  assert.equal(describe(cleanExport({ format: 'h264', height: '1080', quality: 'small' })), 'H.264 · up to 1080p · smaller file');
  assert.equal(describe(DEFAULT_EXPORT), 'Original');
  assert.deepEqual(resultOf(cleanExport({ height: '720' }), { width: 1920, height: 1080, fps: 60 }), { height: 720, width: 1280, fps: 60, slower: false, smaller: true });
  const hour = [{ start: 0, end: 3600 }];
  assert.equal(sizeOf(DEFAULT_EXPORT, hour, { source: 8e6 }), 3.6e9);
  assert.equal(sizeOf(cleanExport({ format: 'custom' }), hour, {}), null);
  for (const { id } of FORMATS) if (!['original', 'custom'].includes(id)) assert.ok(bitrate(cleanExport({ format: id })) > 0, id);
});

test('how long the disk lasts', () => {
  const rate = usualRate('best');
  assert.ok(Math.abs(hoursLeft({ free: 35e9, rate }) - 10) < 0.01);
  assert.ok(Math.abs(hoursLeft({ free: 35e9, rate, convert: true }) - 5) < 0.01, 'the .mp4 needs as much again');
  assert.equal(hoursLeft({ free: 5e9, rate, recorded: 6e9, convert: true }), 0);
  assert.deepEqual([0.001, 0.5, 2.4, 14.2, 900].map(hoursText), ['nothing more', 'about 30 minutes', 'about 2½ hours', 'about 14 hours', 'more than a week']);
});
