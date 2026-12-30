// The newer tools of the page, clicked through in headless Chrome: undo, extras, one file with chapters, the
// tracklist, clips, the watch list and notifications. Throwaway folders and settings.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHistory } from '../public/js/undo.js';
import { channelName, onlyTool } from '../public/js/time.js';
import { pathKey } from '../server/platform.js';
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
  // It started 10 seconds before 8 PM, and its stream was away for 20 seconds at 8:00:20.
  const started = new Date(2026, 6, 4, 19, 59, 50, 123).getTime();
  const files = { 'recordings.json': JSON.stringify({ [pathKey(path.join(REC, 'Vol 7'))]: { startedAt: started, drops: [{ at: started + 30000, seconds: 20 }] } }), 'covers/0123456789abcdef.jpg': 'used by a preset', 'covers/ffffffffffffffff.jpg': 'not used anymore' };
  const presets = [...builtInPresets(), { name: 'Neon Picnic', settings: { extras: { cover: '0123456789abcdef.jpg' } } }];
  srv = await startServer({ files, config: { outputDir: REC, setsDir: SETS, streamlinkPath: path.join(ROOT, 'test', 'fixtures', 'fake-streamlink.mjs'), preset: 'Any Show', presets }, env: { KANDI_WATCH_SECONDS: '1' } });
  await srv.api('PUT', '/api/project', { source: 'Vol 7.mp4', event: 'Vol 7', segments: [{ name: 'Mossy', start: 5, end: 25 }, { name: 'Ada Vale', start: 30, end: 55 }] });
  page = await openBrowser({ width: 1500, height: 950 });
  await page.goto(`${srv.url}/#cut`);
  await page.chooseVideo('Vol 7.mp4');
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
  await page.setAct(2, 'merge');
  assert.equal(await count(), 1);
  await page.type('#sets .set input.name', 'Somebody Else');
  await blur();
  await page.click('#undo');
  assert.equal(await value('#sets .set input.name'), 'Mossy');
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

test('leaving a time box for a button: the time is taken, and the click counts', ready, async () => {
  const row = '#sets .set:nth-child(2)';
  await page.click(`${row} .num`);
  await page.type(`${row} [data-f="start"]`, '0:41.5');
  await page.click(`${row} [data-act="go-start"]`);
  assert.equal(await value(`${row} [data-f="start"]`), '00:00:41.5');
  await page.waitFor("document.querySelector('#video').currentTime === 41.5", { what: 'the click on Go', timeout: 3000 });
  await page.click('#sets .set .num');
  await page.type('#sets .set input.fn', 'other.mp4');
  await page.click('#sets .set [data-f="enabled"]');
  assert.deepEqual([await value('#sets .set input.fn'), await page.evaluate("document.querySelector('#sets .set').classList.contains('off')")], ['other.mp4', true]);
  await blur();
  for (let i = 0; i < 3; i++) await page.click('#undo');
  assert.deepEqual([await value(`${row} [data-f="start"]`), await value('#sets .set input.fn'), await page.evaluate("document.querySelector('#undo').disabled")], ['00:00:30', 'Mossy - Vol 7.mp4', true]);
});

test('with no video open nothing is changed, moved or saved', ready, async () => {
  const other = await openBrowser({ width: 1500, height: 950 });
  const all = (sel) => other.evaluate(`document.querySelector('${sel}').textContent`);
  const saved = async () => (await srv.api('GET', '/api/project?source=Vol%207.mp4')).json.project.segments.length;
  try {
    // The saved sets take a moment, and the video is put away before they're here.
    await other.initScript("{ const real = window.fetch; window.fetch = async (u, o) => { if (String(u).startsWith('/api/project?')) await new Promise((r) => setTimeout(r, 1500)); return real(u, o); }; }");
    await other.goto(`${srv.url}/?none#cut`);
    await other.waitFor("document.querySelector('#cut-source option')");
    for (const k of ['ArrowRight', 'ArrowUp', 'i']) await other.key(k);
    assert.equal(await other.evaluate("document.querySelector('#timecode').value"), '00:00:00');
    assert.match(await all('#toasts'), /No video is open/);
    await sleep(900); // it would save by now
    assert.deepEqual([await all('#cut-saved'), await other.evaluate("document.querySelector('#undo').disabled")], ['', true]);
    const before = await saved();
    await other.chooseVideo('Vol 7.mp4');
    await other.click('#cut-close');
    await sleep(500);
    assert.deepEqual([before > 0, await saved()], [true, before], 'the saved sets are still there');
    assert.deepEqual(other.errors, []);
  } finally { await other.close(); }
});

