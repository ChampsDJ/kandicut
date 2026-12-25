// Loading saved settings, including ones from an older version or another
// system. Uses a throwaway data folder.

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT, startServer, tempDir } from './helpers/harness.js';

const tmp = tempDir('config-test');
process.env.KANDI_DATA_DIR = path.join(tmp, 'data');
const { DEFAULTS, fromSaved, updateConfig, withOwnTools } = await import('../server/config.js');
const { saveJson } = await import('../server/save.js');
const { moveOldData } = await import('../server/platform.js');
after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

test('settings from 0.6.0 load, without the removed quality, encoding and ding choices', () => {
  const cfg = fromSaved({ outputDir: tmp, setsDir: tmp, quality: '720p60,720p,best', encode: { mode: 'x264', preset: 'veryfast', crf: '20' }, dingHz: 3000, foldersConfirmed: true });
  assert.deepEqual(Object.keys(cfg).sort(), Object.keys(DEFAULTS).sort());
  assert.deepEqual([cfg.outputDir, cfg.setsDir, cfg.foldersConfirmed], [tmp, tmp, false]);
  assert.equal(cfg.channelUrl, 'https://www.twitch.tv/edcdiscordmusicnight', 'missing settings are the ones version 2 had');
});

test('folders that aren\'t full paths on this system are asked for again', () => {
  const foreign = process.platform === 'win32' ? 'relative/Movies' : 'C:\\Recordings';
  const cfg = fromSaved({ outputDir: foreign, setsDir: foreign, sitePath: tmp, foldersConfirmed: true });
  assert.deepEqual([cfg.outputDir, cfg.setsDir, cfg.sitePath], [DEFAULTS.outputDir, '', tmp]);
  assert.equal(cfg.foldersConfirmed, false);
});

test('settings from version 2 become the MNL preset, with the same file names', () => {
  const cfg = fromSaved({ outputDir: tmp, setsDir: tmp, sitePath: tmp, episodeFolder: 'Vol_{ep3}', captureName: 'EDCMNL-{ep}', setTemplate: '{slug}_vol{ep}.mp4', channelUrl: 'https://x.test', foldersConfirmed: true });
  assert.deepEqual([cfg.preset, cfg.captureName, cfg.setTemplate, cfg.episodePage, cfg.sitePath], ['MNL', 'EDCMNL-{number}', '{artist_slug}_vol{number}.mp4', true, tmp]);
  assert.equal(cfg.foldersConfirmed, false, 'asks to check the Exports Folder, now that sets go exactly there');
  assert.equal(fromSaved({ setsDir: tmp, foldersConfirmed: true }).foldersConfirmed, false, 'also when the Episode Folder was never changed, so it is not in the file');
  assert.equal(fromSaved({ setsDir: tmp, episodeFolder: '', foldersConfirmed: true }).foldersConfirmed, true, 'not when sets already went straight in the folder');
  const { settings } = cfg.presets.find((p) => p.name === 'MNL');
  assert.deepEqual([settings.channelUrl, settings.outputDir, settings.sitePath], ['https://x.test', tmp, tmp], 'your own values, not the built-in ones');
  assert.deepEqual(fromSaved(JSON.parse(JSON.stringify(cfg))), cfg, 'only converted once');
});

test('only MNL keeps an Episode Page, removed settings go, and an unknown theme is the usual one', () => {
  const settings = { channelUrl: 'https://x.test', episodePage: true, sitePath: tmp, dingOn: true };
  const cfg = fromSaved({ ...settings, theme: 'neon', preset: 'Coachella', presets: [{ name: 'Coachella', settings: { ...settings } }, { name: 'MNL', settings: { ...settings } }], size: 'huge' });
  assert.deepEqual([cfg.episodePage, cfg.sitePath, cfg.theme, cfg.size, cfg.presets.map((p) => [p.name, p.settings.episodePage])], [false, '', 'dark', 'normal', [['Any Show', false], ['Coachella', false], ['MNL', true]]]);
  assert.ok(!/ding(On|Hz|Offset)/.test(JSON.stringify(cfg)), 'the ding settings of 3.1 are gone, also from the presets');
  assert.deepEqual(cfg.streams, [{ stage: '', url: 'https://x.test', tool: 'streamlink' }], 'the link of before is its first stream');
});

