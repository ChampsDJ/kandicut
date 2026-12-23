// Keeps the README's guide in step with the app: the tables under the
// screenshots, the buttons and tabs it names, its links, and the versions.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './helpers/harness.js';

const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const readme = read('README.md');
const changelog = read('CHANGELOG.md');
const shots = read('scripts', 'screenshots.mjs');
const app = ['public/index.html', 'public/js/app.js', 'public/js/episode.js', 'public/js/ui.js'].map((f) => read(f)).join('\n').replaceAll('&amp;', '&');

/** Each picture's labels, as the screenshots script draws them. */
function pictures() {
  return shots.split(/await shot\('/).slice(1).map((part) => {
    const name = part.slice(0, part.indexOf("'"));
    const rows = [...part.matchAll(/label: ('(?:\\.|[^'])*'|"(?:\\.|[^"])*").*?desc: ('(?:\\.|[^'])*'|"(?:\\.|[^"])*") }/g)].map((m) => [m[1], m[2]].map((s) => s.slice(1, -1).replace(/\\(['"])/g, '$1')));
    return { name, rows };
  });
}

test('every picture in the guide has the table that matches its labels', () => {
  const all = pictures();
  assert.ok(all.length >= 9, 'found the pictures');
  for (const { name, rows } of all) {
    const at = readme.lastIndexOf(`](docs/images/${name}.png)`);
    assert.ok(at > 0, `${name}.png is in the README`);
    assert.ok(fs.existsSync(path.join(ROOT, 'docs', 'images', `${name}.png`)), `${name}.png exists`);
    const table = readme.slice(at).split('\n').slice(4);
    const actual = table.slice(0, table.findIndex((l) => !l.startsWith('|')));
    assert.deepEqual(actual, rows.map(([label, desc], i) => `| ${i + 1} | **${label}** | ${desc} |`), name);
  }
});

test('no picture is left over', () => {
  const used = pictures().map((p) => `${p.name}.png`).sort();
  assert.deepEqual(fs.readdirSync(path.join(ROOT, 'docs', 'images')).filter((f) => f.endsWith('.png')).sort(), used);
});

test('the buttons and tabs the guide names are in the app', () => {
  const names = ['Start Capture', 'Stop Capture', 'Suggest Sets From Dings', 'Export All Sets', 'Export and Replace', 'New Set Here', 'Merge Up', 'Load From Cut Sets', 'Preview Files', 'Write Files', 'Build & Check Links', 'Publish', 'Save Settings', 'Check Again', 'Convert Again', 'Browse…', 'Make sure you set your folders!', 'Convert to .mp4 automatically'];
  for (const n of names) {
    assert.ok(readme.replace(/\s+/g, ' ').includes(n), `the README explains ${n}`);
    assert.ok(app.includes(n), `the app has ${n}`);
  }
  for (const [, tab] of app.matchAll(/role="tab"[^>]*>([^<]+)</g)) assert.ok(readme.includes(`### ${tab}`), `the guide has a section for ${tab}`);
});

test('links inside the docs go somewhere', () => {
  const slug = (h) => h.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, '').trim().replace(/\s/g, '-');
  const anchors = new Set([...readme.matchAll(/^#{1,6} (.+)$/gm)].map((m) => slug(m[1])));
  for (const [, to] of readme.matchAll(/\]\((?!https?:)([^)]+)\)/g)) {
    if (to.startsWith('#')) assert.ok(anchors.has(to.slice(1)), `no heading for ${to}`);
    else assert.ok(fs.existsSync(path.join(ROOT, to)), `no file ${to}`);
  }
});

test('the version is the same everywhere', () => {
  const { version } = JSON.parse(read('package.json'));
  const v = version.replaceAll('.', '\\.');
  assert.match(readme, new RegExp(`\\*\\*Current version: ${v}\\*\\*`));
  assert.match(readme, new RegExp(`^\\| \\[${v}\\]\\(https://github.com/ChampsDJ/mnl-vods/releases/tag/v${v}\\)`, 'm'));
  assert.equal(/^## \[([\d.]+)\] - \d{4}-\d\d-\d\d$/m.exec(changelog)?.[1], version, 'the newest changelog section');
  assert.match(changelog, new RegExp(`^\\[${v}\\]: https://github.com/ChampsDJ/mnl-vods/compare/`, 'm'));
});

test('every test file and command is described', () => {
  for (const f of fs.readdirSync(path.join(ROOT, 'test')).filter((n) => n.endsWith('.test.js'))) assert.ok(readme.includes(`\`${f}\``), `${f} isn't in the README`);
  for (const s of Object.keys(JSON.parse(read('package.json')).scripts)) assert.match(readme, new RegExp(`npm (run )?${s}\\b`), `npm run ${s} isn't in the README`);
});
