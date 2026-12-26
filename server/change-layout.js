// Makes a copy of KandiCUT's folder in the other layout (layout.js): with everything but the program you open and the
// add-ons in app/, or the way it was before that. The original is only read. Used by the app itself (app-update.js),
// for the downloads (scripts/package.mjs) and by hand (scripts/tidy-folder.mjs).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { isCache, layoutOf, layoutsOf, listAll, strangers } from './layout.js';

const INSIDE = 'app/';

/** Where a file of the app goes. The starter and the add-ons are in the same place in both. */
export function placeIn(file, { tidy, platform = process.platform }) {
  const { start, addons } = layoutOf(platform);
  if (file === start.join('/') || file.startsWith(`${addons.join('/')}/`)) return file;
  return tidy ? `${INSIDE}${file}` : file.slice(INSIDE.length);
}

async function sumOf(file) {
  const hash = crypto.createHash('sha256');
  await pipeline(fs.createReadStream(file, { highWaterMark: 1 << 20 }), hash);
  return hash.digest('hex');
}

/** Copy the app in `from` to `to`, which can't exist yet, in the tidy layout or (`tidy: false`) the flat one. Checks every file. `onProgress` gets 0 to 1. */
export async function changeLayout(from, to, { tidy = true, platform = process.platform, onProgress = () => {} } = {}) {
  if (layoutsOf(platform).length < 2) throw new Error('There is only one layout on this system.');
  const was = layoutOf(platform, from);
  const now = layoutsOf(platform)[tidy ? 1 : 0];
  if (![was.runs, was.start, [...was.app, 'files.txt'], [...was.app, 'package.json']].every((p) => fs.existsSync(path.join(from, ...p)))) throw new Error(`${from} isn't a downloaded KandiCUT.`);
  if (was === now) throw new Error(`${from} has that layout already.`);
  if (fs.existsSync(to)) throw new Error(`${to} is there already.`);
  const under = path.relative(from, to);
  if (!under.startsWith('..') && !path.isAbsolute(under)) throw new Error('The new folder can\'t be inside the old one.');
  const mine = strangers(from, path.join(from, ...was.app), platform);
  if (mine.length) throw new Error(`There are files that didn't come with KandiCUT, like ${mine[0]}. Move them somewhere else first.`);

  const place = (f) => placeIn(f, { tidy, platform });
  const list = [...was.app, 'files.txt'].join('/');
  const addons = was.addons.join('/');
  const all = listAll(from); // as it is now: a running app can add files of Python's
  const files = all.filter((f) => !f.startsWith(`${addons}/`));
  const sizes = files.map((f) => (fs.statSync(path.join(from, f), { throwIfNoEntry: false })?.size || 0) + 20000); // small files take time too
  const total = sizes.reduce((a, b) => a + b, 1);
  try {
    let done = 0;
    for (const [i, f] of files.entries()) {
      const out = path.join(to, place(f));
      fs.mkdirSync(path.dirname(out), { recursive: true });
      // One of the tools may be running, and Python then replaces its cache. It makes what's missing again.
      if (isCache(f)) await fs.promises.copyFile(path.join(from, f), out).catch(() => fs.rmSync(out, { force: true }));
      else await fs.promises.copyFile(path.join(from, f), out, fs.constants.COPYFILE_EXCL);
      if (!isCache(f) && await sumOf(path.join(from, f)) !== await sumOf(out)) throw new Error(`${f} wasn't copied right.`);
      onProgress((done += sizes[i]) / total);
    }
    // In one piece: an add-on can have anything in it.
    if (fs.existsSync(path.join(from, addons))) fs.cpSync(path.join(from, addons), path.join(to, addons), { recursive: true, verbatimSymlinks: true });
    const names = fs.readFileSync(path.join(from, list), 'utf8').split(/\r?\n/).filter(Boolean).map(place);
    fs.writeFileSync(path.join(to, place(list)), names.map((n) => `${n}\n`).sort().join(''));
    const real = (list) => list.filter((f) => !isCache(f)).sort().join('\n');
    if (real(listAll(to)) !== real(all.map(place))) throw new Error('Not every file was copied.');
    if (layoutOf(platform, to) !== now) throw new Error('The copy isn\'t a KandiCUT.');
  } catch (err) {
    fs.rmSync(to, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    throw err;
  }
  return now;
}
