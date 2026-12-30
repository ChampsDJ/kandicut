// Every year's kineticFIELD in Las Vegas: its name, symbol, colors, and what's in the sky. 2011 to 2013 had no official name, so those are ours.
import { ICON, dice } from './owl.js';

/** A symbol many times, scattered over the sky. */
function many(icon, colors, { n = 34, seed = 8, from = 0.18, to = 0.5, size = [0.5, 1.5], turn = 25 } = {}) {
  const r = dice(seed);
  return Array.from({ length: n }, (_, i) => `<g transform="translate(${Math.round(r(-560, 1980))} ${Math.round(r(14, 330))}) scale(${r(...size).toFixed(2)}) rotate(${Math.round(r(-turn, turn))})" fill="${colors[i % colors.length]}" stroke="${colors[i % colors.length]}" stroke-width="0" opacity="${r(from, to).toFixed(2)}">${ICON[icon]}</g>`).join('');
}
const lasers = `<g stroke-linecap="round">${[-900, -620, -420, -240, -80, 80, 240, 420, 620, 900].map((x) => `<path d="M708 372L${708 + x * 1.5} -20" stroke="#39ff7a" stroke-width="9" opacity=".12"/><path d="M708 372L${708 + x * 1.5} -20" stroke="#8dffb0" stroke-width="2" opacity=".55"/>`).join('')}</g>${(() => { const r = dice(12); return Array.from({ length: 16 }, () => `<rect x="${Math.round(r(-300, 1700))}" y="${Math.round(r(10, 280))}" width="${Math.round(r(26, 60))}" height="13" rx="3" fill="#7af7ff" opacity="${r(0.12, 0.4).toFixed(2)}"/>`).join(''); })()}`;
const squares = Array.from({ length: 8 }, (_, i) => { const s = 70 + i * 62; return `<rect x="${708 - s * 1.5}" y="${200 - s * 0.8}" width="${s * 3}" height="${s * 1.6}" rx="6" fill="none" stroke="${['#5d7bff', '#b45cff'][i % 2]}" stroke-width="3" opacity="${(0.62 - i * 0.06).toFixed(2)}"/>`; }).join('');
const daisies = [[455, 330, 1.1, '#4c5bff'], [560, 95, 0.8, '#7a4bff'], [655, 60, 1, '#4c5bff'], [765, 62, 0.9, '#8a4bff'], [860, 98, 0.8, '#4c7bff'], [965, 330, 1.1, '#7a4bff'], [330, 300, 0.8, '#3f6bff'], [1090, 300, 0.8, '#4c5bff']]
  .map(([x, y, s, c], i) => `<g transform="translate(${x} ${y}) scale(${s}) rotate(${i * 13})">${Array.from({ length: 8 }, (_, a) => `<ellipse cy="-19" rx="9" ry="17" transform="rotate(${a * 45})" fill="${c}"/>`).join('')}<circle r="9" fill="#ff8a3d"/></g>`).join('');
const grid = `<g stroke="#ff4fd0" stroke-opacity=".32" stroke-width="1.5">${Array.from({ length: 34 }, (_, i) => `<path d="M708 215L${-1800 + i * 150} 380"/>`).join('')}${[0.25, 0.4, 0.55, 0.7, 0.85].map((q) => `<path d="M-900 ${Math.round(215 + 165 * q * q)}H2300"/>`).join('')}</g>`;
const screens = [[470, 300, 1], [560, 60, 0.72], [860, 58, 0.72], [950, 300, 1]].map(([x, y, s], n) => { const r = dice(n + 3); return `<g transform="translate(${x} ${y}) scale(${s})"><rect x="-38" y="-25" width="76" height="50" rx="6" fill="#120a28" stroke="#5ff0ff" stroke-width="2.5"/><g fill="#ff5cc8">${Array.from({ length: 6 }, (_, k) => { const h = Math.round(r(8, 30)); return `<rect x="${-27 + k * 9}" y="${14 - h}" width="6" height="${h}"/>`; }).join('')}</g><circle cx="29" cy="-17" r="3.5" fill="#ff3b5c"/></g>`; }).join('');
const rings = Array.from({ length: 9 }, (_, i) => `<circle cx="708" cy="250" r="${150 + i * 74}" fill="none" stroke="${['#49e6ff', '#7f8bff', '#ff7ad9'][i % 3]}" stroke-width="${3 - i * 0.2}" opacity="${(0.55 - i * 0.045).toFixed(2)}"/>`).join('');
const rays = Array.from({ length: 28 }, (_, i) => `<path d="M708 330L${708 + 1700 * Math.cos(Math.PI + i * Math.PI / 27 - 0.02)} ${330 + 1700 * Math.sin(Math.PI + i * Math.PI / 27 - 0.02)}L${708 + 1700 * Math.cos(Math.PI + i * Math.PI / 27 + 0.03)} ${330 + 1700 * Math.sin(Math.PI + i * Math.PI / 27 + 0.03)}z" fill="#ffd27a" opacity=".13"/>`).join('');
const trail = '<path d="M-500 330C200 250 330 60 708 60S1210 240 1900 40" fill="none" stroke="#ffd9f3" stroke-opacity=".35" stroke-width="3" stroke-dasharray="3 14" stroke-linecap="round"/>';

