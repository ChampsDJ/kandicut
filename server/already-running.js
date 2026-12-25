// Is it KandiCUT that already uses our port, or something else?

/** The running KandiCUT's state, or null. A version from before 3.0 answers too, but has no presets: that one isn't it. */
export const runningState = (port) => fetch(`http://localhost:${port}/api/state`, { signal: AbortSignal.timeout(5000) })
  .then((r) => r.json()).then((s) => (Array.isArray(s?.config?.presets) ? s : null)).catch(() => null);

export const portTaken = (port) => `Another program is using port ${port}, which KandiCUT needs. Close it and try again. If a version from before 3.0 is still open, it's that one.`;