test('another format is no step to undo, and never gets in the way of one', ready, async () => {
  const format = async (id) => { await page.click('#format-change'); await open(); await page.evaluate(`document.querySelector('.format input[value="${id}"]').click()`); await shut('#dlg-ok'); await page.waitFor(`document.querySelector('#sets input.fn').value.endsWith('.${id === 'mp3' ? 'mp3' : 'mp4'}')`, { what: id }); };
  await page.type('#sets .set input.fn', 'mine.mp4');
  await blur();
  await page.setAct(2, 'merge');
  await format('mp3');
  await page.click('#undo');
  assert.deepEqual([await count(), await value('#sets .set input.fn')], [2, 'mine.mp3']);
  await page.click('#undo');
  assert.equal(await value('#sets .set input.fn'), 'Mossy - Vol 7.mp3');
  assert.equal(await page.evaluate(`document.querySelector('#undo').disabled && !document.querySelector('#redo').disabled`), true);
  await format('original');
});

test('the event is saved while you type it, as one step to undo', ready, async () => {
  const saved = async (event) => srv.waitFor(async () => (await srv.api('GET', '/api/project?source=Vol%207.mp4')).json.project.event === event, { what: event });
  await page.type('#cut-event', 'Vol 7 Extra');
  await saved('Vol 7 Extra');
  await blur();
  await page.click('#undo');
  assert.equal(await value('#cut-event'), 'Vol 7');
  await saved('Vol 7');
});

test('pasted set times know when the stream was away', ready, async () => {
  await page.click('#lineup');
  await open();
  await page.evaluate(`{ const el = document.querySelector('#st-text'); el.value = '8:00 PM Mossy\\n8:01 PM Ada Vale'; el.dispatchEvent(new Event('input', { bubbles: true })); }`);
  assert.match(await text('#st-found'), /Mossy\s*00:00:10 → 00:00:50.*Ada Vale\s*00:00:50 → 00:01:00/);
  await shut();
});

test('a double-click asks once, and in a small window the buttons stay in view', ready, async () => {
  await page.evaluate(`document.querySelector('#export').click(); document.querySelector('#export').click()`);
  await open();
  await shut();
  await sleep(300);
  assert.equal(await page.evaluate(`document.querySelector('#dlg').open`), false);
  await page.viewport(720, 500);
  for (const button of ['#extras-change', '#format-change', '#clip', '#lineup']) {
    await page.evaluate(`document.querySelector('${button}').click()`);
    await open();
    const [bottom, top] = await page.evaluate(`[document.querySelector('#dlg-ok').getBoundingClientRect().bottom, document.querySelector('#dlg-title').getBoundingClientRect().top]`);
    assert.ok(bottom <= 500 && top >= 0, `${button}: ${top} to ${bottom}`);
    await shut();
  }
  await page.viewport(1500, 950);
});

test('covers that no preset uses are gone after a start', ready, async () => {
  assert.equal((await srv.api('GET', '/api/cover?name=ffffffffffffffff.jpg')).status, 404);
  assert.equal((await srv.api('GET', '/api/cover?name=0123456789abcdef.jpg')).status, 200);
});

