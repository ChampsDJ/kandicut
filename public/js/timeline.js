// The cutter's two timelines, drawn as kandi: every set is a bead on a string,
// and the sound is a loom of small beads that light up in the set's color.
import { formatTime } from './time.js';

// Rainbow order, but neighbours far enough apart to tell sets from each other.
export const COLORS = ['#ff4f9a', '#2fd8ff', '#ffd23e', '#a67bff', '#5df2a0', '#ff8a4c', '#e86bff', '#6ea8ff', '#c8f250', '#ff7b86'];

const STRING = 28; // the row with the sets, at the top
const TICKS = 15; // the row with the times, at the bottom
const FONT = 'ui-rounded, "SF Pro Rounded", "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif';

const mix = (hex, to, amount) => {
  const c = [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16); return Math.round(v + (to - v) * amount); });
  return `rgb(${c.join(',')})`;
};

/** A bead lying on the string: a rounded barrel, lit from above. */
function bead(ctx, x, y, w, h, color, { glow = 0, alpha = 1 } = {}) {
  if (w <= 0) return;
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, mix(color, 255, 0.45));
  g.addColorStop(0.4, color);
  g.addColorStop(1, mix(color, 0, 0.35));
  ctx.save();
  ctx.globalAlpha = alpha;
  if (glow) { ctx.shadowColor = color; ctx.shadowBlur = glow; }
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.min(w, h) * 0.42);
  ctx.fill();
  ctx.shadowBlur = 0;
  if (w > 9) {
    ctx.fillStyle = 'rgba(255,255,255,.55)';
    ctx.beginPath();
    ctx.roundRect(x + 5, y + 2.5, w - 10, 2.5, 1.25);
    ctx.fill();
  }
  ctx.restore();
}

function niceStep(span, px) {
  const target = span / (px / 90);
  return [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600].find((s) => s >= target) || 3600;
}

/**
 * Draws both timelines whenever asked. `state` is the page's state: segments,
 * selected, loudness, dings, showStart, showEnd, duration.
 */
