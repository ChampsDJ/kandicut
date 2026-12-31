// What a real person ran into in 4.0: messages, the Jobs drawer, sets on top of each other, links, and questions that came too late.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { startServer, makeClip, FFMPEG, FFPROBE, tempDir, sleep, realConfigStamp } from './helpers/harness.js';
import { findChrome, openBrowser } from './helpers/browser.js';
import { channelName, fullLink, isLink, parseTime } from '../public/js/time.js';

const ready = FFMPEG && FFPROBE && findChrome() ? {} : { skip: 'needs Chrome (or Edge/Chromium) and ffmpeg' };
const tmp = tempDir('small-things');
const [REC, SETS] = [path.join(tmp, 'rec'), path.join(tmp, 'sets')];
const STREAM = path.join(tmp, 'stream.ts');
const REAL_CONFIG_BEFORE = realConfigStamp();
let srv;
let page;
const picks = []; // how often a window of the system was asked for

before(async () => {
  if (ready.skip) return;
  fs.mkdirSync(REC, { recursive: true });
  makeClip(path.join(REC, 'Friday.mp4'), { seconds: 30, pix: 'yuv420p' });
  makeClip(path.join(REC, 'Raw.ts'), { seconds: 5, format: 'mpegts', pix: 'yuv420p' });
  makeClip(STREAM, { seconds: 20, format: 'mpegts', pix: 'yuv420p' });
  srv = await startServer({
    config: { outputDir: REC, setsDir: SETS, streamlinkPath: path.join(import.meta.dirname, 'fixtures', 'fake-streamlink.mjs'), captureName: '{event}', setTemplate: '{artist} - {event}.mp4', channelUrl: '', autoRemux: false },
    env: { FAKE_STREAM_TS: STREAM, KANDI_RECONNECT_SECONDS: '15' },
    desktop: async (m) => { if (m.type === 'pick') { picks.push(m.kind); await sleep(600); return null; } },
  });
  page = await openBrowser();
});

after(async () => {
  await page?.close();
  await srv?.stop();
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  assert.equal(realConfigStamp(), REAL_CONFIG_BEFORE, 'the real settings were not touched');
});

const js = (code) => page.evaluate(code);
const toasts = async () => JSON.parse(await js(`JSON.stringify([...document.querySelectorAll('#toasts .toast')].map((t) => t.textContent))`));
const noToasts = () => js(`document.querySelector('#toasts').replaceChildren()`);
const sets = async () => JSON.parse(await js(`JSON.stringify([...document.querySelectorAll('#sets .set')].map((s) => [...s.querySelectorAll('input.t')].map((i) => i.value).join('-')))`));
const dialogTitle = () => js(`document.querySelector('#dlg').open ? document.querySelector('#dlg-title').textContent : ''`);
const TILE = '#streams .stream:not([hidden]) ';
async function open(hash) {
  await page.goto(`${srv.url}/?at=${Date.now()}#${hash}`);
  await page.waitFor(`!['', '…'].includes(document.querySelector('#capture-path').textContent)`, { what: 'the settings' });
}
async function openFriday(segments) {
  await open('capture'); // a page that closes saves its own sets first
  await sleep(300);
  await srv.api('PUT', '/api/project', { source: 'Friday.mp4', event: 'Friday', segments });
  await open('cut');
  await page.chooseVideo('Friday.mp4');
  await page.waitFor(`document.querySelector('#duration').textContent.includes('00:30') && document.querySelectorAll('#sets .set').length === ${segments.length}`, { what: 'the video' });
}
const goTo = async (time) => { await page.type('#timecode', time); await js('document.activeElement.blur()'); await sleep(300); };

