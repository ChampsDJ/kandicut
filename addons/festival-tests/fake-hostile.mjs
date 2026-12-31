// yt-dlp for the attacks: whatever a site could send. Every question is written down in $ASKED. $MOOD (a file) can say "bot".
import fs from 'node:fs';
const args = process.argv.slice(2), link = args.at(-1);
if (args.includes('--version')) { console.log('2026.01.01'); process.exit(0); }
fs.appendFileSync(process.env.ASKED, `${link}\n`);
if (fs.existsSync(process.env.MOOD) && fs.readFileSync(process.env.MOOD, 'utf8') === 'bot') { console.error('ERROR: [youtube] x: Sign in to confirm you’re not a bot. Use --cookies'); process.exit(1); }
const say = (o) => console.log(JSON.stringify(o));
const X = '<img src=x onerror="window.hacked=1">';
if (link.includes('youtube.com/results') || link.includes('/luminosityevents/videos')) {
  for (const odd of ['null', '[]', '1', '"x"', '{', '{}']) console.log(odd);
  const names = JSON.parse(process.env.NAMES || '[]');
  const where = decodeURIComponent(/search_query=([^&]*)/.exec(link)?.[1] || '').replace(/ (full|live) set$/, '');
  names.forEach((n, i) => say({ id: `att${String(i).padStart(8, '0')}`, title: `${n} ${X} live @ ${where} full set`, duration: [3600, 1e9, -1, 'x', 3601.7][i % 5], live_status: 'not_live', channel: [X, 5, null, {}][i % 4], url: `https://www.youtube.com/watch?v=att${String(i).padStart(8, '0')}` }));
  say({ id: 'a', title: 5, url: 'https://x.test/1', duration: 'x', thumbnail: {} });
  say({ id: 'b', title: `${X}${'long '.repeat(500)}`, url: 'https://x.test/2', duration: 1e12, timestamp: 1e15 });
  say({ id: 'c', title: 'c', url: 'javascript:window.hacked=1', duration: 4000 });
  say({ id: 'd', title: X, url: 'https://x.test/3', duration: 5000, timestamp: 1782406800 });
} else if (args.includes('--print')) {
  say({ live_status: 'not_live', title: X, _type: 'video', duration: 3600 });
  say({ formats: [null, 5, { height: 'x' }, { width: 1280, height: 720, fps: X, vcodec: 'avc1', acodec: 'none', filesize: 5e6 }, { width: 640, height: 360, fps: 30, vcodec: 'avc1', acodec: 'none', filesize: 1e6 }, { vcodec: 'none', acodec: 'mp4a', filesize: 1e5 }] });
} else { console.log('[download] Destination: video.mp4'); fs.writeFileSync('video.mp4', 'x'.repeat(5000)); }
