// Past sets, the server's side: the list, the pictures (in the add-on; only a new set's is fetched, once), and looking for new ones.
// Copied into the add-ons by sync.mjs. Change it in addons/shared.
import fs from 'node:fs';
import path from 'node:path';
import { artistKey, partsOf, played, readTitle, whichOf, withoutDoubles } from './public/titles.js';
import { RULES } from './public/rules.js';

const HOUR = 3600000;

export function pastRoutes({ listStreams, dataDir, HttpError, SENT, readJson, saveJson, sendFile }, { id, dir, brand }) {
  const own = JSON.parse(fs.readFileSync(path.join(dir, 'public', 'sets.json'), 'utf8'));
  const editions = JSON.parse(fs.readFileSync(path.join(dir, 'public', 'editions.json'), 'utf8'));
  const lineups = JSON.parse(fs.readFileSync(path.join(dir, 'lineups.json'), 'utf8')); // who really played, from make-lineups.mjs
  const listed = new Set(Object.values(own).flatMap((years) => Object.values(years).flat()).map((s) => s.id));
  const extraFile = path.join(dataDir, `past-${id}.json`);
  const pictures = path.join(dataDir, 'cache', 'pictures');
  const getting = new Map();
  const looked = new Map(), looking = new Map(); // edition and year → when YouTube was asked, and the answer on its way
  const extra = () => { try { const x = JSON.parse(fs.readFileSync(extraFile, 'utf8')); return x && typeof x === 'object' ? x : {}; } catch { return {}; } };
  const words = (v, most) => (typeof v === 'string' ? v.slice(0, most) : '');
  /** What was found later, from a file that somebody may have changed: only what the page can show. */
  const found = (x, e, y) => (Array.isArray(x[e]?.[y]) ? x[e][y] : []).filter((s) => /^[\w-]{11}$/.test(s?.id) && words(s.artist, 1).trim() && s.seconds >= 60 && s.seconds < 86400)
    .map((s) => ({ id: String(s.id), artist: words(s.artist, 100), seconds: Math.round(s.seconds), ...(words(s.stage, 60) && { stage: words(s.stage, 60) }), ...([1, 2, 3].includes(s.weekend) && { weekend: s.weekend }) }));
  const foundLater = (video) => { const x = extra(); return editions.some((e) => e.years.some((y) => found(x, e.id, y.year).some((s) => s.id === video))); };
  const known = new Map(Object.values(own).flatMap((years) => Object.values(years).flat()).filter((s) => partsOf(s.artist).length === 1).map((s) => [artistKey(s.artist), s.artist])); // for a set on somebody's own channel
  /** The add-on's own list stays as it is: what's twice in there is there on purpose. */
  const both = (e, y) => {
    const mine = own[e]?.[y] || [];
    const ids = new Set(mine.map((s) => s.id)), artists = new Set(mine.map((s) => artistKey(s.artist)));
    return [...mine, ...withoutDoubles(found(extra(), e, y)).filter((s) => !ids.has(s.id) && !artists.has(artistKey(s.artist)))];
  };

  // The add-on's own pictures, from make-pictures.mjs: { id: [file, start, length] }. Read when the first one is needed.
  let stored = null;
  function readStored() {
    stored = new Map();
    const at = path.join(dir, 'pictures');
    let names = [];
    try { names = fs.readdirSync(at).filter((n) => n.endsWith('.bin')); } catch { /* none */ }
    for (const name of names) {
      const file = path.join(at, name);
      let fd;
      try {
        fd = fs.openSync(file, 'r');
        const size = Buffer.alloc(4);
        fs.readSync(fd, size, 0, 4, 0);
        const head = Buffer.alloc(Math.min(size.readUInt32LE(), 1e6));
        fs.readSync(fd, head, 0, head.length, 4);
        for (const [key, [start, length]] of Object.entries(JSON.parse(head))) if (start >= 0 && length > 0 && length < 3e6) stored.set(key, [file, 4 + head.length + start, length]);
      } catch { /* a damaged pack: those cards have no picture */ } finally { if (fd !== undefined) fs.closeSync(fd); }
    }
  }
  /** Without a large one there's still the small one. */
  async function ownPicture(video, big) {
    if (!stored) readStored();
    const at = (big && stored.get(`${video}-big`)) || stored.get(video);
    if (!at) return null;
    const file = await fs.promises.open(at[0], 'r');
    try {
      const data = Buffer.alloc(at[2]);
      return (await file.read(data, 0, at[2], at[1])).bytesRead === at[2] ? data : null;
    } finally { await file.close(); }
  }

  /** The picture of a set that was found later. */
  async function picture(video, big) {
    const file = path.join(pictures, `${video}${big ? '-big' : '-wide'}.jpg`);
    if (fs.existsSync(file)) return file;
    const site = process.env.KANDI_PICTURES || 'https://i.ytimg.com';
    for (const name of big ? ['maxresdefault', 'mqdefault'] : ['mqdefault']) {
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
      const mine = await ownPicture(video, big).catch(() => null);
      if (mine) {
        res.writeHead(200, { 'Content-Type': 'image/avif', 'Content-Length': mine.length, 'Cache-Control': 'max-age=3600' }).end(mine);
        return SENT;
      }
      const key = `${video}${big}`;
      if (!getting.has(key)) getting.set(key, (listed.has(video) || !foundLater(video) ? Promise.resolve(null) : picture(video, big)).catch(() => null).finally(() => getting.delete(key)));
      sendFile(req, res, (await getting.get(key)) || path.join(pictures, 'none'));
      return SENT;
    },

    /** Asks YouTube what it has of one edition and year. The titles are read with the same rules as the list that's in the add-on. */
    'POST look': async (req) => {
      const body = await readJson(req);
      const e = editions.find((x) => x.id === body.edition);
      const y = e?.years.find((x) => x.year === body.year);
      if (!y) throw new HttpError(400, 'Which year?');
      // YouTube hasn't got anything new an hour later, and two clicks are one question.
      const key = `${e.id} ${y.year}`;
      const at = looked.get(key);
      if (at && Date.now() - at < HOUR) return { found: 0, sets: both(e.id, y.year) };
      if (!looking.has(key)) looking.set(key, search(e, y).then((n) => { looked.set(key, Date.now()); return n; }).finally(() => looking.delete(key)));
      return { found: await looking.get(key), sets: both(e.id, y.year) };
    },
  };

  async function search(e, y) {
    const year = Number.parseInt(y.year, 10);
    const name = e.id === 'tomorrowworld' ? 'TomorrowWorld' : e.id === 'edsea' ? 'EDSea' : `${brand} ${e.name}`.trim();
    const list = [];
    let failed = null;
    for (const words of ['full set', 'live set']) {
      try { list.push(...await listStreams(`https://www.youtube.com/results?search_query=${encodeURIComponent(`${name} ${year} ${words}`)}`, 60)); } catch (err) { failed = err; if (err.rest) break; }
    }
    if (!list.length && failed) throw new HttpError(502, failed.message);
    const had = both(e.id, y.year);
    const ids = new Set(had.map((s) => s.id));
    const artists = new Set(had.map((s) => artistKey(s.artist)));
    const fresh = [];
    for (const v of list) {
      const video = /[?&]v=([\w-]{11})(?:&|$)/.exec(v.url)?.[1];
      if (!video || ids.has(video) || v.status !== 'over' || !(v.seconds >= 1100 && v.seconds <= 21600)) continue;
      const t = readTitle(v.title, RULES, { channel: v.channel, known, lineups: RULES.bands && lineups[e.id] });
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
    return fresh.length;
  }
}
