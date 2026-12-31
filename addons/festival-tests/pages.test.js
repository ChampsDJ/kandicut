// The five festivals, for real: their set times, and their own pages clicked through. Run from KandiCUT: node --test addons/festival-tests/*.test.js
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT, startServer, tempDir } from '../../test/helpers/harness.js';
import { openBrowser } from '../../test/helpers/browser.js';
import { parseTimetable, timesFor } from '../../public/js/timetable.js';
import { COPIES } from '../shared/sync.mjs';
import { played, readTitle, whichOf, withoutDoubles } from '../shared/titles.js';
import { RULES as EDC } from '../shared/edc-rules.js';
import { RULES as TML } from '../shared/tml-rules.js';
import { RULES as COA } from '../shared/coa-rules.js';
import { RULES as ULTRA } from '../shared/ultra-rules.js';
import { RULES as LUMI } from '../shared/lumi-rules.js';
import { feathersFor, placeYears } from '../edc-las-vegas/public/owl.js';
import { addonFiles } from './look.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const IDS = ['coachella', 'edc-las-vegas', 'luminosity', 'tomorrowland', 'ultra-miami'];
const tmp = tempDir('fests');
after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
const files = addonFiles(IDS);
const config = { outputDir: tmp, setsDir: tmp, preset: 'Any Show', presets: [], ytdlpPath: path.join(HERE, 'fake-twitch.mjs'), streamlinkPath: path.join(ROOT, 'test/fixtures/fake-streamlink.mjs') };
const time = (ms, timeZone) => new Date(ms).toLocaleTimeString('en-GB', { timeZone, hour: '2-digit', minute: '2-digit' });

for (const id of IDS) test(`${id}: every line is read, nobody overlaps on a stage, and set lengths make sense`, async () => {
  const { festival, preset } = await import(`../${id}/addon.mjs`);
  const { days, problems } = parseTimetable(String(files[`addons/${id}/timetable.txt`]), preset.settings.timeZone);
  assert.deepEqual(problems, []);
  const odd = [];
  for (const d of days) for (const s of d.stages) s.sets.forEach((x, i) => {
    const min = (x.end - x.start) / 60000;
    if (min < 10 || min > 300) odd.push(`${d.date} ${s.name} ${x.name}: ${min} min`);
    if (s.sets[i + 1] && s.sets[i + 1].start < x.end) odd.push(`${d.date} ${s.name}: ${x.name} overlaps ${s.sets[i + 1].name}`);
  });
  assert.deepEqual(odd, []);
  const names = new Set(days.flatMap((d) => d.stages.map((s) => s.name)));
  for (const s of Object.keys(festival.stages)) assert.ok(names.has(s), `${s} is on the timetable`);
  // Its own recordings find their set times again.
  for (const d of days) for (const s of d.stages) assert.ok(timesFor(`${festival.name} ${d.date.slice(0, 4)} ${d.label} - ${s.name}`, { days, zone: preset.settings.timeZone, startedAt: s.sets[0].start, duration: 3600 }).startsWith(`${s.name}\n${time(s.sets[0].start, preset.settings.timeZone)}`), `${d.label} ${s.name}`);
});

test('what the add-ons share is the same in each', () => {
  for (const [from, to] of COPIES) assert.equal(fs.readFileSync(to, 'utf8'), fs.readFileSync(from, 'utf8'), `${to}: run node addons/shared/sync.mjs`);
});

test('titles of videos', () => {
  const edc = (t) => { const x = readTitle(t, EDC); return x && [x.edition, x.year, x.artist, x.stage, x.weekend].filter(Boolean).join(' / '); };
  const tml = (t) => { const x = readTitle(t, TML); return x && [x.edition, x.year, x.artist, x.stage, x.weekend].filter(Boolean).join(' / '); };
  assert.equal(edc('Dom Dolla Live @ EDC Las Vegas, 2024 (circuitGROUNDS)'), 'las-vegas / 2024 / Dom Dolla / circuitGROUNDS');
  assert.equal(edc('DJ SNAKE - Live @ EDC KOREA 2019'), 'korea / 2019 / DJ Snake');
  assert.equal(edc('EDC Orlando 2025 - Ganja White Night Full Set'), 'orlando / 2025 / Ganja White Night');
  assert.equal(edc('WORSHIP @ EDC Las Vegas 2024 | cosmicMEADOW | Sub Focus, Dimension'), 'las-vegas / 2024 / WORSHIP / cosmicMEADOW');
  assert.equal(edc('2026/12/18 - EDC Thailand - Above and Beyond'), 'thailand / 2026 / Above and Beyond');
  assert.equal(tml('Dimitri Vegas & Like Mike - Live At Tomorrowland 2024 Mainstage (FULL SET 4K UHD)'), 'belgium / 2024 / Dimitri Vegas & Like Mike / Mainstage');
  assert.equal(tml('Swedish House Mafia WE2 | Tomorrowland 2024'), 'belgium / 2024 / Swedish House Mafia / 2');
  assert.equal(tml('TomorrowWorld 2014 | Steve Aoki'), 'tomorrowworld / 2014 / Steve Aoki');
  assert.equal(edc('Subtronics EDC Mexico 2026 Ful'), 'mexico / 2026 / Subtronics');
  assert.equal(edc('DonDiablo LIVE @ EDC Las Vegas 2017'), 'las-vegas / 2017 / Don Diablo');
  assert.equal(edc('SPACE 92 @ EDC Mexico 2025'), 'mexico / 2025 / Space 92');
  assert.equal(tml('Lost Frequencies | Tomorrowland 2019'), 'belgium / 2019 / Lost Frequencies');
  for (const t of ['EDC Las Vegas 2024 aftermovie', 'EDC 2026 Thailand LIVE 🎧 Martin Garrix, DJ Snake | Mainstage EDM', 'Tiësto live at Ultra 2019', 'EDC full set', 'Tiësto EDC 2018 and EDC 2019', '']) assert.equal(edc(t), null, t);
  const twice = [{ year: '2026 January' }, { year: '2026 December' }];
  assert.deepEqual(['EDC Thailand 2026', '2026/12/18 - EDC Thailand', 'EDC Thailand Dec 2026'].map((t) => whichOf(twice, t).year), ['2026 January', '2026 December', '2026 December']);
});

