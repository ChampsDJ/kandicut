// Builds episode pages for the edcmnl-site repo, following that repo's own
// rules: src/episodes/vol-NN.md, cover art in src/img/episodes/, the previous
// episode's nextShow linked to the new page, and the README episode count.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { djArtists } from '../public/js/time.js';
import { samePath } from './platform.js';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const IMAGE_EXT = /\.(jpe?g|png|webp)$/i;

// ---- reading the site ---------------------------------------------------------

function run(bin, args, opts = {}) {
  return new Promise((resolve) => {
    execFile(bin, args, { windowsHide: true, maxBuffer: 32 << 20, timeout: 120_000, ...opts }, (err, stdout, stderr) => {
      resolve({ ok: !err, code: err?.code ?? 0, stdout: String(stdout || ''), stderr: String(stderr || ''), error: err?.message });
    });
  });
}

/** Every episode's front matter, parsed with the site's own gray-matter. */
async function readEpisodes(sitePath) {
  const script = `
    import fs from 'node:fs';
    import matter from 'gray-matter';
    const dir = 'src/episodes';
    const out = fs.readdirSync(dir).filter((f) => f.endsWith('.md')).map((file) => {
      const d = matter(fs.readFileSync(dir + '/' + file, 'utf8')).data;
      return { file, date: d.date instanceof Date ? d.date.toISOString().slice(0, 10) : String(d.date ?? ''), title: d.title, djs: d.djs || [] };
    });
    process.stdout.write(JSON.stringify(out));`;
  const r = await run(process.execPath, ['--input-type=module', '-e', script], { cwd: sitePath });
  if (!r.ok) throw new Error(`Couldn't read the site's episodes: ${r.stderr.trim().split('\n').pop() || r.error}`);
  return JSON.parse(r.stdout);
}

export function checkSite(sitePath) {
  if (!String(sitePath || '').trim()) throw Object.assign(new Error('Set the Website Folder in Settings first.'), { status: 400 });
  if (!path.isAbsolute(sitePath) || !fs.existsSync(path.join(sitePath, 'src', 'episodes'))) {
    throw Object.assign(new Error(`${sitePath} doesn't look like the edcmnl-site repo (no src/episodes folder).`), { status: 400 });
  }
  if (!fs.existsSync(path.join(sitePath, 'node_modules', 'gray-matter'))) {
    throw Object.assign(new Error('The site has no node_modules yet. Run "npm install" in the site folder once.'), { status: 400 });
  }
}

const volOf = (file) => Number(/^vol-0*(\d+)\.md$/.exec(file)?.[1]) || null;

export async function siteInfo(sitePath) {
  checkSite(sitePath);
  const episodes = await readEpisodes(sitePath);
  const vols = episodes.map((e) => volOf(e.file)).filter(Boolean);
  const latest = Math.max(0, ...vols);
  const git = await run('git', ['status', '--porcelain'], { cwd: sitePath });
  const branch = await run('git', ['branch', '--show-current'], { cwd: sitePath });
  return {
    sitePath,
    latestVol: latest,
    nextVol: latest + 1,
    existingVols: vols.sort((a, b) => a - b),
    branch: branch.stdout.trim(),
    dirty: git.stdout.split('\n').filter(Boolean),
    artists: artistIndex(episodes),
  };
}

/** name (lowercase) -> newest { name, link, vol } across all episodes. */
function artistIndex(episodes) {
  const sorted = [...episodes].sort((a, b) => b.date.localeCompare(a.date));
  const index = Object.create(null); // no built-in names: an artist may be called "constructor"
  for (const ep of sorted) {
    for (const dj of ep.djs) {
      const people = dj.artists?.length ? dj.artists : [{ name: dj.name, link: dj.link }];
      for (const p of people) {
        const key = String(p.name || '').trim().toLowerCase();
        if (!key) continue;
        const entry = (index[key] ||= { name: p.name, link: null, from: null });
        if (!entry.link && p.link) { entry.link = p.link; entry.from = ep.file.replace(/\.md$/, ''); }
      }
    }
  }
  return index;
}

// ---- generating the page -----------------------------------------------------

