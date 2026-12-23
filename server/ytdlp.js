// yt-dlp: records YouTube live streams, and downloads finished videos.
import { execFile } from 'node:child_process';
import path from 'node:path';
import { toolCommand } from './jobs.js';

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

/** A finished video, as video.mp4 in the folder it runs in. */
export const downloadArgs = (cfg, url) => [...common(cfg), '-f', 'bv*+ba/b', ...sort(cfg.quality), '--merge-output-format', 'mp4', '--remux-video', 'mp4', '--no-mtime',
  '--newline', '--progress-template', 'download:kandi %(progress._percent_str)s', '-o', 'video.%(ext)s', '--', liveLink(url)];

/** What a link is: { kind: 'live' | 'soon' | 'video', title, wentLive: when, for a live stream that's over }. Throws with the reason if it's nothing we can use. */
export function lookUp(cfg, url) {
  const args = [...common(cfg), '--flat-playlist', '-I', '1:2', '--print', '%(.{live_status,title,_type,release_timestamp})j', '--', liveLink(url)];
  return new Promise((resolve, reject) => {
    execFile(...toolCommand(cfg.ytdlpPath, args), { windowsHide: true, timeout: 60000, maxBuffer: 8 << 20, env: ytdlpEnv() }, (err, stdout, stderr) => {
      const found = String(stdout).split(/\r?\n/).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });
      const [first] = found;
      if (found.length > 1 || first?._type === 'url') return reject(new Error('That link is a list of videos. Open one of them and paste its link.'));
      if (first) return resolve({ kind: first.live_status === 'is_live' ? 'live' : first.live_status === 'is_upcoming' ? 'soon' : 'video', title: first.title || '', wentLive: /^(was|post)_live$/.test(first.live_status) && first.release_timestamp > 0 ? first.release_timestamp * 1000 : null });
      if (notLiveYet(stderr)) return resolve({ kind: 'soon', title: '' });
      if (err?.code === 'ENOENT') return reject(new Error("yt-dlp isn't installed. Tools, in Settings, says where the app looks for it."));
      if (err?.killed) return reject(new Error("yt-dlp got no answer about that link within a minute. Try again."));
      const why = String(stderr).split(/\r?\n/).filter((l) => l.startsWith('ERROR:')).at(-1)?.replace(/^ERROR:\s*(\[[^\]]+\]\s*)?/, '').replace(/;? please report this issue.*$/i, '');
      reject(new Error(why ? withoutAddresses(`yt-dlp can't use that link: ${why}`) : `yt-dlp can't use that link${err ? ` (${err.message.split('\n')[0]})` : ''}.`));
    });
  });
}

/** Reads yt-dlp's output for a job: picture and sound come one after the other, and the picture is nearly all of it. */
export function downloadProgress(onLine) {
  let rest = '';
  let part = 0;
  return (chunk, job) => {
    const lines = (rest + chunk).split(/\r?\n|\r/);
    rest = lines.pop();
    for (const line of lines) {
      const percent = /^kandi\s+([\d.]+)%/.exec(line)?.[1];
      if (percent === undefined) {
        if (/^\[download\] Destination:/.test(line)) part += 1;
        onLine(withoutAddresses(line), job);
        continue;
      }
      const done = Number(percent) / 100;
      job.progress = Math.max(job.progress, part > 1 ? 0.93 + 0.05 * done : 0.93 * done);
    }
  };
}