test('links: without https, the ones that are no link, and what they are called', () => {
  assert.equal(fullLink(' twitch.tv/mossy '), 'https://twitch.tv/mossy');
  assert.equal(fullLink('http://fake.test/a'), 'http://fake.test/a');
  assert.equal(fullLink('hello'), 'hello');
  for (const good of ['twitch.tv/mossy', 'https://www.twitch.tv/mossy', 'http://127.0.0.1:8080/live', 'https://www.youtube.com/watch?v=abc']) assert.equal(isLink(good), true, good);
  for (const bad of ['', 'hello', 'twitch.tv', 'https://', 'https://www.twitch.tv/', 'ftp://a.test/b', 'https://a.test/b c', 'javascript:alert(1)']) assert.equal(isLink(bad), false, bad);
  const names = { 'https://www.youtube.com/watch?v=abc': 'Video', 'https://youtu.be/abc': 'Video', 'https://www.youtube.com/live/abc': 'Video', 'https://www.twitch.tv/videos/123': 'Video', 'https://clips.twitch.tv/Abc': 'Clip', 'https://www.youtube.com/live': 'youtube.com', 'twitch.tv/mossy': 'mossy', 'https://www.youtube.com/@neon/live': 'neon', hello: '' };
  for (const [url, name] of Object.entries(names)) assert.equal(channelName(url), name, url);
});

test('a time without the colons is still a time', () => {
  assert.equal(parseTime('011000'), 4200);
  assert.equal(parseTime('11000.5'), 4200.5);
  assert.equal(parseTime('3723'), 3723, 'seconds');
  assert.ok(Number.isNaN(parseTime('019900')));
});

test('messages: at the top, the same one once, and gone when you did what it asks', ready, async () => {
  await open('capture');
  await page.type(`${TILE}[name="stage"]`, 'Mossy');
  for (let i = 0; i < 3; i++) await page.click(`${TILE}[data-start]`);
  assert.deepEqual(await toasts(), ['Paste the link of a stream first.']);
  const at = JSON.parse(await js(`JSON.stringify([document.querySelector('#toasts').getBoundingClientRect(), document.querySelector('#streams [data-start]').getBoundingClientRect()])`));
  assert.ok(at[0].top > 40 && at[0].bottom < at[1].top, 'above the buttons');
  await page.type(`${TILE}[name="channelUrl"]`, 'hello');
  assert.deepEqual(await toasts(), []);
  // More than three wait until there's room, and are still there.
  await js(`import('/js/ui.js').then(({ toast }) => { for (const n of [1, 2, 3, 4, 5]) toast('Message ' + n); })`);
  assert.equal(await js(`[...document.querySelectorAll('#toasts .toast')].filter((t) => t.getClientRects().length).map((t) => t.textContent.slice(-1)).join('')`), '543');
  await noToasts();
});

