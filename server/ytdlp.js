// yt-dlp: records YouTube live streams, and downloads finished videos.
import { execFile } from 'node:child_process';
import path from 'node:path';
import { halfLine, toolCommand } from './jobs.js';
import { BREAK_SAYS, pace, polite, wantsBreak } from './polite.js';
import { looksOutdated } from '../public/js/trouble.js';

/**
 * yt-dlp needs Node.js for YouTube. This is one: also inside the app, when Electron is told to be just that.
 * Read each time: the app adds the folders of its own tools to PATH after this file is loaded.
 */
export const ytdlpEnv = () => ({ ...process.env, ELECTRON_RUN_AS_NODE: '1' });

const common = ({ ffmpegPath }) => ['--ignore-config', '--no-playlist', '--encoding', 'utf-8', '--color', 'never', '--no-js-runtimes', '--js-runtimes', `node:${process.execPath}`,
  ...(path.isAbsolute(ffmpegPath || '') && !/\.[cm]?js$/i.test(ffmpegPath) ? ['--ffmpeg-location', ffmpegPath] : [])];

/** The highest resolution, or the highest up to a size, and of those what plays everywhere. */
const sort = (quality) => ['-S', `res${quality && quality !== 'best' ? `:${quality}` : ''},fps,vcodec:h264,acodec:aac`];

