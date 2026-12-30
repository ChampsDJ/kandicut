// More of the page in headless Chrome: the playhead and the timeline, menus on a right-click, what isn't saved in Settings,
// and the screen that's open at the start. Its own server and folders, so it can run next to browser.test.js.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { startServer, makeClip, FFMPEG, FFPROBE, tempDir, sleep, realConfigStamp } from './helpers/harness.js';
import { findChrome, openBrowser } from './helpers/browser.js';

const ready = FFMPEG && FFPROBE && findChrome() ? {} : { skip: 'needs Chrome (or Edge/Chromium) and ffmpeg' };
const tmp = tempDir('screens-test');
const REC = path.join(tmp, 'rec');
const FAKE_STREAMLINK = path.join(import.meta.dirname, 'fixtures', 'fake-streamlink.mjs');
const REAL_CONFIG_BEFORE = realConfigStamp();
let srv;
let page;

before(async () => {
  if (ready.skip) return;
  fs.mkdirSync(REC, { recursive: true });
  makeClip(path.join(REC, 'Neon-99.mp4'), { seconds: 10, pix: 'yuv420p' });
  srv = await startServer({ config: { outputDir: REC, setsDir: path.join(tmp, 'sets') } });
  page = await openBrowser();
});

after(async () => {
  await page?.close();
  await srv?.stop();
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

const value = (sel) => page.evaluate(`document.querySelector(${JSON.stringify(sel)}).value`);
const visible = (sel) => page.evaluate(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); return Boolean(el && !el.closest('[hidden]') && el.getClientRects().length); })()`);
const near = (a, b, tol) => Math.abs(a - b) <= tol;

test('the playhead: past the edge the timeline comes along, it holds on to the cuts, and Play follows the video', ready, async () => {
  const one = await openBrowser();
  makeClip(path.join(tmp, 'minute.mp4'), { seconds: 60, pix: 'yuv420p', size: '160x90' });
  execFileSync(FFMPEG, ['-v', 'error', '-stream_loop', '24', '-i', path.join(tmp, 'minute.mp4'), '-c', 'copy', '-t', '1500', path.join(REC, 'Long.mp4')]);
  await srv.api('PUT', '/api/project', { source: 'Long.mp4', event: 'Long', segments: [{ name: 'A', start: 100, end: 300, filename: 'a.mp4' }] });
  try {
    await one.goto(`${srv.url}/#cut`);
    await one.chooseVideo('Long.mp4');
    await one.waitFor(`document.querySelectorAll('#sets .set').length === 1 && document.querySelector('#duration').textContent.includes('25:00') && document.querySelector('#loud-status').dataset.state === 'done'`, { what: 'the video', timeout: 60000 });
    const now = () => one.evaluate(`document.querySelector('#video').currentTime`);
    await one.evaluate(`{ const z = document.querySelector('#zoom'); z.value = 60; z.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('#video').currentTime = 0; }`);
    await sleep(600);
    const tl = JSON.parse(await one.evaluate(`JSON.stringify(document.querySelector('#tl-detail').getBoundingClientRect())`));
    // Held at the right edge: it goes on by itself, much further than what was in view.
    const hold = (x) => one.evaluate(`(async () => {
      const c = document.querySelector('#tl-detail');
      const at = (type, x) => c.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, button: 0, buttons: 1, clientX: x, clientY: ${tl.top + 60} }));
      c.setPointerCapture = () => {};
      at('pointerdown', ${tl.left + tl.width / 2});
      at('pointermove', ${x});
      const v = document.querySelector('#video');
      const first = v.currentTime;
      await new Promise((r) => setTimeout(r, 1500));
      at('pointerup', ${x});
      return JSON.stringify([first, v.currentTime]);
    })()`).then(JSON.parse);
    const far = tl.right + 40;
    const [from, to] = await hold(far);
    assert.ok(to > from + 20, `${from} → ${to}`);
    const [back, start] = await hold(tl.left - 40);
    assert.ok(start < back - 20 && start >= 0, `${back} → ${start}`);
    // Dragged close to a cut it's exactly there, and a little further away it isn't.
    await one.evaluate(`{ const z = document.querySelector('#zoom'); z.value = 0; z.dispatchEvent(new Event('input', { bubbles: true })); }`);
    await sleep(400);
    const x = (t) => tl.left + (t / 1500) * tl.width;
    const y = tl.top + 60;
    await one.drag({ x: x(600), y }, { x: x(300) + 4, y });
    assert.ok(near(await now(), 300, 0.06), `on the cut: ${await now()}`);
    await one.drag({ x: x(600), y }, { x: x(300) + 25, y });
    assert.ok(await now() > 305, `next to it: ${await now()}`);
    // The button never shows Pause while nothing plays.
    const label = () => one.evaluate(`document.querySelector('#play').getAttribute('aria-label')`);
    assert.equal(await label(), 'Play');
    await one.click('#play');
    await one.waitFor(`document.querySelector('#play').getAttribute('aria-label') === 'Pause' && !document.querySelector('#video').paused`, { what: 'it to play' });
    await one.click('#cut-close');
    assert.equal(await label(), 'Play', 'closed while it played');
    await one.chooseVideo('Long.mp4');
    await one.waitFor(`document.querySelector('#video').readyState >= 2`);
    assert.deepEqual([await label(), await one.evaluate(`document.querySelector('#video').paused`)], ['Play', true]);
    assert.deepEqual(one.errors, []);
  } finally { await one.close(); fs.rmSync(path.join(REC, 'Long.mp4'), { force: true, maxRetries: 20, retryDelay: 200 }); }
});

