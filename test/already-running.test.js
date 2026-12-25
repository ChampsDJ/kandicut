// Starting the app while something already uses its port.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { ROOT, startServer, tempDir } from './helpers/harness.js';

const tmp = tempDir('running');
after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

/** Start a second server on a port that's taken, and see what it says. */
const startOn = (port) => new Promise((resolve) => {
  let out = '';
  const proc = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], { env: { ...process.env, PORT: String(port), KANDI_DATA_DIR: path.join(tmp, 'second') }, timeout: 20000 });
  for (const s of [proc.stdout, proc.stderr]) s.on('data', (c) => { out += c; });
  proc.on('close', (code) => resolve({ code, out }));
});

test('a second KandiCUT uses the one that runs', async () => {
  const srv = await startServer({ config: {} });
  try {
    const { code, out } = await startOn(new URL(srv.url).port);
    assert.match(out, /already running/);
    assert.equal(code, 0);
  } finally { await srv.stop(); }
});

test('a version from before 3.0 on the port is not mistaken for KandiCUT', async () => {
  const old = http.createServer((_, res) => res.end(JSON.stringify({ config: { streamlinkPath: 'streamlink' } })));
  await new Promise((r) => old.listen(0, '127.0.0.1', r));
  try {
    const { code, out } = await startOn(old.address().port);
    assert.match(out, /Another program is using port \d+.*before 3\.0/);
    assert.equal(code, 1);
  } finally { old.closeAllConnections(); old.close(); }
});
