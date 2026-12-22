#!/usr/bin/env node
// A stand-in for streamlink, for the capture tests. The channel URL's path
// picks what it does:
//   /live              goes live straight away, streams the clip, then ends
//   /offline-then-live offline for 2 checks, then as /live
//   /slow              live, but streams the clip slowly (to stop it mid-way)
//   /offline           never goes live (keeps retrying until stopped)
// $FAKE_MODE overrides the URL. The "stream" is the file in $FAKE_STREAM_TS. `--json <url>` lists qualities.

import fs from 'node:fs';

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
const say = (line) => process.stdout.write(`${line}\n`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const QUALITIES = ['audio_only', '160p', '360p', '720p60', '1080p60'];

if (args[0] === '--version') { say('streamlink 7.0.0-fake'); process.exit(0); }

const url = args.includes('--json') ? opt('--json') : args.at(-2);
const mode = process.env.FAKE_MODE || new URL(url).pathname.replace(/^\/+/, ''); // FAKE_MODE: use with a real-looking URL

if (args.includes('--json')) {
  if (mode === 'offline') say(JSON.stringify({ error: `No playable streams found on this URL: ${url}` }));
  else {
    const s = (q) => ({ type: 'hls', url: `https://fake/${q}.m3u8` });
    say(JSON.stringify({ plugin: 'twitch', streams: { ...Object.fromEntries(QUALITIES.map((q) => [q, s(q)])), worst: s('160p'), best: s('1080p60') } }));
  }
  process.exit(0);
}

const out = opt('--output');
const retry = Number(opt('--retry-streams') || 1);
const quality = args.at(-1);
say(`[cli][info] Found matching plugin twitch for URL ${url}`);
if (!['best', 'worst', ...QUALITIES].includes(quality)) {
  say(`error: The specified stream(s) '${quality}' could not be found`);
  process.exit(1);
}
if (fs.existsSync(out) && !args.includes('--force')) {
  say(`error: File ${out} already exists, use --force to overwrite it.`);
  process.exit(1);
}

const offlineChecks = mode === 'offline' ? Infinity : mode === 'offline-then-live' ? 2 : 0;
for (let i = 0; i < offlineChecks; i++) {
  say(`[cli][info] Waiting for streams, retrying every ${retry} second(s)`);
  await sleep(retry * 1000);
}

say(`[cli][info] Available streams: ${QUALITIES.join(', ')} (best)`);
say(`[cli][info] Opening stream: ${quality} (hls)`);
say(`[cli][info] Writing output to\n${out}`);
const data = fs.readFileSync(process.env.FAKE_STREAM_TS);
const fd = fs.openSync(out, 'w');
const chunk = 188 * 200; // whole TS packets
const pause = mode === 'slow' ? 150 : 5;
for (let i = 0; i < data.length; i += chunk) {
  fs.writeSync(fd, data.subarray(i, i + chunk));
  await sleep(pause);
}
fs.closeSync(fd);
say('[cli][info] Stream ended');
process.exit(0);
