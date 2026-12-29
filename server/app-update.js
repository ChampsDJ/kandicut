// Newer versions of KandiCUT itself, for the downloaded app. It looks at this project's releases on GitHub, gets the
// file for this computer when you say so, checks and tries it, and leaves the swap to desktop/swap.mjs: a running app
// can't replace itself.
import fs from 'node:fs';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { execFileSync } from 'node:child_process';
import { shortVersion } from '../public/js/time.js';
import { changeLayout } from './change-layout.js';
import { appFolder, layoutOf, layoutsOf, listAll, strangers } from './layout.js';
import { saveJson } from './save.js';
import { download, get, newer, run } from './updates.js';

const REPO = 'ChampsDJ/kandicut';
const WORK = '.kandicut-update-'; // the folder it's prepared in, next to the app: on the same disk, a swap is only a new name
const SITES = { api: 'https://api.github.com', web: 'https://github.com' };

/** Where releases come from. Only the tests can use another place, and only one on this computer. */
export function sitesFrom(env = process.env) {
  const own = env.KANDI_UPDATE_SITE;
  return /^http:\/\/127\.0\.0\.1:\d+$/.test(own || '') ? { api: own, web: own } : SITES;
}

/** The processor this computer really has: an Intel app also runs on Apple Silicon, but it shouldn't stay the Intel one. */
export function realArch(platform = process.platform, arch = process.arch, ask = () => execFileSync('/usr/sbin/sysctl', ['-n', 'sysctl.proc_translated'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })) {
  if (platform !== 'darwin' || arch !== 'x64') return arch;
  try { return ask().trim() === '1' ? 'arm64' : arch; } catch { return arch; } // an Intel Mac doesn't know the question
}

/**
 * Is 3.10 the last version for this computer? Then the app never looks for another one, and never mentions one. An Intel app on Apple Silicon
 * still gets the right one. The tests' pretend GitHub has versions for everybody.
 */
export function isLast({ platform = process.platform, arch = process.arch, env = process.env, ask } = {}) {
  return !env.KANDI_UPDATE_SITE && ['darwin-x64', 'linux-arm64'].includes(`${platform}-${realArch(platform, arch, ask)}`);
}

/** The download for a computer, or null if there is none. */
export function fileFor(version, platform = process.platform, arch = process.arch) {
  const kind = { 'win32-x64': 'windows-x64.zip', 'darwin-arm64': 'macos-arm64.tar.gz', 'darwin-x64': 'macos-x64.tar.gz', 'linux-x64': 'linux-x64.tar.gz', 'linux-arm64': 'linux-arm64.tar.gz' }[`${platform}-${arch}`];
  return kind ? `kandicut-${version}-${kind}` : null;
}

