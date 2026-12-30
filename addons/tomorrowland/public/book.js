// An old storybook, drawn as large as there's room for: a leather cover, gilded pages with rough edges, and painted vines around them.
const G = '#c99a3a', GD = '#8a5f1c', GL = '#f3d98b';
const f = (v) => Math.round(v * 10) / 10;
function dice(seed) { let s = seed; return (from = 0, to = 1) => { s = (s * 16807 + 11) % 2147483647; return from + (s / 2147483647) * (to - from); }; }

/** A rectangle with edges like handmade paper. */
function deckle(r, x0, y0, x1, y1, amp, step = 9) {
  const p = [];
  const side = (ax, ay, bx, by, nx, ny) => {
    const n = Math.max(2, Math.floor(Math.hypot(bx - ax, by - ay) / step));
    for (let i = 0, d = 0; i < n; i++) { d = 0.72 * d + r(-amp, amp) * 0.6; const t = i / n, bite = r() < 0.03 ? -r(2, 5) : 0; p.push(`${f(ax + (bx - ax) * t + nx * (d + bite))} ${f(ay + (by - ay) * t + ny * (d + bite))}`); }
  };
  side(x0, y0, x1, y0, 0, -1); side(x1, y0, x1, y1, 1, 0); side(x1, y1, x0, y1, 0, 1); side(x0, y1, x0, y0, -1, 0);
  return `M${p.join('L')}z`;
}
/** A painted vine: a stem that waves, with leaves, berries and small flowers. */
function vine(x0, y0, x1, y1) {
  const L = Math.hypot(x1 - x0, y1 - y0);
  if (L < 40) return '';
  const ux = (x1 - x0) / L, uy = (y1 - y0) / L, n = Math.max(1, Math.round(L / 62)), w = L / n, turn = Math.atan2(uy, ux) * 57.2958;
  const at = (s, h) => [x0 + ux * s - uy * h, y0 + uy * s + ux * h];
  let d = `M${f(x0)} ${f(y0)}`, o = '';
  for (let i = 0; i < n; i++) {
    const s = i % 2 ? 1 : -1;
    d += `C${[at(i * w + w * 0.33, 9 * s), at(i * w + w * 0.67, 9 * s), at(i * w + w, 0)].map((p) => p.map(f).join(' ')).join(' ')}`;
    const m = at(i * w + w * 0.5, 6.5 * s), e = at(i * w + w * 0.5, -7 * s);
    for (const [q, k] of [[38 * s, 1], [142 * s, 0.85]]) o += `<path d="M0 0C5-7 14-7 19 0 14 5 5 5 0 0z" transform="translate(${m.map(f)}) rotate(${f(turn + q)}) scale(${k})" fill="${['#4f7a3a', '#3c6b5a', '#6d8436'][i % 3]}" stroke="#33451f" stroke-width=".7"/>`;
    o += i % 3 === 1 ? `<g transform="translate(${e.map(f)})">${[0, 1, 2, 3, 4].map((k) => `<ellipse cy="-5" rx="3" ry="4.6" transform="rotate(${k * 72})" fill="${['#b23a34', '#2f5f96', '#8a3f86'][Math.floor(i / 3) % 3]}" stroke="#4a1c18" stroke-width=".5"/>`).join('')}<circle r="2.6" fill="${GL}"/></g>`
      : `<circle cx="${f(e[0])}" cy="${f(e[1])}" r="3.6" fill="${G}" stroke="${GD}" stroke-width=".8"/><circle cx="${f(e[0] - 1)}" cy="${f(e[1] - 1)}" r="1.2" fill="#fff6d2"/>`;
  }
  return `<path d="${d}" fill="none" stroke="#5a6b2c" stroke-width="2.4"/>${o}`;
}
const six = (d, from, more) => Array.from({ length: 6 }, (_, a) => `<path d="${d}" transform="rotate(${from + a * 60})" ${more}/>`).join('');
const FLOWER = `${six('M0 0C-9-6-8-18 0-19 8-18 9-6 0 0z', 0, 'fill="#b23a34" stroke="#5a1814" stroke-width=".9"')}${six('M0 0C-4-3-4-10 0-11 4-10 4-3 0 0z', 30, 'fill="#e78a6a"')}<circle r="4.5" fill="#f3d98b" stroke="#8a5f1c"/>`;
const LEAVES = [[-12, 1.05, '#4f7a3a'], [102, 1.05, '#4f7a3a'], [22, 0.8, '#6d8436'], [68, 0.8, '#6d8436'], [-70, 0.7, '#3c6b5a'], [160, 0.7, '#3c6b5a'], [225, 0.75, '#4f7a3a']].map(([a, k, c]) => `<path d="M0 0C7-10 21-10 30 0 21 8 7 8 0 0z" transform="translate(30 30) rotate(${a}) translate(9 0) scale(${k})" fill="${c}" stroke="#33451f" stroke-width=".8"/>`).join('');
export const CORNER = `<path d="M44 28C60 14 72 26 86 17M28 44C14 60 26 72 17 86" fill="none" stroke="#5a6b2c" stroke-width="2.4"/>${LEAVES}${[[66, 14], [14, 66], [58, 46], [46, 58]].map(([a, b]) => `<circle cx="${a}" cy="${b}" r="3.8" fill="${G}" stroke="${GD}" stroke-width=".8"/>`).join('')}<g transform="translate(30 30)">${FLOWER}</g>`;
function frame(x0, y0, x1, y1) {
  const [a, b, c, d] = [x0 + 30, y0 + 30, x1 - 30, y1 - 30];
  const corner = (x, y, sx, sy) => `<g transform="translate(${f(x)} ${f(y)}) scale(${sx} ${sy})">${CORNER}</g>`;
  return vine(a + 76, b + 8, c - 76, b + 8) + vine(a + 76, d - 8, c - 76, d - 8) + vine(a + 8, b + 76, a + 8, d - 76) + vine(c - 8, b + 76, c - 8, d - 76)
    + corner(a - 8, b - 8, 1, 1) + corner(c + 8, b - 8, -1, 1) + corner(a - 8, d + 8, 1, -1) + corner(c + 8, d + 8, -1, -1)
    + `<rect x="${f(a + 20)}" y="${f(b + 20)}" width="${f(c - a - 40)}" height="${f(d - b - 40)}" fill="none" stroke="${G}" stroke-width="1.4"/><rect x="${f(a + 24)}" y="${f(b + 24)}" width="${f(c - a - 48)}" height="${f(d - b - 48)}" fill="none" stroke="${GD}" stroke-opacity=".6" stroke-width=".7"/>`;
}

