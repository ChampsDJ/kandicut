// Files that the app itself looks at for their picture or length. Windows doesn't delete a file somebody reads, so before
// one is deleted those are stopped: nobody needs a picture of it anymore.
import { pathKey } from './platform.js';

const reading = new Map(); // file → Set of { proc, stopped, done }
const going = new Set(); // files that are being deleted

/** Run fn(own), which reads the file and hands every program it starts for that to own(). */
export async function whileReading(file, fn) {
  const key = pathKey(file);
  if (going.has(key)) throw new Error('This file is being deleted');
  const one = { proc: null, stopped: false, done: null };
  const own = (proc) => { one.proc = proc; if (one.stopped) proc.kill(); };
  if (!reading.has(key)) reading.set(key, new Set());
  const all = reading.get(key);
  all.add(one);
  one.done = (async () => fn(own))();
  try { return await one.done; } finally {
    all.delete(one);
    if (!all.size && reading.get(key) === all) reading.delete(key);
  }
}

/** Stop everything that reads the file, and let nothing new begin until fn() is done. */
export async function withoutReaders(file, fn) {
  const key = pathKey(file);
  going.add(key);
  try {
    await Promise.all([...reading.get(key) || []].map((one) => { one.stopped = true; one.proc?.kill(); return one.done.catch(() => {}); }));
    return await fn();
  } finally { going.delete(key); }
}
