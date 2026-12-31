// Makes the screenshots in docs/images/, and the tables under them in docs/tutorials/.
//
//   npm run screenshots
//
// Builds a demo in throwaway folders (a made-up festival with breaks between sets, two streams
// being recorded with the fake tools, exported sets), drives the real app in headless Chrome,
// draws the numbers and saves the pictures. Then it writes each picture's table into its tutorial.
//
// Needs ffmpeg and Chrome/Edge. Your settings, folders and recordings are never touched. Temp
// paths are shown as the usual folders (D:\\Recordings, D:\\Finished Sets) in the pictures.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { startServer, FFMPEG, FFPROBE, ROOT, tempDir, sleep } from '../test/helpers/harness.js';
import { findChrome, openBrowser } from '../test/helpers/browser.js';
import { builtInPresets } from '../server/presets.js';
import { momentIn } from '../public/js/lineup.js';
import { pathKey } from '../server/platform.js';
import { writeShowWav } from '../test/fixtures/demo-show.js';
import { stagePicture } from '../test/fixtures/stage-picture.js';

if (!FFMPEG || !FFPROBE || !findChrome()) {
  console.error('Needs ffmpeg (with libx264), ffprobe and Chrome/Edge.');
  process.exit(1);
}

const OUT = path.join(ROOT, 'docs', 'images');
const FAKE = path.join(ROOT, 'test', 'fixtures', 'fake-streamlink.mjs');
const FAKE_YT = path.join(ROOT, 'test', 'fixtures', 'fake-yt-dlp.mjs');
const tmp = tempDir('screenshots');
const REC = path.join(tmp, 'rec');
const SETS = path.join(tmp, 'sets');
const OWN = path.join(tmp, 'My Phone Video.mkv');
const NONE = path.join(tmp, 'nothing yet'); // the folders of somebody new
const SHOW = { length: 4500, start: 180, end: 4380, breaks: [870, 1590, 2260, 2960, 3680] };
const ARTISTS = ['Velvet Comet', 'Mossy', 'Night Kite', 'Solara', 'Big Dipper', 'LUMEN8'];
const TWITCH = 'https://www.twitch.tv/neonpicnic';
const YOUTUBE = 'https://www.youtube.com/live';
const SHOWN = { preset: 'Neon Picnic', streams: [{ stage: '', url: TWITCH, tool: 'streamlink' }], channelUrl: TWITCH, captureName: '{event}', setTemplate: '{artist} - {event}.mp4', autoRemux: true,
  watch: { on: true, list: [{ name: 'forestradio', url: 'https://www.twitch.tv/offline', tool: 'streamlink' }] } };
const LINEUP = `8:00 PM - 8:15 PM  ${ARTISTS[0]}\n8:15 PM - 8:27 PM  ${ARTISTS[1]}\n8:27 PM - 8:38 PM  ${ARTISTS[2]}\n8:38 PM  ${ARTISTS[3]}\n8:50 PM  ${ARTISTS[4]}\n9:01 PM - 9:10 PM  ${ARTISTS[5]}`;
const [WIDE, HIGH] = [1500, 950]; // the app's default window
const ZONE = 'America/Los_Angeles'; // the browser has a time zone of its own, so this computer's isn't in the pictures
const legends = [];

// ---- the demo -------------------------------------------------------------------

fs.mkdirSync(REC, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });
const page = await openBrowser({ width: 1280, height: 720, timezone: ZONE });
/** The made-up stage as a file, drawn by the browser. */
async function picture(name, hue, seed) {
  await page.evaluate(`document.body.style.margin = 0; document.body.innerHTML = ${JSON.stringify(stagePicture(hue, seed))}`);
  await page.screenshot(path.join(tmp, name), { x: 0, y: 0, width: 1280, height: 720 });
  return path.join(tmp, name);
}
const ffmpeg = (...args) => execFileSync(FFMPEG, ['-v', 'error', '-y', ...args]);
const AAC = ['-c:a', 'aac', '-aac_coder', 'twoloop', '-ar', '48000'];
/** A video of one picture, with a file date in the summer of 2026. Without `wav` it's silent. */
function video(name, image, seconds, day, { wav = null } = {}) {
  const file = path.join(REC, name);
  ffmpeg('-loop', '1', '-framerate', '1', '-i', image, ...(wav ? ['-i', wav] : []), '-c:v', 'libx264', '-preset', 'ultrafast', '-tune', 'stillimage', '-g', '5', '-pix_fmt', 'yuv420p', ...(wav ? AAC : []), '-t', String(seconds), file);
  return () => { const at = momentIn(day, ZONE) / 1000; fs.utimesSync(file, at, at); };
}
/** 20 s of "stream" that arrives as fast as a real one: 6 Mbit/s and more. */
const stream = (name, image) => ffmpeg('-loop', '1', '-framerate', '25', '-i', image, '-f', 'lavfi', '-i', 'sine=duration=20', '-t', '20', '-c:v', 'libx264', '-preset', 'ultrafast', '-g', '25', '-pix_fmt', 'yuv420p',
  '-b:v', '6M', '-minrate', '6M', '-maxrate', '6M', '-bufsize', '3M', '-x264-params', 'nal-hrd=cbr', ...AAC, '-f', 'mpegts', path.join(tmp, name));