/** The open book, w by h. `single`: one page, for a small window. */
export function drawBook(w, h, single) {
  const r = dice(5);
  const [px0, py0, px1, py1] = [26, 24, w - 26, h - 28];
  const mid = (px0 + px1) / 2;
  const n = Math.floor((w - 46) / 24), gap = (w - 46) / n;
  const tool = Array.from({ length: n }, (_, i) => [12, h - 12].map((y) => `<g transform="translate(${f(23 + i * gap)} ${y})"><path d="M0 0q6-8 12 0t12 0" fill="none"/><circle cx="6" cy="1.5" r="1.2"/></g>`).join('')).join('');
  let edges = '';
  for (let k = 13; k > 0; k--) for (const [a, b] of single ? [[px0 - k * 1.2, px1 + k * 1.2]] : [[px0 - k * 1.7, mid], [mid, px1 + k * 1.7]]) edges += `<path d="${deckle(r, a, py0 + 3 + k * 0.3, b, py1 + k * 1.35, 1.1, 11)}" fill="${['#e9cf8f', '#b88a35', '#f6e6b8', '#9b7128', '#dcbc6c'][k % 5]}" stroke="#6d4a18" stroke-opacity=".55" stroke-width=".7"/>`;
  const sheets = (single ? [[px0, px1]] : [[px0, mid], [mid, px1]]).map(([a, b], i) => ({ a, b, id: `tb-c${i}`, d: deckle(r, a, py0, b, py1, 1.7) }));
  const spots = Array.from({ length: 16 }, () => `<ellipse cx="${f(r(px0, px1))}" cy="${f(r(py0, py1))}" rx="${f(r(1, 3.5))}" ry="${f(r(1, 3))}" fill="#8a5a20" opacity="${f(r(0.1, 0.28))}"/>`).join('');
  return `<svg width="${w}" height="${h}" aria-hidden="true"><defs>
<linearGradient id="tb-gold" x2="1" y2="1"><stop offset="0" stop-color="#fff0b8"/><stop offset=".3" stop-color="#d9aa45"/><stop offset=".55" stop-color="#a87420"/><stop offset=".8" stop-color="#eccb74"/><stop offset="1" stop-color="#8d5f18"/></linearGradient>
<filter id="tb-leather" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".09 .11" numOctaves="4" seed="7" result="n"/><feDiffuseLighting in="n" surfaceScale="2.6" diffuseConstant="1.05" lighting-color="#fff"><feDistantLight azimuth="225" elevation="56"/></feDiffuseLighting><feComposite in2="SourceGraphic" operator="in" result="l"/><feBlend in="SourceGraphic" in2="l" mode="multiply"/></filter>
<filter id="tb-paper" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".012 .018" numOctaves="5" seed="3" result="n"/><feColorMatrix in="n" values="0 0 0 0 .52  0 0 0 0 .33  0 0 0 0 .10  .9 .5 0 0 -.52" result="st"/><feComposite in="st" in2="SourceGraphic" operator="in" result="s2"/><feTurbulence type="fractalNoise" baseFrequency=".7 .5" numOctaves="2" seed="9" result="f"/><feColorMatrix in="f" values="0 0 0 0 .42  0 0 0 0 .28  0 0 0 0 .10  0 .55 0 0 -.2" result="g"/><feComposite in="g" in2="SourceGraphic" operator="in" result="g2"/><feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="s2"/><feMergeNode in="g2"/></feMerge></filter>
<filter id="tb-burn" x="-2%" y="-2%" width="104%" height="104%"><feGaussianBlur stdDeviation="13"/></filter>${sheets.map((s) => `<clipPath id="${s.id}"><path d="${s.d}"/></clipPath>`).join('')}
<linearGradient id="tb-fold"><stop offset="0" stop-color="#3f2208" stop-opacity="0"/><stop offset=".42" stop-color="#3f2208" stop-opacity=".10"/><stop offset=".5" stop-color="#2b1404" stop-opacity=".72"/><stop offset=".58" stop-color="#3f2208" stop-opacity=".12"/><stop offset="1" stop-color="#3f2208" stop-opacity="0"/></linearGradient></defs>
<rect width="${w}" height="${h}" rx="16" fill="#6b2a1c" filter="url(#tb-leather)"/><rect x="5" y="5" width="${w - 10}" height="${h - 10}" rx="12" fill="none" stroke="url(#tb-gold)" stroke-width="2.5"/><g stroke="#e0b95c" stroke-width="1.5" fill="#e0b95c" opacity=".9">${tool}</g>
${edges}<g filter="url(#tb-paper)">${sheets.map((s) => `<path d="${s.d}" fill="#f3e2ba"/>`).join('')}</g>${spots}
${sheets.map((s) => `<g clip-path="url(#${s.id})"><path d="${s.d}" fill="none" stroke="#7a4a14" stroke-width="34" stroke-opacity=".55" filter="url(#tb-burn)"/></g>`).join('')}
${single ? '' : `<rect x="${mid - 150}" y="${py0}" width="300" height="${py1 - py0}" fill="url(#tb-fold)"/>`}
${sheets.map((s) => `<path d="${s.d}" fill="none" stroke="#fff4cf" stroke-opacity=".75" stroke-width="1.2"/>${frame(s.a, py0, s.b, py1)}`).join('')}</svg>`;
}

