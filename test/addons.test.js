// Add-ons (server/addons.js, public/js/addons.js) with a made-up one: what it adds, that it only shows with its own
// preset, and that one that doesn't work takes nothing down with it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, startServer, tempDir } from './helpers/harness.js';
import { findChrome, openBrowser } from './helpers/browser.js';

const FIXTURE = path.join(ROOT, 'test', 'fixtures', 'addon');
const files = Object.fromEntries(['addon.mjs', 'public/page.js', 'public/page.css'].map((f) => [`addons/roof/${f}`, fs.readFileSync(path.join(FIXTURE, f), 'utf8')]));
files['addons/roof/package.json'] = '{"type":"module"}';
const REC = tempDir('addons');
const base = { outputDir: REC, preset: 'Any Show', presets: [] };

test('without add-ons there is only Any Show', async () => {
  const srv = await startServer({ config: base });
  try {
    const { config, addons } = await srv.state();
    assert.deepEqual([config.presets.map((p) => p.name), addons], [['Any Show'], []]);
    assert.equal((await srv.raw('/addons/roof/page.js')).status, 403);
  } finally { await srv.stop(); }
});

test('an add-on brings its preset, a folder only that one has, and its own routes', async () => {
  const srv = await startServer({ config: base, files });
  try {
    const use = async (name) => (await srv.api('POST', '/api/preset', { action: 'use', name })).json;
    const put = (patch) => srv.api('PUT', '/api/config', patch);
    assert.deepEqual((await srv.state()).config.presets.map((p) => p.name), ['Any Show', 'Rooftop Radio']);
    assert.equal((await put({ roofPath: REC })).json.roofPath, '', 'not for other presets');
    assert.equal((await use('Rooftop Radio')).captureName, 'Rooftop-{number}');
    assert.match((await put({ roofPath: 'roof' })).json.error, /The roof folder must be a full path/);
    await put({ roofPath: REC });
    assert.deepEqual((await srv.api('GET', '/api/addons/roof/folder')).json, { folder: REC });
    assert.equal((await srv.api('GET', '/api/addons/roof/picked?path=x')).status, 403);
    assert.equal((await put({ streams: [{ url: 'https://a.test' }, { url: 'https://b.test' }] })).json.channelUrl, 'https://example.com/rooftop', 'it has a say in its settings');
    assert.equal((await put({ streams: [{ url: 'https://a.test' }] })).json.channelUrl, 'https://a.test');
    assert.equal((await use('Any Show')).roofPath, '');
    const back = await use('Rooftop Radio');
    assert.deepEqual([back.roofPath, back.channelUrl], [REC, 'https://example.com/rooftop']);
    assert.match((await srv.api('POST', '/api/preset', { action: 'delete', name: 'Rooftop Radio' })).json.error, /comes with an add-on/);
    // Its page's files, and nothing else.
    assert.equal((await srv.raw('/addons/roof/page.js')).status, 200);
    for (const p of ['/addons/roof/..%2Faddon.mjs', '/addons/roof/..%5C..%5C..%5Cconfig.json', '/addons/roof/%2E%2E/%2E%2E/%2E%2E/config.json', '/addons/nope/page.js', '/addons/roof/']) assert.ok((await srv.raw(p)).status >= 400, p);
    assert.equal((await srv.raw('/api/addons/roof/folder', { host: 'evil.example' })).status, 403, 'guarded like the rest');
  } finally { await srv.stop(); }
});

/** One more add-on, as small as they get. */
const small = (name, more = '') => `export const api = 1; export const preset = { name: '${name}', settings: { captureName: '${name} {number}', channelUrl: 'https://example.com/${name}' } }; ${more}`;

