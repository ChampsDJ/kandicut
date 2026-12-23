// Loading saved settings, including ones from an older version or another
// system. Uses a throwaway data folder.

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { tempDir } from './helpers/harness.js';

const tmp = tempDir('config-test');
process.env.MNL_DATA_DIR = path.join(tmp, 'data');
const { DEFAULTS, fromSaved } = await import('../server/config.js');
after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

test('settings from 0.6.0 load, without the removed quality and encoding choices', () => {
  const cfg = fromSaved({ outputDir: tmp, setsDir: tmp, quality: '720p60,720p,best', encode: { mode: 'x264', preset: 'veryfast', crf: '20' }, dingHz: 3000, foldersConfirmed: true });
  assert.deepEqual(Object.keys(cfg).sort(), Object.keys(DEFAULTS).sort());
  assert.deepEqual([cfg.outputDir, cfg.setsDir, cfg.dingHz, cfg.foldersConfirmed], [tmp, tmp, 3000, true]);
  assert.equal(cfg.channelUrl, DEFAULTS.channelUrl, 'missing settings get their defaults');
});

test('folders that aren\'t full paths on this system are asked for again', () => {
  const foreign = process.platform === 'win32' ? 'relative/Movies' : 'C:\\streamlink-output';
  const cfg = fromSaved({ outputDir: foreign, setsDir: foreign, sitePath: tmp, foldersConfirmed: true });
  assert.deepEqual([cfg.outputDir, cfg.setsDir, cfg.sitePath], [DEFAULTS.outputDir, '', tmp]);
  assert.equal(cfg.foldersConfirmed, false);
});

test('no Sets Folder is a valid choice', () => {
  assert.equal(fromSaved({ outputDir: tmp, setsDir: '', foldersConfirmed: true }).foldersConfirmed, true);
});
