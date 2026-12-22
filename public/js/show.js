// Reading the show's shape from its audio levels (one dB value per second).
// Shared by the page and the tests: no DOM or Node APIs here.

/**
 * The stream opens with a countdown over steady "waiting room" music. The
 * show starts where the sound jumps well above that level and stays up.
 * Returns a time 2 s before the jump, or null if there's no waiting room.
 */
export function findShowStart(levels) {
  if (!levels || levels.length < 300) return null;
  const opening = levels.slice(5, 120).filter((v) => v > -70).sort((a, b) => a - b);
  if (opening.length < 60) return null;
  const base = opening[Math.floor(opening.length / 2)];
  if (base > -30) return null; // the recording starts mid-show
  const limit = Math.min(levels.length - 120, 45 * 60);
  for (let t = 30; t < limit; t++) {
    if (levels[t] < base + 10) continue;
    const next = levels.slice(t, t + 120).filter((v) => v > -70);
    const avg = next.reduce((a, v) => a + v, 0) / (next.length || 1);
    if (avg > base + 8) return Math.max(0, t - 2);
  }
  return null;
}

/**
 * The show ends where the audio stops for good: the crew cuts to an end
 * screen with no sound. Only silence that runs to the end of the file counts,
 * so quiet moments mid-show are ignored.
 */
export function findShowEnd(levels) {
  if (!levels?.length) return null;
  let i = levels.length;
  while (i > 0 && levels[i - 1] < -70) i--;
  return levels.length - i >= 10 ? i : null;
}

/**
 * Set boundaries from the host's loud dings: the first set starts at the show
 * start, each ding (plus `offset` seconds) starts the next set, and the last
 * set ends where the show ends. Dings within 30 s of the start or end are
 * ignored. Returns [start, cut1, cut2, ..., end].
 */
export function suggestBounds(loudDings, { showStart = null, showEnd = null, duration, offset = 2.5 }) {
  const end = showEnd ?? duration;
  const begin = showStart ?? 0;
  const cuts = loudDings
    .map((d) => Math.round((d.t + d.dur + offset) * 10) / 10)
    .filter((t) => t < end - 30 && t > begin + 30);
  return [begin, ...cuts, end];
}
