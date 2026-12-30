// The timetable of a festival: days, stages and sets, written as plain text. Shared by the page, the server and the tests: no DOM or Node APIs.
import { momentIn } from './lineup.js';
import { fileSafe } from './time.js';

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

export const setKey = (day, stage, set) => `${day.date} ${stage.name} ${set.start}`;

const EARLY = 5 * 60000; // before the first set
const LATE = 15 * 60000; // after the last one: sets run over

/** What has to be recorded for the chosen sets: [{ stage, sets, startAt, stopAt }]. One recording per stage, from its first chosen set to its last. */
export function recordingsFor(day, picks) {
  return day.stages.flatMap((stage) => {
    const sets = stage.sets.filter((x) => picks.has(setKey(day, stage, x)));
    return sets.length ? [{ stage: stage.name, sets, startAt: sets[0].start - EARLY, stopAt: Math.max(...sets.map((x) => x.end)) + LATE }] : [];
  });
}

/** Two days in different years never have the same event: "Neon Picnic 2026 Friday". */
export const eventName = (festival, day) => fileSafe(`${festival.name} ${day.date.slice(0, 4)} ${day.label}`).slice(0, 110);

export const plain = (text) => String(text).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const has = (text, words) => ` ${plain(text)} `.includes(` ${plain(words)} `);
/** The same, also when one of them writes it as one word: "bassTENT" and "Bass Tent". */
const names = (text, words) => { const w = [...plain(words).replaceAll(' ', '')]; return w.length > 0 && new RegExp(`(?<= )${w.join(' ?')}(?= )`, 'u').test(` ${plain(text)} `); };
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Does a title say another day than this one? It may also say none. */
function otherDay(title, day, days) {
  const mine = WEEKDAYS[new Date(`${day.date}T12:00Z`).getUTCDay()];
  const said = WEEKDAYS.filter((w) => has(title, w) || has(title, w.slice(0, 3)));
  if (said.length) return !said.includes(mine);
  const n = /\b(?:day|night)\s*(\d)\b/i.exec(title)?.[1];
  // The days of this weekend: another one starts after a gap.
  const at = days.indexOf(day);
  let first = at;
  while (first > 0 && Date.parse(days[first].date) - Date.parse(days[first - 1].date) <= 86400000) first -= 1;
  return Boolean(n) && Number(n) !== at - first + 1;
}

/**
 * Which stream is which stage's, going by the titles: { stage: stream }. `words` has other ways to write a stage's name. What isn't
 * sure is left out: you choose it yourself then.
 */
export function matchStreams(streams, day, days, words = {}) {
  const found = {};
  const fits = streams.filter((s) => !otherDay(s.title, day, days));
  for (const { name } of day.stages) {
    const list = fits.filter((s) => [name, ...(Object.hasOwn(words, name) ? words[name] : [])].some((w) => names(s.title, w)));
    // "Stage" and "Stage 2": the longest name that fits a title has it.
    const mine = list.filter((s) => !day.stages.some((o) => o.name.length > name.length && plain(o.name).includes(plain(name)) && names(s.title, o.name)));
    if (mine.length === 1 || mine.filter((s) => s.live).length === 1) found[name] = mine.length === 1 ? mine[0] : mine.find((s) => s.live);
  }
  return found;
}

/**
 * The set times of a recording, as text to paste: found by its name, and by when it started. '' if it's none of these stages.
 */
export function timesFor(recording, { days, zone = '', startedAt = null, duration = 0 }) {
  const name = plain(recording);
  const stages = [...new Set(days.flatMap((d) => d.stages.map((s) => s.name)))].filter((s) => ` ${name} `.includes(` ${plain(s)} `) || name.endsWith(` ${plain(fileSafe(s))}`)).sort((a, b) => b.length - a.length);
  const overlap = (sets) => sets.reduce((n, x) => n + Math.max(0, Math.min(x.end, startedAt + duration * 1000) - Math.max(x.start, startedAt)), 0);
  let best = null;
  for (const d of days) {
    const stage = d.stages.find((s) => s.name === stages[0]) || (days.every((x) => x.stages.length === 1) ? d.stages[0] : null);
    if (!stage) continue;
    const score = (startedAt ? overlap(stage.sets) : 0) || (name.includes(plain(d.label)) && name.includes(d.date.slice(0, 4)) ? 1 : 0);
    if (score > (best?.score || 0)) best = { score, stage };
  }
  if (!best) return '';
  const clock = (ms) => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: zone || undefined }).format(ms);
  return [best.stage.name, ...best.stage.sets.map((x) => `${clock(x.start)} - ${clock(x.end)} ${x.name}`)].join('\n');
}
