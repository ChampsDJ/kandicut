#!/usr/bin/env node
// A stand-in for streamlink, for the capture tests. The channel URL's path
// picks what it does:
//   /live              goes live straight away, streams the clip, then ends
//   /offline-then-live offline for 2 checks, then as /live
//   /slow              live, but streams the clip slowly (to stop it mid-way)
//   /offline           never goes live (keeps retrying until stopped)
//   /drops             live, stops halfway; back after 2 checks with the rest
//                     (all of $FAKE_STREAM_2 if that's set: a stream that starts over with a header of its own)
//   /drops-for-good    live, stops halfway and never comes back
//   /outdated          every check fails, until there is a file $FAKE_FIXED: then as /live
//   /no-streams        fails: the channel doesn't offer the quality asked for
// With --json it only says whether that channel is live, as for the watch list:
//   /by-file/<name>    live while there is a file $FAKE_LIVE_DIR/<name>
// $FAKE_MODE overrides the URL. The "stream" is the file in $FAKE_STREAM_TS.

import fs from 'node:fs';

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
const say = (line) => (args.includes('--stdout') ? process.stderr : process.stdout).write(`${line}\n`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const QUALITIES = ['audio_only', '160p', '360p', '720p60', '1080p60'];

if (args[0] === '--version') { say('streamlink 7.0.0-fake'); process.exit(0); }

if (args[0] === '--json') {
  const [, how, name] = new URL(args[1]).pathname.split('/');
  if (how === 'broken') { console.log(JSON.stringify({ error: 'Unable to open URL: timed out' })); process.exit(1); }
  const live = how === 'by-file' ? fs.existsSync(`${process.env.FAKE_LIVE_DIR}/${name}`) : how !== 'offline';
  console.log(JSON.stringify(live ? { plugin: 'fake', metadata: { title: 'A Title' }, streams: { best: { type: 'hls' } } } : { error: `No playable streams found on this URL: ${args[1]}` }, null, 2));
  process.exit(live ? 0 : 1);
}

const url = args.at(-2);
const mode = process.env.FAKE_MODE || new URL(url).pathname.replace(/^\/+/, ''); // FAKE_MODE: use with a real-looking URL

const out = opt('--output');
const again = args.includes('--stdout'); // looking for a stream that dropped: write it to stdout
const retry = Number(opt('--retry-streams') || 1);
const quality = args.at(-1);
say(`[cli][info] Found matching plugin twitch for URL ${url}`);
if (mode === 'no-streams') {
  say(`error: The specified stream(s) '${quality}' could not be found`);
  process.exit(1);
}
if (out && fs.existsSync(out) && !args.includes('--force')) {
  say(`error: File ${out} already exists, use --force to overwrite it.`);
  process.exit(1);
}

if (mode === 'outdated' && !fs.existsSync(process.env.FAKE_FIXED)) {
  for (let i = 0; ; i++) {
    say('[cli][error] Unable to validate response text: ValidationError(dict):');
    if (!i) say(`[cli][info] Waiting for streams, retrying every ${retry} second(s)`);
    await sleep(retry * 1000);
  }
}
const offlineChecks = mode === 'offline' || (again && mode === 'drops-for-good') ? Infinity : again ? 2 : mode === 'offline' ? Infinity : mode === 'offline-then-live' ? 2 : 0;
for (let i = 0; i < offlineChecks; i++) {
  say(`[cli][info] Waiting for streams, retrying every ${retry} second(s)`);
  await sleep(retry * 1000);
}

say(`[cli][info] Available streams: ${QUALITIES.join(', ')} (best)`);
say(`[cli][info] Opening stream: ${quality} (hls)`);
if (out) say(`[cli][info] Writing output to\n${out}`);
let data = fs.readFileSync(process.env.FAKE_STREAM_TS);
const half = Math.floor(data.length / 2 / 188) * 188;
if (mode.startsWith('drops')) data = again ? (process.env.FAKE_STREAM_2 ? fs.readFileSync(process.env.FAKE_STREAM_2) : data.subarray(half)) : data.subarray(0, half);
const fd = again ? 1 : fs.openSync(out, 'w');
// Whole TS packets. A slow one always takes 15 s, however small this ffmpeg made the clip.
const chunk = mode === 'slow' || mode.startsWith('by-file') ? Math.ceil(data.length / 100 / 188) * 188 : 188 * 200;
const pause = mode === 'slow' || mode.startsWith('by-file') ? 150 : 5;
for (let i = 0; i < data.length; i += chunk) {
  fs.writeSync(fd, data.subarray(i, i + chunk));
  await sleep(pause);
}
if (!again) fs.closeSync(fd);
say('[cli][info] Stream ended');
process.exit(0);
