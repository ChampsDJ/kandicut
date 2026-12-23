// Builds the ready-to-run downloads for a release, two per system: the app with
// its own window (Electron), and the browser version (Node.js). Both have the
// newest ffmpeg and streamlink inside. Everything is checked against published
// SHA-256 sums.
// Usage: npm run package [-- windows-x64 linux-x64 …]   (default: all)
// Needs Python with pip (to fetch streamlink's parts for the other systems).
import fs from 'node:fs';
import os from 'node:os';
import net from 'node:net';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { shortVersion } from '../public/js/time.js';
import { stopProcess } from '../server/platform.js';
import { writeTarGz } from './tar.mjs';
import { DESKTOP_FILES, appPackageJson, macApp, renameElectron } from './desktop-package.mjs';

const run = promisify(execFile);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const CACHE = path.join(DIST, 'cache');
const PY = '3.13';

// Gives the Windows app its icon and name. The newest release has no published checksum, so it's pinned here.
const RCEDIT = { url: 'https://github.com/electron/rcedit/releases/download/v2.0.0/rcedit-x64.exe', name: 'rcedit-x64.exe', sha256: '3e7801db1a5edbec91b49a24a094aad776cb4515488ea5a4ca2289c400eade2a' };

export const TARGETS = {
  'windows-x64': { os: 'win32', cpu: 'x64', node: 'win-x64.zip', ffmpeg: 'win64-gpl-shared' },
  'macos-arm64': { os: 'darwin', cpu: 'arm64', node: 'darwin-arm64.tar.gz', ffmpeg: 'arm64', python: 'aarch64-apple-darwin', wheels: ['macosx_11_0_arm64', 'macosx_11_0_universal2'] },
  'macos-x64': { os: 'darwin', cpu: 'x64', node: 'darwin-x64.tar.gz', ffmpeg: 'amd64', python: 'x86_64-apple-darwin', wheels: ['macosx_11_0_x86_64', 'macosx_11_0_universal2'] },
  'linux-x64': { os: 'linux', cpu: 'x64', node: 'linux-x64.tar.gz', ffmpeg: 'linux64-gpl', python: 'x86_64-unknown-linux-gnu', wheels: ['manylinux_2_28_x86_64', 'manylinux_2_17_x86_64', 'manylinux2014_x86_64'] },
  'linux-arm64': { os: 'linux', cpu: 'arm64', node: 'linux-arm64.tar.gz', ffmpeg: 'linuxarm64-gpl', python: 'aarch64-unknown-linux-gnu', wheels: ['manylinux_2_28_aarch64', 'manylinux_2_17_aarch64', 'manylinux2014_aarch64'] },
};

// ---- finding the newest versions -------------------------------------------------

/** The newest numbered ffmpeg release (not the daily "master" build) for a system. */
export function newestFfmpeg(assets, kind) {
  const found = assets
    .map((a) => ({ a, m: new RegExp(`^ffmpeg-n(\\d+)\\.(\\d+)-latest-${kind}-\\1\\.\\2\\.(zip|tar\\.xz)$`).exec(a.name) }))
    .filter((x) => x.m)
    .sort((x, y) => y.m[1] - x.m[1] || y.m[2] - x.m[2]);
  if (!found.length) throw new Error(`No ffmpeg build for ${kind}`);
  return { ...found[0].a, version: `${found[0].m[1]}.${found[0].m[2]}` };
}

/** The checksum of one file in a SHA256SUMS list. */
export function sumFor(list, name) {
  const sum = list.split(/\r?\n/).map((l) => l.trim().split(/\s+\*?/)).find(([, n]) => n === name)?.[0];
  if (!/^[0-9a-f]{64}$/.test(sum || '')) throw new Error(`No checksum for ${name}`);
  return sum;
}

