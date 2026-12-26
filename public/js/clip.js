// The window for a short clip: when, how long, and in which shape. The picture in it comes from the player.
import { CLIP_LENGTHS, CLIP_MAX, cropOf, SHAPES, shapeOf } from './extras.js';
import { formatTime, parseTime } from './time.js';
import { $, dialog, esc, toast } from './ui.js';

const usual = { length: 30, shape: 'same', at: 0.5, whole: false }; // the next clip starts with the same choices

/** Ask for a clip. `video` is the player, `nameFor(start)` a free file name. Resolves with what /api/clip needs, or null. */
export async function askClip({ video, start, duration, seek, nameFor }) {
  const x = { ...usual, start: Math.max(0, Math.min(start, duration - 1)) };
  const own = !CLIP_LENGTHS.includes(x.length);
  let playing = false;
  let open = true;
  let named = false; // somebody typed a name
  let drawn = ''; // what's on the canvas
  const speed = video.playbackRate;
  video.playbackRate = 1;
  const draw = () => {
    if (!open) return;
    requestAnimationFrame(draw);
    const canvas = $('#clip-canvas');
    const size = { width: video.videoWidth, height: video.videoHeight };
    if (!canvas || !size.width || video.readyState < 2) return;
    if (playing && (video.currentTime >= x.start + x.length || video.ended)) stop();
    const s = shapeOf(x.shape);
    const ratio = s.width ? s.width / s.height : size.width / size.height;
    const [w, h] = ratio > 1 ? [480, Math.round(480 / ratio)] : [Math.round(300 * ratio), 300];
    if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
    // A picture that's standing still is drawn once.
    const now = [video.currentTime, video.seeking, x.shape, x.at, x.whole, size.width].join();
    if (!playing && now === drawn) return;
    drawn = now;
    const g = canvas.getContext('2d');
    if (!s.width) return g.drawImage(video, 0, 0, w, h);
    const part = cropOf(s, size, x.whole ? 0.5 : x.at);
    g.filter = x.whole ? 'blur(8px) brightness(.8)' : 'none';
    g.drawImage(video, part.x, part.y, part.width, part.height, 0, 0, w, h);
    g.filter = 'none';
    if (!x.whole) return;
    const k = Math.min(w / size.width, h / size.height);
    g.drawImage(video, (w - size.width * k) / 2, (h - size.height * k) / 2, size.width * k, size.height * k);
  };
  const stop = () => { playing = false; video.pause(); seek(x.start); const b = $('#clip-play'); if (b) b.textContent = '▶ Play the Clip'; };
  const show = () => {
    $('#clip-start').value = formatTime(x.start, true);
    $('#clip-part').hidden = !shapeOf(x.shape).width;
    $('#clip-at').disabled = x.whole;
    if (!named) $('#clip-name').value = nameFor(x.start);
    $('#clip-own').hidden = $('[name="length"]:checked', $('#dlg-body'))?.value !== 'own';
  };
  const move = (t) => { x.start = Math.max(0, Math.min(duration - 1, t)); if (playing) stop(); else seek(x.start); show(); };
  const radio = (name, value, text, on, title = '') => `<label title="${title}"><input type="radio" name="${name}" value="${value}" ${on ? 'checked' : ''}><span>${text}</span></label>`;

  const ok = await dialog({
    title: 'Make a Clip',
    html: `<div class="clip">
      <div class="clip-look"><canvas id="clip-canvas" width="480" height="270"></canvas><button type="button" id="clip-play">▶ Play the Clip</button></div>
      <div class="clip-choices">
        <div class="field"><label class="field-label" for="clip-start">Start</label><span class="clip-start"><button type="button" data-move="-5">−5s</button><button type="button" data-move="-1">−1s</button><input id="clip-start" class="timecode"><button type="button" data-move="1">+1s</button><button type="button" data-move="5">+5s</button></span></div>
        <div class="field"><span class="field-label" id="clip-length">Length</span><span class="clip-length"><span class="segments" role="radiogroup" aria-labelledby="clip-length">${CLIP_LENGTHS.map((l) => radio('length', l, `${l}s`, x.length === l)).join('')}${radio('length', 'own', 'Other', own)}</span>
          <span id="clip-own" hidden><input id="clip-seconds" type="number" min="1" max="${CLIP_MAX}" value="${x.length}" aria-label="Seconds"> seconds</span></span></div>
        <div class="field"><span class="field-label" id="clip-shape">Shape</span><span class="segments" role="radiogroup" aria-labelledby="clip-shape">${SHAPES.map((s) => radio('shape', s.id, s.name, s.id === x.shape, s.about)).join('')}</span></div>
        <div class="field" id="clip-part"><label class="field-label" for="clip-at">Part of the Picture</label><input id="clip-at" type="range" min="0" max="1" step="0.01" value="${x.at}">
          <label class="check"><input type="checkbox" id="clip-whole" ${x.whole ? 'checked' : ''}> All of it, on a blurred background</label></div>
        <label class="field"><span class="field-label">File Name</span><input id="clip-name" value="${esc(nameFor(x.start))}" maxlength="150"><span class="field-hint">An .mp4 in the Exports Folder.</span></label>
      </div></div>`,
    ok: 'Make the Clip',
    onShow: () => {
      const body = $('#dlg-body');
      seek(x.start);
      show();
      draw();
      $('#clip-name').oninput = () => { named = true; };
      body.oninput = (e) => {
        const t = e.target;
        if (t.name === 'length' && t.value !== 'own') x.length = Number(t.value);
        if (t.id === 'clip-seconds' || t.value === 'own') x.length = Math.min(CLIP_MAX, Math.max(1, Number($('#clip-seconds').value) || 30));
        if (t.name === 'shape') x.shape = t.value;
        if (t.id === 'clip-at') x.at = Number(t.value);
        if (t.id === 'clip-whole') x.whole = t.checked;
        if (t.id !== 'clip-start') show();
      };
      $('#clip-start').onchange = (e) => { const t = parseTime(e.target.value); if (Number.isFinite(t)) move(t); else { toast('Use a time like 01:06:00', 'error'); show(); } };
      // Enter in the time box takes the time; it doesn't make the clip yet.
      $('#clip-start').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } };
      body.onclick = (e) => {
        const by = e.target.closest('[data-move]')?.dataset.move;
        if (by) move(x.start + Number(by));
        if (e.target.id !== 'clip-play') return;
        if (playing) return stop();
        video.currentTime = x.start;
        playing = true;
        e.target.textContent = '❚❚ Stop';
        video.play().catch((err) => { stop(); toast(err.message, 'error'); });
      };
    },
  });
  open = false;
  if (playing) stop();
  video.playbackRate = speed;
  const body = $('#dlg-body');
  body.oninput = null;
  body.onclick = null;
  if (!ok) return null;
  const { start: from, ...choices } = x;
  Object.assign(usual, choices);
  return { ...choices, start: from, name: $('#clip-name').value.trim() || nameFor(from) };
}
