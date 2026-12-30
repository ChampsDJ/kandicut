// Makes sets.json of both add-ons from lists of YouTube searches: node addons/shared/make-sets.mjs <folder with .tsv files> …
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseTimetable } from '../../public/js/timetable.js';
import { FAKE, artistKey, ownerName, ownerOf, partsOf, played as didPlay, readTitle, whichOf, withoutDoubles } from './titles.js';
import { RULES as edc } from './edc-rules.js';
import { RULES as tml } from './tml-rules.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const rows = new Map();
const CHECKED = fs.readFileSync(path.join(HERE, 'known-artists.txt'), 'utf8').split('\n').filter(Boolean); // looked at by hand, and written like this
const lineups = JSON.parse(fs.readFileSync(path.join(HERE, 'lineups.json'), 'utf8'));
const BY_HAND = new Map(fs.readFileSync(path.join(HERE, 'videos-by-hand.txt'), 'utf8').split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split(' | ')));
const theirs = (c) => /^(insomniac|tomorrowland|edc\b|one world radio)/i.test(c || '');
for (const dir of process.argv.slice(2)) for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.tsv'))) for (const line of fs.readFileSync(path.join(dir, f), 'utf8').split('\n')) {
  const [id, seconds, views, channel, ...title] = line.trimEnd().split('\t');
  if (/^[\w-]{11}$/.test(id) && title.length && Number(seconds) >= 1100 && Number(seconds) <= 6 * 3600 && BY_HAND.get(id) !== '-') rows.set(id, { id, seconds: Math.round(Number(seconds)), views: Number(views) || 0, title: title.join(' '), channel });
}
// Whoever makes up one set makes up more.
const fakers = new Set([...rows.values()].filter((r) => FAKE.test(r.title) && /\bedc\b|electric daisy|tomorrow ?(land|world)/i.test(r.title) && !theirs(r.channel) && !CHECKED.some((n) => artistKey(n) === artistKey(r.channel))).map((r) => r.channel));
const gone = [];
for (const r of [...rows.values()]) if (fakers.has(r.channel)) { rows.delete(r.id); gone.push(`${r.channel}: ${r.title}`); }
fs.writeFileSync(path.join(process.argv[2], 'fakers.txt'), gone.sort().join('\n'));
for (const [addon, rules, main, years] of [['edc-las-vegas', edc, 'las-vegas', JSON.parse(fs.readFileSync(path.join(HERE, '../edc-las-vegas/public/editions.json')))], ['tomorrowland', tml, 'belgium', JSON.parse(fs.readFileSync(path.join(HERE, '../tomorrowland/public/editions.json')))]]) {
  // Who played when and where in 2026, from the add-on's own set times.
  const { days } = parseTimetable(fs.readFileSync(path.join(HERE, '..', addon, 'timetable.txt'), 'utf8'), 'UTC');
  const played = new Map();
  for (const d of days) for (const s of d.stages) for (const x of s.sets) { const k = artistKey(x.name.replace(/\(.*\)/, '')); played.set(k, [...(played.get(k) || []), { day: d.label.replace(/^Weekend \d+ /, ''), weekend: Number(/^Weekend (\d)/.exec(d.label)?.[1]) || 0, stage: s.name }]); }
  // Everybody who's known to play there: from the set times, from titles that name an artist at least twice, and with a channel of that name.
  const times = new Map();
  for (const other of [edc, tml]) for (const r of rows.values()) {
    const t = readTitle(r.title, other);
    if (!t) continue;
    const names = t.artist.split(/\s+(?:b\db|vs\.?|x|and|λ|feat\.?|ft\.?)\s+|\s*[&+,/]\s*/i).filter(Boolean);
    for (const n of new Set([t.artist, ...names])) {
      const k = artistKey(n);
      const was = times.get(k) || times.set(k, { from: new Set(), spelled: new Map(), sure: false }).get(k);
      const mine = artistKey(ownerName(r.channel)) === k;
      was.from.add(r.channel); was.sure ||= mine || theirs(r.channel) || (k.length > 3 && artistKey(r.channel).includes(k));
      was.spelled.set(n, (was.spelled.get(n) || 0) + 1);
      if (mine) was.spelled.set(ownerName(r.channel), (was.spelled.get(ownerName(r.channel)) || 0) + 6);
    }
  }
  const known = new Map([...times].filter(([k, v]) => k.length > 1 && (v.sure || v.from.size > 1)).map(([k, v]) => [k, [...v.spelled].sort((x, y) => y[1] - x[1])[0][0]]));
  for (const n of CHECKED) known.set(artistKey(n), n);
  for (const d of days) for (const s of d.stages) for (const x of s.sets) known.set(artistKey(x.name), x.name);
  for (const k of ['insomniac', 'insomniacevents', 'tomorrowland', 'edc', 'edm', 'festival']) known.delete(k);
  const byLength = [...known.values()].filter((n) => n.length > 3).sort((x, y) => y.length - x.length);
  const unknown = [];
  const by = {};
  for (const r of rows.values()) {
    const t = readTitle(r.title, rules, { channel: r.channel, known });
    if (t && BY_HAND.has(r.id)) t.year = Number(BY_HAND.get(r.id));
    if (!t || t.year > new Date().getFullYear() || r.views < 100) continue;
    // Words behind a known name say nothing about who plays; a name nobody else has, and no channel, is no artist.
    if (!known.has(artistKey(t.artist))) {
      const start = byLength.find((n) => t.artist.toLowerCase().startsWith(`${n.toLowerCase()} `));
      if (start && !/\s(b\db|x|and|vs|with|pres\w*|feat|ft|λ)\b|[&+,/=]/i.test(t.artist.slice(start.length))) t.artist = start;
      else if (!partsOf(t.artist).every((k) => known.has(k)) && !(partsOf(t.artist).length > 1 && partsOf(t.artist).some((k) => known.has(k)))) { unknown.push(`${t.artist} [${r.channel}]`); continue; }
    }
    // Two editions in one year (January and December): the date in the title says which, or else it's the first.
    const list = years.find((e) => e.id === t.edition)?.years.filter((y) => Number.parseInt(y.year, 10) === t.year) || [];
    const at = whichOf(list, r.title);
    if (!at) continue;
    const s = { id: r.id, artist: t.artist, seconds: r.seconds, views: r.views };
    if (theirs(r.channel) || partsOf(t.artist).includes(artistKey(ownerOf(r.channel, known)))) s.own = 1;
    if (t.stage) s.stage = t.stage;
    if (t.weekend) s.weekend = t.weekend;
    if (t.edition === main && t.year === 2026) {
      const hit = (played.get(artistKey(t.artist)) || []).filter((p) => !s.weekend || p.weekend === s.weekend);
      if (hit.length === 1) { s.day = hit[0].day; s.stage = hit[0].stage; if (hit[0].weekend) s.weekend = hit[0].weekend; }
    }
    ((by[t.edition] ??= {})[at.year] ??= []).push(s);
  }
  // Only who really played there: what the festival itself put online, or somebody who's in the set times, on the poster or in the festival's own videos.
  const fest = addon === 'tomorrowland' ? 'tml' : 'edc';
  const unproven = [], moved = [];
  // Fans' set times aren't always complete. Whoever three different people filmed there was there. Counted before anything is thrown out as a double.
  const filmed = new Map();
  for (const r of rows.values()) { const t = readTitle(r.title, rules, { channel: r.channel, known }); if (t) for (const k of partsOf(t.artist)) { const w = `${t.edition} ${t.year} ${k}`; filmed.set(w, (filmed.get(w) || new Set()).add(artistKey(r.channel))); } }
  const seenBy = (e, y, artist) => Math.min(...partsOf(artist).map((k) => filmed.get(`${e} ${Number.parseInt(y, 10)} ${k}`)?.size || 0));
  for (const [e, ys] of Object.entries(by)) for (const [y, l] of Object.entries(ys)) {
    const lineup = lineups[fest][e]?.[y];
    const official = Object.fromEntries(l.filter((s) => theirs(rows.get(s.id).channel)).flatMap((s) => [artistKey(s.artist), ...partsOf(s.artist)]).map((k) => [k, []]));
    ys[y] = l.filter((s) => {
      const r = rows.get(s.id);
      if (theirs(r.channel) || seenBy(e, y, s.artist) > 2 || didPlay({ ...lineup, ...official }, s.artist)) return true;
      // The other edition of that year (January and December), if they played there.
      const other = Object.keys(lineups[fest][e] || {}).find((z) => z !== y && Number.parseInt(z, 10) === Number.parseInt(y, 10) && didPlay(lineups[fest][e][z], s.artist));
      if (other) { moved.push([e, other, s]); return false; }
      unproven.push(`${e} ${y} | ${s.artist}${s.own ? ' (own)' : ''} | ${r.channel} | ${r.title} | ${r.id}${lineup ? '' : ' | NO LINEUP'}`);
      return false;
    });
    for (const [me, my, m] of moved.splice(0)) (by[me][my] ??= []).push(m);
    // Played once that year: then that's the day and the stage.
    for (const s of ys[y]) {
      if (y === '2014' && /^(axwellingrosso|svenvath)$/.test(artistKey(s.artist))) continue; // the title's own date says another day
      const at = (lineup?.[artistKey(s.artist)] || []).map((x) => x.split('|')).filter(([, w]) => !s.weekend || !Number(w) || Number(w) === s.weekend);
      const one = (i) => { const v = new Set(at.map((x) => x[i])); return v.size === 1 ? [...v][0] : ''; };
      if (!s.day && one(0) && (!s.stage || !one(2) || s.stage === one(2))) s.day = one(0);
      if (!s.stage && one(2)) s.stage = one(2);
    }
  }
  fs.writeFileSync(path.join(process.argv[2], `unproven-${addon}.txt`), unproven.sort().join('\n'));
  // One way to write each name: the festival's own, the artist's own, or else how most people do.
  const best = new Map([...days].flatMap((d) => d.stages.flatMap((x) => x.sets.map((y) => [artistKey(y.name), y.name]))).filter(([, v]) => v !== v.toUpperCase()));
  const all = Object.values(by).flatMap((e) => Object.values(e).flat());
  for (const s of all) { const k = artistKey(s.artist); s.artist = (best.get(k) || known.get(k) || s.artist).replace(/\b(Charlotte) De\b/g, '$1 de').replace(/\b(Armin|Paul|Sander) Van\b/g, '$1 van'); }
  // A short piece on the artist's own channel isn't better than the whole set.
  for (const e of Object.values(by)) for (const l of Object.values(e)) for (const s of l) if (s.own && l.some((o) => artistKey(o.artist) === artistKey(s.artist) && o.seconds > s.seconds * 1.4 && o.seconds < 9000)) s.own = 0;
  // One recording under two years or editions: only where the festival, the artist or most people have it.
  const every = Object.entries(by).flatMap(([e, ys]) => Object.entries(ys).flatMap(([y, l]) => l.map((s) => ({ s, y, e })))).sort((a, b) => (b.s.own || 0) - (a.s.own || 0) || b.s.views - a.s.views);
  const once = new Map(), wrong = new Set();
  for (const x of every) { const k = artistKey(x.s.artist); const l = once.get(k) || []; if (l.some((o) => (o.y !== x.y || o.e !== x.e) && !x.s.own && o.s.seconds === x.s.seconds && Math.abs(x.s.seconds - 3600) > 60 && !/\d[./-]\d\d?[./-]\d/.test(rows.get(x.s.id).title))) wrong.add(x.s.id); else once.set(k, [...l, x]); }
  for (const e of Object.values(by)) for (const y of Object.keys(e)) e[y] = e[y].filter((s) => !wrong.has(s.id));
  let n = 0;
  for (const e of Object.values(by)) for (const y of Object.keys(e)) { e[y] = withoutDoubles(e[y]); n += e[y].length; for (const s of e[y]) if (!s.own) delete s.own; if (!e[y].length) delete e[y]; }
  fs.writeFileSync(path.join(HERE, '..', addon, 'public', 'sets.json'), JSON.stringify(by));
  fs.writeFileSync(path.join(process.argv[2], `unknown-${addon}.txt`), [...new Set(unknown)].sort().join('\n'));
  console.log(addon, n, 'sets', Object.entries(by).map(([k, e]) => `${k}: ${Object.entries(e).map(([y, l]) => `${y} ${l.length}`).join(', ')}`).join('\n  '));
}
