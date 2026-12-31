// Makes Ultra's sets.json and lineups.json from lists of YouTube searches: node addons/shared/make-ultra.mjs <flyers' text, .txt> <folder with .tsv files> …
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseTimetable } from '../../public/js/timetable.js';
import { knownNames, onFlyers } from './flyer-names.mjs';
import { FAKE, artistKey, ownerName, ownerOf, partsOf, played, readTitle, whichOf, withoutDoubles } from './titles.js';
import { RULES } from './ultra-rules.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, '../ultra-miami');
const editions = JSON.parse(fs.readFileSync(path.join(OUT, 'public/editions.json'), 'utf8'));
// Ultra's own site has some flyers under another year than the one printed on them.
const REAL = { 'korea-2016': '', 'korea-2016b': 'korea-2016', 'korea-2023': 'korea-2022', 'taiwan-2022': 'taiwan-2020', 'taiwan-2023': 'taiwan-2023 April', 'taiwan-2023n': 'taiwan-2023 December', 'singapore-2016': 'singapore-2017', 'singapore-2017': 'singapore-2016', 'buenos-aires-2013': 'buenos-aires-2012', 'buenos-aires-2014': 'buenos-aires-2013', 'buenos-aires-2015': 'buenos-aires-2014', 'buenos-aires-2016': 'buenos-aires-2015', 'shanghai-2017': 'china-2017', 'beijing-2018': 'china-2018' };
const theirs = (c) => /\bumf ?tv\b/i.test(c || '') || /^(ultra music festival|ultra worldwide|ultra (europe|japan|korea|live)\b.*|be-at\.?tv|resistance)$/i.test(c || '');
// Channels that have another name than whoever plays.
const ALSO = { oliverheldens: ['oliverheldens', 'hilo'], arminvanbuuren: ['arminvanbuuren', 'gaia'], gordo: ['gordo', 'carnage'], drumcodeofficial: ['adambeyer'], drumcode: ['adambeyer'], astateoftrance: ['arminvanbuuren'], afrojack: ['afrojack', 'kapuchon', 'r3jack'], mosimann: ['mosimann'] };
const rows = new Map();
for (const dir of process.argv.slice(3)) for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.tsv'))) for (const line of fs.readFileSync(path.join(dir, f), 'utf8').split('\n')) {
  const [id, seconds, views, channel, ...title] = line.trimEnd().split('\t');
  if (/^[\w-]{11}$/.test(id) && title.length && Number(seconds) >= 1100 && Number(seconds) <= 5 * 3600) rows.set(id, { id, seconds: Math.round(Number(seconds)), views: Number(views) || 0, channel: channel === 'NA' ? '' : channel, title: title.join(' ') });
}
for (const [id, r] of rows) if (FAKE.test(r.title) || /\bstop\b.*,/.test(r.title)) rows.delete(id);

const { days } = parseTimetable(fs.readFileSync(path.join(OUT, 'timetable.txt'), 'utf8'), 'UTC');
const known = knownNames();
for (const d of days) for (const s of d.stages) for (const x of s.sets) known.set(artistKey(x.name), known.get(artistKey(x.name)) || x.name);
// Whoever has a channel of their own name is somebody, and so is whoever two people name.
const times = new Map();
for (const r of rows.values()) {
  const t = readTitle(r.title, RULES);
  if (t) for (const n of new Set([t.artist, ...t.artist.split(/\s+(?:b\db|vs\.?|x|and|λ|feat\.?|ft\.?)\s+|\s*[&+,/]\s*/i)])) {
    const k = artistKey(n), mine = artistKey(ownerName(r.channel)) === k;
    const was = times.get(k) || times.set(k, { from: new Set(), spelled: new Map(), sure: false }).get(k);
    was.from.add(r.channel); was.sure ||= mine;
    was.spelled.set(n, (was.spelled.get(n) || 0) + 1 - (n === n.toUpperCase() && n.length > 5 ? 0.9 : 0));
    if (mine) was.spelled.set(ownerName(r.channel), (was.spelled.get(ownerName(r.channel)) || 0) + 4);
  }
}
for (const [k, v] of times) if (k.length > 1 && !known.has(k) && (v.sure || v.from.size > 1)) known.set(k, [...v.spelled].sort((a, b) => b[1] - a[1])[0][0]);
for (const k of ['ultra', 'umf', 'umftv', 'resistance', 'miami', 'edm', 'festival', 'live', 'beattv']) known.delete(k);

