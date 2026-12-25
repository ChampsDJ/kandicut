// Makes the labeled screenshots in docs/images/, and the tables under them in tutorials/.
//
//   npm run screenshots
//
// Builds a demo in throwaway folders (a made-up show with breaks between sets, a
// capture in progress from the fake streamlink, exported sets), drives the
// real app in headless Chrome, draws numbered labels on each tab and saves
// the pictures. Then it writes each picture's table into its tutorial.
//
// Needs ffmpeg and Chrome/Edge. The Episode Page shot reads your Website
// Folder (from your settings) but never writes to it. Your settings, folders
// and recordings are never touched. Temp paths are shown as the usual
// folders (D:\Recordings, D:\Finished Sets) in the pictures.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { startServer, makeClip, FFMPEG, FFPROBE, ROOT, tempDir, sleep } from '../test/helpers/harness.js';
import { findChrome, openBrowser } from '../test/helpers/browser.js';
import { builtInPresets } from '../server/presets.js';
import { momentIn } from '../public/js/lineup.js';
import { pathKey } from '../server/platform.js';
import { writeShowWav, makeShowVideo } from '../test/fixtures/demo-show.js';

if (!FFMPEG || !FFPROBE || !findChrome()) {
  console.error('Needs ffmpeg (with libx264), ffprobe and Chrome/Edge.');
  process.exit(1);
}

const OUT = path.join(ROOT, 'docs', 'images');
const FAKE = path.join(ROOT, 'test', 'fixtures', 'fake-streamlink.mjs');
const SITE = (() => {
  if (process.env.KANDI_SITE) return path.resolve(process.env.KANDI_SITE);
  try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'config.json'), 'utf8')).sitePath || ''; } catch { return ''; }
})();
const tmp = tempDir('screenshots');
const REC = path.join(tmp, 'rec');
const SETS = path.join(tmp, 'sets');
const SHOW = { length: 4500, start: 180, end: 4380, breaks: [870, 1590, 2260, 2960, 3680] };
const DJS = ['Spectral Redshift', 'Crux', 'Floorpocket', 'Yahir', 'Papabear', 'HXADCBL']; // MNL Vol 50's lineup, so the Episode Page knows them
const STREAMS = [{ stage: 'Main Stage', url: 'https://www.twitch.tv/neonpicnic', tool: 'streamlink' }, { stage: 'Forest Stage', url: 'https://www.youtube.com/live', tool: 'yt-dlp' }];
const FAKE_YT = path.join(ROOT, 'test', 'fixtures', 'fake-yt-dlp.mjs');
const SHOWN = { preset: 'Neon Picnic', streams: STREAMS, channelUrl: STREAMS[0].url, captureName: '{event}', setTemplate: '{artist} - {event}.mp4',
  watch: { on: true, list: [{ name: 'forestradio', url: 'https://www.twitch.tv/offline', tool: 'streamlink' }] } };
const LINEUP = `8:00 PM - 8:15 PM  ${DJS[0]}\n8:15 PM - 8:27 PM  ${DJS[1]}\n8:27 PM - 8:38 PM  ${DJS[2]}\n8:38 PM  ${DJS[3]}\n8:50 PM  ${DJS[4]}\n9:01 PM - 9:10 PM  ${DJS[5]}`;
const legends = [];

// ---- the demo -------------------------------------------------------------------

fs.mkdirSync(REC, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });
console.log('Making the demo show…');
writeShowWav(path.join(tmp, 'show.wav'), SHOW);
makeShowVideo(FFMPEG, path.join(tmp, 'show.wav'), path.join(REC, 'Neon Picnic Day 1.mp4'), { image: path.join(ROOT, 'assets', 'icon-256.png'), size: '1280x720' });
execFileSync(FFMPEG, ['-v', 'error', '-i', path.join(REC, 'Neon Picnic Day 1.mp4'), '-c', 'copy', '-f', 'mpegts', path.join(REC, 'Neon Picnic Day 1.ts')]);
makeClip(path.join(tmp, 'stream.ts'), { seconds: 120, format: 'mpegts', size: '640x360' }); // ~25 s to "stream"

