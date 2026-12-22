// Makes the labeled screenshots in docs/images/ for the README.
//
//   npm run screenshots
//
// Builds a demo in throwaway folders (a made-up Vol 51 show with dings, a
// capture in progress from the fake streamlink, exported sets), drives the
// real app in headless Chrome, draws numbered labels on each tab and saves
// the pictures. Prints each picture's legend as a Markdown table.
//
// Needs ffmpeg and Chrome/Edge. The Episode Page shot reads your Website
// Folder (from your settings) but never writes to it. Your settings, folders
// and recordings are never touched. Temp paths are shown as the usual
// folders (C:\streamlink-output, F:\MNLVODs) in the pictures.

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { startServer, makeClip, FFMPEG, FFPROBE, ROOT, tempDir, sleep } from '../test/helpers/harness.js';
import { findChrome, openBrowser } from '../test/helpers/browser.js';
import { writeShowWav, makeShowVideo } from '../test/fixtures/demo-show.js';

if (!FFMPEG || !FFPROBE || !findChrome()) {
  console.error('Needs ffmpeg (with libx264), ffprobe and Chrome/Edge.');
  process.exit(1);
}

const OUT = path.join(ROOT, 'docs', 'images');
const FAKE = path.join(ROOT, 'test', 'fixtures', 'fake-streamlink.mjs');
const SITE = (() => {
  try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'config.json'), 'utf8')).sitePath || ''; } catch { return ''; }
})();
const tmp = tempDir('screenshots');
const REC = path.join(tmp, 'rec');
const MEGA = path.join(tmp, 'mega');
const SHOW = { length: 900, start: 120, end: 840, dings: [230, 350, 470, 590, 710], quietDings: [300, 640], beeps: [520] };
const DJS = ['Spectral Redshift', 'Crux', 'Floorpocket', 'Yahir', 'Papabear', 'HXADCBL']; // Vol 50's lineup, as on the site
const legends = [];

// ---- the demo -------------------------------------------------------------------

fs.mkdirSync(REC, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });
console.log('Making the demo show…');
writeShowWav(path.join(tmp, 'show.wav'), SHOW);
makeShowVideo(FFMPEG, path.join(tmp, 'show.wav'), path.join(REC, 'EDCMNL-51.mp4'), { image: path.join(ROOT, 'assets', 'icon-256.png'), size: '1280x720' });
execFileSync(FFMPEG, ['-v', 'error', '-i', path.join(REC, 'EDCMNL-51.mp4'), '-c', 'copy', '-f', 'mpegts', path.join(REC, 'EDCMNL-51.ts')]);
makeClip(path.join(tmp, 'stream.ts'), { seconds: 120, format: 'mpegts', size: '640x360' }); // ~25 s to "stream"

const srv = await startServer({
  config: { outputDir: REC, setsDir: MEGA, sitePath: SITE, streamlinkPath: FAKE, foldersConfirmed: false },
  env: { FAKE_STREAM_TS: path.join(tmp, 'stream.ts'), FAKE_MODE: 'slow' },
});
const page = await openBrowser({ width: 1600, height: 2400 });

