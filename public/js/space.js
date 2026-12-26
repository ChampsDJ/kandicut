// How long the disk lasts. Shared by the page and the tests: no DOM or Node APIs here.

const GB_PER_HOUR = { best: 3.5, 2160: 12, 1440: 6, 1080: 3.5, 720: 1.8, 480: 0.8, 360: 0.5 }; // a usual stream

/** About how many bytes a second a stream takes. */
export const usualRate = (quality) => ((GB_PER_HOUR[quality] ?? GB_PER_HOUR.best) * 1e9) / 3600;

/** The hours that still fit. Converting needs room for a second copy of everything, also of what's already recorded. */
export function hoursLeft({ free, rate, recorded = 0, convert = false }) {
  if (!(rate > 0)) return Infinity;
  return Math.max(0, free - (convert ? recorded : 0)) / (rate * (convert ? 2 : 1)) / 3600;
}

export const TIGHT = 3; // hours: say so from here on
export const FULL = 1;
export const NEARLY_FULL = 0.95; // of the disk

/** "about 14 hours", "about 40 minutes". */
export function hoursText(h) {
  if (h >= 200) return 'more than a week';
  if (h >= 10) return `about ${Math.round(h)} hours`;
  if (h >= 1.75) return `about ${String(Math.round(h * 2) / 2).replace('.5', '½')} hours`;
  if (h < 1 / 60) return 'nothing more';
  return `about ${Math.round(h * 60)} minutes`;
}