// One line each: a line break in a pasted text would end the value, and the rest would become the page's settings.
const oneLine = (s) => String(s ?? '').replace(/[\s\x00-\x1f\x7f\u2028\u2029]+/g, ' ').trim();
const quote1 = (s) => `'${oneLine(s).replaceAll("'", "''")}'`;
const quote2 = (s) => `"${oneLine(s).replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`;
/** DJ names stay plain when YAML allows it, like the existing episodes. */
const yamlName = (s) => (/^[A-Za-z][\w .-]*$/.test(s = oneLine(s)) && !/ b2b /i.test(s) && !/^(true|false|null|yes|no|on|off)$/i.test(s) ? s : quote1(s));

export function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

function parseDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  return m ? { y: Number(m[1]), m: Number(m[2]) - 1, d: Number(m[3]) } : null;
}
export const longDate = (iso) => { const p = parseDate(iso); return p ? `${MONTHS[p.m]} ${ordinal(p.d)}` : ''; };
export const monthName = (iso) => { const p = parseDate(iso); return p ? MONTHS[p.m] : ''; };
const nextMonthName = (iso) => { const p = parseDate(iso); return p ? MONTHS[(p.m + 1) % 12] : 'the coming month'; };

/** Default excerpt and intro text, per the site's conventions. */
export function defaultTexts({ airDate, edition, djCount }) {
  const month = monthName(airDate);
  const ed = String(edition || '').trim();
  const Month = month || 'This month';
  return {
    excerpt: ed ? `${Month}'s ${ed} featuring ${djCount} exclusive DJ sets.` : `${Month}'s exclusive sets, live and ready to watch.`,
    intro: `We have ${month || 'this month'}'s ${ed ? `${ed} ` : ''}EDC Discord exclusive sets all available for you to watch and download at your leisure below. Each DJ's name links to their socials and/or music.`,
  };
}

/** "Our next go-live date is … for [Volume N](…)!" once the next episode's page exists. */
function linkedNextShowText(nextVol, nextAirDate) {
  return `Our next go-live date is ${longDate(nextAirDate)} at 7PM ET / 4PM PT for [Volume ${nextVol}](/episodes/vol-${nextVol}/)! Catch us for MNL Rewind every Sunday night at\n  8PM ET / 5PM PT until then.`;
}

function nextShowText(nextDate, airDate, nextEpisode) {
  if (nextEpisode) return linkedNextShowText(nextEpisode.vol, nextEpisode.airDate);
  if (nextDate) {
    return `Our next go-live date is ${longDate(nextDate)} at 7PM ET / 4PM PT! Catch us for MNL Rewind every Sunday night at\n  8PM ET / 5PM PT until then.`;
  }
  return `Stay tuned for our next episode in late ${nextMonthName(airDate)}! Join the EDC Discord server for info on the next air date, and catch us for MNL Rewind every Sunday night at\n  8PM ET / 5PM PT until then.`;
}

function djYaml(dj) {
  const lines = [`  - name: ${yamlName(dj.name)}`];
  const artists = djArtists(dj.name, dj.artists);
  if (artists.length > 1) {
    lines.push('    artists:');
    for (const a of artists) {
      const link = dj.artistLinks?.[a] || '';
      lines.push(`      - name: ${yamlName(a)}`);
      if (link) lines.push(`        link: ${quote1(link)}`);
    }
  } else if (dj.link) {
    lines.push(`    link: ${quote1(dj.link)}`);
  }
  lines.push('    items:');
  // A DJ can have split VODs (e.g. "Main Set VOD" + "Afters VOD") instead of one.
  const extras = (dj.extras || []).filter((x) => x.url?.trim() && x.label?.trim());
  if (dj.vod?.trim() || !extras.some((x) => /\bVOD\b/.test(x.label))) {
    lines.push('      - label: VOD');
    lines.push('        url: >-');
    lines.push(`          ${oneLine(dj.vod) || 'MEGA_LINK_PLACEHOLDER'}`);
  }
  for (const item of extras) {
    lines.push(`      - label: ${yamlName(item.label.trim())}`);
    lines.push(`        url: ${quote1(item.url.trim())}`);
  }
  return lines.join('\n');
}

