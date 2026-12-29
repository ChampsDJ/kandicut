// Updating KandiCUT itself: which file is for which computer, what's refused, getting it from a pretend GitHub, and
// the swap with its way back (desktop/swap.mjs, with small stand-ins for the app). The real app does a real update in
// scripts/try-release.mjs.

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { AppUpdate, fileFor, isLast, lastUpdate, newestApp, newsFrom, changesIn, prepare, realArch, sitesFrom, tidyUpdate } from '../server/app-update.js';
import { addonsFolder, appFolder, layoutOf, layoutsOf, strangers } from '../server/layout.js';
import { shortVersion } from '../public/js/time.js';
import { TARGETS, fileList, filesTxt } from '../scripts/package.mjs';
import { findChrome, openBrowser } from './helpers/browser.js';
import { ROOT, sleep, startServer, tempDir } from './helpers/harness.js';

const WIN = process.platform === 'win32';
const tmp = fs.realpathSync.native(tempDir('update test')); // with a space, as folders often have
const L = layoutOf();
after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));

/** A folder that looks like the app, with Node.js in place of Electron. */
function fakeApp(folder, version, { extra = [], program = true, layout: L = layoutOf(), starter = L !== layoutOf() } = {}) {
  const root = path.join(folder, ...L.app);
  fs.mkdirSync(path.join(root, 'desktop'), { recursive: true });
  const runs = path.join(folder, ...L.runs);
  fs.mkdirSync(path.dirname(runs), { recursive: true });
  if (program) fs.copyFileSync(process.execPath, runs); else fs.writeFileSync(runs, 'not a program', { mode: 0o755 });
  fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ version }));
  fs.copyFileSync(path.join(ROOT, 'desktop', 'swap.mjs'), path.join(root, 'desktop', 'swap.mjs'));
  if (starter) fs.writeFileSync(path.join(folder, ...L.start), 'the starter');
  const names = [L.runs.join('/'), ...(starter ? [L.start.join('/')] : []), ...['package.json', 'desktop/swap.mjs', 'files.txt'].map((f) => `${L.app.join('/')}/${f}`)];
  fs.writeFileSync(path.join(root, 'files.txt'), fileList(names));
  for (const f of extra) { fs.mkdirSync(path.dirname(path.join(folder, f)), { recursive: true }); fs.writeFileSync(path.join(folder, f), 'x'); }
  return root;
}

test('every computer gets its own download, and only its own', () => {
  for (const [id, t] of Object.entries(TARGETS)) assert.equal(fileFor('3.5', t.os, t.cpu), `kandicut-3.5-${id}.${t.os === 'win32' ? 'zip' : 'tar.gz'}`);
  assert.equal(new Set(Object.values(TARGETS).map((t) => fileFor('3.5', t.os, t.cpu))).size, 3);
  for (const [os, cpu] of [['darwin', 'x64'], ['linux', 'arm64'], ['win32', 'arm64'], ['linux', 'ia32'], ['freebsd', 'x64']]) assert.equal(fileFor('3.5', os, cpu), null, `${os} ${cpu}: none is better than the wrong one`);
});

test('the Intel app on Apple Silicon gets the right one', () => {
  assert.equal(realArch('darwin', 'x64', () => '1\n'), 'arm64');
  assert.equal(realArch('darwin', 'x64', () => '0\n'), 'x64');
  assert.equal(realArch('darwin', 'x64', () => { throw new Error('unknown oid'); }), 'x64', 'an Intel Mac');
  assert.equal(realArch('darwin', 'arm64', () => assert.fail('no need to ask')), 'arm64');
  assert.equal(realArch('win32', 'x64', () => assert.fail('no need to ask')), 'x64');
});

test('on the systems 3.10 is the last version for, the app never looks for another one', async () => {
  const no = () => { throw new Error('unknown oid'); };
  const last = (platform, arch, ask = no, env = {}) => isLast({ platform, arch, ask, env });
  assert.deepEqual([last('darwin', 'x64'), last('linux', 'arm64')], [true, true]);
  assert.deepEqual([last('win32', 'x64'), last('darwin', 'arm64'), last('linux', 'x64'), last('darwin', 'x64', () => '1\n')], [false, false, false, false], 'the last one is an Intel app on Apple Silicon');
  const folder = path.join(tmp, 'the last');
  const root = fakeApp(folder, '3.10.0');
  let looked = 0;
  const u = new AppUpdate({ root, version: '3.10', dataDir: tmp, wanted: () => true, busy: () => '', swap: () => assert.fail('nothing to swap'), every: 20, find: async () => { looked++; return { version: '9.0', news: [], file: null }; }, ended: true });
  u.later();
  await sleep(4300); // the first look is after 4 s
  assert.equal((await u.check()).newest, null, 'also when somebody asks');
  assert.equal(u.start().phase, '');
  assert.equal(looked, 0);
});

test('only a downloaded app can be updated, never a copy from Git', () => {
  assert.equal(appFolder(ROOT), null);
  assert.equal(appFolder(''), null);
  const folder = path.join(tmp, 'is it');
  const root = fakeApp(folder, '1.0.0');
  assert.equal(path.join(folder, filesTxt(process.platform)), path.join(root, 'files.txt'), 'where the packages have it');
  assert.equal(appFolder(root), folder);
  // Add-ons are always inside the one folder people move or copy.
  assert.equal(addonsFolder(root), path.join(folder, ...L.addons));
  assert.equal(addonsFolder(ROOT), path.join(ROOT, 'addons'), 'and in the copy from Git');
  fs.rmSync(path.join(root, 'files.txt'));
  assert.equal(appFolder(root), null, 'nothing says which files are the app\'s');
});

test('the notes of one version, from the changelog in the app', () => {
  const log = fs.readFileSync(path.join(ROOT, 'docs', 'CHANGELOG.md'), 'utf8');
  assert.deepEqual(changesIn('3.4.1', log).map((p) => [p.title, p.items.length]), [['3.4.1 · Fixed', 3], ...changesIn('3.4', log).map((p) => [`3.4 · ${p.title}`, p.items.length])], 'with the version it fixes');
  assert.ok(changesIn('3.4', log).length && changesIn('3.4', log).every((p) => !p.title.includes('·')), 'one version needs no number');
  assert.ok(changesIn(shortVersion(JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version), log).length, 'this version has some');
  assert.deepEqual(changesIn('9.9', log), []);
});

