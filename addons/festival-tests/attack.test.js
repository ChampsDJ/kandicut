// The five pages under attack: damaged and hostile files, a site that sends nonsense or refuses, no server, odd windows, and somebody who
// clicks and types at random. Never the real YouTube. SEED=5 repeats one run: node --test addons/festival-tests/attack.test.js
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT, startServer, tempDir } from '../../test/helpers/harness.js';
import { openBrowser } from '../../test/helpers/browser.js';
import { addonFiles } from './look.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PAGES = {
  'edc-las-vegas': { preset: 'EDC Las Vegas', view: 'edc-sky', ready: '.edc-card', edition: 'las-vegas', year: '2026', poster: '.edc-poster', all: '.edc-all' },
  tomorrowland: { preset: 'Tomorrowland', view: 'tml-book', ready: '.tml-sets li', edition: 'belgium', year: '2026', poster: '.tml-poster', all: '[data-all]' },
  coachella: { preset: 'Coachella', view: 'coachella-desert', ready: '.coa-card', edition: 'coachella', year: '2026', poster: '.coa-poster', all: '.coa-all' },
  'ultra-miami': { preset: 'Ultra Miami', view: 'ultra-united', ready: '.ultra .ps-few', edition: 'miami', year: '2026', poster: '.ultra-flyer', all: '.ultra-all' },
  luminosity: { preset: 'Luminosity', view: 'lumi-heart', ready: '.lumi .ps-few', edition: 'beach', year: '2026', poster: '.lumi-poster', all: '.lumi-all' },
};
const tmp = tempDir('attack');
after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
const X = '<img src=x onerror="window.hacked=1">';
const V = (n) => `bad${String(n).padStart(8, '0')}`;
/** What somebody, or a disk that fails, could have made of the list of sets that were found later. */
const nasty = (p) => ({ __proto__: null, [p.edition]: { [p.year]: [
  null, 5, 'x', [], {}, { id: '../../config', artist: 'x', seconds: 4000 }, { id: `${V(1)}"onerror`, artist: X, seconds: 4000 }, { id: V(2), artist: {}, seconds: 4000 }, { id: V(3), artist: X, seconds: X },
  { id: V(4), artist: 'No Length' }, { id: V(5), artist: X, seconds: 4000, stage: X, weekend: X, views: X, day: X }, { id: V(6), artist: 'n'.repeat(5000), seconds: 4000, stage: { a: 1 }, weekend: 9 },
  { id: V(7), artist: '   ', seconds: 4000 }, { id: V(8), artist: 'CON', seconds: 5000 }, { id: V(9), artist: '../../..', seconds: 5000 }, { id: V(5), artist: 'Twice', seconds: 9000 },
], 1812: [{ id: V(10), artist: 'Napoleon', seconds: 4000 }], [X]: 'x' }, nowhere: { 2026: 'x' } });

async function under(id, work, { files: more = {}, env = {} } = {}) {
  const p = PAGES[id], out = path.join(tmp, `${id}-${Object.keys(env).length}-${Date.now()}`);
  fs.mkdirSync(out);
  const outside = [];
  const site = http.createServer((req, res) => { outside.push(req.url); res.writeHead(200, { 'Content-Type': 'image/jpeg' }).end('<script>'); });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  const asked = path.join(out, 'asked.txt'), mood = path.join(out, 'mood.txt');
  fs.writeFileSync(asked, '');
  const srv = await startServer({ config: { outputDir: out, setsDir: out, preset: 'Any Show', presets: [], ytdlpPath: path.join(HERE, 'fake-hostile.mjs'), streamlinkPath: path.join(ROOT, 'test/fixtures/fake-streamlink.mjs') },
    files: { ...addonFiles([id]), ...more }, desktop: () => null, env: { KANDI_PICTURES: `http://127.0.0.1:${site.address().port}`, KANDI_DOWNLOAD_PAUSE: '0.2', ASKED: asked, MOOD: mood, ...env } });
  const page = await openBrowser({ width: 1500, height: 950 });
  const ev = (x) => page.evaluate(x);
  const open = async () => {
    await srv.api('POST', '/api/preset', { action: 'use', name: p.preset });
    await page.goto(`${srv.url}/?${Date.now()}#${p.view}`);
    await page.waitFor(`document.querySelector('${p.ready}')?.getClientRects().length`, { what: `${id}'s page` });
    // A link to YouTube would open the real one.
    await ev("document.addEventListener('click', (e) => { if (e.target.closest('a[target]')) e.preventDefault(); }, true)");
  };
  const text = (sel) => ev(`document.querySelector(${JSON.stringify(sel)})?.innerText.replace(/\\s+/g, ' ').trim()`);
  try {
    await open();
    await work({ p, srv, page, ev, open, text, outside, asked: () => fs.readFileSync(asked, 'utf8').split('\n').filter(Boolean), mood: (m) => fs.writeFileSync(mood, m), out });
    assert.equal(await ev('window.hacked'), undefined, 'nothing from outside ran');
    assert.deepEqual(page.errors, []);
    assert.equal((await srv.api('GET', '/api/state')).status, 200, 'the server is still there');
  } finally { await page.close(); await srv.stop(); site.close(); }
}

