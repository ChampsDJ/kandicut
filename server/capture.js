import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { halfLine, pushLog, toolCommand } from './jobs.js';
import { quoteArg, stopProcess } from './platform.js';
import { isFmp4, wholeLength } from './fmp4.js';
import { makeWork, sizeOfWork } from './from-start.js';
import { pace, polite, wantsBreak } from './polite.js';
import { beganAt, fromStartArgs, liveArgs, liveLink, notLiveYet, withoutAddresses, ytdlpEnv } from './ytdlp.js';
import { formatTime, linkKey } from '../public/js/time.js';
import { troubleIn } from '../public/js/trouble.js';

/** The link and which of its streams: the best, or the best up to a size (any, if all are larger). */
export const pickStream = (quality, url) => (quality && quality !== 'best' ? ['--stream-sorting-excludes', `>${quality}p60`, url, 'best,best-unfiltered'] : [url, 'best']);

const LEAST = { streamlink: 5, 'yt-dlp': 30 }; // seconds between two looks, whatever was chosen
const SHARE = 20; // and for yt-dlp this for each stream that waits: seven of them together ask as often as two
const FAR = 600; // a stream that says it's more than an hour away
const REST = 300; // the site wants a break
const MISSES = 10; // failed checks in a row before waiting for a live stream ends
const TS_PACKET = 188; // a .ts file is a row of these
const KEPT = 12 * 3600000; // ms: YouTube doesn't have more than this of a running stream, so a longer one doesn't begin at its beginning

/**
 * Records one show with streamlink or yt-dlp and reports its state. When the stream
 * drops, it looks for it again every few seconds and records on into the same
 * file. Only when it stays away for a while does the capture end.
 */
export class Capture extends EventEmitter {
  constructor() {
    super();
    this.active = false;
    this.reset();
  }

  reset() {
    this.state = { status: 'idle', file: null, path: null, startedAt: null, recordingSince: null, bytes: 0, command: null, log: this.state?.log || [], exitCode: null, drops: [], reconnectUntil: null, trouble: null };
    this.proc = null;
  }

  get busy() {
    return this.active;
  }

  snapshot() {
    return { ...this.state, log: this.state.log.slice(-80) };
  }

  /**
   * opts: { id, stage, tool, quality, bin, ffmpegPath, url, retrySeconds, outPath, fileName, force, reconnectSeconds,
   *         startAt, stopAt: moments in ms, or null, onRecording(state): it started, or is back after a drop, onEnd(state),
   *         fromStart: from the beginning of the stream (yt-dlp only): what's recorded is in state.work, not in the file yet }
   */
  start(opts) {
    if (this.busy) throw new Error('A capture is already running.');
    const yt = opts.tool === 'yt-dlp';
    const fromStart = yt && opts.fromStart === true;
    const args = fromStart ? fromStartArgs(opts, opts.url) : yt ? liveArgs(opts, opts.url) : ['--retry-streams', String(Math.max(opts.retrySeconds, LEAST.streamlink * pace())), '--output', opts.outPath, ...(opts.force ? ['--force'] : []), ...pickStream(opts.quality, opts.url)];
    const later = opts.startAt > Date.now();
    const begin = () => {
      if (yt) fs.closeSync(fs.openSync(opts.outPath, fromStart && opts.force ? 'a' : opts.force ? 'w' : 'wx')); // it writes to a file we open
      if (fromStart) this.state.work = makeWork(path.dirname(opts.outPath), { fileName: opts.fileName, convert: opts.convert === true, force: opts.force === true });
      this.begin = null;
      this.state.status = 'waiting';
      if (yt) this.reconnect(); else this.run(args);
    };
    this.begin = begin;

    this.opts = opts;
    this.args = args;
    this.renew = false;
    this.far = this.blocked = false;
    this.pause = opts.retrySeconds; // seconds until the next look
    this.active = true;
    this.misses = null; // failed checks in a row, counted once the stream is known to be still to come
    this.state = {
      id: opts.id,
      stage: opts.stage || '',
      event: opts.event || '', // the one that several streams belong to
      convert: opts.convert === true,
      tool: opts.tool || 'streamlink',
      url: opts.url,
      retrySeconds: opts.retrySeconds,
      nextLook: Math.max(opts.retrySeconds, LEAST[yt ? 'yt-dlp' : 'streamlink'] * pace()), // how often it really looks
      fromStart,
      work: null, // where a recording from the beginning is until it's put together
      began: null, // when the stream itself began
      status: later ? 'scheduled' : 'waiting',
      startAt: later ? opts.startAt : null,
      stopAt: opts.stopAt || null,
      file: opts.fileName,
      path: opts.outPath,
      startedAt: Date.now(),
      recordingSince: null,
      bytes: 0,
      command: [opts.bin, ...args].map((a) => quoteArg(a)).join(' ') + (yt && !fromStart ? ` > ${quoteArg(opts.outPath)}` : ''),
      log: [],
      exitCode: null,
      drops: [], // { at, bytes, seconds: how long it was away }
      reconnectUntil: null,
      trouble: null, // { text, fix, at }: why it couldn't look whether the stream is live (trouble.js)
    };
    pushLog(this.state.log, `> ${this.state.command}`);
    if (!later) {
      try { begin(); } catch (err) { this.active = false; this.state.status = 'idle'; throw err; }
    }

    // Watch the file grow so the UI can show size and know recording really started.
    this.poll = setInterval(() => this.check(), 1000);
    this.emitState();
  }

