// The page, clicked through in headless Chrome against the real server, the
// way you'd use it: save folders, open a recording, make sets with the mouse,
// keyboard and timeline, export, and delete. Throwaway folders and settings.
// Needs Chrome/Chromium/Edge and ffmpeg; skips without them.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { parseTime } from '../public/js/time.js';
import { platformInfo } from '../server/platform.js';
import { startServer, makeClip, mediaDuration, FFMPEG, FFPROBE, tempDir, sleep, realConfigStamp } from './helpers/harness.js';
import { findChrome, openBrowser } from './helpers/browser.js';

const ready = FFMPEG && FFPROBE && findChrome() ? {} : { skip: 'needs Chrome (or Edge/Chromium) and ffmpeg' };
const tmp = tempDir('browser-test');
const REC = path.join(tmp, 'rec');
const MEGA = path.join(tmp, 'mega');
const VOL99 = path.join(MEGA, 'Discord_Music_Night_LIVE_Vol_099');
const REAL_CONFIG_BEFORE = realConfigStamp();
let srv;
let page;

before(async () => {
  if (ready.skip) return;
  fs.mkdirSync(REC, { recursive: true });
  makeClip(path.join(REC, 'EDCMNL-99.mp4'), { seconds: 60 });
  srv = await startServer({ config: { outputDir: REC, setsDir: MEGA, foldersConfirmed: false } });
  page = await openBrowser();
});