test('a link that cannot work never says Ready, and one without https does', ready, async () => {
  await open('capture');
  await js(`document.querySelector('${TILE}[name="convert"]').focus()`);
  await page.key('Enter');
  await sleep(300);
  assert.deepEqual(await toasts(), [], 'Enter on a switch starts nothing');
  await js(`document.querySelector('${TILE}[name="channelUrl"]').focus()`);
  await page.key('Enter');
  await page.waitFor(`document.querySelector('#toasts .toast')`, { what: 'Enter in the link to try it' });
  await page.type(`${TILE}[name="stage"]`, 'Mossy');
  await page.type(`${TILE}[name="channelUrl"]`, 'hello');
  const says = () => js(`document.querySelector('#streams .ready span').textContent`);
  assert.equal(await says(), 'Check the Link');
  await page.click(`${TILE}[data-start]`);
  assert.match((await toasts()).join(), /isn't the link of a stream/);
  await page.type(`${TILE}[name="channelUrl"]`, 'fake.test/slow');
  assert.equal(await says(), 'Ready');
  await page.click(`${TILE}[data-start]`);
  await srv.waitFor(async () => (await srv.state()).captures.some((c) => c.url === 'https://fake.test/slow' && c.status === 'recording'), { what: 'the capture' });
  // One more, and Stop All says what it does. What ended comes after what can be started.
  await srv.api('POST', '/api/capture/start', { event: 'Second', channelUrl: 'https://fake.test/slow?2' });
  await page.waitFor(`document.querySelectorAll('.capture:not(.idle)').length === 2`, { what: 'both' });
  await page.click('#capture-stop');
  await page.waitFor(`document.querySelector('#dlg').open`, { what: 'the question' });
  assert.equal(await js(`document.querySelector('#dlg-title').textContent + ' ' + document.querySelector('#dlg-ok').textContent`), 'Stop All 2 Captures? Stop All');
  await page.click('#dlg-ok');
  await page.waitFor(`document.querySelectorAll('.capture.idle').length === 2 && document.querySelector('${TILE}')`, { what: 'both to end' });
  const top = (sel) => js(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return r.top * 10000 + r.left; })()`);
  assert.ok(await top(TILE) < await top('.capture.idle'), 'the form is first');
  assert.ok(await top('.capture.idle') < await top('.add-tile'), 'and Add a Stream last');
});

test('Settings: a set name without the artist is pointed out', ready, async () => {
  await open('settings');
  await page.click('[data-pane="names"]');
  const note = () => js(`document.querySelector('#names-note').getClientRects().length > 0`);
  assert.equal(await note(), false);
  await page.type('[name="setTemplate"]', '{event}.mp4');
  assert.equal(await note(), true);
  await page.type('[name="setTemplate"]', '{artist_slug}.mp4');
  assert.equal(await note(), false);
  await page.key('Escape');
  await page.waitFor(`document.querySelector('#view-settings').hidden`, { what: 'Settings to close' });
});

test('New Set: twice at one place is one set, and none at the very end', ready, async () => {
  await openFriday([]);
  await goTo('10');
  await page.click('#set-add');
  await page.click('#set-add');
  assert.deepEqual(await sets(), ['00:00:10-00:00:30']);
  assert.equal(await js(`document.activeElement.matches('#sets input.name')`), true, 'ready for its name');
  await goTo('30');
  await page.click('#set-add');
  assert.equal((await sets()).length, 1);
  assert.match((await toasts()).join(), /end of the video/);
  await goTo('20');
  await page.click('#set-add');
  assert.deepEqual(await sets(), ['00:00:10-00:00:20', '00:00:20-00:00:30'], 'elsewhere it still splits');
});

test('the timeline: the right button moves nothing, and a set has its menu there too', ready, async () => {
  await openFriday([{ name: 'One', start: 0, end: 15 }, { name: 'Two', start: 15, end: 30 }]);
  await goTo('3');
  const was = await sets();
  const { x, y, width } = await js(`(({ x, y, width }) => ({ x, y, width }))(document.querySelector('#tl-detail').getBoundingClientRect())`);
  for (const button of ['right', 'middle']) { // from the line between the sets
    await page.mouse('mousePressed', x + width / 2, y + 40, { button });
    await page.mouse('mouseMoved', x + width / 3, y + 40, { button });
    await page.mouse('mouseReleased', x + width / 3, y + 40, { button });
  }
  assert.deepEqual(await sets(), was);
  assert.ok(Math.abs(await js(`document.querySelector('#video').currentTime`) - 3) < 0.2, 'the playhead stays');
  await page.key('Escape');
  for (const id of ['#tl-detail', '#tl-overview']) {
    const box = await js(`(({ x, y, width, height }) => ({ x, y, width, height }))(document.querySelector('${id}').getBoundingClientRect())`);
    if (!box.height) continue;
    const at = [box.x + box.width * 0.75, box.y + box.height / 2];
    await page.mouse('mousePressed', ...at, { button: 'right' });
    await page.mouse('mouseReleased', ...at, { button: 'right' });
    await page.waitFor(`!document.querySelector('#pop-menu').hidden`, { what: `the menu on ${id}` });
    assert.deepEqual(await js(`[...document.querySelectorAll('#pop-menu button')].map((b) => b.textContent)`), ['Merge Up', 'Delete Set']);
    await page.key('Escape');
  }
});

test('a set that ends before it starts is stopped before the question, and a name of spaces is no name', ready, async () => {
  await openFriday([{ name: '  ', start: 12, end: 5, filename: 'a.mp4' }]);
  await page.waitFor(`document.querySelector('#warnings').children.length === 2`, { what: 'the warnings' });
  assert.equal(await js(`document.querySelector('#warnings').textContent`), '⚠ Set 1 has no artist name.⚠ Set 1 ends before it starts.');
  await noToasts();
  await page.click('#export');
  await sleep(500);
  assert.equal(await dialogTitle(), '');
  assert.deepEqual(await toasts(), ['Set 1 ends before it starts. Fix its times first, or turn it off.']);
  const { status, json } = await srv.api('POST', '/api/export', { source: 'Friday.mp4', event: 'Friday', segments: [{ name: ' ', start: 12, end: 5, filename: 'a.mp4' }] });
  assert.deepEqual([status, json.error], [400, 'Set 1 ends before it starts']);
});

test('after an export the Jobs drawer closes, also with the mouse resting where Export was', ready, async () => {
  await openFriday([{ name: 'Mossy', start: 2, end: 6, filename: 'Mossy.mp4', customFile: true }]);
  await page.click('#export');
  await page.waitFor(`document.querySelector('#dlg').open`, { what: 'the question' });
  await page.click('#dlg-ok');
  await srv.waitFor(() => fs.existsSync(path.join(SETS, 'Mossy.mp4')), { what: 'the set' });
  // The drawer is under the mouse, which doesn't move.
  await js(`document.querySelector('#jobs').classList.add('open')`);
  const { x, y } = await page.center('.jobs-actions h2');
  await page.mouse('mouseMoved', x, y);
  await page.waitFor(`!document.querySelector('#jobs').classList.contains('open')`, { what: 'the drawer to close', timeout: 12000 });
});

test('the Jobs drawer stays open while the mouse is on its way to a button: closing it moves the page', ready, async () => {
  await openFriday([]);
  await srv.api('POST', '/api/clip', { source: 'Friday.mp4', event: 'Friday', start: 1, length: 1, shape: 'same', at: 0.5, name: 'on the way', overwrite: true });
  await srv.waitFor(() => fs.existsSync(path.join(SETS, 'on the way.mp4')), { what: 'the clip' });
  const isOpen = () => js(`document.querySelector('#jobs').classList.contains('open')`);
  const { x, y } = await page.center('#clip');
  for (let i = 0; i < 20; i++) { await page.mouse('mouseMoved', x - 40 + 2 * i, y, { button: 'none' }); await sleep(200); }
  assert.ok(await isOpen(), 'still open after four seconds');
  assert.equal((await page.center('#clip')).y, y, 'the button is where it was');
  await page.waitFor(`!document.querySelector('#jobs').classList.contains('open')`, { what: 'the drawer to close once the mouse rests' });
});

test('Files: a double-click on a .ts offers to convert it, and then opens the .mp4', ready, async () => {
  await open('files');
  await page.openFile('Raw.ts');
  await page.waitFor(`document.querySelector('#dlg').open`, { what: 'the question' });
  assert.equal(await dialogTitle(), 'Convert It First?');
  await page.click('#dlg-ok');
  await page.waitFor(`[...document.querySelectorAll('.file')].some((f) => f.dataset.file === 'Raw.mp4')`, { what: 'the .mp4', timeout: 20000 });
  await page.openFile('Raw.ts');
  await page.waitFor(`document.querySelector('#cut-source').value === 'Raw.mp4'`, { what: 'the .mp4 in Cut Sets' });
});

test('a damaged video says one thing, and no sets can be made in it', ready, async () => {
  fs.writeFileSync(path.join(REC, 'Broken.mp4'), 'x'.repeat(5000));
  await open('files');
  await page.openFile('Broken.mp4');
  await page.waitFor(`document.querySelector('#toasts').textContent.includes("Couldn't read Broken.mp4")`, { what: 'the message' });
  await sleep(700);
  assert.equal((await toasts()).length, 1, (await toasts()).join(' | '));
  await page.click('#set-add');
  assert.deepEqual(await sets(), []);
  await page.chooseVideo('Friday.mp4');
  await sleep(300);
  assert.deepEqual(await toasts(), [], 'another video, another story');
});

test('Paste Set Times: when nothing fits, it says what to check', ready, async () => {
  await openFriday([]);
  await page.click('#lineup');
  await page.waitFor(`document.querySelector('#st-text')`, { what: 'the window' });
  await js(`{ const at = document.querySelector('#st-start'); at.value = '2026-06-20T12:00:00'; const t = document.querySelector('#st-text'); t.value = '8:00 PM - 9:00 PM Neon Fox'; t.dispatchEvent(new Event('input', { bubbles: true })); }`);
  assert.match(await js(`document.querySelector('#st-found').textContent`), /Not in this recording.*Check when it started/);
  await page.click('#dlg-cancel');
});

test('Browse… twice opens one window, and says nothing about a second', ready, async () => {
  await open('open');
  await page.waitFor(`document.querySelector('#video-dlg').open`, { what: 'Open Video' });
  await js(`document.querySelector('#video-browse').click(), document.querySelector('#video-browse').click()`);
  await sleep(1200);
  assert.deepEqual(picks, ['video']);
  assert.ok(!(await toasts()).some((t) => /already open/.test(t)));
  await js(`document.querySelector('#video-browse').click()`);
  await sleep(300);
  assert.equal(picks.length, 2, 'and later again');
});

test('the length of a .ts with a drop in it', ready, async () => {
  await srv.api('POST', '/api/capture/start', { event: 'Dropped', channelUrl: 'https://fake.test/drops', retrySeconds: 1 });
  const now = async () => (await srv.state()).captures.find((c) => c.file === 'Dropped.ts');
  await srv.waitFor(async () => { const c = await now(); return Number.isFinite(c?.drops[0]?.seconds) && c.bytes === fs.statSync(STREAM).size; }, { what: 'the stream to be back', timeout: 20000 });
  await srv.api('POST', '/api/capture/stop', {});
  await srv.waitFor(async () => (await now()).status === 'idle', { what: 'the end' });
  const { drops } = (await srv.api('GET', '/api/recording?file=Dropped.ts')).json;
  // Like a real stream: what came after the drop has a clock that starts over.
  const file = path.join(REC, 'Dropped.ts');
  const whole = fs.readFileSync(STREAM);
  fs.writeFileSync(file, Buffer.concat([whole.subarray(0, drops[0].bytes), whole]));
  const about = (await srv.api('GET', '/api/about?file=Dropped.ts&folder=recordings')).json;
  assert.ok(Math.abs(about.duration - 30) < 1.5, `${about.duration}`);
});

test('a recording that dropped in the middle of a piece of sound', ready, async () => {
  const whole = fs.readFileSync(STREAM);
  const file = path.join(REC, 'Halfway.ts');
  const copies = () => spawnSync(FFMPEG, ['-v', 'error', '-y', '-i', file, '-c', 'copy', '-f', 'mp4', path.join(tmp, 'halfway.mp4')]).status === 0;
  const middle = Math.floor(whole.length / 188 / 2);
  let broken = false;
  for (let n = 0; n < 200 && !broken; n++) { // not every place is in the middle of some sound
    fs.writeFileSync(file, Buffer.concat([whole.subarray(0, (middle + n) * 188), whole]));
    broken = !copies();
  }
  assert.ok(broken, 'ffmpeg by itself gives up on it');
  const done = async (id) => { let j; await srv.waitFor(async () => { j = (await srv.state()).jobs.find((x) => x.id === id); return !['queued', 'running'].includes(j.status); }, { what: 'the job' }); return j; };
  const lengthOf = async (folder, name) => (await srv.api('GET', `/api/about?file=${name}&folder=${folder}`)).json.duration;

  const asked = await srv.api('POST', '/api/remux', { file: 'Halfway.ts' });
  assert.equal(asked.status, 200, JSON.stringify(asked.json));
  const convert = await done(asked.json.id);
  assert.equal(convert.status, 'done', convert.error);
  assert.ok(convert.log.some((l) => /Trying again without that piece/.test(l)));
  assert.ok(Math.abs(await lengthOf('recordings', 'Halfway.mp4') - 30) < 1.5, 'all of it');
  assert.ok(!fs.existsSync(path.join(REC, 'Halfway.mp4.tmp')));

  const fine = await done((await srv.api('POST', '/api/remux', { file: 'Raw.ts', overwrite: true })).json.id);
  assert.equal(fine.status, 'done', fine.error);
  assert.doesNotMatch(fine.command, /discardcorrupt/, 'nothing is left out of a good one');
});

test('a video without sound is no failure', ready, async () => {
  assert.equal(spawnSync(FFMPEG, ['-v', 'error', '-y', '-i', path.join(REC, 'Friday.mp4'), '-an', '-c', 'copy', path.join(REC, 'Quiet.mp4')]).status, 0);
  await page.goto(`${srv.url}/?quiet#files`);
  await page.openFile('Quiet.mp4');
  await page.waitFor(`document.querySelector('#loud-status').dataset.state === 'none'`, { what: 'the video' });
  assert.equal(await js(`document.querySelector('#loud-status').textContent`), '');
  await sleep(500);
  assert.ok(!(await srv.state()).jobs.some((j) => j.type === 'loudness' && j.file === 'Quiet.mp4'));
  assert.ok(!(await toasts()).some((t) => /Failed/.test(t)));
  const asked = await srv.api('POST', '/api/loudness', { file: 'Quiet.mp4' });
  assert.deepEqual([asked.status, asked.json.error], [400, 'Quiet.mp4 has no sound.']);
});