const ghHeaders = process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {};
async function get(url, headers) {
  const res = await fetch(url, { headers });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res;
}
const latest = async (repo) => (await get(`https://api.github.com/repos/${repo}/releases/latest`, ghHeaders)).json();
const asset = (a) => {
  if (!a?.digest?.startsWith('sha256:')) throw new Error(`No checksum for ${a?.name}`);
  return { url: a.browser_download_url, name: a.name, sha256: a.digest.slice(7) };
};

/** Download once, and only accept a file whose checksum matches. */
async function download({ url, name, sha256 }) {
  const file = path.join(CACHE, `${sha256.slice(0, 12)}-${name}`);
  if (!fs.existsSync(file)) {
    console.log(`  downloading ${name}`);
    await pipeline(Readable.fromWeb((await get(url)).body), fs.createWriteStream(`${file}.part`));
    fs.renameSync(`${file}.part`, file);
  }
  const hash = crypto.createHash('sha256');
  await pipeline(fs.createReadStream(file), hash);
  if (hash.digest('hex') !== sha256) {
    fs.rmSync(file);
    throw new Error(`${name}: the checksum doesn't match. Run this again.`);
  }
  return file;
}

// ---- unpacking and collecting ----------------------------------------------------

// bsdtar reads .zip, .tar.gz and .tar.xz. Windows and macOS have it as "tar".
const BSDTAR = process.platform === 'win32' ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : process.platform === 'darwin' ? 'tar' : 'bsdtar';

async function unpack(archive, dir, { only = [], exclude = [] } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  await run(BSDTAR, ['-xf', archive, '-C', dir, ...exclude.flatMap((e) => ['--exclude', e]), ...only], { maxBuffer: 64 << 20 });
  return dir;
}

function walk(dir, base = dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return walk(full, base);
    return e.isFile() ? [path.relative(base, full).replaceAll('\\', '/')] : [];
  });
}
const findFile = (dir, name) => {
  const hit = walk(dir).find((f) => f === name || f.endsWith(`/${name}`));
  if (!hit) throw new Error(`${name} is missing from ${dir}`);
  return path.join(dir, hit);
};
const put = (from, to) => { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(from, to); };

/** What a program file is made for, from its first bytes: "win32-x64", "linux-arm64", … */
export function programTarget(buf) {
  if (buf.toString('latin1', 0, 2) === 'MZ') {
    return { 0x8664: 'win32-x64', 0xaa64: 'win32-arm64' }[buf.readUInt16LE(buf.readUInt32LE(0x3c) + 4)];
  }
  if (buf.readUInt32BE(0) === 0x7f454c46) return { 62: 'linux-x64', 183: 'linux-arm64' }[buf.readUInt16LE(18)];
  if (buf.readUInt32LE(0) === 0xfeedfacf) return { 0x01000007: 'darwin-x64', 0x0100000c: 'darwin-arm64' }[buf.readUInt32LE(4)];
  return undefined;
}
function checkProgram(file, target) {
  const buf = Buffer.alloc(4096);
  const fd = fs.openSync(file, 'r');
  fs.readSync(fd, buf);
  fs.closeSync(fd);
  const got = programTarget(buf);
  if (got !== `${target.os}-${target.cpu}`) throw new Error(`${path.basename(file)} is for ${got}, not ${target.os}-${target.cpu}`);
}

/** Runs the bundled streamlink with the bundled Python, wherever the folder is. */
export const STREAMLINK_SH = `#!/bin/sh
here=$(cd "$(dirname "$0")" && pwd) || exit 1
exec "$here/../../python/bin/python${PY}" -I -m streamlink "$@"
`;
/** The same for yt-dlp, one folder higher. */
export const YTDLP_SH = `#!/bin/sh
here=$(cd "$(dirname "$0")" && pwd) || exit 1
exec "$here/../python/bin/python${PY}" -I -m yt_dlp "$@"
`;

