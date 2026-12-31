// Settings → Add-Ons: adds an add-on from a .zip or a folder, turns it off and on, and removes it. Add-ons are only read
// when KandiCUT starts (addons.js), so every change waits for a restart. Nothing of a new one runs before that.
import fs from 'node:fs';
import path from 'node:path';
import { readZip } from './zip.js';
import { isReserved } from '../public/js/time.js';

const MOST_FILES = 2000;
const MOST_BYTES = 100 * 1024 * 1024;
const JUNK = /(^|\/)(__MACOSX|\.git)(\/|$)|(^|\/)(\.DS_Store|Thumbs\.db|desktop\.ini)$/i;
export const isAddonId = (id) => typeof id === 'string' && /^[a-z0-9-]+$/.test(id);

const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const tooMuch = () => fail(400, "That's too large for an add-on. Choose the folder with addon.mjs in it.");

/** A name every system can have in a folder, and that stays inside it. */
export function isPlainPath(name) {
  return !/[<>:"|?*\\\x00-\x1f]/.test(name) && name.split('/').every((part) => part && part !== '.' && part !== '..' && !/[. ]$/.test(part) && !isReserved(part));
}

/** The folder for an add-on that came as `name`: "Neon Picnic (1)" and "neon-picnic-main" (GitHub's .zip) are neon-picnic. */
export function idFrom(name) {
  const id = name.replace(/\.zip$/i, '').replace(/\s*\(\d+\)$/, '').replace(/-(main|master)$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');
  return id && !isReserved(id) ? id : 'add-on';
}

/** [{ name, data }] of a folder, without following links. */
function readFolder(dir) {
  const files = [];
  let bytes = 0;
  const walk = (at, under) => {
    for (const e of fs.readdirSync(at, { withFileTypes: true })) {
      const name = under + e.name;
      if (JUNK.test(name)) continue;
      if (e.isDirectory()) { walk(path.join(at, e.name), `${name}/`); continue; }
      if (!e.isFile()) fail(400, `${name} is a link to something else. An add-on can only have its own files.`);
      bytes += fs.statSync(path.join(at, e.name)).size;
      if (files.length >= MOST_FILES || bytes > MOST_BYTES) tooMuch();
      files.push({ name, data: fs.readFileSync(path.join(at, e.name)) });
    }
  };
  walk(dir, '');
  return files;
}

/** What's in a .zip or folder: { id, files: [{ name, data }], bytes }. Only looks, and says what's wrong with it. */
export function readAddon(from) {
  let isDir;
  try { isDir = fs.statSync(from).isDirectory(); } catch { fail(404, "That isn't there anymore."); }
  let files, name = path.basename(from);
  if (isDir) {
    // Look before reading it all: somebody may choose a whole disk.
    const has = (d) => fs.existsSync(path.join(d, 'addon.mjs'));
    let dir = from;
    if (!has(from)) {
      let inside = [];
      try { inside = fs.readdirSync(from, { withFileTypes: true }).filter((e) => e.isDirectory() && has(path.join(from, e.name))); } catch { /* not readable: nothing found */ }
      if (inside.length > 1) fail(400, 'There are several add-ons in there. Choose one of their folders.');
      if (!inside.length) fail(400, "That isn't an add-on: there's no addon.mjs in it.");
      name = inside[0].name;
      dir = path.join(from, name);
    }
    files = readFolder(dir);
  } else {
    if (fs.statSync(from).size > MOST_BYTES) tooMuch();
    let all;
    try { all = readZip(from, { most: MOST_BYTES, mostFiles: MOST_FILES * 2 }); } catch (err) { if (err.tooMuch) tooMuch(); fail(400, "That .zip can't be read. Download it again, or unpack it and choose its folder."); }
    all = all.map((f) => ({ ...f, name: f.name.replaceAll('\\', '/') })).filter((f) => !JUNK.test(f.name));
    const depth = (f) => f.name.split('/').length;
    const found = all.filter((f) => /(^|\/)addon\.mjs$/.test(f.name) && depth(f) <= 3);
    const least = Math.min(...found.map(depth));
    const [first, second] = found.filter((f) => depth(f) === least);
    if (!first) fail(400, "That isn't an add-on: there's no addon.mjs in it.");
    if (second) fail(400, 'There are several add-ons in there. Unpack it, and choose one of their folders.');
    const under = first.name.slice(0, -'addon.mjs'.length);
    if (under) name = under.split('/').at(-2);
    files = all.filter((f) => f.name.startsWith(under)).map((f) => ({ ...f, name: f.name.slice(under.length) }));
    if (files.length > MOST_FILES) tooMuch();
  }
  const seen = new Set();
  for (const f of files) {
    if ('link' in f) fail(400, `${f.name} is a link to something else. An add-on can only have its own files.`);
    if (!isPlainPath(f.name) || seen.has(f.name.toLowerCase())) fail(400, `It has a file with a name that doesn't work everywhere: ${f.name.slice(0, 80)}`);
    seen.add(f.name.toLowerCase());
  }
  return { id: idFrom(name), files, bytes: files.reduce((n, f) => n + f.data.length, 0) };
}

export class AddonFiles {
  /** `loaded`: what KandiCUT started with. `off`: the ids that are turned off, and `setOff` saves them. */
  constructor({ home, loaded, off, setOff }) {
    Object.assign(this, { home, off, setOff });
    this.loaded = new Map(loaded.map((a) => [a.id, a]));
    this.changed = new Set(); // other files than the ones that were read at the start
    this.tidy();
  }

  /** Something cut short the last time (the power went out): the old one comes back, half a new one goes. */
  tidy() {
    let names = [];
    try { names = fs.readdirSync(this.home); } catch { return; }
    for (const n of names) {
      const [, kind, id] = /^\.(new|old)-([a-z0-9-]+)$/.exec(n) || [];
      if (!kind) continue;
      try {
        if (kind === 'old' && !fs.existsSync(this.dir(id))) fs.renameSync(path.join(this.home, n), this.dir(id));
        else fs.rmSync(path.join(this.home, n), { recursive: true, force: true });
      } catch { /* the next time */ }
    }
  }

  dir(id) { return path.join(this.home, id); }
  has(id) { return isAddonId(id) && fs.existsSync(path.join(this.dir(id), 'addon.mjs')); }

  /** When it was made, for one that came from this project's own downloads. Empty for any other. */
  version(id) {
    try { return /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.exec(fs.readFileSync(path.join(this.dir(id), 'version.txt'), 'utf8').trim())?.[0] || ''; } catch { return ''; }
  }

  /** { list: [{ id, preset, error, on, waits }], restart }: waits = not yet the way it's set. */
  status() {
    let ids = [];
    try { ids = fs.readdirSync(this.home).filter((id) => this.has(id)).sort(); } catch { /* none */ }
    const off = this.off();
    const list = ids.map((id) => {
      const a = this.loaded.get(id);
      const on = !off.includes(id);
      const waits = on ? !a || this.changed.has(id) : Boolean(a);
      return { id, preset: (!this.changed.has(id) && a?.preset?.name) || '', error: (on && !waits && a.error) || '', on, waits };
    });
    return { list, restart: list.some((a) => a.waits) || [...this.loaded.keys()].some((id) => !ids.includes(id)) };
  }

  /** What adding this would do, before anything happens. */
  look(from) {
    const { id, files, bytes } = readAddon(from);
    this.mayChange(id, from);
    return { id, count: files.length, bytes, exists: this.has(id) };
  }

  /** A copy that's worked on (like MNL's in a copy from Git) is somebody's only one. */
  mayChange(id, from = '') {
    const real = (p) => { try { return fs.realpathSync(p); } catch { return ''; } };
    const mine = real(this.dir(id));
    if (from && mine && (real(from) === mine || real(from) === real(this.home))) fail(409, "That one is in KandiCUT's folder already.");
    if (fs.existsSync(path.join(this.dir(id), '.git'))) fail(409, `${id} is a Git repository, so KandiCUT leaves it alone. Change it by hand.`);
  }

  add(from, { replace = false } = {}) {
    const { id, files } = readAddon(from);
    this.mayChange(id, from);
    if (fs.existsSync(this.dir(id)) && !replace) fail(409, `There's already an add-on called ${id}.`);
    const fresh = path.join(this.home, `.new-${id}`), old = path.join(this.home, `.old-${id}`);
    this.write(() => {
      fs.rmSync(fresh, { recursive: true, force: true });
      try {
        for (const f of files) {
          const to = path.join(fresh, ...f.name.split('/'));
          fs.mkdirSync(path.dirname(to), { recursive: true });
          fs.writeFileSync(to, f.data);
        }
        const before = fs.existsSync(this.dir(id));
        if (before) fs.renameSync(this.dir(id), old);
        try { fs.renameSync(fresh, this.dir(id)); } catch (err) { if (before) fs.renameSync(old, this.dir(id)); throw err; }
      } finally { fs.rmSync(fresh, { recursive: true, force: true }); }
    });
    try { fs.rmSync(old, { recursive: true, force: true }); } catch { /* tidy() does it */ }
    this.changed.add(id);
    this.setOff(this.off().filter((x) => x !== id));
    return id;
  }

  set(id, on) {
    if (!this.has(id)) fail(404, "That add-on isn't there anymore.");
    this.setOff([...this.off().filter((x) => x !== id), ...(on ? [] : [id])]);
  }

  /** Its preset and settings stay. */
  remove(id) {
    if (!this.has(id)) fail(404, "That add-on isn't there anymore.");
    this.mayChange(id);
    this.write(() => fs.rmSync(this.dir(id), { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }));
    this.setOff(this.off().filter((x) => x !== id));
  }

  write(what) {
    try { fs.mkdirSync(this.home, { recursive: true }); what(); } catch (err) {
      if (['EACCES', 'EPERM', 'EROFS'].includes(err.code)) fail(403, "KandiCUT isn't allowed to change its own folder. Move KandiCUT somewhere of your own, like your home folder.");
      if (['EEXIST', 'ENOENT', 'ENOTDIR', 'EISDIR', 'ENAMETOOLONG', 'EINVAL'].includes(err.code)) fail(400, "It has files that can't be saved here, so nothing was changed.");
      throw err;
    }
  }
}
