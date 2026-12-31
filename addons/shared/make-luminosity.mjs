// Makes Luminosity's sets.json and lineups.json: node addons/shared/make-luminosity.mjs <its channel's videos, .tsv> <flyers' text, .txt>
// Only what the festival's own channel has, so everything is proven.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseTimetable } from '../../public/js/timetable.js';
import { onFlyers } from './flyer-names.mjs';
import { artistKey, partsOf, readTitle } from './titles.js';
import { RULES } from './lumi-rules.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, '../luminosity');
const editions = JSON.parse(fs.readFileSync(path.join(OUT, 'public/editions.json'), 'utf8'));
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
// What's left of what kind of set it was, and slips of the pen.
const TIDY = [[/ (Platipus|BOSH|3h|part 2|3\.0|(?<!Art of )Trance|BXR|Tech-Trance|4H In Search Of Sunrise|ISOS|Producer|3 Hours '15 Years Of Trance')$/i, ''], [/ presents? Hybrid Live,$/i, ' pres. Hybrid Live'], [/ presents?\.? | pres /gi, ' pres. '], [/^Collide1$/, ''], [/Kand1/, 'Kandi'], [/^Craig Connely$/, 'Craig Connelly'], [/Suckely/, 'Suckley'], [/^Talla 2XL$/, 'Talla 2XLC'], [/^Giuseppe b2b/, 'Giuseppe Ottaviani b2b'], [/^AEROFOIL$/, 'Aerofoil'], [/^Scott bond/, 'Scott Bond'], [/^Pure NRG$/, 'Pure NRG']];
const tidy = (n) => TIDY.reduce((x, [from, to]) => x.replace(from, to), n).trim();
const by = { beach: { 2020: [{ id: '', artist: 'Roger Shah pres. Sunlounger', seconds: 0, views: 0, own: 1 }] } };
const spelled = new Map();
const { days } = parseTimetable(fs.readFileSync(path.join(OUT, 'timetable.txt'), 'utf8'), 'UTC');
const rows = fs.readFileSync(process.argv[2], 'utf8').split('\n').map((l) => l.trimEnd().split('\t')).filter(([id, s]) => /^[\w-]{11}$/.test(id) && Number(s) >= 1100 && Number(s) <= 6 * 3600);
for (const [id, seconds, views, , ...words] of rows) {
  const title = words.join(' ');
  if (/2020 Broadcast - Roger Shah/.test(title)) Object.assign(by.beach[2020][0], { id, seconds: Math.round(seconds), views: Number(views) || 0 });
  const t = readTitle(title, RULES);
  if (!t || !editions.find((e) => e.id === t.edition)?.years.some((y) => y.year === String(t.year))) continue;
  const s = { id, artist: tidy(t.artist), seconds: Math.round(seconds), views: Number(views) || 0, own: 1 };
  if (t.stage) s.stage = t.stage;
  else if (/tech-trance/i.test(title)) s.stage = 'Tech-Trance';
  const d = /(\d\d)-(\d\d)-(20\d\d)/.exec(title), at = d ? Date.UTC(d[3], d[2] - 1, d[1]) : Date.parse(`${/\[(\w+ \d+, 20\d\d)\]/.exec(title)?.[1]} UTC`);
  if (at) s.day = DAYS[new Date(at).getUTCDay()];
  const hit = t.edition === 'beach' && t.year === 2026 && !t.stage ? days.flatMap((x) => x.stages.flatMap((y) => y.sets.filter((z) => artistKey(z.name) === artistKey(s.artist)).map(() => [x.label, y.name]))) : [];
  if (hit.length === 1) [s.day, s.stage] = hit[0];
  const list = ((by[t.edition] ??= {})[t.year] ??= []);
  if (list.some((o) => partsOf(o.artist).join() === partsOf(s.artist).join() && Math.abs(o.seconds - s.seconds) <= 3)) continue; // the same one, twice
  list.push(s);
  const k = artistKey(s.artist), was = spelled.get(k) || spelled.set(k, new Map()).get(k);
  was.set(s.artist, (was.get(s.artist) || 0) + 1);
}
// A piece of a set only counts when the whole one isn't there.
for (const e of Object.values(by)) for (const [y, l] of Object.entries(e)) e[y] = l.filter((s) => !/^Part/.test(s.stage || '') || !l.some((o) => o !== s && !/^Part/.test(o.stage || '') && artistKey(o.artist) === artistKey(s.artist))).sort((a, b) => b.views - a.views);
const lineups = onFlyers(process.argv[3], [...spelled.values()].flatMap((m) => [...m.keys()]));
let n = 0;
for (const [e, ys] of Object.entries(by)) for (const [y, l] of Object.entries(ys)) for (const s of l) {
  n += 1;
  s.artist = [...spelled.get(artistKey(s.artist)) || [[s.artist, 1]]].sort((a, b) => b[1] - a[1])[0][0];
  for (const k of [artistKey(s.artist), ...partsOf(s.artist)]) ((lineups[e] ??= {})[y] ??= {})[k] = 1;
}
for (const d of days) for (const s of d.stages) for (const x of s.sets) for (const k of [artistKey(x.name), ...partsOf(x.name)]) lineups.beach[2026][k] = 1;
fs.writeFileSync(path.join(OUT, 'public/sets.json'), JSON.stringify(by));
fs.writeFileSync(path.join(OUT, 'lineups.json'), JSON.stringify(lineups));
console.log(n, 'sets', Object.entries(by).map(([k, e]) => `${k}: ${Object.entries(e).map(([y, l]) => `${y} ${l.length}`).join(', ')}`).join('\n  '));
