// Shared test setup: run the real server on a spare port with throwaway
// settings (KANDI_DATA_DIR), and find ffmpeg/ffprobe/Chrome when present.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import net from 'node:net';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { portTaken } from '../../server/already-running.js';
import { findOnPath } from '../../server/platform.js';
import { PRESET_KEYS } from '../../server/presets.js';

// "localhost" has two addresses, and Node.js gives each a quarter of a second: too short on a Mac that's busy.
net.setDefaultAutoSelectFamilyAttemptTimeout(5000);

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** ffmpeg (with libx264) or ffprobe: $FFMPEG/$FFPROBE, KandiCUT's own in .ffmpeg/, or the first good one on PATH. null if none. */
export function findTool(name) {
  const env = process.env[name.toUpperCase()];
  const candidates = [env, path.join(ROOT, '.ffmpeg', process.platform === 'win32' ? `${name}.exe` : name), ...findOnPath(name)].filter(Boolean);
  for (const c of candidates) {
    try {
      const out = execFileSync(c, name === 'ffmpeg' ? ['-hide_banner', '-encoders'] : ['-version'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
      if (name === 'ffmpeg' && !out.includes('libx264')) continue;
      return c;
    } catch { /* try the next one */ }
  }
  return null;
}

export const FFMPEG = findTool('ffmpeg');
export const FFPROBE = findTool('ffprobe');
export const needsMedia = FFMPEG && FFPROBE ? {} : { skip: 'needs ffmpeg (with libx264) and ffprobe' };

/** A test video (testsrc + a tone). */
export function makeClip(file, { seconds = 60, format = null, size = '320x240', pix = '' } = {}) {
  execFileSync(FFMPEG, ['-v', 'error', '-y', '-f', 'lavfi', '-i', `testsrc=duration=${seconds}:size=${size}:rate=25`, '-f', 'lavfi', '-i', `sine=duration=${seconds}`,
    '-c:v', 'libx264', '-preset', 'ultrafast', '-g', '25', ...(pix ? ['-pix_fmt', pix] : []), '-c:a', 'aac', '-aac_coder', 'twoloop', '-shortest', ...(format ? ['-f', format] : []), file]);
}

export function mediaDuration(file) {
  return Number(execFileSync(FFPROBE, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { encoding: 'utf8' }));
}

export function tempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `kandi-${prefix}-`));
}

/** Lets a server stop when stopTree() asks. Goes before the script's name. */
export const CAN_STOP = ['--import', pathToFileURL(path.join(ROOT, 'test', 'helpers', 'can-stop.mjs')).href];

/**
 * Stop a server that was started with CAN_STOP and an 'ipc' channel. It stops by itself: when it's killed on Windows while
 * it's just starting a program, that program stays there forever, frozen (two on 2026-12-25). What it started goes with it.
 */
export async function stopTree(proc) {
  if (proc.exitCode !== null || proc.signalCode !== null) return;
  const gone = new Promise((r) => proc.once('exit', r));
  const late = setTimeout(() => proc.kill(), 5000);
  if (proc.connected) proc.send({ type: 'stop-the-test' }, () => {}); else proc.kill();
  await gone;
  clearTimeout(late);
}

