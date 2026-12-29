// The page, clicked through in headless Chrome against the real server, the
// way you'd use it: save folders, open a recording, make sets with the mouse,
// keyboard and timeline, export, and delete. Throwaway folders and settings.
// Needs Chrome/Chromium/Edge and ffmpeg; skips without them.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { parseTime } from '../public/js/time.js';
import { platformInfo } from '../server/platform.js';
import { startServer, makeClip, mediaDuration, FFMPEG, FFPROBE, tempDir, sleep, realConfigStamp } from './helpers/harness.js';
import { findChrome, openBrowser } from './helpers/browser.js';
import { sizeFactor } from '../public/js/themes.js';
import { reportLink } from '../public/js/links.js';

const ready = FFMPEG && FFPROBE && findChrome() ? {} : { skip: 'needs Chrome (or Edge/Chromium) and ffmpeg' };
const tmp = tempDir('browser-test');
const REC = path.join(tmp, 'rec');
const MEGA = path.join(tmp, 'mega');
const REAL_CONFIG_BEFORE = realConfigStamp();
let srv;
let page;

before(async () => {
  if (ready.skip) return;
  fs.mkdirSync(REC, { recursive: true });
  makeClip(path.join(REC, 'Neon-99.mp4'), { seconds: 60 });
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

test('the first start: no way around choosing the folders', ready, async () => {
  await page.goto(`${srv.url}/#capture`);
  await page.waitFor(`document.querySelector('#dlg').open`, { what: 'the question' });
  assert.equal(await text('#dlg-title'), 'First, Choose Your Folders');
  assert.deepEqual([await value('#fs-out'), await value('#fs-sets')], [REC, MEGA]);
  assert.equal(await visible('#dlg-cancel'), false);
  for (let i = 0; i < 3; i++) await page.key('Escape');
  assert.ok(await page.evaluate(`document.querySelector('#dlg').open`), 'Esc doesn\'t close it');
  await page.type('#fs-sets', ' ');
  await page.click('#dlg-ok');
  await page.waitFor(`document.querySelector('#dlg').open && document.querySelector('#dlg-body').textContent.includes('Choose both folders')`, { what: 'to be asked again' });
  await page.type('#fs-sets', 'not/a/full/path');
  await page.click('#dlg-ok');
  await page.waitFor(`document.querySelector('#dlg').open && document.querySelector('#dlg-body').textContent.includes('full path')`, { what: 'the reason' });
  assert.equal((await srv.state()).config.foldersConfirmed, false);
  await page.type('#fs-sets', MEGA);
  await page.click('#dlg-ok');
  await srv.waitFor(async () => (await srv.state()).config.foldersConfirmed, { what: 'the folders to be saved' });
  await page.waitFor(`!document.querySelector('#dlg').open`);
  await page.goto(`${srv.url}/?again`);
  await page.waitFor(`document.querySelector('#conn').textContent === 'Connected' && document.querySelector('#preset').textContent`);
  assert.equal(await page.evaluate(`document.querySelector('#dlg').open`), false, 'only asked once');
});

test('every tab opens without errors', ready, async () => {
  for (const view of ['capture', 'files', 'cut', 'settings', 'capture']) {
    await page.click(`nav [data-view="${view}"]`);
    await page.waitFor(`!document.querySelector('#view-${view}').hidden`, { what: `the ${view} tab` });
    await sleep(300);
  }
  assert.deepEqual(page.errors, []);
});

test('a double-click in Files opens the recording in Cut Sets, with its event', ready, async () => {
  await page.click('nav [data-view="files"]');
  await page.openFile('Neon-99.mp4');
  await page.waitFor(`!document.querySelector('#view-cut').hidden && document.querySelector('#video').readyState >= 1`, { what: 'the video to load' });
  assert.equal(await value('#cut-source'), 'Neon-99.mp4');
  assert.equal(await value('#cut-event'), '99');
  assert.equal(await text('#export-dir'), MEGA);
  // A warning can still push everything down once the video and its sound have been read.
  await page.waitFor(`document.querySelector('#src-info').textContent.includes('·') && document.querySelector('#loud-status').dataset.state === 'done'`, { what: 'the video and its sound to be read', timeout: 30000 });
});

test('a click counts, also when the list of files is read again in the middle of it', ready, async () => {
  const other = await openBrowser({ width: 1500, height: 950 });
  const older = path.join(REC, 'Older.ts');
  const newer = path.join(REC, 'Newer.mp4');
  try {
    await other.goto(`${srv.url}/?click#files`);
    fs.copyFileSync(path.join(REC, 'Neon-99.mp4'), newer);
    await other.waitFor(`document.querySelector('[data-file="Neon-99.mp4"]') && document.querySelector('#files-refresh').click() !== null`);
    await other.click('[data-file="Newer.mp4"] .who');
    await sleep(500);
    const at = JSON.parse(await other.evaluate(`(() => { const r = document.querySelector('[data-file="Neon-99.mp4"] .who').getBoundingClientRect(); return JSON.stringify({ x: r.left + r.width / 2, y: r.top + r.height / 2 }); })()`));
    fs.writeFileSync(older, 'x'); // and there's something new in it, further down
    fs.utimesSync(older, new Date(2020, 1, 1), new Date(2020, 1, 1));
    // The mouse button goes down, the list is there again, and only then it goes up.
    await other.evaluate(`document.addEventListener('mousedown', () => document.querySelector('#files-refresh').click(), { once: true })`);
    await other.drag(at, at, 20);
    await other.waitFor(`document.querySelector('[data-file="Neon-99.mp4"]').classList.contains('on')`, { what: 'the recording to be chosen', timeout: 5000 });
    await other.waitFor(`document.querySelector('[data-file="Older.ts"]')`, { what: 'the list to be up to date' });
  } finally { await other.close(); for (const f of [older, newer]) fs.rmSync(f, { force: true, maxRetries: 20, retryDelay: 200 }); }
});

test('a slow start: no video can be opened before the settings are here, and then it opens with everything', ready, async () => {
  const other = await openBrowser({ width: 1500, height: 950 });
  try {
    await other.initScript(`{ const real = window.fetch; window.fetch = async (at, how) => { if (at === '/api/state') await new Promise((ok) => setTimeout(ok, 1000)); return real(at, how); }; }`);
    await other.goto(`${srv.url}/?slow#files`);
    await sleep(400);
    assert.equal(await other.evaluate(`document.querySelectorAll('.file').length`), 0, 'it would open without its saved sets, and the page can still move');
    await other.openFile('Neon-99.mp4');
    await other.waitFor(`document.querySelector('#cut-event').value === '99' && document.querySelector('#src-info').textContent.includes('·')`, { what: 'the video with its event' });
    assert.deepEqual(other.errors, []);
  } finally { await other.close(); }
});

test('a set made before the saved ones are here isn\'t lost: it says to wait', ready, async () => {
  const early = await openBrowser();
  try {
    await early.initScript(`{ const real = window.fetch; window.fetch = async (u, o) => { if (String(u).startsWith('/api/project?')) await new Promise((r) => { window.arrive = r; }); return real(u, o); }; }`);
    await early.goto(`${srv.url}/#files`);
    await early.openFile('Neon-99.mp4');
    await early.waitFor(`window.arrive && !document.querySelector('#view-cut').hidden`, { what: 'Cut Sets' });
    const add = () => early.evaluate(`document.querySelector('#set-add').click(), document.querySelectorAll('#sets .set').length`);
    assert.equal(await add(), 0);
    assert.match(await early.evaluate(`document.querySelector('#toasts').textContent`), /saved sets are still being read/);
    await early.evaluate('arrive()');
    await early.waitFor(`document.querySelector('#cut-event').value === '99'`, { what: 'the saved sets' });
    assert.equal(await add(), 1, 'now it works');
    await early.setAct(1, 'del');
    await early.waitFor(`document.querySelector('#cut-saved').textContent.startsWith('Saved')`, { what: 'it to be saved' });
    assert.deepEqual(early.errors, []);
  } finally { await early.close(); }
});

test('making sets: New Set, the N key, typing names, Use Playhead and Merge Up', ready, async () => {
  await seekTo(5);
  await page.click('#set-add');
  assert.equal(await count('#sets .set'), 1);
  assert.ok(near((await times(1)).start, 5));
  await page.type(`${row(1)} input.name`, 'Velvet Comet');
  await page.key('Enter');
  assert.equal(await value(`${row(1)} input.fn`), 'velvet_comet_mix_neon_picnic_vol99.mp4');

  await seekTo(25);
  await page.key('n');
  assert.equal(await count('#sets .set'), 2);
  assert.ok(near((await times(1)).end, 25), 'the first set ends where the second starts');
  assert.ok(near((await times(2)).start, 25));
  await page.type(`${row(2)} input.name`, "Marlow's Mix");
  await page.key('Enter');
  assert.equal(await value(`${row(2)} input.fn`), 'marlows_mix_neon_picnic_vol99.mp4');

  await seekTo(50);
  await page.setAct(2, 'set-end');
  assert.ok(near((await times(2)).end, 50));

  await seekTo(40);
  await page.key('n');
  assert.equal(await count('#sets .set'), 3);
  assert.ok(near((await times(2)).end, 40));
  await page.setAct(3, 'merge');
  assert.equal(await count('#sets .set'), 2);
  assert.ok(near((await times(2)).end, 50), 'merging gives the time back to the set above');
  assert.deepEqual(page.errors, []);
});

test('dragging the cut between two sets on the timeline moves both', ready, async () => {
  const tl = await page.center('#tl-detail');
  const dur = await page.evaluate(`document.querySelector('#video').duration`);
  const span = Math.min(dur, 600);
  const x = (t) => tl.left + (t / span) * tl.w;
  await page.drag({ x: x(25), y: tl.y }, { x: x(30), y: tl.y });
  const [a, b] = [await times(1), await times(2)];
  assert.ok(near(a.end, 30, 0.5), `first set ends at ${a.end}`);
  assert.ok(near(b.start, 30, 0.5), `second set starts at ${b.start}`);
  assert.equal(a.end, b.start, 'no gap between them');
});

test('Export All Sets saves exactly in the Exports Folder', ready, async () => {
  const { end: cut } = await times(1);
  await page.click('#export');
  await page.waitFor(`document.querySelector('#dlg').open`, { what: 'the export dialog' });
  assert.equal(await text('#dlg-title'), 'Export 2 Sets?');
  assert.deepEqual([await count('.to-export li'), await text('#ex-folder code'), await text('#ex-format b')], [2, MEGA, 'Original']);
  // Another format first: it asks for that, and then this question is back.
  await page.click('#ex-format');
  await page.waitFor(`document.querySelector('.format')`, { what: 'the formats' });
  await page.click('#dlg-ok');
  await page.waitFor(`document.querySelector('.to-export')`, { what: 'the question again' });
  await page.click('#dlg-ok');
  const want = ['marlows_mix_neon_picnic_vol99.mp4', 'velvet_comet_mix_neon_picnic_vol99.mp4'];
  await srv.waitFor(() => fs.existsSync(MEGA) && want.every((f) => fs.existsSync(path.join(MEGA, f))), { what: 'the exported sets' });
  await srv.waitFor(async () => (await srv.state()).jobs.every((j) => !['queued', 'running'].includes(j.status)), { what: 'jobs to finish' });
  assert.deepEqual(fs.readdirSync(MEGA).sort(), want);
  assert.ok(near(mediaDuration(path.join(MEGA, want[1])), cut - 5, 2.5));
  assert.ok(near(mediaDuration(path.join(MEGA, want[0])), 50 - cut, 2.5));
});

test('sets are still there after reloading the page', ready, async () => {
  await sleep(1500); // autosave
  await page.goto(`${srv.url}/?reload=1#files`); // a real reload, not just a #hash change
  await page.openFile('Neon-99.mp4');
  await page.waitFor(`document.querySelectorAll('#sets .set').length === 2`, { what: 'the saved sets' });
  assert.equal(await value(`${row(1)} input.name`), 'Velvet Comet');
  assert.equal(await value(`${row(2)} input.name`), "Marlow's Mix");
});

test('names nobody typed follow the pattern in use, also in sets saved with another', ready, async () => {
  const { json } = await srv.api('GET', '/api/project?source=Neon-99.mp4');
  const old = json.project.segments.map((s, i) => ({ ...s, filename: i ? 'my own name.mp4' : 'Velvet Comet - 99.mp4', customFile: Boolean(i) }));
  await srv.api('PUT', '/api/project', { ...json.project, segments: old });
  await page.goto(`${srv.url}/?names=1#cut`);
  await page.chooseVideo('Neon-99.mp4');
  await page.waitFor(`document.querySelectorAll('#sets .set').length === 2`, { what: 'the sets' });
  assert.deepEqual([await value(`${row(1)} input.fn`), await value(`${row(2)} input.fn`)], ['velvet_comet_mix_neon_picnic_vol99.mp4', 'my own name.mp4']);
  await srv.api('PUT', '/api/project', json.project);
  await page.goto(`${srv.url}/?names=2#files`);
});

test('Files: deleting an exported set asks first, and Cancel keeps it', ready, async () => {
  const name = 'marlows_mix_neon_picnic_vol99.mp4';
  const file = `[data-file="${name}"]`;
  await page.click('nav [data-view="files"]');
  await page.click('#tab-sets');
  await page.waitFor(`document.querySelector(${q(file)})`, { what: 'the exported sets' });
  assert.equal(await page.evaluate(`document.querySelector('#files-folder').title`), MEGA);
  await page.waitFor(`document.querySelector('${file} .long').textContent && document.querySelector('${file} img')?.naturalWidth > 0`, { what: 'how long it is, and a picture out of it' });

  await page.click(`${file} .who`);
  assert.deepEqual([await text('#file-side h2'), await visible('#file-acts [data-act="open"]')], ['marlows_mix_neon_picnic_vol99', false]);
  await page.click('#file-acts [data-act="delete"]');
  await page.waitFor(`document.querySelector('#dlg').open`);
  assert.match(await text('#dlg-body'), new RegExp(name.replaceAll('.', '\\.')));
  assert.equal(await page.evaluate(`document.querySelector('#dlg-ok').className`), 'danger-solid');
  await page.click('#dlg-cancel');
  await sleep(300);
  assert.ok(fs.existsSync(path.join(MEGA, name)), 'Cancel keeps the file');

  await page.rightClick(`${file} .who`);
  assert.equal(await page.evaluate(`[...document.querySelectorAll('#pop-menu button')].map((b) => b.textContent).join()`), 'Show in Folder,Delete');
  await page.click('#pop-menu [data-act="delete"]');
  await page.waitFor(`document.querySelector('#dlg').open`);
  await page.click('#dlg-ok');
  await page.waitFor(`!document.querySelector(${q(file)})`, { what: 'the row to go' });
  assert.ok(!fs.existsSync(path.join(MEGA, name)));
  assert.ok(fs.existsSync(path.join(MEGA, 'velvet_comet_mix_neon_picnic_vol99.mp4')), 'only that one');
  assert.ok(fs.existsSync(path.join(REC, 'Neon-99.mp4')), 'the recording is untouched');
});

test('Files: several files go at once, after one question that names them all', ready, async () => {
  const names = ['Batch A.mp4', 'Batch B.mp4', 'Batch C.mp4'];
  for (const n of names) fs.writeFileSync(path.join(MEGA, n), 'x');
  fs.writeFileSync(path.join(REC, names[0]), 'another file with the same name');
  const box = (n) => `[data-file="${n}"] [data-pick]`;
  const button = '#files-delete';
  const shown = () => page.waitFor(`document.querySelector(${q(box(names[2]))})`, { what: 'the files' });
  await page.goto(`${srv.url}/?batch=1#files`);
  await page.click('#tab-sets');
  await shown();
  assert.equal(await visible(button), false, 'nothing ticked, no button');
  await page.click(box(names[0]));
  await page.click(box(names[1]));
  assert.equal(await text(button), 'Delete Selected (2)');
  await page.click('#files-refresh');
  await sleep(300);
  assert.equal(await text(button), 'Delete Selected (2)', 'ticks stay when the list is read again');

  await page.click(button);
  await page.waitFor(`document.querySelector('#dlg').open`);
  assert.match(await text('#dlg-title'), /Delete These 2 Files/);
  assert.deepEqual(names.map((n) => fs.existsSync(path.join(MEGA, n))), [true, true, true]);
  const body = await text('#dlg-body');
  assert.deepEqual(names.map((n) => body.includes(n)), [true, true, false]);
  await page.click('#dlg-cancel');
  await sleep(200);
  assert.ok(fs.existsSync(path.join(MEGA, names[0])), 'Cancel keeps them');

  // One is already gone: the other still goes, and the page says so.
  await page.click(button);
  await page.waitFor(`document.querySelector('#dlg').open`);
  fs.rmSync(path.join(MEGA, names[1]));
  await page.click('#dlg-ok');
  await srv.waitFor(() => !fs.existsSync(path.join(MEGA, names[0])), { what: 'the file to go' });
  await page.waitFor(`document.querySelector('#toasts').textContent.includes('Deleted 1 of 2 files')`, { what: 'the result' });
  assert.ok(fs.existsSync(path.join(MEGA, names[2])), 'what wasn\'t ticked stays');
  assert.ok(fs.existsSync(path.join(REC, names[0])), 'and so does the same name in the other folder');

  // With Shift, everything from the last one up to here. What the search leaves out is let go.
  await page.waitFor(`!document.querySelector(${q(box(names[0]))})`);
  assert.equal(await visible(button), false);
  const all = await count('.file');
  await page.click('.file:first-child [data-pick]');
  await page.evaluate(`document.querySelector('.file:last-child [data-pick]').dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }))`);
  assert.ok(all > 1);
  assert.equal(await text(button), `Delete Selected (${all})`);
  await page.type('#files-search', 'batch');
  assert.deepEqual([await count('.file'), await text(button)], [1, 'Delete Selected (1)']);
  await page.type('#files-search', '');
  await page.click(box(names[2]));
  assert.equal(await visible(button), false);

  // Ticks never move to another folder, even if it has a file with that name.
  await page.click(box(names[2]));
  const other = path.join(tmp, 'other-exports');
  fs.mkdirSync(other);
  fs.writeFileSync(path.join(other, names[2]), 'x');
  await srv.api('PUT', '/api/config', { setsDir: other });
  await page.click('#files-refresh');
  await page.waitFor(`document.querySelector('#files-folder').title === ${q(other)}`, { what: 'the other folder' });
  assert.equal(await page.evaluate(`document.querySelector('#files-folder').title`), other);
  assert.equal(await visible(button), false);
  await srv.api('PUT', '/api/config', { setsDir: MEGA });
  for (const f of [path.join(MEGA, names[2]), path.join(REC, names[0])]) fs.rmSync(f);
});

test('Change Format: sizes, the choices that fit, and file names that follow', ready, async () => {
  const project = { source: 'Neon-99.mp4', event: '99', segments: [{ name: 'Mossy', start: 5, end: 25, filename: 'x.mp4', customFile: false }, { name: 'Solara', start: 25, end: 50, filename: 'mine.mp4', customFile: true }] };
  await srv.api('PUT', '/api/project', project);
  await page.goto(`${srv.url}/?format#cut`);
  await page.chooseVideo('Neon-99.mp4');
  await page.waitFor(`document.querySelectorAll('#sets .set').length === 2 && document.querySelector('#duration').textContent.includes('01:00')`, { what: 'the sets' });
  assert.equal(await text('#format-now'), 'Original');
  const open = async () => { await page.click('#format-change'); await page.waitFor(`document.querySelector('#dlg').open`, { what: 'the formats' }); };
  await open();
  assert.match(await text('[data-size="original"]'), /^about [\d.]+ [KM]B/);
  assert.equal(await visible('#fmt-choices'), false, 'Original has nothing to choose');
  await page.evaluate(`document.querySelector('.format input[value="h264"]').click()`);
  assert.deepEqual([await visible('[name="height"] + button.select'), await visible('[name="megabytes"]')], [true, false]);
  await page.evaluate(`document.querySelector('.format input[value="custom"]').click()`);
  await page.click('#dlg-ok');
  await page.waitFor(`document.querySelector('#dlg .bad-text')`, { what: 'the reason it can\'t' });
  assert.match(await text('#dlg .bad-text'), /Type your ffmpeg options/);
  await page.evaluate(`document.querySelector('.format input[value="mp3"]').click()`);
  await page.click('#dlg-ok');
  await page.waitFor(`document.querySelector('#format-now').textContent === 'MP3'`, { what: 'MP3 to be in use' });
  assert.match(await value(`${row(1)} [data-f="filename"]`), /^mossy_mix.*\.mp3$/);
  assert.equal(await value(`${row(2)} [data-f="filename"]`), 'mine.mp3');
  await srv.api('PUT', '/api/config', { exportAs: { format: 'original' } });
});

test('Paste Set Times makes the sets, and says which aren\'t in the recording', ready, async () => {
  await page.goto(`${srv.url}/?lineup#cut`);
  await page.chooseVideo('Neon-99.mp4');
  await page.waitFor(`document.querySelectorAll('#sets .set').length === 2 && document.querySelector('#duration').textContent.includes('01:00')`, { what: 'the sets' });
  await page.click('#lineup');
  await page.waitFor(`document.querySelector('#dlg').open`, { what: 'the lineup' });
  assert.equal(await page.evaluate(`document.querySelector('#dlg-ok').disabled`), true, 'nothing to make yet');
  const fill = (sel, v) => page.evaluate(`{ const el = document.querySelector('${sel}'); el.value = ${q(v)}; el.dispatchEvent(new Event('input', { bubbles: true })); }`);
  await fill('#st-start', '2026-07-04T19:59:50');
  await fill('#st-text', '8:00 PM Neon <b>Fox\n8:00:30 nonsense\n9:00 PM Big Dipper');
  assert.equal(await count('#st-found b'), 0, 'names are only text');
  assert.match(await text('#st-found'), /Neon <b>Fox\s*00:00:10 → 00:01:00.*Big Dipper\s*Not in this recording/);
  assert.equal(await text('#dlg-ok'), 'Replace With 1 Set');
  await page.click('#dlg-ok');
  await page.waitFor(`document.querySelectorAll('#sets .set').length === 1`, { what: 'the new set' });
  assert.deepEqual([await value(`${row(1)} .name`), await times(1)], ['Neon <b>Fox', { start: 10, end: 60 }]);
  assert.equal(await page.evaluate(`document.querySelector('#dlg-ok').disabled`), false);
  await sleep(1000); // saved
});

test('Schedule: says when, refuses a time that\'s over, and can be cleared', ready, async () => {
  await page.goto(`${srv.url}/?schedule#capture`);
  await page.waitFor(`document.querySelector('#capture-space').textContent`, { what: 'the free space' });
  assert.match(await text('#capture-space'), /[KMGT]B free: /);
  const open = async (from) => {
    await page.click('.stream [data-schedule]');
    await page.waitFor(`document.querySelector('#dlg').open && document.querySelector('#st-from')`, { what: 'the times' });
    await page.evaluate(`{ const el = document.querySelector('#st-from'); el.value = '${from}'; el.dispatchEvent(new Event('input', { bubbles: true })); }`);
    await page.click('#dlg-ok');
  };
  await open('2020-01-01T20:00');
  await page.waitFor(`document.querySelector('#dlg .bad-text')`, { what: 'the reason' });
  await page.click('#dlg-cancel');
  await sleep(100);
  const year = new Date(Date.now() + 40 * 86400000).toISOString().slice(0, 10);
  await open(`${year}T20:00`);
  await page.type('.stream [name="stage"]', 'Day 1'); // when it starts, once nothing else is missing
  await page.waitFor(`document.querySelector('.stream [data-start]').textContent === 'Schedule Capture'`, { what: 'the button to say so' });
  assert.match(await text('.stream .ready span'), /^Starts .*8:00|^Starts .*20:00/);
  await open('');
  await page.waitFor(`document.querySelector('.stream [data-start]').textContent === 'Start Capture'`, { what: 'the usual button' });
});

test('a new preset asks for its own folders, and has nothing of the other show', ready, async () => {
  await page.click('#preset');
  await page.click('#preset-menu [data-preset-new]');
  await page.waitFor(`document.querySelector('#np-name')`);
  assert.match(await text('#np-note'), /Same recordings and exports folders as Neon Picnic/);
  await page.type('#np-name', 'Desert Fest');
  await page.type('#np-out', path.join(tmp, 'desert'));
  assert.match(await text('#np-note'), /Same exports folder as Neon Picnic/);
  await page.type('#np-sets', path.join(tmp, 'desert sets'));
  assert.equal(await visible('#np-note'), false);
  await page.click('#dlg-ok');
  await page.waitFor(`document.querySelector('#preset .name').textContent === 'Desert Fest'`, { what: 'the new preset' });
  await page.waitFor(`!document.querySelector('#view-settings').hidden`, { what: 'Settings, by itself' });
  await page.click('[data-pane="folders"]');
  assert.equal(await value('[name="outputDir"]'), path.join(tmp, 'desert'));
  assert.equal(await value('[name="captureName"]'), '{event}');
});

test('the default preset is on top, says so, and can\'t be deleted', ready, async () => {
  await page.click('[data-pane="presets"]');
  assert.match(await text('#preset-list li:first-child'), /^\s*Any Show\s+Default/);
  assert.ok(await page.evaluate(`document.querySelector('#preset-list li:first-child [data-preset-delete]').disabled`));
  assert.ok(!(await page.evaluate(`document.querySelector('[data-preset-delete="Neon Picnic"]').disabled`)));
  assert.match(await text('#preset-menu button:first-child'), /Any Show\s+Default/);
});

test('the Jobs bar waits with the stream, and flows once it records', ready, async () => {
  const busy = () => page.evaluate(`document.body.classList.contains('busy')`);
  const at = async (status) => {
    await page.initScript(`{
      const real = window.fetch;
      window.fetch = async (url, opts) => {
        const res = await real(url, opts);
        if (!String(url).startsWith('/api/state') || !location.search.startsWith('?bar=')) return res;
        const st = await res.json();
        st.jobs = [];
        st.captures = ${JSON.stringify(status)}.map((s, i) => ({ id: 'x' + i, stage: '', tool: 'streamlink', url: 'https://fake.test/' + i, file: 'Show ' + i + '.ts', status: s, log: [], drops: [], bytes: 0, retrySeconds: 30 }));
        return Response.json(st);
      };
    }`);
    await page.goto(`${srv.url}/?bar=${status}`);
    await page.waitFor(`!['', '…'].includes(document.querySelector('#capture-path').textContent) && document.querySelector('#jobs-summary').textContent`, { what: 'the page to load' });
    return [await text('#jobs-summary'), await busy()];
  };
  assert.deepEqual(await at([]), ['Ready', false]);
  assert.deepEqual(await at(['waiting']), ['Waiting for the stream', false]);
  assert.deepEqual(await at(['reconnecting']), ['Reconnecting to the stream', false]);
  assert.deepEqual(await at(['recording', 'waiting']), ['● Recording Show 0.ts · Waiting for the stream', true]);
});

/** Every system has its own letters. Wider ones, about as wide as on Linux, may not push anything out. */
const letters = (wide) => page.evaluate(`(() => { const c = new CSSStyleSheet(); c.replaceSync(${q(wide ? '* { font-family: Verdana !important; letter-spacing: .5px }' : '')}); document.adoptedStyleSheets = [c]; })()`);
const nothingSticksOut = async () => {
  const out = await page.evaluate(`[document.documentElement, document.querySelector('#page'), document.querySelector('#sets')].filter((e) => e.scrollWidth > e.clientWidth).map((e) => \`\${e.id || e.tagName}: \${e.scrollWidth} in \${e.clientWidth}, \${[...e.querySelectorAll('*')].filter((x) => x.getBoundingClientRect().right > e.getBoundingClientRect().left + e.clientWidth + 1).slice(0, 8).map((x) => x.id || x.className || x.tagName)}\`).join()`);
  if (out) console.error(`Sticks out: ${out}`);
  return !out;
};

test('the sets get the height of the page, with Export always in view', ready, async () => {
  const box = (sel) => page.evaluate(`JSON.stringify(document.querySelector(${q(sel)}).getBoundingClientRect())`).then(JSON.parse);
  const source = 'Neon-99.mp4';
  await srv.api('PUT', '/api/config', { outputDir: REC, setsDir: MEGA });
  const { project } = (await srv.api('GET', `/api/project?source=${source}`)).json;
  await srv.api('PUT', '/api/project', { source, event: '99', segments: Array.from({ length: 8 }, (_, i) => ({ name: `Artist ${i + 1}`, start: i * 5, end: i * 5 + 5 })) });
  try {
    await page.viewport(1500, 914);
    await page.goto(`${srv.url}/?room=1#files`);
    await page.openFile(source);
    await page.waitFor(`document.querySelectorAll('#sets .set').length === 8`, { what: 'the sets' });
    await page.evaluate(`document.querySelector('#tool-warn').hidden = true`); // the machine that runs this may have no streamlink
    for (const [w, h] of [[1500, 914], [1280, 800], [1920, 1040], [1000, 640], [720, 460]]) {
      await page.viewport(w, h);
      await sleep(200);
      const [view, sets, button, add, play, line] = await Promise.all(['#page', '#sets', '#export', '#set-add', '#play', '#tl-detail'].map(box));
      assert.ok([button, add, play, line].every((b) => b.height > 10 && b.top >= view.top && b.bottom <= view.bottom && b.left >= view.left && b.right <= view.right), `${w}: everything is in view without scrolling`);
      if (w >= 1500) assert.ok(sets.height > 300, `${w}: ${sets.height} px for the sets`);
      assert.ok(sets.height > 60, `${w}: ${sets.height} px for the sets`);
      assert.equal(await page.evaluate(`{ const p = document.querySelector('#page'); p.scrollHeight <= p.clientHeight }`), true, `${w}: only the list scrolls`);
      assert.ok(await nothingSticksOut(), `${w}: nothing sticks out sideways`);
    }
    await letters(true);
    for (const w of [626, 720, 1280, 1500, 1600]) {
      await page.viewport(w, 914);
      assert.ok(await nothingSticksOut(), `${w}, with wide letters`);
    }
    assert.deepEqual(page.errors, []);
  } finally {
    await page.viewport(1500, 1000);
    await sleep(1200); // it saves by itself: put the sets back after that
    await page.goto(`${srv.url}/?room=done`);
    await srv.api('PUT', '/api/project', { source, event: '99', segments: project.segments });
  }
});

test('what you are typing stays when the connection comes back, and only that', ready, async () => {
  await page.initScript('window.EventSource = class extends EventSource { constructor(...a) { super(...a); window.events = this; } };');
  await page.goto(`${srv.url}/?typing#settings`);
  await page.click('[data-pane="names"]');
  await page.waitFor(`window.events && document.querySelector('[name="captureName"]').value`);
  const { config } = await srv.state();
  const back = async () => { // the server says hello again, as after a reconnect
    await page.evaluate(`(async () => {
      const real = window.fetch;
      const loaded = new Promise((r) => { window.fetch = async (...a) => { const res = await real(...a); if (String(a[0]).includes('/api/space')) { window.fetch = real; r(); } return res; }; });
      window.events.dispatchEvent(new Event('hello'));
      await loaded;
    })()`);
  };
  await page.type('#settings-form [name="captureName"]', 'Half typed {ev');
  await srv.api('PUT', '/api/config', { setTemplate: '{artist} elsewhere.mp4' });
  await back();
  assert.equal(await value('#settings-form [name="captureName"]'), 'Half typed {ev');
  assert.equal(await page.evaluate('document.activeElement.name'), 'captureName', 'the cursor too');
  assert.equal(await value('#settings-form [name="setTemplate"]'), '{artist} elsewhere.mp4', 'what nobody typed in is up to date');
  await page.type('#settings-form [name="setTemplate"]', config.setTemplate);
  await page.type('#settings-form [name="captureName"]', `  ${config.captureName} `);
  await page.click('#settings-form button[type="submit"]');
  await page.waitFor(`document.querySelector('#settings-form [name="captureName"]').value === ${q(config.captureName)}`, { what: 'the box to show what was saved' });

  await page.click('nav [data-view="capture"]');
  await page.type('.stream [name="channelUrl"]', 'https://example.com/half');
  await page.type('[name="retrySeconds"]', '77');
  await page.evaluate(`document.querySelector('.stream [name="channelUrl"]').focus()`);
  await back();
  assert.deepEqual([await value('.stream [name="channelUrl"]'), await value('[name="retrySeconds"]')], ['https://example.com/half', '77']);
  assert.equal(await page.evaluate('document.activeElement.name'), 'channelUrl');
  // A box you just added is empty, and stays too.
  await page.click('#stream-add');
  const boxes = await count('.stream');
  await back();
  assert.equal(await count('.stream'), boxes);
  // Another preset starts over.
  const name = config.preset;
  const other = config.presets.find((p) => p.name !== name).name;
  for (const p of [other, name]) {
    await page.click('#preset');
    await page.click(`#preset-menu [data-preset="${p}"]`);
    await page.waitFor(`document.querySelector('#preset .name').textContent === ${q(p)}`);
  }
  await page.waitFor(`document.querySelector('[name="channelUrl"]').value === 'https://example.com/half' && document.querySelector('[name="retrySeconds"]').value === '77'`, { what: 'what was saved for that stream' });
  await srv.api('PUT', '/api/config', { streams: config.streams, retrySeconds: config.retrySeconds });
  await page.goto(`${srv.url}/?typed#capture`);
  await page.waitFor(`document.querySelector('.stream [name="channelUrl"]')?.value === ${q(config.channelUrl)}`);
});

test('a preset keeps several streams', ready, async () => {
  await page.click('nav [data-view="capture"]');
  await page.type('.stream [name="channelUrl"]', 'https://example.com/main');
  await page.click('#stream-add');
  const box = (i, name) => `.stream[data-i="${i}"] [name="${name}"]`;
  await page.type(box(0, 'stage'), 'Main');
  await page.type(box(1, 'stage'), 'Tent');
  await page.type(box(1, 'channelUrl'), 'https://example.com/tent');
  // Every file is named, as you type. Two streams that have nothing to do with each other just have their names.
  const files = async () => JSON.parse(await page.evaluate(`JSON.stringify([...document.querySelectorAll('#capture-files li:not(.event)')].map((e) => e.textContent))`));
  const ready = async () => JSON.parse(await page.evaluate(`JSON.stringify([...document.querySelectorAll('.stream .ready')].map((e) => e.textContent.trim()))`));
  assert.deepEqual(await files(), ['Main.ts', 'Tent.ts']);
  assert.deepEqual([await ready(), await visible(box(0, 'event'))], [['Ready', 'Ready'], false]);
  // The stages of one event share its name, typed once.
  await page.click(box(0, 'multi'));
  assert.deepEqual([await files(), await ready()], [['event name - Main.ts', 'Tent.ts'], ['Needs an Event Name', 'Ready']]);
  await page.type(box(0, 'event'), 'Day 1');
  await page.click(box(1, 'multi'));
  assert.equal(await value(box(1, 'event')), 'Day 1');
  assert.deepEqual(await files(), ['Day 1 - Main.ts', 'Day 1 - Tent.ts']);
  await page.type(box(1, 'stage'), 'main');
  assert.deepEqual(await ready(), ['Needs a Different Name', 'Needs a Different Name']);
  await page.type(box(1, 'stage'), '');
  assert.deepEqual(await files(), ['Day 1 - Main.ts', 'Day 1 - stage name.ts']);
  await page.type(box(1, 'stage'), 'Tent: B/C');
  assert.deepEqual(await files(), ['Day 1 - Main.ts', 'Day 1 - Tent_ B_C.ts'], 'as the file will really be called');
  assert.deepEqual(await ready(), ['Ready', 'Ready']);
  await page.type(box(1, 'stage'), 'Tent');
  await page.evaluate('document.activeElement.blur()');
  assert.deepEqual([await count('.stream [data-start]'), await visible('#capture-stop')], [2, false], 'each has its own Start');
  await srv.waitFor(async () => (await srv.state()).config.streams.length === 2, { what: 'the streams to be saved' });
  await page.click('#preset');
  await page.click('#preset-menu [data-preset="Neon Picnic"]');
  await page.waitFor(`document.querySelector('#preset .name').textContent === 'Neon Picnic' && document.querySelectorAll('.stream').length === 1`, { what: 'the one stream of the other preset' });
  assert.equal(await value('.stream [name="channelUrl"]'), 'https://www.twitch.tv/neonpicnic');
  await page.click('#preset');
  await page.click('#preset-menu [data-preset="Desert Fest"]');
  await page.waitFor(`document.querySelectorAll('.stream').length === 2`, { what: 'both streams again' });
  await page.click('#preset');
  await page.click('#preset-menu [data-preset="Neon Picnic"]');
  await page.waitFor(`document.querySelector('#preset .name').textContent === 'Neon Picnic'`);
});

test('what records a stream follows from its link, and every stream has its own quality', ready, async () => {
  const before = (await srv.state()).config.preset;
  await srv.api('POST', '/api/preset', { action: 'use', name: 'Any Show' });
  await srv.api('PUT', '/api/config', { outputDir: REC, setsDir: MEGA, streams: [] });
  await page.goto(`${srv.url}/?links=1#capture`);
  await page.waitFor(`document.querySelector('#preset .name').textContent === 'Any Show' && document.querySelector('.stream')`);
  const link = (i) => `.stream[data-i="${i}"] [name="channelUrl"]`;
  const tools = () => page.evaluate(`JSON.stringify([...document.querySelectorAll('.stream')].map((s) => [s.querySelector('[name="tool"]').value, s.querySelector('.service').textContent, s.querySelector('h2').textContent]))`).then(JSON.parse);
  const choices = (key, i = 0) => page.evaluate(`[...document.querySelector('.stream[data-i="${i}"] [name="${key}"]').options].map((o) => o.text).join(', ')`);
  assert.deepEqual([await count('.stream'), await visible('.stream [name="event"]'), await text('.stream [data-start]'), await text('.ready span')], [1, false, 'Start Capture', 'Paste a Link'], 'an empty tile, ready for a link');
  assert.equal(await visible('.stream .with'), false, 'nothing to choose yet');
  await page.type(link(0), 'https://www.youtube.com/@neonpicnic');
  assert.deepEqual(await tools(), [['yt-dlp', 'YouTube', 'neonpicnic']]);
  assert.equal(await choices('quality'), 'Best, Up to 4K, Up to 1440p, Up to 1080p, Up to 720p, Up to 480p');
  await page.type('.stream [name="stage"]', 'Day 1');
  assert.equal(await text('#capture-files'), 'Day 1.tsor .mp4 for a finished video');
  await page.type(link(0), 'https://www.twitch.tv/neonpicnic');
  assert.deepEqual(await tools(), [['streamlink', 'Twitch', 'neonpicnic']]);
  assert.equal(await choices('quality'), 'Best, Up to 1080p, Up to 720p, Up to 480p, Up to 360p');
  assert.equal(await visible('.stream .with'), false, 'Twitch and YouTube each go with one tool');
  await page.type(link(0), 'https://www.twitch.tv/videos/123');
  assert.equal((await tools())[0][0], 'yt-dlp', 'a finished video');
  await page.type(link(0), 'https://www.twitch.tv/neonpicnic');
  // A link that's pasted anywhere is one more stream, but not twice.
  await page.evaluate('document.activeElement.blur()');
  const paste = (text) => page.evaluate(`{ const d = new DataTransfer(); d.setData('text', ${q(text)}); document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }`);
  await paste('not a link');
  await paste('https://twitch.tv/NeonPicnic/');
  assert.equal(await count('.stream'), 1);
  await paste('https://youtu.be/abc');
  assert.deepEqual((await tools()).map((t) => t[0]), ['streamlink', 'yt-dlp']);
  assert.equal(await page.evaluate('document.activeElement.name'), 'stage', 'it needs a name');
  // Its own quality, from the app's own list. The other one keeps what it had.
  await page.click('.stream[data-i="1"] .row:has([name="quality"]) button.select');
  await page.click('.menu.choices:not([hidden]) button:nth-of-type(4)');
  await srv.waitFor(async () => (await srv.state()).config.streams[1]?.quality === '1080', { what: 'the quality to be saved' });
  const { streams } = (await srv.state()).config;
  assert.deepEqual(streams.map((s) => [s.tool, s.quality]), [['streamlink', 'best'], ['yt-dlp', '1080']]);
  // The other recorder, by hand: it stays, whatever the link.
  await page.type(link(0), 'https://example.com/live');
  await page.click('.stream[data-i="0"] .row:has([name="tool"]) button.select');
  await page.click('.menu.choices:not([hidden]) button:nth-of-type(2)');
  await page.type(link(0), 'https://example.com/live2');
  assert.equal((await tools())[0][0], 'yt-dlp');
  await page.type(link(0), 'https://www.twitch.tv/neonpicnic2');
  assert.equal((await tools())[0][0], 'streamlink', 'but never for Twitch');
  await page.click('.stream[data-i="1"] [data-remove]');
  assert.deepEqual([await count('.stream'), await value('.stream [name="stage"]')], [1, 'Day 1'], 'the name stays');
  await page.type('.stream [name="stage"]', '');
  await page.type(link(0), '');
  await page.evaluate('document.activeElement.blur()');
  await srv.waitFor(async () => { const { streams: left } = (await srv.state()).config; return left.length === 1 && !left[0].url; }, { what: 'nothing to be left' });
  await srv.api('PUT', '/api/config', { streams: [], streamQuality: 'best', videoQuality: 'best' });
  await srv.api('POST', '/api/preset', { action: 'use', name: before });
  await page.goto(`${srv.url}/?links=done`);
  await page.waitFor(`document.querySelector('#preset .name').textContent === ${q(before)}`);
  assert.deepEqual(page.errors, []);
});

test('Open Video: a video from this computer, straight into Cut Sets', ready, async () => {
  const own = path.join(tmp, 'My Own Show.mkv');
  execFileSync(FFMPEG, ['-v', 'error', '-y', '-i', path.join(REC, 'Neon-99.mp4'), '-c', 'copy', own]);
  const { preset } = (await srv.state()).config;
  await srv.api('POST', '/api/preset', { action: 'use', name: 'Any Show' });
  await srv.api('PUT', '/api/config', { outputDir: REC, setsDir: MEGA });
  await page.goto(`${srv.url}/?own=1#open`);
  await page.waitFor(`document.querySelector('#video-dlg').open`, { what: 'the window' });
  assert.equal(await page.evaluate(`document.activeElement.id`), 'video-path');
  await page.key('Escape');
  assert.equal(await page.evaluate(`document.querySelector('#video-dlg').open`), false);
  await page.goto(`${srv.url}/?own=2#open`);
  await page.waitFor(`document.querySelector('#video-dlg').open`, { what: 'the window again' });
  await page.type('#video-path', path.join(tmp, 'nothing.mp4'));
  await page.key('Enter');
  await page.waitFor(`document.querySelector('#video-problem').textContent.includes("isn't there")`, { what: 'the reason' });
  assert.ok(await page.evaluate(`document.querySelector('#video-open').disabled`));
  await page.type('#video-path', own);
  await page.evaluate('document.activeElement.blur()');
  await page.waitFor(`!document.querySelector('#video-open').disabled`, { what: 'what it is' });
  assert.equal(await value('#video-form [name="event"]'), 'My Own Show');
  assert.match(await text('#video-name'), /My Own Show\.mp4/);
  await page.type('#video-form [name="event"]', 'Own Day');
  await page.click('#video-open');
  await page.waitFor(`!document.querySelector('#video-dlg').open && !document.querySelector('#view-cut').hidden && document.querySelector('#cut-source').value === 'Own Day.mp4' && document.querySelector('#video').readyState >= 1`, { what: 'the video in Cut Sets' });
  await page.waitFor(`document.querySelector('#cut-event').value === 'Own Day'`, { what: 'its event' }); // comes with the saved sets
  await srv.api('POST', '/api/preset', { action: 'use', name: preset });
  await srv.waitFor(async () => (await srv.state()).jobs.every((j) => !['queued', 'running'].includes(j.status)), { what: 'the analysis' });
  fs.rmSync(path.join(REC, 'Own Day.mp4'), { maxRetries: 20, retryDelay: 200, force: true });
});

test('the rail: tabs of one size, the preset clear of the edges, and names that go in a small window', ready, async () => {
  try {
    for (const [width, height, names] of [[1500, 900, true], [1101, 900, true], [1000, 680, false], [720, 500, false]]) {
      await page.viewport(width, height);
      const { tabs, rail, preset, gear, name } = JSON.parse(await page.evaluate(`(() => { const box = (e) => e.getBoundingClientRect(); const one = (s) => box(document.querySelector(s)); return JSON.stringify({ tabs: [...document.querySelectorAll('.tabs button')].map(box).filter((b) => b.width), rail: one('.rail'), preset: one('#preset'), gear: one('#gear'), name: one('.tabs span').width }); })()`));
      assert.equal(new Set(tabs.map((b) => `${b.width}×${b.height}`)).size, 1, `${width}`);
      assert.ok(tabs.every((b, i) => !i || b.top >= tabs[i - 1].bottom), 'under each other');
      assert.ok(gear.top > tabs.at(-1).bottom && preset.top >= gear.bottom && rail.bottom - preset.bottom >= 4 && preset.right <= rail.right, `${width}: ${JSON.stringify({ gear, preset, rail })}`);
      assert.equal(name > 10, names, `the names at ${width}`);
      assert.equal(await page.evaluate(`document.querySelector('#gear').textContent.trim()`), 'Settings', 'a screen reader still has them');
    }
  } finally { await page.viewport(1500, 1000); }
});

test('Cut Sets opens no video by itself: not at the start, not after a restart, and not after the open one was deleted', ready, async () => {
  for (const name of ['Gone 1.mp4', 'Gone 2.mp4']) fs.copyFileSync(path.join(REC, 'Neon-99.mp4'), path.join(REC, name));
  const one = await openBrowser();
  const look = () => one.evaluate(`JSON.stringify([...['#cut-source', '#cut-event'].map((q) => document.querySelector(q).value), document.querySelector('#cut-source').selectedOptions[0]?.textContent, document.querySelector('#video').hasAttribute('src'), document.querySelectorAll('#sets .set').length, document.querySelector('#cut-close').disabled, document.querySelector('#cut-event').disabled, ...['#duration', '#src-info', '#loud-status', '#cut-saved'].map((q) => document.querySelector(q).textContent)])`).then(JSON.parse);
  const nothing = ['', '', 'Choose a Video…', false, 0, true, true, '', '', '', ''];
  try {
    await one.goto(`${srv.url}/#cut`);
    await one.waitFor(`document.querySelectorAll('#cut-source option').length > 2`, { what: 'the videos to choose from' });
    await sleep(500);
    assert.deepEqual(await look(), nothing, 'at the start');
    const shown = () => one.evaluate(`JSON.stringify(['#cut-empty', '#cut-main', '#cut-open'].map((q) => document.querySelector(q).getClientRects().length > 0))`).then(JSON.parse);
    assert.deepEqual(await shown(), [true, false, true], 'a place to open one instead');
    await one.waitFor(`[...document.querySelectorAll('.recent img')].filter((i) => i.naturalWidth > 0).length === 3`, { what: 'a picture out of each of three videos' });
    for (const [key, then] of [['n', 'add your sets'], ['c', 'make a clip']]) {
      await one.evaluate(`document.querySelector('#toasts').replaceChildren(), document.activeElement.blur()`);
      await one.key(key);
      assert.equal(await one.evaluate(`document.querySelector('#toasts').textContent`), `No video is open. Open one first, then ${then}.`, key);
    }
    const play = () => one.evaluate(`{ const p = document.querySelector('#play'); JSON.stringify([p.disabled, Number(getComputedStyle(p).opacity) < 1]) }`).then(JSON.parse);
    assert.deepEqual(await play(), [true, true], 'Play is faded and off');
    await one.evaluate(`document.querySelector('#toasts').replaceChildren(), document.activeElement.blur()`);
    await one.key(' ');
    assert.equal(await one.evaluate(`document.querySelector('#toasts').textContent`), '', 'and Space does nothing');
    assert.deepEqual(await look(), nothing, 'after every button');
    await one.click('nav [data-view="files"]');
    await one.click('nav [data-view="cut"]');
    await sleep(300);
    assert.deepEqual(await look(), nothing, 'after another tab');
    await one.chooseVideo('Gone 1.mp4');
    await one.waitFor(`document.querySelector('#src-info').textContent.includes('·') && !document.querySelector('#cut-event').disabled`, { what: 'the video', timeout: 30000 });
    assert.deepEqual(await play(), [false, false], 'Play works with a video');
    await one.goto(`${srv.url}/?again#cut`);
    await one.waitFor(`document.querySelectorAll('#cut-source option').length > 2`, { what: 'the videos after a restart' });
    await sleep(500);
    assert.deepEqual(await look(), nothing, 'after a restart, although it was still open');
    await one.chooseVideo('Gone 2.mp4');
    await one.waitFor(`document.querySelector('#src-info').textContent.includes('·')`, { what: 'the other video', timeout: 30000 });
    // Until its sound was analyzed the app refuses to delete it. The page knows when that's done; before, the job may not even have started.
    await one.waitFor(`document.querySelector('#loud-status').dataset.state === 'done'`, { what: 'the analysis', timeout: 30000 });
    await one.click('nav [data-view="files"]');
    await one.click('[data-file="Gone 2.mp4"] .who');
    await one.click('#file-acts [data-act="delete"]');
    await one.waitFor(`document.querySelector('#dlg').open`, { what: 'the question' });
    await one.click('#dlg-ok');
    await one.waitFor(`!document.querySelector('[data-file="Gone 2.mp4"]')`, { what: 'it to be gone' });
    await one.click('nav [data-view="cut"]');
    await sleep(300);
    assert.deepEqual(await look(), nothing, 'after it was deleted');
    assert.deepEqual(await play(), [true, true], 'Play is off again');
    assert.deepEqual(one.errors, []);
  } finally {
    await one.close();
    for (const name of ['Gone 1.mp4', 'Gone 2.mp4']) fs.rmSync(path.join(REC, name), { force: true, maxRetries: 20, retryDelay: 200 });
  }
});

test('Close Video puts it away with its sets saved, and nothing opens by itself after that', ready, async () => {
  const one = await openBrowser();
  try {
    await one.goto(`${srv.url}/#files`);
    await one.openFile('Neon-99.mp4');
    const open = () => one.waitFor(`document.querySelector('#src-info').textContent.includes('·') && document.querySelector('#loud-status').dataset.state === 'done'`, { what: 'the video to be read', timeout: 30000 });
    const sets = () => one.evaluate(`document.querySelectorAll('#sets .set').length`);
    await open();
    const before = await sets();
    await one.evaluate(`document.querySelector('#video').currentTime = 3, new Promise((r) => document.querySelector('#video').addEventListener('seeked', r, { once: true }))`);
    await one.click('#set-add');
    assert.equal(await sets(), before + 1);
    await one.click('#cut-close'); // right away: the new set isn't saved yet
    const empty = () => one.evaluate(`JSON.stringify([document.querySelector('#cut-source').value, document.querySelector('#video').hasAttribute('src'), document.querySelectorAll('#sets .set').length, document.querySelector('#cut-event').value, document.querySelector('#cut-close').disabled])`).then(JSON.parse);
    assert.deepEqual(await empty(), ['', false, 0, '', true]);
    const place = () => one.evaluate(`document.querySelector('#cut-empty').getClientRects().length > 0`);
    assert.equal(await place(), true, 'the place to open one is back');
    await one.click('nav [data-view="files"]');
    await one.click('nav [data-view="cut"]');
    await sleep(400);
    assert.deepEqual(await empty(), ['', false, 0, '', true], 'it stays closed');
    await one.evaluate(`document.querySelector('#set-add').click()`);
    assert.equal(await sets(), 0, 'no set without a video');
    await one.chooseVideo('Neon-99.mp4');
    await open();
    assert.equal(await sets(), before + 1, 'the sets are back');
    assert.equal(await place(), false);
    assert.equal(await one.evaluate(`[...document.querySelectorAll('#cut-source option')].some((o) => !o.value)`), false);
    assert.equal(await one.evaluate(`document.querySelector('#conn').hidden`), true, 'nothing to say about the connection');
    assert.deepEqual(one.errors, []);
  } finally { await one.close(); }
});

test('a theme is used at once and stays', ready, async () => {
  await page.click('#gear');
  await page.click('[data-pane="look"]');
  await page.click('.theme:nth-child(2) .look');
  await srv.waitFor(async () => (await srv.state()).config.theme === 'light', { what: 'the theme to be saved' });
  assert.ok((await (await fetch(`${srv.url}/`)).text()).includes('data-theme="light"'), 'the page starts in it');
  assert.equal(await page.evaluate('getComputedStyle(document.body).backgroundColor'), 'rgb(238, 240, 243)');
  await page.click('.theme:nth-child(1) .look');
  await page.click('#settings-close');
  assert.equal(await visible('#view-settings'), false);
});

test('the open Jobs drawer keeps its height when a job starts by itself or ends, says how they went, and closes when nothing is left', ready, async () => {
  await srv.waitFor(async () => (await srv.state()).jobs.every((j) => !['queued', 'running'].includes(j.status)), { what: 'the jobs of earlier tests' });
  await srv.api('POST', '/api/jobs/clear', {});
  await page.click('nav [data-view="capture"]');
  await page.waitFor(`!document.querySelector('#jobs-list li')`, { what: 'an empty list to start with' });
  await page.evaluate(`document.querySelector('#jobs').classList.contains('open') || document.querySelector('#jobs-toggle').click()`);
  await sleep(400);
  const height = () => page.evaluate(`document.querySelector('#jobs').offsetHeight`);
  const before = await height();
  await page.evaluate(`window.heights = new Set(); window.watching = new ResizeObserver(() => heights.add(document.querySelector('#jobs').offsetHeight)); watching.observe(document.querySelector('#jobs'))`);
  await srv.api('POST', '/api/loudness', { file: 'Neon-99.mp4' });
  await page.waitFor(`document.querySelector('#jobs-list .job-status.done')`, { what: 'the analysis' });
  await sleep(300);
  assert.deepEqual(JSON.parse(await page.evaluate('watching.disconnect(), JSON.stringify([...heights])')), [before]);
  assert.equal(await text('#jobs-summary'), 'Ready', 'what the app does by itself is no job to talk about');
  // After a real one it says how it went, and closes: not while the mouse is on it.
  fs.copyFileSync(path.join(REC, 'Neon-99.mp4'), path.join(REC, 'Tuck.ts'));
  try {
    await page.click('.jobs-actions h2');
    await srv.api('POST', '/api/remux', { file: 'Tuck.ts' });
    await page.waitFor(`document.querySelector('#jobs-summary').textContent === '1 job finished'`, { what: 'what became of it' });
    await sleep(2200);
    const open = () => page.evaluate(`document.querySelector('#jobs').classList.contains('open')`);
    assert.equal(await open(), true, 'the mouse is on it');
    await page.click('.stream [name="stage"]');
    await page.waitFor(`!document.querySelector('#jobs').classList.contains('open')`, { what: 'it to close by itself', timeout: 8000 });
    await page.click('#jobs-toggle');
    await sleep(2500);
    assert.equal(await open(), true, 'opened by you, it stays');
    await page.click('#jobs-clear');
    await page.waitFor(`!document.querySelector('#jobs-list li') && document.querySelector('#jobs-summary').textContent === 'Ready'`, { what: 'an empty list' });
    await page.click('#jobs-toggle');
  } finally { for (const f of ['Tuck.ts', 'Tuck.mp4']) fs.rmSync(path.join(REC, f), { force: true, maxRetries: 20, retryDelay: 200 }); }
});

test('paths and words match this system', ready, async () => {
  await page.click('nav [data-view="capture"]');
  await page.type('.stream [name="stage"]', '100');
  assert.deepEqual([await text('#capture-path'), await text('#capture-files')], [REC, 'Neon-100.ts']);
});

test('the smallest window, also with everything larger, never scrolls sideways', ready, async () => {
  const views = JSON.parse(await page.evaluate(`JSON.stringify([...document.querySelectorAll('nav [data-view]')].filter((e) => e.getClientRects().length).map((e) => e.dataset.view))`));
  assert.ok(views.length >= 4);
  try {
    for (const wide of [false, true]) for (const width of [720, Math.floor(720 / sizeFactor('large')), 900, 1190]) {
      await letters(wide);
      await page.viewport(width, 800);
      for (const view of views) {
        await page.click(`nav [data-view="${view}"]`);
        await sleep(80);
        assert.ok(await nothingSticksOut(), `${view} at ${width}${wide ? ', with wide letters' : ''}`);
      }
    }
  } finally { await letters(false); await page.viewport(1500, 1000); }
});

test('the page inside the app: its menu, sizes, and what moves the window', ready, async () => {
  const app = await openBrowser();
  try {
    const items = (...labels) => labels.map((label) => ({ label, keys: '' }));
    await app.initScript(`window.sent = []; window.kandi = {
      start: async () => ({ mac: false, menus: ${JSON.stringify([{ label: 'File', items: items('Open in Browser', 'Quit') }, { label: 'Help', items: items('Tutorials', 'About') }])} }),
      run: (id) => window.sent.push('run ' + id), frame() {}, window() {}, onAsk(fn) { window.askPage = (what) => fn({ what }); }, answer() {},
    };`);
    await app.goto(`${srv.url}/#settings`);
    await app.waitFor(`document.querySelectorAll('#menus > div').length === 2 && document.querySelector('[name="size"]:checked')`, { what: 'the menu' });
    // Windows takes every click on something that moves the window, whatever is drawn over it.
    const drags = () => app.evaluate(`JSON.stringify([...document.querySelectorAll('*')].filter((e) => getComputedStyle(e).getPropertyValue('app-region') === 'drag').map((e) => (e.closest('#titlebar') ? 'titlebar' : e.id || e.className)))`).then(JSON.parse);
    assert.deepEqual([...new Set(await drags())], ['titlebar']);
    // The logo is in the middle of that bar, and never on top of the menus, the update button or the window's own buttons.
    for (const [width, badge, shows] of [[1500, true, true], [1500, false, true], [960, true, true], [720, false, true], [720, true, false]]) {
      await app.viewport(width, 950);
      const at = JSON.parse(await app.evaluate(`(() => { const b = document.querySelector('#update-badge'); b.hidden = ${!badge}; b.textContent = 'Update to 3.10.12';
        const box = (s) => document.querySelector(s).getBoundingClientRect(); const logo = box('.titlebar .brand');
        return JSON.stringify({ shows: logo.width > 0, off: (logo.left + logo.right) / 2 - innerWidth / 2, left: logo.left - Math.max(box('#menus').right, box('#update-badge').right), right: box('#win-buttons').left - logo.right }); })()`));
      assert.equal(at.shows, shows, `the logo at ${width}`);
      if (shows) assert.ok(Math.abs(at.off) <= 1 && at.left > 8 && at.right > 8, `${width}: ${JSON.stringify(at)}`);
    }
    await app.evaluate(`document.querySelector('#update-badge').hidden = true`);
    await app.viewport(1500, 950);
    assert.equal(await app.evaluate(`document.querySelector('#gear').getAttribute('aria-current') + document.querySelectorAll('.tabs [aria-selected="true"]').length`), 'page1', 'the gear is lit over the screen that Settings is on');
    for (const [menu, item, id] of [[1, 1, '0.0'], [2, 1, '1.0'], [2, 2, '1.1']]) {
      await app.click(`#menus > div:nth-child(${menu}) > button`);
      assert.deepEqual(await drags(), [], 'nothing does while a menu is open');
      await app.click(`#menus > div:nth-child(${menu}) [role="menuitem"]:nth-of-type(${item})`);
      assert.equal(await app.evaluate('window.sent.at(-1)'), `run ${id}`);
    }
    assert.equal(await app.evaluate(`document.querySelectorAll('[name="size"]').length`), 3);
    // Everything under the menu bar gets larger. The bar, the logo and the window's buttons don't.
    const sizes = () => app.evaluate(`JSON.stringify(['.titlebar', '.titlebar .brand', '#win-buttons', '#gear', '.settings-side'].map((s) => document.querySelector(s).getBoundingClientRect().height))`).then(JSON.parse);
    await app.click('[data-pane="look"]');
    const usual = await sizes();
    await app.click('#size label:nth-child(3)');
    await sleep(300);
    const large = await sizes();
    assert.deepEqual(large.slice(0, 3), usual.slice(0, 3));
    assert.ok(large[3] > usual[3] * 1.05, `${large} after ${usual}`);
    await srv.waitFor(async () => (await srv.state()).config.size === 'large', { what: 'the size to be saved' });
    await app.click('#size label:nth-child(2)');
    // What's New: for the version that's running, without leaving the app.
    const { version } = await srv.state();
    const news = `document.querySelector('#dlg').open && document.querySelector('#dlg-title').textContent === "What's New in KandiCUT ${version}"`;
    await app.evaluate(`void askPage('news')`);
    await app.waitFor(news, { what: "What's New" });
    assert.ok(await app.evaluate(`document.querySelectorAll('#dlg .news li').length`) > 0);
    await app.click('#dlg-ok');
    await app.evaluate(`void askPage('about')`);
    await app.waitFor(`document.querySelector('#dlg').open && document.querySelector('.about')`, { what: 'About' });
    assert.equal(await app.evaluate('document.activeElement.id'), 'dlg-ok', 'Close has the focus, not a link');
    assert.deepEqual(await app.evaluate(`[...document.querySelectorAll('.about a')].map((a) => a.href)`), ['https://github.com/ChampsDJ/kandicut'], 'the rest is in the menu');
    await app.click('#dlg-ok');
    await app.waitFor(`!document.querySelector('#dlg').open`);
    // Report a Problem: nothing opens by itself.
    await app.evaluate(`window.copied = [], navigator.clipboard.writeText = async (t) => { copied.push(t); }, void askPage('report')`);
    await app.waitFor(`document.querySelector('#dlg').open && document.querySelector('#report-email')`, { what: 'the window about a problem' });
    assert.equal(await app.evaluate(`document.querySelector('#report-email').href`), reportLink(version));
    const issue = new URL(await app.evaluate(`document.querySelector('#report-issue').href`));
    assert.equal(issue.origin + issue.pathname, 'https://github.com/ChampsDJ/kandicut/issues/new');
    assert.ok(issue.searchParams.get('body').includes(`KandiCUT ${version}`));
    await app.click('#report-address');
    await app.click('#report-details');
    const [address, details] = await app.evaluate('copied');
    assert.equal(address, 'webdev@champsentertainment.com');
    assert.match(details, new RegExp(`^KandiCUT ${version}\\n(Windows|macOS|Linux)\\n`));
    assert.ok(!details.includes(os.homedir()) && !/[\\\\/]/.test(details.replace(/https:\/\/[\w.-]+/g, '')), 'nothing about this computer'); // the Mac's ffmpeg has its maker's website in its version
    await app.click('#dlg-ok');
    assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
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
          st.config.outputDir = '/home/dj/KandiCUT';
          st.tools = { ...st.tools, streamlink: { ok: false, error: 'missing' }, ffmpeg: { ok: true, version: '7' }, ffprobe: { ok: true, version: '7' }, notes: [] };
          return Response.json(st);
        };
      }`);
      await other.goto(`${srv.url}/`);
      const get = (sel, prop) => other.evaluate(`document.querySelector(${q(sel)}).${prop}`);
      await other.waitFor(`document.querySelector('#capture-path').textContent.includes('/')`, { what: 'the page to load' });
      assert.equal(await get('#capture-path', 'textContent'), '/home/dj/KandiCUT');
      assert.equal(await get('#alt-key', 'textContent'), os === 'darwin' ? 'Option' : 'Alt');
      assert.match(await get('#tool-warn', 'textContent'), os === 'darwin' ? /brew install/ : /package manager/);
      await other.click('nav [data-view="files"]');
      await other.click('[data-file="Neon-99.mp4"] .who');
      await other.click('#file-acts [data-act="delete"]');
      await other.waitFor(`document.querySelector('#dlg').open`);
      assert.match(await get('#dlg-body', 'textContent'), /doesn't go to the Trash/);
      await other.click('#dlg-cancel');
      assert.deepEqual(other.errors, []);
    } finally {
      await other.close();
    }
  });
}

test("the app's usual window: Start Capture in view, no empty log, and the clicked tab is lit", ready, async () => {
  const preset = (await srv.state()).config.preset;
  await srv.api('POST', '/api/preset', { action: 'use', name: 'Any Show' });
  try {
    await page.viewport(1500, 914); // 950 less the window's own bar
    await page.goto(`${srv.url}/?window=1`);
    await page.waitFor(`document.querySelector('#preset .name')?.textContent === 'Any Show'`);
    // The machine that runs this may have no streamlink or yt-dlp. The app always does.
    await page.evaluate(`document.querySelector('#tool-warn').hidden = document.querySelector('#ytdlp-missing').hidden = true`);
    // Linux has wider letters: a few lines wrap there, and it's a short scroll away.
    if (process.platform !== 'linux') assert.ok(await page.evaluate(`document.querySelector('.stream [data-start]').getBoundingClientRect().bottom < document.querySelector('#page').getBoundingClientRect().bottom`), 'Start Capture is in view');
    assert.equal(await visible('.capture .log'), false, 'nothing to show yet');
    await page.click('nav [data-view="files"]');
    await sleep(400); // it fades
    const color = (view) => page.evaluate(`getComputedStyle(document.querySelector('nav [data-view="${view}"]')).backgroundColor`);
    assert.equal(await color('files'), await page.evaluate(`{ const s = document.createElement('i'); s.style.color = 'color-mix(in srgb, #ffcb45 16%, var(--rail))'; document.body.append(s); const c = getComputedStyle(s).color; s.remove(); c }`), 'lit, with the mouse still on it');
  } finally {
    await page.viewport(1500, 1000);
    await srv.api('POST', '/api/preset', { action: 'use', name: preset });
  }
});

test("a file that isn't a video says so in plain words, once", ready, async () => {
  const file = path.join(REC, 'Broken.mp4');
  fs.writeFileSync(file, 'x'.repeat(5000));
  try {
    const { status, json } = await srv.api('GET', '/api/probe?file=Broken.mp4');
    assert.equal(status, 500);
    assert.match(json.error, /^Couldn't read Broken\.mp4 as a video \([^[\]\\/]+\)\.$/, 'no codes, no path');
    await page.goto(`${srv.url}/?broken=1#files`);
    await page.openFile('Broken.mp4');
    await page.waitFor(`document.querySelector('#toasts').textContent.includes("Couldn't read Broken.mp4")`, { what: 'the message' });
    await sleep(500);
    assert.doesNotMatch(await text('#toasts'), /Audio analysis/);
  } finally { fs.rmSync(file, { force: true, maxRetries: 5, retryDelay: 200 }); }
});

