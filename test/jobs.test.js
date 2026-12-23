// The job queue on its own: finishing, canceling and closing.

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { JobManager } from '../server/jobs.js';
import { tempDir, sleep } from './helpers/harness.js';

const tmp = tempDir('jobs-test');
after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

const node = (code, extra = {}) => ({ type: 'x', label: 'x', bin: process.execPath, args: ['-e', code], ...extra });
const idle = async (jobs) => { for (let i = 0; jobs.running && i < 200; i++) await sleep(25); assert.equal(jobs.running, null); };

test('a job is done only after its last step, and the next one waits for that', async () => {
  const jobs = new JobManager();
  const seen = [];
  jobs.on('job', (j) => seen.push(`${j.label} ${j.status}`));
  jobs.add(node('', { label: 'a', finalize: async () => { await sleep(150); seen.push('a finalized'); } }));
  jobs.add(node('', { label: 'b' }));
  await idle(jobs);
  assert.deepEqual(seen.filter((s) => !/queued/.test(s)), ['a running', 'a finalized', 'a done', 'b running', 'b done']);
});

test('a last step that fails fails the job and removes its file', async () => {
  const jobs = new JobManager();
  const output = path.join(tmp, 'x.tmp');
  fs.writeFileSync(output, 'x');
  const { id } = jobs.add(node('', { output, finalize: async () => { throw new Error('no room'); } }));
  await idle(jobs);
  const job = jobs.list().find((j) => j.id === id);
  assert.deepEqual([job.status, job.error, fs.existsSync(output)], ['failed', 'no room', false]);
});

test('why a job failed is said without ffmpeg\'s own codes, and the log keeps them', async () => {
  const jobs = new JobManager();
  const says = node("console.error('[in#0 @ 00000242084a9fc0] [mov @ 0x1] Invalid data'); process.exit(1)");
  jobs.add(says);
  jobs.add(node('', { prepare: (run) => run(says.bin, says.args) }));
  await idle(jobs);
  assert.deepEqual(jobs.list().map((j) => [j.status, j.error]), [['failed', 'Invalid data'], ['failed', 'Invalid data']]);
  assert.match(jobs.list()[0].log[0], /^\[in#0/);
});

test('closing cancels everything, cleans up before it reports idle, and takes no new jobs', async () => {
  const jobs = new JobManager();
  const output = path.join(tmp, 'partial.tmp');
  jobs.add(node(`require('fs').writeFileSync(${JSON.stringify(output)}, 'x'); setInterval(() => {}, 1000)`, { output }));
  const second = path.join(tmp, 'second-ran');
  jobs.add(node(`require('fs').writeFileSync(${JSON.stringify(second)}, 'x')`));
  for (let i = 0; !fs.existsSync(output) && i < 200; i++) await sleep(25);
  jobs.close();
  assert.throws(() => jobs.add(node('')), /closing/);
  await idle(jobs);
  assert.ok(!fs.existsSync(output), 'the partial file is gone by the time nothing is running');
  assert.deepEqual(jobs.list().map((j) => j.status), ['canceled', 'canceled']);
  assert.ok(!fs.existsSync(second), 'the waiting job never started');
});

test('tidying up always happens, also for a job that never started, and a problem there blocks nothing', async () => {
  const jobs = new JobManager();
  const tidied = [];
  jobs.add(node('setTimeout(() => {}, 300)', { cleanup: () => { throw new Error('no'); } })); // not a promise that fails: an error right away
  const waiting = jobs.add(node('', { cleanup: () => tidied.push('waiting') }));
  jobs.cancel(waiting.id);
  jobs.add(node('', { cleanup: () => tidied.push('last') }));
  await idle(jobs);
  assert.deepEqual(tidied, ['waiting', 'last']);
  assert.deepEqual(jobs.list().map((j) => j.status), ['done', 'canceled', 'done']);
  assert.match(jobs.list()[0].log.join(), /Couldn't tidy up: no/);
});

test('a job can find something out first: it gets other options, fails, or is canceled there', async () => {
  const jobs = new JobManager();
  const file = path.join(tmp, 'prepared');
  jobs.add(node('process.exit(3)', { prepare: async (run) => ['-e', `require('fs').writeFileSync(${JSON.stringify(file)}, ${JSON.stringify((await run(process.execPath, ['-e', 'console.log(42)'])).trim())})`] }));
  jobs.add(node('', { prepare: (run) => run(process.execPath, ['-e', 'console.error("no sound"); process.exit(1)']) }));
  const tidied = [];
  const slow = jobs.add(node('', { prepare: (run) => run(process.execPath, ['-e', 'setInterval(() => {}, 1000)']), cleanup: () => tidied.push('slow') }));
  for (let i = 0; jobs.list().find((j) => j.id === slow.id).status !== 'running' && i < 400; i++) await sleep(25);
  await sleep(200);
  jobs.cancel(slow.id);
  await idle(jobs);
  assert.equal(fs.readFileSync(file, 'utf8'), '42');
  assert.deepEqual(jobs.list().map((j) => j.status), ['done', 'failed', 'canceled']);
  assert.match(jobs.list()[1].error, /no sound/);
  assert.deepEqual(tidied, ['slow']);
});
