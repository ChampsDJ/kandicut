// The window where you choose what sets are exported as.
import { choicesFor, cleanExport, CUSTOM_EXTS, FORMATS, HEIGHTS, LEVELS, RATES, sizeOf, SOUND } from './formats.js';
import { formatBytes } from './time.js';
import { $, $$, dialog, esc } from './ui.js';

const GROUPS = [['Video', ['copy', 'video']], ['For a Video Editor', ['edit']], ['Only the Sound', ['audio']], ['Something Else', ['custom']]];
const LEVEL_NAMES = { high: 'Best', normal: 'Good (Recommended)', small: 'Smaller File', size: 'Fit a File Size…' };

/** Roughly how large, in few digits: it's an estimate. */
const about = (bytes) => `about ${bytes >= 1e10 ? `${Math.round(bytes / 1e9)} GB` : formatBytes(bytes).replace(/(\d+)\.(\d)\d* /, (all, a, b) => (all.includes('.') && Number(a) < 10 ? `${a}.${b} ` : `${a} `))}`;

/**
 * Ask for a format. `now` is the one in use, `info` the open recording ({ video, source }), `sets` what would be
 * exported, `card` the graphics card that can help. Resolves with the choice, or null.
 */
export async function askFormat({ now, info, sets, card, preset, problem = '' }) {
  let x = cleanExport(now);
  const what = sets.length ? sets : [{ start: 0, end: 3600 }];
  const helps = () => card?.encoders[x.format];
  const options = (list, value, label) => list.map((v) => `<option value="${v}" ${String(v) === String(value) ? 'selected' : ''}>${label(v)}</option>`).join('');
  const field = (name, label, control, hint = '') => `<label class="field" data-for="${name}"><span class="field-label">${label}</span>${control}${hint ? `<span class="field-hint">${hint}</span>` : ''}</label>`;
  const row = (f) => `<label class="format"><input type="radio" name="format" value="${f.id}" ${f.id === x.format ? 'checked' : ''}>
    <span class="what"><b>${f.name}</b>${f.id === 'original' ? ' <span class="tag">Default</span>' : ''}<span class="hint">${f.about}</span></span><span class="size-of" data-size="${f.id}"></span></label>`;

  const show = () => {
    const can = choicesFor(x.format);
    $('[data-for="height"]').hidden = $('[data-for="fps"]').hidden = !can.picture;
    $('[data-for="quality"]').hidden = !can.quality;
    $('[data-for="megabytes"]').hidden = !can.size || x.quality !== 'size';
    $('[data-for="gpu"]').hidden = !can.gpu || !helps();
    $('[data-for="options"]').hidden = $('[data-for="ext"]').hidden = !can.custom;
    $('#fmt-choices').hidden = !can.picture && !can.quality && !can.custom;
    const level = $('[name="quality"]', $('#dlg-body'));
    const kbit = SOUND[x.format];
    const html = options(can.size ? LEVELS : LEVELS.slice(0, 3), x.quality, (l) => (kbit ? `${kbit[l]} kbit/s` : LEVEL_NAMES[l]));
    if (level.dataset.html !== html) { level.innerHTML = html; level.dataset.html = html; }
    for (const el of $$('[data-size]')) {
      const f = FORMATS.find((one) => one.id === el.dataset.size);
      const one = { ...x, format: f.id };
      if (!choicesFor(f.id).size && one.quality === 'size') one.quality = 'normal';
      const bytes = sizeOf(one, what, info);
      const quick = x.gpu && card?.encoders[f.id] ? 'Minutes' : f.time;
      el.innerHTML = `${bytes === null ? '' : `<b>${about(bytes)}</b>`}<span class="hint">${quick}</span>`;
    }
  };

  const ok = await dialog({
    title: 'Export Format',
    html: `${problem ? `<p class="bad-text">${esc(problem)}</p>` : ''}
      <p class="section-sub">Sizes are estimates for ${sets.length > 1 ? `your ${sets.length} sets` : sets.length ? 'your set' : 'one hour'}. Formats other than Original and AAC are re-encoded, and cut exactly where you set them.</p>
      <div class="formats">${GROUPS.map(([title, kinds]) => `<fieldset><legend>${title}</legend>${FORMATS.filter((f) => kinds.includes(f.kind)).map(row).join('')}</fieldset>`).join('')}</div>
      <div class="fields" id="fmt-choices">
        ${field('height', 'Size', `<select name="height">${options(HEIGHTS, x.height, (h) => (h === 'same' ? 'Same as the Recording' : h === '2160' ? 'Up to 4K' : `Up to ${h}p`))}</select>`)}
        ${field('fps', 'Frames per Second', `<select name="fps">${options(RATES, x.fps, (r) => (r === 'same' ? 'Same as the Recording' : `Up to ${r}`))}</select>`)}
        ${field('quality', 'Quality', '<select name="quality"></select>')}
        ${field('megabytes', 'MB per Set', `<input name="megabytes" type="number" min="1" value="${x.megabytes}">`)}
        <label class="check span-4" data-for="gpu"><input type="checkbox" name="gpu" ${x.gpu ? 'checked' : ''}> Use the graphics card (${esc(card?.name || '')}): much faster, with slightly larger files</label>
        <label class="field span-3" data-for="options"><span class="field-label">ffmpeg Options</span><input name="options" spellcheck="false" placeholder="-c:v libx264 -crf 20 -c:a copy" value="${esc(x.options)}"><span class="field-hint">Only what comes between the recording and the file name. The times are added for you.</span></label>
        ${field('ext', 'File Type', `<select name="ext">${options(CUSTOM_EXTS, x.ext, (e) => `.${e}`)}</select>`)}
      </div>
      <p class="hint">Saved with the preset ${esc(preset)}.</p>`,
    ok: 'Use This Format',
    onShow: () => {
      const body = $('#dlg-body');
      show();
      body.oninput = (e) => {
        const { name, type, checked, value } = e.target;
        x = { ...x, [name]: type === 'checkbox' ? checked : value };
        if (!choicesFor(x.format).size && x.quality === 'size') x.quality = 'normal';
        show();
      };
      $('.format input:checked', body).focus();
    },
  });
  $('#dlg-body').oninput = null;
  return ok ? cleanExport(x) : null;
}

/** The recording's own bits per second, from its size. */
export const sourceRate = (file, duration) => (file && duration ? (file.size * 8) / duration : 0);