for (const [id, p] of Object.entries(PAGES)) {
  test(`${id}: damaged and hostile files, and a site that sends nonsense`, { timeout: 120000 }, async () => {
    const lineup = JSON.parse(addonFiles([id])[`addons/${id}/lineups.json`])[p.edition][p.year];
    const pack = `addons/${id}/pictures/${p.edition}-${p.year}.bin`;
    await under(id, async ({ srv, page, ev, open, asked, mood, outside, out }) => {
      const past = async () => (await srv.api('GET', `/api/addons/${id}/past`)).json.sets[p.edition];
      const list = (await past())[p.year];
      const mine = list.filter((s) => s.id.startsWith('bad'));
      assert.ok(mine.length >= 3 && mine.every((s) => typeof s.artist === 'string' && s.artist.length <= 100 && Number.isInteger(s.seconds) && s.views === undefined), JSON.stringify(mine).slice(0, 600));
      assert.equal((await past())[1812], undefined);
      await page.click(p.all);
      await page.waitFor("document.querySelector('.ps:not([hidden]) .ps-card')", { what: 'All Sets' });
      assert.equal(await ev("document.querySelectorAll('.ps-card').length"), list.length);
      assert.equal(await ev("/NaN|undefined|\\[object/.test(document.querySelector('.ps').innerText)"), false);

      // Pictures: only of what's in the list, whatever is asked for.
      const pic = (q) => fetch(`${srv.url}/api/addons/${id}/picture?${q}`).then((r) => r.status);
      const before = outside.length;
      for (const q of ['id=zzzzzzzzzzz', 'id=zzzzzzzzzzz&big', 'id=../../../aa', 'id=%2e%2e%2fconfig', 'id=', '', 'id=__proto__xx', `id=${V(10)}`]) assert.ok((await pic(q)) >= 400, q);
      assert.equal(outside.length, before, 'a video that is not in the list is never asked for');

      // Look for New Sets: pressed by ten windows at once, and again.
      const look = (body) => srv.api('POST', `/api/addons/${id}/look`, body);
      const all = await Promise.all(Array.from({ length: 10 }, () => look({ edition: p.edition, year: p.year })));
      assert.ok(all.every((r) => r.status === 200), JSON.stringify(all[0].json).slice(0, 200));
      assert.equal(asked().length, 2, 'two searches in all');
      assert.equal((await look({ edition: p.edition, year: p.year })).json.found, 0);
      assert.equal(asked().length, 2);
      for (const s of (await past())[p.year]) assert.ok(/^[\w-]{11}$/.test(s.id) && !/[<>]/.test(s.artist.replace(X, '')) && s.seconds < 86400, JSON.stringify(s).slice(0, 200));
      for (const body of [{}, null, [], { edition: '__proto__', year: 'constructor' }, { edition: p.edition, year: [p.year, 1] }, { edition: { a: 1 }, year: 5 }, 'x', '{', { edition: p.edition, year: '1812' }]) { const { status } = await look(body); assert.ok(status >= 400 && status < 500, `${JSON.stringify(body)}: ${status}`); }
      for (const [m, u] of [['POST', 'past'], ['GET', 'look'], ['GET', '../../../config'], ['GET', 'constructor'], ['DELETE', 'picture']]) { const { status } = await srv.api(m, `/api/addons/${id}/${u}`, m === 'GET' ? undefined : {}); assert.ok(status >= 400 && status < 500, `${m} ${u}: ${status}`); }
      assert.equal(asked().length, 2);

      // YouTube has had enough: said in plain words, once, and the page goes on.
      mood('bot');
      const other = Object.keys(await past()).find((y) => y !== p.year);
      const no = await look({ edition: p.edition, year: other });
      assert.equal(no.status, 502);
      assert.match(no.json.error, /wants a break/);
      assert.equal(asked().length, 3, 'the second search is left out');
      mood('');

      // One with a name that no file can have.
      await open();
      await page.click(p.all);
      await ev(`document.querySelector('[data-set="${V(9)}"]')?.click(); document.querySelector('[data-set="${V(8)}"]')?.click()`);
      await page.waitFor("!document.querySelector('.ps-foot').hidden", { what: 'the choice' });
      await ev("{ const b = document.querySelector('.ps-get'); b.click(); b.disabled = false; b.click(); }");
      await page.waitFor("document.querySelector('dialog[open] [name=size]')", { what: 'the question' });
      await page.click('#dlg-ok');
      await srv.waitFor(async () => { const j = (await srv.state()).jobs.filter((x) => x.type === 'download'); return j.length && j.every((x) => x.status === 'done'); }, { what: 'the downloads' });
      assert.equal(await ev("Boolean(document.querySelector('dialog[open]'))"), false, 'asked once');
      for (const f of (await srv.state()).jobs.filter((x) => x.type === 'download').map((j) => j.file)) assert.equal(path.dirname(path.join(out, f)), out, f);
    }, {
      files: { [`past-${id}.json`]: JSON.stringify(nasty(p)), [pack]: Buffer.from([255, 255, 255, 255, 1, 2, 3]), [`addons/${id}/pictures/a.bin`]: Buffer.alloc(0), [`addons/${id}/pictures/b.bin`]: (() => { const h = Buffer.from(JSON.stringify({ [V(5)]: [-5, 1e15], [V(6)]: 'x' })), n = Buffer.alloc(4); n.writeUInt32LE(h.length); return Buffer.concat([n, h]); })() },
      env: { NAMES: JSON.stringify(Object.values(lineup).filter((n) => typeof n === 'string').slice(0, 12)) },
    });
  });

  test(`${id}: no server, other tabs, and somebody who clicks at random`, { timeout: 150000 }, async () => {
    for (const broken of ['{', '[]', 'null', '"x"']) {
      // Read once at the start of each answer, so it can be tried on a running one.
      await under(id, async ({ srv }) => { assert.equal((await srv.api('GET', `/api/addons/${id}/past`)).status, 200, broken); }, { files: { [`past-${id}.json`]: broken } });
      if (id !== 'coachella') break; // the same code in each
    }
    await under(id, async ({ srv, page, ev, open }) => {
      // The large poster stays behind when you go to another tab: its keys don't work there.
      await page.click(p.poster);
      await page.waitFor("document.querySelector('.ps-big')", { what: 'the poster' });
      await ev("document.querySelector('.tabs [data-view=\"capture\"]').click()");
      await page.waitFor("document.querySelector('[name=\"channelUrl\"]').getClientRects().length", { what: 'Source' });
      const swallowed = await ev("['ArrowLeft', 'Escape', 'Tab'].map((key) => !document.querySelector('[name=\"channelUrl\"]').dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })))");
      assert.deepEqual(swallowed, [false, false, false], 'keys typed in Source');
      await ev(`document.querySelector('.tabs [data-view="${p.view}"]').click()`);
      await page.key('Escape');
      assert.equal(await ev("Boolean(document.querySelector('.ps-big'))"), false);

      const seed = Number(process.env.SEED) || (Date.now() % 100000);
      console.log(`${id}: SEED=${seed}`);
      const SIZES = [[1500, 950], [320, 300], [2560, 1300], [900, 400], [1130, 720]];
      for (let part = 0; part < 6; part++) {
        await page.viewport(...SIZES[part % SIZES.length]);
        const did = await ev(`(async () => {
          let s = ${seed + part * 977} || 1;
          const dice = (n) => { s = (s * 16807 + 11) % 2147483647; return s % n; };
          const root = document.querySelector('#view-${p.view}'), did = [];
          const seen = (x) => x.getClientRects().length && !x.disabled;
          const TEXT = ['', 'a', 'Ti\\u00ebsto', '<img src=x onerror="window.hacked=1">', '((((', '\\\\', '%00', 'x'.repeat(5000), '\\u{1f389}'];
          for (let i = 0; i < 160; i++) {
            const dlg = document.querySelector('dialog[open]');
            if (!root.getClientRects().length && !dlg) { document.querySelector('.tabs [data-view="${p.view}"]').click(); }
            const all = [...(dlg || root).querySelectorAll('button, [data-year], [data-place], [data-edition], input, select, a[href]')].filter(seen);
            const x = all[dice(all.length || 1)];
            if (!x) continue;
            const name = x.className?.baseVal ?? x.className;
            did.push((x.dataset.year || x.dataset.set || x.id || name || x.tagName).slice(0, 30));
            if (x.matches('input[type=search]')) { x.value = TEXT[dice(TEXT.length)]; x.dispatchEvent(new Event('input', { bubbles: true })); }
            else if (x.matches('select')) { x.selectedIndex = dice(x.options.length); x.dispatchEvent(new Event('change', { bubbles: true })); }
            else {
              x.focus?.();
              for (let n = 0; n <= dice(3); n++) x.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: dice(innerWidth), clientY: dice(innerHeight) }));
            }
            if (!dice(3)) (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', { key: ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter', ' ', 'Escape', 'Tab', 'PageDown'][dice(9)], bubbles: true, cancelable: true }));
            if (!dice(4)) await new Promise((r) => setTimeout(r, dice(40)));
          }
          return did;
        })()`);
        assert.deepEqual(page.errors, [], `SEED=${seed}, part ${part}: … ${did.slice(-12).join(', ')}`);
        assert.equal(await ev(`/.{0,60}(NaN|undefined|\\[object).{0,40}/.exec(document.querySelector('#view-${p.view}').innerText)?.[0]`), undefined, `SEED=${seed}, part ${part}`);
      }
      // Whatever is open now, it all closes again and the page still works.
      await page.viewport(1500, 950);
      for (let i = 0; i < 12; i++) await page.key('Escape');
      await ev(`document.querySelector('.tabs [data-view="${p.view}"]').click()`);
      assert.equal(await ev("Boolean(document.querySelector('dialog[open], .ps-big')) || !document.querySelector('.ps').hidden"), false, `SEED=${seed}: everything closed`);
      assert.ok(await ev(`document.querySelector('${p.poster}').getClientRects().length > 0`), `SEED=${seed}`);
      await srv.api('POST', '/api/jobs/cancel-all', {});

      // The server is gone for a moment while somebody goes on.
      await open();
      await ev("{ const real = window.fetch; window.fetch = () => Promise.reject(new TypeError('Failed to fetch')); window.back = () => { window.fetch = real; }; }");
      await ev(`document.querySelector('${p.ready.split(' ').at(-1)}').click(); document.querySelector('${p.all}').click()`);
      await page.waitFor("document.querySelector('.ps:not([hidden])')", { what: 'All Sets without a server' });
      await ev("document.querySelector('.ps-look').click()");
      await page.waitFor("!document.querySelector('.ps-look').disabled && document.querySelector('#toasts').innerText", { what: 'a message, and the button back' });
      await ev('window.back()');
      await page.key('Escape');
    });
  });
}