  /** Start the recorder. With `append` (an open file), it writes the stream there. */
  run(args, append = null) {
    let proc;
    try {
      proc = spawn(...toolCommand(this.opts.bin, args), { windowsHide: true, stdio: ['ignore', append ?? 'pipe', 'pipe'], cwd: this.state.work || undefined, env: this.state.tool === 'yt-dlp' ? ytdlpEnv() : undefined });
    } catch (err) {
      pushLog(this.state.log, `Couldn't start ${this.state.tool}: ${err.message}`);
      return void setImmediate(() => this.finish(-1));
    }
    this.proc = proc;
    if (this.state.tool === 'yt-dlp') polite.count(this.opts.url);
    this.offline = this.far = this.blocked = false;
    let rest = ''; // half a line
    const onOutput = (chunk) => {
      const yt = this.state.tool === 'yt-dlp';
      const text = yt ? withoutAddresses(chunk) : chunk.toString();
      if (yt && notLiveYet(text)) { this.offline = true; this.far = /begin in \d+ (hour|day|week|month)/i.test(text); }
      if (yt && wantsBreak(text)) this.blocked = true;
      const began = this.state.fromStart && beganAt(text);
      if (began && began <= Date.now() && Date.now() - began < KEPT) this.state.began = began;
      pushLog(this.state.log, text);
      const lines = (rest + text).split('\n');
      rest = halfLine(lines.pop());
      if (this.offline) this.state.trouble = null;
      else this.hear(lines.join('\n'));
      if (/Opening stream|Writing output to/i.test(text)) this.markRecording();
      this.emitState();
    };
    proc.stdout?.on('data', onOutput);
    proc.stderr.on('data', onOutput);
    proc.on('error', (err) => {
      pushLog(this.state.log, `${err.message} (is ${this.state.tool} installed and on PATH?)`);
      this.ended(proc, -1);
    });
    proc.on('close', (code) => { if (!this.offline) this.hear(rest); this.ended(proc, code); });
  }

  /** An error while it waits. streamlink only says that and looks again, forever. */
  hear(text) {
    const trouble = this.state.status === 'waiting' && troubleIn(text);
    if (trouble) this.state.trouble = { ...trouble, at: Date.now() };
  }

  /** There's a newer tool. If this one waits with an error, look again with that. */
  tryAgain() {
    if (this.state.status !== 'waiting' || !this.state.trouble) return;
    pushLog(this.state.log, `Looking again with the newer ${this.state.tool}.`);
    this.state.trouble = null;
    this.emitState();
    if (this.proc) { this.renew = true; return void stopProcess(this.proc); }
    clearTimeout(this.retry);
    this.reconnect();
  }

  size() {
    if (this.state.work) return sizeOfWork(this.state.work);
    try { return fs.statSync(this.state.path).size; } catch { return 0; }
  }