test('extras are saved in the preset', ready, async () => {
  await page.click('#extras-change');
  await open();
  assert.equal(await page.evaluate(`document.querySelector('[name="oneFile"]')`), null);
  await page.evaluate(`{ const s = document.querySelector('[name="fadeOut"]'); s.value = '2'; s.dispatchEvent(new Event('input', { bubbles: true })); }`);
  await shut('#dlg-ok');
  await page.waitFor(`document.querySelector('#format-now').textContent === 'Original · fades'`, { what: 'the line about the format' });
  const { extras } = (await srv.state()).config;
  assert.deepEqual([extras.fadeOut, extras.details], [2, true]);
});

test('the tracklist, for the recording', ready, async () => {
  await page.click('#export-more');
  await page.click('#copy-tracklist');
  await open();
  assert.equal(await value('#tracklist'), '0:00 Start\n0:05 Mossy\n0:30 Ada Vale');
  await shut();
});

test('a clip from the playhead, upright, with a name of its own', ready, async () => {
  await page.evaluate(`(async () => { const v = document.querySelector('#video'); v.currentTime = 31; await new Promise((r) => v.addEventListener('seeked', r, { once: true })); })()`);
  await page.evaluate(`{ const s = document.querySelector('#rate'); s.value = '4'; s.dispatchEvent(new Event('change', { bubbles: true })); }`);
  await blur();
  await page.evaluate(`window.job = document.querySelector('#jobs-list li'); job.querySelector('details').open = true`);
  await page.key('c');
  await open();
  assert.equal(await value('#clip-name'), 'Ada Vale - Vol 7 - Clip 1');
  await page.click('.clip-start [data-move="-5"]');
  assert.equal(await value('#clip-name'), 'Vol 7 - Clip 1', 'the name goes with the moment');
  await page.click('.clip-start [data-move="5"]');
  await page.click('.clip-start [data-move="1"]');
  assert.equal(await page.evaluate(`document.querySelector('#video').playbackRate`), 1, 'at its own speed');
  await page.click('label:has([name="length"][value="own"])');
  await page.type('#clip-seconds', '3');
  await page.click('label:has([name="shape"][value="upright"])');
  await sleep(300);
  assert.equal(await page.evaluate(`document.querySelector('#clip-canvas').dataset.frame`), '234x416', 'the frame has the shape');
  // It's dragged to another part of the picture, and has buttons for the usual ones.
  const part = () => page.evaluate(`document.querySelector('[name="part"]:checked')?.value || ''`);
  assert.equal(await part(), '0.5');
  const { x, y } = await page.center('#clip-canvas');
  await page.drag({ x, y }, { x: x + 20, y });
  assert.equal(await part(), '', 'somewhere in between');
  await page.click('label:has([name="part"][value="0.5"])');
  // The name of who plays then, on the picture. What's in the window is what's in the clip.
  await page.click('#clip-tag-on');
  assert.equal(await value('#clip-tag'), 'Ada Vale');
  await page.click('.clip-start [data-move="-5"]');
  assert.equal(await value('#clip-tag'), '', 'nobody plays then');
  await page.click('.clip-start [data-move="5"]');
  await page.type('#clip-tag', 'Ada Väle 日本 🎧');
  await sleep(500);
  const looks = await page.evaluate(`document.querySelector('#clip-canvas').toDataURL('image/png')`);
  assert.ok(await page.evaluate(`document.querySelector('#clip-canvas').getContext('2d').getImageData(200, 208, 1, 1).data[3]`), 'and something in it');
  await shut('#dlg-ok');
  const file = path.join(SETS, 'Ada Vale - Vol 7 - Clip 1.mp4');
  await srv.waitFor(() => fs.existsSync(file), { what: 'the clip' });
  const said = execFileSync(FFPROBE, ['-v', 'error', '-show_entries', 'stream=width,height:format=duration', '-of', 'csv=p=0', file], { encoding: 'utf8' });
  assert.match(said, /1080,1920/);
  assert.ok(Math.abs(Number(said.trim().split('\n').at(-1)) - 3) < 0.1, said);
  // Where the letters are white in the window, they're white in the clip, and nowhere else.
  fs.writeFileSync(path.join(tmp, 'looks.png'), Buffer.from(looks.split(',')[1], 'base64'));
  if (process.env.KEEP_CLIP) { fs.copyFileSync(file, path.join(process.env.KEEP_CLIP, 'clip.mp4')); fs.copyFileSync(path.join(tmp, 'looks.png'), path.join(process.env.KEEP_CLIP, 'looks.png')); }
  const gray = (args) => execFileSync(FFMPEG, ['-v', 'error', ...args, '-frames:v', '1', '-pix_fmt', 'gray', '-f', 'rawvideo', '-'], { maxBuffer: 1e8 });
  const box = 'crop=200:60:100:262'; // the window's frame is 234 × 416 in the middle of 400 × 416
  const window = gray(['-i', path.join(tmp, 'looks.png'), '-vf', box]);
  const clip = gray(['-i', file, '-vf', 'scale=234:416,pad=400:416:83:0,' + box]);
  const letters = [...window].map((v) => v > 235);
  const same = [...clip].filter((v, i) => (v > 150) === letters[i] || Math.abs(v - window[i]) < 70).length / clip.length;
  assert.ok(letters.filter(Boolean).length > 200, 'there are letters');
  assert.ok(same > 0.97, `${same}`);
  await srv.waitFor(() => !fs.readdirSync(os.tmpdir()).some((n) => n.startsWith('kandicut-clip-')), { what: 'nothing to be left behind' });
  assert.equal(await page.evaluate(`document.querySelector('#video').playbackRate`), 4, 'and back to yours');
  await page.waitFor(`document.querySelector('#jobs-list li .job-label').textContent.startsWith('Clip') && !document.querySelector('#jobs-list .bar')`, { what: 'the clip on top of the jobs' });
  assert.equal(await page.evaluate('job.isConnected && job.querySelector("details").open && job.querySelector("pre").textContent.length > 50'), true, 'the other jobs were left alone');
  await page.click('#clip');
  await open();
  assert.equal(await value('#clip-name'), 'Ada Vale - Vol 7 - Clip 2', 'the next one never lands on the first');
  await shut();
  await page.evaluate(`document.querySelector('#jobs-clear').click()`);
  await page.waitFor(`!document.querySelector('#jobs-list li')`, { what: 'an empty list of jobs' });
});

