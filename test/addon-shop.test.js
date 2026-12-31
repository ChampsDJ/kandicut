// Settings → Add-Ons → Available (server/addon-shop.js, scripts/package-addons.mjs): the list, getting one, a newer one, and
// everything a site could send instead.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { findChrome, openBrowser } from './helpers/browser.js';
import { ROOT, startServer, tempDir } from './helpers/harness.js';
import { ideaIssueLink, ideaLink } from '../public/js/links.js';
import { zipOf } from '../scripts/zip.mjs';
import { addonsInGit } from '../scripts/package-addons.mjs';
import { readZip } from '../server/zip.js';

const tmp = tempDir('shop');
after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
process.env.KANDI_DATA_DIR = path.join(tmp, 'data');
const { cleanList } = await import('../server/addon-shop.js');

const code = (name) => `export const api = 1; export const preset = { name: ${JSON.stringify(name)}, settings: {} };`;
const pack = (id, version, files = {}) => zipOf(Object.entries({ 'addon.mjs': code('Neon Picnic'), 'version.txt': `${version}\n`, ...files }).map(([n, t]) => ({ name: `${id}/${n}`, data: Buffer.from(t) })));
const sha = (data) => crypto.createHash('sha256').update(data).digest('hex');
const OLD = '2027-06-01T10:00', NEW = '2027-07-01T09:30';

/** A pretend GitHub: `files` by name, and what was asked for. */
async function site() {
  const files = {}, asked = [];
  const web = http.createServer((req, res) => {
    asked.push(req.url);
    const name = /^\/ChampsDJ\/kandicut\/releases\/download\/add-ons\/([\w.-]+)$/.exec(req.url)?.[1];
    if (!files[name]) return res.writeHead(404).end();
    res.end(files[name]);
  });
  await new Promise((r) => web.listen(0, '127.0.0.1', r));
  const offer = (id, zip, more = {}) => {
    files[`kandicut-add-on-${id}.zip`] = zip;
    const list = files['add-ons.json'] ? JSON.parse(files['add-ons.json']).addOns.filter((a) => a.id !== id) : [];
    files['add-ons.json'] = JSON.stringify({ addOns: [...list, { id, name: id === 'neon-picnic' ? 'Neon Picnic' : id, about: 'Three stages by the lake.', api: 1, version: OLD, size: zip.length, sha256: sha(zip), ...more }] });
  };
  return { files, asked, offer, url: `http://127.0.0.1:${web.address().port}`, stop: () => new Promise((r) => { web.closeAllConnections(); web.close(r); }) };
}

test('a .zip of ours is one that every program opens', () => {
  const files = [{ name: 'a/text.txt', data: Buffer.from('hello '.repeat(500)) }, { name: 'a/ü.bin', data: crypto.randomBytes(3000) }, { name: 'a/empty', data: Buffer.alloc(0) }];
  const file = path.join(tmp, 'ours.zip');
  fs.writeFileSync(file, zipOf(files));
  assert.deepEqual(readZip(file).map((f) => [f.name, Buffer.compare(f.data, files.find((x) => x.name === f.name).data), f.mode & 0o777]), files.map((f) => [f.name, 0, 0o644]));
  const out = path.join(tmp, 'unpacked');
  fs.mkdirSync(out);
  const [bin, args] = process.platform === 'linux' ? ['unzip', ['-q', file, '-d', out]] : [process.platform === 'win32' ? path.join(process.env.SystemRoot, 'System32', 'tar.exe') : 'tar', ['-xf', file, '-C', out]];
  execFileSync(bin, args);
  assert.equal(fs.readFileSync(path.join(out, 'a', 'text.txt'), 'utf8'), 'hello '.repeat(500));
  assert.deepEqual(zipOf(files), zipOf(files), 'the same files, the same .zip');
});

test('the downloads only have the add-ons that are in Git', () => {
  assert.deepEqual(addonsInGit(['addons/README.txt', 'addons/shared/sync.mjs', 'addons/one/addon.mjs', 'addons/one/public/page.js', 'addons/one-more/x.txt', 'addons/two/sub/addon.mjs']), { one: ['addons/one/addon.mjs', 'addons/one/public/page.js'] });
});

