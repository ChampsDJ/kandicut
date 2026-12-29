// The cutter's two timelines: every set is a bead on a string, with the sound under it as a waveform in the set's
// color. A dark red bead is where you are.
import { formatTime } from './time.js';

// Rainbow order, but neighbors far enough apart to tell sets from each other.
export const COLORS = ['#ff4f9a', '#2fd8ff', '#ffd23e', '#a67bff', '#5df2a0', '#ff8a4c', '#e86bff', '#6ea8ff', '#c8f250', '#ff7b86'];

const TICKS = 18; // the row with the times, at the bottom
/** The row with the sets, at the top: higher in the zoomed view. */
const rowOf = (isOverview) => (isOverview ? 20 : 30);
const FONT = 'ui-rounded, "SF Pro Rounded", "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif';
export const GRAB = 15; // px to each side of the playhead's bead where you still get hold of it

const mix = (hex, to, amount) => {
  const c = [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16); return Math.round(v + (to - v) * amount); });
  return `rgb(${c.join(',')})`;
};
const fade = (hex, alpha) => `${hex}${Math.round(alpha * 255).toString(16).padStart(2, '0')}`;

/** The waveform as it comes from the server (media.js): { rate, high, low, rms }, each 0 to 1. */
export function readWave({ wave, waveRate } = {}) {
  if (!wave || !waveRate) return null;
  const bytes = Uint8Array.from(atob(wave), (c) => c.charCodeAt(0));
  const levels = [{ rate: waveRate, bytes, length: Math.floor(bytes.length / 3) }];
  while (levels.at(-1).length > 400) levels.push(half(levels.at(-1)));
  return { ...levels[0], levels };
}

/** The same waveform with half the detail. Hours of sound are then as quick to draw as a minute. */
function half({ rate, bytes, length }) {
  const n = Math.ceil(length / 2);
  const out = new Uint8Array(n * 3);
  for (let i = 0; i < n; i++) {
    const a = i * 6;
    const b = i * 2 + 1 < length ? a + 3 : a;
    out[i * 3] = Math.max(bytes[a], bytes[b]);
    out[i * 3 + 1] = Math.max(bytes[a + 1], bytes[b + 1]);
    out[i * 3 + 2] = (bytes[a + 2] + bytes[b + 2] + 1) >> 1;
  }
  return { rate: rate / 2, bytes: out, length: n };
}

/** A bead lying on the string: a rounded barrel, lit from above. */
function bead(ctx, x, y, w, h, color, { glow = 0, alpha = 1 } = {}) {
  if (w <= 0) return;
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, mix(color, 255, 0.45));
  g.addColorStop(0.42, color);
  g.addColorStop(1, mix(color, 0, 0.28));
  ctx.save();
  ctx.globalAlpha = alpha;
  if (glow) { ctx.shadowColor = color; ctx.shadowBlur = glow; }
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.min(w, h) * 0.42);
  ctx.fill();
  ctx.restore();
}

