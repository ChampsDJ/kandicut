import http from 'node:http';
import fs from 'node:fs';
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { CACHE_DIR, ADDON_FOLDERS, ADDONS, ADDONS_DIR, ROOT, OWN_TOOLS, DATA_DIR, PROJECTS_DIR, getConfig, updateConfig, usePreset, addPreset, deletePreset } from './config.js';
import { SAFE_HEADERS, isJson, refuse } from './guard.js';
import { saveJson } from './save.js';
import { JobManager, pushLog } from './jobs.js';
import { portTaken, runningState } from './already-running.js';
import { Captures } from './capture.js';
import { aboutVideo } from './about.js';
import { isFmp4, joinList, partName, partsOf } from './fmp4.js';
import { keepStills, liveStill, stillOf } from './stills.js';
import { probe, readLoudness, loudnessJob, remuxArgs, cutArgs, replaceFile, sendFile } from './media.js';
import { muxerOf } from './encode.js';
import { clipPicture, coverPath, exportArgs, keepCover, pictureFilter, needsPreparing, prepareSet, shapeFilters, tidyCovers } from './extras.js';
import { allCopies, copyOf, forgetCopy, rememberCopy, sameVideoThere } from './copies.js';
import { withoutReaders } from './readers.js';
import { forgetStart, rememberStart, startOf } from './recordings.js';
import { joinArgs, partsOf as liveParts, unfinished } from './from-start.js';
import { channelName, fullLink, parseTime, fillTemplate, fileSafe, formatBytes, onlyTool, shortVersion } from '../public/js/time.js';
import { CLIP_MAX, cleanExtras, shapeOf } from '../public/js/extras.js';
import { AUDIO_EXTS, cleanExport, DEFAULT_EXPORT, extOf, formatOf, resultOf, sizeOf, withExt } from '../public/js/formats.js';
import { qualityOr } from '../public/js/quality.js';
import { themesCss } from '../public/js/themes.js';
import { checkTools, findCard } from './tools.js';
import { builtIn, downloaded, install, newer, newest, updatedDirs, UPDATES, useBuiltIn } from './updates.js';
import { AppUpdate, changesIn, isLast } from './app-update.js';
import { isLive, Watch } from './watch.js';
import { captureNews } from './notify.js';
import { downloadArgs, downloadProgress, listStreams, lookUp, wantsBreak, ytdlpEnv } from './ytdlp.js';
import { nearestFolder, pickAddon, pickFolder, pickImage, pickVideo } from './pick-folder.js';
import { isVideoFile, linkTo, openArgs, planFor, sameFile, VIDEO_EXTS } from './open-video.js';
import { inDesktop, listenToDesktop, overallProgress, pickInDesktop, tellDesktop, trashInDesktop } from './desktop.js';
import { addonFile, addonRoutes } from './addons.js';
import { festivalStore } from './festival.js';
import { AddonFiles } from './addon-files.js';
import { AddonShop } from './addon-shop.js';
import { bundledDirs, bundledTool, expandHome, extendedPath, joinCommands, makeFolderCommand, onlyFromPath, openPath, pathKey, platformInfo, quoteArg, samePath, showFile } from './platform.js';

const PORT = Number(process.env.PORT) || 4545;
const HOST = '127.0.0.1';
const PUBLIC_DIR = path.join(ROOT, 'public');
const PLATFORM = { ...platformInfo(), canTrash: inDesktop };
if (OWN_TOOLS) PLATFORM.install = 'It comes with KandiCUT, so a virus scanner may have blocked or removed it. Allow it there, or download KandiCUT again.';
const VERSION = shortVersion(JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version);
Object.assign(process.env, onlyFromPath());
const systemPath = extendedPath(process.env.PATH);
/** The tools: a downloaded update first, then what came with the app, then the computer's own. */
const setPath = (opts) => { process.env.PATH = [...updatedDirs(ROOT, opts), ...bundledDirs(ROOT), systemPath].join(path.delimiter); };
setPath();

const jobs = new JobManager();
const captures = new Captures();
// How long to look for a stream that dropped, before calling it the end of the show.
const RECONNECT_SECONDS = Number(process.env.KANDI_RECONNECT_SECONDS ?? 180);
const clients = new Set();
let closing = false;

function broadcast(event, data) {
  const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of clients) res.write(msg);
}
jobs.on('job', (job) => { broadcast('job', job); if (job.status === 'done') prepareFiles(); });
jobs.on('jobs', (list) => broadcast('jobs', list));
captures.on('state', (state) => broadcast('capture', state));
captures.on('list', (list) => broadcast('captures', list));

// The app window asks before quitting while something runs.
/** What add-ons are in the middle of, that mustn't be cut short: each a line like "The page is being published". */
const held = new Set();
let lastStatus = '';
const howFar = overallProgress();
function tellStatus() {
  const list = jobs.list();
  const working = list.some((j) => ['queued', 'running'].includes(j.status) && j.type !== 'loudness');
  const s = { type: 'status', capturing: captures.busy, working, held: [...held].map((h) => h.what), watching: watch.active, progress: howFar(list) };
  if (JSON.stringify(s) !== lastStatus) tellDesktop(s);
  lastStatus = JSON.stringify(s);
}
if (inDesktop) for (const [from, event] of [[jobs, 'job'], [jobs, 'jobs'], [captures, 'state']]) from.on(event, () => setImmediate(tellStatus));

const newsOf = captureNews();
captures.on('state', (state) => {
  const news = newsOf(state);
  if (news && getConfig().notify && !closing) notify({ ...news, id: state.id });
});
/** A message in the page. The app's icon blinks too, if its window isn't in front. */
function notify(news) {
  broadcast('notify', news);
  tellDesktop({ type: 'blink' });
}

const watch = new Watch({
  get: () => getConfig().watch,
  check: (channel) => isLive(getConfig(), channel),
  recording: (url) => captures.recording(url),
  start: startWatched,
  every: Number(process.env.KANDI_WATCH_SECONDS) || undefined,
});
watch.on('change', (list) => { broadcast('watch', list); tellStatus(); });

/** Why the app can't restart for an update right now, or ''. */
function appBusy() {
  const [c] = captures.list().filter((x) => x.status !== 'idle');
  if (c) return c.status === 'scheduled' ? `A capture is scheduled (${c.file}). It would be lost, so KandiCUT restarts after it, or once you stop it.` : `A capture is running (${c.file}). KandiCUT restarts after it, or once you stop it.`;
  if (jobs.list().some((j) => ['queued', 'running'].includes(j.status) && j.type !== 'loudness')) return 'A job is still running. KandiCUT can restart once it\'s done.';
  for (const { what } of held) return `${what}. KandiCUT can restart once that's done.`;
  if (addonShop.getting) return 'An add-on is being downloaded. KandiCUT can restart once that\'s done.';
  if (updating) return 'One of the tools is being updated. KandiCUT can restart once that\'s done.';
  return '';
}
const appUpdate = new AppUpdate({
  root: inDesktop ? ROOT : '', // in a browser there's no window to restart
  version: VERSION,
  dataDir: DATA_DIR,
  wanted: () => getConfig().appUpdates,
  busy: appBusy,
  ended: inDesktop && isLast(),
  swap: (plan) => tellDesktop({ type: 'swap', ...plan }),
  hold: (plan) => tellDesktop({ type: 'update-ready', ...plan }),
});
appUpdate.on('change', (status) => broadcast('app', status));

let pageIsThere;
const firstPage = new Promise((resolve) => { pageIsThere = resolve; });

let tools = null;
async function refreshTools(opts) {
  const card = tools?.gpu ?? null;
  tools = { ...await checkTools(OWN_TOOLS ? { autoFix: false } : opts), gpu: card };
  for (const n of tools.notes) console.log(n);
  broadcast('tools', tools);
  // Nothing waits for this one.
  const now = tools;
  if (now.ffmpeg.ok) findCard(getConfig().ffmpegPath).then((gpu) => { if (tools === now) broadcast('tools', tools = { ...now, gpu, notes: [] }); }).catch(() => {});
  return tools;
}

// ---- helpers -----------------------------------------------------------------

const SENT = Symbol('response already sent');
// Images chosen in the picker. Only these are ever shown, not any file a web page asks for.
const pickedImages = new Set();

/** Add-ons are programs, so only one that was chosen in the picker can be added, never a path a page asks for. */
const pickedAddons = new Set();
const festivals = festivalStore(DATA_DIR);
function festivalOf(id) {
  const a = ADDONS.find((x) => x.id === id && x.festival && !x.error);
  if (!a) throw new HttpError(404, "There's no festival with that name.");
  return a;
}
const addonFiles = new AddonFiles({ home: ADDONS_DIR, loaded: ADDONS, off: () => getConfig().addonsOff, setOff: (addonsOff) => updateConfig({ addonsOff }) });
const addonShop = new AddonShop({ files: addonFiles, onChange: (getting) => broadcast('addon', getting) });

/** Pictures an <img> can show. */
const isImagePath = (p) => /\.(jpe?g|png|webp)$/i.test(p);

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function outDir() {
  return getConfig().outputDir;
}

/** Where exported sets go: exactly the Exports Folder, or the recordings folder without one. */
function setsDir() {
  return getConfig().setsDir || outDir();
}

/** Resolve a bare file name inside a folder. Rejects anything that tries to escape it. */
function resolveIn(dir, name) {
  const base = path.basename(String(name || ''));
  if (!base || base !== name || base.startsWith('.') || /[\\/:\x00-\x1f]/.test(base)) throw new HttpError(400, `Bad file name: ${name}`);
  return path.join(dir, base);
}

