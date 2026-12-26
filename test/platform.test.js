// What differs between Windows, macOS and Linux: folders, quoting, opening
// things, finding programs, stopping them, the pickers and the shortcuts.
// Most of it is checked for all three systems from whichever one this runs on.

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { execFileSync, spawn } from 'node:child_process';
import {
  defaultFolders, platformInfo, expandHome, pathKey, samePath, openCommand, openPath, showCommand, showFile,
  extendedPath, findOnPath, quoteArg, joinCommands, makeFolderCommand, stopProcess,
} from '../server/platform.js';
import { pickerCommand, pickerResult, runPicker, nearestFolder } from '../server/pick-folder.js';
import { macCommand, desktopEntry } from '../scripts/shortcut-files.mjs';
import { ROOT, tempDir, sleep } from './helpers/harness.js';

const WIN = process.platform === 'win32';
const tmp = tempDir('platform-test');
after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

// ---- folders and paths -----------------------------------------------------------

test('each system gets sensible default folders', () => {
  assert.deepEqual(defaultFolders('win32', 'C:\\Users\\dj'), { outputDir: 'C:\\Users\\dj\\Videos\\KandiCUT' });
  assert.deepEqual(defaultFolders('darwin', '/Users/dj'), { outputDir: '/Users/dj/Movies/KandiCUT' });
  assert.deepEqual(defaultFolders('linux', '/home/dj'), { outputDir: '/home/dj/Videos/KandiCUT' });
});

test('the page is told the separator and trash name', () => {
  assert.deepEqual([platformInfo('win32').sep, platformInfo('win32').trash], ['\\', 'Recycle Bin']);
  for (const os of ['darwin', 'linux']) {
    const info = platformInfo(os, '/home/dj');
    assert.deepEqual([info.os, info.sep, info.trash], [os, '/', 'Trash']);
  }
  assert.match(platformInfo('darwin', '/Users/dj').install, /brew install streamlink yt-dlp ffmpeg/);
});

test('~ means the home folder', () => {
  assert.equal(expandHome('~/Videos', 'linux', '/home/dj'), '/home/dj/Videos');
  assert.equal(expandHome(' ~ ', 'darwin', '/Users/dj'), '/Users/dj');
  assert.equal(expandHome('~\\Videos', 'win32', 'C:\\Users\\dj'), 'C:\\Users\\dj\\Videos');
  assert.equal(expandHome('~other/x', 'linux', '/home/dj'), '~other/x');
  assert.equal(expandHome('/a/~/b', 'linux', '/home/dj'), '/a/~/b');
  assert.equal(expandHome(undefined, 'linux', '/home/dj'), '');
});

test('paths differing only in case are the same on Windows and macOS, not on Linux', () => {
  assert.ok(samePath('C:\\Rec\\', 'c:\\rec', 'win32'));
  assert.ok(samePath('/Users/dj/Rec', '/users/dj/rec/', 'darwin'));
  assert.ok(!samePath('/home/dj/Rec', '/home/dj/rec', 'linux'));
  assert.equal(pathKey('/home/dj/x/../Rec/', 'linux'), '/home/dj/Rec');
});

// ---- programs --------------------------------------------------------------------

test('PATH gains the Homebrew, pipx and snap folders that exist, after what was there', () => {
  const exists = (d) => ['/opt/homebrew/bin', '/usr/bin', '/home/dj/.local/bin'].includes(d);
  assert.equal(extendedPath('/usr/bin:/custom', 'darwin', '/home/dj', exists), '/usr/bin:/custom:/opt/homebrew/bin:/home/dj/.local/bin');
  assert.equal(extendedPath('', 'linux', '/home/dj', exists), '/opt/homebrew/bin:/usr/bin:/home/dj/.local/bin');
  assert.equal(extendedPath('C:\\x;D:\\y', 'win32'), 'C:\\x;D:\\y');
});

test('finds every copy of a program on PATH, in order', () => {
  const name = WIN ? 'tool.exe' : 'tool';
  const dirs = ['a', 'b b', 'none', 'folder'].map((d) => path.join(tmp, 'path', d));
  for (const d of dirs) fs.mkdirSync(d, { recursive: true });
  for (const d of dirs.slice(0, 2)) fs.writeFileSync(path.join(d, name), '', { mode: 0o755 });
  fs.mkdirSync(path.join(dirs[3], name)); // a folder with that name isn't a program
  if (!WIN) fs.writeFileSync(path.join(dirs[2], name), '', { mode: 0o644 }); // nor is a file that can't be run
  const env = { PATH: [dirs[1], 'relative', '', ...dirs, dirs[1]].join(path.delimiter) };
  assert.deepEqual(findOnPath('tool', { env }), [path.join(dirs[1], name), path.join(dirs[0], name)]);
  assert.deepEqual(findOnPath('missing', { env }), []);
});