export const APP_FILES = /^(server\/|public\/|assets\/|docs\/|tutorials\/|scripts\/(install-shortcut|shortcut-files)\.|start\.(cmd|sh)$|(README|CHANGELOG)\.md$|LICENSE$|package\.json$)/;

/** Files that must be runnable in the macOS and Linux downloads. */
export const isProgram = (name) => /\.(sh|command)$/.test(name) || /^(kandicut|kandicut-app|chrome_crashpad_handler|chrome-sandbox)$/.test(name) || /^(resources\/app\/)?tools\/(node\/node|ffmpeg\/ff(mpeg|probe)|streamlink\/bin\/streamlink|yt-dlp\/yt-dlp|python\/bin\/python[\d.]+)$/.test(name);

const isNative = (t) => t.os === process.platform && t.cpu === process.arch;

/** The checksums as a section for the release notes. */
export const checksumNotes = (files) => `## Checksums (SHA-256)

| File | SHA-256 |
| --- | --- |
${files.map((f) => `| \`${f.name}\` | \`${f.sha256}\` |`).join('\n')}
`;

async function sha256(file) {
  const hash = crypto.createHash('sha256');
  await pipeline(fs.createReadStream(file), hash);
  return hash.digest('hex');
}

const programs = []; // the .exe inside the Windows app, for the release notes

async function build(id, sources, version) {
  const shown = shortVersion(version);
  const t = TARGETS[id];
  const win = t.os === 'win32';
  const work = path.join(DIST, 'work', id);
  const app = path.join(work, 'kandicut-browser-version');
  const tools = path.join(app, 'tools');
  const exe = win ? '.exe' : '';
  fs.rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });

  // The app itself: only files that are in git.
  const inGit = (await run('git', ['ls-files', '-z'], { cwd: ROOT })).stdout.split('\0');
  for (const f of inGit.filter((n) => APP_FILES.test(n))) put(path.join(ROOT, f), path.join(app, f));
  if (win) fs.writeFileSync(path.join(app, 'Make Desktop Shortcut.cmd'), '@echo off\r\ncd /d "%~dp0"\r\ntools\\node\\node.exe scripts\\install-shortcut.mjs\r\npause\r\n');
  else {
    fs.writeFileSync(path.join(app, 'make-shortcut.sh'), '#!/bin/sh\ncd "$(dirname "$0")" && exec tools/node/node scripts/install-shortcut.mjs\n');
    if (t.os === 'darwin') fs.writeFileSync(path.join(app, 'KandiCUT.command'), '#!/bin/sh\nexec /bin/sh "$(dirname "$0")/start.sh"\n');
  }

  // Node.js
  const nodeName = `node-${sources.node.version}-${t.node}`;
  const nodeZip = await download({ url: `${sources.node.base}/${nodeName}`, name: nodeName, sha256: sumFor(sources.node.sums, nodeName) });
  const top = nodeName.replace(/\.(zip|tar\.gz)$/, '');
  const nodeDir = await unpack(nodeZip, path.join(work, 'node'), { only: [`${top}/${win ? 'node.exe' : 'bin/node'}`, `${top}/LICENSE`] });
  put(findFile(nodeDir, `node${exe}`), path.join(tools, 'node', `node${exe}`));
  put(findFile(nodeDir, 'LICENSE'), path.join(tools, 'node', 'LICENSE'));

  // ffmpeg and ffprobe
  let ffVersion;
  if (t.os === 'darwin') {
    for (const name of ['ffmpeg', 'ffprobe']) {
      const res = await fetch(`${sources.macFfmpeg}/redirect/latest/macos/${t.ffmpeg}/release/${name}.zip`, { redirect: 'manual' });
      const url = new URL(res.headers.get('location') || '', sources.macFfmpeg).href;
      ffVersion = /_([\d.]+)\/ff\w+\.zip$/.exec(url)?.[1];
      if (!ffVersion) throw new Error(`No macOS ${name} release found (${url})`);
      const zip = await download({ url, name: `${id}-${name}.zip`, sha256: sumFor(await (await get(`${url}.sha256`)).text(), `${name}.zip`) });
      put(findFile(await unpack(zip, path.join(work, name)), name), path.join(tools, 'ffmpeg', name));
    }
  } else {
    const a = newestFfmpeg(sources.ffmpeg.assets, t.ffmpeg);
    ffVersion = a.version;
    const dir = await unpack(await download(asset(a)), path.join(work, 'ffmpeg'), { exclude: ['*/doc', '*/include', '*/lib', '*/man', '*/ffplay*'] });
    const bin = path.dirname(findFile(dir, `ffmpeg${exe}`));
    for (const f of fs.readdirSync(bin)) put(path.join(bin, f), path.join(tools, 'ffmpeg', f));
    put(findFile(dir, 'LICENSE.txt'), path.join(tools, 'ffmpeg', 'LICENSE.txt'));
  }

  const ytVersion = win ? sources.ytdlp.tag_name : sources.ytdlpPy;
  // streamlink: a ready-made folder on Windows; elsewhere Python plus its packages
  let slVersion;
  if (win) {
    const a = sources.streamlink.assets.find((x) => /-x86_64\.zip$/.test(x.name));
    slVersion = sources.streamlink.tag_name;
    const dir = await unpack(await download(asset(a)), path.join(work, 'streamlink'));
    const root = path.dirname(path.dirname(findFile(dir, 'bin/streamlink.exe')));
    // Its own ffmpeg is left out: ours is on PATH.
    fs.cpSync(root, path.join(tools, 'streamlink'), { recursive: true, filter: (f) => path.relative(root, f) !== 'ffmpeg' });
    // yt-dlp: a ready-made folder too.
    await unpack(await download(asset(sources.ytdlp.assets.find((x) => x.name === 'yt-dlp_win.zip'))), path.join(tools, 'yt-dlp'));
    checkProgram(path.join(tools, 'yt-dlp', 'yt-dlp.exe'), t);
  } else {
    const a = sources.python.assets.find((x) => x.name.startsWith(`cpython-${PY}.`) && x.name.endsWith(`-${t.python}-install_only_stripped.tar.gz`));
    const lib = `python/lib/python${PY}`;
    // The links and the parts streamlink never uses are left out.
    await unpack(await download(asset(a)), tools, {
      exclude: ['python/share', 'python/include', 'python/lib/pkgconfig', 'python/lib/tcl*', 'python/lib/tk*', 'python/lib/itcl*', 'python/lib/thread*', 'python/lib/libtcl*', 'python/lib/libtk*', `python/lib/libpython${PY}.so`,
        ...['python', 'python3', 'python3-config', `python${PY}-config`, 'pip*', 'idle*', 'pydoc*', '2to3*'].map((n) => `python/bin/${n}`),
        ...['test', 'idlelib', 'tkinter', 'turtledemo', 'ensurepip', 'config-*', 'site-packages/pip*'].map((n) => `${lib}/${n}`)],
    });
    const site = path.join(tools, ...lib.split('/'), 'site-packages');
    await run(process.platform === 'win32' ? 'python' : 'python3', ['-m', 'pip', 'install', '--quiet', '--disable-pip-version-check', '--no-compile', '--target', site, '--upgrade',
      '--only-binary=:all:', '--implementation', 'cp', '--python-version', PY, ...['cp313', 'abi3', 'none'].flatMap((x) => ['--abi', x]),
      ...t.wheels.flatMap((w) => ['--platform', w]), `streamlink==${sources.streamlinkPy}`, `yt-dlp[default]==${sources.ytdlpPy}`], { maxBuffer: 16 << 20 });
    fs.rmSync(path.join(site, 'bin'), { recursive: true, force: true }); // launchers for this computer, not the target
    slVersion = sources.streamlinkPy;
    if (!fs.existsSync(path.join(site, 'streamlink', '__main__.py'))) throw new Error('streamlink is missing');
    if (!fs.existsSync(path.join(site, 'yt_dlp', '__main__.py')) || !fs.existsSync(path.join(site, 'yt_dlp_ejs'))) throw new Error('yt-dlp is missing');
    for (const f of walk(site).filter((n) => /\.(so|dylib)$/.test(n))) {
      const head = fs.readFileSync(path.join(site, f));
      if (head.readUInt32BE(0) !== 0xcafebabe) checkProgram(path.join(site, f), t); // cafebabe: Intel and Apple Silicon in one
    }
    checkProgram(path.join(tools, 'python', 'bin', `python${PY}`), t);
    fs.mkdirSync(path.join(tools, 'streamlink', 'bin'), { recursive: true });
    fs.writeFileSync(path.join(tools, 'streamlink', 'bin', 'streamlink'), STREAMLINK_SH);
    fs.mkdirSync(path.join(tools, 'yt-dlp'), { recursive: true });
    fs.writeFileSync(path.join(tools, 'yt-dlp', 'yt-dlp'), YTDLP_SH);
  }
  for (const f of [`node/node${exe}`, `ffmpeg/ffmpeg${exe}`, `ffmpeg/ffprobe${exe}`]) checkProgram(path.join(tools, f), t);

  const thirdParty = (runtime) => fs.writeFileSync(path.join(tools, 'THIRD-PARTY.txt'), `KandiCUT ${shown} comes with these programs, unmodified:

