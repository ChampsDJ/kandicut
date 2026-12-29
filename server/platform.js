// Everything that differs between Windows, macOS and Linux, in one place.
// The functions take the platform (and environment) as arguments, so the
// tests can check all three from any of them.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const pathsFor = (platform) => (platform === 'win32' ? path.win32 : path.posix);

/** Where recordings go until the user picks a folder. */
export function defaultFolders(platform = process.platform, home = os.homedir()) {
  if (platform === 'win32') return { outputDir: path.win32.join(home, 'Videos', 'KandiCUT') };
  return { outputDir: path.posix.join(home, platform === 'darwin' ? 'Movies' : 'Videos', 'KandiCUT') };
}

/** What the page needs to know to show the right paths and words. */
export function platformInfo(platform = process.platform, home = os.homedir()) {
  const at = (...p) => path.posix.join(home, ...p);
  const common = { os: platform, sep: pathsFor(platform).sep };
  if (platform === 'win32') {
    return { ...common, trash: 'Recycle Bin', terminal: 'Command Prompt',
      install: 'Install streamlink from streamlink.github.io, yt-dlp from github.com/yt-dlp/yt-dlp and a full ffmpeg build from gyan.dev.' };
  }
  return { ...common, trash: 'Trash', terminal: 'Terminal',
    install: platform === 'darwin' ? 'With Homebrew: brew install streamlink yt-dlp ffmpeg' : 'Install streamlink, yt-dlp and ffmpeg with your package manager.' };
}

/** "~/Videos" → "/home/you/Videos". */
export function expandHome(value, platform = process.platform, home = os.homedir()) {
  const s = String(value ?? '').trim();
  return /^~(?=$|[\\/])/.test(s) ? pathsFor(platform).join(home, s.slice(1)) : s;
}

/** A path in a form that can be compared: Windows and macOS ignore case, Linux doesn't. */
export function pathKey(p, platform = process.platform) {
  const full = pathsFor(platform).resolve(String(p));
  return platform === 'win32' || platform === 'darwin' ? full.toLowerCase() : full;
}
export const samePath = (a, b, platform = process.platform) => pathKey(a, platform) === pathKey(b, platform);

/** The command that opens a folder or a web page. */
export function openCommand(platform = process.platform) {
  return { win32: 'explorer.exe', darwin: 'open' }[platform] || 'xdg-open';
}

/** Open a folder or web page. A missing opener is reported, never thrown: it mustn't take the server down. */
export function openPath(target, onError = () => {}, bin = openCommand()) {
  // Without the app window's own setting, which would break other Electron apps.
  const { ELECTRON_RUN_AS_NODE, ...env } = process.env;
  const proc = spawn(bin, [target], { detached: true, stdio: 'ignore', env });
  proc.on('error', (err) => onError(new Error(`Couldn't open ${target} (${bin}: ${err.code || err.message})`)));
  proc.unref();
}

/** The command that shows a file in its folder. Linux has none that works everywhere, so there the folder opens. */
export function showCommand(file, platform = process.platform) {
  if (platform === 'win32') return { bin: 'explorer.exe', args: [`/select,"${file}"`], verbatim: true }; // Explorer has its own idea of quotes
  if (platform === 'darwin') return { bin: 'open', args: ['-R', file] };
  return { bin: 'xdg-open', args: [path.posix.dirname(file)] };
}

/** Show a file in its folder. */
export function showFile(file, onError = () => {}, { bin, args, verbatim = false } = showCommand(file)) {
  const { ELECTRON_RUN_AS_NODE, ...env } = process.env;
  const proc = spawn(bin, args, { detached: true, stdio: 'ignore', env, windowsVerbatimArguments: verbatim });
  proc.on('error', (err) => onError(new Error(`Couldn't show ${file} (${bin}: ${err.code || err.message})`)));
  proc.unref();
}

/**
 * PATH plus the folders where Homebrew, MacPorts, pip/pipx and snap put
 * programs. An app started from a desktop icon often gets a PATH without them.
 */
export function extendedPath(current = '', platform = process.platform, home = os.homedir(), exists = fs.existsSync) {
  if (platform === 'win32') return current;
  const have = String(current || '').split(':').filter(Boolean);
  const extra = ['/opt/homebrew/bin', '/usr/local/bin', '/opt/local/bin', '/usr/bin', '/bin', '/snap/bin', path.posix.join(home, '.local/bin')];
  return [...have, ...extra.filter((d) => !have.includes(d) && exists(d))].join(':');
}

/** Where a downloaded app keeps settings, so replacing its folder doesn't lose them. */
export function userDataDir(platform = process.platform, env = process.env, home = os.homedir()) {
  const p = pathsFor(platform);
  if (platform === 'win32') return p.join(env.APPDATA || p.join(home, 'AppData', 'Roaming'), 'kandicut');
  if (platform === 'darwin') return p.join(home, 'Library', 'Application Support', 'kandicut');
  return p.join(env.XDG_CONFIG_HOME || p.join(home, '.config'), 'kandicut');
}

