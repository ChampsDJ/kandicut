import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { CACHE_DIR } from './config.js';
import { formatTime } from '../public/js/time.js';
import { saveJson } from './save.js';
import { pipeline } from 'node:stream';
import { samePath } from './platform.js';

// Only real videos are opened. ffmpeg also reads playlists and lists of files, whatever their name ends in, and
// those can pull any other file on this computer into a recording.
export const ONLY_VIDEO = ['-format_whitelist', 'mpegts,mov,matroska,flv,ogg,aac,mp3,avi,asf,mpeg'];

/** "60000/1001" as a number. */
function rate(text) {
  const [a, b] = String(text).split('/').map(Number);
  return a > 0 && b > 0 ? a / b : 0;
}

/** `own` gets the program that reads the file (readers.js). */
export function probe(ffprobe, file, own = () => {}) {
  return new Promise((resolve, reject) => {
    own(execFile(
      ffprobe,
      ['-v', 'error', ...ONLY_VIDEO, '-show_entries', 'format=duration,start_time,format_name:stream=codec_type,codec_name,width,height,avg_frame_rate,pix_fmt', '-of', 'json', file],
      { windowsHide: true, timeout: 120000, maxBuffer: 1 << 20 },
      (err, stdout, stderr) => {
        if (err) {
          // "[mov @ 0000] moov atom not found" and the path say little to most people.
          let why = err.code === 'ENOENT' ? "ffprobe wasn't found" : String(stderr).split(/\r?\n/)[0].replace(/^\[[^\]]*\]\s*/, '').replace(file, 'the file').trim() || 'ffprobe gave no answer';
          if (/moov atom not found/.test(why)) why = 'part of it is missing, so it may not have been copied or saved completely';
          return reject(new Error(`Couldn't read ${path.basename(file)} as a video (${why}).`));
        }
        try {
          const info = JSON.parse(stdout);
          const video = info.streams?.find((s) => s.codec_type === 'video');
          const audio = info.streams?.find((s) => s.codec_type === 'audio');
          const start = Number(info.format?.start_time) || 0;
          const duration = Number(info.format?.duration) || 0;
          // A recorded stream in pieces of .mp4 has the clock of the whole broadcast in it: "3 hours" for its last 13 minutes.
          const late = /\.ts$/i.test(file) && /mov/.test(info.format?.format_name || '') && duration > start;
          resolve({
            duration: late ? duration - start : duration,
            start,
            container: info.format?.format_name || '',
            video: video ? { codec: video.codec_name, width: video.width, height: video.height, fps: rate(video.avg_frame_rate), pix: video.pix_fmt || '' } : null,
            audio: audio ? { codec: audio.codec_name } : null,
          });
        } catch (e) {
          reject(e);
        }
      },
    ));
  });
}

// ---- Loudness overview ------------------------------------------------------
// Decodes the audio once at a low sample rate and stores one RMS level (dBFS)
// per second, which show.js finds the show's start and end with, and a waveform
// for the timeline: WAVE_RATE times per second the highest and lowest peak and the
// RMS, a byte each, as base64. Analyses from before 4.0 have no waveform.

const ANALYSIS_RATE = 8000; // samples per second, mono
const ANALYSIS_VERSION = 2;
export const WAVE_RATE = 20; // a multiple of it is ANALYSIS_RATE

function cachePath(file, st, old = '') {
  const key = `${path.basename(file)}-${st.size}-${Math.round(st.mtimeMs)}${old}`.replace(/[^\w.-]/g, '_');
  return path.join(CACHE_DIR, `${key}.analysis-v${ANALYSIS_VERSION}.json`);
}

export function readLoudness(file) {
  const st = fs.statSync(file);
  for (const old of ['', '-3150', '-1000']) { // up to 3.1 the name ended in the pitch of a sound it listened for
    try {
      const { levels, wave, waveRate } = JSON.parse(fs.readFileSync(cachePath(file, st, old), 'utf8'));
      return { levels, ...(wave ? { wave, waveRate } : {}) };
    } catch { /* the next one */ }
  }
  return null;
}

export function loudnessJob(ffmpeg, file, duration) {
  const st = fs.statSync(file);
  const levels = [];
  const wave = [];
  let [high, low, part, n] = [0, 0, 0, 0];
  const step = ANALYSIS_RATE / WAVE_RATE;
  const byte = (v) => Math.min(255, Math.round(v * 255));
  const bar = () => { wave.push(byte(high), byte(-low), byte(Math.sqrt(part / n))); high = low = part = n = 0; };
  let sumSq = 0;
  let count = 0;
  let carry = null;
  return {
    type: 'loudness',
    label: `Analyze audio: ${path.basename(file)}`,
    file: path.basename(file),
    bin: ffmpeg,
    args: ['-hide_banner', '-v', 'error', ...ONLY_VIDEO, '-i', file, '-map', '0:a:0', '-vn', '-ac', '1', '-ar', String(ANALYSIS_RATE), '-f', 's16le', 'pipe:1'],
    duration,
    onStdout(chunk, job) {
      const buf = carry ? Buffer.concat([carry, chunk]) : chunk;
      const usable = buf.length - (buf.length % 2);
      carry = usable < buf.length ? buf.subarray(usable) : null;
      for (let i = 0; i < usable; i += 2) {
        const v = buf.readInt16LE(i) / 32768;
        sumSq += v * v;
        if (v > high) high = v; else if (v < low) low = v;
        part += v * v;
        if (++n === step) bar();
        if (++count === ANALYSIS_RATE) {
          levels.push(toDb(sumSq / count));
          sumSq = 0;
          count = 0;
        }
      }
      if (duration > 0) job.progress = Math.min(1, levels.length / duration);
    },
    onClose(job, code) {
      if (code !== 0 || job._canceled) return;
      if (count > 0) levels.push(toDb(sumSq / count));
      if (n > 0) bar();
      saveJson(cachePath(file, st), { rate: 1, levels, waveRate: WAVE_RATE, wave: Buffer.from(wave).toString('base64') });
    },
  };
}