test('MNL saved with several streams, YouTube or no link goes back to its own channel', () => {
  const channel = 'https://www.twitch.tv/edcdiscordmusicnight';
  const read = (streams) => { const c = fromSaved({ preset: 'MNL', presets: [{ name: 'MNL', settings: {} }], channelUrl: '', streams }); return [c.oneStream, c.channelUrl, c.streams.map((s) => s.url)]; };
  for (const streams of [[], [{ url: 'https://youtu.be/x', tool: 'yt-dlp' }], [{ stage: 'A', url: 'https://a.test' }, { stage: 'B', url: 'https://b.test' }]]) assert.deepEqual(read(streams), [true, channel, [channel]]);
  assert.deepEqual(read([{ url: 'https://a.test' }]), [true, 'https://a.test', ['https://a.test']]);
});

test('the default preset is always there, on top, and keeps its own settings', () => {
  const names = (presets, preset = 'MNL') => { const c = fromSaved({ preset, presets }); return [c.preset, ...c.presets.map((p) => p.name)]; };
  const p = (name) => ({ name, settings: { channelUrl: `https://${name.length}.test` } });
  assert.deepEqual(names([p('MNL'), p('Any Show')]), ['MNL', 'Any Show', 'MNL'], 'the one in use stays in use');
  assert.deepEqual(names([p('MNL')]), ['MNL', 'Any Show', 'MNL']);
  assert.equal(fromSaved({ preset: 'MNL', presets: [p('MNL'), p('Any Show')] }).presets[0].settings.channelUrl, 'https://8.test');
});

test('settings are never half saved, and a broken file is kept', () => {
  const file = path.join(tmp, 'x.json');
  saveJson(file, { a: 1 });
  saveJson(file, { a: 2 });
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { a: 2 });
  assert.equal(fs.existsSync(`${file}.tmp`), false);
  const data = path.join(tmp, 'broken');
  fs.mkdirSync(data);
  fs.writeFileSync(path.join(data, 'config.json'), '{"outputDir": "D:');
  const run = spawnSync(process.execPath, ['--input-type=module', '-e', "const { getConfig, updateConfig } = await import('./server/config.js'); updateConfig({ dingHz: 500 }); console.log(getConfig().preset)"], { cwd: ROOT, env: { ...process.env, KANDI_DATA_DIR: data }, encoding: 'utf8' });
  assert.equal(run.stdout.trim(), 'Any Show', run.stderr);
  assert.equal(fs.readFileSync(path.join(data, 'config.json.broken'), 'utf8'), '{"outputDir": "D:');
});

test('a new install knows no show', () => {
  assert.deepEqual([DEFAULTS.preset, DEFAULTS.channelUrl, DEFAULTS.captureName, DEFAULTS.episodePage], ['Any Show', '', '{event}', false]);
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

test('a channel is on the watch list once, however it was written, and waiting between checks has a limit', () => {
  const urls = ['https://www.twitch.tv/Crux', 'https://twitch.tv/crux/', 'http://m.twitch.tv/crux', 'https://www.twitch.tv/yahir', 'javascript:alert(1)'];
  const cfg = fromSaved({ outputDir: tmp, preset: 'Any Show', presets: [], watch: { on: true, list: urls.map((url) => ({ url })) } });
  assert.deepEqual(cfg.watch.list.map((c) => c.url), [urls[0], urls[3]]);
  assert.equal(updateConfig({ retrySeconds: 9999999 }).retrySeconds, 3600, 'a timer that long would run right away');
});

test('settings whose preset is missing from the list are still read at the start', async () => {
  const srv = await startServer({ config: { preset: 'Lost Show', presets: [], outputDir: tmp } });
  try {
    const { config } = await srv.state();
    assert.deepEqual([config.outputDir, config.preset, config.presets.some((p) => p.name === 'Lost Show')], [tmp, 'Lost Show', true]);
  } finally { await srv.stop(); }
});

test('a downloaded app only runs its own tools, whatever an older version saved', () => {
  const old = fromSaved({ presets: [], ffmpegPath: '/old/ffmpeg', ffprobePath: '/old/ffprobe', streamlinkPath: '/old/streamlink', ytdlpPath: '/old/yt-dlp', theme: 'light' });
  const tools = (c) => [c.streamlinkPath, c.ytdlpPath, c.ffmpegPath, c.ffprobePath, c.theme];
  assert.deepEqual(tools(withOwnTools(old, true)), ['streamlink', 'yt-dlp', 'ffmpeg', 'ffprobe', 'light']);
  assert.deepEqual(tools(withOwnTools(old, false)), ['/old/streamlink', '/old/yt-dlp', '/old/ffmpeg', '/old/ffprobe', 'light'], 'a copy from Git keeps them');
});
