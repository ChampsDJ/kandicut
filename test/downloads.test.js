// Several finished videos at once: one size for all, one after the other with a pause, and what Jobs says about it.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { JobManager } from '../server/jobs.js';
import { downloadProgress } from '../server/ytdlp.js';
import { wantsBreak } from '../server/polite.js';
import { FFMPEG, FFPROBE, ROOT, makeClip, sleep, startServer, tempDir } from './helpers/harness.js';
import { findChrome, openBrowser } from './helpers/browser.js';

const tmp = tempDir('downloads');
after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
const node = (code, extra = {}) => ({ type: 'x', label: 'x', bin: process.execPath, args: ['-e', code], ...extra });
const until = async (ok, what) => { for (let i = 0; !ok(); i++) { if (i > 400) throw new Error(`timed out: ${what}`); await sleep(25); } };
const lane = (name, extra) => node('', { label: name, name, lane: 'd', gap: 400, ...extra });

test('one at a time with a pause in between, next to the other jobs', async () => {
  const jobs = new JobManager();
  jobs.add(node('setTimeout(() => {}, 3000)', { label: 'export' }));
  for (const n of ['a', 'b', 'c']) jobs.add(lane(n));
  assert.deepEqual(jobs.list().map((j) => j.status), ['running', 'running', 'queued', 'queued'], 'only the first of them starts');
  await until(() => jobs.list()[2].startsAt, 'the pause');
  assert.equal(jobs.list()[3].startsAt, null);
  jobs.cancel(jobs.list()[2].id);
  assert.ok(jobs.list()[3].startsAt, 'the next one takes its place');
  await until(() => jobs.list()[3].status === 'done', 'the last');
  const [, a, , c] = jobs.list();
  assert.ok(c.startedAt - a.endedAt >= 380, `${c.startedAt - a.endedAt} ms`);
  jobs.cancelAll();
  await until(() => !jobs.busy, 'all to stop');
});

test('a site that wants a break gets it: the same one goes on later, and the others wait for it', async () => {
  const jobs = new JobManager();
  const once = path.join(tmp, 'once');
  let asked = 0;
  jobs.add(lane('a', { args: ['-e', `const fs = require('fs'); if (!fs.existsSync(${JSON.stringify(once)})) { fs.writeFileSync(${JSON.stringify(once)}, ''); console.error('later'); process.exit(1); }`], later: (job) => { asked += 1; job.note = 'A break'; return 600; } }));
  jobs.add(lane('b', { gap: 10 }));
  await until(() => jobs.list()[0].note, 'the break');
  assert.deepEqual(jobs.list().map((j) => [j.status, Boolean(j.startsAt)]), [['queued', true], ['queued', false]]);
  await until(() => !jobs.busy, 'both');
  assert.deepEqual([asked, ...jobs.list().map((j) => j.status)], [1, 'done', 'done']);
  jobs.add(lane('c', { args: ['-e', 'process.exit(1)'], later: () => 0 }));
  await until(() => !jobs.busy, 'the last');
  assert.equal(jobs.list()[2].status, 'failed', 'something else is wrong');
});

test('closing during a pause ends it', async () => {
  const jobs = new JobManager();
  for (const n of ['a', 'b']) jobs.add(lane(n, { gap: 60000 }));
  await until(() => jobs.list()[1].startsAt, 'the pause');
  jobs.close();
  assert.equal(jobs.list()[1].status, 'canceled');
});