test('releases only come from this project on GitHub', () => {
  assert.equal(sitesFrom({}).web, 'https://github.com');
  for (const no of ['https://evil.example', 'http://127.0.0.1:80@evil.example', 'http://127.0.0.1:80/x', 'http://localhost:80']) assert.equal(sitesFrom({ KANDI_UPDATE_SITE: no }).web, 'https://github.com', no);
  assert.equal(sitesFrom({ KANDI_UPDATE_SITE: 'http://127.0.0.1:81' }).api, 'http://127.0.0.1:81');
});

test('what\'s new is read from the release notes, without the downloads and checksums', () => {
  const body = '<p align="center"><img src="x.svg"></p>\n\n**A short one.**\n\n## Downloads\n\n| a | b |\n\n- [app](https://x)\n\n## New\n\n- **Updates:** the app *updates* itself. See [the\n  guide](https://x/y) for `more`.\n- Two\n\nLoose words.\n\n## Checksums (SHA-256)\n\n- abc';
  assert.deepEqual(newsFrom(body), [{ title: 'New', items: ['Updates: the app updates itself. See the guide for more.', 'Two'] }]);
  assert.deepEqual(newsFrom(null), []);
});

/** A pretend GitHub. `change` can break its answer. */
async function github(version, file, change = (r) => r, older = null) {
  const name = fileFor(version);
  const data = file ? fs.readFileSync(file) : Buffer.from('nothing');
  const asked = [];
  const web = http.createServer((req, res) => {
    asked.push(req.url);
    if (req.url.endsWith('/releases/latest')) return res.end(JSON.stringify(change({ tag_name: `v${version}`, body: '- New', assets: [{ name, size: data.length, digest: `sha256:${crypto.createHash('sha256').update(data).digest('hex')}`, browser_download_url: 'https://evil.example/kandicut.zip' }] })));
    if (older && req.url.endsWith('/releases?per_page=30')) return res.end(JSON.stringify(older));
    if (req.url === `/ChampsDJ/kandicut/releases/download/v${version}/${name}`) return res.end(data);
    res.writeHead(404).end();
  });
  web.keepAliveTimeout = 0; // on a busy computer it hung up before the download was written down
  await new Promise((r) => web.listen(0, '127.0.0.1', r));
  after(() => { web.closeAllConnections(); web.close(); });
  const at = `http://127.0.0.1:${web.address().port}`;
  return { sites: { api: at, web: at }, asked };
}

test('the newest release: odd versions and missing checksums aren\'t used', async () => {
  const good = await github('3.5');
  const found = await newestApp({ sites: good.sites });
  assert.equal(found.version, '3.5');
  assert.ok(found.file.url.startsWith(`${good.sites.web}/ChampsDJ/kandicut/releases/download/v3.5/kandicut-3.5-`), 'the address is made here, not taken from the answer');
  for (const tag of ['3.5', 'v../../x', 'v3', undefined]) await assert.rejects(newestApp({ sites: (await github('3.5', null, (r) => ({ ...r, tag_name: tag }))).sites }), /no version/);
  for (const digest of [undefined, 'md5:abc', 'sha256:abc']) assert.equal((await newestApp({ sites: (await github('3.5', null, (r) => ({ ...r, assets: [{ ...r.assets[0], digest }] }))).sites })).file, null);
});

test('your own files in the app\'s folder stop an update; what the system leaves there doesn\'t', () => {
  const folder = path.join(tmp, 'own files');
  const root = fakeApp(folder, '1.0.0', { extra: ['resources/app/tools/x/__pycache__/a.cpython-313.pyc', '.DS_Store', 'desktop.ini'] });
  assert.deepEqual(strangers(folder, root), []);
  fs.mkdirSync(path.join(folder, 'recordings'));
  fs.writeFileSync(path.join(folder, 'recordings', 'Day 1.mp4'), 'the only copy');
  assert.deepEqual(strangers(folder, root), ['recordings/Day 1.mp4']);
});

/** An app, a newer one packed as a download, and a GitHub that has it. */
async function scene(name, { version = '2.0', inside = '2.0.0', program = true, change, layouts = [], starter } = {}) {
  const dir = path.join(tmp, name);
  const folder = path.join(dir, WIN ? 'KandiCUT' : process.platform === 'darwin' ? 'KandiCUT.app' : 'kandicut-app');
  const root = fakeApp(folder, '1.0.0', { layout: layouts[0] });
  const next = path.join(tmp, `${name} next`);
  fakeApp(path.join(next, path.basename(folder)), inside, { program, layout: layouts[1], starter });
  const file = path.join(tmp, `${name}${WIN ? '.zip' : '.tar.gz'}`);
  execFileSync(WIN ? path.join(process.env.SystemRoot, 'System32', 'tar.exe') : 'tar', [...(WIN ? ['-a', '--options', 'zip:compression=store'] : []), '-cf', file, '-C', next, path.basename(folder)]);
  fs.rmSync(next, { recursive: true });
  const web = await github(version, file, change);
  const state = path.join(tmp, `${name}.json`);
  return { dir, folder, root, state, web, from: '1.0', version, get file() { return newestApp({ sites: web.sites }).then((f) => f.file); } };
}

