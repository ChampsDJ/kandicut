// Settings → Add-Ons (server/addon-files.js, public/js/addon-list.js): adding one from a .zip or a folder, off and on,
// removing, and everything that isn't an add-on or tries to get out of its folder.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { AddonFiles, idFrom, isPlainPath, readAddon } from '../server/addon-files.js';
import { ROOT, sleep, startServer, tempDir } from './helpers/harness.js';
import { findChrome, openBrowser } from './helpers/browser.js';
import { makeZip } from './helpers/zip.js';

const tmp = tempDir('addon-files');
after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
const code = (name, more = '') => `export const api = 1; export const preset = { name: '${name}', settings: { captureName: '{event}' } }; ${more}`;
let n = 0;
const zip = (entries, name = 'neon-picnic.zip') => { const dir = path.join(tmp, `z${n += 1}`); fs.mkdirSync(dir); const f = path.join(dir, name); makeZip(f, entries); return f; };
const folder = (files, name = 'neon-picnic') => { const dir = path.join(tmp, `f${n += 1}`, name); for (const [f, text] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), text); } return dir; };
const names = (from) => { const a = readAddon(from); return [a.id, a.files.map((f) => f.name).sort()]; };

test('a .zip or a folder, packed the ways people do', () => {
  const both = ['addon.mjs', 'public/page.js'];
  assert.deepEqual(names(zip([{ name: 'neon-picnic/addon.mjs', data: 'x' }, { name: 'neon-picnic/public/page.js', data: 'y' }, { name: '__MACOSX/neon-picnic/._addon.mjs', data: '' }, { name: 'neon-picnic/.DS_Store', data: '' }])), ['neon-picnic', both]);
  assert.deepEqual(names(zip([{ name: 'addon.mjs', data: 'x' }, { name: 'public/page.js', data: 'y' }], 'Neon Picnic (1).zip')), ['neon-picnic', both], 'without a folder: named after the .zip');
  assert.deepEqual(names(zip([{ name: 'neon-picnic-main/addon.mjs', data: 'x' }, { name: 'README.md', data: 'not in it' }], 'x.zip')), ['neon-picnic', ['addon.mjs']], "GitHub's");
  assert.deepEqual(names(zip([{ name: 'neon-picnic\\addon.mjs', data: 'x' }])), ['neon-picnic', ['addon.mjs']], 'old Windows programs');
  const dir = folder({ 'addon.mjs': 'x', 'public/page.js': 'y', '.git/config': 'z' });
  assert.deepEqual(names(dir), ['neon-picnic', both]);
  assert.deepEqual(names(path.dirname(dir)), ['neon-picnic', both], 'one folder too high');
  assert.deepEqual([idFrom('Café Fest.zip'), idFrom('***'), idFrom('con'), idFrom('a'.repeat(99)).length], ['caf-fest', 'add-on', 'add-on', 40]);
});

