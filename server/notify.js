// What's worth a message on the screen while you do something else.
import { formatBytes } from '../public/js/time.js';

/** Follows the captures. `news(state)` returns { title, body, level } when something happened, or null. */
export function captureNews() {
  const before = new Map(); // id → status
  return (c) => {
    const was = before.get(c.id);
    before.set(c.id, c.status);
    if (was === c.status || (was === undefined && c.status !== 'recording')) return null;
    const what = c.stage ? `${c.stage}: ${c.file}` : c.file;
    if (c.status === 'recording') return was === 'reconnecting' ? { title: 'The Stream Is Back', body: `Recording on into ${what}` } : { title: 'Recording Started', body: what };
    if (c.status === 'reconnecting') return { title: 'The Stream Dropped', body: `Looking for it again. Everything so far is safe in ${what}`, level: 'error' };
    if (c.status !== 'idle') return null;
    before.delete(c.id);
    if (c.stopped === 'by hand') return null; // you did that yourself
    return c.bytes ? { title: 'Recording Ended', body: `${what} · ${formatBytes(c.bytes)}` } : { title: 'Nothing Was Recorded', body: `${what}: ${c.trouble?.text || 'the log in the Source tab says why'}`, level: 'error', ...(c.trouble?.fix ? { fix: c.tool } : {}) };
  };
}
