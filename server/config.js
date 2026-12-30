import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundledDirs, defaultFolders, expandHome, moveOldData, userDataDir } from './platform.js';
import { loadAddons } from './addons.js';
import { addonsFolder } from './layout.js';
import { BEST, builtInPresets, DEFAULT_PRESET, fromVersion2, FRESH, isLeftover, PRESET_KEYS } from './presets.js';
import { saveJson } from './save.js';
import { cleanExtras } from '../public/js/extras.js';
import { cleanExport } from '../public/js/formats.js';
import { QUALITY_KEYS, qualityOr } from '../public/js/quality.js';
import { linkKey, onlyTool } from '../public/js/time.js';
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

/** Extra parts for one show (addons.js). Each brings its own preset, and maybe a folder setting only that one has. */
export const ADDONS_DIR = process.env.KANDI_ADDONS_DIR || addonsFolder(ROOT); // the variable is for the tests
const isId = (id) => typeof id === 'string' && /^[a-z0-9-]+$/.test(id);
/** Which are turned off. They have to be known before the settings can be read, because add-ons have a say in those. */
function offNow() { try { return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')).addonsOff.filter(isId); } catch { return []; } }
export const ADDONS = await loadAddons(ADDONS_DIR, offNow());
const addonOf = (name) => ADDONS.find((a) => a.preset?.name === name);
/** The folder settings of add-ons: { key: what it's called }. */
export const ADDON_FOLDERS = Object.assign({}, ...ADDONS.map((a) => a.folders));
const KEYS = [...PRESET_KEYS, ...Object.keys(ADDON_FOLDERS)];
/** What a preset doesn't have: the folders of other presets' add-ons. */
const notOwn = (name) => Object.fromEntries(Object.keys(ADDON_FOLDERS).filter((k) => !(k in (addonOf(name)?.folders || {}))).map((k) => [k, '']));

/** Any Show is for no show in particular, so the links typed there are never saved: its boxes start empty. */
const forget = (name, settings) => (name === DEFAULT_PRESET ? { ...settings, channelUrl: '', streams: [] } : settings);

export const DEFAULTS = {
  outputDir: defaultFolders().outputDir,
  setsDir: '', // where exported sets go; empty = the recordings folder
  channelUrl: '', // the first of the streams
  streams: [], // [{ stage, url, tool, quality }]: a festival has several at once. Without a quality it's the one of its tool
  ...BEST, // the most to record in, for streamlink and for yt-dlp; exportAs: what sets are exported as; extras: what's added to them; watch: channels to record whenever they go live; timeZone: of set times, '' = this computer's
  retrySeconds: 30,
  captureName: '{event}',
  setTemplate: '{artist} - {event}.mp4',
  theme: THEMES[0].id,
  addonsOff: [], // the add-ons that are turned off (addon-files.js)
  notify: true, // say when a recording starts, drops, ends or fails
  appUpdates: true, // look for a new KandiCUT every hour
  skippedUpdate: '', // the version you said Never to: the bar stays quiet until there's a newer one
  laterUpdate: '', // the version you said Later to: asked again when the app is opened the next time
  panels: { sets: 0, timeline: 0 }, // Cut Sets: how wide and high you made them, in pixels; 0 = the usual
  size: 'normal', // of everything under the menu bar: small, normal or large
  resume: true, // open the app on the screen you left it on
  lastView: '', // that screen
  streamlinkPath: 'streamlink',
  ytdlpPath: 'yt-dlp',
  ffmpegPath: 'ffmpeg',
  ffprobePath: 'ffprobe',
  foldersConfirmed: false, // true once the folders have been saved in Settings
  preset: DEFAULT_PRESET, // the one in use; saving the settings saves them in it
  presets: builtInPresets(), // [{ name, settings }]
  ...Object.fromEntries(Object.keys(ADDON_FOLDERS).map((k) => [k, ''])),
};

if (ownFolder) moveOldData(DATA_DIR);
for (const dir of [DATA_DIR, PROJECTS_DIR, CACHE_DIR]) fs.mkdirSync(dir, { recursive: true });

const EDITABLE = Object.keys(DEFAULTS).filter((k) => !['preset', 'presets'].includes(k));
const FOLDERS = ['outputDir', 'setsDir', ...Object.keys(ADDON_FOLDERS)];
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

function kindOf(v) { return v === null ? 'null' : Array.isArray(v) ? 'list' : typeof v; } // a function: load() needs it before this line runs

/**
 * Saved settings on top of the defaults. Drops settings that no longer exist,
 * and folders from another system. Settings from before 3.0 become a preset.
 */
export function fromSaved(saved) {
  if (!Array.isArray(saved.presets)) saved = fromVersion2(saved);
  const cfg = structuredClone(DEFAULTS);
  for (const [key, usual] of Object.entries(DEFAULTS)) if (key in saved && kindOf(saved[key]) === kindOf(usual)) cfg[key] = saved[key]; // a damaged file can have anything
  cfg.presets = cfg.presets.filter((p) => p?.name && typeof p.name === 'string' && kindOf(p.settings) === 'object');
  if (!cfg.presets.some((p) => p.name === cfg.preset)) cfg.presets.push({ name: cfg.preset, settings: pick(cfg) });
  // The default one is always there, on top.
  const [any] = builtInPresets();
  cfg.presets = [cfg.presets.find((p) => p.name === any.name) || any, ...cfg.presets.filter((p) => p.name !== any.name)];
  // Settings of older versions go, also from the presets. Others may belong to an add-on that isn't there right now, so they stay.
  const known = (k, v) => KEYS.includes(k) || (v !== '' && !/^(ding|episodePage$|oneStream$)/.test(k));
  cfg.presets = cfg.presets.filter((p) => p.name === cfg.preset || addonOf(p.name) || !isLeftover(p));
  for (const { preset } of ADDONS) if (preset && !cfg.presets.some((p) => p.name === preset.name)) cfg.presets.push(structuredClone({ name: preset.name, settings: preset.settings }));
  // Kept with the preset while its add-on didn't work.
  for (const k of Object.keys(ADDON_FOLDERS)) if (!(k in saved)) cfg[k] = cfg.presets.find((p) => p.name === cfg.preset).settings[k] || '';
  Object.assign(cfg, notOwn(cfg.preset));
  for (const p of cfg.presets) p.settings = { ...Object.fromEntries(Object.entries(p.settings).filter(([k, v]) => known(k, v))), ...notOwn(p.name) };
  for (const p of cfg.presets) p.settings = forget(p.name, p.settings);
  Object.assign(cfg, forget(cfg.preset, cfg));
  cfg.streams = cleanStreams(cfg.streams, cfg.channelUrl);
  fix(cfg);
  for (const key of ['theme', 'addonsOff', 'skippedUpdate', 'laterUpdate', 'panels', 'size', 'exportAs', 'extras', 'watch', 'timeZone', ...Object.values(QUALITY_KEYS)]) cfg[key] = clean(key, cfg[key]);
  for (const key of FOLDERS) {
    if (!cfg[key] || path.isAbsolute(cfg[key])) continue;
    cfg[key] = DEFAULTS[key]; // like C:\… on a Mac: ask for the folders again
    cfg.foldersConfirmed = false;
  }
  return cfg;
}

/** An add-on may have a say in its own preset's settings, each time they change. `chosen`: the preset was just chosen. */
function fix(cfg, chosen = false) {
  let own = {};
  try { own = addonOf(cfg.preset)?.fix?.(structuredClone(cfg), { chosen }) || {}; } catch (err) { console.error(`The add-on of ${cfg.preset}: ${err.message}`); } // its settings stay as they are
  for (const [k, v] of Object.entries(own)) if (KEYS.includes(k)) cfg[k] = clean(k, v);
  if ('streams' in own) cfg.channelUrl = cfg.streams[0].url;
}

function pick(cfg) { return Object.fromEntries(KEYS.map((k) => [k, cfg[k]])); } // a function: load() needs it before this line runs

export function getConfig() {
  return current;
}

/** What records it: some sites only go with one of them. */
function secondsOf(value) { return Math.min(3600, Math.max(1, Math.round(Number(value)) || 30)); }
function toolOf(s) { return onlyTool(s?.url) || (s?.tool === 'yt-dlp' ? 'yt-dlp' : 'streamlink'); } // a function: load() needs it before this line runs

/** The streams of a show. Always at least one row, and the first is the show's own link. */
function cleanStreams(list, channelUrl = '') {
  const rows = (Array.isArray(list) ? list : []).slice(0, 20)
    .map((s) => ({ stage: String(s?.stage ?? '').trim().slice(0, 60), url: String(s?.url ?? '').trim(), tool: toolOf(s), ...(typeof s?.multi === 'boolean' ? { multi: s.multi } : {}), ...(typeof s?.convert === 'boolean' ? { convert: s.convert } : {}), ...(s?.fromStart === true ? { fromStart: true } : {}), ...(Number(s?.retrySeconds) > 0 ? { retrySeconds: secondsOf(s.retrySeconds) } : {}), ...(s?.quality ? { quality: qualityOr(toolOf(s), s.quality) } : {}) })).filter((s) => s.stage || s.url);
  return rows.length ? rows : [{ stage: '', url: channelUrl, tool: toolOf({ url: channelUrl }) }];
}

/** Channels to watch: { on, list: [{ name, url, tool }] }. */
function cleanWatch(value) {
  const seen = new Set();
  const list = (Array.isArray(value?.list) ? value.list : []).slice(0, 20)
    .map((w) => ({ name: String(w?.name ?? '').trim().slice(0, 60), url: String(w?.url ?? '').trim().slice(0, 2000), tool: toolOf(w) }))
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
  if (key === 'addonsOff') return Array.isArray(value) ? [...new Set(value.filter(isId))].slice(0, 200) : [];
  if (key === 'theme') return THEMES.some((t) => t.id === value) ? value : DEFAULTS.theme;
  if (key === 'panels') return Object.fromEntries(['sets', 'timeline'].map((k) => [k, Math.min(4000, Math.max(0, Math.round(Number(value?.[k])) || 0))]));
  if (key === 'size') return ['small', 'normal', 'large'].includes(value) ? value : DEFAULTS.size;
  if (key === 'lastView') return /^[a-z][a-z-]{0,29}$/.test(value) ? value : '';
  if (key === 'retrySeconds') return Math.min(3600, Math.max(1, Number(value) || DEFAULTS.retrySeconds));
  if (typeof DEFAULTS[key] === 'boolean') return Boolean(value);
  if (FOLDERS.includes(key) || key.endsWith('Path')) return expandHome(value) || (FOLDERS.includes(key) ? '' : DEFAULTS[key]);
  return String(value ?? '').trim();
}

function save(next) {
  current = withOwnTools(next);
  saveJson(CONFIG_FILE, forget(current.preset, current)); // until the app closes or another preset is chosen, they're only in memory
  return current;
}

/** Change settings. The preset in use changes along with them. */
export function updateConfig(patch) {
  const next = { ...current };
  for (const key of EDITABLE) if (key in patch) next[key] = clean(key, patch[key]);
  if ('streams' in patch) next.channelUrl = next.streams[0].url;
  else if ('channelUrl' in patch) next.streams = [{ stage: '', tool: 'streamlink', ...current.streams[0], url: next.channelUrl }, ...current.streams.slice(1)];
  Object.assign(next, notOwn(next.preset));
  fix(next);
  next.presets = current.presets.map((p) => (p.name === current.preset ? { ...p, settings: forget(p.name, { ...p.settings, ...pick(next) }) } : p));
  return save(next);
}

// ---- presets --------------------------------------------------------------------

const fail = (message) => { throw Object.assign(new Error(message), { status: 400 }); };
const find = (name) => current.presets.find((p) => p.name === name) || fail(`There's no preset called ${name}.`);

/** Use a preset. Folders it doesn't name stay as they are. */
export function usePreset(name) {
  const settings = forget(name, { ...BEST, ...find(name).settings });
  const next = { ...current, preset: name };
  for (const key of KEYS) {
    if (!(key in settings) || (FOLDERS.includes(key) && settings[key] === null)) continue;
    next[key] = clean(key, settings[key]);
  }
  Object.assign(next, notOwn(name));
  next.streams = cleanStreams(settings.streams, next.channelUrl);
  fix(next, true);
  if (addonOf(name)?.fix) next.presets = current.presets.map((p) => (p.name === name ? { ...p, settings: { ...p.settings, streams: next.streams, channelUrl: next.channelUrl } } : p));
  return save(next);
}

/** A new preset, with its own link and folders. It becomes the one in use. */
export function addPreset(name, { channelUrl = '', outputDir = current.outputDir, setsDir = current.setsDir } = {}) {
  name = String(name ?? '').trim().slice(0, 60);
  if (!name) fail('Give the preset a name.');
  if (current.presets.some((p) => p.name.toLowerCase() === name.toLowerCase())) fail(`There's already a preset called ${name}.`);
  const own = { ...structuredClone(FRESH), ...notOwn(name), channelUrl: clean('channelUrl', channelUrl), outputDir: clean('outputDir', outputDir), setsDir: clean('setsDir', setsDir) };
  own.streams = cleanStreams([], own.channelUrl);
  const next = { ...current, ...own, preset: name };
  return save({ ...next, presets: [...current.presets, { name, settings: pick(next) }] });
}

export function deletePreset(name) {
  find(name);
  if (name === DEFAULT_PRESET) fail(`${name} is the default preset. It can't be deleted.`);
  if (addonOf(name)) fail(`${name} comes with an add-on. It goes when you take that out of the add-ons folder.`);
  const presets = current.presets.filter((p) => p.name !== name);
  save({ ...current, presets });
  return name === current.preset ? usePreset(presets[0].name) : current;
}