test('a download that is damaged, wrong or doesn\'t start is thrown away, and the app stays as it was', async () => {
  const cases = {
    damaged: [{ change: (r) => ({ ...r, assets: [{ ...r.assets[0], digest: `sha256:${'0'.repeat(64)}` }] }) }, /doesn't match its checksum/],
    another: [{ inside: '1.5.0' }, /isn't what it should be/],
    broken: [{ program: false }, /doesn't start on this computer/],
  };
  await Promise.all(Object.entries(cases).map(async ([name, [opts, error]]) => {
    const s = await scene(name, opts);
    await assert.rejects(prepare({ ...s, file: await s.file }), error);
    assert.deepEqual(fs.readdirSync(s.dir), [path.basename(s.folder)], `${name}: nothing is left behind`);
    assert.ok(!fs.existsSync(s.state));
  }));
});

test('canceling stops the download and cleans up', async () => {
  const s = await scene('canceled');
  const stop = new AbortController();
  await assert.rejects(prepare({ ...s, file: await s.file, signal: stop.signal, onProgress: () => stop.abort() }), /Canceled/);
  assert.deepEqual(fs.readdirSync(s.dir), [path.basename(s.folder)]);
});

/** Swap for real, with a script in place of the app's program. */
async function swap(s, plan, script, more = {}, { env = {}, opens = 1 } = {}) {
  const file = JSON.parse(fs.readFileSync(plan, 'utf8'));
  const app = path.join(tmp, `${path.basename(s.dir)}.mjs`);
  fs.writeFileSync(app, `import fs from 'node:fs'; const v = JSON.parse(fs.readFileSync(${JSON.stringify(s.roots || [path.join(s.root, 'package.json')])}.find((f) => fs.existsSync(f)), 'utf8')).version; fs.appendFileSync(${JSON.stringify(`${s.dir}.log`)}, v + (process.env.KANDI_UPDATED ? ' after an update' : '') + (process.env.ELECTRON_RUN_AS_NODE ? ' as a script' : '') + '\\n'); ${script}`);
  fs.writeFileSync(plan, JSON.stringify({ ...file, start: process.execPath, args: [app], ...more }));
  const waitFor = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 700)']); // the old app, still closing
  const helper = spawn(process.execPath, [path.join(ROOT, 'desktop', 'swap.mjs'), plan, String(waitFor.pid)], { stdio: 'inherit', env: { ...process.env, ...env, ELECTRON_RUN_AS_NODE: '1' } });
  const t0 = Date.now();
  await new Promise((r) => helper.once('exit', r));
  assert.ok(Date.now() - t0 > 500, 'it waits until the old one has closed');
  // The app that was opened last writes its line a moment later.
  const lines = () => { try { return fs.readFileSync(`${s.dir}.log`, 'utf8').trim().split('\n'); } catch { return []; } };
  for (let i = 0; i < 150 && lines().length < opens; i++) await sleep(100);
  await sleep(300); // and no other one after it
  return lines();
}
const versionOf = (s) => JSON.parse(fs.readFileSync(path.join(s.root, 'package.json'), 'utf8')).version;

test('the new version takes the old one\'s place, starts, and the old one goes', async () => {
  const s = await scene('good');
  const steps = [];
  const { plan, script, runtime } = await prepare({ ...s, file: await s.file, onProgress: (p) => steps.push(p) });
  assert.equal(versionOf(s), '1.0.0', 'getting it ready changes nothing');
  assert.ok(fs.existsSync(script) && fs.existsSync(runtime));
  assert.ok(steps.every((p, i) => !i || p >= steps[i - 1]) && steps.at(-1) === 1);
  assert.deepEqual(await swap(s, plan, `fs.writeFileSync(process.env.KANDI_UPDATED, 'yes');`), ['2.0.0 after an update']);
  assert.equal(versionOf(s), '2.0.0');
  assert.deepEqual([lastUpdate(s.state).done, lastUpdate(s.state).error], [true, undefined]);
  assert.ok(tidyUpdate(s.state, s.folder));
  assert.deepEqual(fs.readdirSync(s.dir), [path.basename(s.folder)]);
});

test('add-ons come along, whether the new version works or not', async () => {
  const put = (s) => { const dir = path.join(s.folder, ...L.addons, 'mine', 'public'); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, '..', 'addon.mjs'), 'mine'); fs.writeFileSync(path.join(dir, 'page.js'), 'page'); };
  const read = (s) => ['addon.mjs', 'public/page.js'].map((f) => fs.readFileSync(path.join(s.folder, ...L.addons, 'mine', f), 'utf8'));
  await Promise.all([['kept', `fs.writeFileSync(process.env.KANDI_UPDATED, 'yes');`, 1, '2.0.0'], ['kept after all', 'process.exit(3)', 2, '1.0.0']].map(async ([name, script, opens, version]) => {
    const s = await scene(name);
    const { plan } = await prepare({ ...s, file: await s.file });
    put(s); // also one that came after the update was got
    assert.deepEqual(strangers(s.folder, s.root), [], 'an add-on is no reason not to update');
    await swap(s, plan, script, {}, { opens });
    assert.equal(versionOf(s), version);
    assert.deepEqual(read(s), ['mine', 'page'], name);
  }));
});

test('a version with its files in app/ takes the place of one without, and the other way around', { skip: layoutsOf().length < 2 && 'this system has one layout' }, async () => {
  const [flat, apart] = layoutsOf();
  assert.deepEqual([flat.start, flat.addons], [apart.start, apart.addons], 'the swap uses these for both versions');
  const works = `fs.writeFileSync(process.env.KANDI_UPDATED, 'yes');`;
  await Promise.all([['tidier', [flat, apart], works, 1], ['tidy already', [apart, apart], works, 1], ['back', [apart, flat], works, 1], ['tidier but broken', [flat, apart], 'if (v === "2.0.0") process.exit(3)', 2]].map(async ([name, layouts, script, opens]) => {
    const s = await scene(name, { layouts });
    assert.equal(appFolder(s.root), s.folder, name);
    assert.equal(addonsFolder(s.root), path.join(s.folder, 'addons'), name);
    s.roots = layouts.map((l) => path.join(s.folder, ...l.app, 'package.json'));
    fs.mkdirSync(path.join(s.folder, 'addons', 'mine'), { recursive: true });
    fs.writeFileSync(path.join(s.folder, 'addons', 'mine', 'addon.mjs'), 'mine');
    assert.deepEqual(strangers(s.folder, s.root), [], name);
    const { plan, runtime } = await prepare({ ...s, file: await s.file });
    assert.equal(path.dirname(runtime).split(path.sep).at(-1), WIN ? 'helper' : 'app' === layouts[1].runs[0] ? 'app' : path.basename(s.folder), name);
    assert.ok(fs.existsSync(runtime), name);
    assert.equal(JSON.parse(fs.readFileSync(plan, 'utf8')).start, path.join(s.folder, ...flat.start));
    assert.deepEqual(await swap(s, plan, script, {}, { opens }), ['2.0.0 after an update', '1.0.0'].slice(0, opens), name);
    const now = layouts[opens === 1 ? 1 : 0];
    assert.equal(appFolder(path.join(s.folder, ...now.app)), s.folder, name);
    assert.equal(layoutOf(process.platform, s.folder), now, name);
    assert.equal(fs.readFileSync(path.join(s.folder, 'addons', 'mine', 'addon.mjs'), 'utf8'), 'mine', name);
    if (now === apart) assert.deepEqual(fs.readdirSync(s.folder).sort(), ['addons', 'app', apart.start[0]].sort(), name);
  }));
  // Somebody's folder that's called app is no layout.
  const folder = path.join(tmp, 'named', 'app');
  assert.equal(appFolder(fakeApp(folder, '1.0.0')), folder);
});