console.log('Making the demo show…');
const [main, forest, sunset, radio] = [await picture('main.png', 325, 1), await picture('forest.png', 150, 4), await picture('sunset.png', 25, 7), await picture('radio.png', 215, 3)];
writeShowWav(path.join(tmp, 'show.wav'), SHOW);
const DAY1 = 'Neon Picnic Day 1';
const dates = [video(`${DAY1}.mp4`, main, SHOW.length, '2026-06-20T21:12', { wav: path.join(tmp, 'show.wav') }), video('Sunset Session.mp4', sunset, 3120, '2026-06-13T22:05'), video('forestradio 2026-06-06.mp4', radio, 5400, '2026-06-06T23:30'), video('Neon Picnic Warm-Up.mp4', forest, 2700, '2026-05-30T20:45')];
ffmpeg('-i', path.join(REC, `${DAY1}.mp4`), '-c', 'copy', '-f', 'mpegts', path.join(REC, `${DAY1}.ts`));
fs.utimesSync(path.join(REC, `${DAY1}.ts`), momentIn('2026-06-20T21:11', ZONE) / 1000, momentIn('2026-06-20T21:11', ZONE) / 1000);
for (const set of dates) set();
stream('stream.ts', main);
stream('stream2.ts', forest);
ffmpeg('-loop', '1', '-framerate', '25', '-i', sunset, '-t', '95', '-vf', 'scale=1920:1080', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', OWN);

const srv = await startServer({
  config: { ...SHOWN, outputDir: REC, setsDir: SETS, streamlinkPath: FAKE, ytdlpPath: FAKE_YT, foldersConfirmed: false,
    presets: [{ name: 'Neon Picnic', settings: SHOWN }, ...builtInPresets()] },
  files: { 'recordings.json': JSON.stringify({ [pathKey(path.join(REC, DAY1))]: { startedAt: momentIn('2026-06-20T19:57', ZONE), drops: [] } }) },
  env: { FAKE_STREAM_TS: path.join(tmp, 'stream.ts'), FAKE_YT_TS: path.join(tmp, 'stream2.ts'), KANDI_RECONNECT_SECONDS: '0', FAKE_MODE: 'slow', REAL_FFMPEG: FFMPEG, SLOW_MS: '20000' },
});

/** Stop at once if the demo's settings ever point anywhere but the throwaway folders. */
async function checkDemoSettings() {
  const { config } = await srv.state();
  const ok = config.outputDir === REC && config.setsDir === SETS && config.streamlinkPath === FAKE && config.ytdlpPath === FAKE_YT;
  if (!ok) throw new Error(`demo settings changed: ${JSON.stringify({ outputDir: config.outputDir, setsDir: config.setsDir, streamlinkPath: config.streamlinkPath })}`);
}

// ---- helpers --------------------------------------------------------------------

const q = JSON.stringify;

/**
 * Show the throwaway folders as the usual ones, only for the instant of a
 * screenshot: unprettify() puts every text and input value back, so nothing
 * the page saves or sends ever has the real folders in it.
 */
async function prettify() {
  const map = [[NONE, 'D:\\Recordings'], [SETS, 'D:\\Finished Sets'], [REC, 'D:\\Recordings'], [FAKE, 'streamlink'], [FAKE_YT, 'yt-dlp'], [path.join(ROOT, 'test', 'fixtures', 'slow-ffmpeg.mjs'), 'ffmpeg'], [FFMPEG, 'ffmpeg'], [OWN, 'D:\\Camera\\My Phone Video.mkv']];
  await page.evaluate(`(() => {
    const map = ${q(map)};
    const fix = (s) => map.reduce((acc, [a, b]) => acc.split(a).join(b), s);
    const undo = (window.__unpretty = []);
    // The Exports Folder is in two parts there, and each has only half of the path.
    const [head, tail] = document.querySelectorAll('#export-dir > *');
    if (tail && map.some(([a]) => a === head.textContent + tail.textContent)) {
      const to = fix(head.textContent + tail.textContent), at = to.lastIndexOf('\\\\');
      for (const [el, text] of [[head, to.slice(0, at)], [tail, to.slice(at)]]) { undo.push([el.firstChild, 'nodeValue', el.textContent]); el.firstChild.nodeValue = text; }
    }
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n; (n = walk.nextNode());) {
      if (map.some(([a]) => n.nodeValue.includes(a))) { undo.push([n, 'nodeValue', n.nodeValue]); n.nodeValue = fix(n.nodeValue); }
    }
    for (const el of document.querySelectorAll('input, textarea')) {
      if (map.some(([a]) => el.value.includes(a))) { undo.push([el, 'value', el.value]); el.value = fix(el.value); }
    }
  })()`);
}

async function unprettify() {
  await page.evaluate(`for (const [node, key, value] of window.__unpretty || []) node[key] = value; window.__unpretty = [];`);
}

/** Draw a number at each callout: it outlines `sel` (or all matches with all: true). What it is goes in the table under the picture. */
async function annotate(callouts) {
  const missing = await page.evaluate(`(() => {
    document.querySelector('#doc-ann')?.remove();
    const root = document.createElement('div');
    root.id = 'doc-ann';
    // An open <dialog> sits above everything, so draw inside it.
    const dialog = document.querySelector('dialog[open]');
    if (dialog) dialog.style.overflow = 'visible';
    root.style.cssText = 'position:fixed;left:0;top:0;z-index:9999;pointer-events:none';
    (dialog || document.body).append(root);
    const missing = [];
    ${q(callouts)}.forEach((c, i) => {
      const els = [...document.querySelectorAll(c.sel)].filter((e) => e.getClientRects().length);
      if (!els.length) { missing.push(c.sel); return; }
      const rs = (c.all ? els : [els[0]]).map((e) => e.getBoundingClientRect());
      const pad = c.pad ?? 5;
      const l = Math.max(2, Math.min(...rs.map((r) => r.left)) - pad), t = Math.max(2, Math.min(...rs.map((r) => r.top)) - pad);
      const r = Math.min(innerWidth - 2, Math.max(...rs.map((r) => r.right)) + pad), b = Math.min(innerHeight - 2, Math.max(...rs.map((r) => r.bottom)) + pad);
      const box = document.createElement('div');
      box.style.cssText = 'position:absolute;border:2px solid #ffd23f;border-radius:8px;box-shadow:0 0 0 1px rgba(0,0,0,.6), inset 0 0 0 1px rgba(0,0,0,.4)';
      Object.assign(box.style, { left: l + 'px', top: t + 'px', width: r - l + 'px', height: b - t + 'px' });
      const chip = document.createElement('b');
      chip.textContent = i + 1;
      chip.style.cssText = 'position:absolute;background:#ffd23f;color:#14121f;font:700 15px/25px "Segoe UI",Inter,sans-serif;width:25px;height:25px;text-align:center;border-radius:50%;box-shadow:0 0 0 2px #14121f, 0 2px 8px rgba(0,0,0,.7)';
      const [side, edge] = (c.at || 'left top').split(' ');
      const low = b - t < 56; // one line: next to it, or the number hides the first word
      const x = side === 'over' || side === 'under' ? (l + r) / 2 - 13 : side === 'right' ? r - (low ? 6 : 13) : l - 20;
      const y = side === 'over' ? t - 20 : side === 'under' ? b - 7 : edge === 'bottom' ? b - 13 : low ? (t + b) / 2 - 13 : t - 12;
      chip.style.left = Math.max(4, Math.min(innerWidth - 29, x)) + 'px';
      chip.style.top = Math.max(4, Math.min(innerHeight - 29, y)) + 'px';
      root.append(box, chip);
    });
    // The numbers go over every outline.
    root.append(...root.querySelectorAll('b'));
    return missing;
  })()`);
  if (missing.length) throw new Error(`no element for: ${missing.join(', ')}`);
}

/** The part of the window around `selectors`, plus a margin. Without selectors all of it. */
async function areaOf(selectors, margin) {
  return page.evaluate(`(() => {
    if (!${q(selectors)}) return { x: 0, y: 0, width: innerWidth, height: innerHeight };
    const rs = ${q(selectors)}.flatMap((s) => [...document.querySelectorAll(s)]).filter((e) => e.getClientRects().length).map((e) => e.getBoundingClientRect());
    const l = Math.max(0, Math.min(...rs.map((r) => r.left)) - ${margin}), t = Math.max(0, Math.min(...rs.map((r) => r.top)) - ${margin});
    return { x: l, y: t, width: Math.min(innerWidth, Math.max(...rs.map((r) => r.right)) + ${margin}) - l, height: Math.min(innerHeight, Math.max(...rs.map((r) => r.bottom)) + ${margin}) - t };
  })()`);
}

/** The bar the app has at the top, which a browser doesn't show. */
async function appBar() {
  await page.evaluate(`document.documentElement.classList.add('app'); document.querySelector('#titlebar').hidden = document.querySelector('#win-buttons').hidden = false;
    document.querySelector('#menus').innerHTML = ['File', 'Edit', 'Help'].map((m) => '<div><button type="button">' + m + '</button></div>').join(''); dispatchEvent(new Event('resize'));`);
}

async function shot(name, { area = null, callouts = [], margin = 22, mouseAt = null }) {
  await page.evaluate(`document.activeElement?.blur(); document.querySelector('#toasts').style.visibility = 'hidden'`);
  const { x, y } = mouseAt ? await page.center(mouseAt) : { x: 2, y: 2 }; // nothing lights up under it
  await page.mouse('mouseMoved', x, y, { button: 'none' });
  await sleep(250);
  // The page may update in between and bring the real paths back: then once more.
  // They hold this computer's user name, so a picture with them is never kept.
  let clip;
  for (let i = 0; ; i++) {
    await prettify();
    await annotate(callouts);
    clip = await areaOf(area, margin);
    await page.screenshot(path.join(OUT, `${name}.png`), clip);
    const shown = await page.evaluate(`document.body.innerText + [...document.querySelectorAll('input, textarea')].map((e) => e.value).join(' ')`);
    if (![tmp, ROOT, os.homedir()].some((p) => shown.toLowerCase().includes(p.toLowerCase()))) break;
    if (i > 8) { fs.rmSync(path.join(OUT, `${name}.png`)); throw new Error(`${name}: this computer's own paths keep showing: ${shown.split('\n').filter((l) => [tmp, ROOT, os.homedir()].some((p) => l.toLowerCase().includes(p.toLowerCase()))).join(' | ').slice(0, 300)}`); }
    await unprettify();
    await sleep(120);
  }
  await page.evaluate(`document.querySelector('#doc-ann')?.remove()`);
  await unprettify();
  await page.evaluate(`document.querySelector('#toasts').style.visibility = ''`);
  legends.push({ name, rows: callouts.map((c, i) => [i + 1, c.label, c.desc]) });
  console.log(`  docs/images/${name}.png (${Math.round(clip.width)}×${Math.round(clip.height)})`);
}

async function tab(view) {
  await page.click(`nav [data-view="${view}"]`);
  await page.waitFor(`!document.querySelector('#view-${view}').hidden`);
  await sleep(400);
}
const open = (what) => page.waitFor(`document.querySelector('${what}').open`, { what });
const quiet = () => srv.waitFor(async () => (await srv.state()).jobs.every((j) => !['queued', 'running'].includes(j.status)), { timeout: 120000, what: 'the jobs' });

// ---- the shots ------------------------------------------------------------------

console.log('Taking screenshots…');
try {
  await page.viewport(WIDE, HIGH);

  // The README's: Source and Cut Sets with nothing in them yet.
  fs.mkdirSync(NONE);
  const empty = await startServer({ config: { outputDir: NONE, setsDir: NONE, streamlinkPath: FAKE, ytdlpPath: FAKE_YT, foldersConfirmed: true, presets: builtInPresets() } });
  try {
    await page.goto(`${empty.url}/?demo=1`);
    await page.waitFor(`document.querySelector('.stream [data-start]')`, { what: 'the page' });
    await appBar();
    await tab('capture');
    await shot('readme-source', {});
    await tab('cut');
    await shot('readme-cut-sets', {});
  } finally { await empty.stop(); }

  await page.goto(`${srv.url}/?demo=1`);
  await open('#dlg');
  await appBar();
  await sleep(600);
  await shot('first-start', {
    area: ['#dlg'],
    callouts: [
      { sel: '.field:has(#fs-out)', label: 'Recordings Folder', desc: 'Where whole streams are saved. Pick a drive with room: a few GB per hour.' },
      { sel: '.field:has(#fs-sets)', label: 'Exports Folder', desc: 'Where the sets you cut go.' },
      { sel: '#dlg-ok', at: 'right', label: 'Save Folders', desc: 'And you\'re in.' },
    ],
  });
  await page.click('#dlg-ok');
  await srv.waitFor(async () => (await srv.state()).config.foldersConfirmed, { what: 'the folders to be saved' });
  await page.waitFor(`!document.querySelector('#dlg').open`);
  await checkDemoSettings();

  // Source, before a recording.
  await tab('capture');
  await page.type('[name="stage"]', 'Neon Picnic Day 2');
  await page.waitFor(`document.querySelector('.ready.good')`);
  await shot('capture', {
    callouts: [
      { sel: '.stream .names', label: 'Name', desc: 'What you record. The file is named after it.' },
      { sel: '.stream .row:has([name="multi"])', label: 'Multi-Stream Event', desc: 'For the stages of one event: they share an **Event Name**, and each has its own **Stage Name**.' },
      { sel: '.stream .linked', label: 'Link', desc: 'Of the live stream, or of a finished YouTube video.' },
      { sel: '.stream .choices .row:first-child', label: 'Quality', desc: 'The best there is, or the best up to a size.' },
      { sel: '.stream .row:has([name="convert"])', label: 'Convert to .mp4', desc: 'When the recording ends. **Cut Sets** needs the `.mp4`.' },
      { sel: '.stream .row:has([name="retrySeconds"])', label: 'Check Every', desc: 'How often it looks whether the channel is live yet.' },
      { sel: '.stream [data-schedule]', label: 'Schedule', desc: 'Start and stop at set times.' },
      { sel: '.stream [data-start]', label: 'Start Capture', desc: 'Waits until the channel is live, then records.' },
      { sel: '.add-tile', label: 'Add a Stream', desc: 'One more frame. Or paste a link anywhere on this screen.' },
      { sel: '#open-video', label: 'Open Video', desc: 'Cut [a video you already have](open-video.md).' },
      { sel: '#watch', label: 'Watch List', desc: 'Channels that are recorded by themselves whenever they go live.' },
      { sel: '#capture-path', label: 'Saves To', desc: 'The Recordings Folder. Click it to change it.' },
      { sel: '#capture-files', label: 'The Files', desc: 'What each recording will be called, as you type.' },
      { sel: '#capture-space', label: 'Room Left', desc: 'And about how many hours of these streams that is.' },
      { sel: '.preset-pick', label: 'Preset', desc: 'Which show you work on. Each has its own links, folders and names.' },
    ],
  });

  // Two stages of one event, being recorded.
  await page.click('.stream [name="multi"]');
  await page.type('.stream [name="event"]', 'Neon Picnic Day 2');
  await page.type('.stream [name="stage"]', 'Main Stage');
  await page.click('#stream-add');
  await page.type('.stream[data-i="1"] [name="stage"]', 'Forest Stage');
  await page.type('.stream[data-i="1"] [name="channelUrl"]', YOUTUBE);
  await checkDemoSettings();
  await page.evaluate(`for (const b of document.querySelectorAll('.stream [data-start]')) b.click()`);
  await page.waitFor(`document.querySelectorAll('.capture.recording').length === 2`, { what: 'recording' });
  await page.waitFor(`[...document.querySelectorAll('.cap-pic img')].filter((i) => !i.hidden).length === 2`, { what: 'the pictures of the streams' });
  await sleep(3000);
  await shot('recording', {
    callouts: [
      { sel: '#rec-count', at: 'right', label: 'How Many', desc: 'Are recording or waiting. The bar at the bottom says it on every screen.' },
      { sel: '.capture:first-child .cap-pic', label: 'The Picture', desc: 'Out of the stream, about one a minute.' },
      { sel: '.capture:first-child .cap-title', label: 'Name and Status', desc: 'Waiting for the stream, recording, reconnecting after a drop, or ended.' },
      { sel: '.capture:first-child .cap-rate', label: 'What Arrives', desc: 'The more of the stream comes in, the more beads light up.' },
      { sel: '.capture:first-child .cap-sum', at: 'right bottom', label: 'Time and Size', desc: 'Of the recording so far.' },
      { sel: '.capture:last-child [data-stop]', at: 'right', label: 'Stop Capture', desc: 'Stops only this stream. What was recorded is kept.' },
      { sel: '#capture-stop', at: 'right', label: 'Stop All', desc: 'When more than one is running.' },
      { sel: '.capture:last-child summary', label: 'Log', desc: 'Exactly what streamlink or yt-dlp says, starting with the command.' },
      { sel: '#capture-files', label: 'The Files', desc: 'The streams of one event are together.' },
    ],
  });
  await page.click('#capture-stop');
  await open('#dlg');
  await page.click('#dlg-ok');
  await srv.waitFor(async () => (await srv.state()).captures.every((c) => c.status === 'idle'), { what: 'the captures to stop' });
  await quiet();
  // They were only a few seconds long.
  for (const f of fs.readdirSync(REC).filter((n) => n.includes('Day 2'))) fs.rmSync(path.join(REC, f), { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); // Windows may hold them for a moment

  // Open Video. Only looked at, not opened.
  await page.evaluate(`location.hash = '#open'; location.reload()`);
  await open('#video-dlg');
  await appBar();
  await page.type('#video-path', OWN);
  await page.evaluate('document.activeElement.blur()');
  await page.waitFor(`!document.querySelector('#video-open').disabled`, { what: 'the video to be read' });
  await shot('open-video', {
    area: ['#video-dlg'],
    callouts: [
      { sel: '#video-path', label: 'Video', desc: 'The file you want to cut. You can paste its path too.' },
      { sel: '#video-browse', label: 'Browse…', at: 'right top', desc: 'Pick it in a window.' },
      { sel: '#video-info', label: 'What It Is', desc: 'Its picture and length, once it was read.' },
      { sel: '#video-event input', label: 'Event Name', desc: "Filled in from the file. It's in the sets' file names." },
      { sel: '#video-how', label: 'What Happens', desc: 'Whether it opens right away, or a copy is made first.' },
      { sel: '#video-open', at: 'right', label: 'Open in Cut Sets', desc: 'Goes on to Cut Sets as soon as the video is ready.' },
    ],
  });
  await page.click('#video-close');

  // Cut Sets, with its sets saved.
  const cuts = [SHOW.start, ...SHOW.breaks.map((t) => t + 25), SHOW.end];
  await srv.api('PUT', '/api/project', { source: `${DAY1}.mp4`, event: DAY1, segments: ARTISTS.map((name, i) => ({ name, start: cuts[i], end: cuts[i + 1], filename: `${name} - ${DAY1}.mp4` })) });
  await tab('files');
  await page.openFile(`${DAY1}.mp4`);
  await page.waitFor(`document.querySelector('#video').readyState >= 1`, { what: 'the video' });
  await page.waitFor(`document.querySelector('#loud-status').dataset.state === 'done'`, { timeout: 60000, what: 'the audio analysis' });
  await page.waitFor(`document.querySelectorAll('#sets .set').length === ${ARTISTS.length}`, { what: 'the sets' });
  await page.click('#sets .set:nth-child(3) .num');
  await page.evaluate(`(async () => { const v = document.querySelector('#video'); v.currentTime = 2050; await new Promise((r) => v.addEventListener('seeked', r, { once: true })); })()`);
  await srv.api('POST', '/api/jobs/clear', {});
  await sleep(1200);
  await shot('overview', {}); // Your First Show's: as you'd see it
  await shot('cut-sets', {
    callouts: [
      { sel: '#cut-source + .select', label: 'Source Video', desc: 'Which recording to cut.' },
      { sel: '.cut-top .ep', label: 'Event Name', desc: "Filled in from the recording. It's in the sets' file names." },
      { sel: '#cut-close', label: 'Close Video', at: 'right top', desc: 'Puts the video away. Its sets are saved, and nothing is deleted.' },
      { sel: '.time-box', label: 'Time', desc: 'Where you are. Type a time like `1:23:45` and press Enter to jump there.' },
      { sel: '.jumps', label: 'Play and Jump', desc: 'Play or pause (Space), and 1 minute, 10 seconds or 1 second back or forward.' },
      { sel: '.sound', label: 'Speed and Volume', at: 'right top', desc: '1× to 8×. Neither changes the export.' },
      { sel: '#sets', label: 'The Sets', desc: 'One bead each. Click one to change it. Everything about them is [below](#making-sets).' },
      { sel: '.export', label: 'Export', desc: 'The folder, the format, and **Export All Sets**. See [Exporting](#exporting).' },
      { sel: '.tl-box.over', label: 'Whole Show', desc: 'The full recording. Click to jump.' },
      { sel: '.tl-box.near', label: 'Zoomed Timeline', at: 'left bottom', desc: "Close up around the playhead, the red bead. Drag a set's edge to move a cut." },
      { sel: '#keys', at: 'over', label: 'Keyboard Shortcuts', desc: 'All of them.' },
      { sel: '#clip', at: 'over', label: 'Make a Clip', desc: 'A short clip of this moment, also upright for phones (C).' },
      { sel: '.zoom', label: 'Zoom', at: 'right top', desc: 'How much the lower timeline shows. The mouse wheel does it too.' },
    ],
  });

  // Wider, so there's room for the numbers.
  const edge = await page.center('[data-split="sets"]');
  await page.drag(edge, { x: edge.x - 190, y: edge.y });
  await sleep(400);
  await shot('cut-set', {
    area: ['.sets-col'],
    margin: 16,
    callouts: [
      { sel: '#undo, #redo', all: true, at: 'under', label: 'Undo and Redo', desc: 'Your last change to the sets, and the ones before it.' },
      { sel: '#lineup', at: 'under', label: 'Paste Set Times', desc: 'Makes all the sets from a lineup with times.' },
      { sel: '#set-add', at: 'under', label: 'New Set', desc: 'Starts at the playhead (N). The set before it ends there.' },
      { sel: '.set.selected input.name', label: 'Artist', desc: 'Type the name. The file name fills itself in.' },
      { sel: '.set.selected .sw', label: 'Export This Set', at: 'right top', desc: 'Turn it off to leave the set out.' },
      { sel: '.set.selected .edge:first-child', label: 'Start', desc: 'Type a time, move it to where you are (I), or play from there.' },
      { sel: '.set.selected .edge:nth-child(2)', label: 'End', desc: 'The same (O). Play starts 10 seconds before the end.' },
      { sel: '.set.selected input.fn', label: 'File Name', at: 'left bottom', desc: 'From the artist and the event. Change it if you like.' },
      { sel: '.set.selected [data-act="more"]', label: 'More', at: 'right bottom', desc: 'Merge Up and Delete Set. A right-click on a set has them too.' },
      { sel: '#export-browse', label: 'Exports Folder', desc: 'Where the sets go. Click to change it.' },
      { sel: '#format-change', at: 'over', label: 'Format', desc: 'What they are exported as. *Original* keeps the quality of the stream.' },
      { sel: '#extras-change', at: 'over', label: 'Extras', desc: 'A cover, the same loudness, or fades.' },
      { sel: '#export-more', at: 'over', label: 'More', desc: 'Copy Tracklist, and the ffmpeg commands to run by hand.' },
      { sel: '#export', at: 'over', label: 'Export All Sets', desc: 'Shows everything once more before it starts.' },
    ],
  });

  await page.click('#export');
  await open('#dlg');
  await shot('export-dialog', {
    area: ['#dlg'],
    callouts: [
      { sel: '.to-export', label: 'The Sets', desc: 'With their file names and lengths, and whether one replaces an older one.' },
      { sel: '#ex-format', label: 'Format', desc: 'Click to choose another one.' },
      { sel: '.row:has(#ex-level)', label: 'Same Loudness', desc: 'Every set equally loud.' },
      { sel: '#ex-folder', label: 'Saves To', desc: 'Click to choose another folder.' },
      { sel: '#dlg-note', label: 'Size', desc: 'About how large they get together.' },
      { sel: '#dlg-ok', at: 'right', label: 'Export', desc: 'Starts the jobs. (Says Export and Replace if some already exist.)' },
    ],
  });
  await page.click('#dlg-cancel');
  await sleep(300);

  await page.click('#format-change');
  await open('#dlg');
  await page.evaluate(`document.querySelector('.format input[value="h264"]').click()`);
  await shot('format', {
    area: ['#dlg'],
    callouts: [
      { sel: '.formats fieldset:first-child', label: 'Video', desc: '*Original* copies the stream as it is. The others make a new video, for older or newer devices.' },
      { sel: '.formats fieldset:nth-child(2)', label: 'For a Video Editor', desc: 'Very large files that edit smoothly.' },
      { sel: '.formats fieldset:nth-child(3)', label: 'Only the Sound', desc: 'For a phone, a podcast or a music program.' },
      { sel: '[data-size="h264"]', label: 'Size and Time', desc: 'About how large your sets get together, and how long it takes.' },
      { sel: '[data-for="height"]', label: 'Size', desc: 'Smaller, if you like. Never larger than the recording.' },
      { sel: '[data-for="fps"]', label: 'Frames per Second', desc: 'Fewer make smaller files.' },
      { sel: '[data-for="quality"]', label: 'Quality', desc: 'Good is fine for nearly everything. *Fit a File Size…* aims at a number of MB per set.' },
      ...(await page.evaluate(`!document.querySelector('[data-for="gpu"]').hidden`) ? [{ sel: '[data-for="gpu"]', label: 'Graphics Card', desc: 'Much faster. Only there when yours can do the format.' }] : []),
      { sel: '#dlg-ok', at: 'right', label: 'Use This Format', desc: 'Saves it with the preset. The file names get the right ending.' },
    ],
  });
  await page.click('#dlg-cancel');
  await sleep(300);

  await page.click('#extras-change');
  await open('#dlg');
  await shot('extras', {
    area: ['#dlg'],
    callouts: [
      { sel: '.extra:has([name="level"])', label: 'Same Loudness', desc: 'Every set equally loud, at the level YouTube and Spotify use.' },
      { sel: '.extra-fades', label: 'Fades', desc: 'At the start and end of each file.' },
      { sel: '.extra:has([name="details"])', label: 'Artist and Event', desc: "Saved inside the file, so they're there even if it's renamed." },
      { sel: '.extra-cover', label: 'Cover Picture', desc: 'For .mp4, .m4a, .mp3 and .flac files.' },
      { sel: '#dlg-ok', at: 'right', label: 'Use These', desc: 'Saves them with the preset.' },
    ],
  });
  await page.click('#dlg-cancel');
  await sleep(300);

  await page.click('#lineup');
  await open('#dlg');
  await page.evaluate(`{ const el = document.querySelector('#st-text'); el.value = ${q(LINEUP)}; el.dispatchEvent(new Event('input', { bubbles: true })); el.blur(); }`);
  await shot('lineup', {
    area: ['#dlg'],
    callouts: [
      { sel: '#st-text', label: 'The Lineup', desc: 'Paste it as you found it. A line needs a time and a name.' },
      { sel: '.field:has(#st-start)', label: 'The Recording Started', desc: 'The app remembers this for everything it records. For other videos it guesses.' },
      { sel: '.field:has(#st-zone)', label: 'The Times Are In', desc: 'The time zone of the show.' },
      { sel: '#st-found', label: 'The Sets', desc: 'Where each one is in the recording, before anything changes.' },
      { sel: '#dlg-ok', at: 'right', label: 'Make the Sets', desc: 'Says Replace With 6 Sets if there are some already. **Undo** brings those back.' },
    ],
  });
  await page.click('#dlg-cancel');
  await sleep(300);

  await page.click('#clip');
  await open('#dlg');
  await page.click('label:has([name="shape"][value="upright"])');
  await sleep(500);
  await shot('clip', {
    area: ['#dlg'],
    callouts: [
      { sel: '#clip-canvas', label: 'The Picture', desc: 'All of it. The clip gets what is in the pink frame: drag that to the part you want.' },
      { sel: '#clip-play', label: 'Play the Clip', desc: 'From its start to its end.' },
      { sel: '.segments:has([name="shape"])', label: 'Shape', desc: '*Upright* is for TikTok, Reels and Shorts.' },
      { sel: '.clip-length', label: 'Length', desc: '15, 30, 60 or 90 seconds, or your own, up to 10 minutes.' },
      { sel: '.clip-start', label: 'Start', desc: 'Where you were in the video. Move it, or type a time.' },
      { sel: '#clip-part .segments', label: 'Part of the Picture', desc: 'Which side to keep, or all of it on a blurred background.' },
      { sel: '#clip-tag-on', label: 'Name on the Picture', desc: "The artist's name, at the top or the bottom." },
      { sel: '#clip-name', label: 'File Name', desc: 'From the artist and the event, with a number.' },
      { sel: '#dlg-ok', at: 'right', label: 'Make the Clip', desc: 'It goes in the Exports Folder. The bar at the bottom shows how far it is.' },
    ],
  });
  await page.click('#dlg-cancel');
  await sleep(300);

  // Export for real, then Files.
  await checkDemoSettings();
  await page.click('#export');
  await open('#dlg');
  await page.click('#dlg-ok');
  await srv.waitFor(async () => {
    const jobs = (await srv.state()).jobs.filter((j) => j.type === 'cut');
    return jobs.length === ARTISTS.length && jobs.every((j) => j.status === 'done');
  }, { timeout: 120000, what: 'the export' });
  await tab('files');
  await page.click(`#files-list [data-file="${DAY1}.mp4"] .who`);
  await page.waitFor(`document.querySelectorAll('#file-sets .ok-text').length === ${ARTISTS.length}`, { what: 'the exported sets' });
  await page.waitFor(`[...document.querySelectorAll('#files-list .long')].every((el) => el.textContent) && [...document.querySelectorAll('#files-list .still img, #file-side .still img')].every((i) => i.naturalWidth)`, { timeout: 60000, what: 'the pictures' });
  await page.click('#files-list .file:nth-child(4) [data-pick]');
  await srv.api('POST', '/api/jobs/clear', {});
  await page.evaluate(`document.querySelector('#jobs').classList.remove('open')`);
  await sleep(500);
  await shot('files', {
    callouts: [
      { sel: '.files-main .segments', label: 'Which Files', desc: 'Your recordings, the sets you exported, or your clips.' },
      { sel: '#files-delete', at: 'over', label: 'Delete Selected', desc: 'The ticked files, after one question that names them all.' },
      { sel: '#files-all', at: 'over', label: 'Select All', desc: 'Or what the search found. The same as Ctrl+A in the list.' },
      { sel: '.files-main .search', at: 'over', label: 'Search', desc: 'By name.' },
      { sel: '#files-refresh', at: 'over', label: 'Refresh', desc: 'Reads the folder again.' },
      { sel: '#files-folder', label: 'Open Folder', at: 'right top', desc: "In your computer's file manager." },
      { sel: '#files-list .file:nth-child(1)', label: 'A Recording', desc: 'Double-click it to cut it. A right-click, or ⋯, has everything you can do with it.' },
      { sel: '#files-list .file:nth-child(1) .cuts', label: 'Its Sets', desc: 'A bead for each one, or *Not Cut Yet*.' },
      { sel: '#files-list .file:nth-child(4) [data-pick]', label: 'Select', desc: 'Tick several files. With Shift, everything in between too.' },
      { sel: '#file-side .file-about', label: 'The One You Chose', desc: 'Its length, size and sets. ✓ is an exported one.' },
      { sel: '#file-acts', label: 'What You Can Do', desc: 'Cut it, convert it, show it in its folder, or delete it.' },
    ],
  });

  // The jobs, with a slow export running.
  await srv.api('PUT', '/api/config', { ffmpegPath: path.join(ROOT, 'test', 'fixtures', 'slow-ffmpeg.mjs') });
  const slow = await srv.api('POST', '/api/export', { source: `${DAY1}.mp4`, overwrite: true, segments: ARTISTS.slice(0, 2).map((name, i) => ({ name, start: cuts[i], end: cuts[i + 1], filename: `${name} - ${DAY1}.mp4` })) });
  await page.waitFor(`document.querySelector('#jobs.open #jobs-list .job')`, { what: 'the drawer, which opens by itself' });
  await page.waitFor(`[...document.querySelectorAll('#jobs-list .bar i')].some((i) => parseFloat(i.style.width) > 30)`, { timeout: 60000, what: 'progress' });
  await shot('jobs', {
    area: ['#jobs'],
    margin: 16,
    mouseAt: '#jobs .jobs-actions h2', // it closes by itself when the mouse leaves
    callouts: [
      { sel: '#jobs-toggle', label: 'Jobs', desc: 'What is running and how far it is. Click to open or close.' },
      { sel: '#jobs-list .job:has(.job-status.running) .job-status', label: 'Status', desc: 'Queued, running, done, failed or canceled.' },
      { sel: '#jobs-list .job:has(.job-status.running) .hint', label: 'What It Makes', desc: 'The quality, how much of it is there, and the time left.' },
      { sel: '#jobs-list .job:has(.job-status.running) .bar', label: 'Progress', desc: 'In percent. A job that waits says what for.' },
      { sel: '#jobs-list .job:has(.job-status.running) [data-cancel]', label: 'Cancel', at: 'right top', desc: 'Stops the job. Nothing half-written is left behind.' },
      { sel: '#jobs-list .job:has(.job-status.running) summary', label: 'Command & Log', desc: 'The exact command and its output.' },
      { sel: '#jobs-cancel', label: 'Cancel All', at: 'right top', desc: 'Everything that runs or waits.' },
      { sel: '#jobs-clear', label: 'Clear Finished', at: 'right top', desc: 'Tidies the list.' },
      { sel: '#strip-space', label: 'Free Space', desc: 'On the disk with your recordings.' },
    ],
  });
  for (const { id } of slow.json) await srv.api('POST', `/api/jobs/${id}/cancel`, {});
  await quiet();

  // Settings, over the screen you were on.
  await page.evaluate(`document.querySelector('#jobs').classList.remove('open')`);
  await page.click('#gear');
  await page.waitFor(`!document.querySelector('#view-settings').hidden`);
  await sleep(400);
  await shot('settings', {
    area: ['#settings-form'],
    callouts: [
      { sel: '#settings-tabs', label: 'Sections', desc: 'Everything there is to set.' },
      { sel: '#preset-list', label: 'Presets', desc: 'Every show you have settings for. **Use** switches to it, ✕ deletes it. *Any Show* always stays.' },
      { sel: '#preset-add', label: 'New Preset', desc: 'Asks for a name, a stream and folders, and starts a new one.' },
      { sel: '#settings-close', label: 'Close', at: 'right top', desc: 'Or press Esc.' },
    ],
  });
  await page.click('[data-pane="look"]');
  await sleep(300);
  await shot('colors', { area: ['#settings-form'] });

  // The made-up festival's add-on, in a KandiCUT of its own.
  const fest = path.join(ROOT, 'test', 'fixtures', 'festival');
  const shop = http.createServer((_, res) => res.end(JSON.stringify({ addOns: [['forest-nights', 'Forest Nights', 'Two stages between the trees, with every year since 2016.', 12e6], ['harbor-lights', 'Harbor Lights', 'One weekend by the sea, with posters and past sets.', 8e6]]
    .map(([id, name, about, size]) => ({ id, name, about, size, api: 1, version: '2027-06-01T10:00', sha256: '0'.repeat(64) })) })));
  await new Promise((r) => shop.listen(0, '127.0.0.1', r));
  const picnic = await startServer({ env: { KANDI_ADDON_SITE: `http://127.0.0.1:${shop.address().port}` }, files: Object.fromEntries(fs.readdirSync(fest).map((f) => [`addons/neon-picnic/${f}`, fs.readFileSync(path.join(fest, f), 'utf8')])),
    config: { outputDir: NONE, setsDir: NONE, streamlinkPath: FAKE, ytdlpPath: FAKE_YT, preset: 'Any Show', presets: [] } });
  try {
    await picnic.api('POST', '/api/preset', { action: 'use', name: 'Neon Picnic' });
    await page.goto(`${picnic.url}/?demo=1#times-neon-picnic`);
    await page.waitFor(`document.querySelectorAll('.tt-stage').length === 3`, { what: 'the timetable' });
    await appBar();
    await page.click('[data-stage="Main Stage"]');
    await page.click('.tt-stages li:nth-child(2) .tt-string button:nth-child(2)');
    await page.click('.tt-stages li:nth-child(2) .tt-string button:nth-child(3)');
    await sleep(400);
    await shot('timetable', {
      callouts: [
        { sel: '.tt-days .segments', at: 'right', label: 'Day', desc: "Every day has its own sets. What you chose stays when you look at another one." },
        { sel: '.tt-stages li:nth-child(1) .tt-stage', label: 'Stage', desc: 'Click it for all of its sets. Green means that KandiCUT has the link of its stream.' },
        { sel: '.tt-stages li:nth-child(2) .tt-string button:nth-child(2)', label: 'Set', desc: 'Click the ones you want.' },
        { sel: '[data-clock]', label: 'Clock', at: 'over', desc: "The festival's time, or yours. Only there when they differ." },
        { sel: '[data-find]', label: 'Find Streams', at: 'over', desc: "Looks at the festival's channel for the stream of each stage." },
        { sel: '.tt .head [data-edit]', label: 'Change Set Times', at: 'over', desc: 'All of them as text.' },
        { sel: '.tt-sum', label: 'What You Get', desc: 'One recording per stage, and about how large they get.' },
        { sel: '[data-fill]', label: 'Set Up in Source', at: 'over', desc: 'Fills in a frame for each stage, with its link, start and stop.' },
      ],
    });
    await page.click('#gear');
    await page.click('[data-pane="addons"]');
    await page.waitFor(`document.querySelectorAll('#addon-available li').length === 2`, { what: 'the add-ons to get' });
    await page.evaluate(`document.querySelector('#addon-restart').hidden = document.querySelector('#addon-restart-now').hidden = false; document.querySelector('#addon-restart-text').textContent = 'Add-ons are read when KandiCUT starts.'`);
    await sleep(300);
    await shot('add-ons', {
      area: ['#settings-form'],
      callouts: [
        { sel: '#addon-list li b', label: 'Your Add-Ons', desc: "Each with how it is: in use with its preset, off, waiting for a restart, or why it doesn't work." },
        { sel: '#addon-list .check', label: 'On', at: 'over', desc: 'Turns it off without removing it.' },
        { sel: '#addon-list [data-addon-remove]', label: 'Remove', at: 'right top', desc: 'Deletes its files after you confirm. Its preset and your settings stay.' },
        { sel: '#addon-add', label: 'Add an Add-On', desc: 'Choose the .zip you got, or its folder.' },
        { sel: '#addon-restart-now', label: 'Restart Now', at: 'under', desc: 'Shows after a change, because add-ons are read when KandiCUT starts.' },
        { sel: '[data-addon-get]', label: 'Get', at: 'over', desc: 'Downloads that add-on. With a newer version of one you have, it says **Update**.' },
        { sel: '#addon-guide', label: 'Read the Guide on GitHub', at: 'right', desc: 'This page, with how to make your own.' },
      ],
    });
  } finally { await picnic.stop(); shop.close(); }

  if (page.errors.length) console.log('Page errors:', page.errors);
} catch (err) {
  console.error(err.message);
  console.error('state:', await page.evaluate(`[document.querySelector('.cap-state')?.textContent, document.querySelector('.capture .log')?.textContent.slice(-600), document.querySelector('#toasts')?.innerText].join('\\n---\\n')`).catch(() => ''));
  await page.screenshot(path.join(tmp, '..', 'kandi-screenshot-failure.png')).catch(() => {});
  process.exitCode = 1;
} finally {
  await page.close();
  await srv.stop();
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

// ---- the tables in the tutorials --------------------------------------------------

const DOCS = path.join(ROOT, 'docs', 'tutorials');
for (const file of fs.readdirSync(DOCS)) {
  let text = fs.readFileSync(path.join(DOCS, file), 'utf8');
  for (const { name, rows } of legends.filter((l) => l.rows.length)) {
    const at = text.indexOf(`](../images/${name}.png)\n`);
    if (at < 0) continue;
    const table = ['| # | Control | What it does |', '| --- | --- | --- |', ...rows.map(([n, label, desc]) => `| ${n} | **${label}** | ${desc} |`)].join('\n');
    text = text.slice(0, at) + text.slice(at).replace(/\n\n\|(.*\n)(\|.*\n)*/, () => `\n\n${table}\n`);
  }
  fs.writeFileSync(path.join(DOCS, file), text);
}
