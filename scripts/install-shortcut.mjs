// Puts an "KandiCUT" shortcut for the browser version on your desktop (and, on
// Linux, in the app menu).
// Usage: npm run shortcut
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { installLinux, macCommand, write } from './shortcut-files.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

if (process.platform === 'win32') {
  execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(ROOT, 'scripts', 'install-shortcut.ps1')], { stdio: 'inherit' });
} else if (process.platform === 'darwin') {
  write(path.join(os.homedir(), 'Desktop', 'KandiCUT.command'), macCommand(ROOT));
} else {
  installLinux(ROOT);
}
