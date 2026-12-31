// Past sets, the server's side: the list, the pictures (fetched once, kept in the settings folder), and looking for new ones.
// Copied into the add-ons by sync.mjs. Change it in addons/shared.
import fs from 'node:fs';
import path from 'node:path';
import { artistKey, played, readTitle, whichOf, withoutDoubles } from './public/titles.js';
import { RULES } from './public/rules.js';

export function pastRoutes({ listStreams, dataDir, HttpError, SENT, readJson, saveJson, sendFile }, { id, dir, brand }) {
  const own = JSON.parse(fs.readFileSync(path.join(dir, 'public', 'sets.json'), 'utf8'));
  const editions = JSON.parse(fs.readFileSync(path.join(dir, 'public', 'editions.json'), 'utf8'));
  const lineups = JSON.parse(fs.readFileSync(path.join(dir, 'lineups.json'), 'utf8')); // who really played, from make-lineups.mjs
  const extraFile = path.join(dataDir, `past-${id}.json`);
  const pictures = path.join(dataDir, 'cache', 'pictures');
  const getting = new Map();
  const extra = () => { try { const x = JSON.parse(fs.readFileSync(extraFile, 'utf8')); return x && typeof x === 'object' ? x : {}; } catch { return {}; } };
  const found = (x, e, y) => (Array.isArray(x[e]?.[y]) ? x[e][y].filter((s) => /^[\w-]{11}$/.test(s?.id) && typeof s.artist === 'string') : []);
  /** The add-on's own list stays as it is: what's twice in there is there on purpose. */
  const both = (e, y) => {
    const mine = own[e]?.[y] || [];
    const ids = new Set(mine.map((s) => s.id)), artists = new Set(mine.map((s) => artistKey(s.artist)));
    return [...mine, ...withoutDoubles(found(extra(), e, y)).filter((s) => !ids.has(s.id) && !artists.has(artistKey(s.artist)))];
  };

  /** A video's picture. The big one doesn't always exist. */
  async function picture(video, big) {
    const file = path.join(pictures, `${video}${big ? '-big' : ''}.jpg`);
    if (fs.existsSync(file)) return file;
    const site = process.env.KANDI_PICTURES || 'https://i.ytimg.com';
    for (const name of big ? ['maxresdefault', 'hqdefault'] : ['hqdefault']) {
      const res = await fetch(`${site}/vi/${video}/${name}.jpg`, { signal: AbortSignal.timeout(10000) });
      if (!res.ok || !/^image\/jpeg/.test(res.headers.get('content-type') || '')) continue;
      const data = Buffer.from(await res.arrayBuffer());
      if (data.length > 3e6) continue;
      fs.mkdirSync(pictures, { recursive: true });
      fs.writeFileSync(`${file}.${process.pid}.tmp`, data);
      fs.renameSync(`${file}.${process.pid}.tmp`, file);
      return file;
    }
    return null;
  }

  return {
    'GET past': () => ({ editions, sets: Object.fromEntries(editions.map((e) => [e.id, Object.fromEntries(e.years.map((y) => [y.year, both(e.id, y.year)]))])) }),

    'GET picture': async (req, url, res) => {
      const video = url.searchParams.get('id') || '';
      if (!/^[\w-]{11}$/.test(video)) throw new HttpError(400, "That's no video");
      const big = url.searchParams.has('big');
      const key = `${video}${big}`;
      if (!getting.has(key)) getting.set(key, picture(video, big).catch(() => null).finally(() => getting.delete(key)));
      sendFile(req, res, (await getting.get(key)) || path.join(pictures, 'none'));
      return SENT;
    },

    /** Asks YouTube what it has of one edition and year. The titles are read with the same rules as the list that's in the add-on. */
    'POST look': async (req) => {
      const body = await readJson(req);
      const e = editions.find((x) => x.id === body.edition);
      const y = e?.years.find((x) => x.year === body.year);
      if (!y) throw new HttpError(400, 'Which year?');
      const year = Number.parseInt(y.year, 10);
      const name = e.id === 'tomorrowworld' ? 'TomorrowWorld' : e.id === 'edsea' ? 'EDSea' : `${brand} ${e.name}`.trim();
      let list = [];
      let failed = null;
      for (const words of ['full set', 'live set']) {
        try { list.push(...await listStreams(`https://www.youtube.com/results?search_query=${encodeURIComponent(`${name} ${year} ${words}`)}`, 60)); } catch (err) { failed = err; }
      }
      if (!list.length && failed) throw new HttpError(502, failed.message);
      const had = both(e.id, y.year);
      const ids = new Set(had.map((s) => s.id));
      const artists = new Set(had.map((s) => artistKey(s.artist)));
      const fresh = [];
      for (const v of list) {
        const video = /[?&]v=([\w-]{11})(?:&|$)/.exec(v.url)?.[1];
        if (!video || ids.has(video) || v.status !== 'over' || !(v.seconds >= 1100 && v.seconds <= 21600)) continue;
        const t = readTitle(v.title, RULES, { channel: v.channel, lineups: RULES.bands && lineups[e.id] });
        const twice = e.years.filter((x) => Number.parseInt(x.year, 10) === year);
        if (!t || t.edition !== e.id || t.year !== year || whichOf(twice, v.title) !== y) continue;
        if (!played(lineups[e.id]?.[y.year], t.artist)) continue;
        const key = artistKey(t.artist);
        if (artists.has(key)) continue;
        ids.add(video); artists.add(key);
        fresh.push({ id: video, artist: t.artist, seconds: Math.round(v.seconds), ...(t.stage && { stage: t.stage }), ...(t.weekend && { weekend: t.weekend }) });
      }
      if (fresh.length) {
        const all = extra(); // read again: it may have changed while YouTube was asked
        all[e.id] = { ...all[e.id], [y.year]: [...found(all, e.id, y.year).filter((s) => !fresh.some((f) => f.id === s.id)), ...fresh] };
        saveJson(extraFile, all);
      }
      return { found: fresh.length, sets: both(e.id, y.year) };
    },
  };
}