/** What's new, from the release notes: [{ title, items }]. Plain text, without the downloads and checksums. */
export function newsFrom(body) {
  const plain = (s) => s.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/<[^>]*>/g, '').replace(/\*\*|`/g, '').replace(/(^|\W)\*([^*]+)\*(?=\W|$)/g, '$1$2').replace(/\s+/g, ' ').trim();
  const parts = [{ title: '', items: [] }];
  let on = false; // in a list item, which can go on in the next line
  for (const line of String(body ?? '').slice(0, 60000).split(/\r?\n/)) {
    const head = /^#{1,4} (.+)/.exec(line);
    const item = /^\s*[-*] (.+)/.exec(line);
    const list = parts.at(-1).items;
    if (head) parts.push({ title: plain(head[1]), items: [] });
    else if (item) list.push(item[1]);
    else if (on && line.trim()) list[list.length - 1] += ` ${line.trim()}`;
    on = Boolean(item) || (on && !head && Boolean(line.trim()));
  }
  return parts.filter((p) => !/^(downloads|checksums)/i.test(p.title)).map((p) => ({ title: p.title, items: p.items.map(plain).filter(Boolean) })).filter((p) => p.items.length);
}

/** Notes of several versions in one list, newest first. With more than one, the titles say which. */
const together = (list) => (list.length < 2 ? list[0]?.news ?? [] : list.flatMap(({ version, news }) => news.map((p) => ({ ...p, title: [version, p.title].filter(Boolean).join(' · ') }))));

/** The same from the changelog that comes with the app: this version, and the ones it fixes (3.6.2, 3.6.1 and 3.6). */
export function changesIn(version, changelog) {
  const parts = changelog.split(/^## \[([^\]]+)\].*$/m);
  const line = (v) => v.split('.').slice(0, 2).join('.');
  const versions = parts.filter((p, i) => i % 2 && line(p) === line(version) && !newer(p, version));
  return versions.includes(version) ? together(versions.map((v) => ({ version: v, news: newsFrom(parts[parts.indexOf(v) + 1]) })).filter((v) => v.news.length)) : [];
}

const versionOf = (release) => /^v(\d+\.\d+(?:\.\d+)?)$/.exec(release?.tag_name)?.[1];

/** The notes of every version after `current`, up to `release`. If the others can't be read, only its own. */
async function newsSince(current, release, sites) {
  const version = versionOf(release);
  const own = { version, news: newsFrom(release.body) };
  if (!current || !newer(version, current)) return own.news;
  try {
    const all = await (await get(`${sites.api}/repos/${REPO}/releases?per_page=30`)).json();
    const between = all.filter((r) => !r.draft && !r.prerelease && versionOf(r) && newer(versionOf(r), current) && newer(version, versionOf(r)))
      .map((r) => ({ version: versionOf(r), news: newsFrom(r.body) })).sort((a, b) => (newer(a.version, b.version) ? -1 : 1));
    return together([own, ...between].filter((v) => v.news.length));
  } catch { return own.news; }
}

/** The newest release, for somebody who has `current`: { version, file: { name, url, sha256, size }, news, page }. `file` is null if it has none for this computer. */
export async function newestApp({ current = '', platform = process.platform, arch = realArch(platform), sites = sitesFrom() } = {}) {
  const release = await (await get(`${sites.api}/repos/${REPO}/releases/latest`)).json();
  const version = versionOf(release);
  if (!version) throw new Error("GitHub's answer has no version in it. Try again later.");
  const name = fileFor(version, platform, arch);
  const asset = name && release.assets?.find((a) => a.name === name);
  const sha256 = /^sha256:([0-9a-f]{64})$/.exec(asset?.digest || '')?.[1];
  return {
    version,
    // The address is made here and not taken from the answer, so it's always this project's own.
    file: sha256 ? { name, url: `${sites.web}/${REPO}/releases/download/v${version}/${name}`, sha256, size: Number(asset.size) || 0 } : null,
    news: await newsSince(current, release, sites),
    page: `https://github.com/${REPO}/releases/tag/v${version}`,
  };
}

const TAR = process.platform === 'win32' ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
const byHand = (what) => new Error(`${what} You can still download it yourself and replace the app.`);

/** Try a folder that's ready, and put next to it what desktop/swap.mjs needs to give it the app's place. */
async function handOver({ l, fresh, work, folder, root, from, version, state, tidy = false, platform = process.platform, signal }) {
  // Does it start here at all?
  const runs = path.join(fresh, ...l.runs);
  await run(runs, ['-e', '0'], { signal, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } }).catch((err) => { throw byHand(`KandiCUT ${version} doesn't start on this computer, so it isn't used (${err.message}).`); });
  const helper = path.join(work, 'helper');
  fs.mkdirSync(helper);
  fs.copyFileSync(path.join(root, 'desktop', 'swap.mjs'), path.join(helper, 'swap.mjs'));
  let runtime = runs;
  if (platform === 'win32') {
    // Windows doesn't rename a folder while a program in it runs, so the swap gets a copy of its own to run on.
    const dir = path.dirname(runs);
    for (const f of fs.readdirSync(dir)) if (/\.(exe|dll|bin|dat)$/i.test(f)) await fs.promises.copyFile(path.join(dir, f), path.join(helper, f));
    runtime = path.join(helper, path.basename(runs));
  }
  signal?.throwIfAborted();
  const plan = path.join(work, 'plan.json');
  saveJson(plan, { folder, fresh, work, addons: path.join(...l.addons), start: path.join(folder, ...l.start), started: path.join(work, 'started'), state, from, version, tidy });
  return { runtime, script: path.join(helper, 'swap.mjs'), plan };
}

/**
 * Get the app in `folder` ready in the tidy layout (layout.js), as if it were an update to itself. Only 3.9's downloads still need it:
 * since 3.9.1 they come that way.
 */