/**
 * Before 3.0 the app had another name, and its settings folder too. Copy them
 * over the first time; the old folder stays as it was.
 * Not the audio analysis and the window's own files: those are made again.
 */
export function moveOldData(dir) {
  const old = path.join(path.dirname(dir), 'mnl-vods');
  if (fs.existsSync(path.join(dir, 'config.json')) || !fs.existsSync(path.join(old, 'config.json'))) return false;
  fs.mkdirSync(dir, { recursive: true });
  if (fs.existsSync(path.join(old, 'projects'))) fs.cpSync(path.join(old, 'projects'), path.join(dir, 'projects'), { recursive: true });
  fs.copyFileSync(path.join(old, 'config.json'), path.join(dir, 'config.json')); // last: it says the rest is there
  return true;
}

/** Folders of the ffmpeg, streamlink and yt-dlp that come with a downloaded app (scripts/package.mjs). None in a copy from git. */
export function bundledDirs(root) {
  return [['ffmpeg'], ['streamlink', 'bin'], ['yt-dlp']].map((d) => path.join(root, 'tools', ...d)).filter((d) => fs.existsSync(d));
}

/** The full path of a program in one of these folders of the app; anything else is returned as it is. */
export function bundledTool(bin, dirs) {
  if (path.basename(bin) !== bin) return bin;
  return findOnPath(bin, { env: { PATH: dirs.join(path.delimiter) } })[0] || bin;
}

/** Every copy of a program on PATH, first match first. */
export function findOnPath(name, { platform = process.platform, env = process.env } = {}) {
  const p = pathsFor(platform);
  const dirs = String(env.PATH ?? env.Path ?? '').split(p.delimiter).map((d) => d.replace(/^"|"$/g, '')).filter((d) => p.isAbsolute(d));
  const file = platform === 'win32' && !/\.exe$/i.test(name) ? `${name}.exe` : name;
  const found = [];
  for (const dir of dirs) {
    const full = p.join(dir, file);
    try {
      if (!fs.statSync(full).isFile()) continue;
      if (platform !== 'win32') fs.accessSync(full, fs.constants.X_OK);
      if (!found.includes(full)) found.push(full);
    } catch { /* not in this folder */ }
  }
  return found;
}

/**
 * Quote one argument for the terminal: Command Prompt on Windows, sh elsewhere. A set's name can come from anywhere, so nothing in it may
 * run. Command Prompt doesn't know \" and also fills in %NAMES% between quotes, so for a " or % the quotes are closed for a moment.
 */
export function quoteArg(arg, platform = process.platform) {
  const a = String(arg).replace(/[\x00-\x1f\x7f]+/g, ' '); // a line break or Ctrl+U in a pasted text is a key that's pressed
  if (platform === 'win32') {
    if (a !== '' && !/[\s"%&^|<>()]/.test(a)) return a;
    // Backslashes right before a quote count double.
    return `"${a.replace(/(\\*)(["%])/g, (_, slashes, c) => `${slashes}${slashes}"${c === '"' ? '\\^"' : '^%'}"`).replace(/\\+$/, '$&$&')}"`;
  }
  return /^[\w@%+=:,./-]+$/.test(a) ? a : `'${a.replaceAll("'", "'\\''")}'`;
}

/** Several commands as one paste-able block: each runs only if the one before it worked. */
export function joinCommands(lines, platform = process.platform) {
  return lines.join(platform === 'win32' ? ' && ^\n' : ' && \\\n');
}

/** The command that makes a folder, and any folders above it. */
export function makeFolderCommand(dir, platform = process.platform) {
  return `mkdir ${platform === 'win32' ? '' : '-p '}${quoteArg(dir, platform)}`;
}

/** Windows looks for a program in the current folder before PATH, where anyone may have put one. This turns that off, also for the programs we start. */
export const onlyFromPath = (platform = process.platform) => (platform === 'win32' ? { NoDefaultCurrentDirectoryInExePath: '1' } : {});

const alive = (proc) => proc?.pid && proc.exitCode === null && proc.signalCode === null;

/**
 * Stop a program we started. Windows: end it and everything it started
 * (launchers spawn children). Elsewhere: ask politely, as Ctrl+C does, so
 * streamlink and ffmpeg can close their files, then insist.
 */
export function stopProcess(proc, { platform = process.platform, graceMs = 4000 } = {}) {
  if (!alive(proc)) return;
  if (platform === 'win32') {
    spawn('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { windowsHide: true }).on('error', () => {});
    return;
  }
  proc.kill('SIGINT');
  const timers = ['SIGTERM', 'SIGKILL'].map((sig, i) => setTimeout(() => { if (alive(proc)) proc.kill(sig); }, graceMs * (i + 1)));
  for (const t of timers) t.unref();
  proc.once('exit', () => timers.forEach(clearTimeout));
}
