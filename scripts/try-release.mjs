// Downloads a published release for this computer, starts it, and does a whole
// show in it: a test stream recorded with the streamlink inside, cut and exported
// (test/helpers/walkthrough.js). Then it updates itself from a pretend GitHub, with an
// add-on in its folder (test/helpers/try-update.js).
// Used by the "Check a release" workflow on real Mac, Linux and Windows machines.
// Usage: node scripts/try-release.mjs 3.2 [folder] [show|update]   (a folder: the downloads in there, like dist/, before they're published)
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { layoutOf } from '../server/layout.js';
import { UPDATES, install, newest } from '../server/updates.js';
import { stopProcess } from '../server/platform.js';
import { attach } from '../test/helpers/browser.js';
import { startChannel } from '../test/helpers/live-channel.js';
import { tryUpdate } from '../test/helpers/try-update.js';
import { walkthrough } from '../test/helpers/walkthrough.js';
import { TARGETS, bareEnv, freePort, sumFor, tryDesktop } from './package.mjs';

const version = String(process.argv[2] || '').replace(/^v/, '');
if (!/^\d+\.\d+(\.\d+)?$/.test(version)) throw new Error('Usage: node scripts/try-release.mjs 3.2');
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

/** A whole show in the downloaded app. */
async function wholeShow({ command, tools }) {
  const work = fs.mkdtempSync(path.join(dir, 'show '));
  const exe = process.platform === 'win32' ? '.exe' : '';
  const [ffmpeg, ffprobe] = ['ffmpeg', 'ffprobe'].map((t) => path.join(tools, 'ffmpeg', t + exe));
  const [port, debug] = [await freePort(), await freePort()];
  const env = bareEnv(path.join(work, 'home'), { PORT: String(port), KANDI_HIDDEN: '1', KANDI_DISK_FULL: '0.5', KANDI_RECONNECT_SECONDS: '20', KANDI_DEBUG_PORT: String(debug) });
  const channel = await startChannel(ffmpeg, path.join(work, 'stream'));
  const proc = spawn(command, [], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  for (const s of [proc.stdout, proc.stderr]) s.on('data', (d) => { log += d; });
  const gone = new Promise((r) => proc.once('exit', r));
  let page;
  try {
    const url = `http://localhost:${port}`;
    for (let i = 0; !page; i++) {
      try {
        await fetch(`${url}/api/state`);
        page = await attach(debug);
      } catch (err) {
        if (i > 120) throw err;
        await new Promise((r) => setTimeout(r, 250));
      }
    }
    // It has to use its own tools, also with settings from when others could be chosen (before 3.5).
    const put = await fetch(`${url}/api/config`, { method: 'PUT', headers: { 'Content-Type': 'application/json', Origin: url }, body: JSON.stringify({ ffmpegPath: 'gone', streamlinkPath: 'gone' }) }).then((r) => r.json());
    if (put.ffmpegPath !== 'ffmpeg' || put.streamlinkPath !== 'streamlink') throw new Error(`it would run other tools: ${put.ffmpegPath}, ${put.streamlinkPath}`);
    await walkthrough({ page, url, channel, dir: work, ffmpeg, ffprobe, say: (m) => console.log(`    ${m}`) });
  } catch (err) {
    throw new Error(`${err.message}\n${log.slice(-3000)}`);
  } finally {
    await page?.close();
    stopProcess(proc);
    await gone;
    await channel.close();
  }
}

const name = `kandicut-${version}-${id}.${ext}`;
const only = process.argv[4]; // just one of the two
let failed = false;
try {
  const data = await get(name);
  if (crypto.createHash('sha256').update(data).digest('hex') !== sumFor((await get('SHA256SUMS.txt')).toString(), name)) throw new Error("the checksum doesn't match");
  const file = path.join(dir, name);
  fs.writeFileSync(file, data);
  execFileSync(TAR, ['-xf', file, '-C', dir]);
  fs.rmSync(file);
  const [folder, program] = {
    win32: ['KandiCUT', 'KandiCUT.exe'],
    darwin: ['KandiCUT.app', 'Contents/MacOS/Electron'],
    linux: ['kandicut-app', 'kandicut'],
  }[process.platform].map((p, i) => (i ? p : path.join(dir, p)));
  const start = path.join(folder, program);
  const app = path.join(folder, ...layoutOf(process.platform, folder).app); // either layout
  if (process.platform === 'darwin') {
    // Marked as downloaded, then trusted with the command from the tutorial.
    execFileSync('xattr', ['-w', 'com.apple.quarantine', '0081;00000000;Safari;', folder]);
    execFileSync('xattr', ['-dr', 'com.apple.quarantine', folder]);
  }
  await tryDesktop(start, versions(app));
  if (only !== 'update') await wholeShow({ command: start, tools: path.join(app, 'tools') });
  // Get Fixes, with today's newest ones from their makers. GitHub sometimes answers its own machines with "too many questions".
  if (only !== 'update') {
    const home = path.join(dir, 'fixes');
    await Promise.all(Object.keys(UPDATES).map(async (tool) => {
      const found = await newest(tool).catch((err) => { if (!/\((403|429)\)/.test(err.message)) throw err; console.log(`    no ${tool} to try: ${err.message}`); });
      if (found) { await install(tool, found, { root: app, home }); console.log(`    got ${tool} ${found.version} from its makers, and it works`); }
    }));
    fs.rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  }
  // Releases before 3.4 can't update themselves.
  if (only !== 'show' && fs.existsSync(path.join(app, 'files.txt'))) await tryUpdate({ folder, dir, env: bareEnv(path.join(dir, 'home')), port: await freePort(), tar: TAR, say: (m) => console.log(`    ${m}`) });
  console.log(`✔ ${name} starts and works`);
} catch (err) {
  failed = true;
  console.error(`✖ ${name}: ${err.stack}`);
}
fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
process.exit(failed ? 1 : 0);
