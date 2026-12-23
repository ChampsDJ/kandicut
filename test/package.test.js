// The ready-to-run downloads: choosing versions, permissions, and the app
// using the programs that come with it. Nothing is downloaded here; building
// one for real (npm run package) starts the result and checks it.

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { APP_FILES, TARGETS, checksumNotes, isProgram, newestFfmpeg, programTarget, sumFor } from '../scripts/package.mjs';
import { writeTarGz } from '../scripts/tar.mjs';
import { bundledDirs, bundledTool, userDataDir } from '../server/platform.js';
import { ROOT, tempDir } from './helpers/harness.js';

const WIN = process.platform === 'win32';
const tmp = tempDir('package-test');
after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

test('picks the newest ffmpeg release by number, never the daily build or another kind', () => {
  const assets = ['master-latest-linux64-gpl.tar.xz', 'n9.1-latest-linux64-gpl-9.1.tar.xz', 'n10.0-latest-linux64-gpl-10.0.tar.xz', 'n10.1-latest-linux64-gpl-shared-10.1.tar.xz', 'n11.0-latest-linuxarm64-gpl-11.0.tar.xz'].map((n) => ({ name: `ffmpeg-${n}` }));
  assert.equal(newestFfmpeg(assets, 'linux64-gpl').version, '10.0');
  assert.equal(newestFfmpeg(assets, 'linux64-gpl-shared').version, '10.1');
  assert.throws(() => newestFfmpeg(assets, 'win64-gpl'), /No ffmpeg build/);
});

test('a missing or broken checksum stops the build', () => {
  const good = 'a'.repeat(64);
  assert.equal(sumFor(`${'b'.repeat(64)}  x.zip.asc\n${good}  x.zip\n`, 'x.zip'), good);
  assert.throws(() => sumFor(`${good}  y.zip`, 'x.zip'), /No checksum/);
  assert.throws(() => sumFor('<html>404</html>', 'x.zip'), /No checksum/);
});

