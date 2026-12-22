import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { ROOT, DATA_DIR, PROJECTS_DIR, getConfig, updateConfig } from './config.js';
import { JobManager, quoteArg } from './jobs.js';
import { Capture } from './capture.js';
import { probe, readLoudness, loudnessJob, remuxArgs, cutArgs, sendFile } from './media.js';
import { parseTime, fillTemplate, episodeFolderName, matchesEpisodeFolder } from '../public/js/time.js';
import { checkTools } from './tools.js';
import { pickFolder, pickImage } from './pick-folder.js';
import { siteInfo, checkSite, planEpisode, writeEpisode, buildJobs, publish, isImagePath } from './site.js';
import { listStreams } from './streams.js';

const PORT = Number(process.env.PORT) || 4545;
const HOST = '127.0.0.1';
const PUBLIC_DIR = path.join(ROOT, 'public');

const jobs = new JobManager();
const capture = new Capture();
const clients = new Set();

function broadcast(event, data) {
  const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of clients) res.write(msg);
}
jobs.on('job', (job) => broadcast('job', job));
jobs.on('jobs', (list) => broadcast('jobs', list));
capture.on('state', (state) => broadcast('capture', state));

let tools = null;
async function refreshTools(opts) {
  tools = await checkTools(opts);
  for (const n of tools.notes) console.log(n);
  broadcast('tools', tools);
  return tools;
}

// ---- helpers -----------------------------------------------------------------

const SENT = Symbol('response already sent');
const draftPath = (vol) => path.join(DATA_DIR, 'episodes', `vol-${vol}.json`);

// Cover images the user chose (picker or a saved draft). The preview route
// serves only these, never an arbitrary file a web page asks for.
const pickedImages = new Set();
const imageKey = (p) => path.resolve(String(p)).toLowerCase();
function isChosenImage(p) {
  if (!isImagePath(p)) return false;
  if (pickedImages.has(imageKey(p))) return true;
  try {
    for (const f of fs.readdirSync(path.join(DATA_DIR, 'episodes'))) {
      if (!f.endsWith('.json')) continue;
      const cover = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'episodes', f), 'utf8')).coverPath;
      if (cover && imageKey(cover) === imageKey(p)) return true;
    }
  } catch { /* no drafts yet */ }
  return false;
}

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function outDir() {
  return getConfig().outputDir;
}

/** Where exported sets go: their own folder (e.g. a MEGA sync folder) or the recordings folder. */
function setsDir() {
  return getConfig().setsDir || outDir();
}

/**
 * The folder for one Vol's sets. With a Sets Folder and an Episode Folder
 * template, each Vol gets its own folder inside it (like F:\MNLVODs\
 * Discord_Music_Night_LIVE_Vol_051). An existing folder for the Vol is reused,
 * whatever its zero padding. Returns { dir, exists }.
 */
function setsDirFor(episode, { required = false } = {}) {
  const cfg = getConfig();
  const template = String(cfg.episodeFolder || '').trim();
  if (!cfg.setsDir || !template) return { dir: setsDir(), exists: fs.existsSync(setsDir()), perEpisode: false };
  const ep = String(episode ?? '').trim();
  if (!/^[\w-]+$/.test(ep)) {
    if (required) throw new HttpError(400, 'Enter the Vol # first: sets go in that Vol\'s folder.');
    return { dir: null, exists: false, perEpisode: true };
  }
  let names = [];
  try { names = fs.readdirSync(cfg.setsDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name); } catch { /* not there yet */ }
  const found = names.find((n) => matchesEpisodeFolder(n, template, ep));
  const name = found || episodeFolderName(template, ep);
  if (!name || path.basename(name) !== name || name.startsWith('.')) throw new HttpError(400, `Bad Episode Folder name: ${name}`);
  return { dir: path.join(cfg.setsDir, name), exists: Boolean(found), perEpisode: true };
}

const sameDir = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();

/** Resolve a bare file name inside a folder. Rejects anything that tries to escape it. */
function resolveIn(dir, name) {
  const base = path.basename(String(name || ''));
  if (!base || base !== name || base.startsWith('.') || /[\\/:]/.test(base)) throw new HttpError(400, `Bad file name: ${name}`);
  return path.join(dir, base);
}

/** Resolve a bare file name inside the recordings folder. */
function resolveMedia(name) {
  return resolveIn(outDir(), name);
}

/** The same, for a file that has to be there (404 instead of an ffprobe error). */
function existingMedia(name) {
  const file = resolveMedia(name);
  if (!fs.existsSync(file)) throw new HttpError(404, `${name} not found in the recordings folder`);
  return file;
}

