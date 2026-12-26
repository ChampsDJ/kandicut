// A video that's already on this computer. It gets a name in the recordings folder, and from then on it's a recording
// like any other. The file itself is only read: never moved, changed or deleted.
import fs from 'node:fs';
import path from 'node:path';
import { AAC, encodeArgs } from './encode.js';
import { ONLY_VIDEO } from './media.js';
import { cleanExport } from '../public/js/formats.js';

export const VIDEO_EXTS = ['mp4', 'm4v', 'mov', 'mkv', 'webm', 'ts', 'm2ts', 'mts', 'mpg', 'mpeg', 'avi', 'wmv', 'flv'];
export const isVideoFile = (file) => VIDEO_EXTS.includes(path.extname(file).slice(1).toLowerCase());

/**
 * What has to happen before Cut Sets can play it: { video, audio } are each 'copy' or 'make' (audio also null), and
 * `asIs` means nothing at all. `hevc`: this computer's browser plays H.265, which differs from one to the next.
 */
export function planFor(info, { hevc = false } = {}) {
  const { codec, pix } = info.video;
  const plain = /^yuvj?420p$/.test(pix || 'yuv420p');
  const plays = (codec === 'h264' && plain) || ((codec === 'vp9' || codec === 'av1') && (plain || pix === 'yuv420p10le')) || (codec === 'hevc' && hevc && (plain || pix === 'yuv420p10le'));
  const video = plays ? 'copy' : 'make';
  const audio = !info.audio ? null : ['aac', 'mp3', 'opus', 'flac'].includes(info.audio.codec) ? 'copy' : 'make';
  return { video, audio, asIs: video === 'copy' && audio !== 'make' && /(^|,)mp4(,|$)/.test(info.container || '') };
}

/** It would write the whole file again at the end: minutes for a whole show, with the progress at 100%. The app plays it as well without. */
function withoutFaststart(args) {
  const i = args.indexOf('+faststart');
  return i < 1 ? args : [...args.slice(0, i - 1), ...args.slice(i + 1)];
}

/** The ffmpeg command that makes an .mp4 of it, copying whatever can stay as it is. */
export function openArgs({ input, output, info, plan, gpu = null }) {
  const made = plan.video === 'make' ? encodeArgs(cleanExport({ format: 'h264', quality: 'high', gpu: true }), { info, gpu }) : null;
  const args = made ? withoutFaststart(made.args) : ['-map', '0:v:0', '-map', '0:a:0?', '-c:v', 'copy', ...(info.video.codec === 'hevc' ? ['-tag:v', 'hvc1'] : []), ...AAC, '-b:a', '256k'];
  return ['-hide_banner', '-y', ...(made?.before || []), ...ONLY_VIDEO, '-i', input, ...args, ...(plan.audio === 'copy' ? ['-c:a', 'copy'] : []), '-progress', 'pipe:1', '-nostats', '-f', 'mp4', output];
}

const id = (file) => { try { const { dev, ino } = fs.statSync(file, { bigint: true }); return ino ? `${dev}:${ino}` : null; } catch { return null; } };
export const sameFile = (a, b) => id(a) !== null && id(a) === id(b);

/**
 * Give the file a second name (a hard link): that takes a moment and no room, and deleting one name leaves the other.
 * Only works on the same disk, and not on every kind of disk. False if not. Never replaces anything.
 */
export function linkTo(file, target) {
  try { fs.linkSync(fs.realpathSync(file), target); return true; } catch (err) {
    if (err.code === 'EEXIST') throw err;
    return false;
  }
}