test('the release notes list the checksum of every download, and of the .exe itself', () => {
  const text = checksumNotes([{ name: 'a.zip', sha256: '1'.repeat(64) }, { name: 'KandiCUT.exe', sha256: '2'.repeat(64) }]);
  assert.match(text, /^## Checksums \(SHA-256\)$/m);
  assert.ok(text.includes(`| \`a.zip\` | \`${'1'.repeat(64)}\` |`) && text.includes(`| \`KandiCUT.exe\` | \`${'2'.repeat(64)}\` |`));
});

test('recognises what system a program is for', () => {
  const own = Buffer.alloc(4096);
  const fd = fs.openSync(process.execPath, 'r');
  fs.readSync(fd, own);
  fs.closeSync(fd);
  assert.equal(programTarget(own), `${process.platform}-${process.arch}`);
  assert.equal(programTarget(Buffer.from('#!/bin/sh\necho not a program\n')), undefined);
});

test('the app\'s files go in; tests, settings and developer files don\'t', () => {
  for (const f of ['server/index.js', 'public/js/app.js', 'start.cmd', 'start.sh', 'README.md', 'LICENSE', 'package.json', 'scripts/install-shortcut.ps1', 'docs/images/capture.png', 'docs/how-it-works.md', 'tutorials/install.md']) assert.match(f, APP_FILES);
  for (const f of ['data/config.json', 'test/server.test.js', 'CLAUDE.md', 'scripts/package.mjs', '.gitignore', 'dist/x.zip']) assert.doesNotMatch(f, APP_FILES);
  assert.equal(Object.keys(TARGETS).length, 5);
});

test('programs keep their executable permission in the .tar.gz, and long paths survive', async () => {
  const long = `kandicut/${'folder-name/'.repeat(10)}file.py`;
  const src = path.join(tmp, 'content.txt');
  fs.writeFileSync(src, 'hello '.repeat(200));
  const out = path.join(tmp, 'x.tar.gz');
  const names = ['start.sh', 'tools/node/node', 'tools/streamlink/bin/streamlink', 'tools/yt-dlp/yt-dlp', 'tools/python/bin/python3.13', 'tools/node/LICENSE'];
  await writeTarGz(out, [...names.map((n) => ({ name: `kandicut/${n}`, file: src, mode: isProgram(n) ? 0o755 : 0o644 })), { name: long, file: src, mode: 0o644 }]);
  const tar = WIN ? path.join(process.env.SystemRoot, 'System32', 'tar.exe') : 'tar';
  const list = execFileSync(tar, ['-tvf', out], { encoding: 'utf8' }).trim().split(/\r?\n/);
  assert.deepEqual(list.map((l) => l.slice(0, 10)), ['-rwxr-xr-x', '-rwxr-xr-x', '-rwxr-xr-x', '-rwxr-xr-x', '-rwxr-xr-x', '-rw-r--r--', '-rw-r--r--']);
  assert.ok(list.at(-1).endsWith(long));
  const dir = path.join(tmp, 'out');
  fs.mkdirSync(dir);
  execFileSync(tar, ['-xf', out, '-C', dir]);
  assert.equal(fs.readFileSync(path.join(dir, long), 'utf8'), 'hello '.repeat(200));
  await assert.rejects(writeTarGz(out, [{ name: 'x'.repeat(300), file: src, mode: 0o644 }]), /too long/);
});

test('settings of a downloaded app live in the user\'s own folder', () => {
  assert.equal(userDataDir('win32', { APPDATA: 'C:\\Users\\dj\\AppData\\Roaming' }, 'C:\\Users\\dj'), 'C:\\Users\\dj\\AppData\\Roaming\\kandicut');
  assert.equal(userDataDir('win32', {}, 'C:\\Users\\dj'), 'C:\\Users\\dj\\AppData\\Roaming\\kandicut');
  assert.equal(userDataDir('darwin', {}, '/Users/dj'), '/Users/dj/Library/Application Support/kandicut');
  assert.equal(userDataDir('linux', {}, '/home/dj'), '/home/dj/.config/kandicut');
  assert.equal(userDataDir('linux', { XDG_CONFIG_HOME: '/cfg' }, '/home/dj'), '/cfg/kandicut');
});

test('programs that come with the app are used first; a copy from git has none', () => {
  assert.deepEqual(bundledDirs(ROOT), []);
  assert.equal(bundledTool('ffmpeg', ROOT), 'ffmpeg');
  const root = path.join(tmp, 'app');
  const file = path.join(root, 'tools', 'ffmpeg', WIN ? 'ffmpeg.exe' : 'ffmpeg');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.mkdirSync(path.join(root, 'tools', 'streamlink', 'bin'), { recursive: true });
  fs.mkdirSync(path.join(root, 'tools', 'yt-dlp'), { recursive: true });
  fs.writeFileSync(file, '', { mode: 0o755 });
  assert.deepEqual(bundledDirs(root), ['ffmpeg', path.join('streamlink', 'bin'), 'yt-dlp'].map((d) => path.join(root, 'tools', d)));
  assert.equal(bundledTool('ffmpeg', root), file, 'copied commands name it in full: it isn\'t on the terminal\'s PATH');
  assert.equal(bundledTool('/my/own/ffmpeg', root), '/my/own/ffmpeg');
});

test('start.cmd uses the Node.js that comes with the app', { skip: !WIN && 'Windows only' }, () => {
  const root = path.join(tmp, 'win app');
  fs.mkdirSync(path.join(root, 'tools', 'node'), { recursive: true });
  fs.mkdirSync(path.join(root, 'server'));
  fs.copyFileSync(path.join(ROOT, 'start.cmd'), path.join(root, 'start.cmd'));
  fs.copyFileSync(process.execPath, path.join(root, 'tools', 'node', 'node.exe'));
  fs.writeFileSync(path.join(root, 'server', 'index.js'), 'console.log(process.execPath)');
  const out = execFileSync('cmd.exe', ['/d', '/c', '.\\start.cmd'], { cwd: root, encoding: 'utf8' });
  assert.equal(fs.realpathSync.native(out.trim()).toLowerCase(), path.join(fs.realpathSync.native(root), 'tools', 'node', 'node.exe').toLowerCase());
});
