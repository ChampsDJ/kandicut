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

const ROOM = 32; // next to the beads, for the knots
const CORD = ['#ff3b8d', '#8f5bff', '#2fd8ff']; // the string's colors, from left to right

/** A smooth line through points, as many small steps. */
function through(points) {
  const at = (i) => points[Math.max(0, Math.min(points.length - 1, i))];
  const line = [];
  for (let i = 0; i < points.length - 1; i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const steps = Math.max(2, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / 1.6));
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      line.push([0, 1].map((j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3)));
    }
  }
  return [...line, points.at(-1)];
}

/** Where a line crosses itself: the two places along it, for every crossing. */
function crossings(line) {
  const found = [];
  for (let i = 0; i < line.length - 1; i++) {
    for (let j = i + 2; j < line.length - 1; j++) {
      const [[ax, ay], [bx, by], [cx, cy], [dx, dy]] = [line[i], line[i + 1], line[j], line[j + 1]];
      const det = (bx - ax) * (dy - cy) - (by - ay) * (dx - cx);
      const t = ((cx - ax) * (dy - cy) - (cy - ay) * (dx - cx)) / det, u = ((cx - ax) * (by - ay) - (cy - ay) * (bx - ax)) / det;
      if (t >= 0 && t < 1 && u >= 0 && u < 1) found.push(i, j);
    }
  }
  return found.sort((a, b) => a - b);
}

/**
 * Stretchy cord, as on real kandi: smooth and round, with a shine. Where it
 * crosses itself it goes over and under in turn, and that's what makes a knot.
 */
function cord(points) {
  const line = through(points);
  const path = (part, up) => `M${part.map(([x, y]) => `${n(x)} ${n(y - up)}`).join('L')}`;
  const draw = (from, to) => {
    const part = (more) => line.slice(Math.max(0, from - more), to + more);
    return `<path d="${path(part(0), 0)}" stroke="url(#cord-dark)" stroke-width="10.5"/><path d="${path(part(1), 0)}" stroke="url(#cord)" stroke-width="7"/><path d="${path(part(2), 1.3)}" stroke="url(#cord-shine)" stroke-width="2"/>`;
  };
  // Cut off straight: you look at the end of the cord.
  const [[ax, ay], [bx, by]] = [line.at(-3), line.at(-1)];
  const end = `<ellipse cx="${n(bx)}" cy="${n(by)}" rx="2.4" ry="4.4" transform="rotate(${n(Math.atan2(by - ay, bx - ax) * 57.3)} ${n(bx)} ${n(by)})" fill="url(#cord-shine)" stroke="url(#cord-dark)" stroke-width="1.7"/>`;
  const over = crossings(line).filter((_, i) => i % 2 === 0);
  return draw(0, line.length) + end + over.map((i) => draw(Math.max(0, i - 3), i + 5)).join('');
}

/** The name as letter beads on a string. KANDI has dark letters, CUT is lit up. */
function logo() {
  const size = 84, gap = 5, ponyW = 27, ponyH = 70, cy = 86;
  let x = 34;
  const parts = [];
  const add = (w, draw) => { parts.push(draw(x + w / 2)); x += w + gap; };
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
  // The cord runs through the middle of every bead. On the left it ends in an overhand knot with a long loose end, on the right in a figure 8 that's cut short.
  const from = 34, to = width - 34;
  const place = (x, points) => points.map(([dx, dy]) => [x + dx, sag(x) + dy]);
  const middle = `M${from + 6} ${n(sag(from + 6))}Q${width / 2} ${n(2 * sag(width / 2) - sag(from + 6))} ${n(to - 6)} ${n(sag(to - 6))}`;
  const run = [['cord-dark', 10.5], ['cord', 7]].map(([color, w]) => `<path d="${middle}" stroke="url(#${color})" stroke-width="${w}"/>`).join('')
    + `<path d="${middle}" transform="translate(0 -1.3)" stroke="url(#cord-shine)" stroke-width="2"/>`;
  // Three loops around the middle, open at the bottom: that's what an overhand knot is.
  const loops = Array.from({ length: 17 }, (_, i) => Math.PI + 0.6 + i * (2 * Math.PI - 1.2) / 16).map((t) => [5.6 * (Math.sin(t) + 2 * Math.sin(2 * t)), -5.2 * (Math.cos(t) - 2 * Math.cos(2 * t)) - 5]);
  const overhand = cord(place(9, [[32, 0], [25, 1], [17, 5], ...loops, [-19, 8], [-28, 16], [-32, 27], [-30, 38], [-34, 47]]));
  const eight = cord(place(width - 7, [[-36, -1], [-28, 1], [-18, 6], [-8, 6], [0, -1], [7, -10], [16, -12], [24, -5], [23, 6], [14, 11], [5, 7], [-2, -2], [-8, -11], [-17, -12], [-24, -4], [-22, 8], [-13, 15], [-1, 15], [9, 8], [17, -2], [25, -12], [32, -20]]));
  // Measured over the whole logo, because a box as flat as a straight string has no gradient of its own.
  const rainbow = (id, amount) => `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${n(width)}" y2="0">${CORD.map((c, i) => `<stop offset="${i / 2}" stop-color="${shade(c, amount)}"/>`).join('')}</linearGradient>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-ROOM} 34 ${n(width + 2 * ROOM)} 118" width="${n(width + 2 * ROOM)}" height="118" role="img" aria-label="KandiCUT">
  <defs>
    ${WHITE}
    ${CUT}
    ${rainbow('cord', 0.25)}
    ${rainbow('cord-shine', 0.7)}
    ${rainbow('cord-dark', -0.45)}
    ${COLORS.map((c, i) => gradient(`b${i}`, c)).join('\n    ')}
  </defs>
  <g fill="none" stroke-linejoin="round">${run}${overhand}${eight}</g>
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
