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

/** "Spectral Redshift" -> "spectral_redshift" */
export function slugify(name) {
  return String(name ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/** Fill a filename template like "{slug}_mix_..._vol{ep}.mp4". */
export function fillTemplate(template, { name, episode }) {
  return String(template)
    .replaceAll('{slug}', slugify(name) || 'set')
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