test("what isn't an add-on, or isn't honest, is refused with a reason", () => {
  const one = { name: 'x/addon.mjs', data: 'x' };
  const no = (from, why) => assert.throws(() => readAddon(from), (e) => why.test(e.message) && e.status >= 400 && e.status < 500, String(why));
  no(zip([{ name: 'x/readme.txt', data: 'x' }]), /no addon\.mjs/);
  no(folder({ 'readme.txt': 'x' }), /no addon\.mjs/);
  no(zip([one, { name: 'y/addon.mjs', data: 'x' }]), /several add-ons/);
  no(path.dirname(path.dirname(folder({ 'a/addon.mjs': 'x', 'b/addon.mjs': 'x' }, 'two/in'))), /no addon\.mjs|several/);
  no(path.join(tmp, 'nothing.zip'), /isn't there/);
  const text = path.join(tmp, 'text.zip');
  fs.writeFileSync(text, 'hello');
  no(text, /can't be read/);
  fs.writeFileSync(text, Buffer.concat([Buffer.from('PK\x05\x06', 'latin1'), Buffer.alloc(18, 255)]));
  no(text, /can't be read|too large/);
  for (const name of ['x/../../evil.mjs', 'x/a/../../../evil', 'x//a', 'x/C:/evil', 'x/a:b', 'x/con.txt', 'x/dot.', 'x/a\u0000b', 'x/..\\..\\evil']) no(zip([one, { name, data: 'x' }]), /doesn't work everywhere/);
  no(zip([one, { name: 'x/ADDON.MJS', data: 'x' }]), /doesn't work everywhere/); // the same file on Windows and a Mac
  no(zip([one, { name: 'x/link', link: '../../../settings' }]), /is a link/);
  no(zip([one, { name: 'x/big', data: 'x', size: 200 * 1024 * 1024 }]), /too large/);
  no(zip([one, { name: 'x/lies', data: Buffer.alloc(5e6), size: 10 }]), /can't be read/);
  assert.ok(isPlainPath('public/page.js') && !isPlainPath('/etc/x') && !isPlainPath(''));
});

test('a link in a folder is not followed', { skip: process.platform === 'win32' && 'needs admin rights on Windows' }, () => {
  const dir = folder({ 'addon.mjs': 'x' });
  fs.symlinkSync(ROOT, path.join(dir, 'all'));
  assert.throws(() => readAddon(dir), /is a link/);
});

test('add, replace, off, on and remove, and the list says what waits for a restart', () => {
  const home = path.join(tmp, 'home');
  let off = [];
  const start = (loaded) => new AddonFiles({ home, loaded, off: () => off, setOff: (ids) => { off = ids; } });
  const dir = folder({ 'addon.mjs': 'one', 'old.txt': 'x' });
  let a = start([]);
  assert.deepEqual(a.status(), { list: [], restart: false }, 'no folder yet is fine');
  assert.deepEqual(a.look(dir), { id: 'neon-picnic', count: 2, bytes: 4, exists: false });
  a.add(dir);
  assert.deepEqual(a.status(), { list: [{ id: 'neon-picnic', preset: '', error: '', on: true, waits: true }], restart: true });

  a = start([{ id: 'neon-picnic', preset: { name: 'Neon Picnic' } }]); // restarted
  assert.deepEqual(a.status(), { list: [{ id: 'neon-picnic', preset: 'Neon Picnic', error: '', on: true, waits: false }], restart: false });
  a.set('neon-picnic', false);
  assert.deepEqual([off, a.status().restart], [['neon-picnic'], true]);
  a.set('neon-picnic', true);
  assert.deepEqual([off, a.status().restart], [[], false], 'back as it was: nothing to restart for');

  a.set('neon-picnic', false);
  fs.writeFileSync(path.join(dir, 'addon.mjs'), 'two');
  fs.rmSync(path.join(dir, 'old.txt'));
  assert.throws(() => a.add(dir), /already an add-on/);
  a.add(dir, { replace: true });
  assert.deepEqual(fs.readdirSync(path.join(home, 'neon-picnic')), ['addon.mjs'], 'nothing of the old one is left');
  assert.equal(fs.readFileSync(path.join(home, 'neon-picnic', 'addon.mjs'), 'utf8'), 'two');
  assert.deepEqual([off, a.status().list[0].waits, fs.readdirSync(home)], [[], true, ['neon-picnic']], 'on again, and nothing else in there');

  assert.throws(() => a.add(path.join(home, 'neon-picnic'), { replace: true }), /already/, 'not onto itself');
  for (const id of ['../home', '..', '', 'nope', null, 'NEON-PICNIC/']) for (const what of [() => a.remove(id), () => a.set(id, false)]) assert.throws(what, /isn't there/, String(id));
  fs.mkdirSync(path.join(home, 'neon-picnic', '.git'));
  for (const what of [() => a.remove('neon-picnic'), () => a.add(dir, { replace: true })]) assert.throws(what, /Git repository/, "somebody's own work");
  fs.rmdirSync(path.join(home, 'neon-picnic', '.git'));
  a.remove('neon-picnic');
  assert.deepEqual([a.status(), fs.readdirSync(home)], [{ list: [], restart: true }, []], 'it still runs until the restart');

  // The power went out halfway.
  for (const d of ['.old-lost', '.new-half', '.old-done', 'done']) { fs.mkdirSync(path.join(home, d)); fs.writeFileSync(path.join(home, d, 'addon.mjs'), d); }
  start([]);
  assert.deepEqual(fs.readdirSync(home).sort(), ['done', 'lost'], 'the old one comes back');
  assert.equal(fs.readFileSync(path.join(home, 'done', 'addon.mjs'), 'utf8'), 'done');
});

test('over the server: only what was chosen in the picker, never a path somebody sends', async () => {
  const dir = folder({ 'addon.mjs': code('Neon Picnic') });
  const srv = await startServer({ config: { outputDir: tmp, preset: 'Any Show', presets: [] } });
  try {
    for (const p of [dir, '', null, { a: 1 }]) assert.equal((await srv.api('POST', '/api/addons/add', { path: p })).status, 403);
    assert.equal((await srv.api('POST', '/api/addons/restart', {})).status, 409, 'there is no window to restart');
    assert.equal((await srv.api('POST', '/api/addons/remove', { id: '..' })).status, 404);
    assert.equal((await srv.api('PUT', '/api/config', { addonsOff: ['../x', 'ok', 5, 'ok'] })).json.addonsOff.join(), 'ok');
    assert.deepEqual((await srv.state()).addonFiles, { list: [], restart: false });
  } finally { await srv.stop(); }
});

test('in Settings: add a .zip, restart, turn it off, replace it and remove it', findChrome() ? {} : { skip: 'needs Chrome' }, async () => {
  const good = zip([{ name: 'neon-picnic/addon.mjs', data: code('Neon Picnic') }]);
  const nextOne = folder({ 'addon.mjs': code('Neon Picnic', 'throw new Error("rain");') });
  const wrong = folder({ 'readme.txt': 'x' }, 'wrong');
  let chosen = null, kinds = [], restarts = 0;
  const desktop = (m) => { if (m.type === 'restart') restarts += 1; if (m.type !== 'pick') return null; kinds.push(m.kind); return chosen; };
  let config = { outputDir: tmp, preset: 'Any Show', presets: [] };
  let srv = await startServer({ config, desktop });
  const page = await openBrowser({ width: 1500, height: 950 });
  await page.initScript('window.kandi = new Proxy({}, { get: (_, k) => (k === "start" ? async () => ({ menus: [], size: "normal" }) : () => {}) });');
  const row = () => page.evaluate("document.querySelector('#addon-list')?.textContent.replace(/\\s+/g, ' ').trim()");
  const shows = (re, what) => page.waitFor(`${re}.test(document.querySelector('#addon-list').textContent)`, { what });
  const ask = (re) => page.waitFor(`document.querySelector('#dlg').open && ${re}.test(document.querySelector('#dlg-title').textContent)`, { what: `the question ${re}` });
  const open = async () => { await page.goto(`${srv.url}/?${Math.random()}#settings`); await page.waitFor("document.querySelector('#preset .name') && !document.querySelector('#tool-warn').hidden", { what: 'the page, with its warning, which pushes everything down' }); assert.equal(await page.evaluate("document.querySelector('#addons-panel').hidden"), true, 'nobody sees it for now'); await page.evaluate("document.querySelector('#addons-panel').hidden = false"); };
  /** Close it and start it again, with the same settings and add-ons. */
  const restart = async () => {
    const files = {};
    const home = path.join(srv.dataDir, 'addons');
    for (const f of fs.readdirSync(home, { recursive: true })) if (fs.statSync(path.join(home, f)).isFile()) files[`addons/${f.replaceAll('\\', '/')}`] = fs.readFileSync(path.join(home, f), 'utf8');
    config = JSON.parse(fs.readFileSync(path.join(srv.dataDir, 'config.json'), 'utf8'));
    await srv.stop();
    srv = await startServer({ config, files, desktop });
    await open();
  };
  const restartShown = () => page.evaluate("document.querySelector('#addon-restart').getClientRects().length > 0");
  try {
    await open();
    assert.deepEqual([await row(), await restartShown()], ['', false]);
    // Changed your mind, then the wrong folder.
    await page.click('#addon-add');
    await ask('/^Add an Add-On$/');
    assert.match(await page.evaluate("document.querySelector('#dlg-body').textContent"), /is a program.*somebody you trust/s);
    await page.click('#dlg-cancel');
    assert.deepEqual(kinds, []);
    chosen = wrong;
    await page.click('#addon-add');
    await ask('/^Add an Add-On$/');
    await page.click('#dlg-other');
    await page.waitFor("document.querySelector('#toasts').textContent.includes('no addon.mjs in it')", { what: 'the reason' });

    chosen = good;
    await page.click('#addon-add');
    await ask('/^Add an Add-On$/');
    await page.click('#dlg-ok');
    await ask('/^Add neon-picnic\\?$/');
    assert.equal(fs.existsSync(path.join(srv.dataDir, 'addons', 'neon-picnic')), false, 'nothing happens before you say yes');
    await page.click('#dlg-ok');
    await shows('/neon-picnic.*On after a restart/s', 'the new add-on');
    assert.deepEqual(kinds, ['folder', 'addon']);
    await page.click('#addon-restart-now');
    await srv.waitFor(async () => restarts === 1, { what: 'the window to be asked to restart' });

    await restart();
    await shows('/In use with the preset Neon Picnic/', 'it to be in use');
    assert.equal(await restartShown(), false);
    assert.deepEqual((await srv.state()).config.presets.map((p) => p.name), ['Any Show', 'Neon Picnic']);
    await page.click('[data-addon-on="neon-picnic"]');
    await shows('/Off after a restart/', 'it to be turned off');
    await restart();
    await shows('/Off/', 'it to be off');
    assert.deepEqual([await restartShown(), (await srv.state()).addons], [false, []], 'and it never ran');

    // A newer one, with a mistake in it.
    chosen = nextOne;
    await page.click('#addon-add');
    await ask('/^Add an Add-On$/');
    await page.click('#dlg-other');
    await ask('/^Replace the Add-On neon-picnic\\?$/');
    await page.click('#dlg-ok');
    await shows('/On after a restart/', 'the newer one');
    await restart();
    await shows("/Doesn't work: rain/", 'why it does not work');
    await page.click('[data-addon-remove="neon-picnic"]');
    await ask('/^Remove the Add-On neon-picnic\\?$/');
    await page.click('#dlg-ok');
    await page.waitFor("!document.querySelector('#addon-list li')", { what: 'it to be gone' });
    assert.equal(fs.existsSync(path.join(srv.dataDir, 'addons', 'neon-picnic')), false);
    await sleep(100);
    assert.deepEqual(page.errors, []);
  } finally { await page.close(); await srv.stop(); }
});
