// The festival part of an add-on (server/addons.js): its stages and set times, for the Timetable in the window (public/js/festival.js).
// What somebody changes or chooses there is kept in the settings folder, so a new version of the add-on never undoes it.
import fs from 'node:fs';
import path from 'node:path';
import { saveJson } from './save.js';

const LINK = /^https?:\/\/\S{1,2000}$/i;
const isZone = (z) => { try { return Boolean(new Intl.DateTimeFormat('en', { timeZone: String(z) })); } catch { return false; } };
const text = (v, most) => String(v ?? '').trim().slice(0, most);

/** What an add-on says about its festival, checked: { name, timeZone, channel, stages: { name: { words, url } }, about, source, timetable }. Null without one. */
export function readFestival(value, dir, zone = '') {
  if (value === undefined || value === null) return null;
  const name = text(value.name, 60);
  if (!name) throw new Error('its festival has no name');
  const stages = Object.fromEntries(Object.entries(value.stages || {}).slice(0, 40).map(([stage, s]) => [stage, { words: (Array.isArray(s?.words) ? s.words : []).slice(0, 10).map((w) => text(w, 60)).filter(Boolean), url: LINK.test(s?.url) ? s.url : '' }]));
  let timetable = typeof value.timetable === 'string' ? value.timetable : '';
  if (!timetable) try { timetable = fs.readFileSync(path.join(dir, 'timetable.txt'), 'utf8'); } catch { /* it can be typed in */ }
  return { name, timeZone: [value.timeZone, zone].find((z) => z && isZone(z)) || '', channel: LINK.test(value.channel) ? value.channel : '', stages, about: text(value.about, 300), source: LINK.test(value.source) ? value.source : '', timetable: timetable.slice(0, 200000) };
}

export function festivalStore(dataDir) {
  const file = (id) => path.join(dataDir, 'festivals', `${id}.json`);
  const read = (id) => { try { const v = JSON.parse(fs.readFileSync(file(id), 'utf8')); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; } };
  return {
    /** The festival with what's yours: { timetable, changed, picks: [key], links: { "date stage": url } }. */
    get(id, festival) {
      const mine = read(id);
      const own = typeof mine.timetable === 'string';
      return { ...festival, timetable: own ? mine.timetable : festival.timetable, changed: own, picks: Array.isArray(mine.picks) ? mine.picks : [], links: mine.links && typeof mine.links === 'object' ? mine.links : {} };
    },
    /** Only what's in `more` changes. `timetable: null` brings back the add-on's own. */
    save(id, more) {
      const next = read(id);
      if (more.timetable === null) delete next.timetable; else if (typeof more.timetable === 'string') next.timetable = more.timetable.slice(0, 200000);
      if (Array.isArray(more.picks)) next.picks = more.picks.slice(0, 5000).map((p) => text(p, 200));
      if (more.links && typeof more.links === 'object' && !Array.isArray(more.links)) next.links = Object.fromEntries(Object.entries(more.links).slice(-500).filter(([, url]) => LINK.test(url)).map(([k, url]) => [text(k, 120), url]));
      fs.mkdirSync(path.dirname(file(id)), { recursive: true });
      saveJson(file(id), next);
    },
  };
}
