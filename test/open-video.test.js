// Open Video: cutting a video that's already on this computer, without ever touching the file itself.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { planFor } from '../server/open-video.js';
import { startServer, makeClip, mediaDuration, needsMedia as media, FFMPEG, FFPROBE, tempDir } from './helpers/harness.js';

const tmp = tempDir('open-video');
const [REC, OWN] = [path.join(tmp, 'rec'), path.join(tmp, 'My Videos')];
const own = (name) => path.join(OWN, name);
const hash = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const codecs = (file) => execFileSync(FFPROBE, ['-v', 'error', '-show_entries', 'stream=codec_name,width,height', '-of', 'csv=p=0', file], { encoding: 'utf8' }).trim().split(/\r?\n/);
let srv;

before(async () => {
  if (media.skip) return;
  for (const d of [REC, OWN]) fs.mkdirSync(d);
  makeClip(path.join(tmp, 'clip.mp4'), { seconds: 4 });
  execFileSync(FFMPEG, ['-v', 'error', '-i', path.join(tmp, 'clip.mp4'), '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-c:a', 'copy', own('Neon Picnic.mp4')]);
  const from = (args, name) => execFileSync(FFMPEG, ['-v', 'error', '-i', own('Neon Picnic.mp4'), ...args, own(name)]);
  from(['-c', 'copy'], 'Zoë & friends.mkv');
  from(['-vf', 'scale=321:241', '-c:v', 'mpeg4', '-c:a', 'libmp3lame'], 'old camera.avi');
  from(['-vn', '-c:a', 'copy'], 'only sound.mp4');
  srv = await startServer({ config: { outputDir: REC, setsDir: path.join(tmp, 'sets'), presets: [], captureName: '{event}' } });
});
after(async () => {
  await srv?.stop();
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

const look = (file, more = {}) => srv.api('POST', '/api/video/look', { path: file, ...more });
const open = (file, event) => srv.api('POST', '/api/video/open', { path: file, event });

test('what is copied, and what has to be made anew', () => {
  const plan = (video, audio, container = 'mov,mp4,m4a', more = {}) => planFor({ container, video: { pix: 'yuv420p', ...video }, audio: audio && { codec: audio } }, more);
  assert.deepEqual(plan({ codec: 'h264' }, 'aac'), { video: 'copy', audio: 'copy', asIs: true });
  assert.deepEqual(plan({ codec: 'h264' }, null), { video: 'copy', audio: null, asIs: true });
  assert.deepEqual(plan({ codec: 'h264' }, 'ac3'), { video: 'copy', audio: 'make', asIs: false });
  assert.equal(plan({ codec: 'h264' }, 'aac', 'matroska,webm').asIs, false);
  assert.equal(plan({ codec: 'h264', pix: 'yuv422p10le' }, 'aac').video, 'make', 'a camera\'s 10 bit H.264 plays nowhere');
  assert.equal(plan({ codec: 'prores', pix: 'yuv422p10le' }, 'pcm_s16le').video, 'make');
  assert.deepEqual([plan({ codec: 'hevc' }, 'aac').video, plan({ codec: 'hevc' }, 'aac', undefined, { hevc: true }).video], ['make', 'copy'], 'H.265 only where it plays');
});

test('an .mp4 opens at once, and deleting the recording leaves your own file', media, async () => {
  const file = own('Neon Picnic.mp4');
  const was = hash(file);
  assert.deepEqual([(await look(`"${file}"`)).json.how, (await look(file)).json.recording], ['link', ''], 'also with the quotes of Copy as Path');
  const res = await open(file, 'Day 1');
  assert.deepEqual(res.json, { file: 'Day 1.mp4' });
  assert.equal((await look(file)).json.recording, 'Day 1.mp4', 'the next time it knows which one it is');
  assert.deepEqual((await open(file, 'Something Else')).json, { file: 'Day 1.mp4' });
  assert.equal((await srv.api('GET', `/api/probe?file=${encodeURIComponent('Day 1.mp4')}`)).json.video.codec, 'h264');
  assert.equal((await srv.api('POST', '/api/files/delete', { folder: 'recordings', name: 'Day 1.mp4', confirm: true })).status, 200);
  assert.equal(fs.existsSync(path.join(REC, 'Day 1.mp4')), false);
  assert.equal(hash(file), was);
});

test('other kinds become an .mp4 that can be played, and the original stays as it was', media, async () => {
  for (const [name, how, want] of [['Zoë & friends.mkv', 'copy', ['h264,320,240', 'aac']], ['old camera.avi', 'make', ['h264,320,240', 'mp3']]]) {
    const was = hash(own(name));
    assert.equal((await look(own(name))).json.how, how);
    const { status, json, text } = await open(own(name), `${how} it`);
    assert.equal(status, 200, text);
    const [job] = await srv.waitJobs([json.job]);
    assert.equal(job.status, 'done', `${job.error}\n${job.command}`);
    const made = path.join(REC, json.file);
    assert.equal(json.file, `${how} it.mp4`);
    assert.deepEqual(codecs(made).map((c) => c.replace(/,+$/, '')), want);
    assert.ok(Math.abs(mediaDuration(made) - 4) < 0.2);
    assert.equal(hash(own(name)), was);
  }
  assert.ok(fs.readdirSync(REC).every((f) => !f.endsWith('.tmp')));
});

test('a copy is remembered, and goes only while the original is still there', media, async () => {
  const mkv = own('Zoë & friends.mkv');
  const list = async () => (await srv.api('GET', '/api/files')).json.files;
  assert.equal((await list()).find((f) => f.name === 'copy it.mp4').copyOf, mkv);
  const drop = (name) => srv.api('POST', '/api/files/delete-copy', { name });
  fs.renameSync(mkv, `${mkv}.away`);
  assert.equal((await drop('copy it.mp4')).status, 409, 'it may be the only one left');
  fs.renameSync(`${mkv}.away`, mkv);
  fs.writeFileSync(path.join(REC, 'Mine.mp4'), 'x');
  assert.equal((await drop('Mine.mp4')).status, 400, 'nothing the app copied');
  await srv.api('PUT', '/api/project', { source: 'copy it.mp4', event: 'copy it', segments: [{ name: 'Mossy', start: 0, end: 2, filename: 'a.mp4' }] });
  assert.deepEqual((await drop('copy it.mp4')).json, { deleted: 'copy it.mp4' });
  assert.ok(fs.existsSync(mkv) && !fs.existsSync(path.join(REC, 'copy it.mp4')));
  // Opened again, its sets are back.
  await srv.waitJobs([(await open(mkv, 'copy it')).json.job]);
  assert.equal((await srv.api('GET', '/api/project?source=copy%20it.mp4')).json.project.segments[0].name, 'Mossy');
  fs.writeFileSync(path.join(REC, 'copy it.mp4'), 'another file with that name');
  assert.equal((await list()).find((f) => f.name === 'copy it.mp4').copyOf, undefined);
});

test('it never replaces a recording, whichever way it would be made', media, async () => {
  fs.writeFileSync(path.join(REC, 'Kept.mp4'), 'mine');
  fs.writeFileSync(path.join(REC, 'Raw.ts'), 'mine too');
  for (const file of ['Neon Picnic.mp4', 'Zoë & friends.mkv']) for (const event of ['Kept', 'Raw']) {
    const res = await open(own(file), event);
    assert.equal(res.status, 409);
    assert.match(res.json.error, /already a recording called .*another event name/);
  }
  assert.deepEqual([fs.readFileSync(path.join(REC, 'Kept.mp4'), 'utf8'), fs.readFileSync(path.join(REC, 'Raw.ts'), 'utf8')], ['mine', 'mine too']);
});

test('what it can\'t open, it says', media, async () => {
  fs.writeFileSync(own('notes.txt'), 'x');
  fs.writeFileSync(own('list.mp4'), `ffconcat version 1.0\nfile '${own('Neon Picnic.mp4').replaceAll('\\', '/')}'\n`);
  for (const [file, status, why] of [['Neon Picnic.mp4', 400, /full path/], [own('gone.mp4'), 404, /isn't there/], [own('notes.txt'), 400, /isn't a video/], [OWN, 400, /That's a folder/],
    [own('only sound.mp4'), 400, /no picture/], [own('list.mp4'), 400, /Couldn't read/], ['', 400, /full path/]]) {
    for (const res of [await look(file), await open(file, 'x')]) assert.deepEqual([res.status, why.test(res.json.error)], [status, true], `${file}: ${res.text}`);
  }
  assert.equal((await open(own('Neon Picnic.mp4'), ' ')).status, 400);
  const inside = await open(own('Neon Picnic.mp4'), '..\\..\\x/y');
  assert.equal(path.basename(inside.json.file), inside.json.file, 'a name never leads out of the folder');
  assert.ok(fs.existsSync(path.join(REC, inside.json.file)));
});