const isVideo = (name) => /\.(ts|mp4|mkv)$/i.test(name);
/** What a set can be exported as. */
const isSet = (name) => isVideo(name) || /\.(mov|webm|m4a|mp3|opus|ogg|flac|wav)$/i.test(name);

/** Resolve a video's bare file name inside the recordings folder. Whatever else is in there is none of our business. */
function resolveMedia(name) {
  const file = resolveIn(outDir(), name);
  if (!isVideo(name)) throw new HttpError(400, `Not a video: ${name}`);
  return file;
}

/** The same, for a file that has to be there (404 instead of an ffprobe error). */
function existingMedia(name) {
  const file = resolveMedia(name);
  if (!fs.existsSync(file)) throw new HttpError(404, `${name} not found in the recordings folder`);
  return file;
}

/** A file in Files: a recording, or with `folder` 'sets' one in the Exports Folder. */
function existingIn(folder, name) {
  if (folder !== 'sets') return existingMedia(name);
  const file = resolveIn(setsDir(), name);
  if (!isSet(name)) throw new HttpError(400, `Not a set: ${name}`);
  if (!fs.existsSync(file)) throw new HttpError(404, `${name} not found in the exports folder`);
  return file;
}

/** The sets that were marked in a recording: [{ name, length, on, file, done }]. `done`: it's in the Exports Folder. */
function setsOf(source) {
  const ext = extOf(getConfig().exportAs);
  return (readProject(source)?.segments || []).filter((s) => s && typeof s === 'object').slice(0, 200).map((s) => {
    const length = parseTime(s.end) - parseTime(s.start);
    let file = '';
    try { file = s.filename ? setFileName(s.filename, ext) : ''; } catch { /* no name yet */ }
    return { name: String(s.name || ''), length: length > 0 ? length : 0, on: s.enabled !== false, file, done: Boolean(file) && fs.existsSync(path.join(setsDir(), file)) };
  });
}

/** Check a folder setting: a full path we can create. Empty is allowed when `optional`. */
function checkFolder(value, label, { optional = false } = {}) {
  const dir = expandHome(value);
  if (!dir && optional) return;
  if (!path.isAbsolute(dir)) throw new HttpError(400, `The ${label} must be a full path, like ${getConfig().outputDir}`);
  try {
    fs.mkdirSync(dir, { recursive: true });
  } catch (err) {
    const why = { ENOENT: "that drive isn't there", EPERM: "KandiCUT isn't allowed to make it", EACCES: "KandiCUT isn't allowed to make it", EROFS: 'nothing can be saved on that drive', EEXIST: "that's a file, not a folder", ENOTDIR: 'part of it is a file, not a folder' }[err.code] || err.message;
    throw new HttpError(400, `Can't use ${dir} as the ${label}: ${why}.`);
  }
}

/** A set's file name, with the ending of the format it's exported as. */
function setFileName(name, ext) {
  const n = withExt(fileSafe(name).replace(/^\.+/, ''), ext);
  if (!n) throw new HttpError(400, 'Missing file name');
  return n;
}

function safeFileName(name, ext = '.mp4') {
  let n = fileSafe(name).replace(/^\.+/, '');
  if (!n) throw new HttpError(400, 'Missing file name');
  if (!n.toLowerCase().endsWith(ext)) n += ext;
  return n;
}

async function readJson(req) {
  if (!isJson(req.headers['content-type'])) throw new HttpError(415, 'Expected JSON');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size <= 2e6) chunks.push(chunk); // the rest is read but dropped, so the answer gets through
    if (size > 5e7) break;
  }
  if (size > 2e6) throw new HttpError(413, 'Too large');
  let body;
  try { body = size ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}; } catch { throw new HttpError(400, 'Invalid JSON'); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'Expected a JSON object');
  return body;
}

function send(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

function listDir(dir, counts = isVideo) {
  let names = [];
  try { names = fs.readdirSync(dir); } catch { return { exists: false, files: [] }; }
  const files = [];
  for (const name of names) {
    if (!counts(name)) continue;
    try {
      const st = fs.statSync(path.join(dir, name));
      if (st.isFile()) files.push({ name, size: st.size, mtime: st.mtimeMs, created: st.birthtimeMs || st.mtimeMs });
    } catch { /* vanished */ }
  }
  files.sort((a, b) => b.mtime - a.mtime);
  return { exists: true, files };
}

let preparing = false;
/** The pictures and lengths for Files, while nobody waits for them. A new one is made as soon as a recording or export is done. */
async function prepareFiles() {
  if (preparing || closing || process.env.KANDI_PREPARE === '0') return;
  preparing = true;
  try {
    const done = new Set();
    const next = () => {
      const { files, setFiles } = listFiles();
      return [...files.map((f) => [outDir(), f]), ...setFiles.map((f) => [setsDir(), f])].slice(0, 200)
        .find(([dir, f]) => !done.has(`${dir}|${f.name}|${f.mtime}`) && !captures.writing(f.name) && isVideo(f.name));
    };
    for (let one; !closing && (one = next());) {
      const [dir, f] = one;
      done.add(`${dir}|${f.name}|${f.mtime}`);
      const { ffmpegPath: ffmpeg, ffprobePath: ffprobe } = getConfig();
      const file = path.join(dir, f.name);
      try { await aboutVideo(ffprobe, file); await stillOf({ ffmpeg, ffprobe }, file, { later: true }); } catch { /* it just went, or has no picture */ }
    }
  } catch (err) { console.error(`Couldn't prepare the pictures: ${err.message}`); } finally { preparing = false; }
}

/** The recordings folder, plus the Exports Folder when it's a different one. */
function listFiles() {
  const dir = outDir();
  const rec = listDir(dir);
  const separate = !samePath(setsDir(), dir);
  const copies = allCopies(dir);
  return { dir, exists: rec.exists, files: rec.files.map((f) => (copies.has(f.name) ? { ...f, copyOf: copies.get(f.name) } : f)), setsDir: setsDir(), setsSeparate: separate, setFiles: listDir(setsDir(), isSet).files };
}

const MOST_PARTS = 1000; // each is looked at by itself
/** A recording that dropped, of a stream that comes as fragmented .mp4: every part of it starts its clock over, so ffmpeg gets a list of them. null for all others. */
async function joinParts(cfg, input) {
  if (/[\r\n]/.test(input) || !isFmp4(input)) return null; // a line break would start a line of its own in ffmpeg's list
  const parts = await partsOf(input);
  if (parts.length < 2 || parts.length > MOST_PARTS) return null; // that many aren't drops
  const good = [];
  for (const p of parts) {
    const { duration } = await probe(cfg.ffprobePath, partName(input, p)).catch(() => ({ duration: 0 }));
    if (duration > 0) good.push({ ...p, seconds: duration }); // probe() leaves out what the clock starts at
  }
  if (good.length < 2) return null;
  const list = path.join(CACHE_DIR, `parts-${crypto.randomUUID()}.txt`);
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  fs.writeFileSync(list, joinList(input, good, good.map((p) => p.seconds)));
  return { list, duration: good.reduce((n, p) => n + p.seconds, 0) };
}

function queueRemux(name, overwrite = false) {
  const cfg = getConfig();
  const input = resolveMedia(name);
  if (!fs.existsSync(input)) throw new HttpError(404, `${name} not found`);
  const outName = name.replace(/\.[^.]+$/, '') + '.mp4';
  if (outName.toLowerCase() === name.toLowerCase()) throw new HttpError(400, 'That file is already an .mp4');
  const output = resolveMedia(outName);
  const checkFree = () => {
    if (jobs.writing(output)) throw new HttpError(409, `${name} is already being converted`);
  };
  checkFree();
  if (fs.existsSync(output) && !overwrite) throw new HttpError(409, `${outName} already exists`);
  // Duration lets the job show progress; ffprobe on a .ts can be slow to answer, so don't block on failure.
  return probe(cfg.ffprobePath, input)
    .catch(() => ({ duration: 0 }))
    .then(async (info) => {
      const joined = await joinParts(cfg, input);
      checkFree(); // again: Convert may have been clicked twice meanwhile
      return jobs.add({
        type: 'remux',
        label: `Convert ${name} → ${outName}`,
        file: name,
        bin: cfg.ffmpegPath,
        quality: 'Original',
        total: fs.statSync(input, { throwIfNoEntry: false })?.size,
        args: remuxArgs(joined?.list || input, `${output}.tmp`, true, Boolean(joined)),
        duration: joined?.duration || info.duration,
        cleanup: () => { if (joined) fs.rmSync(joined.list, { force: true }); },
        ...viaTemp(output, overwrite),
      });
    });
}

/**
 * Job settings to write "<name>.tmp" and rename it when ffmpeg is done. A
 * canceled or failed job then never leaves a half-written video, or ruins the
 * one it was replacing, and a sync app watching the folder (MEGA ignores
 * *.tmp) never uploads a partial set.
 */
function viaTemp(final, overwrite) {
  const temp = `${final}.tmp`;
  return {
    output: temp,
    target: final,
    outputExisted: false,
    finalize: async () => {
      const name = path.basename(final);
      if (!overwrite && fs.existsSync(final)) throw new Error(`${name} appeared in the meantime; not replacing it`);
      try { await replaceFile(temp, final); } catch (err) { throw new Error(`Couldn't finish ${name}: ${err.message}`); }
    },
  };
}

let lastLook = null; // { link, at, found }
/** What yt-dlp says about a link. `again`: it's the answer to a question about it, so what it said a moment ago still counts. */
async function lookedUp(cfg, link, again) {
  if (again && lastLook?.link === link && Date.now() - lastLook.at < 10 * 60000) return lastLook.found;
  const found = await lookUp(cfg, link);
  lastLook = { link, at: Date.now(), found };
  return found;
}

const PAUSE = Number(process.env.KANDI_DOWNLOAD_PAUSE ?? 10) * 1000; // between two of several downloads: YouTube blocks who asks too quickly
const BREAK = Number(process.env.KANDI_DOWNLOAD_BREAK ?? 600) * 1000; // when it did
const BREAKS = 12; // two hours, and it blocks for one
const sizeName = (s) => (s ? `${s.size}p${s.fps > 30 ? s.fps : ''}` : '');
/** The one of a video's sizes that a quality gives. */
const sizeFor = (sizes, quality) => sizes?.find((s) => !(Number(quality) > 0) || s.size <= Number(quality)) || sizes?.at(-1);

/** Download a finished video as the recording of this event. It's made in a folder of its own, so nothing half-done shows up. */
function queueDownload(cfg, { link, title, wentLive, event, stage, quality = cfg.videoQuality, overwrite, sizes }) {
  const base = fillTemplate(cfg.captureName, { event, artist: '' });
  const name = safeFileName(stage ? `${base} - ${stage}` : base, '.mp4');
  const size = sizeFor(sizes, quality);
  return addDownload(cfg, { link, title: title || link, name, wentLive, quality, overwrite, beside: true, shown: sizeName(size), total: size?.bytes });
}

/** `more`: how it's queued, for JobManager. `shown`: the quality in the list. */
function addDownload(cfg, { link, title, name, wentLive, quality, overwrite = false, shown = '', total = 0, ...more }) {
  const target = resolveMedia(name);
  if (jobs.writing(target)) throw new HttpError(409, `${name} is being made right now`);
  if (fs.existsSync(target) && !overwrite) throw new HttpError(409, `${name} already exists`);
  fs.mkdirSync(outDir(), { recursive: true });
  if (closing) throw new HttpError(503, 'The app is closing.');
  const work = fs.mkdtempSync(path.join(outDir(), '.kandicut-download-'));
  const reader = () => downloadProgress((line, job) => pushLog(job.log, line));
  let read = reader();
  let breaks = 0;
  return jobs.add({
    type: 'download',
    label: `Download ${title} → ${name}`,
    file: name,
    bin: cfg.ytdlpPath,
    args: downloadArgs({ ...cfg, quality }, link),
    cwd: work,
    env: ytdlpEnv(),
    quality: shown,
    total,
    ...more,
    target,
    onStdout: (chunk, job) => read(chunk, job),
    later(job) {
      if (breaks >= BREAKS || !wantsBreak(job.log.slice(-5).join('\n'))) return 0;
      breaks += 1;
      read = reader();
      pushLog(job.log, `KandiCUT: the site wants a break. Trying again in ${Math.round(BREAK / 60000)} minutes.`);
      job.note = 'The site wants a break';
      return BREAK;
    },
    finalize: async () => {
      const made = path.join(work, 'video.mp4');
      if (!fs.existsSync(made)) throw new Error('yt-dlp finished without a video. Its log says more.');
      if (!overwrite && fs.existsSync(target)) throw new Error(`${name} appeared in the meantime; not replacing it`);
      await replaceFile(made, target);
      if (wentLive) rememberStart(target, { startedAt: wentLive }); else forgetStart(target);
    },
    cleanup: () => fs.promises.rm(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }),
  });
}