const lineups = onFlyers(process.argv[2], [...known.values()], (n) => REAL[n] ?? n);
// Big names are often drawn, not written: those were looked up on the flyers by eye.
for (const line of fs.readFileSync(path.join(HERE, 'ultra-by-hand.txt'), 'utf8').split('\n').filter((l) => l && !l.startsWith('#'))) {
  const [at, names] = line.split(' | '), [, e, y] = /^(.+?) (\d{4}.*)$/.exec(at);
  const l = ((lineups[e] ??= {})[y] ??= {});
  for (const n of names.split(', ')) {
    if (n.startsWith('-')) { delete l[artistKey(n)]; continue; }
    known.set(artistKey(n), n); // that's how it's written, too
    for (const k of [artistKey(n), ...partsOf(n)]) l[k] = 1;
  }
}
for (const d of days) for (const s of d.stages) for (const x of s.sets) for (const k of [artistKey(x.name), ...partsOf(x.name)]) lineups.miami[2026][k] = 1;
const at2026 = new Map(days.flatMap((d) => d.stages.flatMap((s) => s.sets.map((x) => [artistKey(x.name), [d.label, s.name]]))));

const by = {}, filmed = new Map(), all = [];
for (const r of rows.values()) {
  const t = readTitle(r.title, RULES, { channel: r.channel, known });
  const list = t && editions.find((e) => e.id === t.edition)?.years.filter((y) => Number.parseInt(y.year, 10) === t.year);
  if (!list?.length || r.views < 50) continue;
  // Taiwan had two in 2023: whoever was at only one of them.
  const at = list.length > 1 ? list.filter((y) => played(lineups[t.edition]?.[y.year], t.artist)) : [];
  all.push([r, t, (at.length === 1 ? at[0] : whichOf(list, r.title)).year]);
  for (const k of partsOf(t.artist)) { const w = `${t.edition} ${t.year} ${k}`; filmed.set(w, (filmed.get(w) || new Set()).add(artistKey(r.channel))); }
}
const out = [];
const TIDY = [[/^Afrojack b2b R3HAB$/i, 'R3JACK'], [/【[^】]*】/g, ' '], [/\(\s*\)|\(live\)/gi, ' '], [/^HI-LO \(Oliver Heldens\)/i, 'HI-LO'], [/^BTSM$/i, 'Black Tiger Sex Machine'], [/\bAxwell (?:\/\\|\^|&|x) (?:Sebastian )?Ingrosso$/i, 'Axwell Λ Ingrosso'], [/^Skrillex (?:&|x|and) Diplo$/i, 'Jack Ü'], [/^The Chainsmoker$|^Chainsmokers$/i, 'The Chainsmokers'], [/^Tiësto vs Tiësto/, 'Tiësto'], [/^SJRM$/, 'Sunnery James & Ryan Marciano']];
const byLength = [...known.values()].filter((n) => n.length > 3).sort((a, b) => b.length - a.length);
const tidy = (name) => TIDY.reduce((n, [from, to]) => n.replace(from, to), name).replace(/\s+/g, ' ').trim();
for (const [r, t, year] of all) {
  if (t.artist === 'The Groove Room') continue; // a stage
  t.artist = tidy(t.artist);
  if (!known.has(artistKey(t.artist)) && !partsOf(t.artist).every((k) => known.has(k))) {
    const start = byLength.find((n) => t.artist.toLowerCase().startsWith(`${n.toLowerCase()} `));
    if (start && !/\s(b\db|x|and|vs|with|feat|ft|λ)\b|[&+,/=]/i.test(t.artist.slice(start.length))) t.artist = start;
  }
  const lineup = lineups[t.edition]?.[year];
  const owner = ALSO[artistKey(ownerName(r.channel))] || [artistKey(ownerOf(r.channel, known))];
  const mine = partsOf(t.artist).some((k) => owner.includes(k));
  const sure = theirs(r.channel) || mine || played(lineup, t.artist) || Math.min(...partsOf(t.artist).map((k) => filmed.get(`${t.edition} ${t.year} ${k}`)?.size || 0)) > 2;
  if (!sure || !partsOf(t.artist).every((k) => known.has(k) || theirs(r.channel) || mine)) { out.push(`${t.edition} ${year} | ${t.artist} | ${r.channel} | ${r.title} | ${r.id}${lineup ? '' : ' | NO FLYER'}`); continue; }
  const s = { id: r.id, artist: t.artist, seconds: r.seconds, views: r.views };
  if (theirs(r.channel) || mine) s.own = 1;
  if (t.stage) s.stage = t.stage === 'Main Stage' ? 'Main Stage' : t.stage;
  if (t.edition === 'miami' && year === '2013') {
    const d = /(\d\d?)[-./ ](?:0?3|march)|(?:0?3|march)[-./ ](\d\d?)/i.exec(r.title), n = Number(d?.[1] || d?.[2]);
    s.weekend = n >= 15 && n <= 17 ? 1 : n >= 22 && n <= 24 ? 2 : t.weekend || Number(/(?:week|weekend) ?([12])/i.exec(r.title)?.[1]) || 0;
    if (!s.weekend) delete s.weekend;
  }
  if (t.edition === 'miami' && year === '2026') { const hit = at2026.get(artistKey(t.artist)); if (hit) { [s.day, s.stage] = hit; s.stage = s.stage.replace(/^RESISTANCE (?=.)/, ''); } }
  ((by[t.edition] ??= {})[year] ??= []).push(s);
}
let n = 0;
for (const [e, ys] of Object.entries(by)) for (const [y, l] of Object.entries(ys)) {
  for (const s of l) {
    s.artist = (!/ b2b /i.test(s.artist) && known.get(artistKey(s.artist))) || s.artist.split(/( (?:b2b|&|x|vs\.?) )/i).map((p) => known.get(artistKey(p)) || p).join('');
    s.artist = s.artist.replace(/\b(Armin|Paul|Sander|Laura|Jorn) Van\b/g, '$1 van').replace(/\b(Charlotte) De\b/g, '$1 de');
    s.artist = tidy(s.artist);
    // A piece on the artist's own channel isn't better than the whole set.
    if (s.own && l.some((o) => artistKey(o.artist) === artistKey(s.artist) && o.seconds > s.seconds * 1.4 && o.seconds < 9000)) s.own = 0;
  }
  ys[y] = withoutDoubles(l).filter((s) => { if (!s.own) delete s.own; return true; });
  for (const s of ys[y]) for (const k of [artistKey(s.artist), ...partsOf(s.artist)]) ((lineups[e] ??= {})[y] ??= {})[k] = 1;
  n += ys[y].length;
}
fs.writeFileSync(path.join(OUT, 'public/sets.json'), JSON.stringify(by));
fs.writeFileSync(path.join(OUT, 'lineups.json'), JSON.stringify(lineups));
fs.writeFileSync(path.join(process.argv[3], 'unproven.txt'), out.sort().join('\n'));
console.log(n, 'sets,', out.length, 'left out\n ', Object.entries(by).map(([k, e]) => `${k}: ${Object.entries(e).map(([y, l]) => `${y} ${l.length}`).join(', ')}`).join('\n  '));