/** The playhead: a dark red bead with a point, and a red line with a dark edge, so it shows on every color. */
function drawPlayhead(ctx, x, bottom, isOverview) {
  const [w, h, point] = isOverview ? [15, 17, 5] : [22, 25, 7];
  const r = w * 0.3;
  ctx.save();
  ctx.fillStyle = 'rgba(10,8,10,.75)';
  ctx.fillRect(x - 2, h, 4, bottom - h);
  ctx.fillStyle = '#f0465a';
  ctx.fillRect(x - 1, h, 2, bottom - h);
  const shape = new Path2D();
  shape.moveTo(x - w / 2 + r, 0);
  shape.arcTo(x + w / 2, 0, x + w / 2, r, r);
  shape.lineTo(x + w / 2, h - point - 2);
  shape.quadraticCurveTo(x + w / 2, h - point + 1, x + w / 2 - 3, h - point + 2.5);
  shape.lineTo(x + 1.5, h + 2);
  shape.lineTo(x - 1.5, h + 2);
  shape.lineTo(x - w / 2 + 3, h - point + 2.5);
  shape.quadraticCurveTo(x - w / 2, h - point + 1, x - w / 2, h - point - 2);
  shape.lineTo(x - w / 2, r);
  shape.arcTo(x - w / 2, 0, x - w / 2 + r, 0, r);
  shape.closePath();
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#ef6a78');
  g.addColorStop(0.36, '#b81f35');
  g.addColorStop(1, '#6d0d1d');
  ctx.shadowColor = 'rgba(0,0,0,.7)';
  ctx.shadowBlur = 6;
  ctx.fillStyle = g;
  ctx.fill(shape);
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(20,4,8,.85)';
  ctx.lineWidth = 1;
  ctx.stroke(shape);
  ctx.fillStyle = 'rgba(255,255,255,.6)';
  ctx.beginPath();
  ctx.roundRect(x - w * 0.27, h * 0.1, w * 0.54, h * 0.11, h * 0.055);
  ctx.fill();
  if (!isOverview) {
    for (const d of [-4, 0, 4]) { // to hold on to
      ctx.fillStyle = 'rgba(50,4,12,.65)';
      ctx.fillRect(x + d - 0.75, 8, 1.5, 8);
      ctx.fillStyle = 'rgba(255,170,180,.35)';
      ctx.fillRect(x + d + 0.75, 8, 0.75, 8);
    }
  }
  ctx.restore();
}

function niceStep(span, px) {
  const target = span / (px / 100);
  return [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600].find((s) => s >= target) || 3600;
}

/**
 * Draws both timelines whenever asked. `state` is the page's state: segments,
 * selected, loudness, wave, showStart, showEnd, duration. `zoom.value`: the seconds in the zoomed view.
 */