/** Several finished videos that somebody chose from a list: [{ url, name, title, seconds }], checked. `name` is what the file is called. */
function chosenVideos(list) {
  if (!Array.isArray(list) || !list.length || list.length > 200) throw new HttpError(400, 'Choose 1 to 200 videos');
  return list.map((v) => {
    const url = fullLink(v?.url || '');
    if (!/^https?:\/\/\S{1,2000}$/i.test(url)) throw new HttpError(400, "One of the videos has no link that works");
    const name = fileSafe(v.name).slice(0, 150);
    if (!name) throw new HttpError(400, 'One of the videos has no name');
    return { url, name, title: String(v.title || name).slice(0, 100), seconds: Number(v.seconds) > 0 ? Number(v.seconds) : 0 };
  });
}

/** What a set gets exported as, for the Jobs list: "Original 1080p", "H.265 720p", "MP3". */
function madeAs(x, info) {
  const f = formatOf(x.format);
  const words = f.kind === 'custom' ? `.${x.ext}` : f.name;
  return info.video && !AUDIO_EXTS.includes(extOf(x)) && f.kind !== 'custom' ? `${words} ${resultOf(x, info.video).height}p` : words;
}
/** A recording as sizeOf() wants it. */
const sourceOf = (info, file) => ({ video: info.video, source: info.duration > 0 ? (fs.statSync(file).size * 8) / info.duration : 0 });

/** A video anywhere on this computer that you chose: { file, st, info, plan, recording }. `recording` is its name if it can be cut right away. */
async function lookAtVideo(body) {
  const file = expandHome(String(body.path || '').trim().replace(/^"(.*)"$/, '$1')); // Windows' Copy as Path puts quotes around it
  if (!path.isAbsolute(file)) throw new HttpError(400, 'Type the full path of the video, or use Browse…');
  let st;
  try { st = fs.statSync(file); } catch { throw new HttpError(404, "That file isn't there. Check the path, or use Browse…"); }
  if (st.isDirectory()) throw new HttpError(400, "That's a folder. Choose a video in it.");
  if (!st.isFile() || !isVideoFile(file)) throw new HttpError(400, `That isn't a video the app can open. It takes ${VIDEO_EXTS.map((e) => `.${e}`).join(', ')}.`);
  const info = await probe(getConfig().ffprobePath, file).catch((err) => { throw new HttpError(400, err.message); });
  if (!info.video || !info.duration) throw new HttpError(400, 'There is no picture in that file, or it has no length.');
  const plan = planFor(info, { hevc: body.hevc === true });
  // In the recordings folder, or opened from here before under another name.
  const recording = plan.asIs ? listDir(outDir()).files.find((f) => /\.mp4$/i.test(f.name) && f.size === st.size && sameFile(path.join(outDir(), f.name), file))?.name : undefined;
  return { file, st, info, plan, recording };
}

/** Where a recording's sets are saved. Names that only differ in special characters ("Zoë", "Zoé") each get their own file. */
function projectPath(source) {
  const plain = source.replace(/[^\w.-]/g, '_');
  const mark = plain === source ? '' : `-${crypto.createHash('sha256').update(source).digest('hex').slice(0, 8)}`;
  return path.join(PROJECTS_DIR, `${plain}${mark}.json`);
}

function readProject(source) {
  // The second is the name it had before 3.0.
  for (const file of [projectPath(source), path.join(PROJECTS_DIR, `${source.replace(/[^\w.-]/g, '_')}.json`)]) {
    try {
      const { episode, ...project } = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (project.source !== undefined && project.source !== source) continue; // another recording's
      const plain = (v) => v === null || typeof v !== 'object';
      const segments = (Array.isArray(project.segments) ? project.segments : []).filter((s) => s && typeof s === 'object' && ['name', 'start', 'end', 'filename'].every((k) => plain(s[k])));
      return { ...project, event: String((plain(project.event) ? project.event : null) ?? episode ?? ''), segments }; // `episode`: saved before 3.0, a Vol number
    } catch { /* not there, or not readable */ }
  }
  return null;
}

function validateSegments(segments, duration, ext = 'mp4') {
  if (!Array.isArray(segments) || !segments.length) throw new HttpError(400, 'No sets to export');
  return segments.map((s, i) => {
    if (!s || typeof s !== 'object') throw new HttpError(400, `Set ${i + 1} isn't a set`);
    const start = parseTime(s.start);
    const end = parseTime(s.end);
    const label = String(s.name || '').trim() || `Set ${i + 1}`;
    if (!Number.isFinite(start) || !Number.isFinite(end)) throw new HttpError(400, `${label}: invalid start/end time`);
    if (end <= start) throw new HttpError(400, `${label} ends before it starts`);
    if (duration && start >= duration) throw new HttpError(400, `${label}: starts after the video ends`);
    return { name: label, start, end, filename: setFileName(s.filename, ext) };
  });
}

/** The options for one set in the format in use, with everything that's added to it. `more`: what prepareSet found out. */
function encodeSet(cfg, info, set, tags, more = {}) {
  try { return exportArgs({ exportAs: cfg.exportAs, extras: cfg.extras, info, length: set.end - (more.start ?? set.start), gpu: tools?.gpu, tags, ...more }); } catch (err) { throw new HttpError(400, err.message); }
}

/** What to export: a file per set. */
function setsToExport(cfg, body, duration) {
  const ext = extOf(cfg.exportAs);
  return validateSegments(body.segments, duration, ext).map((s) => ({ ...s, end: Math.min(s.end, duration || s.end) }));
}

/** The details that go in a file. */
function tagsFor(set, i, all, event, startedAt) {
  return { title: [set.name, event].filter(Boolean).join(' - '), artist: set.name || event, album: event, ...(all.length > 1 ? { track: `${i + 1}/${all.length}` } : {}), ...(startedAt ? { date: new Date(startedAt).toLocaleDateString('sv') } : {}) };
}