test('sets on somebody\'s own channel, and nothing twice', () => {
  const known = new Map([['tiesto', 'Tiësto'], ['kshmr', 'KSHMR']]);
  const on = (channel, title) => readTitle(title, EDC, { channel, known })?.artist;
  assert.equal(on('Tiësto', 'Live at EDC Las Vegas 2024 (Full Set)'), 'Tiësto', "the channel's name, when the title has none");
  assert.equal(on('KSHMRVEVO', 'EDC Las Vegas 2023 Full Set'), 'KSHMR');
  assert.equal(on('Tiësto', 'KSHMR | EDC Las Vegas 2023'), 'KSHMR', 'somebody else, on that channel');
  assert.equal(on('Some Fan', 'EDC Las Vegas 2023 Full Set'), undefined);
  assert.equal(on('Best Damn EDC', 'The Ultimate Mini Kit for EDC 2024'), undefined, 'pocket knives');
  for (const t of ['EDC Las Vegas 2026 | Tiësto x KSHMR | Mainstage EDM Live Set 2026', 'EDC Las Vegas 2025 | Kygo vs Meduza | Epic Live Performance']) assert.equal(on('EDM Whatever', t), undefined, 'made up');
  let n = 0;
  const left = (...l) => withoutDoubles(l.map(([artist, seconds, more]) => ({ id: `v${n += 1}`, artist, seconds, views: 10, ...more }))).map((s) => `${s.artist} ${s.seconds}`).sort();
  assert.deepEqual(left(['A b2b B', 3000], ['B & A', 2900], ['b vs. a', 3300]), ['A b2b B 3000'], 'the same two, in any order');
  assert.deepEqual(left(['A', 3000, { views: 900 }], ['A', 3100, { own: 1 }]), ['A 3100'], "the artist's own goes first");
  assert.deepEqual(left(['A', 3000], ['A b2b B', 3002]), ['A 3000'], 'one recording, two titles');
  assert.deepEqual(left(['A', 3000], ['A b2b B', 4000], ['A presents C', 5000]), ['A 3000', 'A b2b B 4000', 'A presents C 5000'], 'three shows');
  assert.deepEqual(left(['A', 3600, { weekend: 1 }], ['A', 3601, { weekend: 2 }], ['A', 3500]), ['A 3600', 'A 3601'], 'two weekends');
});

test('only who really played there', () => {
  const lineup = { tiesto: 1, blacktigersexmachine: 1, kaiwachi: 1, djdiesel: 1, martingarrix: 1, subtronics: 1, levelup: 1 };
  for (const n of ['Tiësto', 'BTSM', 'Black Tiger Sex Machine b2b Kai Wachi', 'Skull Machine', 'Diesel', 'LEVELTRONICS', 'Martin Garrix & Tiësto']) assert.equal(played(lineup, n), true, n);
  for (const n of ['Mossy Newcomer', 'Tiësto b2b Mossy Newcomer', '', 'constructor']) assert.equal(played(lineup, n), false, n);
  assert.equal(played(undefined, 'Tiësto'), false, 'nobody knows');
});

test('a feather for every year, also the next ones', () => {
  for (const n of [1, 2, 3, 4, 17, 18, 19, 25, 30]) {
    const placed = placeYears(Array.from({ length: n }, (_, i) => ({ year: String(2011 + i) })));
    assert.ok(placed.every((p) => p.out >= 0 && p.out < feathersFor(n)), `${n} years fit`);
    assert.equal(new Set(placed.map((p) => `${p.side} ${p.out}`)).size, n, `${n} feathers`);
  }
  assert.deepEqual(placeYears([{ year: 'a' }, { year: 'b' }, { year: 'c' }]).map((p) => [p.side, p.out]), [[-1, 0], [1, 0], [1, 1]], 'close to the owl, and outward');
});

test('titles with bands: whoever of that year\'s line-up is in it', () => {
  const lineups = { 1999: { beck: 'Beck', tool: 'Tool' }, 2006: { tool: 'Tool', daftpunk: 'Daft Punk' }, 2010: { jayz: 'Jay-Z', thedeadweather: 'The Dead Weather' }, 2018: { asaprocky: 'A$AP Rocky', beyonce: 'Beyoncé' }, 2023: { air: 'Air', fourtet: 'Four Tet', fredagain: 'Fred again..', saharahotnights: 'Sahara Hotnights' } };
  const read = (t, channel = 'Some Fan') => { const x = readTitle(t, COA, { channel, lineups }); return x && [x.year, x.artist, x.stage, x.weekend].filter(Boolean).join(' / '); };
  assert.equal(read('TOOL - Live - COACHELLA 1999 (Full Concert)'), '1999 / Tool');
  assert.equal(read('Jay Z Coachella Festival 2010'), '2010 / Jay-Z');
  assert.equal(read('Dead Weather - coachella 2010 (full show)'), '2010 / The Dead Weather');
  assert.equal(read('ASAP Rocky at Coachella 2018 Weekend 2'), '2018 / A$AP Rocky / 2');
  assert.equal(read('Beyonce COACHELLA 2018 Sahara Tent W1'), '2018 / Beyoncé / Sahara / 1');
  assert.equal(read('Four Tet x Fred again.. Coachella 2023'), '2023 / Four Tet b2b Fred again..');
  assert.equal(read('Daft Punk - Coachella, the whole show'), '2006 / Daft Punk', 'no year, but they were there once');
  assert.equal(read('Tool - Coachella, the whole show'), null, 'twice: nobody knows which');
  assert.equal(read('Live at Coachella 2018', 'Beyoncé'), '2018 / Beyoncé', 'on their own channel');
  assert.equal(read('Coachella 2023 open air fun'), null, 'a word, not the band');
  for (const t of ['Beck reaction Coachella 1999', 'Mossy Newcomer Coachella 1999', 'Tool Coachella 1999 Part 2/4', 'Tool Lollapalooza and Coachella 1999', 'Daft Punk 2006', 'Tool Coachella 1999 and 2006', 'Beck constructor __proto__']) assert.equal(read(t), null, t);
});