function toDb(meanSq) {
  const db = 10 * Math.log10(meanSq || 1e-10);
  return Math.max(-90, Math.round(db * 10) / 10);
}

// ---- ffmpeg commands --------------------------------------------------------

/** `joined`: the input is a list of the parts of one recording (joinList in fmp4.js), written by the app itself. */
export function remuxArgs(input, output, overwrite, joined = false) {
  // -f mp4: the output is a .tmp name until it's finished. No faststart: that writes the whole file again at the end, which takes
  // minutes for a whole show, and the app plays it as well without.
  const from = joined ? ['-protocol_whitelist', 'file,subfile', '-format_whitelist', 'concat,mov', '-f', 'concat', '-safe', '0', '-i', input] : [...ONLY_VIDEO, '-i', input];
  return ['-hide_banner', overwrite ? '-y' : '-n', ...from, '-c', 'copy', '-progress', 'pipe:1', '-nostats', '-f', 'mp4', output];
}

/**
 * Where a stream dropped, its .ts can have half a piece of sound, and ffmpeg gives up on the whole file there when it copies.
 * The same command, but leaving out what's damaged. null if that wasn't why, or it was left out already.
 */
export function skipDamaged(args, log) {
  const at = args.findIndex((a, i) => a === '-i' && /\.ts$/i.test(args[i + 1] || ''));
  if (at < 0 || args.includes('+discardcorrupt') || !log.some((l) => /Error parsing ADTS|Error applying bitstream filters/.test(l))) return null;
  return [...args.slice(0, at), '-fflags', '+discardcorrupt', ...args.slice(at)];
}

/**
 * Cut one set. -ss/-to go before -i so ffmpeg seeks straight to the set
 * instead of decoding everything before it. Without `encode` the video and audio
 * are copied, so nothing is lost; the cut snaps to the keyframe at or before the
 * start (Twitch: one every 2 s). With it (exportArgs), the cut is exact.
 */
export function cutArgs({ input, output, start, end, overwrite, forDisplay = false, format = null, encode = null }) {
  const args = ['-hide_banner', overwrite ? '-y' : '-n', ...(encode?.before || []), '-ss', formatTime(start, true), '-to', formatTime(end, true), ...(forDisplay ? [] : ONLY_VIDEO), '-i', input, ...(encode?.inputs || []),
    ...(encode ? encode.args : ['-c', 'copy', '-avoid_negative_ts', 'make_zero', '-movflags', '+faststart'])];
  // From a .ts, ffmpeg would copy a bit of sound from before the picture too.
  if (/\.ts$/i.test(input) && /(^| )-c copy /.test(args.join(' '))) args.push('-copypriorss:a', '0');
  if (!forDisplay) args.push('-progress', 'pipe:1', '-nostats');
  if (format) args.push('-f', format); // needed when writing to a .tmp name
  args.push(output);
  return args;
}

// ---- Static/media file serving with Range support ----------------------------

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.mp4': 'video/mp4',
  '.ts': 'video/mp2t',
  '.json': 'application/json',
};

const open = new Set(); // { file, stream } being sent to the browser

/** Stream a file to the browser. A read error, or the browser hanging up, ends it and closes the file. */
function pipeFile(res, file, range) {
  const entry = { file, stream: fs.createReadStream(file, { ...range, highWaterMark: 1 << 20 }) };
  open.add(entry);
  pipeline(entry.stream, res, (err) => { open.delete(entry); if (err) res.destroy(); });
}

/**
 * Put a finished file in place of `to`. Windows refuses while anything has
 * the old one open, like the cutter playing it, so close our own copies of it
 * and keep trying for a while.
 */
export async function replaceFile(from, to, { tries = 40, waitMs = 250 } = {}) {
  for (let i = 1; ; i++) {
    for (const o of open) if (samePath(o.file, to)) o.stream.destroy();
    try { return fs.renameSync(from, to); } catch (err) {
      if (!['EPERM', 'EBUSY', 'EACCES'].includes(err.code)) throw err;
      if (i >= tries) throw new Error(process.platform === 'win32' ? 'another program has the old file open. Close it and try again' : err.message);
    }
    await new Promise((r) => setTimeout(r, waitMs));
  }
}

export function sendFile(req, res, file) {
  let st;
  try {
    st = fs.statSync(file);
    if (!st.isFile()) throw new Error('not a file');
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
    return;
  }
  const type = TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (range) {
    let start = range[1] === '' ? Math.max(0, st.size - Number(range[2])) : Number(range[1]);
    let end = range[1] !== '' && range[2] !== '' ? Number(range[2]) : st.size - 1;
    end = Math.min(end, st.size - 1);
    if (start > end || start < 0) {
      res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }).end();
      return;
    }
    res.writeHead(206, {
      'Content-Type': type,
      'Content-Length': end - start + 1,
      'Content-Range': `bytes ${start}-${end}/${st.size}`,
      'Accept-Ranges': 'bytes',
    });
    if (req.method === 'HEAD') return res.end();
    return pipeFile(res, file, { start, end });
  }
  res.writeHead(200, { 'Content-Type': type, 'Content-Length': st.size, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache' });
  if (req.method === 'HEAD') return res.end();
  pipeFile(res, file);
}