test('a list with nonsense in it', () => {
  for (const odd of [null, 5, 'x', [], {}, { addOns: 5 }, { addOns: {} }, { addOns: [null, 5, 'x', [], {}] }]) assert.deepEqual(cleanList(odd), []);
  const good = { id: 'neon-picnic', name: 'Neon\n Picnic', about: 'x'.repeat(999), api: 1, version: OLD, size: 5, sha256: 'a'.repeat(64) };
  const [one, ...rest] = cleanList({ addOns: [good, good, ...[{ id: '../x' }, { id: 'a'.repeat(41) }, { name: '' }, { name: 5 }, { sha256: 'x' }, { version: '9' }, { size: 0 }, { size: 2e9 }, { size: '5; x' }].map((x, i) => ({ ...good, id: `other-${i}`, ...x }))] });
  assert.deepEqual([one.name, one.about.length, rest], ['Neon Picnic', 200, []]);
});

test('getting one: only from the list, only what matches, and a newer one later', async () => {
  const web = await site();
  const zip = pack('neon-picnic', OLD, { 'pictures/x.bin': 'one' });
  web.offer('neon-picnic', zip);
  web.offer('future', pack('future', OLD), { api: 99 });
  web.offer('damaged', pack('damaged', OLD), { sha256: 'b'.repeat(64) });
  web.offer('wrong', pack('neon-picnic', OLD));
  web.offer('mine', pack('mine', NEW), { version: NEW });
  const srv = await startServer({ config: { outputDir: tmp, preset: 'Any Show', presets: [] }, files: { 'addons/mine/addon.mjs': code('Mine') }, env: { KANDI_ADDON_SITE: web.url } });
  const home = path.join(srv.dataDir, 'addons');
  const get = (id) => srv.api('POST', '/api/addons/get', { id });
  const states = (list) => Object.fromEntries(list.map((a) => [a.id, a.state]));
  try {
    assert.equal((await get('neon-picnic')).status, 404, 'nobody has looked at the list yet');
    assert.deepEqual(web.asked, [], 'and nothing goes online by itself');
    const { json } = await srv.api('GET', '/api/addons/available');
    assert.deepEqual(states(json.list), { 'neon-picnic': 'new', future: 'old', damaged: 'new', wrong: 'new' }, "one of somebody's own isn't offered, although there's one with its name");
    for (const id of ['../x', '', null, { a: 1 }, 'mine', 'nothing']) assert.equal((await get(id)).status, 404, JSON.stringify(id));
    assert.equal((await get('future')).status, 409);
    assert.match((await get('damaged')).json.error, /doesn't match its checksum/);
    await srv.api('GET', '/api/addons/available');
    assert.match((await get('wrong')).json.error, /isn't wrong/);
    assert.deepEqual(fs.readdirSync(home), ['mine'], 'nothing is left of those');

    const [a, b] = await Promise.all([get('neon-picnic'), get('neon-picnic')]);
    assert.deepEqual([a.status, b.status].sort(), [200, 409], 'one at a time');
    const { available, addonFiles } = (a.status === 200 ? a : b).json;
    assert.deepEqual([states(available.list)['neon-picnic'], available.getting, addonFiles.restart], [undefined, null, true]);
    assert.equal(fs.readFileSync(path.join(home, 'neon-picnic', 'pictures', 'x.bin'), 'utf8'), 'one');

    // Later there's a newer one. The list is asked for again after a download that didn't fit it.
    web.offer('neon-picnic', pack('neon-picnic', NEW, { 'pictures/y.bin': 'two' }), { version: NEW });
    await get('damaged');
    assert.equal(states((await srv.api('GET', '/api/addons/available')).json.list)['neon-picnic'], 'update');
    assert.equal((await get('neon-picnic')).status, 200);
    assert.deepEqual(fs.readdirSync(path.join(home, 'neon-picnic', 'pictures')), ['y.bin'], 'the old files are gone');
    assert.deepEqual(fs.readdirSync(home).sort(), ['mine', 'neon-picnic']);
    // Removed: it can be had again.
    await srv.api('POST', '/api/addons/remove', { id: 'neon-picnic' });
    assert.equal(states((await srv.api('GET', '/api/addons/available')).json.list)['neon-picnic'], 'new');
  } finally { await srv.stop(); await web.stop(); }
});

test('in Settings: no internet, then Get', findChrome() ? {} : { skip: 'needs Chrome' }, async () => {
  const web = await site();
  const srv = await startServer({ config: { outputDir: tmp, preset: 'Any Show', presets: [] }, desktop: () => null, env: { KANDI_ADDON_SITE: web.url } });
  const page = await openBrowser({ width: 1500, height: 950 });
  await page.initScript('window.kandi = new Proxy({}, { get: (_, k) => (k === "start" ? async () => ({ menus: [], size: "normal" }) : () => {}) });');
  const note = (re) => page.waitFor(`${re}.test(document.querySelector('#addon-shop-note:not([hidden])')?.textContent)`, { what: `the words ${re}` });
  try {
    await page.goto(`${srv.url}/#settings`);
    await page.waitFor("document.querySelector('#preset .name')", { what: 'the page' });
    assert.deepEqual(web.asked, [], 'only when somebody looks');
    await page.click('[data-pane="addons"]');
    await note('/answered with an error.*Try Again/s');
    // Asking for one works without the list too, and nothing opens by itself.
    await page.click('#addon-ask');
    await page.waitFor("document.querySelector('#dlg').open && document.querySelector('#dlg-title').textContent === 'Ask for an Add-On'", { what: 'the window to ask' });
    assert.deepEqual(await page.evaluate("[document.querySelector('#report-email').href, document.querySelector('#report-issue').href, document.querySelectorAll('.report .copyable').length]"), [ideaLink(), ideaIssueLink(), 1]);
    if (process.env.SHOTS) await page.screenshot(path.join(process.env.SHOTS, 'ask.png'));
    await page.click('#dlg-ok');
    web.offer('neon-picnic', pack('neon-picnic', OLD));
    web.offer('future', pack('future', OLD), { api: 99 });
    await page.click('#addon-shop-again');
    await page.waitFor("document.querySelectorAll('#addon-available li').length === 2", { what: 'the list' });
    assert.match(await page.evaluate("document.querySelector('#addon-available li').textContent"), /Neon Picnic.*by the lake\..*Get \(1 MB\)/s);
    assert.equal(await page.evaluate("document.querySelector('[data-addon-get=future]').disabled"), true);
    await page.click('[data-addon-get="neon-picnic"]');
    await page.waitFor("/neon-picnic.*On after a restart/s.test(document.querySelector('#addon-list').textContent)", { what: 'it to be there' });
    assert.equal(await page.evaluate("document.querySelector('#addon-restart-now').getClientRects().length > 0 && document.querySelectorAll('#addon-available li').length"), 1);
    await page.click('[data-addon-remove="neon-picnic"]');
    await page.waitFor("document.querySelector('#dlg').open", { what: 'the question' });
    await page.click('#dlg-ok');
    await page.waitFor("document.querySelector('[data-addon-get=\"neon-picnic\"]')", { what: 'it to be offered again' });
    assert.deepEqual(page.errors, []);
  } finally { await page.close(); await srv.stop(); await web.stop(); }
});

test('the real ones can be packed', { skip: !fs.existsSync(path.join(ROOT, '.git')) && 'not a git copy' }, async () => {
  const { packageAddons } = await import('../scripts/package-addons.mjs');
  const out = path.join(tmp, 'out');
  const list = await packageAddons(out);
  assert.equal(cleanList(JSON.parse(fs.readFileSync(path.join(out, 'add-ons.json'), 'utf8'))).length, list.length);
  assert.ok(list.length >= 5);
  const { readAddon } = await import('../server/addon-files.js');
  for (const a of list) {
    const got = readAddon(path.join(out, `kandicut-add-on-${a.id}.zip`));
    assert.equal(got.id, a.id);
    assert.ok(got.files.some((f) => f.name === 'version.txt') && !got.files.some((f) => /found\/|\.tsv$/.test(f.name)));
  }
});