test('titles of Ultra and Luminosity', () => {
  const read = (rules) => (t, channel = '') => { const x = readTitle(t, rules, { channel, known: new Map([['tiesto', 'Tiësto']]) }); return x && [x.edition, x.year, x.artist, x.stage, x.weekend].filter(Boolean).join(' / '); };
  const ultra = read(ULTRA), lumi = read(LUMI);
  assert.equal(ultra('MARTIN GARRIX LIVE @ ULTRA MUSIC FESTIVAL MIAMI 2025'), 'miami / 2025 / Martin Garrix');
  assert.equal(ultra('Hardwell Live at Ultra Europe 2017 [FULL HD]'), 'europe / 2017 / Hardwell');
  assert.equal(ultra('Alesso Road to Ultra Taiwan 2015'), 'taiwan / 2015 / Alesso', 'its smaller ones');
  assert.equal(ultra('Armin van Buuren live at Ultra Music Festival Miami 2022 | UMF (ASOT Stage)'), 'miami / 2022 / Armin van Buuren / ASOT Stage');
  assert.equal(ultra('W&W - Live at Ultra Europe 2017'), 'europe / 2017 / W&W');
  assert.equal(ultra('Virtual Self FULL live Ultra Music Festival Miami 2018'), 'miami / 2018 / Virtual Self');
  for (const t of ['ULTRA Miami 2025 - Warm Up Mix', 'Ultra Miami 2024 #RESISTANCE Mix', 'Astral Projection – Full Live Set @ Ozora Festival 2026 | 4K Ultra HD (UHD)', 'Ultra Europe 2019 Aftermovie', 'KASIA LIVE @ ULTRA MIAMI MUSIC WEEK 2024', 'Tiësto @ EDC Las Vegas 2018 4K Ultra', '']) assert.equal(ultra(t), null, t);
  assert.equal(lumi('Bryan Kearney [FULL SET] @ Luminosity Beach Festival 27-06-2015'), 'beach / 2015 / Bryan Kearney');
  assert.equal(lumi('Fred Baker (Classics) live at Luminosity Beach Festival 2023 #LBF23'), 'beach / 2023 / Fred Baker / Classics');
  assert.equal(lumi('Siskin live at Luminosity Beach Festival 2023 // INFINITY Stage #LBF23'), 'beach / 2023 / Siskin / Infinity Stage');
  assert.equal(lumi('Paul van Dyk - Live from the Luminosity Beach Festival 2022 #LBF22'), 'beach / 2022 / Paul van Dyk');
  assert.equal(lumi('Sneijder live from THIS IS TRANCE ▪ Amsterdam Dance Event [October 21, 2022]'), 'ade / 2022 / Sneijder');
  assert.equal(lumi('Will Atkinson (full set) @ Luminosity Trance Gathering, Amsterdam 14-02-2014'), 'gathering / 2014 / Will Atkinson');
  assert.equal(lumi('Ruben de Ronde pres. NRG2000 live at Luminosity Beach Festival 2026 #LBF26'), 'beach / 2026 / Ruben de Ronde pres. NRG2000');
  for (const t of ['Suncatcher @ Luminosity New Years BANG! 31-12-2012 Part 2', 'Marcel Woods Playing Sunrise Live @ Luminosity Beach Festival 2011 Day 1 Part 10', 'Luminosity Beach Festival 2019 aftermovie', '00564']) assert.equal(lumi(t), null, t);
});

for (const id of ['edc-las-vegas', 'tomorrowland', 'coachella', 'ultra-miami', 'luminosity']) test(`${id}: its editions, posters and sets belong together`, () => {
  const read = (f) => JSON.parse(files[`addons/${id}/public/${f}`]);
  const editions = read('editions.json'), sets = read('sets.json');
  const all = Object.keys(files).filter((f) => f.startsWith(`addons/${id}/public/posters/`)).map((f) => f.split('/').at(-1)), posters = new Set(all);
  for (const e of editions) {
    assert.deepEqual(e.years.map((y) => Number.parseInt(y.year, 10)), e.years.map((y) => Number.parseInt(y.year, 10)).sort((a, b) => a - b), `${e.name} in order`);
    for (const y of e.years) { assert.ok(y.when, `${e.name} ${y.year}`); for (const f of [...(y.poster ? [y] : []), ...(y.more || [])]) { assert.ok(all.includes(f.poster), `${f.poster} is there`); posters.delete(f.poster); } }
  }
  assert.deepEqual([...posters], [], 'none too many');
  if (id === 'ultra-miami') assert.deepEqual(Object.keys(files).filter((f) => f.startsWith(`addons/${id}/public/thumbs/`)).map((f) => f.split('/').at(-1)).sort(), all.sort(), 'a small one of each flyer');
  for (const [e, years] of Object.entries(sets)) for (const [y, list] of Object.entries(years)) {
    assert.ok(editions.find((x) => x.id === e)?.years.some((x) => x.year === y), `${e} ${y}`);
    assert.equal(new Set(list.map((s) => s.id)).size, list.length, 'no video twice');
    for (const s of list) assert.ok(/^[\w-]{11}$/.test(s.id) && s.artist.length > 1 && s.seconds >= 1100, JSON.stringify(s)); // no clips
  }
});

for (const id of ['edc-las-vegas', 'tomorrowland', 'coachella', 'ultra-miami', 'luminosity']) test(`${id}: every set's picture is in the add-on`, () => {
  const sets = JSON.parse(files[`addons/${id}/public/sets.json`]), there = new Set();
  const places = new Set(Object.entries(sets).flatMap(([e, years]) => Object.keys(years).map((y) => `${e}-${y.toLowerCase().replaceAll(' ', '-')}.bin`)));
  for (const [f, data] of Object.entries(files)) {
    if (!f.startsWith(`addons/${id}/pictures/`)) continue;
    const head = 4 + data.readUInt32LE(), list = JSON.parse(data.subarray(4, head));
    let end = 0;
    for (const [key, [start, length]] of Object.entries(list)) {
      assert.equal(start, end, `${f} ${key}`);
      assert.equal(data.toString('latin1', head + start + 4, head + start + 12), 'ftypavif', `${f} ${key}`);
      end = start + length;
      there.add(key);
    }
    assert.equal(head + end, data.length, `${f} is whole`);
    if (id !== 'tomorrowland') assert.ok(places.has(f.split('/').at(-1)), `${f} belongs to a list`);
  }
  assert.deepEqual(Object.values(sets).flatMap((years) => Object.values(years).flat()).filter((s) => !there.has(s.id)).map((s) => s.id), id === 'edc-las-vegas' ? ['j5eZGR_eJbo'] : []); // YouTube has none for that one
  if (id === 'tomorrowland') for (const [, film] of /AFTERMOVIE = \{(.*?)\}/.exec(String(files[`addons/${id}/public/page.js`]))[1].matchAll(/'([\w-]{11})'/g)) assert.ok(there.has(`${film}-big`), `the aftermovie's ${film}`);
  // What Settings takes when somebody adds it by hand (addon-files.js).
  const mine = Object.entries(files).filter(([f]) => f.startsWith(`addons/${id}/`));
  assert.ok(mine.length < 2000 && mine.reduce((n, [, d]) => n + d.length, 0) < 90e6, 'not too much for an add-on');
});

