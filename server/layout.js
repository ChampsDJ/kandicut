// Where things are in the downloaded app of each system. Imports nothing of ours, so anything can use it.
import fs from 'node:fs';
import path from 'node:path';

/** What's where in the app of each system. `runs`: the program itself, which can also run a script. `start`: what opens the app. `addons`: the user's own. */
const LAYOUT = {
  win32: { up: 2, runs: ['KandiCUT-app.exe'], start: ['KandiCUT.exe'], app: ['resources', 'app'], addons: ['addons'] },
  darwin: { up: 3, runs: ['Contents', 'MacOS', 'Electron'], start: ['Contents', 'MacOS', 'Electron'], app: ['Contents', 'Resources', 'app'], addons: ['Contents', 'Resources', 'addons'] },
  linux: { up: 2, runs: ['kandicut-app'], start: ['kandicut'], app: ['resources', 'app'], addons: ['addons'] },
};
export const layoutOf = (platform = process.platform) => LAYOUT[platform] || null;

/** The folder of the downloaded app that `root` (our own files) is in, or null: a copy from Git, or a system there's no app for. */
export function appFolder(root, platform = process.platform) {
  const l = layoutOf(platform);
  if (!l) return null;
  const folder = path.resolve(root, ...Array(l.up).fill('..'));
  return path.join(folder, ...l.app) === path.resolve(root) && fs.existsSync(path.join(folder, ...l.runs)) && fs.existsSync(path.join(root, 'files.txt')) ? folder : null;
}

/** Where add-ons are: in KandiCUT's own folder, so they move along with it. In a copy from Git that's next to server/. */
export function addonsFolder(root, platform = process.platform) {
  const folder = appFolder(root, platform);
  return folder ? path.join(folder, ...layoutOf(platform).addons) : path.join(root, 'addons');
}
