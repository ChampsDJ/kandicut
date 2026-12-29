// Draws the KandiCUT icon and logo as SVG, in kandi beads. Every bead comes
// from the same few lines, so the icon, the logo and the app always match.
// Usage: node scripts/brand.mjs [folder]     (then: node scripts/build-icon.mjs)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Rainbow order, also used for the sets in the app (public/js/beads.js).
export const COLORS = ['#ff3b8d', '#ff6a3d', '#ffb52e', '#ffe94a', '#7df25a', '#22e6a8', '#2fd8ff', '#4b8bff', '#8f5bff', '#d94bff'];

const n = (v) => Number(v.toFixed(2));

/** Lighter (amount > 0) or darker (< 0). */
export function shade(hex, amount) {
  const to = amount > 0 ? 255 : 0;
  return `#${[1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16); return Math.round(c + (to - c) * Math.abs(amount)).toString(16).padStart(2, '0'); }).join('')}`;
}

const gradient = (id, color) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${shade(color, 0.45)}"/><stop offset=".38" stop-color="${color}"/><stop offset="1" stop-color="${shade(color, -0.42)}"/></linearGradient>`;

/** A pony bead seen from the side, its hole running left to right: a fat barrel with a shine. */
function pony(cx, cy, w, h, fill, turn = 0) {
  const r = Math.min(w, h) * 0.42;
  return `<g transform="translate(${n(cx)} ${n(cy)})${turn ? ` rotate(${n(turn)})` : ''}">`
    + `<rect x="${n(-w / 2)}" y="${n(-h / 2)}" width="${n(w)}" height="${n(h)}" rx="${n(r)}" fill="url(#${fill})"/>`
    + `<rect x="${n(-w * 0.3)}" y="${n(-h * 0.39)}" width="${n(w * 0.6)}" height="${n(h * 0.17)}" rx="${n(h * 0.085)}" fill="#fff" opacity=".72"/>`
    + `<rect x="${n(-w * 0.26)}" y="${n(h * 0.31)}" width="${n(w * 0.52)}" height="${n(h * 0.07)}" rx="${n(h * 0.035)}" fill="#fff" opacity=".22"/></g>`;
}

const WHITE = '<linearGradient id="white" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".6" stop-color="#f6eeff"/><stop offset="1" stop-color="#c9b4ea"/></linearGradient>';
const CUT = '<linearGradient id="cut" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff7cc0"/><stop offset=".45" stop-color="#ff2f92"/><stop offset="1" stop-color="#a3127f"/></linearGradient>';

/** A letter's path at another width and height, so its strokes stay equally thick. */
function stretched(d, sx, sy) {
  let command = '', i = 0;
  return d.replace(/[A-Z]|[\d.]+/g, (t) => {
    if (/[A-Z]/.test(t)) { command = t; i = 0; return t; }
    const across = command === 'H' || (command !== 'V' && i++ % 2 === 0);
    return n(across ? (t - 20) * sx : (t - 24) * sy);
  });
}

/**
 * The icon: a K and a C bead, over a row of rainbow beads. Two letters, because
 * the whole name can't be read at the size of a taskbar.
 * `small` (16 pixels) leaves the row out, so the letters get all the room.
 */
