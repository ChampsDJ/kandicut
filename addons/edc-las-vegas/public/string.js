// The places as letter beads on a string of kandi, made like KandiCUT's own logo: cord with knots, pony beads, and it hangs a little.
const COLORS = ['#ff3b8d', '#ff6a3d', '#ffb52e', '#ffe94a', '#7df25a', '#22e6a8', '#2fd8ff', '#4b8bff', '#8f5bff', '#d94bff'];
const CORD = ['#ff3b8d', '#8f5bff', '#2fd8ff'];
const n = (v) => Number(v.toFixed(2));
function shade(hex, amount) {
  const to = amount > 0 ? 255 : 0;
  return `#${[1, 3, 5].map((i) => { const c = Number.parseInt(hex.slice(i, i + 2), 16); return Math.round(c + (to - c) * Math.abs(amount)).toString(16).padStart(2, '0'); }).join('')}`;
}
const gradient = (id, a, b, c, at) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="${at}" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient>`;
const pony = (x, y, w, h, fill, turn) => `<g transform="translate(${n(x)} ${n(y)}) rotate(${n(turn)})"><rect x="${n(-w / 2)}" y="${n(-h / 2)}" width="${n(w)}" height="${n(h)}" rx="${n(w * 0.42)}" fill="url(#ks-${fill})"/><rect x="${n(-w * 0.3)}" y="${n(-h * 0.39)}" width="${n(w * 0.6)}" height="${n(h * 0.17)}" rx="${n(h * 0.085)}" fill="#fff" opacity=".72"/><rect x="${n(-w * 0.26)}" y="${n(h * 0.31)}" width="${n(w * 0.52)}" height="${n(h * 0.07)}" rx="${n(h * 0.035)}" fill="#fff" opacity=".22"/></g>`;

function through(points) {
  const at = (i) => points[Math.max(0, Math.min(points.length - 1, i))];
  const line = [];
  for (let i = 0; i < points.length - 1; i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const steps = Math.max(2, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / 1.6));
    for (let k = 0; k < steps; k++) { const t = k / steps; line.push([0, 1].map((j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3))); }
  }
  return [...line, points.at(-1)];
}
function crossings(line) {
  const found = [];
  for (let i = 0; i < line.length - 1; i++) for (let j = i + 2; j < line.length - 1; j++) {
    const [[ax, ay], [bx, by], [cx, cy], [dx, dy]] = [line[i], line[i + 1], line[j], line[j + 1]];
    const det = (bx - ax) * (dy - cy) - (by - ay) * (dx - cx);
    const t = ((cx - ax) * (dy - cy) - (cy - ay) * (dx - cx)) / det, u = ((cx - ax) * (by - ay) - (cy - ay) * (bx - ax)) / det;
    if (t >= 0 && t < 1 && u >= 0 && u < 1) found.push(i, j);
  }
  return found.sort((a, b) => a - b);
}
/** Where it crosses itself it goes over and under in turn: that's what makes a knot. */
function cord(points, knot = true) {
  const line = through(points);
  const path = (part, up) => `M${part.map(([x, y]) => `${n(x)} ${n(y - up)}`).join('L')}`;
  const draw = (from, to) => { const part = (more) => line.slice(Math.max(0, from - more), to + more); return `<path d="${path(part(0), 0)}" stroke="url(#ks-dark)" stroke-width="10.5"/><path d="${path(part(1), 0)}" stroke="url(#ks-cord)" stroke-width="7"/><path d="${path(part(2), 1.3)}" stroke="url(#ks-shine)" stroke-width="2"/>`; };
  if (!knot) return draw(0, line.length);
  const [[ax, ay], [bx, by]] = [line.at(-3), line.at(-1)];
  return `${draw(0, line.length)}<ellipse cx="${n(bx)}" cy="${n(by)}" rx="2.4" ry="4.4" transform="rotate(${n(Math.atan2(by - ay, bx - ax) * 57.3)} ${n(bx)} ${n(by)})" fill="url(#ks-shine)" stroke="url(#ks-dark)" stroke-width="1.7"/>${crossings(line).filter((_, i) => i % 2 === 0).map((i) => draw(Math.max(0, i - 3), i + 5)).join('')}`;
}

const K = 0.62; // the logo's beads are larger
const letters = (s) => [...s].reduce((a, c) => a + ('ijlI .'.includes(c) ? 7.5 : 'mwMW'.includes(c) ? 21 : /[A-Z]/.test(c) ? 17.5 : 14.2), 0);
const beadWidth = (s) => letters(s) + 38; // the chosen one isn't wider, or all of them would move
const PONY = 25, GAP = 4, ENDS = 175;

/** Pages of the string, each but a single one with More at the end. The ones from before start on a new page. */
export function pages(now, before, width) {
  const all = fit([...now, ...before], width);
  return all.length === 1 ? all : [...fit(now, width, true), ...fit(before, width, true)];
}
function fit(names, width, more = false) {
  const room = width / K - ENDS - PONY - GAP;
  const w = (s) => beadWidth(s) + PONY + 2 * GAP;
  if (names.reduce((a, s) => a + w(s), more ? w('More') : 0) <= room) return [names];
  const all = [[]];
  let left = room - w('More');
  for (const s of names) {
    if (w(s) > left && all.at(-1).length) { all.push([]); left = room - w('More'); }
    all.at(-1).push(s);
    left -= w(s);
  }
  return all;
}

/** `places`: [{ id, name }], as wide as the page. */
export function drawString(places, sel, width) {
  const wide = width / K;
  const items = places.flatMap((p, i) => [{ pony: i % 10, w: PONY }, { ...p, on: p.id === sel, w: beadWidth(p.name) }]);
  items.push({ pony: 9, w: PONY });
  const total = items.reduce((a, i) => a + i.w + GAP, -GAP), from = (wide - total) / 2;
  const hang = Math.min(34, total / 50);
  const sag = (x) => 50 + hang * (1 - ((x - wide / 2) / (total / 2)) ** 2), tilt = (x) => -hang * 2 * (x - wide / 2) / (total / 2) ** 2 * 57.3;
  let x = from, beads = '';
  for (const it of items) {
    const c = x + it.w / 2;
    if (it.name) {
      const h = it.on ? 72 : 60;
      beads += `<g class="place" data-place="${it.id}" role="radio" aria-checked="${Boolean(it.on)}" aria-label="${it.name}" tabindex="0" transform="translate(${n(c)} ${n(sag(c))}) rotate(${n(tilt(c))})"${it.on ? ' filter="url(#ks-lit)"' : ''}><rect class="b" x="${n(-it.w / 2)}" y="${-h / 2}" width="${n(it.w)}" height="${h}" rx="21" fill="url(#ks-${it.on ? 'cut' : 'white'})"/><rect x="${n(-it.w / 2 + 13)}" y="${-h / 2 + 5}" width="${n(it.w - 26)}" height="6.5" rx="3.2" fill="#fff" opacity="${it.on ? 0.6 : 0.95}"/><text y="${it.on ? 11 : 9.5}" text-anchor="middle" font-weight="800" font-size="${it.on ? 28 : 26}" fill="${it.on ? '#fff' : '#25104d'}">${it.name}</text></g>`;
    } else beads += pony(c, sag(c), it.w, 52, it.pony, tilt(c));
    x += it.w + GAP;
  }
  const a = from + 4, b = from + total - 4;
  const place = (q, points) => points.map(([dx, dy]) => [q + dx, sag(q) + dy]);
  const loops = Array.from({ length: 17 }, (_, i) => Math.PI + 0.6 + i * (2 * Math.PI - 1.2) / 16).map((t) => [5.6 * (Math.sin(t) + 2 * Math.sin(2 * t)), -5.2 * (Math.cos(t) - 2 * Math.cos(2 * t)) - 5]);
  const middle = cord(Array.from({ length: 60 }, (_, i) => a + (b - a) * i / 59).map((q) => [q, sag(q)]), false);
  const overhand = cord(place(a - 26, [[32, 0], [25, 1], [17, 5], ...loops, [-19, 8], [-28, 16], [-32, 27], [-30, 38], [-34, 47]]));
  const eight = cord(place(b + 28, [[-36, -1], [-28, 1], [-18, 6], [-8, 6], [0, -1], [7, -10], [16, -12], [24, -5], [23, 6], [14, 11], [5, 7], [-2, -2], [-8, -11], [-17, -12], [-24, -4], [-22, 8], [-13, 15], [-1, 15], [9, 8], [17, -2], [25, -12], [32, -20]]));
  const along = (id, amount) => `<linearGradient id="ks-${id}" gradientUnits="userSpaceOnUse" x1="${n(from)}" y1="0" x2="${n(from + total)}" y2="0">${CORD.map((c, i) => `<stop offset="${i / 2}" stop-color="${shade(c, amount)}"/>`).join('')}</linearGradient>`;
  return `<svg width="${Math.round(width)}" height="84" viewBox="0 0 ${n(wide)} ${n(84 / K)}" role="radiogroup" aria-label="Place"><defs><filter id="ks-lit" x="-20%" y="-40%" width="140%" height="190%"><feDropShadow dx="0" dy="0" stdDeviation="9" flood-color="#ff7cc0"/></filter>${gradient('ks-white', '#fff', '#f6eeff', '#c9b4ea', '.6')}${gradient('ks-cut', '#ff7cc0', '#ff2f92', '#a3127f', '.45')}${along('cord', 0.25)}${along('shine', 0.7)}${along('dark', -0.45)}${COLORS.map((c, i) => gradient(`ks-${i}`, shade(c, 0.45), c, shade(c, -0.42), '.38')).join('')}</defs><g fill="none" stroke-linejoin="round">${middle}${overhand}${eight}</g>${beads}</svg>`;
}