test('several add-ons sit side by side, and one that is broken bothers nobody', async () => {
  const srv = await startServer({ config: base, files: {
    ...files,
    'addons/README.txt': 'not an add-on',
    'addons/empty/notes.txt': 'not one either',
    'addons/big-fest/addon.mjs': `export const api = 1; export const preset = { name: 'Big Fest', settings: { streams: ['Main', 'Forest', 'Beach', 'Tent'].map((stage) => ({ stage, url: 'https://example.com/' + stage })) } };`,
    'addons/fest-a/addon.mjs': small('Fest A', "export const folders = { aPath: 'A folder' }; export const routes = () => ({ 'GET name': () => ({ name: 'A' }) });"),
    'addons/fest-b/addon.mjs': small('Fest B', "export const folders = { bPath: 'B folder' }; export const routes = () => ({ 'GET name': () => ({ name: 'B' }) });"),
    'addons/x1-broken/addon.mjs': 'throw new Error("rain")',
    'addons/x2-default/addon.mjs': small('any show'),
    'addons/x3-double/addon.mjs': small('Fest A'),
    'addons/x4-takes/addon.mjs': small('Taker', "export const folders = { outputDir: 'mine now' };"),
    'addons/x5-too/addon.mjs': small('Too', "export const folders = { aPath: 'mine too' };"),
  } });
  try {
    const { addons, config } = await srv.state();
    assert.deepEqual(addons.filter((a) => !a.error).map((a) => a.id), ['big-fest', 'fest-a', 'fest-b', 'roof']);
    assert.deepEqual(addons.filter((a) => a.error).map((a) => a.id + ': ' + a.error), [
      'x1-broken: rain', "x2-default: there's already a preset called any show", "x3-double: there's already a preset called Fest A",
      "x4-takes: the setting outputDir is somebody else's", "x5-too: the setting aPath is somebody else's",
    ]);
    assert.deepEqual(config.presets.map((p) => p.name), ['Any Show', 'Big Fest', 'Fest A', 'Fest B', 'Rooftop Radio']);
    const use = async (name) => (await srv.api('POST', '/api/preset', { action: 'use', name })).json;
    assert.deepEqual((await use('Big Fest')).streams.map((s) => s.stage), ['Main', 'Forest', 'Beach', 'Tent'], 'four stages, ready to go');
    await use('Fest A');
    const a = (await srv.api('PUT', '/api/config', { aPath: REC, bPath: REC, roofPath: REC })).json;
    assert.deepEqual([a.aPath, a.bPath, a.roofPath], [REC, '', ''], 'each only has its own folder');
    const b = await use('Fest B');
    assert.deepEqual([b.aPath, b.bPath, b.captureName], ['', '', 'Fest B {number}']);
    assert.equal((await use('Fest A')).aPath, REC);
    for (const [id, name] of [['fest-a', 'A'], ['fest-b', 'B']]) assert.deepEqual((await srv.api('GET', `/api/addons/${id}/name`)).json, { name });
  } finally { await srv.stop(); }
});

test('the example in the tutorial works as it is written there', findChrome() ? {} : { skip: 'needs Chrome' }, async () => {
  const text = fs.readFileSync(path.join(ROOT, 'tutorials', 'add-ons.md'), 'utf8').replaceAll('\r\n', '\n');
  const [addon, page, css] = [...text.matchAll(/```(?:js|css)\n([^]*?)```/g)].map((m) => m[1]);
  const picnic = { 'addons/neon-picnic/addon.mjs': addon, 'addons/neon-picnic/public/page.js': page, 'addons/neon-picnic/public/page.css': css };
  const srv = await startServer({ config: base, files: picnic });
  const win = await openBrowser({ width: 1500, height: 900 });
  let saved;
  try {
    assert.deepEqual((await srv.state()).addons.map((a) => [a.id, a.error]), [['neon-picnic', undefined]]);
    const { json } = await srv.api('POST', '/api/preset', { action: 'use', name: 'Neon Picnic' });
    assert.deepEqual(json.streams.map((s) => [s.stage, s.tool]), [['Main Stage', 'streamlink'], ['Forest', 'streamlink'], ['Beach', 'yt-dlp']]);
    assert.equal(json.timeZone, 'America/New_York');
    await win.goto(`${srv.url}/#picnic-info`);
    await win.waitFor(`document.querySelector('#picnic-count')?.getClientRects().length && document.querySelector('#picnic-count').textContent === 'Files in the Recordings Folder: 0'`, { what: 'its tab' });
    assert.deepEqual(win.errors, []);
    saved = JSON.parse(fs.readFileSync(path.join(srv.dataDir, 'config.json'), 'utf8'));
  } finally { await win.close(); await srv.stop(); }

  // Change It Later: the copy in the settings counts, until the preset is deleted without the add-on.
  const changed = { ...picnic, 'addons/neon-picnic/addon.mjs': addon.replace("stage: 'Forest'", "stage: 'Lake'") };
  const stages = async (config, more, act) => {
    const s = await startServer({ config, files: more });
    try {
      if (act) assert.equal((await s.api('POST', '/api/preset', act)).status, 200);
      return { stages: (await s.state()).config.streams.map((x) => x.stage), saved: JSON.parse(fs.readFileSync(path.join(s.dataDir, 'config.json'), 'utf8')) };
    } finally { await s.stop(); }
  };
  const use = { action: 'use', name: 'Neon Picnic' };
  assert.deepEqual((await stages(saved, changed, use)).stages, ['Main Stage', 'Forest', 'Beach']);
  const without = await stages(saved, {}, { action: 'delete', name: 'Neon Picnic' });
  assert.deepEqual((await stages(without.saved, changed, use)).stages, ['Main Stage', 'Lake', 'Beach']);
});