function freePort() {
  return new Promise((resolve) => {
    const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}

// Nothing in the tests sees the add-ons of whoever runs them, unless it says so.
process.env.KANDI_ADDONS_DIR = path.join(os.tmpdir(), 'kandi-no-addons');
// Only fakes get asked, so nobody has to wait between two questions (server/polite.js).
process.env.KANDI_PACE = '0';

/** The show in most tests: numbered recordings, and sets in small letters. */
export const SHOW_PRESET = { channelUrl: 'https://www.twitch.tv/neonpicnic', captureName: 'Neon-{number}', setTemplate: '{artist_slug}_mix_neon_picnic_vol{number}.mp4' };

/**
 * Start the server with `config` as its saved settings.
 * `desktop`: like in the app's window. It gets the server's messages, and what it returns for a `pick` was chosen.
 * `firstPort`: the port to try first.
 * `files`: more files for the settings folder, { 'recordings.json': 'text' }. Helpers:
 * api(method, url, body), raw(path, {host}), state(), waitJobs(ids), waitFor(fn), stop().
 */
export async function startServer({ config, env = {}, cwd, files = {}, desktop = null, firstPort = 0 }) {
  const dataDir = path.join(tempDir('data'), 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  const own = Object.fromEntries(Object.entries(config).filter(([k]) => PRESET_KEYS.includes(k)));
  fs.writeFileSync(path.join(dataDir, 'config.json'), JSON.stringify({
    ffmpegPath: FFMPEG || 'ffmpeg-missing',
    ffprobePath: FFPROBE || 'ffprobe-missing',
    streamlinkPath: 'streamlink-missing',
    foldersConfirmed: true, // no first start
    ...(config.presets ? {} : { preset: 'Neon Picnic', ...SHOW_PRESET, presets: [{ name: 'Neon Picnic', settings: { ...SHOW_PRESET, ...own } }] }),
    ...config,
  }));
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dataDir, name)), { recursive: true });
    fs.writeFileSync(path.join(dataDir, name), text);
  }
  // Another test running at the same time can get the same free port, and be quicker. Then this one takes another.
  let port, proc, log;
  for (let tries = 1; ; tries++) {
    port = (tries === 1 && firstPort) || await freePort();
    let taken = false;
    proc = spawn(process.execPath, [...CAN_STOP, path.join(ROOT, 'server', 'index.js')], {
      cwd,
      env: { ...process.env, PORT: String(port), KANDI_DATA_DIR: dataDir, KANDI_DISK_FULL: '0.5', KANDI_PREPARE: '0', KANDI_ADDONS_DIR: path.join(dataDir, 'addons'), KANDI_ADDON_SITE: 'http://127.0.0.1:9', ...(desktop ? { KANDI_DESKTOP: '1' } : {}), ...env },
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    });
    if (desktop) proc.on('message', (m) => { if (m.type === 'port-in-use') taken = true; const path = desktop(m); if (m.type === 'pick') proc.send({ type: 'picked', id: m.id, path: path || null }); });
    log = '';
    proc.stdout.on('data', (c) => { log += c; });
    proc.stderr.on('data', (c) => { log += c; });
    const t0 = Date.now();
    while (!/KandiCUT running at|already running at/.test(log)) {
      taken ||= log.includes(portTaken(port)) || (desktop && proc.exitCode === 0); // the message can come after the exit
      if (taken) break;
      if (Date.now() - t0 > 15000 || proc.exitCode !== null) throw new Error(`server didn't start:\n${log}`);
      await sleep(50);
    }
    if (!taken && !log.includes('already running at')) break;
    if (tries === 5) throw new Error(`no free port:\n${log}`);
  }

  // Every call has its own connection. A test that stands still for 5 s (ffmpeg making a video) doesn't notice that the
  // server closed an idle one, and using that again fails with "other side closed".
  async function api(method, url, body, headers = {}) {
    const res = await fetch(`http://localhost:${port}${url}`, {
      method,
      headers: { Connection: 'close', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not JSON */ }
    return { status: res.status, json, text };
  }

  /** A raw request, for things fetch won't send (a foreign Host header, odd paths). */
  function raw(pathname, { method = 'GET', host = `localhost:${port}` } = {}) {
    return new Promise((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port, path: pathname, method, headers: { Host: host } }, (res) => {
        let text = '';
        res.on('data', (c) => { text += c; });
        res.on('end', () => resolve({ status: res.statusCode, text }));
      });
      req.on('error', reject);
      req.end();
    });
  }

  const state = async (q = '') => (await api('GET', `/api/state${q}`)).json;

  async function waitFor(check, { timeout = 30000, every = 100, what = 'condition' } = {}) {
    const t0 = Date.now();
    for (;;) {
      const v = await check();
      if (v) return v;
      if (Date.now() - t0 > timeout) throw new Error(`timed out waiting for ${what}`);
      await sleep(every);
    }
  }

  async function waitJobs(ids, timeout = 60000) {
    return waitFor(async () => {
      const list = (await state()).jobs.filter((j) => ids.includes(j.id));
      return list.every((j) => !['queued', 'running'].includes(j.status)) && list;
    }, { timeout, every: 150, what: `jobs ${ids}` });
  }

  /** Ask the server to quit with a signal (macOS and Linux). Resolves with its exit code. */
  function quit(signal) {
    const exited = new Promise((r) => proc.once('exit', r));
    proc.kill(signal);
    return exited;
  }

  async function stop() {
    await stopTree(proc);
    fs.rmSync(path.dirname(dataDir), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }

  return { port, url: `http://localhost:${port}`, dataDir, api, raw, state, waitFor, waitJobs, quit, stop, log: () => log };
}

/** Is the repo's real settings file unchanged? Take a stamp before, compare after. */
export function realConfigStamp() {
  try {
    const st = fs.statSync(path.join(ROOT, 'data', 'config.json'));
    return `${st.size}:${st.mtimeMs}`;
  } catch {
    return 'none';
  }
}
