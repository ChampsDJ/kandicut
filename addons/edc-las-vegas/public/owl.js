// The owl under the electric sky: its wings have a feather for every year, and room for the next ones.
const OUTLINE = ['#ff4f8b', '#ff665f', '#ff8a3d', '#ffb03a', '#ffd23f', '#c5e34b', '#5cf08a', '#34dcae', '#2fd8d8', '#2fb8ff', '#4a98ff', '#6d86ff', '#8f7bff', '#b06bff', '#d95cf0', '#ff5cc0'];
const CENTER = 708;
const f0 = (v) => Math.round(v * 10) / 10;
const turned = (n, more) => Array.from({ length: n }, (_, i) => more(i * 360 / n)).join('');
const rgb = (c) => [1, 3, 5].map((i) => Number.parseInt(c.slice(i, i + 2), 16));
export const mix = (c, d, q) => `#${rgb(c).map((a, i) => Math.round(a * (1 - q) + rgb(d)[i] * q).toString(16).padStart(2, '0')).join('')}`;
/** The rainbow from the left wing's tip (0) to the right one's (1). */
const rainbow = (q) => { const x = Math.min(0.9999, Math.max(0, q)) * (OUTLINE.length - 1); return mix(OUTLINE[Math.floor(x)], OUTLINE[Math.floor(x) + 1], x % 1); };

// A symbol per year's kineticFIELD stage. The other editions often have a smaller one of the same stage, so they share these.
export const ICON = {
  daisy: turned(8, (a) => `<ellipse cy="-8" rx="3.6" ry="6.5" transform="rotate(${a})"/>`),
  beam: '<path d="M-1.5 12 1.5 12 2-14-2-14zM-3 12-10-13-14-10-5 12zM3 12 10-13 14-10 5 12z"/>',
  portal: '<path d="M-13-13H13V13H-13zM-8-8H8V8H-8z" fill="none" stroke-width="2.6"/><path d="M-3-3H3V3H-3z"/>',
  owl: '<g stroke="none"><path d="M-12-13Q-7-8 0-9 7-8 12-13 15-3 13 4 11 13 0 13-11 13-13 4-15-3-12-13z" fill="#fff"/><circle cx="-5.3" cy="-1.5" r="5" fill="#ffd23f"/><circle cx="5.3" cy="-1.5" r="5" fill="#ffd23f"/><circle cx="-5.3" cy="-1.5" r="3.1" fill="#231a3d"/><circle cx="5.3" cy="-1.5" r="3.1" fill="#231a3d"/><circle cx="-6.4" cy="-2.7" r="1.2" fill="#fff"/><circle cx="4.2" cy="-2.7" r="1.2" fill="#fff"/><path d="M-2 3.5H2L0 7z" fill="#ff8a3d"/></g>',
  arch: '<path d="M-9 11V-2a9 12 0 0 1 18 0V11zM0-13V11M-9 2H9" fill="none" stroke-width="2.6"/>',
  crystal: '<path d="M0-13 9-3 0 13-9-3z"/>',
  temple: '<path d="M-12-5 0-13 12-5zM-10-3h4V8h-4zM-2-3h4V8h-4zM6-3h4V8H6zM-12 9h24v3h-24z"/>',
  leaf: '<path d="M0 13C-14 4-10-9 0-14 10-9 14 4 0 13z"/>',
  heart: '<path d="M0 12C-20-2-10-15 0-6 10-15 20-2 0 12z"/>',
  bolt: '<path d="M3-14-9 3h7l-3 11L9-3H2z"/>',
  mask: '<path d="M-10-5Q0-10 10-5V4Q0 12-10 4z"/><path d="M-10-3Q-17-3-15 2-14 4-10 3M10-3Q17-3 15 2 14 4 10 3" fill="none" stroke-width="1.8"/><path d="M-6-1H6M-6 3H6" stroke="#2f8ab8" stroke-width="1.3"/>',
  lotus: '<path d="M0-12q7 8 0 20q-7-12 0-20zM-13-4q10 0 12 12Q-12 8-13-4zM13-4Q3-4 1 8 12 8 13-4z"/>',
  bloom: Array.from({ length: 5 }, (_, a) => `<circle cx="${f0(7 * Math.cos(a * 1.2566 - 1.57))}" cy="${f0(7 * Math.sin(a * 1.2566 - 1.57))}" r="5.5"/>`).join(''),
  sun: `<circle r="6"/>${turned(8, (a) => `<path d="M-1.6-13h3.2v4h-3.2z" transform="rotate(${a})"/>`)}`,
  ring: '<circle r="10" fill="none" stroke-width="4"/><circle r="3.5"/>',
  city: '<path d="M-13 11V-1h6V11zM-5 11V-13H3V11zM5 11V-5h8V11z"/>',
  compass: '<circle r="12" fill="none" stroke-width="2.5"/><path d="M0-9 4 0 0 9-4 0z"/>',
};

