import http from 'node:http';
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { ROOT, OWN_TOOLS, DATA_DIR, PROJECTS_DIR, getConfig, updateConfig, usePreset, addPreset, deletePreset } from './config.js';
import { SAFE_HEADERS, isJson, refuse } from './guard.js';
import { saveJson } from './save.js';
import { JobManager, pushLog } from './jobs.js';
import { portTaken, runningState } from './already-running.js';
import { Captures } from './capture.js';
import { probe, readLoudness, loudnessJob, remuxArgs, cutArgs, replaceFile, sendFile } from './media.js';
import { muxerOf } from './encode.js';
import { coverPath, exportArgs, keepCover, needsPreparing, prepareSet, shapeFilters, tidyCovers } from './extras.js';
import { forgetStart, rememberStart, startOf } from './recordings.js';
import { channelName, parseTime, fillTemplate, fileSafe, formatBytes, shortVersion } from '../public/js/time.js';
import { asOneFile, CLIP_MAX, cleanExtras, fullShowName, shapeOf } from '../public/js/extras.js';
import { cleanExport, DEFAULT_EXPORT, extOf, withExt } from '../public/js/formats.js';
import { themesCss } from '../public/js/themes.js';
import { checkTools, findCard } from './tools.js';
import { builtIn, downloaded, install, newer, newest, updatedDirs, UPDATES, useBuiltIn } from './updates.js';
import { AppUpdate, changesIn } from './app-update.js';
import { isLive, Watch } from './watch.js';
import { captureNews } from './notify.js';
import { downloadArgs, downloadProgress, lookUp, ytdlpEnv } from './ytdlp.js';
import { nearestFolder, pickFolder, pickImage, pickVideo } from './pick-folder.js';
import { isVideoFile, linkTo, openArgs, planFor, sameFile, VIDEO_EXTS } from './open-video.js';
import { inDesktop, listenToDesktop, pickInDesktop, tellDesktop } from './desktop.js';
import { siteInfo, checkSite, planEpisode, writeEpisode, buildJobs, publish, isImagePath } from './site.js';
import { bundledDirs, bundledTool, expandHome, extendedPath, joinCommands, makeFolderCommand, onlyFromPath, openPath, pathKey, platformInfo, quoteArg, samePath } from './platform.js';

const PORT = Number(process.env.PORT) || 4545;
const HOST = '127.0.0.1';
const PUBLIC_DIR = path.join(ROOT, 'public');
const PLATFORM = platformInfo();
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
jobs.on('job', (job) => broadcast('job', job));
jobs.on('jobs', (list) => broadcast('jobs', list));
captures.on('state', (state) => broadcast('capture', state));
captures.on('list', (list) => broadcast('captures', list));

// The app window asks before quitting while something runs.
let publishing = false;
let lastStatus = '';
function tellStatus() {
  const working = jobs.list().some((j) => ['queued', 'running'].includes(j.status) && j.type !== 'loudness');
  const s = { type: 'status', capturing: captures.busy, working, publishing, watching: watch.active };
  if (JSON.stringify(s) !== lastStatus) tellDesktop(s);
  lastStatus = JSON.stringify(s);
}
if (inDesktop) for (const [from, event] of [[jobs, 'job'], [jobs, 'jobs'], [captures, 'state']]) from.on(event, () => setImmediate(tellStatus));

const newsOf = captureNews();
captures.on('state', (state) => {
  const news = newsOf(state);
  if (news && getConfig().notify && !closing) notify({ ...news, id: state.id });
});
/** A message on the screen: from the app window, or from the page in a browser. */
function notify(news) {
  if (inDesktop) tellDesktop({ type: 'notify', ...news }); else broadcast('notify', news);
}

