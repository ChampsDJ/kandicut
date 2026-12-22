import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// MNL_DATA_DIR lets tests run the server with throwaway settings.
export const DATA_DIR = process.env.MNL_DATA_DIR ? path.resolve(process.env.MNL_DATA_DIR) : path.join(ROOT, 'data');
export const PROJECTS_DIR = path.join(DATA_DIR, 'projects');
export const CACHE_DIR = path.join(DATA_DIR, 'cache');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');

export const DEFAULTS = {
  outputDir: 'C:\\streamlink-output',
  setsDir: '', // where exported sets go; empty = the recordings folder
  episodeFolder: 'Discord_Music_Night_LIVE_Vol_{ep3}', // one folder per Vol inside setsDir; empty = none
  channelUrl: 'https://www.twitch.tv/edcdiscordmusicnight',
  quality: 'best',
  retrySeconds: 30,
  captureName: 'EDCMNL-{ep}',
  setTemplate: '{slug}_mix_edc_discord_music_night_live_vol{ep}.mp4',
  streamlinkPath: 'streamlink',
  ffmpegPath: 'ffmpeg',
  ffprobePath: 'ffprobe',
  encode: { mode: 'copy', preset: 'veryfast', crf: '' },
  autoRemux: true,
  dingHz: 3150,
  dingOffset: 2.5, // seconds after the ding ends
  sitePath: 'F:\\websites\\edcmnl-site',
  foldersConfirmed: false, // true once the folders have been saved in Settings
};

for (const dir of [DATA_DIR, PROJECTS_DIR, CACHE_DIR]) fs.mkdirSync(dir, { recursive: true });

let current = load();

function load() {
  try {
    const saved = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
    return { ...DEFAULTS, ...saved, encode: { ...DEFAULTS.encode, ...(saved.encode || {}) } };
  } catch {
    return structuredClone(DEFAULTS);
  }
}

export function getConfig() {
  return current;
}

const EDITABLE = Object.keys(DEFAULTS);

export function updateConfig(patch) {
  const next = { ...current };
  for (const key of EDITABLE) {
    if (!(key in patch)) continue;
    if (key === 'encode') next.encode = { ...current.encode, ...patch.encode };
    else if (key === 'retrySeconds') next.retrySeconds = Math.max(1, Number(patch.retrySeconds) || DEFAULTS.retrySeconds);
    else if (key === 'autoRemux' || key === 'foldersConfirmed') next[key] = Boolean(patch[key]);
    else if (key === 'dingHz') next.dingHz = Math.min(3900, Math.max(200, Number(patch.dingHz) || DEFAULTS.dingHz));
    else if (key === 'dingOffset') next.dingOffset = Number.isFinite(Number(patch.dingOffset)) ? Number(patch.dingOffset) : DEFAULTS.dingOffset;
    else next[key] = String(patch[key]).trim();
  }
  current = next;
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(current, null, 2) + '\n');
  return current;
}
