// Add-ons: extra parts for one show, that only the people who need them have. Each is a folder in "addons" in
// KandiCUT's own folder (layout.js), with an addon.mjs for the server and, if it likes, a public/page.js for the window. An
// add-on is a program: it can do whatever KandiCUT can. Nothing here ever downloads one: that's addon-shop.js.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { readFestival } from './festival.js';
import { DEFAULT_PRESET, PRESET_KEYS } from './presets.js';

/** Goes up when an add-on made for this version wouldn't work in the next. */
export const ADDON_API = 1;

/** Every add-on that's on (`off` has the ids of the others): { id, dir, preset, folders, fix, routes, page, festival }, or { id, error } for one that doesn't work. */
export async function loadAddons(home, off = []) {
  let ids = [];
  try { ids = fs.readdirSync(home).filter((n) => /^[a-z0-9-]+$/.test(n) && !off.includes(n) && fs.existsSync(path.join(home, n, 'addon.mjs'))).sort(); } catch { /* none */ }
  const list = [];
  for (const id of ids) {
    const dir = path.join(home, id);
    try {
      const { api, preset, folders = {}, fix, routes, festival } = await import(pathToFileURL(path.join(dir, 'addon.mjs')));
      if (api !== ADDON_API) throw new Error("it's made for another version of KandiCUT");
      if (!preset?.name || !preset.settings) throw new Error('it has no preset');
      const same = (a, b) => a.toLowerCase() === b.toLowerCase();
      if ([DEFAULT_PRESET, ...list.map((a) => a.preset?.name || '')].some((n) => same(n, preset.name))) throw new Error(`there's already a preset called ${preset.name}`);
      const taken = Object.keys(folders).find((k) => PRESET_KEYS.includes(k) || list.some((a) => a.folders && k in a.folders));
      if (taken) throw new Error(`the setting ${taken} is somebody else's`);
      list.push({ id, dir, preset, folders, fix, routes, festival: readFestival(festival, dir, preset?.settings?.timeZone), page: fs.existsSync(path.join(dir, 'public', 'page.js')) });
    } catch (err) { list.push({ id, dir, error: err.message }); }
  }
  return list;
}

/** The routes of the add-ons, each under /api/addons/<id>/. One that can't make them is left out, and says why. */
export function addonRoutes(addons, kit) {
  const all = {};
  for (const a of addons.filter((x) => x.routes)) {
    try {
      for (const [name, run] of Object.entries(a.routes(kit))) {
        const [method, route] = name.split(' ');
        all[`${method} /api/addons/${a.id}/${route}`] = run;
      }
    } catch (err) { a.error = err.message; }
  }
  return all;
}

/** The file for /addons/<id>/…, only ever from that add-on's public folder. Null if there's no such add-on. */
export function addonFile(addons, pathname) {
  const [, id, rel] = /^\/addons\/([a-z0-9-]+)\/(.+)$/.exec(pathname) || [];
  const addon = addons.find((a) => a.id === id && !a.error);
  if (!addon) return null;
  const root = path.join(addon.dir, 'public');
  const file = path.resolve(root, rel);
  return file.startsWith(root + path.sep) ? file : null;
}
