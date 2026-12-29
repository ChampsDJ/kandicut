// How long the videos in Files are and how big their picture is: asked once per file, and kept.
import fs from 'node:fs';
import path from 'node:path';
import { CACHE_DIR } from './config.js';
import { isFmp4, partName } from './fmp4.js';
import { probe } from './media.js';
import { whileReading } from './readers.js';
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

/**
 * Where the stream came back after a drop its clock starts over, and ffprobe only looks at the first and the last time in the file.
 * So the parts are measured one by one. null if that doesn't work.
 */
async function lengthOf(ffprobe, file, size, splits, own) {
  const edges = [0, ...splits, size];
  let total = 0;
  for (let i = 1; i < edges.length; i++) {
    if (edges[i] <= edges[i - 1]) return null;
    const part = await probe(ffprobe, partName(file, { start: edges[i - 1], end: edges[i] }), own).catch(() => null);
    if (!part?.duration) return null;
    total += part.duration;
  }
  return total;
}

/** { duration, width, height }, or null for a file nobody can read. `drops`: at which bytes of a .ts the stream was away. */
export function aboutVideo(ffprobe, file, drops = []) {
  const st = fs.statSync(file);
  const splits = drops.every((b) => b > 0 && b < st.size) ? drops : [];
  const key = `${path.basename(file)}|${st.size}|${Math.round(st.mtimeMs)}|2${splits.length ? `|${splits.join()}` : ''}`; // 2: since the lengths of fragmented recordings are right
  if (load().has(key)) return Promise.resolve(known.get(key));
  if (!busy.has(key)) {
    const mine = last.then(() => whileReading(file, async (own) => {
      const { duration, video } = await probe(ffprobe, file, own);
      const whole = splits.length && !isFmp4(file) ? await lengthOf(ffprobe, file, st.size, splits, own) : null;
      const about = { duration: whole ?? duration, width: video?.width || 0, height: video?.height || 0 };
      known.set(key, about);
      while (known.size > MOST) known.delete(known.keys().next().value);
      try { saveJson(FILE, Object.fromEntries(known)); } catch { /* then it's asked again the next time */ }
      return about;
    })).catch(() => null).finally(() => busy.delete(key));
    busy.set(key, mine);
    last = mine;
  }
  return busy.get(key);
}