function icon({ small = false } = {}) {
  const [w, h, top] = small ? [122, 244, 6] : [114, 166, 14];
  const bead = (x, letter, lit) => `<rect x="${x}" y="${top}" width="${w}" height="${h}" rx="${small ? 34 : 30}" fill="url(#${lit ? 'cut' : 'white'})"/>`
    + (small ? '' : `<rect x="${n(x + w * 0.22)}" y="${top + 5}" width="${n(w * 0.56)}" height="6" rx="3" fill="#fff" opacity="${lit ? 0.6 : 0.95}"/>`)
    + `<path transform="translate(${x + w / 2} ${top + h / 2 + (small ? 0 : 3)})" d="${stretched(LETTERS[letter], (w - 50) / 40, (h - (small ? 92 : 62)) / 48)}" fill="none" stroke="${lit ? '#fff' : '#25104d'}" stroke-width="${small ? 29 : 25}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const row = small ? [] : [0, 1, 2, 4, 6, 7];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256">
  <defs>
    <radialGradient id="bg" cx=".5" cy=".42" r=".75"><stop offset="0" stop-color="#4a1c86"/><stop offset=".6" stop-color="#26104f"/><stop offset="1" stop-color="#140a2e"/></radialGradient>
    ${[WHITE, CUT, ...row.map((c) => gradient(`b${c}`, COLORS[c]))].join('\n    ')}
  </defs>
  <rect width="256" height="256" rx="44" fill="url(#bg)"/>
  ${[bead(small ? 4 : 10, 'K', false), bead(small ? 130 : 132, 'C', true), ...row.map((c, i) => pony(28 + i * 40, 217, 32, 50, `b${c}`))].join('\n  ')}
</svg>
`;
}

// Letters as strokes on a 40 x 48 field, so the logo needs no font.
const LETTERS = {
  K: 'M8 4V44M33 4L9 27M17 20L34 44', A: 'M4 44L20 4L36 44M10 31H30', N: 'M7 44V4L33 44V4', D: 'M7 4V44H16C28 44 35 36 35 24S28 4 16 4Z',
  I: 'M20 4V44M11 4H29M11 44H29', C: 'M34 12C31 7 26 4 21 4C11 4 5 12 5 24S11 44 21 44C26 44 31 41 34 36', U: 'M7 4V29C7 39 12 44 20 44S33 39 33 29V4', T: 'M4 4H36M20 4V44',
};

const CORD = ['#ff3b8d', '#8f5bff', '#2fd8ff']; // the string's colors, from left to right

/** The point at t (0 to 1) of a curve through four control points, and its direction there. */
function onCurve([a, b, c, d], t) {
  const u = 1 - t;
  const at = (i) => u ** 3 * a[i] + 3 * u * u * t * b[i] + 3 * u * t * t * c[i] + t ** 3 * d[i];
  const slope = (i) => u * u * (b[i] - a[i]) + 2 * u * t * (c[i] - b[i]) + t * t * (d[i] - c[i]);
  return [at(0), at(1), Math.atan2(slope(1), slope(0))];
}

/** A twisted cord along a curve: a dark string with light strands wound around it. `shows(x)`: not behind a bead. */
function cord(curve, { width = 10, twist = 7, shows = () => true } = {}) {
  const strands = [];
  let [px, py] = onCurve(curve, 0), length = 0, next = twist / 2;
  for (let i = 1; i <= 2000; i++) {
    const [x, y, angle] = onCurve(curve, i / 2000);
    length += Math.hypot(x - px, y - py);
    [px, py] = [x, y];
    if (length < next) continue;
    next += twist;
    if (!shows(x)) continue;
    const point = (along, across) => `${n(x + along * Math.cos(angle) - across * Math.sin(angle))} ${n(y + along * Math.sin(angle) + across * Math.cos(angle))}`;
    strands.push(`M${point(-1.5, width * 0.24)}L${point(1.5, -width * 0.24)}`);
  }
  const [a, b, c, d] = curve.map((p) => p.map(n).join(' '));
  return `<path d="M${a}C${b} ${c} ${d}" stroke="url(#cord-dark)" stroke-width="${width}"/><path d="${strands.join('')}" stroke="url(#cord)" stroke-width="${n(twist * 0.74)}"/>`;
}

/** The knot that keeps the beads on: two turns of the cord. */
function knot(x, y, turn, color) {
  const wrap = (cx, h) => `<rect x="${n(cx - 4)}" y="${-h / 2}" width="8" height="${h}" rx="4" fill="${shade(color, 0.4)}" stroke="${shade(color, -0.35)}" stroke-width="2"/>`;
  return `<g transform="translate(${n(x)} ${n(y)}) rotate(${n(turn)})">${wrap(-3.5, 20)}${wrap(3.5, 24)}</g>`;
}

