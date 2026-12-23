import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundledDirs, defaultFolders, expandHome, userDataDir } from './platform.js';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// MNL_DATA_DIR lets tests run the server with throwaway settings. A downloaded
// app (with its own tools) keeps them in the user's folder, a copy from git in data/.
export const DATA_DIR = process.env.MNL_DATA_DIR ? path.resolve(process.env.MNL_DATA_DIR) : bundledDirs(ROOT).length ? userDataDir() : path.join(ROOT, 'data');
export const PROJECTS_DIR = path.join(DATA_DIR, 'projects');
export const CACHE_DIR = path.join(DATA_DIR, 'cache');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');

export const DEFAULTS = {
  outputDir: defaultFolders().outputDir,
  setsDir: '', // where exported sets go; empty = the recordings folder
  episodeFolder: 'Discord_Music_Night_LIVE_Vol_{ep3}', // one folder per Vol inside setsDir; empty = none
  channelUrl: 'https://www.twitch.tv/edcdiscordmusicnight',
  retrySeconds: 30,
  captureName: 'EDCMNL-{ep}',
  setTemplate: '{slug}_mix_edc_discord_music_night_live_vol{ep}.mp4',
  streamlinkPath: 'streamlink',
  ffmpegPath: 'ffmpeg',
  ffprobePath: 'ffprobe',
  autoRemux: true,
  dingHz: 3150,
  dingOffset: 2.5, // seconds after the ding ends
  sitePath: defaultFolders().sitePath,
  foldersConfirmed: false, // true once the folders have been saved in Settings
};

for (const dir of [DATA_DIR, PROJECTS_DIR, CACHE_DIR]) fs.mkdirSync(dir, { recursive: true });

const EDITABLE = Object.keys(DEFAULTS);
let current = load();

function load() {
  try {
    return fromSaved(JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')));
  } catch {
    return structuredClone(DEFAULTS);
  }
}

/** Saved settings on top of the defaults. Drops settings that no longer exist, and folders from another system. */
export function fromSaved(saved) {
  const cfg = { ...DEFAULTS };
  for (const key of EDITABLE) if (key in saved) cfg[key] = saved[key];
  for (const key of ['outputDir', 'setsDir', 'sitePath']) {
    if (!cfg[key] || path.isAbsolute(cfg[key])) continue;
    cfg[key] = DEFAULTS[key]; // like C:\… on a Mac: ask for the folders again
    cfg.foldersConfirmed = false;
  }
  return cfg;
}

export function getConfig() {
  return current;
}

export function updateConfig(patch) {
  const next = { ...current };
  for (const key of EDITABLE) {
    if (!(key in patch)) continue;
    if (key === 'retrySeconds') next.retrySeconds = Math.max(1, Number(patch.retrySeconds) || DEFAULTS.retrySeconds);
    else if (key === 'autoRemux' || key === 'foldersConfirmed') next[key] = Boolean(patch[key]);
    else if (key === 'dingHz') next.dingHz = Math.min(3900, Math.max(200, Number(patch.dingHz) || DEFAULTS.dingHz));
    else if (key === 'dingOffset') next.dingOffset = Number.isFinite(Number(patch.dingOffset)) ? Number(patch.dingOffset) : DEFAULTS.dingOffset;
    else if (['outputDir', 'setsDir', 'sitePath', 'streamlinkPath', 'ffmpegPath', 'ffprobePath'].includes(key)) next[key] = expandHome(patch[key]);
    else next[key] = String(patch[key]).trim();
  }
  current = next;
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(current, null, 2) + '\n');
  return current;
}
