// How often sites get asked (server/polite.js): one question at a time, with pauses, and none by itself while the site wants a break.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { BREAK_SAYS, Polite, breakFor, pace, wantsBreak } from '../server/polite.js';
import { listStreams, lookUp } from '../server/ytdlp.js';
import { Capture, Captures } from '../server/capture.js';
import { Watch } from '../server/watch.js';
import { troubleIn } from '../public/js/trouble.js';
import { tempDir } from './helpers/harness.js';

const YT = 'https://www.youtube.com/watch?v=aaaaaaaaaaa';
const tmp = tempDir('polite');
after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
const refused = (err) => err.rest === true;
/** Without the tests' shortcut, like for everybody else. */
async function forReal(work) { const was = process.env.KANDI_PACE; delete process.env.KANDI_PACE; try { return await work(); } finally { process.env.KANDI_PACE = was; } }

test('what a site says when it has had enough', () => {
  const says = ["Sign in to confirm you're not a bot. Use --cookies-from-browser", 'Sign in to confirm you’re not a bot', 'HTTP Error 429: Too Many Requests', "This content isn't available, try again later.", 'rate-limited by YouTube', '429 Client Error: Too Many Requests for url'];
  for (const s of says) {
    assert.ok(wantsBreak(s), s);
    const t = troubleIn(`ERROR: [youtube] x: ${s}`);
    assert.match(t.text, /wants a break/, s);
    assert.equal(t.fix, false, `a newer tool doesn't help: ${s}`);
  }
  for (const s of ['This video is private', 'Sign in to confirm your age', 'HTTP Error 403: Forbidden', 'took 429 ms', '']) assert.ok(!wantsBreak(s), s);
  assert.deepEqual([1, 2, 3, 4, 9].map(breakFor), [10, 20, 40, 60, 60]);
});

test('the pauses are there when nothing is set, and only a plain 0 takes them away', async () => {
  await forReal(() => assert.equal(pace(), 1));
  for (const odd of ['', 'nonsense', '-3']) { process.env.KANDI_PACE = odd; assert.equal(pace(), 1, odd); }
  process.env.KANDI_PACE = '0';
  assert.equal(pace(), 0);
});

test('one at a time, with a pause, the same question once, and whoever clicked goes first', async () => {
  const p = new Polite({ gap: 60, selfGap: 120, scale: () => 1 });
  const log = [];
  let running = 0, most = 0;
  const work = (name) => async () => { log.push([name, Date.now()]); most = Math.max(most, ++running); await new Promise((r) => setTimeout(r, 30)); running -= 1; return name; };
  const all = [p.ask(YT, 'a', work('a')), p.ask(YT, 'self', work('self'), { self: true }), p.ask('https://youtu.be/x', 'b', work('b')), p.ask(YT, 'b', work('never'))];
  assert.deepEqual(await Promise.all(all), ['a', 'self', 'b', 'b']);
  assert.deepEqual(log.map(([n]) => n), ['a', 'b', 'self']);
  assert.equal(most, 1);
  assert.ok(log[1][1] - log[0][1] >= 80 && log[2][1] - log[1][1] >= 140, 'pauses');
  const other = Date.now();
  await p.ask('https://www.twitch.tv/x', 'c', work('c'));
  assert.ok(Date.now() - other < 60, 'another site has its own line');
  await assert.rejects(p.ask(YT, 'd', () => { throw new Error('broken'); }), /broken/);
  assert.equal(await p.ask(YT, 'd', work('d')), 'd', 'and the line goes on');
});

test('a break: nothing asks by itself, a click once a minute, and each break is longer', async () => {
  let now = 1e12, asked = 0;
  const p = new Polite({ gap: 0, selfGap: 0, now: () => now, scale: () => 1 });
  const bot = async () => { asked += 1; throw Object.assign(new Error('x'), { rest: true }); };
  const good = async () => { asked += 1; return 1; };
  const min = (n) => { now += n * 60000; };
  await assert.rejects(p.ask(YT, 1, bot, { self: true }), refused);
  assert.equal(p.resting(YT), 600000);
  for (let i = 0; i < 20; i++) await assert.rejects(p.ask(YT, `s${i}`, good, { self: true }), { message: BREAK_SAYS });
  assert.equal(asked, 1);
  await assert.rejects(p.ask(YT, 2, bot), refused);
  for (let i = 0; i < 20; i++) await assert.rejects(p.ask(YT, `c${i}`, good), refused);
  assert.equal(asked, 2, 'one click got through');
  assert.equal(p.resting(YT), 600000, 'the same break');
  min(11);
  await assert.rejects(p.ask(YT, 3, bot, { self: true }), refused);
  assert.equal(p.resting(YT), 1200000);
  min(2);
  assert.equal(await p.ask(YT, 4, good), 1);
  assert.equal(p.resting(YT), 0, 'it answers again');
});

test('there is a most in an hour, also with what waiting captures ask', async () => {
  let now = 1e12;
  const p = new Polite({ gap: 0, selfGap: 0, hour: 5, most: 8, now: () => now, scale: () => 1 });
  for (let i = 0; i < 3; i++) p.count(YT);
  for (let i = 0; i < 2; i++) await p.ask(YT, i, async () => 1, { self: true });
  await assert.rejects(p.ask(YT, 'x', async () => 1, { self: true }), refused);
  for (let i = 0; i < 3; i++) await p.ask(YT, `c${i}`, async () => 1);
  await assert.rejects(p.ask(YT, 'y', async () => 1), /last hour/);
  now += 3601000;
  assert.equal(await p.ask(YT, 'z', async () => 1), 1);
});