const TWO = { skip: layoutsOf().length < 2 && 'this system has one layout' };
/** An app in the old layout that was just opened, with an add-on. `gone` resolves with the plan when it would close. */
function justOpened(name, { last = null, busy = () => '', extra = [], program = true } = {}) {
  const [flat, tidy] = layoutsOf();
  const s = { dir: path.join(tmp, name), folder: path.join(tmp, name, 'KandiCUT') };
  s.root = fakeApp(s.folder, '4.0.0', { starter: true, program });
  for (const f of ['addons/mine/addon.mjs', ...extra]) { fs.mkdirSync(path.dirname(path.join(s.folder, f)), { recursive: true }); fs.writeFileSync(path.join(s.folder, f), 'mine'); }
  s.data = path.join(tmp, `${name} data`);
  fs.mkdirSync(s.data);
  s.state = path.join(s.data, 'app-update.json');
  if (last) fs.writeFileSync(s.state, JSON.stringify(last(s)));
  s.roots = [flat, tidy].map((l) => path.join(s.folder, ...l.app, 'package.json'));
  s.phases = [];
  /** `updated`: opened by the swap of an update. */
  s.open = ({ root = s.root, updated = false } = {}) => {
    let close;
    const gone = new Promise((r) => { close = r; });
    const u = new AppUpdate({ root, version: '4.0', dataDir: s.data, wanted: () => false, busy, swap: (plan) => close(plan) });
    u.on('change', (now) => s.phases.push(now.phase));
    if (updated) process.env.KANDI_UPDATED = 'yes';
    try { u.begin(); } finally { delete process.env.KANDI_UPDATED; }
    return { u, gone, until: async (check) => { for (let i = 0; !check(u.is); i++) { if (i > 400) throw new Error(`timed out: ${JSON.stringify(u.is)}`); await sleep(50); } } };
  };
  s.next = () => fs.readdirSync(s.dir);
  return s;
}
const WORKS = `if (process.env.KANDI_UPDATED) fs.writeFileSync(process.env.KANDI_UPDATED, 'yes');`;

test('a tidy app gives a download in the old layout the same one, so it restarts once', TWO, async () => {
  const [flat, tidy] = layoutsOf();
  const s = await scene('stays tidy', { layouts: [tidy, flat], starter: true });
  s.roots = [flat, tidy].map((l) => path.join(s.folder, ...l.app, 'package.json'));
  const { plan } = await prepare({ ...s, file: await s.file });
  assert.equal(layoutOf(process.platform, JSON.parse(fs.readFileSync(plan, 'utf8')).fresh), tidy);
  assert.deepEqual(await swap(s, plan, WORKS), ['2.0.0 after an update']);
  assert.deepEqual(fs.readdirSync(s.folder).sort(), ['app', tidy.start[0]].sort());
  assert.equal(versionOf(s), '2.0.0');
  assert.deepEqual(strangers(s.folder, s.root), [], 'the next update can have it');
  assert.ok(tidyUpdate(s.state, s.folder));
  assert.deepEqual(fs.readdirSync(s.dir), [path.basename(s.folder)]);
});

test('at its first start the app moves its own files, without asking, and restarts once', TWO, async () => {
  const [, tidy] = layoutsOf();
  // It came with an update from 3.8, which has just finished.
  const s = justOpened('moves', { last: (x) => ({ work: path.join(x.dir, '.kandicut-update-before'), from: '3.8', version: '4.0', done: true }) });
  fs.mkdirSync(path.join(s.dir, '.kandicut-update-before', 'old'), { recursive: true });
  const { u, gone } = s.open({ updated: true });
  assert.equal(u.status().phase, 'tidying', 'from the first moment');
  assert.equal(u.status().last, null, 'that it was updated is said after the restart');
  assert.equal(u.start().phase, 'tidying', 'no update in the middle of it');
  const { plan, runtime } = await gone;
  assert.ok(fs.existsSync(runtime));
  assert.equal(appFolder(s.root), s.folder, 'so far nothing has changed');
  assert.deepEqual(await swap(s, plan, WORKS), ['4.0.0 after an update']);
  assert.deepEqual(fs.readdirSync(s.folder).sort(), ['addons', 'app', tidy.start[0]].sort());
  assert.equal(fs.readFileSync(path.join(s.folder, 'addons', 'mine', 'addon.mjs'), 'utf8'), 'mine');
  // The app that opens now.
  const after = s.open({ root: path.join(s.folder, ...tidy.app), updated: true });
  assert.equal(after.u.status().phase, '', 'once is enough');
  assert.deepEqual(after.u.status().last, { from: '3.8', version: '4.0', error: '' }, 'it says that the update worked');
  assert.ok(tidyUpdate(s.state, s.folder));
  assert.deepEqual(s.next(), ['KandiCUT'], 'nothing is left behind');
});

test('a new download does the same, and has nothing to say about an update', TWO, async () => {
  const s = justOpened('new here');
  const { gone } = s.open();
  await swap(s, (await gone).plan, WORKS);
  assert.equal(s.open({ root: path.join(s.folder, ...layoutsOf()[1].app), updated: true }).u.status().last, null);
});