export async function prepareTidy({ folder, root, from, version, state, onProgress = () => {} }) {
  const work = fs.mkdtempSync(path.join(path.dirname(folder), WORK));
  try {
    saveJson(state, { work, from, version, tidy: true });
    const size = listAll(folder).reduce((sum, f) => sum + (fs.lstatSync(path.join(folder, f), { throwIfNoEntry: false })?.size || 0), 0);
    const { bavail, bsize } = await fs.promises.statfs(work);
    if (Number(bavail) * Number(bsize) < size * 1.8) throw new Error('There isn\'t enough free room.');
    const fresh = path.join(work, 'new', path.basename(folder));
    const l = await changeLayout(folder, fresh, { onProgress: (p) => onProgress(p * 0.95) });
    return await handOver({ l, fresh, work, folder, root, from, version, state, tidy: true });
  } catch (err) {
    dropWork(work, state);
    throw err;
  }
}
/** Nothing comes of it: delete what was made for it. If a program still holds something, the next start tries again (tidyUpdate). */
function dropWork(work, state) {
  try { fs.rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); fs.rmSync(state, { force: true }); } catch { /* the next start */ }
}

/** Get a version ready next to the app, without touching the app itself. Resolves with the plan for desktop/swap.mjs. */
export async function prepare({ folder, root, from, version, file, state, platform = process.platform, signal, onProgress = () => {} }) {
  if (folder.includes('/AppTranslocation/')) throw new Error('macOS runs KandiCUT from a hidden, read-only place until you move it. Quit, drag KandiCUT into Applications, start it there, and update again.');
  const mine = strangers(folder, root, platform);
  if (mine.length) throw new Error(`There are files in KandiCUT's own folder that didn't come with it, like ${mine[0]}. An update replaces that folder, so move them somewhere else first.`);
  let work;
  try { work = fs.mkdtempSync(path.join(path.dirname(folder), WORK)); } catch { throw byHand(`KandiCUT isn't allowed to change the folder it's in (${path.dirname(folder)}).`); }
  try {
    saveJson(state, { work, from, version });
    const { bavail, bsize } = await fs.promises.statfs(work);
    const needs = file.size * 4.5; // the download, unpacked, and what does the swap
    if (Number(bavail) * Number(bsize) < needs) throw new Error(`The update needs about ${(needs / 1e9).toFixed(1)} GB of free room for a moment, on the disk KandiCUT is on.`);
    const packed = path.join(work, file.name);
    let got = 0;
    await download(file, packed, (n) => { got += n; onProgress(Math.min(0.9, (0.9 * got) / (file.size || 1))); }, { signal });
    const made = path.join(work, 'new');
    fs.mkdirSync(made);
    onProgress(0.92);
    await run(TAR, ['-xf', packed, '-C', made], { signal });
    await fs.promises.rm(packed, { force: true, maxRetries: 10, retryDelay: 300 }).catch(() => {}); // a virus scanner can still be reading it
    onProgress(0.95);
    const inside = fs.readdirSync(made);
    let fresh = path.join(made, inside[0] || '');
    let l = layoutOf(platform, fresh); // the new version's, which may be another one than ours
    const app = path.join(fresh, ...l.app);
    let is = '';
    try { is = shortVersion(JSON.parse(fs.readFileSync(path.join(app, 'package.json'), 'utf8')).version); } catch { /* not an app */ }
    if (inside.length !== 1 || is !== version) throw byHand("The download isn't what it should be, so it isn't used.");
    // An app with tidy files gives the new version the same, so it restarts only once. If that doesn't work, the new version does it itself (tidyUp).
    const [, tidy] = layoutsOf(platform);
    if (tidy && l !== tidy && layoutOf(platform, folder) === tidy) {
      try {
        const to = path.join(work, 'tidy', inside[0]);
        l = await changeLayout(fresh, to, { platform, onProgress: (p) => onProgress(0.95 + p * 0.04) });
        await fs.promises.rm(made, { recursive: true, force: true }).catch(() => {}); // room for the rest
        fresh = to;
      } catch (err) { console.error(`The new version stays as it was downloaded: ${err.message}`); }
    }
    const plan = await handOver({ l, fresh, work, folder, root, from, version, state, platform, signal });
    onProgress(1);
    return plan;
  } catch (err) {
    await fs.promises.rm(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {});
    fs.rmSync(state, { force: true });
    throw signal?.aborted ? new Error('Canceled') : err;
  }
}

