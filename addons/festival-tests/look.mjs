// Pictures of a page: node addons/festival-tests/look.mjs <preset> <view> <folder> <width> <height> name[=script] …
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT, startServer, tempDir } from '../../test/helpers/harness.js';
import { openBrowser } from '../../test/helpers/browser.js';
export const addonFiles = (ids) => { const files = {}; const home = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'); for (const id of ids) for (const f of fs.readdirSync(path.join(home, id), { recursive: true })) { const p = path.join(home, id, f); if (fs.statSync(p).isFile()) files[`addons/${id}/${f.replaceAll('\\', '/')}`] = fs.readFileSync(p); } return files; };
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [preset, view, out, w, h, ...steps] = process.argv.slice(2);
  const tmp = tempDir('look');
  const srv = await startServer({ config: { outputDir: tmp, setsDir: tmp, preset: 'Any Show', presets: [], ytdlpPath: path.join(ROOT, 'test/fixtures/fake-yt-dlp.mjs'), streamlinkPath: path.join(ROOT, 'test/fixtures/fake-streamlink.mjs') }, files: addonFiles(['edc-las-vegas', 'tomorrowland', 'coachella', 'ultra-miami', 'luminosity']), desktop: () => null });
  const page = await openBrowser({ width: Number(w), height: Number(h) });
  try {
    await srv.api('POST', '/api/preset', { action: 'use', name: preset });
    await page.goto(`${srv.url}/#${view}`);
    await page.waitFor(`document.querySelector('#view-${view} li img')`, { what: 'the page' });
    for (const s of steps) { const i = s.indexOf('='); const [name, js] = i < 0 ? [s, ''] : [s.slice(0, i), s.slice(i + 1)]; if (js) await page.evaluate(js); await new Promise((r) => setTimeout(r, 2500)); await page.screenshot(path.join(out, `${name}.png`)); }
    console.log(page.errors);
  } finally { await page.close(); await srv.stop(); fs.rmSync(tmp, { recursive: true, force: true }); }
}
