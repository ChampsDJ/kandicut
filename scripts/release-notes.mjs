// The notes of a release, from its section in CHANGELOG.md: the logo and icon, the downloads,
// what's new, and the checksums. Used by the "Build a release" workflow.
// Usage: node scripts/release-notes.mjs [dist/CHECKSUMS.md]   (or --version: only the version, as in its tag)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { shortVersion } from '../public/js/time.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO = 'ChampsDJ/kandicut';
const DOWNLOADS = [
  ['Windows 10/11', 'windows-x64.zip'],
  ['Mac with Apple Silicon (M1 or newer)', 'macos-arm64.tar.gz'],
  ['Mac with an Intel processor', 'macos-x64.tar.gz'],
  ['Linux', 'linux-x64.tar.gz'],
  ['Linux on ARM', 'linux-arm64.tar.gz'],
];

export function releaseNotes(changelog, version, checksums = '') {
  const section = changelog.split(/^## /m).find((s) => s.startsWith(`[${version}]`));
  if (!section) throw new Error(`CHANGELOG.md has nothing about ${version}`);
  if (section.includes('*Not released yet')) throw new Error(`CHANGELOG.md says ${version} is not released yet`);
  if (!/^\[[\d.]+\] - \d{4}-\d\d-\d\d\n/.test(section)) throw new Error(`${version} has no date in CHANGELOG.md`);
  const text = section.slice(section.indexOf('\n')).replace(/^\[[\d.]+\]: .*$/gm, '').trim();
  const start = text.search(/^### /m);
  if (start < 0) throw new Error(`CHANGELOG.md doesn't say what changed in ${version}`);
  const raw = `https://raw.githubusercontent.com/${REPO}/v${version}/assets`;
  return `${[
    `<p align="center"><img src="${raw}/logo.svg" alt="KandiCUT" width="560"></p>`,
    `<p align="center"><img src="${raw}/icon-256.png" alt="A K and a C bead over a row of rainbow beads" width="200"></p>`,
    text.slice(0, start).trim(),
    '## Downloads',
    `| Computer | Download |\n| --- | --- |\n${DOWNLOADS.map(([who, file]) => `| ${who} | [${file}](https://github.com/${REPO}/releases/download/v${version}/kandicut-${version}-${file}) |`).join('\n')}`,
    `How to unpack and start it is in the [install guide](https://github.com/${REPO}/blob/v${version}/docs/tutorials/install.md).
The app isn't signed: on Windows press **More info → Run anyway**, on a Mac follow the
Mac step in that guide.`,
    text.slice(start).replace(/^### /gm, '## '),
    checksums.trim(),
  ].filter(Boolean).join('\n\n')}\n`;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  const version = shortVersion(JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version);
  const [arg] = process.argv.slice(2);
  if (arg === '--version') console.log(version);
  else process.stdout.write(releaseNotes(fs.readFileSync(path.join(ROOT, 'docs', 'CHANGELOG.md'), 'utf8'), version, arg ? fs.readFileSync(arg, 'utf8') : ''));
}