const srv = await startServer({
  config: { ...SHOWN, outputDir: REC, setsDir: SETS, sitePath: SITE, streamlinkPath: FAKE, ytdlpPath: FAKE_YT, foldersConfirmed: false,
    presets: [{ name: 'Neon Picnic', settings: SHOWN }, ...builtInPresets()] },
  env: { FAKE_STREAM_TS: path.join(tmp, 'stream.ts'), KANDI_RECONNECT_SECONDS: '0', FAKE_MODE: 'slow', REAL_FFMPEG: FFMPEG, SLOW_MS: '20000' },
});
// When the demo show was "recorded". The browser gets a time zone of its own, so this computer's isn't in the pictures.
const ZONE = 'America/Los_Angeles';
fs.writeFileSync(path.join(srv.dataDir, 'recordings.json'), JSON.stringify({ [pathKey(path.join(REC, 'Neon Picnic Day 1'))]: { startedAt: momentIn('2026-06-20T19:57', ZONE), drops: [] } }));
const page = await openBrowser({ width: 1600, height: 2400, timezone: ZONE });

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
  const map = [...(SITE ? [[SITE, 'D:\\websites\\my-site']] : []), [SETS, 'D:\\Finished Sets'], [REC, 'D:\\Recordings'], [FAKE, 'streamlink'], [FAKE_YT, 'yt-dlp'], [path.join(ROOT, 'test', 'fixtures', 'slow-ffmpeg.mjs'), 'ffmpeg'], [FFMPEG, 'ffmpeg'], [path.join(REC, '..', 'My Phone Video.mkv'), 'D:\\Camera\\My Phone Video.mkv']];
  await page.evaluate(`(() => {
    const map = ${q(map)};
    const fix = (s) => map.reduce((acc, [a, b]) => acc.split(a).join(b), s);
    const undo = (window.__unpretty = []);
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

/**
 * Draw numbered labels: each callout outlines `sel` (or all matches with
 * all: true) and puts a numbered chip with `label` at `pos`.
 */
async function annotate(callouts, { compact = false } = {}) {
  const missing = await page.evaluate(`(() => {
    document.querySelector('#doc-ann')?.remove();
    const root = document.createElement('div');
    root.id = 'doc-ann';
    // An open <dialog> sits above everything, so draw inside it (fixed = viewport coordinates).
    const dialog = document.querySelector('dialog[open]');
    const fixed = Boolean(dialog);
    if (dialog) dialog.style.overflow = 'visible';
    root.style.cssText = 'position:' + (fixed ? 'fixed' : 'absolute') + ';left:0;top:0;z-index:9999;pointer-events:none';
    (dialog || document.body).append(root);
    const sx = fixed ? 0 : scrollX, sy = fixed ? 0 : scrollY;
    const missing = [];
    ${q(callouts)}.forEach((c, i) => {
      const els = [...document.querySelectorAll(c.sel)].filter((e) => e.getClientRects().length);
      if (!els.length) { missing.push(c.sel); return; }
      const rs = (c.all ? els : [els[0]]).map((e) => e.getBoundingClientRect());
      const pad = c.pad ?? 5;
      const l = Math.min(...rs.map((r) => r.left)) - pad + sx, t = Math.min(...rs.map((r) => r.top)) - pad + sy;
      const r = Math.max(...rs.map((r) => r.right)) + pad + sx, b = Math.max(...rs.map((r) => r.bottom)) + pad + sy;
      const box = document.createElement('div');
      box.style.cssText = 'position:absolute;border:2.5px solid #ffd23f;border-radius:9px;box-shadow:0 0 0 2px rgba(0,0,0,.55), inset 0 0 0 1px rgba(0,0,0,.4)';
      Object.assign(box.style, { left: l + 'px', top: t + 'px', width: r - l + 'px', height: b - t + 'px' });
      root.append(box);
      const chip = document.createElement('div');
      chip.innerHTML = '<b>' + (i + 1) + '</b><span></span>';
      chip.querySelector('span').textContent = ${compact} ? '' : c.label;
      chip.style.cssText = 'position:absolute;white-space:nowrap;background:#ffd23f;color:#14121f;font:700 15px/1 "Segoe UI",Inter,sans-serif;padding:4px 11px 4px 4px;border-radius:999px;box-shadow:0 2px 10px rgba(0,0,0,.7);display:flex;gap:7px;align-items:center';
      chip.querySelector('b').style.cssText = 'background:#14121f;color:#ffd23f;border-radius:999px;min-width:22px;height:22px;display:inline-flex;align-items:center;justify-content:center;font-size:14px';
      root.append(chip);
      const cw = chip.offsetWidth, ch = chip.offsetHeight;
      if (${compact}) {
        chip.style.padding = '3px';
        chip.querySelector('span').remove();
        chip.style.left = (l - 14) + 'px';
        chip.style.top = (t - 14) + 'px';
        return;
      }
      const pos = c.pos || 'top';
      let x = l, y = t - ch - 5;
      if (pos === 'bottom') { y = b + 5; }
      if (pos === 'left') { x = l - cw - 8; y = t + (b - t - ch) / 2; }
      if (pos === 'right') { x = r + 8; y = t + (b - t - ch) / 2; }
      if (pos === 'inside') { x = l + 8; y = t + 8; }
      if (pos === 'top-right') { x = r - cw; }
      if (pos === 'bottom-right') { x = r - cw; y = b + 5; }
      if (pos === 'inside-br') { x = r - cw - 8; y = b - ch - 8; }
      if (pos === 'inside-center') { x = l + (r - l - cw) / 2; y = t + (b - t - ch) / 2; }
      x = Math.max(6, Math.min(document.documentElement.clientWidth - cw - 6, x));
      chip.style.left = x + 'px';
      chip.style.top = Math.max(6, y) + 'px';
    });
    return missing;
  })()`);
  if (missing.length) throw new Error(`no element for: ${missing.join(', ')}`);
}

/** The page area around `selectors`, plus a margin. */
async function areaOf(selectors, margin = 24, widthOf = null) {
  return page.evaluate(`(() => {
    const rects = (sels) => sels.flatMap((s) => [...document.querySelectorAll(s)]).filter((e) => e.getClientRects().length).map((e) => e.getBoundingClientRect());
    const rs = rects(${q(selectors)});
    const ws = ${q(widthOf)} ? rects([${q(widthOf)}]) : rs;
    const l = Math.max(0, Math.min(...ws.map((r) => r.left)) - ${margin}), t = Math.max(0, Math.min(...rs.map((r) => r.top)) - ${margin} + scrollY);
    const r = Math.min(document.documentElement.clientWidth, Math.max(...ws.map((r) => r.right)) + ${margin}), b = Math.max(...rs.map((r) => r.bottom)) + ${margin} + scrollY;
    return { x: l, y: t, width: r - l, height: b - t };
  })()`);
}

async function shot(name, { area, callouts, title, compact = false, margin = 24, widthOf = null }) {
  await page.evaluate(`document.querySelector('#toasts').style.visibility = 'hidden'`);
  // Bring the area into the window: only what's on screen can be captured.
  await page.evaluate(`(() => {
    const els = ${q(area)}.flatMap((s) => [...document.querySelectorAll('#page ' + s)]).filter((e) => e.getClientRects().length);
    const pg = document.querySelector('#page');
    if (els.length) pg.scrollTop += Math.min(...els.map((e) => e.getBoundingClientRect().top)) - pg.getBoundingClientRect().top - ${margin} - 10;
  })()`);
  await sleep(200);
  // The page may update in between and bring the real paths back: then once more.
  // They hold this computer's user name, so a picture with them is never kept.
  let clip;
  for (let i = 0; ; i++) {
    await prettify();
    await annotate(callouts, { compact });
    clip = await areaOf(area, margin, widthOf);
    await page.screenshot(path.join(OUT, `${name}.png`), clip);
    const shown = await page.evaluate(`document.body.innerText + [...document.querySelectorAll('input, textarea')].map((e) => e.value).join(' ')`);
    if (![tmp, ROOT, os.homedir(), ...(SITE ? [SITE] : [])].some((p) => shown.toLowerCase().includes(p.toLowerCase()))) break;
    if (i > 8) { fs.rmSync(path.join(OUT, `${name}.png`)); throw new Error(`${name}: this computer's own paths keep showing`); }
    await unprettify();
    await sleep(120);
  }
  await page.evaluate(`document.querySelector('#doc-ann')?.remove()`);
  await unprettify();
  await page.evaluate(`document.querySelector('#toasts').style.visibility = ''`);
  legends.push({ name, title, rows: callouts.map((c, i) => [i + 1, c.label, c.desc]) });
  console.log(`  docs/images/${name}.png (${Math.round(clip.width)}×${Math.round(clip.height)})`);
}