/** How much of the recordings' disk is used, from 0 to 1. The tests say it themselves: the computer they run on may be full. */
async function fullPart(dir) {
  if (process.env.KANDI_DISK_FULL) return Number(process.env.KANDI_DISK_FULL);
  try {
    const { bavail, blocks } = await fs.promises.statfs(nearestFolder(dir));
    return blocks ? 1 - bavail / blocks : null;
  } catch { return null; }
}

/** Free room on the disk of a folder, or of the nearest one that's there. null if the system won't say. */
async function freeSpace(dir) {
  try {
    const { bavail, bsize } = await fs.promises.statfs(nearestFolder(dir));
    return Number(bavail) * Number(bsize);
  } catch { return null; }
}

/** Which of the files a capture would make are there already. Converting afterwards writes the .mp4 too, so an old one counts as well. */
const wouldReplace = (cfg, fileName) => [fileName, ...(cfg.autoRemux ? [fileName.replace(/\.ts$/i, '.mp4')] : [])].filter((n) => fs.existsSync(resolveMedia(n)));

function beginCapture(cfg, { stage = '', event = '', convert = cfg.autoRemux, tool, quality = tool === 'yt-dlp' ? cfg.videoQuality : cfg.streamQuality, link, fileName, retrySeconds = cfg.retrySeconds, overwrite = false, startAt = null, stopAt = null, fromStart = false }) {
  return captures.start({
    fromStart,
    stage,
    event,
    convert,
    tool,
    quality,
    bin: tool === 'yt-dlp' ? cfg.ytdlpPath : cfg.streamlinkPath,
    ffmpegPath: cfg.ffmpegPath,
    url: link,
    retrySeconds,
    outPath: resolveMedia(fileName),
    fileName,
    force: overwrite,
    reconnectSeconds: RECONNECT_SECONDS,
    startAt,
    stopAt,
    onRecording: (state) => {
      try { rememberStart(state.path, { startedAt: state.began || state.recordingSince, drops: state.drops.filter((d) => d.seconds !== null).map(({ at, seconds, bytes }) => ({ at, seconds, bytes })) }); } catch (err) { console.error(`Couldn't save when ${state.file} started: ${err.message}`); }
    },
    onEnd: (state) => {
      watch.ended(state);
      prepareFiles();
      if (closing || !state.bytes) return; // one from the beginning is put together at the next start
      if (state.work) return void queueJoin(state.work, { fileName: state.file, convert: state.convert, force: overwrite });
      if (!state.convert) return;
      queueRemux(state.file, overwrite).catch((err) => broadcast('notice', { level: 'error', text: `Auto-convert failed: ${err.message}` }));
    },
  });
}