const watch = new Watch({
  get: () => (getConfig().oneStream ? { on: false, list: [] } : getConfig().watch),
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
  if (publishing) return 'The Episode Page is being published. KandiCUT can restart once that\'s done.';
  if (updating) return 'One of the tools is being updated. KandiCUT can restart once that\'s done.';
  return '';
}
const appUpdate = new AppUpdate({
  root: inDesktop ? ROOT : '', // in a browser there's no window to restart
  version: VERSION,
  dataDir: DATA_DIR,
  wanted: () => getConfig().appUpdates,
  busy: appBusy,
  swap: (plan) => tellDesktop({ type: 'swap', ...plan }),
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
const draftPath = (vol) => {
  if (!Number.isInteger(vol) || vol < 1 || vol > 99999) throw new HttpError(400, 'Bad Vol');
  return path.join(DATA_DIR, 'episodes', `vol-${vol}.json`);
};

// Cover images the user chose (picker or a saved draft). The preview route
// serves only these, never an arbitrary file a web page asks for.
const pickedImages = new Set();
function isChosenImage(p) {
  if (!isImagePath(p)) return false;
  if (pickedImages.has(pathKey(p))) return true;
  let drafts = [];
  try { drafts = fs.readdirSync(path.join(DATA_DIR, 'episodes')).filter((f) => f.endsWith('.json')); } catch { /* none yet */ }
  return drafts.some((f) => {
    try {
      const cover = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'episodes', f), 'utf8')).coverPath;
      return Boolean(cover) && samePath(cover, p);
    } catch { return false; } // not readable: the others still count
  });
}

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