async function tab(view) {
  await page.click(`nav [data-view="${view}"]`);
  await page.waitFor(`!document.querySelector('#view-${view}').hidden`);
  await page.evaluate(`document.querySelector('#page').scrollTop = 0`);
  await sleep(400);
}

async function closeJobs() {
  await page.evaluate(`document.querySelector('#jobs').classList.remove('open')`);
  await sleep(300);
}

// ---- the shots ------------------------------------------------------------------

console.log('Taking screenshots…');
try {
  await page.goto(`${srv.url}/?demo=1#settings`);
  await page.waitFor(`document.querySelector('#dlg').open`, { what: 'the first question' });
  await sleep(800);
  await shot('first-start', {
    title: 'The first start',
    area: ['#dlg'],
    callouts: [
      { sel: '#fs-out', label: 'Recordings Folder', pos: 'top-right', desc: 'Where whole streams are saved. Pick a drive with room: a few GB per hour.' },
      { sel: '#fs-sets', label: 'Exports Folder', pos: 'top-right', desc: 'Where the sets you cut go.' },
      { sel: '#dlg-ok', label: 'Save Folders', pos: 'left', desc: 'And you\'re in.' },
    ],
  });
  await unprettify();
  await page.click('#dlg-ok');
  await srv.waitFor(async () => (await srv.state()).config.foldersConfirmed, { what: 'the folders to be saved' });
  await page.waitFor(`!document.querySelector('#dlg').open`);
  await checkDemoSettings();
  await sleep(600);

  // The colors, on their own.
  await shot('colors', { title: 'Colors & Layout', area: ['.panel:has(#themes)'], callouts: [], margin: 12 });

  // Settings → Presets and Folders.
  await shot('settings-folders', {
    title: 'Settings → Presets and Folders',
    area: ['header', '#presets-panel', '#folders-panel'],
    callouts: [
      { sel: '[name="outputDir"]', label: 'Recordings Folder', desc: 'Where captures (`.ts` and `.mp4`) are saved. Files and Cut Sets read from here.' },
      { sel: '[name="setsDir"]', label: 'Exports Folder', desc: 'Where exported sets go, exactly. In a folder that MEGA or Dropbox syncs, they upload on their own.' },
      { sel: '.preset-pick', label: 'Preset in Use', pos: 'left', desc: 'Which show you work on. Switches all its settings at once.' },
      { sel: '#preset-list', label: 'Presets', pos: 'inside-center', pad: 3, desc: 'Every show you have settings for. **Use** switches to it, ✕ deletes it. *Any Show* is the default and always stays.' },
      { sel: '#preset-add', label: 'New Preset', pos: 'right', desc: 'Asks for a name, a stream and folders, and starts a new one.' },
      { sel: '[data-browse="outputDir"]', label: 'Browse…', pos: 'top-right', desc: 'Pick a folder instead of typing it.' },
    ],
  });
  await page.click('#settings-form button[type="submit"]');
  await checkDemoSettings();

  // Capture, recording.
  await tab('capture');
  await page.type('[name="event"]', 'Neon Picnic Day 2');
  await checkDemoSettings();
  await page.click('#capture-start');
  await page.waitFor(`document.querySelector('.cap-state').textContent.includes('Recording') && document.querySelectorAll('.capture').length === 2`, { what: 'recording' });
  await sleep(4500);
  await shot('capture', {
    title: 'Capture',
    area: ['header', '#view-capture'],
    callouts: [
      { sel: '[name="event"]', label: 'Event Name', desc: 'What you record. The files are named after it.' },
      { sel: '.space[data-tool="streamlink"] .streams', label: 'Channels', pos: 'inside-center', pad: 2, desc: 'The link of each live stream on Twitch, Kick and other sites. With more than one link, each has a stage name.' },
      { sel: '[name="streamQuality"]', label: 'Quality', pos: 'left', desc: 'The best there is, or the best up to a size. Each space has its own.' },
      { sel: '#stream-add', label: 'Add a Stream', pos: 'right', desc: 'Record another one at the same time.' },
      { sel: '.space[data-tool="yt-dlp"] .streams', label: 'YouTube', pos: 'inside-center', pad: 2, desc: 'YouTube live streams to record, and finished videos to download.' },
      { sel: '#video-add', label: 'Add a YouTube Link', pos: 'right', desc: 'One more: a live stream, a channel or a finished video.' },
      { sel: '[name="retrySeconds"]', label: 'Retry Every', desc: "How often to check whether the channel is live yet." },
      { sel: '.saves', label: 'Saves To', desc: 'The Recordings Folder, and every file that goes in it. The names change as you type.' },
      { sel: '#capture-space', label: 'Room Left', pos: 'left', desc: 'Free space on that disk, and about how many hours still fit. Turns amber when it gets tight.' },
      { sel: '#schedule', label: 'Schedule', pos: 'right', desc: 'Start and stop at set times, also overnight and in another time zone.' },
      { sel: '#capture-form label.check', label: 'Auto-Convert', pos: 'bottom-right', desc: 'Converts the `.ts` to `.mp4` as soon as the capture ends.' },
      { sel: '#ways', label: 'Capture or Open Video', pos: 'inside-center', desc: 'Record a stream, or [open a video](open-video.md) from your computer.' },
      { sel: '#capture-start', label: 'Start', pos: 'bottom', desc: 'Starts waiting for the streams, then records.' },
      { sel: '#capture-stop', label: 'Stop All', pos: 'bottom', desc: 'Stops early. What was recorded is kept and converted.' },
      { sel: '#capture-badge', label: 'Recording', pos: 'left', desc: 'Shows on every tab while a capture is running.' },
      { sel: '.capture:first-child .cap-now', label: 'Status', desc: 'Waiting for the stream, recording (with the file size), reconnecting after a drop, or idle.' },
      { sel: '.capture:first-child .cap-big', label: 'Time Recorded', pos: 'top-right', desc: 'How long it has been recording.' },
      { sel: '.capture:last-child [data-stop]', label: 'Stop One', pos: 'top-right', desc: 'Stops only this stream.' },
      { sel: '#watch', label: 'Watch List', pos: 'inside-center', pad: 2, desc: 'Channels that are recorded by themselves whenever they go live.' },
      { sel: '.capture:last-child summary', label: 'Log', pos: 'inside-center', pad: 2, desc: 'Exactly what streamlink or yt-dlp is doing, starting with the command it was given.' },
    ],
  });
  await page.click('#capture-stop');
  await page.waitFor(`document.querySelector('#dlg').open`, { what: 'the stop dialog' });
  await page.click('#dlg-ok');
  await srv.waitFor(async () => (await srv.state()).captures.every((c) => c.status === 'idle'), { what: 'the captures to stop' });
  await srv.waitFor(async () => (await srv.state()).jobs.every((j) => !['queued', 'running'].includes(j.status)), { what: 'the convert' });

  // Open Video. Only looked at, not opened.
  await page.click('[data-way="open"]');
  const own = path.join(REC, '..', 'My Phone Video.mkv');
  makeClip(own, { seconds: 95, size: '1920x1080', pix: 'yuv420p' });
  await page.type('#video-path', own);
  await page.evaluate('document.activeElement.blur()');
  await page.waitFor(`!document.querySelector('#video-open').disabled`, { what: 'the video to be read' });
  await shot('open-video', {
    title: 'Open Video',
    area: ['.capture-panel'],
    callouts: [
      { sel: '#video-path', label: 'Video', pos: 'top-right', desc: 'The file you want to cut. You can paste its path too.' },
      { sel: '#video-browse', label: 'Browse…', pos: 'bottom-right', desc: 'Pick it in a window.' },
      { sel: '#video-event input', label: 'Event Name', pos: 'top-right', desc: "Filled in from the file. It's in the sets' file names." },
      { sel: '#video-how', label: 'What Happens', pos: 'bottom-right', desc: 'Whether it opens right away, or a copy is made first.' },
      { sel: '#video-open', label: 'Open in Cut Sets', pos: 'right', desc: 'Goes on to Cut Sets as soon as the video is ready.' },
    ],
  });
  await page.evaluate(`document.querySelector('#video-form').reset()`);
  await page.click('[data-way="capture"]');

  // Cut Sets: open Vol 51, with its sets saved.
  const cuts = [SHOW.start, ...SHOW.breaks.map((t) => t + 25), SHOW.end];
  await srv.api('PUT', '/api/project', { source: 'Neon Picnic Day 1.mp4', event: 'Neon Picnic Day 1', segments: DJS.map((name, i) => ({ name, start: cuts[i], end: cuts[i + 1] })) });
  await tab('files');
  await page.click('[data-open="Neon Picnic Day 1.mp4"]');
  await page.waitFor(`document.querySelector('#video').readyState >= 1`, { what: 'the video' });
  await page.waitFor(`document.querySelector('#loud-status').textContent.includes('louder')`, { timeout: 60000, what: 'the audio analysis' });
  await page.waitFor(`document.querySelectorAll('#sets .set').length === ${DJS.length}`, { what: 'the sets' });
  await page.evaluate(`(async () => { const v = document.querySelector('#video'); v.currentTime = 2050; await new Promise((r) => v.addEventListener('seeked', r, { once: true })); })()`);
  await page.click('#sets .set:nth-child(3) .num');
  await closeJobs();
  await sleep(800);

  // The README's picture, as you'd see it.
  await page.viewport(1600, 1000);
  await page.evaluate(`document.activeElement.blur(); document.querySelector('#page').scrollTop = 0; document.querySelector('#sets').scrollTop = 0`);
  await sleep(500);
  // With the bar the app has at the top, which a browser doesn't show.
  await page.evaluate(`document.documentElement.classList.add('app'); document.querySelector('#titlebar').hidden = document.querySelector('#win-buttons').hidden = false;
    document.querySelector('#menus').innerHTML = ['File', 'Edit', 'Help'].map((m) => '<div><button type="button">' + m + '</button></div>').join(''); dispatchEvent(new Event('resize'));`);
  await sleep(400);
  await shot('overview', { title: 'Cut Sets in KandiCUT', area: ['body'], callouts: [], margin: 0 });
  await page.evaluate(`document.documentElement.classList.remove('app'); document.querySelector('#titlebar').hidden = document.querySelector('#win-buttons').hidden = true; document.querySelector('#menus').innerHTML = '';`);
  await page.viewport(1600, 2400);
  await sleep(300);

  await shot('cut-player', {
    title: 'Cut Sets: the player and timelines',
    area: ['.player-col'],
    widthOf: '.player-col',
    callouts: [
      { sel: '#cut-source', label: 'Source Video', desc: 'Which recording to cut.' },
      { sel: '#cut-close', label: 'Close Video', desc: 'Puts the video away. Its sets are saved, and nothing is deleted.' },
      { sel: '#cut-event', label: 'Event Name', desc: "Filled in from the recording. It's in the sets' file names." },
      { sel: '.transport .seek-group', all: true, label: 'Jump', pos: 'top', desc: 'Back or forward 1 minute, 10 seconds or 1 second.' },
      { sel: '#play', label: 'Play', pos: 'top', desc: 'Play / pause (Space).' },
      { sel: '.time-box', label: 'Time', pos: 'bottom', desc: 'Where you are. Type a time like `1:23:45` and press Enter to jump there.' },
      { sel: '#rate', label: 'Speed', pos: 'top', desc: '1× to 8×.' },
      { sel: '.volume', label: 'Volume', pos: 'top-right', desc: 'Preview volume (doesn\'t change the export).' },
      { sel: '#tl-overview', label: 'Whole Show', pos: 'top-right', pad: 3, desc: 'The full recording: each set is a bead on the string, and the small beads below show how loud it is. Click to jump.' },
      { sel: '#zoom', label: 'Zoom', pos: 'right', desc: 'How much the timeline below shows: 2, 10 or 30 minutes.' },
      { sel: '#clip', label: 'Make a Clip', pos: 'top-right', desc: 'A short clip of this moment, also upright for phones (C).' },
      { sel: '#tl-detail', label: 'Zoomed Timeline', pos: 'inside-br', pad: 3, desc: "Close up around the playhead. Drag a set's edge to move a cut." },
    ],
  });

  // The sets column, wide (one-column layout) so the labels have room.
  await page.viewport(1100, 2400);
  await page.evaluate(`document.querySelector('#sets .set:nth-child(2)').scrollIntoView({ block: 'nearest' })`);
  await shot('cut-set', {
    title: 'Cut Sets: one set',
    area: ['.sets-col .panel-head', '#sets .set:nth-child(2)'],
    compact: true,
    margin: 30,
    callouts: [
      { sel: '#set-add', label: 'New Set Here', desc: 'New set at the playhead (N). The set before it ends there.' },
      { sel: '#lineup', label: 'Paste Set Times', desc: 'Makes all the sets from a lineup with times.' },
      { sel: '.history', label: 'Undo and Redo', desc: 'Takes back your last change to the sets, and the ones before it (Ctrl+Z, Ctrl+Y).' },
      { sel: '#sets .set:nth-child(2) input.name', label: 'Artist', desc: 'Type the name. The file name fills itself in.' },
      { sel: '#sets .set:nth-child(2) .include', label: 'Export', desc: 'Untick to leave this set out of the export.' },
      { sel: '#sets .set:nth-child(2) [data-act="merge"]', label: 'Merge Up', desc: 'Removes this cut: the set joins the one above.' },
      { sel: '#sets .set:nth-child(2) [data-act="del"]', label: 'Delete Set', desc: 'Removes the set (not any file).' },
      { sel: '#sets .set:nth-child(2) [data-f="start"]', label: 'Start', desc: 'When the set starts. Type a time to change it.' },
      { sel: '#sets .set:nth-child(2) [data-act="set-start"]', label: 'Use Playhead', desc: 'Moves the start to where you are (I). The End row has the same, with O.' },
      { sel: '#sets .set:nth-child(2) [data-act="go-start"]', label: 'Go', desc: 'Jumps to the start to listen. (End\'s Go jumps to 10 s before the end.)' },
      { sel: '#sets .set:nth-child(2) [data-f="end"]', label: 'End', desc: 'When the set ends. Back-to-back sets share this time.' },
      { sel: '#sets .set:nth-child(2) input.fn', label: 'File Name', desc: 'Automatic from the artist and event. Edit it if you like (↺ Auto puts it back).' },
    ],
  });

  await shot('cut-export', {
    title: 'Cut Sets: exporting',
    area: ['.export'],
    margin: 50,
    callouts: [
      { sel: '#format-change', label: 'Change Format', pos: 'top-right', desc: 'What the sets are exported as. *Original* keeps the quality of the stream.' },
      { sel: '#extras-change', label: 'Extras', pos: 'left', desc: 'A cover, the same loudness, fades, or one file with chapters.' },
      { sel: '.export-to:not(.format-now)', label: 'Saved To', pos: 'inside-center', desc: 'The Exports Folder. **Change Exports Folder** picks another one.' },
      { sel: '#export', label: 'Export All Sets', pos: 'bottom', desc: 'Shows a summary, then runs one ffmpeg job per set.' },
      { sel: '#copy-tracklist', label: 'Copy Tracklist', pos: 'top', desc: 'When each set starts, for the description of a video.' },
      { sel: '#copy-cmds', label: 'Copy Commands', pos: 'bottom', desc: 'The ffmpeg commands, to run by hand (in Command Prompt on Windows).' },
    ],
  });
  await page.viewport(1600, 2400);

  await page.click('#format-change');
  await page.waitFor(`document.querySelector('#dlg').open`);
  await page.evaluate(`document.querySelector('.format input[value="h264"]').click()`);
  await shot('format', {
    title: 'Export Format',
    area: ['#dlg'],
    compact: true,
    callouts: [
      { sel: '.formats fieldset:first-child', label: 'Video', desc: '*Original* copies the stream as it is. The others make a new video, for older or newer devices.' },
      { sel: '.formats fieldset:nth-child(2)', label: 'For a Video Editor', desc: 'Very large files that edit smoothly.' },
      { sel: '.formats fieldset:nth-child(3)', label: 'Only the Sound', desc: 'For a phone, a podcast or a music program.' },
      { sel: '[data-size="h264"]', label: 'Size and Time', desc: 'About how large your sets get together, and how long it takes.' },
      { sel: '[data-for="height"]', label: 'Size', desc: 'Smaller, if you like. Never larger than the recording.' },
      { sel: '[data-for="fps"]', label: 'Frames per Second', desc: 'Fewer make smaller files.' },
      { sel: '[data-for="quality"]', label: 'Quality', desc: 'Good is fine for nearly everything. *Fit a File Size…* aims at a number of MB per set.' },
      ...(await page.evaluate(`!document.querySelector('[data-for="gpu"]').hidden`) ? [{ sel: '[data-for="gpu"]', label: 'Graphics Card', desc: 'Much faster. Only there when yours can do the format.' }] : []),
      { sel: '#dlg-ok', label: 'Use This Format', desc: 'Saves it with the preset. The file names get the right ending.' },
    ],
  });
  await page.click('#dlg-cancel');
  await sleep(300);

  await page.click('#extras-change');
  await page.waitFor(`document.querySelector('#dlg').open`);
  await page.evaluate('document.activeElement.blur()');
  await shot('extras', {
    title: 'Extras',
    area: ['#dlg'],
    compact: true,
    callouts: [
      { sel: '.extra:has([name="oneFile"])', label: 'One File With Chapters', desc: 'The whole show in one file, instead of a file per set. Players jump from set to set.' },
      { sel: '.extra:has([name="level"])', label: 'Same Loudness', desc: 'Every set equally loud, at the level YouTube and Spotify use.' },
      { sel: '.extra-fades', label: 'Fades', desc: 'At the start and end of each file.' },
      { sel: '.extra:has([name="details"])', label: 'Artist and Event', desc: "Saved inside the file, so they're there even if it's renamed." },
      { sel: '.extra-cover', label: 'Cover Picture', desc: 'For .mp4, .m4a, .mp3 and .flac files.' },
      { sel: '#dlg-ok', label: 'Use These', desc: 'Saves them with the preset.' },
    ],
  });
  await page.click('#dlg-cancel');
  await sleep(300);

  await page.click('#clip');
  await page.waitFor(`document.querySelector('#dlg').open`);
  await page.click('label:has([name="shape"][value="upright"])');
  await page.click('#clip-whole');
  await page.evaluate('document.activeElement.blur()');
  await sleep(500);
  await shot('clip', {
    title: 'Make a Clip',
    area: ['#dlg'],
    compact: true,
    callouts: [
      { sel: '#clip-canvas', label: 'The Picture', desc: 'What the clip shows, in its shape.' },
      { sel: '#clip-play', label: 'Play the Clip', desc: 'From its start to its end.' },
      { sel: '.clip-start', label: 'Start', desc: 'Where you were in the video. Move it, or type a time.' },
      { sel: '.clip-length', label: 'Length', desc: '15, 30, 60 or 90 seconds, or up to 10 minutes.' },
      { sel: '.segments:has([name="shape"])', label: 'Shape', desc: '*Upright* is for TikTok, Reels and Shorts.' },
      { sel: '#clip-part', label: 'Part of the Picture', desc: 'Which side to keep, or all of it on a blurred background.' },
      { sel: '#clip-name', label: 'File Name', desc: 'From the artist and the event, with a number.' },
      { sel: '#dlg-ok', label: 'Make the Clip', desc: 'It goes in the Exports Folder. Jobs shows how far it is.' },
    ],
  });
  await page.click('#dlg-cancel');
  await sleep(300);

  await page.click('#lineup');
  await page.waitFor(`document.querySelector('#dlg').open`);
  await page.evaluate(`{ const el = document.querySelector('#st-text'); el.value = ${q(LINEUP)}; el.dispatchEvent(new Event('input', { bubbles: true })); el.blur(); }`);
  await shot('lineup', {
    title: 'Paste Set Times',
    area: ['#dlg'],
    compact: true,
    callouts: [
      { sel: '#st-text', label: 'The Lineup', desc: 'Paste it as you found it. A line needs a time and a name.' },
      { sel: '#st-start', label: 'The Recording Started', desc: 'The app remembers this for everything it records. For other videos it guesses.' },
      { sel: '#st-zone', label: 'The Times Are In', desc: 'The time zone of the show.' },
      { sel: '#st-found', label: 'The Sets', desc: 'Where each one is in the recording, before anything changes.' },
      { sel: '#dlg-ok', label: 'Make the Sets', desc: 'Replaces the sets you have now, if there are any.' },
    ],
  });
  await page.click('#dlg-cancel');
  await sleep(300);

  // Export (with the confirm dialog), then Files.
  await page.click('#export');
  await page.waitFor(`document.querySelector('#dlg').open`);
  await shot('export-dialog', {
    title: 'Export All Sets: the check before it starts',
    area: ['#dlg'],
    callouts: [
      { sel: '#dlg-body table', label: 'The Sets', pos: 'top-right', desc: 'Every set that will be exported, with its file name and length.' },
      { sel: '#dlg-body p.hint', label: 'Where', pos: 'bottom', desc: 'The format, and the folder they go in.' },
      { sel: '#dlg-ok', label: 'Export', pos: 'left', desc: 'Starts the jobs. (Says Export and Replace if some already exist.)' },
    ],
  });
  await unprettify();
  await checkDemoSettings();
  await page.click('#dlg-ok');
  await srv.waitFor(async () => {
    const jobs = (await srv.state()).jobs.filter((j) => j.type === 'cut');
    return jobs.length === DJS.length && jobs.every((j) => j.status === 'done');
  }, { timeout: 120000, what: 'the export' });

  await tab('files');
  await page.waitFor(`document.querySelectorAll('#sets-body [data-delete]').length === ${DJS.length}`, { what: 'the exported sets' });
  await closeJobs();
  for (const i of [2, 3]) await page.click(`#sets-body tr:nth-child(${i}) [data-pick]`);
  await shot('files', {
    title: 'Files',
    area: ['#view-files'],
    callouts: [
      { sel: '#files-dir', label: 'Recordings Folder', desc: 'Everything in it, newest first.' },
      { sel: '#files-refresh', label: 'Refresh', pos: 'left', desc: 'Read the folder again.' },
      { sel: '[data-open-folder="recordings"]', label: 'Open Folder', pos: 'top-right', desc: "Opens it in your computer's file manager." },
      { sel: '#files-body [data-remux]', label: 'Convert', pos: 'left', desc: '`.ts` → `.mp4`, without re-encoding. (Convert Again if there\'s already an `.mp4`.)' },
      { sel: '#files-body [data-open]', label: 'Open in Cutter', pos: 'left', desc: 'Opens the recording in Cut Sets.' },
      { sel: '#sets-panel [data-pick-all]', label: 'Select', pos: 'bottom', desc: 'Tick files to delete several at once. The box on top ticks them all.' },
      { sel: '[data-delete-selected="sets"]', label: 'Delete Selected', pos: 'top', desc: 'Deletes the ticked files, after one question that names them all.' },
      { sel: '#files-body [data-delete]', label: 'Delete', pos: 'top-right', desc: 'Deletes the file for good, after you confirm.' },
      { sel: '#sets-dir', label: 'Exports Folder', desc: 'The sets in it, newest first.' },
      { sel: '#sets-body tr:first-child', label: 'An Exported Set', pos: 'top-right', desc: 'With its size, date and Delete button.' },
    ],
  });

  // The Jobs drawer, with a slow export running.
  await srv.api('POST', '/api/jobs/clear', {});
  await srv.api('PUT', '/api/config', { ffmpegPath: path.join(ROOT, 'test', 'fixtures', 'slow-ffmpeg.mjs') });
  const slow = await srv.api('POST', '/api/export', {
    source: 'Neon Picnic Day 1.mp4', overwrite: true,
    segments: [{ name: 'Whole Show', start: 0, end: SHOW.length, filename: 'Whole Show.mp4' }],
  });
  await page.evaluate(`document.querySelector('#jobs').classList.add('open')`);
  await page.waitFor(`document.querySelector('#jobs-list .bar i') && parseFloat(document.querySelector('#jobs-list .bar i').style.width) > 3`, { timeout: 60000, what: 'progress' });
  await sleep(700); // the drawer finishes opening
  await shot('jobs', {
    title: 'The Jobs bar',
    area: ['#jobs'],
    callouts: [
      { sel: '#jobs-summary', label: 'Jobs', pos: 'inside-center', pad: 2, desc: 'What is running and how far it is. Click to open or close.' },
      { sel: '#jobs-list .job:first-child .job-status', label: 'Status', pos: 'top', desc: 'Queued, running, done, failed or canceled.' },
      { sel: '#jobs-list .job:first-child .bar', label: 'Progress', pos: 'inside-center', pad: 2, desc: 'With the time left.' },
      { sel: '#jobs-list [data-cancel]', label: 'Cancel', pos: 'left', desc: 'Stops the job. Nothing half-written is left behind.' },
      { sel: '#jobs-list .job:first-child summary', label: 'Command & Log', pos: 'inside-br', pad: 2, desc: "The exact command and its output." },
      { sel: '#jobs-clear', label: 'Clear Finished', pos: 'left', desc: 'Tidies the list.' },
    ],
  });
  await srv.api('POST', `/api/jobs/${slow.json[0].id}/cancel`, {});
  await closeJobs();

  // Episode Page (reads the Website Folder; never writes to it).
  if (SITE && fs.existsSync(path.join(SITE, 'src', 'episodes'))) {
    // The MNL preset, on the same demo: that show's file names have a number.
    for (const x of ['ts', 'mp4']) fs.renameSync(path.join(REC, `Neon Picnic Day 1.${x}`), path.join(REC, `EDCMNL-51.${x}`));
    const { json: { project } } = await srv.api('GET', '/api/project?source=Neon%20Picnic%20Day%201.mp4');
    await srv.api('PUT', '/api/project', { ...project, source: 'EDCMNL-51.mp4', event: '51' });
    await srv.api('POST', '/api/preset', { action: 'use', name: 'MNL' });
    await srv.api('PUT', '/api/config', { sitePath: SITE });
    await page.goto(`${srv.url}/?mnl=1#files`);
    await page.waitFor(`document.querySelector('[data-open="EDCMNL-51.mp4"]')`, { what: 'the MNL recording' });
    await page.click('[data-open="EDCMNL-51.mp4"]');
    await page.waitFor(`document.querySelectorAll('#sets .set').length === ${DJS.length}`, { what: 'the sets' });
    await tab('episode');
    await page.waitFor(`document.querySelector('#ep-site-status').textContent.includes('Website found')`, { what: 'the website check' });
    await page.click('#ep-from-sets');
    await sleep(300);
    if (await page.evaluate(`document.querySelector('#dlg').open`)) await page.click('#dlg-ok');
    await page.waitFor(`document.querySelectorAll('#ep-djs .ep-dj').length === ${DJS.length}`, { what: 'the DJs' });
    const cover = path.join(SITE, 'src', 'img', 'episodes', 'vol-50.jpg');
    if (fs.existsSync(cover)) {
      await page.evaluate(`(() => { const el = document.querySelector('#ep-cover'); el.value = ${q(cover)}; el.dispatchEvent(new Event('change', { bubbles: true })); })()`);
      await page.waitFor(`document.querySelector('#ep-cover-img').complete && document.querySelector('#ep-cover-img').naturalWidth > 0`, { what: 'the cover' });
    }
    await closeJobs();
    await page.type('#ep-djs .ep-dj:first-child [data-f="vod"]', 'https://mega.nz/file/…');
    await page.evaluate(`document.activeElement.blur()`);
    await sleep(600);
    await shot('episode', {
      title: 'Episode Page',
      area: ['#view-episode'],
      callouts: [
        { sel: '#ep-site-status', label: 'Website Folder', desc: 'The site was found, its newest Vol, and how many DJs it knows.' },
        { sel: '#ep-vol', label: 'Vol #', desc: "Starts on the next Vol the site doesn't have." },
        { sel: '#ep-date', label: 'Air Date', desc: 'When the show aired.' },
        { sel: '#ep-next', label: 'Next Show', pos: 'top-right', desc: 'For the "next show" line, if it\'s set.' },
        { sel: '#ep-edition', label: 'Edition', pos: 'top-right', desc: 'From the flyer, like "Holiday Special". Optional.' },
        { sel: '.cover-row', label: 'Cover', desc: 'The main lineup flyer. Copied to the site as `vol-NN.jpg`.' },
        { sel: '#ep-excerpt', label: 'Excerpt', pos: 'bottom', desc: 'Written for you until you edit it (↺ Automatic puts it back).' },
        { sel: '#ep-intro', label: 'Intro', pos: 'bottom', desc: 'The same.' },
        { sel: '#ep-from-sets', label: 'Load From Cut Sets', pos: 'top', desc: 'The DJ names, in set order, from Cut Sets.' },
        { sel: '#ep-add-dj', label: 'Add DJ', pos: 'top-right', desc: 'Add one by hand.' },
        { sel: '#ep-djs .ep-dj:first-child .found', label: 'Profile Link', pos: 'bottom', desc: 'Filled in from the newest past episode the DJ played. Then it has a green ✓; point at it to see which one.' },
        { sel: '#ep-djs .ep-dj:first-child [data-f="vod"]', label: 'MEGA Link', pos: 'bottom-right', desc: "Paste the set's MEGA link." },
        { sel: '#ep-djs .ep-dj:first-child .add-link', label: 'More Links', pos: 'bottom', desc: 'SoundCloud, Mixcloud or YouTube.' },
        { sel: '#ep-djs .ep-dj:first-child .ep-dj-head .ic', all: true, label: 'Group · Move · Remove', pos: 'top-right', desc: '**Group** lists a group\'s artists; ↑ ↓ reorder; ✕ removes.' },
        { sel: '#ep-preview', label: 'Preview Files', pos: 'left', desc: 'Every file it will write or change, before it does.' },
        { sel: '#ep-write', label: 'Write Files', pos: 'top', desc: 'Writes the page and cover, links the previous episode, updates the README.' },
        { sel: '#ep-build', label: 'Build & Check Links', pos: 'top', desc: 'Runs the site build and its link checker.' },
        { sel: '#ep-publish', label: 'Publish', pos: 'top', desc: 'Commits only those files and pushes, after you confirm.' },
      ],
    });
  } else {
    console.log('  (skipped episode.png: no Website Folder in your settings)');
  }

  if (page.errors.length) console.log('Page errors:', page.errors);
} catch (err) {
  console.error(err.message);
  console.error('cover:', await page.evaluate(`(async () => { const i = document.querySelector('#ep-cover-img'); const r = i?.src ? await fetch(i.src) : null; return [document.querySelector('#ep-cover').value, i?.src, i?.hidden, r?.status, r ? (await r.text()).slice(0, 120) : ''].join(' | '); })()`).catch((e) => e.message));
  console.error('state:', await page.evaluate(`[document.querySelector('.cap-state')?.textContent, document.querySelector('.capture .log')?.textContent.slice(-600), document.querySelector('#toasts')?.innerText].join('\\n---\\n')`).catch(() => ''));
  await page.screenshot(path.join(tmp, '..', 'kandi-screenshot-failure.png')).catch(() => {});
  process.exitCode = 1;
} finally {
  await page.close();
  await srv.stop();
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

// ---- the tables in the tutorials --------------------------------------------------

const DOCS = path.join(ROOT, 'tutorials');
for (const file of fs.readdirSync(DOCS)) {
  let text = fs.readFileSync(path.join(DOCS, file), 'utf8');
  for (const { name, rows } of legends.filter((l) => l.rows.length)) {
    const at = text.indexOf(`](../docs/images/${name}.png)\n`);
    if (at < 0) continue;
    const table = ['| # | Control | What it does |', '| --- | --- | --- |', ...rows.map(([n, label, desc]) => `| ${n} | **${label}** | ${desc} |`)].join('\n');
    text = text.slice(0, at) + text.slice(at).replace(/\n\n\|(.*\n)(\|.*\n)*/, () => `\n\n${table}\n`);
  }
  fs.writeFileSync(path.join(DOCS, file), text);
}
