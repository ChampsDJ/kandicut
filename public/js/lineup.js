// Reading set times that somebody pasted, and finding them in a recording. No DOM or Node APIs here.

const DAY = 1440; // minutes
const TIME = String.raw`(\d{1,2})(?:[:.h](\d{2}))?(?:(?:\s*(?=[ap]\.?m\b)|(?=[ap]\b))([ap])(?:\.?m\b\.?)?)?`; // 8, 8:30, 20.30, 21h30, 8 PM, 8p
const RANGE = new RegExp(String.raw`(?<![\d:.])${TIME}(?:\s*(?:-|–|—|~|to|till|until|bis)\s*${TIME})?(?![\d:])`, 'gi');

/** One written time: { m: minutes since midnight, half: true if it could be am or pm, said: true if am or pm is there }. null if it isn't one. */
function clock(h, min, ap) {
  h = Number(h);
  const m = Number(min || 0);
  if (m > 59 || h > 24 || (ap && (h < 1 || h > 12))) return null;
  if (ap) return { m: ((h % 12) + (ap.toLowerCase() === 'p' ? 12 : 0)) * 60 + m, half: false, said: true };
  return { m: (h % 24) * 60 + m, half: h >= 1 && h <= 12 };
}

/** The time or times in a line, and the rest of it. A lone number ("Stage 2", "Studio 54") isn't a time. */
function readLine(line) {
  for (const t of line.matchAll(RANGE)) {
    const [all, h1, m1, a1, h2, m2, a2] = t;
    const range = h2 !== undefined;
    if (!m1 && !a1 && !(range && (m2 || a2))) continue;
    const from = clock(h1, m1, a1);
    const to = range ? clock(h2, m2, a2) : null;
    if (!from || (range && !to)) continue;
    const name = `${line.slice(0, t.index)} ${line.slice(t.index + all.length)}`.replace(/\(\s*\)|\[\s*\]/g, ' ').replace(/\s+/g, ' ')
      .replace(/^[\s|:;,.@*•·–—-]+|[\s|:;,@*•·–—-]+$/g, '').replace(/^\d{1,2}[.)]\s+/, '').trim();
    return { from, to, name };
  }
  return null;
}

/**
 * The sets in a pasted text: [{ stage, sets: [{ name, from, to }] }]. The name can be in front of the time, behind it, or on
 * a line of its own. Any other line is the heading of the sets below it, like a stage.
 */
export function parseLineup(text) {
  const lines = String(text ?? '').split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean).map((l) => ({ text: l, time: readLine(l) }));
  // Times without a name: it's on the line above, or below if the text starts with a time.
  const alone = lines.filter((l) => l.time && !l.time.name);
  if (alone.length) {
    const step = lines.findIndex((l) => l.time && !l.time.name) === 0 || lines.every((l, i) => !l.time || l.time.name || !lines[i - 1] || lines[i - 1].time) ? 1 : -1;
    for (const [i, l] of lines.entries()) {
      const other = lines[i + step];
      if (!l.time || l.time.name || !other || other.time || other.used) continue;
      l.time.name = other.text;
      other.used = true;
    }
  }
  const groups = [];
  for (const l of lines) {
    if (l.used) continue;
    if (!l.time) groups.push({ stage: l.text.replace(/[:\s]+$/, ''), sets: [] });
    else {
      if (!groups.length) groups.push({ stage: '', sets: [] });
      groups.at(-1).sets.push(l.time);
    }
  }
  // A lineup that doesn't start with a heading has none: a line in between ("Intermission") doesn't end it, as long as the times go on.
  return groups.filter((g) => g.sets.length).reduce((all, g) => {
    const last = all.at(-1);
    if (last && !last.stage && g.sets[0].from.m > last.sets.at(-1).from.m) last.sets.push(...g.sets); else all.push(g);
    return all;
  }, []);
}

const clocks = new Map(); // making one takes long, and a timetable needs hundreds
function clockIn(zone) {
  if (!clocks.has(zone)) clocks.set(zone, new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }));
  return clocks.get(zone);
}

/** How far a time zone is ahead of UTC at a moment, in minutes. '' is this computer's. */
export function zoneOffset(ms, zone = '') {
  if (!zone) return -new Date(ms).getTimezoneOffset();
  const p = Object.fromEntries(clockIn(zone).formatToParts(ms).map((x) => [x.type, Number(x.value)]));
  return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - ms) / 60000);
}

