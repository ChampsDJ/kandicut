// The artist's name on a clip. The page draws it, with the fonts of this computer, so every alphabet works and what you see is
// exactly what's in the clip. ffmpeg only lays that picture over the video.

/** Where it is, as a part of the height. Upright, the apps have their own buttons and text at the very top and in the bottom quarter. */
export const PLACES = { top: { upright: 0.15, other: 0.1 }, bottom: { upright: 0.7, other: 0.88 } };
const FONT = 'system-ui, "Segoe UI", "Helvetica Neue", "Noto Sans", sans-serif';

/** The lines of a name: one, or two if it would get too small. `wide(text)` is how wide a text is at the usual size. */
export function linesOf(name, wide, room) {
  const text = String(name).trim().replace(/\s+/g, ' ');
  const words = text.split(' ');
  if (wide(text) <= room * 1.15 || words.length < 2) return [text];
  let best = null;
  for (let i = 1; i < words.length; i++) {
    const two = [words.slice(0, i).join(' '), words.slice(i).join(' ')];
    const width = Math.max(...two.map(wide));
    if (!best || width < best.width) best = { two, width };
  }
  return best.two;
}

/**
 * The name as it goes on a picture of `size`: { canvas, x, y } with only the part that has something in it, or null without a name.
 */
export function drawName(name, size, place = 'bottom') {
  if (!String(name).trim()) return null;
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d');
  const upright = size.height > size.width;
  const usual = Math.min(size.width, size.height) * (upright ? 0.105 : 0.09);
  const room = size.width * (upright ? 0.76 : 0.86);
  const font = (px) => `800 ${px}px ${FONT}`;
  g.font = font(usual);
  const wide = (text) => g.measureText(text).width;
  const lines = linesOf(name, wide, room);
  const px = Math.max(8, usual * Math.min(1, room / Math.max(...lines.map(wide))));
  const [line, edge] = [px * 1.14, Math.ceil(px * 0.45)]; // room for the shadow
  g.font = font(px);
  const width = Math.min(size.width, Math.ceil(Math.max(...lines.map(wide))) + edge * 2);
  const height = Math.ceil(line * lines.length) + edge * 2;
  const x = Math.round((size.width - width) / 2);
  const middle = size.height * PLACES[place === 'top' ? 'top' : 'bottom'][upright ? 'upright' : 'other'];
  const y = Math.round(Math.max(0, Math.min(size.height - height, middle - height / 2)));
  Object.assign(canvas, { width, height }); // this also forgets the font
  g.font = font(px);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  lines.forEach((text, i) => {
    const at = [width / 2, edge + line * (i + 0.5)];
    // Dark around it, so it can be read on lasers and confetti too.
    g.shadowColor = 'rgba(0, 0, 0, .75)';
    g.shadowBlur = px * 0.22;
    g.shadowOffsetY = px * 0.04;
    g.strokeStyle = 'rgba(0, 0, 0, .55)';
    g.lineWidth = px * 0.09;
    g.strokeText(text, ...at);
    g.shadowColor = 'transparent';
    g.fillStyle = '#fff';
    g.fillText(text, ...at);
  });
  return { canvas, x, y };
}