const eye = (x, iris) => `<g transform="translate(${x} 268)">${turned(12, (a) => `<rect x="-4" y="-49" width="8" height="12" rx="2" transform="rotate(${a})" fill="#ffd23f"/>`)}<circle r="41" fill="#231a3d" stroke="#ffd23f" stroke-width="5"/><circle r="29" fill="url(#${iris})"/><circle r="13" fill="#0b0918"/><circle cx="-6" cy="-7" r="5" fill="#fff"/></g>`;
const LOOPS = [1, -1].map((q) => `<g transform="translate(708 0) scale(${q} 1)" fill="none" stroke-linecap="round"><path d="M56 306C78 294 92 280 103 270M52 344C76 344 98 326 107 298" stroke="#2f8ab8" stroke-width="7"/><path d="M56 306C78 294 92 280 103 270M52 344C76 344 98 326 107 298" stroke="#e9fbff" stroke-width="4"/></g>`).join('');
const MASK = `<g><path d="M650 300Q680 286 708 289 736 286 766 300 770 330 744 350 726 360 708 360 690 360 672 350 646 330 650 300z" fill="#7fd6ee" stroke="#fff" stroke-width="3.5"/><path d="M656 312Q708 302 760 312M660 324Q708 316 756 324M668 337Q708 331 748 337" fill="none" stroke="#3f9fc4" stroke-width="2.2"/>${Array.from({ length: 10 }, (_, i) => `<rect x="${f0(657 + i * 10.3)}" y="${f0(296 - 5 * Math.sin(i / 10 * Math.PI))}" width="8.5" height="9" rx="3.2" fill="${OUTLINE[(i * 3) % 16]}" stroke="#0003"/>`).join('')}<path d="M708 353C692 341 700 330 708 337 716 330 724 341 708 353z" fill="#ff5c9a"/></g>`;
export function owl(iris, mask = false) {
  let scales = '';
  for (let r = 0; r < 4; r++) for (let c = 0; c < 5; c++) if (!(r % 2 && c === 4)) scales += `<path d="M${640 + c * 27 + (r % 2) * 13} ${330 + r * 19}a13 13 0 0 0 27 0" fill="${OUTLINE[(c * 2 + r) % 15]}" fill-opacity=".75" stroke="#fff" stroke-opacity=".5"/>`;
  return `<g><path d="M612 208q24 22 56 18q40-14 80 0q32 4 56-18q14 40 2 72q14 60-22 122H632q-36-62-22-122q-12-32 2-72z" fill="#1a1333" stroke="#ff6fa5" stroke-width="4"/>${scales}${mask ? LOOPS : ''}${eye(662, iris)}${eye(754, iris)}<path d="M708 280l13 20-13 24-13-24z" fill="#ff8a3d" stroke="#fff" stroke-width="2"/><g transform="translate(708 222)">${turned(8, (a) => `<ellipse cy="-13" rx="6" ry="11" transform="rotate(${a})" fill="#fff"/>`)}<circle r="7" fill="#ffd23f"/></g>${mask ? MASK : ''}</g>`;
}
export const irisOf = (id, [a, b, c]) => `<radialGradient id="${id}"><stop offset="0" stop-color="${a}"/><stop offset=".6" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></radialGradient>`;

