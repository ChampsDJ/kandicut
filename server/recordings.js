// When each recording started, and when its stream was away: that's how set times are found in it.
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './config.js';
import { pathKey } from './platform.js';
import { saveJson } from './save.js';

const FILE = path.join(DATA_DIR, 'recordings.json');
const KEEP = 500;
/** The .ts and the .mp4 made from it are the same recording. */
const keyOf = (file) => pathKey(file.replace(/\.[^.\\/]+$/, ''));

function readAll() {
  try {
    const all = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    return all && typeof all === 'object' && !Array.isArray(all) ? all : {};
  } catch { return {}; }
}

export function rememberStart(file, { startedAt, drops = [] }) {
  const { [keyOf(file)]: old, ...rest } = readAll();
  const list = [...Object.entries(rest).slice(1 - KEEP), [keyOf(file), { startedAt, drops }]];
  saveJson(FILE, Object.fromEntries(list));
}

/** It was replaced by something we know nothing about. */
export function forgetStart(file) {
  const { [keyOf(file)]: old, ...rest } = readAll();
  if (old) saveJson(FILE, rest);
}

/** { startedAt, drops }, or { endedAt } from the file itself: the page knows how long it is. */
export function startOf(file) {
  const known = readAll()[keyOf(file)];
  if (Number.isFinite(known?.startedAt)) return { startedAt: known.startedAt, drops: Array.isArray(known.drops) ? known.drops.filter((d) => d && typeof d === 'object') : [] };
  for (const f of [file.replace(/\.[^.\\/]+$/, '.ts'), file]) {
    try { return { startedAt: null, endedAt: Math.round(fs.statSync(f).mtimeMs), drops: [] }; } catch { /* the next one */ }
  }
  return { startedAt: null, endedAt: null, drops: [] };
}
