import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import { skipDamaged } from './media.js';
import { quoteArg, samePath, stopProcess } from './platform.js';

const LOG_LINES = 200;
const LINE = 2000; // characters: the log goes to the page every time something is added
const REST = 1e5; // characters to wait for the end of a line

/**
 * [command, args] to run a tool. A tool path ending in .js/.mjs is a Node
 * script and runs with this Node (the tests use a fake streamlink like that).
 */
export function toolCommand(bin, args) {
  return /\.[cm]?js$/i.test(String(bin)) ? [process.execPath, [bin, ...args]] : [bin, args];
}

/** ffmpeg puts "[in#0 @ 00000242084a9fc0]" in front of what it says. That's for the log, not for a message. */
const lastWords = (log, n) => log.slice(-n).map((l) => l.replace(/^(\[[^\]]*@[^\]]*\]\s*)+/, '')).join(' | ');

/** Half a line that's waiting for the rest. A program that never ends one can't fill the memory. */
export const halfLine = (text) => text.slice(-REST);

export function pushLog(log, text) {
  for (const line of String(text).split(/\r?\n|\r/)) {
    if (!line.trim()) continue;
    log.push(line.length > LINE ? `${line.slice(0, LINE)}…` : line);
  }
  if (log.length > LOG_LINES) log.splice(0, log.length - LOG_LINES);
}

/**
 * Runs ffmpeg-style jobs one at a time.
 * spec: { type, label, bin, args, duration, output, overwrite, onStdout(chunk, job), onClose(job, code),
 *         prepare(run, job): runs first, may resolve with other args; run(bin, args, { duration, from, to }) runs a program as a
 *         part of the job and resolves with what it said (`share`: how much of the progress bar that is),
 *         finalize(): runs after success, before the job counts as done; throwing fails the job,
 *         cleanup(): runs last, however it ended,
 *         beside: true starts it at once, next to the others (a download waits for the internet, not the computer),
 *         lane: a name: next to the others too, but one at a time among the ones with that name, with `gap` ms between two,
 *         later(job): what to do when it failed. The ms until it's tried once more, or 0 for "it failed",
 *         name, quality, total: for the Jobs list. What it makes in a word or two, like "1080p", and about how many bytes }
 */
export class JobManager extends EventEmitter {
  constructor() {
    super();
    this.jobs = [];
    this.seq = 0;
    this.running = null;
    this.closed = false;
    this.lanes = new Map(); // name → { from: nothing starts before this, timer }
  }

  /** The waiting or running job that will write `file`, if any. */
  writing(file) {
    return this.jobs.find((j) => ['queued', 'running'].includes(j.status) && j.target && samePath(j.target, file));
  }

  list() {
    return this.jobs.map(publicJob);
  }

  add(spec) {
    if (this.closed) throw new Error('The app is closing.');
    const job = {
      id: ++this.seq,
      type: spec.type,
      label: spec.label,
      file: spec.file || null,
      output: spec.output || null,
      target: spec.target || null, // final file name when output is a temporary one
      name: spec.name || '',
      quality: spec.quality || '',
      total: Math.round(spec.total) || 0, // bytes, about
      bytes: 0, // so far
      beside: Boolean(spec.beside || spec.lane),
      lane: spec.lane || '',
      gap: spec.lane ? spec.gap || 0 : 0,
      startsAt: null, // when the pause before it ends
      note: '', // why it waits longer than that
      status: 'queued',
      progress: 0,
      command: [spec.bin, ...spec.args].map((a) => quoteArg(a)).join(' '),
      log: [],
      error: null,
      createdAt: Date.now(),
      startedAt: null,
      endedAt: null,
      _spec: spec,
      _proc: null,
    };
    this.jobs.push(job);
    // Keep the list from growing forever.
    const finished = this.jobs.filter((j) => !['queued', 'running'].includes(j.status));
    if (finished.length > 50) this.jobs = this.jobs.filter((j) => j !== finished[0]);
    this.changed(job);
    this.pump();
    return publicJob(job);
  }

  get busy() {
    return this.jobs.some((j) => ['queued', 'running'].includes(j.status));
  }

  cancel(id) {
    const job = this.jobs.find((j) => j.id === Number(id));
    if (!job) return false;
    if (job.status === 'queued') {
      job.status = 'canceled';
      job.endedAt = Date.now();
      this.tidy(job);
      this.changed(job);
      if (job.lane) this.pumpLane(job.lane); // the next one says when it starts
    } else if (job.status === 'running') {
      job._canceled = true;
      stopProcess(job._proc);
    }
    return true;
  }