test('the watch list: add a channel, see how it is, turn it off, take it off', ready, async () => {
  await page.click('nav [data-view="capture"]');
  await page.type('#watch-url', 'https://www.twitch.tv/offline');
  await page.click('#watch-form button');
  await page.waitFor(`/^Not live\\. Checked/.test(document.querySelector('#watch-list .hint')?.textContent)`, { what: 'the first look' });
  assert.equal(await page.evaluate(`document.querySelector('#watch-on').checked`), true);
  assert.deepEqual((await srv.state()).config.watch, { on: true, list: [{ name: 'offline', url: 'https://www.twitch.tv/offline', tool: 'streamlink' }] });
  for (const [link, why] of [['http://twitch.tv/Offline/', 'on the list already'], ['https://www.youtube.com/watch?v=abc', 'link of one video'], ['twitch', 'link of a channel']]) {
    await page.type('#watch-url', link);
    await page.click('#watch-form button');
    await page.waitFor(`document.querySelector('#toasts').textContent.includes('${why}')`, { what: why });
  }
  assert.equal((await srv.state()).config.watch.list.length, 1);
  // A capture of your own for it, that's still waiting: that isn't a recording.
  const { watch } = (await srv.state()).config;
  assert.equal((await srv.api('POST', '/api/capture/start', { event: 'Waiting', channelUrl: 'https://www.twitch.tv/offline' })).status, 200);
  for (const on of [false, true]) await srv.api('PUT', '/api/config', { watch: { ...watch, on } }); // it looks again right away
  await srv.waitFor(async () => (await srv.state()).watching[0].status === 'recording', { what: 'the watch list to leave it alone' });
  await page.waitFor(`document.querySelector('#watch-list .hint').textContent === 'Waiting for the stream'`, { what: 'the list to say it is waiting' });
  await srv.api('POST', '/api/capture/stop', {});
  await srv.waitFor(async () => (await srv.state()).captures.every((c) => c.status === 'idle'), { what: 'the capture to stop' });
  await page.click('#watch-on');
  await page.waitFor(`document.querySelector('#watch-list .hint').textContent === 'Off'`, { what: 'it to be off' });
  await page.click('[data-unwatch]');
  await page.waitFor(`!document.querySelector('#watch-list li')`, { what: 'an empty list' });
  assert.equal(await page.evaluate(`document.querySelector('#watch-on').disabled`), true);
  assert.deepEqual([channelName('https://www.youtube.com/@neonpicnic/live'), channelName('https://www.twitch.tv/mossy?a=1'), channelName('x')], ['neonpicnic', 'mossy', '']);
});