test('their pages', async () => {
  // The pretend site with the videos' pictures: only a new set may ask it. The first time it has none.
  const asked = [];
  const PIC = fs.readFileSync(path.join(ROOT, 'docs/images/readme-source.png'));
  const site = http.createServer((req, res) => { asked.push(req.url); if (asked.length === 1) return res.writeHead(404).end(); res.writeHead(200, { 'Content-Type': 'image/jpeg' }).end(PIC); });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  const srv = await startServer({ config, files, desktop: () => null, env: { KANDI_PICTURES: `http://127.0.0.1:${site.address().port}`, KANDI_DOWNLOAD_PAUSE: '2' } });
  const page = await openBrowser({ width: 1500, height: 950, timezone: 'Asia/Tokyo' });
  const ev = (x) => page.evaluate(x);
  const shot = async (name) => { if (process.env.SHOTS) await page.screenshot(path.join(process.env.SHOTS, `${name}.png`)); };
  let n = 0;
  const go = async (name, view, ready) => {
    await srv.api('POST', '/api/preset', { action: 'use', name });
    await page.goto(`${srv.url}/?${n += 1}#${view}`);
    await page.waitFor(ready, { what: `${name}'s page` });
  };
  const picks = async (id) => (await srv.api('GET', `/api/festival?id=${id}`)).json.picks;
  try {
    const press = (sel) => ev(`document.querySelector(${JSON.stringify(sel)}).dispatchEvent(new MouseEvent('click', { bubbles: true }))`); // for a feather, which is no box
    const text = (sel) => ev(`document.querySelector(${JSON.stringify(sel)}).innerText.replace(/\\s+/g, ' ').trim()`);
    /** Years nobody filmed: their flyers, and a year's other side. */
    const flyersOfOld = async () => {
      const beads = () => ev("[...document.querySelectorAll('.edc-string [data-place]')].map((x) => x.getAttribute('aria-label')).join()");
      assert.equal(await beads(), 'Las Vegas,Mexico,Orlando,Thailand,Korea,China,Colombia,Brasil,EDSea,More');
      await press('[data-place="more"]');
      assert.equal(await beads(), 'Los Angeles,New York,Puerto Rico,UK,Japan,India,Chicago,Colorado,Texas,Back');
      await press('[data-place="los-angeles"]');
      await press('[data-year="1999"]');
      assert.match(await text('.edc-head'), /^Los Angeles 1999 Lake Dolores Waterpark, Newberry Springs · June 26/);
      assert.equal(await ev("document.querySelectorAll('.edc-sheet').length"), 6);
      assert.equal(await ev("getComputedStyle(document.querySelector('.edc-flip')).display"), 'none', 'only one side');
      await page.click('.edc-cards li:nth-child(6) button');
      assert.match(await text('.edc-head'), /^Los Angeles 2007/);
      await press('[data-place="more"]');
      await press('[data-place="orlando"]');
      await press('[data-year="2011"]');
      assert.equal(await text('.edc-flip'), 'Flip 1 / 2');
      await page.click('.edc-flip');
      assert.equal(await text('.edc-flip'), 'Flip 2 / 2');
      assert.match(await ev("document.querySelector('.edc-poster img').src"), /orlando-2011-saturday\.webp$/);
      await press('[data-place="more"]');
      await press('[data-place="los-angeles"]');
      await shot('edc-flyers');
      await press('[data-year="2002"]');
      assert.equal(await ev("document.querySelector('.edc-poster').disabled"), true, 'no flyer found');
      await press('[data-place="more"]');
      await press('[data-place="brasil"]');
      await press('[data-year="2027"]');
      assert.match(await text('.edc-head'), /^Brasil 2027 Rio de Janeiro · December$/, 'no date, so no days to go');
      await press('[data-place="las-vegas"]');
    };
    await go('EDC Las Vegas', 'edc-sky', "document.querySelectorAll('.edc-card').length === 6");
    assert.equal(await ev("document.querySelectorAll('.feather').length"), 17, '2011 to 2027');
    assert.match(await text('.edc-head'), /^kineticJOURNEY Las Vegas 2026 · May 15 to 17/);
    await page.waitFor("[...document.querySelectorAll('.edc-pic img')].every((i) => i.naturalWidth > 0)", { what: 'the pictures' });
    await shot('edc');
    await press('[data-year="2020"]');
    assert.match(await text('.edc-head'), /^Virtual RAVE-A-THON/);
    await ev("document.querySelector('[data-year=\"2020\"]').focus()");
    await page.key('ArrowRight');
    assert.match(await text('.edc-head'), /^kineticZEN/);
    assert.equal(await ev("document.activeElement.dataset.year"), '2021', 'the keyboard stays on the feathers');
    await press('[data-year="2027"]');
    assert.match(await text('.edc-head'), /^Las Vegas 2027 Dusk: May 14 to 16\. Dawn: May 21 to 23/);
    await press('[data-place="korea"]');
    assert.deepEqual(await ev("[...document.querySelectorAll('.feather')].map((f) => f.dataset.year)"), ['2019', '2025', '2026']);
    for (let i = 0; i < 2 && !(await ev("Boolean(document.querySelector('[data-place=\"colorado\"]'))")); i++) await press('[data-place="more"]');
    await press('[data-place="colorado"]');
    assert.match(await text('.edc-head'), /^Colorado 2011 .*June 11 Look for Sets$/);
    await page.click('.edc-all');
    await page.waitFor("!document.querySelector('.edc .ps').hidden", { what: 'All Sets, with nothing in it' });
    assert.equal(await text('.edc .ps-none'), 'No sets yet.');
    await page.key('Escape');
    assert.equal(await ev("document.querySelector('.edc .ps').hidden"), true);
    while (!(await ev("Boolean(document.querySelector('[data-place=\"las-vegas\"]'))"))) await press('[data-place="more"]');
    await press('[data-place="las-vegas"]');
    await page.click('.edc-poster');
    await page.waitFor("document.querySelector('.ps-big img')?.naturalWidth > 500", { what: 'the poster, large' });
    assert.match(await text('.ps-said'), /^EDC Las Vegas 2027 · \d+ \/ \d+$|^EDC Las Vegas 2026 · \d+ \/ \d+$/);
    // Closer, for the small names, and back again: that click doesn't close it.
    await page.click('.ps-shot img');
    assert.ok(await ev("document.querySelector('.ps-big.near img').getBoundingClientRect().height > 1.5 * document.querySelector('.ps-shot').clientHeight"), 'closer');
    await page.click('.ps-shot');
    assert.equal(await ev("Boolean(document.querySelector('.ps-big:not(.near)'))"), true, 'the whole poster again');
    await page.key('ArrowLeft');
    assert.match(await text('.ps-said'), /^EDC Las Vegas 2025 /);
    assert.match(await text('.edc-head'), /^kineticMETROPOLIS/, 'the page goes along');
    await page.click('.ps-big [data-turn="1"]');
    assert.match(await text('.ps-said'), /^EDC Las Vegas 2026 /);
    await page.key('Escape');
    assert.equal(await ev("Boolean(document.querySelector('.ps-big'))"), false);

    // All Sets: filters, choosing, one size for all, and one after the other.
    await flyersOfOld();
    await page.click('.edc-all');
    const many = await ev("document.querySelectorAll('.edc .ps-card').length");
    assert.ok(many > 80, `${many} sets`);
    await page.click('.edc [data-day="Friday"]');
    const friday = await ev("document.querySelectorAll('.edc .ps-card').length");
    assert.ok(friday > 5 && friday < many);
    await page.click('.edc [data-day=""]');
    await page.type('.edc .ps-find', 'tiesto');
    await page.waitFor("document.querySelectorAll('.edc .ps-card').length === 1", { what: 'Tiësto, without the dots' });
    await page.click('.edc .ps-card');
    await page.type('.edc .ps-find', '');
    await page.waitFor(`document.querySelectorAll('.edc .ps-card').length === ${many}`, { what: 'everybody again' });
    await page.click('.edc .ps-grid li:nth-child(2) .ps-card');
    await page.click('.edc .ps-grid li:nth-child(3) .ps-card');
    await page.click('.edc .ps-grid li:nth-child(3) .ps-card');
    assert.match(await text('.edc .ps-foot'), /^2 sets chosen 2 h \d+ min/);
    await shot('edc-all');
    await page.click('.edc .ps-get');
    await page.waitFor("document.querySelectorAll('#dlg-body [name=size]').length === 2", { what: 'the question which size' });
    await shot('edc-size');
    await page.click('#dlg-ok');
    await srv.waitFor(async () => (await srv.state()).jobs.filter((j) => j.type === 'download').length === 2, { what: 'two downloads' });
    await page.waitFor("document.querySelectorAll('.edc .ps-card[data-state=\"waiting\"]').length > 0", { what: 'the second one waiting on its card' });
    await shot('edc-jobs');
    await srv.waitFor(async () => (await srv.state()).jobs.filter((j) => j.type === 'download' && j.status === 'done').length === 2, { what: 'both of them' });
    assert.ok(fs.existsSync(path.join(tmp, 'Tiësto - EDC Las Vegas 2026.mp4')), fs.readdirSync(tmp).join());
    await page.waitFor("document.querySelectorAll('.edc .ps-card[data-state=\"yours\"]').length === 2", { what: 'them to be Yours' });
    assert.equal(await ev("document.querySelector('.edc .ps-foot').hidden"), true, 'nothing chosen any longer');

    // New ones: only a finished, long enough set of this edition and year, by somebody who really played there and isn't in the list yet.
    await page.click('.edc .ps-look');
    await page.waitFor(`document.querySelectorAll('.edc .ps-card').length === ${many + 1}`, { what: 'the new set' });
    const more = JSON.parse(fs.readFileSync(path.join(srv.dataDir, 'past-edc-las-vegas.json'), 'utf8'));
    assert.deepEqual(more, { 'las-vegas': { 2026: [{ id: 'newset00001', artist: 'Massimiliano Pagliara', seconds: 3600, stage: 'cosmicMEADOW' }] } });
    await page.evaluate("document.querySelector('.edc [data-set=\"newset00001\"]').scrollIntoView()");
    await page.waitFor("document.querySelector('.edc [data-set=\"newset00001\"] img').classList.contains('gone')", { what: 'one without a picture' });
    const pic = (id, more = '') => fetch(`${srv.url}/api/addons/edc-las-vegas/picture?id=${id}${more}`);
    for (let i = 0; i < 2; i++) assert.equal((await pic('newset00001')).status, 200);
    assert.deepEqual(asked, Array(2).fill('/vi/newset00001/mqdefault.jpg'), "only the new set's was fetched, and once more after it wasn't there");
    for (const more of ['', '&big']) { const res = await pic('OI02QgEA1Zw', more); assert.equal(res.headers.get('content-type'), 'image/avif'); assert.equal((await res.arrayBuffer()).byteLength, Number(res.headers.get('content-length'))); }
    assert.equal((await pic('j5eZGR_eJbo')).status, 404);
    assert.equal(asked.length, 2, "the list's own ones are in the add-on, and a small one stands in for a large one");
    await page.click('.edc .ps-back');
    for (const bad of ['../../config', 'short', '', 'OI02QgEA1Zw/x']) assert.equal((await fetch(`${srv.url}/api/addons/edc-las-vegas/picture?id=${encodeURIComponent(bad)}`)).status, 400, bad);
    assert.equal((await srv.api('POST', '/api/addons/edc-las-vegas/look', { edition: 'las-vegas', year: '1999' })).status, 400);
    assert.equal((await srv.api('POST', '/api/addons/edc-las-vegas/look', { edition: '__proto__', year: '2026' })).status, 400);

    await go('Ultra Miami', 'ultra-united', "document.querySelectorAll('.ultra .ps-few').length === 6");
    assert.equal(await ev("[...document.querySelectorAll('.ultra-line:not(.ultra-past) button')].map((x) => x.textContent).join()"), 'Miami,Europe,Japan,Korea,Taiwan,South Africa,Buenos Aires,Peru,Mexico,Australia,New Zealand');
    assert.match(await text('.ultra-head'), /^Ultra Miami 2026 March 27 to 29 · Bayfront Park, Miami All \d+ Sets$/);
    await page.waitFor("document.querySelector('.ultra-flyer img').naturalWidth > 0 && document.querySelector('.ultra .ps-still img').naturalWidth > 0", { what: 'the pictures' });
    await shot('ultra');
    await page.click('[data-place="taiwan"]');
    await page.click('[data-year="2023 April"]');
    assert.match(await text('.ultra-head'), /^Ultra Taiwan April 2023 /);
    await page.click('[data-place="thailand"]');
    assert.equal(await ev("document.querySelector('.ultra-flyer').disabled"), true, 'no flyer');
    await page.click('[data-place="europe"]');
    await ev("document.querySelector('[data-place=\"europe\"]').focus()");
    await page.key('ArrowRight');
    assert.equal(await ev('document.activeElement.dataset.place'), 'japan', 'the keyboard stays on the line');
    await page.click('.ultra [data-year="2027"]');
    assert.equal(await text('.ultra-none'), 'Still to come.');
    await page.click('[data-place="miami"]');
    await page.click('.ultra [data-year="2025"]');
    await page.click('.ultra-flyer');
    await page.waitFor("document.querySelector('.ps-big.tall img')", { what: 'the flyer, which is very high' });
    assert.ok(await ev("document.querySelector('.ps-big img').getBoundingClientRect().width > 600 && document.querySelector('.ps-shot').scrollHeight > 1500"), 'wide enough to read, and it scrolls');
    await page.key('ArrowDown');
    assert.ok(await ev("document.querySelector('.ps-shot').scrollTop > 0"));
    await page.key('ArrowLeft');
    await page.waitFor("document.querySelector('.ps-shot').scrollTop === 0", { what: 'the next one from its top' });
    assert.match(await text('.ultra-head'), /^Ultra Miami 2024 /, 'the page goes along');
    await page.key('Escape');
    await page.click('.ultra-all');
    assert.ok(await ev("document.querySelectorAll('.ultra .ps-card').length > 25"));
    await shot('ultra-all');
    await page.key('Escape');
    await page.click('.ultra .ps-few');
    await page.waitFor("document.querySelectorAll('#dlg-body [name=size]').length === 2", { what: 'the question which size' });
    await page.click('#dlg-ok');
    await page.waitFor("document.querySelector('.ultra .ps-few').dataset.state === 'yours'", { what: 'it to be Yours' });
    assert.ok(fs.readdirSync(tmp).some((f) => /^.+ - Ultra Miami 2024.*\.mp4$/.test(f)), fs.readdirSync(tmp).join());

    await go('Coachella', 'coachella-desert', "document.querySelectorAll('.coa-card').length === 4");
    assert.equal(await ev("document.querySelectorAll('.cabin').length"), 27, '1999 to 2027, without 2000 and 2021');
    assert.match(await text('.coa-year'), /^2026 April 10 to 12 and 17 to 19 Indio, California Sabrina Carpenter Justin Bieber .*All \d+ Sets$/);
    const beside = () => ev("(() => { const c = document.querySelector('.cabin[aria-checked=\"true\"] .body').getBoundingClientRect(), p = document.querySelector('.coa-panel').getBoundingClientRect(); return c.right <= p.left && c.top > p.top && c.bottom < p.bottom && p.bottom <= innerHeight; })()");
    await page.waitFor("document.querySelector('.coa-poster img').naturalWidth > 0", { what: 'the poster' });
    assert.equal(await beside(), true, 'the chosen year is next to the panel');
    await shot('coachella');
    await press('[data-year="1999"]');
    assert.match(await text('.coa-year'), /^1999 October 9 and 10 .*Beck Tool Rage Against the Machine/);
    await new Promise((r) => setTimeout(r, 700));
    assert.equal(await beside(), true, 'the wheel turned');
    await ev("document.querySelector('[data-year=\"1999\"]').focus()");
    await page.key('ArrowRight');
    assert.equal(await ev('document.activeElement.dataset.year'), '2001', 'the keyboard goes along');
    await press('[data-year="2006"]');
    assert.match(await text('.coa-year'), /Depeche Mode Tool Daft Punk · Franz Ferdinand · Sigur Rós · Massive Attack · Madonna · Yeah Yeah Yeahs All/);
    assert.deepEqual(await ev("[...document.querySelectorAll('.coa-pic em')].map((e) => e.textContent).filter((t) => !/^(\\d+ h( \\d+ min)?|\\d+ min)$/.test(t))"), [], 'nothing that looks like seconds');
    await press('[data-year="2027"]');
    assert.match(await text('.coa-year'), /^2027 .*Dua Lipa/);
    assert.equal(await ev("getComputedStyle(document.querySelector('.coa-all')).display"), 'none', 'nothing to look for yet');
    await press('[data-year="2020"]');
    assert.match(await text('.coa-panel'), /^2020 Canceled that year\. This came out instead, on April 10\. .*20 Years in the Desert .*Get the Documentary$/);
    await page.waitFor("document.querySelector('.coa-big img').naturalWidth > 0", { what: 'its picture' });
    await shot('coachella-2020');
    await page.click('.coa-get');
    await page.waitFor("document.querySelectorAll('#dlg-body [name=size]').length === 2", { what: 'the question which size' });
    await page.click('#dlg-ok');
    await page.waitFor("document.querySelector('.coa-get').textContent === 'In Your Files'", { what: 'the documentary' });
    assert.ok(fs.existsSync(path.join(tmp, '20 Years in the Desert - Coachella 2020.mp4')), fs.readdirSync(tmp).join());
    await press('[data-year="2025"]');
    await page.click('.coa-all');
    assert.ok(await ev("document.querySelectorAll('.coa .ps-card').length > 15"));
    await page.type('.coa .ps-find', 'tiesto');
    await page.waitFor("document.querySelectorAll('.coa .ps-card').length === 1", { what: 'one artist' });
    await shot('coachella-all');
    await page.key('Escape');

    await go('Tomorrowland', 'tml-book', "document.querySelectorAll('.tml-sets li').length >= 3 && document.querySelector('.tml-drawn svg')");
    assert.match(await text('.tml-left'), /^The Story of 2026 Consciencia J ?uly 17 to 19 and 24 to 26, in De Schorre, Boom\. \d+ of its sets are on YouTube\./i);
    assert.equal(await ev("document.querySelectorAll('.ribbon').length"), 16);
    assert.equal(await ev("(() => { const t = document.querySelector('.tml-text').getBoundingClientRect(); return [...document.querySelectorAll('.tml-text section > *:not([hidden])')].every((x) => x.getBoundingClientRect().bottom <= t.bottom + 1); })()"), true, 'everything is on the page');
    await page.waitFor("document.querySelector('.tml-picture img').naturalWidth > 0", { what: 'the large picture' });
    await shot('tomorrowland');
    await press('.ribbon[data-year="2012"]');
    assert.match(await text('.tml-left'), /The Book of Wisdom/);
    assert.equal(await ev("document.querySelector('.tml-poster').disabled"), true, 'nothing to look at');
    await page.click('[data-edition="unity"]');
    assert.equal(await ev("document.querySelectorAll('.ribbon').length"), 1);
    await page.click('[data-edition="brasil"]');
    await press('.ribbon[data-year="2027"]');
    assert.match(await text('.tml-right'), /Still to Be Written/);
    assert.equal(await ev("document.querySelectorAll('.tml-acts > *').length"), 0);
    await page.click('[data-edition="belgium"]');
    await page.click('[data-get]');
    await page.waitFor("document.querySelectorAll('#dlg-body [name=size]').length === 2", { what: 'the question which size' });
    await page.click('#dlg-ok');
    await page.waitFor("document.querySelector('[data-get]').dataset.words === 'In Your Book'", { what: 'it to be in your book' });
    await page.click('[data-all]');
    await page.click('.tml [data-day="w2"]');
    assert.ok(await ev("document.querySelectorAll('.tml .ps-card').length > 5"), 'the second weekend');
    await shot('tomorrowland-all');
    await page.key('Escape');

    await go('Luminosity', 'lumi-heart', "document.querySelectorAll('.lumi .ps-few').length === 6");
    assert.equal(await ev("document.querySelectorAll('.lumi-years button').length"), 15, '2012 to 2027, without 2021');
    assert.match(await text('.lumi-year'), /^2026, Beachclub Bernie's, Zandvoort June 25 to 28 · \d+ full sets, \d+ hours /);
    await page.waitFor("document.querySelector('.lumi-poster img').naturalWidth > 0", { what: 'the poster' });
    await shot('luminosity');
    await page.click('.lumi-turn');
    assert.match(await ev("document.querySelector('.lumi-poster img').src"), /beach-2026-times\.webp$/);
    await page.click('[data-event="ade"]');
    assert.match(await text('.lumi h3'), /^2022, /, 'the newest with sets');
    assert.equal(await text('.lumi-poster'), 'No poster');
    await page.click('[data-event="beach"]');
    // One DJ, through all the years.
    await page.click('.lumi-follow');
    assert.ok(await ev("document.querySelectorAll('.lumi .ps-name').length > 200"));
    assert.ok(await ev("[...document.querySelectorAll('.lumi .ps-name b')].map((b) => b.textContent.toLowerCase()).filter((n) => /^[a-z]/.test(n)).every((n, i, all) => !i || all[i - 1][0] <= n[0])"), 'from A to Z');
    await page.type('.lumi .ps-find', 'kearney');
    await page.waitFor("document.querySelectorAll('.lumi .ps-name').length === 1", { what: 'one name' });
    await shot('luminosity-names');
    await page.click('.lumi .ps-name');
    const years = await ev("[...document.querySelectorAll('.lumi .ps-grid .ps-about')].map((x) => Number(/20\\d\\d/.exec(x.textContent)[0]))");
    assert.ok(new Set(years).size > 9 && years.every((y, i) => !i || y <= years[i - 1]), years.join());
    await page.click('.lumi .ps-grid li:nth-child(1) .ps-card');
    await page.click('.lumi .ps-grid li:nth-child(3) .ps-card');
    assert.match(await text('.lumi .ps-foot'), /^2 sets chosen /);
    await page.click('.lumi .ps-get');
    await page.waitFor("document.querySelectorAll('#dlg-body [name=size]').length === 2", { what: 'the question which size' });
    await page.click('#dlg-ok');
    await page.waitFor("document.querySelectorAll('.lumi .ps-card[data-state=\"yours\"]').length === 2", { what: 'both of them, each named after its own year' });
    assert.deepEqual(fs.readdirSync(tmp).filter((f) => f.startsWith('Bryan Kearney') && f.endsWith('.mp4')).map((f) => /20\d\d/.exec(f)[0]).sort(), [years[0], years[2]].map(String).sort());
    await page.key('Escape');
    assert.equal(await ev("document.querySelectorAll('.lumi .ps-name').length > 200 || document.querySelector('.lumi .ps-find').value === 'kearney'"), true, 'back to the names');
    await page.key('Escape');
    assert.equal(await ev("document.querySelector('.lumi .ps').hidden"), true);
    await page.click('.lumi-all');
    assert.ok(await ev("document.querySelectorAll('.lumi .ps-card').length > 90 && document.querySelector('.lumi .ps h2').textContent.startsWith('All Sets')"), 'and All Sets is what it was');
    await page.key('Escape');
    await page.click('.lumi-live');
    await page.waitFor("document.querySelectorAll('#lumi-list li').length === 4", { what: "Twitch's list" });
    const row = (i) => ev(`document.querySelector('#lumi-list li:nth-child(${i})').innerText.replace(/\\s+/g, ' ')`);
    assert.match(await row(2), /^Thursday, June 25, 2026 .*Markus Schulz/);
    assert.match(await row(4), /^Broadcast New one/);
    await shot('luminosity-twitch');
    await page.click('#lumi-list li:nth-child(2) button');
    await srv.waitFor(async () => (await srv.state()).jobs.some((j) => j.file?.startsWith('Luminosity')), { what: 'the download' });
    const job = (await srv.state()).jobs.find((j) => j.file?.startsWith('Luminosity'));
    assert.match(job.file, /^Luminosity 2026 Thursday 19\.00\.mp4$/);
    assert.match(timesFor(job.file.replace('.mp4', ''), { days: parseTimetable(String(files['addons/luminosity/timetable.txt']), 'Europe/Amsterdam').days, zone: 'Europe/Amsterdam' }), /^Mainstage Beach\n12:00/);

    // Small, and with no set times at all.
    await page.viewport(720, 500);
    for (const [name, view, ready] of [['EDC Las Vegas', 'edc-sky', '.edc-card'], ['Tomorrowland', 'tml-book', '.tml.single .tml-sets li'], ['Coachella', 'coachella-desert', '.coa.small .coa-card'], ['Ultra Miami', 'ultra-united', '.ultra .ps-few'], ['Luminosity', 'lumi-heart', '.lumi .ps-few']]) {
      await go(name, view, `document.querySelector('${ready}')`);
      assert.equal(await ev(`document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.edc-page, .tml-page, .coa-page, .ultra-page, .lumi-page')].every((x) => x.scrollWidth <= x.clientWidth)`), true, `${name} fits`);
      await shot(`small-${view}`);
    }
    assert.equal(asked.length, 2, 'no page needed a picture from outside');
    assert.deepEqual(page.errors, []);
  } catch (err) { console.log(page.errors); await shot('fail'); throw err; } finally { await page.close(); await srv.stop(); site.close(); }
});

test('nothing moves from one year or edition to another', async () => {
  // Never the real site: going through all years asks for hundreds of pictures.
  const site = http.createServer((_, res) => res.writeHead(404).end());
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  const srv = await startServer({ config, files, desktop: () => null, env: { KANDI_PICTURES: `http://127.0.0.1:${site.address().port}` } });
  const page = await openBrowser({ width: 1500, height: 950 });
  const PAGES = {
    'edc-sky': { preset: 'EDC Las Vegas', scroll: '.edc-page', editions: '[data-place]:not([data-place="more"])', key: 'place', more: '[data-place="more"]', ready: '.edc-card', box: ['.edc-flyer', '.edc-poster', '.edc-poster img', '.edc-year', '.edc-head h3', '.edc-head p', '.edc-cards'], corner: ['.edc-all'] },
    'tml-book': { preset: 'Tomorrowland', scroll: '.tml-page', editions: '[data-edition]', key: 'edition', ready: '.tml-sets li', box: ['.tml-book', '.tml-picture', '.tml-left h3', '.tml-tale', '.tml-poster', '.tml-top h4', '.tml-top > div', '.tml-acts'], corner: [] },
    'ultra-united': { preset: 'Ultra Miami', scroll: '.ultra-page', editions: '[data-place]', key: 'place', ready: '.ultra .ps-few', box: ['.ultra-years', '.ultra-flyer', '.ultra-flyer img', '.ultra-head h3', '.ultra-head p', '.ultra-sets'], corner: ['.ultra-all'] },
    'lumi-heart': { preset: 'Luminosity', scroll: '.lumi-page', editions: '[data-event]', key: 'event', ready: '.lumi .ps-few', box: ['.lumi-poster', '.lumi-poster img', '.lumi h3', '.lumi-when', '.lumi-sets'], corner: ['.lumi-turn'] },
  };
  try {
    for (const [w, h] of [[1500, 950], [1330, 760], [1130, 720], [720, 500]]) for (const [view, p] of Object.entries(PAGES)) {
      await page.viewport(w, h);
      await srv.api('POST', '/api/preset', { action: 'use', name: p.preset });
      await page.goto(`${srv.url}/?${view}${w}#${view}`);
      await page.waitFor(`document.querySelector('${p.ready}')`, { what: view });
      await new Promise((r) => setTimeout(r, 400));
      const { seen, moved, over } = await page.evaluate(`(() => {
        const p = ${JSON.stringify(p)}, root = document.querySelector('#view-${view}');
        const click = (x) => x.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        const done = new Set(), moved = [], over = [];
        let seen = 0, first = null;
        const measure = (where) => {
          const top = root.querySelector(p.scroll).scrollTop, now = {};
          for (const s of [...p.box, ...p.corner]) {
            const x = root.querySelector(s);
            if (!x.offsetParent) continue;
            const r = x.getBoundingClientRect();
            now[s] = p.corner.includes(s) ? [r.right, r.top + top] : [r.left, r.top + top, r.width, r.height];
            if (s !== '.edc-head p' && s !== '.edc-head h3' && /h3|h4|tale/.test(s) && (x.scrollWidth > x.clientWidth + 1 || x.scrollHeight > x.clientHeight + 6)) over.push(where + ' ' + s);
          }
          first ||= {};
          for (const [s, r] of Object.entries(now)) { first[s] ||= r; if (r.some((v, i) => Math.abs(v - first[s][i]) > 0.6)) moved.push(where + ' ' + s + ' ' + first[s].map(Math.round) + ' > ' + r.map(Math.round)); }
          seen += 1;
        };
        for (let turn = 0; turn < 20; turn++) {
          for (const id of [...root.querySelectorAll(p.editions)].map((x) => x.dataset[p.key])) {
            if (done.has(id)) continue;
            done.add(id);
            click(root.querySelector('[data-' + p.key + '="' + id + '"]'));
            for (const y of [...root.querySelectorAll('[data-year]')].map((x) => x.dataset.year)) { click(root.querySelector('[data-year="' + y + '"]')); measure(id + ' ' + y); }
          }
          if (!p.more || !root.querySelector(p.more)) break;
          click(root.querySelector(p.more));
        }
        return { seen, moved, over };
      })()`);
      assert.ok(seen > 30, `${view} ${w}: ${seen} years`);
      assert.deepEqual(moved, [], `${view} at ${w}`);
      assert.deepEqual(over, [], `${view} at ${w}: everything fits`);
    }
    assert.deepEqual(page.errors, []);
  } finally { await page.close(); await srv.stop(); site.close(); }
});
