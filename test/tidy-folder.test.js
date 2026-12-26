// Moving KandiCUT's files into app/ (server/change-layout.js): nothing gets lost, doubled or changed, add-ons stay
// where they are, and there's a way back. For Windows and Linux on every system. The swap between the two layouts is in
// app-update.test.js, and the real app does it in scripts/try-release.mjs.

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { changeLayout, placeIn } from '../server/change-layout.js';
import { addonsFolder, appFolder, layoutOf, layoutsOf, listAll, strangers } from '../server/layout.js';
import { fileList, isProgram } from '../scripts/package.mjs';
import { ROOT, tempDir } from './helpers/harness.js';

const tmp = tempDir('tidy ünï');
after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
const BOTH = ['win32', 'linux'];

const FILES = {
  win32: ['KandiCUT.exe', 'KandiCUT-app.exe', 'ffmpeg.dll', 'icudtl.dat', 'version', 'locales/en-US.pak', 'LICENSE.electron.txt'],
  linux: ['kandicut', 'kandicut-app', 'chrome-sandbox', 'libffmpeg.so', 'icudtl.dat', 'locales/en-US.pak', 'LICENSE.electron.txt'],
};
// Names that look like the layouts' own, which must not confuse it.
const OURS = ['package.json', 'files.txt', 'server/index.js', 'addons/README.txt', 'app/inside.js', 'tools/ffmpeg/ffmpeg', 'tools/x/resources/app/y.py'];

/** A downloaded app with small files in it, and somebody's add-on. */
function download(name, platform) {
  const folder = path.join(tmp, `${name} ${platform}`);
  const put = (f, text) => { fs.mkdirSync(path.dirname(path.join(folder, f)), { recursive: true }); fs.writeFileSync(path.join(folder, f), text, { mode: isProgram(f) ? 0o755 : 0o644 }); };
  const own = [...FILES[platform], ...OURS.map((f) => `resources/app/${f}`), 'addons/README.txt'];
  for (const f of own) put(f, `this is ${f}`);
  put('resources/app/package.json', '{"version":"3.8.1"}');
  put('resources/app/files.txt', fileList(own));
  for (const f of ['mine/addon.mjs', 'mine/public/page.js', 'mine/app/resources/app/odd.txt', 'mine/.git/HEAD']) put(`addons/${f}`, `add-on ${f}`);
  return folder;
}
const contents = (folder) => Object.fromEntries(listAll(folder).sort().map((f) => [f, fs.readFileSync(path.join(folder, f), 'utf8')]));

test('every file goes to one new place, unchanged, and the app and its add-ons are found there', async () => {
  for (const platform of BOTH) {
    const from = download('from', platform);
    const before = contents(from);
    const to = path.join(tmp, `to ${platform}`);
    const l = await changeLayout(from, to, { platform });
    assert.deepEqual(contents(from), before, 'the original is only read');
    assert.deepEqual(fs.readdirSync(to).sort(), ['addons', 'app', l.start[0]].sort(), 'a tidy folder');
    const now = contents(to);
    assert.equal(Object.keys(now).length, Object.keys(before).length);
    for (const [f, text] of Object.entries(before)) if (f !== 'resources/app/files.txt') assert.equal(now[placeIn(f, { tidy: true, platform })], text, f);
    for (const f of Object.keys(before).filter((n) => n.startsWith('addons/'))) assert.equal(now[f], before[f], `${f} stays where it is`);

    const root = path.join(to, ...l.app);
    assert.equal(l, layoutsOf(platform)[1]);
    assert.equal(appFolder(root, platform), to);
    assert.equal(addonsFolder(root, platform), path.join(to, 'addons'));
    assert.deepEqual(strangers(to, root, platform), [], 'an update isn\'t stopped by its own files');
    for (const f of now['app/resources/app/files.txt'].trim().split('\n')) assert.ok(f in now, `${f} is in the list, so it's there`);
    fs.writeFileSync(path.join(to, 'Day 1.mp4'), 'the only copy');
    fs.writeFileSync(path.join(to, 'app', 'Day 2.mp4'), 'the only copy');
    assert.deepEqual(strangers(to, root, platform).sort(), ['Day 1.mp4', 'app/Day 2.mp4'], 'somebody\'s own files do stop it');
  }
});

