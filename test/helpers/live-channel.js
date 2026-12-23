// A live channel on this computer, for the real streamlink: a made-up show
// served as HLS, the way Twitch serves its streams. Offline (404) until
// goLive(); then new pieces of the show keep appearing. In the middle of the
// second set the stream drops, and comes back a moment later with its clock
// started over, like Twitch does when the streamer reconnects.

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { writeShowWav } from '../fixtures/demo-show.js';

// Each part of the show has its own picture, so a cut set shows what's in it.
export const SHOW = {
  length: 420,
  start: 150, // waiting room before this
  end: 390, // silent end screen after this
  changes: [200, 260, 320], // where one set ends and the next begins
  drop: 230, // the stream stops here for a moment, but the show waits for it
  sets: [
    { name: 'Spectral Redshift', color: 'red', rgb: [255, 0, 0] },
    { name: "Georgio's Mix", color: 'lime', rgb: [0, 255, 0] },
    { name: 'Floorpocket', color: 'blue', rgb: [0, 0, 255] },
    { name: 'RAAIN b2b HXADCBL', color: 'yellow', rgb: [255, 255, 0] },
  ],
};

export async function startChannel(ffmpeg, dir) {
  fs.mkdirSync(dir, { recursive: true });
  const wav = path.join(dir, 'show.wav');
  writeShowWav(wav, SHOW);
  const at = [0, SHOW.start, ...SHOW.changes, SHOW.end, SHOW.length];
  const colors = ['black', ...SHOW.sets.map((s) => s.color), 'black'];
  const parts = colors.flatMap((c, i) => ['-f', 'lavfi', '-i', `color=c=${c}:s=320x240:r=5:d=${at[i + 1] - at[i]}`]);
  execFileSync(ffmpeg, ['-v', 'error', '-y', ...parts, '-i', wav,
    '-filter_complex', `${colors.map((_, i) => `[${i}:v]`).join('')}concat=n=${colors.length}:v=1:a=0,format=yuv420p[v]`, '-map', '[v]', '-map', `${colors.length}:a`,
    '-c:v', 'libx264', '-preset', 'ultrafast', '-g', '10', '-c:a', 'aac', '-aac_coder', 'twoloop', '-ar', '48000', '-b:a', '128k', '-t', String(SHOW.length),
    path.join(dir, 'show.mkv')]);
  const broadcasts = [['a', 0, SHOW.drop], ['b', SHOW.drop, SHOW.length]].map(([name, from, to]) => {
    const list = path.join(dir, `${name}.m3u8`);
    execFileSync(ffmpeg, ['-v', 'error', '-y', '-ss', String(from), '-to', String(to), '-i', path.join(dir, 'show.mkv'), '-c', 'copy',
      '-f', 'hls', '-hls_time', '10', '-hls_list_size', '0', '-hls_segment_filename', path.join(dir, `${name}%03d.ts`), list]);
    return [...fs.readFileSync(list, 'utf8').matchAll(/(#EXTINF:.+),\s+(\S+\.ts)/g)].map(([, inf, file]) => `${inf},\n${file}`);
  });

  let live = false;
  let broadcast = 0; // 0: before the drop, 1: after it
  let since = 0; // when the first viewer joined this broadcast
  let offlineChecks = 0;
  const requests = [];
  // Three pieces for the first viewer, then five more every second. (streamlink
  // joins a live stream at its last three pieces, so more would be skipped.)
  const playlist = () => {
    since ||= Date.now();
    const pieces = broadcasts[broadcast];
    const n = Math.min(pieces.length, 3 + 5 * Math.floor((Date.now() - since) / 1000));
    // A short target duration makes streamlink look for new pieces every second.
    if (n === pieces.length) { live = false; offlineChecks = 0; } // over, or dropped
    return ['#EXTM3U', '#EXT-X-VERSION:3', '#EXT-X-TARGETDURATION:1', '#EXT-X-MEDIA-SEQUENCE:0', ...pieces.slice(0, n), ...(n === pieces.length ? ['#EXT-X-ENDLIST'] : []), ''].join('\n');
  };
  const server = http.createServer((req, res) => {
    const name = path.posix.basename(new URL(req.url, 'http://x').pathname);
    requests.push(name);
    const send = (type, body) => { res.setHeader('Content-Type', type); res.end(body); };
    const piece = /^[ab]\d+\.ts$/.test(name); // the last ones may still be fetched after the stream stopped
    if (!live && since && !broadcast && name === 'channel.m3u8' && ++offlineChecks > 1) {
      [live, broadcast, since] = [true, 1, 0];
    }
    if (!live && !piece) { res.statusCode = 404; return res.end(); }
    if (name === 'channel.m3u8') {
      return send('application/vnd.apple.mpegurl', ['#EXTM3U',
        '#EXT-X-STREAM-INF:BANDWIDTH=300000,RESOLUTION=284x160', 'low.m3u8',
        '#EXT-X-STREAM-INF:BANDWIDTH=8000000,RESOLUTION=1920x1080', 'high.m3u8', ''].join('\n'));
    }
    if (name === 'high.m3u8' || name === 'low.m3u8') return send('application/vnd.apple.mpegurl', playlist());
    if (piece && fs.existsSync(path.join(dir, name))) return send('video/mp2t', fs.readFileSync(path.join(dir, name)));
    res.statusCode = 404;
    return res.end();
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return {
    url: `http://127.0.0.1:${server.address().port}/channel.m3u8`,
    requests,
    goLive() { live = true; },
    close() { server.closeAllConnections(); return new Promise((r) => server.close(r)); },
  };
}