test('a notification shows in the page until you looked, and can be turned off for good', ready, async () => {
  const card = '#toasts .news';
  const there = () => page.evaluate(`document.querySelectorAll('${card}').length`);
  const look = (yes) => page.evaluate(`document.hasFocus = () => ${yes}`);
  await page.evaluate("window.Notification = class { constructor() { throw new Error('not one of the system'); } }");
  await page.click('#gear');
  await page.click('[data-pane="notify"]');
  await look(false);
  await page.click('#notify-try');
  await page.waitFor(`document.querySelector('${card} b')?.textContent === 'Recording Started'`, { what: 'the message' });
  await page.click('#notify-try');
  await sleep(500);
  assert.equal(await there(), 1, 'the newest takes the place of the one before');
  assert.equal(await page.evaluate(`getComputedStyle(document.querySelector('${card}')).pointerEvents`), 'none', 'never in the way of a click');
  await sleep(11500);
  assert.equal(await there(), 1, 'nobody looked yet');
  await look(true);
  await sleep(5000);
  assert.equal(await there(), 1, 'there is time to read it');
  await page.waitFor(`!document.querySelector('${card}')`, { what: 'it to go' });
  await page.click('#notify-try');
  await page.waitFor(`document.querySelector('${card}')`);
  await page.click(`${card} button`);
  assert.equal(await there(), 0);

  // A real one, with a file name that has code in it.
  await page.evaluate("import('/js/ui.js').then((ui) => ui.newsCard({ id: 7, title: 'The Stream Dropped', body: '<img src=x onerror=window.bad=1>.ts', level: 'error' }))");
  assert.deepEqual(await page.evaluate(`[document.querySelector('${card}.error span').textContent, document.querySelectorAll('${card} img').length].join()`), '<img src=x onerror=window.bad=1>.ts,0');
  await page.click(`${card} button`);

  await page.click('#notify-on');
  await srv.waitFor(async () => (await srv.state()).config.notify === false, { what: 'it to be off' });
  await page.waitFor("document.querySelector('#notify-try').hidden", { what: 'the button to go' }); // the page hears it a moment after it's saved
  assert.equal(await page.evaluate("document.querySelector('#fixes').hidden"), true, 'no updates for tools that did not come with the app');
  assert.deepEqual(page.errors, []);
});

