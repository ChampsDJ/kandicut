// Somebody who clicks, types and drags wherever they feel like it, and what may never happen while they do.
// Everything comes from one number (the seed), so the same one makes the same choices again. How fast the
// computer is can still change what's on the screen at that moment, so what was done is also written down.

import fs from 'node:fs';
import path from 'node:path';
import { sleep } from './harness.js';

const q = JSON.stringify;

/** The same numbers for the same seed (mulberry32). */
function dice(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TEXTS = ['', ' ', 'Mossy', 'Velvet Comet', "Marlow's Mix", 'DRIZZLE b2b LUMEN8', '🎧 Night Kite', '<b>x</b>', '../../oops', 'CON', 'a/b\\c:d*e?"f', '{artist}', '{event}', '%PATH%', 'x'.repeat(200), 'Ünïcödé ñ 日本'];
const TIMES = ['0', '10', '1:30', '00:04:00', '4:59.5', '9:99:99', '-5', 'abc', '', '1e9', '00:00:00', '012000', '3.20'];
const LINKS = ['https://www.twitch.tv/slow', 'https://www.twitch.tv/offline', 'https://www.twitch.tv/drops', 'https://www.twitch.tv/no-streams', 'https://www.youtube.com/watch?v=abc', 'twitch.tv/live', 'hello', '', 'https://', 'javascript:alert(1)'];
const LINEUPS = ['8:00 PM - 8:02 PM Mossy\n8:02 PM Night Kite', 'nothing with times', '', '25:99 Nobody\n8 PM'];
const TIMETABLES = ['2027-07-02 Friday\nMain Stage\n19:00-20:00 Mossy\n20:00 Neon Fox', 'nothing with times', '', '2027-07-02\n20:00 Nobody', '2027-07-02 <b>x</b>\nconstructor\n23:00-01:00 <img src=x>\n__proto__\n00:10 B'];
const KEYS = ['Escape', 'Escape', 'Enter', ' ', 'n', 'i', 'o', 'c', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Tab', 'Delete', 'ctrl+z', 'ctrl+z', 'ctrl+y'];
const CODES = { Escape: 27, Enter: 13, ' ': 32, Tab: 9, Delete: 46, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40 };
const SIZES = [[1500, 950], [1500, 950], [1000, 640], [720, 500], [1920, 1080]];
// Asks the server to open windows of the computer, or goes online. The page only thinks it did.
const PRETEND = ['/api/open-folder', '/api/show-file', '/api/app/', '/api/tools/', '/api/addons/', '/api/notify/try'];
// Never typed in: which folders there are isn't what this is about.
const FOLDERS = '[name="outputDir"], [name="setsDir"], #np-out, #np-sets, #fs-out, #fs-sets, #video-path';
// These take sets away because somebody asked for it.
const TAKES_AWAY = /del|merge|undo|redo|dlg-ok|ctrl\+|Enter| (open|cut) a video/i;

/** Runs in the page before its own scripts. */
const INIT = `(() => {
  const real = window.fetch.bind(window);
  window.trouble = [];
  window.fetch = async (url, opts) => {
    const to = String(url);
    if (${q(PRETEND)}.some((p) => to.includes(p))) return Response.json({ ok: true, list: [], news: [] });
    const res = await real(url, opts);
    if (res.status >= 500) res.clone().text().then((t) => window.trouble.push('the server said ' + res.status + ' to ' + to + ': ' + t.slice(0, 300)));
    return res;
  };
  window.open = () => null;
  try { Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => {} } }); } catch { /* it's fine */ }
  addEventListener('click', (e) => { const a = e.target.closest?.('a[href]'); if (a && !a.getAttribute('href').startsWith('#')) e.preventDefault(); }, true);
})()`;

/** What can be clicked right now: seen, not off, and on top. With a name to write down. */
const TARGETS = `(() => {
  const name = (el) => (el.id ? '#' + el.id + ' ' : '') + Object.entries(el.dataset).filter(([k]) => ['act', 'view', 'pane', 'file', 'stop', 'start', 'remove', 'schedule', 'away', 'preset', 'recent', 'seek', 'f', 'key', 'stage', 'fill', 'find', 'edit', 'for'].includes(k)).map(([k, v]) => k + '=' + v + ' ').join('')
    + (el.name ? '[' + el.name + '] ' : '') + (el.matches('input, textarea') ? '' : (el.innerText || el.title || el.ariaLabel || '').trim().replace(/\\s+/g, ' ').slice(0, 40));
  const out = [];
  for (const el of document.querySelectorAll('button, input, textarea, select, summary, label:has(input), [role="menuitem"], [role="option"], .set, #files-list [data-file], canvas, video, [data-split]')) {
    if (el.disabled || el.closest('[hidden], [inert]') || !el.getClientRects().length) continue;
    const b = el.getBoundingClientRect();
    const [x, y] = [b.left + b.width / 2, b.top + b.height / 2];
    if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
    const hit = document.elementFromPoint(x, y);
    if (!hit || !(el.contains(hit) || hit.contains(el) && hit.closest('label'))) continue;
    const text = el.matches('textarea, input:not([type="checkbox"], [type="radio"], [type="range"])');
    out.push({ x, y, w: b.width, h: b.height, left: b.left, top: b.top, text, main: el.matches('.primary, .accent, [data-stop], [data-preset], [data-recent], #preset, [data-fill], [data-find], [data-stage], #capture-all, #lineup, #clip, #set-add, #gear, [role="tab"]'), tag: el.tagName, name: name(el).trim(), kind: !text ? '' : el.matches(${q(FOLDERS)}) ? 'folder' : el.id === 'tt-text' ? 'timetable' : el.matches('textarea') ? 'lineup' : /url/i.test(el.name + el.id) ? 'link' : /^(start|end)$/.test(el.dataset.f || '') || /timecode|start/i.test(el.id) ? 'time' : el.type === 'text' || el.type === 'search' || el.type === 'number' ? 'text' : 'folder' });
  }
  return out;
})()`;

/** Everything on the screen that has to make sense. */
const LOOK = `(() => {
  const seen = [...document.querySelectorAll('body *')].filter((el) => !el.closest('pre, script, style, .log, [hidden]') && el.getClientRects().length && [...el.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim())).map((el) => el.innerText.trim()).filter(Boolean);
  const bad = seen.filter((t) => /\\bundefined\\b|\\bNaN\\b|\\[object |Invalid Date|\\bnull\\b|is not a function|Cannot (read|set) prop/.test(t));
  const nobody = seen.filter((t) => /^(⚠\\s*)?(:|has no artist|ends before|ends after|overlaps|includes|runs) ?/.test(t));
  const wide = document.documentElement.scrollWidth > innerWidth + 1;
  const sets = [...document.querySelectorAll('#sets .set')].map((s) => ['name', 'start', 'end', 'filename'].map((f) => s.querySelector('[data-f="' + f + '"]').value));
  const open = document.querySelector('#cut-main').hidden ? '' : document.querySelector('#cut-source').value;
  return { bad: [...new Set(bad)].slice(0, 3), nobody: [...new Set(nobody)].slice(0, 3), wide, sets, open, event: document.querySelector('#cut-event').value, saved: document.querySelector('#cut-saved').textContent, trouble: window.trouble.splice(0), dialog: document.querySelector('#dlg').open ? document.querySelector('#dlg-title').textContent : '' };
})()`;

/**
 * Let somebody loose on the page. `files`: what may never change, { path: size }. Resolves with { did, found }:
 * what was done, and each problem with the step it was seen at.
 */
export async function beMessy({ page, srv, seed = 1, steps = 200, files = {}, seconds = Infinity, home = 'cut' }) {
  const roll = dice(seed);
  const pick = (list) => list[Math.floor(roll() * list.length)];
  const did = [];
  const found = [];
  const known = new Set();
  const report = (what) => { const key = what.replace(/\d+/g, '#').slice(0, 160); if (!known.has(key)) { known.add(key); found.push({ step: did.length, what, after: did.slice(-6) }); } };
  await page.initScript(INIT);
  await page.goto(`${srv.url}/?messy=${seed}#${home}`);
  const ready = () => page.waitFor(`document.querySelector('#conn').textContent === 'Connected' && document.querySelector('#preset').textContent`, { what: 'the page to be ready' });
  await ready();
  const { config } = await srv.state();
  let errors = page.errors.length;
  let last = null;
  let before = '';
  const until = Date.now() + seconds * 1000;

  const click = async (t, { count = 1, button = 'left' } = {}) => {
    await page.mouse('mouseMoved', t.x, t.y, { button: 'none' });
    for (let i = 1; i <= count; i++) {
      await page.mouse('mousePressed', t.x, t.y, { clickCount: i, button });
      await page.mouse('mouseReleased', t.x, t.y, { clickCount: i, button });
    }
  };
  const press = async (k) => {
    const ctrl = k.startsWith('ctrl+');
    const key = ctrl ? k.slice(5) : k;
    const text = ctrl ? undefined : key === 'Enter' ? '\r' : key.length === 1 ? key : undefined;
    const more = { key, code: key.length === 1 && key !== ' ' ? `Key${key.toUpperCase()}` : key === ' ' ? 'Space' : key, windowsVirtualKeyCode: CODES[key] || key.toUpperCase().charCodeAt(0), modifiers: ctrl ? 2 : 0 };
    await page.send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', text, ...more });
    await page.send('Input.dispatchKeyEvent', { type: 'keyUp', ...more });
  };

  /** One thing somebody does. Says what it was. */
  async function act() {
    const r = roll();
    if (r < 0.14) { const k = pick(KEYS); await press(k); return `press ${k}`; }
    if (r < 0.16) { const [w, h] = pick(SIZES); await page.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false }); return `make the window ${w}x${h}`; }
    if (r < 0.165) { await page.goto(`${srv.url}/?messy=${seed}.${did.length}#${pick(['cut', 'files', 'capture', home, home])}`); await ready(); return 'open the app again'; }
    let targets = await page.evaluate(TARGETS);
    if (home !== 'cut') { const stay = targets.filter((t) => !/^#preset|preset=|#gear|view=(files|cut|settings)/.test(t.name)); if (stay.length && roll() < 0.95) targets = stay; } // somebody with one thing in mind
    if (!targets.length) return 'nothing to click';
    // The small things of a set or a stream are most of what there is, so a kind is chosen first.
    const text = targets.filter((t) => t.text && t.kind !== 'folder');
    const drags = targets.filter((t) => t.tag === 'CANVAS' || /split/.test(t.name) || (t.tag === 'DIV' && !t.name));
    const others = targets.filter((t) => !t.text);
    if (r < 0.36 && text.length) {
      const t = pick(text);
      const value = pick({ time: TIMES, link: LINKS, lineup: LINEUPS, timetable: TIMETABLES, text: TEXTS }[t.kind]);
      await click(t, { count: 3 });
      await page.send('Input.insertText', { text: value });
      if (roll() < 0.4) await press('Enter');
      return `type ${q(value.slice(0, 40))} in ${t.name}`;
    }
    if (r < 0.46 && drags.length) {
      const t = pick(drags);
      const at = () => ({ x: t.left + roll() * t.w, y: t.top + roll() * t.h });
      const [from, to] = [at(), at()];
      if (t.tag !== 'CANVAS') { to.x += (roll() - 0.5) * 400; to.y += (roll() - 0.5) * 300; }
      await page.drag(from, to, 5);
      return `drag ${t.name || t.tag} from ${Math.round(from.x)},${Math.round(from.y)} to ${Math.round(to.x)},${Math.round(to.y)}`;
    }
    // Half of the time something that matters, or nothing would ever be finished: recordings, exports, clips, another preset.
    const main = others.filter((t) => t.main);
    const t = pick(main.length && roll() < 0.5 ? main : others.length ? others : targets);
    // Deleting and overwriting really do it. Here that's a no, so that anything that does go missing is a bug.
    const asks = /Delete|Overwrite|Replace That/.test(await page.evaluate(`document.querySelector('#dlg').open ? document.querySelector('#dlg').innerText : ''`));
    if (asks && /^#dlg-(ok|other)/.test(t.name)) { await press('Escape'); return `say no to ${t.name}`; }
    if (r > 0.96) { await click(t, { button: 'right' }); return `right-click ${t.name}`; }
    if (r > 0.88) { await click(t, { count: 2 }); return `double-click ${t.name}`; }
    await click(t);
    return `click ${t.name || t.tag}`;
  }

  /** What may never happen, whatever somebody did. */
  async function check(what) {
    const t0 = Date.now();
    const now = await Promise.race([page.evaluate(LOOK), sleep(8000).then(() => null)]);
    if (!now) return report('the page stands still: no answer in 8 seconds');
    if (Date.now() - t0 > 3000) report(`the page took ${Date.now() - t0} ms to answer`);
    for (const e of page.errors.slice(errors)) report(`error in the page: ${e}`);
    errors = page.errors.length;
    for (const t of now.trouble) if (!/Couldn't read .* as a video/.test(t)) report(t); // the right answer about Broken.mp4
    for (const t of now.bad) report(`on the screen: ${t.slice(0, 200)}`);
    for (const t of now.nobody) report(`a message without a name: ${t.slice(0, 200)}`);
    if (now.wide) report('the page is wider than the window');
    if (last && now.open && now.open === last.open && now.sets.length < last.sets.length && !TAKES_AWAY.test(what) && !TAKES_AWAY.test(before)) report(`${last.sets.length} sets became ${now.sets.length} after: ${what}`);
    last = now;
    before = what; // a click on Replace can do it a moment later, when the next thing was done already
  }

  /** Now and then: what's on the screen is what was saved, and nobody's files are touched. */
  async function checkSaved() {
    const read = () => page.evaluate(LOOK);
    const same = async () => {
      const now = await read();
      if (!now.open) return '';
      const p = (await srv.api('GET', `/api/project?source=${encodeURIComponent(now.open)}`)).json?.project;
      // Automatic file names are made again whenever the video opens, so only typed ones have to be in there.
      const typed = (p?.segments || []).map((s) => s.customFile);
      const saved = (p?.segments || []).map((s) => [s.name, s.customFile ? s.filename : '']);
      const shown = now.sets.map(([name, , , filename], i) => [name, typed[i] ? filename : '']);
      return q(saved) === q(shown) ? '' : `not saved in ${now.open}: the screen has ${q(shown).slice(0, 300)}, the file ${q(saved).slice(0, 300)}`;
    };
    let why = await same();
    for (let i = 0; why && i < 12; i++) { await sleep(250); why = await same(); }
    if (why) report(why);
    for (const [file, size] of Object.entries(files)) if (!fs.existsSync(file) || fs.statSync(file).size !== size) report(`${path.basename(file)} was changed or is gone`);
    const c = (await srv.state()).config;
    if (c.outputDir !== config.outputDir) report(`the recordings folder became ${c.outputDir}`);
  }

  /** Whatever is open: with Esc and the tabs you always get out of it. */
  async function getOut() {
    await sleep(500); // a window that was asked for may still be on its way
    for (let i = 0; i < 8 && await page.evaluate(`Boolean(document.querySelector('dialog[open]')) || !document.querySelector('#view-settings').hidden`); i++) {
      await press('Escape');
      await sleep(120);
    }
    const stuck = await page.evaluate(`document.querySelector('dialog[open]')?.innerText.slice(0, 80) || (document.querySelector('#view-settings').hidden ? '' : 'Settings')`);
    if (stuck) {
      report(`Esc doesn't get you out of: ${stuck}`);
      await page.evaluate(`document.querySelector('dialog[open]')?.close(''); document.querySelector('#settings-close').click()`);
      await sleep(200);
      await page.evaluate(`document.querySelector('#dlg').open && document.querySelector('#dlg').close('other')`);
      await sleep(100);
    }
    for (const v of ['files', 'cut']) {
      await page.click(`nav [data-view="${v}"]`).catch((err) => report(`can't go to ${v}: ${err.message}`));
      if (await page.evaluate(`document.querySelector('#view-${v}').hidden`)) report(`${v} doesn't open`);
    }
  }

  for (let i = 0; i < steps && Date.now() < until; i++) {
    let what = '';
    try {
      what = await act();
      did.push(what);
      if (roll() < 0.3) await sleep(roll() * 300);
      await check(what);
      if (home !== 'cut' && i % 9 === 6) await page.evaluate(`document.querySelector('dialog[open]') || !document.querySelector('#view-settings').hidden || document.querySelector('nav [data-view="${home}"]')?.getClientRects().length && document.querySelector('nav [data-view="${home}"]').click()`);
      if (i % 25 === 24) { await getOut(); did.push('(everything closed)'); last = null; await checkSaved(); }
    } catch (err) {
      report(`stopped working after "${what || did.at(-1)}": ${err.message.slice(0, 300)}`);
      if ((await srv.api('GET', '/api/state').catch(() => ({ status: 0 }))).status !== 200) { report(`the server is gone:\n${srv.log().slice(-600)}`); break; }
      await page.goto(`${srv.url}/?messy=${seed}.${did.length}#cut`).then(ready).catch(() => {});
      last = null;
    }
  }
  return { did, found };
}
