// How long the videos in Files are and how big their picture is: asked once per file, and kept.
import fs from 'node:fs';
import path from 'node:path';
import { CACHE_DIR } from './config.js';
import { probe } from './media.js';
import { saveJson } from './save.js';

const FILE = path.join(CACHE_DIR, 'about.json');
const MOST = 2000; // files to remember
let known = null; // Map: key → { duration, width, height }
let last = Promise.resolve(); // one at a time: they may all be on one hard disk
const busy = new Map();

function load() {
  if (known) return known;
  try { known = new Map(Object.entries(JSON.parse(fs.readFileSync(FILE, 'utf8')))); } catch { known = new Map(); }
  return known;
}

/** { duration, width, height }, or null for a file nobody can read. */
export function aboutVideo(ffprobe, file) {
  const st = fs.statSync(file);
  const key = `${path.basename(file)}|${st.size}|${Math.round(st.mtimeMs)}|2`; // 2: since the lengths of fragmented recordings are right
  if (load().has(key)) return Promise.resolve(known.get(key));
  if (!busy.has(key)) {
    const mine = last.then(() => probe(ffprobe, file)).then(({ duration, video }) => {
      const about = { duration, width: video?.width || 0, height: video?.height || 0 };
      known.set(key, about);
      while (known.size > MOST) known.delete(known.keys().next().value);
      try { saveJson(FILE, Object.fromEntries(known)); } catch { /* then it's asked again the next time */ }
      return about;
    }).catch(() => null).finally(() => busy.delete(key));
    busy.set(key, mine);
    last = mine;
  }
  return busy.get(key);
}