// ---- the wings
const bezier = (P, t) => [0, 1].map((k) => (1 - t) ** 3 * P[0][k] + 3 * (1 - t) ** 2 * t * P[1][k] + 3 * (1 - t) * t * t * P[2][k] + t ** 3 * P[3][k]);
const ARM = [[96, 262], [150, 42], [330, 30], [470, 150]]; // where the feathers grow, from the body outward
const TIPS = [[128, 352], [270, 318], [590, 262], [692, 66]]; // and where they end
/** Points along a curve with the same distance between them. */
function evenly(P, n) {
  const pts = Array.from({ length: 201 }, (_, i) => bezier(P, i / 200));
  const far = [0];
  for (let i = 1; i < pts.length; i++) far.push(far[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return { step: far.at(-1) / (n - 1), at: Array.from({ length: n }, (_, k) => pts[Math.max(0, far.findIndex((d) => d >= far.at(-1) * k / (n - 1) - 1e-6))]) };
}

/** How many feathers each wing gets: at least 9, and more when there are more years. */
export const feathersFor = (years) => Math.max(9, Math.ceil(years / 2));
/** Which feather each year is: the first half on the left, the rest on the right, close to the owl and growing outward. */
export function placeYears(years) {
  const left = Math.floor(years.length / 2);
  return years.map((y, i) => ({ ...y, side: i < left ? -1 : 1, out: i < left ? left - 1 - i : i - left }));
}

function wing(side, N, placed, sel) {
  const { step, at: tips } = evenly(TIPS, N);
  const size = Math.min(1, step / 76); // letters and symbols get smaller when it's crowded
  let labels = '';
  const feathers = tips.map(([tx, ty], i) => {
    const y = placed.find((p) => p.side === side && p.out === i);
    const lit = Boolean(y && y.year === sel);
    const [x, yy] = bezier(ARM, 0.14 + 0.82 * (i / (N - 1)) ** 0.9);
    const angle = Math.atan2(ty - yy, tx - x);
    const L = Math.hypot(tx - x, ty - yy) * (lit ? 1.05 : 1), w = Math.min(43, step * 0.57) * (lit ? 1.08 : 1);
    const c = rainbow((N + side * (i + 0.5)) / (2 * N));
    const body = `M0 ${f0(-w * 0.55)}C${f0(L * 0.3)} ${f0(-w)} ${f0(L * 0.62)} ${f0(-w)} ${f0(L * 0.86)} ${f0(-w * 0.8)}Q${f0(L * 1.03)} ${f0(-w * 0.5)} ${f0(L)} ${f0(w * 0.08)}Q${f0(L * 0.97)} ${f0(w * 0.72)} ${f0(L * 0.8)} ${f0(w * 0.9)}C${f0(L * 0.6)} ${f0(w)} ${f0(L * 0.3)} ${f0(w * 0.95)} 0 ${f0(w * 0.55)}z`;
    const shaft = `M10 0H${f0(L * 0.93)}`;
    let draw;
    if (lit) {
      const barbs = [0.42, 0.54, 0.66, 0.78, 0.9].map((b) => `<path d="M${f0(L * b)} 0L${f0(L * b - 20)} ${f0(-w * 0.66)}M${f0(L * b)} 0L${f0(L * b - 20)} ${f0(w * 0.66)}"/>`).join('');
      draw = `<path d="${body}" fill="${c}" filter="url(#edc-haze)"/><path d="${body}" fill="${c}" filter="url(#edc-tube)"/><path d="${body}" fill="${mix(c, '#0b0820', 0.8)}"/><path d="${body}" fill="${c}" fill-opacity=".46"/><g fill="none" stroke-linecap="round" stroke-linejoin="round"><g stroke="${c}" stroke-width="8" filter="url(#edc-tube)"><path d="${body}"/><path d="${shaft}"/>${barbs}</g><g stroke="${c}" stroke-width="4.5"><path d="${body}"/><path d="${shaft}"/></g><g stroke="${c}" stroke-width="3">${barbs}</g><g stroke="${mix(c, '#ffffff', 0.5)}" stroke-width="2.2"><path d="${body}"/><path d="${shaft}"/><g stroke-width="1.3">${barbs}</g></g></g>`;
    } else {
      const id = `edc-f${side < 0 ? 'l' : 'r'}${i}`;
      const bars = [0.34, 0.52, 0.7, 0.88].map((b) => `<path d="M${f0(L * b)} ${f0(-w - 4)}q-16 ${f0(w * 0.55)} 0 ${f0(w + 4)}q-16 ${f0(w * 0.45)} 0 ${f0(w + 4)}" fill="none" stroke="${mix(c, '#0b0820', 0.62)}" stroke-width="13" stroke-opacity=".62"/>`).join('');
      // A year that's still to come isn't filled in yet, and a feather without a year keeps quiet.
      const fill = !y ? mix(c, '#150d2c', 0.68) : y.coming ? '#150d2c' : mix(c, '#150d2c', 0.42);
      draw = `<clipPath id="${id}"><path d="${body}"/></clipPath><path class="fill" d="${body}" fill="${fill}"/><g clip-path="url(#${id})">${y?.coming ? '' : bars}<path d="M0 0H${f0(L)}" stroke="#fff" stroke-opacity="${y ? 0.5 : 0.22}" stroke-width="2.5"/></g><path d="${body}" fill="none" stroke="${y ? c : mix(c, '#150d2c', 0.4)}" stroke-width="2.2"${y?.coming ? ' stroke-dasharray="7 5"' : ''}/>`;
    }
    if (y) {
      const k = 0.7 + 0.13 * (i / (N - 1)) ** 2 - (lit ? 0.04 : 0), X = CENTER + side * (x + L * k * Math.cos(angle)), Y = yy + L * k * Math.sin(angle);
      const [n, ...month] = y.year.split(' ');
      const big = f0((lit ? 23 : 17.5) * size);
      const ink = lit ? `fill="${mix(c, '#ffffff', 0.72)}" stroke="${mix(c, '#0b0820', 0.72)}" stroke-width="7"` : 'fill="#fff" stroke="#0b0918" stroke-width="5"';
      const above = month.length ? `<text y="-9" font-size="${f0(big * 0.72)}">${month[0].slice(0, 3)}</text>` : `<g transform="translate(0 -17) scale(${f0((lit ? 1.15 : 0.84) * size * 100) / 100})" fill="#fff" stroke="#fff" stroke-width="0">${ICON[y.icon]}</g>`;
      labels += `<g class="year${y.coming && !lit ? ' coming' : ''}" transform="translate(${f0(X)} ${f0(Y)})" text-anchor="middle" font-weight="800" paint-order="stroke" ${ink}>${above}<text y="${f0(3 + 13 * size)}" font-size="${big}">${n}</text></g>`;
    }
    const name = y ? ` class="feather" data-year="${y.year}" role="radio" aria-checked="${lit}" aria-label="${y.year}" tabindex="${lit ? 0 : -1}"` : '';
    return { lit, html: `<g transform="translate(${f0(x)} ${f0(yy)}) rotate(${f0(angle * 57.2958)})"${name}>${draw}</g>` };
  });
  let coverts = '';
  for (const [row, [m, off, r]] of [[13, 44, 25], [15, 20, 22], [17, 0, 18]].entries()) for (let j = m; j >= 0; j--) {
    const t = j / m * 0.98, [x, y] = bezier(ARM, t), a = (90 - 72 * t ** 1.15) / 57.2958;
    const c = rainbow(0.5 + side * (0.03 + t * 0.45));
    coverts += `<path d="M${f0(-r * 0.5)} ${f0(-r * 0.8)}Q${f0(r * 1.5)} ${-r} ${f0(r * 1.55)} 0Q${f0(r * 1.5)} ${r} ${f0(-r * 0.5)} ${f0(r * 0.8)}z" transform="translate(${f0(x + off * Math.cos(a))} ${f0(y + off * Math.sin(a))}) rotate(${Math.round(a * 57.2958)})" fill="${mix(c, '#150d2c', 0.55 - 0.17 * row)}" stroke="${mix(c, '#ffffff', 0.25)}" stroke-opacity=".8" stroke-width="1.6"/>`;
  }
  // From the tip of the wing to the body, each over the one before. The lit one is on top.
  const order = [...feathers].reverse().sort((a, b) => a.lit - b.lit).map((x) => x.html).join('');
  return { html: `<g transform="translate(${CENTER} 0) scale(${side} 1)">${order}<g pointer-events="none">${coverts}</g></g>`, labels };
}

/** Always the same "random" numbers, so nothing jumps around when it's drawn again. */
export function dice(seed) { let s = seed; return (from = 0, to = 1) => { s = (s * 16807 + 11) % 2147483647; return from + (s / 2147483647) * (to - from); }; }

const HILLS = 'M-900 380V352l420-14 480 30 120-26 130 22 150-34 120 30 90 8h200l110-14 150-22 130 30 216-20 420 18 480-16V380z';
function skyline(color) {
  const r = dice(21);
  let d = 'M-900 380V350', windows = '';
  for (let x = -900; x < 2300;) { const w = r(26, 62), h = (x > 560 && x < 830 ? 16 : r(18, 82)); d += `V${f0(372 - h)}H${f0(x + w)}`; for (let wy = 372 - h + 7; wy < 364; wy += 11) for (let wx = x + 6; wx < x + w - 7; wx += 10) if (r() < 0.4) windows += `<rect x="${f0(wx)}" y="${f0(wy)}" width="3.6" height="5"/>`; x += w; }
  return `<path d="${d}V380z" fill="${color}"/><g fill="#ffd98a" opacity=".6">${windows}</g>`;
}

/** The whole sky, with the years as feathers. `look` is that year's stage (looks.js). */
export function drawSky(years, sel, look) {
  const N = feathersFor(years.length), placed = placeYears(years), r = dice(5);
  const stars = Array.from({ length: 210 }, () => [r(-700, 2100), r(0, 350), [1, 1, 1.5, 2][Math.floor(r(0, 4))], r(0.3, 0.9)])
    .filter(([x, y]) => !(x < 330 && y < 66)) // not in the title, where one looks like a comma
    .map(([x, y, size, light]) => `<circle cx="${f0(x)}" cy="${f0(y)}" r="${size}" fill="#fff" opacity="${f0(light)}"/>`).join('');
  const l = wing(-1, N, placed, sel), w = wing(1, N, placed, sel);
  return `<svg viewBox="0 0 1416 372" preserveAspectRatio="xMidYMax meet" role="radiogroup" aria-label="Year"><defs>${irisOf('edc-iris', look.iris)}<filter id="edc-haze" x="-60%" y="-120%" width="220%" height="340%"><feGaussianBlur stdDeviation="20"/></filter><filter id="edc-tube" x="-40%" y="-90%" width="180%" height="280%"><feGaussianBlur stdDeviation="5"/></filter></defs><g pointer-events="none">${stars}${look.deco}</g>${l.html}${w.html}<g pointer-events="none">${owl('edc-iris', look.mask)}${look.city ? skyline(look.ground) : `<path d="${HILLS}" fill="${look.ground}"/>`}${l.labels}${w.labels}</g></svg>`;
}
