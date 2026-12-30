// Makes lineups.json (who really played, where and when) from set times that fans wrote down, and lineups-by-hand.txt:
// node addons/shared/make-lineups.mjs <folder with p/*.html of clashfinder.com, w/fv<year>.html of festivalviewer.com and all.json>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { artistKey, partsOf } from './titles.js';
import { RULES as edc } from './edc-rules.js';
import { RULES as tml } from './tml-rules.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const from = process.argv[2];
const read = (...p) => fs.readFileSync(path.join(...p), 'utf8');
const plain = (s) => s.replace(/<[^>]+>/g, '').replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(n)).replace(/&quot;/g, '"').replace(/&lt;|&gt;/g, ' ').replace(/&amp;/g, '&').trim();
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const EDITIONS = {
  edc: [['mexico', /m[eé]xico|edcmx/i], ['orlando', /orlando|edco(?!l)/i], ['thailand', /thai|phuket|knguyen774/i], ['korea', /korea/i], ['china', /china|shanghai|guangdong/i], ['colombia', /colombia/i], ['uk', /london|edcuk|\buk\b|milton/i], ['las-vegas', /./]],
  tml: [['winter', /winter|tmlw(?!\d\b)|alpe/i], ['brasil', /bra[sz]il|tmlbr/i], ['thailand', /thai|tmlth/i], ['tomorrowworld', /tomorr?ow ?world/i], ['belgium', /./]],
};
const editions = { edc: JSON.parse(read(HERE, '../edc-las-vegas/public/editions.json')), tml: JSON.parse(read(HERE, '../tomorrowland/public/editions.json')) };
const out = { edc: {}, tml: {} };
const add = (fest, edition, year, name, { day = '', weekend = 0, stage = '' } = {}) => {
  const rules = fest === 'edc' ? edc : tml;
  const at = Object.entries(rules.stages).find(([, m]) => new RegExp(`^(?:${m})$`, 'i').test(stage.trim()))?.[0] || '';
  // "Name (live)", "Name presents …", "hosted by …": the name is what counts.
  const bare = name.replace(/\(.*?\)|\[.*?\]/g, ' ').replace(/\b(live|dj set|sunrise set|sunset set|opening ceremony|closing set)\b/gi, ' ').replace(/\s+/g, ' ').trim();
  const list = ((out[fest][edition] ??= {})[year] ??= {});
  for (const k of new Set([artistKey(name), artistKey(bare)])) if (k.length > 1) { const l = (list[k] ??= []); const v = [day, weekend, at].join('|'); if (!l.includes(v)) l.push(v); }
  const inside = [...name.matchAll(/\(([^)]+)\)/g)].map((m) => m[1]).filter((x) => /\bb\db\b|\bvs\b|&|\+|\bx\b/i.test(x)); // "Turbulences (Space 92 b2b Popof)"
  const both = bare.replace(/:/g, ' ').replace(/\saka\s/gi, ' b2b '); // "A x B presents: C", "A aka B"
  for (const k of [...inside.flatMap(partsOf), ...partsOf(both), ...partsOf(bare), ...partsOf(bare.replace(/\s+(?:w\/|hosted by|presents?|pres\.?|:|-)\s.*$/i, ''))]) if (k.length > 1) list[k] ??= [];
};
const yearOf = (fest, edition, date) => {
  const l = editions[fest].find((e) => e.id === edition)?.years.filter((y) => Number.parseInt(y.year, 10) === date.getUTCFullYear()) || [];
  return (l.find((y) => y.year.includes(date.toLocaleString('en-US', { month: 'long', timeZone: 'UTC' }))) || l[0])?.year || String(date.getUTCFullYear());
};

// Fans planned these before the festival was canceled: nobody played those times.
const NEVER = new Set(['edc2020', 'edclv2020', 'tml2020w1', 'tml2020w2', 'tlw20']);
const about = JSON.parse(read(from, 'all.json'));
const seen = {};
for (const f of fs.readdirSync(path.join(from, 'p')).filter((x) => x.endsWith('.html'))) {
  const id = f.replace('.html', '');
  if (NEVER.has(id)) continue;
  const words = `${id} ${about[id]?.desc || ''}`;
  const fest = /tomorr?ow ?(land|world)|tomorrland|\btml|tmrw|tmrweek/i.test(words) ? 'tml' : 'edc';
  const edition = EDITIONS[fest].find(([, m]) => m.test(words))[0];
  const weekend = fest === 'tml' && edition === 'belgium' ? Number(/w(?:eek(?:end)?)? ?([123])\b/i.exec(words)?.[1] || 0) : 0;
  const html = read(from, 'p', f);
  for (const part of html.split(/<div class="day" data-day="/).slice(1)) {
    const date = new Date(Number(part.slice(0, 13)) + 3600e3);
    const year = yearOf(fest, edition, date);
    let stage = '';
    for (const m of part.matchAll(/class="stageName">([\s\S]*?)<\/p>|class="actNm">([\s\S]*?)<\/h6>/g)) { if (m[1] !== undefined) stage = plain(m[1]); else add(fest, edition, year, plain(m[2]), { day: DAYS[date.getUTCDay()], weekend, stage }); }
    seen[`${fest} ${edition} ${year}`] = (seen[`${fest} ${edition} ${year}`] || new Set()).add(id);
  }
}
for (const f of fs.readdirSync(path.join(from, 'w')).filter((x) => /^fv\d{4}\.html$/.test(x))) {
  const year = f.slice(2, 6);
  for (const m of read(from, 'w', f).matchAll(/data-stage="([^"]*)"\s+data-weekend="Weekend (\d)"\s+data-day="(\w+)">\s*<td class="td-artist">([\s\S]*?)<\/td>/g)) add('tml', 'belgium', year, plain(m[4]), { stage: plain(m[1]), weekend: /^201[4789]$/.test(year) ? Number(m[2]) : 0, day: m[3] });
  seen[`tml belgium ${year}`] = new Set(['festivalviewer']);
}
for (const line of read(HERE, 'lineups-by-hand.txt').split('\n')) {
  const [where, source, names] = line.split(' | ');
  if (!names || /^(#|coa )/.test(line)) continue; // Coachella's are for make-coachella.mjs
  const [, fest, edition, year] = /^(\S+) (\S+) (.+)$/.exec(where);
  const day = /, (Friday|Saturday|Sunday)$/.exec(source)?.[1] || '';
  for (const n of names.split(', ')) add(fest, edition, year, n.trim(), { day });
  (seen[`${fest} ${edition} ${year}`] ??= new Set()).add(source);
}
fs.writeFileSync(path.join(HERE, 'lineups.json'), JSON.stringify(out));
for (const [fest, id] of [['edc', 'edc-las-vegas'], ['tml', 'tomorrowland']]) fs.writeFileSync(path.join(HERE, '..', id, 'lineups.json'), JSON.stringify(Object.fromEntries(Object.entries(out[fest]).map(([e, ys]) => [e, Object.fromEntries(Object.entries(ys).map(([y, l]) => [y, Object.fromEntries(Object.keys(l).map((k) => [k, 1]))]))]))));
for (const [k, v] of Object.entries(seen).sort()) { const [a, b, ...c] = k.split(' '); console.log(k, Object.keys(out[a][b][c.join(' ')] || {}).length, 'names:', [...v].join(', ')); }
