// Newer versions of streamlink, yt-dlp and ffmpeg, for an app that came with its own. They go in the settings folder, so the app
// itself stays as it was. Only when you ask for it, over HTTPS, and only what matches its published checksum.
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { DATA_DIR } from './config.js';
import { AAC, ENCODERS } from './encode.js';
import { saveJson } from './save.js';

// Node.js gives each address of a site only a quarter of a second to answer. That's short for a slow connection.
net.setDefaultAutoSelectFamilyAttemptTimeout(Math.max(1000, net.getDefaultAutoSelectFamilyAttemptTimeout()));

const HOME = path.join(DATA_DIR, 'tools');
/** On Windows each is a ready-made folder, elsewhere a package for the Python inside the app. */
export const UPDATES = {
  streamlink: { win: { repo: 'streamlink/windows-builds', file: /-x86_64\.zip$/ }, module: 'streamlink', packages: ['streamlink'], sub: 'bin' },
  'yt-dlp': { win: { repo: 'yt-dlp/yt-dlp', file: /^yt-dlp_win\.zip$/ }, module: 'yt_dlp', packages: ['yt-dlp', 'yt-dlp-ejs'], sub: '' },
  ffmpeg: { sub: '' }, // with ffprobe, ready-made on every system
};

const numbers = (v) => String(v).split(/[^\d]+/).filter(Boolean).map(Number);
/** Is version a newer than b? "8.6.3-1" and "2026.12.12" both work. */
export function newer(a, b) {
  const [x, y] = [numbers(a), numbers(b)];
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}

/** The folder of a version. It comes from the internet, so it has to look like one: ".." would be the settings folder. */
function folderOf(version) {
  if (!/^\d[\w.+-]{0,60}$/.test(String(version))) throw new Error("That isn't a version number, so it isn't used.");
  return String(version).replaceAll('+', '_');
}

/** The version that came with the app, or null if none did. */
export function builtIn(name, root) {
  try { return new RegExp(`^${name} (\\S+)`, 'm').exec(fs.readFileSync(path.join(root, 'tools', 'THIRD-PARTY.txt'), 'utf8'))?.[1] || null; } catch { return null; }
}

/** The downloaded one that's in use: { version, dir }. One that isn't newer than the app's own doesn't count. */
export function downloaded(name, root, home = HOME) {
  try {
    const { version, folder = folderOf(version) } = JSON.parse(fs.readFileSync(path.join(home, name, 'current.json'), 'utf8'));
    const own = builtIn(name, root);
    const dir = path.join(home, name, folderOf(folder));
    return own && newer(version, own) && fs.existsSync(dir) ? { version, dir } : null;
  } catch { return null; }
}

/** Runs a downloaded package with the app's own Python. The app may have moved, so this is written at every start. */
export const launcher = (python, site, module) => `#!/bin/sh
exec '${python.replaceAll("'", "'\\''")}' -I -c 'import sys, runpy; sys.path.insert(0, sys.argv.pop(1)); runpy.run_module("${module}", run_name="__main__", alter_sys=True)' '${site.replaceAll("'", "'\\''")}' "$@"
`;
function ownPython(root) {
  const bin = path.join(root, 'tools', 'python', 'bin');
  const name = fs.readdirSync(bin).find((f) => /^python3\.\d+$/.test(f));
  if (!name) throw new Error('The Python that came with the app is missing.');
  return path.join(bin, name);
}
const binOf = (name, dir) => path.join(dir, UPDATES[name].sub);
function writeLauncher(name, dir, root) {
  fs.mkdirSync(binOf(name, dir), { recursive: true });
  fs.writeFileSync(path.join(binOf(name, dir), name), launcher(ownPython(root), path.join(dir, 'site'), UPDATES[name].module), { mode: 0o755 });
}

/** The folders of downloaded tools, to go before the app's own on PATH. Also tidies up versions that aren't used anymore. */
export function updatedDirs(root, { home = HOME, platform = process.platform, tidy = false } = {}) {
  return Object.keys(UPDATES).flatMap((name) => {
    const now = downloaded(name, root, home);
    if (tidy) {
      let old = [];
      try { old = fs.readdirSync(path.join(home, name)).filter((f) => f !== 'current.json' && f !== path.basename(now?.dir || '')); } catch { /* none */ }
      for (const f of old) try { fs.rmSync(path.join(home, name, f), { recursive: true, force: true }); } catch { /* the next time */ }
    }
    if (!now) return [];
    try { if (platform !== 'win32' && name !== 'ffmpeg') writeLauncher(name, now.dir, root); } catch { return []; }
    return [binOf(name, now.dir)];
  });
}

