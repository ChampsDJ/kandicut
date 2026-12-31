// Reads the set times in addons/shared/set-times: days, stages and sets as plain text. Only the scripts that make the lists use it.
import { momentIn } from '../../public/js/lineup.js';
import { fileSafe } from '../../public/js/time.js';

const DAY_LINE = /^(\d{4}-\d{2}-\d{2})(?:\s+(.+))?$/;
const SET_LINE = /^(\d{1,2}):(\d{2})(?:\s*[-–—]\s*(\d{1,2}):(\d{2}))?\s+(\S.*)$/;
const NIGHT = 9; // before 9 in the morning, a set belongs to the night of the day before
const LAST = 60; // minutes: a last set without an end

/**
 * Reads
 *   2026-05-15 Friday
 *   Main Stage
 *   19:00-20:00 Mossy
 * as { days: [{ date, label, stages: [{ name, sets: [{ name, start, end }] }] }], problems: [text] }. Times are moments in ms.
 */
export function parseTimetable(text, zone = '') {
  const days = [];
  const problems = [];
  let stage = null;
  for (const [i, raw] of String(text ?? '').slice(0, 200000).split(/\r?\n/).entries()) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const no = (why) => { if (problems.length < 20) problems.push(`Line ${i + 1}: ${why}`); };
    const day = DAY_LINE.exec(line);
    if (day) {
      const date = Date.parse(`${day[1]}T12:00Z`);
      stage = null;
      if (!Number.isFinite(date) || new Date(date).toISOString().slice(0, 10) !== day[1]) { no(`${day[1]} isn't a date`); continue; }
      days.push({ date: day[1], label: fileSafe(day[2] || '').slice(0, 40) || new Date(date).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' }), stages: [] });
      continue;
    }
    if (!days.length) { no('the first line has to be a date, like 2026-07-04 Friday'); return { days, problems }; }
    const today = days.at(-1);
    const set = SET_LINE.exec(line);
    if (!set) {
      if (/^\d{1,2}[:.]\d{2}\b/.test(line)) { no('a time needs a name behind it'); continue; }
      stage = today.stages.find((s) => s.name === line.slice(0, 60)) || { name: line.slice(0, 60), sets: [] };
      if (!today.stages.includes(stage)) today.stages.push(stage);
      continue;
    }
    if (!stage) { no('there is no stage above it'); continue; }
    const [, h1, m1, h2, m2, name] = set;
    const at = (h, m) => {
      if (Number(h) > 24 || Number(m) > 59) return NaN;
      const date = new Date(Date.parse(`${today.date}T00:00Z`) + (Number(h) < NIGHT ? 86400000 : 0)).toISOString().slice(0, 10);
      return momentIn(`${date}T${String(h % 24).padStart(2, '0')}:${m}`, zone) + (Number(h) === 24 ? 86400000 : 0);
    };
    const start = at(h1, m1);
    const end = h2 === undefined ? null : at(h2, m2);
    if (!Number.isFinite(start) || (end !== null && !(end > start))) { no(`${line.slice(0, 40)}: check the times`); continue; }
    stage.sets.push({ name: name.slice(0, 120), start, end });
  }
  for (const d of days) {
    d.stages = d.stages.filter((s) => s.sets.length);
    for (const s of d.stages) {
      s.sets.sort((a, b) => a.start - b.start);
      s.sets.forEach((x, i) => { x.end ??= Math.max(s.sets[i + 1]?.start ?? 0, 0) || x.start + LAST * 60000; });
    }
  }
  return { days: days.filter((d) => d.stages.length), problems };
}
