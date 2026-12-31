// The add-ons as downloads of their own, in dist/add-ons: a .zip for each, add-ons.json (the list that Settings → Add-Ons shows)
// and the notes of their release. Only what's in Git, so an add-on of your own is never in it.
// Usage: node scripts/package-addons.mjs
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ADDON_LIST, addonZip } from '../server/addon-shop.js';
import { zipOf } from './zip.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LINK = 'https://github.com/ChampsDJ/kandicut/releases/download/add-ons';
const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 16 << 20 });

/** { id: its files }, of every folder in Git with an addon.mjs. */
export function addonsInGit(files) {
  const ids = files.map((f) => /^addons\/([a-z0-9-]+)\/addon\.mjs$/.exec(f)?.[1]).filter(Boolean).sort();
  return Object.fromEntries(ids.map((id) => [id, files.filter((f) => f.startsWith(`addons/${id}/`)).sort()]));
}

export async function packageAddons(out) {
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const list = [];
  for (const [id, files] of Object.entries(addonsInGit(git('ls-files', '-z', 'addons').split('\0')))) {
    const { api, preset, about } = await import(pathToFileURL(path.join(ROOT, 'addons', id, 'addon.mjs')));
    if (!about) throw new Error(`${id} has no "about" for the list`);
    // When it last changed. That's how the app knows there's a newer one.
    const version = new Date(Number(git('log', '-1', '--format=%ct', '--', `addons/${id}`)) * 1000).toISOString().slice(0, 16);
    const zip = zipOf([...files.map((f) => ({ name: f.slice('addons/'.length), data: fs.readFileSync(path.join(ROOT, f)) })), { name: `${id}/version.txt`, data: Buffer.from(`${version}\n`) }]);
    fs.writeFileSync(path.join(out, addonZip(id)), zip);
    list.push({ id, name: preset.name, about, api, version, size: zip.length, sha256: crypto.createHash('sha256').update(zip).digest('hex') });
  }
  fs.writeFileSync(path.join(out, ADDON_LIST), `${JSON.stringify({ addOns: list }, null, 2)}\n`);
  fs.writeFileSync(path.join(out, 'NOTES.md'), `Extras for one festival each: a preset, and a page with its flyers and past sets. Made by fans, not by the festivals. They need KandiCUT 4.1 or newer.

**In KandiCUT:** open **Settings → Add-Ons** and press **Get**.

**By hand:** download one here, then **Settings → Add-Ons → Add an Add-On**.

| Add-On | Changed | Download |
| --- | --- | --- |
${list.map((a) => `| **${a.name}**: ${a.about} | ${a.version.slice(0, 10)} | [${addonZip(a.id)}](${LINK}/${addonZip(a.id)}) (${Math.round(a.size / 1e6)} MB) |`).join('\n')}

**Don't see your festival? Just ask!** Tell us which festival or show you'd like: **Settings → Add-Ons → Ask for an Add-On** in KandiCUT, or [open an issue](https://github.com/ChampsDJ/kandicut/issues/new?title=Add-On%20Idea).

<details><summary>Checksums (SHA-256)</summary>

${list.map((a) => `\`${a.sha256}\` ${addonZip(a.id)}`).join('  \n')}

</details>
`);
  return list;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  for (const a of await packageAddons(path.join(ROOT, 'dist', 'add-ons'))) console.log(`✔ ${addonZip(a.id)}  ${(a.size / 1e6).toFixed(1)} MB  ${a.version}`);
}
