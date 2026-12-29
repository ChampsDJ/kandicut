// Updates an unpacked app for real: a pretend GitHub on this computer has a "new" version, made from the app itself,
// and the update is clicked through in the app's window. First one that can't start, which has to bring the old one
// back, then one that works. Used by scripts/try-release.mjs on every system.

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileFor } from '../../server/app-update.js';
import { layoutOf, layoutsOf } from '../../server/layout.js';
import { changeLayout } from '../../server/change-layout.js';
import { attach } from './browser.js';
import { ROOT, sleep } from './harness.js';

/** { folder: the unpacked app, dir: a throwaway folder, env: for the app, port, tar } */
export async function tryUpdate({ folder, dir, env, port, tar, say = () => {} }) {
  let l = layoutOf(process.platform, folder); // a download can have either
  const data = path.join(dir, 'settings');
  const recordings = path.join(dir, 'my recordings');
  for (const d of [data, recordings, env.HOME]) fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(data, 'config.json'), JSON.stringify({ outputDir: recordings, foldersConfirmed: true, appUpdates: false, presets: [] }));

  // Somebody's add-on in the app's folder. It isn't in the new versions, and has to be there after each update.
  const addon = path.join(folder, ...l.addons, 'roof');
  assert.deepEqual(fs.readdirSync(path.dirname(addon)), ['README.txt'], 'a download has no add-ons');
  fs.cpSync(path.join(ROOT, 'test', 'fixtures', 'addon'), addon, { recursive: true });
  const hasAddon = async () => { const { config, addons } = await state(); assert.deepEqual([addons.map((a) => a.id + (a.error || '')), config.presets.map((p) => p.name)], [['roof'], ['Any Show', 'Rooftop Radio']]); };

  function archive(version, from) {
    const out = path.join(dir, fileFor(version));
    execFileSync(tar, [...(process.platform === 'win32' ? ['-a', '--options', 'zip:compression=store'] : []), '--exclude', '*/addons/roof', '-cf', out, '-C', path.dirname(from), path.basename(from)], { maxBuffer: 16 << 20 });
    return { version, out, size: fs.statSync(out).size, sha256: crypto.createHash('sha256').update(fs.readFileSync(out)).digest('hex') };
  }

  // A copy of the app with another version, packed without compressing: that's quicker.
  function pack(version, change = () => {}) {
    const files = ['package.json', 'desktop/main.mjs'].map((f) => path.join(folder, ...l.app, f));
    const before = files.map((f) => fs.readFileSync(f));
    try {
      fs.writeFileSync(files[0], JSON.stringify({ ...JSON.parse(before[0]), version: `${version}.0` }));
      change(files[1]);
      return archive(version, folder);
    } finally { files.forEach((f, i) => fs.writeFileSync(f, before[i])); }
  }

  /** The same in the other layout (server/layout.js). */
  async function packOther(version, to) {
    const made = path.join(dir, 'other', path.basename(folder));
    await changeLayout(folder, made, { tidy: to === layoutsOf()[1] });
    fs.rmSync(path.join(made, ...to.addons, 'roof'), { recursive: true, force: true });
    const pkg = path.join(made, ...to.app, 'package.json');
    fs.writeFileSync(pkg, JSON.stringify({ ...JSON.parse(fs.readFileSync(pkg, 'utf8')), version: `${version}.0` }));
    const out = archive(version, made);
    fs.rmSync(path.join(dir, 'other'), { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    return out;
  }

  let release;
  let hidden = Promise.resolve(); // the download waits for this
  const web = http.createServer((req, res) => {
    if (req.url === '/repos/ChampsDJ/kandicut/releases/latest') return res.end(JSON.stringify({ tag_name: `v${release.version}`, body: '## New\n\n- **Something** to try\n\n## Downloads\n\n- not this', assets: [{ name: fileFor(release.version), size: release.size, digest: `sha256:${release.sha256}` }] }));
    if (req.url === `/ChampsDJ/kandicut/releases/download/v${release.version}/${fileFor(release.version)}`) return void hidden.then(() => fs.createReadStream(release.out).pipe(res));
    res.writeHead(404).end();
  });
  await new Promise((r) => web.listen(0, '127.0.0.1', r));

  const state = () => fetch(`http://127.0.0.1:${port}/api/state`, { signal: AbortSignal.timeout(3000) }).then((r) => r.json()).catch(() => null);
  async function until(check, what, seconds = 120) {
    for (const end = Date.now() + seconds * 1000; ;) {
      const v = await check();
      if (v) return v;
      if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
      await sleep(250);
    }
  }
  // Each start picks a debugging port of its own and writes it down: on Windows the next one can't have the last one's.
  const debugFile = path.join(data, 'window', 'DevToolsActivePort');
  const open = async () => { try { return await attach(fs.readFileSync(debugFile, 'utf8').split('\n')[0]); } catch { return null; } };
  /** The app's window, once it's open and connected. */
  const show = async () => {
    const page = await until(open, 'the window');
    await page.waitFor(`document.querySelector('#conn').textContent === 'Connected' && !document.querySelector('#update-panel').hidden`, { what: 'the page', timeout: 30000 });
    return page;
  };
  const about = (page) => page.evaluate(`document.querySelector('#toasts').textContent`);
  const leftovers = () => fs.readdirSync(path.dirname(folder)).filter((f) => f.startsWith('.kandicut-update-'));

  const starts = path.join(folder, ...l.start);
  const { KANDI_KEEP_LAYOUT, ...free } = env; // this one may move its files
  const [flat, tidy] = layoutsOf(); // macOS has only one
  // Start as a folder from 3.9 or older, which the app has to put in order.
  if (l === tidy) {
    const before = path.join(dir, 'before', path.basename(folder));
    await changeLayout(folder, before, { tidy: false });
    fs.rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    fs.renameSync(before, folder);
    l = flat;
  }
  const app = spawn(starts, [], { env: { ...free, PORT: String(port), KANDI_HIDDEN: '1', KANDI_DEBUG_PORT: '0', KANDI_DATA_DIR: data, KANDI_UPDATE_SITE: `http://127.0.0.1:${web.address().port}` }, stdio: 'ignore' });
  const gone = new Promise((r) => app.once('exit', r));
  let page;
  try {
    const { version: old } = await until(state, 'the app');
    await hasAddon();
    const tidied = async (what) => {
      await until(async () => layoutOf(process.platform, folder) === tidy && (await state())?.app.phase === '', what, 300);
      assert.deepEqual(fs.readdirSync(folder).sort(), ['addons', 'app', tidy.start[0]].sort(), 'a tidy folder');
      l = tidy;
      await hasAddon();
      await until(() => !leftovers().length, 'what the move left to go');
    };
    if (tidy && l === flat) {
      await tidied('the app to move its files at its first start');
      say('moved its own files into app/ at the first start');
    }
    release = pack('98.0', (main) => fs.writeFileSync(main, 'process.exit(3);\n')); // starts as a program, but never opens
    page = await show();
    const update = async ({ onClose = false } = {}) => {
      // A click takes about 3 seconds in a window nobody sees, and the download can be done by then: it would restart before Hide is pressed.
      let go;
      if (onClose) hidden = new Promise((r) => { go = r; });
      await page.click('#gear');
      await page.click('[data-pane="updates"]');
      await page.click('#update-now');
      await page.waitFor(`document.querySelector('#dlg').open && document.querySelector('#dlg-title').textContent === 'Update to KandiCUT ${release.version}?'`, { what: 'the question' });
      const text = await page.evaluate(`document.querySelector('#dlg-body').textContent`);
      assert.ok(text.includes('Something to try') && !text.includes('not this'), text);
      await page.click('#dlg-ok');
      if (onClose) {
        await page.waitFor(`document.querySelector('#dlg').open && document.querySelector('#dlg-ok').textContent === 'Hide'`, { what: 'the progress' });
        await page.click('#dlg-ok');
        await page.waitFor(`!document.querySelector('#dlg').open`, { what: 'the progress to be hidden' });
        go();
        await until(async () => (await state())?.app.phase === 'ready', 'the update to be ready', 300);
        await page.evaluate(`document.title = 'close the window'`);
      }
      await page.close();
      fs.rmSync(debugFile);
      page = null;
    };
    await update();
    await Promise.race([gone, sleep(180000).then(() => { throw new Error('the app didn\'t close for the update'); })]);
    await until(async () => (await state())?.version === old, 'the old version to come back');
    await hasAddon();
    page = await show();
    assert.match(await about(page), /The update to 98\.0 didn't work, so you still have/);
    await until(() => !leftovers().length, 'the leftovers of the failed update to go');
    say('an update that can\'t start brings the old version back');

    release = pack('99.0');
    await update();
    await until(async () => (await state())?.version === '99.0', 'the new version', 180);
    page = await show();
    assert.match(await about(page), /KandiCUT is now version 99\.0/);
    assert.equal((await state()).config.outputDir, recordings, 'the settings are still there');
    assert.ok(fs.existsSync(starts), 'the app is where it was');
    await hasAddon();
    await until(() => !leftovers().length, 'the old version to go');
    say('updated itself, restarted, and kept the settings and an add-on');

    // A download in the old layout, like the ones up to 3.9: a tidy app makes it tidy before it restarts.
    if (tidy) {
      release = await packOther('100.0', flat);
      await update();
      await until(async () => (await state())?.version === '100.0', 'the version in the old layout', 180);
      assert.equal(layoutOf(process.platform, folder), tidy, 'tidy from its first start');
      await tidied('the version before it to go');
      page = await show();
      assert.match(await about(page), /KandiCUT is now version 100\.0/);
      assert.equal((await state()).config.outputDir, recordings);
      say('updated to a download in the old layout, and stayed tidy with one restart');
    }

    // Closing the app installs it too. It isn't open afterward, and the next start is the new version.
    const note = () => { try { return JSON.parse(fs.readFileSync(path.join(data, 'app-update.json'), 'utf8')); } catch { return {}; } };
    const start = () => spawn(starts, [], { env: { ...env, PORT: String(port), KANDI_HIDDEN: '1', KANDI_DEBUG_PORT: '0', KANDI_DATA_DIR: data, KANDI_UPDATE_SITE: `http://127.0.0.1:${web.address().port}` }, stdio: 'ignore' });
    const later = async (version) => {
      await page?.close();
      page = null;
      release = pack(version);
      page = await show();
      await update({ onClose: true });
    };
    await later('101.0');
    await until(() => note().done || note().error, 'the update after closing', 180);
    assert.deepEqual([note().error, note().onClose], [undefined, true]);
    await sleep(3000);
    assert.equal(await state(), null, 'it stays closed');
    fs.rmSync(debugFile, { force: true });
    start();
    await until(async () => (await state())?.version === '101.0', 'the version that was installed on closing');
    page = await show();
    assert.match(await about(page), /KandiCUT is now version 101\.0/);
    await hasAddon();
    await until(() => !leftovers().length, 'the old version to go');
    say('closing it installed an update, and the next start was the new version');
    // Opened again before that's done: it opens when it is.
    await later('102.0');
    await until(() => note().helper, 'the update to begin');
    start();
    await until(async () => (await state())?.version === '102.0' && !leftovers().some((f) => !fs.existsSync(path.join(path.dirname(folder), f, 'open'))), 'the new version to open by itself', 180);
    await until(() => note().done || !note().work, 'the update to finish');
    page = await show();
    await until(() => !leftovers().length, 'the old version to go');
    assert.equal((await state()).version, '102.0');
    say('opened again in the middle of that, it came up as the new version');

    // The Add-Ons panel, hidden for now: off, and the app restarts by itself.
    await page.click('#gear');
    await page.evaluate("document.querySelector('#addons-panel').hidden = false");
    await page.click(`[data-pane="${await page.evaluate("document.querySelector('#addons-panel').closest('[data-pane-of]').dataset.paneOf")}"]`);
    await page.click('[data-addon-on="roof"]');
    await page.waitFor("/Off after a restart/.test(document.querySelector('#addon-list').textContent)", { what: 'the add-on to be turned off' });
    fs.rmSync(debugFile);
    await page.click('#addon-restart-now');
    await page.close();
    page = null;
    await until(async () => { const s = await state(); return s && !s.addons.length && s.addonFiles.list[0]?.on === false && !s.addonFiles.restart; }, 'the app to restart without the add-on');
    page = await show();
    say('turned an add-on off and restarted');
  } catch (err) {
    say(`failed: ${err.message}`); // now, in case closing the app doesn't work either
    const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return 'none'; } };
    throw new Error(`${err.message}\nthe update says: ${read(path.join(data, 'app-update.json'))}\nwhy it kept the old layout: ${read(path.join(data, 'layout.json'))}\nthe app says: ${JSON.stringify((await state())?.app ?? 'nothing')}\nnext to the app: ${fs.readdirSync(path.dirname(folder)).join(', ')}`);
  } finally {
    // Whichever version is open now: close it the way a user does.
    page ||= await open();
    await page?.evaluate(`document.title = 'close the window'`).catch(() => {});
    await page?.close();
    await until(async () => !await state(), 'the app to close', 30).catch((err) => say(err.message));
    web.closeAllConnections();
    web.close();
  }
}