test('a right-click on a recording says what you can do with it, also where Cut Sets shows the last ones', ready, async () => {
  fs.writeFileSync(path.join(REC, 'Raw.ts'), 'x');
  try {
    await page.goto(`${srv.url}/?menus#cut`);
    const menu = () => page.evaluate(`[...document.querySelectorAll('#pop-menu:not([hidden]) button')].map((b) => b.textContent).join()`);
    await page.waitFor(`document.querySelector('#cut-recent button')`, { what: 'the last recordings' });
    await page.rightClick('#cut-recent li:last-child button');
    assert.equal(await menu(), 'Cut Sets,Show in Folder,Delete');
    await page.key('Escape');
    assert.equal(await menu(), '');
    await page.click('nav [data-view="files"]');
    await page.rightClick('[data-file="Raw.ts"] .who');
    assert.equal(await menu(), 'Convert to .mp4,Show in Folder,Delete');
    await page.key('Escape');
    await page.click('[data-file="Neon-99.mp4"] [data-more]');
    assert.equal(await menu(), 'Cut Sets,Show in Folder,Delete');
    await page.click('#pop-menu [data-act="open"]');
    await page.waitFor(`!document.querySelector('#view-cut').hidden && document.querySelector('#cut-source').value === 'Neon-99.mp4'`, { what: 'Cut Sets' });
    assert.deepEqual(page.errors, []);
  } finally { fs.rmSync(path.join(REC, 'Raw.ts'), { force: true }); }
});

test('Settings saves what you type, and KandiCUT opens on the screen you left', ready, async () => {
  const { config } = await srv.state();
  await page.goto(`${srv.url}/?left=1`);
  await page.click('nav [data-view="files"]');
  await srv.waitFor(async () => (await srv.state()).config.lastView === 'files', { what: 'the screen to be remembered' });
  await page.goto(`${srv.url}/?left=2`);
  await page.waitFor(`!document.querySelector('#view-files').hidden`, { what: 'Files, where you left off' });
  await page.click('#gear');
  await page.click('[data-pane="look"]');
  await page.click('#resume');
  await srv.waitFor(async () => (await srv.state()).config.resume === false, { what: 'that to be saved' });
  await page.goto(`${srv.url}/?left=3`);
  await page.waitFor(`!document.querySelector('#view-capture').hidden`, { what: 'Source, as always' });
  await page.click('#gear');
  await page.click('[data-pane="names"]');
  const typed = () => value('#settings-form [name="captureName"]');
  const said = (text) => page.waitFor(`document.querySelector('#toasts').innerText.includes(${JSON.stringify(text)})`, { what: text });
  const is = (name) => srv.waitFor(async () => (await srv.state()).config.captureName === name, { what: `${name} to be saved` });
  // By leaving the box, with Enter, and by closing Settings.
  await page.type('#settings-form [name="captureName"]', 'Left {event}');
  await page.click('#settings-form [name="setTemplate"]');
  await is('Left {event}');
  await said('Settings saved');
  await page.type('#settings-form [name="captureName"]', 'Enter {event}');
  await page.key('Enter');
  await is('Enter {event}');
  assert.ok(await visible('#view-settings'), 'Enter saves, and Settings stays open');
  await page.type('#settings-form [name="captureName"]', 'Other {event}');
  await page.key('Escape');
  await page.waitFor(`document.querySelector('#view-settings').hidden`, { what: 'it to close' });
  await is('Other {event}');
  // An empty name can't be saved, and neither can a folder that isn't one.
  await page.click('#gear');
  await page.type('#settings-form [name="captureName"]', ' ');
  await page.key('Enter');
  await said("Capture File Name can't be empty");
  assert.equal(await typed(), 'Other {event}');
  await page.click('[data-pane="folders"]');
  await page.type('#settings-form [name="outputDir"]', 'not/a/whole/path');
  await page.key('Enter');
  await page.waitFor(`document.querySelector('[name="outputDir"]').getAttribute('aria-invalid') === 'true'`, { what: 'the box to say no' });
  assert.equal(await value('[name="outputDir"]'), 'not/a/whole/path', 'what was typed can be mended');
  await page.key('Escape');
  await page.click('#gear');
  assert.equal(await value('[name="outputDir"]'), config.outputDir, 'let go when Settings closed');
  assert.equal((await srv.state()).config.outputDir, config.outputDir);
  await srv.api('PUT', '/api/config', { captureName: config.captureName, resume: true });
  assert.deepEqual(page.errors, []);
});

