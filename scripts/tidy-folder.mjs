// By hand: a copy of an unpacked KandiCUT in the other layout (server/change-layout.js). The original stays as it is.
// Usage: node scripts/tidy-folder.mjs <KandiCUT's folder> <a new folder> [flat]   (Windows and Linux; a Mac's app is one icon already)
import fs from 'node:fs';
import path from 'node:path';
import { changeLayout } from '../server/change-layout.js';

const [from, to, how] = process.argv.slice(2);
try {
  if (!from || !to) throw new Error('Usage: node scripts/tidy-folder.mjs <KandiCUT\'s folder> <a new folder> [flat]');
  await changeLayout(path.resolve(from), path.resolve(to), { tidy: how !== 'flat' });
  console.log(`✔ ${path.resolve(to)}: ${fs.readdirSync(to).join(', ')}`);
} catch (err) { console.error(`✖ ${err.message}`); process.exitCode = 1; }
