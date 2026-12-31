// The app window's decisions, apart from Electron so the tests can check them.

import path from 'node:path';
import { ideaLink, reportLink } from '../public/js/links.js';

/** Pages that may open inside the window: only the app's own. */
export function isOwnPage(url, page) {
  try { return new URL(url).origin === new URL(page).origin; } catch { return false; }
}

/** Links that may be handed to the browser. Never file:, or a program's own scheme. */
export function isWebLink(url) {
  try { return ['https:', 'http:'].includes(new URL(url).protocol); } catch { return false; }
}

/** What may leave the window: links to the web, and the one email that reports a problem. */
export const mayOpen = (url, version) => isWebLink(url) || [reportLink(version), ideaLink()].includes(url);

/** The tutorials of this version: the ones on main are about the newest, which not every computer can have. A copy from Git may have no tag yet. */
export const tutorialsLink = (version, released) => `https://github.com/ChampsDJ/kandicut/tree/${released ? `v${version}` : 'main'}/docs/tutorials`;

/** Colors for the window's buttons, if the page sent real ones. */
export function frameColors({ color, symbolColor } = {}) {
  return [color, symbolColor].every((c) => /^#[0-9a-f]{6}$/i.test(c)) ? { color, symbolColor } : null;
}

/** What to ask before quitting, or null if nothing is running. */
export function quitQuestion({ capturing, working, held }) {
  if (capturing) return { message: 'A Capture Is Running. Quit Anyway?', detail: 'The recording stops here, and a scheduled one won\'t start. What was recorded so far is kept.' };
  if (working) return { message: 'A Job Is Still Running. Quit Anyway?', detail: 'Unfinished converts and exports are canceled. Your recordings and finished sets are kept.' };
  if (held?.length) return { message: 'Something Is Still Being Finished. Quit Anyway?', detail: `${held[0]}. That's finished first, but you won't see whether it worked.` };
  return null;
}

/** The same status, read from the state of a server the app didn't start. */
export function statusOf(state) {
  return {
    capturing: (state.captures || []).some((c) => c.status !== 'idle'),
    working: (state.jobs || []).some((j) => ['queued', 'running'].includes(j.status) && j.type !== 'loudness'),
    held: [],
  };
}

/** The window's size from last time, if it makes sense. Without a position, the system centers it. */
export function savedBounds(saved) {
  const ok = saved && ['width', 'height'].every((k) => Number.isFinite(saved[k]) && saved[k] >= 500 && saved[k] <= 10000);
  return ok ? { width: Math.round(saved.width), height: Math.round(saved.height) } : { width: 1500, height: 950 };
}

/**
 * Windows takes the taskbar's icon from the Start menu shortcut, which Electron made for the first notification of KandiCUT 3.3 to 3.5.1.
 * If that copy of the app is gone, so is the icon: point it to this one. Any other shortcut stays as it is.
 */
export function repairShortcut(link, program, { shell, exists }) {
  if (!exists(link)) return false;
  let old;
  try { old = shell.readShortcutLink(link).target; } catch { return false; }
  if (!old || exists(old)) return false;
  return shell.writeShortcutLink(link, 'update', { target: program, cwd: path.dirname(program), icon: program, iconIndex: 0 });
}

/** What opens the app, for shortcuts and restarts. On Windows that's KandiCUT.exe with its splash screen (launcher.cs), and not the program that runs. */
export function opener(program, { platform = process.platform, exists }) {
  if (platform !== 'win32') return program;
  const dir = path.win32.dirname(program);
  // It's next to the program, or next to the app/ folder that has it (server/layout.js).
  const places = [dir, ...(path.win32.basename(dir) === 'app' ? [path.win32.dirname(dir)] : [])].map((d) => path.win32.join(d, 'KandiCUT.exe'));
  return places.find((f) => exists(f)) || program;
}

/**
 * What app.relaunch() is called with. Only Windows needs another program, for the splash screen. With one named, Electron leaves out the options the app
 * was started with, and without --no-sandbox it doesn't start on some Linux systems (3.7 didn't come back there).
 */
export const relaunchWith = (own, platform = process.platform) => (platform === 'win32' ? [{ execPath: own }] : []);

/**
 * The language for Electron, or null for its own choice. The app is in English, so on Windows and Linux only two of Electron's languages come along
 * (trimElectron in scripts/desktop-package.mjs). They still decide how dates and times look: outside the US that's the British way, day first and 24 hours.
 */
export function electronLanguage(preferred, platform = process.platform) {
  const first = preferred?.[0] || 'en-US';
  return platform === 'darwin' || /^en$|[-_]US\b/i.test(first) ? null : 'en-GB';
}

/**
 * Is an update being installed that began when the app was closed? Gives its folder, or ''. `state` is app-update.json. After a crash or a power cut
 * the number of that process can belong to another program, so it only counts for a few minutes.
 */
export function beingUpdated(state, { now = Date.now(), alive }) {
  const { work, helper } = state || {};
  return work && helper?.pid && now - helper.at >= 0 && now - helper.at < 5 * 60000 && alive(helper.pid) ? work : '';
}

/** How far the work is, on the app's icon on the taskbar or in the Dock. Below 0: nothing to show. Until something is known, it only shows that it's busy. */
export function showProgress(win, progress) {
  if (!win || win.isDestroyed()) return;
  if (progress < 0) win.setProgressBar(-1);
  else if (progress === 0) win.setProgressBar(2, { mode: 'indeterminate' });
  else win.setProgressBar(progress, { mode: 'normal' });
}

/** Blink the app's icon (on a Mac it jumps) until somebody looks, unless they already do. The same on every system. */
export function blink(win) {
  if (!win || win.isDestroyed() || win.isFocused()) return false;
  win.flashFrame(true);
  return true;
}
