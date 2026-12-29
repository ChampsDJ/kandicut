// Time helpers shared by the server and the browser.

/** Parse "1:02:03.5", "62:03", "010203", "3723" (seconds) or a number into seconds. Returns NaN if invalid. */
export function parseTime(value) {
  if (typeof value === 'number') return value;
  let s = String(value ?? '').trim();
  if (!s) return NaN;
  // The boxes show 01:10:00, so 011000 is that without the colons. Nobody means 11,000 seconds.
  const digits = /^(\d{1,2})(\d\d)(\d\d)(\.\d+)?$/.exec(s);
  if (digits) {
    if (digits[2] > 59 || digits[3] > 59) return NaN;
    s = `${digits[1]}:${digits[2]}:${digits[3]}${digits[4] || ''}`;
  }
  const parts = s.split(':');
  if (parts.length > 3) return NaN;
  let total = 0;
  for (const p of parts) {
    if (!/^\d+(\.\d+)?$/.test(p)) return NaN;
    total = total * 60 + Number(p);
  }
  return total;
}

/** Format seconds as HH:MM:SS, or HH:MM:SS.mmm when withMs is true. */
export function formatTime(sec, withMs = false) {
  if (!Number.isFinite(sec) || sec < 0) sec = 0;
  let ms = Math.round(sec * 1000);
  if (!withMs) ms = Math.round(sec) * 1000;
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const rest = ms % 1000;
  const base = `${pad(h)}:${pad(m)}:${pad(s)}`;
  if (!withMs || rest === 0) return base;
  return `${base}.${String(rest).padStart(3, '0').replace(/0+$/, '')}`;
}

function pad(n) {
  return String(n).padStart(2, '0');
}

// Stylized letters DJs use that Unicode can't break down into plain ones.
const LOOKALIKES = { ø: 'o', æ: 'ae', œ: 'oe', ß: 'ss', ł: 'l', đ: 'd', þ: 'th', δ: 'a', λ: 'a', σ: 's', π: 'n' };

/**
 * "Velvet Comet" -> "velvet_comet", "Marlow's" -> "marlows",
 * "J.A.R." -> "jar", "PRØJECT: CHΔMPΔNDΔ" -> "project_champanda".
 */