  /** Everything that waits or runs, waiting jobs first so none of them starts meanwhile. */
  cancelAll(which = () => true) {
    for (const status of ['queued', 'running']) {
      for (const j of this.jobs.filter((x) => x.status === status && which(x))) this.cancel(j.id);
    }
  }

  /** The app is closing: cancel everything, and take no new ones. */
  close() {
    this.closed = true;
    this.cancelAll();
    for (const l of this.lanes.values()) clearTimeout(l.timer);
  }

  clearFinished() {
    this.jobs = this.jobs.filter((j) => ['queued', 'running'].includes(j.status));
    this.emit('jobs', this.list());
  }

  changed(job) {
    this.emit('job', publicJob(job));
  }

  pump() {
    for (const j of this.jobs.filter((x) => x.status === 'queued' && x._spec.beside)) this.run(j);
    for (const name of new Set(this.jobs.filter((x) => x.status === 'queued' && x.lane).map((x) => x.lane))) this.pumpLane(name);
    if (this.running) return;
    const next = this.jobs.find((j) => j.status === 'queued' && !j.beside);
    if (next) this.run(next);
  }

  /** The next one of a lane, once the last one is done and the pause after it is over. */
  pumpLane(name) {
    const mine = this.jobs.filter((j) => j.lane === name);
    if (this.closed || mine.some((j) => j.status === 'running')) return;
    const lane = this.lanes.get(name) || { from: 0, timer: null };
    this.lanes.set(name, lane);
    const next = mine.find((j) => j.status === 'queued');
    if (!next) return;
    const wait = lane.from - Date.now();
    if (wait <= 0) return this.run(next);
    clearTimeout(lane.timer);
    lane.timer = setTimeout(() => this.pump(), Math.min(wait, 60000)); // a computer that slept is awake again within a minute
    if (next.startsAt !== lane.from) { next.startsAt = lane.from; this.changed(next); }
  }

  run(job) {
    const spec = job._spec;
    if (!job.beside) this.running = job;
    Object.assign(job, { status: 'running', startedAt: Date.now(), startsAt: null, note: '' });
    this.changed(job);
    if (!spec.prepare) return this.main(job);
    const share = spec.share ?? 0.3;
    // The main part only gets the rest of the bar.
    job._from = share;
    spec.prepare((bin, args, part) => this.part(job, bin, args, { ...part, share }), job).then((args) => {
      if (job._canceled) return this.finish(job, -1);
      if (args) {
        spec.args = args;
        job.command = [spec.bin, ...args].map((a) => quoteArg(a)).join(' ');
      }
      job.progress = share;
      this.main(job);
    }).catch((err) => this.finish(job, -1, err.message));
  }

  /** Run a program that finds something out for a job. Resolves with everything it said. */
  part(job, bin, args, { duration = 0, from = 0, to = 1, share }) {
    return new Promise((resolve, reject) => {
      if (job._canceled) return reject(new Error('Canceled'));
      const proc = spawn(...toolCommand(bin, args), { windowsHide: true });
      job._proc = proc;
      let out = '';
      let shown = 0;
      const read = (chunk) => {
        out = (out + chunk).slice(-200000);
        const at = Number(/.*^out_time_us=(\d+)/ms.exec(String(chunk))?.[1]) / 1e6;
        if (!(duration > 0) || !Number.isFinite(at)) return;
        job.progress = share * (from + (to - from) * Math.min(1, at / duration));
        if (Date.now() - shown > 400) { shown = Date.now(); this.changed(job); }
      };
      proc.stdout.on('data', read);
      proc.stderr.on('data', read);
      proc.on('error', (err) => reject(new Error(`${err.message} (is "${bin}" installed and on PATH?)`)));
      proc.on('close', (code) => {
        if (code === 0) return resolve(out);
        pushLog(job.log, out);
        reject(new Error(lastWords(job.log, 2) || `exit code ${code}`));
      });
    });
  }

