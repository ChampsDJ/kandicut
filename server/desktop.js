// The server's side of the app window (desktop/main.mjs), which starts the
// server as a child process. In a copy from Git none of this is active.

export const inDesktop = Boolean(process.env.KANDI_DESKTOP && process.send);

/** Tell the window something. It may just have closed, so failures don't matter. */
export function tellDesktop(message) {
  if (inDesktop && process.connected) process.send(message, () => {});
}

/**
 * How far everything is that runs or waits, for the icon on the taskbar: 0 to 1, or -1 when there's nothing. Jobs that overlap or follow each
 * other share one bar, so ten sets fill it once. Give it the list of jobs after every change. Reading a video's sound is only preparation.
 */
export function overallProgress() {
  const batch = new Map(); // id → how far, since the last time nothing was going on
  return (jobs) => {
    const mine = jobs.filter((j) => j.type !== 'loudness');
    const going = (j) => ['queued', 'running'].includes(j.status);
    if (!mine.some(going)) { batch.clear(); return -1; }
    for (const j of mine) {
      if (going(j)) batch.set(j.id, Math.min(1, Math.max(0, Number(j.progress) || 0)));
      else if (j.status === 'canceled') batch.delete(j.id);
      else if (batch.has(j.id)) batch.set(j.id, 1);
    }
    return Math.round([...batch.values()].reduce((a, b) => a + b, 0) / batch.size * 100) / 100;
  };
}

const waiting = new Map(); // pickers that are open: id → { resolve, reject }
const going = new Map(); // files on their way to the bin: id → resolve
let lastId = 0;

/** Browse… through the app window. Resolves with a path, or null if canceled. */
export function pickInDesktop(kind, start, more = {}) {
  if (waiting.size) return Promise.reject(new Error('A picker is already open. Look for it behind other windows.'));
  const id = ++lastId;
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    tellDesktop({ type: 'pick', id, kind, start, ...more });
  });
}

/** Move a file to the system's bin, which only the app window can. Resolves with '' or why it didn't work, and then the file is still there. */
export function trashInDesktop(file) {
  const id = ++lastId;
  return new Promise((resolve) => {
    going.set(id, resolve);
    tellDesktop({ type: 'trash', id, file });
  });
}

/** Listen to the window. `quit` runs when it asks us to stop, or is gone. */
export function listenToDesktop(quit) {
  if (!inDesktop) return;
  process.on('message', (m) => {
    if (m?.type === 'quit') quit();
    if (m?.type === 'trashed') { going.get(m.id)?.(m.error || ''); going.delete(m.id); }
    if (m?.type !== 'picked' || !waiting.has(m.id)) return;
    const { resolve, reject } = waiting.get(m.id);
    waiting.delete(m.id);
    if (m.error) reject(new Error(m.error)); else resolve(m.path || null);
  });
  process.on('disconnect', quit);
}