test('copied commands are quoted for the system\'s own terminal', () => {
  assert.equal(quoteArg('C:\\My Sets\\a.mp4', 'win32'), '"C:\\My Sets\\a.mp4"');
  assert.equal(quoteArg('+faststart', 'win32'), '+faststart');
  assert.equal(quoteArg('/home/dj/a_1.mp4', 'linux'), '/home/dj/a_1.mp4');
  assert.equal(quoteArg('/home/dj/KandiCUT/$(x) `y` "z".mp4', 'linux'), '\'/home/dj/KandiCUT/$(x) `y` "z".mp4\'');
  assert.equal(quoteArg("DJ's.mp4", 'darwin'), "'DJ'\\''s.mp4'");
  assert.equal(quoteArg('', 'linux'), "''");
  assert.equal(makeFolderCommand('D:\\My Sets\\Vol_1', 'win32'), 'mkdir "D:\\My Sets\\Vol_1"');
  assert.equal(makeFolderCommand('/home/dj/My Sets', 'linux'), "mkdir -p '/home/dj/My Sets'");
  assert.equal(joinCommands(['a', 'b'], 'win32'), 'a && ^\nb');
  assert.equal(joinCommands(['a', 'b'], 'linux'), 'a && \\\nb');
});

test('each system opens folders with its own command, and a missing one is only reported', async () => {
  assert.deepEqual(['win32', 'darwin', 'linux'].map(openCommand), ['explorer.exe', 'open', 'xdg-open']);
  const err = await new Promise((resolve) => openPath('/x', resolve, 'kandi-no-such-opener'));
  assert.match(err.message, /Couldn't open \/x \(kandi-no-such-opener/);
});

test('a file is shown in its folder, on every system', async () => {
  assert.deepEqual(showCommand('E:\\My Sets\\Day 1.mp4', 'win32'), { bin: 'explorer.exe', args: ['/select,"E:\\My Sets\\Day 1.mp4"'], verbatim: true });
  assert.deepEqual(showCommand('/Users/dj/Sets/Day 1.mp4', 'darwin'), { bin: 'open', args: ['-R', '/Users/dj/Sets/Day 1.mp4'] });
  assert.deepEqual(showCommand('/home/dj/Sets/Day 1.mp4', 'linux'), { bin: 'xdg-open', args: ['/home/dj/Sets'] });
  const err = await new Promise((resolve) => showFile('/x/y', resolve, { bin: 'kandi-no-such-opener', args: [] }));
  assert.match(err.message, /Couldn't show \/x\/y \(kandi-no-such-opener/);
});

/** Stands in for a child process: notes the signals and ends on `diesOn`. */
function fakeProc(diesOn) {
  const p = Object.assign(new EventEmitter(), { pid: 1, exitCode: null, signalCode: null, signals: [] });
  p.kill = (s) => { p.signals.push(s); if (s === diesOn) { p.signalCode = s; p.emit('exit'); } };
  return p;
}

test('on macOS and Linux, programs are asked to stop first and forced only if they don\'t', async () => {
  for (const [diesOn, signals] of [['SIGINT', ['SIGINT']], ['SIGTERM', ['SIGINT', 'SIGTERM']], ['SIGKILL', ['SIGINT', 'SIGTERM', 'SIGKILL']]]) {
    const p = fakeProc(diesOn);
    stopProcess(p, { platform: 'linux', graceMs: 20 });
    await sleep(120);
    assert.deepEqual(p.signals, signals);
  }
  const gone = Object.assign(fakeProc(), { exitCode: 0 });
  stopProcess(gone, { platform: 'linux', graceMs: 20 });
  assert.deepEqual(gone.signals, [], 'nothing is sent to a program that already ended');
  stopProcess(null);
});

test('stopping a real program works on this system', async () => {
  const proc = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)']);
  await new Promise((r) => proc.once('spawn', r));
  const exited = new Promise((r) => proc.once('exit', r));
  stopProcess(proc);
  await exited;
});

// ---- Browse… ---------------------------------------------------------------------

test('Windows and macOS pickers get the start folder as data, never inside the script', () => {
  const nasty = '/x"; do shell script "rm -rf ~';
  const win = pickerCommand('folder', nasty, { platform: 'win32' });
  assert.equal(win.bin, 'powershell.exe');
  assert.equal(win.env.KANDI_START_DIR, nasty);
  assert.ok(!win.stdin.includes(nasty));
  for (const [kind, verb] of [['folder', 'choose folder'], ['image', 'choose file'], ['video', 'choose file'], ['addon', 'choose file']]) {
    const mac = pickerCommand(kind, nasty, { platform: 'darwin' });
    assert.equal(mac.bin, 'osascript');
    assert.equal(mac.args.at(-1), nasty);
    assert.ok(mac.args[1].includes(verb) && !mac.args[1].includes(nasty));
  }
});

test('Linux uses whichever picker is installed, the desktop\'s own first', () => {
  const linux = (kind, { env = {}, tools = ['zenity', 'kdialog'] } = {}) =>
    pickerCommand(kind, '/home/dj', { platform: 'linux', env: { DISPLAY: ':0', ...env }, has: (n) => tools.includes(n) });
  assert.deepEqual(linux('folder').args.filter((a) => !a.startsWith('--title')), ['--file-selection', '--directory', '--filename=/home/dj/']);
  assert.equal(linux('folder').bin, 'zenity');
  assert.equal(linux('folder', { env: { XDG_CURRENT_DESKTOP: 'KDE' } }).bin, 'kdialog');
  assert.equal(linux('folder', { env: { XDG_CURRENT_DESKTOP: 'KDE' }, tools: ['zenity'] }).bin, 'zenity');
  const kd = linux('image', { tools: ['kdialog'] });
  assert.deepEqual([kd.bin, ...kd.args.slice(2, 4)], ['kdialog', '--getopenfilename', '/home/dj']);
  assert.match(linux('image').args.join(' '), /\*\.webp/);
  assert.match(linux('video').args.join(' '), /Videos \| .*\*\.MKV/);
  assert.throws(() => linux('folder', { tools: [] }), /zenity or kdialog/);
  assert.throws(() => linux('folder', { env: { DISPLAY: '' } }), /No desktop/);
  assert.equal(linux('folder', { env: { DISPLAY: '', WAYLAND_DISPLAY: 'wayland-0' } }).bin, 'zenity');
});

test('picker answers: a path, Cancel, or a real error', () => {
  assert.equal(pickerResult(0, '/Users/dj/KandiCUT/\n', ''), '/Users/dj/KandiCUT');
  assert.equal(pickerResult(0, 'D:\\Sets\r\n', ''), 'D:\\Sets');
  assert.equal(pickerResult(0, 'D:\\\r\n', ''), 'D:\\', 'a drive keeps its slash');
  assert.equal(pickerResult(0, '/\n', ''), '/');
  assert.equal(pickerResult(0, '\n', ''), null, 'macOS and Windows: canceled');
  assert.equal(pickerResult(1, '', 'Gtk-WARNING: Error loading theme', 1), null, 'Linux: canceled');
  assert.throws(() => pickerResult(1, '', 'cannot open display: :0', 1), /cannot open display/);
  assert.throws(() => pickerResult(127, '', '', 1), /exit 127/);
  assert.throws(() => pickerResult(1, '', 'execution error: No user interaction allowed. (-1713)'), /No user interaction/, 'macOS and Windows: 1 is a failure');
  assert.deepEqual(['win32', 'darwin'].map((platform) => pickerCommand('folder', '', { platform }).cancelCode), [undefined, undefined]);
});

test('running a picker: returns the path, allows one at a time, and recovers from errors', async () => {
  const node = (code) => ({ bin: process.execPath, args: ['-e', code], env: { KANDI_START_DIR: 'Ünï cödé' } });
  const first = runPicker(node('setTimeout(() => console.log(process.env.KANDI_START_DIR), 200)'));
  await assert.rejects(runPicker(node('')), /already open/);
  assert.equal(await first, 'Ünï cödé');
  await assert.rejects(runPicker({ bin: 'kandi-no-such-picker', args: [] }), /ENOENT/);
  await assert.rejects(runPicker(node('console.error("boom"); process.exit(3)')), /boom/);
  assert.equal(await runPicker(node('')), null, 'usable again after errors');
});

test('pickers start in the nearest folder that exists', () => {
  assert.equal(nearestFolder(path.join(tmp, 'not', 'there')), tmp);
  assert.equal(nearestFolder(tmp), tmp);
  assert.equal(nearestFolder(path.join(tmp, 'bad\0name', 'x')), tmp, 'a folder that can\'t be looked at is skipped');
  assert.equal(nearestFolder('relative'), '');
  assert.equal(nearestFolder(''), '');
});

test('the Windows picker scripts are valid PowerShell', { skip: !WIN && 'Windows only' }, () => {
  for (const kind of ['folder', 'image', 'video', 'addon']) {
    const script = pickerCommand(kind, '', { platform: 'win32' }).stdin;
    execFileSync('powershell.exe', ['-NoProfile', '-Command', '[void][scriptblock]::Create($env:KANDI_SCRIPT)'], { env: { ...process.env, KANDI_SCRIPT: script }, stdio: 'pipe' });
  }
});

// ---- launchers -------------------------------------------------------------------

const SH = WIN ? ['C:/Program Files/Git/bin/sh.exe', 'C:/Program Files/Git/usr/bin/sh.exe'].find((f) => fs.existsSync(f)) : '/bin/sh';
const needsSh = { skip: !SH && 'needs sh (Git for Windows has one)' };

test('start.sh and the macOS shortcut start the app from a folder with spaces and quotes', needsSh, () => {
  const root = path.join(tmp, "DJ's $HOME app");
  const bin = path.join(tmp, 'fakebin');
  fs.mkdirSync(path.join(root, 'scripts'), { recursive: true });
  fs.mkdirSync(bin, { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'scripts', 'start.sh'), path.join(root, 'scripts', 'start.sh'));
  fs.writeFileSync(path.join(bin, 'node'), '#!/bin/sh\n[ "$1" = -p ] && { echo 22; exit; }\necho "node $*"\nbasename "$PWD"\nexit 7\n', { mode: 0o755 });
  const shortcut = path.join(tmp, 'KandiCUT.command');
  fs.writeFileSync(shortcut, macCommand(root.replaceAll('\\', '/')));
  const env = { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}` };
  for (const script of [path.join(root, 'scripts', 'start.sh'), shortcut]) {
    let out;
    try { execFileSync(SH, [script.replaceAll('\\', '/')], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); } catch (err) { out = err; }
    assert.equal(out?.status, 7, `node's exit code is passed on: ${out?.stderr}`);
    assert.equal(out.stdout, "node server/index.js --open\nDJ's $HOME app\n");
  }
});

