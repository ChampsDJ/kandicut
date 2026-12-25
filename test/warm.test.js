// A quicker start from a hard disk: the big files are read in one go, but only where that helps.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { bigFiles, jumpTime, startPage, warmUp } from '../desktop/warm.mjs';
import { ROOT, tempDir } from './helpers/harness.js';

const tmp = tempDir('warm');
const program = path.join(tmp, 'KandiCUT.exe');
for (const [name, size] of [['KandiCUT.exe', 3e6], ['ffmpeg.dll', 1000], ['icudtl.dat', 1000], ['dxcompiler.dll', 1000], ['LICENSES.chromium.html', 1000]]) fs.writeFileSync(path.join(tmp, name), Buffer.alloc(size, 7));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('only what every start needs is read, the program first', () => {
  assert.deepEqual(bigFiles(program).map((f) => path.basename(f)), ['KandiCUT.exe', 'ffmpeg.dll', 'icudtl.dat']);
});

test('a quick disk: nothing is read and no window is shown', async () => {
  let shown = 0;
  assert.equal(await warmUp(program, { onSlow: () => { shown++; }, time: () => 3 }), false);
  assert.equal(shown, 0);
});

test('a slow disk: the window comes first, then everything is read', async () => {
  let shown = 0;
  assert.equal(await warmUp(program, { onSlow: () => { shown++; }, time: () => 150 }), true);
  assert.equal(shown, 1);
});

test('whatever goes wrong, the app still starts', async () => {
  assert.equal(await warmUp(path.join(tmp, 'gone.exe')), false);
  assert.equal(await warmUp(program, { time: () => 150, onSlow: () => { throw new Error('no window'); } }), false);
  fs.writeFileSync(path.join(tmp, 'empty.exe'), '');
  assert.ok(jumpTime(path.join(tmp, 'empty.exe')) >= 0);
});

test('the small window has the logo and the colors, and loads nothing from anywhere', () => {
  const html = decodeURIComponent(startPage({ colors: { bg: '#101010', ink: '#fafafa' }, logo: fs.readFileSync(path.join(ROOT, 'public', 'logo.svg')) }).split(',').slice(1).join(','));
  assert.ok(html.includes('#101010') && html.includes('#fafafa') && html.includes('data:image/svg+xml;base64,'));
  assert.doesNotMatch(html, /https?:|<script/);
});