/** A YouTube channel's own page lists its videos. What it streams now is one page further. */
export const liveLink = (url) => (/^https?:\/\/(www\.|m\.)?youtube\.com\/(@[^/?#]+|(channel|c|user)\/[^/?#]+)\/?$/i.test(url) ? `${url.replace(/\/$/, '')}/live` : url);

/** YouTube's own addresses for the video have the viewer's internet address in them. A log gets pasted into bug reports, so they go. */
export const withoutAddresses = (text) => String(text).replace(/https?:\/\/[^\s'"]*(googlevideo\.com|[?&/]ip[=/])[^\s'"]*/gi, '(video address)');

/** What yt-dlp says about a live stream that hasn't begun. */
export const notLiveYet = (text) => /not currently live|will begin|premieres in|premiere will|is offline/i.test(text);

/** The live stream, in a form that goes straight into a .ts file: one that ended is not downloaded instead. */
export const liveArgs = (cfg, url) => [...common(cfg), '--match-filters', 'live_status=is_live', '-f', 'bv*[vcodec^=avc1]+ba[acodec^=mp4a]/b', ...sort(cfg.quality),
  '--no-progress', '--downloader-args', 'ffmpeg:-nostats -loglevel warning', '-o', '-', '--', liveLink(url)];

/**
 * The live stream from its beginning: picture and sound as files called live… in the folder it runs in (from-start.js). It also says
 * when the stream began. No -N: with that the files stay empty for a long time.
 */
export const fromStartArgs = (cfg, url) => [...common(cfg), '--match-filters', 'live_status=is_live', '--live-from-start', '-f', 'bv*[vcodec^=avc1]+ba[acodec^=mp4a]/b', ...sort(cfg.quality),
  '--print', `before_dl:${BEGAN} %(release_timestamp)s`, '--no-simulate', '--no-quiet', '--no-progress', '--no-mtime', '--merge-output-format', 'mp4', '-o', 'live.%(ext)s', '--', liveLink(url)];
const BEGAN = 'kandi-began';
/** When the stream began, in ms, if yt-dlp just said so. */
export const beganAt = (text) => Number(new RegExp(`^${BEGAN} (\\d{9,11})\\b`, 'm').exec(text)?.[1]) * 1000 || null;

/** A finished video, as video.mp4 in the folder it runs in. */
export const downloadArgs = (cfg, url) => [...common(cfg), '-f', 'bv*+ba/b', ...sort(cfg.quality), '--merge-output-format', 'mp4', '--remux-video', 'mp4', '--no-mtime',
  '--newline', '--progress-template', 'download:kandi %(progress._percent_str)s %(progress.downloaded_bytes)s %(progress.total_bytes,progress.total_bytes_estimate)s', '-o', 'video.%(ext)s', '--', liveLink(url)];

/** What yt-dlp takes first among pictures of the same size, as in sort(). */
const CODECS = [/^avc|^h264/, /^hev|^hvc|^h265/, /^vp0?9/, /^av0?1/];
const codecRank = (f) => { const i = CODECS.findIndex((c) => c.test(f.vcodec)); return i < 0 ? CODECS.length : i; };

/** The sizes a video comes in, the largest first: [{ size: 1080, fps, bytes }]. `bytes` is about how large the file gets, 0 if nobody can say. */
export function sizesOf(formats, duration) {
  const bytes = (f) => f?.filesize || f?.filesize_approx || (f?.tbr > 0 && duration > 0 ? (f.tbr * 1000 * duration) / 8 : 0);
  const has = (codec) => Boolean(codec) && codec !== 'none';
  const list = Array.isArray(formats) ? formats.filter((f) => f && typeof f === 'object') : [];
  const sounds = list.filter((f) => !has(f.vcodec) && has(f.acodec));
  const sound = sounds.findLast((f) => /^(mp4a|aac)/.test(f.acodec)) || sounds.at(-1); // yt-dlp puts what it likes best last
  const best = new Map(); // size → format
  for (const f of list) {
    const size = Math.min(f.width || Infinity, f.height || Infinity); // a phone's video stands upright
    if (!Number.isInteger(size) || f.vcodec === 'none') continue; // some sites don't say which codec it is
    const was = best.get(size);
    if (!was || (f.fps || 0) > (was.fps || 0) || ((f.fps || 0) === (was.fps || 0) && codecRank(f) <= codecRank(was))) best.set(size, f);
  }
  return [...best].sort(([a], [b]) => b - a).map(([size, f]) => {
    const picture = bytes(f);
    return { size, fps: Math.round(f.fps || 0), bytes: picture ? Math.round(picture + (has(f.acodec) ? 0 : bytes(sound))) : 0 };
  });
}

/** A title comes from the site: only text, and not a book of it. */
export const titleOf = (title) => (typeof title === 'string' ? title.slice(0, 300) : '');

/**
 * What a link is: { kind: 'live' | 'soon' | 'video', title, wentLive: when, for a live stream that's over, sizes: for a video }.
 * Throws with the reason if it's nothing we can use, with `fix` if a newer yt-dlp may help, and with `rest` if the site wants a break.
 * `self`: nobody clicked for it (polite.js).
 */
export const lookUp = (cfg, url, { self = false } = {}) => polite.ask(url, `what ${liveLink(url)}`, () => askWhat(cfg, url), { self });

/** What it says when the site has had enough. Its own advice (cookies, options) is of no use in this app. */
const restError = () => Object.assign(new Error(BREAK_SAYS), { rest: true });

function askWhat(cfg, url) {
  const args = [...common(cfg), '--flat-playlist', '-I', '1:2', '--print', '%(.{live_status,title,_type,release_timestamp,duration})j', '--print', '{"formats":%(formats.:.{height,width,fps,filesize,filesize_approx,vcodec,acodec,tbr}|[])j}', '--', liveLink(url)];
  return new Promise((resolve, reject) => {
    execFile(...toolCommand(cfg.ytdlpPath, args), { windowsHide: true, timeout: 60000, maxBuffer: 8 << 20, env: ytdlpEnv() }, (err, stdout, stderr) => {
      const lines = String(stdout).split(/\r?\n/).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } }).filter((l) => l && typeof l === 'object');
      const found = lines.filter((l) => !('formats' in l));
      const [first] = found;
      if (found.length > 1 || first?._type === 'url') return reject(new Error('That link is a list of videos. Open one of them and paste its link.'));
      if (first) return resolve({ kind: first.live_status === 'is_live' ? 'live' : first.live_status === 'is_upcoming' ? 'soon' : 'video', title: titleOf(first.title), sizes: sizesOf(lines.find((l) => 'formats' in l)?.formats, first.duration), wentLive: /^(was|post)_live$/.test(first.live_status) && first.release_timestamp > 0 ? first.release_timestamp * 1000 : null });
      if (notLiveYet(stderr)) return resolve({ kind: 'soon', title: '' });
      if (err?.code === 'ENOENT') return reject(new Error("yt-dlp wasn't found on this computer."));
      if (wantsBreak(stderr)) return reject(restError());
      if (err?.killed) return reject(new Error("yt-dlp got no answer about that link within a minute. Try again."));
      const why = String(stderr).split(/\r?\n/).filter((l) => l.startsWith('ERROR:')).at(-1)?.replace(/^ERROR:\s*(\[[^\]]+\]\s*)?/, '').replace(/;? please report this issue.*$/i, '');
      reject(Object.assign(new Error(why ? withoutAddresses(`yt-dlp can't use that link: ${why}`) : `yt-dlp can't use that link${err ? ` (${err.message.split('\n')[0]})` : ''}.`), { fix: looksOutdated(stderr) || /^Traceback/m.test(stderr) ? 'yt-dlp' : undefined }));
    });
  });
}

const KEEP = 2 * 60000; // ms that a channel's list stays good: pressing the button ten times asks once
const lists = new Map(); // link and how many → { at, list }

/** What a channel streams, will stream and has streamed: [{ title, url, channel, status: 'live' | 'soon' | 'over', at: ms or null, seconds }], the newest first. */
export async function listStreams(cfg, url, most = 60) {
  const key = `list ${most} ${url}`;
  const had = lists.get(key);
  if (had && Date.now() - had.at < KEEP * pace()) return had.list;
  const list = await polite.ask(url, key, () => askList(cfg, url, most));
  if (lists.size > 50) lists.clear();
  lists.set(key, { at: Date.now(), list });
  return list;
}

function askList(cfg, url, most) {
  const channel = liveLink(url).replace(/(youtube\.com\/[^?#]+)\/live$/i, '$1/streams');
  const args = [...common(cfg).filter((a) => a !== '--no-playlist'), '--flat-playlist', '-I', `1:${most}`, '--print', '%(.{id,title,live_status,release_timestamp,timestamp,duration,url,webpage_url,thumbnail,channel})j', '--', channel];
  return new Promise((resolve, reject) => {
    execFile(...toolCommand(cfg.ytdlpPath, args), { windowsHide: true, timeout: 90000, maxBuffer: 8 << 20, env: ytdlpEnv() }, (err, stdout, stderr) => {
      const list = String(stdout).split(/\r?\n/).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } }).filter((l) => l && typeof l === 'object').flatMap((l) => {
        const link = [l.url, l.webpage_url].find((u) => /^https:\/\/\S{1,2000}$/i.test(u));
        // Twitch only says when a broadcast started in the address of its picture.
        const at = [l.release_timestamp, l.timestamp, Number(/_(\d{10})\/+thumb/.exec(l.thumbnail)?.[1])].find((t) => t > 0);
        return link ? [{ title: titleOf(l.title), url: link, channel: titleOf(l.channel), status: { is_live: 'live', is_upcoming: 'soon' }[l.live_status] || 'over', at: at ? at * 1000 : null, seconds: l.duration > 0 ? l.duration : null }] : [];
      });
      if (list.length || !err || /does not have a (streams|videos) tab/i.test(stderr)) return resolve(list);
      if (err.code === 'ENOENT') return reject(new Error("yt-dlp wasn't found on this computer."));
      if (wantsBreak(stderr)) return reject(restError());
      const why = String(stderr).split(/\r?\n/).filter((l) => l.startsWith('ERROR:')).at(-1)?.replace(/^ERROR:\s*(\[[^\]]+\]\s*)?/, '').replace(/;? please report this issue.*$/i, '');
      reject(Object.assign(new Error(withoutAddresses(why ? `yt-dlp couldn't look at that channel: ${why}` : "yt-dlp couldn't look at that channel. Try again.")), { fix: looksOutdated(stderr) ? 'yt-dlp' : undefined }));
    });
  });
}