// ---- symbols: one per yearly theme
const around = (n, more) => Array.from({ length: n }, (_, i) => more(i * 360 / n)).join('');
const BOOK = '<path d="M0-7C-4-10-9-10-13-8V8C-9 6-4 6 0 9 4 6 9 6 13 8V-8C9-10 4-10 0-7z"/><path d="M0-7V9" stroke="#0006" stroke-width="1.5"/>';
export const SYMBOL = {
  2010: `<circle r="6"/>${around(8, (a) => `<path d="M-1.6-14h3.2v5h-3.2z" transform="rotate(${a})"/>`)}`,
  2011: '<path d="M-1.5 11V2C-10 4-12-4-7-7-7-13 7-13 7-7 12-4 10 4 1.5 2V11z"/>', 2012: BOOK, 2019: BOOK,
  2013: '<path d="M-13 11-4-3H4L13 11zM-3-6C-6-12 0-10 0-14 2-10 7-11 3-6z"/>',
  2014: '<path d="M0-13A6 6 0 0 1 1.8-1.5V4H6V7H1.8V12H-1.8V-1.5A6 6 0 0 1 0-13zM0-10A3 3 0 0 0 0-4 3 3 0 0 0 0-10z" fill-rule="evenodd"/>',
  2015: '<path d="M-6-11 9-13V6A4.5 3.8 0 1 1 6 3V-7L-3-6V9A4.5 3.8 0 1 1-6 6z"/>',
  2016: '<path d="M-4-13H4V-10H2.5V-4C9-1 10 11 5 12H-5C-10 11-9-1-2.5-4V-10H-4z"/>',
  2017: '<path d="M0-14 13-3H10V11H3V2H-3V11H-10V-3H-13z"/>',
  2018: '<path d="M0 12C-15 2-13-12 0-12 13-12 15 2 0 12z"/><path d="M0 11V-11M-1 10-8-7M1 10 8-7" stroke="#0005" stroke-width="1.5"/>',
  2020: '<circle r="8"/><ellipse rx="14" ry="4" transform="rotate(-22)" fill="none" stroke-width="2.2"/>',
  2022: '<path d="M0 12C-20-2-10-15 0-6 10-15 20-2 0 12z"/>',
  2023: '<path d="M0-3C-5-14-15-11-13-4-12 0-7 2-3 1-10 3-9 12-4 10-1 9 0 5 0 3 0 5 1 9 4 10 9 12 10 3 3 1 7 2 12 0 13-4 15-11 5-14 0-3z"/>',
  2024: around(6, (a) => `<ellipse cy="-8" rx="3.8" ry="6" transform="rotate(${a})"/>`),
  2025: around(6, (a) => `<path d="M-1.2 0V-13H1.2V0zM0-7-5-11M0-7 5-11" stroke-width="1.8" transform="rotate(${a})"/>`),
  2026: '<path d="M-14 0Q0-14 14 0 0 14-14 0z"/><circle r="4.5" fill="#3b2511"/>',
};
const SILK = { 2010: '#a8782a', 2011: '#3f7d3f', 2012: '#8c3b2c', 2013: '#b0522a', 2014: '#8a6a14', 2015: '#7a4aa0', 2016: '#2a786b', 2017: '#b23f5c', 2018: '#2f73a8', 2019: '#8c3b2c', 2020: '#27528f', 2022: '#b0357a', 2023: '#43786a', 2024: '#a8581f', 2025: '#33749a', 2026: '#7d2018' };
/** The other editions, as books on the shelf: their leather and symbol. */
export const TOMES = { belgium: ['#8a2c1f', 2023], winter: ['#2f6a98', 2025], brasil: ['#2a7a49', 2024], thailand: ['#a5651f', 2017], tomorrowworld: ['#5d3f8e', 2011], china: ['#8f2d4e', 2018], unity: ['#2a6d70', 2020] };

