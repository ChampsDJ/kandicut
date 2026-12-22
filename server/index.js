import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { ROOT, PROJECTS_DIR, getConfig, updateConfig } from './config.js';
import { JobManager, quoteArg } from './jobs.js';
import { Capture } from './capture.js';
import { probe, readLoudness, loudnessJob, remuxArgs, cutArgs, sendFile } from './media.js';
import { parseTime, fillTemplate } from '../public/js/time.js';
import { checkTools } from './tools.js';
import { pickFolder } from './pick-folder.js';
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

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function outDir() {
  return getConfig().outputDir;
}

/** Resolve a bare file name inside the output folder. Rejects anything that tries to escape it. */
function resolveMedia(name) {
  const base = path.basename(String(name || ''));
  if (!base || base !== name || base.startsWith('.')) throw new HttpError(400, `Bad file name: ${name}`);
  return path.join(outDir(), base);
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

function listFiles() {
  const dir = outDir();
  let names = [];
  try { names = fs.readdirSync(dir); } catch { return { dir, exists: false, files: [] }; }
  const files = [];
  for (const name of names) {
    if (!/\.(ts|mp4|mkv)$/i.test(name)) continue;
    try {
      const st = fs.statSync(path.join(dir, name));
      if (st.isFile()) files.push({ name, size: st.size, mtime: st.mtimeMs });
    } catch { /* vanished */ }
  }
  files.sort((a, b) => b.mtime - a.mtime);
  return { dir, exists: true, files };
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
  'GET /api/state': () => ({ config: getConfig(), tools, capture: capture.snapshot(), jobs: jobs.list(), ...listFiles() }),

  'POST /api/tools/check': async (req) => refreshTools({ autoFix: Boolean((await readJson(req)).autoFix) }),

  'PUT /api/config': async (req) => {
    const patch = await readJson(req);
    if ('outputDir' in patch) {
      const dir = String(patch.outputDir || '').trim();
      if (!path.isAbsolute(dir)) throw new HttpError(400, 'The recordings folder must be a full path, like C:\\streamlink-output');
      if (path.resolve(dir) !== path.resolve(outDir()) && capture.busy) throw new HttpError(409, 'Stop the capture before changing the recordings folder.');
      try {
        fs.mkdirSync(dir, { recursive: true });
      } catch (err) {
        throw new HttpError(400, `Can't use ${dir}: ${err.message}`);
      }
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

  'GET /api/files': () => listFiles(),

  'POST /api/open-folder': () => {
    const dir = outDir();
    fs.mkdirSync(dir, { recursive: true });
    spawn(process.platform === 'win32' ? 'explorer.exe' : 'xdg-open', [dir], { detached: true, stdio: 'ignore' }).unref();
    return { ok: true };
  },

  'POST /api/capture/start': async (req) => {
    const body = await readJson(req);
    const cfg = getConfig();
    const ep = String(body.episode ?? '').trim();
    if (!/^[\w-]+$/.test(ep)) throw new HttpError(400, 'Enter an episode number');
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
    const file = resolveMedia(url.searchParams.get('file'));
    return probe(getConfig().ffprobePath, file);
  },

  'GET /api/loudness': (req, url) => {
    const file = resolveMedia(url.searchParams.get('file'));
    return { data: readLoudness(file, getConfig().dingHz) };
  },

  'POST /api/loudness': async (req) => {
    const body = await readJson(req);
    const file = resolveMedia(body.file);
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
      [cfg.ffmpegPath, ...cutArgs({ input, output: path.join(outDir(), s.filename), start: s.start, end: s.end, encode, overwrite: false, forDisplay: true })]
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
      if (s.filename.toLowerCase() === body.source.toLowerCase()) throw new HttpError(400, `${s.name} would overwrite the source video`);
    }
    const existing = segs.filter((s) => fs.existsSync(path.join(outDir(), s.filename))).map((s) => s.filename);
    if (existing.length && !body.overwrite) throw new HttpError(409, `Already exists: ${existing.join(', ')}`);
    const encode = { ...cfg.encode, ...(body.encode || {}) };
    if (body.encode) updateConfig({ encode });
    return segs.map((s) => {
      const output = path.join(outDir(), s.filename);
      const end = Math.min(s.end, info.duration || s.end);
      return jobs.add({
        type: 'cut',
        label: `${s.name} → ${s.filename}`,
        file: body.source,
        bin: cfg.ffmpegPath,
        args: cutArgs({ input, output, start: s.start, end, encode, overwrite: Boolean(body.overwrite) }),
        duration: end - s.start,
        output,
        outputExisted: fs.existsSync(output),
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
      send(res, 200, await route(req, url));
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
    const rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname).replace(/^\/+/, '');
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