test('two questions at once wait for each other, so one click never answers both', ready, async () => {
  await page.goto(`${srv.url}/?questions=1`);
  await page.waitFor(`document.querySelector('#conn').textContent === 'Connected'`);
  await page.evaluate(`import('/js/ui.js').then(({ dialog }) => {
    window.answers = [];
    dialog({ title: 'Delete This File?' }).then((ok) => answers.push(['delete', ok]));
    dialog({ title: 'Overwrite?' }).then((ok) => answers.push(['overwrite', ok]));
  })`);
  const answers = () => page.evaluate('JSON.stringify(answers)').then(JSON.parse);
  assert.equal(await text('#dlg-title'), 'Delete This File?', 'the first one stays');
  await page.click('#dlg-cancel');
  await page.waitFor(`document.querySelector('#dlg').open && document.querySelector('#dlg-title').textContent === 'Overwrite?'`, { what: 'the second question' });
  assert.deepEqual(await answers(), [['delete', false]]);
  // Closing the app asks right away: whatever was open counts as Cancel.
  await page.evaluate(`import('/js/ui.js').then(({ dialog }) => { dialog({ title: 'Quit?', first: true }).then((ok) => answers.push(['quit', ok])); })`);
  await page.waitFor(`document.querySelector('#dlg').open && document.querySelector('#dlg-title').textContent === 'Quit?'`, { what: 'the urgent question' });
  await page.click('#dlg-ok');
  await page.waitFor('answers.length === 3');
  assert.deepEqual(await answers(), [['delete', false], ['overwrite', false], ['quit', true]]);
});