test('a message over a question can be read, and is an ordinary one again afterward', ready, async () => {
  await page.goto(`${srv.url}/?over#settings`);
  await page.click('[data-pane="presets"]');
  await noToasts();
  await page.click('#preset-add');
  await page.waitFor(`document.querySelector('#dlg').open`, { what: 'New Preset' });
  await page.click('#dlg-ok');
  await page.waitFor(`document.querySelector('#toasts').textContent.includes('Give the preset a name')`, { what: 'the message' });
  assert.ok(await js(`document.querySelector('#toasts').matches(':popover-open')`), 'on top of the question');
  await page.click('#dlg-cancel');
  await page.waitFor(`!document.querySelector('#toasts').hasAttribute('popover')`, { what: 'the question to be gone' });
  assert.ok(await js(`document.querySelector('#toasts .toast').getBoundingClientRect().height > 0`), 'still there');
});

test('what is wrong with a folder or a video, in plain words', ready, async () => {
  const file = path.join(tmp, 'a file');
  fs.writeFileSync(file, 'x');
  const folder = await srv.api('PUT', '/api/config', { outputDir: path.join(file, 'in it') });
  assert.equal(folder.status, 400);
  assert.doesNotMatch(folder.json.error, /ENO|EEXIST|mkdir/, folder.json.error);
  const look = async (p) => (await srv.api('POST', '/api/video/look', { path: p })).json.error;
  assert.match(await look(REC), /That's a folder/);
  const cut = path.join(tmp, 'Cut Off.mp4');
  fs.writeFileSync(cut, fs.readFileSync(path.join(REC, 'Friday.mp4')).subarray(0, 60000));
  assert.match(await look(cut), /Cut Off\.mp4.*part of it is missing/);
});

test('a clip with odd characters in its name is found again, and its length says what it takes', ready, async () => {
  await page.goto(`${srv.url}/?clip#files`);
  await page.openFile('Friday.mp4');
  await page.waitFor(`document.querySelector('#duration').textContent.includes('00:30')`, { what: 'the video' });
  const make = async () => {
    await page.click('#clip');
    await page.waitFor(`document.querySelector('#dlg').open && document.querySelector('#clip-name')`, { what: 'Make a Clip' });
    await page.click('label:has([name="length"][value="own"])');
    await page.type('#clip-seconds', '99999');
    await js(`document.querySelector('#clip-seconds').blur()`);
    assert.equal(await js(`document.querySelector('#clip-seconds').value`), '600');
    await page.type('#clip-seconds', '2');
    await page.type('#clip-name', 'What? 1:2');
    await page.click('#dlg-ok');
  };
  await make();
  await page.waitFor(`document.querySelector('#toasts').textContent.includes('Making What_ 1_2.mp4')`, { what: 'its real name' });
  await srv.waitFor(async () => (await srv.state()).jobs.some((j) => j.type === 'clip' && j.status === 'done'), { what: 'the clip', timeout: 60000 });
  await make();
  await page.waitFor(`document.querySelector('#dlg').open && document.querySelector('#dlg-title').textContent === 'Replace That File?'`, { what: 'the question' });
  await page.click('#dlg-cancel');
});

test('the smallest window, also with everything larger', ready, async () => {
  await page.viewport(720, 500);
  for (const size of ['normal', 'large']) {
    await page.goto(`${srv.url}/?small-${size}#files`);
    await page.openFile('Friday.mp4');
    await page.waitFor(`document.querySelector('#duration').textContent.includes('00:30')`, { what: 'the video' });
    await page.click('#gear');
    await page.click('[data-pane="look"]');
    await js(`document.querySelector('[name="size"][value="${size}"]').click()`);
    for (const pane of ['presets', 'folders', 'names', 'look', 'notify', 'updates']) {
      await js(`document.querySelector('[data-pane="${pane}"]').click()`);
      assert.ok(await js(`(() => { const b = document.querySelector('.settings-body'); return b.scrollWidth <= b.clientWidth + 1; })()`), `${pane}, ${size}: not sideways`);
    }
    await page.key('Escape');
    await page.click('#clip');
    await page.waitFor(`document.querySelector('#dlg').open && document.querySelector('#clip-play')`, { what: 'Make a Clip' });
    const seen = JSON.parse(await js(`JSON.stringify((() => {
      const body = document.querySelector('#dlg-body').getBoundingClientRect();
      const inside = (q) => { const r = document.querySelector(q).getBoundingClientRect(); return r.top >= body.top - 1 && r.bottom <= body.bottom + 1 && r.right <= body.right + 1; };
      const [no, ok] = ['#dlg-cancel', '#dlg-ok'].map((q) => document.querySelector(q).getBoundingClientRect());
      return { play: inside('#clip-play'), shape: inside('#dlg-body .segments'), row: Math.abs(no.bottom - ok.bottom) < 8 };
    })())`));
    assert.deepEqual(seen, { play: true, shape: true, row: true }, size);
    await page.key('Escape');
  }
  await js(`document.querySelector('[name="size"][value="normal"]').click()`);
  await page.viewport(1500, 950);
});

test('Schedule All: every stream that is ready, each at its own time', ready, async () => {
  await srv.api('PUT', '/api/config', { streams: ['Main', 'Forest'].map((stage, i) => ({ stage, url: `https://fake.test/offline${i}`, tool: 'streamlink' })) });
  await open('capture');
  await page.waitFor(`document.querySelectorAll('.stream [data-schedule]').length === 2`, { what: 'both frames' });
  await page.type('.stream [name="event"]', 'Neon Picnic'); // one for both
  await page.waitFor(`!document.querySelector('#capture-all').hidden`, { what: 'the button for both' });
  assert.equal(await js(`document.querySelector('#capture-all').textContent`), 'Start All');
  const at = new Date(Math.ceil(Date.now() / 60000) * 60000 + 3600000);
  for (const i of [0, 1]) {
    const when = new Date(at.getTime() + i * 60000);
    const local = new Date(when.getTime() - when.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    await js(`document.querySelectorAll('.stream [data-schedule]')[${i}].click()`);
    await page.waitFor(`document.querySelector('#dlg').open && document.querySelector('#st-from')`, { what: 'the times' });
    await js(`{ const el = document.querySelector('#st-from'); el.value = '${local}'; el.dispatchEvent(new Event('input', { bubbles: true })); }`);
    await page.click('#dlg-ok');
    await page.waitFor(`!document.querySelector('#dlg').open`, { what: 'the question to close' });
  }
  await page.waitFor(`document.querySelector('#capture-all').textContent === 'Schedule All'`, { what: 'the other name' });
  await page.click('#capture-all');
  const { captures } = await srv.waitFor(async () => { const s = await srv.state(); return s.captures.filter((c) => c.status === 'scheduled').length === 2 && s; }, { what: 'both to be scheduled' });
  assert.deepEqual(captures.filter((c) => c.status === 'scheduled').map((c) => c.startAt - at.getTime()).sort(), [0, 60000]);
  await page.waitFor(`document.querySelector('#capture-all').hidden`, { what: 'the button to go' });
  for (const c of captures) await srv.api('POST', '/api/capture/stop', { id: c.id });
  await srv.waitFor(async () => (await srv.state()).captures.every((c) => c.status === 'idle'), { what: 'them to stop' });
  await srv.api('PUT', '/api/config', { streams: [] });
});

test('Stop pressed twice is one question, and the answer counts', ready, async () => {
  await open('capture');
  await srv.api('POST', '/api/capture/start', { event: 'Twice', channelUrl: 'https://fake.test/offline' });
  await page.waitFor(`document.querySelector('[data-stop]')?.checkVisibility()`, { what: 'the capture' });
  await js(`document.querySelector('[data-stop]').click(); document.querySelector('[data-stop]').click()`);
  await page.waitFor(`document.querySelector('#dlg').open`, { what: 'the question' });
  await page.click('#dlg-ok');
  await srv.waitFor(async () => (await srv.state()).captures.every((c) => c.status === 'idle'), { what: 'the capture to stop' });
  await sleep(300);
  assert.equal(await dialogTitle(), '', 'no second question');
});

test('no errors in the page', ready, () => assert.deepEqual(page.errors, []));