/** Check a folder setting: a full path we can create. Empty is allowed when `optional`. */
function checkFolder(value, label, { optional = false } = {}) {
  const dir = String(value ?? '').trim();
  if (!dir && optional) return;
  if (!path.isAbsolute(dir)) throw new HttpError(400, `The ${label} must be a full path, like C:\\streamlink-output`);
  try {
    fs.mkdirSync(dir, { recursive: true });
  } catch (err) {
    throw new HttpError(400, `Can't use ${dir} as the ${label}: ${err.message}`);
  }
}

function safeFileName(name, ext = '.mp4') {
  let n = String(name || '').trim().replace(/[<>:"/\\|?*\x00-\x1f]/g, '_');
  if (!n) throw new HttpError(400, 'Missing file name');
  if (!n.toLowerCase().endsWith(ext)) n += ext;
  return n;
}

async function readJson(req) {
  if (!String(req.headers['content-type'] || '').includes('application/json')) {
    throw new HttpError(415, 'Expected JSON');
  }
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 2e6) throw new HttpError(413, 'Too large');
  }
  try { return body ? JSON.parse(body) : {}; } catch { throw new HttpError(400, 'Invalid JSON'); }
}

function send(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

function listDir(dir) {
  let names = [];
  try { names = fs.readdirSync(dir); } catch { return { exists: false, files: [] }; }
  const files = [];
  for (const name of names) {
    if (!/\.(ts|mp4|mkv)$/i.test(name)) continue;
    try {
      const st = fs.statSync(path.join(dir, name));
      if (st.isFile()) files.push({ name, size: st.size, mtime: st.mtimeMs, created: st.birthtimeMs || st.mtimeMs });
    } catch { /* vanished */ }
  }
  files.sort((a, b) => b.mtime - a.mtime);
  return { exists: true, files };
}

/** The recordings folder, plus the sets folder for one Vol when it's a different folder. */
function listFiles(setsEp) {
  const dir = outDir();
  const rec = listDir(dir);
  const target = setsDirFor(setsEp);
  const separate = !target.dir || !sameDir(target.dir, dir);
  const sets = separate && target.dir ? listDir(target.dir) : null;
  return {
    dir, exists: rec.exists, files: rec.files,
    setsDir: target.dir, setsEp: String(setsEp ?? ''), setsFolderExists: target.exists, setsPerEpisode: target.perEpisode,
    setFiles: separate ? (sets?.files || []) : rec.files, setsSeparate: separate,
  };
}

function queueRemux(name, overwrite = false) {
  const cfg = getConfig();
  const input = resolveMedia(name);
  if (!fs.existsSync(input)) throw new HttpError(404, `${name} not found`);
  const outName = name.replace(/\.[^.]+$/, '') + '.mp4';
  if (outName === name) throw new HttpError(400, 'That file is already an .mp4');
  const output = resolveMedia(outName);
  const outputExisted = fs.existsSync(output);
  if (outputExisted && !overwrite) throw new HttpError(409, `${outName} already exists`);
  // Duration lets the job show progress; ffprobe on a .ts can be slow to answer, so don't block on failure.
  return probe(cfg.ffprobePath, input)
    .catch(() => ({ duration: 0 }))
    .then((info) => jobs.add({
      type: 'remux',
      label: `Convert ${name} → ${outName}`,
      file: name,
      bin: cfg.ffmpegPath,
      args: remuxArgs(input, output, overwrite),
      duration: info.duration,
      output,
      outputExisted,
    }));
}

function projectPath(source) {
  return path.join(PROJECTS_DIR, path.basename(source).replace(/[^\w.-]/g, '_') + '.json');
}

function readProject(source) {
  try { return JSON.parse(fs.readFileSync(projectPath(source), 'utf8')); } catch { return null; }
}

function validateSegments(segments, duration) {
  if (!Array.isArray(segments) || !segments.length) throw new HttpError(400, 'No sets to export');
  return segments.map((s, i) => {
    const start = parseTime(s.start);
    const end = parseTime(s.end);
    const label = s.name || `Set ${i + 1}`;
    if (!Number.isFinite(start) || !Number.isFinite(end)) throw new HttpError(400, `${label}: invalid start/end time`);
    if (end <= start) throw new HttpError(400, `${label}: end must be after start`);
    if (duration && start >= duration) throw new HttpError(400, `${label}: starts after the video ends`);
    return { name: label, start, end, filename: safeFileName(s.filename) };
  });
}

// ---- routes ------------------------------------------------------------------

const routes = {
  'GET /api/state': (req, url) => ({ config: getConfig(), tools, capture: capture.snapshot(), jobs: jobs.list(), ...listFiles(url.searchParams.get('setsEp')) }),

  'POST /api/tools/check': async (req) => refreshTools({ autoFix: Boolean((await readJson(req)).autoFix) }),

  'PUT /api/config': async (req) => {
    const patch = await readJson(req);
    if ('outputDir' in patch) {
      checkFolder(patch.outputDir, 'recordings folder');
      if (!sameDir(String(patch.outputDir).trim(), outDir()) && capture.busy) throw new HttpError(409, 'Stop the capture before changing the recordings folder.');
    }
    if ('setsDir' in patch) checkFolder(patch.setsDir, 'sets folder', { optional: true });
    if ('episodeFolder' in patch) {
      const t = String(patch.episodeFolder ?? '').trim();
      if (/[\\/:*?"<>|]/.test(t) || t.startsWith('.')) throw new HttpError(400, 'The Episode Folder must be a plain folder name (no \\ / : * ? " < > |)');
      if (t && !/\{ep3?\}/.test(t)) throw new HttpError(400, 'The Episode Folder needs {ep} or {ep3} in it, so each Vol gets its own folder');
    }
    if ('sitePath' in patch && String(patch.sitePath ?? '').trim() && !path.isAbsolute(String(patch.sitePath).trim())) {
      throw new HttpError(400, 'The website folder must be a full path, like F:\\websites\\edcmnl-site');
    }
    return updateConfig(patch);
  },

  'GET /api/streams': (req, url) => {
    const channel = String(url.searchParams.get('url') || '').trim();
    if (!/^https?:\/\//i.test(channel)) throw new HttpError(400, 'Enter the channel URL first');
    return listStreams(getConfig().streamlinkPath, channel);
  },

  'POST /api/pick-folder': async (req) => {
    const body = await readJson(req);
    return { path: await pickFolder(body.start || outDir()) };
  },

  'POST /api/pick-image': async (req) => {
    const body = await readJson(req);
    const picked = await pickImage(body.start || '');
    if (picked) pickedImages.add(imageKey(picked));
    return { path: picked };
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
    const vol = Number(url.searchParams.get('vol'));
    if (!Number.isInteger(vol)) throw new HttpError(400, 'Bad Vol');
    try { return { draft: JSON.parse(fs.readFileSync(draftPath(vol), 'utf8')) }; } catch { return { draft: null }; }
  },

  'PUT /api/site/draft': async (req) => {
    const ep = await readJson(req);
    const vol = Number(ep.vol);
    if (!Number.isInteger(vol) || vol < 1) throw new HttpError(400, 'Bad Vol');
    fs.mkdirSync(path.dirname(draftPath(vol)), { recursive: true });
    fs.writeFileSync(draftPath(vol), JSON.stringify({ ...ep, savedAt: Date.now() }, null, 2) + '\n');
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
    if (stale.length) throw new HttpError(409, `Press "Write files" first. Not written yet or changed since: ${stale.map((c) => c.path).join(', ')}`);
    return publish(sitePath, Number(episode.vol), episode.airDate);
  },

  'GET /api/files': (req, url) => listFiles(url.searchParams.get('setsEp')),

  /** Delete a recording or an exported set. The page asks for confirmation first. */
  'POST /api/files/delete': async (req) => {
    const { folder, name, confirm, episode } = await readJson(req);
    if (confirm !== true) throw new HttpError(400, 'Deleting needs confirmation');
    const dir = folder === 'sets' ? setsDirFor(episode, { required: true }).dir : outDir();
    const file = resolveIn(dir, name);
    if (!/\.(ts|mp4|mkv)$/i.test(name)) throw new HttpError(400, 'Only video files can be deleted here');
    if (!fs.existsSync(file)) throw new HttpError(404, `${name} is already gone`);
    if (capture.busy && sameDir(dir, outDir()) && capture.snapshot().file === name) throw new HttpError(409, `${name} is being recorded right now. Stop the capture first.`);
    const busy = jobs.list().find((j) => ['queued', 'running'].includes(j.status)
      && ((j.file === name && sameDir(dir, outDir())) || [j.output, j.target].some((o) => o && path.resolve(o).toLowerCase() === path.resolve(file).toLowerCase())));
    if (busy) throw new HttpError(409, `${name} is in use by a job (${busy.label}). Wait for it or cancel it first.`);
    try {
      fs.unlinkSync(file);
    } catch (err) {
      throw new HttpError(500, `Couldn't delete ${name}: ${err.code === 'EBUSY' || err.code === 'EPERM' ? 'another program has it open' : err.message}`);
    }
    return { deleted: name };
  },

  'POST /api/open-folder': async (req) => {
    const { folder, episode } = await readJson(req);
    const dir = folder === 'sets' ? setsDirFor(episode, { required: true }).dir : outDir();
    fs.mkdirSync(dir, { recursive: true });
    spawn(process.platform === 'win32' ? 'explorer.exe' : 'xdg-open', [dir], { detached: true, stdio: 'ignore' }).unref();
    return { ok: true };
  },

  'POST /api/capture/start': async (req) => {
    const body = await readJson(req);
    const cfg = getConfig();
    const ep = String(body.episode ?? '').trim();
    if (!/^[\w-]+$/.test(ep)) throw new HttpError(400, 'Enter an episode number');
    if (capture.busy) throw new HttpError(409, `A capture is already running (${capture.snapshot().file}). Stop it first.`);
    const fileName = safeFileName(fillTemplate(cfg.captureName, { episode: ep, name: '' }), '.ts');
    const outPath = resolveMedia(fileName);
    fs.mkdirSync(outDir(), { recursive: true });
    if (fs.existsSync(outPath) && !body.overwrite) throw new HttpError(409, `${fileName} already exists`);
    capture.start({
      bin: cfg.streamlinkPath,
      url: body.channelUrl || cfg.channelUrl,
      quality: body.quality || cfg.quality,
      retrySeconds: body.retrySeconds || cfg.retrySeconds,
      outPath,
      fileName,
      force: Boolean(body.overwrite),
      onEnd: (state) => {
        if (!state.bytes || !getConfig().autoRemux) return;
        queueRemux(state.file, true).catch((err) => broadcast('notice', { level: 'error', text: `Auto-convert failed: ${err.message}` }));
      },
    });
    return capture.snapshot();
  },

  'POST /api/capture/stop': () => ({ stopped: capture.stop() }),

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
    return { data: readLoudness(file, getConfig().dingHz) };
  },

  'POST /api/loudness': async (req) => {
    const body = await readJson(req);
    const file = existingMedia(body.file);
    const running = jobs.list().find((j) => j.type === 'loudness' && j.file === body.file && ['queued', 'running'].includes(j.status));
    if (running) return running;
    const cfg = getConfig();
    const info = await probe(cfg.ffprobePath, file);
    return jobs.add(loudnessJob(cfg.ffmpegPath, file, info.duration, cfg.dingHz));
  },

  'GET /api/project': (req, url) => {
    const source = url.searchParams.get('source');
    resolveMedia(source);
    return { project: readProject(source) };
  },

  'PUT /api/project': async (req) => {
    const body = await readJson(req);
    resolveMedia(body.source);
    const project = { source: body.source, episode: body.episode ?? '', segments: body.segments ?? [], savedAt: Date.now() };
    fs.writeFileSync(projectPath(body.source), JSON.stringify(project, null, 2) + '\n');
    return { ok: true, savedAt: project.savedAt };
  },

  /** Build the ffmpeg commands (for preview/copy) without running them. */
  'POST /api/export/preview': async (req) => {
    const body = await readJson(req);
    const cfg = getConfig();
    const input = resolveMedia(body.source);
    const segs = validateSegments(body.segments, 0);
    const encode = { ...cfg.encode, ...(body.encode || {}) };
    const lines = segs.map((s) =>
      [cfg.ffmpegPath, ...cutArgs({ input, output: path.join(setsDirFor(body.episode, { required: true }).dir, s.filename), start: s.start, end: s.end, encode, overwrite: false, forDisplay: true })]
        .map(quoteArg).join(' '));
    return { script: lines.join(' && ^\n') };
  },

  'POST /api/export': async (req) => {
    const body = await readJson(req);
    const cfg = getConfig();
    const input = resolveMedia(body.source);
    if (!fs.existsSync(input)) throw new HttpError(404, `${body.source} not found`);
    const info = await probe(cfg.ffprobePath, input);
    const segs = validateSegments(body.segments, info.duration);
    const names = new Set();
    for (const s of segs) {
      if (names.has(s.filename.toLowerCase())) throw new HttpError(400, `Two sets would both write ${s.filename}`);
      names.add(s.filename.toLowerCase());
    }
    const target = setsDirFor(body.episode, { required: true }).dir;
    for (const s of segs) {
      if (sameDir(target, outDir()) && s.filename.toLowerCase() === body.source.toLowerCase()) throw new HttpError(400, `${s.name} would overwrite the source video`);
    }
    try {
      fs.mkdirSync(target, { recursive: true });
    } catch (err) {
      throw new HttpError(400, `Can't create ${target}: ${err.message}`);
    }
    // Export clicked twice: don't queue the same file again.
    const pending = jobs.list().filter((j) => ['queued', 'running'].includes(j.status) && j.target);
    const dup = segs.find((s) => pending.some((j) => path.resolve(j.target).toLowerCase() === path.join(target, s.filename).toLowerCase()));
    if (dup) throw new HttpError(409, `${dup.filename} is already being exported. Wait for it or cancel it in Jobs first.`);
    const existing = segs.filter((s) => fs.existsSync(path.join(target, s.filename))).map((s) => s.filename);
    if (existing.length && !body.overwrite) throw new HttpError(409, `Already exists: ${existing.join(', ')}`);
    const encode = { ...cfg.encode, ...(body.encode || {}) };
    if (body.encode) updateConfig({ encode });
    return segs.map((s) => {
      // Write to "<name>.tmp" and rename when ffmpeg is done, so a sync app
      // watching the folder (MEGA ignores *.tmp) never uploads a half-written set.
      const final = path.join(target, s.filename);
      const temp = `${final}.tmp`;
      const end = Math.min(s.end, info.duration || s.end);
      return jobs.add({
        type: 'cut',
        label: `${s.name} → ${s.filename}`,
        file: body.source,
        bin: cfg.ffmpegPath,
        args: cutArgs({ input, output: temp, start: s.start, end, encode, overwrite: true, format: 'mp4' }),
        duration: end - s.start,
        output: temp,
        target: final,
        outputExisted: false,
        onClose: (job) => {
          if (job.status !== 'done') return;
          try {
            if (!body.overwrite && fs.existsSync(final)) throw new Error(`${s.filename} appeared while exporting; not replacing it`);
            fs.renameSync(temp, final);
          } catch (err) {
            fs.rm(temp, { force: true }, () => {});
            job.status = 'failed';
            job.error = `Couldn't finish ${s.filename}: ${err.message}`;
          }
        },
      });
    });
  },

  'POST /api/jobs/clear': () => { jobs.clearFinished(); return { ok: true }; },
};

async function handle(req, res) {
  // Only answer requests addressed to this machine by name: blocks DNS-rebinding
  // tricks where a web page points its own hostname at 127.0.0.1.
  const host = String(req.headers.host || '');
  if (!new RegExp(`^(127\\.0\\.0\\.1|localhost):${PORT}$`).test(host)) {
    res.writeHead(403).end('Forbidden');
    return;
  }
  const url = new URL(req.url, `http://${host}`);

  // Every state-changing request must be JSON. Browsers won't send that
  // cross-origin without a CORS preflight, which this server never approves.
  if (!['GET', 'HEAD'].includes(req.method) && !String(req.headers['content-type'] || '').includes('application/json')) {
    return send(res, 415, { error: 'Expected JSON' });
  }

  if (url.pathname === '/api/events') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
    res.write(`event: hello\ndata: {}\n\n`);
    clients.add(res);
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
      res.writeHead(err.status || 400).end(err.message);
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
    if (!res.headersSent) send(res, 500, { error: err.message });
  });
});

function openBrowser(link) {
  spawn(process.platform === 'win32' ? 'explorer.exe' : 'xdg-open', [link], { detached: true, stdio: 'ignore' }).unref();
}

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    // Started again (e.g. from the desktop shortcut) while already running:
    // just bring the page up.
    console.log(`MNL VODs is already running at http://localhost:${PORT}`);
    if (process.argv.includes('--open')) openBrowser(`http://localhost:${PORT}`);
    setTimeout(() => process.exit(0), 300);
    return;
  }
  throw err;
});

server.listen(PORT, HOST, () => {
  const link = `http://localhost:${PORT}`;
  console.log(`MNL VODs running at ${link}  (Ctrl+C to quit)`);
  refreshTools({ autoFix: true }).catch((err) => console.error('Tool check failed:', err.message));
  if (process.argv.includes('--open')) openBrowser(link);
});

function shutdown() {
  capture.stop();
  for (const j of jobs.list()) if (j.status === 'running') jobs.cancel(j.id);
  setTimeout(() => process.exit(0), 500);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
