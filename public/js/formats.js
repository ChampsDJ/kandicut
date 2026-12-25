// What a set can be exported as. Shared by the page and the server: no DOM or Node APIs here.

/** kind: copy (nothing changes), video, edit (for a video editor), audio or custom. */
export const FORMATS = [
  { id: 'original', kind: 'copy', ext: 'mp4', name: 'Original', about: 'The same quality as the recording', time: 'Seconds' },
  { id: 'h264', kind: 'video', ext: 'mp4', name: 'H.264', about: 'Plays everywhere', time: 'Minutes' },
  { id: 'h265', kind: 'video', ext: 'mp4', name: 'H.265', about: 'Smaller files, for newer devices', time: 'Slow' },
  { id: 'av1', kind: 'video', ext: 'mp4', name: 'AV1', about: 'The smallest files, for the newest devices', time: 'Slow' },
  { id: 'prores', kind: 'edit', ext: 'mov', name: 'ProRes', about: 'For editing, mostly on a Mac. Very large', time: 'Minutes' },
  { id: 'dnxhr', kind: 'edit', ext: 'mov', name: 'DNxHR', about: 'For editing, mostly on Windows. Very large', time: 'Minutes' },
  { id: 'mp3', kind: 'audio', ext: 'mp3', name: 'MP3', about: 'Only the sound. Plays everywhere', time: 'Seconds' },
  { id: 'aac', kind: 'audio', ext: 'm4a', name: 'AAC', about: 'Only the sound, copied as it was streamed', time: 'Seconds' },
  { id: 'opus', kind: 'audio', ext: 'opus', name: 'Opus', about: 'Only the sound. Small and good', time: 'Seconds' },
  { id: 'flac', kind: 'audio', ext: 'flac', name: 'FLAC', about: 'Only the sound, without any loss', time: 'Seconds' },
  { id: 'wav', kind: 'audio', ext: 'wav', name: 'WAV', about: 'Only the sound, for music programs. Large', time: 'Seconds' },
  { id: 'custom', kind: 'custom', ext: 'mp4', name: 'Custom', about: 'Your own ffmpeg options', time: '' },
];
export const formatOf = (id) => FORMATS.find((f) => f.id === id) || FORMATS[0];

export const HEIGHTS = ['same', '2160', '1440', '1080', '720', '480'];
export const RATES = ['same', '60', '50', '30', '25', '24'];
export const LEVELS = ['high', 'normal', 'small', 'size'];
export const CUSTOM_EXTS = ['mp4', 'mov', 'mkv', 'webm', 'm4a', 'mp3', 'opus', 'ogg', 'flac', 'wav'];
export const AUDIO_EXTS = ['m4a', 'mp3', 'opus', 'ogg', 'flac', 'wav'];

export const DEFAULT_EXPORT = { format: 'original', height: 'same', fps: 'same', quality: 'normal', megabytes: 1000, gpu: true, options: '', ext: 'mp4' };

/** The choices as they're saved: anything unknown becomes the usual. */
export function cleanExport(value) {
  const v = value && typeof value === 'object' ? value : {};
  const one = (list, x, or) => (list.includes(String(x)) ? String(x) : or);
  return {
    format: formatOf(v.format).id,
    height: one(HEIGHTS, v.height, 'same'),
    fps: one(RATES, v.fps, 'same'),
    quality: one(LEVELS, v.quality, 'normal'),
    megabytes: Math.min(500000, Math.max(1, Math.round(Number(v.megabytes)) || DEFAULT_EXPORT.megabytes)),
    gpu: v.gpu !== false,
    options: String(v.options ?? '').trim().slice(0, 1000),
    ext: one(CUSTOM_EXTS, v.ext, 'mp4'),
  };
}

export const extOf = (x) => (x.format === 'custom' ? x.ext : formatOf(x.format).ext);

/** A file name with the ending that fits the format: "mossy.mp4" as MP3 is "mossy.mp3". */
export const withoutExt = (name) => String(name ?? '').trim().replace(/\.(mp4|mov|mkv|webm|m4a|mp3|opus|ogg|flac|wav)$/i, '');
export function withExt(name, ext) {
  const base = withoutExt(name);
  return base ? `${base}.${ext}` : '';
}

/** Which of the choices matter for a format. */
export function choicesFor(id) {
  const { kind } = formatOf(id);
  return { picture: kind === 'video' || kind === 'edit', quality: ['video', 'edit'].includes(kind) || ['mp3', 'opus'].includes(id), size: kind === 'video', gpu: kind === 'video', custom: kind === 'custom' };
}

export const SOUND = { mp3: { high: 320, normal: 192, small: 128 }, opus: { high: 192, normal: 128, small: 96 } }; // kbit/s
export const VIDEO_SOUND = 192;

/** The size and frame rate of the result. Never larger or faster than the recording. */
export function resultOf(x, video) {
  const height = Math.min(video?.height || 1080, x.height === 'same' ? Infinity : Number(x.height));
  const from = video?.fps || 30;
  const to = x.fps === 'same' ? Infinity : Number(x.fps);
  return { height, width: Math.round((height * (video?.width || 1920)) / (video?.height || 1080) / 2) * 2, fps: Math.min(from, to), slower: from > to * 1.01, smaller: (video?.height || 1080) > height };
}

/**
 * About how many bits a second of the result takes, or null if nobody can say. `video` is the recording's
 * { width, height, fps }, `source` its own bits per second.
 */
export function bitrate(x, { video = null, source = 0, seconds = 0 } = {}) {
  if (x.format === 'original') return source || null;
  if (SOUND[x.format]) return SOUND[x.format][x.quality === 'size' ? 'normal' : x.quality] * 1000;
  if (x.format === 'aac') return 160000;
  if (x.format === 'flac') return 900000;
  if (x.format === 'wav') return 1536000;
  const { width, height, fps } = resultOf(x, video);
  const pixels = width * height * fps;
  if (formatOf(x.format).kind === 'edit') return pixels * { high: 3.5, normal: 2.35, small: 0.72 }[x.quality === 'size' ? 'normal' : x.quality] + 1536000;
  if (formatOf(x.format).kind === 'video') {
    if (x.quality === 'size') return seconds ? (x.megabytes * 8e6) / seconds : null;
    return pixels * { high: 0.1, normal: 0.065, small: 0.035 }[x.quality] * { h264: 1, h265: 0.6, av1: 0.5 }[x.format] + VIDEO_SOUND * 1000;
  }
  return null;
}

/** About how large all these sets become together, in bytes. null if nobody can say. */
export function sizeOf(x, sets, info) {
  let total = 0;
  for (const s of sets) {
    const seconds = Math.max(0, s.end - s.start);
    const bits = bitrate(x, { ...info, seconds });
    if (bits === null) return null;
    total += (bits * seconds) / 8;
  }
  return total;
}

/** In a few words, like "H.264 · up to 1080p · smaller file". */
export function describe(x) {
  const f = formatOf(x.format);
  const can = choicesFor(x.format);
  const parts = [f.kind === 'custom' ? `Custom .${x.ext}` : f.name];
  if (can.picture && x.height !== 'same') parts.push(`up to ${x.height}p`);
  if (can.picture && x.fps !== 'same') parts.push(`up to ${x.fps} fps`);
  if (can.size && x.quality === 'size') parts.push(`about ${x.megabytes} MB per set`);
  else if (can.quality && x.quality === 'high') parts.push('best quality');
  else if (can.quality && x.quality === 'small') parts.push('smaller file');
  return parts.join(' · ');
}
