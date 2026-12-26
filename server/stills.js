// A picture out of each video, for Files and Cut Sets: from a random moment, made once and kept.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { CACHE_DIR } from './config.js';
import { ONLY_VIDEO, probe } from './media.js';

const DIR = path.join(CACHE_DIR, 'stills');
const WIDTH = 480;
const PLAIN = 4500; // bytes: a .jpg this small has next to nothing on it, like a black screen

const nameOf = (file, st) => `${path.basename(file)}-${st.size}-${Math.round(st.mtimeMs)}`.replace(/[^\w.-]/g, '_').slice(-180);

function shoot(ffmpeg, file, at, out) {
  return new Promise((resolve) => {
    // Only a keyframe, so it's quick anywhere in a long video.
    execFile(ffmpeg, ['-v', 'error', '-y', '-skip_frame', 'nokey', '-ss', at.toFixed(2), ...ONLY_VIDEO, '-i', file, '-map', '0:v:0', '-frames:v', '1', '-vf', `scale=${WIDTH}:-2`, '-threads', '1', '-q:v', '4', '-f', 'mjpeg', out],
      { windowsHide: true, timeout: 30000 }, () => resolve(fs.existsSync(out) ? fs.statSync(out).size : 0));
  });
}

async function make({ ffmpeg, ffprobe }, file, target) {
  const { duration, video } = await probe(ffprobe, file);
  if (!video) return null;
  fs.mkdirSync(DIR, { recursive: true });
  const temp = `${target}.tmp`;
  let best = 0;
  try {
    // Not from the very start or end, and another moment if that one shows nothing.
    for (let i = 0; i < 3 && best < PLAIN; i++) {
      const size = await shoot(ffmpeg, file, duration * (0.1 + 0.8 * Math.random()), temp);
      if (size > best) { best = size; fs.renameSync(temp, target); }
    }
  } finally { fs.rmSync(temp, { force: true }); }
  return best ? target : null;
}

const busy = new Map(); // target → a promise
let last = Promise.resolve(); // one at a time: they may all be on one hard disk

/** The picture of a video as a file, or null if it has none. */
export function stillOf(tools, file) {
  const target = path.join(DIR, `${nameOf(file, fs.statSync(file))}.jpg`);
  if (fs.existsSync(target)) return Promise.resolve(target);
  if (!busy.has(target)) {
    const mine = last.then(() => make(tools, file, target)).catch(() => null).finally(() => busy.delete(target));
    busy.set(target, mine);
    last = mine;
  }
  return busy.get(target);
}
