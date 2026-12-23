import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { episodeMarkdown, linkPreviousEpisode, bumpReadme, ordinal, defaultTexts } from '../server/site.js';

const VOL50_DJS = `djs:
  - name: Spectral Redshift
    link: 'https://soundcloud.com/spectral_redshift'
    items:
      - label: VOD
        url: >-
          https://mega.nz/file/f0J2kRqC#79bAXgcg1VUPcVuCxZUvvbI3xxHJ3Uc37LcHpHEWuX0
  - name: Floorpocket
    link: 'https://soundcloud.com/floorpocket'
    items:
      - label: VOD
        url: >-
          https://mega.nz/file/f4wR3TbD#X-aOBNWHY5SRgQn7pC-Byj5YtxeCdW5RtjhOxJlVdkw
      - label: SoundCloud
        url: 'https://soundcloud.com/floorpocket/floorpocket-edc-discord-mnl'
---`;

test('generates the djs block exactly like the published Vol 50 page', () => {
  const md = episodeMarkdown({
    vol: 50,
    airDate: '2026-12-19',
    coverPath: 'E:\\flyers\\Main_IG_1080.jpg',
    excerpt: 'Our 50th Episode Holiday Special featuring 6 exclusive DJ sets.',
    intro: 'Intro.',
    djs: [
      { name: 'Spectral Redshift', link: 'https://soundcloud.com/spectral_redshift', vod: 'https://mega.nz/file/f0J2kRqC#79bAXgcg1VUPcVuCxZUvvbI3xxHJ3Uc37LcHpHEWuX0' },
      {
        name: 'Floorpocket',
        link: 'https://soundcloud.com/floorpocket',
        vod: 'https://mega.nz/file/f4wR3TbD#X-aOBNWHY5SRgQn7pC-Byj5YtxeCdW5RtjhOxJlVdkw',
        extras: [{ label: 'SoundCloud', url: 'https://soundcloud.com/floorpocket/floorpocket-edc-discord-mnl' }],
      },
    ],
  });
  assert.ok(md.includes(VOL50_DJS), md);
  assert.ok(md.includes("date: '2026-12-19'"));
  assert.ok(md.includes('coverImage: /img/episodes/vol-50.jpg'));
  assert.ok(md.includes('permalink: /episodes/vol-50/'));
  assert.ok(md.includes('excerpt: "Our 50th Episode Holiday Special featuring 6 exclusive DJ sets."'));
  assert.ok(md.includes('Stay tuned for our next episode in late January!'));
});

test('b2b sets list each artist', () => {
  const md = episodeMarkdown({
    vol: 51, airDate: '2027-01-23', excerpt: 'x', intro: 'y', nextDate: '2027-02-20',
    djs: [{ name: 'DJ Panda b2b Shellbellskii', vod: '', artistLinks: { 'DJ Panda': 'https://a', Shellbellskii: 'https://b' } }],
  });
  assert.ok(md.includes("  - name: 'DJ Panda b2b Shellbellskii'\n    artists:\n      - name: DJ Panda\n        link: 'https://a'\n      - name: Shellbellskii\n        link: 'https://b'"));
  assert.ok(md.includes('MEGA_LINK_PLACEHOLDER'));
  assert.ok(md.includes('Our next go-live date is February 20th at 7PM ET / 4PM PT!'));
});

test('links the previous episode to the new one', () => {
  const prev = "excerpt: \"x\"\nnextShow: >-\n  Stay tuned for our next episode in late January! Join the EDC Discord server for info on the next air date, and catch us for MNL Rewind every Sunday night at\n  8PM ET / 5PM PT until then.\ndjs:\n  - name: A\n";
  const out = linkPreviousEpisode(prev, 51, '2027-01-23');
  assert.equal(out, "excerpt: \"x\"\nnextShow: >-\n  Our next go-live date is January 23rd at 7PM ET / 4PM PT for [Volume 51](/episodes/vol-51/)! Catch us for MNL Rewind every Sunday night at\n  8PM ET / 5PM PT until then.\ndjs:\n  - name: A\n");
});

test('bumps the README episode count and newest file names', () => {
  const readme = '│   │   ├── vol-50.md              ← ONE FILE PER EPISODE — this is what you\'ll edit\n│   │   ├── vol-49.md\n│   │   ├── ... (51 total: Vol 1–50 plus Rewind 1)\n';
  assert.equal(bumpReadme(readme, 51), '│   │   ├── vol-51.md              ← ONE FILE PER EPISODE — this is what you\'ll edit\n│   │   ├── vol-50.md\n│   │   ├── ... (52 total: Vol 1–51 plus Rewind 1)\n');
  assert.equal(bumpReadme(bumpReadme(readme, 51), 51), bumpReadme(readme, 51), 'running twice changes nothing');
});

