// The Timetable of a festival add-on: reading set times, which stream is which stage, and all of it clicked through in Chrome.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { momentIn } from '../public/js/lineup.js';
import { eventName, matchStreams, parseTimetable, recordingsFor, setKey, timesFor } from '../public/js/timetable.js';
import { festivalStore, readFestival } from '../server/festival.js';
import { ROOT, startServer, tempDir } from './helpers/harness.js';
import { findChrome, openBrowser } from './helpers/browser.js';

const NY = 'America/New_York';
const tmp = tempDir('festival');
after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
const FEST = path.join(ROOT, 'test', 'fixtures', 'festival');
const TEXT = fs.readFileSync(path.join(FEST, 'timetable.txt'), 'utf8');

test('a timetable: past midnight, a missing end, and what is wrong with a line', () => {
  const { days, problems } = parseTimetable(TEXT, NY);
  assert.deepEqual(problems, []);
  assert.deepEqual(days.map((d) => [d.date, d.label, d.stages.map((s) => s.sets.length).join()]), [['2027-07-02', 'Friday', '5,4,4'], ['2027-07-03', 'Saturday', '4,3,3']]);
  const last = days[0].stages[0].sets.at(-1);
  assert.deepEqual([last.name, last.start, last.end], ['Sable & Finch', momentIn('2027-07-02T23:15', NY), momentIn('2027-07-03T00:45', NY)]);

  const some = parseTimetable('# a note\n2026-05-15\nTent\n02:10 B\n23:00 A\n24:00-1:00 C\n1:00 – 02:00 D', NY).days[0];
  assert.equal(some.label, 'Friday');
  assert.deepEqual(some.stages[0].sets.map((s) => [s.name, (s.end - s.start) / 60000]), [['A', 60], ['C', 60], ['D', 60], ['B', 60]], 'in order, each until the next, the last an hour');
  for (const [text, why] of [['Tent\n20:00 A', /Line 1: the first line has to be a date/], ['2026-02-30\nTent', /isn't a date/], ['2026-05-15\n20:00-21:00 A', /no stage/], ['2026-05-15\nTent\n21:00-20:00 A', /check the times/], ['2026-05-15\nTent\n20:75 A', /check the times/], ['2026-05-15\nTent\n20:00', /needs a name/]]) assert.match(parseTimetable(text, NY).problems.join(), why);
  assert.deepEqual(parseTimetable(null), { days: [], problems: [] });
});

test('one recording per stage, from the first chosen set to the last, with some room', () => {
  const { days } = parseTimetable(TEXT, NY);
  const [main, forest] = days[0].stages;
  const picks = new Set([setKey(days[0], main, main.sets[1]), setKey(days[0], main, main.sets[3]), setKey(days[0], forest, forest.sets[0])]);
  const list = recordingsFor(days[0], picks);
  assert.deepEqual(list.map((r) => [r.stage, r.startAt, r.stopAt]), [
    ['Main Stage', momentIn('2027-07-02T18:55', NY), momentIn('2027-07-02T23:15', NY)],
    ['Forest Stage', momentIn('2027-07-02T18:25', NY), momentIn('2027-07-02T20:15', NY)],
  ]);
  assert.deepEqual(recordingsFor(days[1], picks), []);
  assert.equal(eventName({ name: 'Neon/Picnic' }, days[0]), 'Neon_Picnic 2027 Friday');
});

test('titles say which stage and which day a stream is, and a guess is left out', () => {
  const { days } = parseTimetable('2026-04-10 Weekend 1 Friday\nStage\n20:00 A\nStage Two\n20:00 A\nbassTENT\n20:00 A\nGrove\n20:00 A\n2026-04-11 Weekend 1 Saturday\nStage\n20:00 A\n2026-04-17 Weekend 2 Friday\nStage\n20:00 A', NY);
  const s = (title, live = false) => ({ title, url: title, live });
  const by = (list, day = days[0], words) => Object.fromEntries(Object.entries(matchStreams(list, day, days, words)).map(([k, v]) => [k, v.title]));
  assert.deepEqual(by([s('Fest LIVE: Stage (Friday)'), s('Fest LIVE: Stage Two (Friday)'), s('Fest LIVE: Stage (Saturday)'), s('Fest: Bass Tent Day 1'), s('Fest: The Wood')], days[0], { Grove: ['wood'] }),
    { Stage: 'Fest LIVE: Stage (Friday)', 'Stage Two': 'Fest LIVE: Stage Two (Friday)', bassTENT: 'Fest: Bass Tent Day 1', Grove: 'Fest: The Wood' });
  assert.deepEqual(by([s('Stage A'), s('Stage B')]), {}, 'two could be it');
  assert.deepEqual(by([s('Stage A', true), s('Stage B')]), { Stage: 'Stage A' }, 'the one that is live');
  assert.deepEqual(by([s('Stage Day 2')]), {});
  assert.deepEqual(by([s('Stage Day 1')], days[2]), { Stage: 'Stage Day 1' }, 'the first day of the second weekend');
  assert.deepEqual(by([s('Backstage Tour')]), {});
});

test('the set times of a recording: by its name and by when it started', () => {
  const { days } = parseTimetable(TEXT, NY);
  const at = (name, when, hours = 3) => timesFor(name, { days, zone: NY, startedAt: when ? momentIn(when, NY) : null, duration: hours * 3600 });
  assert.match(at('Neon Picnic 2027 Friday - Forest Stage', '2027-07-02T18:25'), /^Forest Stage\n18:30 - 20:00 Mossy\n.*\n.*\n22:30 - 00:00 Night Fern$/);
  assert.match(at('Neon Picnic 2027 Saturday - Forest Stage', '2027-07-03T18:25'), /Fern & Fable/);
  assert.match(at('Neon Picnic 2027 Saturday - Beach', null), /Sandbar/, 'its start is not known');
  assert.equal(at('Neon Picnic 2027 Friday - Beach', '2025-07-02T18:25').split('\n')[1], '17:00 - 19:00 Tidal', 'the name has the day');
  assert.equal(at('Something Else', '2027-07-02T18:25'), '');
  assert.equal(at('Main Stage', '2025-07-02T18:25'), '');
});

test('what an add-on says is checked, and what you change is kept apart from it', () => {
  assert.equal(readFestival(undefined, tmp), null);
  assert.throws(() => readFestival({}, tmp), /no name/);
  const f = readFestival({ name: 'Neon Picnic', channel: 'file:///etc/passwd', source: 'javascript:1', stages: { A: { url: 'ftp://x', words: 'no' }, B: { url: 'https://x.test', words: ['b', ''] } } }, FEST);
  assert.deepEqual([f.channel, f.source, f.stages, f.timetable], ['', '', { A: { words: [], url: '' }, B: { words: ['b'], url: 'https://x.test' } }, TEXT]);
  const store = festivalStore(tmp);
  store.save('neon', { timetable: 'mine', picks: ['a', 5], links: { 'd A': 'https://a.test', 'd B': 'javascript:1' } });
  assert.deepEqual((({ timetable, changed, picks, links }) => [timetable, changed, picks, links])(store.get('neon', f)), ['mine', true, ['a', '5'], { 'd A': 'https://a.test' }]);
  store.save('neon', { timetable: null });
  assert.deepEqual([store.get('neon', f).timetable, store.get('neon', f).picks.length], [TEXT, 2]);
  fs.writeFileSync(path.join(tmp, 'festivals', 'neon.json'), '[broken');
  assert.deepEqual(store.get('neon', f).picks, [], 'a damaged file is no trouble');
});

/** The festival begins tomorrow. */
function soon() {
  const day = (n) => new Date(Date.now() + n * 86400000).toLocaleDateString('en-CA', { timeZone: NY });
  return TEXT.replace('2027-07-02 Friday', `${day(1)} Day One`).replace('2027-07-03 Saturday', `${day(2)} Day Two`);
}
const addon = fs.readFileSync(path.join(FEST, 'addon.mjs'), 'utf8');
const config = { outputDir: tmp, setsDir: tmp, preset: 'Any Show', presets: [], ytdlpPath: path.join(ROOT, 'test/fixtures/fake-yt-dlp.mjs'), streamlinkPath: path.join(ROOT, 'test/fixtures/fake-streamlink.mjs') };

test('over the server: only add-ons with a festival, and what its channel streams', async () => {
  const srv = await startServer({ config, files: { 'addons/neon/addon.mjs': addon, 'addons/neon/timetable.txt': TEXT, 'addons/gone/addon.mjs': addon.replaceAll("'Neon Picnic'", "'Gone'").replace('@neonpicnic', '@closed'), 'addons/down/addon.mjs': addon.replaceAll("'Neon Picnic'", "'Down'").replace('@neonpicnic', '@down'), 'addons/plain/addon.mjs': "export const api = 1; export const preset = { name: 'Plain', settings: { captureName: '{event}' } };" } });
  try {
    assert.deepEqual((await srv.state()).addons.map((a) => [a.id, a.festival]), [['down', true], ['gone', true], ['neon', true], ['plain', false]]);
    for (const id of ['plain', 'nope', '../neon', '']) assert.equal((await srv.api('GET', `/api/festival?id=${encodeURIComponent(id)}`)).status, 404, id);
    const { json } = await srv.api('POST', '/api/festival/streams', { id: 'neon' });
    assert.deepEqual(json.streams.map((s) => [s.url.split('/').at(-1), s.status, Boolean(s.at)]), [['up2-live', 'soon', false], ['main-live', 'live', false], ['woods-live', 'soon', true]], 'not what is over, and only real links');
    assert.deepEqual((await srv.api('POST', '/api/festival/streams', { id: 'gone' })).json.streams, [], 'a channel that never streamed');
    const down = await srv.api('POST', '/api/festival/streams', { id: 'down' });
    assert.equal(down.status, 502);
    assert.match(down.json.error, /couldn't look at that channel/);
  } finally { await srv.stop(); }
});

test('in the window: choose sets, find the streams, set up Source, and change the times', findChrome() ? {} : { skip: 'needs Chrome' }, async () => {
  const srv = await startServer({ config, files: { 'addons/neon/addon.mjs': addon, 'addons/neon/timetable.txt': soon() } });
  await srv.api('POST', '/api/preset', { action: 'use', name: 'Neon Picnic' });
  const page = await openBrowser({ width: 1500, height: 950, timezone: 'Asia/Tokyo' }); // the festival's times, wherever you are
  const sum = () => page.evaluate("document.querySelector('.tt-sum').textContent");
  const links = () => page.evaluate("[...document.querySelectorAll('.tt-stage')].map((b) => b.textContent.includes('Has a link'))");
  try {
    await page.goto(`${srv.url}/#times-neon`);
    await page.waitFor("document.querySelectorAll('.tt-stage').length === 3", { what: 'the stages' });
    const first = () => page.evaluate("document.querySelector('li:nth-child(3) .tt-string span').textContent");
    assert.equal(await first(), '5:00 PM');
    await page.click('[data-clock] label:nth-child(2)');
    assert.match(await first(), /^[67]:00 AM$/, 'in Tokyo');
    await page.click('[data-clock] label:nth-child(1)');
    assert.deepEqual(await links(), [false, false, true], 'the Beach has one link for every day');
    assert.equal(await page.evaluate("document.querySelector('[data-fill]').disabled"), true);
    await page.click('[data-stage="Main Stage"]');
    assert.match(await sum(), /^1 recording with 5 sets/);
    await page.click('[data-stage="Main Stage"]');
    assert.match(await sum(), /^Click a set/);
    await page.click('[data-stage="Main Stage"]');
    await page.click('li:nth-child(1) .tt-string button:nth-child(1)');
    await page.click('li:nth-child(2) .tt-string button:nth-child(2)');
    await page.click('li:nth-child(3) .tt-string button:nth-child(2)');
    assert.match(await sum(), /^3 recordings with 6 sets/);
    assert.equal(await page.evaluate("document.querySelector('[data-stage=\"Main Stage\"]').getAttribute('aria-pressed')"), 'mixed');

    await page.click('[data-find]');
    await page.waitFor("document.querySelector('#dlg').open", { what: 'the streams it found' });
    assert.deepEqual(await page.evaluate("[...document.querySelectorAll('#dlg-body [data-for]')].map((s) => s.value.split('/').at(-1))"), ['main-live', 'woods-live', ''], 'by their titles');
    assert.match(await page.evaluate("document.querySelector('#dlg-body p').textContent"), /^2 of 3 stages/);
    await page.click('#dlg-ok');
    await page.waitFor("[...document.querySelectorAll('.tt-stage .has')].length === 3", { what: 'all links' });

    await page.click('[data-fill]');
    await page.waitFor("!document.querySelector('#view-capture').hidden && document.querySelectorAll('.stream').length === 3", { what: 'three frames in Source' });
    const { config: saved } = await srv.waitFor(async () => { const st = await srv.state(); return st.config.streams.length === 3 && st; }, { what: 'them to be saved' });
    assert.deepEqual(saved.streams.map((s) => [s.stage, s.tool, s.url.split('/').at(-1), s.multi]), [['Main Stage', 'yt-dlp', 'main-live', true], ['Forest Stage', 'yt-dlp', 'woods-live', true], ['Beach', 'streamlink', 'neonpicnicbeach', true]]);
    const day = parseTimetable(soon(), NY).days[0];
    assert.equal(await page.evaluate("document.querySelector('.stream [name=\"event\"]').value"), `Neon Picnic ${day.date.slice(0, 4)} Day One`);
    assert.equal(await page.evaluate("document.querySelector('#capture-all').textContent"), 'Schedule All');
    await page.click('#capture-all');
    await srv.waitFor(async () => (await srv.state()).captures.filter((c) => c.status === 'scheduled').length === 3, { what: 'all three to be scheduled' });
    const forest = (await srv.state()).captures.find((c) => c.stage === 'Forest Stage');
    assert.deepEqual([forest.startAt, forest.stopAt], [day.stages[1].sets[1].start - 300000, day.stages[1].sets[1].end + 900000]);
    await page.waitFor("document.querySelector('#capture-all').hidden", { what: 'the button to go' });

    // The same day again: what's scheduled stays, and nothing is there twice.
    await page.click('nav [data-view="times-neon"]');
    await page.waitFor("document.querySelector('.tt-sum').textContent.startsWith('3 recordings')", { what: 'what was chosen before' });
    await page.click('[data-fill]');
    await page.waitFor("!document.querySelector('#view-capture').hidden", { what: 'Source' });
    assert.equal(await page.evaluate("document.querySelectorAll('.stream:not([hidden])').length + document.querySelectorAll('.capture').length"), 3);

    // Other set times, for another year.
    await page.click('nav [data-view="times-neon"]');
    await page.click('[data-edit]');
    await page.waitFor("document.querySelector('#tt-text')", { what: 'the times as text' });
    const type = (text) => page.evaluate(`(() => { const t = document.querySelector('#tt-text'); t.value = ${JSON.stringify(text)}; t.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await type('Main Stage\n20:00 X');
    assert.deepEqual(await page.evaluate("[document.querySelector('#dlg-ok').disabled, document.querySelector('#tt-says').textContent.slice(0, 7)]"), [true, 'Line 1:']);
    await type('2028-07-07 Friday\nNew Tent\n20:00-21:00 <img src=x onerror=alert(1)>');
    await page.click('#dlg-ok');
    await page.waitFor("document.querySelector('.tt-stage b').textContent === 'New Tent'", { what: 'the new times' });
    assert.match(await page.evaluate("document.querySelector('.tt-string b').textContent"), /^<img/);
    await page.click('[data-edit]');
    await page.waitFor("document.querySelector('#tt-text') && document.querySelector('#dlg').open && !document.querySelector('#dlg-other').hidden", { what: "the way back to the add-on's" });
    await page.click('#dlg-other');
    await page.waitFor("document.querySelectorAll('.tt-stage').length === 3", { what: "the add-on's times" });

    // It belongs to its preset, which can't change while something waits to be recorded.
    await srv.api('POST', '/api/capture/stop', {});
    for (const c of (await srv.state()).captures) await srv.api('POST', '/api/capture/stop', { id: c.id });
    await srv.waitFor(async () => (await srv.state()).captures.every((c) => c.status === 'idle'), { what: 'the captures to stop' });
    await page.click('#preset');
    await page.click('#preset-menu [data-preset="Any Show"]');
    await page.waitFor("document.querySelector('#preset .name').textContent === 'Any Show' && !document.querySelector('#view-capture').hidden", { what: 'Source' });
    assert.equal(await page.evaluate("document.querySelector('.tabs [data-view=\"times-neon\"]').getClientRects().length"), 0);
    assert.deepEqual(page.errors, []);
  } catch (err) { if (process.env.PEEK) { console.log(page.errors); await page.screenshot(process.env.PEEK); } throw err; } finally { await page.close(); await srv.stop(); }
});

test('odd names and very long texts are no trouble', () => {
  const { days } = parseTimetable('2026-01-02\nconstructor\n20:00 A\n__proto__\n20:00 B', 'UTC');
  assert.deepEqual(Object.keys(matchStreams([{ title: 'Live: constructor', url: 'x' }], days[0], days, {})), ['constructor']);
  const t0 = performance.now();
  parseTimetable(`2026-01-01\nS\n${'20:00 A\n'.repeat(25000)}`, 'Europe/Brussels');
  assert.ok(performance.now() - t0 < 3000, 'one clock for all of them');
  assert.equal(readFestival({ name: 'X', timeZone: 'Mars/Base' }, tmp, NY).timeZone, NY);
});

test("a stage that's over is left out, the time zone of a schedule changes nothing, a wrong link goes, and a page of its own", findChrome() ? {} : { skip: 'needs Chrome' }, async () => {
  // In UTC, around now: one stage ended two hours ago, the other goes on for three.
  const now = Math.floor(Date.now() / 60000) * 60000;
  const from = new Date(now - 4 * 3600000);
  const base = new Date(from.getTime() - (from.getUTCHours() < 9 ? 86400000 : 0)).toISOString().slice(0, 10);
  const t = (h) => new Date(now + h * 3600000).toISOString().slice(11, 16);
  // Around 9 in the morning a day of a festival ends, so then there's nothing to try.
  const crosses = [-4, -2, 0, 3].some((h) => { const d = new Date(now + h * 3600000); return new Date(d.getTime() - (d.getUTCHours() < 9 ? 86400000 : 0)).toISOString().slice(0, 10) !== base; });
  const text = crosses ? soon() : `${base} Today\nEarly\n${t(-4)}-${t(-2)} Gone\nLate\n${t(-1)}-${t(3)} Here`;
  const srv = await startServer({ config, files: { 'addons/neon/addon.mjs': addon.replace(NY, 'UTC'), 'addons/neon/timetable.txt': text,
    'addons/neon/public/page.css': '', 'addons/neon/public/page.js': `export function start(kit) {
      kit.addTab({ view: 'neon-own', label: 'Own', icon: (bead) => '<path class="own-line" d="M4 26h24"/>' + bead(16, 14, 10), full: true, html: '<div class="addon-page"><div class="head"><h2>Own</h2></div><div id="own"></div></div>' });
      return { async show() { const f = await kit.festival.read(); document.querySelector('#own').innerHTML = f.days.flatMap((d) => d.stages.flatMap((s) => s.sets.map((x) => kit.festival.bead(d, s, x)))).join('') + '<button id="own-go">Go</button>'; document.querySelector('#own-go').onclick = () => kit.festival.open(f.days[0].date); } };
    }` } });
  await srv.api('POST', '/api/preset', { action: 'use', name: 'Neon Picnic' });
  const page = await openBrowser({ width: 1500, height: 950 });
  try {
    await page.goto(`${srv.url}/#neon-own`);
    await page.waitFor("document.querySelectorAll('#own .set-bead').length > 1", { what: 'its own page' });
    assert.equal(await page.evaluate("document.querySelectorAll('.tabs [data-view=\"neon-own\"] :is(.own-line, rect)').length"), 3, 'its own icon: a line, and a bead with its shine');
    const times = await page.evaluate("[...document.querySelectorAll('#own .set-bead span')].map((x) => x.textContent)");
    for (const i of [1, 2]) await page.click(`#own .set-bead:nth-child(${i})`);
    assert.deepEqual(await page.evaluate("[...document.querySelectorAll('#own .set-bead')].slice(0, 2).map((b) => b.getAttribute('aria-pressed'))"), ['true', 'true']);
    await page.click('#own-go'); // at once: the last click isn't lost
    await page.waitFor("document.querySelectorAll('.tt-string [aria-pressed=\"true\"]').length === 2", { what: 'them in the Timetable' });
    if (!crosses) {
      await page.click('[data-fill]');
      await page.waitFor("!document.querySelector('#view-capture').hidden && document.querySelector('.stream [name=\"stage\"]').value === 'Late'", { what: 'the stage that goes on' });
      assert.equal(await page.evaluate("document.querySelectorAll('.stream').length"), 1);
      assert.match(await page.evaluate("document.querySelector('#toasts').textContent"), /Without Early/);
    }
    await srv.api('PUT', '/api/config', { timeZone: 'Asia/Tokyo' });
    await page.goto(`${srv.url}/?2#neon-own`);
    await page.waitFor("document.querySelectorAll('#own .set-bead').length > 1", { what: 'its own page' });
    assert.deepEqual(await page.evaluate("[...document.querySelectorAll('#own .set-bead span')].map((x) => x.textContent)"), times);

    const { days } = parseTimetable(text, 'UTC');
    const key = `${days[0].date} ${days[0].stages[0].name}`;
    await srv.api('PUT', '/api/festival', { id: 'neon', links: { [key]: 'https://www.youtube.com/wrong' } });
    await page.goto(`${srv.url}/?3#times-neon`);
    await page.waitFor("document.querySelector('.tt-stage .has')", { what: 'the wrong link' });
    await page.click('[data-find]');
    await page.waitFor("document.querySelector('#dlg').open", { what: 'the streams' });
    await page.evaluate("(() => { const s = document.querySelector('#tt-s0'); s.value = '-'; s.dispatchEvent(new Event('change', { bubbles: true })); })()");
    await page.click('#dlg-ok');
    await srv.waitFor(async () => !(await srv.api('GET', '/api/festival?id=neon')).json.links[key], { what: 'it to be gone' });
    assert.deepEqual(page.errors, []);
  } finally { await page.close(); await srv.stop(); }
});
