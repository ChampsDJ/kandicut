// The ffmpeg options behind each export format, and which graphics card can help.
import { AUDIO_EXTS, bitrate, extOf, formatOf, resultOf, SOUND, VIDEO_SOUND } from '../public/js/formats.js';

/** ffmpeg 9.1's own choice of coder never finishes when sound starts after complete silence. This one is in every version. */
const AAC_CODER = ['-aac_coder', 'twoloop'];
export const AAC = ['-c:a', 'aac', ...AAC_CODER];
const CPU = { h264: 'libx264', h265: 'libx265', av1: 'libsvtav1' };
/** Every encoder an export can need, graphics cards aside. A new ffmpeg has to have them (server/updates.js). */
export const ENCODERS = [...Object.values(CPU), 'prores_aw', 'dnxhd', 'aac', 'libmp3lame', 'libopus', 'flac', 'pcm_s16le'];
const LEVEL = { // lower is better; every encoder has its own scale
  libx264: { high: 18, normal: 21, small: 26 },
  libx265: { high: 20, normal: 24, small: 28 },
  libsvtav1: { high: 24, normal: 30, small: 38 },
  h264: { high: 19, normal: 23, small: 28 },
  h265: { high: 21, normal: 25, small: 30 },
  av1: { high: 27, normal: 32, small: 40 },
};
const MUXERS = { mp4: 'mp4', mov: 'mov', mkv: 'matroska', webm: 'webm', m4a: 'ipod', mp3: 'mp3', opus: 'opus', ogg: 'ogg', flac: 'flac', wav: 'wav' };
export const muxerOf = (ext) => MUXERS[ext];

// ---- graphics cards ---------------------------------------------------------------

/** What to try on each system, best first: [name, the end of its encoders' names]. */
const CARDS = { win32: [['NVIDIA', 'nvenc'], ['Intel', 'qsv'], ['AMD', 'amf']], linux: [['NVIDIA', 'nvenc'], ['Intel', 'qsv'], ['AMD or Intel', 'vaapi']], darwin: [['Apple', 'videotoolbox']] };
export const cardsFor = (os) => (CARDS[os] || []).map(([name, api]) => ({ name, encoders: { h264: `h264_${api}`, h265: `hevc_${api}`, av1: `av1_${api}` } }));

/** Options for an encoder: a quality, or a bit rate. */
function videoArgs(encoder, codec, { level, bits, usual }) {
  const rate = (max = true) => ['-b:v', String(bits), ...(max ? ['-maxrate', String(Math.round(bits * 1.5)), '-bufsize', String(bits * 3)] : [])];
  const api = encoder.split('_')[1];
  const args = ['-c:v', encoder];
  if (encoder === 'libsvtav1') args.push('-preset', '8', ...(bits ? rate(false) : ['-crf', String(LEVEL[encoder][level])]));
  else if (CPU[codec] === encoder) args.push('-preset', 'fast', ...(bits ? rate() : ['-crf', String(LEVEL[encoder][level])]));
  else if (api === 'nvenc') args.push('-preset', 'p5', '-rc', 'vbr', ...(bits ? rate() : ['-cq', String(LEVEL[codec][level]), '-b:v', '0']));
  else if (api === 'qsv') args.push('-preset', 'medium', ...(bits ? rate() : ['-global_quality', String(LEVEL[codec][level])]));
  else if (api === 'amf') args.push('-quality', 'quality', ...(bits ? ['-rc', 'vbr_peak', ...rate()] : ['-rc', 'cqp', '-qp_i', String(LEVEL[codec][level]), '-qp_p', String(LEVEL[codec][level])]));
  else if (api === 'vaapi') args.push(...(bits ? ['-rc_mode', 'VBR', ...rate()] : ['-rc_mode', 'CQP', '-qp', String(LEVEL[codec][level])]));
  else args.push(...['-b:v', String(bits || Math.round(usual))]); // videotoolbox: only some Macs know a quality
  if (codec === 'h265') args.push('-tag:v', 'hvc1'); // or Apple's players don't know it
  return args;
}
const isVaapi = (encoder) => encoder.endsWith('_vaapi');
const VAAPI = ['-vaapi_device', '/dev/dri/renderD128'];
const pixels = (encoder) => (isVaapi(encoder) ? ['format=nv12', 'hwupload'] : []);

/** A moment of nothing, encoded: does this computer's card really do it? */
export const tryArgs = (encoder, codec) => ['-hide_banner', '-v', 'error', ...(isVaapi(encoder) ? VAAPI : []), '-f', 'lavfi', '-i', 'color=black:s=640x360:r=30:d=0.2',
  '-vf', ['format=yuv420p', ...pixels(encoder)].join(','), ...videoArgs(encoder, codec, { level: 'normal', bits: null, usual: 1e6 }), '-f', 'null', '-'];

