#!/usr/bin/env node
// A stand-in for yt-dlp. The link's path picks what it is:
//   /live        live: sends the clip in $FAKE_STREAM_TS to stdout, then ends
//   /ends-live   the same; matters with --live-from-start
//   /soon        not live the first 2 times, then as /live (counts in $FAKE_YT_COUNT)
//   /hiccup      not live, then twice no internet, then as /live
//   /video       a finished video: "downloads" the clip as video.mp4 here
//   /slow-video  the same, but it takes until it's stopped
//   /sized-video a finished video in several sizes
//   /set-N-video  one of several finished videos, in several sizes. $FAKE_YT_BLOCKED: a file with how often the site refuses one
//   /outdated    a link that only a newer one understands
//   /list        a playlist
//   …/streams    with --flat-playlist: what a channel streams and has streamed. /@closed has no such tab
//   anything else: a link it can't use
import fs from 'node:fs';

const args = process.argv.slice(2);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
if (args.includes('--version')) { console.log('2026.01.01'); process.exit(0); }
if (args.at(-2) !== '--') { console.error('ERROR: the link has to come after --'); process.exit(2); }
let mode = new URL(args.at(-1)).pathname.slice(1);
if (mode === 'soon') {
  const tries = Number(fs.existsSync(process.env.FAKE_YT_COUNT) ? fs.readFileSync(process.env.FAKE_YT_COUNT, 'utf8') : 0) + 1;
  fs.writeFileSync(process.env.FAKE_YT_COUNT, String(tries));
  if (tries <= 2) { console.error('ERROR: [youtube:tab] soon: The channel is not currently live'); process.exit(1); }
  mode = 'live';
}
if (mode === 'hiccup') {
  const count = `${process.env.FAKE_YT_COUNT}-hiccup`;
  const tries = Number(fs.existsSync(count) ? fs.readFileSync(count, 'utf8') : 0) + 1;
  fs.writeFileSync(count, String(tries));
  if (tries <= 4) { console.error(tries <= 2 ? 'ERROR: [youtube:tab] hiccup: The channel is not currently live' : 'ERROR: Unable to download webpage: getaddrinfo failed'); process.exit(1); }
  mode = 'live';
}
const say = (o) => console.log(JSON.stringify(o));
if (mode.endsWith('/streams')) {
  if (mode.startsWith('@closed')) { console.error('ERROR: [youtube:tab] @closed: This channel does not have a streams tab'); process.exit(1); }
  if (mode.startsWith('@down')) { console.error('ERROR: [youtube:tab] @down: Unable to download webpage: getaddrinfo failed'); process.exit(1); }
  const day = (n) => new Date(Date.now() + n * 86400000).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'America/New_York' });
  const video = (id, live_status, title, more = {}) => say({ id, live_status, title, url: `https://www.youtube.com/${id}-live`, ...more });
  video('up2', 'is_upcoming', `Neon Picnic Live (Main Stage, ${day(2)})`);
  video('main', 'is_live', `Neon Picnic Live (Main Stage, ${day(1)})`);
  video('woods', 'is_upcoming', `Neon Picnic Live: The Woods, ${day(1)} <b>`, { release_timestamp: Math.floor(Date.now() / 1000) + 3600 });
  video('old', 'was_live', 'Neon Picnic 2025 (Main Stage)', { duration: 7200 });
  say({ id: 'bad', live_status: 'is_live', title: 'No link', url: 'javascript:alert(1)' });
  process.exit(0);
}
if (args.includes('--live-from-start')) {
  // Picture and sound in files of their own, growing. $FAKE_YT_PARTS has them; /ends-live ends by itself, /live goes on until it's stopped.
  if (mode !== 'live' && mode !== 'ends-live') { console.error('ERROR: [youtube] xx: This video is unavailable'); process.exit(1); }
  console.log(`kandi-began ${Math.floor(Date.now() / 1000) - 3600}`);
  for (const [name, half] of [['live.f299.mp4', 'picture.mp4'], ['live.f140.mp4', 'sound.mp4']]) {
    console.log(`[download] Destination: ${name}`);
    fs.copyFileSync(`${process.env.FAKE_YT_PARTS}/${half}`, `${name}.part`);
  }
  fs.writeFileSync('live.f299.mp4.ytdl', '{}');
  fs.writeFileSync('live.f299.mp4.part-Frag9', 'half a piece');
  await sleep(mode === 'live' ? 60000 : 1500);
  for (const name of ['live.f299.mp4', 'live.f140.mp4']) fs.renameSync(`${name}.part`, name);
  process.exit(0);
}
if (args.includes('--print')) {
  if (mode.endsWith('live')) say({ live_status: 'is_live', title: 'Neon Picnic Live', _type: 'video' });
  else if (mode.endsWith('video')) {
    say({ live_status: 'not_live', title: 'Neon Picnic 2025', _type: 'video', duration: 100 });
    say({ formats: !/^(sized|set-\w+)-video$/.test(mode) ? [] : [
      { height: 90, width: 160, vcodec: 'none', acodec: 'none' }, { vcodec: 'none', acodec: 'mp4a.40.2', filesize: 1e6, tbr: 128 }, { vcodec: 'none', acodec: 'opus', filesize: 9e6, tbr: 160 },
      { height: 720, width: 1280, fps: 30, vcodec: 'avc1.4D401F', acodec: 'none', filesize: 40e6, tbr: 900 }, { height: 1080, width: 1920, fps: 60, vcodec: 'avc1.64002a', acodec: 'none', filesize: 99e6, tbr: 5000 },
      { height: 1080, width: 1920, fps: 60, vcodec: 'vp09.00', acodec: 'none', filesize: 70e6, tbr: 3000 }, { height: 2160, width: 3840, fps: 60, vcodec: 'vp09.00', acodec: 'none', tbr: 16000 }] });
  } else if (mode === 'outdated') { console.error('ERROR: [youtube] xx: Unable to extract player response; please report this issue on  https://github.com/yt-dlp/yt-dlp/issues'); process.exit(1); }
  else if (mode === 'list') { say({ title: 'One', _type: 'url' }); say({ title: 'Two', _type: 'url' }); } else { console.error('ERROR: [youtube] xx: This video is unavailable'); process.exit(1); }
  process.exit(0);
}
if (args[args.indexOf('-o') + 1] === '-') {
  const data = fs.readFileSync(process.env.FAKE_YT_TS || process.env.FAKE_STREAM_TS);
  const slow = process.env.FAKE_MODE === 'slow'; // 15 s, for the screenshots
  const size = slow ? Math.ceil(data.length / 100 / 188) * 188 : 188 * 200;
  for (let i = 0; i < data.length; i += size) { fs.writeSync(1, data.subarray(i, i + size)); await sleep(slow ? 150 : 20); }
  await sleep(1200);
  process.exit(0);
}
const blocked = process.env.FAKE_YT_BLOCKED;
if (blocked && mode.startsWith('set-') && Number(fs.existsSync(blocked) && fs.readFileSync(blocked, 'utf8')) > 0) {
  fs.writeFileSync(blocked, String(Number(fs.readFileSync(blocked, 'utf8')) - 1));
  console.error("ERROR: [youtube] xx: Video unavailable. This content isn't available, try again later.");
  process.exit(1);
}
console.log('[download] Destination: video.f1.mp4');
for (const p of [10, 50]) { console.log(`kandi  ${p}.0% ${p * 1000000} 100000000`); await sleep(100); }
fs.writeFileSync('video.f1.mp4.part', 'half');
if (mode === 'slow-video') await sleep(60000);
fs.copyFileSync(process.env.FAKE_STREAM_TS, 'video.mp4');
console.log('[Merger] Merging formats into "video.mp4"');