${runtime}
ffmpeg ${ffVersion} (GPL version 3)
  builds: ${t.os === 'darwin' ? sources.macFfmpeg : 'https://github.com/BtbN/FFmpeg-Builds'}
  source: https://ffmpeg.org/download.html   license: https://www.gnu.org/licenses/gpl-3.0.html
streamlink ${slVersion} (BSD 2-Clause)
  https://streamlink.github.io   source: https://github.com/streamlink/streamlink
yt-dlp ${ytVersion} (The Unlicense; the Windows program also has parts under GPL version 3 and others)
  https://github.com/yt-dlp/yt-dlp
Python and the packages that streamlink and yt-dlp use (PSF and others, see their folders)
  https://www.python.org${win ? '   builds: https://github.com/streamlink/windows-builds' : '   builds: https://github.com/astral-sh/python-build-standalone'}
`);
  const pack = async (name, entries) => {
    const out = path.join(DIST, name);
    const part = path.join(work, name); // only a finished file gets its name in dist/
    await entries(part);
    fs.renameSync(part, out);
    return out;
  };
  const files = (dir, under) => walk(dir).sort().map((name) => ({ name: `${under}${name}`, file: path.join(dir, name), mode: isProgram(name) ? 0o755 : 0o644 }));
  const native = isNative(t);
  const outs = [];

  // The browser version. Try it for real when it's for this computer, then pack it.
  thirdParty(`Node.js ${sources.node.version} (MIT and others, see node/LICENSE)
  https://nodejs.org   source: https://github.com/nodejs/node`);
  if (native) await tryOut(app, { ffVersion, slVersion, ytVersion });
  outs.push(await pack(`kandicut-${shown}-browser-version-${id}.${win ? 'zip' : 'tar.gz'}`, (part) => (win
    ? run(BSDTAR, ['-a', '-cf', part, '-C', work, 'kandicut-browser-version'], { maxBuffer: 16 << 20 })
    : writeTarGz(part, files(app, 'kandicut-browser-version/')))));

  // The app: the same files and tools, inside Electron instead of next to Node.js.
  const electron = await download(asset(sources.electron.assets.find((a) => a.name === `electron-${sources.electron.tag_name}-${t.os}-${t.cpu}.zip`)));
  fs.rmSync(path.join(tools, 'node'), { recursive: true });
  thirdParty(`Electron ${sources.electron.tag_name} (MIT and others, see its LICENSE files)
  https://www.electronjs.org   source: https://github.com/electron/electron`);
  const inner = path.join(work, 'inner');
  for (const f of inGit.filter((n) => DESKTOP_FILES.test(n))) put(path.join(ROOT, f), path.join(inner, f));
  fs.writeFileSync(path.join(inner, 'package.json'), appPackageJson(version));
  fs.renameSync(tools, path.join(inner, 'tools'));
  if (t.os === 'darwin') {
    const icon = fs.readFileSync(path.join(ROOT, 'assets', 'icon-256.png'));
    outs.push(await pack(`kandicut-${shown}-${id}.tar.gz`, (part) => writeTarGz(part, macApp(electron, { version, icon, ours: files(inner, '') }))));
  } else {
    const folder = win ? 'KandiCUT' : 'kandicut-app';
    const dir = await unpack(electron, path.join(work, folder));
    renameElectron(dir, win);
    const program = path.join(dir, win ? 'KandiCUT.exe' : 'kandicut-app');
    checkProgram(program, t);
    if (win) {
      if (process.platform !== 'win32') throw new Error('The Windows app can only be built on Windows (its icon and name are set by a Windows program)');
      const text = { ProductName: 'KandiCUT', FileDescription: 'KandiCUT', CompanyName: 'ChampsDJ', LegalCopyright: 'MIT License', OriginalFilename: 'KandiCUT.exe', InternalName: 'KandiCUT' };
      const rcedit = await download(RCEDIT);
      await run(rcedit, [program, '--set-icon', path.join(ROOT, 'assets', 'kandicut.ico'), '--set-file-version', version, '--set-product-version', version, ...Object.entries(text).flatMap(([k, v]) => ['--set-version-string', k, v])]);
    }
    fs.renameSync(inner, path.join(dir, 'resources', 'app'));
    if (native) await tryDesktop(program, { ffVersion, slVersion, ytVersion });
    if (win) programs.push({ name: path.basename(program), sha256: await sha256(program) });
    outs.push(await pack(`kandicut-${shown}-${id}.${win ? 'zip' : 'tar.gz'}`, (part) => (win
      ? run(BSDTAR, ['-a', '-cf', part, '-C', work, folder], { maxBuffer: 16 << 20 })
      : writeTarGz(part, files(dir, `${folder}/`)))));
  }

  fs.rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  for (const out of outs) console.log(`✔ ${path.basename(out)}  ${(fs.statSync(out).size / 1048576).toFixed(0)} MB${native ? '  (started and checked here)' : '  (not run: made for another system)'}`);
  console.log(`  ${id}: Electron ${sources.electron.tag_name}, Node.js ${sources.node.version}, ffmpeg ${ffVersion}, streamlink ${slVersion}, yt-dlp ${ytVersion}`);
  return outs;
}