test('a job that is only closing its file says so, not 100%', ready, async () => {
  const one = await openBrowser();
  try {
    await one.initScript(`{
      const real = window.fetch;
      window.fetch = async (url, opts) => {
        const res = await real(url, opts);
        if (!String(url).startsWith('/api/state')) return res;
        const st = await res.json();
        const job = (id, progress) => ({ id, type: 'open', label: 'Video ' + id, status: 'running', progress, startedAt: Date.now() - 60000, log: [], command: '' });
        return Response.json({ ...st, jobs: [job(901, location.search === '?end' ? 0.998 : 0.5)] });
      };
    }`);
    for (const [at, words] of [['half', 'Video 901 50%'], ['end', 'Video 901 Finishing…']]) {
      await one.goto(`${srv.url}/?${at}`);
      await one.waitFor(`document.querySelector('#jobs-summary').textContent === '${words}'`, { what: words });
      assert.equal(await one.evaluate(`document.querySelector('#jobs-list .job-far').textContent`), at === 'end' ? 'Finishing…' : '50%');
      assert.match(await one.evaluate(`document.querySelector('#jobs-list .hint').textContent`), at === 'end' ? /^$/ : /^~.* left$/);
    }
    assert.deepEqual(one.errors, []);
  } finally { await one.close(); }
});

test('one stream has the window, each has its own Start and Stop, and its name is still there afterward', ready, async () => {
  const stream = path.join(tmp, 'live.ts');
  makeClip(stream, { seconds: 20, pattern: [[20, -20]] });
  const one = await startServer({ env: { FAKE_STREAM_TS: stream }, config: { outputDir: path.join(tmp, 'live'), setsDir: path.join(tmp, 'live-sets'), foldersConfirmed: true, captureName: '{event}', streamlinkPath: FAKE_STREAMLINK } });
  const size = (sel) => page.evaluate(`(() => { const b = document.querySelector('${sel}').getBoundingClientRect(); return JSON.stringify([b.width, b.height, b.left, b.top]); })()`).then(JSON.parse);
  const shown = (sel) => page.evaluate(`Boolean(document.querySelector('${sel}')?.getClientRects().length)`);
  try {
    await page.viewport(1500, 914);
    await page.goto(`${one.url}/#capture`);
    await page.waitFor(`document.querySelector('.stream')`);
    await page.type('.stream [name="stage"]', 'Friday');
    await page.type('.stream [name="channelUrl"]', 'https://www.twitch.tv/slow');
    await page.click('.stream [data-start]');
    await page.waitFor(`document.querySelector('.capture.recording img:not([hidden])')`, { what: 'a picture of the stream', timeout: 20000 });
    const [all, tile, pic] = [await size('#tiles'), await size('.capture'), await size('.cap-pic')];
    assert.ok(tile[0] > all[0] * 0.97 && tile[1] > all[1] * 0.85, `it takes nearly everything: ${tile} of ${all}`);
    assert.ok((await size('.add-tile'))[3] >= tile[3] + tile[1], 'Add a Stream is under it');
    assert.ok(pic[1] > 400);
    assert.equal(await page.evaluate(`getComputedStyle(document.querySelector('.cap-pic img')).objectFit`), 'contain', 'the whole picture');
    assert.equal(await shown('#capture-stop'), false, 'Stop All is for several');
    // A second one, with a name of its own.
    await page.click('#stream-add');
    await page.type('.stream[data-i="1"] [name="stage"]', 'Rocket');
    await page.type('.stream[data-i="1"] [name="channelUrl"]', 'https://example.com/slow');
    await page.click('.stream[data-i="1"] [data-start]');
    await page.waitFor(`document.querySelectorAll('.capture.recording').length === 2`, { what: 'both to record', timeout: 20000 });
    assert.deepEqual((await one.state()).captures.map((c) => c.file), ['Friday.ts', 'Rocket.ts']);
    assert.equal(await shown('#capture-stop'), true);
    const two = await size('.capture:nth-child(2)');
    assert.ok(two[2] > (await size('.capture'))[2] && two[3] === (await size('.capture'))[3], 'side by side');
    // Under each other in a narrow window, and not over each other.
    await page.viewport(1000, 650);
    const [first, second] = [await size('.capture'), await size('.capture:nth-child(2)')];
    assert.ok(second[3] >= first[3] + first[1], `${second[3]} is under ${first[3] + first[1]}`);
    await page.viewport(1500, 914);
    await page.click('.capture [data-stop]');
    await page.click('#dlg-ok');
    await page.waitFor(`document.querySelector('.capture.idle') && document.querySelector('.stream[data-i="0"]').getClientRects().length`, { what: 'the first to end', timeout: 20000 });
    assert.equal(await page.evaluate(`document.querySelector('.stream[data-i="0"] [name="stage"]').value`), 'Friday');
    assert.equal((await one.state()).captures.filter((c) => c.status === 'recording').length, 1, 'the other goes on');
    // A name for one evening isn't kept for the next time.
    assert.deepEqual((await one.state()).config.streams.map((s) => s.stage), ['', '']);
    assert.deepEqual(page.errors, []);
  } finally { await one.stop(); }
});

