// The tests' own server helper: two tests at the same time can be given the same free port.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import { startServer, tempDir } from './helpers/harness.js';

const config = { outputDir: tempDir('port') };
test.after(() => fs.rmSync(config.outputDir, { recursive: true, force: true }));

test('a port that was just taken: the test\'s server takes another one', async () => {
  const other = net.createServer((s) => s.end()).listen(0, '127.0.0.1');
  await new Promise((r) => other.once('listening', r));
  const first = await startServer({ config });
  const by = [['another program', other.address().port], ['another test\'s KandiCUT', Number(new URL(first.url).port)]];
  try {
    for (const [who, firstPort] of by) for (const desktop of [null, () => null]) {
      const srv = await startServer({ config, desktop, firstPort });
      try {
        assert.notEqual(Number(new URL(srv.url).port), firstPort, who);
        assert.equal((await srv.state()).config.outputDir, config.outputDir);
      } finally { await srv.stop(); }
    }
  } finally { await first.stop(); other.close(); }
});