export const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });

/** An environment with nothing but the system's own programs on PATH, and settings in a throwaway folder. */
export function bareEnv(home, extra) {
  const PATH = process.platform === 'win32' ? ['', 'System32', 'System32\\WindowsPowerShell\\v1.0'].map((d) => path.join(process.env.SystemRoot, d)).join(';') : '/usr/bin:/bin';
  return { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(path|kandi_.*|electron_.*)$/i.test(k))), PATH, HOME: home, APPDATA: home, XDG_CONFIG_HOME: home, ...extra };
}

/** Does a link really reach the yt-dlp inside? This one leads nowhere, and yt-dlp has to be the one to say so. */
async function checkYtdlp(port) {
  const res = await fetch(`http://127.0.0.1:${port}/api/capture/start`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ event: 'Try', tool: 'yt-dlp', channelUrl: 'http://127.0.0.1:1/video' }) });
  const { error } = await res.json();
  if (!/^yt-dlp can't use that link: /.test(error)) throw new Error(`The packed app doesn't use its yt-dlp: ${error}`);
}

function checkTools(tools, expected, log) {
  for (const name of ['ffmpeg', 'ffprobe', 'streamlink', 'ytdlp']) if (!tools?.[name]?.ok) throw new Error(`The packed app can't run its ${name}: ${JSON.stringify(tools?.[name])}\n${log}`);
  if (!tools.ffmpeg.version.includes(expected.ffVersion) || !expected.slVersion.startsWith(tools.streamlink.version) || tools.ytdlp.version.replace(/\b0+(?=\d)/g, '') !== expected.ytVersion.replace(/\b0+(?=\d)/g, '')) throw new Error(`The packed app uses other tools than its own: ${JSON.stringify(tools)}`);
}

