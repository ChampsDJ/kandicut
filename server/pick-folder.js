import { spawn } from 'node:child_process';

// Shows the Windows "choose a folder" dialog and resolves with the chosen
// path, or null if it was cancelled. A web page can't learn real folder paths
// on its own, so the local server opens the dialog for it.
//
// The starting folder is passed through an environment variable, never pasted
// into the script, so no path can inject PowerShell code.
const SCRIPT = `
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
$d = New-Object Windows.Forms.FolderBrowserDialog
$d.Description = 'Choose where MNL VODs saves stream recordings'
$d.ShowNewFolderButton = $true
if ($env:MNL_START_DIR -and (Test-Path -LiteralPath $env:MNL_START_DIR)) { $d.SelectedPath = $env:MNL_START_DIR }
if ($d.ShowDialog($owner) -eq [Windows.Forms.DialogResult]::OK) { Write-Output $d.SelectedPath }
$owner.Close()
`;

const IMAGE_SCRIPT = `
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName System.Windows.Forms
[Windows.Forms.Application]::EnableVisualStyles()
$owner = New-Object Windows.Forms.Form
$owner.TopMost = $true
$owner.ShowInTaskbar = $false
$owner.Opacity = 0
$owner.StartPosition = 'CenterScreen'
$owner.Show()
$owner.Activate()
$d = New-Object Windows.Forms.OpenFileDialog
$d.Title = 'Choose the cover image (the main lineup flyer)'
$d.Filter = 'Images (*.jpg;*.jpeg;*.png;*.webp)|*.jpg;*.jpeg;*.png;*.webp'
if ($env:MNL_START_DIR -and (Test-Path -LiteralPath $env:MNL_START_DIR)) { $d.InitialDirectory = $env:MNL_START_DIR }
if ($d.ShowDialog($owner) -eq [Windows.Forms.DialogResult]::OK) { Write-Output $d.FileName }
$owner.Close()
`;

let busy = false;

export function pickFolder(startDir) {
  return runPicker(SCRIPT, startDir);
}

export function pickImage(startDir) {
  return runPicker(IMAGE_SCRIPT, startDir);
}

function runPicker(script, startDir) {
  if (process.platform !== 'win32') return Promise.reject(new Error('The picker only works on Windows. Type the path instead.'));
  if (busy) return Promise.reject(new Error('A picker is already open. Look for it behind other windows.'));
  busy = true;
  return new Promise((resolve, reject) => {
    const ps = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-Command', '-'], {
      env: { ...process.env, MNL_START_DIR: startDir || '' },
      windowsHide: true,
    });
    let out = '';
    let err = '';
    ps.stdout.on('data', (c) => { out += c; });
    ps.stderr.on('data', (c) => { err += c; });
    ps.on('error', (e) => { busy = false; reject(e); });
    ps.on('close', (code) => {
      busy = false;
      if (code !== 0 && !out.trim()) return reject(new Error(err.trim() || `Picker failed (exit ${code})`));
      resolve(out.trim() || null);
    });
    ps.stdin.end(script);
  });
}
