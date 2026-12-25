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
    await page.click('#gear');
    assert.equal(await seen('[name="roofPath"]'), false);
    await page.goto(`${srv.url}/?again#roof`);
    await page.waitFor(`document.querySelector('#preset .name')?.textContent === 'Any Show'`);
    assert.ok(await seen('#view-capture'), 'its address opens Source with another preset');
    assert.deepEqual(page.errors, []);
  } finally { await page.close(); await srv.stop(); }
});
