// Makes Coachella's line-ups and sets.json from coa-lineups.tsv and lists of YouTube searches:
// node addons/shared/make-coachella.mjs <folder for what's left over> <folder with .tsv files> …
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseTimetable } from '../../public/js/timetable.js';
import { artistKey, ownerName, partsOf, played, readTitle, withoutDoubles } from './titles.js';
import { RULES } from './coa-rules.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HOME = path.join(HERE, '../coachella');
const [out, ...from] = process.argv.slice(2);
const lines = (f) => fs.readFileSync(path.join(HERE, f), 'utf8').split('\n').filter((l) => l && !l.startsWith('#'));
const years = JSON.parse(fs.readFileSync(path.join(HOME, 'public/editions.json'), 'utf8'))[0].years;

// Who played: year → artistKey → name, and where and when.
const lineups = {}, times = {};
const put = (year, name, at) => {
  // "Name & the Band", "Name presents …", "Name (who that is)": people only write the name.
  const short = name.replace(/\s*(\(.*|\s(?:&|and) (?:the|his|her) .*|\spresents?:? .*|\sRadio Bemba.*)$/i, '');
  if (short !== name && short.length > 5) put(year, short, at);
  const k = artistKey(name); if (k.length < 2) return; ((lineups[year] ??= {})[k] ??= name); if (at) ((times[year] ??= {})[k] ??= []).push(at);
};
for (const l of lines('coa-lineups.tsv')) { const [year, day, stage, weekend, name] = l.split('\t'); put(year, name, { day, stage, weekend: Number(weekend) || 0 }); }
for (const d of parseTimetable(fs.readFileSync(path.join(HOME, 'timetable.txt'), 'utf8'), 'UTC').days) for (const s of d.stages) for (const x of s.sets) put(d.date.slice(0, 4), x.name.replace(/\s*\(.*\)/, ''));
for (const l of lines('lineups-by-hand.txt')) { const [where, , names] = l.split(' | '); const m = /^coa (\d{4})$/.exec(where); if (m) for (const n of names.split(', ')) put(m[1], n.trim()); }
// Two who play as one are also there each by themselves, for "played", but a title is only read with whole names.
const everyone = Object.fromEntries(Object.entries(lineups).map(([y, l]) => [y, { ...Object.fromEntries(Object.values(l).filter((n) => /\s(b\db|x|vs\.?)\s/i.test(n)).flatMap((n) => n.split(/\s(?:b\db|x|vs\.?)\s/i)).map((n) => [artistKey(n), n]).filter(([k]) => k.length > 1)), ...l }]));

const BY_HAND = new Map(lines('videos-by-hand.txt').map((l) => l.split(' | ')));
const theirs = (c) => /\bcoachella$/i.test(c || '') && !/\bvalley\b/i.test(c);
const rows = new Map();
for (const dir of from) for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.tsv'))) for (const line of fs.readFileSync(path.join(dir, f), 'utf8').split('\n')) {
  const [id, seconds, views, channel, ...title] = line.trimEnd().split('\t');
  if (/^[\w-]{11}$/.test(id) && title.length && Number(seconds) >= 1100 && Number(seconds) <= 6 * 3600 && BY_HAND.get(id) !== '-') rows.set(id, { id, seconds: Math.round(Number(seconds)), views: Number(views) || 0, title: title.join(' '), channel });
}
/** The second weekend, if the title has a date. */
const weekendOf = (title, year) => {
  const first = Number(/\d+/.exec(years.find((y) => y.year === String(year))?.when)?.[0]);
  const m = year >= 2012 && (/(?:20\d\d)[-./ ]0?4[-./ ](\d\d?)\b/.exec(title) || /\b0?4[-./](\d\d?)[-./](?:20)?\d\d\b/.exec(title) || /\b(\d\d?)[-./]0?4[-./](?:20)?\d\d\b/.exec(title) || /\bapril (\d\d?)\b/i.exec(title));
  return m ? (Number(m[1]) >= first + 7 ? 2 : 1) : 0;
};
const sets = {}, unproven = [], read = [];
for (const r of rows.values()) {
  if (!/coachella/i.test(r.title) && !theirs(r.channel)) continue;
  const [year, name] = (BY_HAND.get(r.id) || '').split(' = ');
  const t = name ? { ...(readTitle(r.title, RULES, { channel: r.channel, lineups: everyone }) || { stage: '', weekend: 0 }), year: Number(year), artist: name } : readTitle(year ? `${r.title} ${year}` : r.title, RULES, { channel: r.channel, lineups: everyone });
  if (!t || r.views < 100) { if (!t && r.views >= 1000) unproven.push(`${r.views} | ${r.channel} | ${r.title} | ${Math.round(r.seconds / 60)} min | ${r.id}`); continue; }
  const s = { id: r.id, artist: t.artist, seconds: r.seconds, views: r.views };
  if (theirs(r.channel) || partsOf(t.artist).some((k) => artistKey(ownerName(r.channel)).includes(k) && k.length > 3)) s.own = 1;
  if (t.stage) s.stage = t.stage;
  const weekend = t.weekend || weekendOf(r.title, t.year);
  if (weekend && t.year >= 2012) s.weekend = weekend;
  const at = (times[t.year]?.[artistKey(t.artist)] || []).filter((x) => !s.weekend || !x.weekend || x.weekend === s.weekend);
  const one = (key) => { const v = new Set(at.map((x) => x[key])); return v.size === 1 ? [...v][0] : ''; };
  if (one('day') && (!s.stage || s.stage === one('stage'))) s.day = one('day');
  if (!s.stage && one('stage')) s.stage = one('stage');
  if (!s.weekend && one('weekend')) s.weekend = one('weekend');
  (sets[t.year] ??= []).push(s);
}
let n = 0;
for (const y of Object.keys(sets)) {
  // A short piece on the artist's own channel isn't better than the whole set.
  for (const s of sets[y]) if (s.own && sets[y].some((o) => artistKey(o.artist) === artistKey(s.artist) && o.seconds > s.seconds * 1.4 && o.seconds < 9000)) s.own = 0;
  // Neither is a short piece somebody filmed, next to all of it (sound alone doesn't count).
  const sound = (s) => /\baudio\b/i.test(rows.get(s.id).title);
  sets[y] = sets[y].filter((s) => s.own || !sets[y].some((o) => artistKey(o.artist) === artistKey(s.artist) && (!s.weekend || !o.weekend || o.weekend === s.weekend) && !sound(o) && o.seconds > s.seconds * 1.5 && o.seconds < 9000));
  // Sound alone is only for a set nobody filmed.
  sets[y] = sets[y].filter((s) => !sound(s) || !sets[y].some((o) => !sound(o) && artistKey(o.artist) === artistKey(s.artist) && o.seconds > s.seconds * 0.6));
  sets[y] = withoutDoubles(sets[y].filter((s) => BY_HAND.has(s.id) || played(everyone[y], s.artist)));
  for (const s of sets[y]) { if (!s.own) delete s.own; read.push(`${y} | ${s.artist} | ${[s.day, s.stage, s.weekend && `W${s.weekend}`].filter(Boolean).join(' ')} | ${rows.get(s.id).channel} | ${rows.get(s.id).title} | ${Math.round(s.seconds / 60)} min | ${s.views} | ${s.id}`); }
  n += sets[y].length;
}
// What came out in the year without a festival.
sets[2020] = [{ id: 'jjwilAja7Lc', artist: '20 Years in the Desert', seconds: 6218, views: 7500000, own: 1 }];
fs.writeFileSync(path.join(HOME, 'public/sets.json'), JSON.stringify({ coachella: sets }));
fs.writeFileSync(path.join(HOME, 'lineups.json'), JSON.stringify({ coachella: everyone }));
fs.writeFileSync(path.join(out, 'unproven-coachella.txt'), unproven.sort((a, b) => parseInt(b, 10) - parseInt(a, 10)).join('\n'));
fs.writeFileSync(path.join(out, 'sets-coachella.txt'), read.sort().join('\n'));
console.log(n, 'sets', Object.entries(sets).map(([y, l]) => `${y} ${l.length}`).join(', '));
