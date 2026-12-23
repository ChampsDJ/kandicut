// Downloads a published release for this computer, starts both versions, and
// does a whole show in each: a test stream recorded with the streamlink inside,
// cut, exported and published to a throwaway website (test/helpers/walkthrough.js).
// Used by the "Check a release" workflow on real Mac, Linux and Windows machines.
// Usage: node scripts/try-release.mjs 2.0.0 [folder]   [app|browser]   (a folder: the downloads in there, like dist/, before they're published)
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { stopProcess } from '../server/platform.js';
import { attach, findChrome, openBrowser } from '../test/helpers/browser.js';
import { GIT_ENV, makeSite } from '../test/helpers/fake-site.js';
import { startChannel } from '../test/helpers/live-channel.js';
import { walkthrough } from '../test/helpers/walkthrough.js';
import { TARGETS, bareEnv, freePort, sumFor, tryDesktop, tryOut } from './package.mjs';

const version = String(process.argv[2] || '').replace(/^v/, '');
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('Usage: node scripts/try-release.mjs 2.0.0');
const [id] = Object.entries(TARGETS).find(([, t]) => t.os === process.platform && t.cpu === process.arch) || [];
if (!id) throw new Error(`There is no download for ${process.platform}-${process.arch}`);

const BASE = `https://github.com/ChampsDJ/kandicut/releases/download/v${version}`;
const TAR = process.platform === 'win32' ? path.join(process.env.SystemRoot, 'System32', 'tar.exe') : 'tar';
const ext = process.platform === 'win32' ? 'zip' : 'tar.gz';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kandi release ')); // with spaces, as folders often have

async function get(name) {
  if (process.argv[3]) return fs.readFileSync(path.join(process.argv[3], name));
  const res = await fetch(`${BASE}/${name}`);
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

/** What the download says is inside, to compare with what it really runs. */
function versions(root) {
  const text = fs.readFileSync(path.join(root, 'tools', 'THIRD-PARTY.txt'), 'utf8');
  return { ffVersion: /^ffmpeg (\S+)/m.exec(text)[1], slVersion: /^streamlink (\S+)/m.exec(text)[1], ytVersion: /^yt-dlp (\S+)/m.exec(text)?.[1] };
}

/** A whole show in the downloaded app (its window) or browser version (in Chrome). */
async function wholeShow({ command, args = [], cwd, tools, desktop }) {
  const work = fs.mkdtempSync(path.join(dir, 'show '));
  const exe = process.platform === 'win32' ? '.exe' : '';
  const [ffmpeg, ffprobe] = ['ffmpeg', 'ffprobe'].map((t) => path.join(tools, 'ffmpeg', t + exe));
  const [port, debug] = [await freePort(), await freePort()];
  const env = bareEnv(path.join(work, 'home'), { PORT: String(port), KANDI_HIDDEN: '1', KANDI_RECONNECT_SECONDS: '8', ...GIT_ENV, ...(desktop ? { KANDI_DEBUG_PORT: String(debug) } : {}) });
  // Publishing uses the git you have installed: the one program that isn't inside.
  // (On Windows that's the one in Git\cmd; the others only work inside Git Bash.)
  const gits = execFileSync(process.platform === 'win32' ? 'where' : 'which', ['git'], { encoding: 'utf8' }).split(/\r?\n/).filter(Boolean);
  const git = gits.find((g) => /\\cmd\\git\.exe$/i.test(g)) || gits[0];
  env.PATH += path.delimiter + path.dirname(git);
  const site = makeSite(work);
  const channel = await startChannel(ffmpeg, path.join(work, 'stream'));
  const proc = spawn(command, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  for (const s of [proc.stdout, proc.stderr]) s.on('data', (d) => { log += d; });
  const gone = new Promise((r) => proc.once('exit', r));
  let page;
  try {
    const url = `http://localhost:${port}`;
    for (let i = 0; !page; i++) {
      try {
        await fetch(`${url}/api/state`);
        page = desktop ? await attach(debug) : await openBrowser();
      } catch (err) {
        if (i > 120) throw err;
        await new Promise((r) => setTimeout(r, 250));
      }
    }
    if (!desktop) await page.goto(`${url}/`);
    await walkthrough({ page, url, channel, site, dir: work, ffmpeg, ffprobe, say: (m) => console.log(`    ${m}`) });
  } catch (err) {
    throw new Error(`${err.message}\n${log.slice(-3000)}`);
  } finally {
    await page?.close();
    stopProcess(proc);
    await gone;
    await channel.close();
  }
}

const sums = (await get('SHA256SUMS.txt')).toString();
let failed = false;
for (const kind of { app: [''], browser: ['browser-version-'] }[process.argv[4]] || ['browser-version-', '']) {
  const name = `kandicut-${version}-${kind}${id}.${ext}`;
  try {
    const data = await get(name);
    if (crypto.createHash('sha256').update(data).digest('hex') !== sumFor(sums, name)) throw new Error("the checksum doesn't match");
    const file = path.join(dir, name);
    fs.writeFileSync(file, data);
    execFileSync(TAR, ['-xf', file, '-C', dir]);
    if (kind) {
      const app = path.join(dir, 'kandicut-browser-version');
      await tryOut(app, versions(app));
      if (findChrome()) {
        await wholeShow({ command: path.join(app, 'tools', 'node', process.platform === 'win32' ? 'node.exe' : 'node'), args: ['server/index.js'], cwd: app, tools: path.join(app, 'tools') });
      } else console.log('    no Chrome here, so no whole show in the browser version');
    } else {
      const [program, root] = {
        win32: ['KandiCUT/KandiCUT.exe', 'KandiCUT/resources/app'],
        darwin: ['KandiCUT.app/Contents/MacOS/Electron', 'KandiCUT.app/Contents/Resources/app'],
        linux: ['kandicut-app/kandicut', 'kandicut-app/resources/app'],
      }[process.platform].map((p) => path.join(dir, p));
      if (process.platform === 'darwin') {
        // Marked as downloaded, then trusted with the command from the tutorial.
        const bundle = path.join(dir, 'KandiCUT.app');
        execFileSync('xattr', ['-w', 'com.apple.quarantine', '0081;00000000;Safari;', bundle]);
        execFileSync('xattr', ['-dr', 'com.apple.quarantine', bundle]);
      }
      await tryDesktop(program, versions(root));
      await wholeShow({ command: program, tools: path.join(root, 'tools'), desktop: true });
    }
    console.log(`✔ ${name} starts and works`);
  } catch (err) {
    failed = true;
    console.error(`✖ ${name}: ${err.message}`);
  }
}
fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
process.exit(failed ? 1 : 0);
