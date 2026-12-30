// The big wheel. Every cabin is a year, and the chosen one turns to the panel. Measured in the scene's own size, 1416 by 950.
export const W = 1416, H = 950, CX = 520, CY = 430, R = 242;
const GROUND = 800;
const STEEL = '#fbeedb', DARK = '#9a6c52';
const f = (n) => Number(n.toFixed(1));
const at = (a, r, off = 0) => `${f(CX + r * Math.cos(a) - off * Math.sin(a))} ${f(CY + r * Math.sin(a) + off * Math.cos(a))}`;
const line = (a, b) => `M${a}L${b}`;

/** What turns: spokes, rim and the star in the middle. */
export function turning(n) {
  const step = (2 * Math.PI) / n;
  let o = '';
  for (let i = 0; i < n; i += 2) {
    const a = (i + 0.5) * step, r0 = 30, r1 = R - 7, e = 5;
    const sides = line(at(a, r0, e * 0.7), at(a, r1, e)) + line(at(a, r0, -e * 0.7), at(a, r1, -e));
    const lattice = Array.from({ length: 23 }, (_, k) => at(a, r0 + ((r1 - r0) * k) / 22, (k % 2 ? -e : e) * (0.7 + (0.3 * k) / 22))).join('L');
    o += `<path d="${sides}" stroke="${DARK}" stroke-width="2.6"/><path d="${sides}" stroke="${STEEL}" stroke-width="1.5"/><path d="M${lattice}" stroke="${STEEL}" stroke-width=".9"/><path d="${line(at((i + 1.5) * step, 30), at((i + 1.5) * step, R - 6))}" stroke="#fff6e6" stroke-width=".8" opacity=".8"/>`;
  }
  for (const [r, w, c] of [[R, 6.5, '#7b4c39'], [R, 4, '#fff3e0'], [R - 9, 3.2, '#7b4c39'], [R - 9, 1.6, '#f6e0c6'], [R * 0.62, 0.9, '#fff3e0']]) o += `<circle cx="${CX}" cy="${CY}" r="${f(r)}" stroke="${c}" stroke-width="${w}"/>`;
  const deg = Math.PI / 180;
  o += `<path d="${Array.from({ length: 100 }, (_, k) => line(at(k * 3.6 * deg, R - 8), at((k * 3.6 + (k % 2 ? 1.8 : -1.8)) * deg, R - 1))).join('')}" stroke="#7b4c39" stroke-width=".9"/>`;
  o += `<g fill="#fffdf2" stroke="#e7b77a" stroke-width=".7">${Array.from({ length: 36 }, (_, k) => { const a = k * 10 * deg, l = [96, 66, 82, 58][k % 4], m = 30 + (l - 30) * 0.42; return `<path d="M${at(a, 28)}L${at(a, m, 2.7)}L${at(a, l)}L${at(a, m, -2.7)}z"/>`; }).join('')}</g>`;
  return o;
}

function hub() {
  let o = `<circle cx="${CX}" cy="${CY}" r="31" fill="#8a6a5c"/><circle cx="${CX}" cy="${CY}" r="29.5" fill="#dfe3e2"/>${Array.from({ length: 24 }, (_, k) => { const [x, y] = at((k * Math.PI) / 12, 27).split(' '); return `<circle cx="${x}" cy="${y}" r="1.3" fill="#8f9a98"/>`; }).join('')}<circle cx="${CX}" cy="${CY}" r="24.5" fill="#fffdf8" stroke="#b9c2bf"/>`;
  o += `<g transform="translate(${CX} ${CY})"><path d="M-1.8 15Q-.4 5-1-4h2.6Q2.4 5 3 15z" fill="#b0633f"/><path d="M-8 15.5q8.5-3.5 17 0" stroke="#7a9a4a" stroke-width="1.8"/>`;
  for (const [i, [a, l, d]] of [[-172, 14, 8], [-150, 15, 3], [-118, 14, 0], [-90, 12, 0], [-62, 14, 0], [-30, 15, 3], [-8, 14, 8]].entries()) {
    const x = l * Math.cos((a * Math.PI) / 180), y = l * Math.sin((a * Math.PI) / 180) + d, mx = x * 0.55, my = y * 0.55 - 5, nx = -y * 0.13, ny = Math.abs(x * 0.13);
    o += `<path d="M0-4Q${f(mx - nx)} ${f(my - ny - 5.5)} ${f(x)} ${f(y - 4)}Q${f(mx + nx)} ${f(my + ny - 2)} 0-4z" fill="${i % 2 ? '#2fae6e' : '#1d8f5a'}"/>`;
  }
  return `${o}</g>`;
}

