import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import { pushLog, toolCommand } from './jobs.js';
import { quoteArg, stopProcess } from './platform.js';

/** Runs a single streamlink capture and reports its state. */
export class Capture extends EventEmitter {
  constructor() {
    super();
    this.reset();
  }

  reset() {
    this.state = { status: 'idle', file: null, path: null, startedAt: null, recordingSince: null, bytes: 0, command: null, log: this.state?.log || [], exitCode: null };
    this.proc = null;
  }

  get busy() {
    return this.proc !== null;
  }

  snapshot() {
    return { ...this.state, log: this.state.log.slice(-80) };
  }

  /** opts: { bin, url, retrySeconds, outPath, fileName, force, onEnd(state) } */
  start(opts) {
    if (this.busy) throw new Error('A capture is already running.');
    const args = ['--retry-streams', String(opts.retrySeconds), '--output', opts.outPath];
    if (opts.force) args.push('--force');
    args.push(opts.url, 'best');

    this.state = {
      status: 'waiting',
      file: opts.fileName,
      path: opts.outPath,
      startedAt: Date.now(),
      recordingSince: null,
      bytes: 0,
      command: [opts.bin, ...args].map((a) => quoteArg(a)).join(' '),
      log: [],
      exitCode: null,
    };
    pushLog(this.state.log, `> ${this.state.command}`);

    const proc = spawn(...toolCommand(opts.bin, args), { windowsHide: true });
    this.proc = proc;
    const onOutput = (chunk) => {
      const text = chunk.toString();
      pushLog(this.state.log, text);
      if (/Opening stream|Writing output to/i.test(text)) this.markRecording();
      this.emitState();
    };
    proc.stdout.on('data', onOutput);
    proc.stderr.on('data', onOutput);
    proc.on('error', (err) => {
      pushLog(this.state.log, `${err.message} (is streamlink installed and on PATH?)`);
      this.end(-1, opts.onEnd);
    });
    proc.on('close', (code) => this.end(code, opts.onEnd));

    // Watch the file grow so the UI can show size and know recording really started.
    this.poll = setInterval(() => {
      fs.stat(opts.outPath, (err, st) => {
        if (err || !this.proc) return;
        if (st.size > 0 && st.size !== this.state.bytes) {
          this.state.bytes = st.size;
          this.markRecording();
          this.emitState();
        }
      });
    }, 2000);
    this.emitState();
  }

  markRecording() {
    if (this.state.status === 'waiting') {
      this.state.status = 'recording';
      this.state.recordingSince = Date.now();
    }
  }

  stop() {
    if (!this.proc) return false;
    this.state.status = 'stopping';
    pushLog(this.state.log, 'Stopping capture...');
    this.emitState();
    stopProcess(this.proc);
    return true;
  }

  end(code, onEnd) {
    if (!this.proc) return;
    clearInterval(this.poll);
    this.proc = null;
    let bytes = 0;
    try { bytes = fs.statSync(this.state.path).size; } catch { /* nothing written */ }
    this.state.bytes = bytes;
    this.state.exitCode = code;
    this.state.status = 'idle';
    this.state.endedAt = Date.now();
    pushLog(this.state.log, bytes > 0 ? `Capture ended. Saved ${this.state.file}.` : 'Capture ended. Nothing was recorded.');
    this.emitState();
    onEnd?.(this.state);
  }

  emitState() {
    this.emit('state', this.snapshot());
  }
}
