import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundledDirs, defaultFolders, expandHome, moveOldData, userDataDir } from './platform.js';
import { BEST, builtInPresets, DEFAULT_PRESET, fromVersion2, FRESH, MNL_STREAMS, oneStream, ownParts, PRESET_KEYS } from './presets.js';
import { saveJson } from './save.js';
import { cleanExtras } from '../public/js/extras.js';
import { cleanExport } from '../public/js/formats.js';
import { QUALITY_KEYS, qualityOr } from '../public/js/quality.js';
import { linkKey } from '../public/js/time.js';
import { THEMES } from '../public/js/themes.js';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// KANDI_DATA_DIR lets tests run the server with throwaway settings. A downloaded
// app (with its own tools) keeps them in the user's folder, a copy from git in data/.
/** A downloaded app has its own tools. */
export const OWN_TOOLS = bundledDirs(ROOT).length > 0;
const ownFolder = !process.env.KANDI_DATA_DIR && OWN_TOOLS;
export const DATA_DIR = process.env.KANDI_DATA_DIR ? path.resolve(process.env.KANDI_DATA_DIR) : ownFolder ? userDataDir() : path.join(ROOT, 'data');
export const PROJECTS_DIR = path.join(DATA_DIR, 'projects');
export const CACHE_DIR = path.join(DATA_DIR, 'cache');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');

export const DEFAULTS = {
  outputDir: defaultFolders().outputDir,
  setsDir: '', // where exported sets go; empty = the recordings folder
  channelUrl: '', // the first of the streams
  streams: [], // [{ stage, url, tool }]: a festival has several at once
  ...BEST, // the most to record in, for streamlink and for yt-dlp; exportAs: what sets are exported as; extras: what's added to them; watch: channels to record whenever they go live; timeZone: of set times, '' = this computer's
  retrySeconds: 30,
  captureName: '{event}',
  setTemplate: '{artist} - {event}.mp4',
  autoRemux: true,
  episodePage: false, // the Episode Page tab
  sitePath: '',
  oneStream: false, // this show only has one channel: no second stream, no YouTube
  theme: THEMES[0].id,
  notify: true, // say when a recording starts, drops, ends or fails
  appUpdates: true, // look for a new KandiCUT every hour
  skippedUpdate: '', // the version you said Never to: the bar stays quiet until there's a newer one
  laterUpdate: '', // the version you said Later to: asked again when the app is opened the next time
  size: 'normal', // of everything in the app's window: small, normal or large
  streamlinkPath: 'streamlink',
  ytdlpPath: 'yt-dlp',
  ffmpegPath: 'ffmpeg',
  ffprobePath: 'ffprobe',
  foldersConfirmed: false, // true once the folders have been saved in Settings
  preset: DEFAULT_PRESET, // the one in use; saving the settings saves them in it
  presets: builtInPresets(), // [{ name, settings }]
};

if (ownFolder) moveOldData(DATA_DIR);
for (const dir of [DATA_DIR, PROJECTS_DIR, CACHE_DIR]) fs.mkdirSync(dir, { recursive: true });

const EDITABLE = Object.keys(DEFAULTS).filter((k) => !['preset', 'presets'].includes(k));
const FOLDERS = ['outputDir', 'setsDir', 'sitePath'];
let current = withOwnTools(load());

/** A downloaded app always runs its own tools: older versions could be set to others, and nothing in Settings shows that anymore. */
export function withOwnTools(cfg, own = OWN_TOOLS) {
  if (!own) return cfg;
  const { streamlinkPath, ytdlpPath, ffmpegPath, ffprobePath } = DEFAULTS;
  return { ...cfg, streamlinkPath, ytdlpPath, ffmpegPath, ffprobePath };
}

function load() {
  let text;
  try { text = fs.readFileSync(CONFIG_FILE, 'utf8'); } catch { return structuredClone(DEFAULTS); } // a new install
  try { return fromSaved(JSON.parse(text)); } catch (err) {
    // Keep a file we can't read: the next change would write over it.
    console.error(`Couldn't read the settings (${err.message}). Starting with new ones; the old file is ${CONFIG_FILE}.broken`);
    try { fs.copyFileSync(CONFIG_FILE, `${CONFIG_FILE}.broken`); } catch { /* nothing more to do */ }
    return structuredClone(DEFAULTS);
  }
}

