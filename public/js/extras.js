// What can be added to exported sets, and the tracklist. Shared by the page and the server: no DOM or Node APIs here.
import { extOf, formatOf } from './formats.js';
import { fileSafe, fillTemplate } from './time.js';

export const FADES = [0, 0.5, 1, 2, 3, 5, 10]; // seconds
export const LOUDNESS = -14; // LUFS: what YouTube and Spotify play at
export const DEFAULT_EXTRAS = { details: true, cover: '', level: false, fadeIn: 0, fadeOut: 0, oneFile: false };

/** As they're saved: anything unknown becomes the usual. `cover` is the name of a picture the app keeps. */
export function cleanExtras(value) {
  const v = value && typeof value === 'object' ? value : {};
  const fade = (x) => (FADES.includes(Number(x)) ? Number(x) : 0);
  return { details: v.details !== false, cover: /^[0-9a-f]{16}\.jpg$/.test(v.cover) ? v.cover : '', level: v.level === true, fadeIn: fade(v.fadeIn), fadeOut: fade(v.fadeOut), oneFile: v.oneFile === true };
}

/** What a format has room for. Your own ffmpeg options are left alone. */
export function canDo(exportAs) {
  const { kind } = formatOf(exportAs.format);
  const ext = extOf(exportAs);
  return {
    cover: kind !== 'custom' && ['mp4', 'm4a', 'mp3', 'flac'].includes(ext),
    sound: kind !== 'custom',
    picture: kind === 'video' || kind === 'edit', // a picture that's copied can't fade
    chapters: ['mp4', 'mov', 'mkv', 'webm', 'm4a', 'mp3', 'opus', 'ogg'].includes(ext),
  };
}

/** In a few words: only what isn't the usual. */
export function describeExtras(x, exportAs) {
  const can = canDo(exportAs);
  return [
    x.oneFile && (can.chapters ? 'one file with chapters' : 'one file'),
    x.level && can.sound && 'same loudness',
    (x.fadeIn || x.fadeOut) && can.sound && 'fades',
    x.cover && can.cover && 'cover',
  ].filter(Boolean).join(' · ');
}

/** The name of the one file with everything in it. */
export const fullShowName = (captureName, event) => `${fileSafe(fillTemplate(captureName, { event, artist: '' })) || 'Recording'} - Full Show`;

/** One file instead of one per set: from the first set to the end of the last, with a chapter for each. A break after a set belongs to its chapter; `stop` is where the set itself ends. */
export function asOneFile(sets, name) {
  const list = [...sets].sort((a, b) => a.start - b.start);
  const start = list[0].start;
  const end = Math.max(...list.map((s) => s.end));
  return { name: 'Full Show', filename: name, start, end, chapters: list.map((s, i) => ({ name: s.name, start: s.start - start, end: (list[i + 1]?.start ?? end) - start, stop: s.end - start })) };
}

const stamp = (seconds, hours) => {
  const s = Math.max(0, Math.floor(seconds));
  const two = (n) => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600);
  return h || hours ? `${h}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
};

/**
 * "0:00 Mossy" per set, the way YouTube makes chapters of it: that needs a line at 0:00. `from` is where
 * the video that gets uploaded starts in the recording.
 */
export function tracklist(sets, { from = 0 } = {}) {
  const list = [...sets].sort((a, b) => a.start - b.start);
  if (!list.length) return '';
  const lines = list.map((s, i) => [Math.max(0, s.start - from), String(s.name || '').trim() || `Set ${i + 1}`]);
  if (lines[0][0] >= 1) lines.unshift([0, 'Start']);
  const hours = lines.at(-1)[0] >= 3600;
  return lines.map(([t, name]) => `${stamp(t, hours)} ${name}`).join('\n');
}

// ---- clips --------------------------------------------------------------------------

export const CLIP_LENGTHS = [15, 30, 60, 90];
export const CLIP_MAX = 600;
/** fill: the whole picture, on a blurred copy of itself. */
export const SHAPES = [
  { id: 'same', name: 'As It Is', about: 'The picture of the recording' },
  { id: 'upright', name: 'Upright', about: '9:16, for phones: TikTok, Reels, Shorts', width: 1080, height: 1920 },
  { id: 'square', name: 'Square', about: '1:1, for posts', width: 1080, height: 1080 },
];
export const shapeOf = (id) => SHAPES.find((s) => s.id === id) || SHAPES[0];

/** The part of a picture that a shape keeps: { x, y, width, height }. `at` goes from 0 (left) to 1 (right). */
export function cropOf(shape, video, at = 0.5) {
  const ratio = shape.width / shape.height;
  const wide = video.width / video.height > ratio;
  const width = Math.floor((wide ? video.height * ratio : video.width) / 2) * 2;
  const height = Math.floor((wide ? video.height : video.width / ratio) / 2) * 2;
  return { x: Math.round((video.width - width) * at), y: Math.round((video.height - height) / 2), width, height };
}