// ---- finding and getting them ---------------------------------------------------------

export async function get(url, { signal, minutes = 20, redirect = 'follow' } = {}) {
  const { protocol, hostname } = new URL(url);
  if (protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(hostname)) throw new Error(`${hostname} isn't a safe address, so nothing is downloaded from it.`);
  let res;
  const slow = AbortSignal.timeout(minutes * 60000);
  try { res = await fetch(url, { headers: { 'User-Agent': 'KandiCUT' }, redirect, signal: signal ? AbortSignal.any([signal, slow]) : slow }); } catch (err) { throw new Error(`Couldn't reach ${new URL(url).host}. Check the internet connection.`, { cause: err }); }
  if (!res.ok && !(redirect === 'manual' && res.status >= 300 && res.status < 400)) throw new Error(`${new URL(url).host} answered with an error (${res.status}). Try again later.`);
  return res;
}
const SITES = { github: 'https://api.github.com', pypi: 'https://pypi.org', mac: 'https://ffmpeg.martin-riedl.de' };

/** The files of a release, whatever a site answers. */
export const listOf = (assets) => (Array.isArray(assets) ? assets.filter((a) => a && typeof a === 'object') : []);

/** The newest numbered ffmpeg release (not the daily "master" build) for a system. */
export function newestFfmpeg(assets, kind) {
  const found = assets
    .map((a) => ({ a, m: new RegExp(`^ffmpeg-n(\\d+)\\.(\\d+)-latest-${kind}-\\1\\.\\2\\.(zip|tar\\.xz)$`).exec(a.name) }))
    .filter((x) => x.m)
    .sort((x, y) => y.m[1] - x.m[1] || y.m[2] - x.m[2]);
  if (!found.length) throw new Error(`No ffmpeg build for ${kind}`);
  return { ...found[0].a, version: `${found[0].m[1]}.${found[0].m[2]}` };
}

/** The newest ffmpeg, from the same makers as the one that comes with the app (scripts/package.mjs). */
async function newestFfmpegFor(platform, arch, sites) {
  if (platform !== 'darwin') {
    const kind = { 'win32-x64': 'win64-gpl', 'linux-x64': 'linux64-gpl', 'linux-arm64': 'linuxarm64-gpl' }[`${platform}-${arch}`];
    const file = newestFfmpeg(listOf((await (await get(`${sites.github}/repos/BtbN/FFmpeg-Builds/releases/tags/latest`)).json())?.assets), kind);
    if (!file.digest?.startsWith('sha256:')) throw new Error("The newest ffmpeg has no checksum to compare with, so it isn't used.");
    return { version: file.version, files: [{ name: file.name, url: file.browser_download_url, sha256: file.digest.slice(7), size: file.size }] };
  }
  const found = await Promise.all(['ffmpeg', 'ffprobe'].map(async (name) => {
    const at = `${sites.mac}/redirect/latest/macos/${arch === 'arm64' ? 'arm64' : 'amd64'}/release/${name}.zip`;
    const to = (await get(at, { redirect: 'manual' })).headers.get('location') || '';
    const url = new URL(to, sites.mac);
    const version = /_([\d.]+)\/ff\w+\.zip$/.exec(url.pathname)?.[1];
    if (!version || url.origin !== new URL(sites.mac).origin) throw new Error("The newest ffmpeg can't be used here, so the old one stays in use.");
    const sha256 = /^[0-9a-f]{64}(?=\s)/.exec(await (await get(`${url.href}.sha256`)).text())?.[0];
    if (!sha256) throw new Error("The newest ffmpeg has no checksum to compare with, so it isn't used.");
    return { version, file: { name: `${name}.zip`, url: url.href, sha256, size: 28e6 } }; // about
  }));
  if (found[0].version !== found[1].version) throw new Error('A new ffmpeg is just being published. Try again later.');
  return { version: found[0].version, files: found.map((f) => f.file) };
}