/** Bookmarks of silk, one for each year, over the edge of the book. `h` is how much room there is. */
export function drawRibbons(edition, years, sel, h) {
  const pitch = Math.min(47.5, h / years.length), tall = pitch * 0.84;
  return `<svg width="124" height="${Math.ceil(pitch * years.length + 6)}" role="radiogroup" aria-label="Year"><defs><linearGradient id="tb-silk"><stop offset="0" stop-color="#000" stop-opacity=".5"/><stop offset=".12" stop-color="#000" stop-opacity=".22"/><stop offset=".32" stop-color="#fff" stop-opacity=".2"/><stop offset=".65" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".22"/></linearGradient><filter id="tb-drop" x="-10%" y="-20%" width="120%" height="160%"><feDropShadow dx="0" dy="3" stdDeviation="2.5" flood-opacity=".6"/></filter></defs>${years.map((y, k) => {
    const on = y === sel, w = on ? 116 : 104, Y = f(k * pitch + 2), H = tall;
    const wave = (top, by, end) => `${f(w * 0.35)} ${f(top - 3 * by)} ${f(w * 0.7)} ${f(top + 4 * by)} ${f(end)} ${f(top)}`;
    const body = `M0 ${Y}C${wave(Y, 1, w)}L${w - 13} ${f(Y + H / 2)}L${w} ${f(Y + H)}C${f(w * 0.7)} ${f(Y + H + 4)} ${f(w * 0.35)} ${f(Y + H - 3)} 0 ${f(Y + H)}z`;
    const c = on ? '#fff' : '#ffe9ac', year = Number.parseInt(y, 10), k2 = Math.min(1, tall / 40);
    return `<g class="ribbon" data-year="${y}" role="radio" aria-checked="${on}" aria-label="${y}" tabindex="${on ? 0 : -1}" filter="url(#tb-drop)"><path class="silk" d="${body}" fill="${SILK[year] || '#7d2018'}"/><path d="${body}" fill="url(#tb-silk)"/><path d="M0 ${f(Y + 4.5)}C${wave(Y + 4.5, 1, w - 8)}M0 ${f(Y + H - 4.5)}C${wave(Y + H - 4.5, 1, w - 8)}" fill="none" stroke="#f0cf7a" stroke-width="1.6" stroke-dasharray="5 2.5"/><g transform="translate(26 ${f(Y + H / 2 + 1)}) scale(${f(0.86 * k2 * 100) / 100})" fill="${c}" stroke="${c}" stroke-width="0">${SYMBOL[edition === 'belgium' || edition === 'winter' ? (edition === 'winter' ? 2025 : year) : TOMES[edition][1]] || SYMBOL[2023]}</g><text x="44" y="${f(Y + H / 2 + 6.5 * k2)}" font-family="Georgia" font-weight="700" font-size="${f((on ? 19 : 17) * k2)}" fill="${c}">${y}</text></g>`;
  }).join('')}</svg>`;
}

