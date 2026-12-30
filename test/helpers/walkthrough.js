// One whole show, done the way you'd do it: Settings → Capture → Files → Cut
// Sets, all with the mouse and keyboard. Used on the
// page in Chrome (test/full-show.test.js) and on a release's own app
// (scripts/try-release.mjs).

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { FORMATS } from '../../public/js/formats.js';
import { localIn, positionAt } from '../../public/js/lineup.js';
import { formatTime } from '../../public/js/time.js';
import { SHOW } from './live-channel.js';
import { sleep } from './harness.js';

/** { page: a browser driver, url: the app, channel, dir: a throwaway folder, ffmpeg, ffprobe } */
export async function walkthrough({ page, url, channel, dir, ffmpeg, ffprobe, say = () => {} }) {
  const REC = path.join(dir, 'recordings');
  const SETS = path.join(dir, 'sets');
  for (const d of [REC, SETS]) fs.mkdirSync(d, { recursive: true });
  const cover = path.join(dir, 'flyer.jpg');
  execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=purple:s=64x80', '-frames:v', '1', cover]);

  const q = JSON.stringify;
  const state = () => fetch(`${url}/api/state`, { headers: { Connection: 'close' } }).then((r) => r.json());
  const text = (sel) => page.evaluate(`document.querySelector(${q(sel)}).textContent`);
  const tab = async (name) => {
    await page.click(`nav [data-view="${name}"]`);
    await page.waitFor(`!document.querySelector('#view-${name}').hidden`, { what: `the ${name} tab` });
  };
  const fill = async (sel, value) => { await page.type(sel, value); await page.evaluate('document.activeElement.blur()'); };
  const answer = async (title) => {
    await page.waitFor(`document.querySelector('#dlg').open && document.querySelector('#dlg-title').textContent.includes(${q(title)})`, { what: `the question "${title}"` });
    await page.click('#dlg-ok');
  };
  async function until(check, what, timeout = 90000) {
    for (const t0 = Date.now(); ;) {
      const v = await check();
      if (v) return v;
      if (Date.now() - t0 > timeout) {
        const s = await state().catch(() => null);
        throw new Error(`timed out waiting for ${what}\n${JSON.stringify({ capture: s?.captures, jobs: s?.jobs }, null, 1)}`);
      }
      await sleep(150);
    }
  }
  const jobsDone = (type, n) => until(async () => {
    const jobs = (await state()).jobs.filter((j) => j.type === type);
    const bad = jobs.find((j) => ['error', 'failed', 'canceled'].includes(j.status));
    if (bad) throw new Error(`${bad.label}: ${bad.status} ${bad.error || ''}\n${(bad.log || []).join('\n')}`);
    return jobs.filter((j) => j.status === 'done').length >= n;
  }, `${n} ${type} job(s)`);
  const seconds = (file) => Number(execFileSync(ffprobe, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { encoding: 'utf8' }));
  const colorAt = (file, t) => [...execFileSync(ffmpeg, ['-v', 'error', '-ss', String(t), '-i', file, '-frames:v', '1', '-vf', 'scale=1:1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'])];

  // Settings
  await page.waitFor(`document.querySelector('#conn').textContent === 'Connected'`, { what: 'the page to connect' });
  // The first start asks for the folders before anything else.
  await page.waitFor(`document.querySelector('#dlg').open && document.querySelector('#fs-out')`, { what: 'the first question' });
  await page.type('#fs-out', REC);
  await page.type('#fs-sets', SETS);
  await page.click('#dlg-ok');
  await until(async () => (await state()).config.foldersConfirmed, 'the folders to be saved');
  await page.waitFor(`!document.querySelector('#dlg').open`, { what: 'the question to go' });
  // A video that's already on the computer goes straight to Cut Sets.
  const own = path.join(dir, 'My Own Show.mkv');
  execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=s=320x240:r=25:d=4', '-f', 'lavfi', '-i', 'sine=d=4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-aac_coder', 'twoloop', own]);
  await page.goto(`${url}/?own#open`); // its button would open the computer's own window
  await page.waitFor(`document.querySelector('#video-dlg').open`, { what: 'Open a Video' });
  await fill('#video-path', own);
  await page.waitFor(`!document.querySelector('#video-open').disabled`, { what: 'the video to be read' });
  await page.click('#video-open');
  await page.waitFor(`!document.querySelector('#view-cut').hidden && document.querySelector('#cut-source').value === 'My Own Show.mp4' && document.querySelector('#video').readyState >= 1`, { what: 'the video in Cut Sets' });
  assert.ok(fs.existsSync(own), 'the file itself stays where it is');
  say('opened a video from the computer');
  await until(async () => (await state()).jobs.every((j) => !['queued', 'running'].includes(j.status)), 'its sound to be analyzed');
  await page.click('#gear');
  await page.click('[data-pane="names"]');

  // File names of our own, and the folders of the first question.
  assert.deepEqual([await page.evaluate(`document.querySelector('[name="outputDir"]').value`), await page.evaluate(`document.querySelector('[name="setsDir"]').value`)], [REC, SETS], 'the folders of the first question');
  await fill('[name="captureName"]', 'Neon-{number}');
  await fill('[name="setTemplate"]', '{artist_slug}_mix_neon_picnic_vol{number}.mp4');
  await page.click('#settings-close'); // what's still in a box is saved too
  await until(async () => { const c = (await state()).config; return c.captureName === 'Neon-{number}' && c.setTemplate.includes('_mix_neon_picnic_'); }, 'the settings to be saved');
  say('folders saved');

  // Capture: wait while the channel is offline, then record all of it.
  await tab('capture');
  await fill('.stream [name="stage"]', '51');
  await fill('#capture-form [name="channelUrl"]', channel.url);
  await fill('[name="retrySeconds"]', '1');
  assert.equal(await page.evaluate(`document.querySelector('.stream [name="convert"]').checked`), false, 'off until somebody wants it');
  await page.click('.stream [name="convert"]');
  await page.click('.stream [data-start]');
  await until(() => channel.requests.length >= 2, 'streamlink to check the channel twice');
  assert.match(await text('.cap-state'), /Waiting for the stream/);
  assert.equal(fs.existsSync(path.join(REC, 'Neon-51.ts')), false, 'nothing is recorded while the channel is offline');
  channel.goLive();
  await page.waitFor(`document.querySelector('.cap-state').textContent.includes('Recording')`, { what: 'the page to say Recording', timeout: 30000 });
  assert.ok(await page.evaluate(`document.body.classList.contains('busy')`), 'the rainbow lines flow');
  assert.match(await page.evaluate(`document.querySelector('#jobs-summary').textContent`), /^● Recording Neon-51\.ts/);
  say('recording');
  await page.waitFor(`document.querySelector('.cap-state').textContent.includes('Reconnecting')`, { what: 'the page to notice the dropped stream', timeout: 40000 });
  assert.match(await text('.cap-meta'), /is safe in Neon-51\.ts/);
  await page.waitFor(`document.querySelector('.cap-state').textContent.includes('Recording')`, { what: 'the capture to go on', timeout: 30000 });
  assert.match(await text('.cap-meta'), /dropped once/);
  const { captures: [now] } = await state();
  const still = await fetch(`${url}/api/capture/still?id=${now.id}`, { headers: { Connection: 'close' } });
  assert.deepEqual([still.status, still.headers.get('content-type')], [200, 'image/jpeg'], 'a picture of the stream while it is recorded');
  await still.arrayBuffer();
  say('dropped and reconnected');
  await until(async () => (await state()).captures.every((c) => c.status === 'idle'), 'the capture to end with the stream');
  await until(() => fs.existsSync(path.join(REC, 'Neon-51.mp4')), 'the .mp4');
  assert.ok(!channel.requests.includes('low.m3u8'), 'only the best quality is recorded');
  const length = seconds(path.join(REC, 'Neon-51.mp4'));
  assert.ok(Math.abs(length - SHOW.length) < 2, `the recording has the whole show: ${length} of ${SHOW.length} s`);
  say(`recorded and converted ${Math.round(length)} s`);

  // Files → Cut Sets: start a set where each DJ begins, and name them.
  await tab('files');
  await page.waitFor(`document.querySelector('[data-file="Neon-51.mp4"] .long')?.textContent && document.querySelector('[data-file="Neon-51.mp4"] img')?.naturalWidth > 0`, { what: 'the recording in Files, with its length and a picture', timeout: 30000 });
  await page.openFile('Neon-51.mp4');
  await page.waitFor(`document.querySelector('#video').readyState >= 1`, { what: 'the video to load' });
  await page.waitFor(`document.querySelector('#loud-status').dataset.state === 'done'`, { what: 'the audio analysis', timeout: 60000 });
  const cuts = [SHOW.start - 2, ...SHOW.changes.map((t) => t + 3), SHOW.end];
  for (const [i, set] of SHOW.sets.entries()) {
    await fill('#timecode', String(cuts[i]));
    await page.click('#set-add');
    await page.waitFor(`document.querySelectorAll('#sets .set').length === ${i + 1}`, { what: `set ${i + 1}` });
    await fill(`#sets .set:nth-child(${i + 1}) input.name`, set.name);
  }
  await page.waitFor(`document.querySelector('#warnings').textContent.includes('past the end of the show')`, { what: 'the warning about the end screen' });
  await fill('#sets .set:last-child [data-f="end"]', String(SHOW.end));
  await page.waitFor(`!document.querySelector('#warnings').textContent`, { what: 'no more warnings' });
  await page.click('#export');
  await answer('Export 4 Sets?');
  const names = ['velvet_comet', 'marlows', 'night_kite', 'drizzle_b2b_lumen8'].map((s) => `${s}_mix_neon_picnic_vol51.mp4`);
  const folder = SETS;
  await until(() => names.every((n) => fs.existsSync(path.join(folder, n))), `the exported sets (${fs.existsSync(folder) ? fs.readdirSync(folder) : 'no folder yet'})`);
  assert.deepEqual(fs.readdirSync(folder).sort(), [...names].sort(), 'only finished sets are in the folder');
  // A cut may start up to 2 s early (a keyframe).
  for (const [i, set] of SHOW.sets.entries()) {
    const file = path.join(folder, names[i]);
    const s = seconds(file);
    const planned = cuts[i + 1] - cuts[i];
    assert.ok(s > planned - 1.5 && s < planned + 3.5, `${set.name}: ${s} s, planned ${planned} s`);
    // Near its start, in the middle and near its end, the set shows this DJ and nobody else.
    for (const t of [6, s / 2, s - 8]) {
      const rgb = colorAt(file, t);
      assert.ok(rgb.length === 3 && rgb.every((v, k) => Math.abs(v - set.rgb[k]) < 60), `${set.name} at ${t} s shows ${rgb}, not ${set.rgb}`);
    }
  }
  say('cut and exported 4 sets');

  // The app knows when it recorded this, so it finds set times in it.
  await page.click('#lineup');
  await page.waitFor(`document.querySelector('#dlg').open && document.querySelector('#st-start')`, { what: 'Paste Set Times' });
  assert.match(await text('.lineup .fields .field-hint'), /The app kept this/);
  // A set at the second whole minute after the start. The stream was away for a moment before that, which isn't in the video.
  const kept = await (await fetch(`${url}/api/recording?file=Neon-51.mp4`, { headers: { Connection: 'close' } })).json();
  assert.ok(kept.drops.length === 1 && kept.drops[0].seconds > 0, `the drop is remembered: ${JSON.stringify(kept)}`);
  const at = (Math.floor(kept.startedAt / 60000) + 2) * 60000;
  const starts = formatTime(positionAt(at, kept.startedAt, kept.drops));
  await page.evaluate(`{ const el = document.querySelector('#st-text'); el.value = '${localIn(at).slice(11)} Mossy'; el.dispatchEvent(new Event('input', { bubbles: true })); }`);
  say(`a set time found at ${starts}, after ${kept.drops[0].seconds} s away`);
  await page.waitFor(`document.querySelector('#st-found').textContent.trim().startsWith('Mossy${starts}')`, { what: `the set to be found at ${starts}` });
  await page.click('#dlg-cancel');

  // Every format, with the ffmpeg and the graphics card there are: 3 seconds each.
  const send = async (method, route, body) => { const r = await fetch(`${url}${route}`, { method, headers: { Connection: 'close', 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); const json = await r.json(); assert.ok(r.ok, json.error); return json; };
  const formats = FORMATS.filter((f) => !['original', 'custom'].includes(f.id));
  for (const f of formats) {
    await send('PUT', '/api/config', { exportAs: { format: f.id } });
    await send('POST', '/api/export', { source: 'Neon-51.mp4', segments: [{ name: f.id, start: cuts[1] + 5.3, end: cuts[1] + 8.3, filename: `try-${f.id}` }] });
  }
  await send('PUT', '/api/config', { exportAs: { format: 'original' } });
  await jobsDone('cut', names.length + formats.length);
  for (const f of formats) {
    const file = path.join(folder, `try-${f.id}.${f.ext}`);
    assert.ok(Math.abs(seconds(file) - 3) < 0.25, `${f.id}: ${seconds(file)} s`);
    if (f.kind !== 'audio') { const rgb = colorAt(file, 1); assert.ok(rgb.length === 3 && rgb.every((v, k) => Math.abs(v - SHOW.sets[1].rgb[k]) < 60), `${f.id} shows ${rgb}`); }
    fs.rmSync(file);
  }
  say(`exported in ${formats.length} more formats, with ${(await state()).tools.gpu?.name || 'no'} graphics card`);

  // Extras: everything in one file with chapters, equally loud, with a cover and a fade.
  await sleep(1000);
  await page.setAct(2, 'merge');
  await page.waitFor(`document.querySelectorAll('#sets .set').length === 3`, { what: 'one set less' });
  await page.click('#undo');
  await page.waitFor(`document.querySelectorAll('#sets .set').length === 4`, { what: 'the set to be back' });
  const { cover: art } = await send('POST', '/api/cover', { path: cover });
  await send('PUT', '/api/config', { extras: { cover: art, fadeOut: 2 } });
  await page.evaluate('window.before = true, location.reload()');
  await page.waitFor(`!window.before && document.readyState === 'complete'`, { what: 'the page to be reloaded' });
  await page.chooseVideo('Neon-51.mp4'); // nothing opens by itself
  await page.waitFor(`document.querySelectorAll('#sets .set').length === 4 && document.querySelector('#format-now').textContent.includes('cover')`, { what: 'the sets after reloading' });
  await page.click('#extras-change');
  await page.waitFor(`document.querySelector('#dlg').open && document.querySelector('#extra-cover-img').naturalWidth`, { what: 'the extras, with the cover' });
  await page.click('[name="level"]');
  await page.click('#dlg-ok');
  await page.waitFor(`document.querySelector('#format-now').textContent.includes('loudness')`, { what: 'the extras to be saved' });
  await page.click('#export');
  await answer(`Export ${names.length} Sets?`);
  await jobsDone('cut', names.length * 2 + formats.length);
  for (const n of names) {
    const { streams: inside } = JSON.parse(execFileSync(ffprobe, ['-v', 'error', '-show_entries', 'stream=codec_name:stream_disposition=attached_pic', '-of', 'json', path.join(folder, n)], { encoding: 'utf8' }));
    assert.equal(inside.filter((s) => s.disposition.attached_pic).length, 1, `the cover is in ${n}`);
  }
  await send('PUT', '/api/config', { extras: {} });
  say('exported with a cover and the same loudness');

  // A clip for a phone.
  await page.click('#clip');
  await page.waitFor(`document.querySelector('#dlg').open && document.querySelector('#clip-canvas')`, { what: 'Make a Clip' });
  await fill('#clip-start', String(cuts[2] + 6));
  await page.click('label:has([name="length"][value="15"])');
  await page.click('label:has([name="shape"][value="upright"])');
  await page.click('label:has([name="part"][value="whole"])');
  await fill('#clip-name', 'phone');
  await page.click('#dlg-ok');
  await jobsDone('clip', 1);
  const phone = path.join(folder, 'phone.mp4');
  assert.ok(Math.abs(seconds(phone) - 15) < 0.3, `the clip is ${seconds(phone)} s`);
  const rgb = colorAt(phone, 5);
  assert.ok(rgb.every((v, k) => Math.abs(v - SHOW.sets[2].rgb[k]) < 70), `the clip shows ${rgb}`);
  fs.rmSync(phone);
  say('made a clip');

  assert.deepEqual(page.errors, [], 'no errors in the page');
}
