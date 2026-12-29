// Attacks that were really tried on KandiCUT 4.0 (2026-12-29), each as it was done. Most of the first ones got through then.
// Another website, odd bodies and the window's own rules are in security.test.js.

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { makeClip, mediaDuration, needsMedia, sleep, startServer, tempDir } from './helpers/harness.js';
import { findChrome, openBrowser } from './helpers/browser.js';

const tmp = tempDir('hacking-test');
process.env.KANDI_DATA_DIR = path.join(tmp, 'own-data'); // for the parts that are used directly
const { customArgs } = await import('../server/encode.js');
const { DEFAULTS, fromSaved } = await import('../server/config.js');
const { AddonFiles, readAddon } = await import('../server/addon-files.js');
const { newestApp, newsFrom, tidyUpdate } = await import('../server/app-update.js');
const { download, get, newest } = await import('../server/updates.js');
const { quoteArg } = await import('../server/platform.js');
const { eventNumber, fileSafe, isReserved } = await import('../public/js/time.js');
const { parseLineup } = await import('../public/js/lineup.js');
const { troubleIn } = await import('../public/js/trouble.js');
const { isOwnPage, mayOpen } = await import('../desktop/logic.mjs');
after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

const desktop = () => null; // never the system's own windows
const folder = (name) => { const dir = path.join(tmp, name); fs.mkdirSync(dir, { recursive: true }); return dir; };
/** A stand-in for a tool that says something a site made up. */
const tool = (name, js) => { const file = path.join(folder('tools'), `${name}.mjs`); fs.writeFileSync(file, js); return file; };
const says = (name, text) => tool(name, `process.stdout.write(${JSON.stringify(`${text}\n`)});`);
const ODD = [null, 5, 'x', {}, [], [null], [5], { toString: 1 }, true, '\0', '../..'];

// ---- something that runs ----------------------------------------------------------

const TRICKS = ['x" & echo HACKED & "', 'x" | echo HACKED "', '%CMDCMDLINE% & echo HACKED', '%PATH%', 'x\\" & echo HACKED & "', 'x\r\necho HACKED\r\n', 'x\\', "x'; echo HACKED; '", '$(echo HACKED)', '`echo HACKED`', '^" & echo HACKED', '100% "live" \\\\'];