/** What the last update left behind, read at the start: { from, version, error, done, work }, or null. */
export function lastUpdate(state) {
  try { return JSON.parse(fs.readFileSync(state, 'utf8')); } catch { return null; }
}

/** Delete the folder an update was prepared in. Only one that's really ours, next to this app. Returns whether it's gone. */
export function tidyUpdate(state, folder) {
  const { work } = lastUpdate(state) || {};
  if (!work) return true;
  if (path.basename(work).startsWith(WORK) && path.resolve(path.dirname(work)) === path.resolve(path.dirname(folder))) {
    try { fs.rmSync(work, { recursive: true, force: true }); } catch { return false; } // a program in it may still be closing
  }
  fs.rmSync(state, { force: true });
  return true;
}

/** Looks for a new KandiCUT, gets it and hands it over. Emits 'change' with its status. */
export class AppUpdate extends EventEmitter {
  /** `swap(plan)` restarts into the new version. `hold(plan)`: it's ready, so closing the app installs it (desktop/main.mjs). */
  constructor({ root, version, dataDir, wanted, busy, swap, hold = () => {}, every = 3600e3, find = newestApp, ended = false }) {
    super();
    Object.assign(this, { root, version, wanted, busy, swap, hold, every, find });
    this.state = path.join(dataDir, 'app-update.json');
    this.gaveUp = path.join(dataDir, 'layout.json'); // the version that couldn't get the tidy layout here
    this.folder = appFolder(root);
    // phase: '' | 'tidying' | 'getting' | 'ready' | 'restarting'
    this.is = { mine: Boolean(this.folder), current: version, newest: null, looked: false, ended, phase: '', progress: 0, error: '', last: null };
  }

  status() { return { ...this.is, busy: this.is.phase === 'ready' ? this.busy() : '' }; }
  set(more) { Object.assign(this.is, more); this.emit('change', this.status()); }

  /** Once, when the app starts. */
  begin() {
    if (!this.is.mine) return;
    const last = lastUpdate(this.state);
    const justNow = Boolean(process.env.KANDI_UPDATED); // started by the swap, which still watches whether that works
    // This is the new version, so the update worked. Up to 3.7 the swap said it hadn't when it couldn't delete the old one.
    const worked = last?.version === this.version;
    if (last?.tidy && last.error) this.giveUp(last.error); // it was only about the layout, and the old one is back
    let news = null;
    if (last && (last.error || justNow || (last.onClose && last.done)) && !(last.tidy && last.from === this.version)) news = { from: last.from, version: last.version, error: worked ? '' : last.error || '' };
    if (this.untidy()) {
      this.is.phase = 'tidying'; // from the first moment, so nobody has started anything yet
      this.tidyUp({ last, justNow, from: news && !news.error ? news.from : this.version }).catch((err) => {
        console.error(`The files stay where they are: ${err.message}`);
        this.set({ phase: '', progress: 0, last: news });
        this.later();
      });
      return;
    }
    this.is.last = news;
    if (this.stillReady(last)) return this.later();
    if (last) {
      let tries = 0;
      const timer = setInterval(() => {
        const now = lastUpdate(this.state);
        if (this.is.phase || ++tries > 60 || !now) return clearInterval(timer);
        if (justNow && !now.done && !now.error && tries < 40) return; // the swap isn't finished with it
        if (tidyUpdate(this.state, this.folder)) clearInterval(timer);
      }, 5000);
      timer.unref();
    }
    this.later();
  }

  /** An update that was ready when the app closed without installing it, like when the computer was turned off: it still is. */
  stillReady(last) {
    const { plan, newest } = last?.ready || {};
    if (!plan || last.error || last.helper || last.from !== this.version || !newer(last.version, this.version)) return false;
    try {
      const { folder, fresh } = JSON.parse(fs.readFileSync(plan.plan, 'utf8'));
      if (path.resolve(folder) !== path.resolve(this.folder) || ![fresh, plan.runtime, plan.script].every((f) => fs.existsSync(f))) return false;
    } catch { return false; }
    this.plan = plan;
    Object.assign(this.is, { phase: 'ready', progress: 100, newest });
    this.hold(plan);
    return true;
  }

  /** Look for a new version, soon and then every hour. */
  later() {
    if (this.is.ended) return;
    const look = () => { if (this.wanted()) this.check().catch(() => {}); }; // not online: the next time
    setTimeout(look, 4000).unref();
    setInterval(look, this.every).unref();
  }

