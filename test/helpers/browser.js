// A tiny headless-Chrome driver over the DevTools protocol, for the page
// tests. No dependencies: Node's built-in WebSocket and fetch. Clicks, typing
// and drags are real input events, so they go through the page like a mouse.

import fs from 'node:fs';
import { spawn, execFileSync } from 'node:child_process';
import { tempDir, sleep } from './harness.js';

/** Chrome, Chromium or Edge: $CHROME, the usual install paths, or PATH. null if none. */
export function findChrome() {
  const candidates = [
    process.env.CHROME,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
  ].filter(Boolean);
  for (const c of candidates) if (fs.existsSync(c)) return c;
  if (process.platform !== 'win32') {
    for (const name of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge']) {
      try { return execFileSync('which', [name], { encoding: 'utf8' }).trim(); } catch { /* next */ }
    }
  }
  return null;
}

/** Drive the page at `wsUrl` (a DevTools address). `end` stops the program showing it. */
async function drive(wsUrl, { width, height, timezone = '', end }) {
  const ws = new WebSocket(wsUrl);
  await new Promise((r, j) => { ws.addEventListener('open', r); ws.addEventListener('error', () => j(new Error('the page doesn\'t answer'))); setTimeout(() => j(new Error('the page doesn\'t answer')), 20000).unref(); });

  let seq = 0;
  const pending = new Map();
  const errors = []; // uncaught exceptions and console.error in the page
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) {
      const { resolve, reject } = pending.get(m.id);
      pending.delete(m.id);
      if (m.error) reject(new Error(m.error.message)); else resolve(m.result);
    }
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
  });
  // A page that's gone never answers, and a test that waits for it would hang without a word (4.0.1's check on Linux).
  ws.addEventListener('close', () => { for (const { reject } of pending.values()) reject(new Error('the page closed')); pending.clear(); });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    if (ws.readyState !== WebSocket.OPEN) return reject(new Error(`the page closed before ${method}`));
    const id = ++seq;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`no answer to ${method} ${String(params.expression || '').slice(0, 200)}`)); }, 90000);
    pending.set(id, { resolve: (v) => { clearTimeout(timer); resolve(v); }, reject: (e) => { clearTimeout(timer); reject(e); } });
    ws.send(JSON.stringify({ id, method, params }));
  });
  await send('Runtime.enable');
  await send('Page.enable');
  if (timezone) await send('Emulation.setTimezoneOverride', { timezoneId: timezone });
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });

  async function evaluate(expression) {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(`in page: ${r.exceptionDetails.exception?.description || r.exceptionDetails.text}\n${expression}`);
    return r.result.value;
  }

  async function waitFor(expression, { timeout = 15000, what = expression } = {}) {
    const t0 = Date.now();
    for (;;) {
      const v = await evaluate(expression).catch(() => null);
      if (v) return v;
      if (Date.now() - t0 > timeout) throw new Error(`timed out waiting for ${what}`);
      await sleep(100);
    }
  }

  /** Center of the first element matching `selector`. Gives a slow computer a moment to draw it. */
  async function center(selector) {
    for (let i = 0; ; i++) {
      const r = await settled(selector);
      if (r?.w && r.h) return r;
      if (i === 40) throw new Error(r ? `${selector} isn't visible` : `no element matches ${selector}`);
      await sleep(100);
    }
  }

  /** Where it is once it's scrolled into view and holds still, or null. */
  async function settled(selector) {
    return evaluate(`(async () => {
      let el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return null;
      el.scrollIntoView({ block: 'center', behavior: 'instant' });
      const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
      let last = '';
      for (let i = 0; i < 60; i++) {
        await frame();
        if (!el.isConnected) { // the list was drawn again
          el = document.querySelector(${JSON.stringify(selector)});
          if (!el) return null;
          el.scrollIntoView({ block: 'center', behavior: 'instant' });
        }
        const b = el.getBoundingClientRect();
        const now = [b.left, b.top, b.width, b.height].join();
        if (now === last) return { x: b.left + b.width / 2, y: b.top + b.height / 2, w: b.width, h: b.height, left: b.left };
        last = now;
      }
      return null;
    })()`);
  }

  const mouse = (type, x, y, extra = {}) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1, ...extra });

  /** Click it like a person: if something covers it (the Jobs bar, a message), scroll on or wait. */
  async function click(selector) {
    let { x, y } = await center(selector);
    for (let i = 0; ; i++) {
      const over = await evaluate(`(() => {
        const el = document.querySelector(${JSON.stringify(selector)});
        const hit = document.elementFromPoint(${x}, ${y});
        return !hit || el.contains(hit) || hit.contains(el) || hit.closest('label')?.contains(el) ? '' : hit.id || hit.className || hit.tagName;
      })()`);
      if (!over) break;
      if (i === 60) throw new Error(`${selector} is covered by ${over}`);
      await evaluate(`(document.querySelector('#page') || window).scrollBy({ top: ${i % 2 ? -150 : 150}, behavior: 'instant' })`);
      await sleep(200);
      const b = await evaluate(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
      ({ x, y } = b);
    }
    await mouse('mouseMoved', x, y, { button: 'none' });
    // A person sees it when the page moved in the meantime. Once the mouse moves, the page stays where it is.
    const now = await evaluate(`(() => { const r = document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect(); return r?.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; })()`);
    if (now) ({ x, y } = now);
    await mouse('mousePressed', x, y);
    await mouse('mouseReleased', x, y);
    await sleep(50);
  }

  /** With the right mouse button, for a menu. */
  async function rightClick(selector) {
    const { x, y } = await center(selector);
    await mouse('mousePressed', x, y, { button: 'right' });
    await mouse('mouseReleased', x, y, { button: 'right' });
    await sleep(50);
  }

  /** Replace an input's text, typed like a person would. */
  async function type(selector, text) {
    await click(selector);
    await evaluate(`document.querySelector(${JSON.stringify(selector)}).select()`);
    await send('Input.insertText', { text });
    await sleep(50);
  }

  async function key(k) {
    const text = k === 'Enter' ? '\r' : k.length === 1 ? k : undefined;
    const windowsVirtualKeyCode = { Escape: 27, Enter: 13 }[k]; // Chrome only closes a window for Escape with its code, and leaves a box as Enter does
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, text, windowsVirtualKeyCode });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, windowsVirtualKeyCode });
    await sleep(50);
  }

  async function drag(from, to, steps = 8) {
    await mouse('mouseMoved', from.x, from.y, { button: 'none' });
    await mouse('mousePressed', from.x, from.y);
    for (let i = 1; i <= steps; i++) {
      await mouse('mouseMoved', from.x + ((to.x - from.x) * i) / steps, from.y + ((to.y - from.y) * i) / steps);
    }
    await mouse('mouseReleased', to.x, to.y);
    await sleep(100);
  }

  /** Resize the window (e.g. narrower, for the one-column layout). */
  async function viewport(w, h) {
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
    await sleep(300);
  }

  async function goto(url) {
    // The old page can still answer for a moment on a slow computer, and it's "complete" too.
    await evaluate('window.leaving = true');
    await send('Page.navigate', { url });
    await waitFor('!window.leaving && document.readyState === "complete"', { what: `${url} to load` });
  }

  /** Run a script in every page opened from now on, before the page's own. */
  const initScript = (source) => send('Page.addScriptToEvaluateOnNewDocument', { source });

  /** PNG of the page, or of `clip` ({ x, y, width, height } in page pixels). */
  async function screenshot(file, clip = null) {
    const shot = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 } } : {}) });
    fs.writeFileSync(file, Buffer.from(shot.data, 'base64'));
  }

  async function close() {
    try { ws.close(); } catch { /* gone */ }
    await end();
  }

  /** Choose a video on Cut Sets, which never opens one by itself. */
  async function chooseVideo(name) {
    await waitFor(`[...document.querySelectorAll('#cut-source option')].some((o) => o.value === ${JSON.stringify(name)})`, { what: `${name} in the list` });
    await evaluate(`{ const s = document.querySelector('#cut-source'); s.value = ${JSON.stringify(name)}; s.dispatchEvent(new Event('change', { bubbles: true })); }`);
  }

  /** Double-click a recording in Files, which opens it in Cut Sets. */
  async function openFile(name) {
    const row = `#files-list [data-file="${name}"] .who`;
    await waitFor(`document.querySelector('${row}')`, { what: `${name} in Files` });
    await click(row);
    const { x, y } = await center(row);
    await mouse('mousePressed', x, y, { clickCount: 2 });
    await mouse('mouseReleased', x, y, { clickCount: 2 });
    await sleep(50);
  }

  /** Something of one set in Cut Sets (its place in the list): its row opens first, and Merge Up and such are in its menu. */
  async function setAct(n, act) {
    const row = `#sets .set:nth-child(${n})`;
    if (!await evaluate(`document.querySelector('${row}').classList.contains('selected')`)) await click(`${row} .num`);
    if (await evaluate(`Boolean(document.querySelector('${row} [data-act="${act}"]'))`)) return click(`${row} [data-act="${act}"]`);
    await click(`${row} [data-act="more"]`);
    await click(`#pop-menu [data-act="${act}"]`);
  }

  return { send, mouse, evaluate, waitFor, chooseVideo, openFile, setAct, center, click, rightClick, type, key, drag, goto, initScript, viewport, screenshot, close, errors };
}