/** What was recorded from the beginning of a stream becomes one .ts. If that fails, everything stays in `work` and it's tried again at the next start. */
function queueJoin(work, { fileName, convert = false, force = false }) {
  const parts = liveParts(work);
  const total = parts.reduce((n, p) => n + p.size, 0);
  const dir = path.dirname(work);
  const made = path.join(work, 'joined.ts');
  const name = safeFileName(String(fileName).replace(/\.ts$/i, ''), '.ts');
  let target = path.join(dir, name);
  // The empty file with its name was made when it started. Anything else there isn't ours, unless you said to replace it.
  for (let i = 2; !force && fs.statSync(target, { throwIfNoEntry: false })?.size; i++) target = path.join(dir, name.replace(/\.ts$/i, ` (${i}).ts`));
  let rest = '';
  return jobs.add({
    type: 'join',
    label: `Put together ${path.basename(target)}`,
    file: path.basename(target),
    bin: getConfig().ffmpegPath,
    args: joinArgs(parts, made),
    beside: true,
    target,
    onStdout(chunk, job) {
      const lines = (rest + chunk).split(/\r?\n/);
      rest = lines.pop();
      for (const line of lines) { const at = /^total_size=(\d+)/.exec(line); if (at && total) job.progress = Math.min(1, Number(at[1]) / total); }
    },
    finalize: async () => {
      if (!(fs.statSync(made).size > total * 0.5)) throw new Error(`Most of it is missing, so everything stays in ${work}`);
      await replaceFile(made, target);
      await fs.promises.rm(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch((err) => console.error(`Couldn't remove ${work}: ${err.message}`));
    },
    onClose(job) {
      if (job.status === 'done') { if (convert && !closing && samePath(dir, outDir())) queueRemux(path.basename(target), force).catch((err) => broadcast('notice', { level: 'error', text: `Auto-convert failed: ${err.message}` })); return; }
      fs.rmSync(made, { force: true, maxRetries: 5, retryDelay: 200 });
    },
  });
}

/** Recordings from the beginning that the app couldn't finish last time. */
const joining = new Set(); // their folders: each is tried once
function finishRecordings() {
  const cfg = getConfig();
  for (const { work, about } of unfinished([cfg.outputDir, ...cfg.presets.map((p) => p.settings.outputDir)].filter(Boolean))) {
    if (joining.has(work) || closing || captures.list().some((c) => c.work === work)) continue;
    joining.add(work);
    queueJoin(work, about);
  }
}

const LITTLE = 2e9; // bytes: not worth starting a recording by itself

/** A channel on the watch list went live. It gets a name of its own: nothing is ever replaced here. */
async function startWatched(channel, title) {
  const free = await freeSpace(outDir());
  if (free !== null && free < LITTLE) throw new Error(`It's live, but the disk is nearly full (${formatBytes(free)} free)`);
  if (closing || appUpdate.is.phase === 'restarting') throw new Error('The app is closing');
  if (captures.recording(channel.url)) return; // you were faster
  if (!watch.active || !watch.list().some((c) => c.url === channel.url)) return; // it was taken off the list, or another preset is in use now
  const cfg = getConfig();
  const name = fileSafe(channel.name || channelName(channel.url) || title || 'Live').slice(0, 80);
  const day = new Date().toLocaleDateString('sv'); // 2026-07-04, here
  const base = fillTemplate(cfg.captureName, { event: `${name} ${day}`, artist: '' });
  fs.mkdirSync(outDir(), { recursive: true });
  for (let i = 1; i < 100; i++) {
    const fileName = safeFileName(i > 1 ? `${base} ${i}` : base, '.ts');
    if (wouldReplace({ autoRemux: true }, fileName).length || captures.writing(fileName) || jobs.writing(resolveMedia(fileName.replace(/\.ts$/i, '.mp4')))) continue;
    return beginCapture(cfg, { tool: channel.tool, link: channel.url, fileName });
  }
  throw new Error(`There are too many recordings called ${base}`);
}

/** Can the app update this tool? Only one that came with it. */
function toolUpdate(name) {
  const cfg = getConfig();
  const own = builtIn(name, ROOT);
  const mine = own && { streamlink: cfg.streamlinkPath, 'yt-dlp': cfg.ytdlpPath, ffmpeg: cfg.ffmpegPath }[name] === name;
  return { mine: Boolean(mine), builtIn: own, version: downloaded(name, ROOT)?.version || own, downloaded: Boolean(downloaded(name, ROOT)) };
}
const toolUpdates = () => Object.fromEntries(Object.keys(UPDATES).map((n) => [n, toolUpdate(n)]));
const whichTool = (name) => { if (!Object.hasOwn(UPDATES, name)) throw new HttpError(400, 'Unknown tool'); if (!toolUpdate(name).mine) throw new HttpError(400, `This ${name} didn't come with KandiCUT. Update it where you got it.`); return name; };
let updating = false;

/** A moment for the schedule: a time in ms, or null. */
function moment(value, label) {
  if (value === undefined || value === null || value === '') return null;
  const ms = Number(value);
  if (!Number.isFinite(ms) || ms > Date.now() + 366 * 86400000) throw new HttpError(400, `The ${label} isn't a date the app can use`);
  return ms;
}

// ---- routes ------------------------------------------------------------------

const routes = {
  'GET /api/state': () => ({ config: getConfig(), platform: PLATFORM, version: VERSION, tools, captures: captures.list(), watching: watch.list(), updates: toolUpdates(), app: appUpdate.status(), jobs: jobs.list(), addons: ADDONS.map(({ id, preset, page, error, festival }) => ({ id, preset: preset?.name, page, error, festival: Boolean(festival) })), addonFiles: addonFiles.status(), ...listFiles() }),

  'POST /api/tools/check': async (req) => refreshTools({ autoFix: Boolean((await readJson(req)).autoFix) }),

  'POST /api/notify/try': () => { 
    notify({ id: 'try', title: 'Recording Started', body: `This is how KandiCUT tells you.${inDesktop ? ' Go to another window now, and its icon blinks in a few seconds.' : ''}` });
    setTimeout(() => tellDesktop({ type: 'blink' }), 5000).unref(); // time to go to another window
    return { ok: true };
  },

  /** A new KandiCUT: look for one, get it, and restart into it. Each only when you click, apart from looking every hour. */
  'GET /api/app': () => appUpdate.status(),
  /** What's new in the version that's running. Works offline. */
  'GET /api/news': () => ({ version: VERSION, news: changesIn(VERSION, fs.readFileSync(path.join(ROOT, 'docs', 'CHANGELOG.md'), 'utf8')) }),
  'POST /api/app/check': () => appUpdate.check().catch((err) => { throw new HttpError(502, err.message); }),
  'POST /api/app/update': () => appUpdate.start(),
  'POST /api/app/cancel': () => appUpdate.cancel(),
  'POST /api/app/restart': () => { try { return appUpdate.restart(); } catch (err) { throw new HttpError(409, err.message); } },
  'POST /api/app/seen': () => { appUpdate.is.last = null; return { ok: true }; },

  /** Is there a newer streamlink, yt-dlp or ffmpeg? Asks their makers' sites, only when you click. */
  'POST /api/tools/newest': async () => {
    const names = Object.keys(UPDATES).filter((n) => toolUpdate(n).mine);
    const found = await Promise.all(names.map(async (n) => {
      try { const { version } = await newest(n); return [n, { newest: version, newer: newer(version, toolUpdate(n).version) }]; } catch (err) { return [n, { error: err.message }]; }
    }));
    return Object.fromEntries(found);
  },

  'POST /api/tools/update': async (req) => {
    const name = whichTool((await readJson(req)).name);
    if (updating) throw new HttpError(409, 'An update is already on its way.');
    updating = true;
    try {
      const version = await newest(name);
      if (!newer(version.version, toolUpdate(name).version)) return { updates: toolUpdates() };
      let shown = -1;
      await install(name, version, { root: ROOT, onProgress: (p) => { const now = Math.round(p * 100); if (now !== shown) broadcast('update', { name, progress: shown = now }); } });
      setPath();
      await refreshTools({ autoFix: false });
      captures.tryAgain(name);
    } catch (err) { throw new HttpError(502, err.message); } finally { updating = false; }
    return { updates: toolUpdates() };
  },

  'POST /api/tools/builtin': async (req) => {
    const name = whichTool((await readJson(req)).name);
    if (updating) throw new HttpError(409, 'An update is on its way. Wait for it first.');
    useBuiltIn(name);
    setPath();
    await refreshTools({ autoFix: false });
    return { updates: toolUpdates() };
  },

  'PUT /api/config': async (req) => {
    const patch = await readJson(req);
    if ('outputDir' in patch) {
      checkFolder(patch.outputDir, 'recordings folder');
      if (!samePath(expandHome(patch.outputDir), outDir()) && captures.busy) throw new HttpError(409, 'Stop the capture before changing the recordings folder.');
    }
    if ('setsDir' in patch) checkFolder(patch.setsDir, 'exports folder', { optional: true });
    for (const [key, label] of Object.entries(ADDON_FOLDERS)) if (key in patch && expandHome(patch[key]) && !path.isAbsolute(expandHome(patch[key]))) throw new HttpError(400, `The ${label} must be a full path, like ${outDir()}`);
    if (patch.exportAs?.format === 'custom') encodeSet({ exportAs: cleanExport(patch.exportAs), extras: cleanExtras({}) }, {}, { start: 0, end: 0 }, {}); // says what's wrong with the options
    const cfg = updateConfig(patch);
    if ('watch' in patch) watch.refresh();
    return cfg;
  },

  /** Presets: use one, make a new one (with its own link and folders), or delete one. */
  'POST /api/preset': async (req) => {
    const { action, name, ...own } = await readJson(req);
    if (captures.busy) throw new HttpError(409, 'Stop the capture before changing presets.');
    const acts = { use: usePreset, add: addPreset, delete: deletePreset };
    const act = Object.hasOwn(acts, action) && acts[action];
    if (!act) throw new HttpError(400, 'Unknown action');
    if (action === 'add') {
      if ('outputDir' in own) checkFolder(own.outputDir, 'recordings folder');
      if ('setsDir' in own) checkFolder(own.setsDir, 'exports folder', { optional: true });
    }
    const cfg = act(name, own);
    watch.refresh();
    return cfg;
  },

  'POST /api/pick-folder': async (req) => {
    const body = await readJson(req);
    return { path: await (inDesktop ? pickInDesktop('folder', nearestFolder(body.start || outDir())) : pickFolder(body.start || outDir())) };
  },

  'POST /api/pick-image': async (req) => {
    const body = await readJson(req);
    const picked = await (inDesktop ? pickInDesktop('image', nearestFolder(body.start || '')) : pickImage(body.start || ''));
    if (picked) pickedImages.add(pathKey(picked));
    return { path: picked };
  },

  // Settings → Add-Ons. Each answers with the list as it is now.
  /** The festival of an add-on, with what you chose in its Timetable. */
  'GET /api/festival': (req, url) => { const a = festivalOf(url.searchParams.get('id')); return festivals.get(a.id, a.festival); },
  'PUT /api/festival': async (req) => {
    const body = await readJson(req);
    const a = festivalOf(body.id);
    festivals.save(a.id, body);
    return festivals.get(a.id, a.festival);
  },
  /** What its channel streams now, or soon. */
  'POST /api/festival/streams': async (req) => {
    const { festival } = festivalOf((await readJson(req)).id);
    if (!festival.channel) throw new HttpError(400, 'This festival has no channel to look at.');
    const list = await listStreams(getConfig(), festival.channel).catch((err) => { throw Object.assign(new HttpError(502, err.message), { fix: err.fix }); });
    return { channel: festival.channel, streams: list.filter((s) => s.status !== 'over') };
  },

  'POST /api/addons/pick': async (req) => {
    const kind = (await readJson(req)).kind === 'folder' ? 'folder' : 'addon';
    const picked = await (inDesktop ? pickInDesktop(kind, '') : kind === 'folder' ? pickFolder('') : pickAddon(''));
    if (!picked) return { path: null };
    const found = addonFiles.look(picked);
    pickedAddons.add(pathKey(picked));
    return { path: picked, ...found };
  },
  'POST /api/addons/add': async (req) => {
    const { path: from, replace } = await readJson(req);
    if (typeof from !== 'string' || !pickedAddons.has(pathKey(from))) throw new HttpError(403, 'Choose the add-on first.');
    addonFiles.add(from, { replace: replace === true });
    pickedAddons.delete(pathKey(from));
    return addonFiles.status();
  },
  'GET /api/addons/available': () => addonShop.look().catch((err) => { throw new HttpError(502, err.message); }),
  'POST /api/addons/get': async (req) => {
    const { id } = await readJson(req);
    const available = await addonShop.get(id).catch((err) => { throw err.status ? err : new HttpError(502, err.message); });
    return { available, addonFiles: addonFiles.status() };
  },
  'POST /api/addons/set': async (req) => { const { id, on } = await readJson(req); addonFiles.set(id, on === true); return addonFiles.status(); },
  'POST /api/addons/remove': async (req) => { addonFiles.remove((await readJson(req)).id); return addonFiles.status(); },
  'POST /api/addons/restart': () => {
    if (!inDesktop) throw new HttpError(409, 'Close KandiCUT and start it again.');
    const why = appBusy() || (appUpdate.status().phase === 'getting' ? 'A new KandiCUT is being downloaded. Restart once that\'s done.' : '');
    if (why) throw new HttpError(409, why);
    tellDesktop({ type: 'restart' });
    return { ok: true };
  },

  /** Keep a picture as the cover of this preset's sets. */
  'POST /api/cover': async (req) => {
    const file = expandHome(String((await readJson(req)).path || '').trim().replace(/^"(.*)"$/, '$1'));
    if (!path.isAbsolute(file) || !isImagePath(file)) throw new HttpError(400, 'Choose a picture: .jpg, .png or .webp');
    if (!fs.existsSync(file)) throw new HttpError(404, "That picture isn't there.");
    const cover = await keepCover(getConfig().ffmpegPath, file).catch((err) => { throw new HttpError(400, err.message); });
    return { cover };
  },

  'GET /api/cover': (req, url, res) => {
    const { cover } = cleanExtras({ cover: url.searchParams.get('name') });
    if (!cover) throw new HttpError(400, 'Not a cover');
    sendFile(req, res, coverPath(cover));
    return SENT;
  },

  'POST /api/pick-video': async (req) => {
    const { start } = await readJson(req);
    const from = nearestFolder(start || '');
    return { path: await (inDesktop ? pickInDesktop('video', from, { exts: VIDEO_EXTS }) : pickVideo(from)) };
  },

  /** What a video on this computer is, and what opening it takes. */
  'POST /api/video/look': async (req) => {
    const { file, st, info, plan, recording } = await lookAtVideo(await readJson(req));
    const sameDisk = () => { try { return fs.statSync(nearestFolder(outDir())).dev === st.dev; } catch { return false; } };
    return { name: path.basename(file), size: st.size, info, recording: recording || '', how: plan.video === 'make' ? 'make' : plan.asIs && sameDisk() ? 'link' : 'copy' };
  },

  /** Make it a recording. { file } when that's done at once, or { file, job } to wait for. */
  'POST /api/video/open': async (req) => {
    const body = await readJson(req);
    const { file, st, info, plan, recording } = await lookAtVideo(body);
    if (recording) return { file: recording };
    const cfg = getConfig();
    const event = fileSafe(body.event);
    if (!event) throw new HttpError(400, 'Enter an event name');
    if (event.length > 120) throw new HttpError(400, 'That event name is too long');
    const name = safeFileName(fillTemplate(cfg.captureName, { event, artist: '' }), '.mp4');
    const target = resolveMedia(name);
    const ts = name.replace(/\.mp4$/i, '.ts');
    fs.mkdirSync(outDir(), { recursive: true });
    const free = await freeSpace(outDir());
    // Never over a recording: that one may be the only copy there is.
    const taken = [name, ts].find((n) => fs.existsSync(resolveMedia(n)));
    if (taken) throw new HttpError(409, `There's already a recording called ${taken}. Type another event name.`);
    if (jobs.writing(target) || captures.writing(ts)) throw new HttpError(409, `${name} is being made right now. Type another event name.`);
    if (plan.asIs) {
      let linked;
      try { linked = linkTo(file, target); } catch { throw new HttpError(409, `There's already a recording called ${name}. Type another event name.`); }
      if (linked) { forgetStart(target); return { file: name }; }
    }
    if (plan.video === 'copy' && free !== null && free < st.size) throw new HttpError(400, `Copying it needs ${formatBytes(st.size)}, and only ${formatBytes(free)} is free on the disk of the Recordings Folder.`);
    const made = viaTemp(target, false);
    const job = jobs.add({
      type: 'open',
      label: `Get ${path.basename(file)} ready to cut`,
      file: name,
      bin: cfg.ffmpegPath,
      args: openArgs({ input: file, output: `${target}.tmp`, info, plan, gpu: tools?.gpu }),
      duration: info.duration,
      ...made,
      finalize: async () => { await made.finalize(); rememberCopy(target, { path: file, size: st.size, mtime: Math.round(st.mtimeMs) }); },
    });
    forgetStart(target);
    return { file: name, job: job.id };
  },

  // The page itself, already in the right colors so it never flashes in others.
  'GET /': (req, url, res) => {
    const html = fs.readFileSync(path.join(PUBLIC_DIR, 'index.html'), 'utf8').replace('data-theme="dark"', `data-theme="${getConfig().theme}"`);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' }).end(html);
    return SENT;
  },

  'GET /css/themes.css': (req, url, res) => {
    res.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8', 'Cache-Control': 'no-cache' }).end(themesCss());
    return SENT;
  },

  'GET /api/files': () => listFiles(),

  'GET /api/space': async () => ({ recordings: await freeSpace(outDir()), sets: await freeSpace(setsDir()), full: await fullPart(outDir()) }),

  /** When a recording started, for finding set times in it. */
  'GET /api/recording': (req, url) => startOf(existingMedia(url.searchParams.get('file'))),

  /** Delete a copy the app made of a video on another disk. Only while that video is really still there. */
  'POST /api/files/delete-copy': async (req) => {
    const { name } = await readJson(req);
    const file = existingMedia(name);
    const from = copyOf(file);
    if (!from) throw new HttpError(400, `${name} isn't a copy KandiCUT made`);
    if (!sameVideoThere(from)) throw new HttpError(409, `The original isn't at ${from.path} any more, so this copy stays.`);
    const busy = jobs.list().find((j) => ['queued', 'running'].includes(j.status) && j.file === name);
    if (busy) throw new HttpError(409, `${name} is in use by a job (${busy.label}).`);
    try { await withoutReaders(file, () => fs.unlinkSync(file)); } catch (err) { throw new HttpError(500, `Couldn't delete ${name}: ${process.platform === 'win32' && ['EBUSY', 'EPERM'].includes(err.code) ? 'another program has it open' : err.message}`); }
    forgetCopy(file);
    return { deleted: name };
  },

  /** Delete a recording or an exported set. The page asks for confirmation first. */
  'POST /api/files/delete': async (req) => {
    const { folder, name, confirm, forGood } = await readJson(req);
    if (confirm !== true) throw new HttpError(400, 'Deleting needs confirmation');
    const dir = folder === 'sets' ? setsDir() : outDir();
    const file = resolveIn(dir, name);
    if (!(folder === 'sets' ? isSet : isVideo)(name)) throw new HttpError(400, 'Only recordings and sets can be deleted here');
    if (!fs.existsSync(file)) throw new HttpError(404, `${name} is already gone`);
    const inRecordings = samePath(dir, outDir()) || sameFile(dir, outDir());
    if (captures.busy && inRecordings && captures.writing(name)) throw new HttpError(409, `${name} is being recorded right now. Stop the capture first.`);
    const busy = jobs.list().find((j) => ['queued', 'running'].includes(j.status)
      && ((j.file === name && inRecordings) || [j.output, j.target].some((o) => o && (samePath(o, file) || sameFile(o, file)))));
    if (busy) throw new HttpError(409, `${name} is in use by a job (${busy.label}). Wait for it or cancel it first.`);
    if (inDesktop && forGood !== true) {
      // A copy from Git has no window that could do this.
      const why = await withoutReaders(file, () => trashInDesktop(file));
      if (!fs.existsSync(file)) { forgetCopy(file); return { deleted: name, trashed: true }; }
      return { stays: name, why: why || 'it is still there' };
    }
    try {
      await withoutReaders(file, () => fs.unlinkSync(file));
      forgetCopy(file);
    } catch (err) {
      throw new HttpError(500, `Couldn't delete ${name}: ${process.platform === 'win32' && ['EBUSY', 'EPERM'].includes(err.code) ? 'another program has it open' : err.message}`);
    }
    return { deleted: name };
  },

  'POST /api/open-folder': async (req) => {
    const { folder } = await readJson(req);
    const dir = folder === 'sets' ? setsDir() : outDir();
    fs.mkdirSync(dir, { recursive: true });
    openPath(dir, (err) => broadcast('notice', { level: 'error', text: err.message }));
    return { ok: true };
  },

  'POST /api/capture/start': async (req) => {
    const body = await readJson(req);
    let cfg = getConfig();
    const event = fileSafe(body.event);
    if (!event) throw new HttpError(400, 'Enter an event name');
    if (event.length > 120) throw new HttpError(400, 'That event name is too long');
    const link = fullLink(body.channelUrl || cfg.channelUrl || '');
    const tool = onlyTool(link) || (body.tool === 'yt-dlp' ? 'yt-dlp' : 'streamlink');
    if (!/^https?:\/\/\S{1,2000}$/i.test(link)) throw new HttpError(400, 'Enter the link of the stream, starting with https://');
    const stage = fileSafe(body.stage || '').slice(0, 60);
    const qualityOf = (c) => qualityOr(tool, body.quality ?? (tool === 'yt-dlp' ? c.videoQuality : c.streamQuality));
    const startAt = moment(body.startAt, 'start time');
    const stopAt = moment(body.stopAt, 'stop time');
    if (stopAt !== null && stopAt <= Math.max(Date.now(), startAt ?? 0)) throw new HttpError(400, startAt ? 'The stop time has to be after the start time, and still to come' : 'The stop time is already over');
    // yt-dlp does both: a live stream is recorded, a finished video downloaded.
    if (tool === 'yt-dlp' && !captures.recording(link)) {
      const { kind, title, wentLive, sizes } = await lookedUp(cfg, link, Boolean(body.size)).catch((err) => { throw Object.assign(new HttpError(400, err.message), { fix: err.fix }); });
      cfg = getConfig(); // that can take a while, and Settings may have been saved meanwhile
      if (kind === 'video') {
        if (body.choose && !body.size && sizes?.length > 1) return { choose: { title, sizes } };
        const size = Number.isInteger(body.size) && body.size > 0 && body.size < 20000 ? String(body.size) : '';
        return { download: queueDownload(cfg, { link, title, wentLive, event, stage, quality: size || qualityOf(cfg), overwrite: Boolean(body.overwrite), sizes }) };
      }
    }
    const running = captures.recording(link);
    if (running) throw new HttpError(409, `That stream is being recorded right now (${running.state.file}).`);
    const base = fillTemplate(cfg.captureName, { event, artist: '' });
    const fileName = safeFileName(stage ? `${base} - ${stage}` : base, '.ts');
    if (captures.writing(fileName)) throw new HttpError(409, `${fileName} is being recorded right now. Give this stream a name of its own.`);
    const using = jobs.list().find((j) => ['queued', 'running'].includes(j.status) && j.file === fileName);
    if (using) throw new HttpError(409, `${fileName} is in use by a job (${using.label}). Wait for it or cancel it first.`);
    fs.mkdirSync(outDir(), { recursive: true });
    const convert = typeof body.convert === 'boolean' ? body.convert : cfg.autoRemux;
    const old = wouldReplace({ autoRemux: convert }, fileName);
    if (old.length && !body.overwrite) throw new HttpError(409, `${old.join(' and ')} already exist${old.length > 1 ? '' : 's'}`);
    return beginCapture(cfg, { fromStart: tool === 'yt-dlp' && body.fromStart === true, stage, event: stage && event, convert, tool, quality: qualityOf(cfg), link, fileName, retrySeconds: Math.min(3600, Math.max(1, Math.round(Number(body.retrySeconds)) || cfg.retrySeconds)), overwrite: Boolean(body.overwrite), startAt, stopAt });
  },

  /** What a stream that's being recorded looks like, about every minute. */
  'GET /api/capture/still': async (req, url, res) => {
    const all = captures.list();
    const c = all.find((x) => x.id === Number(url.searchParams.get('id')));
    if (!c?.bytes || !fs.existsSync(c.path)) throw new HttpError(404, 'No picture');
    keepStills(all.map((x) => x.id));
    const image = await liveStill(getConfig().ffmpegPath, c.work ? { ...c, path: liveParts(c.work)[0]?.file || c.path } : c);
    if (!image) throw new HttpError(404, 'No picture');
    res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Length': image.length, 'Cache-Control': 'no-store' }).end(image);
    return SENT;
  },

  /** Stop one capture, or without an id all of them. */
  'POST /api/capture/stop': async (req) => ({ stopped: captures.stop((await readJson(req)).id) }),

  'POST /api/remux': async (req) => {
    const body = await readJson(req);
    return queueRemux(body.file, Boolean(body.overwrite));
  },

  'GET /api/probe': async (req, url) => {
    const file = existingMedia(url.searchParams.get('file'));
    return probe(getConfig().ffprobePath, file);
  },

  /** A picture from somewhere in a video. */
  'GET /api/still': async (req, url, res) => {
    const { ffmpegPath: ffmpeg, ffprobePath: ffprobe } = getConfig();
    const still = await stillOf({ ffmpeg, ffprobe }, existingIn(url.searchParams.get('folder'), url.searchParams.get('file')));
    if (!still) throw new HttpError(404, 'No picture');
    sendFile(req, res, still);
    return SENT;
  },

  /** How long a video in Files is, and the sets in a recording. */
  'GET /api/about': async (req, url) => {
    const name = url.searchParams.get('file');
    const folder = url.searchParams.get('folder');
    const file = existingIn(folder, name);
    // One that's still being written has no length yet.
    const about = captures.writing(name) && samePath(path.dirname(file), outDir()) ? null : await aboutVideo(getConfig().ffprobePath, file, /\.ts$/i.test(name) && samePath(path.dirname(file), outDir()) ? startOf(file).drops.map((d) => d.bytes) : []);
    return { ...(about || {}), sets: folder === 'sets' ? [] : setsOf(name) };
  },

  /** Show a recording or a set in its folder. */
  'POST /api/show-file': async (req) => {
    const { folder, name } = await readJson(req);
    showFile(existingIn(folder, name), (err) => broadcast('notice', { level: 'error', text: err.message }));
    return { ok: true };
  },

  'GET /api/loudness': (req, url) => {
    const file = existingMedia(url.searchParams.get('file'));
    return { data: readLoudness(file) };
  },

  'POST /api/loudness': async (req) => {
    const body = await readJson(req);
    const file = existingMedia(body.file);
    const running = jobs.list().find((j) => j.type === 'loudness' && j.file === body.file && ['queued', 'running'].includes(j.status));
    if (running) return running;
    const cfg = getConfig();
    const info = await probe(cfg.ffprobePath, file);
    if (!info.audio) throw new HttpError(400, `${body.file} has no sound.`);
    return jobs.add(loudnessJob(cfg.ffmpegPath, file, info.duration));
  },

  'GET /api/project': (req, url) => {
    const source = url.searchParams.get('source');
    resolveMedia(source);
    return { project: readProject(source) };
  },

  'PUT /api/project': async (req) => {
    const body = await readJson(req);
    resolveMedia(body.source);
    if (body.segments !== undefined && !Array.isArray(body.segments)) throw new HttpError(400, 'The sets must be a list');
    const project = { source: body.source, event: String(body.event ?? ''), segments: body.segments ?? [], savedAt: Date.now() };
    saveJson(projectPath(body.source), project);
    return { ok: true, savedAt: project.savedAt };
  },

  /** Build the ffmpeg commands (for preview/copy) without running them. */
  'POST /api/export/preview': async (req) => {
    const body = await readJson(req);
    const cfg = getConfig();
    const input = resolveMedia(body.source);
    const info = await probe(cfg.ffprobePath, input).catch(() => ({}));
    const segs = setsToExport(cfg, body, 0);
    const dir = setsDir();
    const event = String(body.event ?? '');
    const ffmpeg = bundledTool(cfg.ffmpegPath, [downloaded('ffmpeg', ROOT)?.dir, ...bundledDirs(ROOT)].filter(Boolean)); // the one that Export uses
    const lines = segs.map((s, i) =>
      [ffmpeg, ...cutArgs({ input, output: path.join(dir, s.filename), start: s.start, end: s.end, overwrite: false, forDisplay: true, encode: encodeSet(cfg, info, s, tagsFor(s, i, segs, event)) })]
        .map((a) => quoteArg(a)).join(' '));
    if (!fs.existsSync(dir)) lines.unshift(makeFolderCommand(dir)); // ffmpeg won't make it
    // These need a look at the recording first, which a line to paste can't do.
    const left = cfg.extras.level ? ['the same loudness'] : [];
    return { script: joinCommands(lines), left };
  },

  'POST /api/export': async (req) => {
    const body = await readJson(req);
    const cfg = getConfig();
    const input = resolveMedia(body.source);
    if (!fs.existsSync(input)) throw new HttpError(404, `${body.source} not found`);
    const info = await probe(cfg.ffprobePath, input);
    const ext = extOf(cfg.exportAs);
    const segs = setsToExport(cfg, body, info.duration);
    if (cfg.exportAs.format !== 'original' && !info.video && ['h264', 'h265', 'av1', 'prores', 'dnxhr'].includes(cfg.exportAs.format)) throw new HttpError(400, `${body.source} has no picture. Choose a format for sound.`);
    const names = new Set();
    for (const s of segs) {
      if (names.has(s.filename.toLowerCase())) throw new HttpError(400, `Two sets would both write ${s.filename}`);
      names.add(s.filename.toLowerCase());
    }
    const target = setsDir();
    for (const s of segs) {
      // The Exports Folder can be the Recordings Folder under another name (a link to it).
      if ((samePath(target, outDir()) && s.filename.toLowerCase() === body.source.toLowerCase()) || sameFile(path.join(target, s.filename), input)) throw new HttpError(400, `${s.name} would overwrite the source video`);
    }
    try {
      fs.mkdirSync(target, { recursive: true });
    } catch (err) {
      throw new HttpError(400, `Can't create ${target}: ${err.message}`);
    }
    // Export clicked twice: don't queue the same file again.
    const dup = segs.find((s) => jobs.writing(path.join(target, s.filename)));
    if (dup) throw new HttpError(409, `${dup.filename} is already being exported. Wait for it or cancel it in Jobs first.`);
    const existing = segs.filter((s) => fs.existsSync(path.join(target, s.filename))).map((s) => s.filename);
    if (existing.length && !body.overwrite) throw new HttpError(409, `Already exists: ${existing.join(', ')}`);
    // All of them first: options that don't work stop the export before anything runs.
    const event = fileSafe(body.event).slice(0, 200);
    const { startedAt } = startOf(input);
    const ready = segs.map((s, i) => { const tags = tagsFor(s, i, segs, event, startedAt); return { ...s, tags, encode: encodeSet(cfg, info, s, tags) }; });
    return ready.map((s) => {
      const temp = viaTemp(path.join(target, s.filename), Boolean(body.overwrite));
      const cut = (start, encode) => cutArgs({ input, output: temp.output, start, end: s.end, overwrite: true, format: muxerOf(ext), encode });
      return jobs.add({
        type: 'cut',
        label: `${s.name} → ${s.filename}`,
        name: s.name,
        quality: madeAs(cfg.exportAs, info),
        total: sizeOf(cfg.exportAs, [s], sourceOf(info, input)),
        file: body.source,
        bin: cfg.ffmpegPath,
        args: cut(s.start, s.encode),
        duration: s.end - s.start,
        ...(needsPreparing(cfg.exportAs, cfg.extras, s, input) ? {
          share: !cfg.extras.level ? 0.02 : ['original', 'aac'].includes(cfg.exportAs.format) || !info.video ? 0.4 : 0.1,
          prepare: async (run) => {
            const more = await prepareSet({ run, cfg, input, set: s, exportAs: cfg.exportAs, extras: cfg.extras, info });
            return cut(more.start, encodeSet(cfg, info, s, s.tags, more));
          },
        } : {}),
        ...temp,
      });
    });
  },

  /** A short clip of a moment, in the shape you want. Always H.264: it plays everywhere, and is cut exactly. */
  'POST /api/clip': async (req) => {
    const body = await readJson(req);
    const cfg = getConfig();
    const input = existingMedia(body.source);
    const info = await probe(cfg.ffprobePath, input);
    if (!info.video) throw new HttpError(400, `${body.source} has no picture to make a clip of.`);
    const start = parseTime(body.start);
    const length = Number(body.length);
    if (!Number.isFinite(start) || start < 0 || start >= info.duration) throw new HttpError(400, "That start isn't in the recording");
    if (!(length >= 1 && length <= CLIP_MAX)) throw new HttpError(400, `A clip can be 1 second to ${CLIP_MAX / 60} minutes long`);
    const end = Math.min(start + length, info.duration);
    const name = setFileName(body.name, 'mp4');
    const target = path.join(setsDir(), name);
    if (samePath(target, input) || sameFile(target, input)) throw new HttpError(400, 'That name is the recording itself. Type another one.');
    if (jobs.writing(target)) throw new HttpError(409, `${name} is being made right now.`);
    if (fs.existsSync(target) && !body.overwrite) throw new HttpError(409, `${name} already exists`);
    fs.mkdirSync(setsDir(), { recursive: true });
    const shape = shapeOf(body.shape);
    const at = Number(body.at);
    const event = fileSafe(body.event).slice(0, 200);
    const artist = String(body.artist ?? '').trim().slice(0, 200);
    let picture;
    try { picture = clipPicture(body.picture); } catch (err) { throw new HttpError(400, err.message); }
    const first = shapeFilters(shape.id, info.video, { at: Number.isFinite(at) ? Math.min(1, Math.max(0, at)) : 0.5, whole: body.whole === true });
    if (picture) {
      if (!first.length) first.push('crop=trunc(iw/2)*2:trunc(ih/2)*2');
      first.push(pictureFilter('name.png', picture, shape.width || info.video.width - (info.video.width % 2)));
    }
    const encode = exportArgs({
      exportAs: { ...DEFAULT_EXPORT, format: 'h264', quality: 'high' }, extras: cleanExtras({ details: cfg.extras.details }), info, length: end - start, gpu: tools?.gpu,
      tags: { title: [artist, event].filter(Boolean).join(' - '), artist },
      first,
    });
    let cwd;
    if (picture) {
      cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'kandicut-clip-'));
      fs.writeFileSync(path.join(cwd, 'name.png'), picture.png);
    }
    const temp = viaTemp(target, Boolean(body.overwrite));
    return jobs.add({ type: 'clip', label: `Clip → ${name}`, quality: shape.name || 'H.264', file: body.source, bin: cfg.ffmpegPath, args: cutArgs({ input, output: temp.output, start, end, overwrite: true, format: 'mp4', encode }), duration: end - start, cwd, cleanup: () => { if (cwd) fs.rmSync(cwd, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }, ...temp });
  },

  /**
   * Several finished videos: how large would they be? Looking up all of them would take long and annoy the site, so it's worked out from up
   * to three of them, by their length.
   */
  'POST /api/downloads/sizes': async (req) => {
    const videos = chosenVideos((await readJson(req)).videos);
    const some = [...videos].sort((a, b) => b.seconds - a.seconds).slice(0, 3);
    const looks = await Promise.all(some.map((v) => lookUp(getConfig(), v.url).then((f) => ({ ...v, sizes: f.sizes || [] }), (err) => ({ err }))));
    const good = looks.filter((l) => l.sizes?.length);
    if (!good.length) { const { err } = looks.find((l) => l.err) || {}; if (err) throw Object.assign(new HttpError(502, err.message), { fix: err.fix }); return { sizes: [] }; }
    const seconds = videos.reduce((n, v) => n + v.seconds, 0);
    const all = [...new Set(good.flatMap((l) => l.sizes.map((s) => s.size)))].sort((a, b) => b - a);
    return {
      sizes: all.map((size) => {
        const got = good.map((l) => ({ seconds: l.seconds, ...sizeFor(l.sizes, size) }));
        const known = got.filter((g) => g.bytes && g.seconds);
        const rate = known.reduce((n, g) => n + g.bytes, 0) / known.reduce((n, g) => n + g.seconds, 0);
        const bytes = videos.length === 1 ? got[0].bytes : Math.round((rate || 0) * seconds);
        return { size, fps: Math.max(...got.map((g) => g.fps)), bytes };
      }),
    };
  },

  /** Download them, one after the other with a pause in between. The ones that are there already are left out. */
  'POST /api/downloads': async (req) => {
    const body = await readJson(req);
    const videos = chosenVideos(body.videos);
    const cfg = getConfig();
    const quality = Number.isInteger(body.size) && body.size > 0 && body.size < 20000 ? String(body.size) : cfg.videoQuality;
    const rate = Number(body.rate) > 0 ? Number(body.rate) : 0; // bytes a second, from what the page showed
    const fps = Number(body.fps) > 30 ? Math.min(240, Math.round(Number(body.fps))) : 0;
    const skipped = [];
    const queued = [];
    for (const v of videos) {
      try {
        queued.push(addDownload(cfg, { link: v.url, title: v.title, name: safeFileName(v.name, '.mp4'), quality, lane: 'downloads', gap: PAUSE, shown: Number(quality) ? `${quality}p${fps || ''}` : '', total: v.seconds * rate }).id);
      } catch (err) { if (err.status !== 409) throw err; skipped.push(v.name); }
    }
    return { queued, skipped };
  },

  /** Not the sound that Cut Sets reads by itself: that's no job anybody started. */
  'POST /api/jobs/cancel-all': () => { jobs.cancelAll((j) => j.type !== 'loudness'); return { ok: true }; },
  'POST /api/jobs/clear': () => { jobs.clearFinished(); return { ok: true }; },
};