/**
 * Saved settings on top of the defaults. Drops settings that no longer exist,
 * and folders from another system. Settings from before 3.0 become a preset.
 */
export function fromSaved(saved) {
  if (!Array.isArray(saved.presets)) saved = fromVersion2(saved);
  const cfg = structuredClone(DEFAULTS);
  for (const key of Object.keys(DEFAULTS)) if (key in saved) cfg[key] = saved[key];
  cfg.presets = cfg.presets.filter((p) => p?.name && p.settings);
  if (!cfg.presets.some((p) => p.name === cfg.preset)) cfg.presets.push({ name: cfg.preset, settings: pick(cfg) });
  // The default one is always there, on top.
  const [any] = builtInPresets();
  cfg.presets = [cfg.presets.find((p) => p.name === any.name) || any, ...cfg.presets.filter((p) => p.name !== any.name)];
  // The Episode Page is MNL's. Settings that no longer exist go, also from the presets.
  Object.assign(cfg, ownParts(cfg.preset));
  for (const p of cfg.presets) p.settings = { ...Object.fromEntries(Object.entries(p.settings).filter(([k]) => PRESET_KEYS.includes(k))), ...ownParts(p.name) };
  cfg.streams = cleanStreams(cfg.streams, cfg.channelUrl);
  if (cfg.oneStream) setOneStream(cfg);
  for (const key of ['theme', 'skippedUpdate', 'laterUpdate', 'size', 'exportAs', 'extras', 'watch', 'timeZone', ...Object.values(QUALITY_KEYS)]) cfg[key] = clean(key, cfg[key]);
  for (const key of FOLDERS) {
    if (!cfg[key] || path.isAbsolute(cfg[key])) continue;
    cfg[key] = DEFAULTS[key]; // like C:\… on a Mac: ask for the folders again
    cfg.foldersConfirmed = false;
  }
  return cfg;
}

function setOneStream(cfg, streams = oneStream(cfg.streams)) {
  cfg.streams = streams;
  cfg.channelUrl = streams[0].url;
}

function pick(cfg) { return Object.fromEntries(PRESET_KEYS.map((k) => [k, cfg[k]])); } // a function: load() needs it before this line runs

export function getConfig() {
  return current;
}

/** The streams of a show. Always at least one row, and the first is the show's own link. */
function cleanStreams(list, channelUrl = '') {
  const rows = (Array.isArray(list) ? list : []).slice(0, 20)
    .map((s) => ({ stage: String(s?.stage ?? '').trim().slice(0, 60), url: String(s?.url ?? '').trim(), tool: s?.tool === 'yt-dlp' ? 'yt-dlp' : 'streamlink' })).filter((s) => s.stage || s.url);
  return rows.length ? rows : [{ stage: '', url: channelUrl, tool: 'streamlink' }];
}

/** Channels to watch: { on, list: [{ name, url, tool }] }. */
function cleanWatch(value) {
  const seen = new Set();
  const list = (Array.isArray(value?.list) ? value.list : []).slice(0, 20)
    .map((w) => ({ name: String(w?.name ?? '').trim().slice(0, 60), url: String(w?.url ?? '').trim().slice(0, 2000), tool: w?.tool === 'yt-dlp' ? 'yt-dlp' : 'streamlink' }))
    .filter((w) => /^https?:\/\/\S+$/i.test(w.url) && !seen.has(linkKey(w.url)) && seen.add(linkKey(w.url)));
  return { on: value?.on === true && list.length > 0, list };
}

function isZone(value) {
  if (typeof value !== 'string' || !value) return false;
  try { return Boolean(new Intl.DateTimeFormat('en-US', { timeZone: value })); } catch { return false; }
}

