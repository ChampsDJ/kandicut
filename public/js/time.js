// Time helpers shared by the server and the browser.

/** Parse "1:02:03.5", "62:03", "3723" or a number into seconds. Returns NaN if invalid. */
export function parseTime(value) {
  if (typeof value === 'number') return value;
  const s = String(value ?? '').trim();
  if (!s) return NaN;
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
 * "Spectral Redshift" -> "spectral_redshift", "Georgio's" -> "georgios",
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
    .replace(/['’`´]/g, '') // apostrophes join the word: georgio's -> georgios
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/** A name without the characters file systems don't allow. Keeps spaces, accents and emoji. */
export function fileSafe(name) {
  const safe = String(name ?? '').replace(/[<>:"/\\|?*\x00-\x1f]+/g, '_').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '');
  return /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i.test(safe) ? `_${safe}` : safe; // names Windows keeps for itself
}

/**
 * Does a folder look like it's for this numbered event? "…_Vol_051" is for 51,
 * and for "MNL 51". Its name has to end in the number, so the folder that holds
 * all the Vols isn't mistaken for one of them.
 */
export function isFolderOf(dir, event) {
  const number = Number(eventNumber(event));
  const name = String(dir).replace(/[\\/]+$/, '').split(/[\\/]/).pop();
  return Number(/(\d+)\D*$/.exec(name)?.[1] ?? NaN) === number;
}

/** The number of an event: "51" and "MNL 51" are 51, "Festival Day 2" is 2. Without one, its name. */
export function eventNumber(event) {
  return /(\d+)(?!.*\d)/.exec(String(event ?? ''))?.[1] ?? fileSafe(event);
}

/**
 * Fill in a file name like "{artist} - {event}.mp4". {artist_slug} and
 * {event_slug} are the names in small letters with underscores.
 */
export function fillTemplate(template, { artist, event }) {
  let slug = slugify(artist) || 'set';
  // "Georgio's Mix" with an "{artist_slug}_mix_..." template: don't write "_mix_mix".
  if (String(template).includes('{artist_slug}_mix') && slug.endsWith('_mix')) slug = slug.slice(0, -4);
  const values = { artist: fileSafe(artist) || 'Set', artist_slug: slug, event: fileSafe(event), event_slug: slugify(event), number: eventNumber(event) };
  return String(template).replace(/\{(\w+)\}/g, (all, key) => (Object.hasOwn(values, key) ? values[key] : all));
}

/**
 * The other way around: the event a recording is of, from its file name and the
 * Capture File Name. "EDCMNL-51.mp4" with "EDCMNL-{number}" is "51". Empty if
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

/**
 * The artists in a b2b set name. Handles a group name in front:
 * "A b2b B", "Group (A b2b B)", "Group: A b2b B". One artist -> [name].
 */
export function b2bArtists(name) {
  let s = String(name ?? '').trim();
  if (!/\sb2b\s/i.test(s)) return s ? [s] : [];
  const paren = /\(([^()]*\sb2b\s[^()]*)\)/i.exec(s);
  if (paren) s = paren[1];
  else if (s.includes(':')) s = s.slice(s.lastIndexOf(':') + 1);
  s = s.replace(/\s*\([^()]*\)/g, ''); // "(Afters)" and the like
  return s.split(/\s+b2b\s+/i).map((a) => a.trim()).filter(Boolean);
}

/** A version as people read it: 3.2, and 3.2.1 once it has fixes. package.json needs all three numbers. */
export const shortVersion = (v) => String(v).replace(/^(\d+\.\d+)\.0$/, '$1');

/** A DJ entry's artists: the typed list ("A, B, C") if there is one, else from the b2b name. */
export function djArtists(name, typed) {
  const list = String(typed ?? '').split(',').map((a) => a.trim()).filter(Boolean);
  return list.length ? list : b2bArtists(name);
}

/** Links that are the same channel have the same key: with or without www, a slash at the end, or capitals. */
export const linkKey = (url) => String(url ?? '').trim().replace(/^https?:\/\/(www\.|m\.)?/i, '').replace(/\/+$/, '').toLowerCase();

/** "https://www.twitch.tv/crux_live" → "crux_live" */
export const channelName = (url) => { try { const u = new URL(url); return decodeURIComponent(u.pathname.split('/').filter((p) => p && !/^(live|channel|c|user)$/i.test(p))[0] || u.hostname).replace(/^@/, ''); } catch { return ''; } };
