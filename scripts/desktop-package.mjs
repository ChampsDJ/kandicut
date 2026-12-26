// Turns Electron's ready-made builds into the KandiCUT app for each system:
// our name and icon, with the app's files and tools inside. Used by package.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readZip } from '../server/zip.js';
import { shortVersion } from '../public/js/time.js';

/** Files of ours that go into the app (from git). */
export const DESKTOP_FILES = /^(server\/|public\/|desktop\/|assets\/|scripts\/shortcut-files\.mjs$|LICENSE$|docs\/CHANGELOG\.md$)/;

export const appPackageJson = (version) => JSON.stringify({ name: 'kandicut', productName: 'KandiCUT', version, type: 'module', main: 'desktop/main.mjs', license: 'MIT' }, null, 2);

/**
 * Linux: starts the app, from any folder. Chromium's sandbox needs user
 * namespaces, which some systems (like Ubuntu 24.04) turn off for downloaded
 * programs; without them the app wouldn't start at all. It only ever shows
 * its own local page, so there it runs without that sandbox.
 */
export const LINUX_START = `#!/bin/sh
here=$(cd "$(dirname "$(readlink -f "$0")")" && pwd) || exit 1
[ -x "$here/app/kandicut-app" ] && here=$here/app # see server/layout.js
limited=$(cat /proc/sys/kernel/apparmor_restrict_unprivileged_userns 2>/dev/null)
if [ "$limited" != 1 ] && unshare -Ur true 2>/dev/null; then
  exec "$here/kandicut-app" "$@"
else
  exec "$here/kandicut-app" --no-sandbox "$@"
fi
`;

/** A macOS icon file from a 256×256 PNG. */
export function icns(png) {
  const head = (type, len) => { const b = Buffer.alloc(8); b.write(type, 'latin1'); b.writeUInt32BE(len + 8, 4); return b; };
  return Buffer.concat([head('icns', png.length + 8), head('ic08', png.length), png]);
}

/** Electron's Info.plist with our name, version and icon, and without permissions we never ask for. */
export function infoPlist(text, version) {
  const set = (xml, key, value) => {
    const re = new RegExp(`(<key>${key}</key>\\s*<string>)[^<]*(</string>)`);
    if (!re.test(xml)) throw new Error(`Info.plist has no ${key}`);
    return xml.replace(re, `$1${value}$2`);
  };
  let xml = text;
  for (const [key, value] of Object.entries({
    CFBundleDisplayName: 'KandiCUT', CFBundleName: 'KandiCUT', CFBundleIdentifier: 'com.champsdj.kandicut', CFBundleIconFile: 'kandicut.icns',
    CFBundleShortVersionString: shortVersion(version), CFBundleVersion: version, LSApplicationCategoryType: 'public.app-category.video',
  })) xml = set(xml, key, value);
  xml = xml.replace(/\s*<key>NS\w+UsageDescription<\/key>\s*<string>[^<]*<\/string>/g, '');
  return xml.replace(/\s*<key>ElectronAsarIntegrity<\/key>\s*<dict>\s*<key>[^<]*<\/key>\s*<dict>[\s\S]*?<\/dict>\s*<\/dict>/, '');
}

/** The Mac app as entries for writeTarGz. `ours`: [{ name, file | data, mode }] for the app's own files. */
export function macApp(electronZip, { version, icon, ours }) {
  const res = 'KandiCUT.app/Contents/Resources';
  const entries = readZip(electronZip)
    .filter((e) => e.name.startsWith('Electron.app/') && !/\/Resources\/(default_app\.asar|electron\.icns)$/.test(e.name))
    .map((e) => ({ ...e, name: e.name.replace(/^Electron\.app/, 'KandiCUT.app') }));
  const plist = entries.find((e) => e.name === 'KandiCUT.app/Contents/Info.plist');
  plist.data = Buffer.from(infoPlist(plist.data.toString('utf8'), version));
  entries.push({ name: `${res}/kandicut.icns`, mode: 0o644, data: icns(icon) });
  const licenses = readZip(electronZip).filter((e) => /^LICENSE/.test(e.name)).map((e) => ({ ...e, name: `${res}/electron-${e.name}` }));
  return [...entries, ...licenses, ...ours.map((e) => ({ ...e, name: `${res}/app/${e.name}` }))];
}

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Windows: KandiCUT.exe, which shows the splash screen and starts the app (desktop/launcher.cs). Every Windows has this compiler. */
export function buildLauncher(out) {
  const csc = path.join(process.env.SystemRoot || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
  execFileSync(csc, ['/nologo', '/target:winexe', '/platform:x64', '/optimize+', '/codepage:65001', '/warnaserror+', `/out:${out}`,
    `/win32icon:${path.join(ROOT, 'assets', 'kandicut.ico')}`, `/resource:${path.join(ROOT, 'assets', 'splash.png')},logo.png`,
    '/r:System.dll', '/r:System.Drawing.dll', '/r:System.Windows.Forms.dll', path.join(ROOT, 'desktop', 'launcher.cs')], { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', windowsHide: true });
}

/**
 * Leave out what the app never uses of Electron, on Windows and Linux: 50 languages (it's in English; the British one is for dates and times outside
 * the US, see electronLanguage in desktop/logic.mjs) and the compiler for WebGPU. vk_swiftshader and vulkan-1 stay: they help out without a graphics driver.
 * A Mac's Electron stays whole, because its framework is signed.
 */
export function trimElectron(dir) {
  const locales = path.join(dir, 'locales');
  const keep = ['en-US.pak', 'en-GB.pak'];
  for (const f of keep) if (!fs.existsSync(path.join(locales, f))) throw new Error(`Electron has no ${f} anymore`);
  for (const f of fs.readdirSync(locales)) if (!keep.includes(f)) fs.rmSync(path.join(locales, f));
  for (const f of ['dxcompiler.dll', 'dxil.dll']) fs.rmSync(path.join(dir, f), { force: true });
}

/** Rename Electron's program in an unpacked Windows or Linux folder, and drop its demo app. */
export function renameElectron(dir, win) {
  fs.renameSync(path.join(dir, win ? 'electron.exe' : 'electron'), path.join(dir, win ? 'KandiCUT-app.exe' : 'kandicut-app'));
  fs.rmSync(path.join(dir, 'resources', 'default_app.asar'));
  fs.renameSync(path.join(dir, 'LICENSE'), path.join(dir, 'LICENSE.electron.txt'));
  if (!win) fs.writeFileSync(path.join(dir, 'kandicut'), LINUX_START);
}