test('Get Fixes gets what is newer, says what failed, and can be undone', ready, async () => {
  const one = await openBrowser();
  try {
    await one.initScript(`{
      const real = window.fetch;
      const tool = (version, downloaded) => ({ mine: true, builtIn: '1.0', version, downloaded });
      const updates = { streamlink: tool('1.0', false), 'yt-dlp': tool('1.0', false), ffmpeg: tool('1.0', false) };
      window.asked = [];
      window.fetch = async (url, opts) => {
        const at = String(url);
        if (at.startsWith('/api/state')) return Response.json({ ...await (await real(url, opts)).json(), updates });
        if (!at.startsWith('/api/tools/')) return real(url, opts);
        const { name } = JSON.parse(opts?.body || '{}');
        window.asked.push([at.split('/').pop(), name].filter(Boolean).join(' '));
        if (at.endsWith('newest')) return Response.json({ streamlink: { error: 'github.com is away.' }, 'yt-dlp': { newest: '2.0', newer: true }, ffmpeg: { newest: '2.0', newer: true } });
        updates[name] = at.endsWith('update') ? tool('2.0', true) : tool('1.0', false);
        return Response.json({ updates });
      };
    }`);
    await one.goto(`${srv.url}/#settings`);
    await one.click('[data-pane="updates"]');
    await one.waitFor(`!document.querySelector('#fixes').hidden`, { what: 'the button' });
    await one.evaluate(`document.querySelector('#update-panel').hidden = false`); // a copy from Git has no updates of its own
    assert.equal(await one.evaluate(`document.querySelector('#fixes-undo').hidden`), true, 'nothing to undo yet');
    await one.click('#fixes-get');
    await one.waitFor(`!document.querySelector('#fixes-undo').hidden && !document.querySelector('#fixes-get').disabled`, { what: 'the newer one' });
    const said = await one.evaluate(`document.querySelector('#toasts').textContent`);
    assert.match(said, /Got yt-dlp 2\.0 and ffmpeg 2\.0\./);
    assert.match(said, /github\.com is away/);
    await one.click('#fixes-undo');
    await one.waitFor(`document.querySelector('#fixes-undo').hidden`, { what: 'the old one' });
    assert.deepEqual(await one.evaluate('window.asked'), ['newest', 'update yt-dlp', 'update ffmpeg', 'builtin yt-dlp', 'builtin ffmpeg']);
    assert.deepEqual(one.errors, []);
  } finally { await one.close(); }
});

