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
const { DEFAULTS, fromSaved, getConfig, updateConfig, withOwnTools } = await import('../server/config.js');
const { saveJson } = await import('../server/save.js');
const { moveOldData } = await import('../server/platform.js');
after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

test('settings from 0.6.0 load, without the removed quality, encoding and ding choices', () => {
  const cfg = fromSaved({ outputDir: tmp, setsDir: tmp, quality: '720p60,720p,best', encode: { mode: 'x264', preset: 'veryfast', crf: '20' }, dingHz: 3000, foldersConfirmed: true });
  assert.deepEqual(Object.keys(cfg).sort(), Object.keys(DEFAULTS).sort());
  assert.deepEqual([cfg.outputDir, cfg.setsDir, cfg.foldersConfirmed], [tmp, tmp, false]);
  assert.equal(cfg.preset, 'Any Show');
});

test('folders that aren\'t full paths on this system are asked for again', () => {
  const foreign = process.platform === 'win32' ? 'relative/Movies' : 'C:\\Recordings';
  const cfg = fromSaved({ outputDir: foreign, setsDir: foreign, foldersConfirmed: true });
  assert.deepEqual([cfg.outputDir, cfg.setsDir], [DEFAULTS.outputDir, '']);
  assert.equal(cfg.foldersConfirmed, false);
});

test('settings from version 2 become the default preset, with the same file names', () => {
  const cfg = fromSaved({ outputDir: tmp, setsDir: tmp, episodeFolder: 'Vol_{ep3}', captureName: 'Neon-{ep}', setTemplate: '{slug}_vol{ep}.mp4', channelUrl: 'https://x.test', foldersConfirmed: true });
  assert.deepEqual([cfg.preset, cfg.captureName, cfg.setTemplate], ['Any Show', 'Neon-{number}', '{artist_slug}_vol{number}.mp4']);
  assert.equal(cfg.foldersConfirmed, false, 'asks to check the Exports Folder, now that sets go exactly there');
  assert.equal(fromSaved({ setsDir: tmp, foldersConfirmed: true }).foldersConfirmed, false, 'also when the Episode Folder was never changed, so it is not in the file');
  assert.equal(fromSaved({ setsDir: tmp, episodeFolder: '', foldersConfirmed: true }).foldersConfirmed, true, 'not when sets already went straight in the folder');
  assert.deepEqual(cfg.presets.map((p) => [p.name, p.settings.channelUrl, p.settings.outputDir, p.settings.captureName]), [['Any Show', '', tmp, 'Neon-{number}']]);
  assert.deepEqual(fromSaved(JSON.parse(JSON.stringify(cfg))), cfg, 'only converted once');
});

test('settings from 3.10 keep what was chosen, without what 4.0 no longer has', () => {
  const show = { channelUrl: 'https://www.twitch.tv/neonpicnic', streams: [{ stage: 'Main', url: 'https://www.twitch.tv/neonpicnic', tool: 'streamlink' }, { stage: 'Beach', url: 'https://www.youtube.com/@beach', tool: 'yt-dlp' }], outputDir: tmp, setsDir: tmp, captureName: '{event}', setTemplate: '{artist}.mp4', autoRemux: true, streamQuality: '720',
    extras: { details: true, cover: '', level: true, fadeIn: 2, fadeOut: 0, oneFile: true } };
  const cfg = fromSaved({ ...show, preset: 'Neon Picnic', presets: [{ name: 'Any Show', settings: { outputDir: tmp, autoRemux: false } }, { name: 'Neon Picnic', settings: show }], theme: 'peach', size: 'large', foldersConfirmed: true });
  assert.deepEqual([cfg.preset, cfg.theme, cfg.size, cfg.foldersConfirmed, cfg.autoRemux, cfg.streamQuality], ['Neon Picnic', 'peach', 'large', true, true, '720'], 'no first start again, and it still converts');
  assert.deepEqual(cfg.streams, show.streams);
  assert.deepEqual(cfg.extras, { details: true, cover: '', level: true, fadeIn: 2, fadeOut: 0 });
  assert.equal(cfg.presets.find((p) => p.name === 'Any Show').settings.autoRemux, false);
  assert.deepEqual([cfg.resume, cfg.lastView, cfg.panels], [true, '', { sets: 0, timeline: 0 }]);
});

