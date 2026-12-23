#!/usr/bin/env node
// ffmpeg, but slow: writes a partial file, reports progress for $SLOW_MS
// (default 1500), then runs the real ffmpeg ($REAL_FFMPEG). Gives the tests
// and screenshots time to look at, or cancel, a running job.

import fs from 'node:fs';
import { spawnSync } from 'node:child_process';

const args = process.argv.slice(2);
const total = Number(process.env.SLOW_MS || 1500);
const [from, to] = ['-ss', '-to'].map((o) => (args.includes(o) ? args[args.indexOf(o) + 1].split(':').reduce((t, p) => t * 60 + Number(p), 0) : 0));
if (args.at(-1) === '-version' || args.at(-1) === '-encoders') process.exit(spawnSync(process.env.REAL_FFMPEG, args, { stdio: 'inherit' }).status ?? 1);
if (!/^(-|pipe:.*)$/.test(args.at(-1))) fs.writeFileSync(args.at(-1), 'half-written');
for (let t = 0; t < total; t += 100) {
  process.stdout.write(`out_time_us=${Math.round((t / total) * Math.max(1, to - from) * 1e6)}\n`);
  await new Promise((r) => setTimeout(r, 100));
}
process.exit(spawnSync(process.env.REAL_FFMPEG, args, { stdio: ['ignore', 'inherit', 'inherit'] }).status ?? 1);