/** What an add-on's routes get to work with. Taking something away or changing it needs a new ADDON_API. */
Object.assign(routes, addonRoutes(ADDONS, {
  listStreams: (url, most) => listStreams(getConfig(), url, most), config: getConfig, dataDir: DATA_DIR, jobs, HttpError, SENT, readJson, saveJson, sendFile,
  wasPicked: (file) => pickedImages.has(pathKey(file)),
  /** Something mustn't be cut short: the app asks before it closes. Returns the function to call when it's done. */
  hold(what) {
    if (closing) throw new HttpError(503, 'The app is closing.');
    const h = { what };
    held.add(h);
    tellStatus();
    return () => { held.delete(h); tellStatus(); };
  },
}));

async function handle(req, res) {
  for (const [name, value] of Object.entries(SAFE_HEADERS)) res.setHeader(name, value);
  const no = refuse(req, PORT);
  if (no) return send(res, no.status, { error: no.error });
  let url;
  try { url = new URL(req.url, `http://localhost:${PORT}`); } catch { return send(res, 400, { error: 'Bad URL' }); }

  if (url.pathname === '/api/events') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
    res.write(`event: hello\ndata: {}\n\n`);
    clients.add(res);
    pageIsThere();
    const ping = setInterval(() => res.write(': ping\n\n'), 25000);
    req.on('close', () => { clearInterval(ping); clients.delete(res); });
    return;
  }

  const cancel = /^\/api\/jobs\/(\d+)\/cancel$/.exec(url.pathname);
  if (cancel && req.method === 'POST') return send(res, 200, { ok: jobs.cancel(cancel[1]) });

  const route = routes[`${req.method} ${url.pathname}`];
  if (route) {
    try {
      const result = await route(req, url, res);
      if (result !== SENT) send(res, 200, result);
    } catch (err) {
      send(res, err.status || 500, { error: err.message, fix: err.fix });
    }
    return;
  }

  if (url.pathname.startsWith('/media/')) {
    try {
      return sendFile(req, res, resolveMedia(decodeURIComponent(url.pathname.slice(7))));
    } catch (err) {
      res.writeHead(err.status || 400, { 'Content-Type': 'text/plain; charset=utf-8' }).end(err.message);
      return;
    }
  }

  if (req.method === 'GET' || req.method === 'HEAD') {
    let rel;
    try {
      rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname).replace(/^\/+/, '');
    } catch {
      return res.writeHead(400).end('Bad URL');
    }
    const file = rel.startsWith('addons/') ? addonFile(ADDONS, `/${rel}`) : path.resolve(PUBLIC_DIR, rel);
    if (!file || !(rel.startsWith('addons/') || file.startsWith(PUBLIC_DIR + path.sep))) return res.writeHead(403).end();
    return sendFile(req, res, file);
  }
  res.writeHead(404).end('Not found');
}