test('a disk that\'s nearly full: one question about it, not again every half minute', ready, async () => {
  const full = await startServer({ env: { KANDI_DISK_FULL: '0.957' }, config: { outputDir: REC, setsDir: path.join(tmp, 'sets'), foldersConfirmed: true } });
  try {
    await page.initScript('window.EventSource = class extends EventSource { constructor(...a) { super(...a); window.events = this; } };');
    await page.goto(`${full.url}/#capture`);
    await page.waitFor(`document.querySelector('#dlg').open`, { what: 'the warning' });
    assert.match(await page.evaluate(`document.querySelector('#dlg').textContent`), /Almost Full.*95% full.*[KMGT]B left/s);
    await page.click('#dlg-cancel');
    await page.evaluate(`window.events.dispatchEvent(new Event('hello'))`); // the server is back: everything is asked again
    await sleep(800);
    assert.equal(await page.evaluate(`document.querySelector('#dlg').open`), false);
  } finally { await full.stop(); }
});

test('the real settings were never touched', ready, () => assert.equal(realConfigStamp(), REAL_CONFIG_BEFORE));

test('however many streams there are, no frame is over another or cut off', ready, async () => {
  const streams = Array.from({ length: 6 }, (_, i) => ({ stage: `Stage ${i}`, url: `https://example.com/${i}`, tool: 'streamlink', multi: i % 2 === 0 }));
  await srv.api('PUT', '/api/config', { streams });
  const wrong = () => page.evaluate(`(() => {
    const tiles = [...document.querySelectorAll('.tile')].filter((e) => e.getClientRects().length);
    const boxes = tiles.map((e) => e.getBoundingClientRect());
    const over = boxes.some((a, i) => boxes.some((b, j) => j > i && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1));
    return [over && 'over each other', tiles.some((e) => e.scrollHeight > e.clientHeight + 1) && 'cut off', tiles.length < 2 && 'missing'].filter(Boolean).join();
  })()`);
  try {
    await page.goto(`${srv.url}/?many=1#capture`);
    await page.waitFor(`document.querySelectorAll('.stream').length === 6`);
    for (let n = 6; n >= 1; n--) {
      for (const size of [[1500, 914], [1000, 650], [1920, 1040]]) { await page.viewport(...size); await sleep(80); assert.equal(await wrong(), '', `${n} streams, ${size}`); }
      if (n > 1) { await page.click('.stream:last-of-type [data-remove]'); await page.waitFor(`document.querySelectorAll('.stream').length === ${n - 1}`); }
    }
  } finally { await page.viewport(1500, 914); await srv.api('PUT', '/api/config', { streams: [] }); }
});

