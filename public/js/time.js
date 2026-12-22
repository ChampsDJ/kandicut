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

/** Fill a filename template like "{slug}_mix_..._vol{ep}.mp4". */
export function fillTemplate(template, { name, episode }) {
  let slug = slugify(name) || 'set';
  // "Georgio's Mix" with a "{slug}_mix_..." template: don't write "_mix_mix".
  if (String(template).includes('{slug}_mix') && slug.endsWith('_mix')) slug = slug.slice(0, -4);
  return String(template)
    .replaceAll('{slug}', slug)
    .replaceAll('{name}', String(name ?? '').trim())
    .replaceAll('{ep}', String(episode ?? ''));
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

/** A DJ entry's artists: the typed list ("A, B, C") if there is one, else from the b2b name. */
export function djArtists(name, typed) {
  const list = String(typed ?? '').split(',').map((a) => a.trim()).filter(Boolean);
  return list.length ? list : b2bArtists(name);
}

/** Episode folder name: {ep} = Vol number, {ep3} = Vol number padded to 3 digits (051). */
export function episodeFolderName(template, episode) {
  const ep = String(episode ?? '').trim();
  const ep3 = /^\d+$/.test(ep) ? String(Number(ep)).padStart(3, '0') : ep;
  return String(template ?? '').replaceAll('{ep3}', ep3).replaceAll('{ep}', ep).trim();
}

/**
 * Does a folder name belong to this Vol under the template, whatever the zero
 * padding? "Discord_Music_Night_LIVE_Vol_051" and "..._Vol_51" both match Vol 51.
 */
export function matchesEpisodeFolder(name, template, episode) {
  const ep = String(episode ?? '').trim();
  if (!ep || !String(template ?? '').trim()) return false;
  const num = /^\d+$/.test(ep) ? `0*${Number(ep)}` : ep.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = String(template).trim().split(/(\{ep3\}|\{ep\})/);
  const re = parts.map((p) => (p === '{ep3}' || p === '{ep}' ? num : p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('');
  return new RegExp(`^${re}$`, 'i').test(String(name));
}
