// Builds assets/splash.png (the logo, for the splash screen on Windows) and assets/kandicut.ico from assets/icon.svg (20 px and up) and
// assets/icon-small.svg (16 px, just the letters: the row of beads turns to mush there), using headless Chrome or Edge to render.
// Usage: node scripts/build-icon.mjs
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ASSETS = path.join(ROOT, 'assets');
const SIZES = [
  [16, 'icon-small.svg'], ...[20, 24, 32, 40, 48, 64, 128, 256].map((size) => [size, 'icon.svg']),
];

const browsers = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
];
const browser = browsers.find((b) => fs.existsSync(b));
if (!browser) throw new Error('Chrome or Edge is needed to render the icon.');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'kandi-icon-'));
const port = 9400 + Math.floor(Math.random() * 400);
const proc = spawn(browser, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank']);

try {
  let targets;
  for (let i = 0; i < 60 && !targets; i++) {
    try { targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); } catch { await sleep(250); }
  }
  const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r));
  let id = 0;
  const pending = new Map();
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); }
  });
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Page.enable');
  await send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });

  const pngs = [];
  for (const [size, svg] of SIZES) {
    await send('Emulation.setDeviceMetricsOverride', { width: size, height: size, deviceScaleFactor: 1, mobile: false });
    const src = `data:image/svg+xml;base64,${fs.readFileSync(path.join(ASSETS, svg)).toString('base64')}`;
    const html = `<html><body style="margin:0;background:transparent"><img src="${src}" width="${size}" height="${size}" style="display:block"></body></html>`;
    await send('Page.navigate', { url: `data:text/html,${encodeURIComponent(html)}` });
    await sleep(400);
    const shot = await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: size, height: size, scale: 1 } });
    pngs.push([size, Buffer.from(shot.data, 'base64')]);
  }
  await send('Emulation.setDeviceMetricsOverride', { width: 1063, height: 118, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: `data:text/html,${encodeURIComponent(`<html><body style="margin:0;background:transparent"><img src="data:image/svg+xml;base64,${fs.readFileSync(path.join(ASSETS, 'logo.svg')).toString('base64')}" width="1063" height="118" style="display:block"></body></html>`)}` });
  await sleep(400);
  const logo = await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: 1063, height: 118, scale: 1 } });
  fs.writeFileSync(path.join(ASSETS, 'splash.png'), Buffer.from(logo.data, 'base64'));
  ws.close();

  // ICO container holding PNG images (supported since Windows Vista).
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(pngs.length, 4);
  const dir = Buffer.alloc(16 * pngs.length);
  let offset = 6 + dir.length;
  pngs.forEach(([size, png], i) => {
    const o = i * 16;
    dir.writeUInt8(size >= 256 ? 0 : size, o);
    dir.writeUInt8(size >= 256 ? 0 : size, o + 1);
    dir.writeUInt16LE(1, o + 4); // planes
    dir.writeUInt16LE(32, o + 6); // bits per pixel
    dir.writeUInt32LE(png.length, o + 8);
    dir.writeUInt32LE(offset, o + 12);
    offset += png.length;
  });
  const out = path.join(ASSETS, 'kandicut.ico');
  fs.writeFileSync(out, Buffer.concat([header, dir, ...pngs.map(([, p]) => p)]));
  fs.writeFileSync(path.join(ASSETS, 'icon-256.png'), pngs.at(-1)[1]);
  console.log(`Wrote ${out} (${pngs.map(([s]) => s).join(', ')} px)`);
} finally {
  proc.kill();
  setTimeout(() => fs.rmSync(profile, { recursive: true, force: true }), 500);
}