test('without its add-on a preset still works, and has everything again once the add-on is back', async () => {
  const settings = { captureName: 'Rooftop-{number}', roofPath: REC, outputDir: REC };
  const srv = await startServer({ config: { ...base, preset: 'Rooftop Radio', ...settings, presets: [{ name: 'Rooftop Radio', settings }] } });
  let saved;
  try {
    await srv.api('PUT', '/api/config', { retrySeconds: 7 });
    await srv.api('POST', '/api/preset', { action: 'use', name: 'Any Show' });
    assert.equal((await srv.api('POST', '/api/preset', { action: 'use', name: 'Rooftop Radio' })).json.captureName, 'Rooftop-{number}');
    await srv.api('POST', '/api/preset', { action: 'use', name: 'Any Show' });
    saved = JSON.parse(fs.readFileSync(path.join(srv.dataDir, 'config.json'), 'utf8'));
  } finally { await srv.stop(); }
  const again = await startServer({ config: saved, files });
  try {
    const { roofPath, retrySeconds } = (await again.api('POST', '/api/preset', { action: 'use', name: 'Rooftop Radio' })).json;
    assert.deepEqual([roofPath, retrySeconds], [REC, 7]);
  } finally { await again.stop(); }
});

test('an add-on that does not work is off, says why, and its settings are kept', async () => {
  const mine = { name: 'Rooftop Radio', settings: { captureName: 'Rooftop-{number}', roofPath: REC, outputDir: REC } };
  const config = { ...base, preset: 'Rooftop Radio', presets: [mine], roofPath: REC, captureName: 'Rooftop-{number}' };
  for (const [text, why] of [['export const api = 99;', /another version/], ['nonsense(', /./], ['throw new Error("rain")', /rain/]]) {
    const srv = await startServer({ config, files: { 'addons/roof/addon.mjs': text } });
    try {
      const state = await srv.state();
      assert.match(state.addons[0].error, why);
      await srv.api('PUT', '/api/config', { retrySeconds: 5 });
      const saved = JSON.parse(fs.readFileSync(path.join(srv.dataDir, 'config.json'), 'utf8'));
      assert.deepEqual([saved.preset, saved.presets[1].settings.roofPath, saved.presets[1].settings.retrySeconds], ['Rooftop Radio', REC, 5]);
      const again = await startServer({ config: saved, files });
      try { assert.equal((await again.state()).config.roofPath, REC, 'there again once the add-on works'); } finally { await again.stop(); }
    } finally { await srv.stop(); }
  }
});

test('in the window, an add-on only shows with its own preset', findChrome() ? {} : { skip: 'needs Chrome' }, async () => {
  const srv = await startServer({ config: { ...base, preset: 'Rooftop Radio' }, files });
  const page = await openBrowser({ width: 1500, height: 900 });
  try {
    const seen = (sel) => page.evaluate(`Boolean(document.querySelector('${sel}')?.getClientRects().length)`);
    await page.goto(`${srv.url}/#roof`);
    await page.waitFor(`document.querySelector('#roof')?.textContent === 'On the roof with Rooftop Radio' && document.querySelector('#roof').getClientRects().length`, { what: 'its tab, opened by its address' });
    await page.click('#gear');
    assert.ok(await seen('[name="roofPath"]'));
    await page.type('[name="roofPath"]', REC);
    await page.click('#settings-form button[type="submit"]');
    await srv.waitFor(async () => (await srv.state()).config.roofPath === REC, { what: 'its folder to be saved' });
    await page.click('nav [data-view="roof"]');
    assert.ok(await seen('#roof'));
    await page.click('#preset');
    await page.click('#preset-menu [data-preset="Any Show"]');
    await page.waitFor(`document.querySelector('#preset .name').textContent === 'Any Show' && !document.querySelector('#view-capture').hidden`, { what: 'Source instead' });
    assert.deepEqual([await seen('.tabs [data-view="roof"]'), await seen('#roof')], [false, false]);
    // Any Show starts with empty boxes, and the add-on's preset with its own channel.
    const links = () => page.evaluate(`JSON.stringify([...document.querySelectorAll('.stream [name="channelUrl"]')].map((b) => [b.value, b.placeholder]))`).then(JSON.parse);
    const empty = [['', 'https://www.twitch.tv/…'], ['', 'https://www.youtube.com/…']];
    assert.deepEqual(await links(), empty);
    await page.type('.stream [name="channelUrl"]', 'https://www.twitch.tv/forestradio');
    await page.evaluate('document.activeElement.blur()');
    await srv.waitFor(async () => (await srv.state()).config.channelUrl.endsWith('forestradio'), { what: 'the link to be used' });
    for (const [name, first] of [['Rooftop Radio', 'https://example.com/rooftop'], ['Any Show', '']]) {
      await page.click('#preset');
      await page.click(`#preset-menu [data-preset="${name}"]`);
      await page.waitFor(`document.querySelector('#preset .name').textContent === '${name}' && document.querySelector('.stream [name="channelUrl"]').value === '${first}'`, { what: `the link of ${name}` });
    }
    assert.deepEqual(await links(), empty);
    await page.click('#gear');
    assert.equal(await seen('[name="roofPath"]'), false);
    await page.goto(`${srv.url}/?again#roof`);
    await page.waitFor(`document.querySelector('#preset .name')?.textContent === 'Any Show'`);
    assert.ok(await seen('#view-capture'), 'its address opens Source with another preset');
    assert.deepEqual(page.errors, []);
  } finally { await page.close(); await srv.stop(); }
});