/** Check a folder setting: a full path we can create. Empty is allowed when `optional`. */
function checkFolder(value, label, { optional = false } = {}) {
  const dir = expandHome(value);
  if (!dir && optional) return;
  if (!path.isAbsolute(dir)) throw new HttpError(400, `The ${label} must be a full path, like ${getConfig().outputDir}`);
  try {
    fs.mkdirSync(dir, { recursive: true });
  } catch (err) {
    throw new HttpError(400, `Can't use ${dir} as the ${label}: ${err.message}`);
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

/** The recordings folder, plus the Exports Folder when it's a different one. */
function listFiles() {
  const dir = outDir();
  const rec = listDir(dir);
  const separate = !samePath(setsDir(), dir);
  return { dir, exists: rec.exists, files: rec.files, setsDir: setsDir(), setsSeparate: separate, setFiles: listDir(setsDir(), isSet).files };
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
    .then((info) => {
      checkFree(); // again: Convert may have been clicked twice meanwhile
      return jobs.add({
        type: 'remux',
        label: `Convert ${name} → ${outName}`,
        file: name,
        bin: cfg.ffmpegPath,
        args: remuxArgs(input, `${output}.tmp`, true),
        duration: info.duration,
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

/** Download a finished video as the recording of this event. It's made in a folder of its own, so nothing half-done shows up. */
function queueDownload(cfg, { link, title, wentLive, event, stage, overwrite }) {
  const base = fillTemplate(cfg.captureName, { event, artist: '' });
  const name = safeFileName(stage ? `${base} - ${stage}` : base, '.mp4');
  const target = resolveMedia(name);
  if (jobs.writing(target)) throw new HttpError(409, `${name} is being made right now`);
  if (fs.existsSync(target) && !overwrite) throw new HttpError(409, `${name} already exists`);
  fs.mkdirSync(outDir(), { recursive: true });
  if (closing) throw new HttpError(503, 'The app is closing.');
  const work = fs.mkdtempSync(path.join(outDir(), '.kandicut-download-'));
  return jobs.add({
    type: 'download',
    label: `Download ${title || link} → ${name}`,
    file: name,
    bin: cfg.ytdlpPath,
    args: downloadArgs({ ...cfg, quality: cfg.videoQuality }, link),
    cwd: work,
    env: ytdlpEnv(),
    beside: true,
    target,
    onStdout: downloadProgress((line, job) => pushLog(job.log, line)),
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

/** A video anywhere on this computer that you chose: { file, st, info, plan, recording }. `recording` is its name if it can be cut right away. */
async function lookAtVideo(body) {
  const file = expandHome(String(body.path || '').trim().replace(/^"(.*)"$/, '$1')); // Windows' Copy as Path puts quotes around it
  if (!path.isAbsolute(file)) throw new HttpError(400, 'Type the full path of the video, or use Browse…');
  let st;
  try { st = fs.statSync(file); } catch { throw new HttpError(404, "That file isn't there. Check the path, or use Browse…"); }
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
      return { event: String(episode ?? ''), ...project }; // saved before 3.0: a Vol number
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
    const label = String(s.name || `Set ${i + 1}`);
    if (!Number.isFinite(start) || !Number.isFinite(end)) throw new HttpError(400, `${label}: invalid start/end time`);
    if (end <= start) throw new HttpError(400, `${label}: end must be after start`);
    if (duration && start >= duration) throw new HttpError(400, `${label}: starts after the video ends`);
    return { name: label, start, end, filename: setFileName(s.filename, ext) };
  });
}

/** The options for one set in the format in use, with everything that's added to it. `more`: what prepareSet found out. */
function encodeSet(cfg, info, set, tags, more = {}) {
  try { return exportArgs({ exportAs: cfg.exportAs, extras: cfg.extras, info, length: set.end - (more.start ?? set.start), gpu: tools?.gpu, tags, ...more }); } catch (err) { throw new HttpError(400, err.message); }
}

/** What to export: a file per set, or one with all of them. */
function setsToExport(cfg, body, duration) {
  const ext = extOf(cfg.exportAs);
  const sets = validateSegments(body.segments, duration, ext).map((s) => ({ ...s, end: Math.min(s.end, duration || s.end) }));
  if (!cfg.extras.oneFile) return sets;
  return [asOneFile(sets, setFileName(fullShowName(cfg.captureName, String(body.event ?? '').slice(0, 200)), ext))];
}

/** The details that go in a file. */
function tagsFor(set, i, all, event, startedAt) {
  const artist = set.chapters ? '' : set.name;
  return { title: [artist, event].filter(Boolean).join(' - '), artist: artist || event, album: event, ...(all.length > 1 ? { track: `${i + 1}/${all.length}` } : {}), ...(startedAt ? { date: new Date(startedAt).toLocaleDateString('sv') } : {}) };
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

function beginCapture(cfg, { stage = '', tool, link, fileName, retrySeconds = cfg.retrySeconds, overwrite = false, startAt = null, stopAt = null }) {
  return captures.start({
    stage,
    tool,
    quality: tool === 'yt-dlp' ? cfg.videoQuality : cfg.streamQuality,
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
      try { rememberStart(state.path, { startedAt: state.recordingSince, drops: state.drops.filter((d) => d.seconds !== null).map(({ at, seconds }) => ({ at, seconds })) }); } catch (err) { console.error(`Couldn't save when ${state.file} started: ${err.message}`); }
    },
    onEnd: (state) => {
      watch.ended(state);
      if (closing || !state.bytes || !getConfig().autoRemux) return;
      queueRemux(state.file, overwrite).catch((err) => broadcast('notice', { level: 'error', text: `Auto-convert failed: ${err.message}` }));
    },
  });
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
  const mine = own && (name === 'yt-dlp' ? cfg.ytdlpPath : cfg.streamlinkPath) === name;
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
  'GET /api/state': () => ({ config: getConfig(), platform: PLATFORM, version: VERSION, tools, captures: captures.list(), watching: watch.list(), updates: toolUpdates(), app: appUpdate.status(), jobs: jobs.list(), ...listFiles() }),

  'POST /api/tools/check': async (req) => refreshTools({ autoFix: Boolean((await readJson(req)).autoFix) }),

  'POST /api/notify/try': () => { notify({ id: 'try', title: 'Recording Started', body: 'This is how KandiCUT tells you.' }); return { ok: true }; },

  /** A new KandiCUT: look for one, get it, and restart into it. Each only when you click, apart from looking every hour. */
  'GET /api/app': () => appUpdate.status(),
  /** What's new in the version that's running. Works offline. */
  'GET /api/news': () => ({ version: VERSION, news: changesIn(VERSION, fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8')) }),
  'POST /api/app/check': () => appUpdate.check().catch((err) => { throw new HttpError(502, err.message); }),
  'POST /api/app/update': () => appUpdate.start(),
  'POST /api/app/cancel': () => appUpdate.cancel(),
  'POST /api/app/restart': () => { try { return appUpdate.restart(); } catch (err) { throw new HttpError(409, err.message); } },
  'POST /api/app/seen': () => { appUpdate.is.last = null; return { ok: true }; },

  /** Is there a newer streamlink or yt-dlp? Asks github.com or pypi.org, only when you click. */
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
    if ('sitePath' in patch && expandHome(patch.sitePath) && !path.isAbsolute(expandHome(patch.sitePath))) {
      throw new HttpError(400, `The website folder must be a full path, like ${PLATFORM.examples.site}`);
    }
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
    const job = jobs.add({
      type: 'open',
      label: `Get ${path.basename(file)} ready to cut`,
      file: name,
      bin: cfg.ffmpegPath,
      args: openArgs({ input: file, output: `${target}.tmp`, info, plan, gpu: tools?.gpu }),
      duration: info.duration,
      ...viaTemp(target, false),
    });
    forgetStart(target);
    return { file: name, job: job.id };
  },

  // ---- episode page for the website ----
  'GET /api/site/info': () => siteInfo(getConfig().sitePath),

  'GET /api/site/image': (req, url, res) => {
    const p = url.searchParams.get('path');
    if (!isChosenImage(p)) throw new HttpError(403, 'Only the cover image you picked can be previewed');
    sendFile(req, res, p);
    return SENT;
  },

  'GET /api/site/draft': (req, url) => {
    const file = draftPath(Number(url.searchParams.get('vol')));
    if (!fs.existsSync(file)) return { draft: null };
    // One that can't be read is an error, not "none": the page would save an empty one over it.
    try { return { draft: JSON.parse(fs.readFileSync(file, 'utf8')) }; } catch (err) { throw new HttpError(500, `Couldn't read the saved episode ${path.basename(file)}: ${err.message}`); }
  },

  'PUT /api/site/draft': async (req) => {
    const ep = await readJson(req);
    const file = draftPath(Number(ep.vol));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    saveJson(file, { ...ep, savedAt: Date.now() });
    return { ok: true };
  },

  'POST /api/site/preview': async (req) => {
    const ep = await readJson(req);
    const plan = planEpisode(getConfig().sitePath, ep);
    return { ...plan, changes: plan.changes.map(({ abs, before, ...c }) => c) };
  },

  'POST /api/site/write': async (req) => {
    const { episode, overwrite } = await readJson(req);
    const sitePath = getConfig().sitePath;
    const plan = planEpisode(sitePath, episode);
    const replacing = plan.changes.filter((c) => c.kind === 'replace').map((c) => c.path);
    if (replacing.length && !overwrite) throw new HttpError(409, `Already exists: ${replacing.join(', ')}`);
    writeEpisode(sitePath, episode);
    return { written: plan.changes.map((c) => `${c.kind === 'update' ? 'updated' : 'wrote'} ${c.path}`), warnings: plan.warnings };
  },

  'POST /api/site/build': async (req) => {
    const { vol } = await readJson(req);
    const sitePath = getConfig().sitePath;
    checkSite(sitePath);
    if (!fs.existsSync(path.join(sitePath, 'src', 'episodes', `vol-${Number(vol)}.md`))) throw new HttpError(400, `Write vol-${vol}.md first`);
    return buildJobs(sitePath, Number(vol)).map((spec) => jobs.add(spec));
  },

  'POST /api/site/publish': async (req) => {
    const { episode } = await readJson(req);
    const sitePath = getConfig().sitePath;
    const plan = planEpisode(sitePath, episode);
    // Only publish what's on disk now, and only if it matches this page.
    const stale = plan.changes.filter((c) => c.content !== undefined && (!fs.existsSync(c.abs) || fs.readFileSync(c.abs, 'utf8') !== c.content));
    if (stale.length) throw new HttpError(409, `Press “Write Files” first. Not written yet or changed since: ${stale.map((c) => c.path).join(', ')}`);
    if (publishing) throw new HttpError(409, 'Already publishing.');
    if (closing) throw new HttpError(503, 'The app is closing.');
    publishing = true;
    tellStatus();
    try { return await publish(sitePath, Number(episode.vol), episode.airDate); } finally { publishing = false; tellStatus(); }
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

  'GET /api/space': async () => ({ recordings: await freeSpace(outDir()), sets: await freeSpace(setsDir()) }),

  /** When a recording started, for finding set times in it. */
  'GET /api/recording': (req, url) => startOf(existingMedia(url.searchParams.get('file'))),

  /** Delete a recording or an exported set. The page asks for confirmation first. */
  'POST /api/files/delete': async (req) => {
    const { folder, name, confirm } = await readJson(req);
    if (confirm !== true) throw new HttpError(400, 'Deleting needs confirmation');
    const dir = folder === 'sets' ? setsDir() : outDir();
    const file = resolveIn(dir, name);
    if (!(folder === 'sets' ? isSet : isVideo)(name)) throw new HttpError(400, 'Only recordings and sets can be deleted here');
    if (!fs.existsSync(file)) throw new HttpError(404, `${name} is already gone`);
    if (captures.busy && samePath(dir, outDir()) && captures.writing(name)) throw new HttpError(409, `${name} is being recorded right now. Stop the capture first.`);
    const busy = jobs.list().find((j) => ['queued', 'running'].includes(j.status)
      && ((j.file === name && samePath(dir, outDir())) || [j.output, j.target].some((o) => o && samePath(o, file))));
    if (busy) throw new HttpError(409, `${name} is in use by a job (${busy.label}). Wait for it or cancel it first.`);
    try {
      fs.unlinkSync(file);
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
    const tool = body.tool === 'yt-dlp' ? 'yt-dlp' : 'streamlink';
    const link = String(body.channelUrl || cfg.channelUrl || '').trim();
    if (!/^https?:\/\/\S{1,2000}$/i.test(link)) throw new HttpError(400, 'Enter the link of the stream, starting with https://');
    const stage = fileSafe(body.stage || '').slice(0, 60);
    const startAt = moment(body.startAt, 'start time');
    const stopAt = moment(body.stopAt, 'stop time');
    if (stopAt !== null && stopAt <= Math.max(Date.now(), startAt ?? 0)) throw new HttpError(400, startAt ? 'The stop time has to be after the start time, and still to come' : 'The stop time is already over');
    // yt-dlp does both: a live stream is recorded, a finished video downloaded.
    if (tool === 'yt-dlp' && !captures.recording(link)) {
      const { kind, title, wentLive } = await lookUp(cfg, link).catch((err) => { throw new HttpError(400, err.message); });
      cfg = getConfig(); // that can take a while, and Settings may have been saved meanwhile
      if (kind === 'video') return { download: queueDownload(cfg, { link, title, wentLive, event, stage, overwrite: Boolean(body.overwrite) }) };
    }
    const running = captures.recording(link);
    if (running) throw new HttpError(409, `That stream is being recorded right now (${running.state.file}).`);
    const base = fillTemplate(cfg.captureName, { event, artist: '' });
    const fileName = safeFileName(stage ? `${base} - ${stage}` : base, '.ts');
    if (captures.writing(fileName)) throw new HttpError(409, `${fileName} is being recorded right now. Give this stream a stage name of its own.`);
    const using = jobs.list().find((j) => ['queued', 'running'].includes(j.status) && j.file === fileName);
    if (using) throw new HttpError(409, `${fileName} is in use by a job (${using.label}). Wait for it or cancel it first.`);
    fs.mkdirSync(outDir(), { recursive: true });
    const old = wouldReplace(cfg, fileName);
    if (old.length && !body.overwrite) throw new HttpError(409, `${old.join(' and ')} already exist${old.length > 1 ? '' : 's'}`);
    return beginCapture(cfg, { stage, tool, link, fileName, retrySeconds: Math.min(3600, Math.max(1, Math.round(Number(body.retrySeconds)) || cfg.retrySeconds)), overwrite: Boolean(body.overwrite), startAt, stopAt });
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
    const lines = segs.map((s, i) =>
      [bundledTool(cfg.ffmpegPath, ROOT), ...cutArgs({ input, output: path.join(dir, s.filename), start: s.start, end: s.end, overwrite: false, forDisplay: true, encode: encodeSet(cfg, info, s, tagsFor(s, i, segs, event)) })]
        .map((a) => quoteArg(a)).join(' '));
    if (!fs.existsSync(dir)) lines.unshift(makeFolderCommand(dir)); // ffmpeg won't make it
    // These need a look at the recording first, which a line to paste can't do.
    const left = [cfg.extras.level && 'the same loudness', cfg.extras.oneFile && 'chapters'].filter(Boolean);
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
      if (samePath(target, outDir()) && s.filename.toLowerCase() === body.source.toLowerCase()) throw new HttpError(400, `${s.name} would overwrite the source video`);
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
      let chaptersFile = null;
      return jobs.add({
        type: 'cut',
        label: `${s.name} → ${s.filename}`,
        file: body.source,
        bin: cfg.ffmpegPath,
        args: cut(s.start, s.encode),
        duration: s.end - s.start,
        ...(needsPreparing(cfg.exportAs, cfg.extras, s, input) ? {
          share: !cfg.extras.level ? 0.02 : ['original', 'aac'].includes(cfg.exportAs.format) || !info.video ? 0.4 : 0.1,
          prepare: async (run) => {
            const more = await prepareSet({ run, cfg, input, set: s, exportAs: cfg.exportAs, extras: cfg.extras, info });
            chaptersFile = more.chaptersFile;
            return cut(more.start, encodeSet(cfg, info, s, s.tags, more));
          },
          cleanup: () => { if (chaptersFile) fs.rmSync(chaptersFile, { force: true }); },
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
    if (samePath(target, input)) throw new HttpError(400, 'That name is the recording itself. Type another one.');
    if (jobs.writing(target)) throw new HttpError(409, `${name} is being made right now.`);
    if (fs.existsSync(target) && !body.overwrite) throw new HttpError(409, `${name} already exists`);
    fs.mkdirSync(setsDir(), { recursive: true });
    const shape = shapeOf(body.shape);
    const at = Number(body.at);
    const event = fileSafe(body.event).slice(0, 200);
    const artist = String(body.artist ?? '').trim().slice(0, 200);
    const encode = exportArgs({
      exportAs: { ...DEFAULT_EXPORT, format: 'h264', quality: 'high' }, extras: cleanExtras({ details: cfg.extras.details }), info, length: end - start, gpu: tools?.gpu,
      tags: { title: [artist, event].filter(Boolean).join(' - '), artist },
      first: shapeFilters(shape.id, info.video, { at: Number.isFinite(at) ? Math.min(1, Math.max(0, at)) : 0.5, whole: body.whole === true }),
    });
    const temp = viaTemp(target, Boolean(body.overwrite));
    return jobs.add({ type: 'clip', label: `Clip → ${name}`, file: body.source, bin: cfg.ffmpegPath, args: cutArgs({ input, output: temp.output, start, end, overwrite: true, format: 'mp4', encode }), duration: end - start, ...temp });
  },

  'POST /api/jobs/clear': () => { jobs.clearFinished(); return { ok: true }; },
};

async function handle(req, res) {
  for (const [name, value] of Object.entries(SAFE_HEADERS)) res.setHeader(name, value);
  const no = refuse(req, PORT);
  if (no) return send(res, no.status, { error: no.error });
  const url = new URL(req.url, `http://localhost:${PORT}`);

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
      send(res, err.status || 500, { error: err.message });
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
    const file = path.resolve(PUBLIC_DIR, rel);
    if (!file.startsWith(PUBLIC_DIR + path.sep)) return res.writeHead(403).end();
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
  watch.refresh();
  appUpdate.begin();
  // In the app they're checked once the page is up: on a hard disk, all of them starting at once would hold it back.
  const quiet = inDesktop ? Promise.race([firstPage.then(() => new Promise((r) => setTimeout(r, 700))), new Promise((r) => setTimeout(r, 15000))]) : Promise.resolve();
  quiet.then(() => closing || refreshTools({ autoFix: true })).catch((err) => console.error('Tool check failed:', err.message));
  if (process.argv.includes('--open')) openBrowser(link);
  tellDesktop({ type: 'ready' });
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
    const over = Date.now() - closingSince > (publishing ? 60000 : waitMs);
    if ((!captures.busy && !jobs.busy && !publishing) || over) process.exit(0);
  }, 100);
}
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, shutdown);
listenToDesktop(() => shutdown('quit'));
// With the terminal gone, printing fails; that mustn't cut the shutdown short.
for (const out of [process.stdout, process.stderr]) out.on('error', () => {});
