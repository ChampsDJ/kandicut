import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundledDirs, defaultFolders, expandHome, moveOldData, userDataDir } from './platform.js';
import { builtInPresets, fromVersion2, PRESET_KEYS } from './presets.js';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// KANDI_DATA_DIR lets tests run the server with throwaway settings. A downloaded
// app (with its own tools) keeps them in the user's folder, a copy from git in data/.
const ownFolder = !process.env.KANDI_DATA_DIR && bundledDirs(ROOT).length > 0;
export const DATA_DIR = process.env.KANDI_DATA_DIR ? path.resolve(process.env.KANDI_DATA_DIR) : ownFolder ? userDataDir() : path.join(ROOT, 'data');
export const PROJECTS_DIR = path.join(DATA_DIR, 'projects');
export const CACHE_DIR = path.join(DATA_DIR, 'cache');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');

export const DEFAULTS = {
  outputDir: defaultFolders().outputDir,
  setsDir: '', // where exported sets go; empty = the recordings folder
  channelUrl: '',
  retrySeconds: 30,
  captureName: '{event}',
  setTemplate: '{artist} - {event}.mp4',
  autoRemux: true,
  dingOn: false, // listen for a sound the host plays at set changes
  dingHz: 1000,
  dingOffset: 2.5, // seconds after the sound ends
  episodePage: false, // the Episode Page tab
  sitePath: '',
  streamlinkPath: 'streamlink',
  ffmpegPath: 'ffmpeg',
  ffprobePath: 'ffprobe',
  foldersConfirmed: false, // true once the folders have been saved in Settings
  preset: 'Any Show', // the one in use; saving the settings saves them in it
  presets: builtInPresets(), // [{ name, settings }]
};

if (ownFolder) moveOldData(DATA_DIR);
for (const dir of [DATA_DIR, PROJECTS_DIR, CACHE_DIR]) fs.mkdirSync(dir, { recursive: true });

const EDITABLE = Object.keys(DEFAULTS).filter((k) => !['preset', 'presets'].includes(k));
const FOLDERS = ['outputDir', 'setsDir', 'sitePath'];
let current = load();

function load() {
  try {
    return fromSaved(JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')));
  } catch {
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
  if (!cfg.presets.some((p) => p.name === cfg.preset)) cfg.presets.unshift({ name: cfg.preset, settings: pick(cfg) });
  for (const key of FOLDERS) {
    if (!cfg[key] || path.isAbsolute(cfg[key])) continue;
    cfg[key] = DEFAULTS[key]; // like C:\… on a Mac: ask for the folders again
    cfg.foldersConfirmed = false;
  }
  return cfg;
}

const pick = (cfg) => Object.fromEntries(PRESET_KEYS.map((k) => [k, cfg[k]]));

export function getConfig() {
  return current;
}

function clean(key, value) {
  if (key === 'retrySeconds') return Math.max(1, Number(value) || DEFAULTS.retrySeconds);
  if (typeof DEFAULTS[key] === 'boolean') return Boolean(value);
  if (key === 'dingHz') return Math.min(3900, Math.max(200, Number(value) || DEFAULTS.dingHz));
  if (key === 'dingOffset') return Number.isFinite(Number(value)) ? Number(value) : DEFAULTS.dingOffset;
  if (FOLDERS.includes(key) || key.endsWith('Path')) return expandHome(value);
  return String(value ?? '').trim();
}

function save(next) {
  current = next;
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(current, null, 2) + '\n');
  return current;
}

/** Change settings. The preset in use changes along with them. */
export function updateConfig(patch) {
  const next = { ...current };
  for (const key of EDITABLE) if (key in patch) next[key] = clean(key, patch[key]);
  next.presets = current.presets.map((p) => (p.name === current.preset ? { ...p, settings: pick(next) } : p));
  return save(next);
}

// ---- presets --------------------------------------------------------------------

const fail = (message) => { throw Object.assign(new Error(message), { status: 400 }); };
const find = (name) => current.presets.find((p) => p.name === name) || fail(`There's no preset called ${name}.`);

/** Use a preset. Folders it doesn't name stay as they are. */
export function usePreset(name) {
  const { settings } = find(name);
  const next = { ...current, preset: name };
  for (const key of PRESET_KEYS) {
    if (!(key in settings) || (FOLDERS.includes(key) && settings[key] === null)) continue;
    next[key] = clean(key, settings[key]);
  }
  return save(next);
}

/** A new preset with the settings as they are now. It becomes the one in use. */
export function addPreset(name) {
  name = String(name ?? '').trim().slice(0, 60);
  if (!name) fail('Give the preset a name.');
  if (current.presets.some((p) => p.name.toLowerCase() === name.toLowerCase())) fail(`There's already a preset called ${name}.`);
  return save({ ...current, preset: name, presets: [...current.presets, { name, settings: pick(current) }] });
}

export function deletePreset(name) {
  find(name);
  if (current.presets.length === 1) fail('That\'s the only preset. Make another one first.');
  const presets = current.presets.filter((p) => p.name !== name);
  save({ ...current, presets });
  return name === current.preset ? usePreset(presets[0].name) : current;
}