const server = http.createServer((req, res) => {
  handle(req, res).catch((err) => {
    if (res.headersSent) res.destroy(); else send(res, 500, { error: err.message });
  });
});

function openBrowser(link) {
  openPath(link, (err) => console.log(`${err.message}. Open ${link} in your browser.`));
}

server.on('error', async (err) => {
  if (err.code === 'EADDRINUSE') {
    if (inDesktop) return process.send({ type: 'port-in-use' }, () => process.exit(0));
    if (!await runningState(PORT)) {
      console.error(portTaken(PORT));
      process.exitCode = 1;
      setTimeout(() => process.exit(), 300);
      return;
    }
    // Started again (e.g. from the desktop shortcut) while already running:
    // just bring the page up.
    console.log(`KandiCUT is already running at http://localhost:${PORT}`);
    if (process.argv.includes('--open')) openBrowser(`http://localhost:${PORT}`);
    setTimeout(() => process.exit(0), 300);
    return;
  }
  throw err;
});

server.listen(PORT, HOST, () => {
  const link = `http://localhost:${PORT}`;
  console.log(`KandiCUT running at ${link}  (Ctrl+C to quit)`);
  setPath({ tidy: true });
  try { tidyCovers([getConfig().extras, ...getConfig().presets.map((p) => p.settings.extras)].map((x) => x?.cover)); } catch (err) { console.error(`Couldn't tidy up covers: ${err.message}`); }
  if (!process.env.KANDI_TRY) { // otherwise it only shows that it can start (desktop/swap.mjs)
    watch.refresh();
    appUpdate.begin();
  }
  // In the app they're checked once the page is up: on a hard disk, all of them starting at once would hold it back.
  const quiet = inDesktop ? Promise.race([firstPage.then(() => new Promise((r) => setTimeout(r, 700))), new Promise((r) => setTimeout(r, 15000))]) : Promise.resolve();
  quiet.then(() => closing || refreshTools({ autoFix: true })).catch((err) => console.error('Tool check failed:', err.message));
  if (process.argv.includes('--open')) openBrowser(link);
  tellDesktop({ type: 'ready' });
  setTimeout(prepareFiles, 6000).unref(); // the start comes first
  if (!process.env.KANDI_TRY) for (const ms of [Number(process.env.KANDI_FINISH_MS) || 8000, 140000]) setTimeout(finishRecordings, ms).unref(); // one from a moment ago may still be in use
});

// Ctrl+C, or the terminal window closing: stop streamlink and ffmpeg, give them
// a moment to close their files, then quit. A second Ctrl+C quits at once, but
// not one within a second: npm passes on the Ctrl+C the terminal already sent.
let closingSince = 0;
function shutdown(signal) {
  if (closing) {
    if (signal === 'SIGINT' && Date.now() - closingSince > 1000) process.exit(1);
    return;
  }
  closing = true;
  closingSince = Date.now();
  watch.close();
  captures.stop();
  jobs.close();
  const waitMs = process.platform === 'win32' ? 4000 : 10000;
  setInterval(() => {
    // A publish that was committed but not pushed couldn't be repeated, so that gets more time.
    const over = Date.now() - closingSince > (held.size ? 60000 : waitMs);
    if ((!captures.busy && !jobs.busy && !held.size) || over) process.exit(0);
  }, 100);
}
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, shutdown);
listenToDesktop(() => shutdown('quit'));
// With the terminal gone, printing fails; that mustn't cut the shutdown short.
for (const out of [process.stdout, process.stderr]) out.on('error', () => {});
