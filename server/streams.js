import { execFile } from 'node:child_process';
import { toolCommand } from './jobs.js';

// Asks streamlink which qualities a channel offers right now.
// Twitch only reports them while the channel is live.

const ALIASES = new Set(['best', 'worst', 'best-unfiltered', 'worst-unfiltered']);
const cache = new Map(); // url -> { at, result }
const CACHE_MS = 30_000;

/** Turn `streamlink --json <url>` output into { live, streams: [{ name, best, worst }], error }. */
export function parseStreamsJson(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return { live: false, streams: [], error: String(text).trim().split('\n').pop() || 'streamlink gave no answer' };
  }
  if (data.error) {
    const offline = /no playable streams/i.test(data.error);
    return { live: false, streams: [], error: offline ? null : data.error };
  }
  const entries = Object.entries(data.streams || {});
  const urlOf = (name) => data.streams[name]?.url;
  const real = entries.filter(([name]) => !ALIASES.has(name));
  const aliasTarget = (alias) => real.find(([, v]) => urlOf(alias) && v.url === urlOf(alias))?.[0];
  const best = aliasTarget('best');
  const worst = aliasTarget('worst');
  // streamlink lists streams from lowest to highest quality; audio_only first.
  const streams = real.map(([name]) => ({ name, best: name === best, worst: name === worst })).reverse();
  return { live: streams.length > 0, streams, error: null };
}

export function listStreams(bin, url) {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < CACHE_MS) return Promise.resolve({ ...hit.result, cached: true });
  return new Promise((resolve) => {
    execFile(...toolCommand(bin, ['--json', url]), { windowsHide: true, timeout: 30_000, maxBuffer: 4 << 20 }, (err, stdout, stderr) => {
      let result;
      if (stdout?.trim()) result = parseStreamsJson(stdout);
      else result = { live: false, streams: [], error: (stderr || err?.message || 'streamlink failed').trim() };
      if (!result.error) cache.set(url, { at: Date.now(), result });
      resolve(result);
    });
  });
}