/** The moment "2026-07-04T22:30" is in a time zone, in milliseconds. NaN if it isn't a date. */
export function momentIn(local, zone = '') {
  const utc = Date.parse(`${local}Z`);
  if (!Number.isFinite(utc)) return NaN;
  const first = utc - zoneOffset(utc, zone) * 60000;
  return utc - zoneOffset(first, zone) * 60000; // once more, for the days the clock changes
}

/** The other way around: a moment as "2026-07-04T22:30" in a time zone. */
export const localIn = (ms, zone = '', seconds = false) => new Date(ms + zoneOffset(ms, zone) * 60000).toISOString().slice(0, seconds ? 19 : 16);

/** The first minute from `after` on that a written time can mean. */
const next = (t, after) => { const step = t.half ? DAY / 2 : DAY; return t.m + Math.ceil((after - t.m) / step) * step; };

/** Put the times of one stage in a row: minutes that only go up, also past midnight. */
function inARow(sets) {
  // 13:00 or 00:30 anywhere means a 24-hour clock everywhere.
  const all = sets.flatMap((s) => [s.from, s.to].filter(Boolean));
  const day24 = all.some((t) => !t.half && !t.said);
  const plain = (t) => (t && day24 ? { ...t, half: false } : t);
  let best = null;
  const first = plain(sets[0].from);
  for (const start of first.half ? [first.m % 720, (first.m % 720) + 720] : [first.m]) {
    let at = start;
    const row = sets.map((s, i) => {
      const from = i ? next(plain(s.from), at) : start;
      const to = s.to ? next(plain(s.to), from + 1) : null;
      at = from + 1;
      return { name: s.name, from, to };
    });
    // "11:00 - 12:30 AM" starts in the evening: the shorter reading is the right one.
    const long = row.reduce((n, r) => n + (r.to ? r.to - r.from : 0), 0) + row.at(-1).from - row[0].from;
    if (!best || long < best.long) best = { row, long, half: first.half && all.every((t) => plain(t).half) };
  }
  return best;
}

/** Where a moment is in the video, in seconds. While the stream was away, nothing was recorded. */
export function positionAt(ms, startedAt, drops = []) {
  let away = 0;
  for (const d of drops) if (d.seconds) away += Math.max(0, Math.min(ms - d.at, d.seconds * 1000));
  return (ms - startedAt - away) / 1000;
}

/**
 * The cuts for one stage's sets in a recording that started at `startedAt` (ms) and lasts `duration` seconds.
 * Returns [{ name, start, end, inside }]: a set without an end lasts until the next one, or the end of the show.
 */
export function findSets(sets, { startedAt, duration, zone = '', drops = [], showEnd = null }) {
  if (!sets.length) return [];
  // Posters often start with the headliner.
  const [down, up] = [inARow(sets), inARow([...sets].reverse())];
  const span = ({ row }) => row.at(-1).from - row[0].from;
  const { row, half } = span(down) > 14 * 60 && span(up) < span(down) ? up : down;
  const offset = zoneOffset(startedAt, zone);
  const midnight = Math.floor((startedAt + offset * 60000) / 86400000) * 86400000 - offset * 60000;
  const at = (min) => positionAt(midnight + min * 60000, startedAt, drops);
  const last = row.at(-1).to ?? row.at(-1).from + 60;
  // The day (or half of it) in which most of the lineup is in the recording.
  const step = half ? DAY / 2 : DAY;
  let best = null;
  for (let k = -4; k <= 4; k++) {
    const [a, b] = [at(row[0].from + k * step), at(last + k * step)];
    const inside = Math.min(b, duration) - Math.max(a, 0); // below 0: how far off it is
    if (!best || inside > best.inside) best = { inside, move: k * step };
  }
  return row.map((r, i) => {
    const start = at(r.from + best.move);
    const end = r.to !== null ? at(r.to + best.move) : row[i + 1] ? at(row[i + 1].from + best.move) : Math.max(showEnd ?? duration, start);
    return { name: r.name, start: Math.max(0, start), end: Math.min(duration, end), inside: Math.min(duration, end) - Math.max(0, start) >= 1 };
  });
}