const legs = () => [-1, 1].map((s) => [[0, '#8d6048', 13], [0, STEEL, 10], [2.5, '#fff', 2.6], [-3, '#d3ab8c', 2.2]].map(([d, c, w]) => `<path d="M${CX + s * 5 + d} ${CY}L${CX + s * 160 + d} ${GROUND}" stroke="${c}" stroke-width="${w}"/>`).join('')).join('');
const far = () => `${[-82, 82].map((x) => `<path d="M${f(CX + x * 0.3)} ${CY}L${CX + x} ${GROUND}" stroke="#b98c70" stroke-width="5"/>`).join('')}<path d="M${CX} ${CY}V${GROUND}" stroke="#c79a7c" stroke-width="7"/><path d="${Array.from({ length: 32 }, (_, k) => `M${CX - 3.5} ${CY + 40 + k * 10}l7 5l-7 5`).join('')}" stroke="#a97c60" stroke-width=".8"/>`;
const deck = () => `<path d="M${CX - 190} ${GROUND - 8}Q${CX} ${GROUND - 60} ${CX + 190} ${GROUND - 8}" stroke="#8d6048" stroke-width="6"/><path d="M${CX - 190} ${GROUND - 9}Q${CX} ${GROUND - 61} ${CX + 190} ${GROUND - 9}" stroke="${STEEL}" stroke-width="4"/>`;

const BODY = 'M-18-9Q-18-19-8-19H8Q18-19 18-9V8Q18 18 8 18H-8Q-18 18-18 8z', GLASS = 'M-15.2-6.5Q-15.2-13.5-8-13.5H8Q15.2-13.5 15.2-6.5V9.5H-15.2z';
const cabin = ({ year, coming }) => `<g class="cabin${coming ? ' coming' : ''}" role="radio" data-year="${year}" aria-label="${year}"><rect x="-22" y="-24" width="44" height="46" fill="transparent"/><circle cy="-20" r="2.6" fill="#5a3022"/>${coming
  ? `<path class="body" d="${BODY}" fill="#fff3dc" fill-opacity=".8" stroke="#8d4a2a" stroke-width="1.5" stroke-dasharray="3.5 2.8"/>`
  : `<path class="body" d="${BODY}" fill="url(#coa-cb)" stroke="#5a3022" stroke-width="1.1"/><path class="glass" d="${GLASS}"/><path class="shine" d="M4-13.5H8Q15.2-13.5 15.2-6.5V9.5H11.5z" fill="#fff"/><path d="M-15.2 9.5H15.2" stroke="#5a3022"/><path d="M-6 9.8V17.5M6 9.8V17.5" stroke="#c9a084" stroke-width=".8"/>`}<text y="2.6" text-anchor="middle">${year}</text></g>`;
const defs = (n) => [['cb', '#fff', '#f7e6d0', '#d9b698'], ['gg', '#5b2f33', '#3a1b22', '#231016'], ['go', '#fff3b0', '#ffd150', '#ff9b2f']].map(([id, a, b, c]) => `<linearGradient id="${n}-${id}" x2="0" y2="1"><stop stop-color="${a}"/><stop offset=".53" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient>`).join('');

export const drawWheel = (years) => `<svg viewBox="0 0 ${W} ${H}" fill="none"><defs>${defs('coa')}<filter id="coa-gl" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="9"/></filter></defs>${far()}<g class="turning">${turning(years.length)}</g>${legs()}${hub()}${deck()}<ellipse class="glow" rx="50" ry="50" fill="#ffd257" opacity=".85" filter="url(#coa-gl)"/><g class="cabins" role="radiogroup" aria-label="Year">${years.map(cabin).join('')}</g></svg>`;

/** The top of it, above All Sets. */
export const peek = () => `<svg viewBox="${CX - 260} ${CY - R - 26} 520 78" fill="none"><defs>${defs('coa')}</defs>${turning(27)}${Array.from({ length: 27 }, (_, i) => `<g transform="translate(${at(((i - 0.25) * 2 * Math.PI) / 27, R - 1)})"><path d="${BODY}" fill="url(#coa-cb)" stroke="#5a3022"/><path d="${GLASS}" fill="url(#coa-${i % 3 ? 'gg' : 'go'})"/></g>`).join('')}</svg>`;

/** Turns the wheel so that cabin `turn` (may lie between two) is at the angle `towards`: 0 is the right, a quarter circle the bottom. */
export function turnTo(svg, turn, towards) {
  const cabins = svg.querySelectorAll('.cabin'), step = (2 * Math.PI) / cabins.length;
  svg.querySelector('.turning').setAttribute('transform', `rotate(${f((-turn * step + towards) * (180 / Math.PI))} ${CX} ${CY})`);
  svg.querySelector('.glow').setAttribute('transform', `translate(${at(towards, R - 1)})`);
  cabins.forEach((c, i) => {
    const off = Math.abs(((i - turn + cabins.length * 1.5) % cabins.length) - cabins.length / 2);
    c.setAttribute('transform', `translate(${at((i - turn) * step + towards, R - 1)}) scale(${f((1 + 0.72 * Math.max(0, 1 - off)) * 100) / 100})`);
  });
}