// ---- your own options ---------------------------------------------------------------

// Everything an export can need, but nothing that opens another file or changes where it goes.
const FLAGS = ['an', 'vn', 'sn', 'dn', 'shortest'];
const WITH_VALUE = ('c codec vcodec acodec b vb ab q qscale crf cq qp qmin qmax qdiff preset tune profile level tier pix_fmt r s aspect vf af filter g bf refs keyint_min sc_threshold maxrate minrate bufsize '
  + 'ac ar sample_fmt channel_layout movflags tag vtag atag x264-params x265-params svtav1-params rc rc-lookahead spatial-aq temporal-aq aq-mode aq-strength multipass b_ref_mode global_quality look_ahead usage quality qp_i qp_p qp_b rc_mode '
  + 'cpu-used deadline row-mt tile-columns tile-rows lag-in-frames auto-alt-ref vbr application frame_duration compression_level cutoff aac_coder color_primaries color_trc colorspace color_range field_order fps_mode vsync vendor quant_mat bits_per_mb '
  + 'threads metadata disposition strict max_muxing_queue_size reservoir joint_stereo realtime allow_sw prio_speed').split(' ');
const FILTERS = ('scale fps crop pad setsar setdar format yadif bwdif eq hue unsharp hqdn3d nlmeans deband gradfun cas transpose hflip vflip rotate fade tonemap zscale colorspace colorbalance colorlevels vibrance minterpolate tpad '
  + 'null trim setpts volume loudnorm dynaudnorm acompressor alimiter agate afade aresample highpass lowpass equalizer bass treble pan aformat atempo asetpts atrim adelay stereowiden stereotools crossfeed extrastereo anull').split(' ');
const TOUCHES_FILES = /file|stats|csv|dump|recon|analysis|input|output|save|load|path|rpu|dhdr10|scaling-list|fgs-table|clbin|abr-ladder|\bpass\b/i;

