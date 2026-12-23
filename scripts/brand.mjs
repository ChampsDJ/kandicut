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
 * The icon: the logo in two lines, KANDI above CUT, as big as they go.
 * `small` (16 and 20 pixels) leaves out everything but the letters, so they stay readable.
 */
function icon({ small = false } = {}) {
  const bead = (cx, cy, w, h, letter, lit) => {
    const [sx, sy] = [(w - (small ? 13 : 19)) / 40, (h - (small ? 26 : 38)) / 48]; // the letter fills its bead
    return `<g transform="translate(${n(cx)} ${n(cy)})"><rect x="${n(-w / 2)}" y="${n(-h / 2)}" width="${n(w)}" height="${n(h)}" rx="${small ? 10 : 15}" fill="url(#${lit ? 'cut' : 'white'})"/>`
      + (small ? '' : `<rect x="${n(-w / 2 + 11)}" y="${n(-h / 2 + 5)}" width="${n(w - 22)}" height="6" rx="3" fill="#fff" opacity="${lit ? 0.6 : 0.95}"/>`)
      + `<path transform="translate(0 ${small ? 0 : 3})" d="${stretched(LETTERS[letter], sx, sy)}" fill="none" stroke="${lit ? '#fff' : '#25104d'}" stroke-width="${lit ? (small ? 16 : 11.5) : small ? 11 : 9.5}" stroke-linecap="round" stroke-linejoin="round"/></g>`;
  };
  const [edge, gap] = small ? [6, 5] : [13, 4];
  const wide = (256 - 2 * edge - 4 * gap) / 5;
  const top = [...'KANDI'].map((l, i) => bead(edge + wide / 2 + i * (wide + gap), small ? 65 : 72, wide, small ? 120 : 104, l, false));
  const pw = small ? 0 : 17, cw = (256 - 2 * edge - 4 * pw - (small ? 2 : 6) * gap) / 3;
  const bottom = [];
  let x = edge;
  [...'CUT'].forEach((l, i) => {
    if (pw) { bottom.push(pony(x + pw / 2, 184, pw, 74, `b${[0, 2, 4][i]}`)); x += pw + gap; }
    bottom.push(bead(x + cw / 2, small ? 191 : 184, cw, small ? 120 : 104, l, true));
    x += cw + gap;
  });
  if (pw) bottom.push(pony(x + pw / 2, 184, pw, 74, 'b6'));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256">
  <defs>
    <radialGradient id="bg" cx=".5" cy=".42" r=".75"><stop offset="0" stop-color="#4a1c86"/><stop offset=".6" stop-color="#26104f"/><stop offset="1" stop-color="#140a2e"/></radialGradient>
    ${WHITE}
    ${CUT}
    ${pw ? [0, 2, 4, 6].map((i) => gradient(`b${i}`, COLORS[i])).join('\n    ') : ''}
  </defs>
  <rect width="256" height="256" rx="${small ? 34 : 48}" fill="url(#bg)"/>
  ${[...top, ...bottom].join('\n  ')}
</svg>
`;
}

// Letters as strokes on a 40 x 48 field, so the logo needs no font.
const LETTERS = {
  K: 'M8 4V44M33 4L9 27M17 20L34 44', A: 'M4 44L20 4L36 44M10 31H30', N: 'M7 44V4L33 44V4', D: 'M7 4V44H16C28 44 35 36 35 24S28 4 16 4Z',
  I: 'M20 4V44M11 4H29M11 44H29', C: 'M34 12C31 7 26 4 21 4C11 4 5 12 5 24S11 44 21 44C26 44 31 41 34 36', U: 'M7 4V29C7 39 12 44 20 44S33 39 33 29V4', T: 'M4 4H36M20 4V44',
};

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
  const string = `M0 ${n(sag(0) - 4)}Q${width / 2} ${n(cy + 26)} ${n(width)} ${n(sag(width) - 4)}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 34 ${n(width)} 118" width="${n(width)}" height="118" role="img" aria-label="KandiCUT">
  <defs>
    ${WHITE}
    ${CUT}
    <linearGradient id="string" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ff3b8d"/><stop offset=".5" stop-color="#8f5bff"/><stop offset="1" stop-color="#2fd8ff"/></linearGradient>
    ${COLORS.map((c, i) => gradient(`b${i}`, c)).join('\n    ')}
  </defs>
  <path d="${string}" fill="none" stroke="url(#string)" stroke-width="6" stroke-linecap="round"/>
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
  const dir = path.resolve(process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets'));
  for (const [name, svg] of Object.entries(drawings())) fs.writeFileSync(path.join(dir, name), svg);
  console.log(`Wrote ${Object.keys(drawings()).join(', ')} to ${dir}`);
}