  main(job) {
    const spec = job._spec;
    let proc;
    try {
      proc = spawn(...toolCommand(spec.bin, spec.args), { windowsHide: true, cwd: spec.cwd, env: spec.env });
    } catch (err) {
      return this.finish(job, -1, err.message);
    }
    job._proc = proc;
    let stdoutBuf = '';
    let lastEmit = 0;
    const throttled = () => {
      const now = Date.now();
      if (now - lastEmit > 400) { lastEmit = now; this.changed(job); }
    };

    proc.stdout.on('data', (chunk) => {
      if (spec.onStdout) { spec.onStdout(chunk, job); throttled(); return; }
      if (spec.logStdout) { pushLog(job.log, chunk.toString()); throttled(); return; }
      // ffmpeg -progress pipe:1 output: key=value lines.
      stdoutBuf += chunk.toString();
      const lines = stdoutBuf.split('\n');
      stdoutBuf = halfLine(lines.pop());
      for (const line of lines) {
        const m = /^out_time_us=(\d+)/.exec(line.trim());
        const size = /^total_size=(\d+)/.exec(line.trim());
        if (size) job.bytes = Number(size[1]);
        if (m && spec.duration > 0) job.progress = (job._from || 0) + (1 - (job._from || 0)) * Math.min(1, Number(m[1]) / 1e6 / spec.duration);
      }
      throttled();
    });
    proc.stderr.on('data', (chunk) => { pushLog(job.log, chunk.toString()); throttled(); });
    proc.on('error', (err) => this.finish(job, -1, `${err.message} (is "${spec.bin}" installed and on PATH?)`));
    proc.on('close', (code) => this.again(job, code) || this.later(job, code) || this.finish(job, code));
  }

  /** ffmpeg stopped at a damaged piece of a recording: once more without that. false if it was something else. */
  again(job, code) {
    const spec = job._spec;
    const args = code !== 0 && !job._canceled && !job._finishing && skipDamaged(spec.args, job.log);
    if (!args) return false;
    if (spec.output && !spec.outputExisted) fs.rmSync(spec.output, { force: true, maxRetries: 5, retryDelay: 100 });
    spec.args = args;
    job.command = [spec.bin, ...args].map((a) => quoteArg(a)).join(' ');
    job.progress = job._from || 0;
    pushLog(job.log, 'KandiCUT: a piece of this recording is damaged. Trying again without that piece.');
    this.main(job);
    return true;
  }

  /** The site wants a break: back in line with it, still as the first. The ones after it wait too. */
  later(job, code) {
    const wait = code !== 0 && job.lane && !job._canceled && !job._finishing && !this.closed ? job._spec.later?.(job) : 0;
    if (!(wait > 0)) return false;
    job._proc = null;
    Object.assign(job, { status: 'queued', progress: 0, bytes: 0, startedAt: null });
    this.pause(job.lane, wait);
    this.pump();
    return true;
  }

  /** Nothing of a lane starts for so long. */
  pause(name, ms) {
    this.lanes.set(name, { ...this.lanes.get(name), from: Date.now() + ms });
  }

  /** Its own last step, however it ended. */
  async tidy(job) {
    try { await job._spec.cleanup?.(); } catch (err) { pushLog(job.log, `Couldn't tidy up: ${err.message}`); }
  }

  async finish(job, code, errMessage) {
    if (job._finishing) return; // error + close can both fire
    job._finishing = true;
    const spec = job._spec;
    job._proc = null;
    let status = job._canceled ? 'canceled' : code === 0 ? 'done' : 'failed';
    let error = status === 'failed' ? errMessage || lastWords(job.log, 3) || `exit code ${code}` : null;
    if (status === 'done') {
      try { await spec.finalize?.(); } catch (err) { status = 'failed'; error = err.message; }
    }
    // Don't leave half-written files behind (but never touch a file that existed before we started).
    if (status !== 'done' && spec.output && !spec.outputExisted) {
      await fs.promises.rm(spec.output, { force: true, maxRetries: 5, retryDelay: 100 }).catch((err) => pushLog(job.log, `Couldn't remove ${spec.output}: ${err.message}`));
    }
    await this.tidy(job);
    Object.assign(job, { status, error, endedAt: Date.now() });
    if (status === 'done') {
      job.progress = 1;
      job.bytes = (job.target && fs.statSync(job.target, { throwIfNoEntry: false })?.size) || job.bytes;
    }
    if (job.gap) this.pause(job.lane, job.gap);
    try { spec.onClose?.(job, code); } catch (err) { pushLog(job.log, `post-step failed: ${err.message}`); }
    this.changed(job);
    if (this.running === job) this.running = null;
    this.pump();
  }
}

function publicJob(job) {
  const { _spec, _proc, _canceled, _finishing, _from, ...rest } = job;
  return { ...rest, log: job.log.slice(-60) };
}