test('dates and default texts', () => {
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 23].map(ordinal), ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '23rd']);
  const t = defaultTexts({ airDate: '2027-01-23', edition: 'New Year Edition', djCount: 6 });
  assert.equal(t.excerpt, "January's New Year Edition featuring 6 exclusive DJ sets.");
  assert.match(t.intro, /^We have January's New Year Edition EDC Discord exclusive sets/);
  assert.equal(defaultTexts({ airDate: '2027-01-23', djCount: 6 }).excerpt, "January's exclusive sets, live and ready to watch.");
});

test('b2b names with a group name in front', async () => {
  const { b2bArtists } = await import('../public/js/time.js');
  assert.deepEqual(b2bArtists('Panda Dimension (DJ Panda b2b BlueDimension)'), ['DJ Panda', 'BlueDimension']);
  assert.deepEqual(b2bArtists('Panda Dimension: DJ Panda b2b BlueDimension'), ['DJ Panda', 'BlueDimension']);
  assert.deepEqual(b2bArtists('A b2b B B2B C'), ['A', 'B', 'C']);
  assert.deepEqual(b2bArtists('Crux'), ['Crux']);
  assert.deepEqual(b2bArtists('Ab2bc'), ['Ab2bc']);
});

test('split VODs replace the single VOD item', () => {
  const md = episodeMarkdown({ vol: 37, airDate: '2025-09-20', excerpt: 'x', intro: 'y', djs: [{ name: 'HXADCBL', vod: '',
    extras: [{ label: 'Main Set VOD', url: 'https://mega.nz/file/a' }, { label: 'Afters VOD', url: 'https://mega.nz/file/b' }] }] });
  assert.ok(md.includes("    items:\n      - label: Main Set VOD\n        url: 'https://mega.nz/file/a'\n      - label: Afters VOD\n"));
  assert.ok(!md.includes('PLACEHOLDER'));
});

test('typed artist lists for group sets', async () => {
  const { djArtists } = await import('../public/js/time.js');
  assert.deepEqual(djArtists('RAAIN b2b HXADCBL b2b Papabear (Afters)'), ['RAAIN', 'HXADCBL', 'Papabear']);
  assert.deepEqual(djArtists('House of Discord Rats (BlueDimension > J.A.R. > Floorpocket)', 'BlueDimension, J.A.R., Floorpocket'), ['BlueDimension', 'J.A.R.', 'Floorpocket']);
  const md = episodeMarkdown({ vol: 28, airDate: '2025-01-01', excerpt: 'x', intro: 'y', djs: [{ name: 'House of Discord Rats (BlueDimension > J.A.R. > Floorpocket)', artists: 'BlueDimension, J.A.R.', artistLinks: { 'J.A.R.': 'https://www.mixcloud.com/J-A-R' }, vod: 'https://mega.nz/file/x' }] });
  assert.ok(md.includes("  - name: 'House of Discord Rats (BlueDimension > J.A.R. > Floorpocket)'\n    artists:\n      - name: BlueDimension\n      - name: J.A.R.\n        link: 'https://www.mixcloud.com/J-A-R'\n"), md);
});

test('texts without an air date read correctly', () => {
  const t = defaultTexts({ airDate: '', djCount: 6 });
  assert.equal(t.excerpt, "This month's exclusive sets, live and ready to watch.");
  assert.match(t.intro, /^We have this month's EDC Discord/);
});

// ---- planEpisode / writeEpisode / publish against a throwaway site repo ----
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { planEpisode, writeEpisode, publish } from '../server/site.js';

const fakeSites = [];
after(() => { for (const d of fakeSites) fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); });

