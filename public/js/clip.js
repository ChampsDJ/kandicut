// The window for a short clip: when, how long, and in which shape. The picture in it comes from the player.
import { CLIP_LENGTHS, CLIP_MAX, cropOf, SHAPES, shapeOf } from './extras.js';
import { drawName } from './clip-name.js';
import { icon } from './icons.js';
import { formatTime, parseTime } from './time.js';
import { $, $$, dialog, esc, toast } from './ui.js';

const usual = { length: 30, shape: 'same', at: 0.5, whole: false, tag: false, place: 'bottom' }; // the next clip starts with the same choices
const LOOK = { width: 400, height: 416 };
const PARTS = [['0', 'Left'], ['0.5', 'Middle'], ['1', 'Right'], ['whole', 'All of It']];

/** Where the clip's frame is in the window's picture. */
function frameOf(shape, size) {
  const ratio = shape.width ? shape.width / shape.height : size.width / size.height;
  const most = shape.width ? { width: 320, height: LOOK.height } : LOOK; // room to see what's left and right of it
  const width = Math.round(Math.min(most.width, most.height * ratio));
  const height = Math.round(width / ratio);
  return { width, height, x: Math.round((LOOK.width - width) / 2), y: Math.round((LOOK.height - height) / 2) };
}

/** How large the clip's picture will be. */
const outSize = (shape, size) => (shape.width ? { width: shape.width, height: shape.height } : { width: size.width - (size.width % 2), height: size.height - (size.height % 2) });

