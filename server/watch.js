// The watch list: looks at each channel every minute (YouTube's: every five), and records the ones that go live.
import { execFile } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { toolCommand } from './jobs.js';
import { BREAK_SAYS, wantsBreak } from './polite.js';
import { lookUp, titleOf } from './ytdlp.js';
import { linkKey } from '../public/js/time.js';

const EVERY = 60; // seconds
const SLOW = 5; // yt-dlp asks YouTube for a whole page each time, and YouTube blocks who asks too much: only every fifth round
const MINUTE = 60000;

/** Is a channel live? { live, title }. Throws, in plain words, if nobody can say. */
export async function isLive(cfg, { url, tool }) {
  if (tool === 'yt-dlp') {
    const { kind, title } = await lookUp(cfg, url, { self: true });
    return { live: kind === 'live', title };
  }
  return new Promise((resolve, reject) => {
    execFile(...toolCommand(cfg.streamlinkPath, ['--json', url]), { windowsHide: true, timeout: 45000, maxBuffer: 8 << 20 }, (err, stdout) => {
      let said;
      try { said = JSON.parse(stdout); } catch { /* below */ }
      if (said?.streams && Object.keys(said.streams).length) return resolve({ live: true, title: titleOf(said.metadata?.title) });
      const error = typeof said?.error === 'string' ? said.error : '';
      if (/no playable streams/i.test(error)) return resolve({ live: false, title: '' });
      if (err?.code === 'ENOENT') return reject(new Error("streamlink isn't installed"));
      if (wantsBreak(error)) return reject(Object.assign(new Error(BREAK_SAYS), { rest: true }));
      const why = error.split('\n')[0].slice(0, 200);
      reject(new Error(/no plugin can handle/i.test(why) ? "streamlink can't record that site" : why || 'streamlink gave no answer'));
    });
  });
}

/**
 * opts: { get(): { on, list }, check(channel): { live, title }, recording(url), start(channel, title): starts a capture, every: seconds }
 * Emits `change` with the list for the page: [{ url, status, note, checkedAt }].
 */
export class Watch extends EventEmitter {
  constructor(opts) {
    super();
    this.opts = { ...opts, every: opts.every > 0 ? opts.every : EVERY }; // never 0 or nothing: that would be nonstop
    this.seen = new Map(); // link → { status, note, checkedAt, done, misses, notBefore, next }
    this.closed = false;
  }

  get active() { return this.opts.get().on; }

  of(url) {
    const key = linkKey(url);
    if (!this.seen.has(key)) this.seen.set(key, { status: 'new', note: '', checkedAt: null, done: false, misses: 0, notBefore: 0, next: 0 });
    return this.seen.get(key);
  }

  list() {
    const { on, list } = this.opts.get();
    return list.map(({ url }) => { const { status, note, checkedAt } = this.of(url); return { url, status: on ? status : 'off', note: on ? note : '', checkedAt }; });
  }

  say(entry, status, note = '') {
    Object.assign(entry, { status, note });
    this.emit('change', this.list());
  }

  /** The settings changed, or the app just started: look right away. */
  refresh() {
    clearTimeout(this.timer);
    this.emit('change', this.list());
    if (this.closed || !this.active) return;
    if (this.looking) this.again = true; else this.round();
  }

  async round() {
    this.looking = true;
    this.again = false;
    for (const channel of this.opts.get().list) {
      // Somebody may have changed the list, or turned it off, during the last check.
      if (this.closed || !this.active || this.again) break;
      await this.look(channel);
    }
    this.looking = false;
    if (this.closed || !this.active) return;
    if (this.again) return this.round();
    this.timer = setTimeout(() => this.round(), this.opts.every * 1000);
  }

  async look(channel) {
    const entry = this.of(channel.url);
    if (this.opts.recording(channel.url)) return this.say(entry, 'recording');
    if (Date.now() < entry.next) return; // it was asked a moment ago
    const round = this.opts.every * 1000;
    const pause = (rounds) => { entry.next = Date.now() + (rounds - 0.5) * round; };
    let found;
    try { found = await this.opts.check(channel); } catch (err) {
      entry.checkedAt = Date.now();
      pause(err.rest ? 10 : channel.tool === 'yt-dlp' ? SLOW : 0);
      return this.say(entry, 'problem', err.message);
    }
    entry.checkedAt = Date.now();
    pause(channel.tool === 'yt-dlp' ? SLOW : 0);
    if (!found.live) {
      Object.assign(entry, { done: false, misses: 0, notBefore: 0 });
      return this.say(entry, 'offline');
    }
    if (entry.done) return this.say(entry, 'done');
    if (Date.now() < entry.notBefore) return this.say(entry, 'problem', "It's live, but the last try recorded nothing. Trying again in a few minutes");
    const inList = this.opts.get().list.some((c) => linkKey(c.url) === linkKey(channel.url));
    if (this.closed || !this.active || !inList) return;
    if (this.opts.recording(channel.url)) return this.say(entry, 'recording');
    try {
      await this.opts.start(channel, found.title);
      this.say(entry, 'recording');
    } catch (err) { this.say(entry, 'problem', err.message); }
  }

  /** A capture has ended. One that you stopped isn't started again until the channel has been offline. */
  ended({ url, bytes, stopped }) {
    const entry = this.seen.get(linkKey(url));
    if (!entry) return;
    if (stopped) { entry.done = true; this.say(entry, 'done'); return; }
    if (!bytes) {
      entry.misses += 1;
      entry.notBefore = Date.now() + Math.min(30, 2 ** entry.misses) * MINUTE;
    } else entry.misses = 0;
    this.say(entry, 'offline');
  }

  close() {
    this.closed = true;
    clearTimeout(this.timer);
  }
}
