// Real YouTube, by hand: node addons/festival-tests/real.mjs <yt-dlp> <empty folder>
import fs from 'node:fs';
import path from 'node:path';
import { FFMPEG, FFPROBE, sleep, startServer } from '../../test/helpers/harness.js';
import { addonFiles } from './look.mjs';
const [ytdlpPath, dir] = process.argv.slice(2);
const srv = await startServer({ config: { outputDir: dir, setsDir: dir, preset: 'Any Show', presets: [], ytdlpPath, ffmpegPath: FFMPEG, ffprobePath: FFPROBE }, files: addonFiles(['edc-las-vegas', 'tomorrowland']), desktop: () => null });
try {
  const looks = [['edc-las-vegas', 'EDC Las Vegas', 'las-vegas', '2026'], ['edc-las-vegas', 'EDC Las Vegas', 'mexico', '2026'], ['tomorrowland', 'Tomorrowland', 'belgium', '2026']];
  let video;
  for (const [id, preset, edition, year] of looks) {
    await srv.api('POST', '/api/preset', { action: 'use', name: preset });
    const t = Date.now();
    const r = await srv.api('POST', `/api/addons/${id}/look`, { edition, year });
    console.log(edition, year, r.status, `${Date.now() - t} ms`, 'found', r.json.found, r.json.error || '');
    const saved = path.join(srv.dataDir, `past-${id}.json`);
    if (fs.existsSync(saved)) console.log(JSON.stringify(JSON.parse(fs.readFileSync(saved, 'utf8'))[edition]?.[year]?.map((s) => [s.artist, s.stage, s.seconds])));
  }
  const past = (await srv.api('GET', '/api/addons/tomorrowland/past')).json;
  const videos = past.sets.belgium['2026'].slice(0, 2).map((s) => ({ url: `https://www.youtube.com/watch?v=${s.id}`, name: `${s.artist} - Tomorrowland 2026`, title: s.artist, seconds: s.seconds }));
  const sizes = await srv.api('POST', '/api/downloads/sizes', { videos });
  console.log(JSON.stringify(sizes.json));
  const small = sizes.json.sizes?.at(-1);
  if (small) {
    const total = videos.reduce((n, v) => n + v.seconds, 0);
    console.log(JSON.stringify((await srv.api('POST', '/api/downloads', { videos, size: small.size, fps: small.fps, rate: small.bytes / total })).json));
    for (let i = 0; i < 6; i++) { await sleep(2500); console.log((await srv.state()).jobs.map((j) => `${j.name || j.file}: ${j.status} ${j.quality} ${j.bytes}/${j.total} ${Math.round(j.progress * 100)}% ${j.note}`).join(' | ')); }
    await srv.api('POST', '/api/jobs/cancel-all', {});
    await sleep(1500);
    console.log((await srv.state()).jobs.map((j) => j.status).join(), 'left behind:', fs.readdirSync(dir).join() || 'nothing');
  }
} finally { await srv.stop(); }