/** Ask for a clip. `video` is the player, `nameFor(start)` a free file name, `artistAt(start)` who plays then, `dir` where it goes. Resolves with what /api/clip needs, or null. */
export async function askClip({ video, start, duration, seek, nameFor, artistAt, dir }) {
  const x = { ...usual, start: Math.max(0, Math.min(start, duration - 1)) };
  const own = !CLIP_LENGTHS.includes(x.length);
  let playing = false;
  let open = true;
  let named = false; // somebody typed a name
  let tagged = false; // … or another text for the picture
  let tag = null; // that text, drawn: { key, canvas, x, y }
  /** The text for the picture, drawn once for each size and place. */
  const tagFor = (size) => {
    const text = x.tag ? $('#clip-tag').value : '';
    const out = outSize(shapeOf(x.shape), size);
    const key = JSON.stringify([text, out, x.place]);
    if (tag?.key !== key) tag = { key, out, ...drawName(text, out, x.place) };
    return tag;
  };
  let drawn = ''; // what's on the canvas
  let room = 0; // how far the frame can move, in the window's pixels
  const speed = video.playbackRate;
  video.playbackRate = 1;
  const draw = () => {
    if (!open) return;
    requestAnimationFrame(draw);
    const canvas = $('#clip-canvas');
    const size = { width: video.videoWidth, height: video.videoHeight };
    if (!canvas || !size.width || video.readyState < 2) return;
    if (playing && (video.currentTime >= x.start + x.length || video.ended)) stop();
    // A picture that's standing still is drawn once.
    const t = tagFor(size);
    const now = [video.currentTime, video.seeking, x.shape, x.at, x.whole, size.width, t.key].join();
    if (!playing && now === drawn) return;
    drawn = now;
    const s = shapeOf(x.shape);
    const f = frameOf(s, size);
    canvas.dataset.frame = `${f.width}x${f.height}`;
    const g = canvas.getContext('2d');
    g.fillStyle = '#000';
    g.fillRect(0, 0, LOOK.width, LOOK.height);
    const name = () => { const k = f.width / t.out.width; if (t.canvas) g.drawImage(t.canvas, f.x + t.x * k, f.y + t.y * k, t.canvas.width * k, t.canvas.height * k); };
    if (!s.width) { room = 0; g.drawImage(video, f.x, f.y, f.width, f.height); return name(); }
    const part = cropOf(s, size, x.whole ? 0.5 : x.at);
    if (x.whole) {
      room = 0;
      g.filter = 'blur(8px) brightness(.8)';
      g.save();
      g.beginPath(); g.rect(f.x, f.y, f.width, f.height); g.clip();
      g.drawImage(video, part.x, part.y, part.width, part.height, f.x, f.y, f.width, f.height);
      g.restore();
      g.filter = 'none';
      const k = Math.min(f.width / size.width, f.height / size.height);
      g.drawImage(video, f.x + (f.width - size.width * k) / 2, f.y + (f.height - size.height * k) / 2, size.width * k, size.height * k);
    } else {
      // The whole picture, with everything next to the frame darker.
      const k = f.width / part.width;
      room = (size.width - part.width) * k;
      g.drawImage(video, f.x - part.x * k, f.y - part.y * k, size.width * k, size.height * k);
      g.fillStyle = 'rgba(8, 9, 12, .72)';
      g.fillRect(0, 0, f.x, LOOK.height);
      g.fillRect(f.x + f.width, 0, LOOK.width, LOOK.height);
      g.fillRect(f.x, 0, f.width, f.y);
      g.fillRect(f.x, f.y + f.height, f.width, LOOK.height);
    }
    name();
    g.strokeStyle = '#ff4f8f';
    g.lineWidth = 2;
    g.strokeRect(f.x + 1, f.y + 1, f.width - 2, f.height - 2);
  };
  const showPlay = () => { const b = $('#clip-play'); if (b) { b.innerHTML = icon(playing ? 'pause' : 'play', 25); b.setAttribute('aria-label', playing ? 'Stop' : 'Play the Clip'); b.title = playing ? 'Stop' : 'Play the Clip'; } };
  const stop = () => { playing = false; video.pause(); seek(x.start); showPlay(); };
  const show = () => {
    $('#clip-start').value = formatTime(x.start, true);
    $('#clip-part').hidden = !shapeOf(x.shape).width;
    for (const b of $$('[name="part"]')) b.checked = x.whole ? b.value === 'whole' : Number(b.value) === x.at;
    $('#clip-canvas').classList.toggle('grab', Boolean(shapeOf(x.shape).width) && !x.whole);
    if (!named) $('#clip-name').value = nameFor(x.start);
    if (!tagged) $('#clip-tag').value = artistAt(x.start);
    $('#clip-tag-more').hidden = !x.tag;
    $('#clip-own').hidden = $('[name="length"]:checked', $('#dlg-body'))?.value !== 'own';
  };
  const move = (t) => { x.start = Math.max(0, Math.min(duration - 1, t)); if (playing) stop(); else seek(x.start); show(); };
  const radio = (name, value, text, on, title = '') => `<label title="${title}"><input type="radio" name="${name}" value="${value}" ${on ? 'checked' : ''}><span>${text}</span></label>`;
  const jump = (by) => `<button type="button" data-move="${by}">${by > 0 ? '+' : '−'}${Math.abs(by)}s</button>`;

  const ok = await dialog({
    title: 'Make a Clip',
    html: `<div class="clip">
      <div class="clip-look"><canvas id="clip-canvas" width="${LOOK.width}" height="${LOOK.height}"></canvas><button type="button" id="clip-play" class="play"></button></div>
      <div class="clip-choices">
        <div class="field"><span class="field-label" id="clip-shape">Shape</span><span class="segments" role="radiogroup" aria-labelledby="clip-shape">${[...SHAPES.slice(1), SHAPES[0]].map((s) => radio('shape', s.id, s.name, s.id === x.shape, s.about)).join('')}</span></div>
        <div class="field"><span class="field-label" id="clip-length">Length</span><span class="clip-length"><span class="segments" role="radiogroup" aria-labelledby="clip-length">${CLIP_LENGTHS.map((l) => radio('length', l, `${l} s`, x.length === l)).join('')}${radio('length', 'own', 'Own', own)}</span>
          <span id="clip-own" hidden><input id="clip-seconds" type="number" min="1" max="${CLIP_MAX}" value="${x.length}" aria-label="Seconds"> s</span></span></div>
        <div class="field"><label class="field-label" for="clip-start">Start</label><span class="clip-start"><input id="clip-start" class="mono"><span class="seek-group">${[-5, -1, 1, 5].map(jump).join('')}</span></span></div>
        <div class="field" id="clip-part"><span class="field-label" id="clip-at">Part of the Picture</span><span class="segments" role="radiogroup" aria-labelledby="clip-at">${PARTS.map(([value, name]) => radio('part', value, name, false, value === 'whole' ? 'On a blurred background' : '')).join('')}</span></div>
        <div class="field"><label class="tag-on"><span class="field-label">Name on the Picture</span><input type="checkbox" class="sw" id="clip-tag-on" ${x.tag ? 'checked' : ''}></label>
          <span class="clip-tag" id="clip-tag-more" hidden><input id="clip-tag" maxlength="80" placeholder="Artist" aria-label="Name on the Picture"><span class="segments" role="radiogroup" aria-label="Where it is">${radio('place', 'top', 'Top', x.place === 'top')}${radio('place', 'bottom', 'Bottom', x.place !== 'top')}</span></span></div>
        <label class="field"><span class="field-label">File Name</span><input id="clip-name" class="mono" value="${esc(nameFor(x.start))}" maxlength="150"></label>
      </div></div>`,
    ok: 'Make the Clip',
    note: dir,
    wide: true,
    onShow: () => {
      const body = $('#dlg-body');
      seek(x.start);
      show();
      showPlay();
      draw();
      $('#clip-name').oninput = () => { named = true; };
      body.oninput = (e) => {
        const t = e.target;
        if (t.name === 'length' && t.value !== 'own') x.length = Number(t.value);
        if (t.id === 'clip-seconds' || t.value === 'own') x.length = Math.min(CLIP_MAX, Math.max(1, Number($('#clip-seconds').value) || 30));
        if (t.name === 'shape') x.shape = t.value;
        if (t.name === 'place') x.place = t.value;
        if (t.id === 'clip-tag') tagged = true;
        if (t.id === 'clip-tag-on') { x.tag = t.checked; if (x.tag && !tagged && !artistAt(x.start)) setTimeout(() => $('#clip-tag')?.focus()); }
        if (t.name === 'part') { x.whole = t.value === 'whole'; if (!x.whole) x.at = Number(t.value); }
        if (t.id !== 'clip-start') show();
      };
      $('#clip-seconds').onchange = (e) => { e.target.value = x.length; }; // what it really takes
      // The frame can be dragged to anywhere in between.
      const canvas = $('#clip-canvas');
      let from = null;
      canvas.onpointerdown = (e) => { if (room > 0 && !e.button) { canvas.setPointerCapture(e.pointerId); from = { x: e.clientX, at: x.at }; } };
      canvas.onpointermove = (e) => {
        if (!from) return;
        const scale = canvas.getBoundingClientRect().width / LOOK.width;
        x.at = Math.round(Math.max(0, Math.min(1, from.at - (e.clientX - from.x) / scale / room)) * 100) / 100;
        show();
      };
      canvas.onpointerup = canvas.onpointercancel = () => { from = null; };
      $('#clip-start').onchange = (e) => { const t = parseTime(e.target.value); if (Number.isFinite(t)) move(t); else { toast('Use a time like 01:06:00', 'error'); show(); } };
      // Enter in the time box takes the time; it doesn't make the clip yet.
      $('#clip-start').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } };
      body.onclick = (e) => {
        const by = e.target.closest('[data-move]')?.dataset.move;
        if (by) move(x.start + Number(by));
        if (!e.target.closest('#clip-play')) return;
        if (playing) return stop();
        video.currentTime = x.start;
        playing = true;
        showPlay();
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
  const drawnName = video.videoWidth ? tagFor({ width: video.videoWidth, height: video.videoHeight }) : null;
  const { tag: _, place, ...rest } = choices;
  return { ...rest, ...(drawnName?.canvas ? { picture: { png: drawnName.canvas.toDataURL('image/png').split(',')[1], x: drawnName.x, y: drawnName.y, width: drawnName.out.width } } : {}), start: from, name: $('#clip-name').value.trim() || nameFor(from) };
}
