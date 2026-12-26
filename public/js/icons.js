// KandiCUT's own icons: thin ones for buttons, and the rail's, which are a string with beads on it.
// In HTML, <i data-icon="plus"></i> becomes one, and so does icon('plus') in a script.
import { $$ } from './ui.js';

const dots = (list) => `<g fill="currentColor" stroke="none">${list.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.8"/>`).join('')}</g>`;
const LINES = {
  play: '<path d="M8.2 5.9v12.2L18.6 12z" fill="currentColor" stroke-width="2.6"/>',
  pause: '<path d="M8.6 6.5v11M15.4 6.5v11" stroke-width="4.2"/>',
  cut: '<circle cx="6" cy="6" r="2.6"/><circle cx="6" cy="18" r="2.6"/><path d="M8 8l12 10M8 16L20 6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  folder: '<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>',
  more: dots([[5, 12], [12, 12], [19, 12]]),
  undo: '<path d="M9 7L4 12l5 5M4 12h10a5 5 0 010 10"/>',
  redo: '<path d="M15 7l5 5-5 5M20 12H10a5 5 0 000 10"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  pin: '<path d="M12 10v11"/><rect x="7.5" y="3" width="9" height="8" rx="2.6" fill="currentColor" stroke="none"/>',
  keys: '<rect x="2.5" y="6" width="19" height="12" rx="2.5"/><path d="M6.5 10h.01M10 10h.01M14 10h.01M17.5 10h.01M8 14h8"/>',
};
export const icon = (name, size = 18) => `<svg class="i" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${LINES[name]}</svg>`;

// ---- the rail: 32 by 32. Their beads take --k, and what's cut out of them --in, from the CSS ----
let made = 0;
const GEAR = (() => {
  const at = [];
  for (let k = 0; k < 8; k++) for (const [r, a] of [[9.7, -0.31], [13.3, -0.17], [13.3, 0.17], [9.7, 0.31]]) { const w = (k * Math.PI) / 4 + a; at.push(`${(16 + r * Math.sin(w)).toFixed(2)} ${(16 - r * Math.cos(w)).toFixed(2)}`); }
  return `M${at.join('L')}Z`;
})();

export function railIcon(name) {
  const g = `rail${++made}`;
  const bead = (x, y, w, h = w) => `<rect x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="${Math.min(w, h) * 0.32}" fill="url(#${g})" stroke="none"/><rect x="${x - w * 0.27}" y="${y - h / 2 + h * 0.12}" width="${w * 0.54}" height="${h * 0.15}" rx="${h * 0.075}" fill="#fff" opacity=".6" stroke="none"/>`;
  const draw = {
    source: () => `<path d="M9.4 9.6a9.2 9.2 0 000 12.8M22.6 9.6a9.2 9.2 0 010 12.8M5.6 6a14 14 0 000 20M26.4 6a14 14 0 010 20"/>${bead(16, 16, 10)}`,
    files: () => `<path d="M4 10V9a3 3 0 013-3h5.4l3 3.4H25a3 3 0 013 3V23a3 3 0 01-3 3H7a3 3 0 01-3-3z"/>${bead(16, 17.7, 12, 10.6)}<path d="M14.5 15.3v4.8l4.1-2.4z" fill="var(--in)" stroke="var(--in)" stroke-width="1.1"/>`,
    cut: () => `<path d="M9.2 2.3C8.5 6.3 11 11.8 14.7 16.2L18.9 19.4L17.6 13.4Z" fill="currentColor" stroke="none"/><path d="M19.3 18.7C22.7 17.2 27.6 19.9 28.5 24.2C29.2 27.8 26.6 30.3 23.5 29.4C19.9 28.3 17.7 23 19.3 18.7Z" stroke="url(#${g})" stroke-width="3"/><path d="M22.8 2.3C23.5 6.3 21 11.8 17.3 16.2L13.1 19.4L14.4 13.4Z" fill="currentColor" stroke="var(--in)" stroke-width="1.8" style="paint-order:stroke"/><path d="M12.9 18.8C9.8 17.5 5.3 20 4.4 23.9C3.7 27.2 6 29.4 8.8 28.6C12.2 27.6 14.3 22.7 12.9 18.8Z" stroke="url(#${g})" stroke-width="3"/><circle cx="16" cy="14.3" r="1.25" fill="var(--in)" stroke="none"/>`,
    page: () => `<rect x="5.5" y="3.5" width="21" height="25" rx="4.5"/>${bead(16, 11.6, 12, 8)}<path d="M11 20h10M11 24h5.5"/>`,
    settings: () => `<path d="${GEAR}"/>${bead(16, 16, 9.4)}`,
  };
  return `<svg class="i" width="36" height="36" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><defs><linearGradient id="${g}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:color-mix(in srgb,var(--k) 58%,#fff)"/><stop offset=".45" style="stop-color:var(--k)"/><stop offset="1" style="stop-color:color-mix(in srgb,var(--k) 70%,#000)"/></linearGradient></defs>${(draw[name] || draw.page)()}</svg>`;
}

for (const el of $$('[data-icon]')) el.outerHTML = icon(el.dataset.icon, el.dataset.size);
for (const el of $$('[data-rail]')) el.outerHTML = railIcon(el.dataset.rail);
