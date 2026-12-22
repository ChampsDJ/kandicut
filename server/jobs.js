import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';

const LOG_LINES = 200;

/** Kill a process and everything it started (streamlink/ffmpeg launchers spawn children on Windows). */
export function killTree(pid) {
  if (!pid) return;
  if (process.platform === 'win32') {
    spawn('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true }).on('error', () => {});
  } else {
    try { process.kill(pid, 'SIGINT'); } catch { /* already gone */ }
  }
}

/**
 * [command, args] to run a tool. A tool path ending in .js/.mjs is a Node
 * script and runs with this Node (the tests use a fake streamlink like that).
 */
export function toolCommand(bin, args) {
  return /\.[cm]?js$/i.test(String(bin)) ? [process.execPath, [bin, ...args]] : [bin, args];
}

/** Quote an argument for display as a Windows command line. */
export function quoteArg(a) {
  return /[\s"&^|<>]/.test(a) ? `"${a.replaceAll('"', '\\"')}"` : a;
}

export function pushLog(log, text) {
  for (const line of String(text).split(/\r?\n|\r/)) {
    if (!line.trim()) continue;
    log.push(line);
  }
  if (log.length > LOG_LINES) log.splice(0, log.length - LOG_LINES);
}

/**
 * Runs ffmpeg-style jobs one at a time.
 * spec: { type, label, bin, args, duration, output, overwrite, onStdout(chunk, job), onClose(job, code) }
 */
export class JobManager extends EventEmitter {
  constructor() {
    super();
    this.jobs = [];
    this.seq = 0;
    this.running = null;
  }

  list() {
    return this.jobs.map(publicJob);
  }

  add(spec) {
    const job = {
      id: ++this.seq,
      type: spec.type,
      label: spec.label,
      file: spec.file || null,
      output: spec.output || null,
      target: spec.target || null, // final file name when output is a temporary one
      status: 'queued',
      progress: 0,
      command: [spec.bin, ...spec.args].map(quoteArg).join(' '),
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

  cancel(id) {
    const job = this.jobs.find((j) => j.id === Number(id));
    if (!job) return false;
    if (job.status === 'queued') {
      job.status = 'canceled';
      job.endedAt = Date.now();
      this.changed(job);
    } else if (job.status === 'running') {
      job._canceled = true;
      killTree(job._proc?.pid);
    }
    return true;
  }

  clearFinished() {
    this.jobs = this.jobs.filter((j) => ['queued', 'running'].includes(j.status));
    this.emit('jobs', this.list());
  }

  changed(job) {
    this.emit('job', publicJob(job));
  }

  pump() {
    if (this.running) return;
    const next = this.jobs.find((j) => j.status === 'queued');
    if (next) this.run(next);
  }

  run(job) {
    const spec = job._spec;
    this.running = job;
    job.status = 'running';
    job.startedAt = Date.now();
    this.changed(job);

    let proc;
    try {
      proc = spawn(spec.bin, spec.args, { windowsHide: true, cwd: spec.cwd });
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
      stdoutBuf = lines.pop();
      for (const line of lines) {
        const m = /^out_time_us=(\d+)/.exec(line.trim());
        if (m && spec.duration > 0) job.progress = Math.min(1, Number(m[1]) / 1e6 / spec.duration);
      }
      throttled();
    });
    proc.stderr.on('data', (chunk) => { pushLog(job.log, chunk.toString()); throttled(); });
    proc.on('error', (err) => this.finish(job, -1, `${err.message} (is "${spec.bin}" installed and on PATH?)`));
    proc.on('close', (code) => this.finish(job, code));
  }

  finish(job, code, errMessage) {
    if (job.endedAt) return; // error + close can both fire
    const spec = job._spec;
    job._proc = null;
    job.endedAt = Date.now();
    if (job._canceled) job.status = 'canceled';
    else if (code === 0) { job.status = 'done'; job.progress = 1; }
    else {
      job.status = 'failed';
      job.error = errMessage || job.log.slice(-3).join(' | ') || `exit code ${code}`;
    }
    // Don't leave half-written files behind (but never touch a file that existed before we started).
    if (job.status !== 'done' && spec.output && !spec.outputExisted) {
      fs.rm(spec.output, { force: true }, () => {});
    }
    try { spec.onClose?.(job, code); } catch (err) { pushLog(job.log, `post-step failed: ${err.message}`); }
    this.changed(job);
    if (this.running === job) this.running = null;
    this.pump();
  }
}

function publicJob(job) {
  const { _spec, _proc, _canceled, ...rest } = job;
  return { ...rest, log: job.log.slice(-60) };
}
