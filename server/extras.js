// What's added to exported sets: details, a cover, the same loudness and fades. And short clips.
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { CACHE_DIR, DATA_DIR } from './config.js';
import { ONLY_VIDEO } from './media.js';
import { AAC, encodeArgs } from './encode.js';
import { canDo, cropOf, LOUDNESS, shapeOf } from '../public/js/extras.js';
import { AUDIO_EXTS, extOf } from '../public/js/formats.js';

const COVERS = path.join(DATA_DIR, 'covers');
export const coverPath = (name) => path.join(COVERS, name);

/** Keep a picture as the cover: a .jpg of a sensible size, that's still there when the original isn't. Resolves with its name. */
export function keepCover(ffmpeg, file) {
  fs.mkdirSync(COVERS, { recursive: true });
  const temp = path.join(COVERS, `${crypto.randomUUID()}.tmp`);
  const args = ['-hide_banner', '-v', 'error', '-y', '-format_whitelist', 'image2,jpeg_pipe,png_pipe,webp_pipe,gif,mov', '-i', file, '-frames:v', '1',
    '-vf', "scale='min(1400,iw)':'min(1400,ih)':force_original_aspect_ratio=decrease,format=yuvj420p", '-c:v', 'mjpeg', '-q:v', '3', '-f', 'mjpeg', temp];
  return new Promise((resolve, reject) => execFile(ffmpeg, args, { windowsHide: true, timeout: 60000 }, (err) => {
    try {
      if (err) throw new Error("ffmpeg couldn't read that picture. Try a .jpg or .png.");
      const name = `${crypto.createHash('sha256').update(fs.readFileSync(temp)).digest('hex').slice(0, 16)}.jpg`;
      fs.renameSync(temp, coverPath(name));
      resolve(name);
    } catch (e) {
      fs.rmSync(temp, { force: true });
      reject(e);
    }
  }));
}

/** Remove the covers that no preset uses anymore. */
export function tidyCovers(used) {
  let names = [];
  try { names = fs.readdirSync(COVERS); } catch { /* none yet */ }
  for (const name of names) if (!used.includes(name)) fs.rmSync(coverPath(name), { force: true });
}

// ---- before a set is cut ----------------------------------------------------------------

const seconds = (n) => Number(n).toFixed(3);

/** A recording that isn't converted yet. */
const isTs = (file) => /\.ts$/i.test(file);

/** Where the picture of a copied set really starts: the keyframe at or before the cut. In seconds from the start of the file. */
export async function keyframeBefore(run, ffprobe, input, at, offset = 0) {
  const t = at + offset;
  // In a .ts, reading starts anywhere, so it looks back a bit. Elsewhere it starts at a keyframe, in some files at an earlier one.
  let found = NaN;
  for (const back of isTs(input) ? [12, 60] : [0]) {
    const out = await run(ffprobe, ['-v', 'error', ...ONLY_VIDEO, '-select_streams', 'v:0', '-show_entries', 'packet=pts_time,flags', '-of', 'csv=p=0', '-read_intervals', `${seconds(Math.max(offset, t - back))}%${seconds(t + 0.05)}`, input]);
    const keys = out.split(/\r?\n/).map((l) => l.split(',')).filter(([, flags]) => /K/.test(flags || '')).map(([time]) => parseFloat(time)).filter((pts) => pts <= t + 0.001);
    found = Math.max(...keys) - offset;
    if (Number.isFinite(found)) break;
  }
  if (!Number.isFinite(found) || found > at + 0.001 || found < at - 60) return null;
  // Exactly on it: ffmpeg starts a copied picture at the next keyframe it meets there.
  if (isTs(input)) return Math.max(0, Math.floor(found * 1000) / 1000);
  // Just past it, or ffmpeg would seek to the one before. In an .mkv it looks a little further back.
  return Math.max(0, Math.ceil(found * 1000) / 1000 + (/\.mkv$/i.test(input) ? 0.15 : 0.001));
}