/** Split a line like a terminal does: spaces, and quotes around a value with spaces. */
function words(text) {
  const out = [];
  for (const m of String(text).matchAll(/(?:"[^"]*"|'[^']*'|[^\s"'])+/g)) out.push(m[0].replace(/"([^"]*)"|'([^']*)'/g, (_, a, b) => a ?? b));
  return out;
}

/** The user's own options as a list. Throws, in plain words, at anything that isn't one. */
export function customArgs(text) {
  if (/["'][^"']*$/.test(String(text).replace(/"[^"]*"|'[^']*'/g, ''))) throw new Error('A quote in your options is never closed.');
  const list = words(text);
  if (!list.length) throw new Error('Type your ffmpeg options first, like -c:v libx264 -crf 20 -c:a copy');
  for (let i = 0; i < list.length; i++) {
    const word = list[i];
    const name = /^-([a-z][\w-]*)(:[\w:]+)?$/i.exec(word)?.[1];
    if (!name) throw new Error(`“${word}” isn't an option. The file, its name and the times are added for you.`);
    if (FLAGS.includes(name)) continue;
    if (!WITH_VALUE.includes(name)) throw new Error(`${word} can't be used here. Only options for the picture, the sound and their quality can.`);
    const value = list[++i];
    if (value === undefined) throw new Error(`${word} needs a value.`);
    const bare = value.replace(/[\\']/g, ''); // ffmpeg reads st\ats and 'st'ats as stats, and =/name=file takes the value from a file
    if (['vf', 'af', 'filter'].includes(name)) {
      // Read it as ffmpeg does, from left to right: what's in quotes or behind a \ is plain text. A filter's name has to be written out.
      const plain = value.replace(/'[^']*'|\\./g, (m) => (m[0] === "'" ? '"' : '\\'));
      for (const part of plain.split(/[,;]/)) {
        const filter = part.replace(/\[[^\]]*\]/g, '').trim().split(/[=@]/)[0];
        if (!FILTERS.includes(filter)) throw new Error(`The filter ${filter || '(none)'} can't be used here.`);
      }
      if (TOUCHES_FILES.test(bare) || /[=:]\s*\//.test(bare)) throw new Error("Filters that read or write other files can't be used here.");
    }
    // x265's film grain is a file, SVT-AV1's is a number.
    if (name.endsWith('-params') && (TOUCHES_FILES.test(bare) || (name === 'x265-params' && /film-grain/i.test(bare)))) throw new Error(`${word} can't read or write other files here.`);
  }
  return list;
}

// ---- a set ---------------------------------------------------------------------------

/**
 * What to put before the input, and between the input and the output, to export a set as `x` (cleanExport).
 * `info` is what ffprobe says about the recording, `gpu` the card that works here. Filters: `sound`, `picture` (fades), and
 * `first`, which gives the picture another shape.
 */
export function encodeArgs(x, { info = {}, seconds = 0, gpu = null, sound: soundFilters = [], picture = [], first = [] } = {}) {
  const { kind } = formatOf(x.format);
  const ext = extOf(x);
  const web = ['mp4', 'm4a', 'mov'].includes(ext) && kind !== 'edit' ? ['-movflags', '+faststart'] : [];
  if (kind === 'custom') return { before: [], args: [...(AUDIO_EXTS.includes(ext) ? ['-map', '0:a:0'] : ['-map', '0:v:0?', '-map', '0:a:0?']), ...web, ...AAC_CODER, ...customArgs(x.options)] };
  const af = soundFilters.length ? ['-af', soundFilters.join(',')] : [];
  if (kind === 'audio') {
    const sound = ['-map', '0:a:0', '-vn', ...af];
    // What Twitch and YouTube stream is AAC already: copied, nothing is lost.
    if (x.format === 'aac') return { before: [], args: [...sound, ...(!af.length && (!info.audio || info.audio.codec === 'aac') ? ['-c:a', 'copy', '-copypriorss', '0'] : [...AAC, '-b:a', '256k']), ...web] };
    if (x.format === 'flac') return { before: [], args: [...sound, '-c:a', 'flac', '-sample_fmt', 's16'] };
    if (x.format === 'wav') return { before: [], args: [...sound, '-c:a', 'pcm_s16le', '-rf64', 'auto'] };
    return { before: [], args: [...sound, '-c:a', x.format === 'mp3' ? 'libmp3lame' : 'libopus', '-b:a', `${SOUND[x.format][x.quality] || SOUND[x.format].normal}k`] };
  }
  const video = info.video || null;
  const result = resultOf(x, video);
  const filters = [];
  if (result.slower) filters.push(`fps=${Math.abs(video.fps * 1.001 - Math.round(video.fps)) < 0.01 && [24, 30, 60].includes(result.fps) ? `${result.fps * 1000}/1001` : result.fps}`);
  filters.push(...first);
  if (!first.length && (video?.width % 2 || video?.height % 2)) filters.push('crop=trunc(iw/2)*2:trunc(ih/2)*2'); // a screen recording can be odd, and most encoders refuse that
  if (result.smaller && !first.length) filters.push(`scale=-2:${result.height}`);
  filters.push(...picture);
  const map = ['-map', '0:v:0', '-map', '0:a:0?'];
  const level = x.quality === 'size' ? 'normal' : x.quality;
  if (kind === 'edit') {
    const [codec, pix] = x.format === 'prores' ? [['prores_aw', '-profile:v', { high: '3', normal: '2', small: '0' }[level], '-vendor', 'apl0'], 'yuv422p10le']
      : [['dnxhd', '-profile:v', { high: 'dnxhr_hq', normal: 'dnxhr_sq', small: 'dnxhr_lb' }[level]], 'yuv422p'];
    if (x.format === 'dnxhr' && (result.width < 256 || result.height < 120)) throw new Error(`DNxHR needs a picture of at least 256×120, and this one would be ${result.width}×${result.height}. ProRes can do it.`);
    filters.push(`format=${pix}`);
    return { before: [], args: [...map, '-vf', filters.join(','), '-c:v', ...codec, ...af, '-c:a', 'pcm_s16le'] };
  }
  const encoder = (x.gpu && gpu?.encoders[x.format]) || CPU[x.format];
  let bits = null;
  if (x.quality === 'size' && seconds > 0) {
    bits = Math.round((bitrate(x, { video, seconds }) - VIDEO_SOUND * 1000) * 0.95);
    if (bits < 100000) throw new Error(`${x.megabytes} MB is too small for a set of ${Math.round(seconds / 60)} minutes. Choose at least ${Math.ceil(((100000 / 0.95 + VIDEO_SOUND * 1000) * seconds) / 8e6)} MB.`);
  }
  filters.push('format=yuv420p', ...pixels(encoder));
  const usual = bitrate({ ...x, quality: level }, { video }) - VIDEO_SOUND * 1000;
  return { before: isVaapi(encoder) ? VAAPI : [], args: [...map, '-vf', filters.join(','), ...videoArgs(encoder, x.format, { level, bits, usual }), ...af, ...AAC, '-b:a', `${VIDEO_SOUND}k`, ...web] };
}