test('how many bytes there are, and how many it gets', () => {
  const run = (total) => {
    const job = { progress: 0, total, bytes: 0 };
    const read = downloadProgress(() => {});
    const at = (text) => { read(`${text}\n`, job); return [job.bytes, job.total]; };
    at.far = () => Math.round(job.progress * 100);
    return at;
  };
  const at = run(1050);
  at('[download] Destination: video.f1.mp4');
  assert.deepEqual(at('kandi  10.0% 100 1000'), [100, 1050], 'the sound comes on top');
  assert.deepEqual(at('kandi 100.0% 1000 1000'), [1000, 1050]);
  at('[download] Destination: video.f2.m4a');
  assert.deepEqual(at('kandi  50.0% 20 40.7'), [1020, 1040]);
  assert.equal(at.far(), 98, 'and then the two are put together');
  const small = run(120e6); // a small picture, with sound that's larger than it
  small('[download] Destination: video.f1.mp4');
  assert.deepEqual(small('kandi 100.0% 48000000 48000000'), [48e6, 120e6]);
  assert.equal(small.far(), 40, 'not nearly done');
  small('[download] Destination: video.f2.m4a');
  small('kandi  50.0% 37000000 74000000');
  assert.equal(small.far(), 70);
  const other = run(5e9);
  other('[download] Destination: video.f1.mp4');
  assert.deepEqual(other('kandi  10.0% 100000000 1000000000'), [1e8, 1e9], 'the site knows better than a guess');
  assert.deepEqual(other('kandi  20.0% 200000000 NA'), [2e8, 1e9]);
  for (const yes of ["Video unavailable. This content isn't available, try again later.", 'HTTP Error 429: Too Many Requests', 'The current session has been rate-limited by YouTube']) assert.ok(wantsBreak(yes), yes);
  for (const no of ['This video is private', 'Requested format is not available']) assert.ok(!wantsBreak(no), no);
});

test('what a row says', async () => {
  // job-row.js needs a page only for its other half
  globalThis.document ??= { querySelector: () => ({ addEventListener() {} }), querySelectorAll: () => [], addEventListener() {} };
  const { sizeWords, waitWords } = await import('../public/js/job-row.js');
  delete globalThis.document;
  const GB = 1024 ** 3;
  assert.deepEqual([[2.94 * GB, 6.96 * GB], [0, 4.9 * GB], [500e6, 7 * GB], [3 * GB, 0], [8 * GB, 7 * GB], [0, 0]].map((x) => sizeWords(...x)), ['2.9 of 7.0 GB', '4.9 GB', '476.8 MB of 7.0 GB', '3.0 GB', '8.0 GB', '']);
  const row = (id, more) => ({ id, status: 'queued', label: `job ${id}`, ...more });
  const d = (id, more) => row(id, { lane: 'd', beside: true, gap: 10000, name: `Set ${id}`, ...more });
  const list = [row(1, { status: 'running' }), d(2, { status: 'running' }), row(3), d(4), d(5, { status: 'canceled' }), d(6)];
  assert.deepEqual([3, 4, 6].map((id) => waitWords(list.find((j) => j.id === id), list)), ['After job 1', '10 s after Set 2', '10 s after Set 4']);
  assert.equal(waitWords(d(7, { startsAt: 7200 }), list, 1000), 'In 7 s');
  assert.equal(waitWords(d(7, { startsAt: 601000, note: 'A break' }), list, 1000), 'A break: again in 10 min');
});