/** ffmpeg's own words about how loud something is: { loudness, peak } in LUFS and dBFS, or null for silence. */
export function readMeasure(text) {
  const end = text.slice(text.lastIndexOf('Summary:'));
  const loudness = parseFloat(/I:\s+(-?[\d.]+) LUFS/.exec(end)?.[1]);
  const peak = parseFloat(/Peak:\s+(-?[\d.]+) dBFS/.exec(end)?.[1]);
  return loudness > -60 ? { loudness, peak: Number.isFinite(peak) ? peak : 0 } : null;
}
export const measureArgs = (input, start, end) => ['-hide_banner', '-nostats', '-ss', seconds(start), '-to', seconds(end), ...ONLY_VIDEO, '-i', input,
  '-map', '0:a:0', '-vn', '-af', 'ebur128=peak=true:framelog=quiet', '-progress', 'pipe:1', '-f', 'null', '-'];

/** How much louder or quieter, in dB. Never so much that it's mostly noise. */
export const gainFor = (measured) => (measured ? Math.round(Math.min(20, Math.max(-30, LOUDNESS - measured.loudness)) * 10) / 10 : 0);

/** The filters that bring everything to the same loudness. `parts`: [{ end, gain, peak }] in the file that's made. */
export function levelFilters(parts) {
  if (parts.every((p) => Math.abs(p.gain) < 0.1)) return [];
  const linear = (db) => (10 ** (db / 20)).toFixed(4);
  const gain = parts.slice(0, -1).reduceRight((rest, p) => `if(lt(t,${seconds(p.end)}),${linear(p.gain)},${rest})`, linear(parts.at(-1).gain));
  const limit = parts.some((p) => p.peak + p.gain > -1.5) ? ['alimiter=limit=0.84:level=false:latency=true'] : []; // loud moments don't get cut off
  return [parts.length > 1 ? `volume=eval=frame:volume='${gain}'` : `volume=${parts[0].gain}dB`, ...limit];
}

const fades = (kind, x, length) => {
  // A very short set still has a middle.
  const [i, o] = [x.fadeIn, x.fadeOut].map((f) => Math.min(f, length / 3));
  return [i > 0 && `${kind}=t=in:st=0:d=${seconds(i)}`, o > 0 && `${kind}=t=out:st=${seconds(length - o)}:d=${seconds(o)}`].filter(Boolean);
};

/**
 * Everything for one export after the times: { before, inputs, args } for cutArgs.
 * opts: { exportAs, extras, info, gpu, length, sound: filters, tags: { title: … } }
 */
export function exportArgs({ exportAs, extras, info = {}, gpu = null, length, sound = [], tags = {}, first = [] }) {
  const can = canDo(exportAs);
  const ext = extOf(exportAs);
  if (can.sound && info.audio !== null) sound = [...sound, ...fades('afade', extras, length)]; else sound = [];
  const encode = exportAs.format === 'original' ? original(sound, info) : encodeArgs(exportAs, { info, seconds: length, gpu, sound, first, picture: can.picture ? fades('fade', extras, length) : [] });
  let args = encode.args;
  const inputs = [];
  if (extras.cover && can.cover && fs.existsSync(coverPath(extras.cover))) {
    const nth = AUDIO_EXTS.includes(ext) || info.video === null ? 0 : 1;
    if (exportAs.format === 'original' && !sound.length) args = ['-map', '0:v:0?', '-map', '0:a:0?', ...args];
    // What's meant for the picture mustn't touch the cover.
    args = args.filter((a) => a !== '-vn').map((a) => (a === '-vf' ? '-filter:v:0' : a));
    inputs.push('-f', 'image2', '-pattern_type', 'none', '-i', coverPath(extras.cover));
    args.push('-map', '1:v:0', `-c:v:${nth}`, 'copy', `-disposition:v:${nth}`, 'attached_pic');
  }
  if (extras.details) args.push(...Object.entries(tags).filter(([, v]) => v).flatMap(([k, v]) => ['-metadata', `${k}=${String(v).replace(/[\r\n]+/g, ' ')}`]));
  return { before: encode.before, inputs, args };
}