function fakeSite() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kandi-site-'));
  fakeSites.push(dir);
  fs.mkdirSync(path.join(dir, 'src', 'episodes'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'node_modules', 'gray-matter'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.gitignore'), 'node_modules/\n');
  fs.writeFileSync(path.join(dir, 'src', 'episodes', 'vol-50.md'), "---\ndate: '2026-12-19'\nnextShow: >-\n  Stay tuned for our next episode in late January!\ndjs:\n  - name: A\n---\nBody\n");
  fs.writeFileSync(path.join(dir, 'README.md'), '│   │   ├── vol-50.md              ← ONE FILE PER EPISODE — edit\n│   │   ├── vol-49.md\n│   │   ├── ... (51 total: Vol 1–50 plus Rewind 1)\n');
  fs.writeFileSync(path.join(dir, 'cover.jpg'), 'jpg');
  const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid' };
  const git = (...a) => execFileSync('git', ['-c', 'core.autocrlf=false', ...a], { cwd: dir, env, stdio: 'pipe' });
  git('init', '-q', '-b', 'main');
  git('add', '.');
  git('commit', '-q', '-m', 'init');
  return { dir, git, env };
}
const EP51 = (dir) => ({ vol: 51, airDate: '2027-01-23', excerpt: 'x', intro: 'y', coverPath: path.join(dir, 'cover.jpg'), djs: [{ name: 'B', vod: 'https://mega.nz/file/x' }] });

test('refuses a folder that is not the site, and a missing cover', () => {
  const { dir } = fakeSite();
  assert.throws(() => planEpisode('', EP51(dir)), /Set the Website Folder in Settings first/);
  assert.throws(() => planEpisode(os.tmpdir(), EP51(dir)), /doesn't look like the edcmnl-site repo/);
  assert.throws(() => planEpisode(dir, { ...EP51(dir), coverPath: path.join(dir, 'nope.jpg') }), /Can't find the cover image/);
  assert.throws(() => writeEpisode(dir, { ...EP51(dir), coverPath: 'cover.jpg' }), /Can't find the cover image/);
  assert.equal(fs.existsSync(path.join(dir, 'src', 'episodes', 'vol-51.md')), false, 'nothing half-written');
});

test('rewriting an episode keeps its link to the next one', () => {
  const { dir } = fakeSite();
  writeEpisode(dir, EP51(dir));
  const plan = planEpisode(dir, { vol: 50, airDate: '2026-12-19', excerpt: 'x', intro: 'y', djs: [{ name: 'A', vod: '' }] });
  assert.match(plan.changes[0].content, /for \[Volume 51\]\(\/episodes\/vol-51\/\)/);
});

test('a website folder reached through a link still publishes', async () => {
  const { dir } = fakeSite();
  const link = `${dir}-link`;
  fs.symlinkSync(dir, link, 'junction');
  try {
    // Gets past the "is this the top of the repo" check to the next one.
    await assert.rejects(publish(link, 51, '2027-01-23'), /Nothing to publish/);
    await assert.rejects(publish(path.join(dir, 'src'), 51, '2027-01-23'), /doesn't look like/);
  } finally {
    fs.unlinkSync(link);
  }
});

test('publish commits only the changes Write Files made', async () => {
  const saved = Object.fromEntries(['GIT_AUTHOR_NAME', 'GIT_AUTHOR_EMAIL', 'GIT_COMMITTER_NAME', 'GIT_COMMITTER_EMAIL'].map((k) => [k, process.env[k]]));
  const { dir, git, env } = fakeSite();
  Object.assign(process.env, { GIT_AUTHOR_NAME: env.GIT_AUTHOR_NAME, GIT_AUTHOR_EMAIL: env.GIT_AUTHOR_EMAIL, GIT_COMMITTER_NAME: env.GIT_COMMITTER_NAME, GIT_COMMITTER_EMAIL: env.GIT_COMMITTER_EMAIL });
  try {
    writeEpisode(dir, EP51(dir));
    fs.appendFileSync(path.join(dir, 'README.md'), 'my own unfinished note\n');
    await assert.rejects(publish(dir, 51, '2027-01-23'), /README.md has changes that “Write Files” didn't make/);
    assert.equal(git('log', '--oneline').toString().trim().split('\n').length, 1, 'nothing committed');

    git('checkout', '--', 'README.md');
    writeEpisode(dir, EP51(dir));
    // No remote, so the push fails, but only after the commit.
    await assert.rejects(publish(dir, 51, '2027-01-23'), /Committed, but git push failed/);
    const files = git('show', '--name-only', '--format=%s', 'HEAD').toString().trim().split('\n');
    assert.equal(files[0], 'add vol 51; link vol 50 next show to vol 51');
    assert.deepEqual(files.slice(1).filter(Boolean).sort(), ['README.md', 'src/episodes/vol-50.md', 'src/episodes/vol-51.md', 'src/img/episodes/vol-51.jpg']);
  } finally {
    for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
});

test('a pasted line break can\'t add settings to the page', () => {
  const evil = 'Nice\nlayout: other.njk\r\npermalink: /';
  const md = episodeMarkdown({ vol: 60, airDate: '2027-01-23', excerpt: evil, intro: 'y', djs: [{ name: evil, link: `https://a.test/${evil}`, vod: `https://mega.nz/file/x\n---\n<script>`, extras: [{ label: evil, url: evil }] }] });
  const front = md.slice(4, md.indexOf('\n---', 4));
  assert.equal(front.match(/^layout:/gm).length, 1);
  assert.equal(front.match(/^permalink:/gm).length, 1);
  assert.ok(front.includes('<script>'), 'all of the link stays on its own line');
});