/** Drive the window of an app that was started with a debugging port (KANDI_DEBUG_PORT). */
export async function attach(port, { width = 1600, height = 1200 } = {}) {
  const page = (await (await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(10000) })).json()).find((t) => t.type === 'page' && t.url.startsWith('http'));
  return drive(page.webSocketDebuggerUrl, { width, height, end: async () => {} });
}

export async function openBrowser({ width = 1600, height = 1200, timezone = '' } = {}) {
  const bin = findChrome();
  const profile = tempDir('chrome');
  const args = ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check',
    '--disable-gpu', '--disable-features=BackForwardCache', '--mute-audio', '--autoplay-policy=no-user-gesture-required', `--window-size=${width},${height}`, 'about:blank'];
  if (process.env.CI || process.getuid?.() === 0) args.unshift('--no-sandbox');
  // Own process group on Linux/macOS, so close() can stop Chrome's helper
  // processes too. Left running, they keep writing to the profile and keep
  // the test runner from exiting (that hung CI).
  const chrome = spawn(bin, args, { stdio: ['ignore', 'ignore', 'pipe'], detached: process.platform !== 'win32' });
  let stderr = '';
  const wsUrl = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Chrome didn't start:\n${stderr}`)), 20000);
    chrome.stderr.on('data', (c) => {
      stderr += c;
      const m = /DevTools listening on (ws:\/\/\S+)/.exec(stderr);
      if (m) { clearTimeout(timer); resolve(m[1]); }
    });
    chrome.on('exit', () => reject(new Error(`Chrome exited:\n${stderr}`)));
  });
  const port = new URL(wsUrl).port;
  const page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === 'page');
  async function end() {
    const exited = new Promise((r) => (chrome.exitCode !== null ? r() : chrome.once('exit', r)));
    if (process.platform === 'win32') {
      try { execFileSync('taskkill', ['/pid', String(chrome.pid), '/T', '/F'], { stdio: 'ignore' }); } catch { /* gone */ }
    } else {
      try { process.kill(-chrome.pid, 'SIGKILL'); } catch { /* gone */ }
    }
    await Promise.race([exited, sleep(5000)]);
    chrome.stderr.destroy();
    chrome.unref();
    // Best effort: a leftover temp profile shouldn't fail the tests.
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* temp folder */ }
  }

  return drive(page.webSocketDebuggerUrl, { width, height, timezone, end });
}
