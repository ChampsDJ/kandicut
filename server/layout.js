// Where things are in the downloaded app of each system. Imports nothing of ours, so anything can use it.
import fs from 'node:fs';
import path from 'node:path';

/**
 * What's where in the app of each system. `runs`: the program itself, which can also run a script. `start`: what opens the app. `addons`: the user's own.
 * The first one is what downloads had up to 3.9. The second has everything but the starter and the add-ons in app/: all downloads since 3.9.1. An app that
 * still has the first moves its own files (app-update.js). Versions up to 3.8 can't update to the second, 3.8.1 and later can. `start` and `addons` have to be the same in both, because an update goes from one to the other, or back.
 */
const LAYOUTS = {
  win32: [
    { up: 2, runs: ['KandiCUT-app.exe'], start: ['KandiCUT.exe'], app: ['resources', 'app'], addons: ['addons'] },
    { up: 3, runs: ['app', 'KandiCUT-app.exe'], start: ['KandiCUT.exe'], app: ['app', 'resources', 'app'], addons: ['addons'] },
  ],
  darwin: [{ up: 3, runs: ['Contents', 'MacOS', 'Electron'], start: ['Contents', 'MacOS', 'Electron'], app: ['Contents', 'Resources', 'app'], addons: ['Contents', 'Resources', 'addons'] }],
  linux: [
    { up: 2, runs: ['kandicut-app'], start: ['kandicut'], app: ['resources', 'app'], addons: ['addons'] },
    { up: 3, runs: ['app', 'kandicut-app'], start: ['kandicut'], app: ['app', 'resources', 'app'], addons: ['addons'] },
  ],
};
export const layoutsOf = (platform = process.platform) => LAYOUTS[platform] || [];

/** The layout of the app in `folder`. Without one, or if it can't be told: the one downloads have now. */
export function layoutOf(platform = process.platform, folder = null) {
  const all = layoutsOf(platform);
  return (folder && all.find((l) => fs.existsSync(path.join(folder, ...l.app, 'package.json')))) || all[0] || null;
}

/** The folder of the downloaded app that `root` (our own files) is in, or null: a copy from Git, or a system there's no app for. */
export function appFolder(root, platform = process.platform) {
  if (!fs.existsSync(path.join(root, 'files.txt'))) return null;
  // The deepest one first: its app/ looks like a whole app of the other kind. Only the starter next to app/ tells them apart.
  for (const l of layoutsOf(platform).toReversed()) {
    const folder = path.resolve(root, ...Array(l.up).fill('..'));
    const has = (parts) => fs.existsSync(path.join(folder, ...parts));
    if (path.join(folder, ...l.app) === path.resolve(root) && has(l.runs) && (l === layoutsOf(platform)[0] || has(l.start))) return folder;
  }
  return null;
}

/** Where add-ons are: in KandiCUT's own folder, so they move along with it. In a copy from Git that's next to server/. */
export function addonsFolder(root, platform = process.platform) {
  const folder = appFolder(root, platform);
  return folder ? path.join(folder, ...layoutOf(platform).addons) : path.join(root, 'addons');
}

/** Every file in a folder, with / between the names. Links count as files. */
export function listAll(dir, under = '') {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? listAll(path.join(dir, e.name), `${under}${e.name}/`) : [`${under}${e.name}`]));
}

/** What Python keeps for its next start. It makes and replaces these whenever one of the tools runs. */
export const isCache = (f) => /(^|\/)(__pycache__\/.*|[^/]*\.pyc)$/i.test(f);

/**
 * Files in the app's folder that didn't come with it. The old folder is deleted after an update, so there mustn't be any.
 * Add-ons are the exception: the swap takes them along.
 */
export function strangers(folder, root, platform = process.platform) {
  const addons = `${layoutOf(platform).addons.join('/')}/`;
  const own = new Set(fs.readFileSync(path.join(root, 'files.txt'), 'utf8').split(/\r?\n/));
  // What Python and the system leave behind isn't anyone's.
  return listAll(folder).filter((f) => !own.has(f) && !f.startsWith(addons) && !isCache(f) && !/(^|\/)(\.DS_Store|Thumbs\.db|desktop\.ini|\.directory)$/i.test(f));
}