test("saved sets that couldn't be read are never saved over", ready, async () => {
  fs.copyFileSync(path.join(REC, 'Neon-99.mp4'), path.join(REC, 'Kept.mp4'));
  await srv.api('PUT', '/api/project', { source: 'Kept.mp4', event: 'Kept', segments: [{ name: 'A', start: 1, end: 9, filename: 'a.mp4' }] });
  try {
    await page.goto(`${srv.url}/?kept=1#cut`);
    await page.waitFor(`document.querySelector('#cut-source option[value="Kept.mp4"]')`);
    await page.evaluate(`(() => {
      const real = window.fetch;
      window.fetch = (url, o) => (String(url).startsWith('/api/project') && o.method === 'GET' ? Promise.reject(new Error('gone')) : real(url, o));
      const s = document.querySelector('#cut-source'); s.value = 'Kept.mp4'; s.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await page.waitFor(`document.querySelector('#toasts').textContent.includes("Couldn't read the saved sets")`, { what: 'the warning' });
    await page.click('#set-add');
    await sleep(1200); // longer than it waits before saving
    assert.equal((await srv.api('GET', '/api/project?source=Kept.mp4')).json.project.segments[0].name, 'A');
  } finally { fs.rmSync(path.join(REC, 'Kept.mp4'), { force: true, maxRetries: 5, retryDelay: 200 }); }
});

test('the playhead is taken by its bead, the wheel zooms, and the panels are as large as you make them', ready, async () => {
  await page.goto(`${srv.url}/?hold#cut`);
  await page.chooseVideo('Neon-99.mp4');
  await page.waitFor(`document.querySelector('#loud-status').dataset.state === 'done' && document.querySelector('#duration').textContent.includes('01:00')`, { what: 'the video', timeout: 30000 });
  const now = () => page.evaluate(`document.querySelector('#video').currentTime`);
  const box = (sel) => page.evaluate(`JSON.stringify(document.querySelector(${q(sel)}).getBoundingClientRect())`).then(JSON.parse);
  await seekTo(30);
  const tl = await box('#tl-detail');
  const x = (t) => tl.left + (t / 60) * tl.width;
  await page.drag({ x: x(30) + 12, y: tl.top + 10 }, { x: x(40) + 12, y: tl.top + 10 });
  await page.waitFor(`!document.querySelector('#video').seeking`);
  assert.ok(near(await now(), 40, 0.4), `taken next to its middle it doesn't jump: ${await now()}`);
  const zoom = Number(await value('#zoom'));
  await page.evaluate(`document.querySelector('#tl-detail').dispatchEvent(new WheelEvent('wheel', { deltaY: -100, cancelable: true }))`);
  assert.ok(Number(await value('#zoom')) > zoom);
  // The panels.
  const [sets, time] = [await box('.sets-col'), await box('.timeline-block')];
  const tall = await box('[data-split="sets"]');
  await page.drag({ x: tall.left + 2, y: tall.top + 100 }, { x: tall.left - 98, y: tall.top + 100 });
  const wide = await box('[data-split="timeline"]');
  await page.drag({ x: wide.left + 300, y: wide.top + 2 }, { x: wide.left + 300, y: wide.top + 42 });
  await srv.waitFor(async () => { const { panels } = (await srv.state()).config; return near(panels.sets, sets.width + 100, 3) && near(panels.timeline, time.height - 40, 3); }, { what: 'both to be saved' });
  await page.goto(`${srv.url}/?held#cut`);
  await page.chooseVideo('Neon-99.mp4');
  assert.ok(near((await box('.sets-col')).width, sets.width + 100, 3), 'also the next time');
  await page.evaluate(`document.querySelectorAll('[data-split]').forEach((s) => s.dispatchEvent(new MouseEvent('dblclick')))`);
  assert.deepEqual([(await box('.sets-col')).width, (await box('.timeline-block')).height], [sets.width, time.height], 'a double-click brings the usual size back');
  await srv.waitFor(async () => { const { panels } = (await srv.state()).config; return !panels.sets && !panels.timeline; }, { what: 'that to be saved' });
  assert.deepEqual(page.errors, []);
});

test('a set opens with a click, its switch leaves it alone, and a right-click has its menu', ready, async () => {
  const seg = (name, start, more = {}) => ({ name, start, end: start + 10, filename: `${name}.mp4`, customFile: false, ...more });
  const { project } = (await srv.api('GET', '/api/project?source=Neon-99.mp4')).json;
  await page.goto(`${srv.url}/?rows#files`);
  await srv.api('PUT', '/api/project', { source: 'Neon-99.mp4', event: '99', segments: [seg('Ada', 0), seg('Bo', 10, { customFile: true, filename: 'mine.mp4' }), seg('Cy', 20)] });
  await page.goto(`${srv.url}/?rows2#cut`);
  await page.chooseVideo('Neon-99.mp4');
  await page.waitFor(`document.querySelectorAll('#sets .set').length === 3`, { what: 'the sets' });
  const open = () => page.evaluate(`[...document.querySelectorAll('#sets .set')].map((s) => s.querySelector('.fn').getClientRects().length).join('')`);
  assert.equal(await open(), '100', 'only the chosen one is open');
  await page.click(`${row(3)} .sw`);
  assert.deepEqual([await open(), await text('#export')], ['100', 'Export 2 Sets'], 'a switch only switches');
  await page.click(`${row(3)} .sw`);
  assert.equal(await text('#export'), 'Export All Sets');
  await page.click(`${row(2)} .num`);
  assert.equal(await open(), '010');
  const menu = () => page.evaluate(`[...document.querySelectorAll('#pop-menu button')].map((b) => b.textContent).join()`);
  await page.click(`${row(2)} [data-act="more"]`);
  assert.equal(await menu(), 'Merge Up,Automatic File Name,Delete Set');
  await page.click('#pop-menu [data-act="auto-fn"]');
  assert.match(await value(`${row(2)} .fn`), /^bo_mix/);
  await page.evaluate(`{ const n = document.querySelector('${row(1)} .num'), r = n.getBoundingClientRect(); n.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 5, clientY: r.top + 5 })); }`);
  assert.equal(await menu(), 'Delete Set', 'nothing above the first one to merge with');
  await page.click('#pop-menu [data-act="del"]');
  assert.deepEqual([await count('#sets .set'), await visible('#pop-menu')], [2, false]);
  await page.click('#undo');
  assert.equal(await count('#sets .set'), 3);
  await sleep(1200); // it saves by itself: put the sets back after that
  await page.goto(`${srv.url}/?rows=done`);
  await srv.api('PUT', '/api/project', project);
});

test('a video dropped on the window opens, wherever you are', ready, async () => {
  const app = await openBrowser();
  try {
    await app.initScript(`window.kandi = { start: async () => ({ mac: false, menus: [] }), run() {}, frame() {}, window() {}, onAsk() {}, answer() {}, pathOf: () => window.dropped };`);
    await app.goto(`${srv.url}/#files`);
    await app.waitFor(`document.querySelector('[data-file="Neon-99.mp4"]')`, { what: 'the page' });
    const drop = (file) => app.evaluate(`{ window.dropped = ${q(file)}; const d = new DataTransfer(); d.items.add(new File(['x'], 'x.mp4'));
      const on = (type) => { const e = new DragEvent(type, { dataTransfer: d, bubbles: true, cancelable: true }); document.body.dispatchEvent(e); return e.defaultPrevented; }; JSON.stringify([on('dragover'), document.documentElement.classList.contains('dropping'), on('drop'), document.documentElement.classList.contains('dropping')]) }`).then(JSON.parse);
    const other = path.join(tmp, 'Dropped.mp4');
    fs.copyFileSync(path.join(REC, 'Neon-99.mp4'), other);
    assert.deepEqual(await drop(other), [true, true, true, false]);
    await app.waitFor(`document.querySelector('#video-dlg').open && document.querySelector('#video-form [name="event"]').value === 'Dropped' && !document.querySelector('#video-open').disabled`, { what: 'Open Video, filled in' });
    makeClip(path.join(REC, 'Mine.mp4'), { seconds: 3, pix: 'yuv420p' });
    await drop(path.join(REC, 'Mine.mp4'));
    await app.waitFor(`!document.querySelector('#view-cut').hidden && document.querySelector('#cut-source').value === 'Mine.mp4'`, { what: 'a recording of your own to open right away' });
    await app.waitFor(`document.querySelector('#loud-status').dataset.state === 'done'`, { what: 'its sound' });
    assert.deepEqual(app.errors, []);
  } finally { await app.close(); fs.rmSync(path.join(REC, 'Mine.mp4'), { force: true, maxRetries: 20, retryDelay: 200 }); }
});

test('no errors in the page, and the real settings were never touched', ready, () => {
  assert.deepEqual(page.errors, []);
  assert.equal(realConfigStamp(), REAL_CONFIG_BEFORE);
});
