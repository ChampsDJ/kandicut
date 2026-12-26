// The desktop shortcuts for macOS and Linux. Used by install-shortcut.mjs and by
// the app's own menu, so nothing here runs on import.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

/** macOS: a double-clickable script that opens in Terminal. */
export function macCommand(root) {
  return `#!/bin/sh\nexec /bin/sh '${path.posix.join(root, 'scripts', 'start.sh').replaceAll("'", "'\\''")}'\n`;
}

/** Linux: a desktop entry. Quoting rules: https://specifications.freedesktop.org/desktop-entry-spec/latest/exec-variables.html */
export function desktopEntry(root, { start = path.posix.join(root, 'scripts', 'start.sh'), terminal = true } = {}) {
  const string = (s) => s.replaceAll('\\', '\\\\'); // every value is unescaped once…
  const arg = (s) => string(`"${s.replace(/["`$\\]/g, '\\$&').replaceAll('%', '%%')}"`); // …and Exec's quotes once more
  return `[Desktop Entry]
Type=Application
Name=KandiCUT
Comment=Record live streams and cut them into sets
Exec=/bin/sh ${arg(start)}
Icon=${string(path.posix.join(root, 'assets', 'icon-256.png'))}
Terminal=${terminal}
Categories=AudioVideo;
`;
}

/** Write a file that can be started. */
export function write(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  fs.chmodSync(file, 0o755);
  console.log(`Created ${file}`);
}

/** Linux: the app menu and the desktop. opts: see desktopEntry(). */
export function installLinux(root, opts) {
  write(path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'), 'applications', 'kandicut.desktop'), desktopEntry(root, opts));
  let desktop = path.join(os.homedir(), 'Desktop');
  try { desktop = execFileSync('xdg-user-dir', ['DESKTOP'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || desktop; } catch { /* use ~/Desktop */ }
  if (!fs.existsSync(desktop) || path.resolve(desktop) === os.homedir()) return;
  const file = path.join(desktop, 'kandicut.desktop');
  write(file, desktopEntry(root, opts));
  // GNOME only runs desktop icons that are marked as trusted.
  try { execFileSync('gio', ['set', file, 'metadata::trusted', 'true'], { stdio: 'ignore' }); } catch { /* right-click → Allow Launching */ }
}
