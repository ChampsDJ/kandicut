// A YouTube live stream from its beginning (yt-dlp --live-from-start). yt-dlp can't put that in one file while it runs: it
// writes the picture and the sound in files of their own. They stay in a hidden folder next to the recording until they're one .ts.
import fs from 'node:fs';
import path from 'node:path';
import { ONLY_VIDEO } from './media.js';
import { saveJson } from './save.js';

const PREFIX = '.kandicut-live-';
const ABOUT = 'about.json';
const PART = /^live(\.f[\w-]+)?\.(mp4|m4a|mkv|webm)(\.part)?$/i;
const QUIET = 120000; // ms without a change: nobody is recording into it any more
const DAY = 86400000;

/** A folder for one recording. `about` is what it takes to finish it later: { fileName, stage, event, convert }. */
export function makeWork(dir, about) {
  const work = fs.mkdtempSync(path.join(dir, PREFIX));
  saveJson(path.join(work, ABOUT), about);
  return work;
}

/** What yt-dlp has written so far, the largest first: [{ file, size }]. If it had the time to make one video of it, only that. */
export function partsOf(work) {
  let names = [];
  try { names = fs.readdirSync(work); } catch { return []; }
  const parts = names.flatMap((name) => {
    if (!PART.test(name)) return [];
    try { const { size } = fs.statSync(path.join(work, name)); return size > 0 ? [{ name, file: path.join(work, name), size }] : []; } catch { return []; }
  }).sort((a, b) => b.size - a.size);
  const whole = parts.find((p) => /^live\.\w+$/.test(p.name));
  return whole ? [whole] : parts;
}
export const sizeOfWork = (work) => partsOf(work).reduce((n, p) => n + p.size, 0);

/** Picture and sound into one .ts, copied as they are. */
export function joinArgs(parts, output) {
  return ['-hide_banner', '-y', ...parts.flatMap((p) => [...ONLY_VIDEO, '-i', p.file]), ...parts.flatMap((_, i) => ['-map', `${i}:v?`, '-map', `${i}:a?`]), '-c', 'copy', '-progress', 'pipe:1', '-nostats', '-f', 'mpegts', output];
}

/** Recordings that were never finished, because the app or the computer stopped: [{ work, about }]. Empty old folders are removed. */
export function unfinished(dirs, now = Date.now()) {
  return [...new Set(dirs)].flatMap((dir) => {
    let names = [];
    try { names = fs.readdirSync(dir).filter((n) => n.startsWith(PREFIX)); } catch { return []; }
    return names.flatMap((name) => {
      const work = path.join(dir, name);
      try {
        const last = Math.max(...[work, ...fs.readdirSync(work).map((n) => path.join(work, n))].map((f) => fs.statSync(f).mtimeMs));
        const parts = partsOf(work);
        if (!parts.length && now - last > DAY) fs.rmSync(work, { recursive: true, force: true });
        if (!parts.length || now - last < QUIET) return [];
        const about = JSON.parse(fs.readFileSync(path.join(work, ABOUT), 'utf8'));
        return typeof about?.fileName === 'string' ? [{ work, about }] : [];
      } catch { return []; }
    });
  });
}