export function episodeMarkdown(ep) {
  const n = Number(ep.vol);
  const coverExt = (path.extname(ep.coverPath || '') || '.jpg').toLowerCase().replace('.jpeg', '.jpg');
  const fm = [
    '---',
    'layout: episode.njk',
    `title: EDC Discord Music Night LIVE Vol ${n}`,
    `permalink: /episodes/vol-${n}/`,
    `date: '${ep.airDate}'`,
    `coverImage: /img/episodes/vol-${n}${coverExt}`,
    `excerpt: ${quote2(ep.excerpt)}`,
    'nextShow: >-',
    `  ${nextShowText(ep.nextDate, ep.airDate, ep.nextEpisode)}`,
    'djs:',
    ...ep.djs.map(djYaml),
    '---',
  ].join('\n');
  const body = `${String(ep.intro).trim()}\n\nWe hope to see you live with us on Twitch and on the EDC Discord. Here's a link to the [EDC Discord Music Night LIVE Twitch channel](https://twitch.tv/edcdiscordmusicnight) — give us a follow to be notified when we go live!\n`;
  return `${fm}\n${body}`;
}

/** Point the previous episode's nextShow at the new page (needs the new air date). */
export function linkPreviousEpisode(prevText, vol, airDate) {
  const block = `nextShow: >-\n  ${linkedNextShowText(vol, airDate)}\n`;
  const re = /^nextShow:.*\n(?:[ \t]+.*\n)*/m;
  if (!re.test(prevText)) return null;
  return prevText.replace(re, block);
}

/** README tree: "(51 total: Vol 1–50 plus Rewind 1)" and the two newest file names. */
export function bumpReadme(text, vol) {
  let out = text.replace(/\((\d+) total: Vol 1–(\d+) plus Rewind 1\)/, (m, total, last) =>
    Number(last) >= vol ? m : `(${Number(total) + (vol - Number(last))} total: Vol 1–${vol} plus Rewind 1)`);
  out = out.replace(
    /(├── )vol-(\d+)\.md(\s+← ONE FILE PER EPISODE[^\n]*\n[^\n]*├── )vol-(\d+)\.md/,
    (m, a, newest, mid) => (Number(newest) >= vol ? m : `${a}vol-${vol}.md${mid}vol-${newest}.md`),
  );
  return out;
}

/** Apply fn to the text with LF line endings, keeping the file's own line endings. */
function editKeepingEol(text, fn) {
  const crlf = text.includes('\r\n');
  const out = fn(crlf ? text.replace(/\r\n/g, '\n') : text);
  return out == null ? out : crlf ? out.replace(/\n/g, '\r\n') : out;
}