test('start.sh skips a node that is too old and takes the newest one nvm has', needsSh, () => {
  const home = path.join(tmp, 'nvm home');
  const fake = (dir, major) => {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'node'), `#!/bin/sh\n[ "$1" = -p ] && { echo ${major}; exit; }\necho "started ${major}"\n`, { mode: 0o755 });
  };
  const old = path.join(tmp, 'oldbin');
  fake(old, 12);
  const run = () => {
    const env = { ...process.env, HOME: home, PATH: `${old}${path.delimiter}${process.env.PATH}` };
    return execFileSync(SH, [path.join(ROOT, 'scripts', 'start.sh').replaceAll('\\', '/')], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  };
  for (const v of [9, 998, 999, 99]) fake(path.join(home, '.nvm', 'versions', 'node', `v${v}.1.0`, 'bin'), v);
  assert.equal(run(), 'started 999\n');
});

test('the Linux desktop entry quotes odd folder names', () => {
  const plain = desktopEntry('/home/dj/kandicut');
  assert.match(plain, /^Exec=\/bin\/sh "\/home\/dj\/kandicut\/scripts\/start\.sh"$/m);
  assert.match(plain, /^Icon=\/home\/dj\/kandicut\/assets\/icon-256\.png$/m);
  assert.match(plain, /^Terminal=true$/m);
  assert.match(desktopEntry('/home/dj/100% "Neon" $x'), /^Exec=\/bin\/sh "\/home\/dj\/100%% \\\\"Neon\\\\" \\\\\$x\/scripts\/start\.sh"$/m);
});

test('the launchers have the line endings their systems need', () => {
  assert.ok(!fs.readFileSync(path.join(ROOT, 'scripts', 'start.sh'), 'utf8').includes('\r'));
  assert.ok(fs.existsSync(path.join(ROOT, 'assets', 'icon-256.png')));
});