after(async () => {
  await page?.close();
  await srv?.stop();
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

const q = (s) => JSON.stringify(s);
const value = (sel) => page.evaluate(`document.querySelector(${q(sel)}).value`);
const text = (sel) => page.evaluate(`document.querySelector(${q(sel)}).textContent`);
const visible = (sel) => page.evaluate(`(() => { const el = document.querySelector(${q(sel)}); return Boolean(el && !el.closest('[hidden]') && el.getClientRects().length); })()`);
const count = (sel) => page.evaluate(`document.querySelectorAll(${q(sel)}).length`);
const row = (n) => `#sets .set:nth-child(${n})`;
async function times(n) {
  return { start: parseTime(await value(`${row(n)} [data-f="start"]`)), end: parseTime(await value(`${row(n)} [data-f="end"]`)) };
}
async function seekTo(t) {
  await page.evaluate(`(async () => {
    const v = document.querySelector('#video');
    document.activeElement?.blur();
    v.currentTime = ${t};
    await new Promise((r) => v.addEventListener('seeked', r, { once: true }));
  })()`);
  await sleep(100);
}
const near = (a, b, tol = 0.3) => Math.abs(a - b) <= tol;

test('every tab opens without errors', ready, async () => {
  await page.goto(`${srv.url}/`);
  for (const view of ['capture', 'files', 'cut', 'episode', 'settings', 'capture']) {
    await page.click(`nav [data-view="${view}"]`);
    await page.waitFor(`!document.querySelector('#view-${view}').hidden`, { what: `the ${view} tab` });
    await sleep(300);
  }
  assert.deepEqual(page.errors, []);
});

test('the folder warning shows until the folders are saved in Settings', ready, async () => {
  assert.ok(await visible('#folder-warn'));
  await page.click('#folder-warn [data-goto-settings]');
  await page.waitFor(`!document.querySelector('#view-settings').hidden`);
  assert.equal(await value('[name="setsDir"]'), MEGA);
  await page.click('#settings-form button[type="submit"]');
  await page.waitFor(`document.querySelector('#folder-warn').hidden`, { what: 'the warning to go away' });
  assert.equal((await srv.state()).config.foldersConfirmed, true);
});

test('Open in Cutter loads the recording and its Vol #', ready, async () => {
  await page.click('nav [data-view="files"]');
  await page.waitFor(`document.querySelector('[data-open="EDCMNL-99.mp4"]')`, { what: 'the recording in Files' });
  await page.click('[data-open="EDCMNL-99.mp4"]');
  await page.waitFor(`!document.querySelector('#view-cut').hidden && document.querySelector('#video').readyState >= 1`, { what: 'the video to load' });
  assert.equal(await value('#cut-source'), 'EDCMNL-99.mp4');
  assert.equal(await value('#cut-episode'), '99');
  assert.match(await text('#export-dir'), /Discord_Music_Night_LIVE_Vol_099 \(new folder\)/);
});

test('making sets: + New Set Here, the N key, typing DJ names, Use Playhead and Merge Up', ready, async () => {
  await seekTo(5);
  await page.click('#set-add');
  assert.equal(await count('#sets .set'), 1);
  assert.ok(near((await times(1)).start, 5));
  await page.type(`${row(1)} input.name`, 'Spectral Redshift');
  await page.key('Enter');
  assert.equal(await value(`${row(1)} input.fn`), 'spectral_redshift_mix_edc_discord_music_night_live_vol99.mp4');

  await seekTo(25);
  await page.key('n');
  assert.equal(await count('#sets .set'), 2);
  assert.ok(near((await times(1)).end, 25), 'the first set ends where the second starts');
  assert.ok(near((await times(2)).start, 25));
  await page.type(`${row(2)} input.name`, "Georgio's Mix");
  await page.key('Enter');
  assert.equal(await value(`${row(2)} input.fn`), 'georgios_mix_edc_discord_music_night_live_vol99.mp4');

  await seekTo(50);
  await page.click(`${row(2)} [data-act="set-end"]`);
  assert.ok(near((await times(2)).end, 50));

  await seekTo(40);
  await page.key('n');
  assert.equal(await count('#sets .set'), 3);
  assert.ok(near((await times(2)).end, 40));
  await page.click(`${row(3)} [data-act="merge"]`);
  assert.equal(await count('#sets .set'), 2);
  assert.ok(near((await times(2)).end, 50), 'merging gives the time back to the set above');
  assert.deepEqual(page.errors, []);
});

test('dragging the cut between two sets on the timeline moves both', ready, async () => {
  const tl = await page.center('#tl-detail');
  const dur = await page.evaluate(`document.querySelector('#video').duration`);
  const span = Math.min(dur, Number(await value('#zoom')));
  const x = (t) => tl.left + (t / span) * tl.w;
  await page.drag({ x: x(25), y: tl.y }, { x: x(30), y: tl.y });
  const [a, b] = [await times(1), await times(2)];
  assert.ok(near(a.end, 30, 0.5), `first set ends at ${a.end}`);
  assert.ok(near(b.start, 30, 0.5), `second set starts at ${b.start}`);
  assert.equal(a.end, b.start, 'no gap between them');
});

test('Export All Sets saves into a new Vol_099 folder', ready, async () => {
  const { end: cut } = await times(1);
  await page.click('#export');
  await page.waitFor(`document.querySelector('#dlg').open`, { what: 'the export dialog' });
  assert.match(await text('#dlg-body'), /Discord_Music_Night_LIVE_Vol_099 \(a new folder\)/);
  await page.click('#dlg-ok');
  const want = ['georgios_mix_edc_discord_music_night_live_vol99.mp4', 'spectral_redshift_mix_edc_discord_music_night_live_vol99.mp4'];
  await srv.waitFor(() => fs.existsSync(VOL99) && want.every((f) => fs.existsSync(path.join(VOL99, f))), { what: 'the exported sets' });
  await srv.waitFor(async () => (await srv.state()).jobs.every((j) => !['queued', 'running'].includes(j.status)), { what: 'jobs to finish' });
  assert.deepEqual(fs.readdirSync(VOL99).sort(), want);
  assert.ok(near(mediaDuration(path.join(VOL99, want[1])), cut - 5, 2.5));
  assert.ok(near(mediaDuration(path.join(VOL99, want[0])), 50 - cut, 2.5));
});

test('sets are still there after reloading the page', ready, async () => {
  await sleep(1500); // autosave
  await page.goto(`${srv.url}/?reload=1#files`); // a real reload, not just a #hash change
  await page.waitFor(`document.querySelector('[data-open="EDCMNL-99.mp4"]')`);
  await page.click('[data-open="EDCMNL-99.mp4"]');
  await page.waitFor(`document.querySelectorAll('#sets .set').length === 2`, { what: 'the saved sets' });
  assert.equal(await value(`${row(1)} input.name`), 'Spectral Redshift');
  assert.equal(await value(`${row(2)} input.name`), "Georgio's Mix");
});

test('Files: deleting an exported set asks first, and Cancel keeps it', ready, async () => {
  const name = 'georgios_mix_edc_discord_music_night_live_vol99.mp4';
  const del = `[data-delete="${name}"][data-folder="sets"]`;
  await page.click('nav [data-view="files"]');
  await page.type('#sets-ep', '99');
  await page.waitFor(`document.querySelector(${q(del)})`, { what: 'the Vol 99 sets' });
  assert.match(await text('#sets-dir'), /Discord_Music_Night_LIVE_Vol_099$/);

  await page.click(del);
  await page.waitFor(`document.querySelector('#dlg').open`);
  assert.match(await text('#dlg-body'), new RegExp(name.replaceAll('.', '\\.')));
  assert.equal(await page.evaluate(`document.querySelector('#dlg-ok').className`), 'danger-solid');
  await page.click('#dlg-cancel');
  await sleep(300);
  assert.ok(fs.existsSync(path.join(VOL99, name)), 'Cancel keeps the file');

  await page.click(del);
  await page.waitFor(`document.querySelector('#dlg').open`);
  await page.click('#dlg-ok');
  await page.waitFor(`!document.querySelector(${q(del)})`, { what: 'the row to go' });
  assert.ok(!fs.existsSync(path.join(VOL99, name)));
  assert.ok(fs.existsSync(path.join(VOL99, 'spectral_redshift_mix_edc_discord_music_night_live_vol99.mp4')), 'only that one');
  assert.ok(fs.existsSync(path.join(REC, 'EDCMNL-99.mp4')), 'the recording is untouched');
});

test('there is nothing to choose about quality', ready, async () => {
  for (const sel of ['#quality', '#quality-refresh', '#enc-mode', '#enc-preset', '#enc-crf']) assert.equal(await count(sel), 0, sel);
  assert.equal(await value('#capture-form [name="retrySeconds"]'), '30');
});

test('paths and words match this system', ready, async () => {
  await page.click('nav [data-view="capture"]');
  await page.type('#capture-form [name="episode"]', '100');
  assert.equal(await text('#capture-path'), path.join(REC, 'EDCMNL-100.ts'));
});

for (const os of ['darwin', 'linux']) {
  test(`the page as it looks on ${os}`, ready, async () => {
    // Same server, but its answers say it runs on another system.
    const info = platformInfo(os, '/home/dj');
    const other = await openBrowser();
    try {
      await other.initScript(`{
        const real = window.fetch;
        window.fetch = async (url, opts) => {
          const res = await real(url, opts);
          if (!String(url).startsWith('/api/state')) return res;
          const st = await res.json();
          st.platform = ${q(info)};
          st.config.outputDir = '/home/dj/MNL VODs';
          st.tools = { ...st.tools, streamlink: { ok: false, error: 'missing' }, ffmpeg: { ok: true, version: '7' }, ffprobe: { ok: true, version: '7' }, notes: [] };
          return Response.json(st);
        };
      }`);
      await other.goto(`${srv.url}/`);
      const get = (sel, prop) => other.evaluate(`document.querySelector(${q(sel)}).${prop}`);
      await other.waitFor(`document.querySelector('#capture-path').textContent.includes('EDCMNL')`, { what: 'the page to load' });
      assert.match(await get('#capture-path', 'textContent'), /^\/home\/dj\/MNL VODs\/EDCMNL-/);
      assert.equal(await get('[name="sitePath"]', 'placeholder'), '/home/dj/websites/edcmnl-site');
      assert.equal(await get('#ep-cover', 'placeholder'), '/home/dj/Pictures/Main_IG_1080.jpg');
      assert.equal(await get('#alt-key', 'textContent'), os === 'darwin' ? 'Option' : 'Alt');
      assert.match(await get('#tool-warn', 'textContent'), os === 'darwin' ? /brew install/ : /package manager/);
      await other.click('nav [data-view="files"]');
      await other.waitFor(`document.querySelector('[data-delete="EDCMNL-99.mp4"]')`);
      await other.click('[data-delete="EDCMNL-99.mp4"]');
      await other.waitFor(`document.querySelector('#dlg').open`);
      assert.match(await get('#dlg-body', 'textContent'), /doesn't go to the Trash/);
      await other.click('#dlg-cancel');
      assert.deepEqual(other.errors, []);
    } finally {
      await other.close();
    }
  });
}

test('no errors in the page, and the real settings were never touched', ready, () => {
  assert.deepEqual(page.errors, []);
  assert.equal(realConfigStamp(), REAL_CONFIG_BEFORE);
});