/** The newest version: { version, files: [{ name, url, sha256, size }] }. `sites` is only for the tests. */
export async function newest(name, { platform = process.platform, arch = process.arch, sites = SITES } = {}) {
  if (name === 'ffmpeg') return newestFfmpegFor(platform, arch, sites);
  const { win, packages } = UPDATES[name];
  if (platform === 'win32') {
    const release = await (await get(`${sites.github}/repos/${win.repo}/releases/latest`)).json();
    const file = listOf(release?.assets).find((a) => win.file.test(a.name));
    if (!file?.digest?.startsWith('sha256:')) throw new Error(`The newest ${name} has no checksum to compare with, so it isn't used.`);
    return { version: release.tag_name, files: [{ name: file.name, url: file.browser_download_url, sha256: file.digest.slice(7), size: file.size }] };
  }
  const files = [];
  let version;
  let needs = [];
  for (const pack of packages) {
    // What goes with it has to be the version it asks for.
    const pin = pack === packages[0] ? '' : new RegExp(`^${pack}\\s*==\\s*([\\w.]+)`).exec(needs.find((n) => n.startsWith(pack)) || '')?.[1];
    if (pin === undefined) throw new Error(`The newest ${name} can't be used in this KandiCUT, so the old one stays in use.`);
    const about = await (await get(`${sites.pypi}/pypi/${pack}/${pin ? `${pin}/` : ''}json`)).json();
    const wheel = about.urls?.find((u) => /-py3-none-any\.whl$/.test(u.filename));
    if (!/^[0-9a-f]{64}$/.test(wheel?.digests?.sha256 || '')) throw new Error(`The newest ${name} can't be used here, so the old one stays in use.`);
    version ??= about.info.version;
    needs = about.info.requires_dist || [];
    files.push({ name: wheel.filename, url: wheel.url, sha256: wheel.digests.sha256, size: wheel.size });
  }
  return { version, files };
}

/** Download { name, url, sha256 }. One that doesn't match its checksum is an error. A slow line may take hours, but not `quiet` seconds without anything. */
export async function download(file, to, onBytes, { signal, quiet = 60 } = {}) {
  const hash = crypto.createHash('sha256');
  const stuck = new AbortController();
  const timer = setTimeout(() => stuck.abort(), quiet * 1000);
  const most = file.size > 0 ? file.size * 3 + 1e8 : Infinity; // some sizes are only about right
  let got = 0;
  const count = new Transform({ transform(chunk, _, next) { timer.refresh(); if ((got += chunk.length) > most) return next(new Error(`${file.name} is much larger than it should be, so it isn't used.`)); hash.update(chunk); onBytes(chunk.length); next(null, chunk); } });
  const stop = signal ? AbortSignal.any([signal, stuck.signal]) : stuck.signal;
  try {
    await pipeline(Readable.fromWeb((await get(file.url, { signal: stop, minutes: 360 })).body), count, fs.createWriteStream(to));
  } catch (err) {
    if (stuck.signal.aborted && !signal?.aborted) throw new Error(`The download of ${file.name} stopped halfway. Try again.`, { cause: err });
    throw err;
  } finally { clearTimeout(timer); }
  if (hash.digest('hex') !== file.sha256) throw new Error(`${file.name} doesn't match its checksum, so it isn't used. Try again.`);
}

export const run = (bin, args, opts = {}) => new Promise((resolve, reject) => execFile(bin, args, { windowsHide: true, timeout: 5 * 60000, maxBuffer: 16 << 20, ...opts }, (err, stdout, stderr) => (err ? reject(new Error(String(stderr).trim().split('\n').at(-1) || err.message)) : resolve(`${stdout}${stderr}`))));

/** A virus scanner can hold on to files that are new or just ran. Try for a few seconds. */
async function moveDir(from, to) {
  for (let i = 0; ; i++) {
    try { return fs.renameSync(from, to); } catch (err) {
      if (i === 20 || !['EPERM', 'EBUSY', 'EACCES'].includes(err.code)) throw err;
      await new Promise((r) => setTimeout(r, 250));
    }
  }
}

/** Take ffmpeg and ffprobe, with what they need, out of what was unpacked. */
function gatherFfmpeg(made, to, exe) {
  const all = fs.readdirSync(made, { recursive: true }).map(String);
  const bin = path.dirname(path.join(made, all.find((f) => path.basename(f) === `ffmpeg${exe}`) || ''));
  fs.mkdirSync(to);
  for (const f of fs.readdirSync(bin)) if (!/^ffplay/.test(f) && fs.statSync(path.join(bin, f)).isFile()) fs.renameSync(path.join(bin, f), path.join(to, f));
  if (exe) return;
  for (const f of ['ffmpeg', 'ffprobe']) if (fs.existsSync(path.join(to, f))) fs.chmodSync(path.join(to, f), 0o755);
}
/**
 * Does this ffmpeg do what the app needs? It starts, has every encoder, and finishes a short export with sound after complete silence:
 * ffmpeg 9.1 came with an AAC encoder that never did.
 */
