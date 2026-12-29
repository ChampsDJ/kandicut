// Videos from another disk that the app had to copy into the recordings folder to cut them (server/open-video.js). It remembers
// where each came from, so the copy can go when you're done, and only while the original is still there.
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './config.js';
import { pathKey } from './platform.js';
import { saveJson } from './save.js';

const FILE = path.join(DATA_DIR, 'copies.json');

function readAll() {
  try {
    const all = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    return all && typeof all === 'object' && !Array.isArray(all) ? all : {};
  } catch { return {}; }
}

/** `from`: the original's { path, size, mtime }. `made` is what the copy looks like: another file with its name isn't it. */
export function rememberCopy(file, from) {
  const made = fs.statSync(file);
  saveJson(FILE, { ...readAll(), [pathKey(file)]: { name: path.basename(file), from, size: made.size, mtime: Math.round(made.mtimeMs) } });
}

export function forgetCopy(file) {
  const { [pathKey(file)]: old, ...rest } = readAll();
  if (old) saveJson(FILE, rest);
}

const isIt = (file, c) => { try { const st = fs.statSync(file); return st.size === c.size && Math.round(st.mtimeMs) === c.mtime; } catch { return false; } };

/** Where a copy came from, or null for any other file. */
export function copyOf(file) {
  const c = readAll()[pathKey(file)];
  return typeof c?.from?.path === 'string' && c.from.path && isIt(file, c) ? c.from : null;
}

/** The copies in a folder: name → path of the original. */
export function allCopies(dir) {
  const here = new Map();
  for (const c of Object.values(readAll())) {
    const from = typeof c?.name === 'string' && copyOf(path.join(dir, c.name));
    if (from) here.set(c.name, from.path);
  }
  return here;
}

/** Is the original still there, just as it was? */
export function sameVideoThere(from) {
  try { const st = fs.statSync(from.path); return st.isFile() && st.size === from.size && Math.round(st.mtimeMs) === from.mtime; } catch { return false; }
}