/** Everything “Write Files” would do, without doing it. */
export function planEpisode(sitePath, ep) {
  if (!ep || typeof ep !== 'object') throw Object.assign(new Error('There is no episode to write'), { status: 400 });
  const n = Number(ep.vol);
  if (!Number.isInteger(n) || n < 1) throw Object.assign(new Error('Enter the Vol number'), { status: 400 });
  if (!parseDate(ep.airDate)) throw Object.assign(new Error('Enter the air date'), { status: 400 });
  if (!Array.isArray(ep.djs) || !ep.djs.length) throw Object.assign(new Error('Add at least one DJ'), { status: 400 });
  ep.djs.forEach((dj, i) => {
    if (!dj || typeof dj !== 'object') throw Object.assign(new Error(`DJ ${i + 1} isn't a DJ`), { status: 400 });
    // These become links on a public page. One like "javascript:…" would run there, and "instagram.com/…" leads nowhere. "/episodes/…" is a page of the site itself.
    for (const link of [dj.link, dj.vod, ...Object.values(dj.artistLinks || {}), ...(dj.extras || []).map((x) => x?.url)]) {
      const url = String(link ?? '').trim();
      if (url && !/^(https?:\/\/[^\s/]|\/(?!\/))/i.test(url)) throw Object.assign(new Error(`${dj.name || `DJ ${i + 1}`}: "${url.slice(0, 80)}" isn't a full link. It has to start with https://`), { status: 400 });
    }
  });
  if (ep.coverPath) {
    if (!IMAGE_EXT.test(ep.coverPath)) throw Object.assign(new Error('The cover must be a .jpg, .png or .webp image'), { status: 400 });
    if (!path.isAbsolute(ep.coverPath) || !fs.statSync(ep.coverPath, { throwIfNoEntry: false })?.isFile()) {
      throw Object.assign(new Error(`Can't find the cover image ${ep.coverPath}. Pick it again with Browse…`), { status: 400 });
    }
  }
  checkSite(sitePath);
  sitePath = path.resolve(sitePath);

  // If the next episode's page already exists, keep linking to it.
  const nextFile = path.join(sitePath, 'src', 'episodes', `vol-${n + 1}.md`);
  if (fs.existsSync(nextFile)) {
    const date = /^date:\s*['"]?(\d{4}-\d{2}-\d{2})/m.exec(fs.readFileSync(nextFile, 'utf8'))?.[1];
    if (date) ep = { ...ep, nextEpisode: { vol: n + 1, airDate: date } };
  }

  const rel = (p) => path.relative(sitePath, p).replaceAll('\\', '/');
  const epFile = path.join(sitePath, 'src', 'episodes', `vol-${n}.md`);
  const changes = [{ path: rel(epFile), abs: epFile, kind: fs.existsSync(epFile) ? 'replace' : 'new', content: episodeMarkdown(ep) }];

  if (ep.coverPath) {
    const ext = path.extname(ep.coverPath).toLowerCase().replace('.jpeg', '.jpg');
    const dest = path.join(sitePath, 'src', 'img', 'episodes', `vol-${n}${ext}`);
    changes.push({ path: rel(dest), abs: dest, kind: fs.existsSync(dest) ? 'replace' : 'new', copyFrom: ep.coverPath });
  }

  const prevFile = path.join(sitePath, 'src', 'episodes', `vol-${n - 1}.md`);
  if (fs.existsSync(prevFile)) {
    const before = fs.readFileSync(prevFile, 'utf8');
    const after = editKeepingEol(before, (t) => linkPreviousEpisode(t, n, ep.airDate));
    if (after && after !== before) changes.push({ path: rel(prevFile), abs: prevFile, kind: 'update', content: after, before });
  }

  const readme = path.join(sitePath, 'README.md');
  if (fs.existsSync(readme)) {
    const before = fs.readFileSync(readme, 'utf8');
    const after = editKeepingEol(before, (t) => bumpReadme(t, n));
    if (after !== before) changes.push({ path: rel(readme), abs: readme, kind: 'update', content: after, before });
  }

  const warnings = [];
  ep.djs.forEach((dj, i) => {
    const label = dj.name || `DJ ${i + 1}`;
    if (!dj.name?.trim()) warnings.push(`DJ ${i + 1} has no name.`);
    if (!dj.vod?.trim()) warnings.push(`${label} has no MEGA link yet (it will say MEGA_LINK_PLACEHOLDER).`);
    else if (!/^https:\/\/mega\.nz\/(file|folder)\//.test(dj.vod.trim())) warnings.push(`${label}'s VOD link doesn't look like a MEGA link.`);
    if (!dj.link && djArtists(dj.name, dj.artists).length < 2) warnings.push(`${label} has no profile link. That's fine if they don't have one.`);
  });
  if (!ep.coverPath) warnings.push('No cover image picked.');
  return { changes, warnings };
}

export function writeEpisode(sitePath, ep) {
  const plan = planEpisode(sitePath, ep);
  const ordered = [...plan.changes.filter((c) => c.copyFrom), ...plan.changes.filter((c) => !c.copyFrom)];
  for (const c of ordered) {
    fs.mkdirSync(path.dirname(c.abs), { recursive: true });
    if (c.copyFrom) fs.copyFileSync(c.copyFrom, c.abs);
    else fs.writeFileSync(c.abs, c.content); // new pages are LF; edited files keep their line endings
  }
  return plan;
}

// ---- build, check, publish ----------------------------------------------------

export function buildJobs(sitePath, vol) {
  const files = [`src/episodes/vol-${vol}.md`];
  if (fs.existsSync(path.join(sitePath, 'src', 'episodes', `vol-${vol - 1}.md`))) files.push(`src/episodes/vol-${vol - 1}.md`);
  return [
    {
      type: 'site',
      label: `Build the site (Vol ${vol})`,
      bin: process.execPath,
      args: [path.join('node_modules', '@11ty', 'eleventy', 'cmd.cjs')],
      cwd: sitePath,
      logStdout: true,
    },
    {
      type: 'site',
      label: `Check Vol ${vol} links (MEGA, SoundCloud…)`,
      bin: process.execPath,
      args: [path.join('scripts', 'check-links.mjs'), ...files],
      cwd: sitePath,
      logStdout: true,
    },
  ];
}

/** The file as committed in HEAD, with LF line endings (null if it isn't committed). */
async function headText(sitePath, rel) {
  const r = await run('git', ['show', `HEAD:${rel}`], { cwd: sitePath });
  return r.ok ? r.stdout.replace(/\r\n/g, '\n') : null;
}

/** The folder with symlinks followed, as git reports it (macOS: /tmp is really /private/tmp). */
function realPath(p) {
  try { return fs.realpathSync.native(p); } catch { return path.resolve(p); }
}

export async function publish(sitePath, vol, airDate) {
  checkSite(sitePath);
  sitePath = path.resolve(sitePath);
  const top = (await run('git', ['rev-parse', '--show-toplevel'], { cwd: sitePath })).stdout.trim();
  if (!top || !samePath(realPath(top), realPath(sitePath))) {
    throw Object.assign(new Error(`${sitePath} isn't the top of a git repo, so it can't be published from here.`), { status: 409 });
  }
  const branch = (await run('git', ['branch', '--show-current'], { cwd: sitePath })).stdout.trim();
  if (branch !== 'main') throw Object.assign(new Error(`The site repo is on branch "${branch}", not main. Publish from a terminal instead.`), { status: 409 });
  // Commit only this episode's files, whatever else is lying around in the repo.
  const ours = new Set([`src/episodes/vol-${vol}.md`, `src/episodes/vol-${vol - 1}.md`, 'README.md']);
  const isOurs = (p) => ours.has(p) || new RegExp(`^src/img/episodes/vol-${vol}\\.(jpg|png|webp)$`).test(p);
  const status = await run('git', ['status', '--porcelain', '--untracked-files=all'], { cwd: sitePath });
  const files = status.stdout.split('\n').filter(Boolean).map((l) => l.slice(3).replace(/^"|"$/g, '')).filter(isOurs);
  // README.md and the previous episode may hold your own unrelated edits. Only
  // commit them if the change is exactly the one “Write Files” makes.
  const expected = {
    'README.md': (t) => bumpReadme(t, vol),
    [`src/episodes/vol-${vol - 1}.md`]: (t) => linkPreviousEpisode(t, vol, airDate),
  };
  for (const [rel, edit] of Object.entries(expected)) {
    if (!files.includes(rel)) continue;
    const head = await headText(sitePath, rel);
    const disk = fs.readFileSync(path.join(sitePath, rel), 'utf8').replace(/\r\n/g, '\n');
    if (head === null || disk !== edit(head)) {
      throw Object.assign(new Error(`${rel} has changes that “Write Files” didn't make. Commit or undo them in the site repo first, then publish again.`), { status: 409 });
    }
  }
  if (!files.length) throw Object.assign(new Error('Nothing to publish: no changes to this episode\'s files. Press “Write Files” first.'), { status: 409 });
  if (!files.includes(`src/episodes/vol-${vol}.md`) && !(await run('git', ['ls-files', '--error-unmatch', `src/episodes/vol-${vol}.md`], { cwd: sitePath })).ok) {
    throw Object.assign(new Error(`vol-${vol}.md isn't written yet. Press “Write Files” first.`), { status: 409 });
  }
  const add = await run('git', ['add', '--', ...files], { cwd: sitePath });
  if (!add.ok) throw new Error(`git add failed: ${add.stderr.trim()}`);
  const isNew = !(await run('git', ['cat-file', '-e', `HEAD:src/episodes/vol-${vol}.md`], { cwd: sitePath })).ok;
  const linksPrev = files.includes(`src/episodes/vol-${vol - 1}.md`);
  const msg = `${isNew ? 'add' : 'update'} vol ${vol}${linksPrev ? `; link vol ${vol - 1} next show to vol ${vol}` : ''}`;
  const commit = await run('git', ['commit', '-m', msg, '--', ...files], { cwd: sitePath });
  if (!commit.ok) throw new Error(`git commit failed: ${(commit.stderr || commit.stdout).trim()}`);
  const push = await run('git', ['push'], { cwd: sitePath });
  if (!push.ok) throw new Error(`Committed, but git push failed: ${push.stderr.trim()}`);
  return { message: msg, files, output: `${commit.stdout}\n${push.stderr}`.trim(), url: `https://www.edcdiscordmusicnight.live/episodes/vol-${vol}/` };
}

export function isImagePath(p) {
  return IMAGE_EXT.test(String(p || '')) && path.isAbsolute(String(p));
}