export async function tryFfmpeg(dir, exe, { seconds = 60 } = {}) {
  const [ffmpeg, ffprobe] = ['ffmpeg', 'ffprobe'].map((n) => path.join(dir, n + exe));
  const bad = (err) => { throw new Error(`The new ffmpeg doesn't start here, so the old one stays in use (${err.message}).`); };
  await run(ffprobe, ['-version']).catch(bad);
  const has = await run(ffmpeg, ['-hide_banner', '-encoders']).catch(bad);
  const missing = ENCODERS.filter((e) => !has.includes(` ${e} `));
  if (missing.length) throw new Error(`The new ffmpeg can't make every format (${missing.join(', ')}), so the old one stays in use.`);
  const out = path.join(dir, 'try.mp4');
  try {
    await run(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=25:duration=4', '-f', 'lavfi', '-i', "sine=frequency=440:sample_rate=48000:duration=4,volume='if(lt(t,2.012),0,1)':eval=frame",
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', ...AAC, '-t', '4', out], { timeout: seconds * 1000 });
    const long = Number(await run(ffprobe, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', out]));
    if (!(long > 3.8 && long < 4.3)) throw new Error('wrong length');
  } catch { throw new Error("The new ffmpeg didn't manage a test export, so the old one stays in use."); } finally {
    try { fs.rmSync(out, { force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* a small file more */ }
  }
}

/** Get a version, try it, and only then use it. `onProgress` gets 0 to 1. */
export async function install(name, { version, files }, { root, home = HOME, platform = process.platform, onProgress = () => {} }) {
  let folder = folderOf(version);
  fs.mkdirSync(path.join(home, name), { recursive: true });
  const work = fs.mkdtempSync(path.join(home, name, 'new-'));
  try {
    const total = files.reduce((n, f) => n + (f.size || 0), 0) || 1;
    let got = 0;
    const made = path.join(work, 'made');
    fs.mkdirSync(made);
    for (const [i, file] of files.entries()) {
      const zip = path.join(work, `${i}.zip`);
      await download(file, zip, (n) => { got += n; onProgress(Math.min(0.9, (0.9 * got) / total)); });
      if (platform === 'win32') await run(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'), ['-xf', zip, '-C', made]);
      else await run(ownPython(root), ['-I', '-m', ...(/\.zip$|\.whl$/.test(file.name) ? ['zipfile'] : ['tarfile', '--filter', 'data']), '-e', zip, name === 'ffmpeg' ? made : path.join(made, 'site')]);
    }
    let from = made;
    const exe = platform === 'win32' ? '.exe' : '';
    if (name === 'ffmpeg') gatherFfmpeg(made, from = path.join(work, 'ready'), exe);
    else if (platform === 'win32') {
      const inside = fs.readdirSync(made);
      if (inside.length === 1 && fs.statSync(path.join(made, inside[0])).isDirectory()) from = path.join(made, inside[0]);
      if (name === 'streamlink') fs.rmSync(path.join(from, 'ffmpeg'), { recursive: true, force: true }); // ours is used
    } else writeLauncher(name, from, root);
    onProgress(0.95);
    const program = path.join(binOf(name, from), name + exe);
    if (name === 'ffmpeg') await tryFfmpeg(from, exe);
    else await run(program, name === 'yt-dlp' ? ['--ignore-config', '--version'] : ['--version']).catch((err) => { throw new Error(`The new ${name} doesn't start here, so the old one stays in use (${err.message}).`); });
    // The same version may be there already, and recording right now: leave that one alone and use another folder.
    for (let i = 2; fs.existsSync(path.join(home, name, folder)); i++) folder = `${folderOf(version)}-${i}`;
    const dir = path.join(home, name, folder);
    await moveDir(from, dir);
    if (platform !== 'win32' && name !== 'ffmpeg') writeLauncher(name, dir, root); // it has its folder in it
    saveJson(path.join(home, name, 'current.json'), { version, folder });
    return version;
  } finally {
    fs.rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

/** Use the one that came with the app again. */
export const useBuiltIn = (name, home = HOME) => fs.rmSync(path.join(home, name, 'current.json'), { force: true });
