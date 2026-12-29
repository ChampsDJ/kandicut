// A picture out of each video, for Files and Cut Sets: from a random moment, made once and kept. And one of a stream that's
// being recorded, every now and then.
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { CACHE_DIR } from './config.js';
import { endOf, isFmp4 } from './fmp4.js';
import { ONLY_VIDEO, probe } from './media.js';
import { whileReading } from './readers.js';

const DIR = path.join(CACHE_DIR, 'stills');
const WIDTH = 480;
const PLAIN = 4500; // bytes: a .jpg this small has next to nothing on it, like a black screen

const nameOf = (file, st) => `${path.basename(file)}-${st.size}-${Math.round(st.mtimeMs)}`.replace(/[^\w.-]/g, '_').slice(-180);

function shoot(ffmpeg, file, at, out, own) {
  return new Promise((resolve) => {
    // Only a keyframe, so it's quick anywhere in a long video.
    own(execFile(ffmpeg, ['-v', 'error', '-y', '-skip_frame', 'nokey', '-ss', at.toFixed(2), ...ONLY_VIDEO, '-i', file, '-map', '0:v:0', '-frames:v', '1', '-vf', `scale=${WIDTH}:-2`, '-threads', '1', '-q:v', '4', '-f', 'mjpeg', out],
      { windowsHide: true, timeout: 30000 }, () => resolve(fs.existsSync(out) ? fs.statSync(out).size : 0)));
  });
}

async function make({ ffmpeg, ffprobe }, file, target, own) {
  const { duration, video } = await probe(ffprobe, file, own);
  if (!video) return null;
  fs.mkdirSync(DIR, { recursive: true });
  const temp = `${target}.tmp`;
  let best = 0;
  try {
    // Not from the very start or end, and another moment if that one shows nothing.
    for (let i = 0; i < 3 && best < PLAIN; i++) {
      const size = await shoot(ffmpeg, file, duration * (0.1 + 0.8 * Math.random()), temp, own);
      if (size > best) { best = size; fs.renameSync(temp, target); }
    }
  } finally { fs.rmSync(temp, { force: true }); }
  return best ? target : null;
}

const busy = new Map(); // target → a promise
const AT_ONCE = 2; // they may all be on one hard disk
const queue = [];
let making = 0;
/** Wait for your turn. The newest question goes first: that's what's on the screen now. */
function inTurn(fn, later) {
  return new Promise((resolve) => {
    queue[later ? 'unshift' : 'push'](() => { making++; fn().then(resolve, () => resolve(null)).finally(() => { making--; queue.pop()?.(); }); });
    if (making < AT_ONCE) queue.pop()();
  });
}

/** The picture of a video as a file, or null if it has none. `later`: nobody is waiting for it. */
export function stillOf(tools, file, { later = false } = {}) {
  const target = path.join(DIR, `${nameOf(file, fs.statSync(file))}.jpg`);
  if (fs.existsSync(target)) return Promise.resolve(target);
  if (!busy.has(target)) {
    busy.set(target, inTurn(() => whileReading(file, (own) => make(tools, file, target, own)), later).finally(() => busy.delete(target)));
  }
  return busy.get(target);
}

// ---- of a recording that's still going ----

const LATEST = 8e6; // bytes: a few seconds of a stream, so there's a keyframe in it
const PACKET = 188; // a .ts file is a row of these
const live = new Map(); // capture → { at, image, making, failed: how often in a row, next: not before }

/** What the end of a growing recording shows, as a .jpg in memory. */
function shootEnd(ffmpeg, file) {
  const size = fs.statSync(file).size;
  if (!size) return Promise.resolve(null);
  const mp4 = isFmp4(file) ? endOf(file, LATEST) : false;
  if (mp4 === null) return Promise.resolve(null);
  const from = Math.max(0, Math.floor((size - LATEST) / PACKET) * PACKET);
  return new Promise((resolve) => {
    const proc = spawn(ffmpeg, ['-v', 'error', '-skip_frame', 'nokey', '-f', mp4 ? 'mp4' : 'mpegts', '-i', 'pipe:0', '-map', '0:v:0', '-frames:v', '1', '-vf', "scale='min(1600,iw)':-2", '-threads', '1', '-q:v', '3', '-f', 'mjpeg', 'pipe:1'],
      { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'], timeout: 20000 });
    const parts = [];
    proc.stdout.on('data', (c) => parts.push(c));
    proc.on('error', () => resolve(null));
    proc.on('close', () => resolve(parts.length ? Buffer.concat(parts) : null));
    proc.stdin.on('error', () => {}); // it has its picture before it read everything
    if (mp4) return void proc.stdin.end(mp4);
    const read = fs.createReadStream(file, { start: from, end: size - 1 });
    read.on('error', () => proc.stdin.end());
    read.pipe(proc.stdin);
  });
}

/**
 * The latest picture of a capture, or null. A new one is made at most every `every` seconds, whoever asks: one keyframe
 * takes a moment of the processor, and the file is only read. A stream without a picture, like one with only sound, is asked less and less often.
 */
export async function liveStill(ffmpeg, { id, path: file }, every = Number(process.env.KANDI_STILL_SECONDS) || 45) {
  const had = live.get(id) || { at: 0, image: null, failed: 0, next: 0 };
  live.set(id, had);
  if (had.making) return had.making;
  if (had.image && Date.now() - had.at < every * 1000) return had.image;
  if (Date.now() < had.next) return had.image;
  had.making = shootEnd(ffmpeg, file).catch(() => null).then((image) => {
    had.making = null;
    if (image) Object.assign(had, { at: Date.now(), image, failed: 0, next: 0 });
    else had.next = Date.now() + Math.min(every, 2 ** had.failed++) * 1000;
    return had.image;
  });
  return had.making;
}

/** Only these captures are still on the screen. */
export const keepStills = (ids) => { for (const id of live.keys()) if (!ids.includes(id)) live.delete(id); };
