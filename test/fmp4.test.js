// Streams that come as fragmented MP4 (Twitch's newer ones): their picture while they're recorded, how long they are,
// and what's left after a drop. The recording is a .ts by name only.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { probe, remuxArgs } from '../server/media.js';
import { endOf, isFmp4, joinList, partsOf, wholeLength } from '../server/fmp4.js';
import { startServer, needsMedia as media, FFMPEG, FFPROBE, ROOT, tempDir } from './helpers/harness.js';

const tmp = tempDir('fmp4-test');
const REC = path.join(tmp, "rec it's"); // a ' in the folder: it's in ffmpeg's list
const at = (name) => path.join(tmp, name);
const FAKE = path.join(ROOT, 'test', 'fixtures', 'fake-streamlink.mjs');
let srv;

/** Sets the clock of every piece later. ffmpeg can't: it lets these files start at 0, whatever -output_ts_offset says. */
function later(data, seconds) {
  const scale = {};
  let id = 0;
  const walk = (from, to) => {
    for (let p = from; p + 8 <= to; p += data.readUInt32BE(p)) {
      const type = data.toString('latin1', p + 4, p + 8);
      const wide = data[p + 8] === 1; // version 1 has times of 8 bytes
      if (['moov', 'trak', 'mdia', 'moof', 'traf'].includes(type)) walk(p + 8, p + data.readUInt32BE(p));
      if (type === 'tkhd') id = data.readUInt32BE(p + (wide ? 28 : 20));
      if (type === 'mdhd') scale[id] = data.readUInt32BE(p + (wide ? 28 : 20));
      if (type === 'tfhd') id = data.readUInt32BE(p + 12);
      if (type === 'tfdt' && wide) data.writeBigUInt64BE(data.readBigUInt64BE(p + 12) + BigInt(seconds * scale[id]), p + 12);
      if (type === 'tfdt' && !wide) data.writeUInt32BE(data.readUInt32BE(p + 12) + seconds * scale[id], p + 12);
    }
  };
  walk(0, data.length);
  return data;
}
/** 8 s, a keyframe every second, in pieces of a fifth of a second. `from`: what its clock starts at. */
function stream(file, { from = 0, color = 'red' } = {}) {
  execFileSync(FFMPEG, ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=${color}:s=320x180:r=25:d=8`, '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=8',
  '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-g', '25', '-c:a', 'aac', '-aac_coder', 'twoloop',
  '-f', 'mp4', '-movflags', 'empty_moov+default_base_moof+frag_custom', '-frag_duration', '200000', '-movflags', '+frag_keyframe+empty_moov+default_base_moof', file]);
  if (from) fs.writeFileSync(file, later(fs.readFileSync(file), from));
}
const startTime = (file) => Number(execFileSync(FFPROBE, ['-v', 'error', '-show_entries', 'format=start_time', '-of', 'csv=p=0', file], { encoding: 'utf8' }));
const decode = (file) => execFileSync(FFMPEG, ['-v', 'error', '-i', file, '-f', 'null', '-'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const frames = (file) => Number(execFileSync(FFPROBE, ['-v', 'error', '-count_packets', '-select_streams', 'v:0', '-show_entries', 'stream=nb_read_packets', '-of', 'csv=p=0', file], { encoding: 'utf8' }).trim().replace(/,$/, ''));

before(async () => {
  if (media.skip) return;
  fs.mkdirSync(REC);
  stream(at('a.ts'), { from: 3600 });
  stream(at('b.ts'), { color: 'blue' });
  stream(at('soon.ts'), { from: 5 }); // the stream was live for less time than this part is long
  srv = await startServer({ config: { outputDir: REC, captureName: '{event}', setsDir: at('sets'), streamlinkPath: FAKE, retrySeconds: 1 }, env: { FAKE_STREAM_TS: at('a.ts'), KANDI_RECONNECT_SECONDS: '0' } });
});
after(async () => {
  await srv?.stop();
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

test('its picture from the middle, its length, and where it can go on', media, async () => {
  const data = fs.readFileSync(at('a.ts'));
  assert.equal(isFmp4(at('a.ts')), true);
  assert.equal(isFmp4(at('none.ts')), false);
  // Cut off anywhere, as it is while it's being written.
  for (const size of [Math.floor(data.length / 2) + 13, data.length - 5]) {
    fs.writeFileSync(at('grow.ts'), data.subarray(0, size));
    const end = endOf(at('grow.ts'), 6000);
    assert.ok(end.length < size && end.toString('latin1', 4, 8) === 'ftyp');
    const jpg = execFileSync(FFMPEG, ['-v', 'fatal', '-f', 'mp4', '-i', 'pipe:0', '-frames:v', '1', '-f', 'mjpeg', 'pipe:1'], { input: endOf(at('grow.ts'), Math.floor(data.length / 3)) });
    assert.ok(jpg.length > 200, 'there is a picture');
    const whole = wholeLength(at('grow.ts'));
    assert.ok(whole < size && size - whole < 20000);
    fs.writeFileSync(at('whole.ts'), data.subarray(0, whole));
    assert.equal(wholeLength(at('whole.ts')), whole);
  }
  fs.writeFileSync(at('bit.ts'), data.subarray(0, 300));
  assert.equal(endOf(at('bit.ts'), 6000), null, 'not even its header yet');
  for (const [name, from] of [['a.ts', 3600], ['soon.ts', 5]]) {
    assert.equal(startTime(at(name)), from, 'its clock really starts late');
    const { duration } = await probe(FFPROBE, at(name));
    assert.ok(Math.abs(duration - 8) < 0.2, `${name}: ${duration}`);
  }
});

test('after a drop everything is still there, also when its clock starts over', media, async () => {
  for (const [name, first] of [['Drop', 'a.ts'], ['Soon', 'soon.ts']]) {
    const file = path.join(REC, `${name}.ts`);
    fs.writeFileSync(file, Buffer.concat([fs.readFileSync(at(first)), fs.readFileSync(at('b.ts'))]));
    assert.equal((await partsOf(file)).length, 2);
    const { json } = await srv.api('POST', '/api/remux', { file: `${name}.ts` });
    const job = json.id ?? json.job;
    assert.ok(job, JSON.stringify(json));
    const [done] = await srv.waitJobs([job]);
    assert.equal(done.status, 'done', `${done.error}\n${done.command}`);
    const mp4 = path.join(REC, `${name}.mp4`);
    assert.equal(frames(mp4), 400);
    const { duration } = await probe(FFPROBE, mp4);
    assert.ok(Math.abs(duration - 16) < 0.4, `${name}: ${duration}`);
    assert.equal(decode(mp4), '');
  }
  assert.deepEqual(fs.readdirSync(path.join(srv.dataDir, 'cache')).filter((f) => f.startsWith('parts-')), [], 'its list is gone');
  assert.match(joinList("/it's/x.ts", [{ start: 0, end: 5 }], [2]), /file 'subfile,,start,0,end,5,,:\/it'\\''s\/x\.ts'\nduration 2\.000000/);
  assert.ok(remuxArgs('l', 'o', true, true).includes('file,subfile'), 'nothing but files');
});

test('while it records: a picture, no .mp4 unless asked for, and its own choice counts', media, async () => {
  const start = (more) => srv.api('POST', '/api/capture/start', { channelUrl: 'https://example.com/slow', retrySeconds: 1, ...more });
  const { json } = await start({ event: 'Live', convert: false });
  let res;
  await srv.waitFor(async () => (res = await fetch(`${srv.url}/api/capture/still?id=${json.id}`)).ok, { what: 'a picture', timeout: 12000 });
  assert.match(res.headers.get('content-type'), /jpeg/);
  await srv.api('POST', '/api/capture/stop', { id: json.id });
  await start({ event: 'Asked', convert: true, channelUrl: 'https://example.com/live' });
  await srv.waitFor(() => fs.existsSync(path.join(REC, 'Asked.mp4')), { what: 'the .mp4', timeout: 9000 }).catch(async (e) => { const s = await srv.state(); throw new Error(JSON.stringify([s.captures, s.jobs.map((j) => [j.status, j.error, j.log])]).slice(0, 3000)); });
  assert.equal(fs.existsSync(path.join(REC, 'Live.mp4')), false);
});

test('a real drop: half a piece at the end goes, and the rest is recorded behind it', media, async () => {
  const s = await startServer({ config: { outputDir: at('drop'), captureName: '{event}', streamlinkPath: FAKE, retrySeconds: 1 }, env: { FAKE_STREAM_TS: at('soon.ts'), FAKE_STREAM_2: at('b.ts'), KANDI_RECONNECT_SECONDS: '15' } });
  try {
    const { json } = await s.api('POST', '/api/capture/start', { channelUrl: 'https://example.com/drops-later', event: 'Drop', retrySeconds: 1, convert: true });
    const now = async () => (await s.state()).captures.find((c) => c.id === json.id);
    const file = path.join(at('drop'), 'Drop.ts');
    const rest = fs.statSync(at('b.ts')).size;
    await s.waitFor(async () => { const c = await now(); return c?.drops?.[0]?.seconds != null && fs.statSync(file).size > rest; }, { what: 'the stream to come back', timeout: 15000 });
    const parts = await partsOf(file);
    assert.equal(parts.length, 2);
    assert.ok(parts[1].start < fs.statSync(at('soon.ts')).size / 2, 'only the first half, and not the piece it stopped in');
    await s.api('POST', '/api/capture/stop', { id: json.id });
    const mp4 = path.join(at('drop'), 'Drop.mp4');
    await s.waitFor(() => fs.existsSync(mp4), { what: 'the .mp4', timeout: 15000 });
    assert.equal(decode(mp4), '');
    const { duration } = await probe(FFPROBE, mp4);
    assert.ok(duration > 10.5 && duration < 13, `about half of 8 s, and 8 s: ${duration}`);
  } finally { await s.stop(); }
});

test('damaged pieces never make it hang or crash', () => {
  const junk = [Buffer.alloc(0), Buffer.from('ftyp'), Buffer.from('\0\0\0\x10ftypisom\0\0\0\0', 'latin1'), Buffer.concat([Buffer.from('\0\0\0\x08ftyp\0\0\0\x08moov\0\0\0\0moof', 'latin1'), Buffer.alloc(5000)]),
    Buffer.concat([Buffer.from('\0\0\0\x08ftyp\0\0\0\x08moov\xff\xff\xff\xffmoof', 'latin1'), Buffer.alloc(5000, 'moof')])];
  return Promise.all(junk.map(async (data, i) => {
    const file = at(`junk${i}.ts`);
    fs.writeFileSync(file, data);
    isFmp4(file); endOf(file, 3000);
    assert.ok(wholeLength(file) <= data.length);
    assert.ok((await partsOf(file)).every((p) => p.start < p.end));
  }));
});
