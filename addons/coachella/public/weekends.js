// Two weekends with (nearly) the same artists: who plays when, side by side.
import { plain } from '/js/timetable.js';

/** The days in weekends: another one starts after a gap. [[day, …], [day, …]] */
export function weekendsOf(days) {
  const out = [];
  for (const d of days) {
    const before = out.at(-1)?.at(-1);
    if (before && Date.parse(d.date) - Date.parse(before.date) <= 86400000) out.at(-1).push(d); else out.push([d]);
  }
  return out;
}

/** What an artist is known by: without "The", "(DJ set)" or the name of the show they present. */
export const artistKey = (name) => plain(String(name).replace(/\([^)]*\)/g, ' ').replace(/\s(presents|pres\.)\s.*$/i, '')).replace(/^the /, '') || name;

/** Every artist once: [{ name, at: [[{ day, stage, set }], …one list per weekend] }], by name. */
export function artistsOf(days) {
  const weekends = weekendsOf(days);
  const all = new Map();
  weekends.forEach((list, w) => {
    for (const day of list) for (const stage of day.stages) for (const set of stage.sets) {
      const key = artistKey(set.name);
      if (!all.has(key)) all.set(key, { name: set.name, at: weekends.map(() => []) });
      all.get(key).at[w].push({ day, stage, set });
    }
  });
  return [...all.values()].sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base', numeric: true }));
}
