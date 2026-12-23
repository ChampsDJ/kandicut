// A whole show from start to finish, clicked through in Chrome: the real
// streamlink waits for a live channel on this computer, records it and gets over a
// dropped stream, then the show is converted, cut, exported and published to a throwaway website.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { startServer, FFMPEG, FFPROBE, tempDir, realConfigStamp } from './helpers/harness.js';
import { findChrome, openBrowser } from './helpers/browser.js';
import { startChannel } from './helpers/live-channel.js';
import { GIT_ENV, makeSite } from './helpers/fake-site.js';
import { builtInPresets } from '../server/presets.js';
import { walkthrough } from './helpers/walkthrough.js';

const STREAMLINK = [process.env.STREAMLINK, 'streamlink'].filter(Boolean).find((bin) => {
  try { return execFileSync(bin, ['--version'], { stdio: 'pipe' }); } catch { return false; }
});
const ready = FFMPEG && FFPROBE && findChrome() && STREAMLINK ? {} : { skip: 'needs streamlink, ffmpeg and Chrome (or Edge/Chromium)' };

test('a whole show: waiting, recording, converting, cutting, exporting and publishing', { ...ready, timeout: 180000 }, async (t) => {
  const before = realConfigStamp();
  const dir = tempDir('full-show');
  const site = makeSite(dir);
  const channel = await startChannel(FFMPEG, path.join(dir, 'stream'));
  let srv;
  let page;
  try {
    srv = await startServer({ config: { presets: builtInPresets(), outputDir: path.join(dir, 'first'), streamlinkPath: STREAMLINK, foldersConfirmed: false }, env: { ...GIT_ENV, KANDI_RECONNECT_SECONDS: '8' } });
    page = await openBrowser();
    await page.goto(`${srv.url}/`);
    await walkthrough({ page, url: srv.url, channel, site, dir, ffmpeg: FFMPEG, ffprobe: FFPROBE, say: (m) => t.diagnostic(m) });
  } finally {
    await page?.close();
    await srv?.stop();
    await channel.close();
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  }
  assert.equal(realConfigStamp(), before, 'the real settings were never touched');
});
