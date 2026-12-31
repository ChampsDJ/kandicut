// Who's on a flyer: known names looked for in its text. The text comes from reading the picture (Windows can), one part after "### <edition>-<year>~<n>".
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { artistKey, partsOf } from './titles.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
/** Everybody these add-ons know: the other festivals' line-ups, and names looked at by hand. */
export function knownNames() {
  const known = new Map();
  for (const n of fs.readFileSync(path.join(HERE, 'known-artists.txt'), 'utf8').split('\n').filter(Boolean)) known.set(artistKey(n), n);
  const coa = JSON.parse(fs.readFileSync(path.join(HERE, '../coachella/lineups.json'), 'utf8'));
  for (const y of Object.values(coa.coachella)) for (const [k, n] of Object.entries(y)) if (!known.has(k)) known.set(k, n);
  return known;
}
/** { edition: { year: { artistKey: 1 } } }. `rename`: a file's name → the edition and year that its flyer really is. */
export function onFlyers(file, names, rename = (n) => n) {
  const keys = new Set(names.flatMap((n) => [artistKey(n), ...partsOf(n)]).filter((k) => k.length > 2));
  const by = {};
  for (const part of fs.readFileSync(file, 'utf8').split(/^### /m).slice(1)) {
    const [head, ...lines] = part.split(/\r?\n/);
    const m = /^(.+)-(\d{4}(?: \w+)?)$/.exec(rename(head.replace(/~.*$/, '')));
    if (!m) continue;
    const at = ((by[m[1]] ??= {})[m[2]] ??= {});
    const own = lines.map(artistKey).filter(Boolean), all = own.join('');
    // A long name can be anywhere in it, also over two lines. A short one has to be a line, or what's between two signs.
    const pieces = new Set([...own, ...lines.flatMap((l) => l.split(/[·•*|,/()+-]| {2,}|\bb2b\b|\bvs\.?\b/i)).map(artistKey)]);
    for (const k of keys) if (k.length > 6 ? all.includes(k) : pieces.has(k)) at[k] = 1;
  }
  return by;
}