test('the moved app doesn\'t start: the old folder comes back, and it isn\'t tried at every start', TWO, async () => {
  const s = justOpened('comes back', { last: (x) => ({ work: path.join(x.dir, '.kandicut-update-before'), from: '3.8', version: '4.0', done: true }) });
  const before = fs.readdirSync(s.folder).sort();
  const { gone } = s.open({ updated: true });
  assert.deepEqual(await swap(s, (await gone).plan, 'if (process.env.KANDI_UPDATED) process.exit(3);', {}, { opens: 2 }), ['4.0.0 after an update', '4.0.0']);
  assert.deepEqual(fs.readdirSync(s.folder).sort(), before);
  const again = s.open();
  assert.equal(again.u.status().phase, '');
  assert.deepEqual(again.u.status().last, { from: '3.8', version: '4.0', error: '' }, 'the update itself did work');
  assert.ok(tidyUpdate(s.state, s.folder));
  assert.equal(s.open().u.status().phase, '', 'nor at the start after that');
  assert.deepEqual(s.next(), ['KandiCUT']);
});

test('when it can\'t or shouldn\'t move, everything stays as it was', TWO, async () => {
  const quiet = console.error;
  console.error = () => {};
  try {
    const files = justOpened('own files', { extra: ['Day 1.mp4'] });
    assert.equal(files.open().u.status().phase, '', 'somebody\'s recording is in the folder');

    const kept = justOpened('kept');
    process.env.KANDI_KEEP_LAYOUT = '1';
    try { assert.equal(kept.open().u.status().phase, ''); } finally { delete process.env.KANDI_KEEP_LAYOUT; }

    // A capture started by itself in the meantime. It isn't interrupted, and the next start tries again.
    let busy = 'A capture is running (Day 1.ts).';
    const s = justOpened('busy then', { busy: () => busy });
    const first = s.open();
    await first.until((is) => !is.phase);
    assert.deepEqual([s.next(), fs.existsSync(s.state)], [['KandiCUT'], false]);
    assert.equal(s.phases.at(-1), '', 'the page hears that it\'s over');
    busy = '';
    assert.ok((await s.open().gone).plan, 'the next start');

    // It can't run here: noted, and not tried again with this version.
    const bad = justOpened('cannot run', { program: false });
    await bad.open().until((is) => !is.phase);
    assert.deepEqual(bad.next(), ['KandiCUT']);
    assert.equal(bad.open().u.status().phase, '');
    assert.ok(fs.existsSync(path.join(bad.folder, ...layoutOf().runs)));
  } finally { console.error = quiet; }
});