test('Any Show never keeps a link, and other presets do', async () => {
  const link = { channelUrl: 'https://old.test/x', streams: [{ stage: 'Stage 1', url: 'https://old.test/x', tool: 'streamlink' }, { stage: '', url: 'https://old.test/y', tool: 'yt-dlp' }] };
  const presets = [{ name: 'Any Show', settings: { ...link } }, { name: 'Mine', settings: { ...link } }];
  const srv = await startServer({ config: { outputDir: tmp, preset: 'Any Show', ...link, presets } });
  const now = async () => { const { channelUrl, streams } = (await srv.state()).config; return [channelUrl, streams.map((s) => s.url)]; };
  const file = () => fs.readFileSync(path.join(srv.dataDir, 'config.json'), 'utf8');
  try {
    assert.deepEqual(await now(), ['', ['']], 'one saved by an older version is gone');
    await srv.api('PUT', '/api/config', { streams: [{ stage: '', url: 'https://typed.test', tool: 'streamlink' }] });
    assert.deepEqual(await now(), ['https://typed.test', ['https://typed.test']], 'it stays while you work with it');
    assert.doesNotMatch(file(), /typed\.test/, 'but is never written down');
    await srv.api('POST', '/api/preset', { action: 'use', name: 'Mine' });
    assert.deepEqual(await now(), ['https://old.test/x', ['https://old.test/x', 'https://old.test/y']]);
    await srv.api('POST', '/api/preset', { action: 'use', name: 'Any Show' });
    assert.deepEqual(await now(), ['', ['']]);
  } finally { await srv.stop(); }
});

test('removed settings go, and an unknown theme is the usual one', () => {
  const settings = { channelUrl: 'https://x.test', dingOn: true, episodePage: true };
  const cfg = fromSaved({ ...settings, theme: 'neon', preset: 'Coachella', presets: [{ name: 'Coachella', settings: { ...settings } }], size: 'huge' });
  assert.deepEqual([cfg.theme, cfg.size, cfg.presets.map((p) => p.name)], ['dark', 'normal', ['Any Show', 'Coachella']]);
  assert.ok(!/ding(On|Hz|Offset)|episodePage/.test(JSON.stringify(cfg)), 'the settings of older versions are gone, also from the presets');
  assert.deepEqual(cfg.streams, [{ stage: '', url: 'https://x.test', tool: 'streamlink' }], 'the link of before is its first stream');
});

test('the preset that came with versions before 3.5 goes, unless it was used', () => {
  const old = (more = {}) => ({ name: 'Old Show', settings: { channelUrl: 'https://old.test', captureName: 'Old-{number}', oneStream: true, episodePage: true, ...more } });
  const names = (preset, ...presets) => fromSaved({ preset, presets }).presets.map((p) => p.name);
  assert.deepEqual(names('Any Show', old()), ['Any Show']);
  assert.deepEqual(names('Any Show', old({ outputDir: tmp })), ['Any Show', 'Old Show'], 'it has folders of its own, so somebody used it');
  assert.deepEqual(names('Old Show', old()), ['Any Show', 'Old Show'], 'and the one in use always stays');
  assert.deepEqual(names('Any Show', { name: 'Mine', settings: {} }), ['Any Show', 'Mine']);
});

test('the default preset is always there, on top, and keeps its own settings', () => {
  const names = (presets, preset = 'Neon Picnic') => { const c = fromSaved({ preset, presets }); return [c.preset, ...c.presets.map((p) => p.name)]; };
  const p = (name) => ({ name, settings: { channelUrl: `https://${name.length}.test` } });
  assert.deepEqual(names([p('Neon Picnic'), p('Any Show')]), ['Neon Picnic', 'Any Show', 'Neon Picnic'], 'the one in use stays in use');
  assert.deepEqual(names([p('Neon Picnic')]), ['Neon Picnic', 'Any Show', 'Neon Picnic']);
  assert.equal(fromSaved({ preset: 'Neon Picnic', presets: [p('Neon Picnic'), p('Any Show')] }).presets[0].settings.channelUrl, '', 'but no link');
});

test('the screen the app was left on, and the quality of each stream, are only what they can be', () => {
  const had = getConfig();
  const lastView = (v) => updateConfig({ lastView: v }).lastView;
  assert.deepEqual(['files', 'episode', 'x"><b>', '', 5].map(lastView), ['files', 'episode', '', '', '']);
  const { streams } = updateConfig({ streams: [{ url: 'https://x.example/a', quality: '720' }, { url: 'https://x.example/b', quality: 'huge' }, { url: 'https://x.example/c' }] });
  assert.deepEqual(streams.map((s) => s.quality), ['720', 'best', undefined]);
  const wrong = updateConfig({ streams: [{ url: 'https://www.twitch.tv/mossy', tool: 'yt-dlp', quality: '1440', multi: true }, { url: 'https://youtu.be/abc', tool: 'streamlink', multi: 'yes' }] }).streams;
  assert.deepEqual(wrong.map((s) => [s.tool, s.quality, s.multi]), [['streamlink', 'best', true], ['yt-dlp', undefined, undefined]], 'each with the tool that goes with it');
  updateConfig({ lastView: had.lastView, streams: had.streams });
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
  assert.deepEqual([DEFAULTS.preset, DEFAULTS.channelUrl, DEFAULTS.captureName, DEFAULTS.presets.length], ['Any Show', '', '{event}', 1]);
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
  const urls = ['https://www.twitch.tv/Mossy', 'https://twitch.tv/mossy/', 'http://m.twitch.tv/mossy', 'https://www.twitch.tv/solara', 'javascript:alert(1)'];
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
