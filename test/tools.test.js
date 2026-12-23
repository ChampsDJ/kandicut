// The newer tools of the page, clicked through in headless Chrome: undo, extras, one file with chapters, the
// tracklist, clips, the watch list and notifications. Throwaway folders and settings.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHistory } from '../public/js/undo.js';
import { channelName } from '../public/js/time.js';
import { builtInPresets } from '../server/presets.js';
import { startServer, makeClip, FFMPEG, FFPROBE, ROOT, tempDir, sleep } from './helpers/harness.js';
import { findChrome, openBrowser } from './helpers/browser.js';

const ready = FFMPEG && FFPROBE && findChrome() ? {} : { skip: 'needs Chrome (or Edge/Chromium) and ffmpeg' };
const tmp = tempDir('tools-test');
const [REC, SETS] = [path.join(tmp, 'rec'), path.join(tmp, 'sets')];
let srv;
let page;

before(async () => {
  if (ready.skip) return;
  for (const d of [REC, SETS]) fs.mkdirSync(d);
  makeClip(path.join(REC, 'Vol 7.mp4'), { seconds: 60, size: '640x360', pix: 'yuv420p' });
  srv = await startServer({ config: { outputDir: REC, setsDir: SETS, streamlinkPath: path.join(ROOT, 'test', 'fixtures', 'fake-streamlink.mjs'), preset: 'Any Show', presets: builtInPresets() }, env: { KANDI_WATCH_SECONDS: '1' } });
  await srv.api('PUT', '/api/project', { source: 'Vol 7.mp4', event: 'Vol 7', segments: [{ name: 'Crux', start: 5, end: 25 }, { name: 'Ada Vale', start: 30, end: 55 }] });
  page = await openBrowser({ width: 1500, height: 950 });
  await page.goto(`${srv.url}/#cut`);
  await page.waitFor(`document.querySelectorAll('#sets .set').length === 2 && document.querySelector('#video').readyState >= 1`, { what: 'the sets' });
});
after(async () => {
  await page?.close();
  await srv?.stop();
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

const count = () => page.evaluate(`document.querySelectorAll('#sets .set').length`);
const value = (sel) => page.evaluate(`document.querySelector(${JSON.stringify(sel)}).value`);
const text = (sel) => page.evaluate(`document.querySelector(${JSON.stringify(sel)}).textContent`);
const blur = () => page.evaluate('document.activeElement.blur()');
const press = (key, more = '') => page.evaluate(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: '${key}', bubbles: true, cancelable: true, ctrlKey: true ${more} }))`);
const open = () => page.waitFor(`document.querySelector('#dlg').open`, { what: 'the window' });
const shut = async (how = '#dlg-cancel') => { await page.click(how); await page.waitFor(`!document.querySelector('#dlg').open`); await sleep(50); };
const jobs = async (type) => { const all = (await srv.state()).jobs.filter((j) => j.type === type); return srv.waitJobs(all.map((j) => j.id)); };

test('undo and redo: every change, a typed word at once, and a text box keeps its own', ready, async () => {
  assert.equal(await page.evaluate(`document.querySelector('#undo').disabled && document.querySelector('#redo').disabled`), true);
  await page.click('#sets .set:nth-child(2) [data-act="merge"]');
  assert.equal(await count(), 1);
  await page.type('#sets .set input.name', 'Somebody Else');
  await blur();
  await page.click('#undo');
  assert.equal(await value('#sets .set input.name'), 'Crux');
  await press('z');
  assert.equal(await count(), 2);
  assert.equal(await value('#sets .set:nth-child(2) input.name'), 'Ada Vale');
  assert.equal(await page.evaluate(`document.querySelector('#undo').disabled`), true, 'back at the start');
  await press('y');
  await press('Z', ', shiftKey: true');
  assert.equal(await value('#sets .set input.fn'), 'Somebody Else - Vol 7.mp4', 'file names come along');
  await page.evaluate(`document.querySelector('#sets .set input.name').focus()`);
  await press('z');
  assert.equal(await count(), 1, 'in a text box it is about the text');
  await blur();
  await press('z');
  await press('z');
  assert.equal(await count(), 2);
  await srv.waitFor(async () => (await srv.api('GET', '/api/project?source=Vol%207.mp4')).json.project.segments.length === 2, { what: 'the sets to be saved again' });
});

test('extras are saved in the preset, and one file gets the chapters', ready, async () => {
  await page.click('#extras-change');
  await open();
  await page.click('[name="oneFile"]');
  await page.evaluate(`{ const s = document.querySelector('[name="fadeOut"]'); s.value = '2'; s.dispatchEvent(new Event('input', { bubbles: true })); }`);
  await shut('#dlg-ok');
  await page.waitFor(`document.querySelector('#format-now').textContent === 'Original · one file with chapters · fades'`, { what: 'the line about the format' });
  const { extras } = (await srv.state()).config;
  assert.deepEqual([extras.oneFile, extras.fadeOut, extras.details], [true, 2, true]);
  await page.click('#export');
  await open();
  assert.match(await text('#dlg-body'), /Vol 7 - Full Show\.mp4.*With 2 chapters: Crux, Ada Vale\./s);
  await shut('#dlg-ok');
  const file = path.join(SETS, 'Vol 7 - Full Show.mp4');
  await srv.waitFor(() => fs.existsSync(file), { what: 'the one file' });
  await jobs('cut');
  const { chapters } = JSON.parse(execFileSync(FFPROBE, ['-v', 'error', '-show_chapters', '-of', 'json', file], { encoding: 'utf8' }));
  assert.deepEqual(chapters.map((c) => [c.tags.title, Math.round(c.start_time)]), [['Crux', 0], ['Ada Vale', 25]]);
});

test('the tracklist, for the recording or for the one file', ready, async () => {
  await page.click('#copy-tracklist');
  await open();
  assert.equal(await value('#tracklist'), '0:00 Crux\n0:25 Ada Vale', 'for the one file, as that is what is exported now');
  await page.click('.tracklist-for label:first-child');
  assert.equal(await value('#tracklist'), '0:00 Start\n0:05 Crux\n0:30 Ada Vale');
  await shut();
});

test('a clip from the playhead, upright, with a name of its own', ready, async () => {
  await page.evaluate(`(async () => { const v = document.querySelector('#video'); v.currentTime = 31; await new Promise((r) => v.addEventListener('seeked', r, { once: true })); })()`);
  await blur();
  await page.key('c');
  await open();
  assert.equal(await value('#clip-name'), 'Ada Vale - Vol 7 - Clip 1');
  await page.click('.clip-start [data-move="1"]');
  await page.click('label:has([name="length"][value="own"])');
  await page.type('#clip-seconds', '3');
  await page.click('label:has([name="shape"][value="upright"])');
  await sleep(300);
  assert.deepEqual(await page.evaluate(`[document.querySelector('#clip-canvas').width, document.querySelector('#clip-canvas').height]`), [169, 300], 'the picture has the shape');
  assert.ok(await page.evaluate(`document.querySelector('#clip-canvas').getContext('2d').getImageData(80, 150, 1, 1).data[3]`), 'and something in it');
  await shut('#dlg-ok');
  const file = path.join(SETS, 'Ada Vale - Vol 7 - Clip 1.mp4');
  await srv.waitFor(() => fs.existsSync(file), { what: 'the clip' });
  const said = execFileSync(FFPROBE, ['-v', 'error', '-show_entries', 'stream=width,height:format=duration', '-of', 'csv=p=0', file], { encoding: 'utf8' });
  assert.match(said, /1080,1920/);
  assert.ok(Math.abs(Number(said.trim().split('\n').at(-1)) - 3) < 0.1, said);
  await page.click('#clip');
  await open();
  assert.equal(await value('#clip-name'), 'Ada Vale - Vol 7 - Clip 2', 'the next one never lands on the first');
  await shut();
});

test('the watch list: add a channel, see how it is, turn it off, take it off', ready, async () => {
  await page.click('nav [data-view="capture"]');
  await page.type('#watch-url', 'https://www.twitch.tv/offline');
  await page.click('#watch-form button');
  await page.waitFor(`/^Not live\\. Checked/.test(document.querySelector('#watch-list .hint')?.textContent)`, { what: 'the first look' });
  assert.equal(await page.evaluate(`document.querySelector('#watch-on').checked`), true);
  assert.deepEqual((await srv.state()).config.watch, { on: true, list: [{ name: 'offline', url: 'https://www.twitch.tv/offline', tool: 'streamlink' }] });
  await page.click('#watch-on');
  await page.waitFor(`document.querySelector('#watch-list .hint').textContent === 'Off'`, { what: 'it to be off' });
  await page.click('[data-unwatch]');
  await page.waitFor(`!document.querySelector('#watch-list li')`, { what: 'an empty list' });
  assert.equal(await page.evaluate(`document.querySelector('#watch-on').disabled`), true);
  await page.click('#preset');
  await page.click('#preset-menu [data-preset="MNL"]');
  await page.waitFor(`document.querySelector('#watch').hidden`, { what: 'MNL to have none' });
  assert.deepEqual([channelName('https://www.youtube.com/@neonpicnic/live'), channelName('https://www.twitch.tv/crux?a=1'), channelName('x')], ['neonpicnic', 'crux', '']);
});

test('a notification can be tried, and turned off for good', ready, async () => {
  await page.evaluate(`window.told = []; window.Notification = class { constructor(title) { window.told.push(title); } close() {} static permission = 'default'; static async requestPermission() { return (this.permission = 'granted'); } }`);
  await page.click('nav [data-view="settings"]');
  await page.click('#notify-try');
  await page.waitFor(`window.told.includes('Recording Started')`, { what: 'the notification' });
  await page.click('#notify-on');
  await srv.waitFor(async () => (await srv.state()).config.notify === false, { what: 'it to be off' });
  assert.equal(await page.evaluate(`document.querySelector('#tools-update').hidden`), true, 'no updates for tools that did not come with the app');
  assert.deepEqual(page.errors, []);
});

test('undo in numbers: typing is one step, and a new change ends redo', () => {
  const h = createHistory();
  h.reset('a');
  assert.deepEqual([h.canUndo, h.undo()], [false, null]);
  h.record('ab', 'k', 1000);
  h.record('abc', 'k', 1500);
  h.record('abc', null, 1600);
  h.record('abcd', 'k', 9000);
  assert.deepEqual([h.undo(), h.undo(), h.canUndo, h.redo()], ['abc', 'a', false, 'abc']);
  h.record('x');
  assert.deepEqual([h.canRedo, h.undo(), h.undo()], [false, 'abc', 'a']);
  for (let i = 0; i < 500; i++) h.record(`s${i}`);
  let n = 0;
  while (h.undo()) n += 1;
  assert.equal(n, 199);
});
