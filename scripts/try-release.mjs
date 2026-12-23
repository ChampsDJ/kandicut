// Downloads a published release for this computer, and starts both versions to
// check them. Used by the "Check a release" workflow on real Mac, Linux and
// Windows machines.
// Usage: node scripts/try-release.mjs 2.0.0
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { TARGETS, sumFor, tryDesktop, tryOut } from './package.mjs';

const version = String(process.argv[2] || '').replace(/^v/, '');
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('Usage: node scripts/try-release.mjs 2.0.0');
const [id] = Object.entries(TARGETS).find(([, t]) => t.os === process.platform && t.cpu === process.arch) || [];
if (!id) throw new Error(`There is no download for ${process.platform}-${process.arch}`);

const BASE = `https://github.com/ChampsDJ/mnl-vods/releases/download/v${version}`;
const TAR = process.platform === 'win32' ? path.join(process.env.SystemRoot, 'System32', 'tar.exe') : 'tar';
const ext = process.platform === 'win32' ? 'zip' : 'tar.gz';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mnl release ')); // with spaces, as folders often have

async function get(name) {
  const res = await fetch(`${BASE}/${name}`);
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

/** What the download says is inside, to compare with what it really runs. */
function versions(root) {
  const text = fs.readFileSync(path.join(root, 'tools', 'THIRD-PARTY.txt'), 'utf8');
  return { ffVersion: /^ffmpeg (\S+)/m.exec(text)[1], slVersion: /^streamlink (\S+)/m.exec(text)[1] };
}

const sums = (await get('SHA256SUMS.txt')).toString();
let failed = false;
for (const kind of ['browser-version-', '']) {
  const name = `mnl-vods-${version}-${kind}${id}.${ext}`;
  try {
    const data = await get(name);
    if (crypto.createHash('sha256').update(data).digest('hex') !== sumFor(sums, name)) throw new Error("the checksum doesn't match");
    const file = path.join(dir, name);
    fs.writeFileSync(file, data);
    execFileSync(TAR, ['-xf', file, '-C', dir]);
    if (kind) {
      const app = path.join(dir, 'mnl-vods');
      await tryOut(app, versions(app));
    } else {
      const [program, root] = {
        win32: ['MNL VODs/MNL VODs.exe', 'MNL VODs/resources/app'],
        darwin: ['MNL VODs.app/Contents/MacOS/Electron', 'MNL VODs.app/Contents/Resources/app'],
        linux: ['mnl-vods-app/mnl-vods', 'mnl-vods-app/resources/app'],
      }[process.platform].map((p) => path.join(dir, p));
      if (process.platform === 'darwin') {
        // Marked as downloaded, then trusted with the command from the README.
        const bundle = path.join(dir, 'MNL VODs.app');
        execFileSync('xattr', ['-w', 'com.apple.quarantine', '0081;00000000;Safari;', bundle]);
        execFileSync('xattr', ['-dr', 'com.apple.quarantine', bundle]);
      }
      await tryDesktop(program, versions(root));
    }
    console.log(`✔ ${name} starts and works`);
  } catch (err) {
    failed = true;
    console.error(`✖ ${name}: ${err.message}`);
  }
}
fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
process.exit(failed ? 1 : 0);