export function slugify(name) {
  return String(name ?? '')
    .replace(/(?<=\b\p{L})\.(?=\p{L}\b|\s|$)/gu, '') // dotted initials: J.A.R. -> JAR
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[øæœßłđþδλσπ]/g, (c) => LOOKALIKES[c])
    .replace(/\)['’`´]s\b/g, ')') // "(Ronin)'s" -> "(Ronin)"
    .replace(/['’`´]/g, '') // apostrophes join the word: marlow's -> marlows
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/** Names Windows keeps for itself, with any ending. ¹²³ count as digits there. */
export const isReserved = (name) => /^(con|prn|aux|nul|conin\$|conout\$|(com|lpt)[\d¹²³]) *(\.|$)/i.test(name);

/** A name without the characters file systems don't allow. Keeps spaces, accents and emoji. */
export function fileSafe(name) {
  const safe = String(name ?? '').replace(/[<>:"/\\|?*\x00-\x1f]+/g, '_').replace(/\s+/g, ' ').trim().replace(/(?<![. ])[. ]+$/, ''); // looks at every run only once
  return isReserved(safe) ? `_${safe}` : safe;
}

/** The number of an event: "51" and "Vol 51" are 51, "Festival Day 2" is 2. Without one, its name. */
export function eventNumber(event) {
  return /(\d+)(?!.*\d)/.exec(String(event ?? ''))?.[1] ?? fileSafe(event);
}

/**
 * Fill in a file name like "{artist} - {event}.mp4". {artist_slug} and
 * {event_slug} are the names in small letters with underscores.
 */
export function fillTemplate(template, { artist, event }) {
  let slug = slugify(artist) || 'set';
  // "Marlow's Mix" with an "{artist_slug}_mix_..." template: don't write "_mix_mix".
  if (String(template).includes('{artist_slug}_mix') && slug.endsWith('_mix')) slug = slug.slice(0, -4);
  const values = { artist: fileSafe(artist) || 'Set', artist_slug: slug, event: fileSafe(event), event_slug: slugify(event), number: eventNumber(event) };
  return String(template).replace(/\{(\w+)\}/g, (all, key) => (Object.hasOwn(values, key) ? values[key] : all));
}

/**
 * The other way around: the event a recording is of, from its file name and the
 * Capture File Name. "Neon-51.mp4" with "Neon-{number}" is "51". Empty if
 * the name doesn't fit.
 */
export function eventFromFile(template, file) {
  const parts = String(template).split(/(\{(?:event|event_slug|number)\})/);
  if (parts.length < 2) return '';
  const quote = (p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = parts.map((p, i) => (i % 2 ? (p === '{number}' ? '(\\d+)' : '(.+)') : quote(p))).join('');
  return new RegExp(`^${re}$`, 'i').exec(String(file).replace(/\.[^.]+$/, ''))?.[1] ?? '';
}

export function formatBytes(n) {
  if (!Number.isFinite(n)) return '';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
  return `${n.toFixed(i >= 3 ? 2 : i === 0 ? 0 : 1)} ${units[i]}`;
}

/** A version as people read it: 3.2, and 3.2.1 once it has fixes. package.json needs all three numbers. */
export const shortVersion = (v) => String(v).replace(/^(\d+\.\d+)\.0$/, '$1');

/** Links that are the same channel have the same key: with or without www, a slash at the end, or capitals. */
export const linkKey = (url) => String(url ?? '').trim().replace(/^https?:\/\/(www\.|m\.)?/i, '').replace(/\/+$/, '').toLowerCase();

/**
 * The one tool for a site, or '' if you can choose: Twitch is recorded with streamlink, YouTube with yt-dlp.
 * A finished Twitch video isn't recorded but downloaded, and only yt-dlp does that.
 */
export function onlyTool(url) {
  const [, host, path] = /^(?:https?:\/\/)?(?:[\w-]+\.)*?(youtube\.com|youtu\.be|clips\.twitch\.tv|twitch\.tv)(?::\d+)?(?:\/([^?#]*))?(?:[?#]|$)/i.exec(String(url ?? '').trim()) || [];
  if (!host) return '';
  return /^twitch/i.test(host) && !/^(videos|[^/]+\/(v|video|clip))\//i.test(path || '') ? 'streamlink' : 'yt-dlp';
}

/** A link the way it has to be: people also type "twitch.tv/mossy". */
export const fullLink = (text) => { const s = String(text ?? '').trim(); return /^[\w-]+(\.[\w-]+)*\.[a-z]{2,}(:\d+)?\/\S/i.test(s) ? `https://${s}` : s; };

/** Whether something can be recorded from it. The front page of Twitch or YouTube is no channel. */
export function isLink(text) {
  try {
    const u = new URL(fullLink(text));
    return /^https?:$/.test(u.protocol) && !/\s/.test(fullLink(text)) && !(onlyTool(u.href) && u.pathname === '/');
  } catch { return false; }
}

/** What a tile or the watch list calls a link: "https://www.twitch.tv/mossy_live" → "mossy_live". A link of one video has no name in it: "Video". */
export function channelName(url) {
  try {
    const u = new URL(fullLink(url));
    const host = u.hostname.replace(/^(www|m)\./, '');
    const parts = u.pathname.split('/').filter(Boolean);
    if (host === 'clips.twitch.tv') return 'Clip';
    if (host === 'youtube.com' && parts[0] === 'playlist') return 'Playlist';
    if (host === 'youtu.be' || (host === 'youtube.com' && (/^(watch|shorts|embed)$/i.test(parts[0]) || (/^live$/i.test(parts[0]) && parts[1])))
      || (host === 'twitch.tv' && /^videos$/i.test(parts[0])) || (host === 'vimeo.com' && /^\d+$/.test(parts[0]))) return 'Video';
    return decodeURIComponent(parts.find((p) => !/^(live|channel|c|user)$/i.test(p)) || host).replace(/^@/, '');
  } catch { return ''; }
}