export function createTimeline({ overview, detail, video, playhead, state: S, zoom, hidden }) {
  let colors = null; // the theme's; read once, because asking the page costs time
  const drawn = new Map(); // canvas → its sound, already drawn
  let queued = false;
  let held = false; // while dragging, the zoomed view stays where it is
  let left = 0; // left edge (seconds) of the zoomed view

  const zoomSpan = () => Math.min(Number(zoom.value), S.duration || Infinity);

  function requestDraw() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      draw();
      if (!video.paused && !hidden()) requestDraw(); // on another tab nobody sees it
    });
  }

  /** Pixels of the screen per pixel here: the app has a size of its own. */
  const sharpness = () => (window.devicePixelRatio || 1) * (overview.currentCSSZoom || 1);

  /** A canvas is as large as the box it's in. */
  function prep(c) {
    const dpr = sharpness();
    const { clientWidth, clientHeight } = c.parentElement;
    const w = Math.max(1, Math.round(clientWidth * dpr));
    const h = Math.max(1, Math.round(clientHeight * dpr));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const ctx = c.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, clientWidth, clientHeight);
    return { ctx, w: clientWidth, h: clientHeight };
  }

  function readColors() {
    const css = getComputedStyle(document.documentElement);
    colors = Object.fromEntries(['ink', 'ink-soft', 'ink-faint', 'well', 'idle', 'line'].map((k) => [k, css.getPropertyValue(`--${k}`).trim()]));
    drawn.clear();
  }

  function draw() {
    if (hidden() || !S.duration) return;
    if (!colors) readColors();
    const span = zoomSpan();
    if (!held) left = Math.max(0, Math.min(S.duration - span, playhead() - span / 2));
    drawOne(overview, 0, S.duration, true);
    drawOne(detail, left, left + span, false);
  }

  /**
   * The waveform is drawn once on a canvas of its own (for the zoomed view a few windows
   * wide) and only copied while the video plays.
   */
  function showWave(ctx, canvas, w, top, bottom, from, span, isOverview) {
    const dpr = sharpness();
    const secs = span / w / 2; // per column of half a pixel; they stay on whole multiples, so nothing flickers
    const level = S.wave?.levels.findLast((l) => l.rate * secs >= 1) || S.wave?.levels[0]; // no finer than what shows
    const key = JSON.stringify([w, bottom - top, dpr, span, S.showStart, S.showEnd, S.segments.map((s) => [s.start, s.end, s.color, s.enabled])]);
    let own = drawn.get(canvas);
    if (!own || own.key !== key || own.wave !== S.wave || own.loudness !== S.loudness || from < own.from || from + span > own.to) {
      const extra = isOverview || own?.key !== key ? 0 : span; // while zooming or moving a cut, only what shows; to go along it, more
      const first = Math.max(0, Math.floor((from - extra) / secs));
      const columns = Math.ceil((Math.min(S.duration, from + span + extra) - first * secs) / secs) + 1;
      const layer = document.createElement('canvas');
      layer.width = Math.ceil((columns / 2) * dpr);
      layer.height = Math.max(1, Math.ceil((bottom - top) * dpr));
      const o = layer.getContext('2d');
      o.scale(dpr, dpr);
      drawWave(o, columns, bottom - top, first, secs, level);
      own = { key, wave: S.wave, loudness: S.loudness, canvas: layer, from: first * secs, to: (first + columns) * secs };
      drawn.set(canvas, own);
    }
    const dx = Math.round(((own.from - from) / span) * w * dpr) / dpr;
    ctx.drawImage(own.canvas, dx, top, own.canvas.width / dpr, own.canvas.height / dpr);
  }

  /** How loud it is between two times: [high, low, rms], 0 to 1. Without a waveform yet, from the level of every second. */
  function soundAt(t, to, level) {
    if (level) {
      const { bytes, rate, length } = level;
      const a = Math.min(length - 1, Math.floor(t * rate));
      const b = Math.min(length, Math.max(a + 1, Math.floor(to * rate)));
      let [high, low, sum] = [0, 0, 0];
      for (let i = a; i < b; i++) {
        if (bytes[i * 3] > high) high = bytes[i * 3];
        if (bytes[i * 3 + 1] > low) low = bytes[i * 3 + 1];
        sum += bytes[i * 3 + 2];
      }
      return a < 0 ? [0, 0, 0] : [high / 255, low / 255, sum / (b - a) / 255];
    }
    const db = S.loudness[Math.floor(t)] ?? -90;
    const v = db <= -90 ? 0 : 10 ** (db / 20);
    return [Math.min(1, v * 2.4), Math.min(1, v * 2.4), v];
  }

  function drawWave(ctx, columns, height, first, secs, level) {
    const mid = height / 2;
    const half = (height / 2) * 0.97;
    const sets = S.segments;
    let now = ''; // the color in use: asking for another one takes time
    let set = 0;
    for (let col = 0; col < columns; col++) {
      const t = (first + col) * secs;
      if (t >= S.duration) break;
      while (set < sets.length && sets[set].end <= t) set++;
      const s = sets[set];
      const inShow = (S.showStart === null || t >= S.showStart) && (S.showEnd === null || t < S.showEnd);
      const color = s && s.start <= t && s.enabled !== false && inShow ? s.color : inShow ? colors.idle : colors.line;
      if (color !== now) ctx.fillStyle = now = color;
      // The square root brings quiet parts up, as you hear them.
      const [high, low, rms] = soundAt(t, t + secs, level).map(Math.sqrt);
      ctx.globalAlpha = 0.5;
      ctx.fillRect(col / 2, mid - high * half, 0.5, Math.max(0.6, (high + low) * half));
      const core = Math.min(rms * 0.88, high, low) * half;
      ctx.globalAlpha = 1;
      ctx.fillRect(col / 2, mid - core, 0.5, core * 2);
    }
  }

  function drawOne(canvas, from, to, isOverview) {
    const { ctx, w, h } = prep(canvas);
    const span = to - from;
    const row = rowOf(isOverview);
    const x = (sec) => ((sec - from) / span) * w;
    const top = row + 3;
    const bottom = h - TICKS;
    if (bottom - top < 6) return; // folded away

    ctx.fillStyle = colors.well;
    ctx.beginPath(); ctx.roundRect(0, top, w, bottom - top, 6); ctx.fill();
    for (const s of S.segments) {
      if (s.end < from || s.start > to || s.enabled === false) continue;
      const [x1, x2] = [Math.max(0, x(s.start)), Math.min(w, x(s.end))];
      ctx.fillStyle = fade(s.color, s.id === S.selected ? 0.15 : 0.07);
      ctx.fillRect(x1, top, x2 - x1, bottom - top);
    }
    if (S.wave || S.loudness) showWave(ctx, canvas, w, top, bottom, from, span, isOverview);

    // the string, and the sets on it
    ctx.fillStyle = colors['ink-faint'];
    ctx.fillRect(0, (row - 5) / 2 - 0.75, w, 1.5);
    ctx.textBaseline = 'middle';
    for (const s of S.segments) {
      if (s.end < from || s.start > to) continue;
      const x1 = Math.max(-20, x(s.start));
      const x2 = Math.min(w + 20, x(s.end));
      const sel = s.id === S.selected;
      const off = s.enabled === false;
      bead(ctx, x1 + 1, 0.5, Math.max(3, x2 - x1 - 2), row - 5, s.color, { glow: sel && !off ? 8 : 0, alpha: off ? 0.3 : 1 });
      ctx.save();
      ctx.beginPath(); ctx.rect(x1 + 4, 0, Math.max(0, x2 - x1 - 10), row); ctx.clip();
      ctx.fillStyle = '#1c1f26';
      ctx.font = `700 ${isOverview ? 11.5 : 13.5}px ${FONT}`;
      ctx.fillText(s.name.trim() || 'No Name Yet', Math.max(x1, 0) + 10, (row - 5) / 2 + 1);
      ctx.restore();
      if (!isOverview) {
        ctx.fillStyle = s.color;
        for (const ex of [x(s.start), x(s.end)]) if (ex > -2 && ex < w + 2) ctx.fillRect(ex - (sel ? 1 : 0.5), row - 5, sel ? 2 : 1, bottom - row + 5);
      }
    }

    // before the show and after it
    ctx.font = `600 12px ${FONT}`;
    const note = (text, nx, room) => {
      const tw = ctx.measureText(text).width;
      if (room < tw + 16 || bottom - top < 24) return;
      ctx.fillStyle = colors.well;
      ctx.beginPath(); ctx.roundRect(nx, bottom - 21, tw + 12, 18, 6); ctx.fill();
      ctx.fillStyle = colors['ink-soft'];
      ctx.fillText(text, nx + 6, bottom - 11.5);
    };
    if (S.showStart !== null && S.showStart > from) note('Waiting Room', 3, Math.min(w, x(S.showStart)));
    if (S.showEnd !== null && S.showEnd < to) { const ex = Math.max(0, x(S.showEnd)); note('End Screen', ex + 3, w - ex); }

    // times
    const step = niceStep(span, w);
    ctx.fillStyle = colors['ink-faint'];
    ctx.font = '11px ui-monospace, "Cascadia Mono", Consolas, monospace';
    for (let s = Math.ceil(from / step) * step; s <= to; s += step) {
      const tx = x(s);
      ctx.fillRect(Math.round(tx), bottom + 2, 1, 5);
      ctx.fillText(formatTime(s), Math.min(tx + 4, w - 58), h - 7);
    }

    if (isOverview) { // what the zoomed view shows
      ctx.strokeStyle = colors.ink;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(x(left) + 0.75, top - 1, Math.max(4, (zoomSpan() / span) * w) - 1.5, bottom - top + 2, 5);
      ctx.stroke();
    }

    const px = x(playhead());
    if (px >= 0 && px <= w) drawPlayhead(ctx, Math.max(isOverview ? 7.5 : 11, Math.min(w - (isOverview ? 7.5 : 11), Math.round(px))), bottom, isOverview);
  }

  /** Is this place on the zoomed view (px in it) on the playhead's bead? At the very edge, the bead is drawn a little further in. */
  const onBead = (px, py) => {
    const w = detail.clientWidth;
    const at = ((playhead() - left) / zoomSpan()) * w;
    return py < rowOf(false) && Math.abs(px - Math.max(11, Math.min(w - 11, at))) <= GRAB;
  };

  /** While dragging: on along the recording by so many seconds. */
  function scroll(by) { left = Math.max(0, Math.min(S.duration - zoomSpan(), left + by)); requestDraw(); }

  return { requestDraw, scroll, recolor: () => { colors = null; requestDraw(); }, zoomSpan, onBead, detailStart: () => left, hold: (on) => { held = on; } };
}