test('a tool that may be too old: the messages lead to Get Fixes, and a finished video asks which size', ready, async () => {
  const s = await startServer({ config: { outputDir: REC, setsDir: SETS, retrySeconds: 1, streamlinkPath: path.join(ROOT, 'test', 'fixtures', 'fake-streamlink.mjs'), ytdlpPath: path.join(ROOT, 'test', 'fixtures', 'fake-yt-dlp.mjs') }, env: { FAKE_FIXED: path.join(tmp, 'never'), FAKE_STREAM_TS: path.join(REC, 'Vol 7.mp4') } });
  const one = await openBrowser({ width: 1500, height: 950 });
  try {
    await one.initScript(`{
      const real = window.fetch;
      window.asked = [];
      window.sent = [];
      window.fetch = async (url, opts) => {
        const at = String(url);
        const tool = { mine: true, builtIn: '1.0', version: '1.0', downloaded: false };
        if (at.startsWith('/api/state')) return Response.json({ ...await (await real(url, opts)).json(), updates: window.own === false ? {} : { streamlink: tool, 'yt-dlp': tool } });
        if (at === '/api/capture/start') sent.push(JSON.parse(opts.body));
        if (!at.startsWith('/api/tools/')) return real(url, opts);
        asked.push(at.split('/').pop());
        return Response.json({});
      };
    }`);
    await one.goto(`${s.url}/#capture`);
    const start = async (link, name) => {
      await one.waitFor(`document.querySelector('[name="channelUrl"]')`);
      await one.type('[name="channelUrl"]', link);
      await one.type('[name="stage"]', name);
      await one.evaluate('document.activeElement.blur()');
      await one.click('[data-start]');
    };
    const inSettings = `!document.querySelector('#view-settings').hidden && document.querySelector('[data-pane="updates"]').getAttribute('aria-selected') === 'true' && window.asked.join() === 'newest'`;
    // yt-dlp can't read the link.
    await start('https://www.youtube.com/outdated', 'Old');
    await one.waitFor(`document.querySelector('.toast.error .act')`, { what: 'the button in the message' });
    assert.match(await one.evaluate(`document.querySelector('.toast.error').textContent`), /Unable to extract player response/);
    await one.click('.toast.error .act');
    await one.waitFor(inSettings, { what: 'Get Fixes to begin' });
    await one.evaluate(`asked.length = 0, document.querySelector('#toasts').replaceChildren()`);
    await one.key('Escape');
    // One it can't use for another reason has no button.
    await start('https://www.youtube.com/gone', 'Gone');
    await one.waitFor(`/unavailable/.test(document.querySelector('#toasts').textContent)`, { what: 'why not' });
    assert.equal(await one.evaluate(`document.querySelectorAll('#toasts .act').length`), 0);
    // A video in several sizes.
    await start('https://www.youtube.com/sized-video', 'Sized');
    await one.waitFor(`document.querySelector('#dlg').open && document.querySelector('.sizes')`, { what: 'the sizes' });
    assert.deepEqual(await one.evaluate(`[...document.querySelectorAll('.sizes label')].map((l) => l.textContent.replace(/\\s+/g, ' ').trim() + (l.querySelector('input').checked ? ' *' : ''))`), ['2160p604K · Bestabout 191.7 MB *', '1080p60about 95.4 MB', '720pabout 39.1 MB']);
    await one.click('#dlg-cancel');
    await one.waitFor(`!document.querySelector('#dlg').open`);
    await sleep(200);
    assert.equal((await s.state()).jobs.filter((j) => j.type === 'download').length, 0, 'Cancel downloads nothing');
    await one.click('[data-start]');
    await one.waitFor(`document.querySelector('#dlg').open && document.querySelector('.sizes')`, { what: 'the sizes again' });
    await one.click('.sizes label:nth-child(2)');
    await one.click('#dlg-ok');
    await s.waitFor(async () => (await s.state()).jobs.some((j) => j.type === 'download'), { what: 'the download' });
    const [job] = (await s.state()).jobs.filter((j) => j.type === 'download');
    assert.match(job.command, /-S res:1080,/);
    await s.waitJobs([job.id]);
    // streamlink waits, but every look fails.
    await start('https://www.twitch.tv/outdated', 'Broken');
    await one.waitFor(`document.querySelector('.capture [data-fix]')`, { what: 'the button in the frame' });
    assert.match(await one.evaluate(`document.querySelector('.cap-text').textContent`), /^streamlink couldn't look whether it's live: Unable to validate response text/);
    await one.click('.capture [data-fix]');
    await one.waitFor(inSettings, { what: 'Get Fixes to begin again' });
    assert.deepEqual(one.errors, []);
  } finally { await one.close(); await s.stop(); }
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

test('Twitch is recorded with streamlink, YouTube with yt-dlp, and the rest can choose', () => {
  for (const [url, tool] of [
    ['https://www.twitch.tv/mossy', 'streamlink'], ['twitch.tv/mossy?a=1', 'streamlink'], ['https://m.twitch.tv/videos', 'streamlink'],
    ['https://www.twitch.tv/videos/123', 'yt-dlp'], ['https://www.twitch.tv/mossy/clip/Abc', 'yt-dlp'], ['https://clips.twitch.tv/Abc', 'yt-dlp'], // finished: a download
    ['https://www.youtube.com/@neonpicnic/live', 'yt-dlp'], ['https://youtu.be/abc', 'yt-dlp'], ['HTTPS://YOUTUBE.COM/watch?v=1', 'yt-dlp'],
    ['https://kick.com/mossy', ''], ['https://example.com/twitch.tv/x', ''], ['https://nottwitch.tv/x', ''], ['', ''], [undefined, ''],
  ]) assert.equal(onlyTool(url), tool, url);
});
