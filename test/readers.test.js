// What the app does with files by itself, for their picture and length: it never keeps you from deleting one, and a stream
// without a picture doesn't keep the computer busy.

import { test, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { whileReading, withoutReaders } from '../server/readers.js';
import { liveStill } from '../server/stills.js';
import { makeClip, needsMedia as media, FFMPEG, FFPROBE, tempDir } from './helpers/harness.js';

const tmp = tempDir('readers');
after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

test('a file that is being read for its picture can be deleted right away', media, async () => {
  const file = path.join(tmp, 'Neon.mp4');
  makeClip(file, { seconds: 60, pix: 'yuv420p' });
  let started = 0;
  const read = whileReading(file, async (own) => {
    for (let i = 0; i < 3; i++) { // like three tries for a picture
      const proc = spawn(FFMPEG, ['-v', 'error', '-stats', '-re', '-i', file, '-f', 'null', '-'], { windowsHide: true });
      const closed = once(proc, 'close');
      own(proc);
      await Promise.race([once(proc.stderr, 'data'), closed]);
      started++;
      await closed;
    }
    return 'a picture';
  });
  while (!started) await new Promise((r) => setTimeout(r, 20));
  const from = Date.now();
  await withoutReaders(file, async () => {
    await assert.rejects(whileReading(file, () => 'too late'), /being deleted/, 'nothing new begins');
    fs.unlinkSync(file);
  });
  assert.ok(Date.now() - from < 10000, 'without waiting for the minute it takes');
  assert.equal(fs.existsSync(file), false);
  await read;
  assert.equal(await whileReading(file, () => 'again'), 'again', 'and afterward everything is as usual');
});

test('when deleting fails, the file can be read again', async () => {
  const file = path.join(tmp, 'Stays.ts');
  await assert.rejects(withoutReaders(file, () => { throw new Error('EBUSY'); }), /EBUSY/);
  assert.equal(await whileReading(file, () => 'yes'), 'yes');
});

test('a stream without a picture is asked less and less often', media, async () => {
  const file = path.join(tmp, 'Only Sound.ts');
  fs.writeFileSync(file, Buffer.alloc(200000, 0x47));
  mock.timers.enable({ apis: ['Date'], now: 1e12 });
  const looks = mock.method(fs, 'statSync');
  try {
    // An hour, asked every second. This program makes no pictures.
    for (let s = 0; s < 3600; s++) {
      assert.equal(await liveStill(FFPROBE, { id: 1, path: file }, 45), null);
      mock.timers.tick(1000);
    }
    const n = looks.mock.calls.filter((c) => c.arguments[0] === file).length;
    assert.ok(n > 60 && n < 100, `${n} times`);
  } finally { looks.mock.restore(); mock.timers.reset(); }
});
