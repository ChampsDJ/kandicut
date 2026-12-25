import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { VIDEO_EXTS } from './open-video.js';
import { findOnPath } from './platform.js';

// Shows the system's own "choose a folder" (or image, video or .zip) window and resolves with
// the chosen path, or null if it was canceled. A web page can't learn real
// folder paths on its own, so the local server opens the window for it.
//
// Windows: PowerShell + Windows Forms. macOS: AppleScript. Linux: kdialog or
// zenity, whichever is installed.
//
// The starting folder is passed as an argument or environment variable, never
// pasted into a script, so no path can inject code.

const TITLES = { folder: 'Choose a Folder for KandiCUT', image: 'Choose the Cover Image (the Main Lineup Flyer)', video: 'Choose a Video to Cut', addon: 'Choose the Add-On' };
const FILES = { image: { name: 'Images', exts: ['jpg', 'jpeg', 'png', 'webp'] }, video: { name: 'Videos', exts: VIDEO_EXTS }, addon: { name: 'Add-Ons', exts: ['zip'] } };

const windowsFile = (kind) => `$d = New-Object Windows.Forms.OpenFileDialog
$d.Title = '${TITLES[kind]}'
$d.Filter = '${FILES[kind].name}|${FILES[kind].exts.map((e) => `*.${e}`).join(';')}'
if ($env:KANDI_START_DIR) { $d.InitialDirectory = $env:KANDI_START_DIR }
if ($d.ShowDialog($owner) -eq [Windows.Forms.DialogResult]::OK) { Write-Output $d.FileName }`;

const WINDOWS_DIALOG = {
  folder: `$d = New-Object Windows.Forms.FolderBrowserDialog
$d.Description = '${TITLES.folder}'
$d.ShowNewFolderButton = $true
if ($env:KANDI_START_DIR) { $d.SelectedPath = $env:KANDI_START_DIR }
if ($d.ShowDialog($owner) -eq [Windows.Forms.DialogResult]::OK) { Write-Output $d.SelectedPath }`,
  image: windowsFile('image'),
  video: windowsFile('video'),
  addon: windowsFile('addon'),
};

const windowsScript = (kind) => `
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName System.Windows.Forms
[Windows.Forms.Application]::EnableVisualStyles()
# An invisible always-on-top owner window keeps the dialog in front of the browser.
$owner = New-Object Windows.Forms.Form
$owner.TopMost = $true
$owner.ShowInTaskbar = $false
$owner.Opacity = 0
$owner.StartPosition = 'CenterScreen'
$owner.Show()
$owner.Activate()
${WINDOWS_DIALOG[kind]}
$owner.Close()
`;

const MAC_TYPES = { image: ['public.jpeg', 'public.png', 'org.webmproject.webp'], video: ['public.movie', ...VIDEO_EXTS], addon: ['public.zip-archive', 'zip'] };

// error -128 is "User canceled".
const macScript = (kind) => {
  const choose = kind === 'folder'
    ? `choose folder with prompt "${TITLES.folder}"`
    : `choose file with prompt "${TITLES[kind]}" of type {${MAC_TYPES[kind].map((t) => `"${t}"`).join(', ')}}`;
  return `on run argv
  set startDir to item 1 of argv
  try
    activate
  end try
  try
    if startDir is "" then
      set picked to ${choose}
    else
      set picked to ${choose} default location (POSIX file startDir)
    end if
    return POSIX path of picked
  on error number -128
    return ""
  end try
end run`;
};

/** The folder itself, or the nearest one above it that exists ('' if none). */
export function nearestFolder(dir) {
  let d = String(dir || '');
  if (!path.isAbsolute(d)) return '';
  for (;;) {
    try { if (fs.statSync(d).isDirectory()) return d; } catch { /* missing or not readable: try the one above */ }
    const up = path.dirname(d);
    if (up === d) return '';
    d = up;
  }
}

/** What to run for a picker: { bin, args, env, stdin, cancelCode }. Throws if this system has none. */
export function pickerCommand(kind, start, { platform = process.platform, env = process.env, has = (n) => findOnPath(n, { env }).length > 0 } = {}) {
  if (platform === 'win32') {
    return { bin: 'powershell.exe', args: ['-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-Command', '-'], env: { KANDI_START_DIR: start }, stdin: windowsScript(kind) };
  }
  if (platform === 'darwin') return { bin: 'osascript', args: ['-e', macScript(kind), start] };

  if (!env.DISPLAY && !env.WAYLAND_DISPLAY) throw new Error('No desktop to show a window on. Type the path instead.');
  const kde = /KDE/i.test(env.XDG_CURRENT_DESKTOP || '');
  const tool = (kde ? ['kdialog', 'zenity'] : ['zenity', 'kdialog']).find(has);
  const { name, exts } = FILES[kind] || { exts: [] };
  const patterns = exts.flatMap((e) => [`*.${e}`, `*.${e.toUpperCase()}`]).join(' ');
  if (tool === 'zenity') {
    return { bin: tool, cancelCode: 1, args: ['--file-selection', `--title=${TITLES[kind]}`, ...(kind === 'folder' ? ['--directory'] : [`--file-filter=${name} | ${patterns}`]), ...(start ? [`--filename=${start.replace(/\/*$/, '/')}`] : [])] };
  }
  if (tool === 'kdialog') {
    return { bin: tool, cancelCode: 1, args: ['--title', TITLES[kind], ...(kind === 'folder' ? ['--getexistingdirectory', start || '/'] : ['--getopenfilename', start || '/', `${name} (${patterns})`])] };
  }
  throw new Error('Browse… needs zenity or kdialog. Install one of them, or type the path instead.');
}

/** The path a picker printed, or null if the window was canceled. */
export function pickerResult(code, stdout, stderr, cancelCode = 0) {
  const out = stdout.replace(/[\r\n]+$/, '');
  if (out) return out.length > 1 && !/^[A-Za-z]:\\$/.test(out) ? out.replace(/[\\/]$/, '') : out;
  // zenity and kdialog exit with 1 on Cancel, but also when they can't open a window.
  if (code === 0 || (code === cancelCode && !/(cannot|could not|failed to|unable to).*display/i.test(stderr))) return null;
  throw new Error(stderr.trim() || `Picker failed (exit ${code})`);
}

let busy = false;

/** Run a picker command. Only one window can be open at a time. */
export function runPicker(cmd) {
  if (busy) return Promise.reject(new Error('A picker is already open. Look for it behind other windows.'));
  busy = true;
  return new Promise((resolve, reject) => {
    const proc = spawn(cmd.bin, cmd.args, { env: { ...process.env, ...cmd.env }, windowsHide: true });
    let out = '';
    let err = '';
    proc.stdout.setEncoding('utf8').on('data', (c) => { out += c; });
    proc.stderr.setEncoding('utf8').on('data', (c) => { err += c; });
    proc.stdin.on('error', () => {}); // it quit without reading the script
    proc.on('error', reject);
    proc.on('close', (code) => {
      try { resolve(pickerResult(code, out, err, cmd.cancelCode)); } catch (e) { reject(e); }
    });
    proc.stdin.end(cmd.stdin || '');
  }).finally(() => { busy = false; });
}

export const pickFolder = async (start) => runPicker(pickerCommand('folder', nearestFolder(start)));
export const pickVideo = async (start) => runPicker(pickerCommand('video', nearestFolder(start)));
export const pickAddon = async (start) => runPicker(pickerCommand('addon', nearestFolder(start)));
export const pickImage = async (start) => runPicker(pickerCommand('image', nearestFolder(start)));