export function createTimeline({ overview, detail, video, playhead, state: S, zoom, hidden }) {
  let colors = null; // the theme's; read once, because asking the page costs time
  const looms = new Map(); // canvas → its sound, already drawn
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
      if (!video.paused) requestDraw();
    });
  }

  function prep(c) {
    const dpr = window.devicePixelRatio || 1;
    const height = Number(c.dataset.height ||= c.getAttribute('height'));
    const w = Math.max(1, Math.round(c.clientWidth * dpr));
    const h = Math.round(height * dpr);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; c.style.height = `${height}px`; }
    const ctx = c.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, c.clientWidth, height);
    return { ctx, w: c.clientWidth, h: height };
  }

  function readColors() {
    const css = getComputedStyle(document.documentElement);
    colors = Object.fromEntries(['ink', 'ink-soft', 'ink-faint', 'well', 'unlit', 'idle', 'line'].map((k) => [k, css.getPropertyValue(`--${k}`).trim()]));
    looms.clear();
  }

  function draw() {
    if (!colors) readColors();
    if (hidden() || !S.duration) { prep(overview); prep(detail); return; }
    const span = zoomSpan();
    if (!held) left = Math.max(0, Math.min(S.duration - span, playhead() - span / 2));
    drawOne(overview, 0, S.duration, true);
    drawOne(detail, left, left + span, false);
  }

  /**
   * The loom: a column of beads per few pixels, as high as the sound is loud.
   * Thousands of beads, so they're drawn once on a canvas of their own (for the
   * zoomed view a few windows wide) and only copied while the video plays.
   */
  function showLoom(ctx, canvas, w, top, bottom, from, span, isOverview) {
    const dpr = window.devicePixelRatio || 1;
    const size = isOverview ? 3 : 5;
    const secs = (span / w) * (size + 1); // per column; columns stay on whole multiples, so nothing flickers
    const key = JSON.stringify([w, bottom - top, dpr, span, S.showStart, S.showEnd, S.segments.map((s) => [s.start, s.end, s.color, s.enabled])]);
    let loom = looms.get(canvas);
    const fits = loom && loom.key === key && loom.loudness === S.loudness && from >= loom.from && from + span <= loom.to;
    if (!fits) {
      const extra = isOverview || held ? 0 : span; // while dragging, only what shows
      const first = Math.max(0, Math.floor((from - extra) / secs));
      const columns = Math.ceil((span + 2 * extra) / secs) + 1;
      const own = document.createElement('canvas');
      own.width = Math.ceil(columns * (size + 1) * dpr);
      own.height = Math.ceil((bottom - top) * dpr);
      const o = own.getContext('2d');
      o.scale(dpr, dpr);
      drawLoom(o, columns, bottom - top, first, secs, size);
      loom = { key, loudness: S.loudness, canvas: own, from: first * secs, to: (first + columns) * secs };
      looms.set(canvas, loom);
    }
    const dx = Math.round(((loom.from - from) / span) * w * dpr) / dpr;
    ctx.drawImage(loom.canvas, dx, top, loom.canvas.width / dpr, loom.canvas.height / dpr);
  }

  function drawLoom(ctx, columns, height, first, secs, size) {
    const step = size + 1;
    const rows = Math.max(1, Math.floor(height / step));
    const lit = new Map(); // color → path, so thousands of beads are a few fills
    const add = (color, x, y) => { if (!lit.has(color)) lit.set(color, new Path2D()); lit.get(color).roundRect(x, y, size, size, size * 0.38); };
    let set = 0;
    const sets = S.segments;
    for (let col = 0; col < columns; col++) {
      const t = (first + col) * secs;
      const a = Math.floor(t);
      const b = Math.max(a + 1, Math.floor(t + secs));
      let level = -90;
      for (let i = a; i < b && i < S.loudness.length; i++) if (S.loudness[i] > level) level = S.loudness[i];
      const n = Math.round(Math.max(0, Math.min(1, (level + 50) / 45)) * rows); // -50 dB to -5 dB
      while (set < sets.length && sets[set].end <= t) set++;
      const s = sets[set];
      const inShow = (S.showStart === null || t >= S.showStart) && (S.showEnd === null || t < S.showEnd);
      const color = s && s.start <= t && s.enabled !== false && inShow ? s.color : inShow ? colors.idle : colors.line;
      for (let r = 0; r < rows; r++) add(r < n ? color : colors.unlit, col * step, height - (r + 1) * step);
    }
    const unlit = lit.get(colors.unlit);
    lit.delete(colors.unlit);
    for (const [color, p] of lit) { ctx.fillStyle = color; ctx.fill(p); }
    // The upper beads catch the light.
    const shine = ctx.createLinearGradient(0, 0, 0, height);
    shine.addColorStop(0, 'rgba(255,255,255,.3)');
    shine.addColorStop(0.6, 'rgba(255,255,255,0)');
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = shine;
    ctx.fillRect(0, 0, columns * step, height);
    ctx.restore();
    if (unlit) { ctx.fillStyle = colors.unlit; ctx.fill(unlit); }
  }

  function drawOne(canvas, from, to, isOverview) {
    const { ctx, w, h } = prep(canvas);
    const span = to - from;
    const x = (sec) => ((sec - from) / span) * w;
    const top = STRING + 4;
    const bottom = h - TICKS;

    if (S.loudness) showLoom(ctx, canvas, w, top, bottom, from, span, isOverview);

    // the string, and the sets on it
    ctx.strokeStyle = colors['ink-faint'];
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, STRING / 2); ctx.lineTo(w, STRING / 2); ctx.stroke();
    for (const s of S.segments) {
      if (s.end < from || s.start > to) continue;
      const x1 = Math.max(-12, x(s.start));
      const x2 = Math.min(w + 12, x(s.end));
      const sel = s.id === S.selected;
      const off = s.enabled === false;
      bead(ctx, x1 + 1, 4, Math.max(3, x2 - x1 - 2), STRING - 8, s.color, { glow: sel && !off ? 12 : 0, alpha: off ? 0.3 : 1 });
      ctx.save();
      ctx.beginPath(); ctx.rect(x1 + 6, 0, x2 - x1 - 12, STRING); ctx.clip();
      ctx.fillStyle = '#1c1f26';
      ctx.font = `700 12px ${FONT}`;
      ctx.fillText(s.name || '(unnamed)', Math.max(x1, 0) + 9, STRING / 2 + 5);
      ctx.restore();
      if (!isOverview || sel) {
        ctx.strokeStyle = s.color;
        ctx.lineWidth = sel ? 2 : 1;
        for (const ex of [x(s.start), x(s.end)]) {
          if (ex < -2 || ex > w + 2) continue;
          ctx.beginPath(); ctx.moveTo(ex, STRING - 4); ctx.lineTo(ex, bottom); ctx.stroke();
        }
      }
    }

    // dings: a white line with a bead at its foot = loud, a short line = quiet
    for (const d of S.dings) {
      if (d.t < from || d.t > to) continue;
      const dx = Math.round(x(d.t)) + 0.5;
      ctx.strokeStyle = d.loud ? colors.ink : colors['ink-faint'];
      ctx.lineWidth = d.loud ? 2 : 1;
      ctx.beginPath(); ctx.moveTo(dx, d.loud ? top : bottom - 12); ctx.lineTo(dx, bottom); ctx.stroke();
      if (d.loud) { ctx.fillStyle = colors.ink; ctx.beginPath(); ctx.arc(dx, bottom, 4, 0, 7); ctx.fill(); }
    }

    // before the show and after it
    ctx.fillStyle = colors['ink-soft'];
    ctx.font = `600 12px ${FONT}`;
    const note = (text, nx, room) => {
      const tw = ctx.measureText(text).width;
      if (room < tw + 16) return;
      ctx.save();
      ctx.fillStyle = colors.well;
      ctx.beginPath(); ctx.roundRect(nx, bottom - 21, tw + 12, 18, 9); ctx.fill();
      ctx.restore();
      ctx.fillText(text, nx + 6, bottom - 8);
    };
    if (S.showStart !== null && S.showStart > from) note('waiting room', 3, Math.min(w, x(S.showStart)));
    if (S.showEnd !== null && S.showEnd < to) { const ex = Math.max(0, x(S.showEnd)); note('end screen', ex + 3, w - ex); }

    // times
    const step = niceStep(span, w);
    ctx.fillStyle = colors['ink-faint'];
    ctx.font = '11px ui-monospace, "Cascadia Mono", Consolas, monospace';
    for (let s = Math.ceil(from / step) * step; s <= to; s += step) {
      const tx = x(s);
      const label = step >= 60 ? formatTime(s).replace(/:00$/, '') : formatTime(s);
      ctx.fillRect(Math.round(tx), bottom + 2, 1, 4);
      ctx.fillText(label, Math.min(tx + 3, w - 54), h - 2);
    }

    if (isOverview) { // what the zoomed view shows
      ctx.strokeStyle = colors.ink;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(x(left) + 0.75, top - 2, Math.max(4, (zoomSpan() / span) * w) - 1.5, bottom - top + 3, 5);
      ctx.stroke();
    }

    // playhead: a white bead on the string
    const px = x(playhead());
    if (px >= 0 && px <= w) {
      ctx.save();
      ctx.fillStyle = colors.ink;
      ctx.strokeStyle = colors.well;
      ctx.strokeRect(Math.round(px) - 1.5, 2, 3, bottom - 2);
      ctx.fillRect(Math.round(px) - 1, 2, 2, bottom - 2);
      ctx.beginPath(); ctx.arc(Math.round(px), 7, 5.5, 0, 7); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
  }

  return { requestDraw, recolor: () => { colors = null; requestDraw(); }, zoomSpan, detailStart: () => left, hold: (on) => { held = on; } };
}
