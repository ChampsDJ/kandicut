// Keeps the README and the tutorials in step with the app: the tables under the
// screenshots, the buttons and tabs it names, its links, and the versions.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './helpers/harness.js';
import { shortVersion } from '../public/js/time.js';

const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const readme = read('README.md');
const guides = Object.fromEntries(fs.readdirSync(path.join(ROOT, 'docs', 'tutorials')).map((f) => [`docs/tutorials/${f}`, read('docs', 'tutorials', f)]));
const docs = { 'README.md': readme, 'docs/ROADMAP.md': read('docs', 'ROADMAP.md'), ...guides, 'docs/how-it-works.md': read('docs', 'how-it-works.md'), 'docs/development.md': read('docs', 'development.md') };
const guide = [readme, ...Object.values(guides)].join('\n');
const changelog = read('docs', 'CHANGELOG.md');
const shots = read('scripts', 'screenshots.mjs');
const app = ['public/index.html', ...fs.readdirSync(path.join(ROOT, 'public', 'js')).map((f) => `public/js/${f}`)].map((f) => read(f)).join('\n').replaceAll('&amp;', '&');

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
    const at = guide.lastIndexOf(`images/${name}.png)`);
    assert.ok(at > 0, `${name}.png is in the README or a tutorial`);
    assert.ok(fs.existsSync(path.join(ROOT, 'docs', 'images', `${name}.png`)), `${name}.png exists`);
    if (!rows.length) continue;
    const table = guide.slice(at).split('\n').slice(4);
    const actual = table.slice(0, table.findIndex((l) => !l.startsWith('|')));
    assert.deepEqual(actual, rows.map(([label, desc], i) => `| ${i + 1} | **${label}** | ${desc} |`), name);
  }
});

test('no picture is left over', () => {
  const several = [...shots.matchAll(/await together\(\w+, '([^']+)'\)/g)].map((m) => m[1]); // more screens in one
  const used = [...pictures().map((p) => p.name), ...several].map((n) => `${n}.png`).sort();
  assert.deepEqual(fs.readdirSync(path.join(ROOT, 'docs', 'images')).filter((f) => f.endsWith('.png')).sort(), used);
});

test('the buttons and tabs the guide names are in the app', () => {
  const names = ['Restart to Update', 'Check for Updates', 'Later', 'Never', 'Close Video', 'Start Capture', 'Stop Capture', 'Export All Sets', 'Export and Replace', 'New Set', 'Merge Up', 'Save Settings', 'Check Again', 'Convert Again', 'Browse…', 'Save Folders', 'Display Size', 'Delete', 'Convert to .mp4', 'Multi-Stream Event', 'Check Every', 'Stop All', 'Select All', 'Delete Selected', 'Delete Forever', 'Show in Folder', 'Open Where I Left Off', 'Look Every Hour', 'Automatic File Name', 'Add a Stream', 'New Preset', 'Paste Set Times', 'Schedule', 'Schedule Capture', 'Open in Cut Sets', 'Fit a File Size…', 'Ocean', 'Extras', 'Same Loudness', 'Copy Tracklist', 'Make a Clip', 'Watch List', 'Add Channel', 'Get Fixes', 'Undo Fixes', 'Try One'];
  for (const n of names) {
    assert.ok(guide.replace(/\s+/g, ' ').includes(n), `the guide explains ${n}`);
    assert.ok(app.includes(n), `the app has ${n}`);
  }
  for (const [, tab] of app.matchAll(/role="tab" data-view[^>]*>([^<]+)</g)) assert.match(guide, new RegExp(`^!\\[${tab}`, 'm'), `the guide has a picture of ${tab}`);
});

test('links inside the docs go somewhere', () => {
  const slug = (h) => h.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, '').trim().replace(/\s/g, '-');
  const anchors = (text) => new Set([...text.matchAll(/^#{1,6} (.+)$/gm)].map((m) => slug(m[1])));
  for (const [file, text] of Object.entries(docs)) {
    for (const [, a, b] of text.matchAll(/\]\((?!https?:)([^)]+)\)|(?:href|src)="(?!https?:)([^"]+)"/g)) {
      const [to, part] = (a || b).split('#');
      const target = to ? path.join(ROOT, path.dirname(file), to) : path.join(ROOT, file);
      assert.ok(fs.existsSync(target), `${file}: no file ${to}`);
      if (part) assert.ok(anchors(fs.readFileSync(target, 'utf8')).has(part), `${file}: no heading for ${a || b}`);
    }
  }
  for (const f of Object.keys(guides).filter((f) => !f.endsWith('README.md'))) for (const index of [readme, guides['docs/tutorials/README.md']]) assert.ok(index.includes(path.basename(f)), `${f} is listed`);
});

test('the version is the same everywhere', () => {
  const version = shortVersion(JSON.parse(read('package.json')).version);
  const v = version.replaceAll('.', '\\.');
  // The README names what you can download, so a version that's still being tried isn't it.
  const released = changelog.split(/^## \[/m).slice(1).find((s) => !s.includes('*Not released yet')).split(']')[0];
  assert.ok(readme.includes(`**Current version: ${released}**`), `the README says ${released}`);
  assert.equal(/^## \[([\d.]+)\] - \d{4}-\d\d-\d\d$/m.exec(changelog)?.[1], version, 'the newest changelog section');
  assert.match(changelog, new RegExp(`^\\[${v}\\]: https://github.com/ChampsDJ/kandicut/compare/`, 'm'));
});

test('every test file and command is described', () => {
  for (const f of fs.readdirSync(path.join(ROOT, 'test')).filter((n) => n.endsWith('.test.js'))) assert.ok(docs['docs/development.md'].includes(`\`${f}\``), `${f} isn't in docs/development.md`);
  for (const s of Object.keys(JSON.parse(read('package.json')).scripts)) assert.match(docs['docs/development.md'], new RegExp(`npm (run )?${s}\\b`), `npm run ${s} isn't in docs/development.md`);
});

test('a version loses its last .0, and nothing else', () => {
  assert.deepEqual(['3.2.0', '3.2.1', '3.0.0', '3.10.0', '3.2', '10.0.10'].map(shortVersion), ['3.2', '3.2.1', '3.0', '3.10', '3.2', '10.0.10']);
});

test('the GitHub checks are readable, and only ever start by hand or by each other', () => {
  const dir = path.join(ROOT, '.github', 'workflows');
  for (const f of fs.readdirSync(dir)) {
    const text = fs.readFileSync(path.join(dir, f), 'utf8');
    assert.match(text, /^on:\n {2}workflow_dispatch:\n(?! {2}\S)/m, `${f}: no other trigger`);
    // GitHub refuses the whole file for a colon in a text without quotes.
    for (const line of text.match(/^ *(?:- )?(?:name|description): .*$/gm) || []) assert.doesNotMatch(line.replace(/^ *(?:- )?\w+: /, ''), /^[^"'].*: /, `${f}: ${line.trim()} needs quotes`);
  }
  const build = read('.github', 'workflows', 'build-release.yml');
  assert.match(build, /gh release create [^\n]*--prerelease/, 'nobody is offered a version before it was checked');
  assert.doesNotMatch(build, /--latest|run: .*\$\{\{ inputs/);
  assert.match(build, /gh workflow run check-release\.yml/);
  assert.match(read('.github', 'workflows', 'check-release.yml'), /needs\.check\.result != 'success'[^]*retry-check\.yml/, 'a check that fails is tried again');
});