test('several videos: one question about the size, then one after the other', !FFMPEG || !FFPROBE || !findChrome() ? { skip: 'needs ffmpeg and Chrome' } : { timeout: 120000 }, async () => {
  const REC = path.join(tmp, 'rec');
  fs.mkdirSync(REC);
  makeClip(path.join(tmp, 's.mp4'), { seconds: 2 });
  const blocked = path.join(tmp, 'blocked');
  fs.writeFileSync(blocked, '1');
  fs.writeFileSync(path.join(REC, 'Mossy - Neon Picnic.mp4'), 'mine');
  const srv = await startServer({
    config: { outputDir: REC, setsDir: REC, preset: 'Picnic', presets: [], ytdlpPath: path.join(ROOT, 'test/fixtures/fake-yt-dlp.mjs') },
    env: { FAKE_STREAM_TS: path.join(tmp, 's.mp4'), KANDI_DOWNLOAD_PAUSE: '1.5', KANDI_DOWNLOAD_BREAK: '1', FAKE_YT_BLOCKED: blocked },
    files: {
      'addons/picnic/addon.mjs': "export const api = 1;\nexport const preset = { name: 'Picnic', settings: { captureName: '{event}' } };\n",
      'addons/picnic/public/page.js': `export function start(kit) {
        kit.addTab({ view: 'picnic-past', label: 'Past Sets', html: '<button id="get">Get</button>' });
        document.querySelector('#get').onclick = async () => {
          window.answer = await kit.download(['Ada Vale', 'Neon Fox', 'Mossy'].map((title, i) => ({ url: 'https://x.test/set-' + i + '-video', name: title + ' - Neon Picnic', title, seconds: 100 * (i + 1) })));
        };
        return {};
      }`,
    },
    desktop: () => null,
  });
  const page = await openBrowser({ width: 1500, height: 950 });
  const js = (x) => page.evaluate(x);
  try {
    await srv.api('POST', '/api/preset', { action: 'use', name: 'Picnic' });
    await page.goto(`${srv.url}/#picnic-past`);
    await page.waitFor("document.querySelector('#get')?.getClientRects().length", { what: 'the add-on' });
    await page.click('#get');
    await page.waitFor("document.querySelector('dialog[open] .sizes')", { what: 'the question' });
    assert.equal(await js("document.querySelector('#dlg-title').textContent"), 'Download These 3 Videos?');
    assert.match(await js("document.querySelector('#dlg-body').textContent"), /Ada Vale, Neon Fox, Mossy · 00:10:00/);
    assert.equal(await js("document.querySelectorAll('.sizes label').length"), 3);
    const said = await js("[...document.querySelectorAll('.sizes label')].map((l) => l.textContent).join()");
    assert.match(said, /2160p60.*about 460\.1 MB,1080p60/, said);
    await page.click('.sizes label:nth-child(2)');
    await page.click('#dlg-ok');
    await page.waitFor('window.answer', { what: 'it to be queued' });
    assert.deepEqual(await js('answer.skipped'), ['Mossy - Neon Picnic']);
    await page.waitFor("[...document.querySelectorAll('.job-far')].some((e) => /^The site wants a break: again in/.test(e.textContent))", { what: 'the break' });
    await page.waitFor("[...document.querySelectorAll('.job-far')].some((e) => /^\\d+ s after Ada Vale/.test(e.textContent))", { what: 'the second one to wait' });
    assert.equal(await js("document.querySelector('#jobs-count').textContent"), '2 waiting');
    assert.equal(await js("document.querySelector('#jobs-cancel').hidden"), false);
    await page.waitFor("[...document.querySelectorAll('.job-far')].some((e) => /^In \\d s/.test(e.textContent))", { what: 'the pause' });
    await srv.waitFor(async () => (await srv.state()).jobs.filter((j) => j.type === 'download' && j.status === 'done').length === 2, { what: 'both' });
    const [a, b] = (await srv.state()).jobs.filter((j) => j.type === 'download');
    assert.match(a.command, /res:1080,/);
    assert.equal(a.quality, '1080p60');
    assert.ok(b.startedAt - a.endedAt >= 1450, `${b.startedAt - a.endedAt} ms`);
    assert.ok(fs.existsSync(path.join(REC, 'Neon Fox - Neon Picnic.mp4')));
    assert.equal(fs.readFileSync(path.join(REC, 'Mossy - Neon Picnic.mp4'), 'utf8'), 'mine');
    assert.deepEqual(fs.readdirSync(REC).filter((n) => n.startsWith('.')), []);
    for (const videos of [[], [{ url: 'file:///x', name: 'a' }], [{ url: 'https://x.test/1', name: '' }], Array(201).fill({ url: 'https://x.test/1', name: 'a' })]) assert.equal((await srv.api('POST', '/api/downloads', { videos })).status, 400);
    // Cancel All asks first, and takes the waiting ones too.
    await srv.api('POST', '/api/downloads', { videos: ['A', 'B', 'C'].map((name) => ({ url: 'https://x.test/slow-video', name })) });
    await page.waitFor("!document.querySelector('#jobs-cancel').hidden", { what: 'Cancel All' });
    await page.click('#jobs-cancel');
    await page.click('#dlg-ok');
    await srv.waitFor(async () => (await srv.state()).jobs.filter((j) => j.status === 'canceled').length === 3, { what: 'all of them to stop' });
    assert.deepEqual(page.errors, []);
  } finally { await page.close(); await srv.stop(); }
});