  check() {
    if (!this.active) return;
    if (this.state.stopAt && Date.now() >= this.state.stopAt && this.state.status !== 'stopping') {
      pushLog(this.state.log, 'It\'s the stop time.');
      return void this.stop();
    }
    if (this.begin) {
      if (Date.now() < this.state.startAt) return;
      try { this.begin(); } catch (err) {
        pushLog(this.state.log, `Couldn't start: ${err.message}`);
        return this.finish(-1);
      }
      return this.emitState();
    }
    const { reconnectUntil } = this.state;
    if (reconnectUntil && Date.now() > reconnectUntil && this.state.status === 'reconnecting') {
      pushLog(this.state.log, `The stream didn't come back within ${formatWait(this.opts.reconnectSeconds)}.`);
      if (!this.proc) return this.finish(this.state.exitCode);
      this.givingUp = true;
      return stopProcess(this.proc);
    }
    // streamlink says nothing when a check works again, only when it doesn't.
    if (this.state.trouble && this.state.status === 'waiting' && Date.now() - this.state.trouble.at > (Math.max(this.opts.retrySeconds, this.pause || 0) * 2 + 45) * 1000) {
      this.state.trouble = null;
      this.emitState();
    }
    const bytes = this.size();
    if (bytes > 0 && bytes !== this.state.bytes) {
      this.state.bytes = bytes;
      this.markRecording();
      this.emitState();
    }
  }

  markRecording() {
    this.state.trouble = null;
    if (this.state.status === 'waiting') {
      this.state.status = 'recording';
      this.state.recordingSince = Date.now();
      this.opts.onRecording?.(this.state);
    } else if (this.state.status === 'reconnecting' && !this.givingUp) {
      const drop = this.state.drops.at(-1);
      drop.seconds = Math.round((Date.now() - drop.at) / 1000);
      this.state.status = 'recording';
      this.state.reconnectUntil = null;
      pushLog(this.state.log, `The stream is back after ${formatTime(drop.seconds)}. Recording on into ${this.state.file}.`);
      this.opts.onRecording?.(this.state);
    }
  }

  /** `byHand`: someone clicked Stop, so it isn't news to them. */
  stop(byHand = false) {
    if (!this.active) return false;
    this.state.stopped = byHand ? 'by hand' : 'on time';
    this.state.status = 'stopping';
    pushLog(this.state.log, 'Stopping capture...');
    this.emitState();
    if (this.proc) stopProcess(this.proc);
    else this.finish(this.state.exitCode); // between two checks for a dropped stream
    return true;
  }

  /** The recorder has quit: the stream dropped or ended, it was stopped, or something is wrong. */
  ended(proc, code) {
    if (this.proc !== proc) return; // error + close can both fire
    this.proc = null;
    this.state.exitCode = code;
    const bytes = this.size();
    if (bytes > this.state.bytes) this.markRecording(); // it came and went between two looks at the file
    const wasRecording = this.state.status === 'recording';
    this.state.bytes = bytes;
    if (this.renew) {
      this.renew = false;
      if (this.state.status === 'waiting') return void (this.state.tool === 'yt-dlp' ? this.reconnect() : this.run(this.args));
    }
    // yt-dlp doesn't wait for a live stream by itself.
    const notYet = this.offline || (code === 0 && this.state.tool === 'yt-dlp');
    if (this.blocked) polite.rest(this.opts.url);
    if (this.state.status === 'waiting' && !bytes && (notYet || this.blocked || (this.misses !== null && ++this.misses <= MISSES))) {
      if (notYet) this.misses = 0; // from here on a failed check or two, like a moment without internet, doesn't end the wait
      pushLog(this.state.log, `${notYet ? 'Not live yet' : this.blocked ? 'The site wants a break' : "That check didn't work"}. Checking again in ${formatWait(Math.round(this.pause = this.untilNext()))}.`);
      this.state.nextLook = this.pause;
      this.emitState();
      this.retry = setTimeout(() => this.reconnect(), this.pause * 1000);
      return;
    }
    if (this.state.status === 'stopping' || this.givingUp || !bytes || this.state.fromStart || !(this.opts.reconnectSeconds > 0)) return this.finish(code);
    if (wasRecording) {
      const now = Date.now();
      Object.assign(this.state, { status: 'reconnecting', reconnectUntil: now + this.opts.reconnectSeconds * 1000 });
      this.state.drops.push({ at: now, bytes, seconds: null });
      pushLog(this.state.log, `The stream stopped. Looking for it again for ${formatWait(this.opts.reconnectSeconds)}...`);
      this.emitState();
      return this.reconnect();
    }
    // Still away, and it gave up by itself: try again in a moment.
    this.retry = setTimeout(() => this.reconnect(), this.retryEvery() * 1000);
  }

  /** Seconds until the next look at a stream that isn't live yet. YouTube blocks who asks too often, and then nothing gets recorded. */
  untilNext() {
    const others = this.opts.waiting?.() || 1;
    return Math.max(this.opts.retrySeconds, pace() * (this.blocked ? REST : this.far ? FAR : Math.max(LEAST['yt-dlp'], SHARE * others)));
  }

