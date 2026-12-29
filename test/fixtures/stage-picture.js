// A made-up stage at night, for the videos in the screenshots: beams, a screen and a crowd.
// The same `hue` and `seed` always draw the same picture.

/** An SVG of 16:9. */
export function stagePicture(hue = 325, seed = 1) {
  let r = seed * 7919;
  const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  const list = (length, draw) => Array.from({ length }, (_, k) => draw(k)).join('');
  const beams = list(9, (k) => {
    const x = 160 + k * 160, to = x + (k - 4) * 95 + (rnd() - 0.5) * 160;
    return `<polygon points="${x - 5},560 ${x + 5},560 ${to + 75},-20 ${to - 75},-20" fill="hsl(${hue + (k % 3) * 38} 75% 66%)" opacity="${0.13 + rnd() * 0.16}"/>`;
  });
  const crowd = list(74, () => {
    const x = rnd() * 1600, y = 800 + rnd() * 70, s = 17 + rnd() * 12;
    const arm = rnd() > 0.62 ? `<path d="M${x + s} ${y + s}L${x + s * 1.9} ${y - s * 2.6}" stroke="#08080c" stroke-width="${s * 0.55}" stroke-linecap="round"/>` : '';
    return `<circle cx="${x}" cy="${y}" r="${s}"/><rect x="${x - s * 1.5}" y="${y + s * 0.8}" width="${s * 3}" height="120" rx="${s}"/>${arm}`;
  });
  const screen = list(120, (k) => `<circle cx="${555 + (k % 15) * 35}" cy="${318 + Math.floor(k / 15) * 30}" r="9" fill="hsl(${hue + Math.sin(k / 9 + seed) * 60} 80% ${45 + 25 * Math.sin(k * seed + (k % 15) / 2)}%)"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" width="1280" height="720">
    <defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="hsl(${hue - 70} 38% 9%)"/><stop offset=".62" stop-color="hsl(${hue - 20} 48% 26%)"/><stop offset="1" stop-color="hsl(${hue} 45% 12%)"/></linearGradient>
    <radialGradient id="glow"><stop offset="0" stop-color="hsl(${hue + 20} 90% 78%)" stop-opacity=".75"/><stop offset="1" stop-color="hsl(${hue} 80% 50%)" stop-opacity="0"/></radialGradient></defs>
    <rect width="1600" height="900" fill="url(#sky)"/>${beams}<ellipse cx="800" cy="540" rx="620" ry="260" fill="url(#glow)"/>
    <path d="M330 640V250h60v-40h820v40h60v390" fill="none" stroke="#0b0a10" stroke-width="26"/><rect x="530" y="290" width="540" height="260" rx="8" fill="#0d0b14"/>${screen}
    <rect x="300" y="610" width="1000" height="70" fill="#0b0a10"/><rect x="700" y="560" width="200" height="60" rx="6" fill="#15121d"/><circle cx="800" cy="520" r="19" fill="#0b0a10"/><rect x="775" y="536" width="50" height="40" rx="14" fill="#0b0a10"/>
    <g fill="#08080c">${crowd}</g></svg>`;
}
