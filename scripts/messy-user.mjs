// A messy user: clicks, types and drags at random through the real app, and says what broke.
//
//   npm run test:messy                      three different ones at once, about a minute
//   npm run test:messy -- --seed 7          the same one again
//   npm run test:messy -- --users 6 --steps 600
//
// Everything happens in throwaway folders, with a pretend stream. What each one did is in the file it names at the end.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer, makeClip, FFMPEG, FFPROBE, ROOT, tempDir, realConfigStamp } from '../test/helpers/harness.js';
import { findChrome, openBrowser } from '../test/helpers/browser.js';
import { beMessy } from '../test/helpers/messy-user.js';

const arg = (name, usual) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? Number(process.argv[i + 1]) : usual; };
if (!FFMPEG || !FFPROBE || !findChrome()) { console.error('Needs ffmpeg (with libx264), ffprobe and Chrome/Edge.'); process.exit(1); }

const first = arg('seed', Math.floor(Math.random() * 1e6));
const users = arg('users', process.argv.includes('--seed') ? 1 : 3);
const steps = arg('steps', 300);
const seconds = arg('seconds', 55);
const before = realConfigStamp();
const tmp = tempDir('messy');
const clips = { 'Neon Picnic.mp4': 300, 'Friday Night.mp4': 40 };
for (const [name, s] of Object.entries(clips)) makeClip(path.join(tmp, name), { seconds: s, pix: 'yuv420p', size: '160x90' });
makeClip(path.join(tmp, 'Only Recorded.ts'), { seconds: 20, format: 'mpegts', pix: 'yuv420p', size: '160x90' });
makeClip(path.join(tmp, 'stream.ts'), { seconds: 60, format: 'mpegts', pix: 'yuv420p', size: '160x90' });
fs.writeFileSync(path.join(tmp, 'Broken.mp4'), 'this is no video');

const FEST = (name) => fs.readFileSync(path.join(ROOT, 'test', 'fixtures', 'festival', name), 'utf8');
const dayFromNow = (n) => new Date(Date.now() + n * 86400000).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });

async function one(seed) {
  const dir = path.join(tmp, String(seed));
  const REC = path.join(dir, 'rec');
  fs.mkdirSync(REC, { recursive: true });
  const files = {};
  for (const name of [...Object.keys(clips), 'Only Recorded.ts', 'Broken.mp4']) {
    fs.copyFileSync(path.join(tmp, name), path.join(REC, name));
    files[path.join(REC, name)] = fs.statSync(path.join(REC, name)).size;
  }
  const fake = (name) => path.join(ROOT, 'test', 'fixtures', name);
  // `desktop`: Browse… is answered by this script instead of opening a window, with "canceled".
  const srv = await startServer({
    config: { outputDir: REC, setsDir: path.join(dir, 'sets'), streamlinkPath: fake('fake-streamlink.mjs'), ytdlpPath: fake('fake-yt-dlp.mjs'), captureName: '{event}', setTemplate: '{artist} - {event}.mp4', channelUrl: '',
      preset: 'Neon Picnic', presets: ['Neon Picnic', 'Moon Club'].map((name) => ({ name, settings: { captureName: '{event}', setTemplate: '{artist} - {event}.mp4', channelUrl: '', outputDir: REC, setsDir: path.join(dir, 'sets') } })) },
    env: { FAKE_STREAM_TS: path.join(tmp, 'stream.ts'), KANDI_RECONNECT_SECONDS: '5', KANDI_UPDATE_SITE: 'http://127.0.0.1:9' },
    desktop: () => null,
    files: { 'addons/festival/addon.mjs': FEST('addon.mjs').replaceAll("'Neon Picnic'", "'Rooftop Weekend'").replace("settings: {", `settings: { outputDir: ${JSON.stringify(REC)}, setsDir: ${JSON.stringify(path.join(dir, 'sets'))},`),
      'addons/festival/timetable.txt': FEST('timetable.txt').replace('2027-07-02', dayFromNow(0)).replace('2027-07-03', dayFromNow(1)) },
  });
  // Half of them are at a festival.
  if (seed % 2 === 0) await srv.api('POST', '/api/preset', { action: 'use', name: 'Rooftop Weekend' });
  const segments = [['Velvet Comet', 10, 100], ['Mossy', 100, 200], ['Night Kite', 200, 290]].map(([name, start, end]) => ({ name, start, end, filename: `${name} - Neon Picnic.mp4` }));
  await srv.api('PUT', '/api/project', { source: 'Neon Picnic.mp4', event: 'Neon Picnic', segments });
  const page = await openBrowser({ width: 1500, height: 950 });
  try {
    return { seed, ...await beMessy({ page, srv, seed, steps, seconds, files, home: seed % 2 ? 'cut' : 'times-festival' }) };
  } finally {
    await page.close();
    await srv.stop();
  }
}

const results = await Promise.all(Array.from({ length: users }, (_, i) => one(first + i)));
const log = path.join(os.tmpdir(), `kandi-messy-${first}.json`);
fs.writeFileSync(log, JSON.stringify(results, null, 1));
for (const { seed, did, found } of results) {
  console.log(`\nSeed ${seed}: ${did.length} steps, ${found.length ? `${found.length} problem${found.length > 1 ? 's' : ''}` : 'nothing broke'}`);
  for (const f of found) console.log(`  ✗ step ${f.step}: ${f.what}\n      after: ${f.after.join(' → ')}`);
}
if (realConfigStamp() !== before) { console.log('\n✗ The real settings were changed!'); process.exitCode = 1; }
fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
console.log(`\nEverything they did: ${log}`);
if (results.some((r) => r.found.length)) process.exitCode = 1;
