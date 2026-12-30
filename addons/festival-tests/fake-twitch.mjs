// yt-dlp for the tests: two broadcasts of the Thursday, one of the Friday, and one of nothing.
import fs from 'node:fs';
const args = process.argv.slice(2);
if (args.includes('--version')) { console.log('2026.01.01'); process.exit(0); }
const pic = (iso) => `https://static-cdn.jtvnw.net/cf_vods/x/a_luminosityevents_123_${Date.parse(iso) / 1000}//thumb/thumb0-320x180.jpg`;
const say = (o) => console.log(JSON.stringify(o));
if (args.at(-1).includes('youtube.com/results')) {
  const y = (id, title, duration, live_status = 'not_live') => say({ id, title, duration, live_status, url: `https://www.youtube.com/watch?v=${id}` });
  y('newset00001', 'Massimiliano Pagliara LIVE @ EDC Las Vegas 2026 | cosmicMEADOW [FULL SET]', 3600);
  y('newset00001', 'Massimiliano Pagliara LIVE @ EDC Las Vegas 2026 | cosmicMEADOW [FULL SET]', 3600);
  y('newset00002', 'Mossy Newcomer EDC Las Vegas 2025 full set', 3600);
  y('newset00008', 'Mossy Newcomer LIVE @ EDC Las Vegas 2026 FULL SET', 3600); // never played there
  y('newset00003', 'EDC Las Vegas 2026 aftermovie', 1800);
  y('newset00004', 'Tiny Clip @ EDC Las Vegas 2026', 60);
  y('newset00005', 'Live Fox @ EDC Las Vegas 2026', 3600, 'is_live');
  y('newset00006', 'Tiësto @ EDC Las Vegas 2026 full set', 3600);
  y('newset00007', 'Orla Vale <img src=x onerror=alert(1)> @ EDC Mexico 2026 full set', 3600);
} else if (args.at(-1).includes('youtube.com/watch') && args.includes('--print')) {
  say({ live_status: 'not_live', title: 'A set', _type: 'video', duration: 3600 });
  say({ formats: [720, 2160].map((h) => ({ format_id: `v${h}`, width: h * 16 / 9, height: h, fps: 60, vcodec: 'avc1', acodec: 'none', ext: 'mp4', protocol: 'https', filesize: h * 1e6 })).concat({ format_id: 'a', vcodec: 'none', acodec: 'mp4a', ext: 'm4a', protocol: 'https', filesize: 5e7 }) });
} else if (args.at(-1).includes('/luminosityevents/videos')) {
  say({ id: 'v4', title: 'Friday <b>night</b>', duration: 39600, url: 'https://www.twitch.tv/videos/4', thumbnail: pic('2026-06-26T12:00+02:00') });
  say({ id: 'v3', title: 'Thursday part 2', duration: 14400, url: 'https://www.twitch.tv/videos/3', thumbnail: pic('2026-06-25T19:00+02:00') });
  say({ id: 'v2', title: 'Thursday part 1', duration: 24300, url: 'https://www.twitch.tv/videos/2', thumbnail: pic('2026-06-25T12:00+02:00') });
  say({ id: 'v1', title: 'New one', duration: 60, url: 'https://www.twitch.tv/videos/1', thumbnail: 'https://vod-secure.twitch.tv/_404/404_processing_320x180.png' });
} else if (args.includes('--print')) { say({ live_status: 'not_live', title: 'Thursday part 2', _type: 'video', duration: 14400, timestamp: 1782406800 }); say({ formats: [] }); } else { console.log('[download] Destination: video.mp4'); fs.writeFileSync('video.mp4', 'x'.repeat(5000)); }