test('add-ons that can\'t be copied stop the update, and nothing is lost', async () => {
  const s = await scene('stuck');
  const { plan } = await prepare({ ...s, file: await s.file });
  const { fresh } = JSON.parse(fs.readFileSync(plan, 'utf8'));
  fs.mkdirSync(path.join(s.folder, ...L.addons, 'mine'), { recursive: true });
  fs.writeFileSync(path.join(fresh, ...L.addons), 'a file where the folder should go');
  assert.deepEqual(await swap(s, plan, ''), ['1.0.0'], 'the old version opens again');
  assert.match(lastUpdate(s.state).error, /add-ons couldn't be copied, so nothing was changed/);
  assert.ok(fs.existsSync(path.join(s.folder, ...L.addons, 'mine')));
});

test('the old version can\'t be deleted yet: the update still worked, and that\'s what it says', { skip: !WIN && 'only Windows keeps files of a running program' }, async () => {
  const s = await scene('held');
  const { plan } = await prepare({ ...s, file: await s.file });
  const held = path.join(s.root, 'held.exe'); // like an ffmpeg that's still running from the app's folder
  fs.copyFileSync(process.execPath, held);
  const holder = spawn(held, ['-e', 'setInterval(() => {}, 1000)'], { cwd: tmp, stdio: 'ignore' });
  const gone = new Promise((r) => holder.once('exit', r));
  try {
    assert.deepEqual(await swap(s, plan, `fs.writeFileSync(process.env.KANDI_UPDATED, 'yes');`), ['2.0.0 after an update']);
    assert.equal(versionOf(s), '2.0.0');
    assert.deepEqual([lastUpdate(s.state).done, lastUpdate(s.state).error], [true, undefined]);
    assert.equal(tidyUpdate(s.state, s.folder), false, 'still held: it tries again later');
    assert.ok(lastUpdate(s.state), 'and doesn\'t forget');
  } finally { holder.kill(); await gone; }
  for (let i = 0; i < 40 && !tidyUpdate(s.state, s.folder); i++) await sleep(100);
  assert.deepEqual(fs.readdirSync(s.dir), [path.basename(s.folder)], 'then it goes');
});

test('the version that runs now says whether an update worked, also after the updater of 3.7 and older', () => {
  const root = fakeApp(path.join(tmp, 'which one'), '3.7.1');
  const dataDir = path.join(tmp, 'which one data');
  fs.mkdirSync(dataDir);
  for (const [version, error, says] of [['3.7.1', 'EPERM, Permission denied', ''], ['3.8', "The new version didn't start here.", "The new version didn't start here."]]) {
    fs.writeFileSync(path.join(dataDir, 'app-update.json'), JSON.stringify({ work: path.join(tmp, 'which one', '..', '.kandicut-update-none'), from: '3.7', version, error }));
    const u = new AppUpdate({ root, version: '3.7.1', dataDir, wanted: () => false, busy: () => '', swap: () => {} });
    u.begin();
    assert.deepEqual(u.status().last, { from: '3.7', version, error: says });
  }
});

test('a new version that quits or hangs is replaced by the old one again', async () => {
  await Promise.all([['quits', 'process.exit(3)', {}], ['hangs', `if (v === '2.0.0') setInterval(() => {}, 1000)`, { wait: 10000 }]].map(async ([name, script, more]) => {
    const s = await scene(name);
    const { plan } = await prepare({ ...s, file: await s.file });
    assert.deepEqual(await swap(s, plan, script, more, { opens: 2 }), ['2.0.0 after an update', '1.0.0'], name);
    assert.equal(versionOf(s), '1.0.0');
    assert.match(lastUpdate(s.state).error, /didn't start here/);
    tidyUpdate(s.state, s.folder);
    assert.deepEqual(fs.readdirSync(s.dir), [path.basename(s.folder)]);
  }));
});

test('a new version that can\'t take its place, or a folder in use: the old one stays and opens again', async () => {
  const s = await scene('gone');
  const { plan } = await prepare({ ...s, file: await s.file });
  fs.rmSync(JSON.parse(fs.readFileSync(plan, 'utf8')).fresh, { recursive: true }); // like a virus scanner that took it
  assert.deepEqual(await swap(s, plan, '', { patience: 500 }), ['1.0.0']);
  assert.equal(versionOf(s), '1.0.0');
  assert.match(lastUpdate(s.state).error, /couldn't take its place/);
  if (!WIN) return; // elsewhere a folder in use can be moved
  const held = await scene('in use');
  const { plan: second } = await prepare({ ...held, file: await held.file });
  const holder = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { cwd: held.folder, stdio: 'ignore' });
  const gone = new Promise((r) => holder.once('exit', r));
  try {
    assert.deepEqual(await swap(held, second, '', { patience: 500 }), ['1.0.0']);
    assert.match(lastUpdate(held.state).error, /Another program uses KandiCUT's folder, so nothing was changed/);
  } finally { holder.kill(); await gone; }
});

test('closing the app installs an update without opening it, and opens it only if you do meanwhile', async () => {
  const tried = `if (process.env.KANDI_TRY) { if (!process.env.KANDI_HIDDEN) process.exit(4); fs.appendFileSync(${'LOG'}, 'only tried\\n'); }`;
  const works = `if (process.env.KANDI_UPDATED) fs.writeFileSync(process.env.KANDI_UPDATED, 'yes');`;
  const fails = 'if (process.env.KANDI_UPDATED) process.exit(3);';
  await Promise.all([
    ['closed', works, false, ['2.0.0 after an update', 'only tried'], '2.0.0'],
    ['closed, bad version', fails, false, ['2.0.0 after an update', 'only tried'], '1.0.0'],
    ['closed and opened', works, true, ['2.0.0 after an update'], '2.0.0'],
    ['closed and opened, bad version', fails, true, ['2.0.0 after an update', '1.0.0'], '1.0.0'],
    ['opened during the try', `if (process.env.KANDI_TRY) fs.writeFileSync(process.env.KANDI_UPDATED.replace(/started$/, 'open'), ''); ${works}`, false, ['2.0.0 after an update', 'only tried', '2.0.0'], '2.0.0'],
  ].map(async ([name, script, open, says, version]) => {
    const s = await scene(name);
    const { plan } = await prepare({ ...s, file: await s.file });
    if (open) fs.writeFileSync(path.join(path.dirname(plan), 'open'), '');
    const log = JSON.stringify(`${s.dir}.log`);
    assert.deepEqual(await swap(s, plan, tried.replace('LOG', () => log) + script, {}, { opens: says.length, env: { KANDI_ON_CLOSE: '1' } }), says, name);
    assert.equal(versionOf(s), version, name);
    const last = lastUpdate(s.state);
    assert.deepEqual([last.onClose, Boolean(last.done), Boolean(last.error)], [true, version === '2.0.0', version !== '2.0.0'], name);
    // The next start says how it went, however long after.
    const next = new AppUpdate({ root: s.root, version: version.slice(0, 3), dataDir: path.dirname(s.state), wanted: () => false, busy: () => '', swap: () => {} });
    next.state = s.state;
    process.env.KANDI_KEEP_LAYOUT = '1';
    try { next.begin(); } finally { delete process.env.KANDI_KEEP_LAYOUT; }
    assert.equal(next.status().last.version, '2.0', name);
    assert.equal(Boolean(next.status().last.error), version !== '2.0.0', name);
    assert.ok(tidyUpdate(s.state, s.folder));
    assert.deepEqual(fs.readdirSync(s.dir), [path.basename(s.folder)], name);
  }));
});

test('an update that was ready still is after the computer was turned off, unless something changed', async () => {
  const s = await scene('kept ready');
  const data = path.join(tmp, 'kept ready data');
  fs.mkdirSync(data);
  process.env.KANDI_KEEP_LAYOUT = '1';
  try {
    const held = [];
    const open = (version = '1.0') => { const u = new AppUpdate({ root: s.root, version, dataDir: data, wanted: () => false, busy: () => '', swap: () => {}, hold: (p) => held.push(p), find: async () => ({ version: '2.0', news: [], page: 'x', file: await s.file }) }); u.begin(); return u; };
    const first = open();
    first.start();
    for (let i = 0; first.status().phase !== 'ready'; i++) { if (i > 400 || first.status().error) throw new Error(JSON.stringify(first.status())); await sleep(50); }
    assert.equal(held.length, 1, 'the window knows it, for when it closes');
    const again = open().status();
    assert.deepEqual([again.phase, again.newest.version, again.last], ['ready', '2.0', null]);
    assert.deepEqual(held[1], held[0]);
    assert.equal(open('2.0').status().phase, '', 'updated by hand meanwhile');
    const state = path.join(data, 'app-update.json');
    const kept = fs.readFileSync(state, 'utf8');
    fs.writeFileSync(state, JSON.stringify({ ...JSON.parse(kept), helper: { pid: 1, at: 1 } }));
    assert.equal(open().status().phase, '', 'the computer went off in the middle of it');
    fs.writeFileSync(state, kept);
    fs.rmSync(JSON.parse(fs.readFileSync(held[0].plan, 'utf8')).fresh, { recursive: true, force: true });
    assert.equal(open().status().phase, '', 'it was deleted');
  } finally { delete process.env.KANDI_KEEP_LAYOUT; }
});

test('a home folder that isn\'t there doesn\'t keep the app from opening', async () => {
  const s = await scene('no home');
  const { plan } = await prepare({ ...s, file: await s.file });
  const none = path.join(tmp, 'no such folder');
  assert.deepEqual(await swap(s, plan, `fs.writeFileSync(process.env.KANDI_UPDATED, 'yes');`, {}, { env: { HOME: none, USERPROFILE: none } }), ['2.0.0 after an update']);
  assert.equal(versionOf(s), '2.0.0');
});

test('tidying up only ever deletes the update\'s own folder', () => {
  const dir = path.join(tmp, 'tidy');
  const state = path.join(tmp, 'tidy.json');
  for (const work of [path.join(dir, 'recordings'), path.join(tmp, 'elsewhere', '.kandicut-update-x')]) {
    fs.mkdirSync(work, { recursive: true });
    fs.writeFileSync(state, JSON.stringify({ work }));
    tidyUpdate(state, path.join(dir, 'KandiCUT'));
    assert.ok(fs.existsSync(work), work);
    assert.ok(!fs.existsSync(state));
  }
});

test('it never restarts while something runs, and a copy from Git says how to update it', async () => {
  const folder = path.join(tmp, 'busy');
  const root = fakeApp(folder, '1.0.0');
  let busy = 'A capture is running (Day 1.ts).';
  const swapped = [];
  const u = new AppUpdate({ root, version: '1.0', dataDir: tmp, wanted: () => true, busy: () => busy, swap: (p) => swapped.push(p), find: async () => ({ version: '1.0', news: [], page: '', file: null }) });
  assert.equal((await u.check()).newest, null, 'the same version is no update');
  assert.throws(() => u.restart(), /isn't ready/);
  Object.assign(u, { plan: { plan: 'x' } }).set({ phase: 'ready' });
  assert.equal(u.status().busy, busy);
  assert.throws(() => u.restart(), /A capture is running/);
  busy = '';
  fs.writeFileSync(path.join(folder, 'notes.txt'), 'mine');
  assert.throws(() => u.restart(), /notes\.txt/);
  fs.rmSync(path.join(folder, 'notes.txt'));
  assert.equal(u.restart().phase, 'restarting');
  assert.deepEqual(swapped, [{ plan: 'x' }]);
  const git = new AppUpdate({ root: ROOT, version: '1.0', dataDir: tmp, find: () => assert.fail('asked anyway') });
  git.begin();
  await assert.rejects(git.check(), /git pull/);
  assert.equal(git.start().phase, '');
});

test('the page: from the button in the bar to the restart', findChrome() ? {} : { skip: 'needs Chrome' }, async () => {
  const srv = await startServer({ config: { outputDir: tmp } });
  const page = await openBrowser({ width: 1500, height: 950 });
  try {
    assert.equal((await srv.api('POST', '/api/app/check', {})).status, 502);
    assert.equal((await srv.api('POST', '/api/app/restart', {})).status, 409);
    await page.goto(`${srv.url}/#settings`);
    await page.waitFor(`document.querySelector('#update-about').textContent`, { what: 'the page to load everything' });
    assert.ok(await page.evaluate(`document.querySelector('#update-panel').hidden && document.querySelector('#update-badge').hidden`), 'a copy from Git shows none of it');
    // The rest with a pretend server, so every step can be looked at.
    await page.evaluate(`(async () => {
      window.asked = [];
      window.waiting = 0; // questions that have no answer yet: until then a click does nothing, on purpose
      const real = window.fetch;
      window.sim = { mine: true, current: '3.4', newest: null, looked: false, phase: '', progress: 0, error: '', busy: '', last: null };
      const next = { version: '3.5', size: 3e8, news: [{ title: 'New', items: ['<img src=x onerror="window.hacked=1"> Something'] }], page: 'https://github.com/x', here: true };
      window.fetch = async (url, opts) => {
        // The page may load everything again: it has to hear the same from there.
        if (url === '/api/state') return new Response(JSON.stringify({ ...await (await real(url)).json(), app: { ...sim, last: null } }));
        if (!String(url).startsWith('/api/app')) return real(url, opts);
        asked.push(url);
        if (url.endsWith('check')) sim = { ...sim, looked: true, newest: next };
        if (url.endsWith('update')) sim = { ...sim, phase: 'getting', newest: next };
        return new Response(JSON.stringify(sim));
      };
      const pretend = window.fetch;
      window.fetch = async (...a) => { waiting++; try { return await pretend(...a); } finally { waiting--; } };
      const { appUpdate } = await import('/js/app-update.js');
      document.querySelector('#titlebar').hidden = false;
      for (const id of ['update-badge', 'update-now', 'update-on']) { const el = document.getElementById(id); el.replaceWith(el.cloneNode(true)); } // without the app's own
      window.u = appUpdate({ S: { config: { appUpdates: true } } });
      window.tell = (more) => u.take(sim = { ...sim, ...more });
      tell({});
    })()`);
    const title = () => page.evaluate(`document.querySelector('#dlg').open ? document.querySelector('#dlg-title').textContent : ''`);
    const toasts = () => page.evaluate(`document.querySelector('#toasts').textContent`);
    const asked = () => page.evaluate('asked.splice(0).map((u) => u.slice(9))');
    await page.click('[data-pane="updates"]');
    await page.click('#update-now');
    await page.waitFor(`document.querySelector('#dlg').open`);
    assert.equal(await title(), 'Update to KandiCUT 3.5?');
    assert.deepEqual(await asked(), ['check'], 'nothing is downloaded yet');
    assert.match(await page.evaluate(`document.querySelector('.news').textContent`), /<img src=x/, 'the notes are only text');
    await page.evaluate(`document.querySelector('#dlg').close('')`); // like Escape; the button skips this version
    await page.waitFor(`!document.querySelector('#dlg').open`);
    assert.equal(await page.evaluate(`document.querySelector('#update-badge').textContent`), 'Update to 3.5');

    const answered = async () => { await page.waitFor('!waiting', { what: 'the last answer' }); await sleep(50); };

    // With the window open, the restart comes by itself.
    const begin = async () => {
      await answered();
      await page.click('#update-badge');
      await page.waitFor(`document.querySelector('#dlg').open`);
      await page.click('#dlg-ok');
      await page.waitFor(`document.querySelector('#app-progress')`);
    };
    await begin();
    await page.evaluate('tell({ progress: 42 })');
    assert.equal(await page.evaluate(`document.querySelector('#app-progress').style.width`), '42%');
    assert.deepEqual(await asked(), ['update']);
    await page.evaluate(`tell({ phase: 'ready', progress: 100 })`);
    await page.waitFor(`!document.querySelector('#dlg').open`);
    assert.deepEqual(await asked(), ['restart'], 'and it isn\'t canceled');

    // Hidden, it waits for you. While something runs it says so.
    await page.evaluate(`tell({ phase: '' })`);
    await begin();
    // Even when it's ready in the same moment.
    await page.evaluate(`document.querySelector('#dlg').close('ok'), tell({ phase: 'ready', busy: 'A capture is running (Day 1.ts).' })`);
    assert.deepEqual(await asked(), ['update']);
    assert.match(await toasts(), /3\.5 is ready/);
    await answered();
    await page.click('#update-badge');
    await page.waitFor(`document.querySelector('#dlg').open`);
    assert.equal(await title(), 'The Update Is Waiting');
    await page.click('#dlg-ok');
    await page.evaluate(`tell({ busy: '' })`);
    await answered();
    await page.click('#update-badge');
    await page.waitFor(`document.querySelector('#dlg-title').textContent === 'Restart Now?'`);
    await page.click('#dlg-ok');
    await page.waitFor(`asked.some((u) => u.endsWith('restart'))`);

    // The last version for this kind of computer: nothing to press, and no button in the bar.
    await answered();
    const parts = () => page.evaluate(`JSON.stringify(['#update-badge', '#update-now', '#update-on'].map((s) => document.querySelector(s).getClientRects().length))`).then(JSON.parse);
    await page.evaluate(`document.querySelector('#view-settings').hidden && document.querySelector('#gear').click(), document.querySelector('[data-pane="updates"]').click()`);
    assert.equal(await page.evaluate(`document.querySelector('#update-now').getClientRects().length`), 1);
    await page.evaluate(`tell({ ended: true, newest: null, phase: '' })`);
    assert.deepEqual(await parts(), [0, 0, 0]);
    assert.match(await page.evaluate(`document.querySelector('#update-about').textContent`), /the last version for this kind of computer/);
    await page.evaluate(`tell({ ended: false })`);

    // The app moves its own files: a window without a way around it, until the restart, or until it's off.
    const shows = () => page.evaluate(`JSON.stringify([document.querySelector('#dlg').open && document.querySelector('#dlg-title').textContent, ...['ok', 'cancel', 'other'].map((b) => document.querySelector('#dlg-' + b).getClientRects().length)])`).then(JSON.parse);
    await answered();
    await page.evaluate(`tell({ phase: '' }), document.querySelector('#toasts').replaceChildren(), tell({ phase: 'tidying', progress: 0, newest: null })`);
    assert.deepEqual(await shows(), ["Putting KandiCUT's Files in Order", 0, 0, 0]);
    await page.key('Escape');
    await page.key('Escape');
    await page.evaluate('tell({ progress: 42 })');
    assert.deepEqual(await shows(), ["Putting KandiCUT's Files in Order", 0, 0, 0], 'Escape changes nothing, and there is one window');
    assert.equal(await page.evaluate(`document.querySelector('#tidy-progress').style.width`), '42%');
    assert.ok(await page.evaluate(`document.querySelector('#update-badge').hidden`));
    await page.evaluate(`tell({ phase: 'restarting' })`);
    assert.ok((await shows())[0], 'it stays until the app closes');
    await page.evaluate(`tell({ phase: '', progress: 0 })`);
    await page.waitFor(`!document.querySelector('#dlg').open`);
    assert.equal(await toasts(), '', 'nothing to say if it stays as it was');
    await page.evaluate(`tell({ newest: { version: '3.5', size: 3e8, news: [], page: 'https://github.com/x', here: true } })`);

    // Canceled, failed, and the messages after a restart.
    await page.evaluate(`asked.length = 0, tell({ phase: '' })`);
    await begin();
    await page.click('#dlg-cancel');
    await page.waitFor(`asked.some((u) => u.endsWith('cancel'))`);
    await page.evaluate(`tell({ phase: '', error: 'No room.' })`);
    assert.match(await toasts(), /No room\./);
    await page.evaluate(`tell({ error: '', last: { from: '3.3', version: '3.4', error: '' } })`);
    assert.match(await toasts(), /KandiCUT is now version 3\.4/);
    assert.equal(await page.evaluate('window.hacked'), undefined);
    await page.evaluate(`tell({ mine: false })`);
    assert.deepEqual(page.errors, []);
  } finally { await page.close(); await srv.stop(); }
});

test('somebody who skipped versions reads about all of them', async () => {
  const r = (v, more = {}) => ({ tag_name: `v${v}`, body: `## New\n\n- In ${v}\n\n## Downloads\n\n- no`, ...more });
  const older = [r('3.10'), r('3.9'), r('3.8.1'), r('3.8'), r('3.9.1', { draft: true }), r('3.9.2', { prerelease: true }), r('4.0'), { tag_name: 'nightly' }];
  const { sites } = await github('3.10', null, (x) => x, older);
  const titles = async (current, at = sites) => (await newestApp({ sites: at, current })).news.map((p) => [p.title, ...p.items].join(': '));
  assert.deepEqual(await titles('3.8'), ['3.10: New', '3.9 · New: In 3.9', '3.8.1 · New: In 3.8.1']);
  assert.deepEqual(await titles('3.9'), [': New'], 'the only new one');
  assert.deepEqual(await titles('3.10'), [': New'], 'nothing newer');
  assert.deepEqual(await titles('3.8', (await github('3.10', null)).sites), [': New'], 'the others could not be read');
  assert.deepEqual(await titles('3.8', (await github('3.10', null, (x) => x, { message: 'odd' })).sites), [': New'], 'an odd answer');
});
