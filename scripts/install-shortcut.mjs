// Puts an "MNL VODs" shortcut on your desktop (and, on Linux, in the app menu).
// Usage: npm run shortcut
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** macOS: a double-clickable script that opens in Terminal. */
export function macCommand(root) {
  return `#!/bin/sh\nexec /bin/sh '${path.posix.join(root, 'start.sh').replaceAll("'", "'\\''")}'\n`;
}

/** Linux: a desktop entry. Quoting rules: https://specifications.freedesktop.org/desktop-entry-spec/latest/exec-variables.html */
export function desktopEntry(root) {
  const string = (s) => s.replaceAll('\\', '\\\\'); // every value is unescaped once…
  const arg = (s) => string(`"${s.replace(/["`$\\]/g, '\\$&').replaceAll('%', '%%')}"`); // …and Exec's quotes once more
  return `[Desktop Entry]
Type=Application
Name=MNL VODs
Comment=Capture the MNL stream and cut it into DJ sets
Exec=/bin/sh ${arg(path.posix.join(root, 'start.sh'))}
Icon=${string(path.posix.join(root, 'assets', 'icon-256.png'))}
Terminal=true
Categories=AudioVideo;
`;
}

function write(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  fs.chmodSync(file, 0o755);
  console.log(`Created ${file}`);
}

function install() {
  if (process.platform === 'win32') {
    execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(ROOT, 'scripts', 'install-shortcut.ps1')], { stdio: 'inherit' });
  } else if (process.platform === 'darwin') {
    write(path.join(os.homedir(), 'Desktop', 'MNL VODs.command'), macCommand(ROOT));
  } else {
    write(path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'), 'applications', 'mnl-vods.desktop'), desktopEntry(ROOT));
    let desktop = path.join(os.homedir(), 'Desktop');
    try { desktop = execFileSync('xdg-user-dir', ['DESKTOP'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || desktop; } catch { /* use ~/Desktop */ }
    if (fs.existsSync(desktop) && path.resolve(desktop) !== os.homedir()) {
      const file = path.join(desktop, 'mnl-vods.desktop');
      write(file, desktopEntry(ROOT));
      // GNOME only runs desktop icons that are marked as trusted.
      try { execFileSync('gio', ['set', file, 'metadata::trusted', 'true'], { stdio: 'ignore' }); } catch { /* right-click → Allow Launching */ }
    }
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) install();
