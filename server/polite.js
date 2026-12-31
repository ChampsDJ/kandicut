// How often KandiCUT asks a site something. YouTube blocks a whole internet address for a while when it's asked too much, so every
// question goes through here: one at a time, with a pause in between, and none by itself while the site wants a break.

/** The site has had enough for now. It says so in several ways, and an hour later everything works again. */
export const wantsBreak = (text) => /try again later|rate.?limit|too many requests|\b429\b.{0,20}client error|HTTP Error 429|confirm (that )?you.{0,3}re not a (bot|robot)/i.test(text);
export const BREAK_SAYS = "The site wants a break from this internet connection. That's usually over within an hour, so try again later.";

/** Tests can't wait that long: KANDI_PACE=0 takes all of these waits away. Read each time, never 0 or nothing by accident. */
export const pace = () => { const p = Number(process.env.KANDI_PACE || 1); return process.env.KANDI_PACE === '0' ? 0 : p > 0 ? p : 1; };

const MINUTE = 60000;
/** How long the breaks are, in minutes: longer each time it still wants one. */
export const breakFor = (n) => [10, 20, 40, 60][Math.min(n, 4) - 1] || 10;
const siteOf = (url) => { try { const { hostname } = new URL(url); return /(^|\.)(youtube(-nocookie)?\.com|youtu\.be)$/.test(hostname) ? 'youtube' : hostname.replace(/^(www|m)\./, ''); } catch { return ''; } };

export class Polite {
  /** gap: ms between two questions, selfGap: before one nobody clicked for, hour: how many of those an hour, most: of all of them. */
  constructor({ gap = 1000, selfGap = 5000, hour = 150, most = 400, now = Date.now, scale = pace } = {}) {
    Object.assign(this, { gap, selfGap, hour, most, now, scale });
    this.sites = new Map();
    this.same = new Map(); // question → its answer on the way
  }

  site(url) {
    const name = siteOf(url);
    if (!this.sites.has(name)) this.sites.set(name, { line: [], busy: false, last: 0, asked: [], breaks: 0, until: 0, tried: 0 });
    return this.sites.get(name);
  }

  /** Questions that somebody else asks, like a waiting capture: they count too. */
  count(url) {
    const s = this.site(url);
    s.asked = [...s.asked.filter((t) => t > this.now() - 60 * MINUTE), this.now()];
  }

  /** The site just asked for a break, or gave a good answer again. */
  rest(url) {
    const s = this.site(url);
    if (this.now() < s.until) return; // the same one
    s.breaks += 1;
    s.until = this.now() + breakFor(s.breaks) * MINUTE * this.scale();
  }
  fine(url) { Object.assign(this.site(url), { breaks: 0, until: 0 }); }

  /** ms until the site may be asked by itself again. */
  resting(url) { return Math.max(0, this.site(url).until - this.now()); }

  /**
   * work(): asks, and gives a promise. `self`: nobody clicked for this one. It waits for the ones that somebody did click for, and isn't
   * asked at all during a break. The same question twice at once is asked once.
   */
  ask(url, key, work, { self = false } = {}) {
    if (this.same.has(key)) return this.same.get(key);
    const answer = new Promise((resolve, reject) => {
      const s = this.site(url);
      const one = { url, work, self, resolve, reject };
      const before = self ? s.line.length : s.line.findIndex((x) => x.self);
      s.line.splice(before < 0 ? s.line.length : before, 0, one);
      this.next(s);
    }).finally(() => this.same.delete(key));
    this.same.set(key, answer);
    return answer;
  }

  no(why = BREAK_SAYS) { return Object.assign(new Error(why), { rest: true }); }

  next(s) {
    if (s.busy || !s.line.length) return;
    const one = s.line[0];
    const scale = this.scale(), now = this.now();
    s.asked = s.asked.filter((t) => t > now - 60 * MINUTE);
    // Somebody who clicks may try during a break, but only once a minute: they may be on another connection by now.
    if (scale && now < s.until && (one.self || now - s.tried < MINUTE)) { s.line.shift(); one.reject(this.no()); return this.next(s); }
    if (scale && s.asked.length >= (one.self ? this.hour : this.most)) { s.line.shift(); one.reject(this.no('KandiCUT asked that site a lot in the last hour. It waits a while, so the site doesn\'t block you.')); return this.next(s); }
    const wait = s.last + (one.self ? this.selfGap : this.gap) * scale - now;
    if (wait > 0) {
      clearTimeout(s.timer);
      s.timer = setTimeout(() => this.next(s), wait);
      s.timer.unref?.();
      return;
    }
    s.line.shift();
    s.busy = true;
    if (now < s.until) s.tried = now;
    this.count(one.url);
    Promise.resolve().then(one.work).then((x) => { this.fine(one.url); one.resolve(x); }, (err) => { if (err?.rest) this.rest(one.url); one.reject(err); })
      .finally(() => { s.busy = false; s.last = this.now(); this.next(s); });
  }
}

export const polite = new Polite();