/** The label's shape: painted, with curled ends, and a leaf on each side if it's long. */
export function plaque(w, h, text, kind, size = 15) {
  const [c1, c2, ink] = { red: ['#b5493a', '#7d2018', '#ffeec2'], paper: ['#f3e0ae', '#d3b16a', '#4a2a10'], green: ['#dfe6b4', '#b9c783', '#2f5419'] }[kind];
  const p = `M16 2H${w - 16}C${w - 14} 10 ${w - 10} 12 ${w - 3} 13 ${w - 9} ${h / 2 - 5} ${w - 9} ${h / 2 + 5} ${w - 3} ${h - 13} ${w - 10} ${h - 12} ${w - 14} ${h - 10} ${w - 16} ${h - 2}H16C14 ${h - 10} 10 ${h - 12} 3 ${h - 13} 9 ${h / 2 + 5} 9 ${h / 2 - 5} 3 13 10 12 14 10 16 2z`;
  const leaf = (x, s) => `<g transform="translate(${x} ${h / 2}) scale(${s * 0.8} .8)"><path d="M0 0C5-8 14-9 20-4 14 1 6 3 0 0zM0 0C5 7 12 9 18 6 13 0 6-2 0 0z" fill="${ink}" opacity=".85"/><circle cx="-4" r="2.2" fill="${ink}"/></g>`;
  const id = `tb-p-${kind}-${w}`;
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><defs><linearGradient id="${id}" x2="0" y2="1"><stop stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs><path d="${p}" fill="url(#${id})" stroke="#6d4a18" stroke-width="1.5"/><path d="${p}" transform="translate(${f(w * 0.022)} ${f(h * 0.06)}) scale(.956 .88)" fill="none" stroke="${ink}" stroke-opacity=".7" stroke-width="1.1"/>${w > 180 ? leaf(19, 1) + leaf(w - 19, -1) : ''}<text x="${w / 2}" y="${f(h / 2 + size * 0.34)}" text-anchor="middle" font-family="Georgia" font-weight="700" font-size="${size}" fill="${ink}">${text}</text></svg>`;
}
