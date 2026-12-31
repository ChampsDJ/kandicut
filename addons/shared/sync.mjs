// Copies what the festival add-ons share into each of them: node addons/shared/sync.mjs (--check only looks)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const COPIES = [['edc-las-vegas', 'edc-rules.js'], ['tomorrowland', 'tml-rules.js'], ['coachella', 'coa-rules.js'], ['ultra-miami', 'ultra-rules.js'], ['luminosity', 'lumi-rules.js']].flatMap(([id, rules]) => [
  ['past-server.mjs', `${id}/past-server.mjs`], [rules, `${id}/public/rules.js`], ...['titles.js', 'past.js', 'past.css'].map((f) => [f, `${id}/public/${f}`]),
].map(([from, to]) => [path.join(HERE, from), path.join(HERE, '..', to)]));
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) for (const [from, to] of COPIES) fs.copyFileSync(from, to);