/** Stop at once if the demo's settings ever point anywhere but the throwaway folders. */
async function checkDemoSettings() {
  const { config } = await srv.state();
  const ok = config.outputDir === REC && config.setsDir === MEGA && config.streamlinkPath === FAKE;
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
  const map = [[MEGA, 'F:\\MNLVODs'], [REC, 'C:\\streamlink-output'], [FAKE, 'streamlink']];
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
    const tops = ${q(area)}.flatMap((s) => [...document.querySelectorAll(s)]).filter((e) => e.getClientRects().length).map((e) => e.getBoundingClientRect().top + scrollY);
    scrollTo(0, Math.max(0, Math.min(...tops) - ${margin} - 10));
  })()`);
  await sleep(200);
  await prettify();
  await annotate(callouts, { compact });
  await sleep(150);
  const clip = await areaOf(area, margin, widthOf);
  await page.screenshot(path.join(OUT, `${name}.png`), clip);
  await page.evaluate(`document.querySelector('#doc-ann')?.remove()`);
  await unprettify();
  await page.evaluate(`document.querySelector('#toasts').style.visibility = ''`);
  legends.push({ name, title, rows: callouts.map((c, i) => [i + 1, c.label, c.desc]) });
  console.log(`  docs/images/${name}.png (${Math.round(clip.width)}×${Math.round(clip.height)})`);
}

async function tab(view) {
  await page.click(`nav [data-view="${view}"]`);
  await page.waitFor(`!document.querySelector('#view-${view}').hidden`);
  await page.evaluate('scrollTo(0, 0)');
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
  await sleep(1200);

  // Settings → Folders, with the reminder banner still up.
  await shot('settings-folders', {
    title: 'Settings → Folders',
    area: ['header', '#folder-warn', '#folders-panel'],
    callouts: [
      { sel: '#folder-warn', label: 'Reminder', pos: 'bottom-right', desc: 'Shows on every tab until you save your folders.' },
      { sel: '[name="outputDir"]', label: 'Recordings Folder', desc: 'Where captures (`.ts` and `.mp4`) are saved. Files and Cut Sets read from here.' },
      { sel: '[name="setsDir"]', label: 'Sets Folder', desc: 'Where exported sets go. Use the folder MEGA syncs, and sets upload on their own.' },
      { sel: '[name="episodeFolder"]', label: 'Episode Folder', desc: "Each Vol's own folder inside the Sets Folder. `{ep3}` = Vol number with 3 digits." },
      { sel: '[name="sitePath"]', label: 'Website Folder', desc: 'Your copy of edcmnl-site, for the Episode Page tab.' },
      { sel: '[data-browse="outputDir"]', label: 'Browse…', pos: 'right', desc: 'Pick a folder instead of typing it.' },
    ],
  });
  await page.click('#settings-form button[type="submit"]');
  await page.waitFor(`document.querySelector('#folder-warn').hidden`);
  await checkDemoSettings();

  // Capture, recording.
  await tab('capture');
  await page.type('[name="episode"]', '52');
  await page.click('#quality-refresh');
  await page.waitFor(`document.querySelector('#quality').options.length > 2`, { what: 'the quality list' });
  await checkDemoSettings();
  await page.click('#capture-start');
  await page.waitFor(`document.querySelector('#cap-state').textContent.includes('Recording')`, { what: 'recording' });
  await sleep(4500);
  await shot('capture', {
    title: '1 · Capture',
    area: ['header', '#view-capture'],
    callouts: [
      { sel: '[name="episode"]', label: 'Vol #', desc: 'The episode number. The file is named after it: `EDCMNL-52.ts`.' },
      { sel: '[name="channelUrl"]', label: 'Twitch Channel', desc: 'The MNL channel. Change it to record someone else.' },
      { sel: '#quality', label: 'Quality', desc: 'What the channel offers right now (only while live). Best is the default.' },
      { sel: '#quality-refresh', label: 'Refresh', pos: 'top-right', desc: 'Asks the channel for its qualities again.' },
      { sel: '[name="retrySeconds"]', label: 'Retry Every', desc: "How often to check whether the channel is live yet." },
      { sel: '#capture-path', label: 'Saves To', desc: 'The Recordings Folder. Change it in Settings.' },
      { sel: '#capture-form label.check', label: 'Auto-Convert', pos: 'right', desc: 'Converts the `.ts` to `.mp4` as soon as the capture ends.' },
      { sel: '#capture-start', label: 'Start', pos: 'bottom', desc: 'Starts waiting for the stream, then records.' },
      { sel: '#capture-stop', label: 'Stop', pos: 'bottom', desc: 'Stops early. What was recorded is kept and converted.' },
      { sel: '#capture-badge', label: 'Recording', pos: 'left', desc: 'Shows on every tab while a capture is running.' },
      { sel: '.cap-head > div:first-child', label: 'Status', desc: 'Waiting for the stream, recording (with the file size), or idle.' },
      { sel: '#cap-elapsed', label: 'Time Recorded', pos: 'top-right', desc: 'How long it has been recording.' },
      { sel: '#cap-log', label: "streamlink's Log", pos: 'inside-br', desc: 'Exactly what streamlink is doing, starting with the command it was given.' },
    ],
  });
  await page.click('#capture-stop');
  await page.waitFor(`document.querySelector('#dlg').open`, { what: 'the stop dialog' });
  await page.click('#dlg-ok');
  await page.waitFor(`document.querySelector('#cap-state').textContent.includes('Idle')`, { what: 'the capture to stop' });
  await srv.waitFor(async () => (await srv.state()).jobs.every((j) => !['queued', 'running'].includes(j.status)), { what: 'the convert' });

  // Cut Sets: open Vol 51, suggest sets from the dings, name them.
  await tab('files');
  await page.click('[data-open="EDCMNL-51.mp4"]');
  await page.waitFor(`document.querySelector('#video').readyState >= 1`, { what: 'the video' });
  await page.waitFor(`!document.querySelector('#dings-box').hidden && !document.querySelector('#dings-suggest').disabled`, { timeout: 60000, what: 'the audio analysis' });
  await page.click('#dings-suggest');
  await page.waitFor(`document.querySelectorAll('#sets .set').length === ${DJS.length}`, { what: 'the suggested sets' });
  for (const [i, name] of DJS.entries()) {
    await page.type(`#sets .set:nth-child(${i + 1}) input.name`, name);
    await page.key('Enter');
  }
  await page.evaluate(`(async () => { const v = document.querySelector('#video'); v.currentTime = 420; await new Promise((r) => v.addEventListener('seeked', r, { once: true })); })()`);
  await page.click('#sets .set:nth-child(3) .set-row');
  await closeJobs();
  await sleep(800);

  await shot('cut-player', {
    title: '3 · Cut Sets: the player and timelines',
    area: ['.cut-top', '.player-col'],
    widthOf: '.player-col',
    callouts: [
      { sel: '#cut-source', label: 'Source Video', desc: 'Which recording to cut.' },
      { sel: '#cut-episode', label: 'Vol #', desc: "Filled in from the file name. Decides the sets' file names and folder." },
      { sel: '.transport .seek-group', all: true, label: 'Jump', pos: 'top', desc: 'Back or forward 1 minute, 10 seconds or 1 second.' },
      { sel: '#play', label: 'Play', pos: 'top', desc: 'Play / pause (Space).' },
      { sel: '.time-box', label: 'Time', pos: 'bottom', desc: 'Where you are. Type a time like `1:23:45` and press Enter to jump there.' },
      { sel: '#rate', label: 'Speed', pos: 'top', desc: '1× to 8×.' },
      { sel: '.volume', label: 'Volume', pos: 'top-right', desc: 'Preview volume (doesn\'t change the export).' },
      { sel: '#tl-overview', label: 'Whole Show', pos: 'top-right', pad: 3, desc: 'The full recording: loudness, sets (colors), dings (yellow lines), and the shaded waiting room and end screen. Click to jump.' },
      { sel: '#zoom', label: 'Zoom', pos: 'right', desc: 'How much the timeline below shows: 2, 10 or 30 minutes.' },
      { sel: '#tl-detail', label: 'Zoomed Timeline', pos: 'inside-br', pad: 3, desc: "Close up around the playhead. Drag a set's edge to move a cut." },
    ],
  });

  // The sets column, wide (one-column layout) so the labels have room.
  await page.viewport(1100, 2400);
  await page.evaluate(`document.querySelector('#sets .set:nth-child(2)').scrollIntoView({ block: 'nearest' })`);
  await shot('cut-set', {
    title: '3 · Cut Sets: one set',
    area: ['.sets-col .panel-head', '#sets .set:nth-child(2)'],
    compact: true,
    margin: 30,
    callouts: [
      { sel: '#set-add', label: 'New Set Here', desc: 'New set at the playhead (N). The set before it ends there.' },
      { sel: '#sets .set:nth-child(2) input.name', label: 'DJ Name', desc: 'Type the DJ. The file name fills itself in.' },
      { sel: '#sets .set:nth-child(2) .include', label: 'Export', desc: 'Untick to leave this set out of the export.' },
      { sel: '#sets .set:nth-child(2) [data-act="merge"]', label: 'Merge Up', desc: 'Removes this cut: the set joins the one above.' },
      { sel: '#sets .set:nth-child(2) [data-act="del"]', label: 'Delete Set', desc: 'Removes the set (not any file).' },
      { sel: '#sets .set:nth-child(2) [data-f="start"]', label: 'Start', desc: 'When the set starts. Type a time to change it.' },
      { sel: '#sets .set:nth-child(2) [data-act="set-start"]', label: 'Use Playhead', desc: 'Moves the start to where you are (I). The End row has the same, with O.' },
      { sel: '#sets .set:nth-child(2) [data-act="go-start"]', label: 'Go', desc: 'Jumps to the start to listen. (End\'s Go jumps to 10 s before the end.)' },
      { sel: '#sets .set:nth-child(2) [data-f="end"]', label: 'End', desc: 'When the set ends. Back-to-back sets share this time.' },
      { sel: '#sets .set:nth-child(2) input.fn', label: 'File Name', desc: 'Automatic from the DJ name and Vol. Edit it if you like (↺ Auto puts it back).' },
    ],
  });

  await shot('cut-dings', {
    title: '3 · Cut Sets: The Ding List and exporting',
    area: ['#dings-box', '.export'],
    margin: 50,
    callouts: [
      { sel: '#dings-suggest', label: 'Suggest Sets From Dings', pos: 'top', desc: 'Makes all the sets at once from the loud dings, the show start and the end screen.' },
      { sel: '#dings-count', label: 'Found', pos: 'right', desc: 'How many loud and quiet dings the analysis found.' },
      { sel: '#dings-quiet', label: 'Quiet Dings', pos: 'right', desc: 'Also list the quiet dings.' },
      { sel: '#show-start', label: 'Show Start', pos: 'inside-center', desc: "Where the waiting-room music ends. Listen, or use it as the first set's start." },
      { sel: '#show-end', label: 'Show End', pos: 'inside-center', desc: "Where the audio stops for the end screen. Listen, or use it as the last set's end." },
      { sel: '#dings-list li:first-child [data-ding-listen]', label: 'Listen', pos: 'top', desc: 'Plays from 8 s before the ding.' },
      { sel: '#dings-list li:first-child [data-ding-cut]', label: '+ Cut Here', pos: 'top-right', desc: 'Starts a set just after the ding (greyed out once a set starts there).' },
      { sel: '#enc-mode', label: 'Encoding', desc: 'Original Quality (seconds per set) or Re-Encode (frame-exact, slow).' },
      { sel: '.export-to', label: 'Saved To', pos: 'bottom-right', desc: "The Vol's folder in your Sets Folder, and whether it's new." },
      { sel: '#export', label: 'Export All Sets', pos: 'bottom', desc: 'Shows a summary, then runs one ffmpeg job per set.' },
      { sel: '#copy-cmds', label: 'Copy Commands', pos: 'bottom', desc: 'The ffmpeg commands, to run by hand.' },
      { sel: '#copy-yaml', label: 'Copy Site YAML', pos: 'bottom', desc: 'The `djs:` block for the website.' },
    ],
  });
  await page.viewport(1600, 2400);

  // Export (with the confirm dialog), then Files.
  await page.click('#export');
  await page.waitFor(`document.querySelector('#dlg').open`);
  await shot('export-dialog', {
    title: 'Export All Sets: the check before it starts',
    area: ['#dlg'],
    callouts: [
      { sel: '#dlg-body table', label: 'The Sets', pos: 'top-right', desc: 'Every set that will be exported, with its file name and length.' },
      { sel: '#dlg-body p.hint', label: 'Where', pos: 'bottom', desc: 'The folder they go in.' },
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
  await page.type('#sets-ep', '51');
  await page.waitFor(`document.querySelectorAll('#sets-body [data-delete]').length === ${DJS.length}`, { what: 'the exported sets' });
  await closeJobs();
  await shot('files', {
    title: '2 · Files',
    area: ['#view-files'],
    callouts: [
      { sel: '#files-dir', label: 'Recordings Folder', desc: 'Everything in it, newest first.' },
      { sel: '#files-refresh', label: 'Refresh', pos: 'left', desc: 'Read the folder again.' },
      { sel: '[data-open-folder="recordings"]', label: 'Open Folder', pos: 'top-right', desc: 'Opens it in Explorer.' },
      { sel: '#files-body [data-remux]', label: 'Convert', pos: 'left', desc: '`.ts` → `.mp4`, without re-encoding. (Convert Again if there\'s already an `.mp4`.)' },
      { sel: '#files-body [data-open]', label: 'Open in Cutter', pos: 'left', desc: 'Opens the recording in Cut Sets.' },
      { sel: '#files-body [data-delete]', label: 'Delete', pos: 'top-right', desc: 'Deletes the file for good, after you confirm.' },
      { sel: '#sets-dir', label: "This Vol's Sets", desc: 'The folder the sets for this Vol are in.' },
      { sel: '#sets-ep-field', label: 'Vol #', pos: 'left', desc: "Which Vol's sets to show." },
      { sel: '#sets-body tr:first-child', label: 'An Exported Set', pos: 'top-right', desc: 'With its size, date and Delete button.' },
    ],
  });

  // The Jobs drawer, with a slow export running.
  await srv.api('POST', '/api/jobs/clear', {});
  const slow = await srv.api('POST', '/api/export', {
    source: 'EDCMNL-51.mp4', episode: '51', overwrite: true,
    segments: [{ name: 'Whole Show', start: 0, end: SHOW.length, filename: 'whole_show_vol51.mp4' }],
    encode: { mode: 'x264', preset: 'veryslow' },
  });
  await page.evaluate(`document.querySelector('#jobs').classList.add('open')`);
  await page.waitFor(`document.querySelector('#jobs-list .bar i') && parseFloat(document.querySelector('#jobs-list .bar i').style.width) > 3`, { timeout: 60000, what: 'progress' });
  await sleep(700); // the drawer finishes opening
  await shot('jobs', {
    title: 'The Jobs bar',
    area: ['#jobs'],
    callouts: [
      { sel: '#jobs-summary', label: 'Jobs', pos: 'right', desc: 'What is running and what is done. Click to open or close.' },
      { sel: '#jobs-list .job:first-child .job-status', label: 'Status', pos: 'top', desc: 'Queued, running, done, failed or canceled.' },
      { sel: '#jobs-list .job:first-child .bar', label: 'Progress', pos: 'inside-center', pad: 2, desc: 'With the time left.' },
      { sel: '#jobs-list [data-cancel]', label: 'Cancel', pos: 'left', desc: 'Stops the job. Nothing half-written is left behind.' },
      { sel: '#jobs-list .job:first-child summary', label: 'Command & Log', pos: 'inside-br', pad: 2, desc: "The exact ffmpeg command and its output." },
      { sel: '#jobs-clear', label: 'Clear Finished', pos: 'left', desc: 'Tidies the list.' },
    ],
  });
  await srv.api('POST', `/api/jobs/${slow.json[0].id}/cancel`, {});
  await closeJobs();

  // Episode Page (reads the Website Folder; never writes to it).
  if (SITE && fs.existsSync(path.join(SITE, 'src', 'episodes'))) {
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
    await page.type('#ep-djs .ep-dj:first-child [data-f="vod"]', 'https://mega.nz/file/…');
    await page.evaluate(`document.activeElement.blur()`);
    await sleep(600);
    await shot('episode', {
      title: '4 · Episode Page',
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
        { sel: '#ep-djs .ep-dj:first-child .found', label: 'Profile Link', pos: 'top-right', desc: 'Filled in from the newest past episode the DJ played.' },
        { sel: '#ep-djs .ep-dj:first-child [data-f="vod"]', label: 'MEGA Link', pos: 'bottom-right', desc: "Paste the set's MEGA link." },
        { sel: '#ep-djs .ep-dj:first-child .add-link', label: 'More Links', pos: 'bottom', desc: 'SoundCloud, Mixcloud or YouTube.' },
        { sel: '#ep-djs .ep-dj:first-child .ep-dj-head .ic', all: true, label: 'Group · Move · Remove', pos: 'top-right', desc: '👥 lists a group\'s artists; ↑ ↓ reorder; ✕ removes.' },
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
  console.error('state:', await page.evaluate(`[document.querySelector('#cap-state')?.textContent, document.querySelector('#cap-log')?.textContent.slice(-600), document.querySelector('#toasts')?.innerText].join('\\n---\\n')`).catch(() => ''));
  await page.screenshot(path.join(tmp, '..', 'mnl-screenshot-failure.png')).catch(() => {});
  process.exitCode = 1;
} finally {
  await page.close();
  await srv.stop();
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

// ---- legends for the README -------------------------------------------------------

for (const { name, title, rows } of legends) {
  console.log(`\n<!-- ${name} -->\n**${title}**\n\n![${title}](docs/images/${name}.png)\n\n| # | Control | What it does |\n| --- | --- | --- |`);
  for (const [n, label, desc] of rows) console.log(`| ${n} | **${label}** | ${desc} |`);
}