/**
 * Reads yt-dlp's output for a job: picture and sound come one after the other. `job.total` is what was expected for both. The site
 * knows better once it has begun, but at first only says how large the picture is.
 */
const SOUND = 160e6; // that of two hours

export function downloadProgress(onLine) {
  let rest = '';
  let part = 0;
  let before = 0; // bytes of the parts that are done
  let now = 0; // of the one that's coming in
  return (chunk, job) => {
    const lines = (rest + chunk).split(/\r?\n|\r/);
    rest = halfLine(lines.pop());
    for (const line of lines) {
      const [, percent, bytes, all] = /^kandi\s+([\d.]+)%(?:\s+(\d+)\S*\s+(\d+)?)?/.exec(line) || [];
      if (percent === undefined) {
        if (/^\[download\] Destination:/.test(line)) { part += 1; before += now; now = 0; }
        onLine(withoutAddresses(line), job);
        continue;
      }
      const done = Number(percent) / 100;
      if (bytes) {
        now = Number(bytes);
        job.bytes = before + now;
        const whole = before + (Number(all) || 0);
        // The sound is still to come: what was expected is right if it's more than this by about that much.
        if (all && (part > 1 || !(job.total > whole && job.total - whole < Math.max(SOUND, whole * 0.3)))) job.total = whole;
      }
      const far = bytes && job.total > 0 ? job.bytes / job.total : part > 1 ? 0.93 + 0.05 * done : done;
      job.progress = Math.max(job.progress, Math.min(far, part > 1 ? 0.98 : 0.93));
    }
  };
}
