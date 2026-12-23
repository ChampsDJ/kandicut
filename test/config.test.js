// Loading saved settings, including ones from an older version or another
// system. Uses a throwaway data folder.

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { tempDir } from './helpers/harness.js';

const tmp = tempDir('config-test');
process.env.KANDI_DATA_DIR = path.join(tmp, 'data');
const { DEFAULTS, fromSaved } = await import('../server/config.js');
const { moveOldData } = await import('../server/platform.js');
after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

test('settings from 0.6.0 load, without the removed quality and encoding choices', () => {
  const cfg = fromSaved({ outputDir: tmp, setsDir: tmp, quality: '720p60,720p,best', encode: { mode: 'x264', preset: 'veryfast', crf: '20' }, dingHz: 3000, foldersConfirmed: true });
  assert.deepEqual(Object.keys(cfg).sort(), Object.keys(DEFAULTS).sort());
  assert.deepEqual([cfg.outputDir, cfg.setsDir, cfg.dingHz, cfg.foldersConfirmed], [tmp, tmp, 3000, false]);
  assert.equal(cfg.channelUrl, 'https://www.twitch.tv/edcdiscordmusicnight', 'missing settings are the ones version 2 had');
});

test('folders that aren\'t full paths on this system are asked for again', () => {
  const foreign = process.platform === 'win32' ? 'relative/Movies' : 'C:\\streamlink-output';
  const cfg = fromSaved({ outputDir: foreign, setsDir: foreign, sitePath: tmp, foldersConfirmed: true });
  assert.deepEqual([cfg.outputDir, cfg.setsDir, cfg.sitePath], [DEFAULTS.outputDir, '', tmp]);
  assert.equal(cfg.foldersConfirmed, false);
});

test('settings from version 2 become the MNL preset, with the same file names', () => {
  const cfg = fromSaved({ outputDir: tmp, setsDir: tmp, sitePath: tmp, episodeFolder: 'Vol_{ep3}', captureName: 'EDCMNL-{ep}', setTemplate: '{slug}_vol{ep}.mp4', channelUrl: 'https://x.test', foldersConfirmed: true });
  assert.deepEqual([cfg.preset, cfg.captureName, cfg.setTemplate, cfg.dingOn, cfg.dingHz, cfg.episodePage, cfg.sitePath], ['MNL', 'EDCMNL-{number}', '{artist_slug}_vol{number}.mp4', true, 3150, true, tmp]);
  assert.equal(cfg.foldersConfirmed, false, 'asks to check the Exports Folder, now that sets go exactly there');
  assert.equal(fromSaved({ setsDir: tmp, foldersConfirmed: true }).foldersConfirmed, false, 'also when the Episode Folder was never changed, so it is not in the file');
  assert.equal(fromSaved({ setsDir: tmp, episodeFolder: '', foldersConfirmed: true }).foldersConfirmed, true, 'not when sets already went straight in the folder');
  const { settings } = cfg.presets.find((p) => p.name === 'MNL');
  assert.deepEqual([settings.channelUrl, settings.outputDir, settings.sitePath], ['https://x.test', tmp, tmp], 'your own values, not the built-in ones');
  assert.deepEqual(fromSaved(JSON.parse(JSON.stringify(cfg))), cfg, 'only converted once');
});

test('only MNL keeps an Episode Page, and an unknown theme is the usual one', () => {
  const settings = { channelUrl: 'https://x.test', episodePage: true, sitePath: tmp };
  const cfg = fromSaved({ ...settings, theme: 'neon', preset: 'Coachella', presets: [{ name: 'Coachella', settings: { ...settings } }, { name: 'MNL', settings: { ...settings } }] });
  assert.deepEqual([cfg.episodePage, cfg.sitePath, cfg.theme, cfg.presets.map((p) => p.settings.episodePage)], [false, '', 'dark', [false, true]]);
  assert.deepEqual(cfg.streams, [{ stage: '', url: 'https://x.test' }], 'the link of before is its first stream');
});

test('a new install knows no show', () => {
  assert.deepEqual([DEFAULTS.preset, DEFAULTS.channelUrl, DEFAULTS.captureName, DEFAULTS.dingOn, DEFAULTS.episodePage], ['Any Show', '', '{event}', false, false]);
});

test('the settings folder from before the new name is copied, once', () => {
  const [old, dir] = ['mnl-vods', 'kandicut'].map((n) => path.join(tmp, 'home', n));
  fs.mkdirSync(path.join(old, 'projects'), { recursive: true });
  assert.equal(moveOldData(dir), false, 'nothing to copy');
  fs.writeFileSync(path.join(old, 'config.json'), '{"a":1}');
  fs.writeFileSync(path.join(old, 'projects', 'x.json'), 'sets');
  assert.equal(moveOldData(dir), true);
  assert.equal(fs.readFileSync(path.join(dir, 'projects', 'x.json'), 'utf8'), 'sets');
  fs.writeFileSync(path.join(dir, 'config.json'), '{"a":2}');
  assert.equal(moveOldData(dir), false);
  assert.equal(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'), '{"a":2}', 'never over newer settings');
  assert.ok(fs.existsSync(path.join(old, 'config.json')), 'the old folder stays');
});

test('no Exports Folder is a valid choice', () => {
  assert.equal(fromSaved({ outputDir: tmp, setsDir: '', foldersConfirmed: true }).foldersConfirmed, true);
});
