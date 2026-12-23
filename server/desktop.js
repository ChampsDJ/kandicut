// The server's side of the app window (desktop/main.mjs), which starts the
// server as a child process. In the browser version none of this is active.

export const inDesktop = Boolean(process.env.KANDI_DESKTOP && process.send);

/** Tell the window something. It may just have closed, so failures don't matter. */
export function tellDesktop(message) {
  if (inDesktop && process.connected) process.send(message, () => {});
}

const waiting = new Map(); // pickers that are open: id → { resolve, reject }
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

/** Listen to the window. `quit` runs when it asks us to stop, or is gone. */
export function listenToDesktop(quit) {
  if (!inDesktop) return;
  process.on('message', (m) => {
    if (m?.type === 'quit') quit();
    if (m?.type !== 'picked' || !waiting.has(m.id)) return;
    const { resolve, reject } = waiting.get(m.id);
    waiting.delete(m.id);
    if (m.error) reject(new Error(m.error)); else resolve(m.path || null);
  });
  process.on('disconnect', quit);
}
