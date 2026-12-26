// Makes a copy of an unpacked KandiCUT in the other layout (server/layout.js): with everything but the program you open and
// the add-ons in app/, or the way downloads have it now. The original is only read, so it's also the way back.
// `npm run package -- --tidy` uses it for the downloads.
// Usage: node scripts/tidy-folder.mjs <KandiCUT's folder> <a new folder> [flat]   (Windows and Linux; a Mac's app is one icon already)
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { listAll, strangers } from '../server/app-update.js';
import { layoutOf, layoutsOf } from '../server/layout.js';

const INSIDE = 'app/';
const isTidy = (l, platform) => l === layoutsOf(platform)[1];

/** Where a file of the app goes. The starter and the add-ons are in the same place in both. */
export function placeIn(file, { tidy, platform = process.platform }) {
  const { start, addons } = layoutOf(platform);
  if (file === start.join('/') || file.startsWith(`${addons.join('/')}/`)) return file;
  return tidy ? `${INSIDE}${file}` : file.slice(INSIDE.length);
}

const sumOf = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

/** Copy the app in `from` to `to`, which can't exist yet, in the tidy layout or (`tidy: false`) the flat one. Checks every file afterward. */
export function changeLayout(from, to, { tidy = true, platform = process.platform } = {}) {
  if (layoutsOf(platform).length < 2) throw new Error('There is only one layout on this system.');
  const was = layoutOf(platform, from);
  const root = path.join(from, ...was.app);
  if (![was.runs, was.start, [...was.app, 'files.txt'], [...was.app, 'package.json']].every((p) => fs.existsSync(path.join(from, ...p)))) throw new Error(`${from} isn't a downloaded KandiCUT.`);
  if (isTidy(was, platform) === tidy) throw new Error(`${from} has that layout already.`);
  if (fs.existsSync(to)) throw new Error(`${to} is there already.`);
  if (!path.relative(from, to).startsWith('..') && !path.isAbsolute(path.relative(from, to))) throw new Error('The new folder can\'t be inside the old one.');
  const mine = strangers(from, root, platform);
  if (mine.length) throw new Error(`There are files that didn't come with KandiCUT, like ${mine[0]}. Move them somewhere else first.`);

  const place = (f) => placeIn(f, { tidy, platform });
  const now = layoutsOf(platform)[tidy ? 1 : 0];
  const list = [...was.app, 'files.txt'].join('/');
  const addons = was.addons.join('/');
  const files = listAll(from).filter((f) => !f.startsWith(`${addons}/`));
  try {
    for (const f of files) {
      const out = path.join(to, place(f));
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.copyFileSync(path.join(from, f), out, fs.constants.COPYFILE_EXCL);
    }
    // In one piece: an add-on can have anything in it.
    if (fs.existsSync(path.join(from, addons))) fs.cpSync(path.join(from, addons), path.join(to, addons), { recursive: true, verbatimSymlinks: true });
    const names = fs.readFileSync(path.join(from, list), 'utf8').split(/\r?\n/).filter(Boolean).map(place);
    fs.writeFileSync(path.join(to, place(list)), names.map((n) => `${n}\n`).sort().join(''));

    for (const f of files) if (f !== list && sumOf(path.join(from, f)) !== sumOf(path.join(to, place(f)))) throw new Error(`${f} wasn't copied right.`);
    const [there, wanted] = [listAll(to), listAll(from).map(place)].map((l) => l.sort().join('\n'));
    if (there !== wanted) throw new Error('Not every file was copied.');
    if (layoutOf(platform, to) !== now) throw new Error('The copy isn\'t a KandiCUT.');
  } catch (err) {
    fs.rmSync(to, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    throw err;
  }
  return now;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  const [from, to, how] = process.argv.slice(2);
  try {
    if (!from || !to) throw new Error('Usage: node scripts/tidy-folder.mjs <KandiCUT\'s folder> <a new folder> [flat]');
    changeLayout(path.resolve(from), path.resolve(to), { tidy: how !== 'flat' });
    console.log(`✔ ${path.resolve(to)}: ${fs.readdirSync(to).join(', ')}`);
  } catch (err) { console.error(`✖ ${err.message}`); process.exitCode = 1; }
}