const look = (name, icon, [top, middle, glow, ground, accent], iris, deco = '', more = {}) => ({ name, icon, top, middle, glow, ground, accent, iris, deco, ...more });
const WARM = ['#fff3a8', '#ff9d2e', '#ff3d7f'];
export const LOOKS = {
  2011: look('kinetic<b>LASERS</b>', 'beam', ['#04111c', '#06324a', '#0f7a6a', '#071a22', '#6dffb0'], ['#f4ffe8', '#6dff9a', '#0fae8f'], lasers),
  2012: look('kinetic<b>PORTAL</b>', 'portal', ['#070722', '#1b1560', '#5a2bb8', '#0c0a2a', '#a9a0ff'], ['#ffffff', '#9aa7ff', '#7a3bff'], squares),
  2013: look('kinetic<b>OWL</b>', 'owl', ['#050a2a', '#10206a', '#5a22a0', '#0a1030', '#6fc4ff'], ['#fff7a0', '#ffe23b', '#3bd0c0'], daisies),
  2014: look('kinetic<b>CATHEDRAL</b>', 'arch', ['#1a0618', '#4d0f36', '#b0452e', '#1d0a1c', '#ffbe6b'], ['#fff3c0', '#ffc13b', '#d9361f'], many('arch', ['#ff8a5c', '#ffd06b', '#7fb8ff', '#ff6fa5'], { n: 30, turn: 0, size: [1, 2.4] })),
  2015: look('<b>CRYSTAL</b> Village', 'crystal', ['#07122e', '#1c2b72', '#3f8fb8', '#0b1730', '#8fe6ff'], ['#ffffff', '#8fe6ff', '#6a5bff'], many('crystal', ['#8fe6ff', '#c9a8ff', '#ffffff'], { n: 44, turn: 18 })),
  2016: look('kinetic<b>TEMPLE</b>', 'temple', ['#1b0a12', '#5a1c22', '#e0702c', '#210f14', '#ffb45c'], ['#fff3a8', '#ffb52e', '#e0452c'], many('temple', ['#ffb45c', '#ff7a4a'], { n: 22, turn: 0, size: [0.7, 1.8] })),
  2017: look('kinetic<b>GAIA</b>', 'leaf', ['#04170f', '#0c4a34', '#3f9a4c', '#08201a', '#8df0a0'], ['#fbffd0', '#a8ec4f', '#1f9a5c'], many('leaf', ['#8df0a0', '#c9ec5c', '#4fd0a0'], { n: 46, turn: 180 })),
  2018: look('kinetic<b>LOVE</b>', 'heart', ['#3a0a3f', '#8f1d62', '#ff6a88', '#3a0f35', '#ff9cc6'], ['#ffffff', '#ff9fc4', '#ff2f7d'], many('heart', ['#ff7fb4'])),
  2019: look('kinetic<b>ENERGY</b>', 'bolt', ['#080a2c', '#152a86', '#2f8fe0', '#0a1030', '#ffe45c'], ['#ffffff', '#ffe45c', '#2f8fff'], many('bolt', ['#ffe45c', '#7fd8ff'], { n: 36, turn: 14 })),
  2020: look('Virtual <b>RAVE-A-THON</b>', 'mask', ['#0a0626', '#2a0c5a', '#a01a8c', '#100828', '#ff6fd8'], ['#e8ffff', '#4fe3ff', '#7a3bff'], grid + screens, { mask: true }),
  2021: look('kinetic<b>ZEN</b>', 'lotus', ['#0a1230', '#234a7a', '#e08a9a', '#10182e', '#ffb8cc'], ['#fff6f0', '#ffb8cc', '#2f9aa8'], many('lotus', ['#ffb8cc', '#9fe8e0'], { n: 34, turn: 10 })),
  2022: look('kinetic<b>BLOOM</b>', 'bloom', ['#1a0838', '#5a168a', '#e0409a', '#1f0b38', '#ffa0e0'], ['#fffbd0', '#ffd23f', '#e0409a'], many('bloom', ['#ff8ad0', '#ffd23f', '#a07bff', '#5cd8ff'], { n: 48, turn: 180 })),
  2023: look('kinetic<b>AWAKENING</b>', 'sun', ['#1a0f3a', '#6a2a6a', '#ff9a4a', '#241232', '#ffcf7a'], ['#ffffff', '#ffd27a', '#ff7a3d'], rays),
  2024: look('kinetic<b>CIRCLE</b>', 'ring', ['#060a26', '#16246a', '#5a3fb8', '#0b0f2c', '#7fe6ff'], ['#ffffff', '#7fe6ff', '#b05cff'], rings),
  2025: look('kinetic<b>METROPOLIS</b>', 'city', ['#070a1e', '#1b1f5c', '#a02f8a', '#0a0c1f', '#ff9ae0'], ['#fff7c0', '#5ce0ff', '#ff3dab'], '', { city: true }),
  2026: look('kinetic<b>JOURNEY</b>', 'compass', ['#0b0820', '#241046', '#5a1c62', '#140d28', '#ff8fbd'], WARM, trail),
};
/** The years before and after those have a daisy, and the sky of the drawing. */
export const lookOf = (year) => LOOKS[Number.parseInt(year, 10)] || { ...LOOKS[2026], name: '', icon: 'daisy', deco: '' };