test('a tool that starts in the middle: Python\'s cache may change, come and go', async () => {
  for (const platform of BOTH) {
    const from = download('busy', platform);
    const cache = path.join(from, 'resources', 'app', 'tools', 'python', '__pycache__');
    fs.mkdirSync(cache, { recursive: true });
    for (const n of ['a', 'b', 'c']) fs.writeFileSync(path.join(cache, `${n}.cpython-313.pyc`), n);
    const list = path.join(from, 'resources', 'app', 'files.txt');
    fs.appendFileSync(list, 'resources/app/tools/python/__pycache__/a.cpython-313.pyc\n'); // some come with the download
    let calls = 0;
    const to = path.join(tmp, `busy to ${platform}`);
    await changeLayout(from, to, { platform, onProgress: () => {
      if (calls++) return;
      fs.rmSync(path.join(cache, 'a.cpython-313.pyc'));
      fs.writeFileSync(path.join(cache, 'b.cpython-313.pyc'), 'another one');
      fs.writeFileSync(path.join(cache, 'd.cpython-313.pyc'), 'new');
    } });
    assert.ok(calls > 1);
    assert.deepEqual(strangers(to, path.join(to, 'app', 'resources', 'app'), platform), []);
    assert.deepEqual(contents(to)['app/resources/app/package.json'], contents(from)['resources/app/package.json']);
  }
});

test('and back again: exactly what it was', async () => {
  for (const platform of BOTH) {
    const from = download('there', platform);
    const [tidy, back] = ['tidy', 'back'].map((n) => path.join(tmp, `${n} ${platform}`));
    await changeLayout(from, tidy, { platform });
    assert.equal(await changeLayout(tidy, back, { tidy: false, platform }), layoutOf(platform));
    assert.deepEqual(contents(back), contents(from));
  }
});

test('programs can still be started after the move', { skip: process.platform === 'win32' && 'Windows has no such permission' }, async () => {
  const from = download('runs', 'linux');
  const to = path.join(tmp, 'runs tidy');
  await changeLayout(from, to, { platform: 'linux' });
  for (const f of listAll(from)) assert.equal(fs.statSync(path.join(to, placeIn(f, { tidy: true, platform: 'linux' }))).mode, fs.statSync(path.join(from, f)).mode, f);
});

test('the downloads mark the same programs in both layouts', () => {
  for (const f of ['kandicut', 'kandicut-app', 'chrome-sandbox', 'chrome_crashpad_handler', 'resources/app/tools/ffmpeg/ffmpeg', 'resources/app/tools/yt-dlp/yt-dlp', 'resources/app/tools/python/bin/python3.13', 'resources/app/tools/streamlink/bin/streamlink']) {
    assert.ok(isProgram(f) && isProgram(placeIn(f, { tidy: true, platform: 'linux' })), f);
  }
  for (const f of ['app/icudtl.dat', 'app/resources/app/server/index.js', 'app/app/kandicut-app']) assert.ok(!isProgram(f), f);
});

test('anything that isn\'t right is refused, and nothing is left behind or changed', async () => {
  for (const platform of BOTH) {
    const from = download('refused', platform);
    const before = contents(from);
    const to = path.join(tmp, `refused to ${platform}`);
    const refuses = (why, a = from, b = to, more = {}) => assert.rejects(changeLayout(a, b, { platform, ...more }), why);
    await refuses(/that layout already/, from, to, { tidy: false });
    await refuses(/inside the old one/, from, path.join(from, 'new'));
    await refuses(/isn't a downloaded KandiCUT/, tmp);
    await refuses(/isn't a downloaded KandiCUT/, ROOT);
    fs.mkdirSync(to);
    fs.writeFileSync(path.join(to, 'mine.txt'), 'mine');
    await refuses(/is there already/);
    assert.deepEqual(contents(to), { 'mine.txt': 'mine' }, 'whatever is there stays');
    fs.rmSync(to, { recursive: true });
    fs.writeFileSync(path.join(from, 'Day 1.mp4'), 'the only copy');
    await refuses(/didn't come with KandiCUT, like Day 1\.mp4/);
    fs.rmSync(path.join(from, 'Day 1.mp4'));
    assert.deepEqual(contents(from), before);
    assert.ok(!fs.existsSync(to));
  }
  await assert.rejects(changeLayout(tmp, path.join(tmp, 'mac'), { platform: 'darwin' }), /only one layout/);
});

test('from the command line it says what it did, or why not', { skip: layoutsOf().length < 2 && 'this system has one layout' }, () => {
  const from = download('command', process.platform);
  const run = (...args) => spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'tidy-folder.mjs'), ...args], { encoding: 'utf8' });
  const good = run(from, path.join(tmp, 'command tidy'));
  assert.equal(good.status, 0, good.stderr);
  assert.match(good.stdout, /addons, app/);
  assert.equal(run(path.join(tmp, 'command tidy'), path.join(tmp, 'command flat'), 'flat').status, 0);
  const bad = run(from, from);
  assert.deepEqual([bad.status, /is there already/.test(bad.stderr)], [1, true]);
  assert.equal(run().status, 1);
});