test('Files: Select All takes what is shown, and pictures come two at a time', ready, async () => {
  for (const n of ['Neon-1.mp4', 'Neon-2.mp4', 'Other.mp4']) fs.copyFileSync(path.join(REC, 'Neon-99.mp4'), path.join(REC, n));
  await page.goto(`${srv.url}/?all=1#files`);
  await page.waitFor(`document.querySelector('[data-file="Other.mp4"]')`);
  const label = (sel) => page.evaluate(`document.querySelector('${sel}').hidden ? '' : document.querySelector('${sel}').textContent`);
  const count = await page.evaluate(`document.querySelectorAll('[data-pick]').length`);
  await page.click('#files-all');
  assert.deepEqual([await label('#files-all'), await label('#files-delete')], ['Select None', `Delete Selected (${count})`]);
  await page.click('#files-all');
  assert.deepEqual([await label('#files-all'), await label('#files-delete')], ['Select All', '']);
  await page.type('#files-search', 'Neon-');
  await page.waitFor(`!document.querySelector('[data-file="Other.mp4"]')`);
  await page.click('#files-all');
  assert.equal(await label('#files-delete'), 'Delete Selected (3)');
  await page.click('#files-all');
  await page.type('#files-search', '');
  await page.waitFor(`document.querySelectorAll('.file img[data-still]').length === 0 && [...document.querySelectorAll('.file img')].every((i) => i.complete)`, { what: 'all pictures', timeout: 30000 });
  assert.deepEqual(page.errors, []);
});

test('Files: the bin is the usual way, and Delete Forever is a choice of its own', ready, async () => {
  const one = await openBrowser();
  try {
    await one.initScript(`{
      const real = window.fetch;
      window.asked = [];
      window.fetch = async (url, opts) => {
        if (String(url).endsWith('/api/files/delete')) { const b = JSON.parse(opts.body); window.asked.push(Boolean(b.forGood)); return Response.json(b.forGood ? { deleted: b.name } : window.full ? { stays: b.name, why: 'too large' } : { deleted: b.name, trashed: true }); }
        const res = await real(url, opts);
        if (!String(url).startsWith('/api/state')) return res;
        const st = await res.json();
        return Response.json({ ...st, platform: { ...st.platform, trash: 'Recycle Bin', canTrash: true } });
      };
    }`);
    await one.goto(`${srv.url}/#files`);
    await one.waitFor(`document.querySelector('[data-file="Neon-99.mp4"]')`);
    const ask = async () => {
      await one.click('[data-file="Neon-99.mp4"] .who');
      await one.click('#file-acts [data-act="delete"]');
      await one.waitFor(`document.querySelector('#dlg').open`, { what: 'the question' });
    };
    const said = (what) => one.waitFor(`document.querySelector('#toasts').textContent.includes('${what}')`, { what });
    const asked = () => one.evaluate('JSON.stringify(window.asked)');
    await ask();
    assert.equal(await one.evaluate(`['#dlg-ok', '#dlg-other'].map((s) => document.querySelector(s).textContent).join()`), 'Move to Recycle Bin,Delete Forever');
    assert.equal(await one.evaluate('document.activeElement.id === "dlg-other"'), false, 'Enter never deletes for good');
    await one.click('#dlg-cancel');
    assert.equal(await asked(), '[]');
    await ask();
    await one.click('#dlg-ok');
    await said('Moved Neon-99.mp4 to the Recycle Bin');
    await ask();
    await one.click('#dlg-other');
    await said('Deleted Neon-99.mp4');
    assert.equal(await asked(), '[false,true]');
    // One that the bin can't take: asked again, and Cancel keeps it.
    await one.evaluate('window.full = true');
    await ask();
    await one.click('#dlg-ok');
    await one.waitFor(`document.querySelector('#dlg').open && document.querySelector('#dlg-ok').textContent === 'Delete Forever'`, { what: 'the second question' });
    await one.click('#dlg-cancel');
    assert.equal(await asked(), '[false,true,false]');
    assert.deepEqual(one.errors, []);
  } finally { await one.close(); }
});

test('Settings: nothing touches what is above it', ready, async () => {
  await page.goto(`${srv.url}/?room=1#settings`);
  await page.waitFor(`document.querySelector('button[data-pane="updates"]')?.getClientRects().length`);
  await page.click('button[data-pane="updates"]');
  const gaps = await page.evaluate(`(() => { const p = document.querySelector('#update-panel'); p.hidden = false; const b = [...p.children].map((e) => e.getBoundingClientRect()); return JSON.stringify(b.slice(1).map((x, i) => Math.round(x.top - b[i].bottom))); })()`).then(JSON.parse);
  assert.ok(gaps.every((g) => g >= 12), `${gaps}`);
});