test('the copied commands never run anything out of a set\'s name', () => {
  // As somebody would paste them. What arrives has to be exactly the name.
  const show = path.join(folder('paste'), 'show args.mjs');
  const out = path.join(tmp, 'paste', 'args.json');
  fs.writeFileSync(show, `import fs from 'node:fs'; fs.writeFileSync(process.argv[2], JSON.stringify(process.argv.slice(3)));`);
  for (const name of TRICKS) {
    fs.rmSync(out, { force: true });
    const line = [process.execPath, show, out, `title=${name}`, 'last'].map((a) => quoteArg(a)).join(' ');
    const text = process.platform === 'win32'
      ? execFileSync('cmd.exe', ['/q', '/k'], { input: `${line}\r\nexit\r\n`, encoding: 'utf8', windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
      : execFileSync('sh', [], { input: `${line}\n`, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
    assert.doesNotMatch(text, /HACKED/, `${JSON.stringify(name)} ran`);
    assert.deepEqual(JSON.parse(fs.readFileSync(out, 'utf8')), [`title=${name.replace(/[\r\n]+/g, ' ')}`, 'last'], name);
  }
  // Keys, when they're pasted: Ctrl+U clears the line, Escape ends the paste.
  for (const platform of ['win32', 'linux', 'darwin']) assert.doesNotMatch(quoteArg('a\x15b\x1b[201~\x03\nc\td', platform), /[\x00-\x1f\x7f]/);
});

test('your own ffmpeg options can\'t reach other files, however they\'re written', () => {
  for (const o of [
    '-c:v libx264 -x264-params "du\\mp-yuv=pwned.yuv"', // ffmpeg reads \m as m: this one wrote a file
    '-c:v libx264 -x264-params "\'du\'mp-yuv=pwned.yuv"', '-c:v libx264 -x264-params "qp\\f\\ile=x"', '-c:v libx265 -x265-params "re\\con=x"', '-c:v libx265 -x265-params "c\\sv=x"', '-c:v libx265 -x265-params "film-\\grain=x"',
    '-vf eq=/brightness=secret.txt', '-vf "scale=/w=secret.txt"', '-vf "scale=w=100:/h=secret.txt"', '-vf "scale=w=100:\\/h=secret.txt"', // =/name=file reads the value from a file
    '-af "loudnorm=print_format=json:st\\ats_f\\ile=x"', '-/vf secret.txt', '-vf "[in]movie=x"', '-vf "scale=1:1,mo\\vie=x"', '-i secret.txt', '-f tee x', 'other.mp4',
  ]) assert.throws(() => customArgs(o), undefined, o);
  for (const o of ['-c:v libx264 -crf 20 -c:a copy', '-vf "scale=1280:-2,crop=iw/2:ih/2"', '-c:v libx264 -x264-params "aq-mode=3:deblock=-1,-1"', '-af "volume=0.5,afade=t=in:d=2"']) assert.ok(customArgs(o).length, o);
});

// ---- something that's lost ------------------------------------------------------------

test('an export never replaces its own recording, also not through another name of the folder', needsMedia, async () => {
  const rec = folder('rec');
  const link = path.join(tmp, 'same folder');
  makeClip(path.join(rec, 'show.mp4'), { seconds: 8 });
  fs.symlinkSync(rec, link, 'junction');
  const srv = await startServer({ config: { outputDir: rec, setsDir: link }, desktop });
  try {
    const segments = [{ name: 'Mossy', start: 0, end: 2, filename: 'show.mp4' }];
    assert.equal((await srv.api('POST', '/api/export', { source: 'show.mp4', event: 'x', overwrite: true, segments })).status, 400);
    assert.equal((await srv.api('POST', '/api/clip', { source: 'show.mp4', start: 0, length: 2, name: 'show', overwrite: true })).status, 400);
    assert.ok(Math.abs(mediaDuration(path.join(rec, 'show.mp4')) - 8) < 0.5, 'all of it is still there');
    const { status, json } = await srv.api('POST', '/api/export', { source: 'show.mp4', event: 'x', segments: [{ ...segments[0], filename: 'mossy.mp4' }] });
    assert.equal(status, 200, 'another name is fine');
    await srv.waitJobs(json.map((j) => j.id));
  } finally { await srv.stop(); fs.unlinkSync(link); }
});

// ---- something that stops the app --------------------------------------------------------

test('whatever yt-dlp says about a link, the server keeps running', async () => {
  const lines = ['null', '5', '"x"', '[]', '{"title":"x"}\n{"formats":[null,5,{"height":{"a":1}}]}', '{"title":{"toString":1}}\n{"formats":[]}', '{"title":"x","duration":"a"}\n{"formats":"abc"}', `{"title":"${'t'.repeat(1e6)}"}`];
  await Promise.all(lines.map(async (text, i) => {
    const srv = await startServer({ config: { outputDir: folder(`yt-${i}`), ytdlpPath: says(`yt-${i}`, text) }, desktop });
    try {
      const { status } = await srv.api('POST', '/api/capture/start', { event: 'x', channelUrl: 'https://www.youtube.com/watch?v=x', choose: true });
      assert.ok([200, 400].includes(status), `${text.slice(0, 60)}: ${status}`);
      const { text: state } = await srv.api('GET', '/api/state');
      assert.ok(state.length < 100000, 'and a title isn\'t a book');
    } finally { await srv.stop(); }
  }));
});

test('whatever streamlink says about a channel on the watch list, the server keeps running', async () => {
  const lines = ['null', '5', '{"error":{"toString":1}}', '{"streams":{"best":1},"metadata":{"title":{"toString":1}}}', '{"streams":"x","metadata":5}'];
  await Promise.all(lines.map(async (text, i) => {
    const srv = await startServer({ config: { outputDir: folder(`sl-${i}`), streamlinkPath: says(`sl-${i}`, text) }, desktop, env: { KANDI_WATCH_SECONDS: '1' } });
    try {
      await srv.api('PUT', '/api/config', { watch: { on: true, list: [{ name: 'a', url: 'https://example.com/a', tool: 'streamlink' }] } });
      await srv.waitFor(async () => (await srv.state()).watching[0]?.checkedAt, { what: `the check (${text})` });
      assert.equal((await srv.api('GET', '/api/state')).status, 200);
    } finally { await srv.stop(); }
  }));
});

test('a tool that floods its log doesn\'t hold the app up', async () => {
  const flood = tool('flood', `let n = 0; const more = () => { while (n < 40) { n++; if (!process.stderr.write('x'.repeat(1 << 20))) return process.stderr.once('drain', more); } }; more(); setTimeout(() => {}, 60000);`);
  const srv = await startServer({ config: { outputDir: folder('flood'), streamlinkPath: flood }, desktop });
  try {
    assert.equal((await srv.api('POST', '/api/capture/start', { event: 'x', channelUrl: 'https://example.com/a' })).status, 200);
    await sleep(1500);
    const { text } = await srv.api('GET', '/api/state');
    assert.ok(text.length < 1e6, `${text.length} characters`); // it was over 5 million, and 44 seconds
  } finally { await srv.stop(); }
});

test('damaged files in the settings folder stop nothing', needsMedia, async () => {
  const rec = folder('damaged');
  makeClip(path.join(rec, 'a.mp4'), { seconds: 2 });
  const key = (name) => { const f = path.join(rec, name); return process.platform === 'linux' ? f : f.toLowerCase(); };
  const all = ['null', '5', '[]', '{', '{"segments":5,"event":{"toString":1}}', '{"segments":{"a":1}}', '{"segments":[null,5,{"name":{"toString":1},"start":{"toString":1}},{"name":"Mossy","start":0,"end":1,"filename":"m.mp4"}]}',
    JSON.stringify({ [key('a')]: { startedAt: 1, drops: [null, 5, 'x'] }, [key('a.mp4')]: { name: { a: 1 }, from: { path: { a: 1 } } }, b: { name: 5, from: 5 }, work: 5 })];
  await Promise.all(all.map(async (bad) => {
    const files = Object.fromEntries(['projects/a.mp4.json', 'recordings.json', 'copies.json', 'app-update.json', 'layout.json', 'cache/about.json'].map((f) => [f, bad]));
    const srv = await startServer({ config: { outputDir: rec }, desktop, files });
    try {
      for (const url of ['/api/state', '/api/files', '/api/about?file=a.mp4', '/api/project?source=a.mp4', '/api/recording?file=a.mp4']) {
        const { status, text } = await srv.api('GET', url);
        assert.equal(status, 200, `${url} with ${bad}: ${text}`);
      }
    } finally { await srv.stop(); }
  }));
});

test('settings with anything in them become settings the app can use', () => {
  const kind = (v) => (v === null ? 'null' : Array.isArray(v) ? 'list' : typeof v);
  for (const key of Object.keys(DEFAULTS)) {
    for (const odd of ODD) {
      let cfg;
      try { cfg = fromSaved({ presets: [{ name: 'P', settings: {} }], preset: 'P', outputDir: tmp, [key]: structuredClone(odd) }); } catch (err) { assert.fail(`${key} = ${JSON.stringify(odd)}: ${err.message}`); }
      for (const [k, usual] of Object.entries(DEFAULTS)) assert.equal(kind(cfg[k]), kind(usual), `${k}, after ${key} = ${JSON.stringify(odd)}`);
      assert.ok(cfg.presets.every((p) => typeof p.name === 'string' && kind(p.settings) === 'object'));
    }
  }
  for (const odd of ODD) for (const p of [odd, { name: odd, settings: {} }, { name: 'q', settings: odd }]) assert.ok(fromSaved({ presets: [p] }).presets.every((x) => typeof x.name === 'string'), JSON.stringify(p));
});

test('long nonsense is read quickly', () => {
  const N = 60000;
  const quick = (what, fn) => { const from = performance.now(); fn(); const ms = performance.now() - from; assert.ok(ms < 1000, `${what} took ${Math.round(ms)} ms`); };
  for (const s of ['<', '[', '![a](', '*', ' *a', ' ', '1', '1:', '. ', '-', '(', '"', '_']) {
    const long = `x${s.repeat(N / s.length)}x`;
    quick(`release notes: ${s}`, () => newsFrom(`- ${long}`));
    quick(`a name: ${s}`, () => { fileSafe(long); eventNumber(long); });
    quick(`a lineup: ${s}`, () => parseLineup(long));
    quick(`an error: ${s}`, () => troubleIn(`error: ${long}`));
  }
});

// ---- names and archives ---------------------------------------------------------------

test('no name is one that Windows keeps for itself', () => {
  for (const name of ['CON', 'nul.mp4', 'COM1.x', 'COM¹', 'lpt².mp4', 'CONIN$', 'conout$.txt', 'NUL .x', 'aux ']) {
    assert.ok(isReserved(name), name);
    assert.ok(fileSafe(name).startsWith('_'), name);
  }
  for (const name of ['Console', 'Common', 'COM', 'COM10', 'nullify.mp4', 'Auxiliary']) assert.equal(fileSafe(name), name);
});

/** A .zip with exactly these names in it, also ones no program would write. */
function zipOf(files) {
  const [heads, index] = [[], []];
  let at = 0;
  for (const { name, data = 'x', mode = 0o100644, size } of files) {
    const [n, body] = [Buffer.from(name), Buffer.from(data)];
    const packed = zlib.deflateRawSync(body);
    const [h, c] = [Buffer.alloc(30), Buffer.alloc(46)];
    h.writeUInt32LE(0x04034b50); h.writeUInt16LE(8, 8); h.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50); c.writeUInt16LE(8, 10); c.writeUInt32LE(zlib.crc32(body), 16); c.writeUInt32LE(packed.length, 20); c.writeUInt32LE(size ?? body.length, 24);
    c.writeUInt16LE(n.length, 28); c.writeUInt32LE((mode << 16) >>> 0, 38); c.writeUInt32LE(at, 42);
    heads.push(h, n, packed); index.push(c, n);
    at += 30 + n.length + packed.length;
  }
  const [dir, end] = [Buffer.concat(index), Buffer.alloc(22)];
  end.writeUInt32LE(0x06054b50); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...heads, dir, end]);
}

test('an add-on\'s .zip can\'t put anything outside its own folder, or fill the disk', () => {
  const zip = path.join(folder('zips'), 'evil.zip');
  const main = { name: 'addon.mjs', data: 'export const api = 1;' };
  const refused = (what, ...files) => { fs.writeFileSync(zip, zipOf([main, ...files])); assert.throws(() => readAddon(zip), (err) => err.status === 400, what); };
  for (const name of ['../x', '..\\x', '/x', 'C:\\x', 'a/../../x', 'a:b', 'NUL', 'nul .txt', 'COM¹', 'CONIN$', 'a.', '.', 'aux/x', 'x\0y', 'ADDON.MJS']) refused(JSON.stringify(name), { name });
  refused('a link', { name: 'l', data: '../..', mode: 0o120777 });
  refused('a bomb', { name: 'b', data: Buffer.alloc(110e6) });
  refused('a bomb that says it\'s small', { name: 'b', data: Buffer.alloc(20e6), size: 10 });
  // These only turn out to be impossible while they're written.
  const home = path.join(tmp, 'zips', 'home');
  const files = new AddonFiles({ home, loaded: [], off: () => [], setOff: () => {} });
  for (const bad of [[{ name: 'a' }, { name: 'a/b' }], [{ name: 'l'.repeat(400) }]]) {
    fs.writeFileSync(zip, zipOf([main, ...bad]));
    assert.throws(() => files.add(zip), (err) => err.status === 400);
    assert.deepEqual(fs.readdirSync(home), [], 'nothing half-done stays');
  }
});

// ---- updates ----------------------------------------------------------------------------

test('a site that answers nonsense, or never stops sending, gives an error and no update', async () => {
  let answer;
  const site = http.createServer((req, res) => answer(req, res));
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  const at = `http://127.0.0.1:${site.address().port}`;
  const sites = { api: at, web: at, github: at, pypi: at, mac: at };
  const plain = (err) => !(err instanceof TypeError);
  try {
    for (const body of [null, 5, [], { tag_name: 'v../../x' }, { tag_name: { a: 1 } }, { tag_name: 'v9.9', assets: 'x' }, { tag_name: 'v9.9', assets: [null, 5] }]) {
      answer = (req, res) => res.end(JSON.stringify(body));
      const found = await newestApp({ current: '4.0', platform: 'win32', arch: 'x64', sites }).catch((err) => { assert.ok(plain(err), `${JSON.stringify(body)}: ${err.message}`); return null; });
      assert.equal(found?.file ?? null, null);
      for (const name of ['streamlink', 'ffmpeg']) await assert.rejects(newest(name, { platform: 'win32', arch: 'x64', sites }), plain, `${name} ${JSON.stringify(body)}`);
    }
    // A file of "10 bytes".
    let sent = 0;
    answer = (req, res) => { const block = Buffer.alloc(1 << 20); const more = () => { while (sent < 150e6 && !res.destroyed) { sent += block.length; if (!res.write(block)) return res.once('drain', more); } res.end(); }; more(); };
    const to = path.join(tmp, 'endless');
    await assert.rejects(download({ name: 'a.zip', url: `${at}/a`, sha256: '0', size: 10 }, to, () => {}), /much larger/);
    assert.ok(fs.statSync(to).size < 110e6);
  } finally { site.closeAllConnections(); site.close(); }
  for (const url of ['http://example.invalid/a', 'file:///x', 'ftp://example.invalid/a']) await assert.rejects(get(url), /safe address/, url);
});

test('cleaning up after an update only takes its own work folder', () => {
  // Everything here is made for this test, and nothing in it may go but the last one.
  const dir = folder('update');
  const [app, other, elsewhere, own] = ['app', 'other', path.join('deep', '.kandicut-update-x'), '.kandicut-update-x'].map((n) => { const d = path.join(dir, n); fs.mkdirSync(d, { recursive: true }); return d; });
  const state = path.join(dir, 'app-update.json');
  for (const work of [app, other, dir, elsewhere, path.join(own, '..', 'other'), 5, {}, null]) {
    fs.writeFileSync(state, JSON.stringify({ work }));
    tidyUpdate(state, app);
    for (const d of [app, other, elsewhere, own]) assert.ok(fs.existsSync(d), `${JSON.stringify(work)} took ${d}`);
  }
  fs.writeFileSync(state, JSON.stringify({ work: own }));
  assert.equal(tidyUpdate(state, app), true);
  assert.ok(!fs.existsSync(own) && fs.existsSync(app));
});

// ---- the server and the window ------------------------------------------------------------

test('odd requests, straight to the port, get an answer and nothing else', async () => {
  const srv = await startServer({ config: { outputDir: folder('odd') }, desktop });
  fs.writeFileSync(path.join(tmp, 'outside.mp4'), 'SECRET');
  const ask = (line, more = `Host: localhost:${srv.port}\r\n`) => new Promise((resolve) => {
    let text = '';
    const s = net.connect(srv.port, '127.0.0.1', () => s.write(`${line} HTTP/1.1\r\n${more}Connection: close\r\n\r\n`));
    s.on('data', (c) => { text += c; }).on('close', () => resolve({ status: Number(text.split(' ')[1]), text })).on('error', () => resolve({ status: 0, text }));
    setTimeout(() => s.destroy(), 5000).unref();
  });
  try {
    for (const url of ['//', '/media/%2e%2e%2foutside.mp4', '/media/..%5coutside.mp4', '/media/outside.mp4::$DATA', '/media/%00.mp4', '/js/..%2f..%2fserver/index.js', '/js/..%5c..%5cpackage.json', '/%2e%2e/package.json', '///..//..//package.json', '/addons/x/..%2f..%2fdata', '/__proto__', '/%']) {
      const { status, text } = await ask(`GET ${url}`);
      assert.ok(status >= 400 && status < 500, `${url}: ${status}`);
      assert.doesNotMatch(text, /SECRET|"name": "kandicut"|createServer/, url);
    }
    for (const method of ['OPTIONS', 'TRACE', 'DELETE', 'PATCH', 'PROPFIND']) assert.equal((await ask(`${method} /api/state`)).status, 415, method);
    assert.equal((await ask('GET /api/state', `Host: evil.test\r\nHost: localhost:${srv.port}\r\n`)).status, 403, 'two hosts');
    assert.equal((await ask(`GET http://localhost:${srv.port}/api/state`, `Host: localhost:${srv.port}\r\nSec-Fetch-Site: cross-site\r\nSec-Fetch-Mode: navigate\r\n`)).status, 403, 'a whole address');
    const many = Array.from({ length: 300 }, () => { const s = net.connect(srv.port, '127.0.0.1'); s.on('error', () => {}); s.write(`GET /api/events HTTP/1.1\r\nHost: localhost:${srv.port}\r\n\r\n`); return s; });
    await sleep(500);
    assert.equal((await srv.api('GET', '/api/state')).status, 200, 'with 300 others listening');
    for (const s of many) s.destroy();
  } finally { await srv.stop(); }
});

test('the window stays on its own page and hands out only links to the web', () => {
  const page = 'http://localhost:4545/';
  for (const url of ['http://localhost:4545@evil.test/', 'http://localhost:4545.evil.test/', 'https://localhost:4545/', 'http://127.0.0.1:4545/', 'file:///C:/x.exe', 'javascript:alert(1)', 'data:text/html,x', '\\\\evil\\x']) assert.equal(isOwnPage(url, page), false, url);
  for (const url of ['file:///C:/x.exe', 'javascript:alert(1)', 'data:text/html,x', 'ms-settings:x', 'mailto:x@example.com', 'search-ms:x', '\\\\evil\\x', '']) assert.equal(mayOpen(url, '4.0'), false, url);
});

test('text from a stream, a tool or a file is only ever text in the page', findChrome() ? {} : { skip: 'needs Chrome' }, async () => {
  const rec = folder('page');
  fs.writeFileSync(path.join(rec, 'show.mp4'), 'x');
  const srv = await startServer({ config: { outputDir: rec }, desktop });
  const page = await openBrowser();
  const now = Date.now();
  const capture = (id, status, tool) => ({ id, stage: 's', event: 'e', convert: true, tool, url: 'https://example.com/x', retrySeconds: 5, status, startAt: now + 9e5, stopAt: now + 9e6, file: 'f.ts', path: 'f.ts', startedAt: now, recordingSince: now, bytes: 5e6, command: 'c', log: ['l'], exitCode: 1, drops: [{ at: now, bytes: 5, seconds: 9 }], reconnectUntil: now + 9e4, trouble: { text: 't', fix: true, at: now } });
  const job = (id, status) => ({ id, type: 'cut', label: 'L', file: 'show.mp4', output: 'o', target: 't', status, progress: 0.4, command: 'c', log: ['l'], error: 'e', createdAt: now, startedAt: now, endedAt: now });
  const more = { captures: ['recording', 'waiting', 'scheduled', 'reconnecting', 'idle'].map((s, i) => capture(i + 1, s, i % 2 ? 'yt-dlp' : 'streamlink')), jobs: ['running', 'failed', 'done', 'queued', 'canceled'].map((s, i) => job(i + 1, s)) };
  // Every answer of the server comes with a tag behind each text.
  await page.initScript(`(() => {
    const bad = ${JSON.stringify('"\'><i class=hacked onclick=x></i>')}, real = fetch;
    const keys = ['title', 'label', 'error', 'log', 'text', 'stage', 'event', 'url', 'command', 'file', 'path', 'body', 'note', 'why'];
    const spoil = (v, k) => typeof v === 'string' ? (keys.includes(k) ? v + bad : v) : Array.isArray(v) ? v.map((x) => spoil(x, k)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([a, b]) => [a, spoil(b, a)])) : v;
    window.fetch = async (url, o) => {
      const res = await real(url, o);
      if (!/json/.test(res.headers.get('content-type') || '')) return res;
      const json = await res.json();
      if (String(url).includes('/api/state')) {
        Object.assign(json, ${JSON.stringify(more)});
        json.config.streams = [{ stage: 'A' + bad, url: 'https://example.com/' + bad, tool: 'streamlink' }, { stage: 'B', url: 'u' + bad, tool: 'yt-dlp', multi: true }];
        json.config.captureName += bad;
        json.config.presets.push({ name: 'P' + bad, settings: { outputDir: bad, setsDir: bad, channelUrl: bad } });
      }
      window.spoiled = true;
      return new Response(JSON.stringify(spoil(json)), { status: res.status, headers: { 'Content-Type': 'application/json' } });
    };
  })()`);
  try {
    for (const view of ['capture', 'cut', 'files', 'settings']) {
      await page.goto(`${srv.url}/?${view}#${view}`); // another address each time, or it's no new page
      await page.waitFor('window.spoiled', { what: 'the answers' });
      await sleep(700);
      assert.equal(await page.evaluate(`document.querySelectorAll('.hacked').length`), 0, view);
      assert.ok(await page.evaluate(`document.body.textContent.includes('class=hacked') || [...document.querySelectorAll('input')].some((i) => i.value.includes('class=hacked'))`), `${view} shows it as text`);
    }
    assert.deepEqual(page.errors, []);
  } finally { await page.close(); await srv.stop(); }
});