  /** The same for one that dropped, which is most likely back in a moment. */
  retryEvery() {
    return Math.max(Math.min(5, this.opts.retrySeconds), this.state.tool === 'yt-dlp' ? pace() * (this.blocked ? 60 : 10) : 0);
  }

  /** Look for the stream (again), and add it to the end of the same file. */
  reconnect() {
    if (this.state.work) return this.run(this.args);
    let fd;
    try {
      // Whole packets (or boxes) only, so what's added lines up.
      fs.truncateSync(this.state.path, isFmp4(this.state.path) ? wholeLength(this.state.path) : this.size() - (this.size() % TS_PACKET));
      fd = fs.openSync(this.state.path, 'a');
    } catch (err) {
      pushLog(this.state.log, `Can't add to ${this.state.file}: ${err.message}`);
      return this.finish(-1);
    }
    this.state.bytes = this.size();
    try {
      this.run(this.state.tool === 'yt-dlp' ? liveArgs(this.opts, this.opts.url) : ['--retry-streams', String(this.retryEvery()), '--stdout', ...pickStream(this.opts.quality, this.opts.url)], fd);
    } finally {
      fs.closeSync(fd); // the recorder has its own
    }
  }

  finish(code) {
    if (!this.active) return;
    clearInterval(this.poll);
    clearTimeout(this.retry);
    this.active = false;
    this.givingUp = false;
    const never = Boolean(this.begin); // it was still waiting for its time: that name may be another recording's
    this.begin = null;
    const bytes = never ? 0 : this.size();
    if (!bytes && !never && this.state.tool === 'yt-dlp') { // the empty file we made
      if (!this.state.work || fs.statSync(this.state.path, { throwIfNoEntry: false })?.size === 0) fs.rmSync(this.state.path, { force: true });
      if (this.state.work) fs.rmSync(this.state.work, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
    Object.assign(this.state, { bytes, exitCode: code, status: 'idle', endedAt: Date.now(), reconnectUntil: null });
    // The last "drop" was simply the end of the show.
    if (this.state.drops.at(-1)?.seconds === null) this.state.endedAt = this.state.drops.pop().at;
    pushLog(this.state.log, bytes > 0 ? `Capture ended. ${this.state.work ? `Now ${this.state.file} is put together.` : `Saved ${this.state.file}.`}` : 'Capture ended. Nothing was recorded.');
    this.emitState();
    this.opts.onEnd?.(this.state);
  }

  emitState() {
    this.emit('state', this.snapshot());
  }
}

/** Every capture: the ones running, and those that ended since the last time nothing ran. */
export class Captures extends EventEmitter {
  constructor() {
    super();
    this.all = [];
    this.lastId = 0;
  }

  get active() { return this.all.filter((c) => c.busy); }
  get busy() { return this.active.length > 0; }
  list() { return this.all.map((c) => c.snapshot()); }

  /** The capture that is writing this file, if any. */
  writing(fileName) { return this.active.find((c) => c.state.file.toLowerCase() === fileName.toLowerCase()); }
  recording(url) { return this.active.find((c) => sameLink(c.state.url, url)); }

  start(opts) {
    // A new round starts with a clean list; during one, only this stream's last try makes way.
    this.all = this.busy ? this.all.filter((c) => c.busy || !sameLink(c.state.url, opts.url)) : [];
    const capture = new Capture();
    capture.on('state', (state) => this.emit('state', state));
    this.all.push(capture);
    try { capture.start({ ...opts, id: ++this.lastId, waiting: () => this.active.filter((c) => c.state.tool === 'yt-dlp' && c.state.status === 'waiting').length }); } catch (err) {
      this.all = this.all.filter((c) => c !== capture); // it never was one
      throw err;
    }
    this.emit('list', this.list());
    return capture.snapshot();
  }

  /** This tool was just replaced by a newer one. */
  tryAgain(tool) { for (const c of this.active) if (c.state.tool === tool) c.tryAgain(); }

  /** Stop one, or all of them. */
  stop(id) {
    return this.active.filter((c) => id === undefined || c.state.id === id).map((c) => c.stop(true)).some(Boolean);
  }
}

const sameLink = (a, b) => linkKey(liveLink(String(a).trim())) === linkKey(liveLink(String(b).trim()));

const formatWait = (s) => (s >= 60 ? `${Math.round(s / 60)} minute${s >= 90 ? 's' : ''}` : `${s} seconds`);