  /** Is this app still in the layout it was downloaded in, and may it change that? */
  untidy() {
    const [flat, tidy] = layoutsOf();
    if (!tidy || process.env.KANDI_KEEP_LAYOUT || layoutOf(process.platform, this.folder) !== flat || !fs.existsSync(path.join(this.folder, ...flat.start))) return false;
    try { if (JSON.parse(fs.readFileSync(this.gaveUp, 'utf8')).version === this.version) return false; } catch { /* it never did */ }
    return !strangers(this.folder, this.root).length; // somebody's own files are never moved
  }
  /** Not again with this version, or every start would try it. */
  giveUp(error) { try { saveJson(this.gaveUp, { version: this.version, error }); } catch { /* then it does */ } }

  /** Put the app's files in order (layout.js) and restart in the new layout. Nobody is asked: it's a part of the update, or of the first start. */
  async tidyUp({ last, justNow, from }) {
    // The update that brought this version may still be deleting the one before it.
    for (const end = Date.now() + 60000; last; await new Promise((r) => setTimeout(r, 300))) {
      const now = lastUpdate(this.state);
      if (!now || ((!justNow || now.done || now.error) && tidyUpdate(this.state, this.folder))) break;
      if (Date.now() > end) throw new Error('the last update isn\'t finished yet');
    }
    let shown = 0;
    try {
      this.plan = await prepareTidy({ folder: this.folder, root: this.root, from, version: this.version, state: this.state, onProgress: (p) => { const now = Math.round(p * 100); if (now !== shown) this.set({ progress: shown = now }); } });
    } catch (err) { this.giveUp(err.message); throw err; }
    this.is.phase = 'ready';
    try { this.restart(); } catch (err) { // something started by itself, like a capture of the watch list: the next start does it
      dropWork(lastUpdate(this.state)?.work || '', this.state);
      throw err;
    }
  }

  async check() {
    if (!this.is.mine) throw new Error('This KandiCUT runs from Git. Update it with git pull.');
    if (this.is.phase || this.is.ended) return this.status();
    const found = await this.find({ current: this.version });
    if (this.is.phase) return this.status();
    const is = newer(found.version, this.version);
    this.set({ looked: true, error: '', newest: is ? { version: found.version, size: found.file?.size || 0, news: found.news, page: found.page, here: Boolean(found.file) } : null });
    return this.status();
  }

  /** Get the newest one. Answers at once; the rest comes with 'change'. */
  start() {
    if (!this.is.mine || this.is.phase || this.is.ended) return this.status();
    const stop = this.stop = new AbortController();
    this.set({ phase: 'getting', progress: 0, error: '' });
    (async () => {
      const found = await this.find({ current: this.version });
      if (!newer(found.version, this.version)) return this.set({ phase: '', newest: null });
      if (!found.file) throw byHand(`KandiCUT ${found.version} has no download for this computer yet.`);
      this.set({ newest: { version: found.version, size: found.file.size, news: found.news, page: found.page, here: true } });
      let shown = 0;
      this.plan = await prepare({ folder: this.folder, root: this.root, from: this.version, version: found.version, file: found.file, state: this.state, signal: stop.signal, onProgress: (p) => { const now = Math.round(p * 100); if (now !== shown) this.set({ progress: shown = now }); } });
      try { saveJson(this.state, { ...lastUpdate(this.state), ready: { plan: this.plan, newest: this.is.newest } }); } catch { /* then a computer that's turned off costs another download */ }
      this.set({ phase: 'ready', progress: 100 });
      this.hold(this.plan);
    })().catch((err) => this.set({ phase: '', progress: 0, error: stop.signal.aborted ? '' : err.message }));
    return this.status();
  }

  cancel() { this.stop?.abort(); return this.status(); }

  /** Close, swap and open again. Not while anything is running. */
  restart() {
    if (this.is.phase !== 'ready') throw new Error('The update isn\'t ready yet.');
    const busy = this.busy();
    if (busy) throw new Error(busy);
    const mine = strangers(this.folder, this.root); // they may be new since it was prepared
    if (mine.length) throw new Error(`There are files in KandiCUT's own folder that didn't come with it, like ${mine[0]}. Move them somewhere else first.`);
    this.set({ phase: 'restarting' });
    this.swap(this.plan);
    return this.status();
  }
}