/** A yt-dlp that writes down each time it's asked. */
function tool(name, code) {
  const file = path.join(tmp, `${name}.mjs`), log = path.join(tmp, `${name}.log`);
  fs.writeFileSync(file, `import fs from 'node:fs'; fs.appendFileSync(${JSON.stringify(log)}, 'x'); ${code}`);
  return { ytdlpPath: file, asked: () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').length : 0) };
}
const BOT = `console.error("ERROR: [youtube] x: Sign in to confirm you’re not a bot. Use --cookies-from-browser or --cookies"); process.exit(1);`;

test('yt-dlp: a list asked for again and again is one question, and the bot message is said in plain words', () => forReal(async () => {
  const list = tool('list', `console.log(JSON.stringify({ title: 'One', url: 'https://x.test/1', channel: 'Mossy' })); console.log('[1]'); console.log('null');`);
  const got = await Promise.all(Array.from({ length: 10 }, () => listStreams(list, 'https://list.test/@x')));
  await listStreams(list, 'https://list.test/@x');
  assert.equal(list.asked(), 1);
  assert.deepEqual(got[9].map((s) => [s.title, s.channel]), [['One', 'Mossy']]);
  const bot = tool('bot', BOT);
  for (const ask of [() => lookUp(bot, 'https://bot.test/v'), () => lookUp(bot, 'https://bot.test/w'), () => listStreams(bot, 'https://bot.test/@x')]) await assert.rejects(ask(), (err) => refused(err) && /wants a break/.test(err.message) && !/cookies/.test(err.message));
  assert.equal(bot.asked(), 2, 'the first, and one click during the break');
}));

test('a stream that is waited for: never every second, together no more than a few, and it goes on after a break', () => forReal(async () => {
  const c = new Capture();
  c.state.tool = 'yt-dlp';
  const every = (more, retrySeconds = 1) => { Object.assign(c, { far: false, blocked: false, ...more, opts: { retrySeconds, waiting: () => more.waiting || 1 } }); return c.untilNext(); };
  assert.equal(every({}), 30);
  assert.equal(every({}, 90), 90, 'what you chose, if it is longer');
  assert.equal(every({ waiting: 7 }), 140);
  assert.equal(every({ far: true }), 600);
  assert.equal(every({ blocked: true }), 300);
  assert.equal(c.retryEvery(), 60);
  c.blocked = false;
  assert.equal(c.retryEvery(), 10);
  c.state.tool = 'streamlink';
  assert.equal(c.retryEvery(), 1);

  // The site refuses the very first look, at a schedule's time: that's no reason to give the show up.
  const bot = tool('capture', BOT);
  const captures = new Captures();
  captures.start({ tool: 'yt-dlp', bin: bot.ytdlpPath, url: 'https://capture.test/live', retrySeconds: 1, outPath: path.join(tmp, 'a.ts'), fileName: 'a.ts', reconnectSeconds: 0 });
  for (let i = 0; i < 200 && !/wants a break/.test(captures.list()[0].log.join('\n')); i++) await new Promise((r) => setTimeout(r, 25));
  const [s] = captures.list();
  assert.deepEqual([s.status, s.nextLook, s.trouble?.fix], ['waiting', 300, false], s.log.join('\n'));
  assert.match(s.log.at(-1), /Checking again in 5 minutes/);
  await new Promise((r) => setTimeout(r, 1500));
  assert.equal(bot.asked(), 1);
  captures.stop();
}));

test('streamlink gets no less than five seconds either', () => forReal(async () => {
  const captures = new Captures();
  const wait = tool('sl', 'setTimeout(() => {}, 20000)');
  captures.start({ tool: 'streamlink', bin: wait.ytdlpPath, url: 'https://sl.test/x', retrySeconds: 1, outPath: path.join(tmp, 'b.ts'), fileName: 'b.ts', reconnectSeconds: 0 });
  assert.match(captures.list()[0].command, /--retry-streams 5 /);
  assert.equal(captures.list()[0].nextLook, 5);
  const done = new Promise((r) => captures.on('state', (s) => s.status === 'idle' && r()));
  captures.stop();
  await done;
}));

test('the watch list asks YouTube every fifth time, and leaves a site alone that wants a break', async () => {
  const asked = { tw: 0, yt: 0, no: 0 };
  const list = Object.keys(asked).map((name) => ({ name, url: `https://${name}.test/x`, tool: name === 'yt' ? 'yt-dlp' : 'streamlink' }));
  const w = new Watch({ every: 0.1, get: () => ({ on: true, list }), recording: () => false, start: () => {},
    check: async ({ name }) => { asked[name] += 1; if (name === 'no') throw Object.assign(new Error('a break'), { rest: true }); return { live: false }; } });
  const t0 = Date.now();
  for (let i = 0; i < 10; i++) w.refresh(); // ten changes of the settings
  await new Promise((r) => setTimeout(r, 900));
  const rounds = (Date.now() - t0) / 100;
  w.close();
  assert.ok(asked.tw >= 5, JSON.stringify(asked));
  assert.ok(asked.yt >= 1 && asked.yt <= Math.ceil(rounds / 4.4) + 1 && asked.yt < asked.tw, JSON.stringify(asked));
  assert.ok(asked.no <= 2, JSON.stringify(asked));
  assert.deepEqual(w.list().map((x) => x.status), ['offline', 'offline', 'problem']);
  assert.equal(new Watch({}).opts.every, 60);
});