/** The picture as it is. The sound too, unless something is done to it. */
function original(sound, info) {
  const same = ['-avoid_negative_ts', 'make_zero', '-movflags', '+faststart'];
  if (!sound.length) return { before: [], args: ['-c', 'copy', ...same] };
  return { before: [], args: [...(info.video === null ? [] : ['-map', '0:v:0']), '-map', '0:a:0', '-c:v', 'copy', '-af', sound.join(','), ...AAC, '-b:a', '256k', ...same] };
}

/**
 * What has to be found out before the real export: where the picture starts, and how loud everything is.
 * Resolves with { start, exportOptions }. `run` runs a program as part of the job.
 */
export async function prepareSet({ run, cfg, input, set, exportAs, extras, info }) {
  const can = canDo(exportAs);
  const sound = can.sound && info.audio !== null && (extras.level || extras.fadeIn || extras.fadeOut);
  let { start } = set;
  // A copied picture starts at its keyframe. The sound has to start there too.
  if (exportAs.format === 'original' && (sound || isTs(input)) && info.video) start = await keyframeBefore(run, cfg.ffprobePath, input, set.start, info.start) ?? start;
  let filters = [];
  if (can.sound && extras.level && info.audio !== null) {
    const m = readMeasure(await run(cfg.ffmpegPath, measureArgs(input, set.start, set.end), { duration: set.end - set.start, from: 0, to: 1 }));
    filters = levelFilters([{ end: set.end - start, gain: gainFor(m), peak: m?.peak ?? -90 }]);
  }
  return { start, sound: filters };
}

/** Does an export need that? */
export const needsPreparing = (exportAs, extras, set, input = '') => {
  const can = canDo(exportAs);
  return Boolean((can.sound && extras.level) || (exportAs.format === 'original' && (extras.fadeIn || extras.fadeOut || isTs(input))));
};

// ---- clips --------------------------------------------------------------------------------

/** The filters that give a clip its shape. `at`: which part of a wide picture, 0 to 1. `whole`: all of it, on a blurred copy. */
export function shapeFilters(id, video, { at = 0.5, whole = false } = {}) {
  const shape = shapeOf(id);
  if (!shape.width || !video) return [];
  const { width: w, height: h } = shape;
  if (whole) return [`split[a][b];[a]scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},scale=${w / 6}:-2,gblur=sigma=5,scale=${w}:${h},eq=brightness=-0.08[c];[b]scale=${w}:${h}:force_original_aspect_ratio=decrease[d];[c][d]overlay=(W-w)/2:(H-h)/2,setsar=1`];
  const c = cropOf(shape, video, at);
  return [`crop=${c.width}:${c.height}:${c.x}:${c.y}`, `scale=${w}:${h}`, 'setsar=1'];
}

const PNG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
/** The name that goes on a clip, as the page drew it: { png: a Buffer, x, y, width: of the whole picture it was drawn for }. Throws if it's anything else. */
export function clipPicture(value) {
  if (value === undefined || value === null) return null;
  const png = Buffer.from(String(value.png ?? ''), 'base64');
  const [x, y, width] = [value.x, value.y, value.width].map(Number);
  const ok = png.length > 60 && png.subarray(0, 8).equals(PNG) && png.toString('latin1', 12, 16) === 'IHDR' && [16, 20].every((at) => { const n = png.readUInt32BE(at); return n > 0 && n <= 8192; })
    && [x, y].every((n) => Number.isInteger(n) && n >= 0 && n <= 8192) && Number.isInteger(width) && width >= 2 && width <= 16384;
  if (!ok) throw new Error("The name for the picture can't be read. Try again.");
  return { png, x, y, width };
}

/** The filter that lays it over the picture. `file` is a plain name in the folder ffmpeg runs in: a whole path would need escaping three times. */
export function pictureFilter(file, { x, y, width }, outWidth) {
  const k = outWidth / width;
  const size = Math.abs(k - 1) < 0.001 ? '' : `scale=iw*${k.toFixed(5)}:-1,`;
  return `null[clip];movie=filename=${file}:format_name=png_pipe,${size}format=rgba[name];[clip][name]overlay=${Math.round(x * k)}:${Math.round(y * k)}:eof_action=repeat`;
}