/** The name as letter beads on a string. KANDI has dark letters, CUT is lit up. */
function logo() {
  const size = 84, gap = 5, ponyW = 27, ponyH = 70, cy = 86;
  let x = 34;
  const parts = [], gaps = [x]; // where the cord shows: next to every bead
  const add = (w, draw) => { parts.push(draw(x + w / 2)); x += w + gap; gaps.push(x - gap); };
  const p = (i) => add(ponyW, (cx) => pony(cx, sag(cx), ponyW, ponyH, `b${i}`, tilt(cx)));
  const width = 2 * 34 + 8 * (size + gap) + 9 * (ponyW + gap) - gap;
  const sag = (cx) => cy + 13 * (1 - ((cx - width / 2) / (width / 2)) ** 2);
  const tilt = (cx) => (-13 * 2 * (cx - width / 2) / (width / 2) ** 2) * 57.3;
  [...'KANDICUT'].forEach((letter, i) => {
    p([0, 1, 2, 3, 4, 5, 6, 7][i]);
    const cut = i > 4;
    add(size, (cx) => `<g transform="translate(${n(cx)} ${n(sag(cx))}) rotate(${n(tilt(cx))})">`
      + `<rect x="${-size / 2}" y="${-size / 2}" width="${size}" height="${size}" rx="23" fill="url(#${cut ? 'cut' : 'white'})"/>`
      + `<rect x="${-size / 2 + 13}" y="${-size / 2 + 6}" width="${size - 26}" height="8" rx="4" fill="#fff" opacity="${cut ? 0.6 : 0.95}"/>`
      + `<g transform="translate(-20.8 -22) scale(1.04)" fill="none" stroke="${cut ? '#fff' : '#25104d'}" stroke-width="9.5" stroke-linecap="round" stroke-linejoin="round"><path d="${LETTERS[letter]}"/></g></g>`);
  });
  p(9);
  // The cord runs through the middle of every bead, with a knot at both ends and what's left of it hanging down.
  const from = 20, to = width - from, slope = (sag(from + 1) - sag(from)) * (to - from) / 3;
  const run = cord([[from, sag(from)], [from + (to - from) / 3, sag(from) + slope], [to - (to - from) / 3, sag(to) + slope], [to, sag(to)]], { shows: (at) => gaps.some((edge) => Math.abs(at - edge) < 9) });
  const tails = cord([[from, sag(from)], [7, sag(from) + 1], [3, 106], [12, 128]]) + cord([[to, sag(to)], [width - 7, sag(to) + 1], [width - 3, 106], [width - 12, 128]]);
  // Measured over the whole logo, because a box as flat as a straight string has no gradient of its own.
  const rainbow = (id, amount) => `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${n(width)}" y2="0">${CORD.map((c, i) => `<stop offset="${i / 2}" stop-color="${shade(c, amount)}"/>`).join('')}</linearGradient>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 34 ${n(width)} 118" width="${n(width)}" height="118" role="img" aria-label="KandiCUT">
  <defs>
    ${WHITE}
    ${CUT}
    ${rainbow('cord', 0.4)}
    ${rainbow('cord-dark', -0.35)}
    ${COLORS.map((c, i) => gradient(`b${i}`, c)).join('\n    ')}
  </defs>
  <g fill="none" stroke-linecap="round">${tails}${run}</g>
  ${knot(from + 3, sag(from + 3), 10, CORD[0])}${knot(to - 3, sag(to - 3), -10, CORD[2])}
  ${parts.join('\n  ')}
</svg>
`;
}

export const drawings = () => ({
  'icon.svg': icon(),
  'icon-small.svg': icon({ small: true }),
  'logo.svg': logo(),
});

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
  const dir = path.resolve(process.argv[2] || path.join(root, 'assets'));
  if (!process.argv[2]) for (const [name, svg] of [['favicon.svg', icon()], ['logo.svg', logo()]]) fs.writeFileSync(path.join(root, 'public', name), svg); // the page's own copies
  for (const [name, svg] of Object.entries(drawings())) fs.writeFileSync(path.join(dir, name), svg);
  console.log(`Wrote ${Object.keys(drawings()).join(', ')} to ${dir}`);
}