function clean(key, value) {
  if (key === 'streams') return cleanStreams(value);
  if (key === 'exportAs') return cleanExport(value);
  if (key === 'extras') return cleanExtras(value);
  if (key === 'watch') return cleanWatch(value);
  if (key === 'timeZone') return isZone(value) ? value : '';
  for (const [tool, k] of Object.entries(QUALITY_KEYS)) if (key === k) return qualityOr(tool, value);
  if (key === 'skippedUpdate' || key === 'laterUpdate') return /^\d+\.\d+(\.\d+)?$/.test(value) ? value : '';
  if (key === 'theme') return THEMES.some((t) => t.id === value) ? value : DEFAULTS.theme;
  if (key === 'size') return ['small', 'normal', 'large'].includes(value) ? value : DEFAULTS.size;
  if (key === 'retrySeconds') return Math.min(3600, Math.max(1, Number(value) || DEFAULTS.retrySeconds));
  if (typeof DEFAULTS[key] === 'boolean') return Boolean(value);
  if (FOLDERS.includes(key) || key.endsWith('Path')) return expandHome(value) || (FOLDERS.includes(key) ? '' : DEFAULTS[key]);
  return String(value ?? '').trim();
}

function save(next) {
  current = withOwnTools(next);
  saveJson(CONFIG_FILE, current);
  return current;
}

/** Change settings. The preset in use changes along with them. */
export function updateConfig(patch) {
  const next = { ...current };
  for (const key of EDITABLE) if (key in patch) next[key] = clean(key, patch[key]);
  if ('streams' in patch) next.channelUrl = next.streams[0].url;
  else if ('channelUrl' in patch) next.streams = [{ stage: '', tool: 'streamlink', ...current.streams[0], url: next.channelUrl }, ...current.streams.slice(1)];
  Object.assign(next, ownParts(next.preset));
  // Typing in its one box is fine; anything more goes back to its own channel.
  if (next.oneStream && 'streams' in patch) setOneStream(next);
  next.presets = current.presets.map((p) => (p.name === current.preset ? { ...p, settings: pick(next) } : p));
  return save(next);
}

// ---- presets --------------------------------------------------------------------

const fail = (message) => { throw Object.assign(new Error(message), { status: 400 }); };
const find = (name) => current.presets.find((p) => p.name === name) || fail(`There's no preset called ${name}.`);

/** Use a preset. Folders it doesn't name stay as they are. One with a single channel starts on that channel every time. */
export function usePreset(name) {
  const settings = { ...BEST, ...find(name).settings };
  const next = { ...current, preset: name };
  for (const key of PRESET_KEYS) {
    if (!(key in settings) || (FOLDERS.includes(key) && settings[key] === null)) continue;
    next[key] = clean(key, settings[key]);
  }
  Object.assign(next, ownParts(name));
  next.streams = cleanStreams(settings.streams, next.channelUrl);
  if (next.oneStream) {
    setOneStream(next, structuredClone(MNL_STREAMS));
    next.presets = current.presets.map((p) => (p.name === name ? { ...p, settings: { ...settings, streams: next.streams, channelUrl: next.channelUrl } } : p));
  }
  return save(next);
}

/** A new preset, with its own link and folders. It becomes the one in use. */
export function addPreset(name, { channelUrl = '', outputDir = current.outputDir, setsDir = current.setsDir } = {}) {
  name = String(name ?? '').trim().slice(0, 60);
  if (!name) fail('Give the preset a name.');
  if (current.presets.some((p) => p.name.toLowerCase() === name.toLowerCase())) fail(`There's already a preset called ${name}.`);
  const own = { ...structuredClone(FRESH), channelUrl: clean('channelUrl', channelUrl), outputDir: clean('outputDir', outputDir), setsDir: clean('setsDir', setsDir) };
  own.streams = cleanStreams([], own.channelUrl);
  const next = { ...current, ...own, preset: name };
  return save({ ...next, presets: [...current.presets, { name, settings: pick(next) }] });
}

export function deletePreset(name) {
  find(name);
  if (name === DEFAULT_PRESET) fail(`${name} is the default preset. It can't be deleted.`);
  const presets = current.presets.filter((p) => p.name !== name);
  save({ ...current, presets });
  return name === current.preset ? usePreset(presets[0].name) : current;
}