async function until(check, what, log, tries = 240) {
  for (let i = 0; i < tries; i++) {
    const v = await check().catch(() => null);
    if (v) return v;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`The packed app: timed out waiting for ${what}\n${log()}`);
}

/** Open the packed app's window (hidden), look at its page, and close it the way a user does. */
export async function tryDesktop(program, expected) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'kandi-try-'));
  const [port, debug] = [await freePort(), await freePort()];
  // With an option, as the Linux launcher passes one: that must never stop it from starting.
  const proc = spawn(program, ['--no-first-run'], { env: bareEnv(home, { PORT: String(port), KANDI_HIDDEN: '1', KANDI_DEBUG_PORT: String(debug) }), stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  for (const s of [proc.stdout, proc.stderr]) s.on('data', (d) => { log += d; });
  const gone = new Promise((r) => proc.once('exit', r));
  try {
    const state = await until(async () => { const s = await fetch(`http://127.0.0.1:${port}/api/state`).then((r) => r.json()); return s.tools && s; }, 'its server', () => log);
    checkTools(state.tools, expected, log);
    await checkYtdlp(port);
    const page = await until(async () => (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find((p) => p.type === 'page' && p.url.startsWith(`http://localhost:${port}/`)), 'its window', () => log);
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    let id = 0;
    const evaluate = (expression) => new Promise((resolve, reject) => {
      const mine = ++id;
      const on = (e) => {
        const m = JSON.parse(e.data);
        if (m.id !== mine) return;
        ws.removeEventListener('message', on);
        if (m.error || m.result.exceptionDetails) reject(new Error(JSON.stringify(m.error || m.result.exceptionDetails))); else resolve(m.result.result.value);
      };
      ws.addEventListener('message', on);
      ws.send(JSON.stringify({ id: mine, method: 'Runtime.evaluate', params: { expression, returnByValue: true, awaitPromise: true } }));
    });
    await until(() => evaluate(`document.querySelector('#conn').textContent === 'Connected'`), 'the page to connect', () => log);
    const page2 = await evaluate(`({ node: typeof require + typeof process, h264: document.createElement('video').canPlayType('video/mp4; codecs="avc1.64002A, mp4a.40.2"') })`);
    if (page2.node !== 'undefinedundefined') throw new Error('The page can reach Node.js, which it must not');
    if (page2.h264 !== 'probably') throw new Error('The window can\'t play the recordings (no H.264)');
    ws.send(JSON.stringify({ id: ++id, method: 'Runtime.evaluate', params: { expression: 'document.title = "close the window"' } }));
    const code = await Promise.race([gone, new Promise((r) => setTimeout(() => r('still open'), 20000))]);
    if (code !== 0) throw new Error(`Closing the window didn't quit the app (${code})\n${log}`);
    if (await fetch(`http://127.0.0.1:${port}/`).then(() => true, () => false)) throw new Error('The server kept running after the window closed');
    if (!walk(home).some((f) => f.endsWith('window/bounds.json'))) throw new Error('The app skipped its closing steps');
  } finally {
    stopProcess(proc);
    await gone;
    fs.rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  }
}

/** Start the packed app with nothing else on PATH: it must find its own tools and keep its settings outside its folder. */
export async function tryOut(app, expected) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'kandi-try-'));
  const port = await freePort();
  const proc = spawn(path.join(app, 'tools', 'node', process.platform === 'win32' ? 'node.exe' : 'node'), ['server/index.js'], { cwd: app, env: bareEnv(home, { PORT: String(port) }), stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  for (const s of [proc.stdout, proc.stderr]) s.on('data', (d) => { log += d; });
  try {
    const { tools } = await until(async () => { const s = await fetch(`http://127.0.0.1:${port}/api/state`).then((r) => r.json()); return s.tools && s; }, 'its server', () => log);
    checkTools(tools, expected, log);
    await checkYtdlp(port);
    if (fs.existsSync(path.join(app, 'data'))) throw new Error('The packed app wrote its settings into its own folder');
  } finally {
    const gone = new Promise((r) => (proc.exitCode === null ? proc.once('exit', r) : r()));
    stopProcess(proc);
    await gone;
    fs.rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

async function main() {
  const ids = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  for (const id of ids) if (!TARGETS[id]) throw new Error(`Unknown system ${id}. Choose from: ${Object.keys(TARGETS).join(', ')}`);
  const dirty = (await run('git', ['status', '--porcelain'], { cwd: ROOT })).stdout.trim();
  if (dirty && !process.argv.includes('--allow-dirty')) throw new Error('There are uncommitted changes. Commit them first, or use --allow-dirty for a trial.');
  fs.mkdirSync(CACHE, { recursive: true });
  const { version } = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

  const [nodes, electron, ffmpeg, streamlink, python, pypi, ytdlp, ytPypi] = await Promise.all([
    get('https://nodejs.org/dist/index.json').then((r) => r.json()),
    latest('electron/electron'), latest('BtbN/FFmpeg-Builds'), latest('streamlink/windows-builds'), latest('astral-sh/python-build-standalone'),
    get('https://pypi.org/pypi/streamlink/json').then((r) => r.json()),
    latest('yt-dlp/yt-dlp'), get('https://pypi.org/pypi/yt-dlp/json').then((r) => r.json()),
  ]);
  const node = { version: nodes.find((n) => n.lts).version };
  node.base = `https://nodejs.org/dist/${node.version}`;
  node.sums = await (await get(`${node.base}/SHASUMS256.txt`)).text();
  const sources = { node, electron, ffmpeg, streamlink, python, streamlinkPy: pypi.info.version, ytdlp, ytdlpPy: ytPypi.info.version, macFfmpeg: 'https://ffmpeg.martin-riedl.de' };

  // Old downloads go first, so dist/ never mixes two builds. The one that gets
  // started here is built last, with the computer to itself.
  for (const f of fs.readdirSync(DIST)) if (/^(kandicut-.*\.(zip|tar\.gz)|SHA256SUMS\.txt|CHECKSUMS\.md)$/.test(f)) fs.rmSync(path.join(DIST, f));
  const wanted = ids.length ? ids : Object.keys(TARGETS);
  const failed = [];
  const buildAll = (list) => Promise.all(list.map((id) => build(id, sources, version).catch((err) => { failed.push(`${id}: ${err.message}`); })));
  const outs = [...await buildAll(wanted.filter((id) => !isNative(TARGETS[id]))), ...await buildAll(wanted.filter((id) => isNative(TARGETS[id])))].flat();
  if (failed.length) throw new Error(failed.join('\n✖ '));
  const files = [];
  for (const f of outs) files.push({ name: path.basename(f), sha256: await sha256(f) });
  fs.writeFileSync(path.join(DIST, 'SHA256SUMS.txt'), files.map((f) => `${f.sha256}  ${f.name}\n`).join(''));
  fs.writeFileSync(path.join(DIST, 'CHECKSUMS.md'), checksumNotes([...files, ...programs]));
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  main().catch((err) => { console.error(`✖ ${err.message}`); process.exit(1); });
}
